#!/usr/bin/env python3
"""Yordamchi OTA Web Bundle, Snapshot va Ilova Manifesti yig'uvchisi.

Mobil (Android/iOS) va Kompyuter (Linux/Windows/macOS) ilovalari ushbu skript
yaratgan `app-manifest.json`, `web-bundle-<ver>.zip` va `snapshot-<ver>.json.gz`
fayllari orqali fonda avtomatik yangilanadi.

Ishlatish:
  python3 tools/build_ota.py --snapshot assets/data/snapshot.json
  backend_py/.venv/bin/python tools/build_ota.py --with-db
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import sys
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable


ROOT_INCLUDE_FILES = (
    "index.html",
    "version.json",
    "manifest.webmanifest",
    "favicon.ico",
    "service-worker.js",
)

ASSET_INCLUDE_DIRS = (
    "assets/css",
    "assets/icons",
    "assets/js",
    "assets/md_books",
    "assets/video",
    "assets/img",
)

EXCLUDED_EXACT_NAMES = {".DS_Store", "Thumbs.db", ".gitkeep"}


def sha256_file(path: Path) -> tuple[str, int]:
    """Faylning SHA-256 xeshi va aniq bayt hajmini hisoblaydi."""
    h = hashlib.sha256()
    size = 0
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
            size += len(chunk)
    return h.hexdigest(), size


def atomic_write_bytes(target: Path, write_fn) -> None:
    """Vaqtinchalik faylga yozib, atomik `os.replace` bilan joylashtiradi."""
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", dir=str(target.parent))
    tmp_path = Path(tmp_name)
    try:
        os.close(fd)
        write_fn(tmp_path)
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, target)
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def iter_web_files(site_root: Path) -> Iterable[tuple[Path, str]]:
    """Web bundle ichiga kiradigan barcha statik fayllarni beradi.

    `backend_py/`, `database/`, `tests/`, `tools/`, `assets/downloads/`,
    `assets/data/`, `.git/`, va root `*.md` lar ataylab kiritilmaydi.
    """
    for rel in ROOT_INCLUDE_FILES:
        p = site_root / rel
        if p.is_file():
            yield p, rel

    for rel_dir in ASSET_INCLUDE_DIRS:
        base = site_root / rel_dir
        if not base.is_dir():
            continue
        for p in sorted(base.rglob("*")):
            if not p.is_file() or p.name in EXCLUDED_EXACT_NAMES:
                continue
            rel = p.relative_to(site_root).as_posix()
            if rel.startswith("assets/downloads/") or rel.startswith("assets/data/"):
                continue
            yield p, rel


def build_web_bundle(site_root: Path, out_dir: Path, version: str) -> tuple[Path, str, int]:
    """Frontend statik fayllaridan deterministik `web-bundle-<ver>.zip` yasaydi."""
    out_path = out_dir / f"web-bundle-{version}.zip"

    def _write(tmp: Path) -> None:
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for src, rel in iter_web_files(site_root):
                zi = zipfile.ZipInfo(rel, date_time=(2026, 1, 1, 0, 0, 0))
                zi.compress_type = zipfile.ZIP_DEFLATED
                zf.writestr(zi, src.read_bytes())

    atomic_write_bytes(out_path, _write)
    digest, size = sha256_file(out_path)
    return out_path, digest, size


def dump_snapshot_from_db(site_root: Path) -> bytes:
    """Backend ma'lumotlar bazasidan oflayn snapshot JSON hosil qiladi."""
    backend_dir = site_root / "backend_py"
    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))

    from starlette.requests import Request
    from app import db
    from app.owner import resolve_owner_email
    from app.handlers import quiz, sport

    owner_email = resolve_owner_email() or "offline"
    out: dict = {"dict": {}}
    for lang in ("russian", "english"):
        rows = db.fetch_all(
            "SELECT category, word_ru, word_uz, COALESCE(note,'') AS note, "
            "COALESCE(example,'') AS example, COALESCE(pair_with,'') AS pair_with "
            "FROM dictionary_words WHERE lang=:l ORDER BY sort_order, id",
            {"l": lang},
        )
        order = []
        seen = set()
        for r in rows:
            cat = r["category"]
            if cat not in seen:
                seen.add(cat)
                order.append(cat)
        out["dict"][lang] = {"items": rows, "order": order}

    out["topics"] = db.fetch_all(
        "SELECT id, lang, folder, name, COALESCE(content,'') AS content "
        "FROM language_topics WHERE owner_type='user' AND owner_key=:ok "
        "ORDER BY lang, folder, name",
        {"ok": owner_email},
    )

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api",
        "headers": [],
        "query_string": b"",
        "session": {"doktor_id": 1, "email": owner_email, "role": "admin", "ruxsatlar": ["*"]},
        "client": ("127.0.0.1", 0),
        "app": None,
    }
    req = Request(scope)

    def _body(resp) -> dict:
        return json.loads(bytes(resp.body).decode("utf-8"))

    canned = {}
    for key, fn in (
        ("get_structure", lambda: quiz.get_structure(req, {})),
        ("global_data", lambda: quiz.get_data(req, {}, "Global_Data")),
        ("sport_get_all", lambda: sport.get_all(req, {})),
        ("quiz_results", lambda: quiz.get_quiz_results(req, {}, "")),
    ):
        try:
            canned[key] = _body(fn())
        except Exception:
            pass
    out["canned"] = canned
    return json.dumps(out, ensure_ascii=False, default=str).encode("utf-8")


def build_snapshot_gz(
    snapshot_bytes: bytes,
    out_dir: Path,
    version: str,
    raw_target: Path | None = None,
) -> tuple[Path, str, int]:
    """Snapshot JSON'ni gzip qiladi (va istalsa xom JSON'ni ham atomik yangilaydi)."""
    if raw_target is not None:
        atomic_write_bytes(raw_target, lambda tmp: tmp.write_bytes(snapshot_bytes))

    out_path = out_dir / f"snapshot-{version}.json.gz"

    def _write_gz(tmp: Path) -> None:
        with tmp.open("wb") as raw_fh:
            with gzip.GzipFile(filename="snapshot.json", mode="wb", fileobj=raw_fh, mtime=0) as gz:
                gz.write(snapshot_bytes)

    atomic_write_bytes(out_path, _write_gz)
    digest, size = sha256_file(out_path)
    return out_path, digest, size


def _parse_version_from_name(name: str, prev_ver: str) -> str:
    m = re.search(r"(\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.]+)?)", name)
    return m.group(1) if m else (prev_ver or "1.0.0")


def detect_shell_artifacts(
    out_dir: Path,
    prev_shell: dict | None = None,
    overrides: dict[str, str] | None = None,
) -> dict:
    """Yuklashlar papkasidagi native installer fayllarini va SHA-256 larini aniqlaydi."""
    prev = prev_shell or {}
    ov = overrides or {}
    shell: dict = {}

    def _pick(pattern_globs: list[str], exact_first: str | None = None) -> Path | None:
        if exact_first and (out_dir / exact_first).is_file():
            return out_dir / exact_first
        matches: list[Path] = []
        for pat in pattern_globs:
            matches.extend(p for p in out_dir.glob(pat) if p.is_file())
        if not matches:
            return None
        matches.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        return matches[0]

    specs = (
        ("android", "yordamchi.apk", ["*.apk"]),
        ("linux_deb", "yordamchi_amd64.deb", ["*amd64.deb", "*.deb"]),
        ("linux_appimage", None, ["*.AppImage", "*.appimage"]),
        ("windows", None, ["*.exe"]),
        ("macos", None, ["*.dmg"]),
    )
    for key, exact, globs in specs:
        found = _pick(globs, exact_first=exact)
        if not found:
            continue
        digest, size = sha256_file(found)
        prev_ver = str((prev.get(key) or {}).get("version") or "1.0.0")
        ver = ov.get(key) or _parse_version_from_name(found.name, prev_ver)
        shell[key] = {
            "version": ver,
            "url": f"/assets/downloads/{found.name}",
            "sha256": digest,
            "size": size,
        }
    return shell


def cleanup_old_bundles(out_dir: Path, prefix: str, suffix: str, keep: int = 2) -> list[Path]:
    """Eski OTA arxivlarini tozalab, oxirgi N tasini qoldiradi."""
    files = [p for p in out_dir.glob(f"{prefix}*{suffix}") if p.is_file()]
    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    removed: list[Path] = []
    for stale in files[keep:]:
        stale.unlink(missing_ok=True)
        removed.append(stale)
    return removed


def generate_ota_release(
    site_root: Path,
    out_dir: Path | None = None,
    version: str | None = None,
    with_db: bool = False,
    snapshot_path: Path | None = None,
    min_native_version: str = "1.0.0",
    shell_overrides: dict[str, str] | None = None,
    keep_old: int = 2,
) -> dict:
    """Web bundle, snapshot va `app-manifest.json` ni to'liq yig'adi."""
    out = out_dir or (site_root / "assets" / "downloads")
    out.mkdir(parents=True, exist_ok=True)

    ver = (version or "").strip()
    if not ver:
        ver_file = site_root / "version.json"
        if ver_file.is_file():
            try:
                ver = str(json.loads(ver_file.read_text(encoding="utf-8")).get("build") or "").strip()
            except Exception:
                ver = ""
    if not ver:
        ver = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")

    prev_manifest: dict = {}
    manifest_file = out / "app-manifest.json"
    if manifest_file.is_file():
        try:
            prev_manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        except Exception:
            prev_manifest = {}

    web_zip, web_sha, web_size = build_web_bundle(site_root, out, ver)

    snap_ver = ""
    snap_url = ""
    snap_sha = ""
    snap_size = 0

    raw_snap_target = site_root / "assets" / "data" / "snapshot.json"
    snap_bytes: bytes | None = None
    if with_db:
        snap_bytes = dump_snapshot_from_db(site_root)
    else:
        cand = snapshot_path or (raw_snap_target if raw_snap_target.is_file() else None)
        if cand and cand.is_file():
            snap_bytes = cand.read_bytes()

    if snap_bytes is not None:
        # Kontent o'zgarmagan bo'lsa ham versiya hash bilan tez tekshirish imkoniyati
        snap_hash_short = hashlib.sha256(snap_bytes).hexdigest()[:10]
        snap_ver = f"{ver}-{snap_hash_short}"
        gz_path, snap_sha, snap_size = build_snapshot_gz(
            snap_bytes,
            out,
            snap_ver,
            raw_target=raw_snap_target if with_db else None,
        )
        snap_url = f"/assets/downloads/{gz_path.name}"

    cleanup_old_bundles(out, "web-bundle-", ".zip", keep=keep_old)
    cleanup_old_bundles(out, "snapshot-", ".json.gz", keep=keep_old)

    manifest = {
        "schema": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "web_version": ver,
        "web_bundle_url": f"/assets/downloads/{web_zip.name}",
        "web_sha256": web_sha,
        "web_size": web_size,
        "snapshot_version": snap_ver,
        "snapshot_url": snap_url,
        "snapshot_sha256": snap_sha,
        "snapshot_size": snap_size,
        "min_native_version": min_native_version or str(prev_manifest.get("min_native_version") or "1.0.0"),
        "shell": detect_shell_artifacts(out, prev_manifest.get("shell"), shell_overrides),
    }

    payload = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    atomic_write_bytes(manifest_file, lambda tmp: tmp.write_bytes(payload))
    return manifest


def main(argv: list[str] | None = None) -> int:
    default_root = Path(__file__).resolve().parent.parent
    p = argparse.ArgumentParser(description="Build Yordamchi OTA bundle, snapshot, and manifest.")
    p.add_argument("--root", type=Path, default=default_root)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--version", default="")
    p.add_argument("--with-db", action="store_true")
    p.add_argument("--snapshot", type=Path, default=None)
    p.add_argument("--min-native-version", default="1.0.0")
    p.add_argument("--android-version", default="")
    p.add_argument("--linux-version", default="")
    p.add_argument("--windows-version", default="")
    p.add_argument("--macos-version", default="")
    args = p.parse_args(argv)

    overrides = {}
    if args.android_version:
        overrides["android"] = args.android_version
    if args.linux_version:
        overrides["linux_deb"] = args.linux_version
        overrides["linux_appimage"] = args.linux_version
    if args.windows_version:
        overrides["windows"] = args.windows_version
    if args.macos_version:
        overrides["macos"] = args.macos_version

    m = generate_ota_release(
        site_root=args.root.resolve(),
        out_dir=args.out.resolve() if args.out else None,
        version=args.version,
        with_db=args.with_db,
        snapshot_path=args.snapshot.resolve() if args.snapshot else None,
        min_native_version=args.min_native_version,
        shell_overrides=overrides,
    )
    print(f"OTA yig'ildi: web={m['web_version']} ({m['web_size']} B) snap={m['snapshot_size']} B shells={list(m['shell'].keys())}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

