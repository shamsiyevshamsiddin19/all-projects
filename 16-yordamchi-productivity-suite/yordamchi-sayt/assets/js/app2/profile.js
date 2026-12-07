/* Bosh sahifa.
   Tuzilishi: halqali ko'rsatkichlar -> bugungi darslar -> faollik heatmap'i
   (oxirgi bir yil) -> kunlik statistika.
   Maqsadlarning to'liq boshqaruvi alohida "goals" bo'limida. */
(function () {
  'use strict';

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }

  
  App.view('profile', {
    nav: 'profile',
    render: function (page) {
      page.innerHTML =
        /* Yuqori qator: oddiy "< Profil" sarlavhasi. Salomlashuv, qo'ng'iroq
           va Sozlamalar tugmasi ataylab olib tashlandi — quyosh/namoz
           ma'lumoti endi alohida "Kun vaqtlari" sahifasida. */
        '<div class="h-top prof-top">' +
          '<button class="prof-back" data-act="goBack" data-arg=\'{"v":"home"}\' aria-label="Orqaga">' +
            '<span data-icon="arrowLeft" data-icon-size="20"></span>' +
          '</button>' +
          '<h1 class="prof-title">Profil</h1>' +
          '<button class="prof-now" data-act="go" data-arg=\'{"v":"vaqtlar"}\'>Kun vaqtlari</button>' +
        '</div>' +
        '<div class="rings" id="h-rings"></div>' +
        '<div id="h-lessons"></div>' +
        '<div class="hm-card">' +
          '<div class="hm-head">' +
            '<div class="hm-title"><b id="hm-total">0</b> <span id="hm-period">faollik</span></div>' +
            '<div class="hm-stats"><span>Faol kunlar: <b id="hm-days">0</b></span>' +
            '<span>Eng uzun seriya: <b id="hm-streak">0</b></span></div>' +
          '</div>' +
          '<div class="hm-nav">' +
            '<button class="hm-arrow" data-act="hmBack" aria-label="Oldingi">' +
            '<span data-icon="arrowLeft" data-icon-size="15"></span></button>' +
            '<span class="hm-range" id="hm-range"></span>' +
            '<button class="hm-arrow" data-act="hmFwd" aria-label="Keyingi" id="hm-fwd">' +
            '<span data-icon="arrowLeft" data-icon-size="15" style="transform:rotate(180deg)"></span></button>' +
          '</div>' +
          '<div class="hm-wrap" id="hm-wrap"></div>' +
        '</div>' +
        '<div id="h-widget"></div>';

      App.icons(page);
      renderLessons();
      renderHeatmap();
      renderDailyWidget();
      bindResize();

      var g = (window.Goals && Goals.data && Goals.data.loaded) ? Goals.stats() : { done: 0, total: 0, pct: 0 };
      renderRings(g);
      if (window.Goals && !Goals.data.loaded) {
        Goals.load().then(function () { renderRings(Goals.stats()); }).catch(function () {});
      }
    },
    leave: function () { unbindResize(); }
  });

  /* ---------- Halqali ko'rsatkichlar ----------
     MAQSAD — yorug' ko'k halqa: tashqarisida nurlanuvchi yoy, ichida mayda
     tishlar, o'rtasida esa markazdan chiqadigan to'ldirilgan sektor.
     KETMA-KET — oddiy qalin halqa, uchlari yumaloq; o'rtasida FOIZ EMAS,
     nechanchi kunligi yoziladi. */

  /* pct ga mos sektor (markazdan chiqadigan "tilim"). */
  function wedgePath(pct, R) {
    var p = Math.max(0, Math.min(100, pct));
    if (p <= 0) return '';
    if (p >= 100) {
      return 'M50 ' + (50 - R) + 'A' + R + ' ' + R + ' 0 1 1 49.99 ' + (50 - R) + 'Z';
    }
    var a = p / 100 * 2 * Math.PI;
    var x = 50 + R * Math.sin(a), y = 50 - R * Math.cos(a);
    return 'M50 50L50 ' + (50 - R) + 'A' + R + ' ' + R + ' 0 ' + (p > 50 ? 1 : 0) + ' 1 ' +
      x.toFixed(2) + ' ' + y.toFixed(2) + 'Z';
  }

  function goalRingSvg(pct) {
    var TR = 36, TLEN = 5, N = 60;              // tishlar
    var ticks = '';
    for (var i = 0; i < N; i++) {
      var rad = ((i / N) * 360 - 90) * Math.PI / 180;
      var co = Math.cos(rad), si = Math.sin(rad);
      ticks += '<line class="gl-tk" x1="' + (50 + co * TR).toFixed(2) + '" y1="' + (50 + si * TR).toFixed(2) +
        '" x2="' + (50 + co * (TR - TLEN)).toFixed(2) + '" y2="' + (50 + si * (TR - TLEN)).toFixed(2) + '"></line>';
    }
    var r = 45, c = 2 * Math.PI * r;
    var on = Math.max(0, Math.min(100, pct)) / 100 * c;
    var w = wedgePath(pct, 28);
    return '<svg viewBox="0 0 100 100" class="gl-ring" style="transform:none">' +
      (w ? '<path class="gl-pie" d="' + w + '"></path>' : '') +
      ticks +
      '<circle class="gl-bg" cx="50" cy="50" r="' + r + '" fill="none"></circle>' +
      (on > 0 ? '<circle class="gl-on" cx="50" cy="50" r="' + r + '" fill="none"' +
        ' stroke-dasharray="' + on.toFixed(2) + ' ' + c.toFixed(2) + '"' +
        ' transform="rotate(-90 50 50)"></circle>' : '') +
      '</svg>';
  }

  function streakRingSvg(pct) {
    var r = 42, c = 2 * Math.PI * r;
    var on = Math.max(0, Math.min(100, pct)) / 100 * c;
    return '<svg viewBox="0 0 100 100" class="sk-ring" style="transform:none">' +
      '<circle class="sk-bg" cx="50" cy="50" r="' + r + '" fill="none"></circle>' +
      (on > 0 ? '<circle class="sk-on" cx="50" cy="50" r="' + r + '" fill="none" stroke-linecap="round"' +
        ' stroke-dasharray="' + on.toFixed(2) + ' ' + c.toFixed(2) + '"' +
        ' transform="rotate(-90 50 50)"></circle>' : '') +
      '</svg>';
  }

  function renderRings(g) {
    var box = App.el('h-rings'); if (!box) return;
    var streak = (window.Activity && Activity.streak) ? Activity.streak() : 0;
    // Seriya halqasi 30 kunlik maqsadga nisbatan to'ladi
    var sPct = Math.min(100, Math.round((streak / 30) * 100));
    box.innerHTML =
      '<div class="ring-card">' +
        '<div class="ring ring-goal">' + goalRingSvg(g.pct) +
          '<div class="ring-mid">' + g.pct + '%</div></div>' +
        '<div class="ring-lb"><b>' + g.done + '/' + g.total + '</b><span>Maqsad</span></div>' +
      '</div>' +
      '<div class="ring-card">' +
        '<div class="ring ring-streak">' + streakRingSvg(sPct) +
          '<div class="ring-mid ring-days"><b>' + (streak || 0) + '</b><span>kun</span></div></div>' +
        '<div class="ring-lb"><b>Ketma-ket</b><span>' +
          (streak ? '30 kundan' : 'Boshlang') + '</span></div>' +
      '</div>';
  }

  /* ---------- Bugungi darslar ---------- */
  function nowMins() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function toMins(t) { var p = String(t || '').split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }

  function renderLessons() {
    var box = App.el('h-lessons'); if (!box) return;
    if (!window.Kun || !Kun.dayLessons) { box.innerHTML = ''; return; }
    var list = [];
    try { list = Kun.dayLessons(); } catch (e) { list = []; }
    if (!list.length) { box.innerHTML = ''; return; }

    var n = nowMins();
    box.innerHTML =
      '<div class="hsec"><h2>Bugungi reja</h2>' +
      '<button class="lnk" data-act="go" data-arg=\'{"v":"kun"}\'>Kun hisobi</button></div>' +
      list.map(function (l) {
        var live = n >= toMins(l.start) && n < toMins(l.end);
        var past = n >= toMins(l.end);
        return '<div class="les' + (live ? ' now' : '') + (past ? ' past' : '') + (l.done ? ' done' : '') + '">' +
          '<div class="les-t">' + App.esc(l.start) + '<br>' + App.esc(l.end) + '</div>' +
          '<div class="les-bar" style="background:' + (l.color || 'var(--accent)') + '"></div>' +
          '<div class="les-m"><b>' + App.esc(l.subject) + '</b>' +
          '<span>' + App.esc(l.room || '') + (live ? ' · hozir' : '') + '</span></div>' +
          '</div>';
      }).join('');
  }

  /* Nechta oy ORQAGA surilgan (0 = joriy oygacha) — eski tarixni ko'rish uchun. */
  var HM_OFFSET = 0;
  // Qadam — ko'rinayotgan oyna kengligiga teng (telefonda 6, desktopda 12)
  App.actions.hmBack = function () { HM_OFFSET += monthsToShow(); renderHeatmap(); };
  App.actions.hmFwd = function () {
    HM_OFFSET = Math.max(0, HM_OFFSET - monthsToShow());
    renderHeatmap();
  };

  /* Ekran o'lchami o'zgarganda qator soni ham o'zgaradi — qayta chizamiz. */
  var RESIZE_T = null;
  function onResize() {
    clearTimeout(RESIZE_T);
    RESIZE_T = setTimeout(function () { if (App.el('hm-wrap')) renderHeatmap(); }, 200);
  }
  function bindResize() { window.addEventListener('resize', onResize); }
  function unbindResize() { window.removeEventListener('resize', onResize); clearTimeout(RESIZE_T); }

  /* Bo'shliqlar tor ekranda kichikroq — shu hisobga kataklar kattaroq chiqadi.
     (`.hm-row` gap'i CSS'da ham shu qiymatlarga mos bo'lishi kerak.) */
  function gaps() {
    var narrow = (window.innerWidth || 1024) < 700;
    return { cell: narrow ? 2 : 3, month: narrow ? 4 : 6 };
  }

  /* Nechta oy ko'rsatiladi.
     Telefonda 6 oy — bu ekranga TO'LIQ sig'adi, ya'ni na siljitish, na
     karusel kerak (foydalanuvchi so'rovi). Kengroq ekranda 12 oy.
     Eski oylarni ko'rish uchun tepadagi ← → strelkalari bor — ular
     ko'rinayotgan oyna qadamiga teng suradi. */
  function monthsToShow() {
    var w = window.innerWidth || 1024;
    return w < 700 ? 6 : 12;
  }

  /* ---------- Faollik heatmap: bitta qator (LeetCode uslubi) ----------
     Oylar ALOHIDA bloklar — oralarida bo'shliq, oy nomi blok ostida.
     Katak o'lchami JS'da hisoblanadi (CSS `1fr` emas): ko'rsatilayotgan
     oylar soni mavjud enga qarab tanlangani uchun hammasi doim sig'adi.

     Katak RANGI Boostday kunlik vazifalar foizidan (`Activity.dailyStats`)
     keladi — "faol kunmi" (streak/umumiy son) esa hamon eski
     `activity_days_v1`dan (istalgan bo'limdagi ish, Boostday'ga bog'liq
     emas). Ikkalasi ATAYLAB alohida: rang darajasi FAQAT foydalanuvchi
     so'ragan "vazifalar necha % bajarildi" ma'nosini bersin. */
  function renderHeatmap() {
    var wrap = App.el('hm-wrap'); if (!wrap) return;
    Activity.dailyStats().then(function (statsMap) {
      if (App.el('hm-wrap')) paintHeatmap(statsMap || {});
    });
  }

  /* 0-70% orasi rang bermaydi (yopiq/neytral), 50% dan boshlab 4 daraja:
       50-69%  — miltillovchi ko'k (e'tibor tortish uchun)
       70-79%  — ko'kimtir (och ko'k)
       80-99%  — ko'k
       100%    — ko'm-ko'k (eng to'q) */
  function heatLevel(pct) {
    if (pct >= 100) return 4;
    if (pct >= 80) return 3;
    if (pct >= 70) return 2;
    if (pct >= 50) return 1;
    return 0;
  }

  function paintHeatmap(statsMap) {
    var wrap = App.el('hm-wrap'); if (!wrap) return;
    var set = {};
    try {
      (JSON.parse(ls('activity_days_v1', '[]')) || []).forEach(function (d) { set[d] = true; });
    } catch (e) {}

    function key(d) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
             String(d.getDate()).padStart(2, '0');
    }

    var MON = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var todayKey = key(today);

    // Ko'rsatiladigan oylar: joriy oy oxirgi bo'ladi
    var SHOW = monthsToShow();
    var months = [];
    for (var m = SHOW - 1; m >= 0; m--) {
      var d = new Date(today.getFullYear(), today.getMonth() - m - HM_OFFSET, 1);
      months.push({ y: d.getFullYear(), m: d.getMonth() });
    }

    /* Oy necha ustunga (haftaga) bo'linadi */
    function colsOf(mo) {
      var first = new Date(mo.y, mo.m, 1);
      var last = new Date(mo.y, mo.m + 1, 0);
      return Math.ceil((first.getDay() + last.getDate()) / 7);
    }

    /* Katak o'lchami — mavjud enni ANIQ formula bilan bo'lamiz. Umumiy en:
         cell*totalCols + cellGap*(totalCols - oylarSoni) + monthGap*(oylar-1)
       (har oy ichida `cols-1` ta katak oralig'i bor). Taxminiy bo'lish
       o'nlab piksel behuda ketkazardi — katak allaqachon kichkina bo'lgani
       uchun har piksel muhim. Oylar soni ekranga qarab tanlangani uchun
       natija DOIM sig'adi: siljitish/karusel yo'q. */
    var G = gaps();
    var CELL_GAP = G.cell, MONTH_GAP = G.month;
    var n = months.length;
    var totalCols = months.reduce(function (a, mo) { return a + colsOf(mo); }, 0);
    var w = wrap.clientWidth;
    var cell = Math.floor((w - CELL_GAP * (totalCols - n) - MONTH_GAP * (n - 1)) / totalCols);
    if (!isFinite(cell) || cell < 6) cell = 6;   // o'qib bo'ladigan eng kichik
    if (cell > 26) cell = 26;                    // keng ekranda cho'zilmasin

    /* Birinchi chizishda sahifa hali joylashmagan bo'lishi mumkin — o'shanda
       `clientWidth` haqiqiy kenglikni bermaydi va katak keraksiz kichik
       chiqadi. Shubhali bo'lsa keyingi kadrda qayta chizamiz. */
    if (w < 80) { setTimeout(renderHeatmap, 60); }

    function monthHtml(mo) {
      var first = new Date(mo.y, mo.m, 1);
      var last = new Date(mo.y, mo.m + 1, 0);
      var cols = colsOf(mo);

      // Ustun × qator kataklari; oyga tegishli bo'lmagan katak bo'sh
      var cells = [];
      for (var c = 0; c < cols; c++) {
        for (var r = 0; r < 7; r++) {
          var dayNum = c * 7 + r - first.getDay() + 1;
          if (dayNum < 1 || dayNum > last.getDate()) { cells.push(null); continue; }
          cells.push(new Date(mo.y, mo.m, dayNum));
        }
      }

      var inner = cells.map(function (d) {
        if (!d) return '<i class="pad"></i>';
        var k = key(d);
        if (d > today) return '<i class="fut"></i>';
        var st = statsMap[k];
        var pct = st ? st.percent : 0;
        var lvl = heatLevel(pct);
        var cls = [];
        if (k === todayKey) cls.push('now');
        if (lvl === 1) cls.push('blink');
        var title = st && st.total
          ? k + ' — ' + pct + '% (' + st.completed + '/' + st.total + ')'
          : k;
        return '<i data-l="' + lvl + '"' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') +
               ' title="' + App.esc(title) + '" style="cursor:pointer" data-act="go" data-arg=\'' + App.arg({ v: 'tarix_day', p: { date: k } }) + '\'></i>';
      }).join('');

      return '<div class="hm-mo">' +
             '<div class="hm-mo-grid" style="gap:' + CELL_GAP + 'px;' +
             'grid-template-columns:repeat(' + cols + ',' + cell + 'px);' +
             'grid-template-rows:repeat(7,' + cell + 'px)">' +
             inner + '</div>' +
             '<div class="hm-mo-lb">' + MON[mo.m] + '</div></div>';
    }

    // Bitta qator, to'liq sig'adi — siljitish yo'q
    wrap.innerHTML = '<div class="hm-row" id="hm-row" style="gap:' + MONTH_GAP + 'px">' +
                     months.map(monthHtml).join('') + '</div>';

    // Statistika — KO'RSATILAYOTGAN oylar oralig'i bo'yicha
    var active = 0, streak = 0, best = 0;
    var from = new Date(months[0].y, months[0].m, 1);
    for (var d2 = new Date(from); d2 <= today; d2.setDate(d2.getDate() + 1)) {
      if (set[key(d2)]) { active++; streak++; if (streak > best) best = streak; }
      else { streak = 0; }
    }

    App.el('hm-total').textContent = active;
    App.el('hm-days').textContent = active;
    App.el('hm-streak').textContent = best;
    // Sarlavha ko'rsatilayotgan davrga mos bo'lsin ("oxirgi bir yilda" emas)
    var lbl = App.el('hm-period');
    if (lbl) lbl.textContent = 'faollik — oxirgi ' + SHOW + ' oyda';
    App.el('hm-range').textContent = MON[months[0].m] + ' ' + months[0].y + ' — ' +
      MON[months[months.length - 1].m] + ' ' + months[months.length - 1].y;
    var fw = App.el('hm-fwd');
    if (fw) {
      fw.style.opacity = HM_OFFSET === 0 ? '0.3' : '1';
      fw.style.pointerEvents = HM_OFFSET === 0 ? 'none' : 'auto';
    }
  }

  /* ---------- Kunlik statistika ----------
     MUHIM: raqamlar boshqa modullarning OMMAVIY API'sidan olinadi
     (BoostDay.dayGroups) — localStorage'ni to'g'ridan-to'g'ri o'qish
     EMAS. Ilgari shu yerda `boost_tasks_v1`/`kun_log_v1`/`sport_data_v1`
     kabi MAVJUD BO'LMAGAN kalitlar o'qilgani uchun hamma ko'rsatkich doim
     0 bo'lib turardi. */
  function renderDailyWidget() {
    var box = App.el('h-widget'); if (!box) return;

    box.innerHTML = '<div class="hsec" style="margin-top:24px"><h2>Kunlik statistika</h2></div>' +
      '<div class="load-wrap"><div class="spinner"></div></div>';

    var d = new Date();
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var dayOfWeek = d.getDay();

    var boot = [];
    // Faqat Boostday kerak — vidjet endi sport ma'lumotini ishlatmaydi
    if (window.BoostDay) boot.push(window.BoostDay.ensureLoaded());

    /* Bitta halqa. Tuzilishi ATAYLAB bir xil — telefonda ham, kompyuterda
       ham AYNI markup ishlatiladi, farqni faqat CSS qiladi:
         telefon  — halqa tepada, nomi ostida (markazlangan)
         kompyuter — halqa nom bilan BIR QATORDA (chapda), ostida vazifalar
       Ilgari halqa matn ustida "yolg'iz" suzib turardi va ustunlar turli
       balandlikda tugab, o'ng tomon tarqoq ko'rinardi. */
    /* O'lcham ATAYLAB berilmaydi — SVG normallashtirilgan 100 birlikli
       viewBox'da chiziladi va HAQIQIY o'lchamni CSS beradi. Shu sabab bir
       xil markup telefonda katta (54px), kompyuterda ixcham (44px) halqa
       bo'lib chiqadi va nom uchun joy qoladi (ilgari o'lcham inline
       yozilgani uchun kompyuterda nom qisqarib ketardi). */
    /* ---------- UMUMIY KUN: tishli halqa ----------
       Tashqarisida silliq yoy (bajarilgan ulush), ichida mayda tishlar —
       tishlarning bajarilgan qismi oq, qolgani xira. Markazda foiz.
       Hamma narsa 100 birlikli viewBox'da chiziladi, haqiqiy o'lchamni
       CSS beradi (telefon/kompyuterda bir xil markup). */
    function tickRingSvg(pct, ticks) {
      var N = ticks || 72;
      var R = 41, LEN = 8;                      // tishning tashqi radiusi va uzunligi
      var on = Math.max(0, Math.min(100, pct)) / 100;
      var out = '';
      for (var i = 0; i < N; i++) {
        var rad = ((i / N) * 360 - 90) * Math.PI / 180;
        var co = Math.cos(rad), si = Math.sin(rad);
        out += '<line class="tk' + ((i + 0.5) / N <= on ? ' on' : '') + '"' +
          ' x1="' + (50 + co * R).toFixed(2) + '" y1="' + (50 + si * R).toFixed(2) + '"' +
          ' x2="' + (50 + co * (R - LEN)).toFixed(2) + '" y2="' + (50 + si * (R - LEN)).toFixed(2) + '"></line>';
      }
      var r = 47, c = 2 * Math.PI * r;
      /* `transform:none` — umumiy `.wd-ring-svg svg` qoidasi SVG ni -90°
         buradi, bu yerda esa burchaklar allaqachon tepadan boshlanadi. */
      /* 0% da yoy UMUMAN chizilmaydi: `stroke-linecap:round` nol uzunlikdagi
         chiziqni ham nuqta qilib ko'rsatardi va halqa tepasida "chang" qolardi. */
      return '<svg viewBox="0 0 100 100" class="tick-ring" style="transform:none">' +
        '<circle class="tr-bg" cx="50" cy="50" r="' + r + '" fill="none"></circle>' +
        (on > 0 ? '<circle class="tr-on" cx="50" cy="50" r="' + r + '" fill="none"' +
          ' stroke-dasharray="' + (on * c).toFixed(2) + ' ' + c.toFixed(2) + '"' +
          ' transform="rotate(-90 50 50)"></circle>' : '') +
        out + '</svg>';
    }

    function dayRing(pct, label, valLabel) {
      return '<div class="wd-ring wd-day">' +
        '<div class="wd-head">' +
          '<div class="wd-ring-svg">' + tickRingSvg(pct) +
            '<div class="wd-ring-mid">' + pct + '%</div>' +
          '</div>' +
          '<div class="wd-meta">' +
            '<div class="wd-lbl">' + App.esc(label) + '</div>' +
            '<div class="wd-val">' + App.esc(valLabel) + '</div>' +
          '</div>' +
        '</div></div>';
    }

    /* ---------- BO'LIMLAR: qadamli chiziq ----------
       Har bir vazifa — chiziqdagi bitta tugun. Bajarilgani yonib turadi,
       to'ldirilgan qism oxirida foiz yozuvi "bayroqcha" bo'lib turadi.
       Rang ATAYLAB bitta — tizimning oq rangi. */
    function stepBar(p) {
      var total = p.total || 0, done = p.done || 0;
      var pct = total ? Math.round((done / total) * 100) : 0;
      var items = (p.items && p.items.length) ? p.items : null;

      /* Tugunlar soni vazifalar soniga teng. Vazifa ko'p bo'lsa
         tugunlar qalashib ketadi — 12 tadan ko'pi chizilmaydi,
         chiziqning o'zi va foiz yetarli ma'lumot beradi. */
      var N = (total && total <= 12) ? total : 0;
      var nodes = '';
      /* Tugun o'z "bo'lagi"ning O'RTASIDA turadi: shunda to'ldirilgan
         chiziq (done/total) bajarilgan oxirgi tugundan sal o'tib to'xtaydi
         va ostidagi nom ham aynan tugun tagiga tushadi. */
      for (var i = 0; i < N; i++) {
        var left = ((i + 0.5) / N) * 100;
        nodes += '<i class="st-node' + (i < done ? ' on' : '') +
          '" style="left:' + left.toFixed(3) + '%"></i>';
      }

      /* Tugun ostida VAZIFA NOMI emas, oddiy raqam turadi: nomlar uzun
         bo'lgani uchun qisqarib ketardi va baribir o'qib bo'lmasdi.
         To'liq nom hover/uzoq bosishda `title` da chiqadi. */
      var labels = '';
      if (N) {
        labels = '<div class="st-labels">';
        for (var k = 0; k < N; k++) {
          var t = items && items[k];
          var txt = t ? App.normTaskName(t.text) : '';
          labels += '<span class="st-lb' + (k < done ? ' on' : '') + '"' +
            (txt ? ' title="' + App.esc(txt) + '"' : '') + '>' + (k + 1) + '</span>';
        }
        labels += '</div>';
      }

      return '<div class="st-wrap"' +
          (p.go ? ' data-act="go" data-arg=\'' + App.arg(p.go) + '\'' : '') + '>' +
        '<div class="st-top">' +
          '<b>' + App.esc(p.name) + '</b>' +
          '<span>' + done + '/' + total + '</span>' +
        '</div>' +
        '<div class="st-track">' +
          '<i class="st-fill" style="width:' + pct + '%"></i>' +
          nodes +
          '<i class="st-cursor" style="left:' + pct + '%;--st-sh:' +
            (pct < 8 ? '0' : pct > 92 ? '-100%' : '-50%') + '"><b>' + pct + '%</b></i>' +
        '</div>' +
        labels +
        '</div>';
    }

    /* Tepada bitta katta UMUMIY halqa, ostida har bir bo'lim uchun qadamli
       chiziq. Bo'limlar — botda kiritilgan GURUHLAR.
       ("Jadval" va yagona "Boostday" ko'rsatkichlari olib tashlangan: ular
       bir xil ishni ikki marta ko'rsatardi.) */

    function paint(parts) {
      var totalTasks = 0, doneTasks = 0;
      parts.forEach(function (p) { totalTasks += p.total; doneTasks += p.done; });
      var pct = function (a, b) { return b ? Math.round((a / b) * 100) : 0; };

      /* Bo'limlar endi halqa emas, QADAMLI CHIZIQ bilan ko'rsatiladi:
         bitta vazifa — bitta qadam, shuning uchun "nechtadan nechtasi"
         halqa yoyiga qaraganda ancha aniq o'qiladi. */
      var subs = parts.length
        ? parts.map(function (p) { return stepBar(p); }).join('')
        : '<p class="wd-empty">Botda reja kiritilmagan</p>';

      /* UMUMIY ko'rsatkich ikki ko'rinishda chiziladi, ikkalasi ham
         markupda turadi va kerakligini CSS tanlaydi:
           telefon   — katta halqa (`.wd-ring`), avvalgidek
           kompyuter — tepada butun kenglikdagi CHIZIQ (`.wd-line`);
                       shunda ustunlarga butun kenglik qoladi. */
      var allPct = pct(doneTasks, totalTasks);
      box.innerHTML =
        '<div class="hsec" style="margin-top:24px"><h2>Kunlik statistika</h2></div>' +
        '<div class="wd-card">' +
          '<div class="wd-main">' +
            /* KUNLIK ODATLAR halqasi (habits.js) — `wd-main` NING ICHIDA
               turadi, shuning uchun kompyuterda "Umumiy kun" qatori bilan
               yonma-yon joylashadi va ustma-ust tushmaydi. Odat bo'lmasa
               bo'sh qoladi va CSS uni butunlay yashiradi (`:empty`). */
            '<div id="hb-slot" class="hb-slot"></div>' +
            dayRing(allPct, 'Umumiy kun', doneTasks + ' / ' + totalTasks + ' vazifa') +
          '</div>' +
          '<div class="wd-sub steps">' + subs + '</div>' +
        '</div>';
      App.icons(box);
      paintHabitRing();
    }

    /* Odatlar halqasi MUSTAQIL yuklanadi — bot javobi kechiksa ham
       kunlik statistika kutib turmaydi. Yuklanmasa halqa umuman
       ko'rinmaydi (bo'sh joy qolmaydi). */
    function paintHabitRing() {
      var slot = App.el('hb-slot');
      if (!slot || !window.Habits) return;
      Habits.ensureLoaded().then(function (list) {
        var s = App.el('hb-slot'); if (!s) return;
        var st = Habits.stat(list);
        s.innerHTML = st.total ? Habits.ringHtml(st) : '';
        App.icons(s);
      }).catch(function () {});
    }
    window.Home = window.Home || {};
    window.Home.refreshHabits = paintHabitRing;

    Promise.all(boot).then(function () {
      var parts = [];

      /* FAQAT botda kiritilgan guruhlar. Alohida "Sport" halqasi ATAYLAB
         yo'q: foydalanuvchi mashqlarni doim bot orqali qo'shadi, shuning
         uchun ular allaqachon o'z guruhida sanaladi — ikkinchi halqa
         qo'shilsa bitta ish ikki joyda ko'rinardi. */
      if (window.BoostDay && BoostDay.dayGroups) {
        try {
          BoostDay.dayGroups(ymd, dayOfWeek).forEach(function (g) {
            /* Halqa bosilsa KUN HISOBIga o'tib, o'sha bo'limni ochiq holda
               ko'rsatamiz (ilgari umumiy Boostday ro'yxatiga olib borardi va
               foydalanuvchi kerakli bo'limni qaytadan qidirishi kerak edi). */
            if (g.total) parts.push({ name: g.name, total: g.total, done: g.done,
              color: g.color, go: { v: 'kun', p: { date: ymd, open: g.name } }, items: g.items });
          });
        } catch (e) {}
      }

      paint(parts);
    }).catch(function () { paint([]); });
  }

})();
