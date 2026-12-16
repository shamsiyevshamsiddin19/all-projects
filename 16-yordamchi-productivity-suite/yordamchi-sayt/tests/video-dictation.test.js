'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'assets/js/app2/video-dictation.js'), 'utf8');
const start = source.indexOf('  function captionMatch(');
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

const { typingPresentation, monkeytypeModel, shortcutAction, youtubeClipboard } = new Function(
  source.slice(source.indexOf('  function videoId('), source.indexOf('  function transcriptSegments(')) +
  source.slice(start, end) + '\nreturn {typingPresentation, monkeytypeModel, shortcutAction, youtubeClipboard};')();
assert.deepEqual(typingPresentation('Gox', 'Good to meet you.'), { matched: 'Go', wrong: 'x', remaining: 'od to meet you.' });
assert.deepEqual(typingPresentation('Good', 'Good to meet you.'), { matched: 'Good', wrong: '', remaining: ' to meet you.' });
assert.deepEqual(typingPresentation('Hi there', 'Hi — there'), { matched: 'Hi — there', wrong: '', remaining: '' });
assert.deepEqual(typingPresentation('Hi — there', 'Hi — there'), { matched: 'Hi — there', wrong: '', remaining: '' });
assert.deepEqual(typingPresentation('hello world', 'hello-world'), { matched: 'hello-world', wrong: '', remaining: '' });
assert.deepEqual(typingPresentation('dont stop', "Don't stop."), { matched: "Don't stop.", wrong: '', remaining: '' });
assert.equal(typingPresentation('Goodz', 'Good').wrong, 'z');
const mt1 = monkeytypeModel('Gox ', 'Good to meet you.');
assert.equal(mt1.words[0].error, true);
assert.equal(mt1.words[1].active, true);
assert.equal(mt1.complete, false);
const mt2 = monkeytypeModel('good to meet you', 'Good to meet you.');
assert.equal(mt2.complete, true);
assert(mt2.words.every(w => !w.error));
const mt3 = monkeytypeModel('Goodxx', 'Good');
assert(mt3.words[0].chars.some(c => c.state === 'extra' && c.ch === 'x'));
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
assert.equal(shortcutAction({ code: 'ArrowRight' }, true), 'next');
assert.equal(shortcutAction({ code: 'ArrowLeft' }, true), 'previous');
assert.equal(shortcutAction({ code: 'ArrowUp' }, true), 'volumeUp');
assert.equal(shortcutAction({ code: 'ArrowDown' }, true), 'volumeDown');
assert.equal(shortcutAction({ code: 'Tab' }, true), 'replay');
assert.equal(shortcutAction({ code: 'KeyH', ctrlKey: true }, true), 'hint');
assert.equal(shortcutAction({ code: 'Fn' }, true), 'full');
assert.equal(shortcutAction({ code: 'KeyF', altKey: true }, true), 'full');

const { transcriptSegments, splitSentences } = new Function(
  source.slice(source.indexOf('  const isSoundMarker'), source.indexOf('  // Matnning to‘g‘ri')) +
  '\nreturn {transcriptSegments, splitSentences};')();
const sample = transcriptSegments([
  { start: 0, text: '[Music]', boundary: true },
  { start: 4, text: 'Hello.' },
  { start: 6, text: '[Music]', boundary: true },
  { start: 47, text: 'How are you today?' },
  { start: 50, text: 'Great.', end: 50.75 },
  { start: 66, text: '[Applause]', boundary: true },
], 80);
assert.equal(sample.length, 3, 'Musiqa mashq qilinmaydi');
assert.equal(sample[0].start, 4);
assert(sample[0].end <= 6 && sample[0].end > 4);
assert.equal(sample[1].end, 50);
assert(Math.abs(sample[2].end - 50.85) < .001);
assert.equal(sample[2].estimated, false);
const old = transcriptSegments([{ start: 4, text: 'Hello.' }, { start: 47, text: 'How are you?' }], 60);
assert(old[0].end < 7, 'Eski kengaytmada ham 43 soniyalik jimlik ijro qilinmaydi');
const unpunctuated = transcriptSegments([{ start: 0, text: 'first idea' }, { start: 2, text: 'second idea' }, { start: 4, text: 'third idea' }], 9);
assert.equal(unpunctuated.length, 3, 'Tinish belgisi yo‘q bo‘lsa ham alohida qatorlarni majburan birlashtirmaslik');
const cleaned = transcriptSegments([
  { start: 0, text: '♪ ♪' },
  { start: 2, text: "Whenever [singing] I'm alone with you." },
  { start: 6, text: '♪ Hello (laughter) [applause], world! ♪' },
], 12);
assert.equal(cleaned.length, 2);
assert.equal(cleaned[0].text, "Whenever I'm alone with you.");
assert.equal(cleaned[1].text, 'Hello, world!');
const multi = splitSentences([{ start: 0, end: 7, text: 'Hello. How are you today?' }], 'en');
assert.equal(multi.length, 2);
assert.equal(multi[0].end, multi[1].start);
assert.equal(multi[1].end, 7);
assert(multi.every(cue => cue.estimated));

// Har bir gap faqat o‘z vaqt oralig‘ida ijro qilinadi.
let options, modules = ['captions'], hidden = 0, handlers = {}, tick, time = 0;
let pauses = 0, plays = 0, loaded = [];
const messages = [];
const parent = { postMessage(data) { messages.push(data); } };
const target = {
  getOptions: () => modules,
  unloadModule() { hidden++; modules = []; },
  getIframe: () => ({}),
  getCurrentTime: () => time,
  getDuration: () => 90,
  loadVideoById(data) { loaded.push([data.startSeconds, data.endSeconds]); time = data.startSeconds; plays++; },
  playVideo() { plays++; },
  pauseVideo() { pauses++; },
};
const window = { parent, addEventListener(type, fn) { handlers[type] = fn; } };
const context = {
  window, parent, location: { origin: 'https://example.test',
    search: '?video=abcdefghijk&parent=https%3A%2F%2Fexample.test' },
  URLSearchParams, Date, clearInterval() {}, setInterval(fn) { tick = fn; },
  document: { createElement: () => ({}), head: { append() {} }, addEventListener() {} },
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
assert.deepEqual(loaded, [[3, 6.25]]);
assert.equal(plays, 1);
options.events.onStateChange({ data: 1, target });
time = 4.5; tick();
assert.equal(pauses, 0);
time = 5.96; tick();
assert.equal(pauses, 0, 'Gapni oldin kesib qo‘ymaslik');
time = 5.98; tick();
assert.equal(pauses, 1);
assert(messages.some(m => m.type === 'finished' && m.token === 1));
time = 7; tick();
assert.equal(pauses, 1, 'Gap tugaganda avtomatik keyingi gapga o‘tmasin');
command('segment', { start: 8, end: 10, token: 2 });
assert.deepEqual(loaded, [[3, 6.25], [8, 10.25]]);
assert.equal(plays, 2);
command('pause', { token: 2 });
assert.equal(pauses, 2);
command('play', { token: 2 });
assert.equal(plays, 3);
// Qisqa gapda pendingSeek vaqtida end nuqtasidan biroz o‘tib ketsa ham darhol yakunlansin (blocked bo‘lmasin).
command('segment', { start: 12, end: 12.3, token: 3 });
time = 12.5;
options.events.onStateChange({ data: 1, target });
assert(messages.some(m => m.type === 'finished' && m.token === 3));
assert(!messages.some(m => m.type === 'blocked' && m.token === 3));
// To‘liq ko‘rish rejimi (full) endSeconds cheklovisiz to‘xtamasdan davom etadi.
command('full', { start: 12, token: 4 });
time = 50;
options.events.onStateChange({ data: 1, target });
tick();
assert(!messages.some(m => m.type === 'finished' && m.token === 4));
assert(!source.includes('yd-transcript'));
assert(!source.includes('name="subtitles"'));
assert(!source.includes('yd-navigation'));
assert(source.includes('yd-controls'));
assert(source.includes('App.view(ENTRY'));
assert(source.includes('App.view(PRACTICE'));
assert(source.includes('autocomplete="off"'));
assert(source.includes('navigator.clipboard.readText()'));

// Shadowing: Bluetooth mikrofonni chetlab o‘tish va so‘z ustiga rangli overlay modeli.
const shadowHelpersStart = source.indexOf('  const BT_MIC_RE');
const shadowHelpersEnd = source.indexOf('  function readStorageJson(', shadowHelpersStart);
assert(shadowHelpersStart >= 0 && shadowHelpersEnd > shadowHelpersStart);
const { isBluetoothMicLabel, isMonitorMicLabel, listSelectableMics, selectPreferredMic, shadowCaptionModel } = new Function(
  source.slice(shadowHelpersStart, shadowHelpersEnd) +
  '\nreturn { isBluetoothMicLabel, isMonitorMicLabel, listSelectableMics, selectPreferredMic, shadowCaptionModel };'
)();

assert.equal(isBluetoothMicLabel('HOCO W68 ANC Hands-Free'), true);
assert.equal(isBluetoothMicLabel('BlueZ Headset (HFP)'), true);
assert.equal(isBluetoothMicLabel('Built-in Audio Digital Microphone'), false);
assert.equal(isMonitorMicLabel('Monitor of Built-in Audio Analog Stereo'), true);
assert.equal(isMonitorMicLabel('Stereo Mix (Realtek)'), true);
assert.equal(isMonitorMicLabel('Built-in Audio Digital Microphone'), false);
assert.equal(
  selectPreferredMic([
    { kind: 'audioinput', deviceId: 'default', label: 'Default - HOCO W68 ANC' },
    { kind: 'audioinput', deviceId: 'mon-1', label: 'Monitor of Built-in Audio Analog Stereo' },
    { kind: 'audioinput', deviceId: 'bt-1', label: 'HOCO W68 ANC Hands-Free' },
    { kind: 'audioinput', deviceId: 'dmic-1', label: 'Tiger Lake-LP Smart Sound Technology Digital Microphone' },
    { kind: 'audiooutput', deviceId: 'spk-1', label: 'HOCO W68 ANC' },
  ], ''),
  'dmic-1',
  'Bluetooth garnitura va Monitor loopback o‘rniga noutbuk ichki mikrofoni tanlanishi shart'
);
assert.equal(
  selectPreferredMic([
    { kind: 'audioinput', deviceId: 'bt-1', label: 'HOCO W68 ANC' },
    { kind: 'audioinput', deviceId: 'usb-1', label: 'USB Condenser Mic' },
  ], 'bt-1'),
  'bt-1',
  'Foydalanuvchi qo‘lda tanlagan mikrofon saqlanib qolishi shart'
);
assert.equal(listSelectableMics([
  { kind: 'audioinput', deviceId: 'default', label: 'Default' },
  { kind: 'audioinput', deviceId: 'mon-1', label: 'Monitor of Built-in Audio Analog Stereo' },
  { kind: 'audioinput', deviceId: 'hw-1', label: 'Internal Mic' },
]).length, 1);

const sc1 = shadowCaptionModel(null, 'Hello world.');
assert.deepEqual(sc1.map(w => w.status), ['pending', 'pending']);
const sc2 = shadowCaptionModel([
  { text: 'Think', status: 'accent', heard: 'sink', issue: '/θ/ tovushini til uchida ayting' },
  { text: 'about', status: 'ok', heard: '', issue: '' },
  { text: 'it.', status: 'missed', heard: '', issue: '' },
], 'Think about it.');
assert.deepEqual(sc2.map(w => w.status), ['accent', 'ok', 'missed']);
assert.equal(sc2[0].heard, 'sink');
assert.equal(sc2[0].issue, '/θ/ tovushini til uchida ayting');

// Brauzer hali gap tugamaganida bergan natija darhol chiqishi kerak.
const speechHelpers = source.slice(source.indexOf('  function readLiveSpeech('), source.indexOf('  function shadowCaptionModel('));
const liveEngine = source.slice(source.indexOf('      const SpeechRecognition ='), source.indexOf('      const MIC_OFF_KEY'));
let recognizer, recordedTrack, renders = 0;
const track = { kind: 'audio', readyState: 'live' };
const displayed = { textContent: '' };
class FakeRecognition {
  constructor() { recognizer = this; }
  start(inputTrack) { recordedTrack = inputTrack; }
  abort() {}
}
const live = new Function('window', 'document', 'shadowStream', 'heardEl', 'renderCaption',
  speechHelpers + `
    const alive = true, shadowMicOn = true, lang = 'english';
    let index = 0;
    const attempts = new Map();
    const segments = [{ text: 'hello world' }];
    const shadowMatchModel = () => ({ pct: 50 });
    const showFeedback = () => {};
    const writeStatus = () => {};
    ` + liveEngine + '\nreturn { startLiveSpeech, stopLiveSpeech };')(
  { SpeechRecognition: FakeRecognition }, { hidden: false }, { getAudioTracks: () => [track] },
  displayed, () => { renders++; }
);
const phrase = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal });
live.startLiveSpeech(0);
assert.equal(recordedTrack, track);
assert.equal(recognizer.interimResults, true);
recognizer.onresult({ results: [phrase('hello', true), phrase('word', false)] });
assert.equal(displayed.textContent, 'hello word');
recognizer.onresult({ results: [phrase('hello', true), phrase('world', false)] });
assert.equal(displayed.textContent, 'hello world');
assert.equal(renders, 2);
live.stopLiveSpeech();
recognizer.onresult({ results: [phrase('late event', true)] });
assert.equal(displayed.textContent, 'hello world');

console.log('YouTube diktanti: subtitr va jimlik chegaralari, aniq vaqt, tugmasiz boshqaruv, shadowing mikrofon va overlay testlari o‘tdi.');
