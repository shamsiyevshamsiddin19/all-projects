"""Quiz/test bazalari: struktura, CRUD, savollar, progress (solved/flag)."""

from __future__ import annotations

import json

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from .. import db
from ..errors import ApiError, success
from ..owner import owner_context
from ..security import require_admin
from .common import normalize_quiz_segment, parse_quiz_full_name, s, to_int
from . import activity, goals as goals_handlers


def _find_base(name) -> dict | None:
    parsed = parse_quiz_full_name(name)
    return db.fetch_one("SELECT * FROM quiz_bases WHERE full_name = :f LIMIT 1", {"f": parsed["full"]})


def _require_base(name) -> dict:
    base = _find_base(name)
    if not base:
        raise ApiError("Baza topilmadi.")
    return base


def _ensure_base(name) -> dict:
    parsed = parse_quiz_full_name(name)
    base = _find_base(parsed["full"])
    if base:
        return base
    db.execute(
        "INSERT INTO quiz_subjects (subject_name) VALUES (:s) ON CONFLICT DO NOTHING",
        {"s": parsed["subject"]},
    )
    db.execute(
        "INSERT INTO quiz_bases (full_name, subject_name, base_name) VALUES (:f, :s, :b)",
        {"f": parsed["full"], "s": parsed["subject"], "b": parsed["base"]},
    )
    return _require_base(parsed["full"])


def _has_folder_column() -> bool:
    try:
        db.fetch_all("SELECT folder_name FROM quiz_subjects LIMIT 1")
        return True
    except Exception:
        return False


def get_structure(request: Request, body: dict):
    rows = db.fetch_all(
        "SELECT qb.id, qb.full_name, qb.subject_name, qb.base_name, COUNT(qq.id) AS question_count "
        "FROM quiz_bases qb LEFT JOIN quiz_questions qq ON qq.base_id = qb.id "
        "GROUP BY qb.id, qb.full_name, qb.subject_name, qb.base_name "
        "ORDER BY qb.subject_name, qb.base_name"
    )
    structure = [
        {"subject": r["subject_name"], "name": r["base_name"], "full": r["full_name"], "count": int(r["question_count"])}
        for r in rows
    ]
    folders: dict[str, str] = {}
    subjects: set[str] = set()
    if _has_folder_column():
        for row in db.fetch_all("SELECT subject_name, folder_name FROM quiz_subjects"):
            sname = row["subject_name"]
            subjects.add(sname)
            fname = s(row.get("folder_name"))
            if fname:
                folders[sname] = fname
    else:
        for row in db.fetch_all("SELECT subject_name FROM quiz_subjects"):
            subjects.add(row["subject_name"])
    subjects.update(item["subject"] for item in structure)
    return success({"structure": structure, "subjects": sorted(subjects), "folders": folders})


def _normalize_folder_path(value) -> str:
    raw = "" if value is None else str(value).strip().replace("\\", "/")
    parts = [normalize_quiz_segment(seg) for seg in raw.split("/")]
    return "/".join(p for p in parts if p)


def create_fan(request: Request, body: dict):
    require_admin(request)
    subject = normalize_quiz_segment(body.get("name"))
    folder = _normalize_folder_path(body.get("folder") or "")
    if not subject or len(subject) > 191:
        raise ApiError("Fan nomi 1–191 belgidan iborat bo‘lsin.", 400)
    if len(folder) > 191:
        raise ApiError("Papka nomi 191 belgidan oshmasin.", 400)
    if _has_folder_column():
        if folder:
            parent_base = folder.rsplit("/", 1)[-1]
            parent_folder = folder.rsplit("/", 1)[0] if "/" in folder else ""
            if parent_base and parent_base != subject:
                db.execute(
                    "DELETE FROM quiz_subjects WHERE subject_name = :pb AND folder_name = :pf "
                    "AND NOT EXISTS (SELECT 1 FROM quiz_bases WHERE subject_name = :pb)",
                    {"pb": parent_base, "pf": parent_folder},
                )
            db.execute(
                "INSERT INTO quiz_subjects (subject_name, folder_name) VALUES (:subject, :folder) "
                "ON CONFLICT (subject_name) DO UPDATE SET folder_name = EXCLUDED.folder_name",
                {"subject": subject, "folder": folder},
            )
        else:
            db.execute(
                "INSERT INTO quiz_subjects (subject_name, folder_name) VALUES (:subject, '') "
                "ON CONFLICT DO NOTHING",
                {"subject": subject},
            )
    else:
        db.execute(
            "INSERT INTO quiz_subjects (subject_name) VALUES (:subject) ON CONFLICT DO NOTHING",
            {"subject": subject},
        )
    return success({"subject": subject, "folder": folder})


def move_fan(request: Request, body: dict):
    require_admin(request)
    subject = normalize_quiz_segment(body.get("fan") or body.get("subject"))
    folder = _normalize_folder_path(body.get("folder") or "")
    if not subject:
        raise ApiError("Fan nomi bo‘sh.", 400)
    if len(folder) > 191:
        raise ApiError("Papka nomi 191 belgidan oshmasin.", 400)
    if not _has_folder_column():
        raise ApiError("Papka funksiyasi uchun baza yangilanmagan.", 500)
    db.execute(
        "INSERT INTO quiz_subjects (subject_name, folder_name) VALUES (:subject, :folder) "
        "ON CONFLICT (subject_name) DO UPDATE SET folder_name = EXCLUDED.folder_name",
        {"subject": subject, "folder": folder},
    )
    return success({"subject": subject, "folder": folder})


def create_db(request: Request, body: dict):
    require_admin(request)
    parsed = parse_quiz_full_name(body.get("name") or "")
    if parsed["full"] == "":
        raise ApiError("Baza nomi bo'sh.")
    db.execute(
        "INSERT INTO quiz_subjects (subject_name) VALUES (:s) ON CONFLICT DO NOTHING",
        {"s": parsed["subject"]},
    )
    db.execute(
        "INSERT INTO quiz_bases (full_name, subject_name, base_name) VALUES (:f, :s, :b) "
        "ON CONFLICT (full_name) DO UPDATE SET updated_at = CURRENT_TIMESTAMP",
        {"f": parsed["full"], "s": parsed["subject"], "b": parsed["base"]},
    )
    return success({"full": parsed["full"], "subject": parsed["subject"], "name": parsed["base"]})


def rename_fan(request: Request, body: dict):
    require_admin(request)
    old_subject = normalize_quiz_segment(body.get("old") or "")
    new_subject = normalize_quiz_segment(body.get("new") or "")
    if not old_subject or not new_subject or len(new_subject) > 191:
        raise ApiError("Fan nomi 1–191 belgidan iborat bo‘lsin.", 400)
    if old_subject == new_subject:
        return success({"renamed": 0})

    has_folder = _has_folder_column()
    old_folder = ""
    if has_folder:
        existing = db.fetch_one(
            "SELECT folder_name FROM quiz_subjects WHERE subject_name = :old LIMIT 1",
            {"old": old_subject},
        )
        old_folder = s(existing.get("folder_name")) if existing else ""

    params = {"old": old_subject, "new": new_subject, "folder": old_folder}
    try:
        with db.tx() as conn:
            removed = conn.execute(text("DELETE FROM quiz_subjects WHERE subject_name = :old"), params)
            moved = conn.execute(text(
                "UPDATE quiz_bases SET subject_name = :new, "
                "full_name = CAST(:new AS VARCHAR) || '__' || base_name, updated_at = CURRENT_TIMESTAMP "
                "WHERE subject_name = :old"
            ), params)
            conn.execute(text(
                "UPDATE quiz_results SET base_full = CAST(:new AS VARCHAR) || SUBSTR(base_full, LENGTH(:old) + 1) "
                "WHERE base_full LIKE CAST(:old AS VARCHAR) || '__%'"
            ), params)
            if removed.rowcount or moved.rowcount:
                if has_folder:
                    conn.execute(text(
                        "INSERT INTO quiz_subjects (subject_name, folder_name) VALUES (:new, :folder) "
                        "ON CONFLICT (subject_name) DO UPDATE SET folder_name = EXCLUDED.folder_name"
                    ), params)
                else:
                    conn.execute(text(
                        "INSERT INTO quiz_subjects (subject_name) VALUES (:new) ON CONFLICT DO NOTHING"
                    ), params)
            renamed = moved.rowcount or removed.rowcount
    except IntegrityError as exc:
        if getattr(exc.orig, "pgcode", None) != "23505" and getattr(exc.orig, "sqlstate", None) != "23505":
            raise
        raise ApiError("Yangi fan nomi bilan to‘qnashuv bor.", 409) from exc
    return success({"renamed": renamed, "folder": old_folder})


def delete_fan(request: Request, body: dict):
    require_admin(request)
    subject = normalize_quiz_segment(body.get("fan"))
    if not subject:
        raise ApiError("Fan nomi bo'sh.")
    params = {"subject": subject}
    with db.tx() as conn:
        conn.execute(text("DELETE FROM quiz_subjects WHERE subject_name = :subject"), params)
        deleted = conn.execute(text("DELETE FROM quiz_bases WHERE subject_name = :subject"), params).rowcount
    return success({"deleted": deleted})


def rename_db(request: Request, body: dict):
    require_admin(request)
    old_parsed = parse_quiz_full_name(body.get("old") or "")
    new_parsed = parse_quiz_full_name(body.get("new") or "")

    base = _find_base(old_parsed["full"])
    if not base:
        raise ApiError("Baza topilmadi.")

    if old_parsed["full"] == new_parsed["full"]:
        return success({"full": new_parsed["full"]})

    clash = db.fetch_one(
        "SELECT id FROM quiz_bases WHERE full_name = :f AND id <> :id LIMIT 1",
        {"f": new_parsed["full"], "id": base["id"]},
    )
    if clash:
        raise ApiError("Bu nomdagi baza allaqachon mavjud.")

    db.execute(
        "UPDATE quiz_bases SET full_name = :f, subject_name = :s, base_name = :b WHERE id = :id",
        {"f": new_parsed["full"], "s": new_parsed["subject"], "b": new_parsed["base"], "id": base["id"]},
    )
    return success({"full": new_parsed["full"]})


def delete_db(request: Request, body: dict):
    require_admin(request)
    parsed = parse_quiz_full_name(body.get("name") or "")
    deleted = db.execute("DELETE FROM quiz_bases WHERE full_name = :f", {"f": parsed["full"]})
    return success({"deleted": deleted})


def upload_base(request: Request, body: dict, db_name: str):
    require_admin(request)
    if db_name.strip() == "":
        raise ApiError("Baza nomi kelmadi.")

    questions = body.get("questions") if isinstance(body.get("questions"), list) else []
    base = _ensure_base(db_name)

    saved = 0
    with db.tx() as conn:
        conn.execute(text("DELETE FROM quiz_progress WHERE base_id = :b"), {"b": base["id"]})
        conn.execute(text("DELETE FROM quiz_questions WHERE base_id = :b"), {"b": base["id"]})
        for index, question in enumerate(questions):
            if not isinstance(question, dict):
                continue
            text_val = s(question.get("text"))
            if text_val == "":
                continue
            options = question.get("options") if isinstance(question.get("options"), (dict, list)) else {}
            correct = s(question.get("correct"))
            # Izoh ixtiyoriy — kelmasa bo'sh satr saqlanadi
            explanation = s(question.get("explanation"))
            conn.execute(
                text(
                    "INSERT INTO quiz_questions "
                    "(base_id, question_text, options_json, correct_answer, explanation, sort_order) "
                    "VALUES (:b, :t, :o, :c, :e, :so)"
                ),
                {
                    "b": base["id"],
                    "t": text_val,
                    "o": json.dumps(options, ensure_ascii=False),
                    "c": correct,
                    "e": explanation,
                    "so": index,
                },
            )
            saved += 1
    return success({"count": saved})


def get_data(request: Request, body: dict, db_name: str):
    name = db_name.strip()
    if name == "" or name == "Global_Data":
        return goals_handlers.get_global_data(request, body)

    base = _find_base(name)
    if not base:
        return success({"questions": [], "solved": [], "flags": []})

    q_rows = db.fetch_all(
        "SELECT id, question_text, options_json, correct_answer, explanation FROM quiz_questions "
        "WHERE base_id = :b ORDER BY sort_order, id",
        {"b": base["id"]},
    )
    questions = []
    for row in q_rows:
        try:
            options = json.loads(row["options_json"] or "null")
        except (ValueError, TypeError):
            options = None
        questions.append({
            "id": int(row["id"]),
            "text": row["question_text"],
            "options": options if isinstance(options, (dict, list)) else {},
            "correct": row["correct_answer"],
            "explanation": row["explanation"] or "",
        })

    ctx = owner_context(request)
    p_rows = db.fetch_all(
        "SELECT question_id, is_solved, flag_type, wrong_count FROM quiz_progress "
        "WHERE base_id = :b AND owner_type = :ot AND owner_key = :ok",
        {"b": base["id"], "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    solved, flags, wrong = [], {}, {}
    for row in p_rows:
        if int(row["is_solved"]) == 1:
            solved.append(int(row["question_id"]))
        if row["flag_type"]:
            flags[int(row["question_id"])] = row["flag_type"]
        wc = int(row.get("wrong_count") or 0)
        if wc > 0:
            wrong[int(row["question_id"])] = wc

    return success({"questions": questions, "solved": solved, "flags": flags, "wrong": wrong})


def mark_solved(request: Request, body: dict, db_name: str):
    base = _require_base(db_name)
    question_id = to_int(body.get("id"))
    if question_id <= 0:
        raise ApiError("Savol ID kelmadi.")

    ctx = owner_context(request)
    db.execute(
        "INSERT INTO quiz_progress (base_id, question_id, owner_type, owner_key, is_solved, flag_type) "
        "VALUES (:b, :q, :ot, :ok, 1, '') "
        "ON CONFLICT (base_id, question_id, owner_type, owner_key) "
        "DO UPDATE SET is_solved = 1, updated_at = CURRENT_TIMESTAMP",
        {"b": base["id"], "q": question_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def set_flag(request: Request, body: dict, db_name: str):
    base = _require_base(db_name)
    question_id = to_int(body.get("id"))
    flag_type = s(body.get("type"))
    if question_id <= 0:
        raise ApiError("Savol ID kelmadi.")

    ctx = owner_context(request)
    params = {
        "b": base["id"],
        "q": question_id,
        "ot": ctx["owner_type"],
        "ok": ctx["owner_key"],
    }

    if flag_type in ("", "none"):
        # A-09: Poyga holatidan (Lost Update / tasodifiy DELETE) himoya.
        # Ilgari SELECT qilinib, keyin Python'da is_solved tekshirilardi. Ikki alohida
        # so'rov orasida `mark_solved` kelsa, eski SELECT ga ishonib yechilgan savol
        # bazadan DELETE qilib yuborilardi.
        # Endi o'qish yo'q — shart to'liq SQL darajasida va bitta tx() tranzaksiyasida:
        with db.tx() as conn:
            conn.execute(
                text(
                    "UPDATE quiz_progress SET flag_type = '', updated_at = CURRENT_TIMESTAMP "
                    "WHERE base_id = :b AND question_id = :q AND owner_type = :ot AND owner_key = :ok "
                    "AND is_solved = 1"
                ),
                params,
            )
            conn.execute(
                text(
                    "DELETE FROM quiz_progress "
                    "WHERE base_id = :b AND question_id = :q AND owner_type = :ot AND owner_key = :ok "
                    "AND is_solved = 0"
                ),
                params,
            )
        return success()

    db.execute(
        "INSERT INTO quiz_progress (base_id, question_id, owner_type, owner_key, is_solved, flag_type) "
        "VALUES (:b, :q, :ot, :ok, 0, :ft) "
        "ON CONFLICT (base_id, question_id, owner_type, owner_key) "
        "DO UPDATE SET flag_type = EXCLUDED.flag_type, updated_at = CURRENT_TIMESTAMP",
        {**params, "ft": flag_type},
    )
    return success()


def _question_of_base(base_id, question_id: int) -> dict | None:
    return db.fetch_one(
        "SELECT id FROM quiz_questions WHERE id = :q AND base_id = :b LIMIT 1",
        {"q": question_id, "b": base_id},
    )


def add_question(request: Request, body: dict, db_name: str):
    """Bazaga bitta savol qo'shadi (butun bazani qayta yuklamasdan)."""
    require_admin(request)
    base = _ensure_base(db_name)
    text_val = s(body.get("text"))
    if text_val == "":
        raise ApiError("Savol matni bo'sh.")
    options = body.get("options") if isinstance(body.get("options"), dict) else {}
    if len(options) < 2:
        raise ApiError("Kamida 2 ta variant kerak.")
    correct = s(body.get("correct")) or sorted(options.keys())[0]
    explanation = s(body.get("explanation"))

    order = db.fetch_value(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM quiz_questions WHERE base_id = :b",
        {"b": base["id"]},
    )
    new_id = db.execute_returning_id(
        "INSERT INTO quiz_questions "
        "(base_id, question_text, options_json, correct_answer, explanation, sort_order) "
        "VALUES (:b, :t, :o, :c, :e, :so)",
        {"b": base["id"], "t": text_val, "o": json.dumps(options, ensure_ascii=False),
         "c": correct, "e": explanation, "so": int(order or 0)},
    )
    return success({"id": new_id})


def edit_question(request: Request, body: dict, db_name: str):
    require_admin(request)
    base = _require_base(db_name)
    question_id = to_int(body.get("id"))
    if question_id <= 0 or not _question_of_base(base["id"], question_id):
        raise ApiError("Savol topilmadi.", 404)

    text_val = s(body.get("text"))
    if text_val == "":
        raise ApiError("Savol matni bo'sh.")
    options = body.get("options") if isinstance(body.get("options"), dict) else {}
    if len(options) < 2:
        raise ApiError("Kamida 2 ta variant kerak.")
    correct = s(body.get("correct")) or sorted(options.keys())[0]
    explanation = s(body.get("explanation"))

    db.execute(
        "UPDATE quiz_questions SET question_text = :t, options_json = :o, correct_answer = :c, "
        "explanation = :e, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND base_id = :b",
        {"t": text_val, "o": json.dumps(options, ensure_ascii=False), "c": correct,
         "e": explanation, "id": question_id, "b": base["id"]},
    )
    return success()


def delete_question(request: Request, body: dict, db_name: str):
    require_admin(request)
    base = _require_base(db_name)
    question_id = to_int(body.get("id"))
    if question_id <= 0:
        raise ApiError("Savol ID kelmadi.")
    deleted = db.execute(
        "DELETE FROM quiz_questions WHERE id = :id AND base_id = :b",
        {"id": question_id, "b": base["id"]},
    )
    return success({"deleted": deleted})


def mark_wrong(request: Request, body: dict, db_name: str):
    """Xato javob berilgan savolni belgilaydi (wrong_count oshadi).

    `flag_type` ('saved') dan alohida ustun — foydalanuvchi saqlagan savol bilan
    xato qilingan savol bir-birini o'chirib yubormasligi uchun.
    """
    base = _require_base(db_name)
    question_id = to_int(body.get("id"))
    if question_id <= 0:
        raise ApiError("Savol ID kelmadi.")

    ctx = owner_context(request)
    db.execute(
        "INSERT INTO quiz_progress (base_id, question_id, owner_type, owner_key, is_solved, flag_type, wrong_count) "
        "VALUES (:b, :q, :ot, :ok, 0, '', 1) "
        "ON CONFLICT (base_id, question_id, owner_type, owner_key) "
        "DO UPDATE SET wrong_count = quiz_progress.wrong_count + 1, updated_at = CURRENT_TIMESTAMP",
        {"b": base["id"], "q": question_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def clear_wrong(request: Request, body: dict, db_name: str):
    """Savol o'zlashtirildi — xatolar ro'yxatidan chiqariladi."""
    base = _require_base(db_name)
    question_id = to_int(body.get("id"))
    if question_id <= 0:
        raise ApiError("Savol ID kelmadi.")

    ctx = owner_context(request)
    db.execute(
        "UPDATE quiz_progress SET wrong_count = 0, updated_at = CURRENT_TIMESTAMP "
        "WHERE base_id = :b AND question_id = :q AND owner_type = :ot AND owner_key = :ok",
        {"b": base["id"], "q": question_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


# --- Xato savollarning versiya tarixi (lug'atdagi bilan bir xil g'oya) ---

def save_wrong_snapshot(request: Request, body: dict, db_name: str):
    """Joriy xato savollarni bir versiya qilib saqlaydi.

    Savol MATNI va variantlari ham nusxaga yoziladi — savol keyinroq
    tahrirlansa yoki o'chirilsa ham eski versiya o'sha paytdagi holatni
    ko'rsataveradi (lug'atdagi snapshot bilan bir xil qoida).
    """
    base = _require_base(db_name)
    ctx = owner_context(request)
    rows = db.fetch_all(
        "SELECT qq.id, qq.question_text, qq.options_json, qq.correct_answer, qq.explanation, qp.wrong_count "
        "FROM quiz_progress qp JOIN quiz_questions qq ON qq.id = qp.question_id "
        "WHERE qp.base_id = :b AND qp.owner_type = :ot AND qp.owner_key = :ok AND qp.wrong_count > 0 "
        "ORDER BY qp.wrong_count DESC, qq.id",
        {"b": base["id"], "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not rows:
        raise ApiError("Xato savol yo'q — saqlash uchun hech narsa yo'q.")

    items = []
    for r in rows:
        try:
            options = json.loads(r["options_json"] or "null")
        except (ValueError, TypeError):
            options = None
        items.append({
            "id": int(r["id"]),
            "text": r["question_text"],
            "options": options if isinstance(options, (dict, list)) else {},
            "correct": r["correct_answer"],
            "explanation": r["explanation"] or "",
            "wrong_count": int(r["wrong_count"] or 0),
        })

    new_id = db.execute_returning_id(
        "INSERT INTO quiz_wrong_snapshots (owner_type, owner_key, base_full_name, question_count, content) "
        "VALUES (:ot, :ok, :f, :n, :c)",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "f": base["full_name"],
         "n": len(items), "c": json.dumps(items, ensure_ascii=False)},
    )
    return success({"id": new_id, "question_count": len(items)})


def list_wrong_snapshots(request: Request, body: dict, db_name: str):
    base = _require_base(db_name)
    ctx = owner_context(request)
    rows = db.fetch_all(
        "SELECT id, question_count, created_at FROM quiz_wrong_snapshots "
        "WHERE owner_type = :ot AND owner_key = :ok AND base_full_name = :f ORDER BY created_at DESC",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "f": base["full_name"]},
    )
    return success({"snapshots": [
        {"id": int(r["id"]), "question_count": int(r["question_count"]), "created_at": str(r["created_at"])}
        for r in rows
    ]})


def get_wrong_snapshot(request: Request, body: dict, snapshot_id: int):
    ctx = owner_context(request)
    row = db.fetch_one(
        "SELECT id, base_full_name, question_count, content, created_at FROM quiz_wrong_snapshots "
        "WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": snapshot_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    if not row:
        raise ApiError("Versiya topilmadi.", 404)
    try:
        questions = json.loads(row["content"])
    except (ValueError, TypeError):
        questions = []
    return success({
        "id": int(row["id"]), "db": row["base_full_name"],
        "question_count": int(row["question_count"]),
        "created_at": str(row["created_at"]), "questions": questions,
    })


def delete_wrong_snapshot(request: Request, body: dict):
    snapshot_id = to_int(body.get("id"))
    if snapshot_id <= 0:
        raise ApiError("Versiya ID kelmadi.", 422)
    ctx = owner_context(request)
    db.execute(
        "DELETE FROM quiz_wrong_snapshots WHERE id = :id AND owner_type = :ot AND owner_key = :ok",
        {"id": snapshot_id, "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()


def save_quiz_result(request: Request, body: dict):
    """Yakunlangan test sessiyasini tarixga yozadi."""
    base_full = s(body.get("db"))
    if base_full == "":
        raise ApiError("Baza nomi kelmadi.")
    total = max(0, to_int(body.get("total")))
    correct = max(0, to_int(body.get("correct")))
    wrong = max(0, to_int(body.get("wrong")))
    if total <= 0:
        return success({"skipped": True})
    percent = int(round(correct * 100.0 / total))

    ctx = owner_context(request)
    mode = s(body.get("mode"))[:32]
    db.execute(
        "INSERT INTO quiz_results (owner_type, owner_key, base_full, mode, total, correct, wrong, percent) "
        "VALUES (:ot, :ok, :bf, :m, :t, :c, :w, :p)",
        {
            "ot": ctx["owner_type"], "ok": ctx["owner_key"], "bf": base_full,
            "m": mode, "t": total, "c": correct, "w": wrong, "p": percent,
        },
    )
    duration = to_int(body.get("duration")) or None
    activity.record(
        ctx, "quiz", object_name=base_full, amount=total, unit="savol", duration=duration,
        meta={"correct": correct, "wrong": wrong, "percent": percent, "mode": mode},
    )
    return success({"percent": percent})


def get_quiz_results(request: Request, body: dict, db_name: str):
    """Tarix: agar db berilsa shu baza bo'yicha, aks holda hammasi.

    IKKI XIL cheklov ATAYLAB:
      * `db` berilgan  — bu bitta baza uchun "oxirgi sessiyalar" paneli
        (quiz.js::renderQuizHistory), 50 ta yetarli.
      * `db` berilmagan — bu Statistika DINAMIKA grafigi (stats.js) va
        Sozlamalardagi ma'lumot eksporti. Grafik endi ~400 kunlik tarixni
        ko'rsatadi, shuning uchun 50 ta cheklov eski kunlarni JIMGINA
        yo'qotib, grafikda soxta 0 chizardi.
    """
    ctx = owner_context(request)
    name = db_name.strip()
    if name:
        rows = db.fetch_all(
            "SELECT base_full, mode, total, correct, wrong, percent, created_at FROM quiz_results "
            "WHERE owner_type = :ot AND owner_key = :ok AND base_full = :bf "
            "ORDER BY created_at DESC LIMIT 50",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "bf": name},
        )
    else:
        rows = db.fetch_all(
            "SELECT base_full, mode, total, correct, wrong, percent, created_at FROM quiz_results "
            "WHERE owner_type = :ot AND owner_key = :ok ORDER BY created_at DESC LIMIT 3000",
            {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
        )
    results = [
        {
            "db": r["base_full"], "mode": r["mode"], "total": int(r["total"]),
            "correct": int(r["correct"]), "wrong": int(r["wrong"]), "percent": int(r["percent"]),
            "at": r["created_at"].strftime("%Y-%m-%d %H:%M") if r["created_at"] else "",
        }
        for r in rows
    ]
    return success({"results": results})


def reset_history(request: Request, body: dict, db_name: str):
    base = _require_base(db_name)
    ctx = owner_context(request)
    db.execute(
        "DELETE FROM quiz_progress WHERE base_id = :b AND owner_type = :ot AND owner_key = :ok",
        {"b": base["id"], "ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()
