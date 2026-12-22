"""Import captioned book covers from one Telegram channel into Yordamchi."""

import asyncio
import base64
import json
import logging
import os
import re
import unicodedata
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from telethon import events

log = logging.getLogger(__name__)
CURSOR = Path(__file__).resolve().parents[1] / "data" / "my_books.cursor"
DESTINATION = "https://y.shamsiyev.uz/api?action=my_books_sync"
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_IMAGE_BYTES = 8 * 1024 * 1024
FIELD = re.compile(r"^(nomi|kitob|muallif[i]?|avtor[i]?|author|tavsif[i]?)\s*[:–-]\s*(.*)", re.IGNORECASE)
NUMBER_PREFIX = re.compile(r"^\s*\d+\s*[).:\-]+\s*")


def caption_fields(text):
    title, author, description = "", "", []
    for line in unicodedata.normalize("NFKC", text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        field = FIELD.match(line)
        if field:
            key, value = field[1].casefold(), field[2].strip()
            if key in {"kitob", "nomi"}:
                title = value
            elif key.startswith(("muallif", "avtor", "author")):
                author = value
            else:
                description.append(value)
        elif not title:
            title = NUMBER_PREFIX.sub("", line)
        else:
            description.append(line)

    if not author:
        parts = re.split(r"\s+[–—-]\s+", title, maxsplit=1)
        if len(parts) == 2:
            title, author = parts
        elif description:
            candidate = description[0]
            words = candidate.split()
            if (2 <= len(words) <= 4 and re.fullmatch(r"[^\W\d_][\w’‘ʻʼ' .-]{1,158}", candidate)
                    and all(word[0].isupper() for word in words)):
                author = description.pop(0)

    return title.strip(" «»\"")[:200], author.strip()[:160], "\n".join(description).strip()[:4000]


def _send(payload, token):
    body = json.dumps(payload, ensure_ascii=False).encode()
    request = Request(DESTINATION, data=body, method="POST",
                      headers={"Content-Type": "application/json"})
    request.add_unredirected_header("X-Books-Sync", token)
    with urlopen(request, timeout=25) as response:
        result = json.load(response)
    if result.get("success") is not True or result.get("id") != f"tg-{payload['message_id']}":
        raise ValueError("Unexpected bookshelf import result")


async def import_message(client, message, token):
    if not message:
        return
    photo = message.photo
    document = message.document
    if not (photo or (document and document.mime_type in IMAGE_TYPES)):
        return
    title, author, description = caption_fields(message.raw_text)
    if not title:
        return
    if message.file and message.file.size and message.file.size > MAX_IMAGE_BYTES:
        log.warning("Book post %s cover is too large", message.id)
        return
    image = await client.download_media(message, file=bytes)
    if not image or len(image) > MAX_IMAGE_BYTES:
        log.warning("Book post %s cover could not be imported", message.id)
        return
    payload = dict(message_id=message.id, title=title, author=author, description=description,
                   image=base64.b64encode(image).decode("ascii"))
    try:
        await asyncio.to_thread(_send, payload, token)
    except HTTPError as exc:
        if exc.code not in (413, 422):
            raise
        log.warning("Book post %s rejected by the catalog (HTTP %s)", message.id, exc.code)
    else:
        log.info("Book post %s synchronized", message.id)


async def synchronize(client, channel, token, first_message, wake, edits):
    peer = None
    ready = False
    while True:
        wake.clear()
        try:
            if peer is None:
                try:
                    peer = await client.get_input_entity(channel)
                except ValueError:
                    async for dialog in client.iter_dialogs():
                        if dialog.id == channel:
                            peer = dialog.input_entity
                            break
                if peer is None:
                    raise ValueError("Book channel unavailable")
            cursor = int(CURSOR.read_text()) if CURSOR.exists() else first_message
            async for message in client.iter_messages(peer, min_id=cursor, reverse=True):
                await import_message(client, message, token)
                temporary = CURSOR.with_suffix(".tmp")
                temporary.write_text(str(message.id))
                temporary.replace(CURSOR)
                cursor = message.id
            for message_id in tuple(edits):
                if message_id <= cursor:
                    message = await client.get_messages(peer, ids=message_id)
                    await import_message(client, message, token)
                    edits.discard(message_id)
            if not ready:
                print(f"Book channel checked through post {cursor}", flush=True)
                ready = True
        except Exception as exc:
            log.warning("Book sync failed (%s); retrying", type(exc).__name__)
            await asyncio.sleep(30)
            continue
        try:
            await asyncio.wait_for(wake.wait(), timeout=120)
        except asyncio.TimeoutError:
            pass


def register(client):
    token = os.getenv("MY_BOOKS_SYNC_TOKEN")
    channel = os.getenv("MY_BOOKS_CHANNEL")
    expected = os.getenv("MY_BOOKS_ACCOUNT", "acc1")
    if not token or not channel or Path(getattr(client.session, "filename", "") or "").stem != expected:
        return
    channel = int(channel)
    first_message = int(os.getenv("MY_BOOKS_START_AFTER", "0"))
    wake = asyncio.Event()
    edits = set()

    @client.on(events.NewMessage(chats=channel))
    async def on_book(_event):
        wake.set()

    @client.on(events.MessageEdited(chats=channel))
    async def on_edit(event):
        if event.id > first_message:
            edits.add(event.id)
            wake.set()

    CURSOR.parent.mkdir(parents=True, exist_ok=True)
    client.my_books_sync_task = asyncio.create_task(synchronize(client, channel, token, first_message, wake, edits))
    log.info("Book sync enabled for this account")
