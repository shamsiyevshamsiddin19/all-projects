"""Telegram kanal postlarini serverda rejalash va yuborish."""

from __future__ import annotations

import asyncio
import json
import logging
import shutil
from contextlib import ExitStack
from datetime import datetime
from pathlib import Path
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import httpx
from fastapi import Request
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .. import db
from ..config import settings
from ..errors import ApiError, success
from .telegram_cleaner import TelegramError, _telegram

logger = logging.getLogger(__name__)


class _HideTelegramCredentials(logging.Filter):
    def filter(self, record):
        return "https://api.telegram.org/bot" not in record.getMessage()


logging.getLogger("httpx").addFilter(_HideTelegramCredentials())
MEDIA_ROOT = settings.FRONTEND_ROOT.parent / ".yordamchi-telegram-posts"
TASHKENT = ZoneInfo("Asia/Tashkent")
TOTAL_LIMIT = 50 * 1024 * 1024
FORMATS = {".jpg": ("photo", "image/jpeg"), ".jpeg": ("photo", "image/jpeg"),
           ".png": ("photo", "image/png"), ".mp4": ("video", "video/mp4")}


def _response(data: dict):
    response = success(data)
    response.headers["Cache-Control"] = "private, no-store"
    return response


def list_posts():
    channels = db.fetch_all(
        "SELECT chat_id::text AS chat_id, title FROM telegram_cleaner_chats "
        "WHERE kind = 'channel' AND present ORDER BY lower(title), chat_id"
    )
    posts = db.fetch_all(
        """SELECT p.id::text AS id, p.chat_id::text AS chat_id, c.title,
           p.caption, cardinality(p.media) AS media_count, p.state, p.publish_at, p.error
           FROM telegram_scheduled_posts p JOIN telegram_cleaner_chats c USING (chat_id)
           ORDER BY (p.state IN ('pending', 'sending')) DESC,
             CASE WHEN p.state = 'pending' THEN p.publish_at END ASC, p.created_at DESC LIMIT 100"""
    )
    for post in posts:
        post["publish_at"] = post["publish_at"].isoformat()
    return _response({"channels": channels, "posts": posts})


def _uuid(value) -> UUID:
    try:
        return UUID(str(value))
    except ValueError:
        raise ApiError("Reja identifikatori noto‘g‘ri.", 422) from None


def _validate_channel(value) -> int:
    if not isinstance(value, str) or not value.startswith("-") or len(value) > 17 or not value[1:].isascii() or not value[1:].isdecimal():
        raise ApiError("Kanalni tanlang.", 422)
    chat_id = int(value)
    if not db.fetch_value(
        "SELECT present FROM telegram_cleaner_chats WHERE chat_id = :id AND kind = 'channel'",
        {"id": chat_id},
    ):
        raise ApiError("Kanalni avval Telegram botga ulang.", 422)
    if not settings.TG_CLEANER_TOKEN:
        raise ApiError("Bot sozlanmagan.", 503)
    try:
        member = _telegram("getChatMember", {
            "chat_id": chat_id, "user_id": int(settings.TG_CLEANER_TOKEN.split(":", 1)[0]),
        })
    except TelegramError as error:
        if error.code >= 500 or error.code == 429:
            raise ApiError("Telegram vaqtincha javob bermadi.", 503) from None
        raise ApiError("Telegramda kanalga kirish huquqini tekshiring.", 422) from None
    if member.get("status") != "administrator" or not member.get("can_post_messages"):
        raise ApiError("Kanalda botga «Xabar joylash» administrator huquqini bering.", 422)
    return chat_id


def _discard(folder) -> None:
    try:
        shutil.rmtree(MEDIA_ROOT / str(folder))
    except FileNotFoundError:
        pass
    except OSError:
        logger.error("Telegram reja fayllarini tozalab bo‘lmadi")


def _create(form):
    post_id = _uuid(form.get("post_id"))
    if db.fetch_value("SELECT 1 FROM telegram_scheduled_posts WHERE id = :id", {"id": post_id}):
        return list_posts()
    media = form.getlist("media")
    caption = form.get("caption", "")
    if not isinstance(caption, str) or "\x00" in caption:
        raise ApiError("Post matni noto‘g‘ri.", 422)
    caption = caption.strip()
    limit = 1024 if media else 4096
    if len(caption.encode("utf-16-le")) // 2 > limit or (not caption and not media):
        raise ApiError(f"Matn yozing yoki media tanlang. Matn chegarasi: {limit} belgi.", 422)
    value = form.get("publish_at")
    try:
        if not isinstance(value, str) or len(value) != 16:
            raise ValueError
        publish_at = datetime.strptime(value, "%Y-%m-%dT%H:%M").replace(tzinfo=TASHKENT)
    except ValueError:
        raise ApiError("Yuborish sanasi va vaqtini belgilang.", 422) from None
    if publish_at <= datetime.now(TASHKENT):
        raise ApiError("Kelajakdagi sana va vaqtni tanlang.", 422)

    accepted = []
    total = 0
    for upload in media:
        ext = Path(upload.filename or "").suffix.lower() if isinstance(upload, UploadFile) else ""
        if ext not in FORMATS or not upload.size:
            raise ApiError("JPG, PNG yoki MP4 fayl tanlang.", 422)
        if FORMATS[ext][0] == "photo" and upload.size > 10 * 1024 * 1024:
            raise ApiError("Har bir rasm 10 MB gacha bo‘lishi kerak.", 422)
        total += upload.size
        if total > TOTAL_LIMIT:
            raise ApiError("Fayllarning jami hajmi 50 MB gacha bo‘lishi kerak.", 422)
        accepted.append((upload, ext))
    chat_id = _validate_channel(form.get("chat_id"))
    folder = uuid4() if accepted else None
    names = []
    saved = False
    try:
        if folder:
            directory = MEDIA_ROOT / str(folder)
            directory.mkdir(mode=0o700, parents=True)
            for index, (upload, ext) in enumerate(accepted):
                name = f"{index}{ext}"
                with (directory / name).open("xb") as target:
                    shutil.copyfileobj(upload.file, target)
                names.append(name)
        saved = bool(db.execute_returning(
            """INSERT INTO telegram_scheduled_posts (id, chat_id, publish_at, caption, media, media_folder)
               VALUES (:id, :chat_id, :publish_at, :caption, :media, :folder)
               ON CONFLICT (id) DO NOTHING RETURNING id""",
            {"id": post_id, "chat_id": chat_id, "publish_at": publish_at,
             "caption": caption, "media": names, "folder": folder},
        ))
    finally:
        if folder and not saved:
            _discard(folder)
    return list_posts()


def _cancel(value):
    row = db.execute_returning(
        """UPDATE telegram_scheduled_posts SET state = 'cancelled'
           WHERE id = :id AND state = 'pending' RETURNING media_folder""",
        {"id": _uuid(value)},
    )
    if row is None:
        raise ApiError("Bu postni bekor qilib bo‘lmaydi. Holatini yangilang.", 409)
    if row["media_folder"]:
        _discard(row["media_folder"])
    return list_posts()


async def write(request: Request, action: str):
    length = request.headers.get("content-length", "")
    if length.isdecimal() and int(length) > TOTAL_LIMIT + 1024 * 1024:
        raise ApiError("Fayllarning jami hajmi 50 MB gacha bo‘lishi kerak.", 413)
    async with request.form(max_files=10, max_fields=4, max_part_size=16384) as form:
        if action == "telegram_schedule_cancel":
            return await run_in_threadpool(_cancel, form.get("post_id"))
        return await run_in_threadpool(_create, form)


def _request_body(post: dict, stack: ExitStack):
    caption = post["caption"]
    data = {"chat_id": str(post["chat_id"])}
    if not post["media"]:
        return "sendMessage", dict(data, text=caption), {}
    files = {}
    items = []
    path = MEDIA_ROOT / str(post["media_folder"])
    for index, name in enumerate(post["media"]):
        kind, mime = FORMATS[Path(name).suffix]
        key = f"media{index}"
        files[key] = (name, stack.enter_context((path / name).open("rb")), mime)
        items.append({"type": kind, "media": f"attach://{key}"})
    if len(items) == 1:
        kind = items[0]["type"]
        return "sendPhoto" if kind == "photo" else "sendVideo", dict(data, caption=caption), {kind: files["media0"]}
    # Telegram albomga yagona izoh ko‘rsatishi uchun faqat birinchi faylga qo‘shiladi.
    if caption:
        items[0]["caption"] = caption
    return "sendMediaGroup", dict(data, media=json.dumps(items, ensure_ascii=False)), files


async def _send(client: httpx.AsyncClient, post: dict):
    try:
        with ExitStack() as stack:
            method, data, files = _request_body(post, stack)
            url = f"https://api.telegram.org/bot{settings.TG_CLEANER_TOKEN}/{method}"
            if files:
                response = await client.post(url, data=data, files=files)
            else:
                response = await client.post(url, json=data)
        payload = response.json()
    except FileNotFoundError:
        return "failed", "Postning media fayli serverda topilmadi."
    except (httpx.HTTPError, ValueError):
        return "unknown", "Telegram tasdig‘i kelmadi. Qayta rejalashdan oldin kanalni tekshiring."
    if isinstance(payload, dict) and payload.get("ok") is True:
        return "sent", ""
    if not isinstance(payload, dict) or response.status_code >= 500:
        return "unknown", "Telegram tasdig‘i kelmadi. Qayta rejalashdan oldin kanalni tekshiring."
    return "failed", str(payload.get("description") or "Telegram postni qabul qilmadi.")[:350]


def _claim():
    # Bir necha worker bir xil postni yubormasligi uchun reja tranzaksiyada band qilinadi.
    db.execute(
        """UPDATE telegram_scheduled_posts SET state = 'unknown', error = :error
           WHERE state = 'sending' AND started_at < now() - interval '10 minutes'""",
        {"error": "Yuborish tasdiqlanmadi. Qayta rejalashdan oldin kanalni tekshiring."},
    )
    return db.execute_returning(
        """UPDATE telegram_scheduled_posts SET state = 'sending', started_at = now()
           WHERE id = (
               SELECT id FROM telegram_scheduled_posts WHERE state = 'pending' AND publish_at <= now()
               ORDER BY publish_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
           ) RETURNING id, chat_id, caption, media, media_folder"""
    )


async def run_scheduler():
    async with httpx.AsyncClient(timeout=httpx.Timeout(50, connect=6)) as client:
        while True:
            try:
                post = await run_in_threadpool(_claim)
                if post:
                    state, error = await _send(client, post)
                    await run_in_threadpool(
                        db.execute,
                        "UPDATE telegram_scheduled_posts SET state = :state, error = :error "
                        "WHERE id = :id AND state = 'sending'",
                        {"id": post["id"], "state": state, "error": error},
                    )
                    if post["media_folder"]:
                        await run_in_threadpool(_discard, post["media_folder"])
                    continue
            except Exception as error:
                # HTTP istisnosi ichida maxfiy Bot API URL bo‘lishi mumkin.
                logger.error("Telegram rejasi siklida xato: %s", type(error).__name__)
            await asyncio.sleep(5)
