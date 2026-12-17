(function () {
  'use strict';

  var ROTATION_MS = 5 * 60 * 1000;
  var QUICK_KEY = 'yordamchi_home_quick_v2';
  var QUICK_DEFAULT = ['timer', 'predlog', 'ru_vocab', 'en_vocab', 'kun', 'lms'];
  var QUICK_CATALOG = [
    { id: 'timer', label: 'Taymer', icon: 'clock', view: 'tools_timer' },
    { id: 'predlog', label: 'Predlog va pristavkalar', icon: 'fileText', view: 'fanlar', params: { folder: 'Rus-tili/Grammatika/Predlog_va_pristavkalar' } },
    { id: 'ru_vocab', label: 'Rus tili 1–1000', icon: 'book', view: 'vocab', params: { lang: 'russian', folder: '1-8000/1-1000' } },
    { id: 'en_vocab', label: 'Ingliz tili 1–8000', icon: 'globe', view: 'vocab_browse', params: { lang: 'english', folder: '1-8000' } },
    { id: 'kun', label: 'Kun hisobi', icon: 'calendar', view: 'kun' },
    { id: 'lms', label: 'TUIT-LMS', icon: 'target', view: 'tools_lms' },
    { id: 'instagram', label: 'Instagram', icon: 'camera', view: 'instagram' },
    { id: 'boost', label: 'BoostDay', icon: 'zap', view: 'boost' },
    { id: 'listening_ru', label: 'Eshitish (RU)', icon: 'headphones', view: 'listening_practice', params: { lang: 'russian' } },
    { id: 'listening_en', label: 'Eshitish (EN)', icon: 'mic', view: 'listening_practice', params: { lang: 'english' } },
    { id: 'finance', label: 'Moliya', icon: 'wallet', view: 'finance' },
    { id: 'sport', label: 'Sport', icon: 'activity', view: 'sport' },
    { id: 'habits', label: 'Odatlar', icon: 'check', view: 'habits' },
    { id: 'library', label: 'Kutubxona', icon: 'folder', view: 'library' },
    { id: 'tools', label: 'Vositalar', icon: 'sliders', view: 'tools' }
  ];
  var stopGallery;

  function loadQuickIds() {
    try {
      var raw = localStorage.getItem(QUICK_KEY);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          var valid = arr.filter(function (id) {
            return QUICK_CATALOG.some(function (item) { return item.id === id; });
          });
          return valid;
        }
      }
    } catch (_) {}
    return QUICK_DEFAULT.slice();
  }

  function saveQuickIds(ids) {
    try { localStorage.setItem(QUICK_KEY, JSON.stringify(ids)); } catch (_) {}
  }

  function mountQuickDock(dock) {
    if (!dock) return function () {};

    function openPicker() {
      var selected = loadQuickIds();
      var html =
        '<p class="muted" style="margin:0 0 6px;font-size:12.5px">Bosh sahifada ko‘rinadigan tezkor aylana tugmalarni tanlang (ko‘pi bilan 8 ta):</p>' +
        '<div class="home-qpick-grid" id="home-qpick-grid">' +
        QUICK_CATALOG.map(function (item) {
          var on = selected.indexOf(item.id) >= 0;
          return '<button type="button" class="home-qpick-item' + (on ? ' is-on' : '') + '" data-qid="' + item.id + '">' +
            '<span class="home-qpick-ic"><span data-icon="' + item.icon + '" data-icon-size="16"></span></span>' +
            '<span class="home-qpick-name">' + App.esc(item.label) + '</span>' +
            '</button>';
        }).join('') +
        '</div>';
      var sheet = App.sheet(html, { title: 'Tezkor tugmalar' });
      App.icons(sheet);
      var grid = sheet.querySelector('#home-qpick-grid');
      if (grid) {
        grid.addEventListener('click', function (ev) {
          var btn = ev.target.closest('.home-qpick-item');
          if (!btn) return;
          var id = btn.getAttribute('data-qid');
          var idx = selected.indexOf(id);
          if (idx >= 0) {
            selected.splice(idx, 1);
            btn.classList.remove('is-on');
          } else {
            if (selected.length >= 8) {
              App.toast('Ko‘pi bilan 8 ta tezkor tugma tanlash mumkin');
              return;
            }
            selected.push(id);
            btn.classList.add('is-on');
          }
          saveQuickIds(selected);
          renderDock();
        });
      }
    }

    function renderDock() {
      var ids = loadQuickIds();
      var items = ids.map(function (id) {
        return QUICK_CATALOG.find(function (x) { return x.id === id; });
      }).filter(Boolean);

      dock.innerHTML = items.map(function (item) {
        return '<button type="button" class="home-qbtn" data-qid="' + item.id + '" data-tip="' + App.esc(item.label) + '" aria-label="' + App.esc(item.label) + '">' +
          '<span data-icon="' + item.icon + '" data-icon-size="18"></span>' +
          '</button>';
      }).join('') +
      '<button type="button" class="home-qbtn is-edit" data-qedit="1" data-tip="Tugmalarni sozlash" aria-label="Tugmalarni sozlash">' +
        '<span data-icon="plus" data-icon-size="16"></span>' +
      '</button>';
      App.icons(dock);
    }

    function onClick(ev) {
      var editBtn = ev.target.closest('[data-qedit]');
      if (editBtn) {
        ev.stopPropagation();
        openPicker();
        return;
      }
      var btn = ev.target.closest('[data-qid]');
      if (!btn) return;
      ev.stopPropagation();
      var id = btn.getAttribute('data-qid');
      var item = QUICK_CATALOG.find(function (x) { return x.id === id; });
      if (item) App.go(item.view, item.params || {});
    }

    renderDock();
    dock.addEventListener('click', onClick);
    return function () {
      dock.removeEventListener('click', onClick);
    };
  }

  function mountAgeClock(clock) {
    // Birth time is unspecified. Use midnight in Tashkent (UTC+05:00).
    var tashkentOffset = 5 * 60 * 60 * 1000;
    var birth = Date.UTC(2007, 8, 19);
    var calendar = clock.querySelector('.home-age-calendar');
    var decimal = clock.querySelector('.home-age-decimal');
    var todayEl = clock.querySelector('.home-age-today');
    var MODES = ['today', 'decimal', 'calendar'];
    var MONTHS_UZ = [
      'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
      'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
    ];
    var modeIndex = 0;
    var reels = [];
    var calPrefixEl = null;
    var calSecReels = [];
    var calDsReel = null;
    var rafId = 0;
    var lastFrame = 0;
    var fastReelPos = [0, 0, 0, 0, 0];
    // 8-xona: 3.17/s, 9-xona: 31.7/s -> 10..14-xonalar qat'iy oshib boradi (14-xona eng tez)
    var fastReelSpeeds = [42, 54, 68, 84, 105];
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var REEL_HEIGHT = 1.15;

    function makeDigitReel() {
      var win = document.createElement('span');
      win.className = 'home-age-digit';
      var reel = document.createElement('span');
      reel.className = 'home-age-reel';
      for (var d = 0; d <= 10; d++) {
        var item = document.createElement('i');
        item.textContent = String(d % 10);
        reel.appendChild(item);
      }
      win.appendChild(reel);
      return { win: win, reel: reel, prev: -1, wrapTimer: 0 };
    }

    function setReelStep(obj, digit, durationMs) {
      if (obj.prev === digit) return;
      if (obj.wrapTimer) { clearTimeout(obj.wrapTimer); obj.wrapTimer = 0; }
      if (obj.prev < 0 || reducedMotion) {
        obj.prev = digit;
        obj.reel.style.transition = 'none';
        obj.reel.style.transform = 'translate3d(0,' + (-digit * REEL_HEIGHT).toFixed(4) + 'em,0)';
        return;
      }
      var isWrap = obj.prev === 9 && digit === 0;
      obj.prev = digit;
      obj.reel.style.transition = 'transform ' + durationMs + 'ms cubic-bezier(.22,1,.36,1)';
      if (isWrap) {
        obj.reel.style.transform = 'translate3d(0,' + (-10 * REEL_HEIGHT).toFixed(4) + 'em,0)';
        obj.wrapTimer = setTimeout(function () {
          obj.wrapTimer = 0;
          if (obj.prev === 0) {
            obj.reel.style.transition = 'none';
            obj.reel.style.transform = 'translate3d(0,0,0)';
          }
        }, durationMs + 25);
      } else {
        obj.reel.style.transform = 'translate3d(0,' + (-digit * REEL_HEIGHT).toFixed(4) + 'em,0)';
      }
    }

    function buildCalendarDom() {
      calendar.textContent = '';
      calPrefixEl = document.createElement('span');
      calSecReels = [makeDigitReel(), makeDigitReel()];
      var dsSep = document.createElement('span');
      dsSep.className = 'home-age-sep';
      dsSep.textContent = '.';
      calDsReel = makeDigitReel();
      calendar.appendChild(calPrefixEl);
      calendar.appendChild(calSecReels[0].win);
      calendar.appendChild(calSecReels[1].win);
      calendar.appendChild(dsSep);
      calendar.appendChild(calDsReel.win);
    }

    function ensureMotionBlurFilters() {
      if (document.getElementById('age-mblur-defs')) return;
      var svgNS = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(svgNS, 'svg');
      svg.id = 'age-mblur-defs';
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
      var defs = document.createElementNS(svgNS, 'defs');
      var stdYs = [0.7, 1.4, 2.3, 3.4, 4.8, 6.8];
      for (var i = 0; i < stdYs.length; i++) {
        var filter = document.createElementNS(svgNS, 'filter');
        filter.id = 'age-mblur-' + (i + 1);
        filter.setAttribute('x', '-10%');
        filter.setAttribute('y', '-60%');
        filter.setAttribute('width', '120%');
        filter.setAttribute('height', '220%');
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        var blur = document.createElementNS(svgNS, 'feGaussianBlur');
        blur.setAttribute('in', 'SourceGraphic');
        blur.setAttribute('stdDeviation', '0 ' + stdYs[i]);
        filter.appendChild(blur);
        defs.appendChild(filter);
      }
      svg.appendChild(defs);
      document.body.appendChild(svg);
    }

    function buildOdometer(sampleStr) {
      ensureMotionBlurFilters();
      decimal.textContent = '';
      reels = [];
      var dotIdx = sampleStr.indexOf('.');
      for (var i = 0; i < sampleStr.length; i++) {
        var ch = sampleStr[i];
        if (ch === '.') {
          var sep = document.createElement('span');
          sep.className = 'home-age-sep';
          sep.textContent = '.';
          decimal.appendChild(sep);
        } else {
          var obj = makeDigitReel();
          if (dotIdx >= 0 && i > dotIdx) {
            var fracPlace = i - dotIdx; // 1..14
            if (fracPlace >= 9) {
              obj.win.setAttribute('data-blur', String(Math.min(6, fracPlace - 8)));
            }
          }
          decimal.appendChild(obj.win);
          reels.push(obj);
        }
      }
    }

    function computeAge(now) {
      var date = new Date(now);
      var months = (date.getUTCFullYear() - 2007) * 12 + date.getUTCMonth() - 8;
      if (date.getUTCDate() < 19) months -= 1;
      var years = Math.floor(months / 12);
      var currentAnniversary = Date.UTC(2007 + years, 8, 19);
      var nextAnniversary = Date.UTC(2008 + years, 8, 19);
      var seconds = Math.floor((now - Date.UTC(2007, 8 + months, 19)) / 1000);
      var parts = [
        years, months % 12, Math.floor(seconds / 86400),
        Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60
      ].map(function (value) { return String(value).padStart(2, '0'); });
      return {
        calendarPrefix: parts.slice(0, 3).join('.') + ' ' + parts.slice(3, 5).join('.') + '.',
        calendarSec: parts[5],
        dsPhase: ((now % 1000) + 1000) % 1000 / 100,
        todayLabel: date.getUTCDate() + '-' + MONTHS_UZ[date.getUTCMonth()] + ', ' + date.getUTCFullYear(),
        exactYears: years + (now - currentAnniversary) / (nextAnniversary - currentAnniversary)
      };
    }

    /* Yosh (19) va nuqtadan keyingi dastlabki 6 ta raqam yarim kirib-chiqib
       turmaydi — aniq joyida turib, vaqti kelganda bir marta silliq tepaga
       almashadi. Oxirgi tez xonalar esa sakrashsiz (60 FPS) uzluksiz aylanadi. */
    function renderOdometer(exactYears, dtSec) {
      var str = exactYears.toFixed(14);
      var digitCount = str.length - 1;
      if (reels.length !== digitCount) buildOdometer(str);

      var intLen = str.indexOf('.');
      var safeDt = Math.min(dtSec, 0.05);
      for (var idx = 0; idx < reels.length; idx++) {
        var obj = reels[idx];
        if (idx < intLen + 7) {
          // Yosh (19) va dastlabki 7 ta kasr xonasi: faqat o'zgarganda silliq almashadi
          var strIdx = idx < intLen ? idx : idx + 1;
          setReelStep(obj, Number(str[strIdx]) || 0, 260);
          continue;
        }
        var fracIdx = idx - intLen; // 7..13 (8-..14-kasr xonalari)
        var pos;
        if (fracIdx >= 9) {
          // 10..14-kasr xonalari: sakrashsiz (3->6->8 emas) ketma-ket oshib boruvchi tezlikda aylanadi
          var fi = fracIdx - 9;
          fastReelPos[fi] = (fastReelPos[fi] + safeDt * fastReelSpeeds[fi]) % 10;
          pos = reducedMotion ? (Number(str[idx + 1]) || 0) : fastReelPos[fi];
        } else {
          var power = -(fracIdx + 1);
          var scaled = exactYears / Math.pow(10, power);
          var whole = Math.floor(scaled);
          var frac = scaled - whole;
          var digit = whole % 10;
          if (reducedMotion) {
            pos = digit;
          } else if (fracIdx === 8) {
            // 9-xona (~31.5ms/raqam): to'liq uzluksiz aylanish
            pos = digit + frac;
          } else {
            // 8-xona (~315ms/raqam): oxirgi 45% da silliq ko'tariladi
            var t8 = frac > 0.55 ? (frac - 0.55) / 0.45 : 0;
            pos = digit + (t8 * t8 * (3 - 2 * t8));
          }
        }
        obj.reel.style.transition = 'none';
        obj.reel.style.transform = 'translate3d(0,' + (-pos * REEL_HEIGHT).toFixed(4) + 'em,0)';
      }
    }

    function renderCalendar(info) {
      if (!calPrefixEl) buildCalendarDom();
      if (calPrefixEl.textContent !== info.calendarPrefix) {
        calPrefixEl.textContent = info.calendarPrefix;
      }
      setReelStep(calSecReels[0], Number(info.calendarSec[0]) || 0, 260);
      setReelStep(calSecReels[1], Number(info.calendarSec[1]) || 0, 260);
      var dsPos = reducedMotion ? Math.floor(info.dsPhase) : info.dsPhase;
      calDsReel.reel.style.transition = 'none';
      calDsReel.reel.style.transform = 'translate3d(0,' + (-dsPos * REEL_HEIGHT).toFixed(4) + 'em,0)';
    }

    function applyFormat() {
      var mode = MODES[modeIndex];
      clock.setAttribute('data-mode', mode);
      clock.classList.toggle('is-decimal', mode === 'decimal');
      calendar.setAttribute('aria-hidden', String(mode !== 'calendar'));
      decimal.setAttribute('aria-hidden', String(mode !== 'decimal'));
      if (todayEl) todayEl.setAttribute('aria-hidden', String(mode !== 'today'));
      if (mode === 'today') stopRaf();
      else startRaf();
    }

    function tickRaf(ts) {
      var dt = lastFrame ? (ts - lastFrame) / 1000 : 0.016;
      lastFrame = ts;
      if (!document.hidden) {
        var mode = MODES[modeIndex];
        var info = computeAge(Date.now() + tashkentOffset);
        if (mode === 'decimal') renderOdometer(info.exactYears, dt);
        else if (mode === 'calendar') renderCalendar(info);
      }
      rafId = requestAnimationFrame(tickRaf);
    }

    function startRaf() {
      if (rafId) return;
      lastFrame = 0;
      rafId = requestAnimationFrame(tickRaf);
    }

    function stopRaf() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    function updateCalendar() {
      var info = computeAge(Date.now() + tashkentOffset);
      renderCalendar(info);
      if (todayEl && todayEl.textContent !== info.todayLabel) {
        todayEl.textContent = info.todayLabel;
      }
      if (!reels.length) renderOdometer(info.exactYears, 0);
    }

    function onToggle(event) {
      event.stopPropagation();
      modeIndex = (modeIndex + 1) % MODES.length;
      applyFormat();
    }

    if (Date.now() + tashkentOffset < birth) return function () {};
    clock.hidden = false;
    clock.setAttribute('role', 'button');
    clock.setAttribute('tabindex', '0');
    clock.addEventListener('click', onToggle);
    updateCalendar();
    applyFormat();
    var timer = setInterval(updateCalendar, 250);
    return function () {
      clearInterval(timer);
      stopRaf();
      clock.removeEventListener('click', onToggle);
    };
  }

  function mountTopNav(nav) {
    var allowed = new Set(window.NavConfig.visible().map(function (item) { return item.v; }));

    var topics = new Map();

    function loadTopics(key) {
      if (!topics.has(key)) {
        topics.set(key, App.call('get_topics', null, { query: 'lang=' + encodeURIComponent(key) })
          .then(function (result) { return result.topics || []; })
          .catch(function (error) { topics.delete(key); throw error; }));
      }
      return topics.get(key);
    }

    function row(label, view, params, children) {
      return { label: label, view: view, params: params, children: children };
    }

    function section(label, view, params, data) {
      var lang = params.lang;
      var folder = params.folder || '';
      var sec = params.sec;
      var path = params.path || '';

      if (view === 'grammar') return row(label, view, params, async function () {
        var source = data || await loadTopics(lang);
        var list = App.grammarSections(source, folder, lang);
        return list.folders.map(function (item) {
          return section(item.name, view, { lang: lang, folder: item.path }, source);
        }).concat(list.root.map(function (item) {
          return row(item.name, 'grammar_topic', { lang: lang, id: item.id });
        }));
      });

      if (view === 'library') return row(label, view, params, async function () {
        var source = data || await loadTopics(sec);
        var list = Library.viewOf(source, path);
        var doc = Library.info(sec).doc || 'library_doc';
        return list.folders.map(function (item) {
          var child = { sec: sec, path: Library.joinPath(path, item.n) };
          return source.some(function (topic) {
            var topicPath = (topic.folder || '').trim();
            return topicPath.indexOf(child.path + '/') === 0 ||
              (topicPath === child.path && topic.name !== Library.FOLDER_MARK);
          }) ? section(item.n, view, child, source) : row(item.n, view, child);
        }).concat(list.files.map(function (item) {
          return row(item.name, doc, { sec: sec, id: item.id });
        }));
      });

      if (view === 'vocab') return row(label, view, params, async function () {
        var dict = data || await App.vocabData.catalog(lang);
        if (dict.unavailable) throw new Error('Lug‘at yuklanmadi');
        var list = App.vocabData.sections(dict, lang, folder);
        return list.order.map(function (key) {
          var name = !folder && key === '1-8000' ? '8 000 so‘zlik lug‘at' : list.map[key].name;
          return dictionaryRow(key, name, view, { lang: lang, folder: key }, dict);
        }).concat(list.root.map(function (item) {
          return dictionaryRow(item.full, item.name, 'vocab_practice', { lang: lang, cat: item.full }, dict);
        }));
      });

      if (view === 'practice') return row(label, view, params, function () {
        return [row('Eshitib yozish (TTS)', 'listening_practice', { lang: lang })];
      });
      return row(label, view, params);
    }

    function dictionaryRow(key, name, view, params, dict) {
      if (view === 'vocab') return section(name, view, params, dict);
      return row(name, view, params, function () {
        return App.vocabData.practiceMethods.map(function (method) {
          return row(method[2], method[0], params);
        });
      });
    }

    function closeBranch(details) {
      details.open = false;
      details.querySelectorAll('details[open]').forEach(function (child) { child.open = false; });
    }

    function closePeers(item) {
      Array.from(item.parentElement.children).forEach(function (other) {
        var branch = other.querySelector(':scope > details[open]');
        if (other !== item && branch) closeBranch(branch);
      });
    }

    function position(panel, anchor, depth) {
      var margin = 8;
      var viewport = document.documentElement;
      var rect = anchor.getBoundingClientRect();
      var width = panel.offsetWidth;
      var left = depth ? rect.right : rect.left + rect.width / 2;
      if (left + width > viewport.clientWidth - margin) left = depth ? rect.left - width : rect.right - width;
      var top = depth ? rect.top : rect.bottom;
      panel.style.left = Math.max(margin, left) + 'px';
      panel.style.top = Math.max(margin, Math.min(top, viewport.clientHeight - panel.offsetHeight - margin)) + 'px';
    }

    function renderItem(item, depth) {
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.label;
      button.title = item.label;
      button.onclick = item.activate || function () { App.go(item.view, item.params); };
      var trigger = document.createElement('div');
      trigger.className = 'home-top-split';
      trigger.append(button);

      if (!item.children) {
        trigger.addEventListener('pointerenter', function () { closePeers(trigger); });
        return trigger;
      }

      var details = document.createElement('details');
      var summary = document.createElement('summary');
      var panel = document.createElement('div');
      var status = document.createElement('div');
      status.className = 'home-top-status';
      status.setAttribute('role', 'status');
      summary.setAttribute('aria-label', item.label + ' ichki bo‘limlari');
      panel.className = 'home-top-panel';
      panel.append(status);
      details.append(summary, panel);
      trigger.append(details);
      var loaded = false;
      var pending = false;
      var closeTimer;

      details.addEventListener('toggle', async function () {
        if (!details.open) {
          closeBranch(details);
          return;
        }
        closePeers(trigger);
        if (!loaded && !pending) status.textContent = 'Yuklanmoqda…';
        position(panel, trigger, depth);
        if (loaded || pending) return;
        pending = true;
        try {
          var children = await item.children();
          if (children.length) panel.replaceChildren.apply(panel, children.map(function (child) {
            return renderItem(child, depth + 1);
          }));
          else status.textContent = 'Ichki bo‘lim yo‘q';
          loaded = true;
        } catch (error) {
          status.textContent = 'Yuklanmadi. Qayta ochib ko‘ring.';
        } finally {
          pending = false;
          if (details.open && trigger.isConnected) position(panel, trigger, depth);
        }
      });

      trigger.addEventListener('pointerenter', function (event) {
        if (event.pointerType !== 'mouse') return;
        clearTimeout(closeTimer);
        closePeers(trigger);
        details.open = true;
      });
      trigger.addEventListener('pointerleave', function (event) {
        if (event.pointerType !== 'mouse' || trigger.contains(document.activeElement)) return;
        closeTimer = setTimeout(function () { closeBranch(details); }, 160);
      });
      return trigger;
    }

    if (allowed.has('languages')) {
      [['russian', 'Rus tili'], ['english', 'Ingliz tili']].forEach(function (language) {
        var items = LearnCourses.skills(language[0]).filter(function (skill) {
          return skill.ready;
        }).map(function (skill) { return section(skill.n, skill.v, skill.p); });
        nav.append(renderItem(row(language[1], language[0], undefined, function () { return items; }), 0));
      });
    }

    if (window.Auth && Auth.isAllowed('coding')) {
      var courses = LearnCourses.programming().map(function (course) {
        return section(course.name, 'grammar', course.route);
      });
      nav.append(renderItem(row('Dasturlash', 'grammar', { lang: 'coding' }, function () { return courses; }), 0));
    }
    nav.hidden = !nav.children.length;

    function closeMenus() {
      nav.querySelectorAll('details[open]').forEach(function (item) { item.open = false; });
    }

    function onOutsideClick(event) {
      if (nav.contains(event.target) || !nav.querySelector('details[open]')) return;
      if (event.target.closest('.home-gallery-zone')) event.stopPropagation();
      closeMenus();
    }

    nav.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      var open = nav.querySelectorAll('details[open]');
      if (!open.length) return;
      event.preventDefault();
      var last = open[open.length - 1];
      closeBranch(last);
      last.firstElementChild.focus();
    });
    function onScroll(event) {
      if (!nav.contains(event.target)) { closeMenus(); return; }
      event.target.querySelectorAll('details[open]').forEach(closeBranch);
    }

    document.addEventListener('click', onOutsideClick, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', closeMenus);
    return function () {
      document.removeEventListener('click', onOutsideClick, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', closeMenus);
    };
  }

  /* ===== Bildirishnoma paneli (faqat kompyuter) =====
     Qo'ng'iroq soatning chap tomonida. Bosilganda o'ng tomondan qora panel
     suriladi. Panel soat + qo'ng'iroq turgan joyni YOY bilan aylanib o'tadi:
     o'sha joy `clip-path: path(evenodd, ...)` yordamida teshik qilib kesiladi,
     ya'ni panel ularning ostidan ham o'tadi, lekin ularni bekitmaydi.
     Panel eni esa yuqoridagi "Dasturlash" menyusining chap chetidan nariga
     o'tmaydi. */
  function mountNoticePanel(gallery) {
    var panel = gallery.querySelector('.home-notice-panel');
    var body = panel && panel.querySelector('.home-notice-body');
    var controls = gallery.querySelector('.home-gallery-controls');
    var nav = gallery.querySelector('.home-top-nav');
    if (!panel || !body || !controls) return function () {};

    var desktop = window.matchMedia('(min-width: 920px) and (hover: hover) and (pointer: fine)');
    var open = false;
    var raf = 0;

    var MIN_W = 260, MAX_W = 460;   /* panel eni */
    var CORNER = 22;                /* panelning chap yuqori burchagi */
    var GAP = 10;                   /* soat atrofidagi bo'shliq */

    /* Soat turgan qator panelning O'NG chetigacha butunlay ochiq qoladi:
       kesim faqat chap uchidan yoy bilan yopiladi. */
    function slot(x, y, w, h) {
      var r = Math.min(h, w) / 2;
      return 'M' + (x + w) + ' ' + y +
        'H' + (x + r) +
        'A' + r + ' ' + r + ' 0 0 0 ' + (x + r) + ' ' + (y + h) +
        'H' + (x + w) + 'Z';
    }

    /* Panel o'lchami va ichidagi teshikni qayta hisoblaydi. */
    function layout() {
      if (!open) return;
      var g = gallery.getBoundingClientRect();
      var navRect = (nav && !nav.hidden) ? nav.getBoundingClientRect() : null;

      /* Chap cheti: menyuning oxirgi bandi ("Dasturlash") chap chetida to'xtaydi. */
      var last = nav && nav.lastElementChild;
      var left = last ? last.getBoundingClientRect().left - g.left : g.width - 360;
      left = Math.min(Math.max(left, g.width - MAX_W), g.width - MIN_W);
      left = Math.max(left, 0);

      var top = navRect ? (navRect.bottom - g.top + 14) : 24;
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
      panel.style.right = '0px';
      panel.style.bottom = '0px';

      var W = Math.max(0, g.width - left);
      var H = Math.max(0, g.height - top);

      /* Soat + qo'ng'iroq turgan joy — panel ichidagi koordinatada. */
      var c = controls.getBoundingClientRect();
      var hx = c.left - g.left - left - GAP;
      var hy = c.top - g.top - top - GAP;
      var hh = c.height + GAP * 2;
      /* Eni panelning o'ng chetidan ham sal o'tadi — o'ngda ingichka
         qora chiziq qolib ketmasin. */
      var hw = W - hx + 2;

      var outer = 'M' + CORNER + ' 0H' + W + 'V' + H + 'H0V' + CORNER +
        'A' + CORNER + ' ' + CORNER + ' 0 0 1 ' + CORNER + ' 0Z';
      var shape = outer;
      /* Teshik faqat panel ichiga tushsa chiziladi. */
      if (hw > 0 && hh > 0 && hx + hw > 0 && hy + hh > 0 && hx < W && hy < H) {
        shape += ' ' + slot(hx, hy, hw, hh);
        /* Matn teshikka kirib ketmasin. */
        body.style.paddingBottom = Math.max(0, H - hy) + 14 + 'px';
      } else {
        body.style.paddingBottom = '18px';
      }
      panel.style.clipPath = 'path(evenodd, "' + shape + '")';
      panel.style.webkitClipPath = panel.style.clipPath;
    }

    function schedule() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(layout);
    }

    function fill() {
      if (!window.Notify || !window.Notify.sheetHtml) return;
      body.innerHTML = window.Notify.sheetHtml();
      App.icons(body);
    }

    function show() {
      if (open || !desktop.matches) return;
      open = true;
      fill();
      panel.hidden = false;
      layout();
      requestAnimationFrame(function () { panel.classList.add('is-open'); });
    }

    function hide() {
      if (!open) return;
      open = false;
      panel.classList.remove('is-open');
      setTimeout(function () { if (!open) panel.hidden = true; }, 340);
    }

    /* Qo'ng'iroq bosilganda kompyuterda varaq emas, shu panel ochiladi. */
    function onBell(event) {
      if (!desktop.matches) return;
      var bell = event.target.closest && event.target.closest('.home-gallery-notices .nt-bell');
      if (!bell) return;
      event.preventDefault();
      event.stopPropagation();
      if (open) hide(); else show();
    }

    function onDocClick(event) {
      if (!open) return;
      if (panel.contains(event.target)) return;
      if (event.target.closest && event.target.closest('.home-gallery-notices')) return;
      hide();
    }

    function onKey(event) {
      if (event.key === 'Escape') hide();
    }

    panel.querySelector('.home-notice-close').addEventListener('click', hide);
    gallery.addEventListener('click', onBell, true);
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', schedule);
    desktop.addEventListener('change', function () { if (!desktop.matches) hide(); });

    return function () {
      cancelAnimationFrame(raf);
      gallery.removeEventListener('click', onBell, true);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', schedule);
      open = false;
    };
  }

  App.view('home', {
    render: function (page) {
      page.appendChild(document.getElementById('home-gallery-template').content.cloneNode(true));
      var gallery = page.querySelector('.home-gallery');
      gallery.querySelector('.home-gallery-notices').innerHTML = window.Notify.bellHtml();
      var stopAgeClock = (window.Auth && Auth.isAdmin())
        ? mountAgeClock(gallery.querySelector('.home-age'))
        : null;
      var unmountTopNav = mountTopNav(gallery.querySelector('.home-top-nav'));
      var unmountQuickDock = mountQuickDock(gallery.querySelector('.home-quick-dock'));
      var unmountNotices = mountNoticePanel(gallery);
      var allSlides = Array.from(gallery.querySelectorAll('.home-gallery-slide'));
      var phoneLayout = window.matchMedia('(max-width: 919px), (hover: none) and (pointer: coarse)');
      var slides = [];
      var place = gallery.querySelector('.home-gallery-place');
      var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      var playing = !motion.matches;
      var active = 0;
      var timer;

      function syncSlides() {
        slides = allSlides.filter(function (slide) {
          var hide = phoneLayout.matches && slide.hasAttribute('data-desktop-only');
          slide.hidden = hide;
          if (hide) {
            slide.classList.remove('is-current');
            slide.setAttribute('aria-hidden', 'true');
          }
          return !hide;
        });
        show(active);
      }

      function show(index) {
        if (!slides.length) return;
        active = ((index % slides.length) + slides.length) % slides.length;
        slides.forEach(function (slide, i) {
          slide.classList.toggle('is-current', i === active);
          slide.setAttribute('aria-hidden', String(i !== active));
        });
        place.textContent = slides[active].querySelector('img').alt;
      }

      function schedule() {
        clearTimeout(timer);
        if (!playing || document.hidden) return;
        timer = setTimeout(function () {
          show(active + 1);
          schedule();
        }, ROTATION_MS);
      }

      function step(direction) {
        show(active + direction);
        schedule();
      }

      gallery.querySelector('.home-gallery-prev').onclick = function () { step(-1); };
      gallery.querySelector('.home-gallery-next').onclick = function () { step(1); };
      gallery.addEventListener('keydown', function (event) {
        if (!event.target.closest('.home-gallery-zone')) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      });

      function onMotionChange(event) {
        playing = !event.matches;
        schedule();
      }

      document.addEventListener('visibilitychange', schedule);
      motion.addEventListener('change', onMotionChange);
      phoneLayout.addEventListener('change', syncSlides);
      syncSlides();
      schedule();

      stopGallery = function () {
        unmountTopNav();
        unmountQuickDock();
        unmountNotices();
        if (stopAgeClock) stopAgeClock();
        phoneLayout.removeEventListener('change', syncSlides);
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', schedule);
        motion.removeEventListener('change', onMotionChange);
      };
    },

    leave: function () {
      if (stopGallery) stopGallery();
      stopGallery = null;
    }
  });
})();
