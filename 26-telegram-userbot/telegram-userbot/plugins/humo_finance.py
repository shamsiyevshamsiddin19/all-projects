"""Forward acc1 HUMO notifications and catch up from Telegram after an outage."""
import asyncio
import http.client
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

from telethon import events

log = logging.getLogger(__name__)
CURSOR = Path(__file__).resolve().parents[1] / "data" / "humo_acc1.cursor"
UZ_TZ = timezone(timedelta(hours=5))


def post_message(message, token):
    # Keep the fallback date stable when Telegram redelivers an undated receipt.
    stamp = message.date.astimezone(UZ_TZ).strftime("%Y-%m-%d %H:%M")
    body = json.dumps({"messages": [f"{message.raw_text}\nTelegram: {stamp}"]})
    conn = http.client.HTTPSConnection("y.shamsiyev.uz", timeout=15)
    try:
        conn.request("POST", "/api?action=finance_import_humo", body, {
            "Content-Type": "application/json", "X-Userbot-Auth": token,
        })
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}")
        result = json.load(response)
        if result.get("success") is not True or (result.get("imported"), result.get("skipped")) not in ((1, 0), (0, 1)):
            raise ValueError("Unexpected finance import result")
        if result.get("unparsed"):
            log.warning("HUMO message %s saved for review", message.id)
        return result["imported"]
    finally:
        conn.close()


async def pending_messages(client, peer, cursor):
    if cursor:
        async for message in client.iter_messages(peer, min_id=cursor, reverse=True):
            yield message
    else:
        # Existing installations have already imported older receipts.
        cutoff = datetime.now(timezone.utc) - timedelta(days=3)
        recent = []
        async for message in client.iter_messages(peer):
            if message.date < cutoff:
                break
            recent.append(message)
        for message in reversed(recent):
            yield message


async def synchronize(client, token, wake):
    while True:
        wake.clear()
        try:
            peer = await client.get_input_entity("HUMOcardbot")
            cursor = int(CURSOR.read_text()) if CURSOR.exists() else 0
            async for message in pending_messages(client, peer, cursor):
                if not message.out and message.raw_text:
                    imported = await asyncio.to_thread(post_message, message, token)
                    log.info("HUMO receipt %s imported=%d", message.id, imported)
                tmp = CURSOR.with_suffix(".tmp")
                tmp.write_text(str(message.id))
                tmp.replace(CURSOR)
        except Exception as exc:
            log.warning("HUMO sync failed (%s); retrying", type(exc).__name__)
            await asyncio.sleep(30)
            continue
        try:
            await asyncio.wait_for(wake.wait(), timeout=120)
        except asyncio.TimeoutError:
            pass


def register(client):
    token = os.getenv("HUMO_FINANCE_TOKEN")
    if Path(getattr(client.session, "filename", "") or "").stem != "acc1" or not token:
        return
    wake = asyncio.Event()

    @client.on(events.NewMessage(incoming=True, from_users="HUMOcardbot"))
    async def on_receipt(event):
        wake.set()

    CURSOR.parent.mkdir(exist_ok=True)
    client.humo_sync_task = asyncio.create_task(synchronize(client, token, wake))
