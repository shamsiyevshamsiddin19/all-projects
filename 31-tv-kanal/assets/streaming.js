/* Tarmoq siyosati. HLS variantlarini server bergan bitreyt bo‘yicha solishtiramiz. */
(function (root) {
  "use strict";
  function lowest(levels) {
    const rate = level => level.averageBitrate || level.bitrate || Infinity;
    return levels.reduce((best, level, i) => rate(level) < rate(levels[best]) ? i : best, 0);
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

  function config() {
    return {
      autoStartLoad: false, enableWorker: false, startLevel: 0,
      // Uzilishdan keyin eski aloqa javob bermasa kichik manifestni qayta so‘raymiz.
      manifestLoadPolicy: { default: {
        maxTimeToFirstByteMs: 8500, maxLoadTimeMs: 13000,
        timeoutRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 1000 },
        errorRetry: { maxNumRetry: 1, retryDelayMs: 1000, maxRetryDelayMs: 2000 }
      } },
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
  const policy = { lowest, seconds, config, retryable };
  if (typeof module === "object") module.exports = policy;
  else root.TVStream = policy;
}(typeof window === "undefined" ? null : window));
