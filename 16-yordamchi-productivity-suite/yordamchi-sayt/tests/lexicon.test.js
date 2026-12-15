'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const enData = JSON.parse(fs.readFileSync(path.join(rootDir, 'assets/data/lexicon-en.json'), 'utf8'));
const ruData = JSON.parse(fs.readFileSync(path.join(rootDir, 'assets/data/lexicon-ru.json'), 'utf8'));

assert.strictEqual(enData.v, 1);
assert.strictEqual(enData.count, 8000);
assert.strictEqual(enData.items.length, 8000);
assert.strictEqual(ruData.v, 1);
assert.ok(ruData.count >= 7980, 'RU lexicon count expected >= 7980');

// Build sandbox with WordState + Lexicon
const storage = Object.create(null);
const sandbox = {
  window: null,
  localStorage: {
    getItem: k => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: k => { delete storage[k]; },
  },
  addEventListener: () => {},
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

vm.runInContext(fs.readFileSync(path.join(rootDir, 'assets/js/core/wordstate.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(rootDir, 'assets/js/core/lexicon.js'), 'utf8'), sandbox);

const { Lexicon, WordState } = sandbox;
assert.ok(Lexicon, 'window.Lexicon must be defined');

Lexicon.loadFromData('english', enData);
Lexicon.loadFromData('russian', ruData);

assert.strictEqual(Lexicon.isLoaded('english'), true);
assert.strictEqual(Lexicon.isLoaded('russian'), true);

// 1. Exact & morphology EN
assert.ok(Lexicon.translate('abandon', 'english'), 'exact EN word');
assert.ok(Lexicon.translate('abandoned', 'english'), 'EN -ed suffix');
assert.ok(Lexicon.translate('went', 'english'), 'EN irregular verb went -> go');
assert.ok(Lexicon.translate("don't", 'english'), 'EN contraction');

// 2. Exact, stem & short-adjective RU
assert.strictEqual(Lexicon.translate('удивителен', 'russian').toLowerCase(), 'ajoyib');
assert.strictEqual(Lexicon.translate('красив', 'russian').toLowerCase(), 'chiroyli');
assert.ok(Lexicon.translate('говорить', 'russian'), 'exact RU verb');

// 3. Noise & identity filter
assert.strictEqual(Lexicon.translate('12345', 'english'), '');
assert.strictEqual(Lexicon.translate('a', 'english'), '');

// 4. WordState.isMastered integration + auto cache invalidation
const before = Lexicon.translate('удивителен', 'russian', { skipMastered: true });
assert.strictEqual(before.toLowerCase(), 'ajoyib');
WordState.toggleMastered('удивительный');
const afterMastered = Lexicon.translate('удивителен', 'russian', { skipMastered: true });
assert.strictEqual(afterMastered, '', 'mastered lemma must be skipped immediately');
WordState.toggleMastered('удивительный');
const afterUnmastered = Lexicon.translate('удивителен', 'russian', { skipMastered: true });
assert.strictEqual(afterUnmastered.toLowerCase(), 'ajoyib', 'unmastered lemma must reappear immediately');

// 5. Blocks, ranges, search, markdown, stats
const block1 = Lexicon.getBlock('english', '1-8000/1-1000/1-100');
assert.strictEqual(block1.length, 100);
assert.strictEqual(block1[0].rank, 1);

const range = Lexicon.getRange('russian', 1, 50);
assert.strictEqual(range.length, 50);

const hits = Lexicon.search('aband', 'english', 10);
assert.ok(hits.some(x => x.word.toLowerCase() === 'abandon'));

const md = Lexicon.toMarkdown('russian', true);
assert.ok(md.includes('## 1-1000') && md.includes('### 1-100') && md.includes('- **говорить** — '));

const st = Lexicon.stats('english');
assert.ok(st.total >= 7990 && st.total <= 8000);
assert.strictEqual(st.mastered, 0);
assert.strictEqual(st.remaining, st.total);

console.log('Lexicon yadrosi: EN/RU morfologiya, WordState integratsiya, bloklar, qidiruv va MD testlari o‘tdi.');
