/* XMLTV vaqtlari soniyalarda keladi. Ekrandagi vaqt qurilma hududiga moslanadi. */
(function () {
  "use strict";
  const get = id => document.getElementById(id);
  const time = seconds => new Date(seconds * 1000).toTimeString().slice(0, 5);
  let active = null;
  let programs = [];
  let timer;
  let fetching = null;

  function upcoming() {
    const now = Date.now() / 1000;
    return programs.filter(item => item[1] > now);
  }

  function paint() {
    const now = Date.now() / 1000;
    const entries = upcoming();
    const current = entries.find(item => item[0] <= now);
    const next = entries.find(item => item[0] > now);
    get("now").textContent = current ? current[2] : "";
    get("timeline").hidden = !current;
    get("up-next").hidden = !next;
    if (current) {
      get("start").textContent = time(current[0]);
      get("end").textContent = time(current[1]);
      get("elapsed").style.width = (100 * (now - current[0]) / (current[1] - current[0])) + "%";
    }
    if (next) {
      get("next-time").textContent = time(next[0]);
      get("next-title").textContent = next[2];
    }
  }

  function refresh() {
    if (!active || !active.guide || location.protocol === "file:") return;
    const request = new XMLHttpRequest();
    fetching = request;
    request.open("GET", "guide/" + encodeURIComponent(active.guide));
    request.timeout = 5000;
    request.onloadend = () => {
      if (fetching !== request) return;
      fetching = null;
      if (request.status === 200) {
        try {
          const data = JSON.parse(request.responseText);
          if (Array.isArray(data)) programs = data;
        } catch (error) { /* Jadval kelmaganda ham video davom etadi. */ }
      }
      paint();
      document.dispatchEvent(new Event("guidechange"));
      timer = setTimeout(refresh, upcoming().length > 1 ? 300000 : 60000);
    };
    request.send();
  }

  function tune(channel) {
    clearTimeout(timer);
    if (fetching) {
      const previous = fetching;
      fetching = null;
      previous.abort();
    }
    active = channel;
    programs = [];
    paint();
    refresh();
  }

  window.guide = { time, tune, paint, upcoming };
}());
