(function () {
  'use strict';

  var STORAGE = 'tools_tuit_lms_v1';
  var LMS = 'https://lms.tuit.uz/';
  var dateFormat = new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent', dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23'
  });
  var number = new Intl.NumberFormat('uz-UZ', {maximumFractionDigits: 2});

  function read() {
    try {
      var data = JSON.parse(localStorage.getItem(STORAGE));
      if (data && Array.isArray(data.tasks) && Array.isArray(data.grades)) return data;
    } catch (_) {}
    return {tasks: [], grades: []};
  }

  function editable() {
    return !(window.Auth && Auth.isReadOnly && Auth.isReadOnly());
  }

  function save(data) {
    if (!editable()) return false;
    try { localStorage.setItem(STORAGE, JSON.stringify(data)); }
    catch (_) { App.toast('Ma’lumotlarni saqlab bo‘lmadi'); return false; }
    if (window.Notify) Notify.syncAllReminders();
    return true;
  }

  function dueTime(value) { return new Date(value + ':00+05:00'); }

  function officialUrl(value) {
    try {
      var url = new URL(value);
      if (url.origin === LMS.slice(0, -1) && !url.username && !url.password) return url.href;
    } catch (_) {}
    return '';
  }

  function matchesSemester(item, semester) {
    return !semester || item.semester === semester;
  }

  function rowButton(label, icon, action, args) {
    return '<button type="button" class="icon-btn ghost" title="' + label + '" aria-label="' + label +
      '" data-act="' + action + '" data-arg=\'' + App.arg(args) +
      '\'><span data-icon="' + icon + '" data-icon-size="18"></span></button>';
  }

  function assignmentRows(tasks) {
    if (!tasks.length) return App.empty({icon: 'calendar', title: 'Topshiriqlar yo‘q'});
    return '<div class="chat-list">' + tasks.slice().sort(function (a, b) {
      return Number(a.done) - Number(b.done) || a.due.localeCompare(b.due);
    }).map(function (task) {
      var due = dueTime(task.due);
      var status = task.done ? 'Bajarildi' : (due.getTime() < Date.now() ? 'Muddati o‘tgan' : '');
      var url = officialUrl(task.url);
      var text = '<span class="chat-main"><span class="chat-title">' + App.esc(task.title) +
        '</span><span class="chat-sub">' + App.esc(task.course) + ' · ' + App.esc(dateFormat.format(due)) +
        (status ? ' · ' + status : '') + '</span></span>';
      return '<div class="chat-item">' +
        (url ? '<a class="chat-row" target="_blank" rel="noopener noreferrer" href="' + App.esc(url) + '">' + text + '</a>' :
          '<div class="chat-row">' + text + '</div>') +
        (editable() ? rowButton(task.done ? 'Qayta ochish' : 'Bajarildi deb belgilash',
          task.done ? 'refresh' : 'check', 'tuitLmsToggle', {id: task.id}) +
          rowButton('Tahrirlash', 'edit', 'tuitLmsEdit', {kind: 'tasks', id: task.id}) : '') + '</div>';
    }).join('') + '</div>';
  }

  function gradeRows(grades) {
    if (!grades.length) return App.empty({icon: 'book', title: 'Baholar kiritilmagan'});
    var courses = new Map();
    var totalScore = 0, totalMax = 0;
    grades.forEach(function (grade) {
      if (!courses.has(grade.course)) courses.set(grade.course, {score: 0, max: 0, items: []});
      var course = courses.get(grade.course);
      course.score += grade.score;
      course.max += grade.max;
      course.items.push(grade);
      totalScore += grade.score;
      totalMax += grade.max;
    });
    return '<div class="gpa-summary"><div><strong>' + number.format(100 * totalScore / totalMax) +
      '%</strong><span>Jami ball ulushi</span></div><div><strong>' + number.format(totalScore) +
      ' / ' + number.format(totalMax) + '</strong><span>Ball</span></div><div><strong>' + courses.size +
      '</strong><span>Fan</span></div></div>' +
      Array.from(courses, function (pair) {
        var title = pair[0], course = pair[1];
        var percent = number.format(100 * course.score / course.max);
        return '<details class="lms-course"><summary>' + App.esc(title) + '<span>' + percent +
          '% · ' + number.format(course.score) + ' / ' + number.format(course.max) + '</span></summary>' +
          course.items.map(function (grade) {
            return '<div class="chat-item"><div class="chat-row"><span class="chat-main"><span class="chat-title">' +
              App.esc(grade.title) + '</span><span class="chat-sub">' + number.format(grade.score) + ' / ' +
              number.format(grade.max) + '</span></span></div>' +
              (editable() ? rowButton('Tahrirlash', 'edit', 'tuitLmsEdit', {kind: 'grades', id: grade.id}) : '') + '</div>';
          }).join('') + '</details>';
      }).join('');
  }

  App.view('tools_lms', {
    title: 'TUIT-LMS', icon: 'book',
    render: function (page, params) {
      var data = read();
      var tab = params.tab === 'grades' ? 'grades' : 'tasks';
      var semesters = Array.from(new Set(data.tasks.concat(data.grades).map(function (item) {
        return item.semester;
      }))).sort(function (a, b) { return a.localeCompare(b, 'uz', {numeric: true}); });
      var semester = semesters.includes(params.semester) ? params.semester : (semesters.at(-1) || '');
      if (params.semester === 'all') semester = '';
      var items = data[tab].filter(function (item) { return matchesSemester(item, semester); });
      var now = Date.now();
      var overdue = tab === 'tasks' ? items.filter(function (item) {
        return !item.done && dueTime(item.due).getTime() < now;
      }).length : 0;
      var completed = tab === 'tasks' ? items.filter(function (item) { return item.done; }).length : 0;
      page.innerHTML = '<section class="gpa-page lms-page"><div class="gpa-toolbar">' +
        rowButton('Tools bo‘limiga qaytish', 'arrowLeft', 'go', {v: 'tools'}) +
        '<a class="btn sec" href="' + LMS + 'login/oneid" target="_blank" rel="noopener noreferrer">OneID orqali kirish</a></div>' +
        '<h1>TUIT-LMS</h1><p class="muted lms-status">Ma’lumotlar qo‘lda kiritiladi. Avtomatik sinxronlash ulanmagan.</p>' +
        '<div class="lms-controls"><div class="lms-tabs" aria-label="TUIT-LMS bo‘limlari">' +
        [['tasks', 'Topshiriqlar'], ['grades', 'Baholar']].map(function (choice) {
          return '<button type="button" class="btn ' + (choice[0] === tab ? '' : 'sec') + '" aria-pressed="' +
            (choice[0] === tab) + '" data-act="go" data-arg=\'' +
            App.arg({v: 'tools_lms', p: {tab: choice[0], semester: semester || 'all'}}) + '\'>' + choice[1] + '</button>';
        }).join('') + '</div><label class="field"><span>Semestr</span><select class="input" id="lms-semester">' +
        '<option value="all">Barcha semestrlar</option>' + semesters.map(function (value) {
          return '<option' + (value === semester ? ' selected' : '') + '>' + App.esc(value) + '</option>';
        }).join('') + '</select></label></div>' +
        (editable() ? '<div class="lms-actions"><button type="button" class="btn" data-act="tuitLmsEdit" data-arg=\'' +
          App.arg({kind: tab, semester: semester}) + '\'>' + (tab === 'tasks' ? 'Topshiriq qo‘shish' : 'Ball qo‘shish') + '</button>' +
          (tab === 'tasks' ? '<button type="button" class="btn sec" data-act="notifySettings">Bildirishnomalar</button>' : '') + '</div>' : '') +
        (tab === 'tasks' ? '<div class="gpa-summary"><div><strong>' + (items.length - overdue - completed) + '</strong><span>Ochiq</span></div>' +
          '<div><strong>' + overdue + '</strong><span>Muddati o‘tgan</span></div><div><strong>' +
          completed + '</strong><span>Bajarilgan</span></div></div>' +
          assignmentRows(items) : gradeRows(items)) + '</section>';
      page.querySelector('#lms-semester').onchange = function () {
        App.go('tools_lms', {tab: tab, semester: this.value});
      };
      App.icons(page);
    }
  });

  App.actions.tuitLmsToggle = function (args) {
    var data = read();
    var item = data.tasks.find(function (task) { return task.id === args.id; });
    if (!item) return;
    item.done = !item.done;
    if (save(data)) App.reload();
  };

  App.actions.tuitLmsEdit = function (args) {
    if (!editable() || !['tasks', 'grades'].includes(args.kind)) return;
    var tasks = args.kind === 'tasks';
    var current = read()[args.kind].find(function (item) { return item.id === args.id; });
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
      var data = read();
      var index = data[args.kind].findIndex(function (old) { return old.id === record.id; });
      if (current && index < 0) return;
      if (index < 0) data[args.kind].push(record);
      else data[args.kind][index] = record;
      if (!save(data)) return;
      if (tasks && !current && window.Notify) {
        Notify.emit({title: 'TUIT-LMS · Topshiriq qo‘shildi', body: record.title, route: 'tools_lms', sec: 'tools_lms'}).catch(function () {});
      }
      App.closeSheet();
      App.go('tools_lms', {tab: args.kind, semester: record.semester});
    };
  };

  App.actions.tuitLmsDelete = function (args) {
    if (!editable() || !['tasks', 'grades'].includes(args.kind)) return;
    App.confirm('Ushbu yozuv o‘chirilsinmi?', function () {
      var data = read();
      data[args.kind] = data[args.kind].filter(function (item) { return item.id !== args.id; });
      if (save(data)) App.reload();
    }, {danger: true, yes: 'O‘chirish'});
  };

  App.tuitLmsReminders = function (date) {
    if (!editable()) return [];
    return read().tasks.filter(function (task) { return !task.done; }).flatMap(function (task) {
      return [1440, 60].map(function (minutes) {
        var deadline = dueTime(task.due);
        var fire = new Date(deadline.getTime() - minutes * 60000);
        if (fire.toDateString() !== date.toDateString()) return null;
        return {
          id: 'lms_' + task.id + '_' + task.due + '@' + minutes,
          minute: fire.getHours() * 60 + fire.getMinutes(),
          title: task.title, body: task.course + ' · ' + dateFormat.format(deadline) + ' (Toshkent)'
        };
      }).filter(Boolean);
    });
  };
})();
