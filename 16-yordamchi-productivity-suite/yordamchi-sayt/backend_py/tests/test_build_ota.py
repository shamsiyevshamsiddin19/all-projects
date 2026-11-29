"""OTA web bundle, snapshot.json.gz va app-manifest.json yig'ish testlari."""

from __future__ import annotations

import hashlib
import json
import sys
import time
import zipfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import build_ota  # noqa: E402
from app import config  # noqa: E402
from app.handlers import app_sync  # noqa: E402
from conftest import make_request  # noqa: E402


def _make_sample_site(base: Path) -> tuple[Path, Path]:
    site = base / "site"
    dl = site / "assets" / "downloads"
    (site / "assets" / "js" / "app2").mkdir(parents=True)
    (site / "assets" / "css").mkdir(parents=True)
    (site / "assets" / "data").mkdir(parents=True)
    (site / "assets" / "md_books").mkdir(parents=True)
    (site / "backend_py" / "app").mkdir(parents=True)
    (site / "tests").mkdir(parents=True)
    dl.mkdir(parents=True)

    (site / "index.html").write_text("<html><body>Yordamchi</body></html>", encoding="utf-8")
    (site / "version.json").write_text('{"build":"20261129-090000"}', encoding="utf-8")
    (site / "manifest.webmanifest").write_text('{"name":"Yordamchi"}', encoding="utf-8")
    (site / "README.md").write_text("# Ignore me", encoding="utf-8")
    (site / "assets" / "css" / "app.css").write_text("body{color:#fff}", encoding="utf-8")
    (site / "assets" / "js" / "app2" / "core.js").write_text("console.log(1);", encoding="utf-8")
    (site / "assets" / "md_books" / "book.md").write_text("# Lugat", encoding="utf-8")
    (site / "assets" / "data" / "snapshot.json").write_text(
        json.dumps({"dict": {"russian": {"items": [{"word_ru": "дом", "word_uz": "uy"}]}}, "topics": []}),
        encoding="utf-8",
    )
    (site / "backend_py" / "app" / "secret.py").write_text("SECRET = 1", encoding="utf-8")
    (site / "tests" / "run.js").write_text("// ignore test", encoding="utf-8")
    return site, dl


def test_build_ota_bundles_and_exclusions(tmp_path):
    site, dl = _make_sample_site(tmp_path)
    (site / "assets" / "img" / "sport").mkdir(parents=True)
    (site / "assets" / "img" / "sport" / "personal.jpg").write_bytes(b"private upload")
    (site / "assets" / "img" / "sport" / "workout.webp").write_bytes(b"public category")
    (site / "assets" / "js" / "linked.js").symlink_to(site / "backend_py" / "app" / "secret.py")
    (dl / "yordamchi.apk").write_bytes(b"apk-binary-payload")
    (dl / "yordamchi_2.1.0_amd64.deb").write_bytes(b"deb-binary-payload")

    manifest = build_ota.generate_ota_release(
        site_root=site,
        out_dir=dl,
        shell_overrides={"android": "2.1.0"},
    )

    assert manifest["schema"] == 1
    assert manifest["web_version"] == "20261129-090000"
    assert manifest["web_bundle_url"] == "/assets/downloads/web-bundle-20261129-090000.zip"
    assert manifest["snapshot_url"] == ""
    assert manifest["snapshot_sha256"] == ""
    assert not list(dl.glob("snapshot-*.json.gz"))

    web_zip = dl / "web-bundle-20261129-090000.zip"
    assert web_zip.is_file()
    assert hashlib.sha256(web_zip.read_bytes()).hexdigest() == manifest["web_sha256"]
    assert web_zip.stat().st_size == manifest["web_size"]

    with zipfile.ZipFile(web_zip) as zf:
        names = set(zf.namelist())
    assert "index.html" in names
    assert "assets/css/app.css" in names
    assert "assets/js/app2/core.js" in names
    assert "assets/md_books/book.md" in names
    assert "backend_py/app/secret.py" not in names
    assert "tests/run.js" not in names
    assert "README.md" not in names
    assert "assets/data/snapshot.json" not in names
    assert "assets/img/sport/personal.jpg" not in names
    assert "assets/img/sport/workout.webp" in names
    assert "assets/js/linked.js" not in names
    assert not any(n.startswith("assets/downloads/") for n in names)

    assert manifest["shell"]["android"]["version"] == "2.1.0"
    assert manifest["shell"]["linux_deb"]["version"] == "2.1.0"
    assert manifest["shell"]["linux_deb"]["url"] == "/assets/downloads/yordamchi_2.1.0_amd64.deb"

    # app_sync.app_manifest shu faylni to'g'ri o'qib qaytarishi kerak
    with patch.object(config.settings, "APP_UPDATES_DIR", dl), patch.object(config.settings, "FRONTEND_ROOT", site):
        resp = app_sync.app_manifest(make_request(), {})
        body = json.loads(bytes(resp.body).decode("utf-8"))
        assert body["success"] is True
        assert body["manifest"]["web_sha256"] == manifest["web_sha256"]


def test_cleanup_old_bundles_keeps_latest_n(tmp_path):
    for i in range(4):
        p = tmp_path / f"web-bundle-20261129-00000{i}.zip"
        p.write_bytes(b"z")
        # Mtime aniq tartibda bo'lishi uchun
        os_utime = (1700000000 + i, 1700000000 + i)
        import os
        os.utime(p, os_utime)

    removed = build_ota.cleanup_old_bundles(tmp_path, "web-bundle-", ".zip", keep=2)
    assert len(removed) == 2
    remaining = sorted(p.name for p in tmp_path.glob("web-bundle-*.zip"))
    assert remaining == ["web-bundle-20261129-000002.zip", "web-bundle-20261129-000003.zip"]

