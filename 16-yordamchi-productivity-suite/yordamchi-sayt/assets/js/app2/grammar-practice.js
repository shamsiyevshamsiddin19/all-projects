/* Rus tili: ot, sifat va miqdor sonlarni kelishikda biriktirish. */
(function () {
  'use strict';

  // Forms are ordered as nominative, genitive, dative, accusative, instrumental, prepositional.
  var NOM = 0, GEN = 1, ACC = 3;
  var CASES = [
    ['Именительный', 'Bosh', 'кто? / что?'],
    ['Родительный', 'Qaratqich', 'нет кого? / чего?'],
    ['Дательный', 'Jo‘nalish', 'к кому? / к чему?'],
    ['Винительный', 'Tushum', 'вижу кого? / что?'],
    ['Творительный', 'Vosita', 'с кем? / с чем?'],
    ['Предложный', 'Predlogli', 'о ком? / о чём?']
  ];

  function noun(gender, animate, adjectives, singular, plural) {
    return { gender: gender, animate: animate, adjectives: adjectives.split(' '),
      singular: singular ? singular.split(' ') : null, plural: plural.split(' ') };
  }

  var NOUNS = [
    noun('m', false, 'большой удобный деревянный круглый', 'стол стола столу стол столом столе', 'столы столов столам столы столами столах'),
    noun('m', false, 'новый старый большой красивый', 'дом дома дому дом домом доме', 'дома домов домам дома домами домах'),
    noun('m', false, 'новый старый русский красивый', 'город города городу город городом городе', 'города городов городам города городами городах'),
    noun('m', false, 'новый старый дорогой удобный', 'телефон телефона телефону телефон телефоном телефоне', 'телефоны телефонов телефонам телефоны телефонами телефонах'),
    noun('m', false, 'долгий короткий хороший тёплый', 'день дня дню день днём дне', 'дни дней дням дни днями днях'),
    noun('m', false, 'долгий короткий свободный', 'час часа часу час часом часе', 'часы часов часам часы часами часах'),
    noun('m', true, 'хороший старый новый близкий', 'друг друга другу друга другом друге', 'друзья друзей друзьям друзей друзьями друзьях'),
    noun('m', true, 'старший младший родной', 'брат брата брату брата братом брате', 'братья братьев братьям братьев братьями братьях'),
    noun('m', true, 'маленький весёлый старший младший', 'ребёнок ребёнка ребёнку ребёнка ребёнком ребёнке', 'дети детей детям детей детьми детях'),
    noun('m', true, 'новый хороший молодой русский', 'учитель учителя учителю учителя учителем учителе', 'учителя учителей учителям учителей учителями учителях'),
    noun('m', true, 'маленький красивый белый рыжий', 'кот кота коту кота котом коте', 'коты котов котам котов котами котах'),
    noun('f', false, 'новый старый русский интересный', 'книга книги книге книгу книгой книге', 'книги книг книгам книги книгами книгах'),
    noun('f', false, 'новый старый синий дорогой', 'машина машины машине машину машиной машине', 'машины машин машинам машины машинами машинах'),
    noun('f', false, 'новый большой светлый удобный', 'комната комнаты комнате комнату комнатой комнате', 'комнаты комнат комнатам комнаты комнатами комнатах'),
    noun('f', false, 'долгий тёплый тихий холодный', 'ночь ночи ночи ночь ночью ночи', 'ночи ночей ночам ночи ночами ночах'),
    noun('f', false, 'долгий короткий свободный тёплый', 'неделя недели неделе неделю неделей неделе', 'недели недель неделям недели неделями неделях'),
    noun('f', true, 'старший младший родной', 'сестра сестры сестре сестру сестрой сестре', 'сёстры сестёр сёстрам сестёр сёстрами сёстрах'),
    noun('f', true, 'новый хороший близкий весёлый', 'подруга подруги подруге подругу подругой подруге', 'подруги подруг подругам подруг подругами подругах'),
    noun('f', true, 'большой маленький белый рыжий', 'собака собаки собаке собаку собакой собаке', 'собаки собак собакам собак собаками собаках'),
    noun('n', false, 'большой маленький круглый новый', 'окно окна окну окно окном окне', 'окна окон окнам окна окнами окнах'),
    noun('n', false, 'свободный удобный хороший тихий', 'место места месту место местом месте', 'места мест местам места местами местах'),
    noun('n', false, 'новый длинный русский красивый', 'имя имени имени имя именем имени', 'имена имён именам имена именами именах'),
    noun('n', false, 'холодный тёплый синий тихий', 'море моря морю море морем море', 'моря морей морям моря морями морях'),
    noun('n', false, 'спелый маленький красный зелёный', 'яблоко яблока яблоку яблоко яблоком яблоке', 'яблоки яблок яблокам яблоки яблоками яблоках'),
    noun('n', false, 'новый зимний тёплый дорогой', 'пальто пальто пальто пальто пальто пальто', 'пальто пальто пальто пальто пальто пальто'),
    noun('n', false, 'новый дорогой удобный большой', 'такси такси такси такси такси такси', 'такси такси такси такси такси такси'),
    noun('p', false, 'новый удобный синий дорогой', null, 'брюки брюк брюкам брюки брюками брюках'),
    noun('p', false, 'новый большой маленький удобный', null, 'ножницы ножниц ножницам ножницы ножницами ножницах'),
    noun('p', false, 'новый дорогой красивый удобный', null, 'очки очков очкам очки очками очках'),
    noun('p', false, 'долгий короткий тёплый холодный', null, 'сутки суток суткам сутки сутками сутках')
  ];

  var ADJECTIVES = {
    большой: 'velar', удобный: 'hard', деревянный: 'hard', круглый: 'hard', новый: 'hard',
    старый: 'hard', красивый: 'hard', русский: 'velar', дорогой: 'velar', долгий: 'velar',
    короткий: 'velar', хороший: 'sibilant', тёплый: 'hard', свободный: 'hard', близкий: 'velar',
    старший: 'sibilant', младший: 'sibilant', родной: 'hard', маленький: 'velar', весёлый: 'hard',
    молодой: 'hard', белый: 'hard', рыжий: 'sibilant', интересный: 'hard', синий: 'soft',
    светлый: 'hard', тихий: 'velar', холодный: 'hard', длинный: 'hard', спелый: 'hard',
    красный: 'hard', зелёный: 'hard', зимний: 'soft'
  };
  var ENDINGS = {
    hard: {
      m: 'ый ого ому _ ым ом', f: 'ая ой ой ую ой ой', n: 'ое ого ому _ ым ом', p: 'ые ых ым _ ыми ых'
    },
    soft: {
      m: 'ий его ему _ им ем', f: 'яя ей ей юю ей ей', n: 'ее его ему _ им ем', p: 'ие их им _ ими их'
    },
    velar: {
      m: 'ий ого ому _ им ом', f: 'ая ой ой ую ой ой', n: 'ое ого ому _ им ом', p: 'ие их им _ ими их'
    },
    sibilant: {
      m: 'ий его ему _ им ем', f: 'ая ей ей ую ей ей', n: 'ее его ему _ им ем', p: 'ие их им _ ими их'
    }
  };

  function adjective(lemma, gender, grammaticalCase, animate) {
    var index = grammaticalCase;
    if (index === ACC && gender !== 'f') index = animate && gender !== 'n' ? GEN : NOM;
    if (gender === 'm' && index === NOM) return lemma;
    return lemma.slice(0, -2) + ENDINGS[ADJECTIVES[lemma]][gender].split(' ')[index];
  }

  var ONE = {
    m: 'один одного одному _ одним одном', f: 'одна одной одной одну одной одной',
    n: 'одно одного одному _ одним одном', p: 'одни одних одним _ одними одних'
  };
  var CARDINAL = {
    2: 'два двух двум _ двумя двух', 3: 'три трёх трём _ тремя трёх', 4: 'четыре четырёх четырём _ четырьмя четырёх',
    5: 'пять пяти пяти пять пятью пяти', 7: 'семь семи семи семь семью семи',
    8: 'восемь восьми восьми восемь восемью восьми', 10: 'десять десяти десяти десять десятью десяти',
    11: 'одиннадцать одиннадцати одиннадцати одиннадцать одиннадцатью одиннадцати',
    12: 'двенадцать двенадцати двенадцати двенадцать двенадцатью двенадцати',
    14: 'четырнадцать четырнадцати четырнадцати четырнадцать четырнадцатью четырнадцати',
    20: 'двадцать двадцати двадцати двадцать двадцатью двадцати',
    40: 'сорок сорока сорока сорок сорока сорока', 90: 'девяносто девяноста девяноста девяносто девяноста девяноста',
    100: 'сто ста ста сто ста ста'
  };
  var COLLECTIVE = {2: 'двое', 3: 'трое', 4: 'четверо'};
  var NUMBERS = [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 14, 21, 22, 25, 40, 90, 100];

  function numberClass(number) {
    var last = number % 10;
    if (number % 100 >= 11 && number % 100 <= 14) return 'many';
    return last === 1 ? 'one' : last >= 2 && last <= 4 ? 'few' : 'many';
  }

  function cardinal(number, gender, grammaticalCase, animate) {
    if (!CARDINAL[number] && number > 20) {
      return cardinal(20, gender, grammaticalCase, false) + ' ' +
        cardinal(number - 20, gender, grammaticalCase, animate);
    }
    if (number === 1) {
      var oneCase = grammaticalCase === ACC && gender !== 'f' ? (animate ? GEN : NOM) : grammaticalCase;
      return ONE[gender].split(' ')[oneCase];
    }
    var index = grammaticalCase;
    if (number <= 4 && index === ACC) index = animate ? GEN : NOM;
    if (number === 2 && index === NOM && gender === 'f') return 'две';
    return CARDINAL[number].split(' ')[index];
  }

  // In the direct cases, short numerals govern a noun form; in oblique cases
  // the noun and adjective take the plural form of the requested case.
  function solve(item, adj, number, grammaticalCase, plural) {
    var forms = plural || !item.singular ? item.plural : item.singular;
    var gender = forms === item.plural ? 'p' : item.gender;
    if (number === null) return [adjective(adj, gender, grammaticalCase, item.animate) + ' ' + forms[grammaticalCase]];

    var kind = numberClass(number);
    var word = cardinal(number, item.gender, grammaticalCase, item.animate);
    if (kind === 'one') {
      forms = item.singular || item.plural;
      return [[word, adj && adjective(adj, item.gender, grammaticalCase, item.animate), forms[grammaticalCase]].filter(Boolean).join(' ')];
    }

    var direct = grammaticalCase === NOM || grammaticalCase === ACC;
    var smallAnimateAccusative = kind === 'few' && grammaticalCase === ACC && item.animate;
    var singularAfterFew = kind === 'few' && direct && !smallAnimateAccusative && item.singular;
    var nounForm = singularAfterFew ? item.singular[GEN] : item.plural[direct ? GEN : grammaticalCase];
    if (kind === 'few' && !item.singular && direct) word = COLLECTIVE[number];
    var adjForm = adj && adjective(adj, 'p', direct ? GEN : grammaticalCase, item.animate);
    var answers = [[word, adjForm, nounForm].filter(Boolean).join(' ')];
    if (adj && singularAfterFew && item.gender === 'f') {
      answers.unshift([word, adjective(adj, 'p', NOM, false), nounForm].join(' '));
    }
    return answers;
  }

  function buildDeck(mode) {
    var deck = [];
    NOUNS.forEach(function (item) {
      var adjectives = mode === 'number' ? [null] : item.adjectives;
      var numbers = mode === 'adjective' ? [null] : NUMBERS;
      adjectives.forEach(function (adj) {
        numbers.forEach(function (number) {
          CASES.forEach(function (_, grammaticalCase) {
            if (number === 22 && (!item.singular || (grammaticalCase === ACC && item.animate))) return;
            if (number === 21 && !item.singular) return;
            var plurals = number === null && item.singular ? [false, true] : [!item.singular];
            plurals.forEach(function (plural) {
              deck.push({ item: item, adj: adj, number: number, grammaticalCase: grammaticalCase, plural: plural });
            });
          });
        });
      });
    });
    for (var i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var swap = deck[i]; deck[i] = deck[j]; deck[j] = swap;
    }
    return deck;
  }

  var STORAGE = 'russian_phrase_practice_v1';
  var DEFAULTS = {mode: 'adjective', seconds: 12, wait: 4};
  var MODES = [
    ['adjective', 'Ot + sifat'], ['number', 'Ot + son'], ['both', 'Ot + sifat + son']
  ];
  var WORD_LABELS = {noun: 'Ot', adj: 'Sifat', number: 'Son'};
  var ORDERS = {
    adjective: ['noun adj', 'adj noun'],
    number: ['noun number', 'number noun'],
    both: ['noun adj number', 'noun number adj', 'adj noun number',
      'adj number noun', 'number noun adj', 'number adj noun']
  };

  function readSettings() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(STORAGE))); }
    catch (_) { return Object.assign({}, DEFAULTS); }
  }

  function practiceTitle(topic) {
    return topic.lang === 'russian' && /^ot\s*,\s*sifat\s*,\s*son$/i.test(String(topic.name || '').trim());
  }

  function practiceButton(topic, id) {
    if (!practiceTitle(topic)) return '';
    return '<button type="button" class="icon-btn ghost ru-practice-launch" data-act="go" data-arg=\'' +
      App.arg({ v: 'ru_phrase_practice', p: { id: id } }) +
      '\' aria-label="Mashq" title="Mashq"><span data-icon="play" data-icon-size="19"></span></button>';
  }

  var dispose = null;
  App.russianPhrasePracticeButton = practiceButton;
  App.view('ru_phrase_practice', {
    nav: 'languages',
    render: function (page, params) {
      if (dispose) dispose();
      var back = params.id
        ? {v: 'grammar_topic', p: {lang: 'russian', id: params.id}}
        : {v: 'grammar', p: {lang: 'russian'}};
      page.innerHTML = '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg(back) +
        '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>Ot, sifat, son</h1></div><section class="ru-practice"></section>';
      App.icons(page);
      var box = page.querySelector('.ru-practice');
      var settings = readSettings();
      var interval = null, deck = [], lastItem = null;
      var question = null, round = 0, phase = '', deadline = 0, remainder = 0;
      var timer = null, next = null, answer = null, prompt = null;
      var revealBtn = null, pauseBtn = null, timerRing = null, timerPhase = null, stage = null;
      var orders = Object.assign({}, settings.orders);

      function stop() {
        clearInterval(interval);
        interval = null;
        document.removeEventListener('keydown', pauseOnSpace);
      }
      dispose = stop;

      function setup() {
        stop();
        box.innerHTML = '<form class="ru-practice-setup"><fieldset><legend>Mashq rejimi</legend>' +
          '<div class="ru-practice-modes">' + MODES.map(function (mode) {
            return '<label><input type="radio" name="mode" value="' + mode[0] + '"' +
              (settings.mode === mode[0] ? ' checked' : '') + '><span>' + mode[1] + '</span></label>';
          }).join('') + '</div></fieldset>' +
          '<label class="ru-practice-order">So‘zlar ketma-ketligi<select class="input" name="order"></select></label>' +
          '<fieldset class="ru-practice-time-settings"><legend>Vaqt sozlamalari</legend><div class="ru-practice-times">' +
          '<label>Javob uchun vaqt, soniya<input class="input" type="number" name="seconds" min="1" max="300" step="1" required></label>' +
          '<label>Javobdan keyin kutish, soniya<input class="input" type="number" name="wait" min="1" max="300" step="1" required></label></div></fieldset>' +
          '<button class="btn" type="submit"><span data-icon="play" data-icon-size="17"></span>Mashqni boshlash</button></form>';
        App.icons(box);
        var form = box.querySelector('form');
        form.elements.seconds.value = settings.seconds;
        form.elements.wait.value = settings.wait;
        if (!form.querySelector(':checked')) form.elements.mode[0].checked = true;
        var orderSelect = form.elements.order;
        function updateOrders() {
          var mode = form.elements.mode.value;
          var choices = ORDERS[mode];
          orderSelect.innerHTML = choices.map(function (value) {
            var label = value.split(' ').map(function (word) { return WORD_LABELS[word]; }).join(' → ');
            return '<option value="' + value + '">' + label + '</option>';
          }).join('');
          orderSelect.value = choices.includes(orders[mode]) ? orders[mode] : choices[0];
        }
        updateOrders();
        form.addEventListener('change', function (event) {
          if (event.target.name === 'mode') updateOrders();
          if (event.target === orderSelect) orders[form.elements.mode.value] = orderSelect.value;
        });
        form.onsubmit = function (event) {
          event.preventDefault();
          if (!form.reportValidity()) return;
          var mode = form.elements.mode.value;
          orders[mode] = orderSelect.value;
          settings = { mode: mode, seconds: form.elements.seconds.valueAsNumber,
            wait: form.elements.wait.valueAsNumber, orders: orders };
          try { localStorage.setItem(STORAGE, JSON.stringify(settings)); } catch (_) {}
          deck = []; lastItem = null; round = 0;
          play();
        };
      }

      function play() {
        box.innerHTML = '<div class="ru-practice-stage"><span id="ru-round" class="ru-practice-round"></span>' +
          '<div class="ru-practice-dial"><div class="ru-practice-dial-center">' +
          '<span id="ru-timer" role="timer" aria-describedby="ru-timer-phase"></span>' +
          '<span id="ru-timer-phase"></span></div></div>' +
          '<div id="ru-prompt"></div><div id="ru-answer" class="ru-practice-answer" aria-live="polite" hidden></div>' +
          '<div class="ru-practice-actions">' +
          '<button type="button" class="btn sec" id="ru-reveal">Javobni ko‘rsatish</button>' +
          '<button type="button" class="btn sec" id="ru-pause" aria-keyshortcuts="Space"><span>Pauza</span><kbd>Space</kbd></button>' +
          '<button type="button" class="btn sec" id="ru-setup">Sozlamalar</button></div></div>';
        stage = box.querySelector('.ru-practice-stage');
        timer = box.querySelector('#ru-timer');
        timerRing = box.querySelector('.ru-practice-dial');
        timerPhase = box.querySelector('#ru-timer-phase');
        next = box.querySelector('#ru-round');
        answer = box.querySelector('#ru-answer');
        prompt = box.querySelector('#ru-prompt');
        revealBtn = box.querySelector('#ru-reveal');
        pauseBtn = box.querySelector('#ru-pause');
        revealBtn.onclick = function () { if (phase === 'question') reveal(); };
        pauseBtn.onclick = togglePause;
        box.querySelector('#ru-setup').onclick = setup;
        nextQuestion();
        interval = setInterval(tick, 100);
        document.addEventListener('keydown', pauseOnSpace);
      }

      function pauseOnSpace(event) {
        if (event.defaultPrevented || (event.code !== 'Space' && event.key !== ' ') ||
            event.ctrlKey || event.altKey || event.metaKey || App._sheet) return;
        event.preventDefault();
        if (!event.repeat) togglePause();
      }

      function showPaused(paused) {
        stage.classList.toggle('is-paused', paused);
        pauseBtn.querySelector('span').textContent = paused ? 'Davom etish' : 'Pauza';
        pauseBtn.setAttribute('aria-pressed', String(paused));
      }

      function nextQuestion() {
        if (!deck.length) deck = buildDeck(settings.mode);
        var index = deck.length - 1;
        if (deck[index].item === lastItem && index > 0) {
          var alternate = deck.findIndex(function (q) { return q.item !== lastItem; });
          if (alternate >= 0) index = alternate;
        }
        question = deck.splice(index, 1)[0];
        lastItem = question.item;
        round++;
        phase = 'question';
        deadline = Date.now() + settings.seconds * 1000;
        remainder = 0;
        next.textContent = 'Savol ' + round;
        answer.hidden = true;
        answer.textContent = '';
        revealBtn.disabled = false;
        stage.classList.remove('is-answer');
        showPaused(false);
        var q = question;
        var grammaticalCase = CASES[q.grammaticalCase];
        var words = {noun: (q.item.singular || q.item.plural)[NOM], adj: q.adj,
          number: q.number === null ? null : cardinal(q.number, 'm', NOM, false)};
        var order = ORDERS[settings.mode].includes(orders[settings.mode]) ? orders[settings.mode] : ORDERS[settings.mode][0];
        prompt.innerHTML = '<h2>' + grammaticalCase[0] + ' <small>' + grammaticalCase[1] + ' kelishik</small></h2>' +
          '<p class="ru-practice-cue" lang="ru">' + grammaticalCase[2] +
          (q.number === null ? ' <span lang="uz">· ' + (q.plural ? 'Ko‘plik' : 'Birlik') + '</span>' : '') + '</p>' +
          '<dl class="ru-practice-words">' + order.split(' ').map(function (key) {
            return '<div class="ru-word-' + key + '"><dt>' + WORD_LABELS[key] +
              (key === 'number' ? ' · ' + q.number : '') +
              '</dt><dd lang="ru">' + App.esc(words[key]) + '</dd></div>';
          }).join('') + '</dl>';
        tick();
      }

      function reveal() {
        phase = 'answer';
        deadline = Date.now() + settings.wait * 1000;
        remainder = 0;
        stage.classList.add('is-answer');
        showPaused(false);
        var q = question;
        var solutions = solve(q.item, q.adj, q.number, q.grammaticalCase, q.plural);
        answer.innerHTML = '<small>To‘g‘ri javob</small><strong lang="ru">' + App.esc(solutions[0]) + '</strong>' +
          (solutions[1] ? '<small>Yana bir to‘g‘ri shakl</small><span lang="ru">' + App.esc(solutions[1]) + '</span>' : '');
        answer.hidden = false;
        revealBtn.disabled = true;
        tick();
      }

      function togglePause() {
        if (deadline && deadline <= Date.now()) tick();
        if (!deadline) {
          deadline = Date.now() + remainder;
          remainder = 0;
        } else {
          remainder = Math.max(1, deadline - Date.now());
          deadline = 0;
        }
        showPaused(!deadline);
        tick();
      }

      function tick() {
        var left = deadline ? deadline - Date.now() : remainder;
        if (deadline && left <= 0) {
          if (phase === 'question') reveal();
          else nextQuestion();
          return;
        }
        var text = String(Math.ceil(left / 1000));
        var label = !deadline ? 'Pauza' : phase === 'answer' ? 'Keyingi savol' : 'Soniya';
        var duration = phase === 'answer' ? settings.wait : settings.seconds;
        timerRing.style.setProperty('--ru-remaining', Math.min(100, 100 * left / (duration * 1000)) + '%');
        if (timer.textContent !== text) timer.textContent = text;
        if (timerPhase.textContent !== label) timerPhase.textContent = label;
      }

      setup();
    },
    leave: function () { if (dispose) { dispose(); dispose = null; } }
  });
})();
