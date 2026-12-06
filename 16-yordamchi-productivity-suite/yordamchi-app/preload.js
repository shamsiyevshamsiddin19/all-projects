'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let latestStatus = null;

ipcRenderer.on('yordamchi:status', (_ev, st) => {
  latestStatus = st;
  try {
    if (window.App && typeof window.App.onShellStatus === 'function') {
      window.App.onShellStatus(st);
    } else {
      window.dispatchEvent(new CustomEvent('yordamchi:shell-status', { detail: st }));
    }
  } catch (_) {}
});

ipcRenderer.on('yordamchi:remote-changed', () => {
  try {
    if (window.RemoteStorageBridge && typeof window.RemoteStorageBridge.reset === 'function') {
      const u = window.Auth && window.Auth.user;
      const em = (u && (u.doktor_email || u.email)) || '';
      window.RemoteStorageBridge.reset(em).finally(() => {
        if (window.App && typeof window.App._onDataUpdated === 'function') window.App._onDataUpdated();
      });
    } else if (window.App && typeof window.App._onDataUpdated === 'function') {
      window.App._onDataUpdated();
    }
  } catch (_) {}
});

ipcRenderer.on('yordamchi:session-expired', () => {
  try {
    if (window.Auth && typeof window.Auth.showLogin === 'function') {
      window.Auth.showLogin('Sessiya muddati tugadi. Qayta kiring.');
    }
  } catch (_) {}
});

ipcRenderer.on('yordamchi:navigate', (_ev, route) => {
  try {
    if (route && window.App && typeof window.App.go === 'function') {
      window.App.go(String(route));
    }
  } catch (_) {}
});

contextBridge.exposeInMainWorld('YordamchiShell', {
  isNative: true,
  platform: process.platform === 'win32' ? 'windows' : (process.platform === 'darwin' ? 'macos' : 'linux'),
  getStatus: () => latestStatus,
  syncNow: () => ipcRenderer.invoke('yordamchi:sync-now'),
  checkUpdates: () => ipcRenderer.invoke('yordamchi:check-updates'),
  applyUpdate: () => ipcRenderer.invoke('yordamchi:apply-update'),
  notify: (payload) => ipcRenderer.invoke('yordamchi:notify', payload || {}),
  scheduleNotifications: (items) => ipcRenderer.invoke('yordamchi:schedule-notifications', Array.isArray(items) ? items : []),
  notifyHealth: () => ipcRenderer.invoke('yordamchi:notify-health'),
  notifyFix: (kind) => ipcRenderer.invoke('yordamchi:notify-fix', kind),
  requestNotifyPermission: () => Promise.resolve('granted'),
});

