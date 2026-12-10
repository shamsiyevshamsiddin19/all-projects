"""Hisob-kitob handler va @HUMOcardbot parser testlari."""

from __future__ import annotations

import io
import zipfile

from app.handlers import finance


def test_parse_humo_expense_uzbek():
    msg = (
        "🔴 To'lov\n"
        "➖ 45 500.00 UZS\n"
        "📍 KORZINKA CHILONZOR\n"
        "💳 HUMOCARD *4821\n"
        "💰 1 250 000.00 UZS\n"
        "🕒 05.12.2026 14:20"
    )
    parsed = finance.parse_humo_message(msg)
    assert parsed is not None
    assert parsed["kind"] == "expense"
    assert parsed["method"] == "card"
    assert parsed["amount"] == 45500
    assert parsed["balance_after"] == 1250000
    assert parsed["card_last4"] == "4821"
    assert parsed["category"] == "Ovqat"
    assert "KORZINKA" in parsed["merchant"]


def test_parse_humo_income_russian():
    msg = (
        "🟢 Пополнение\n"
        "➕ 2 500 000 UZS\n"
        "💳 *4821\n"
        "Доступно: 3 750 000 UZS\n"
        "05.12.2026 09:00"
    )
    parsed = finance.parse_humo_message(msg)
    assert parsed is not None
    assert parsed["kind"] == "income"
    assert parsed["amount"] == 2500000
    assert parsed["balance_after"] == 3750000
    assert parsed["card_last4"] == "4821"


def test_parse_humo_real_markdown_format():
    msg = (
        "💸 **To'lov**\n"
        "➖ **2.020,00 UZS**\n"
        "📍 __PAYME OPLATA QR>TASH__\n"
        "💳 HUMOCARD *3684\n"
        "🕓 19:42 05.12.2026\n"
        "💰 **1.007.202,78 UZS**"
    )
    parsed = finance.parse_humo_message(msg)
    assert parsed is not None
    assert parsed["kind"] == "expense"
    assert parsed["amount"] == 2020
    assert parsed["balance_after"] == 1007203
    assert parsed["card_last4"] == "3684"
    assert parsed["merchant"] == "PAYME OPLATA QR>TASH"
    assert parsed["occurred_at"].strftime("%Y-%m-%d %H:%M") == "2026-12-05 19:42"


def test_build_xlsx_valid_zip():
    items = [
        {
            "date": "2026-12-05",
            "time": "14:20",
            "kind": "expense",
            "method": "card",
            "amount": 45500,
            "category": "Ovqat",
            "note": "Tushlik",
            "merchant": "KORZINKA",
            "card_last4": "4821",
            "source": "humo",
        }
    ]
    summary = {
        "total_balance": 1500000,
        "card_balance": 1250000,
        "cash_balance": 250000,
        "month_income": 2500000,
        "month_expense": 45500,
        "month_net": 2454500,
        "expense_by_category": [{"category": "Ovqat", "amount": 45500, "pct": 100.0}],
    }
    raw = finance.build_xlsx(items, summary, "2026-12")
    with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
        names = set(zf.namelist())
        assert "xl/workbook.xml" in names
        assert "xl/worksheets/sheet1.xml" in names
        assert "xl/worksheets/sheet2.xml" in names
        s1 = zf.read("xl/worksheets/sheet1.xml").decode("utf-8")
        assert "Tushlik" in s1
        assert "-45500" in s1


def _mk_row(
    idx: int,
    occurred_at: str,
    kind: str,
    amount: int,
    *,
    method: str = "card",
    balance_after: int | None = None,
    card_last4: str = "3684",
    category: str = "Ovqat",
    is_transfer: bool = False,
):
    from datetime import datetime
    return {
        "id": idx,
        "kind": kind,
        "method": method,
        "amount": amount,
        "balance_after": balance_after,
        "category": category,
        "note": "",
        "merchant": "",
        "card_last4": card_last4,
        "source": "humo" if balance_after is not None else "manual",
        "is_transfer": is_transfer,
        "occurred_at": datetime.fromisoformat(occurred_at),
    }


def test_same_minute_mixed_income_and_expense_no_false_discrepancy():
    """#1: 1000 -> +500 (1500) -> -200 (1300) bir daqiqada: yakuniy qoldiq 1300, tafovut 0."""
    # all_rows DESC tartibda (eng yangisi birinchi)
    rows_desc = [
        _mk_row(3, "2026-12-05T10:05:00+05:00", "expense", 200, balance_after=1300),
        _mk_row(2, "2026-12-05T10:05:00+05:00", "income", 500, balance_after=1500),
        _mk_row(1, "2026-12-05T10:00:00+05:00", "income", 1000, balance_after=1000),
    ]
    total_card, per_card, disc = finance._reconcile_cards(rows_desc)
    assert total_card == 1300
    assert per_card["3684"] == 1300
    assert disc == []


def test_multiple_cards_reconciled_independently():
    """#2: Ikki karta qoldiqlari aralashmasligi kerak (*3684=1000, *1234=500 -> jami 1500, 0 tafovut)."""
    rows_desc = [
        _mk_row(2, "2026-12-05T10:10:00+05:00", "income", 500, balance_after=500, card_last4="1234"),
        _mk_row(1, "2026-12-05T10:00:00+05:00", "income", 1000, balance_after=1000, card_last4="3684"),
    ]
    total_card, per_card, disc = finance._reconcile_cards(rows_desc)
    assert total_card == 1500
    assert per_card["3684"] == 1000
    assert per_card["1234"] == 500
    assert disc == []


def test_discrepancy_carries_occurred_at_and_card_last4():
    """#3: Tafovut aniq vaqt (`occurred_at`) va `card_last4` ni o'z ichiga oladi."""
    rows_desc = [
        _mk_row(2, "2026-12-04T15:30:00+05:00", "expense", 10000, balance_after=80000, card_last4="4821"),
        _mk_row(1, "2026-12-04T10:00:00+05:00", "income", 100000, balance_after=100000, card_last4="4821"),
    ]
    _, _, disc = finance._reconcile_cards(rows_desc)
    assert len(disc) == 1
    assert disc[0]["kind"] == "expense"
    assert disc[0]["amount"] == 10000
    assert disc[0]["occurred_at"] == "2026-12-04T15:30:00+05:00"
    assert disc[0]["card_last4"] == "4821"


def test_internal_transfer_excluded_from_income_expense_stats():
    """#4: O'z hisoblar orasidagi o'tkazma balansni o'zgartiradi, ammo kirim/chiqim hisobotini shishirmaydi."""
    rows_desc = [
        _mk_row(3, "2026-12-05T12:00:00+05:00", "income", 100000, method="cash", is_transfer=True, category="O'tkazma"),
        _mk_row(2, "2026-12-05T12:00:00+05:00", "expense", 100000, method="card", balance_after=400000, is_transfer=True, category="O'tkazma"),
        _mk_row(1, "2026-12-05T09:00:00+05:00", "income", 500000, method="card", balance_after=500000, category="Maosh"),
    ]
    s = finance._summarize_rows(rows_desc, date_from="2026-12-01", date_to="2026-12-31", fixed_current_month=False)
    assert s["card_balance"] == 400000
    assert s["cash_balance"] == 100000
    assert s["total_balance"] == 500000
    assert s["month_income"] == 500000
    assert s["month_expense"] == 0


def test_humo_same_minute_identical_payments_distinct_external_id():
    """#5: Bir daqiqada bir xil summa/joydagi 2 ta to'lov har xil qoldiq bilan har xil external_id oladi."""
    msg1 = (
        "🔴 To'lov\n➖ 5 000.00 UZS\n📍 KORZINKA\n💳 HUMOCARD *3684\n"
        "💰 95 000.00 UZS\n🕒 05.12.2026 14:20"
    )
    msg2 = (
        "🔴 To'lov\n➖ 5 000.00 UZS\n📍 KORZINKA\n💳 HUMOCARD *3684\n"
        "💰 90 000.00 UZS\n🕒 05.12.2026 14:20"
    )
    p1 = finance.parse_humo_message(msg1)
    p2 = finance.parse_humo_message(msg2)
    assert p1 is not None and p2 is not None
    assert p1["external_id"] != p2["external_id"]


def test_humo_zero_balance_preserved_and_decimal_rounding():
    """#6: 0,00 UZS qoldiq None bo'lib yo'qolmaydi; 500.99 Decimal orqali 501 bo'ladi."""
    msg = (
        "🔴 To'lov\n➖ 500,99 UZS\n📍 MAGAZIN\n💳 HUMOCARD *3684\n"
        "💰 0,00 UZS\n🕒 05.12.2026 15:00"
    )
    parsed = finance.parse_humo_message(msg)
    assert parsed is not None
    assert parsed["amount"] == 501
    assert parsed["balance_after"] == 0


def test_summary_matches_custom_range_for_excel_and_counts_all_active_days():
    """#8 va #9: fixed_current_month=False tanlangan davrga mos keladi; 20 ta faol kun 14 bilan cheklanmaydi."""
    rows_desc = []
    for day in range(20, 0, -1):
        rows_desc.append(
            _mk_row(day, f"2026-11-{day:02d}T12:00:00+05:00", "expense", 100000, method="cash")
        )
    # To'liq oy (20 kun)
    full = finance._summarize_rows(rows_desc, date_from="2026-11-01", date_to="2026-11-30", fixed_current_month=False)
    assert full["month_expense"] == 2_000_000
    assert full["month_active_days"] == 20
    assert len(full["daily"]) == 14  # grafik 14 kun bilan cheklangan, lekin o'rtacha 20 kunga bo'linadi

    # Faqat 1 kunlik davr (masalan Kecha -> Excel)
    one_day = finance._summarize_rows(rows_desc, date_from="2026-11-19", date_to="2026-11-19", fixed_current_month=False)
    assert one_day["month_expense"] == 100000
    assert one_day["month_active_days"] == 1



def test_monthly_report_keeps_qr_and_transfers_separate():
    from datetime import date

    period = finance._month_report_period("2026-12", date(2026, 12, 10))
    rows = [
        _mk_row(9, "2026-12-11T10:00:00+05:00", "expense", 99_000),
        {**_mk_row(8, "2026-12-10T10:00:00+05:00", "expense", 11_000, category="O'tkazma"),
         "merchant": "PAYME OPLATA QR>TASH", "source": "humo"},
        {**_mk_row(7, "2026-12-09T10:00:00+05:00", "expense", 5_000),
         "merchant": "P2P HUMO", "source": "humo"},
        _mk_row(6, "2026-12-08T10:00:00+05:00", "income", 7_000, method="cash", is_transfer=True),
        _mk_row(5, "2026-12-08T10:00:00+05:00", "expense", 7_000, is_transfer=True),
        {**_mk_row(4, "2026-12-07T10:00:00+05:00", "expense", 3_000, category="O'tkazma"),
         "merchant": "PAYME MOBILE", "source": "humo"},
        _mk_row(3, "2026-12-01T10:00:00+05:00", "income", 50_000, method="cash"),
        _mk_row(2, "2026-11-11T10:00:00+05:00", "expense", 9_000),
        _mk_row(1, "2026-11-10T10:00:00+05:00", "expense", 10_000),
    ]
    summary = finance._summarize_rows(rows, report_period=period)
    assert summary["month_income"] == 50_000
    assert summary["month_expense"] == 19_000
    assert summary["month_net"] == 31_000
    assert summary["previous_period"] == {"income": 0, "expense": 10_000, "net": -10_000, "count": 1}
    assert len(summary["daily"]) == 10
    assert summary["daily"][1] == {"date": "2026-12-02", "income": 0, "expense": 0}
    assert sum(day["expense"] for day in summary["daily"]) == summary["month_expense"]
    assert summary["channels"] == {
        "qr": {"income": 0, "expense": 11_000, "count": 1},
        "external_transfer": {"income": 0, "expense": 5_000, "count": 1},
        "internal_transfer": {"income": 7_000, "expense": 7_000, "count": 2},
        "other": {"income": 50_000, "expense": 3_000, "count": 2},
    }
    assert summary["expense_by_category"][0]["category"] == "QR to'lovi"
    assert finance._month_report_period("2024-02", date(2026, 12, 10))["end"] == "2024-02-29"
