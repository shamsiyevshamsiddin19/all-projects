'use strict';

const { Readable } = require('node:stream');

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { SyncEngine } = require('./sync-engine');
const { sendCachedMedia, supportsInlineMedia } = require('./offline-files');
const { nonCacheableReadActions, onlineOnlyWriteActions } = require('./api-actions');

const MIME = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  mp4: 'video/mp4',
};

class LocalProxyServer {
  constructor({ store, sync, ota, bundledDir, snapshotFile }) {
    this.store = store;
    this.sync = sync;
    this.ota = ota;
    this.bundledDir = bundledDir;
    this.snapshotFile = snapshotFile;

    this._server = null;
    this._port = 0;
    this._snapshot = null;
  }

  get origin() {
    return `http://127.0.0.1:${this._port}`;
  }

  invalidateSnapshotCache() {
    this._snapshot = null;
  }

  start() {
    return new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => {
        this._handle(req, res).catch((e) => {
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
          }
          res.end(JSON.stringify({ success: false, error: String((e && e.message) || e) }));
        });
      });
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        this._server = srv;
        this._port = srv.address().port;
        resolve(this.origin);
      });
    });
  }

  stop() {
    return new Promise((resolve) => {
      if (!this._server) return resolve();
      const srv = this._server;
      this._server = null;
      if (typeof srv.closeAllConnections === 'function') srv.closeAllConnections();
      srv.close(() => resolve());
    });
  }

  _snap() {
    if (this._snapshot) return this._snapshot;
    if (fs.existsSync(this.store.otaSnapshotFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.store.otaSnapshotFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          this._snapshot = parsed;
          return this._snapshot;
        }
      } catch (_) {}
    }
    if (this.snapshotFile && fs.existsSync(this.snapshotFile)) {
      this._snapshot = JSON.parse(fs.readFileSync(this.snapshotFile, 'utf8'));
      return this._snapshot;
    }
    return { dict: { russian: { items: [], order: [] }, english: { items: [], order: [] } }, topics: [], canned: {} };
  }

  async _readBodyBuffer(req) {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    return Buffer.concat(chunks);
  }

  async _handle(req, res) {
    const u = new URL(req.url || '/', this.origin);
    const reqPath = u.pathname;
    if (reqPath === '/api') {
      await this._api(req, res, u);
    } else if (reqPath.startsWith('/__shell/')) {
      await this._shellEndpoint(res, reqPath);
    } else {
      await this._static(res, reqPath);
    }
  }

  async _shellEndpoint(res, reqPath) {
    let out;
    if (reqPath === '/__shell/sync_now') {
      await this.sync.syncNow();
      out = this.ota.statusPayload();
    } else if (reqPath === '/__shell/check_updates') {
      this.ota.checkUpdates(false).catch(() => {});
      out = this.ota.statusPayload();
    } else if (reqPath === '/__shell/apply_update') {
      this.ota.applyUpdate().catch(() => {});
      out = { ok: true };
    } else {
      out = this.ota.statusPayload();
    }
    res.writeHead(200, { 'Content-Type': MIME.json, 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(out));
  }

  async _static(res, reqPath) {
    let rel = reqPath === '/' ? '/index.html' : reqPath;
    try { rel = decodeURIComponent(rel); } catch (_) {}
    if (rel.includes('..') || rel.includes('\0')) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }

    if (rel === '/service-worker.js') {
      res.writeHead(200, { 'Content-Type': MIME.js, 'Cache-Control': 'no-store' });
      res.end(
        "self.addEventListener('install',function(){self.skipWaiting();});" +
        "self.addEventListener('activate',function(e){" +
        "e.waitUntil(caches.keys().then(function(ks){" +
        "return Promise.all(ks.map(function(k){return caches.delete(k);}));" +
        "}).then(function(){return self.clients.claim();}));});"
      );
      return;
    }

    if (rel === '/assets/data/snapshot.json') {
      const target = fs.existsSync(this.store.otaSnapshotFile)
        ? this.store.otaSnapshotFile
        : this.snapshotFile;
      if (target && fs.existsSync(target)) {
        res.writeHead(200, { 'Content-Type': MIME.json, 'Cache-Control': 'no-store' });
        fs.createReadStream(target).pipe(res);
        return;
      }
    }

    const candidates = [
      path.join(this.store.wwwActiveDir, rel),
      path.join(this.bundledDir, rel),
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        const ext = path.extname(cand).slice(1).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(cand).pipe(res);
        return;
      }
    }

    if (!path.extname(rel)) {
      const idx = fs.existsSync(path.join(this.store.wwwActiveDir, 'index.html'))
        ? path.join(this.store.wwwActiveDir, 'index.html')
        : path.join(this.bundledDir, 'index.html');
      if (fs.existsSync(idx)) {
        res.writeHead(200, { 'Content-Type': MIME.html, 'Cache-Control': 'no-store' });
        fs.createReadStream(idx).pipe(res);
        return;
      }
    }

    res.writeHead(404);
    res.end('not found');
  }

  async _api(req, res, u) {
    const q = Object.fromEntries(u.searchParams.entries());
    const action = q.action || '';
    const ct = String(req.headers['content-type'] || '');

    if (req.method === 'GET' && action === 'media_download') {
      const token = this.store.authToken;
      if (!token) { res.writeHead(401).end(); return; }
      if (sendCachedMedia(this.store, req, res, q)) return;
      try {
        const catalog = this.store.readApiCache('media_list', {}, {});
        const entry = catalog?.files?.find(item => String(item.id) === String(q.id));
        const variant = q.variant === 'stream' ? entry?.stream : null;
        const optimized = typeof variant === 'string' &&
          /^uploads\/media\/video\/[a-z0-9_./-]+$/i.test(variant) && !variant.includes('..');
        const target = new URL(optimized ? '/' + variant : '/api', this.sync.remoteOrigin);
        if (!optimized) target.search = u.search;
        const up = await fetch(target, {
          headers: {
            Authorization: 'Bearer ' + token, 'Accept-Encoding': 'identity',
            ...(req.headers.range ? { Range: req.headers.range } : {})
          },
          signal: AbortSignal.timeout(300000),
        });
        if (!up.ok || !up.body) {
          if (up.body) await up.body.cancel();
          res.writeHead(up.status).end();
          return;
        }
        const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
        for (const name of ['content-type', 'content-disposition', 'content-length', 'content-range', 'accept-ranges']) {
          const value = up.headers.get(name);
          if (value) headers[name] = value;
        }
        res.writeHead(up.status, headers);
        const stream = Readable.fromWeb(up.body);
        stream.on('error', (error) => res.destroy(error));
        res.on('close', () => stream.destroy());
        stream.pipe(res);
      } catch (_) {
        if (res.headersSent) res.destroy();
        else res.writeHead(502).end();
      }
      return;
    }

    if (req.method === 'GET' && action === 'userbot_avatar') {
      const token = this.store.authToken;
      if (!token) {
        res.writeHead(204);
        res.end();
        return;
      }
      try {
        const target = new URL('/api', this.sync.remoteOrigin);
        target.search = u.search;
        const up = await fetch(target.toString(), {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        });
        if (up.status === 200) {
          const buf = Buffer.from(await up.arrayBuffer());
          res.writeHead(200, {
            'Content-Type': up.headers.get('content-type') || MIME.jpg,
            'Cache-Control': 'private, max-age=86400',
          });
          res.end(buf);
          return;
        }
      } catch (_) {}
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'POST' && ct.includes('multipart/form-data')) {
      const token = this.store.authToken;
      if (!token) {
        res.writeHead(401, { 'Content-Type': MIME.json });
        res.end(JSON.stringify({ success: false, error: 'Avtorizatsiya talab qilinadi' }));
        return;
      }
      try {
        const rawBuf = await this._readBodyBuffer(req);
        const target = new URL('/api', this.sync.remoteOrigin);
        target.search = u.search;
        const headers = {
          Authorization: `Bearer ${token}`,
          'Content-Type': ct,
        };
        if (req.headers['x-idempotency-key']) {
          headers['X-Idempotency-Key'] = req.headers['x-idempotency-key'];
        }
        const up = await fetch(target.toString(), {
          method: 'POST',
          headers,
          body: rawBuf,
          signal: AbortSignal.timeout(300000),
        });
        const text = await up.text();
        res.writeHead(up.status, { 'Content-Type': MIME.json, 'Cache-Control': 'no-store' });
        res.end(text || '{}');
      } catch (_) {
        res.writeHead(503, { 'Content-Type': MIME.json });
        res.end(JSON.stringify({ success: false, error: 'Fayl yuklash uchun internet kerak.' }));
      }
      return;
    }

    let body = {};
    if (req.method === 'POST') {
      const buf = await this._readBodyBuffer(req);
      const raw = buf.toString('utf8').trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') body = parsed;
        } catch (_) {}
      }
    }

    if (!action && body.amal) {
      const authRes = await this.sync.handleAuthAmal(body);
      res.writeHead(200, { 'Content-Type': MIME.json, 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(authRes));
      return;
    }

    const out = await this._dispatchHybrid(req, action, q, body);
    this.store.flush();
    res.writeHead(out.statusCode, { 'Content-Type': MIME.json, 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(out.body));
  }

  async _dispatchHybrid(req, action, q, body) {
    const onlineOnly = onlineOnlyWriteActions.has(action);
    const isKnownRead = SyncEngine.isReadAction(action);
    const isRead = isKnownRead || (req.method === 'GET' && !onlineOnly);

    if (isRead) {
      const canCache = isKnownRead && (!nonCacheableReadActions.has(action) || action === 'finance_list');
      const requestBody = req.method === 'POST' ? body : null;
      const cached = canCache && this.store.authToken ? this.store.readApiCache(action, q, requestBody) : null;
      const offlineReady = cached || action === 'storage_bootstrap' ||
        (action === 'get_dict_data' && this.store.readApiCache(action, { lang: q.lang === 'english' ? 'english' : 'russian' }));
      if (action === 'app_manifest' || this.store.authToken) {
        const up = await this.sync.forwardJson({
          method: req.method,
          query: q,
          jsonBody: requestBody,
          includeAuth: action !== 'app_manifest',
          timeoutMs: action === 'userbot_overview' ? 15000 : (offlineReady ? 1500 : 5500),
        });
        if (!up.networkError && up.statusCode >= 200 && up.statusCode < 300) {
          if (canCache && up.body.success !== false) {
            this.store.writeApiCache(action, q, up.body, requestBody);
            this.sync.mirrorReadToStore(action, q, up.body);
            if (action === 'storage_bootstrap') up.body.items = this.store.storage;
          }
          return up;
        }
        if (!up.networkError && up.statusCode < 500 && ![408, 429].includes(up.statusCode)) return up;
      }
      if (action === 'storage_bootstrap') return { statusCode: 200, body: this._dispatchOffline(action, q) };
      if (cached) return { statusCode: 200, body: cached };
      return { statusCode: 200, body: this._dispatchOffline(action, q) };
    }

    const idem = String(req.headers['x-idempotency-key'] || '') || SyncEngine.generateId();
    const canSend = this.store.authToken &&
      (onlineOnly || this.store.queueLength === 0 || await this.sync.flushQueue());
    if (canSend && this.store.authToken) {
      const up = await this.sync.forwardJson({
        method: 'POST',
        query: q,
        jsonBody: body,
        idempotencyKey: idem,
        timeoutMs: 15000,
      });
      if (up.statusCode === 401) return up;
      const retryable = [408, 409, 425, 429].includes(up.statusCode);
      if (!up.networkError && up.statusCode < 500 && (onlineOnly || !retryable)) {
        if (up.statusCode >= 200 && up.statusCode < 300 && up.body?.success !== false) {
          if (!onlineOnly) {
            this.sync.applyLocalMutation(action, body);
            this.sync.applyStorageResolution(action, up.body);
          }
          this.sync.refreshSyncMeta(false).catch(() => {});
        }
        return up;
      }
    }

    if (onlineOnly) {
      return { statusCode: 503, body: { success: false, error: 'Bu amal internet ulanishini talab qiladi.' } };
    }

    const cleanQ = { ...q };
    delete cleanQ.action;
    delete cleanQ._;
    let saved = false;
    try {
      saved = this.store.enqueueMutation({
        id: SyncEngine.generateId(),
        action,
        query: cleanQ,
        body,
        idempotencyKey: idem,
        createdAt: new Date().toISOString(),
        tries: 0,
      });
    } catch (_) {}
    if (!saved) {
      return { statusCode: 507, body: { success: false, error: 'Oflayn o‘zgarish saqlanmadi. Joyni tekshirib, qayta urining.' } };
    }
    this.sync.applyLocalMutation(action, body);
    this.sync.onStatusChanged();
    return { statusCode: 200, body: { success: true, offlineSaved: true } };
  }

  _dispatchOffline(action, q) {
    const ok = (extra = {}) => ({ success: true, ...extra });
    const canned = (key) => {
      const c = this._snap().canned;
      return (c && c[key]) ? { ...c[key] } : ok();
    };

    switch (action) {
      case 'get_dict_data': {
        const lang = q.lang === 'english' ? 'english' : 'russian';
        const d = this.store.readApiCache(action, { lang }) || this._snap().dict?.[lang];
        if (!Array.isArray(d?.items)) return { success: false, error: 'Lug‘at hali yuklab olinmagan.' };
        const order = Array.isArray(d.order) ? d.order : [];
        if (q.mode === 'catalog') {
          const counts = Object.create(null);
          for (const item of d.items) counts[item.category] = (counts[item.category] || 0) + 1;
          return ok({ counts, order: [...new Set([...order, ...Object.keys(counts)])] });
        }
        if (q.mode === 'category') {
          return ok({ items: d.items.filter((item) => item.category === q.category), order: [q.category] });
        }
        if (q.mode === 'search') {
          const term = String(q.q || '').trim().toLowerCase();
          const items = term ? d.items.filter((item) => [item.word_ru, item.word_uz].some(
            (word) => String(word || '').toLowerCase().includes(term))) : [];
          return ok({ items, order });
        }
        return ok({ items: d.items, order });
      }
      case 'get_topics': {
        const lang = q.lang || '';
        const prepared = this.store.authToken && this.store.readApiCache('get_topics', {}, { offline_bundle: true });
        const all = prepared?.topics ?? this._snap().topics ?? [];
        const items = all
          .filter((t) => !lang || t.lang === lang)
          .map((t) => ({
            id: t.id,
            lang: t.lang,
            folder: t.folder,
            name: t.name,
            has_content: Boolean(t.content && String(t.content).length > 0),
          }));
        return ok({ topics: items, items });
      }
      case 'get_topic': {
        const id = Number.parseInt(q.id || '-1', 10);
        const prepared = this.store.authToken && this.store.readApiCache('get_topics', {}, { offline_bundle: true });
        const all = prepared?.topics ?? this._snap().topics ?? [];
        const found = all.find((t) => Number(t.id) === id);
        return found ? ok({ ...found }) : { success: false, error: 'Material topilmadi' };
      }
      case 'storage_bootstrap':
        return ok({ items: this.store.storage, storage: this.store.storage });
      case 'storage_set':
      case 'storage_delete':
      case 'storage_sync':
        return ok({ offlineSaved: true });
      case 'get_mistakes':
        return ok({ mistakes: this.store.mistakes(q.lang || 'russian') });
      case 'get_activity_log':
        return ok({ items: this.store.activity, log: this.store.activity });
      case 'get_structure':
        return canned('get_structure');
      case 'get_quiz_results':
        return canned('quiz_results');
      case 'sport_get_all':
        return canned('sport_get_all');
      case 'get_data': {
        const name = (q.db || '').trim();
        if (!name || name === 'Global_Data') return canned('global_data');
        return ok({ questions: [], solved: [], flags: [] });
      }
      case 'log_client':
      case 'save_state':
        return ok();
      case 'app_manifest':
        return ok({
          manifest: {
            schema: 1,
            web_version: this.ota.currentWebVersion,
            snapshot_version: this.store.activeSnapshotVersion,
            shell: {},
          },
        });
      case 'sync_meta':
        return { success: true, offline: true, revisions: {} };
      default:
        if (action.startsWith('boost_') || action.startsWith('lms_') || action.startsWith('userbot_')) {
          return { success: false, error: 'Bu bo\'lim internet talab qiladi (oflayn rejimda ishlamaydi).' };
        }
        return { success: false, error: `Bu amal oflayn rejimda mavjud emas: ${action}` };
    }
  }
}

module.exports = { LocalProxyServer };
