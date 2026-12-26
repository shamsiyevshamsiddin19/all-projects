/* GPA besh ballik baholarni fan kreditlari bilan vaznlash orqali hisoblanadi. */
(function () {
  'use strict';

  var semesters = [
    [["O‘zbekistonning eng yangi tarixi",4,4],["Ingliz tili I",4,4],["Hisob (Calculus) 1",6,5],["Fizika 1 (6 kr)",6,4],["Dasturlash 1-a",6,5],["Akademik yozuv",4,4]],
    [["Dinshunoslik (M)",4,3],["Falsafa (M)",4,4],["Ingliz tili II",4,3],["Hisob (Calculus) 2",6,4],["Fizika 2 (4 kr)",4,5],["Dasturlash 2 (DI)",4,4],["Ma’lumotlar tuzilmasi va algoritmlar (4 kr)",4,4]],
    [["Chiziqli algebra (6 kr)",6,4],["Ma’lumotlar bazasi",6,4],["Elektronika va sxemalar",6,4],["Diskret tuzilmalar",6,4],["Kompyuter tarmoqlari",6,4]],
    [["Differensial tenglamalar (6 kr)",6,4],["Kiberxavfsizlik asoslari",6,4],["Sun’iy intellekt asoslari (M)",6,4],["Ehtimollar va statistika",6,5],["Hisoblash tafakkuri va dasturlashga kirish",6,5]],
    [["Algoritmlarni loyihalash",6,5],["Dasturiy injiniringga kirish",6,5],["Operatsion tizimlar",6,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["Ochiq tanlov fan",4,5]],
    [["Dasturiy ta’minot tizimlarini loyihalash",6,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["IT/Mutaxassislik tanlov fani (4 kr)",4,5],["IT/Mutaxassislik tanlov fani",6,5],["IT/Mutaxassislik tanlov fani",6,5],["Ochiq tanlov fan",4,5]],
    [["Dasturiy ta’minotni testlash (4 kr)",4,5],["DT arxitekturasi (4 kr)",4,5],["IT/Mutaxassislik tanlov fani",6,5],["IT/Mutaxassislik tanlov fani",6,5],["IT/Mutaxassislik tanlov fani",6,5],["Individual loyiha (DI)",4,5]],
    Array.from({length: 6}, function () { return ["IT muhandislik fani",5,5]; })
  ];
  var legacyKey = 'tools_gpa_grades_v1';
  var storageKey = 'tools_gpa_education_v1';
  var recordPrefix = 'tools_gpa_record_v2:';
  // Shopify Burst — https://www.shopify.com/stock-photos/photos/books-and-graduation-cap
  var gpaIcon = '<span class="letter-icon" aria-hidden="true">GPA</span>';
  var roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; }
  }

  function validGrade(value) {
    return Number.isInteger(value) && value >= 2 && value <= 5;
  }

  function newProgram(id, name, weighted) {
    return { id: id, name: name, weighted: weighted, groups: [{ name: 'Fanlar', courses: [] }] };
  }

  function loadBase() {
    var saved = read(storageKey);
    if (Array.isArray(saved)) {
      var school = saved.find(function (program) { return program.id === 'school'; });
      if (school && school.groups.length === 1) addSchoolYears(school);
      return saved;
    }
    var grades = read(legacyKey);
    var university = newProgram('university', 'Universitet', true);
    university.groups = semesters.map(function (courses, semester) {
      return {
        name: roman[semester] + ' semestr',
        courses: courses.map(function (course, index) {
          var grade = grades && grades[semester] && grades[semester][index];
          return { id: 'initial-' + index, name: course[0], credits: course[1], grade: validGrade(grade) ? grade : course[2], seed: index };
        })
      };
    });
    var school = newProgram('school', 'Maktab', false);
    addSchoolYears(school);
    return [school, university, newProgram('masters', 'Magistratura', true)];
  }

  function addSchoolYears(school) {
    // Eski ro‘yxat o‘z joyida qoladi va hech bir sinfga taxminan biriktirilmaydi.
    school.groups[0].name = 'Shahodatnoma';
    for (var year = 1; year <= 11; year++) {
      school.groups.push({ name: year + '-sinf', courses: [] });
    }
  }

  function schoolGroups(program) {
    var years = program.groups.slice(1);
    return years.some(function (group) { return group.courses.length; })
      ? years : program.groups.slice(0, 1);
  }

  function isCustom(program) {
    return !['school', 'university', 'masters'].includes(program.id);
  }

  // Eski to‘plam saqlanadi. Yangi tahrirlar fan yoki ta’lim bo‘limi uchun alohida kalitga yoziladi.
  function load() {
    var programs = loadBase();
    var records = [];
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (!key || key.indexOf(recordPrefix) !== 0) continue;
      var record = read(key);
      if (record && record.program) records.push(record);
    }
    records.forEach(function (record) {
      if (record.course !== undefined) return;
      var existing = programs.find(function (program) { return program.id === record.program; });
      if (existing) {
        existing.archived = record.value.archived;
      } else {
        var created = newProgram(record.program, record.value.name, record.value.weighted);
        created.archived = record.value.archived;
        programs.push(created);
      }
    });
    records.forEach(function (record) {
      if (record.course === undefined) return;
      var group = getCourseGroup(programs, { id: record.program, group: record.group });
      if (!group) return;
      var index = group.courses.findIndex(function (course) { return course.id === record.course; });
      if (index < 0) {
        if (record.value) group.courses.push(record.value);
      } else if (record.value) {
        group.courses[index] = record.value;
      } else {
        group.courses.splice(index, 1);
      }
    });
    return programs;
  }

  function recordsFor(programs) {
    var records = new Map();
    programs.forEach(function (program) {
      var programKey = recordPrefix + encodeURIComponent(program.id);
      records.set(programKey, { program: program.id, value: {
        name: program.name, weighted: program.weighted, archived: !!program.archived
      } });
      program.groups.forEach(function (group, groupIndex) {
        group.courses.forEach(function (course) {
          var key = programKey + ':' + groupIndex + ':' + encodeURIComponent(course.id);
          records.set(key, { program: program.id, group: groupIndex, course: course.id, value: course });
        });
      });
    });
    return records;
  }

  function save(programs) {
    try {
      var before = recordsFor(load());
      var after = recordsFor(programs);
      after.forEach(function (record, key) {
        var value = JSON.stringify(record);
        if (value !== JSON.stringify(before.get(key))) localStorage.setItem(key, value);
      });
      before.forEach(function (record, key) {
        if (!after.has(key)) localStorage.setItem(key, JSON.stringify(Object.assign({}, record, { value: null })));
      });
      return true;
    } catch (_) {
      App.toast('Saqlanmadi. Qayta urinib ko‘ring.');
      return false;
    }
  }

  function calculate(groups, weighted) {
    var weight = 0, points = 0, count = 0;
    groups.forEach(function (group) {
      group.courses.forEach(function (course) {
        var credits = weighted ? course.credits : 1;
        weight += credits;
        points += credits * course.grade;
        count++;
      });
    });
    return { credits: weight, count: count, value: weight ? (points / weight).toFixed(2) : '—' };
  }

  function goButton(label, view, params) {
    return '<button type="button" class="btn ghost" data-act="go" data-arg=\'' +
      App.arg({ v: view, p: params }) + '\'>' + App.esc(label) + '</button>';
  }

  function subjectTable(program, group, index) {
    var result = calculate([group], program.weighted);
    var creditsHeading = program.weighted ? '<th scope="col" class="gpa-number">Kredit</th>' : '';
    var rows = group.courses.map(function (course) {
      return '<tr><td><button type="button" class="gpa-course" data-act="gpaCourse" data-arg=\'' +
        App.arg({ id: program.id, group: index, course: course.id }) + '\'>' +
        App.esc(course.name) + '<span data-icon="edit" data-icon-size="13" aria-hidden="true"></span></button></td>' +
        (program.weighted ? '<td class="gpa-number">' + App.esc(course.credits) + '</td>' : '') +
        '<td class="gpa-number">' + App.esc(course.grade) + '</td></tr>';
    }).join('');
    return '<section class="gpa-semester"><div class="gpa-semester-head"><h2>' + App.esc(group.name) + '</h2>' +
      '<span>' + (program.weighted ? 'GPA ' : 'O‘rtacha ') + result.value + '</span></div>' +
      (rows ? '<table class="gpa-table"><thead><tr><th scope="col">Fan</th>' + creditsHeading +
        '<th scope="col" class="gpa-number">Baho</th></tr></thead><tbody>' + rows + '</tbody></table>' : '') +
      '<button type="button" class="gpa-add-course" data-act="gpaCourse" data-arg=\'' +
        App.arg({ id: program.id, group: index }) + '\'><span data-icon="plus" data-icon-size="15"></span>Fan qo‘shish</button></section>';
  }

  App.view('tools', {
    title: 'Tools', icon: 'sliders',
    render: function (page) {
      page.innerHTML = '<div class="chat-list tools-list"><button type="button" class="chat-row" data-act="go" data-arg=\'' +
        App.arg({ v: 'gpa' }) + '\'>' +
        gpaIcon +
        '<span class="chat-main"><span class="chat-title">GPA kalkulyatori</span>' +
        '<span class="chat-sub">Fanlar, kreditlar va baholar bo‘yicha hisoblash</span></span>' +
        '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button>' +
        '<button type="button" class="chat-row" data-act="go" data-arg=\'' + App.arg({ v: 'tools_timer' }) + '\'>' +
        '<span class="letter-icon" data-icon="clock" data-icon-size="23" aria-hidden="true"></span>' +
        '<span class="chat-main"><span class="chat-title">Taymer</span>' +
        '<span class="chat-sub">Davomiylik, Pomodoro, sekundomer va soat</span></span>' +
        '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button>' +
        '<button type="button" class="chat-row" data-act="go" data-arg=\'' + App.arg({ v: 'tools_lms' }) + '\'>' +
        '<span class="letter-icon" data-icon="book" data-icon-size="23" aria-hidden="true"></span>' +
        '<span class="chat-main"><span class="chat-title">TUIT-LMS</span>' +
        '<span class="chat-sub">Topshiriqlar, deadline va semestr baholari</span></span>' +
        '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button>' +
        (!(window.Auth && Auth.isReadOnly && Auth.isReadOnly()) ?
          '<button type="button" class="chat-row" data-act="go" data-arg=\'' + App.arg({ v: 'tools/books' }) + '\'>' +
          '<span class="letter-icon" data-icon="book" data-icon-size="23" aria-hidden="true"></span>' +
          '<span class="chat-main"><span class="chat-title">Kitoblarim</span>' +
          '<span class="chat-sub">O‘qigan kitoblarim</span></span>' +
          '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button>' +
          '<button type="button" class="chat-row" data-act="go" data-arg=\'' + App.arg({ v: 'tools/tv' }) + '\'>' +
          '<span class="letter-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8"/></svg></span>' +
          '<span class="chat-main"><span class="chat-title">Mening TV</span>' +
          '<span class="chat-sub">Jonli efir, kanallar va teledastur</span></span>' +
          '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button>' +
          '<button type="button" class="chat-row" data-act="go" data-arg=\'' + App.arg({ v: 'tools_anonymous' }) + '\'>' +
          '<span class="letter-icon" data-icon="message" data-icon-size="23" aria-hidden="true"></span>' +
          '<span class="chat-main"><span class="chat-title">Anonim xabarlar</span>' +
          '<span class="chat-sub">Suhbatlar va javoblar</span></span>' +
          '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16" aria-hidden="true"></span></button>' : '') +
        '</div>';
    }
  });

  var closeTV;
  App.view('tools/tv', {
    nav: 'tools', title: 'Mening TV', icon: 'video', fullscreen: true,
    render: function (page) {
      document.body.classList.add('tv-screen');
      page.innerHTML = '<header class="topbar"><button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
        App.arg({ v: 'tools' }) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span>' +
        '</button><h1>Mening TV</h1><span class="tv-catalog" role="status"></span></header><div class="tv-stage"><div class="load-wrap">' +
        '<div class="spinner" role="status" aria-label="Pleyer yuklanmoqda"></div></div></div>';
      var stage = page.querySelector('.tv-stage');
      var origin = window.YordamchiShell || location.hostname === '127.0.0.1'
        ? 'https://y.shamsiyev.uz' : location.origin;
      var frame = document.createElement('iframe');
      frame.title = 'Mening TV';
      frame.allow = 'autoplay; fullscreen; picture-in-picture';
      frame.referrerPolicy = 'no-referrer';
      var timeout = setTimeout(fail, 25000);
      var refresh, stopped = false;

      function stop() {
        stopped = true;
        clearTimeout(timeout);
        clearTimeout(refresh);
        window.removeEventListener('message', receive);
        frame.remove();
      }
      function fail() {
        if (stopped) return;
        stop();
        stage.innerHTML = App.empty({ icon: 'video', title: 'Efirga ulanib bo‘lmadi',
          text: 'Internet aloqasini tekshirib, qayta urinib ko‘ring.' }) +
          '<button type="button" class="btn sec">Qayta urinish</button>';
        stage.querySelector('button').onclick = App.reload;
        App.icons(stage);
      }
      async function authorize() {
        try {
          var result = await App.call('tv_session');
          if (stopped) return;
          if (!result.ticket) return fail();
          frame.contentWindow.postMessage({ type: 'tv-session', ticket: result.ticket }, origin);
          refresh = setTimeout(authorize, 10 * 60 * 1000);
        } catch (_) { fail(); }
      }
      function receive(event) {
        if (event.origin !== origin || event.source !== frame.contentWindow) return;
        if (event.data === 'tv-ready') {
          clearTimeout(refresh);
          authorize();
        } else if (event.data && event.data.type === 'tv-catalog') {
          var count = event.data.count;
          var updated = new Date(event.data.updated * 1000);
          if (!Number.isSafeInteger(count) || count < 1) return;
          var status = page.querySelector('.tv-catalog');
          status.textContent = count + ' ta efir';
          if (event.data.updated > 0 && !isNaN(updated.getTime())) {
            var date = updated.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'short' });
            var time = updated.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', hour12: false });
            status.textContent += ' · ' + time;
            status.title = 'IPTV-org · ' + date + ' ' + time + ' da yangilandi. Har 6 soatda tekshiriladi.';
            status.setAttribute('aria-label', count + ' ta efir. ' + status.title);
          }
        } else if (event.data === 'tv-connected') {
          clearTimeout(timeout);
          stage.querySelector('.load-wrap')?.remove();
          frame.focus();
        }
      }
      closeTV = stop;
      window.addEventListener('message', receive);
      frame.src = origin + '/mening-tv/';
      stage.appendChild(frame);
    },
    leave: function () {
      if (closeTV) closeTV();
      closeTV = null;
      document.body.classList.remove('tv-screen');
    }
  });

  var timerSession = null;
  var timerNavigation = null;

  function enableTimerNavigation(handle) {
    var navbar = App.el('botnav-wrap');
    if (!navbar) return;
    var listeners = new AbortController();
    var options = { signal: listeners.signal };
    var pointer = null;
    var hideAfter = null;

    function showNavigation(visible) {
      clearTimeout(hideAfter);
      document.body.classList.toggle('timer-nav-visible', visible);
      navbar.inert = !visible;
      handle.setAttribute('aria-expanded', String(visible));
      if (visible) hideAfter = setTimeout(function () {
        if (!navbar.contains(document.activeElement)) showNavigation(false);
      }, 5000);
    }

    handle.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary || e.button !== 0) return;
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
      handle.setPointerCapture(e.pointerId);
    }, options);
    handle.addEventListener('pointerup', function (e) {
      if (!pointer || pointer.id !== e.pointerId) return;
      var up = pointer.y - e.clientY;
      if (up > 22 && up > Math.abs(e.clientX - pointer.x)) showNavigation(true);
      pointer = null;
    }, options);
    handle.addEventListener('pointercancel', function () { pointer = null; }, options);
    handle.addEventListener('click', function () { showNavigation(true); }, options);
    document.addEventListener('pointerdown', function (e) {
      if (document.body.classList.contains('timer-nav-visible') && !handle.contains(e.target) &&
          !navbar.contains(e.target)) showNavigation(false);
    }, options);

    showNavigation(false);
    return {
      hide: function () { showNavigation(false); },
      cleanup: function () {
        listeners.abort();
        showNavigation(false);
        navbar.inert = false;
      }
    };
  }

  function timerUser() {
    var user = window.Auth && Auth.user;
    if (!user) return null;
    var email = String(user.doktor_email || user.email || '').trim().toLowerCase();
    return email || String(user.doktor_id || user.id || '') || null;
  }

  function timerSessionMatches(session, owner) {
    // The remembered session can open Tools before its owner is confirmed.
    if (session.owner === null && owner !== null) session.owner = owner;
    return session.owner === owner;
  }

  App.resetStudyTimer = function () {
    if (!timerSession) return;
    timerSession.controller.destroy();
    timerSession.host.remove();
    timerSession = null;
  };

  async function openStudyTimer(target) {
    var owner = timerUser();
    if (timerSession && !timerSessionMatches(timerSession, owner)) App.resetStudyTimer();
    if (timerSession) {
      target.replaceChildren(timerSession.host);
      timerSession.controller.activate();
      return;
    }

    try {
      var parts = await Promise.all([
        import('../../study-timer/js/app.js?v=timer-sheet-v1'),
        fetch('assets/study-timer/timer.html?v=timer-sheet-v1'),
        fetch('assets/study-timer/style.css?v=timer-sheet-v1')
      ]);
      if (!parts[1].ok || !parts[2].ok) throw new Error('Taymer fayllari yuklanmadi');
      var content = await Promise.all([parts[1].text(), parts[2].text()]);
      if (!target.isConnected) return;
      var session = { owner: owner };
      if (!timerSessionMatches(session, timerUser())) return;

      var host = document.createElement('div');
      var root = host.attachShadow({ mode: 'open' });
      root.innerHTML = content[0];
      var style = document.createElement('style');
      style.textContent = content[1];
      root.prepend(style);
      target.replaceChildren(host);
      var controller = parts[0].mountStudyTimer(root, {
        notifyOutside: App.toast,
        goBack: function () { App.go('tools'); },
        onFullscreen: function (active) {
          if (host.isConnected) document.body.classList.toggle('timer-fullscreen', active);
        },
        onControlsHidden: function (hidden) {
          if (host.isConnected) {
            document.body.classList.toggle('timer-controls-hidden', hidden);
            if (hidden && timerNavigation) timerNavigation.hide();
          }
        },
        isCurrentUser: function () { return timerSessionMatches(session, timerUser()); }
      });
      session.host = host;
      session.controller = controller;
      timerSession = session;
      controller.activate();
    } catch (error) {
      if (target.isConnected) {
        target.innerHTML = App.empty({ icon: 'clock', title: 'Taymer yuklanmadi', text: error.message });
        App.icons(target);
      }
    }
  }

  App.view('tools_timer', {
    nav: 'tools',
    title: 'Taymer',
    icon: 'clock',
    render: function (page) {
      document.body.classList.add('timer-screen');
      page.innerHTML = '<div id="tools-timer-mount"><div class="load-wrap"><div class="spinner"></div></div></div>' +
        '<button class="timer-nav-handle" type="button" aria-label="Pastki menyuni ochish" ' +
        'aria-controls="botnav-wrap" aria-expanded="false"><span aria-hidden="true"></span></button>';
      timerNavigation = enableTimerNavigation(page.querySelector('.timer-nav-handle'));
      openStudyTimer(page.querySelector('#tools-timer-mount'));
    },
    leave: function () {
      if (timerSession) timerSession.controller.deactivate();
      if (timerNavigation) timerNavigation.cleanup();
      timerNavigation = null;
      document.body.classList.remove('timer-screen', 'timer-fullscreen', 'timer-controls-hidden');
    }
  });

  App.view('gpa', {
    nav: 'tools',
    title: 'GPA kalkulyatori', icon: 'chart',
    render: function (page, params) {
      var programs = load();
      var program = programs.find(function (item) { return !item.archived && item.id === params.education; });
      if (!program) {
        page.innerHTML = '<section class="gpa-page"><div class="gpa-toolbar">' + goButton('← Tools', 'tools') + '</div>' +
          '<div class="gpa-heading">' + gpaIcon +
          '<h1>GPA kalkulyatori</h1></div><div class="chat-list">' + programs.filter(function (item) { return !item.archived; }).map(function (item) {
            var result = calculate(item.id === 'school' ? schoolGroups(item) : item.groups, item.weighted);
            var icon = item.id === 'school' ? 'book' : 'chart';
            return '<button type="button" class="chat-row" data-act="go" data-arg=\'' +
              App.arg({ v: 'gpa', p: { education: item.id } }) + '\'><span class="chat-av gpa-program-icon" data-icon="' +
              icon + '" data-icon-size="21"></span><span class="chat-main"><span class="chat-title">' +
              App.esc(item.name) + '</span><span class="chat-sub">' + result.count + ' ta fan' +
              (result.count ? ' · ' + (item.weighted ? 'GPA ' : 'O‘rtacha ') + result.value : '') +
              '</span></span><span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span></button>';
          }).join('') + '</div><button type="button" class="btn sec gpa-add-program" data-act="gpaAddProgram">' +
          '<span data-icon="plus" data-icon-size="16"></span>Boshqa ta’lim qo‘shish</button></section>';
        return;
      }

      if (program.id === 'school') {
        renderSchool(page, program, params);
        return;
      }

      var result = calculate(program.groups, program.weighted);
      var isUniversity = program.id === 'university';
      page.innerHTML = '<section class="gpa-page"><div class="gpa-toolbar">' + goButton('← GPA kalkulyatori', 'gpa') +
        (isUniversity ? '<button type="button" class="btn sec" data-act="gpaReset">Boshlang‘ich baholar</button>' : '') +
        (isCustom(program) ? '<button type="button" class="btn sec" data-act="gpaArchiveProgram" data-arg=\'' +
          App.arg({ id: program.id }) + '\'>Ro‘yxatdan olib tashlash</button>' : '') +
        '</div><div class="gpa-heading"><h1>' + App.esc(program.name) + '</h1></div>' +
        '<div class="gpa-summary"><div><span>' + (program.weighted ? 'Umumiy GPA' : 'O‘rtacha baho') +
        '</span><strong id="gpa-total">' + result.value + '</strong></div>' +
        (isUniversity ? '<div><span>I–IV semestr</span><strong>' + calculate(program.groups.slice(0, 4), true).value +
          '</strong></div>' : '') +
        '<div><span>' + (program.weighted ? 'Jami kredit' : 'Fanlar') + '</span><strong>' +
        (program.weighted ? result.credits : result.count) + '</strong></div></div>' +
        '<div class="gpa-semesters">' + program.groups.map(function (group, index) {
          return subjectTable(program, group, index);
        }).join('') + '</div></section>';
    }
  });

  function renderSchool(page, program, params) {
    var selected = params.year === undefined ? -1 : Number(params.year);
    var group = Number.isInteger(selected) && program.groups[selected];
    var groups = group ? [group] : schoolGroups(program);
    var summary = calculate(groups, false);
    var label = group ? 'O‘rtacha baho' : groups[0] === program.groups[0] && summary.count
      ? 'Shahodatnoma fanlari o‘rtachasi' : 'Sinflar bo‘yicha o‘rtacha';
    var order = program.groups.slice(1).map(function (_, index) { return index + 1; }).concat(0);
    var rows = order.map(function (index) {
      var item = program.groups[index];
      if (index === 0 && !item.courses.length) return '';
      var result = calculate([item], false);
      return '<button type="button" class="chat-row" data-act="go" data-arg=\'' +
        App.arg({ v: 'gpa', p: { education: 'school', year: index } }) + '\'>' +
        '<span class="chat-main"><span class="chat-title">' + App.esc(item.name) + '</span>' +
        '<span class="chat-sub">' + result.count + ' ta fan' +
        (result.count ? ' · O‘rtacha ' + result.value : '') + '</span></span>' +
        '<span class="chat-arrow" data-icon="arrowLeft" data-icon-size="16"></span></button>';
    }).join('');
    page.innerHTML = '<section class="gpa-page"><div class="gpa-toolbar">' +
      (group ? goButton('← Maktab', 'gpa', { education: 'school' })
        : goButton('← GPA kalkulyatori', 'gpa')) +
      '</div><div class="gpa-heading"><h1>' + (group ? App.esc(group.name) : 'Maktab') + '</h1></div>' +
      '<div class="gpa-summary"><div><span>' + label + '</span><strong id="gpa-total">' +
      summary.value + '</strong></div><div><span>Fanlar</span><strong>' + summary.count +
      '</strong></div></div>' +
      (group ? '<div class="gpa-semesters">' + subjectTable(program, group, selected) + '</div>'
        : '<div class="chat-list">' + rows + '</div>') + '</section>';
  }

  function archiveProgram(id) {
    var programs = load();
    var program = programs.find(function (item) { return item.id === id; });
    if (!program || !isCustom(program)) return;
    program.archived = true;
    if (save(programs)) App.go('gpa');
  }

  App.actions.gpaArchiveProgram = function (args) { archiveProgram(args.id); };

  App.actions.gpaAddProgram = function () {
    var form = App.sheet(
      '<form id="gpa-program-form"><label class="field"><span>Ta’lim nomi</span>' +
      '<input class="input" name="title" maxlength="100" required></label>' +
      '<label class="field"><span>Hisoblash usuli</span><select class="input" name="method">' +
      '<option value="average">Oddiy o‘rtacha</option><option value="weighted">Kreditli GPA</option></select></label>' +
      '<button class="btn" type="submit">Qo‘shish</button></form>', { title: 'Boshqa ta’lim qo‘shish' }
    ).querySelector('form');
    form.onsubmit = function (event) {
      event.preventDefault();
      var name = form.elements.title.value.trim();
      if (!name) return App.toast('Ta’lim nomini kiriting.');
      var programs = load();
      var program = newProgram(App._uuid(), name, form.elements.method.value === 'weighted');
      programs.push(program);
      if (!save(programs)) return;
      App.closeSheet();
      App.go('gpa', { education: program.id });
    };
  };

  function getCourseGroup(programs, args) {
    var program = programs.find(function (item) { return item.id === args.id; });
    return program && program.groups[args.group];
  }

  App.actions.gpaCourse = function (args) {
    var programs = load();
    var program = programs.find(function (item) { return item.id === args.id; });
    var group = getCourseGroup(programs, args);
    if (!group) return;
    var course = group.courses.find(function (item) { return item.id === args.course; });
    if (args.course && !course) return App.reload();

    function updateCourses(entry) {
      var latest = load();
      var current = getCourseGroup(latest, args);
      if (!current) return App.reload();
      if (course) {
        var index = current.courses.findIndex(function (item) { return item.id === course.id; });
        if (index < 0) {
          App.closeSheet();
          App.toast('Bu fan ro‘yxatdan o‘chirilgan.');
          return App.reload();
        }
        if (entry) current.courses[index] = entry;
        else current.courses.splice(index, 1);
      } else {
        current.courses.push(entry);
      }
      if (!save(latest)) return;
      App.closeSheet();
      App.reload();
    }
    var form = App.sheet(
      '<form id="gpa-course-form"><label class="field"><span>Fan nomi</span>' +
      '<input class="input" name="subject" maxlength="160" required></label>' +
      (program.weighted ? '<label class="field"><span>Kredit</span>' +
        '<input class="input" type="number" name="credits" min="0.01" step="0.01" required></label>' : '') +
      '<label class="field"><span>Baho</span><select class="input" name="grade" required>' +
      '<option value="">Bahoni tanlang</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>' +
      '<div class="btn-row"><button class="btn" type="submit">Saqlash</button>' +
      (course ? '<button class="btn sec" type="button" id="gpa-delete-course">O‘chirish</button>' : '') +
      '</div></form>', { title: course ? 'Fanni tahrirlash' : 'Fan qo‘shish' }
    ).querySelector('form');

    if (course) {
      form.elements.subject.value = course.name;
      form.elements.grade.value = course.grade;
      if (program.weighted) form.elements.credits.value = course.credits;
      form.querySelector('#gpa-delete-course').onclick = function () {
        App.confirm('Bu fan va uning bahosi o‘chirilsinmi?', function () {
          updateCourses(null);
        }, { danger: true, yes: 'O‘chirish' });
      };
    }

    form.onsubmit = function (event) {
      event.preventDefault();
      var name = form.elements.subject.value.trim();
      var grade = Number(form.elements.grade.value);
      var credits = program.weighted ? Number(form.elements.credits.value) : 1;
      if (!name || !validGrade(grade) || !Number.isFinite(credits) || credits <= 0) {
        return App.toast('Fan nomi, baho va tegishli kreditni tekshiring.');
      }
      updateCourses({ id: course ? course.id : App._uuid(), seed: course ? course.seed : undefined,
        name: name, grade: grade, credits: credits });
    };
  };

  App.actions.gpaReset = function () {
    App.confirm('Universitetdagi boshlang‘ich fanlarning baholari qaytarilsinmi?', function () {
      var programs = load();
      var university = programs.find(function (item) { return item.id === 'university'; });
      if (!university) return;
      university.groups.forEach(function (group, index) {
        group.courses.forEach(function (course) {
          var initial = semesters[index] && semesters[index][course.seed];
          if (initial) course.grade = initial[2];
        });
      });
      if (save(programs)) App.reload();
    }, { danger: true });
  };
})();
