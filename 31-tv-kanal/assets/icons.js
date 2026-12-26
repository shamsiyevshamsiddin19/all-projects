/* Pult va ekran tugmalarida bir xil chiziqli belgilar ishlatiladi. */
(function () {
  "use strict";
  const shapes = {
    switchSource: '<path d="M3 11a9 9 0 0 1 15.4-5.3L21 8m0-5v5h-5m5 5a9 9 0 0 1-15.4 5.3L3 16m0 5v-5h5"/>',
    buffer: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    signal: '<path d="M4 19v-3m5 3v-7m5 7V8m5 11V4" stroke-width="2.7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    cinema: '<rect x="2" y="3.5" width="20" height="17" rx="2"/><path d="M6 4v16M18 4v16M2 9h4m12 0h4M2 15h4m12 0h4"/><path d="m10 9 4 3-4 3Z" fill="currentColor"/>',
    music: '<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="5.5" cy="17.5" rx="3.5" ry="2.8"/><ellipse cx="17.5" cy="15.5" rx="3.5" ry="2.8"/>',
    sport: '<path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2v2q0 5 5 5m11-7h4v2q0 5-5 5m-5 3v6m-5 0h10"/>',
    kids: '<circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9h.1m5.8 0h.1M12 3q-3 4 1 4"/>',
    news: '<path d="M5 5H2v14a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2V3H6v16q0 2-2 2M10 8h7m-7 4h7m-7 4h4"/>',
    shows: '<path d="m12 2 2.8 6.4 7 .7-5.3 4.8 1.5 7-6-3.6L6 21l1.5-7.1L2 9l7.2-.6Z"/>',
    docs: '<path d="M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1ZM12 6v14"/>',
    culture: '<path d="m2 8 10-5 10 5ZM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20"/>',
    general: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M8 22h8M9 2l3 3 3-3"/>',
    local: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
    faith: '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11ZM17 2v7m-3.5-3.5h7"/>',
    series: '<path d="M3 4h13v12H3zM6 19h13V7M9 22h13V10"/>',
    comedy: '<path d="M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M7 13q5 8 10 0ZM7 9h2m6 0h2"/>',
    classic: '<path d="M3 18 7 5h10l4 13ZM8 18v3m8-3v3M4 14h16"/>',
    animation: '<path d="M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9ZM4 2v4M2 4h4"/>',
    family: '<path d="M3 10 12 3l9 7v11H3ZM9 21v-7h6v7"/>',
    business: '<path d="M3 6h18v14H3ZM9 6V3h6v3M3 11q9 5 18 0m-9 1v3"/>',
    weather: '<path d="M6 12a5 5 0 1 1 9-3M5 19a3 3 0 0 1 0-6h3a5 5 0 0 1 10 0 3 3 0 0 1 0 6Z"/>',
    education: '<path d="M2 9 12 4 22 9 12 14ZM6 12v5q6 5 12 0v-5M22 9v7"/>',
    science: '<path d="M8 3h8M10 3v7L3 20q0 1 2 1h14q2 0 2-1l-7-10V3M7 15h10"/>',
    travel: '<path d="m3 14 7 1 7-10q3-4 5-3 1 2-3 5L9 17l1 5-2 1-3-5-4-2ZM14 9 4 5l3-2 10 3"/>',
    nature: '<path d="M3 19Q2 5 21 3q1 20-18 16Zm-1 3L15 9"/>',
    auto: '<path d="M3 10h18v9H3ZM4 10l3-6h10l3 6M6 14h2m8 0h2M5 19v2m14-2v2"/>',
    cooking: '<path d="M7 17v-5a4 4 0 1 1 1-8 5 5 0 0 1 8 0 4 4 0 1 1 1 8v5Zm0 3h10"/>',
    lifestyle: '<path d="M12 21 3 12C-3 4 7 0 12 7 17 0 27 4 21 12Z"/>',
    politics: '<path d="M3 21h18M5 18h14M7 18V9h10v9M12 9V2l7 2-7 2"/>',
    public: '<path d="M8 14a4 4 0 1 0 0-8 4 4 0 1 0 0 8M2 21v-2q6-7 12 0v2M16 6q7 4 0 8m1 2q5 1 5 5"/>',
    shop: '<path d="M3 8h18l-1 13H4ZM8 10V6a4 4 0 0 1 8 0v4"/>',
    relax: '<path d="M2 16h20M6 13a6 6 0 0 1 12 0M12 2v2M3 5l2 2m14 0 2-2M5 20h14"/>',
    interactive: '<path d="M4 4h16v12H9l-5 4ZM8 9h8m-8 3h5"/>',
    adult: '<path d="M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    other: '<path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.5"/>',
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
