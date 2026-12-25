#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:=$HOME/Android/Sdk}"
export ANDROID_HOME
export PATH="$ANDROID_HOME/build-tools/36.0.0:$PATH"
output=${1:-"$PWD/app/build/outputs/Mening-TV.apk"}
mkdir -p "$(dirname "$output")"
"${GRADLE:-gradle}" :app:assembleRelease --console plain
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node catalog.cjs "$tmp"
unsigned=app/build/outputs/apk/release/app-release-unsigned.apk
unzip -p "$unsigned" assets/channels.json | cmp - "$tmp/channels.json"
zipalign -f -P 16 4 "$unsigned" "$tmp/aligned.apk"
umask 077
keys="$HOME/.config/mening-tv/android"
mkdir -p "$keys"
if [[ ! -e "$keys/release.p12" && ! -e "$keys/pass" ]]; then
    openssl rand -hex 32 > "$keys/pass"
    keytool -genkeypair -noprompt -alias meningtv -keyalg RSA -keysize 3072 \
        -sigalg SHA256withRSA -validity 10000 -dname 'CN=Mening TV, O=Mening TV, C=UZ' \
        -storetype PKCS12 -keystore "$keys/release.p12" -storepass:file "$keys/pass"
fi
apksigner sign --ks "$keys/release.p12" --ks-key-alias meningtv --ks-pass file:"$keys/pass" \
    --out "$tmp/signed.apk" "$tmp/aligned.apk"
apksigner verify --verbose "$tmp/signed.apk"
zipalign -c -P 16 4 "$tmp/signed.apk"
install -m 600 "$tmp/signed.apk" "$output"
echo "$output"
