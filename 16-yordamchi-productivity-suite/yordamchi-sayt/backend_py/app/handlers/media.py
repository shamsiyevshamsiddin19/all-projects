"""Media kutubxonasi: rasmlar / qo'shiqlar / videolar — papkalar + fayllar.

Fayllar DISKKA saqlanadi (`UPLOAD_DIR/media/<section>/<uuid>.<ext>`), bazada
faqat yo'l va meta-ma'lumot turadi (`reja_files` dagi kabi bazaga BYTEA qilib
emas) — video/qo'shiq ko'p joy egallaydi va baza shishib ketmasligi uchun.
Fayllar ham papka ichida (`folder_id > 0`), ham bo'limning o'zida (`folder_id IS NULL`)
saqlanishi mumkin.
"""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from .. import db
from ..config import settings
from ..errors import ApiError, success
from ..owner import owner_context
from ..media_previews import build_preview, preview_path
from ..media_streams import build_streams, stream_path
from .common import s, to_int

DOCUMENT_SECTIONS = {"documents", "records"}
SECTIONS = {"image", "audio", "video"} | DOCUMENT_SECTIONS
DOCUMENT_EXTENSIONS = {"pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "odt", "ods", "odp", "rtf"}

EXT_BY_SECTION = {
    "documents": DOCUMENT_EXTENSIONS,
    "records": DOCUMENT_EXTENSIONS,
    "image": {"jpg", "jpeg", "png", "gif", "webp", "bmp", "heic", "avif", "jfif"},
    "audio": {"mp3", "ogg", "wav", "m4a", "flac", "aac", "opus", "oga", "weba", "m4b"},
    "video": {"mp4", "webm", "mov", "m4v", "avi", "mkv", "3gp", "mpeg", "mpg"},
}

MIME_MAP = {
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "jfif": "image/jpeg",
    "png": "image/png", "gif": "image/gif", "webp": "image/webp",
    "bmp": "image/bmp", "heic": "image/heic", "avif": "image/avif",
    "mp3": "audio/mpeg", "ogg": "audio/ogg", "oga": "audio/ogg",
    "wav": "audio/wav", "m4a": "audio/mp4", "m4b": "audio/mp4",
    "flac": "audio/flac", "aac": "audio/aac", "opus": "audio/opus", "weba": "audio/webm",
    "mp4": "video/mp4", "webm": "video/webm", "mov": "video/quicktime",
    "m4v": "video/x-m4v", "avi": "video/x-msvideo", "mkv": "video/x-matroska",
    "3gp": "video/3gpp", "mpeg": "video/mpeg", "mpg": "video/mpeg",
}

_MIME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*$")
_SCHEMA_MIGRATED = False
_DOCUMENT_SCHEMA_READY = False


def _ensure_nullable_folder_id() -> None:
    """Eski bazada `media_files.folder_id` NOT NULL yaratilgan bo'lsa, bir marta NULL ga ochadi."""
    global _SCHEMA_MIGRATED
    if _SCHEMA_MIGRATED:
        return
    try:
        nullable = db.fetch_value(
            "SELECT is_nullable FROM information_schema.columns "
            "WHERE table_name = 'media_files' AND column_name = 'folder_id'"
        )
        if nullable == "NO":
            db.execute("ALTER TABLE media_files ALTER COLUMN folder_id DROP NOT NULL")
        _SCHEMA_MIGRATED = True
    except Exception:
        # Unit test yoki mock rejimida DB ulanmagan bo'lishi mumkin
        pass


def _ensure_document_sections() -> None:
    """Mavjud ombordagi papka cheklovini yangi bo'limlarga moslaydi."""
    global _DOCUMENT_SCHEMA_READY
    if _DOCUMENT_SCHEMA_READY:
        return
    db.execute("""
        DO $$
        BEGIN
            PERFORM pg_advisory_xact_lock(hashtext('yordamchi.media.document_sections'));
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid = 'media_folders'::regclass
                  AND conname = 'chk_media_folders_section'
                  AND pg_get_constraintdef(oid) LIKE '%records%'
            ) THEN
                ALTER TABLE media_folders DROP CONSTRAINT IF EXISTS chk_media_folders_section;
                ALTER TABLE media_folders ADD CONSTRAINT chk_media_folders_section
                    CHECK (section IN ('image', 'audio', 'video', 'documents', 'records'));
            END IF;
        END $$;
    """)
    _DOCUMENT_SCHEMA_READY = True


def _section(value) -> str:
    v = s(value).lower()
    if v not in SECTIONS:
        raise ApiError("Media bo'limi noto'g'ri.", 422)
    return v


def _safe_display_name(raw: str, max_len: int = 250) -> str:
    clean = re.sub(r"[\x00-\x1f\x7f]+", " ", s(raw)).strip()
    if len(clean) <= max_len:
        return clean
    if "." in clean:
        stem, ext = clean.rsplit(".", 1)
        if 1 <= len(ext) <= 15:
            keep = max(1, max_len - len(ext) - 1)
            return f"{stem[:keep]}.{ext}"
    return clean[:max_len]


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
        source = settings.FRONTEND_ROOT / file_path
        source.unlink(missing_ok=True)
        if source.parent.name in {"audio", "video"}:
            preview_path(source).unlink(missing_ok=True)
        if source.parent.name == "video":
            stream_path(source).unlink(missing_ok=True)
    except OSError:
        pass


def _preview_url(path: str, section: str) -> str | None:
    if section not in {"audio", "video"} or not path or not path.startswith(f"uploads/media/{section}/"):
        return None
    relative = preview_path(Path(path))
    return relative.as_posix() if (settings.FRONTEND_ROOT / relative).is_file() else None


def _stream_url(path: str, section: str) -> str | None:
    if section != "video" or not path or not path.startswith("uploads/media/video/"):
        return None
    relative = stream_path(Path(path))
    return relative.as_posix() if (settings.FRONTEND_ROOT / relative).is_file() else None


# ---------- Ro'yxat ----------

def list_all(request: Request, body: dict):
    _ensure_nullable_folder_id()
    ctx = owner_context(request)
    folder_rows = db.fetch_all(
        "SELECT id, parent_id, section, name, sort_order FROM media_folders "
        "WHERE owner_type = :ot AND owner_key = :ok ORDER BY section, sort_order, id",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    file_rows = db.fetch_all(
        "SELECT id, folder_id, section, original_name, file_path, mime_type, file_ext, "
        "file_size, sort_order, created_at FROM media_files "
        "WHERE owner_type = :ot AND owner_key = :ok ORDER BY COALESCE(folder_id, 0), sort_order, id",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    folders = [
        {"id": int(r["id"]), "parent_id": r["parent_id"], "section": r["section"], "name": r["name"]}
        for r in folder_rows
    ]
    files = [
        {
            "id": int(r["id"]),
            "folder_id": int(r["folder_id"]) if r["folder_id"] is not None else None,
            "section": r["section"],
            "name": r["original_name"],
            "path": r["file_path"],
            "preview": _preview_url(r["file_path"], r["section"]),
            "stream": _stream_url(r["file_path"], r["section"]),
            "mime": r["mime_type"],
            "ext": r["file_ext"],
            "size": int(r["file_size"] or 0),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in file_rows
    ]
    return success({"folders": folders, "files": files})


# ---------- Papkalar ----------

def add_folder(request: Request, body: dict):
    section = _section(body.get("section"))
    name = _safe_display_name(body.get("name"), 185)
    if name == "":
        raise ApiError("Papka nomini kiriting.", 422)
    ctx = owner_context(request)
    parent_id = to_int(body.get("parent_id"), -1) if body.get("parent_id") is not None else 0
    if parent_id < 0:
        raise ApiError("Asosiy papka ID noto'g'ri.", 422)
    if parent_id and _folder_row(ctx, parent_id)["section"] != section:
        raise ApiError("Papka boshqa media bo'limida.", 422)
    if section in DOCUMENT_SECTIONS:
        _ensure_document_sections()
    params = {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sec": section, "pid": parent_id or None}
    sort_order = db.fetch_value(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM media_folders "
        "WHERE owner_type = :ot AND owner_key = :ok AND section = :sec "
        "AND parent_id IS NOT DISTINCT FROM CAST(:pid AS BIGINT)", params,
    )
    try:
        new_id = db.execute_returning_id(
            "INSERT INTO media_folders (owner_type, owner_key, section, name, parent_id, sort_order) "
            "VALUES (:ot, :ok, :sec, :n, :pid, :so)",
            {**params, "n": name, "so": sort_order},
        )
    except IntegrityError as error:
        if parent_id and getattr(error.orig, "sqlstate", None) == "23503":
            raise ApiError("Papka topilmadi.", 404) from error
        raise
    return success({"id": new_id})


def rename_folder(request: Request, body: dict):
    folder_id = to_int(body.get("id"))
    name = _safe_display_name(body.get("name"), 185)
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
    params = {"id": folder_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]}
    scope = "id = :id AND owner_type = :ot AND owner_key = :ok"
    with db.get_engine().begin() as conn:
        if not conn.execute(text(f"SELECT id FROM media_folders WHERE {scope} FOR UPDATE"), params).scalar():
            raise ApiError("Papka topilmadi.", 404)
        if conn.execute(text("SELECT 1 FROM media_folders WHERE parent_id = :id LIMIT 1"), params).scalar():
            raise ApiError("Avval ichki papkalarni o'chiring.", 409)
        rows = conn.execute(text(
            "SELECT file_path FROM media_files WHERE folder_id = :id AND owner_type = :ot AND owner_key = :ok"
        ), params).mappings().all()
        conn.execute(text(f"DELETE FROM media_folders WHERE {scope}"), params)
    for r in rows:
        _unlink(r["file_path"])
    return success()


# ---------- Fayllar ----------

def rename_file(request: Request, body: dict):
    file_id = to_int(body.get("id"))
    name = _safe_display_name(body.get("name"), 250)
    if file_id <= 0 or name == "":
        raise ApiError("Faylni tahrirlash uchun ma'lumot yetarli emas.", 422)
    ctx = owner_context(request)
    existing = db.fetch_one(
        "SELECT id FROM media_files WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not existing:
        raise ApiError("Fayl topilmadi.", 404)
    db.execute(
        "UPDATE media_files SET original_name = :n WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"n": name, "id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def move_file(request: Request, body: dict):
    _ensure_nullable_folder_id()
    file_id = to_int(body.get("id"))
    raw_fid = body.get("folder_id")
    folder_id = to_int(raw_fid) if raw_fid not in (None, "", 0, "0") else 0
    if file_id <= 0 or folder_id < 0:
        raise ApiError("Fayl yoki papka ID kelmadi.", 422)
    ctx = owner_context(request)
    file_row = db.fetch_one(
        "SELECT id, section, folder_id FROM media_files WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not file_row:
        raise ApiError("Fayl topilmadi.", 404)

    if folder_id > 0:
        target = _folder_row(ctx, folder_id)
        if file_row["section"] != target["section"]:
            raise ApiError("Fayl boshqa turdagi papkaga ko'chirilmaydi.", 422)
        target_fid = folder_id
        sort_order = int(db.fetch_value(
            "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM media_files WHERE folder_id = :fid",
            {"fid": folder_id},
        ) or 0)
    else:
        target_fid = None
        sort_order = int(db.fetch_value(
            "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM media_files "
            "WHERE owner_type = :ot AND owner_key = :ok AND section = :sec AND folder_id IS NULL",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sec": file_row["section"]},
        ) or 0)

    db.execute(
        "UPDATE media_files SET folder_id = :fid, sort_order = :so "
        "WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"fid": target_fid, "so": sort_order, "id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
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


def download(request: Request, file_id: int):
    if file_id <= 0:
        raise ApiError("Fayl ID kelmadi.", 422)
    ctx = owner_context(request)
    row = db.fetch_one(
        "SELECT original_name, file_path, mime_type FROM media_files "
        "WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": file_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not row:
        raise ApiError("Fayl topilmadi.", 404)
    rel = row["file_path"] or ""
    if ".." in rel or not rel.startswith("uploads/media/"):
        raise ApiError("Fayl manzili yaroqsiz.", 404)
    full_path = settings.FRONTEND_ROOT / rel
    if not full_path.is_file():
        raise ApiError("Fayl diskda topilmadi.", 404)
    filename = _safe_display_name(row["original_name"] or full_path.name, 250) or full_path.name
    ascii_fallback = re.sub(r'[^A-Za-z0-9._-]+', '_', filename) or "media"
    headers = {
        "Content-Disposition": f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{quote(filename)}"
    }
    return FileResponse(
        path=str(full_path),
        media_type=row["mime_type"] or "application/octet-stream",
        headers=headers,
    )


# ---------- Yuklash ----------

def _copy_upload(source, target: Path, limit: int) -> int:
    size = 0
    with target.open("xb") as output:
        while chunk := source.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                break
            output.write(chunk)
    return size


async def upload(request: Request):
    if request.method != "POST":
        raise ApiError("Faqat POST mumkin", 405)

    _ensure_nullable_folder_id()
    form = await request.form()
    ctx = owner_context(request)

    raw_fid = form.get("folder_id")
    folder_id = to_int(raw_fid) if raw_fid not in (None, "", 0, "0") else 0
    if folder_id > 0:
        folder = _folder_row(ctx, folder_id)
        section = folder["section"]
        db_folder_id = folder_id
    else:
        section = _section(form.get("section"))
        db_folder_id = None

    allowed_ext = EXT_BY_SECTION[section]

    files = [v for v in form.getlist("files") if getattr(v, "filename", None)]
    if not files:
        raise ApiError("Fayl topilmadi.", 400)

    upload_dir = Path(settings.UPLOAD_DIR) / "media" / section
    upload_dir.mkdir(parents=True, exist_ok=True)

    if db_folder_id is not None:
        sort_order = int(db.fetch_value(
            "SELECT COALESCE(MAX(sort_order), 0) FROM media_files WHERE folder_id = :fid",
            {"fid": db_folder_id},
        ) or 0)
    else:
        sort_order = int(db.fetch_value(
            "SELECT COALESCE(MAX(sort_order), 0) FROM media_files "
            "WHERE owner_type = :ot AND owner_key = :ok AND section = :sec AND folder_id IS NULL",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sec": section},
        ) or 0)

    saved = []
    errors = []
    rows_to_insert = []
    written_paths: list[str] = []

    for f in files:
        raw_name = f.filename or "fayl"
        original = _safe_display_name(Path(raw_name).name or raw_name, 250) or "fayl"
        ext = original.rsplit(".", 1)[-1].lower() if "." in original else ""
        if ext not in allowed_ext:
            errors.append(f"{original}: bu turga mos emas (.{ext or 'noma`lum'})")
            continue

        file_size = f.size
        if file_size == 0:
            errors.append(f"{original}: fayl bo'sh")
            continue
        if file_size is not None and file_size > settings.MEDIA_MAX_BYTES:
            errors.append(f"{original}: {_format_bytes(settings.MEDIA_MAX_BYTES)} dan katta")
            continue

        safe_ext = re.sub(r"[^a-z0-9]", "", ext)
        new_name = f"{uuid.uuid4().hex}.{safe_ext}"
        target = upload_dir / new_name
        try:
            file_size = await run_in_threadpool(_copy_upload, f.file, target, settings.MEDIA_MAX_BYTES)
        except OSError:
            target.unlink(missing_ok=True)
            errors.append(f"{original}: diskka yozilmadi")
            continue
        if not 0 < file_size <= settings.MEDIA_MAX_BYTES:
            target.unlink(missing_ok=True)
            problem = "fayl bo'sh" if not file_size else f"{_format_bytes(settings.MEDIA_MAX_BYTES)} dan katta"
            errors.append(f"{original}: {problem}")
            continue

        mime = MIME_MAP.get(ext) or (f.content_type if _MIME_RE.match(f.content_type or "") else "application/octet-stream")
        if section in DOCUMENT_SECTIONS:
            mime = "application/octet-stream"
        rel_path = f"uploads/media/{section}/{new_name}"
        written_paths.append(rel_path)
        sort_order += 1
        rows_to_insert.append({
            "ot": ctx["owner_type"], "ok": ctx["owner_key"], "fid": db_folder_id, "sec": section,
            "on": original, "fp": rel_path, "mt": mime, "ext": ext, "sz": file_size, "so": sort_order,
        })

    if not rows_to_insert and errors:
        raise ApiError("Fayl yuklanmadi: " + "; ".join(errors), 422)

    try:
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
                    "id": int(new_id), "folder_id": db_folder_id, "section": section,
                    "name": row["on"], "path": row["fp"], "mime": row["mt"],
                    "ext": row["ext"], "size": row["sz"],
                })
    except Exception:
        for rel_p in written_paths:
            _unlink(rel_p)
        raise

    if section in {"audio", "video"}:
        for item in saved:
            source = upload_dir / Path(item["path"]).name
            if await run_in_threadpool(build_preview, source, section):
                if source.is_file():
                    item["preview"] = _preview_url(item["path"], section)
                else:
                    preview_path(source).unlink(missing_ok=True)

    response = success({"saved": saved, "errors": errors, "count": len(saved)})
    if section == "video" and saved:
        response.background = BackgroundTask(
            build_streams, [upload_dir / Path(item["path"]).name for item in saved],
        )
    return response
