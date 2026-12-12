/* Rus tili: sifat va tartib sonni otning jinsi va soniga moslash. */
(function () {
  'use strict';

  // «Словарь 5000»: 100 common nouns and 100 adjectives from the source.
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
    ['ворота', 'ворота', 'p'], ['глава', 'главы', 'f'], ['задача', 'задачи', 'f'],
    ['неделя', 'недели', 'f'], ['встреча', 'встречи', 'f'], ['ответ', 'ответы', 'm'],
    ['способ', 'способы', 'm'], ['причина', 'причины', 'f'], ['мнение', 'мнения', 'n'],
    ['период', 'периоды', 'm'], ['открытие', 'открытия', 'n'], ['доля', 'доли', 'f'],
    ['вокзал', 'вокзалы', 'm'], ['помощь', null, 'f'], ['еда', null, 'f'],
    ['разговор', 'разговоры', 'm'], ['мера', 'меры', 'f'], ['житель', 'жители', 'm'],
    ['фильм', 'фильмы', 'm'], ['бок', 'бока', 'm'], ['муж', 'мужья', 'm'],
    ['ученик', 'ученики', 'm'], ['коллега', 'коллеги', 'm'], ['поездка', 'поездки', 'f'],
    ['возраст', 'возрасты', 'm'], ['осень', 'осени', 'f'], ['сестра', 'сёстры', 'f'],
    ['рынок', 'рынки', 'm'], ['список', 'списки', 'm']
  ];
  var NOUNS = Object.keys(NOUNS_BY_GENDER).reduce(function (nouns, gender) {
    return nouns.concat(NOUNS_BY_GENDER[gender].map(function (word) {
      return {gender: gender, word: word, plural: PLURAL_FORMS[word]};
    }));
  }, []).concat(EXTRA_NOUNS.map(function (entry) {
    return {word: entry[0], plural: entry[1], gender: entry[2]};
  }));
  // Each entry lists nouns that work with this adjective in a short, standalone phrase.
  var ADJECTIVE_NOUNS = {
    новый: 'дом друг год машина книга школа слово письмо решение кафе пальто очки брюки',
    хороший: 'человек друг день голос результат работа книга школа место качество письмо кафе',
    должный: 'уровень порядок',
    последний: 'день час вопрос глава письмо слово место поезд',
    российский: 'город театр школа компания государство общество поезд',
    высокий: 'дом уровень голос стул дерево',
    русский: 'язык театр город книга слово имя',
    общий: 'вопрос результат порядок цель работа решение дело место',
    главный: 'вопрос закон город результат цель проблема слово условие решение',
    государственный: 'закон суд система власть школа организация средство',
    маленький: 'ребёнок дом город комната машина слово яйцо яблоко дерево',
    любой: 'день город человек книга слово имя число место',
    полный: 'час день жизнь список сутки',
    молодой: 'человек портной отец брат женщина мать дерево',
    советский: 'театр город школа книга машина общество государство',
    разный: 'вопрос способ книга машина причина слово мнение',
    настоящий: 'друг человек голос жизнь имя письмо яблоко дело каникулы',
    всякий: 'случай человек работа дело',
    военный: 'город суд поезд система власть организация действие',
    иной: 'взгляд путь способ порядок сторона причина решение слово',
    нужный: 'день момент вопрос книга комната слово условие средство',
    далёкий: 'год город страна место век',
    основной: 'вопрос закон результат путь задача цель условие слово средство',
    важный: 'вопрос день закон результат глава работа статья цель решение письмо',
    собственный: 'дом голос взгляд машина книга место имя дело кафе',
    политический: 'вопрос процесс закон власть система деятельность решение действие',
    многий: 'год человек день страна слово причина',
    ранний: 'час поезд период пора история развитие письмо',
    близкий: 'друг человек город страна место',
    великий: 'человек город народ страна сила дело открытие',
    простой: 'вопрос случай ответ стул работа форма решение слово действие',
    равный: 'уровень результат сила доля право число условие',
    живой: 'человек голос язык дерево общество',
    известный: 'человек город театр портной женщина книга история имя',
    следующий: 'год день вопрос поезд часть глава группа место письмо действие',
    крупный: 'город результат компания организация дело государство яблоко',
    связанный: 'вопрос задача проблема',
    экономический: 'процесс закон уровень проблема система деятельность развитие решение',
    огромный: 'дом город стол сила страна работа проблема дерево крыло',
    московский: 'театр суд вокзал школа улица компания кафе',
    скорый: 'поезд результат помощь решение',
    готовый: 'ответ результат стол работа еда решение письмо средство',
    социальный: 'вопрос процесс система проблема группа действие общество',
    подобный: 'случай вопрос результат проблема история действие решение',
    современный: 'город театр язык школа машина система общество кафе',
    данный: 'вопрос случай закон момент статья система слово условие',
    сильный: 'человек голос народ рука женщина сторона действие',
    серьёзный: 'вопрос случай разговор работа проблема цель дело решение',
    федеральный: 'закон суд уровень власть система организация',
    особый: 'случай порядок вид задача цель форма условие средство',
    внутренний: 'голос порядок сторона сила связь дело развитие',
    рабочий: 'день час стол процесс группа комната место время',
    различный: 'вид путь город страна форма слово средство условие',
    единственный: 'друг сын вопрос причина дочь цель место решение средство',
    целый: 'год день час месяц век ночь книга яблоко',
    лёгкий: 'вопрос стул работа машина пальто средство действие',
    международный: 'язык процесс суд связь компания организация право',
    необходимый: 'вопрос результат работа мера возможность условие действие средство',
    местный: 'житель театр поезд язык власть школа дорога кафе',
    похожий: 'случай вопрос друг машина история лицо имя слово',
    человеческий: 'голос взгляд глаз жизнь рука душа лицо общество',
    американский: 'город фильм язык компания школа государство общество',
    небольшой: 'дом стол город книга машина статья кафе яблоко яйцо комната',
    знакомый: 'человек голос город слово лицо имя место',
    общественный: 'процесс суд порядок жизнь организация деятельность дело',
    правый: 'глаз бок рука сторона нога крыло плечо ухо ворота',
    широкий: 'стол взгляд путь улица дорога возможность плечо ворота',
    бывший: 'друг муж ученик жена государство',
    дорогой: 'друг сын брат машина книга пальто средство кафе',
    определённый: 'день закон вид уровень цель форма место слово условие',
    интересный: 'вопрос случай город театр работа книга история статья место',
    отдельный: 'вопрос случай стол часть группа комната слово место решение',
    национальный: 'язык театр закон система власть организация государство',
    тяжёлый: 'день случай стол работа машина пальто стул',
    мировой: 'процесс результат уровень война история развитие общество',
    единый: 'закон порядок вид система форма цель условие государство',
    короткий: 'день час вопрос взгляд поездка дорога слово письмо',
    возможный: 'вопрос случай путь результат причина проблема условие решение',
    добрый: 'друг человек день женщина душа мама дело слово',
    средний: 'уровень возраст результат школа группа число качество',
    сложный: 'вопрос случай путь результат работа задача слово решение',
    прошлый: 'год день месяц век неделя ночь встреча письмо',
    красивый: 'город дом голос женщина машина книга комната слово имя дерево',
    длинный: 'день стол язык поезд улица дорога слово письмо ножницы',
    страшный: 'день случай взгляд война история ночь слово',
    реальный: 'случай результат человек сила возможность цель дело решение',
    научный: 'вопрос процесс результат работа статья школа общество',
    остальной: 'вопрос день случай человек часть работа группа место слово',
    низкий: 'дом голос уровень стол стул дерево',
    поздний: 'час вечер поезд пора осень письмо',
    старший: 'брат сын ребёнок учитель сестра дочь группа',
    чистый: 'стол голос язык рука вода комната место пальто',
    больной: 'человек друг ребёнок глаз зуб мать рука ухо',
    специальный: 'закон поезд вопрос система группа форма место средство ножницы очки',
    финансовый: 'год результат рынок система проблема компания дело средство',
    чужой: 'дом город голос язык страна машина дело имя письмо деньги',
    детский: 'голос театр стул книга школа комната пальто кафе группа',
    прочий: 'вопрос случай вид часть проблема статья условие действие',
    гражданский: 'суд закон процесс власть организация право общество',
    странный: 'вопрос случай взгляд голос человек работа история лицо слово'
  };
  // These adjectives or noun senses are natural only in the indicated number.
  var PLURAL_ONLY_ADJECTIVES = new Set(['многий', 'разный', 'различный', 'остальной', 'прочий']);
  var SINGULAR_ONLY_ADJECTIVES = new Set(['единственный']);
  var SINGULAR_ONLY_NOUNS = new Set(['раз', 'свет', 'вода', 'любовь', 'деятельность', 'развитие']);
  var SINGULAR_ONLY_PAIRS = {
    полный: new Set(['жизнь']), добрый: new Set(['день']), чистый: new Set(['язык'])
  };
  // Unambiguous sequence limits, [singular, plural]. Plural ordinals describe parallel series.
  var ORDINAL_LIMITS = {
    раз: [30, 0], год: [30, 3], день: [30, 3], час: [24, 3], месяц: [12, 3], век: [21, 0],
    вопрос: [30, 3], дом: [30, 3], случай: [30, 3], ребёнок: [7, 3],
    город: [30, 3], закон: [30, 3], результат: [30, 3], стол: [30, 3],
    процесс: [30, 3], уровень: [30, 3], путь: [10, 3], поезд: [30, 3],
    брат: [7, 3], сын: [7, 3], учитель: [10, 3], дочь: [7, 3],
    часть: [30, 3], глава: [30, 3], машина: [30, 3], проблема: [30, 3],
    книга: [30, 3], статья: [30, 3], группа: [30, 3], минута: [30, 3],
    улица: [30, 3], дорога: [10, 3], школа: [30, 3], комната: [30, 3],
    задача: [30, 3], неделя: [30, 3], встреча: [30, 3], ночь: [30, 3],
    дело: [30, 3], слово: [30, 3], место: [30, 3], решение: [30, 3],
    имя: [10, 3], число: [30, 3], условие: [30, 3], действие: [30, 3],
    письмо: [30, 3], яблоко: [30, 3], яйцо: [30, 3], сутки: [0, 30],
    каникулы: [0, 3]
  };
  // Use explicitly reviewed modifier pairs when the ordinal already determines a position.
  var ORDINAL_ADJECTIVES = {
    год: 'новый', день: 'рабочий', час: 'рабочий', вопрос: 'сложный важный интересный простой',
    дом: 'новый высокий небольшой красивый', город: 'крупный российский',
    ребёнок: 'маленький', уровень: 'высокий', поезд: 'скорый военный',
    часть: 'отдельный', глава: 'важный', машина: 'новый дорогой',
    проблема: 'серьёзный', книга: 'новый русский интересный',
    статья: 'научный интересный', группа: 'рабочий детский',
    школа: 'новый государственный', комната: 'отдельный небольшой',
    задача: 'сложный', дело: 'настоящий',
    слово: 'новый русский короткий', решение: 'возможный готовый',
    условие: 'необходимый', действие: 'необходимый', письмо: 'короткий новый',
    яблоко: 'небольшой', яйцо: 'небольшой',
    сутки: 'полный', каникулы: 'настоящий'
  };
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
    тридцатый: ['тридцатый', 'тридцатая', 'тридцатое', 'тридцатые'],
    большой: ['большой', 'большая', 'большое', 'большие'],
    красный: ['красный', 'красная', 'красное', 'красные'],
    синий: ['синий', 'синяя', 'синее', 'синие'],
    зелёный: ['зелёный', 'зелёная', 'зелёное', 'зелёные']
  };
  var ORDINALS = [
    'первый', 'второй', 'третий', 'четвёртый', 'пятый', 'шестой', 'седьмой',
    'восьмой', 'девятый', 'десятый', 'одиннадцатый', 'двенадцатый', 'тринадцатый',
    'четырнадцатый', 'пятнадцатый', 'шестнадцатый', 'семнадцатый', 'восемнадцатый',
    'девятнадцатый', 'двадцатый', 'двадцать первый', 'двадцать второй',
    'двадцать третий', 'двадцать пятый', 'тридцатый'
  ];

  var ORDINAL_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 25, 30];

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
    var agreement = parts.map(function (part) {
      return [part[0], agree(part[1], question.plural ? 'p' : item.gender)];
    });
    if (question.demonstrative) agreement.unshift(['demonstrative', question.demonstrative]);
    return agreement.concat([['noun', question.plural ? item.plural : item.word]]);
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
        if (end > 0 && remaining[end] === previous) {
          var other = Math.floor(Math.random() * end);
          remaining[end] = remaining[other];
          remaining[other] = previous;
        }
      }
      previous = remaining.pop();
      return previous;
    };
  }

  function adjectivePairs(item, plural) {
    return Object.keys(ADJECTIVE_NOUNS).filter(function (adjective) {
      if (plural && (SINGULAR_ONLY_ADJECTIVES.has(adjective) ||
          SINGULAR_ONLY_PAIRS[adjective]?.has(item.word))) return false;
      if (!plural && PLURAL_ONLY_ADJECTIVES.has(adjective)) return false;
      return ADJECTIVE_NOUNS[adjective].split(' ').includes(item.word);
    });
  }

  function questionGenerator(mode) {
    var groups = {m: [], f: [], n: [], p: []};
    NOUNS.forEach(function (item) {
      [false, true].forEach(function (plural) {
        if (plural) {
          if (!item.plural || SINGULAR_ONLY_NOUNS.has(item.word)) return;
        } else if (item.gender === 'p') return;

        var adjectives = mode === 'number' ? [null] : adjectivePairs(item, plural);
        if (mode === 'both') {
          var compatible = (ORDINAL_ADJECTIVES[item.word] || '').split(' ');
          adjectives = adjectives.filter(function (word) { return compatible.includes(word); });
        }
        var limit = ORDINAL_LIMITS[item.word]?.[plural ? 1 : 0] || 0;
        var ordinals = mode === 'adjective' ? [null] : ORDINALS.filter(function (_, index) {
          return ORDINAL_VALUES[index] <= limit;
        });
        if (!adjectives.length || !ordinals.length) return;

        var questions = [];
        adjectives.forEach(function (adj) {
          ordinals.forEach(function (number) { questions.push({item: item, plural: plural, adj: adj, number: number}); });
        });
        groups[plural ? 'p' : item.gender].push(shuffledDraw(questions));
      });
    });

    // In mixed practice each gender and the plural get one turn per shuffled cycle.
    var nextGroup = shuffledDraw(Object.values(groups).filter(function (group) {
      return group.length;
    }).map(shuffledDraw));
    return function () {
      var nextNoun = nextGroup();
      var nextCombination = nextNoun();
      return nextCombination();
    };
  }

  var DEMONSTRATIVES = {
    near: {m: 'этот', f: 'эта', n: 'это', p: 'эти'},
    far: {m: 'тот', f: 'та', n: 'то', p: 'те'}
  };
  var PICTURE_NOUNS = {
    дом: '🏠', город: '🏙️', поезд: '🚆', стул: '🪑',
    ребёнок: '🧒', зуб: '🦷', машина: '🚗', книга: '📕',
    школа: '🏫', рука: '✋', дверь: '🚪',
    письмо: '✉️', дерево: '🌳', яйцо: '🥚', яблоко: '🍎',
    пальто: '🧥', такси: '🚕', кафе: '☕',
    деньги: '💵', ножницы: '✂️', очки: '👓', брюки: '👖'
  };

  function demonstrativeGenerator(mode) {
    var groups = {m: [], f: [], n: [], p: []};
    NOUNS.forEach(function (item) {
      if (!PICTURE_NOUNS[item.word]) return;
      [false, true].forEach(function (plural) {
        if (plural && !item.plural) return;
        if (!plural && item.gender === 'p') return;
        var adjectives = mode === 'demonstrativeAdjective' ? adjectivePairs(item, plural) : [null];
        if (adjectives.length) {
          groups[plural ? 'p' : item.gender].push({item: item, nextAdjective: shuffledDraw(adjectives)});
        }
      });
    });
    var rounds = [];
    Object.keys(groups).forEach(function (gender) {
      if (!groups[gender].length) return;
      var draw = shuffledDraw(groups[gender]);
      ['near', 'far'].forEach(function (distance) {
        rounds.push({gender: gender, distance: distance, draw: draw});
      });
    });
    var nextRound = shuffledDraw(rounds);
    return function () {
      var round = nextRound();
      var entry = round.draw();
      var item = entry.item;
      var plural = round.gender === 'p';
      return {
        item: item, plural: plural, picture: PICTURE_NOUNS[item.word],
        distance: round.distance, demonstrative: DEMONSTRATIVES[round.distance][round.gender],
        adj: entry.nextAdjective()
      };
    };
  }

  function distanceScene(question) {
    var quantity = question.plural && question.item.gender !== 'p' ? 2 : 1;
    var objects = Array(quantity).fill(question.picture).join('');
    return '<div class="ru-distance-scene">' +
      [['near', 'Yaqin'], ['far', 'Uzoq']].map(function (distance) {
        var target = question.distance === distance[0];
        return '<div class="ru-distance-card ru-distance-' + distance[0] + (target ? ' is-target' : '') + '">' +
          '<span class="ru-distance-picture" aria-hidden="true">' + App.esc(objects) + '</span>' +
          '<span>' + distance[1] + (target ? '<span class="ru-distance-target"> · Tanlangan</span>' : '') +
          '</span></div>';
      }).join('') + '</div>';
  }

  // Compare two instances of the same noun so the second one can be omitted.
  var COMPARISON_PAIRS = {
    дом: ['height'], город: ['size'], поезд: ['size'], стул: ['size'],
    машина: ['size'], книга: ['books'], школа: ['size'], дверь: ['height'],
    дерево: ['height', 'size'], письмо: ['size'], яйцо: ['size'], яблоко: ['apples', 'size'],
    очки: ['size'], ножницы: ['size']
  };
  var COMPARISON_TRAITS = {
    height: [{adjective: 'высокий', shape: 'tall'}, {adjective: 'низкий', shape: 'short'}],
    size: [{adjective: 'большой', shape: 'large'}, {adjective: 'маленький', shape: 'small'}],
    books: [{adjective: 'красный', icon: '📕'}, {adjective: 'синий', icon: '📘'}],
    apples: [{adjective: 'красный', icon: '🍎'}, {adjective: 'зелёный', icon: '🍏'}]
  };

  function comparisonGenerator() {
    var groups = {m: [], f: [], n: [], p: []};
    NOUNS.forEach(function (item) {
      var pairs = COMPARISON_PAIRS[item.word];
      if (!pairs) return;
      if (item.gender !== 'p') groups[item.gender].push(item);
      if (item.plural) groups.p.push(item);
    });
    var nextGroup = shuffledDraw(Object.keys(groups).filter(function (gender) {
      return groups[gender].length;
    }).map(function (gender) {
      return {gender: gender, nextItem: shuffledDraw(groups[gender])};
    }));
    return function () {
      var group = nextGroup();
      var item = group.nextItem();
      var pairs = COMPARISON_PAIRS[item.word];
      var traits = COMPARISON_TRAITS[pairs[Math.floor(Math.random() * pairs.length)]];
      var nearIndex = Math.floor(Math.random() * traits.length);
      return {item: item, gender: group.gender, plural: group.gender === 'p',
        near: traits[nearIndex], far: traits[1 - nearIndex], comparison: true};
    };
  }

  function comparisonSolution(question) {
    var gender = question.gender;
    var near = DEMONSTRATIVES.near[gender];
    var noun = question.plural ? question.item.plural : question.item.word;
    return near[0].toUpperCase() + near.slice(1) + ' ' + noun + ' ' +
      agree(question.near.adjective, gender) + ', а ' + DEMONSTRATIVES.far[gender] +
      ' — ' + agree(question.far.adjective, gender) + '.';
  }

  function comparisonScene(question) {
    var quantity = question.plural && question.item.gender !== 'p' ? 2 : 1;
    return '<div class="ru-distance-scene ru-comparison-scene">' +
      [['near', 'Yaqin'], ['far', 'Uzoq']].map(function (distance) {
        var trait = question[distance[0]];
        var icon = trait.icon || PICTURE_NOUNS[question.item.word];
        var objects = Array(quantity).fill(icon).join('');
        return '<div class="ru-distance-card ru-comparison-card">' +
          '<span>' + distance[1] + '</span>' +
          '<span class="ru-distance-picture ru-comparison-picture ' + (trait.shape || '') +
          '" aria-hidden="true">' + App.esc(objects) + '</span>' +
          '<span class="ru-comparison-clue" lang="ru">' + App.esc(trait.adjective) + '</span></div>';
      }).join('') + '</div>';
  }

  function demonstrativePrompt(question) {
    var noun = question.plural ? question.item.plural : question.item.word;
    var solution = question.comparison ? comparisonSolution(question) :
      solve(question).map(function (part) { return part[1]; }).join(' ');
    var scene = question.comparison ? comparisonScene(question) : distanceScene(question);
    // Both layers occupy one grid cell so the answer never shifts the timer or pictures.
    return scene + '<div class="ru-demonstrative-words' +
      (question.comparison ? ' ru-comparison-words' : '') + '" lang="ru" aria-live="polite" aria-atomic="true">' +
      '<span class="ru-demonstrative-question"><span class="ru-word-noun">' + App.esc(noun) + '</span>' +
      (question.adj ? ' <span class="ru-word-adj">' + App.esc(question.adj) + '</span>' : '') +
      '</span><span class="ru-demonstrative-answer" aria-hidden="true">' + App.esc(solution) + '</span></div>';
  }

  var STORAGE = 'russian_phrase_practice_v1';
  var DEFAULTS = {mode: 'adjective', seconds: 12, wait: 4, speak: true};
  var SILENT_AUDIO = 'data:audio/wav;base64,UklGRjIAAABXQVZFZm10IBIAAAABAAEAQB8AAEAfAAABAAgAAABmYWN0BAAAAAAAAABkYXRhAAAAAA==';
  var MODES = [
    ['adjective', 'Ot + sifat'], ['number', 'Ot + tartib son'], ['both', 'Ot + sifat + tartib son']
  ];
  var DEMONSTRATIVE_MODES = [
    ['demonstrative', 'Rasmga qarab aytish'],
    ['demonstrativeAdjective', 'Sifatni ham moslash'],
    ['demonstrativeComparison', 'Rasmlarni solishtirish']
  ];
  var WORD_LABELS = {noun: 'Ot', adj: 'Sifat', number: 'Tartib son'};
  var ORDERS = {
    adjective: ['noun adj', 'adj noun'],
    number: ['noun number', 'number noun'],
    both: ['noun adj number', 'noun number adj', 'adj noun number',
      'adj number noun', 'number noun adj', 'number adj noun']
  };

  function readSettings(storage, defaults) {
    try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(storage))); }
    catch (_) { return Object.assign({}, defaults); }
  }

  function practiceButton(topic, id) {
    if (topic.lang !== 'russian') return '';
    var title = String(topic.name || '').trim().replace(/^\d+[.)]\s*/, '');
    var demonstratives = /^ko['‘’ʻʼ`]?rsatish\s+olmoshlari(?:\s*\(указательные местоимения\))?$/i.test(title) ||
      /^указательные местоимения$/i.test(title);
    if (!demonstratives && !/^ot\s*,\s*sifat\s*,\s*son$/i.test(title)) return '';
    return '<button type="button" class="icon-btn ghost ru-practice-launch" data-act="go" data-arg=\'' +
      App.arg({ v: 'ru_phrase_practice', p: { id: id, demonstratives: demonstratives } }) +
      '\' aria-label="Mashq" title="Mashq"><span data-icon="play" data-icon-size="19"></span></button>';
  }

  var dispose = null;
  App.russianPhrasePracticeButton = practiceButton;
  App.view('ru_phrase_practice', {
    nav: 'languages',
    render: function (page, params) {
      if (dispose) dispose();
      var demonstratives = params.demonstratives === true || params.demonstratives === 'true';
      var modes = demonstratives ? DEMONSTRATIVE_MODES : MODES;
      var storage = demonstratives ? 'russian_demonstrative_practice_v1' : STORAGE;
      var defaults = demonstratives ? Object.assign({}, DEFAULTS, {mode: 'demonstrative', speak: true}) : DEFAULTS;
      var back = params.id
        ? {v: 'grammar_topic', p: {lang: 'russian', id: params.id}}
        : {v: 'grammar', p: {lang: 'russian'}};
      page.innerHTML = '<div class="topbar ru-practice-topbar" style="margin:-16px -15px 12px">' +
        '<button type="button" class="icon-btn ghost" id="ru-practice-back" data-act="go" data-arg=\'' + App.arg(back) +
        '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>' + (demonstratives ? 'Ko‘rsatish olmoshlari' : 'Ot, sifat, son') +
        '</h1></div><section class="ru-practice"></section>';
      App.icons(page);
      var box = page.querySelector('.ru-practice');
      var topbar = page.querySelector('.ru-practice-topbar');
      var backButton = page.querySelector('#ru-practice-back');
      var settings = readSettings(storage, defaults);
      if (!demonstratives && window.YordamchiShell?.platform === 'android' && !settings.speechConfigured) {
        settings.speak = true;
      }
      var interval = null, drawQuestion = null;
      var question = null, round = 0, phase = '', deadline = 0, remainder = 0;
      var timer = null, next = null, prompt = null;
      var timerRing = null, timerPhase = null, stage = null;
      var orders = Object.assign({}, settings.orders);
      var voiceAudio = null, speech = null, speechErrorShown = false;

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
          '<div class="ru-practice-modes">' + modes.map(function (mode) {
            return '<label><input type="radio" name="mode" value="' + mode[0] + '"' +
              (settings.mode === mode[0] ? ' checked' : '') + '><span>' + mode[1] + '</span></label>';
          }).join('') + '</div></fieldset>' +
          (demonstratives ? '' :
            '<label class="ru-practice-order">So‘zlar ketma-ketligi<select class="input" name="order"></select></label>') +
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
        if (!form.elements.mode.value) form.elements.mode[0].checked = true;
        var orderSelect = form.elements.order;
        function updateOrders() {
          if (!orderSelect) return;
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
          if (orderSelect) orders[mode] = orderSelect.value;
          settings = { mode: mode, seconds: form.elements.seconds.valueAsNumber,
            wait: form.elements.wait.valueAsNumber, orders: orders, speak: form.elements.speak.checked,
            speechConfigured: true };
          try { localStorage.setItem(storage, JSON.stringify(settings)); } catch (_) {}
          if (settings.speak) {
            if (window.TTS) window.TTS.prime();
            voiceAudio = new Audio(SILENT_AUDIO);
            voiceAudio.play().catch(function () {});
          }
          if (mode === 'demonstrativeComparison') {
            drawQuestion = comparisonGenerator();
          } else {
            drawQuestion = demonstratives ? demonstrativeGenerator(mode) :
              questionGenerator(mode);
          }
          round = 0;
          play();
        };
      }

      function play() {
        backButton.setAttribute('aria-label', 'Mashq sozlamalariga qaytish');
        var dial = demonstratives ? 'div' : 'button';
        box.innerHTML = '<div class="ru-practice-stage"><header class="ru-practice-question-head">' +
          '<span id="ru-round" class="ru-practice-round"></span><h2 id="ru-instruction"></h2></header>' +
          '<div id="ru-prompt"></div>' +
          '<div class="ru-practice-countdown"><' + dial + ' class="ru-practice-dial"' +
          (demonstratives ? '' : ' type="button" aria-label="Taymerni to‘xtatish"') +
          '><span class="ru-practice-dial-center">' +
          '<span id="ru-timer" role="timer" aria-describedby="ru-timer-phase" aria-keyshortcuts="Space"></span>' +
          '</span></' + dial + '><span id="ru-timer-phase"></span></div></div>';
        stage = box.querySelector('.ru-practice-stage');
        stage.appendChild(backButton);
        topbar.hidden = true;
        timer = box.querySelector('#ru-timer');
        timerRing = box.querySelector('.ru-practice-dial');
        if (!demonstratives) timerRing.addEventListener('click', togglePause);
        timerPhase = box.querySelector('#ru-timer-phase');
        next = box.querySelector('#ru-round');
        prompt = box.querySelector('#ru-prompt');
        nextQuestion();
        interval = setInterval(tick, 100);
        document.addEventListener('keydown', pauseOnSpace);
        window.addEventListener('resize', fitWords);
      }

      function fitWords() {
        if (demonstratives) return;
        var row = prompt.querySelector('.ru-carousel-current .ru-practice-words');
        if (!row) return;
        if (phase === 'question') stage.style.removeProperty('--ru-fitted-font');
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
        stage.classList.remove('is-paused');
        var q = question;
        var instruction = stage.querySelector('#ru-instruction');
        var content;
        if (demonstratives) {
          instruction.textContent = q.comparison ? 'Ikki rasmni bitta gapda solishtiring' :
            (q.adj ? 'Olmosh va sifatni moslang' : 'Ko‘rsatish olmoshini ayting');
          content = demonstrativePrompt(q);
        } else {
          instruction.textContent = 'Otga moslang';
          var words = {noun: q.plural ? q.item.plural : q.item.word, adj: q.adj, number: q.number};
          var choices = ORDERS[settings.mode];
          var selected = orders[settings.mode];
          var order = selected === 'random' ? choices[Math.floor(Math.random() * choices.length)] :
            (choices.includes(selected) ? selected : choices[0]);
          content = '<div class="ru-phrase-cards"><div class="ru-phrase-card">' +
            '<span class="ru-phrase-label">Savol</span><div class="ru-practice-words" lang="ru">' +
            order.split(' ').map(function (key) {
              return '<span class="ru-word-' + key + '">' + App.esc(words[key]) + '</span>';
            }).join(' ') + '</div></div>' +
            '<div class="ru-phrase-card ru-phrase-answer" hidden>' +
            '<span class="ru-phrase-label">Javob</span><div lang="ru" aria-live="polite"></div></div></div>';
        }
        if (demonstratives) {
          prompt.innerHTML = round > 1 ? '<div class="ru-next-question">' + content + '</div>' : content;
        } else {
          var previous = prompt.firstElementChild;
          prompt.innerHTML = '<div class="ru-carousel-current">' + content + '</div>';
          if (previous && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            previous.className = 'ru-carousel-out';
            previous.setAttribute('aria-hidden', 'true');
            var incoming = prompt.firstElementChild;
            incoming.classList.add('ru-carousel-in');
            prompt.appendChild(previous);
            previous.addEventListener('animationend', function () { previous.remove(); }, {once: true});
          }
        }
        fitWords();
        tick();
      }

      function reveal() {
        phase = 'answer';
        deadline = Date.now() + settings.wait * 1000;
        remainder = 0;
        timer.textContent = '0';
        timerRing.style.setProperty('--ru-remaining', '0%');
        var spoken;
        if (demonstratives) {
          var row = prompt.querySelector('.ru-demonstrative-words');
          var solution = row.querySelector('.ru-demonstrative-answer');
          row.classList.add('is-inline-answer');
          row.querySelector('.ru-demonstrative-question').setAttribute('aria-hidden', 'true');
          solution.removeAttribute('aria-hidden');
          spoken = solution.textContent;
        } else {
          spoken = revealInPlace();
        }
        if (settings.speak) speakAnswer(spoken);
      }

      function revealInPlace() {
        var card = prompt.querySelector('.ru-carousel-current .ru-phrase-answer');
        var text = solve(question).map(function (part) { return part[1]; }).join(' ');
        card.hidden = false;
        card.querySelector('[lang="ru"]').textContent = text;
        return text;
      }

      function audioFailed(job) {
        if (speech !== job) return;
        speech = null;
        if (!speechErrorShown) {
          speechErrorShown = true;
          App.toast('Javob ovozi yuklanmadi. Internet va ovoz sozlamasini tekshiring.');
        }
      }

      function playAudio(job) {
        voiceAudio.play().catch(function (error) {
          if (error?.name !== 'AbortError' || deadline) audioFailed(job);
        });
      }

      function speakAnswer(text) {
        var job = { expires: Date.now() + 8000, engine: 'system', pausedAt: 0 };
        speech = job;
        function fallback() {
          if (speech !== job) return;
          if (job.pausedAt && window.speechSynthesis) window.speechSynthesis.resume();
          job.engine = 'audio';
          voiceAudio.onended = function () {
            if (speech === job) speech = null;
          };
          voiceAudio.onerror = function () { audioFailed(job); };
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
        if (!demonstratives) {
          timerRing.setAttribute('aria-label', deadline ? 'Taymerni to‘xtatish' : 'Taymerni davom ettirish');
          timerPhase.textContent = deadline ? 'Soniya' : 'Pauza';
        }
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
        // Keep the visible question timer at zero during the inline answer.
        if (phase === 'answer') return;
        var text = String(Math.ceil(left / 1000));
        var label = !deadline ? 'Pauza' : 'Soniya';
        timerRing.style.setProperty('--ru-remaining', Math.min(100, 100 * left / (settings.seconds * 1000)) + '%');
        if (timer.textContent !== text) timer.textContent = text;
        if (timerPhase.textContent !== label) timerPhase.textContent = label;
      }

      setup();
    },
    leave: function () { if (dispose) { dispose(); dispose = null; } }
  });
})();
