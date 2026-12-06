"""Kun hisobi jadvali uchun server tomonidagi push eslatma hisob-kitobi.

Mantiq `assets/js/app2/notify.js`dagi `collectDayTriggers()` ichidagi "1) KUN
HISOBI" blokining Python porti — ikki tomon BIR XIL `uid` formatini
ishlatadi (`<sana>|kun_s_<id>_<start>@<offset>` / `..._e_...`), shuning uchun
bu server-tomon eslatma mijoz tomonidagi (faqat sahifa ochiq paytda ishlaydigan)
eski eslatma bilan to'qnashmaydi — ikkisi bir xil narsani bir xil nom bilan
chaqiradi, xolos.

Odatlar (habits) va Boostday reja-bo'limlari BU YERGA kirmaydi — ular allaqachon
`01-boostday-productivity-bot/bot_py/app/scheduler.py`da haqiqiy push orqali
ishlaydi, shu bilan ikki marta yuborilib qolish oldi olinadi.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text

UZ_TZ = timezone(timedelta(hours=5))

# `kun.js`dagi `REF_WEEK_START` va `notify.js`dagi `collectDayTriggers()` bilan
# BIR XIL langar — uchtasi ham shu sanaga nisbatan chap/o'ng haftani hisoblaydi.
REF_WEEK_START = date(2026, 3, 17)

VALID_OFFSETS = (60, 30, 15, 5, 0)


def now_uz() -> datetime:
    return datetime.now(UZ_TZ)


def to_mins(t: str | None) -> int | None:
    if not t:
        return None
    parts = str(t).split(":")
    try:
        h = int(parts[0]) if parts[0] else 0
        m = int(parts[1]) if len(parts) > 1 and parts[1] else 0
    except ValueError:
        return None
    return h * 60 + m


def week_left_active(d: date) -> bool:
    """`kun.js::isLeftWeekActive()` bilan bir xil hisob (floor-division)."""
    diff_weeks = (d - REF_WEEK_START).days // 7
    return ((diff_weeks % 2) + 2) % 2 == 0


def _default_prefs() -> dict[str, Any]:
    return {"kunAuto": True, "offsets": [15, 0]}


def _load_prefs(raw: str | None) -> dict[str, Any]:
    if not raw:
        return _default_prefs()
    try:
        parsed = json.loads(raw)
    except (ValueError, TypeError):
        return _default_prefs()
    if not isinstance(parsed, dict):
        return _default_prefs()
    offs = parsed.get("offsets")
    offsets = None
    if isinstance(offs, list):
        offsets = [int(x) for x in offs if isinstance(x, (int, float)) and int(x) in VALID_OFFSETS]
    if not offsets:
        offsets = [15, 0]
    return {
        "kunAuto": parsed.get("kunAuto") is not False,
        "offsets": offsets,
    }


def _load_json_map(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
    except (ValueError, TypeError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _item_name(it: dict[str, Any]) -> str:
    return str(it.get("subject") or it.get("title") or "").strip()


def _format_offset_when(off: int, span: str) -> str:
    """`notify.js::formatOffsetWhen()` bilan so'zma-so'z bir xil."""
    if off == 0:
        return f"Boshlandi · {span}" if span else "Vaqti bo'ldi!"
    if off >= 60:
        h, r = divmod(off, 60)
        q = f"{h} soat" + (f" {r} daq" if r else "") + " qoldi"
        return f"{q} · {span}" if span else q
    return f"{off} daqiqa qoldi" + (f" · {span}" if span else "")


def collect_kun_triggers(
    now: datetime,
    sched_raw: str | None,
    events_raw: str | None,
    prefs_raw: str | None,
) -> list[dict[str, str]]:
    """`now` (Asia/Tashkent) daqiqasida tetiklanadigan Kun hisobi bandlari.

    Natija: `[{"uid": ..., "title": ..., "body": ...}, ...]` — faqat ANIQ shu
    daqiqaga mos keladiganlar (chaqiruvchi har daqiqa bir marta chaqiradi,
    Boostday botning `run_habit_reminders`/`run_group_reminders`idagi kabi).
    """
    prefs = _load_prefs(prefs_raw)
    if not prefs["kunAuto"]:
        return []

    today = now.date()
    dstr = today.isoformat()
    # JS `Date.getDay()`: 0=Yakshanba..6=Shanba. Python `isoweekday()`: 1=Dush..7=Yak.
    dow = now.isoweekday() % 7
    now_min = now.hour * 60 + now.minute

    offsets = list(prefs["offsets"])
    if 0 not in offsets:
        offsets.append(0)

    out: list[dict[str, str]] = []
    seen: set[str] = set()

    def add(uid_part: str, fire_min: int, title: str, body: str) -> None:
        if fire_min < 0 or fire_min >= 24 * 60:
            return
        if fire_min != now_min:
            return
        uid = f"{dstr}|{uid_part}"
        if uid in seen:
            return
        seen.add(uid)
        out.append({"uid": uid, "title": title, "body": body})

    left_week = week_left_active(today)

    sched = _load_json_map(sched_raw)
    slist = sched.get(str(dow))
    if isinstance(slist, list):
        for idx, it in enumerate(slist):
            if not isinstance(it, dict):
                continue
            nm = _item_name(it)
            start = it.get("start")
            if not start or not nm:
                continue
            wt = it.get("weekType")
            if wt == "left" and not left_week:
                continue
            if wt == "right" and left_week:
                continue
            sm = to_mins(start)
            if sm is None:
                continue
            span = f"{start} – {it['end']}" if it.get("end") else start
            extra = f" · {str(it['room']).strip()}" if it.get("room") else ""
            for off in offsets:
                title = f"⏰ {start} — {nm}" if off == 0 else f"🔔 {nm}"
                body = _format_offset_when(off, span) + extra
                add(f"kun_s_{it.get('id', idx)}_{start}@{off}", sm - off, title, body)

    events = _load_json_map(events_raw)
    elist = events.get(dstr)
    if isinstance(elist, list):
        for idx, it in enumerate(elist):
            if not isinstance(it, dict):
                continue
            nm = _item_name(it)
            start = it.get("start")
            if not start or not nm:
                continue
            if it.get("done"):
                continue
            sm = to_mins(start)
            if sm is None:
                continue
            span = f"{start} – {it['end']}" if it.get("end") else start
            extra = f" · {str(it['room']).strip()}" if it.get("room") else ""
            for off in offsets:
                title = f"⏰ {start} — {nm}" if off == 0 else f"🔔 {nm}"
                body = _format_offset_when(off, span) + extra
                add(f"kun_e_{it.get('id', idx)}_{start}@{off}", sm - off, title, body)

    return out


_TABLE_READY = False


def ensure_table() -> None:
    global _TABLE_READY
    if _TABLE_READY:
        return
    from . import db

    db.execute(
        """
        CREATE TABLE IF NOT EXISTS kun_reminder_sent (
            uid TEXT PRIMARY KEY,
            sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    )
    _TABLE_READY = True


def due_triggers(now: datetime | None = None) -> list[dict[str, str]]:
    """`app_storage`dan o'qib, hali yuborilmagan tetiklanishlarni qaytaradi.

    Qaytarilgan har bir `uid` SHU chaqiruvda `kun_reminder_sent`ga yoziladi —
    xatolik bo'lib funksiya ikki marta chaqirilsa ham qayta yuborilmaydi.
    """
    from . import db
    from .owner import admin_owner_context

    ensure_table()
    now = now or now_uz()
    ctx = admin_owner_context()
    sched_raw = db.storage_value("kun_schedule_v1", None, ctx)
    events_raw = db.storage_value("kun_events_v1", None, ctx)
    prefs_raw = db.storage_value("yordamchi_notify_prefs_v1", None, ctx)

    candidates = collect_kun_triggers(now, sched_raw, events_raw, prefs_raw)
    if not candidates:
        return []

    fresh: list[dict[str, str]] = []
    with db.tx() as conn:
        for trig in candidates:
            res = conn.execute(
                text("INSERT INTO kun_reminder_sent (uid) VALUES (:uid) ON CONFLICT DO NOTHING"),
                {"uid": trig["uid"]},
            )
            if res.rowcount:
                fresh.append(trig)
    return fresh
