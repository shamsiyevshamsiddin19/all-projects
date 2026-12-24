const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const playlist = require("../assets/playlist.js").TVPlaylist;

test("Toifa belgisi ustun, eski ro‘yxatdagi nom va bo‘lim ham hisobga olinadi", () => {
  const rows = [
    'group-title="Rus tilidagi kanallar" tvg-country="RU",Муз ТВ +4',
    'group-title="Спортивные",Канал 1',
    'tvg-category="cinema" group-title="Rus tilidagi kanallar",Sport haqida filmlar',
    'group-title="O‘zbek kanallari",X',
    'group-title="O‘zbek kanallari",Navo'
  ];
  const channels = playlist.parse(rows.map((row, n) =>
    "#EXTINF:-1 " + row + "\nhttps://example.org/" + n + ".m3u8").join("\n"));
  const groups = playlist.byCategory(channels);
  assert.deepEqual(groups.map(g => g.code), ["cinema", "music", "sport", "other"]);
  assert.deepEqual(groups[1].channels.map(c => c.id), ["ru:муз тв +4", "uz:navo"]);
  assert.equal(groups[1].channels[0].country, "RU");
  assert.deepEqual(playlist.byCategory([]), []);
});

for (const file of ["ochiq.m3u", "kanallar.m3u"]) {
  const filename = path.join(__dirname, "..", "data", file);
  if (!fs.existsSync(filename)) continue;
  test(file + " ichidagi har bir efir faqat bitta toifaga kiradi", () => {
    const channels = playlist.prioritize(playlist.parse(fs.readFileSync(filename, "utf8")));
    const originalOrder = channels.map(item => item.id);
    const groups = playlist.byCategory(channels);
    assert.deepEqual(groups.slice(0, 3).map(g => g.code), ["cinema", "music", "sport"]);
    const members = groups.flatMap(group => group.channels);
    assert.equal(members.length, channels.length);
    assert.deepEqual(new Set(members), new Set(channels));
    assert.deepEqual(channels.map(item => item.id), originalOrder);
    for (const [name, category] of [["Kinoteatr", "cinema"], ["Navo", "music"], ["Sport", "sport"], ["Bolajon", "kids"]]) {
      assert.equal(channels.find(c => c.name === name).category, category);
    }
  });
}
