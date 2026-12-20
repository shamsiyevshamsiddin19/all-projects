"""Telegram guruh va kanallaridagi xizmat xabarlarini tozalash."""

from __future__ import annotations

import hmac
import json
import re
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.request import Request as HTTPRequest, urlopen

from fastapi import Request
from starlette.concurrency import run_in_threadpool

from .. import db
from ..config import settings
from ..errors import ApiError, success

CHAT_TYPES = {"group", "supergroup", "channel"}
SERVICE_EVENTS = {
    "new_chat_photo": "Rasm almashtirildi",
    "delete_chat_photo": "Rasm olib tashlandi",
    "new_chat_title": "Nom o‘zgartirildi",
    "new_chat_members": "A’zo qo‘shildi",
    "left_chat_member": "A’zo chiqdi",
    "pinned_message": "Xabar mahkamlandi",
    "message_auto_delete_timer_changed": "Avtomatik o‘chirish sozlandi",
}
CHAT_FIELDS = "chat_id, kind, title, present, can_delete, enabled, deleted_count, last_event, last_deleted_at, last_error"


@dataclass
class TelegramError(Exception):
    code: int
    description: str = ""


def _telegram(method: str, payload: dict | None = None):
    token = settings.TG_CLEANER_TOKEN
    if not token:
        raise TelegramError(503)
    url = f"https://api.telegram.org/bot{token}/{method}"
    call = HTTPRequest(url, data=json.dumps(payload or {}).encode(), headers={"Content-Type": "application/json"})
    try:
        with urlopen(call, timeout=5) as response:
            result = json.load(response)
    except HTTPError as error:
        with error:
            try:
                result = json.load(error)
            except (ValueError, OSError):
                raise TelegramError(error.code) from None
    except (URLError, OSError, ValueError):
        raise TelegramError(503) from None
    if not result.get("ok"):
        raise TelegramError(int(result.get("error_code", 502)), str(result.get("description", "")))
    return result["result"]


def _id(value) -> int | None:
    if type(value) is int and -(2**52) < value < 2**52 and value != 0:
        return value
    return None


def _is_present(member: dict) -> bool:
    status = member.get("status")
    return status in {"creator", "administrator", "member"} or (
        status == "restricted" and member.get("is_member") is True
    )


def _can_delete(kind: str, member: dict) -> bool:
    return member.get("status") == "administrator" and (
        kind == "group" or member.get("can_delete_messages") is True
    )


def _chat_params(chat: dict, member: dict) -> dict | None:
    chat_id, kind = _id(chat.get("id")), chat.get("type")
    if not chat_id or kind not in CHAT_TYPES:
        return None
    return {
        "id": chat_id,
        "kind": kind,
        "title": str(chat.get("title") or chat_id)[:255],
        "present": _is_present(member),
        "can_delete": _can_delete(kind, member),
    }


def _membership(update: dict, change: dict) -> None:
    params = _chat_params(change.get("chat") or {}, change.get("new_chat_member") or {})
    if params is None or not _id(change.get("date")) or not _id(update.get("update_id")):
        return
    inviter_id = _id((change.get("from") or {}).get("id"))
    auto_enable = bool(inviter_id and inviter_id == settings.TG_CLEANER_OWNER_ID and params["can_delete"])
    params.update(at=change["date"], update_id=update["update_id"], auto_enable=auto_enable)
    db.execute(
        """INSERT INTO telegram_cleaner_chats
           (chat_id, kind, title, present, can_delete, membership_at, membership_update_id, enabled)
           VALUES (:id, :kind, :title, :present, :can_delete, :at, :update_id, :auto_enable)
           ON CONFLICT (chat_id) DO UPDATE SET
             kind = excluded.kind, title = excluded.title, present = excluded.present,
             can_delete = excluded.can_delete, last_error = '',
             enabled = excluded.present AND (
               telegram_cleaner_chats.enabled OR
               (excluded.enabled AND NOT telegram_cleaner_chats.manually_configured)
             ),
             membership_at = excluded.membership_at, membership_update_id = excluded.membership_update_id
           WHERE (telegram_cleaner_chats.membership_at, telegram_cleaner_chats.membership_update_id)
               < (excluded.membership_at, excluded.membership_update_id)""",
        params,
    )


def _delete_service(message: dict) -> None:
    # Muhokama guruhiga yuborilgan postlar va business update'lar bu yerga kirmaydi.
    event = next((key for key in SERVICE_EVENTS if message.get(key)), None)
    chat = message.get("chat") or {}
    chat_id, message_id = _id(chat.get("id")), _id(message.get("message_id"))
    if not event or chat.get("type") not in CHAT_TYPES or not chat_id or not message_id or message.get("is_automatic_forward"):
        return
    if not db.fetch_value(
        "SELECT enabled AND present AND can_delete FROM telegram_cleaner_chats WHERE chat_id = :id",
        {"id": chat_id},
    ):
        return
    try:
        _telegram("deleteMessage", {"chat_id": chat_id, "message_id": message_id})
    except TelegramError as error:
        if error.code == 429 or error.code >= 500:
            raise ApiError("Telegram vaqtincha javob bermadi.", 503) from None
        if "message to delete not found" in error.description.lower():
            return
        db.execute(
            "UPDATE telegram_cleaner_chats SET last_error = :error WHERE chat_id = :id",
            {"id": chat_id, "error": "Telegram bu xabarni o‘chira olmadi. Administrator huquqlarini tekshiring."},
        )
        return
    db.execute(
        """UPDATE telegram_cleaner_chats SET deleted_count = deleted_count + 1, last_event = :event,
           last_deleted_at = now(), last_error = '', title = COALESCE(:title, title)
           WHERE chat_id = :id""",
        {"id": chat_id, "event": SERVICE_EVENTS[event], "title": (chat.get("title") or "")[:255] or None},
    )


def handle_update(update: dict) -> None:
    change = update.get("my_chat_member")
    if isinstance(change, dict):
        _membership(update, change)
        return
    message = update.get("message") or update.get("channel_post")
    if isinstance(message, dict):
        _delete_service(message)


async def webhook(request: Request):
    if request.method != "POST":
        raise ApiError("So‘rov usuli noto‘g‘ri.", 405)
    secret = settings.TG_CLEANER_WEBHOOK_SECRET
    header = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    if not secret or not hmac.compare_digest(secret.encode(), header.encode()):
        raise ApiError("So‘rovga ruxsat berilmadi.", 403)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 512 * 1024:
            raise ApiError("So‘rov hajmi katta.", 413)
        body.extend(chunk)
    try:
        update = json.loads(body)
    except (ValueError, UnicodeError):
        raise ApiError("Telegram so‘rovi noto‘g‘ri.", 400) from None
    if not isinstance(update, dict):
        raise ApiError("Telegram so‘rovi noto‘g‘ri.", 400)
    await run_in_threadpool(handle_update, update)
    return success()


def list_chats():
    rows = db.fetch_all(
        f"SELECT {CHAT_FIELDS} FROM telegram_cleaner_chats WHERE present ORDER BY enabled DESC, lower(title), chat_id"
    )
    chats = [dict(row, chat_id=str(row["chat_id"]), last_deleted_at=(
        row["last_deleted_at"].isoformat() if row["last_deleted_at"] else None
    )) for row in rows]
    response = success({"username": settings.TG_CLEANER_USERNAME, "chats": chats})
    response.headers["Cache-Control"] = "private, no-store"
    return response


def configure_chat(action: str, values):
    supplied = values.get("chat_id")
    if not isinstance(supplied, str):
        raise ApiError("Kanal yoki guruh identifikatorini kiriting.", 422)
    supplied = supplied.strip()
    if re.fullmatch(r"-[0-9]{1,16}", supplied):
        chat_id = _id(int(supplied))
    elif action == "telegram_cleaner_connect" and re.fullmatch(r"@[A-Za-z0-9_]{5,32}", supplied):
        chat_id = supplied
    else:
        chat_id = None
    if not chat_id:
        raise ApiError("Telegram @username yoki manfiy chat ID kiriting.", 422)
    toggle = action == "telegram_cleaner_toggle"
    enabled = values.get("enabled")
    if toggle and enabled not in {"1", "0"}:
        raise ApiError("Holat qiymati noto‘g‘ri.", 422)
    if toggle and enabled == "0":
        db.execute("UPDATE telegram_cleaner_chats SET enabled = FALSE, manually_configured = TRUE WHERE chat_id = :id", {"id": chat_id})
        return list_chats()

    try:
        chat = _telegram("getChat", {"chat_id": chat_id})
        bot_id = int(settings.TG_CLEANER_TOKEN.split(":", 1)[0])
        member = _telegram("getChatMember", {"chat_id": chat["id"], "user_id": bot_id})
    except TelegramError as error:
        if error.code >= 500 or error.code == 429:
            raise ApiError("Telegram vaqtincha javob bermadi.", 503) from None
        raise ApiError("Chat topilmadi. Avval botni guruh yoki kanalga qo‘shing.", 422) from None

    params = _chat_params(chat, member)
    if not params or not params["present"]:
        raise ApiError("Avval botni shu guruh yoki kanalga qo‘shing.", 422)
    if toggle and not params["can_delete"]:
        raise ApiError("Botga «Xabarlarni o‘chirish» administrator huquqini bering.", 422)
    params["enable"] = toggle
    db.execute(
        """INSERT INTO telegram_cleaner_chats (chat_id, kind, title, present, can_delete, enabled, manually_configured)
           VALUES (:id, :kind, :title, :present, :can_delete, :enable, :enable)
           ON CONFLICT (chat_id) DO UPDATE SET kind = excluded.kind, title = excluded.title,
             present = excluded.present, can_delete = excluded.can_delete,
             enabled = telegram_cleaner_chats.enabled OR excluded.enabled,
             manually_configured = telegram_cleaner_chats.manually_configured OR excluded.manually_configured,
             last_error = '' """,
        params,
    )
    return list_chats()
