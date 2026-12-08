"""Manage uchun Meta Instagram API'ga faqat o'qish ko'prigi."""

from __future__ import annotations

import asyncio
import re

import httpx
from fastapi import Request

from .. import security
from ..config import settings
from ..errors import ApiError, success

_OBJECT_ID = re.compile(r"[a-zA-Z0-9_-]{1,512}={0,2}")


def _configured() -> bool:
    return bool(
        settings.INSTAGRAM_ACCESS_TOKEN
        and re.fullmatch(r"[0-9]{1,32}", settings.INSTAGRAM_ACCOUNT_ID)
        and re.fullmatch(r"v[0-9]{1,2}\.0", settings.INSTAGRAM_API_VERSION)
    )


async def _graph(path: str, **params):
    url = f"https://graph.instagram.com/{settings.INSTAGRAM_API_VERSION}/{path}"
    try:
        async with httpx.AsyncClient(timeout=4.4, follow_redirects=False) as client:
            response = await asyncio.wait_for(
                client.get(url, params=params, headers={
                    "Authorization": f"Bearer {settings.INSTAGRAM_ACCESS_TOKEN}",
                }),
                timeout=4.6,
            )
        data = response.json()
    except (httpx.HTTPError, ValueError, asyncio.TimeoutError) as error:
        raise ApiError("Instagram’dan javob olib bo‘lmadi.", 502) from error

    if not isinstance(data, dict):
        raise ApiError("Instagram javobi noto‘g‘ri.", 502)
    error = data.get("error") or {}
    code = error.get("code") if isinstance(error, dict) else None
    if response.status_code == 429 or code in {4, 17, 32, 613}:
        raise ApiError("Instagram so‘rovlar chegarasiga yetdi. Keyinroq yangilang.", 429)
    if response.status_code in {401, 403} or code in {10, 190, 200}:
        raise ApiError("Instagram ulanishi yoki ilova ruxsatlarini tekshiring.", 503)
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


async def messages(request: Request, conversation_id: str):
    security.require_admin(request)
    if not _configured():
        raise ApiError("Instagram ulanishi sozlanmagan.", 503)
    if not _OBJECT_ID.fullmatch(conversation_id):
        raise ApiError("Suhbat identifikatori noto‘g‘ri.", 422)

    # Ikkala so‘rovni bir vaqtda yuboramiz, javobni esa faqat inbox tekshiruvidan keyin beramiz.
    inbox, result = await asyncio.gather(
        _graph(f"{settings.INSTAGRAM_ACCOUNT_ID}/conversations", platform="instagram", fields="id", limit=25),
        _graph(conversation_id, fields="messages.limit(20){id,from,message,created_time}"),
        return_exceptions=True,
    )
    if isinstance(inbox, Exception):
        raise inbox
    if not any(str(row.get("id", "")) == conversation_id for row in _rows(inbox)):
        raise ApiError("Suhbat topilmadi. Ro‘yxatni yangilang.", 404)
    if isinstance(result, Exception):
        raise result
    items = []
    for row in _rows(result.get("messages")):
        sender = row.get("from")
        sender = sender if isinstance(sender, dict) else {}
        items.append({
            "sender": str(sender.get("username") or "Instagram"),
            "text": str(row.get("message") or ""),
            "created_time": row.get("created_time"),
        })
    items.sort(key=lambda item: str(item["created_time"] or ""), reverse=True)
    return _private({"messages": items})
