/* Mashqlar > Listening / Spelling — raqam/harf/so'z/ism/telefon/vaqt/sana/pul eshitib yozish (TTS orqali).
   Muhandislik yechimi:
   - Fisher-Yates Shuffle Bag (takrorlanmas sikl + qayta aralashtirish chegarasi himoyasi)
   - Xato qilingan savollarni 2-4 qadamdan keyin qayta kiritish (Adaptive Mistake Re-Queue)
   - Qatlamlangan (Stratified) raqam/vaqt/sana/pul generatorlari + 12 talik takrorlanish buferi
   - Sana to'liq yili bilan tabiiy talaffuzda (EN: "December 16th, 2024", RU: "шестнадцатое декабря 2024 года")
   - Reveal qulfi (readOnly) + Pauza/Davom (Space) + klaviatura boshqaruvi (Tab / Enter / Esc) */
(function () {
  'use strict';

  var CFG = {
    english: {
      title: 'Listening', ttsLang: 'en-US',
      topics: [
        { v: '1-10', n: 'Raqamlar (1-10)' }, { v: '1-100', n: 'Raqamlar (1-100)' }, { v: '100-2100', n: 'Raqamlar (100-2100)' },
        { v: 'az', n: 'Harflar (A-Z)' }, { v: 'vowels', n: 'Unli harflar' }, { v: 'words', n: "So'zlar" },
        { v: 'tel', n: 'Telefon raqam' }, { v: 'name', n: 'Ismlar' },
        { v: 'time', n: 'Vaqt (soat)' }, { v: 'date', n: 'Sanalar' }, { v: 'money', n: 'Pul summasi' }
      ],
      alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', vowels: 'AEIOU',
      words: ['schedule', 'necessary', 'definitely', 'knowledge', 'environment', 'experience', 'government', 'restaurant'],
      names: ['John', 'Mike', 'Sarah', 'Emily', 'Tom', 'David', 'Anna', 'Bob', 'Lisa', 'Alex', 'Mark', 'Kate'],
      cleanRe: /[^a-z0-9]/g,
      introName: 'Listen to the name', introTel: 'Listen to the phone number',
      phoneGen: function (rand) {
        var r = rand || Math.random;
        var p1 = '0' + Math.floor(10 + r() * 90);
        var p2 = Math.floor(1000 + r() * 9000);
        var p3 = Math.floor(1000 + r() * 9000);
        return p1 + ' ' + p2 + ' ' + p3;
      }
    },
    russian: {
      title: 'Аудирование', ttsLang: 'ru-RU',
      topics: [
        { v: '1-10', n: 'Числа (1-10)' }, { v: '1-100', n: 'Числа (1-100)' }, { v: '100-2100', n: 'Числа (100-2100)' },
        { v: 'az', n: 'Алфавит (А-Я)' }, { v: 'vowels', n: 'Гласные' }, { v: 'words', n: 'Слова' },
        { v: 'tel', n: 'Номер телефона' }, { v: 'name', n: 'Имена' },
        { v: 'time', n: 'Время (часы)' }, { v: 'date', n: 'Даты' }, { v: 'money', n: 'Сумма денег' }
      ],
      alphabet: 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', vowels: 'АЕЁИОУЫЭЮЯ',
      words: ['расписание', 'благодарность', 'удовольствие', 'предложение', 'путешествие', 'впечатление', 'образование', 'сотрудничество'],
      names: ['Александр', 'Дмитрий', 'Максим', 'Сергей', 'Андрей', 'Алексей', 'Артём', 'Илья', 'Кирилл', 'Михаил', 'Анна', 'Мария', 'Елена', 'Дарья', 'Алина', 'Ирина', 'Екатерина', 'Арина', 'Полина', 'Ольга'],
      cleanRe: /[^а-яё0-9]/g,
      introName: 'Послушайте имя', introTel: 'Номер телефона',
      phoneGen: function (rand) {
        var r = rand || Math.random;
        var codes = ['90', '91', '93', '94', '97', '99'];
        var code = codes[Math.floor(r() * codes.length)];
        var p1 = Math.floor(100 + r() * 900);
        var p2 = Math.floor(10 + r() * 90);
        var p3 = Math.floor(10 + r() * 90);
        return '998 ' + code + ' ' + p1 + ' ' + p2 + ' ' + p3;
      }
    }
  };

  /* ---------- Muhandislik randomlashtirish va tabiiy sana dvigateli ---------- */
  var EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  var RU_MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var RU_DAYS_ORD = ['',
    'первое', 'второе', 'третье', 'четвёртое', 'пятое', 'шестое', 'седьмое', 'восьмое', 'девятое', 'десятое',
    'одиннадцатое', 'двенадцатое', 'тринадцатое', 'четырнадцатое', 'пятнадцатое', 'шестнадцатое', 'семнадцатое',
    'восемнадцатое', 'девятнадцатое', 'двадцатое', 'двадцать первое', 'двадцать второе', 'двадцать третье',
    'двадцать четвёртое', 'двадцать пятое', 'двадцать шестое', 'двадцать седьмое', 'двадцать восьмое',
    'двадцать девятое', 'тридцатое', 'тридцать первое'
  ];

  function enOrdinal(day) {
    var mod100 = day % 100;
    if (mod100 >= 11 && mod100 <= 13) return day + 'th';
    var mod10 = day % 10;
    if (mod10 === 1) return day + 'st';
    if (mod10 === 2) return day + 'nd';
    if (mod10 === 3) return day + 'rd';
    return day + 'th';
  }

  function daysInMonth(month, year) {
    if (month === 2) {
      var leap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
      return leap ? 29 : 28;
    }
    if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
    return 31;
  }

  function formatSpokenDate(txt, lang) {
    var parts = String(txt || '').trim().split(/[./\-\s]+/).filter(Boolean);
    var dd = parseInt(parts[0], 10);
    var mo = parseInt(parts[1], 10);
    var yy = parts.length >= 3 ? parseInt(parts[2], 10) : NaN;
    if (isNaN(dd) || isNaN(mo) || mo < 1 || mo > 12 || dd < 1 || dd > 31) return String(txt || '');
    if (lang === 'russian') {
      var dayWord = RU_DAYS_ORD[dd] || String(dd);
      var monWord = RU_MONTHS_GEN[mo - 1];
      return !isNaN(yy) ? (dayWord + ' ' + monWord + ' ' + yy + ' года') : (dayWord + ' ' + monWord);
    }
    var enMon = EN_MONTHS[mo - 1];
    return !isNaN(yy) ? (enMon + ' ' + enOrdinal(dd) + ', ' + yy) : (enMon + ' ' + enOrdinal(dd));
  }

  function shuffleArray(arr, rand) {
    var r = rand || Math.random;
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function createSpellingEngine(randFn) {
    var rand = randFn || Math.random;
    var decks = {};     // key -> { bag: [], last: '', sig: '' }
    var recent = {};    // key -> last N generated values (anti-repeat buffer)
    var retryQ = {};    // key -> [{ item: '...', delay: 2..4 }]
    var bucketIdx = {}; // key -> stratified round-robin index

    function randInt(min, max) {
      return Math.floor(rand() * (max - min + 1)) + min;
    }

    function pickFromDeck(key, pool) {
      var clean = pool.map(String).filter(Boolean);
      if (!clean.length) return '';
      if (clean.length === 1) return clean[0];
      var sig = clean.join('\u0001');
      var d = decks[key];
      if (!d || d.sig !== sig) {
        d = decks[key] = { bag: [], last: d ? d.last : '', sig: sig };
      }
      if (!d.bag.length) {
        d.bag = shuffleArray(clean, rand);
        // Chegara himoyasi: yangi siklning birinchi elementi oldingi oxirgisi bilan bir xil bo'lmasin
        if (d.last && d.bag.length > 1 && d.bag[0] === d.last) {
          var swapIdx = randInt(1, d.bag.length - 1);
          var t = d.bag[0]; d.bag[0] = d.bag[swapIdx]; d.bag[swapIdx] = t;
        }
      }
      var picked = d.bag.shift();
      d.last = picked;
      return picked;
    }

    function pickUnique(key, genFn, bufferSize) {
      var buf = recent[key] || (recent[key] = []);
      var maxBuf = bufferSize || 12;
      var candidate = '';
      for (var tries = 0; tries < 24; tries++) {
        candidate = String(genFn());
        if (buf.indexOf(candidate) === -1) break;
      }
      buf.push(candidate);
      if (buf.length > maxBuf) buf.shift();
      return candidate;
    }

    function nextStratifiedBucket(key, count) {
      var idx = bucketIdx[key] || 0;
      bucketIdx[key] = (idx + 1) % count;
      return idx;
    }

    function scheduleRetry(key, item) {
      if (!item) return;
      var q = retryQ[key] || (retryQ[key] = []);
      for (var i = 0; i < q.length; i++) {
        if (q[i].item === item) return;
      }
      q.push({ item: String(item), delay: randInt(2, 4) });
    }

    function popDueRetry(key) {
      var q = retryQ[key];
      if (!q || !q.length) return null;
      for (var i = 0; i < q.length; i++) q[i].delay--;
      for (var j = 0; j < q.length; j++) {
        if (q[j].delay <= 0) {
          var due = q.splice(j, 1)[0];
          return due.item;
        }
      }
      return null;
    }

    function generate(lang, type, customItems) {
      var c = CFG[lang] || CFG.english;
      var key = lang + ':' + type;

      var retryItem = popDueRetry(key);
      if (retryItem) return retryItem;

      if (customItems && customItems.length) {
        return pickFromDeck(key + ':custom', customItems);
      }

      if (type === '1-10') {
        return pickFromDeck(key, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
      }
      if (type === 'az') {
        return pickFromDeck(key, c.alphabet.split(''));
      }
      if (type === 'vowels') {
        return pickFromDeck(key, c.vowels.split(''));
      }
      if (type === 'words') {
        return pickFromDeck(key, c.words);
      }
      if (type === 'name') {
        return pickFromDeck(key, c.names);
      }
      if (type === '1-100') {
        // 3 qatlam: chalkash juftliklar (13-19 / 30..90), oddiy ikki xonali, 1-100 to'liq
        var b100 = nextStratifiedBucket(key, 3);
        return pickUnique(key, function () {
          if (b100 === 0) {
            var tricky = [13, 14, 15, 16, 17, 18, 19, 30, 40, 50, 60, 70, 80, 90];
            return tricky[randInt(0, tricky.length - 1)];
          }
          if (b100 === 1) return randInt(21, 99);
          return randInt(1, 100);
        }, 14);
      }
      if (type === '100-2100') {
        // 4 qatlam: yuzliklar, o'rtasi nolli (1001-1099/2001-2099), yillar (1900-1999), mingliklar
        var b2k = nextStratifiedBucket(key, 4);
        return pickUnique(key, function () {
          if (b2k === 0) return randInt(100, 999);
          if (b2k === 1) return rand() < 0.5 ? randInt(1001, 1099) : randInt(2001, 2099);
          if (b2k === 2) return randInt(1900, 1999);
          return randInt(1100, 2100);
        }, 16);
      }
      if (type === 'tel') {
        return pickUnique(key, function () { return c.phoneGen(rand); }, 10);
      }
      if (type === 'time') {
        var mins = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
        return pickUnique(key, function () {
          var hh = randInt(0, 23);
          var mm = mins[randInt(0, mins.length - 1)];
          return ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2);
        }, 12);
      }
      if (type === 'date') {
        // To'liq kalendar sanasi: DD.MM.YYYY (1960..2029, kabisa yil hisobi bilan)
        var bDate = nextStratifiedBucket(key, 3);
        return pickUnique(key, function () {
          var yy = bDate === 0 ? randInt(1960, 1999) : (bDate === 1 ? randInt(2000, 2019) : randInt(2020, 2029));
          var mo = randInt(1, 12);
          var dd = randInt(1, daysInMonth(mo, yy));
          return ('0' + dd).slice(-2) + '.' + ('0' + mo).slice(-2) + '.' + yy;
        }, 14);
      }
      if (type === 'money') {
        // 4 xil miqyos: minglik, o'n minglik, yuz minglik, millionlik
        var bMon = nextStratifiedBucket(key, 4);
        return pickUnique(key, function () {
          if (bMon === 0) return randInt(1, 9) * 500 + (rand() < 0.5 ? 0 : 250);
          if (bMon === 1) return randInt(10, 95) * 1000;
          if (bMon === 2) return randInt(10, 95) * 10000;
          return randInt(10, 50) * 100000;
        }, 14);
      }
      return '1';
    }

    function reset(key) {
      if (key) { delete decks[key]; delete recent[key]; delete retryQ[key]; delete bucketIdx[key]; }
      else { decks = {}; recent = {}; retryQ = {}; bucketIdx = {}; }
    }

    return {
      generate: generate,
      scheduleRetry: scheduleRetry,
      reset: reset,
      shuffleArray: shuffleArray,
      formatSpokenDate: formatSpokenDate,
      daysInMonth: daysInMonth,
      enOrdinal: enOrdinal
    };
  }

  var engine = createSpellingEngine();
  if (typeof window !== 'undefined') {
    window.SpellingEngine = {
      create: createSpellingEngine,
      formatSpokenDate: formatSpokenDate,
      daysInMonth: daysInMonth,
      enOrdinal: enOrdinal,
      shuffleArray: shuffleArray
    };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      create: createSpellingEngine,
      formatSpokenDate: formatSpokenDate,
      daysInMonth: daysInMonth,
      enOrdinal: enOrdinal,
      shuffleArray: shuffleArray
    };
  }

  // Test muhitida App bo'lmasa faqat dvigatel eksport qilinadi
  if (typeof App === 'undefined') return;

  var SPEEDS = [0.7, 0.8, 1.0, 1.2, 1.4];
  var L = {
    lang: 'english', timer: 0, speed: 1, curr: '', cdInterval: null,
    alive: false, paused: false, timeouts: [], answered: false,
    history: [], streak: 0, okCount: 0, total: 0, timerLeft: 0
  };

  var ICON_PAUSE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="8" y1="5" x2="8" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/></svg>';
  var ICON_PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"><polygon points="7 5 19 12 7 19 7 5"/></svg>';

  /* ---------- Hayot sikli ---------- */
  function lsClearTimers() {
    L.timeouts.forEach(clearTimeout);
    L.timeouts = [];
    if (L.cdInterval) { clearInterval(L.cdInterval); L.cdInterval = null; }
  }
  function lsLater(fn, ms) {
    var id = setTimeout(function () {
      L.timeouts = L.timeouts.filter(function (x) { return x !== id; });
      if (L.alive && !L.paused) fn();
    }, ms);
    L.timeouts.push(id);
    return id;
  }
  function lsStop() {
    L.alive = false;
    L.paused = false;
    lsClearTimers();
    var orb = App.el('ls-speaker');
    if (orb) orb.classList.remove('playing', 'paused');
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  function lsUpdatePauseUI() {
    var btn = App.el('ls-pause');
    var orb = App.el('ls-speaker');
    var inp = App.el('ls-ans');
    var isRu = L.lang === 'russian';
    if (btn) {
      btn.classList.toggle('paused', L.paused);
      btn.innerHTML = (L.paused ? ICON_PLAY : ICON_PAUSE) +
        (L.paused ? (isRu ? 'Продолжить' : 'Davom') : (isRu ? 'Пауза' : 'Pauza')) +
        '<span class="ls-kbd">Space</span>';
    }
    if (orb) {
      orb.classList.toggle('paused', L.paused);
      if (L.paused) orb.classList.remove('playing');
    }
    if (inp && !L.answered) {
      inp.readOnly = L.paused;
      inp.classList.toggle('is-locked', L.paused);
    }
  }

  function lsTogglePause() {
    if (!L.alive) return;
    if (!L.paused) {
      L.paused = true;
      lsClearTimers();
      try { window.speechSynthesis.cancel(); } catch (e) {}
      lsUpdatePauseUI();
    } else {
      L.paused = false;
      lsUpdatePauseUI();
      if (L.answered) {
        lsNext();
      } else {
        var inp = App.el('ls-ans');
        if (inp) inp.focus();
        lsPlay();
      }
    }
  }

  function lsRenderLog() {
    var list = App.el('ls-log-list');
    var accEl = App.el('ls-log-acc');
    var stEl = App.el('ls-log-streak');
    if (!list) return;
    var isRu = L.lang === 'russian';
    if (!L.history.length) {
      list.innerHTML = '<div class="ls-log-empty">' + (isRu ? 'Слушайте и вводите ответ' : 'Eshitib javob yozing') + '</div>';
    } else {
      list.innerHTML = L.history.map(function (h) {
        return '<div class="ls-log-row">' +
          '<span class="ls-log-val ' + (h.ok ? 'ok' : 'err') + '">' + App.esc(h.val || '—') + '</span>' +
          (h.ok
            ? '<span class="ls-log-mark ok">✓</span>'
            : '<span class="ls-log-mark err">→ ' + App.esc(h.target) + '</span>') +
          '</div>';
      }).join('');
    }
    if (accEl) {
      accEl.textContent = L.total ? Math.round((L.okCount / L.total) * 100) + '%' : '—';
    }
    if (stEl) {
      stEl.textContent = L.streak + (isRu ? ' подряд' : ' ta ketma-ket');
    }
  }

  function lsRecord(val, ok) {
    if (L.answered) return;
    L.answered = true;
    L.total++;
    if (ok) { L.okCount++; L.streak++; }
    else {
      L.streak = 0;
      var type = App.el('ls-topic') ? App.el('ls-topic').value : '';
      if (type) engine.scheduleRetry(L.lang + ':' + type, L.curr);
    }
    L.history.unshift({ target: L.curr, val: val, ok: ok });
    if (L.history.length > 20) L.history.length = 20;
    lsRenderLog();
  }

  function lsLockReveal(el, text, cls) {
    if (!el) return;
    el.readOnly = true;
    el.classList.add('is-locked');
    el.classList.remove('is-ok', 'is-err');
    if (cls) el.classList.add(cls);
    if (text != null) el.value = text;
  }

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function customList(key) {
    var raw = ls('listening_' + key + '_' + L.lang, '').trim();
    if (!raw) return null;
    var items = raw.split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    return items.length ? items : null;
  }
  function customForTopic(type) {
    if (type === 'words') return customList('words');
    if (type === 'name') return customList('names');
    if (type === 'tel') return customList('phones');
    if (type === 'time') return customList('times');
    if (type === 'date') return customList('dates');
    if (type === 'money') return customList('money');
    return null;
  }

  /* ---------- Mashqlar hub ---------- */
  App.view('practice', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english';
      var backView = lang === 'russian' ? 'russian' : 'english';
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: backView }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>Mashqlar</h1></div>' +
        '<button class="list-row" data-act="go" data-arg=\'' + App.arg({ v: 'listening_practice', p: { lang: lang } }) + '\'>' +
        '<span class="li-ic yd-practice-icon" data-icon="headphones" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">' + CFG[lang].title + '</div><div class="li-sub">Eshitib yozish (TTS)</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +
        '<button class="list-row" data-act="go" data-arg=\'' + App.arg({ v: 'video_dictation', p: { lang: lang } }) + '\'>' +
        '<span class="li-ic yd-practice-icon" data-icon="video" data-icon-size="16"></span>' +
        '<div class="li-main"><div class="li-title">YouTube diktanti</div><div class="li-sub">Videoni eshitib, gapma-gap yozish</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>';
      App.icons(page);
    }
  });

  /* ---------- Global Space shortcut (faqat listening_practice ochiqligida) ---------- */
  var onDocKey = null;
  function attachKeyHandler() {
    detachKeyHandler();
    onDocKey = function (e) {
      if (!L.alive) return;
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      // Sozlamalar sheetidagi textarea/input ichida aralashmasin
      if (tag === 'textarea' || (e.target && e.target.id && e.target.id !== 'ls-ans' && tag === 'input')) return;
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        lsTogglePause();
      }
    };
    document.addEventListener('keydown', onDocKey);
  }
  function detachKeyHandler() {
    if (onDocKey) {
      document.removeEventListener('keydown', onDocKey);
      onDocKey = null;
    }
  }

  /* ---------- Listening / Spelling mashqi ---------- */
  App.view('listening_practice', {
    nav: 'languages',
    render: function (page, params) {
      L.lang = params.lang === 'russian' ? 'russian' : 'english';
      var c = CFG[L.lang];
      var savedTopic = ls('listening_topic_' + L.lang, c.topics[0].v);

      var backArg = params.from === 'listening_hub'
        ? App.arg({ v: 'listening_hub', p: { sec: L.lang === 'russian' ? 'ru_listening' : 'en_listening' } })
        : App.arg({ v: L.lang === 'russian' ? 'russian' : 'english' });

      var pageTitle = L.lang === 'russian' ? 'Письмо · Правописание' : 'Writing · Spelling';
      var isRu = L.lang === 'russian';
      var savedSpeed = parseFloat(ls('listening_speed_' + L.lang, '1')) || 1;
      if (SPEEDS.indexOf(savedSpeed) === -1) savedSpeed = 1;
      L.speed = savedSpeed;
      L.timer = 0;
      L.paused = false;
      L.history = []; L.streak = 0; L.okCount = 0; L.total = 0;

      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' + backArg + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>' + pageTitle + '</h1>' +
        '<button class="icon-btn ghost" data-act="lsSettings" aria-label="Sozlamalar"><span data-icon="settings" data-icon-size="18"></span></button></div>' +

        '<div class="ls-split">' +
          '<div class="ls-stage">' +
            '<div class="ls-toolbar">' +
              '<select class="ls-topic-sel" id="ls-topic" aria-label="Mavzu">' + c.topics.map(function (t) {
                return '<option value="' + t.v + '"' + (t.v === savedTopic ? ' selected' : '') + '>' + t.n + '</option>';
              }).join('') + '</select>' +
              '<span class="ls-sep"></span>' +
              '<div class="ls-pill-grp" id="ls-timer-pills">' +
                [0, 2000, 3000, 5000, 7000].map(function (t) {
                  return '<button class="ls-pill' + (t === 0 ? ' active' : '') + '" data-t="' + t + '">' + (t === 0 ? 'OFF' : (t / 1000) + 's') + '</button>';
                }).join('') +
              '</div>' +
              '<span class="ls-sep"></span>' +
              '<button class="ls-pill active ls-speed-btn" id="ls-speed-btn" title="' + (isRu ? 'Скорость речи' : 'Ovoz tezligi') + '">' + savedSpeed.toFixed(1) + 'x</button>' +
            '</div>' +

            '<div class="ls-center">' +
              '<button class="ls-orb" id="ls-speaker" aria-label="Ovozni eshitish">' +
                '<span class="ls-orb-ring"></span>' +
                '<span data-icon="volume" data-icon-size="28"></span>' +
                '<div class="ls-countdown" id="ls-cd"></div>' +
              '</button>' +
              '<input class="ls-zen-input" id="ls-ans" placeholder="" autocomplete="off" spellcheck="false">' +
            '</div>' +

            '<div class="ls-actions">' +
              '<button class="ls-act-btn" id="ls-pause">' + ICON_PAUSE + (isRu ? 'Пауза' : 'Pauza') + '<span class="ls-kbd">Space</span></button>' +
              '<button class="ls-act-btn" id="ls-reset"><span data-icon="refresh" data-icon-size="15"></span>' + (isRu ? 'Повтор' : 'Qayta') + '<span class="ls-kbd">Tab</span></button>' +
              '<button class="ls-act-btn primary" id="ls-next">' + (isRu ? 'Дальше' : 'Keyingisi') + '<span class="ls-kbd">Enter</span></button>' +
            '</div>' +
          '</div>' +

          '<aside class="ls-log">' +
            '<div class="ls-log-body">' +
              '<div class="ls-log-head">' +
                '<span>' + (isRu ? 'История сеанса' : 'Seans tarixi') + '</span>' +
                '<span class="ls-log-acc" id="ls-log-acc">—</span>' +
              '</div>' +
              '<div class="ls-log-list" id="ls-log-list"></div>' +
            '</div>' +
            '<div class="ls-log-foot">' +
              '<span>' + (isRu ? 'Серия' : 'Seriya') + '</span>' +
              '<span class="ls-log-streak" id="ls-log-streak">' + (isRu ? '0 подряд' : '0 ta ketma-ket') + '</span>' +
            '</div>' +
          '</aside>' +
        '</div>';
      App.icons(page);
      lsRenderLog();

      App.el('ls-topic').onchange = function () {
        localStorage.setItem('listening_topic_' + L.lang, this.value);
        L.paused = false;
        lsUpdatePauseUI();
        lsNext();
      };
      page.querySelectorAll('#ls-timer-pills .ls-pill').forEach(function (b) {
        b.onclick = function () {
          page.querySelectorAll('#ls-timer-pills .ls-pill').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active'); L.timer = +b.getAttribute('data-t');
          var inp = App.el('ls-ans'); if (inp) inp.focus();
        };
      });
      App.el('ls-speed-btn').onclick = function () {
        var idx = SPEEDS.indexOf(L.speed);
        L.speed = SPEEDS[(idx + 1) % SPEEDS.length];
        localStorage.setItem('listening_speed_' + L.lang, String(L.speed));
        this.textContent = L.speed.toFixed(1) + 'x';
        if (!L.paused) lsPlay();
      };
      App.el('ls-pause').onclick = lsTogglePause;
      App.el('ls-speaker').onclick = function () {
        if (L.paused) { lsTogglePause(); return; }
        lsPlay();
      };
      App.el('ls-next').onclick = function () {
        if (L.paused) { L.paused = false; lsUpdatePauseUI(); }
        lsNext();
      };
      App.el('ls-reset').onclick = function () {
        if (L.paused) { L.paused = false; lsUpdatePauseUI(); }
        if (L.answered) { lsNext(); return; }
        var inp = App.el('ls-ans');
        if (inp) { inp.readOnly = false; inp.value = ''; inp.classList.remove('is-ok', 'is-err', 'is-locked'); inp.focus(); }
        lsPlay();
      };
      App.el('ls-ans').oninput = function () {
        if (L.answered || L.paused) return;
        lsCheckInput(this);
      };
      App.el('ls-ans').onkeydown = function (e) {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          lsTogglePause();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (L.paused) { lsTogglePause(); return; }
          if (L.answered) { lsClearTimers(); lsNext(); return; }
          lsCheckForce(this);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          if (L.paused) { lsTogglePause(); return; }
          lsPlay();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (L.answered || L.paused) return;
          this.value = ''; this.classList.remove('is-ok', 'is-err');
          lsPlay();
        }
      };

      lsStop();
      L.alive = true;
      attachKeyHandler();
      lsNext();
    },
    leave: function () {
      detachKeyHandler();
      lsStop();
    }
  });

  App.actions.lsSettings = function () {
    var isRu = L.lang === 'russian';
    var fields = [
      { key: 'words', label: isRu ? 'Слова (через запятую или с новой строки)' : "So'zlar (vergul yoki yangi qatordan)", ph: isRu ? 'расписание, путешествие, опыт' : 'schedule, knowledge, restaurant' },
      { key: 'names', label: isRu ? 'Имена (формат: Имя, Имя)' : 'Ismlar (format: Ism, Ism)', ph: isRu ? 'Анна, Дмитрий, Максим' : 'John, Sarah, Michael' },
      { key: 'phones', label: isRu ? 'Номера телефонов (формат: 998 90 123 45 67)' : 'Telefon raqamlar (format: 90 123 45 67)', ph: isRu ? '998 90 123 45 67, 998 99 888 77 66' : '90 123 45 67, 99 888 77 66' },
      { key: 'times', label: isRu ? 'Время (формат ЧЧ:ММ)' : 'Vaqt / soat (format HH:MM)', ph: '08:45, 14:30, 19:15' },
      { key: 'dates', label: isRu ? 'Даты (формат ДД.ММ.ГГГГ)' : 'Sanalar (format DD.MM.YYYY)', ph: '16.12.2024, 04.07.1998, 25.03.2015' },
      { key: 'money', label: isRu ? 'Сумма денег (числа)' : 'Pul summasi (raqamlar)', ph: '15000, 45000, 250000' }
    ];
    var html = fields.map(function (f) {
      var val = ls('listening_' + f.key + '_' + L.lang, '');
      return '<label class="field"><span>' + App.esc(f.label) + '</span>' +
        '<textarea class="textarea" id="ls-set-' + f.key + '" rows="2" placeholder="' + App.esc(f.ph) + '">' + App.esc(val) + '</textarea></label>';
    }).join('') +
      '<button class="btn" id="ls-set-save">' + (isRu ? 'Сохранить' : 'Saqlash') + '</button>';
    var sh = App.sheet(html, { title: isRu ? 'Свои списки' : "Shaxsiy ro'yxatlar" });
    sh.querySelector('#ls-set-save').onclick = function () {
      fields.forEach(function (f) {
        var el = sh.querySelector('#ls-set-' + f.key);
        var clean = el ? el.value.split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean).join(', ') : '';
        localStorage.setItem('listening_' + f.key + '_' + L.lang, clean);
      });
      engine.reset();
      App.closeSheet();
      App.toast(isRu ? 'Сохранено' : 'Saqlandi');
      if (L.alive && !L.paused) lsNext();
    };
  };

  function lsNext() {
    var c = CFG[L.lang];
    lsClearTimers();
    var cd = App.el('ls-cd'); if (cd) { cd.classList.remove('active'); cd.textContent = ''; }

    var type = App.el('ls-topic') ? App.el('ls-topic').value : c.topics[0].v;
    L.curr = String(engine.generate(L.lang, type, customForTopic(type)));
    L.answered = false;
    var inp = App.el('ls-ans');
    if (inp) {
      inp.readOnly = false;
      inp.value = '';
      inp.classList.remove('is-ok', 'is-err', 'is-locked');
      inp.focus();
    }
    if (!L.paused) lsPlay();
  }

  function lsSpeak(text, rate, cb) {
    if (!L.alive || L.paused) return;
    var orb = App.el('ls-speaker');
    if (orb) orb.classList.add('playing');
    var u = new SpeechSynthesisUtterance(text);
    u.lang = CFG[L.lang].ttsLang; u.rate = rate;
    u.onend = u.onerror = function () {
      var o = App.el('ls-speaker');
      if (o) o.classList.remove('playing');
      if (L.alive && !L.paused && cb) cb();
    };
    window.speechSynthesis.speak(u);
  }

  function lsPlay() {
    if (!L.alive || L.paused) return;
    var c = CFG[L.lang];
    try { window.speechSynthesis.cancel(); } catch (e) {}
    lsClearTimers();
    var cd = App.el('ls-cd'); if (cd) { cd.classList.remove('active'); cd.textContent = ''; }

    var type = App.el('ls-topic') ? App.el('ls-topic').value : c.topics[0].v;
    var txt = L.curr;

    if (type === 'name') {
      lsSpeak(c.introName, 1, function () {
        lsLater(function () {
          lsSpeak(txt, L.speed, function () {
            lsLater(function () {
              var spelled = txt.split('').join(L.lang === 'russian' ? '. ' : ', ');
              lsSpeak(spelled, L.speed * (L.lang === 'russian' ? 0.75 : 0.85), function () { if (L.timer > 0) lsStartTimer(); });
            }, 700);
          });
        }, 400);
      });
    } else if (type === 'tel') {
      lsSpeak(c.introTel, 1, function () {
        lsLater(function () {
          var readable = txt.split('').map(function (ch) { return ch === ' ' ? ',' : ch; }).join(' ');
          lsSpeak(readable, L.speed * 0.85, function () { if (L.timer > 0) lsStartTimer(); });
        }, 450);
      });
    } else if (type === 'time') {
      var p = txt.split(/[:.\s]+/);
      var spokenT = (p.length >= 2 && !isNaN(parseInt(p[0], 10)) && !isNaN(parseInt(p[1], 10)))
        ? (parseInt(p[0], 10) + ' ' + parseInt(p[1], 10)) : txt;
      lsSpeak(spokenT, L.speed, function () { if (L.timer > 0) lsStartTimer(); });
    } else if (type === 'date') {
      lsSpeak(formatSpokenDate(txt, L.lang), L.speed, function () { if (L.timer > 0) lsStartTimer(); });
    } else {
      lsSpeak(txt, L.speed, function () { if (L.timer > 0) lsStartTimer(); });
    }
  }

  function lsStartTimer() {
    if (!L.alive || L.paused || L.answered) return;
    var cd = App.el('ls-cd'), inp = App.el('ls-ans');
    if (!cd || !inp) return;
    var left = Math.max(1, Math.round(L.timer / 1000));
    L.timerLeft = left;
    cd.classList.add('active'); cd.textContent = left;
    L.cdInterval = setInterval(function () {
      if (!L.alive || L.paused || L.answered) {
        clearInterval(L.cdInterval); L.cdInterval = null;
        return;
      }
      left--;
      L.timerLeft = left;
      if (left > 0) { cd.textContent = left; }
      else {
        clearInterval(L.cdInterval); L.cdInterval = null;
        cd.classList.remove('active'); cd.textContent = '';
        var typed = inp.value.trim();
        lsRecord(typed || '⏱', false);
        lsLockReveal(inp, L.curr, 'is-err');
        lsLater(lsNext, 1300);
      }
    }, 1000);
  }

  function lsCheckInput(el) {
    if (L.answered || L.paused) return;
    var re = CFG[L.lang].cleanRe;
    var val = el.value.trim().toLowerCase().replace(re, '');
    var ans = L.curr.toString().toLowerCase().replace(re, '');
    var type = App.el('ls-topic') ? App.el('ls-topic').value : '';

    if (val === ans) {
      lsLockReveal(el, el.value.trim(), 'is-ok');
      lsRecord(el.value.trim(), true);
      if (L.cdInterval) { clearInterval(L.cdInterval); L.cdInterval = null; }
      var cd = App.el('ls-cd'); if (cd) cd.classList.remove('active');
      if (window.Activity) Activity.mark();
      App.call('log_activity', { section: 'listening', object: CFG[L.lang].title, amount: 1, unit: 'savol', meta: { lang: L.lang, type: type } }).catch(function () {});
      lsLater(lsNext, 550);
      return;
    }
    if (type !== 'tel' && type !== 'name' && type !== 'words' && val.length >= ans.length) lsCheckForce(el);
  }

  function lsCheckForce(el) {
    if (L.answered || L.paused) return;
    var re = CFG[L.lang].cleanRe;
    var val = el.value.trim().toLowerCase().replace(re, '');
    var ans = L.curr.toString().toLowerCase().replace(re, '');
    if (val !== ans) {
      lsRecord(el.value.trim() || '—', false);
      lsLockReveal(el, L.curr, 'is-err');
      if (L.cdInterval) { clearInterval(L.cdInterval); L.cdInterval = null; }
      var cd = App.el('ls-cd'); if (cd) cd.classList.remove('active');
      lsLater(lsNext, 1300);
    } else {
      lsCheckInput(el);
    }
  }
})();
