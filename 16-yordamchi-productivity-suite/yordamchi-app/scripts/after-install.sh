#!/bin/bash
set -e

if [ -f /opt/Yordamchi/chrome-sandbox ]; then
    chown root:root /opt/Yordamchi/chrome-sandbox || true
    chmod 4755 /opt/Yordamchi/chrome-sandbox || true
fi

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications || true
fi

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t /usr/share/icons/hicolor || true
fi

