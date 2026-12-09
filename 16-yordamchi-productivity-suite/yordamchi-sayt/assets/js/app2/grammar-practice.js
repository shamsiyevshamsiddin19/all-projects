/* Rus tili: sifat va tartib sonni otning jinsi va soniga moslash. */
(function () {
  'use strict';

  // «Словарь 5000»: first 100 singular nouns and first 100 adjectives in source order.
  // The original singular list is kept; plural-only entries appear in the plural pool.
  var NOUNS_BY_GENDER = {
    m: [
      'год', 'человек', 'день', 'раз', 'друг', 'глаз', 'вопрос', 'дом',
      'мир', 'случай', 'ребёнок', 'конец', 'вид', 'город', 'отец', 'час',
      'образ', 'закон', 'бог', 'голос', 'результат', 'стол', 'народ', 'процесс',
      'суд', 'свет', 'путь', 'уровень', 'вечер', 'месяц', 'язык', 'взгляд',
      'век', 'портной', 'порядок', 'момент', 'театр'
    ],
    f: [
      'жизнь', 'рука', 'работа', 'сторона', 'страна', 'голова', 'сила', 'система',
      'часть', 'женщина', 'земля', 'машина', 'вода', 'проблема', 'нога', 'дверь',
      'история', 'власть', 'война', 'тысяча', 'книга', 'возможность', 'ночь', 'область',
      'статья', 'компания', 'жена', 'группа', 'пора', 'душа', 'форма', 'связь',
      'минута', 'улица', 'мысль', 'дорога', 'мать', 'любовь', 'мама', 'школа',
      'цель', 'деятельность', 'организация', 'комната'
    ],
    n: [
      'время', 'дело', 'слово', 'место', 'лицо', 'отношение', 'право', 'решение',
      'имя', 'число', 'развитие', 'условие', 'средство', 'начало', 'качество', 'действие',
      'государство', 'общество', 'письмо'
    ]
  };
  var PLURAL_FORMS = {
    год: 'годы', человек: 'люди', день: 'дни', раз: 'разы',
    друг: 'друзья', глаз: 'глаза', вопрос: 'вопросы', дом: 'дома',
    мир: 'миры', случай: 'случаи', ребёнок: 'дети', конец: 'концы',
    вид: 'виды', город: 'города', отец: 'отцы', час: 'часы',
    образ: 'образы', закон: 'законы', бог: 'боги', голос: 'голоса',
    результат: 'результаты', стол: 'столы', народ: 'народы', процесс: 'процессы',
    суд: 'суды', свет: 'света', путь: 'пути', уровень: 'уровни', вечер: 'вечера',
    месяц: 'месяцы', язык: 'языки', взгляд: 'взгляды', век: 'века',
    портной: 'портные', порядок: 'порядки', момент: 'моменты', театр: 'театры',
    жизнь: 'жизни', рука: 'руки', работа: 'работы', сторона: 'стороны',
    страна: 'страны', голова: 'головы', сила: 'силы', система: 'системы',
    часть: 'части', женщина: 'женщины', земля: 'земли', машина: 'машины',
    вода: 'воды', проблема: 'проблемы', нога: 'ноги', дверь: 'двери',
    история: 'истории', власть: 'власти', война: 'войны', тысяча: 'тысячи',
    книга: 'книги', возможность: 'возможности', ночь: 'ночи', область: 'области',
    статья: 'статьи', компания: 'компании', жена: 'жёны', группа: 'группы',
    пора: 'поры', душа: 'души', форма: 'формы', связь: 'связи',
    минута: 'минуты', улица: 'улицы', мысль: 'мысли', дорога: 'дороги',
    мать: 'матери', любовь: 'любви', мама: 'мамы', школа: 'школы',
    цель: 'цели', деятельность: 'деятельности', организация: 'организации', комната: 'комнаты',
    время: 'времена', дело: 'дела', слово: 'слова', место: 'места',
    лицо: 'лица', отношение: 'отношения', право: 'права', решение: 'решения',
    имя: 'имена', число: 'числа', развитие: 'развития', условие: 'условия',
    средство: 'средства', начало: 'начала', качество: 'качества', действие: 'действия',
    государство: 'государства', общество: 'общества', письмо: 'письма'
  };
  var EXTRA_NOUNS = [
    ['брат', 'братья', 'm'], ['сын', 'сыновья', 'm'], ['стул', 'стулья', 'm'],
    ['зуб', 'зубы', 'm'], ['поезд', 'поезда', 'm'], ['учитель', 'учителя', 'm'],
    ['муравей', 'муравьи', 'm'], ['стебель', 'стебли', 'm'], ['дочь', 'дочери', 'f'],
    ['дерево', 'деревья', 'n'], ['ухо', 'уши', 'n'], ['крыло', 'крылья', 'n'],
    ['плечо', 'плечи', 'n'], ['яйцо', 'яйца', 'n'], ['яблоко', 'яблоки', 'n'],
    ['пальто', 'пальто', 'n'], ['такси', 'такси', 'n'], ['кафе', 'кафе', 'n'],
    ['деньги', 'деньги', 'p'], ['ножницы', 'ножницы', 'p'], ['очки', 'очки', 'p'],
    ['брюки', 'брюки', 'p'], ['сутки', 'сутки', 'p'], ['каникулы', 'каникулы', 'p'],
    ['ворота', 'ворота', 'p']
  ];
  var NOUNS = Object.keys(NOUNS_BY_GENDER).reduce(function (nouns, gender) {
    return nouns.concat(NOUNS_BY_GENDER[gender].map(function (word) {
      return {gender: gender, word: word, plural: PLURAL_FORMS[word]};
    }));
  }, []).concat(EXTRA_NOUNS.map(function (entry) {
    return {word: entry[0], plural: entry[1], gender: entry[2]};
  }));
  var ADJECTIVES = [
    'новый', 'хороший', 'должный', 'последний', 'российский', 'высокий', 'русский',
    'общий', 'главный', 'государственный', 'маленький', 'любой', 'полный', 'молодой',
    'советский', 'разный', 'настоящий', 'всякий', 'военный', 'иной', 'нужный',
    'далёкий', 'основной', 'важный', 'собственный', 'политический', 'многий', 'ранний',
    'близкий', 'великий', 'простой', 'равный', 'живой', 'известный', 'следующий',
    'крупный', 'связанный', 'экономический', 'огромный', 'московский', 'скорый', 'готовый',
    'социальный', 'подобный', 'современный', 'данный', 'сильный', 'серьёзный', 'федеральный',
    'особый', 'внутренний', 'рабочий', 'различный', 'единственный', 'целый', 'лёгкий',
    'международный', 'необходимый', 'местный', 'похожий', 'человеческий', 'американский', 'небольшой',
    'знакомый', 'общественный', 'правый', 'широкий', 'бывший', 'дорогой', 'определённый',
    'интересный', 'отдельный', 'национальный', 'тяжёлый', 'мировой', 'единый', 'короткий',
    'возможный', 'добрый', 'средний', 'сложный', 'прошлый', 'красивый', 'длинный',
    'страшный', 'реальный', 'научный', 'остальной', 'низкий', 'поздний', 'старший',
    'чистый', 'больной', 'специальный', 'финансовый', 'чужой', 'детский', 'прочий',
    'гражданский', 'странный'
  ];
  var AGREEMENT_FORMS = {
    новый: ['новый', 'новая', 'новое', 'новые'],
    хороший: ['хороший', 'хорошая', 'хорошее', 'хорошие'],
    должный: ['должный', 'должная', 'должное', 'должные'],
    последний: ['последний', 'последняя', 'последнее', 'последние'],
    российский: ['российский', 'российская', 'российское', 'российские'],
    высокий: ['высокий', 'высокая', 'высокое', 'высокие'],
    русский: ['русский', 'русская', 'русское', 'русские'],
    общий: ['общий', 'общая', 'общее', 'общие'],
    главный: ['главный', 'главная', 'главное', 'главные'],
    государственный: ['государственный', 'государственная', 'государственное', 'государственные'],
    маленький: ['маленький', 'маленькая', 'маленькое', 'маленькие'],
    любой: ['любой', 'любая', 'любое', 'любые'],
    полный: ['полный', 'полная', 'полное', 'полные'],
    молодой: ['молодой', 'молодая', 'молодое', 'молодые'],
    советский: ['советский', 'советская', 'советское', 'советские'],
    разный: ['разный', 'разная', 'разное', 'разные'],
    настоящий: ['настоящий', 'настоящая', 'настоящее', 'настоящие'],
    всякий: ['всякий', 'всякая', 'всякое', 'всякие'],
    военный: ['военный', 'военная', 'военное', 'военные'],
    иной: ['иной', 'иная', 'иное', 'иные'],
    нужный: ['нужный', 'нужная', 'нужное', 'нужные'],
    далёкий: ['далёкий', 'далёкая', 'далёкое', 'далёкие'],
    основной: ['основной', 'основная', 'основное', 'основные'],
    важный: ['важный', 'важная', 'важное', 'важные'],
    собственный: ['собственный', 'собственная', 'собственное', 'собственные'],
    политический: ['политический', 'политическая', 'политическое', 'политические'],
    многий: ['многий', 'многая', 'многое', 'многие'],
    ранний: ['ранний', 'ранняя', 'раннее', 'ранние'],
    близкий: ['близкий', 'близкая', 'близкое', 'близкие'],
    великий: ['великий', 'великая', 'великое', 'великие'],
    простой: ['простой', 'простая', 'простое', 'простые'],
    равный: ['равный', 'равная', 'равное', 'равные'],
    живой: ['живой', 'живая', 'живое', 'живые'],
    известный: ['известный', 'известная', 'известное', 'известные'],
    следующий: ['следующий', 'следующая', 'следующее', 'следующие'],
    крупный: ['крупный', 'крупная', 'крупное', 'крупные'],
    связанный: ['связанный', 'связанная', 'связанное', 'связанные'],
    экономический: ['экономический', 'экономическая', 'экономическое', 'экономические'],
    огромный: ['огромный', 'огромная', 'огромное', 'огромные'],
    московский: ['московский', 'московская', 'московское', 'московские'],
    скорый: ['скорый', 'скорая', 'скорое', 'скорые'],
    готовый: ['готовый', 'готовая', 'готовое', 'готовые'],
    социальный: ['социальный', 'социальная', 'социальное', 'социальные'],
    подобный: ['подобный', 'подобная', 'подобное', 'подобные'],
    современный: ['современный', 'современная', 'современное', 'современные'],
    данный: ['данный', 'данная', 'данное', 'данные'],
    сильный: ['сильный', 'сильная', 'сильное', 'сильные'],
    серьёзный: ['серьёзный', 'серьёзная', 'серьёзное', 'серьёзные'],
    федеральный: ['федеральный', 'федеральная', 'федеральное', 'федеральные'],
    особый: ['особый', 'особая', 'особое', 'особые'],
    внутренний: ['внутренний', 'внутренняя', 'внутреннее', 'внутренние'],
    рабочий: ['рабочий', 'рабочая', 'рабочее', 'рабочие'],
    различный: ['различный', 'различная', 'различное', 'различные'],
    единственный: ['единственный', 'единственная', 'единственное', 'единственные'],
    целый: ['целый', 'целая', 'целое', 'целые'],
    лёгкий: ['лёгкий', 'лёгкая', 'лёгкое', 'лёгкие'],
    международный: ['международный', 'международная', 'международное', 'международные'],
    необходимый: ['необходимый', 'необходимая', 'необходимое', 'необходимые'],
    местный: ['местный', 'местная', 'местное', 'местные'],
    похожий: ['похожий', 'похожая', 'похожее', 'похожие'],
    человеческий: ['человеческий', 'человеческая', 'человеческое', 'человеческие'],
    американский: ['американский', 'американская', 'американское', 'американские'],
    небольшой: ['небольшой', 'небольшая', 'небольшое', 'небольшие'],
    знакомый: ['знакомый', 'знакомая', 'знакомое', 'знакомые'],
    общественный: ['общественный', 'общественная', 'общественное', 'общественные'],
    правый: ['правый', 'правая', 'правое', 'правые'],
    широкий: ['широкий', 'широкая', 'широкое', 'широкие'],
    бывший: ['бывший', 'бывшая', 'бывшее', 'бывшие'],
    дорогой: ['дорогой', 'дорогая', 'дорогое', 'дорогие'],
    определённый: ['определённый', 'определённая', 'определённое', 'определённые'],
    интересный: ['интересный', 'интересная', 'интересное', 'интересные'],
    отдельный: ['отдельный', 'отдельная', 'отдельное', 'отдельные'],
    национальный: ['национальный', 'национальная', 'национальное', 'национальные'],
    тяжёлый: ['тяжёлый', 'тяжёлая', 'тяжёлое', 'тяжёлые'],
    мировой: ['мировой', 'мировая', 'мировое', 'мировые'],
    единый: ['единый', 'единая', 'единое', 'единые'],
    короткий: ['короткий', 'короткая', 'короткое', 'короткие'],
    возможный: ['возможный', 'возможная', 'возможное', 'возможные'],
    добрый: ['добрый', 'добрая', 'доброе', 'добрые'],
    средний: ['средний', 'средняя', 'среднее', 'средние'],
    сложный: ['сложный', 'сложная', 'сложное', 'сложные'],
    прошлый: ['прошлый', 'прошлая', 'прошлое', 'прошлые'],
    красивый: ['красивый', 'красивая', 'красивое', 'красивые'],
    длинный: ['длинный', 'длинная', 'длинное', 'длинные'],
    страшный: ['страшный', 'страшная', 'страшное', 'страшные'],
    реальный: ['реальный', 'реальная', 'реальное', 'реальные'],
    научный: ['научный', 'научная', 'научное', 'научные'],
    остальной: ['остальной', 'остальная', 'остальное', 'остальные'],
    низкий: ['низкий', 'низкая', 'низкое', 'низкие'],
    поздний: ['поздний', 'поздняя', 'позднее', 'поздние'],
    старший: ['старший', 'старшая', 'старшее', 'старшие'],
    чистый: ['чистый', 'чистая', 'чистое', 'чистые'],
    больной: ['больной', 'больная', 'больное', 'больные'],
    специальный: ['специальный', 'специальная', 'специальное', 'специальные'],
    финансовый: ['финансовый', 'финансовая', 'финансовое', 'финансовые'],
    чужой: ['чужой', 'чужая', 'чужое', 'чужие'],
    детский: ['детский', 'детская', 'детское', 'детские'],
    прочий: ['прочий', 'прочая', 'прочее', 'прочие'],
    гражданский: ['гражданский', 'гражданская', 'гражданское', 'гражданские'],
    странный: ['странный', 'странная', 'странное', 'странные'],
    первый: ['первый', 'первая', 'первое', 'первые'],
    второй: ['второй', 'вторая', 'второе', 'вторые'],
    третий: ['третий', 'третья', 'третье', 'третьи'],
    четвёртый: ['четвёртый', 'четвёртая', 'четвёртое', 'четвёртые'],
    пятый: ['пятый', 'пятая', 'пятое', 'пятые'],
    шестой: ['шестой', 'шестая', 'шестое', 'шестые'],
    седьмой: ['седьмой', 'седьмая', 'седьмое', 'седьмые'],
    восьмой: ['восьмой', 'восьмая', 'восьмое', 'восьмые'],
    девятый: ['девятый', 'девятая', 'девятое', 'девятые'],
    десятый: ['десятый', 'десятая', 'десятое', 'десятые'],
    одиннадцатый: ['одиннадцатый', 'одиннадцатая', 'одиннадцатое', 'одиннадцатые'],
    двенадцатый: ['двенадцатый', 'двенадцатая', 'двенадцатое', 'двенадцатые'],
    тринадцатый: ['тринадцатый', 'тринадцатая', 'тринадцатое', 'тринадцатые'],
    четырнадцатый: ['четырнадцатый', 'четырнадцатая', 'четырнадцатое', 'четырнадцатые'],
    пятнадцатый: ['пятнадцатый', 'пятнадцатая', 'пятнадцатое', 'пятнадцатые'],
    шестнадцатый: ['шестнадцатый', 'шестнадцатая', 'шестнадцатое', 'шестнадцатые'],
    семнадцатый: ['семнадцатый', 'семнадцатая', 'семнадцатое', 'семнадцатые'],
    восемнадцатый: ['восемнадцатый', 'восемнадцатая', 'восемнадцатое', 'восемнадцатые'],
    девятнадцатый: ['девятнадцатый', 'девятнадцатая', 'девятнадцатое', 'девятнадцатые'],
    двадцатый: ['двадцатый', 'двадцатая', 'двадцатое', 'двадцатые'],
    тридцатый: ['тридцатый', 'тридцатая', 'тридцатое', 'тридцатые']
  };
  var ORDINALS = [
    'первый', 'второй', 'третий', 'четвёртый', 'пятый', 'шестой', 'седьмой',
    'восьмой', 'девятый', 'десятый', 'одиннадцатый', 'двенадцатый', 'тринадцатый',
    'четырнадцатый', 'пятнадцатый', 'шестнадцатый', 'семнадцатый', 'восемнадцатый',
    'девятнадцатый', 'двадцатый', 'двадцать первый', 'двадцать второй',
    'двадцать третий', 'двадцать пятый', 'тридцатый'
  ];

  function agree(lemma, gender) {
    var lastSpace = lemma.lastIndexOf(' ');
    var word = lemma.slice(lastSpace + 1);
    var prefix = lemma.slice(0, lastSpace + 1);
    var forms = AGREEMENT_FORMS[word];
    var index = ({m: 0, f: 1, n: 2, p: 3})[gender];
    if (forms && index !== undefined) return prefix + forms[index];
    return lemma;
  }

  function solve(question) {
    var item = question.item;
    var parts = [['number', question.number], ['adj', question.adj]].filter(function (part) { return part[1]; });
    return parts.map(function (part) {
      return [part[0], agree(part[1], question.plural ? 'p' : item.gender)];
    }).concat([['noun', question.plural ? item.plural : item.word]]);
  }

  function shuffledDraw(values) {
    var remaining = [], previous;
    return function () {
      if (!remaining.length) {
        remaining = values.slice();
        for (var i = remaining.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var swap = remaining[i]; remaining[i] = remaining[j]; remaining[j] = swap;
        }
        var end = remaining.length - 1;
        if (remaining[end] === previous) {
          var other = Math.floor(Math.random() * end);
          remaining[end] = remaining[other];
          remaining[other] = previous;
        }
      }
      previous = remaining.pop();
      return previous;
    };
  }

  function questionGenerator(mode, numberForm) {
    var pool = [];
    NOUNS.forEach(function (item) {
      if (numberForm !== 'plural' && item.gender !== 'p') pool.push({item: item, plural: false});
      if (numberForm !== 'singular' && item.plural) pool.push({item: item, plural: true});
    });
    var nextNoun = shuffledDraw(pool);
    var nextAdjective = mode === 'number' ? null : shuffledDraw(ADJECTIVES);
    var nextOrdinal = mode === 'adjective' ? null : shuffledDraw(ORDINALS);
    return function () {
      var noun = nextNoun();
      return {item: noun.item, plural: noun.plural, adj: nextAdjective && nextAdjective(),
        number: nextOrdinal && nextOrdinal()};
    };
  }

  var STORAGE = 'russian_phrase_practice_v1';
  var DEFAULTS = {mode: 'adjective', seconds: 12, wait: 4, speak: false, numberForm: 'mixed'};
  var SILENT_AUDIO = 'data:audio/wav;base64,UklGRjIAAABXQVZFZm10IBIAAAABAAEAQB8AAEAfAAABAAgAAABmYWN0BAAAAAAAAABkYXRhAAAAAA==';
  var MODES = [
    ['adjective', 'Ot + sifat'], ['number', 'Ot + tartib son'], ['both', 'Ot + sifat + tartib son']
  ];
  var WORD_LABELS = {noun: 'Ot', adj: 'Sifat', number: 'Tartib son'};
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
      page.innerHTML = '<div class="topbar ru-practice-topbar" style="margin:-16px -15px 12px">' +
        '<button type="button" class="icon-btn ghost" id="ru-practice-back" data-act="go" data-arg=\'' + App.arg(back) +
        '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>Ot, sifat, son</h1></div><section class="ru-practice"></section>';
      App.icons(page);
      var box = page.querySelector('.ru-practice');
      var topbar = page.querySelector('.ru-practice-topbar');
      var backButton = page.querySelector('#ru-practice-back');
      var settings = readSettings();
      var interval = null, drawQuestion = null;
      var question = null, round = 0, phase = '', deadline = 0, remainder = 0;
      var timer = null, next = null, answer = null, prompt = null;
      var timerRing = null, timerPhase = null, stage = null;
      var orders = Object.assign({}, settings.orders);
      var voiceAudio = null, speech = null;

      function stopSpeech() {
        var active = speech;
        speech = null;
        if (active && active.engine === 'system') {
          window.TTS.cancel();
          if (active.pausedAt) window.speechSynthesis.resume();
        }
        if (voiceAudio) {
          voiceAudio.onended = voiceAudio.onerror = null;
          voiceAudio.pause();
        }
      }

      function stop() {
        clearInterval(interval);
        interval = null;
        document.removeEventListener('keydown', pauseOnSpace);
        window.removeEventListener('resize', fitWords);
        stopSpeech();
        voiceAudio = null;
      }
      dispose = stop;
      backButton.onclick = function (event) {
        if (interval === null) return;
        event.stopPropagation();
        setup();
      };

      function setup() {
        stop();
        topbar.prepend(backButton);
        topbar.hidden = false;
        backButton.setAttribute('aria-label', 'Orqaga');
        box.innerHTML = '<form class="ru-practice-setup"><fieldset><legend>Mashq rejimi</legend>' +
          '<div class="ru-practice-modes">' + MODES.map(function (mode) {
            return '<label><input type="radio" name="mode" value="' + mode[0] + '"' +
              (settings.mode === mode[0] ? ' checked' : '') + '><span>' + mode[1] + '</span></label>';
          }).join('') + '</div></fieldset>' +
          '<label class="ru-practice-order">Ot shakli<select class="input" name="numberForm">' +
          '<option value="mixed">Birlik va ko‘plik</option><option value="singular">Faqat birlik</option>' +
          '<option value="plural">Faqat ko‘plik</option></select></label>' +
          '<label class="ru-practice-order">So‘zlar ketma-ketligi<select class="input" name="order"></select></label>' +
          '<fieldset class="ru-practice-time-settings"><legend>Vaqt sozlamalari</legend><div class="ru-practice-times">' +
          '<label>Javob uchun vaqt, soniya<input class="input" type="number" name="seconds" min="1" max="300" step="1" required></label>' +
          '<label>Javobdan keyin kutish, soniya<input class="input" type="number" name="wait" min="1" max="300" step="1" required></label></div></fieldset>' +
          '<label class="ru-practice-speech"><input type="checkbox" role="switch" name="speak">Javobni ovoz chiqarib aytish</label>' +
          '<button class="btn" type="submit"><span data-icon="play" data-icon-size="17"></span>Mashqni boshlash</button></form>';
        App.icons(box);
        var form = box.querySelector('form');
        form.elements.seconds.value = settings.seconds;
        form.elements.wait.value = settings.wait;
        form.elements.speak.checked = settings.speak === true;
        form.elements.numberForm.value = settings.numberForm;
        if (!form.elements.numberForm.value) form.elements.numberForm.value = DEFAULTS.numberForm;
        if (!form.elements.mode.value) form.elements.mode[0].checked = true;
        var orderSelect = form.elements.order;
        function updateOrders() {
          var mode = form.elements.mode.value;
          var choices = ORDERS[mode].concat('random');
          orderSelect.innerHTML = choices.map(function (value) {
            var label = value === 'random' ? 'Tasodifiy tartib' : value.split(' ').map(function (word) { return WORD_LABELS[word]; }).join(' → ');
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
            wait: form.elements.wait.valueAsNumber, orders: orders, speak: form.elements.speak.checked,
            numberForm: form.elements.numberForm.value };
          try { localStorage.setItem(STORAGE, JSON.stringify(settings)); } catch (_) {}
          if (settings.speak) {
            if (window.TTS) window.TTS.prime();
            voiceAudio = new Audio(SILENT_AUDIO);
            voiceAudio.play().catch(function () {});
          }
          drawQuestion = questionGenerator(mode, settings.numberForm);
          round = 0;
          play();
        };
      }

      function play() {
        backButton.setAttribute('aria-label', 'Mashq sozlamalariga qaytish');
        box.innerHTML = '<div class="ru-practice-stage"><header class="ru-practice-question-head">' +
          '<span id="ru-round" class="ru-practice-round"></span><h2 id="ru-instruction"></h2></header>' +
          '<div id="ru-prompt"></div><div id="ru-answer" class="ru-practice-answer" lang="ru" aria-live="polite" hidden></div>' +
          '<div class="ru-practice-countdown"><div class="ru-practice-dial"><div class="ru-practice-dial-center">' +
          '<span id="ru-timer" role="timer" aria-describedby="ru-timer-phase" aria-keyshortcuts="Space"></span>' +
          '</div></div><span id="ru-timer-phase"></span></div></div>';
        stage = box.querySelector('.ru-practice-stage');
        stage.appendChild(backButton);
        topbar.hidden = true;
        timer = box.querySelector('#ru-timer');
        timerRing = box.querySelector('.ru-practice-dial');
        timerPhase = box.querySelector('#ru-timer-phase');
        next = box.querySelector('#ru-round');
        answer = box.querySelector('#ru-answer');
        prompt = box.querySelector('#ru-prompt');
        nextQuestion();
        interval = setInterval(tick, 100);
        document.addEventListener('keydown', pauseOnSpace);
        window.addEventListener('resize', fitWords);
      }

      function fitWords() {
        if (phase !== 'question') return;
        var row = prompt.firstElementChild;
        stage.style.removeProperty('--ru-fitted-font');
        if (row.scrollWidth <= row.clientWidth) return;
        var style = getComputedStyle(row);
        var gap = parseFloat(style.columnGap) * (row.children.length - 1);
        var wordWidth = Array.from(row.children).reduce(function (sum, word) {
          return sum + word.getBoundingClientRect().width;
        }, 0);
        var available = row.clientWidth - gap - 1;
        stage.style.setProperty('--ru-fitted-font',
          Math.max(12, parseFloat(style.fontSize) * available / wordWidth) + 'px');
      }

      function pauseOnSpace(event) {
        if (event.defaultPrevented || (event.code !== 'Space' && event.key !== ' ') ||
            event.ctrlKey || event.altKey || event.metaKey || App._sheet) return;
        event.preventDefault();
        if (!event.repeat) togglePause();
      }

      function nextQuestion() {
        if (speech) stopSpeech();
        question = drawQuestion();
        round++;
        phase = 'question';
        deadline = Date.now() + settings.seconds * 1000;
        remainder = 0;
        next.textContent = 'Savol ' + round;
        answer.hidden = true;
        answer.textContent = '';
        stage.classList.remove('is-answer', 'is-paused');
        var q = question;
        stage.querySelector('#ru-instruction').textContent = q.plural
          ? (q.item.gender === 'p' ? 'Ko‘plikda moslang' : 'Ko‘plikka o‘tkazing')
          : 'Jinsga moslang';
        var words = {noun: q.item.word, adj: q.adj, number: q.number};
        var choices = ORDERS[settings.mode];
        var selected = orders[settings.mode];
        var order = selected === 'random' ? choices[Math.floor(Math.random() * choices.length)] :
          (choices.includes(selected) ? selected : choices[0]);
        prompt.innerHTML = '<div class="ru-practice-words" lang="ru">' + order.split(' ').map(function (key) {
            return '<span class="ru-word-' + key + '">' + App.esc(words[key]) + '</span>';
          }).join('') + '</div>';
        fitWords();
        tick();
      }

      function reveal() {
        phase = 'answer';
        deadline = Date.now() + settings.wait * 1000;
        remainder = 0;
        stage.classList.add('is-answer');
        var parts = solve(question);
        answer.innerHTML = parts.map(function (part) {
          return '<span class="ru-word-' + part[0] + '">' + App.esc(part[1]) + '</span>';
        }).join(' ');
        answer.hidden = false;
        if (settings.speak) speakAnswer(parts.map(function (part) { return part[1]; }).join(' '));
        tick();
      }

      function playAudio(job) {
        voiceAudio.play().catch(function () {
          if (speech === job && deadline) speech = null;
        });
      }

      function speakAnswer(text) {
        var job = { expires: Date.now() + 8000, engine: 'system', pausedAt: 0 };
        speech = job;
        function fallback() {
          if (speech !== job) return;
          if (job.pausedAt && window.speechSynthesis) window.speechSynthesis.resume();
          job.engine = 'audio';
          voiceAudio.onended = voiceAudio.onerror = function () {
            if (speech === job) speech = null;
          };
          voiceAudio.src = '/api?action=tts_audio&lang=ru&text=' + encodeURIComponent(text);
          if (deadline) playAudio(job);
        }
        var tts = window.TTS;
        if (!tts || !tts.ok() || !tts.voicesFor('ru-RU').length) { fallback(); return; }
        tts.speak(text, {lang: 'ru-RU', rate: 0.9}, function (error) {
          if (speech !== job) return;
          if (error) fallback();
          else speech = null;
        });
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
        stage.classList.toggle('is-paused', !deadline);
        if (speech) {
          if (!deadline) {
            speech.pausedAt = Date.now();
            if (speech.engine === 'audio') voiceAudio.pause();
            else window.speechSynthesis.pause();
          } else {
            if (speech.pausedAt) speech.expires += Date.now() - speech.pausedAt;
            speech.pausedAt = 0;
            if (speech.engine === 'audio') playAudio(speech);
            else window.speechSynthesis.resume();
          }
        }
        tick();
      }

      function tick() {
        var left = deadline ? deadline - Date.now() : remainder;
        if (deadline && left <= 0) {
          if (phase === 'question') reveal();
          else if (!speech || Date.now() >= speech.expires) nextQuestion();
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
