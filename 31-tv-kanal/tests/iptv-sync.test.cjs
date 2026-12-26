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
