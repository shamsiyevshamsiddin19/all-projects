(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const parentOrigin = params.get('parent');
  const id = params.get('video');
  if (window.parent === window || !id || !/^[\w-]{11}$/.test(id)) return;
  if (parentOrigin !== location.origin && !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(parentOrigin || '')) return;

  let player;
  let ready = false;
  let active;
  let timer;
  let hideCaptionsOnLoad = true;
  const send = (type, detail = {}) => parent.postMessage({ channel: 'yd-player', type, ...detail }, parentOrigin);
  function finish() {
    if (!active) return;
    const token = active.token;
    active = null;
    clearInterval(timer);
    player.pauseVideo();
    send('finished', { token });
  }

  // Har bir yuklashda ichki CC'ni boshida o‘chiramiz; foydalanuvchi
  // zarur bo‘lsa YouTube'ning o‘z CC tugmasi bilan yana yoqishi mumkin.
  function hideInitialCaptions(target) {
    if (!hideCaptionsOnLoad || !target) return;
    try {
      if (typeof target.unloadModule === 'function' &&
          target.getOptions?.().includes('captions')) {
        hideCaptionsOnLoad = false;
        target.unloadModule('captions');
      }
    } catch (_) { /* YouTube CC tugmasi doim mavjud qoladi. */ }
  }

  function play(data) {
    if (!ready || !Number.isFinite(data.start) || !Number.isFinite(data.end) ||
        data.start < 0 || data.end <= data.start || !Number.isInteger(data.token)) return;
    clearInterval(timer);
    active = { ...data, started: false };
    hideCaptionsOnLoad = true;
    player.loadVideoById({ videoId: id, startSeconds: data.start, endSeconds: data.end });
    timer = setInterval(() => {
      if (!active || !active.started) return;
      if (player.getCurrentTime() >= active.end - 0.07) finish();
    }, 80);
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== parentOrigin || event.source !== parent) return;
    const data = event.data;
    if (!data || data.channel !== 'yd-player') return;
    if (data.type === 'play') play(data);
    if (data.type === 'pause' && ready) {
      active = null;
      clearInterval(timer);
      player.pauseVideo();
    }
  });

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      videoId: id,
      width: '100%',
      height: '100%',
      playerVars: { origin: location.origin, playsinline: 1, rel: 0, cc_load_policy: 0 },
      events: {
        onReady(event) {
          ready = true;
          hideInitialCaptions(event.target);
          event.target.getIframe().title = 'YouTube video';
          send('ready');
        },
        onApiChange(event) { hideInitialCaptions(event.target); },
        onStateChange(event) {
          if (event.data === YT.PlayerState.PLAYING) hideInitialCaptions(event.target);
          if (event.data === YT.PlayerState.PLAYING && active) {
            active.started = true;
            send('playing', { token: active.token });
          }
          if (event.data === YT.PlayerState.ENDED && active && active.started) finish();
        },
        onError(event) {
          ready = false;
          active = null;
          clearInterval(timer);
          send('error', { code: event.data });
        },
        onAutoplayBlocked() { send('blocked'); },
      },
    });
  };
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => send('error');
  document.head.append(script);
})();
