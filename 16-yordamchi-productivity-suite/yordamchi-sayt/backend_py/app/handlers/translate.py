"""To'liq gaplarni o'zbek tiliga tezkor batch tarjima qilish moduli.

YouTube diktanti (Dual rejim) va kelajakdagi o'qish bo'limlari uchun
EN / RU gaplarni o'zbek tiliga tarjima qiladi va xotirada LRU keshda saqlaydi.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import logging
import urllib.parse

import httpx
from fastapi import Request

from ..errors import ApiError, json_response

logger = logging.getLogger("yordamchi")

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

_CACHE_MAX = 4000
_CACHE: OrderedDict[tuple[str, str], str] = OrderedDict()
_MAX_BATCH = 25
_MAX_LEN = 500


def _norm_lang(raw: str) -> str:
    s = (raw or "").strip().lower()
    if s.startswith("ru"):
        return "ru"
    return "en"


def _cache_get(key: tuple[str, str]) -> str | None:
    val = _CACHE.get(key)
    if val is not None:
        _CACHE.move_to_end(key)
    return val


def _cache_put(key: tuple[str, str], val: str) -> None:
    _CACHE[key] = val
    _CACHE.move_to_end(key)
    while len(_CACHE) > _CACHE_MAX:
        _CACHE.popitem(last=False)


async def _translate_one(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    sl: str,
    text: str,
) -> tuple[str, str]:
    key = (sl, text)
    cached = _cache_get(key)
    if cached is not None:
        return text, cached

    url = (
        "https://translate.googleapis.com/translate_a/single"
        f"?client=gtx&sl={sl}&tl=uz&dt=t&q={urllib.parse.quote(text)}"
    )
    async with sem:
        try:
            r = await client.get(url, headers={"User-Agent": USER_AGENT})
            if r.status_code == 200:
                data = r.json()
                if isinstance(data, list) and data and isinstance(data[0], list):
                    translated = "".join(
                        str(part[0]) for part in data[0] if isinstance(part, list) and part and part[0]
                    ).replace("\u200b", "").strip()
                    if translated:
                        _cache_put(key, translated)
                        return text, translated
            else:
                logger.warning("Translate status=%s sl=%s", r.status_code, sl)
        except Exception as exc:
            logger.warning("Translate error sl=%s: %s", sl, exc)
    return text, ""


async def handle_translate_sentences(request: Request, body: dict, q: dict):
    """Gaplar ro'yxatini (max 25 ta) o'zbek tiliga tarjima qiladi."""
    sl = _norm_lang(str(body.get("lang") or q.get("lang") or "en"))
    raw_texts = body.get("texts")
    if isinstance(raw_texts, str):
        raw_texts = [raw_texts]
    if not isinstance(raw_texts, list) or not raw_texts:
        single = body.get("text") or q.get("text")
        if isinstance(single, str) and single.strip():
            raw_texts = [single]
        else:
            raise ApiError("Tarjima uchun matn yuborilmadi.", 400)

    cleaned: list[str] = []
    seen: set[str] = set()
    for item in raw_texts:
        if not isinstance(item, str):
            continue
        t = " ".join(item.split()).strip()[:_MAX_LEN]
        if not t or t in seen:
            continue
        seen.add(t)
        cleaned.append(t)
        if len(cleaned) >= _MAX_BATCH:
            break

    if not cleaned:
        return json_response({"ok": True, "lang": sl, "translations": {}})

    translations: dict[str, str] = {}
    pending: list[str] = []
    for t in cleaned:
        cached = _cache_get((sl, t))
        if cached is not None:
            translations[t] = cached
        else:
            pending.append(t)

    if pending:
        sem = asyncio.Semaphore(5)
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            results = await asyncio.gather(
                *(_translate_one(client, sem, sl, t) for t in pending)
            )
        for src, dst in results:
            if dst:
                translations[src] = dst

    return json_response({"ok": True, "lang": sl, "translations": translations})
