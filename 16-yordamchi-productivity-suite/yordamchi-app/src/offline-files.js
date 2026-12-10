'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

function mediaTarget(store, token, id) {
  if (!token || !/^[1-9]\d{0,17}$/.test(String(id))) return null;
  const owner = crypto.createHash('sha256').update(token).digest('hex');
  return path.join(store.offlineFilesDir, owner, String(id));
}

async function saveMedia(store, origin, token, entry) {
  const target = mediaTarget(store, token, entry.id);
  const expectedSize = Number(entry.size);
  if (!target || !Number.isSafeInteger(expectedSize) || expectedSize <= 0) return false;
  if (store.authToken !== token) return false;
  const stat = await fs.promises.stat(target).catch(() => null);
  if (stat?.size === expectedSize) return true;
  const url = new URL('/api', origin);
  url.searchParams.set('action', 'media_download');
  url.searchParams.set('id', String(entry.id));
  const temporary = target + '.' + crypto.randomUUID() + '.partial';
  try {
    await fs.promises.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token, 'Accept-Encoding': 'identity' },
      signal: AbortSignal.timeout(30 * 60 * 1000)
    });
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      return false;
    }
    if (Number(response.headers.get('content-length')) > expectedSize) {
      await response.body.cancel();
      return false;
    }
    let count = 0;
    await pipeline(Readable.fromWeb(response.body), async function* (chunks) {
      for await (const chunk of chunks) {
        if (store.authToken !== token || (count += chunk.length) > expectedSize) throw new Error('Media download changed');
        yield chunk;
      }
    }, fs.createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));
    if (store.authToken !== token || count !== expectedSize) return false;
    await fs.promises.rename(temporary, target);
    return true;
  } catch (_) {
    return false;
  } finally {
    await fs.promises.unlink(temporary).catch(() => {});
  }
}

function supportsInlineMedia(mime) {
  return /^(?:image\/(?:jpeg|png|gif|webp|avif|bmp)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf)$/i
    .test(String(mime || '').split(';')[0].trim());
}

function sendCachedMedia(store, req, res, query) {
  const token = store.authToken;
  const file = mediaTarget(store, token, query.id);
  if (!file) return false;
  const catalog = store.readApiCache('media_list', {}, {});
  const entry = catalog?.files?.find(item => String(item.id) === String(query.id));
  if (!entry) return false;
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat || stat.size !== Number(entry.size)) return false;
  const headers = {
    'Content-Type': /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(entry.mime || '') ? entry.mime : 'application/octet-stream',
    'Content-Disposition': (query.inline === '1' && supportsInlineMedia(entry.mime) ? 'inline' : 'attachment') +
      "; filename*=UTF-8''" + encodeURIComponent(String(entry.name || 'media')).replace(/'/g, '%27'),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes'
  };
  let start = 0, end = stat.size - 1;
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      if (match[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end, Number(match[2]));
      } else {
        start = Math.max(0, stat.size - Number(match[2]));
      }
    }
    if (!match || !(match[1] || match[2]) || start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size }).end();
      return true;
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(range ? 206 : 200, headers);
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', (error) => res.destroy(error));
  res.on('close', () => stream.destroy());
  stream.pipe(res);
  return true;
}

module.exports = { saveMedia, sendCachedMedia, supportsInlineMedia };
