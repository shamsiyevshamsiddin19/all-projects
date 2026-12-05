"""Hisob-kitob (shaxsiy moliya va @HUMOcardbot nazorati) API handlerlari.

Imkoniyatlar:
  - @HUMOcardbot (1-akkaunt) xabarlarini avtomatik yoki qo'lda tahlil qilib kiritish
  - Naqd pul va karta bo'yicha kirim/chiqimlarni qo'shish, tahrirlash, o'chirish
  - Har bir amalga kategoriya va izoh (nimaga sarflangan / nimadan kelgan) biriktirish
  - Oylik/umumiy statistika, karta va naqd balans, kategoriya ulushlari
  - Excel (.xlsx) hisobotini yuklab olish (tashqi kutubxonasiz toza OOXML)
"""

from __future__ import annotations

import hashlib
import io
import re
import zipfile
from datetime import datetime, timezone, timedelta
from typing import Any
from xml.sax.saxutils import escape as xml_esc

from fastapi import Request, Response

from .. import db, security
from ..config import settings
from ..errors import ApiError, success

UZ_TZ = timezone(timedelta(hours=5))

DEFAULT_CATEGORIES = {
    "expense": [
        "Ovqat",
        "Transport",
        "O'qish",
        "Uy va kommunal",
        "Kiyim",
        "Sog'liq",
        "Texnika",
        "Ko'ngilochar",
        "O'tkazma",
        "Boshqa",
    ],
    "income": [
        "Maosh",
        "Loyiha / Frilans",
        "Stipendiya",
        "Oila / Sovg'a",
        "Qarz qaytishi",
        "Keshbek",
        "Boshqa",
    ],
}

_TABLE_READY = False


def ensure_table() -> None:
    global _TABLE_READY
    if _TABLE_READY:
        return
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS finance_transactions (
            id BIGSERIAL PRIMARY KEY,
            user_email TEXT NOT NULL,
            kind VARCHAR(16) NOT NULL CHECK (kind IN ('income', 'expense')),
            method VARCHAR(16) NOT NULL CHECK (method IN ('card', 'cash')),
            amount BIGINT NOT NULL CHECK (amount > 0),
            balance_after BIGINT NULL,
            category TEXT NOT NULL DEFAULT 'Boshqa',
            note TEXT NOT NULL DEFAULT '',
            merchant TEXT NOT NULL DEFAULT '',
            card_last4 VARCHAR(8) NOT NULL DEFAULT '',
            source VARCHAR(16) NOT NULL DEFAULT 'manual',
            external_id TEXT NULL,
            occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    )
    db.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_finance_tx_ext
        ON finance_transactions (user_email, external_id)
        WHERE external_id IS NOT NULL
        """
    )
    db.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_finance_tx_user_date
        ON finance_transactions (user_email, occurred_at DESC)
        """
    )
    _TABLE_READY = True


def _user_email(request: Request) -> str:
    security.require_admin(request)
    user = getattr(request.state, "user", None)
    if isinstance(user, dict):
        em = user.get("email") or user.get("doktor_email")
        if em:
            return str(em).strip().lower()
    return "shamsiyevshamsiddin19@gmail.com"


def _parse_amount(raw: str) -> int | None:
    if not raw:
        return None
    s = raw.replace("\u00a0", " ").replace("*", "").replace("_", "").strip()
    m = re.search(r"([0-9][0-9\s.,]*)", s)
    if not m:
        return None
    num = m.group(1).strip().replace(" ", "")
    if re.search(r",[0-9]{1,2}$", num):
        # Yevropa / HUMO formati: 1.007.202,78 -> 1007202.78
        num = num.replace(".", "").replace(",", ".")
    elif num.count(".") > 1:
        num = num.replace(".", "")
    elif re.search(r"\.[0-9]{3}$", num) and "," not in num:
        num = num.replace(".", "")
    else:
        num = num.replace(",", "")
    try:
        val = round(float(num))
        return val if val > 0 else None
    except ValueError:
        return None


def describe_humo_merchant(merchant: str, kind: str) -> str:
    """@HUMOcardbot merchant kodlarini tushunarli o'zbekcha izohga aylantiradi."""
    m = (merchant or "").strip()
    if not m:
        return "Kartaga kirim" if kind == "income" else "Kartadan to'lov"
    low = m.lower()
    if "p2p" in low or "perevod" in low or "humo na uz" in low or "humo na tr" in low or "uzcard" in low:
        return "Kartadan kartaga pul tushumi" if kind == "income" else "Kartaga pul o'tkazmasi (P2P)"
    if "oplata qr" in low or "qr>" in low or "qr " in low:
        return "QR-kod orqali to'lov (Payme/Click)"
    if any(k in low for k in ("elektr", "het", "energo", "tok")):
        return "Elektr energiyasi (tok) to'lovi"
    if any(k in low for k in ("gaz", "hududgaz")):
        return "Tabiiy gaz to'lovi"
    if any(k in low for k in ("suv", "uzsuv")):
        return "Ichimlik suvi to'lovi"
    if any(k in low for k in ("kredit", "credit", "loan", "ipoteka", "rassroch")):
        return "Kredit / muddatli to'lov"
    if any(k in low for k in ("atto", "metro", "bus", "trans")):
        return "Jamoat transporti (ATTO)"
    if any(k in low for k in ("yandex", "taxi", "uber")):
        return "Taksi (Yandex)"
    if any(k in low for k in ("korzinka", "havas", "makro", "baraka", "market", "supermarket")):
        return f"Do'kon / oziq-ovqat ({m})"
    if any(k in low for k in ("evos", "oqtepa", "kfc", "burger", "cafe", "kafe", "osh", "restoran", "pizza")):
        return f"Ovqatlanish ({m})"
    if any(k in low for k in ("beeline", "ucell", "uzmobile", "mobiuz", "humans", "internet", "uztelecom")):
        return f"Aloqa / internet to'lovi ({m})"
    if any(k in low for k in ("atm", "cash", "bankomat", "nalich")):
        return "Bankomatdan naqd pul yechish"
    if any(k in low for k in ("aptek", "dorixona", "pharma", "clinic", "med")):
        return f"Dorixona / tibbiyot ({m})"
    if "payme" in low:
        return f"Payme orqali to'lov ({m})"
    if "click" in low:
        return f"Click orqali to'lov ({m})"
    if "uzum" in low:
        return f"Uzum orqali to'lov ({m})"
    return m


def parse_humo_message(text: str) -> dict[str, Any] | None:
    """@HUMOcardbot xabarini (o'zbekcha/ruscha) tuzilmali tranzaksiyaga aylantiradi."""
    if not text or not text.strip():
        return None
    t = re.sub(r"[*_`]+", "", text).strip()
    low = t.lower()

    # Yo'nalish (kirim yoki chiqim)
    is_income = bool(
        re.search(r"(➕|🟢|пополнени|зачислени|возврат|kirim|tushum|to'ldirish|qaytarish)", low)
    )
    is_expense = bool(
        re.search(r"(➖|🔴|оплата|списание|покупка|перевод|снятие|to'lov|chiqim|yechish|xarid)", low)
    )
    if not is_income and not is_expense:
        return None
    kind = "income" if (is_income and not is_expense) else "expense"

    # Asosiy summa (UZS / sum / so'm)
    amount: int | None = None
    for pat in (
        r"(?:➖|➕|🔴|🟢|💸|💵|сумм[аы]?|summa|miqdor)[^\n0-9]{0,20}([0-9][0-9\s.,]{0,20})\s*(?:uzs|sum|so['’`]?m|сўм)?",
        r"([0-9][0-9\s.,]{0,20})\s*(?:uzs|sum|so['’`]?m|сўм)",
    ):
        m = re.search(pat, t, flags=re.IGNORECASE)
        if m:
            amount = _parse_amount(m.group(1))
            if amount:
                break
    if not amount:
        return None

    # Qoldiq / balans
    balance_after: int | None = None
    bal_m = re.search(
        r"(?:💰|доступно|баланс|остаток|qoldiq|balans)[^\n0-9]{0,20}([0-9][0-9\s.,]{0,20})",
        t,
        flags=re.IGNORECASE,
    )
    if bal_m:
        balance_after = _parse_amount(bal_m.group(1))

    # Karta oxirgi 4 raqami
    card_last4 = ""
    card_m = re.search(r"(?:\*|•|x|X){1,4}\s*([0-9]{4})", text)
    if card_m:
        card_last4 = card_m.group(1)

    # Savdo nuqtasi / merchant
    merchant = ""
    merch_m = re.search(r"(?:📍|🏪|🏢|(?:место|joy|merchant|терминал)\s*:)\s*([^\n]+)", t, flags=re.IGNORECASE)
    if merch_m:
        merchant = merch_m.group(1).strip()[:120]

    # Sana va vaqt (19:42 05.12.2026 yoki 05.12.2026 19:42 yoki 2026-12-05 19:42)
    occurred_at = datetime.now(UZ_TZ)
    tm_dt_m = re.search(r"(\d{2}):(\d{2})[\s,]+(\d{2})[./-](\d{2})[./-](\d{4})", t)
    dt_m = re.search(r"(\d{2})[./-](\d{2})[./-](\d{4})[\s,T]+(\d{2}):(\d{2})", t)
    if tm_dt_m:
        try:
            hh, mm, d, mo, y = map(int, tm_dt_m.groups())
            occurred_at = datetime(y, mo, d, hh, mm, tzinfo=UZ_TZ)
        except ValueError:
            pass
    elif dt_m:
        try:
            d, mo, y, hh, mm = map(int, dt_m.groups())
            occurred_at = datetime(y, mo, d, hh, mm, tzinfo=UZ_TZ)
        except ValueError:
            pass
    else:
        iso_m = re.search(r"(\d{4})-(\d{2})-(\d{2})[\sT]+(\d{2}):(\d{2})", t)
        if iso_m:
            try:
                y, mo, d, hh, mm = map(int, iso_m.groups())
                occurred_at = datetime(y, mo, d, hh, mm, tzinfo=UZ_TZ)
            except ValueError:
                pass

    # Avtomatik kategoriya taxmini
    category = "Boshqa"
    if kind == "income":
        if any(k in low for k in ("cashback", "keshbek")):
            category = "Keshbek"
        elif any(k in low for k in ("salary", "maosh", "зарплат")):
            category = "Maosh"
        else:
            category = "Boshqa"
    else:
        if any(k in low for k in ("korzinka", "havas", "makro", "cafe", "kafe", "osh", "burger", "evos", "oqtepa", "food", "market")):
            category = "Ovqat"
        elif any(k in low for k in ("yandex", "taxi", "metro", "atto", "bus", "benzin", "ung")):
            category = "Transport"
        elif any(k in low for k in ("payme", "click", "uzum", "p2p", "перевод")):
            category = "O'tkazma"
        elif any(k in low for k in ("aptek", "dorixona", "clinic", "med")):
            category = "Sog'liq"

    ext_hash = hashlib.sha256(
        f"{kind}|{amount}|{card_last4}|{occurred_at.strftime('%Y-%m-%d %H:%M')}|{merchant}".encode("utf-8")
    ).hexdigest()[:24]

    return {
        "kind": kind,
        "method": "card",
        "amount": amount,
        "balance_after": balance_after,
        "category": category,
        "note": describe_humo_merchant(merchant, kind),
        "merchant": merchant,
        "card_last4": card_last4,
        "source": "humo",
        "external_id": f"humo:{ext_hash}",
        "occurred_at": occurred_at,
    }


def _serialize_tx(row: dict[str, Any]) -> dict[str, Any]:
    occ = row.get("occurred_at")
    if isinstance(occ, datetime):
        occ_uz = occ.astimezone(UZ_TZ)
        occ_iso = occ_uz.isoformat()
        occ_date = occ_uz.strftime("%Y-%m-%d")
        occ_time = occ_uz.strftime("%H:%M")
    else:
        occ_iso = str(occ or "")
        occ_date = occ_iso[:10]
        occ_time = occ_iso[11:16]
    return {
        "id": int(row["id"]),
        "kind": row["kind"],
        "method": row["method"],
        "amount": int(row["amount"]),
        "balance_after": int(row["balance_after"]) if row.get("balance_after") is not None else None,
        "category": row.get("category") or "Boshqa",
        "note": row.get("note") or "",
        "merchant": row.get("merchant") or "",
        "card_last4": row.get("card_last4") or "",
        "source": row.get("source") or "manual",
        "occurred_at": occ_iso,
        "date": occ_date,
        "time": occ_time,
    }


def _compute_summary(
    email: str,
    month: str,
    date_from: str = "",
    date_to: str = "",
) -> dict[str, Any]:
    all_rows = db.fetch_all(
        """
        SELECT kind, method, amount, balance_after, category, occurred_at
        FROM finance_transactions
        WHERE user_email = :email
        ORDER BY occurred_at DESC, id DESC
        """,
        {"email": email},
    )

    cur_ym = datetime.now(UZ_TZ).strftime("%Y-%m")
    today_key = datetime.now(UZ_TZ).strftime("%Y-%m-%d")
    cash_balance = 0
    card_net = 0
    latest_card_bal: int | None = None
    today_income = 0
    today_expense = 0
    month_income = 0
    month_expense = 0
    month_income_card = 0
    month_income_cash = 0
    month_expense_card = 0
    month_expense_cash = 0
    cat_expense: dict[str, int] = {}
    cat_income: dict[str, int] = {}
    daily: dict[str, dict[str, int]] = {}
    months_set: set[str] = set()

    for r in all_rows:
        amt = int(r["amount"])
        sign = 1 if r["kind"] == "income" else -1
        if r["method"] == "cash":
            cash_balance += sign * amt
        else:
            card_net += sign * amt
            if latest_card_bal is None and r.get("balance_after") is not None:
                latest_card_bal = int(r["balance_after"])

        occ = r.get("occurred_at")
        if isinstance(occ, datetime):
            occ_uz = occ.astimezone(UZ_TZ)
            ym = occ_uz.strftime("%Y-%m")
            day_key = occ_uz.strftime("%Y-%m-%d")
        else:
            s = str(occ or "")
            ym = s[:7]
            day_key = s[:10]

        if day_key == today_key:
            if r["kind"] == "income":
                today_income += amt
            else:
                today_expense += amt

        if ym:
            months_set.add(ym)

        # Yuqoridagi 4 ta karta doim joriy oy uchun hisoblanadi (filtrlar o'zgartirmaydi)
        if ym == cur_ym:
            cat = r.get("category") or "Boshqa"
            if r["kind"] == "income":
                month_income += amt
                if r["method"] == "card":
                    month_income_card += amt
                else:
                    month_income_cash += amt
                cat_income[cat] = cat_income.get(cat, 0) + amt
            else:
                month_expense += amt
                if r["method"] == "card":
                    month_expense_card += amt
                else:
                    month_expense_cash += amt
                cat_expense[cat] = cat_expense.get(cat, 0) + amt
            d_obj = daily.setdefault(day_key, {"date": day_key, "income": 0, "expense": 0})
            d_obj[r["kind"]] += amt

    card_balance = latest_card_bal if latest_card_bal is not None else card_net
    months_set.add(cur_ym)

    # Karta balansidagi tafovutlarni (bot xabar yubormagan amallarni) aniqlash
    # Bir daqiqada bir nechta to'lov bo'lganda (masalan 11:15 da 8 ta kredit to'lovi)
    # noto'g'ri tartibdan soxta tafovut chiqmasligi uchun daqiqa bo'yicha guruhlab tekshiramiz.
    discrepancies: list[dict[str, Any]] = []
    card_chrono = [r for r in reversed(all_rows) if r["method"] == "card"]
    minute_groups: list[tuple[str, list[dict[str, Any]]]] = []
    for r in card_chrono:
        occ = r.get("occurred_at")
        m_key = occ.astimezone(UZ_TZ).strftime("%Y-%m-%d %H:%M") if isinstance(occ, datetime) else str(occ or "")[:16]
        if minute_groups and minute_groups[-1][0] == m_key:
            minute_groups[-1][1].append(r)
        else:
            minute_groups.append((m_key, [r]))

    expected_bal: int | None = None
    for m_key, grp in minute_groups:
        # Bir daqiqa ichidagi chiqimlarni qoldiq kamayishi bo'yicha (haqiqiy ketma-ketlikda) tartiblaymiz
        grp_bals = [int(x["balance_after"]) for x in grp if x.get("balance_after") is not None]
        net_delta = sum((1 if x["kind"] == "income" else -1) * int(x["amount"]) for x in grp)
        end_bal = (min(grp_bals) if net_delta <= 0 else max(grp_bals)) if grp_bals else None
        if expected_bal is None:
            if end_bal is not None:
                expected_bal = end_bal
            continue
        expected_bal += net_delta
        if end_bal is not None:
            diff = end_bal - expected_bal
            if abs(diff) >= 100:
                discrepancies.append({
                    "date": m_key[:10],
                    "kind": "income" if diff > 0 else "expense",
                    "amount": abs(diff),
                    "expected": expected_bal,
                    "actual": end_bal,
                })
            expected_bal = end_bal
    if expected_bal is not None:
        card_balance = expected_bal

    exp_cats = sorted(
        [{"category": k, "amount": v, "pct": round(v * 100 / month_expense, 1) if month_expense else 0}
         for k, v in cat_expense.items()],
        key=lambda x: x["amount"],
        reverse=True,
    )
    inc_cats = sorted(
        [{"category": k, "amount": v, "pct": round(v * 100 / month_income, 1) if month_income else 0}
         for k, v in cat_income.items()],
        key=lambda x: x["amount"],
        reverse=True,
    )
    daily_list = sorted(daily.values(), key=lambda x: x["date"])[-14:]

    return {
        "card_balance": card_balance,
        "cash_balance": cash_balance,
        "total_balance": card_balance + cash_balance,
        "today_income": today_income,
        "today_expense": today_expense,
        "today_net": today_income - today_expense,
        "month_income": month_income,
        "month_income_card": month_income_card,
        "month_income_cash": month_income_cash,
        "month_expense": month_expense,
        "month_expense_card": month_expense_card,
        "month_expense_cash": month_expense_cash,
        "month_net": month_income - month_expense,
        "expense_by_category": exp_cats,
        "income_by_category": inc_cats,
        "daily": daily_list,
        "months": sorted(months_set, reverse=True),
        "discrepancies": discrepancies[-3:],
    }


def list_transactions(request: Request, q: dict[str, str]):
    ensure_table()
    email = _user_email(request)
    date_from = (q.get("date_from") or "").strip()
    date_to = (q.get("date_to") or "").strip()
    month = (q.get("month") or ("" if (date_from or date_to) else datetime.now(UZ_TZ).strftime("%Y-%m"))).strip()
    kind = (q.get("kind") or "").strip()
    method = (q.get("method") or "").strip()
    category = (q.get("category") or "").strip()
    search = (q.get("q") or "").strip()

    where = ["user_email = :email"]
    params: dict[str, Any] = {"email": email}
    if date_from and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_from):
        where.append("to_char(occurred_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD') >= :date_from")
        params["date_from"] = date_from
    if date_to and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_to):
        where.append("to_char(occurred_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD') <= :date_to")
        params["date_to"] = date_to
    if not date_from and not date_to and month and month != "all" and re.fullmatch(r"\d{4}-\d{2}", month):
        where.append("to_char(occurred_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM') = :month")
        params["month"] = month
    if kind in ("income", "expense"):
        where.append("kind = :kind")
        params["kind"] = kind
    if method in ("card", "cash"):
        where.append("method = :method")
        params["method"] = method
    if category:
        where.append("category = :category")
        params["category"] = category
    if search:
        where.append("(note ILIKE :search OR merchant ILIKE :search OR category ILIKE :search)")
        params["search"] = f"%{search}%"

    rows = db.fetch_all(
        f"""
        SELECT id, kind, method, amount, balance_after, category, note, merchant, card_last4, source, occurred_at
        FROM finance_transactions
        WHERE {' AND '.join(where)}
        ORDER BY occurred_at DESC, id DESC
        LIMIT 500
        """,
        params,
    )
    cat_rows = db.fetch_all(
        "SELECT DISTINCT kind, category FROM finance_transactions WHERE user_email = :email",
        {"email": email},
    )
    merged_cats = {
        "expense": list(DEFAULT_CATEGORIES["expense"]),
        "income": list(DEFAULT_CATEGORIES["income"]),
    }
    for cr in cat_rows:
        ck = cr.get("kind")
        cn = (cr.get("category") or "").strip()
        if ck in merged_cats and cn and cn not in merged_cats[ck]:
            idx = merged_cats[ck].index("Boshqa") if "Boshqa" in merged_cats[ck] else len(merged_cats[ck])
            merged_cats[ck].insert(idx, cn)

    return success({
        "items": [_serialize_tx(r) for r in rows],
        "summary": _compute_summary(email, month, date_from, date_to),
        "categories": merged_cats,
        "month": month,
        "date_from": date_from,
        "date_to": date_to,
    })


def add_transaction(request: Request, body: dict[str, Any]):
    ensure_table()
    email = _user_email(request)
    kind = str(body.get("kind") or "").strip()
    method = str(body.get("method") or "cash").strip()
    if kind not in ("income", "expense"):
        raise ApiError("Amal turi noto'g'ri (income yoki expense).", 400)
    if method not in ("card", "cash"):
        raise ApiError("To'lov usuli noto'g'ri (card yoki cash).", 400)

    amount = _parse_amount(str(body.get("amount") or ""))
    if not amount:
        raise ApiError("Summa musbat son bo'lishi kerak.", 400)

    category = str(body.get("category") or "Boshqa").strip()[:60] or "Boshqa"
    note = str(body.get("note") or "").strip()[:300]
    occ_raw = str(body.get("occurred_at") or "").strip()
    occurred_at = datetime.now(UZ_TZ)
    if occ_raw:
        try:
            parsed = datetime.fromisoformat(occ_raw.replace("Z", "+00:00"))
            occurred_at = parsed if parsed.tzinfo else parsed.replace(tzinfo=UZ_TZ)
        except ValueError:
            pass

    row = db.execute_returning(
        """
        INSERT INTO finance_transactions
            (user_email, kind, method, amount, category, note, source, occurred_at)
        VALUES
            (:email, :kind, :method, :amount, :category, :note, 'manual', :occurred_at)
        RETURNING id, kind, method, amount, balance_after, category, note, merchant, card_last4, source, occurred_at
        """,
        {
            "email": email,
            "kind": kind,
            "method": method,
            "amount": amount,
            "category": category,
            "note": note,
            "occurred_at": occurred_at,
        },
    )
    return success({"item": _serialize_tx(row)})


def update_transaction(request: Request, body: dict[str, Any]):
    ensure_table()
    email = _user_email(request)
    tx_id = int(body.get("id") or 0)
    if tx_id <= 0:
        raise ApiError("Tranzaksiya ID noto'g'ri.", 400)

    existing = db.fetch_one(
        "SELECT id, kind, method, amount, category, note FROM finance_transactions WHERE id = :id AND user_email = :email",
        {"id": tx_id, "email": email},
    )
    if not existing:
        raise ApiError("Tranzaksiya topilmadi.", 404)

    kind = str(body.get("kind") or existing["kind"]).strip()
    method = str(body.get("method") or existing["method"]).strip()
    if kind not in ("income", "expense") or method not in ("card", "cash"):
        raise ApiError("Amal turi yoki usuli noto'g'ri.", 400)

    amount = _parse_amount(str(body.get("amount"))) if body.get("amount") is not None else int(existing["amount"])
    if not amount:
        raise ApiError("Summa musbat son bo'lishi kerak.", 400)

    category = str(body.get("category") if body.get("category") is not None else existing["category"]).strip()[:60] or "Boshqa"
    note = str(body.get("note") if body.get("note") is not None else existing["note"]).strip()[:300]

    row = db.execute_returning(
        """
        UPDATE finance_transactions
        SET kind = :kind, method = :method, amount = :amount, category = :category, note = :note
        WHERE id = :id AND user_email = :email
        RETURNING id, kind, method, amount, balance_after, category, note, merchant, card_last4, source, occurred_at
        """,
        {
            "id": tx_id,
            "email": email,
            "kind": kind,
            "method": method,
            "amount": amount,
            "category": category,
            "note": note,
        },
    )
    return success({"item": _serialize_tx(row)})


def delete_transaction(request: Request, body: dict[str, Any]):
    ensure_table()
    email = _user_email(request)
    tx_id = int(body.get("id") or 0)
    if tx_id <= 0:
        raise ApiError("Tranzaksiya ID noto'g'ri.", 400)
    existing = db.fetch_one(
        "SELECT id, source FROM finance_transactions WHERE id = :id AND user_email = :email",
        {"id": tx_id, "email": email},
    )
    if not existing:
        raise ApiError("Tranzaksiya topilmadi.", 404)
    if existing.get("source") == "humo":
        raise ApiError("@HUMOcardbot dan olingan amalni o'chirib bo'lmaydi.", 403)
    db.execute(
        "DELETE FROM finance_transactions WHERE id = :id AND user_email = :email",
        {"id": tx_id, "email": email},
    )
    return success({"deleted": tx_id})


def import_humo(request: Request, body: dict[str, Any]):
    """@HUMOcardbot xabarini tahlil qilib bazaga saqlaydi (admin yoki userbot tokeni bilan)."""
    ensure_table()
    header_tok = (request.headers.get("X-Userbot-Auth") or "").strip()
    expected_tok = (settings.USERBOT_AUTH_TOKEN or "").strip()
    if header_tok and expected_tok and header_tok == expected_tok:
        email = str(body.get("user_email") or "shamsiyevshamsiddin19@gmail.com").strip().lower()
    else:
        email = _user_email(request)

    raw_messages = body.get("messages")
    if isinstance(raw_messages, list):
        texts = [str(m) for m in raw_messages if str(m).strip()]
    else:
        raw_text = str(body.get("text") or "").strip()
        texts = [p.strip() for p in re.split(r"\n{2,}|---+", raw_text) if p.strip()]

    if not texts:
        raise ApiError("@HUMOcardbot xabari bo'sh.", 400)

    imported = 0
    skipped = 0
    for txt in texts:
        parsed = parse_humo_message(txt)
        if not parsed:
            skipped += 1
            continue
        res = db.execute(
            """
            INSERT INTO finance_transactions
                (user_email, kind, method, amount, balance_after, category, note, merchant, card_last4, source, external_id, occurred_at)
            VALUES
                (:email, :kind, :method, :amount, :balance_after, :category, :note, :merchant, :card_last4, 'humo', :external_id, :occurred_at)
            ON CONFLICT (user_email, external_id) WHERE external_id IS NOT NULL DO NOTHING
            """,
            {"email": email, **parsed},
        )
        if res:
            imported += 1
        else:
            skipped += 1

    return success({"imported": imported, "skipped": skipped})


def _col_letter(idx: int) -> str:
    res = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _sheet_xml(rows: list[list[Any]]) -> str:
    out = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>',
    ]
    for r_idx, row in enumerate(rows, start=1):
        out.append(f'<row r="{r_idx}">')
        for c_idx, val in enumerate(row):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                out.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                s = xml_esc(str(val if val is not None else ""))
                out.append(f'<c r="{ref}" t="inlineStr"><is><t>{s}</t></is></c>')
        out.append("</row>")
    out.append("</sheetData></worksheet>")
    return "".join(out)


def build_xlsx(items: list[dict[str, Any]], summary: dict[str, Any], month_label: str) -> bytes:
    """Tashqi kutubxonasiz haqiqiy Excel (.xlsx) fayl yaratadi."""
    tx_rows: list[list[Any]] = [
        ["Sana", "Vaqt", "Turi", "Usul", "Summa (UZS)", "Kategoriya", "Izoh", "Karta", "Manba"],
    ]
    for it in items:
        tx_rows.append([
            it["date"],
            it["time"],
            "Kirim" if it["kind"] == "income" else "Chiqim",
            "Karta" if it["method"] == "card" else "Naqd",
            it["amount"] if it["kind"] == "income" else -it["amount"],
            it["category"],
            it["note"] or it["merchant"],
            ("*" + it["card_last4"]) if it["card_last4"] else "",
            "@HUMOcardbot" if it["source"] == "humo" else "Qo'lda",
        ])

    sum_rows: list[list[Any]] = [
        ["Hisob-kitob hisoboti", month_label],
        [],
        ["Ko'rsatkich", "Qiymat (UZS)"],
        ["Umumiy balans", summary["total_balance"]],
        ["Karta balansi", summary["card_balance"]],
        ["Naqd pul", summary["cash_balance"]],
        ["Jami kirim", summary["month_income"]],
        ["Jami chiqim", summary["month_expense"]],
        ["Sof qoldiq", summary["month_net"]],
        [],
        ["Chiqim kategoriyasi", "Summa (UZS)", "Ulush (%)"],
    ]
    for c in summary.get("expense_by_category", []):
        sum_rows.append([c["category"], c["amount"], c["pct"]])

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>",
        )
        zf.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            "<sheets>"
            '<sheet name="Amallar" sheetId="1" r:id="rId1"/>'
            '<sheet name="Statistika" sheetId="2" r:id="rId2"/>'
            "</sheets></workbook>",
        )
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
            "</Relationships>",
        )
        zf.writestr("xl/worksheets/sheet1.xml", _sheet_xml(tx_rows))
        zf.writestr("xl/worksheets/sheet2.xml", _sheet_xml(sum_rows))
    return buf.getvalue()


def export_xlsx(request: Request, q: dict[str, str]) -> Response:
    ensure_table()
    email = _user_email(request)
    date_from = (q.get("date_from") or "").strip()
    date_to = (q.get("date_to") or "").strip()
    month = (q.get("month") or ("" if (date_from or date_to) else datetime.now(UZ_TZ).strftime("%Y-%m"))).strip()
    where = ["user_email = :email"]
    params: dict[str, Any] = {"email": email}
    if date_from and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_from):
        where.append("to_char(occurred_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD') >= :date_from")
        params["date_from"] = date_from
    if date_to and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_to):
        where.append("to_char(occurred_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD') <= :date_to")
        params["date_to"] = date_to
    if not date_from and not date_to and month and month != "all" and re.fullmatch(r"\d{4}-\d{2}", month):
        where.append("to_char(occurred_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM') = :month")
        params["month"] = month
    rows = db.fetch_all(
        f"""
        SELECT id, kind, method, amount, balance_after, category, note, merchant, card_last4, source, occurred_at
        FROM finance_transactions
        WHERE {' AND '.join(where)}
        ORDER BY occurred_at DESC, id DESC
        """,
        params,
    )
    items = [_serialize_tx(r) for r in rows]
    summary = _compute_summary(email, month, date_from, date_to)
    label = f"{date_from}..{date_to}" if (date_from or date_to) else (month or "all")
    xlsx_bytes = build_xlsx(items, summary, label)
    safe_label = re.sub(r"[^0-9a-zA-Z_-]", "_", label) or "all"
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="hisob-kitob-{safe_label}.xlsx"'},
    )
