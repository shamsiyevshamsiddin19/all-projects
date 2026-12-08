"""Original videodan alohida, brauzer uchun qulay ijro nusxasi."""

import fcntl
import logging
import os
import subprocess
from pathlib import Path
from uuid import uuid4

from .media_previews import _ffmpeg

_LOG = logging.getLogger(__name__)
_VIDEO_FORMATS = "avi,matroska,webm,mov,mpeg,mpegvideo"


def stream_path(source: Path) -> Path:
    return source.with_suffix(".play.mp4")


def build_stream(source: Path) -> bool:
    """H.264/AAC va oldinda indeks bilan yengil MP4 tayyorlaydi."""
    target = stream_path(source)
    ffmpeg = _ffmpeg()
    if not ffmpeg:
        return False

    temporary = target.with_name(f".{uuid4().hex}.mp4")
    try:
        # Gunicorn worker'lari server CPU'sini bir vaqtda band qilmasin.
        with (source.parent / ".encoding.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if target.is_file():
                return True
            if not source.is_file():
                return False
            original_size = source.stat().st_size
            result = subprocess.run([
                "nice", "-n", "10", ffmpeg, "-nostdin", "-loglevel", "error",
                "-max_alloc", "67108864", "-protocol_whitelist", "file,pipe",
                "-format_whitelist", _VIDEO_FORMATS, "-threads", "1", "-filter_threads", "1",
                "-i", str(source), "-map", "0:v:0", "-map", "0:a:0?",
                "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                "-c:v", "libx264", "-threads:v", "1", "-profile:v", "main", "-preset", "veryfast",
                "-pix_fmt", "yuv420p", "-crf", "24", "-maxrate", "1400k", "-bufsize", "1400k",
                "-fpsmax", "30", "-force_key_frames", "expr:gte(t,n_forced*2)",
                "-c:a", "aac", "-b:a", "96k", "-ac", "2",
                "-map_metadata", "-1", "-map_chapters", "-1",
                "-movflags", "+faststart", "-y", str(temporary),
            ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=240, check=False)
            if (result.returncode == 0 and temporary.is_file()
                    and 0 < temporary.stat().st_size < original_size * 0.90
                    and source.is_file()):
                os.replace(temporary, target)
                if not source.is_file():
                    target.unlink(missing_ok=True)
                    return False
                return True
    except (OSError, subprocess.TimeoutExpired):
        _LOG.warning("Video ijro nusxasi tayyorlanmadi: %s", source.name)
    finally:
        temporary.unlink(missing_ok=True)
    return False


def build_streams(sources: list[Path]) -> None:
    for source in sources:
        build_stream(source)
