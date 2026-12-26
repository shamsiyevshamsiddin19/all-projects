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
    const preferred = new Map();
    let route;
    let main;
    let offline;
    let resumeFailed;

    let profile = "economy";
    let reserveSeconds = 0;
    let relayId, language, localSources;
    let skipReserve = () => false;
    let stalled;
    let direct = new Set();
    let rounds = 0;
    let weak = false;
    function signalNetwork(active) {
      if (weak === active) return;
      weak = active;
      onStatus("network", active);
    }

    function configure(mode, seconds) {
      profile = mode;
      saver = mode === "economy";
      const changed = reserveSeconds !== seconds;
      reserveSeconds = seconds;
      changeMode(changed);
    }

    function startNow() { return skipReserve(); }

    function loadHls(ready, failed) {
      if (root.Hls) { ready(); return; }
      if (!hlsScript) {
        hlsScript = document.createElement("script");
        hlsScript.src = "vendor/hls.min.js";
        hlsScript.addEventListener("error", function () { hlsScript = null; });
        document.head.appendChild(hlsScript);
      }
      hlsScript.addEventListener("load", ready, { once: true });
      hlsScript.addEventListener("error", failed, { once: true });
    }

    // Katalog va sessiya kelguncha pleyer kutubxonasini ham yuklaymiz.
    if (!av && root.MediaSource) loadHls(() => {}, () => {});

    function clearTimer() {
      root.clearTimeout(timer);
      timer = 0;
    }

    function release() {
      dispose();
      signalNetwork(false);
      dispose = changeMode = () => {};
      clearTimeout(stableTimer);
      if (stalled) clearInterval(stalled);
      skipReserve = () => false;
      clearTimeout(retryTimer);
      if (onlineRetry) root.removeEventListener("online", onlineRetry);
      if (offline) root.removeEventListener("offline", offline);
      offline = resumeFailed = null;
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

    function play(url, backups, selected, id, ranked, unavailable, group, localCount = Infinity, order = [], device = []) {
      localSources = localCount;
      language = group;
      rounds = 0;
      relayId = id;
      const urls = [url, ...(backups || [])];
      direct = new Set(device.filter(i => Number.isInteger(i) && i >= 0 && i < localCount &&
        i < urls.length && /^https:\/\//i.test(urls[i])));
      main = url;
      route = TVStream.recovery(url, backups, selected || preferred.get(url) || ranked, unavailable, order);
      connect();
    }

    function connect() {
      stop();
      const request = serial;
      const source = route.current();
      const local = Number.isInteger(relayId) && !direct.has(source.index) &&
        !/\.(mp4|webm|ogv)(?:[?#]|$)/i.test(source.url);
      const url = local ? new URL("media/live/" + relayId + "/" + source.index +
        "/index.m3u8", root.location.href).href : source.url;
      const retry = source.attempts > 0;
      const fallback = source.index > 0;
      function waitOnline() {
        if (request !== serial) return;
        stop();
        const token = serial;
        onStatus("reconnecting", "Internet uzildi · Aloqa kutilmoqda…");
        onlineRetry = () => { if (token === serial) connect(); };
        root.addEventListener("online", onlineRetry);
      }
      onStatus("source", source.index, source.count);
      if (root.navigator.onLine === false) return waitOnline();
      onStatus("loading", fallback ? "Zaxira manba " + source.index + " ochilmoqda…" :
        retry ? "Efirga qayta ulanmoqda…" : "");

      function retrySource(permanent, message) {
        if (request !== serial) return;
        if (root.navigator.onLine === false) return waitOnline();
        if (preferred.get(main) === source.url) preferred.delete(main);
        const next = route.next(permanent);
        stop();
        if (!next) {
          if (permanent || rounds >= 3) return onStatus("error", message);
          const pause = [30, 60, 120][rounds++];
          const retryToken = serial;
          onStatus("error", message + " · " + pause + " soniyadan so‘ng qayta uriniladi");
          onlineRetry = () => {
            if (serial !== retryToken) return;
            route.stable();
            connect();
          };
          root.addEventListener("online", onlineRetry);
          retryTimer = setTimeout(onlineRetry, pause * 1000);
          return;
        }
        const token = serial;
        onStatus("reconnecting", next.index !== source.index ?
          (next.index ? "Zaxira manbaga o‘tilmoqda…" : "Asosiy manbaga qaytilmoqda…") :
          "Qayta ulanish · " + next.attempts + " / " + next.limit);
        onlineRetry = () => { if (token === serial) connect(); };
        root.addEventListener("online", onlineRetry);
        offline = () => {
          if (token !== serial) return;
          clearTimeout(retryTimer);
          onStatus("reconnecting", "Internet uzildi · Aloqa kutilmoqda…");
        };
        root.addEventListener("offline", offline);
        retryTimer = setTimeout(onlineRetry, next.delay);
      }
      function reconnect() { retrySource(false, TVStream.reason(408)); }
      function directAttempt() {
        // API manzillari faqat server tekshiruvidan o‘tib ijro etiladi.
        if (request !== serial || !local || source.index >= localSources) return false;
        direct.add(source.index);
        connect();
        return true;
      }
      function fail() {
        if (!directAttempt()) retrySource(true, TVStream.reason(0, "media"));
      }
      function ended() { retrySource(false, TVStream.reason(0, "ended")); }
      function playing() {
        if (request !== serial) return;
        clearTimer();
        clearTimeout(stableTimer);
        stableTimer = setTimeout(() => {
          if (serial !== request) return;
          route.stable();
          rounds = 0;
          preferred.set(main, source.url);
        }, 20000);
        onStatus("playing", source.index);
      }

      resumeFailed = fail;
      offline = () => { if (timer && (av || TVStream.seconds(video) < .5)) waitOnline(); };
      root.addEventListener("offline", offline);
      timer = root.setTimeout(reconnect, 55000 + Math.min(3, source.attempts) * 10000);
      if (!av) {
        video.hidden = false;
        let lastPosition = -1, frozen = 0;
        video.onplaying = () => {
          if (request !== serial) return;
          playing();
          frozen = 0;
          clearInterval(stalled);
          // Ayrim TV brauzerlari tasvir to‘xtaganda waiting hodisasini yubormaydi.
          stalled = setInterval(() => {
            if (request !== serial || video.paused || video.seeking || video.ended || timer ||
                document.hidden) { frozen = 0; return; }
            frozen = Math.abs(video.currentTime - lastPosition) < .04 ? frozen + 1 : 0;
            lastPosition = video.currentTime;
            if (frozen === 3 && TVStream.seconds(video) > 1) video.currentTime += .08;
            if (frozen >= 6) retrySource(false, "Tasvir to‘xtab qoldi");
          }, 2000);
        };
        video.onerror = () => {
          if (video.error && video.error.code === 2) retrySource(false, TVStream.reason(0));
          else fail();
        };
        video.onended = ended;
        let holding = false;
        let refill = () => {};
        video.onpause = function () {
          if (!holding && request === serial && !video.ended && video.readyState >= 2) {
            clearTimeout(stableTimer);
            clearTimer();
            onStatus("paused");
          }
        };
        video.onwaiting = function () {
          if (request !== serial || video.paused || timer) return;
          if (root.navigator.onLine === false) return waitOnline();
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
        function nativeVideo() {
          if (request !== serial) return;
          video.src = url;
          startVideo();
        }
        if ((canPlayNative && !root.MediaSource) || isDirectVideo) {
          nativeVideo();
        } else {
          loadHls(function () {
            if (request !== serial) return;
            if (!root.Hls || !root.Hls.isSupported()) return canPlayNative ? nativeVideo() : fail();
            const H = root.Hls;
            const net = root.navigator.connection;
            const link = TVStream.linkState();
            signalNetwork(TVStream.limited(net));
            const options = TVStream.config(source.attempts, source.multiple, weak ? "economy" : profile, reserveSeconds);
            if (local) options.xhrSetup = TVAccess.authorize;
            if (language === "ru" || language === "uz") options.audioPreference = { lang: language };
            const ahead = TVAhead.create(H.DefaultConfig.loader, () => engine.latestLevelDetails,
              () => saver && !weak && (holding || !video.paused) && TVStream.seconds(video) < 16);
            if (/^https:\/\/tv\.mtrk\.my\//i.test(source.url)) options.fLoader = ahead.Loader;
            const engine = hls = new H(options);
            let holdTimer, stallTimer, drainTimer, recoveries = 0;
            let floor = 0;
            let target = 0;
            let ready = false, switchedLevel = false;
            // Manba uchun o‘lchovlar kanal almashtirilganda yangidan boshlanadi.
            const refreshNetwork = () => {
              if (!current()) return;
              const active = TVStream.limited(net) || link.weak;
              if (active === weak) return;
              signalNetwork(active);
              if (active) ahead.clear();
              changeMode(false, true);
            };
            const current = () => request === serial && hls === engine;
            // Zaxira tugaganida uzilgan yuklamani kutmay, yangi jonli oynani olamiz.
            const restored = () => {
              if (!current() || (!holding && video.paused && !timer)) return;
              if (timer && TVStream.seconds(video) < .5) connect();
            };
            root.addEventListener("online", restored);
            net?.addEventListener?.("change", refreshNetwork);
            dispose = () => {
              root.removeEventListener("online", restored);
              net?.removeEventListener?.("change", refreshNetwork);
              ahead.clear();
              clearTimeout(holdTimer);
              clearTimeout(stallTimer);
              clearInterval(drainTimer);
              video.removeEventListener("progress", checkReserve);
              video.removeEventListener("seeked", checkReserve);
              video.removeEventListener("canplay", checkReserve);
            };

            // Tizim pauzasi foydalanuvchining pauzasidan alohida turadi.
            function resume() {
              if (!current() || !holding) return;
              clearTimer();
              timer = setTimeout(reconnect, 20000);
              holding = false;
              clearTimeout(holdTimer);
              holdTimer = null;
              startVideo();
            }
            skipReserve = () => {
              if (!current() || !holding || TVStream.seconds(video) < .3) return false;
              resume();
              return true;
            };
            function checkReserve() {
              if (!current() || !holding) return;
              const buffered = TVStream.seconds(video);
              if (buffered >= target - .15 || (engine.latestLevelDetails && !engine.latestLevelDetails.live && video.duration < Infinity &&
                  video.duration > 0 && buffered > 0 && video.currentTime + buffered >= video.duration - .2)) {
                resume();
              } else if (buffered > .1) {
                if (!holdTimer) {
                  const wait = target >= 30 ? (target + 15) * 1000 :
                    target < 1 ? 650 : weak ? Math.max(14000, target * 1700) : 14000;
                  holdTimer = setTimeout(resume, wait);
                  clearTimer();
                  timer = root.setTimeout(reconnect, wait + 9000);
                }
                onStatus("reserve", Math.round(buffered), target);
              }
            }
            function reserve(goal) {
              holding = true;
              target = goal;
              if (!video.paused) video.pause();
              // Kutish muddatini birinchi video bo‘lagi kelganidan boshlab sanaymiz.
              clearTimeout(holdTimer);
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
                if (holding) return;
                const goal = link.refill(Date.now());
                refreshNetwork();
                reserve(reserveSeconds || goal);
              }, 650);
            };
            changeMode = (changed = false, automatic = false) => {
              if (!current() || !ready) return;
              const mode = weak ? "economy" : profile;
              const settings = TVStream.config(source.attempts, source.multiple, mode, reserveSeconds);
              for (const key of ["maxBufferLength", "maxMaxBufferLength", "liveSyncDuration",
                "liveMaxLatencyDuration", "abrBandWidthFactor", "abrBandWidthUpFactor"]) {
                engine.config[key] = settings[key];
              }
              if (changed && !reserveSeconds && holding) resume();
              else if (!automatic && (holding || (changed && reserveSeconds && !video.paused &&
                       TVStream.seconds(video) < reserveSeconds - 1))) {
                if (!holding) onStatus("loading", "Efir zaxirasi yig‘ilmoqda…");
                reserve(TVStream.initialGoal(reserveSeconds, retry, weak));
              }
              // Bir nechta kodek oilasida eng past bitreyt doim 0-indeksda bo‘lmaydi.
              engine.autoLevelCapping = saver || weak ? floor : -1;
              if (saver || weak) {
                engine.nextAutoLevel = floor;
                if (floor !== 0 || !engine.autoLevelEnabled) engine.loadLevel = floor;
              } else {
                ahead.clear();
                if (!engine.autoLevelEnabled) engine.loadLevel = -1;
                engine.nextAutoLevel = TVStream.quality(engine.levels, profile, engine.bandwidthEstimate);
              }
            };
            engine.on(H.Events.MANIFEST_PARSED, () => {
              if (!current()) return;
              if (!engine.levels.length) return fail();
              floor = TVStream.lowest(engine.levels);
              ready = true;
              engine.startLevel = TVStream.quality(engine.levels, weak ? "economy" : profile);
              changeMode();
              reserve(TVStream.initialGoal(reserveSeconds, retry, weak));
              engine.startLoad();
            });
            engine.on(H.Events.FRAG_LOADED, (_, data) => {
              if (!current() || data.frag.type !== "main" || data.part || data.frag.sn === "initSegment") return;
              const stats = data.frag.stats;
              if (!stats || stats.aborted || !stats.loaded || !stats.loading) return;
              const elapsed = stats.loading.end - stats.loading.start;
              link.observe(data.frag.duration, elapsed, Date.now());
              refreshNetwork();
              if (weak && holding && !reserveSeconds && target < 5) target = 5;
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
            });
            // Ayrim manbalar kanal o‘rniga hududiy cheklov videosini qaytaradi.
            hls.on(root.Hls.Events.MANIFEST_LOADED, function (event, data) {
              var address = data.networkDetails && (data.networkDetails.responseURL || data.networkDetails.url);
              if (/\/blocked\//i.test(address || "")) retrySource(true, TVStream.reason(451));
            });
            hls.on(root.Hls.Events.LEVEL_LOADED, function (event, data) {
              var first = data.details.fragments[0];
              if (first && first.url.indexOf("://zabava-block-") !== -1) retrySource(true, TVStream.reason(451));
            });
            hls.on(root.Hls.Events.ERROR, function (event, data) {
              if (!current() || !data.fatal) return;
              if (data.type === H.ErrorTypes.NETWORK_ERROR) {
                const code = data.response && data.response.code;
                const message = TVStream.reason(code, data.details);
                if ((code === 415 || ((!code || code === 502 || code === 504) &&
                    root.navigator.onLine !== false && !ready && !source.multiple)) &&
                    directAttempt()) return;
                // Uzilishda tayyor video bekorga tashlab yuborilmasin.
                if (holding && root.navigator.onLine === false && TVStream.seconds(video) > 1) resume();
                if (!holding && TVStream.retryable(code) && TVStream.seconds(video) > 2) {
                  if (drainTimer) return;
                  const restart = () => {
                    if (!current()) return;
                    if (root.navigator.onLine !== false && TVStream.seconds(video) > 1) {
                      clearInterval(drainTimer);
                      drainTimer = null;
                      engine.startLoad(video.currentTime);
                    } else if (TVStream.seconds(video) <= 1) retrySource(false, message);
                  };
                  drainTimer = setInterval(restart, 3000);
                  return;
                }
                // Faqat joriy sifat yo‘qolganida shu efirning boshqa sifatiga o‘tamiz.
                if (ready && !switchedLevel && engine.levels.length > 1 &&
                    /^(frag|level)Load/i.test(data.details) && (code === 404 || code === 410)) {
                  switchedLevel = true;
                  const missing = data.frag ? data.frag.level : data.level;
                  floor = TVStream.lowest(engine.levels, Number.isInteger(missing) ? missing : floor);
                  engine.autoLevelCapping = floor;
                  engine.startLevel = engine.loadLevel = floor;
                  clearTimer();
                  timer = setTimeout(reconnect, 30000);
                  engine.startLoad();
                  return;
                }
                // Jonli oynadan chiqib ketgan bo‘lak uchun yangilangan ro‘yxatni olamiz.
                const expired = /^fragLoad/i.test(data.details) && (code === 404 || code === 410);
                return retrySource(!expired && !TVStream.retryable(code),
                  expired ? "Efir bo‘lagi eskirgan" : message);
              }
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
          }, canPlayNative ? nativeVideo : fail);
        }
        return;
      }

      try {
        object.hidden = false;
        av.open(url);
        av.setListener({ onerror: () => directAttempt() || retrySource(false, TVStream.reason(0)), onstreamcompleted: ended });
        av.setDisplayRect(0, 0, 1920, 1080);
        av.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
        av.prepareAsync(function () {
          if (request !== serial) return;
          try {
            av.play();
            playing();
          } catch (error) { fail(); }
        }, () => directAttempt() || retrySource(false, TVStream.reason(0)));
      } catch (error) { fail(); }
    }

    function toggle() {
      if (av) {
        if (av.getState() === "PLAYING") {
          clearTimeout(stableTimer);
          av.pause();
          onStatus("paused");
        } else {
          av.play();
          onStatus("playing");
        }
      } else if (video.paused) {
        if (skipReserve()) return;
        var active = serial;
        video.play().catch(function () {
          if (active === serial && resumeFailed) resumeFailed();
        });
      } else {
        video.pause();
      }
    }

    return { play, stop, toggle, configure, startNow };
  }

  root.TVPlayer = { create: create };
}(window));
