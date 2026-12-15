(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const parentOrigin = params.get('parent');
  const id = params.get('video');
  if (window.parent === window || !id || !/^[\w-]{11}$/.test(id)) return;
  if (parentOrigin !== location.origin && !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(parentOrigin || '')) return;

  let player, timer, active, pendingSeek;
  let ready = false, hideCaptionsOnLoad = true, playbackRate = 1;
  const send = (type, detail = {}) => parent.postMessage({ channel: 'yd-player', type, ...detail }, parentOrigin);
  const tell = (type, detail = {}) => { if (active) send(type, { token: active.token, ...detail }); };

  function hideInitialCaptions(target) {
    if (!hideCaptionsOnLoad || !target) return;
    try {
      if (typeof target.unloadModule === 'function' && target.getOptions?.().includes('captions')) {
        hideCaptionsOnLoad = false;
        target.unloadModule('captions');
      }
    } catch (_) { /* YouTube pleyerining standart xususiyatlari saqlanadi. */ }
  }

  function finish() {
    if (!active || active.finished) return;
    active.finished = true;
    active.started = false;
    pendingSeek = null;
    const actual = player.getCurrentTime();
    player.pauseVideo();
    const time = Number.isFinite(actual) ? actual : active.end;
    tell('time', { time, duration: player.getDuration() });
    tell('finished', { time, boundary: active.end });
  }

  // Rasmiy endSeconds cheklovi asosiy himoya. 40 ms nazorat esa
  // pleyerni aynan gap oxirida pauza holatida qoldiradi.
  function publishTime() {
    if (!ready || !player || !active || active.finished) return;
    const time = player.getCurrentTime();
    if (!Number.isFinite(time) || time < 0) return;
    if (pendingSeek) {
      if (active.started && !active.paused && time >= active.end - 0.025 && time <= active.end + 1.0) {
        finish();
        return;
      }
      const aligned = time >= active.start - 0.3 && time <= active.end + 0.15;
      if (!aligned || !active.started) {
        if (Date.now() < pendingSeek.until) return;
        pendingSeek = null;
        active.paused = true;
        player.pauseVideo();
        tell('blocked');
        return;
      }
      pendingSeek = null;
      if (!active.paused) tell('playing');
    }
    if (active.started && !active.paused && time >= active.end - 0.025) {
      finish();
      return;
    }
    tell('time', { time, duration: player.getDuration() });
  }

  function segment(data) {
    if (!Number.isFinite(data.start) || !Number.isFinite(data.end) || data.start < 0 ||
        data.end <= data.start || !Number.isInteger(data.token)) return;
    active = { token: data.token, start: data.start, end: data.end, started: false, paused: false, finished: false };
    pendingSeek = { until: Date.now() + 8000 };
    // seekTo ishlatilmaydi: u YouTube'ning rasmiy endSeconds chegarasini bekor qiladi.
    // Pleyer tabiiy pauzada qolishi uchun himoya chegarasi 250 ms keyin:
    // odatdagi 40 ms nazorat aynan data.end nuqtasida to‘xtatadi.
    const safetyEnd = Math.min(player.getDuration() || Infinity, data.end + 0.25);
    player.loadVideoById({ videoId: id, startSeconds: data.start, endSeconds: safetyEnd });
    tell('time', { time: data.start, duration: player.getDuration() });
  }

  function fullPlayback(data) {
    if (!Number.isFinite(data.start) || data.start < 0 || !Number.isInteger(data.token)) return;
    active = { token: data.token, start: data.start, end: Infinity, started: false, paused: false, finished: false, full: true };
    pendingSeek = { until: Date.now() + 8000 };
    player.loadVideoById({ videoId: id, startSeconds: data.start });
    tell('time', { time: data.start, duration: player.getDuration() });
  }

  window.addEventListener('message', event => {
    if (event.origin !== parentOrigin || event.source !== parent) return;
    const data = event.data;
    if (!ready || !data || data.channel !== 'yd-player') return;
    if (data.type === 'segment') { segment(data); return; }
    if (data.type === 'full') { fullPlayback(data); return; }
    if (data.type === 'rate' && Number.isFinite(data.rate) && data.rate >= 0.5 && data.rate <= 2) {
      playbackRate = data.rate;
      if (typeof player.setPlaybackRate === 'function') player.setPlaybackRate(playbackRate);
      send('rate', { rate: playbackRate });
      return;
    }
    if (data.type === 'volume' && Number.isFinite(data.delta)) {
      const cur = typeof player.getVolume === 'function' ? player.getVolume() : 100;
      const next = Math.max(0, Math.min(100, Math.round(cur + data.delta)));
      if (next > 0 && typeof player.isMuted === 'function' && player.isMuted()) player.unMute();
      if (typeof player.setVolume === 'function') player.setVolume(next);
      send('volume', { volume: next });
      return;
    }
    if (!active || data.token !== active.token || active.finished) return;
    if (data.type === 'play') { active.paused = false; if (!active.started) pendingSeek = { until: Date.now() + 8000 }; player.playVideo(); }
    if (data.type === 'pause') { active.paused = true; player.pauseVideo(); tell('paused'); }
  });

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      videoId: id,
      width: '100%',
      height: '100%',
      // Standart YouTube boshqaruvlari o‘rniga sahifadagi mashq tugmalari.
      playerVars: { origin: location.origin, playsinline: 1, rel: 0, cc_load_policy: 0, iv_load_policy: 3, modestbranding: 1, controls: 0, disablekb: 1, fs: 0 },
      events: {
        onReady(event) {
          ready = true;
          hideInitialCaptions(event.target);
          event.target.getIframe().title = 'YouTube video';
          send('ready');
          timer = setInterval(publishTime, 40);
        },
        onApiChange(event) { hideInitialCaptions(event.target); },
        onStateChange(event) {
          if (event.data === YT.PlayerState.PLAYING) {
            hideInitialCaptions(event.target);
            if (playbackRate !== 1 && typeof player.setPlaybackRate === 'function') {
              try { player.setPlaybackRate(playbackRate); } catch (_) {}
            }
            if (active?.finished) {
              // Ichki play tugmasi bosilsa ham joriy gap qayta eshitiladi.
              segment({ start: active.start, end: active.end, token: active.token });
              return;
            }
            if (active && !active.finished) {
              active.started = true;
              if (active.paused) { player.pauseVideo(); return; }
              if (!pendingSeek) tell('playing');
            }
          } else if (event.data === YT.PlayerState.PAUSED && active && !active.finished && !pendingSeek) {
            active.paused = true;
            tell('paused');
          } else if (event.data === YT.PlayerState.ENDED && active?.started && !pendingSeek) finish();
          publishTime();
        },
        onError(event) {
          ready = false;
          clearInterval(timer);
          send('error', { code: event.data });
        },
        onAutoplayBlocked() { tell('blocked'); },
      },
    });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ready && active && !active.finished && !active.paused) {
      active.paused = true;
      player.pauseVideo();
      tell('paused');
    }
  });
  window.addEventListener('pagehide', () => clearInterval(timer));
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => send('error');
  document.head.append(script);
})();
