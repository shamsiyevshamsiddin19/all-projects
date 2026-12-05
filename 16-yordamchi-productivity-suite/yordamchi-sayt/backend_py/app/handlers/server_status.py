"""Read-only status for the host running Yordamchi."""

import os
import shutil
import subprocess
from pathlib import Path

from ..errors import success
from ..security import require_admin

SERVICES = {
    "Yordamchi": "yordamchi-site.service",
    "Boostday": "boostday-bot.service",
    "Userbot paneli": "userbot-panel.service",
    "PostgreSQL": "postgresql.service",
    "Nginx": "nginx.service",
}


def status(request):
    require_admin(request)
    disk = shutil.disk_usage("/")
    memory = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        name, _, value = line.partition(":")
        if name in {"MemTotal", "MemAvailable"}:
            memory[name] = int(value.split()[0]) * 1024

    services = []
    for name, unit in SERVICES.items():
        try:
            result = subprocess.run(
                ["systemctl", "is-active", unit],
                capture_output=True, text=True, timeout=0.6, check=False,
            )
            state = result.stdout.strip() or "unknown"
        except (OSError, subprocess.TimeoutExpired):
            state = "unknown"
        services.append({"name": name, "state": state})

    return success({
        "name": "Yordamchi serveri",
        "load": round(os.getloadavg()[0], 2),
        "memory_total": memory.get("MemTotal"),
        "memory_available": memory.get("MemAvailable"),
        "disk_total": disk.total,
        "disk_available": disk.free,
        "services": services,
    })
