(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const parentOrigin = params.get('parent');
  const id = params.get('video');
  if (window.parent === window || !id || !/^[\w-]{11}$/.test(id)) return;
  if (parentOrigin !== location.origin && !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(parentOrigin || '')) return;

  let player, timer, pendingSeek;
  let ready = false;
  let hideCaptionsOnLoad = true;
  const send = (type, detail = {}) => parent.postMessage({ channel: 'yd-player', type, ...detail }, parentOrigin);

  // CC tugmasi saqlanadi, dastlabki avtomatik subtitr esa odatda o‘chiq.
  function hideInitialCaptions(target) {
    if (!hideCaptionsOnLoad || !target) return;
    try {
      if (typeof target.unloadModule === 'function' && target.getOptions?.().includes('captions')) {
        hideCaptionsOnLoad = false;
        target.unloadModule('captions');
      }
    } catch (_) { /* Asl YouTube CC tugmasi ishlashda davom etadi. */ }
  }

  function publishTime() {
    if (!ready || !player) return;
    const time = player.getCurrentTime();
    if (!Number.isFinite(time) || time < 0) return;
    if (pendingSeek) {
      if (Math.abs(time - pendingSeek.time) > 1.5 && Date.now() < pendingSeek.until) return;
      pendingSeek = null;
    }
    send('time', { time, duration: player.getDuration() });
  }

  function seek(data) {
    if (!Number.isFinite(data.time) || data.time < 0) return;
    pendingSeek = { time: data.time, until: Date.now() + 1800 };
    player.seekTo(data.time, true);
    send('time', { time: data.time, duration: player.getDuration() });
    if (data.resume) player.playVideo();
    else player.pauseVideo();
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== parentOrigin || event.source !== parent) return;
    const data = event.data;
    if (!ready || !data || data.channel !== 'yd-player') return;
    if (data.type === 'play') player.playVideo();
    if (data.type === 'pause') player.pauseVideo();
    if (data.type === 'seek') seek(data);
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
          publishTime();
          timer = setInterval(publishTime, 160);
        },
        onApiChange(event) { hideInitialCaptions(event.target); },
        onStateChange(event) {
          if (event.data === YT.PlayerState.PLAYING) {
            hideInitialCaptions(event.target);
            send('playing');
          } else if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) {
            send(event.data === YT.PlayerState.ENDED ? 'finished' : 'paused');
          }
          publishTime();
        },
        onError(event) {
          ready = false;
          clearInterval(timer);
          send('error', { code: event.data });
        },
        onAutoplayBlocked() { send('blocked'); },
      },
    });
  };
  window.addEventListener('pagehide', () => clearInterval(timer));
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => send('error');
  document.head.append(script);
})();
