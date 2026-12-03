(function () {
  'use strict';

  var stopGallery;

  App.view('home', {
    render: function (page) {
      page.appendChild(document.getElementById('home-gallery-template').content.cloneNode(true));
      var gallery = page.querySelector('.home-gallery');
      var slides = Array.from(gallery.querySelectorAll('.home-gallery-slide'));
      var title = gallery.querySelector('.home-gallery-name');
      var count = gallery.querySelector('.home-gallery-count');
      var status = gallery.querySelector('.home-gallery-caption');
      var toggle = gallery.querySelector('.home-gallery-toggle');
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
        title.textContent = slides[active].querySelector('img').alt;
        count.textContent = (active + 1) + ' / ' + slides.length;
      }

      function schedule() {
        clearTimeout(timer);
        if (!playing || document.hidden) return;
        timer = setTimeout(function () {
          show(active + 1);
          schedule();
        }, 6500);
      }

      function setPlaying(next) {
        playing = next;
        var label = playing ? 'Almashishni to‘xtatish' : 'Almashishni boshlash';
        toggle.setAttribute('aria-label', label);
        toggle.title = label;
        toggle.innerHTML = '<span data-icon="' + (playing ? 'pause' : 'play') + '" data-icon-size="18"></span>';
        status.setAttribute('aria-live', playing ? 'off' : 'polite');
        App.icons(toggle);
        schedule();
      }

      function step(direction) {
        setPlaying(false);
        show(active + direction);
      }

      gallery.querySelector('.home-gallery-prev').onclick = function () { step(-1); };
      gallery.querySelector('.home-gallery-next').onclick = function () { step(1); };
      toggle.onclick = function () { setPlaying(!playing); };
      gallery.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      });

      function onMotionChange(event) {
        if (event.matches) setPlaying(false);
      }

      document.addEventListener('visibilitychange', schedule);
      motion.addEventListener('change', onMotionChange);
      show(0);
      setPlaying(playing);

      stopGallery = function () {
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
