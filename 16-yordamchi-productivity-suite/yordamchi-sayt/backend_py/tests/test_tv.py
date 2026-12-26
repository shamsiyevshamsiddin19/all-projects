"""TV ruxsati alohida, vaqtinchalik va faqat egasiga beriladi."""

import json

import pytest

from app.errors import ApiError
from app.handlers import tv
from conftest import make_request


def test_tv_denies_guests_and_readers(anon_request, user_request):
    for request in (anon_request, user_request):
        with pytest.raises(ApiError) as error:
            tv.session(request)
        assert error.value.status == 403
        assert tv.check_access(request).status_code == 403


def test_tv_ticket_and_native_playback(admin_request, monkeypatch):
    assert tv.check_access(admin_request).status_code == 204
    response = tv.session(admin_request)
    assert "no-store" in response.headers["cache-control"]
    ticket = json.loads(response.body)["ticket"]
    request = make_request(headers={"X-TV-Session": ticket})
    assert tv.check_access(request).status_code == 204
    forged = make_request(headers={"X-TV-Session": "invalid." + ticket})
    assert tv.check_access(forged).status_code == 403
    monkeypatch.setattr(tv, "_TTL", -1)
    assert tv.check_access(request).status_code == 403
