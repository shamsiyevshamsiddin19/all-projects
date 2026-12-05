"""Admin-only live fleet status over a restricted, read-only SSH identity."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock
from time import monotonic

from ..errors import success
from ..security import require_admin
from .server_probe import snapshot

MONITOR = Path.home() / ".config" / "yordamchi-monitor"
POOL = ThreadPoolExecutor(max_workers=4)
LOCK = Lock()
PENDING = {}
CACHE = {}
REFRESH_AFTER = 3


def remote_status(target):
    name = target["name"]
    try:
        result = subprocess.run(
            [
                "/usr/bin/ssh", "-F", "/dev/null", "-T", "-i", str(MONITOR / "identity"),
                "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
                "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=6",
                "-o", "UserKnownHostsFile=" + str(MONITOR / "known_hosts"),
                "-l", target["user"], "--", target["host"], "status",
            ],
            check=True, capture_output=True, text=True, timeout=8,
        )
        data = json.loads(result.stdout)
        if data.get("state") == "online" and isinstance(data.get("services"), list):
            return {**data, "name": name}
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
        pass
    return {"name": name, "state": "unavailable"}


def fleet_status(targets):
    servers = []
    with LOCK:
        for target in targets:
            key = (target["name"], target["host"], target["user"])
            future = PENDING.get(key)
            if future is not None and future.done():
                CACHE[key] = (monotonic(), future.result())
                del PENDING[key]
            last, data = CACHE.get(key, (0, {"name": target["name"], "state": "checking"}))
            if key not in PENDING and (not last or monotonic() - last >= REFRESH_AFTER):
                PENDING[key] = POOL.submit(remote_status, target)
            servers.append(data)
    return servers


def status(request):
    require_admin(request)
    config = MONITOR / "targets.json"
    targets = json.loads(config.read_text()) if config.is_file() else []
    local = {"name": "Yordamchi", **snapshot()}
    return success({**local, "servers": [local, *fleet_status(targets)]})
