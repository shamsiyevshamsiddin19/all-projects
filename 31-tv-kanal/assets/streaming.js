/* Tarmoq siyosati. HLS variantlarini server bergan bitreyt bo‘yicha solishtiramiz. */
(function (root) {
  "use strict";
  function lowest(levels, exclude = -1) {
    const rate = level => level.averageBitrate || level.bitrate || Infinity;
    return levels.reduce((best, level, i) =>
      i !== exclude && (best < 0 || rate(level) < rate(levels[best])) ? i : best, -1);
  }

  // Faqat ijro nuqtasidan uzluksiz davom etadigan qismini hisoblaymiz.
  function seconds(video) {
    const ranges = video.buffered;
    const at = video.currentTime;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= at + .15 && ranges.end(i) > at) {
        return Math.max(0, ranges.end(i) - Math.max(at, ranges.start(i)));
      }
    }
    return 0;
  }

  // Bir urinishda faqat bitta oqim yuklanadi. Doimiy xatoga uchragan
  // manzil shu kanal qayta tanlanguncha navbatga qaytmaydi.
  function recovery(primary, backups = [], preferred, unavailable = [], ranking = []) {
    const urls = Array.from(new Set([primary, ...backups]));
    const valid = i => Number.isInteger(i) && i >= 0 && i < urls.length;
    const order = Array.from(new Set([...ranking.filter(valid), ...urls.keys()]));
    const disabled = new Set(unavailable.filter(valid));
    if (disabled.size === urls.length) disabled.clear();
    const preferredIndex = urls.indexOf(preferred);
    let index = preferredIndex >= 0 && !disabled.has(preferredIndex) ? preferredIndex :
      order.find(i => !disabled.has(i));
    let attempts = 0;
    const limit = Math.max(3, urls.length - 1);
    function current() {
      return { url: urls[index], index, attempts, limit, count: urls.length, multiple: urls.length - disabled.size > 1 };
    }
    function next(permanent) {
      if (permanent) disabled.add(index);
      if (disabled.size === urls.length || attempts >= limit) return null;
      const from = index;
      const start = order.indexOf(index);
      for (let offset = 1; offset <= order.length; offset++) {
        index = order[(start + offset) % order.length];
        if (!disabled.has(index)) break;
      }
      const delay = from === index ? [1500, 3500, 8000][Math.min(attempts, 2)] : 250;
      attempts++;
      return { ...current(), delay };
    }
    return { current, next, stable() { attempts = 0; } };
  }

  function reason(code, details = "") {
    if (code === 401 || code === 403) return "Manba kirishga ruxsat bermadi";
    if (code === 451 || details === "blocked") return "Hududingizda efir cheklangan";
    if (code === 404 || code === 410) return "Efir manzili topilmadi";
    if (code === 429) return "Manba so‘rovlarni chekladi";
    if (code === 526) return "Manbaning xavfsizlik sertifikati yaroqsiz";
    if (code === 504) return "Manba vaqtida javob bermadi";
    if (code >= 500) return "Efir serverida xatolik";
    if (code === 408 || /timeout/i.test(details)) return "Manba vaqtida javob bermadi";
    if (/parsing|codec|media|bufferadd/i.test(details)) return "Efir formatini ochib bo‘lmadi";
    if (details === "ended") return "Jonli efir yakunlandi";
    return "Efir manbasiga ulanib bo‘lmadi";
  }

  const profiles = {
    economy: { label: "Tejamkor", buffer: 60, estimate: 350000, factor: .78 },
    balanced: { label: "Muvozanatli", buffer: 45, estimate: 950000, factor: .83 },
    high: { label: "Maksimal sifat", buffer: 30, estimate: 4500000, factor: .94 }
  };

  // Avto rejimda zaxira ijro bilan birga o‘sadi. Uzilishdan keyin biroz ko‘proq kutamiz.
  function startup(reserve, retry = false) {
    return reserve || (retry ? 2 : .75);
  }

  function quality(levels, profile, bandwidth) {
    const floor = lowest(levels);
    if (profile === "economy") return floor;
    const settings = profiles[profile];
    const budget = (bandwidth || settings.estimate) * settings.factor;
    const rate = level => level.averageBitrate || level.bitrate || Infinity;
    return levels.reduce((best, level, i) => rate(level) <= budget &&
      rate(level) > rate(levels[best]) ? i : best, floor);
  }

  function limited(network) {
    return !!network && (network.saveData || /^(slow-2g|2g|3g)$/.test(network.effectiveType)
      || (network.downlink > 0 && network.downlink <= 1.5));
  }

  // Har kanal o‘z tezligini o‘lchaydi. 2 ta sust bo‘lak tejamkor sifatga
  // tushiradi. Qayta ko‘tarilish uchun ketma-ket 5 ta tez bo‘lak kerak.
  function linkState() {
    let slow = 0, fast = 0, stalls = 0, limitedUntil = 0;
    let constrained = false;
    function pressure(now) {
      fast = 0;
      constrained = true;
      limitedUntil = now + 20000;
    }
    function observe(duration, ms, now) {
      if (!(duration > 0 && ms > 0 && Number.isFinite(ms))) return;
      const ratio = ms / (duration * 1000);
      slow = ratio > .78 ? slow + 1 : 0;
      fast = ratio < .55 ? fast + 1 : 0;
      if (slow >= 2 || ratio > 1.25) pressure(now);
      if (fast >= 5 && now >= limitedUntil) {
        stalls = 0;
        constrained = false;
      }
    }
    function refill(now) {
      pressure(now);
      slow = 0;
      return Math.min(24, 8 + 4 * stalls++);
    }
    return { observe, refill, get weak() { return constrained; } };
  }

  function initialGoal(reserve, retry, weak) {
    if (reserve || !weak) return startup(reserve, retry);
    return retry ? 8 : 5;
  }

  function config(attempts = 0, multiple = false, profile = "economy", reserve = 0) {
    const settings = profiles[profile];
    const goal = reserve || settings.buffer;
    // Zaxira bo‘lsa tezroq o‘tamiz. Bitta manbada sekin DNS uchun ko‘proq vaqt beramiz.
    const wait = Math.min(32000, (multiple ? 5000 : 20000) + attempts * 6000);
    // Ijro boshlanganidan keyingi yangilanishlarda sekin tarmoqqa vaqt beramiz.
    const playlist = (refresh = false, timeout = refresh ? Math.max(12000, wait) : wait) => ({ default: {
      maxTimeToFirstByteMs: timeout, maxLoadTimeMs: timeout + 7000,
      timeoutRetry: null,
      errorRetry: refresh ? { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 1000 } : null
    } });
    return {
      autoStartLoad: false, enableWorker: false, startLevel: 0,
      manifestLoadPolicy: playlist(),
      playlistLoadPolicy: playlist(true),
      // Efir chetidan biroz orqada yurish qisqa uzilishga zaxira beradi.
      lowLatencyMode: false, liveSyncDuration: goal + 3, liveMaxLatencyDuration: goal + 90,
      maxLiveSyncPlaybackRate: 1, liveMaxUnchangedPlaylistRefresh: 8,
      maxBufferLength: goal, maxMaxBufferLength: goal + 8, maxBufferSize: 32 * 1024 * 1024,
      backBufferLength: 5, liveBackBufferLength: 5,
      // Avto rejimda yuqori sifatga o‘tish uchun kengroq tezlik zaxirasi kerak.
      abrEwmaDefaultEstimate: settings.estimate, abrEwmaFastLive: 2, abrEwmaSlowLive: 12,
      abrBandWidthFactor: settings.factor, abrBandWidthUpFactor: settings.factor - .17, abrMaxWithRealBitrate: true,
      maxStarvationDelay: 2, maxLoadingDelay: 3
    };
  }

  function retryable(code) {
    return !code || code === 408 || code === 429 || (code >= 500 && code !== 526);
  }
  const policy = { profiles, startup, limited, linkState, initialGoal, quality, lowest, seconds, config, retryable, recovery, reason };
  if (typeof module === "object") module.exports = policy;
  else root.TVStream = policy;
}(typeof window === "undefined" ? null : window));
