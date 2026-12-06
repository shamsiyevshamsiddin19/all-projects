"""`kun_reminders_due` action'ining server-orasi autentifikatsiya darvozasi.

`finance.py::import_humo`dagi `X-Userbot-Auth` naqshining aynan o'zi — bu
yerda esa `X-Boost-Cron-Auth` headeri `BOOST_SITE_SECRET`ga solishtiriladi.
Haqiqiy DB chaqirilmasin deb faqat `is_cron_auth()`/403 yo'li sinaladi.
"""

from __future__ import annotations

import pytest

from app.config import settings
from app.errors import ApiError
from app.handlers import kun_reminders as handler
from tests.conftest import make_request


def test_is_cron_auth_rejects_missing_header():
    req = make_request({}, headers={})
    assert handler.is_cron_auth(req) is False


def test_is_cron_auth_rejects_wrong_secret():
    req = make_request({}, headers={"X-Boost-Cron-Auth": "notogri"})
    assert handler.is_cron_auth(req) is False


def test_is_cron_auth_accepts_correct_secret():
    req = make_request({}, headers={"X-Boost-Cron-Auth": settings.BOOST_SITE_SECRET})
    assert handler.is_cron_auth(req) is True


def test_due_raises_403_without_valid_header():
    req = make_request({}, headers={})
    with pytest.raises(ApiError) as exc:
        handler.due(req, {})
    assert exc.value.status == 403
