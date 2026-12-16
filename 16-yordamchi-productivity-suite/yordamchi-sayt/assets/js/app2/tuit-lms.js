(function () {
  'use strict';

  var STORAGE = 'tools_tuit_lms_v1';
  var LMS = 'https://lms.tuit.uz/';
  var syncStatus = 'loading';
  var imported = null;
  var authPoll = null;
  var pagePoll = null;
  var lastCheck = 0;
  var checking = false;
  var lastPushedAt = 0;
  var syncLabels = {
    loading: 'Sinxronlash holati tekshirilmoqda…',
    waiting: 'Lokal userbot yoki Chrome kengaytmasi kutilmoqda.',
    pairing: 'OneID tasdig‘i kutilmoqda.',
    login: 'OneID sessiyasi tugagan. Qayta ulash kerak.',
    blocked: 'TATU LMS serverdan kirishni chekladi (403). Lokal userbot orqali ulang.',
    format: 'LMS jadvali o‘zgargan.',
    network: 'LMS bilan aloqa bo‘lmadi.'
  };
  var dateFormat = new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent', dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23'
  });
  var numFmt = new Intl.NumberFormat('uz-UZ', {maximumFractionDigits: 2});

  function readManual() {
    try {
      var data = JSON.parse(localStorage.getItem(STORAGE));
      if (data && Array.isArray(data.tasks) && Array.isArray(data.grades)) return data;
    } catch (_) {}
    return {tasks: [], grades: []};
  }

  function editable() {
    return !(window.Auth && Auth.isReadOnly && Auth.isReadOnly());
  }

  function canImport() {
    return Boolean(window.Auth && Auth.user && editable());
  }

  function read() {
    var manual = readManual();
    if (!imported || !canImport()) return {tasks: manual.tasks, grades: manual.grades, study_plan: []};
    return {
      tasks: manual.tasks.concat(imported.tasks || []),
      grades: manual.grades.concat(imported.grades || []),
      study_plan: Array.isArray(imported.study_plan) ? imported.study_plan : []
    };
  }

  function waitForOwnerSession() {
    if (!window.Auth || !Auth.data || Auth.data.checked || canImport() || authPoll !== null) return;
    var until = Date.now() + 11000;
    authPoll = setInterval(function () {
      if (!Auth.data.checked && Date.now() < until && App.currentView() === 'tools_lms') return;
      clearInterval(authPoll);
      authPoll = null;
      if (canImport() && App.currentView() === 'tools_lms') App.reload();
    }, 200);
  }

  function dueTime(value) { return new Date(value + ':00+05:00'); }

  function officialUrl(value) {
    try {
      var url = new URL(value);
      if (url.origin === LMS.slice(0, -1) && !url.username && !url.password) return url.href;
    } catch (_) {}
    return '';
  }

  function validRecord(record, semester) {
    return record && /^lms-[a-f0-9]{32}$/.test(record.id) && record.semester === semester &&
      typeof record.course === 'string' && record.course.length > 0 && record.course.length <= 200 &&
      typeof record.title === 'string' && record.title.length > 0 && record.title.length <= 500;
  }

  function validSnapshot(snapshot) {
    if (!snapshot || !Number.isSafeInteger(snapshot.at) || snapshot.at <= 0 ||
        typeof snapshot.semester !== 'string' || !snapshot.semester || snapshot.semester.length > 80 ||
        !Array.isArray(snapshot.tasks) || !Array.isArray(snapshot.grades) ||
        snapshot.tasks.length > 5000 || snapshot.grades.length > 5000) return false;
    return snapshot.tasks.every(function (task) {
      return validRecord(task, snapshot.semester) && typeof task.done === 'boolean' &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(task.due) &&
        Number.isFinite(+dueTime(task.due)) && officialUrl(task.url);
    }) && snapshot.grades.every(function (grade) {
      return validRecord(grade, snapshot.semester) && Number.isFinite(grade.score) && grade.score >= 0 &&
        (grade.max === null || (Number.isFinite(grade.max) && grade.max > 0 && grade.score <= grade.max));
    });
  }

  function pushSnapshotToServer(snap) {
    if (!canImport() || !validSnapshot(snap) || snap.at <= lastPushedAt) return;
    lastPushedAt = snap.at;
    App.call('tuit_lms_push', {snapshot: snap}).catch(function () {
      lastPushedAt = 0;
    });
  }

  function applySyncResult(result, fromExtension) {
    if (!canImport() || !result ||
        (result.status !== 'ok' && !Object.hasOwn(syncLabels, result.status))) return;
    var prior = imported;
    var changed = syncStatus !== result.status;
    syncStatus = result.status;
    if (validSnapshot(result.snapshot) && (!imported || result.snapshot.at > imported.at)) {
      imported = result.snapshot;
      if (fromExtension) pushSnapshotToServer(result.snapshot);
    }
    if (prior !== imported && window.Notify) Notify.syncAllReminders();
    if ((changed || prior !== imported) && App.currentView() === 'tools_lms') App.reload();
  }

  function requestExtension(mode) {
    try {
      window.dispatchEvent(new CustomEvent('yordamchi:tuit-lms:request', {detail: mode || 'read'}));
    } catch (_) {}
  }

  window.addEventListener('yordamchi:tuit-lms:update', function (event) {
    var d = event && event.detail;
    if (!d || typeof d !== 'object') return;
    if (d.snapshot || d.status) {
      applySyncResult({
        status: d.status || (d.snapshot ? 'ok' : 'waiting'),
        snapshot: d.snapshot || null
      }, true);
    }
  });

  function refreshFromServer(force) {
    if (!canImport() || checking || (!force && Date.now() - lastCheck < 15000)) return;
    lastCheck = Date.now();
    checking = true;
    requestExtension(force ? 'sync' : 'read');
    fetch(App.api + '?action=tuit_lms_snapshot', {
      cache: 'no-store', signal: AbortSignal.timeout(8000)
    }).then(function (response) {
      if (!response.ok) throw new Error('LMS snapshot unavailable');
      return response.json();
    }).then(function (res) {
      if (!imported || (res && res.snapshot && res.snapshot.at > imported.at) || res.status === 'ok') {
        applySyncResult(res, false);
      } else if (syncStatus === 'loading') {
        applySyncResult(res, false);
      }
    }).catch(function () {
      if (!imported) applySyncResult({status: 'network'}, false);
    }).finally(function () {
      checking = false;
    });
  }

  App.actions.tuitLmsSync = function () {
    refreshFromServer(true);
    App.toast('Sinxronlash tekshirilmoqda…');
  };

  function save(data) {
    if (!editable()) return false;
    try { localStorage.setItem(STORAGE, JSON.stringify(data)); }
    catch (_) { App.toast('Ma’lumotlarni saqlab bo‘lmadi'); return false; }
    if (window.Notify) Notify.syncAllReminders();
    return true;
  }

  /* ---------- Analitika hisob-kitoblari ---------- */
  function computeAnalytics(data, filterSem) {
    var plan = Array.isArray(data.study_plan) ? data.study_plan : [];
    var semStats = plan.map(function (sem, idx) {
      var subs = Array.isArray(sem.subjects) ? sem.subjects : [];
      var totalCred = 0, earnedCred = 0, weighted = 0, gradedCount = 0;
      var c5 = 0, c4 = 0, c3 = 0, cPending = 0;
      subs.forEach(function (s) {
        var cr = Number(s.credits) || 0;
        totalCred += cr;
        if (typeof s.grade === 'number' && s.grade > 0) {
          gradedCount++;
          earnedCred += cr;
          weighted += s.grade * (cr || 1);
          if (s.grade >= 5) c5++;
          else if (s.grade >= 4) c4++;
          else c3++;
        } else {
          cPending++;
        }
      });
      var gpa = earnedCred > 0 ? (weighted / earnedCred) : (gradedCount > 0 ? weighted / gradedCount : null);
      var shortLabel = (sem.semester || ((idx + 1) + '-sem')).replace(/\s*semestr/i, '').trim();
      return {
        semester: sem.semester,
        short: shortLabel || String(idx + 1),
        subjects: subs,
        totalSubjects: subs.length,
        gradedCount: gradedCount,
        totalCred: totalCred,
        earnedCred: earnedCred,
        weighted: weighted,
        gpa: gpa,
        c5: c5, c4: c4, c3: c3, cPending: cPending
      };
    });

    var activeStats = filterSem && filterSem !== 'all'
      ? semStats.filter(function (s) { return s.semester === filterSem; })
      : semStats;

    var totalCredAll = 0, earnedCredAll = 0, weightedAll = 0, totalSubAll = 0, gradedSubAll = 0;
    var g5 = 0, g4 = 0, g3 = 0, gPending = 0;
    activeStats.forEach(function (s) {
      totalCredAll += s.totalCred;
      earnedCredAll += s.earnedCred;
      weightedAll += s.weighted;
      totalSubAll += s.totalSubjects;
      gradedSubAll += s.gradedCount;
      g5 += s.c5; g4 += s.c4; g3 += s.c3; gPending += s.cPending;
    });

    var overallGpa = earnedCredAll > 0 ? (weightedAll / earnedCredAll) : null;
    var gradedSems = semStats.filter(function (s) { return s.gpa !== null; });
    var gpaDelta = null;
    if (gradedSems.length >= 2) {
      gpaDelta = gradedSems[gradedSems.length - 1].gpa - gradedSems[gradedSems.length - 2].gpa;
    }

    var tasks = data.tasks || [];
    var nowMs = Date.now();
    var openTasks = tasks.filter(function (t) { return !t.done; });
    var overdueTasks = openTasks.filter(function (t) { return dueTime(t.due).getTime() < nowMs; });
    var doneTasks = tasks.filter(function (t) { return t.done; });

    var bestSem = null;
    gradedSems.forEach(function (s) {
      if (!bestSem || s.gpa > bestSem.gpa) bestSem = s;
    });

    return {
      semStats: semStats,
      activeStats: activeStats,
      gradedSems: gradedSems,
      overallGpa: overallGpa,
      gpaDelta: gpaDelta,
      totalCredAll: totalCredAll,
      earnedCredAll: earnedCredAll,
      totalSubAll: totalSubAll,
      gradedSubAll: gradedSubAll,
      g5: g5, g4: g4, g3: g3, gPending: gPending,
      tasks: tasks,
      openTasks: openTasks,
      overdueTasks: overdueTasks,
      doneTasks: doneTasks,
      bestSem: bestSem
    };
  }

  /* ---------- SVG Grafiklar (FlowBoard Dark Analytics uslubida) ---------- */
  function sparklineSvg(values, stroke, id) {
    var pts = values && values.length >= 2 ? values : [3.2, 3.6, 3.5, 3.9, 4.0, 4.1];
    var w = 160, h = 42, pad = 4;
    var min = Math.min.apply(null, pts), max = Math.max.apply(null, pts);
    if (max === min) { max = min + 1; }
    var coords = pts.map(function (v, i) {
      var x = pad + (i / (pts.length - 1)) * (w - pad * 2);
      var y = h - pad - ((v - min) / (max - min)) * (h - pad * 2 - 4);
      return [x, y];
    });
    var line = coords.map(function (p, i) {
      if (i === 0) return 'M' + p[0].toFixed(1) + ',' + p[1].toFixed(1);
      var prev = coords[i - 1];
      var cx = ((prev[0] + p[0]) / 2).toFixed(1);
      return 'C' + cx + ',' + prev[1].toFixed(1) + ' ' + cx + ',' + p[1].toFixed(1) + ' ' + p[0].toFixed(1) + ',' + p[1].toFixed(1);
    }).join(' ');
    var area = line + ' L' + coords[coords.length - 1][0].toFixed(1) + ',' + h + ' L' + coords[0][0].toFixed(1) + ',' + h + ' Z';
    return '<svg class="lmsd-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + stroke + '" stop-opacity=".32"/>' +
      '<stop offset="100%" stop-color="' + stroke + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + id + ')"/>' +
      '<path d="' + line + '" fill="none" stroke="' + stroke + '" stroke-width="2" stroke-linecap="round"/></svg>';
  }

  function barChartSvg(semStats) {
    if (!semStats.length) return '<div class="lmsd-empty-chart">Semestr ma’lumotlari yo‘q</div>';
    var w = 520, h = 195, padL = 32, padR = 14, padT = 34, padB = 26;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var bestIdx = -1, bestVal = -1;
    semStats.forEach(function (s, i) {
      if (s.gpa !== null && s.gpa >= bestVal) { bestVal = s.gpa; bestIdx = i; }
    });
    var grid = [0, 1, 2, 3, 4, 5].map(function (v) {
      var y = padT + plotH - (v / 5) * plotH;
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) +
        '" stroke="rgba(255,255,255,.06)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" fill="#71717a" font-size="11">' + v + '</text>';
    }).join('');

    var slot = plotW / semStats.length;
    var barW = Math.min(34, Math.max(16, slot * 0.44));
    var bars = semStats.map(function (s, i) {
      var cx = padL + slot * i + slot / 2;
      var val = s.gpa !== null ? s.gpa : 0;
      var bh = s.gpa !== null ? Math.max(6, (val / 5) * plotH) : 14;
      var y = padT + plotH - bh;
      var isBest = i === bestIdx;
      var fill = s.gpa === null ? 'rgba(255,255,255,.07)' : (isBest ? 'url(#lmsBarHi)' : 'url(#lmsBar)');
      var tip = isBest
        ? '<g class="lmsd-tip"><rect x="' + (cx - 38).toFixed(1) + '" y="' + Math.max(2, y - 34).toFixed(1) + '" width="76" height="24" rx="7" fill="#18181b" stroke="rgba(249,115,22,.45)"/>' +
          '<text x="' + cx.toFixed(1) + '" y="' + Math.max(18, y - 18).toFixed(1) + '" text-anchor="middle" fill="#f97316" font-size="11" font-weight="700">' + val.toFixed(2) + ' GPA</text></g>'
        : '';
      return '<g><title>' + App.esc(s.semester) + ': ' + (s.gpa !== null ? val.toFixed(2) + ' GPA (' + s.earnedCred + ' kr)' : 'Rejada (' + s.totalCred + ' kr)') + '</title>' +
        '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="6" fill="' + fill + '"/>' +
        (isBest ? '<circle cx="' + cx.toFixed(1) + '" cy="' + (y - 3).toFixed(1) + '" r="3.5" fill="#fb923c" stroke="#18181b" stroke-width="2"/>' : '') +
        tip +
        '<text x="' + cx.toFixed(1) + '" y="' + (h - 7) + '" text-anchor="middle" fill="' + (isBest ? '#f4f4f5' : '#71717a') + '" font-size="11.5" font-weight="' + (isBest ? '700' : '500') + '">' + App.esc(s.short) + '</text></g>';
    }).join('');

    return '<svg class="lmsd-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<defs>' +
      '<linearGradient id="lmsBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f97316" stop-opacity=".88"/><stop offset="100%" stop-color="#ea580c" stop-opacity=".35"/></linearGradient>' +
      '<linearGradient id="lmsBarHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fb923c"/><stop offset="100%" stop-color="#f97316" stop-opacity=".7"/></linearGradient>' +
      '</defs>' + grid + bars + '</svg>';
  }

  function donutChartSvg(a) {
    var segs = [
      {label: '5 — A’lo', count: a.g5, color: '#f97316'},
      {label: '4 — Yaxshi', count: a.g4, color: '#fbbf24'},
      {label: '3 — Qoniqarli', count: a.g3, color: '#9a3412'},
      {label: 'Rejada / Kutilmoqda', count: a.gPending, color: '#27272a'}
    ];
    var total = a.totalSubAll || 1;
    var r = 56, cx = 74, cy = 74, circ = 2 * Math.PI * r;
    var offset = 0;
    var arcs = segs.map(function (s) {
      if (!s.count) return '';
      var len = (s.count / total) * circ;
      var dash = Math.max(0, len - 2.5) + ' ' + circ;
      var el = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + s.color +
        '" stroke-width="18" stroke-dasharray="' + dash + '" stroke-dashoffset="' + (-offset).toFixed(2) +
        '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
      offset += len;
      return el;
    }).join('');

    var legend = segs.map(function (s) {
      var pct = a.totalSubAll ? Math.round((s.count / a.totalSubAll) * 100) : 0;
      return '<div class="lmsd-leg-row">' +
        '<span class="lmsd-leg-dot" style="background:' + s.color + '"></span>' +
        '<span class="lmsd-leg-name">' + s.label + '</span>' +
        '<span class="lmsd-leg-val">' + s.count + '</span>' +
        '<span class="lmsd-leg-pct">' + pct + '%</span></div>';
    }).join('');

    return '<div class="lmsd-donut-wrap">' +
      '<svg class="lmsd-donut-svg" viewBox="0 0 148 148">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="18"/>' +
      arcs +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" fill="#f4f4f5" font-size="20" font-weight="800">' + a.gradedSubAll + '/' + a.totalSubAll + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" fill="#71717a" font-size="11">Baholangan</text>' +
      '</svg><div class="lmsd-legend">' + legend + '</div></div>';
  }

  function gpaLineSvg(gradedSems) {
    if (!gradedSems.length) return '<div class="lmsd-empty-chart">GPA dinamikasi hali shakllanmagan</div>';
    var w = 340, h = 165, padL = 30, padR = 26, padT = 30, padB = 26;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var minY = 2.5, maxY = 5.0;
    var coords = gradedSems.map(function (s, i) {
      var x = gradedSems.length === 1 ? padL + plotW / 2 : padL + (i / (gradedSems.length - 1)) * plotW;
      var y = padT + plotH - ((Math.max(minY, Math.min(maxY, s.gpa)) - minY) / (maxY - minY)) * plotH;
      return {x: x, y: y, s: s};
    });
    var path = coords.map(function (p, i) {
      if (i === 0) return 'M' + p.x.toFixed(1) + ',' + p.y.toFixed(1);
      var prev = coords[i - 1];
      var cx = ((prev.x + p.x) / 2).toFixed(1);
      return 'C' + cx + ',' + prev.y.toFixed(1) + ' ' + cx + ',' + p.y.toFixed(1) + ' ' + p.x.toFixed(1) + ',' + p.y.toFixed(1);
    }).join(' ');
    var area = coords.length > 1
      ? path + ' L' + coords[coords.length - 1].x.toFixed(1) + ',' + (padT + plotH) + ' L' + coords[0].x.toFixed(1) + ',' + (padT + plotH) + ' Z'
      : '';
    var last = coords[coords.length - 1];
    var grid = [3, 4, 5].map(function (v) {
      var y = padT + plotH - ((v - minY) / (maxY - minY)) * plotH;
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(255,255,255,.06)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 7) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" fill="#71717a" font-size="11">' + v + '.0</text>';
    }).join('');
    var xLabels = coords.map(function (p) {
      return '<text x="' + p.x.toFixed(1) + '" y="' + (h - 7) + '" text-anchor="middle" fill="#71717a" font-size="11">' + App.esc(p.s.short) + '</text>';
    }).join('');
    var dots = coords.map(function (p, idx) {
      var isLast = idx === coords.length - 1;
      return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (isLast ? '4.5' : '3') + '" fill="#f97316" stroke="#111114" stroke-width="2"/>';
    }).join('');
    var pillX = Math.min(w - 58, Math.max(padL, last.x - 26));
    var pillY = Math.max(3, last.y - 28);
    var callout = '<rect x="' + pillX.toFixed(1) + '" y="' + pillY.toFixed(1) + '" width="52" height="20" rx="6" fill="#f97316"/>' +
      '<text x="' + (pillX + 26).toFixed(1) + '" y="' + (pillY + 14).toFixed(1) + '" text-anchor="middle" fill="#09090b" font-size="11" font-weight="800">' + last.s.gpa.toFixed(2) + '</text>';

    return '<svg class="lmsd-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<defs><linearGradient id="lmsLineFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#f97316" stop-opacity=".35"/><stop offset="100%" stop-color="#f97316" stop-opacity="0"/></linearGradient></defs>' +
      grid + (area ? '<path d="' + area + '" fill="url(#lmsLineFill)"/>' : '') +
      '<path d="' + path + '" fill="none" stroke="#f97316" stroke-width="2.5" stroke-linecap="round"/>' +
      dots + callout + xLabels + '</svg>';
  }

  function renderSubjectsOrTasks(data, a, tab) {
    if (tab === 'tasks') {
      if (!a.tasks.length) {
        return '<div class="lmsd-list-empty">Hozircha faol topshiriqlar yo‘q. Yangi topshiriq chiqishi bilan userbot bu yerga va Telegram’ga yuboradi.</div>';
      }
      return '<div class="lmsd-list">' + a.tasks.slice().sort(function (x, y) {
        return Number(x.done) - Number(y.done) || x.due.localeCompare(y.due);
      }).map(function (t) {
        var due = dueTime(t.due);
        var isOver = !t.done && due.getTime() < Date.now();
        var badgeCls = t.done ? 'ok' : (isOver ? 'err' : 'warn');
        var badgeTxt = t.done ? 'Bajarildi' : (isOver ? 'Muddati o‘tgan' : 'Ochiq');
        var manualBtns = editable() && !t.id.startsWith('lms-')
          ? '<button type="button" class="lmsd-mini-btn" data-act="tuitLmsToggle" data-arg=\'' + App.arg({id: t.id}) + '\'>' + (t.done ? '↺' : '✓') + '</button>' +
            '<button type="button" class="lmsd-mini-btn" data-act="tuitLmsEdit" data-arg=\'' + App.arg({kind: 'tasks', id: t.id}) + '\'>✎</button>'
          : '';
        return '<div class="lmsd-item">' +
          '<div class="lmsd-item-ic ' + badgeCls + '">' + (t.done ? '✓' : '!') + '</div>' +
          '<div class="lmsd-item-main"><div class="lmsd-item-title">' + App.esc(t.title) + '</div>' +
          '<div class="lmsd-item-sub">' + App.esc(t.course) + ' · ' + App.esc(dateFormat.format(due)) + '</div></div>' +
          '<div class="lmsd-item-right"><span class="lmsd-badge ' + badgeCls + '">' + badgeTxt + '</span>' + manualBtns + '</div></div>';
      }).join('') + '</div>';
    }

    if (tab === 'grades' && data.grades.length) {
      return '<div class="lmsd-list">' + data.grades.map(function (g) {
        var pct = g.max ? Math.round((g.score / g.max) * 100) : null;
        return '<div class="lmsd-item">' +
          '<div class="lmsd-item-ic ok">' + numFmt.format(g.score) + '</div>' +
          '<div class="lmsd-item-main"><div class="lmsd-item-title">' + App.esc(g.course) + '</div>' +
          '<div class="lmsd-item-sub">' + App.esc(g.title) + ' · ' + App.esc(g.semester) + '</div></div>' +
          '<div class="lmsd-item-right"><span class="lmsd-badge ok">' + (pct !== null ? pct + '%' : numFmt.format(g.score)) + '</span></div></div>';
      }).join('') + '</div>';
    }

    // Default: Study Plan subjects (41 real TUIT subjects!)
    var rows = [];
    a.activeStats.forEach(function (sem) {
      sem.subjects.forEach(function (s) {
        rows.push({sem: sem.short, name: s.name, credits: s.credits, grade: s.grade});
      });
    });
    if (!rows.length) {
      return '<div class="lmsd-list-empty">O‘quv reja ma’lumotlari hali yuklanmagan.</div>';
    }
    return '<div class="lmsd-list">' + rows.map(function (r) {
      var cls = r.grade === null ? 'muted' : (r.grade >= 5 ? 'ok' : (r.grade >= 4 ? 'ora' : 'warn'));
      var gTxt = r.grade === null ? 'Rejada' : (r.grade + ' baho');
      return '<div class="lmsd-item">' +
        '<div class="lmsd-item-ic ' + cls + '">' + (r.grade === null ? '·' : r.grade) + '</div>' +
        '<div class="lmsd-item-main"><div class="lmsd-item-title">' + App.esc(r.name) + '</div>' +
        '<div class="lmsd-item-sub">' + App.esc(r.sem) + ' semestr · ' + r.credits + ' kredit</div></div>' +
        '<div class="lmsd-item-right"><span class="lmsd-badge ' + cls + '">' + gTxt + '</span></div></div>';
    }).join('') + '</div>';
  }

  function buildInsight(a) {
    if (!a.totalSubAll) return 'TUIT-LMS userbot ulangan. Semestr topshiriqlari va baholari avtomatik tahlil qilinadi.';
    var parts = [];
    if (a.overallGpa !== null) {
      parts.push('Umumiy o‘rtacha GPA: ' + a.overallGpa.toFixed(2) + ' / 5.00');
    }
    if (a.bestSem) {
      parts.push('Eng kuchli semestr: ' + a.bestSem.semester + ' (' + a.bestSem.gpa.toFixed(2) + ' GPA)');
    }
    var leftCred = Math.max(0, a.totalCredAll - a.earnedCredAll);
    if (leftCred > 0) {
      parts.push('O‘quv reja bo‘yicha yopish kerak bo‘lgan kreditlar: ' + leftCred + ' kr');
    }
    if (a.openTasks.length) {
      parts.push('Hozir ' + a.openTasks.length + ' ta ochiq topshiriq bor');
    }
    return parts.join(' · ') + '.';
  }

  App.view('tools_lms', {
    title: 'TUIT-LMS', icon: 'book',
    leave: function () {
      clearInterval(pagePoll);
      pagePoll = null;
    },
    render: function (page, params) {
      waitForOwnerSession();
      refreshFromServer(false);
      if (pagePoll === null) pagePoll = setInterval(function () { refreshFromServer(false); }, 60000);

      var data = read();
      var tab = params.tab === 'tasks' ? 'tasks' : (params.tab === 'grades' ? 'grades' : 'plan');
      var filterSem = params.semester || 'all';
      var a = computeAnalytics(data, filterSem);

      var gpaHistory = a.gradedSems.map(function (s) { return s.gpa; });
      var credCum = [];
      var runningCred = 0;
      a.semStats.forEach(function (s) {
        if (s.earnedCred > 0) { runningCred += s.earnedCred; credCum.push(runningCred); }
      });

      var isLive = syncStatus === 'ok' && imported;
      var syncMeta = isLive
        ? 'Ulangan · ' + dateFormat.format(new Date(imported.at))
        : (syncLabels[syncStatus] || 'Kutilmoqda');

      var pctCred = a.totalCredAll ? Math.round((a.earnedCredAll / a.totalCredAll) * 100) : 0;
      var pctA = a.gradedSubAll ? Math.round((a.g5 / a.gradedSubAll) * 100) : 0;
      var deltaHtml = a.gpaDelta !== null
        ? '<span class="lmsd-delta ' + (a.gpaDelta >= 0 ? 'up' : 'down') + '">' +
          (a.gpaDelta >= 0 ? '↑ +' : '↓ ') + a.gpaDelta.toFixed(2) + ' oxirgi semestrga nisbatan</span>'
        : '<span class="lmsd-delta muted">' + a.gradedSems.length + ' ta yopilgan semestr</span>';

      var semOptions = '<option value="all"' + (filterSem === 'all' ? ' selected' : '') + '>Barcha semestrlar</option>' +
        a.semStats.map(function (s) {
          return '<option value="' + App.esc(s.semester) + '"' + (filterSem === s.semester ? ' selected' : '') + '>' + App.esc(s.semester) + '</option>';
        }).join('');

      var progressRows = a.semStats.map(function (s) {
        var pct = s.totalSubjects ? Math.round((s.gradedCount / s.totalSubjects) * 100) : 0;
        var fillCls = pct === 100 ? 'ok' : 'ora';
        return '<div class="lmsd-goal">' +
          '<div class="lmsd-goal-top"><span class="lmsd-goal-name">' + App.esc(s.semester) + '</span>' +
          '<span class="lmsd-goal-meta">' + (s.gpa !== null ? s.gpa.toFixed(2) + ' GPA' : s.totalCred + ' kr') + ' · <strong>' + pct + '%</strong></span></div>' +
          '<div class="lmsd-goal-bar"><i class="' + fillCls + '" style="width:' + pct + '%"></i></div></div>';
      }).join('') || '<div class="lmsd-list-empty">Semestrlar hali yuklanmagan</div>';

      page.innerHTML =
        '<div class="lmsd">' +
          /* Top Header */
          '<header class="lmsd-head">' +
            '<div class="lmsd-head-l">' +
              '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({v: 'tools'}) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="19"></span></button>' +
              '<div><div class="lmsd-title-row"><h1>TUIT-LMS Analytics</h1>' +
                '<span class="lmsd-live ' + (isLive ? 'is-ok' : '') + '"><i class="lmsd-dot"></i>' + App.esc(syncMeta) + '</span></div>' +
                '<p class="lmsd-sub">' + App.esc(imported?.semester || 'TATU akademik ko‘rsatkichlar va topshiriqlar paneli') + '</p></div>' +
            '</div>' +
            '<div class="lmsd-head-r">' +
              '<select class="lmsd-select" id="lms-semester" aria-label="Semestr">' + semOptions + '</select>' +
              (canImport() ? '<button type="button" class="lmsd-btn" data-act="tuitLmsSync"><span data-icon="refresh" data-icon-size="14"></span>Yangilash</button>' : '') +
              (editable() ? '<button type="button" class="lmsd-btn accent" data-act="tuitLmsEdit" data-arg=\'' + App.arg({kind: 'tasks', semester: imported?.semester || ''}) + '\'>+ Topshiriq</button>' : '') +
              '<a class="lmsd-btn" href="' + LMS + 'dashboard/news" target="_blank" rel="noopener noreferrer">LMS ↗</a>' +
            '</div>' +
          '</header>' +

          /* Row 1: 4 KPI Sparkline Cards */
          '<section class="lmsd-kpis">' +
            '<article class="lmsd-card lmsd-kpi">' +
              '<div class="lmsd-kpi-top"><span>Umumiy GPA</span><span class="lmsd-ic ora"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.8 5.5 21l2-7.5L2 9h7z"/></svg></span></div>' +
              '<div class="lmsd-kpi-val">' + (a.overallGpa !== null ? a.overallGpa.toFixed(2) : '—') + '<small>/5.0</small></div>' +
              deltaHtml + sparklineSvg(gpaHistory, '#f97316', 'spGpa') +
            '</article>' +

            '<article class="lmsd-card lmsd-kpi">' +
              '<div class="lmsd-kpi-top"><span>Yig‘ilgan Kreditlar</span><span class="lmsd-ic ok"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></span></div>' +
              '<div class="lmsd-kpi-val">' + a.earnedCredAll + '<small> / ' + a.totalCredAll + ' kr</small></div>' +
              '<span class="lmsd-delta up">↑ ' + pctCred + '% o‘quv reja bajarildi</span>' +
              sparklineSvg(credCum.length >= 2 ? credCum : [24, 52, 82, 112], '#22c55e', 'spCred') +
            '</article>' +

            '<article class="lmsd-card lmsd-kpi">' +
              '<div class="lmsd-kpi-top"><span>Ochiq Topshiriqlar</span><span class="lmsd-ic warn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span></div>' +
              '<div class="lmsd-kpi-val">' + a.openTasks.length + '<small> ta</small></div>' +
              '<span class="lmsd-delta ' + (a.overdueTasks.length ? 'down' : 'up') + '">' +
                (a.overdueTasks.length ? '↓ ' + a.overdueTasks.length + ' ta muddati o‘tgan' : '✓ Muddati o‘tgani yo‘q') + '</span>' +
              sparklineSvg([2, 1, 3, 2, 1, a.openTasks.length], '#f59e0b', 'spTask') +
            '</article>' +

            '<article class="lmsd-card lmsd-kpi">' +
              '<div class="lmsd-kpi-top"><span>Baholangan Fanlar</span><span class="lmsd-ic sky"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span></div>' +
              '<div class="lmsd-kpi-val">' + a.gradedSubAll + '<small> / ' + a.totalSubAll + '</small></div>' +
              '<span class="lmsd-delta up">' + a.g5 + ' ta «5» (' + pctA + '%) · ' + a.g4 + ' ta «4»</span>' +
              sparklineSvg(a.semStats.map(function (s) { return s.gradedCount; }), '#38bdf8', 'spSub') +
            '</article>' +
          '</section>' +

          /* Row 2: Main Bar Chart + Donut Breakdown */
          '<section class="lmsd-mid">' +
            '<article class="lmsd-card">' +
              '<div class="lmsd-card-head"><div><h2>Semestrlar bo‘yicha GPA</h2><span class="lmsd-card-sub">Kredit bo‘yicha o‘rtacha ko‘rsatkich</span></div>' +
                '<span class="lmsd-chip">' + a.semStats.length + ' semestr</span></div>' +
              barChartSvg(a.semStats) +
            '</article>' +

            '<article class="lmsd-card">' +
              '<div class="lmsd-card-head"><div><h2>Baholar taqsimoti</h2><span class="lmsd-card-sub">O‘quv rejadagi fanlar kesimida</span></div>' +
                '<span class="lmsd-chip">' + a.totalSubAll + ' fan</span></div>' +
              donutChartSvg(a) +
            '</article>' +
          '</section>' +

          /* Row 3: Subjects/Tasks + GPA Trajectory + Semester Progress */
          '<section class="lmsd-bot">' +
            '<article class="lmsd-card lmsd-list-card">' +
              '<div class="lmsd-card-head"><div class="lmsd-seg">' +
                [['plan', 'O‘quv reja'], ['tasks', 'Topshiriqlar'], ['grades', 'Baholar']].map(function (t) {
                  return '<button type="button" class="lmsd-seg-btn' + (t[0] === tab ? ' active' : '') + '" data-act="go" data-arg=\'' +
                    App.arg({v: 'tools_lms', p: {tab: t[0], semester: filterSem}}) + '\'>' + t[1] + '</button>';
                }).join('') +
              '</div></div>' +
              renderSubjectsOrTasks(data, a, tab) +
            '</article>' +

            '<article class="lmsd-card">' +
              '<div class="lmsd-card-head"><div><h2>GPA dinamikasi</h2><span class="lmsd-card-sub">Yopilgan semestrlar o‘sishi</span></div>' +
                '<span class="lmsd-chip ora">' + (a.overallGpa !== null ? a.overallGpa.toFixed(2) : '—') + '</span></div>' +
              gpaLineSvg(a.gradedSems) +
            '</article>' +

            '<article class="lmsd-card">' +
              '<div class="lmsd-card-head"><div><h2>Semestrlar progressi</h2><span class="lmsd-card-sub">O‘zlashtirish holati</span></div>' +
                '<span class="lmsd-chip ok">' + pctCred + '%</span></div>' +
              '<div class="lmsd-goals">' + progressRows + '</div>' +
            '</article>' +
          '</section>' +

          /* Row 4: Academic Insights Banner */
          '<section class="lmsd-insight">' +
            '<div class="lmsd-insight-text">' +
              '<div class="lmsd-insight-kicker">✦ Akademik Tahlil</div>' +
              '<p>' + App.esc(buildInsight(a)) + '</p>' +
            '</div>' +
            '<div class="lmsd-insight-art" aria-hidden="true">' +
              '<svg width="130" height="48" viewBox="0 0 130 48"><rect x="10" y="30" width="12" height="18" rx="3" fill="rgba(249,115,22,.28)"/>' +
              '<rect x="28" y="24" width="12" height="24" rx="3" fill="rgba(249,115,22,.42)"/>' +
              '<rect x="46" y="19" width="12" height="29" rx="3" fill="rgba(249,115,22,.58)"/>' +
              '<rect x="64" y="13" width="12" height="35" rx="3" fill="rgba(249,115,22,.75)"/>' +
              '<rect x="82" y="6" width="12" height="42" rx="3" fill="#f97316"/>' +
              '<path d="M12 24 C40 22, 62 12, 92 4" fill="none" stroke="#fdba74" stroke-width="2" stroke-linecap="round"/></svg>' +
            '</div>' +
            '<div class="lmsd-insight-act">' +
              '<a class="lmsd-btn accent" href="' + LMS + 'student/study-plan" target="_blank" rel="noopener noreferrer">Shaxsiy reja ↗</a>' +
            '</div>' +
          '</section>' +
        '</div>';

      page.querySelector('#lms-semester').onchange = function () {
        App.go('tools_lms', {tab: tab, semester: this.value});
      };
      App.icons(page);
    }
  });

  App.actions.tuitLmsToggle = function (args) {
    var data = readManual();
    var item = data.tasks.find(function (task) { return task.id === args.id; });
    if (!item) return;
    item.done = !item.done;
    if (save(data)) App.reload();
  };

  App.actions.tuitLmsEdit = function (args) {
    if (!editable() || !['tasks', 'grades'].includes(args.kind)) return;
    var tasks = args.kind === 'tasks';
    var current = readManual()[args.kind].find(function (item) { return item.id === args.id; });
    if (args.id && !current) return;
    var item = current || {semester: args.semester || ''};
    function field(name, label, type, attrs) {
      return '<label class="field"><span>' + label + '</span><input class="input" name="' + name +
        '" type="' + type + '" ' + attrs + ' value="' + App.esc(item[name] ?? '') + '"></label>';
    }
    var html = '<form>' + field('semester', 'Semestr', 'text', 'required maxlength="50"') +
      field('course', 'Fan', 'text', 'required maxlength="140"') +
      field('title', tasks ? 'Topshiriq' : 'Baholash nomi', 'text', 'required maxlength="160"') +
      (tasks ? field('due', 'Deadline vaqti (Toshkent)', 'datetime-local', 'required') +
        field('url', 'LMS havolasi (ixtiyoriy)', 'url', 'maxlength="2048"') :
        field('score', 'Olingan ball', 'number', 'required min="0" max="10000" step="0.01"') +
        field('max', 'Eng yuqori ball', 'number', 'required min="0.01" max="10000" step="0.01"')) +
      '<div class="lms-actions"><button type="submit" class="btn">Saqlash</button>' +
      (current ? '<button type="button" class="btn sec" data-act="tuitLmsDelete" data-arg=\'' +
        App.arg({kind: args.kind, id: item.id}) + '\'>O‘chirish</button>' : '') + '</div></form>';
    var sheet = App.sheet(html, {title: tasks ? 'Topshiriq' : 'Baholash'});
    sheet.querySelector('form').onsubmit = function (event) {
      event.preventDefault();
      var form = event.currentTarget;
      var record = {id: item.id || crypto.randomUUID()};
      ['semester', 'course', 'title'].forEach(function (key) { record[key] = form.elements[key].value.trim(); });
      if (!record.semester || record.semester === 'all' || !record.course || !record.title) {
        App.toast('Semestr, fan va nomni kiriting');
        return;
      }
      if (tasks) {
        record.due = form.elements.due.value;
        record.url = officialUrl(form.elements.url.value.trim());
        record.done = Boolean(item.done);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(record.due) || !Number.isFinite(dueTime(record.due).getTime())) return;
        if (form.elements.url.value.trim() && !record.url) {
          App.toast('lms.tuit.uz dagi havolani kiriting');
          return;
        }
      } else {
        record.score = form.elements.score.valueAsNumber;
        record.max = form.elements.max.valueAsNumber;
        if (!Number.isFinite(record.score) || !Number.isFinite(record.max) ||
            record.max <= 0 || record.score < 0 || record.score > record.max) {
          App.toast('Olingan ball eng yuqori balldan oshmasligi kerak');
          return;
        }
      }
      var data = readManual();
      var index = data[args.kind].findIndex(function (old) { return old.id === record.id; });
      if (current && index < 0) return;
      if (index < 0) data[args.kind].push(record);
      else data[args.kind][index] = record;
      if (!save(data)) return;
      if (tasks && !current && window.Notify) {
        Notify.emit({title: 'TUIT-LMS · Topshiriq qo‘shildi', body: record.title, route: 'tools_lms', sec: 'tools_lms'}).catch(function () {});
      }
      App.closeSheet();
      App.go('tools_lms', {tab: args.kind, semester: 'all'});
    };
  };

  App.actions.tuitLmsDelete = function (args) {
    if (!editable() || !['tasks', 'grades'].includes(args.kind)) return;
    var data = readManual();
    var before = data[args.kind].length;
    data[args.kind] = data[args.kind].filter(function (item) { return item.id !== args.id; });
    if (data[args.kind].length === before || !save(data)) return;
    App.closeSheet();
    App.reload();
  };

  window.addEventListener('focus', function () {
    if (App.currentView() === 'tools_lms') refreshFromServer(false);
  });

  window.TuitLms = {
    openTasks: function () {
      return read().tasks.filter(function (task) { return !task.done; });
    },
    dueTime: dueTime
  };
})();
