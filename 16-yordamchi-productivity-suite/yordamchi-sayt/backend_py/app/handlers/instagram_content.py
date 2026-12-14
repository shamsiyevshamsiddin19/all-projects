"""Meta tokeni orqali profil, kontent, statistika va izohlarni boshqarish."""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timedelta, timezone

from itsdangerous import BadData, URLSafeSerializer, URLSafeTimedSerializer

from ..config import settings
from ..errors import ApiError
from .instagram import _configured, _created_time, _graph, _private, _rows

_ID = re.compile(r"[0-9]{1,32}")
_CURSOR = re.compile(r"[A-Za-z0-9_/+=-]{1,1024}")
_MEDIA_FIELDS = (
    "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,"
    "timestamp,comments_count,like_count,is_comment_enabled"
)
_STORY_FIELDS = "id,media_type,media_url,thumbnail_url,permalink,timestamp"
_COMMENT_FIELDS = "id,text,from,hidden,timestamp,like_count"
_REJECTED = "Instagram amalni qabul qilmadi. Kontent yoki ruxsatlarni tekshiring."


def account_id() -> str:
    if not _configured():
        raise ApiError("Meta Instagram ulanishi serverda sozlanmagan.", 422)
    return settings.INSTAGRAM_ACCOUNT_ID


def _tickets(kind: str):
    return URLSafeTimedSerializer(settings.SESSION_SECRET, salt=f"instagram-content-{kind}")


def _grant(kind: str, object_id: str) -> str:
    return _tickets(kind).dumps([account_id(), object_id])


def _target(kind: str, ticket: str) -> str:
    try:
        if not isinstance(ticket, str) or len(ticket) > 500:
            raise ValueError()
        account, object_id = _tickets(kind).loads(ticket, max_age=7200)
        if account == account_id() and _ID.fullmatch(object_id):
            return object_id
    except (BadData, ValueError, TypeError):
        pass
    raise ApiError("Kontent ro‘yxatini yangilang va amalni takrorlang.", 422)


def _page(data: dict) -> str:
    paging = data.get("paging") or {}
    value = (paging.get("cursors") or {}).get("after", "")
    # Meta next URL'iga access token qo‘shishi mumkin. Mijoz faqat kursorni oladi.
    return value if paging.get("next") and _CURSOR.fullmatch(value or "") else ""


def _query(after: str, **params):
    if after and not _CURSOR.fullmatch(after):
        raise ApiError("Ro‘yxat kursori noto‘g‘ri.", 422)
    return dict(params, after=after) if after else params


def _metric_rows(data: dict) -> list:
    return [
        {
            "name": row.get("name"),
            "value": (row.get("total_value") or {}).get("value"),
            "values": row.get("values") or [],
        }
        for row in _rows(data)
    ]


def _insights_period(days: str) -> dict:
    if days not in {"7", "14", "30"}:
        raise ApiError("Davr 7, 14 yoki 30 kun bo‘lishi kerak.", 422)
    end = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return {"since": int((end - timedelta(days=int(days))).timestamp()), "until": int(end.timestamp()), "period": "day"}


async def activity(kind: str, days: str = "7"):
    metrics = {"followers": ("follower_count", "time_series"), "likes": ("likes", "total_value")}
    if kind not in metrics:
        raise ApiError("Faollik turini tanlang.", 422)
    period = _insights_period(days)
    metric, metric_type = metrics[kind]
    data = await _graph(f"{account_id()}/insights", metric=metric, metric_type=metric_type, **period,
                        rejected_message="Meta bu davr uchun faollik statistikasini qaytarmadi.")
    return _private({"insights": _metric_rows(data)})


async def profile(days: str = "7"):
    period = _insights_period(days)
    account = account_id()
    info, quota, reach, totals = await asyncio.gather(
        _graph(account, fields="id,username,name,account_type,profile_picture_url,followers_count,follows_count,media_count"),
        _graph(f"{account}/content_publishing_limit", fields="quota_usage,config"),
        _graph(f"{account}/insights", metric="reach", **period),
        _graph(f"{account}/insights", metric="views,accounts_engaged,total_interactions,profile_links_taps",
               metric_type="total_value", **period),
        return_exceptions=True,
    )
    if isinstance(info, Exception):
        raise info
    limits = _rows(quota) if isinstance(quota, dict) else []
    return _private({
        "account": info,
        "period": period,
        "quota": limits[0] if limits else None,
        "quota_error": quota.message if isinstance(quota, ApiError) else "",
        "insights": [metric for result in (totals, reach) if isinstance(result, dict) for metric in _metric_rows(result)],
        "insights_error": reach.message if isinstance(reach, ApiError) else "",
    })


def _detail_refs():
    return URLSafeSerializer(settings.SESSION_SECRET, salt="instagram-media-detail")


def detail_target(ref: str):
    account = account_id()
    try:
        if not ref or len(ref) > 500:
            raise ValueError()
        owner, media_id, collection = _detail_refs().loads(ref)
        if owner != account or not _ID.fullmatch(media_id) or collection not in {"media", "stories"}:
            raise ValueError()
    except (BadData, TypeError, ValueError):
        raise ApiError("Nashr havolasi yaroqsiz. Kontent ro‘yxatidan qayta oching.", 422) from None

    return account, media_id, collection == "media"


async def media_detail(ref: str):
    account, media_id, is_post = detail_target(ref)
    fields = _MEDIA_FIELDS if is_post else _STORY_FIELDS
    message = "Bu nashr akkauntda mavjud emas yoki unga kirish cheklangan."
    try:
        data = await _graph(media_id, fields=fields + ",username,shortcode", rejected_message=message)
    except ApiError as exc:
        if exc.status != 422:
            raise
        data = await _graph(media_id, fields=fields, rejected_message=message)
    if data.get("id") != media_id:
        raise ApiError("Nashr ma’lumoti topilmadi.", 404)
    return _private({
        "item": dict(data, ticket=_grant("media", media_id), detail_ref=ref),
        "account": account,
        "is_post": is_post,
    })


async def library(collection: str, after: str):
    if collection not in {"media", "stories"}:
        raise ApiError("Kontent bo‘limini tanlang.", 422)
    account = account_id()
    fields = _MEDIA_FIELDS if collection == "media" else _STORY_FIELDS
    data = await _graph(f"{account}/{collection}", **_query(after, fields=fields, limit=24))
    items = []
    for item in _rows(data):
        object_id = str(item.get("id", ""))
        if _ID.fullmatch(object_id):
            ref = _detail_refs().dumps([account, object_id, collection])
            items.append(dict(item, ticket=_grant("media", object_id), detail_ref=ref))
    return _private({"items": items, "after": _page(data)})


async def media_insights(ticket: str):
    media_id = _target("media", ticket)
    try:
        result = await _graph(f"{media_id}/insights", metric="reach,views,saved,shares", rejected_message=_REJECTED)
    except ApiError as exc:
        if exc.status != 422:
            raise
        result = await _graph(f"{media_id}/insights", metric="reach", rejected_message=_REJECTED)
    return _private({"insights": _metric_rows(result)})


async def media_children(ticket: str):
    media_id = _target("media", ticket)
    data = await _graph(f"{media_id}/children", fields="id,media_type,media_url,thumbnail_url", limit=20)
    return _private({"items": _rows(data)})


async def comments(ticket: str, after: str, *, replies: bool = False):
    target = _target("comment" if replies else "media", ticket)
    edge = "replies" if replies else "comments"
    fields = _COMMENT_FIELDS if replies else _COMMENT_FIELDS + ",replies.limit(1){id}"
    used = set()
    cursor = after
    for _ in range(3):
        data = await _graph(f"{target}/{edge}", **_query(cursor, fields=fields, limit=20))
        next_cursor = _page(data)
        used.add(cursor)
        if _rows(data) or not next_cursor or next_cursor in used:
            break
        cursor = next_cursor
    items = []
    for item in _rows(data):
        comment_id = str(item.get("id", ""))
        if not _ID.fullmatch(comment_id):
            continue
        timestamp = _created_time(item.get("timestamp"))
        items.append({
            "id": comment_id,
            "ticket": _grant("comment", comment_id),
            "username": (item.get("from") or {}).get("username") or item.get("username", ""),
            "has_replies": bool(_rows(item["replies"])) if isinstance(item.get("replies"), dict) else None,
            "text": item.get("text", ""),
            "timestamp": item.get("timestamp"),
            "hidden": bool(item.get("hidden")),
            "likes": item.get("like_count"),
            "private_reply_available": bool(
                timestamp and timedelta(0) <= datetime.now(timezone.utc) - timestamp < timedelta(days=7)
            ),
        })
    return _private({"items": items, "after": "" if next_cursor in used else next_cursor})


async def moderate(request):
    async with request.form(max_files=0, max_fields=3, max_part_size=8192) as form:
        action, ticket, message = (form.get(key, "") for key in ("operation", "ticket", "message"))
    if not all(isinstance(value, str) for value in (action, ticket, message)):
        raise ApiError("Izoh amali noto‘g‘ri.", 422)
    if action in {"enable_comments", "disable_comments"}:
        result = await _graph(_target("media", ticket), payload={"comment_enabled": action == "enable_comments"},
                              rejected_message=_REJECTED)
    elif action in {"hide", "show", "delete", "reply", "private_reply"}:
        comment_id = _target("comment", ticket)
        if action in {"hide", "show"}:
            result = await _graph(comment_id, payload={"hide": action == "hide"}, rejected_message=_REJECTED)
        elif action == "delete":
            result = await _graph(comment_id, method="DELETE", rejected_message=_REJECTED)
        else:
            if not 0 < len(message.strip()) <= 1000:
                raise ApiError("Javob 1–1000 belgidan iborat bo‘lsin.", 422)
            if action == "reply":
                result = await _graph(f"{comment_id}/replies", payload={"message": message.strip()},
                                      rejected_message=_REJECTED)
            else:
                item = await _graph(comment_id, fields="timestamp")
                timestamp = _created_time(item.get("timestamp"))
                if not timestamp or not timedelta(0) <= datetime.now(timezone.utc) - timestamp < timedelta(days=7):
                    raise ApiError("Shaxsiy javobni izoh yozilganidan keyin 7 kun ichida yuborish mumkin.", 422)
                result = await _graph(f"{account_id()}/messages", payload={
                    "recipient": {"comment_id": comment_id}, "message": {"text": message.strip()},
                }, rejected_message=_REJECTED)
    else:
        raise ApiError("Izoh amalini tanlang.", 422)
    if not (result.get("success") is True or result.get("id") or result.get("message_id")):
        raise ApiError("Instagram amal bajarilganini tasdiqlamadi. Ro‘yxatni yangilang.", 502)
    return _private({"done": True})
