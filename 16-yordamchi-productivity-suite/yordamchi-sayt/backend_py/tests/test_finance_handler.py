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
