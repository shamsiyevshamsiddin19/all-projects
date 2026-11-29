"""Egalik (owner) va yagona foydalanuvchi autentifikatsiya konteksti.

Tizim faqat bitta egasi uchun ishlaydi (`12` belgilik maxfiy kirish kodi).
Barcha ma'lumotlar egasining asosiy `owner_key` hisobida saqlanadi, shuning
uchun mavjud maqsadlar, darsliklar, lug'atlar va tarix o'z joyida qoladi.
"""

from __future__ import annotations

from fastapi import Request

from .config import settings

SHARED_OWNER_TYPE = "global"
SHARED_OWNER_KEY = "shared"


def is_admin_email(email: str) -> bool:
    """Berilgan email konfiguratsiyadagi egasi ro'yxatiga kiradimi."""
    allowed = settings.ALLOWED_EMAILS
    if not allowed:
        return False
    return (email or "").strip().lower() in allowed


def authenticated_user(request: Request) -> dict:
    """Sessiya (cookie) yoki ilova tokeni (Bearer) orqali kirgan foydalanuvchi."""
    token_user = getattr(getattr(request, "state", None), "app_token_user", None)
    if isinstance(token_user, dict) and token_user.get("doktor_id"):
        return token_user
    sess = getattr(request, "session", None)
    if isinstance(sess, dict) and sess.get("doktor_id"):
        return sess
    return {}


def resolve_owner_email() -> str:
    """Baza jadvallarida ishlatiladigan kanonik ega kaliti."""
    if settings.owner_email:
        return settings.owner_email
    try:
        from . import db

        row = db.fetch_one("SELECT email FROM doktorlar ORDER BY id ASC LIMIT 1")
        if row and row.get("email"):
            return str(row["email"]).strip().lower()
    except Exception:
        pass
    return ""


def owner_context(request: Request) -> dict[str, str]:
    user = authenticated_user(request)
    email = (user.get("doktor_email") or "").strip().lower() or settings.owner_email
    if email:
        return {"owner_type": "user", "owner_key": email}
    return {"owner_type": SHARED_OWNER_TYPE, "owner_key": SHARED_OWNER_KEY}


def admin_owner_context() -> dict[str, str]:
    admin_email = settings.owner_email
    if admin_email:
        return {"owner_type": "user", "owner_key": admin_email}
    return {"owner_type": SHARED_OWNER_TYPE, "owner_key": SHARED_OWNER_KEY}


def content_read_context(request: Request) -> dict[str, str]:
    """Yagona ega rejimida o'qish ham bevosita eganing kontekstidan olinadi."""
    return owner_context(request)


def global_context() -> dict[str, str]:
    return {"owner_type": "global", "owner_key": "site"}


def is_authenticated(request: Request) -> bool:
    return bool(authenticated_user(request).get("doktor_id"))
