"""Yagona ega autentifikatsiyasi — faqat 12 belgilik maxfiy kirish kodi.

Google OAuth va ko'p foydalanuvchilik olib tashlangan: sayt, kompyuter va
mobil ilovalar faqat egasining 12 belgilik maxfiy kirish kodi bilan ochiladi.
Mobil/Desktop mijozlar (`app_client=True`) uchun SHA-256 xeshlangan doimiy
qurilma tokeni (`app_tokens`) beriladi.
"""

from __future__ import annotations

import re

from fastapi import Request

from .. import access_code, app_tokens, db
from ..config import settings
from ..errors import AuthError, auth_response
from ..owner import authenticated_user, resolve_owner_email
from ..security import check_login_rate_limit, clear_login_rate_limit, require_admin
from .common import s


def handle_auth_action(request: Request, payload: dict) -> "object":
    amal = s(payload.get("amal"))
    if amal == "":
        raise AuthError("So'rov noto'g'ri yuborilgan.")

    app_tokens.authenticate_bearer(request)

    if amal in ("royxatdan_otish", "kirish", "google_kirish", "mening_kodim_holati", "mening_kodim_ornatish"):
        raise AuthError("Bu sayt faqat egasining 12 belgilik kirish kodi bilan ishlaydi.")

    if amal == "kirish_kodi_ochirish":
        raise AuthError("Yagona kirish kodi bo'lgani uchun kodni o'chirib bo'lmaydi; faqat almashtiring.")

    if amal == "kod_bilan_kirish":
        return _code_login(request, payload)
    if amal == "kirish_kodi_holati":
        return _code_status(request)
    if amal == "kirish_kodi_ornatish":
        return _code_set(request, payload)
    if amal == "sessiya_tekshir":
        return _check_session(request)
    if amal == "chiqish":
        app_tokens.revoke_by_request(request)
        if isinstance(getattr(request, "session", None), dict):
            request.session.clear()
        return auth_response(True, "Tizimdan muvaffaqiyatli chiqildi.")

    raise AuthError("Noma'lum amal yuborildi.")


def _code_login(request: Request, payload: dict):
    """Egasining 12 belgilik maxfiy kodi bilan kirish."""
    check_login_rate_limit(request)

    raw_kod = s(payload.get("kod"))
    cleaned_code = re.sub(r"[^A-Za-z0-9]", "", raw_kod).upper()

    if not (access_code.verify(raw_kod) or (cleaned_code and access_code.verify(cleaned_code))):
        raise AuthError("Kirish kodi noto'g'ri.")

    email = resolve_owner_email()
    if not email:
        raise AuthError("Sayt egasining kaliti (ALLOWED_EMAILS) sozlanmagan.")

    doktor = db.fetch_one("SELECT * FROM doktorlar WHERE LOWER(email) = LOWER(:e) LIMIT 1", {"e": email})
    if doktor:
        doktor_id = int(doktor["id"])
        ism = doktor.get("ism") or "Egasi"
    else:
        ism = "Egasi"
        doktor_id = db.execute_returning_id(
            "INSERT INTO doktorlar (ism, email, kirish_turi) VALUES (:i, :e, 'kod')",
            {"i": ism, "e": email},
        )

    clear_login_rate_limit(request)
    request.session["doktor_id"] = doktor_id
    request.session["doktor_ism"] = ism
    request.session["doktor_email"] = email
    request.session["role"] = "admin"
    request.session["ruxsatlar"] = ["*"]

    extra: dict = {
        "doktor_id": doktor_id,
        "doktor_ism": ism,
        "doktor_email": email,
        "role": "admin",
        "ruxsatlar": ["*"],
    }
    # Mobil va Kompyuter ilovasi cookie'ga tayanmasdan xavfsiz Bearer token oladi.
    if payload.get("app_client"):
        tok, tok_id = app_tokens.issue_token(
            owner_email=email,
            device_name=s(payload.get("device_name")) or "Yordamchi App",
            platform=s(payload.get("platform")) or "other",
            app_version=s(payload.get("app_version")),
        )
        extra["app_token"] = tok
        extra["token_id"] = tok_id

    return auth_response(True, "Kod bilan kirildi.", extra)


def _code_status(request: Request):
    require_admin(request, "Bu amal faqat sayt egasi uchun.")
    return auth_response(True, "Holat.", access_code.status())


def _code_set(request: Request, payload: dict):
    """Egasi o'zining 12 belgilik kodini yangilaydi."""
    require_admin(request, "Bu amal faqat sayt egasi uchun.")
    try:
        access_code.set_code(s(payload.get("kod")))
    except ValueError as exc:
        raise AuthError(str(exc))
    return auth_response(True, "Kod o'rnatildi.", access_code.status())


def _check_session(request: Request):
    user = authenticated_user(request)
    if user.get("doktor_id"):
        return auth_response(True, "Sessiya faol.", {
            "kirganmi": True,
            "doktor_id": user.get("doktor_id"),
            "doktor_ism": user.get("doktor_ism", ""),
            "doktor_email": user.get("doktor_email", ""),
            "role": "admin",
            "ruxsatlar": ["*"],
            "kirish_usuli": "kod",
            "kod_bor": access_code.status().get("bor", False),
        })

    return auth_response(True, "Sessiya topilmadi.", {
        "kirganmi": False,
        "sozlanganmi": True,
        "himoya": bool(settings.REQUIRE_AUTH),
        "kirish_usuli": "kod",
        "kod_bor": access_code.status().get("bor", False),
    })
