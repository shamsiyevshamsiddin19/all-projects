"""Keep the owner's LMS session and send new assignment alerts from the server."""

import argparse
import asyncio
import fcntl
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from dotenv import dotenv_values
from playwright.async_api import Error as BrowserError, async_playwright

from lms import AccessBlocked, FormatChanged, ORIGIN, SessionExpired, collect, load, parse_courses

ROOT = Path(os.getenv("TUIT_LMS_STATE_DIR", "/opt/yordamchi/tuit-lms/state"))
STATE = ROOT / "status.json"
COOKIE_STATE = ROOT / "session.json"
PROFILE = ROOT / "browser"
BOT_CONFIG = Path(os.getenv("TUIT_LMS_BOT_ENV", "/opt/yordamchi/Boostdaybot/bot_py/.env"))
APP_URL = "https://y.shamsiyev.uz/#/tools_lms"
PUSH_URL = (os.getenv("TUIT_LMS_PUSH_URL") or "").strip()
PUSH_TOKEN = (os.getenv("TUIT_LMS_PUSH_TOKEN") or "").strip()
CHROME_CHANNEL = (os.getenv("TUIT_LMS_BROWSER_CHANNEL") or "").strip()
RENEWAL_INTERVAL = 3600


def load_state():
    if not STATE.exists():
        return {"status": "waiting", "seen": {}, "outbox": {}}
    return json.loads(STATE.read_text(encoding="utf-8"))


def save_json(path, value):
    temporary = path.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8") as output:
        json.dump(value, output, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        output.flush()
        os.fsync(output.fileno())
    temporary.replace(path)


def now():
    return int(time.time() * 1000)


def set_status(state, status):
    state["status"] = status
    save_json(STATE, state)
    print(f"LMS status: {status}", flush=True)


def update_snapshot(state, snapshot):
    semester = snapshot["semester"]
    initialized = semester in state["seen"]
    seen = set(state["seen"].get(semester, []))
    for task in snapshot["tasks"]:
        if initialized and task["id"] not in seen and not task["done"]:
            state["outbox"][task["id"]] = True
        seen.add(task["id"])
    state["seen"][semester] = sorted(seen)
    state["snapshot"] = {**snapshot, "at": now()}
    state.pop("renewal_attempt", None)
    set_status(state, "ok")


def telegram_call(token, method, payload):
    url = f"https://api.telegram.org/bot{token}/{method}"
    try:
        request = Request(url, json.dumps(payload).encode(), {"Content-Type": "application/json"})
        with urlopen(request, timeout=8) as response:
            body = json.load(response)
        return body.get("result") if body.get("ok") is True else None
    except (HTTPError, URLError, OSError, ValueError):
        return None


def private_telegram_recipient():
    config = dotenv_values(BOT_CONFIG) if BOT_CONFIG.is_file() else {}
    token = config.get("BOT_TOKEN") or ""
    owners = (config.get("BOT_ADMIN_IDS") or "").replace(",", " ").split()
    if len(owners) != 1 or not owners[0].isdigit() or not re.fullmatch(r"\d+:[A-Za-z0-9_-]+", token):
        return None
    owner = int(owners[0])
    chat = telegram_call(token, "getChat", {"chat_id": owner})
    if not chat or chat.get("type") != "private" or chat.get("id") != owner:
        return None
    return token, owner


def push_to_server(state):
    snap = state.get("snapshot")
    if not PUSH_URL or not PUSH_TOKEN or not isinstance(snap, dict):
        return False
    body = json.dumps({"snapshot": snap}, ensure_ascii=False).encode("utf-8")
    req = Request(
        PUSH_URL,
        data=body,
        headers={
            "Content-Type": "application/json",
            "X-Tuit-Lms-Token": PUSH_TOKEN,
        },
        method="POST",
    )
    try:
        with urlopen(req, timeout=15) as response:
            data = json.load(response)
        print(f"LMS pushed to Yordamchi: tasks={data.get('tasks')} grades={data.get('grades')}", flush=True)
        return True
    except (HTTPError, URLError, OSError, ValueError) as exc:
        print(f"LMS push failed: {exc}", flush=True)
        return False


def send_alerts(state):
    if not state["outbox"]:
        return
    recipient = private_telegram_recipient()
    if recipient is None:
        print("LMS alerts are waiting for the owner's private Boostday chat", flush=True)
        return
    token, owner = recipient
    count = len(state["outbox"])
    if telegram_call(token, "sendMessage", {
        "chat_id": owner,
        "text": f"TUIT-LMS’da {count} ta yangi topshiriq bor.\n{APP_URL}",
        "link_preview_options": {"is_disabled": True},
    }):
        state["outbox"].clear()
        save_json(STATE, state)
        print(f"LMS alerts sent: {count}", flush=True)


async def authenticated(context):
    try:
        parse_courses(await load(context.request, "/student/my-courses"))
        return True
    except SessionExpired:
        return False


async def save_session(context):
    save_json(COOKIE_STATE, await context.storage_state())


async def open_oneid(page):
    login_url = ORIGIN + "/auth/login"
    oneid_link = 'a[href="/login/oneid"], a[href="https://lms.tuit.uz/login/oneid"]'
    for attempt in range(2):
        response = await page.goto(login_url, wait_until="domcontentloaded", timeout=25000)
        if response and response.status == 403:
            raise AccessBlocked()
        if page.url.startswith((ORIGIN + "/dashboard/", ORIGIN + "/student/")):
            return
        async with page.expect_navigation(wait_until="domcontentloaded", timeout=25000) as navigation:
            await page.locator(oneid_link).click(timeout=10000)
        response = await navigation.value
        if response is None or response.status != 403:
            return
        if attempt == 0:
            print("OneID returned 403. Retrying once from the LMS login page.", flush=True)
    raise AccessBlocked()


async def browser_login(playwright, pairing):
    preferences = PROFILE / "Default" / "Preferences"
    if not preferences.exists():
        preferences.parent.mkdir(parents=True, exist_ok=True)
        save_json(preferences, {"credentials_enable_service": False, "profile": {"password_manager_enabled": False}})
    launch_kwargs = {
        "headless": not pairing,
        "chromium_sandbox": True,
        "args": ["--password-store=basic", "--disable-dev-shm-usage", "--disable-session-crashed-bubble"],
    }
    if CHROME_CHANNEL:
        launch_kwargs["channel"] = CHROME_CHANNEL
    context = await playwright.chromium.launch_persistent_context(str(PROFILE), **launch_kwargs)
    try:
        page = context.pages[0] if context.pages else await context.new_page()
        await open_oneid(page)
        wait_until = time.monotonic() + (600 if pairing else 12)
        while time.monotonic() < wait_until:
            if page.url.startswith(ORIGIN + "/dashboard/") or page.url.startswith(ORIGIN + "/student/"):
                if await authenticated(context):
                    await save_session(context)
                    return True
            if not pairing and page.url.startswith(ORIGIN + "/auth/login"):
                return False
            await asyncio.sleep(1)
        return False
    finally:
        await context.close()


async def import_session(playwright):
    request = await playwright.request.new_context(storage_state=str(COOKIE_STATE))
    try:
        snapshot = await collect(request)
        await save_session(request)
        return snapshot
    finally:
        await request.dispose()


async def run(mode):
    state = load_state()
    if mode == "sync" and state["status"] == "blocked":
        return 0
    async with async_playwright() as playwright:
        try:
            if mode == "pair":
                set_status(state, "pairing")
                if not await browser_login(playwright, pairing=True):
                    set_status(state, "login")
                    return 1
            elif not COOKIE_STATE.is_file():
                set_status(state, "waiting")
                return 0
            try:
                snapshot = await import_session(playwright)
            except SessionExpired:
                previous_attempt = state.get("renewal_attempt", 0)
                if (now() - previous_attempt) < RENEWAL_INTERVAL * 1000:
                    raise
                state["renewal_attempt"] = now()
                save_json(STATE, state)
                if not await browser_login(playwright, pairing=False):
                    raise
                snapshot = await import_session(playwright)
        except AccessBlocked:
            set_status(state, "blocked")
            return 1 if mode == "pair" else 0
        except SessionExpired:
            set_status(state, "login")
            return 1 if mode == "pair" else 0
        except FormatChanged:
            set_status(state, "format")
            return 1 if mode == "pair" else 0
        except (BrowserError, OSError):
            set_status(state, "network")
            return 1 if mode == "pair" else 0

    update_snapshot(state, snapshot)
    pushed = push_to_server(state)
    if not pushed:
        send_alerts(state)
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["pair", "sync", "check-notifications"])
    args = parser.parse_args()
    os.umask(0o077)
    if args.mode == "check-notifications":
        available = private_telegram_recipient() is not None
        print("Private Boostday destination ready" if available else "Private Boostday destination unavailable")
        return 0 if available else 1

    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (ROOT / "worker.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Another LMS run is active")
            return 0 if args.mode == "sync" else 1
        if args.mode == "sync":
            send_alerts(load_state())
        return asyncio.run(run(args.mode))


if __name__ == "__main__":
    sys.exit(main())
