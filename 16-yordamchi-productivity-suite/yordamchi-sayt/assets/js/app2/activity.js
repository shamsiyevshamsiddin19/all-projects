/* Faollik: qaysi kunlar ishlagansiz — seriya va profil taqvimi.
   localStorage'da saqlanadi, remote-storage ko'prigi orqali serverga sinxronlanadi. */
(function () {
  'use strict';

  var KEY = 'activity_days_v1';
  var MAX_DAYS = 400; // taxminan bir yil — ro'yxat cheksiz o'smasin

  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_DAYS))); } catch (e) {}
  }

  /* Bugungi kunni faol deb belgilaydi (test yakunlansa, lug'at mashqi bo'lsa va h.k.) */
  function mark() {
    var t = todayKey();
    var list = read();
    if (list.indexOf(t) === -1) { list.push(t); list.sort(); write(list); }
  }

  /* Ketma-ket necha kun ishlangani. Bugun ishlanmagan bo'lsa ham, kecha ishlangan
     bo'lsa seriya uzilmagan hisoblanadi (kun tugamagan). */
  function streak() {
    var set = {};
    read().forEach(function (d) { set[d] = true; });
    var d = new Date();
    if (!set[todayKey(d)]) {
      d.setDate(d.getDate() - 1);
      if (!set[todayKey(d)]) return 0;
    }
    var n = 0;
    while (set[todayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  var boostCache = null; // {at: ms, map: {date: {total, completed, percent}}}
  var BOOST_TTL = 60000;

  function boostSeries() {
    if (boostCache && (Date.now() - boostCache.at) < BOOST_TTL) {
      return Promise.resolve(boostCache.map);
    }
    if (!window.App || !App.call) return Promise.resolve(null);
    return App.call('boost_stats', {}).then(function (j) {
      var map = {};
      (j && j.daily_series || []).forEach(function (d) {
        if (!d || !d.date) return;
        var total = +d.total_tasks || 0, completed = +d.completed_tasks || 0;
        map[d.date] = { total: total, completed: completed,
          percent: total ? Math.round(completed * 100 / total) : 0 };
      });
      boostCache = { at: Date.now(), map: map };
      return map;
    }).catch(function () {
      // Boostday ulanmagan/ruxsat yo'q — mavjud lokal ko'rsatkich bilan davom etamiz
      return null;
    });
  }

  window.Activity = {
    mark: mark, streak: streak,
    /* Kun bo'yicha Boostday vazifa foizi: {date: {total, completed, percent}}.
       Profildagi faollik heatmap kataklarining rangi shundan olinadi. */
    dailyStats: boostSeries
  };
})();
