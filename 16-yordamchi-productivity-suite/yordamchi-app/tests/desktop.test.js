'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

const { extractZipBuffer, isSafeRelativePath } = require('../src/zip-extract');
const { DesktopStore } = require('../src/store');
const { SyncEngine } = require('../src/sync-engine');
const { DesktopOtaUpdater, compareSemver } = require('../src/ota-updater');
const { LocalProxyServer } = require('../src/local-proxy');

test('ZIP himoyasi va Python zipfile bilan mosligi', () => {
  assert.equal(isSafeRelativePath('assets/js/app.js'), true);
  assert.equal(isSafeRelativePath('../etc/passwd'), false);
  assert.equal(isSafeRelativePath('/etc/shadow'), false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-zip-'));
  try {
    const zipPath = path.join(tmp, 'test.zip');
    execFileSync(process.env.YORDAMCHI_PYTHON || 'python3', [
      '-c',
      `import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'w', compression=zipfile.ZIP_DEFLATED) as z:
    z.writestr('index.html', '<html><body>Hello</body></html>')
    z.writestr('../evil.txt', 'nope')
    z.writestr('assets/test.txt', 'ok')`,
      zipPath,
    ]);
    const dest = path.join(tmp, 'out');
    const count = extractZipBuffer(fs.readFileSync(zipPath), dest);
    assert.equal(count, 2);
    assert.equal(fs.readFileSync(path.join(dest, 'index.html'), 'utf8'), '<html><body>Hello</body></html>');
    assert.equal(fs.existsSync(path.join(tmp, 'evil.txt')), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('DesktopStore, SyncEngine FIFO va LocalProxy gibrid oqimi', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-desk-'));
  const remoteCalls = [];
  let failRemote = false;

  const upstream = http.createServer(async (req, res) => {
    if (failRemote) {
      res.destroy();
      return;
    }
    const u = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    remoteCalls.push({
      method: req.method,
      action: u.searchParams.get('action') || body.amal,
      auth: req.headers.authorization || '',
      idem: req.headers['x-idempotency-key'] || '',
      body,
    });

    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (body.amal === 'kod_bilan_kirish') {
      res.end(JSON.stringify({ holat: true, kirganmi: true, app_token: 'ym_secret_desktop_1', token_id: 99, ism: 'Owner' }));
      return;
    }
    if (u.searchParams.get('action') === 'sync_meta') {
      res.end(JSON.stringify({ success: true, revisions: { storage: '1|1' } }));
      return;
    }
    res.end(JSON.stringify({ success: true, echoed: body }));
  });

  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  const remoteOrigin = `http://127.0.0.1:${upstream.address().port}`;

  let proxy = null;
  try {
    const store = new DesktopStore({
      rootDir: path.join(tmp, 'data'),
      cacheDir: path.join(tmp, 'cache'),
      encryptFn: (s) => Buffer.from(`enc:${s}`),
      decryptFn: (b) => b.toString('utf8').replace(/^enc:/, ''),
    });
    store.init();

    const wwwDir = path.join(tmp, 'www');
    fs.mkdirSync(wwwDir, { recursive: true });
    fs.writeFileSync(path.join(wwwDir, 'index.html'), '<html><body>Yordamchi Desktop</body></html>');
    fs.writeFileSync(path.join(wwwDir, 'version.json'), JSON.stringify({ build: '20261129-090000' }));

    const snapFile = path.join(tmp, 'snapshot.json');
    fs.writeFileSync(snapFile, JSON.stringify({
      dict: { russian: { items: [{ word_ru: 'мир', word_uz: 'dunyo' }], order: ['A'] } },
      topics: [],
      canned: {},
    }));

    const sync = new SyncEngine({ store, remoteOrigin, shellVersion: '2.0.0' });
    const ota = new DesktopOtaUpdater({ store, bundledDir: wwwDir, remoteOrigin, shellVersion: '2.0.0' });
    ota.initMetadata();

    proxy = new LocalProxyServer({ store, sync, ota, bundledDir: wwwDir, snapshotFile: snapFile });
    const localOrigin = await proxy.start();

    // 1. Login Intercept: token store'ga tushadi, WebView'ga qaytmaydi
    const loginResp = await fetch(`${localOrigin}/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amal: 'kod_bilan_kirish', kod: 'ABCD1234EF56' }),
    }).then((r) => r.json());
    assert.equal(loginResp.holat, true);
    assert.equal(loginResp.app_token, undefined);
    assert.equal(store.authToken, 'ym_secret_desktop_1');

    // 2. Oflayn yozish -> navbatga tushadi (Idempotency-Key saqlanadi)
    failRemote = true;
    const offWrite = await fetch(`${localOrigin}/api?action=storage_set`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': 'desktop-idem-1' },
      body: JSON.stringify({ key: 'k_off', value: 'v_off' }),
    }).then((r) => r.json());
    assert.equal(offWrite.offlineSaved, true);
    assert.equal(store.queueLength, 1);
    assert.equal(store.storage.k_off, 'v_off');

    // 3. Tarmoq qaytishi bilan FIFO flushQueue asl Idempotency-Key + Bearer token yuboradi
    failRemote = false;
    const drained = await sync.flushQueue();
    assert.equal(drained, true);
    assert.equal(store.queueLength, 0);
    const syncedCall = remoteCalls.find((c) => c.action === 'storage_set');
    assert.ok(syncedCall);
    assert.equal(syncedCall.auth, 'Bearer ym_secret_desktop_1');
    assert.equal(syncedCall.idem, 'desktop-idem-1');

    // 4. Semver & OTA rollback
    assert.ok(compareSemver('2.1.0', '2.0.0') > 0);
    fs.mkdirSync(store.wwwActiveDir, { recursive: true });
    fs.writeFileSync(path.join(store.wwwActiveDir, 'version.json'), '{"build":"bad"}');
    fs.mkdirSync(store.wwwPrevDir, { recursive: true });
    fs.writeFileSync(path.join(store.wwwPrevDir, 'version.json'), '{"build":"good"}');
    store.saveMeta({ pendingOtaVersion: 'bad', otaFailCount: 1 });
    ota.initMetadata();
    assert.equal(store.activeWebVersion, 'good');
  } finally {
    if (proxy) await proxy.stop();
    if (typeof upstream.closeAllConnections === 'function') upstream.closeAllConnections();
    await new Promise((r) => upstream.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Server javobini kutishda navbatga qo‘shilgan yozuv saqlanadi', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-queue-'));
  try {
    const store = new DesktopStore({ rootDir });
    store.init();
    store.saveAuth({ token: 'test-token' });
    const sync = new SyncEngine({ store });
    const calls = [];
    let finishFirst;
    let signalFirst;
    const firstStarted = new Promise((resolve) => { signalFirst = resolve; });
    const firstResponse = new Promise((resolve) => { finishFirst = resolve; });
    sync.forwardJson = ({ idempotencyKey }) => {
      calls.push(idempotencyKey);
      if (calls.length === 1) {
        signalFirst();
        return firstResponse;
      }
      return Promise.resolve({ statusCode: 200, body: { success: true } });
    };
    store.enqueueMutation({ id: 'first', action: 'storage_set', idempotencyKey: 'first-key' });
    const flushing = sync.flushQueue();
    await firstStarted;
    store.enqueueMutation({ id: 'second', action: 'storage_set', idempotencyKey: 'second-key' });
    finishFirst({ statusCode: 409, body: { success: false } });
    assert.equal(await flushing, false);
    assert.deepEqual(store.queue.map((item) => item.id), ['first', 'second']);
    assert.equal(await sync.flushQueue(), true);
    assert.deepEqual(calls, ['first-key', 'first-key', 'second-key']);
    const reloaded = new DesktopStore({ rootDir });
    reloaded.init();
    assert.equal(reloaded.queueLength, 0);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('SQLite migration preserves old data and replays pending edits after reopening', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-sqlite-'));
  try {
    fs.writeFileSync(path.join(root, 'store.json'), JSON.stringify({ storage: { grade: '3' } }));
    fs.writeFileSync(path.join(root, 'sync_queue.json'), JSON.stringify([{
      id: 'pending', action: 'storage_sync', body: { ops: [{ key: 'grade', type: 'set', value: '4' }] },
    }]));
    const store = new DesktopStore({ rootDir: root });
    store.init();
    assert.equal(store.storage.grade, '4');
    assert.equal(store.queueLength, 1);
    assert.equal(fs.readFileSync(path.join(root, 'offline.sqlite3')).subarray(0, 15).toString(), 'SQLite format 3');
    store.settleMutation('pending');
    const reopened = new DesktopStore({ rootDir: root });
    reopened.init();
    assert.equal(reopened.storage.grade, '4');
    assert.equal(reopened.queueLength, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
