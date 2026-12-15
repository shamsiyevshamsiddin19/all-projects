'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

(async () => {
  const request = '12345678-1234-1234-1234-123456789abc';
  const video = 'abcdefghijk';
  const jobKey = 'dictation:' + request;
  const stored = { [jobKey]: { siteTab: 7, youtubeTab: 11, video, lang: 'en', started: Date.now() } };
  const operations = [];
  let transmitted;
  let callback, onRemoved;
  const chrome = {
    storage: { session: {
      async get(key) { return key === null ? { ...stored } : { [key]: stored[key] }; },
      async remove(key) { operations.push(['removeJob', key]); delete stored[key]; },
    } },
    tabs: {
      async sendMessage(id, data) { operations.push(['send', id, data.type]); transmitted = data.entries; },
      async get(id) { return { id, active: true }; },
      async update(id) { operations.push(['activate', id]); },
      async remove(id) { operations.push(['close', id]); await onRemoved(id); },
      onRemoved: { addListener(fn) { onRemoved = fn; } },
    },
    runtime: { onMessage: { addListener(fn) { callback = fn; } } },
  };
  const context = { chrome, URL, Date };
  const worker = fs.readFileSync(path.join(__dirname, '../tools/youtube-dictation-extension/worker.js'), 'utf8');
  vm.runInNewContext(worker, context);
  const result = await new Promise(resolve => {
    callback({ type: 'captions', request, entries: [{ start: 1, end: 1.85, text: 'Hello' }, { start: 2, text: '[Music]', boundary: true }] },
      { frameId: 0, tab: { id: 11 }, url: 'https://www.youtube.com/watch?v=' + video }, resolve);
  });
  assert.equal(result.ok, true);
  assert.deepEqual(operations, [['send', 7, 'captions'], ['removeJob', jobKey], ['activate', 7], ['close', 11]]);
  assert.equal(stored[jobKey], undefined);
  assert.equal(transmitted[0].end, 1.85);
  assert.equal(transmitted[1].boundary, true);
  console.log('Chrome kengaytmasi: yuborish, qaytish, faqat yordamchi tabni yopish tasdiqlandi.');
})().catch(e => { console.error(e); process.exitCode = 1; });
