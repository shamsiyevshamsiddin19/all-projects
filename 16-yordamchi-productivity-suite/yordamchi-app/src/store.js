'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { legacyCacheReadActions } = require('./api-actions');

/**
 * Kompyuter ilovasining doimiy disk xotirasi (`store.json`, `auth.json`,
 * `meta.json`, `sync_queue.json`, `api_cache/`, `ota/`).
 * Barcha yozuvlar atomik (`tmp -> rename`) bajariladi.
 */
class DesktopStore {
  constructor(opts = {}) {
    this.root = opts.rootDir;
    this.cacheDir = opts.cacheDir || path.join(this.root, 'cache');
    this.encryptFn = opts.encryptFn || null;
    this.decryptFn = opts.decryptFn || null;

    this.apiCacheDir = path.join(this.root, 'api_cache');
    this.otaDir = path.join(this.root, 'ota');
    this.wwwActiveDir = path.join(this.otaDir, 'www_active');
    this.wwwPrevDir = path.join(this.otaDir, 'www_prev');
    this.wwwStagingDir = path.join(this.otaDir, 'www_staging');
    this.updatesDir = path.join(this.cacheDir, 'updates');
    this.otaSnapshotFile = path.join(this.otaDir, 'snapshot.json');

    this._dbFile = path.join(this.root, 'store.json');
    this._authFile = path.join(this.root, 'auth.json');
    this._metaFile = path.join(this.root, 'meta.json');
    this._queueFile = path.join(this.root, 'sync_queue.json');

    this._data = { storage: {}, mistakes: {}, activity: [] };
    this._auth = {};
    this._meta = {};
    this._queue = [];
    this._dirty = false;
  }

  init() {
    for (const d of [this.root, this.apiCacheDir, this.otaDir, this.updatesDir]) {
      fs.mkdirSync(d, { recursive: true });
    }
    const db = this._readJsonMap(this._dbFile, true);
    this._data = {
      storage: (db.storage && typeof db.storage === 'object') ? db.storage : {},
      mistakes: (db.mistakes && typeof db.mistakes === 'object') ? db.mistakes : {},
      activity: Array.isArray(db.activity) ? db.activity : [],
    };
    this._auth = this._readJsonMap(this._authFile, false);
    this._meta = this._readJsonMap(this._metaFile, false);
    this._queue = this._readJsonList(this._queueFile);
  }

  _readJsonMap(file, quarantine) {
    if (!fs.existsSync(file)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      if (quarantine) {
        try { fs.renameSync(file, `${file}.buzuq`); } catch (_) {}
      }
      return {};
    }
  }

  _readJsonList(file) {
    if (!fs.existsSync(file)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x === 'object') : [];
    } catch (_) {
      return [];
    }
  }

  _atomicWriteJson(file, obj, mode = 0o644) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(obj), { encoding: 'utf8', mode });
    fs.renameSync(tmp, file);
  }

  get storage() { return this._data.storage; }

  mistakes(lang) {
    const k = lang || 'russian';
    if (!Array.isArray(this._data.mistakes[k])) this._data.mistakes[k] = [];
    return this._data.mistakes[k];
  }

  get activity() { return this._data.activity; }

  touch() { this._dirty = true; }

  flush() {
    if (!this._dirty) return;
    this._dirty = false;
    this._atomicWriteJson(this._dbFile, this._data);
  }

  // ---------------- Auth token ----------------

  get authToken() {
    if (this._auth.tokenEnc && this.decryptFn) {
      try {
        const plain = this.decryptFn(Buffer.from(this._auth.tokenEnc, 'base64'));
        if (plain && plain.trim()) return plain.trim();
      } catch (_) {}
    }
    const raw = (this._auth.token || '').trim();
    return raw || null;
  }

  get tokenId() {
    const v = Number(this._auth.tokenId);
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  get authUser() {
    return (this._auth.user && typeof this._auth.user === 'object') ? this._auth.user : null;
  }

  saveAuth({ token, tokenId, user }) {
    if (token && String(token).trim()) {
      const clean = String(token).trim();
      if (this.encryptFn) {
        try {
          this._auth.tokenEnc = Buffer.from(this.encryptFn(clean)).toString('base64');
          delete this._auth.token;
        } catch (_) {
          this._auth.token = clean;
          delete this._auth.tokenEnc;
        }
      } else {
        this._auth.token = clean;
      }
    }
    if (tokenId !== undefined && tokenId !== null) this._auth.tokenId = tokenId;
    if (user) this._auth.user = user;
    this._atomicWriteJson(this._authFile, this._auth, 0o600);
  }

  clearAuth() {
    this._auth = {};
    this.clearApiCache({ preserveDictionaries: false });
    try { fs.unlinkSync(this._authFile); } catch (_) {}
  }

  // ---------------- Metadata ----------------

  get activeWebVersion() { return String(this._meta.activeWebVersion || ''); }
  get activeSnapshotVersion() { return String(this._meta.activeSnapshotVersion || ''); }
  get pendingOtaVersion() { return String(this._meta.pendingOtaVersion || ''); }
  get otaFailCount() { return Number(this._meta.otaFailCount || 0); }
  get lastSyncTime() { return String(this._meta.lastSyncTime || ''); }
  get pendingShellPath() { return String(this._meta.pendingShellPath || ''); }
  get pendingShellVersion() { return String(this._meta.pendingShellVersion || ''); }

  saveMeta(patch) {
    Object.assign(this._meta, patch);
    this._atomicWriteJson(this._metaFile, this._meta);
  }

  // ---------------- Offline sync queue ----------------

  get queue() { return this._queue.slice(); }
  get queueLength() { return this._queue.length; }

  enqueueMutation(item) {
    if (this._queue.length >= 500) return false;
    this._writeQueue([...this._queue, item]);
    return true;
  }

  settleMutation(id, retryCount) {
    const index = this._queue.findIndex((item) => item.id === id);
    if (index < 0) return;
    const next = this._queue.slice();
    if (retryCount === undefined) next.splice(index, 1);
    else next[index] = { ...next[index], tries: retryCount };
    this._writeQueue(next);
  }

  _writeQueue(next) {
    this._atomicWriteJson(this._queueFile, next);
    this._queue = next;
  }

  // ---------------- API cache ----------------

  _cacheFile(action, query, requestBody) {
    const params = Object.entries(query || {})
      .filter(([key]) => !['action', '_', 't', 'cb'].includes(key))
      .sort(([a], [b]) => a.localeCompare(b));
    const key = JSON.stringify([action, params, requestBody ?? null]);
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    return path.join(this.apiCacheDir, `${hash}.json`);
  }

  readApiCache(action, query, requestBody) {
    let f = this._cacheFile(action, query, requestBody);
    if (!fs.existsSync(f) && requestBody == null && legacyCacheReadActions.has(action)) {
      const params = Object.entries(query || {}).filter(([key]) => key !== 'action' && key !== '_');
      // Bir nechta parametrli eski kalitlarning ajratgichi qiymatda ham
      // uchrashi mumkin. Yangi keshlash bunday noaniqlikni yo'qotadi.
      if (params.length <= 1 && params.every(([key, value]) => /^\w+$/.test(key) && !String(value).includes('&'))) {
        const legacyQuery = params.map(([key, value]) => `${key}=${value ?? ''}`).join('');
        const hash = crypto.createHash('sha256').update(`${action}?${legacyQuery}`).digest('hex');
        f = path.join(this.apiCacheDir, `${hash}.json`);
      }
    }
    if (!fs.existsSync(f)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  writeApiCache(action, query, body, requestBody) {
    this._atomicWriteJson(this._cacheFile(action, query, requestBody), body);
  }

  clearApiCache({ preserveDictionaries = true } = {}) {
    if (!fs.existsSync(this.apiCacheDir)) return;
    const dictionaries = new Set(['russian', 'english'].flatMap((lang) => [
      path.basename(this._cacheFile('get_dict_data', { lang })),
      crypto.createHash('sha256').update(`get_dict_data?lang=${lang}`).digest('hex') + '.json',
    ]));
    for (const f of fs.readdirSync(this.apiCacheDir)) {
      if (preserveDictionaries && dictionaries.has(f)) continue;
      try { fs.rmSync(path.join(this.apiCacheDir, f), { recursive: true, force: true }); } catch (_) {}
    }
  }
}

module.exports = { DesktopStore };

