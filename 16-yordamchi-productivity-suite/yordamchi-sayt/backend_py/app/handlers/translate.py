"""To'liq gaplarni o'zbek tiliga kontekstli batch tarjima qilish moduli.

Asosiy dvigatel: Gemini API (GEMINI_API_KEY berilgan bo'lsa — butun gaplar
ketma-ketligini kontekst bilan birga tabiiy o'zbek tiliga tarjima qiladi).
Zaxira dvigatel: Google Translate (kalit yo'q yoki tarmoq/limit xatosi bo'lsa).
Barcha natijalar xotirada LRU keshda saqlanadi.
"""

from __future__ import annotations

import asyncio
import base64
from collections import OrderedDict
import json
import logging
import re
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
        r = await client.post(url, json=payload, timeout=20.0)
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


_SHADOW_ALLOWED_MIMES = {
    "audio/webm",
    "audio/ogg",
    "audio/mp4",
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/aac",
    "audio/flac",
}
_SHADOW_MAX_AUDIO_BYTES = 4 * 1024 * 1024  # 4 MB
_SHADOW_MIN_AUDIO_BYTES = 256
_SHADOW_FALLBACK_MODEL = "gemini-3.5-flash"
_TOKEN_CLEAN_RE = re.compile(r"[^\w']+", re.UNICODE)


def _sanitize_audio_mime(raw: str) -> str:
    """MIME turidan codec parametrlarini olib tashlaydi va ruxsat etilganini tekshiradi."""
    base = str(raw or "").split(";", 1)[0].strip().lower()
    if base == "audio/x-wav":
        base = "audio/wav"
    if base == "audio/mp3":
        base = "audio/mpeg"
    if base not in _SHADOW_ALLOWED_MIMES:
        raise ApiError("Qo'llab-quvvatlanmaydigan audio format.", 400)
    return base


def _validate_audio_base64(raw: str) -> str:
    """Base64 audio qatorini tekshiradi va toza base64 qaytaradi."""
    text = str(raw or "").strip()
    if not text:
        raise ApiError("Audio yozuvi yuborilmadi.", 400)
    if text.startswith("data:") and "," in text:
        text = text.split(",", 1)[1].strip()
    # Katta xotira sarfini oldini olish uchun dekodlashdan oldin uzunlikni tekshiramiz.
    max_b64_len = int(_SHADOW_MAX_AUDIO_BYTES * 4 / 3) + 64
    if len(text) > max_b64_len:
        raise ApiError("Audio yozuvi juda katta (maksimal 4 MB).", 413)
    try:
        decoded = base64.b64decode(text, validate=True)
    except Exception as exc:
        raise ApiError("Audio ma'lumoti noto'g'ri kodlangan.", 400) from exc
    if len(decoded) < _SHADOW_MIN_AUDIO_BYTES:
        raise ApiError("Audio yozuvi juda qisqa.", 400)
    if len(decoded) > _SHADOW_MAX_AUDIO_BYTES:
        raise ApiError("Audio yozuvi juda katta (maksimal 4 MB).", 413)
    return base64.b64encode(decoded).decode("ascii")


def _clean_token(tok: str) -> str:
    return _TOKEN_CLEAN_RE.sub("", tok.lower().replace("ё", "е").replace("’", "'").replace("‘", "'"))


def _normalize_shadow_result(raw: object, expected: str) -> dict:
    """Gemini qaytargan JSON natijasini qat'iy tekshiradi va normalizatsiya qiladi."""
    data = raw if isinstance(raw, dict) else {}
    speech_detected = bool(data.get("speech_detected", True))
    heard = " ".join(str(data.get("heard") or "").replace("\u200b", "").split()).strip()[:500]
    tip = " ".join(str(data.get("tip") or "").replace("\u200b", "").split()).strip()[:260]
    # Markdown yulduzcha/backticklarni tozalaymiz.
    tip = tip.replace("**", "").replace("__", "").strip()

    exp_tokens = [tok for tok in expected.split() if tok]
    if not speech_detected:
        return {
            "speech_detected": False,
            "score": 0,
            "heard": "",
            "words": [],
            "tip": "",
        }

    raw_words = data.get("words") if isinstance(data.get("words"), list) else []
    if not heard and not raw_words:
        return {
            "speech_detected": False,
            "score": 0,
            "heard": "",
            "words": [],
            "tip": "",
        }
    valid_statuses = {"ok", "accent", "wrong", "missed"}
    parsed_items: list[dict] = []
    for item in raw_words:
        if not isinstance(item, dict):
            continue
        w_text = str(item.get("word") or item.get("text") or "").strip()
        status = str(item.get("status") or "ok").strip().lower()
        if status not in valid_statuses:
            status = "accent" if status in {"partial", "close", "minor"} else "wrong"
        w_heard = " ".join(str(item.get("heard") or "").split()).strip()[:80]
        issue = " ".join(str(item.get("issue") or "").split()).strip()[:140]
        parsed_items.append({
            "key": _clean_token(w_text),
            "status": status,
            "heard": w_heard,
            "issue": issue,
        })

    normalized_words: list[dict] = []
    cursor = 0
    for idx, exp_tok in enumerate(exp_tokens):
        ek = _clean_token(exp_tok)
        if not ek:
            normalized_words.append({
                "text": exp_tok,
                "status": "ok",
                "heard": "",
                "issue": "",
            })
            continue
        ek_plain = ek.replace("'", "")
        matched_item = None
        if cursor < len(parsed_items):
            # Avval joriy pozitsiyada yoki yaqin 3 ta element ichidan mos so'zni qidiramiz.
            for probe in range(cursor, min(len(parsed_items), cursor + 3)):
                pk = parsed_items[probe]["key"]
                if pk == ek or (ek_plain and pk.replace("'", "") == ek_plain):
                    matched_item = parsed_items[probe]
                    cursor = probe + 1
                    break
            if matched_item is None and cursor + 1 < len(parsed_items):
                # Chiziqchali so'zlar ("well-known") ikki qismga bo'linib qolsa birlashtiramiz.
                k_pair = (parsed_items[cursor]["key"] + parsed_items[cursor + 1]["key"]).replace("'", "")
                if ek_plain and k_pair == ek_plain:
                    a, b = parsed_items[cursor], parsed_items[cursor + 1]
                    rank = {"ok": 0, "missed": 1, "accent": 2, "wrong": 3}
                    worst = a if rank.get(a["status"], 0) >= rank.get(b["status"], 0) else b
                    matched_item = {
                        "status": worst["status"],
                        "heard": " ".join(x for x in (a["heard"], b["heard"]) if x).strip()[:80],
                        "issue": worst["issue"] or a["issue"] or b["issue"],
                    }
                    cursor += 2
            if matched_item is None and idx < len(parsed_items) and len(parsed_items) == len(exp_tokens):
                matched_item = parsed_items[idx]
                cursor = idx + 1
        if matched_item is not None:
            normalized_words.append({
                "text": exp_tok,
                "status": matched_item["status"],
                "heard": matched_item["heard"],
                "issue": matched_item["issue"],
            })
        else:
            normalized_words.append({
                "text": exp_tok,
                "status": "missed" if not heard else "wrong",
                "heard": "",
                "issue": "",
            })

    raw_score = data.get("score")
    score: int
    if isinstance(raw_score, (int, float)) and not isinstance(raw_score, bool):
        score = max(0, min(100, int(round(raw_score))))
    elif normalized_words:
        weights = {"ok": 1.0, "accent": 0.65, "wrong": 0.15, "missed": 0.0}
        total = sum(weights.get(w["status"], 0.0) for w in normalized_words)
        score = int(round((total / len(normalized_words)) * 100))
    else:
        score = 0

    return {
        "speech_detected": True,
        "score": score,
        "heard": heard,
        "words": normalized_words,
        "tip": tip,
    }


async def _call_gemini_shadow(
    client: httpx.AsyncClient,
    model: str,
    api_key: str,
    mime_type: str,
    audio_b64: str,
    sl: str,
    expected: str,
) -> tuple[int, dict | None]:
    lang_name = "Russian" if sl == "ru" else "English"
    script_rule = (
        "CRITICAL: Write \"heard\" and every word's \"heard\" field STRICTLY in Russian Cyrillic script (e.g. «мир, ярко гореть»). "
        "NEVER use Latin transliteration or gibberish."
        if sl == "ru"
        else "CRITICAL: Write \"heard\" and every word's \"heard\" field STRICTLY in English Latin script."
    )
    accent_focus = (
        "Pay close attention to Russian word stress (ударение), vowel reduction (аканье/иканье), "
        "hard vs soft consonants (палатализация), and voiced/devoiced endings."
        if sl == "ru"
        else "Pay close attention to English /θ/ /ð/, /w/ vs /v/, vowel length (/iː/ vs /ɪ/, /æ/ vs /e/), "
        "word stress, silent letters, and natural rhythm."
    )
    prompt = (
        f"You are an expert {lang_name} phonetician and accent coach evaluating an Uzbek learner's shadowing audio.\n"
        f"Target sentence: \"{expected}\"\n"
        f"{accent_focus}\n"
        f"{script_rule}\n\n"
        "Listen carefully to the actual audio recording (note: it may come from a Bluetooth headset mic with narrow bandwidth). "
        "Transcribe what the learner actually spoke in \"heard\" using real words in the target language's native script. "
        "If the recording contains only silence, breathing, or background noise with no clear spoken words, "
        "return {\"speech_detected\": false, \"score\": 0, \"heard\": \"\", \"words\": [], \"tip\": \"\"}.\n\n"
        "Otherwise return ONLY valid JSON with this exact schema:\n"
        "{\n"
        "  \"speech_detected\": true,\n"
        "  \"score\": <integer 0-100 representing acoustic pronunciation & accent accuracy>,\n"
        "  \"heard\": \"<literal acoustic transcription of what the learner actually said>\",\n"
        "  \"words\": [\n"
        "    {\"word\": \"<exact word from target sentence in order>\", "
        "\"status\": \"ok\" | \"accent\" | \"wrong\" | \"missed\", "
        "\"heard\": \"<what learner sounded like for this word, empty if ok/missed>\", "
        "\"issue\": \"<short Uzbek (Latin) phonetic fix <= 60 chars if accent/wrong, empty if ok>\"}\n"
        "  ],\n"
        "  \"tip\": \"<ONE concise, actionable Uzbek (Latin script, max 190 chars) coaching tip naming the 1-2 most important sound/stress fixes. No greetings, no markdown. Empty string if score >= 95 and no issues.>\"\n"
        "}\n"
        "Include EVERY word from the target sentence in \"words\" in exact order. "
        "Use \"ok\" ONLY when pronounced clearly and naturally, \"accent\" when intelligible but with a noticeable accent/stress/vowel/consonant flaw (e.g. /s/ instead of /θ/), "
        "\"wrong\" when mispronounced or replaced by another word, \"missed\" when skipped. "
        "Be strictly consistent: any word whose pronunciation you criticize in \"tip\" MUST have status \"accent\" or \"wrong\" (never \"ok\") with a concise Uzbek \"issue\"."
    )

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(model, safe='')}:generateContent?key={urllib.parse.quote(api_key, safe='')}"
    )
    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inlineData": {"mimeType": mime_type, "data": audio_b64}},
                    {"text": prompt},
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.15,
            "responseMimeType": "application/json",
        },
    }

    r = await client.post(url, json=payload, timeout=20.0)
    if r.status_code != 200:
        logger.warning("Gemini shadow status=%s model=%s sl=%s body=%s", r.status_code, model, sl, r.text[:220])
        return r.status_code, None
    data = r.json()
    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    raw_text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
    if not raw_text:
        return 200, None
    if raw_text.startswith("```"):
        raw_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text, flags=re.IGNORECASE).strip()
    try:
        parsed = json.loads(raw_text)
    except ValueError:
        logger.warning("Gemini shadow non-JSON response model=%s: %s", model, raw_text[:180])
        return 200, None
    return 200, parsed if isinstance(parsed, dict) else None


async def handle_shadow_analyze(request: Request, body: dict, q: dict):
    """Shadowing audio yozuvini Gemini Multimodal orqali akustik talaffuz va aksent tahlili qiladi."""
    sl = _norm_lang(str(body.get("lang") or q.get("lang") or "en"))
    expected = " ".join(str(body.get("expected") or "").split()).strip()[:450]
    if not expected:
        raise ApiError("Taqqoslash uchun asl gap yuborilmadi.", 400)

    mime_type = _sanitize_audio_mime(str(body.get("mime_type") or "audio/webm"))
    audio_b64 = _validate_audio_base64(str(body.get("audio_base64") or ""))

    api_key = settings.GEMINI_API_KEY
    if not api_key:
        raise ApiError("AI talaffuz tahlili sozlanmagan (GEMINI_API_KEY).", 503)

    models_to_try = [settings.GEMINI_MODEL]
    if _SHADOW_FALLBACK_MODEL not in models_to_try:
        models_to_try.append(_SHADOW_FALLBACK_MODEL)

    parsed: dict | None = None
    last_status = 0
    try:
        async with httpx.AsyncClient(timeout=32.0, follow_redirects=True) as client:
            for model in models_to_try:
                last_status, parsed = await _call_gemini_shadow(
                    client, model, api_key, mime_type, audio_b64, sl, expected
                )
                if parsed is None and last_status == 503:
                    await asyncio.sleep(0.4)
                    last_status, parsed = await _call_gemini_shadow(
                        client, model, api_key, mime_type, audio_b64, sl, expected
                    )
                if parsed is not None:
                    break
                if last_status in (400, 401, 403):
                    break
    except httpx.TimeoutException as exc:
        logger.warning("Gemini shadow timeout sl=%s: %s", sl, exc)
        raise ApiError("Talaffuz tahlili vaqti tugadi. Qayta urinib ko'ring.", 504) from exc
    except Exception as exc:
        logger.warning("Gemini shadow error sl=%s: %s", sl, exc)
        raise ApiError("Talaffuz tahlilida xatolik yuz berdi.", 502) from exc

    if parsed is None:
        if last_status == 429:
            raise ApiError("AI so'rov limiti to'ldi. Birozdan so'ng urinib ko'ring.", 429)
        raise ApiError("Talaffuz tahlili natijasi olinmadi. Qayta urinib ko'ring.", 502)

    normalized = _normalize_shadow_result(parsed, expected)
    logger.info(
        "shadow_analyze sl=%s speech=%s score=%s heard=%r",
        sl,
        normalized.get("speech_detected"),
        normalized.get("score"),
        str(normalized.get("heard") or "")[:60],
    )
    return json_response({"ok": True, "engine": "gemini", **normalized})
