/* Navigatsiya konfiguratsiyasi + ishga tushirish */
(function () {
  'use strict';

  var NAV = [
    { v: 'home', n: 'Bosh', ic: 'home' },
    { v: 'languages', n: 'Learn', ic: 'globe' },
    { v: 'kun', n: 'Kun hisobi', bn: 'Kun', ic: 'calendar' },
    { v: 'finance', n: 'Hisob-kitob', bn: 'Hisob', ic: 'wallet' },
    { v: 'sport', n: 'Sport', ic: 'trophy' },
    { v: 'media', n: 'Media', ic: 'image' },
    { v: 'profile', n: 'Profil', ic: 'user' },
    { v: 'goals', n: 'Maqsadlar', ic: 'check' },
    { v: 'stats', n: 'Statistika', ic: 'chart' },
    { v: 'tarix', n: 'Tarix', ic: 'clock' },
    { v: 'fanlar', n: 'Testlar', ic: 'book' },
    { v: 'tools', n: 'Tools', ic: 'sliders' },
    { v: 'manage', n: 'Manage', ic: 'list' },
    { v: 'boost', n: 'Boostday', ic: 'message' },
    { v: 'arxiv', n: 'Arxiv', ic: 'archive' },
    { v: 'qoidalar', n: 'Qoidalar', ic: 'file' },
    { v: 'settings', n: 'Sozlamalar', ic: 'settings' }
  ];

  var NAV_IMG = {
    home: 1, profile: 1, goals: 1, stats: 1, tarix: 1, fanlar: 1, languages: 1,
    sport: 1, boost: 1, kun: 1, arxiv: 1, qoidalar: 1, settings: 1, pomodoro: 1
  };
  var NAV_IMG_V = '?v=20260820v10';       // rasm almashtirilsa shu raqam oshiriladi

  function navIcon(v, ic, size) {
    if (NAV_IMG[v]) {
      return '<img class="nav-img" src="assets/img/nav/' + v + '.svg' + NAV_IMG_V +
        '" alt="" width="' + size + '" height="' + size + '" style="width:' + size + 'px;height:' + size + 'px">';
    }
    return '<span data-icon="' + ic + '" data-icon-size="' + size + '"></span>';
  }

  /* Foydalanuvchi yashirgan bo'limlar (Sozlamalardan boshqariladi).
     'home', 'profile' va 'settings' hech qachon yashirilmaydi — aks holda qaytib bo'lmaydi. */
  function hiddenSet() {
    try {
      var v = JSON.parse(localStorage.getItem('nav_hidden_v1') || '[]');
      return Array.isArray(v) ? v.filter(function (x) { return x !== 'home' && x !== 'profile' && x !== 'settings'; }) : [];
    } catch (e) { return []; }
  }
  function isAdminUser() {
    return !window.Auth || typeof Auth.isAdmin !== 'function' || Auth.isAdmin();
  }

  /* Oddiy foydalanuvchida menyu tartibini `ruxsatlar` belgilaydi — admin
     bergan ketma-ketlik (Bosh, Testlar, Learn, Statistika, Profil) yon
     menyuda ham bir xil ko'rinsin. Adminda NAV tartibi o'zgarmaydi. */
  function orderForUser(list) {
    if (isAdminUser()) return list;
    var r = (window.Auth && Auth.user && Auth.user.ruxsatlar) || null;
    if (!Array.isArray(r) || r.indexOf('*') >= 0) return list;
    return list.slice().sort(function (a, b) {
      var ia = r.indexOf(a.v), ib = r.indexOf(b.v);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }

  function visibleNav() {
    var h = hiddenSet();
    var items = NAV.filter(function (i) {
      if (h.indexOf(i.v) >= 0) return false;
      if (window.Auth && typeof Auth.isAllowed === 'function') {
        return Auth.isAllowed(i.v);
      }
      return true;
    });
    if (items.some(function (i) { return i.v === 'arxiv'; })) {
      items = items.filter(function (i) { return i.v !== 'qoidalar'; });
    }
    return orderForUser(items);
  }
  var DAY_SECTIONS = [
    { v: 'goals', n: 'Maqsadlar', ic: 'target' },
    { v: 'boost', n: 'Boostday', ic: 'activity' },
    { v: 'tarix', n: 'Tarix', ic: 'clock' },
    { v: 'habits', n: 'Odatlar', ic: 'check' },
    { v: 'day_summary', n: 'Kun xulosasi', ic: 'fileText' },
    { v: 'stats', n: 'Statistika', ic: 'chart' }
  ];

  function daySections() {
    var allowed = new Set(visibleNav().map(function (item) { return item.v; }));
    if (!allowed.has('kun')) return [];
    return DAY_SECTIONS.filter(function (item) {
      return item.v === 'habits' || item.v === 'day_summary' || allowed.has(item.v);
    });
  }

  window.NavConfig = { all: NAV, hidden: hiddenSet, visible: visibleNav, daySections: daySections };
  // Sozlamalardan bo'lim yashirilganda menyuni darhol qayta quradi
  window.NavRebuild = function () { buildSidebar(); buildBottom(); };

  var SIDE_ICONS = {
    home: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4zm10 0a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V4zM3 14a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6zm10-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-8z"/></svg>',
    languages: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 4.5C9.5 2.8 6 2.5 3 3v14c3-.5 6.5-.2 9 1.5 2.5-1.7 6-2 9-1.5V3c-3-.5-6.5-.2-9 1.5zm-1 12c-2.3-1.1-5.2-1.3-7.5-.8V4.8c2.2-.4 5-.2 7.5.9v10.8zm9.5-.8c-2.3-.5-5.2-.3-7.5.8V5.7c2.5-1.1 5.3-1.3 7.5-.9v10.9z"/></svg>',
    kun: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zm1 15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9h16v9zm0-11H4V7a1 1 0 0 1 1-1h1v1h2V6h8v1h2V6h1a1 1 0 0 1 1 1v1z"/><circle cx="8" cy="13" r="1.2"/><circle cx="12" cy="13" r="1.2"/><circle cx="16" cy="13" r="1.2"/><circle cx="8" cy="17" r="1.2"/><circle cx="12" cy="17" r="1.2"/><circle cx="16" cy="17" r="1.2"/></svg>',
    sport: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20.5 7h-1.8a4.9 4.9 0 0 0-1.4-2.5l1.3-1.3a1 1 0 0 0-1.4-1.4L15.9 3.1A4.9 4.9 0 0 0 13.4 1.7V.5a1 1 0 0 0-2 0v1.2a4.9 4.9 0 0 0-2.5 1.4L7.6 1.8a1 1 0 0 0-1.4 1.4l1.3 1.3A4.9 4.9 0 0 0 6.1 7H4.3A2.3 2.3 0 0 0 2 9.3v5.4A2.3 2.3 0 0 0 4.3 17h1.8a4.9 4.9 0 0 0 1.4 2.5l-1.3 1.3a1 1 0 0 0 1.4 1.4l1.3-1.3a4.9 4.9 0 0 0 2.5 1.4v1.2a1 1 0 0 0 2 0v-1.2a4.9 4.9 0 0 0 2.5-1.4l1.3 1.3a1 1 0 0 0 1.4-1.4l-1.3-1.3a4.9 4.9 0 0 0 1.4-2.5h1.8a2.3 2.3 0 0 0 2.3-2.3V9.3A2.3 2.3 0 0 0 20.5 7zM6 13.5v-3c0-.3.2-.5.5-.5h1.1a4.9 4.9 0 0 0 0 4H6.5a.5.5 0 0 1-.5-.5zm12 0c0 .3-.2.5-.5.5h-1.1a4.9 4.9 0 0 0 0-4h1.1c.3 0 .5.2.5.5v3z"/></svg>',
    profile: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8V21a.6.6 0 0 0 .6.6h18a.6.6 0 0 0 .6-.6v-1.8c0-3.2-6.4-4.8-9.6-4.8z"/></svg>',
    goals: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm0-13a5 5 0 1 0 5 5 5 5 0 0 0-5-5zm0 8a3 3 0 1 1 3-3 3 3 0 0 1-3 3zm0-4a1 1 0 1 0 1 1 1 1 0 0 0-1-1z"/></svg>',
    stats: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M4 19h16a1 1 0 0 0 0-2H4a1 1 0 0 0 0 2zm1-5h3a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1zm6 0h3a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1zm6 0h3a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1z"/></svg>',
    tarix: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm.8-13H11v6.2l4.8 2.8.8-1.3-4.1-2.4V7z"/></svg>',
    fanlar: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-3 2v6l-2.5-1.5L11 11V5h5zm-9 4h2v2H7V9zm0 4h7v2H7v-2zm10 4H7v-2h10v2z"/></svg>',
    boost: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M13 2L4 13.5h6L9 22l11-12.5h-7L13 2z"/></svg>',
    arxiv: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20 4H4a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM4 6h16v2H4V6zm14 13H6v-9h12v9zm-3-6H9a1 1 0 0 0 0 2h6a1 1 0 0 0 0-2z"/></svg>',
    qoidalar: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm4 18H6V4h7v5h5v11zM8 12h8v2H8v-2zm0 4h8v2H8v-2z"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.6 3.2l-1.8-.3a6.7 6.7 0 0 0-.6-1.5l1.1-1.5a1 1 0 0 0-.1-1.3l-1.9-1.9a1 1 0 0 0-1.3-.1l-1.5 1.1a6.7 6.7 0 0 0-1.5-.6l-.3-1.8a1 1 0 0 0-1-.8h-2.6a1 1 0 0 0-1 .8l-.3 1.8a6.7 6.7 0 0 0-1.5.6L7.3 4.8a1 1 0 0 0-1.3.1L4.1 6.8a1 1 0 0 0-.1 1.3l1.1 1.5a6.7 6.7 0 0 0-.6 1.5l-1.8.3a1 1 0 0 0-.8 1v2.6a1 1 0 0 0 .8 1l1.8.3a6.7 6.7 0 0 0 .6 1.5l-1.1 1.5a1 1 0 0 0 .1 1.3l1.9 1.9a1 1 0 0 0 1.3.1l1.5-1.1a6.7 6.7 0 0 0 1.5.6l.3 1.8a1 1 0 0 0 1 .8h2.6a1 1 0 0 0 1-.8l.3-1.8a6.7 6.7 0 0 0 1.5-.6l1.5 1.1a1 1 0 0 0 1.3-.1l1.9-1.9a1 1 0 0 0 .1-1.3l-1.1-1.5a6.7 6.7 0 0 0 .6-1.5l1.8-.3a1 1 0 0 0 .8-1v-2.6a1 1 0 0 0-.8-1z"/></svg>'
  };

  var SIDEBAR_ORDER = [
    'home', 'languages', 'fanlar',
    'kun', 'finance', 'goals', 'boost', 'sport', 'media',
    'stats', 'tarix', 'arxiv',
    'tools', 'manage', 'qoidalar', 'profile', 'settings'
  ];

  var SIDEBAR_LINE_ICONS = {
    languages: 'book',
    fanlar: 'fileText',
    goals: 'target',
    boost: 'activity'
  };

  function buildSidebar() {
    var el = document.getElementById('side-nav');
    if (!el) return;
    var dayViews = new Set(daySections().map(function (item) { return item.v; }));
    var items = visibleNav().filter(function (item) { return !dayViews.has(item.v); });
    if (isAdminUser()) {
      var positions = new Map(SIDEBAR_ORDER.map(function (view, index) { return [view, index]; }));
      items.sort(function (a, b) {
        return (positions.get(a.v) ?? SIDEBAR_ORDER.length) -
          (positions.get(b.v) ?? SIDEBAR_ORDER.length);
      });
    }
    el.innerHTML = items.map(function (i) {
      var icon = SIDEBAR_LINE_ICONS[i.v] || i.ic;
      var label = App.esc(i.n);
      return '<button class="side-link" aria-label="' + label + '" title="' + label + '" data-nav="' + i.v + '" data-act="go" data-arg=\'' + App.arg({ v: i.v }) + '\'>' +
        '<span class="side-rail-slot" aria-hidden="true"><span data-icon="' + icon + '" data-icon-size="20"></span></span>' +
        '<span class="side-link-txt">' + label + '</span></button>';
    }).join('');
    
    var oldPomo = document.getElementById('global-pomo-btn');
    if (oldPomo) oldPomo.remove();

    App.icons(el);
  }

  var BOT_ICONS = {
    home: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2.1L2.8 9.5a1.2 1.2 0 0 0-.4.9v10a1.6 1.6 0 0 0 1.6 1.6h4.5a1 1 0 0 0 1-1v-5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5a1 1 0 0 0 1 1h4.5a1.6 1.6 0 0 0 1.6-1.6v-10a1.2 1.2 0 0 0-.4-.9L12 2.1z"/></svg>',
    kun: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2.5"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    languages: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
    sport: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5v14M18 5v14M2 8v8M22 8v8M6 12h12"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    profile: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    stats: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>',
    fanlar: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>'
  };

  function buildBottom() {
    var el = document.getElementById('botnav');
    if (!el) return;
    
    // Foydalanuvchi tanlagan qat'iy tartib:
    // 1: Bosh sahifa, 2: Kun hisobi
    // 3: Learn (Markaziy ko'tarilgan + FAB tugmasi)
    // 4: Sport, 5: Yana
    var leftItems = ['home', 'kun'];
    var rightItems = ['sport'];

    /* Oddiy foydalanuvchida `kun`, `sport`, `settings` ga ruxsat YO'Q —
       ular filtrdan tushib, pastda faqat "Bosh + Learn" qolardi.
       Ularga o'z to'plami:
       1 Bosh · 2 Testlar · 3 Learn (markazdagi FAB) · 4 Statistika · 5 Profil */
    if (!isAdminUser()) {
      leftItems = ['home', 'fanlar'];
      rightItems = ['stats'];
    }

    if (window.Auth && typeof Auth.isAllowed === 'function') {
      leftItems = leftItems.filter(function (v) { return Auth.isAllowed(v); });
      rightItems = rightItems.filter(function (v) { return Auth.isAllowed(v); });
    }

    function itemHtml(v) {
      var i = NAV.find(function (x) { return x.v === v; }) || { n: v, ic: 'user' };
      var ic = BOT_ICONS[v] || ('<span data-icon="' + (i.ic || 'circle') + '" data-icon-size="20"></span>');
      return '<a class="botnav-item" data-nav="' + v + '" data-act="go" data-arg=\'' + App.arg({ v: v }) + '\' title="' + App.esc(i.n) + '" aria-label="' + App.esc(i.n) + '">' +
        '<span class="botnav-ic">' + ic + '</span>' +
        '<span class="botnav-dot"></span>' +
      '</a>';
    }

    var fabHtml = '<div class="botnav-fab-slot">' +
      '<a class="botnav-fab" data-nav="languages" data-act="go" data-arg=\'' + App.arg({ v: 'languages' }) + '\' aria-label="Learn" title="Learn">' +
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">' +
          '<line x1="12" y1="5" x2="12" y2="19"/>' +
          '<line x1="5" y1="12" x2="19" y2="12"/>' +
        '</svg>' +
      '</a>' +
    '</div>';

    el.innerHTML = leftItems.map(itemHtml).join('') + fabHtml + rightItems.map(itemHtml).join('') +
      '<button type="button" class="botnav-item" data-act="moreMenu" title="Yana" aria-label="Yana" aria-haspopup="dialog"><span class="botnav-ic" data-icon="menu" data-icon-size="20"></span><span class="botnav-more-label">Yana</span></button>';
    App.icons(el);
  }

  var MORE_MENU_EXCLUDED = new Set(['home', 'languages', 'kun', 'sport', 'goals', 'stats', 'tarix', 'boost']);

  App.actions.moreMenu = function () {
    var items = visibleNav().filter(function (item) {
      return !MORE_MENU_EXCLUDED.has(item.v);
    }).map(function (item) { return item.v; });
    if (!window.Auth || typeof Auth.isAdmin !== 'function' || Auth.isAdmin()) {
      if (items.indexOf('settings') < 0) items.push('settings');
    }
    items = items.filter(function (v, i) { return items.indexOf(v) === i; });
    var html = '<div class="more-menu-grid">' + items.map(function (v) {
      var i = NAV.find(function (x) { return x.v === v; });
      var ic = SIDE_ICONS[v] || ('<span data-icon="' + (i.ic || 'circle') + '" data-icon-size="20"></span>');
      return '<button class="more-menu-item" data-act="goClose" data-arg=\'' + App.arg({ v: v }) + '\'>' +
        '<span class="more-menu-ic">' + ic + '</span>' +
        '<span class="more-menu-txt">' + i.n + '</span></button>';
    }).join('') + '</div>';
    App.sheet(html, { title: 'Barcha bo\'limlar' });
  };
  App.actions.goClose = function (a) { App.closeSheet(); App.go(a.v); };

  /* Belgini serverga BIR MARTA ko'chirish (o'zini o'zi tuzatish).
     Muammo: `save_app_icon` chaqiruvi kodga keyinroq qo'shilgan, shuning uchun
     undan OLDIN belgi qo'ygan foydalanuvchida rasm faqat localStorage'da qoladi —
     serverdagi PNG va manifest esa eski holicha turadi (telefon bosh ekranidagi
     yorliqda va yangi qurilmada eski belgi ko'rinadi). `app_icon_version` yo'qligi
     aynan shu holatni bildiradi: bir marta yuboramiz va versiyani saqlaymiz. */
  function syncIconToServer() {
    try {
      if (localStorage.getItem('app_icon_version')) return;         // allaqachon yuborilgan
      var full = localStorage.getItem('app_custom_icon');
      if (!full || full.indexOf('data:image/') !== 0) return;        // yuborishga narsa yo'q
      App.call('save_app_icon', { icon: full })
        .then(function (r) {
          if (r && r.version) localStorage.setItem('app_icon_version', String(r.version));
          App.applyAppIcon();
        })
        .catch(function () {});   // jimgina: bu fon vazifasi, foydalanuvchini bezovta qilmaydi
    } catch (e) {}
  }

  var sidebarController = null;

  function readSavedSidebarMode() {
    var storage = window.RemoteStorageBridge;
    function get(k) {
      try { return storage ? storage.localGet(k) : localStorage.getItem(k); } catch (e) { return null; }
    }
    var m = get('sidebar_mode');
    if (m === 'expanded' || m === 'collapsed' || m === 'unpinned') return m;
    // Eski 2-kalitli saqlashdan uzluksiz ko'chirish
    if (get('sidebar_unpinned') === '1') return 'unpinned';
    if (get('sidebar_collapsed') === '1') return 'collapsed';
    return 'expanded';
  }

  function writeSavedSidebarMode(mode) {
    var storage = window.RemoteStorageBridge;
    function set(k, v) {
      try {
        if (storage) storage.localSet(k, v);
        else localStorage.setItem(k, v);
      } catch (e) {}
    }
    set('sidebar_mode', mode);
    set('sidebar_collapsed', mode === 'collapsed' ? '1' : '0');
    set('sidebar_unpinned', mode === 'unpinned' ? '1' : '0');
  }

  function hydrateSidebarModeEarly() {
    var sidebar = document.querySelector('.side');
    if (!sidebar) return;
    var mode = readSavedSidebarMode();
    sidebar.classList.add('side-no-anim');
    sidebar.dataset.sideMode = mode;
    document.body.dataset.sideMode = mode;
    sidebar.classList.toggle('side-collapsed', mode === 'collapsed');
    sidebar.classList.toggle('side-unpinned', mode === 'unpinned');
    document.body.classList.toggle('side-is-unpinned', mode === 'unpinned');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        sidebar.classList.remove('side-no-anim');
      });
    });
  }

  function bindSidebarToggle() {
    var toggle = App.el('side-toggle');
    if (!toggle) return;
    var sidebar = toggle.closest('.side');
    if (!sidebar) return;
    var pinBtn = App.el('side-pin');
    var hoverZone = App.el('side-hover-zone');

    var mode = 'expanded';
    var openTimer = null;
    var closeTimer = null;
    var suppressPeekUntil = 0;

    // Collapsed rejimda kesilmaydigan tezkor tooltip
    var tipEl = document.getElementById('side-tooltip');
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'side-tooltip';
      tipEl.className = 'side-tooltip';
      tipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tipEl);
    }
    var tipTimer = null;

    function hideTooltip() {
      clearTimeout(tipTimer);
      tipEl.classList.remove('show');
    }

    function showTooltip(btn) {
      if (mode !== 'collapsed' || !btn) return hideTooltip();
      var text = btn.getAttribute('aria-label') || btn.getAttribute('title') || '';
      if (!text) return hideTooltip();
      clearTimeout(tipTimer);
      tipTimer = setTimeout(function () {
        if (mode !== 'collapsed') return;
        var rect = btn.getBoundingClientRect();
        tipEl.textContent = text;
        tipEl.style.top = Math.round(rect.top + rect.height / 2) + 'px';
        tipEl.style.left = Math.round(rect.right + 10) + 'px';
        tipEl.classList.add('show');
      }, 75);
    }

    function clearPeekTimers() {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      openTimer = null;
      closeTimer = null;
    }

    function openPeek(immediate) {
      if (mode !== 'unpinned') return;
      if (!immediate && Date.now() < suppressPeekUntil) return;
      clearPeekTimers();
      if (immediate) {
        sidebar.classList.add('side-peek');
        return;
      }
      openTimer = setTimeout(function () {
        if (mode === 'unpinned') sidebar.classList.add('side-peek');
      }, 65);
    }

    function closePeek(immediate) {
      clearPeekTimers();
      if (immediate) {
        sidebar.classList.remove('side-peek');
        return;
      }
      closeTimer = setTimeout(function () {
        sidebar.classList.remove('side-peek');
      }, 220);
    }

    function blurInsideSidebar() {
      var active = document.activeElement;
      if (active && sidebar.contains(active) && typeof active.blur === 'function') {
        active.blur();
      }
    }

    function applyMode(nextMode, opts) {
      opts = opts || {};
      if (nextMode !== 'expanded' && nextMode !== 'collapsed' && nextMode !== 'unpinned') {
        nextMode = 'expanded';
      }
      mode = nextMode;
      clearPeekTimers();
      hideTooltip();

      sidebar.dataset.sideMode = mode;
      document.body.dataset.sideMode = mode;
      sidebar.classList.toggle('side-collapsed', mode === 'collapsed');
      sidebar.classList.toggle('side-unpinned', mode === 'unpinned');
      sidebar.classList.remove('side-peek');
      document.body.classList.toggle('side-is-unpinned', mode === 'unpinned');

      // Toggle tugmasi holati
      toggle.setAttribute('aria-expanded', String(mode === 'expanded'));
      var toggleLabel = mode === 'collapsed'
        ? 'Chap menyuni ochish'
        : (mode === 'unpinned' ? 'Ixcham rejimga o‘tkazish' : 'Chap menyuni yig‘ish');
      toggle.setAttribute('aria-label', toggleLabel);
      toggle.title = toggleLabel;

      // Pin tugmasi holati
      if (pinBtn) {
        var isPinned = mode !== 'unpinned';
        pinBtn.setAttribute('aria-pressed', String(isPinned));
        var pinLabel = isPinned ? 'Panelni yechish (yashirish)' : 'Panelni mahkamlash';
        pinBtn.setAttribute('aria-label', pinLabel);
        pinBtn.title = pinLabel;
        var txt = pinBtn.querySelector('.side-link-txt');
        if (txt) txt.textContent = isPinned ? 'Panelni yechish' : 'Panelni mahkamlash';
      }

      if (mode === 'unpinned' && opts.userAction) {
        blurInsideSidebar();
        suppressPeekUntil = Date.now() + 450;
      }

      if (opts.persist) writeSavedSidebarMode(mode);
    }

    applyMode(readSavedSidebarMode(), { persist: false });

    toggle.onclick = function () {
      var next = mode === 'collapsed' ? 'expanded' : 'collapsed';
      applyMode(next, { persist: true, userAction: true });
    };

    if (pinBtn) {
      pinBtn.onclick = function () {
        var next = mode === 'unpinned' ? 'expanded' : 'unpinned';
        applyMode(next, { persist: true, userAction: true });
      };
    }

    if (hoverZone) {
      hoverZone.addEventListener('mouseenter', function () { openPeek(false); });
      hoverZone.addEventListener('click', function () { openPeek(true); });
    }
    sidebar.addEventListener('mouseenter', function () {
      if (mode === 'unpinned') {
        if (sidebar.classList.contains('side-peek')) clearPeekTimers();
        else openPeek(false);
      }
    });
    sidebar.addEventListener('mouseleave', function () {
      hideTooltip();
      if (mode === 'unpinned') closePeek(false);
    });

    // Unpinned holatda bo'lim tanlansa panel darhol silliq yopilsin
    sidebar.addEventListener('click', function (e) {
      if (mode !== 'unpinned') return;
      var link = e.target && e.target.closest ? e.target.closest('.side-link') : null;
      if (link) {
        blurInsideSidebar();
        suppressPeekUntil = Date.now() + 350;
        closePeek(true);
      }
    });

    // Collapsed holatda instant floating tooltip
    sidebar.addEventListener('mouseover', function (e) {
      if (mode !== 'collapsed') return;
      var btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (btn && sidebar.contains(btn)) showTooltip(btn);
      else hideTooltip();
    });
    sidebar.addEventListener('focusin', function (e) {
      if (mode === 'collapsed' && e.target && e.target.tagName === 'BUTTON') showTooltip(e.target);
    });
    sidebar.addEventListener('focusout', hideTooltip);

    // Tashqariga bosilganda yoki Escape bosilganda peek yopilsin
    document.addEventListener('pointerdown', function (e) {
      if (mode !== 'unpinned' || !sidebar.classList.contains('side-peek')) return;
      if (!sidebar.contains(e.target) && (!hoverZone || !hoverZone.contains(e.target))) {
        closePeek(true);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mode === 'unpinned' && sidebar.classList.contains('side-peek')) {
        blurInsideSidebar();
        closePeek(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B')) {
        var t = e.target;
        var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
        if (typing) return;
        e.preventDefault();
        if (mode === 'unpinned') {
          if (sidebar.classList.contains('side-peek')) closePeek(true);
          else openPeek(true);
        } else {
          applyMode(mode === 'collapsed' ? 'expanded' : 'collapsed', { persist: true, userAction: true });
        }
      }
    });

    sidebarController = {
      syncFromStorage: function () {
        var saved = readSavedSidebarMode();
        if (saved !== mode) applyMode(saved, { persist: false });
      }
    };

    App.icons(toggle);
  }

  function boot() {
    // Serverdan sinxronlangan belgini hamma joyga qo'llaymiz (yangi qurilmada ham to'g'ri chiqsin)
    App.applyAppIcon();
    syncIconToServer();
    buildSidebar();
    bindSidebarToggle();
    buildBottom();
    App.boot();
    var sp = document.getElementById('splash');
    if (sp) setTimeout(function () {
      sp.classList.add('gone');
      setTimeout(function () { sp.remove(); }, 350);
    }, Math.max(0, 3000 - performance.now()));
  }

  // Storage bridge tayyor bo'lgach ishga tushiramiz (localStorage server bilan sinxron)
  function afterAuth() {
    if (window.RemoteStorageBridge && window.RemoteStorageBridge.whenReady) {
      var done = false;
      var go = function () { if (done) return; done = true; boot(); };
      window.RemoteStorageBridge.whenReady().then(go, go);
      setTimeout(go, 4000);
    } else {
      boot();
    }
  }

  window.addEventListener('remote-storage:refreshed', function () {
    buildSidebar();
    buildBottom();
    if (sidebarController) sidebarController.syncFromStorage();
    var current = App.currentView();
    if (current) App._renderChrome(current);
  });

  // Avval kirish tekshiriladi — kirilmagan bo'lsa ilova umuman ochilmaydi.
  function start() {
    // 1) Darhol: localStorage'da belgi va panel holati bo'lsa qo'llaymiz (sakrashsiz).
    hydrateSidebarModeEarly();
    App.applyTheme();
    App.applyAppIcon();
    // 2) Serverdan sinxronlash tugagach yana qo'llaymiz — yangi qurilmada localStorage
    //    dastlab bo'sh bo'ladi, belgi faqat shundan keyin paydo bo'ladi. Bu kirish
    //    ekranida ham to'g'ri chiqishi uchun auth'dan mustaqil ishlaydi.
    if (window.RemoteStorageBridge && window.RemoteStorageBridge.whenReady) {
      window.RemoteStorageBridge.whenReady()
        .then(function () { App.applyTheme(); App.applyAppIcon(); })
        .catch(function () {});
    }
    if (window.Auth && window.Auth.gate) window.Auth.gate(afterAuth);
    else afterAuth();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  var versionCheckPending = false;
  var offeredBuild = '';

  function guardVersion() {
    var meta = document.querySelector('meta[name="app-build"]');
    var build = meta && meta.content;
    if (!build || build === 'dev' || window.YordamchiShell ||
        document.hidden || versionCheckPending) return;

    versionCheckPending = true;
    var options = { cache: 'no-store' };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
      options.signal = AbortSignal.timeout(8000);
    }

    fetch('version.json', options)
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (result) {
        var next = result && result.build;
        if (typeof next !== 'string' || !/^\d{8}-\d{6}$/.test(next) ||
            next <= build || next <= offeredBuild) return;
        offeredBuild = next;
        App.showOtaBanner({ otaVersion: next });
      })
      .catch(function () {})
      .finally(function () { versionCheckPending = false; });
  }

  window.addEventListener('load', guardVersion);
  window.addEventListener('online', guardVersion);
  setInterval(guardVersion, 60000);

  if ('serviceWorker' in navigator) {
    /* Yangilangan ma’lumot keyingi ochishda ishlatiladi. */
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (!e.data || e.data.type !== 'data-updated') return;
      if (e.data.action === 'get_dict_data' && App.vocabData) {
        App.vocabData.expire();
        return;
      }
      App._onDataUpdated();
    });

    /* Yangi Service Worker faollashganda (masalan, yangi deploydan keyin)
       sahifa bir marta o'zi yangilanadi — foydalanuvchidan Ctrl+Shift+R
       talab qilinmaydi. Birinchi tashrifda (hadController === false) qayta
       yuklanmaydi. */
    var hadController = !!navigator.serviceWorker.controller;
    var swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || swReloading) return;
      swReloading = true;
      location.reload();
    });

    window.addEventListener('load', function () {
      navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' }).then(function (reg) {
        document.addEventListener('visibilitychange', function () {
          if (!document.hidden) reg.update().catch(function () {});
        });
        /* Kesh yetarlimi? Brauzer joy bo'shatish uchun uni tozalab yuborishi
           mumkin — bunda ilova internetsiz ochilmay qoladi. Kam bo'lsa SW dan
           qayta to'ldirishni so'raymiz (yetarli bo'lsa hech narsa qilmaymiz —
           har yuklanishda fayllarni bekorga qayta yuklamaslik uchun). */
        if (!window.caches) return;
        caches.keys().then(function (keys) {
          var shell = keys.filter(function (k) { return k.indexOf('yordamchi-shell') === 0; })[0];
          function ask() {
            var sw = reg.active || navigator.serviceWorker.controller;
            if (sw) sw.postMessage('precache');
          }
          if (!shell) { ask(); return; }
          caches.open(shell).then(function (c) { return c.keys(); })
            .then(function (list) { if (list.length < 10) ask(); });
        }).catch(function () {});
      }).catch(function () {});
    });
  }

  /* ---------------- Oflayn rejim ----------------
     Ilova internetsiz ham ishlaydi: app shell va oxirgi o'qilgan ma'lumot
     service worker keshida, mahalliy o'zgarishlar esa localStorage'da
     (remote-storage ko'prigi ularni navbatga qo'yib, ulanish tiklanganda
     serverga yuboradi). Bu yerda faqat ikki narsa:
       1) foydalanuvchiga holatni ko'rsatish,
       2) ulanish qaytganda navbatni DARHOL bo'shatish. */

  function offlineBar() {
    var el = document.getElementById('offline-bar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'offline-bar';
      el.innerHTML = '<span class="ob-dot"></span><span class="ob-t"></span>';
      document.body.appendChild(el);
    }
    return el;
  }

  function showOffline() {
    var el = offlineBar();
    el.querySelector('.ob-t').textContent = 'Internet yo\'q — oflayn rejim';
    el.classList.remove('back');
    el.classList.add('show');
  }

  function showBack() {
    var el = offlineBar();
    el.querySelector('.ob-t').textContent = 'Internet tiklandi — sinxronlanmoqda';
    el.classList.add('show', 'back');
    // Navbatdagi o'zgarishlarni darhol yuboramiz (ilgari faqat sahifa
    // yashirilganda/yopilganda yuborilardi — ulanish qaytgani sezilmasdi).
    try {
      if (window.RemoteStorageBridge && window.RemoteStorageBridge.flush) {
        window.RemoteStorageBridge.flush();
      }
    } catch (e) {}
    setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  window.addEventListener('offline', showOffline);
  window.addEventListener('online', showBack);
  if (!navigator.onLine) showOffline();
})();
