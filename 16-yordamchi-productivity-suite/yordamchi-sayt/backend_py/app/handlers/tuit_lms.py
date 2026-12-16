"""Expose and persist the owner's TUIT-LMS snapshot (server worker + Chrome extension bridge)."""

from __future__ import annotations

import json
import os
from pathlib import Path

from fastapi import Request

from .. import db
from ..errors import ApiError, success
from ..owner import owner_context
from ..security import require_admin

STATE_FILE = Path(os.getenv("TUIT_LMS_STATE_DIR", "/opt/yordamchi/tuit-lms/state")) / "status.json"
STORAGE_KEY = "tuit_lms_snapshot_v1"


def _read_file_state() -> dict | None:
    try:
        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (FileNotFoundError, OSError, ValueError):
        return None


def _read_db_state(ctx: dict) -> dict | None:
    try:
        raw = db.storage_get(STORAGE_KEY, ctx)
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


def snapshot(request: Request):
    require_admin(request, "TUIT-LMS ma’lumotlari faqat hisob egasiga ochiq.")
    ctx = owner_context(request)
    db_state = _read_db_state(ctx)
    file_state = _read_file_state()

    # Eng yangi muvaffaqiyatli snapshotni tanlaymiz (Chrome kengaytmasi yoki server worker).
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
    require_admin(request, "TUIT-LMS ma’lumotlarini faqat hisob egasi saqlay oladi.")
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

    payload = {"status": "ok", "snapshot": snap}
    ctx = owner_context(request)
    db.storage_set(STORAGE_KEY, json.dumps(payload, ensure_ascii=False, separators=(",", ":")), ctx)
    response = success({"status": "ok", "at": at, "tasks": len(tasks), "grades": len(grades)})
    response.headers["Cache-Control"] = "private, no-store"
    return response
