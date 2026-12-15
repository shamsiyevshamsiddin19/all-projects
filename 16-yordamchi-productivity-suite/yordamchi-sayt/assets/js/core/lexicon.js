/* Yordamchi Core Lexicon — 8000 so'zlik lug'atlar yadrosi (EN / RU).
 *
 * Barcha bo'limlar (Lug'at, YouTube diktanti, MD kitoblar, kelajakdagi
 * fleshkartalar, qidiruv va o'qish rejimlari) yagona indeks va keshdan
 * foydalanadi:
 *   - assets/data/lexicon-en.json  (8 000 so'z, 1..8000 tartiblangan)
 *   - assets/data/lexicon-ru.json  (7 982 so'z, 1..8000 tartiblangan)
 *
 * Indekslar (O(1) qidiruv):
 *   - byWord  : Map<normWord, Entry>
 *   - byStem  : Map<ruStem, Entry>
 *   - byBlock : Map<"1-8000/1-1000/1-100", Entry[]>
 *   - list    : Entry[] (rank bo'yicha tartiblangan)
 */
(function (root) {
  'use strict';

  var DATA_FILES = {
    english: 'assets/data/lexicon-en.json',
    russian: 'assets/data/lexicon-ru.json',
  };

  var MD_FALLBACK = {
    english: 'assets/md_books/Ingliz_tili_8000_soz_TARJIMA.md',
    russian: 'assets/md_books/Rus_tili_8000_soz_TARJIMA.md',
  };

  var EN_IRREGULAR = {
    went: 'go', gone: 'go', saw: 'see', seen: 'see', came: 'come', took: 'take', taken: 'take',
    made: 'make', knew: 'know', known: 'know', gave: 'give', given: 'give', found: 'find',
    thought: 'think', told: 'tell', became: 'become', left: 'leave', felt: 'feel', brought: 'bring',
    began: 'begin', begun: 'begin', kept: 'keep', held: 'hold', wrote: 'write', written: 'write',
    stood: 'stand', heard: 'hear', meant: 'mean', met: 'meet', ran: 'run', paid: 'pay', sat: 'sit',
    spoke: 'speak', spoken: 'speak', led: 'lead', grew: 'grow', grown: 'grow', lost: 'lose',
    fell: 'fall', fallen: 'fall', sent: 'send', built: 'build', understood: 'understand',
    drew: 'draw', drawn: 'draw', broke: 'break', broken: 'break', spent: 'spend', rose: 'rise',
    risen: 'rise', drove: 'drive', driven: 'drive', bought: 'buy', chose: 'choose', chosen: 'choose',
    caught: 'catch', taught: 'teach', fought: 'fight', flew: 'fly', flown: 'fly', forgot: 'forget',
    forgotten: 'forget', ate: 'eat', eaten: 'eat', drank: 'drink', drunk: 'drink', sang: 'sing',
    sung: 'sing', slept: 'sleep', wore: 'wear', worn: 'wear', won: 'win', said: 'say', did: 'do',
    done: 'do', had: 'have', been: 'be', was: 'be', were: 'be', got: 'get', gotten: 'get',
    put: 'put', read: 'read',
  };

  var EN_CONTRACTIONS = {
    "i'm": 'be', "you're": 'be', "we're": 'be', "they're": 'be', "he's": 'be', "she's": 'be',
    "it's": 'be', "that's": 'that', "there's": 'there', "what's": 'what', "who's": 'who',
    "don't": 'do', "doesn't": 'do', "didn't": 'do', "can't": 'can', "cannot": 'can',
    "won't": 'will', "wouldn't": 'would', "couldn't": 'could', "shouldn't": 'should',
    "haven't": 'have', "hasn't": 'have', "hadn't": 'have', "isn't": 'be', "aren't": 'be',
    "wasn't": 'be', "weren't": 'be', "let's": 'let', "i've": 'have', "you've": 'have',
    "we've": 'have', "they've": 'have', "i'll": 'will', "you'll": 'will', "he'll": 'will',
    "she'll": 'will', "we'll": 'will', "they'll": 'will', "i'd": 'would', "you'd": 'would',
  };

  var RU_ENDINGS = [
    'ами', 'ями', 'ыми', 'ими', 'ого', 'его', 'ому', 'ему', 'лась', 'лись',
    'ать', 'ять', 'ить', 'еть', 'ах', 'ях', 'ом', 'ем', 'ой', 'ей',
    'ую', 'юю', 'ые', 'ие', 'ый', 'ий', 'ое', 'ее', 'ая', 'яя',
    'ов', 'ев', 'ам', 'ям', 'ло', 'ла', 'ли', 'ет', 'ут', 'ют', 'ит', 'ат', 'ят',
    'а', 'я', 'у', 'ю', 'ы', 'и', 'е', 'о', 'ь',
  ];

  var stores = Object.create(null);
  var promises = Object.create(null);
  var lookupMemo = Object.create(null);

  function normLang(lang) {
    return lang === 'russian' || lang === 'ru' ? 'russian' : 'english';
  }

  function cleanWord(raw) {
    return String(raw || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[’‘]/g, "'")
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  }

  function ruStem(word) {
    if (!word || word.length < 4) return word || '';
    for (var i = 0; i < RU_ENDINGS.length; i++) {
      var end = RU_ENDINGS[i];
      if (word.endsWith(end) && word.length - end.length >= 3) {
        return word.slice(0, -end.length);
      }
    }
    return word;
  }

  function firstMeaning(str) {
    var ws = root.WordState;
    if (ws && typeof ws.firstMeaning === 'function') return ws.firstMeaning(str);
    return String(str || '').split(/[\/,;|]/)[0].trim();
  }

  function blockPathForRank(rank) {
    var r = Math.max(1, Number(rank) || 1);
    var k1000 = Math.floor((r - 1) / 1000);
    var k100 = Math.floor((r - 1) / 100);
    var g1 = k1000 * 1000 + 1;
    var g2 = g1 + 999;
    var b1 = k100 * 100 + 1;
    var b2 = b1 + 99;
    return '1-8000/' + g1 + '-' + g2 + '/' + b1 + '-' + b2;
  }

  function buildStore(lang, rawItems) {
    var list = [];
    var byWord = new Map();
    var byStem = lang === 'russian' ? new Map() : null;
    var byBlock = new Map();

    for (var i = 0; i < rawItems.length; i++) {
      var row = rawItems[i];
      if (!row || !row[0]) continue;
      var word = String(row[0]).trim();
      var uz = String(row[1] || '').trim();
      var rank = Number(row[2]) || (i + 1);
      var key = cleanWord(word);
      if (!key || byWord.has(key)) continue;

      var block = blockPathForRank(rank);
      var entry = {
        word: word,
        uz: uz,
        first: firstMeaning(uz),
        rank: rank,
        block: block,
      };
      list.push(entry);
      byWord.set(key, entry);

      if (byStem && key.length >= 4) {
        var st = ruStem(key);
        if (st.length >= 3 && !byStem.has(st)) byStem.set(st, entry);
      }

      var bucket = byBlock.get(block);
      if (!bucket) {
        bucket = [];
        byBlock.set(block, bucket);
      }
      bucket.push(entry);
    }

    return {
      lang: lang,
      count: list.length,
      list: list,
      byWord: byWord,
      byStem: byStem,
      byBlock: byBlock,
    };
  }

  function parseMarkdownFallback(text) {
    var normalized = String(text || '').replace(/\\n/g, '\n');
    var lines = normalized.split('\n');
    var items = [];
    var curStart = 1;
    var offset = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var m3 = line.match(/^###\s+(\d+)-(\d+)/);
      if (m3) {
        curStart = Number(m3[1]) || 1;
        offset = 0;
        continue;
      }
      var mw = line.match(/^-\s+\*\*([^*]+)\*\*\s+[—–-]\s+(.+)$/);
      if (mw) {
        items.push([mw[1].trim(), mw[2].trim(), curStart + offset]);
        offset++;
      }
    }
    return items;
  }

  function clearCache(lang) {
    if (lang) {
      delete lookupMemo[normLang(lang)];
    } else {
      for (var k in lookupMemo) delete lookupMemo[k];
    }
  }

  function load(lang) {
    var l = normLang(lang);
    if (stores[l]) return Promise.resolve(stores[l]);
    if (promises[l]) return promises[l];
    if (typeof fetch !== 'function') {
      stores[l] = buildStore(l, []);
      return Promise.resolve(stores[l]);
    }
    promises[l] = fetch(DATA_FILES[l])
      .then(function (res) {
        if (!res.ok) throw new Error('json-unavailable');
        return res.json();
      })
      .then(function (data) {
        var rows = data && Array.isArray(data.items) ? data.items : [];
        if (!rows.length) throw new Error('json-empty');
        stores[l] = buildStore(l, rows);
        clearCache(l);
        return stores[l];
      })
      .catch(function () {
        return fetch(MD_FALLBACK[l])
          .then(function (res) { return res.ok ? res.text() : ''; })
          .then(function (txt) {
            stores[l] = buildStore(l, parseMarkdownFallback(txt));
            clearCache(l);
            return stores[l];
          })
          .catch(function () {
            stores[l] = buildStore(l, []);
            return stores[l];
          });
      });
    return promises[l];
  }

  function loadFromData(lang, payload) {
    var l = normLang(lang);
    var rows = payload && Array.isArray(payload.items) ? payload.items : (Array.isArray(payload) ? payload : []);
    stores[l] = buildStore(l, rows);
    promises[l] = Promise.resolve(stores[l]);
    clearCache(l);
    return stores[l];
  }

  function candidates(clean, lang, store) {
    if (!clean) return [];
    var list = [clean];
    if (lang === 'english') {
      if (EN_CONTRACTIONS[clean]) list.push(EN_CONTRACTIONS[clean]);
      if (EN_IRREGULAR[clean]) list.push(EN_IRREGULAR[clean]);
      if (clean.endsWith("'s")) list.push(clean.slice(0, -2));
      if (clean.length > 4 && clean.endsWith('ies')) list.push(clean.slice(0, -3) + 'y');
      if (clean.length > 4 && clean.endsWith('ing')) {
        list.push(clean.slice(0, -3), clean.slice(0, -3) + 'e');
        if (clean.length > 5 && clean[clean.length - 4] === clean[clean.length - 5]) list.push(clean.slice(0, -4));
      }
      if (clean.length > 3 && clean.endsWith('ed')) {
        list.push(clean.slice(0, -2), clean.slice(0, -1));
        if (clean.length > 4 && clean[clean.length - 3] === clean[clean.length - 4]) list.push(clean.slice(0, -3));
      }
      if (clean.length > 4 && clean.endsWith('ly')) list.push(clean.slice(0, -2));
      if (clean.length > 3 && clean.endsWith('es')) list.push(clean.slice(0, -2));
      if (clean.length > 2 && clean.endsWith('s')) list.push(clean.slice(0, -1));
    } else if (lang === 'russian') {
      var stems = store && store.byStem;
      var st = ruStem(clean);
      if (st !== clean) list.push(st);
      if (stems && stems.has(st)) list.push(cleanWord(stems.get(st).word));
      if (clean.length >= 5 && clean.endsWith('ен')) {
        var b = clean.slice(0, -2);
        var alts = [b + 'ьн', b + 'н', b + 'йн'];
        for (var i = 0; i < alts.length; i++) {
          if (stems && stems.has(alts[i])) list.push(cleanWord(stems.get(alts[i]).word));
        }
      } else if (clean.length >= 5 && clean.endsWith('ин')) {
        var altIn = clean.slice(0, -2) + 'йн';
        if (stems && stems.has(altIn)) list.push(cleanWord(stems.get(altIn).word));
      } else if (clean.length >= 5 && clean.endsWith('ок')) {
        var altOk = clean.slice(0, -2) + 'к';
        if (stems && stems.has(altOk)) list.push(cleanWord(stems.get(altOk).word));
      }
    }
    return list;
  }

  function isWordKnown(raw, lang, matchedLemma, store) {
    var ws = root.WordState;
    if (!ws || typeof ws.isMastered !== 'function') return false;
    var clean = cleanWord(raw);
    if (!clean) return true;
    var rawTrim = String(raw || '').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (ws.isMastered(rawTrim) || ws.isMastered(clean)) return true;
    if (matchedLemma && ws.isMastered(matchedLemma)) return true;
    var cands = candidates(clean, lang, store);
    for (var i = 0; i < cands.length; i++) {
      if (ws.isMastered(cands[i])) return true;
    }
    return false;
  }

  function lookup(raw, lang, opts) {
    var l = normLang(lang);
    var store = stores[l];
    if (!store || !store.count) return null;
    var clean = cleanWord(raw);
    if (!clean || clean.length < 2 || /^\d+$/.test(clean)) return null;

    var skipMastered = Boolean(opts && opts.skipMastered);
    var skipIdentity = !opts || opts.skipIdentity !== false;
    var memoKey = (skipMastered ? 'M:' : 'A:') + (skipIdentity ? 'I:' : 'R:') + clean;
    var memo = lookupMemo[l] || (lookupMemo[l] = new Map());
    if (memo.has(memoKey)) return memo.get(memoKey);

    var hit = null;
    if (!skipMastered || !isWordKnown(raw, l, '', store)) {
      var cands = candidates(clean, l, store);
      for (var i = 0; i < cands.length; i++) {
        var cand = cands[i];
        var entry = store.byWord.get(cand);
        if (!entry) continue;
        if (skipMastered && isWordKnown(raw, l, entry.word, store)) { hit = null; break; }
        if (skipIdentity) {
          var firstClean = cleanWord(entry.first);
          if (!firstClean || firstClean === clean || firstClean === cand) continue;
        }
        hit = entry;
        break;
      }
    }

    if (memo.size > 5000) memo.clear();
    memo.set(memoKey, hit);
    return hit;
  }

  function translate(raw, lang, opts) {
    var entry = lookup(raw, lang, opts);
    return entry ? entry.first : '';
  }

  function getRange(lang, fromRank, toRank) {
    var store = stores[normLang(lang)];
    if (!store) return [];
    var from = Math.max(1, Number(fromRank) || 1);
    var to = Math.max(from, Number(toRank) || store.count);
    var out = [];
    for (var i = 0; i < store.list.length; i++) {
      var it = store.list[i];
      if (it.rank >= from && it.rank <= to) out.push(it);
    }
    return out;
  }

  function getBlock(lang, categoryPath) {
    var store = stores[normLang(lang)];
    if (!store || !categoryPath) return [];
    var direct = store.byBlock.get(categoryPath);
    if (direct) return direct.slice();
    var m = String(categoryPath).match(/(\d+)-(\d+)$/);
    if (m) return getRange(lang, Number(m[1]), Number(m[2]));
    return [];
  }

  function search(query, lang, limit) {
    var store = stores[normLang(lang)];
    if (!store) return [];
    var q = cleanWord(query);
    if (!q) return [];
    var max = Math.max(1, Number(limit) || 50);
    var prefix = [];
    var partial = [];
    for (var i = 0; i < store.list.length; i++) {
      var it = store.list[i];
      var w = cleanWord(it.word);
      var u = it.uz.toLowerCase();
      if (w.startsWith(q)) {
        prefix.push(it);
      } else if (w.indexOf(q) >= 0 || u.indexOf(q) >= 0) {
        partial.push(it);
      }
      if (prefix.length >= max) break;
    }
    return prefix.concat(partial).slice(0, max);
  }

  function toMarkdown(lang, withTranslation) {
    var l = normLang(lang);
    var store = stores[l];
    if (!store || !store.count) return '';
    var withTr = withTranslation !== false;
    var title = l === 'russian'
      ? (withTr ? "# Rus tili 8000 so'z (Tarjimalari bilan)" : "# Rus tili 8000 so'z (Asl ro'yxat)")
      : (withTr ? "# Ingliz tili 8000 so'z (Tarjimalari bilan)" : "# Ingliz tili 8000 so'z (Asl ro'yxat)");
    var lines = [title, ''];
    var lastK1000 = -1;
    var lastK100 = -1;
    for (var i = 0; i < store.list.length; i++) {
      var it = store.list[i];
      var k1000 = Math.floor((it.rank - 1) / 1000);
      var k100 = Math.floor((it.rank - 1) / 100);
      if (k1000 !== lastK1000) {
        lastK1000 = k1000;
        var g1 = k1000 * 1000 + 1;
        lines.push('## ' + g1 + '-' + (g1 + 999), '');
      }
      if (k100 !== lastK100) {
        lastK100 = k100;
        var b1 = k100 * 100 + 1;
        lines.push('### ' + b1 + '-' + (b1 + 99), '');
      }
      lines.push(withTr ? ('- **' + it.word + '** — ' + it.uz) : ('- **' + it.word + '**'));
    }
    return lines.join('\n');
  }

  function stats(lang) {
    var store = stores[normLang(lang)];
    if (!store) return { total: 0, mastered: 0, remaining: 0 };
    var ws = root.WordState;
    var mastered = 0;
    if (ws && typeof ws.isMastered === 'function') {
      for (var i = 0; i < store.list.length; i++) {
        if (ws.isMastered(store.list[i].word)) mastered++;
      }
    }
    return {
      total: store.count,
      mastered: mastered,
      remaining: Math.max(0, store.count - mastered),
    };
  }

  try {
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('remote-storage:refreshed', function () { clearCache(); });
    }
  } catch (_) {}

  root.Lexicon = {
    DATA_FILES: DATA_FILES,
    load: load,
    preload: function (lang) { void load(lang); },
    loadFromData: loadFromData,
    isLoaded: function (lang) { return Boolean(stores[normLang(lang)]); },
    getStore: function (lang) { return stores[normLang(lang)] || null; },
    lookup: lookup,
    translate: translate,
    getRange: getRange,
    getBlock: getBlock,
    search: search,
    toMarkdown: toMarkdown,
    stats: stats,
    clearCache: clearCache,
    cleanWord: cleanWord,
    ruStem: ruStem,
  };
})(typeof window !== 'undefined' ? window : globalThis);
