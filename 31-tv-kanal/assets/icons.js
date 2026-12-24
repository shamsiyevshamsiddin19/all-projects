/* Pult va ekran tugmalarida bir xil chiziqli belgilar ishlatiladi. */
(function () {
  "use strict";
  const shapes = {
    signal: '<path d="M4 19v-3m5 3v-7m5 7V8m5 11V4" stroke-width="2.7"/>',
    globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.1" ry="9.5"/><path d="M2.5 12h19"/>',
    back: '<path d="m14.5 5-7 7 7 7"/>',
    nextPage: '<path d="m9 6 6 6-6 6"/>',
    list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1"/>',
    guide: '<rect x="2" y="4" width="20" height="17" rx="3"/><path d="M7 2v4m10-4v4M2 10h20M7 15h3m4 0h3"/>',
    star: '<path d="m12 2 3.1 6.4 7.1 1-5.1 5 1.2 7.1-6.3-3.4-6.3 3.4 1.2-7.1-5.1-5 7.1-1Z"/>',
    pause: '<path d="M8.5 5v14m7-14v14" stroke-width="4"/>',
    play: '<path d="M6 4v16l14-8z" fill="currentColor"/>',
    previous: '<path d="M5 5v14M19 5 9 12l10 7Z" fill="currentColor"/>',
    next: '<path d="M19 5v14M5 5l10 7-10 7Z" fill="currentColor"/>',
    volume: '<path d="M3 9v6h4l5 4V5L7 9H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    silent: '<path d="M3 9v6h4l5 4V5L7 9H3Zm13 1 5 5m0-5-5 5"/>',
    fullscreen: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6"/>',
    shrink: '<path d="M3 9h6V3m12 6h-6V3M9 21v-6H3m12 6v-6h6"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>'
  };

  window.setIcon = function (node, icon) {
    node.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">' + shapes[icon] + '</svg>';
  };
  document.querySelectorAll("[data-icon]").forEach(node => setIcon(node, node.dataset.icon));
}());
