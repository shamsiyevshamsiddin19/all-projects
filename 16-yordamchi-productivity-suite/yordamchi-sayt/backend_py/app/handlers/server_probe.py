"""Read-only snapshot. Also runnable as the fleet SSH key's forced command."""

import json
import os
import shutil
import subprocess
import time
from pathlib import Path

SYSTEM_SERVICES = {"nginx", "postgresql", "redis", "docker", "logrotate"}


def output(*command):
    return subprocess.run(
        command, check=True, capture_output=True, text=True, timeout=1.2,
    ).stdout


def services():
    lines = output(
        "/usr/bin/systemctl", "list-units", "--type=service", "--state=running,failed",
        "--plain", "--no-legend", "--no-pager",
    ).splitlines()
    units = [line.split()[0] for line in lines if line.strip()]
    if not units:
        return []
    metadata = output(
        "/usr/bin/systemctl", "show", "--no-pager",
        "--property=Id,Description,ActiveState,FragmentPath,MemoryCurrent", *units,
    )
    result = []
    for block in metadata.strip().split("\n\n"):
        fields = dict(line.split("=", 1) for line in block.splitlines() if "=" in line)
        unit = fields.get("Id", "")
        state = fields.get("ActiveState")
        base = unit.rsplit(".", 1)[0].split("@", 1)[0]
        custom = fields.get("FragmentPath", "").startswith(("/etc/systemd/system/", "/usr/local/"))
        if not unit or not (custom or state == "failed" or base in SYSTEM_SERVICES or base.startswith("postgresql-")):
            continue
        memory = fields.get("MemoryCurrent", "")
        result.append({
            "id": unit, "name": fields.get("Description") or unit, "state": state,
            "memory": int(memory) if memory.isdecimal() and int(memory) < 2**63 else None,
        })
    return sorted(result, key=lambda entry: entry["id"])


def snapshot():
    disk = shutil.disk_usage("/")
    wanted = {"MemTotal", "MemAvailable", "SwapTotal", "SwapFree"}
    memory = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        name, _, value = line.partition(":")
        if name in wanted:
            memory[name] = int(value.split()[0]) * 1024
    return {
        "state": "online",
        "checked_at": int(time.time()),
        "uptime": int(float(Path("/proc/uptime").read_text().split()[0])),
        "cpu_count": os.cpu_count(),
        "load": round(os.getloadavg()[0], 2),
        "memory_total": memory.get("MemTotal"),
        "memory_available": memory.get("MemAvailable"),
        "swap_used": memory.get("SwapTotal", 0) - memory.get("SwapFree", 0),
        "disk_total": disk.total,
        "disk_available": disk.free,
        "services": services(),
    }


if __name__ == "__main__":
    print(json.dumps(snapshot()))
