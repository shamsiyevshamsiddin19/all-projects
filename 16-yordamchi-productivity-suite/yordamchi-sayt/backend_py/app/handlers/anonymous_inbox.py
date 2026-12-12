"""Anonymous text conversations from the public page and Telegram bot."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import urllib.error
import urllib.request
from functools import lru_cache
from html import escape
from pathlib import Path

from fastapi import Request
from sqlalchemy import text
from starlette.concurrency import run_in_threadpool

from .. import db, security
from ..config import settings
from ..errors import ApiError, json_response, success

log = logging.getLogger("yordamchi.anonymous_inbox")
COOKIE = "yordamchi_anon_chat"
PUBLIC = {"anon_public_chat", "anon_public_send", "anon_telegram"}
ADMIN = {"anon_threads", "anon_thread", "anon_reply", "anon_retry", "anon_pair", "anon_profile_photo"}
TEXT_LIMIT = 3000
TOKEN_FORMAT = re.compile(r"[A-Za-z0-9_-]{24,64}")
AVATAR_LIMIT = 96 * 1024
PROFILE = """CASE WHEN p.shared THEN json_build_object(
    'first_name', p.first_name, 'last_name', p.last_name, 'username', p.username,
    'photo_version', CASE WHEN p.avatar IS NOT NULL THEN p.avatar_version END
) END AS profile"""
COLUMNS = """
m.id, m.direction, m.body, to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
CASE WHEN quoted.id IS NOT NULL THEN json_build_object(
    'id', quoted.id, 'direction', quoted.direction, 'body', left(quoted.body, 220)
) END AS reply_to,
CASE WHEN m.direction='incoming' THEN EXISTS (
    SELECT 1 FROM anon_messages answer WHERE answer.reply_to_id=m.id
        AND answer.thread_id=m.thread_id AND answer.direction='outgoing'
) ELSE false END AS answered,
CASE WHEN telegram.purpose = 'reply' THEN
    CASE WHEN telegram.telegram_message_id IS NOT NULL THEN 'sent'
         WHEN telegram.attempts >= 5 THEN 'failed'
         ELSE 'pending' END
END AS delivery
"""

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS anon_threads (
        id BIGSERIAL PRIMARY KEY,
        web_key TEXT UNIQUE,
        telegram_chat BIGINT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS anon_messages (
        id BIGSERIAL PRIMARY KEY,
        thread_id BIGINT NOT NULL REFERENCES anon_threads(id),
        direction TEXT NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
        body TEXT NOT NULL,
        event_key TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        seen BOOLEAN NOT NULL DEFAULT false
    )""",
    """CREATE INDEX IF NOT EXISTS anon_messages_thread_idx
        ON anon_messages (thread_id, id DESC)""",
    """CREATE TABLE IF NOT EXISTS anon_telegram_profiles (
        thread_id BIGINT PRIMARY KEY REFERENCES anon_threads(id),
        source_id BIGINT NOT NULL,
        shared BOOLEAN NOT NULL,
        first_name TEXT,
        last_name TEXT,
        username TEXT,
        avatar BYTEA
    )""",
    """ALTER TABLE anon_telegram_profiles
        ADD COLUMN IF NOT EXISTS avatar_version BIGINT NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS avatar_checked_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS avatar_due_at TIMESTAMPTZ""",
    """CREATE INDEX IF NOT EXISTS anon_avatar_due_idx ON anon_telegram_profiles (avatar_due_at)
        WHERE shared AND avatar_due_at IS NOT NULL""",
    """ALTER TABLE anon_messages
        ADD COLUMN IF NOT EXISTS reply_to_id BIGINT REFERENCES anon_messages(id),
        ADD COLUMN IF NOT EXISTS telegram_source_chat BIGINT,
        ADD COLUMN IF NOT EXISTS telegram_source_id BIGINT""",
    """CREATE INDEX IF NOT EXISTS anon_telegram_source_idx
        ON anon_messages (telegram_source_chat, telegram_source_id)
        WHERE telegram_source_id IS NOT NULL""",
    """CREATE INDEX IF NOT EXISTS anon_answered_idx
        ON anon_messages (reply_to_id) WHERE direction='outgoing' AND reply_to_id IS NOT NULL""",
    """CREATE TABLE IF NOT EXISTS anon_bot_owner (
        singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
        chat_id BIGINT,
        pair_hash TEXT,
        pair_expires TIMESTAMPTZ
    )""",
    """CREATE TABLE IF NOT EXISTS anon_telegram_outbox (
        message_id BIGINT PRIMARY KEY REFERENCES anon_messages(id),
        purpose TEXT NOT NULL CHECK (purpose IN ('notify', 'reply')),
        chat_id BIGINT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt TIMESTAMPTZ NOT NULL DEFAULT now(),
        telegram_message_id BIGINT
    )""",
    """CREATE INDEX IF NOT EXISTS anon_outbox_pending_idx
        ON anon_telegram_outbox (next_attempt)
        WHERE telegram_message_id IS NULL AND attempts < 5""",
)


def init_schema():
    with db.tx() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(616883602)"))
        for statement in SCHEMA:
            conn.execute(text(statement))


@lru_cache(maxsize=1)
def bot_config():
    path = os.getenv("ANON_BOT_CONFIG", "").strip()
    if not path:
        return {}
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        log.error("Anonymous bot configuration could not be read")
        return {}
    if (
        isinstance(data, dict)
        and re.fullmatch(r"\d+:[A-Za-z0-9_-]+", str(data.get("token", "")))
        and TOKEN_FORMAT.fullmatch(str(data.get("webhook_secret", "")))
        and re.fullmatch(r"[A-Za-z0-9_]{5,32}", str(data.get("username", "")))
    ):
        return data
    log.error("Anonymous bot configuration is incomplete")
    return {}


def _digest(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _text(value) -> str:
    normalized = value.strip() if isinstance(value, str) else ""
    if not normalized or len(normalized) > TEXT_LIMIT or "\x00" in normalized:
        raise ApiError(f"Xabar 1–{TEXT_LIMIT} belgi bo‘lishi kerak.", 422)
    return normalized


def _number(value, default=0) -> int:
    try:
        number = int(value)
        return number if 0 < number <= 2**63 - 1 else default
    except (TypeError, ValueError):
        return default


def _event(value):
    if not isinstance(value, str) or not TOKEN_FORMAT.fullmatch(value):
        raise ApiError("Xabar raqami noto‘g‘ri.", 422)
    return value


def _fresh(payload):
    response = success(payload)
    response.headers["Cache-Control"] = "private, no-store"
    return response


def _messages(thread_id, before):
    rows = db.fetch_all(
        f"""SELECT {COLUMNS} FROM anon_messages m
            LEFT JOIN anon_telegram_outbox telegram ON telegram.message_id=m.id
            LEFT JOIN anon_messages quoted ON quoted.id=m.reply_to_id AND quoted.thread_id=m.thread_id
            WHERE m.thread_id=:thread AND (:before=0 OR m.id<:before)
            ORDER BY m.id DESC LIMIT 51""",
        {"thread": thread_id, "before": before},
    )
    items = list(reversed(rows[:50]))
    return {"messages": items, "older": items[0]["id"] if len(rows) > 50 else None}


def _quoted_message(value):
    if value is None:
        return None
    quoted = _number(value)
    if not quoted or isinstance(value, bool):
        raise ApiError("Javob berilayotgan xabar noto‘g‘ri.", 422)
    return quoted


def _append(conn, thread, direction, body, event_key, recipient=None, *,
            reply_to=None, source_chat=None, source_id=None):
    if reply_to and not conn.execute(
        text("SELECT 1 FROM anon_messages WHERE thread_id=:thread AND id=:reply"),
        {"thread": thread, "reply": reply_to},
    ).scalar_one_or_none():
        raise ApiError("Tanlangan xabar shu suhbatda topilmadi.", 404)
    msg = conn.execute(
        text("""INSERT INTO anon_messages
                (thread_id, direction, body, event_key, reply_to_id, telegram_source_chat, telegram_source_id)
                VALUES (:thread, :direction, :body, :event, :reply, :source_chat, :source_id)
                ON CONFLICT (event_key) DO NOTHING RETURNING id"""),
        {"thread": thread, "direction": direction, "body": body, "event": event_key,
         "reply": reply_to, "source_chat": source_chat, "source_id": source_id},
    ).scalar_one_or_none()
    if msg is None:
        return
    purpose = "reply" if direction == "outgoing" else "notify"
    if purpose == "notify" and bot_config():
        recipient = conn.execute(text("SELECT chat_id FROM anon_bot_owner")).scalar_one_or_none()
    if recipient:
        conn.execute(
            text("""INSERT INTO anon_telegram_outbox (message_id, chat_id, purpose)
                    VALUES (:id,:recipient,:purpose)"""),
            {"id": msg, "recipient": recipient, "purpose": purpose},
        )
    return msg


def _public_send(web_key, body):
    message = _text(body.get("text"))
    event = _event(body.get("nonce"))
    with db.tx() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": web_key})
        thread = conn.execute(
            text("""INSERT INTO anon_threads (web_key) VALUES (:key)
                    ON CONFLICT (web_key) DO UPDATE SET web_key=excluded.web_key RETURNING id"""),
            {"key": web_key},
        ).scalar_one()
        event_key = f"web:{thread}:{event}"
        exists = conn.execute(
            text("SELECT 1 FROM anon_messages WHERE event_key=:event"), {"event": event_key},
        ).scalar_one_or_none()
        if not exists:
            hits = conn.execute(
                text("""SELECT count(*) FROM anon_messages WHERE thread_id=:id AND direction='incoming'
                        AND created_at > now()-interval '1 minute'"""), {"id": thread},
            ).scalar_one()
            if hits >= 8:
                raise ApiError("Xabarlar tez yuborilyapti. Bir daqiqa kuting.", 429)
            _append(conn, thread, "incoming", message, event_key, reply_to=_quoted_message(body.get("reply_to")))
    return thread


def public_chat(request, body, send):
    raw = request.cookies.get(COOKIE, "")
    fresh_cookie = not TOKEN_FORMAT.fullmatch(raw)
    if fresh_cookie:
        raw = secrets.token_urlsafe(32)
    key = _digest(raw)
    thread = _public_send(key, body) if send else db.fetch_value(
        "SELECT id FROM anon_threads WHERE web_key=:key", {"key": key},
    )
    data = _messages(thread, _number(request.query_params.get("before"))) if thread else {"messages": [], "older": None}
    if config := bot_config():
        data["telegram_url"] = f"https://t.me/{config['username']}"
    response = _fresh(data)
    if fresh_cookie:
        response.set_cookie(COOKIE, raw, max_age=60 * 60 * 24 * 180, httponly=True,
                            secure=settings.SESSION_HTTPS_ONLY, samesite="strict", path="/api")
    return response


def admin_action(request, action, body):
    security.require_admin(request)
    if action == "anon_profile_photo":
        avatar = db.fetch_value(
            """SELECT avatar FROM anon_telegram_profiles
               WHERE thread_id=:thread AND avatar_version=:version AND shared""",
            {"thread": _number(request.query_params.get("thread")),
             "version": _number(request.query_params.get("version"))},
        )
        if not avatar:
            raise ApiError("Profil rasmi mavjud emas.", 404)
        return _fresh({"photo": base64.b64encode(avatar).decode("ascii")})
    if action == "anon_threads":
        before = _number(request.query_params.get("before"))
        rows = db.fetch_all(
            f"""SELECT t.id, CASE WHEN t.telegram_chat IS NOT NULL THEN 'telegram' ELSE 'web' END AS channel,
                      {PROFILE},
                      latest.id AS last_id, latest.body AS preview, latest.created_at::text AS updated_at,
                      (SELECT count(*) FROM anon_messages m
                       WHERE m.thread_id=t.id AND m.direction='incoming' AND NOT m.seen) AS unread
               FROM anon_threads t
               LEFT JOIN anon_telegram_profiles p ON p.thread_id=t.id
               JOIN LATERAL (SELECT id, body, created_at FROM anon_messages
                             WHERE thread_id=t.id ORDER BY id DESC LIMIT 1) latest ON true
               WHERE (:before=0 OR latest.id<:before) ORDER BY latest.id DESC LIMIT 51""",
            {"before": before},
        )
        return _fresh({"threads": rows[:50], "older": rows[49]["last_id"] if len(rows) > 50 else None,
                       "bot_ready": bool(bot_config()),
                       "bot_paired": bool(db.fetch_value("SELECT chat_id FROM anon_bot_owner"))})
    if action == "anon_pair":
        config = bot_config()
        if not config:
            raise ApiError("Telegram boti hali ulanmagan.", 503)
        code = secrets.token_urlsafe(24)
        db.execute(
            """INSERT INTO anon_bot_owner (pair_hash, pair_expires) VALUES (:key, now()+interval '10 minutes')
               ON CONFLICT (singleton) DO UPDATE SET pair_hash=excluded.pair_hash, pair_expires=excluded.pair_expires""",
            {"key": _digest(code)},
        )
        return _fresh({"url": f"https://t.me/{config['username']}?start=owner_{code}"})

    thread_id = _number(body.get("thread") if action in {"anon_reply", "anon_retry"} else
                        request.query_params.get("thread"))
    thread = db.fetch_one(
        f"""SELECT t.id, t.telegram_chat, {PROFILE}
            FROM anon_threads t LEFT JOIN anon_telegram_profiles p ON p.thread_id=t.id
            WHERE t.id=:id""", {"id": thread_id},
    )
    if not thread:
        raise ApiError("Suhbat topilmadi.", 404)
    if action == "anon_reply":
        if thread["telegram_chat"] and not bot_config():
            raise ApiError("Telegram boti hozir ulanmagan.", 503)
        with db.tx() as conn:
            _append(conn, thread_id, "outgoing", _text(body.get("text")),
                    f"admin:{thread_id}:{_event(body.get('nonce'))}", thread["telegram_chat"],
                    reply_to=_quoted_message(body.get("reply_to")))
    elif action == "anon_retry":
        if not bot_config():
            raise ApiError("Telegram boti hozir ulanmagan.", 503)
        updated = db.execute(
            """UPDATE anon_telegram_outbox o SET attempts=0, next_attempt=now()
               FROM anon_messages m WHERE o.message_id=m.id AND m.thread_id=:thread
               AND m.id=:message AND o.purpose='reply'
               AND o.telegram_message_id IS NULL AND o.attempts>=5""",
            {"thread": thread_id, "message": _number(body.get("message"))},
        )
        if not updated:
            raise ApiError("Bu xabar qayta yuborishga tayyor emas.", 409)
    data = _messages(thread_id, _number(request.query_params.get("before")))
    data["profile"] = thread["profile"]
    data["channel"] = "telegram" if thread["telegram_chat"] else "web"
    if data["messages"] and not request.query_params.get("before"):
        db.execute(
            """UPDATE anon_messages SET seen=true WHERE thread_id=:id AND direction='incoming'
               AND NOT seen AND id<=:last""", {"id": thread_id, "last": data["messages"][-1]["id"]},
        )
    return _fresh(data)


def _telegram_response(chat_id, message):
    return json_response({"method": "sendMessage", "chat_id": chat_id, "text": message,
                          "parse_mode": "HTML"})


def _profile_avatar(chat_id):
    config = bot_config()
    if not config:
        return None
    token = config["token"]

    def call(method, payload):
        request = urllib.request.Request(f"https://api.telegram.org/bot{token}/{method}",
                                         json.dumps(payload).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=3) as response:
            return json.load(response)["result"]

    photos = call("getUserProfilePhotos", {"user_id": chat_id, "limit": 1}).get("photos")
    if not photos or not photos[0]:
        return None
    smallest = min(photos[0], key=lambda image: image["width"] * image["height"])
    file = call("getFile", {"file_id": smallest["file_id"]}).get("file_path", "")
    if not re.fullmatch(r"photos/[A-Za-z0-9_.-]+\.jpg", file):
        return None
    with urllib.request.urlopen(f"https://api.telegram.org/file/bot{token}/{file}", timeout=3) as response:
        data = response.read(AVATAR_LIMIT + 1)
    return data if len(data) <= AVATAR_LIMIT and data.startswith(b"\xff\xd8\xff") else None


def _save_profile(conn, thread, chat_id, message, *, share=None):
    sender = message.get("from")
    source_id = _number(message.get("message_id"))
    if not source_id or not isinstance(sender, dict) or _number(sender.get("id")) != chat_id:
        return
    visible = share is not False

    def field(name, limit):
        value = sender.get(name)
        return value.strip().replace("\x00", "")[:limit] if visible and isinstance(value, str) else None

    username = field("username", 32)
    if username and not re.fullmatch(r"[A-Za-z0-9_]{1,32}", username):
        username = None
    conn.execute(
        text("""INSERT INTO anon_telegram_profiles
                (thread_id,source_id,shared,first_name,last_name,username,avatar_due_at)
                VALUES (:id,:source,:visible,:first,:last,:username,CASE WHEN :visible THEN now() END)
                ON CONFLICT (thread_id) DO UPDATE SET source_id=excluded.source_id, shared=excluded.shared,
                  first_name=excluded.first_name,last_name=excluded.last_name,username=excluded.username,
                  avatar=CASE WHEN excluded.shared THEN anon_telegram_profiles.avatar END,
                  avatar_checked_at=CASE WHEN excluded.shared THEN anon_telegram_profiles.avatar_checked_at END,
                  avatar_due_at=CASE
                      WHEN NOT excluded.shared THEN NULL
                      WHEN anon_telegram_profiles.avatar_due_at IS NOT NULL THEN anon_telegram_profiles.avatar_due_at
                      WHEN anon_telegram_profiles.avatar_checked_at IS NULL
                          OR anon_telegram_profiles.avatar_checked_at < now()-interval '1 day' THEN now()
                      ELSE NULL END
                WHERE anon_telegram_profiles.source_id<excluded.source_id
                  AND (NOT :automatic OR anon_telegram_profiles.shared)"""),
        {"id": thread, "source": source_id, "visible": visible, "automatic": share is None,
         "first": field("first_name", 100), "last": field("last_name", 100), "username": username},
    )


def _telegram_thread(conn, chat_id):
    return conn.execute(
        text("""INSERT INTO anon_threads (telegram_chat) VALUES (:chat)
                ON CONFLICT (telegram_chat) DO UPDATE SET telegram_chat=excluded.telegram_chat RETURNING id"""),
        {"chat": chat_id},
    ).scalar_one()


def _update_profile(chat_id, message, share):
    with db.tx() as conn:
        _save_profile(conn, _telegram_thread(conn, chat_id), chat_id, message, share=share)
    if share:
        return _telegram_response(chat_id, "👤 <b>Profilingiz ko‘rinadigan bo‘ldi.</b>\n\n"
                                  "Ma’lumotlaringizni saytning admin oynasida ko‘rish mumkin. "
                                  "Istalgan payt /profil_yashir orqali yashira olasiz.")
    return _telegram_response(chat_id, "🔒 <b>Profilingiz yashirildi.</b>\n\n"
                              "Yozishmani davom ettirishingiz mumkin. "
                              "Profilni qayta ko‘rsatish uchun /profil_ulash buyrug‘idan foydalaning.")


def _refresh_next_avatar():
    row = db.execute_returning(
        """WITH next_photo AS (
               SELECT p.thread_id, t.telegram_chat FROM anon_telegram_profiles p
               JOIN anon_threads t ON t.id=p.thread_id
               WHERE p.shared AND p.avatar_due_at<=now()
               ORDER BY p.avatar_due_at LIMIT 1 FOR UPDATE OF p SKIP LOCKED
           )
           UPDATE anon_telegram_profiles p SET avatar_due_at=now()+interval '2 minutes'
           FROM next_photo next WHERE p.thread_id=next.thread_id
           RETURNING p.thread_id, p.avatar_due_at, next.telegram_chat"""
    )
    if not row:
        return False
    params = {"id": row["thread_id"], "claim": row["avatar_due_at"]}
    try:
        avatar = _profile_avatar(row["telegram_chat"])
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        db.execute(
            """UPDATE anon_telegram_profiles SET avatar_due_at=now()+interval '15 minutes'
               WHERE thread_id=:id AND shared AND avatar_due_at=:claim""", params,
        )
        return True
    db.execute(
        """UPDATE anon_telegram_profiles SET avatar=:avatar, avatar_version=avatar_version+1,
           avatar_due_at=NULL, avatar_checked_at=now()
           WHERE thread_id=:id AND shared AND avatar_due_at=:claim""",
        dict(params, avatar=avatar),
    )
    return True


def _telegram_target(conn, chat_id, message_id, thread_id=None):
    if not message_id:
        return None
    return conn.execute(
        text("""SELECT m.id, m.thread_id, t.telegram_chat
                FROM anon_messages m JOIN anon_threads t ON t.id=m.thread_id
                LEFT JOIN anon_telegram_outbox o ON o.message_id=m.id
                WHERE (CAST(:thread AS BIGINT) IS NULL OR m.thread_id=:thread)
                AND ((m.telegram_source_chat=:chat AND m.telegram_source_id=:message)
                     OR (o.chat_id=:chat AND o.telegram_message_id=:message))
                ORDER BY m.id DESC LIMIT 1"""),
        {"chat": chat_id, "message": message_id, "thread": thread_id},
    ).mappings().first()


def telegram_update(body):
    message = body.get("message")
    if not isinstance(message, dict):
        return _fresh({})
    chat = message.get("chat")
    if not isinstance(chat, dict) or chat.get("type") != "private":
        return _fresh({})
    chat_id = _number(chat.get("id"))
    update = _number(body.get("update_id"))
    if not chat_id or not update:
        return _fresh({})
    raw = message.get("text")
    if not isinstance(raw, str):
        return _telegram_response(chat_id, "✏️ <b>Xabaringizni matn shaklida yozing.</b>\n\n"
                                  "Rasm yoki ovozli xabar o‘rniga fikringizni yozib yuboring.")
    raw = raw.strip()
    if raw.startswith("/start owner_"):
        code = raw.removeprefix("/start owner_")
        paired = TOKEN_FORMAT.fullmatch(code) and db.execute(
            """UPDATE anon_bot_owner SET chat_id=:chat, pair_hash=NULL, pair_expires=NULL
               WHERE pair_hash=:key AND pair_expires>now()""",
            {"chat": chat_id, "key": _digest(code)},
        )
        return _telegram_response(chat_id, "Bot Yordamchi hisobingizga ulandi." if paired else
                                  "Ulash havolasi eskirgan. Tools bo‘limidan yangisini oling.")
    if raw in {"/profil_ulash", "/profil_yashir"}:
        return _update_profile(chat_id, message, raw == "/profil_ulash")
    if raw == "/profil":
        return _telegram_response(chat_id, "🔒 <b>Profil maxfiyligi</b>\n\n"
                                  "Telegramdagi bildirishnomalarda xabaringiz anonim ko‘rinadi. "
                                  "Odatda ismingiz, familiyangiz, foydalanuvchi nomingiz va mavjud profil rasmingiz "
                                  "faqat sayt adminiga ko‘rinadi.\n\n"
                                  "/profil_yashir — profilingizni yashirish\n"
                                  "/profil_ulash — profilingizni qayta ko‘rsatish")
    if raw.startswith("/start"):
        return _telegram_response(chat_id, "👋 <b>Assalomu alaykum!</b>\n\n"
                                  "Xabaringizni shu yerga yozib yuboring. "
                                  "Javob kelsa, shu chatda ko‘rasiz.\n\n"
                                  "🔒 Telegramda xabaringiz anonim ko‘rinadi. Profilingiz odatda "
                                  "faqat sayt adminiga ko‘rinadi. Uni /profil_yashir orqali yashirishingiz mumkin.")
    if raw == "/help":
        return _telegram_response(chat_id, "💬 <b>Botdan qanday foydalaniladi?</b>\n\n"
                                  "• Xabar yuborish uchun shu chatga matn yozing.\n"
                                  "• Muayyan xabarga javob yozish uchun uni bosib, «Javob berish»ni tanlang.\n"
                                  "• Profil maxfiyligini boshqarish uchun /profil buyrug‘idan foydalaning.")
    if not raw or len(raw) > TEXT_LIMIT or "\x00" in raw:
        return _telegram_response(chat_id, f"Xabar matni 1–{TEXT_LIMIT} belgidan iborat bo‘lsin. "
                                  "Matnni tahrirlab, yana yuboring.")

    reply = message.get("reply_to_message")
    reply_id = _number(reply.get("message_id")) if isinstance(reply, dict) else 0
    source_id = _number(message.get("message_id")) or None
    accepted = None
    with db.tx() as conn:
        owner = conn.execute(text("SELECT chat_id FROM anon_bot_owner")).scalar_one_or_none()
        if chat_id == owner:
            thread = _telegram_target(conn, chat_id, reply_id)
            if not thread:
                return _telegram_response(chat_id, "Javob yozish uchun bot yuborgan xabarga «Javob berish»ni bosing.")
            _append(conn, thread["thread_id"], "outgoing", raw, f"tg:{update}", thread["telegram_chat"],
                    reply_to=thread["id"], source_chat=chat_id, source_id=source_id)
        else:
            thread_id = _telegram_thread(conn, chat_id)
            _save_profile(conn, thread_id, chat_id, message)
            quote = _telegram_target(conn, chat_id, reply_id, thread_id)
            accepted = _append(conn, thread_id, "incoming", raw, f"tg:{update}",
                               reply_to=quote["id"] if quote else None,
                               source_chat=chat_id, source_id=source_id)
    if accepted is not None:
        return _telegram_response(chat_id, "✅ <b>Xabaringiz qabul qilindi.</b> "
                                  "Javob kelsa, shu chatga yuboriladi.")
    return _fresh({})


async def _read_body(request):
    parts = bytearray()
    async for chunk in request.stream():
        parts.extend(chunk)
        if len(parts) > 32768:
            raise ApiError("So‘rov juda katta.", 413)
    try:
        body = json.loads(parts)
    except (ValueError, UnicodeError):
        raise ApiError("So‘rov shakli noto‘g‘ri.", 400) from None
    if not isinstance(body, dict):
        raise ApiError("So‘rov shakli noto‘g‘ri.", 400)
    return body


async def dispatch(request, action):
    if action not in PUBLIC | ADMIN:
        raise ApiError("Amal topilmadi.", 404)
    expected = "GET" if action in {"anon_threads", "anon_thread", "anon_public_chat", "anon_profile_photo"} else "POST"
    if request.method != expected:
        raise ApiError("So‘rov usuli mos kelmadi.", 405)
    if action == "anon_telegram":
        configured = bot_config().get("webhook_secret", "")
        presented = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        if not configured or not TOKEN_FORMAT.fullmatch(presented) or not hmac.compare_digest(configured, presented):
            raise ApiError("Ruxsat yo‘q.", 403)
        return await run_in_threadpool(telegram_update, await _read_body(request))
    if request.method == "POST":
        if request.headers.get("sec-fetch-site") == "cross-site":
            raise ApiError("Ruxsat yo‘q.", 403)
        if request.headers.get("content-type", "").split(";", 1)[0].lower() != "application/json":
            raise ApiError("So‘rov JSON shaklida bo‘lishi kerak.", 415)
    body = await _read_body(request) if expected == "POST" else {}
    if action in PUBLIC:
        return await run_in_threadpool(public_chat, request, body, action == "anon_public_send")
    return await run_in_threadpool(admin_action, request, action, body)


def _telegram_delivery_payload(row):
    message = row["body"]
    payload = {"chat_id": row["chat_id"], "text": message}
    if row["purpose"] == "notify":
        payload["text"] = f"Anonim #{row['thread_id']}\n\n{message}"
        payload["reply_markup"] = {"force_reply": True}
    else:
        payload["text"] = f"💬 <b>Javob keldi</b>\n\n{escape(message, quote=False)}"
        payload["parse_mode"] = "HTML"
    if row["telegram_reply"]:
        payload["reply_parameters"] = {
            "message_id": row["telegram_reply"], "allow_sending_without_reply": True,
        }
    elif row["quote"]:
        excerpt = " ".join(row["quote"].split())
        if excerpt:
            if row["purpose"] == "reply":
                excerpt = escape(excerpt, quote=False)
            payload["text"] = f"↪ {excerpt}\n\n{payload['text']}"
    return payload


def _deliver(config):
    with db.tx() as conn:
        row = conn.execute(text("""
            SELECT o.message_id, o.chat_id, o.purpose, m.body, m.thread_id,
                   left(quoted.body, 170) AS quote,
                   CASE WHEN quoted.telegram_source_chat=o.chat_id THEN quoted.telegram_source_id
                        WHEN previous.chat_id=o.chat_id THEN previous.telegram_message_id END AS telegram_reply
            FROM anon_telegram_outbox o JOIN anon_messages m ON m.id=o.message_id
            LEFT JOIN anon_messages quoted ON quoted.id=m.reply_to_id AND quoted.thread_id=m.thread_id
            LEFT JOIN anon_telegram_outbox previous ON previous.message_id=quoted.id
            WHERE o.telegram_message_id IS NULL AND o.attempts<5 AND o.next_attempt<=now()
            ORDER BY o.next_attempt, o.message_id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
        """)).mappings().first()
        if not row:
            return False
        if row["purpose"] == "notify":
            owner = conn.execute(text("SELECT chat_id FROM anon_bot_owner")).scalar_one_or_none()
            if owner != row["chat_id"]:
                conn.execute(text("DELETE FROM anon_telegram_outbox WHERE message_id=:id"),
                             {"id": row["message_id"]})
                return True
        payload = _telegram_delivery_payload(row)
        try:
            req = urllib.request.Request(
                f"https://api.telegram.org/bot{config['token']}/sendMessage",
                json.dumps(payload).encode(), {"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=8) as response:
                remote_id = _number(json.load(response).get("result", {}).get("message_id"))
        except (OSError, ValueError, TypeError, urllib.error.URLError):
            remote_id = 0
        conn.execute(
            text("""UPDATE anon_telegram_outbox SET telegram_message_id=:remote, attempts=attempts+1,
                    next_attempt=now()+make_interval(secs=>15 * (attempts+1))
                    WHERE message_id=:id"""),
            {"id": row["message_id"], "remote": remote_id or None},
        )
        return True


async def deliver_forever():
    config = bot_config()
    if not config:
        return
    while True:
        try:
            sent, avatar = await asyncio.gather(
                run_in_threadpool(_deliver, config), run_in_threadpool(_refresh_next_avatar),
            )
        except Exception:
            log.exception("Anonymous Telegram delivery queue failed")
            sent = avatar = False
        await asyncio.sleep(0.25 if sent or avatar else 3)
