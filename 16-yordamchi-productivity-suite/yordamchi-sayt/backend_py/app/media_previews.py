"""Media listasiga kichik JPEG muqovalar tayyorlash."""

import logging
import os
import shutil
import subprocess
import threading
from pathlib import Path
from uuid import uuid4

_LOG = logging.getLogger(__name__)
_SLOT = threading.BoundedSemaphore(1)
_FORMATS = "aac,avi,flac,matroska,webm,mov,mp3,mpeg,mpegvideo,ogg,wav"


def preview_path(source: Path) -> Path:
    return source.with_suffix(".preview.jpg")


def _ffmpeg():
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        from imageio_ffmpeg import get_ffmpeg_exe

        return get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        return None


def build_preview(source: Path, section: str) -> bool:
    """Audio ichidagi muqovani yoki video kadrini ajratib, atomik saqlaydi."""
    target = preview_path(source)
    if target.is_file():
        return True
    ffmpeg = _ffmpeg()
    if not ffmpeg or section not in {"audio", "video"}:
        return False

    temporary = target.with_name(f".{uuid4().hex}.jpg")
    command = [
        ffmpeg, "-nostdin", "-loglevel", "error", "-max_alloc", "67108864",
        "-protocol_whitelist", "file,pipe", "-format_whitelist", _FORMATS,
        "-threads", "1", "-filter_threads", "1",
    ]
    try:
        with _SLOT:
            for seek in ([["-ss", "1"], []] if section == "video" else [[]]):
                temporary.unlink(missing_ok=True)
                result = subprocess.run(
                    command + seek + [
                        "-i", str(source), "-map", "0:v:0", "-frames:v", "1",
                        "-vf", "scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2",
                        "-q:v", "4", "-y", str(temporary),
                    ],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                    timeout=7, check=False,
                )
                if result.returncode == 0 and temporary.is_file() and temporary.stat().st_size:
                    os.replace(temporary, target)
                    return True
    except (OSError, subprocess.TimeoutExpired):
        _LOG.warning("Media preview xatosi: %s", source.name)
    finally:
        temporary.unlink(missing_ok=True)
    return False
