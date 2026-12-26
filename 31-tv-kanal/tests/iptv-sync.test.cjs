const test = require("node:test");
const assert = require("node:assert/strict");
const { TVPlaylist } = require("../assets/playlist.js");

test("API qo‘shimchasi mahalliy kanallar raqamini va sevimlilarni o‘zgartirmaydi", () => {
  const base = '#EXTINF:-1 group-title="Ruscha",Пример\nhttps://example.org/1.m3u8\n';
  const extra = '#EXTINF:-1 tvg-relay="12123456567899" tvg-local="0" tvg-api="1" tvg-id="A.uz",A\nhttps://example.org/2.m3u8\n';
  const channels = TVPlaylist.prioritize(TVPlaylist.parse(base + extra));
  assert.equal(channels[0].id, "ru:пример");
  assert.equal(channels[0].number, 1);
  assert.equal(channels[1].id, "iptv:A.uz");
  assert.equal(channels[1].route, 12123456567899);
  assert.equal(channels[1].localSources, 0);
});

test("Jahon kanallari alohida guruhda va mahalliy efirlardan keyin turadi", () => {
  const text = ['#EXTINF:-1 group-title="Ruscha",А', 'https://example.org/ru.m3u8',
    '#EXTINF:-1 tvg-country="US" tvg-id="X.us" group-title="Jahon" tvg-api="1",World News',
    'https://example.org/us.m3u8',
    '#EXTINF:-1 tvg-country="UZ" group-title="O‘zbek" tvg-api="1",Yangi',
    'https://example.org/uz.m3u8'].join('\n');
  const result = TVPlaylist.prioritize(TVPlaylist.parse(text));
  assert.deepEqual(result.map(c => c.group), ['ru', 'uz', 'world']);
  assert.equal(result[2].id, 'iptv:X.us');
  assert.equal(TVPlaylist.countryName('TR'), 'Turkiya');
});

test("Qidiruv turli tutuq belgilari, ruscha yo va ortiqcha bo‘shliqlarni taniydi", () => {
  const rows = [{ name: "O‘zbekiston 24", number: 1 }, { name: "Ёлка", number: 2 }];
  const { findChannels } = TVPlaylist;
  assert.deepEqual(findChannels(rows, " O'zbekiston  24 "), [rows[0]]);
  assert.deepEqual(findChannels(rows, "OZBEKISTON"), [rows[0]]);
  assert.deepEqual(findChannels(rows, "елка"), [rows[1]]);
  assert.deepEqual(findChannels(rows, "00abc"), []);
});

test("Aniq raqam va nom boshiga chiqadi. Kanal tartibi o‘zgarmaydi", () => {
  const rows = [{ name: "TV 23", number: 2341 }, { name: "TV Sport", number: 23 },
    { name: "TV", number: 115 }];
  assert.deepEqual(TVPlaylist.findChannels(rows, "23").map(row => row.number), [23,2341]);
  assert.deepEqual(TVPlaylist.findChannels(rows, "TV").map(row => row.number), [115,2341,23]);
  assert.deepEqual(rows.map(row => row.number), [2341,23,115]);
});
