"""YouTube diktanti va Shadowing subtitrlari uchun server kesh (barcha qurilmalarda sinxron)."""

from __future__ import annotations

import json
import re

from fastapi import Request
from sqlalchemy import text

from .. import db
from ..errors import ApiError, json_response

_VIDEO_ID_RE = re.compile(r"^[\w-]{11}$")
_MAX_CUES = 4000
_TABLE_READY = False


def _ensure_table() -> None:
    global _TABLE_READY
    if _TABLE_READY:
        return
    with db.tx() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS video_transcripts (
                video_id VARCHAR(16) NOT NULL,
                lang VARCHAR(16) NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                duration DOUBLE PRECISION,
                cues_json TEXT NOT NULL,
                cue_count INTEGER NOT NULL DEFAULT 0,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY (video_id, lang)
            )
        """))
    _TABLE_READY = True


def _norm_lang(raw: str) -> str:
    return "russian" if str(raw or "").strip().lower().startswith("ru") else "english"


def _norm_video_id(raw: str) -> str:
    vid = str(raw or "").strip()
    if not _VIDEO_ID_RE.match(vid):
        raise ApiError("Noto'g'ri YouTube video identifikatori.", 400)
    return vid


def _sanitize_cues(raw_cues: object) -> list[dict]:
    if not isinstance(raw_cues, list) or not raw_cues:
        raise ApiError("Subtitrlar ro'yxati bo'sh.", 400)
    cleaned: list[dict] = []
    for item in raw_cues[:_MAX_CUES]:
        if not isinstance(item, dict):
            continue
        txt = str(item.get("text") or "").strip()
        try:
            start = float(item.get("start"))
            end = float(item.get("end"))
        except (TypeError, ValueError):
            continue
        if not txt or start < 0 or end <= start:
            continue
        cue: dict = {"start": round(start, 3), "end": round(end, 3), "text": txt[:600]}
        if item.get("estimated"):
            cue["estimated"] = True
        cleaned.append(cue)
    if not cleaned:
        raise ApiError("Yaroqli subtitr segmentlari topilmadi.", 400)
    return cleaned


async def handle_save(request: Request, body: dict, q: dict):
    _ensure_table()
    vid = _norm_video_id(body.get("video_id") or body.get("id") or q.get("video_id") or "")
    lang = _norm_lang(body.get("lang") or q.get("lang") or "english")
    cues = _sanitize_cues(body.get("cues"))
    title = str(body.get("title") or "").strip()[:160]
    dur_raw = body.get("duration")
    try:
        duration = float(dur_raw) if dur_raw is not None and dur_raw != "" else None
        if duration is not None and (duration <= 0 or duration > 86400):
            duration = None
    except (TypeError, ValueError):
        duration = None

    cues_json = json.dumps(cues, ensure_ascii=False, separators=(",", ":"))
    with db.tx() as conn:
        conn.execute(text("""
            INSERT INTO video_transcripts (video_id, lang, title, duration, cues_json, cue_count, updated_at)
            VALUES (:vid, :lang, :title, :dur, :cues_json, :cnt, NOW())
            ON CONFLICT (video_id, lang) DO UPDATE SET
                title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE video_transcripts.title END,
                duration = COALESCE(EXCLUDED.duration, video_transcripts.duration),
                cues_json = EXCLUDED.cues_json,
                cue_count = EXCLUDED.cue_count,
                updated_at = NOW()
        """), {
            "vid": vid,
            "lang": lang,
            "title": title,
            "dur": duration,
            "cues_json": cues_json,
            "cnt": len(cues),
        })
    return json_response({"ok": True, "video_id": vid, "lang": lang, "count": len(cues)})


async def handle_get(request: Request, body: dict, q: dict):
    _ensure_table()
    vid = _norm_video_id(body.get("video_id") or body.get("id") or q.get("video_id") or "")
    lang = _norm_lang(body.get("lang") or q.get("lang") or "english")

    with db.tx() as conn:
        row = conn.execute(text("""
            SELECT video_id, lang, title, duration, cues_json, cue_count
            FROM video_transcripts
            WHERE video_id = :vid AND lang = :lang
            LIMIT 1
        """), {"vid": vid, "lang": lang}).mappings().first()
        if row is None:
            row = conn.execute(text("""
                SELECT video_id, lang, title, duration, cues_json, cue_count
                FROM video_transcripts
                WHERE video_id = :vid
                ORDER BY updated_at DESC
                LIMIT 1
            """), {"vid": vid}).mappings().first()

    if row is None:
        return json_response({"ok": True, "found": False})

    try:
        cues = json.loads(row["cues_json"])
    except ValueError:
        return json_response({"ok": True, "found": False})

    return json_response({
        "ok": True,
        "found": True,
        "transcript": {
            "id": row["video_id"],
            "lang": row["lang"],
            "title": row["title"] or "",
            "duration": row["duration"],
            "cues": cues,
        },
    })


async def handle_list(request: Request, body: dict, q: dict):
    _ensure_table()
    lang = _norm_lang(body.get("lang") or q.get("lang") or "english")
    with db.tx() as conn:
        rows = conn.execute(text("""
            SELECT video_id, lang, title, duration, cue_count,
                   EXTRACT(EPOCH FROM updated_at)::BIGINT * 1000 AS updated_ms
            FROM video_transcripts
            WHERE lang = :lang
            ORDER BY updated_at DESC
            LIMIT 40
        """), {"lang": lang}).mappings().all()

    items = [
        {
            "id": r["video_id"],
            "lang": r["lang"],
            "title": r["title"] or "",
            "duration": r["duration"],
            "total": int(r["cue_count"] or 0),
            "at": int(r["updated_ms"] or 0),
        }
        for r in rows
    ]
    return json_response({"ok": True, "items": items})
