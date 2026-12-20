(function () {
  'use strict';

  var focusEvents;

  function icon(name) {
    return '<span data-icon="' + name + '" data-icon-size="18" aria-hidden="true"></span>';
  }

  function botLinks(root, username) {
    var links = root.querySelector('.tg-cleaner-links');
    if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) {
      links.hidden = true;
      return;
    }
    var url = 'https://t.me/' + username;
    root.querySelector('.tg-cleaner-handle').textContent = '@' + username;
    links.querySelector('[data-open]').href = url;
    links.querySelector('[data-group]').href = url + '?startgroup&admin=delete_messages';
    links.querySelector('[data-channel]').href = url + '?startchannel&admin=delete_messages+post_messages';
    links.hidden = false;
  }

  function renderChat(chat) {
    var active = chat.enabled && chat.can_delete;
    var status = active ? 'Faol' : chat.can_delete ? 'O‘chiq' : 'Ruxsat kerak';
    var kind = chat.kind === 'channel' ? 'Kanal' : 'Guruh';
    return '<article class="tg-cleaner-chat" data-chat="' + App.esc(chat.chat_id) + '">' +
      '<span class="tg-cleaner-chat-icon">' + icon(chat.kind === 'channel' ? 'volume' : 'message') + '</span>' +
      '<div class="tg-cleaner-chat-info"><h3>' + App.esc(chat.title) + '</h3><p>' + kind + ' · ' +
      App.esc(String(chat.deleted_count)) + ' ta xizmat xabari o‘chirildi</p>' +
      (chat.last_event ? '<p>Oxirgisi — ' + App.esc(chat.last_event) + '</p>' : '') +
      (chat.last_error ? '<p class="tg-cleaner-error">' + App.esc(chat.last_error) + '</p>' : '') + '</div>' +
      '<div class="tg-cleaner-chat-action"><span class="tg-cleaner-state' + (active ? ' is-active' : '') + '">' + status + '</span>' +
      '<button type="button" class="btn ' + (chat.enabled ? 'ghost' : 'primary') + '" data-toggle="' +
      (chat.enabled ? '0' : '1') + '">' + (chat.enabled ? 'To‘xtatish' : 'Faollashtirish') + '</button></div></article>';
  }

  function activateMiniApp() {
    var sdk = document.querySelector('script[data-tg-cleaner-sdk]');
    function ready() {
      var app = window.Telegram && window.Telegram.WebApp;
      if (app) { app.ready(); app.expand(); }
    }
    if (sdk) { ready(); return; }
    sdk = document.createElement('script');
    sdk.dataset.tgCleanerSdk = '1';
    sdk.src = 'https://telegram.org/js/telegram-web-app.js?65';
    sdk.onload = ready;
    document.head.append(sdk);
  }

  var launch = new URLSearchParams(location.search);
  if (launch.get('v') === 'manage/telegram-cleaner' && launch.get('tg') === '1') activateMiniApp();

  App.view('manage/telegram-cleaner', {
    nav: 'manage',
    render: function (page, params) {
      if (!window.Auth || !Auth.isAdmin()) return;
      var mini = params.tg === '1';
      if (mini) activateMiniApp();
      if (params.panel === 'posts') {
        window.TelegramSchedule.render(page, params);
        return;
      }
      page.innerHTML =
        '<section class="tg-cleaner' + (mini ? ' is-mini' : '') + '">' +
        '<header class="topbar tg-cleaner-head">' +
        (mini ? '' : '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
          App.arg({ v: 'manage' }) + '\' aria-label="Manage sahifasiga qaytish">' + icon('arrowLeft') + '</button>') +
        '<div><h1>Telegram bot</h1><span class="tg-cleaner-handle muted"></span></div>' +
        '<button type="button" class="icon-btn ghost" data-reload aria-label="Yangilash" title="Yangilash">' + icon('refresh') + '</button></header>' +
        '<div class="tg-cleaner-body">' +
        '<button class="list-row tg-schedule-entry" data-act="go" data-arg=\'' +
          App.arg({ v: 'manage/telegram-cleaner', p: { panel: 'posts', tg: params.tg } }) +
        '\'>' + icon('calendar') + '<span class="li-main"><span class="li-title">Kanal postlarini rejalash</span>' +
        '<span class="li-sub">Matn, rasm va video albomlar</span></span></button>' +
        '<section class="tg-cleaner-panel"><h2>Xizmat xabarlarini tozalash</h2>' +
        '<p>Bot rasm yoki nom o‘zgarishi, a’zolar kirishi va chiqishi kabi Telegram xizmat xabarlarini avtomatik o‘chiradi.</p>' +
        '<div class="tg-cleaner-links" hidden>' +
        '<a class="btn primary" data-group target="_blank" rel="noopener">' + icon('plus') + 'Guruhga qo‘shish</a>' +
        '<a class="btn ghost" data-channel target="_blank" rel="noopener">' + icon('plus') + 'Kanalga qo‘shish</a>' +
        '<a class="btn ghost" data-open target="_blank" rel="noopener">Botni ochish</a>' +
        '</div><p class="tg-cleaner-help">Telegramda botga «Xabarlarni o‘chirish» administrator huquqini bering. Egasi qo‘shgan chat avtomatik faollashadi. Qolgan chatlarni shu yerda yoqishingiz mumkin.</p></section>' +
        '<section class="tg-cleaner-panel"><h2>Guruhlar va kanallar</h2>' +
        '<div class="tg-cleaner-chats"></div><p class="tg-cleaner-status" role="status">Yuklanmoqda…</p>' +
        '<details class="tg-cleaner-connect"><summary>Oldin qo‘shilgan chatni ulash</summary>' +
        '<form><label for="tg-cleaner-id">Kanal @username yoki chat ID</label><div>' +
        '<input id="tg-cleaner-id" name="chat_id" type="text" maxlength="33" placeholder="@kanal yoki −100…" required autocomplete="off" autocapitalize="none" spellcheck="false">' +
        '<button class="btn ghost" type="submit">Ulash</button></div></form></details></section></div></section>';
      var root = page.querySelector('.tg-cleaner');
      var status = root.querySelector('.tg-cleaner-status');
      var chats = root.querySelector('.tg-cleaner-chats');
      var reload = root.querySelector('[data-reload]');
      var connect = root.querySelector('form');
      var busy = false;

      function paint(result) {
        if (!root.isConnected) return;
        if (!Array.isArray(result.chats)) throw new Error('Chatlar ro‘yxati kelmadi.');
        botLinks(root, result.username || '');
        chats.innerHTML = result.chats.map(renderChat).join('');
        status.textContent = result.chats.length ? '' : 'Hali guruh yoki kanal ulanmagan.';
        App.icons(chats);
      }

      async function request(action, values) {
        if (busy) return false;
        busy = true;
        reload.disabled = true;
        try {
          if (!values) {
            paint(await App.call(action));
          } else {
            var formData = new FormData();
            Object.keys(values).forEach(function (key) { formData.set(key, values[key]); });
            status.textContent = 'Saqlanmoqda…';
            paint(await App.callForm(action, formData, { showProgress: false, retries: 1 }));
          }
          return true;
        } catch (error) {
          if (root.isConnected) status.textContent = error.message;
          return false;
        } finally {
          busy = false;
          reload.disabled = false;
        }
      }

      reload.onclick = function () { request('telegram_cleaner_list'); };
      focusEvents = new AbortController();
      window.addEventListener('focus', reload.onclick, { signal: focusEvents.signal });
      chats.onclick = async function (event) {
        var button = event.target.closest('[data-toggle]');
        if (!button || busy) return;
        button.disabled = true;
        try {
          await request('telegram_cleaner_toggle', {
            chat_id: button.closest('[data-chat]').dataset.chat, enabled: button.dataset.toggle
          });
        } finally {
          button.disabled = false;
        }
      };
      connect.onsubmit = async function (event) {
        event.preventDefault();
        var submit = connect.querySelector('[type=submit]');
        submit.disabled = true;
        try {
          if (await request('telegram_cleaner_connect', { chat_id: connect.elements.chat_id.value })) {
            connect.reset();
            connect.closest('details').open = false;
          }
        } finally {
          submit.disabled = false;
        }
      };
      if (mini) {
        root.querySelector('.tg-cleaner-links').addEventListener('click', function (event) {
          var link = event.target.closest('a[href]');
          var app = window.Telegram && window.Telegram.WebApp;
          if (link && app && app.initData) { event.preventDefault(); app.openTelegramLink(link.href); }
        });
      }
      request('telegram_cleaner_list');
    },
    leave: function () { if (focusEvents) focusEvents.abort(); }
  });
})();
