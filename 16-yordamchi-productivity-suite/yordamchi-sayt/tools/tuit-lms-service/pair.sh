#!/usr/bin/env bash
# Start a temporary browser for the owner to complete OneID over SSH.
set -euo pipefail
umask 077

cd /opt/yordamchi/tuit-lms
export PLAYWRIGHT_BROWSERS_PATH="$PWD/browsers"
export DISPLAY=:84
pairing=$(mktemp -d "$PWD/pair.XXXXXX")
export XAUTHORITY="$pairing/Xauthority"
xvnc_pid=
proxy_pid=

cleanup() {
  if [[ -n "$proxy_pid" ]]; then kill "$proxy_pid" 2>/dev/null || true; fi
  if [[ -n "$xvnc_pid" ]]; then kill "$xvnc_pid" 2>/dev/null || true; fi
  if [[ -d "$pairing/viewer" ]]; then
    find "$pairing/viewer" -maxdepth 1 -type l -delete
    rm -f "$pairing/viewer/mandatory.json"
    rmdir "$pairing/viewer"
  fi
  rm -f "$pairing/passwd" "$XAUTHORITY"
  rmdir "$pairing"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

pair_secret=$(openssl rand -hex 4)
printf '%s\n' "$pair_secret" | vncpasswd -f > "$pairing/passwd"
mkdir "$pairing/viewer"
for item in "$PWD"/novnc/*; do
  [[ ${item##*/} == mandatory.json ]] || ln -s "$item" "$pairing/viewer/"
done
printf '{"autoconnect":"true","resize":"scale","password":"%s"}\n' "$pair_secret" > "$pairing/viewer/mandatory.json"
touch "$XAUTHORITY"
xauth -f "$XAUTHORITY" add "$DISPLAY" . "$(openssl rand -hex 16)"
Xvnc "$DISPLAY" -geometry 1152x800 -depth 24 -nolisten tcp -localhost=1 -rfbport 5984 \
  -SecurityTypes VncAuth -PasswordFile "$pairing/passwd" -AcceptCutText=0 -SendCutText=0 \
  -auth "$XAUTHORITY" &
xvnc_pid=$!
venv/bin/websockify --web "$pairing/viewer" 127.0.0.1:6084 127.0.0.1:5984 &
proxy_pid=$!
printf 'OneID confirmation viewer is starting\n'

for attempt in {1..30}; do
  if [[ -S /tmp/.X11-unix/X84 ]] && curl -fsS -o /dev/null http://127.0.0.1:6084/vnc.html; then
    break
  fi
  kill -0 "$xvnc_pid" "$proxy_pid"
  sleep 1
done
kill -0 "$xvnc_pid" "$proxy_pid"
venv/bin/python worker.py pair
