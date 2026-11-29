'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { LocalProxyServer } = require('../src/local-proxy');
const { DesktopStore } = require('../src/store');
const { SyncEngine } = require('../src/sync-engine');

test('Boostday rejasi POST tanasi bo‘yicha alohida keshlanadi', async (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-api-'));
  const store = new DesktopStore({ rootDir });
  store.init();
  store.saveAuth({ token: 'fixture' });
  const sync = new SyncEngine({ store });
  const proxy = new LocalProxyServer({ store, sync });
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  let online = true;
  let status = 200;
  sync.forwardJson = async ({ jsonBody }) => online
    ? { statusCode: status, body: { success: status === 200, id: jsonBody.id } }
    : { statusCode: 503, body: { success: false }, networkError: true };

  function request(action, body) {
    return proxy._dispatchHybrid({ method: 'POST', headers: {} }, action, { action }, body);
  }

  assert.equal((await request('boost_get', { id: 1 })).body.id, 1);
  assert.equal((await request('boost_get', { id: 2 })).body.id, 2);
  status = 403;
  assert.equal((await request('boost_get', { id: 1 })).statusCode, 403);
  online = false;
  assert.equal((await request('boost_get', { id: 1 })).body.id, 1);
  assert.equal((await request('boost_get', { id: 2 })).body.id, 2);
  assert.equal((await request('boost_get', { id: 3 })).body.success, false);
  assert.equal((await request('lms_connect', { login: 'fixture', password: 'fixture' })).statusCode, 503);
  assert.equal(store.queueLength, 0);
});

test('Avvalgi GET keshi ishlaydi, tanali POST uchun ishlatilmaydi', (t) => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-cache-'));
  const store = new DesktopStore({ rootDir });
  store.init();
  t.after(() => fs.rmSync(rootDir, { recursive: true, force: true }));
  const hash = crypto.createHash('sha256').update('get_dict_data?lang=russian').digest('hex');
  fs.writeFileSync(path.join(store.apiCacheDir, `${hash}.json`), '{"success":true}');
  assert.deepEqual(store.readApiCache('get_dict_data', { lang: 'russian' }), { success: true });
  assert.equal(store.readApiCache('get_dict_data', { lang: 'russian' }, { query: 'other' }), null);
});
