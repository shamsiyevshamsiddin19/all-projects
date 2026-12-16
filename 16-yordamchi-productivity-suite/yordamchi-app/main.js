'use strict';

const { spawn } = require('node:child_process');
const { installDeb } = require('./src/deb-installer');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, nativeTheme, Notification, safeStorage, shell } = require('electron');

const { DesktopStore } = require('./src/store');
const { SyncEngine } = require('./src/sync-engine');
const { DesktopOtaUpdater } = require('./src/ota-updater');
const { LocalProxyServer } = require('./src/local-proxy');
const toast = require('./src/toast');
const widget = require('./src/widget');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

if (process.platform === 'linux' && typeof app.setDesktopName === 'function') {
  app.setDesktopName('yordamchi.desktop');
}

let mainWindow = null;
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');
let store = null;
let sync = null;
let ota = null;
let proxy = null;
let bgTimer = null;
let notifTimer = null;
let scheduledNotifs = [];
const firedNotifKeys = new Set();

function openRoute(route) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (route) mainWindow.webContents.send('yordamchi:navigate', route);
  }
}

/* Tizim bildirishnomasi (zaxira yo'l: toast oynasi ochilmasa) */
function showSystemNotification(payload) {
  if (!Notification.isSupported()) return false;
  const title = String((payload && payload.title) || 'Yordamchi').slice(0, 120);
  const body = String((payload && payload.body) || '').slice(0, 300);
  const route = String((payload && payload.route) || 'kun');
  const notifyIconPath = path.join(__dirname, 'assets', 'icons', 'notify-icon.png');
  const fallbackIconPath = path.join(__dirname, 'assets', 'icons', 'app-icon.png');
  const chosenPath = fs.existsSync(notifyIconPath) ? notifyIconPath : fallbackIconPath;
  const icon = fs.existsSync(chosenPath) ? nativeImage.createFromPath(chosenPath) : undefined;
  const notif = new Notification({ title, body, icon, silent: Boolean(payload && payload.silent) });
  notif.on('click', () => openRoute(route));
  notif.show();
  return true;
}

const recentShown = new Map();
function showDesktopNotification(payload) {
  const p = payload || {};
  /* Bir xil xabar (JS taymer + native jadval) ikki marta chiqmasin */
  const dk = String(p.id || p.tag || '');
  const now = Date.now();
  for (const [k, ts] of recentShown) if (now - ts > 120000) recentShown.delete(k);
  if (dk && p.tag !== 'yordamchi-test') {
    if (recentShown.has(dk)) return true;
    recentShown.set(dk, now);
  }
  const data = {
    id: String(p.id || p.tag || Date.now()),
    title: String(p.title || 'Yordamchi').slice(0, 120),
    body: String(p.body || '').slice(0, 300),
    route: String(p.route || 'kun'),
    sec: String(p.sec || ''),
    secName: String(p.secName || ''),
    color: String(p.color || ''),
    icon: String(p.icon || 'bell'),
    silent: Boolean(p.silent),
  };
  toast.show(data, openRoute).catch(() => { try { showSystemNotification(p); } catch (_) {} });
  return true;
}

function ensureDesktopNotifScheduler() {
  if (notifTimer) return;
  notifTimer = setInterval(() => {
    if (!scheduledNotifs.length) return;
    const nowMs = Date.now();
    const keep = [];
    for (const item of scheduledNotifs) {
      if (!item || typeof item.triggerAtMillis !== 'number') continue;
      const key = String(item.id || item.tag || item.uid || item.triggerAtMillis);
      if (nowMs >= item.triggerAtMillis) {
        if (nowMs - item.triggerAtMillis <= 120000 && !firedNotifKeys.has(key)) {
          firedNotifKeys.add(key);
          try { showDesktopNotification(item); } catch (_) {}
        }
      } else {
        keep.push(item);
      }
    }
    scheduledNotifs = keep;
  }, 15000);
}

function resolveBundledPaths() {
  const wwwDir = path.join(__dirname, 'www');
  const snapFile = path.join(__dirname, 'data', 'snapshot.json');
  return { wwwDir, snapFile };
}

async function installNativeUpdate(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return;
  if (process.platform === 'linux' && filePath.endsWith('.AppImage') && process.env.APPIMAGE) {
    try {
      const target = process.env.APPIMAGE;
      const backup = `${target}.old`;
      fs.copyFileSync(filePath, `${target}.new`);
      fs.chmodSync(`${target}.new`, 0o755);
      if (fs.existsSync(backup)) fs.unlinkSync(backup);
      fs.renameSync(target, backup);
      fs.renameSync(`${target}.new`, target);
      spawn(target, [], { detached: true, stdio: 'ignore' }).unref();
      app.quit();
      return;
    } catch (_) {}
  }
  if (process.platform === 'linux' && filePath.endsWith('.deb')) {
    await installDeb(filePath);
    app.relaunch();
    app.exit(0);
    return;
  }
  const error = await shell.openPath(filePath);
  if (error) throw new Error(error);
}

function createTray(iconPng) {
  if (tray) return;
  try {
    const img = fs.existsSync(iconPng) ? nativeImage.createFromPath(iconPng).resize({ width: 22, height: 22 }) : nativeImage.createEmpty();
    tray = new Tray(img);
    tray.setToolTip('Yordamchi');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Ochish', click: () => openRoute() },
      { label: 'Vidjetni ko‘rsatish / yashirish', click: () => { try { widget.setVisible(!widget.isVisible()); } catch (_) {} } },
      { type: 'separator' },
      { label: 'Chiqish', click: () => { quitting = true; app.quit(); } },
    ]));
    tray.on('click', () => openRoute());
  } catch (_) {}
}

function loginItemEnabled() {
  try { return !!app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin; } catch (_) { return false; }
}

function setLoginItem(on) {
  try {
    app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
  } catch (_) {}
  // Linux: setLoginItemSettings ba'zi muhitlarda ishlamaydi — .desktop faylni o'zimiz yozamiz
  if (process.platform === 'linux') {
    try {
      const dir = path.join(app.getPath('home'), '.config', 'autostart');
      const file = path.join(dir, 'yordamchi.desktop');
      if (on) {
        fs.mkdirSync(dir, { recursive: true });
        const exec = process.env.APPIMAGE || process.execPath;
        fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Yordamchi\nExec="${exec}" --hidden\nIcon=yordamchi\nX-GNOME-Autostart-enabled=true\n`);
      } else if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (_) {}
  }
}

function linuxAutostartFile() {
  return path.join(app.getPath('home'), '.config', 'autostart', 'yordamchi.desktop');
}

async function createWindow() {
  const { wwwDir, snapFile } = resolveBundledPaths();
  const canEncrypt = safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable();

  store = new DesktopStore({
    rootDir: path.join(app.getPath('userData'), 'yordamchi'),
    cacheDir: path.join(app.getPath('temp'), 'yordamchi-cache'),
    encryptFn: canEncrypt ? (s) => safeStorage.encryptString(s) : null,
    decryptFn: canEncrypt ? (b) => safeStorage.decryptString(b) : null,
  });
  store.init();

  const shellVer = app.getVersion();
  const pushStatus = () => {
    if (mainWindow && !mainWindow.isDestroyed() && ota) {
      mainWindow.webContents.send('yordamchi:status', ota.statusPayload());
    }
  };

  sync = new SyncEngine({
    store,
    shellVersion: shellVer,
    onStatusChanged: pushStatus,
    onRemoteChanged: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('yordamchi:remote-changed');
      }
    },
    onSessionExpired: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('yordamchi:session-expired');
      }
    },
  });

  ota = new DesktopOtaUpdater({
    store,
    bundledDir: wwwDir,
    shellVersion: shellVer,
    onStatusChanged: pushStatus,
    onSnapshotUpdated: () => {
      if (proxy) proxy.invalidateSnapshotCache();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('yordamchi:remote-changed');
      }
    },
    onApplyReload: async () => {
      if (mainWindow && !mainWindow.isDestroyed() && proxy) {
        await mainWindow.loadURL(proxy.origin);
      }
    },
    onInstallShell: installNativeUpdate,
  });
  ota.initMetadata();

  proxy = new LocalProxyServer({
    store,
    sync,
    ota,
    bundledDir: wwwDir,
    snapshotFile: snapFile,
  });
  const origin = await proxy.start();

  const iconPng = path.join(__dirname, 'assets', 'icons', 'app-icon.png');
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 420,
    minHeight: 600,
    title: 'Yordamchi',
    icon: fs.existsSync(iconPng) ? iconPng : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111111' : '#f4f6f9',
    frame: false,
    autoHideMenuBar: true,
    show: !startHidden,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on('close', (ev) => {
    if (!quitting) {
      ev.preventDefault();
      mainWindow.hide();
    }
  });
  createTray(iconPng);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (ev, url) => {
    if (!url.startsWith(origin)) {
      ev.preventDefault();
    }
  });

  const pushWindowState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('yordamchi:win-state', {
        maximized: mainWindow.isMaximized(),
        fullScreen: mainWindow.isFullScreen(),
      });
    }
  };

  mainWindow.on('maximize', pushWindowState);
  mainWindow.on('unmaximize', pushWindowState);
  mainWindow.on('enter-full-screen', pushWindowState);
  mainWindow.on('leave-full-screen', pushWindowState);

  mainWindow.webContents.on('did-finish-load', () => {
    ota.markBootHealthy();
    pushStatus();
    pushWindowState();
  });

  mainWindow.webContents.on('did-fail-load', (_ev, _code, _desc, validatedUrl, isMainFrame) => {
    if (isMainFrame && validatedUrl && validatedUrl.startsWith(origin)) {
      if (ota.rollbackToPrev()) {
        mainWindow.loadURL(origin).catch(() => {});
      }
    }
  });

  mainWindow.on('focus', () => {
    sync.syncNow().catch(() => {});
    ota.checkUpdates(true).catch(() => {});
  });

  await mainWindow.loadURL(origin);
  try { widget.init({ getToken: () => (store && store.authToken) || '', origin: 'https://y.shamsiyev.uz', openApp: () => openRoute() }); } catch (_) {}

  let bgTicks = 0;
  bgTimer = setInterval(() => {
    bgTicks += 1;
    sync.syncNow().catch(() => {});
    if (bgTicks % 3 === 0) ota.checkUpdates(true).catch(() => {});
  }, 90000);

  if (store.authToken && store.offlinePreparedVersion !== shellVer) sync.bootstrapAfterLogin().catch(() => {});
  else sync.flushQueue().catch(() => {});
  ota.checkUpdates(true).catch(() => {});
}

ipcMain.handle('yordamchi:sync-now', async () => {
  if (sync) await sync.syncNow();
  return ota ? ota.statusPayload() : null;
});

ipcMain.handle('yordamchi:check-updates', async () => {
  if (ota) await ota.checkUpdates(false);
  return ota ? ota.statusPayload() : null;
});

ipcMain.handle('yordamchi:apply-update', async () => {
  if (ota) await ota.applyUpdate();
  return { ok: true };
});

ipcMain.handle('yordamchi:notify', async (_ev, payload) => {
  try {
    if (payload && (payload.id || payload.tag)) {
      const k = String(payload.id || payload.tag);
      firedNotifKeys.add(k);
    }
    const ok = showDesktopNotification(payload);
    return ok ? { ok: true } : { ok: false, reason: 'unsupported' };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('yordamchi:schedule-notifications', async (_ev, items) => {
  try {
    ensureDesktopNotifScheduler();
    const nowMs = Date.now();
    scheduledNotifs = Array.isArray(items)
      ? items.filter((x) => x && Number(x.triggerAtMillis) > nowMs - 5000)
      : [];
    return { ok: true, count: scheduledNotifs.length };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('yordamchi:notify-health', async () => {
  let autostart = loginItemEnabled();
  if (process.platform === 'linux') autostart = fs.existsSync(linuxAutostartFile());
  return {
    desktop: true,
    notifEnabled: Notification.isSupported(),
    trayActive: !!tray,
    autostart,
    scheduled: scheduledNotifs.length,
  };
});

ipcMain.handle('yordamchi:notify-fix', async (_ev, kind) => {
  if (kind === 'autostart') setLoginItem(true);
  return { ok: true };
});

ipcMain.handle('yordamchi:win-minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  return { ok: true };
});

ipcMain.handle('yordamchi:win-toggle-maximize', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, maximized: false, fullScreen: false };
  if (mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
  } else if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
  return { ok: true, maximized: mainWindow.isMaximized(), fullScreen: mainWindow.isFullScreen() };
});

ipcMain.handle('yordamchi:win-close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  return { ok: true };
});

ipcMain.handle('yordamchi:win-state', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return { maximized: false, fullScreen: false };
  return { maximized: mainWindow.isMaximized(), fullScreen: mainWindow.isFullScreen() };
});

app.on('second-instance', () => {
  openRoute();
});

app.whenReady().then(() => createWindow());

app.on('before-quit', async () => {
  quitting = true;
  if (bgTimer) clearInterval(bgTimer);
  if (notifTimer) clearInterval(notifTimer);
  try { widget.stop(); } catch (_) {}
  if (store) store.flush();
  if (proxy) await proxy.stop();
});

app.on('window-all-closed', () => {
  // tray'da ishlashda davom etadi (xabarlar kelishi uchun)
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
