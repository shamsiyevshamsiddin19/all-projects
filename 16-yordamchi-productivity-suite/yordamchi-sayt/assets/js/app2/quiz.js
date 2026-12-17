/* Testlar (Quiz) — fanlar/bazalar boshqaruvi, test yechish, ro'yxat rejimi, natija. */
(function () {
  'use strict';

  var Q = {
    subjects: [],
    folders: Object.create(null), // {subjectName: folderName}
    structure: null,           // [{subject, name, full, count}]
    data: null,                // {questions, solved, flags} — joriy baza
    db: '',
    quiz: null,                // {active, index, score}
    list: null,                // {active, rendered, chunkSize, title}
    session: { correct: 0, wrong: 0, total: 0 }
  };

  /* ---------- Yordamchi: sarlavha qatori ---------- */
  function topbar(title, backView, backParams, rightHtml) {
    return '<div class="topbar" style="margin:-16px -15px 12px">' +
      '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: backView, p: backParams || {} }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
      '<h1>' + App.esc(title) + '</h1>' + (rightHtml || '') + '</div>';
  }

  /* LaTeX chegaralari ichida yangi qator saqlanadi. Oddiy matn HTML sifatida bajarilmaydi. */
  var mathPattern = /(\[tex\]([\s\S]*?)\[\/tex\]|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|\\\(([\s\S]*?)\\\)|(?<![\\$])\$(?![\s$])([^$\n]+?)\$(?![\d$]))/gi;
  function mathHtml(text) {
    var parts = String(text == null ? '' : text).split(mathPattern);
    var html = App.esc(parts[0]).replace(/\n/g, '<br>');
    for (var i = 1; i < parts.length; i += 7) {
      var display = parts[i + 2] !== undefined || parts[i + 3] !== undefined;
      var body = parts.slice(i + 1, i + 6).find(function (value) { return value !== undefined; });
      html += '<span style="display:' + (display ? 'block' : 'inline-block') +
        ';max-width:100%;overflow-x:auto;vertical-align:middle">' +
        (display ? '\\[' : '\\(') + App.esc(body) + (display ? '\\]' : '\\)') + '</span>';
      html += App.esc(parts[i + 6]).replace(/\n/g, '<br>');
    }
    return html;
  }

  var mathReady;
  var mathQueue = Promise.resolve();
  function loadMathJax() {
    if (mathReady) return mathReady;
    if (window.MathJax && window.MathJax.typesetPromise) return Promise.resolve(window.MathJax);
    window.MathJax = {
      loader: { load: ['ui/safe'] },
      startup: { typeset: false },
      options: { safeOptions: { allow: { URLs: 'none', classes: 'none', cssIDs: 'none', styles: 'none' } } }
    };
    mathReady = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js';
      script.onload = function () {
        window.MathJax.startup.promise.then(function () { resolve(window.MathJax); }, reject);
      };
      script.onerror = function () { script.remove(); reject(new Error('MathJax yuklanmadi')); };
      document.head.appendChild(script);
    }).catch(function (error) { mathReady = null; throw error; });
    return mathReady;
  }

  function typeset(el) {
    if (!el || !/\\[([]/.test(el.textContent)) return;
    mathQueue = mathQueue.then(function () {
      if (!el.isConnected) return;
      return loadMathJax().then(function (mj) {
        if (el.isConnected) return mj.typesetPromise([el]);
      });
    }).catch(function () {});
  }
  // Grammar mavzu testlari ham shu render/LaTeX yordamchilaridan foydalanadi
  App.mathHtml = mathHtml;
  App.typeset = typeset;

  /* ---------- Savol izohi (IXTIYORIY) ----------
     Savolda izoh bo'lsa — javob berilgandan keyin yuqorida lampa belgisi
     paydo bo'ladi; bosilganda izoh pastki oynada ochiladi. Izohi yo'q
     savollarda lampa umuman ko'rinmaydi (eski xatti-harakat saqlanadi). */
  function hasExpl(q) { return String((q && q.explanation) || '').trim() !== ''; }

  function lampHtml(qid) {
    return '<button class="qlamp hidden" data-act="showExpl" data-arg=\'' + App.arg({ id: qid }) +
      '\' title="Izoh" aria-label="Izoh"><span data-icon="bulb" data-icon-size="17"></span></button>';
  }

  /* Javob berilgach chaqiriladi — izohi bor savolda lampani ko'rsatadi */
  function revealLamp(scope, q) {
    if (!scope || !hasExpl(q)) return;
    var b = scope.querySelector('.qlamp');
    if (b) b.classList.remove('hidden');
  }

  function showWrongFeedback(feed, q) {
    feed.setAttribute('aria-live', 'polite');
    feed.innerHTML = '<div class="qfeed wrong">To‘g‘ri javob: ' + App.esc(q.correct) + ') ' +
      mathHtml(q.options[q.correct]) + '</div>' +
      (hasExpl(q) ? '<div class="qexpl-t" style="padding:12px 13px;border-left:2px solid var(--accent);margin:10px 0">' +
        '<strong>Izoh</strong><div>' + mathHtml(q.explanation) + '</div></div>' : '');
    typeset(feed);
  }

  App.actions.showExpl = function (a) {
    var list = (Q.data && Q.data.questions) || [];
    var q = list.find(function (x) { return String(x.id) === String(a.id); });
    var t = String((q && q.explanation) || '').trim();
    if (!t) return App.toast('Bu savolda izoh yo\'q');
    var sh = App.sheet('<div class="qexpl-t">' + mathHtml(t) + '</div>', { title: 'Izoh' });
    typeset(sh);
  };

  /* ---------- Test matnini parslash (raqamli/#/A)-B)/+- formatlar) ---------- */
  function parseTests(text, issues) {
    var lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    var questions = [], cur = null, lastOption = null, inExpl = false;
    var blockEnd = '', explicitQuestion = false;
    function report(message) {
      if (issues) issues.errors.push(cur.line + '-qator: ' + message);
    }
    function append(line) {
      if (inExpl) cur.explanation += '\n' + line;
      else if (lastOption) cur.options[lastOption] += '\n' + line;
      else cur.text += '\n' + line;
    }
    function watchMath(line) {
      var block = line.match(/^\s*(\[tex\]|\\\[|\$\$)/i);
      if (!block) return;
      var opener = block[1].toLowerCase();
      var closer = opener === '[tex]' ? '[/tex]' : (opener === '$$' ? '$$' : '\\]');
      if (!line.slice(block.index + block[0].length).toLowerCase().includes(closer)) blockEnd = closer;
    }

    function startQuestion(t, line, explicit) {
      finishQuestion();
      cur = { text: String(t || '').trim(), options: {}, correct: '', idx: 0, explanation: '', line: line };
      explicitQuestion = explicit;
      watchMath(cur.text);
      lastOption = null; inExpl = false;
    }
    function finishQuestion() {
      if (!cur) return;
      var cleaned = {};
      Object.keys(cur.options).forEach(function (k) { var v = String(cur.options[k] || '').trim(); if (v) cleaned[k] = v; });
      var keys = Object.keys(cleaned);
      var correct = String(cur.correct || '').trim().toUpperCase();
      if (blockEnd) report('formula yopilmagan.');
      if (!cur.text.trim()) report('savol matni bo‘sh.');
      if (keys.length < 2) report('kamida ikkita variant kiriting.');
      if (correct && !cleaned[correct]) report('Javob: ' + correct + ' variantlarda yo‘q.');
      if (!correct && keys.length && issues) issues.defaults += 1;
      if (cur.text.trim() && keys.length) {
        questions.push({
          text: cur.text.trim(),
          options: cleaned,
          correct: cleaned[correct] ? correct : keys[0],
          explanation: String(cur.explanation || '').trim()
        });
      }
      cur = null; lastOption = null; inExpl = false; blockEnd = '';
    }

    lines.forEach(function (raw, index) {
      var line = raw.trim(); var m;
      if (blockEnd) {
        append(raw);
        if (line.toLowerCase().includes(blockEnd)) blockEnd = '';
        return;
      }
      if (!line) {
        if (cur) append('');
        return;
      }
      if (/^---+$/.test(line)) { finishQuestion(); return; }
      if ((m = line.match(/^(?:savol|question|q)\s*[:.)-]\s*(.*)$/i))) { startQuestion(m[1], index + 1, true); return; }
      if ((m = line.match(/^#\s*(.*)$/))) { startQuestion(m[1], index + 1, true); return; }
      if ((!inExpl || !explicitQuestion) && (m = line.match(/^\d+[.)]\s*(.*)$/))) { startQuestion(m[1], index + 1, false); return; }
      if (!cur) { startQuestion(line, index + 1, false); return; }
      if ((m = line.match(/^(?:javob|answer|correct)\s*[:-]\s*([A-H])\b/i))) {
        var answer = m[1].toUpperCase();
        if (cur.correct && cur.correct !== answer) report('bir nechta to‘g‘ri javob belgilangan.');
        cur.correct = answer; lastOption = null; return;
      }
      if (/^(?:javob|answer|correct)\s*[:-]/i.test(line)) { report('javob harfini A–H orasidan kiriting.'); return; }
      if (inExpl) { watchMath(line); append(line); return; }
      watchMath(line);
      if (/^(?:\[tex\]|\\\[|\$\$)/i.test(line)) { append(raw); return; }
      // IXTIYORIY izoh — "Izoh: ...", "Tushuntirish: ...", "Explanation: ..."
      // Javobdan keyin ko'rsatiladi. Bir necha qator bo'lishi mumkin.
      if ((m = line.match(/^(?:izoh|izox|tushuntirish|explanation|expl|note)\s*[:.-]\s*(.*)$/i))) {
        cur.explanation = m[1].trim(); watchMath(cur.explanation); lastOption = null; inExpl = true; return;
      }
      if ((m = line.match(/^([A-H])[).:-]\s*(.*)$/i))) {
        var key = m[1].toUpperCase();
        if (key in cur.options) report(key + ' varianti takrorlangan.');
        cur.options[key] = m[2].trim(); watchMath(cur.options[key]);
        cur.idx = Math.max(cur.idx, key.charCodeAt(0) - 64); lastOption = key; inExpl = false; return;
      }
      if (/^[+-]\s*/.test(line)) {
        if (cur.idx >= 8) { report('ko‘pi bilan sakkizta variant kiriting.'); return; }
        var k2 = String.fromCharCode(65 + cur.idx++); cur.options[k2] = line.substring(1).trim(); watchMath(cur.options[k2]);
        if (line.charAt(0) === '+') {
          if (cur.correct) report('bir nechta to‘g‘ri javob belgilangan.');
          cur.correct = k2;
        }
        lastOption = k2;
        return;
      }

      if (lastOption) { cur.options[lastOption] = [cur.options[lastOption], line].filter(Boolean).join('\n'); return; }
      cur.text = [cur.text, line].filter(Boolean).join('\n');
    });
    finishQuestion();
    return questions;
  }
  // Grammar moduli ham xuddi shu formatdan foydalanadi
  App.parseTests = parseTests;

  function shuffleOptions(q) {
    var keys = Object.keys(q.options);
    var vals = keys.map(function (k) { return q.options[k]; });
    var correctVal = q.options[q.correct];
    for (var i = vals.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = vals[i]; vals[i] = vals[j]; vals[j] = t; }
    var newOptions = {}, newCorrect = '';
    keys.forEach(function (k, i) { newOptions[k] = vals[i]; if (vals[i] === correctVal) newCorrect = k; });
    return Object.assign({}, q, { options: newOptions, correct: newCorrect });
  }

  /* ---------- Ma'lumot yuklash ---------- */
  function loadStructure(force) {
    if (Q.structure && !force) return Promise.resolve(Q.structure);
    return App.call('get_structure').then(function (j) {
      Q.subjects = Array.isArray(j.subjects) ? j.subjects : [];
      Q.folders = (j.folders && typeof j.folders === 'object') ? j.folders : Object.create(null);
      Q.structure = j.structure || [];
      return Q.structure;
    });
  }
  function loadDB(full) {
    return App.call('get_data', null, { query: 'db=' + encodeURIComponent(full) }).then(function (j) {
      Q.db = full;
      Q.data = {
        questions: j.questions || [], solved: j.solved || [],
        flags: j.flags || {}, wrong: j.wrong || {}
      };
      return Q.data;
    });
  }
  function subjectOf(full) { return full.split('__')[0] || ''; }

  function displayQuizName(name) {
    return String(name || '').replace(/_+/g, ' ');
  }

  function quizListIcon(name, parent) {
    return '<span class="li-ic" aria-hidden="true" style="width:28px;height:28px;background:none;border-radius:50%;overflow:hidden">' +
      subjectIcon(name, parent) + '</span>';
  }

  function folderListIcon(name) {
    var low = String(name || '').replace(/_+/g, ' ').trim().toLowerCase();
    if (/^(tuit|tatu)\b/.test(low)) {
      return '<span class="li-ic" aria-hidden="true" style="width:30px;height:30px;padding:2px;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.25)">' +
        '<img src="assets/icons/tuit-logo.png" alt="" width="26" height="26" style="width:100%;height:100%;object-fit:contain;display:block"></span>';
    }
    return '<span class="li-ic" aria-hidden="true" style="width:30px;height:30px;border-radius:8px;background:rgba(59,130,246,.16);color:#60a5fa">' +
      '<span data-icon="folder" data-icon-size="16"></span></span>';
  }

  function folderParent(p) {
    var s = String(p || ''); var i = s.lastIndexOf('/');
    return i < 0 ? '' : s.slice(0, i);
  }
  function folderBase(p) {
    var s = String(p || ''); var i = s.lastIndexOf('/');
    return i < 0 ? s : s.slice(i + 1);
  }
  function folderChildSeg(cur, path) {
    var p = String(path || '');
    if (cur) {
      if (p.indexOf(cur + '/') !== 0) return null;
      p = p.slice(cur.length + 1);
    }
    if (!p) return null;
    var i = p.indexOf('/');
    return i < 0 ? p : p.slice(0, i);
  }
  function existingFolders() {
    var set = Object.create(null);
    Object.keys(Q.folders || {}).forEach(function (k) {
      var f = String(Q.folders[k] || '').trim();
      while (f) {
        set[f] = true;
        f = folderParent(f);
      }
    });
    return Object.keys(set).sort();
  }

  /* ---------- Fan/baza ikonkasi ----------
     Avval maktab/universitet fanlari uchun emoji jadvali, so'ng texnologiya
     logolari (Learn'dagi 138 talik baza, `TechIcon` orqali — jadval bitta
     nusxada, languages.js'da). Hech biri topilmasa — rangli harf plitkasi. */
  var FAN_EMOJI = [
    [/matem|algebra|geometr|matan|hisob/,        '🧮', '#3B82F6'],
    [/fizik/,                                    '⚛️', '#8B5CF6'],
    [/kimyo|ximiy/,                              '🧪', '#10B981'],
    [/biolog|anatom|botanik|zoolog/,             '🧬', '#22C55E'],
    [/tarix|history/,                            '🏛', '#F59E0B'],
    [/geograf/,                                  '🌍', '#06B6D4'],
    [/ingliz|english/,                           '🇬🇧', '#EF4444'],
    [/rus\b|russk|русск/,                        '🇷🇺', '#6366F1'],
    [/ona tili|adabiyot|o'zbek|ozbek/,           '📖', '#EC4899'],
    [/huquq|konstitu|qonun/,                     '⚖️', '#64748B'],
    [/iqtisod|moliya|buxgalt|menejment|marketing/, '💰', '#F97316'],
    [/tibbiy|meditsin|salomatlik/,               '🩺', '#F43F5E'],
    [/falsafa|mantiq|psixolog|sotsiolog/,        '🧠', '#A855F7'],
    [/sport|jismoniy/,                           '🏅', '#14B8A6'],
    [/harbiy|mudofa|fuqaro muhofaza/,            '🛡', '#78716C'],
    [/din|islom|hadis/,                          '🕌', '#0EA5E9'],
    [/ekolog|atrof muhit/,                       '🌱', '#84CC16']
  ];

  function subjectIcon(name, parent) {
    var s = 28;
    var low = (name || '').replace(/_/g, ' ').toLowerCase();
    for (var i = 0; i < FAN_EMOJI.length; i++) {
      if (FAN_EMOJI[i][0].test(low)) {
        return '<span style="width:' + s + 'px;height:' + s + 'px;border-radius:8px;background:' +
          FAN_EMOJI[i][2] + '22;font-size:16px;display:inline-flex;align-items:center;justify-content:center">' +
          FAN_EMOJI[i][1] + '</span>';
      }
    }
    // Texnologiya logosi — baza nomida topilmasa, fan nomidan ham qidiramiz
    if (window.TechIcon) {
      if (TechIcon.find(low)) return TechIcon.html(low, s);
      if (parent && TechIcon.find(parent.replace(/_/g, ' ').toLowerCase())) {
        return TechIcon.html(parent.replace(/_/g, ' ').toLowerCase(), s);
      }
      return TechIcon.html(name || '?', s);   // rangli harf plitkasi
    }
    return '<span style="width:' + s + 'px;height:' + s + 'px;border-radius:8px;background:var(--accent);' +
      'color:#fff;font-weight:700;font-size:14px;display:inline-flex;align-items:center;justify-content:center">' +
      App.esc((name || '?').charAt(0).toUpperCase()) + '</span>';
  }

  function rangeSettings() {
    try { return JSON.parse(localStorage.getItem('quiz_list_cfg_v1') || '{}') || {}; }
    catch (e) { return {}; }
  }

  function quizCollectionRow(db, mode, icon, title, count, downloadAction) {
    var disabled = count ? '' : ' disabled';
    var downloadLabel = mode === 'wrong' ? 'Xatolarni yuklab olish' : 'Saqlanganlarni yuklab olish';
    return '<div style="display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:8px;align-items:center">' +
      '<button type="button" class="list-row" data-act="playQuiz" data-arg=\'' + App.arg({ mode: mode }) + '\'' + disabled + '>' +
      '<span class="li-ic" data-icon="' + icon + '" data-icon-size="16"></span>' +
      '<span class="li-main"><span class="li-title" style="display:block;white-space:normal">' + title + '</span>' +
      '<span class="li-sub" style="display:block">' + count + ' ta savol</span></span></button>' +
      '<button type="button" class="icon-btn ghost" style="width:44px;height:44px" data-act="' + downloadAction +
      '" data-arg=\'' + App.arg({ db: db }) + '\' aria-label="' + downloadLabel + '" title="' + downloadLabel + '"' + disabled + '>' +
      '<span data-icon="download" data-icon-size="18"></span></button></div>';
  }

  function savedQuestions(data) {
    return data.questions.filter(function (q) { return data.flags[q.id] === 'saved'; });
  }

  App.actions.quizRange = function (a) {
    if (Q.db !== a.db || !Q.data) return App.toast('Baza yuklanmoqda, biroz kuting');
    var total = Q.data.questions.length;
    if (!total) return App.toast('Bu bazada savol yo‘q');
    var wrongCount = Q.data.questions.filter(function (q) { return Q.data.wrong[q.id] > 0; }).length;
    var settings = rangeSettings();
    var saved = settings[a.db] || {};
    function limit(value, fallback) {
      var n = Number(value);
      return Number.isInteger(n) && n > 0 ? Math.min(total, n) : fallback;
    }
    var sh = App.sheet(
      '<form class="quiz-range"><div class="list-label" style="margin-top:0">Savol oralig‘i</div><div class="flex" style="gap:8px;margin-bottom:12px">' +
      '<label class="field" style="flex:1;min-width:0;margin:0"><span>Dan</span><input name="from" class="input" type="number" required min="1" max="' + total + '" value="' + limit(saved.from, 1) + '"></label>' +
      '<label class="field" style="flex:1;min-width:0;margin:0"><span>Gacha</span><input name="to" class="input" type="number" required min="1" max="' + total + '" value="' + limit(saved.to, total) + '"></label>' +
      '</div><button class="btn" type="submit">Qo‘llash</button></form>' +
      '<div class="list-label" style="margin-top:20px">Savollar to‘plami</div>' +
      quizCollectionRow(a.db, 'wrong', 'alert', 'Xatolar ustida ishlash', wrongCount, 'qwDownload') +
      quizCollectionRow(a.db, 'saved', 'bookmark', 'Saqlanganlar', savedQuestions(Q.data).length, 'quizSavedDownload'),
      { title: 'Filtr' });
    var form = sh.querySelector('form');
    form.onsubmit = function (event) {
      event.preventDefault();
      var from = form.elements.from.valueAsNumber;
      var to = form.elements.to.valueAsNumber;
      if (from > to) return App.toast('Boshlang‘ich savol oxirgi savoldan katta bo‘lmasin');
      settings[a.db] = { from: from, to: to };
      try { localStorage.setItem('quiz_list_cfg_v1', JSON.stringify(settings)); } catch (e) {}
      App.closeSheet();
      App.actions.playQuiz({ mode: 'range', from: from, to: to });
    };
  };

  /* =========================================================
     VIEW: fanlar — fanlar ro'yxati (hub)
     ========================================================= */
  App.view('fanlar', {
    nav: 'fanlar',
    render: function (page, params) {
      params = params || {};
      var folder = String(params.folder || '').trim();
      var parentFolder = folderParent(folder);
      var isRO = window.Auth && Auth.isReadOnly && Auth.isReadOnly();
      var addArg = App.arg({ folder: folder });
      var addBtn = isRO ? '' :
        '<button class="icon-btn ghost" data-act="fanAdd" data-arg=\'' + addArg + '\' aria-label="Fan qo\'shish"><span data-icon="plus" data-icon-size="20"></span></button>';
      page.innerHTML = (folder
        ? topbar(displayQuizName(folderBase(folder)), 'fanlar', parentFolder ? { folder: parentFolder } : {}, addBtn)
        : '<div class="topbar" style="margin:-16px -15px 12px"><h1>Testlar</h1>' + addBtn + '</div>') +
        '<div id="fan-list"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);
      loadStructure(true).then(function (structure) {
        var box = App.el('fan-list'); if (!box) return;
        var bySubject = Object.create(null);
        Q.subjects.forEach(function (name) {
          bySubject[name] = { count: 0, dbs: 0, folder: String(Q.folders[name] || '').trim() };
        });
        structure.forEach(function (r) {
          bySubject[r.subject] = bySubject[r.subject] || { count: 0, dbs: 0, folder: String(Q.folders[r.subject] || '').trim() };
          bySubject[r.subject].count += r.count; bySubject[r.subject].dbs += 1;
          bySubject[r.subject].onlyFull = bySubject[r.subject].dbs === 1 ? r.full : '';
        });
        var allSubjects = Object.keys(bySubject).sort();
        var folderStats = Object.create(null);
        var directSubjects = [];
        allSubjects.forEach(function (s) {
          var d = bySubject[s];
          if (d.folder === folder) {
            directSubjects.push(s);
            return;
          }
          var seg = folderChildSeg(folder, d.folder);
          if (!seg) return;
          var childPath = folder ? folder + '/' + seg : seg;
          folderStats[childPath] = folderStats[childPath] || { fans: 0, dbs: 0, count: 0 };
          folderStats[childPath].fans += 1;
          folderStats[childPath].dbs += d.dbs;
          folderStats[childPath].count += d.count;
        });
        var folderPaths = Object.keys(folderStats).sort();
        if (!folderPaths.length && !directSubjects.length) {
          box.innerHTML = '<div class="fan-empty">' +
            App.empty({
              icon: folder ? 'folder' : 'book',
              title: folder ? 'Papka bo‘sh' : 'Hali fanlar yo‘q',
              text: isRO ? '' : (folder ? 'Bu papkaga yangi fan qo‘shing.' : 'Testlarni fan bo‘yicha tartiblang.')
            }) +
            (isRO ? '' : '<button type="button" class="btn sec" data-act="fanAdd" data-arg=\'' + addArg + '\'>Fan qo‘shish</button>') +
            '</div>';
          App.icons(box);
          return;
        }
        var html = folderPaths.map(function (fp) {
          var fs = folderStats[fp];
          var label = folderBase(fp);
          return '<button class="list-row" data-act="go" data-arg=\'' + App.arg({ v: 'fanlar', p: { folder: fp } }) + '\'>' +
            folderListIcon(label) +
            '<div class="li-main"><div class="li-title">' + App.esc(displayQuizName(label)) + '</div><div class="li-sub">' + fs.fans + ' bo‘lim · ' + fs.dbs + ' baza · ' + fs.count + ' savol</div></div>' +
            '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>';
        }).join('');
        html += directSubjects.map(function (s) {
          var d = bySubject[s];
          var target = (d.dbs === 1 && d.onlyFull)
            ? { v: 'quiz_dashboard', p: { db: d.onlyFull, direct: '1' } }
            : { v: 'fanlar_subject', p: { subject: s } };
          var subText = (d.dbs === 1 && d.onlyFull)
            ? (d.count + ' savol')
            : (d.dbs + ' baza · ' + d.count + ' savol');
          return '<button class="list-row" data-act="go" data-arg=\'' + App.arg(target) + '\'>' +
            quizListIcon(s) +
            '<div class="li-main"><div class="li-title">' + App.esc(displayQuizName(s)) + '</div><div class="li-sub">' + subText + '</div></div>' +
            '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>';
        }).join('');
        box.innerHTML = html;
        App.icons(box);
      }).catch(function (err) {
        var box = App.el('fan-list'); if (!box) return;
        box.innerHTML = App.empty({ icon: 'alert', title: 'Yuklab bo‘lmadi', text: (err && err.message) || 'Tarmoq xatosi' });
        App.icons(box);
      });
    }
  });
  App.actions.fanAdd = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var presetFolder = (a && a.folder) ? String(a.folder).trim() : '';
    var folders = existingFolders();
    var dl = '<datalist id="fan-folder-list">' + folders.map(function (f) {
      return '<option value="' + App.esc(displayQuizName(f)) + '">';
    }).join('') + '</datalist>';
    var html =
      '<label class="field"><span>Fan nomi</span><input class="input" id="fan-name-in" placeholder="Masalan: Matematika"></label>' +
      '<label class="field"><span>Papka (ixtiyoriy)</span><input class="input" id="fan-folder-in" list="fan-folder-list" placeholder="Masalan: TUIT yoki Rus-tili/Grammatika" value="' + App.esc(displayQuizName(presetFolder)) + '">' + dl + '</label>' +
      '<div class="btn-row"><button type="button" class="btn sec" data-act="closeSheet">Bekor</button>' +
      '<button type="button" class="btn" id="fan-save-btn">Saqlash</button></div>';
    var sh = App.sheet(html, { title: 'Yangi bo‘lim' });
    var nameIn = sh.querySelector('#fan-name-in');
    var folderIn = sh.querySelector('#fan-folder-in');
    var saveBtn = sh.querySelector('#fan-save-btn');
    setTimeout(function () { nameIn.focus(); }, 280);
    function submit() {
      var name = nameIn.value.trim();
      if (!name) { App.toast('Bo‘lim nomini kiriting'); nameIn.focus(); return; }
      var folderVal = folderIn.value.trim();
      saveBtn.disabled = true;
      App.call('create_fan', { name: name, folder: folderVal }).then(function (result) {
        if (!result.subject) {
          App.toast('Bo‘lim sinxronlash navbatida');
          return;
        }
        App.closeSheet();
        Q.structure = null;
        if (result.folder) Q.folders[result.subject] = result.folder;
        App.toast('Bo‘lim saqlandi');
        if (a && a.stayInFolder && result.folder) {
          App.go('fanlar', { folder: result.folder });
        } else {
          App.go('fanlar_subject', { subject: result.subject });
        }
      }).catch(function (error) {
        App.toast((error && error.message) || 'Bo‘lim saqlanmadi');
      }).finally(function () {
        saveBtn.disabled = false;
      });
    }
    saveBtn.onclick = submit;
    nameIn.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
    folderIn.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
  };

  /* =========================================================
     VIEW: fanlar_subject — bitta fan ichidagi bazalar
     ========================================================= */
  App.view('fanlar_subject', {
    nav: 'fanlar',
    render: function (page, params) {
      var subject = params.subject || '';
      var isRO = window.Auth && Auth.isReadOnly && Auth.isReadOnly();
      var initialFolder = String((Q.folders && Q.folders[subject]) || '').trim();
      var menu = isRO ? '' :
        '<div class="flex" style="gap:2px;margin-left:auto">' +
        '<button type="button" class="icon-btn ghost" data-act="fanSubjectPlus" data-arg=\'' +
        App.arg({ subject: subject }) + '\' aria-label="Qo\'shish" title="Bo‘lim yoki baza qo‘shish">' +
        '<span data-icon="plus" data-icon-size="20"></span></button>' +
        '<button type="button" class="icon-btn ghost" data-act="fanActions" data-arg=\'' +
        App.arg({ subject: subject }) + '\' aria-label="Fan amallari" aria-haspopup="dialog">' +
        '<span data-icon="moreH" data-icon-size="20" style="display:inline-flex;transform:rotate(90deg)"></span></button></div>';
      page.innerHTML = topbar(displayQuizName(subject), 'fanlar', initialFolder ? { folder: initialFolder } : {}, menu) +
        '<div id="db-list"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);
      loadStructure().then(function (structure) {
        var box = App.el('db-list'); if (!box) return;
        var resolvedFolder = String((Q.folders && Q.folders[subject]) || '').trim();
        var backBtn = page.querySelector('.topbar [data-act="go"]');
        if (backBtn && resolvedFolder !== initialFolder) {
          backBtn.setAttribute('data-arg', App.arg({ v: 'fanlar', p: resolvedFolder ? { folder: resolvedFolder } : {} }));
        }
        var dbs = structure.filter(function (r) { return r.subject === subject; });
        if (!dbs.length) {
          var subFolderPath = resolvedFolder ? resolvedFolder + '/' + subject : subject;
          box.innerHTML = '<div class="fan-empty">' +
            App.empty({
              icon: 'file',
              title: 'Baza yo‘q',
              text: isRO ? '' : 'Savollar bazasini yuklang yoki ichki bo‘lim oching.'
            }) +
            (isRO ? '' :
              '<div class="btn-row" style="justify-content:center;gap:8px;flex-wrap:wrap">' +
              '<button type="button" class="btn sec" data-act="dbAdd" data-arg=\'' + App.arg({ subject: subject }) + '\'>Yangi baza yuklash</button>' +
              '<button type="button" class="btn sec" data-act="fanAdd" data-arg=\'' + App.arg({ folder: subFolderPath, stayInFolder: true }) + '\'>Ichki bo‘lim ochish</button>' +
              '</div>') +
            '</div>';
          App.icons(box);
          return;
        }
        box.innerHTML = dbs.map(function (d) {
          return '<div class="list-row">' +
            quizListIcon(d.name, subject) +
            '<button class="li-main li-btn" data-act="go" data-arg=\'' + App.arg({ v: 'quiz_dashboard', p: { db: d.full } }) + '\'>' +
            '<div class="li-title">' + App.esc(displayQuizName(d.name)) + '</div><div class="li-sub">' + d.count + ' savol</div></button>' +
            (isRO ? '' : '<button class="icon-btn ghost" style="width:30px;height:30px" data-act="dbManage" data-arg=\'' + App.arg({ full: d.full, name: d.name }) + '\'><span data-icon="edit" data-icon-size="14"></span></button>') + '</div>';
        }).join('');
        App.icons(box);
      }).catch(function (err) {
        var box = App.el('db-list'); if (!box) return;
        box.innerHTML = App.empty({ icon: 'alert', title: 'Yuklab bo‘lmadi', text: (err && err.message) || 'Tarmoq xatosi' });
        App.icons(box);
      });
    }
  });

  /* Matnli fayldan (.txt) savollarni o'qib, textarea'ga qo'yadi va sonini ko'rsatadi. */
  function attachTxtPicker(sh, fileId, textId, infoId, nameId) {
    var fileEl = sh.querySelector('#' + fileId);
    if (!fileEl) return;
    fileEl.onchange = function (e) {
      var f = e.target.files[0]; if (!f) return;
      var info = sh.querySelector('#' + infoId);
      if (info) { info.textContent = 'O\'qilmoqda...'; info.style.color = 'var(--hint)'; }
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '');
        var input = sh.querySelector('#' + textId);
        input.value = text;
        input.dispatchEvent(new Event('input'));
        var found = parseTests(text).length;
        if (info) {
          info.textContent = found
            ? '✅ ' + f.name + ' — ' + found + ' ta savol topildi'
            : '⚠️ ' + f.name + ' — savol topilmadi, formatni tekshiring';
          info.style.color = found ? 'var(--success)' : 'var(--danger)';
        }
        // Baza nomi bo'sh bo'lsa, fayl nomidan taklif qilamiz
        if (nameId) {
          var nameEl = sh.querySelector('#' + nameId);
          if (nameEl && !nameEl.value.trim()) nameEl.value = f.name.replace(/\.[^.]+$/, '');
        }
      };
      reader.onerror = function () {
        if (info) { info.textContent = '⚠️ Faylni o\'qib bo\'lmadi'; info.style.color = 'var(--danger)'; }
      };
      reader.readAsText(f, 'UTF-8');
    };
  }

  function txtPickerHtml(fileId, infoId) {
    return '<button class="btn sec" type="button" onclick="document.getElementById(\'' + fileId + '\').click()" style="margin-bottom:10px">' +
      '<span data-icon="upload" data-icon-size="16"></span>Fayldan yuklash (.txt)</button>' +
      '<input type="file" id="' + fileId + '" hidden accept=".txt,text/plain">' +
      '<p class="muted" id="' + infoId + '" style="font-size:12px;margin:-4px 1px 12px"></p>';
  }

  var quizTemplate = [
    'Savol: [tex]\\frac{2}{3}+\\frac{1}{6}[/tex] ni hisoblang.',
    'A) [tex]\\frac{3}{9}[/tex]',
    'B) [tex]\\frac{5}{6}[/tex]',
    'C) 1',
    'Javob: B',
    'Izoh: Umumiy maxraj 6 bo‘ladi.',
    '$$',
    '\\frac{4}{6}+\\frac{1}{6}=\\frac{5}{6}',
    '$$',
    '---',
    'Savol: [tex]x^2=9[/tex] tenglamaning musbat yechimi qaysi?',
    'A) 3',
    'B) 9',
    'Javob: A',
    'Izoh: [tex]3^2=9[/tex].'
  ].join('\n');

  function uploadGuide() {
    return '<details style="margin:0 0 12px">' +
      '<summary style="cursor:pointer;padding:6px 0">Test formati va formulalar</summary>' +
      '<p class="muted">Har bir savolni «Savol:» bilan boshlang. Variantlarni A), B), C) shaklida yozing. ' +
      '«Javob: B» to‘g‘ri variantni belgilaydi. «Izoh:»dan keyin yechimni bir necha qatorda yozish mumkin.</p>' +
      '<p class="muted"><code>[tex]…[/tex]</code> — satr ichidagi formula. Alohida formula uchun ' +
      'ikki tomondan <code>$$</code> qo‘ying. Savollar orasiga <code>---</code> yozishingiz mumkin.</p>' +
      '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">' + App.esc(quizTemplate) + '</pre>' +
      '<button class="btn sec sm" type="button" data-quiz-template>Namuna .txt</button></details>' +
      '<p class="muted" data-quiz-validation role="status"></p>' +
      '<details style="margin:0 0 12px"><summary style="cursor:pointer;padding:6px 0">Oldindan ko‘rish</summary>' +
      '<div data-quiz-preview></div></details>';
  }

  function setupQuizUpload(sh, textId) {
    var input = sh.querySelector('#' + textId);
    var status = sh.querySelector('[data-quiz-validation]');
    var preview = sh.querySelector('[data-quiz-preview]');
    var details = preview.parentElement;
    var timer;
    sh.querySelector('[data-quiz-template]').onclick = function () {
      App.download('test-namuna.txt', quizTemplate, 'text/plain');
    };

    function validate() {
      var issues = { errors: [], defaults: 0 };
      var questions = parseTests(input.value, issues);
      status.style.color = issues.errors.length ? 'var(--danger)' : '';
      status.textContent = issues.errors.length
        ? issues.errors.slice(0, 3).join(' ') + (issues.errors.length > 3 ? ' Yana ' + (issues.errors.length - 3) + ' ta xato.' : '')
        : (questions.length ? questions.length + ' ta savol · ' + questions.filter(hasExpl).length + ' ta izoh' +
          (issues.defaults ? ' · ' + issues.defaults + ' ta savolda birinchi variant javob sifatida olindi' : '') : '');
      if (details.open) {
        preview.innerHTML = questions.slice(0, 3).map(function (q, i) {
          return '<div class="qcard" style="margin-bottom:8px"><strong>' + (i + 1) + '. </strong>' + mathHtml(q.text) +
            Object.keys(q.options).map(function (k) {
              return '<div style="margin-top:4px;color:' + (k === q.correct ? 'var(--success)' : 'var(--text)') +
                '">' + k + ') ' + mathHtml(q.options[k]) + (k === q.correct ? ' ✓' : '') + '</div>';
            }).join('') + (hasExpl(q) ? '<p class="qexpl-t"><strong>Izoh:</strong> ' + mathHtml(q.explanation) + '</p>' : '') + '</div>';
        }).join('') + (questions.length > 3 ? '<p class="muted">Birinchi 3 ta savol ko‘rsatildi.</p>' : '');
        typeset(preview);
      }
      return issues.errors.length ? [] : questions;
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(validate, 180);
    });
    details.addEventListener('toggle', function () { if (details.open) validate(); });
    return validate;
  }

  App.actions.dbAdd = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var html =
      '<label class="field"><span>Baza nomi</span><input class="input" id="db-name" placeholder="Masalan: 1-variant"></label>' +
      txtPickerHtml('db-file', 'db-file-info') +
      '<label class="field"><span>Savollar matni</span><textarea class="textarea" id="db-text" rows="9" placeholder="1. Savol matni&#10;A) Variant&#10;B) Variant&#10;Javob: A&#10;&#10;yoki&#10;&#10;#Savol&#10;- Noto\'g\'ri&#10;+ To\'g\'ri"></textarea></label>' +
      uploadGuide() +
      '<button class="btn" id="db-save">Saqlash</button>';
    var sh = App.sheet(html, { title: 'Yangi baza — ' + displayQuizName(a.subject) });
    attachTxtPicker(sh, 'db-file', 'db-text', 'db-file-info', 'db-name');
    var validate = setupQuizUpload(sh, 'db-text');
    sh.querySelector('#db-save').onclick = function () {
      var name = sh.querySelector('#db-name').value.trim();
      if (!name) return App.toast('Baza nomini kiriting');
      var qs = validate();
      if (!qs.length) return App.toast('Savol topilmadi — formatni tekshiring');
      var full = a.subject + '__' + name.replace(/\s+/g, '_');
      var saveButton = this;
      saveButton.disabled = true;
      App.call('create_db', { name: full }).then(function () {
        return App.call('upload_base', { questions: qs }, { query: 'db=' + encodeURIComponent(full) });
      }).then(function (res) {
        App.closeSheet(); App.toast('✅ ' + res.count + ' ta savol saqlandi');
        loadStructure(true).then(App.reload);
      }).catch(function (e) { App.toast('⚠️ ' + e.message); })
        .finally(function () { saveButton.disabled = false; });
    };
  };

  App.actions.dbManage = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var html =
      '<button class="list-row" data-act="dbRename" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="edit" data-icon-size="15"></span><div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      '<button class="list-row" data-act="dbReplace" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="upload" data-icon-size="15"></span><div class="li-main"><div class="li-title">Savollarni yangilash</div></div></button>' +
      '<button class="list-row" data-act="dbDelete" data-arg=\'' + App.arg(a) + '\' style="color:var(--danger)"><span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="trash" data-icon-size="15"></span><div class="li-main"><div class="li-title" style="color:var(--danger)">Bazani o\'chirish</div></div></button>';
    App.sheet(html, { title: displayQuizName(a.name) });
  };
  App.actions.dbRename = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    App.prompt({ title: 'Nomini o\'zgartirish', label: 'Yangi nom', value: displayQuizName(a.name) }, function (name) {
      var subject = subjectOf(a.full);
      App.call('rename_db', { old: a.full, new: subject + '__' + name.replace(/\s+/g, '_') })
        .then(function () { loadStructure(true).then(App.reload); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    });
  };
  App.actions.dbReplace = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    var html = txtPickerHtml('db-file2', 'db-file2-info') +
      '<label class="field"><span>Yangi savollar matni (eskisi almashadi)</span><textarea class="textarea" id="db-text2" rows="9"></textarea></label>' +
      uploadGuide() +
      '<button class="btn" id="db-save2">Saqlash</button>';
    var sh = App.sheet(html, { title: 'Savollarni yangilash' });
    attachTxtPicker(sh, 'db-file2', 'db-text2', 'db-file2-info', null);
    var validate = setupQuizUpload(sh, 'db-text2');
    sh.querySelector('#db-save2').onclick = function () {
      var qs = validate();
      if (!qs.length) return App.toast('Savollar matni va formatini tekshiring');
      var saveButton = this;
      saveButton.disabled = true;
      App.call('upload_base', { questions: qs }, { query: 'db=' + encodeURIComponent(a.full) })
        .then(function (res) { App.closeSheet(); App.toast('✅ ' + res.count + ' ta savol saqlandi'); loadStructure(true).then(App.reload); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); })
        .finally(function () { saveButton.disabled = false; });
    };
  };
  App.actions.dbDelete = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.confirm('"' + displayQuizName(a.name) + '" bazasi butunlay o\'chiriladi.', function () {
      App.call('delete_db', { name: a.full })
        .then(function () { loadStructure(true).then(App.reload); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    }, { danger: true, yes: 'O\'chirish' });
  };

  App.actions.fanSubjectPlus = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) return;
    var curFolder = String((Q.folders && Q.folders[a.subject]) || '').trim();
    var subFolderPath = curFolder ? curFolder + '/' + a.subject : a.subject;
    var html =
      '<button type="button" class="list-row" data-act="dbAdd" data-arg=\'' + App.arg({ subject: a.subject }) + '\'>' +
      '<span class="li-ic" data-icon="upload" data-icon-size="16"></span>' +
      '<div class="li-main"><div class="li-title">Yangi baza yuklash</div><div class="li-sub">.txt fayl yoki matndan savollar qo‘shish</div></div></button>' +
      '<button type="button" class="list-row" data-act="fanAdd" data-arg=\'' + App.arg({ folder: subFolderPath, stayInFolder: true }) + '\'>' +
      '<span class="li-ic" data-icon="folderPlus" data-icon-size="16"></span>' +
      '<div class="li-main"><div class="li-title">Ichki bo‘lim ochish</div><div class="li-sub">Shu bo‘lim ichida yangi papka / bo‘lim yaratish</div></div></button>';
    App.sheet(html, { title: displayQuizName(a.subject) });
  };
  App.actions.fanActions = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) return;
    var arg = App.arg(a);
    var html =
      '<button type="button" class="list-row" data-act="dbAdd" data-arg=\'' + arg + '\'>' +
      '<span class="li-ic" data-icon="plus" data-icon-size="16"></span>' +
      '<div class="li-main"><div class="li-title">Yangi baza</div></div></button>' +
      '<button type="button" class="list-row" data-act="fanManage" data-arg=\'' + arg + '\'>' +
      '<span class="li-ic" data-icon="settings" data-icon-size="16"></span>' +
      '<div class="li-main"><div class="li-title">Fanni boshqarish</div></div></button>';
    App.sheet(html, { title: displayQuizName(a.subject) });
  };
  App.actions.fanManage = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    var html =
      '<button class="list-row" data-act="fanRename" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="edit" data-icon-size="15"></span><div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      '<button class="list-row" data-act="fanMove" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" data-icon="folder" data-icon-size="15"></span><div class="li-main"><div class="li-title">Papkaga ko\'chirish</div></div></button>' +
      '<button class="list-row" data-act="fanDelete" data-arg=\'' + App.arg(a) + '\'><span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="trash" data-icon-size="15"></span><div class="li-main"><div class="li-title" style="color:var(--danger)">Fanni (barcha bazalari bilan) o\'chirish</div></div></button>';
    App.sheet(html, { title: displayQuizName(a.subject) });
  };
  App.actions.fanMove = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    var cur = String((Q.folders && Q.folders[a.subject]) || '').trim();
    var folders = existingFolders();
    var dl = '<datalist id="fan-move-list">' + folders.map(function (f) {
      return '<option value="' + App.esc(displayQuizName(f)) + '">';
    }).join('') + '</datalist>';
    var html =
      '<label class="field"><span>Papka nomi (bo‘sh = asosiy ro‘yxat)</span>' +
      '<input class="input" id="fan-move-in" list="fan-move-list" placeholder="Masalan: TUIT" value="' + App.esc(displayQuizName(cur)) + '">' + dl + '</label>' +
      '<div class="btn-row"><button type="button" class="btn sec" data-act="closeSheet">Bekor</button>' +
      '<button type="button" class="btn" id="fan-move-ok">Saqlash</button></div>';
    var sh = App.sheet(html, { title: 'Papkaga ko\'chirish' });
    var inp = sh.querySelector('#fan-move-in');
    var ok = sh.querySelector('#fan-move-ok');
    setTimeout(function () { inp.focus(); }, 280);
    function submit() {
      ok.disabled = true;
      App.call('move_fan', { fan: a.subject, folder: inp.value.trim() }).then(function (res) {
        App.closeSheet();
        Q.structure = null;
        if (res.folder) Q.folders[a.subject] = res.folder; else delete Q.folders[a.subject];
        App.toast(res.folder ? '«' + displayQuizName(res.folder) + '» papkasiga ko‘chirildi' : 'Asosiy ro‘yxatga chiqarildi');
        App.go('fanlar', res.folder ? { folder: res.folder } : {});
      }).catch(function (e) { App.toast('⚠️ ' + e.message); })
        .finally(function () { ok.disabled = false; });
    }
    ok.onclick = submit;
    inp.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
  };
  App.actions.fanRename = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.closeSheet();
    App.prompt({ title: 'Fan nomini o\'zgartirish', label: 'Yangi nom', value: displayQuizName(a.subject) }, function (name) {
      App.call('rename_fan', { old: a.subject, new: name.replace(/\s+/g, '_') })
        .then(function (res) {
          var folder = (res && res.folder) || String((Q.folders && Q.folders[a.subject]) || '').trim();
          Q.structure = null;
          App.go('fanlar', folder ? { folder: folder } : {});
        })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    });
  };
  App.actions.fanDelete = function (a) {
    if (window.Auth && Auth.isReadOnly && Auth.isReadOnly()) { App.toast("Faqat administrator uchun"); return; }
    App.confirm('"' + displayQuizName(a.subject) + '" fani va undagi BARCHA bazalar o\'chiriladi.', function () {
      var folder = String((Q.folders && Q.folders[a.subject]) || '').trim();
      App.call('delete_fan', { fan: a.subject })
        .then(function () { Q.structure = null; App.go('fanlar', folder ? { folder: folder } : {}); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    }, { danger: true, yes: 'O\'chirish' });
  };

  /* =========================================================
     VIEW: quiz_dashboard — test paneli
     ========================================================= */
  App.view('quiz_dashboard', {
    nav: 'fanlar',
    render: function (page, params) {
      var full = params.db || '';
      var subj = subjectOf(full);
      var isDirect = params.direct === '1';
      var arg = App.arg({ db: full });
      var rightHtml =
        '<button type="button" class="icon-btn ghost" data-act="quizActions" data-arg=\'' + arg + '\' ' +
        'aria-label="Baza amallari" aria-haspopup="dialog"><span data-icon="moreH" data-icon-size="20" style="display:inline-flex;transform:rotate(90deg)"></span></button>';
      var backFolder = String((Q.folders && Q.folders[subj]) || '').trim();
      var backView = isDirect ? 'fanlar' : 'fanlar_subject';
      var backParams = isDirect ? (backFolder ? { folder: backFolder } : {}) : { subject: subj };
      var title = isDirect ? displayQuizName(subj) : qwBaseLabel(full);
      page.innerHTML = topbar(title, backView, backParams, rightHtml) +
        '<div class="stat-strip" id="qd-stats"></div>' +
        '<div class="btn-row" style="flex-direction:column;gap:10px">' +
        '<button type="button" class="btn sec sm" style="width:auto;align-self:flex-start" data-act="quizRange" data-arg=\'' + arg + '\'>' +
        '<span data-icon="sliders" data-icon-size="16"></span>Filtr</button>' +
        '<button class="btn" data-act="playQuiz" data-arg=\'{"mode":"all"}\'>Bittalab ishlash</button>' +
        '<button class="btn sec" data-act="playList" data-arg=\'{"mode":"all"}\'>Ro\'yxat (barchasi)</button>' +
        '<button class="btn sec" data-act="playList" data-arg=\'{"mode":"random"}\'>Imtihon topshirish</button>' +
        '</div>' +
        '<details class="qd-history-details" style="margin-top:16px">' +
        '<summary style="cursor:pointer;padding:14px 2px;font-weight:700">Natijalar tarixi</summary>' +
        '<div id="qd-history"><div class="load-wrap"><div class="spinner"></div></div></div></details>';
      App.icons(page);
      loadDB(full).then(function (d) {
        var box = App.el('qd-stats');
        var wrongCount = Object.keys(d.wrong || {}).length;
        if (box) {
          box.innerHTML =
            '<div class="s"><div class="n">' + d.questions.length + '</div><div class="l">Jami savol</div></div>' +
            '<div class="s"><div class="n">' + d.solved.length + '</div><div class="l">Yechilgan</div></div>' +
            '<div class="s"><div class="n" style="color:' + (wrongCount ? 'var(--danger)' : 'var(--text)') + '">' + wrongCount + '</div><div class="l">Xato</div></div>' +
            '<div class="s"><div class="n">' + savedQuestions(d).length + '</div><div class="l">Saqlangan</div></div>';
        }
      });
      var history = page.querySelector('.qd-history-details');
      history.addEventListener('toggle', function loadHistory() {
        if (!history.open) return;
        history.removeEventListener('toggle', loadHistory);
        renderQuizHistory(full, history.querySelector('#qd-history'));
      });
    }
  });

  App.actions.quizActions = function (a) {
    var dbArg = App.arg(a);
    var manageArg = App.arg({ v: 'quiz_manage', p: { db: a.db } });
    App.sheet(
      '<button type="button" class="list-row" data-act="qwVersions" data-arg=\'' + dbArg + '\'>' +
      '<span class="li-ic" data-icon="clock" data-icon-size="16"></span><span class="li-main">Xatolar versiyalari</span></button>' +
      '<button type="button" class="list-row" data-act="go" data-arg=\'' + manageArg + '\'>' +
      '<span class="li-ic" data-icon="edit" data-icon-size="16"></span><span class="li-main">Savollarni boshqarish</span></button>' +
      '<button type="button" class="list-row" data-act="resetHistory" data-arg=\'' + dbArg + '\' style="color:var(--danger)">' +
      '<span class="li-ic" data-icon="trash" data-icon-size="16"></span><span class="li-main">Tarixni tozalash</span></button>',
      { title: 'Baza amallari' });
  };

  /* Natijalar tarixi — oxirgi sessiyalar va o'sish ko'rsatkichi */
  function renderQuizHistory(full, box) {
    App.call('get_quiz_results', null, { query: 'db=' + encodeURIComponent(full) }).then(function (j) {
      var rows = j.results || [];
      if (!rows.length) {
        box.innerHTML = '<p class="muted" style="font-size:13px;margin:2px 1px">Hali test yakunlanmagan. Birinchi natijadan keyin shu yerda o\'sish ko\'rinadi.</p>';
        return;
      }
      var best = 0, sum = 0;
      rows.forEach(function (r) { if (r.percent > best) best = r.percent; sum += r.percent; });
      var avg = Math.round(sum / rows.length);

      box.innerHTML =
        '<div class="stat-strip" style="margin:0 0 12px">' +
        '<div class="s"><div class="n">' + rows.length + '</div><div class="l">Sessiya</div></div>' +
        '<div class="s"><div class="n">' + avg + '%</div><div class="l">O\'rtacha</div></div>' +
        '<div class="s"><div class="n" style="color:var(--success)">' + best + '%</div><div class="l">Eng yaxshi</div></div>' +
        '</div>' +
        '<div class="qh-bars">' + rows.slice(0, 12).reverse().map(function (r) {
          var col = r.percent >= 80 ? 'var(--success)' : (r.percent >= 50 ? 'var(--warn)' : 'var(--danger)');
          return '<div class="qh-bar" title="' + App.esc(r.at + ' — ' + r.percent + '%') + '">' +
            '<i style="height:' + Math.max(4, r.percent) + '%;background:' + col + '"></i></div>';
        }).join('') + '</div>' +
        rows.slice(0, 5).map(function (r) {
          var col = r.percent >= 80 ? 'var(--success)' : (r.percent >= 50 ? 'var(--warn)' : 'var(--danger)');
          return '<div class="list-row"><div class="li-main"><div class="li-title" style="font-size:13.5px">' +
            r.correct + '/' + r.total + ' to\'g\'ri</div><div class="li-sub">' + App.esc(r.at) + '</div></div>' +
            '<span class="li-val" style="color:' + col + ';font-weight:800">' + r.percent + '%</span></div>';
        }).join('');
    }).catch(function () {
      if (box) box.innerHTML = '<p class="muted" style="font-size:13px;margin:2px 1px">Tarixni yuklab bo\'lmadi.</p>';
    });
  }

  /* =========================================================
     VIEW: quiz_manage — savollarni qidirish va yakka tahrirlash
     ========================================================= */
  App.view('quiz_manage', {
    nav: 'fanlar',
    render: function (page, params) {
      var full = params.db || '';
      page.innerHTML = topbar('Savollar', 'quiz_dashboard', { db: full }) +
        '<div class="flex" style="gap:8px;margin-bottom:12px">' +
        '<input class="input" id="qm-q" placeholder="Savol yoki variant bo\'yicha qidirish..." style="flex:1">' +
        '<button class="icon-btn" id="qm-add" title="Savol qo\'shish"><span data-icon="plus" data-icon-size="18"></span></button></div>' +
        '<p class="muted" id="qm-count" style="font-size:12.5px;margin:0 0 8px"></p>' +
        '<div id="qm-list"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);

      var render = function () {
        var box = App.el('qm-list'); if (!box) return;
        var all = (Q.data && Q.data.questions) || [];
        var q = (App.el('qm-q').value || '').trim().toLowerCase();
        var shown = q ? all.filter(function (x) {
          var hay = (x.text + ' ' + Object.keys(x.options).map(function (k) { return x.options[k]; }).join(' ')).toLowerCase();
          return hay.indexOf(q) >= 0;
        }) : all;

        App.el('qm-count').textContent = q ? shown.length + ' ta topildi (jami ' + all.length + ')' : all.length + ' ta savol';
        if (!shown.length) {
          box.innerHTML = App.empty({ icon: 'book', title: q ? 'Topilmadi' : 'Savol yo\'q', text: q ? 'Boshqa so\'z bilan qidiring.' : '+ tugmasi bilan qo\'shing.' });
          App.icons(box); return;
        }
        // Ro'yxat uzun bo'lishi mumkin — birinchi 100 tasi ko'rsatiladi
        box.innerHTML = shown.slice(0, 100).map(function (x) {
          var n = all.indexOf(x) + 1;
          return '<button class="list-row" data-qid="' + x.id + '">' +
            '<span class="li-val" style="align-self:flex-start;min-width:26px">' + n + '</span>' +
            '<div class="li-main"><div class="li-title" style="white-space:normal">' + App.esc(x.text.slice(0, 90)) + '</div>' +
            '<div class="li-sub">To\'g\'ri: ' + App.esc(x.correct) + ' · ' + Object.keys(x.options).length + ' variant</div></div>' +
            '<span class="li-chev" data-icon="edit" data-icon-size="15"></span></button>';
        }).join('') +
          (shown.length > 100 ? '<p class="muted" style="font-size:12px;text-align:center;margin:12px 0">Yana ' + (shown.length - 100) + ' ta — qidiruv bilan toraytiring</p>' : '');
        App.icons(box);
        box.querySelectorAll('.list-row').forEach(function (b) {
          b.onclick = function () { questionSheet(page, full, b.getAttribute('data-qid'), render); };
        });
      };

      App.el('qm-q').oninput = render;
      App.el('qm-add').onclick = function () { questionSheet(page, full, null, render); };
      if (Q.db === full && Q.data) render(); else loadDB(full).then(render);
    }
  });

  function questionSheet(page, full, qid, onDone) {
    var isNew = !qid;
    var qq = isNew ? { text: '', options: { A: '', B: '', C: '', D: '' }, correct: 'A', explanation: '' }
      : Q.data.questions.find(function (x) { return String(x.id) === String(qid); });
    if (!qq) return;
    var keys = isNew ? ['A', 'B', 'C', 'D'] : Object.keys(qq.options);

    var html =
      '<label class="field"><span>Savol matni</span><textarea class="textarea" id="qs-text" rows="3">' + App.esc(qq.text) + '</textarea></label>' +
      '<div class="list-label" style="margin-top:2px">Variantlar (to\'g\'risini belgilang)</div>' +
      keys.map(function (k) {
        return '<div class="flex" style="gap:8px;margin-bottom:8px">' +
          '<button type="button" class="qs-pick' + (k === qq.correct ? ' sel' : '') + '" data-k="' + k + '">' + k + '</button>' +
          '<input class="input qs-opt" data-k="' + k + '" value="' + App.esc(qq.options[k] || '') + '" style="flex:1"></div>';
      }).join('') +
      '<label class="field"><span>Izoh (ixtiyoriy)</span>' +
      '<textarea class="textarea" id="qs-expl" rows="3" placeholder="Javob berilgandan keyin ko\'rsatiladi. Bo\'sh qoldirsangiz ham bo\'ladi.">' +
      App.esc(qq.explanation || '') + '</textarea></label>' +
      (isNew ? '<button class="btn" id="qs-save" style="margin-top:8px">Qo\'shish</button>'
        : '<div class="btn-row"><button class="btn danger" id="qs-del">O\'chirish</button><button class="btn" id="qs-save">Saqlash</button></div>');
    var sh = App.sheet(html, { title: isNew ? 'Yangi savol' : 'Savolni tahrirlash' });

    var correct = qq.correct;
    sh.querySelectorAll('.qs-pick').forEach(function (b) {
      b.onclick = function () {
        sh.querySelectorAll('.qs-pick').forEach(function (x) { x.classList.remove('sel'); });
        b.classList.add('sel'); correct = b.getAttribute('data-k');
      };
    });

    sh.querySelector('#qs-save').onclick = function () {
      var text = sh.querySelector('#qs-text').value.trim();
      if (!text) return App.toast('Savol matnini kiriting');
      var options = {};
      sh.querySelectorAll('.qs-opt').forEach(function (i) {
        var v = i.value.trim();
        if (v) options[i.getAttribute('data-k')] = v;
      });
      if (Object.keys(options).length < 2) return App.toast('Kamida 2 ta variant kerak');
      if (!options[correct]) return App.toast('To\'g\'ri javob bo\'sh variantga belgilangan');

      var explEl = sh.querySelector('#qs-expl');
      var action = isNew ? 'add_question' : 'edit_question';
      var payload = {
        text: text, options: options, correct: correct,
        explanation: explEl ? explEl.value.trim() : ''
      };
      if (!isNew) payload.id = qq.id;
      App.call(action, payload, { query: 'db=' + encodeURIComponent(full) }).then(function () {
        App.closeSheet(); App.toast('✅ Saqlandi');
        loadDB(full).then(onDone);
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    };

    if (!isNew) {
      sh.querySelector('#qs-del').onclick = function () {
        App.confirm('Bu savol o\'chirilsinmi?', function () {
          App.call('delete_question', { id: qq.id }, { query: 'db=' + encodeURIComponent(full) }).then(function () {
            App.closeSheet(); App.toast('O\'chirildi');
            loadDB(full).then(onDone);
          }).catch(function (e) { App.toast('⚠️ ' + e.message); });
        }, { danger: true, yes: 'O\'chirish' });
      };
    }
  }

  App.actions.resetHistory = function (a) {
    var db = a.db;
    App.confirm('Bu bazadagi barcha yechilgan/saqlangan belgilar o\'chadi. Bu amalni ortga qaytarib bo\'lmaydi.', function () {
      App.confirm('Rostdan ham ishonchingiz komilmi? Progress butunlay yo\'qoladi.', function () {
        App.call('reset_history', null, { query: 'db=' + encodeURIComponent(db) }).then(function () {
          App.toast('✅ Tozalandi'); App.reload();
        });
      }, { danger: true, yes: 'Ha, albatta o\'chirilsin', title: 'So\'nggi tasdiq' });
    }, { danger: true, yes: 'Davom etish' });
  };

  /* =========================================================
     Bitta-bitta o'ynash (quiz_play)
     ========================================================= */
  App.actions.playQuiz = function (a) {
    if (!Q.data) return App.toast('Baza yuklanmoqda, biroz kuting');
    Q.session = { correct: 0, wrong: 0, total: 0, startedAt: Date.now() };
    var all = Q.data.questions, solvedIds = Q.data.solved || [];
    var wrong = Q.data.wrong || {};
    var set;
    if (a.mode === 'range') {
      set = all.slice(a.from - 1, a.to);
      if (!set.length) return App.toast('Bu oraliqda savol yo‘q');
    } else if (a.mode === 'saved') {
      set = savedQuestions(Q.data);
      if (!set.length) return App.toast('Saqlangan savollar yo\'q');
    } else if (a.mode === 'wrong') {
      // Ko'p xato qilingan savol oldinroq chiqadi
      set = all.filter(function (q) { return wrong[q.id] > 0; })
        .sort(function (x, y) { return (wrong[y.id] || 0) - (wrong[x.id] || 0); });
      if (!set.length) return App.toast('Xato qilingan savollar yo\'q');
    } else {
      var avail = all.filter(function (q) { return solvedIds.indexOf(q.id) === -1; });
      if (!avail.length) return App.toast('Barcha savollar yechilgan!');
      set = avail;
    }
    set = set.map(shuffleOptions);
    Q.session.total = set.length;
    Q.session.mode = a.mode || '';
    Q.quiz = { active: set, index: 0, score: 0, answered: false, src: a.mode === 'wrong' ? 'wrong' : '' };
    App.go('quiz_play', { db: Q.db });
  };

  /* `Q.quiz`/`Q.list` — faqat XOTIRADAGI sessiya, sahifa yangilanganda yo'qoladi.
     Router esa oxirgi hashni tiklaydi (`#quiz_play?db=...`), shuning uchun
     sahifa yangilangach yoki telefon ilovani fondan o'chirib qaytganda
     bu view'lar bo'sh holatga urilib QIZIL XATO kartasini chiqarardi.
     Endi jimgina panelga qaytariladi. */
  function sessionGate(state, page) {
    if (state && state.active && state.active.length) return true;
    App.toast('Sessiya tugagan — qaytadan boshlang');
    setTimeout(function () { App.go('quiz_dashboard', Q.db ? { db: Q.db } : {}); }, 0);
    if (page) page.innerHTML = '';
    return false;
  }

  App.view('quiz_play', {
    render: function (page) {
      if (!sessionGate(Q.quiz, page)) return;
      renderQuestion(page);
    }
  });

  function renderQuestion(page) {
    var quiz = Q.quiz, q = quiz.active[quiz.index];
    if (!q) return finishSession();
    quiz.answered = false;
    var pct = Math.round(((quiz.index + 1) / quiz.active.length) * 100);
    page.innerHTML =
      '<div class="topbar" style="margin:-16px -15px 12px"><button class="icon-btn ghost" data-act="finishQuiz"><span data-icon="x" data-icon-size="18"></span></button>' +
      '<h1>' + (quiz.index + 1) + ' / ' + quiz.active.length + '</h1>' +
      lampHtml(q.id) +
      '<span class="sub" style="font-weight:700;color:var(--success)">' + quiz.score + '</span></div>' +
      '<div class="qprog"><div class="bar"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="qtext" id="q-text"></div>' +
      '<div id="q-opts"></div>' +
      '<div id="q-feed" aria-live="polite"></div>' +
      '<button class="btn hidden" id="q-next" data-act="nextQuestion">Keyingi savol</button>' +
      '<button class="btn ghost" id="q-skip" data-act="skipQuestion">O\'tkazib yuborish</button>';
    var textEl = App.el('q-text'); textEl.innerHTML = mathHtml(q.text); typeset(textEl);
    var opts = App.el('q-opts');
    opts.innerHTML = Object.keys(q.options).map(function (k) {
      return '<button class="qopt" data-key="' + k + '"><b>' + k + ')</b><span class="qopt-t"></span></button>';
    }).join('');
    Object.keys(q.options).forEach(function (k) {
      opts.querySelector('[data-key="' + k + '"] .qopt-t').innerHTML = mathHtml(q.options[k]);
    });
    typeset(opts);
    opts.querySelectorAll('.qopt').forEach(function (btn) {
      btn.onclick = function () { checkAnswer(page, btn.getAttribute('data-key'), q); };
    });
    bindQuizKeys(page, q);
  }

  /* Klaviatura (desktop): 1-4 yoki A-D javob, Enter/bo'shliq keyingisi */
  function bindQuizKeys(page, q) {
    if (window._quizKeyHandler) document.removeEventListener('keydown', window._quizKeyHandler);
    window._quizKeyHandler = function (e) {
      if (!document.getElementById('q-opts')) {   // test ekranidan chiqilgan
        document.removeEventListener('keydown', window._quizKeyHandler);
        window._quizKeyHandler = null;
        return;
      }
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var keys = Object.keys(q.options);
      var idx = -1;
      if (/^[1-9]$/.test(e.key)) idx = parseInt(e.key, 10) - 1;
      else {
        var up = e.key.toUpperCase();
        if (keys.indexOf(up) >= 0) idx = keys.indexOf(up);
      }
      if (idx >= 0 && idx < keys.length) {
        e.preventDefault();
        var b = document.querySelector('#q-opts [data-key="' + keys[idx] + '"]');
        if (b && !b.classList.contains('disabled')) b.click();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        var next = document.getElementById('q-next');
        if (next && !next.classList.contains('hidden')) { e.preventDefault(); next.click(); }
      }
    };
    document.addEventListener('keydown', window._quizKeyHandler);
  }

  function checkAnswer(page, choice, q) {
    var quiz = Q.quiz; if (quiz.answered) return;
    quiz.answered = true;
    var opts = App.el('q-opts');
    opts.querySelectorAll('.qopt').forEach(function (b) { b.classList.add('disabled'); });
    var chosenBtn = opts.querySelector('[data-key="' + choice + '"]');
    var feed = App.el('q-feed');
    if (choice === q.correct) {
      chosenBtn.classList.add('correct'); quiz.score++; Q.session.correct++;
      if (Q.data.solved.indexOf(q.id) === -1) Q.data.solved.push(q.id);
      App.call('mark_solved', { id: q.id }, { query: 'db=' + encodeURIComponent(Q.db) }).catch(function () {});
      // Xatolar rejimida to'g'ri javob berilsa — savol xatolar ro'yxatidan chiqadi
      if (Q.quiz && Q.quiz.src === 'wrong' && Q.data.wrong[q.id]) {
        delete Q.data.wrong[q.id];
        App.call('clear_wrong', { id: q.id }, { query: 'db=' + encodeURIComponent(Q.db) }).catch(function () {});
      }
      feed.innerHTML = '<div class="qfeed correct">✓ To\'g\'ri javob</div>';
    } else {
      chosenBtn.classList.add('wrong'); Q.session.wrong++;
      Q.data.wrong[q.id] = (Q.data.wrong[q.id] || 0) + 1;
      App.call('mark_wrong', { id: q.id }, { query: 'db=' + encodeURIComponent(Q.db) }).catch(function () {});
      var correctBtn = opts.querySelector('[data-key="' + q.correct + '"]'); if (correctBtn) correctBtn.classList.add('correct');
      showWrongFeedback(feed, q);
    }
    // Izohi bor savolda — yuqoridagi lampa belgisi paydo bo'ladi
    revealLamp(page, q);
    App.el('q-skip').classList.add('hidden');
    var nextBtn = App.el('q-next'); nextBtn.classList.remove('hidden');
    nextBtn.textContent = quiz.index + 1 >= quiz.active.length ? 'Natijani ko\'rish' : 'Keyingi savol';
  }

  App.actions.nextQuestion = function () { Q.quiz.index++; App.go('quiz_play', { db: Q.db }, { silent: true }); };
  App.actions.skipQuestion = function () {
    App.confirm('Bu savol o\'tkazib yuborilsinmi?', function () { Q.quiz.index++; App.go('quiz_play', { db: Q.db }, { silent: true }); }, { yes: 'Ha' });
  };
  App.actions.finishQuiz = function () { finishSession(); };

  function finishSession() {
    // Tarixga faqat haqiqatan javob berilgan savollar hisoblanadi (yarim tashlab
    // ketilgan sessiyada 100 ta savol emas, javob berilgani yoziladi).
    var answered = Q.session.correct + Q.session.wrong;
    var total = answered > 0 ? answered : Q.session.total;
    var pct = total === 0 ? 0 : Math.round((Q.session.correct / total) * 100);
    App.state._result = { pct: pct, correct: Q.session.correct, wrong: Q.session.wrong, total: total };

    if (answered > 0) {
      App.call('save_quiz_result', {
        db: Q.db, mode: Q.session.mode || '', total: total,
        correct: Q.session.correct, wrong: Q.session.wrong,
        duration: Q.session.startedAt ? Math.round((Date.now() - Q.session.startedAt) / 1000) : null
      }).catch(function () {});
      if (window.Activity) window.Activity.mark();
    }
    App.go('quiz_result', { db: Q.db });
  }

  App.view('quiz_result', {
    render: function (page) {
      /* Natija ham xotirada — yangilangandan keyin "0%" degan yolg'on
         natija ko'rsatgandan ko'ra panelga qaytgan ma'qul. */
      var r = App.state._result;
      if (!r || !r.total) {
        setTimeout(function () { App.go('quiz_dashboard', Q.db ? { db: Q.db } : {}); }, 0);
        page.innerHTML = ''; return;
      }
      var msg = r.pct >= 90 ? 'Ajoyib natija!' : r.pct >= 70 ? 'Yaxshi!' : r.pct >= 50 ? 'Yomon emas' : 'Ko\'proq mashq qiling';
      page.innerHTML =
        '<div style="text-align:center;padding-top:8px">' +
        '<div class="res-circle"><span>' + r.pct + '%</span></div>' +
        '<h2 style="margin:0 0 22px">' + msg + '</h2>' +
        '<div class="stat-strip" style="max-width:280px;margin:0 auto 26px">' +
        '<div class="s"><div class="n" style="color:var(--success)">' + r.correct + '</div><div class="l">To\'g\'ri</div></div>' +
        '<div class="s"><div class="n" style="color:var(--danger)">' + r.wrong + '</div><div class="l">Xato</div></div>' +
        '<div class="s"><div class="n">' + r.total + '</div><div class="l">Jami</div></div>' +
        '</div>' +
        '<button class="btn" data-act="go" data-arg=\'' + App.arg({ v: 'quiz_dashboard', p: { db: Q.db } }) + '\'>Panelga qaytish</button>' +
        '<button class="btn ghost" style="margin-top:10px" data-act="go" data-arg=\'{"v":"home"}\'>Bosh sahifa</button>' +
        '</div>';
    }
  });

  /* =========================================================
     Ro'yxat rejimi (quiz_list)
     ========================================================= */
  App.actions.playList = function (a) {
    Q.session = { correct: 0, wrong: 0, total: 0, startedAt: Date.now() };
    var all = Q.data.questions, solvedIds = Q.data.solved || [];
    var avail = all.filter(function (q) { return solvedIds.indexOf(q.id) === -1; });
    if (!avail.length) return App.toast('Barcha savollar yechilgan!');
    var set, chunk = 50, title = 'Ro\'yxat (Barchasi)';
    if (a.mode === 'random') { set = avail.slice().sort(function () { return .5 - Math.random(); }).slice(0, 25); chunk = 25; title = 'Imtihon topshirish'; }
    else { set = avail; }
    Q.list = { active: set.map(shuffleOptions), rendered: 0, chunkSize: chunk, title: title };
    Q.session.total = set.length;
    Q.session.mode = a.mode || 'list';
    App.go('quiz_list', { db: Q.db });
  };

  App.view('quiz_list', {
    render: function (page) {
      if (!sessionGate(Q.list, page)) return;
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: 'quiz_dashboard', p: { db: Q.db } }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>' + App.esc(Q.list.title) + '</h1>' +
        '<button class="btn sm sec" style="width:auto" data-act="finishQuiz">Yakunlash</button>' +
        '</div>' +
        '<div id="ql-items"></div>' +
        '<button class="btn sec hidden" id="ql-more" data-act="listMore">Yana yuklash...</button>' +
        '<button class="btn" style="margin-top:14px" data-act="finishQuiz">Yakunlash — natijani ko\'rish</button>';
      renderListChunk();
    }
  });

  function renderListChunk() {
    var l = Q.list, box = App.el('ql-items'); if (!box) return;
    var start = l.rendered, end = Math.min(l.active.length, start + l.chunkSize);
    var html = '';
    for (var i = start; i < end; i++) {
      var q = l.active[i];
      var saved = (Q.data.flags || {})[q.id] === 'saved';
      html += '<div class="qcard" data-idx="' + i + '">' +
        '<div class="qcard-head"><span class="qn">#' + (i + 1) + '</span>' +
        lampHtml(q.id) +
        '<button class="qsave ' + (saved ? 'saved' : '') + '" data-act="toggleFlag" data-arg=\'' + App.arg({ id: q.id }) + '\'>' + (saved ? 'Saqlangan' : 'Saqlash') + '</button></div>' +
        '<div class="qtext qtext-l"></div>' +
        '<div class="q-opts-l"></div><div class="q-feed-l" aria-live="polite"></div></div>';
    }
    box.insertAdjacentHTML('beforeend', html);
    for (var j = start; j < end; j++) {
      (function (idx) {
        var card = box.querySelector('.qcard[data-idx="' + idx + '"]');
        var qq = l.active[idx];
        var tEl = card.querySelector('.qtext-l'); tEl.innerHTML = mathHtml(qq.text);
        var oEl = card.querySelector('.q-opts-l');
        oEl.innerHTML = Object.keys(qq.options).map(function (k) { return '<button class="qopt" data-key="' + k + '"><b>' + k + ')</b><span class="qopt-t"></span></button>'; }).join('');
        Object.keys(qq.options).forEach(function (k) {
          oEl.querySelector('[data-key="' + k + '"] .qopt-t').innerHTML = mathHtml(qq.options[k]);
        });
        oEl.querySelectorAll('.qopt').forEach(function (btn) {
          btn.onclick = function () { checkListAnswer(card, idx, btn.getAttribute('data-key')); };
        });
        // Lampa belgisi SVG'ga aylanishi uchun (kartalar keyin qo'shilgani
        // sababli core.js ning avtomatik App.icons chaqiruvi ularga tegmaydi)
        App.icons(card);
        typeset(card);
      })(j);
    }
    l.rendered = end;
    var more = App.el('ql-more');
    if (more) more.classList.toggle('hidden', l.rendered >= l.active.length);
  }
  App.actions.listMore = function () { renderListChunk(); };

  function checkListAnswer(card, idx, choice) {
    if (card.classList.contains('answered')) return;
    card.classList.add('answered');
    var q = Q.list.active[idx];
    var opts = card.querySelectorAll('.qopt');
    opts.forEach(function (b) { b.classList.add('disabled'); });
    var chosen = card.querySelector('[data-key="' + choice + '"]');
    if (choice === q.correct) {
      chosen.classList.add('correct'); Q.session.correct++;
      if (Q.data.solved.indexOf(q.id) === -1) Q.data.solved.push(q.id);
      App.call('mark_solved', { id: q.id }, { query: 'db=' + encodeURIComponent(Q.db) }).catch(function () {});
      if (Q.list && Q.list.src === 'wrong' && Q.data.wrong[q.id]) {
        delete Q.data.wrong[q.id];
        App.call('clear_wrong', { id: q.id }, { query: 'db=' + encodeURIComponent(Q.db) }).catch(function () {});
      }
    } else {
      chosen.classList.add('wrong'); Q.session.wrong++;
      Q.data.wrong[q.id] = (Q.data.wrong[q.id] || 0) + 1;
      App.call('mark_wrong', { id: q.id }, { query: 'db=' + encodeURIComponent(Q.db) }).catch(function () {});
      var c = card.querySelector('[data-key="' + q.correct + '"]'); if (c) c.classList.add('correct');
      showWrongFeedback(card.querySelector('.q-feed-l'), q);
    }
    // Izohi bor savolda — kartaning yuqorisidagi lampa belgisi paydo bo'ladi
    revealLamp(card, q);
  }

  App.actions.toggleFlag = function (a, btn) {
    var flags = Q.data.flags || {};
    var willSave = flags[a.id] !== 'saved';
    App.call('set_flag', { id: a.id, type: willSave ? 'saved' : '' }, { query: 'db=' + encodeURIComponent(Q.db) }).then(function () {
      if (willSave) flags[a.id] = 'saved'; else delete flags[a.id];
      Q.data.flags = flags;
      if (btn) { btn.classList.toggle('saved', willSave); btn.textContent = willSave ? 'Saqlangan' : 'Saqlash'; }
    }).catch(function (e) { App.toast('⚠️ ' + e.message); });
  };

  /* =========================================================
     XATO SAVOLLAR — .md yuklab olish + versiya tarixi

     Lug'atdagi ("Xatolar ustida ishlash") bilan bir xil g'oya: har
     "yuklab olish" bir versiya bo'lib saqlanadi. Versiya O'ZGARMAS —
     savol keyinroq "o'zlashtirildi" deb xatolardan chiqarilsa yoki
     umuman tahrirlansa ham, eski versiyada o'sha paytdagi holicha
     qoladi (savol matni va variantlari nusxaga yozilgan).
     ========================================================= */
  function qwBaseLabel(full) { return displayQuizName(String(full || '').split('__')[1] || full || 'Test'); }

  function questionsToMd(questions, dbFull, whenLabel, title) {
    var lines = ['# ' + title + ' — ' + qwBaseLabel(dbFull), '',
      '_' + whenLabel + ' · ' + questions.length + ' ta savol_', ''];
    questions.forEach(function (q, i) {
      lines.push('### ' + (i + 1) + '. ' + String(q.text || '').trim());
      if (q.wrong_count > 1) lines.push('*' + q.wrong_count + ' marta xato qilingan*');
      lines.push('');
      var opts = q.options || {};
      Object.keys(opts).forEach(function (k) {
        var mark = (k === q.correct) ? ' ✅' : '';
        lines.push('- **' + k + ')** ' + opts[k] + mark);
      });
      if (q.explanation && String(q.explanation).trim()) {
        lines.push('', '> ' + String(q.explanation).trim());
      }
      lines.push('');
    });
    return lines.join('\n');
  }

  function qwDateLabel() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function fmtSnapDate(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return iso || '';
    var mon = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
    return (+m[3]) + '-' + mon[(+m[2]) - 1] + ', ' + m[4] + ':' + m[5];
  }

  /* Yuklab olish: joriy xato savollar .md bo'lib beriladi VA versiya saqlanadi */
  App.actions.qwDownload = function (a) {
    var full = a.db;
    App.call('save_wrong_snapshot', {}, { query: 'db=' + encodeURIComponent(full) })
      .then(function (saved) {
        /* Faylni nusxaning O'ZIDAN yasaymiz — shunda .md va saqlangan
           versiya bir xil bo'ladi (oradagi o'zgarish farq tug'dirmasin). */
        return App.call('get_wrong_snapshot', null, { query: 'id=' + encodeURIComponent(saved.id) });
      })
      .then(function (j) {
        var label = qwDateLabel();
        App.download('Xato savollar — ' + qwBaseLabel(full) + ' (' + label + ').md',
          questionsToMd(j.questions || [], full, label, 'Xato savollar'));
        App.toast('✅ Yuklandi va versiya sifatida saqlandi');
      })
      .catch(function (e) { App.toast('⚠️ ' + e.message); });
  };

  App.actions.quizSavedDownload = function (a) {
    if (Q.db !== a.db || !Q.data) return App.toast('Baza yuklanmoqda, biroz kuting');
    var questions = savedQuestions(Q.data);
    if (!questions.length) return App.toast('Saqlangan savollar yo‘q');
    var date = qwDateLabel();
    var title = 'Saqlangan savollar';
    App.download(title + ' — ' + qwBaseLabel(a.db) + ' (' + date + ').md',
      questionsToMd(questions, a.db, date, title));
  };

  App.actions.qwVersions = function (a) {
    var full = a.db;
    var SHEET = App.sheet('<div id="qw-ver-body"><div class="load-wrap"><div class="spinner"></div></div></div>',
      { title: 'Xatolar versiyalari' });

    function draw() {
      App.call('list_wrong_snapshots', null, { query: 'db=' + encodeURIComponent(full) }).then(function (j) {
        var body = SHEET.querySelector('#qw-ver-body'); if (!body) return;
        var snaps = j.snapshots || [];
        if (!snaps.length) {
          body.innerHTML = App.empty({
            icon: 'clock', title: 'Versiya yo\'q',
            text: 'Xato savollarni birinchi marta yuklab olganingizda shu yerda versiya paydo bo\'ladi.'
          });
          App.icons(body); return;
        }
        body.innerHTML = snaps.map(function (v) {
          return '<div class="list-row">' +
            '<button class="li-main" style="background:none;border:none;text-align:left;padding:0" ' +
            'data-act="qwVersionOpen" data-arg=\'' + App.arg({ db: full, id: v.id }) + '\'>' +
            '<div class="li-title">' + fmtSnapDate(v.created_at) + '</div>' +
            '<div class="li-sub">' + v.question_count + ' ta savol</div></button>' +
            '<button class="icon-btn ghost" style="width:32px;height:32px;color:var(--danger)" ' +
            'data-act="qwVersionDelete" data-arg=\'' + App.arg({ id: v.id }) + '\' title="O\'chirish">' +
            '<span data-icon="trash" data-icon-size="15"></span></button></div>';
        }).join('');
        App.icons(body);
      }).catch(function (e) {
        var body = SHEET.querySelector('#qw-ver-body');
        if (body) body.innerHTML = App.empty({ icon: 'alert', title: 'Xatolik', text: e.message });
      });
    }
    draw();
    SHEET._qwVerRedraw = draw;
  };

  App.actions.qwVersionDelete = function (a) {
    App.confirm('Bu versiya butunlay o\'chiriladi.', function () {
      App.call('delete_wrong_snapshot', { id: a.id }).then(function () {
        App.toast('✅ O\'chirildi');
        if (App._sheet && App._sheet.sh._qwVerRedraw) App._sheet.sh._qwVerRedraw();
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    }, { danger: true, yes: 'O\'chirish' });
  };

  App.actions.qwVersionOpen = function (a) {
    var full = a.db;
    var SHEET = App.sheet('<div id="qw-vo-body"><div class="load-wrap"><div class="spinner"></div></div></div>',
      { title: 'Versiya' });
    App.call('get_wrong_snapshot', null, { query: 'id=' + encodeURIComponent(a.id) }).then(function (j) {
      var body = SHEET.querySelector('#qw-vo-body'); if (!body) return;
      var qs = j.questions || [], dateLabel = fmtSnapDate(j.created_at);
      body.innerHTML =
        '<p class="muted" style="font-size:13px;margin:-6px 0 12px">' + dateLabel + ' · ' + qs.length + ' ta savol</p>' +
        '<button class="btn" id="qw-vo-play" style="margin-bottom:8px">' +
        '<span data-icon="play" data-icon-size="16"></span>Shu savollar bilan ishlash</button>' +
        '<button class="btn sec" id="qw-vo-dl" style="margin-bottom:16px">' +
        '<span data-icon="download" data-icon-size="16"></span>.md qilib yuklab olish</button>' +
        qs.map(function (q, i) {
          return '<div class="list-row"><div class="li-main">' +
            '<div class="li-title" style="font-size:13.5px">' + (i + 1) + '. ' + App.esc(String(q.text || '').slice(0, 90)) + '</div>' +
            '<div class="li-sub">To\'g\'ri javob: ' + App.esc(q.correct || '') +
            (q.wrong_count > 1 ? ' · ' + q.wrong_count + ' marta xato' : '') + '</div></div></div>';
        }).join('');
      App.icons(body);

      body.querySelector('#qw-vo-play').onclick = function () {
        if (!qs.length) { App.toast('Savol yo\'q'); return; }
        App.closeSheet();
        /* Nusxadagi savollar bilan oddiy sessiya. `src='wrong'` — to'g'ri
           javob berilganda savol xatolar ro'yxatidan chiqadi (mark/clear
           chaqiruvlari savol ID si bo'yicha ishlaydi, ular o'zgarmagan).
           `Q.db` ni aniq qo'yamiz: versiya boshqa sahifadan ochilgan
           bo'lsa u hali o'rnatilmagan bo'lishi mumkin. */
        Q.db = full;
        Q.session = { correct: 0, wrong: 0, total: qs.length, startedAt: Date.now(), mode: 'wrong' };
        Q.quiz = { active: qs.map(shuffleOptions), index: 0, score: 0, answered: false, src: 'wrong' };
        App.go('quiz_play', { db: full });
      };
      body.querySelector('#qw-vo-dl').onclick = function () {
        App.download('Xato savollar — ' + qwBaseLabel(full) + ' (' + dateLabel + ').md',
          questionsToMd(qs, full, dateLabel, 'Xato savollar'));
      };
    }).catch(function (e) {
      var body = SHEET.querySelector('#qw-vo-body');
      if (body) body.innerHTML = App.empty({ icon: 'alert', title: 'Xatolik', text: e.message });
    });
  };
})();
