"""Yagona ega autentifikatsiyasi, ilova tokenlari, sync_meta va app_manifest testlari."""

from __future__ import annotations

import json
import pytest

from app import app_tokens, main
from app.errors import ApiError, AuthError
from app.handlers import app_sync, auth
from conftest import make_request


def test_google_va_kop_foydalanuvchilik_ochirilgan():
    """Google OAuth va ro'yxatdan o'tish/kop-user amallari endi rad etilishi shart."""
    req = make_request({})
    for amal in ("google_kirish", "royxatdan_otish", "kirish", "mening_kodim_ornatish"):
        with pytest.raises(AuthError):
            auth.handle_auth_action(req, {"amal": amal})


def test_yagona_kirish_kodini_ochirib_bolmaydi(admin_request):
    """Yagona kirish kodi bo'lgani uchun kodni o'chirish dead-end hosil qilmasligi kerak."""
    with pytest.raises(AuthError):
        auth.handle_auth_action(admin_request, {"amal": "kirish_kodi_ochirish"})


def test_users_endpointlari_ochirilgan(admin_request):
    """Kop foydalanuvchi endpointlari API dispecheridan olib tashlangan."""
    for act in ("users_list", "user_add", "user_update", "user_delete"):
        with pytest.raises(ApiError) as exc:
            main._dispatch_query_action(admin_request, act, {}, {})
        assert exc.value.status == 400


def test_app_manifest_fallback_va_oqiydi(monkeypatch, tmp_path):
    """app_manifest ham tayyor fayldan, ham fayl bo'lmaganda xatosiz ishlaydi."""
    from app import config

    monkeypatch.setattr(config.settings, "APP_UPDATES_DIR", tmp_path)
    monkeypatch.setattr(config.settings, "FRONTEND_ROOT", tmp_path)
    (tmp_path / "version.json").write_text('{"build": "20261129-120000"}', encoding="utf-8")

    res = app_sync.app_manifest(make_request({}), {})
    data = json.loads(res.body.decode("utf-8"))
    assert data["success"] is True
    assert data["manifest"]["web_version"] == "20261129-120000"

    # Endi real manifest yozilganda o'shani qaytarishi kerak
    (tmp_path / "app-manifest.json").write_text(
        json.dumps({"web_version": "20261129-130000", "web_sha256": "abc123"}),
        encoding="utf-8",
    )
    res2 = app_sync.app_manifest(make_request({}), {})
    data2 = json.loads(res2.body.decode("utf-8"))
    assert data2["manifest"]["web_version"] == "20261129-130000"
    assert data2["manifest"]["web_sha256"] == "abc123"


def test_code_login_va_app_token_chiqarish(monkeypatch):
    """app_client=True bilan 12 belgilik kod kiritilsa, SHA-256 xeshli token beriladi."""
    from app import access_code, db

    saved: list[dict] = []
    monkeypatch.setattr(auth, "check_login_rate_limit", lambda req: None)
    monkeypatch.setattr(auth, "clear_login_rate_limit", lambda req: None)
    monkeypatch.setattr(access_code, "verify", lambda code: code == "TEST12345678")
    monkeypatch.setattr(auth, "resolve_owner_email", lambda: "admin@example.com")
    monkeypatch.setattr(db, "fetch_one", lambda sql, params=None: {"id": 1, "ism": "Shamsiddin", "email": "admin@example.com"})
    monkeypatch.setattr(
        app_tokens,
        "issue_token",
        lambda owner_email, device_name="", platform="other", app_version="": (
            saved.append({"email": owner_email, "dev": device_name, "plat": platform}) or ("ym_testtoken_1234567890123456", 42)
        ),
    )

    req = make_request({})
    res = auth.handle_auth_action(req, {
        "amal": "kod_bilan_kirish",
        "kod": "TEST-1234-5678",
        "app_client": True,
        "device_name": "Pixel 8",
        "platform": "android",
    })
    body = json.loads(res.body.decode("utf-8"))
    assert body["holat"] is True
    assert body["app_token"].startswith("ym_")
    assert body["token_id"] == 42
    assert saved == [{"email": "admin@example.com", "dev": "Pixel 8", "plat": "android"}]
    assert req.session["role"] == "admin"


def test_bearer_token_autentifikatsiya_va_revoke(monkeypatch):
    """Authorization: Bearer ym_... validatsiyasi va noto'g'ri token rad etilishi."""
    from app import db

    issued_hash = app_tokens._hash_token("ym_real_secret_token_9876543210")

    def fake_fetch_one(sql, params=None):
        if "FROM app_tokens" in sql and params and params.get("h") == issued_hash:
            return {
                "id": 9,
                "owner_email": "admin@example.com",
                "device_name": "Linux PC",
                "platform": "linux",
                "last_used_at": None,
            }
        if "FROM doktorlar" in sql:
            return {"id": 1, "ism": "Egasi"}
        return None

    monkeypatch.setattr(db, "fetch_one", fake_fetch_one)
    monkeypatch.setattr(db, "execute", lambda sql, params=None: 1)

    req = make_request({}, headers={"Authorization": "Bearer ym_real_secret_token_9876543210"})
    ident = app_tokens.authenticate_bearer(req)
    assert ident is not None
    assert ident["role"] == "admin"
    assert ident["doktor_email"] == "admin@example.com"
    assert app_tokens.is_admin_email(ident["doktor_email"]) is True

    bad_req = make_request({}, headers={"Authorization": "Bearer ym_wrong_token_000000000000"})
    assert app_tokens.authenticate_bearer(bad_req) is None

