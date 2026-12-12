"""Yordamchi egasining kirish kodi va uning bcrypt xeshi."""
from __future__ import annotations

import re
from datetime import datetime

from sqlalchemy import text

from . import db
from .security import hash_password, verify_password

PIN_PATTERN = re.compile(r"[0-9]{6}")
LEGACY_CODE_LEN = 12


def ensure_table() -> None:
    db.execute(
        "CREATE TABLE IF NOT EXISTS auth_codes ("
        " id SERIAL PRIMARY KEY,"
        " code_hash TEXT NOT NULL,"
        " created_at TIMESTAMP NOT NULL DEFAULT NOW(),"
        " last_used_at TIMESTAMP"
        ")"
    )


def normalize(raw: str) -> str:
    """Kodni solishtirishga tayyorlaydi.

    Faqat AJRATGICHLAR olib tashlanadi (bo'shliq, chiziqcha, pastki
    chiziq) va katta harfga keltiriladi. Boshqa hech narsa o'chirilmaydi.

    Ilgari bu yerda alifboga kirmagan HAR QANDAY belgi tashlab
    yuborilardi. Tizim yasagan kod uchun bu zararsiz edi, lekin kodni
    egasi yozadigan bo'lgach xavfli: odam "MENING-KODIM-01" deb yozsa,
    O va 0 jimgina o'chib, kod umuman boshqa narsaga aylanardi.

    `set_code()` ham, `verify()` ham AYNAN shu funksiyadan o'tadi —
    ikkalasi bir xil qoidaga bo'ysunmasa, o'rnatilgan kodni keyin
    hech qachon tasdiqlab bo'lmasdi.
    """
    text = (raw or "").upper()
    return "".join(ch for ch in text if ch not in " -_\t")


def set_code(code: str) -> None:
    """Bitta yangi PINni atomik ravishda o‘rnatadi."""
    pin = (code or "").strip()
    if not PIN_PATTERN.fullmatch(pin):
        raise ValueError("Kirish kodi aniq 6 ta raqamdan iborat bo‘lishi kerak.")
    code_hash = hash_password(pin)
    ensure_table()
    with db.tx() as conn:
        conn.execute(text("LOCK TABLE auth_codes IN SHARE ROW EXCLUSIVE MODE"))
        conn.execute(text("DELETE FROM auth_codes"))
        conn.execute(text("INSERT INTO auth_codes (code_hash) VALUES (:h)"),
                     {"h": code_hash})


def clear_code() -> None:
    ensure_table()
    db.execute("DELETE FROM auth_codes")


def status() -> dict:
    """Kod bor-yo'qligi va sanalari. KODNING O'ZI hech qachon qaytarilmaydi."""
    ensure_table()
    row = db.fetch_one(
        "SELECT created_at, last_used_at FROM auth_codes ORDER BY id DESC LIMIT 1")
    if not row:
        return {"bor": False}
    return {
        "bor": True,
        "yaratilgan": _fmt(row["created_at"]),
        "oxirgi_ishlatilgan": _fmt(row["last_used_at"]),
    }


def verify(raw: str) -> bool:
    """Kod to'g'rimi. Kod o'rnatilmagan bo'lsa HAR DOIM False."""
    ensure_table()
    code = (raw or "").strip()
    if not PIN_PATTERN.fullmatch(code):
        # Avval o‘rnatilgan kod egasi PINni almashtirguncha ishlaydi.
        code = normalize(raw)
        if len(code) != LEGACY_CODE_LEN:
            return False

    row = db.fetch_one(
        "SELECT id, code_hash FROM auth_codes ORDER BY id DESC LIMIT 1")
    if not row:
        return False

    if not verify_password(code, row["code_hash"]):
        return False

    db.execute("UPDATE auth_codes SET last_used_at = NOW() WHERE id = :i",
               {"i": row["id"]})
    return True


def _fmt(value) -> str:
    if not value:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M")
    return str(value)
