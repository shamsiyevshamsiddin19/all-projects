"""Expose and persist the owner's TUIT-LMS snapshot (server worker + local userbot + Chrome extension)."""

from __future__ import annotations

import hmac
import json
import os
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest, urlopen

from dotenv import dotenv_values
from fastapi import Request

from .. import db
from ..errors import ApiError, success
from ..owner import admin_owner_context, owner_context
from ..security import require_admin

STATE_FILE = Path(os.getenv("TUIT_LMS_STATE_DIR", "/opt/yordamchi/tuit-lms/state")) / "status.json"
BOT_ENV_FILE = Path(os.getenv("TUIT_LMS_BOT_ENV", "/opt/yordamchi/Boostdaybot/bot_py/.env"))
STORAGE_KEY = "tuit_lms_snapshot_v1"
APP_URL = "https://y.shamsiyev.uz/#/tools_lms"


def is_push_token_auth(request: Request) -> bool:
    expected = (os.getenv("TUIT_LMS_PUSH_TOKEN") or "").strip()
    if len(expected) < 24:
        return False
    provided = (request.headers.get("X-Tuit-Lms-Token") or "").strip()
    if not provided:
        auth = (request.headers.get("Authorization") or "").strip()
        if auth.lower().startswith("bearer "):
            provided = auth[7:].strip()
    return bool(provided) and hmac.compare_digest(provided, expected)


def _read_file_state() -> dict | None:
    try:
        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (FileNotFoundError, OSError, ValueError):
        return None


def _read_db_state(ctx: dict) -> dict | None:
    try:
        raw = db.fetch_value(
            "SELECT storage_value FROM app_storage WHERE owner_type = :ot AND owner_key = :ok AND storage_key = :sk",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sk": STORAGE_KEY},
        )
        if not raw:
            return None
        data = json.loads(raw)
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def _snap_at(state: dict | None) -> int:
    if not isinstance(state, dict):
        return 0
    snap = state.get("snapshot")
    if isinstance(snap, dict) and isinstance(snap.get("at"), int):
        return snap["at"]
    return 0


def _notify_new_tasks(new_tasks: list[dict]) -> None:
    if not new_tasks or not BOT_ENV_FILE.is_file():
        return
    cfg = dotenv_values(BOT_ENV_FILE)
    token = (cfg.get("BOT_TOKEN") or "").strip()
    owners = (cfg.get("BOT_ADMIN_IDS") or "").replace(",", " ").split()
    if len(owners) != 1 or not owners[0].isdigit() or not re.fullmatch(r"\d+:[A-Za-z0-9_-]+", token):
        return
    lines = [f"TUIT-LMS’da {len(new_tasks)} ta yangi topshiriq bor:"]
    for t in new_tasks[:5]:
        course = str(t.get("course") or "").strip()
        title = str(t.get("title") or "").strip()
        due = str(t.get("due") or "").replace("T", " ")
        lines.append(f"• {course}: {title}" + (f" ({due})" if due else ""))
    if len(new_tasks) > 5:
        lines.append(f"… va yana {len(new_tasks) - 5} ta")
    lines.append(APP_URL)
    payload = json.dumps({
        "chat_id": int(owners[0]),
        "text": "\n".join(lines),
        "link_preview_options": {"is_disabled": True},
    }).encode("utf-8")
    try:
        req = UrlRequest(
            f"https://api.telegram.org/bot{token}/sendMessage",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with urlopen(req, timeout=8):
            pass
    except (HTTPError, URLError, OSError):
        pass


def snapshot(request: Request):
    require_admin(request, "TUIT-LMS ma’lumotlari faqat hisob egasiga ochiq.")
    ctx = owner_context(request)
    db_state = _read_db_state(ctx)
    file_state = _read_file_state()

    if db_state and _snap_at(db_state) >= _snap_at(file_state):
        state = db_state
    elif file_state:
        state = file_state
    else:
        state = {"status": "waiting"}

    response = success({"status": state.get("status", "waiting"), "snapshot": state.get("snapshot")})
    response.headers["Cache-Control"] = "private, no-store"
    return response


def push(request: Request, body: dict):
    if is_push_token_auth(request):
        ctx = admin_owner_context()
    else:
        require_admin(request, "TUIT-LMS ma’lumotlarini faqat hisob egasi saqlay oladi.")
        ctx = owner_context(request)

    snap = body.get("snapshot") if isinstance(body, dict) else None
    if not isinstance(snap, dict):
        raise ApiError("TUIT-LMS snapshot topilmadi.", 400)
    at = snap.get("at")
    semester = snap.get("semester")
    tasks = snap.get("tasks")
    grades = snap.get("grades")
    if (
        not isinstance(at, int) or at <= 0
        or not isinstance(semester, str) or not semester.strip() or len(semester) > 80
        or not isinstance(tasks, list) or not isinstance(grades, list)
        or len(tasks) > 5000 or len(grades) > 5000
    ):
        raise ApiError("TUIT-LMS snapshot formati noto‘g‘ri.", 400)

    prev = _read_db_state(ctx) or {}
    seen_map = prev.get("seen") if isinstance(prev.get("seen"), dict) else {}
    initialized = semester in seen_map and isinstance(seen_map.get(semester), list)
    seen_ids = set(seen_map.get(semester, [])) if initialized else set()

    new_tasks = [
        t for t in tasks
        if isinstance(t, dict) and initialized and t.get("id") and t.get("id") not in seen_ids and not t.get("done")
    ]
    for t in tasks:
        if isinstance(t, dict) and t.get("id"):
            seen_ids.add(t["id"])
    seen_map[semester] = sorted(seen_ids)

    payload = {"status": "ok", "snapshot": snap, "seen": seen_map}
    db.storage_set(STORAGE_KEY, json.dumps(payload, ensure_ascii=False, separators=(",", ":")), ctx)
    if new_tasks:
        _notify_new_tasks(new_tasks)

    response = success({
        "status": "ok",
        "at": at,
        "tasks": len(tasks),
        "grades": len(grades),
        "new_tasks": len(new_tasks),
    })
    response.headers["Cache-Control"] = "private, no-store"
    return response
