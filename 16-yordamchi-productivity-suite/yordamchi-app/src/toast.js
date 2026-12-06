'use strict';
/* Yordamchi bildirishnoma kartalari (desktop): shaffof, ramkasiz, doim tepada turuvchi
   oyna. Tizim bildirishnomasi o'rniga chiroyli "shisha" kartalar va o'z ovozi. */
const path = require('node:path');
const { BrowserWindow, ipcMain, screen } = require('electron');

const WIDTH = 396;
let win = null;
let ready = null;
let visibleCount = 0;
let onClickCb = null;
let handlersBound = false;

function place(height) {
  if (!win || win.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const h = Math.max(1, Math.min(Math.round(height), wa.height - 20));
  win.setBounds({ x: wa.x + wa.width - WIDTH - 6, y: wa.y + 2, width: WIDTH, height: h }, false);
}

function bindHandlers() {
  if (handlersBound) return;
  handlersBound = true;
  ipcMain.on('toast:height', (_e, h) => {
    if (!win || win.isDestroyed()) return;
    if (h > 0) { place(h); if (!win.isVisible()) win.showInactive(); }
  });
  ipcMain.on('toast:closed', () => {
    visibleCount = Math.max(0, visibleCount - 1);
    if (visibleCount === 0 && win && !win.isDestroyed()) win.hide();
  });
  ipcMain.on('toast:click', (_e, p) => {
    if (onClickCb) onClickCb(p && p.route);
  });
}

function ensureWindow() {
  if (ready) return ready;
  bindHandlers();
  win = new BrowserWindow({
    width: WIDTH, height: 10, x: -2000, y: -2000,
    show: false, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'toast-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  try { win.setAlwaysOnTop(true, 'screen-saver'); } catch (_) {}
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) {}
  win.on('closed', () => { win = null; ready = null; visibleCount = 0; });
  ready = new Promise((resolve, reject) => {
    win.webContents.once('did-finish-load', resolve);
    win.webContents.once('did-fail-load', (_e, _c, d) => reject(new Error(d)));
  });
  win.loadFile(path.join(__dirname, '..', 'assets', 'toast', 'toast.html'));
  return ready;
}

/* payload: {id,title,body,route,sec,secName,color,icon,silent} */
async function show(payload, onClick) {
  onClickCb = onClick;
  await ensureWindow();
  if (!win || win.isDestroyed()) throw new Error('toast oynasi yo\'q');
  visibleCount += 1;
  win.webContents.send('toast:add', payload);
  return true;
}

module.exports = { show, _win: () => win };
