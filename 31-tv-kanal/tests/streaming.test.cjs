const test = require("node:test");
const assert = require("node:assert/strict");
const stream = require("../assets/streaming.js");
const ahead = require("../assets/ahead.js").TVAhead;

test("Eng past bitreyt indeks yoki tasvir o‘lchamiga bog‘lanmaydi", () => {
  assert.equal(stream.lowest([{ bitrate: 3000 }, { bitrate: 900 }, { bitrate: 1200 }]), 1);
  assert.equal(stream.lowest([{ bitrate: 1200, averageBitrate: 650 }, { bitrate: 800 }]), 0);
  assert.equal(stream.lowest([{}]), 0);
});

test("Bo‘shliqdan keyingi video joriy zaxira hisobiga kirmaydi", () => {
  const buffered = { length: 2, start: i => [2, 30][i], end: i => [12, 36][i] };
  assert.equal(stream.seconds({ buffered, currentTime: 8 }), 4);
  assert.equal(stream.seconds({ buffered, currentTime: 16 }), 0);
  assert.equal(stream.seconds({ buffered, currentTime: 29.95 }), 6);
});

test("Doimiy taqiq yoki mavjud bo‘lmagan manzil takror yuklanmaydi", () => {
  for (const code of [401, 403, 404, 410]) assert.equal(stream.retryable(code), false);
  for (const code of [0, 408, 429, 503]) assert.equal(stream.retryable(code), true);
});

function fixture() {
  const loads = [];
  const fragments = [1, 2, 3, 4].map(sn => ({
    sn, url: "https://stream.example/" + sn, type: "main", level: 0,
    duration: 4, cc: 0, byteRange: []
  }));
  class Fake {
    constructor() { this.stats = { loaded: 0 }; }
    load(context, options, callbacks) {
      loads.push(this);
      this.finish = () => {
        this.stats.loaded = 42;
        callbacks.onSuccess({ data: context.url }, this.stats, context, {});
      };
      this.fail = () => callbacks.onError({ code: 503 }, context, {}, this.stats);
    }
    destroy() { this.destroyed = true; }
  }
  const queue = ahead.create(Fake, () => ({ live: true, fragments }), () => true);
  const output = [];
  function request(sn) {
    const frag = fragments[sn - 1];
    const loader = new queue.Loader({});
    loader.load({ url: frag.url, frag }, {}, {
      onSuccess: (r, stats, c) => output.push([r.data, stats.loaded, c.frag.sn])
    });
    return loader;
  }
  return { queue, fragments, request, loads, output };
}

test("Oldindan yetib kelgan bo‘lak qayta yuklanmaydi va tartib saqlanadi", async () => {
  const { request, queue, loads, output } = fixture();
  request(1);
  assert.equal(loads.length, 2);
  loads[1].finish();
  assert.equal(output.length, 0);
  loads[0].finish();
  request(2);
  await Promise.resolve();
  assert.equal(loads.length, 3);
  assert.deepEqual(output, [["https://stream.example/1", 42, 1], ["https://stream.example/2", 42, 2]]);
  queue.clear();
  assert.ok(loads[2].destroyed);
});

test("Kanal almashtirilganda kechikkan javob ijroga qaytmaydi", () => {
  const { request, queue, loads, output } = fixture();
  request(1);
  loads[0].finish();
  request(2).destroy();
  queue.clear();
  loads[1].finish();
  assert.equal(output.length, 1);
  assert.ok(loads[1].destroyed && loads[2].destroyed);
});

test("Xatodan keyin asosiy yuklovchi odatdagi so‘rovni bajaradi", () => {
  const { request, loads, output } = fixture();
  request(1);
  loads[1].fail();
  loads[0].finish();
  request(2);
  loads[2].finish();
  assert.equal(output[1][2], 2);
});

test("Boshqa manba, himoyalangan va uzilgan bo‘laklar oldindan olinmaydi", () => {
  for (const patch of [{ url: "https://other.example/2" }, { encrypted: true }, { gap: true },
    { cc: 1 }, { byteRange: [1, 10] }, { duration: 9 }]) {
    const { request, fragments, loads } = fixture();
    Object.assign(fragments[1], patch);
    request(1);
    assert.equal(loads.length, 1);
  }
});

test("Sifat variantlari va trafik rejimiga mos boshlanish", () => {
  const levels = [1800000, 290000, 720000, 3500000].map(bitrate => ({ bitrate }));
  assert.equal(stream.quality(levels, "economy", 9000000), 1);
  assert.equal(stream.quality(levels, "balanced"), 2);
  assert.equal(stream.quality(levels, "high"), 3);
  assert.equal(stream.quality(levels, "high", 190000), 1);
  assert.equal(stream.quality([{}], "balanced"), 0);
});

test("Tez boshlash va qo‘lda tanlangan zaxira chegaralari", () => {
  for (const [mode, goal] of [["economy",60],["balanced",45],["high",30]]) {
    const options = stream.config(0, true, mode);
    assert.equal(options.maxBufferLength, goal);
    assert.ok(options.liveSyncDuration >= goal);
    for (const seconds of [30,45,60]) {
      const manual = stream.config(0, true, mode, seconds);
      assert.equal(manual.maxBufferLength, seconds);
      assert.ok(manual.maxMaxBufferLength >= seconds);
      assert.ok(manual.liveMaxLatencyDuration > manual.liveSyncDuration);
    }
  }
});

test("HLS pleyeri alohida ovoz yo‘llari va ularning ro‘yxatini qo‘llaydi", () => {
  const Hls = require("../vendor/hls.min.js");
  assert.equal(typeof Hls.DefaultConfig.audioTrackController, "function");
  assert.equal(typeof Hls.DefaultConfig.audioStreamController, "function");
});

test("Avto birinchi bo‘lakda boshlaydi, uzilish va qo‘lda tanlangan zaxirani farqlaydi", () => {
  assert.ok(stream.startup(0) > 0 && stream.startup(0) < 1);
  assert.equal(stream.startup(0, true), 2);
  for (const seconds of [30, 45, 60]) {
    assert.equal(stream.startup(seconds), seconds);
    assert.equal(stream.startup(seconds, true), seconds);
  }
  assert.equal(stream.config(0, true).manifestLoadPolicy.default.maxTimeToFirstByteMs, 5000);
});

test("Past tezlik va trafikni tejash alohida aniqlanadi", () => {
  assert.equal(stream.limited(undefined), false);
  assert.equal(stream.limited({ effectiveType: "4g", downlink: 3 }), false);
  assert.equal(stream.limited({ effectiveType: "3g" }), true);
  assert.equal(stream.limited({ effectiveType: "slow-2g" }), true);
  assert.equal(stream.limited({ effectiveType: "4g", downlink: .6 }), true);
  assert.equal(stream.limited({ saveData: true }), true);
  assert.equal(stream.initialGoal(0, false, true), 5);
  assert.equal(stream.initialGoal(0, false, false), .75);
  assert.equal(stream.initialGoal(0, true, true), 8);
  assert.equal(stream.initialGoal(45, false, true), 45);
});

test("Tarmoqni video davomiyligiga qarab baholaydi va sifat darrov sakramaydi", () => {
  const a = stream.linkState();
  a.observe(2, 1800, 100);
  assert.equal(a.weak, false);
  a.observe(2, 1700, 1900);
  assert.equal(a.weak, true);
  for (let i = 1; i <= 8; i++) a.observe(2, 800, 1900 + i * 1000);
  assert.equal(a.weak, true);
  a.observe(2, 900, 24000);
  assert.equal(a.weak, false);
  a.observe(2, 2700, 31000);
  assert.equal(a.weak, true);
  assert.equal(stream.linkState().weak, false);
});

test("Takroriy uzilishlarda kutish oshadi, barqarorlashganda qisqaradi", () => {
  const link = stream.linkState();
  assert.deepEqual(Array.from({ length: 6 }, () => link.refill(10)), [8,12,16,20,24,24]);
  for (let i = 0; i < 5; i++) link.observe(2, 450, 26000 + i * 80);
  assert.equal(link.refill(27000), 8);
});
