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

// YouTube pleyeri modulini soxta API bilan tekshirib, CC boshida
// o‘chirilishi va foydalanuvchi uni yana yoqa olishini tasdiqlaymiz.
let options, modules = ['captions'], hidden = 0, handlers = {};
const parent = { postMessage() {} };
const target = {
  getOptions: () => modules,
  unloadModule() { hidden++; modules = []; },
  getIframe: () => ({}),
  loadVideoById() { modules = ['captions']; },
};
const window = { parent, addEventListener(type, fn) { handlers[type] = fn; } };
const context = {
  window, parent, location: { origin: 'https://example.test',
    search: '?video=abcdefghijk&parent=https%3A%2F%2Fexample.test' },
  URLSearchParams, clearInterval() {}, setInterval() {},
  document: { createElement: () => ({}), head: { append() {} } },
  YT: { Player: function (_, value) { options = value; return target; },
    PlayerState: { PLAYING: 1, ENDED: 0 } },
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/video-dictation/player.js'), 'utf8'), context);
window.onYouTubeIframeAPIReady();
assert.equal(options.playerVars.cc_load_policy, 0);
options.events.onReady({ target });
assert.equal(hidden, 1);
modules = ['captions'];
options.events.onApiChange({ target });
assert.equal(hidden, 1, 'CC qo‘lda yoqilsa qayta bloklanmasin');
handlers.message({ source: parent, origin: 'https://example.test',
  data: { channel: 'yd-player', type: 'play', start: 0, end: 3, token: 1 } });
options.events.onStateChange({ data: 1, target });
assert.equal(hidden, 2, 'Yangi mashq boshida CC o‘chsin');
assert(!source.includes('yd-transcript'), 'Manual transkript bo‘limi yo‘q');
assert(!source.includes('name="subtitles"'), 'Subtitr fayli bo‘limi yo‘q');
assert(source.includes('Mashqni boshlash'), 'Bitta asosiy boshlash amali');
assert(source.includes('requestSubmit()'), 'Enter bilan tekshirish');
assert(source.includes('moveSegment(1)'), 'Tekshiruvdan keyin navbatdagi gap');
console.log('YouTube diktanti: 17 tekshiruv muvaffaqiyatli.');
