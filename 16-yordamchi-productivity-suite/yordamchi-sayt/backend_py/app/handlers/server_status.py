"""Admin-only live fleet status over a restricted, read-only SSH identity."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from ..errors import success
from ..security import require_admin
from .server_probe import snapshot

MONITOR = Path.home() / ".config" / "yordamchi-monitor"


def remote_status(target):
    name = target["name"]
    try:
        result = subprocess.run(
            [
                "/usr/bin/ssh", "-F", "/dev/null", "-T", "-i", str(MONITOR / "identity"),
                "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
                "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=2",
                "-o", "UserKnownHostsFile=" + str(MONITOR / "known_hosts"),
                "-l", target["user"], "--", target["host"], "status",
            ],
            check=True, capture_output=True, text=True, timeout=4,
        )
        data = json.loads(result.stdout)
        if data.get("state") == "online" and isinstance(data.get("services"), list):
            return {**data, "name": name}
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
        pass
    return {"name": name, "state": "unavailable"}


def status(request):
    require_admin(request)
    config = MONITOR / "targets.json"
    targets = json.loads(config.read_text()) if config.is_file() else []
    local = {"name": "Yordamchi", **snapshot()}
    with ThreadPoolExecutor(max_workers=4) as pool:
        return success({**local, "servers": [local, *pool.map(remote_status, targets)]})
