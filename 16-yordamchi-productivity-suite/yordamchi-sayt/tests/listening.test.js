'use strict';

const assert = require('assert');
const path = require('path');

const SpellingEngine = require(path.resolve(__dirname, '../assets/js/app2/listening.js'));

// 1. Fisher-Yates Shuffle Bag: 1-10 full cycle has all 10 unique numbers, no back-to-back repeat across cycles
const eng = SpellingEngine.create();
const cycle1 = [];
for (let i = 0; i < 10; i++) cycle1.push(eng.generate('english', '1-10'));
assert.strictEqual(new Set(cycle1).size, 10, '1-10 full cycle must contain all 10 unique numbers');

// Across 50 reshuffles, no two consecutive items may ever be identical
let prev = cycle1[cycle1.length - 1];
for (let i = 0; i < 200; i++) {
  const next = eng.generate('english', '1-10');
  assert.notStrictEqual(next, prev, `Back-to-back repeat detected on 1-10: ${next}`);
  prev = next;
}

// 2. Adaptive Mistake Re-Queue: scheduled wrong item returns within 2..4 turns
const engRetry = SpellingEngine.create();
engRetry.scheduleRetry('english:1-100', '47');
const upcoming = [];
for (let i = 0; i < 5; i++) upcoming.push(engRetry.generate('english', '1-100'));
assert.ok(upcoming.includes('47'), 'Scheduled mistake item must reappear within 2-4 turns');

// 3. Natural spoken dates with full year (English & Russian)
assert.strictEqual(SpellingEngine.formatSpokenDate('16.12.2024', 'english'), 'December 16th, 2024');
assert.strictEqual(SpellingEngine.formatSpokenDate('01.01.2005', 'english'), 'January 1st, 2005');
assert.strictEqual(SpellingEngine.formatSpokenDate('22.07.1998', 'english'), 'July 22nd, 1998');
assert.strictEqual(SpellingEngine.formatSpokenDate('03.05.2021', 'english'), 'May 3rd, 2021');
assert.strictEqual(SpellingEngine.formatSpokenDate('11.11.2011', 'english'), 'November 11th, 2011');
assert.strictEqual(SpellingEngine.formatSpokenDate('16.12.2024', 'russian'), 'шестнадцатое декабря 2024 года');
assert.strictEqual(SpellingEngine.formatSpokenDate('01.03.1995', 'russian'), 'первое марта 1995 года');
assert.strictEqual(SpellingEngine.formatSpokenDate('04.07', 'english'), 'July 4th');

// 4. Calendar date generator: valid DD.MM.YYYY including leap year handling
assert.strictEqual(SpellingEngine.daysInMonth(2, 2024), 29);
assert.strictEqual(SpellingEngine.daysInMonth(2, 2023), 28);
assert.strictEqual(SpellingEngine.daysInMonth(4, 2024), 30);
for (let i = 0; i < 60; i++) {
  const d = eng.generate('russian', 'date');
  assert.match(d, /^\d{2}\.\d{2}\.\d{4}$/, `Date must be DD.MM.YYYY, got ${d}`);
  const [dd, mm, yy] = d.split('.').map(Number);
  assert.ok(mm >= 1 && mm <= 12);
  assert.ok(dd >= 1 && dd <= SpellingEngine.daysInMonth(mm, yy), `Invalid calendar day ${d}`);
  assert.ok(yy >= 1960 && yy <= 2029);
}

// 5. Stratified 1-100, 100-2100, and money produce varied non-repeating values
const nums100 = new Set();
for (let i = 0; i < 30; i++) nums100.add(eng.generate('english', '1-100'));
assert.ok(nums100.size >= 20, '1-100 generator must produce high variety');

const nums2k = new Set();
for (let i = 0; i < 30; i++) nums2k.add(eng.generate('russian', '100-2100'));
assert.ok(nums2k.size >= 25, '100-2100 generator must produce high variety');

const moneys = new Set();
for (let i = 0; i < 20; i++) moneys.add(eng.generate('english', 'money'));
assert.ok(moneys.size >= 14, 'Money generator must cover diverse scales');

// 6. Custom list uses shuffle bag without back-to-back repeat
const custom = ['alpha', 'beta', 'gamma', 'delta'];
let prevC = '';
const seenC = new Set();
for (let i = 0; i < 20; i++) {
  const w = eng.generate('english', 'words', custom);
  seenC.add(w);
  assert.notStrictEqual(w, prevC, 'Custom shuffle bag must not repeat back-to-back');
  prevC = w;
}
assert.strictEqual(seenC.size, 4);

console.log('listening.test.js: all checks passed');
