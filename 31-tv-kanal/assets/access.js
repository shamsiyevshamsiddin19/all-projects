/* Mustaqil pleyer mahalliy serverga odatdagidek ulanadi. Yordamchi ichida
   qisqa muddatli ruxsat faqat o‘z serverimizga yuboriladi. */
(function () {
  "use strict";
  const embedded = location.pathname.startsWith("/mening-tv/") && parent !== window;
  let ticket = "";
  let hostOrigin;
  function authorize(xhr, url) {
    if (!ticket) return;
    const target = new URL(url, location.href);
    if (target.origin !== location.origin || !target.pathname.startsWith("/mening-tv/")) return;
    if (xhr.readyState === 0) xhr.open("GET", target.href, true);
    xhr.setRequestHeader("X-TV-Session", ticket);
  }
  function get(path) {
    const request = new XMLHttpRequest();
    request.open("GET", path);
    authorize(request, path);
    return request;
  }
  function signal(path) {
    if (embedded && !ticket) return;
    const request = get(path);
    request.timeout = 5000;
    request.send();
  }
  function start(load) {
    if (!embedded) return load();
    window.addEventListener("message", event => {
      if (event.source !== parent || (event.origin !== location.origin &&
          !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(event.origin))) return;
      if (!event.data || event.data.type !== "tv-session" || typeof event.data.ticket !== "string") return;
      const first = !ticket;
      hostOrigin = event.origin;
      ticket = event.data.ticket;
      if (first) {
        parent.postMessage("tv-connected", event.origin);
        load();
      }
    });
    parent.postMessage("tv-ready", "*");
  }
  function renew() {
    if (!hostOrigin || !embedded) return false;
    parent.postMessage("tv-ready", hostOrigin);
    return true;
  }

  function report(count, updated) {
    if (hostOrigin) parent.postMessage({ type: "tv-catalog", count, updated }, hostOrigin);
  }
  window.TVAccess = { start, get, signal, authorize, report, renew };
}());
