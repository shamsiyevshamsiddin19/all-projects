"""Video va audio: yuklab olish, skanerlash, subtitr fayllari, ffprobe/ffmpeg."""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from .core import FFMPEG, FFPROBE, KINO_DIR, MEDIA_EXTS, ROOT, SUB_EXTS, Segment, TMP_DIR, VIDEO_EXTS, YTDLP, emit, ensure_dirs, is_url, normalize_lang_code, require_tool, run, stop_child, wrap_lines
from .pinterest import download_pinterest_media, is_pinterest_url


# Video sifati: foydalanuvchi tanlaydigan maksimal balandlik.
QUALITY_HEIGHTS = {"720": 720, "1080": 1080, "1440": 1440, "2160": 2160}
DEFAULT_QUALITY = os.getenv("SUB_QUALITY", "1080")


def quality_height(value: str | None) -> int:
    """Tanlangan sifatni piksel balandligiga aylantiradi."""
    return QUALITY_HEIGHTS.get(str(value or "").strip(), QUALITY_HEIGHTS[DEFAULT_QUALITY]
                               if DEFAULT_QUALITY in QUALITY_HEIGHTS else 1080)


# yt-dlp uchun JS dvigateli nomi, bir marta aniqlanadi.
#
# DIQQAT: bu o'zgaruvchi `js_runtime_args()` bilan BIR XIL modulda turishi
# shart — `global` e'loni faqat o'z modulining global nomiga qaraydi.
# Boshqa modulga ko'chirilsa, NameError bo'ladi va pyflakes buni ko'rmaydi.
_JS_RUNTIME_CACHE: str | None = None


def js_runtime_args() -> list[str]:
    """yt-dlp uchun JavaScript runtime argumenti.

    YouTube 2025 yildan beri format havolalarini JS "challenge" bilan yopadi:
    runtime bo'lmasa yt-dlp faqat 360p (format 18) ni ko'radi yoki umuman
    "This video is not available" deydi. Sukut bo'yicha faqat `deno` yoqilgan,
    shuning uchun tizimda topilgan runtime'ni o'zimiz ko'rsatamiz."""
    global _JS_RUNTIME_CACHE
    if _JS_RUNTIME_CACHE is None:
        for name in ("deno", "node", "bun"):
            if shutil.which(name):
                _JS_RUNTIME_CACHE = name
                break
        else:
            _JS_RUNTIME_CACHE = ""
    return ["--js-runtimes", _JS_RUNTIME_CACHE] if _JS_RUNTIME_CACHE else []


def update_ytdlp() -> dict[str, Any]:
    """yt-dlp'ni o'zini-o'zi yangilaydi (`yt-dlp -U`). Kino/video saytlar tez-tez
    o'zgargani uchun yuklovchini yangi tutish yuklashning ishlab turishini ta'minlaydi.
    Frozen exe yonidagi tools/yt-dlp.exe binarisi yangilanadi."""
    if not (os.path.isfile(YTDLP) or shutil.which(YTDLP)):
        return {"updated": False, "message": "yt-dlp topilmadi"}
    try:
        proc = subprocess.run(
            [YTDLP, "-U"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=120,
        )
        out = ((proc.stdout or "") + (proc.stderr or "")).strip()
        low = out.lower()
        changed = "updating to" in low or "updated yt-dlp" in low
        return {"updated": changed, "message": out[-400:] if out else "yt-dlp allaqachon eng yangi"}
    except Exception as exc:  # noqa: BLE001 — yangilash majburiy emas, xatoni yumshoq qaytaramiz
        return {"updated": False, "message": f"Yangilab bo'lmadi: {exc}"}


# --- Yuklangan videolar keshi ------------------------------------------------
#
# Bir xil havola ikki marta yuklanmasin deb yuklangan video `TMP_DIR/yuklamalar`
# da saqlanadi. Ilgari bu papka HECH QACHON tozalanmasdi va ko'rinmas joyda
# (keshda) o'nlab gigabaytgacha o'sib ketardi.

# Havoladagi mazmunga ta'sir qilmaydigan ("kuzatuv") parametrlar. Ular kesh
# kalitiga kirsa, bitta videoning `&t=42` li va `&t=0` li varianti ikkita
# alohida nusxa bo'lib yotib qoladi.
_CACHE_IGNORED_PARAMS = {
    "t", "start", "end", "si", "feature", "app", "ab_channel", "pp",
    "start_radio", "index", "spm", "fbclid", "gclid", "igshid",
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
}


def normalize_url_for_cache(url: str) -> str:
    """Havolani kesh kaliti uchun soddalashtiradi.

    YouTube uchun faqat video ID qoladi — `youtu.be/ID`, `watch?v=ID&t=90`,
    `shorts/ID` va `embed/ID` bitta faylga olib keladi."""
    raw = (url or "").strip()
    try:
        parsed = urlsplit(raw)
    except ValueError:
        return raw
    host = (parsed.hostname or "").lower()
    for prefix in ("www.", "m."):
        if host.startswith(prefix):
            host = host[len(prefix):]
    path = parsed.path.rstrip("/")
    query = parse_qsl(parsed.query, keep_blank_values=False)

    if host in {"youtube.com", "youtu.be", "music.youtube.com"}:
        video_id = ""
        if host == "youtu.be":
            video_id = path.lstrip("/").split("/")[0]
        else:
            video_id = dict(query).get("v", "")
            for marker in ("/shorts/", "/embed/", "/live/"):
                if not video_id and path.startswith(marker):
                    video_id = path.split(marker, 1)[1].split("/")[0]
        if video_id:
            return f"youtube:{video_id}"

    # Boshqa saytlar: faqat kuzatuv parametrlari tashlanadi. Yo'l (path)
    # pastki registrga TUSHIRILMAYDI — ko'p saytlarda ID registrga sezgir.
    kept = sorted((k, v) for k, v in query if k.lower() not in _CACHE_IGNORED_PARAMS)
    return urlunsplit(("", host, path, urlencode(kept), ""))


def download_cache_key(url: str, quality: str | None = None) -> str:
    identity = f"{normalize_url_for_cache(url)}|height={quality_height(quality)}"
    return hashlib.sha256(identity.encode("utf-8", "replace")).hexdigest()[:20]


def human_bytes(size: int) -> str:
    """Baytni o'qiladigan ko'rinishga o'giradi ("1.4 GB", "390 MB")."""
    if size >= 1024 ** 3:
        return f"{size / 1024 ** 3:.1f} GB"
    if size >= 1024 ** 2:
        return f"{round(size / 1024 ** 2)} MB"
    return f"{round(size / 1024)} KB"


def _cache_limit_bytes() -> int:
    """Yuklamalar keshining chegarasi (GB). 0 yoki manfiy — cheklanmaydi."""
    try:
        gb = float(os.getenv("SUBTITR_DL_CACHE_GB", "5"))
    except (TypeError, ValueError):
        gb = 5.0
    return int(gb * 1024 ** 3) if gb > 0 else 0


def prune_download_cache(dl_dir: Path, keep: Path | None = None) -> int:
    """Kesh hajmini chegara ostiga tushiradi; o'chirilgan baytlarni qaytaradi.

    Eng ESKI yuklanganlar birinchi o'chiriladi. Faylga "oxirgi ishlatilgan"
    vaqtini yozib qo'yish mumkin emas: `cache.cache_dir_for()` transkripsiya
    kesh kalitiga faylning `st_mtime` ini kiritadi, ya'ni `touch()` qilsak
    o'sha videoning tayyor transkripsiyasi yo'qoladi.
    """
    limit = _cache_limit_bytes()
    if limit <= 0 or not dl_dir.is_dir():
        return 0
    files: list[tuple[float, int, Path]] = []
    total = 0
    for path in dl_dir.iterdir():
        if not path.is_file() or path.suffix.lower() not in MEDIA_EXTS:
            continue
        try:
            st = path.stat()
        except OSError:
            continue
        files.append((st.st_mtime, st.st_size, path))
        total += st.st_size
    if total <= limit:
        return 0
    freed = 0
    for _mtime, size, path in sorted(files):
        if total - freed <= limit:
            break
        if keep is not None and path == keep:
            continue
        try:
            path.unlink()
        except OSError:
            continue
        freed += size
    if freed:
        emit(
            "progress",
            message=f"Keshdan {human_bytes(freed)} eski video o'chirildi",
            progress=0.0,
        )
    return freed


def download_video(
    url: str,
    dest_dir: Path | None = None,
    use_cache: bool = True,
    progress_lo: float = 0.01,
    progress_hi: float = 0.05,
    quality: str | None = None,
    upscale: bool = False,
) -> Path:
    """yt-dlp qo'llab-quvvatlaydigan istalgan havoladan (YouTube, Instagram,
    kino saytlari va h.k.) videoni yuklab oladi.

    dest_dir=None bo'lsa — ishchi papkaga (qayta ishlash uchun, keshlanadi).
    Ko'rinadigan papka berilsa (masalan Videos/Yuklab olingan) — o'sha yerga toza
    nom bilan saqlaydi."""
    url = url.strip()
    if is_pinterest_url(url):
        return download_pinterest_media(
            url,
            dest_dir=dest_dir,
            use_cache=use_cache,
            progress_lo=progress_lo,
            progress_hi=progress_hi,
            quality=quality,
        )

    if not (os.path.isfile(YTDLP) or shutil.which(YTDLP)):
        raise RuntimeError("yt-dlp topilmadi — havoladan yuklab bo'lmaydi.")

    dl_dir = dest_dir or (TMP_DIR / "yuklamalar")
    dl_dir.mkdir(parents=True, exist_ok=True)
    key = download_cache_key(url, quality)
    span = max(0.0, progress_hi - progress_lo)

    if use_cache:
        # Bir xil havola avval yuklangan bo'lsa — qaytadan yuklamaymiz.
        for existing in dl_dir.glob(f"*__{key}.*"):
            if existing.suffix.lower() in VIDEO_EXTS and existing.stat().st_size > 0:
                emit("progress", message="Video allaqachon yuklangan (keshdan)", progress=progress_lo)
                return existing
        out_tmpl = str(dl_dir / ("%(title).70s__" + key + ".%(ext)s"))
    else:
        out_tmpl = str(dl_dir / "%(title).120s.%(ext)s")

    emit("progress", message="Video havolasi tekshirilmoqda", progress=progress_lo)
    ffmpeg_dir = str(Path(FFMPEG).parent)
    max_height = quality_height(quality)

    def attempt(extra_args: list[str]) -> tuple[int, Path | None, list[str]]:
        cmd = [
            YTDLP, "--no-playlist", "--no-warnings", "--no-mtime",
            *js_runtime_args(),
            # Audio uchun AVVAL m4a (AAC) so'raladi. YouTube sukut bo'yicha
            # Opus beradi, Opus esa MP4 ga kuydirishda baribir AAC ga qayta
            # kodlanadi — ya'ni bir marta ortiqcha yo'qotish bo'ladi. m4a
            # tanlansa, subtitr kuydirishda audio `-c:a copy` bilan o'tadi.
            # Topilmasa oddiy zaxira zanjiri ishlaydi.
            "-f", (
                f"bv*[height<={max_height}]+ba[ext=m4a]"
                f"/bv*[height<={max_height}]+ba"
                f"/b[height<={max_height}]"
                f"/bv*+ba[ext=m4a]/bv*+ba/b"
            ),
            "--merge-output-format", "mp4",
            "--ffmpeg-location", ffmpeg_dir,
            "--newline",
            "-o", out_tmpl,
            "--print", "after_move:filepath",
            *extra_args,
            url,
        ]
        # stderr'ni stdout'ga qo'shamiz — progress ba'zan stderr'da, ba'zan stdout'da
        # bo'ladi; bitta oqimda hammasini o'qib, ambiguity'dan qutulamiz.
        proc = subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace",
        )
        tail: list[str] = []
        found: Path | None = None
        last_pct = -1
        assert proc.stdout is not None
        try:
            for line in proc.stdout:
                line = line.rstrip("\r\n")
                tail.append(line)
                if len(tail) > 40:
                    tail.pop(0)
                m = re.search(r"\[download\]\s+([\d.]+)%", line)
                if m:
                    try:
                        pct = int(float(m.group(1)))
                    except ValueError:
                        pct = last_pct
                    if pct != last_pct:
                        last_pct = pct
                        emit("progress", message=f"Video yuklab olinmoqda {pct}%",
                             progress=progress_lo + span * (pct / 100.0))
                elif line.strip() and not line.lstrip().startswith("[") and (
                    line.strip().lower().endswith((".mp4", ".mkv", ".webm", ".mov", ".m4v", ".avi"))
                ):
                    found = Path(line.strip())
            proc.wait()
        except BaseException:
            # "Bekor qilish" — yt-dlp (va u ishga tushirgan ffmpeg) to'xtaydi.
            stop_child(proc, "yt-dlp")
            raise

        if found is None or not found.exists():
            # Zaxira: papkadagi eng yangi mos faylni topamiz.
            pattern = f"*__{key}.*" if use_cache else "*"
            candidates = [p for p in dl_dir.glob(pattern) if p.suffix.lower() in VIDEO_EXTS and p.stat().st_size > 0]
            found = max(candidates, key=lambda p: p.stat().st_mtime) if candidates else None
        return proc.returncode, found, tail

    # YouTube vaqti-vaqti bilan ayrim "player client"larni bloklaydi va butunlay
    # ishlaydigan video uchun ham "This video is not available" deydi. Shu sababli
    # birinchi urinish muvaffaqiyatsiz bo'lsa, boshqa klientlar bilan qaytaramiz.
    attempts: list[list[str]] = [[]]
    if re.search(r"(youtube\.com|youtu\.be)", url, re.I):
        attempts += [
            ["--extractor-args", "youtube:player_client=android"],
            ["--extractor-args", "youtube:player_client=tv,web_safari,ios,mweb"],
        ]

    code, final_path, tail = 1, None, []
    for index, extra in enumerate(attempts):
        if index:
            emit("progress", message="Boshqa usul bilan qayta urinilmoqda", progress=progress_lo)
        code, final_path, tail = attempt(extra)
        if code == 0 and final_path is not None and final_path.exists():
            break

    if code != 0 or final_path is None or not final_path.exists():
        err = "\n".join(tail)[-600:] or "noma'lum"
        raise RuntimeError("Videoni yuklab bo'lmadi: " + err)
    emit("progress", message="Video yuklandi", progress=progress_hi)
    if use_cache:
        # Yangi fayl qo'shildi — kesh chegaradan oshgan bo'lsa, eng eskilarini
        # o'chiramiz (hozirgina yuklanganiga tegmaymiz).
        prune_download_cache(dl_dir, keep=final_path)
    return final_path


def playlist_entries(url: str, limit: int = 25) -> list[dict[str, str]]:
    """Return a *selection list* for a playlist/channel without downloading it.

    The application deliberately fetches individual selected URLs afterwards.
    That keeps a channel URL from silently consuming a disk with hundreds of
    videos and lets the desktop queue report an error per item.
    """
    url = (url or "").strip()
    if not url:
        raise RuntimeError("Playlist havolasi bo'sh")
    if not (os.path.isfile(YTDLP) or shutil.which(YTDLP)):
        raise RuntimeError("yt-dlp topilmadi — playlist o'qib bo'lmaydi.")
    limit = max(1, min(int(limit), 100))
    cmd = [
        YTDLP, "--flat-playlist", "--dump-single-json", "--no-warnings",
        "--playlist-end", str(limit), *js_runtime_args(), url,
    ]
    proc = subprocess.run(
        cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
        timeout=90,
    )
    if proc.returncode != 0:
        raise RuntimeError("Playlistni o'qib bo'lmadi: " + (proc.stderr or proc.stdout)[-600:])
    try:
        payload = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise RuntimeError("Playlist javobi o'qilmadi") from exc
    raw_entries = payload.get("entries") if isinstance(payload, dict) else None
    if not isinstance(raw_entries, list):
        raw_entries = [payload] if isinstance(payload, dict) else []
    entries: list[dict[str, str]] = []
    for item in raw_entries:
        if not isinstance(item, dict):
            continue
        item_url = str(item.get("webpage_url") or item.get("url") or "").strip()
        item_id = str(item.get("id") or "").strip()
        if item_url and not item_url.startswith("http") and item_id:
            item_url = f"https://www.youtube.com/watch?v={item_id}"
        if not item_url.startswith("http"):
            continue
        entries.append({
            "id": item_id,
            "title": str(item.get("title") or item_id or "Nomsiz video"),
            "url": item_url,
            "duration": str(item.get("duration") or ""),
        })
    if not entries:
        raise RuntimeError("Playlistda yuklash mumkin bo'lgan video topilmadi")
    return entries


def normalize_video_path(value: str, quality: str | None = None) -> Path:
    if is_url(value):
        return download_video(value, quality=quality)
    path = Path(value)
    if not path.is_absolute():
        local = (ROOT / value).resolve()
        if local.exists():
            path = local
        else:
            path = KINO_DIR / value
    path = path.resolve()
    if not path.exists():
        raise RuntimeError(f"Video topilmadi: {path}")
    if path.suffix.lower() not in MEDIA_EXTS:
        raise RuntimeError("Bu video formati qo'llab-quvvatlanmaydi")
    return path


def scan(target_dir: str | None = None) -> list[dict[str, Any]]:
    ensure_dirs()
    scan_path = Path(target_dir) if target_dir else KINO_DIR
    if not scan_path.exists() or not scan_path.is_dir():
        return []

    videos: list[dict[str, Any]] = []
    try:
        for path in sorted(scan_path.iterdir()):
            if path.is_dir():
                videos.append({
                    "name": path.name,
                    "path": str(path),
                    "size": 0,
                    "subtitle": "",
                    "subtitleName": "",
                    "isDir": True,
                })
            elif path.is_file() and path.suffix.lower() in MEDIA_EXTS:
                sidecar = find_sidecar_subtitle(path)
                videos.append({
                    "name": path.name,
                    "path": str(path),
                    "size": path.stat().st_size,
                    "subtitle": str(sidecar) if sidecar else "",
                    "subtitleName": sidecar.name if sidecar else "",
                    "isDir": False,
                })
    except Exception:
        pass
    return videos


_SUB_LANG_ALIASES: dict[str, str] = {
    "ru": "ru", "rus": "ru", "russian": "ru", "ruru": "ru",
    "en": "en", "eng": "en", "english": "en", "enus": "en", "engb": "en",
    "uz": "uz", "uzb": "uz", "uzbek": "uz",
    "tr": "tr", "tur": "tr", "turkish": "tr",
    "ko": "ko", "kor": "ko", "korean": "ko",
    "ja": "ja", "jpn": "ja", "japanese": "ja",
    "zh": "zh", "zho": "zh", "chi": "zh", "chinese": "zh",
    "ar": "ar", "ara": "ar", "arabic": "ar",
    "de": "de", "deu": "de", "ger": "de", "german": "de",
    "fr": "fr", "fra": "fr", "fre": "fr", "french": "fr",
    "es": "es", "spa": "es", "spanish": "es",
    "kk": "kk", "kaz": "kk", "kazakh": "kk",
    "ky": "ky", "kir": "ky", "kyrgyz": "ky",
    "tg": "tg", "tgk": "tg", "tajik": "tg",
}


def _subtitle_file_lang(path: Path) -> str:
    """Subtitr fayl nomidan til kodini ajratadi (masalan `.rus.srt` -> `'ru'`)."""
    tokens = [t for t in re.split(r"[._\-\s()\[\]]+", path.stem.lower()) if t]
    for tok in reversed(tokens[-2:]):
        if tok in _SUB_LANG_ALIASES:
            return _SUB_LANG_ALIASES[tok]
    return ""


def find_sidecar_subtitle(video: Path, source_lang: str = "auto") -> Path | None:
    """Video yonidagi mos subtitr faylini topadi; `source_lang` berilsa boshqa tilni olmaydi."""
    target = normalize_lang_code(source_lang)
    if target == "auto":
        target = ""

    exact_matches = [video.with_suffix(ext) for ext in SUB_EXTS if video.with_suffix(ext).exists()]
    stem_matches: list[Path] = []
    try:
        for candidate in sorted(video.parent.glob(video.stem + ".*")):
            if candidate.suffix.lower() in SUB_EXTS and candidate not in exact_matches:
                stem_matches.append(candidate)
    except OSError:
        pass
    all_stem = exact_matches + stem_matches

    if not target:
        return all_stem[0] if all_stem else None

    # 1. Video nomi bilan bir xil bo'lgan va aynan kerakli tildagi subtitr
    for c in all_stem:
        if _subtitle_file_lang(c) == target:
            return c

    # 2. Til tegisiz aniq video nomidagi subtitr (masalan `kino.srt`)
    for c in exact_matches:
        if _subtitle_file_lang(c) == "":
            return c

    # 3. Papkada bitta video bo'lsa, boshqa nomli lekin aynan kerakli tildagi SRT
    #    (masalan `Гарри Поттер.mkv` yonida `Harry.Potter.2001.ruRU.srt`)
    try:
        entries = list(video.parent.iterdir())
        video_count = sum(1 for p in entries if p.is_file() and p.suffix.lower() in MEDIA_EXTS)
        if video_count <= 1:
            for p in sorted(entries):
                if p.is_file() and p.suffix.lower() in SUB_EXTS and _subtitle_file_lang(p) == target:
                    return p
    except OSError:
        pass

    return None


def strip_tags(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("{\\an8}", "").replace("{\\an2}", "")
    return " ".join(text.split())


def srt_time_to_seconds(raw: str) -> float:
    raw = raw.strip().replace(",", ".")
    hms = raw.split(":")
    if len(hms) == 3:
        h, m, s = hms
        return int(h) * 3600 + int(m) * 60 + float(s)
    if len(hms) == 2:
        m, s = hms
        return int(m) * 60 + float(s)
    return float(raw)


def seconds_to_srt_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    total_ms = int(round(seconds * 1000))
    ms = total_ms % 1000
    total_s = total_ms // 1000
    s = total_s % 60
    m = (total_s // 60) % 60
    h = total_s // 3600
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def seconds_to_ass_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    cs = int(round(seconds * 100))
    total_s = cs // 100
    cs %= 100
    s = total_s % 60
    m = (total_s // 60) % 60
    h = total_s // 3600
    return f"{h:d}:{m:02d}:{s:02d}.{cs:02d}"


def read_subtitle_text(path: Path) -> str:
    """Read a subtitle file, guessing the encoding.

    Sidecar SRTs for Russian films are frequently Windows-1251 (cp1251), which
    is invalid UTF-8. We try UTF-8 first, then common single-byte code pages,
    and finally latin-1 (which never fails) so text is never garbled.
    """
    data = path.read_bytes()
    for enc in ("utf-8-sig", "utf-8", "cp1251", "cp1252", "cp1254"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1", errors="replace")


def parse_srt_text(raw: str) -> list[Segment]:
    """SRT MATNINI bo'laklarga ajratadi (faylga bog'lanmagan).

    Alohida ajratilgan, chunki VTT ham shu orqali o'qiladi — ilgari u avval
    vaqtinchalik `.srt` fayl yozib, keyin shuni qayta o'qirdi."""
    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
    blocks = re.split(r"\n\s*\n", raw.strip())
    segments: list[Segment] = []
    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        time_index = next((i for i, ln in enumerate(lines) if "-->" in ln), -1)
        if time_index < 0:
            continue
        start_raw, end_raw = [p.strip() for p in lines[time_index].split("-->", 1)]
        end_raw = end_raw.split()[0]
        text = strip_tags(" ".join(lines[time_index + 1:]))
        if not text:
            continue
        segments.append(Segment(srt_time_to_seconds(start_raw), srt_time_to_seconds(end_raw), text))
    return segments


def parse_srt(path: Path) -> list[Segment]:
    return parse_srt_text(read_subtitle_text(path))


def parse_ass(path: Path) -> list[Segment]:
    """Read timed Dialogue lines from an ASS/SSA subtitle file.

    ASS dialogue text has nine fixed CSV fields before text.  Splitting only
    nine times preserves commas in a spoken line; override tags are removed
    and ASS line breaks are made normal text before the standard cleaner runs.
    """
    in_events = False
    segments: list[Segment] = []
    for line in read_subtitle_text(path).replace("\r", "").splitlines():
        stripped = line.strip()
        if stripped.lower() == "[events]":
            in_events = True
            continue
        if stripped.startswith("["):
            in_events = False
        if not in_events or not stripped.lower().startswith("dialogue:"):
            continue
        fields = stripped.split(":", 1)[1].split(",", 9)
        if len(fields) != 10:
            continue
        try:
            start, end = srt_time_to_seconds(fields[1]), srt_time_to_seconds(fields[2])
        except (TypeError, ValueError):
            continue
        text = re.sub(r"\{[^}]*\}", "", fields[9])
        text = text.replace(r"\N", " ").replace(r"\n", " ").replace(r"\h", " ")
        text = strip_tags(text)
        if text:
            segments.append(Segment(start, end, text))
    return segments


def parse_subtitle(path: Path) -> list[Segment]:
    """Parse an explicitly imported SRT, VTT, ASS or SSA file."""
    suffix = path.suffix.lower()
    if suffix in {".ass", ".ssa"}:
        return parse_ass(path)
    if suffix == ".vtt":
        return parse_vtt(path)
    if suffix == ".srt":
        return parse_srt(path)
    raise RuntimeError("Faqat SRT, VTT, ASS yoki SSA subtitr fayli import qilinadi")


def parse_vtt(path: Path) -> list[Segment]:
    raw = read_subtitle_text(path)
    raw = raw.replace("WEBVTT", "", 1)
    # Convert millisecond separators only inside timestamp lines so subtitle
    # text keeps its own periods (e.g. "Mr. Smith" stays intact).
    def _fix_timestamps(match: re.Match[str]) -> str:
        return match.group(0).replace(".", ",")

    raw = re.sub(r"\d{1,2}:\d{2}:\d{2}\.\d{3}|\d{2}:\d{2}\.\d{3}", _fix_timestamps, raw)
    # Vaqtinchalik fayl YO'Q. Ilgari bu yerda `TMP_DIR/<stem>_from_vtt.srt`
    # yozilar, hech qachon o'chirilmasdi va nom faqat `stem` dan olingani
    # uchun bir xil nomli ikki video bir-birining faylini bosib ketardi.
    return parse_srt_text(raw)


def write_srt(path: Path, segments: Iterable[Segment]) -> None:
    with path.open("w", encoding="utf-8-sig") as f:
        for i, seg in enumerate(segments, 1):
            f.write(f"{i}\n")
            f.write(f"{seconds_to_srt_time(seg.start)} --> {seconds_to_srt_time(seg.end)}\n")
            # Ikki qator — SRT me'yori (pleyerlar shunga mo'ljallangan).
            # `wrap_text` uchtagacha chiqarardi: uzun tarjima qatori
            # ekranning yarmini egallab qolardi. Matn yo'qolmaydi —
            # sig'magani ikkinchi qatorga qo'shiladi.
            f.write("\n".join(wrap_lines(seg.text, 48, max_lines=2)) + "\n\n")


def probe_resolution(video: Path) -> tuple[int, int]:
    proc = run(
        [
            FFPROBE, "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=width,height",
            "-of", "csv=p=0:s=x",
            str(video),
        ]
    )
    if proc.returncode == 0 and "x" in proc.stdout:
        try:
            w, h = proc.stdout.strip().split("x")[:2]
            return int(w), int(h)
        except Exception:
            pass
    return 1280, 720


def probe_audio_codec(video: Path) -> str:
    """Birinchi audio yo'lakchaning kodeki ("aac", "opus", ...) yoki bo'sh satr."""
    proc = run(
        [
            FFPROBE, "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=codec_name",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(video),
        ]
    )
    if proc.returncode != 0:
        return ""
    return (proc.stdout or "").strip().splitlines()[0].strip().lower() if proc.stdout.strip() else ""


def probe_audio_stream_count(video: Path) -> int:
    """Videodagi audio treklar soni; ffprobe ishlamasa 0 qaytaradi."""
    proc = run([
        FFPROBE, "-v", "error", "-select_streams", "a",
        "-show_entries", "stream=index",
        "-of", "default=noprint_wrappers=1:nokey=1", str(video),
    ])
    if proc.returncode != 0:
        return 0
    return len([line for line in (proc.stdout or "").splitlines() if line.strip()])


def extract_embedded_subtitle(video: Path, tmp_dir: Path, source_lang: str = "auto") -> Path | None:
    proc = run(
        [
            FFPROBE, "-v", "error",
            "-select_streams", "s",
            "-show_entries", "stream=index,codec_name:stream_tags=language",
            "-of", "json",
            str(video),
        ]
    )
    if proc.returncode != 0:
        return None
    try:
        data = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError:
        return None
    streams = data.get("streams") or []
    if not streams:
        return None

    target = normalize_lang_code(source_lang)
    if target == "auto":
        target = ""

    chosen_sub_idx: int | None = None
    if target:
        untagged_idx: int | None = None
        for idx, s in enumerate(streams):
            raw_lang = str((s.get("tags") or {}).get("language") or "").strip().lower()
            mapped = _SUB_LANG_ALIASES.get(raw_lang, normalize_lang_code(raw_lang) if raw_lang else "")
            if mapped == target:
                chosen_sub_idx = idx
                break
            if (not raw_lang or raw_lang == "und") and untagged_idx is None:
                untagged_idx = idx
        if chosen_sub_idx is None:
            if untagged_idx is None:
                return None
            chosen_sub_idx = untagged_idx
    else:
        chosen_sub_idx = 0

    out = tmp_dir / "embedded.srt"
    proc = run([FFMPEG, "-y", "-i", str(video), "-map", f"0:s:{chosen_sub_idx}", str(out)])
    if proc.returncode == 0 and out.exists() and out.stat().st_size > 0:
        return out
    return None


def probe_duration_seconds(path: Path) -> float:
    proc = run(
        [
            FFPROBE, "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(path),
        ]
    )
    try:
        return float((proc.stdout or "").strip())
    except (TypeError, ValueError):
        return 0.0


def extract_audio(video: Path, audio_path: Path, lossless: bool = False) -> None:
    """Nutqni ajratib oladi (mono, 16 kHz).

    `lossless=False` — Groq'ga yuklash uchun kuchli siqilgan opus (tarmoq/limit).
    `lossless=True` — lokal Whisper uchun siqilmagan WAV: 12 kbit/s opus nutqni
    buzib, modelni yo'q so'zlarni "eshitish"ga majbur qiladi."""
    require_tool("ffmpeg")
    codec = ["-c:a", "pcm_s16le"] if lossless else ["-c:a", "libopus", "-b:a", "12k"]
    proc = run(
        [
            FFMPEG, "-y", "-i", str(video),
            "-vn", "-ac", "1", "-ar", "16000",
            *codec,
            str(audio_path),
        ]
    )
    if proc.returncode != 0:
        raise RuntimeError("Audio ajratishda xato: " + (proc.stderr[-700:] or "noma'lum"))
