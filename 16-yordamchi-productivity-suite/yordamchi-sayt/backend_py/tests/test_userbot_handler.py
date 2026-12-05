"""Manage -> Telegram Userbot backend proxy testlari (xavfsizlik, tekshiruv va agregatsiya)."""

from __future__ import annotations

import json

import httpx
import pytest

from app.config import settings
from app.errors import ApiError
from app.handlers import userbot


def _mock_transport(handler):
    return httpx.MockTransport(handler)


@pytest.fixture
def configured_userbot(monkeypatch):
    monkeypatch.setattr(settings, "USERBOT_API_URL", "https://userbot.example.test")
    monkeypatch.setattr(settings, "USERBOT_AUTH_TOKEN", "secret-panel-token")
    monkeypatch.setattr(userbot, "_client", None)
    monkeypatch.setattr(userbot, "_client_base_url", "")
    yield
    monkeypatch.setattr(userbot, "_client", None)
    monkeypatch.setattr(userbot, "_client_base_url", "")


@pytest.mark.anyio
async def test_oddiy_foydalanuvchi_userbotga_kira_olmaydi(user_request, configured_userbot):
    with pytest.raises(ApiError) as exc:
        await userbot.overview(user_request)
    assert exc.value.status == 403

    with pytest.raises(ApiError) as exc2:
        await userbot.dispatch_write(
            user_request,
            "userbot_toggle",
            {"account": "acc1", "feature": "autoread", "value": True},
        )
    assert exc2.value.status == 403


@pytest.mark.anyio
async def test_token_sozlanmagan_bolsa_503(admin_request, monkeypatch):
    monkeypatch.setattr(settings, "USERBOT_AUTH_TOKEN", "")
    with pytest.raises(ApiError) as exc:
        await userbot.overview(admin_request)
    assert exc.value.status == 503


@pytest.mark.anyio
async def test_overview_olti_manbani_bitta_javobga_yigadi(admin_request, configured_userbot, monkeypatch):
    seen_headers: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen_headers.append(req.headers.get("X-Userbot-Auth", ""))
        path = req.url.path
        if path == "/api/accounts":
            return httpx.Response(200, json={"ok": True, "accounts": [{"acc": "acc1", "label": "@shamsiyev", "active": True}], "max": 8})
        if path == "/api/state":
            return httpx.Response(200, json={"acc1": {"autoread": True, "autoreply": False}})
        if path == "/api/stats":
            return httpx.Response(200, json={"acc1": {"account": "acc1", "summary": {"total_chats": 525}}})
        if path == "/api/autoread":
            return httpx.Response(200, json={"acc1": {"kinds": ["group", "channel"], "chats": [], "except": []}})
        if path == "/api/actionlog":
            return httpx.Response(200, json={"acc1": {"log": [{"action": "read", "ok": True}], "pending": 0}})
        if path == "/api/persona":
            return httpx.Response(200, json={"ok": True, "text": "Salom", "bytes": 5})
        return httpx.Response(404, json={"error": "not found"})

    client = httpx.AsyncClient(base_url="https://userbot.example.test", transport=_mock_transport(handler))
    monkeypatch.setattr(userbot, "_client", client)
    monkeypatch.setattr(userbot, "_client_base_url", "https://userbot.example.test")

    resp = await userbot.overview(admin_request)
    payload = json.loads(resp.body.decode("utf-8"))

    assert payload["success"] is True
    assert payload["max_accounts"] == 8
    assert payload["accounts"][0]["acc"] == "acc1"
    assert payload["states"]["acc1"]["autoread"] is True
    assert payload["stats"]["acc1"]["summary"]["total_chats"] == 525
    assert payload["autoread"]["acc1"]["kinds"] == ["group", "channel"]
    assert payload["actionlog"]["acc1"]["pending"] == 0
    assert payload["persona"] == {"text": "Salom", "bytes": 5}
    assert all(h == "secret-panel-token" for h in seen_headers)
    await client.aclose()


@pytest.mark.anyio
async def test_yozuv_validatsiyasi_va_uzatish(admin_request, configured_userbot, monkeypatch):
    captured: list[tuple[str, dict]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        body = json.loads(req.content.decode("utf-8")) if req.content else {}
        captured.append((req.url.path, body))
        return httpx.Response(200, json={"ok": True, "queued": True, "pending": 2})

    client = httpx.AsyncClient(base_url="https://userbot.example.test", transport=_mock_transport(handler))
    monkeypatch.setattr(userbot, "_client", client)
    monkeypatch.setattr(userbot, "_client_base_url", "https://userbot.example.test")

    # Noto'g'ri akkaunt yoki amal rad etiladi
    with pytest.raises(ApiError) as bad_acc:
        await userbot.dispatch_write(admin_request, "userbot_toggle", {"account": "../etc", "feature": "autoread", "value": True})
    assert bad_acc.value.status == 400

    with pytest.raises(ApiError) as bad_act:
        await userbot.dispatch_write(admin_request, "userbot_chat_action", {"acc": "acc1", "chat_action": "drop_all", "chat_id": 123})
    assert bad_act.value.status == 400

    # To'g'ri chat amali o'tadi
    resp = await userbot.dispatch_write(
        admin_request,
        "userbot_chat_action",
        {"acc": "acc1", "chat_action": "archive", "chat_id": "-10012345", "title": "Test Kanal"},
    )
    out = json.loads(resp.body.decode("utf-8"))
    assert out["success"] is True
    assert out["pending"] == 2
    assert captured == [
        ("/api/action", {"acc": "acc1", "action": "archive", "chat_id": -10012345, "title": "Test Kanal"})
    ]
    await client.aclose()


@pytest.mark.anyio
async def test_avatar_path_traversal_rad_etiladi(admin_request, configured_userbot):
    with pytest.raises(ApiError) as exc:
        await userbot.avatar(admin_request, "../../etc/passwd")
    assert exc.value.status == 400
