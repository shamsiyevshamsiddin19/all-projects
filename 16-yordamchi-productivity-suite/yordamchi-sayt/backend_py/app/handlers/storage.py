"""app_storage bootstrap/sync/clear."""

from __future__ import annotations

from time import time_ns

from fastapi import Request
from sqlalchemy import text

from .. import db
from ..errors import success
from ..owner import owner_context
from .common import s


def bootstrap(request: Request, body: dict):
    ctx = owner_context(request)
    return success({"items": db.storage_map(ctx)})


def sync(request: Request, body: dict):
    ctx = owner_context(request)
    ops = body.get("ops") if isinstance(body.get("ops"), list) else []

    edits = [(s(op.get("key")), op) for op in ops if isinstance(op, dict)]
    edits = [(key, op) for key, op in edits if 0 < len(key) <= 191]
    rejected = set()
    applied = 0

    with db.tx() as conn:
        # Bir nechta kalitga yozadigan qurilmalar ularni bir xil tartibda qulflaydi.
        for key, op in sorted(edits, key=lambda item: item[0]):
            try:
                stamp = int(op.get("stamp") or 0)
            except (ValueError, TypeError, OverflowError):
                stamp = 0
            if not 0 < stamp <= 2**53 - 1:
                stamp = time_ns() // 1000

            params = {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sk": key, "stamp": stamp}
            claim = conn.execute(text("""
                INSERT INTO app_storage_edit_versions (owner_type, owner_key, storage_key, edit_stamp)
                VALUES (:ot, :ok, :sk, :stamp)
                ON CONFLICT (owner_type, owner_key, storage_key)
                DO UPDATE SET edit_stamp = EXCLUDED.edit_stamp
                WHERE app_storage_edit_versions.edit_stamp < EXCLUDED.edit_stamp
                RETURNING edit_stamp
            """), params).scalar_one_or_none()
            if claim is None:
                rejected.add(key)
                continue

            if s(op.get("type") or op.get("op")) == "delete":
                conn.execute(
                    text("DELETE FROM app_storage WHERE owner_type = :ot AND owner_key = :ok AND storage_key = :sk"),
                    params,
                )
            else:
                value = op.get("value")
                db.storage_set(key, "" if value is None else str(value), ctx, conn=conn)
            applied += 1

        resolved = []
        for key in sorted(rejected):
            row = conn.execute(text("""
                SELECT v.edit_stamp, s.storage_key IS NOT NULL AS present, s.storage_value
                FROM app_storage_edit_versions v
                LEFT JOIN app_storage s USING (owner_type, owner_key, storage_key)
                WHERE v.owner_type = :ot AND v.owner_key = :ok AND v.storage_key = :sk
            """), {"ot": ctx["owner_type"], "ok": ctx["owner_key"], "sk": key}).mappings().one()
            resolved.append({
                "key": key, "stamp": row["edit_stamp"],
                "type": "set" if row["present"] else "delete", "value": row["storage_value"],
            })

    return success({"count": len(ops), "applied": applied, "resolved": resolved})


def clear(request: Request, body: dict):
    ctx = owner_context(request)
    db.execute(
        "DELETE FROM app_storage WHERE owner_type = :ot AND owner_key = :ok",
        {"ot": ctx["owner_type"], "ok": ctx["owner_key"]},
    )
    return success()
