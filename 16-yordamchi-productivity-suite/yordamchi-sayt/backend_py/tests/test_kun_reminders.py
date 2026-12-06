"""Kun hisobi server-push eslatma hisob-kitobi (`app.kun_reminders`) testlari.

`notify.js::collectDayTriggers()` ning "1) KUN HISOBI" blokiga sodiq port —
har bir test shu JS mantiqning bitta aniq xulq-atvorini tasdiqlaydi. Bazaga
ulanish shart emas (`due_triggers()` DB chaqiradi — bu yerda sinalmaydi,
loyihadagi boshqa testlar bilan bir xil konventsiya), faqat pure function
`collect_kun_triggers()` sinaladi.
"""

from __future__ import annotations

import json
from datetime import datetime

from app import kun_reminders as kr
from app.kun_reminders import UZ_TZ, collect_kun_triggers, week_left_active


def _dt(y, m, d, hh, mm):
    return datetime(y, m, d, hh, mm, tzinfo=UZ_TZ)


def test_week_left_active_matches_reference_anchor():
    # `kun.js::REF_WEEK_START` / `notify.js`dagi langar — 2026-03-17 chap hafta.
    assert week_left_active(kr.REF_WEEK_START) is True
    assert week_left_active(kr.REF_WEEK_START.replace(day=24)) is False
    assert week_left_active(kr.REF_WEEK_START.replace(day=31)) is True


def test_fires_exactly_at_offset_minute():
    sched = json.dumps({"1": [{"start": "09:00", "subject": "Matematika"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [15]})
    # Dushanba (2026-03-16 — REF_WEEK_START dan oldingi hafta, isoweekday=1).
    now = _dt(2026, 3, 16, 8, 45)
    out = collect_kun_triggers(now, sched, None, prefs)
    assert len(out) == 1
    assert "Matematika" in out[0]["title"]
    assert out[0]["uid"].startswith("2026-03-16|kun_s_0_09:00@15")


def test_does_not_fire_on_other_minutes():
    # offset=0 har doim qo'shiladi (alohida testda tekshirilgan), shuning
    # uchun bu yerda 09:00ning o'zi emas, faqat 15-daqiqalik offsetdan
    # boshqa daqiqalar tekshiriladi.
    sched = json.dumps({"1": [{"start": "09:00", "subject": "Matematika"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [15]})
    for hh, mm in [(8, 44), (8, 46)]:
        now = _dt(2026, 3, 16, hh, mm)
        assert collect_kun_triggers(now, sched, None, prefs) == []


def test_offset_zero_always_included_even_if_not_configured():
    sched = json.dumps({"1": [{"start": "09:00", "subject": "Matematika"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [15]})
    now = _dt(2026, 3, 16, 9, 0)
    out = collect_kun_triggers(now, sched, None, prefs)
    assert len(out) == 1
    assert out[0]["title"].startswith("⏰")


def test_week_type_left_skipped_on_right_week():
    # REF_WEEK_START (2026-03-17) o'zi "chap hafta"; REF bilan bir xil
    # hafta-dushanbasi 2026-03-23 ham chap (diff_weeks=0), REF dan oldingi
    # hafta-dushanbasi 2026-03-16 o'ng hafta (diff_weeks=-1).
    sched = json.dumps({"1": [{"start": "10:00", "subject": "Faqat chap hafta", "weekType": "left"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [0]})
    assert collect_kun_triggers(_dt(2026, 3, 16, 10, 0), sched, None, prefs) == []
    assert collect_kun_triggers(_dt(2026, 3, 23, 10, 0), sched, None, prefs) != []


def test_done_event_is_skipped():
    events = json.dumps({"2026-03-16": [{"start": "11:00", "subject": "Uchrashuv", "done": True}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [0]})
    assert collect_kun_triggers(_dt(2026, 3, 16, 11, 0), None, events, prefs) == []


def test_event_fires_like_schedule_item():
    events = json.dumps({"2026-03-16": [{"start": "11:00", "subject": "Uchrashuv"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [0]})
    out = collect_kun_triggers(_dt(2026, 3, 16, 11, 0), None, events, prefs)
    assert len(out) == 1
    assert out[0]["uid"].startswith("2026-03-16|kun_e_0_11:00@0")


def test_kun_auto_disabled_returns_nothing():
    sched = json.dumps({"1": [{"start": "09:00", "subject": "Matematika"}]})
    prefs = json.dumps({"kunAuto": False, "offsets": [0]})
    assert collect_kun_triggers(_dt(2026, 3, 16, 9, 0), sched, None, prefs) == []


def test_missing_prefs_use_defaults():
    sched = json.dumps({"1": [{"start": "09:00", "subject": "Matematika"}]})
    # prefs=None -> standart offsets [15, 0] ishlatiladi (`notify.js::defaultPrefs()`).
    assert collect_kun_triggers(_dt(2026, 3, 16, 8, 45), sched, None, None) != []
    assert collect_kun_triggers(_dt(2026, 3, 16, 9, 0), sched, None, None) != []


def test_negative_fire_minute_before_midnight_is_dropped():
    # start=00:15, offset=30 -> fireMin = -15. JS'dagi `addTrig` ham buni
    # tashlab yuboradi (oldingi kunga o'tmaydi) — bu MAVJUD chegara, port
    # aynan shu xulq-atvorni saqlaydi, yangi "tuzatish" emas.
    sched = json.dumps({"1": [{"start": "00:15", "subject": "Erta band"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [30]})
    assert collect_kun_triggers(_dt(2026, 3, 16, 23, 45), sched, None, prefs) == []


def test_no_name_or_no_start_is_ignored():
    sched = json.dumps({"1": [{"start": "09:00"}, {"subject": "Nom bor, vaqt yo'q"}]})
    prefs = json.dumps({"kunAuto": True, "offsets": [0]})
    assert collect_kun_triggers(_dt(2026, 3, 16, 9, 0), sched, None, prefs) == []


def test_duplicate_uid_within_same_call_collapsed():
    # Bir xil start+offset ikki marta hisoblanmasin (seenKeys naqshi).
    sched = json.dumps({"1": [
        {"start": "09:00", "subject": "A", "id": "x"},
        {"start": "09:00", "subject": "B", "id": "x"},
    ]})
    prefs = json.dumps({"kunAuto": True, "offsets": [0]})
    out = collect_kun_triggers(_dt(2026, 3, 16, 9, 0), sched, None, prefs)
    assert len(out) == 1
