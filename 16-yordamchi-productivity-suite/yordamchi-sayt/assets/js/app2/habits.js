/* Kunlik odatlar — har kuni belgilangan VAQTDA takrorlanadigan shaxsiy ishlar.
 *
 * Masalan: 22:00 yuz yuvish, 23:00 tish yuvish, juft kunlari cho'milish.
 *
 * MA'LUMOT BOT BAZASIDA turadi (`/boost/api` proxysi orqali), chunki:
 *   - eslatmalarni ("1 soat qoldi", "vaqti bo'ldi") BOT yuboradi
 *   - kunlik Boostday xabariga ham BOT qo'shadi
 * Shu sabab ro'yxat bitta joyda — sayt va bot hech qachon ajralib qolmaydi.
 *
 * Profildagi "Kunlik statistika" panelining CHAP YUQORI burchagida
 * kichik halqa turadi (`Habits.ringHtml()`) —
 * bosilsa shu bo'lim ochiladi.
 */
(function () {
  'use strict';

  var H = { items: null, modes: null, loading: null };

  function cacheHabits(items) {
    if (!Array.isArray(items)) return;
    try { localStorage.setItem('habits_cache_v1', JSON.stringify(items)); } catch (_) {}
    if (window.Notify && Notify.syncAllReminders) Notify.syncAllReminders();
  }

  function call(action, payload) {
    return App.call('boost_' + action, payload || {}).then(function (j) {
      if (j && Array.isArray(j.habits)) cacheHabits(j.habits);
      return j;
    });
  }

  function load(force) {
    if (H.items && !force) return Promise.resolve(H.items);
    if (H.loading && !force) return H.loading;
    H.loading = call('habits_list').then(function (j) {
      H.items = j.habits || [];
      H.modes = j.modes || [];
      H.loading = null;
      return H.items;
    }).catch(function (e) {
      H.loading = null;
      throw e;
    });
    return H.loading;
  }

  /* Bugun bajarilishi kerak bo'lganlar */
  function todayItems(list) {
    return (list || H.items || []).filter(function (x) { return x.today; });
  }

  function stat(list) {
    var t = todayItems(list);
    var done = t.filter(function (x) { return x.done; }).length;
    return { done: done, total: t.length, pct: t.length ? Math.round((done / t.length) * 100) : 0 };
  }

  /* ---------- Profildagi kichik halqa ---------- */
  /* Halqa 100 birlikli viewBox'da chiziladi, haqiqiy o'lchamni CSS beradi.
     Yoy ko'k gradient bilan, uchida yorug' nuqta — bajarilgan ulush qayerda
     tugaganini bir qarashda ko'rsatadi. Gradient `id` si HAR SAFAR yangi:
     sahifada ikkinchi halqa paydo bo'lsa, birinchisining gradienti
     o'g'irlanib ketmasin. */
  var GRAD_N = 0;

  function ringHtml(st) {
    var stroke = 9;
    var r = (100 - stroke) / 2, c = 2 * Math.PI * r;
    var pct = Math.max(0, Math.min(100, st.pct));
    var on = pct / 100 * c;
    var gid = 'hbg' + (++GRAD_N);
    var ang = (pct / 100 * 360 - 90) * Math.PI / 180;
    var cx = 50 + Math.cos(ang) * r, cy = 50 + Math.sin(ang) * r;

    return '<button class="hb-ring" data-act="go" data-arg=\'' + App.arg({ v: 'habits' }) + '\'' +
      ' aria-label="Kunlik odatlar">' +
      '<span class="hb-ring-svg">' +
      '<svg viewBox="0 0 100 100" style="transform:none">' +
        '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#8E86FF"></stop>' +
          '<stop offset="1" stop-color="#4D49F8"></stop>' +
        '</linearGradient></defs>' +
        '<circle class="hb-tr" cx="50" cy="50" r="' + r + '" fill="none" stroke-width="' + stroke + '"></circle>' +
        '<circle class="hb-on" cx="50" cy="50" r="' + r + '" fill="none" stroke="url(#' + gid + ')"' +
          ' stroke-width="' + stroke + '" stroke-linecap="round"' +
          ' stroke-dasharray="' + on.toFixed(1) + ' ' + c.toFixed(1) + '"' +
          ' transform="rotate(-90 50 50)"></circle>' +
        (pct > 0 ? '<circle class="hb-cap" cx="' + cx.toFixed(2) + '" cy="' + cy.toFixed(2) +
          '" r="' + (stroke / 2).toFixed(1) + '"></circle>' : '') +
      '</svg>' +
      '<span class="hb-ring-mid">' + st.pct + '%</span></span>' +
      '<span class="hb-ring-lbl">Odatlar</span>' +
      '<span class="hb-ring-val">' + st.done + '/' + st.total + '</span>' +
      '</button>';
  }

  /* ---------- Ro'yxat sahifasi ---------- */
  var MODE_ORDER = ['everyday', 'odd', 'even', 'weekday', 'weekend'];
  var MODE_NAME = {
    everyday: 'Har kuni', odd: 'Toq kunlari', even: 'Juft kunlari',
    weekday: 'Ish kunlari', weekend: 'Dam olish kunlari',
    __other__: 'Boshqa'
  };

  App.view('habits', {
    nav: 'home',
    render: function (page, params) {
      var back = 'kun';
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: back }) + '\'>' +
        '<span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>Kunlik odatlar</h1>' +
        '<button class="icon-btn ghost" data-act="hbNew" aria-label="Qo\'shish">' +
        '<span data-icon="plus" data-icon-size="20"></span></button></div>' +
        '<div id="hb-body"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);
      paint(true);
    }
  });

  /* Bugungi odatlar — bosqichli chiziq.
     Oddiy to'ldirgich o'rniga: har bir odat chiziqda o'z tuguniga ega,
     tugun ostida esa odatning VAQTI turadi. Odatlar vazifalardan farqli
     ravishda ketma-ket bajarilmaydi, shuning uchun har bir tugun o'z
     `done` holatiga qarab yonadi, oldingilariga emas. */
  function stepBar(list) {
    var t = todayItems(list).slice().sort(function (a, b) {
      return String(a.time || '').localeCompare(String(b.time || ''));
    });
    var total = t.length;
    var done = t.filter(function (x) { return x.done; }).length;
    var pct = total ? Math.round((done / total) * 100) : 0;

    /* Tugun ko'p bo'lsa chiziq qalashib ketadi — 12 tadan ko'pi
       chizilmaydi, foiz va nisbat baribir ko'rinib turadi. */
    var N = (total && total <= 12) ? total : 0;
    var nodes = '', labels = '';
    for (var i = 0; i < N; i++) {
      var left = ((i + 0.5) / N) * 100;
      nodes += '<i class="st-node' + (t[i].done ? ' on' : '') +
        '" style="left:' + left.toFixed(3) + '%"></i>';
    }
    if (N) {
      labels = '<div class="st-labels">';
      for (var k = 0; k < N; k++) {
        labels += '<span class="st-lb' + (t[k].done ? ' on' : '') + '"' +
          ' title="' + App.esc(t[k].name || '') + '">' +
          App.esc(t[k].time || '') + '</span>';
      }
      labels += '</div>';
    }

    return '<div class="st-wrap">' +
      '<div class="st-top"><b>Bugun bajarildi</b><span>' + done + '/' + total + '</span></div>' +
      '<div class="st-track">' +
        '<i class="st-fill" style="width:' + pct + '%"></i>' + nodes +
        '<i class="st-cursor" style="left:' + pct + '%;--st-sh:' +
          (pct < 8 ? '0' : pct > 92 ? '-100%' : '-50%') + '"><b>' + pct + '%</b></i>' +
      '</div>' + labels +
      '</div>';
  }

  function paint(force) {
    load(force).then(function (list) {
      var box = App.el('hb-body'); if (!box) return;
      if (!list.length) {
        box.innerHTML = App.empty({
          icon: 'clock', title: 'Odat yo\'q',
          text: 'Tepadagi + tugmasi bilan qo\'shing. Masalan: 22:00 — yuzni yuvish.'
        });
        App.icons(box);
        return;
      }

      var html = '<div class="hb-top">' + stepBar(list) + '</div>';

      /* Ma'lum rejimlarga TUSHMAGAN odatlar ham chiqishi kerak.
         Ilgari ro'yxat faqat beshta rejim bo'yicha aylanardi: `week_mode`
         bo'sh yoki notanish bo'lsa (eski yozuv, qo'lda kiritilgan qiymat)
         odat ekranda UMUMAN ko'rinmasdi — o'chirib ham bo'lmasdi. */
      var known = {};
      MODE_ORDER.forEach(function (m) { known[m] = 1; });
      var groups = MODE_ORDER.slice();
      var hasOther = list.some(function (x) { return !known[x.week_mode]; });
      if (hasOther) groups.push('__other__');

      groups.forEach(function (m) {
        var group = m === '__other__'
          ? list.filter(function (x) { return !known[x.week_mode]; })
          : list.filter(function (x) { return x.week_mode === m; });
        if (!group.length) return;
        html += '<div class="list-label">' + App.esc(MODE_NAME[m] || m) + '</div>';
        html += group.map(function (h) {
          var off = !h.is_active;
          return '<div class="hb-row' + (h.done ? ' done' : '') + (off ? ' off' : '') + '">' +
            '<button class="hb-check" data-act="hbToggle" data-arg=\'' + App.arg({ id: h.id }) + '\'' +
            (h.today ? '' : ' disabled') + ' aria-label="Belgilash">' +
            (h.done ? '<span data-icon="check" data-icon-size="14"></span>' : '') + '</button>' +
            '<button class="hb-main" data-act="hbEdit" data-arg=\'' + App.arg({ id: h.id }) + '\'>' +
            '<span class="hb-t">' + App.esc(h.time) + '</span>' +
            '<span class="hb-n">' + App.esc(h.name) + '</span>' +
            (h.note ? '<span class="hb-note">' + App.esc(h.note) + '</span>' : '') +
            '<span class="hb-sub">' + App.esc(remindText(h.remind)) +
            (off ? ' · o\'chirilgan' : (h.today ? '' : ' · bugun emas')) + '</span>' +
            '</button></div>';
        }).join('');
      });

      box.innerHTML = html;
      App.icons(box);
    }).catch(function (e) {
      var box = App.el('hb-body'); if (!box) return;
      box.innerHTML = App.empty({ icon: 'alert', title: 'Yuklanmadi', text: e.message });
      App.icons(box);
    });
  }

  /* Bildirishnoma sozlamalari faqat Sozlamalar bo'limida boshqariladi. */
  window.PushUI = { repaint: function () {} };

  function remindText(remind) {
    var parts = String(remind || '').split(',').filter(Boolean);
    if (!parts.length) return 'Eslatmasiz';
    return parts.map(function (m) {
      m = parseInt(m, 10);
      return m >= 60 ? (m / 60) + ' soat' : m + ' daq';
    }).join(' · ') + ' oldin';
  }

  /* ---------- Qo'shish / tahrirlash ---------- */
  var REMIND_CHOICES = [60, 30, 15, 5];

  function formHtml(h) {
    h = h || {};
    var sel = String(h.remind || '60,30,15,5').split(',');
    return '<label class="field"><span>Nomi</span>' +
      '<input class="input" id="hb-name" placeholder="Masalan: Tishni yuvish" value="' +
      App.esc(h.name || '') + '"></label>' +
      '<div class="flex" style="gap:10px">' +
      '<label class="field" style="flex:1"><span>Vaqti</span>' +
      '<input class="input" type="time" id="hb-time" value="' + App.esc(h.time || '22:00') + '"></label>' +
      '<label class="field" style="flex:1.3"><span>Qaysi kunlar</span>' +
      '<select class="input" id="hb-mode">' +
      MODE_ORDER.map(function (m) {
        return '<option value="' + m + '"' + ((h.week_mode || 'everyday') === m ? ' selected' : '') +
          '>' + MODE_NAME[m] + '</option>';
      }).join('') + '</select></label></div>' +
      '<label class="field"><span>Izoh (ixtiyoriy)</span>' +
      '<input class="input" id="hb-note" placeholder="Masalan: maxsus krem surtish" value="' +
      App.esc(h.note || '') + '"></label>' +
      '<div class="list-label" style="margin-top:4px">Ogohlantirish (necha oldin)</div>' +
      '<div class="flex" id="hb-remind" style="gap:7px;flex-wrap:wrap;margin-bottom:14px">' +
      REMIND_CHOICES.map(function (m) {
        var on = sel.indexOf(String(m)) >= 0;
        return '<button type="button" class="chip-btn hb-rm' + (on ? ' active' : '') +
          '" data-m="' + m + '">' + (m >= 60 ? (m / 60) + ' soat' : m + ' daq') + '</button>';
      }).join('') + '</div>' +
      (h.id ? '<button class="btn sec" id="hb-del" style="margin-bottom:8px">O\'chirish</button>' : '') +
      '<button class="btn" id="hb-save">Saqlash</button>';
  }

  function openForm(h) {
    var sh = App.sheet(formHtml(h), { title: h && h.id ? 'Odatni tahrirlash' : 'Yangi odat' });
    App.icons(sh);

    sh.querySelectorAll('.hb-rm').forEach(function (b) {
      b.onclick = function () { b.classList.toggle('active'); };
    });

    sh.querySelector('#hb-save').onclick = function () {
      var name = sh.querySelector('#hb-name').value.trim();
      if (!name) return App.toast('Nomini kiriting');
      var remind = Array.prototype.slice.call(sh.querySelectorAll('.hb-rm.active'))
        .map(function (b) { return b.getAttribute('data-m'); }).join(',');
      call('habits_save', {
        id: (h && h.id) || 0, name: name,
        time: sh.querySelector('#hb-time').value || '22:00',
        week_mode: sh.querySelector('#hb-mode').value,
        note: sh.querySelector('#hb-note').value.trim(),
        remind: remind
      }).then(function (j) {
        H.items = j.habits || H.items;
        App.closeSheet(); App.toast('✅ Saqlandi'); paint(true);
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    };

    var del = sh.querySelector('#hb-del');
    if (del) del.onclick = function () {
      App.confirm('"' + h.name + '" o\'chirilsinmi?', function () {
        call('habits_delete', { id: h.id }).then(function (j) {
          H.items = j.habits || H.items;
          App.closeSheet(); App.toast('O\'chirildi'); paint(true);
        }).catch(function (e) { App.toast('⚠️ ' + e.message); });
      });
    };
  }

  App.actions.hbNew = function () { openForm(null); };
  App.actions.hbEdit = function (a) {
    var h = (H.items || []).find(function (x) { return String(x.id) === String(a.id); });
    if (h) openForm(h);
  };
  App.actions.hbToggle = function (a) {
    call('habits_toggle', { id: a.id }).then(function (j) {
      H.items = j.habits || H.items;
      paint(false);
      if (window.Home && Home.refreshHabits) Home.refreshHabits();
    }).catch(function (e) { App.toast('⚠️ ' + e.message); });
  };

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    setTimeout(function () { load(false).catch(function () {}); }, 2200);
  }

  window.Habits = {
    load: load, stat: stat, ringHtml: ringHtml,
    ensureLoaded: function () { return load(false); },
    /* Bugungi odatlar — qo'ng'iroq panelida ham shu ro'yxat ko'rinadi. */
    today: function (list) { return todayItems(list); },
    /* Tashqaridan belgilash (qo'ng'iroq paneli). Ro'yxatni yangilangan
       holida qaytaradi, shunda chaqiruvchi o'zini qayta chizadi. */
    toggle: function (id) {
      return call('habits_toggle', { id: id }).then(function (j) {
        if (j && j.habits) H.items = j.habits;
        return H.items;
      });
    },
    /* Tashqaridan odat qo'shish/yangilash — "Kun hisobi" dagi .md
       importi shu orqali ishlaydi. `id: 0` yangi odat ochadi.
       Ro'yxat javobdan yangilanadi: import tugagach ekran o'zi
       to'g'ri holatni ko'rsatadi. */
    save: function (h) {
      return call('habits_save', {
        id: (h && h.id) || 0,
        name: String((h && h.name) || '').trim(),
        time: (h && h.time) || '22:00',
        week_mode: (h && h.week_mode) || 'everyday',
        note: (h && h.note) || '',
        remind: h && h.remind === false ? false : true
      }).then(function (j) {
        if (j && j.habits) H.items = j.habits;
        return j;
      });
    }
  };
})();
