const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const playlist = require("../assets/playlist.js").TVPlaylist;

test("Til va davlat mustaqil, O‘zbekiston va Rossiya birinchi turadi", () => {
  const tags = ['tvg-country="KZ"', 'tvg-country="by"', 'tvg-id="tv.uz@SD"',
    'tvg-country="RU"', '', 'tvg-id="tv.ru" tvg-country="KZ"'];
  const sample = tags.map((tag, n) =>
    '#EXTINF:-1 ' + tag + ' group-title="Rus tilidagi kanallar",Kanal ' + n +
    '\nhttps://example.org/' + n + '.m3u8').join('\n');
  const channels = playlist.prioritize(playlist.parse(sample));
  const groups = playlist.byCountry(channels);
  assert.deepEqual(groups.map(group => group.code), ["UZ", "RU", "BY", "KZ", "ZZ"]);
  assert.deepEqual(groups[3].channels.map(item => item.number), [1, 6]);
  assert.ok(channels.every(channel => channel.group === "ru"));
  assert.equal(groups[0].channels[0].id, "ru:kanal 2");
  assert.deepEqual(playlist.byCountry([]), []);
});

for (const name of ["ochiq.m3u", "kanallar.m3u"]) {
  const file = path.join(__dirname, "..", "data", name);
  if (!fs.existsSync(file)) continue;
  test(name + " ro‘yxatida har bir kanal bir martadan sanaladi", () => {
    const channels = playlist.prioritize(playlist.parse(fs.readFileSync(file, "utf8")));
    const groups = playlist.byCountry(channels);
    const entries = groups.flatMap(group => group.channels);
    assert.deepEqual(groups.slice(0, 2).map(g => g.code), ["UZ", "RU"]);
    assert.equal(entries.length, channels.length);
    assert.equal(new Set(entries).size, channels.length);
    assert.deepEqual(channels.map(c => c.number), channels.map((_, i) => i + 1));
  });
}
