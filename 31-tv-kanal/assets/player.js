(function (root) {
  "use strict";

  function create(object, video, onStatus) {
    var av = root.webapis && root.webapis.avplay;
    var serial = 0;
    var timer = 0;
    var hls = null;
    var hlsScript = null;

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

    function play(url) {
      stop();
      var request = serial;

      onStatus("loading");

      function fail() {
        if (request !== serial) return;
        stop();
        onStatus("error");
      }

      function playing() {
        if (request !== serial) return;
        clearTimer();
        onStatus("playing");
      }

      timer = root.setTimeout(fail, 40000);
      if (!av) {
        video.hidden = false;
        video.onplaying = playing;
        video.onerror = fail;
        video.onended = fail;
        video.onpause = function () {
          if (request === serial && !video.ended && video.readyState >= 2) {
            clearTimer();
            onStatus("paused");
          }
        };
        video.onwaiting = function () {
          if (request !== serial || video.paused || timer) return;
          onStatus("buffering");
          timer = root.setTimeout(fail, 30000);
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
            hls = new root.Hls({
              enableWorker: false,
              startLevel: 0,
              maxBufferLength: 14,
              backBufferLength: 10,
              liveSyncDurationCount: 3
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
              if (data.fatal) fail();
            });
            hls.on(root.Hls.Events.MEDIA_ATTACHED, function () {
              if (request !== serial) return;
              hls.loadSource(url);
              startVideo();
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

    return { play: play, stop: stop, toggle: toggle };
  }

  root.TVPlayer = { create: create };
}(window));
