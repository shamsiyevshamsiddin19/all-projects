'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'assets/js/app2/video-dictation.js'), 'utf8');
const start = source.indexOf('  function captionProgress(');
const end = source.indexOf('  function score(', start);
assert(start >= 0 && end > start);
const captionProgress = new Function(source.slice(start, end) + '\nreturn captionProgress;')();

for (const [typed, expected, matched, remaining] of [
  ['', 'Good to meet you, too.', '', 'Good to meet you, too.'],
  ['Good', 'Good to meet you, too.', 'Good', ' to meet you, too.'],
  ['good to mee', 'Good to meet you, too.', 'Good to mee', 't you, too.'],
  ['God', 'Good to meet you, too.', 'Go', 'od to meet you, too.'],
  ['GOOD TO MEET YOU TOO', 'Good to meet you, too.', 'Good to meet you, too.', ''],
  ['привет', 'Привет, как дела?', 'Привет,', ' как дела?'],
  ['еще', 'Ещё раз.', 'Ещё', ' раз.'],
  ['добрый  день', 'Добрый день!', 'Добрый день!', ''],
  ['Good to meet you, too. extra', 'Good to meet you, too.', 'Good to meet you, too.', ''],
]) {
  assert.deepEqual(captionProgress(typed, expected), { matched, remaining });
}

const { typingPresentation, segmentIndexAt } = new Function(source.slice(start, end) +
  '\nreturn {typingPresentation, segmentIndexAt};')();
assert.deepEqual(typingPresentation('Gox', 'Good to meet you.'), { matched: 'Go', wrong: 'x', remaining: 'od to meet you.' });
assert.deepEqual(typingPresentation('Good', 'Good to meet you.'), { matched: 'Good', wrong: '', remaining: ' to meet you.' });
assert.equal(typingPresentation('Goodz', 'Good').wrong, 'z');
const cues = [{ start: 3, end: 6 }, { start: 8, end: 12 }, { start: 13, end: 16 }];
assert.equal(segmentIndexAt(cues, 0), 0);
assert.equal(segmentIndexAt(cues, 6.5), 0);
assert.equal(segmentIndexAt(cues, 8.1), 1);
assert.equal(segmentIndexAt(cues, 13.2), 2);
assert.equal(segmentIndexAt(cues, 40), 2);
assert.equal(segmentIndexAt(cues, 4), 0, 'Orqaga surish ham sinxron');

// Pleyer uzluksiz ijro va vaqt oqimini yuboradi, gap oxirida pauza yo‘q.
let options, modules = ['captions'], hidden = 0, handlers = {}, tick, time = 0;
let pauses = 0, plays = 0, seeks = [];
const messages = [];
const parent = { postMessage(data) { messages.push(data); } };
const target = {
  getOptions: () => modules,
  unloadModule() { hidden++; modules = []; },
  getIframe: () => ({}),
  getCurrentTime: () => time,
  getDuration: () => 90,
  seekTo(value) { seeks.push(value); time = value; },
  playVideo() { plays++; },
  pauseVideo() { pauses++; },
};
const window = { parent, addEventListener(type, fn) { handlers[type] = fn; } };
const context = {
  window, parent, location: { origin: 'https://example.test',
    search: '?video=abcdefghijk&parent=https%3A%2F%2Fexample.test' },
  URLSearchParams, clearInterval() {}, setInterval(fn) { tick = fn; },
  document: { createElement: () => ({}), head: { append() {} } },
  YT: { Player: function (_, value) { options = value; return target; },
    PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 } },
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/video-dictation/player.js'), 'utf8'), context);
window.onYouTubeIframeAPIReady();
assert.equal(options.playerVars.cc_load_policy, 0);
options.events.onReady({ target });
assert.equal(hidden, 1);
modules = ['captions'];
options.events.onApiChange({ target });
assert.equal(hidden, 1);
const command = (type, detail = {}) => handlers.message({ source: parent, origin: 'https://example.test',
  data: { channel: 'yd-player', type, ...detail } });
command('play');
assert.equal(plays, 1);
options.events.onStateChange({ data: 1, target });
time = 8; tick(); time = 14; tick();
assert.equal(pauses, 0, 'Gaplar almashganda video to‘xtamasin');
assert(messages.some(m => m.type === 'time' && m.time === 14));
command('seek', { time: 3, resume: true });
assert.deepEqual(seeks, [3]);
assert.equal(plays, 2);
command('pause');
assert.equal(pauses, 1, 'Faqat foydalanuvchi pauza berganda');
assert(!source.includes('yd-transcript'));
assert(!source.includes('name="subtitles"'));
assert(!source.includes('yd-answer'), 'Alohida ko‘rinadigan yozuv maydoni yo‘q');
assert(source.includes('class="yd-caption"'));
assert(source.includes("data.type === 'time'"));
assert(source.includes('name="answer"'));
console.log('YouTube diktanti: 32 tekshiruv muvaffaqiyatli.');
