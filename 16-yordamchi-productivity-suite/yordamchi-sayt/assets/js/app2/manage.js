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

  function resource(label, available, total) {
    var known = Number.isFinite(available) && Number.isFinite(total) && total > 0;
    var used = known ? Math.round(100 * (total - available) / total) : 0;
    return '<div class="server-resource"><span>' + label + '</span><strong>' +
      gb(available) + ' / ' + gb(total) + ' bo‘sh</strong>' +
      (known ? '<progress aria-label="' + label + ' bandligi" value="' + used + '" max="100"></progress>' : '') + '</div>';
  }

  function serverCard(data) {
    var name = App.esc(data.name);
    if (data.state !== 'online') {
      return '<article class="server-card"><h2>' + name + '</h2><p role="status">' +
        (data.state === 'checking' ? 'Holat tekshirilmoqda…' : 'Server javob bermadi') + '</p></article>';
    }
    var units = data.services.map(function (service) {
      return '<li><span><strong>' + App.esc(service.name) + '</strong><small>' +
        App.esc(service.id) + '</small></span><span>' + App.esc(states[service.state] || 'Noma’lum') +
        (Number.isFinite(service.memory) ? '<small>' + Math.round(service.memory / 1048576) + ' MB</small>' : '') +
        '</span></li>';
    }).join('');
    var checked = new Date(data.checked_at * 1000).toLocaleTimeString('uz-UZ');
    return '<article class="server-card"><header><h2>' + name + '</h2><small>Ishlayapti · ' + App.esc(checked) + '</small></header>' +
      '<div class="server-resources">' + resource('RAM', data.memory_available, data.memory_total) +
      resource('Disk', data.disk_available, data.disk_total) + '</div>' +
      '<p>' + App.esc(data.cpu_count) + ' vCPU · Yuklama ' + App.esc(data.load) +
      ' · Swap ' + gb(data.swap_used) + ' · ' + Math.floor(data.uptime / 86400) + ' kun ishlagan</p>' +
      '<h3>Xizmatlar (' + data.services.length + ')</h3>' +
      (units ? '<ul class="server-units">' + units + '</ul>' : '<p>Faol xizmat topilmadi.</p>') + '</article>';
  }

  App.view('manage', {
    nav: 'manage',
    render: function (page, params) {
      clearTimeout(refreshTimer);
      var servers = params.section === 'servers';
      page.innerHTML = '<header class="topbar" style="margin:-16px 0 12px"><h1>' +
        (servers ? 'Serverlar' : 'Manage') + '</h1></header>';
      if (!window.Auth || !Auth.isAdmin()) return;
      if (!servers) {
        page.innerHTML += '<div>' +
          '<button class="list-row" data-act="go" data-arg=\'' +
            App.arg({ v: 'manage', p: { section: 'servers' } }) +
            '\'><span class="letter-icon letter-icon-server" aria-hidden="true">S</span>' +
            '<span class="li-main"><span class="li-title">Serverlar</span><span class="li-sub">Resurslar va xizmatlarning jonli holati</span></span>' +
            '<span class="li-chev" data-icon="arrowLeft" style="transform:rotate(180deg)"></span></button>' +
          '<button class="list-row" data-act="go" data-arg=\'' +
            App.arg({ v: 'manage/telegram-userbot' }) +
            '\'><span class="letter-icon letter-icon-server" aria-hidden="true">U</span>' +
            '<span class="li-main"><span class="li-title">Telegram Userbot</span><span class="li-sub">Akkauntlar, suhbatlar va AI avto-rejimlari</span></span>' +
            '<span class="li-chev" data-icon="arrowLeft" style="transform:rotate(180deg)"></span></button>' +
          '<button class="list-row" data-act="go" data-arg=\'' +
            App.arg({ v: 'manage/telegram-cleaner' }) +
            '\'><span class="letter-icon letter-icon-server" aria-hidden="true">TG</span>' +
            '<span class="li-main"><span class="li-title">Telegram bot</span><span class="li-sub">Guruh va kanal xizmat xabarlarini tozalash</span></span>' +
            '<span class="li-chev" data-icon="arrowLeft" style="transform:rotate(180deg)"></span></button>' +
          '<button class="list-row" data-act="go" data-arg=\'' +
            App.arg({ v: 'manage/instagram-userbot' }) +
            '\'><span class="letter-icon letter-icon-server" aria-hidden="true">IG</span>' +
            '<span class="li-main"><span class="li-title">Instagram Userbot</span><span class="li-sub">Xabarlar va javob qoralamalari</span></span>' +
            '<span class="li-chev" data-icon="arrowLeft" style="transform:rotate(180deg)"></span></button>' +
          '</div>';
        App.icons(page);
        return;
      }

      page.innerHTML += '<button type="button" class="btn sec" data-act="go" data-arg=\'' +
        App.arg({ v: 'manage' }) + '\'>Orqaga</button>' +
        '<section class="server-grid" id="manage-server-status"><p>Holat tekshirilmoqda…</p></section>';
      var status = page.querySelector('#manage-server-status');

      function refresh() {
        App.call('server_status').then(function (data) {
          if (status.isConnected) status.innerHTML = (data.servers || [data]).map(serverCard).join('');
        }).catch(function () {
          if (status.isConnected) status.textContent = 'Server holatini olib bo‘lmadi. Qayta tekshiriladi.';
        }).finally(function () {
          if (status.isConnected) refreshTimer = setTimeout(refresh, 3000);
        });
      }
      refresh();
    },
    leave: function () { clearTimeout(refreshTimer); }
  });
})();
