"""Transkripsiya keshi va uning imzosi."""
from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
from pathlib import Path
from typing import Any

from .core import CACHE_DIR, MODEL_DIR, Segment, TMP_DIR, Word, emit, normalize_lang_code, safe_stem

_log = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Checkpoint / cache — uzun kino uzilib qolsa noldan boshlamaslik uchun.
# Transkripsiya, tarjima va lug'at diskka saqlanadi va qayta ishlashda o'qiladi.
# ---------------------------------------------------------------------------

def cache_dir_for(video: Path) -> Path:
    try:
        st = video.stat()
        sig = f"{video.resolve()}|{st.st_size}|{int(st.st_mtime)}"
    except OSError:
        sig = str(video)
    key = hashlib.sha1(sig.encode("utf-8", "replace")).hexdigest()[:10]
    d = CACHE_DIR / f"{safe_stem(video.name)}_{key}"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _cache_enabled() -> bool:
    return os.getenv("SUBTITR_NO_CACHE", "") not in {"1", "true", "yes"}


def _load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _save_json(path: Path, data: Any) -> None:
    try:
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    except OSError as exc:
        _log.debug("kesh yozib bo'lmadi: %s", exc)


# Transkripsiya sozlamalari (VAD, anti-hallucination) o'zgarganda eski kesh
# eski — yomon — natijani abadiy qaytarib turmasligi uchun versiya raqami.
#   4 — bo'laklarga ishonch darajasi (`Segment.confidence`) qo'shildi
TRANSCRIPTION_CACHE_VERSION = 4

# Kesh faqat versiya bilan emas, transkripsiya sozlamalari bilan ham bog'lanadi:
# VAD/chegara/model o'zgarganda eski (yomon) natija qaytarilib turmasin.
# Transkripsiya mantig'i versiyasi. Natijani yaxshilaydigan o'zgarish
# kiritganda SHUNI OSHIRING — aks holda eski (yomon) natija keshdan
# qaytarilaveradi va tuzatish ko'rinmaydi.
#   2 — yutilgan nutqni topish segmentlar orasidagi teshiklarni ham ko'radi
#   3 — sidecar/embedded subtitrlar `source_lang` bo'yicha qat'iy filtrlanadi
TRANSCRIPTION_LOGIC_VERSION = "3"

_CACHE_SIGNATURE_KEYS = (
    "WHISPER_MODEL", "WHISPER_VAD", "WHISPER_MAX_NO_SPEECH", "WHISPER_LOGPROB",
    "WHISPER_COMPRESSION_RATIO", "WHISPER_HALLUCINATION_SILENCE",
    "WHISPER_MIN_SILENCE_MS", "WHISPER_SPEECH_PAD_MS", "WHISPER_MAX_WORD_DUR",
    "WHISPER_MAX_WORD_GAP", "GROQ_WHISPER_MODEL",
)


def transcription_signature() -> str:
    raw = "|".join(f"{k}={os.getenv(k, '')}" for k in _CACHE_SIGNATURE_KEYS)
    raw = f"v{TRANSCRIPTION_LOGIC_VERSION}|{raw}"
    return hashlib.sha1(raw.encode("utf-8", "replace")).hexdigest()[:12]


def load_transcription(cdir: Path, source_lang: str = "auto", no_sidecar: bool = False) -> tuple[list[Segment], list[Word], str, str] | None:
    if not _cache_enabled():
        return None
    data = _load_json(cdir / "transcription.json")
    if not isinstance(data, dict) or not data.get("segments"):
        return None
    if int(data.get("v", 1)) != TRANSCRIPTION_CACHE_VERSION:
        return None
    if str(data.get("sig", "")) != transcription_signature():
        return None
    cached_tr = str(data.get("transcriber", ""))
    if no_sidecar and cached_tr.startswith(("sidecar_srt", "embedded_srt")):
        return None
    req_lang = normalize_lang_code(source_lang)
    cached_lang = normalize_lang_code(str(data.get("lang", "")))
    if req_lang and req_lang != "auto" and cached_lang and cached_lang != "auto" and cached_lang != req_lang:
        return None
    # 4-versiyadan beri to'rtinchi element — ishonch (bo'lmasa None).
    segs = [
        Segment(float(s[0]), float(s[1]), str(s[2]),
                float(s[3]) if len(s) > 3 and s[3] is not None else None)
        for s in data["segments"]
    ]
    words = [Word(float(w[0]), float(w[1]), str(w[2])) for w in data.get("words", [])]
    return segs, words, str(data.get("lang", "")), str(data.get("transcriber", "")) + "+cache"


def save_transcription(cdir: Path, segs: list[Segment], words: list[Word], lang: str, transcriber: str) -> None:
    if not _cache_enabled():
        return
    _save_json(cdir / "transcription.json", {
        "v": TRANSCRIPTION_CACHE_VERSION,
        "sig": transcription_signature(),
        "segments": [[s.start, s.end, s.text, s.confidence] for s in segs],
        "words": [[w.start, w.end, w.word] for w in words],
        "lang": lang,
        "transcriber": transcriber,
    })


# ---------------------------------------------------------------------------
# Kesh hajmi va tozalash
#
# Ishchi fayllar ko'rinmas joyda (XDG kesh papkasi) yotadi, shuning uchun
# foydalanuvchi ularning o'sib ketganini sezmaydi. Bu yerdagi ikki funksiya
# ilovaga "qancha joy band" va "tozalash" imkonini beradi.
# ---------------------------------------------------------------------------

def _dir_size(path: Path) -> int:
    total = 0
    if not path.is_dir():
        return 0
    for item in path.rglob("*"):
        try:
            if item.is_file():
                total += item.stat().st_size
        except OSError:
            continue
    return total


# Tozalanadigan bo'limlar: nom -> (papka, tushuntirish).
# "downloads" — havoladan yuklangan videolar (eng ko'p joy shu yerda ketadi);
# "work"      — tugamay qolgan ishlardan qolgan vaqtinchalik papkalar;
# "transcripts" — tayyor transkripsiya/tarjima/lug'at (o'chirilsa AI'ga
#                 qayta pul ketadi, shuning uchun "all" ga kirmaydi);
# "models"    — yuklab olingan Whisper modellari (qaytadan yuklab olinadi).
def _sections() -> dict[str, tuple[Path, str]]:
    return {
        "downloads": (TMP_DIR / "yuklamalar", "Yuklab olingan videolar"),
        "work": (TMP_DIR, "Ishchi fayllar"),
        "transcripts": (CACHE_DIR, "Tayyor matn va tarjimalar"),
        "models": (MODEL_DIR, "AI modellar"),
    }


def cache_usage() -> dict[str, Any]:
    """Har bir kesh bo'limining hajmi (bayt)."""
    sections = _sections()
    sizes = {name: _dir_size(path) for name, (path, _label) in sections.items()}
    sizes["transcripts"] = max(0, sizes["transcripts"] - _dir_size(CACHE_DIR / "sessions"))
    # "work" ichida "downloads" ham bor — qo'shib yubormaslik uchun ayiramiz.
    sizes["work"] = max(0, sizes["work"] - sizes["downloads"])
    return {
        "sections": [
            {
                "name": name,
                "label": sections[name][1],
                "path": str(sections[name][0]),
                "bytes": sizes[name],
            }
            for name in sections
        ],
        "total": sum(sizes.values()),
    }


def clear_cache(what: str = "downloads") -> dict[str, Any]:
    """Keshni tozalaydi va bo'shagan joyni qaytaradi.

    `what`: "downloads" (sukut — xavfsiz, faqat qayta yuklash kerak bo'ladi),
    "work", "models", "transcripts" yoki "all".

    DIQQAT: "all" ichiga "transcripts" KIRMAYDI — tayyor tarjimani o'chirish
    foydalanuvchiga qaytadan pul turadi, shuning uchun uni faqat atayin
    so'raganda o'chiramiz."""
    sections = _sections()
    if what == "all":
        names = ["downloads", "work", "models"]
    elif what in sections:
        names = [what]
    else:
        raise RuntimeError(f"Noma'lum kesh bo'limi: {what}")

    freed = 0
    for name in names:
        path = sections[name][0]
        if not path.is_dir():
            continue
        if name in {"work", "transcripts"}:
            # TMP_DIR ning o'zini o'chirmaymiz: ichidagi "yuklamalar"
            # alohida bo'lim, qolgani — tashlandiq ish papkalari.
            for item in path.iterdir():
                if item == sections["downloads"][0] or item == CACHE_DIR / "sessions":
                    continue
                freed += _dir_size(item) if item.is_dir() else item.stat().st_size
                if item.is_dir():
                    shutil.rmtree(item, ignore_errors=True)
                else:
                    item.unlink(missing_ok=True)
            continue
        freed += _dir_size(path)
        shutil.rmtree(path, ignore_errors=True)
        path.mkdir(parents=True, exist_ok=True)
    return {"freed": freed, "cleared": names, **cache_usage()}


def prune_transcript_cache(
    cache_dir: Path | None = None,
    max_dirs: int = 300,
    max_total_bytes: int = 1024 * 1024 * 1024,  # 1 GB
) -> int:
    """Eski transkripsiya kesh papkalarini LRU (eng eski mtime) bo'yicha tozalaydi.

    Agar kesh papkalari soni `max_dirs` dan oshsa yoki umumiy hajm `max_total_bytes` dan
    oshsa, eng eski papkalar o'chiriladi. Bo'shatilgan baytlarni qaytaradi.
    """
    cdir = cache_dir or CACHE_DIR
    if not cdir.is_dir():
        return 0

    entries: list[tuple[float, int, Path]] = []
    total_size = 0
    try:
        for item in cdir.iterdir():
            if item.name == "sessions" or not item.is_dir():
                continue
            try:
                st = item.stat()
                sz = _dir_size(item)
                entries.append((st.st_mtime, sz, item))
                total_size += sz
            except OSError:
                continue
    except OSError:
        return 0

    if len(entries) <= max_dirs and total_size <= max_total_bytes:
        return 0

    # Eng eski mtime bo'yicha tartiblaymiz (LRU)
    entries.sort(key=lambda x: x[0])
    freed = 0
    remaining_count = len(entries)
    remaining_size = total_size

    for _mtime, sz, item in entries:
        if remaining_count <= max_dirs and remaining_size <= max_total_bytes:
            break
        try:
            shutil.rmtree(item, ignore_errors=True)
            if not item.exists():
                freed += sz
                remaining_size -= sz
                remaining_count -= 1
        except OSError:
            continue

    if freed > 0:
        _log.info("Eski transkripsiya keshi tozalandi: %d bayt bo'shatildi", freed)
    return freed

