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
    loading: 'Tekshirilmoqda…',
    waiting: 'Lokal userbot kutilmoqda',
    pairing: 'OneID tasdig‘i kutilmoqda',
    login: 'OneID sessiyasi tugagan',
    blocked: 'LMS 403 — lokal userbotdan sinxronlang',
    format: 'LMS jadvali o‘zgargan',
    network: 'Aloqa xatosi'
  };
  var dateFormat = new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  var timeShort = new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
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
    if (!imported || !canImport()) return {tasks: manual.tasks, grades: manual.grades, courses: []};
    return {
      tasks: manual.tasks.concat(imported.tasks || []),
      grades: manual.grades.concat(imported.grades || []),
      courses: Array.isArray(imported.courses) ? imported.courses : []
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
    App.call('tuit_lms_push', {snapshot: snap}).catch(function () { lastPushedAt = 0; });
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
    App.toast('Yangilanmoqda…');
  };

  function save(data) {
    if (!editable()) return false;
    try { localStorage.setItem(STORAGE, JSON.stringify(data)); }
    catch (_) { App.toast('Ma’lumotlarni saqlab bo‘lmadi'); return false; }
    if (window.Notify) Notify.syncAllReminders();
    return true;
  }

  /* ---------- TATU 100-ballik tizim: yakuniy 50 ball + joriy 50 ball ---------- */
  function needBadge(label, target, earned, remainingMax) {
    var need = Math.max(0, Math.round((target - earned) * 100) / 100);
    if (need <= 0) {
      return '<span class="lmsx-need ok"><strong>' + label + '</strong> ✓ yopilgan</span>';
    }
    if (need > remainingMax) {
      return '<span class="lmsx-need dead"><strong>' + label + '</strong> imkonsiz (max ' + numFmt.format(earned + remainingMax) + ')</span>';
    }
    var cls = need <= remainingMax * 0.55 ? 'ok' : (need <= remainingMax * 0.85 ? 'warn' : 'hot');
    return '<span class="lmsx-need ' + cls + '"><strong>' + label + '</strong> +' + numFmt.format(need) + ' ball</span>';
  }

  function buildCoursesList(data) {
    var courses = Array.isArray(data.courses) ? data.courses.slice() : [];
    var manual = readManual();
    // Qo'lda qo'shilgan topshiriqlarni ham tegishli faniga birlashtiramiz
    var byName = new Map();
    courses.forEach(function (c) {
      byName.set(c.name.toLowerCase(), {
        id: c.id,
        name: c.name,
        teacher: c.teacher || '',
        attendance: Number(c.attendance) || 0,
        failed: Boolean(c.failed),
        url: officialUrl(c.url || ''),
        earned: Number(c.earned) || 0,
        max_points: Number(c.max_points) || 50,
        activities: Array.isArray(c.activities) ? c.activities.slice() : []
      });
    });

    manual.tasks.forEach(function (t) {
      var key = (t.course || 'Boshqa').toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, {
          id: 'manual-' + key, name: t.course || 'Boshqa', teacher: '', attendance: 0,
          failed: false, url: '', earned: 0, max_points: 50, activities: []
        });
      }
      byName.get(key).activities.push({
        id: t.id, kind: 'Qo‘lda', teacher: '', title: t.title, due: t.due,
        score: null, max: null, submitted: Boolean(t.done), done: Boolean(t.done),
        url: officialUrl(t.url || ''), manual: true
      });
    });

    return Array.from(byName.values());
  }

  function renderCourseBlock(c, onlyIncomplete) {
    var acts = c.activities || [];
    var filtered = onlyIncomplete
      ? acts.filter(function (a) {
          if (a.manual) return !a.done;
          if (typeof a.score === 'number' && typeof a.max === 'number') return a.score < a.max;
          return !a.done;
        })
      : acts;

    // Joriy maks odatda 50 ball, yakuniy nazorat esa 50 ball (jami 100)
    var currentMax = c.max_points > 0 ? c.max_points : 50;
    var finalMax = currentMax <= 50 ? 50 : Math.max(0, 100 - currentMax);
    var ungradedCurrentMax = 0;
    acts.forEach(function (a) {
      if (a.score === null && typeof a.max === 'number') ungradedCurrentMax += a.max;
    });
    var remainingPossible = finalMax + ungradedCurrentMax;
    var pct = currentMax > 0 ? Math.min(100, Math.round((c.earned / currentMax) * 100)) : 0;
    var barCls = pct >= 85 ? 'ok' : (pct >= 60 ? 'ora' : 'err');
    var lostPts = Math.max(0, Math.round((currentMax - c.earned - ungradedCurrentMax) * 100) / 100);

    var taskRows = filtered.length
      ? filtered.map(function (a) {
          var dueText = a.due ? dateFormat.format(dueTime(a.due)) : '—';
          var isOver = a.due && !a.done && dueTime(a.due).getTime() < Date.now();
          var scoreHtml = '';
          var rowCls = '';
          if (typeof a.score === 'number' && typeof a.max === 'number') {
            var full = a.score >= a.max;
            var zero = a.score === 0;
            rowCls = full ? 'is-full' : (zero ? 'is-zero' : 'is-part');
            scoreHtml = '<span class="lmsx-score ' + rowCls + '">' + numFmt.format(a.score) + ' / ' + numFmt.format(a.max) + '</span>';
          } else if (typeof a.max === 'number') {
            rowCls = isOver ? 'is-zero' : 'is-open';
            scoreHtml = '<span class="lmsx-score ' + rowCls + '">— / ' + numFmt.format(a.max) + '</span>';
          } else {
            rowCls = a.done ? 'is-full' : (isOver ? 'is-zero' : 'is-open');
            scoreHtml = '<span class="lmsx-score ' + rowCls + '">' + (a.done ? 'Bajarildi' : 'Ochiq') + '</span>';
          }
          var manualCtrls = a.manual && editable()
            ? '<button type="button" class="lmsx-mini" title="Holat" data-act="tuitLmsToggle" data-arg=\'' + App.arg({id: a.id}) + '\'>' + (a.done ? '↺' : '✓') + '</button>' +
              '<button type="button" class="lmsx-mini" title="Tahrirlash" data-act="tuitLmsEdit" data-arg=\'' + App.arg({kind: 'tasks', id: a.id}) + '\'>✎</button>'
            : '';
          return '<div class="lmsx-task ' + rowCls + '">' +
            '<div class="lmsx-task-main">' +
              '<span class="lmsx-task-title">' + App.esc(a.title) + '</span>' +
              '<span class="lmsx-task-meta">' + App.esc(a.kind || 'Topshiriq') + ' · ' + App.esc(dueText) + '</span>' +
            '</div>' +
            '<div class="lmsx-task-r">' + scoreHtml + manualCtrls + '</div>' +
          '</div>';
        }).join('')
      : '<div class="lmsx-empty-sub">' + (onlyIncomplete ? 'Barcha topshiriqlardan to‘liq ball olingan ✓' : 'Topshiriq qo‘yilmagan') + '</div>';

    return '<section class="lmsx-course">' +
      '<div class="lmsx-c-head">' +
        '<div class="lmsx-c-info">' +
          '<div class="lmsx-c-title-row">' +
            '<h2>' + App.esc(c.name) + '</h2>' +
            (c.url ? '<a class="lmsx-c-link" href="' + App.esc(c.url) + '" target="_blank" rel="noopener noreferrer">LMS ↗</a>' : '') +
          '</div>' +
          '<div class="lmsx-c-meta">' +
            (c.teacher ? '<span>' + App.esc(c.teacher) + '</span>' : '') +
            '<span class="lmsx-att' + (c.failed ? ' err' : '') + '">Davomat: ' + c.attendance + '</span>' +
            '<span>' + acts.length + ' ta topshiriq</span>' +
            (lostPts > 0 ? '<span class="lmsx-lost">-' + numFmt.format(lostPts) + ' yo‘qotilgan</span>' : '<span class="lmsx-ok-tag">100% to‘liq</span>') +
          '</div>' +
        '</div>' +
        '<div class="lmsx-c-score">' +
          '<div class="lmsx-c-num">' + numFmt.format(c.earned) + '<small> / ' + numFmt.format(currentMax) + '</small></div>' +
          '<div class="lmsx-bar"><i class="' + barCls + '" style="width:' + pct + '%"></i></div>' +
        '</div>' +
      '</div>' +

      '<div class="lmsx-needs">' +
        '<span class="lmsx-needs-lbl">Yakuniydan (max ' + numFmt.format(finalMax) + ') kerak:</span>' +
        needBadge('3 (60)', 60, c.earned, remainingPossible) +
        needBadge('4 (70)', 70, c.earned, remainingPossible) +
        needBadge('5 (90)', 90, c.earned, remainingPossible) +
      '</div>' +

      '<div class="lmsx-tasks">' + taskRows + '</div>' +
    '</section>';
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
      var courses = buildCoursesList(data);
      var onlyIncomplete = params.filter === 'incomplete';

      var totalTasks = 0, totalEarned = 0, totalMax = 0, incompleteCount = 0;
      courses.forEach(function (c) {
        totalEarned += c.earned;
        totalMax += c.max_points;
        (c.activities || []).forEach(function (a) {
          totalTasks++;
          if (typeof a.score === 'number' && typeof a.max === 'number') {
            if (a.score < a.max) incompleteCount++;
          } else if (!a.done) {
            incompleteCount++;
          }
        });
      });

      var isLive = syncStatus === 'ok' && imported;
      var syncMeta = isLive
        ? 'Ulangan · ' + timeShort.format(new Date(imported.at))
        : (syncLabels[syncStatus] || 'Kutilmoqda');

      page.innerHTML =
        '<div class="lmsx">' +
          '<header class="lmsx-head">' +
            '<div class="lmsx-head-l">' +
              '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({v: 'tools'}) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="19"></span></button>' +
              '<div>' +
                '<div class="lmsx-title-row"><h1>TUIT-LMS</h1>' +
                  '<span class="lmsx-live' + (isLive ? ' ok' : '') + '"><i class="lmsx-dot"></i>' + App.esc(syncMeta) + '</span>' +
                '</div>' +
                '<p class="lmsx-sub">' + App.esc(imported?.semester || 'Fanlar va topshiriqlar') +
                  (courses.length ? ' · ' + courses.length + ' fan · ' + totalTasks + ' topshiriq · Jami ' + numFmt.format(totalEarned) + ' / ' + numFmt.format(totalMax) + ' ball' : '') +
                '</p>' +
              '</div>' +
            '</div>' +
            '<div class="lmsx-head-r">' +
              '<div class="lmsx-filter">' +
                '<button type="button" class="lmsx-fbtn' + (!onlyIncomplete ? ' active' : '') + '" data-act="go" data-arg=\'' + App.arg({v: 'tools_lms', p: {filter: 'all'}}) + '\'>Barchasi (' + totalTasks + ')</button>' +
                '<button type="button" class="lmsx-fbtn' + (onlyIncomplete ? ' active' : '') + '" data-act="go" data-arg=\'' + App.arg({v: 'tools_lms', p: {filter: 'incomplete'}}) + '\'>Kam ball / Ochiq (' + incompleteCount + ')</button>' +
              '</div>' +
              (canImport() ? '<button type="button" class="lmsx-btn" data-act="tuitLmsSync"><span data-icon="refresh" data-icon-size="14"></span>Yangilash</button>' : '') +
              (editable() ? '<button type="button" class="lmsx-btn" data-act="tuitLmsEdit" data-arg=\'' + App.arg({kind: 'tasks', semester: imported?.semester || ''}) + '\'>+ Topshiriq</button>' : '') +
              '<a class="lmsx-btn" href="' + LMS + 'student/my-courses" target="_blank" rel="noopener noreferrer">LMS ↗</a>' +
            '</div>' +
          '</header>' +

          '<div class="lmsx-grid">' +
            (courses.length
              ? courses.map(function (c) { return renderCourseBlock(c, onlyIncomplete); }).join('')
              : '<div class="lmsx-empty">Fanlar hali yuklanmagan. Lokal userbot sinxronlashini kuting yoki Yangilash tugmasini bosing.</div>') +
          '</div>' +
        '</div>';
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
      App.reload();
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
