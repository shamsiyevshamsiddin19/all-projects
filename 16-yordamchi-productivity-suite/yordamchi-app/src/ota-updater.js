'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { extractZipBuffer } = require('./zip-extract');
const { detectPlatformKey } = require('./sync-engine');

function compareBuild(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa === sb) return 0;
  if (!sa) return -1;
  if (!sb) return 1;
  return sa < sb ? -1 : 1;
}

function compareSemver(a, b) {
  const parts = (s) => String(s || '0').split('+')[0].split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va < vb ? -1 : 1;
  }
  return 0;
}

class DesktopOtaUpdater {
  constructor(opts) {
    this.store = opts.store;
    this.bundledDir = opts.bundledDir;
    this.remoteOrigin = opts.remoteOrigin || 'https://y.shamsiyev.uz';
    this.shellVersion = opts.shellVersion || '2.0.0';
    this.onStatusChanged = opts.onStatusChanged || (() => {});
    this.onSnapshotUpdated = opts.onSnapshotUpdated || (() => {});
    this.onApplyReload = opts.onApplyReload || (async () => {});
    this.onInstallShell = opts.onInstallShell || (async () => {});

    this.state = 'idle';
    this.progress = 0;
    this.message = '';
    this.readyVersion = '';
    this._busy = false;
    this._pendingType = '';
    this._bundledWebVersion = '';
  }

  get currentWebVersion() {
    if (this.store.activeWebVersion) return this.store.activeWebVersion;
    if (!this._bundledWebVersion) {
      const vf = path.join(this.bundledDir, 'version.json');
      if (fs.existsSync(vf)) {
        try {
          const j = JSON.parse(fs.readFileSync(vf, 'utf8'));
          if (j && j.build) this._bundledWebVersion = String(j.build);
        } catch (_) {}
      }
    }
    return this._bundledWebVersion;
  }

  initMetadata() {
    if (!this._bundledWebVersion && this.bundledDir) {
      const vf = path.join(this.bundledDir, 'version.json');
      if (fs.existsSync(vf)) {
        try {
          const j = JSON.parse(fs.readFileSync(vf, 'utf8'));
          if (j && j.build) this._bundledWebVersion = String(j.build);
        } catch (_) {}
      }
    }

    const activeVerFile = path.join(this.store.wwwActiveDir, 'version.json');
    if (fs.existsSync(activeVerFile)) {
      let active = '';
      try {
        const j = JSON.parse(fs.readFileSync(activeVerFile, 'utf8'));
        if (j && j.build) active = String(j.build);
      } catch (_) {}

      if (this._bundledWebVersion && compareBuild(this._bundledWebVersion, active) > 0) {
        try { fs.rmSync(this.store.wwwActiveDir, { recursive: true, force: true }); } catch (_) {}
        try {
          if (fs.existsSync(this.store.wwwPrevDir)) {
            fs.rmSync(this.store.wwwPrevDir, { recursive: true, force: true });
          }
        } catch (_) {}
        this.store.saveMeta({ activeWebVersion: '', pendingOtaVersion: '', otaFailCount: 0 });
        return;
      }
      if (active) this.store.saveMeta({ activeWebVersion: active });
    }

    if (this.store.pendingOtaVersion && this.store.otaFailCount >= 1) {
      this.rollbackToPrev();
    } else if (this.store.pendingOtaVersion) {
      this.store.saveMeta({ otaFailCount: this.store.otaFailCount + 1 });
    }
  }

  markBootHealthy() {
    if (this.store.pendingOtaVersion || this.store.otaFailCount !== 0) {
      this.store.saveMeta({ pendingOtaVersion: '', otaFailCount: 0 });
    }
  }

  rollbackToPrev() {
    try {
      if (!fs.existsSync(this.store.wwwPrevDir)) {
        if (fs.existsSync(this.store.wwwActiveDir)) {
          fs.rmSync(this.store.wwwActiveDir, { recursive: true, force: true });
        }
        this.store.saveMeta({ activeWebVersion: '', pendingOtaVersion: '', otaFailCount: 0 });
        return true;
      }
      if (fs.existsSync(this.store.wwwActiveDir)) {
        fs.rmSync(this.store.wwwActiveDir, { recursive: true, force: true });
      }
      fs.renameSync(this.store.wwwPrevDir, this.store.wwwActiveDir);
      let restored = '';
      const vf = path.join(this.store.wwwActiveDir, 'version.json');
      if (fs.existsSync(vf)) {
        try { restored = String(JSON.parse(fs.readFileSync(vf, 'utf8')).build || ''); } catch (_) {}
      }
      this.store.saveMeta({ activeWebVersion: restored, pendingOtaVersion: '', otaFailCount: 0 });
      return true;
    } catch (_) {
      return false;
    }
  }

  statusPayload() {
    return {
      platform: detectPlatformKey(),
      shellVersion: this.shellVersion,
      webVersion: this.currentWebVersion,
      snapshotVersion: this.store.activeSnapshotVersion,
      syncQueueCount: this.store.queueLength,
      offlineMedia: true,
      offlineFileCount: this.store.offlineFileCount,
      offlineFileTotal: this.store.offlineFileTotal,
      lastSyncTime: this.store.lastSyncTime,
      otaState: this.state,
      otaProgress: this.progress,
      otaVersion: this.readyVersion,
      otaMessage: this.message,
    };
  }

  _emit(state, { pct, msg, ver } = {}) {
    this.state = state;
    if (pct !== undefined) this.progress = Math.max(0, Math.min(100, pct));
    if (msg !== undefined) this.message = msg;
    if (ver !== undefined) this.readyVersion = ver;
    this.onStatusChanged();
  }

  _resolveUrl(u) {
    if (/^https?:\/\//i.test(u)) return u;
    const clean = u.startsWith('/') ? u : `/${u}`;
    return `${this.remoteOrigin}${clean}`;
  }

  async _downloadVerified(urlPath, destFile, expectedSha256, fallbackBytes, label) {
    fs.mkdirSync(path.dirname(destFile), { recursive: true });
    const part = `${destFile}.part`;
    // Sekin/uzilgan tarmoqda bir martalik qattiq 60s muddat katta (~20-120 MB)
    // faylni deyarli har doim kesib tashlardi, va har urinish qisman faylni
    // o'chirib NOLDAN boshlardi. Endi: (1) HTTP Range orqali davom ettiramiz,
    // (2) muddat butun yuklash uchun EMAS, faqat JIM TURIB QOLGANDA ishlaydi
    // (har qism kelganda qayta boshlanadi) — uzoq lekin OQIB turgan yuklash
    // endi muvaffaqiyatli tugaydi.
    let resumeFrom = 0;
    try { resumeFrom = fs.statSync(part).size; } catch (_) {}

    const controller = new AbortController();
    const IDLE_MS = 30000;
    let idleTimer = setTimeout(() => controller.abort(), IDLE_MS);
    const bump = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => controller.abort(), IDLE_MS); };

    const headers = resumeFrom > 0 ? { Range: `bytes=${resumeFrom}-` } : {};
    let resp;
    try {
      resp = await fetch(this._resolveUrl(urlPath), { headers, signal: controller.signal });
    } catch (e) {
      clearTimeout(idleTimer);
      throw e;
    }

    const resuming = resp.status === 206;
    if (!resp.ok && !resuming) {
      clearTimeout(idleTimer);
      throw new Error(`Yuklab bo'lmadi (HTTP ${resp.status})`);
    }
    if (!resp.body) {
      clearTimeout(idleTimer);
      throw new Error("Yuklab bo'lmadi (bo'sh javob tanasi)");
    }
    if (!resuming && resumeFrom > 0) resumeFrom = 0;

    const cl = Number(resp.headers.get('content-length') || 0);
    const total = cl > 0 ? (resuming ? resumeFrom + cl : cl) : Number(fallbackBytes || 0);
    let received = resumeFrom;
    let lastPct = -1;
    const hash = crypto.createHash('sha256');
    if (resuming) hash.update(fs.readFileSync(part));

    const out = fs.createWriteStream(part, { flags: resuming ? 'a' : 'w' });
    const reader = resp.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bump();
        const buf = Buffer.from(value);
        out.write(buf);
        hash.update(buf);
        received += buf.length;
        if (total > 0) {
          const pct = Math.max(0, Math.min(99, Math.round((received * 100) / total)));
          if (pct !== lastPct) {
            lastPct = pct;
            this._emit('downloading', { pct, msg: `${label} (${pct}%)` });
          }
        }
      }
    } finally {
      clearTimeout(idleTimer);
      await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    }

    const actualSha = hash.digest('hex').toLowerCase();
    if (actualSha !== expectedSha256.toLowerCase()) {
      // Qisman/buzilgan fayl — tozalab, keyingi urinish TO'LIQ boshidan
      // boshlasin (cheksiz "deyarli tugadi-yana xato" aylanishi bo'lmasin).
      try { fs.unlinkSync(part); } catch (_) {}
      throw new Error(`SHA-256 tekshiruvi mos kelmadi (${label})`);
    }
    fs.renameSync(part, destFile);
    return fs.readFileSync(destFile);
  }

  _pickShellTarget(shellObj) {
    if (!shellObj || typeof shellObj !== 'object') return null;
    if (process.platform === 'win32') return shellObj.windows || null;
    if (process.platform === 'darwin') return shellObj.macos || null;
    if (process.env.APPIMAGE && shellObj.linux_appimage) return shellObj.linux_appimage;
    return shellObj.linux_deb || shellObj.linux_appimage || null;
  }

  async checkUpdates(silent = true) {
    if (this._busy) return;
    this._busy = true;
    if (!silent) this._emit('checking', { pct: 0, msg: 'Yangilanish tekshirilmoqda...' });
    try {
      const resp = await fetch(`${this.remoteOrigin}/api?action=app_manifest&_=${Date.now()}`, {
        headers: { 'Cache-Control': 'no-store' },
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) {
        if (!silent) this._emit('error', { pct: 0, msg: `Manifest yuklanmadi (HTTP ${resp.status})` });
        return;
      }
      const j = await resp.json();
      const m = j && j.success && j.manifest;
      if (!m) {
        if (!silent) this._emit('error', { pct: 0, msg: 'Manifest formati noto\'g\'ri' });
        return;
      }

      // 1. Snapshot
      const snapVer = String(m.snapshot_version || '');
      const snapUrl = String(m.snapshot_url || '');
      const snapSha = String(m.snapshot_sha256 || '').toLowerCase();
      if (snapVer && snapUrl && snapSha.length === 64 && snapVer !== this.store.activeSnapshotVersion) {
        const gzBuf = await this._downloadVerified(
          snapUrl,
          path.join(this.store.updatesDir, `snapshot-${snapVer}.json.gz`),
          snapSha,
          m.snapshot_size,
          'Ma\'lumotlar surati'
        );
        this._emit('applying', { pct: 95, msg: 'Snapshot qo\'llanmoqda...' });
        const jsonBuf = zlib.gunzipSync(gzBuf);
        const parsed = JSON.parse(jsonBuf.toString('utf8'));
        if (!parsed || !parsed.dict || !parsed.topics) throw new Error('Snapshot JSON tarkibi noto\'g\'ri');
        const tmpSnap = `${this.store.otaSnapshotFile}.tmp`;
        fs.writeFileSync(tmpSnap, jsonBuf);
        fs.renameSync(tmpSnap, this.store.otaSnapshotFile);
        this.store.saveMeta({ activeSnapshotVersion: snapVer });
        this.onSnapshotUpdated();
      }

      // 2. Native shell update (DEB / AppImage / EXE / DMG)
      const targetShell = this._pickShellTarget(m.shell);
      const sVer = String((targetShell && targetShell.version) || '');
      const sUrl = String((targetShell && targetShell.url) || '');
      const sSha = String((targetShell && targetShell.sha256) || '').toLowerCase();
      if (sVer && sUrl && sSha.length === 64 && compareSemver(sVer, this.shellVersion) > 0) {
        const fname = path.basename(sUrl.split('?')[0]) || `yordamchi-${sVer}`;
        const dest = path.join(this.store.updatesDir, fname);
        let needDl = true;
        if (fs.existsSync(dest)) {
          const curSha = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex').toLowerCase();
          if (curSha === sSha) needDl = false;
        }
        if (needDl) {
          this._emit('downloading', { pct: 0, msg: `Dastur yangilanishi yuklanmoqda (v${sVer})...`, ver: sVer });
          await this._downloadVerified(sUrl, dest, sSha, targetShell.size, 'Dastur yangilanishi');
        }
        if (dest.endsWith('.AppImage')) {
          try { fs.chmodSync(dest, 0o755); } catch (_) {}
        }
        this.store.saveMeta({ pendingShellPath: dest, pendingShellVersion: sVer });
        this._pendingType = 'shell';
        this._emit('ready', { pct: 100, msg: `Yangi dastur tayyor (v${sVer})`, ver: sVer });
        return;
      }

      // 3. Web OTA bundle
      const webVer = String(m.web_version || '');
      const webUrl = String(m.web_bundle_url || '');
      const webSha = String(m.web_sha256 || '').toLowerCase();
      const minNative = String(m.min_native_version || '1.0.0');
      if (webVer && webUrl && webSha.length === 64 && webVer !== this.currentWebVersion && compareSemver(this.shellVersion, minNative) >= 0) {
        this._emit('downloading', { pct: 0, msg: 'Yangi talqin yuklanmoqda...', ver: webVer });
        const zipBuf = await this._downloadVerified(
          webUrl,
          path.join(this.store.updatesDir, `web-bundle-${webVer}.zip`),
          webSha,
          m.web_size,
          'Ilova yangilanishi'
        );
        this._emit('applying', { pct: 96, msg: 'Fayllar ochilmoqda...', ver: webVer });
        fs.rmSync(this.store.wwwStagingDir, { recursive: true, force: true });
        extractZipBuffer(zipBuf, this.store.wwwStagingDir);
        const idx = path.join(this.store.wwwStagingDir, 'index.html');
        if (!fs.existsSync(idx) || fs.statSync(idx).size < 100) {
          throw new Error('Web bundle index.html topilmadi');
        }
        fs.rmSync(this.store.wwwPrevDir, { recursive: true, force: true });
        if (fs.existsSync(this.store.wwwActiveDir)) {
          fs.renameSync(this.store.wwwActiveDir, this.store.wwwPrevDir);
        }
        fs.renameSync(this.store.wwwStagingDir, this.store.wwwActiveDir);
        this.store.saveMeta({ activeWebVersion: webVer, pendingOtaVersion: webVer, otaFailCount: 0 });
        this._pendingType = 'web';
        this._emit('ready', { pct: 100, msg: `Yangi talqin tayyor (${webVer})`, ver: webVer });
        if (!this.store.authToken) await this.applyUpdate();
        return;
      }

      if (!silent || this.state === 'checking') {
        this._emit('idle', { pct: 100, msg: 'Eng so\'nggi talqin o\'rnatilgan', ver: this.currentWebVersion });
      }
    } catch (e) {
      if (!silent) this._emit('error', { pct: 0, msg: `Yangilanish xatosi: ${e.message}` });
    } finally {
      this._busy = false;
    }
  }

  async applyUpdate() {
    if (this._pendingType === 'shell' && this.store.pendingShellPath) {
      await this.onInstallShell(this.store.pendingShellPath);
      return;
    }
    this._pendingType = '';
    this._emit('idle', { pct: 100, msg: 'Yangilandi', ver: this.currentWebVersion });
    await this.onApplyReload();
  }
}

module.exports = { DesktopOtaUpdater, compareSemver };

