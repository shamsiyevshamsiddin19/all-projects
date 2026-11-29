#!/usr/bin/env bash
# Ommaviy veb fayllarini ilova ichiga ko'chiradi.
#
# NIMA UCHUN SKRIPT: `assets/www/` git'da SAQLANMAYDI — u yordamchi-sayt/
# dan olinadigan nusxa. Ikki joyda saqlansa, ular muqarrar bir-biridan
# uzoqlashib ketardi (saytda tuzatilgan xato ilovada qolib ketardi).
# Shuning uchun APK yasashdan oldin doim shu skript ishga tushiriladi.
set -euo pipefail
cd "$(dirname "$0")"

SITE="${YORDAMCHI_SITE:-$(cd "$(dirname "$0")/../yordamchi-sayt" && pwd)}"
[ -d "$SITE" ] || { echo "Sayt topilmadi: $SITE"; exit 1; }

rm -rf assets/www
mkdir -p assets/www
rsync -a --no-links \
  --exclude 'backend_py/' --exclude 'database/' --exclude 'yordamchi-app/' \
  --exclude 'assets/downloads/' --exclude 'assets/data/' --exclude 'uploads/' --exclude 'logs/' \
  --exclude 'tests/' --exclude 'tools/' --exclude 'deploy.sh' --exclude '.*' \
  --include '/assets/md_books/***' --exclude '*.md' \
  --include '/assets/img/sport/**/' --include '/assets/img/sport/**.webp' \
  --exclude '/assets/img/sport/**' \
  "$SITE/" assets/www/
echo "Sayt ko'chirildi: $(du -sh assets/www | cut -f1)"
