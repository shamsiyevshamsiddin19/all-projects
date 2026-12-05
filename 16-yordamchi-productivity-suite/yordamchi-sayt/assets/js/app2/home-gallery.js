(function () {
  'use strict';

  var ROTATION_MS = 5 * 60 * 1000;
  var stopGallery;

  function mountAgeClock(clock) {
    // Birth time is unspecified. Use midnight in Tashkent (UTC+05:00).
    var tashkentOffset = 5 * 60 * 60 * 1000;
    var birth = Date.UTC(2007, 8, 19);
    var calendar = clock.querySelector('.home-age-calendar');
    var decimal = clock.querySelector('.home-age-decimal');
    var showDecimal = false;

    function applyFormat() {
      clock.classList.toggle('is-decimal', showDecimal);
      calendar.setAttribute('aria-hidden', String(showDecimal));
      decimal.setAttribute('aria-hidden', String(!showDecimal));
    }

    function update() {
      var now = Date.now() + tashkentOffset;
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

      var calendarText = parts.slice(0, 3).join('.') + ' ' + parts.slice(3).join('.');
      var decimalText = (years + (now - currentAnniversary) / (nextAnniversary - currentAnniversary)).toFixed(10);
      if (calendar.textContent !== calendarText) calendar.textContent = calendarText;
      if (decimal.textContent !== decimalText) decimal.textContent = decimalText;
    }

    function onToggle(event) {
      event.stopPropagation();
      showDecimal = !showDecimal;
      applyFormat();
    }

    if (Date.now() + tashkentOffset < birth) return function () {};
    clock.hidden = false;
    clock.setAttribute('role', 'button');
    clock.setAttribute('tabindex', '0');
    clock.addEventListener('click', onToggle);
    applyFormat();
    update();
    var timer = setInterval(update, 100);
    return function () {
      clearInterval(timer);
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
        var list = App.grammarSections(source, folder);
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
      var courses = LearnCourses.featured().filter(function (course) {
        return course.name === 'Python' || course.name === 'Django';
      }).map(function (course) { return section(course.name, 'grammar', course.route); });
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

  App.view('home', {
    render: function (page) {
      page.appendChild(document.getElementById('home-gallery-template').content.cloneNode(true));
      var gallery = page.querySelector('.home-gallery');
      gallery.querySelector('.home-gallery-notices').innerHTML = window.Notify.bellHtml();
      var mobile = window.matchMedia('(hover: none) and (pointer: coarse)');
      var stopAgeClock;
      function syncAgeClock() {
        if (mobile.matches && !stopAgeClock && window.Auth && Auth.isAdmin()) {
          stopAgeClock = mountAgeClock(gallery.querySelector('.home-age'));
        } else if (!mobile.matches && stopAgeClock) {
          stopAgeClock();
          stopAgeClock = null;
        }
      }
      mobile.addEventListener('change', syncAgeClock);
      syncAgeClock();
      var unmountTopNav = mountTopNav(gallery.querySelector('.home-top-nav'));
      var slides = Array.from(gallery.querySelectorAll('.home-gallery-slide'));
      var place = gallery.querySelector('.home-gallery-place');
      var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      var playing = !motion.matches;
      var active = 0;
      var timer;

      function show(index) {
        active = (index + slides.length) % slides.length;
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
      show(0);
      schedule();

      stopGallery = function () {
        unmountTopNav();
        if (stopAgeClock) stopAgeClock();
        mobile.removeEventListener('change', syncAgeClock);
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
