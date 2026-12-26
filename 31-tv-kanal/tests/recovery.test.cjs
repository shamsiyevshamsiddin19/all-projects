const test = require("node:test");
const assert = require("node:assert/strict");
const stream = require("../assets/streaming.js");
const playlist = require("../assets/playlist.js").TVPlaylist;

test("Zaxiralar tartibi, kanal raqami va sevimli kanal IDsi saqlanadi", () => {
  const channels = playlist.prioritize(playlist.parse([
    "#EXTM3U", "#EXTBACKUP:https://ignore.example/",
    "#EXTINF:-1,A", "#EXTBACKUP:https://b.example/",
    "#EXTBACKUP:https://b.example/", "#EXTBACKUP:javascript:alert(1)",
    "#EXTBACKUP:https://a.example/", "#EXTBACKUP:https://c.example/",
    "https://a.example/", "#EXTINF:-1,B", "https://d.example/"
  ].join("\n")));
  assert.equal(channels.length, 2);
  assert.equal(channels[0].id, "uz:a");
  assert.equal(channels[1].number, 2);
  assert.deepEqual(channels[0].backups, ["https://b.example/", "https://c.example/"]);
  assert.deepEqual(channels[1].backups, []);
});

test("Ishlagan manbadan boshlaydi va doimiy xatoni takrorlamaydi", () => {
  const r = stream.recovery("a", ["b", "b", "c"], "b");
  assert.equal(r.current().url, "b");
  assert.equal(r.current().count, 3);
  assert.equal(r.next(true).url, "c");
  assert.equal(r.next(false).url, "a");
  r.stable();
  assert.equal(r.current().attempts, 0);
  assert.equal(r.next(true).url, "c");
  assert.equal(r.current().multiple, false);
  assert.equal(r.next(true), null);
});

test("Urinishlar chegaralangan, yakka manbada kutish vaqti oshadi", () => {
  const r = stream.recovery("a", [], "old");
  assert.equal(r.current().url, "a");
  assert.deepEqual([r.next(false).delay, r.next(false).delay, r.next(false).delay], [1500, 3500, 8000]);
  assert.equal(r.next(false), null);
  const timeout = (i, multi) => stream.config(i, multi).manifestLoadPolicy.default.maxTimeToFirstByteMs;
  assert.ok(timeout(0, true) < timeout(0, false));
  assert.ok(timeout(0, false) < timeout(2, false));
  assert.equal(timeout(30, false), 32000);
});

test("Uchta yoki undan ortiq zaxira ham navbatda qoladi", () => {
  const r = stream.recovery("a", ["b", "c", "d", "e"]);
  for (const url of ["b", "c", "d", "e"]) assert.equal(r.next(true).url, url);
  assert.equal(r.next(true), null);
});

test("Yo‘qolgan sifatni chetlab qolgan eng past bitreytni tanlaydi", () => {
  assert.equal(stream.lowest([{bitrate: 2}, {bitrate: 1}, {bitrate: 5}], 1), 0);
  assert.equal(stream.lowest([{}, {}], 0), 1);
  assert.equal(stream.lowest([], 0), -1);
});

test("Ruxsat, manzil, kechikish, hudud va format xabarlari farq qiladi", () => {
  assert.match(stream.reason(403), /ruxsat/);
  assert.match(stream.reason(404), /topilmadi/);
  assert.match(stream.reason(0, "manifestLoadTimeOut"), /vaqtida/);
  assert.match(stream.reason(451), /Hudud/);
  assert.match(stream.reason(503), /server/);
  assert.match(stream.reason(0, "manifestParsingError"), /format/);
});

// Tizen pleyerini soxta soat bilan tekshiramiz. Hech qanday oqim yuklanmaydi.
function device() {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const callbacks = new Map();
  const opened = [], states = [];
  const window = new EventTarget();
  let n = 0;
  window.navigator = { onLine: true };
  window.setTimeout = (fn, ms) => {
    callbacks.set(++n, { fn, ms });
    return n;
  };
  window.clearTimeout = id => callbacks.delete(id);
  function tick(ms) {
    for (const [id, task] of Array.from(callbacks)) {
      if (task.ms === ms && callbacks.delete(id)) task.fn();
    }
  }
  let listener, prepared;
  window.webapis = { avplay: {
    getState: () => "NONE", open: url => opened.push(url),
    setListener: events => { listener = events; },
    setDisplayRect() {}, setDisplayMethod() {}, play() {},
    prepareAsync(ready) { prepared = ready; }
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve("../assets/player.js"), "utf8"), {
    window, TVStream: stream, setTimeout: window.setTimeout, clearTimeout: window.clearTimeout
  });
  const player = window.TVPlayer.create({}, {}, value => states.push(value));
  return { player, opened, states, tick, ready: () => prepared(), fail: () => listener.onerror(),
    online(on) {
      window.navigator.onLine = on;
      window.dispatchEvent(new Event(on ? "online" : "offline"));
    }
  };
}

test("Zaxira 20 soniya ishlagach shu seansda birinchi tanlanadi", () => {
  const d = device();
  d.player.play("a", ["b"]);
  d.fail();
  d.tick(250);
  d.ready();
  d.tick(20000);
  d.player.play("other");
  d.player.play("a", ["b"]);
  assert.deepEqual(d.opened, ["a", "b", "other", "b"]);
});

test("Internetni kutish urinishni sarflamaydi va eski kanalga qaytmaydi", () => {
  const d = device();
  d.online(false);
  d.player.play("a", ["b"]);
  assert.deepEqual(d.opened, []);
  d.online(true);
  d.fail();
  d.player.play("new");
  d.tick(250);
  d.online(false);
  d.online(true);
  d.ready();
  assert.deepEqual(d.opened, ["a", "new", "new"]);
  assert.equal(d.states.at(-1), "playing");
  d.player.stop();
  d.online(false);
  d.online(true);
  assert.equal(d.opened.length, 3);
});

test("Vaqtinchalik xatoda tanaffusdan keyin tiklanadi, kanal almashsa kutish tugaydi", () => {
  const d = device();
  d.player.play("first");
  for (const delay of [1500,3500,8000]) { d.fail(); d.tick(delay); }
  d.fail();
  assert.equal(d.states.at(-1), "error");
  d.tick(30000);
  assert.equal(d.opened.length, 5);
  d.player.play("second");
  d.tick(60000);
  assert.equal(d.opened.at(-1), "second");
});

test("Yaqinda rad etilgan manba o‘tkazib yuboriladi, qolganlari ishlatiladi", () => {
  const r = stream.recovery("a", ["b", "c"], "a", [0, 2]);
  assert.equal(r.current().url, "b");
  assert.equal(r.current().index, 1);
  assert.equal(r.current().multiple, false);
  assert.equal(r.next(false).url, "b");
  assert.equal(r.next(true), null);
  assert.equal(stream.retryable(526), false);
  assert.match(stream.reason(526), /sertifikati/);
});

test("Kanal tartibi saqlanadi va uzilganda keyingi sinalgan manba tanlanadi", () => {
  const [ch] = playlist.parse('#EXTINF:-1 tvg-order="2,1" tvg-device="2",Test\n' +
    '#EXTBACKUP:https://example.org/b\n#EXTBACKUP:https://example.org/c\nhttps://example.org/a');
  assert.deepEqual(ch.order, [2, 1]);
  assert.deepEqual(ch.device, [2]);
  const r = stream.recovery(ch.url, ch.backups, undefined, [], [...ch.order, 2, 99, -1]);
  assert.equal(r.current().index, 2);
  assert.equal(r.next(true).index, 1);
  assert.equal(r.next(true).index, 0);
  assert.equal(r.next(true), null);
  assert.equal(stream.recovery(ch.url, ch.backups, ch.url, [], ch.order).current().index, 0);
  assert.equal(stream.recovery(ch.url, ch.backups, undefined, [2], ch.order).current().index, 1);
});
