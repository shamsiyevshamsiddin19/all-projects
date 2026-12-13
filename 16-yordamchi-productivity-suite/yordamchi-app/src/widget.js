'use strict';
/* Kompyuter vidjeti: soat/sana, bugungi kirim-chiqim, hozirgi vazifa (oldingi/keyingi bilan).
   Soat qismini bossangiz — bugungi barcha vazifalar ro'yxati ochiladi, bosib belgilanadi.
   Ma'lumot asosiy jarayondan (token bilan) olinadi — ilova oynasi ochiq bo'lishi shart emas. */
const fs = require('node:fs');
const path = require('node:path');
const { BrowserWindow, ipcMain, screen, app } = require('electron');

const W = 360;
const H_COMPACT = 190;
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=41.3111&longitude=69.2797&current=temperature_2m,weather_code,is_day';
let win = null;
let getToken = () => '';
let origin = 'https://y.shamsiyev.uz';
let openApp = () => {};
let timer = null;
let financeTimer = null;
let watchingFinance = false;
let financeCursor = null;
let financeRequest = 0;
let state = { sections: [], inc: 0, exp: 0, ok: false, balance: null, weather: null };
let balanceOwner = '';
let financeDay = '';
const tashkentDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' });
let weatherCheckedAt = 0;
let cfg = { visible: true, x: null, y: null, hgt: 0 };
let cfgFile = '';

function loadCfg() {
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')) }; } catch (_) {}
}
function saveCfg() {
  try { fs.writeFileSync(cfgFile, JSON.stringify(cfg)); } catch (_) {}
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function api(action, body, tok = getToken()) {
  if (!tok) return null;
  const res = await fetch(`${origin}/api?action=${action}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${tok}`, 'Cache-Control': 'no-store', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(action.includes('after_id=') ? 30_000 : 10_000),
  });
  if (!res.ok) return null;
  return res.json();
}

function hm(str) {
  const m = /(\d{1,2}):(\d{2})/.exec(str || '');
  return m ? (+m[1]) * 60 + (+m[2]) : -1;
}

/* Bo'limlar (vaqt oralig'i + vazifalar): oldingi / hozirgi / keyingi shu bo'limlar bo'yicha. */
function collect(root) {
  const j = root.data || root;
  const day = today();
  const out = [];
  const scan = (arr, onlyToday) => {
    for (const p of arr || []) {
      if (onlyToday && !String(p.date || '').startsWith(day)) continue;
      const groups = Array.isArray(p.task_groups) && p.task_groups.length ? p.task_groups : [{ tasks: p.tasks || [], time: '', name: '' }];
      let idx = 0;
      for (const g of groups) {
        const parts = String(g.time || '').split('-');
        const tasks = [];
        for (const t of g.tasks || []) {
          const text = String(t.text || '').trim();
          if (text) tasks.push({ i: idx, t: text, s: Number(t.status) || 0 });
          idx++;
        }
        if (!tasks.length) continue;
        out.push({
          p: Number(p.id), name: String(g.name || '').trim() || tasks[0].t,
          time: String(g.time || '').trim(), st: hm(parts[0]), en: parts[1] ? hm(parts[1]) : -1, tasks, o: out.length,
        });
      }
    }
  };
  scan(j.daily_routines, false);
  scan(j.todos, true);
  out.sort((a, b) => (a.st < 0 ? 1e9 + a.o : a.st) - (b.st < 0 ? 1e9 + b.o : b.st));
  return out;
}

async function refreshWeather() {
  const now = Date.now();
  if (now >= weatherCheckedAt && now - weatherCheckedAt < 900_000) return;
  weatherCheckedAt = now;
  const res = await fetch(WEATHER_URL, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) return;
  const { current } = await res.json();
  if (!Number.isFinite(current?.temperature_2m)) return;
  const code = current.weather_code;
  const isDay = current.is_day !== 0;
  let icon = '🌡️';
  if (code === 0) icon = isDay ? '☀️' : '🌙';
  else if (code === 1 || code === 2) icon = isDay ? '🌤️' : '☁️';
  else if (code === 3) icon = '☁️';
  else if (code === 45 || code === 48) icon = '🌫️';
  else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) icon = '🌧️';
  else if ((code >= 71 && code <= 77) || code === 85 || code === 86) icon = '❄️';
  else if (code >= 95 && code <= 99) icon = '⛈️';
  state.weather = `${icon} ${Math.round(current.temperature_2m)}°C`;
}

async function refreshFinance(tok, watch = false) {
  const serial = ++financeRequest;
  const wait = watch && tok === balanceOwner && financeCursor !== null
    ? '&after_id=' + financeCursor + '&day=' + financeDay : '';
  const f = await api('finance_list&limit=1' + wait, undefined, tok);
  if (serial !== financeRequest) return;
  if (!f?.success || tok !== getToken()) return;
  const { today_income, today_expense, card_balance: card, cash_balance: cash, total_balance: total } = f.summary || {};
  if (![today_income, today_expense, card, cash, total].every(Number.isFinite)) return;
  state.inc = today_income;
  state.exp = today_expense;
  state.balance = { card, cash, total };
  financeCursor = f.summary.last_id;
  financeDay = f.summary.today_date;
  balanceOwner = tok;
}

async function refresh() {
  const tok = getToken();
  const [boost] = await Promise.allSettled([
    api('boost_list', undefined, tok).then(r => r && collect(r)),
    refreshFinance(tok),
    refreshWeather(),
  ]);
  if (tok === getToken()) {
    state.ok = boost.status === 'fulfilled' && !!boost.value;
    if (state.ok) state.sections = boost.value;
  }
  push();
}

function snapshot() {
  const owned = !!balanceOwner && getToken() === balanceOwner;
  if (owned && financeDay === tashkentDay.format(new Date())) return { ...state };
  return { ...state, inc: null, exp: null, balance: owned ? state.balance : null };
}

function push() {
  if (win && !win.isDestroyed()) win.webContents.send('widget:state', snapshot());
}

function applySize() {
  if (!win || win.isDestroyed()) return;
  const [x, y] = win.getPosition();
  win.setBounds({ x, y, width: W, height: cfg.hgt || H_COMPACT }, false);
}

function create() {
  if (win && !win.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const x = cfg.x != null ? cfg.x : wa.x + wa.width - W - 24;
  const y = cfg.y != null ? cfg.y : wa.y + 60;
  win = new BrowserWindow({
    width: W, height: H_COMPACT, x, y,
    frame: false, transparent: true, resizable: false, hasShadow: false,
    skipTaskbar: true, show: false, alwaysOnTop: false, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'widget-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'assets', 'widget', 'widget.html'));
  win.once('ready-to-show', () => { if (cfg.visible) win.showInactive(); push(); });
  win.on('moved', () => { const [px, py] = win.getPosition(); cfg.x = px; cfg.y = py; saveCfg(); });
  win.on('closed', () => { win = null; });
}

function setVisible(v) {
  cfg.visible = !!v; saveCfg();
  if (v) { create(); if (win) { win.showInactive(); refresh(); } } else if (win && !win.isDestroyed()) win.hide();
}

function isVisible() { return !!cfg.visible; }

function init(opts) {
  getToken = opts.getToken; origin = opts.origin || origin; openApp = opts.openApp || openApp;
  cfgFile = path.join(app.getPath('userData'), 'widget.json');
  loadCfg(); cfg.hgt = 0;
  ipcMain.handle('widget:get', snapshot);
  ipcMain.on('widget:resize', (_e, h) => { cfg.hgt = Math.max(150, Math.min(Math.round(Number(h) || H_COMPACT), 480)); applySize(); });
  ipcMain.on('widget:open-app', () => openApp());
  ipcMain.on('widget:refresh', () => refresh());
  ipcMain.on('widget:hide', () => setVisible(false));
  ipcMain.handle('widget:toggle', async (_e, p, i) => {
    for (const sec of state.sections) {
      if (sec.p !== p) continue;
      const it = sec.tasks.find((x) => x.i === i);
      if (it) it.s = it.s === 1 ? 0 : 1; // darhol (optimistik)
    }
    push();
    try { await api('boost_toggle_task', { id: p, index: i }); } catch (_) {}
    refresh();
    return true;
  });
  create();
  refresh();
  watchingFinance = true;
  async function watch() {
    const tok = getToken();
    let delay = 5000;
    if (tok) {
      try { await refreshFinance(tok, true); if (tok === balanceOwner) delay = 1000; } catch (_) {}
    }
    if (watchingFinance) { push(); financeTimer = setTimeout(watch, delay); }
  }
  financeTimer = setTimeout(watch, 1000);
  timer = setInterval(refresh, 60 * 1000);
}

function stop() { watchingFinance = false; clearTimeout(financeTimer); if (timer) clearInterval(timer); }

module.exports = { init, stop, setVisible, isVisible, refresh };
