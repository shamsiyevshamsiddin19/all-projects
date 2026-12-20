#!/usr/bin/env node
'use strict';

/**
 * Deploydan oldin asosiy sahifalarni headless Chrome'da ochib,
 * kutilmagan JS xatolari (ReferenceError, TypeError va h.k.) yo'qligini tekshiradi.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ROUTES = ['#/home', '#/finance', '#/settings', '#/kun', '#/day_summary', '#/stats', '#/manage'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url, 'http://127.0.0.1');
      if (urlObj.pathname === '/api') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          success: true,
          holat: true,
          kirganmi: true,
          role: 'admin',
          ok: true,
          authenticated: true,
          logged_in: true,
          user: { id: 1, email: 'smoke@local', doktor_email: 'smoke@local', name: 'Smoke', is_admin: true, role: 'admin' },
          topics: [],
          items: [],
          entries: [],
          goals: [],
          tokens: [],
          revisions: {},
          stats: {}
        }));
        return;
      }
      let rel = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;
      const filePath = path.join(ROOT, decodeURIComponent(rel));
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function launchChrome(bin, profileDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      'about:blank'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error('Chrome startup timeout'));
    }, 10000);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ proc, wsUrl: m[1] });
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error('Chrome exited early: ' + code));
    });
  });
}

async function run() {
  const chromeBin = findChrome();
  if (!chromeBin) {
    console.log('  ⚠  Smoke check o\'tkazib yuborildi (Chrome topilmadi)');
    process.exit(0);
  }

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yordamchi-smoke-'));
  const { server, port } = await startStaticServer();
  let chromeProc = null;
  let ws = null;

  try {
    const launched = await launchChrome(chromeBin, profileDir);
    chromeProc = launched.proc;
    const debugPort = new URL(launched.wsUrl).port;
    const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
      throw new Error('CDP page target topilmadi');
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    const errors = [];

    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(ev.data.toString());
      if (data.id && pending.has(data.id)) {
        pending.get(data.id)(data);
        pending.delete(data.id);
      }
      if (data.method === 'Runtime.exceptionThrown') {
        const d = data.params && data.params.exceptionDetails;
        const msg = (d && d.exception && d.exception.description) || (d && d.text) || 'Uncaught exception';
        errors.push(msg);
      }
    });

    const send = (method, params = {}) => new Promise((resolve) => {
      const id = ++msgId;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });

    await send('Page.enable');
    await send('Runtime.enable');

    const baseUrl = `http://127.0.0.1:${port}/index.html`;
    await send('Page.navigate', { url: baseUrl });
    await new Promise((r) => setTimeout(r, 900));

    for (const route of ROUTES) {
      await send('Runtime.evaluate', { expression: `location.hash = ${JSON.stringify(route)};` });
      await new Promise((r) => setTimeout(r, 450));
    }

    if (errors.length) {
      console.error('  ✗  Smoke check xatolarni aniqladi:');
      errors.forEach((e) => console.error('     -', e.split('\n')[0]));
      process.exitCode = 1;
    } else {
      console.log(`  ✓  Smoke check: ${ROUTES.length}/${ROUTES.length} sahifa xatosiz ochildi`);
    }
  } finally {
    try { if (ws) ws.close(); } catch (_) {}
    try { if (chromeProc) chromeProc.kill('SIGKILL'); } catch (_) {}
    server.close();
    setTimeout(() => {
      try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (_) {}
    }, 100);
  }
}

run().catch((err) => {
  console.error('  ✗  Smoke check xatosi:', err.message);
  process.exit(1);
});
