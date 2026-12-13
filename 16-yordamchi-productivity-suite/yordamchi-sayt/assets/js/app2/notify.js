/* Bildirishnomalar markazi.

   Nima uchun kerak: foydalanuvchi kelajakdagi ishni OLDINDAN rejalashtirib
   qo'yishi kerak — masalan "keyingi hafta futbolda bu mashqni almashtirish".
   O'sha kun kelganda eslatma qo'ng'iroqda paydo bo'ladi.

   Saqlash: `notify_v1` localStorage. Remote-storage ko'prigi uni avtomatik
   serverga sinxronlaydi, shuning uchun yangi jadval/endpoint kerak emas
   (loyihadagi mavjud naqsh).

   Yozuv tuzilishi:
     { id, text, note, date:'YYYY-MM-DD', sec, read:0|1, created }
   `date` — eslatma FAOLLASHADIGAN kun. Kelmagan eslatmalar "Rejalashtirilgan"
   bo'limida turadi va o'qilmagan deb sanalmaydi. */
(function () {
  'use strict';

  var KEY = 'notify_v1';
  var FEED_KEY = 'yordamchi_notif_feed_v1';
  var DEL_KEY = 'yordamchi_notif_deleted_v1';
  // Eski qurilmadan sinxronlangan tanishtiruv xabarlari ham ko‘rsatilmaydi.
  var RETIRED_IDS = new Set(['n_welcome_1', 'n_welcome_2', 'n_welcome_3']);

  /* Sarlavhadagi emoji olib tashlanadi: ikonka sifatida bo'lim SVG belgisi ishlatiladi */
  function plain(t) {
    var r = String(t == null ? '' : t).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim();
    return r || String(t || '').trim();
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function loadFeed() {
    try {
      var list = JSON.parse(localStorage.getItem(FEED_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  /* O'chirilgan xabarlar uid'i: aks holda "bugun vaqti kelganlar" qayta lentaga tushib qoladi */
  function loadDeleted() {
    try { var m = JSON.parse(localStorage.getItem(DEL_KEY) || '{}'); return m && typeof m === 'object' ? m : {}; }
    catch (e) { return {}; }
  }
  function markDeleted(uids) {
    var m = loadDeleted();
    uids.forEach(function (u) { if (u) m[u] = Date.now(); });
    var keys = Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 400);
    var out = {}; keys.forEach(function (k) { out[k] = m[k]; });
    try { localStorage.setItem(DEL_KEY, JSON.stringify(out)); } catch (e) {}
  }

  function saveFeed(list) {
    try { localStorage.setItem(FEED_KEY, JSON.stringify(list.slice(0, 120))); } catch (e) {}
  }

  function fmtHHMM(ms) {
    var d = new Date(ms || Date.now());
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  function recordFeedItem(opts) {
    if (!opts || !opts.title) return false;
    var list = loadFeed();
    var uid = String(opts.uid || opts.tag || '');
    if (uid && list.some(function (x) { return x && x.uid === uid; })) return false;
    var ts = Number(opts.ts || Date.now());
    var dt = new Date(ts);
    list.unshift({
      id: 'f_' + ts + '_' + Math.floor(Math.random() * 1000),
      uid: uid,
      title: plain(opts.title),
      body: String(opts.body || '').trim(),
      route: String(opts.route || 'kun'),
      sec: String(opts.sec || ''),
      date: dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2),
      time: fmtHHMM(ts),
      read: 0,
      ts: ts
    });
    list.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    saveFeed(list);
    refreshBells();
    if (document.getElementById('nt-body')) repaint();
    return true;
  }

  function refreshBells() {
    document.querySelectorAll('#nt-bell-host, .home-gallery-notices').forEach(function (host) {
      host.innerHTML = bellHtml();
      if (window.App && App.icons) App.icons(host);
    });
  }

  /* Bugungi vaqti kelib bo'lgan avtomatik bildirishnomalarni ham lentaga
     kiritib qo'yamiz (masalan APK/DEB fonda chiqargan bo'lsa, ilova ichidagi
     Bildirishnomalar markazida ham ko'rinib tursin). */
  function syncElapsedTodayToFeed() {
    if (typeof loadPrefs !== 'function' || typeof collectDayTriggers !== 'function') return;
    var prefs = loadPrefs();
    if (!prefs.enabled) return;
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var baseMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    var trigs = collectDayTriggers(now, true, prefs);
    if (!trigs.length) return;
    var list = loadFeed();
    var seen = loadDeleted();
    list.forEach(function (x) { if (x && x.uid) seen[x.uid] = 1; });
    var changed = false;
    trigs.forEach(function (tr) {
      if (tr.fireMin > nowMin || tr.fireMin < 0) return;
      if (seen[tr.uid]) return;
      seen[tr.uid] = 1;
      var ts = baseMs + tr.fireMin * 60000;
      list.push({
        id: 'f_' + ts + '_' + Math.floor(Math.random() * 1000),
        uid: tr.uid,
        title: tr.title,
        body: tr.body,
        route: tr.route || 'kun',
        sec: tr.sec || '',
        date: todayStr(),
        time: fmtHHMM(ts),
        read: 0,
        ts: ts
      });
      changed = true;
    });
    if (changed) {
      list.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      saveFeed(list);
    }
  }

  function load() {
    try {
      var list = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(list) ? list.filter(function (item) {
        return item && !RETIRED_IDS.has(item.id);
      }) : [];
    } catch (e) { return []; }
  }

  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-300))); } catch (e) {}
    if (typeof syncAllReminders === 'function') syncAllReminders();
  }

  /* Sanasi kelgan (yoki o'tgan) eslatmalar — ular "kelgan xabar" hisoblanadi */
  function due(list) {
    var t = todayStr();
    return (list || load()).filter(function (n) { return !n.date || n.date <= t; });
  }
  function upcoming(list) {
    var t = todayStr();
    return (list || load()).filter(function (n) { return n.date && n.date > t; });
  }
  function unreadCount() {
    var noteUnread = due().filter(function (n) { return !n.read; }).length;
    var feedUnread = loadFeed().filter(function (f) { return f && !f.read; }).length;
    return noteUnread + feedUnread;
  }

  /* Bo'limlar — eslatmani qaysi sohaga tegishli qilish (ixtiyoriy) */
  var SECS = [
    { k: '', n: 'Umumiy', ic: 'bell', c: '#6b7280' },
    { k: 'home', n: 'Umumiy', ic: 'bell', c: '#6b7280' },
    { k: 'kun', n: 'Kun hisobi', ic: 'calendar', c: '#3b82f6' },
    { k: 'habits', n: 'Odatlar', ic: 'check', c: '#10b981' },
    { k: 'boost', n: 'Boostday', ic: 'message', c: '#8b5cf6' },
    { k: 'finance', n: 'Hisob-kitob', ic: 'wallet', c: '#f59e0b' },
    { k: 'sport', n: 'Sport', ic: 'trophy', c: '#ef4444' },
    { k: 'languages', n: 'Til', ic: 'globe', c: '#06b6d4' },
    { k: 'fanlar', n: 'Testlar', ic: 'book', c: '#ec4899' },
    { k: 'goals', n: 'Maqsadlar', ic: 'check', c: '#14b8a6' },
    { k: 'deadlines', n: 'Muddat', ic: 'clock', c: '#f97316' },
    { k: 'tools_lms', n: 'TUIT-LMS', ic: 'book', c: '#3b82f6' }
  ];
  function secInfo(k) {
    return SECS.find(function (s) { return s.k === (k || ''); }) || SECS[0];
  }

  /* ---------- Bosh sahifadagi qo'ng'iroq ---------- */
  function bellHtml() {
    var n = unreadCount();
    return '<button class="nt-bell" data-act="ntOpen" aria-label="Bildirishnomalar">' +
      '<span data-icon="bell" data-icon-size="20"></span>' +
      (n ? '<span class="nt-badge">' + (n > 9 ? '9+' : n) + '</span>' : '') +
      '</button>';
  }

  function dayLabel(dateStr) {
    var t = todayStr();
    if (dateStr === t) return 'Bugun';
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (dateStr === dateStrOf(y)) return 'Kecha';
    return App.uzDate(dateStr);
  }

  function feedRowHtml(f) {
    var si = secInfo(f.sec || f.route || '');
    var body = String(f.body || '').split('\n')[0];
    return '<div class="nt-item' + (f.read ? ' read' : '') + '">' +
      '<span class="nt-av" style="background:' + si.c + '" data-act="ntFeedToggle" data-arg=\'' + App.arg({ id: f.id }) + '\'>' +
        '<span data-icon="' + si.ic + '" data-icon-size="18"></span></span>' +
      '<div class="nt-main" data-act="ntFeedOpen" data-arg=\'' + App.arg({ id: f.id, route: f.route || 'kun' }) + '\'>' +
        '<div class="nt-top"><b>' + App.esc(plain(f.title)) + '</b><time>' + App.esc(f.time || '') + '</time></div>' +
        '<div class="nt-sub"><span class="nt-sec" style="color:' + si.c + '">' + App.esc(si.n) + '</span>' +
          (body ? ' · ' + App.esc(body) : '') + '</div>' +
      '</div>' +
      (f.read ? '' : '<span class="nt-dot"></span>') +
      '<button class="nt-del" aria-label="O\'chirish" data-act="ntFeedDelete" data-arg=\'' + App.arg({ id: f.id }) + '\'>' +
        '<span data-icon="trash" data-icon-size="14"></span></button></div>';
  }

  function sheetHtml() {
    syncElapsedTodayToFeed();
    var feed = loadFeed();
    var d = due(load()).sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : 1; });

    /* Eslatmalar (sanasi kelgan) ham xuddi shu lentaga qo'shiladi */
    var all = feed.slice();
    d.forEach(function (n) {
      var ts = n.date ? new Date(n.date + 'T09:00:00').getTime() : Date.now();
      all.push({ id: n.id, _note: 1, title: n.text, body: n.note || '', route: n.sec || 'home', sec: n.sec || '',
        date: n.date || todayStr(), time: '', read: n.read ? 1 : 0, ts: ts });
    });
    all.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });

    if (!all.length) {
      return App.empty({
        icon: 'bell',
        title: 'Hozircha bildirishnoma yo\'q',
        text: 'Odat, dars, vazifa, deadline va boshqa bo\'limlar eslatmasi shu yerga tushadi.'
      });
    }

    var unread = all.filter(function (f) { return !f.read; }).length;
    var html = '<div class="nt-tools">' +
      '<span>' + (unread ? unread + ' ta yangi' : 'Hammasi o\'qilgan') + '</span>' +
      '<span class="nt-tools-btns">' +
        (unread ? '<button type="button" data-act="ntReadAll">O\'qilgan qilish</button>' : '') +
        '<button type="button" data-act="ntClearFeed">Tozalash</button>' +
      '</span></div>';

    var lastDay = '';
    all.forEach(function (f) {
      if (f.date !== lastDay) {
        lastDay = f.date;
        html += '<div class="nt-day">' + App.esc(dayLabel(f.date)) + '</div>';
      }
      html += f._note ? noteItemHtml(f) : feedRowHtml(f);
    });
    return html;
  }

  function noteItemHtml(f) {
    var si = secInfo(f.sec || '');
    return '<div class="nt-item' + (f.read ? ' read' : '') + '">' +
      '<span class="nt-av" style="background:' + si.c + '" data-act="ntToggleRead" data-arg=\'' + App.arg({ id: f.id }) + '\'>' +
        '<span data-icon="' + si.ic + '" data-icon-size="18"></span></span>' +
      '<div class="nt-main" data-act="ntGoSec" data-arg=\'' + App.arg({ id: f.id, sec: f.sec || 'home' }) + '\'>' +
        '<div class="nt-top"><b>' + App.esc(plain(f.title)) + '</b></div>' +
        '<div class="nt-sub"><span class="nt-sec" style="color:' + si.c + '">Eslatma</span>' + (f.body ? ' · ' + App.esc(f.body) : '') + '</div>' +
      '</div>' +
      (f.read ? '' : '<span class="nt-dot"></span>') +
      '<button class="nt-del" aria-label="O\'chirish" data-act="ntDelete" data-arg=\'' + App.arg({ id: f.id }) + '\'>' +
        '<span data-icon="trash" data-icon-size="14"></span></button></div>';
  }

  function repaint() {
    var body = App.el('nt-body');
    if (body) { body.innerHTML = sheetHtml(); App.icons(body); }
    // Bosh sahifadagi qo'ng'iroq belgisini ham yangilaymiz
    var host = App.el('nt-bell-host');
    if (host) { host.innerHTML = bellHtml(); App.icons(host); }
  }

  App.actions.ntOpen = function () {
    var sh = App.sheet('<div id="nt-body">' + sheetHtml() + '</div>', { title: 'Bildirishnomalar' });
    App.icons(sh);
  };

  App.actions.ntGoRoute = function (a) {
    App.closeSheet();
    if (a && a.route) App.go(a.route);
  };

  App.actions.ntFeedOpen = function (a) {
    if (!a) return;
    var feed = loadFeed();
    var it = feed.find(function (x) { return String(x.id) === String(a.id); });
    if (it) { it.read = 1; saveFeed(feed); }
    var host = App.el('nt-bell-host');
    if (host) { host.innerHTML = bellHtml(); App.icons(host); }
    App.closeSheet();
    if (a.route) App.go(a.route);
  };

  App.actions.ntFeedToggle = function (a) {
    var feed = loadFeed();
    var it = feed.find(function (x) { return String(x.id) === String(a.id); });
    if (it) { it.read = it.read ? 0 : 1; saveFeed(feed); repaint(); }
  };

  App.actions.ntFeedDelete = function (a) {
    var feed = loadFeed();
    var gone = feed.filter(function (x) { return String(x.id) === String(a.id); });
    markDeleted(gone.map(function (x) { return x.uid; }));
    saveFeed(feed.filter(function (x) { return String(x.id) !== String(a.id); }));
    repaint();
  };

  App.actions.ntClearFeed = function () {
    markDeleted(loadFeed().map(function (x) { return x.uid; }));
    saveFeed([]);
    var t = todayStr();
    var left = load().filter(function (n) { return n.date && n.date > t; });
    if (left.length !== load().length) save(left);
    repaint();
  };

  App.actions.ntGoSec = function (a) {
    if (!a) return;
    var list = load();
    var it = list.find(function (x) { return String(x.id) === String(a.id); });
    if (it) { it.read = 1; save(list); }
    App.closeSheet();
    if (a.sec) App.go(a.sec);
  };

  App.actions.ntToggleRead = function (a) {
    var list = load();
    var it = list.find(function (x) { return String(x.id) === String(a.id); });
    if (it) { it.read = it.read ? 0 : 1; save(list); repaint(); }
  };
  App.actions.ntReadAll = function () {
    var t = todayStr();
    var list = load();
    list.forEach(function (n) { if (!n.date || n.date <= t) n.read = 1; });
    save(list);
    var feed = loadFeed();
    feed.forEach(function (f) { f.read = 1; });
    saveFeed(feed);
    repaint();
  };
  App.actions.ntDelete = function (a) {
    save(load().filter(function (x) { return String(x.id) !== String(a.id); }));
    repaint();
  };

  /* ---------- Yangi eslatma ---------- */
  App.actions.ntAdd = function () {
    var t = todayStr();
    var html =
      '<label class="field"><span>Nima eslatilsin?</span>' +
      '<input class="input" id="nt-text" placeholder="Masalan: futbolda dribbling mashqini almashtirish"></label>' +
      '<label class="field"><span>Qachon</span>' +
      '<input class="input" type="date" id="nt-date" value="' + t + '"></label>' +
      '<div class="list-label">Tez tanlash</div>' +
      '<div class="flex" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">' +
      [['Bugun', 0], ['Ertaga', 1], ['3 kun', 3], ['1 hafta', 7], ['2 hafta', 14], ['1 oy', 30]]
        .map(function (p) {
          return '<button class="chip-btn nt-quick" data-d="' + p[1] + '">' + p[0] + '</button>';
        }).join('') + '</div>' +
      '<label class="field"><span>Bo\'lim</span><select class="input" id="nt-sec">' +
      SECS.map(function (s) { return '<option value="' + s.k + '">' + s.n + '</option>'; }).join('') +
      '</select></label>' +
      '<label class="field"><span>Qo\'shimcha izoh (ixtiyoriy)</span>' +
      '<input class="input" id="nt-note" placeholder="Qisqa izoh"></label>' +
      '<div class="btn-row"><button class="btn sec" data-act="closeSheet">Bekor</button>' +
      '<button class="btn" id="nt-save">Saqlash</button></div>';

    var sh = App.sheet(html, { title: 'Yangi eslatma' });
    App.icons(sh);

    // Tez tanlash tugmalari sanani to'ldiradi
    sh.querySelectorAll('.nt-quick').forEach(function (b) {
      b.onclick = function () {
        var d = new Date();
        d.setDate(d.getDate() + (+b.getAttribute('data-d') || 0));
        sh.querySelector('#nt-date').value =
          d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        sh.querySelectorAll('.nt-quick').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
      };
    });

    sh.querySelector('#nt-save').onclick = function () {
      var text = (sh.querySelector('#nt-text').value || '').trim();
      if (!text) { App.toast('Matnni kiriting'); return; }
      var list = load();
      list.push({
        id: 'n' + Date.now() + Math.floor(Math.random() * 1000),
        text: text,
        note: (sh.querySelector('#nt-note').value || '').trim(),
        date: sh.querySelector('#nt-date').value || todayStr(),
        sec: sh.querySelector('#nt-sec').value || '',
        read: 0,
        created: todayStr()
      });
      save(list);
      App.closeSheet();
      App.toast('✅ Eslatma qo\'shildi');
      // Bosh sahifadagi belgi darhol yangilansin
      var host = App.el('nt-bell-host');
      if (host) { host.innerHTML = bellHtml(); App.icons(host); }
    };
  };

  /* =====================================================================
     YAGONA BILDIRISHNOMALAR TIZIMI (APK / DEB / Web) — BARCHA BO'LIMLAR
     Brauzerga bog'liq bo'lmagan holda Kun hisobi, Kunlik odatlar, Boostday
     rejalari/eslatmalari, Eslatmalar markazi va Fokus taymerni boshqaradi.
     ===================================================================== */
  var PREF_KEY = 'yordamchi_notify_prefs_v1';
  var SENT_KEY = 'yordamchi_notified_v1';
  var VALID_OFFSETS = [60, 30, 15, 5, 0];

  function defaultPrefs() {
    return {
      enabled: true,
      kunAuto: true,
      habitsAuto: true,
      boostAuto: true,
      notesAuto: true,
      timerAuto: true,
      sound: true,
      vibrate: true,
      dlAuto: true,
      sportAuto: true,
      langAuto: true,
      goalsAuto: true,
      finAuto: true,
      times: { sport: '18:00', lang: '20:00', goals: '09:30', fin: '21:00' },
      offsets: [15, 0]
    };
  }

  function loadPrefs() {
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaultPrefs();
      var offs = Array.isArray(raw.offsets)
        ? raw.offsets.map(Number).filter(function (x) { return VALID_OFFSETS.indexOf(x) >= 0; })
        : [15, 0];
      if (!offs.length) offs = [0];
      return {
        enabled: raw.enabled !== false,
        kunAuto: raw.kunAuto !== false,
        habitsAuto: raw.habitsAuto !== false,
        boostAuto: raw.boostAuto !== false,
        notesAuto: raw.notesAuto !== false,
        timerAuto: raw.timerAuto !== false,
        sound: raw.sound !== false,
        vibrate: raw.vibrate !== false,
        dlAuto: raw.dlAuto !== false,
        sportAuto: raw.sportAuto !== false,
        langAuto: raw.langAuto !== false,
        goalsAuto: raw.goalsAuto !== false,
        finAuto: raw.finAuto !== false,
        times: Object.assign(defaultPrefs().times, raw.times || {}),
        offsets: offs
      };
    } catch (e) {
      return defaultPrefs();
    }
  }

  function savePrefs(p) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {}
    syncAllReminders();
    if (window.PushUI && typeof PushUI.repaint === 'function') PushUI.repaint();
  }

  function loadSentMap() {
    var today = todayStr();
    try {
      var m = JSON.parse(localStorage.getItem(SENT_KEY) || '{}');
      if (!m || typeof m !== 'object' || m._d !== today) return { _d: today };
      return m;
    } catch (e) {
      return { _d: today };
    }
  }

  function saveSentMap(m) {
    try { localStorage.setItem(SENT_KEY, JSON.stringify(m)); } catch (e) {}
  }

  function dateStrOf(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function weekModeMatchesDate(mode, dateObj) {
    var m = String(mode || 'everyday').toLowerCase();
    var dow = dateObj.getDay(); // 0=Yak, 1=Dush .. 6=Shan
    if (m === 'odd') return dow === 1 || dow === 3 || dow === 5;
    if (m === 'even') return dow === 2 || dow === 4 || dow === 6;
    if (m === 'weekday') return dow >= 1 && dow <= 5;
    if (m === 'weekend') return dow === 0 || dow === 6;
    return true;
  }

  function platformLabel() {
    if (window.YordamchiShell && YordamchiShell.isNative) {
      var pl = String(YordamchiShell.platform || '').toLowerCase();
      if (pl === 'android') return 'Android ilova (APK)';
      if (pl === 'linux') return 'Linux dastur (DEB)';
      if (pl === 'windows') return 'Windows dastur';
      if (pl === 'macos') return 'macOS dastur';
      return 'Native ilova';
    }
    return 'Veb ilova';
  }

  function parseMin(t) {
    var m = /^\s*(\d{1,2}):(\d{2})/.exec(String(t || ''));
    if (!m) return null;
    var hh = +m[1], mm = +m[2];
    if (hh > 23 || mm > 59) return null;
    return hh * 60 + mm;
  }

  function formatOffsetWhen(offsetMin, span) {
    if (offsetMin === 0) return span ? (span + ' · Boshlandi') : 'Vaqti bo\'ldi!';
    if (offsetMin >= 60) {
      var h = Math.floor(offsetMin / 60), r = offsetMin % 60;
      var q = h + ' soat' + (r ? (' ' + r + ' daq') : '') + ' qoldi';
      return span ? (q + ' · ' + span) : q;
    }
    return offsetMin + ' daqiqa qoldi' + (span ? (' · ' + span) : '');
  }

  /* Berilgan kun (`dateObj`, `isToday`) uchun BARCHA bo'limlardan aniq
     tetiklanish nuqtalarini (`{ uid, fireMin, title, body, route }`) yig'adi. */
  function collectDayTriggers(dateObj, isToday, prefs) {
    var dow = dateObj.getDay();
    var dstr = dateStrOf(dateObj);
    var triggers = [];
    var seenKeys = {};

    function addTrig(uid, fireMin, title, body, route, sec) {
      if (fireMin <= -24 * 60 || fireMin >= 24 * 60) return;
      var fullUid = dstr + '|' + uid;
      if (seenKeys[fullUid]) return;
      seenKeys[fullUid] = 1;
      triggers.push({
        uid: fullUid,
        fireMin: fireMin,
        title: plain(title).replace(/^\d{1,2}:\d{2}(?:\s*[-–—]\s*\d{1,2}:\d{2})?\s*[—–-]\s*/, ''),
        body: body,
        route: route || 'kun',
        sec: sec || route || 'kun'
      });
    }

    var effOffsets = prefs.offsets.slice();
    if (effOffsets.indexOf(0) < 0) effOffsets.push(0);

    /* 1) KUN HISOBI (haftalik dars/jadval + aniq sanalar) */
    if (prefs.kunAuto) {
      var refWeek = new Date(2026, 2, 17, 0, 0, 0, 0);
      var curDay0 = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), 0, 0, 0, 0);
      var diffW = Math.floor((curDay0.getTime() - refWeek.getTime()) / (7 * 86400000));
      var leftWeek = ((diffW % 2) + 2) % 2 === 0;
      try {
        var sched = JSON.parse(localStorage.getItem('kun_schedule_v1') || 'null');
        var slist = (sched && Array.isArray(sched[dow])) ? sched[dow] : [];
        slist.forEach(function (it, idx) {
          var nm = it && String(it.subject || it.title || '').trim();
          if (!it || !it.start || !nm) return;
          if (it.weekType === 'left' && !leftWeek) return;
          if (it.weekType === 'right' && leftWeek) return;
          var sm = parseMin(it.start);
          if (sm === null) return;
          var span = it.end ? (it.start + ' – ' + it.end) : it.start;
          var extra = it.room ? (' · ' + String(it.room).trim()) : '';
          effOffsets.forEach(function (off) {
            addTrig(
              'kun_s_' + (it.id || idx) + '_' + it.start + '@' + off,
              sm - off,
              off === 0 ? ('⏰ ' + it.start + ' — ' + nm) : ('🔔 ' + nm),
              formatOffsetWhen(off, span) + extra,
              'kun'
            );
          });
        });
      } catch (e) {}

      try {
        var evs = JSON.parse(localStorage.getItem('kun_events_v1') || 'null');
        var elist = (evs && Array.isArray(evs[dstr])) ? evs[dstr] : [];
        elist.forEach(function (it, idx) {
          var nm = it && String(it.subject || it.title || '').trim();
          if (!it || !it.start || !nm) return;
          if (isToday && it.done) return;
          var sm = parseMin(it.start);
          if (sm === null) return;
          var span = it.end ? (it.start + ' – ' + it.end) : it.start;
          var extra = it.room ? (' · ' + String(it.room).trim()) : '';
          effOffsets.forEach(function (off) {
            addTrig(
              'kun_e_' + (it.id || idx) + '_' + it.start + '@' + off,
              sm - off,
              off === 0 ? ('⏰ ' + it.start + ' — ' + nm) : ('🔔 ' + nm),
              formatOffsetWhen(off, span) + extra,
              'kun'
            );
          });
        });
      } catch (e) {}
    }

    /* 2) KUNLIK ODATLAR (`habits_cache_v1`) */
    if (prefs.habitsAuto) {
      try {
        var habits = JSON.parse(localStorage.getItem('habits_cache_v1') || '[]');
        if (Array.isArray(habits)) {
          habits.forEach(function (h) {
            if (!h || h.active === false || h.is_active === 0) return;
            if (isToday && h.done) return;
            if (!weekModeMatchesDate(h.week_mode, dateObj)) return;
            var tStr = String(h.time || h.at_time || '').trim();
            var sm = parseMin(tStr);
            if (sm === null) return;
            var hOffs = [0];
            String(h.remind === undefined ? '30,15' : h.remind).split(',').forEach(function (part) {
              var n = parseInt(part.trim(), 10);
              if (!isNaN(n) && n > 0 && hOffs.indexOf(n) < 0) hOffs.push(n);
            });
            hOffs.forEach(function (off) {
              var body = formatOffsetWhen(off, tStr) + (h.note ? ('\n' + h.note) : '');
              addTrig(
                'hb_' + h.id + '@' + off,
                sm - off,
                (off === 0 ? '⏰ ' : '🔔 ') + String(h.name || 'Odat').trim(),
                body,
                'habits'
              );
            });
          });
        }
      } catch (e) {}
    }

    /* 3) BOOSTDAY REJALARI, TO-DO BO'LIMLARI VA ESLATMALAR (`boost_plans_cache_v1`) */
    if (prefs.boostAuto) {
      try {
        var bdata = JSON.parse(localStorage.getItem('boost_plans_cache_v1') || 'null');
        if (bdata && typeof bdata === 'object') {
          /* Kun hisobi (BoostDay.dayItems) bilan AYNAN bir xil manba va qoidalar:
             daily_routines + todos + plans (challenge'dan tashqari). Ilgari `plans`
             o'tkazib yuborilgan va hafta rejimi boshqacha edi — Kun hisobida ko'ringan
             bo'lim uchun xabar kelmasdi. */
          var dow = dateObj.getDay();
          var bWeekOk = function (mode) {
            mode = String(mode || 'everyday').toLowerCase();
            if (mode !== 'odd' && mode !== 'even') return true;
            var n = dow === 0 ? 7 : dow;
            if (n === 7) return false;
            return mode === 'odd' ? (n % 2) === 1 : (n % 2) === 0;
          };
          var todoPlans = [];
          (bdata.daily_routines || []).forEach(function (p) {
            if (p && p.status !== 'deleted' && bWeekOk(p.week_mode)) todoPlans.push(p);
          });
          (bdata.todos || []).forEach(function (p) {
            if (p && p.status !== 'deleted' && String(p.date || '').slice(0, 10) === dstr) todoPlans.push(p);
          });
          (bdata.plans || []).forEach(function (p) {
            if (!p || p.status === 'deleted' || p.plan_type === 'challenge') return;
            if (bWeekOk(p.week_mode)) todoPlans.push(p);
          });
          todoPlans.forEach(function (p) {
            var rawGroups = Array.isArray(p.task_groups) && p.task_groups.length
              ? p.task_groups
              : [{ name: '', time: '', tasks: Array.isArray(p.tasks) ? p.tasks : [] }];
            var timed = [], untimedTasks = [];
            rawGroups.forEach(function (g, gi) {
              var tasks = (g.tasks || []).filter(function (t) { return t && String(t.text || '').trim(); });
              if (!tasks.length) return;
              var left = isToday ? tasks.filter(function (t) { return Number(t.status || 0) !== 1; }) : tasks;
              if (!left.length) return;
              var raw = String(g.time || '').trim();
              if (parseMin(raw) !== null) timed.push({ gi: gi, name: String(g.name || '').trim(), raw: raw, tasks: left });
              else untimedTasks = untimedTasks.concat(left);
            });
            var planTitle = String(p.preview || p.channel_name || 'Reja').trim();
            if (untimedTasks.length && parseMin(String(p.time || '').trim()) !== null) {
              timed.push({ gi: 'p', name: planTitle, raw: String(p.time).trim(), tasks: untimedTasks });
            }
            timed.forEach(function (g) {
              var sm = parseMin(g.raw);
              var gname = g.name || planTitle || 'Vazifa';
              var startLabel = g.raw.split(/[-–—]/)[0].trim();
              var previewLines = g.tasks.slice(0, 4).map(function (t) { return '• ' + String(t.text || '').trim(); }).join('\n');
              if (g.tasks.length > 4) previewLines += '\n+ yana ' + (g.tasks.length - 4) + ' ta';
              effOffsets.forEach(function (off) {
                addTrig(
                  'bp_' + p.id + '_' + g.gi + '@' + off,
                  sm - off,
                  off === 0 ? (startLabel + ' — ' + gname) : gname,
                  off === 0 ? (previewLines || formatOffsetWhen(0, g.raw)) : (formatOffsetWhen(off, g.raw) + '\n' + previewLines),
                  'kun'
                );
              });
              /* Vazifaning o'z matnida soat yozilgan bo'lsa ("12:00 Tushlik...") — alohida eslatma */
              g.tasks.forEach(function (t, ti) {
                var txt = String(t.text || '').trim();
                var tm = /^(\d{1,2}:\d{2})(?:\s*[-–—]\s*\d{1,2}:\d{2})?[\s—–\-:|]+(.+)$/.exec(txt);
                if (!tm) return;
                var tsm = parseMin(tm[1]);
                if (tsm === null || tsm === sm) return;
                effOffsets.forEach(function (off) {
                  addTrig(
                    'bpt_' + p.id + '_' + g.gi + '_' + ti + '@' + off,
                    tsm - off,
                    off === 0 ? (tm[1] + ' — ' + tm[2].trim()) : tm[2].trim(),
                    formatOffsetWhen(off, tm[1]),
                    'kun'
                  );
                });
              });
            });
          });

          (bdata.reminders || []).forEach(function (r) {
            if (!r || r.status !== 'active' || String(r.date || '').slice(0, 10) !== dstr) return;
            var sm = parseMin(r.time);
            if (sm === null) return;
            addTrig(
              'brem_' + r.id,
              sm,
              '🎗 Eslatma',
              String(r.preview || 'Belgilangan vaqt keldi').trim(),
              'boost'
            );
          });
        }
      } catch (e) {}
    }

    /* 4) BILDIRISHNOMALAR MARKAZI (`notify_v1`) — kelgan kunida soat 09:00 da */
    if (prefs.notesAuto) {
      try {
        var notes = load();
        notes.forEach(function (n) {
          if (!n || n.read || String(n.date || '') !== dstr) return;
          addTrig(
            'note_' + n.id,
            9 * 60,
            '🔔 ' + String(n.text || 'Eslatma').trim(),
            String(n.note || 'Bugungi rejalashtirilgan eslatma').trim(),
            n.sec || 'home'
          );
        });
      } catch (e) {}
    }

    /* 5) DEADLINELAR — tugash kuniga 7 / 3 / 1 kun qolganda va o'sha kuni 09:00 da */
    if (prefs.dlAuto) {
      try {
        var dls = JSON.parse(localStorage.getItem('home_deadlines_v1') || '[]');
        var d0 = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
        (dls || []).forEach(function (dl) {
          if (!dl || dl.status === 'done' || !dl.end || !dl.name) return;
          var p = String(dl.end).split('-');
          var left = Math.round((new Date(+p[0], +p[1] - 1, +p[2]).getTime() - d0) / 86400000);
          if ([7, 3, 1, 0].indexOf(left) < 0) return;
          addTrig('dl_' + dl.id + '@' + left, 9 * 60,
            (left === 0 ? '🔥 ' : '⏳ ') + dl.name,
            left === 0 ? 'Deadline bugun tugaydi!' : (left === 1 ? 'Ertaga tugaydi' : left + ' kun qoldi'),
            'home', 'deadlines');
        });
      } catch (e) {}
    }

    if (prefs.dlAuto && App.tuitLmsReminders) {
      App.tuitLmsReminders(dateObj).forEach(function (reminder) {
        addTrig(reminder.id, reminder.minute, reminder.title, reminder.body, 'tools_lms', 'tools_lms');
      });
    }

    /* 6) KUNLIK ESLATMALAR: sport, til, maqsadlar, hisob-kitob */
    var T = prefs.times || {};
    function dailyAt(key, flag, title, body, route, sec, skipIf) {
      if (!flag) return;
      var m = parseMin(T[key]);
      if (m === null) return;
      if (isToday && skipIf && skipIf()) return;
      addTrig('daily_' + key, m, title, body, route, sec);
    }
    dailyAt('sport', prefs.sportAuto, '💪 Mashq vaqti', 'Bugun hali mashq qilmadingiz — kamida bittasini bajaring', 'sport', 'sport', function () {
      try {
        var log = JSON.parse(localStorage.getItem('sport_log_v1') || '[]');
        return log.some(function (x) { return x && x.d === dstr; });
      } catch (e) { return false; }
    });
    dailyAt('lang', prefs.langAuto, '🌍 Til mashqi', 'Bugungi so\'zlar va grammatikani takrorlash vaqti', 'languages', 'languages');
    dailyAt('goals', prefs.goalsAuto, '🎯 Maqsadlar', 'Bugungi maqsadlaringizni ko\'rib chiqing', 'goals', 'goals');
    dailyAt('fin', prefs.finAuto, '💰 Hisob-kitob', 'Bugungi xarajat va daromadlarni yozib qo\'ying', 'finance', 'finance');

    return triggers;
  }

  function isNativeShell() {
    return !!(window.YordamchiShell && YordamchiShell.isNative);
  }

  function hasNativeNotifyBridge() {
    return !!((window.YordamchiShell && typeof YordamchiShell.notify === 'function') ||
              (window.YordamchiBridge && typeof YordamchiBridge.postMessage === 'function' &&
               window.YordamchiShell && typeof YordamchiShell.requestNotifyPermission === 'function'));
  }

  function showWebNotification(payload) {
    var iconUrl = 'assets/icons/notify-icon.png?v=circle1';
    var badgeUrl = 'assets/icons/notify-icon-192.png?v=circle1';
    /* Avval to'g'ridan-to'g'ri OS Notification (Desktop brauzer va Electron uchun darhol chiqadi).
       Mobil Chrome `Illegal constructor` xatosi otsagina ServiceWorker orqali yuboramiz. */
    if (fallbackWindowNotification(payload, iconUrl)) {
      return Promise.resolve(true);
    }
    if ('serviceWorker' in navigator && navigator.serviceWorker) {
      return navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && typeof reg.showNotification === 'function') {
          return reg.showNotification(payload.title, {
            body: payload.body,
            icon: iconUrl,
            badge: badgeUrl,
            tag: payload.tag,
            renotify: true,
            vibrate: [140, 70, 140],
            data: { url: '/#/' + (payload.route || 'kun') }
          }).then(function () { return true; });
        }
        return false;
      }).catch(function () { return false; });
    }
    return Promise.resolve(false);
  }

  function fallbackWindowNotification(payload, iconUrl) {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        var n = new Notification(payload.title, {
          body: payload.body,
          icon: iconUrl,
          badge: iconUrl,
          tag: payload.tag
        });
        n.onclick = function () {
          try { window.focus(); } catch (_) {}
          if (payload.route && window.App && App.go) App.go(payload.route);
        };
        return true;
      }
    } catch (e) {}
    return false;
  }

  function sendNative(opts) {
    if (!opts || !opts.title) return Promise.resolve(false);
    var tagStr = String(opts.tag || ('y_' + Date.now()));
    var numId = opts.id ? Number(opts.id) : hashUidToInt(opts.uid || tagStr);
    var si0 = secInfo(opts.sec || opts.route || '');
    var payload = {
      id: numId,
      title: plain(opts.title),
      body: String(opts.body || ''),
      route: String(opts.route || 'kun'),
      tag: tagStr,
      sec: String(opts.sec || opts.route || ''),
      secName: si0.n,
      color: si0.c,
      icon: si0.ic,
      silent: !loadPrefs().sound
    };
    recordFeedItem({
      uid: opts.uid || (payload.tag === 'yordamchi-test' ? ('test_' + Date.now()) : payload.tag),
      title: payload.title,
      body: payload.body,
      route: payload.route,
      sec: opts.sec || ''
    });
    if (window.YordamchiShell && typeof YordamchiShell.notify === 'function') {
      try {
        return Promise.resolve(YordamchiShell.notify(payload)).then(function (res) {
          if (res && res.ok === false) return false;
          return true;
        }).catch(function () { return false; });
      } catch (e) {
        return Promise.resolve(false);
      }
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      return showWebNotification(payload);
    }
    return Promise.resolve(false);
  }

  function requestPermissionFromGesture() {
    if (window.YordamchiShell && typeof YordamchiShell.requestNotifyPermission === 'function') {
      try {
        return Promise.resolve(YordamchiShell.requestNotifyPermission()).then(function () { return 'granted'; }).catch(function () { return 'granted'; });
      } catch (e) {
        return Promise.resolve('granted');
      }
    }
    if (isNativeShell()) {
      return Promise.resolve('shell_outdated');
    }
    if (!('Notification' in window)) {
      return Promise.resolve('unsupported');
    }
    if (Notification.permission === 'granted') {
      return Promise.resolve('granted');
    }
    try {
      var res = Notification.requestPermission();
      if (res && typeof res.then === 'function') return res;
      return Promise.resolve(res || Notification.permission);
    } catch (e) {
      return new Promise(function (resolve) {
        try { Notification.requestPermission(function (p) { resolve(p); }); }
        catch (_) { resolve(Notification.permission || 'denied'); }
      });
    }
  }

  function hashUidToInt(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 10000 + (Math.abs(h) % 900000);
  }

  /* APK (Android AlarmManager) va DEB (Electron native scheduler) ga
     BUGUN va ERTAGA (48 soat) uchun barcha bildirishnomalarni yozib qo'yadi —
     ilova yopiq turganda ham brauzerga bog'liq bo'lmasdan o'zi chiqadi! */
  function syncAllReminders() {
    var prefs = loadPrefs();
    var canSchedule = !!(window.YordamchiShell && typeof YordamchiShell.scheduleNotifications === 'function');
    if (!canSchedule) return;
    if (!prefs.enabled) {
      try { YordamchiShell.scheduleNotifications([]); } catch (e) {}
      return;
    }
    var now = new Date();
    var nowMs = now.getTime();
    var scheduled = [];
    for (var dayOff = 0; dayOff <= 2; dayOff++) {
      var dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOff, 0, 0, 0, 0);
      var baseMs = dayDate.getTime();
      var trigs = collectDayTriggers(dayDate, dayOff === 0, prefs);
      trigs.forEach(function (tr) {
        var fireMs = baseMs + tr.fireMin * 60000;
        if (fireMs > nowMs + 4000) {
          var sx = secInfo(tr.sec || tr.route || '');
          scheduled.push({
            id: hashUidToInt(tr.uid),
            uid: tr.uid,
            triggerAtMillis: fireMs,
            title: tr.title,
            body: tr.body,
            route: tr.route,
            sec: tr.sec || tr.route || '',
            secName: sx.n,
            color: sx.c,
            icon: sx.ic,
            silent: !prefs.sound
          });
        }
      });
    }
    try {
      var bc = JSON.parse(localStorage.getItem('boost_plans_cache_v1') || 'null');
      var by = {};
      scheduled.forEach(function (x) { by[x.sec] = (by[x.sec] || 0) + 1; });
      console.log('NTDIAG sched=' + scheduled.length + ' bySec=' + JSON.stringify(by) +
        ' boostAuto=' + prefs.boostAuto + ' kunAuto=' + prefs.kunAuto + ' offs=' + JSON.stringify(prefs.offsets) +
        ' cache=' + (bc ? ('dr' + (bc.daily_routines || []).length + '/td' + (bc.todos || []).length + '/pl' + (bc.plans || []).length + '/rm' + (bc.reminders || []).length) : 'NONE'));
    } catch (e) { console.log('NTDIAG err ' + e); }
    scheduled.sort(function (a, b) { return a.triggerAtMillis - b.triggerAtMillis; });
    try { YordamchiShell.scheduleNotifications(scheduled.slice(0, 250)); } catch (e) {}
  }

  /* Har 10 soniyada aniq daqiqani tekshiradi. Ilova ochiq bo'lganda darhol otadi;
     bir xil `id` va `tag` ishlatilgani uchun native AlarmManager bilan ustma-ust dublikat bo'lmaydi. */
  function tickAllReminders() {
    var prefs = loadPrefs();
    if (!prefs.enabled) return;
    var now = new Date();
    var curMin = now.getHours() * 60 + now.getMinutes();
    var trigs = collectDayTriggers(now, true, prefs);
    if (!trigs.length) return;
    var sent = loadSentMap();
    var changed = false;
    trigs.forEach(function (tr) {
      if (tr.fireMin !== curMin) return;
      if (sent[tr.uid]) return;
      sent[tr.uid] = 1;
      changed = true;
      sendNative({
        id: hashUidToInt(tr.uid),
        uid: tr.uid,
        title: tr.title,
        body: tr.body,
        route: tr.route,
        sec: tr.sec,
        tag: 'yr-' + tr.uid
      });
    });
    if (changed) saveSentMap(sent);
  }

  /* Hisob-kitob: Humo karta botidan kelgan yangi amallar uchun xabar */
  var FIN_SEEN_KEY = 'yordamchi_fin_seen_v1';
  var _finBusy = false;
  function finSum(n) { return String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so\'m'; }
  function nativeAndroidFin() {
    return !!(window.YordamchiShell && YordamchiShell.isNative && YordamchiShell.platform === 'android');
  }
  function watchFinance() {
    if (_finBusy || !window.App || !App.call) return;
    var pr = loadPrefs();
    if (!pr.enabled || !pr.finAuto) return;
    _finBusy = true;
    var month = new Date().toISOString().slice(0, 7);
    App.call('finance_list', null, { query: 'month=' + month + '&limit=30' }).then(function (res) {
      var items = (res && res.items) || [];
      var seen = null;
      try { seen = JSON.parse(localStorage.getItem(FIN_SEEN_KEY) || 'null'); } catch (e) {}
      var maxId = items.reduce(function (m, it) { return Math.max(m, +it.id || 0); }, 0);
      if (!seen || typeof seen.max !== 'number') {
        try { localStorage.setItem(FIN_SEEN_KEY, JSON.stringify({ max: maxId })); } catch (e) {}
        return;
      }
      var fresh = items.filter(function (it) { return (+it.id || 0) > seen.max && it.source === 'humo'; })
        .sort(function (a, b) { return a.id - b.id; }).slice(-5);
      fresh.forEach(function (it) {
        var inc = it.kind === 'income';
        var what = String(it.note || it.merchant || it.category || '').trim();
        var bal = (it.balance_after != null) ? ('Qoldiq: ' + finSum(it.balance_after)) : '';
        var ft = (inc ? 'Kirim +' : 'Chiqim −') + finSum(it.amount);
        var fb = [what, bal].filter(Boolean).join(' · ');
        if (nativeAndroidFin()) {
          /* Android: tizim xabarini fon xizmati o'zi chiqaradi — bu yerda faqat ro'yxatga yozamiz */
          recordFeedItem({ uid: 'fin_' + it.id, title: ft, body: fb, route: 'finance', sec: 'finance', ts: Date.now() });
        } else {
          Notify.emit({ uid: 'fin_' + it.id, sec: 'finance', route: 'finance', title: ft, body: fb, tag: 'fin-' + it.id });
        }
      });
      if (maxId > seen.max) {
        try { localStorage.setItem(FIN_SEEN_KEY, JSON.stringify({ max: maxId })); } catch (e) {}
      }
    }).catch(function () {}).then(function () { _finBusy = false; });
  }

  var _unifiedTimer = null;
  function warmCachesAndSync() {
    /* Ilovada bildirishnoma ruxsatini brauzersiz to'g'ridan-to'g'ri olamiz */
    if (window.YordamchiShell && typeof YordamchiShell.requestNotifyPermission === 'function') {
      try { YordamchiShell.requestNotifyPermission(); } catch (_) {}
    }
    var p = (window.BoostDay && typeof BoostDay.ensureLoaded === 'function')
      ? BoostDay.ensureLoaded().catch(function () {})
      : Promise.resolve();
    p.finally(function () {
      syncAllReminders();
      tickAllReminders();
    });
  }

  function startUnifiedWatcher() {
    if (_unifiedTimer) return;
    warmCachesAndSync();
    _unifiedTimer = setInterval(function () {
      tickAllReminders();
    }, 10000);
    setTimeout(watchFinance, 3000);
    setInterval(watchFinance, 45000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) watchFinance(); });
    /* Har 15 daqiqada 48 soatlik navbatni yangilab turamiz */
    setInterval(syncAllReminders, 15 * 60 * 1000);
  }

  function renderNotifySettingsSheet() {
    var p = loadPrefs();
    var isNative = isNativeShell();
    var bridgeReady = hasNativeNotifyBridge();
    var webPerm = (!isNative && 'Notification' in window) ? Notification.permission : 'granted';

    var outdatedShellHtml = (isNative && !bridgeReady)
      ? '<div style="padding:10px 12px;border-radius:10px;background:var(--accent-soft);margin-bottom:14px;font-size:12.5px;line-height:1.5">' +
          '<b>Ilovani yangilang:</b> telefoningizdagi APK eski talqinda. Bildirishnomalar ishlashi uchun yangi talqinni o\'rnating.' +
          '<button type="button" class="btn sm" id="ns-upd-shell" style="margin-top:8px;width:100%">Ilovani yangilash</button>' +
        '</div>'
      : '';
    var askPermBtnHtml = (!isNative && 'Notification' in window && webPerm === 'default')
      ? '<button type="button" class="btn sec" id="ns-ask-perm" style="width:100%;margin-bottom:12px">' +
          '<span data-icon="bell" data-icon-size="15"></span>Bildirishnomaga ruxsat berish' +
        '</button>'
      : '';
    var deniedHtml = (!isNative && webPerm === 'denied')
      ? '<p style="font-size:12px;color:var(--danger);margin:0 0 12px;line-height:1.45">' +
          'Bildirishnoma ruxsati o\'chirilgan. Manzil satridagi qulfcha (🔒) belgisini bosib, <b>Bildirishnomalar → Ruxsat berish</b> ni yoqing.' +
        '</p>'
      : '';

    function toggleRow(id, title, sub, checked) {
      return '<label class="list-row" style="cursor:pointer;padding:9px 0">' +
        '<div class="li-main"><div class="li-title">' + title + '</div>' +
        '<div class="li-sub">' + sub + '</div></div>' +
        '<input type="checkbox" id="' + id + '" ' + (checked ? 'checked' : '') + ' style="width:18px;height:18px;accent-color:var(--accent)">' +
      '</label>';
    }

    function timeRow(id, title, sub, checked, time) {
      return '<div class="list-row" style="padding:9px 0">' +
        '<label style="display:flex;flex:1;align-items:center;gap:10px;cursor:pointer;min-width:0">' +
        '<input type="checkbox" id="' + id + '" ' + (checked ? 'checked' : '') + ' style="width:18px;height:18px;accent-color:var(--accent)">' +
        '<span class="li-main"><span class="li-title" style="display:block">' + title + '</span>' +
        '<span class="li-sub" style="display:block">' + sub + '</span></span></label>' +
        '<input type="time" id="' + id + '-t" value="' + App.esc(time || '') + '" class="input" style="width:104px;flex:none"></div>';
    }
    var html =
      '<div class="muted" style="font-size:12.5px;margin-bottom:12px;line-height:1.5">' +
        'Muhit: <b>' + App.esc(platformLabel()) + '</b> · Barcha bo\'lim bildirishnomalari ilovaning o\'zidan mustaqil ishlaydi.' +
      '</div>' +
      outdatedShellHtml +
      askPermBtnHtml +
      toggleRow('ns-enabled', 'Barcha bildirishnomalar (Asosiy)', 'Ilovadagi hamma eslatmalarni yoqish / o\'chirish', p.enabled) +
      '<div class="list-label" style="margin-top:10px">Bo\'limlar bo\'yicha</div>' +
      toggleRow('ns-kun-auto', 'Kun hisobi (jadval va darslar)', 'Dars va kunlik mashg\'ulotlar vaqtida eslatadi', p.kunAuto) +
      toggleRow('ns-habits-auto', 'Kunlik odatlar', 'Har bir odat o\'z vaqtida va oldindan eslatadi', p.habitsAuto) +
      toggleRow('ns-boost-auto', 'Boostday vazifalar va eslatmalar', 'TO-DO bo\'limlari va bir martalik eslatmalar', p.boostAuto) +
      toggleRow('ns-notes-auto', 'Eslatmalar markazi', 'Rejalashtirilgan eslatma sanasi kelganda', p.notesAuto) +
      toggleRow('ns-timer-auto', 'Fokus / Pomodoro taymeri', 'Ish va tanaffus vaqti tugaganda', p.timerAuto) +
      toggleRow('ns-dl-auto', 'Deadlinelar', 'Tugashiga 7, 3, 1 kun qolganda va o\'sha kuni', p.dlAuto) +
      timeRow('ns-sport', 'Sport', 'Bugun mashq qilinmagan bo\'lsa eslatadi', p.sportAuto, p.times.sport) +
      timeRow('ns-lang', 'Til o\'rganish', 'Kunlik so\'z va grammatika', p.langAuto, p.times.lang) +
      timeRow('ns-goals', 'Maqsadlar', 'Kunlik maqsadlarni ko\'rib chiqish', p.goalsAuto, p.times.goals) +
      timeRow('ns-fin', 'Hisob-kitob', 'Xarajat va daromadni yozish', p.finAuto, p.times.fin) +
      '<div class="list-label" style="margin-top:12px">Signal</div>' +
      toggleRow('ns-sound', 'Ovoz va tebranish', 'Yordamchining o\'z ovozi chalinadi. O\'chirilsa xabarlar jimgina keladi', p.sound) +
      ((isNative && window.YordamchiShell && typeof YordamchiShell.notifyHealth === 'function')
        ? '<div class="list-label" style="margin-top:12px">Ishonchlilik</div><div id="ns-health" class="muted" style="font-size:12.5px;padding:6px 0">Tekshirilmoqda...</div>'
        : '') +
      '<div class="list-label" style="margin-top:12px">Qachon ogohlantirilsin?</div>' +
      '<div class="flex" id="ns-offsets" style="gap:8px;flex-wrap:wrap;margin:8px 0 16px">' +
        [[30, '30 daq oldin'], [15, '15 daq oldin'], [5, '5 daq oldin'], [0, 'Boshlanishida']].map(function (o) {
          var act = p.offsets.indexOf(o[0]) >= 0;
          return '<button type="button" class="chip-btn' + (act ? ' active' : '') + '" data-off="' + o[0] + '">' + o[1] + '</button>';
        }).join('') +
      '</div>' +
      deniedHtml +
      '<div class="btn-row">' +
        '<button type="button" class="btn sec" id="ns-test"><span data-icon="bell" data-icon-size="15"></span>Sinov xabari</button>' +
        '<button type="button" class="btn" id="ns-save">Saqlash</button>' +
      '</div>';

    var sh = App.sheet(html, { title: 'Bildirishnomalar' });
    App.icons(sh);

    var healthBox = sh.querySelector('#ns-health');
    if (healthBox) {
      var paintHealth = function () {
        YordamchiShell.notifyHealth().then(function (h) {
          if (!document.body.contains(healthBox)) return;
          if (!h) { healthBox.textContent = 'Holatni aniqlab bo\'lmadi (ilovani yangilang).'; return; }
          function row(ok, title, sub, kind, btn) {
            return '<div class="list-row" style="padding:8px 0"><div class="li-main"><div class="li-title">' + (ok ? '✓ ' : '⚠ ') + title + '</div>' +
              '<div class="li-sub">' + sub + '</div></div>' +
              (ok ? '' : '<button type="button" class="btn sm" data-fix="' + kind + '">' + btn + '</button>') + '</div>';
          }
          if (h.desktop) {
            healthBox.innerHTML =
              row(h.notifEnabled, 'Tizim bildirishnomalari', h.notifEnabled ? 'Ishlaydi' : 'Bu tizimda qo\'llab-quvvatlanmaydi', 'notif', 'Yoqish') +
              row(h.trayActive, 'Fonda ishlash', h.trayActive ? 'Oyna yopilganda ilova tray\'da qoladi va xabarlar keladi' : 'Tray yo\'q — oyna yopilsa xabar kelmaydi', 'tray', 'Yoqish') +
              row(h.autostart, 'Kompyuter yoqilganda ochish', h.autostart ? 'Yoqilgan' : 'O\'chiq — kompyuter qayta yoqilgach ilova o\'zi ochilmaydi, xabar kelmaydi', 'autostart', 'Yoqish') +
              '<div class="li-sub" style="padding:4px 0">Rejalashtirilgan xabarlar: ' + (h.scheduled || 0) + ' ta</div>';
            healthBox.querySelectorAll('[data-fix]').forEach(function (b) {
              b.onclick = function () { YordamchiShell.notifyFix(b.getAttribute('data-fix')); setTimeout(paintHealth, 400); };
            });
            return;
          }
          var oem = String(h.manufacturer || '');
          var aggressive = /xiaomi|redmi|poco|huawei|honor|oppo|realme|vivo|oneplus|samsung/.test(oem);
          healthBox.innerHTML =
            row(h.notifEnabled, 'Bildirishnomalar ruxsati', h.notifEnabled ? 'Yoqilgan' : 'Tizimda o\'chirilgan — xabar kelmaydi', 'notif', 'Yoqish') +
            row(h.headsUp !== false, 'Tepadan chiqish (Telegram kabi)', h.headsUp !== false ? 'Yoqilgan' : 'Xabar faqat pardada chiqadi — "Qalqib chiquvchi/Floating" ni yoqing', 'headsup', 'Yoqish') +
            (h.dndOn === undefined ? '' : row(!h.dndOn || h.dndBypass, 'Bezovta qilmang rejimi', !h.dndOn ? 'O\'chiq' : (h.dndBypass ? 'Yoqilgan, lekin Yordamchi xabarlari ovoz bilan o\'tadi' : 'Yoqilgan — Yordamchi ovozsiz va tepadan chiqmasdan keladi. Ruxsat bering'), 'dnd', 'Ruxsat berish')) +
            (h.service === undefined ? '' : row(h.service === true, 'Fonda ishlash xizmati', h.service ? 'Ishlayapti — ilova yopiq bo\'lsa ham xabar keladi' : 'To\'xtagan — ilova yopiq paytda xabar kechikishi mumkin', 'service', 'Ishga tushirish')) +
            (h.service === true ? '<div class="list-row" style="padding:4px 0"><div class="li-main"><div class="li-sub">"Eslatmalar faol" belgisi xizmat ishlayotganini bildiradi. Uni yashirish mumkin — xizmat to\'xtamaydi.</div></div><button type="button" class="btn sm sec" data-fix="svcicon">Yashirish</button></div>' : '') +
            row(h.exactAlarm, 'Aniq vaqtli signal', h.exactAlarm ? 'Yoqilgan' : 'Ruxsat yo\'q — xabar kechikishi mumkin', 'exact', 'Ruxsat berish') +
            row(h.batteryIgnored, 'Batareya cheklovi', h.batteryIgnored ? 'Cheklanmagan' : 'Tizim ilovani uxlatib qo\'yishi mumkin — xabar kelmay qoladi', 'battery', 'Cheklovni olib tashlash') +
            (aggressive ? (function () {
              var done = false;
              try { done = localStorage.getItem('yordamchi_autostart_ok') === '1'; } catch (e) {}
              if (h.autostart === true) done = true;
              if (h.autostart === false) return row(false, 'Avtomatik ishga tushish', 'O\'chirilgan — ilova yopiq paytda xabar kelmaydi. Sozlamada Yordamchi ni yoqing', 'autostart', 'Sozlamani ochish');
              return done
                ? '<div class="list-row" style="padding:8px 0"><div class="li-main"><div class="li-title">✓ Avtomatik ishga tushish</div><div class="li-sub">Yoqilgan</div></div>' + (h.autostart === true ? '' : '<button type="button" class="btn sm sec" data-fix="autostart">Qayta ochish</button>') + '</div>'
                : row(false, 'Avtomatik ishga tushish', 'Sozlamada Yordamchi yoqilgan bo\'lsa, "Tasdiqlash" ni bosing', 'autostart', 'Sozlamani ochish') +
                  '<div style="padding:0 0 8px"><button type="button" class="btn sm" id="ns-auto-ok">Yoqdim — tasdiqlash</button></div>';
            })() : '') +
            '<div class="li-sub" style="padding:4px 0">Rejalashtirilgan xabarlar: ' + (h.scheduled || 0) + ' ta</div>';
          var okb = healthBox.querySelector('#ns-auto-ok');
          if (okb) okb.onclick = function () { try { localStorage.setItem('yordamchi_autostart_ok', '1'); } catch (e) {} paintHealth(); };
          healthBox.querySelectorAll('[data-fix]').forEach(function (b) {
            b.onclick = function () { YordamchiShell.notifyFix(b.getAttribute('data-fix')); };
          });
        });
      };
      paintHealth();
      var onVis = function () {
        if (!document.body.contains(healthBox)) { document.removeEventListener('visibilitychange', onVis); return; }
        if (!document.hidden) paintHealth();
      };
      document.addEventListener('visibilitychange', onVis);
    }

    var updBtn = sh.querySelector('#ns-upd-shell');
    if (updBtn) {
      updBtn.onclick = function () {
        App.closeSheet();
        if (window.YordamchiShell && typeof YordamchiShell.checkUpdates === 'function') {
          YordamchiShell.checkUpdates().catch(function () {});
        }
        if (App.actions && App.actions.syncCenter) App.actions.syncCenter();
      };
    }

    var askBtn = sh.querySelector('#ns-ask-perm');
    if (askBtn) {
      askBtn.onclick = function () {
        requestPermissionFromGesture().then(function (perm) {
          if (perm === 'granted') {
            if (window.Push && Push.enable) Push.enable().catch(function () {});
            App.toast('✅ Bildirishnomaga ruxsat berildi!');
            App.closeSheet();
            renderNotifySettingsSheet();
          } else if (perm === 'denied') {
            App.toast('⚠️ Ruxsat berilmadi');
            App.closeSheet();
            renderNotifySettingsSheet();
          }
        });
      };
    }

    var offs = p.offsets.slice();
    sh.querySelectorAll('#ns-offsets .chip-btn').forEach(function (b) {
      b.onclick = function () {
        var v = Number(b.getAttribute('data-off'));
        var idx = offs.indexOf(v);
        if (idx >= 0) {
          if (offs.length === 1) return App.toast('Kamida bitta vaqt tanlangan bo\'lsin');
          offs.splice(idx, 1);
          b.classList.remove('active');
        } else {
          offs.push(v);
          b.classList.add('active');
        }
      };
    });

    sh.querySelector('#ns-test').onclick = function () {
      requestPermissionFromGesture().then(function (perm) {
        if (perm === 'shell_outdated') {
          if (window.YordamchiShell && typeof YordamchiShell.checkUpdates === 'function') {
            YordamchiShell.checkUpdates().catch(function () {});
          }
          App.toast('📲 Yangi ilova talqini yuklanmoqda — Sozlamalardan yangilang');
          if (App.actions && App.actions.syncCenter) {
            App.closeSheet();
            App.actions.syncCenter();
          }
          return;
        }
        if (perm === 'unsupported') {
          return App.toast('⚠️ Ushbu muhit bildirishnomalarni qo\'llamaydi');
        }
        if (perm !== 'granted') {
          return App.toast('⚠️ Bildirishnoma ruxsatini yoqing');
        }
        if (!isNative && window.Push && Push.enable) {
          Push.enable().catch(function () {});
        }
        return sendNative({
          title: 'Yordamchi',
          body: 'Barcha bo\'lim bildirishnomalari ilovada faol ishlayapti!',
          route: 'kun',
          tag: 'yordamchi-test'
        }).then(function (ok) {
          App.toast(ok ? '✅ Sinov bildirishnomasi yuborildi' : '⚠️ Tizim sozlamalaridan bildirishnomaga ruxsat bering');
        });
      });
    };

    sh.querySelector('#ns-save').onclick = function () {
      var next = {
        enabled: !!sh.querySelector('#ns-enabled').checked,
        kunAuto: !!sh.querySelector('#ns-kun-auto').checked,
        habitsAuto: !!sh.querySelector('#ns-habits-auto').checked,
        boostAuto: !!sh.querySelector('#ns-boost-auto').checked,
        notesAuto: !!sh.querySelector('#ns-notes-auto').checked,
        timerAuto: !!sh.querySelector('#ns-timer-auto').checked,
        dlAuto: !!sh.querySelector('#ns-dl-auto').checked,
        sportAuto: !!sh.querySelector('#ns-sport').checked,
        langAuto: !!sh.querySelector('#ns-lang').checked,
        goalsAuto: !!sh.querySelector('#ns-goals').checked,
        finAuto: !!sh.querySelector('#ns-fin').checked,
        sound: !!sh.querySelector('#ns-sound').checked,
        vibrate: !!sh.querySelector('#ns-sound').checked,
        times: {
          sport: sh.querySelector('#ns-sport-t').value || '18:00',
          lang: sh.querySelector('#ns-lang-t').value || '20:00',
          goals: sh.querySelector('#ns-goals-t').value || '09:30',
          fin: sh.querySelector('#ns-fin-t').value || '21:00'
        },
        offsets: offs.sort(function (a, b) { return b - a; })
      };
      var finish = function () {
        savePrefs(next);
        App.closeSheet();
        App.toast(next.enabled ? '✅ Bildirishnomalar saqlandi va faollashtirildi' : 'Bildirishnomalar o\'chirildi');
        var sub = document.getElementById('notify-row-sub');
        if (sub) sub.textContent = notifySubText();
      };
      if (next.enabled) {
        requestPermissionFromGesture().then(function (perm) {
          if (perm === 'granted' && !isNative && window.Push && Push.enable) {
            Push.enable().catch(function () {});
          }
        }).finally(finish);
      } else {
        finish();
      }
    };
  }

  function notifySubText() {
    var p = loadPrefs();
    if (!p.enabled) return 'O\'chirilgan';
    var active = [];
    if (p.kunAuto) active.push('Kun hisobi');
    if (p.habitsAuto) active.push('Odatlar');
    if (p.boostAuto) active.push('Boostday');
    if (p.notesAuto) active.push('Eslatmalar');
    if (p.timerAuto) active.push('Taymer');
    if (p.dlAuto) active.push('Deadline');
    if (p.sportAuto) active.push('Sport');
    if (p.langAuto) active.push('Til');
    if (p.goalsAuto) active.push('Maqsadlar');
    if (p.finAuto) active.push('Hisob-kitob');
    if (!active.length) return 'Yoqilgan · Bo\'lim tanlanmagan';
    if (active.length === 10) return 'Barcha bo\'limlarda faol';
    return 'Faol: ' + active.join(', ');
  }

  App.actions.notifySettings = renderNotifySettingsSheet;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    setTimeout(startUnifiedWatcher, 1800);
    window.addEventListener('yordamchi:shell-status', function () { syncAllReminders(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) syncAllReminders();
    });
  }

  /* Boshqa modullar uchun (bosh sahifa qo'ng'iroqni shundan oladi) */
  window.Notify = {
    bellHtml: bellHtml,
    /* Bosh sahifadagi o'ng panel ham xuddi shu lentani ko'rsatadi */
    sheetHtml: sheetHtml,
    repaint: repaint,
    unreadCount: unreadCount,
    prefs: loadPrefs,
    savePrefs: savePrefs,
    sendNative: sendNative,
    /* Istalgan bo'lim chaqirishi mumkin: Notify.emit({sec:'goals', title:'...', body:'...', route:'goals'}) */
    emit: function (o) {
      if (!o || !o.title) return Promise.resolve(false);
      var pr = loadPrefs();
      if (!pr.enabled) return Promise.resolve(false);
      return sendNative({
        uid: o.uid || ('ev_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
        title: o.title, body: o.body || '', route: o.route || o.sec || 'home', sec: o.sec || o.route || '',
        tag: o.tag || ('ev-' + Date.now())
      });
    },
    /* Berilgan kun uchun barcha bo'limlardan yig'ilgan bildirishnoma nuqtalari (diagnostika va testlar uchun) */
    triggersFor: function (d, isToday) { return collectDayTriggers(d || new Date(), isToday !== false, loadPrefs()); },
    syncKunReminders: syncAllReminders,
    syncAllReminders: syncAllReminders,
    subText: notifySubText,
    ensureReadyFromGesture: function () {
      return requestPermissionFromGesture().catch(function () { return 'default'; });
    },
    add: function (text, date, sec, note) {
      if (!String(text || '').trim()) return;
      var list = load();
      list.push({
        id: 'n' + Date.now() + Math.floor(Math.random() * 1000),
        text: String(text).trim(), note: note || '',
        date: date || todayStr(), sec: sec || '', read: 0, created: todayStr()
      });
      save(list);
    }
  };
})();
