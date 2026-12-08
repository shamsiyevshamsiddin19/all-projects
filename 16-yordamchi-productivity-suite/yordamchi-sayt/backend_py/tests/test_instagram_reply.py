"""Instagram javoblari uchun ruxsat va takroriy jo‘natish himoyasi."""

import asyncio
import json
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock

import pytest

from app.errors import ApiError
from app.handlers import instagram


@pytest.fixture
def inbound(monkeypatch):
    monkeypatch.setattr(instagram.settings, "INSTAGRAM_ACCESS_TOKEN", "test-only")
    monkeypatch.setattr(instagram.settings, "INSTAGRAM_ACCOUNT_ID", "123")
    monkeypatch.setattr(instagram.settings, "INSTAGRAM_API_VERSION", "v27.0")
    return {
        "id": "inbound_1",
        "from": {"id": "456"},
        "created_time": datetime.now(timezone.utc).isoformat(),
    }


def _body(request, inbound):
    response = instagram.reply_ticket(request, "chat1", inbound["id"])
    return {"ticket": json.loads(response.body)["ticket"], "text": "Salom!"}


def test_non_admin_cannot_get_send_ticket(user_request, inbound):
    with pytest.raises(ApiError) as caught:
        _body(user_request, inbound)
    assert caught.value.status == 403


def test_uncertain_delivery_cannot_send_twice(admin_request, inbound, monkeypatch):
    monkeypatch.setattr(instagram, "_thread", AsyncMock(return_value=([inbound], "456")))
    monkeypatch.setattr(instagram.db, "execute_returning", Mock(side_effect=[{"inbound_id": inbound["id"]}, None]))
    upstream = AsyncMock(side_effect=ApiError("no response", 502))
    monkeypatch.setattr(instagram, "_graph", upstream)
    body = _body(admin_request, inbound)

    with pytest.raises(ApiError) as uncertain:
        asyncio.run(instagram.reply(admin_request, body))
    assert uncertain.value.status == 502
    with pytest.raises(ApiError) as duplicate:
        asyncio.run(instagram.reply(admin_request, body))
    assert duplicate.value.status == 422
    upstream.assert_awaited_once_with(
        "123/messages", payload={"recipient": {"id": "456"}, "message": {"text": "Salom!"}},
    )


def test_outside_messaging_window_no_send(admin_request, inbound, monkeypatch):
    inbound["created_time"] = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    monkeypatch.setattr(instagram, "_thread", AsyncMock(return_value=([inbound], "456")))
    upstream = AsyncMock()
    monkeypatch.setattr(instagram, "_graph", upstream)

    with pytest.raises(ApiError) as caught:
        asyncio.run(instagram.reply(admin_request, _body(admin_request, inbound)))
    assert caught.value.status == 422
    upstream.assert_not_awaited()
