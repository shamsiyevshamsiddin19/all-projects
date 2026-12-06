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
    if (offsetMin === 0) return span ? ('Boshlandi · ' + span) : 'Vaqti bo\'ldi!';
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

    function addTrig(uid, fireMin, title, body, route) {
      if (fireMin < 0 || fireMin >= 24 * 60) return;
      var fullUid = dstr + '|' + uid;
      if (seenKeys[fullUid]) return;
      seenKeys[fullUid] = 1;
      triggers.push({
        uid: fullUid,
        fireMin: fireMin,
        title: title,
        body: body,
        route: route || 'kun'
      });
    }

    /* 1) KUN HISOBI (haftalik dars/jadval + aniq sanalar) */
    if (prefs.kunAuto) {
      try {
        var sched = JSON.parse(localStorage.getItem('kun_schedule_v1') || 'null');
        var slist = (sched && Array.isArray(sched[dow])) ? sched[dow] : [];
        slist.forEach(function (it, idx) {
          if (!it || !it.start || !it.title) return;
          var sm = parseMin(it.start);
          if (sm === null) return;
          var span = it.end ? (it.start + ' – ' + it.end) : it.start;
          var extra = it.room ? (' · ' + String(it.room).trim()) : '';
          prefs.offsets.forEach(function (off) {
            addTrig(
              'kun_s_' + (it.id || idx) + '_' + it.start + '@' + off,
              sm - off,
              (off === 0 ? '⏰ ' : '🔔 ') + String(it.title).trim(),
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
          if (!it || !it.start || !it.title) return;
          var sm = parseMin(it.start);
          if (sm === null) return;
          var span = it.end ? (it.start + ' – ' + it.end) : it.start;
          var extra = it.room ? (' · ' + String(it.room).trim()) : '';
          prefs.offsets.forEach(function (off) {
            addTrig(
              'kun_e_' + (it.id || idx) + '_' + it.start + '@' + off,
              sm - off,
              (off === 0 ? '⏰ ' : '🔔 ') + String(it.title).trim(),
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
          var todoPlans = [];
          (bdata.daily_routines || []).forEach(function (p) {
            if (p && p.status !== 'deleted' && weekModeMatchesDate(p.week_mode, dateObj)) todoPlans.push(p);
          });
          (bdata.todos || []).forEach(function (p) {
            if (p && p.status !== 'deleted' && String(p.date || '').slice(0, 10) === dstr) todoPlans.push(p);
          });
          todoPlans.forEach(function (p) {
            var groups = Array.isArray(p.task_groups) && p.task_groups.length
              ? p.task_groups
              : [{ name: p.preview || 'Reja', time: p.time || '', tasks: p.tasks || [] }];
            groups.forEach(function (g, gi) {
              var tasks = g.tasks || [];
              if (!tasks.length) return;
              var leftTasks = isToday
                ? tasks.filter(function (t) { return Number(t.status || 0) !== 1; })
                : tasks;
              if (!leftTasks.length) return;
              var rawTime = String(g.time || '').trim();
              var sm = parseMin(rawTime);
              if (sm === null) return;
              var gname = String(g.name || p.preview || 'Vazifa').trim();
              prefs.offsets.forEach(function (off) {
                addTrig(
                  'bp_' + p.id + '_' + gi + '@' + off,
                  sm - off,
                  (off === 0 ? '⏰ ' : '🔔 ') + gname,
                  formatOffsetWhen(off, rawTime) + ' · ' + leftTasks.length + ' ta vazifa',
                  'kun'
                );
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
    for (var dayOff = 0; dayOff <= 1; dayOff++) {
      var dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOff, 0, 0, 0, 0);
      var baseMs = dayDate.getTime();
      var trigs = collectDayTriggers(dayDate, dayOff === 0, prefs);
      trigs.forEach(function (tr) {
        var fireMs = baseMs + tr.fireMin * 60000;
        if (fireMs > nowMs + 4000) {
          scheduled.push({
            id: hashUidToInt(tr.uid),
            uid: tr.uid,
            triggerAtMillis: fireMs,
            title: tr.title,
            body: tr.body,
            route: tr.route
          });
        }
      });
    }
    scheduled.sort(function (a, b) { return a.triggerAtMillis - b.triggerAtMillis; });
    try { YordamchiShell.scheduleNotifications(scheduled.slice(0, 120)); } catch (e) {}
  }

  /* Ochiq oynada har 25 soniyada tekshiruv (Web va ochiq qobiq uchun;
     agar native scheduler uxlab qolmagan bo'lsa tag dublikatni bosib ketadi) */
  function tickAllReminders() {
    var prefs = loadPrefs();
    if (!prefs.enabled) return;
    /* Agar native scheduler (APK AlarmManager / DEB Electron main) mavjud bo'lsa,
       native jarayon o'zi aniq soniyada chiqaradi — ikki marta chiqmasligi uchun
       faqat native scheduler YO'Q muhitlarda (veb) JS timer otadi. */
    if (window.YordamchiShell && typeof YordamchiShell.scheduleNotifications === 'function') {
      return;
    }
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
        title: tr.title,
        body: tr.body,
        route: tr.route,
        tag: 'yr-' + tr.uid
      });
    });
    if (changed) saveSentMap(sent);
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
    syncAllReminders();
    warmCachesAndSync();
    _unifiedTimer = setInterval(function () {
      tickAllReminders();
    }, 25000);
    /* Har 30 daqiqada 48 soatlik navbatni yangilab turamiz */
    setInterval(syncAllReminders, 30 * 60 * 1000);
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
    if (!active.length) return 'Yoqilgan · Bo\'lim tanlanmagan';
    if (active.length === 5) return 'Barcha bo\'limlarda faol';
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
    unreadCount: unreadCount,
    prefs: loadPrefs,
    savePrefs: savePrefs,
    sendNative: sendNative,
    syncKunReminders: syncAllReminders,
    syncAllReminders: syncAllReminders,
    subText: notifySubText,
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
