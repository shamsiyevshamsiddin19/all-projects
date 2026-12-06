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
  // Eski qurilmadan sinxronlangan tanishtiruv xabarlari ham ko‘rsatilmaydi.
  var RETIRED_IDS = new Set(['n_welcome_1', 'n_welcome_2', 'n_welcome_3']);

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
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
    return due().filter(function (n) { return !n.read; }).length;
  }

  /* Bo'limlar — eslatmani qaysi sohaga tegishli qilish (ixtiyoriy) */
  var SECS = [
    { k: '', n: 'Umumiy', ic: 'bell' },
    { k: 'sport', n: 'Sport', ic: 'trophy' },
    { k: 'boost', n: 'Boostday', ic: 'message' },
    { k: 'languages', n: 'Til', ic: 'globe' },
    { k: 'fanlar', n: 'Testlar', ic: 'book' },
    { k: 'goals', n: 'Maqsadlar', ic: 'check' }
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

  /* ---------- Ro'yxat ---------- */
  function rowHtml(n) {
    var si = secInfo(n.sec);
    var when = n.date ? App.uzDate(n.date) : '';
    return '<div class="list-row nt-row' + (n.read ? ' read' : '') + '">' +
      '<button class="li-ic" style="border:none;background:' + (n.read ? 'var(--card-2)' : 'var(--accent-soft)') +
        ';color:' + (n.read ? 'var(--hint)' : 'var(--accent)') + '" ' +
        'data-act="ntToggleRead" data-arg=\'' + App.arg({ id: n.id }) + '\' ' +
        'aria-label="' + (n.read ? 'O\'qilmagan qilish' : 'O\'qildi') + '">' +
      '<span data-icon="' + si.ic + '" data-icon-size="15"></span></button>' +
      '<div class="li-main"' + (n.sec ? ' style="cursor:pointer" data-act="ntGoSec" data-arg=\'' + App.arg({ id: n.id, sec: n.sec }) + '\'' : '') + '>' +
      '<div class="li-title">' + App.esc(n.text) + '</div>' +
      '<div class="li-sub">' + App.esc(si.n) + (when ? ' · ' + App.esc(when) : '') +
      (n.note ? ' · ' + App.esc(n.note) : '') + (n.sec ? ' · <b style="color:var(--accent)">Ochish &rarr;</b>' : '') + '</div></div>' +
      '<button class="icon-btn ghost" style="width:28px;height:28px" aria-label="O\'chirish" ' +
      'data-act="ntDelete" data-arg=\'' + App.arg({ id: n.id }) + '\'>' +
      '<span data-icon="trash" data-icon-size="13"></span></button></div>';
  }

  function sheetHtml() {
    var list = load();
    var d = due(list).sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : 1; });
    var u = upcoming(list).sort(function (a, b) { return (a.date || '') < (b.date || '') ? -1 : 1; });

    var html =
      '<button class="btn" data-act="ntAdd" style="margin-bottom:14px">' +
      '<span data-icon="plus" data-icon-size="16"></span>Yangi eslatma</button>';

    if (!d.length && !u.length) {
      return html + App.empty({
        icon: 'bell', title: 'Bildirishnoma yo\'q',
        text: 'Kelajakdagi ishni oldindan yozib qo\'ying — masalan "keyingi hafta futbolda yangi mashq qo\'shish". O\'sha kun kelganda shu yerda chiqadi.'
      });
    }

    if (d.length) {
      html += '<div class="list-label">Kelgan' + (unreadCount() ? ' · ' + unreadCount() + ' ta yangi' : '') + '</div>' +
        d.map(rowHtml).join('');
    }
    if (u.length) {
      html += '<div class="list-label">Rejalashtirilgan</div>' + u.map(rowHtml).join('');
    }
    if (d.length) {
      html += '<button class="btn sec" data-act="ntReadAll" style="margin-top:14px">Hammasini o\'qilgan qilish</button>';
    }
    return html;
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
    save(list); repaint();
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
     TIZIM BILDIRISHNOMALARI (APK / DEB / Web) + KUN HISOBI AVTO-ESLATMA
     ===================================================================== */
  var PREF_KEY = 'yordamchi_notify_prefs_v1';
  var SENT_KEY = 'yordamchi_notified_v1';
  var VALID_OFFSETS = [30, 15, 5, 0];

  function defaultPrefs() {
    return { enabled: true, kunAuto: true, offsets: [15, 0] };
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
        offsets: offs
      };
    } catch (e) {
      return defaultPrefs();
    }
  }

  function savePrefs(p) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {}
    syncKunReminders();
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

  function platformLabel() {
    if (window.YordamchiShell && YordamchiShell.isNative) {
      var pl = String(YordamchiShell.platform || '').toLowerCase();
      if (pl === 'android') return 'Android ilova (APK)';
      if (pl === 'linux') return 'Linux dastur (DEB)';
      if (pl === 'windows') return 'Windows dastur';
      if (pl === 'macos') return 'macOS dastur';
      return 'Native ilova';
    }
    return 'Veb brauzer';
  }

  function parseMin(t) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '').trim());
    if (!m) return null;
    var hh = +m[1], mm = +m[2];
    if (hh > 23 || mm > 59) return null;
    return hh * 60 + mm;
  }

  function collectTodayKunItems() {
    var now = new Date();
    var dow = now.getDay();
    var today = todayStr();
    var items = [];
    try {
      var sched = JSON.parse(localStorage.getItem('kun_schedule_v1') || 'null');
      var list = (sched && Array.isArray(sched[dow])) ? sched[dow] : [];
      list.forEach(function (it, idx) {
        if (!it || !it.start || !it.title) return;
        var sm = parseMin(it.start);
        if (sm === null) return;
        items.push({
          key: 's_' + dow + '_' + (it.id || idx) + '_' + it.start,
          title: String(it.title).trim(),
          start: String(it.start).trim(),
          end: String(it.end || '').trim(),
          startMin: sm,
          room: String(it.room || '').trim()
        });
      });
    } catch (e) {}
    try {
      var evs = JSON.parse(localStorage.getItem('kun_events_v1') || 'null');
      var elist = (evs && Array.isArray(evs[today])) ? evs[today] : [];
      elist.forEach(function (it, idx) {
        if (!it || !it.start || !it.title) return;
        var sm = parseMin(it.start);
        if (sm === null) return;
        items.push({
          key: 'e_' + today + '_' + (it.id || idx) + '_' + it.start,
          title: String(it.title).trim(),
          start: String(it.start).trim(),
          end: String(it.end || '').trim(),
          startMin: sm,
          room: String(it.room || '').trim()
        });
      });
    } catch (e) {}
    return items;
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
    /* Telefon brauzerlarida (Android Chrome) `new Notification()` taqiqlangan
       (`Illegal constructor`) — faqat `ServiceWorkerRegistration.showNotification` ishlaydi! */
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
      }).catch(function () { return false; }).then(function (shown) {
        if (shown) return true;
        return fallbackWindowNotification(payload, iconUrl);
      });
    }
    return Promise.resolve(fallbackWindowNotification(payload, iconUrl));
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
    var payload = {
      title: String(opts.title),
      body: String(opts.body || ''),
      route: String(opts.route || 'kun'),
      tag: String(opts.tag || ('y_' + Date.now()))
    };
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

  /* MUHIM: Telefon brauzerlarida `Notification.requestPermission()` aynan
     foydalanuvchi tugmani bosgan sinxron hodisa ichida chaqirilishi shart! */
  function requestPermissionFromGesture() {
    if (window.YordamchiShell && typeof YordamchiShell.requestNotifyPermission === 'function') {
      try {
        return Promise.resolve(YordamchiShell.requestNotifyPermission()).then(function () { return 'granted'; }).catch(function () { return 'granted'; });
      } catch (e) {
        return Promise.resolve('granted');
      }
    }
    if (isNativeShell()) {
      /* Eski APK/DEB qobig'i o'rnatilgan (hali native notify bridge yo'q) */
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

  function formatBody(it, offsetMin) {
    var span = it.end ? (it.start + ' – ' + it.end) : it.start;
    var when = offsetMin === 0 ? ('Boshlandi · ' + span) : (offsetMin + ' daqiqa qoldi · ' + span);
    return it.room ? (when + ' · ' + it.room) : when;
  }

  /* Android APK uchun bugungi barcha kelajakdagi bildirishnomalarni tizim
     AlarmManager'iga oldindan yozib qo'yadi (ilova yopiq paytda ham ishlaydi). */
  function syncKunReminders() {
    var prefs = loadPrefs();
    var canSchedule = !!(window.YordamchiShell && typeof YordamchiShell.scheduleNotifications === 'function');
    if (!canSchedule) return;
    if (!prefs.enabled || !prefs.kunAuto) {
      try { YordamchiShell.scheduleNotifications([]); } catch (e) {}
      return;
    }
    var now = new Date();
    var nowMs = now.getTime();
    var baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    var items = collectTodayKunItems();
    var scheduled = [];
    var nid = 2000;
    items.forEach(function (it) {
      prefs.offsets.forEach(function (off) {
        var fireMs = baseDay + (it.startMin - off) * 60000;
        if (fireMs > nowMs + 5000) {
          nid += 1;
          scheduled.push({
            id: nid,
            triggerAtMillis: fireMs,
            title: (off === 0 ? '⏰ ' : '🔔 ') + it.title,
            body: formatBody(it, off),
            route: 'kun'
          });
        }
      });
    });
    try { YordamchiShell.scheduleNotifications(scheduled.slice(0, 48)); } catch (e) {}
  }

  /* Ochiq ilova / DEB / Web uchun har 30 soniyada aniq vaqtni tekshiradi */
  function tickKunReminders() {
    var prefs = loadPrefs();
    if (!prefs.enabled || !prefs.kunAuto) return;
    var now = new Date();
    var curMin = now.getHours() * 60 + now.getMinutes();
    var items = collectTodayKunItems();
    if (!items.length) return;
    var sent = loadSentMap();
    var changed = false;
    items.forEach(function (it) {
      prefs.offsets.forEach(function (off) {
        var targetMin = it.startMin - off;
        if (curMin !== targetMin) return;
        var sk = it.key + '@' + off;
        if (sent[sk]) return;
        sent[sk] = 1;
        changed = true;
        sendNative({
          title: (off === 0 ? '⏰ ' : '🔔 ') + it.title,
          body: formatBody(it, off),
          route: 'kun',
          tag: 'kun-' + sk
        });
      });
    });
    if (changed) saveSentMap(sent);
  }

  var _kunTimer = null;
  function startKunWatcher() {
    if (_kunTimer) return;
    syncKunReminders();
    tickKunReminders();
    _kunTimer = setInterval(tickKunReminders, 30000);
  }

  function renderNotifySettingsSheet() {
    var p = loadPrefs();
    var isNative = isNativeShell();
    var bridgeReady = hasNativeNotifyBridge();
    var webPerm = (!isNative && 'Notification' in window) ? Notification.permission : 'granted';
    var outdatedShellHtml = (isNative && !bridgeReady)
      ? '<div style="padding:10px 12px;border-radius:10px;background:var(--accent-soft);margin-bottom:14px;font-size:12.5px;line-height:1.5">' +
          '<b>Ilova yangilanishi kerak:</b> telefoningizdagi APK eski talqinda. Bildirishnomalar ishlashi uchun yangi APK ni o\'rnating.' +
          '<button type="button" class="btn sm" id="ns-upd-shell" style="margin-top:8px;width:100%">Ilovani yangilash</button>' +
        '</div>'
      : '';
    var askPermBtnHtml = (!isNative && 'Notification' in window && webPerm === 'default')
      ? '<button type="button" class="btn sec" id="ns-ask-perm" style="width:100%;margin-bottom:12px">' +
          '<span data-icon="bell" data-icon-size="15"></span>Brauzerda bildirishnomaga ruxsat berish' +
        '</button>'
      : '';
    var deniedHtml = (!isNative && webPerm === 'denied')
      ? '<p style="font-size:12px;color:var(--danger);margin:0 0 12px;line-height:1.45">' +
          'Brauzerda bildirishnoma bloklangan. Manzil satridagi qulfcha (🔒) belgisini bosib, <b>Bildirishnomalar → Ruxsat berish</b> ni yoqing.' +
        '</p>'
      : '';

    var html =
      '<div class="muted" style="font-size:12.5px;margin-bottom:14px;line-height:1.5">' +
        'Platforma: <b>' + App.esc(platformLabel()) + '</b> · Bildirishnomalar ilovaning o\'z belgisi bilan keladi.' +
      '</div>' +
      outdatedShellHtml +
      askPermBtnHtml +
      '<label class="list-row" style="cursor:pointer;padding:10px 0">' +
        '<div class="li-main"><div class="li-title">Ilova bildirishnomalari</div>' +
        '<div class="li-sub">APK, DEB va vebda tizim xabarnomalarini yoqish</div></div>' +
        '<input type="checkbox" id="ns-enabled" ' + (p.enabled ? 'checked' : '') + ' style="width:18px;height:18px;accent-color:var(--accent)">' +
      '</label>' +
      '<label class="list-row" style="cursor:pointer;padding:10px 0">' +
        '<div class="li-main"><div class="li-title">Kun hisobi vazifalarini avtomatik yuborish</div>' +
        '<div class="li-sub">Jadvaldagi vazifalar vaqti kelganda o\'zi eslatma yuboradi</div></div>' +
        '<input type="checkbox" id="ns-kun-auto" ' + (p.kunAuto ? 'checked' : '') + ' style="width:18px;height:18px;accent-color:var(--accent)">' +
      '</label>' +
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
            App.toast('⚠️ Ruxsat rad etildi — brauzer sozlamalaridan yoqing');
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
      /* Sinxron gesture ichida ruxsat so'raymiz (mobil brauzer va Android 13+ uchun) */
      requestPermissionFromGesture().then(function (perm) {
        if (perm === 'shell_outdated') {
          if (window.YordamchiShell && typeof YordamchiShell.checkUpdates === 'function') {
            YordamchiShell.checkUpdates().catch(function () {});
          }
          App.toast('📲 Yangi APK talqini yuklanmoqda — Sozlamalardan ilovani yangilang');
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
          return App.toast('⚠️ Bildirishnoma uchun ruxsat bering');
        }
        if (!isNative && window.Push && Push.enable) {
          Push.enable().catch(function () {});
        }
        return sendNative({
          title: 'Yordamchi',
          body: 'Bildirishnoma tizimi ilova belgisi bilan ishlayapti!',
          route: 'kun',
          tag: 'yordamchi-test'
        }).then(function (ok) {
          App.toast(ok ? '✅ Sinov bildirishnomasi yuborildi' : '⚠️ Bildirishnomani ko\'rsatib bo\'lmadi');
        });
      });
    };

    sh.querySelector('#ns-save').onclick = function () {
      var next = {
        enabled: !!sh.querySelector('#ns-enabled').checked,
        kunAuto: !!sh.querySelector('#ns-kun-auto').checked,
        offsets: offs.sort(function (a, b) { return b - a; })
      };
      var finish = function () {
        savePrefs(next);
        App.closeSheet();
        App.toast(next.enabled && next.kunAuto ? '✅ Kun hisobi bildirishnomalari yoqildi' : '✅ Bildirishnoma sozlamalari saqlandi');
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
    if (!p.kunAuto) return 'Yoqilgan · Kun hisobi avto-eslatma o\'chiq';
    var lbls = p.offsets.map(function (x) { return x === 0 ? 'boshlanishida' : (x + ' daq oldin'); });
    return 'Kun hisobi avto: ' + lbls.join(', ');
  }

  App.actions.notifySettings = renderNotifySettingsSheet;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    setTimeout(startKunWatcher, 2500);
    window.addEventListener('yordamchi:shell-status', function () { syncKunReminders(); });
  }

  /* Boshqa modullar uchun (bosh sahifa qo'ng'iroqni shundan oladi) */
  window.Notify = {
    bellHtml: bellHtml,
    unreadCount: unreadCount,
    prefs: loadPrefs,
    savePrefs: savePrefs,
    sendNative: sendNative,
    syncKunReminders: syncKunReminders,
    subText: notifySubText,
    /* Kod ichidan eslatma qo'shish (kelajakda avtomatik eslatmalar uchun) */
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
