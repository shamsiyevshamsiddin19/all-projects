"""Shaxsiy kitob javoni va Telegram userbot importi."""

import base64
import binascii
import fcntl
import hmac
import json
import re
import subprocess
import tempfile
from pathlib import Path
from io import BytesIO

from fastapi import Request
from PIL import Image, ImageOps

from .. import security
from ..config import settings
from ..errors import ApiError, success

CATALOG_PATH = settings.FRONTEND_ROOT.parent / ".yordamchi-my-books.json"
MAX_REQUEST = 11 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000
AUTHOR_LINE = re.compile(r"^\s*muallifi?\s*[:–-]\s*(.{2,160})$", re.IGNORECASE)


def _catalog():
    try:
        return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []


def _telegram_message_id(book: dict) -> int:
    match = re.fullmatch(r"tg-([0-9]+)", book["id"])
    return int(match[1]) if match else 0


def list_books(request: Request):
    security.require_admin(request, "Kitoblarim bo‘limi faqat egasiga ochiq.")
    # Dastlabki katalog eski kitobdan yangi kitobga qarab kiritilgan.
    books = sorted(reversed(_catalog()), key=_telegram_message_id, reverse=True)
    response = success({"books": books})
    response.headers["Cache-Control"] = "private, no-store"
    return response


def require_sync(request: Request):
    expected = settings.MY_BOOKS_SYNC_TOKEN.encode()
    provided = request.headers.get("X-Books-Sync", "").encode()
    if not expected or not hmac.compare_digest(provided, expected):
        raise ApiError("Kitoblar sinxronizatsiyasiga ruxsat yo‘q.", 401)


async def sync_payload(request: Request) -> dict:
    require_sync(request)
    payload = bytearray()
    async for chunk in request.stream():
        if len(payload) + len(chunk) > MAX_REQUEST:
            raise ApiError("Muqova fayli juda katta.", 413)
        payload.extend(chunk)
    try:
        data = json.loads(payload)
    except (ValueError, UnicodeError) as exc:
        raise ApiError("Kitob ma’lumotlari noto‘g‘ri.", 422) from exc
    if not isinstance(data, dict):
        raise ApiError("Kitob ma’lumotlari noto‘g‘ri.", 422)
    return data


def _text(value, limit):
    if not isinstance(value, str) or len(value) > limit or "\x00" in value:
        raise ApiError("Kitob matni noto‘g‘ri.", 422)
    return value.strip()


def _cover(value) -> bytes:
    try:
        image = base64.b64decode(value, validate=True)
        with Image.open(BytesIO(image), formats=["JPEG", "PNG", "WEBP"]) as source:
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise ValueError("Cover dimensions")
            cover = ImageOps.exif_transpose(source).convert("RGB")
            cover.thumbnail((525, 780), Image.Resampling.LANCZOS)
            output = BytesIO()
            cover.save(output, "JPEG", quality=86, optimize=True)
            return output.getvalue()
    except (binascii.Error, TypeError, ValueError, OSError, Image.DecompressionBombError) as exc:
        raise ApiError("Kitob muqovasi noto‘g‘ri yoki ochilmadi.", 422) from exc


def _plain(value: str) -> str:
    value = re.sub(r"['’‘ʻʼ]", "", value.casefold())
    return " ".join(re.findall(r"[^\W_]+", value))


def _cover_author(cover: bytes, existing: list) -> str:
    if not settings.MY_BOOKS_OCR:
        return ""
    try:
        result = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", "uzb+eng", "--psm", "11"],
            input=cover, capture_output=True, check=True, timeout=8,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    text = result.stdout.decode(errors="replace")
    for line in text.splitlines():
        match = AUTHOR_LINE.match(line)
        if match:
            return match[1].strip()
    normalized = f" {_plain(text)} "
    names = {book["author"] for book in existing if len(book.get("author", "").split()) >= 2}
    exact = {name for name in names if f" {_plain(name)} " in normalized}
    if len(exact) == 1:
        return exact.pop()
    if exact:
        return ""
    last_names = {name: _plain(name.split()[-1]) for name in names}
    matching = {name for name, last in last_names.items() if len(last) >= 6 and f" {last} " in normalized}
    return matching.pop() if len(matching) == 1 else ""


def sync_book(payload: dict):
    message_id = payload.get("message_id")
    if type(message_id) is not int or not 0 < message_id < 2**31:
        raise ApiError("Telegram xabar raqami noto‘g‘ri.", 422)
    book_id = f"tg-{message_id}"
    title = _text(payload.get("title"), 200)
    author = _text(payload.get("author", ""), 160)
    description = _text(payload.get("description", ""), 4000)
    if not title:
        raise ApiError("Kitob nomi kerak.", 422)
    cover = _cover(payload.get("image"))
    if not author:
        author = _cover_author(cover, _catalog())
    lock_path = CATALOG_PATH.with_suffix(".lock")
    with lock_path.open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        books = _catalog()
        index = next((i for i, book in enumerate(books) if book.get("id") == book_id), None)
        book = {
            "id": book_id,
            "title": title,
            "author": author or (books[index].get("author", "") if index is not None else ""),
            "description": description,
            "cover": "data:image/jpeg;base64," + base64.b64encode(cover).decode("ascii"),
        }
        if index is None:
            books.insert(0, book)
        elif books[index] == book:
            return success({"id": book_id})
        else:
            books[index] = book

        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=CATALOG_PATH.parent, delete=False) as output:
            temporary = Path(output.name)
            try:
                json.dump(books, output, ensure_ascii=False)
                output.flush()
                temporary.replace(CATALOG_PATH)
            finally:
                temporary.unlink(missing_ok=True)
    return success({"id": book_id})
