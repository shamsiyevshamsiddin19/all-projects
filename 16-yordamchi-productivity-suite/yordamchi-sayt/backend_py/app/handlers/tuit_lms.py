"""Expose the server's LMS snapshot only to the authenticated owner."""

import json
import os
from pathlib import Path

from fastapi import Request

from ..errors import success
from ..security import require_admin

STATE_FILE = Path(os.getenv("TUIT_LMS_STATE_DIR", "/opt/yordamchi/tuit-lms/state")) / "status.json"


def snapshot(request: Request):
    require_admin(request, "TUIT-LMS ma’lumotlari faqat hisob egasiga ochiq.")
    try:
        state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        state = {"status": "waiting"}
    except (OSError, ValueError):
        state = {"status": "network"}
    response = success({"status": state["status"], "snapshot": state.get("snapshot")})
    response.headers["Cache-Control"] = "private, no-store"
    return response
