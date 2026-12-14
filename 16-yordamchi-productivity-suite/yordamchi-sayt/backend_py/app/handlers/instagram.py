"""Manage uchun Meta Instagram API'ga inbox va tasdiqlangan javoblar ko'prigi."""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import Request
from itsdangerous import BadData, URLSafeTimedSerializer
from starlette.concurrency import run_in_threadpool

from .. import db, security
from ..config import settings
from ..errors import ApiError, success

_OBJECT_ID = re.compile(r"[a-zA-Z0-9_:-]{1,512}={0,2}")
_TICKET_SECONDS = 25


class _MetaRejected(ApiError):
    """Meta xabar qabul qilinmaganini aniq bildirdi."""


def _configured() -> bool:
    return bool(
        settings.INSTAGRAM_ACCESS_TOKEN
        and re.fullmatch(r"[0-9]{1,32}", settings.INSTAGRAM_ACCOUNT_ID)
        and re.fullmatch(r"v[0-9]{1,2}\.0", settings.INSTAGRAM_API_VERSION)
    )


async def _graph(path: str, *, payload: dict | None = None, method: str | None = None,
                 timeout: float = 4.6,
                 rejected_message: str = "Instagram xabarni qabul qilmadi. Suhbatni yangilang.", **params):
    url = f"https://graph.instagram.com/{settings.INSTAGRAM_API_VERSION}/{path}"
    try:
        async with httpx.AsyncClient(timeout=timeout - 0.2, follow_redirects=False) as client:
            response = await asyncio.wait_for(
                client.request(method or ("GET" if payload is None else "POST"), url, params=params, json=payload, headers={
                    "Authorization": f"Bearer {settings.INSTAGRAM_ACCESS_TOKEN}",
                }),
                timeout=timeout,
            )
        data = response.json()
    except (httpx.HTTPError, ValueError, asyncio.TimeoutError) as error:
        raise ApiError("Instagram’dan javob olib bo‘lmadi.", 502) from error

    if not isinstance(data, dict):
        raise ApiError("Instagram javobi noto‘g‘ri.", 502)
    error = data.get("error") or {}
    code = error.get("code") if isinstance(error, dict) else None
    if response.status_code == 429 or code in {4, 17, 32, 613}:
        raise _MetaRejected("Instagram so‘rovlar chegarasiga yetdi. Keyinroq yangilang.", 429)
    if response.status_code in {401, 403} or code in {10, 190, 200}:
        raise _MetaRejected("Instagram ulanishi yoki ilova ruxsatlarini tekshiring.", 503)
    if 400 <= response.status_code < 500 and response.status_code not in {408, 409}:
        raise _MetaRejected(rejected_message, 422)
    if not response.is_success or error:
        raise ApiError("Instagram so‘rovni bajarmadi.", 502)
    return data


def _rows(data):
    rows = data.get("data") if isinstance(data, dict) else None
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def _private(payload: dict):
    response = success(payload)
    response.headers["Cache-Control"] = "no-store"
    return response


async def overview(request: Request):
    security.require_admin(request)
    if not _configured():
        return _private({"configured": False, "conversations": []})

    account, inbox = await asyncio.gather(
        _graph(settings.INSTAGRAM_ACCOUNT_ID, fields="id,username"),
        _graph(f"{settings.INSTAGRAM_ACCOUNT_ID}/conversations",
               platform="instagram", fields="id,updated_time,participants", limit=25),
    )
    account_id = str(account.get("id", ""))
    conversations = []
    for row in _rows(inbox):
        conversation_id = str(row.get("id", ""))
        if not _OBJECT_ID.fullmatch(conversation_id):
            continue
        other = next((
            item for item in _rows(row.get("participants"))
            if str(item.get("id", "")) not in {account_id, settings.INSTAGRAM_ACCOUNT_ID}
        ), {})
        conversations.append({
            "id": conversation_id,
            "username": str(other.get("username") or other.get("name") or "Instagram foydalanuvchisi"),
            "updated_time": row.get("updated_time"),
        })
    return _private({
        "configured": True, "username": str(account.get("username") or ""),
        "conversations": conversations,
    })


def _require_conversation(conversation_id: str) -> None:
    if not _configured():
        raise ApiError("Instagram ulanishi sozlanmagan.", 503)
    if not _OBJECT_ID.fullmatch(conversation_id):
        raise ApiError("Suhbat identifikatori noto‘g‘ri.", 422)


def _created_time(value):
    try:
        timestamp = re.sub(r"([+-][0-9]{2})([0-9]{2})$", r"\1:\2", str(value).replace("Z", "+00:00"))
        parsed = datetime.fromisoformat(timestamp)
        return parsed if parsed.tzinfo else None
    except ValueError:
        return None


async def _thread(conversation_id: str):
    _require_conversation(conversation_id)
    account = settings.INSTAGRAM_ACCOUNT_ID
    inbox, thread, profile = await asyncio.gather(
        _graph(f"{account}/conversations", platform="instagram", fields="id,participants", limit=25),
        _graph(conversation_id, fields="messages.limit(20){id,from,message,created_time}"),
        _graph(account, fields="id"),
        return_exceptions=True,
    )
    if isinstance(inbox, Exception):
        raise inbox
    match = next((row for row in _rows(inbox) if str(row.get("id", "")) == conversation_id), None)
    if not match:
        raise ApiError("Suhbat topilmadi. Ro‘yxatni yangilang.", 404)
    if isinstance(thread, Exception):
        raise thread
    if isinstance(profile, Exception):
        raise profile
    participants = {str(item.get("id") or "") for item in _rows(match.get("participants"))}
    own_ids = {account, str(profile.get("id") or account)}
    recipients = participants - own_ids - {""}
    recipient = next(iter(recipients)) if participants & own_ids and len(recipients) == 1 else ""
    rows = _rows(thread.get("messages"))
    rows.sort(key=lambda item: _created_time(item.get("created_time")) or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    return rows, recipient


def _sender(row):
    sender = row.get("from")
    return sender if isinstance(sender, dict) else {}


def _latest_inbound(rows, recipient: str) -> str:
    if not rows or not re.fullmatch(r"[0-9]{1,64}", recipient):
        return ""
    latest = rows[0]
    created = _created_time(latest.get("created_time"))
    message_id = str(latest.get("id") or "")
    if (str(_sender(latest).get("id") or "") == recipient
            and created and timedelta(0) <= datetime.now(timezone.utc) - created < timedelta(hours=24)
            and _OBJECT_ID.fullmatch(message_id)):
        return message_id
    return ""


async def messages(request: Request, conversation_id: str):
    security.require_admin(request)
    rows, recipient = await _thread(conversation_id)
    items = [{
        "sender": str(_sender(row).get("username") or "Instagram"),
        "text": str(row.get("message") or ""),
        "created_time": row.get("created_time"),
        "incoming": bool(recipient and str(_sender(row).get("id") or "") == recipient),
    } for row in rows]
    return _private({"messages": items, "reply_to": _latest_inbound(rows, recipient)})


def _tickets() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(settings.SESSION_SECRET, salt="instagram-review-reply")


def reply_ticket(request: Request, conversation_id: str, inbound_id: str):
    security.require_admin(request)
    _require_conversation(conversation_id)
    if not _OBJECT_ID.fullmatch(inbound_id):
        raise ApiError("Kiruvchi xabar identifikatori noto‘g‘ri.", 422)
    return _private({"ticket": _tickets().dumps([settings.INSTAGRAM_ACCOUNT_ID, conversation_id, inbound_id])})


async def reply(request: Request, body: dict):
    security.require_admin(request)
    text = body.get("text")
    ticket = body.get("ticket")
    if not isinstance(text, str) or not 0 < len(text.strip()) <= 1000:
        raise ApiError("Javob 1–1000 belgidan iborat bo‘lsin.", 422)
    if not isinstance(ticket, str) or len(ticket) > 2500:
        raise ApiError("Yuborishni qayta tasdiqlang.", 422)
    try:
        account, conversation_id, inbound_id = _tickets().loads(ticket, max_age=_TICKET_SECONDS)
    except (BadData, TypeError, ValueError):
        raise ApiError("Tasdiq muddati tugadi. Yuborishni qayta tasdiqlang.", 422) from None
    if account != settings.INSTAGRAM_ACCOUNT_ID:
        raise ApiError("Instagram akkaunti o‘zgargan. Sahifani yangilang.", 422)

    rows, recipient = await _thread(conversation_id)
    if _latest_inbound(rows, recipient) != inbound_id:
        raise ApiError("Javob yuborib bo‘lmaydi. Suhbatni yangilang.", 422)
    parameters = {"account": account, "inbound": inbound_id}
    claimed = await run_in_threadpool(db.execute_returning,
        "INSERT INTO instagram_reply_claims (account_id, inbound_id) "
        "VALUES (:account, :inbound) ON CONFLICT DO NOTHING RETURNING inbound_id", parameters)
    if not claimed:
        raise ApiError("Bu xabarga javob yuborilgan yoki jo‘natish holati tekshirilmoqda.", 422)

    try:
        await _graph(f"{account}/messages", payload={"recipient": {"id": recipient}, "message": {"text": text.strip()}})
    except _MetaRejected:
        await run_in_threadpool(db.execute,
            "DELETE FROM instagram_reply_claims WHERE account_id = :account AND inbound_id = :inbound", parameters)
        raise
    except ApiError:
        # Meta xabarni olgan-olmagani noma'lum bo'lsa takror jo'natmaymiz.
        raise ApiError("Yuborish holati noaniq. Suhbatni tekshiring.", 502) from None
    return _private({"sent": True})
