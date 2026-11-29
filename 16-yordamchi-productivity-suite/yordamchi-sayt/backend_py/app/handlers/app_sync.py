"""Mobil va Kompyuter ilovalari uchun sinxronizatsiya va OTA yangilanish API'lari.

1. `app_manifest` (ochiq GET/POST): Web OTA bundle, snapshot va native qobiq
   (APK / DEB / AppImage / EXE) versiyalari hamda SHA-256 nazorat yig'indilarini
   qaytaradi — shunda barcha ilovalar yangilanishni o'zi tekshirib yuklaydi.
2. `sync_meta` (himoyalangan): Har bir bo'limning oxirgi o'zgarish vaqti va sonini
   qaytaradi (~2 ms SQL), shunda ochiq ilova boshqa qurilmadagi o'zgarishni darhol
   sezib keshni yangilaydi.
3. `app_tokens_list` / `app_token_revoke` (faqat egasi): Ulangan qurilmalarni ko'rish
   va yo'qolgan qurilma tokenini bekor qilish.
"""

from __future__ import annotations

import json
import logging

from fastapi import Request

from .. import app_tokens, config, db
from ..errors import ApiError, success
from ..owner import owner_context, resolve_owner_email
from ..security import require_admin
from .common import s

logger = logging.getLogger("yordamchi")


def _read_json_safe(path) -> dict:
    try:
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except Exception:
        logger.exception("JSON faylini o'qishda xatolik: %s", path)
    return {}


def app_manifest(request: Request, body: dict):
    """OTA va qobiq yangilanish manifesti (`Cache-Control: no-store`)."""
    s_cfg = config.settings
    manifest = _read_json_safe(s_cfg.APP_UPDATES_DIR / "app-manifest.json")
    ver_json = _read_json_safe(s_cfg.FRONTEND_ROOT / "version.json")
    fallback_ver = str(ver_json.get("build") or "20261129-000000")

    if not manifest:
        manifest = {
            "schema": 1,
            "web_version": fallback_ver,
            "web_bundle_url": "",
            "web_sha256": "",
            "web_size": 0,
            "snapshot_version": "",
            "snapshot_url": "",
            "snapshot_sha256": "",
            "snapshot_size": 0,
            "min_native_version": "1.0.0",
            "shell": {},
        }
    elif not manifest.get("web_version"):
        manifest["web_version"] = fallback_ver

    return success({"manifest": manifest})


def sync_meta(request: Request, body: dict):
    """Yagona SQL agregatsiyada barcha bo'limlarning o'zgarish metrikalari.

    Python siklida emas, DB darajasida MAX/COUNT bilan ishlaydi.
    """
    ctx = owner_context(request)
    row = db.fetch_one(
        """
        SELECT
            CURRENT_TIMESTAMP AS server_time,
            (SELECT COALESCE(MAX(updated_at)::text, '') || '|' || COUNT(*)
               FROM app_storage WHERE owner_type = :ot AND owner_key = :ok) AS storage_rev,
            (SELECT COALESCE(MAX(updated_at)::text, '') || '|' || COUNT(*) || '|' || COALESCE(SUM(completed), 0)
               FROM goals WHERE owner_type = :ot AND owner_key = :ok) AS goals_rev,
            (SELECT COALESCE(MAX(id), 0)::text || '|' || COUNT(*)
               FROM activity_log WHERE owner_type = :ot AND owner_key = :ok) AS activity_rev,
            (SELECT COALESCE(MAX(id), 0)::text || '|' || COUNT(*)
               FROM dictionary_mistakes WHERE owner_type = :ot AND owner_key = :ok) AS mistakes_rev,
            (SELECT COALESCE(MAX(updated_at)::text, '') || '|' || COUNT(*)
               FROM quiz_progress WHERE owner_type = :ot AND owner_key = :ok) AS quiz_rev,
            (SELECT COALESCE(MAX(id), 0)::text || '|' || COUNT(*)
               FROM quiz_results WHERE owner_type = :ot AND owner_key = :ok) AS quiz_results_rev,
            (SELECT COALESCE(MAX(updated_at)::text, '') || '|' || COUNT(*)
               FROM sport_exercises WHERE owner_type = :ot AND owner_key = :ok) AS sport_rev,
            (SELECT COALESCE(MAX(id), 0)::text || '|' || COUNT(*)
               FROM dictionary_words) AS dict_rev,
            (SELECT COALESCE(MAX(updated_at)::text, '') || '|' || COUNT(*)
               FROM language_topics WHERE owner_type = :ot AND owner_key = :ok) AS topics_rev
        """,
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    ) or {}

    return success({
        "server_time": str(row.get("server_time") or ""),
        "revisions": {
            "storage": str(row.get("storage_rev") or ""),
            "goals": str(row.get("goals_rev") or ""),
            "activity": str(row.get("activity_rev") or ""),
            "mistakes": str(row.get("mistakes_rev") or ""),
            "quiz": str(row.get("quiz_rev") or ""),
            "quiz_results": str(row.get("quiz_results_rev") or ""),
            "sport": str(row.get("sport_rev") or ""),
            "dict": str(row.get("dict_rev") or ""),
            "topics": str(row.get("topics_rev") or ""),
        },
    })


def app_tokens_list(request: Request, body: dict):
    require_admin(request, "Faqat egasi qurilmalarni boshqara oladi.")
    email = resolve_owner_email()
    return success({"devices": app_tokens.list_tokens(email) if email else []})


def app_token_revoke(request: Request, body: dict):
    require_admin(request, "Faqat egasi qurilmani uza oladi.")
    try:
        tok_id = int(body.get("id") or 0)
    except (TypeError, ValueError):
        tok_id = 0
    if tok_id <= 0:
        raise ApiError("Qurilma identifikatori noto'g'ri.", 400)
    email = resolve_owner_email()
    if not email or not app_tokens.revoke_token(tok_id, email):
        raise ApiError("Qurilma tokeni topilmadi.", 404)
    return success({"revoked_id": tok_id})
