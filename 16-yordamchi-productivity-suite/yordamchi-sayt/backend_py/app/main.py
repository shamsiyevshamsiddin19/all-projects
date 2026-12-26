"""Yordamchi FastAPI backend — barcha action'lar `/api?action=...` orqali dispatch qilinadi."""

from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager, suppress
from logging.handlers import RotatingFileHandler

from fastapi import FastAPI, Request
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool
from starlette.middleware.sessions import SessionMiddleware

from .config import settings
from .errors import ApiError, json_response, register_exception_handlers
from .handlers import activity, app_sync, auth, boost, dictionary, finance, goals, instagram, kun_reminders, language_topics, media, misc, quiz, reja, server_status, sport, storage, translate, tts, tuit_lms, userbot, video_transcripts
from .handlers import day_summary, telegram_cleaner, telegram_schedule, instagram_analytics, instagram_content, instagram_publish, instagram_userbot, my_books, tv
from . import app_tokens, db, idempotency, security
from .owner import owner_context

# --- Log sozlash (aylanuvchi fayl — cheksiz o'smaydi) ---
settings.LOG_DIR.mkdir(parents=True, exist_ok=True)
logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="[%(asctime)s] [%(levelname)s] %(message)s",
    handlers=[
        logging.StreamHandler(),
        RotatingFileHandler(
            settings.LOG_DIR / "app.log",
            maxBytes=5 * 1024 * 1024,  # 5 MB
            backupCount=3,
            encoding="utf-8",
        ),
    ],
)
logger = logging.getLogger("yordamchi")

# --- Xavfsizlik audit jurnali (STRIDE R) -----------------------------------
# Ilgari 403/401/429 hech qayerda yozilmasdi — buzilish bo'lsa iz qolmasdi.
# Alohida faylga yoziladi, chunki `app.log` ilova xatolari bilan to'ladi va
# xavfsizlik hodisasi ular orasida ko'rinmay ketadi. `propagate` o'chirilmaydi:
# hodisa `app.log` va `journalctl` ga ham tushsin.
_security_logger = logging.getLogger("yordamchi.security")
_security_logger.addHandler(
    RotatingFileHandler(
        settings.LOG_DIR / "security.log",
        maxBytes=2 * 1024 * 1024,  # 2 MB
        backupCount=5,             # ~10 MB tarix — buzilishni orqaga qarab o'qish uchun
        encoding="utf-8",
    )
)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Baza tayyor bo'lgachgina API so'rovlarni qabul qiladi."""
    await run_in_threadpool(db.init_schema)
    tasks = []
    if instagram._configured():
        await run_in_threadpool(instagram_analytics.init_schema)
        tasks.append(asyncio.create_task(instagram_analytics.collect_forever()))
    if settings.TG_CLEANER_TOKEN:
        tasks.append(asyncio.create_task(telegram_schedule.run_scheduler()))
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        for task in tasks:
            with suppress(asyncio.CancelledError):
                await task


app = FastAPI(
    title="Yordamchi API",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)

# Sessiya (imzolangan cookie — server tomonda saqlash shart emas).
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.SESSION_SECRET,
    session_cookie=settings.SESSION_COOKIE,
    https_only=settings.SESSION_HTTPS_ONLY,
    same_site="lax",
    max_age=settings.SESSION_MAX_AGE,
)

if settings.CORS_ORIGINS:
    from fastapi.middleware.cors import CORSMiddleware

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

register_exception_handlers(app)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


# Kirmasdan turib ham chaqirilishi mumkin bo'lgan yagona action'lar.
# `app_manifest` — ilovalar login oynasidan oldin ham OTA yangilanishni tekshirishi
# uchun ochiq (faqat ommaviy versiya va SHA-256 hash qaytaradi).
PUBLIC_ACTIONS = {"log_client", "app_manifest"}


async def _read_json_body(request: Request) -> dict:
    try:
        raw = await request.body()
    except Exception:
        return {}
    if not raw or not raw.strip():
        return {}
    try:
        decoded = json.loads(raw)
        return decoded if isinstance(decoded, dict) else {}
    except (ValueError, TypeError):
        return {}


def _dispatch_query_action(request: Request, action: str, body: dict, q):
    db_name = (q.get("db") or "").strip()

    table = {
        "storage_bootstrap": lambda: storage.bootstrap(request, body),
        "storage_sync": lambda: storage.sync(request, body),
        "storage_clear": lambda: storage.clear(request, body),
        "kun_reminders_due": lambda: kun_reminders.due(request, body),
        "sport_get_all": lambda: sport.get_all(request, body),
        "sport_check_updates": lambda: sport.check_updates(request, body, q.get("last_sync", "")),
        "sport_delete_exercise": lambda: sport.delete_exercise(request, body),
        "get_structure": lambda: quiz.get_structure(request, body),
        "create_fan": lambda: quiz.create_fan(request, body),
        "move_fan": lambda: quiz.move_fan(request, body),
        "create_db": lambda: quiz.create_db(request, body),
        "rename_fan": lambda: quiz.rename_fan(request, body),
        "delete_fan": lambda: quiz.delete_fan(request, body),
        "rename_db": lambda: quiz.rename_db(request, body),
        "delete_db": lambda: quiz.delete_db(request, body),
        "upload_base": lambda: quiz.upload_base(request, body, db_name),
        "get_data": lambda: quiz.get_data(request, body, db_name),
        "mark_solved": lambda: quiz.mark_solved(request, body, db_name),
        "set_flag": lambda: quiz.set_flag(request, body, db_name),
        "reset_history": lambda: quiz.reset_history(request, body, db_name),
        "add_question": lambda: quiz.add_question(request, body, db_name),
        "edit_question": lambda: quiz.edit_question(request, body, db_name),
        "delete_question": lambda: quiz.delete_question(request, body, db_name),
        "mark_wrong": lambda: quiz.mark_wrong(request, body, db_name),
        "clear_wrong": lambda: quiz.clear_wrong(request, body, db_name),
        "save_wrong_snapshot": lambda: quiz.save_wrong_snapshot(request, body, db_name),
        "list_wrong_snapshots": lambda: quiz.list_wrong_snapshots(request, body, db_name),
        "get_wrong_snapshot": lambda: quiz.get_wrong_snapshot(
            request, body, int(q.get("id") or 0) if str(q.get("id") or "").isdigit() else 0
        ),
        "delete_wrong_snapshot": lambda: quiz.delete_wrong_snapshot(request, body),
        "save_quiz_result": lambda: quiz.save_quiz_result(request, body),
        "get_quiz_results": lambda: quiz.get_quiz_results(request, body, db_name),
        "add_goal_folder": lambda: goals.add_goal_folder(request, body),
        "edit_goal_folder": lambda: goals.edit_goal_folder(request, body),
        "delete_goal_folder": lambda: goals.delete_goal_folder(request, body),
        "add_goal_section": lambda: goals.add_goal_section(request, body),
        "edit_goal_section": lambda: goals.edit_goal_section(request, body),
        "delete_goal_section": lambda: goals.delete_goal_section(request, body),
        "add_goal": lambda: goals.add_goal(request, body),
        "toggle_goal": lambda: goals.toggle_goal(request, body),
        "edit_goal": lambda: goals.edit_goal(request, body),
        "delete_goal": lambda: goals.delete_goal(request, body),
        "get_dict_data": lambda: dictionary.get_dict_data(request, body, q.get("lang", "")),
        "save_dict_cat": lambda: dictionary.save_dict_cat(request, body),
        "rename_dict_cat": lambda: dictionary.rename_dict_cat(request, body),
        "delete_dict_cat": lambda: dictionary.delete_dict_cat(request, body),
        "get_mistakes": lambda: dictionary.get_mistakes(request, body, q.get("lang", ""), q.get("category", "")),
        "add_mistake": lambda: dictionary.add_mistake(request, body),
        "remove_mistake": lambda: dictionary.remove_mistake(request, body),
        "save_mistake_snapshot": lambda: dictionary.save_mistake_snapshot(request, body),
        "list_mistake_snapshots": lambda: dictionary.list_mistake_snapshots(request, body, q.get("lang", "")),
        "get_mistake_snapshot": lambda: dictionary.get_mistake_snapshot(
            request, body, int(q.get("id") or 0) if str(q.get("id") or "").isdigit() else 0
        ),
        "delete_mistake_snapshot": lambda: dictionary.delete_mistake_snapshot(request, body),
        "get_eng_settings": lambda: dictionary.get_eng_settings(request, body),
        "save_eng_settings": lambda: dictionary.save_eng_settings(request, body),
        "get_rus_settings": lambda: dictionary.get_rus_settings(request, body),
        "save_rus_settings": lambda: dictionary.save_rus_settings(request, body),
        "save_state": lambda: dictionary.save_state(request, body),
        "get_topics": lambda: language_topics.get_topics(request, body, q.get("lang", "")),
        "get_topic": lambda: language_topics.get_topic(
            request, body, int(q.get("id") or 0) if str(q.get("id") or "").isdigit() else 0
        ),
        "add_topic": lambda: language_topics.add_topic(request, body),
        "rename_topic": lambda: language_topics.rename_topic(request, body),
        "upload_topic_content": lambda: language_topics.upload_topic_content(request, body),
        "delete_topic_folder": lambda: language_topics.delete_folder(request, body),
        "delete_topic": lambda: language_topics.delete_topic(request, body),
        "delete_lang_topics": lambda: language_topics.delete_lang_topics(request, body),
        "save_app_icon": lambda: misc.save_app_icon(request, body),
        "log_client": lambda: misc.log_client(request, body),
        "health": lambda: misc.health(request, body),
        "log_activity": lambda: activity.log_activity(request, body),
        "unlog_activity": lambda: activity.unlog_activity(request, body),
        "get_activity_log": lambda: activity.get_activity_log(
            request, body, q.get("from", ""), q.get("to", ""), q.get("section", "")
        ),
        # Egasining 12 belgilik kirish kodi — boshqaruv Sozlamalardan chaqiriladi.
        "kirish_kodi_holati": lambda: auth.handle_auth_action(
            request, {"amal": "kirish_kodi_holati"}),
        "kirish_kodi_ornatish": lambda: auth.handle_auth_action(
            request, {"amal": "kirish_kodi_ornatish", "kod": body.get("kod")}),

        # Mobil va kompyuter ilovalarining OTA yangilanish va sinxronizatsiya API'lari
        "app_manifest": lambda: app_sync.app_manifest(request, body),
        "sync_meta": lambda: app_sync.sync_meta(request, body),
        "app_tokens_list": lambda: app_sync.app_tokens_list(request, body),
        "app_token_revoke": lambda: app_sync.app_token_revoke(request, body),

        # Media kutubxonasi: rasmlar / qo'shiqlar / videolar
        "media_list": lambda: media.list_all(request, body),
        "media_add_folder": lambda: media.add_folder(request, body),
        "media_rename_folder": lambda: media.rename_folder(request, body),
        "media_delete_folder": lambda: media.delete_folder(request, body),
        "media_rename_file": lambda: media.rename_file(request, body),
        "media_move_file": lambda: media.move_file(request, body),
        "media_delete_file": lambda: media.delete_file(request, body),
    }

    handler = table.get(action)
    if handler is None:
        raise ApiError(f"Noma'lum action: {action}", 400)
    return handler()


def _idem_owner(request: Request) -> str:
    try:
        return str(owner_context(request).get("owner_key") or "")
    except Exception:  # noqa: BLE001
        return ""


async def _with_idempotency_async(request: Request, action: str, make_coro):
    """Async amalni takrorlanmaydigan qilib o'raydi (fayl yuklash uchun)."""
    key = idempotency.key_from(request)
    if key == "":
        return await make_coro()
    replay = idempotency.begin(key, _idem_owner(request), action)
    if replay is not None:
        return replay
    try:
        response = await make_coro()
    except Exception:
        # Xato saqlanmasin — qayta urinish haqiqatan qayta urinsin.
        idempotency.release(key)
        raise
    idempotency.finish(key, response)
    return response


async def _instagram_meta_action(request: Request, action: str):
    q = request.query_params
    ticket = q.get("ticket", "")
    if action == "asset" and request.method in {"GET", "HEAD"}:
        return await run_in_threadpool(instagram_publish.asset, ticket)

    security.require_admin(request)
    ref = q.get("ref", "")
    after = q.get("after", "")
    days = q.get("days", "7")
    if request.method == "GET":
        queries = {
            "profile": lambda: instagram_content.profile(days),
            "activity": lambda: instagram_content.activity(q.get("kind", ""), days),
            "library": lambda: instagram_content.library(q.get("collection", "media"), after),
            "detail": lambda: instagram_content.media_detail(ref),
            "insights": lambda: instagram_content.media_insights(ticket),
            "children": lambda: instagram_content.media_children(ticket),
            "comments": lambda: instagram_content.comments(ticket, after),
            "replies": lambda: instagram_content.comments(ticket, after, replies=True),
            "post_overview": lambda: instagram_analytics.overview(ref, refresh=q.get("refresh") == "1"),
            "post_history": lambda: instagram_analytics.history(ref),
            "post_compare": lambda: instagram_analytics.compare(ref),
            "post_xlsx": lambda: instagram_analytics.export_xlsx(ref),
            "publish_jobs": lambda: run_in_threadpool(instagram_publish.jobs),
        }
        handler = queries.get(action)
        if handler:
            return await handler()
    elif request.method == "POST":
        if action in {"post_ai", "comment_ai"}:
            body = await _read_json_body(request)
            if action == "post_ai":
                return await instagram_analytics.ai_analysis(body.get("ref", ""))
            return await instagram_analytics.comment_ai(body.get("ticket", ""), body.get("mode", ""))
        mutations = {
            "comment_action": instagram_content.moderate,
            "publish_start": instagram_publish.start,
            "publish_finish": instagram_publish.advance,
        }
        handler = mutations.get(action)
        if handler:
            return await _with_idempotency_async(request, "instagram_meta_" + action, lambda: handler(request))
    raise ApiError("Instagram amali yoki so‘rov usuli noto‘g‘ri.", 400)


def _with_idempotency(request: Request, action: str, run):
    """Sinxron JSON amali uchun o'sha mantiq."""
    key = idempotency.key_from(request)
    if key == "":
        return run()
    replay = idempotency.begin(key, _idem_owner(request), action)
    if replay is not None:
        return replay
    try:
        response = run()
    except Exception:
        idempotency.release(key)
        raise
    idempotency.finish(key, response)
    return response


@app.api_route("/api", methods=["GET", "HEAD", "POST"])
async def api_entry(request: Request):
    q = request.query_params
    action = (q.get("action") or "").strip()
    if request.method == "HEAD" and not (
        action == "instagram_meta_asset" or (action == "media_download" and q.get("summary_id"))
    ):
        raise ApiError("So‘rov usuli noto‘g‘ri.", 405)

    if action == "telegram_cleaner_webhook":
        return await telegram_cleaner.webhook(request)

    # So'rov toshqinidan himoya (kichik serverni yiqilishdan saqlaydi).
    security.check_request_rate(request)

    if action == "my_books_sync":
        if request.method != "POST":
            raise ApiError("So‘rov usuli noto‘g‘ri.", 405)
        payload = await my_books.sync_payload(request)
        return await run_in_threadpool(my_books.sync_book, payload)

    # Mobil/Desktop Bearer tokeni bo'lsa sessiya kontekstini ochamiz.
    app_tokens.authenticate_bearer(request)

    # Auth gate: yozuv ham, o'qish ham himoyalangan (faqat PUBLIC_ACTIONS ochiq).
    if action == "finance_import_humo" and (request.headers.get("X-Userbot-Auth") or "").strip():
        pass
    elif action == "kun_reminders_due" and kun_reminders.is_cron_auth(request):
        pass
    elif action == "tuit_lms_push" and tuit_lms.is_push_token_auth(request):
        pass
    elif action == "instagram_local_push" and instagram_userbot.is_local_push_token_auth(request):
        pass
    elif action == "instagram_meta_asset" and request.method in {"GET", "HEAD"}:
        pass
    elif action and action not in PUBLIC_ACTIONS:
        security.require_write_access(request)

    if action.startswith("instagram_meta_"):
        return await _instagram_meta_action(request, action.removeprefix("instagram_meta_"))

    if action == "tv_session" and request.method == "GET":
        return tv.session(request)

    if action == "my_books_list" and request.method == "GET":
        return await run_in_threadpool(my_books.list_books, request)

    if action == "telegram_schedule_list" and request.method == "GET":
        security.require_admin(request)
        return await run_in_threadpool(telegram_schedule.list_posts)
    if action in {"telegram_schedule_create", "telegram_schedule_cancel"} and request.method == "POST":
        security.require_admin(request)
        if not idempotency.key_from(request):
            raise ApiError("So‘rov kaliti kerak.", 422)
        return await telegram_schedule.write(request, action)

    if action == "telegram_cleaner_list" and request.method == "GET":
        security.require_admin(request)
        return await run_in_threadpool(telegram_cleaner.list_chats)
    if action in {"telegram_cleaner_toggle", "telegram_cleaner_connect"} and request.method == "POST":
        security.require_admin(request)
        if not idempotency.key_from(request):
            raise ApiError("So‘rov kaliti kerak.", 422)
        async with request.form(max_files=0, max_fields=2, max_part_size=4096) as form:
            return await run_in_threadpool(telegram_cleaner.configure_chat, action, form)

    # --- Boostday bot (alohida xizmatga proxy, async) ---
    if action.startswith("boost_"):
        boost_action = action[len("boost_"):]
        # Boost rejalari shaxsiy — o'qish uchun ham tizimga kirish shart.
        security.require_write_access(request)
        return await boost.proxy(request, await _read_json_body(request), boost_action)

    # --- Multipart / maxsus (JSON body o'qilmaydi) ---
    if action == "server_status":
        return await run_in_threadpool(server_status.status, request)
    if action == "finance_list":
        return finance.list_transactions(request, q)
    if action == "finance_export_xlsx":
        return finance.export_xlsx(request, q)
    if action == "finance_add":
        body = await _read_json_body(request)
        return _with_idempotency(request, action, lambda: finance.add_transaction(request, body))
    if action == "finance_update":
        body = await _read_json_body(request)
        return _with_idempotency(request, action, lambda: finance.update_transaction(request, body))
    if action == "finance_delete":
        body = await _read_json_body(request)
        return _with_idempotency(request, action, lambda: finance.delete_transaction(request, body))
    if action == "finance_import_humo":
        body = await _read_json_body(request)
        return finance.import_humo(request, body)

    if action == "instagram_overview" and request.method == "GET":
        return await instagram.overview(request)
    if action == "instagram_userbot_status" and request.method == "GET":
        return await run_in_threadpool(instagram_userbot.status, request)
    if action == "instagram_userbot_connect" and request.method == "POST":
        security.require_admin(request)
        if not idempotency.key_from(request):
            raise ApiError("Instagram kirishi uchun so‘rov kaliti kerak.", 422)
        response = await instagram_userbot.connect(request)
        response.headers["Cache-Control"] = "no-store"
        return response
    if action == "instagram_userbot_action" and request.method == "POST":
        security.require_admin(request)
        if not idempotency.key_from(request):
            raise ApiError("Instagram amali uchun so‘rov kaliti kerak.", 422)
        response = await _with_idempotency_async(
            request, action, lambda: instagram_userbot.execute(request),
        )
        response.headers["Cache-Control"] = "no-store"
        return response
    if action == "instagram_messages" and request.method == "GET":
        return await instagram.messages(request, q.get("id", ""))
    if action == "instagram_reply_ticket" and request.method == "GET":
        return instagram.reply_ticket(request, q.get("id", ""), q.get("inbound", ""))
    if action == "instagram_reply" and request.method == "POST":
        security.require_admin(request)
        body = await _read_json_body(request)
        return await _with_idempotency_async(request, action, lambda: instagram.reply(request, body))
    if action == "userbot_overview":
        return await userbot.overview(request, q.get("scope", ""))
    if action == "userbot_avatar":
        return await userbot.avatar(request, q.get("id", ""))
    if action.startswith("userbot_"):
        body = await _read_json_body(request)
        return await _with_idempotency_async(
            request, action, lambda: userbot.dispatch_write(request, action, body)
        )
    if action == "sport_save_exercise":
        return await _with_idempotency_async(
            request, action, lambda: sport.save_exercise(request)
        )
    if action == "reja_upload":
        return await reja.upload(request)
    if action.startswith("day_summary_"):
        routes = {
            "day_summary_list": {"GET"},
            "day_summary_save": {"POST"},
            "day_summary_edit": {"POST"},
            "day_summary_delete": {"POST"},
        }
        if request.method not in routes.get(action, set()):
            raise ApiError("So‘rov usuli noto‘g‘ri.", 405)
        if action == "day_summary_list":
            return await run_in_threadpool(day_summary.list_entries, request, q.get("before", ""))
        if not idempotency.key_from(request):
            raise ApiError("So‘rov kaliti kerak.", 422)
        if action == "day_summary_save":
            return await day_summary.save(request)
        handler = day_summary.edit if action == "day_summary_edit" else day_summary.delete
        async with request.form(max_files=0, max_fields=2, max_part_size=64 * 1024) as form:
            return await run_in_threadpool(handler, request, form)
    if action == "media_upload":
        return await _with_idempotency_async(request, action, lambda: media.upload(request))
    if action == "media_download":
        if q.get("tts") == "1":
            return await tts.handle_tts_audio(request, q)
        if q.get("summary_id"):
            return await run_in_threadpool(day_summary.serve, request, q["summary_id"])
        file_id = int(q.get("id") or 0) if str(q.get("id") or "").isdigit() else 0
        return media.download(request, file_id)
    if action == "reja_file":
        file_id = int(q.get("id") or 0) if str(q.get("id") or "").isdigit() else 0
        return reja.serve(request, file_id, q.get("token", ""), str(q.get("download") or "") == "1")
    if action == "tts_download":
        return await tts.handle_tts_download(request, await _read_json_body(request), q)
    if action == "tts_audio":
        return await tts.handle_tts_audio(request, q)
    if action == "translate_sentences":
        return await translate.handle_translate_sentences(request, await _read_json_body(request), q)
    if action == "accent_feedback":
        return await translate.handle_accent_feedback(request, await _read_json_body(request), q)
    if action == "shadow_analyze":
        return await translate.handle_shadow_analyze(request, await _read_json_body(request), q)
    if action == "video_transcript_save":
        return await video_transcripts.handle_save(request, await _read_json_body(request), q)
    if action == "video_transcript_get":
        return await video_transcripts.handle_get(request, await _read_json_body(request), q)
    if action == "video_transcript_list":
        return await video_transcripts.handle_list(request, await _read_json_body(request), q)
    if action == "tuit_lms_snapshot":
        return await run_in_threadpool(tuit_lms.snapshot, request)
    if action == "tuit_lms_push":
        return await run_in_threadpool(tuit_lms.push, request, await _read_json_body(request))
    if action == "instagram_local_snapshot" and request.method == "GET":
        return await run_in_threadpool(instagram_userbot.local_snapshot, request)
    if action == "instagram_local_push" and request.method == "POST":
        return await run_in_threadpool(instagram_userbot.local_push, request, await _read_json_body(request))
    if action == "db_export":
        return await misc.db_export(request)
    if action == "db_import":
        return await misc.db_import(request)

    body = await _read_json_body(request)

    if action != "":
        return _with_idempotency(
            request, action, lambda: _dispatch_query_action(request, action, body, q)
        )

    if body.get("amal"):
        return auth.handle_auth_action(request, body)

    raise ApiError("So'rov noto'g'ri yuborilgan.", 400)


# Faqat nginx ichki so‘rovlari uchun. Efir bo‘laklari umumiy API limitiga kirmaydi.
app.add_api_route("/internal/tv-access", tv.check_access, methods=["GET"])


@app.get("/healthz")
def healthz():
    try:
        db.fetch_value("SELECT 1")
    except SQLAlchemyError:
        logger.warning("Tayyorlik tekshiruvida bazaga ulanib bo'lmadi", exc_info=True)
        return json_response({"ok": False}, 503)
    return json_response({"ok": True})


# --- LOKAL: `/boost/*` ni Boostday bot xizmatiga yo'naltiruvchi teskari proxy ---
# (Production'da nginx bu ishni bajaradi; BOOST_PROXY_URL bo'sh bo'lsa proxy o'chirilgan.)
if settings.BOOST_PROXY_URL:
    import httpx
    from fastapi import Response as _Resp

    _boost_client = httpx.AsyncClient(base_url=settings.BOOST_PROXY_URL.rstrip("/"), timeout=30.0)
    _HOP = {"content-length", "transfer-encoding", "connection", "content-encoding", "content-type", "host"}

    async def _boost_forward(request: Request, upstream_path: str):
        body = await request.body()
        headers = {k: v for k, v in request.headers.items() if k.lower() not in {"host", "content-length"}}
        try:
            r = await _boost_client.request(
                request.method, "/" + upstream_path,
                params=dict(request.query_params), content=body, headers=headers,
            )
        except Exception:  # noqa: BLE001
            logger.exception("BOOST_PROXY ulanish xatosi")
            return _Resp("Boost xizmatiga ulanib bo'lmadi (lokal).", status_code=502)
        resp_headers = {k: v for k, v in r.headers.items() if k.lower() not in _HOP}
        return _Resp(content=r.content, status_code=r.status_code, headers=resp_headers,
                     media_type=r.headers.get("content-type"))

    @app.api_route("/boost/{upstream_path:path}", methods=["GET", "POST", "OPTIONS"])
    async def _boost_proxy_path(request: Request, upstream_path: str):
        return await _boost_forward(request, "boost/" + upstream_path)


# --- Ixtiyoriy: statik frontend'ni shu app tarqatishi (nginx bo'lmasa) ---
if settings.SERVE_STATIC and settings.FRONTEND_ROOT.is_dir():
    from fastapi.staticfiles import StaticFiles

    app.mount("/", StaticFiles(directory=str(settings.FRONTEND_ROOT), html=True), name="static")
