(function () {
  'use strict';

  var refreshTimer;
  var states = {
    active: 'Ishlayapti', inactive: 'To‘xtagan', failed: 'Xato',
    activating: 'Ishga tushmoqda', deactivating: 'To‘xtatilmoqda'
  };

  function gb(bytes) {
    return Number.isFinite(bytes) ? (bytes / 1073741824).toFixed(2) + ' GB' : '—';
  }

  function statusHtml(data) {
    return '<h2>' + App.esc(data.name) + '</h2>' +
      '<p>RAM: ' + gb(data.memory_available) + ' / ' + gb(data.memory_total) + ' mavjud</p>' +
      '<p>Disk: ' + gb(data.disk_available) + ' / ' + gb(data.disk_total) + ' bo‘sh</p>' +
      '<p>Yuklama: ' + App.esc(data.load) + '</p><ul>' +
      data.services.map(function (service) {
        return '<li>' + App.esc(service.name) + ' · ' +
          App.esc(states[service.state] || 'Holat noma’lum') + '</li>';
      }).join('') + '</ul>';
  }

  App.view('manage', {
    nav: 'manage',
    render: function (page, params) {
      clearTimeout(refreshTimer);
      var servers = params.section === 'servers';
      page.innerHTML = '<header class="topbar" style="margin:-16px -15px 12px"><h1>' +
        (servers ? 'Serverlar' : 'Manage') + '</h1></header>';
      if (!window.Auth || !Auth.isAdmin()) return;
      if (!servers) {
        page.innerHTML += '<button class="list-row" data-act="go" data-arg=\'' +
          App.arg({ v: 'manage', p: { section: 'servers' } }) +
          '\'><img class="li-ic" src="assets/img/manage/server.webp" width="52" height="52" alt="" style="width:52px;height:52px;object-fit:cover">' +
          '<span class="li-main"><span class="li-title">Serverlar</span><span class="li-sub">Resurslar va xizmatlarning jonli holati</span></span>' +
          '<span class="li-chev" data-icon="arrowLeft" style="transform:rotate(180deg)"></span></button>';
        App.icons(page);
        return;
      }

      page.innerHTML += '<button type="button" class="btn sec" data-act="go" data-arg=\'' +
        App.arg({ v: 'manage' }) + '\'>Orqaga</button>' +
        '<section id="manage-server-status"><p>Holat tekshirilmoqda…</p></section>';
      var status = page.querySelector('#manage-server-status');

      function refresh() {
        App.call('server_status').then(function (data) {
          if (status.isConnected) status.innerHTML = statusHtml(data);
        }).catch(function () {
          if (status.isConnected) status.textContent = 'Server holatini olib bo‘lmadi. Qayta tekshiriladi.';
        }).finally(function () {
          if (status.isConnected) refreshTimer = setTimeout(refresh, 15000);
        });
      }
      refresh();
    },
    leave: function () { clearTimeout(refreshTimer); }
  });
})();
