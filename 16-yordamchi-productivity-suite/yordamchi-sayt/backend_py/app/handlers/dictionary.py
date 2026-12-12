"""Lug'at (dictionary), xatolar, English/Russian sozlamalari, save_state."""

from __future__ import annotations

import json

from fastapi import Request
from sqlalchemy import text

from .. import db
from ..errors import ApiError, success
from ..owner import global_context, owner_context
from ..security import require_admin
from .common import s, to_int


ALLOWED_DICT_LANGS = {"english", "russian"}


def _clean_dict_lang(value) -> str:
    lang = s(value).lower()
    return lang if lang in ALLOWED_DICT_LANGS else "russian"


def _get_dict_order(lang: str) -> list[str]:
    raw = db.storage_value("dict_category_order_" + lang, "[]", global_context())
    try:
        decoded = json.loads(raw or "[]")
    except (ValueError, TypeError):
        return []
    if not isinstance(decoded, list):
        return []
    return [x for x in decoded if isinstance(x, str) and x.strip() != ""]


def _save_dict_order(lang: str, order: list[str], conn=None) -> None:
    seen, clean = set(), []
    for item in order:
        if isinstance(item, str) and item.strip() != "" and item not in seen:
            seen.add(item)
            clean.append(item)
    db.storage_set(
        "dict_category_order_" + lang,
        json.dumps(clean, ensure_ascii=False),
        global_context(),
        conn=conn,
    )


import re

def _nat_key(text):
    return [int(c) if c.isdigit() else c.lower() for c in re.split(r'(\d+)', str(text))]

def get_dict_data(request: Request, body: dict, lang: str):
    lang = _clean_dict_lang(lang)
    query = request.query_params
    mode = query.get("mode")
    if mode == "catalog":
        rows = db.fetch_all(
            "SELECT category, COUNT(*) AS word_count FROM dictionary_words "
            "WHERE lang = :l GROUP BY category",
            {"l": lang},
        )
        counts = {row["category"]: row["word_count"] for row in rows}
        order = _get_dict_order(lang)
        extra = sorted(counts.keys() - set(order), key=_nat_key)
        return success({"counts": counts, "order": order + extra})

    category = query.get("category") if mode == "category" else None
    where = " WHERE lang = :l"
    params = {"l": lang}
    if category is not None:
        where += " AND category = :category"
        params["category"] = category
    if mode == "search":
        term = (query.get("q") or "").strip()
        if not term or len(term) > 200:
            return success({"items": [], "order": []})
        where += " AND (strpos(lower(word_ru), lower(:term)) > 0 OR strpos(lower(word_uz), lower(:term)) > 0)"
        params["term"] = term

    items = db.fetch_all(
        "SELECT category, word_ru, word_uz, COALESCE(note, '') AS note, COALESCE(example, '') AS example, "
        # `pair_with` — .md dagi "Chalkashadi:" qatoridan kelgan, ATAYLAB
        # ko'rsatilgan adashtiriladigan so'zlar. Juftlash rejimi buni
        # avtomatik topilgan o'xshashlikdan USTUN qo'yadi.
        "COALESCE(pair_with, '') AS pair_with, "
        # `meaning_group` — MA'NO bo'yicha guruh yorlig'i (masalan "bormoq").
        # Bir xil yorliqli so'zlar bitta guruh. Yozilishi o'xshash bo'lishi
        # SHART EMAS: иду / хожу / еду — bir tushuncha, lekin har xil so'z.
        "COALESCE(meaning_group, '') AS meaning_group, "
        # Boyitilgan maydonlar — AI .md yozganda to'ldiradi. Hammasi
        # ODDIY MATN (bir qatorlik), UI shunga qarab chizadi.
        "COALESCE(part_of_speech, '') AS part_of_speech, "
        "COALESCE(pronunciation, '') AS pronunciation, "
        "COALESCE(forms, '') AS forms, "
        # `formation` — so'z qanday yasalgani / qayerdan kelib chiqqani.
        # Reels'dagi "Batafsil" panelida ko'rsatiladi.
        "COALESCE(formation, '') AS formation, "
        "COALESCE(synonyms, '') AS synonyms, "
        "COALESCE(antonyms, '') AS antonyms, "
        "COALESCE(collocations, '') AS collocations, "
        "COALESCE(mnemonic, '') AS mnemonic "
        "FROM dictionary_words" + where + " ORDER BY sort_order, id",
        params,
    )
    if category is not None:
        return success({"items": items, "order": [category]})

    # SAQLANGAN TARTIB USTUN.
    #
    # Ilgari oxirida `order.sort(key=_nat_key)` turardi va u BUTUN ro'yxatni
    # qayta saralardi — ya'ni saqlangan tartib hech qachon ishlamasdi.
    # Sezilmasdi, chunki saqlangan tartib bo'sh edi va alifbo tartibi
    # `1-8000/...` nomlariga baribir to'g'ri kelardi.
    #
    # "Тематический 9000" bilan bu ochildi: kitobdagi tartib (ОСНОВНЫЕ
    # ПОНЯТИЯ -> ЧЕЛОВЕК -> ДЕЯТЕЛЬНОСТЬ -> ...) alifboga aylanib qolardi.
    # Kitobning bo'lim tartibi mazmunga bog'liq, uni alifbo bilan
    # almashtirib bo'lmaydi.
    #
    # Endi: saqlangan tartib o'z holicha qoladi, ro'yxatda YO'Q kategoriyalar
    # (qo'lda yangi qo'shilganlar) tabiiy saralanib oxiriga qo'shiladi.
    order = _get_dict_order(lang)
    known = {item["category"] for item in items}
    extra = sorted(known - set(order), key=_nat_key)
    return success({"items": items, "order": order + extra})


def save_dict_cat(request: Request, body: dict):
    require_admin(request)
    lang = _clean_dict_lang(body.get("lang"))
    category = s(body.get("category"))
    words = body.get("words") if isinstance(body.get("words"), list) else []
    if category == "":
        raise ApiError("Kategoriya nomi bo'sh.")

    create = body.get("create_only") is True
    if create and not any(isinstance(word, dict) and (s(word.get("ru")) or s(word.get("uz"))) for word in words):
        raise ApiError("Kamida bitta so‘z kerak.", 422)
    saved = 0
    with db.tx() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": lang + "/" + category})
        if create:
            exists = conn.execute(
                text("SELECT 1 FROM dictionary_words WHERE lang = :l AND category = :c LIMIT 1"),
                {"l": lang, "c": category},
            ).scalar()
            if exists:
                raise ApiError("Bu nomdagi kategoriya allaqachon mavjud.", 409)
        else:
            conn.execute(
                text("DELETE FROM dictionary_words WHERE lang = :l AND category = :c"),
                {"l": lang, "c": category},
            )
        for index, word in enumerate(words):
            if not isinstance(word, dict):
                continue
            ru = s(word.get("ru"))
            uz = s(word.get("uz"))
            note = s(word.get("note") or word.get("izoh") or "")
            example = s(word.get("example") or word.get("misol") or word.get("ex") or "")
            # Ro'yxat ham, tayyor satr ham qabul qilinadi (frontend massiv yuboradi).
            raw_pair = word.get("pairWith") or word.get("pair_with") or ""
            if isinstance(raw_pair, (list, tuple)):
                pair_with = ", ".join(s(x) for x in raw_pair if s(x))
            else:
                pair_with = s(raw_pair)
            meaning = s(word.get("meaningGroup") or word.get("meaning_group") or "")
            part_of_speech = s(word.get("partOfSpeech") or word.get("part_of_speech") or "")
            pronunciation = s(word.get("pronunciation") or "")
            forms = s(word.get("forms") or "")
            formation = s(word.get("formation") or "")
            synonyms = s(word.get("synonyms") or "")
            antonyms = s(word.get("antonyms") or "")
            collocations = s(word.get("collocations") or "")
            mnemonic = s(word.get("mnemonic") or "")
            if ru == "" and uz == "":
                continue
            conn.execute(
                text(
                    "INSERT INTO dictionary_words "
                    "(lang, category, word_ru, word_uz, note, example, pair_with, meaning_group, "
                    " part_of_speech, pronunciation, forms, formation, synonyms, antonyms, collocations, "
                    " mnemonic, sort_order) "
                    "VALUES (:l, :c, :ru, :uz, :note, :ex, :pw, :mg, "
                    " :pos, :pron, :forms, :form2, :syn, :ant, :coll, :mn, :so)"
                ),
                {"l": lang, "c": category, "ru": ru, "uz": uz, "note": note, "ex": example,
                 "pw": pair_with, "mg": meaning, "pos": part_of_speech, "pron": pronunciation,
                 "forms": forms, "form2": formation, "syn": synonyms, "ant": antonyms, "coll": collocations,
                 "mn": mnemonic, "so": index},
            )
            saved += 1

    order = _get_dict_order(lang)
    if category not in order:
        order.append(category)
        _save_dict_order(lang, order)

    return success({"count": saved})


def _category_scope(folder: bool) -> str:
    if folder:
        return "substr(category, 1, length(:prefix)) = :prefix"
    return "category = :old"


def rename_dict_cat(request: Request, body: dict):
    require_admin(request)
    lang = _clean_dict_lang(body.get("lang"))
    old_name = s(body.get("old_name"))
    new_name = s(body.get("new_name"))
    if not old_name or not new_name:
        raise ApiError("Kategoriya nomlari to'liq emas.")
    if old_name == new_name:
        return success()

    folder = body.get("folder") is True
    if folder and (new_name.startswith(old_name + "/") or old_name.startswith(new_name + "/")):
        raise ApiError("Papkaga boshqa nom bering.")
    scope = _category_scope(folder)
    params = {"lang": lang, "old": old_name, "prefix": old_name + "/", "new": new_name}
    order = _get_dict_order(lang)

    with db.tx() as conn:
        clash = conn.execute(
            text(f"SELECT 1 FROM dictionary_words WHERE lang = :lang AND {scope} LIMIT 1"),
            dict(params, old=new_name, prefix=new_name + "/"),
        ).first()
        if clash:
            raise ApiError("Bu nom allaqachon mavjud.")
        target = ":new || substr(category, length(:old) + 1)" if folder else ":new"
        for table in ("dictionary_words", "dictionary_mistakes"):
            conn.execute(
                text(f"UPDATE {table} SET category = {target} WHERE lang = :lang AND {scope}"),
                params,
            )
        if folder:
            order = [new_name + name[len(old_name):] if name.startswith(old_name + "/") else name
                     for name in order]
        else:
            order = [new_name if name == old_name else name for name in order]
        _save_dict_order(lang, order, conn=conn)
    return success()


def delete_dict_cat(request: Request, body: dict):
    require_admin(request)
    lang = _clean_dict_lang(body.get("lang"))
    category = s(body.get("category"))
    if not category:
        raise ApiError("Kategoriya nomi kelmadi.")
    folder = body.get("folder") is True
    scope = _category_scope(folder)
    prefix = category + "/"
    params = {"lang": lang, "old": category, "prefix": prefix}
    order = _get_dict_order(lang)
    if folder:
        order = [name for name in order if not name.startswith(prefix)]
    else:
        order = [name for name in order if name != category]
    with db.tx() as conn:
        for table in ("dictionary_words", "dictionary_mistakes"):
            conn.execute(text(f"DELETE FROM {table} WHERE lang = :lang AND {scope}"), params)
        _save_dict_order(lang, order, conn=conn)
    return success()


def get_mistakes(request: Request, body: dict, lang: str, category: str):
    lang = _clean_dict_lang(lang)
    ctx = owner_context(request)
    category = category.strip()
    if category != "":
        rows = db.fetch_all(
            "SELECT category, word_ru, word_uz FROM dictionary_mistakes "
            "WHERE owner_type = :ot AND owner_key = :ok AND lang = :l AND category = :c ORDER BY updated_at DESC",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang, "c": category},
        )
    else:
        rows = db.fetch_all(
            "SELECT category, word_ru, word_uz FROM dictionary_mistakes "
            "WHERE owner_type = :ot AND owner_key = :ok AND lang = :l ORDER BY updated_at DESC",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang},
        )
    return success({"mistakes": rows})


def add_mistake(request: Request, body: dict):
    lang = _clean_dict_lang(body.get("lang"))
    category = s(body.get("category"))
    ru = s(body.get("ru"))
    uz = s(body.get("uz"))
    if category == "" or ru == "":
        raise ApiError("Xato so'z uchun ma'lumot yetarli emas.")
    ctx = owner_context(request)
    db.execute(
        "INSERT INTO dictionary_mistakes (owner_type, owner_key, lang, category, word_ru, word_uz) "
        "VALUES (:ot, :ok, :l, :c, :ru, :uz) "
        "ON CONFLICT (owner_type, owner_key, category, word_ru) "
        "DO UPDATE SET word_uz = EXCLUDED.word_uz, lang = EXCLUDED.lang, updated_at = CURRENT_TIMESTAMP",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang, "c": category, "ru": ru, "uz": uz},
    )
    return success()


def remove_mistake(request: Request, body: dict):
    lang = _clean_dict_lang(body.get("lang"))
    category = s(body.get("category"))
    ru = s(body.get("ru"))
    if category == "" or ru == "":
        raise ApiError("O'chirish uchun so'z ma'lumoti kerak.")
    ctx = owner_context(request)
    db.execute(
        "DELETE FROM dictionary_mistakes WHERE owner_type = :ot AND owner_key = :ok AND lang = :l "
        "AND category = :c AND word_ru = :ru",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang, "c": category, "ru": ru},
    )
    return success()


# --- Xatolar versiya tarixi (GitHub'dagi kabi — har "yuklab olish" bir versiya) ---

def save_mistake_snapshot(request: Request, body: dict):
    lang = _clean_dict_lang(body.get("lang"))
    ctx = owner_context(request)
    rows = db.fetch_all(
        "SELECT category, word_ru, word_uz FROM dictionary_mistakes "
        "WHERE owner_type = :ot AND owner_key = :ok AND lang = :l ORDER BY updated_at DESC",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang},
    )
    if not rows:
        raise ApiError("Xato so'z yo'q — saqlash uchun hech narsa yo'q.")
    content = json.dumps(
        [{"ru": r["word_ru"], "uz": r["word_uz"], "cat": r["category"]} for r in rows],
        ensure_ascii=False,
    )
    new_id = db.execute_returning_id(
        "INSERT INTO dictionary_mistake_snapshots (owner_type, owner_key, lang, word_count, content) "
        "VALUES (:ot, :ok, :l, :n, :c)",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang, "n": len(rows), "c": content},
    )
    return success({"id": new_id, "word_count": len(rows)})


def list_mistake_snapshots(request: Request, body: dict, lang: str):
    lang = _clean_dict_lang(lang)
    ctx = owner_context(request)
    rows = db.fetch_all(
        "SELECT id, word_count, created_at FROM dictionary_mistake_snapshots "
        "WHERE owner_type = :ot AND owner_key = :ok AND lang = :l ORDER BY created_at DESC",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "l": lang},
    )
    return success({"snapshots": [
        {"id": int(r["id"]), "word_count": int(r["word_count"]), "created_at": str(r["created_at"])} for r in rows
    ]})


def get_mistake_snapshot(request: Request, body: dict, snapshot_id: int):
    ctx = owner_context(request)
    row = db.fetch_one(
        "SELECT id, lang, word_count, content, created_at FROM dictionary_mistake_snapshots "
        "WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": snapshot_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not row:
        raise ApiError("Versiya topilmadi.", 404)
    try:
        words = json.loads(row["content"])
    except (ValueError, TypeError):
        words = []
    return success({
        "id": int(row["id"]), "lang": row["lang"], "word_count": int(row["word_count"]),
        "created_at": str(row["created_at"]), "words": words,
    })


def delete_mistake_snapshot(request: Request, body: dict):
    snapshot_id = to_int(body.get("id"))
    if snapshot_id <= 0:
        raise ApiError("Versiya ID kelmadi.", 422)
    ctx = owner_context(request)
    db.execute(
        "DELETE FROM dictionary_mistake_snapshots WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": snapshot_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def get_eng_settings(request: Request, body: dict):
    ctx = owner_context(request)
    items = db.storage_map(ctx)
    if "eng_names" not in items and "eng_settings_names" in items:
        items["eng_names"] = items["eng_settings_names"]
    if "eng_phones" not in items and "eng_settings_phones" in items:
        items["eng_phones"] = items["eng_settings_phones"]
    if "eng_settings_names" not in items and "eng_names" in items:
        items["eng_settings_names"] = items["eng_names"]
    if "eng_settings_phones" not in items and "eng_phones" in items:
        items["eng_settings_phones"] = items["eng_phones"]
    return success(items)


def save_eng_settings(request: Request, body: dict):
    require_admin(request)
    ctx = owner_context(request)
    names = s(body.get("names"))
    phones = s(body.get("phones"))
    db.storage_set("eng_names", names, ctx)
    db.storage_set("eng_phones", phones, ctx)
    db.storage_set("eng_exam_date", s(body.get("exam_date")), ctx)
    db.storage_set("eng_settings_names", names, ctx)
    db.storage_set("eng_settings_phones", phones, ctx)
    return success()


def get_rus_settings(request: Request, body: dict):
    ctx = owner_context(request)
    return success(db.storage_map(ctx))


def save_rus_settings(request: Request, body: dict):
    require_admin(request)
    ctx = owner_context(request)
    db.storage_set("rus_exam_date", s(body.get("exam_date")), ctx)
    db.storage_set("rus_settings_names", s(body.get("names")), ctx)
    db.storage_set("rus_settings_phones", s(body.get("phones")), ctx)
    return success()


def save_state(request: Request, body: dict):
    key = s(body.get("key"))
    if key == "":
        raise ApiError("Storage key bo'sh.")
    db.storage_set(key, str(body.get("value") or ""), owner_context(request))
    return success()
