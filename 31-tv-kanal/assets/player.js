(function (root) {
  "use strict";

  function create(object, video, onStatus) {
    var av = root.webapis && root.webapis.avplay;
    var serial = 0;
    var timer = 0;
    var hls = null;
    var hlsScript = null;
    let saver = true;
    let dispose = () => {};
    let changeMode = () => {};
    let retryTimer;
    let onlineRetry;
    let stableTimer;
    let failures = 0;

    function setSaver(enabled) {
      saver = enabled;
      changeMode();
    }

    function loadHls(ready, failed) {
      if (root.Hls) { ready(); return; }
      if (!hlsScript) {
        hlsScript = document.createElement("script");
        hlsScript.src = "vendor/hls.light.min.js";
        hlsScript.addEventListener("error", function () { hlsScript = null; });
        document.head.appendChild(hlsScript);
      }
      hlsScript.addEventListener("load", ready, { once: true });
      hlsScript.addEventListener("error", failed, { once: true });
    }

    function clearTimer() {
      root.clearTimeout(timer);
      timer = 0;
    }

    function release() {
      dispose();
      dispose = changeMode = () => {};
      clearTimeout(stableTimer);
      clearTimeout(retryTimer);
      if (onlineRetry) root.removeEventListener("online", onlineRetry);
      onlineRetry = null;
      if (av) {
        try {
          if (["PLAYING", "PAUSED"].indexOf(av.getState()) >= 0) av.stop();
          if (av.getState() !== "NONE") av.close();
        } catch (error) {
          try { av.close(); } catch (closeError) { /* Pleyer allaqachon yopilgan. */ }
        }
      } else {
        video.onplaying = null;
        video.onerror = null;
        video.onwaiting = null;
        video.onpause = null;
        video.onended = null;
        if (hls) {
          hls.destroy();
          hls = null;
        }
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      object.hidden = true;
      video.hidden = true;
    }

    function stop() {
      serial += 1;
      clearTimer();
      release();
    }

    function play(url, retry = false) {
      if (!retry) failures = 0;
      stop();
      var request = serial;

      onStatus("loading");

      // Har qayta ulanishda eski kanalga tegishli barcha taymer va hodisalar bekor qilinadi.
      function reconnect() {
        if (request !== serial) return;
        if (failures >= 3) return fail();
        const delay = [1500, 3500, 8000][failures++];
        stop();
        const token = serial;
        onStatus("reconnecting");
        onlineRetry = () => {
          if (token === serial) play(url, true);
        };
        root.addEventListener("online", onlineRetry);
        // Oflayn turgan vaqt qayta ulanish urinishlarini sarflamaydi.
        if (root.navigator.onLine !== false) retryTimer = setTimeout(onlineRetry, delay);
      }

      function fail() {
        if (request !== serial) return;
        stop();
        onStatus("error");
      }

      function playing() {
        if (request !== serial) return;
        clearTimer();
        clearTimeout(stableTimer);
        stableTimer = setTimeout(() => { if (serial === request) failures = 0; }, 20000);
        onStatus("playing");
      }

      timer = root.setTimeout(reconnect, 55000);
      if (!av) {
        video.hidden = false;
        video.onplaying = playing;
        video.onerror = () => video.error && video.error.code === 2 ? reconnect() : fail();
        video.onended = fail;
        let holding = false;
        let refill = () => {};
        video.onpause = function () {
          if (!holding && request === serial && !video.ended && video.readyState >= 2) {
            clearTimer();
            onStatus("paused");
          }
        };
        video.onwaiting = function () {
          if (request !== serial || video.paused || timer) return;
          clearTimeout(stableTimer);
          onStatus("buffering");
          timer = root.setTimeout(reconnect, 20000);
          refill();
        };
        function startVideo() {
          if (request !== serial) return;
          try {
            var attempt = video.play();
            if (attempt && attempt.catch) attempt.catch(function (error) {
              if (request !== serial) return;
              if (error.name === "NotAllowedError" && !video.muted) {
                video.muted = true;
                startVideo();
              } else if (error.name !== "AbortError") {
                fail();
              }
            });
          } catch (error) { fail(); }
        }

        var canPlayNative = video.canPlayType("application/vnd.apple.mpegurl");
        var isDirectVideo = /\.(?:mp4|webm|ogv)(?:[?#]|$)/i.test(url);
        if ((canPlayNative && !root.MediaSource) || isDirectVideo) {
          video.src = url;
          startVideo();
        } else {
          loadHls(function () {
            if (request !== serial) return;
            if (!root.Hls || !root.Hls.isSupported()) { fail(); return; }
            const H = root.Hls;
            const options = TVStream.config();
            const ahead = TVAhead.create(H.DefaultConfig.loader, () => engine.latestLevelDetails,
              () => saver && (holding || !video.paused) && TVStream.seconds(video) < 16);
            if (/^https:\/\/tv\.mtrk\.my\//i.test(url)) options.fLoader = ahead.Loader;
            const engine = hls = new H(options);
            let holdTimer, stallTimer, recoveries = 0;
            let floor = 0;
            let target = 0;
            let ready = false;
            let slowSamples = 0;
            let warned = false;
            let minRate = 0;
            const current = () => request === serial && hls === engine;
            // Zaxira tugaganida uzilgan yuklamani kutmay, yangi jonli oynani olamiz.
            const restored = () => {
              if (!current() || (!holding && video.paused && !timer)) return;
              if (timer && TVStream.seconds(video) < .5) play(url, true);
            };
            root.addEventListener("online", restored);
            dispose = () => {
              root.removeEventListener("online", restored);
              ahead.clear();
              clearTimeout(holdTimer);
              clearTimeout(stallTimer);
              video.removeEventListener("progress", checkReserve);
              video.removeEventListener("seeked", checkReserve);
              video.removeEventListener("canplay", checkReserve);
            };

            // Tizim pauzasi foydalanuvchining pauzasidan alohida turadi.
            function resume() {
              if (!current() || !holding) return;
              holding = false;
              clearTimeout(holdTimer);
              holdTimer = null;
              startVideo();
            }
            function checkReserve() {
              if (!current() || !holding) return;
              const buffered = TVStream.seconds(video);
              if (buffered >= target - .15 || (engine.latestLevelDetails && !engine.latestLevelDetails.live && video.duration < Infinity &&
                  video.duration > 0 && buffered > 0 && video.currentTime + buffered >= video.duration - .2)) {
                resume();
              } else if (buffered > .1) {
                if (!holdTimer) {
                  holdTimer = setTimeout(resume, 18000);
                  clearTimer();
                  timer = root.setTimeout(reconnect, 26000);
                }
                onStatus("reserve", Math.round(buffered), target);
              }
            }
            function reserve(goal) {
              holding = true;
              target = goal;
              if (!video.paused) video.pause();
              // Kutish muddatini birinchi video bo‘lagi kelganidan boshlab sanaymiz.
              holdTimer = null;
              checkReserve();
            }
            video.addEventListener("progress", checkReserve);
            video.addEventListener("seeked", checkReserve);
            video.addEventListener("canplay", checkReserve);
            refill = () => {
              clearTimeout(stallTimer);
              stallTimer = setTimeout(() => {
                if (!current() || !timer || video.paused || video.readyState >= 3) return;
                engine.nextAutoLevel = floor;
                if (slowSamples >= 2 && !warned) {
                  warned = true;
                  onStatus("slow", minRate);
                }
                if (saver && !holding) reserve(8);
              }, 650);
            };
            changeMode = () => {
              if (!current() || !ready) return;
              // Bir nechta kodek oilasida eng past bitreyt doim 0-indeksda bo‘lmaydi.
              engine.autoLevelCapping = saver ? floor : -1;
              if (saver) {
                engine.nextAutoLevel = floor;
                if (floor !== 0) engine.loadLevel = floor;
              } else {
                ahead.clear();
                if (!engine.autoLevelEnabled) engine.loadLevel = -1;
                resume();
              }
            };
            engine.on(H.Events.MANIFEST_PARSED, () => {
              if (!current()) return;
              floor = TVStream.lowest(engine.levels);
              const level = engine.levels[floor];
              minRate = level && (level.averageBitrate || level.bitrate) || 0;
              ready = true;
              engine.startLevel = floor;
              changeMode();
              if (saver) reserve(retry ? 6 : 12);
              else startVideo();
              engine.startLoad();
            });
            engine.on(H.Events.FRAG_BUFFERED, (_, data) => {
              if (!current() || data.frag.type !== "main") return;
              // Uzoq uzilishdan so‘ng eski nuqta jonli oynadan chiqib ketishi mumkin.
              const ranges = video.buffered;
              if (holding && ranges.length && !video.seeking && TVStream.seconds(video) < .05) {
                const start = ranges.start(ranges.length - 1);
                if (start > video.currentTime + .15) video.currentTime = start + .01;
              }
              checkReserve();
              const speed = engine.bandwidthEstimate;
              slowSamples = minRate && speed > 0 && speed < minRate * .93 ? slowSamples + 1 : 0;
            });
            // Ayrim manbalar kanal o‘rniga hududiy cheklov videosini qaytaradi.
            hls.on(root.Hls.Events.MANIFEST_LOADED, function (event, data) {
              var address = data.networkDetails && (data.networkDetails.responseURL || data.networkDetails.url);
              if (/\/blocked\//i.test(address || "")) fail();
            });
            hls.on(root.Hls.Events.LEVEL_LOADED, function (event, data) {
              var first = data.details.fragments[0];
              if (first && first.url.indexOf("://zabava-block-") !== -1) fail();
            });
            hls.on(root.Hls.Events.ERROR, function (event, data) {
              if (!current() || !data.fatal) return;
              if (data.type === H.ErrorTypes.NETWORK_ERROR &&
                  TVStream.retryable(data.response && data.response.code)) return reconnect();
              if (data.type === H.ErrorTypes.MEDIA_ERROR && recoveries++ === 0) {
                clearTimer();
                timer = setTimeout(reconnect, 30000);
                const resumeAfterRecovery = !holding && !video.paused;
                engine.once(H.Events.MEDIA_ATTACHED, () => {
                  if (!current()) return;
                  engine.startLoad();
                  if (resumeAfterRecovery) startVideo();
                });
                engine.recoverMediaError();
                return;
              }
              fail();
            });
            hls.once(H.Events.MEDIA_ATTACHED, function () {
              if (current()) engine.loadSource(url);
            });
            hls.attachMedia(video);
          }, fail);
        }
        return;
      }

      try {
        object.hidden = false;
        av.open(url);
        av.setListener({ onerror: fail, onstreamcompleted: fail });
        av.setDisplayRect(0, 0, 1920, 1080);
        av.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
        av.prepareAsync(function () {
          if (request !== serial) return;
          try {
            av.play();
            playing();
          } catch (error) { fail(); }
        }, fail);
      } catch (error) { fail(); }
    }

    function toggle() {
      if (av) {
        if (av.getState() === "PLAYING") {
          av.pause();
          onStatus("paused");
        } else {
          av.play();
          onStatus("playing");
        }
      } else if (video.paused) {
        var active = serial;
        video.play().catch(function () {
          if (active === serial) onStatus("error");
        });
      } else {
        video.pause();
      }
    }

    return { play, stop, toggle, setSaver };
  }

  root.TVPlayer = { create: create };
}(window));
