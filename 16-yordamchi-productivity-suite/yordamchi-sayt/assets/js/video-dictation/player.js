(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const parentOrigin = params.get('parent');
  const id = params.get('video');
  if (window.parent === window || !id || !/^[\w-]{11}$/.test(id)) return;
  if (parentOrigin !== location.origin && !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(parentOrigin || '')) return;

  let player, timer, active, pendingSeek;
  let ready = false, hideCaptionsOnLoad = true;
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
    player.pauseVideo();
    tell('time', { time: active.end, duration: player.getDuration() });
    tell('finished');
  }

  // Pleyer vaqti har 75 ms tekshiriladi; faqat joriy gap chegarasida pauza.
  function publishTime() {
    if (!ready || !player || !active || active.finished) return;
    const time = player.getCurrentTime();
    if (!Number.isFinite(time) || time < 0) return;
    if (pendingSeek) {
      if (Math.abs(time - pendingSeek.time) > 1.2 && Date.now() < pendingSeek.until) return;
      pendingSeek = null;
      if (active.started) tell('playing');
    }
    if (active.started && !active.paused && time >= active.end - 0.06) {
      finish();
      return;
    }
    tell('time', { time, duration: player.getDuration() });
  }

  function segment(data) {
    if (!Number.isFinite(data.start) || !Number.isFinite(data.end) || data.start < 0 ||
        data.end <= data.start || !Number.isInteger(data.token)) return;
    active = { token: data.token, start: data.start, end: data.end, started: false, paused: false, finished: false };
    pendingSeek = { time: data.start, until: Date.now() + 1800 };
    player.seekTo(data.start, true);
    tell('time', { time: data.start, duration: player.getDuration() });
    player.playVideo();
  }

  window.addEventListener('message', event => {
    if (event.origin !== parentOrigin || event.source !== parent) return;
    const data = event.data;
    if (!ready || !data || data.channel !== 'yd-player') return;
    if (data.type === 'segment') { segment(data); return; }
    if (!active || data.token !== active.token || active.finished) return;
    if (data.type === 'play') { active.paused = false; player.playVideo(); }
    if (data.type === 'pause') { active.paused = true; player.pauseVideo(); tell('paused'); }
  });

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      videoId: id,
      width: '100%',
      height: '100%',
      // Standart YouTube boshqaruvlari o‘rniga sahifadagi mashq tugmalari.
      playerVars: { origin: location.origin, playsinline: 1, rel: 0, cc_load_policy: 0, controls: 0, disablekb: 1, fs: 0 },
      events: {
        onReady(event) {
          ready = true;
          hideInitialCaptions(event.target);
          event.target.getIframe().title = 'YouTube video';
          send('ready');
          timer = setInterval(publishTime, 75);
        },
        onApiChange(event) { hideInitialCaptions(event.target); },
        onStateChange(event) {
          if (event.data === YT.PlayerState.PLAYING) {
            hideInitialCaptions(event.target);
            if (active?.finished) {
              // Ichki play tugmasi bosilsa ham joriy gap qayta eshitiladi.
              segment({ start: active.start, end: active.end, token: active.token });
              return;
            }
            if (active && !active.finished) {
              active.started = true;
              active.paused = false;
              if (!pendingSeek) tell('playing');
            }
          } else if (event.data === YT.PlayerState.PAUSED && active && !active.finished && !pendingSeek) {
            active.paused = true;
            tell('paused');
          } else if (event.data === YT.PlayerState.ENDED) finish();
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
  window.addEventListener('pagehide', () => clearInterval(timer));
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => send('error');
  document.head.append(script);
})();
