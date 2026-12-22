"""Tools bo‘limidagi shaxsiy kitob javoni."""

import json

from fastapi import Request

from .. import security
from ..config import settings
from ..errors import success

CATALOG_PATH = settings.FRONTEND_ROOT.parent / ".yordamchi-my-books.json"


def list_books(request: Request):
    security.require_admin(request, "Kitoblarim bo‘limi faqat egasiga ochiq.")
    try:
        books = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    except FileNotFoundError:
        books = []
    response = success({"books": books})
    response.headers["Cache-Control"] = "private, no-store"
    return response
