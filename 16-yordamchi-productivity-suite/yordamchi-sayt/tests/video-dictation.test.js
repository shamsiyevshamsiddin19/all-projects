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

const { typingPresentation, shortcutAction, youtubeClipboard } = new Function(
  source.slice(source.indexOf('  function videoId('), source.indexOf('  function transcriptSegments(')) +
  source.slice(start, end) + '\nreturn {typingPresentation, shortcutAction, youtubeClipboard};')();
assert.deepEqual(typingPresentation('Gox', 'Good to meet you.'), { matched: 'Go', wrong: 'x', remaining: 'od to meet you.' });
assert.deepEqual(typingPresentation('Good', 'Good to meet you.'), { matched: 'Good', wrong: '', remaining: ' to meet you.' });
assert.equal(typingPresentation('Goodz', 'Good').wrong, 'z');
assert.equal(youtubeClipboard(' https://youtu.be/abcdefghijk '), 'https://youtu.be/abcdefghijk');
assert.equal(youtubeClipboard('https://example.com/abcdefghijk'), '');
assert.equal(youtubeClipboard('random text'), '');
assert.equal(youtubeClipboard('https://youtube.com.example.com/watch?v=abcdefghijk'), '');
assert.equal(shortcutAction({ code: 'KeyQ' }, false), 'previous');
assert.equal(shortcutAction({ code: 'KeyW' }, false), 'replay');
assert.equal(shortcutAction({ code: 'KeyE' }, false), 'next');
assert.equal(shortcutAction({ code: 'Space' }, false), 'toggle');
assert.equal(shortcutAction({ code: 'Enter' }, true), 'next');
assert.equal(shortcutAction({ code: 'KeyQ' }, true), '', 'Q harfi yozishga xalaqit bermasin');
assert.equal(shortcutAction({ code: 'Space' }, true), '', 'Matn ichida bo‘sh joy yozilsin');
assert.equal(shortcutAction({ code: 'KeyW', altKey: true }, true), 'replay');
assert.equal(shortcutAction({ code: 'Escape' }, true), 'blur');
assert.equal(shortcutAction({ code: 'Enter', isComposing: true }, true), '');
assert.equal(shortcutAction({ code: 'KeyE', repeat: true }, false), '');

// Har bir gap faqat o‘z vaqt oralig‘ida ijro qilinadi.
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
  URLSearchParams, Date, clearInterval() {}, setInterval(fn) { tick = fn; },
  document: { createElement: () => ({}), head: { append() {} } },
  YT: { Player: function (_, value) { options = value; return target; },
    PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 } },
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/video-dictation/player.js'), 'utf8'), context);
window.onYouTubeIframeAPIReady();
assert.equal(options.playerVars.controls, 0);
assert.equal(options.playerVars.disablekb, 1);
assert.equal(options.playerVars.cc_load_policy, 0);
options.events.onReady({ target });
assert.equal(hidden, 1);
const command = (type, detail = {}) => handlers.message({ source: parent, origin: 'https://example.test',
  data: { channel: 'yd-player', type, ...detail } });
command('segment', { start: 3, end: 6, token: 1 });
assert.deepEqual(seeks, [3]);
assert.equal(plays, 1);
options.events.onStateChange({ data: 1, target });
time = 4.5; tick();
assert.equal(pauses, 0);
time = 5.96; tick();
assert.equal(pauses, 1);
assert(messages.some(m => m.type === 'finished' && m.token === 1));
time = 7; tick();
assert.equal(pauses, 1, 'Gap tugaganda avtomatik keyingi gapga o‘tmasin');
command('segment', { start: 8, end: 10, token: 2 });
assert.deepEqual(seeks, [3, 8]);
assert.equal(plays, 2);
command('pause', { token: 2 });
assert.equal(pauses, 2);
command('play', { token: 2 });
assert.equal(plays, 3);
assert(!source.includes('yd-transcript'));
assert(!source.includes('name="subtitles"'));
assert(source.includes('App.view(ENTRY'));
assert(source.includes('App.view(PRACTICE'));
assert(source.includes('autocomplete="off"'));
assert(source.includes('navigator.clipboard.readText()'));
console.log('YouTube diktanti: clipboard, klaviatura, alohida sahifa va gap chegarasi tekshiruvlari o‘tdi.');
