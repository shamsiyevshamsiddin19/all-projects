'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { installDeb } = require('../src/deb-installer');

test('DEB yangilanishi Polkit orqali paket o‘rnatuvchiga uzatiladi', async () => {
  const file = '/tmp/update with spaces.deb';
  await installDeb(file, (command, args, options) => {
    assert.equal(command, '/usr/bin/pkexec');
    assert.deepEqual(args, ['/usr/bin/apt-get', 'install', '--yes', '--', file]);
    assert.equal(options.stdio, 'ignore');
    const child = new EventEmitter();
    process.nextTick(() => child.emit('close', 0));
    return child;
  });
});

test('O‘rnatish rad etilishi muvaffaqiyat sifatida qaytmaydi', async () => {
  await assert.rejects(installDeb('/tmp/update.deb', () => {
    const child = new EventEmitter();
    process.nextTick(() => child.emit('close', 126));
    return child;
  }), /ruxsat berilmadi/);
  await assert.rejects(installDeb('relative.deb'), /manzili noto‘g‘ri/);
});
