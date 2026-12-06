"""Kun hisobi eslatmalari — Boostday bot cron'idan chaqiriladigan ichki endpoint.

`finance.py::import_humo`dagi naqshning aynan o'zi: oddiy sessiya-autentifikatsiya
o'rniga maxfiy header (`X-Boost-Cron-Auth`) tekshiriladi. Bu action brauzerga
HECH QACHON ochiq emas — faqat bot tomonidagi `scheduler.py` har daqiqa chaqiradi.
"""

from __future__ import annotations

from fastapi import Request

from .. import kun_reminders
from ..config import settings
from ..errors import ApiError, success


def is_cron_auth(request: Request) -> bool:
    expected = (settings.BOOST_SITE_SECRET or "").strip()
    header = (request.headers.get("X-Boost-Cron-Auth") or "").strip()
    return bool(expected) and header == expected


def due(request: Request, body: dict) -> dict:
    if not is_cron_auth(request):
        raise ApiError("Ruxsat yo'q.", 403)
    triggers = kun_reminders.due_triggers()
    return success({"triggers": triggers})
