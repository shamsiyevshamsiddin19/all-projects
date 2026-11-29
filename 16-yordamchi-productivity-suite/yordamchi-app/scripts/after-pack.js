'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Linux (`deb` va `AppImage`) uchun Ubuntu 24.04 AppArmor / SUID sandbox
 * muammosini hamda `ELECTRON_RUN_AS_NODE=1` muhit xatosini avtomatik hal qiluvchi
 * ishga tushirish qobig'ini yaratadi.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return;

  const execName = 'yordamchi';
  const binPath = path.join(context.appOutDir, execName);
  const realBinPath = path.join(context.appOutDir, `${execName}-bin`);

  if (!fs.existsSync(binPath) || fs.existsSync(realBinPath)) return;

  fs.renameSync(binPath, realBinPath);
  const wrapper = `#!/bin/sh
unset ELECTRON_RUN_AS_NODE
HERE="$(CDPATH= cd -- "$(dirname -- "$(readlink -f -- "$0")")" && pwd)"
EXTRA=""
if [ -n "$APPIMAGE" ] || [ ! -u "$HERE/chrome-sandbox" ]; then
  if [ -r /proc/sys/kernel/apparmor_restrict_unprivileged_userns ] && [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = "1" ]; then
    EXTRA="--no-sandbox"
  elif [ ! -u "$HERE/chrome-sandbox" ]; then
    EXTRA="--no-sandbox"
  fi
fi
exec "$HERE/${execName}-bin" $EXTRA "$@"
`;
  fs.writeFileSync(binPath, wrapper, { mode: 0o755 });
  fs.chmodSync(realBinPath, 0o755);
};

