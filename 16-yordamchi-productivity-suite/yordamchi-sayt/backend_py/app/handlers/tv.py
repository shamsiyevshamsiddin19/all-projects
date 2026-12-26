"""Yordamchi ichidagi Mening TV pleyeriga vaqtinchalik ruxsat."""

from fastapi import Request, Response
from itsdangerous import BadData, URLSafeTimedSerializer

from .. import security
from ..config import settings
from ..errors import success

_tickets = URLSafeTimedSerializer(settings.SESSION_SECRET, salt="yordamchi.mening-tv.v1")
_TTL = 15 * 60


def session(request: Request) -> Response:
    """Ilova tokeni pleyerga berilmaydi. TV uchun alohida ruxsat beriladi."""
    security.require_admin(request)
    response = success({"ticket": _tickets.dumps("watch")})
    response.headers["Cache-Control"] = "private, no-store"
    return response


def check_access(request: Request) -> Response:
    """WebView so‘rovlarida TV ruxsati, brauzerning ichki HLS ijrosida sessiya."""
    ticket = request.headers.get("x-tv-session", "")
    if ticket:
        try:
            allowed = _tickets.loads(ticket, max_age=_TTL) == "watch"
        except BadData:
            allowed = False
    else:
        allowed = security.is_admin(request)
    return Response(status_code=204 if allowed else 403)
