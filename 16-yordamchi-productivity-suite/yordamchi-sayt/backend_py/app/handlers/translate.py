"""To'liq gaplarni o'zbek tiliga kontekstli batch tarjima qilish moduli.

Asosiy dvigatel: Gemini API (GEMINI_API_KEY berilgan bo'lsa — butun gaplar
ketma-ketligini kontekst bilan birga tabiiy o'zbek tiliga tarjima qiladi).
Zaxira dvigatel: Google Translate (kalit yo'q yoki tarmoq/limit xatosi bo'lsa).
Barcha natijalar xotirada LRU keshda saqlanadi.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import json
import logging
import urllib.parse

import httpx
from fastapi import Request

from ..config import settings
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


async def _translate_gemini_batch(
    client: httpx.AsyncClient,
    sl: str,
    texts: list[str],
) -> dict[str, str]:
    api_key = settings.GEMINI_API_KEY
    if not api_key or not texts:
        return {}

    lang_name = "Russian" if sl == "ru" else "English"
    numbered = "\n".join(f"{i + 1}. {t}" for i, t in enumerate(texts))
    prompt = (
        f"You are an expert subtitle translator. Translate each consecutive {lang_name} "
        "subtitle line below into natural, fluent Uzbek (Latin script). "
        "Use surrounding lines as context for idioms, tone, and split sentences. "
        f"Return ONLY a JSON array of exactly {len(texts)} strings in the exact same order, "
        "with no numbering, no explanations, and no markdown.\n\n"
        f"{numbered}"
    )

    model = settings.GEMINI_MODEL
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }

    try:
        r = await client.post(url, json=payload, timeout=14.0)
        if r.status_code != 200:
            logger.warning("Gemini translate status=%s sl=%s body=%s", r.status_code, sl, r.text[:200])
            return {}
        data = r.json()
        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        raw_text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
        parsed = json.loads(raw_text)
        if not isinstance(parsed, list) or len(parsed) != len(texts):
            logger.warning(
                "Gemini translate count mismatch: expected=%d got=%s",
                len(texts),
                len(parsed) if isinstance(parsed, list) else type(parsed).__name__,
            )
            return {}
        out: dict[str, str] = {}
        for src, dst in zip(texts, parsed):
            if isinstance(dst, str):
                clean_dst = dst.replace("\u200b", "").strip()
                if clean_dst:
                    _cache_put((sl, src), clean_dst)
                    out[src] = clean_dst
        return out
    except Exception as exc:
        logger.warning("Gemini translate error sl=%s: %s", sl, exc)
        return {}


async def _translate_google_one(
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
            r = await client.get(url, headers={"User-Agent": USER_AGENT}, timeout=8.0)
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
                logger.warning("Google translate status=%s sl=%s", r.status_code, sl)
        except Exception as exc:
            logger.warning("Google translate error sl=%s: %s", sl, exc)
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
        return json_response({"ok": True, "lang": sl, "engine": "cache", "translations": {}})

    translations: dict[str, str] = {}
    pending: list[str] = []
    for t in cleaned:
        cached = _cache_get((sl, t))
        if cached is not None:
            translations[t] = cached
        else:
            pending.append(t)

    engine = "cache"
    if pending:
        async with httpx.AsyncClient(timeout=14.0, follow_redirects=True) as client:
            if settings.GEMINI_API_KEY:
                gem = await _translate_gemini_batch(client, sl, pending)
                if gem:
                    translations.update(gem)
                    pending = [t for t in pending if t not in translations]
                    engine = "gemini"

            if pending:
                sem = asyncio.Semaphore(5)
                results = await asyncio.gather(
                    *(_translate_google_one(client, sem, sl, t) for t in pending)
                )
                for src, dst in results:
                    if dst:
                        translations[src] = dst
                if engine == "cache":
                    engine = "google"

    return json_response({"ok": True, "lang": sl, "engine": engine, "translations": translations})


_ACCENT_CACHE: OrderedDict[tuple[str, str, str], str] = OrderedDict()
_ACCENT_CACHE_MAX = 1500


async def handle_accent_feedback(request: Request, body: dict, q: dict):
    """Shadowing paytida xato aytilgan so'zlar bo'yicha 1 qatorlik o'zbekcha aksent maslahati."""
    sl = _norm_lang(str(body.get("lang") or q.get("lang") or "en"))
    expected = " ".join(str(body.get("expected") or "").split()).strip()[:400]
    spoken = " ".join(str(body.get("spoken") or "").split()).strip()[:400]
    if not expected or not spoken:
        return json_response({"ok": True, "tip": ""})

    key = (sl, expected.lower(), spoken.lower())
    cached = _ACCENT_CACHE.get(key)
    if cached is not None:
        _ACCENT_CACHE.move_to_end(key)
        return json_response({"ok": True, "tip": cached})

    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return json_response({"ok": True, "tip": ""})

    lang_name = "Russian" if sl == "ru" else "English"
    prompt = (
        f"You are a concise {lang_name} pronunciation & accent coach for an Uzbek learner.\n"
        f"Target sentence: {expected}\n"
        f"What speech recognition heard from the learner: {spoken}\n\n"
        "Give ONE short, practical pronunciation tip in Uzbek (Latin script, max 140 characters) "
        "explaining ONLY the key mispronounced or missed word(s) — exact sound or stress fix. "
        "No greeting, no markdown, no extra sentences. If pronunciation matches well, return empty string."
    )
    model = settings.GEMINI_MODEL
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2},
    }

    tip = ""
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            r = await client.post(url, json=payload)
        if r.status_code == 200:
            data = r.json()
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            tip = " ".join(
                str(p.get("text", "")) for p in parts if isinstance(p, dict)
            ).replace("\u200b", "").strip()[:220]
    except Exception as exc:
        logger.warning("Accent feedback error sl=%s: %s", sl, exc)

    if tip:
        _ACCENT_CACHE[key] = tip
        _ACCENT_CACHE.move_to_end(key)
        while len(_ACCENT_CACHE) > _ACCENT_CACHE_MAX:
            _ACCENT_CACHE.popitem(last=False)

    return json_response({"ok": True, "tip": tip})
