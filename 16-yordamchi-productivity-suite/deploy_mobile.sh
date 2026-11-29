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
BUILD_TMP="$SCRIPT_DIR/.deploy_tmp"

BUILD_APK=true
for arg in "$@"; do
  [[ "$arg" == "--no-apk" || "$arg" == "--web-only" ]] && BUILD_APK=false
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

# Web bundle ZIP yaratamiz — node_modules va backend_py siz
mkdir -p "$BUILD_TMP"
WEB_ZIP="$BUILD_TMP/web-bundle-$BUILD.zip"
info "ZIP tayyorlanmoqda: web-bundle-$BUILD.zip"
cd "$SAYT_DIR"
zip -r "$WEB_ZIP" . \
  --exclude "*.git*" \
  --exclude "backend_py/*" \
  --exclude "tests/*" \
  --exclude "tools/*" \
  --exclude "node_modules/*" \
  --exclude "*.deploytmp" \
  --exclude ".deploy_tmp/*" \
  -q
WEB_SIZE=$(stat -c%s "$WEB_ZIP")
WEB_SHA=$(sha256sum "$WEB_ZIP" | awk '{print $1}')
ok "Web bundle: $(( WEB_SIZE / 1024 )) KB  sha256: ${WEB_SHA:0:16}..."

# ---------- 2. APK build ----------
if $BUILD_APK; then
  echo
  echo "── 2/5  Android APK build qilinmoqda ───────────────"
  cd "$MOBILE_DIR"
  info "flutter build apk --release ..."
  # pubspec.yaml dagi versiyani BUILD bilan yangilaymiz
  python3 - "$BUILD" <<'PY'
import sys, re, pathlib
build = sys.argv[1]
# Faqat build number (timestamp dan raqam olamiz: YYYYMMDDHHMMSS)
num = build.replace('-', '')
p = pathlib.Path('pubspec.yaml')
txt = p.read_text(encoding='utf-8')
# version: 1.0.0+20261129120000
txt = re.sub(r'^(version:\s*\d+\.\d+\.\d+)\+\S*', lambda m: m.group(1) + '+' + num, txt, flags=re.M)
p.write_text(txt, encoding='utf-8')
print(f"    pubspec.yaml version build: +{num}")
PY
  flutter build apk --release 2>&1 | grep -E "✓|Error|error:|Built|Running" || true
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

# Eski fayllarni tozalash (oxirgi 3 dan ko'p bo'lsa)
info "Eski fayllar tozalanmoqda (3 dan ortiq)..."
"${SSH[@]}" "
  cd '$UPDATES_DIR' 2>/dev/null || exit 0
  ls -t web-bundle-*.zip 2>/dev/null | tail -n +4 | xargs -r rm -f
  ls -t yordamchi-*.apk  2>/dev/null | tail -n +4 | xargs -r rm -f
  echo '    Tozalandi'
" || true

# ---------- 4. app-manifest.json yozish ----------
echo
echo "── 4/5  app-manifest.json yangilanmoqda ────────────"

# pubspec.yaml dan shell versiyasini o'qiymiz
SHELL_VER=$(grep '^version:' "$MOBILE_DIR/pubspec.yaml" | sed 's/version: *//; s/+.*//' | tr -d ' ')
info "Shell versiyasi: $SHELL_VER"

# APK bloklari
if $BUILD_APK && [ -n "$APK_SHA" ]; then
  APK_JSON=$(python3 -c "
import json
print(json.dumps({
  'android': {
    'version': '$SHELL_VER',
    'url': '/assets/downloads/yordamchi-$BUILD.apk',
    'sha256': '$APK_SHA',
    'size': $APK_SIZE
  }
}))
")
else
  APK_JSON="{}"
fi

# app-manifest.json ni serverda yozamiz
"${SSH[@]}" "cat > '$UPDATES_DIR/app-manifest.json'" <<MANIFEST
{
  "schema": 1,
  "web_version": "$BUILD",
  "web_bundle_url": "/assets/downloads/web-bundle-$BUILD.zip",
  "web_sha256": "$WEB_SHA",
  "web_size": $WEB_SIZE,
  "snapshot_version": "",
  "snapshot_url": "",
  "snapshot_sha256": "",
  "snapshot_size": 0,
  "min_native_version": "1.0.0",
  "shell": $APK_JSON
}
MANIFEST

ok "app-manifest.json yozildi"

# ---------- 5. Saytni ham deploy qilish ----------
echo
echo "── 5/5  Sayt fayllari yuklanmoqda ──────────────────"
cd "$SAYT_DIR"

# Asosiy fayllar: index.html, service-worker.js, version.json
for f in index.html service-worker.js version.json; do
  scp -q -i "$KEY" "$f" "$HOST:$SERVER_ROOT/$f.deploytmp"
  "${SSH[@]}" "mv -f '$SERVER_ROOT/$f.deploytmp' '$SERVER_ROOT/$f'"
  ok "$f yuklandi"
done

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
  warn "Server version.json hali yangilanmagan (${SRV:-javobsiz}) — kesh bo'lishi mumkin"
fi

# Manifest tekshirish
MNF=$(curl -sf --max-time 8 "https://y.wstore.uz/api?action=app_manifest" \
  2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('manifest',{}).get('web_version',''))" \
  2>/dev/null || true)
if [ "$MNF" = "$BUILD" ]; then
  ok "app_manifest API tasdiqlandi: $BUILD"
else
  warn "app_manifest API hali eski: ${MNF:-javobsiz}"
fi

# ---------- Tozalash ----------
rm -rf "$BUILD_TMP"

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
