/* Mashqlar > Listening — raqam/harf/ism/telefon eshitib yozish (TTS orqali), Ingliz va Rus tili. */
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
      phoneGen: function () {
        var p1 = '0' + Math.floor(10 + Math.random() * 90);
        var p2 = Math.floor(1000 + Math.random() * 9000);
        var p3 = Math.floor(1000 + Math.random() * 9000);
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
      phoneGen: function () {
        var code = ['90', '91', '93', '94', '97', '99'][Math.floor(Math.random() * 6)];
        var p1 = Math.floor(100 + Math.random() * 900);
        var p2 = Math.floor(10 + Math.random() * 90);
        var p3 = Math.floor(10 + Math.random() * 90);
        return '998 ' + code + ' ' + p1 + ' ' + p2 + ' ' + p3;
      }
    }
  };

  var SPEEDS = [0.7, 0.8, 1.0, 1.2, 1.4];
  var L = {
    lang: 'english', timer: 0, speed: 1, curr: '', cdInterval: null,
    alive: false, timeouts: [], answered: false,
    history: [], streak: 0, okCount: 0, total: 0
  };

  /* ---------- Hayot sikli ----------
     Mashq TTS ovozi + ketma-ket setTimeout zanjirlari bilan ishlaydi
     (intro -> so'z -> harflab -> taymer). Bo'limdan chiqilganda bular
     o'zidan o'zi to'xtamaydi, shuning uchun `alive` bayrog'i bilan
     boshqariladi: har kechiktirilgan chaqiruv ishga tushishidan oldin
     bo'lim hali ochiqmi — tekshiradi. */
  function lsLater(fn, ms) {
    var id = setTimeout(function () {
      L.timeouts = L.timeouts.filter(function (x) { return x !== id; });
      if (L.alive) fn();
    }, ms);
    L.timeouts.push(id);
    return id;
  }
  function lsStop() {
    L.alive = false;
    L.timeouts.forEach(clearTimeout);
    L.timeouts = [];
    if (L.cdInterval) { clearInterval(L.cdInterval); L.cdInterval = null; }
    var orb = App.el('ls-speaker');
    if (orb) orb.classList.remove('playing');
    try { window.speechSynthesis.cancel(); } catch (e) {}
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
    else { L.streak = 0; }
    L.history.unshift({ target: L.curr, val: val, ok: ok });
    if (L.history.length > 20) L.history.length = 20;
    lsRenderLog();
  }

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function customList(key, fallback) {
    var raw = ls('listening_' + key + '_' + L.lang, '').trim();
    if (!raw) return fallback || null;
    var items = raw.split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    return items.length ? items : (fallback || null);
  }
  function wordsList() { return customList('words', CFG[L.lang].words); }
  function namesList() { return customList('names', CFG[L.lang].names); }
  function phonesList() { return customList('phones', null); }
  function timesList() { return customList('times', null); }
  function datesList() { return customList('dates', null); }
  function moneyList() { return customList('money', null); }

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

  /* ---------- Listening mashqi ---------- */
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
        lsPlay();
      };
      App.el('ls-speaker').onclick = lsPlay;
      App.el('ls-next').onclick = lsNext;
      App.el('ls-reset').onclick = function () {
        var inp = App.el('ls-ans');
        if (inp) { inp.value = ''; inp.classList.remove('is-ok', 'is-err'); inp.focus(); }
        lsPlay();
      };
      App.el('ls-ans').oninput = function () { lsCheckInput(this); };
      App.el('ls-ans').onkeydown = function (e) {
        if (e.key === 'Enter') { e.preventDefault(); lsCheckForce(this); }
        else if (e.key === 'Tab') { e.preventDefault(); lsPlay(); }
        else if (e.key === 'Escape') {
          e.preventDefault();
          this.value = ''; this.classList.remove('is-ok', 'is-err');
          lsPlay();
        }
      };

      lsStop();          // eski seansdan qolgan ovoz/taymer bo'lsa tozalanadi
      L.alive = true;
      lsNext();
    },
    leave: lsStop
  });

  App.actions.lsSettings = function () {
    var isRu = L.lang === 'russian';
    var fields = [
      { key: 'words', label: isRu ? 'Слова (через запятую или с новой строки)' : "So'zlar (vergul yoki yangi qatordan)", ph: isRu ? 'расписание, путешествие, опыт' : 'schedule, knowledge, restaurant' },
      { key: 'names', label: isRu ? 'Имена (формат: Имя, Имя)' : 'Ismlar (format: Ism, Ism)', ph: isRu ? 'Анна, Дмитрий, Максим' : 'John, Sarah, Michael' },
      { key: 'phones', label: isRu ? 'Номера телефонов (формат: 998 90 123 45 67)' : 'Telefon raqamlar (format: 90 123 45 67)', ph: isRu ? '998 90 123 45 67, 998 99 888 77 66' : '90 123 45 67, 99 888 77 66' },
      { key: 'times', label: isRu ? 'Время (формат ЧЧ:ММ)' : 'Vaqt / soat (format HH:MM)', ph: '08:45, 14:30, 19:15' },
      { key: 'dates', label: isRu ? 'Даты (формат ДД.ММ)' : 'Sanalar (format DD.MM)', ph: '16.12, 04.07, 25.03' },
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
      App.closeSheet();
      App.toast(isRu ? 'Сохранено' : 'Saqlandi');
      if (L.alive) lsNext();
    };
  };

  function lsNext() {
    var c = CFG[L.lang];
    if (L.cdInterval) clearInterval(L.cdInterval);
    var cd = App.el('ls-cd'); if (cd) { cd.classList.remove('active'); cd.textContent = ''; }

    var type = App.el('ls-topic') ? App.el('ls-topic').value : c.topics[0].v;
    var txt = '1';
    if (type === '1-10') txt = Math.floor(Math.random() * 10) + 1;
    else if (type === '1-100') txt = Math.floor(Math.random() * 100) + 1;
    else if (type === '100-2100') txt = Math.floor(Math.random() * 2000) + 100;
    else if (type === 'az') txt = c.alphabet[Math.floor(Math.random() * c.alphabet.length)];
    else if (type === 'vowels') txt = c.vowels[Math.floor(Math.random() * c.vowels.length)];
    else if (type === 'words') { var words = wordsList(); txt = words[Math.floor(Math.random() * words.length)]; }
    else if (type === 'tel') { var phones = phonesList(); txt = phones ? phones[Math.floor(Math.random() * phones.length)] : c.phoneGen(); }
    else if (type === 'name') { var names = namesList(); txt = names[Math.floor(Math.random() * names.length)]; }
    else if (type === 'time') {
      var times = timesList();
      if (times) { txt = times[Math.floor(Math.random() * times.length)]; }
      else {
        var hh = Math.floor(Math.random() * 24), mm = [0, 5, 10, 15, 20, 30, 40, 45, 50][Math.floor(Math.random() * 9)];
        txt = ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2);
      }
    }
    else if (type === 'date') {
      var dates = datesList();
      if (dates) { txt = dates[Math.floor(Math.random() * dates.length)]; }
      else {
        var dd = Math.floor(Math.random() * 28) + 1, mo = Math.floor(Math.random() * 12) + 1;
        txt = ('0' + dd).slice(-2) + '.' + ('0' + mo).slice(-2);
      }
    }
    else if (type === 'money') {
      var moneys = moneyList();
      if (moneys) { txt = moneys[Math.floor(Math.random() * moneys.length)]; }
      else {
        var amounts = [1500, 12000, 45000, 100000, 250000, 780000, 1200000];
        txt = String(amounts[Math.floor(Math.random() * amounts.length)]);
      }
    }

    L.curr = txt.toString();
    L.answered = false;
    var inp = App.el('ls-ans');
    if (inp) { inp.value = ''; inp.classList.remove('is-ok', 'is-err'); inp.focus(); }
    lsPlay();
  }

  function lsSpeak(text, rate, cb) {
    if (!L.alive) return;
    var orb = App.el('ls-speaker');
    if (orb) orb.classList.add('playing');
    var u = new SpeechSynthesisUtterance(text);
    u.lang = CFG[L.lang].ttsLang; u.rate = rate;
    u.onend = u.onerror = function () {
      var o = App.el('ls-speaker');
      if (o) o.classList.remove('playing');
      if (L.alive && cb) cb();
    };
    window.speechSynthesis.speak(u);
  }

  function lsPlay() {
    if (!L.alive) return;
    var c = CFG[L.lang];
    window.speechSynthesis.cancel();
    if (L.cdInterval) clearInterval(L.cdInterval);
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
      var d = txt.split(/[./\-\s]+/);
      var spokenD = (d.length >= 2 && !isNaN(parseInt(d[0], 10)) && !isNaN(parseInt(d[1], 10)))
        ? (parseInt(d[0], 10) + ' ' + parseInt(d[1], 10)) : txt;
      lsSpeak(spokenD, L.speed, function () { if (L.timer > 0) lsStartTimer(); });
    } else {
      lsSpeak(txt, L.speed, function () { if (L.timer > 0) lsStartTimer(); });
    }
  }

  function lsStartTimer() {
    var cd = App.el('ls-cd'), inp = App.el('ls-ans');
    if (!cd || !inp) return;
    var left = L.timer / 1000;
    cd.classList.add('active'); cd.textContent = left;
    L.cdInterval = setInterval(function () {
      left--;
      if (left > 0) { cd.textContent = left; }
      else {
        clearInterval(L.cdInterval);
        cd.classList.remove('active'); cd.textContent = '';
        lsRecord(inp.value.trim() || '⏱', false);
        inp.value = L.curr; inp.classList.remove('is-ok'); inp.classList.add('is-err');
        lsLater(lsNext, 1300);
      }
    }, 1000);
  }

  function lsCheckInput(el) {
    if (L.answered) return;
    var re = CFG[L.lang].cleanRe;
    var val = el.value.trim().toLowerCase().replace(re, '');
    var ans = L.curr.toString().toLowerCase().replace(re, '');
    var type = App.el('ls-topic') ? App.el('ls-topic').value : '';

    if (val === ans) {
      el.classList.remove('is-err'); el.classList.add('is-ok');
      lsRecord(el.value.trim(), true);
      if (L.cdInterval) clearInterval(L.cdInterval);
      var cd = App.el('ls-cd'); if (cd) cd.classList.remove('active');
      if (window.Activity) Activity.mark();
      App.call('log_activity', { section: 'listening', object: CFG[L.lang].title, amount: 1, unit: 'savol', meta: { lang: L.lang, type: type } }).catch(function () {});
      lsLater(lsNext, 550);
      return;
    }
    if (type !== 'tel' && type !== 'name' && type !== 'words' && val.length >= ans.length) lsCheckForce(el);
  }

  function lsCheckForce(el) {
    if (L.answered) return;
    var re = CFG[L.lang].cleanRe;
    var val = el.value.trim().toLowerCase().replace(re, '');
    var ans = L.curr.toString().toLowerCase().replace(re, '');
    if (val !== ans) {
      lsRecord(el.value.trim() || '—', false);
      el.classList.remove('is-ok'); el.classList.add('is-err'); el.value = L.curr;
      if (L.cdInterval) clearInterval(L.cdInterval);
      var cd = App.el('ls-cd'); if (cd) cd.classList.remove('active');
      lsLater(lsNext, 1300);
    } else {
      lsCheckInput(el);
    }
  }
})();
