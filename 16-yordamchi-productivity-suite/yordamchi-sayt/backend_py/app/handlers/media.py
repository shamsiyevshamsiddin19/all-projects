"""Media kutubxonasi: rasmlar / qo'shiqlar / videolar — papkalar + fayllar.

Fayllar DISKKA saqlanadi (`UPLOAD_DIR/media/<section>/<uuid>.<ext>`), bazada
faqat yo'l va meta-ma'lumot turadi (`reja_files` dagi kabi bazaga BYTEA qilib
emas) — video/qo'shiq ko'p joy egallaydi va baza shishib ketmasligi uchun.
nginx `/uploads/` ni statik tarqatadi, shuning uchun frontend faylga
to'g'ridan-to'g'ri `file_path` orqali murojaat qiladi (token kerak emas —
`/uploads/` ichidagi hamma narsa allaqachon ochiq tarqatiladi, xuddi sport
rasmlari kabi).
"""

from __future__ import annotations

import re
import uuid
from pathlib import Path

from fastapi import Request
from sqlalchemy import text

from .. import db
from ..config import settings
from ..errors import ApiError, success
from ..owner import owner_context
from .common import s, to_int

SECTIONS = {"image", "audio", "video"}

EXT_BY_SECTION = {
    "image": {"jpg", "jpeg", "png", "gif", "webp", "bmp", "heic"},
    "audio": {"mp3", "ogg", "wav", "m4a", "flac", "aac", "opus"},
    "video": {"mp4", "webm", "mov", "m4v", "avi", "mkv"},
}

MIME_MAP = {
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "gif": "image/gif",
    "webp": "image/webp", "bmp": "image/bmp", "heic": "image/heic",
    "mp3": "audio/mpeg", "ogg": "audio/ogg", "wav": "audio/wav", "m4a": "audio/mp4",
    "flac": "audio/flac", "aac": "audio/aac", "opus": "audio/opus",
    "mp4": "video/mp4", "webm": "video/webm", "mov": "video/quicktime",
    "m4v": "video/x-m4v", "avi": "video/x-msvideo", "mkv": "video/x-matroska",
}

_MIME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*$")


def _section(value) -> str:
    v = s(value).lower()
    if v not in SECTIONS:
        raise ApiError("Bo'lim noto'g'ri: rasm, qo'shiq yoki video bo'lishi kerak.", 422)
    return v


def _format_bytes(n: int) -> str:
    if n >= 1024 * 1024:
        return f"{round(n / 1024 / 1024, 1)} MB"
    if n >= 1024:
        return f"{round(n / 1024, 1)} KB"
    return f"{n} B"


def _folder_row(ctx: dict, folder_id: int) -> dict:
    row = db.fetch_one(
        "SELECT id, section, name FROM media_folders WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": folder_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not row:
        raise ApiError("Papka topilmadi.", 404)
    return row


def _unlink(file_path: str) -> None:
    """Diskdagi faylni o'chiradi — yo'q bo'lsa yoki yo'l shubhali bo'lsa jim o'tadi."""
    if not file_path or ".." in file_path or not file_path.startswith("uploads/media/"):
        return
    try:
        (settings.FRONTEND_ROOT / file_path).unlink(missing_ok=True)
    except OSError:
        pass


# ---------- Ro'yxat ----------

def list_all(request: Request, body: dict):
    ctx = owner_context(request)
    folder_rows = db.fetch_all(
        "SELECT id, section, name, sort_order FROM media_folders "
        "WHERE owner_type = :ot AND owner_key = :ok ORDER BY section, sort_order, id",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    file_rows = db.fetch_all(
        "SELECT id, folder_id, section, original_name, file_path, mime_type, file_ext, "
        "file_size, sort_order, created_at FROM media_files "
        "WHERE owner_type = :ot AND owner_key = :ok ORDER BY folder_id, sort_order, id",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    folders = [
        {"id": int(r["id"]), "section": r["section"], "name": r["name"]}
        for r in folder_rows
    ]
    files = [
        {
            "id": int(r["id"]), "folder_id": int(r["folder_id"]), "section": r["section"],
            "name": r["original_name"], "path": r["file_path"], "mime": r["mime_type"],
            "ext": r["file_ext"], "size": int(r["file_size"] or 0),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in file_rows
    ]
    return success({"folders": folders, "files": files})


# ---------- Papkalar ----------

def add_folder(request: Request, body: dict):
    section = _section(body.get("section"))
    name = s(body.get("name"))
    if name == "":
        raise ApiError("Papka nomini kiriting.", 422)
    ctx = owner_context(request)
    sort_order = int(db.fetch_value(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM media_folders "
        "WHERE owner_type = :ot AND owner_key = :ok AND section = :sec",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sec": section},
    ) or 0)
    new_id = db.execute_returning_id(
        "INSERT INTO media_folders (owner_type, owner_key, section, name, sort_order) "
        "VALUES (:ot, :ok, :sec, :n, :so)",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sec": section, "n": name, "so": sort_order},
    )
    return success({"id": new_id})


def rename_folder(request: Request, body: dict):
    folder_id = to_int(body.get("id"))
    name = s(body.get("name"))
    if folder_id <= 0 or name == "":
        raise ApiError("Papkani tahrirlash uchun ma'lumot yetarli emas.", 422)
    ctx = owner_context(request)
    _folder_row(ctx, folder_id)
    db.execute(
        "UPDATE media_folders SET name = :n WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"n": name, "id": folder_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def delete_folder(request: Request, body: dict):
    folder_id = to_int(body.get("id"))
    if folder_id <= 0:
        raise ApiError("Papka ID kelmadi.", 422)
    ctx = owner_context(request)
    _folder_row(ctx, folder_id)
    rows = db.fetch_all(
        "SELECT file_path FROM media_files WHERE folder_id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": folder_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    # Avval DB yozuvi o'chadi (CASCADE orqali fayl qatorlari ham), SO'NG disk —
    # aks holda yarim yo'lda xato chiqsa bazada "osilib qolgan" yo'l qolardi.
    db.execute(
        "DELETE FROM media_folders WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": folder_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    for r in rows:
        _unlink(r["file_path"])
    return success()


# ---------- Fayllar ----------

def rename_file(request: Request, body: dict):
    file_id = to_int(body.get("id"))
    name = s(body.get("name"))
    if file_id <= 0 or name == "":
        raise ApiError("Faylni tahrirlash uchun ma'lumot yetarli emas.", 422)
    ctx = owner_context(request)
    db.execute(
        "UPDATE media_files SET original_name = :n WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"n": name, "id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def move_file(request: Request, body: dict):
    file_id = to_int(body.get("id"))
    folder_id = to_int(body.get("folder_id"))
    if file_id <= 0 or folder_id <= 0:
        raise ApiError("Fayl yoki papka ID kelmadi.", 422)
    ctx = owner_context(request)
    target = _folder_row(ctx, folder_id)
    file_row = db.fetch_one(
        "SELECT id, section FROM media_files WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not file_row:
        raise ApiError("Fayl topilmadi.", 404)
    if file_row["section"] != target["section"]:
        raise ApiError("Fayl boshqa turdagi papkaga ko'chirilmaydi.", 422)
    sort_order = int(db.fetch_value(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM media_files WHERE folder_id = :fid",
        {"fid": folder_id},
    ) or 0)
    db.execute(
        "UPDATE media_files SET folder_id = :fid, sort_order = :so "
        "WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"fid": folder_id, "so": sort_order, "id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def delete_file(request: Request, body: dict):
    file_id = to_int(body.get("id"))
    if file_id <= 0:
        raise ApiError("Fayl ID kelmadi.", 422)
    ctx = owner_context(request)
    row = db.fetch_one(
        "SELECT file_path FROM media_files WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not row:
        raise ApiError("Fayl topilmadi.", 404)
    db.execute(
        "DELETE FROM media_files WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    _unlink(row["file_path"])
    return success()


# ---------- Yuklash ----------

async def upload(request: Request):
    if request.method != "POST":
        raise ApiError("Faqat POST mumkin", 405)

    form = await request.form()
    ctx = owner_context(request)

    folder_id = to_int(form.get("folder_id"))
    if folder_id <= 0:
        raise ApiError("Papka tanlanmagan.", 422)
    folder = _folder_row(ctx, folder_id)
    section = folder["section"]
    allowed_ext = EXT_BY_SECTION[section]

    files = [v for v in form.getlist("files") if getattr(v, "filename", None)]
    if not files:
        raise ApiError("Fayl topilmadi.", 400)

    upload_dir = Path(settings.UPLOAD_DIR) / "media" / section
    upload_dir.mkdir(parents=True, exist_ok=True)

    sort_order = int(db.fetch_value(
        "SELECT COALESCE(MAX(sort_order), 0) FROM media_files WHERE folder_id = :fid",
        {"fid": folder_id},
    ) or 0)

    saved = []
    errors = []
    rows_to_insert = []

    for f in files:
        original = f.filename or "fayl"
        ext = original.rsplit(".", 1)[-1].lower() if "." in original else ""
        if ext not in allowed_ext:
            errors.append(f"{original}: bu turga mos emas (.{ext})")
            continue

        data = await f.read()
        file_size = len(data)
        if file_size <= 0:
            errors.append(f"{original}: fayl bo'sh")
            continue
        if file_size > settings.MEDIA_MAX_BYTES:
            errors.append(f"{original}: {_format_bytes(settings.MEDIA_MAX_BYTES)} dan katta")
            continue

        safe_ext = re.sub(r"[^a-z0-9]", "", ext)
        new_name = f"{uuid.uuid4().hex}" + (f".{safe_ext}" if safe_ext else "")
        target = upload_dir / new_name
        target.write_bytes(data)

        mime = MIME_MAP.get(ext) or (f.content_type if _MIME_RE.match(f.content_type or "") else "application/octet-stream")
        rel_path = f"uploads/media/{section}/{new_name}"
        sort_order += 1
        rows_to_insert.append({
            "ot": ctx["owner_type"], "ok": ctx["owner_key"], "fid": folder_id, "sec": section,
            "on": original, "fp": rel_path, "mt": mime, "ext": ext, "sz": file_size, "so": sort_order,
        })

    if not rows_to_insert and errors:
        raise ApiError("Fayl yuklanmadi: " + "; ".join(errors), 422)

    with db.tx() as conn:
        for row in rows_to_insert:
            new_id = conn.execute(
                text(
                    "INSERT INTO media_files (owner_type, owner_key, folder_id, section, original_name, "
                    "file_path, mime_type, file_ext, file_size, sort_order) "
                    "VALUES (:ot, :ok, :fid, :sec, :on, :fp, :mt, :ext, :sz, :so) RETURNING id"
                ),
                row,
            ).scalar_one()
            saved.append({
                "id": int(new_id), "folder_id": folder_id, "section": section,
                "name": row["on"], "path": row["fp"], "mime": row["mt"],
                "ext": row["ext"], "size": row["sz"],
            })

    return success({"saved": saved, "errors": errors, "count": len(saved)})
