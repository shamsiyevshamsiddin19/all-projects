(function () {
  'use strict';

  const SITE = 'https://y.shamsiyev.uz';
  const CHANNEL = 'yd-player';
  const EXTENSION = 'yd-dictation-extension';
  let dispose = () => {};

  function videoId(input) {
    try {
      const url = new URL(input);
      if (!['https:', 'http:'].includes(url.protocol)) return '';
      const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
      const path = url.pathname.split('/').filter(Boolean);
      let id;
      if (host === 'youtu.be') id = path[0];
      if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        id = path[0] === 'watch' ? url.searchParams.get('v') :
          ['shorts', 'embed', 'live'].includes(path[0]) ? path[1] : '';
      }
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
    } catch (_) { return ''; }
  }

  const isSoundMarker = text => /^\s*(?:\[[^\]]+\]|[♪♫♬♩\s]+)\s*$/.test(text);
  const INLINE_STAGE_RE = /\[[^\]]+\]|[♪♫♬♩]+|\((?:\s*(?:music|singing|applause|laughter|laughing|laughs|cheering|cheers|sighs?|groans?|coughs?|chuckles?|giggles?|screaming|crying|whispering|inaudible|crosstalk|beep|bleep|silence|музыка|аплодисменты|смех|пение|вздох|тишина)\s*)\)/giu;

  function cleanSubtitleText(text) {
    return text.replace(INLINE_STAGE_RE, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  }

  // Vaqtlar YouTube transkriptidan olinadi. Musiqa/qarsak qatorlari mashq
  // bo‘lmaydi, lekin gapni to‘xtatish chegarasi bo‘lib qoladi.
  function transcriptSegments(entries, duration) {
    const rows = entries.filter(entry => entry && Number.isFinite(entry.start) &&
      entry.start >= 0 && typeof entry.text === 'string' && entry.text.trim())
      .map(entry => {
        const raw = entry.text.replace(/\s+/g, ' ').trim();
        const cleaned = cleanSubtitleText(raw);
        const boundary = entry.boundary === true || isSoundMarker(raw) || !words(cleaned).length;
        return { ...entry, text: boundary ? raw : cleaned, boundary };
      })
      .sort((a, b) => a.start - b.start).slice(0, 4000);
    const distinct = [];
    for (const row of rows) {
      const previous = distinct.at(-1);
      if (previous?.start === row.start) {
        if (previous.boundary && !row.boundary) distinct[distinct.length - 1] = row;
        else if (!previous.boundary && !row.boundary && previous.text !== row.text) {
          previous.text += ' ' + row.text;
          if (Number.isFinite(row.end)) previous.end = Math.max(previous.end || 0, row.end);
        }
      } else distinct.push(row);
    }

    // Yaqin, og‘zaki subtitr qatorlaridan videoning odatiy nutq tezligi.
    const rates = [];
    distinct.forEach((row, i) => {
      const next = distinct[i + 1];
      if (row.boundary || !next) return;
      const count = words(row.text).length;
      const span = next.start - row.start;
      const rate = count / span;
      if (count >= 3 && span >= 1 && span <= 10 && rate >= 1.35 && rate <= 4.6) rates.push(rate);
    });
    rates.sort((a, b) => a - b);
    const pace = rates.length ? rates[Math.floor(rates.length / 2)] : 2.45;
    const cues = [];
    for (let i = 0; i < distinct.length; i++) {
      const row = distinct[i];
      if (row.boundary || !words(row.text).length) continue;
      const next = distinct[i + 1];
      const cap = Math.min(next?.start ?? Infinity, Number.isFinite(duration) && duration > 0 ? duration : Infinity);
      if (cap <= row.start) continue;
      const exact = Number.isFinite(row.end) && row.end > row.start && row.end - row.start <= 60;
      const count = words(row.text).length;
      // Uzun jimlikda navbatdagi gapgacha kutmaymiz. So‘nggi bo‘g‘in uchun
      // ozgina vaqt qoldiriladi va keyingi subtitr chegarasi kesib o‘tilmaydi.
      const estimate = Math.max(1.15, count / pace + (count <= 2 ? 0.85 : 0.5));
      const gap = cap - row.start;
      let end;
      if (exact) end = Math.min(cap, row.end + 0.10);
      else if (Number.isFinite(cap) && gap <= Math.max(2.2, Math.min(13, estimate * 1.45 + 0.65))) end = cap;
      else end = Math.min(cap, row.start + Math.min(15, estimate + 0.15));
      if (!Number.isFinite(end) || end <= row.start + 0.08) continue;
      cues.push({ start: row.start, end, text: row.text, estimated: !exact,
        separated: next?.boundary === true || gap > estimate * 1.45 + 0.65 });
    }

    // Faqat aniq grammatik davom bo‘lsa, yaqin qismlarni birlashtiramiz.
    // Tinish belgisi yo‘q avtomatik subtitrlarni 15 soniyalik blokka yig‘maymiz.
    const result = [];
    const continuation = /(?:[,;:—-]|\b(?:and|or|but|because|that|to|the|a|of|in|with|for|is|are|was|were)|(?:^|\s)(?:и|или|но|что|чтобы|в|на|с|для|от|к|по|без))$/iu;
    for (const cue of cues) {
      const previous = result.at(-1);
      if (previous && !previous.separated && continuation.test(previous.text.trim()) &&
          cue.start - previous.end <= 0.35 && cue.end - previous.start <= 11 &&
          words(previous.text + ' ' + cue.text).length <= 20) {
        previous.text += ' ' + cue.text;
        previous.end = cue.end;
        previous.estimated ||= cue.estimated;
        previous.separated = cue.separated;
      } else result.push({ ...cue });
    }
    return result;
  }

  function splitSentences(cues, language) {
    const segmenter = new Intl.Segmenter(language, { granularity: 'sentence' });
    return cues.flatMap(cue => {
      const sentences = Array.from(segmenter.segment(cue.text), ({ segment }) => segment.trim())
        .filter(sentence => words(sentence).length);
      if (sentences.length < 2 || cue.end - cue.start < sentences.length * 0.65) return [cue];
      // Qator ichida bir nechta gap bo‘lsa, alohida vaqt berilmagan.
      // So‘zlar va talaffuz uzunligi bo‘yicha oqilona taxmin qilinadi.
      const weights = sentences.map(sentence => words(sentence).length + sentence.length / 14 + 0.35);
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let start = cue.start, elapsedWeight = 0;
      return sentences.map((text, i) => {
        elapsedWeight += weights[i];
        const end = i === sentences.length - 1 ? cue.end :
          cue.start + (cue.end - cue.start) * elapsedWeight / total;
        const segment = { text, start, end, estimated: true };
        start = end;
        return segment;
      });
    });
  }

  function words(text) {
    return text.toLowerCase().normalize('NFC').replaceAll('ё', 'е').replace(/[’‘]/g, "'")
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];
  }

  // Matnning to‘g‘ri yozilgan qismini jonli ajratamiz. Tinish belgilari
  // baholashdagi kabi ixtiyoriy, katta-kichik harflar va ё/е teng.
  // Chiziqcha/tire va ularning atrofidagi bo‘sh joylar bitta ajratuvchi sifatida
  // birlashtiriladi ("Hi — there" ↔ "Hi there", "hello-world" ↔ "hello world").
  function captionMatch(typed, expected) {
    const normalize = (value) => value.normalize('NFC').toLowerCase().replaceAll('ё', 'е');
    const tokenKey = (char) => /[\p{L}\p{N}]/u.test(char) ? normalize(char) :
      /[\s\-\u2010-\u2015]/u.test(char) ? ' ' : '';
    const entered = [];
    for (const char of Array.from(typed.normalize('NFC'))) {
      const k = tokenKey(char);
      if (!k) continue;
      if (k === ' ') {
        if (entered.length && entered.at(-1).key !== ' ') entered.push({ key: ' ', raw: ' ' });
      } else {
        entered.push({ key: k, raw: char });
      }
    }
    const reference = Array.from(expected.normalize('NFC'));
    let count = 0;
    let boundary = 0;
    let prevRefSpace = true;
    for (let i = 0; i < reference.length; i++) {
      const char = tokenKey(reference[i]);
      if (!char) {
        if (count > 0 && count <= entered.length) boundary = i + 1;
        continue;
      }
      if (char === ' ') {
        if (prevRefSpace) {
          if (count > 0 && count <= entered.length) boundary = i + 1;
          continue;
        }
        prevRefSpace = true;
      } else {
        prevRefSpace = false;
      }
      if (count >= entered.length || char !== entered[count].key) break;
      count++;
      boundary = i + 1;
    }
    return {
      matched: reference.slice(0, boundary).join(''),
      remaining: reference.slice(boundary).join(''),
      wrong: entered.slice(count).map(item => item.raw).join(''),
    };
  }

  function captionProgress(typed, expected) {
    const { matched, remaining } = captionMatch(typed, expected);
    return { matched, remaining };
  }

  // Yozilgan xato belgilar ham ko‘rinadi; kulrang asl gap o‘z joyida qoladi.
  function typingPresentation(typed, expected) {
    return captionMatch(typed, expected);
  }

  // Monkeytype uslubidagi so‘zma-so‘z va harfma-harf tahlil:
  // to‘g‘ri harf -> correct, noto‘g‘ri -> wrong, ortiqcha -> extra, yozilmagan -> pending.
  // Bo‘sh joy keyingi so‘zga o‘tkazadi; xato qoldirilgan so‘z hasError: true bo‘ladi.
  function monkeytypeModel(typed, expected) {
    const normChar = (ch) => ch.normalize('NFC').toLowerCase().replaceAll('ё', 'е').replace(/[’‘]/g, "'");
    const isAlphaNum = (ch) => /[\p{L}\p{N}]/u.test(ch);
    const expWords = expected.normalize('NFC').trim().split(/\s+/).filter(Boolean);
    const rawTyped = typed.normalize('NFC').replace(/^\s+/, '');
    const typedWords = rawTyped.length ? rawTyped.split(/ +/) : [''];
    const activeIdx = Math.min(typedWords.length - 1, Math.max(expWords.length - 1, 0));
    let allComplete = expWords.length > 0 && typedWords.length >= expWords.length;

    const list = expWords.map((word, wIdx) => {
      const entered = typedWords[wIdx] ?? '';
      const isPast = wIdx < activeIdx;
      const isActive = wIdx === activeIdx;
      const expChars = Array.from(word);
      // Solishtirish uchun: foydalanuvchi tinish belgisi/apostrofni tashlab ketsa ham
      // harflar bir-biriga to‘g‘ri kelishi uchun alfanumerik indekslar bilan yuriladi.
      const enteredNorm = Array.from(entered).filter((ch) => isAlphaNum(ch));
      const chars = [];
      let ePos = 0;
      let wordError = false;
      let caretPlaced = false;

      for (let i = 0; i < expChars.length; i++) {
        const ch = expChars[i];
        if (!isAlphaNum(ch)) {
          const state = ePos > 0 ? 'correct' : 'pending';
          chars.push({ ch, state });
          continue;
        }
        if (ePos < enteredNorm.length) {
          const ok = normChar(ch) === normChar(enteredNorm[ePos]);
          if (!ok) wordError = true;
          chars.push({ ch, typedCh: enteredNorm[ePos], state: ok ? 'correct' : 'wrong' });
          ePos++;
        } else {
          if (isActive && !caretPlaced) {
            chars.push({ ch: '', state: 'caret' });
            caretPlaced = true;
          }
          if (isPast) wordError = true;
          chars.push({ ch, state: 'pending' });
        }
      }

      if (ePos < enteredNorm.length) {
        wordError = true;
        for (let k = ePos; k < enteredNorm.length; k++) {
          chars.push({ ch: enteredNorm[k], state: 'extra' });
        }
      }
      if (isActive && !caretPlaced) {
        chars.push({ ch: '', state: 'caret' });
      }
      const typedAllExp = ePos >= expChars.filter(isAlphaNum).length && ePos === enteredNorm.length;
      if (wordError || !typedAllExp) allComplete = false;
      return { chars, active: isActive, error: isPast ? wordError : (wordError && ePos > 0) };
    });

    if (typedWords.length > expWords.length && typedWords.slice(expWords.length).some(Boolean)) {
      allComplete = false;
    }
    return { words: list, complete: allComplete };
  }

  // Klaviatura boshqaruvi matn yozish bilan aralashib ketmasin.
  function shortcutAction(event, typing) {
    if (event.isComposing || event.metaKey) return '';
    if (event.ctrlKey) {
      if (!event.altKey && !event.repeat && event.code === 'KeyH') return 'hint';
      return '';
    }
    if (event.code === 'Fn' || event.key === 'Fn') return 'full';
    if (event.code === 'ArrowUp') return 'volumeUp';
    if (event.code === 'ArrowDown') return 'volumeDown';
    if (event.repeat) return '';
    if (event.altKey && event.code === 'KeyF') return 'full';
    if (event.code === 'Tab' && !event.altKey) return 'replay';
    if (event.code === 'ArrowRight') return 'next';
    if (event.code === 'ArrowLeft') return 'previous';
    if (event.code === 'Escape' && typing) return 'blur';
    if (event.code === 'Enter' && !event.altKey && !event.shiftKey) return 'next';
    if (typing && !event.altKey) return '';
    if (!typing && event.altKey) return '';
    return ({ KeyQ: 'previous', KeyW: 'replay', KeyE: 'next', Space: 'toggle' })[event.code] || '';
  }

  // Clipboarddagi boshqa matnlar saqlanmaydi va hech qayerga yuborilmaydi.
  function youtubeClipboard(value) {
    const text = String(value || '').trim();
    return text.length <= 500 && videoId(text) ? text : '';
  }

  function score(typed, expected) {
    const a = words(typed), b = words(expected);
    let column = Array.from({ length: b.length + 1 }, (_, i) => i);
    a.forEach((word, i) => {
      const next = [i + 1];
      b.forEach((entry, j) => {
        next.push(Math.min(column[j + 1] + 1, next[j] + 1, column[j] + (word === entry ? 0 : 1)));
      });
      column = next;
    });
    return Math.round(100 * (1 - column[b.length] / Math.max(a.length, b.length, 1)));
  }

  function timeLabel(seconds) {
    return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  }

  const ENTRY = 'video_dictation';
  const PRACTICE = 'languages_video_dictation';
  const SESSION_KEY = 'yd-practice-session-v3';
  const HISTORY_KEY = 'yd-history-v1';
  const CUES_CACHE_KEY = 'yd-cues-cache-v1';
  const SENT_TRANS_KEY = 'yd-sent-trans-v2';
  let activeSession = null;
  const sentTransPending = new Set();

  function readSentTransCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(SENT_TRANS_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (_) { return {}; }
  }

  function writeSentTransCache(map) {
    try {
      const keys = Object.keys(map);
      if (keys.length > 600) {
        const trimmed = {};
        for (const k of keys.slice(-500)) trimmed[k] = map[k];
        localStorage.setItem(SENT_TRANS_KEY, JSON.stringify(trimmed));
      } else {
        localStorage.setItem(SENT_TRANS_KEY, JSON.stringify(map));
      }
    } catch (_) {}
  }

  function getCachedSentenceTranslation(lang, text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const map = readSentTransCache();
    return map[lang + ':' + clean] || '';
  }

  function requestSentenceTranslations(lang, texts, onReady) {
    const cache = readSentTransCache();
    const missing = [];
    for (const raw of texts) {
      const clean = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const key = lang + ':' + clean;
      if (cache[key] || sentTransPending.has(key)) continue;
      sentTransPending.add(key);
      missing.push(clean);
      if (missing.length >= 12) break;
    }
    if (!missing.length) return;
    App.call('translate_sentences', { lang, texts: missing }, { timeout: 9000 })
      .then(res => {
        const dict = res && res.translations && typeof res.translations === 'object' ? res.translations : null;
        if (!dict) return;
        const fresh = readSentTransCache();
        let updated = false;
        for (const [src, dst] of Object.entries(dict)) {
          if (typeof dst === 'string' && dst.trim()) {
            fresh[lang + ':' + src] = dst.trim();
            updated = true;
          }
        }
        if (updated) {
          writeSentTransCache(fresh);
          if (onReady) onReady();
        }
      })
      .catch(() => {})
      .finally(() => {
        for (const t of missing) sentTransPending.delete(lang + ':' + t);
      });
  }

  function loadLexicon(lang) {
    return window.Lexicon ? window.Lexicon.load(lang) : Promise.resolve(null);
  }

  function cleanLookupWord(raw) {
    if (window.Lexicon && typeof window.Lexicon.cleanWord === 'function') return window.Lexicon.cleanWord(raw);
    return String(raw || '').normalize('NFC').toLowerCase().replaceAll('ё', 'е').replace(/[’‘]/g, "'")
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  }

  function wordSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const len = Math.max(a.length, b.length);
    let col = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
      const next = [i + 1];
      for (let j = 0; j < b.length; j++) {
        next[j + 1] = Math.min(col[j + 1] + 1, next[j] + 1, col[j] + (a[i] === b[j] ? 0 : 1));
      }
      col = next;
    }
    return Math.max(0, 1 - col[b.length] / len);
  }

  function shadowMatchModel(spoken, expected) {
    const expRaw = String(expected || '').normalize('NFC').trim().split(/\s+/).filter(Boolean);
    const spkRaw = String(spoken || '').normalize('NFC').trim().split(/\s+/).filter(Boolean);
    const expNorm = expRaw.map(cleanLookupWord);
    const spkNorm = spkRaw.map(cleanLookupWord);
    const words = [];
    let j = 0, matched = 0, totalSim = 0;
    for (let i = 0; i < expRaw.length; i++) {
      const ew = expNorm[i];
      if (!ew) { words.push({ text: expRaw[i], state: 'ok', heard: '' }); continue; }
      if (j >= spkNorm.length) {
        words.push({ text: expRaw[i], state: 'pending', heard: '' });
        continue;
      }
      let bestK = -1, bestSim = 0;
      const limit = Math.min(spkNorm.length, j + 4);
      for (let k = j; k < limit; k++) {
        const sim = wordSimilarity(ew, spkNorm[k]);
        if (sim > bestSim) { bestSim = sim; bestK = k; }
      }
      if (bestSim >= 0.85) {
        words.push({ text: expRaw[i], state: 'ok', heard: '' });
        matched++; totalSim += 1;
        j = bestK + 1;
      } else if (bestSim >= 0.52) {
        words.push({ text: expRaw[i], state: 'accent', heard: spkRaw[bestK] });
        matched++; totalSim += bestSim;
        j = bestK + 1;
      } else {
        let skipped = false;
        for (let f = i + 1; f < Math.min(expNorm.length, i + 3); f++) {
          if (wordSimilarity(expNorm[f], spkNorm[j]) >= 0.8) { skipped = true; break; }
        }
        if (skipped) {
          words.push({ text: expRaw[i], state: 'wrong', heard: '' });
        } else {
          words.push({ text: expRaw[i], state: 'wrong', heard: spkRaw[j] });
          j++;
        }
      }
    }
    const pct = spkRaw.length && expRaw.length ? Math.round((totalSim / expRaw.length) * 100) : undefined;
    const hasIssues = words.some(w => w.state === 'accent' || w.state === 'wrong');
    return { words, pct, matched, hasIssues };
  }

  function spokenWordIndex(cueText, currentTime, start, end) {
    const expWords = cueText.normalize('NFC').trim().split(/\s+/).filter(Boolean);
    if (expWords.length <= 1) return 0;
    const span = Math.max(0.25, end - start);
    const ratio = Math.max(0, Math.min(0.9999, (currentTime - start) / span));
    const weights = expWords.map(w => Math.max(2, cleanLookupWord(w).length || w.length) + 1.2);
    const total = weights.reduce((a, b) => a + b, 0);
    const target = ratio * total;
    let acc = 0;
    for (let i = 0; i < weights.length; i++) {
      acc += weights[i];
      if (target < acc) return i;
    }
    return expWords.length - 1;
  }

  const BT_MIC_RE = /\b(?:bluetooth|hands[- ]?free|headset|hfp|hsp|bluez|hoco|airpods|buds|earbuds|tws|jbl|sony\s*w[hf]|bose|anker|soundcore|marshall|beats|redmi\s*buds|qcy|edifier)\b/i;
  const MONITOR_MIC_RE = /\b(?:monitor\s+of|stereo\s+mix|loopback|what\s+u\s+hear)\b/i;
  const BUILTIN_MIC_RE = /\b(?:built[- ]?in|internal|digital\s*mic|dmic|laptop|integrated|hda|intel|amd|realtek|alc\d+|analog|macbook|array|webcam|usb)\b/i;

  function isBluetoothMicLabel(label) {
    return BT_MIC_RE.test(String(label || ''));
  }

  function isMonitorMicLabel(label) {
    return MONITOR_MIC_RE.test(String(label || ''));
  }

  function listSelectableMics(devices) {
    const inputs = (Array.isArray(devices) ? devices : []).filter(
      d => d && d.kind === 'audioinput' && typeof d.deviceId === 'string' && d.deviceId
    );
    const real = inputs.filter(d => !isMonitorMicLabel(d.label));
    const base = real.length ? real : inputs;
    const specific = base.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications');
    if (specific.length) return specific;
    return base;
  }

  function selectPreferredMic(devices, savedId) {
    const inputs = (Array.isArray(devices) ? devices : []).filter(
      d => d && d.kind === 'audioinput' && typeof d.deviceId === 'string' && d.deviceId
    );
    if (!inputs.length) return '';
    if (savedId && inputs.some(d => d.deviceId === savedId)) return savedId;
    const nonMonitor = inputs.filter(d => !isMonitorMicLabel(d.label));
    const usable = nonMonitor.length ? nonMonitor : inputs;
    const specific = usable.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications');
    const pool = specific.length ? specific : usable;
    const nonBt = pool.filter(d => !isBluetoothMicLabel(d.label));
    const builtin = nonBt.find(d => BUILTIN_MIC_RE.test(String(d.label || '')));
    if (builtin) return builtin.deviceId;
    if (nonBt.length) return nonBt[0].deviceId;
    const def = usable.find(d => d.deviceId === 'default' && !isBluetoothMicLabel(d.label));
    if (def) return def.deviceId;
    return pool[0].deviceId;
  }

  function pickRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
    return candidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
  }

  // Har bir hodisa joriy sessiyaning to‘liq natijalarini beradi.
  // Oraliq matn yangilanganda oldingi taxminni almashtiramiz.
  function readLiveSpeech(results) {
    const committed = [], interim = [];
    for (const result of Array.from(results || [])) {
      const text = result[0]?.transcript?.trim();
      if (text) (result.isFinal ? committed : interim).push(text);
    }
    return { committed: committed.join(' '), interim: interim.join(' ') };
  }

  function shadowCaptionModel(shadowWords, expected) {
    const expWords = String(expected || '').normalize('NFC').trim().split(/\s+/).filter(Boolean);
    const hasResult = Array.isArray(shadowWords) && shadowWords.length > 0;
    return expWords.map((text, idx) => {
      const item = hasResult ? shadowWords[idx] : null;
      const rawStatus = item && typeof item.status === 'string' ? item.status : 'pending';
      const status = ['ok', 'accent', 'wrong', 'missed'].includes(rawStatus) ? rawStatus : 'pending';
      return {
        text,
        status,
        heard: item && typeof item.heard === 'string' ? item.heard : '',
        issue: item && typeof item.issue === 'string' ? item.issue : '',
      };
    });
  }

  function readStorageJson(key, fallback) {
    try {
      const bridge = window.RemoteStorageBridge;
      const raw = bridge ? bridge.localGet(key) : localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }

  function writeStorageJson(key, value) {
    try {
      const raw = JSON.stringify(value);
      const bridge = window.RemoteStorageBridge;
      if (bridge) bridge.localSet(key, raw);
      else localStorage.setItem(key, raw);
    } catch (_) {}
  }

  function loadHistory() {
    const list = readStorageJson(HISTORY_KEY, []);
    return Array.isArray(list) ? list.filter(item => item && typeof item.id === 'string' && /^[\w-]{11}$/.test(item.id)) : [];
  }

  function saveHistory(list) {
    writeStorageJson(HISTORY_KEY, list.slice(0, 40));
  }

  function upsertHistory(patch) {
    const list = loadHistory();
    const idx = list.findIndex(item => item.id === patch.id && item.lang === patch.lang);
    const prev = idx >= 0 ? list[idx] : {};
    const next = {
      id: patch.id,
      lang: patch.lang,
      title: patch.title || prev.title || '',
      duration: Number.isFinite(patch.duration) && patch.duration > 0 ? patch.duration : (prev.duration || 0),
      total: Number.isInteger(patch.total) && patch.total > 0 ? patch.total : (prev.total || 0),
      done: Number.isInteger(patch.done) && patch.done >= 0 ? patch.done : (prev.done || 0),
      accuracy: Number.isFinite(patch.accuracy) ? patch.accuracy : prev.accuracy,
      fav: typeof patch.fav === 'boolean' ? patch.fav : Boolean(prev.fav),
      updatedAt: patch.updatedAt || Date.now(),
    };
    if (idx >= 0) list.splice(idx, 1);
    list.unshift(next);
    saveHistory(list);
    return next;
  }

  function cacheCues(id, lang, cues, duration) {
    try {
      const cache = JSON.parse(localStorage.getItem(CUES_CACHE_KEY) || '{}');
      const key = lang + ':' + id;
      cache[key] = { cues, duration, t: Date.now() };
      const keys = Object.keys(cache).sort((a, b) => (cache[b].t || 0) - (cache[a].t || 0));
      for (const old of keys.slice(12)) delete cache[old];
      localStorage.setItem(CUES_CACHE_KEY, JSON.stringify(cache));
    } catch (_) {}
  }

  function getCachedCues(id, lang) {
    try {
      const cache = JSON.parse(localStorage.getItem(CUES_CACHE_KEY) || '{}');
      const item = cache[lang + ':' + id];
      return item && Array.isArray(item.cues) && item.cues.length ? item : null;
    } catch (_) { return null; }
  }

  function syncTranscriptToServer(id, lang, title, duration, cues) {
    if (!id || !Array.isArray(cues) || !cues.length || typeof App?.call !== 'function') return;
    App.call('video_transcript_save', {
      video_id: id,
      lang,
      title: title || '',
      duration: Number.isFinite(duration) ? duration : null,
      cues: cues.slice(0, 4000),
    }).catch(() => {});
  }

  async function fetchTranscriptFromServer(id, lang) {
    if (!id || typeof App?.call !== 'function') return null;
    try {
      const res = await App.call('video_transcript_get', { video_id: id, lang }, { timeout: 10000 });
      const tr = res && res.found ? res.transcript : null;
      if (tr && Array.isArray(tr.cues) && tr.cues.length) return tr;
    } catch (_) {}
    return null;
  }

  function syncServerHistory(lang, onMerged) {
    if (typeof App?.call !== 'function') return;
    App.call('video_transcript_list', { lang }, { timeout: 8000 })
      .then(res => {
        const items = Array.isArray(res?.items) ? res.items : [];
        if (!items.length) return;
        const list = loadHistory();
        let changed = false;
        for (const it of items) {
          if (!it || !it.id) continue;
          const existing = list.find(x => x.id === it.id && x.lang === lang);
          if (!existing) {
            list.push({
              id: it.id,
              lang,
              title: it.title || '',
              duration: Number.isFinite(it.duration) ? it.duration : undefined,
              total: Number.isFinite(it.total) ? it.total : 0,
              done: 0,
              fav: false,
              at: Number.isFinite(it.at) && it.at > 0 ? it.at : Date.now(),
            });
            changed = true;
          } else if (!existing.title && it.title) {
            existing.title = it.title;
            changed = true;
          }
        }
        if (changed) {
          list.sort((a, b) => (b.at || 0) - (a.at || 0));
          saveHistory(list);
          if (onMerged) onMerged();
        }
      })
      .catch(() => {});
  }

  function fetchVideoTitle(id, lang, onUpdate) {
    fetch('https://www.youtube.com/oembed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id) + '&format=json')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        const title = typeof data?.title === 'string' ? data.title.trim().slice(0, 160) : '';
        if (!title) return;
        const list = loadHistory();
        const item = list.find(x => x.id === id && x.lang === lang);
        if (item && item.title !== title) {
          item.title = title;
          saveHistory(list);
          if (onUpdate) onUpdate();
        }
      })
      .catch(() => {});
  }

  function header(back, backParams, title) {
    return '<div class="topbar" style="margin:-16px -15px 12px">' +
      '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
      App.arg({ v: back, p: backParams || {} }) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
      '<h1>' + App.esc(title || 'YouTube diktanti') + '</h1></div>';
  }

  function floatingBack(back, backParams, title) {
    return '<div class="yd-floating-back">' +
      '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
      App.arg({ v: back, p: backParams || {} }) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="18"></span></button>' +
      '<span>' + App.esc(title || 'YouTube diktanti') + '</span></div>';
  }

  function storeSession(session) {
    activeSession = session;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (_) {}
  }

  function getSession(id, lang) {
    let session = activeSession;
    if (!session || session.id !== id || session.lang !== lang) {
      try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (_) { session = null; }
    }
    if (!session || session.id !== id || session.lang !== lang || !Array.isArray(session.cues) ||
        !session.cues.length || session.cues.length > 4000 ||
        !session.cues.every(cue => cue && Number.isFinite(cue.start) && Number.isFinite(cue.end) &&
          cue.start >= 0 && cue.end > cue.start && typeof cue.text === 'string')) return null;
    return session;
  }

  App.view(ENTRY, {
    nav: 'languages',
    leave() { dispose(); },
    render(page, params) {
      dispose();
      const lang = params.lang === 'russian' ? 'russian' : 'english';
      const mode = params.mode === 'shadowing' ? 'shadowing' : 'listening';
      const backView = lang === 'russian' ? 'russian' : 'english';
      const backParams = {};
      const title = mode === 'shadowing'
        ? (lang === 'russian' ? 'Шэдоуинг' : 'Shadowing')
        : (lang === 'russian' ? 'Аудирование' : 'Listening');
      const code = lang === 'russian' ? 'ru' : 'en';
      void loadLexicon(lang);
      const native = Boolean(window.YordamchiShell) || location.hostname === '127.0.0.1';
      const browser = new URL('/#/video_dictation?lang=' + lang, SITE);
      page.innerHTML = header(backView, backParams, title) +
        '<section class="yd yd-entry"><form class="yd-source" autocomplete="off">' +
        '<label class="field"><span>YouTube havolasi</span>' +
        '<input class="input" name="yd-video-link" type="url" inputmode="url" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="https://youtu.be/…" maxlength="500" required></label>' +
        '<div class="yd-actions"><button type="submit" class="btn" data-yd="import"><span data-icon="download" data-icon-size="16"></span>Mashqni boshlash</button>' +
        '<button type="button" class="btn sec" data-yd="cancel" hidden>Bekor qilish</button></div></form>' +
        (!native ? '<div class="yd-extension-help" hidden><a href="/downloads/yordamchi-youtube-diktanti.zip?v=1.3.0" download>Kengaytmani yuklab olish</a>' +
          '<p class="muted">Chrome kengaytmasini yoqing va sahifani yangilang.</p></div>' :
          '<p class="yd-browser"><a rel="noopener noreferrer" target="_blank" href="' + browser.href + '">Chrome brauzerida ochish</a></p>') +
        '<p class="yd-status muted" role="status"></p>' +
        '<div class="yd-history" hidden>' +
        '<div class="yd-hist-head">' +
        '<button type="button" class="yd-filter-btn" data-yd="filter" aria-pressed="false" aria-label="Faqat yoqqanlarni ko‘rsatish" title="Faqat yoqqanlar">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg></button>' +
        '<span class="yd-hist-title">Tarix</span><span class="yd-hist-count"></span></div>' +
        '<div class="yd-hist-list"></div></div></section>';

      const view = page.querySelector('.yd-entry');
      const select = selector => view.querySelector(selector);
      const source = select('.yd-source');
      const urlInput = source.querySelector('input');
      const status = select('.yd-status');
      const importButton = select('[data-yd="import"]');
      const cancelButton = select('[data-yd="cancel"]');
      const help = select('.yd-extension-help');
      const histBox = select('.yd-history');
      const histList = select('.yd-hist-list');
      const filterBtn = select('[data-yd="filter"]');
      const histTitle = select('.yd-hist-title');
      const histCount = select('.yd-hist-count');
      let alive = true, request = null, extensionTimer, requestedVideo = '', userEdited = false;
      let clipboardRead = false, onlyFav = false;
      const HEART_OUT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
      const HEART_FILL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';

      function renderHistory() {
        if (!alive) return;
        const all = loadHistory().filter(item => item.lang === lang);
        if (!all.length) { histBox.hidden = true; return; }
        histBox.hidden = false;
        filterBtn.classList.toggle('is-active', onlyFav);
        filterBtn.setAttribute('aria-pressed', String(onlyFav));
        const visible = onlyFav ? all.filter(item => item.fav) : all;
        histTitle.textContent = onlyFav ? 'Yoqqanlar' : 'Tarix';
        histCount.textContent = visible.length ? String(visible.length) : '';
        if (!visible.length) {
          histList.innerHTML = '<div class="yd-hist-empty">Hali yoqqan videolar yo‘q.</div>';
          return;
        }
        const frag = document.createDocumentFragment();
        for (const item of visible) {
          if (!item.title) fetchVideoTitle(item.id, lang, renderHistory);
          const pct = item.total > 0 ? Math.min(100, Math.round((item.done / item.total) * 100)) : 0;
          const row = document.createElement('div');
          row.className = 'yd-hist-item';
          row.dataset.id = item.id;
          row.setAttribute('role', 'button');
          row.tabIndex = 0;

          const thumb = document.createElement('div');
          thumb.className = 'yd-hist-thumb';
          const img = document.createElement('img');
          img.src = 'https://i.ytimg.com/vi/' + item.id + '/mqdefault.jpg';
          img.alt = '';
          img.loading = 'lazy';
          thumb.append(img);
          if (item.duration > 0) {
            const dur = document.createElement('span');
            dur.className = 'yd-hist-dur';
            dur.textContent = timeLabel(item.duration);
            thumb.append(dur);
          }
          if (pct > 0) {
            const bar = document.createElement('span');
            bar.className = 'yd-hist-bar';
            const fill = document.createElement('i');
            fill.style.width = pct + '%';
            bar.append(fill);
            thumb.append(bar);
          }

          const meta = document.createElement('div');
          meta.className = 'yd-hist-meta';
          const name = document.createElement('div');
          name.className = 'yd-hist-name';
          name.textContent = item.title || ('YouTube · ' + item.id);
          const sub = document.createElement('div');
          sub.className = 'yd-hist-sub';
          const parts = [];
          if (item.total > 0) parts.push((item.done || 0) + ' / ' + item.total + ' gap');
          if (Number.isFinite(item.accuracy)) parts.push(item.accuracy + '%');
          sub.textContent = parts.join(' · ');
          meta.append(name, sub);

          const actions = document.createElement('div');
          actions.className = 'yd-hist-actions';
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'yd-hist-del';
          del.dataset.del = item.id;
          del.setAttribute('aria-label', 'Tarixdan o‘chirish');
          del.title = 'O‘chirish';
          del.textContent = '×';

          const heart = document.createElement('button');
          heart.type = 'button';
          heart.className = 'yd-hist-heart' + (item.fav ? ' is-liked' : '');
          heart.dataset.fav = item.id;
          heart.setAttribute('aria-pressed', String(Boolean(item.fav)));
          heart.setAttribute('aria-label', item.fav ? 'Yoqqanlardan olish' : 'Yoqqanlarga qo‘shish');
          heart.title = 'Yoqqanlar';
          heart.innerHTML = item.fav ? HEART_FILL : HEART_OUT;

          actions.append(del, heart);
          row.append(thumb, meta, actions);
          frag.append(row);
        }
        histList.replaceChildren(frag);
      }

      filterBtn.onclick = () => { onlyFav = !onlyFav; renderHistory(); };
      histList.addEventListener('click', event => {
        const favBtn = event.target.closest('[data-fav]');
        if (favBtn) {
          event.stopPropagation();
          const list = loadHistory();
          const item = list.find(x => x.id === favBtn.dataset.fav && x.lang === lang);
          if (item) { item.fav = !item.fav; saveHistory(list); renderHistory(); }
          return;
        }
        const delBtn = event.target.closest('[data-del]');
        if (delBtn) {
          event.stopPropagation();
          const vid = delBtn.dataset.del;
          const target = loadHistory().find(x => x.id === vid && x.lang === lang);
          const label = target?.title ? '“' + target.title + '” tarixdan o‘chirilsinmi?' : 'Ushbu video tarixdan o‘chirilsinmi?';
          const remove = () => {
            saveHistory(loadHistory().filter(x => !(x.id === vid && x.lang === lang)));
            try {
              const cache = JSON.parse(localStorage.getItem(CUES_CACHE_KEY) || '{}');
              delete cache[lang + ':' + vid];
              localStorage.setItem(CUES_CACHE_KEY, JSON.stringify(cache));
            } catch (_) {}
            renderHistory();
          };
          if (typeof App.confirm === 'function') App.confirm(label, remove);
          else if (window.confirm(label)) remove();
          return;
        }
        const row = event.target.closest('.yd-hist-item');
        if (!row) return;
        const vid = row.dataset.id;
        const cached = getCachedCues(vid, lang);
        const histItem = loadHistory().find(x => x.id === vid && x.lang === lang);
        if (cached) {
          syncTranscriptToServer(vid, lang, histItem?.title || '', cached.duration, cached.cues);
          const resumeIdx = histItem && Number.isInteger(histItem.done) && histItem.done > 0 && histItem.done < cached.cues.length ? histItem.done : 0;
          storeSession({ id: vid, lang, cues: cached.cues, duration: cached.duration, index: resumeIdx });
          App.go(PRACTICE, { lang, video: vid, ...(mode === 'shadowing' ? { mode } : {}) });
        } else {
          urlInput.value = 'https://www.youtube.com/watch?v=' + vid;
          source.requestSubmit();
        }
      });
      histList.addEventListener('keydown', event => {
        if (event.key === 'Enter' && event.target.classList.contains('yd-hist-item')) event.target.click();
      });
      renderHistory();
      syncServerHistory(lang, () => { if (alive) renderHistory(); });

      if (params.url && videoId(params.url)) urlInput.value = params.url;
      async function fillClipboard() {
        if (!alive || clipboardRead || userEdited || urlInput.value || !document.hasFocus() ||
            !navigator.clipboard?.readText) return;
        clipboardRead = true;
        try {
          const value = youtubeClipboard(await navigator.clipboard.readText());
          if (alive && !userEdited && !urlInput.value && value) urlInput.value = value;
        } catch (_) { /* Ruxsat bo‘lmasa oddiy qo‘lda kiritish ishlaydi. */ }
      }
      void fillClipboard();
      window.addEventListener('focus', fillClipboard);
      const writeStatus = text => { if (alive) status.textContent = text; };
      function extensionMessage(type, detail = {}) {
        window.postMessage({ channel: EXTENSION, type, request, ...detail }, location.origin);
      }
      function resetImport(notify = false) {
        if (notify && request) extensionMessage('cancel');
        request = null;
        clearTimeout(extensionTimer);
        importButton.disabled = false;
        cancelButton.hidden = true;
      }
      function receive(event) {
        if (event.source !== window || event.origin !== location.origin) return;
        const data = event.data;
        if (!request || data?.channel !== EXTENSION || data.request !== request) return;
        if (data.type === 'available') {
          clearTimeout(extensionTimer);
          extensionTimer = setTimeout(() => { resetImport(true); writeStatus('YouTube subtitrlari olinmadi. Qayta urinib ko‘ring.'); }, 20000);
          writeStatus('YouTube subtitrlari orqa fonda olinmoqda…');
          extensionMessage('start', { video: requestedVideo, lang: code });
        } else if (data.type === 'opened') {
          clearTimeout(extensionTimer);
          extensionTimer = setTimeout(() => { resetImport(true); writeStatus('Vaqt tugadi. Qayta urinib ko‘ring.'); }, 5 * 60 * 1000);
          writeStatus('YouTube subtitrlari olinmoqda…');
        } else if (data.type === 'progress') {
          writeStatus(data.status === 'language' ? 'YouTube oynasida mashq tilini tanlang.' : 'YouTube oynasida transkriptni oching.');
        } else if (data.type === 'captions') {
          if (data.video !== requestedVideo || !Array.isArray(data.entries)) return;
          const id = requestedVideo;
          resetImport();
          const cues = transcriptSegments(data.entries.slice(0, 4000).filter(entry =>
            entry && Number.isFinite(entry.start) && entry.start >= 0 && typeof entry.text === 'string'), data.duration);
          const sentences = splitSentences(cues, code).slice(0, 4000);
          if (!sentences.length) return writeStatus('Mashq qilish uchun subtitr topilmadi.');
          const title = typeof data.title === 'string' ? data.title.trim().slice(0, 160) : '';
          upsertHistory({ id, lang, title, duration: data.duration, total: sentences.length });
          cacheCues(id, lang, sentences, data.duration);
          syncTranscriptToServer(id, lang, title, data.duration, sentences);
          if (!title) fetchVideoTitle(id, lang);
          storeSession({ id, lang, cues: sentences, duration: data.duration });
          App.go(PRACTICE, { lang, video: id, ...(mode === 'shadowing' ? { mode } : {}) });
        } else if (data.type === 'error') {
          resetImport();
          if (help && data.reason === 'disconnected') help.hidden = false;
          const errors = {
            closed: 'Subtitr olish oynasi yopildi. Qayta urinib ko‘ring.',
            dismissed: 'Subtitr olish bekor qilindi.',
            disconnected: 'Chrome kengaytmasini yoqing va sahifani yangilang.',
            unavailable: 'YouTube bu videoni ocholmadi.',
            'no-captions': 'YouTube bu video uchun subtitr bermadi.',
          };
          writeStatus(errors[data.reason] || 'Kengaytma bilan aloqa uzildi. Qayta urinib ko‘ring.');
        }
      }
      source.onsubmit = async event => {
        event.preventDefault();
        const id = videoId(urlInput.value.trim());
        if (!id) return writeStatus('To‘g‘ri YouTube havolasini kiriting.');
        if (request) return;

        // 1. Lokal keshdan tekshirish
        const localCached = getCachedCues(id, lang);
        if (localCached) {
          const histItem = loadHistory().find(x => x.id === id && x.lang === lang);
          syncTranscriptToServer(id, lang, histItem?.title || '', localCached.duration, localCached.cues);
          const resumeIdx = histItem && Number.isInteger(histItem.done) && histItem.done > 0 && histItem.done < localCached.cues.length ? histItem.done : 0;
          storeSession({ id, lang, cues: localCached.cues, duration: localCached.duration, index: resumeIdx });
          App.go(PRACTICE, { lang, video: id, ...(mode === 'shadowing' ? { mode } : {}) });
          return;
        }

        // 2. Server keshidan tekshirish (kengaytmasiz ham ochiladi!)
        requestedVideo = id;
        request = crypto.randomUUID();
        const myReq = request;
        importButton.disabled = true;
        cancelButton.hidden = false;
        if (help) help.hidden = true;
        writeStatus('Serverdan subtitr qidirilmoqda…');

        const serverTr = await fetchTranscriptFromServer(id, lang);
        if (!alive || request !== myReq) return;
        if (serverTr) {
          resetImport();
          upsertHistory({ id, lang, title: serverTr.title || '', duration: serverTr.duration, total: serverTr.cues.length });
          cacheCues(id, lang, serverTr.cues, serverTr.duration);
          if (!serverTr.title) fetchVideoTitle(id, lang);
          storeSession({ id, lang, cues: serverTr.cues, duration: serverTr.duration });
          App.go(PRACTICE, { lang, video: id, ...(mode === 'shadowing' ? { mode } : {}) });
          return;
        }

        // 3. Serverda bo'lmasa Chrome kengaytmasi orqali olish
        if (native || !window.isSecureContext) {
          resetImport();
          return writeStatus('Bu video hali keshlanmagan — avval Chrome kengaytmasi orqali bir marta oching.');
        }
        writeStatus('Chrome kengaytmasiga ulanmoqda…');
        extensionTimer = setTimeout(() => {
          resetImport(true);
          if (help) help.hidden = false;
          writeStatus('Yordamchi kengaytmasi topilmadi.');
        }, 3000);
        extensionMessage('ping');
      };
      urlInput.addEventListener('input', () => {
        userEdited = true;
        if (request) resetImport(true);
        writeStatus('');
        if (help) help.hidden = true;
      });
      cancelButton.onclick = () => { resetImport(true); writeStatus('Subtitr olish bekor qilindi.'); };
      window.addEventListener('message', receive);
      dispose = () => {
        alive = false;
        resetImport(true);
        window.removeEventListener('message', receive);
        window.removeEventListener('focus', fillClipboard);
      };
    },
  });

  App.view(PRACTICE, {
    nav: 'languages',
    fullscreen: true,
    leave() { dispose(); },
    render(page, params) {
      dispose();
      const lang = params.lang === 'russian' ? 'russian' : 'english';
      const mode = params.mode === 'shadowing' ? 'shadowing' : 'listening';
      const title = mode === 'shadowing'
        ? (lang === 'russian' ? 'Шэдоуинг' : 'Shadowing')
        : (lang === 'russian' ? 'Аудирование' : 'Listening');
      const code = lang === 'russian' ? 'ru' : 'en';
      void loadLexicon(lang);
      const id = params.video;
      let session = getSession(id, lang);
      if (!session && id && /^[\w-]{11}$/.test(id)) {
        const localCached = getCachedCues(id, lang);
        if (localCached) {
          const histItem = loadHistory().find(x => x.id === id && x.lang === lang);
          syncTranscriptToServer(id, lang, histItem?.title || '', localCached.duration, localCached.cues);
          const resumeIdx = histItem && Number.isInteger(histItem.done) && histItem.done > 0 && histItem.done < localCached.cues.length ? histItem.done : 0;
          session = { id, lang, cues: localCached.cues, duration: localCached.duration, index: resumeIdx };
          storeSession(session);
        } else {
          page.innerHTML = floatingBack(ENTRY, { lang, ...(mode === 'shadowing' ? { mode } : {}) }, title) +
            '<section class="yd yd-practice"><p class="yd-status muted" role="status" style="margin-top:80px">Subtitrlar yuklanmoqda…</p></section>';
          let stillHere = true;
          dispose = () => { stillHere = false; };
          fetchTranscriptFromServer(id, lang).then(tr => {
            if (!stillHere) return;
            if (tr) {
              upsertHistory({ id, lang, title: tr.title || '', duration: tr.duration, total: tr.cues.length });
              cacheCues(id, lang, tr.cues, tr.duration);
              storeSession({ id, lang, cues: tr.cues, duration: tr.duration });
              App.go(PRACTICE, { lang, video: id, ...(mode === 'shadowing' ? { mode } : {}) });
            } else {
              App.go(ENTRY, { lang, ...(mode === 'shadowing' ? { mode } : {}), url: 'https://www.youtube.com/watch?v=' + id });
            }
          });
          return;
        }
      }
      if (!session) {
        setTimeout(() => App.go(ENTRY, { lang, ...(mode === 'shadowing' ? { mode } : {}), ...(id && /^[\w-]{11}$/.test(id) ? { url: 'https://www.youtube.com/watch?v=' + id } : {}) }), 0);
        return;
      }
      const segments = session.cues;
      const savedIndex = Number.isInteger(session.index) && session.index >= 0 && session.index < segments.length ? session.index : 0;
      const ICO_PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
      const ICO_PAUSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
      const ICO_PREV = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
      const ICO_NEXT = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
      const ICO_REPLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
      const ICO_EYE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
      const ICO_EYE_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';
      const isShadowing = mode === 'shadowing';
      const ICO_MIC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';
      const ICO_CHEV_DOWN = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      page.innerHTML = floatingBack(ENTRY, { lang, ...(isShadowing ? { mode } : {}) }, title) + '<section class="yd yd-practice" tabindex="-1">' +
        '<div class="yd-progress"><span class="yd-position"></span><span class="yd-time muted"></span></div>' +
        '<progress aria-label="Mashq jarayoni"></progress>' +
        '<div class="yd-viewer"><div class="yd-viewer-shield" aria-hidden="true"></div><span class="yd-vol-pill" aria-live="polite" hidden></span></div>' +
        '<p class="yd-status muted" role="status"></p>' +
        '<div class="yd-typing" lang="' + code + '"><div class="yd-dual" aria-hidden="true"></div>' +
        '<label class="yd-caption' + (isShadowing ? ' is-shadow' : '') + '"><span class="yd-caption-display" aria-hidden="true"></span>' +
        '<textarea name="answer" rows="1" maxlength="700" aria-label="Subtitrni shu yerga yozing" autocomplete="off" autocapitalize="off" spellcheck="false"' + (isShadowing ? ' readonly disabled aria-hidden="true" tabindex="-1"' : '') + '></textarea></label>' +
        (isShadowing ? '<div class="yd-heard" aria-live="polite"></div>' : '') +
        '<div class="yd-accent-tip" aria-live="polite"></div>' +
        '<div class="yd-feedback" aria-live="polite"></div></div>' +
        '<div class="yd-controls" role="group" aria-label="Mashq boshqaruvi">' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ghost" data-yd-act="full" aria-pressed="false" aria-label="To‘xtamasdan ijro" title="Full (Alt+F)">Full</button>' +
        '<span class="yd-ctrl-sep" aria-hidden="true"></span>' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ic" data-yd-act="previous" aria-label="Oldingi gap" title="Oldingi (←)">' + ICO_PREV + '</button>' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ic yd-ctrl-play" data-yd-act="toggle" aria-label="Ijro yoki pauza" title="Pauza / Ijro">' + ICO_PLAY + '</button>' +
        (isShadowing ? '<span class="yd-mic-wrap"><button type="button" class="btn sec yd-ctrl yd-ctrl-ic yd-ctrl-mic" data-yd-act="mic" aria-pressed="false" aria-label="Mikrofon" title="Mikrofon (M)">' + ICO_MIC + '</button>' +
          '<button type="button" class="btn sec yd-ctrl yd-ctrl-mic-pick" data-yd-act="micPick" aria-expanded="false" aria-label="Mikrofon tanlash" title="Mikrofon tanlash" hidden>' + ICO_CHEV_DOWN + '</button>' +
          '<div class="yd-mic-menu" role="menu" hidden></div></span>' : '') +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ic" data-yd-act="replay" aria-label="Qayta eshitish" title="Qayta (Tab)">' + ICO_REPLAY + '</button>' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ic" data-yd-act="next" aria-label="Keyingi gap" title="Keyingi (→)">' + ICO_NEXT + '</button>' +
        '<span class="yd-ctrl-sep" aria-hidden="true"></span>' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ic yd-ctrl-ghost" data-yd-act="mask" aria-pressed="false" aria-label="Yashirin rejim" title="Yashirin rejim">' + ICO_EYE + '</button>' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ghost" data-yd-act="trans" aria-pressed="true" aria-label="So‘z tarjimasini ko‘rsatish" title="Tarjima (on/off)">Uz</button>' +
        '<button type="button" class="btn sec yd-ctrl yd-ctrl-ghost" data-yd-act="rate" aria-label="Ijro tezligi" title="Ijro tezligi">1x</button></div></section>';

      const view = page.querySelector('.yd-practice');
      const select = selector => view.querySelector(selector);
      const input = select('[name="answer"]');
      const captionEl = select('.yd-caption');
      const captionDisplay = select('.yd-caption-display');
      const dualEl = select('.yd-dual');
      const heardEl = select('.yd-heard');
      const accentTipEl = select('.yd-accent-tip');
      const feedback = select('.yd-feedback');
      const status = select('.yd-status');
      const prevBtn = select('[data-yd-act="previous"]');
      const toggleBtn = select('[data-yd-act="toggle"]');
      const micBtn = select('[data-yd-act="mic"]');
      const micPickBtn = select('[data-yd-act="micPick"]');
      const micMenuEl = select('.yd-mic-menu');
      const fullBtn = select('[data-yd-act="full"]');
      const maskBtn = select('[data-yd-act="mask"]');
      const transBtn = select('[data-yd-act="trans"]');
      const rateBtn = select('[data-yd-act="rate"]');
      const nextBtn = select('[data-yd-act="next"]');
      const RATES = [1, 0.75, 1.25];
      let maskMode = false;
      let transMode = true;
      let spokenWordIdx = -1;
      let rate = 1;
      try {
        maskMode = localStorage.getItem('yd-mask-mode') === '1';
        const savedTrans = localStorage.getItem('yd-trans-mode');
        if (savedTrans !== null) transMode = savedTrans === '1';
        const savedRate = Number(localStorage.getItem('yd-playback-rate'));
        if (RATES.includes(savedRate)) rate = savedRate;
      } catch (_) {}
      void loadLexicon(lang).then(() => { if (alive) renderCaption(); });
      const attempts = new Map();
      if (session.attempts && typeof session.attempts === 'object') {
        for (const [k, v] of Object.entries(session.attempts)) {
          const idx = Number(k);
          if (Number.isInteger(idx) && idx >= 0 && idx < segments.length && v && typeof v.text === 'string') {
            attempts.set(idx, {
              text: v.text,
              percentage: Number.isFinite(v.percentage) ? v.percentage : undefined,
              ...(Array.isArray(v.shadowWords) ? { shadowWords: v.shadowWords } : {}),
              ...(typeof v.tip === 'string' && v.tip ? { tip: v.tip } : {}),
            });
          }
        }
      }
      const player = new URL('/assets/js/video-dictation/player.html?v=precise-pause-6', location.origin);
      player.searchParams.set('video', id);
      player.searchParams.set('parent', location.origin);
      let index = savedIndex, ready = false, playing = false, finished = false, active = false, fullMode = false, token = 0;
      let currentTime = segments[index].start, duration = Number(session.duration) || 0;
      let focusWriting = !isShadowing;
      let alive = true, timer, playbackTimer, volTimer;

      // Shadowing audio engine (MediaRecorder + Web Audio VAD + Gemini Multimodal)
      const canRecordAudio = Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined');
      let shadowMicOn = false, shadowMicBusy = false, shadowMicManualOff = false;
      let shadowMicId = '', shadowActiveDeviceId = '', shadowAvailableMics = [];
      let shadowStream = null, shadowAudioCtx = null, shadowAnalyser = null, shadowVadBuf = null;
      let shadowVadTimer = null, shadowRecorder = null, shadowChunks = [], shadowMime = '';
      let shadowRecGen = 0, shadowAnalyzeGen = 0, shadowMicGen = 0, shadowFgCalls = 0;
      let recStartedAt = 0, recSpeechMs = 0, recLastSpeechAt = 0, recPeakRms = 0;
      let recCueIdx = -1, recExpected = '', postCueGrace = false, postCueGraceEnd = 0, postCueHardCap = 0, noiseFloor = 0.004;
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      let liveRecognition = null, liveRetry, liveCue = -1;
      let liveText = '', liveCommitted = '', liveUnavailable = false;
      let liveLastStatus = '';

      function stopLiveSpeech() {
        clearTimeout(liveRetry);
        const recognition = liveRecognition;
        liveRecognition = null;
        if (recognition) {
          try { recognition.abort(); } catch (_) {}
        }
      }

      function showLiveSpeechStatus() {
        if (!shadowMicOn || !liveUnavailable || liveLastStatus) return;
        liveLastStatus = 'Jonli yozuv ishlamadi. Talaffuz yozuvdan keyin tekshiriladi.';
        writeStatus(liveLastStatus);
      }

      function startLiveSpeech(cueIdx) {
        if (!alive || !shadowMicOn || liveRecognition || liveUnavailable || document.hidden) return;
        if (!SpeechRecognition) {
          liveUnavailable = true;
          showLiveSpeechStatus();
          return;
        }
        const track = shadowStream?.getAudioTracks().find(item => item.readyState === 'live');
        if (!track) return;
        const recognition = new SpeechRecognition();
        liveRecognition = recognition;
        liveCue = cueIdx;
        const prefix = liveCommitted;
        recognition.lang = lang === 'russian' ? 'ru-RU' : 'en-US';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        const isCurrent = () => alive && shadowMicOn && liveRecognition === recognition && index === cueIdx;

        recognition.onresult = event => {
          if (!isCurrent()) return;
          const { committed, interim } = readLiveSpeech(event.results);
          liveCommitted = [prefix, committed].filter(Boolean).join(' ');
          const nextText = [liveCommitted, interim].filter(Boolean).join(' ');
          if (nextText === liveText) return;
          liveText = nextText;
          const saved = attempts.get(index);
          if (heardEl) heardEl.textContent = liveText || saved?.text || '';
          renderCaption();
          showFeedback(liveText ? shadowMatchModel(liveText, segments[index].text).pct : saved?.percentage);
        };
        recognition.onerror = event => {
          if (!isCurrent() || ['aborted', 'no-speech'].includes(event.error)) return;
          liveUnavailable = true;
          showLiveSpeechStatus();
        };
        recognition.onend = () => {
          if (!isCurrent()) return;
          liveRecognition = null;
          if (!liveUnavailable) liveRetry = setTimeout(() => {
            if (index === cueIdx) startLiveSpeech(cueIdx);
          }, 350);
        };
        try {
          recognition.start(track);
        } catch (_) {
          liveRecognition = null;
          liveUnavailable = true;
          showLiveSpeechStatus();
        }
      }

      const MIC_OFF_KEY = 'yd-shadow-mic-off';
      const MIC_ID_KEY = 'yd-shadow-mic-id';
      if (isShadowing) {
        try {
          shadowMicManualOff = localStorage.getItem(MIC_OFF_KEY) === '1';
          shadowMicId = localStorage.getItem(MIC_ID_KEY) || '';
        } catch (_) {}
      }

      function setAnalyzingUi(on) {
        if (micBtn) micBtn.classList.toggle('is-analyzing', on);
        if (captionEl) captionEl.classList.toggle('is-analyzing', on);
      }

      function updateMicBtn() {
        if (!micBtn) return;
        micBtn.classList.toggle('is-live', shadowMicOn);
        micBtn.setAttribute('aria-pressed', String(shadowMicOn));
        micBtn.title = shadowMicOn ? 'Mikrofonni o‘chirish (M)' : 'Mikrofonni yoqish (M)';
        micBtn.disabled = !canRecordAudio || shadowMicBusy;
        if (!shadowMicOn) micBtn.style.setProperty('--mic-lvl', '0');
        if (micPickBtn) {
          micPickBtn.hidden = shadowAvailableMics.length < 2;
        }
      }

      function closeMicMenu() {
        if (!micMenuEl || !micPickBtn) return;
        micMenuEl.hidden = true;
        micPickBtn.setAttribute('aria-expanded', 'false');
      }

      function renderMicMenu() {
        if (!micMenuEl || !micPickBtn) return;
        if (shadowAvailableMics.length < 2) {
          micPickBtn.hidden = true;
          closeMicMenu();
          return;
        }
        micPickBtn.hidden = false;
        const frag = document.createDocumentFragment();
        const activeTrackLabel = shadowStream?.getAudioTracks?.()[0]?.label || '';
        const matchedDev = shadowAvailableMics.find(d => d.deviceId === shadowActiveDeviceId)
          || shadowAvailableMics.find(d => d.deviceId === shadowMicId)
          || (activeTrackLabel ? shadowAvailableMics.find(d => d.label && d.label === activeTrackLabel) : null);
        const activeId = matchedDev ? matchedDev.deviceId : '';
        shadowAvailableMics.forEach((dev, i) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'yd-mic-opt' + (dev.deviceId === activeId ? ' is-selected' : '');
          btn.setAttribute('role', 'menuitemradio');
          btn.setAttribute('aria-checked', String(dev.deviceId === activeId));
          btn.dataset.micId = dev.deviceId;
          const cleanLabel = (dev.label || ('Mikrofon ' + (i + 1))).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
          btn.textContent = cleanLabel || ('Mikrofon ' + (i + 1));
          frag.append(btn);
        });
        micMenuEl.replaceChildren(frag);
      }

      async function refreshMicList() {
        if (!isShadowing || !navigator.mediaDevices?.enumerateDevices) return [];
        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!alive) return [];
          shadowAvailableMics = listSelectableMics(all);
          renderMicMenu();
          updateMicBtn();
          return all;
        } catch (_) {
          return [];
        }
      }

      function blobToBase64(blob) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const res = typeof reader.result === 'string' ? reader.result : '';
            const comma = res.indexOf(',');
            resolve(comma >= 0 ? res.slice(comma + 1) : res);
          };
          reader.onerror = () => reject(reader.error || new Error('Audio o‘qilmadi'));
          reader.readAsDataURL(blob);
        });
      }

      function discardRecorder() {
        shadowRecGen++;
        const rec = shadowRecorder;
        shadowRecorder = null;
        shadowChunks = [];
        recSpeechMs = 0;
        recLastSpeechAt = 0;
        recPeakRms = 0;
        postCueGrace = false;
        if (rec) {
          rec.ondataavailable = null;
          rec.onstop = null;
          rec.onerror = null;
          if (rec.state !== 'inactive') {
            try { rec.stop(); } catch (_) {}
          }
        }
      }

      function startCueRecording(cueIdx) {
        if (!isShadowing || !alive || !shadowMicOn || !shadowStream) return;
        const liveTrack = shadowStream.getAudioTracks().find(t => t.readyState === 'live');
        if (!liveTrack) return;
        discardRecorder();
        const myGen = shadowRecGen;
        const mime = pickRecorderMime();
        shadowMime = mime;
        const opts = { audioBitsPerSecond: 64000 };
        if (mime) opts.mimeType = mime;
        let rec;
        try {
          rec = new MediaRecorder(shadowStream, opts);
        } catch (_) {
          try { rec = new MediaRecorder(shadowStream); } catch (_) { return; }
        }
        shadowChunks = [];
        recStartedAt = Date.now();
        recSpeechMs = 0;
        recLastSpeechAt = 0;
        recPeakRms = 0;
        recCueIdx = cueIdx;
        recExpected = segments[cueIdx]?.text || '';
        postCueGrace = false;
        postCueGraceEnd = 0;
        rec.ondataavailable = ev => {
          if (myGen !== shadowRecGen) return;
          if (ev.data && ev.data.size > 0) shadowChunks.push(ev.data);
        };
        rec.onerror = () => {
          if (myGen !== shadowRecGen) return;
          shadowRecorder = null;
        };
        shadowRecorder = rec;
        try {
          rec.start(250);
        } catch (_) {
          shadowRecorder = null;
        }
      }

      function submitShadowAudio(blob, targetIdx, expected, foreground) {
        if (!alive || !expected || !blob || blob.size < 400) return;
        const myAnalyzeGen = foreground ? ++shadowAnalyzeGen : shadowAnalyzeGen;
        if (foreground) {
          shadowFgCalls++;
          setAnalyzingUi(true);
          if (targetIdx === index) writeStatus('Talaffuz tahlil qilinmoqda…');
        }
        blobToBase64(blob)
          .then(b64 => {
            if (!alive || !b64) return null;
            return App.call('shadow_analyze', {
              lang,
              expected,
              mime_type: blob.type || shadowMime || 'audio/webm',
              audio_base64: b64,
            }, { timeout: 35000 });
          })
          .then(res => {
            if (!alive || !res) return;
            if (foreground && targetIdx === index && myAnalyzeGen !== shadowAnalyzeGen) return;
            const heardText = typeof res.heard === 'string' ? res.heard.trim() : '';
            if (!res.speech_detected || !heardText) {
              if (foreground && targetIdx === index) {
                writeStatus('Ovoz aniq eshitilmadi — balandroq gapiring yoki mikrofonni tekshiring.');
              }
              return;
            }
            const entry = {
              text: heardText,
              percentage: Number.isFinite(res.score) ? res.score : undefined,
              shadowWords: Array.isArray(res.words) ? res.words : [],
              tip: typeof res.tip === 'string' ? res.tip.trim() : '',
            };
            attempts.set(targetIdx, entry);
            persistProgress();
            if (targetIdx === index) {
              renderCaption();
              if (!(liveCue === index && liveText)) {
                showFeedback(entry.percentage);
                if (heardEl) heardEl.textContent = entry.text;
              }
              if (accentTipEl) accentTipEl.textContent = entry.tip;
              writeStatus('');
            } else if (fullMode && heardEl && !(liveCue === index && liveText)) {
              heardEl.textContent = entry.text;
              if (accentTipEl) accentTipEl.textContent = entry.tip;
              showFeedback(entry.percentage);
            }
          })
          .catch(err => {
            if (!alive || !foreground || targetIdx !== index) return;
            const msg = err && err.message ? String(err.message) : '';
            if (msg && msg !== 'OFFLINE_503') writeStatus(msg);
          })
          .finally(() => {
            if (foreground) {
              shadowFgCalls = Math.max(0, shadowFgCalls - 1);
              if (shadowFgCalls === 0) setAnalyzingUi(false);
            }
          });
      }

      function finalizeCueRecording({ analyze = true, background = false, rearm = false } = {}) {
        const rec = shadowRecorder;
        const speechMs = recSpeechMs;
        const peakRms = recPeakRms;
        const targetIdx = recCueIdx;
        const expected = recExpected;
        const mime = (rec && rec.mimeType) || shadowMime || 'audio/webm';
        shadowRecorder = null;
        postCueGrace = false;
        recSpeechMs = 0;
        recLastSpeechAt = 0;
        recPeakRms = 0;

        const chunksRef = shadowChunks;
        shadowChunks = [];
        shadowRecGen++;

        const vadRunning = !shadowAudioCtx || shadowAudioCtx.state === 'running';
        const shouldSend = analyze && targetIdx >= 0 && Boolean(expected) &&
          (vadRunning ? (speechMs >= 300 && peakRms >= 0.015) : (Date.now() - recStartedAt >= 800));
        if (!rec || rec.state === 'inactive') {
          if (shouldSend && chunksRef.length) {
            submitShadowAudio(new Blob(chunksRef, { type: mime }), targetIdx, expected, !background);
          }
          if (rearm && shadowMicOn && alive) startCueRecording(index);
          return;
        }

        rec.ondataavailable = ev => {
          if (ev.data && ev.data.size > 0) chunksRef.push(ev.data);
        };
        rec.onstop = () => {
          if (shouldSend && chunksRef.length) {
            const blob = new Blob(chunksRef, { type: mime });
            submitShadowAudio(blob, targetIdx, expected, !background);
          }
          if (rearm && shadowMicOn && alive && !shadowRecorder) startCueRecording(index);
        };
        try {
          rec.stop();
        } catch (_) {
          if (rearm && shadowMicOn && alive) startCueRecording(index);
        }
      }

      function runVadTick() {
        if (!alive || !shadowMicOn || !shadowAnalyser || !shadowVadBuf) return;
        const now = Date.now();
        if (shadowAudioCtx && shadowAudioCtx.state === 'suspended') {
          if (micBtn) micBtn.style.setProperty('--mic-lvl', '0');
          if (postCueGrace && now >= postCueGraceEnd && shadowRecorder && shadowRecorder.state === 'recording') {
            finalizeCueRecording({ analyze: true, background: false, rearm: true });
          }
          return;
        }
        shadowAnalyser.getFloatTimeDomainData(shadowVadBuf);
        let sum = 0;
        for (let i = 0; i < shadowVadBuf.length; i++) sum += shadowVadBuf[i] * shadowVadBuf[i];
        const rms = Math.sqrt(sum / shadowVadBuf.length);

        const lvl = Math.min(1, Math.max(0, (rms - noiseFloor * 0.7) * 18));
        if (micBtn) micBtn.style.setProperty('--mic-lvl', lvl.toFixed(2));

        const speechThreshold = Math.max(0.014, Math.min(0.045, noiseFloor * 2.6));
        if (rms < speechThreshold * 0.85) {
          noiseFloor = noiseFloor * 0.96 + rms * 0.04;
        }

        if (!shadowRecorder || shadowRecorder.state !== 'recording') return;
        if (rms >= speechThreshold) {
          recSpeechMs += 60;
          recLastSpeechAt = now;
          if (rms > recPeakRms) recPeakRms = rms;
        }

        const activelySpeaking = recLastSpeechAt > 0 && (now - recLastSpeechAt < 1100);
        if (postCueGrace) {
          if (recSpeechMs >= 300 && !activelySpeaking && now - recLastSpeechAt >= 1100) {
            finalizeCueRecording({ analyze: true, background: false, rearm: true });
          } else if (now >= postCueHardCap || (!activelySpeaking && now >= postCueGraceEnd)) {
            finalizeCueRecording({ analyze: recSpeechMs >= 300, background: false, rearm: true });
          }
        } else if (!playing) {
          if (recSpeechMs >= 320 && (now - recLastSpeechAt >= 1200 || now - recStartedAt >= 18000)) {
            if (shadowFgCalls === 0) finalizeCueRecording({ analyze: true, background: false, rearm: true });
          } else if (recSpeechMs < 320 && now - recStartedAt >= 12000) {
            finalizeCueRecording({ analyze: false, background: false, rearm: true });
          }
        } else if (now - recStartedAt >= 22000) {
          finalizeCueRecording({ analyze: recSpeechMs >= 320, background: true, rearm: true });
        }
      }

      function releaseAudioHardware() {
        stopLiveSpeech();
        liveCue = -1;
        liveText = liveCommitted = liveLastStatus = '';
        liveUnavailable = false;
        clearInterval(shadowVadTimer);
        shadowVadTimer = null;
        discardRecorder();
        if (shadowAudioCtx) {
          try { shadowAudioCtx.close(); } catch (_) {}
          shadowAudioCtx = null;
        }
        shadowAnalyser = null;
        shadowVadBuf = null;
        if (shadowStream) {
          try { shadowStream.getTracks().forEach(t => t.stop()); } catch (_) {}
          shadowStream = null;
        }
        shadowActiveDeviceId = '';
      }

      function stopShadowMic(manual = false) {
        if (manual) {
          shadowMicManualOff = true;
          try { localStorage.setItem(MIC_OFF_KEY, '1'); } catch (_) {}
        }
        shadowMicGen++;
        shadowMicOn = false;
        shadowMicBusy = false;
        shadowAnalyzeGen++;
        shadowFgCalls = 0;
        setAnalyzingUi(false);
        releaseAudioHardware();
        closeMicMenu();
        updateMicBtn();
      }

      function buildAudioConstraints(deviceId) {
        const c = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        };
        if (deviceId) c.deviceId = { ideal: deviceId };
        return { audio: c };
      }

      async function startShadowMic(manual = false, forceDeviceId = '') {
        if (!isShadowing || !alive) return;
        if (!canRecordAudio) {
          if (manual) writeStatus('Bu brauzerda mikrofon yozish qo‘llab-quvvatlanmaydi.');
          return;
        }
        if (manual) {
          shadowMicManualOff = false;
          try { localStorage.setItem(MIC_OFF_KEY, '0'); } catch (_) {}
          writeStatus('');
        }
        if (shadowMicBusy) return;
        if (shadowMicOn && shadowStream && !forceDeviceId) {
          const live = shadowStream.getAudioTracks().some(t => t.readyState === 'live');
          if (live) {
            if (!shadowRecorder) startCueRecording(index);
            return;
          }
        }

        const myMicGen = ++shadowMicGen;
        shadowMicBusy = true;
        updateMicBtn();
        try {
          releaseAudioHardware();
          let devices = await refreshMicList();
          if (!alive || myMicGen !== shadowMicGen) return;
          const hasLabels = devices.some(d => d.kind === 'audioinput' && d.label);
          let targetId = forceDeviceId || (hasLabels ? selectPreferredMic(devices, shadowMicId) : shadowMicId);
          let stream = await navigator.mediaDevices.getUserMedia(buildAudioConstraints(targetId));
          if (!alive || myMicGen !== shadowMicGen) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }

          // Birinchi ruxsatdan keyin Bluetooth garnitura yoki Monitor loopback mikrofoniga
          // tushib qolsa, A2DP ovoz sifati buzilmasligi uchun avtomatik ichki mikrofonga o'tamiz.
          devices = await refreshMicList();
          if (!alive || myMicGen !== shadowMicGen) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }
          const openedTrack = stream.getAudioTracks()[0];
          const openedSettings = openedTrack?.getSettings ? openedTrack.getSettings() : {};
          const openedId = openedSettings.deviceId || '';
          const openedLabel = openedTrack?.label || '';
          if (!forceDeviceId && !shadowMicId) {
            const preferred = selectPreferredMic(devices, '');
            if (preferred && preferred !== openedId && (isBluetoothMicLabel(openedLabel) || isMonitorMicLabel(openedLabel) || !hasLabels)) {
              try {
                const betterStream = await navigator.mediaDevices.getUserMedia(buildAudioConstraints(preferred));
                if (!alive || myMicGen !== shadowMicGen) {
                  betterStream.getTracks().forEach(t => t.stop());
                  stream.getTracks().forEach(t => t.stop());
                  return;
                }
                stream.getTracks().forEach(t => t.stop());
                stream = betterStream;
              } catch (_) {}
            }
          }

          if (!alive || myMicGen !== shadowMicGen) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }

          const finalTrack = stream.getAudioTracks()[0];
          const trackId = finalTrack?.getSettings?.().deviceId || '';
          shadowActiveDeviceId = (trackId && trackId !== 'default' && trackId !== 'communications')
            ? trackId
            : (forceDeviceId || targetId || trackId || '');
          shadowStream = stream;
          if (forceDeviceId) {
            const chosen = shadowAvailableMics.find(d => d.deviceId === forceDeviceId);
            const lbl = (chosen?.label || finalTrack?.label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
            if (lbl) writeStatus('Mikrofon: ' + lbl);
          }

          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            shadowAudioCtx = new AudioCtx();
            if (shadowAudioCtx.state === 'suspended') {
              // Autoplay siyosati tufayli bloklansa ham UI qotib qolmasin.
              void shadowAudioCtx.resume().catch(() => {});
            }
            const srcNode = shadowAudioCtx.createMediaStreamSource(stream);
            shadowAnalyser = shadowAudioCtx.createAnalyser();
            shadowAnalyser.fftSize = 1024;
            shadowAnalyser.smoothingTimeConstant = 0.4;
            srcNode.connect(shadowAnalyser);
            shadowVadBuf = new Float32Array(shadowAnalyser.fftSize);
            noiseFloor = 0.004;
            shadowVadTimer = setInterval(runVadTick, 60);
          }

          shadowMicOn = true;
          shadowMicBusy = false;
          writeStatus('');
          renderMicMenu();
          updateMicBtn();
          startCueRecording(index);
          startLiveSpeech(index);
        } catch (err) {
          if (myMicGen !== shadowMicGen) return;
          shadowMicOn = false;
          shadowMicBusy = false;
          releaseAudioHardware();
          updateMicBtn();
          if (!alive) return;
          const code = err && err.name ? err.name : '';
          if (code === 'NotFoundError' || code === 'DevicesNotFoundError') {
            writeStatus('Mikrofon qurilmasi topilmadi.');
          } else if (code === 'NotAllowedError' || code === 'PermissionDeniedError') {
            if (manual) writeStatus('Mikrofon ruxsati berilmagan.');
          } else if (manual) {
            writeStatus('Mikrofon ishga tushmadi.');
          }
        }
      }

      function resetShadowCue({ analyzePrevious = false } = {}) {
        if (!isShadowing) return;
        shadowAnalyzeGen++;
        stopLiveSpeech();
        liveCue = -1;
        liveText = liveCommitted = '';
        if (accentTipEl) accentTipEl.textContent = '';
        if (shadowMicOn && shadowStream) {
          if (analyzePrevious) {
            finalizeCueRecording({ analyze: true, background: true, rearm: false });
          } else {
            discardRecorder();
          }
          startCueRecording(index);
          startLiveSpeech(index);
        }
      }

      function onDeviceChange() {
        if (!isShadowing || !alive) return;
        void refreshMicList();
      }

      function onVisibilityChange() {
        if (!isShadowing || !alive) return;
        if (document.hidden) {
          if (shadowMicOn) stopShadowMic(false);
        } else if (playing && !shadowMicManualOff) {
          void startShadowMic(false);
        }
      }
      const controlsEl = select('.yd-controls');
      const volPill = select('.yd-vol-pill');
      const iframe = document.createElement('iframe');
      iframe.title = 'YouTube diktanti pleyeri';
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      iframe.src = player.href;
      select('.yd-viewer').prepend(iframe);

      function persistProgress() {
        const serialized = {};
        let answered = 0, totalPct = 0;
        for (const [k, v] of attempts.entries()) {
          serialized[k] = v;
          if (Number.isFinite(v.percentage)) { answered++; totalPct += v.percentage; }
        }
        storeSession({ id, lang, cues: segments, duration, index, attempts: serialized });
        upsertHistory({
          id, lang, duration, total: segments.length,
          done: Math.max(index + 1, answered),
          accuracy: answered ? Math.round(totalPct / answered) : undefined,
        });
      }
      function updateControls() {
        prevBtn.disabled = !ready || index <= 0;
        select('[data-yd-act="replay"]').disabled = !ready;
        toggleBtn.disabled = !ready;
        fullBtn.disabled = !ready;
        rateBtn.disabled = !ready;
        nextBtn.disabled = !ready;
        toggleBtn.innerHTML = playing ? ICO_PAUSE : ICO_PLAY;
        toggleBtn.setAttribute('aria-label', playing ? 'Pauza' : 'Ijro etish');
        fullBtn.setAttribute('aria-pressed', String(fullMode));
        fullBtn.classList.toggle('is-active', fullMode);
        maskBtn.innerHTML = maskMode ? ICO_EYE_OFF : ICO_EYE;
        maskBtn.setAttribute('aria-pressed', String(maskMode));
        maskBtn.classList.toggle('is-active', maskMode);
        transBtn.setAttribute('aria-pressed', String(transMode));
        transBtn.classList.toggle('is-active', transMode);
        rateBtn.textContent = rate + 'x';
        rateBtn.classList.toggle('is-active', rate !== 1);
        updateMicBtn();
      }
      function send(type, detail = {}) {
        iframe.contentWindow?.postMessage({ channel: CHANNEL, type, ...detail }, player.origin);
      }
      function writeStatus(text) { if (alive) status.textContent = text; }
      function updateTimeline() {
        select('progress').max = Math.max(duration, segments.at(-1).end);
        select('progress').value = currentTime;
        select('.yd-time').textContent = timeLabel(currentTime) + (duration > 0 ? ' / ' + timeLabel(duration) : '');
      }
      function renderDual() {
        if (!transMode) {
          dualEl.hidden = true;
          dualEl.textContent = '';
          return;
        }
        const cueText = segments[index]?.text || '';
        const cached = getCachedSentenceTranslation(lang, cueText);
        dualEl.hidden = false;
        dualEl.textContent = cached;
        const batch = [];
        for (let i = index; i < Math.min(segments.length, index + 12); i++) {
          if (segments[i]?.text) batch.push(segments[i].text);
        }
        requestSentenceTranslations(lang, batch, () => {
          if (!alive || !transMode) return;
          const nowText = segments[index]?.text || '';
          const tr = getCachedSentenceTranslation(lang, nowText);
          if (tr) dualEl.textContent = tr;
        });
      }
      function renderCaption() {
        const expected = segments[index].text;
        const frag = document.createDocumentFragment();
        if (isShadowing) {
          const saved = attempts.get(index);
          const spoken = liveCue === index ? liveText : '';
          const shadowWords = spoken
            ? shadowMatchModel(spoken, expected).words.map(word => ({ ...word, status: word.state }))
            : saved?.shadowWords;
          const hasResult = Array.isArray(shadowWords) && shadowWords.length > 0;
          const wordsList = shadowCaptionModel(shadowWords, expected);
          const useSpoken = !hasResult && playing && spokenWordIdx >= 0;
          wordsList.forEach((word, wIdx) => {
            const span = document.createElement('span');
            const isFocusWord = useSpoken && wIdx === spokenWordIdx;
            const clickable = word.status === 'accent' || word.status === 'wrong';
            span.className = 'yd-mt-word is-sh-' + word.status +
              (isFocusWord ? ' is-active' : '') +
              (clickable ? ' is-clickable' : '');
            if (clickable) {
              const parts = [];
              if (word.heard && cleanLookupWord(word.heard) !== cleanLookupWord(word.text)) {
                parts.push('«' + word.heard + '»');
              }
              if (word.issue) parts.push(word.issue);
              if (parts.length) {
                const detail = word.text + ': ' + parts.join(' — ');
                span.title = detail;
                span.dataset.shDetail = detail;
              }
            }
            for (const ch of Array.from(word.text)) {
              const letter = document.createElement('span');
              const isAlnum = /[\p{L}\p{N}]/u.test(ch);
              const hideChar = maskMode && (word.status === 'pending' || word.status === 'missed') && isAlnum;
              const chState = word.status === 'ok' ? 'correct'
                : word.status === 'accent' ? 'accent'
                : word.status === 'wrong' ? 'wrong'
                : word.status === 'missed' ? 'missed'
                : 'pending';
              letter.className = 'yd-mt-ch is-' + chState + (hideChar ? ' is-masked' : '');
              letter.textContent = hideChar ? '_' : ch;
              span.append(letter);
            }
            frag.append(span);
            if (wIdx < wordsList.length - 1) frag.append(' ');
          });
          captionDisplay.replaceChildren(frag);
          renderDual();
          return;
        }
        const typedText = input.value;
        const model = monkeytypeModel(typedText, expected);
        const useSpoken = !typedText.trim() && spokenWordIdx >= 0;
        model.words.forEach((word, wIdx) => {
          const isFocusWord = useSpoken ? (wIdx === spokenWordIdx) : word.active;
          const span = document.createElement('span');
          span.className = 'yd-mt-word' + (isFocusWord ? ' is-active' : '') + (word.error ? ' is-error' : '');
          for (const item of word.chars) {
            if (item.state === 'caret') {
              const caret = document.createElement('span');
              caret.className = 'yd-caption-caret';
              span.append(caret);
            } else {
              const letter = document.createElement('span');
              const hideChar = maskMode && item.state === 'pending' && /[\p{L}\p{N}]/u.test(item.ch);
              letter.className = 'yd-mt-ch is-' + item.state + (hideChar ? ' is-masked' : '');
              letter.textContent = hideChar ? '_' : (maskMode && item.state === 'wrong' && item.typedCh ? item.typedCh : item.ch);
              span.append(letter);
            }
          }
          frag.append(span);
          if (wIdx < model.words.length - 1) frag.append(' ');
        });
        captionDisplay.replaceChildren(frag);
        renderDual();
      }
      function showFeedback(percentage) {
        const perfect = Number.isFinite(percentage) && (isShadowing ? percentage >= 95 : percentage === 100);
        feedback.textContent = Number.isFinite(percentage) ? (perfect ? 'To‘g‘ri' : percentage + '% moslik') : '';
        feedback.dataset.quality = perfect ? 'correct' : 'retry';
      }
      function renderSegment(opts = {}) {
        select('.yd-position').textContent = (index + 1) + ' / ' + segments.length + ' gap';
        select('.yd-position').title = segments[index].estimated ? 'Gap chegarasi YouTube transkriptidan taxminiy aniqlangan.' : 'Gap chegarasi subtitr vaqtidan olingan.';
        const saved = attempts.get(index);
        if (isShadowing) {
          resetShadowCue({ analyzePrevious: Boolean(opts.analyzePrevious) });
          if (heardEl) heardEl.textContent = saved?.text || '';
          if (accentTipEl) accentTipEl.textContent = saved?.tip || '';
        }
        input.value = saved?.text || '';
        if (!input.value.trim()) spokenWordIdx = 0;
        renderCaption();
        showFeedback(saved?.percentage);
        updateTimeline();
        updateControls();
      }
      function saveInput(check = false) {
        const expected = segments[index].text;
        const model = monkeytypeModel(input.value, expected);
        const complete = Boolean(input.value.trim()) && model.complete;
        const percentage = (check || complete) && input.value.trim() ? score(input.value, expected) : undefined;
        attempts.set(index, { text: input.value, percentage });
        renderCaption();
        showFeedback(percentage);
        persistProgress();
      }
      function startSegment(next, focusInput = true, opts = {}) {
        if (!ready || next < 0 || next >= segments.length) return;
        clearTimeout(playbackTimer);
        fullMode = false;
        index = next;
        focusWriting = !isShadowing && focusInput;
        const cue = segments[index];
        currentTime = cue.start;
        finished = false;
        active = true;
        playing = true;
        token++;
        persistProgress();
        renderSegment(opts);
        send('segment', { start: cue.start, end: cue.end, token });
        writeStatus('');
        playbackTimer = setTimeout(() => {
          playing = false;
          updateControls();
          writeStatus('Ijro etish uchun «Ijro» tugmasini bosing (yoki Esc → Space).');
        }, 9000);
        (focusWriting ? input : view).focus({ preventScroll: true });
      }
      function toggleFull() {
        if (!ready) return;
        if (fullMode) {
          startSegment(index, false);
          return;
        }
        clearTimeout(playbackTimer);
        fullMode = true;
        finished = false;
        active = true;
        playing = true;
        token++;
        updateControls();
        writeStatus('');
        send('full', { start: currentTime, token });
        playbackTimer = setTimeout(() => {
          playing = false;
          updateControls();
          writeStatus('Ijro etish uchun «Ijro» tugmasini bosing.');
        }, 9000);
      }
      function toggle(focusInput = true) {
        if (!ready) return;
        if (playing) {
          send('pause', { token });
          playing = false;
          clearTimeout(playbackTimer);
        } else if (!active || finished) {
          startSegment(index, focusInput);
          return;
        } else {
          send('play', { token });
          playing = true;
        }
        updateControls();
        focusWriting = !isShadowing && focusInput;
        (focusWriting ? input : view).focus({ preventScroll: true });
      }
      function completionSummary() {
        let answered = 0, totalPct = 0, perfect = 0;
        for (const item of attempts.values()) {
          if (Number.isFinite(item.percentage)) {
            answered++;
            totalPct += item.percentage;
            if (item.percentage >= (isShadowing ? 95 : 100)) perfect++;
          }
        }
        if (!answered) return 'Mashq yakunlandi.';
        const avg = Math.round(totalPct / answered);
        return 'Mashq yakunlandi · ' + answered + '/' + segments.length + ' gap · to‘g‘ri: ' + perfect + ' · o‘rtacha: ' + avg + '%';
      }
      function revealHint() {
        const model = monkeytypeModel(input.value, segments[index].text);
        const activeWord = model.words.find(w => w.active);
        if (!activeWord) return;
        const nextPending = activeWord.chars.find(c => c.state === 'pending' && /[\p{L}\p{N}]/u.test(c.ch));
        if (nextPending) {
          input.value += nextPending.ch.toLowerCase();
          saveInput();
        } else {
          const activeIdx = model.words.indexOf(activeWord);
          if (activeIdx + 1 < model.words.length && !input.value.endsWith(' ')) {
            input.value += ' ';
            saveInput();
          }
        }
      }
      function action(name, focusInput = true) {
        if (name === 'blur') { focusWriting = false; input.blur(); view.focus({ preventScroll: true }); return; }
        if (name === 'mask') {
          maskMode = !maskMode;
          try { localStorage.setItem('yd-mask-mode', maskMode ? '1' : '0'); } catch (_) {}
          renderCaption();
          updateControls();
          return;
        }
        if (name === 'trans') {
          transMode = !transMode;
          try { localStorage.setItem('yd-trans-mode', transMode ? '1' : '0'); } catch (_) {}
          renderCaption();
          updateControls();
          return;
        }
        if (name === 'mic') {
          if (shadowMicOn) stopShadowMic(true);
          else void startShadowMic(true);
          return;
        }
        if (name === 'micPick') {
          if (!micMenuEl || !micPickBtn) return;
          const opening = micMenuEl.hidden;
          if (opening) {
            void refreshMicList().then(() => {
              if (!alive || shadowAvailableMics.length < 2) return;
              micMenuEl.hidden = false;
              micPickBtn.setAttribute('aria-expanded', 'true');
            });
          } else {
            closeMicMenu();
          }
          return;
        }
        if (name === 'hint') { if (!isShadowing) revealHint(); return; }
        if (!ready) return;
        if (name === 'rate') {
          rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
          try { localStorage.setItem('yd-playback-rate', String(rate)); } catch (_) {}
          send('rate', { rate });
          updateControls();
          return;
        }
        if (name === 'volumeUp') { send('volume', { delta: 10 }); return; }
        if (name === 'volumeDown') { send('volume', { delta: -10 }); return; }
        if (name === 'previous') startSegment(index - 1, focusInput, { analyzePrevious: false });
        if (name === 'replay') {
          if (isShadowing) attempts.delete(index);
          startSegment(index, focusInput, { analyzePrevious: false });
        }
        if (name === 'toggle') {
          toggle(focusInput);
          if (isShadowing && playing && !shadowMicManualOff) void startShadowMic(false);
        }
        if (name === 'full') {
          toggleFull();
          if (isShadowing && !shadowMicManualOff) void startShadowMic(false);
        }
        if (name === 'next') {
          if (!isShadowing) saveInput(true);
          if (index + 1 < segments.length) startSegment(index + 1, focusInput, { analyzePrevious: isShadowing });
          else {
            if (isShadowing && shadowMicOn) finalizeCueRecording({ analyze: true, background: false, rearm: false });
            fullMode = false;
            send('pause', { token });
            playing = false;
            finished = true;
            updateControls();
            writeStatus(completionSummary());
          }
        }
      }
      function keydown(event) {
        const typing = !isShadowing && event.target === input;
        if (!typing && event.target?.matches?.('input, textarea, [contenteditable="true"]')) return;
        if (isShadowing && !event.ctrlKey && !event.metaKey && !event.altKey && event.code === 'KeyM') {
          event.preventDefault();
          action('mic', false);
          return;
        }
        const name = shortcutAction(event, typing);
        if (!name) return;
        event.preventDefault();
        action(name, typing || event.code === 'Enter');
      }
      function receive(event) {
        if (event.origin !== player.origin || event.source !== iframe.contentWindow) return;
        const data = event.data;
        if (!data || data.channel !== CHANNEL) return;
        if (data.type === 'ready') {
          clearTimeout(timer);
          ready = true;
          if (rate !== 1) send('rate', { rate });
          startSegment(index);
          return;
        }
        if (data.type === 'error') {
          clearTimeout(timer);
          clearTimeout(playbackTimer);
          ready = false;
          playing = false;
          fullMode = false;
          updateControls();
          writeStatus('YouTube bu videoni ichki pleyerda ocholmadi.');
          return;
        }
        if (data.type === 'volume' && Number.isFinite(data.volume)) {
          volPill.textContent = data.volume + '%';
          volPill.hidden = false;
          clearTimeout(volTimer);
          volTimer = setTimeout(() => { if (alive) volPill.hidden = true; }, 1100);
          return;
        }
        if (data.token !== token) return;
        if (data.type === 'time' && Number.isFinite(data.time)) {
          if (Number.isFinite(data.duration) && data.duration > 0) duration = data.duration;
          if (fullMode) {
            currentTime = Math.max(0, Math.min(duration || Infinity, data.time));
            let liveIdx = 0;
            for (let i = segments.length - 1; i >= 0; i--) {
              if (currentTime + 0.12 >= segments[i].start) { liveIdx = i; break; }
            }
            if (liveIdx !== index) {
              index = liveIdx;
              spokenWordIdx = 0;
              renderSegment({ analyzePrevious: isShadowing });
            }
          } else {
            currentTime = Math.max(segments[index].start, Math.min(segments[index].end, data.time));
          }
          const trackWord = isShadowing
            ? !(attempts.get(index)?.shadowWords?.length)
            : (transMode && !input.value.trim());
          if (trackWord) {
            const cue = segments[index];
            const nextWord = spokenWordIndex(cue.text, currentTime, cue.start, cue.end);
            if (nextWord !== spokenWordIdx) {
              spokenWordIdx = nextWord;
              renderCaption();
            }
          }
          updateTimeline();
        }
        if (data.type === 'playing') {
          clearTimeout(playbackTimer);
          playing = true;
          updateControls();
          writeStatus('');
          if (isShadowing && !shadowMicManualOff) void startShadowMic(false);
        }
        if (data.type === 'paused' || data.type === 'finished' || data.type === 'blocked') {
          clearTimeout(playbackTimer);
          playing = false;
          finished = data.type === 'finished';
          if (finished) fullMode = false;
          updateControls();
          if (finished) {
            if (Number.isFinite(data.time)) currentTime = Math.max(segments[index].start, Math.min(duration || Infinity, data.time));
            updateTimeline();
            if (isShadowing && shadowMicOn && shadowRecorder && shadowRecorder.state === 'recording') {
              postCueGrace = true;
              const now = Date.now();
              postCueGraceEnd = now + (recSpeechMs >= 140 ? 2800 : 2400);
              postCueHardCap = now + 14000;
            }
            (focusWriting ? input : view).focus({ preventScroll: true });
          }
          if (data.type === 'blocked') writeStatus('Ijro etish uchun «Ijro» tugmasini bosing (yoki Esc → Space).');
        }
      }
      function seekToRatio(clientX) {
        if (!ready) return;
        const bar = select('progress');
        const rect = bar.getBoundingClientRect();
        if (!rect.width) return;
        const max = Math.max(duration, segments.at(-1).end);
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const target = ratio * max;
        let targetIdx = 0;
        for (let i = segments.length - 1; i >= 0; i--) {
          if (target + 0.12 >= segments[i].start) { targetIdx = i; break; }
        }
        if (fullMode) {
          clearTimeout(playbackTimer);
          currentTime = target;
          index = targetIdx;
          finished = false;
          active = true;
          playing = true;
          token++;
          renderSegment();
          send('full', { start: target, token });
        } else {
          startSegment(targetIdx, false);
        }
      }
      function resumeAudioOnGesture() {
        if (shadowAudioCtx && shadowAudioCtx.state === 'suspended') {
          void shadowAudioCtx.resume().catch(() => {});
        }
      }
      function onDocClick(event) {
        resumeAudioOnGesture();
        if (micMenuEl && !micMenuEl.hidden && !event.target.closest('.yd-mic-wrap')) {
          closeMicMenu();
        }
      }
      if (isShadowing) {
        captionEl.addEventListener('click', event => {
          const wordEl = event.target.closest('[data-sh-detail]');
          if (wordEl && accentTipEl) {
            accentTipEl.textContent = wordEl.dataset.shDetail;
          }
        });
        if (micMenuEl) {
          micMenuEl.addEventListener('click', event => {
            const opt = event.target.closest('[data-mic-id]');
            if (!opt) return;
            const chosen = opt.dataset.micId || '';
            shadowMicId = chosen;
            try { localStorage.setItem(MIC_ID_KEY, chosen); } catch (_) {}
            closeMicMenu();
            void startShadowMic(true, chosen);
          });
        }
        document.addEventListener('click', onDocClick);
        document.addEventListener('keydown', resumeAudioOnGesture);
        if (navigator.mediaDevices?.addEventListener) {
          navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
        }
        void refreshMicList();
      }
      select('progress').addEventListener('click', event => seekToRatio(event.clientX));
      select('.yd-viewer-shield').addEventListener('click', () => action('toggle', false));
      controlsEl.addEventListener('click', event => {
        const btn = event.target.closest('[data-yd-act]');
        if (!btn || btn.disabled) return;
        action(btn.dataset.ydAct, false);
      });
      input.addEventListener('input', () => saveInput());
      input.addEventListener('compositionend', () => saveInput());
      input.addEventListener('focus', () => { focusWriting = true; });
      window.addEventListener('keydown', keydown);
      window.addEventListener('message', receive);
      document.addEventListener('visibilitychange', onVisibilityChange);
      renderSegment();
      writeStatus('Video yuklanmoqda…');
      timer = setTimeout(() => writeStatus('YouTube pleyeri javob bermadi.'), 12000);
      dispose = () => {
        alive = false;
        stopShadowMic(false);
        clearTimeout(timer);
        clearTimeout(playbackTimer);
        clearTimeout(volTimer);
        window.removeEventListener('keydown', keydown);
        window.removeEventListener('message', receive);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (isShadowing) {
          document.removeEventListener('click', onDocClick);
          document.removeEventListener('keydown', resumeAudioOnGesture);
          if (navigator.mediaDevices?.removeEventListener) {
            navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
          }
        }
        iframe.remove();
      };
    },
  });
})();
