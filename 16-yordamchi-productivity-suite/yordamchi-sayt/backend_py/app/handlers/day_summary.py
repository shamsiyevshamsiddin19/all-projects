"""Kun xulosasi yozuvlari va egasigagina ochiq media fayllari."""

from __future__ import annotations

import logging
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .. import db
from ..config import settings
from ..errors import ApiError, success
from ..owner import owner_context
from .media import MIME_MAP

MEDIA_LIMIT = 40 * 1024 * 1024
TEXT_LIMIT = 4000
PAGE_SIZE = 25
FORMATS = {
    "audio": {"mp3", "m4a", "wav", "ogg", "oga", "opus", "weba", "aac", "flac"},
    "video": {"mp4", "webm", "mov", "m4v", "3gp"},
}
MEDIA_DIR = settings.FRONTEND_ROOT.parent / ".yordamchi-day-summary"
FIELDS = """id, note, media_kind, created_at,
    (created_at AT TIME ZONE 'Asia/Tashkent')::date AS day"""
OWNER = "owner_type = :owner_type AND owner_key = :owner_key"
PRIVATE = {"Cache-Control": "private, no-store"}
logger = logging.getLogger(__name__)


def _private_success(payload: dict | None = None):
    response = success(payload)
    response.headers.update(PRIVATE)
    return response


def _note(value) -> str:
    if not isinstance(value, str) or "\x00" in value or len(value) > TEXT_LIMIT:
        raise ApiError("Matn 4 000 belgigacha bo‘lishi kerak.", 422)
    return value.strip()


def _id(value: str) -> int:
    if not value.isascii() or not value.isdecimal() or len(value) > 18:
        raise ApiError("Yozuv identifikatori noto‘g‘ri.", 422)
    return int(value)


def _entry(row: dict) -> dict:
    return {
        "id": str(row["id"]),
        "note": row["note"],
        "media_kind": row["media_kind"],
        "created_at": row["created_at"].isoformat(),
        "day": row["day"].isoformat(),
    }


def list_entries(request: Request, before: str):
    params = {**owner_context(request), "limit": PAGE_SIZE + 1}
    cursor = ""
    if before:
        params["before"] = _id(before)
        cursor = "AND id < :before"
    rows = db.fetch_all(
        f"SELECT {FIELDS} FROM day_summary WHERE {OWNER} {cursor} "
        "ORDER BY id DESC LIMIT :limit",
        params,
    )
    return _private_success({
        "entries": [_entry(row) for row in rows[:PAGE_SIZE]],
        "next": str(rows[PAGE_SIZE - 1]["id"]) if len(rows) > PAGE_SIZE else None,
    })


def _remove_file(name: str | None) -> None:
    if name:
        try:
            (MEDIA_DIR / name).unlink(missing_ok=True)
        except OSError:
            logger.exception("Kun xulosasining media faylini tozalab bo‘lmadi")


def _insert(params: dict, upload: UploadFile | None):
    lookup = f"SELECT {FIELDS} FROM day_summary WHERE {OWNER} AND request_id = :request_id"
    existing = db.fetch_one(lookup, params)
    if existing:
        return _private_success({"entry": _entry(existing)})

    media_name = None
    saved = False
    try:
        if upload is not None:
            ext = Path(upload.filename or "").suffix.lower().lstrip(".")
            if ext not in FORMATS.get(params["media_kind"], set()):
                raise ApiError("Audio yoki video formati qo‘llab-quvvatlanmaydi.", 422)
            if not upload.size or upload.size > MEDIA_LIMIT:
                raise ApiError("Media fayli 40 MB gacha bo‘lishi kerak.", 422)
            MEDIA_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
            media_name = f"{uuid4().hex}.{ext}"
            with (MEDIA_DIR / media_name).open("xb") as target:
                remaining = MEDIA_LIMIT
                while chunk := upload.file.read(1024 * 1024):
                    remaining -= len(chunk)
                    if remaining < 0:
                        raise ApiError("Media fayli 40 MB gacha bo‘lishi kerak.", 422)
                    target.write(chunk)
        params["media_name"] = media_name
        row = db.execute_returning(
            "INSERT INTO day_summary (owner_type, owner_key, request_id, note, media_kind, media_name) "
            "VALUES (:owner_type, :owner_key, :request_id, :note, :media_kind, :media_name) "
            f"ON CONFLICT (owner_type, owner_key, request_id) DO NOTHING RETURNING {FIELDS}",
            params,
        )
        saved = row is not None
        if row is None:
            row = db.fetch_one(lookup, params)
            if row is None:
                raise ApiError("Yozuv o‘zgargan. Qayta urinib ko‘ring.", 409)
        return _private_success({"entry": _entry(row)})
    finally:
        if not saved:
            _remove_file(media_name)


async def save(request: Request):
    async with request.form(max_files=1, max_fields=3, max_part_size=64 * 1024) as form:
        try:
            request_id = UUID(str(form.get("request_id", "")))
        except ValueError as exc:
            raise ApiError("So‘rov identifikatori noto‘g‘ri.", 422) from exc
        note = _note(form.get("note", ""))
        upload = form.get("media")
        kind = form.get("kind")
        if upload is None:
            kind = None
            if not note:
                raise ApiError("Matn yozing yoki media qo‘shing.", 422)
        elif not isinstance(upload, UploadFile) or kind not in ("audio", "video"):
            raise ApiError("Audio yoki video faylini tanlang.", 422)
        params = {
            **owner_context(request),
            "request_id": request_id,
            "note": note,
            "media_kind": kind,
        }
        return await run_in_threadpool(_insert, params, upload)


def edit(request: Request, body):
    note = _note(body.get("note"))
    params = {**owner_context(request), "id": _id(str(body.get("id", ""))), "note": note}
    row = db.execute_returning(
        f"UPDATE day_summary SET note = :note WHERE {OWNER} AND id = :id "
        f"AND (:note <> '' OR media_kind IS NOT NULL) RETURNING {FIELDS}",
        params,
    )
    if row is None:
        raise ApiError("Yozuv topilmadi yoki matn bo‘sh.", 422)
    return _private_success({"entry": _entry(row)})


def delete(request: Request, body):
    params = {**owner_context(request), "id": _id(str(body.get("id", "")))}
    row = db.execute_returning(
        f"DELETE FROM day_summary WHERE {OWNER} AND id = :id RETURNING media_name",
        params,
    )
    if row:
        _remove_file(row["media_name"])
    return _private_success()


def serve(request: Request, entry_id: str):
    params = {**owner_context(request), "id": _id(entry_id)}
    name = db.fetch_value(f"SELECT media_name FROM day_summary WHERE {OWNER} AND id = :id", params)
    if not name or not (MEDIA_DIR / name).is_file():
        raise ApiError("Media topilmadi.", 404)
    mime = MIME_MAP[Path(name).suffix.lstrip(".")]
    return FileResponse(MEDIA_DIR / name, media_type=mime, headers=PRIVATE)
