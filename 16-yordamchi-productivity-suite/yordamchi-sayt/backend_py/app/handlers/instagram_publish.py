"""Instagram nashrlari uchun vaqtinchalik fayllar va Meta konteynerlari."""

from __future__ import annotations

import asyncio
import fcntl
import json
import os
import re
import shutil
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from uuid import uuid4

from itsdangerous import BadData, URLSafeTimedSerializer
from PIL import Image
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.responses import FileResponse

from ..config import settings
from ..errors import ApiError, error
from .instagram import _graph, _private
from .instagram_content import _ID, account_id

_JOB_ID = re.compile(r"[a-f0-9]{32}")
_ASSET_NAME = re.compile(r"[0-9]{1,2}\.(jpg|mp4)")
_ASSET_LIFETIME = 3600
_JOB_LIFETIME = 25 * 3600
_MAX_TOTAL = 100 * 1024 * 1024
_MAX_IMAGE = 8 * 1024 * 1024
_MAX_FILES = 20
_REJECTED = "Meta nashrni qabul qilmadi. Fayl formati, hajmi va nashr ruxsatini tekshiring."


def _root() -> Path:
    return settings.APP_ROOT / ".instagram-publishing"


def _asset_tokens():
    return URLSafeTimedSerializer(settings.SESSION_SECRET, salt="instagram-publish-asset")


def _asset_url(job_id: str, filename: str) -> str:
    origin = settings.INSTAGRAM_MEDIA_ORIGIN
    url = urlsplit(origin)
    if url.scheme != "https" or not url.hostname or url.path or url.query or url.fragment or url.username:
        raise ApiError("Instagram uchun ochiq HTTPS media manzili sozlanmagan.", 422)
    token = _asset_tokens().dumps([job_id, filename])
    return f"{origin}/api?{urlencode({'action': 'instagram_meta_asset', 'ticket': token})}"


def asset(ticket: str):
    try:
        if len(ticket) > 400:
            raise ValueError()
        job_id, filename = _asset_tokens().loads(ticket, max_age=_ASSET_LIFETIME)
        if not (_JOB_ID.fullmatch(job_id) and _ASSET_NAME.fullmatch(filename)):
            raise ValueError()
        path = _root() / job_id / filename
        if not path.is_file():
            raise ValueError()
    except (BadData, ValueError, TypeError):
        raise ApiError("Vaqtinchalik media topilmadi.", 404) from None
    return FileResponse(
        path, media_type="image/jpeg" if path.suffix == ".jpg" else "video/mp4",
        headers={"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow"},
    )


def _save(directory: Path, state: dict):
    pending = directory / "job.next"
    pending.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    os.replace(pending, directory / "job.json")


def _load(directory: Path):
    return json.loads((directory / "job.json").read_text(encoding="utf-8"))


def _prune():
    root = _root()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    cutoff = time.time() - _JOB_LIFETIME
    for directory in root.iterdir():
        if directory.is_dir() and _JOB_ID.fullmatch(directory.name) and directory.stat().st_mtime < cutoff:
            shutil.rmtree(directory, ignore_errors=True)


def _save_uploads(directory: Path, files: list[UploadFile], kind: str):
    for index, uploaded in enumerate(files):
        ext = Path(uploaded.filename or "").suffix.lower()
        ext = ".jpg" if ext == ".jpeg" else ext
        if ext not in {".jpg", ".mp4"} or (kind == "photo" and ext != ".jpg") or (kind == "reel" and ext != ".mp4"):
            raise ApiError("Rasm uchun JPG, video uchun MP4 fayl tanlang.", 422)
        if ext == ".jpg" and uploaded.size > _MAX_IMAGE:
            raise ApiError("JPG rasm 8 MB dan katta bo‘lishi mumkin emas.", 422)
        path = directory / f"{index}{ext}"
        with path.open("wb") as output:
            shutil.copyfileobj(uploaded.file, output)
        try:
            if ext == ".jpg":
                with Image.open(path, formats=["JPEG"]) as image:
                    image.verify()
            else:
                with path.open("rb") as video:
                    if video.read(12)[4:8] != b"ftyp":
                        raise ValueError()
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            raise ApiError("Yuklangan media faylni o‘qib bo‘lmadi.", 422) from None
        yield path.name


def _container_id(data: dict) -> str:
    result = str(data.get("id") or "")
    if not _ID.fullmatch(result):
        raise ApiError("Meta media konteyneri identifikatorini qaytarmadi.", 502)
    return result


async def _container(account: str, payload: dict) -> str:
    # Meta create so‘rovi ichida public HTTPS'dan mediani yuklab olishi mumkin.
    return _container_id(await _graph(f"{account}/media", payload=payload, timeout=22, rejected_message=_REJECTED))


async def start(request):
    account = account_id()
    length = request.headers.get("content-length", "")
    if length.isdecimal() and (len(length) > 10 or int(length) > _MAX_TOTAL + 128 * 1024):
        raise ApiError("Fayllarning umumiy hajmi 100 MB dan oshmasin.", 413)
    async with request.form(max_files=_MAX_FILES, max_fields=3, max_part_size=10240) as form:
        kind, caption, alt = (form.get(key, "") for key in ("kind", "caption", "alt"))
        files = form.getlist("files")
        if not all(isinstance(v, str) for v in (kind, caption, alt)) or kind not in {"photo", "reel", "story", "carousel"}:
            raise ApiError("Nashr formatini tanlang.", 422)
        if len(caption) > 2200 or len(alt) > 1000:
            raise ApiError("Izoh yoki rasm tavsifi juda uzun.", 422)
        valid_count = 2 <= len(files) <= _MAX_FILES if kind == "carousel" else len(files) == 1
        if not valid_count or not all(isinstance(item, UploadFile) and item.size for item in files):
            raise ApiError("Bitta media yoki karusel uchun 2–20 ta media fayl tanlang.", 422)
        if sum(item.size for item in files) > _MAX_TOTAL:
            raise ApiError("Fayllarning umumiy hajmi 100 MB dan oshmasin.", 413)
        await run_in_threadpool(_prune)
        job_id = uuid4().hex
        directory = _root() / job_id
        directory.mkdir(mode=0o700)
        try:
            names = await run_in_threadpool(lambda: list(_save_uploads(directory, files, kind)))
            gate = asyncio.Semaphore(10)

            async def upload(name: str) -> str:
                video = name.endswith(".mp4")
                field = "video_url" if video else "image_url"
                data = {field: _asset_url(job_id, name)}
                if kind == "carousel":
                    data["is_carousel_item"] = True
                    if video:
                        data["media_type"] = "VIDEO"
                elif kind == "story":
                    data["media_type"] = "STORIES"
                elif kind == "reel":
                    data.update(media_type="REELS", share_to_feed=True, caption=caption)
                else:
                    data["caption"] = caption
                    if alt:
                        data["alt_text"] = alt
                async with gate:
                    return await _container(account, data)

            results = await asyncio.gather(*(upload(name) for name in names), return_exceptions=True)
            for result in results:
                if isinstance(result, Exception):
                    raise result
            state = {
                "account": account, "kind": kind, "caption": caption, "created": int(time.time()),
                "children": results if kind == "carousel" else [],
                "container": "" if kind == "carousel" else results[0],
                "status": "prepared", "published_id": "",
            }
            _save(directory, state)
        except Exception:
            await run_in_threadpool(shutil.rmtree, directory, True)
            raise
    return _private({"job": _summary(job_id, state)})


def _summary(job_id: str, state: dict) -> dict:
    return {key: state[key] for key in ("kind", "caption", "created", "status", "published_id")} | {"id": job_id}


def jobs():
    account = account_id()
    records = []
    if _root().is_dir():
        for path in _root().iterdir():
            if not _JOB_ID.fullmatch(path.name):
                continue
            try:
                state = _load(path)
            except (OSError, ValueError):
                continue
            if state["account"] == account and time.time() - state["created"] < _JOB_LIFETIME:
                records.append(_summary(path.name, state))
    records.sort(key=lambda item: item["created"], reverse=True)
    return _private({"jobs": records[:12]})


@contextmanager
def _claim(job_id: str):
    if not isinstance(job_id, str) or not _JOB_ID.fullmatch(job_id):
        raise ApiError("Nashr qoralamasi topilmadi.", 404)
    directory = _root() / job_id
    try:
        lock = (directory / "job.lock").open("a")
    except FileNotFoundError:
        raise ApiError("Nashr qoralamasi topilmadi.", 404) from None
    with lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ApiError("Bu nashr tekshirilmoqda. Birozdan keyin yangilang.", 409) from None
        try:
            state = _load(directory)
        except FileNotFoundError:
            raise ApiError("Nashr qoralamasi topilmadi.", 404) from None
        if state["account"] != account_id() or time.time() - state["created"] >= _JOB_LIFETIME:
            raise ApiError("Nashr qoralamasi topilmadi.", 404)
        yield directory, state


async def _statuses(ids: list[str]):
    gate = asyncio.Semaphore(5)

    async def fetch(container: str):
        async with gate:
            result = await _graph(container, fields="status_code", rejected_message=_REJECTED)
            return result.get("status_code")

    return await asyncio.gather(*(fetch(item) for item in ids))


async def advance(request):
    async with request.form(max_files=0, max_fields=1, max_part_size=256) as form:
        job_id = form.get("job", "")
    with _claim(job_id) as (directory, state):
        if state["status"] in {"published", "failed"}:
            return _private({"job": _summary(job_id, state)})
        account = state["account"]
        ids = [state["container"]] if state["container"] else state["children"]
        statuses = await _statuses(ids)
        if "ERROR" in statuses or "EXPIRED" in statuses:
            state["status"] = "failed"
        elif statuses == ["PUBLISHED"] and state["container"]:
            state["status"] = "published"
        elif not all(status == "FINISHED" for status in statuses):
            if state["status"] != "uncertain":
                state["status"] = "processing"
        elif not state["container"]:
            state["container"] = await _container(account, {
                "media_type": "CAROUSEL", "children": ",".join(ids), "caption": state["caption"],
            })
            state["status"] = "processing"
        else:
            # Har bir qoralama faqat o‘zining Meta konteyneridan nashr qilinadi.
            # Noma’lum natijada yangi konteyner yaratmasdan shu holat qayta so‘raladi.
            state["status"] = "uncertain"
            _save(directory, state)
            try:
                result = await _graph(f"{account}/media_publish", payload={"creation_id": state["container"]}, timeout=20,
                                      rejected_message=_REJECTED)
                state["published_id"] = _container_id(result)
            except ApiError as exc:
                if exc.status in {422, 429, 503}:
                    state["status"] = "prepared"
                    _save(directory, state)
                    return error(exc.message, exc.status)
                return _private({"job": _summary(job_id, state)})
            state["status"] = "published"
        _save(directory, state)
        if state["status"] == "published":
            for path in directory.iterdir():
                if _ASSET_NAME.fullmatch(path.name):
                    path.unlink(missing_ok=True)
    return _private({"job": _summary(job_id, state)})
