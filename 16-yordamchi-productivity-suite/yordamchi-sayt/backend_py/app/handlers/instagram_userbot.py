"""Manage orqali shaxsiy Instagram akkauntida qo‘lda bajariladigan amallar."""

from __future__ import annotations

import hmac
import json
import logging
import os
import re
import shutil
import stat
import subprocess
from importlib.util import find_spec
from pathlib import Path
from tempfile import TemporaryDirectory
from traceback import extract_tb
from urllib.parse import urlsplit

from fastapi import Request
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from .. import db, security
from ..config import settings
from ..errors import ApiError, error, success
from ..instagram_login import authenticate
from ..owner import admin_owner_context, owner_context

logger = logging.getLogger("yordamchi.instagram_userbot")
_USERNAME = re.compile(r"[A-Za-z0-9._]{1,30}")
_SHORTCODE = re.compile(r"[A-Za-z0-9_-]{1,20}")
_POST_PATH = re.compile(r"/(?:p|reels?|tv)/([A-Za-z0-9_-]{1,20})/?")
_STORY_PATH = re.compile(r"/stories/([A-Za-z0-9._]{1,30})/([0-9]{1,20})/?")
_MAX_UPLOAD = 40 * 1024 * 1024
_ACCEPTED_HOSTS = {"instagram.com", "www.instagram.com", "m.instagram.com"}


def _session() -> dict:
    if not settings.INSTAGRAM_USERBOT_SESSION_FILE:
        return {}
    if find_spec("instagrapi") is None:
        raise ApiError("Instagram userbot uchun Python 3.11+ va instagrapi kerak.", 422)
    try:
        with Path(settings.INSTAGRAM_USERBOT_SESSION_FILE).open(encoding="utf-8") as source:
            mode = os.fstat(source.fileno()).st_mode
            if not stat.S_ISREG(mode) or stat.S_IMODE(mode) & 0o077:
                raise ValueError("Session permissions")
            saved = json.load(source)
        if not isinstance(saved, dict):
            raise ValueError("Session format")
        auth = saved.get("authorization_data") or {}
        cookies = saved.get("cookies") or {}
        if not auth.get("sessionid") and not cookies.get("sessionid"):
            raise ValueError("Missing session")
        return saved
    except FileNotFoundError:
        return {}
    except (OSError, ValueError, AttributeError):
        raise ApiError("Instagram sessiya fayli yaroqsiz yoki uni o‘qib bo‘lmadi.", 422) from None


def status(request: Request):
    security.require_admin(request)
    try:
        saved = _session()
        issue = ""
    except ApiError as exc:
        saved, issue = {}, exc.message
    response = success({
        "configured": bool(saved),
        "login_available": bool(settings.INSTAGRAM_USERBOT_SESSION_FILE and find_spec("instagrapi")),
        "username": saved.get("manage_username", ""),
        "issue": issue,
        "max_upload_bytes": _MAX_UPLOAD,
    })
    response.headers["Cache-Control"] = "no-store"
    return response


def _connect(username: str, password: str, code: str):
    from fcntl import LOCK_EX, LOCK_NB, flock

    from instagrapi.exceptions import (
        BadCredentials, BadPassword, ChallengeError, ClientNeedsUpgradeError, ClientThrottledError,
        FeedbackRequired, PleaseWaitFewMinutes, TwoFactorRequired,
    )

    path = Path(settings.INSTAGRAM_USERBOT_SESSION_FILE)
    try:
        with path.with_suffix(".login.lock").open("a") as lock:
            try:
                flock(lock, LOCK_EX | LOCK_NB)
            except BlockingIOError:
                return error("Instagram’ga kirish allaqachon davom etmoqda.", 409)
            try:
                saved = _session()
            except ApiError:
                saved = {}
            logger.info("Instagram login started")
            account = authenticate(path, username, password, code, saved)
    except TwoFactorRequired:
        logger.info("Instagram login requires two-factor verification")
        return success({"verification_required": True})
    except (BadPassword, BadCredentials) as exc:
        logger.info("Instagram login rejected: %s", type(exc).__name__)
        return error("Instagram foydalanuvchi nomi yoki parolini tekshiring.", 422)
    except ClientNeedsUpgradeError:
        logger.warning("Instagram login rejected: ClientNeedsUpgradeError")
        return error("Instagram userbot mijozining joriy versiyasida kirishni rad etdi.", 502)
    except ChallengeError as exc:
        logger.info("Instagram login requires account confirmation: %s", type(exc).__name__)
        return error("Instagram ilovasida kirishni tasdiqlang va bu yerda qayta urinib ko‘ring.", 422)
    except (ClientThrottledError, FeedbackRequired, PleaseWaitFewMinutes) as exc:
        logger.warning("Instagram login limited: %s", type(exc).__name__)
        return error("Instagram kirishni vaqtincha chekladi. Keyinroq qayta urinib ko‘ring.", 429)
    except Exception as exc:
        origin = extract_tb(exc.__traceback__, limit=-1)[0]
        logger.warning("Instagram login failed: %s at %s:%s (%s)", type(exc).__name__,
                       Path(origin.filename).name, origin.lineno, origin.name)
        return error("Instagram sessiyasini ochib bo‘lmadi. Instagram ilovasidagi kirish holatini tekshiring.", 502)
    logger.info("Instagram login completed; session saved")
    return success({"connected": True, "username": account})


async def connect(request: Request):
    if not settings.INSTAGRAM_USERBOT_SESSION_FILE or find_spec("instagrapi") is None:
        return error("Instagram akkauntini ulash serverda sozlanmagan.", 422)
    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "multipart/form-data":
        return error("Instagram kirish formasini yuboring.", 415)
    async with request.form(max_files=0, max_fields=3, max_part_size=1024) as form:
        username, password, code = (form.get(key, "") for key in ("username", "password", "code"))
    username = username.strip().removeprefix("@")
    code = code.strip()
    if not _USERNAME.fullmatch(username) or not 0 < len(password) <= 256:
        return error("Instagram foydalanuvchi nomi va parolini kiriting.", 422)
    if code and not re.fullmatch(r"[0-9]{6,8}", code):
        return error("Tasdiqlash kodini 6–8 ta raqam bilan kiriting.", 422)
    return await run_in_threadpool(_connect, username, password, code)


def _link_parts(value: str, pattern: re.Pattern) -> tuple[str, ...]:
    try:
        url = urlsplit(value)
        match = pattern.fullmatch(url.path)
        if url.scheme == "https" and url.netloc.lower() in _ACCEPTED_HOSTS and match:
            return match.groups()
    except ValueError:
        pass
    raise ApiError("To‘liq Instagram havolasini kiriting.", 422)


def _client(saved: dict):
    from instagrapi import Client

    client_logger = logging.getLogger("yordamchi.instagram_client")
    client_logger.disabled = True
    client = Client(settings=saved, with_challenge_flow=False, logger=client_logger)
    client.set_retry_config(request_timeout=10, public_request_retries_count=0, session_retry_total=0)
    client.set_tls_verify(True)
    if not client.user_id or not client.sessionid:
        raise ApiError("Instagram sessiyasi yaroqsiz. Serverda qayta ulang.", 422)
    return client


def _story(client, username: str, pk: str) -> dict:
    user_id = client.user_info_by_username_v1(username).pk
    story_id = f"{pk}_{user_id}"
    item = client.story_info_v1(story_id)
    video = bool(item.video_url)
    url = str(item.video_url or item.thumbnail_url or "")
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    if parsed.scheme != "https" or not host.endswith((".cdninstagram.com", ".fbcdn.net")):
        raise ApiError("Story uchun media havolasi topilmadi.", 422)
    if not client.story_seen([story_id]):
        raise ApiError("Instagram story ko‘rilganini tasdiqlamadi.", 422)
    return {"story_url": url, "video": video}


def _publish(client, upload: UploadFile, caption: str) -> dict:
    from imageio_ffmpeg import get_ffmpeg_exe
    from PIL import Image

    suffix = Path(upload.filename or "").suffix.lower()
    if suffix not in {".jpg", ".jpeg", ".mp4"}:
        raise ApiError("JPG yoki MP4 fayl tanlang.", 422)
    if not upload.size or upload.size > _MAX_UPLOAD:
        raise ApiError("Fayl bo‘sh yoki 40 MB dan katta.", 422)
    with TemporaryDirectory(prefix="yordamchi-instagram-") as folder:
        path = Path(folder) / ("post.mp4" if suffix == ".mp4" else "post.jpg")
        with path.open("wb") as output:
            shutil.copyfileobj(upload.file, output)
        if path.suffix == ".jpg":
            try:
                with Image.open(path, formats=["JPEG"]) as image:
                    image.verify()
            except (OSError, SyntaxError, Image.DecompressionBombError):
                raise ApiError("JPG faylni o‘qib bo‘lmadi.", 422) from None
            media = client.photo_upload(path, caption)
        else:
            thumbnail = Path(folder) / "cover.jpg"
            try:
                subprocess.run(
                    [get_ffmpeg_exe(), "-nostdin", "-v", "error", "-protocol_whitelist", "file",
                     "-f", "mov", "-i", str(path),
                     "-map", "0:v:0", "-frames:v", "1", "-vf", "scale='min(1080,iw)':-2", str(thumbnail)],
                    check=True, capture_output=True, timeout=15,
                )
            except (OSError, subprocess.SubprocessError):
                raise ApiError("MP4 videoni o‘qib bo‘lmadi.", 422) from None
            if not thumbnail.is_file():
                raise ApiError("MP4 faylda video tasviri topilmadi.", 422)
            media = client.video_upload(path, caption, thumbnail=thumbnail)
    code = str(media.code or "")
    return {"post_url": f"https://www.instagram.com/p/{code}/" if _SHORTCODE.fullmatch(code) else ""}


def _perform(saved: dict, action: str, target: str, message: str, upload: UploadFile | None):
    from instagrapi.exceptions import (
        ChallengeError, ClientNotFoundError, ClientThrottledError, FeedbackRequired,
        LoginRequired, NotFoundError, PleaseWaitFewMinutes,
    )

    try:
        client = _client(saved)
        if action == "like":
            (code,) = _link_parts(target, _POST_PATH)
            if not client.media_like(client.media_pk_from_code(code)):
                raise ApiError("Instagram layk qo‘yilganini tasdiqlamadi.", 422)
            return success()
        if action == "story":
            return success(_story(client, *_link_parts(target, _STORY_PATH)))
        if action == "publish":
            return success(_publish(client, upload, message))

        username = target.removeprefix("@")
        if not _USERNAME.fullmatch(username):
            raise ApiError("Instagram foydalanuvchi nomini kiriting.", 422)
        user_id = client.user_info_by_username_v1(username).pk
        if action == "dm":
            if not client.direct_send(message, user_ids=[user_id]).id:
                raise ApiError("Instagram xabar yuborilganini tasdiqlamadi.", 422)
            return success()
        if not client.user_follow(user_id):
            relationship = client.user_friendship_v1(user_id)
            if not (relationship.following or relationship.outgoing_request):
                raise ApiError("Instagram kuzatuvni tasdiqlamadi.", 422)
        return success()
    except (ChallengeError, LoginRequired):
        raise ApiError("Instagram qayta tasdiqlashni so‘radi. Akkauntni tekshiring va sessiyani yangilang.", 422) from None
    except (ClientThrottledError, FeedbackRequired, PleaseWaitFewMinutes):
        raise ApiError("Instagram amalni vaqtincha chekladi. Keyinroq urinib ko‘ring.", 429) from None
    except (ClientNotFoundError, NotFoundError):
        raise ApiError("Instagram’da akkaunt yoki kontent topilmadi.", 404) from None
    except ApiError:
        raise
    except Exception as exc:
        # Noaniq natijani idempotency saqlaydi. Kutubxona xatosida maxfiy ma’lumot bo‘lishi mumkin.
        logger.warning("Instagram userbot %s: %s", action, type(exc).__name__)
        return error("Amal holati noaniq. Takrorlashdan oldin Instagram’da tekshiring.", 502)


async def execute(request: Request):
    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "multipart/form-data":
        raise ApiError("Instagram amali uchun forma yuboring.", 415)
    size = request.headers.get("content-length", "")
    if size.isdecimal() and (len(size) > 10 or int(size) > _MAX_UPLOAD + 32 * 1024):
        raise ApiError("Fayl 40 MB dan katta.", 413)
    saved = await run_in_threadpool(_session)
    if not saved:
        raise ApiError("Shaxsiy Instagram akkaunti serverda ulanmagan.", 422)
    async with request.form(max_files=1, max_fields=4, max_part_size=10 * 1024) as form:
        action, target, message = (form.get(key, "") for key in ("operation", "target", "message"))
        upload = form.get("file")
        if not all(isinstance(value, str) for value in (action, target, message)):
            raise ApiError("So‘rov maydonlari noto‘g‘ri.", 422)
        expected_username = form.get("expected_username")
        if expected_username is not None:
            if not isinstance(expected_username, str) or (
                expected_username and not _USERNAME.fullmatch(expected_username)
            ):
                raise ApiError("Tasdiqlangan Instagram akkaunti noto‘g‘ri.", 422)
            # Eski sahifa boshqa akkaunt uchun tasdiqlangan amalni yubormasin.
            if expected_username.lower() != str(saved.get("manage_username") or "").lower():
                raise ApiError("Instagram akkaunti o‘zgardi. Sahifani yangilang va amalni qayta tasdiqlang.", 409)
        if action not in {"like", "follow", "dm", "story", "publish"}:
            raise ApiError("Instagram amalini tanlang.", 422)
        target, message = target.strip(), message.strip()
        if len(target) > 512 or len(message) > (2200 if action == "publish" else 1000):
            raise ApiError("Havola yoki matn juda uzun.", 422)
        if action == "dm" and not message:
            raise ApiError("DM matnini kiriting.", 422)
        if action == "publish" and not isinstance(upload, UploadFile):
            raise ApiError("Post uchun fayl tanlang.", 422)
        return await run_in_threadpool(_perform, saved, action, target, message, upload)


LOCAL_SNAPSHOT_KEY = "instagram_local_snapshot_v1"


def is_local_push_token_auth(request: Request) -> bool:
    expected = (os.getenv("INSTAGRAM_LOCAL_PUSH_TOKEN") or "").strip()
    if len(expected) < 24:
        return False
    provided = (request.headers.get("X-Instagram-Local-Token") or "").strip()
    if not provided:
        auth = (request.headers.get("Authorization") or "").strip()
        if auth.lower().startswith("bearer "):
            provided = auth[7:].strip()
    return bool(provided) and hmac.compare_digest(provided, expected)


def _read_local_snapshot(ctx: dict) -> dict | None:
    try:
        raw = db.fetch_value(
            "SELECT storage_value FROM app_storage WHERE owner_type = :ot AND owner_key = :ok AND storage_key = :sk",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sk": LOCAL_SNAPSHOT_KEY},
        )
        if not raw:
            return None
        data = json.loads(raw)
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def local_snapshot(request: Request):
    security.require_admin(request)
    ctx = owner_context(request)
    saved = _read_local_snapshot(ctx)
    if saved and isinstance(saved.get("snapshot"), dict):
        res = success({"status": "ok", "snapshot": saved["snapshot"]})
    else:
        res = success({"status": "waiting", "snapshot": None})
    res.headers["Cache-Control"] = "no-store"
    return res


_DATA_IMG = re.compile(r"^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{16,45000}$")


def _safe_cdn_url(value: object) -> str:
    url = str(value or "").strip()
    if not url:
        return ""
    if _DATA_IMG.fullmatch(url):
        return url
    try:
        u = urlsplit(url)
        if u.scheme == "https" and (u.hostname or "").endswith((".cdninstagram.com", ".fbcdn.net")):
            return url
    except ValueError:
        pass
    return ""


def _clean_stories(stories: object) -> list[dict]:
    if not isinstance(stories, list):
        return []
    clean_stories = []
    for item in stories[:120]:
        if not isinstance(item, dict):
            continue
        uname = str(item.get("username") or "").strip().removeprefix("@")
        if not _USERNAME.fullmatch(uname):
            continue
        clean_stories.append({
            "username": uname,
            "full_name": str(item.get("full_name") or "")[:120],
            "avatar": _safe_cdn_url(item.get("avatar")),
            "count": max(0, int(item.get("count") or 0)),
            "seen": bool(item.get("seen")),
            "latest": int(item.get("latest") or 0),
            "url": f"https://www.instagram.com/stories/{uname}/",
        })
    return clean_stories


def _clean_people(people: object) -> list[dict]:
    if not isinstance(people, list):
        return []
    out = []
    for p in people[:80]:
        if not isinstance(p, dict):
            continue
        uname = str(p.get("username") or "").strip().removeprefix("@")
        if not _USERNAME.fullmatch(uname):
            continue
        out.append({
            "username": uname,
            "name": str(p.get("name") or uname)[:120],
            "avatar": _safe_cdn_url(p.get("avatar")),
        })
    return out


def _clean_follower_days(days: object) -> list[dict]:
    if not isinstance(days, list):
        return []
    out = []
    for row in days[:31]:
        if not isinstance(row, dict):
            continue
        date_str = str(row.get("date") or "")[:10]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_str):
            continue
        out.append({
            "date": date_str,
            "gained_count": max(0, int(row.get("gained_count") or 0)),
            "unfollowed_count": max(0, int(row.get("unfollowed_count") or 0)),
            "followers": _clean_people(row.get("followers")),
            "unfollowed": _clean_people(row.get("unfollowed")),
        })
    return out


def _clean_posts(posts: object) -> list[dict]:
    if not isinstance(posts, list):
        return []
    out = []
    for p in posts[:40]:
        if not isinstance(p, dict):
            continue
        code = str(p.get("code") or "").strip()
        if code and not _SHORTCODE.fullmatch(code):
            code = ""
        permalink = f"https://www.instagram.com/p/{code}/" if code else ""
        out.append({
            "id": str(p.get("id") or code)[:40],
            "code": code,
            "caption": str(p.get("caption") or "")[:500],
            "media_type": str(p.get("media_type") or "IMAGE")[:24],
            "media_product_type": str(p.get("media_product_type") or "FEED")[:24],
            "like_count": max(0, int(p.get("like_count") or 0)),
            "comments_count": max(0, int(p.get("comments_count") or 0)),
            "timestamp": str(p.get("timestamp") or "")[:40],
            "thumbnail_url": _safe_cdn_url(p.get("thumbnail_url")),
            "permalink": permalink,
        })
    return out


def local_push(request: Request, body: dict):
    token_auth = is_local_push_token_auth(request)
    if token_auth:
        ctx = admin_owner_context()
    else:
        security.require_admin(request)
        ctx = owner_context(request)
    snap = body.get("snapshot") if isinstance(body, dict) else None
    if not isinstance(snap, dict) or not isinstance(snap.get("at"), int) or snap["at"] <= 0:
        raise ApiError("Instagram snapshot formati noto‘g‘ri.", 422)

    raw_accounts = snap.get("accounts")
    clean_accounts = []
    if isinstance(raw_accounts, list):
        if len(raw_accounts) > 10:
            raise ApiError("Instagram akkauntlar soni juda ko‘p.", 422)
        for acc in raw_accounts:
            if not isinstance(acc, dict):
                continue
            handle = str(acc.get("handle") or acc.get("username") or "").strip().removeprefix("@")[:60]
            clean_accounts.append({
                "handle": handle,
                "user_id": str(acc.get("user_id") or "")[:40],
                "username": str(acc.get("username") or handle)[:60],
                "name": str(acc.get("name") or handle)[:120],
                "avatar": _safe_cdn_url(acc.get("avatar")),
                "followers_count": max(0, int(acc.get("followers_count") or 0)),
                "following_count": max(0, int(acc.get("following_count") or 0)),
                "posts_count": max(0, int(acc.get("posts_count") or 0)),
                "posts": _clean_posts(acc.get("posts")),
                "follower_days": _clean_follower_days(acc.get("follower_days")),
                "stories": _clean_stories(acc.get("stories") or []),
            })

    clean_stories = _clean_stories(snap.get("stories") or []) if "stories" in snap else (
        clean_accounts[0]["stories"] if clean_accounts else []
    )
    clean_snap = {
        "at": snap["at"],
        "user_id": str(snap.get("user_id") or (clean_accounts[0]["user_id"] if clean_accounts else ""))[:40],
        "username": str(snap.get("username") or (clean_accounts[0]["username"] if clean_accounts else ""))[:60],
        "name": str(snap.get("name") or (clean_accounts[0]["name"] if clean_accounts else ""))[:120],
        "stories": clean_stories,
        "accounts": clean_accounts,
    }
    payload = json.dumps({"status": "ok", "snapshot": clean_snap}, ensure_ascii=False)
    db.execute(
        "INSERT INTO app_storage (owner_type, owner_key, storage_key, storage_value) "
        "VALUES (:ot, :ok, :sk, :sv) "
        "ON CONFLICT (owner_type, owner_key, storage_key) "
        "DO UPDATE SET storage_value = EXCLUDED.storage_value, updated_at = NOW()",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sk": LOCAL_SNAPSHOT_KEY, "sv": payload},
    )
    res = success({"saved": True, "stories": len(clean_stories), "accounts": len(clean_accounts)})
    res.headers["Cache-Control"] = "no-store"
    return res
