"""Telegram Userbot boshqaruv ko'prigi — Manage -> Telegram Userbot bo'limi uchun.

`shamsiyev.uz` serveridagi userbot API (`USERBOT_API_URL`) bilan `X-Userbot-Auth`
maxfiy kaliti orqali bog'lanadi:
  - Maxfiy token (`USERBOT_AUTH_TOKEN`), telefon tasdiqlash kodi va 2FA paroli
    brauzer keshiga yoki loglarga HECH QACHON yozilmaydi.
  - Barcha o'qish va yozish amallari qat'iy `security.require_admin(request)`
    orqali faqat tizim egasi uchun ochiq.
"""

from __future__ import annotations

import asyncio
import re
from typing import Any

import httpx
from fastapi import Request, Response

from .. import security
from ..config import settings
from ..errors import ApiError, success

ACCOUNT_RE = re.compile(r"^acc[0-9]{1,2}$")
AVATAR_ID_RE = re.compile(r"^-?[0-9a-zA-Z_]{1,32}$")
PHONE_RE = re.compile(r"^\+?[0-9]{7,15}$")

ALLOWED_FEATURES = {"autoreply", "autodraft", "autoread", "autoai"}
ALLOWED_AUTOREAD_KINDS = {"private", "group", "channel", "bot"}
ALLOWED_CHAT_ACTIONS = {
    "autoread_add",
    "autoread_remove",
    "autoread_except",
    "read",
    "archive",
    "leave",
    "block",
    "unblock",
    "delete",
    "delete_block",
    "join",
    "discover",
    "discover_kino",
    "send_pdf",
    "diag_thumb",
}
PERSONA_MAX_BYTES = 20_000

_client: httpx.AsyncClient | None = None
_client_base_url: str = ""


def _require_configured() -> tuple[str, str]:
    base_url = (settings.USERBOT_API_URL or "").strip().rstrip("/")
    token = (settings.USERBOT_AUTH_TOKEN or "").strip()
    if not base_url or not token:
        raise ApiError("Userbot ulanishi sozlanmagan (USERBOT_AUTH_TOKEN yo'q).", 503)
    return base_url, token


def _get_client(base_url: str) -> httpx.AsyncClient:
    global _client, _client_base_url
    if _client is None or _client.is_closed or _client_base_url != base_url:
        _client = httpx.AsyncClient(
            base_url=base_url,
            timeout=httpx.Timeout(25.0, connect=8.0),
            follow_redirects=False,
        )
        _client_base_url = base_url
    return _client


async def _upstream_json(
    method: str,
    path: str,
    *,
    payload: dict[str, Any] | None = None,
    timeout: float = 20.0,
) -> tuple[int, Any]:
    base_url, token = _require_configured()
    client = _get_client(base_url)
    headers = {"X-Userbot-Auth": token, "Accept": "application/json"}
    try:
        resp = await client.request(
            method,
            path,
            json=payload if method == "POST" else None,
            headers=headers,
            timeout=timeout,
        )
    except httpx.TimeoutException as exc:
        raise ApiError("Userbot serveri vaqtida javob bermadi.", 504) from exc
    except httpx.HTTPError as exc:
        raise ApiError(f"Userbot serveriga ulanib bo'lmadi: {exc}", 502) from exc

    if resp.status_code == 401:
        raise ApiError("Userbot avtorizatsiya kaliti noto'g'ri (USERBOT_AUTH_TOKEN).", 502)

    try:
        data = resp.json()
    except ValueError as exc:
        raise ApiError("Userbot serveridan noto'g'ri JSON javob keldi.", 502) from exc

    return resp.status_code, data


def _unwrap_upstream_result(status_code: int, data: Any, default_err: str) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ApiError(default_err, 502)
    if status_code >= 400 or data.get("ok") is False or "error" in data:
        msg = str(data.get("error") or data.get("message") or default_err)
        http_status = status_code if 400 <= status_code < 500 else 400
        raise ApiError(msg, http_status)
    return {k: v for k, v in data.items() if k != "ok"}


async def overview(request: Request, scope: str = ""):
    """Barcha userbot holati, statistikasi, avto-o'qish, jurnal va personani bitta so'rovda qaytaradi."""
    security.require_admin(request)

    if scope == "stats":
        (_, stats_data), (_, log_data) = await asyncio.gather(
            _upstream_json("GET", "/api/stats", timeout=15.0),
            _upstream_json("GET", "/api/actionlog", timeout=10.0),
        )
        return success({
            "stats": stats_data if isinstance(stats_data, dict) else {},
            "actionlog": log_data if isinstance(log_data, dict) else {},
        })

    async def _safe_get(path: str, fallback: Any):
        try:
            code, data = await _upstream_json("GET", path, timeout=15.0)
            if 200 <= code < 300:
                return data
        except ApiError as err:
            if err.status in (502, 503, 504) and path in ("/api/stats", "/api/state"):
                raise
        return fallback

    acc_res, state_res, stats_res, autoread_res, log_res, persona_res = await asyncio.gather(
        _safe_get("/api/accounts", {"accounts": [], "max": 8}),
        _safe_get("/api/state", {}),
        _safe_get("/api/stats", {}),
        _safe_get("/api/autoread", {}),
        _safe_get("/api/actionlog", {}),
        _safe_get("/api/persona", {"text": "", "bytes": 0}),
    )

    accounts_list = acc_res.get("accounts", []) if isinstance(acc_res, dict) else []
    max_accounts = int(acc_res.get("max", 8)) if isinstance(acc_res, dict) else 8
    persona_obj = {
        "text": str(persona_res.get("text", "")) if isinstance(persona_res, dict) else "",
        "bytes": int(persona_res.get("bytes", 0)) if isinstance(persona_res, dict) else 0,
    }

    return success({
        "accounts": accounts_list if isinstance(accounts_list, list) else [],
        "max_accounts": max_accounts,
        "states": state_res if isinstance(state_res, dict) else {},
        "stats": stats_res if isinstance(stats_res, dict) else {},
        "autoread": autoread_res if isinstance(autoread_res, dict) else {},
        "actionlog": log_res if isinstance(log_res, dict) else {},
        "persona": persona_obj,
    })


async def avatar(request: Request, chat_id: str) -> Response:
    """Telegram profil yoki chat avatarini same-origin orqali xavfsiz uzatadi."""
    security.require_admin(request)
    clean_id = (chat_id or "").strip()
    if not clean_id or not AVATAR_ID_RE.fullmatch(clean_id):
        raise ApiError("Avatar identifikatori noto'g'ri.", 400)

    base_url, token = _require_configured()
    client = _get_client(base_url)
    try:
        resp = await client.get(
            f"/api/avatar/{clean_id}",
            headers={"X-Userbot-Auth": token},
            timeout=10.0,
        )
    except httpx.HTTPError:
        return Response(status_code=204, headers={"Cache-Control": "private, max-age=120"})

    if resp.status_code == 200 and resp.content:
        media_type = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip() or "image/jpeg"
        return Response(
            content=resp.content,
            status_code=200,
            media_type=media_type,
            headers={"Cache-Control": "private, max-age=86400"},
        )
    return Response(status_code=204, headers={"Cache-Control": "private, max-age=300"})


async def dispatch_write(request: Request, action: str, body: dict[str, Any]):
    """Userbot boshqaruv yozuv amallari (barchasi faqat admin va onlayn rejimda)."""
    security.require_admin(request)
    body = body or {}

    if action == "userbot_refresh":
        code, data = await _upstream_json("POST", "/api/refresh_stats", payload={}, timeout=20.0)
        return success(_unwrap_upstream_result(code, data, "Statistikani yangilab bo'lmadi."))

    if action == "userbot_toggle":
        acc = str(body.get("account") or "").strip()
        feat = str(body.get("feature") or "").strip()
        val = bool(body.get("value"))
        if not ACCOUNT_RE.fullmatch(acc):
            raise ApiError("Akkaunt identifikatori noto'g'ri.", 400)
        if feat not in ALLOWED_FEATURES:
            raise ApiError("Noma'lum avtomatika rejimi.", 400)
        code, data = await _upstream_json(
            "POST",
            "/api/toggle",
            payload={"account": acc, "feature": feat, "value": val},
        )
        return success(_unwrap_upstream_result(code, data, "Rejimni o'zgartirib bo'lmadi."))

    if action == "userbot_autoread":
        acc = str(body.get("acc") or "").strip()
        kinds = body.get("kinds")
        if not ACCOUNT_RE.fullmatch(acc):
            raise ApiError("Akkaunt identifikatori noto'g'ri.", 400)
        if not isinstance(kinds, list) or any(str(k) not in ALLOWED_AUTOREAD_KINDS for k in kinds):
            raise ApiError("Avto-o'qish turlari noto'g'ri.", 400)
        clean_kinds = sorted({str(k) for k in kinds})
        code, data = await _upstream_json(
            "POST",
            "/api/autoread",
            payload={"acc": acc, "kinds": clean_kinds},
        )
        return success(_unwrap_upstream_result(code, data, "Avto-o'qish sozlamasi saqlanmadi."))

    if action == "userbot_persona_save":
        text = str(body.get("text") or "")
        if not text.strip():
            raise ApiError("Persona matni bo'sh bo'lmasligi kerak.", 400)
        if len(text.encode("utf-8")) > PERSONA_MAX_BYTES:
            raise ApiError("Persona matni ruxsat etilgan hajmdan (20 KB) oshib ketdi.", 400)
        code, data = await _upstream_json("POST", "/api/persona", payload={"text": text})
        return success(_unwrap_upstream_result(code, data, "Persona saqlanmadi."))

    if action == "userbot_chat_action":
        acc = str(body.get("acc") or "").strip()
        chat_act = str(body.get("chat_action") or body.get("action") or "").strip()
        raw_chat_id = body.get("chat_id")
        title = str(body.get("title") or "")[:120]
        if not ACCOUNT_RE.fullmatch(acc):
            raise ApiError("Akkaunt identifikatori noto'g'ri.", 400)
        if chat_act not in ALLOWED_CHAT_ACTIONS:
            raise ApiError("Ruxsat etilmagan chat amali.", 400)
        try:
            chat_id = int(raw_chat_id)
        except (TypeError, ValueError) as exc:
            raise ApiError("Chat ID butun son bo'lishi kerak.", 400) from exc

        payload: dict[str, Any] = {
            "acc": acc,
            "action": chat_act,
            "chat_id": chat_id,
            "title": title,
        }
        for opt_key in ("username", "file", "target"):
            if body.get(opt_key):
                payload[opt_key] = str(body[opt_key])[:64]
        if isinstance(body.get("words"), list):
            payload["words"] = [str(w)[:40] for w in body["words"] if str(w).strip()][:15]

        code, data = await _upstream_json("POST", "/api/action", payload=payload)
        return success(_unwrap_upstream_result(code, data, "Amalni navbatga qo'yib bo'lmadi."))

    if action == "userbot_account_start":
        phone = str(body.get("phone") or "").replace(" ", "").replace("-", "").strip()
        if not PHONE_RE.fullmatch(phone):
            raise ApiError("Telefon raqamni xalqaro formatda kiriting (+998...).", 400)
        code, data = await _upstream_json(
            "POST",
            "/api/account/start",
            payload={"phone": phone},
            timeout=25.0,
        )
        return success(_unwrap_upstream_result(code, data, "Tasdiqlash kodini yuborib bo'lmadi."))

    if action == "userbot_account_code":
        login_id = str(body.get("login_id") or "").strip()
        otp_code = str(body.get("code") or "").replace(" ", "").strip()
        if not login_id or not otp_code.isdigit():
            raise ApiError("Tasdiqlash kodini faqat raqamlarda kiriting.", 400)
        code, data = await _upstream_json(
            "POST",
            "/api/account/code",
            payload={"login_id": login_id, "code": otp_code},
            timeout=25.0,
        )
        return success(_unwrap_upstream_result(code, data, "Kod tasdiqlanmadi."))

    if action == "userbot_account_password":
        login_id = str(body.get("login_id") or "").strip()
        password = str(body.get("password") or "")
        if not login_id or not password:
            raise ApiError("Ikki bosqichli parolni kiriting.", 400)
        code, data = await _upstream_json(
            "POST",
            "/api/account/password",
            payload={"login_id": login_id, "password": password},
            timeout=25.0,
        )
        return success(_unwrap_upstream_result(code, data, "Ikki bosqichli parol tasdiqlanmadi."))

    if action == "userbot_account_cancel":
        login_id = str(body.get("login_id") or "").strip()
        code, data = await _upstream_json(
            "POST",
            "/api/account/cancel",
            payload={"login_id": login_id},
            timeout=10.0,
        )
        return success(_unwrap_upstream_result(code, data, "Bekor qilishda xatolik."))

    raise ApiError(f"Noma'lum userbot amali: {action}", 400)
