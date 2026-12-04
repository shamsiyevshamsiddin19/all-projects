(function () {
  'use strict';

  var ROTATION_MS = 5 * 60 * 1000;
  var stopGallery;

  function mountTopNav(nav) {
    var allowed = new Set(window.NavConfig.visible().map(function (item) { return item.v; }));

    function link(label, view, params) {
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.onclick = function () { App.go(view, params); };
      return button;
    }

    function group(label, children, mainLink) {
      var details = document.createElement('details');
      var summary = document.createElement('summary');
      var panel = document.createElement('div');
      var trigger = details;
      if (mainLink) {
        trigger = document.createElement('div');
        trigger.className = 'home-top-split';
        summary.setAttribute('aria-label', label + ' ichki bo‘limlari');
        trigger.append(mainLink, details);
      } else {
        summary.textContent = label;
      }
      panel.className = 'home-top-panel';
      panel.append.apply(panel, children);
      details.append(summary, panel);
      details.addEventListener('toggle', function () {
        if (!details.open) return;
        nav.querySelectorAll('details[open]').forEach(function (other) {
          if (other !== details) other.open = false;
        });
      });
      trigger.addEventListener('pointerenter', function (event) {
        if (event.pointerType !== 'mouse') return;
        closeMenus();
        details.open = true;
      });
      trigger.addEventListener('pointerleave', function (event) {
        if (event.pointerType === 'mouse' && !trigger.contains(document.activeElement)) details.open = false;
      });
      return trigger;
    }

    if (allowed.has('languages')) {
      [['russian', 'Rus tili'], ['english', 'Ingliz tili']].forEach(function (language) {
        var links = LearnCourses.skills(language[0]).filter(function (skill) {
          return skill.ready;
        }).map(function (skill) { return link(skill.n, skill.v, skill.p); });
        nav.appendChild(group(language[1], links));
      });
    }

    if (window.Auth && Auth.isAllowed('coding') && !window.NavConfig.hidden().includes('coding')) {
      var courses = LearnCourses.featured().filter(function (course) {
        return course.name === 'Python' || course.name === 'Django';
      });
      nav.appendChild(group('Dasturlash', courses.map(function (course) {
        return link(course.name, 'grammar', course.route);
      }), link('Dasturlash', 'grammar', { lang: 'coding' })));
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
