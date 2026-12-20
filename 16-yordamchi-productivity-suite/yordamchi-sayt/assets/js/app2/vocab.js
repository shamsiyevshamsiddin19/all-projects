/* Lug'at (Vocabulary) — Ingliz/Rus: kategoriyalar, flashcard (svayp), oddiy ro'yxat. */
(function () {
  'use strict';

  var LABEL = {
    english: { hub: "Lug'at", side1: 'Ingliz tili', side2: "O'zbek tili", tts1: 'en-US', tts2: 'uz-UZ' },
    russian: { hub: "Lug'at", side1: 'Rus tili', side2: "O'zbek tili", tts1: 'ru-RU', tts2: 'uz-UZ' }
  };

  var V = { lang: 'english', data: Object.create(null) };

  /* T&P Books "Русско-узбекский тематический словарь" (2014) tuzilishi.
     257 mavzu, 6 katta bo'lim. Nomi BITTA joyda turadi — u uch joyda
     ishlatiladi (nishon, karta ko'rinishi, yorliq), qo'lda takrorlansa
     biri o'zgarib qolishi aniq edi. */
  var TEMA_ROOT = 'Тематический 9000';
  var SLOVAR_ROOT = 'Словарь 5000';
  var FC = null; // flashcard session state

  function vocabBadgeHtml(name, folderPath) {
    name = String(name || '').trim();

    if (folderPath === 'Повседневный словарь') {
      return '<span class="chat-av chat-av-num" aria-hidden="true" style="position:relative">П' +
        '<span style="position:absolute;inset:0;background:url(assets/img/vocab/povsednevnyy-slovar.webp) center/cover no-repeat"></span></span>';
    }
    if (folderPath === 'Кино и сериалы') {
      return '<span class="chat-av" aria-hidden="true" style="position:relative;background:var(--accent-soft);color:var(--accent)">' +
        '<span data-icon="video" data-icon-size="23"></span>' +
        '<span style="position:absolute;inset:0;background:url(assets/img/vocab/kino-i-serialy.png) center/160% auto no-repeat"></span></span>';
    }

    if (name === '1-8000') {
      return '<span class="chat-av lexicon-8000-mark" aria-hidden="true">8K</span>';
    }

    /* Тематический 9000 — nishon sifatida kitobning O'Z MUQOVASI.
       Manba: `04_Kutubxona_va_Manbalar/славарь/Тематический словарь.pdf`
       1-sahifasi, sarlavha sohasidan kvadrat kesilgan (nishon 52px doira,
       butun muqova sig'dirilsa harflar o'qilmas darajada kichrayardi).
       Qora-sariq muqova 1-8000 ning binafsha nishonidan bir qarashda farq qiladi. */
    if (name === TEMA_ROOT) {
      return '<span class="chat-av" aria-hidden="true" style="position:relative;background:#111">' +
        '<span style="position:absolute;inset:0;background:url(assets/img/vocab/tematicheskiy-9000.webp) center/cover no-repeat"></span></span>';
    }

    /* Словарь 5000 — nishon sifatida darslikning O'Z MUQOVASI
       ("Русский язык за 2 месяца", Smart Plus). Oq-to'q sariq muqova
       Тематический 9000 ning qora muqovasidan ajralib turadi. */
    if (name === SLOVAR_ROOT) {
      return '<span class="chat-av" aria-hidden="true" style="position:relative;background:#f3f4f6">' +
        '<span style="position:absolute;inset:0;background:url(assets/img/vocab/slovar-5000.webp) center/cover no-repeat"></span></span>';
    }

    // Словарь 5000 ichidagi 4 asosiy so'z turkumlari uchun maxsus nishonlar
    if (name === 'СУЩЕСТВИТЕЛЬНЫЕ') {
      return '<span class="chat-av" style="background:#0284c7;color:#fff;font-size:13.5px;font-weight:900;letter-spacing:-0.5px">ОТ</span>';
    }
    if (name === 'ПРИЛАГАТЕЛЬНЫЕ') {
      return '<span class="chat-av" style="background:#9333ea;color:#fff;font-size:13.5px;font-weight:900;letter-spacing:-0.5px">СФ</span>';
    }
    if (name === 'ГЛАГОЛЫ') {
      return '<span class="chat-av" style="background:#059669;color:#fff;font-size:13.5px;font-weight:900;letter-spacing:-0.5px">ФЛ</span>';
    }
    if (name === 'НАРЕЧИЯ') {
      return '<span class="chat-av" style="background:#d97706;color:#fff;font-size:13.5px;font-weight:900;letter-spacing:-0.5px">РВ</span>';
    }

    // 1-1000 folder badge
    if (name === '1-1000') {
      return '<span class="chat-av" style="background:linear-gradient(135deg,#2563eb,#38bdf8);color:#fff;font-size:14px;font-weight:900;box-shadow:0 4px 12px rgba(37,99,235,0.35);letter-spacing:-0.5px">1K</span>';
    }

    // 1001-2000 ... 7001-8000 folders
    var thousandMatch = name.match(/^(\d+)[-–—](\d{4,})$/);
    if (thousandMatch) {
      var toK = thousandMatch[2];
      var kLabel = (parseInt(toK, 10) / 1000) + 'K';
      return '<span class="chat-av chat-av-num" style="background:#fff;color:var(--accent,#007aff);font-size:14.5px;font-weight:800">' + App.esc(kLabel) + '</span>';
    }

    // 1. Range format like 1-100, 101-200, 901-1000, 1001-1100
    var rangeMatch = name.match(/^(\d+)[-–—](\d+)$/);
    if (rangeMatch) {
      var toNum = rangeMatch[2];
      var fs = toNum.length >= 4 ? 12.5 : (toNum.length === 3 ? 14.5 : 17);
      return '<span class="chat-av chat-av-num" style="background:#fff;color:var(--accent,#007aff);font-size:' + fs + 'px;font-weight:800;letter-spacing:-0.5px">' + App.esc(toNum) + '</span>';
    }

    // 2. Numbered like 01. ... or 1. ... or 100
    var numMatch = name.match(/^(\d+)[.)]?/);
    if (numMatch && numMatch[1].length <= 4) {
      var n = numMatch[1];
      var fs = n.length >= 4 ? 12.5 : (n.length === 3 ? 14.5 : 18);
      return '<span class="chat-av chat-av-num" style="background:#fff;color:var(--accent,#007aff);font-size:' + fs + 'px;font-weight:800">' + App.esc(n) + '</span>';
    }

    // 3. Text format (like "Глаголы настоящего времени", "Animals", etc.) -> Birinchi harf
    var letter = name.charAt(0).toUpperCase();
    return '<span class="chat-av chat-av-num" style="background:#fff;color:var(--accent,#007aff);font-size:20px;font-weight:800">' + App.esc(letter) + '</span>';
  }

  function parseWords(text) {
    var list = [];
    String(text || '').split('\n').forEach(function (line) {
      var m = line.match(/^\s*\d+[).]\s*(.+?)\s*[-–—]\s*(.+?)\s*$/);
      if (m) list.push({ ru: m[1].trim(), uz: m[2].trim() });
    });
    return list;
  }

  var DICT_MAX_AGE = 5 * 60 * 1000;
  var dictionaries = new Map();

  function getDict(lang) {
    var entry = dictionaries.get(lang);
    if (entry && (entry.pending || Date.now() - entry.started < DICT_MAX_AGE)) return entry.promise;
    entry = { started: Date.now(), pending: true, value: entry && entry.value };
    dictionaries.set(lang, entry);
    entry.promise = App.call('get_dict_data', null, {
      query: 'lang=' + encodeURIComponent(lang), timeout: 12000
    }).then(function (result) {
      if (!result || !Array.isArray(result.items)) throw new Error('Lug‘at javobi to‘liq emas.');
      return result;
    }).catch(function (error) {
      if (entry.value) throw error;
      var options = typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? { signal: AbortSignal.timeout(3000) } : {};
      return fetch('assets/data/snapshot.json', options).then(function (r) {
        if (!r.ok) throw new Error('Lug‘at yuklanmadi.');
        return r.json();
      }).then(function (snapshot) {
        var result = snapshot && snapshot.dict && snapshot.dict[lang];
        if (!result || !Array.isArray(result.items)) throw new Error('Lug‘at yuklanmadi.');
        entry.started -= DICT_MAX_AGE - 30000;
        return result;
      });
    }).then(function (j) {
      if (dictionaries.get(lang) !== entry) return getDict(lang);
      var dict = normalizeDict(lang, j);
      entry.value = dict;
      return dict;
    }).catch(function () {
      if (dictionaries.get(lang) !== entry) return getDict(lang);
      if (entry.value) {
        entry.started = Date.now() - DICT_MAX_AGE + 30000;
        return entry.value;
      }
      dictionaries.delete(lang);
      return { lang: lang, order: [], data: {}, unavailable: true };
    }).finally(function () { entry.pending = false; });
    return entry.promise;
  }

  function normalizeDict(lang, j) {
    var dict = { lang: lang, order: j.order || [], data: Object.create(null) };
    (j.items || []).forEach(function (it) {
      (dict.data[it.category] = dict.data[it.category] || []).push({
        ru: it.word_ru,
        uz: it.word_uz,
        note: it.note || '',
        ex: it.example || it.ex || '',
        /* .md dagi "Chalkashadi:" qatoridan kelgan qo'lda ko'rsatilgan
           juftliklar. Ilgari bu yerda tashlab yuborilardi — ya'ni faylga
           yozilgan juftlik hech qachon ishlatilmasdi. */
        pairWith: (it.pair_with || '').split(',')
          .map(function (x) { return x.trim(); })
          .filter(Boolean),
        /* Ma'no guruhi yorlig'i — bir xil yorliqli so'zlar bitta guruh.
           Yozilishi o'xshash bo'lishi shart emas (иду / хожу / еду). */
        meaningGroup: (it.meaning_group || '').trim(),
        /* Boyitilgan maydonlar — hammasi oddiy bir qatorlik matn.
           Server ustunlarining nomi bilan bir xil, faqat camelCase. */
        partOfSpeech: (it.part_of_speech || '').trim(),
        pronunciation: (it.pronunciation || '').trim(),
        forms: (it.forms || '').trim(),
        formation: (it.formation || '').trim(),
        synonyms: (it.synonyms || '').trim(),
        antonyms: (it.antonyms || '').trim(),
        collocations: (it.collocations || '').trim(),
        mnemonic: (it.mnemonic || '').trim()
      });
    });
    dict.order.forEach(function (c) { if (!dict.data[c]) dict.data[c] = []; });
    return dict;
  }

  var catalogs = new Map();
  var categoryRequests = new Map();
  var CATEGORY_CACHE = 'yordamchi-vocab-categories-v1';

  function catalogKey(lang) { return 'vocab_catalog_' + lang; }

  function validCatalog(value) {
    return value && Array.isArray(value.order) && value.counts && typeof value.counts === 'object';
  }

  function cachedCatalog(lang) {
    try {
      var value = JSON.parse(window.RemoteStorageBridge && RemoteStorageBridge.localGet(catalogKey(lang)));
      if (validCatalog(value)) return value;
    } catch (_) {}
    return null;
  }

  function getCatalog(lang) {
    var entry = catalogs.get(lang);
    if (entry && (entry.pending || Date.now() - entry.started < DICT_MAX_AGE)) return entry.promise;
    entry = { pending: true, started: Date.now() };
    catalogs.set(lang, entry);
    entry.promise = App.call('get_dict_data', null, { query: 'lang=' + lang + '&mode=catalog', timeout: 6500 })
      .then(function (value) {
        if (!validCatalog(value)) throw new Error('Lug‘at ro‘yxati to‘liq emas');
        if (catalogs.get(lang) === entry && window.RemoteStorageBridge) {
          try { RemoteStorageBridge.localSet(catalogKey(lang), JSON.stringify(value)); } catch (_) {}
        }
        return value;
      }).catch(function () {
        if (catalogs.get(lang) === entry) catalogs.delete(lang);
        return cachedCatalog(lang) || { unavailable: true };
      }).finally(function () { entry.pending = false; });
    return entry.promise;
  }

  function categoryQuery(lang, cat) {
    return 'lang=' + lang + '&mode=category&category=' + encodeURIComponent(cat);
  }

  function openCategoryCache() {
    return window.caches ? caches.open(CATEGORY_CACHE).catch(function () { return null; }) : Promise.resolve(null);
  }

  function getCategory(lang, cat, refresh) {
    var full = dictionaries.get(lang);
    if (full && full.value && full.value.data[cat]) return Promise.resolve(full.value);
    var temporary = tempRead()[lang];
    if (temporary && temporary[cat]) {
      var data = Object.create(null);
      data[cat] = temporary[cat];
      return Promise.resolve({ lang: lang, data: data, order: [cat] });
    }
    if (!refresh && window.Lexicon && String(cat || '').indexOf('1-8000/') === 0) {
      return window.Lexicon.load(lang).then(function () {
        var entries = window.Lexicon.getBlock(lang, cat);
        if (entries.length) {
          return normalizeDict(lang, {
            order: [cat],
            items: entries.map(function (e) { return { category: cat, word_ru: e.word, word_uz: e.uz }; })
          });
        }
        return getCategory(lang, cat, true);
      }).catch(function () { return getCategory(lang, cat, true); });
    }
    var query = categoryQuery(lang, cat);
    var key = App.api + '?action=get_dict_data&' + query;
    if (!refresh) {
      return openCategoryCache().then(function (cache) {
        if (!cache) return null;
        return cache.match(key).then(async function (response) {
          if (!response) return null;
          return { raw: await response.json(), stored: Number(response.headers.get('X-Cached-At')) };
        });
      }).catch(function () { return null; }).then(function (saved) {
        if (saved && Array.isArray(saved.raw.items)) {
          if (Date.now() - saved.stored >= DICT_MAX_AGE) getCategory(lang, cat, true);
          return normalizeDict(lang, saved.raw);
        }
        return getCategory(lang, cat, true);
      });
    }
    if (categoryRequests.has(key)) return categoryRequests.get(key);
    var request = App.call('get_dict_data', null, { query: query, timeout: 8000 }).then(function (raw) {
      if (!Array.isArray(raw.items) || !Array.isArray(raw.order) ||
          raw.order.length !== 1 || raw.order[0] !== cat) throw new Error('Lug‘at javobi to‘liq emas');
      if (categoryRequests.get(key) === request) {
        // Avvalgi nusxa xato javob bilan almashtirilmaydi.
        return openCategoryCache().then(function (cache) {
          if (cache && categoryRequests.get(key) === request) return cache.put(key, new Response(JSON.stringify(raw), { headers: { 'X-Cached-At': String(Date.now()) } }));
        }).catch(function () {}).then(function () { return normalizeDict(lang, raw); });
      }
      return normalizeDict(lang, raw);
    }).catch(function () {
      if (window.Lexicon && String(cat || '').indexOf('1-8000/') === 0) {
        return window.Lexicon.load(lang).then(function () {
          var entries = window.Lexicon.getBlock(lang, cat);
          if (!entries.length) return { unavailable: true };
          return normalizeDict(lang, {
            order: [cat],
            items: entries.map(function (e) { return { category: cat, word_ru: e.word, word_uz: e.uz }; })
          });
        }).catch(function () { return { unavailable: true }; });
      }
      return { unavailable: true };
    }).finally(function () {
      if (categoryRequests.get(key) === request) categoryRequests.delete(key);
    });
    categoryRequests.set(key, request);
    return request;
  }

  function hasCategory(lang, cat) {
    return V.lang === lang && !!(V.data && V.data[cat]);
  }

  function loadCategory(lang, cat, anchor) {
    return getCategory(lang, cat).then(function (dict) {
      if (dict.unavailable || (anchor && !anchor.isConnected)) return dict;
      if (V.lang !== lang || !V.data) {
        V.lang = lang;
        V.data = Object.create(null);
      }
      V.data[cat] = dict.data[cat] || [];
      mergeTemp(lang);
      return dict;
    });
  }

  function withCategory(page, lang, cat, ready) {
    if (hasCategory(lang, cat)) { ready(); return; }
    var loading = page.querySelector('.load-wrap');
    if (!loading) {
      loading = document.createElement('div');
      loading.className = 'load-wrap';
      loading.textContent = 'Lug‘at yuklanmoqda…';
      page.append(loading);
    }
    loadCategory(lang, cat, loading).then(function (dict) {
      if (!loading.isConnected) return;
      if (!dict.unavailable) {
        if (loading.parentElement === page) loading.remove();
        ready();
        return;
      }
      loading.innerHTML = '<button type="button" class="btn sec">Qayta urinish</button>';
      loading.querySelector('button').onclick = App.reload;
    });
  }

  var HIDDEN_DEFAULT_FOLDERS = [TEMA_ROOT, SLOVAR_ROOT, 'Повседневный словарь', 'Кино и сериалы'];

  function vocabSections(dict, lang, folder) {
    var isSlovarList = folder === SLOVAR_ROOT;
    var order = [], map = {}, root = [];
    var hid = hiddenCats(lang);
    var hidF = hiddenFolders(lang).concat(HIDDEN_DEFAULT_FOLDERS);

    dict.order.forEach(function (cat) {
      if (hid.indexOf(cat) >= 0) return;              // lug'at yashiringan
      if (underHiddenFolder(cat, hidF)) return;        // papkasi (yoki yuqorigi) yashiringan

      var parent = catParent(cat);                     // to'liq papka yo'li
      if (parent === folder) {                         // shu darajadagi lug'at
        root.push({ full: cat, name: lastSeg(cat), count: (dict.counts ? dict.counts[cat] || 0 : (dict.data[cat] || []).length) });
        return;
      }
      // Ichkaridami? Bevosita KEYINGI bo'lakni papka sifatida olamiz
      var sub = childSeg(folder, parent);
      if (!sub) return;
      var path = folder ? folder + '/' + sub : sub;
      if (!map[path]) { map[path] = { name: sub, items: 0, words: 0 }; order.push(path); }
      map[path].items++;
      map[path].words += (dict.counts ? dict.counts[cat] || 0 : (dict.data[cat] || []).length);
    });

    if (!folder) {
      /* Asosiy lug'atlar ro'yxatida: 1-o'rinda 1-8000, 2-o'rinda Тематический 9000, 3-o'rinda Словарь 5000 */
      var ROOT_PRIO = ['1-8000', TEMA_ROOT, SLOVAR_ROOT];
      order.sort(function (a, b) {
        var ia = ROOT_PRIO.indexOf(a);
        var ib = ROOT_PRIO.indexOf(b);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        return 0;
      });
    } else if (isSlovarList) {
      var sectionOrder = [
        'СУЩЕСТВИТЕЛЬНЫЕ', 'ПРИЛАГАТЕЛЬНЫЕ', 'ГЛАГОЛЫ', 'НАРЕЧИЯ',
        'ЛЮДИ', 'ПРИРОДА', 'УЛИЦА', 'ДОМ', 'РЫНОК', 'ПРОДУКТЫ ПИТАНИЯ',
        'ОДЕЖДА', 'ОРГАНЫ', 'ЖИВОТНЫЕ И ПТИЦЫ', 'ТРАНСПОРТ И ИНСТРУМЕНТЫ',
        'РЕСТОРАН, ГОСТИНИЦА, АЭРОПОРТ, ВОКЗАЛ', 'ВРЕМЯ', 'ДРУГИЕ СЛОВА',
        'РАЗГОВОРНЫЕ ФРАЗЫ'
      ];
      function rank(section) {
        var index = sectionOrder.indexOf(section.name.trim().toUpperCase());
        return index < 0 ? sectionOrder.length : index;
      }
      root.sort(function (a, b) { return rank(a) - rank(b); });
    }
    return { order: order, map: map, root: root };
  }

  var bookVerbTranslations = null;
  function loadBookVerbTranslations() {
    if (bookVerbTranslations) return bookVerbTranslations;
    bookVerbTranslations = fetch('assets/md_books/229_ta_fel_MUKAMMAL.md').then(function (response) {
      if (!response.ok) throw new Error('Fe’llar lug‘ati yuklanmadi.');
      return response.text();
    }).then(function (markdown) {
      var entries = new Map();
      parseMdToDictCategories(markdown, 'Fe’llar').forEach(function (category) {
        category.words.forEach(function (word) {
          entries.set(word.ru, word.uz);
          var forms = word.ru.match(/^(.+?)\s*\(([^)]+)\)$/);
          if (forms) {
            entries.set(forms[1].trim(), word.uz);
            entries.set(forms[2].trim(), word.uz);
          }
        });
      });
      entries.set('испортиться', 'buzilmoq, aynimoq');
      return entries;
    }).catch(function () {
      bookVerbTranslations = null;
      return new Map();
    });
    return bookVerbTranslations;
  }

  App.vocabData = {
    bookVerbTranslations: loadBookVerbTranslations,
    sections: vocabSections,
    get: getDict,
    catalog: getCatalog,
    category: getCategory,
    search: function (lang, term) {
      return App.call('get_dict_data', null, {
        query: 'lang=' + lang + '&mode=search&q=' + encodeURIComponent(term), timeout: 6500
      }).then(function (raw) {
        if (!Array.isArray(raw.items) || !Array.isArray(raw.order)) throw new Error('Qidiruv javobi to‘liq emas');
        return normalizeDict(lang, raw);
      }).catch(function () { return null; });
    },
    cached: function (lang) {
      var entry = dictionaries.get(lang);
      return entry && entry.value;
    },
    expire: function () {
      dictionaries.forEach(function (entry) { if (entry.value) entry.started = 0; });
      catalogs.clear();
    },
    invalidate: function (lang) {
      if (lang) dictionaries.delete(lang);
      else dictionaries.clear();
      if (lang) catalogs.delete(lang);
      else catalogs.clear();
      categoryRequests.clear();
      if (window.caches) caches.delete(CATEGORY_CACHE).catch(function () {});
      if (!lang || V.lang === lang) {
        V.data = Object.create(null);
      }
    }
  };

  /* ================= Matndan yig'ilgan vaqtinchalik lug'at =================
     "O'qish" bo'limidagi C tugmasi shu yerga tayanadi: matndagi
     {so'z|tarjima} juftlari SERVERGA YOZILMAYDI. Ikki sabab:

       1) `save_dict_cat` faqat admin uchun — oddiy foydalanuvchida bu
          tugma har safar "ruxsat yo'q" xatosi berardi;
       2) har o'qilgan matn uchun alohida lug'at yaratilsa, Lug'at bo'limi
          bir martalik ro'yxatlarga to'lib ketardi.

     Shuning uchun to'plam SHU QURILMADA saqlanadi (`localSet` — sinxron
     qilinmaydigan kalit) va kategoriya ochilganda `V.data` ga qo‘shiladi.
     Lug‘at katalogiga qo‘shilmaydi,
     lekin barcha mashq ko'rinishlari uni oddiy lug'atdek ochadi. */
  var TEMP_KEY = 'vocab_text_sets_v1';

  function tempRead() {
    try {
      var raw = (window.RemoteStorageBridge && RemoteStorageBridge.localGet(TEMP_KEY)) || '';
      var o = raw ? JSON.parse(raw) : null;
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }
  function tempWrite(o) {
    try {
      if (window.RemoteStorageBridge) RemoteStorageBridge.localSet(TEMP_KEY, JSON.stringify(o));
    } catch (e) {}
  }
  function mergeTemp(lang) {
    var all = tempRead()[lang] || {};
    Object.keys(all).forEach(function (cat) { V.data[cat] = all[cat]; });
  }

  App.vocabText = {
    /* Matndagi so'zlarni saqlaydi va mashq uchun tayyor holga keltiradi. */
    save: function (lang, cat, words) {
      var all = tempRead();
      all[lang] = all[lang] || {};
      all[lang][cat] = words;
      /* Faqat oxirgi 5 ta matn saqlanadi — bu vaqtinchalik to'plam,
         qurilma xotirasini cheksiz egallamasligi kerak. */
      var keys = Object.keys(all[lang]);
      while (keys.length > 5) { delete all[lang][keys.shift()]; }
      tempWrite(all);
      if (V.lang === lang) V.data[cat] = words;
    },
    isTemp: function (lang, cat) {
      var all = tempRead()[lang] || {};
      return Object.prototype.hasOwnProperty.call(all, cat);
    }
  };

  /* ---------- Kategoriyalarni yashirish ----------
     Yuzlab kategoriya to'planganda kerak bo'lmaganlarini ro'yxatdan olib
     qo'yish. O'CHIRISH EMAS — so'zlar joyida qoladi, faqat ko'rinmaydi
     va istalgan payt qaytariladi. localStorage (remote-storage sinxronlaydi). */
  function hiddenKey(lang) { return 'vocab_hidden_v1_' + lang; }
  function hiddenCats(lang) {
    try {
      var v = JSON.parse(localStorage.getItem(hiddenKey(lang)) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function setHidden(lang, list) {
    try { localStorage.setItem(hiddenKey(lang), JSON.stringify(list)); } catch (e) {}
  }

  /* Butun PAPKA ni yashirish — ichidagi hamma lug'at bilan birga.
     Alohida ro'yxat: papkaga keyin yangi lug'at qo'shilsa ham u avtomatik
     yashirin bo'ladi (har birini qo'lda belgilash shart emas). */
  function hiddenFoldersKey(lang) { return 'vocab_hidden_folders_v1_' + lang; }
  function hiddenFolders(lang) {
    try {
      var v = JSON.parse(localStorage.getItem(hiddenFoldersKey(lang)) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function setHiddenFolders(lang, list) {
    try { localStorage.setItem(hiddenFoldersKey(lang), JSON.stringify(list)); } catch (e) {}
  }
  /* ---------- Ichma-ich papka yo'llari ----------
     Kategoriya to'liq nomi yo'l bo'lib ishlaydi: "курс/чтение/05.08.2026".
     Oxirgi bo'lak — lug'atning O'Z nomi, oldingilari — papkalar zanjiri. */

  /* "курс/чтение/05.08.2026" -> "курс/чтение" (papkasiz bo'lsa '') */
  function catParent(cat) {
    var s = String(cat);
    var i = s.lastIndexOf('/');
    return i < 0 ? '' : s.slice(0, i).trim();
  }
  /* Yo'lning oxirgi bo'lagi: "курс/чтение" -> "чтение" */
  function lastSeg(p) {
    var s = String(p || '');
    var i = s.lastIndexOf('/');
    return (i < 0 ? s : s.slice(i + 1)).trim();
  }
  /* `base` ichidagi BEVOSITA keyingi bo'lak. base='курс', path='курс/чтение/x'
     -> 'чтение'. Ichida bo'lmasa null. */
  function childSeg(base, path) {
    var p = String(path || '');
    if (base) {
      if (p !== base && p.indexOf(base + '/') !== 0) return null;
      p = p.slice(base.length + 1);
    }
    if (!p) return null;
    var i = p.indexOf('/');
    return (i < 0 ? p : p.slice(0, i)).trim() || null;
  }
  /* Kategoriya yashiringan papkalardan birining ICHIDAMI (istalgan chuqurlikda) */
  /* --- MD fayllar (kitoblar) qaysi papkada turishi ---------------------
     Ilgari MD fayllar `{nom: matn}` ko'rinishida, papkasiz saqlanardi —
     shuning uchun ular HAR BIR papka ichida ko'rinardi. Endi alohida
     xarita nomni papkaga bog'laydi. Eski fayllar (xaritada yo'q) ildizda
     qoladi — ular haqiqatan ildizga yuklangan. */
  function mdFolderKey(lang) { return 'vocab_md_folders_v1_' + lang; }
  function mdFolders(lang) {
    try {
      var v = JSON.parse(localStorage.getItem(mdFolderKey(lang)) || '{}');
      return (v && typeof v === 'object') ? v : {};
    } catch (e) { return {}; }
  }
  function setMdFolders(lang, map) {
    try { localStorage.setItem(mdFolderKey(lang), JSON.stringify(map)); } catch (e) {}
  }
  function mdFolderOf(lang, name) { return mdFolders(lang)[name] || ''; }

  function underHiddenFolder(cat, hidF) {
    if (!hidF || !hidF.length) return false;
    var p = catParent(cat);
    if (!p) return false;
    return hidF.some(function (f) { return p === f || p.indexOf(f + '/') === 0; });
  }

  App.actions.vocabFolderHide = function (a) {
    var list = hiddenFolders(a.lang);
    if (list.indexOf(a.folder) < 0) list.push(a.folder);
    setHiddenFolders(a.lang, list);
    App.closeSheet();
    App.toast('"' + a.folder + '" papkasi yashirildi');
    App.reload();
  };
  App.actions.vocabFolderUnhide = function (a) {
    setHiddenFolders(a.lang, hiddenFolders(a.lang).filter(function (f) { return f !== a.folder; }));
    App.closeSheet();
    App.toast('Qaytarildi');
    App.reload();
  };
  /* Papka ustidagi menyu (uzun bosish emas — yonidagi tugma) */
  App.actions.vocabFolderMenu = function (a) {
    var html =
      '<button class="list-row" data-act="vocabFolderHide" data-arg=\'' + App.arg(a) + '\'>' +
      '<span class="li-ic" data-icon="close" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title">Papkani yashirish</div>' +
      '<div class="li-sub">Ichidagi barcha lug\'atlar bilan birga</div></div></button>';
    App.sheet(html, { title: a.folder });
  };

  App.actions.vocabCatHide = function (a) {
    var list = hiddenCats(a.lang);
    if (list.indexOf(a.cat) < 0) list.push(a.cat);
    setHidden(a.lang, list);
    App.closeSheet();
    App.toast('Yashirildi');
    App.reload();
  };
  App.actions.vocabCatUnhide = function (a) {
    setHidden(a.lang, hiddenCats(a.lang).filter(function (c) { return c !== a.cat; }));
    App.closeSheet();
    App.toast('Qaytarildi');
    App.reload();
  };
  App.actions.vocabHiddenSheet = function (a) {
    /* FAQAT shu papkada yashirilganlar. `a.folder` berilmasa (eski
       havolalar) — hammasi, avvalgidek. */
    var folder = a.folder;
    var byFolder = function (p) { return folder === undefined || catParent(p) === folder; };
    var cats = hiddenCats(a.lang).filter(byFolder);
    var folders = hiddenFolders(a.lang).filter(byFolder);
    var html = '';

    if (folders.length) {
      var catalog = cachedCatalog(a.lang);
      var categoryOrder = catalog ? catalog.order : [];
      html += '<div class="list-label">Papkalar</div>' + folders.map(function (f) {
        // Papkadagi lug'atlar soni (yashiringan bo'lsa ham bazada turadi)
        // Papka ICHIDAGI hamma lug'at (ichma-ich papkalar bilan birga)
        var inside = categoryOrder.filter(function (c) {
          var p = catParent(c);
          return p === f || p.indexOf(f + '/') === 0;
        });
        var words = inside.reduce(function (sum, c) { return sum + (catalog.counts[c] || 0); }, 0);
        return '<div class="list-row">' +
          '<span class="li-ic" style="background:var(--accent-soft);color:var(--accent)" data-icon="archive" data-icon-size="15"></span>' +
          '<div class="li-main"><div class="li-title">' + App.esc(f) + '</div>' +
          '<div class="li-sub">' + inside.length + ' bo\'lim · ' + words + ' so\'z</div></div>' +
          '<button class="icon-btn ghost" style="width:30px;height:30px" aria-label="Qaytarish" ' +
          'data-act="vocabFolderUnhide" data-arg=\'' + App.arg({ lang: a.lang, folder: f }) + '\'>' +
          '<span data-icon="refresh" data-icon-size="14"></span></button></div>';
      }).join('');
    }

    if (cats.length) {
      if (folders.length) html += '<div class="list-label">Alohida lug\'atlar</div>';
      html += cats.map(function (c) {
        return '<div class="list-row"><span class="li-ic" data-icon="list" data-icon-size="15"></span>' +
          '<div class="li-main"><div class="li-title">' + App.esc(c) + '</div>' +
          '<div class="li-sub">' + (V.data[c] || []).length + ' so\'z</div></div>' +
          '<button class="icon-btn ghost" style="width:30px;height:30px" aria-label="Qaytarish" ' +
          'data-act="vocabCatUnhide" data-arg=\'' + App.arg({ lang: a.lang, cat: c }) + '\'>' +
          '<span data-icon="refresh" data-icon-size="14"></span></button></div>';
      }).join('');
    }

    if (!html) html = App.empty({ icon: 'list', title: 'Yashiringan narsa yo\'q', text: '' });
    var sh = App.sheet(html, { title: 'Yashiringanlar' });
    App.icons(sh);
  };

  function topbar(title, back, backParams, rightHtml) {
    return '<div class="topbar" style="margin:-16px -15px 12px">' +
      '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: back, p: backParams || {} }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
      '<h1>' + App.esc(title) + '</h1>' + (rightHtml || '') + '</div>';
  }

  /* "Tugatish" tugmasi — barcha mashq rejimlarida bir xil ko'rinishda. */
  function finishBtnHtml(action) {
    return '<button class="icon-btn ghost" style="margin-left:auto" data-act="' + action + '" aria-label="Tugatish"><span data-icon="check" data-icon-size="18"></span></button>';
  }

  /* Sessiya oxirigacha borilmasa ham ("Tugatish" bosilsa) hozirgacha ko'rilgan
     so'zlar activity_log'ga yoziladi — statistika/streak yangilanishi uchun.
     `count` 0 bo'lsa yozilmaydi (hali hech narsa qilinmagan sessiya). */
  function logVocabProgress(lang, cat, count, mode, startedAt, extraMeta) {
    if (!count) return;
    if (window.Activity) Activity.mark();
    var meta = { lang: lang, mode: mode };
    if (extraMeta) { for (var k in extraMeta) meta[k] = extraMeta[k]; }
    App.call('log_activity', {
      section: 'vocab', object: cat || '—', amount: count, unit: 'so\'z',
      duration: startedAt ? Math.round((Date.now() - startedAt) / 1000) : null,
      meta: meta
    }).catch(function () {});
  }

  /* ---------- Lug'at hub: kategoriyalar ---------- */
  App.view('vocab', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english';
      /* Papka yo'li ("курс/чтение" kabi ichma-ich bo'lishi mumkin).
         Ortga — bir daraja YUQORIGA (ildizda bo'lsa til bo'limiga). */
      var inFolder = params.folder || '';
      var up = inFolder.indexOf('/') < 0 ? '' : inFolder.slice(0, inFolder.lastIndexOf('/'));
      var backView = inFolder ? 'vocab' : (lang === 'russian' ? 'russian' : 'english');
      var backParams = inFolder ? { lang: lang, folder: up } : null;
      var cached = cachedCatalog(lang) || App.vocabData.cached(lang);

      page.innerHTML = topbar(inFolder ? lastSeg(inFolder) : LABEL[lang].hub, backView, backParams,
        '<div class="voc-acts">' +
        '<button class="icon-btn ghost voc-key" data-act="go" data-arg=\'' +
          App.arg({ v: 'vocab_browse', p: { lang: lang, folder: params.folder || '' } }) + '\' aria-label="Shu yerdagi so\'zlar" title="Shu yerdagi so\'zlar">' +
          (lang === 'russian' ? 'C' : 'V') + '</button>' +
        '</div>') +
        (inFolder ? '<div class="lib-crumb" id="voc-crumb"></div>' : '') +
        '<div id="vocab-list">' + (cached ? '' :
          '<div class="load-wrap" role="status"><div class="spinner" aria-hidden="true"></div><span>Lug‘at yuklanmoqda…</span></div>') +
        '</div>';
      App.icons(page);

      // Yo'l ko'rsatkichi (breadcrumb) — chuqur papkada qayerdaligi bilinsin
      if (inFolder) {
        var cb = App.el('voc-crumb');
        if (cb) {
          var acc = '', parts = inFolder.split('/');
          cb.innerHTML = '<button class="lib-cr" data-act="go" data-arg=\'' +
            App.arg({ v: 'vocab', p: { lang: lang } }) + '\'>' + App.esc(LABEL[lang].hub) + '</button>' +
            parts.map(function (p, i) {
              acc = acc ? acc + '/' + p : p;
              if (i === parts.length - 1) return '<span>/</span><b>' + App.esc(p) + '</b>';
              return '<span>/</span><button class="lib-cr" data-act="go" data-arg=\'' +
                App.arg({ v: 'vocab', p: { lang: lang, folder: acc } }) + '\'>' + App.esc(p) + '</button>';
            }).join('');
          App.icons(cb);
        }
      }

      var listBox = page.querySelector('#vocab-list');
      function renderDict(dict) {
        var box = listBox;
        if (!box.isConnected) return;
        if (dict.unavailable) {
          box.innerHTML = App.empty({ icon: 'alert', title: 'Lug‘at yuklanmadi', text: 'Ulanishni tekshirib qayta urinib ko‘ring.' }) +
            '<button type="button" class="btn sec">Qayta urinish</button>';
          box.querySelector('button').onclick = function () { App.reload(); };
          App.icons(box);
          return;
        }

        /* ICHMA-ICH PAPKALAR. Kategoriya nomidagi har "/" bitta daraja:
           "курс/чтение/05.08.2026" -> курс > чтение papkalari ichida
           "05.08.2026" lug'ati. Chuqurlik cheklanmagan.
           Ilgari faqat BIRINCHI "/" hisobga olinardi, shuning uchun ichma-ich
           papka yasab bo'lmasdi — qolgan qismi uzun nom bo'lib ko'rinardi. */
        var folder = params.folder || '';
        var isSlovarList = folder === SLOVAR_ROOT;
        var sectionNumber = 0;
        var sections = vocabSections(dict, lang, folder);
        var order = sections.order, map = sections.map, root = sections.root;

        function catRow(it) {
          var actC = 'data-act="go" data-arg=\'' + App.arg({ v: 'vocab_practice', p: { lang: lang, cat: it.full } }) + '\'';
          var doneC = isMarked(lang, 'dict', it.full);

          var posClass = '';
          var posTag = '';
          if (it.name === 'СУЩЕСТВИТЕЛЬНЫЕ') {
            posClass = ' chat-item-pos chat-item-noun';
            posTag = ' <span class="tag-pos-noun">ОТ · Существительные</span>';
          } else if (it.name === 'ПРИЛАГАТЕЛЬНЫЕ') {
            posClass = ' chat-item-pos chat-item-adj';
            posTag = ' <span class="tag-pos-adj">СФ · Прилагательные</span>';
          } else if (it.name === 'ГЛАГОЛЫ') {
            posClass = ' chat-item-pos chat-item-verb';
            posTag = ' <span class="tag-pos-verb">ФЛ · Глаголы</span>';
          } else if (it.name === 'НАРЕЧИЯ') {
            posClass = ' chat-item-pos chat-item-adv';
            posTag = ' <span class="tag-pos-adv">РВ · Наречия</span>';
          }

          var badge = isSlovarList && !posClass ? String(++sectionNumber) : it.name;
          return '<div class="chat-item' + posClass +
            (doneC ? ' rm-done' : '') + '">' +
            '<button class="chat-row" ' + actC +
              App.learnHold('vocabLearnMenu', { lang: lang, kind: 'dict', key: it.full, name: it.name }) + '>' +
            avatarHtml(vocabBadgeHtml(badge), doneC) +
            '<span class="chat-main">' +
              '<span class="chat-title">' + App.esc(it.name) + posTag + '</span>' +
              '<span class="chat-sub">' + it.count + ' so\'z' + (doneC ? ' · yodlandi' : '') + '</span>' +
            '</span>' +
            '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span>' +
            '</button></div>';
        }

        /* Papka qatori: asosiy qismi ichkariga kiradi, yonidagi tugma menyu
           (button ichida button bo'lmaydi — shuning uchun o'ram div). */
        var html = '';
        if (isSlovarList && root.length) {
          html = '<div class="chat-list">' + root.map(catRow).join('') + '</div>';
        }
        if (order.length) {
          html += '<div class="chat-list">' + order.map(function (path) {
            var f = map[path];
            var isTema   = (f.name === TEMA_ROOT);
            var isSlovar = (f.name === SLOVAR_ROOT);
            var is8000 = f.name === '1-8000' && !folder;
            var isMagic = f.name === '1-1000' && !folder;
            /* Ichki tugma barcha holatda ham shaffof bo'ladi — rang
               o'ram `div` da, aks holda ikki fon ustma-ust tushardi.
               Slova 5000 porlamaydi (magicClass qo'shilmaydi), bosiq qahrabo. */
            var magicClass = (isMagic || isTema) ? ' chat-row-magic' : '';
            var itemClass = is8000 ? ' lexicon-8000' : isTema ? ' chat-item-tema' : (isSlovar ? ' chat-item-slovar' : (isMagic ? ' chat-item-magic' : ''));
            var titleExtra = isTema
              ? ' <span class="tag-tema">9 000 So\'z · 257 mavzu</span>'
              : (isSlovar
                ? ' <span class="tag-slovar">5 200 So\'z · 25 toifa</span>'
                : (isMagic ? ' <span class="tag-magic">✨ 1 000 So\'z</span>' : ''));
            var actF = 'data-act="go" data-arg=\'' + App.arg({ v: 'vocab', p: { lang: lang, folder: path } }) + '\'';
            var doneF = isMarked(lang, 'dictfolder', path);
            return '<div class="chat-item' + itemClass +
              (doneF ? ' rm-done' : '') + '">' +
              '<button class="chat-row' + magicClass + '" ' + actF +
                App.learnHold('vocabLearnMenu', { lang: lang, kind: 'dictfolder', key: path, name: f.name }) + '>' +
              avatarHtml(vocabBadgeHtml(isSlovarList ? String(++sectionNumber) : f.name,
                lang === 'russian' ? path : ''), doneF) +
              '<span class="chat-main">' +
                '<span class="chat-title">' + (is8000 ? '8 000 so‘zlik lug‘at' : App.esc(f.name)) + titleExtra + '</span>' +
                '<span class="chat-sub">' + f.items + ' bo\'lim · ' + f.words + ' so\'z' +
                (doneF ? ' · yodlandi' : '') + '</span>' +
              '</span>' +
                '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span>' +
              '</button></div>';
          }).join('') + '</div>';
        }
        if (root.length && !isSlovarList) {
          if (order.length) html += '<div class="list-label" style="margin-top:16px">Lug\'atlar</div>';
          html += '<div class="chat-list">' + root.map(catRow).join('') + '</div>';
        }
        if (!order.length && !root.length && folder) {
          html = App.empty({ icon: 'list', title: 'Bo\'sh papka', text: '' });
        }
        
        /* MD fayllar alohida 'vocab_md_list' sahifasida ochiladi. */
        
        /* Yashiringanlar — FAQAT o'sha narsa yashirilgan papkada ko'rinadi.
           Ilgari global ro'yxat ishlatilgani uchun bu qator har bir papkada,
           hatto hech narsa yashirilmagan ichki papkalarda ham chiqardi. */
        var hidHere = hiddenCats(lang).filter(function (c) { return catParent(c) === folder; });
        var hidFHere = hiddenFolders(lang).filter(function (f) { return catParent(f) === folder; });
        if (hidHere.length || hidFHere.length) {
          var parts = [];
          if (hidFHere.length) parts.push(hidFHere.length + ' papka');
          if (hidHere.length) parts.push(hidHere.length + ' lug\'at');
          html += '<div class="chat-list" style="margin-top:14px">' +
            '<button class="chat-row" data-act="vocabHiddenSheet" data-arg=\'' +
            App.arg({ lang: lang, folder: folder }) + '\'>' +
            '<span class="chat-av" style="background:#fff"><span class="chat-av-ic" data-icon="close" data-icon-size="20"></span></span>' +
            '<span class="chat-main"><span class="chat-title">Yashiringanlar</span>' +
            '<span class="chat-sub">' + parts.join(' · ') + ' · qaytarish mumkin</span></span>' +
            '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span></button></div>';
        }

        box.innerHTML = html || App.empty({ icon: 'list', title: 'Kategoriya yo\'q', text: 'Yuqoridagi tugma bilan birinchi kategoriyani qo\'shing.' });
        App.icons(box);
      }

      if (cached) renderDict(cached);
      getCatalog(lang).then(function (fresh) {
        if (!listBox.isConnected || (fresh.unavailable && cached)) return;
        if (cached && JSON.stringify(cached.order) === JSON.stringify(fresh.order) &&
            JSON.stringify(cached.counts) === JSON.stringify(fresh.counts)) return;
        renderDict(fresh);
      });
    }
  });

  /* ---------- MD Lug'at Generator & Parser ---------- */
  function categoryToMd(catName, words, lang) {
    var lines = [
      '# ' + catName,
      '',
      '> Til: ' + (lang === 'russian' ? 'Rus tili' : 'Ingliz tili') + ' · Jami ' + (words ? words.length : 0) + ' ta so\'z',
      '',
      '---',
      ''
    ];
    (words || []).forEach(function (w, idx) {
      lines.push('## ' + (idx + 1) + '. ' + w.ru + ' — ' + w.uz);
      if (w.partOfSpeech) {
        lines.push('');
        lines.push('> Turkum: ' + w.partOfSpeech);
      }
      if (w.formation) {
        lines.push('');
        lines.push('> Yasalishi: ' + w.formation);
      }
      if (w.pronunciation) {
        lines.push('');
        lines.push('> Talaffuz: ' + w.pronunciation);
      }
      if (w.forms) {
        lines.push('');
        lines.push('> Shakllar: ' + w.forms);
      }
      if (w.note) {
        lines.push('');
        var noteLines = String(w.note).trim().split('\n');
        noteLines.forEach(function (nl) {
          lines.push('> ' + nl);
        });
      }
      if (w.synonyms) {
        lines.push('');
        lines.push('> Sinonim: ' + w.synonyms);
      }
      if (w.antonyms) {
        lines.push('');
        lines.push('> Antonim: ' + w.antonyms);
      }
      if (w.collocations) {
        lines.push('');
        lines.push('> Birikma: ' + w.collocations);
      }
      if (w.mnemonic) {
        lines.push('');
        lines.push('> Eslab qolish: ' + w.mnemonic);
      }
      if (w.meaningGroup) {
        lines.push('');
        lines.push('> **Ma\'no guruhi:** ' + w.meaningGroup);
      }
      if (w.pairWith && w.pairWith.length) {
        lines.push('');
        lines.push('> **Chalkashadi:** ' + w.pairWith.join(', '));
      }
      var ex = (w.ex || w.example || '').trim();
      if (ex) {
        lines.push('');
        lines.push('> **Misol:** ' + ex);
      }
      lines.push('');
      lines.push('---');
      lines.push('');
    });
    return lines.join('\n');
  }

  function parseMdToDictCategories(text, defaultCategory) {
    var categories = [];
    var currentCat = defaultCategory || 'Yangi lug\'at';
    var currentWords = [];
    var lines = text.split(/\r?\n/);

    var curWord = null;

    function flushWord() {
      if (curWord && curWord.ru && curWord.uz) {
        currentWords.push({
          ru: curWord.ru.trim(),
          uz: curWord.uz.trim(),
          note: (curWord.note || '').trim(),
          ex: (curWord.ex || '').trim(),
          pairWith: curWord.pairWith || [],
          meaningGroup: curWord.meaningGroup || '',
          partOfSpeech: (curWord.partOfSpeech || '').trim(),
          pronunciation: (curWord.pronunciation || '').trim(),
          forms: (curWord.forms || '').trim(),
          formation: (curWord.formation || '').trim(),
          synonyms: (curWord.synonyms || '').trim(),
          antonyms: (curWord.antonyms || '').trim(),
          collocations: (curWord.collocations || '').trim(),
          mnemonic: (curWord.mnemonic || '').trim()
        });
      }
      curWord = null;
    }

    function flushCat() {
      flushWord();
      if (currentWords.length > 0) {
        categories.push({
          category: currentCat,
          words: currentWords
        });
      }
      currentWords = [];
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line === '---' || line === '===') {
        continue;
      }

      // Check for Category Header (# Category)
      var h1Match = line.match(/^#\s+([^#].*)$/);
      if (h1Match) {
        flushCat();
        currentCat = h1Match[1].trim();
        continue;
      }

      // Check for Word Header (## [1.] ru — uz  or  ## ru - uz)
      var h2Match = line.match(/^##\s+(?:\d+[.)]\s*)?(.+?)\s*[—–\-:]\s*(.+)$/);
      if (h2Match) {
        flushWord();
        curWord = {
          ru: h2Match[1].trim(), uz: h2Match[2].trim(), note: '', ex: '',
          pairWith: [], meaningGroup: '',
          partOfSpeech: '', pronunciation: '', forms: '', formation: '',
          synonyms: '', antonyms: '', collocations: '', mnemonic: ''
        };
        continue;
      }

      /* Bitta qatorlik boyitilgan maydonlar ("**Label:** qiymat" yoki
         "Label: qiymat"). Barchasi bir xil qoliplanadi, shuning uchun
         bitta yordamchi funksiya orqali o'qiladi — 7 marta bir xil kodni
         takrorlash o'rniga. */
      function matchLabel(text, label) {
        var bold = new RegExp('^\\*\\*' + label + ':\\*\\*\\s*');
        var plain = new RegExp('^' + label + ':\\s*');
        if (bold.test(text)) return text.replace(bold, '').trim();
        if (plain.test(text)) return text.replace(plain, '').trim();
        return null;
      }

      // Check for Blockquote note or example
      if (line.startsWith('>')) {
        var bq = line.replace(/^>+\s*/, '').trim();
        if (bq.startsWith('**Misol:**')) {
          var exText = bq.replace(/^\*\*Misol:\*\*\s*/, '').trim();
          if (curWord) curWord.ex = exText;
        } else if (bq.startsWith('Misol:')) {
          var exText = bq.replace(/^Misol:\s*/, '').trim();
          if (curWord) curWord.ex = exText;
        } else if (bq.startsWith('**Ma\'no guruhi:**') || bq.startsWith('Ma\'no guruhi:')) {
          /* MA'NO bo'yicha guruh. `Chalkashadi:` dan farqi: u yozilishi
             o'xshash so'zlarni bog'laydi, bu esa MA'NOSI bog'liqlarni.
             Bir xil yorliq yozilgan so'zlar bitta oila bo'ladi, ya'ni
             har so'zga qolganlarini sanab chiqish shart emas. */
          var mgText = bq.replace(/^\*?\*?Ma'no guruhi:\*?\*?\s*/, '').trim();
          if (curWord) curWord.meaningGroup = mgText;
        } else if (bq.startsWith('**Chalkashadi:**') || bq.startsWith('Chalkashadi:')) {
          // Adashtiriladigan so'zlar — AI (yoki qo'lda) .md ichida yozib qoldirgan bo'lsa,
          // Juftlash rejimi shu ro'yxatni birinchi navbatda ishonchli manba sifatida oladi.
          var pairText = bq.replace(/^\*?\*?Chalkashadi:\*?\*?\s*/, '').trim();
          if (curWord) curWord.pairWith = pairText.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        } else if (curWord && matchLabel(bq, 'Turkum') !== null) {
          curWord.partOfSpeech = matchLabel(bq, 'Turkum');
        } else if (curWord && matchLabel(bq, 'Yasalishi') !== null) {
          /* So'z QANDAY yasalgan / qayerdan kelib chiqqan.
             Rus tilida so'zlarning katta qismi prefiks+o'zak: `приходить`
             ni "при- + ходить" deb ko'rsatish o'nlab qarindosh so'zni bir
             yo'la ochib beradi. O'zlashgan so'zlar uchun esa manba tili
             (`вокзал` <- ingliz "Vauxhall") eslab qolishga yordam beradi.
             Ikkisi bitta maydonda: ko'p so'zda javob AYNAN BIR XIL gap. */
          curWord.formation = matchLabel(bq, 'Yasalishi');
        } else if (curWord && matchLabel(bq, 'Talaffuz') !== null) {
          curWord.pronunciation = matchLabel(bq, 'Talaffuz');
        } else if (curWord && matchLabel(bq, 'Shakllar') !== null) {
          curWord.forms = matchLabel(bq, 'Shakllar');
        } else if (curWord && matchLabel(bq, 'Sinonim') !== null) {
          curWord.synonyms = matchLabel(bq, 'Sinonim');
        } else if (curWord && matchLabel(bq, 'Antonim') !== null) {
          curWord.antonyms = matchLabel(bq, 'Antonim');
        } else if (curWord && matchLabel(bq, 'Birikma') !== null) {
          curWord.collocations = matchLabel(bq, 'Birikma');
        } else if (curWord && matchLabel(bq, 'Eslab qolish') !== null) {
          /* Bu qator ATAYLAB alohida maydon: mashqda eng ko'p ko'rinishi
             kerak bo'lgan yordam aynan shu — tovush o'xshashligi, tasvir
             yoki o'zak parchalash orqali eslab qolish yo'li. */
          curWord.mnemonic = matchLabel(bq, 'Eslab qolish');
        } else {
          if (curWord) {
            curWord.note = (curWord.note ? curWord.note + '\n' : '') + bq;
          }
        }
        continue;
      }

      // Check for standard 1) word - trans # note | ex  or  - word - trans
      var stdMatch = line.match(/^(?:\d+[.)]|[-*+])?\s*([^-—–#|]+?)\s*[-—–:]\s*([^#|]+)(?:#(.*))?$/);
      if (stdMatch) {
        flushWord();
        var ruPart = stdMatch[1].trim();
        var uzPart = stdMatch[2].trim();
        var rest = stdMatch[3] ? stdMatch[3].trim() : '';
        var notePart = '';
        var exPart = '';
        if (rest) {
          var pipeIdx = rest.indexOf('|');
          if (pipeIdx >= 0) {
            notePart = rest.substring(0, pipeIdx).trim();
            exPart = rest.substring(pipeIdx + 1).trim();
          } else {
            notePart = rest;
          }
        }
        currentWords.push({ ru: ruPart, uz: uzPart, note: notePart, ex: exPart });
        continue;
      }

      // Table row support: | ru | uz | note | ex |
      if (line.startsWith('|') && line.endsWith('|')) {
        var cols = line.split('|').map(function (c) { return c.trim(); }).filter(function (c, idx, arr) { return idx > 0 && idx < arr.length - 1; });
        if (cols.length >= 2 && !cols[0].includes('---') && cols[0].toLowerCase() !== 'ruscha' && cols[0].toLowerCase() !== 'so\'z') {
          flushWord();
          currentWords.push({
            ru: cols[0],
            uz: cols[1],
            note: cols[2] || '',
            ex: cols[3] || ''
          });
        }
      }
    }

    flushCat();
    return categories;
  }

  function bulkSheetHtml(nameValue, textValue) {
    return '<label class="field"><span>Kategoriya nomi</span><input class="input" id="vc-name" value="' + App.esc(nameValue || '') + '" placeholder="Masalan: 01. Hayvonlar"></label>' +
      '<p class="muted" style="font-size:12px;margin:4px 0 8px">Format: <code>1) so\'z - tarjima</code> yoki izoh/misol bilan: <code>1) so\'z - tarjima # izoh | misol gap</code></p>' +
      '<label class="field"><span>So\'zlar</span>' +
      '<textarea class="textarea" id="vc-text" rows="9" placeholder="1) cat - mushuk # Uy hayvoni | I have a black cat.&#10;2) dog - it # Vafodor do\'st | The dog barked.">' + App.esc(textValue || '') + '</textarea></label>' +
      '<button class="btn" id="vc-save">Saqlash</button>';
  }

  App.actions.vocabDbOptions = function(a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var sh = App.sheet(
      '<button class="list-row" data-act="vocabAddCat" data-arg=\'' + App.arg(a) + '\'>' +
        '<span class="li-ic" data-icon="plus" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Yangi kategoriya</div><div class="li-sub">Bo\'sh lug\'at bo\'limi ochish</div></div>' +
      '</button>' +
      '<button class="list-row" data-act="vocabImportMDToDict" data-arg=\'' + App.arg(a) + '\'>' +
        '<span class="li-ic" data-icon="upload" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Lug\'atga MD fayl yuklash (Import)</div><div class="li-sub">.md fayldagi so\'zlarni to\'g\'ridan-to\'g\'ri lug\'at bazasiga qo\'shish</div></div>' +
      '</button>' +
      '<button class="list-row" data-act="vocabExportAllMD" data-arg=\'' + App.arg(a) + '\'>' +
        '<span class="li-ic" data-icon="download" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Barcha lug\'atlarni MD qilib yuklab olish (Export)</div><div class="li-sub">To\'liq lug\'at bazasini bitta .md fayl sifatida yuklash</div></div>' +
      '</button>' +
      '<button class="list-row" data-act="vocabUploadMD" data-arg=\'' + App.arg(a) + '\'>' +
        '<span class="li-ic" data-icon="book" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">MD Kitoblar bo\'limiga yuklash</div><div class="li-sub">Interaktiv kitob formatida o\'qish uchun yuklash</div></div>' +
      '</button>',
      { title: 'Lug\'at va MD amallari' }
    );
  };

  App.actions.vocabExportCatMD = function (a) {
    if (App._sheetNode) App.closeSheet();
    var lang = a.lang || 'russian';
    var cat = a.cat || '';
    var words = (V.data && V.data[cat]) || [];
    if (!words.length) {
      App.toast('⚠️ Ushbu kategoriyada so\'zlar mavjud emas');
      return;
    }
    var mdText = categoryToMd(cat, words, lang);
    var safeCat = cat.replace(/[\\/:*?"<>|]/g, '_');
    App.download(safeCat + '.md', mdText);
    App.toast('✅ ' + safeCat + '.md yuklab olindi');
  };

  App.actions.vocabExportAllMD = function (a) {
    if (App._sheetNode) App.closeSheet();
    var lang = a.lang || 'russian';
    var cats = Object.keys(V.data || {});
    if (!cats.length) {
      App.toast('⚠️ Lug\'atda ma\'lumotlar mavjud emas');
      return;
    }
    var totalWords = 0;
    var allMd = [
      '# ' + (lang === 'russian' ? 'Rus tili lug\'at bazasi' : 'Ingliz tili lug\'at bazasi'),
      '',
      '> Jami kategoriyalar: ' + cats.length,
      '',
      '========================================',
      ''
    ];
    cats.forEach(function (cat) {
      var words = V.data[cat] || [];
      totalWords += words.length;
      allMd.push(categoryToMd(cat, words, lang));
      allMd.push('\n\n========================================\n\n');
    });
    var fileName = (lang === 'russian' ? 'Rus_tili_lugat' : 'Ingliz_tili_lugat') + '_toʻliq.md';
    App.download(fileName, allMd.join('\n'));
    App.toast('✅ ' + totalWords + ' ta so\'z .md qilib yuklandi');
  };

  App.actions.vocabImportMDToDict = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    if (App._sheetNode) App.closeSheet();
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.md,.txt';
    inp.onchange = function (e) {
      var file = e.target.files[0];
      if (!file) return;
      var defaultName = file.name.replace(/\.(md|txt)$/i, '');
      var reader = new FileReader();
      reader.onload = function (evt) {
        var text = evt.target.result;
        var parsed = parseMdToDictCategories(text, defaultName);
        if (!parsed.length) {
          App.toast('⚠️ MD fayldan so\'zlar topilmadi. Formatni tekshiring.');
          return;
        }
        var promises = parsed.map(function (item) {
          var catName = (a.folder ? a.folder + '/' : '') + item.category;
          return App.call('save_dict_cat', { lang: a.lang, category: catName, words: item.words });
        });
        Promise.all(promises).then(function () {
          App.toast('✅ ' + parsed.length + ' ta kategoriya lug\'atga saqlandi');
          App.reload();
        }).catch(function (err) {
          App.toast('⚠️ Xatolik: ' + err.message);
        });
      };
      reader.readAsText(file);
    };
    inp.click();
  };


  App.actions.vocabUploadMD = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    if (App._sheetNode) App.closeSheet();
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.md';
    inp.onchange = function (e) {
      var file = e.target.files[0];
      if (!file) return;
      var defaultName = file.name.replace(/\.md$/i, '');
      var customName = prompt('Baza uchun nom kiriting:', defaultName);
      if (!customName || customName.trim() === '') return;
      var finalName = customName.trim();
      var reader = new FileReader();
      reader.onload = function (evt) {
        var text = evt.target.result;
        var mdFiles = {};
        try { mdFiles = JSON.parse(localStorage.getItem('vocab_md_files_v1_' + a.lang) || '{}'); } catch(ex) {}
        mdFiles[finalName] = text;
        localStorage.setItem('vocab_md_files_v1_' + a.lang, JSON.stringify(mdFiles));
        /* Fayl QAYSI papkada yuklangan bo'lsa o'sha yerda qoladi */
        var fmap = mdFolders(a.lang);
        fmap[finalName] = a.folder || '';
        setMdFolders(a.lang, fmap);
        App.toast('Baza yuklandi!');
        App.go('vocab_md_list', { lang: a.lang });
      };
      reader.readAsText(file);
    };
    inp.click();
  };

  App.actions.vocabDeleteMD = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.confirm('“' + a.mdId + '” o‘chirilsinmi?', function () {
      var mdFiles = {};
      try { mdFiles = JSON.parse(localStorage.getItem('vocab_md_files_v1_' + a.lang) || '{}'); } catch(ex) {}
      delete mdFiles[a.mdId];
      localStorage.setItem('vocab_md_files_v1_' + a.lang, JSON.stringify(mdFiles));
      // Papka yozuvi ham tozalansin — aks holda xarita asta-sekin axlat to'playdi
      var fmap = mdFolders(a.lang);
      delete fmap[a.mdId];
      setMdFolders(a.lang, fmap);
      App.closeSheet(); App.toast('O‘chirildi'); App.go('vocab_md_list', { lang: a.lang });
    }, { danger: true, yes: 'O‘chirish' });
  };

  App.actions.vocabMDMenu = function (a) {
    var html = App.learnActionRow('Yuklab olish', 'download', 'vocabDownloadMDFile', a);
    if (!a.isSys && !(window.Auth && Auth.isReadOnly && Auth.isReadOnly())) {
      html = App.learnActionRow('Tahrirlash', 'edit', 'vocabRenameMD', a) + html +
        App.learnActionRow('O‘chirish', 'trash', 'vocabDeleteMD', a, true);
    }
    App.sheet(html, { title: a.mdId, cls: 'learn-actions' });
  };

  App.actions.vocabRenameMD = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) return;
    App.prompt({ title: 'Tahrirlash', label: 'Yangi nom', value: a.mdId, ok: 'Saqlash' }, function (name) {
      if (name === a.mdId) return;
      var key = 'vocab_md_files_v1_' + a.lang;
      try {
        var files = JSON.parse(localStorage.getItem(key) || '{}');
        if (!Object.hasOwn(files, a.mdId)) return;
        if (Object.hasOwn(files, name)) { App.toast('Bu nom band'); return; }
        var folders = mdFolders(a.lang);
        var nextFiles = Object.assign(Object.create(null), files);
        var nextFolders = Object.assign(Object.create(null), folders);
        nextFiles[name] = files[a.mdId];
        nextFolders[name] = folders[a.mdId] || '';
        delete nextFiles[a.mdId];
        delete nextFolders[a.mdId];
        localStorage.setItem(key, JSON.stringify(nextFiles));
        setMdFolders(a.lang, nextFolders);
        App.reload();
      } catch (error) { App.toast(error.message); }
    });
  };

  /* ---------- MD Kitoblar alohida sahifasi ---------- */
    var SYSTEM_MD_BOOKS = {
    russian: [
      { id: 'Rus_tili_slovar_5000', title: '📙 Rus tili Amaliy lug\'at (5200 so\'z · 25 toifa)', file: 'Rus_tili_slovar_5000.md', desc: '5 203 ta so\'z: Ruscha, O\'zbekcha, Tushuntirish izohi va namunaviy gaplar bilan', isSys: true },
      { id: '229_ta_fel_MUKAMMAL', title: '🔥 229 ta Rus tili Fe\'llari (Mukammal AI Lug\'at)', file: '229_ta_fel_MUKAMMAL.md', desc: '229 ta asosiy fe\'llar: Infinitiv, Shakl, Vid juftligi, Sinonimlar va Misollar bilan', isSys: true },
      { id: 'Rus_tili_1000_soz_MUKAMMAL', title: '⭐ Rus tili 1000 so\'z (Mukammal Tavsifli AI Lug\'at)', file: 'Rus_tili_1000_soz_MUKAMMAL.md', desc: '1 000 ta so\'z: Qayerda, Shakl, Vid juftligi, Ma\'nodosh va Misollar bilan', isSys: true },
      { id: 'Rus_tili_8000_soz_TARJIMA', title: 'Rus tili 8000 so\'z (Tarjima bilan)', file: 'Rus_tili_8000_soz_TARJIMA.md', desc: '8 000 ta ruscha so\'z o\'zbekcha tarjimalari bilan', isSys: true },
      { id: 'Rus_tili_8000_soz', title: 'Rus tili 8000 so\'z (Asl ro\'yxat)', file: 'Rus_tili_8000_soz.md', desc: '8 000 ta eng faol ruscha so\'zlar ro\'yxati', isSys: true }
    ],
    english: [
      { id: 'Ingliz_tili_8000_soz_TARJIMA', title: 'Ingliz tili 8000 so\'z (Tarjima bilan)', file: 'Ingliz_tili_8000_soz_TARJIMA.md', desc: '8 000 ta inglizcha so\'z o\'zbekcha tarjimalari bilan', isSys: true },
      { id: 'Ingliz_tili_8000_soz', title: 'Ingliz tili 8000 so\'z (Asl ro\'yxat)', file: 'Ingliz_tili_8000_soz.md', desc: '8 000 ta eng faol inglizcha so\'zlar ro\'yxati', isSys: true }
    ]
  };

  function lexiconBookSpec(mdId) {
    if (mdId === 'Rus_tili_8000_soz_TARJIMA') return { lang: 'russian', tr: true };
    if (mdId === 'Rus_tili_8000_soz') return { lang: 'russian', tr: false };
    if (mdId === 'Ingliz_tili_8000_soz_TARJIMA') return { lang: 'english', tr: true };
    if (mdId === 'Ingliz_tili_8000_soz') return { lang: 'english', tr: false };
    return null;
  }

  App.actions.vocabDownloadMDFile = function (a) {
    if (a.isSys) {
      var spec = lexiconBookSpec(a.mdId);
      var loader = spec && window.Lexicon
        ? window.Lexicon.load(spec.lang).then(function () {
            var md = window.Lexicon.toMarkdown(spec.lang, spec.tr);
            if (!md) throw new Error('Faylni yuklab bo\'lmadi');
            return md;
          })
        : fetch('assets/md_books/' + a.file).then(function (r) {
            if (!r.ok) throw new Error('Faylni yuklab bo\'lmadi');
            return r.text();
          });
      loader.then(function (txt) {
        App.download(a.file, txt);
        App.toast('✅ ' + a.file + ' yuklab olindi');
      }).catch(function (e) {
        App.toast('⚠️ ' + e.message);
      });
    } else {
      var mdFiles = {};
      try { mdFiles = JSON.parse(localStorage.getItem('vocab_md_files_v1_' + a.lang) || '{}'); } catch(ex) {}
      var txt = mdFiles[a.mdId] || '';
      if (txt) {
        App.download(a.mdId + '.md', txt);
        App.toast('✅ ' + a.mdId + '.md yuklab olindi');
      }
    }
  };
  App.view('vocab_md_list', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang || 'english';
      var backView = 'vocab';
      var backParams = { lang: lang };

      page.innerHTML = topbar('MD Kitoblar', backView, backParams,
        '<div class="voc-acts">' +
        '<button class="icon-btn ghost" data-act="vocabUploadMD" data-arg=\'' + App.arg({ lang: lang }) + '\' aria-label="MD yuklash" title="MD kitob yuklash"><span data-icon="plus" data-icon-size="19"></span></button>' +
        '</div>') +
        '<div class="flex" style="gap:8px;margin-bottom:12px">' +
        '<input class="input" id="vmd-q" placeholder="Kitob qidirish..." style="flex:1">' +
        '</div>' +
        '<div id="vmd-items"><div class="load-wrap"><div class="spinner"></div></div></div>';

      App.icons(page);

      var render = function () {
        var box = App.el('vmd-items'); if (!box) return;
        var mdFiles = {};
        try { mdFiles = JSON.parse(localStorage.getItem('vocab_md_files_v1_' + lang) || '{}'); } catch(ex) {}
        var mdKeys = Object.keys(mdFiles);

        var sysBooks = SYSTEM_MD_BOOKS[lang] || [];
        var allItems = [];
        sysBooks.forEach(function (b) {
          allItems.push({
            id: b.id,
            title: b.title,
            desc: b.desc,
            file: b.file,
            isSys: true
          });
        });
        mdKeys.forEach(function (k) {
          allItems.push({
            id: k,
            title: k,
            desc: 'Foydalanuvchi fayli · .md',
            file: k + '.md',
            isSys: false
          });
        });

        var q = (App.el('vmd-q').value || '').trim().toLowerCase();
        var shown = q ? allItems.filter(function (it) {
          return it.title.toLowerCase().indexOf(q) >= 0 || it.desc.toLowerCase().indexOf(q) >= 0;
        }) : allItems;

        if (!shown.length) {
          box.innerHTML = App.empty({
            icon: 'list',
            title: q ? 'Kitob topilmadi' : 'MD Kitoblar yo\'q',
            text: q ? 'Boshqa nom bilan qidiring.' : 'Yuqoridagi + tugmasi orqali .md faylini yuklang.'
          });
          App.icons(box);
          return;
        }

        box.innerHTML = '<div class="chat-list">' + shown.map(function (it) {
          var char = it.title.charAt(0).toUpperCase() || 'D';
          var hold = App.learnHold('vocabMDMenu', {
            lang: lang, mdId: it.id, file: it.file, isSys: it.isSys
          });
          return '<div class="chat-item">' +
            '<button class="chat-row"' + hold + ' data-act="go" data-arg=\'' +
            App.arg({ v: 'vocab_md_read', p: { lang: lang, mdId: it.id, file: it.file, isSys: it.isSys, title: it.title } }) + '\'>' +
            '<span class="chat-av chat-av-num" style="background:' + (it.isSys ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : '#fff') + ';color:' + (it.isSys ? '#fff' : 'var(--accent,#007aff)') + ';font-size:18px;font-weight:800">' + App.esc(char) + '</span>' +
            '<span class="chat-main">' +
              '<span class="chat-title">' + App.esc(it.title) + (it.isSys ? ' <span class="tag-magic">✨ Asosiy</span>' : '') + '</span>' +
              '<span class="chat-sub">' + App.esc(it.desc) + '</span>' +
            '</span>' +
            '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span></button>' +
            '</div>';
        }).join('') + '</div>';

        App.icons(box);
      };

      App.el('vmd-q').oninput = render;
      render();
    }
  });

  App.view('vocab_md_read', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang || 'english';
      var fname = params.mdId;
      var isSys = params.isSys === '1' || params.isSys === true;
      var file = params.file;
      var title = params.title || fname || 'MD Fayl';

      var topActs = '<button class="icon-btn ghost" data-act="vocabDownloadMDFile" data-arg=\'' +
        App.arg({ lang: lang, mdId: fname, file: file, isSys: isSys }) + '\' aria-label="Yuklab olish" title=".md faylni yuklab olish"><span data-icon="download" data-icon-size="18"></span></button>';

      page.innerHTML = topbar(title, 'vocab_md_list', { lang: lang }, topActs) +
        '<div id="vmd-read-body"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);

      function showContent(txt) {
        var box = App.el('vmd-read-body');
        if (!box) return;
        var contentHtml = txt ? App._mdToHtml(txt) : 'Fayl topilmadi yoki yuklanmadi.';
        box.innerHTML = '<div style="overflow-x:auto; padding-bottom:30px;"><div class="md-content">' + contentHtml + '</div></div>';
        App.icons(box);
      }

      if (isSys && file) {
        var spec = lexiconBookSpec(fname);
        var loader = spec && window.Lexicon
          ? window.Lexicon.load(spec.lang).then(function () { return window.Lexicon.toMarkdown(spec.lang, spec.tr); })
          : fetch('assets/md_books/' + file).then(function (r) {
              if (!r.ok) throw new Error('Fayl topilmadi');
              return r.text();
            });
        loader.then(function (txt) {
          showContent(txt);
        }).catch(function (e) {
          showContent('Fayl yuklashda xatolik: ' + e.message);
        });
      } else {
        var mdFiles = {};
        try { mdFiles = JSON.parse(localStorage.getItem('vocab_md_files_v1_' + lang) || '{}'); } catch(ex) {}
        showContent(mdFiles[fname]);
      }
    }
  });

  App.actions.vocabAddCat = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    /* Papka ichida turgan bo'lsak nom maydoni "курс/чтение/" bilan
       to'ldiriladi — foydalanuvchi faqat oxirini yozadi va lug'at
       o'sha papkada paydo bo'ladi. Yangi ichma-ich papka ochish uchun
       yana "/" qo'shsa bo'ladi. */
    var pre = a.folder ? a.folder + '/' : '';
    var sh = App.sheet(bulkSheetHtml(pre, ''), { title: 'Yangi kategoriya' });
    var nameEl = sh.querySelector('#vc-name');
    if (pre) setTimeout(function () {
      nameEl.focus();
      try { nameEl.setSelectionRange(pre.length, pre.length); } catch (e) {}
    }, 350);
    sh.querySelector('#vc-save').onclick = function () {
      var name = nameEl.value.trim().replace(/\/+$/, '');
      var words = parseWords(sh.querySelector('#vc-text').value);
      if (!name) return App.toast('Kategoriya nomini kiriting');
      if (!words.length) return App.toast('Kamida bitta so\'z kerak — formatni tekshiring');
      App.call('save_dict_cat', { lang: a.lang, category: name, words: words, create_only: true }).then(function () {
        App.closeSheet(); App.toast('✅ ' + words.length + ' ta so\'z saqlandi'); App.reload();
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    };
  };


  /* ---------- AI uchun qo'llanma (lug'at .md formati) ----------
     Asosiy maqsad — `Chalkashadi:` qatorini tushuntirish. Juftlash rejimi
     o'xshash so'zlarni O'ZI ham topadi, lekin avtomatik topilgani faqat
     yozilishiga qaraydi: ma'nosi bo'yicha chalkashtiriladigan so'zlarni
     (masalan "снимать/убирать") u bilolmaydi. Shuni faylda ko'rsatib
     qo'yish mumkin va u avtomatik topilganidan ustun turadi. */
  var VOCAB_AI_GUIDE = [
    '# Lug\'at .md formati — AI uchun qo\'llanma',
    '',
    'Quyidagi formatda lug\'at tayyorla. Har so\'z `##` sarlavhasi bilan boshlanadi.',
    '',
    '```markdown',
    '# Kategoriya nomi',
    '',
    '## 1. слово — tarjimasi',
    '',
    '> Qayerda: so\'z qanday holatda ishlatilishi — bir qatorda, aniq',
    '',
    '> Turkum: fe\'l',
    '',
    '> Yasalishi: при- (yaqinlashmoq) + ходить (yurmoq)',
    '',
    '> **Ma\'no guruhi:** bormoq',
    '',
    '> **Chalkashadi:** похожее1, похожее2',
    '',
    '> **Misol:** Rus tilidagi gap. (o\'zbekcha tarjimasi)',
    '',
    '## 2. другое — boshqa tarjima',
    '```',
    '',
    'Faqat shu maydonlar. Boshqa qator QO\'SHMA — ilova ularni ko\'rsatmaydi.',
    '',
    '## Har maydon nima uchun',
    '',
    '- `Qayerda:` — so\'z qanday vaziyatda ishlatilishini bir qatorda tushuntir.',
    '  Bu asosiy izoh, Reels\'da ham shu ko\'rinadi.',
    '- `**Misol:**` — rus/ingliz gap, qavs ichida o\'zbekcha tarjimasi.',
    '  Qavs ATAYLAB kerak: ilova undan tarjimani ajratib oladi.',
    '- `Yasalishi:` — so\'z qanday yasalgan yoki qayerdan kelib chiqqan.',
    '  Reels\'da "Batafsil" bosilganda ko\'rinadi (pastda).',
    '- Qolgan ikkitasi — FILTR TIZIMI uchun (pastda).',
    '',
    '## `Turkum:` — filtr uchun',
    '',
    'Bosh sahifadagi "Turkum" filtri shu qatordan yasaladi. Ro\'yxat qattiq',
    'belgilanmagan: sen qanday yozsang, filtrda o\'sha paydo bo\'ladi.',
    '',
    'Bitta so\'z bilan yoz, qavs va qo\'shimchasiz:',
    '',
    '    fe\'l · ot · sifat · son · ravish · olmosh',
    '    predlog · bog\'lovchi · yuklama · undov',
    '',
    'Yangi tur uchrasa o\'zing nom ber (masalan `undov` — "ого", "yeah").',
    'MUHIM: bir turkum uchun HAR DOIM bir xil so\'z yoz, aks holda filtrda',
    'ikkita alohida qator bo\'lib chiqadi.',
    '',
    '## `Yasalishi:` — so\'z qayerdan kelib chiqqan',
    '',
    'BITTA qator. Ikki xil savolga javob beradi va odatda ikkalasi bir gapda',
    'birlashadi: so\'z qanday QISMLARDAN yasalgan, va u qayerdan PAYDO',
    'bo\'lgan.',
    '',
    '**1) Qismlarga ajraladigan so\'z** — eng ko\'p uchraydigani. Rus tilida',
    'so\'zlarning katta qismi prefiks + o\'zak. Har bo\'lakning ma\'nosini',
    'qavsda ko\'rsat:',
    '',
    '    > Yasalishi: при- (yaqinlashmoq) + ходить (yurmoq)',
    '    > Yasalishi: пере- (qaytadan) + писать (yozmoq)',
    '    > Yasalishi: учить (o\'rgatmoq) + -тель (ish bajaruvchi shaxs)',
    '',
    'Bu eng foydali qism: bitta prefiksni tushungan odam o\'nlab qarindosh',
    'so\'zni birdaniga ochadi. `Chalkashadi:` ro\'yxatidagi bir o\'zakli',
    'fe\'llarga aynan shu qator izoh beradi.',
    '',
    '**2) O\'zlashgan so\'z** — qaysi tildan kirgani va asl ma\'nosi:',
    '',
    '    > Yasalishi: ingliz "Vauxhall" — Londondagi bekat nomi',
    '    > Yasalishi: lotin "computare" (hisoblamoq)',
    '    > Yasalishi: turkiy "qarpuz" — tarvuz',
    '',
    '**3) Ajralmaydigan tub so\'z** (`дом`, `вода`, `рука`) — bu qatorni',
    'umuman YOZMA. Zo\'rma-zo\'raki tarix o\'ylab topilgani yolg\'on bo\'ladi.',
    '',
    'Qoidalar:',
    '- Bir qatordan oshirma, ensiklopediya kerak emas.',
    '- Tushuntirish O\'ZBEKCHA, so\'z bo\'laklari asl tilida.',
    '- ISHONCHING KOMIL bo\'lmasa yozma. Noto\'g\'ri yasalish noto\'g\'ri',
    '  o\'rganishga olib keladi — bo\'sh qoldirish undan yaxshi.',
    '',
    '## `Chalkashadi:` — YOZILISHI o\'xshash so\'zlar',
    '',
    'O\'rganuvchi adashtiradigan so\'zlarni ko\'rsatadi. Dastur o\'xshash so\'zlarni',
    'o\'zi ham topadi, lekin u faqat YOZILISHIGA qaraydi. Sen esa MA\'NOSINI',
    'bilasan — shuning uchun quyidagilarni albatta yoz:',
    '',
    '1. **Bir o\'zakdan, prefiksi boshqa fe\'llar** — ma\'no aynan prefiksda:',
    '   `давать / отдавать / передавать / раздавать / выдавать / продавать`',
    '2. **Yozilishi deyarli bir xil, ma\'nosi butunlay boshqa**:',
    '   `предавать` (xiyonat qilmoq) va `придавать` (qo\'shmoq)',
    '3. **Ma\'nosi yaqin, ishlatilishi boshqa** — buni FAQAT sen bilasan,',
    '   dastur hech qachon topolmaydi: `оплатить / уплатить / заплатить`',
    '',
    'Qoidalar:',
    '- Faqat SHU faylda mavjud so\'zlarni yoz, aks holda e\'tiborsiz qoladi.',
    '- Vergul bilan ajrat.',
    '- Chalkashtirmaydigan so\'zni yozma — ortiqcha juftlik mashqni buzadi.',
    '- Bir so\'z uchun 1-7 tagacha yetarli.',
    '',
    '## `Ma\'no guruhi:` — MA\'NOSI bog\'liq so\'zlar',
    '',
    '`Chalkashadi:` yozilishi o\'xshashlar uchun.',
    '`Ma\'no guruhi:` esa ma\'nosi bog\'liqlar uchun — ular bir-biriga umuman',
    'o\'xshamasligi mumkin.',
    '',
    'Misol: "bormoq" tushunchasiga rus tilida bir nechta so\'z kiradi:',
    '',
    '```markdown',
    '## 1. иду — ketyapman (piyoda, hozir)',
    '',
    '> **Ma\'no guruhi:** bormoq',
    '',
    '## 2. хожу — yuraman (odatda, takroriy)',
    '',
    '> **Ma\'no guruhi:** bormoq',
    '',
    '## 3. еду — ketyapman (transportda)',
    '',
    '> **Ma\'no guruhi:** bormoq',
    '```',
    '',
    'Bir xil yorliq yozilgan so\'zlar BITTA guruh bo\'ladi. Har so\'zga',
    'qolganlarini sanab chiqish SHART EMAS — bitta yorliq yetarli.',
    '',
    'Qanday yorliq tanlash kerak:',
    '- Yorliq — O\'ZBEKCHA tushuncha nomi: `bormoq`, `gapirmoq`, `ko\'rmoq`,',
    '  `vaqt`, `oila a\'zolari`, `ranglar`.',
    '- Bir tushuncha uchun HAR DOIM bir xil yorliq yoz, aks holda guruh',
    '  ikkiga bo\'linib ketadi (`bormoq` va `borish` — ikki xil guruh).',
    '- Guruhda kamida 2 ta so\'z bo\'lsin, aks holda u ko\'rsatilmaydi.',
    '- Eng foydalisi — o\'zbekchada BITTA so\'z, rus tilida esa bir nechta:',
    '  aynan shunda o\'rganuvchi qaysi birini qachon ishlatishni bilmaydi.',
    '',
    '## Umumiy qoidalar',
    '',
    '- `Qayerda:` va `**Misol:**` — HAR so\'zga yoz.',
    '- `Turkum:` — HAR so\'zga yoz, filtr shunga tayanadi.',
    '- `Yasalishi:`, `Ma\'no guruhi:`, `**Chalkashadi:**` — faqat O\'RINLI',
    '  bo\'lsa yoz. Majburlama: ko\'p so\'zda ular bo\'lmaydi va bu normal.',
    '- Har faylda 20-40 so\'zdan oshirma — katta faylda AI charchab,',
    '  oxirgi so\'zlarga sayoz yozadi.',
    ''
  ].join('\n');

  App.actions.vocabAiGuide = function (a) {
    var html =
      '<p class="muted" style="font-size:12.5px;margin:0 0 12px">' +
      'Bu matnni AI ga bering (ChatGPT, Claude va h.k.) — u to\'g\'ri formatda, ' +
      'juftliklari ko\'rsatilgan .md tayyorlab beradi. Keyin uni "So\'zlarni yangilash" orqali yuklang.</p>' +
      '<div class="btn-row" style="margin-bottom:12px">' +
      '<button class="btn" id="vg-copy"><span data-icon="copy" data-icon-size="15"></span>Nusxa olish</button>' +
      '<button class="btn sec" id="vg-dl"><span data-icon="download" data-icon-size="15"></span>.md yuklab olish</button>' +
      '</div>' +
      '<pre class="md-pre" style="white-space:pre-wrap;font-size:11.5px;line-height:1.5;max-height:50vh;overflow:auto">' +
      App.esc(VOCAB_AI_GUIDE) + '</pre>';
    var sh = App.sheet(html, { title: 'AI uchun qo\'llanma' });
    App.icons(sh);
    sh.querySelector('#vg-copy').onclick = function () {
      try {
        navigator.clipboard.writeText(VOCAB_AI_GUIDE)
          .then(function () { App.toast('✅ Nusxa olindi'); })
          .catch(function () { App.toast('⚠️ Nusxa olinmadi'); });
      } catch (e) { App.toast('⚠️ Nusxa olinmadi'); }
    };
    sh.querySelector('#vg-dl').onclick = function () {
      App.download('Lugat-AI-qollanma.md', VOCAB_AI_GUIDE);
    };
  };

  App.actions.vocabCatManage = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var html =
      '<button class="list-row" data-act="vocabExportCatMD" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="download" data-icon-size="15"></span><div class="li-main"><div class="li-title">MD fayl qilib yuklab olish (.md)</div><div class="li-sub">Ushbu kategoriyadagi so\'zlarni .md fayl sifatida yuklash</div></div></button>' +
      '<button class="list-row" data-act="vocabAiGuide" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" style="background:var(--accent-soft);color:var(--accent)" data-icon="file" data-icon-size="15"></span><div class="li-main"><div class="li-title">AI uchun qo\'llanma</div><div class="li-sub">Shu matnni AI ga bering — juftliklari bilan to\'g\'ri .md tayyorlab beradi</div></div></button>' +
      '<button class="list-row" data-act="vocabCatReplace" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="upload" data-icon-size="15"></span><div class="li-main"><div class="li-title">So\'zlarni yangilash</div></div></button>' +
      '<button class="list-row" data-act="vocabCatRename" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="edit" data-icon-size="15"></span><div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      '<button class="list-row" data-act="vocabCatHide" data-arg=\'' + App.arg(a) + '\'>' +
      '<span class="li-ic" data-icon="close" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title">Yashirish</div>' +
      '<div class="li-sub">Ro\'yxatdan olinadi, so\'zlar saqlanadi</div></div></button>' +
      '<button class="list-row" data-act="vocabCatDelete" data-arg=\'' + App.arg(a) + '\' style="color:var(--danger)"><span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="trash" data-icon-size="15"></span><div class="li-main"><div class="li-title" style="color:var(--danger)">O\'chirish</div></div></button>';
    App.sheet(html, { title: a.cat });
  };
  App.actions.vocabCatReplace = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    var existing = (V.data[a.cat] || []).map(function (w, i) {
      var line = (i + 1) + ') ' + w.ru + ' - ' + w.uz;
      if (w.note || w.ex) {
        line += ' # ' + (w.note || '') + (w.ex ? ' | ' + w.ex : '');
      }
      return line;
    }).join('\n');
    var sh = App.sheet(bulkSheetHtml(a.cat, existing), { title: 'So\'zlarni yangilash' });
    sh.querySelector('#vc-name').setAttribute('disabled', 'disabled');
    sh.querySelector('#vc-save').onclick = function () {
      var words = parseWords(sh.querySelector('#vc-text').value);
      if (!words.length) return App.toast('Kamida bitta so\'z kerak');
      App.call('save_dict_cat', { lang: a.lang, category: a.cat, words: words }).then(function () {
        App.closeSheet(); App.toast('✅ ' + words.length + ' ta so\'z saqlandi'); App.reload();
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    };
  };
  App.actions.vocabCatRename = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    var parent = catParent(a.cat);
    App.prompt({ title: 'Tahrirlash', label: 'Yangi nom', value: lastSeg(a.cat) }, function (name) {
      if (a.folder && name.includes('/')) { App.toast('Papka nomida / ishlatmang'); return; }
      var next = name.includes('/') ? name : (parent ? parent + '/' : '') + name;
      App.call('rename_dict_cat', { lang: a.lang, old_name: a.cat, new_name: next, folder: !!a.folder })
        .then(App.reload).catch(function (e) { App.toast(e.message); });
    });
  };
  App.actions.vocabCatDelete = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var what = a.folder ? ' papkasi va ichidagi lug‘atlar' : ' lug‘ati va undagi barcha so‘zlar';
    App.confirm('“' + a.cat + '”' + what + ' o‘chiriladi.', function () {
      App.call('delete_dict_cat', { lang: a.lang, category: a.cat, folder: !!a.folder })
        .then(function () { App.toast('O‘chirildi'); App.reload(); })
        .catch(function (e) { App.toast(e.message); });
    }, { danger: true, yes: 'O‘chirish' });
  };

  /* ================= "Yodladim" belgisi =================
     Darsliklardagi bilan AYNI mexanizm (`readmark.js`): qatorni 3 soniya
     bosib turilsa varaq chiqadi, tasdiqlansa doiraning burchagida yashil
     galichka paydo bo'ladi.

     Nega uzoq bosish: qator bosilganda lug'at OCHILADI. Belgilash ham
     shu qatorda bo'lgani uchun ikkisi ajratilishi kerak, aks holda
     tasodifan bosilib "yodladim" bo'lib qolardi.

     Kalit `dict` / `dictfolder` deb nomlangan — darsliklardagi
     `topic` / `folder` bilan chalkashmasin (ikkalasi bir xil `lang`
     qiymatini ishlatishi mumkin). */
  function RM() { return window.ReadMark; }

  function tickHtml() {
    return '<span class="rm-tick"><svg viewBox="0 0 24 24" width="11" height="11" fill="none">' +
      '<path d="M5 12l5 5L20 6" stroke="currentColor" stroke-width="3.4" ' +
      'stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  }

  /* Doira + galichka birga tursin. Galichkasiz o'ramning keragi yo'q —
     ortiqcha element chizmaymiz. */
  function avatarHtml(badge, done) {
    if (!done) return badge;
    return '<span class="rm-av-wrap">' + badge + tickHtml() + '</span>';
  }

  function isMarked(lang, kind, key) {
    return !!(RM() && RM().isRead(lang, kind, key));
  }

  App.actions.vocabLearnMenu = function (a) {
    var folder = a.kind === 'dictfolder';
    var html = RM() ? App.learnActionRow(isMarked(a.lang, a.kind, a.key) ?
      'Belgini olib tashlash' : 'Yodladim', 'check', 'vocabLearnMark', a) : '';
    if (!(window.Auth && Auth.isReadOnly && Auth.isReadOnly())) {
      var args = { lang: a.lang, cat: a.key, folder: folder };
      html += App.learnActionRow('Tahrirlash', 'edit', 'vocabCatRename', args) +
        App.learnActionRow('Yashirish', 'close', folder ? 'vocabFolderHide' : 'vocabCatHide',
          { lang: a.lang, folder: a.key, cat: a.key }) +
        App.learnActionRow('O‘chirish', 'trash', 'vocabCatDelete', args, true);
    }
    if (html) App.sheet(html, { title: a.name, cls: 'learn-actions' });
  };

  App.actions.vocabLearnMark = function (a) {
    RM().setRead(a.lang, a.kind, a.key, !isMarked(a.lang, a.kind, a.key));
    App.closeSheet();
    App.reload();
  };

  /* C / V — "faqat shu lug'atning so'zlarini ko'rish".
     Lug'at bo'limining bosh sahifasida bu tugma butun papkani ochadi;
     bitta lug'at ichida esa `folder` sifatida SHU kategoriyaning to'liq
     yo'li beriladi, ya'ni ko'rgichda faqat shu lug'at chiqadi
     (`vocab-browse.js` dagi `inScope`). */
  function browseBtnHtml(lang, cat) {
    return '<button class="icon-btn ghost voc-key" data-act="go" data-arg=\'' +
      App.arg({ v: 'vocab_browse', p: { lang: lang, folder: cat, back: 'practice' } }) + '\' ' +
      'aria-label="Shu lug\'atdagi so\'zlar" title="Shu lug\'atdagi so\'zlar">' +
      (lang === 'russian' ? 'C' : 'V') + '</button>';
  }

  var practiceCategories = [
    ['all', 'Barcha so‘zlar'],
    ['unlearned', 'Yodlanmaganlar'],
    ['saved', 'Saqlanganlar'],
    ['learned', 'Yodlanganlar'],
    ['groups', 'Rang guruhlari']
  ];

  function rangeKey(lang, cat) { return lang + '::' + cat; }

  function readFilterMap(key) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (e) { return {}; }
  }

  function normalizeRange(from, to, total) {
    if (!total) return { from: 1, to: 0 };
    from = Math.min(total, Math.max(1, parseInt(from, 10) || 1));
    to = Math.min(total, Math.max(1, parseInt(to, 10) || total));
    return { from: Math.min(from, to), to: Math.max(from, to) };
  }

  function practiceFilter(lang, cat, total) {
    var key = rangeKey(lang, cat);
    var saved = readFilterMap('vocab_range_v1')[key] || {};
    var filter = normalizeRange(saved.from, saved.to, total);
    var colors = window.WordState && window.WordState.COLORS || [];
    if (practiceCategories.some(function (entry) { return entry[0] === saved.category; })) {
      filter.category = saved.category;
    } else {
      filter.category = readFilterMap('vocab_all_mode_v1')[key] ? 'all' : 'unlearned';
    }
    filter.color = filter.category === 'groups' &&
      colors.some(function (entry) { return entry.hex === saved.color; }) ? saved.color : '';
    return filter;
  }

  function savePracticeFilter(lang, cat, filter) {
    var key = 'vocab_range_v1';
    var all = readFilterMap(key);
    all[rangeKey(lang, cat)] = filter;
    localStorage.setItem(key, JSON.stringify(all));
  }

  function practiceCategoryLabel(filter) {
    var name = practiceCategories.find(function (entry) { return entry[0] === filter.category; })[1];
    var colors = window.WordState && window.WordState.COLORS || [];
    var color = colors.find(function (entry) { return entry.hex === filter.color; });
    return color ? name + ' · ' + color.name : name;
  }

  function practiceCategoryMatches(word, category, color) {
    var ws = window.WordState;
    if (category === 'all') return true;
    if (category === 'unlearned') return !ws || !ws.isMastered(word.ru);
    if (!ws) return false;
    if (category === 'learned') return ws.isMastered(word.ru);
    if (category === 'saved') return ws.isSaved(word.ru);
    var group = ws.colorOf(word.ru);
    return !!group && (!color || group === color);
  }

  function rangedWords(lang, cat) {
    var words = V.data[cat] || [];
    var filter = practiceFilter(lang, cat, words.length);
    return words.slice(filter.from - 1, filter.to).filter(function (word) {
      return practiceCategoryMatches(word, filter.category, filter.color);
    });
  }

  App.actions.vocabRange = function (a) {
    var words = V.data[a.cat] || [];
    var total = words.length;
    var filter = practiceFilter(a.lang, a.cat, total);
    var colors = window.WordState && window.WordState.COLORS || [];
    var presets = '<button type="button" class="chip-btn" data-from="1" data-to="' + total + '">Barchasi</button>';
    for (var i = 0; total > 20 && i < total; i += 20) {
      var end = Math.min(total, i + 20);
      presets += '<button type="button" class="chip-btn" data-from="' + (i + 1) + '" data-to="' + end + '">' +
        (i + 1) + '–' + end + '</button>';
    }

    var html =
      '<div class="vf-tabs" role="group" aria-label="Filtr bo‘limlari">' +
        '<button type="button" class="btn sec" data-filter-pane="range" aria-pressed="true" aria-controls="vf-range">Oraliq</button>' +
        '<button type="button" class="btn sec" data-filter-pane="category" aria-pressed="false" aria-controls="vf-category">Kategoriya</button>' +
      '</div>' +
      '<div id="vf-range">' +
        '<p class="muted vf-hint">Jami ' + total + ' ta so‘z. Oraliq lug‘atdagi tartib raqamlari bo‘yicha tanlanadi.</p>' +
        '<div class="vf-fields">' +
          '<label class="field"><span>Dan</span><input class="input" type="number" inputmode="numeric" id="vr-from" min="1" max="' + Math.max(1, total) + '" value="' + (total ? filter.from : '') + '"></label>' +
          '<label class="field"><span>Gacha</span><input class="input" type="number" inputmode="numeric" id="vr-to" min="1" max="' + Math.max(1, total) + '" value="' + (total ? filter.to : '') + '"></label>' +
        '</div>' +
        '<div class="vf-presets" aria-label="Tayyor oraliqlar">' + (total ? presets : '') + '</div>' +
      '</div>' +
      '<div id="vf-category" hidden>' +
        '<div class="vf-options" role="group" aria-label="So‘z kategoriyasi">' +
          practiceCategories.map(function (entry) {
            return '<button type="button" class="btn sec" data-category="' + entry[0] + '"><span>' +
              entry[1] + '</span><b></b></button>';
          }).join('') +
        '</div>' +
        '<div class="vf-colors" hidden><div class="vf-presets" role="group" aria-label="Guruh rangi">' +
          '<button type="button" class="chip-btn" data-color="">Barcha ranglar</button>' +
          colors.map(function (entry) {
            return '<button type="button" class="chip-btn" data-color="' + entry.hex + '">' +
              '<span class="vf-dot" style="background:' + entry.hex + '"></span>' + App.esc(entry.name) + ' <b></b></button>';
          }).join('') +
        '</div></div>' +
      '</div>' +
      '<p class="vf-count" aria-live="polite"></p>' +
      '<button type="button" class="btn" id="vr-save">Saqlash</button>';
    var sh = App.sheet(html, { title: 'Mashq filtri', cls: 'vocab-filter-sheet' });
    var from = sh.querySelector('#vr-from');
    var to = sh.querySelector('#vr-to');
    var tabs = sh.querySelectorAll('[data-filter-pane]');
    var presetButtons = sh.querySelectorAll('[data-from]');
    var categoryButtons = sh.querySelectorAll('[data-category]');
    var colorButtons = sh.querySelectorAll('[data-color]');

    function setPressed(button, on) {
      button.setAttribute('aria-pressed', String(on));
    }

    function update() {
      var range = normalizeRange(from.value, to.value, total);
      var selected = words.slice(range.from - 1, range.to);
      presetButtons.forEach(function (b) {
        setPressed(b, +b.dataset.from === range.from && +b.dataset.to === range.to);
      });
      categoryButtons.forEach(function (b) {
        var category = b.dataset.category;
        var count = selected.filter(function (word) {
          return practiceCategoryMatches(word, category, '');
        }).length;
        setPressed(b, category === filter.category);
        b.querySelector('b').textContent = count;
      });
      sh.querySelector('.vf-colors').hidden = filter.category !== 'groups';
      if (filter.category === 'groups') {
        colorButtons.forEach(function (b) {
          setPressed(b, b.dataset.color === filter.color);
          var count = b.querySelector('b');
          if (count) count.textContent = selected.filter(function (word) {
            return practiceCategoryMatches(word, 'groups', b.dataset.color);
          }).length;
        });
      }
      var matching = selected.filter(function (word) {
        return practiceCategoryMatches(word, filter.category, filter.color);
      }).length;
      sh.querySelector('.vf-count').textContent = matching ? 'Mashqqa ' + matching + ' ta so‘z tushadi' : 'Filtrga mos so‘z topilmadi';
      return range;
    }

    tabs.forEach(function (tab) {
      tab.onclick = function () {
        tabs.forEach(function (b) {
          setPressed(b, b === tab);
          sh.querySelector('#vf-' + b.dataset.filterPane).hidden = b !== tab;
        });
      };
    });
    from.oninput = to.oninput = update;
    presetButtons.forEach(function (b) {
      b.onclick = function () {
        from.value = b.dataset.from;
        to.value = b.dataset.to;
        update();
      };
    });
    categoryButtons.forEach(function (b) {
      b.onclick = function () {
        filter.category = b.dataset.category;
        if (filter.category !== 'groups') filter.color = '';
        update();
      };
    });
    colorButtons.forEach(function (b) {
      b.onclick = function () {
        filter.color = b.dataset.color;
        update();
      };
    });
    sh.querySelector('#vr-save').onclick = function () {
      var range = update();
      range.category = filter.category;
      range.color = filter.color;
      savePracticeFilter(a.lang, a.cat, range);
      App.closeSheet();
      App.reload();
    };
    update();
  };

  /* ---------- Amaliyot tanlash ---------- */
  var practiceMethods = [
    ['vocab_reels', 'play', 'Reels', 'Qisqa videolar'],
    ['vocab_flash', 'refresh', 'Flashcardlar', 'So‘zni eslab, kartani aylantiring'],
    ['vocab_rapid', 'clock', 'Tezkor aytish', 'Tarjimani vaqt ichida ayting'],
    ['vocab_speaker', 'headphones', 'Tinglash (Speaker)', 'Talaffuzni eshiting'],
    ['vocab_dict', 'book', 'Lug‘at', 'So‘z va tarjima']
  ];

  App.vocabData.practiceMethods = practiceMethods;

  App.vocabData.practiceListHtml = function (params) {
    return '<div class="vocab-mode-list">' + practiceMethods.map(function (method) {
      var attrs = params
        ? 'data-act="go" data-arg=\'' + App.arg({ v: method[0], p: params }) + '\''
        : 'data-practice="' + method[0] + '"';
      return '<button type="button" class="vocab-mode" ' + attrs + '>' +
        '<span class="vocab-mode-icon" data-icon="' + method[1] + '" data-icon-size="16" aria-hidden="true"></span>' +
        '<span class="vocab-mode-copy"><strong>' + App.esc(method[2]) + '</strong><small>' +
        App.esc(method[3]) + '</small></span><span class="vocab-mode-chevron" aria-hidden="true"></span></button>';
    }).join('') + '</div>';
  };

  var BROWSE_PRACTICE_KEY = 'vocab_browse_practice_v1';
  var browsePractice;

  App.vocabData.startBrowsePractice = function (words, title, origin, flip) {
    browsePractice = { id: App._uuid(), words: words, title: title, origin: origin, flip: flip };
    try { sessionStorage.setItem(BROWSE_PRACTICE_KEY, JSON.stringify(browsePractice)); } catch (_) {}
    return browsePractice.id;
  };

  function browseSource(params, lang) {
    if (!params.browse) return null;
    var source = browsePractice;
    if (!source || source.id !== params.browse) {
      try { source = JSON.parse(sessionStorage.getItem(BROWSE_PRACTICE_KEY)); } catch (_) {}
    }
    if (source && source.id === params.browse && source.origin?.lang === lang && Array.isArray(source.words)) return source;
    App.toast('Mashq ro‘yxatini lug‘atdan qayta tanlang.');
    App.go('vocab_browse', { lang: lang });
    return null;
  }

  function practiceBack(source, lang, cat) {
    return source ? { v: 'vocab_browse', p: source.origin } : { v: 'vocab_practice', p: { lang: lang, cat: cat } };
  }

  function leavePractice(source, lang, cat) {
    var back = practiceBack(source, lang, cat);
    App.go(back.v, back.p);
  }

  App.view('vocab_practice', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var inFolder = catParent(cat);
      var backParams = inFolder ? { lang: lang, folder: inFolder } : { lang: lang };

      if (!cat) {
        App.go('vocab', { lang: lang });
        return;
      }

      var isRO = (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) ||
                 App.vocabText.isTemp(lang, cat);
      var rightTopHtml =
        browseBtnHtml(lang, cat) +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: 'vocab_list', p: { lang: lang, cat: cat } }) + '\' aria-label="So\'zlar ro\'yxati" title="So\'zlar ro\'yxati"><span data-icon="list" data-icon-size="18"></span></button>' +
        (isRO ? '' : '<button class="icon-btn ghost" data-act="vocabCatManage" data-arg=\'' + App.arg({ lang: lang, cat: cat }) + '\' aria-label="Boshqarish" title="Kategoriyani boshqarish"><span data-icon="settings" data-icon-size="18"></span></button>');

      if (!hasCategory(lang, cat)) {
        page.innerHTML = topbar(lastSeg(cat), 'vocab', backParams, rightTopHtml) +
          '<div class="load-wrap"><div class="spinner"></div></div>';
        App.icons(page);
        var loading = page.querySelector('.load-wrap');
        loadCategory(lang, cat, loading).then(function (dict) {
          if (!loading.isConnected) return;
          if (!dict.unavailable) App.reload();
          else {
            loading.innerHTML = '<button type="button" class="btn sec">Lug‘atni qayta yuklash</button>';
            loading.querySelector('button').onclick = App.reload;
          }
        });
        return;
      }

      var total = (V.data[cat] || []).length;
      var filter = practiceFilter(lang, cat, total);
      var rangeLabel = total ? filter.from + '–' + filter.to : '—';

      var practiceLeft = rangedWords(lang, cat).length;
      var prog = srsProgress(lang, cat);
      var due = srsDue(lang, cat).length;

      var srsActionHtml = '';
      if (due > 0) {
        srsActionHtml = '<button class="srs-due-btn" data-act="go" data-arg=\'' + App.arg({ v: 'vocab_flash', p: { lang: lang, cat: cat, src: 'due' } }) + '\'><span data-icon="clock" data-icon-size="13"></span>Bugun takrorlash <b>(' + due + ')</b></button>';
      } else if (practiceLeft > 0) {
        srsActionHtml = '<span class="srs-done-tag"><span data-icon="check" data-icon-size="13"></span>Takrorlash tugagan</span>';
      }

      page.innerHTML = topbar(lastSeg(cat), 'vocab', backParams, rightTopHtml) +
        '<div class="srs-bar">' +
        '<div class="srs-top">' +
        '<div class="srs-left"><span>O\'zlashtirildi</span> <b>' + prog.learned + '/' + prog.total + '</b></div>' +
        srsActionHtml +
        '</div>' +
        '<div class="bar"><i style="width:' + (prog.total ? Math.round(prog.learned * 100 / prog.total) : 0) + '%"></i></div></div>' +
        '<button class="list-row" data-act="vocabRange" data-arg=\'' + App.arg({ lang: lang, cat: cat }) + '\' style="margin-bottom:14px">' +
        '<span class="li-ic" data-icon="list" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Mashq filtri</div>' +
        '<div class="li-sub">' + rangeLabel + ' · ' + practiceCategoryLabel(filter) +
        ' · ' + (practiceLeft ? practiceLeft + ' ta so‘z' : 'Mos so‘z yo‘q') + '</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +
        '<h2 class="vocab-mode-heading">Mashq qilish</h2>' +
        App.vocabData.practiceListHtml({ lang: lang, cat: cat });
      App.icons(page);
    }
  });

  /* ---------- Yodlash (svayp ro'yxati) — chapga: bilmadim, o'ngga: bildim ---------- */
  var MEMO = { good: 0, bad: 0, startedAt: 0, lang: '', cat: '', logged: false };
  var QZ = null;   // vocab_quiz joriy sessiyasi — "Tugatish" tugmasi shundan o'qiydi

  App.view('vocab_memo', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var start = function () {
        var words = rangedWords(lang, cat);
        if (!words.length) { App.toast('Filtrga mos so‘z yo‘q'); App.go('vocab_practice', { lang: lang, cat: cat }); return; }
        MEMO = { good: 0, bad: 0, startedAt: Date.now(), lang: lang, cat: cat, logged: false };
        page.innerHTML = topbar(cat, 'vocab_practice', { lang: lang, cat: cat }, finishBtnHtml('vocabMemoFinish')) +
          '<p class="muted" style="font-size:12.5px;margin:-6px 0 12px" id="mt-count">' + words.length + ' ta qoldi</p>' +
          '<p class="muted" style="font-size:11.5px;margin:0 0 12px">Chapga suring — bilmadim, o\'ngga — bildim. Bosilsa ovozda o\'qiydi.</p>' +
          '<div id="mt-list"></div>' +
          '<div id="mt-done" class="hidden">' + App.empty({ icon: 'trophy', title: 'Tugadi!', text: 'Bu oraliqdagi barcha so\'zlar ko\'rib chiqildi.' }) +
          '<button class="btn" data-act="go" data-arg=\'' + App.arg({ v: 'vocab_practice', p: { lang: lang, cat: cat } }) + '\'>Ortga</button></div>';
        App.icons(page);
        var box = App.el('mt-list');
        box.innerHTML = words.map(function (w, i) {
          return '<div class="mt-item" data-i="' + i + '">' +
            '<div class="mt-bg"><span class="mt-no">✕ Bilmadim</span><span class="mt-yes">Bildim ✓</span></div>' +
            '<div class="mt-content"><span class="mt-w">' + App.esc(w.ru) + '</span><span class="mt-t">' + App.esc(w.uz) + '</span></div></div>';
        }).join('');
        box.querySelectorAll('.mt-item').forEach(function (el) {
          attachMemoSwipe(el, words[+el.getAttribute('data-i')], lang, cat);
        });
      };
      withCategory(page, lang, cat, start);
    }
  });

  function memoLeft() {
    var box = App.el('mt-list'); if (!box) return;
    var left = box.querySelectorAll('.mt-item').length;
    var cnt = App.el('mt-count');
    if (cnt) cnt.textContent = left + ' ta qoldi';
    if (left === 0) {
      box.classList.add('hidden'); if (cnt) cnt.classList.add('hidden');
      App.el('mt-done').classList.remove('hidden');
      if (!MEMO.logged) {
        logVocabProgress(MEMO.lang, MEMO.cat, MEMO.good + MEMO.bad, 'memo', MEMO.startedAt, { good: MEMO.good, bad: MEMO.bad });
        MEMO.logged = true;
      }
    }
  }

  App.actions.vocabMemoFinish = function () {
    if (!MEMO.logged) {
      logVocabProgress(MEMO.lang, MEMO.cat, MEMO.good + MEMO.bad, 'memo', MEMO.startedAt, { good: MEMO.good, bad: MEMO.bad });
      MEMO.logged = true;
    }
    App.go('vocab_practice', { lang: MEMO.lang, cat: MEMO.cat });
  };

  function attachMemoSwipe(el, word, lang, cat) {
    var startX = 0, dx = 0, dragging = false, moved = false;
    var bg = el.querySelector('.mt-bg');
    function begin(x) { startX = x; dragging = true; moved = false; el.style.transition = 'none'; }
    function move(x) {
      if (!dragging) return;
      dx = x - startX;
      if (Math.abs(dx) > 6) moved = true;
      el.style.transform = 'translateX(' + dx + 'px)';
      bg.classList.toggle('right', dx > 0);
      bg.classList.toggle('left', dx < 0);
      bg.style.opacity = Math.min(Math.abs(dx) / 100, 1);
    }
    function end() {
      if (!dragging) return;
      dragging = false;
      el.style.transition = 'transform .28s ease, opacity .28s ease';
      if (Math.abs(dx) > 80) finishMemo(el, dx > 0, word, lang, cat);
      else { el.style.transform = 'translateX(0)'; bg.style.opacity = 0; }
      dx = 0;
    }
    el.addEventListener('touchstart', function (e) { begin(e.touches[0].clientX); }, { passive: true });
    el.addEventListener('touchmove', function (e) { move(e.touches[0].clientX); }, { passive: true });
    el.addEventListener('touchend', end);
    el.addEventListener('mousedown', function (e) { begin(e.clientX); });
    window.addEventListener('mousemove', function (e) { if (dragging) move(e.clientX); });
    window.addEventListener('mouseup', end);
    el.addEventListener('click', function () { if (!moved) speakWord(word.ru, lang); });
  }

  function finishMemo(el, known, word, lang, cat) {
    el.style.transform = 'translateX(' + (known ? '120%' : '-120%') + ')';
    el.style.opacity = '0';
    srsUpdate(lang, cat, word.ru, known);
    if (known) { MEMO.good++; App.call('remove_mistake', { lang: lang, category: cat, ru: word.ru }).catch(function () {}); }
    else { MEMO.bad++; App.call('add_mistake', { lang: lang, category: cat, ru: word.ru, uz: word.uz }).catch(function () {}); }
    setTimeout(function () { el.remove(); memoLeft(); }, 300);
  }

  function speakWord(txt, lang, done, rate) {
    if (!txt) { if (done) done(); return; }
    var ttsLang = (LABEL[lang] && LABEL[lang].tts1) || (lang === 'russian' ? 'ru-RU' : 'en-US');
    if (window.TTS) return window.TTS.speak(txt, { lang: ttsLang, rate: rate || 0.95 }, done);
    if (done) done(new Error('Talaffuz mavjud emas'));
  }

  function stopVocabSpeech() {
    if (window.TTS) window.TTS.cancel();
    else if (window.speechSynthesis) window.speechSynthesis.cancel();
  }

  /* ---------- Tinglash (Speaker): bosilsa o'qiydi, Auto Play ketma-ket ---------- */
  var RAPID_CFG_KEY = 'vocab_rapid_cfg_v1';
  var rapidState = null;
  var RAPID_ANSWER_DEFAULT = 1.2;

  function rapidSeconds(value, fallback) {
    var sec = Number(value);
    return Number.isFinite(sec) && sec >= 0.5 && sec <= 30 ? sec : fallback;
  }
  function rapidReadCfg() {
    try {
      var r = JSON.parse(localStorage.getItem(RAPID_CFG_KEY) || '{}') || {};
      return {
        sec: rapidSeconds(r.sec, 3),
        answerSec: rapidSeconds(r.answerSec, RAPID_ANSWER_DEFAULT),
        dir: r.dir === 'for' ? 'for' : 'uz',
        voice: r.voice !== false
      };
    } catch (_) {
      return { sec: 3, answerSec: RAPID_ANSWER_DEFAULT, dir: 'uz', voice: true };
    }
  }
  function rapidWriteCfg(cfg) {
    try { localStorage.setItem(RAPID_CFG_KEY, JSON.stringify({ sec: cfg.sec, answerSec: cfg.answerSec, dir: cfg.dir, voice: !!cfg.voice })); } catch (_) {}
  }
  function rapidTimerSelect(id, label, options, selected) {
    var values = options.includes(selected) ? options : options.concat(selected).sort(function (a, b) { return a - b; });
    return '<select class="vr-sec-sel" id="' + id + '" aria-label="' + label + '" title="' + label + '">' +
      values.map(function (value) {
        return '<option value="' + value + '"' + (value === selected ? ' selected' : '') + '>' +
          String(value).replace('.', ',') + ' s</option>';
      }).join('') + '</select>';
  }

  function rapidVoiceIcon(on) {
    if (on) {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    }
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
  }
  function rapidShuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function rapidCleanup() {
    if (!rapidState) return;
    if (rapidState.raf) cancelAnimationFrame(rapidState.raf);
    if (rapidState.onKey) window.removeEventListener('keydown', rapidState.onKey);
    stopVocabSpeech();
    rapidState = null;
  }

  function rapidClockSvg() {
    var ticks = '';
    for (var i = 0; i < 12; i++) {
      var a = i * 30;
      ticks += '<line x1="100" y1="36" x2="100" y2="48" stroke="#ffffff" stroke-width="4.2" stroke-linecap="round" opacity="0.88" transform="rotate(' + a + ' 100 112)"/>';
    }
    return '<svg class="vr-clock-svg" viewBox="0 0 200 212" aria-hidden="true">' +
      /* Sekundomer tepa va yon tugmalari */
      '<rect x="92" y="14" width="16" height="14" rx="3" fill="#ffffff" opacity="0.9"/>' +
      '<rect x="78" y="4" width="44" height="14" rx="7" fill="#ffffff"/>' +
      '<g transform="rotate(-38 100 112)"><rect x="93" y="16" width="14" height="14" rx="3" fill="#ffffff" opacity="0.85"/><rect x="86" y="10" width="28" height="9" rx="4.5" fill="#ffffff"/></g>' +
      '<g transform="rotate(38 100 112)"><rect x="93" y="16" width="14" height="14" rx="3" fill="#ffffff" opacity="0.85"/><rect x="86" y="10" width="28" height="9" rx="4.5" fill="#ffffff"/></g>' +
      /* Asosiy halqa */
      '<circle cx="100" cy="112" r="84" fill="#141418" stroke="#ffffff" stroke-width="11"/>' +
      /* Faol bosqichning vaqt sektori */
      '<path id="vr-wedge" d="" fill="#ef4444" opacity="0.92"/>' +
      ticks +
      /* Markaziy raqam */
      '<text id="vr-sec-num" x="100" y="122" fill="#ffffff" font-size="44" font-weight="800" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif">3</text>' +
      '<text x="100" y="142" fill="#ffffff" opacity="0.72" font-size="14" font-weight="700" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif">sek</text>' +
      '</svg>';
  }

  function rapidWedgePath(frac) {
    if (frac <= 0.001) return '';
    if (frac >= 0.999) {
      return 'M 100 112 m -72 0 a 72 72 0 1 0 144 0 a 72 72 0 1 0 -144 0';
    }
    var angle = frac * 2 * Math.PI - Math.PI / 2;
    var x = 100 + 72 * Math.cos(angle);
    var y = 112 + 72 * Math.sin(angle);
    var large = frac > 0.5 ? 1 : 0;
    return 'M 100 112 L 100 40 A 72 72 0 ' + large + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' Z';
  }

  App.view('vocab_rapid', {
    nav: 'languages',
    leave: function () { rapidCleanup(); },
    render: function (page, params) {
      rapidCleanup();
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var source = browseSource(params, lang);
      if (params.browse && !source) return;
      var back = practiceBack(source, lang, cat);
      var isEn = lang === 'english';
      var start = function () {
        var baseWords = source ? source.words : rangedWords(lang, cat);
        if (!baseWords.length) {
          App.toast('Filtrga mos so‘z yo‘q');
          leavePractice(source, lang, cat);
          return;
        }
        var cfg = rapidReadCfg();
        if (source) cfg.dir = source.flip ? 'uz' : 'for';
        var secOpts = [1, 1.5, 2, 2.5, 3, 4, 5, 7, 10, 15, 20, 30];
        var dirLabel = function () {
          return cfg.dir === 'uz' ? (isEn ? 'UZ → EN' : 'UZ → RU') : (isEn ? 'EN → UZ' : 'RU → UZ');
        };
        var rightHtml =
          '<div class="vr-top-tools">' +
            '<button type="button" class="vr-pill-btn' + (cfg.voice ? '' : ' vr-muted') + '" id="vr-voice" title="' + (cfg.voice ? 'Ovozni o‘chirish' : 'Ovozni yoqish') + '" aria-pressed="' + (cfg.voice ? 'true' : 'false') + '">' + rapidVoiceIcon(cfg.voice) + '</button>' +
            '<button type="button" class="vr-pill-btn" id="vr-dir" title="Til yo‘nalishini almashtirish">' + dirLabel() + '</button>' +
            '<div class="vr-timers">' +
            rapidTimerSelect('vr-sec', 'O‘ylash', secOpts, cfg.sec) +
            rapidTimerSelect('vr-answer-sec', 'Javob', [0.5, 1, 1.2].concat(secOpts.slice(1)), cfg.answerSec) +
            '</div>' +
          '</div>';
        var title = source ? source.title : (String(cat || '').split('/').pop() || 'Tezkor aytish');
        page.innerHTML = topbar(title, back.v, back.p, rightHtml) +
          '<div class="vr-stage">' +
            '<div class="vr-meta"><span id="vr-count">1 / ' + baseWords.length + '</span><span id="vr-round"></span></div>' +
            '<div class="vr-clock-wrap">' + rapidClockSvg() + '</div>' +
            '<button type="button" class="vr-word-btn" id="vr-word" title="Javobni ko‘rish uchun bosing"></button>' +
            '<div class="vr-ans" id="vr-ans"></div>' +
            '<div class="vr-controls">' +
              '<button type="button" class="btn sec vr-ctl-btn" id="vr-prev" title="Oldingi"><span data-icon="skipBack" data-icon-size="16"></span></button>' +
              '<button type="button" class="btn vr-play-btn" id="vr-play"><span data-icon="play" data-icon-size="16"></span><span id="vr-play-txt">Boshlash</span></button>' +
              '<button type="button" class="btn sec vr-ctl-btn" id="vr-next" title="Keyingi"><span data-icon="skipFwd" data-icon-size="16"></span></button>' +
              '<button type="button" class="btn sec vr-ctl-btn" id="vr-shuf" title="Qayta aralashtirish"><span data-icon="shuffle" data-icon-size="16"></span></button>' +
            '</div>' +
          '</div>';
        App.icons(page);

        var st = {
          list: rapidShuffle(baseWords),
          idx: 0,
          round: 1,
          running: false,
          phase: 'think', // 'think' | 'reveal'
          elapsed: 0,
          lastTs: 0,
          raf: 0,
          voiceStarted: 0,
          warned: false,
          onKey: null
        };
        rapidState = st;

        var wordEl = page.querySelector('#vr-word');
        var ansEl = page.querySelector('#vr-ans');
        var countEl = page.querySelector('#vr-count');
        var roundEl = page.querySelector('#vr-round');
        var wedgeEl = page.querySelector('#vr-wedge');
        var secNumEl = page.querySelector('#vr-sec-num');
        var playBtn = page.querySelector('#vr-play');
        var playTxt = page.querySelector('#vr-play-txt');
        var voiceBtn = page.querySelector('#vr-voice');
        var dirBtn = page.querySelector('#vr-dir');
        var secSel = page.querySelector('#vr-sec');
        var answerSecSel = page.querySelector('#vr-answer-sec');

        function currentWord() { return st.list[st.idx] || st.list[0]; }
        function answerText(word) { return cfg.dir === 'uz' ? (word.ru || '') : (word.uz || ''); }
        function prepareAnswer() {
          if (cfg.voice && cfg.dir === 'for' && window.TTS && TTS.prepare) {
            TTS.prepare(answerText(currentWord()), LABEL[lang].tts2);
          }
        }
        function speakCurrent() {
          if (!cfg.voice || !window.TTS) return;
          var word = currentWord();
          var answering = st.phase === 'reveal';
          var text = answering ? answerText(word) : word.ru;
          if (!text) return;
          var locale = answering && cfg.dir === 'for' ? LABEL[lang].tts2 : LABEL[lang].tts1;
          st.voiceStarted = Date.now();
          TTS.speak(text, { lang: locale, rate: 0.95 }, function (error) {
            if (rapidState !== st) return;
            st.voiceStarted = 0;
            if (error && !st.warned) {
              st.warned = true;
              App.toast('Talaffuz yuklanmadi. Ulanishni tekshiring.');
            }
          });
        }
        function stopCurrent() {
          stopVocabSpeech();
          st.voiceStarted = 0;
        }
        function waitingForVoice() {
          return st.voiceStarted && Date.now() - st.voiceStarted < 5000;
        }
        function phaseDuration() {
          return (st.phase === 'reveal' ? cfg.answerSec : cfg.sec) * 1000;
        }
        function paintClock() {
          var dur = phaseDuration();
          var remMs = Math.max(0, dur - st.elapsed);
          var frac = Math.max(0, Math.min(1, remMs / dur));
          if (wedgeEl) wedgeEl.setAttribute('d', rapidWedgePath(frac));
          if (secNumEl) secNumEl.textContent = String(Math.ceil(remMs / 1000));
        }
        function paintWord() {
          var w = currentWord();
          var prompt = cfg.dir === 'uz' ? (w.uz || w.ru) : (w.ru || w.uz);
          var answer = answerText(w);
          wordEl.textContent = prompt;
          var showingAnswer = st.phase === 'reveal';
          ansEl.textContent = showingAnswer ? answer : '';
          if (!showingAnswer) prepareAnswer();
          if (wedgeEl) wedgeEl.setAttribute('fill', showingAnswer ? '#22c55e' : '#ef4444');
          countEl.textContent = (st.idx + 1) + ' / ' + st.list.length;
          roundEl.textContent = st.round > 1 ? (st.round + '-tur') : '';
          paintClock();
        }
        function advance() {
          stopCurrent();
          st.idx += 1;
          if (st.idx >= st.list.length) {
            st.list = rapidShuffle(baseWords);
            st.idx = 0;
            st.round += 1;
          }
          st.phase = 'think';
          st.elapsed = 0;
          paintWord();
          if (cfg.dir === 'for') speakCurrent();
        }
        function prev() {
          stopCurrent();
          if (st.idx > 0) st.idx -= 1;
          else st.idx = st.list.length - 1;
          st.phase = 'think';
          st.elapsed = 0;
          paintWord();
          if (cfg.dir === 'for') speakCurrent();
        }
        function syncPlayBtn() {
          playTxt.textContent = st.running ? 'Pauza' : (st.elapsed > 0 ? 'Davom' : 'Boshlash');
          var ic = playBtn.querySelector('[data-icon]');
          if (ic) {
            ic.setAttribute('data-icon', st.running ? 'pause' : 'play');
            App.icons(playBtn);
          }
        }
        function tick(ts) {
          if (!st.running || rapidState !== st) return;
          if (!st.lastTs) st.lastTs = ts;
          var dt = Math.min(250, ts - st.lastTs);
          st.lastTs = ts;
          st.elapsed += dt;
          if (st.elapsed >= phaseDuration()) {
            if (waitingForVoice()) {
              paintClock();
            } else if (st.phase === 'reveal') {
              advance();
            } else {
              reveal();
            }
          } else {
            paintClock();
          }
          st.raf = requestAnimationFrame(tick);
        }
        function setRunning(on) {
          st.running = on;
          if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
          if (on) {
            st.lastTs = 0;
            if (st.phase === 'think') {
              prepareAnswer();
              if (st.elapsed === 0 && cfg.dir === 'for') speakCurrent();
            }
            st.raf = requestAnimationFrame(tick);
          } else {
            stopCurrent();
          }
          syncPlayBtn();
        }

        function reveal() {
          st.phase = 'reveal';
          st.elapsed = 0;
          st.lastTs = 0;
          paintWord();
          speakCurrent();
        }

        wordEl.onclick = function () {
          if (st.phase === 'think') {
            reveal();
          } else {
            stopCurrent();
            st.phase = 'think';
            st.elapsed = 0;
            st.lastTs = 0;
            paintWord();
          }
        };
        if (voiceBtn) {
          voiceBtn.onclick = function () {
            cfg.voice = !cfg.voice;
            rapidWriteCfg(cfg);
            voiceBtn.innerHTML = rapidVoiceIcon(cfg.voice);
            voiceBtn.classList.toggle('vr-muted', !cfg.voice);
            voiceBtn.setAttribute('aria-pressed', cfg.voice ? 'true' : 'false');
            voiceBtn.title = cfg.voice ? 'Ovozni o‘chirish' : 'Ovozni yoqish';
            if (!cfg.voice) stopCurrent();
            else {
              if (st.phase === 'think') prepareAnswer();
              if (st.running && (cfg.dir === 'for' || st.phase === 'reveal')) speakCurrent();
            }
            App.toast(cfg.voice ? 'Ovoz yoqildi' : 'Ovoz o‘chirildi');
          };
        }
        playBtn.onclick = function () { setRunning(!st.running); };
        page.querySelector('#vr-prev').onclick = function () { prev(); };
        page.querySelector('#vr-next').onclick = function () { advance(); };
        page.querySelector('#vr-shuf').onclick = function () {
          stopCurrent();
          st.list = rapidShuffle(baseWords);
          st.idx = 0;
          st.phase = 'think';
          st.elapsed = 0;
          paintWord();
          App.toast('Aralashtirildi');
        };
        dirBtn.onclick = function () {
          stopCurrent();
          cfg.dir = cfg.dir === 'uz' ? 'for' : 'uz';
          rapidWriteCfg(cfg);
          dirBtn.textContent = dirLabel();
          st.phase = 'think';
          st.elapsed = 0;
          paintWord();
          if (st.running && cfg.dir === 'for') speakCurrent();
        };
        secSel.onchange = function () {
          cfg.sec = rapidSeconds(secSel.value, 3);
          rapidWriteCfg(cfg);
          if (st.phase === 'think') {
            st.elapsed = 0;
            st.lastTs = 0;
            paintClock();
          }
        };
        answerSecSel.onchange = function () {
          cfg.answerSec = rapidSeconds(answerSecSel.value, RAPID_ANSWER_DEFAULT);
          rapidWriteCfg(cfg);
          if (st.phase === 'reveal') {
            st.elapsed = 0;
            st.lastTs = 0;
            paintClock();
          }
        };

        st.onKey = function (e) {
          if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
          if (e.code === 'Space') {
            e.preventDefault();
            setRunning(!st.running);
          } else if (e.key === 'ArrowLeft' || e.key === '<' || e.key === ',') {
            e.preventDefault();
            prev();
          } else if (e.key === 'ArrowRight' || e.key === '>' || e.key === '.' || e.key === 'Enter') {
            e.preventDefault();
            advance();
          }
        };
        window.addEventListener('keydown', st.onKey);

        paintWord();
        setRunning(true);
      };
      if (source) start(); else withCategory(page, lang, cat, start);
    }
  });

  var SPK = { playing: false, idx: -1, timer: null, list: [], lang: 'russian', cat: '', startedAt: 0, logged: false };
  App.view('vocab_speaker', {
    nav: 'languages',
    /* Auto Play zanjiri (utterance -> setTimeout -> keyingi so'z) bo'limdan
       chiqilganda ham davom etib ketmasligi uchun aniq to'xtatiladi. */
    leave: function () { try { spkStop(); } catch (e) {} },
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var source = browseSource(params, lang);
      if (params.browse && !source) return;
      var back = practiceBack(source, lang, cat);
      var start = function () {
        var words = source ? source.words : rangedWords(lang, cat);
        if (!words.length) { App.toast('Filtrga mos so‘z yo‘q'); leavePractice(source, lang, cat); return; }
        SPK = { playing: false, idx: -1, timer: null, list: words, lang: lang, cat: source ? source.title : cat, browseSource: source, startedAt: Date.now(), logged: false };
        page.innerHTML = topbar(source ? source.title : cat, back.v, back.p, finishBtnHtml('vocabSpeakerFinish')) +
          '<div class="flex" style="gap:10px;margin-bottom:12px">' +
          '<button class="btn" id="spk-toggle" style="flex:1"><span data-icon="play" data-icon-size="16"></span><span id="spk-txt">Auto Play</span></button>' +
          '<label class="field" style="margin:0;width:110px"><span>Oraliq (s)</span><input class="input" type="number" id="spk-int" min="1" max="10" value="2"></label>' +
          '</div>' +
          '<p class="muted" style="font-size:11.5px;margin:0 0 10px">' + words.length + ' ta so\'z · so\'zga bosing — o\'qiydi</p>' +
          '<div id="spk-list"></div>';
        App.icons(page);
        var box = App.el('spk-list');
        box.innerHTML = words.map(function (w, i) {
          return '<button class="list-row spk-item" data-i="' + i + '">' +
            '<div class="li-main"><div class="li-title">' + App.esc(w.ru) + '</div><div class="li-sub">' + App.esc(w.uz) + '</div></div>' +
            '<span class="li-chev" data-icon="volume" data-icon-size="16"></span></button>';
        }).join('');
        App.icons(box);
        box.querySelectorAll('.spk-item').forEach(function (b) {
          b.onclick = function () { spkStop(); spkHighlight(+b.getAttribute('data-i')); speakWord(words[+b.getAttribute('data-i')].ru, lang); };
        });
        App.el('spk-toggle').onclick = function () { SPK.playing ? spkStop() : spkStart(); };
      };
      if (source) start(); else withCategory(page, lang, cat, start);
    }
  });

  function spkHighlight(i) {
    document.querySelectorAll('.spk-item.active').forEach(function (e) { e.classList.remove('active'); });
    var el = document.querySelector('.spk-item[data-i="' + i + '"]');
    if (el) { el.classList.add('active'); el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }
  function spkStart() {
    SPK.playing = true;
    var t = App.el('spk-txt'); if (t) t.textContent = 'To\'xtatish';
    var b = App.el('spk-toggle'); if (b) b.classList.add('danger');
    if (SPK.idx < 0 || SPK.idx >= SPK.list.length - 1) SPK.idx = -1;
    spkNext();
  }
  function spkStop() {
    SPK.playing = false;
    stopVocabSpeech();
    if (SPK.timer) clearTimeout(SPK.timer);
    var t = App.el('spk-txt'); if (t) t.textContent = 'Auto Play';
    var b = App.el('spk-toggle'); if (b) b.classList.remove('danger');
  }
  App.actions.vocabSpeakerFinish = function () {
    spkStop();
    if (!SPK.logged) {
      var count = SPK.idx >= 0 ? SPK.idx + 1 : 0;
      logVocabProgress(SPK.lang, SPK.cat, count, 'speaker', SPK.startedAt, {});
      SPK.logged = true;
    }
    leavePractice(SPK.browseSource, SPK.lang, SPK.cat);
  };
  function spkNext() {
    if (!SPK.playing) return;
    SPK.idx++;
    if (SPK.idx >= SPK.list.length) {
      spkStop();
      if (!SPK.logged) {
        logVocabProgress(SPK.lang, SPK.cat, SPK.list.length, 'speaker', SPK.startedAt, {});
        SPK.logged = true;
      }
      return;
    }
    if (!App.el('spk-list')) { SPK.playing = false; return; } // sahifa almashgan
    spkHighlight(SPK.idx);
    speakWord(SPK.list[SPK.idx].ru, SPK.lang, function (error) {
      if (!SPK.playing) return;
      if (error) {
        spkStop();
        App.toast('Talaffuz yuklanmadi. Ulanishni tekshiring.');
        return;
      }
      var inp = App.el('spk-int');
      var delay = (parseInt(inp && inp.value, 10) || 2) * 1000;
      SPK.timer = setTimeout(spkNext, delay);
    }, 0.9);
  }

  /* ---------- Ovozli lug'at: tarjimasi ko'rsatiladi, so'zni ovoz bilan aytasiz ---------- */
  var SR = { list: [], idx: 0, good: 0, bad: 0, rec: null, lang: 'russian', cat: '', busy: false, startedAt: 0, logged: false };
  App.view('vocab_speech', {
    nav: 'languages',
    /* `App._stopSpeech()` faqat OVOZ CHIQARISHNI (speechSynthesis) to'xtatadi —
       mikrofonli TANISH (SpeechRecognition) undan mustaqil ishlaydi. Ilgak
       bo'lmagani uchun mashqni tark etganda mikrofon ochiq qolib ketardi va
       keyingi bo'limlarda ham eshitib turardi. Endi aniq to'xtatiladi. */
    leave: function () {
      try { if (SR.rec) SR.rec.abort ? SR.rec.abort() : SR.rec.stop(); } catch (e) {}
      SR.busy = false;
    },
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var start = function () {
        var words = rangedWords(lang, cat);
        if (!words.length) { App.toast('Filtrga mos so‘z yo‘q'); App.go('vocab_practice', { lang: lang, cat: cat }); return; }
        var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
        SR = { list: words, idx: 0, good: 0, bad: 0, rec: null, lang: lang, cat: cat, busy: false, startedAt: Date.now(), logged: false };
        page.innerHTML = topbar(cat, 'vocab_practice', { lang: lang, cat: cat }, finishBtnHtml('vocabSpeechFinish')) +
          (Rec ? '' : '<p class="muted" style="font-size:13px;margin:0 0 12px">⚠️ Brauzeringiz mikrofonli tanishni qo\'llamaydi — javobni yozib ham tekshirsangiz bo\'ladi.</p>') +
          '<div class="stat-strip" style="margin:0 0 14px">' +
          '<div class="s"><div class="n" id="sr-idx">1/' + words.length + '</div><div class="l">Progress</div></div>' +
          '<div class="s"><div class="n" style="color:var(--success)" id="sr-good">0</div><div class="l">To\'g\'ri</div></div>' +
          '<div class="s"><div class="n" style="color:var(--danger)" id="sr-bad">0</div><div class="l">Xato</div></div>' +
          '</div>' +
          '<div class="card" style="text-align:center;padding:22px 16px">' +
          '<div class="muted" style="font-size:11.5px;letter-spacing:1px;text-transform:uppercase">O\'zbek tili</div>' +
          '<div id="sr-uz" style="font-size:22px;font-weight:800;margin:8px 0 4px"></div>' +
          '<div id="sr-hint" class="muted" style="font-size:12.5px;min-height:18px"></div>' +
          '</div>' +
          '<div style="text-align:center;margin:18px 0">' +
          '<button class="ls-speaker" id="sr-mic" aria-label="Gapirish"><span data-icon="mic" data-icon-size="32"></span></button></div>' +
          '<input class="input" id="sr-typed" placeholder="Yoki javobni yozing..." autocomplete="off" style="text-align:center">' +
          '<div class="btn-row"><button class="btn sec" id="sr-show">Javobni ko\'rish</button>' +
          '<button class="btn" id="sr-next">Keyingisi</button></div>';
        App.icons(page);
        if (Rec) {
          var rec = new Rec();
          rec.lang = LABEL[lang].tts1; rec.continuous = false; rec.interimResults = false;
          rec.onresult = function (e) {
            var said = (e.results[0][0].transcript || '').trim();
            App.el('sr-mic').classList.remove('listening');
            srCheck(said);
          };
          rec.onerror = function () { App.el('sr-mic').classList.remove('listening'); SR.busy = false; };
          rec.onend = function () { App.el('sr-mic').classList.remove('listening'); SR.busy = false; };
          SR.rec = rec;
        }
        App.el('sr-mic').onclick = function () {
          if (!SR.rec) return App.toast('Mikrofonli tanish mavjud emas');
          if (SR.busy) { try { SR.rec.stop(); } catch (e) {} return; }
          SR.busy = true; this.classList.add('listening');
          try { SR.rec.start(); } catch (e) { SR.busy = false; this.classList.remove('listening'); }
        };
        App.el('sr-typed').onkeydown = function (e) { if (e.key === 'Enter') { srCheck(this.value); this.value = ''; } };
        App.el('sr-show').onclick = function () {
          App.el('sr-hint').innerHTML = '<b style="color:var(--text)">' + App.esc(SR.list[SR.idx].ru) + '</b>';
          speakWord(SR.list[SR.idx].ru, SR.lang);
        };
        App.el('sr-next').onclick = function () { srAdvance(); };
        srRender();
      };
      withCategory(page, lang, cat, start);
    }
  });

  function srNorm(s) { return String(s || '').toLowerCase().replace(/[^\wа-яё]/gi, ''); }
  
  function levenshtein(a, b) {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;
    var matrix = [];
    for (var i = 0; i <= b.length; i++) matrix[i] = [i];
    for (var j = 0; j <= a.length; j++) matrix[0][j] = j;
    for (var i = 1; i <= b.length; i++) {
      for (var j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1));
        }
      }
    }
    return matrix[b.length][a.length];
  }
  function srSimilarity(said, target) {
    var a = srNorm(said), b = srNorm(target);
    if (!a && !b) return 100;
    if (!a || !b) return 0;
    var dist = levenshtein(a, b);
    var maxLen = Math.max(a.length, b.length);
    return Math.max(0, Math.round((1 - dist / maxLen) * 100));
  }

  function srRender() {
    if (!App.el('sr-uz')) return;
    App.el('sr-uz').textContent = SR.list[SR.idx].uz;
    App.el('sr-hint').textContent = '';
    App.el('sr-idx').textContent = (SR.idx + 1) + '/' + SR.list.length;
    App.el('sr-good').textContent = SR.good;
    App.el('sr-bad').textContent = SR.bad;
    var t = App.el('sr-typed'); if (t) t.value = '';
  }

  function srCheck(said) {
    if (!App.el('sr-hint')) return;
    var target = SR.list[SR.idx].ru;
    var sim = srSimilarity(said, target);
    var ok = sim >= 75; // 75% o'xshasa qabul qilinadi
    var color = sim >= 75 ? 'var(--success)' : (sim >= 40 ? 'var(--warning, #eab308)' : 'var(--danger)');
    
    if (ok) {
      SR.good++;
      App.el('sr-hint').innerHTML = '<span style="color:' + color + ';font-weight:700">✓ Qabul qilindi (' + sim + '%): ' + App.esc(target) + '</span>';
      setTimeout(srAdvance, 900);
    } else {
      SR.bad++;
      App.el('sr-hint').innerHTML = '<span style="color:' + color + ';font-weight:700">✕ ' + App.esc(said || '—') + ' (' + sim + '%)</span> → <b style="color:var(--text)">' + App.esc(target) + '</b>';
    }
    App.el('sr-good').textContent = SR.good;
    App.el('sr-bad').textContent = SR.bad;
  }
  function srAdvance() {
    SR.idx++;
    if (SR.idx >= SR.list.length) {
      SR.idx = SR.list.length - 1;
      App.toast('✅ Tugadi: ' + SR.good + ' to\'g\'ri, ' + SR.bad + ' xato');
      if (!SR.logged) {
        logVocabProgress(SR.lang, SR.cat, SR.good + SR.bad, 'speech', SR.startedAt, { good: SR.good, bad: SR.bad });
        SR.logged = true;
      }
      return;
    }
    srRender();
  }
  App.actions.vocabSpeechFinish = function () {
    if (!SR.logged) {
      logVocabProgress(SR.lang, SR.cat, SR.good + SR.bad, 'speech', SR.startedAt, { good: SR.good, bad: SR.bad });
      SR.logged = true;
    }
    App.go('vocab_practice', { lang: SR.lang, cat: SR.cat });
  };

  /* ================= LUG'AT — o'qish uchun ro'yxat =================

     "So'zlar ro'yxati" dan FARQI: u tahrir vositasi (izoh, misol, qo'shish,
     o'chirish — faqat adminda ma'noli). Bu esa YODLASH uchun: raqamlangan
     ro'yxat, so'z va faqat tarjimasi, har qatorda holat belgisi.

     Uch narsa:
       1) UZ <-> RU almashtirish — chapda qaysi til turishini hal qiladi;
       2) uzoq bosish -> holat (yodlangan / takrorlash kerak / qiynalyapman);
       3) filtr — faqat kerakli holatdagi so'zlarni ko'rish.

     Holat `WordState` da saqlanadi, ya'ni u mashqlarga ham ta'sir qiladi
     ("yodlangan" so'z mashqda chiqmaydi) va boshqa qurilmaga sinxronlanadi. */

  /* Ko'rinish holati — `App.reload()` dan keyin ham saqlanib qolsin. */
  var VD = { flip: false, filter: '', mode: '', mask: '', join: '', menuTab: 'range', rangeFrom: 0, rangeTo: 0 };
  var VD_FLIP_KEY = 'vocab_dict_flip_v1';
  var VD_MASK_KEY = 'vocab_dict_mask_v1';
  var VD_JOIN_KEY = 'vocab_dict_join_v1';
  var VD_RANGE_KEY = 'vocab_dict_range_v1';

  function vdReadFlip() {
    try { return localStorage.getItem(VD_FLIP_KEY) === '1'; } catch (e) { return false; }
  }
  function vdWriteFlip(on) {
    try { localStorage.setItem(VD_FLIP_KEY, on ? '1' : '0'); } catch (e) {}
  }
  function vdReadMask() {
    try { return localStorage.getItem(VD_MASK_KEY) || ''; } catch (e) { return ''; }
  }
  function vdWriteMask(val) {
    try { localStorage.setItem(VD_MASK_KEY, val || ''); } catch (e) {}
  }
  function vdReadJoin() {
    try { return localStorage.getItem(VD_JOIN_KEY) || ''; } catch (e) { return ''; }
  }
  function vdWriteJoin(val) {
    try { localStorage.setItem(VD_JOIN_KEY, val || ''); } catch (e) {}
  }
  function vdReadRange() {
    try {
      var s = localStorage.getItem(VD_RANGE_KEY);
      if (s) {
        var parts = s.split('-');
        return { from: parseInt(parts[0], 10) || 0, to: parseInt(parts[1], 10) || 0 };
      }
    } catch (e) {}
    return { from: 0, to: 0 };
  }
  function vdWriteRange(from, to) {
    if (VD.browseSource) return;
    try {
      if (from || to) localStorage.setItem(VD_RANGE_KEY, (from || '') + '-' + (to || ''));
      else localStorage.removeItem(VD_RANGE_KEY);
    } catch (e) {}
  }

  function vdWS() { return window.WordState; }

  /* Qatorning chap va o'ng ustuni. Kalit (`w.ru`) HECH QACHON
     o'zgarmaydi — almashtirish faqat ko'rinishga tegadi. */
  function vdFace(w) {
    var ws = vdWS();
    if (!VD.flip) return w.ru;
    return (ws ? ws.firstMeaning(w.uz) : w.uz) || w.ru;
  }
  function vdBack(w) {
    var ws = vdWS();
    if (!VD.flip) return (ws ? ws.firstMeaning(w.uz) : w.uz) || '';
    return w.ru;
  }

  function vdStatuses() {
    var ws = vdWS();
    return (ws && ws.STATUSES) || [];
  }
  function vdStatusOf(ru) {
    var ws = vdWS();
    return ws && ws.statusOf ? ws.statusOf(ru) : '';
  }
  function vdStatusInfo(id) {
    var list = vdStatuses();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  var VD_FILTERS = [
    { id: '', name: 'Hammasi' },
    { id: 'learned', name: 'Yodlangan' },
    { id: 'review', name: 'Takrorlash kerak' },
    { id: 'hard', name: 'Qiynalyapman' },
    { id: 'none', name: 'Belgilanmagan' }
  ];
  function vdFilterName(id) {
    for (var i = 0; i < VD_FILTERS.length; i++) if (VD_FILTERS[i].id === id) return VD_FILTERS[i].name;
    return 'Hammasi';
  }
  function vdPasses(ru) {
    if (!VD.filter) return true;
    var st = vdStatusOf(ru);
    return VD.filter === 'none' ? !st : st === VD.filter;
  }

  /* Holat belgisi: yodlanganda galichka, qolganida rangli nuqta.
     Rang YAKKA ko'rsatkich emas — rangni ajratolmaydigan ekranda ham
     bilinishi uchun galichka shakli boshqa. */
  function vdBadge(st) {
    if (st === 'learned') {
      return '<span class="vd-st vd-st-ok"><svg viewBox="0 0 24 24" width="12" height="12" fill="none">' +
        '<path d="M5 12l5 5L20 6" stroke="currentColor" stroke-width="3.4" ' +
        'stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
    }
    var inf = vdStatusInfo(st);
    if (!inf) return '<span class="vd-st"></span>';
    return '<span class="vd-st vd-st-dot" style="--st:' + inf.color + '"></span>';
  }

  function vdFlipLabel(lang) {
    var src = lang === 'russian' ? 'RU' : 'EN';
    return VD.flip ? 'UZ → ' + src : src + ' → UZ';
  }

  /* Xiralashtirish (ON - OFF - ON) holatini o'zgartirish */
  function vdSetMask(target) {
    if (VD.mask === target && target !== '') target = '';
    VD.mask = target;
    vdWriteMask(VD.mask);

    var sw = App.el('vd-mask-switch');
    if (sw) {
      sw.setAttribute('data-val', VD.mask || 'off');
      sw.querySelectorAll('.vd-ms-btn').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-mask') === (VD.mask || ''));
      });
    }

    var list = document.querySelector('.vd-list');
    if (list) {
      list.classList.remove('vd-mask-left', 'vd-mask-right');
      if (VD.mask) list.classList.add('vd-mask-' + VD.mask);
      list.querySelectorAll('.vd-row.revealed').forEach(function (r) {
        r.classList.remove('revealed');
      });
    }

    if (VD.mask === 'left') App.toast('Chap tomon xiralashtirildi (ko\'rish uchun ustiga bosing)');
    else if (VD.mask === 'right') App.toast('O\'ng tomon xiralashtirildi (ko\'rish uchun ustiga bosing)');
    else App.toast('Xiralashtirish o\'chirildi');
  }

  /* Har bir oila uchun uyg'un ranglar palitrasi */
  var VD_PAIR_PALETTE = [
    { color: '#818cf8', accent: '#6366f1', name: 'Binafsha' },
    { color: '#38bdf8', accent: '#0284c7', name: 'Moviy' },
    { color: '#34d399', accent: '#059669', name: 'Zumrad' },
    { color: '#fb923c', accent: '#f97316', name: 'To\'q sariq' },
    { color: '#f472b6', accent: '#ec4899', name: 'Pushti' },
    { color: '#a78bfa', accent: '#7c3aed', name: 'Siren' },
    { color: '#facc15', accent: '#eab308', name: 'Sariq' },
    { color: '#2dd4bf', accent: '#14b8a6', name: 'Feruza' },
    { color: '#fb7185', accent: '#f43f5e', name: 'Yoqut' }
  ];

  /* Juftlangan ro'yxatni yasash:
     - So'zlarni guruhlash ('words' yoki 'meaning').
     - Har bir oila o'z hajmi bo'yicha kamayish tartibida saralanadi (eng ko'p bog'langan oila tepada).
     - Yakka so'zlar (singletons) oxirida joylashtiriladi.
  */
  function vdBuildJoinList(words, lang, mode) {
    if (!mode || typeof window === 'undefined' || !window.PairCore) return null;

    var rawGroups = [];
    if (mode === 'meaning') {
      rawGroups = window.PairCore.buildMeaning ? window.PairCore.buildMeaning(words) : [];
    } else if (mode === 'words') {
      rawGroups = window.PairCore.build ? window.PairCore.build(words, lang) : [];
    }
    if (!rawGroups || !rawGroups.length) return null;

    // Har bir so'z faqat bir marta — eng katta oilaga kirsin
    rawGroups.sort(function (a, b) { return b.length - a.length; });

    var used = {};
    var validGroups = [];
    rawGroups.forEach(function (g) {
      var fresh = g.filter(function (w) {
        var k = String(w.ru || '').toLowerCase();
        return !used[k];
      });
      if (fresh.length >= 2) {
        fresh.forEach(function (w) {
          used[String(w.ru || '').toLowerCase()] = true;
        });
        validGroups.push(fresh);
      }
    });

    if (!validGroups.length) return null;

    // Eng ko'p bog'langan oila tepada turadi:
    validGroups.sort(function (a, b) { return b.length - a.length; });

    var result = [];
    var familySeq = 0;

    validGroups.forEach(function (group) {
      familySeq++;
      var pal = VD_PAIR_PALETTE[(familySeq - 1) % VD_PAIR_PALETTE.length];
      var groupTitle = mode === 'meaning'
        ? (group[0].meaningGroup ? 'Ma\'no: «' + group[0].meaningGroup + '»' : 'Ma\'no oilasi')
        : 'O\'xshash so\'zlar oilasi';

      group.forEach(function (w, idxInGroup) {
        result.push({
          w: w,
          familyId: familySeq,
          familySize: group.length,
          familyColor: pal.color,
          familyAccent: pal.accent,
          groupTitle: groupTitle,
          isFirstInGroup: (idxInGroup === 0),
          isSingleton: false
        });
      });
    });

    // Yakka so'zlar oxirida:
    var singletons = [];
    words.forEach(function (w) {
      var k = String(w.ru || '').toLowerCase();
      if (!used[k]) {
        used[k] = true;
        singletons.push({
          w: w,
          familyId: null,
          familySize: 1,
          familyColor: null,
          familyAccent: null,
          groupTitle: null,
          isFirstInGroup: false,
          isSingleton: true
        });
      }
    });

    return {
      items: result.concat(singletons),
      familyCount: validGroups.length,
      singletonCount: singletons.length
    };
  }

  App.view('vocab_dict', {
    nav: 'languages',
    leave: function () {
      var p = App.el('page');
      if (p) p.classList.remove('page-vocab-dict');
      if (VD.beforeBrowse) Object.assign(VD, VD.beforeBrowse);
      VD.beforeBrowse = VD.browseSource = null;
    },
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var source = browseSource(params, lang);
      if (params.browse && !source) return;
      var back = practiceBack(source, lang, cat);
      page.classList.add('page-vocab-dict');
      VD.browseSource = source;
      if (source) {
        VD.beforeBrowse = { rangeFrom: VD.rangeFrom, rangeTo: VD.rangeTo, filter: VD.filter };
        VD.rangeFrom = VD.rangeTo = 0;
        VD.filter = '';
      }
      VD.flip = source ? source.flip : vdReadFlip();
      VD.mask = vdReadMask();
      VD.join = vdReadJoin();

      /* BITTA tugma — o'ngdagi menyu. Til (uz - ru) va xiralashtirish
         (ON-OFF-ON) ham shu menyuning ichiga ko'chirildi. */
      var modeInf = vdStatusInfo(VD.mode);
      var menuBtn =
        '<button class="icon-btn ghost vd-menu-btn' + (VD.mode || VD.filter || VD.join ? ' on' : '') + '" id="vd-menu" ' +
        (modeInf ? 'style="color:' + modeInf.color + '" ' : '') +
        'aria-label="Menyu" title="' +
        (modeInf ? 'Tez rejim: ' + App.esc(modeInf.name)
                 : (VD.join ? 'Juftlash: ' + (VD.join === 'words' ? 'O\'xshash so\'zlar' : 'Ma\'no')
                 : (VD.filter ? 'Filtr: ' + App.esc(vdFilterName(VD.filter)) : 'Belgilash, filtr va juftlash'))) + '">' +
        '<span data-icon="list" data-icon-size="17"></span></button>';

      page.innerHTML = topbar(source ? source.title : lastSeg(cat), back.v, back.p, menuBtn) +
        '<div class="vd-bar">' +
          '<span class="vd-count" id="vd-count"></span>' +
        '</div>' +
        '<div id="vd-list"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);

      var mb = App.el('vd-menu');
      if (mb) mb.onclick = function () { vdMenuSheet(page, lang, cat); };

      if (source) vdPaint(page, lang, cat);
      else withCategory(page, lang, cat, function () { vdPaint(page, lang, cat); });
    }
  });

  function vdPaint(page, lang, cat) {
    var box = App.el('vd-list'); if (!box) return;
    var words = VD.browseSource ? VD.browseSource.words : rangedWords(lang, cat);

    var joinData = (VD.join && typeof window !== 'undefined' && window.PairCore)
      ? vdBuildJoinList(words, lang, VD.join) : null;

    var rows = [];
    if (joinData) {
      joinData.items.forEach(function (item) {
        if (!vdPasses(item.w.ru)) return;
        rows.push({
          w: item.w,
          n: rows.length + 1,
          st: vdStatusOf(item.w.ru),
          familyId: item.familyId,
          familySize: item.familySize,
          familyColor: item.familyColor,
          familyAccent: item.familyAccent
        });
      });
    } else {
      /* Filtrlanganda ham so'zlar 1, 2, 3... deb ketadi */
      words.forEach(function (w, i) {
        if (!vdPasses(w.ru)) return;
        rows.push({
          w: w,
          n: rows.length + 1,
          st: vdStatusOf(w.ru),
          familyId: null,
          familyColor: null
        });
      });
    }

    var totalRows = rows.length;

    /* Oraliq (Range) filtrlash: filtr va juftlashdan keyingi 1, 2, 3... tartib raqamlari bo'yicha */
    var rFrom = VD.rangeFrom ? parseInt(VD.rangeFrom, 10) : 0;
    var rTo = VD.rangeTo ? parseInt(VD.rangeTo, 10) : 0;
    var displayRows = rows;
    if (rFrom > 0 || rTo > 0) {
      displayRows = rows.filter(function (r) {
        if (rFrom > 0 && r.n < rFrom) return false;
        if (rTo > 0 && r.n > rTo) return false;
        return true;
      });
    }

    var cnt = App.el('vd-count');
    if (cnt) {
      if (rFrom > 0 || rTo > 0) {
        var rangeLabel = (rFrom || 1) + '–' + (rTo || totalRows);
        if (VD.filter) {
          cnt.textContent = displayRows.length + ' / ' + totalRows + ' (' + rangeLabel + ') · ' + vdFilterName(VD.filter);
        } else if (VD.join && joinData) {
          cnt.textContent = displayRows.length + ' / ' + totalRows + ' ta so\'z (' + rangeLabel + ') · ' + joinData.familyCount + ' ta oila';
        } else {
          cnt.textContent = displayRows.length + ' / ' + totalRows + ' ta so\'z · ' + rangeLabel + ' oralig\'i';
        }
      } else {
        if (VD.filter) {
          cnt.textContent = rows.length + ' / ' + words.length + ' · ' + vdFilterName(VD.filter);
        } else if (VD.join && joinData) {
          cnt.textContent = rows.length + ' ta so\'z · ' + joinData.familyCount + ' ta oila';
        } else {
          cnt.textContent = words.length + ' ta so\'z';
        }
      }
    }

    var bar = (typeof document !== 'undefined' && document.querySelector) ? document.querySelector('.vd-bar') : null;
    if (bar && bar.querySelector) {
      var oldChip = bar.querySelector('#vd-range-chip');
      if (oldChip && oldChip.remove) oldChip.remove();
      if (rFrom > 0 || rTo > 0) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'vd-range-chip';
        chip.id = 'vd-range-chip';
        chip.title = 'Oraliqni tozalash';
        chip.innerHTML = (rFrom || 1) + '–' + (rTo || totalRows) + ' <span data-icon="close" data-icon-size="12"></span>';
        chip.onclick = function () {
          VD.rangeFrom = 0;
          VD.rangeTo = 0;
          vdWriteRange(0, 0);
          vdPaint(page, lang, cat);
        };
        bar.appendChild(chip);
        App.icons(bar);
      }
    }

    if (!displayRows.length) {
      /* Nima sababdan bo'shligini AYTIB qo'yish yetarli emas — undan
         chiqish yo'li ham shu yerda bo'lsin. Ilgari foydalanuvchi
         menyuni ochib, ichidan "Hammasi" ni izlashi kerak edi. */
      var clearBtns = '';
      if (rFrom || rTo) {
        clearBtns += '<button class="btn sec" id="vd-empty-range">' +
          '<span data-icon="close" data-icon-size="16"></span>Oraliqni tozalash</button>';
      }
      if (VD.filter) {
        clearBtns += '<button class="btn sec" id="vd-empty-filter">' +
          '<span data-icon="close" data-icon-size="16"></span>Filtrni tozalash</button>';
      }

      box.innerHTML = App.empty({
        icon: 'list',
        title: (rFrom || rTo) ? 'Filtrga mos so‘z yo‘q' : (VD.filter ? 'Bu holatda so\'z yo\'q' : 'Lug\'at bo\'sh'),
        text: (rFrom || rTo)
          ? 'Tanlangan ' + (rFrom || 1) + '–' + (rTo || totalRows) + ' oralig\'ida so\'z topilmadi.'
          : (VD.filter
              ? '«' + vdFilterName(VD.filter) + '» deb belgilangan so\'z topilmadi.'
              : 'Bu lug\'atda hali so\'z yo\'q.')
      }) +
      (clearBtns
        ? '<div class="btn-row" style="flex-direction:column;gap:10px;margin-top:12px">' + clearBtns + '</div>'
        : '');
      App.icons(box);

      var eR = App.el('vd-empty-range');
      if (eR) eR.onclick = function () {
        VD.rangeFrom = 0; VD.rangeTo = 0;
        vdWriteRange(0, 0);
        vdPaint(page, lang, cat);
      };
      var eF = App.el('vd-empty-filter');
      if (eF) eF.onclick = function () { VD.filter = ''; vdPaint(page, lang, cat); };

      box.classList.remove('vb-turning');
      return;
    }

    var rowsHtml = displayRows.map(function (r) {
      var rowStyle = '';
      var rowClass = 'vd-row' + (r.st ? ' st-' + r.st : '');
      if (r.familyColor) {
        rowClass += ' vd-row-pair';
        rowStyle = ' style="--fam-color:' + r.familyColor + '"';
      }

      return '<button class="' + rowClass + '"' + rowStyle + ' data-ru="' + App.esc(r.w.ru) + '"' +
        App.learnHold('vocabWordStatus', { lang: lang, cat: r.w.cat || cat, ru: r.w.ru }) + '>' +
        '<span class="vd-n">' + r.n + '</span>' +
        '<span class="vd-main">' +
          '<span class="vd-a">' + App.esc(vdFace(r.w)) + '</span>' +
          '<span class="vd-b">' + App.esc(vdBack(r.w)) + '</span>' +
        '</span>' +
        vdBadge(r.st) +
        '<span class="rm-hold-bar"></span></button>';
    }).join('');

    box.innerHTML = '<div class="vd-list' + (VD.mask ? ' vd-mask-' + VD.mask : '') + '">' + rowsHtml + '</div>';
    App.icons(box);
    box.classList.remove('vb-turning');
    vdBindRows(box, lang);
  }

  /* Uzoq bosish — holat varag'i. Qisqa bosish — so'zni ovoz bilan o'qish.
     Ikkisi ajratilishi shart: qisqa bosish ham holat qo'ysa, ro'yxatni
     aylantirayotganda tasodifan belgilanib ketardi. */
  function vdBindRows(box, lang) {
    box.querySelectorAll('.vd-row').forEach(function (row) {
      var ru = row.getAttribute('data-ru');
      row.addEventListener('click', function () {
        /* TEZ REJIM yoqilgan bo'lsa — bosilgan so'z darrov shu belgini
           oladi. O'nlab so'zni belgilash uchun har birini 3 soniya
           bosib turish juda sekin edi. */
        if (VD.mode) { vdQuickMark(row, ru); return; }

        /* Xiralashtirish (mask) yoqilgan bo'lsa — bosilganda ochish/yopish */
        if (VD.mask) {
          row.classList.toggle('revealed');
        }

        /* Aks holda qisqa bosish — talaffuz. */
        if (window.TTS) window.TTS.speak(ru, { lang: lang === 'russian' ? 'ru-RU' : 'en-US' });
      });
    });
  }

  /* Bosilgan qatorga joriy rejim belgisini qo'yadi.
     BUTUN RO'YXAT QAYTA CHIZILMAYDI: 8000 qatorli lug'atda har bosishda
     qayta chizish sezilarli sekinlik berar, ustiga ro'yxat boshiga
     sakrab ketardi. Faqat shu qatorning ko'rinishi yangilanadi.

     Qayta bosilsa belgi olinadi — xato bosilganini darrov qaytarish
     uchun (rejimni o'chirishga hojat yo'q). */
  function vdQuickMark(row, ru) {
    var ws = vdWS(); if (!ws) return;
    var next = vdStatusOf(ru) === VD.mode ? '' : VD.mode;
    ws.setStatus(ru, next);

    vdStatuses().forEach(function (st) { row.classList.remove('st-' + st.id); });
    if (next) row.classList.add('st-' + next);

    var badge = row.querySelector('.vd-st');
    if (badge) {
      var tmp = document.createElement('div');
      tmp.innerHTML = vdBadge(next);
      row.replaceChild(tmp.firstChild, badge);
    }
    try { if (navigator.vibrate) navigator.vibrate(next ? 18 : 8); } catch (e) {}
  }

  /* O'ngdagi menyu — IKKI bo'lim bitta varaqda.

     Ular bir-biriga o'xshaydi (uchala holat ikki marta chiqadi), lekin
     ma'nosi butunlay boshqa, shuning uchun har bo'lim tepasida nima
     qilishi ochiq yozilgan:
       Belgilash — bosilgan so'zga belgi QO'YADI;
       Ko'rsatish — faqat shu belgidagilarni QOLDIRADI. */
  function vdMenuSheet(page, lang, cat) {
    var words = VD.browseSource ? VD.browseSource.words : rangedWords(lang, cat);
    var counts = { '': words.length, learned: 0, review: 0, hard: 0, none: 0 };
    words.forEach(function (w) {
      var st = vdStatusOf(w.ru);
      if (st) counts[st]++; else counts.none++;
    });

    function iconOf(id) { return id === 'learned' ? 'check' : 'alert'; }

    var activeTab = VD.menuTab || ((VD.rangeFrom || VD.rangeTo) ? 'range' : ((VD.join || VD.filter) ? 'filter' : (VD.mode ? 'mode' : 'range')));
    if (activeTab === 'join') activeTab = 'filter';

    var catName = VD.browseSource ? VD.browseSource.title :
      (typeof lastSeg === 'function' ? lastSeg(cat) : String(cat || '').split('/').pop().trim());

    var filteredWords = words.filter(function (w) { return vdPasses(w.ru); });
    var filteredTotal = filteredWords.length;

    var rangePresets = [
      { from: 0, to: 0, label: 'Hammasi', sub: '1 – ' + filteredTotal + ' (Oraliqsiz, barcha so\'zlar)' },
      { from: 1, to: Math.min(10, filteredTotal), label: '1 – 10 gacha', sub: 'Dastlabki 10 ta so\'z' }
    ];
    if (filteredTotal >= 30) {
      if (filteredTotal >= 100) {
        rangePresets.push({ from: 30, to: 100, label: '30 dan 100 gacha', sub: 'O\'rta qism (71 ta so\'z)' });
      }
      rangePresets.push({ from: 1, to: Math.min(30, filteredTotal), label: '1 – 30 gacha', sub: 'Dastlabki 30 ta so\'z' });
    }
    if (filteredTotal >= 50) {
      rangePresets.push({ from: 1, to: Math.min(50, filteredTotal), label: '1 – 50 gacha', sub: 'Dastlabki 50 ta so\'z' });
      rangePresets.push({ from: 51, to: Math.min(100, filteredTotal), label: '51 – 100 gacha', sub: 'Keyingi 50 ta so\'z' });
    }
    if (filteredTotal > 100) {
      rangePresets.push({ from: 101, to: Math.min(150, filteredTotal), label: '101 – ' + Math.min(150, filteredTotal) + ' gacha', sub: 'So\'zlar' });
    }
    if (filteredTotal > 150) {
      rangePresets.push({ from: 151, to: Math.min(200, filteredTotal), label: '151 – ' + Math.min(200, filteredTotal) + ' gacha', sub: 'So\'zlar' });
    }
    if (filteredTotal > 200) {
      rangePresets.push({ from: 201, to: filteredTotal, label: '201 – ' + filteredTotal + ' gacha', sub: 'Oxirgi qism' });
    }

    var html =
      '<div class="vd-p-head">' +
        '<div class="vd-p-title-wrap">' +
          '<div class="vd-p-title">Lug\'at menyusi</div>' +
          '<div class="vd-p-cat">' + App.esc(catName) + ' · ' + words.length + ' so\'z</div>' +
        '</div>' +
        '<button type="button" class="vd-p-close" id="vd-panel-close" aria-label="Yopish">' +
          '<span data-icon="close" data-icon-size="16"></span>' +
        '</button>' +
      '</div>' +
      '<div class="vd-p-toolbar">' +
        '<div class="vd-p-tool">' +
          '<span class="vd-p-tool-lbl">Til:</span>' +
          '<button type="button" class="vd-lang-toggle' + (VD.flip ? ' flipped' : '') + '" id="vd-flip" ' +
            'aria-label="' + App.esc(vdFlipLabel(lang)) + '" title="' + App.esc(vdFlipLabel(lang)) + '">' +
            '<div class="vd-lt-track">' +
              '<span class="vd-lt-knob"><span class="vd-lt-ring"><span class="vd-lt-core"></span></span></span>' +
              '<span class="vd-lt-txt">' + App.esc(VD.flip ? 'UZ' : (lang === 'russian' ? 'RU' : 'EN')) + '</span>' +
            '</div>' +
          '</button>' +
        '</div>' +
        '<div class="vd-p-tool">' +
          '<span class="vd-p-tool-lbl">Xira:</span>' +
          '<div class="vd-mask-switch" id="vd-mask-switch" data-val="' + (VD.mask || 'off') + '" role="group" aria-label="Xiralashtirish (ON-OFF-ON)">' +
            '<div class="vd-ms-thumb"></div>' +
            '<button type="button" class="vd-ms-btn' + (VD.mask === 'left' ? ' active' : '') + '" data-mask="left" title="Chap tomonni xiralashtirish (ON)">ON</button>' +
            '<button type="button" class="vd-ms-btn' + (!VD.mask ? ' active' : '') + '" data-mask="" title="Xiralashtirish o\'chiq (OFF)">OFF</button>' +
            '<button type="button" class="vd-ms-btn' + (VD.mask === 'right' ? ' active' : '') + '" data-mask="right" title="O\'ng tomonni xiralashtirish (ON)">ON</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="vd-p-tabs" role="tablist">' +
        '<button type="button" class="vd-p-tab' + (activeTab === 'range' ? ' active' : '') + '" data-tab="range">' +
          '<span data-icon="sliders" data-icon-size="14"></span>' +
          '<span>Oraliq</span>' +
          ((VD.rangeFrom || VD.rangeTo) ? '<span class="vd-pt-badge"></span>' : '') +
        '</button>' +
        '<button type="button" class="vd-p-tab' + (activeTab === 'filter' ? ' active' : '') + '" data-tab="filter" title="Juftlash va ko\'rsatish (filtr)">' +
          '<span data-icon="list" data-icon-size="14"></span>' +
          '<span class="vd-p-tab-lbl">' +
            '<span class="vd-lbl-full">Juftlash va ko\'rsatish</span>' +
            '<span class="vd-lbl-mid">Juft &amp; Ko\'rsatish</span>' +
            '<span class="vd-lbl-short">Ko\'rsatish</span>' +
          '</span>' +
          ((VD.join || VD.filter) ? '<span class="vd-pt-badge"></span>' : '') +
        '</button>' +
        '<button type="button" class="vd-p-tab' + (activeTab === 'mode' ? ' active' : '') + '" data-tab="mode">' +
          '<span data-icon="edit" data-icon-size="14"></span>' +
          '<span>Belgilash</span>' +
          (VD.mode ? '<span class="vd-pt-badge"></span>' : '') +
        '</button>' +
      '</div>' +

      '<div class="vd-p-body">' +
        /* PANE 0: ORALIQ */
        '<div class="vd-pane' + (activeTab === 'range' ? ' active' : '') + '" data-pane="range">' +
          '<p class="vd-p-desc">Filtrlangan so\'zlardan oraliq ajratish. Masalan: 1–10 gacha yoki 30 dan 100 gacha.</p>' +
          '<div class="vd-range-custom-card">' +
            '<div class="vd-rc-header">' +
              '<div class="vd-rc-title">Ixtiyoriy oraliq</div>' +
              '<div class="vd-rc-hint">1 dan ' + filteredTotal + ' gacha</div>' +
            '</div>' +
            '<div class="vd-rc-inputs">' +
              '<div class="vd-rc-field">' +
                '<span class="vd-rc-lbl">Dan:</span>' +
                '<input type="number" id="vd-rc-from" class="vd-rc-input" min="1" max="' + filteredTotal + '" value="' + (VD.rangeFrom || '') + '" placeholder="1">' +
              '</div>' +
              '<span class="vd-rc-sep">—</span>' +
              '<div class="vd-rc-field">' +
                '<span class="vd-rc-lbl">Gacha:</span>' +
                '<input type="number" id="vd-rc-to" class="vd-rc-input" min="1" max="' + filteredTotal + '" value="' + (VD.rangeTo || '') + '" placeholder="' + filteredTotal + '">' +
              '</div>' +
            '</div>' +
            '<button type="button" class="vd-rc-apply-btn" id="vd-rc-apply">Oraliqni qo\'llash</button>' +
            ((VD.rangeFrom || VD.rangeTo) ? '<button type="button" class="vd-rc-clear-btn" id="vd-rc-clear">✕ Oraliqni bekor qilish (Hammasi)</button>' : '') +
          '</div>' +
          '<div class="vd-p-cards">' +
            rangePresets.map(function (p) {
              var on = (VD.rangeFrom === p.from && VD.rangeTo === p.to);
              return '<button type="button" class="vd-opt-card vd-rpick' + (on ? ' active' : '') + '" data-from="' + p.from + '" data-to="' + p.to + '">' +
                '<span class="ws-radio-circle' + (on ? ' checked' : '') + '">' +
                  (on ? '<span class="ws-radio-dot"></span>' : '') +
                '</span>' +
                '<div class="vd-oc-main">' +
                  '<div class="vd-oc-title">' + App.esc(p.label) + '</div>' +
                  '<div class="vd-oc-sub">' + App.esc(p.sub) + '</div>' +
                '</div>' +
                '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        /* PANE 1: JUFTLASH VA KO'RSATISH (FILTR) */
        '<div class="vd-pane' + (activeTab === 'filter' ? ' active' : '') + '" data-pane="filter">' +
          '<div class="vd-pane-group">' +
            '<div class="vd-pane-group-head">' +
              '<div class="vd-pane-group-title"><span data-icon="link" data-icon-size="14"></span><span>Juftlash</span></div>' +
              '<div class="vd-pane-group-hint">O\'xshash so\'zlar oilasi</div>' +
            '</div>' +
            '<p class="vd-p-desc">Tanlanganda so\'zlar oilalarga ajratiladi va ranglar bilan bo\'yaladi. Eng ko\'p bog\'langan oila tepada turadi.</p>' +
            '<div class="vd-p-cards">' +
              [
                { key: '', label: 'O\'chiq', sub: 'Oddiy tartibda ko\'rsatish' },
                { key: 'words', label: 'So\'zlarni juftlash', sub: 'Yozilishi o\'xshash: храню / храплю' },
                { key: 'meaning', label: 'Ma\'noni juftlash', sub: 'Ma\'nosi bog\'liq: иду / хожу / еду' }
              ].map(function (j) {
                var on = (VD.join || '') === j.key;
                return '<button type="button" class="vd-opt-card vd-jpick' + (on ? ' active' : '') + '" data-j="' + j.key + '">' +
                  '<span class="ws-radio-circle' + (on ? ' checked' : '') + '">' +
                    (on ? '<span class="ws-radio-dot"></span>' : '') +
                  '</span>' +
                  '<div class="vd-oc-main">' +
                    '<div class="vd-oc-title">' + App.esc(j.label) + '</div>' +
                    '<div class="vd-oc-sub">' + App.esc(j.sub) + '</div>' +
                  '</div>' +
                  '</button>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<div class="vd-pane-divider"></div>' +

          '<div class="vd-pane-group">' +
            '<div class="vd-pane-group-head">' +
              '<div class="vd-pane-group-title"><span data-icon="list" data-icon-size="14"></span><span>Ko\'rsatish (filtr)</span></div>' +
              '<div class="vd-pane-group-hint">Holat bo\'yicha</div>' +
            '</div>' +
            '<p class="vd-p-desc">Ro\'yxatda faqat tanlangan holatdagi so\'zlar ko\'rinadi.</p>' +
            '<div class="vd-p-cards">' +
              VD_FILTERS.map(function (f) {
                var on = VD.filter === f.id;
                return '<button type="button" class="vd-opt-card vd-fpick' + (on ? ' active' : '') + '" data-f="' + f.id + '">' +
                  '<span class="ws-radio-circle' + (on ? ' checked' : '') + '">' +
                    (on ? '<span class="ws-radio-dot"></span>' : '') +
                  '</span>' +
                  '<div class="vd-oc-main">' +
                    '<div class="vd-oc-title">' + App.esc(f.name) + '</div>' +
                  '</div>' +
                  '<span class="vd-oc-badge">' + (counts[f.id] || 0) + ' ta so\'z</span>' +
                  '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +

        /* PANE 2: BELGILASH (TEZ REJIM) */
        '<div class="vd-pane' + (activeTab === 'mode' ? ' active' : '') + '" data-pane="mode">' +
          '<div class="list-label" style="display:none">Belgilash (tez rejim)</div>' +
          '<p class="vd-p-desc">Belgini tanlang — shundan keyin bosilgan HAR SO\'Z shu holatga o\'tadi. Qayta bosilsa belgi olinadi.</p>' +
          '<div class="vd-p-cards">' +
            vdStatuses().map(function (st) {
              var on = VD.mode === st.id;
              return '<button type="button" class="vd-opt-card vd-mpick' + (on ? ' active' : '') + '" data-m="' + st.id + '">' +
                '<span class="li-ic" style="background:color-mix(in srgb, ' + st.color + ' 18%, transparent);color:' + st.color + '" ' +
                  'data-icon="' + iconOf(st.id) + '" data-icon-size="15"></span>' +
                '<div class="vd-oc-main">' +
                  '<div class="vd-oc-title">' + App.esc(st.name) + '</div>' +
                  '<div class="vd-oc-sub">' + App.esc(st.hint) + '</div>' +
                '</div>' +
                (on ? '<span class="vd-oc-check" data-icon="check" data-icon-size="16"></span>' : '') +
                '</button>';
            }).join('') +
            (VD.mode ? '<button type="button" class="vd-opt-card vd-mpick" data-m="" style="border-color:rgba(239,68,68,0.3)">' +
              '<span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="close" data-icon-size="15"></span>' +
              '<div class="vd-oc-main"><div class="vd-oc-title" style="color:var(--danger)">Tez rejimni o\'chirish</div>' +
              '<div class="vd-oc-sub">Bosilganda so\'z ovoz bilan o\'qiladi</div></div></button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';

    var sh = App.sheet(html, { cls: 'vd-side-panel' });
    App.icons(sh);

    var closeBtn = (sh.querySelectorAll && sh.querySelectorAll('#vd-panel-close')[0]) || (sh.querySelector && sh.querySelector('#vd-panel-close'));
    if (closeBtn) closeBtn.onclick = function () { App.closeSheet(); };

    var flip = (sh.querySelectorAll && sh.querySelectorAll('#vd-flip')[0]) || (sh.querySelector && sh.querySelector('#vd-flip'));
    if (flip) {
      flip.onclick = function () {
        VD.flip = !VD.flip;
        vdWriteFlip(VD.flip);
        flip.classList.toggle('flipped', VD.flip);
        flip.setAttribute('aria-label', vdFlipLabel(lang));
        flip.setAttribute('title', vdFlipLabel(lang));
        var t = flip.querySelector ? flip.querySelector('.vd-lt-txt') : (flip.querySelectorAll ? flip.querySelectorAll('.vd-lt-txt')[0] : null);
        if (t) t.textContent = VD.flip ? 'UZ' : (lang === 'russian' ? 'RU' : 'EN');
        if (page) vdPaint(page, lang, cat);
      };
    }

    var maskSw = (sh.querySelectorAll && sh.querySelectorAll('#vd-mask-switch')[0]) || (sh.querySelector && sh.querySelector('#vd-mask-switch'));
    if (maskSw) {
      var maskBtns = maskSw.querySelectorAll ? maskSw.querySelectorAll('.vd-ms-btn') : [];
      maskBtns.forEach(function (btn) {
        btn.onclick = function () {
          var m = btn.getAttribute('data-mask');
          vdSetMask(m);
          maskSw.setAttribute('data-val', VD.mask || 'off');
          maskBtns.forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-mask') === (VD.mask || ''));
          });
        };
      });
    }

    var tabs = sh.querySelectorAll('.vd-p-tab');
    tabs.forEach(function (tab) {
      tab.onclick = function () {
        var target = tab.getAttribute('data-tab');
        VD.menuTab = target;
        tabs.forEach(function (t) { t.classList.toggle('active', t === tab); });
        sh.querySelectorAll('.vd-pane').forEach(function (p) {
          p.classList.toggle('active', p.getAttribute('data-pane') === target);
        });
      };
    });

    /* Oraliq: presetlar */
    sh.querySelectorAll('.vd-rpick').forEach(function (b) {
      b.onclick = function () {
        var f = parseInt(b.getAttribute('data-from'), 10) || 0;
        var t = parseInt(b.getAttribute('data-to'), 10) || 0;
        VD.rangeFrom = f;
        VD.rangeTo = t;
        vdWriteRange(VD.rangeFrom, VD.rangeTo);
        App.closeSheet();
        if (f || t) App.toast('Oraliq belgilandi: ' + (f || 1) + '–' + (t || ''));
        else App.toast('Oraliq bekor qilindi (barcha so\'zlar)');
        if (page) vdPaint(page, lang, cat);
        else App.reload();
      };
    });

    /* Oraliq: ixtiyoriy oraliqni qo'llash */
    var applyBtn = (sh.querySelectorAll && sh.querySelectorAll('#vd-rc-apply')[0]) || (sh.querySelector && sh.querySelector('#vd-rc-apply'));
    if (applyBtn) {
      applyBtn.onclick = function () {
        var fromEl = (sh.querySelectorAll && sh.querySelectorAll('#vd-rc-from')[0]) || (sh.querySelector && sh.querySelector('#vd-rc-from'));
        var toEl = (sh.querySelectorAll && sh.querySelectorAll('#vd-rc-to')[0]) || (sh.querySelector && sh.querySelector('#vd-rc-to'));
        var f = parseInt((fromEl || {}).value, 10) || 0;
        var t = parseInt((toEl || {}).value, 10) || 0;
        if (f > 0 && t > 0 && f > t) { var tmp = f; f = t; t = tmp; }
        VD.rangeFrom = f;
        VD.rangeTo = t;
        vdWriteRange(VD.rangeFrom, VD.rangeTo);
        App.closeSheet();
        if (f || t) App.toast('Oraliq belgilandi: ' + (f || 1) + '–' + (t || ''));
        else App.toast('Oraliq bekor qilindi');
        if (page) vdPaint(page, lang, cat);
        else App.reload();
      };
    }

    var clearBtn = (sh.querySelectorAll && sh.querySelectorAll('#vd-rc-clear')[0]) || (sh.querySelector && sh.querySelector('#vd-rc-clear'));
    if (clearBtn) {
      clearBtn.onclick = function () {
        VD.rangeFrom = 0;
        VD.rangeTo = 0;
        vdWriteRange(0, 0);
        App.closeSheet();
        App.toast('Oraliq bekor qilindi');
        if (page) vdPaint(page, lang, cat);
        else App.reload();
      };
    }

    /* Belgilash — ro'yxat o'zgarmaydi, faqat sarlavhadagi tugma yonadi. */
    sh.querySelectorAll('.vd-mpick').forEach(function (b) {
      b.onclick = function () {
        var m = b.getAttribute('data-m');
        VD.mode = (VD.mode === m) ? '' : m;     // qayta bosilsa o'chadi
        App.closeSheet();
        var inf = vdStatusInfo(VD.mode);
        App.toast(inf ? 'Belgilash: ' + inf.name : 'Tez rejim o\'chirildi');
        App.reload();
      };
    });

    sh.querySelectorAll('.vd-fpick').forEach(function (b) {
      b.onclick = function () {
        VD.filter = b.getAttribute('data-f');
        App.closeSheet();
        App.reload();
      };
    });

    sh.querySelectorAll('.vd-jpick').forEach(function (b) {
      b.onclick = function () {
        var j = b.getAttribute('data-j') || '';
        VD.join = (VD.join === j) ? '' : j;
        vdWriteJoin(VD.join);
        App.closeSheet();
        if (VD.join === 'words') App.toast('So\'zlar yozilishi bo\'yicha juftlandi');
        else if (VD.join === 'meaning') App.toast('So\'zlar ma\'nosi bo\'yicha juftlandi');
        else App.toast('Juftlash o\'chirildi');
        App.reload();
      };
    });
  }

  App.actions.vocabWordStatus = function (a) {
    vdStatusSheet(a.lang, a.cat, a.ru);
  };

  function vdStatusSheet(lang, cat, ru) {
    var cur = vdStatusOf(ru);
    var html = '<p class="muted" style="margin:0 0 12px;font-size:13px"><b>' + App.esc(ru) + '</b></p>' +
      vdStatuses().map(function (st) {
        var on = cur === st.id;
        return '<button class="list-row vd-pick" data-st="' + st.id + '">' +
          '<span class="li-ic" style="background:color-mix(in srgb, ' + st.color + ' 18%, transparent);color:' + st.color + '" ' +
            'data-icon="' + (st.id === 'learned' ? 'check' : 'alert') + '" data-icon-size="15"></span>' +
          '<div class="li-main"><div class="li-title">' + App.esc(st.name) + '</div>' +
          '<div class="li-sub">' + App.esc(st.hint) + '</div></div>' +
          (on ? '<span class="li-chev" data-icon="check" data-icon-size="16"></span>' : '') +
          '</button>';
      }).join('') +
      (cur ? '<button class="list-row vd-pick" data-st="" style="color:var(--danger)">' +
        '<span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="close" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title" style="color:var(--danger)">Belgini olib tashlash</div></div></button>' : '');

    if (!(window.Auth && Auth.isReadOnly && Auth.isReadOnly())) {
      var index = (V.data[cat] || []).findIndex(function (word) { return word.ru === ru; });
      if (index >= 0) {
        var args = { lang: lang, cat: cat, ru: ru, index: index };
        html += App.learnActionRow('Tahrirlash', 'edit', 'vocabWordEdit', args) +
          App.learnActionRow('O‘chirish', 'trash', 'vocabWordDelete', args, true);
      }
    }
    var sh = App.sheet(html, { title: 'Holat', cls: 'learn-actions' });
    sh.querySelectorAll('.vd-pick').forEach(function (b) {
      b.onclick = function () {
        var ws = vdWS();
        if (ws) ws.setStatus(ru, b.getAttribute('data-st'));
        App.closeSheet();
        App.reload();
      };
    });
  }

  /* ---------- So'zlar ro'yxati: qidiruv + bitta so'zni tahrirlash ---------- */
  function saveWords(lang, cat, words) {
    return App.call('save_dict_cat', { lang: lang, category: cat, words: words }).then(function () {
      V.data[cat] = words.slice();
    });
  }

  App.view('vocab_list', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      page.innerHTML = topbar(cat, 'vocab_practice', { lang: lang, cat: cat }) +
        '<div class="flex" style="gap:8px;margin-bottom:12px">' +
        '<input class="input" id="vl-q" placeholder="Qidirish..." style="flex:1">' +
        '<button class="icon-btn" id="vl-add" title="So\'z qo\'shish"><span data-icon="plus" data-icon-size="18"></span></button>' +
        '</div>' +
        '<p class="muted" id="vl-count" style="font-size:12.5px;margin:0 0 8px"></p>' +
        '<div id="vl-items"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);

      var render = function () {
        var box = App.el('vl-items'); if (!box) return;
        var words = V.data[cat] || [];
        var matching = rangedWords(lang, cat);
        var q = (App.el('vl-q').value || '').trim().toLowerCase();
        var shown = q ? matching.filter(function (w) {
          return (w.ru + ' ' + w.uz).toLowerCase().indexOf(q) >= 0;
        }) : matching;

        App.el('vl-count').textContent = q
          ? shown.length + ' ta topildi (filtrda ' + matching.length + ')'
          : matching.length + ' ta so\'z';

        if (!shown.length) {
          box.innerHTML = App.empty({ icon: 'list', title: q ? 'Topilmadi' : 'So\'z yo\'q', text: q ? 'Boshqa so\'z bilan qidiring.' : (words.length ? 'Mashq filtrini tekshiring.' : '+ tugmasi bilan qo\'shing.') });
          App.icons(box);
          return;
        }
        box.innerHTML = shown.map(function (w) {
          var i = words.indexOf(w);
          var ws = window.WordState;
          var isM = ws && ws.isMastered(w.ru);
          var extraHtml = '';
          if (w.note || w.ex) {
            extraHtml = '<div style="font-size:11.5px;color:var(--text-3);margin-top:2px">' +
              (w.note ? '<span style="color:var(--accent)">💡 ' + App.esc(w.note) + '</span> ' : '') +
              (w.ex ? '<i>📝 ' + App.esc(w.ex) + '</i>' : '') +
              '</div>';
          }
          return '<button class="list-row' + (isM ? ' rm-done' : '') + '" data-i="' + i + '"' +
            App.learnHold('vocabWordMenu', { lang: lang, cat: cat, index: i, ru: w.ru }) + '>' +
            '<span class="rm-av-wrap" style="margin-right:10px">' +
              '<span class="chat-av chat-av-num" style="width:34px;height:34px;font-size:13.5px;background:var(--card,#fff);color:' + (isM ? '#22c55e' : 'var(--accent,#007aff)') + '">' + (i + 1) + '</span>' +
              (isM ? '<span class="rm-tick"><svg viewBox="0 0 24 24" width="11" height="11" fill="none"><path d="M5 12l5 5L20 6" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' : '') +
            '</span>' +
            '<div class="li-main">' +
              '<div class="li-title">' + App.esc(w.ru) + (isM ? ' <span style="font-size:12px;color:#22c55e;font-weight:700">✓</span>' : '') + '</div>' +
              '<div class="li-sub">' + App.esc(w.uz) + '</div>' +
              extraHtml +
            '</div>' +
            '<span class="li-chev" data-icon="edit" data-icon-size="15"></span></button>';
        }).join('');
        App.icons(box);

        box.querySelectorAll('[data-i]').forEach(function (button) {
          button.onclick = function () {
            var word = words[+button.dataset.i];
            if (window.TTS) TTS.speak(word.ru, { lang: lang === 'russian' ? 'ru-RU' : 'en-US' });
          };
        });
      };

      App.el('vl-q').oninput = render;
      var addWord = App.el('vl-add');
      if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) addWord.hidden = true;
      else addWord.onclick = function () { wordSheet(lang, cat, -1, render); };
      withCategory(page, lang, cat, render);
    }
  });

  /* ---------- Test rejimi: 4 variantdan to'g'risini tanlash ---------- */
  App.view('vocab_quiz', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var start = function () {
        var pool = V.data[cat] || [];
        var words = rangedWords(lang, cat);
        if (words.length < 4) { App.toast('Kamida 4 ta so\'z kerak'); App.go('vocab_practice', { lang: lang, cat: cat }); return; }
        var st = { list: shuffleArr(words), pool: pool, i: 0, good: 0, bad: 0, dir: 'l1', startedAt: Date.now(), lang: lang, cat: cat };
        QZ = st;

        function draw() {
          if (st.i >= st.list.length) {
            var pct = Math.round(st.good * 100 / st.list.length);
            page.innerHTML = topbar(cat, 'vocab_practice', { lang: lang, cat: cat }) +
              '<div style="text-align:center;padding-top:8px"><div class="res-circle"><span>' + pct + '%</span></div>' +
              '<h2 style="margin:0 0 20px">' + (pct >= 80 ? 'Ajoyib!' : pct >= 50 ? 'Yaxshi' : 'Takrorlang') + '</h2>' +
              '<div class="stat-strip" style="max-width:280px;margin:0 auto 24px">' +
              '<div class="s"><div class="n" style="color:var(--success)">' + st.good + '</div><div class="l">To\'g\'ri</div></div>' +
              '<div class="s"><div class="n" style="color:var(--danger)">' + st.bad + '</div><div class="l">Xato</div></div>' +
              '<div class="s"><div class="n">' + st.list.length + '</div><div class="l">Jami</div></div></div>' +
              '<button class="btn" data-act="go" data-arg=\'' + App.arg({ v: 'vocab_practice', p: { lang: lang, cat: cat } }) + '\'>Ortga</button></div>';
            App.icons(page);
            if (window.Activity) Activity.mark();
            App.call('log_activity', {
              section: 'vocab', object: cat, amount: st.list.length, unit: 'so\'z',
              duration: Math.round((Date.now() - st.startedAt) / 1000),
              meta: { lang: lang, good: st.good, bad: st.bad, mode: 'quiz' }
            }).catch(function () {});
            return;
          }
          var w = st.list[st.i];
          var isL1 = st.dir === 'l1';
          var ask = isL1 ? w.ru : w.uz;
          var answer = isL1 ? w.uz : w.ru;
          // Chalg'ituvchi variantlar — shu kategoriyaning boshqa so'zlaridan
          var others = st.pool.filter(function (x) { return x.ru !== w.ru; });
          var wrongs = shuffleArr(others).slice(0, 3).map(function (x) { return isL1 ? x.uz : x.ru; });
          var opts = shuffleArr([answer].concat(wrongs));

          page.innerHTML = '<div class="topbar" style="margin:-16px -15px 12px">' +
            '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: 'vocab_practice', p: { lang: lang, cat: cat } }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
            '<h1>' + (st.i + 1) + ' / ' + st.list.length + '</h1>' +
            '<span class="sub" style="font-weight:700;color:var(--success);margin-right:8px">' + st.good + '</span>' +
            finishBtnHtml('vocabQuizFinish') + '</div>' +
            '<div class="card" style="text-align:center;padding:24px 16px;margin-bottom:16px">' +
            '<div class="muted" style="font-size:11.5px;text-transform:uppercase;letter-spacing:1px">' + (isL1 ? LABEL[lang].side1 : LABEL[lang].side2) + '</div>' +
            '<div style="font-size:23px;font-weight:800;margin-top:8px">' + App.esc(ask) + '</div></div>' +
            '<div id="vq-opts">' + opts.map(function (o) {
              return '<button class="qopt" data-v="' + App.esc(o) + '">' + App.esc(o) + '</button>';
            }).join('') + '</div>';
          App.icons(page);

          var box = App.el('vq-opts');
          box.querySelectorAll('.qopt').forEach(function (b) {
            b.onclick = function () {
              if (box._done) return; box._done = true;
              var ok = b.getAttribute('data-v') === answer;
              b.classList.add(ok ? 'correct' : 'wrong');
              if (!ok) {
                box.querySelectorAll('.qopt').forEach(function (x) {
                  if (x.getAttribute('data-v') === answer) x.classList.add('correct');
                });
              }
              box.querySelectorAll('.qopt').forEach(function (x) { x.classList.add('disabled'); });
              if (ok) st.good++; else st.bad++;
              srsUpdate(lang, cat, w.ru, ok);
              if (!ok) App.call('add_mistake', { lang: lang, category: cat, ru: w.ru, uz: w.uz }).catch(function () {});
              setTimeout(function () { st.i++; draw(); }, ok ? 650 : 1400);
            };
          });
        }
        draw();
      };
      withCategory(page, lang, cat, start);
    }
  });

  App.actions.vocabQuizFinish = function () {
    if (!QZ) return;
    logVocabProgress(QZ.lang, QZ.cat, QZ.good + QZ.bad, 'quiz', QZ.startedAt, { good: QZ.good, bad: QZ.bad });
    var lang = QZ.lang, cat = QZ.cat;
    QZ = null;
    App.go('vocab_practice', { lang: lang, cat: cat });
  };

  function shuffleArr(a) {
    var x = a.slice();
    for (var i = x.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = x[i]; x[i] = x[j]; x[j] = t; }
    return x;
  }

  /* Bitta so'zni qo'shish / tahrirlash / o'chirish */
  App.actions.vocabWordMenu = function (a) {
    var ws = window.WordState;
    var html = ws ? App.learnActionRow(ws.isMastered(a.ru) ? 'Belgini olib tashlash' : 'Yodladim',
      'check', 'vocabWordMark', a) : '';
    if (!(window.Auth && Auth.isReadOnly && Auth.isReadOnly())) {
      html += App.learnActionRow('Tahrirlash', 'edit', 'vocabWordEdit', a) +
        App.learnActionRow('O‘chirish', 'trash', 'vocabWordDelete', a, true);
    }
    if (html) App.sheet(html, { title: a.ru, cls: 'learn-actions' });
  };

  App.actions.vocabWordMark = function (a) {
    if (window.WordState) WordState.toggleMastered(a.ru);
    App.closeSheet();
    App.reload();
  };

  App.actions.vocabWordEdit = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) return;
    var word = (V.data[a.cat] || [])[a.index];
    if (word && word.ru === a.ru) wordSheet(a.lang, a.cat, a.index, App.reload);
  };

  App.actions.vocabWordDelete = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) return;
    App.confirm('“' + a.ru + '” o‘chirilsinmi?', function () {
      var words = (V.data[a.cat] || []).slice();
      if (!words[a.index] || words[a.index].ru !== a.ru) return;
      words.splice(a.index, 1);
      saveWords(a.lang, a.cat, words).then(function () {
        App.toast('O‘chirildi'); App.reload();
      }).catch(function (e) { App.toast(e.message); });
    }, { danger: true, yes: 'O‘chirish' });
  };

  function wordSheet(lang, cat, idx, onDone) {
    var words = (V.data[cat] || []).slice();
    var isNew = idx < 0;
    var w = isNew ? { ru: '', uz: '' } : words[idx];
    var l = LABEL[lang];
    var html =
      '<label class="field"><span>' + l.side1 + '</span><input class="input" id="w-ru" value="' + App.esc(w.ru) + '"></label>' +
      '<label class="field"><span>' + l.side2 + '</span><input class="input" id="w-uz" value="' + App.esc(w.uz) + '"></label>' +
      (isNew ? '<button class="btn" id="w-save">Qo\'shish</button>'
        : '<div class="btn-row"><button class="btn danger" id="w-del">O\'chirish</button><button class="btn" id="w-save">Saqlash</button></div>');
    var sh = App.sheet(html, { title: isNew ? 'Yangi so\'z' : 'So\'zni tahrirlash' });

    sh.querySelector('#w-save').onclick = function () {
      var ru = sh.querySelector('#w-ru').value.trim();
      var uz = sh.querySelector('#w-uz').value.trim();
      if (!ru || !uz) return App.toast('Ikkala maydonni to\'ldiring');
      /* Mavjud so'zning boshqa maydonlari (izoh, misol, sinonim, eslab
         qolish va h.k.) SAQLANIB QOLADI — faqat ru/uz almashadi. Ilgari
         bu yerda butun obyekt yangisiga almashtirilardi, ya'ni tez
         tahrirlashning o'zi AI yozgan boy ma'lumotni jimgina o'chirib
         yuborardi. */
      if (isNew) {
        words.push({ ru: ru, uz: uz });
      } else {
        var merged = {}; var k;
        for (k in words[idx]) { if (words[idx].hasOwnProperty(k)) merged[k] = words[idx][k]; }
        merged.ru = ru; merged.uz = uz;
        words[idx] = merged;
      }
      saveWords(lang, cat, words).then(function () {
        App.closeSheet(); App.toast('✅ Saqlandi'); onDone();
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    };
    if (!isNew) {
      sh.querySelector('#w-del').onclick = function () {
        App.confirm('"' + w.ru + '" o\'chirilsinmi?', function () {
          words.splice(idx, 1);
          saveWords(lang, cat, words).then(function () {
            App.closeSheet(); App.toast('O\'chirildi'); onDone();
          }).catch(function (e) { App.toast('⚠️ ' + e.message); });
        }, { danger: true, yes: 'O\'chirish' });
      };
    }
  }

  /* ---------- Flashcard (svayp) ---------- */
  App.view('vocab_flash', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;

      var source = browseSource(params, lang);
      if (params.browse && !source) return;

      // Xatolar rejimi: kategoriya emas, to'plangan xato so'zlar bilan mashq
      // `src=snapshot` — SAQLANGAN versiyadagi so'zlar (o'shanda xato bo'lganlar).
      if (params.src === 'mistakes' || params.src === 'snapshot') {
        var isSnap = params.src === 'snapshot';
        page.innerHTML = '<div class="load-wrap"><div class="spinner"></div></div>';
        var load = isSnap
          ? App.call('get_mistake_snapshot', null, { query: 'id=' + encodeURIComponent(params.id) })
              .then(function (j) { return j.words || []; })
          : loadMistakes(lang);
        load.then(function (list) {
          if (!list.length) { App.toast('So\'z yo\'q'); App.go('vocab_mistakes', { lang: lang }); return; }
          FC = {
            lang: lang, cat: null, src: params.src, list: list.slice(), idx: 0, flipped: false,
            good: 0, bad: 0, mistakes: [], mode: 'l2', muted: ls('vocab_muted', '0') === '1',
            startedAt: Date.now(), logged: false
          };
          renderFlashPage(page);
        }).catch(function (e) { App.toast('⚠️ ' + e.message); });
        return;
      }

      var start = function () {
        // src=due — faqat bugun takrorlash kerak bo'lganlar
        var words = source ? source.words : (params.src === 'due' ? srsDue(lang, cat) : rangedWords(lang, cat));
        if (!words.length) {
          App.toast(params.src === 'due' ? 'Bugun takrorlanadigan so\'z yo\'q' : 'Filtrga mos so‘z yo‘q');
          leavePractice(source, lang, cat); return;
        }
        FC = {
          lang: lang, cat: cat, browseSource: source, src: params.src === 'due' ? 'due' : '', list: words.slice(), idx: 0, flipped: false,
          good: 0, bad: 0, mistakes: [], mode: 'l2', muted: ls('vocab_muted', '0') === '1',
          startedAt: Date.now(), logged: false
        };
        renderFlashPage(page);
      };
      if (source) start(); else withCategory(page, lang, cat, start);
    }
  });

  /* ---------- Takrorlash jadvali (SRS) ----------
     Bilgan so'z tobora uzoq oraliqda, bilmagani ertasiga qaytadan chiqadi.
     Holat localStorage'da (server bilan sinxron), schema o'zgarishi shart emas. */
  var SRS_KEY = 'vocab_srs_v1';
  var SRS_STEPS = [1, 3, 7, 16, 35, 90]; // kunlar

  function srsAll() {
    try { var v = JSON.parse(localStorage.getItem(SRS_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; }
    catch (e) { return {}; }
  }
  function srsSave(o) { try { localStorage.setItem(SRS_KEY, JSON.stringify(o)); } catch (e) {} }
  function srsKey(lang, cat, ru) { return lang + '::' + cat + '::' + ru; }
  function dayStr(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function addDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return dayStr(d); }

  /* Bitta so'zning SRS yozuvi — javobdan OLDINGI holati.
     "Orqaga" bosilganda aynan shu qaytariladi: aks holda noto'g'ri
     bosilgan javob keyingi takrorlash sanasini o'zgartirib qo'yardi
     va uni tiklashning iloji bo'lmasdi. */
  function srsSnapshot(lang, cat, ru) {
    if (!cat) return null;
    var rec = srsAll()[srsKey(lang, cat, ru)];
    return rec ? { n: rec.n, due: rec.due } : null;
  }
  function srsRestore(lang, cat, ru, rec) {
    if (!cat) return;
    var all = srsAll(), k = srsKey(lang, cat, ru);
    if (rec) all[k] = { n: rec.n, due: rec.due };
    else delete all[k];          // javobdan oldin umuman yozuv yo'q edi
    srsSave(all);
  }

  /* Javobdan keyin so'zning keyingi takrorlash sanasini yangilaydi */
  function srsUpdate(lang, cat, ru, known) {
    if (!cat) return;
    var all = srsAll();
    var k = srsKey(lang, cat, ru);
    var cur = all[k] || { n: 0 };
    var n = known ? Math.min((cur.n || 0) + 1, SRS_STEPS.length) : 0;
    all[k] = { n: n, due: addDays(known ? SRS_STEPS[n - 1] : 1) };
    srsSave(all);
  }

  /* Bugun takrorlash kerak bo'lgan so'zlar (hech ko'rilmaganlar ham kiradi) */
  function srsDue(lang, cat) {
    var all = srsAll(), today = dayStr(new Date());
    return rangedWords(lang, cat).filter(function (w) {
      var s = all[srsKey(lang, cat, w.ru)];
      return !s || !s.due || s.due <= today;
    });
  }

  /* Kategoriya bo'yicha o'zlashtirish darajasi (3+ marta to'g'ri = o'zlashtirilgan) */
  /* O'zlashtirish darajasi. IKKALA manba ham hisoblanadi:
       - SRS: 3+ marta to'g'ri javob berilgan (tizim o'zi qaror qiladi);
       - "O'rgandim": foydalanuvchi o'zi belgilagan.
     Ilgari faqat SRS sanalardi va 100 ta so'zni qo'lda belgilasangiz ham
     progress qatori qimirlamasdi — bu ikki xil "o'rganilgan" tushunchasi
     bir-birini ko'rmasligini bildirardi. */
  function srsProgress(lang, cat) {
    var all = srsAll(), words = V.data[cat] || [], learned = 0;
    var ws = window.WordState;
    words.forEach(function (w) {
      if (ws && ws.isMastered(w.ru)) { learned++; return; }
      var s = all[srsKey(lang, cat, w.ru)];
      if (s && s.n >= 3) learned++;
    });
    return { learned: learned, total: words.length };
  }

  /* ---------- Xatolar ustida ishlash ---------- */
  var MIS = { lang: 'english', list: [] };

  /* Flashcard qaysi manbadan ochilgan bo'lsa o'shanga qaytadi. Xatolar va
     saqlangan versiya — ikkalasi ham "Xatolar" sahifasidan keladi. */
  function isMistakeSrc(src) { return src === 'mistakes' || src === 'snapshot'; }

  function loadMistakes(lang) {
    return App.call('get_mistakes', null, { query: 'lang=' + lang }).then(function (j) {
      MIS.lang = lang;
      /* "O'rgandim" belgisi BU YERDA ham amal qiladi. Ilgari filtr yo'q
         edi: butunlay o'rganilgan deb belgilangan so'z Xatolar ro'yxatida
         turaverardi va u yerdan flashcard mashqiga tushardi — ya'ni
         "hech qayerda chiqmaydi" va'dasi buzilardi. */
      var raw = (j.mistakes || []).map(function (m) {
        return { ru: m.word_ru, uz: m.word_uz, cat: m.category };
      });
      MIS.list = window.WordState ? WordState.forPractice(raw) : raw;
      return MIS.list;
    });
  }

  App.view('vocab_mistakes', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english';
      var rightHtml =
        '<button class="icon-btn ghost" data-act="misVersions" data-arg=\'' + App.arg({ lang: lang }) + '\' ' +
        'aria-label="Versiyalar" title="Versiyalar"><span data-icon="clock" data-icon-size="18"></span></button>' +
        '<button class="icon-btn ghost" data-act="misDownload" data-arg=\'' + App.arg({ lang: lang }) + '\' ' +
        'aria-label=".md yuklab olish" title=".md yuklab olish"><span data-icon="download" data-icon-size="18"></span></button>';
      page.innerHTML = topbar('Xatolar', 'vocab', { lang: lang }, rightHtml) +
        '<div id="mis-body"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);
      loadMistakes(lang).then(function () { renderMistakes(page, lang); })
        .catch(function (e) {
          var b = App.el('mis-body'); if (b) b.innerHTML = App.empty({ icon: 'alert', title: 'Xatolik', text: e.message });
        });
    }
  });

  /* ---------- .md yuklab olish + GitHub'dagi kabi versiya tarixi ----------
     Har "yuklab olish" bosilganda: (1) joriy ro'yxat .md fayl qilib beriladi,
     (2) AYNI shu ro'yxat serverga versiya sifatida saqlanadi. So'z keyinroq
     "o'rgandim" deb o'chirilsa ham, eski versiyada saqlanib qoladi — GitHub
     commit kabi, istalgan eski versiyani ochib o'sha so'zlar bilan yana
     mashq qilish mumkin. */
  function misLabel(lang) { return lang === 'russian' ? 'Rus tili' : 'Ingliz tili'; }

  function mistakesToMd(list, lang, whenLabel) {
    var byCat = {};
    list.forEach(function (w) { (byCat[w.cat] = byCat[w.cat] || []).push(w); });
    var lines = ['# Xato so\'zlar — ' + misLabel(lang), '',
      '_' + whenLabel + ' · ' + list.length + ' ta so\'z_', ''];
    Object.keys(byCat).forEach(function (cat) {
      lines.push('## ' + cat, '');
      byCat[cat].forEach(function (w) { lines.push('- **' + w.ru + '** — ' + w.uz); });
      lines.push('');
    });
    return lines.join('\n');
  }

  App.actions.misDownload = function (a) {
    var lang = a.lang;
    loadMistakes(lang).then(function (list) {
      if (!list.length) { App.toast('⚠️ Xato so\'z yo\'q'); return; }
      var today = new Date();
      var dateLabel = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
      App.download('Xatolar — ' + misLabel(lang) + ' (' + dateLabel + ').md', mistakesToMd(list, lang, dateLabel));
      App.call('save_mistake_snapshot', { lang: lang })
        .then(function () { App.toast('✅ Yuklandi va versiya sifatida saqlandi'); })
        .catch(function (e) { App.toast('⚠️ Yuklandi, lekin versiya saqlanmadi: ' + e.message); });
    }).catch(function (e) { App.toast('⚠️ ' + e.message); });
  };

  function fmtSnapDate(iso) {
    // "2026-08-10 14:32:05" -> "10-avg, 14:32"
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return iso || '';
    var mon = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
    return (+m[3]) + '-' + mon[(+m[2]) - 1] + ', ' + m[4] + ':' + m[5];
  }

  App.actions.misVersions = function (a) {
    var lang = a.lang;
    var SHEET = App.sheet('<div id="mis-ver-body"><div class="load-wrap"><div class="spinner"></div></div></div>',
      { title: 'Versiyalar — ' + misLabel(lang) });

    function draw() {
      App.call('list_mistake_snapshots', null, { query: 'lang=' + lang }).then(function (j) {
        var body = SHEET.querySelector('#mis-ver-body'); if (!body) return;
        var snaps = j.snapshots || [];
        if (!snaps.length) {
          body.innerHTML = App.empty({
            icon: 'clock', title: 'Versiya yo\'q',
            text: '"Xatolar" ro\'yxatini birinchi marta yuklab olganingizda shu yerda versiya paydo bo\'ladi.'
          });
          App.icons(body); return;
        }
        body.innerHTML = snaps.map(function (v) {
          return '<div class="list-row">' +
            '<button class="li-main" style="background:none;border:none;text-align:left;padding:0" ' +
            'data-act="misVersionOpen" data-arg=\'' + App.arg({ lang: lang, id: v.id }) + '\'>' +
            '<div class="li-title">' + fmtSnapDate(v.created_at) + '</div>' +
            '<div class="li-sub">' + v.word_count + ' ta so\'z</div></button>' +
            '<button class="icon-btn ghost" style="width:32px;height:32px;color:var(--danger)" ' +
            'data-act="misVersionDelete" data-arg=\'' + App.arg({ lang: lang, id: v.id }) + '\' title="O\'chirish">' +
            '<span data-icon="trash" data-icon-size="15"></span></button></div>';
        }).join('');
        App.icons(body);
      });
    }
    draw();
    SHEET._misVerRedraw = draw;
  };

  App.actions.misVersionDelete = function (a) {
    App.confirm('Bu versiya butunlay o\'chiriladi.', function () {
      App.call('delete_mistake_snapshot', { id: a.id }).then(function () {
        App.toast('✅ O\'chirildi');
        if (App._sheet && App._sheet.sh._misVerRedraw) App._sheet.sh._misVerRedraw();
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    }, { danger: true, yes: 'O\'chirish' });
  };

  App.actions.misVersionOpen = function (a) {
    var lang = a.lang, id = a.id;
    var SHEET = App.sheet('<div id="mis-vo-body"><div class="load-wrap"><div class="spinner"></div></div></div>',
      { title: 'Versiya' });
    App.call('get_mistake_snapshot', null, { query: 'id=' + encodeURIComponent(id) }).then(function (j) {
      var body = SHEET.querySelector('#mis-vo-body'); if (!body) return;
      var words = j.words || [];
      var dateLabel = fmtSnapDate(j.created_at);
      body.innerHTML =
        '<p class="muted" style="font-size:13px;margin:-6px 0 12px">' + dateLabel + ' · ' + words.length + ' ta so\'z</p>' +
        '<button class="btn" id="mis-vo-play" style="margin-bottom:8px">' +
        '<span data-icon="refresh" data-icon-size="16"></span>Flashcard bilan mashq qilish</button>' +
        '<button class="btn sec" id="mis-vo-dl" style="margin-bottom:16px">' +
        '<span data-icon="download" data-icon-size="16"></span>.md qilib yuklab olish</button>' +
        words.map(function (w) {
          return '<div class="list-row"><div class="li-main"><div class="li-title">' + App.esc(w.ru) + '</div>' +
            '<div class="li-sub">' + App.esc(w.uz) + ' · <span class="muted">' + App.esc(w.cat) + '</span></div></div></div>';
        }).join('');
      App.icons(body);
      body.querySelector('#mis-vo-play').onclick = function () {
        App.closeSheet();
        App.go('vocab_flash', { lang: lang, src: 'snapshot', id: id });
      };
      body.querySelector('#mis-vo-dl').onclick = function () {
        App.download('Xatolar — ' + misLabel(lang) + ' (' + dateLabel + ').md', mistakesToMd(words, lang, dateLabel));
      };
    }).catch(function (e) {
      var body = SHEET.querySelector('#mis-vo-body');
      if (body) body.innerHTML = App.empty({ icon: 'alert', title: 'Xatolik', text: e.message });
    });
  };

  function renderMistakes(page, lang) {
    var box = App.el('mis-body'); if (!box) return;
    if (!MIS.list.length) {
      box.innerHTML = App.empty({
        icon: 'trophy', title: 'Xato so\'z yo\'q',
        text: 'Mashqlarda "Bilmadim" degan so\'zlaringiz shu yerda to\'planadi.'
      });
      App.icons(box);
      return;
    }
    box.innerHTML =
      '<p class="muted" style="font-size:13px;margin:-6px 0 12px" id="mis-count">' + MIS.list.length + ' ta so\'z ustida ishlash kerak</p>' +
      '<button class="btn" data-act="go" data-arg=\'' + App.arg({ v: 'vocab_flash', p: { lang: lang, src: 'mistakes' } }) + '\' style="margin-bottom:16px">' +
      '<span data-icon="refresh" data-icon-size="16"></span>Flashcard bilan mashq qilish</button>' +
      '<p class="muted" style="font-size:11.5px;margin:0 0 10px">So\'zga bosing — o\'qib beradi. O\'rgangan bo\'lsangiz ✓ tugmasini bosing.</p>' +
      '<div id="mis-list"></div>';
    var list = App.el('mis-list');
    list.innerHTML = MIS.list.map(function (w, i) {
      return '<div class="list-row mis-item" data-i="' + i + '">' +
        '<div class="li-main" style="cursor:pointer"><div class="li-title">' + App.esc(w.ru) + '</div>' +
        '<div class="li-sub">' + App.esc(w.uz) + ' · <span class="muted">' + App.esc(w.cat) + '</span></div></div>' +
        '<button class="icon-btn ghost mis-ok" style="width:32px;height:32px;color:var(--success)" title="O\'rgandim">' +
        '<span data-icon="check" data-icon-size="17"></span></button></div>';
    }).join('');
    App.icons(list);
    list.querySelectorAll('.mis-item').forEach(function (el) {
      var w = MIS.list[+el.getAttribute('data-i')];
      el.querySelector('.li-main').onclick = function () { speakWord(w.ru, lang); };
      el.querySelector('.mis-ok').onclick = function () {
        el.style.transition = 'opacity .25s ease, transform .25s ease';
        el.style.opacity = '0'; el.style.transform = 'translateX(60px)';
        App.call('remove_mistake', { lang: lang, category: w.cat, ru: w.ru }).catch(function () {});
        setTimeout(function () {
          el.remove();
          MIS.list = MIS.list.filter(function (x) { return !(x.ru === w.ru && x.cat === w.cat); });
          var c = App.el('mis-count');
          if (!MIS.list.length) renderMistakes(page, lang);
          else if (c) c.textContent = MIS.list.length + ' ta so\'z ustida ishlash kerak';
        }, 260);
      };
    });
  }

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }

  var FLASH_AUTO_TIMES = [1, 2, 3, 5, 8, 10];

  function flashAutoSelect(side, label, fallback) {
    var id = 'fc-auto-' + side;
    var stored = Number(ls(id, fallback));
    var selected = FLASH_AUTO_TIMES.includes(stored) ? stored : fallback;
    return '<label class="fc-auto-time"><span>' + label + '</span><select id="' + id +
      '" aria-label="' + label + ' vaqti">' + FLASH_AUTO_TIMES.map(function (seconds) {
        return '<option value="' + seconds + '"' + (seconds === selected ? ' selected' : '') + '>' +
          seconds + ' s</option>';
      }).join('') + '</select></label>';
  }

  function stopFlashAutoTimer(session) {
    clearTimeout(session.autoTimer);
    if (session.autoAnimation) {
      session.autoAnimation.cancel();
      session.autoAnimation = null;
    }
  }

  function scheduleFlashAuto(page) {
    var session = FC;
    stopFlashAutoTimer(session);
    var card = App.el('fc-card');
    var count = App.el('fc-auto-seconds');
    if (!count || !card) return;
    var running = session.auto && !session.advancing;
    count.hidden = !running;
    if (!running) return;

    var answering = session.flipped;
    var duration = Number(App.el(answering ? 'fc-auto-answer' : 'fc-auto-question').value) * 1000;
    var deadline = performance.now() + duration;
    var meter = App.el('fc-auto-meter');
    meter.dataset.phase = answering ? 'answer' : 'question';
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion) {
      session.autoAnimation = meter.animate(
        [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], duration
      );
    }

    function tick() {
      if (FC !== session || !card.isConnected) {
        stopFlashAutoTimer(session);
        return;
      }
      var remaining = deadline - performance.now();
      if (remaining <= 0) {
        if (answering) swipe(page, null);
        else flipCard(page);
        return;
      }
      var seconds = Math.ceil(remaining / 1000);
      count.textContent = seconds + ' s';
      if (reducedMotion) meter.style.setProperty('--fc-auto-fraction', seconds * 1000 / duration);
      session.autoTimer = setTimeout(tick, remaining - (seconds - 1) * 1000);
    }
    tick();
  }

  /* Topbar bilan bottom-nav orasidagi haqiqiy bo'sh joyni o'lchab, #fc-body'ga beradi —
     shu orqali karta (flex:1) na kesilib qoladi, na ortiqcha bo'sh joy qoldiradi. */
  function fitFlashLayout(page) {
    var body = App.el('fc-body'), topbar = page.querySelector('.topbar');
    if (!body || !topbar) return;
    var nav = document.querySelector('.botnav');
    var top = topbar.getBoundingClientRect().bottom;
    var navVisible = nav && getComputedStyle(nav).display !== 'none';
    var bottom = navVisible ? nav.getBoundingClientRect().top : window.innerHeight;
    var avail = bottom - top - 24;
    body.style.height = Math.max(avail, 390) + 'px';
  }

  function renderFlashPage(page) {
    var l = LABEL[FC.lang];
    page.innerHTML =
      '<div class="topbar" style="margin:-16px -15px 12px">' +
      '<button class="icon-btn ghost" data-act="go" data-arg=\'' +
      (isMistakeSrc(FC.src)
        ? App.arg({ v: 'vocab_mistakes', p: { lang: FC.lang } })
        : App.arg(practiceBack(FC.browseSource, FC.lang, FC.cat))) +
      '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
      '<h1>' + (FC.src === 'snapshot' ? 'Saqlangan versiya'
        : FC.src === 'mistakes' ? 'Xatolar' : FC.src === 'due' ? 'Takrorlash' : 'Flashcardlar') + '</h1>' +
      '<button class="icon-btn ghost" id="fc-mis-btn" style="margin-left:auto" aria-label="Xato qilganlar ro\'yxati" title="Xato qilganlar ro\'yxati"><span data-icon="list" data-icon-size="18"></span></button>' +
      '<button class="icon-btn ghost" id="fc-mute" aria-label="Avtomatik ovoz" aria-pressed="' + !FC.muted + '" style="margin-left:4px"><span data-icon="volume" data-icon-size="18"></span></button>' +
      finishBtnHtml('vocabFlashFinish').replace('margin-left:auto', 'margin-left:4px') + '</div>' +

      '<div id="fc-body" class="fc-session">' +
      '<div class="between" style="margin-bottom:8px">' +
      /* STANDART yo'nalish — "O'zbek tili -> chet tili": o'zbekcha
         ma'noni ko'rib, chet tilidagi so'zni ESLASH kerak bo'ladi.
         Teskarisi (chet tilidagi so'zni ko'rib tarjimasini tanish)
         ancha oson va yodlashga kamroq foyda beradi. Shuning uchun u
         birinchi va oldindan tanlangan. */
      '<div class="seg" id="fc-mode" style="flex:1">' +
      '<button class="' + (FC.mode === 'l2' ? 'active' : '') + '" data-m="l2">' + l.side2 + ' → ' + l.side1 + '</button>' +
      '<button class="' + (FC.mode === 'l1' ? 'active' : '') + '" data-m="l1">' + l.side1 + ' → ' + l.side2 + '</button>' +
      '</div>' +
      '</div>' +
      '<div class="fc-status">' +
      '<span id="fc-idx"></span>' +
      '<span class="fc-tally fc-tally-good">Bildim <b id="fc-good">' + FC.good + '</b></span>' +
      '<button type="button" class="fc-tally fc-tally-bad" id="fc-bad-box" title="Xato qilganlarni ko‘rish">Bilmadim <b id="fc-bad">' + FC.bad + '</b></button>' +
      '</div>' +
      '<progress class="fc-progress" id="fc-progress" max="' + FC.list.length + '" value="0" aria-label="Ko‘rib chiqilgan kartalar"></progress>' +

      '<div class="fc-wrap" id="fc-card-wrap">' +
      '<div class="fc-card" id="fc-card" role="button" tabindex="0" aria-pressed="false"><div class="fc-inner" id="fc-inner">' +
      '<div class="fc-face fc-front" aria-hidden="false"><div class="fc-face-content">' +
        '<span class="fc-lbl" id="fc-lbl-f"></span><span class="fc-word" id="fc-word-f"></span>' +
        '<span class="fc-pron" id="fc-pron-f"></span></div></div>' +
      '<div class="fc-face fc-back" aria-hidden="true"><div class="fc-face-content">' +
        '<span class="fc-lbl" id="fc-lbl-b"></span><span class="fc-word" id="fc-word-b"></span>' +
        '<span class="fc-pron" id="fc-pron-b"></span><div class="fc-extra" id="fc-extra" hidden></div></div></div>' +
      '</div></div>' +
      '</div>' +
      '<div class="fc-undo-row">' +
      '<button type="button" class="fc-undo fc-speak" id="fc-speak" aria-label="Qayta eshitish" title="Qayta eshitish"><span data-icon="volume" data-icon-size="19"></span></button>' +
      '<div class="fc-auto-controls" role="group" aria-label="Avtomatik o‘tkazish">' +
      '<button type="button" class="btn sec fc-auto-toggle" id="fc-auto" aria-label="Auto" aria-pressed="false">' +
      'Auto<span id="fc-auto-seconds" class="fc-auto-seconds" aria-hidden="true" hidden></span>' +
      '<span id="fc-auto-meter" class="fc-auto-meter" aria-hidden="true"></span></button>' +
      flashAutoSelect('question', 'Savol', 3) + flashAutoSelect('answer', 'Javob', 2) + '</div>' +
      '<button class="fc-undo" id="fc-undo" aria-label="Bitta orqaga" title="Bitta orqaga qaytarish" disabled>' +
      '<span data-icon="undo" data-icon-size="19"></span></button>' +
      '</div>' +

      '<div class="btn-row fc-grade">' +
      '<button class="btn" id="fc-bad-btn"><span data-icon="x" data-icon-size="17"></span>Bilmadim</button>' +
      '<button class="btn" id="fc-good-btn"><span data-icon="check" data-icon-size="17"></span>Bildim</button>' +
      '</div>' +
      '</div>';
    App.icons(page);
    fitFlashLayout(page);
    requestAnimationFrame(function () { fitFlashLayout(page); });
    if (!page._fcResizeBound) {
      page._fcResizeBound = true;
      window.addEventListener('resize', function () { if (App.el('fc-body')) fitFlashLayout(page); });
    }

    page.querySelectorAll('#fc-mode button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.m === FC.mode));
      b.onclick = function () {
        if (FC.advancing || FC.mode === b.dataset.m) return;
        FC.mode = b.dataset.m;
        page.querySelectorAll('#fc-mode button').forEach(function (x) {
          x.classList.toggle('active', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        });
        renderCard(page);
      };
    });
    App.el('fc-mis-btn').onclick = function () { openFcMistakesSheet(); };
    App.el('fc-bad-box').onclick = function () { openFcMistakesSheet(); };
    App.el('fc-mute').onclick = function () {
      FC.muted = !FC.muted;
      this.setAttribute('aria-pressed', String(!FC.muted));
      try { localStorage.setItem('vocab_muted', FC.muted ? '1' : '0'); } catch (_) {}
      if (FC.muted) stopVocabSpeech();
      else if (!FC.advancing) speakSide();
    };
    App.el('fc-auto').onclick = function () {
      FC.auto = !FC.auto;
      this.setAttribute('aria-pressed', String(FC.auto));
      scheduleFlashAuto(page);
    };
    page.querySelectorAll('.fc-auto-time select').forEach(function (select) {
      select.onchange = function () {
        try { localStorage.setItem(select.id, select.value); } catch (_) {}
        if ((select.id === 'fc-auto-answer') === FC.flipped) scheduleFlashAuto(page);
      };
    });
    App.el('fc-card').onkeydown = function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) flipCard(page);
    };
    App.el('fc-speak').onclick = function () { if (!FC.advancing) speakSide(true); };
    App.el('fc-good-btn').onclick = function () { swipe(page, true); };
    App.el('fc-bad-btn').onclick = function () { swipe(page, false); };
    App.el('fc-undo').onclick = function () { undoFlash(page); };
    initSwipeDrag(page);

    renderCard(page);
    syncUndoBtn();
  }

  function currentWord() { return FC.list[FC.idx]; }

  function renderCard(page) {
    if (FC.idx >= FC.list.length) { showFlashResult(page); return; }
    var l = LABEL[FC.lang];
    var w = currentWord();
    var isL1 = FC.mode === 'l1';
    var card = App.el('fc-card'), inner = App.el('fc-inner');
    card.style.transition = 'none'; inner.style.transition = 'none';
    card.style.transform = 'translate(0,0) rotate(0deg)';
    card.classList.remove('flipped');
    void card.offsetWidth;
    inner.style.transition = ''; card.style.transition = '';
    FC.flipped = false;

    App.el('fc-lbl-f').textContent = isL1 ? l.side1 : l.side2;
    App.el('fc-word-f').textContent = isL1 ? w.ru : w.uz;
    App.el('fc-lbl-b').textContent = isL1 ? l.side2 : l.side1;
    App.el('fc-word-b').textContent = isL1 ? w.uz : w.ru;
    App.el('fc-idx').textContent = 'Karta ' + (FC.idx + 1) + ' / ' + FC.list.length;
    App.el('fc-progress').value = FC.idx;
    App.el('fc-pron-f').textContent = isL1 ? w.pronunciation || '' : '';
    App.el('fc-pron-b').textContent = isL1 ? '' : w.pronunciation || '';

    renderFcExtra(w);
    syncFlashFace();
    speakSide();
    scheduleFlashAuto(page);
  }

  /* Orqa tomondagi qo'shimcha panel. "Eslab qolish" ATAYLAB birinchi va
     eng ko'zga tashlanadigan — mashqning butun ma'nosi shu yordamda.
     Qolganlari (turkum/sinonim/antonim/shakllar/birikma) bo'lsa qo'shiladi,
     bo'lmasa panelning o'zi ko'rinmaydi (bo'sh joy qoldirmaslik uchun). */
  function renderFcExtra(w) {
    var el = App.el('fc-extra');
    var rows = [];
    if (w.mnemonic) {
      rows.push('<div class="fc-mnemonic"><span data-icon="bulb" data-icon-size="14"></span>' +
        App.esc(w.mnemonic) + '</div>');
    }
    var tags = [];
    if (w.partOfSpeech) tags.push(App.esc(w.partOfSpeech));
    if (w.forms) tags.push(App.esc(w.forms));
    if (tags.length) rows.push('<div class="fc-tags">' + tags.join(' · ') + '</div>');

    if (w.synonyms) rows.push('<div class="fc-extra-row"><b>Sinonim:</b> ' + App.esc(w.synonyms) + '</div>');
    if (w.antonyms) rows.push('<div class="fc-extra-row"><b>Antonim:</b> ' + App.esc(w.antonyms) + '</div>');
    if (w.collocations) rows.push('<div class="fc-extra-row"><b>Birikma:</b> ' + App.esc(w.collocations) + '</div>');

    if (!rows.length) { el.innerHTML = ''; el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = rows.join('');
    App.icons(el);
  }

  function speakSide(manual) {
    if (FC.muted && !manual) return;
    if (FC.idx >= FC.list.length) return;
    var l = LABEL[FC.lang], w = currentWord(), isL1 = FC.mode === 'l1';
    var text, ttsLang;
    if (!FC.flipped) { text = isL1 ? w.ru : w.uz; ttsLang = isL1 ? l.tts1 : l.tts2; }
    else { text = isL1 ? w.uz : w.ru; ttsLang = isL1 ? l.tts2 : l.tts1; }
    if (window.TTS) window.TTS.speak(text, { lang: ttsLang, rate: 0.9 });
  }

  function syncFlashFace() {
    var card = App.el('fc-card');
    card.classList.toggle('flipped', FC.flipped);
    card.querySelector('.fc-front').setAttribute('aria-hidden', String(FC.flipped));
    card.querySelector('.fc-back').setAttribute('aria-hidden', String(!FC.flipped));
    card.setAttribute('aria-pressed', String(FC.flipped));
  }

  function flipCard(page) {
    if (FC.advancing) return;
    FC.flipped = !FC.flipped;
    syncFlashFace();
    if (FC.muted) stopVocabSpeech();
    else speakSide();
    scheduleFlashAuto(page);
  }

  function swipe(page, known) {
    if (FC.advancing || FC.idx >= FC.list.length) return;
    var session = FC;
    session.advancing = true;
    stopFlashAutoTimer(session);
    stopVocabSpeech();
    var card = App.el('fc-card');
    // Avtomatik o'tilgan karta baholanmaydi va takrorlash sanasini o'zgartirmaydi.
    if (known === null) {
      session.history = session.history || [];
      session.history.push({ idx: session.idx, known: null });
      session.idx++;
      session.advancing = false;
      renderCard(page);
      syncUndoBtn();
      return;
    }
    var endX = known ? window.innerWidth : -window.innerWidth;
    card.style.transition = 'transform .35s ease';
    card.style.transform = 'translateX(' + endX + 'px) rotate(' + (endX * 0.05) + 'deg)';
    var w = currentWord();
    // Xatolar rejimida har bir so'z o'z kategoriyasini olib yuradi (turli jildlardan yig'ilgan).
    var cat = w.cat || FC.cat;
    /* Javobdan OLDINGI holatni saqlab qo'yamiz — "Orqaga" tugmasi shuni
       tiklaydi. Faqat raqamni kamaytirish yetarli emas: SRS sanasi ham
       o'zgargan bo'ladi. */
    FC.history = FC.history || [];
    FC.history.push({
      idx: FC.idx, known: known, ru: w.ru, cat: cat,
      srs: srsSnapshot(FC.lang, cat, w.ru)
    });
    srsUpdate(FC.lang, cat, w.ru, known);
    if (known) {
      FC.good++;
      if (cat) App.call('remove_mistake', { lang: FC.lang, category: cat, ru: w.ru }).catch(function () {});
    } else {
      FC.bad++; FC.mistakes.push(w);
      if (cat) App.call('add_mistake', { lang: FC.lang, category: cat, ru: w.ru, uz: w.uz }).catch(function () {});
    }
    App.el('fc-good').textContent = FC.good;
    App.el('fc-bad').textContent = FC.bad;
    setTimeout(function () {
      session.advancing = false;
      session.idx++;
      if (FC !== session || App.el('fc-card') !== card) return;
      renderCard(page);
      syncUndoBtn();
    }, 260);
  }

  /* ---------- Bitta javobni orqaga qaytarish ----------
     Noto'g'ri tugma bosilib ketishi oddiy hol — ilgari uni tuzatishning
     yo'li YO'Q edi, mashqni boshidan boshlashdan boshqa.

     Uch narsa tiklanadi: karta raqami, hisob va SRS sanasi.

     Server tomonidagi "xatolar ro'yxati" bilan ehtiyot bo'lamiz:
       · "Bilmadim" qaytarilsa — biz qo'shgan xato olib tashlanadi;
       · "Bildim" qaytarilsa — xato QAYTA QO'SHILMAYDI. Aks holda odam
         hech qachon xato qilmagan so'z "xato" bo'lib qolardi.
     Ikkala holatda ham foydalanuvchi o'sha kartaga QAYTA javob beradi,
     va o'sha javob ro'yxatni to'g'ri holatga keltiradi. */
  function undoFlash(page) {
    if (FC.advancing) return;
    var h = FC.history && FC.history.length ? FC.history.pop() : null;
    if (!h) { App.toast('Orqaga qaytariladigan javob yo\'q'); return; }

    if (h.known !== null) srsRestore(FC.lang, h.cat, h.ru, h.srs);

    if (h.known) {
      FC.good = Math.max(0, FC.good - 1);
    } else if (h.known === false) {
      FC.bad = Math.max(0, FC.bad - 1);
      /* Oxirgi qo'shilgani aynan shu so'z bo'lsa — olib tashlaymiz. */
      if (FC.mistakes.length && FC.mistakes[FC.mistakes.length - 1].ru === h.ru) FC.mistakes.pop();
      App.call('remove_mistake', { lang: FC.lang, category: h.cat, ru: h.ru }).catch(function () {});
    }

    FC.idx = h.idx;
    /* Natija ekrani ochilgan bo'lsa — sahifani qaytadan tiklaymiz. */
    if (!App.el('fc-card')) { renderFlashPage(page); return; }
    App.el('fc-good').textContent = FC.good;
    App.el('fc-bad').textContent = FC.bad;
    renderCard(page);
    syncUndoBtn();
  }

  /* Tugma faqat qaytariladigan javob bo'lganda ishlaydi. */
  function syncUndoBtn() {
    var b = App.el('fc-undo');
    if (!b) return;
    var on = !!(FC.history && FC.history.length);
    b.disabled = !on;
    b.setAttribute('aria-disabled', on ? 'false' : 'true');
  }

  function initSwipeDrag(page) {
    var card = App.el('fc-card');
    var startX = 0, dx = 0, pointer = null, moved = false;
    card.onpointerdown = function (event) {
      if (FC.advancing || pointer !== null || event.button !== 0) return;
      pointer = event.pointerId;
      startX = event.clientX;
      dx = 0;
      moved = false;
      card.setPointerCapture(pointer);
      card.style.transition = 'none';
    };
    card.onpointermove = function (event) {
      if (pointer !== event.pointerId) return;
      dx = event.clientX - startX;
      moved = moved || Math.abs(dx) > 10;
      card.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx * 0.05) + 'deg)';
    };
    function end(event, cancelled) {
      if (pointer !== event.pointerId) return;
      pointer = null;
      card.style.transition = 'transform .3s ease';
      card.style.transform = '';
      if (cancelled || FC.advancing) return;
      if (Math.abs(dx) > 80) swipe(page, dx > 0);
      else if (!moved) flipCard(page);
    }
    card.onpointerup = function (event) { end(event, false); };
    card.onpointercancel = card.onlostpointercapture = function (event) { end(event, true); };
  }

  function uniqueFcMistakes() {
    var list = (FC && FC.mistakes) ? FC.mistakes : [];
    var seen = {};
    var out = [];
    list.forEach(function (w) {
      var cat = w.cat || FC.cat || 'Xatolar';
      var key = cat + '::' + w.ru;
      if (seen[key]) return;
      seen[key] = true;
      out.push({ ru: w.ru, uz: w.uz, cat: cat });
    });
    return out;
  }

  function mistakesToTxt(list, lang, titleLabel) {
    var byCat = {};
    list.forEach(function (w) {
      var c = w.cat || 'Umumiy';
      (byCat[c] = byCat[c] || []).push(w);
    });
    var lines = [
      'Xato qilingan so\'zlar — ' + misLabel(lang) + (titleLabel ? ' (' + titleLabel + ')' : ''),
      'Jami: ' + list.length + ' ta so\'z',
      '========================================',
      ''
    ];
    Object.keys(byCat).forEach(function (cat) {
      lines.push('[' + cat + ']');
      byCat[cat].forEach(function (w, idx) {
        lines.push((idx + 1) + '. ' + w.ru + ' — ' + w.uz);
      });
      lines.push('');
    });
    return lines.join('\n');
  }

  function fcMistakesFileMeta() {
    var words = uniqueFcMistakes();
    var today = new Date();
    var dateLabel = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
    var timeLabel = ('0' + today.getHours()).slice(-2) + ':' + ('0' + today.getMinutes()).slice(-2);
    var catName = FC.cat || (FC.src === 'mistakes' ? 'Xatolar' : 'Flashcard');
    var filename = 'Xatolar — ' + misLabel(FC.lang) + ' (' + dateLabel + ').txt';
    var text = mistakesToTxt(words, FC.lang, catName + ', ' + dateLabel + ' ' + timeLabel);
    return { words: words, filename: filename, text: text, dateLabel: dateLabel };
  }

  function downloadFcMistakesToDevice() {
    var meta = fcMistakesFileMeta();
    if (!meta.words.length) { App.toast('⚠️ Xato qilingan so\'z yo\'q'); return; }
    App.download(meta.filename, meta.text, 'text/plain');
    App.toast('✅ Qurilmaga yuklandi');
  }

  function sendFcMistakesToTelegram(btn) {
    var meta = fcMistakesFileMeta();
    if (!meta.words.length) { App.toast('⚠️ Xato qilingan so\'z yo\'q'); return; }
    var origHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Yuborilmoqda...'; }
    var caption = '📝 Flashcard xatolari (' + misLabel(FC.lang) + ') · ' + meta.words.length + ' ta so\'z';
    App.call('boost_send_document', {
      filename: meta.filename,
      content: meta.text,
      caption: caption
    }).then(function () {
      App.toast('✅ Boostday orqali Telegramga yuborildi');
    }).catch(function (e) {
      App.toast('⚠️ ' + (e && e.message ? e.message : 'Yuborib bo\'lmadi'));
    }).finally(function () {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHtml;
        App.icons(btn);
      }
    });
  }

  function openFcMistakesSheet() {
    var meta = fcMistakesFileMeta();
    var words = meta.words;
    if (!words.length) {
      var emptySh = App.sheet(
        App.empty({ icon: 'trophy', title: 'Xato so\'z yo\'q', text: 'Bu sessiyada hali "Bilmadim" bosilmagan.' }),
        { title: 'Xato qilganlar' }
      );
      App.icons(emptySh);
      return;
    }
    var html =
      '<p class="muted" style="font-size:13px;margin:-4px 0 12px">' + words.length + ' ta so\'zda xato qilindi. Ustiga bossangiz o\'qib beradi.</p>' +
      '<div class="btn-row" style="margin:0 0 14px">' +
      '<button class="btn sec" id="fc-mis-dl-dev"><span data-icon="download" data-icon-size="16"></span>Qurilmaga (.txt)</button>' +
      '<button class="btn" id="fc-mis-dl-tg"><span data-icon="message" data-icon-size="16"></span>Telegramga (.txt)</button>' +
      '</div>' +
      '<div id="fc-mis-sheet-list">' +
      words.map(function (w, i) {
        return '<div class="list-row fc-mis-row" data-i="' + i + '" style="cursor:pointer">' +
          '<div class="li-main"><div class="li-title">' + App.esc(w.ru) + '</div>' +
          '<div class="li-sub">' + App.esc(w.uz) + ' · <span class="muted">' + App.esc(w.cat) + '</span></div></div>' +
          '<span data-icon="volume" data-icon-size="16" style="color:var(--hint)"></span></div>';
      }).join('') +
      '</div>';
    var sh = App.sheet(html, { title: 'Xato qilganlar (' + words.length + ')' });
    App.icons(sh);
    sh.querySelector('#fc-mis-dl-dev').onclick = function () { downloadFcMistakesToDevice(); };
    var tgBtn = sh.querySelector('#fc-mis-dl-tg');
    tgBtn.onclick = function () { sendFcMistakesToTelegram(tgBtn); };
    sh.querySelectorAll('.fc-mis-row').forEach(function (row) {
      var w = words[+row.getAttribute('data-i')];
      row.onclick = function () { speakWord(w.ru, FC.lang); };
    });
  }

  function showFlashResult(page) {
    FC.auto = false;
    stopFlashAutoTimer(FC);
    var total = FC.good + FC.bad;
    var autoCount = FC.idx - total;
    var pct = total ? Math.round((FC.good / total) * 100) + '%' : '—';
    var misWords = uniqueFcMistakes();
    page.innerHTML =
      '<div style="text-align:center;padding-top:8px">' +
      '<div class="res-circle"><span>' + pct + '</span></div>' +
      '<h2 style="margin:0 0 22px">Sessiya tugadi</h2>' +
      '<div class="stat-strip" style="max-width:280px;margin:0 auto 26px">' +
      '<div class="s"><div class="n" style="color:var(--success)">' + FC.good + '</div><div class="l">Bildim</div></div>' +
      '<div class="s"><div class="n" style="color:var(--danger)">' + FC.bad + '</div><div class="l">Bilmadim</div></div>' +
      '<div class="s"><div class="n">' + FC.idx + '</div><div class="l">Jami</div></div>' +
      '</div>' +
      (autoCount ? '<p class="muted">' + autoCount + ' ta avtomatik o‘tdi</p>' : '') +
      (misWords.length
        ? '<button class="btn" id="fc-retry">⚠ Bilmagan (' + misWords.length + ') so\'zlarni qaytarish</button>' +
          '<button class="btn sec" style="margin-top:10px" id="fc-show-mistakes">' +
          '<span data-icon="list" data-icon-size="16"></span>Xato qilganlar ro\'yxatini ko\'rish (' + misWords.length + ')</button>' +
          '<div class="btn-row" style="margin-top:10px">' +
          '<button class="btn sec" id="fc-dl-device"><span data-icon="download" data-icon-size="16"></span>Qurilmaga (.txt)</button>' +
          '<button class="btn sec" id="fc-dl-telegram"><span data-icon="message" data-icon-size="16"></span>Telegramga (.txt)</button>' +
          '</div>'
        : autoCount ? '' : '<p class="muted">Barchasini bildingiz! 🎉</p>') +
      '<button class="btn ' + (misWords.length ? 'ghost' : '') + '" style="margin-top:10px" id="fc-finish">Tugatish</button>' +
      '</div>';
    App.icons(page);
    if (total > 0 && !FC.logged) {
      if (window.Activity) Activity.mark();
      App.call('log_activity', {
        section: 'vocab', object: FC.browseSource?.title || FC.cat || 'Xatolar', amount: total, unit: 'so\'z',
        duration: FC.startedAt ? Math.round((Date.now() - FC.startedAt) / 1000) : null,
        meta: { lang: FC.lang, good: FC.good, bad: FC.bad, mode: 'flashcard' }
      }).catch(function () {});
      FC.logged = true;
    }
    var retry = App.el('fc-retry');
    if (retry) retry.onclick = function () {
      var mistakes = FC.mistakes;
      FC.list = mistakes; FC.idx = 0; FC.good = 0; FC.bad = 0; FC.mistakes = []; FC.logged = false;
      FC.history = []; FC.startedAt = Date.now();
      renderFlashPage(page);
    };
    var showMis = App.el('fc-show-mistakes');
    if (showMis) showMis.onclick = function () { openFcMistakesSheet(); };
    var dlDev = App.el('fc-dl-device');
    if (dlDev) dlDev.onclick = function () { downloadFcMistakesToDevice(); };
    var dlTg = App.el('fc-dl-telegram');
    if (dlTg) dlTg.onclick = function () { sendFcMistakesToTelegram(dlTg); };
    App.el('fc-finish').onclick = function () {
      if (isMistakeSrc(FC.src)) App.go('vocab_mistakes', { lang: FC.lang });
      else leavePractice(FC.browseSource, FC.lang, FC.cat);
    };
  }

  /* Topbardagi "Tugatish" — sessiya oxirigacha bormasdan chiqib ketish
     (hozirgacha ko'rilgan kartalar hisobga olinadi). */
  App.actions.vocabFlashFinish = function () {
    stopFlashAutoTimer(FC);
    if (!FC.logged) {
      logVocabProgress(FC.lang, FC.browseSource?.title || FC.cat || 'Xatolar', FC.good + FC.bad, 'flashcard', FC.startedAt, { good: FC.good, bad: FC.bad });
      FC.logged = true;
    }
    if (isMistakeSrc(FC.src)) App.go('vocab_mistakes', { lang: FC.lang });
    else leavePractice(FC.browseSource, FC.lang, FC.cat);
  };

  /* ---------- Juftlash: o'zaro o'xshash/adashtiriladigan so'zlarni birga ko'rsatish ----------
     Uchta manbadan guruh topiladi (eng ishonchlisidan boshlab):
     0) .md faylda AI/qo'lda yozilgan "Chalkashadi:" qatori — so'z.pairWith massivi
        (parseMdToDictCategories shu yerda to'ldiradi).
     1) Rus fe'llarida umumiy o'zak — prefiks olib tashlansa qolgan qism bir xil bo'lgan
        so'zlar (Давать/Отдавать/Передавать/Раздавать... — hammasi "-давать" bilan tugaydi).
     2) Imlosi bir-biriga juda yaqin so'zlar (1-2 harf farqi) — masalan Предавать/Придавать.
     Svayp mexanizmi Flashcard bilan bir xil: bitta kart ko'rinadi, chapga/o'ngga surib
     keyingi guruhga o'tiladi. */
  var PS = null; // pairing session state

  function buildPairGroups(words, lang) {
    return window.PairCore ? PairCore.build(words, lang) : [];
  }

  /* Guruhdagi so'zlarning umumiy boshi/oxirini o'chirib, farq qiladigan qismini <b> bilan ajratadi */
  function highlightDiff(list) {
    if (list.length < 2) return list.map(function (w) { return App.esc(w); });
    var minLen = Math.min.apply(null, list.map(function (w) { return w.length; }));
    var pre = 0;
    while (pre < minLen && list.every(function (w) { return w[pre] === list[0][pre]; })) pre++;
    var suf = 0;
    while (suf < minLen - pre && list.every(function (w) { return w[w.length - 1 - suf] === list[0][list[0].length - 1 - suf]; })) suf++;
    return list.map(function (w) {
      var p = App.esc(w.slice(0, pre));
      var mid = App.esc(w.slice(pre, w.length - suf));
      var s = App.esc(w.slice(w.length - suf));
      return p + (mid ? '<b class="pc-diff">' + mid + '</b>' : '') + s;
    });
  }

  /* Bo'limlar ekrani holati — har bir o'xshash-so'zlar oilasi alohida bo'lim sifatida
     ko'rsatiladi (avval hammasi bitta uzun svayp navbatida edi). */
  var PAIR_STATE = { lang: null, cat: null, mode: 'list', groups: [] };

  function groupPreview(g) {
    var names = g.map(function (w) { return w.ru; });
    if (names.length <= 3) return names.join(', ');
    return names.slice(0, 3).join(', ') + ' va yana ' + (names.length - 3) + ' ta';
  }

  App.view('vocab_pair', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english', cat = params.cat;
      var isFreshEntry = (PAIR_STATE.lang !== lang || PAIR_STATE.cat !== cat);
      var start = function () {
        var words = rangedWords(lang, cat);
        if (!words.length) { App.toast('Filtrga mos so‘z yo‘q'); App.go('vocab_practice', { lang: lang, cat: cat }); return; }
        var groups = buildPairGroups(words, lang);
        if (!groups.length) {
          App.toast('Bu oraliqda adashtiriladigan o\'xshash so\'zlar topilmadi');
          App.go('vocab_practice', { lang: lang, cat: cat }); return;
        }
        if (isFreshEntry) { PAIR_STATE = { lang: lang, cat: cat, mode: 'list', groups: groups }; }
        else { PAIR_STATE.groups = groups; }
        if (PAIR_STATE.mode === 'swipe' && PS) renderPairPage(page);
        else renderPairSections(page);
      };
      withCategory(page, lang, cat, start);
    }
  });

  function renderPairSections(page) {
    var groups = PAIR_STATE.groups;
    page.innerHTML = topbar('Juftlash', 'vocab_practice', { lang: PAIR_STATE.lang, cat: PAIR_STATE.cat }) +
      '<p class="muted" style="font-size:11.5px;margin:-6px 0 12px">' + groups.length + ' ta o\'xshash so\'zlar oilasi topildi. Bo\'limni oching — so\'zlar ro\'yxati chiqadi.</p>' +
      (groups.length > 1
        ? '<button class="btn sec" data-act="vocabPairStartAll" style="margin-bottom:14px"><span data-icon="refresh" data-icon-size="16"></span>Hammasini svayp bilan mashq qilish</button>'
        : '') +
      '<div id="pcs-list"></div>';
    App.icons(page);
    var box = App.el('pcs-list');
    box.innerHTML = groups.map(function (g, i) {
      return '<button class="list-row" data-act="vocabPairOpenGroup" data-arg=\'' + App.arg({ i: i }) + '\'>' +
        '<span class="li-ic" data-icon="copy" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">' + App.esc(groupPreview(g)) + '</div>' +
        '<div class="li-sub">' + g.length + ' ta so\'z</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>';
    }).join('');
    App.icons(box);
  }

  App.actions.vocabPairOpenGroup = function (a) {
    var g = PAIR_STATE.groups[+a.i];
    if (!g) return;
    var html =
      '<p class="muted" style="font-size:12.5px;margin:-6px 0 12px">' + g.length + ' ta o\'xshash so\'z. Bosilsa ovozda o\'qiydi.</p>' +
      '<div id="pcs-words"></div>' +
      '<button class="btn" data-act="vocabPairPracticeGroup" data-arg=\'' + App.arg({ i: a.i }) + '\' style="margin-top:14px">' +
      '<span data-icon="refresh" data-icon-size="16"></span>Shu guruhni svayp bilan mashq qilish</button>';
    var sh = App.sheet(html, { title: 'O\'xshash so\'zlar' });
    App.icons(sh);
    var box = sh.querySelector('#pcs-words');
    box.innerHTML = g.map(function (w, wi) {
      return '<div class="list-row pcs-word-row" data-i="' + wi + '"><div class="li-main">' +
        '<div class="li-title">' + App.esc(w.ru) + '</div><div class="li-sub">' + App.esc(w.uz) + '</div></div></div>';
    }).join('');
    box.querySelectorAll('.pcs-word-row').forEach(function (row) {
      row.onclick = function () { speakWord(g[+row.getAttribute('data-i')].ru, PAIR_STATE.lang); };
    });
  };

  App.actions.vocabPairStartAll = function () {
    PS = { lang: PAIR_STATE.lang, cat: PAIR_STATE.cat, list: PAIR_STATE.groups.slice(), idx: 0, good: 0, bad: 0, mistakes: [], startedAt: Date.now(), logged: false };
    PAIR_STATE.mode = 'swipe';
    App.reload();
  };

  App.actions.vocabPairPracticeGroup = function (a) {
    var g = PAIR_STATE.groups[+a.i];
    if (!g) return;
    App.closeSheet();
    PS = { lang: PAIR_STATE.lang, cat: PAIR_STATE.cat, list: [g], idx: 0, good: 0, bad: 0, mistakes: [], startedAt: Date.now(), logged: false };
    PAIR_STATE.mode = 'swipe';
    App.reload();
  };

  App.actions.vocabPairBackToList = function () {
    PAIR_STATE.mode = 'list';
    App.reload();
  };

  function fitPairLayout(page) {
    var body = App.el('pc-body'), topbar = page.querySelector('.topbar');
    if (!body || !topbar) return;
    var nav = document.querySelector('.botnav');
    var top = topbar.getBoundingClientRect().bottom;
    var navVisible = nav && getComputedStyle(nav).display !== 'none';
    var bottom = navVisible ? nav.getBoundingClientRect().top : window.innerHeight;
    var avail = bottom - top - 24;
    body.style.height = Math.max(avail, 280) + 'px';
  }

  function renderPairPage(page) {
    page.innerHTML =
      '<div class="topbar" style="margin:-16px -15px 12px">' +
      '<button class="icon-btn ghost" data-act="vocabPairBackToList"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
      '<h1>Juftlash</h1>' +
      finishBtnHtml('vocabPairFinish') + '</div>' +

      '<div id="pc-body" style="display:flex;flex-direction:column">' +
      '<p class="muted" style="font-size:11.5px;margin:0 0 10px">O\'xshash so\'zlar birga ko\'rsatiladi. Farqini bilsangiz o\'ngga, hali chalkashtirsangiz chapga suring. So\'zga bosilsa ovozda o\'qiydi.</p>' +
      '<div class="stat-strip" style="margin:0 0 10px">' +
      '<div class="s"><div class="n" id="pc-idx">1/' + PS.list.length + '</div><div class="l">Progress</div></div>' +
      '<div class="s"><div class="n" style="color:var(--success)" id="pc-good">0</div><div class="l">Bilaman</div></div>' +
      '<div class="s"><div class="n" style="color:var(--danger)" id="pc-bad">0</div><div class="l">Chalkashtiraman</div></div>' +
      '</div>' +

      '<div id="pc-card-wrap" style="flex:1;min-height:0;display:flex;justify-content:center">' +
      '<div class="pc-card" id="pc-card"><div class="pc-lbl" id="pc-lbl"></div><div class="pc-list" id="pc-list"></div></div>' +
      '</div>' +

      '<div class="btn-row" style="margin-top:12px">' +
      '<button class="btn danger" id="pc-bad-btn">✕ Chalkashtiraman</button>' +
      '<button class="btn" id="pc-good-btn" style="background:var(--success)">✓ Farqini bilaman</button>' +
      '</div>' +
      '</div>';
    App.icons(page);
    fitPairLayout(page);
    requestAnimationFrame(function () { fitPairLayout(page); });
    if (!page._pcResizeBound) {
      page._pcResizeBound = true;
      window.addEventListener('resize', function () { if (App.el('pc-body')) fitPairLayout(page); });
    }

    App.el('pc-good-btn').onclick = function () { swipePair(page, true); };
    App.el('pc-bad-btn').onclick = function () { swipePair(page, false); };
    initSwipeDragPair(page);

    renderPairCard(page);
  }

  function currentGroup() { return PS.list[PS.idx]; }

  function renderPairCard(page) {
    if (PS.idx >= PS.list.length) { showPairResult(page); return; }
    var group = currentGroup();
    var card = App.el('pc-card');
    card.style.transition = 'none';
    card.style.transform = 'translate(0,0) rotate(0deg)';
    void card.offsetWidth;
    card.style.transition = '';

    var ruWords = group.map(function (w) { return String(w.ru || ''); });
    var highlighted = highlightDiff(ruWords);
    App.el('pc-lbl').textContent = group.length + ' ta o\'xshash so\'z';
    App.el('pc-list').innerHTML = group.map(function (w, i) {
      return '<div class="pc-row" data-i="' + i + '"><span class="pc-w">' + highlighted[i] + '</span>' +
        '<span class="pc-t">' + App.esc(w.uz) + '</span></div>';
    }).join('');
    App.el('pc-idx').textContent = (PS.idx + 1) + '/' + PS.list.length;

    App.el('pc-list').querySelectorAll('.pc-row').forEach(function (row) {
      row.onclick = function (e) {
        e.stopPropagation();
        var w = group[+row.getAttribute('data-i')];
        speakWord(w.ru, PS.lang);
      };
    });
  }

  function swipePair(page, known) {
    var card = App.el('pc-card');
    var endX = known ? window.innerWidth : -window.innerWidth;
    card.style.transition = 'transform .35s ease';
    card.style.transform = 'translateX(' + endX + 'px) rotate(' + (endX * 0.05) + 'deg)';
    var group = currentGroup();
    group.forEach(function (w) {
      var cat = w.cat || PS.cat;
      srsUpdate(PS.lang, cat, w.ru, known);
      if (known) App.call('remove_mistake', { lang: PS.lang, category: cat, ru: w.ru }).catch(function () {});
      else App.call('add_mistake', { lang: PS.lang, category: cat, ru: w.ru, uz: w.uz }).catch(function () {});
    });
    if (known) PS.good++; else { PS.bad++; PS.mistakes.push(group); }
    App.el('pc-good').textContent = PS.good;
    App.el('pc-bad').textContent = PS.bad;
    setTimeout(function () { PS.idx++; renderPairCard(page); }, 260);
  }

  function initSwipeDragPair(page) {
    var card = App.el('pc-card');
    var startX = 0, dx = 0, dragging = false, isTap = true;
    function start(e) {
      if (e.target.closest('.pc-row')) return;
      startX = (e.touches ? e.touches[0].clientX : e.clientX); dragging = true; isTap = true; dx = 0; card.style.transition = 'none';
    }
    function move(e) {
      if (!dragging) return;
      var x = (e.touches ? e.touches[0].clientX : e.clientX);
      dx = x - startX;
      if (Math.abs(dx) > 10) isTap = false;
      card.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx * 0.05) + 'deg)';
    }
    function end() {
      if (!dragging) return;
      dragging = false;
      card.style.transition = 'transform .3s ease';
      if (isTap) { card.style.transform = ''; return; }
      if (dx > 80) swipePair(page, true);
      else if (dx < -80) swipePair(page, false);
      else card.style.transform = '';
      dx = 0;
    }
    card.addEventListener('mousedown', start);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    card.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
  }

  function showPairResult(page) {
    var total = PS.good + PS.bad;
    var pct = total ? Math.round((PS.good / total) * 100) : 0;
    page.innerHTML =
      '<div style="text-align:center;padding-top:8px">' +
      '<div class="res-circle"><span>' + pct + '%</span></div>' +
      '<h2 style="margin:0 0 22px">Juftlash tugadi</h2>' +
      '<div class="stat-strip" style="max-width:280px;margin:0 auto 26px">' +
      '<div class="s"><div class="n" style="color:var(--success)">' + PS.good + '</div><div class="l">Bilaman</div></div>' +
      '<div class="s"><div class="n" style="color:var(--danger)">' + PS.bad + '</div><div class="l">Chalkashtiraman</div></div>' +
      '<div class="s"><div class="n">' + total + '</div><div class="l">Jami</div></div>' +
      '</div>' +
      (PS.mistakes.length
        ? '<button class="btn" id="pc-retry">⚠ Hali chalkashtirgan (' + PS.mistakes.length + ') juftlikni qaytarish</button>'
        : '<p class="muted">Barcha juftliklarni ajrata olasiz! 🎉</p>') +
      '<button class="btn ' + (PS.mistakes.length ? 'ghost' : '') + '" style="margin-top:10px" id="pc-finish">Tugatish</button>' +
      '</div>';
    App.icons(page);
    if (total > 0 && !PS.logged) {
      logVocabProgress(PS.lang, PS.cat || '', total, 'pairing', PS.startedAt, { good: PS.good, bad: PS.bad });
      PS.logged = true;
    }
    var retry = App.el('pc-retry');
    if (retry) retry.onclick = function () {
      var mistakes = PS.mistakes;
      PS.list = mistakes; PS.idx = 0; PS.good = 0; PS.bad = 0; PS.mistakes = []; PS.logged = false;
      renderPairPage(page);
    };
    App.el('pc-finish').onclick = function () {
      App.actions.vocabPairBackToList();
    };
  }

  App.actions.vocabPairFinish = function () {
    if (!PS.logged) {
      logVocabProgress(PS.lang, PS.cat || '', PS.good + PS.bad, 'pairing', PS.startedAt, { good: PS.good, bad: PS.bad });
      PS.logged = true;
    }
    App.actions.vocabPairBackToList();
  };

  /* ---------- Reels rejimi: TikTok / Instagram uslubidagi tik lenta ---------- */
  var reelsKeyHandler;
  App.view('vocab_reels', {
    nav: 'languages',
    leave: function () {
      stopVocabSpeech();
      if (reelsKeyHandler) document.removeEventListener('keydown', reelsKeyHandler);
      reelsKeyHandler = null;
    },
    render: function (page, params) {
      var lang = params.lang === 'russian' ? 'russian' : 'english';
      var cat = params.cat;
      var source = browseSource(params, lang);
      if (params.browse && !source) return;
      var back = practiceBack(source, lang, cat);
      var loaded = source || hasCategory(lang, cat);

      if (!loaded) {
        page.innerHTML = '<div class="load-wrap"><div class="spinner"></div></div>';
        var loading = page.querySelector('.load-wrap');
        loadCategory(lang, cat, loading).then(function (dict) {
          if (!loading.isConnected) return;
          if (!dict.unavailable) App.reload();
          else {
            loading.innerHTML = '<button type="button" class="btn sec">Lug‘atni qayta yuklash</button>';
            loading.querySelector('button').onclick = App.reload;
          }
        });
        return;
      }

      var words = source ? source.words : rangedWords(lang, cat);
      if (!words.length) {
        page.innerHTML = topbar(source ? source.title : cat, back.v, back.p) +
          App.empty({ icon: 'list', title: 'So\'zlar yo\'q', text: 'Mashq filtrini tekshiring.' });
        App.icons(page);
        return;
      }

      var i = 0;

      page.innerHTML =
        '<div class="lm-reels vr-reels">' +
        '<div class="vr-header">' +
        '<div class="vr-header-left"><span class="vr-header-tag">Reels</span></div>' +
        '<div class="vr-header-right">' +
        '<span class="vr-header-title">' + App.esc(source ? source.title : lastSeg(cat)) + '</span>' +
        '<button class="lm-r-x" aria-label="Yopish" data-act="go" data-arg=\'' + App.arg(back) + '\'><span data-icon="close" data-icon-size="20"></span></button>' +
        '</div>' +
        '</div>' +
        '<div class="lm-r-scroll vr-scroll"></div>' +
        '<div class="lm-r-rail vr-rail">' +
        '<button class="lm-r-a" id="vr-btn-speak" aria-label="Talaffuz"><span data-icon="volume" data-icon-size="19"></span><b>Ovoz</b></button>' +
        '<button class="lm-r-a" id="vr-btn-info" aria-label="Batafsil"><span data-icon="list" data-icon-size="19"></span><b>Batafsil</b></button>' +
        '<button class="lm-r-a" id="vr-btn-srs" aria-label="Yodlandi"><span data-icon="check" data-icon-size="19"></span><b>Yodlandi</b></button>' +
        (source ? '' :
        '<button class="lm-r-a" id="vr-btn-edit" aria-label="Tahrirlash"><span data-icon="edit" data-icon-size="19"></span><b>Tahrir</b></button>' +
        '<button class="lm-r-a danger" id="vr-btn-del" aria-label="O\'chirish"><span data-icon="trash" data-icon-size="19"></span><b>O\'chir</b></button>') +
        '</div>' +
        '</div>';

      App.icons(page);

      var scroll = page.querySelector('.vr-scroll');

      /* "Batafsil" bosilganda ko'rinadigan TO'LIQ panel — Reels'ning
         o'zi (Izoh+Misol) yengil qoladi, bu yerda esa AI yozgan HAMMA
         narsa: Turkum, Yasalishi, Talaffuz, Shakllar, Sinonim, Antonim,
         Birikma, Eslab qolish, so'ng Izoh/Misol. Bo'sh maydon tashlanadi. */
      function buildReelsDetailHtml(w) {
        var rows = [];
        function row(label, value) {
          if (!value) return;
          rows.push(
            '<div class="vr-md-item"><span class="vr-md-badge">' + App.esc(label) + '</span>' +
            '<span class="vr-md-text">' + App.esc(value) + '</span></div>'
          );
        }
        row('Turkum', w.partOfSpeech);
        /* Yasalish turkumdan keyin: avval "bu nima", keyin "qayerdan". */
        row('Yasalishi', w.formation);
        row('Talaffuz', w.pronunciation);
        row('Shakllar', w.forms);
        row('Eslab qolish', w.mnemonic);
        row('Sinonim', w.synonyms);
        row('Antonim', w.antonyms);
        row('Birikma', w.collocations);
        if (w.note) row('Izoh', w.note);
        var ex = (w.ex || w.example || '').trim();
        if (ex) row('Misol', ex);

        if (!rows.length) {
          return '<div class="vr-detail-empty">Bu so\'z uchun qo\'shimcha ma\'lumot hali yo\'q.</div>';
        }
        return rows.join('');
      }

      function formatReelsMarkdown(w) {
        var html = '';
        if (w.note) {
          var rawNote = String(w.note || '').trim();
          rawNote = rawNote.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B50}\u{2B55}\u{200D}\u{FE0F}\u{1F000}-\u{1FFFF}]/gu, '');
          html +=
            '<div class="vr-md-story">' +
            '<div class="vr-story-text">' + App.esc(rawNote) + '</div>' +
            '</div>';
        }

        var ex = (w.ex || w.example || '').trim();
        if (ex) {
          ex = ex.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B50}\u{2B55}\u{200D}\u{FE0F}\u{1F000}-\u{1FFFF}]/gu, '');
          var m = ex.match(/^(.*?)\s*\((.*?)\)$/);
          if (m) {
            var ruSent = m[1].trim();
            var uzSent = m[2].trim();
            html +=
              '<div class="vr-md-quote">' +
              '<div class="vr-quote-ru">«' + App.esc(ruSent.replace(/^[«"'\s]+|[»"'\s]+$/g, '')) + '»</div>' +
              '<div class="vr-quote-uz">' + App.esc(uzSent) + '</div>' +
              '</div>';
          } else {
            html +=
              '<div class="vr-md-quote">' +
              '<div class="vr-quote-ru">«' + App.esc(ex.replace(/^[«"'\s]+|[»"'\s]+$/g, '')) + '»</div>' +
              '</div>';
          }
        }
        return html;
      }

      function buildSlides() {
        scroll.innerHTML = '';
        words.forEach(function (w, k) {
          var sl = document.createElement('div');
          sl.className = 'lm-r-slide' + (k === i ? ' on' : '');
          
          sl.innerHTML =
            '<div class="vr-screen-flow">' +
            '<div class="vr-summary">' +
            '<div class="vr-md-header">' +
            '<h1 class="vr-md-title">' + App.esc(w.ru) + '</h1>' +
            '<div class="vr-md-sub">' + App.esc(w.uz) + '</div>' +
            '<div class="vr-md-divider"></div>' +
            '</div>' +
            '<div class="vr-md-content">' +
            formatReelsMarkdown(w) +
            '</div>' +
            '</div>' +
            /* "Batafsil" bosilganda YUQORIDAGI o'rniga shu ko'rinadi (CSS
               orqali, .vr-detail-on klassiga qarab) — element yasab-buzib
               o'tirilmaydi, ikkalasi ham oldindan tayyor turadi. */
            '<div class="vr-detail-panel">' + buildReelsDetailHtml(w) + '</div>' +
            '</div>';

          scroll.appendChild(sl);
        });
        App.icons(scroll);
        markActive();
      }

      var autoSpeak = localStorage.getItem('vocab_reels_autospeak') === '1';
      var speakTimer = null;

      function playAutoSpeak() {
        if (!autoSpeak || !words[i]) return;
        clearTimeout(speakTimer);
        speakTimer = setTimeout(function () {
          if (scroll.isConnected) speakWord(words[i].ru, lang);
        }, 180);
      }

      function markActive() {
        [].forEach.call(scroll.children, function (c, k) {
          c.classList.toggle('on', k === i);
        });
        playAutoSpeak();
      }

      var tick = null;
      scroll.addEventListener('scroll', function () {
        if (tick) return;
        tick = requestAnimationFrame(function () {
          tick = null;
          var h = scroll.clientHeight || 1;
          var k = Math.round(scroll.scrollTop / h);
          if (k !== i && k >= 0 && k < words.length) {
            i = k;
            markActive();
          }
        });
      }, { passive: true });

      function goTo(k, smooth) {
        k = Math.max(0, Math.min(words.length - 1, k));
        i = k; markActive();
        scroll.scrollTo({ top: k * scroll.clientHeight, behavior: smooth ? 'smooth' : 'auto' });
      }

      buildSlides();

      // Ekranni ikki marta bosganda (Double Tap / Double Click) ovoz chiqarish
      function showDoubleTapPulse(x, y) {
        var pulse = document.createElement('div');
        pulse.className = 'vr-tap-pulse';
        pulse.innerHTML = '<span data-icon="volume" data-icon-size="34"></span>';
        if (x !== undefined && y !== undefined) {
          pulse.style.left = x + 'px';
          pulse.style.top = y + 'px';
        } else {
          pulse.style.left = '50%';
          pulse.style.top = '50%';
        }
        page.appendChild(pulse);
        App.icons(pulse);
        setTimeout(function () { pulse.remove(); }, 500);
      }

      function triggerSpeak(x, y) {
        if (words[i]) {
          speakWord(words[i].ru, lang);
          showDoubleTapPulse(x, y);
        }
      }

      var lastTap = 0;
      scroll.addEventListener('touchend', function (e) {
        var now = Date.now();
        if (now - lastTap < 320) {
          e.preventDefault();
          var touch = e.changedTouches ? e.changedTouches[0] : null;
          var x = touch ? touch.clientX : window.innerWidth / 2;
          var y = touch ? touch.clientY : window.innerHeight / 2;
          triggerSpeak(x, y);
          lastTap = 0;
        } else {
          lastTap = now;
        }
      });

      scroll.addEventListener('dblclick', function (e) {
        triggerSpeak(e.clientX, e.clientY);
      });

      // Avto-ovoz tugmasi
      var btnSpeak = page.querySelector('#vr-btn-speak');
      function updateSpeakBtn() {
        if (!btnSpeak) return;
        btnSpeak.classList.toggle('active', autoSpeak);
        var b = btnSpeak.querySelector('b');
        if (b) b.textContent = autoSpeak ? 'Ovoz yoqiq' : 'Avto ovoz';
      }
      updateSpeakBtn();

      if (btnSpeak) {
        btnSpeak.onclick = function () {
          autoSpeak = !autoSpeak;
          localStorage.setItem('vocab_reels_autospeak', autoSpeak ? '1' : '0');
          updateSpeakBtn();
          if (autoSpeak) {
            App.toast('🔊 Avto ovoz yoqildi');
            if (words[i]) speakWord(words[i].ru, lang);
          } else {
            App.toast('🔇 Avto ovoz o\'chirildi');
            stopVocabSpeech();
          }
        };
      }

      /* Batafsil rejimi: butun sessiya davomida yoqiq qoladi (scroll
         ustiga klass qo'yiladi), ya'ni keyingi so'zga o'tilganda ham
         batafsil ko'rinishda qoladi — foydalanuvchi bir marta yoqib,
         hammasini shu rejimda ko'rib chiqishi mumkin. */
      var detailOn = false;
      var btnInfo = page.querySelector('#vr-btn-info');
      function updateInfoBtn() {
        if (!btnInfo) return;
        btnInfo.classList.toggle('active', detailOn);
        var b = btnInfo.querySelector('b');
        if (b) b.textContent = detailOn ? 'Qisqa' : 'Batafsil';
      }
      if (btnInfo) {
        btnInfo.onclick = function () {
          detailOn = !detailOn;
          scroll.classList.toggle('vr-detail-on', detailOn);
          updateInfoBtn();
        };
      }

      var btnSrs = page.querySelector('#vr-btn-srs');
      if (btnSrs) {
        btnSrs.onclick = function () {
          var w = words[i];
          if (!w) return;
          if (w.cat || cat) srsUpdate(lang, w.cat || cat, w.ru, true);
          App.toast('✅ Yodlandi deb belgilandi');
          if (i < words.length - 1) goTo(i + 1, true);
        };
      }

      var btnEdit = page.querySelector('#vr-btn-edit');
      if (btnEdit) {
        btnEdit.onclick = function () {
          var w = words[i];
          if (!w) return;
          var rawList = V.data[cat] || [];
          var wordIdx = rawList.indexOf(w);
          wordSheet(lang, cat, wordIdx, function () {
            buildSlides();
            goTo(i, false);
          });
        };
      }

      var btnDel = page.querySelector('#vr-btn-del');
      if (btnDel) {
        btnDel.onclick = function () {
          var w = words[i];
          if (!w) return;
          App.confirm('"' + w.ru + '" so\'zi o\'chirilsinmi?', function () {
            var rawList = V.data[cat] || [];
            var matchIdx = rawList.indexOf(w);
            if (matchIdx >= 0) rawList.splice(matchIdx, 1);
            saveWords(lang, cat, rawList).then(function () {
              words.splice(i, 1);
              App.toast('🗑 O\'chirildi');
              if (!words.length) {
                App.go(back.v, back.p);
                return;
              }
              if (i >= words.length) i = words.length - 1;
              buildSlides();
              goTo(i, false);
            });
          }, { danger: true, yes: 'O\'chirish' });
        };
      }

      function onKey(e) {
        if (e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); goTo(i + 1, true); }
        else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); goTo(i - 1, true); }
      }
      reelsKeyHandler = onKey;
      document.addEventListener('keydown', reelsKeyHandler);
    }
  });

})();
