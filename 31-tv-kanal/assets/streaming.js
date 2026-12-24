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
  function recovery(primary, backups = [], preferred) {
    const urls = Array.from(new Set([primary, ...backups]));
    const disabled = new Set();
    let index = Math.max(0, urls.indexOf(preferred));
    let attempts = 0;
    const limit = Math.max(3, urls.length - 1);
    function current() {
      return { url: urls[index], index, attempts, limit, count: urls.length, multiple: urls.length - disabled.size > 1 };
    }
    function next(permanent) {
      if (permanent) disabled.add(index);
      if (disabled.size === urls.length || attempts >= limit) return null;
      const from = index;
      do { index = (index + 1) % urls.length; } while (disabled.has(index));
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
    if (code >= 500) return "Efir serverida xatolik";
    if (code === 408 || /timeout/i.test(details)) return "Manba vaqtida javob bermadi";
    if (/parsing|codec|media|bufferadd/i.test(details)) return "Efir formatini ochib bo‘lmadi";
    if (details === "ended") return "Jonli efir yakunlandi";
    return "Efir manbasiga ulanib bo‘lmadi";
  }

  function config(attempts = 0, multiple = false) {
    // Zaxira bo‘lsa tezroq o‘tamiz. Bitta manbada sekin DNS uchun ko‘proq vaqt beramiz.
    const wait = Math.min(32000, (multiple ? 12000 : 20000) + attempts * 6000);
    const playlist = (refresh = false) => ({ default: {
      maxTimeToFirstByteMs: wait, maxLoadTimeMs: wait + 7000,
      timeoutRetry: null,
      errorRetry: refresh ? { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 1000 } : null
    } });
    return {
      autoStartLoad: false, enableWorker: false, startLevel: 0,
      manifestLoadPolicy: playlist(),
      playlistLoadPolicy: playlist(true),
      // Efir chetidan biroz orqada yurish qisqa uzilishga zaxira beradi.
      lowLatencyMode: false, liveSyncDurationCount: 5, liveMaxLatencyDurationCount: 12,
      maxBufferLength: 24, maxMaxBufferLength: 36, maxBufferSize: 12 * 1024 * 1024,
      backBufferLength: 5, liveBackBufferLength: 5,
      // Avto rejimda yuqori sifatga o‘tish uchun kengroq tezlik zaxirasi kerak.
      abrEwmaDefaultEstimate: 350000, abrEwmaFastLive: 2, abrEwmaSlowLive: 12,
      abrBandWidthFactor: .8, abrBandWidthUpFactor: .58, abrMaxWithRealBitrate: true,
      maxStarvationDelay: 2, maxLoadingDelay: 3
    };
  }

  function retryable(code) {
    return !code || code === 408 || code === 429 || code >= 500;
  }
  const policy = { lowest, seconds, config, retryable, recovery, reason };
  if (typeof module === "object") module.exports = policy;
  else root.TVStream = policy;
}(typeof window === "undefined" ? null : window));
