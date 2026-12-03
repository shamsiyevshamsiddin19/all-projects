(function () {
  'use strict';

  var ROTATION_MS = 5 * 60 * 1000;
  var stopGallery;

  function mountTopNav(nav) {
    var allowed = new Map(window.NavConfig.visible().map(function (item) {
      return [item.v, item.n];
    }));
    if (window.Auth && Auth.isAllowed('coding') && !window.NavConfig.hidden().includes('coding')) {
      allowed.set('coding', 'Coding');
    }

    function link(view, label, params) {
      if (!allowed.has(view)) return null;
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = label || allowed.get(view);
      button.onclick = function () {
        if (view === 'home') {
          closeMenus();
          return;
        }
        App.go((params && params.view) || view, params && params.route);
      };
      return button;
    }

    function group(label, children) {
      children = children.filter(Boolean);
      if (!children.length) return null;
      var details = document.createElement('details');
      var summary = document.createElement('summary');
      var panel = document.createElement('div');
      summary.textContent = label;
      panel.className = 'home-top-panel';
      panel.append.apply(panel, children);
      details.append(summary, panel);
      details.addEventListener('toggle', function () {
        if (details.open) {
          Array.from(details.parentElement.children).forEach(function (sibling) {
            if (sibling !== details && sibling.tagName === 'DETAILS') sibling.open = false;
          });
        } else {
          details.querySelectorAll('details[open]').forEach(function (child) { child.open = false; });
        }
      });
      return details;
    }

    var courses = [];
    try {
      var saved = JSON.parse(localStorage.getItem('custom_langs') || '[]');
      if (Array.isArray(saved)) {
        courses = saved.filter(function (course) {
          return course && typeof course.id === 'string' && typeof course.name === 'string';
        });
      }
    } catch (e) {}

    function courseLink(label, names, fallback) {
      var course = courses.find(function (item) {
        return names.test(item.name.trim().toLowerCase());
      });
      return link('coding', label, {
        view: 'grammar',
        route: course ? { lang: course.id } : fallback
      });
    }

    var featuredNames = /^(aiogram(?:\b|3)|django\b|docker\b|git(?:\b|hub\b))/i;
    var otherCourses = courses.filter(function (course) {
      return !featuredNames.test(course.name.trim());
    }).map(function (course) {
      return link('coding', course.name, { view: 'grammar', route: { lang: course.id } });
    });

    var items = [
      link('languages', 'Rus tili', { view: 'russian' }),
      link('languages', 'Ingliz tili', { view: 'english' }),
      group('Dasturlash', [
        link('coding', 'Dasturlash darsliklari', { view: 'grammar', route: { lang: 'coding' } }),
        link('coding', 'Texnologiyalar', { view: 'grammar', route: { lang: 'coding' } }),
        group('Boshqa darsliklar', otherCourses),
        group('Reja', [link('kun'), link('goals'), link('boost'), link('stats'), link('tarix')]),
        group('Boshqa bo‘limlar', [
          link('home'), link('languages', 'Barcha tillar'), link('sport'), link('profile'), link('fanlar'),
          link('tools'), link('tools', 'GPA kalkulyatori', { view: 'gpa' }),
          link('arxiv'), link('qoidalar'), link('settings')
        ])
      ]),
      courseLink('Aiogram', /^aiogram(?:\b|3)/, { lang: 'coding', folder: '04. Telegram Bot Dasturlash' }),
      courseLink('Django', /^django\b/, { lang: 'lang_1785561197511' }),
      courseLink('Docker', /^docker\b/, { lang: 'lang_1785562058041' }),
      courseLink('Git && Github', /^git(?:\b|hub\b)/, { lang: 'coding', folder: '03. Versiyalar Nazorati (Git)' })
    ];
    nav.append.apply(nav, items.filter(Boolean));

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
      last.open = false;
      last.firstElementChild.focus();
    });
    document.addEventListener('click', onOutsideClick, true);
    return function () { document.removeEventListener('click', onOutsideClick, true); };
  }

  App.view('home', {
    render: function (page) {
      page.appendChild(document.getElementById('home-gallery-template').content.cloneNode(true));
      var gallery = page.querySelector('.home-gallery');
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
