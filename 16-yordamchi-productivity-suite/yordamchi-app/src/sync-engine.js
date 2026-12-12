'use strict';

const crypto = require('node:crypto');
const os = require('node:os');
const { saveMedia } = require('./offline-files');
const { onlineOnlyWriteActions, readActions } = require('./api-actions');

function detectPlatformKey() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'macos';
  return 'linux';
}

class SyncEngine {
  static isReadAction(action) {
    return readActions.has(String(action || ''));
  }

  static generateId() {
    return crypto.randomBytes(16).toString('hex');
  }

  constructor(opts) {
    this.store = opts.store;
    this.remoteOrigin = opts.remoteOrigin || 'https://y.shamsiyev.uz';
    this.shellVersion = opts.shellVersion || '2.0.0';
    this.deviceName = opts.deviceName || os.hostname() || detectPlatformKey();
    this.onStatusChanged = opts.onStatusChanged || (() => {});
    this.onSessionExpired = opts.onSessionExpired || (() => {});
    this.onRemoteChanged = opts.onRemoteChanged || (() => {});

    this._flushPromise = null;
    this._preparePromise = null;
    this._lastSyncSig = null;
    this._lastPrepareAttempt = 0;
    this._needsOfflineRefresh = false;
  }

  async forwardJson({ method = 'GET', query = {}, jsonBody = null, idempotencyKey = '', includeAuth = true, timeoutMs = 15000 }) {
    try {
      const target = new URL('/api', this.remoteOrigin);
      for (const [k, v] of Object.entries(query || {})) {
        if (v !== undefined && v !== null && v !== '') target.searchParams.set(k, String(v));
      }
      const headers = {
        Accept: 'application/json',
        'Cache-Control': 'no-store',
      };
      const token = this.store.authToken;
      if (includeAuth && token) {
        headers.Authorization = `Bearer ${token}`;
      }
      if (idempotencyKey) {
        headers['X-Idempotency-Key'] = idempotencyKey;
      }
      const init = {
        method,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      };
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(jsonBody || {});
      }

      const resp = await fetch(target.toString(), init);
      let decoded = {};
      try {
        decoded = await resp.json();
      } catch (_) {}
      if (resp.status === 401 && includeAuth && token) {
        this.store.clearAuth();
        this.onSessionExpired();
        this.onStatusChanged();
      }
      return { statusCode: resp.status, body: decoded || {}, networkError: false };
    } catch (_) {
      return {
        statusCode: 503,
        body: { success: false, error: 'Tarmoq ulanmagan' },
        networkError: true,
      };
    }
  }

  async handleAuthAmal(body) {
    const amal = String((body && body.amal) || '');
    const existingToken = this.store.authToken;

    if (amal === 'sessiya_tekshir') {
      const res = await this.forwardJson({
        method: 'POST',
        jsonBody: { amal: 'sessiya_tekshir' },
        includeAuth: true,
        timeoutMs: 7000,
      });
      if (!res.networkError) {
        if (res.statusCode === 200 && res.body.kirganmi === true) {
          this.store.saveAuth({ user: res.body });
          this.flushQueue().catch(() => {});
          return res.body;
        }
        if (res.statusCode === 200 && res.body.kirganmi === false) {
          this.store.clearAuth();
        }
        return res.body;
      }
      if (existingToken && this.store.authUser) {
        return {
          ...this.store.authUser,
          holat: true,
          kirganmi: true,
          offline_mode: true,
        };
      }
      return {
        holat: true,
        kirganmi: false,
        sozlanganmi: true,
        himoya: true,
        kirish_usuli: 'kod',
        offline_unauthenticated: true,
      };
    }

    if (amal === 'kod_bilan_kirish') {
      const payload = {
        ...body,
        app_client: true,
        platform: detectPlatformKey(),
        device_name: this.deviceName,
        app_version: this.shellVersion,
      };
      const res = await this.forwardJson({
        method: 'POST',
        jsonBody: payload,
        includeAuth: false,
        timeoutMs: 12000,
      });
      if (res.networkError) {
        return {
          holat: false,
          xabar: 'Birinchi marta kirish uchun internet ulanishi kerak.',
        };
      }
      const out = { ...res.body };
      if (out.holat === true) {
        const tok = out.app_token;
        delete out.app_token;
        this.store.saveAuth({ token: tok, tokenId: out.token_id, user: out });
        this.onStatusChanged();
        this.bootstrapAfterLogin().catch(() => {});
      }
      return out;
    }

    if (amal === 'chiqish') {
      if (existingToken) {
        await this.forwardJson({
          method: 'POST',
          jsonBody: { amal: 'chiqish' },
          includeAuth: true,
          timeoutMs: 5000,
        });
      }
      this.store.clearAuth();
      this.onStatusChanged();
      return { holat: true };
    }

    const res = await this.forwardJson({ method: 'POST', jsonBody: body, includeAuth: true });
    return res.body;
  }

  bootstrapAfterLogin() {
    if (!this._preparePromise) {
      this._preparePromise = this.prepareOffline().finally(() => { this._preparePromise = null; });
    }
    return this._preparePromise;
  }

  async prepareOffline() {
    if (!await this.flushQueue()) return;
    const token = this.store.authToken;
    if (!token) return;
    this._lastPrepareAttempt = Date.now();
    this._needsOfflineRefresh = false;
    const reads = [
      [{ action: 'storage_bootstrap' }],
      [{ action: 'get_dict_data', lang: 'russian' }],
      [{ action: 'get_dict_data', lang: 'english' }],
      [{ action: 'get_data', db: 'Global_Data' }],
      [{ action: 'sport_get_all' }],
      [{ action: 'get_quiz_results' }],
      [{ action: 'get_structure' }],
      [{ action: 'get_mistakes', lang: 'russian' }],
      [{ action: 'get_mistakes', lang: 'english' }],
      [{ action: 'boost_habits_list' }, {}],
      [{ action: 'boost_list' }, {}],
      [{ action: 'get_topics' }, { offline_bundle: true }],
      [{ action: 'media_list' }, {}],
      [{ action: 'finance_list' }],
    ];
    const headers = new Map();
    let complete = true;
    const cache = async ([query, body = null]) => {
      if (this.store.authToken !== token) return;
      const result = await this.forwardJson({ query, method: body ? 'POST' : 'GET', jsonBody: body, timeoutMs: 30000 });
      if (this.store.authToken !== token || result.statusCode !== 200 || result.body.success !== true) {
        complete = false;
        return;
      }
      this.store.writeApiCache(query.action, query, result.body, body);
      this.mirrorReadToStore(query.action, query, result.body);
      this.store.flush();
      return result.body;
    };
    for (let i = 0; i < reads.length && this.store.authToken === token; i += 2) {
      await Promise.all(reads.slice(i, i + 2).map(async (request) => {
        const data = await cache(request);
        if (data) headers.set(request[0].action, data);
      }));
    }
    const more = [];
    for (const base of headers.get('get_structure')?.structure || []) {
      if (typeof base.full === 'string' && base.full) more.push([{ action: 'get_data', db: base.full }]);
    }
    for (const month of headers.get('finance_list')?.summary?.months || []) {
      if (/^[0-9]{4}-[0-9]{2}$/.test(month)) more.push([{ action: 'finance_list', report_month: month }]);
    }
    for (let i = 0; i < more.length && this.store.authToken === token; i += 2) {
      await Promise.all(more.slice(i, i + 2).map(cache));
    }

    const files = headers.get('media_list')?.files;
    if (!Array.isArray(files)) complete = false;
    let saved = 0;
    for (const entry of files || []) {
      if (this.store.authToken !== token) return;
      if (await saveMedia(this.store, this.remoteOrigin, token, entry)) saved++;
      else complete = false;
    }
    if (this.store.authToken === token) {
      this.store.saveMeta({ offlinePreparedVersion: complete ? this.shellVersion : '',
        offlineFileCount: saved, offlineFileTotal: files?.length ?? null });
      this.onStatusChanged();
    }
  }

  flushQueue() {
    if (this._flushPromise) return this._flushPromise;
    let run;
    run = (async () => {
      await Promise.resolve();
      let didSync = false;
      try {
        while (this.store.queueLength > 0 && this.store.authToken) {
          const item = this.store.queue.find(entry => Number(entry.tries || 0) < 3);
          if (!item) break;
          if (SyncEngine.isReadAction(item.action) || onlineOnlyWriteActions.has(item.action)) {
            this.store.settleMutation(item.id);
            continue;
          }
          const q = { ...(item.query || {}), action: item.action };
          const res = await this.forwardJson({
            method: 'POST',
            query: q,
            jsonBody: item.body || {},
            idempotencyKey: item.idempotencyKey || '',
            timeoutMs: 15000,
          });
          if (res.networkError || res.statusCode >= 500 || [401, 408, 409, 425, 429].includes(res.statusCode)) {
            break;
          }
          if (res.statusCode >= 200 && res.statusCode < 300 && res.body?.success !== false) {
            this.store.settleMutation(item.id);
            this.applyStorageResolution(item.action, res.body);
            didSync = true;
            continue;
          }
          const tries = Number(item.tries || 0) + 1;
          this.store.settleMutation(item.id, tries);
          if (tries < 3) break;
        }
        if (didSync) {
          this.store.flush();
          this.store.saveMeta({ lastSyncTime: new Date().toISOString() });
          this.onRemoteChanged();
        }
      } finally {
        if (this._flushPromise === run) this._flushPromise = null;
        this.onStatusChanged();
      }
      return this.store.queueLength === 0;
    })();
    this._flushPromise = run;
    return run;
  }

  async refreshSyncMeta(triggerUiRefresh = false) {
    if (!this.store.authToken) return false;
    const res = await this.forwardJson({
      method: 'GET',
      query: { action: 'sync_meta' },
      timeoutMs: 8000,
    });
    if (res.networkError || res.statusCode !== 200 || res.body.success !== true || !res.body.revisions) {
      return false;
    }
    const sig = JSON.stringify(res.body.revisions);
    const changed = this._lastSyncSig !== null && this._lastSyncSig !== sig;
    if (changed) this._needsOfflineRefresh = true;
    this._lastSyncSig = sig;
    if (changed) {
      this.store.saveMeta({ lastSyncTime: new Date().toISOString() });
      if (triggerUiRefresh) this.onRemoteChanged();
    } else if (!this.store.lastSyncTime) {
      this.store.saveMeta({ lastSyncTime: new Date().toISOString() });
    }
    this.onStatusChanged();
    return changed;
  }

  async syncNow() {
    await this.flushQueue();
    await this.refreshSyncMeta(true);
    const age = Date.now() - this._lastPrepareAttempt;
    if (this.store.authToken && (age >= 30 * 60 * 1000 ||
        ((this._needsOfflineRefresh || this.store.offlinePreparedVersion !== this.shellVersion) && age >= 5 * 60 * 1000))) {
      this.bootstrapAfterLogin().catch(() => {});
    }
  }

  mirrorReadToStore(action, query, resp) {
    if (!resp || resp.success !== true) return;
    if (action === 'storage_bootstrap') {
      const items = resp.items || resp.storage;
      if (items && typeof items === 'object') {
        for (const k of Object.keys(this.store.storage)) delete this.store.storage[k];
        Object.assign(this.store.storage, items);
        this.store.replayStorageQueue();
        this.store.touch();
      }
    } else if (action === 'get_mistakes' && Array.isArray(resp.mistakes)) {
      const target = this.store.mistakes(query.lang || 'russian');
      target.splice(0, target.length, ...resp.mistakes);
      this.store.touch();
    } else if (action === 'get_activity_log') {
      const list = resp.items || resp.log;
      if (Array.isArray(list)) {
        this.store.activity.splice(0, this.store.activity.length, ...list);
        this.store.touch();
      }
    }
  }

  applyStorageResolution(action, response) {
    if (action !== 'storage_sync' || !Array.isArray(response?.resolved)) return;
    const edits = response.resolved.filter((edit) => !this.store.queue.some((item) =>
      item.action === 'storage_sync' && (item.body?.ops || []).some((pending) =>
        pending.key === edit.key && Number(pending.stamp) > Number(edit.stamp))));
    if (edits.length) this.applyLocalMutation(action, { ops: edits });
  }

  applyLocalMutation(action, body) {
    if (action === 'storage_set' && body && body.key !== undefined) {
      this.store.storage[String(body.key)] = body.value;
      this.store.touch();
    } else if (action === 'storage_delete' && body && body.key !== undefined) {
      delete this.store.storage[String(body.key)];
      this.store.touch();
    } else if (action === 'storage_sync' && body && Array.isArray(body.ops)) {
      for (const op of body.ops) {
        if (!op || op.key === undefined) continue;
        if ((op.type || op.op) === 'delete') delete this.store.storage[String(op.key)];
        else this.store.storage[String(op.key)] = op.value;
        this.store.touch();
      }
    } else if (action === 'add_mistake' && body) {
      const list = this.store.mistakes(body.lang || 'russian');
      const ru = String(body.ru || '');
      const cat = String(body.category || '');
      if (ru && !list.some((m) => m.word_ru === ru && m.category === cat)) {
        list.push({ word_ru: ru, word_uz: String(body.uz || ''), category: cat });
        this.store.touch();
      }
    } else if (action === 'remove_mistake' && body) {
      const list = this.store.mistakes(body.lang || 'russian');
      const ru = String(body.ru || '');
      const cat = String(body.category || '');
      const kept = list.filter((m) => !(m.word_ru === ru && m.category === cat));
      if (kept.length !== list.length) {
        list.splice(0, list.length, ...kept);
        this.store.touch();
      }
    } else if (action === 'log_activity' && body) {
      this.store.activity.push({ ...body, created_at: new Date().toISOString() });
      if (this.store.activity.length > 2000) {
        this.store.activity.splice(0, this.store.activity.length - 2000);
      }
      this.store.touch();
    }
  }
}

module.exports = { SyncEngine, detectPlatformKey };
