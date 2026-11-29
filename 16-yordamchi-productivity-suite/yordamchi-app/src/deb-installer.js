'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');

function installDeb(filePath, launch = spawn) {
  if (!path.isAbsolute(filePath) || path.extname(filePath) !== '.deb') {
    return Promise.reject(new Error('O‘rnatish paketi manzili noto‘g‘ri.'));
  }
  return new Promise((resolve, reject) => {
    // Polkit kompyuter parolini o‘zining himoyalangan oynasida so‘raydi.
    const child = launch('/usr/bin/pkexec', ['/usr/bin/apt-get', 'install', '--yes', '--', filePath], {
      stdio: 'ignore',
    });
    child.once('error', () => reject(new Error('O‘rnatish oynasi ochilmadi. Kompyuterda polkit o‘rnatilganini tekshiring.')));
    child.once('close', (code) => {
      if (code === 0) resolve();
      else if (code === 126 || code === 127) reject(new Error('O‘rnatishga ruxsat berilmadi. Yangilashni qayta bosib, kompyuter parolini kiriting.'));
      else reject(new Error('Paket o‘rnatilmadi. Internet ulanishini tekshirib, qayta urining.'));
    });
  });
}

module.exports = { installDeb };
