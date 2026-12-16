(function () {
  'use strict';

  App.view('manage/instagram-userbot', {
    nav: 'manage',
    render: function (page, params) {
      params = params || {};
      var detail = Boolean(params.post);
      var back = detail ? { v: 'manage/instagram-userbot', p: { section: params.section || 'library' } } : { v: 'manage' };
      page.innerHTML = '<header class="topbar ig-topbar"><button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
        App.arg(back) + '\' aria-label="Orqaga">&lt;</button><h1>' + (detail ? 'Instagram nashri' : 'Instagram') + '</h1>' +
        (detail ? '' : '<div class="ig-head-right" data-ig-topbar-slot></div>') + '</header>';
      if (!window.Auth || !Auth.isAdmin()) return;

      var studio = document.createElement('section');
      studio.className = detail ? 'ig-studio ig-post-page' : 'ig-studio';
      page.appendChild(studio);
      if (detail) App.instagramDetail(studio, params.post, params.account);
      else App.instagramContent(studio, params.section);
    }
  });
})();
