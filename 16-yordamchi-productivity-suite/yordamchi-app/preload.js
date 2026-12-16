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

let latestWinState = { maximized: false, fullScreen: false };
const winStateListeners = new Set();

ipcRenderer.on('yordamchi:win-state', (_ev, st) => {
  if (!st || typeof st !== 'object') return;
  latestWinState = {
    maximized: Boolean(st.maximized),
    fullScreen: Boolean(st.fullScreen),
  };
  winStateListeners.forEach((fn) => {
    try { fn(latestWinState); } catch (_) {}
  });
  try {
    window.dispatchEvent(new CustomEvent('yordamchi:win-state', { detail: latestWinState }));
  } catch (_) {}
});

function mountFramelessControls() {
  if (!document || !document.documentElement) return;
  if (document.getElementById('yordamchi-win-ctl-host')) return;

  const host = document.createElement('div');
  host.id = 'yordamchi-win-ctl-host';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const ICON_MIN = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><line x1="2.2" y1="6.5" x2="9.8" y2="6.5"/></svg>';
  const ICON_MAX = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.2"/></svg>';
  const ICON_RESTORE = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><rect x="2" y="3.8" width="6.2" height="6.2" rx="1"/><path d="M4.2 3.8V2.9A.9.9 0 0 1 5.1 2h4A.9.9 0 0 1 10 2.9v4a.9.9 0 0 1-.9.9h-.9"/></svg>';
  const ICON_CLOSE = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"><line x1="2.6" y1="2.6" x2="9.4" y2="9.4"/><line x1="9.4" y1="2.6" x2="2.6" y2="9.4"/></svg>';

  shadow.innerHTML = `
    <style>
      .ywc-drag {
        position: fixed;
        top: 0;
        left: 0;
        right: 136px;
        height: 6px;
        -webkit-app-region: drag;
        pointer-events: auto;
      }
      .ywc-bar {
        position: fixed;
        top: 8px;
        right: 10px;
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 4px;
        border-radius: 999px;
        background: rgba(18, 18, 22, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.13);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.48), 0 1px 0 rgba(255, 255, 255, 0.05) inset;
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        opacity: 0;
        transform: translateY(-10px) scale(0.95);
        pointer-events: none;
        transition: opacity 140ms cubic-bezier(.22, 1, .36, 1), transform 170ms cubic-bezier(.22, 1, .36, 1);
        -webkit-app-region: no-drag;
        user-select: none;
      }
      .ywc-bar.is-open {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }
      .ywc-btn {
        width: 28px;
        height: 28px;
        border: none;
        border-radius: 999px;
        background: transparent;
        color: rgba(255, 255, 255, 0.78);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
        outline: none;
        transition: background 120ms ease, color 120ms ease, transform 100ms ease;
      }
      .ywc-btn:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
      }
      .ywc-btn:active {
        transform: scale(0.92);
      }
      .ywc-btn.is-close:hover {
        background: rgba(239, 68, 68, 0.24);
        color: #f87171;
      }
    </style>
    <div class="ywc-drag" aria-hidden="true"></div>
    <div class="ywc-bar" role="toolbar" aria-label="Oyna boshqaruvi">
      <button type="button" class="ywc-btn is-min" title="Yig'ish" aria-label="Yig'ish">${ICON_MIN}</button>
      <button type="button" class="ywc-btn is-max" title="Kattalashtirish" aria-label="Kattalashtirish">${ICON_MAX}</button>
      <button type="button" class="ywc-btn is-close" title="Yopish" aria-label="Yopish">${ICON_CLOSE}</button>
    </div>
  `;

  const bar = shadow.querySelector('.ywc-bar');
  const btnMin = shadow.querySelector('.is-min');
  const btnMax = shadow.querySelector('.is-max');
  const btnClose = shadow.querySelector('.is-close');

  let open = false;
  let pointerOnBar = false;
  let hideTimer = null;

  const syncMaxIcon = (st) => {
    const isExpanded = Boolean(st && (st.maximized || st.fullScreen));
    btnMax.innerHTML = isExpanded ? ICON_RESTORE : ICON_MAX;
    btnMax.title = isExpanded ? 'Oldingi holat' : 'Kattalashtirish';
    btnMax.setAttribute('aria-label', btnMax.title);
  };
  syncMaxIcon(latestWinState);
  winStateListeners.add(syncMaxIcon);
  ipcRenderer.invoke('yordamchi:win-state').then(syncMaxIcon).catch(() => {});

  const showBar = () => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (!open) {
      open = true;
      bar.classList.add('is-open');
    }
  };

  const scheduleHide = (delay) => {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (!pointerOnBar && open) {
        open = false;
        bar.classList.remove('is-open');
      }
    }, delay);
  };

  bar.addEventListener('mouseenter', () => {
    pointerOnBar = true;
    showBar();
  });
  bar.addEventListener('mouseleave', () => {
    pointerOnBar = false;
    scheduleHide(180);
  });

  btnMin.addEventListener('click', (e) => {
    e.stopPropagation();
    pointerOnBar = false;
    scheduleHide(0);
    ipcRenderer.invoke('yordamchi:win-minimize').catch(() => {});
  });
  btnMax.addEventListener('click', (e) => {
    e.stopPropagation();
    ipcRenderer.invoke('yordamchi:win-toggle-maximize').then(syncMaxIcon).catch(() => {});
  });
  btnClose.addEventListener('click', (e) => {
    e.stopPropagation();
    pointerOnBar = false;
    scheduleHide(0);
    ipcRenderer.invoke('yordamchi:win-close').catch(() => {});
  });

  window.addEventListener('mousemove', (e) => {
    const w = window.innerWidth || 0;
    const x = e.clientX;
    const y = e.clientY;
    if (!open) {
      if (x >= w - 72 && y <= 24) showBar();
    } else if (x >= w - 156 && y <= 60) {
      showBar();
    } else if (!pointerOnBar) {
      scheduleHide(180);
    }
  }, { passive: true });

  document.addEventListener('mouseleave', () => {
    pointerOnBar = false;
    scheduleHide(120);
  });
  window.addEventListener('blur', () => {
    pointerOnBar = false;
    scheduleHide(0);
  });

  document.documentElement.appendChild(host);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountFramelessControls, { once: true });
} else {
  mountFramelessControls();
}

contextBridge.exposeInMainWorld('YordamchiShell', {
  isNative: true,
  frameless: true,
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
  winMinimize: () => ipcRenderer.invoke('yordamchi:win-minimize'),
  winToggleMaximize: () => ipcRenderer.invoke('yordamchi:win-toggle-maximize'),
  winClose: () => ipcRenderer.invoke('yordamchi:win-close'),
  winState: () => ipcRenderer.invoke('yordamchi:win-state'),
});

