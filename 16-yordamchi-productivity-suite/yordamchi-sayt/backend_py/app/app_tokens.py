"""Mobil va kompyuter ilovalari uchun doimiy, bekor qilinuvchi Bearer tokenlar.

WebView va Desktop ilovalari Google OAuth'siz faqat egasining 12 belgilik
kirish kodi orqali bir marta tizimga kiradi. Server random 256-bitli token
beradi, bazada esa faqat uning SHA-256 xeshi (`app_tokens`) saqlanadi.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import datetime, timedelta

from fastapi import Request

from . import db
from .config import settings
from .owner import is_admin_email

logger = logging.getLogger("yordamchi.security")

TOKEN_PREFIX = "ym_"
ALLOWED_PLATFORMS = {"android", "ios", "linux", "windows", "macos", "web", "desktop", "other"}
_TOUCH_INTERVAL = timedelta(minutes=5)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _extract_bearer(request: Request) -> str:
    auth = (request.headers.get("authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        tok = auth[7:].strip()
        if tok.startswith(TOKEN_PREFIX) and len(tok) >= 24:
            return tok
    alt = (request.headers.get("x-app-token") or "").strip()
    if alt.startswith(TOKEN_PREFIX) and len(alt) >= 24:
        return alt
    return ""


def _clean_platform(raw: str) -> str:
    p = (raw or "").strip().lower()
    return p if p in ALLOWED_PLATFORMS else "other"


def issue_token(
    owner_email: str,
    device_name: str = "",
    platform: str = "other",
    app_version: str = "",
) -> tuple[str, int]:
    """Yangi qurilma tokeni yaratadi va bazaga xeshini saqlaydi."""
    raw = TOKEN_PREFIX + secrets.token_urlsafe(32)
    tok_hash = _hash_token(raw)
    clean_dev = (device_name or "")[:120].strip()
    clean_plat = _clean_platform(platform)
    clean_ver = (app_version or "")[:32].strip()
    tok_id = db.execute_returning_id(
        "INSERT INTO app_tokens (token_hash, owner_email, device_name, platform, app_version, last_used_at) "
        "VALUES (:h, :e, :d, :p, :v, CURRENT_TIMESTAMP)",
        {
            "h": tok_hash,
            "e": owner_email.strip().lower(),
            "d": clean_dev,
            "p": clean_plat,
            "v": clean_ver,
        },
    )
    return raw, tok_id


def authenticate_bearer(request: Request) -> dict | None:
    """So'rovdagi Bearer tokenni tekshiradi va `request.state.app_token_user` ni to'ldiradi."""
    raw = _extract_bearer(request)
    if not raw:
        return None
    tok_hash = _hash_token(raw)
    try:
        row = db.fetch_one(
            "SELECT id, owner_email, device_name, platform, last_used_at "
            "FROM app_tokens WHERE token_hash = :h AND revoked_at IS NULL LIMIT 1",
            {"h": tok_hash},
        )
    except Exception:
        logger.exception("app_tokens tekshiruvida xatolik")
        return None

    if not row:
        return None

    email = str(row.get("owner_email") or "").strip().lower()
    if not email:
        return None
    if settings.ALLOWED_EMAILS and not is_admin_email(email):
        return None

    # Har GET so'rovida bazaga yozmaslik uchun 5 daqiqada bir marta yangilaymiz.
    last_used = row.get("last_used_at")
    should_touch = last_used is None
    if isinstance(last_used, datetime):
        should_touch = (datetime.utcnow() - last_used) > _TOUCH_INTERVAL
    if should_touch:
        try:
            db.execute(
                "UPDATE app_tokens SET last_used_at = CURRENT_TIMESTAMP WHERE id = :id",
                {"id": row["id"]},
            )
        except Exception:
            pass

    doktor_id = 1
    try:
        d = db.fetch_one("SELECT id, ism FROM doktorlar WHERE LOWER(email) = LOWER(:e) LIMIT 1", {"e": email})
        if d:
            doktor_id = int(d["id"])
            ism = d.get("ism") or "Egasi"
        else:
            ism = "Egasi"
    except Exception:
        ism = "Egasi"

    identity = {
        "doktor_id": doktor_id,
        "doktor_ism": ism,
        "doktor_email": email,
        "role": "admin",
        "ruxsatlar": ["*"],
        "token_id": int(row["id"]),
        "device_name": row.get("device_name") or "",
        "platform": row.get("platform") or "other",
    }
    request.state.app_token_user = identity
    return identity


def revoke_by_request(request: Request) -> bool:
    raw = _extract_bearer(request)
    if not raw:
        return False
    changed = db.execute(
        "UPDATE app_tokens SET revoked_at = CURRENT_TIMESTAMP "
        "WHERE token_hash = :h AND revoked_at IS NULL",
        {"h": _hash_token(raw)},
    )
    return changed > 0


def list_tokens(owner_email: str) -> list[dict]:
    rows = db.fetch_all(
        "SELECT id, device_name, platform, app_version, created_at, last_used_at "
        "FROM app_tokens WHERE LOWER(owner_email) = LOWER(:e) AND revoked_at IS NULL "
        "ORDER BY COALESCE(last_used_at, created_at) DESC, id DESC",
        {"e": owner_email},
    )
    out = []
    for r in rows:
        out.append({
            "id": int(r["id"]),
            "device_name": r.get("device_name") or "Noma'lum qurilma",
            "platform": r.get("platform") or "other",
            "app_version": r.get("app_version") or "",
            "created_at": str(r.get("created_at") or ""),
            "last_used_at": str(r.get("last_used_at") or ""),
        })
    return out


def revoke_token(token_id: int, owner_email: str) -> bool:
    changed = db.execute(
        "UPDATE app_tokens SET revoked_at = CURRENT_TIMESTAMP "
        "WHERE id = :id AND LOWER(owner_email) = LOWER(:e) AND revoked_at IS NULL",
        {"id": token_id, "e": owner_email},
    )
    return changed > 0
