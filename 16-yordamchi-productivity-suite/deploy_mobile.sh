#!/usr/bin/env bash
# =============================================================================
# deploy_mobile.sh — Yordamchi mobil ilovasi to'liq avtomatik deploy
#
# Nima qiladi:
#   1. Web bundle (sayt) ga versiya berib ZIP ga to'playdi
#   2. APK build qiladi (ixtiyoriy --no-apk bilan o'tkazib yuborish mumkin)
#   3. Ikkalasini serverga yuklab SHA-256 hisoblab app-manifest.json yozadi
#   4. Telefon 90 soniya ichida o'zi yangilanadi (web avtomatik, APK — 1 tap)
#
# Ishlatish:
#   ./deploy_mobile.sh              # web + APK
#   ./deploy_mobile.sh --no-apk    # faqat web bundle
#   ./deploy_mobile.sh --web-only  # faqat web bundle (--no-apk bilan bir xil)
#
# Sozlamalar (environment):
#   YORDAMCHI_HOST   SSH host (default: opc@82.70.41.85)
#   YORDAMCHI_KEY    SSH kalit fayl (default: ~/.ssh/oracle_yangi)
# =============================================================================

set -euo pipefail

# ---------- Ranglar ----------
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'
ok()   { echo -e "${GREEN}  ✓${NC}  $*"; }
info() { echo -e "${BLUE}  →${NC}  $*"; }
warn() { echo -e "${YELLOW}  ⚠${NC}  $*"; }
err()  { echo -e "${RED}  ✗${NC}  $*" >&2; }

# ---------- Sozlamalar ----------
HOST="${YORDAMCHI_HOST:-opc@82.70.41.85}"
KEY="${YORDAMCHI_KEY:-$HOME/.ssh/oracle_yangi}"
SERVER_ROOT="/opt/yordamchi/Yordamchisayt"
UPDATES_DIR="$SERVER_ROOT/assets/downloads"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "$HOST")

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SAYT_DIR="$SCRIPT_DIR/yordamchi-sayt"
MOBILE_DIR="$SCRIPT_DIR/yordamchi-mobile"
BUILD_TMP=$(mktemp -d)
trap 'rm -rf "$BUILD_TMP"' EXIT

BUILD_APK=true
SKIP_SMOKE=false
for arg in "$@"; do
  [[ "$arg" == "--no-apk" || "$arg" == "--web-only" ]] && BUILD_APK=false
  [[ "$arg" == "--skip-smoke" ]] && SKIP_SMOKE=true
done

# ---------- Build versiya raqami ----------
BUILD="$(date +%Y%m%d-%H%M%S)"
echo
echo -e "${BLUE}╔══════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║   Yordamchi Mobile Deploy  │  $BUILD   ║${NC}"
echo -e "${BLUE}╚══════════════════════════════════════════════╝${NC}"
echo

# ---------- 1. Web bundle tayyorlash ----------
echo "── 1/5  Web bundle tayyorlanmoqda ──────────────────"

cd "$SAYT_DIR"

if ! $SKIP_SMOKE && command -v node >/dev/null 2>&1 && [[ -f tools/smoke-check.js ]]; then
  node tools/smoke-check.js
fi

# version.json va service-worker ga build raqamini yozamiz
python3 - "$BUILD" <<'PY'
import re, sys, json, pathlib
build = sys.argv[1]
idx = pathlib.Path('index.html')
html = idx.read_text(encoding='utf-8')
html = re.sub(r'(\.(?:js|css|webmanifest))\?v=[^"\']*', r'\1?v=' + build, html)
html = re.sub(r'(<meta name="app-build" content=")[^"]*(")', r'\g<1>' + build + r'\g<2>', html)
idx.write_text(html, encoding='utf-8')

sw = pathlib.Path('service-worker.js')
sw.write_text(re.sub(r"^const VERSION = .*$",
                     "const VERSION = '%s';" % build,
                     sw.read_text(encoding='utf-8'), count=1, flags=re.M),
              encoding='utf-8')

pathlib.Path('version.json').write_text(
    json.dumps({"build": build}, ensure_ascii=False) + "\n", encoding='utf-8')
print("    version.json, index.html, service-worker.js yangilandi")
PY

# Veb paketga faqat ommaviy fayllar kiradi.
WEB_ZIP="$BUILD_TMP/web-bundle-$BUILD.zip"
python3 - "$BUILD_TMP" "$BUILD" <<'PY_OTA'
from pathlib import Path
import sys

sys.path.insert(0, str(Path.cwd() / "tools"))
from build_ota import build_web_bundle

build_web_bundle(Path.cwd(), Path(sys.argv[1]), sys.argv[2])
PY_OTA
WEB_SIZE=$(stat -c%s "$WEB_ZIP")
WEB_SHA=$(sha256sum "$WEB_ZIP" | awk '{print $1}')
ok "Web bundle: $(( WEB_SIZE / 1024 )) KB  sha256: ${WEB_SHA:0:16}..."

# ---------- 2. APK build ----------
if $BUILD_APK; then
  echo
  echo "── 2/5  Android APK build qilinmoqda ───────────────"
  cd "$MOBILE_DIR"
  info "flutter build apk --release ..."
  ./build-assets.sh
  flutter build apk --release
  APK_SRC="$MOBILE_DIR/build/app/outputs/flutter-apk/app-release.apk"
  if [ ! -f "$APK_SRC" ]; then
    err "APK topilmadi: $APK_SRC"
    exit 1
  fi
  APK_DEST="$BUILD_TMP/yordamchi-$BUILD.apk"
  cp "$APK_SRC" "$APK_DEST"
  APK_SIZE=$(stat -c%s "$APK_DEST")
  APK_SHA=$(sha256sum "$APK_DEST" | awk '{print $1}')
  ok "APK: $(( APK_SIZE / 1024 / 1024 )) MB  sha256: ${APK_SHA:0:16}..."
else
  warn "APK build o'tkazib yuborildi (--no-apk)"
  APK_DEST=""
  APK_SIZE=0
  APK_SHA=""
  BUILD_APK=false
fi

# ---------- 3. Serverga yuklash ----------
echo
echo "── 3/5  Serverga yuklanmoqda ───────────────────────"

# downloads papkasini yaratamiz
"${SSH[@]}" "mkdir -p '$UPDATES_DIR'"

# Web bundle yuklash
info "Web bundle yuklanmoqda..."
scp -q -i "$KEY" "$WEB_ZIP" "$HOST:$UPDATES_DIR/web-bundle-$BUILD.zip.tmp"
"${SSH[@]}" "mv -f '$UPDATES_DIR/web-bundle-$BUILD.zip.tmp' '$UPDATES_DIR/web-bundle-$BUILD.zip'"
ok "web-bundle-$BUILD.zip yuklandi"

# APK yuklash
if $BUILD_APK && [ -f "$APK_DEST" ]; then
  info "APK yuklanmoqda (bu biroz vaqt olishi mumkin)..."
  scp -i "$KEY" "$APK_DEST" "$HOST:$UPDATES_DIR/yordamchi-$BUILD.apk.tmp"
  "${SSH[@]}" "mv -f '$UPDATES_DIR/yordamchi-$BUILD.apk.tmp' '$UPDATES_DIR/yordamchi-$BUILD.apk'"
  ok "yordamchi-$BUILD.apk yuklandi"
fi

# Yangi APK chiqmasa Android yozuvi va boshqa platformalar saqlanadi.
SHELL_VER=$(sed -n 's/^version: *\([^+]*\).*/\1/p' "$MOBILE_DIR/pubspec.yaml")
OLD_MANIFEST="$BUILD_TMP/previous-manifest.json"
"${SSH[@]}" "if test -f '$UPDATES_DIR/app-manifest.json'; then cat '$UPDATES_DIR/app-manifest.json'; else echo '{}'; fi" > "$OLD_MANIFEST"
python3 - "$BUILD_TMP" "$BUILD" "$WEB_SHA" "$WEB_SIZE" "$SHELL_VER" "$APK_SHA" "$APK_SIZE" <<'PY_MANIFEST'
import json
from pathlib import Path
import sys

out, build, web_sha, web_size, apk_version, apk_sha, apk_size = sys.argv[1:]
directory = Path(out)
old = json.loads((directory / "previous-manifest.json").read_text())
shells = old.get("shell") or {}
if apk_sha:
    shells["android"] = {
        "version": apk_version,
        "url": f"/assets/downloads/yordamchi-{build}.apk",
        "sha256": apk_sha,
        "size": int(apk_size),
    }
manifest = {
    "schema": 1,
    "web_version": build,
    "web_bundle_url": f"/assets/downloads/web-bundle-{build}.zip",
    "web_sha256": web_sha,
    "web_size": int(web_size),
    "snapshot_version": "",
    "snapshot_url": "",
    "snapshot_sha256": "",
    "snapshot_size": 0,
    "min_native_version": old.get("min_native_version") or "1.0.0",
    "shell": shells,
}
(directory / "app-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
PY_MANIFEST
scp -q -i "$KEY" "$BUILD_TMP/app-manifest.json" "$HOST:$UPDATES_DIR/.app-manifest-$BUILD.tmp"

# ---------- 5. Saytni ham deploy qilish ----------
echo
echo "── 5/5  Sayt fayllari yuklanmoqda ──────────────────"
cd "$SAYT_DIR"

# Faqat ommaviy paketdagi statik resurslar saytga chiqariladi.
unzip -Z1 "$WEB_ZIP" | awk '/^assets\// || /^manifest\.webmanifest$/ || /^favicon\.ico$/' > "$BUILD_TMP/web-files.txt"
RSYNC_RSH="ssh -i $(printf '%q' "$KEY") -o StrictHostKeyChecking=accept-new" \
  rsync -a --delay-updates --files-from="$BUILD_TMP/web-files.txt" ./ "$HOST:$SERVER_ROOT/"
for f in service-worker.js index.html version.json; do
  scp -q -i "$KEY" "$f" "$HOST:$SERVER_ROOT/$f.$BUILD.tmp"
  "${SSH[@]}" "mv -f '$SERVER_ROOT/$f.$BUILD.tmp' '$SERVER_ROOT/$f'"
  ok "$f yuklandi"
done
"${SSH[@]}" "mv -f '$UPDATES_DIR/.app-manifest-$BUILD.tmp' '$UPDATES_DIR/app-manifest.json'"

# ---------- Tekshirish ----------
echo
echo "── Tekshiruv ────────────────────────────────────────"

# Serverdan version.json ni tekshirish
sleep 2
SRV=""
for i in 1 2 3 4 5; do
  SRV=$(curl -sf --max-time 8 "https://y.wstore.uz/version.json?t=$(date +%s)$i" \
    2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('build',''))" \
    2>/dev/null || true)
  [ "$SRV" = "$BUILD" ] && break
  sleep 2
done

if [ "$SRV" = "$BUILD" ]; then
  ok "Server version.json tasdiqlandi: $BUILD"
else
  err "Server version.json tasdiqlanmadi (${SRV:-javobsiz})"
  exit 1
fi

# Manifest tekshirish
MNF=$(curl -sf --max-time 8 "https://y.wstore.uz/api?action=app_manifest" \
  2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('manifest',{}).get('web_version',''))" \
  2>/dev/null || true)
if [ "$MNF" = "$BUILD" ]; then
  ok "app_manifest API tasdiqlandi: $BUILD"
else
  err "app_manifest API tasdiqlanmadi: ${MNF:-javobsiz}"
  exit 1
fi

# ---------- Yakuniy xabar ----------
echo
echo -e "${GREEN}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║  ✓  Deploy tugadi!  Build: $BUILD  ║${NC}"
echo -e "${GREEN}╠══════════════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║  Web yangilanish:  AVTOMATIK  (90 soniyada)          ║${NC}"
if $BUILD_APK; then
echo -e "${GREEN}║  APK yangilanish:  Telefonda 1 marta 'O'rnatish'     ║${NC}"
fi
echo -e "${GREEN}║  Sayt:  https://y.wstore.uz                          ║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════════════════════╝${NC}"
echo
