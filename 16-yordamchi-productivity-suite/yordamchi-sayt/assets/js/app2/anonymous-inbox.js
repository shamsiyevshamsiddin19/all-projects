(function () {
  'use strict';

  var cleanup;

  App.view('tools_anonymous', {
    nav: 'tools',
    title: 'Anonim xabarlar',
    icon: 'message',
    render: function (page, params) {
      var thread = Number(params.chat) || 0;
      var selected = thread > 0;
      var publicUrl = 'https://y.wstore.uz/anonim.html';
      page.innerHTML = '<section class="anon-inbox' + (selected ? ' has-thread' : '') + '">' +
        '<header class="anon-top"><button class="icon-btn ghost" data-act="go" data-arg=\'' +
        App.arg({ v: selected ? 'tools_anonymous' : 'tools' }) + '\' aria-label="Orqaga">' +
        '<span data-icon="arrowLeft" data-icon-size="20"></span></button><h1>Anonim xabarlar</h1>' +
        '<a class="anon-link" href="' + publicUrl + '" target="_blank" rel="noopener">Ochiq sahifa</a>' +
        '<button type="button" class="anon-link" id="anon-pair" hidden>Telegramni ulash</button></header>' +
        '<p class="anon-status" id="anon-admin-status" role="status"></p>' +
        '<div class="anon-columns"><aside class="anon-threads" aria-label="Suhbatlar">' +
        '<div id="anon-threads-list"></div><button type="button" class="anon-more" id="anon-threads-more" hidden>Yana suhbatlar</button></aside>' +
        '<section class="anon-conversation">' +
        (selected ? '<div class="anon-chat-head">Anonim #' + thread + '</div>' +
          '<button type="button" class="anon-more" id="anon-history" hidden>Oldingi xabarlar</button>' +
          '<div class="anon-messages" id="anon-admin-messages" role="log" aria-label="Xabarlar"></div>' +
          '<form class="anon-compose" id="anon-reply"><label class="anon-sr" for="anon-reply-text">Javob</label>' +
          '<textarea id="anon-reply-text" rows="2" maxlength="3000" placeholder="Javob yozing…" required></textarea>' +
          '<button type="submit" class="btn">Yuborish</button></form>' :
          '<p class="anon-empty">Suhbatni tanlang</p>') +
        '</section></div></section>';

      var screen = page.querySelector('.anon-inbox');
      var status = screen.querySelector('#anon-admin-status');
      var pair = screen.querySelector('#anon-pair');
      var threadList = screen.querySelector('#anon-threads-list');
      var moreThreads = screen.querySelector('#anon-threads-more');
      var history = screen.querySelector('#anon-history');
      var messages = screen.querySelector('#anon-admin-messages');
      var reply = screen.querySelector('#anon-reply');
      var threads = [], items = [], olderThreads = null, olderMessages = null, refreshing = false;
      var requestId = null, previousDraft = null;
      var pollingError = '';
      var draft = reply && AnonChat.composer(reply, { own: 'outgoing', other: 'Anonim #' + thread });

      function renderChat(prepend, scroll) {
        AnonChat.renderMessages(messages, items, {
          own: 'outgoing', other: 'Anonim #' + thread, empty: 'Xabarlar yo‘q',
          showDelivery: true, prepend: prepend, scroll: scroll, onReply: draft.select,
          onQuote: showQuotedMessage, onRetry: retryDelivery
        });
      }

      async function showQuotedMessage(id) {
        while (olderMessages && screen.isConnected) {
          var before = olderMessages;
          await refresh(before, true);
          if (AnonChat.jumpTo(messages, id)) return;
          if (olderMessages === before) break;
        }
        status.textContent = 'Asl xabarni ochib bo‘lmadi.';
      }

      async function retryDelivery(id, button) {
        button.disabled = true;
        try {
          var result = await App.call('anon_retry', { thread: thread, message: id });
          if (result.offlineSaved) {
            status.textContent = 'Qayta yuborish navbatga qo‘yildi.';
            return;
          }
          if (!screen.isConnected) return;
          items = AnonChat.merge(items, result.messages);
          renderChat();
          status.textContent = 'Xabar qayta yuborilmoqda.';
        } catch (error) {
          status.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      }

      function renderThreads() {
        if (!threads.length) {
          threadList.innerHTML = '<p class="anon-empty">Hozircha suhbatlar yo‘q</p>';
          return;
        }
        threadList.innerHTML = threads.map(function (item) {
          return '<button class="anon-thread' + (Number(item.id) === thread ? ' is-selected' : '') +
            '" type="button" data-act="go" data-arg=\'' + App.arg({ v: 'tools_anonymous', p: { chat: item.id } }) + '\'>' +
            '<span class="anon-avatar" aria-hidden="true">#</span><span class="anon-thread-body"><strong>Anonim #' +
            App.esc(item.id) + '</strong><small>' + App.esc(item.preview) + '</small></span>' +
            '<span class="anon-thread-meta"><small>' + (item.channel === 'telegram' ? 'Telegram' : 'Sayt') + '</small>' +
            (item.unread ? '<span class="anon-unread">' + App.esc(item.unread) + '</span>' : '') +
            '</span></button>';
        }).join('');
      }

      async function refresh(before, isHistory) {
        if (refreshing || !screen.isConnected) return;
        refreshing = true;
        try {
          if (before && !isHistory) {
            var more = await App.call('anon_threads', null, { query: 'before=' + before });
            var seen = new Set(threads.map(function (item) { return item.id; }));
            threads = threads.concat(more.threads.filter(function (item) { return !seen.has(item.id); }));
            olderThreads = more.older;
          } else if (!before) {
            var result = await App.call('anon_threads');
            var top = new Set(result.threads.map(function (item) { return item.id; }));
            threads = result.threads.concat(threads.filter(function (item) { return !top.has(item.id); }));
            if (threads.length <= 50) olderThreads = result.older;
            pair.hidden = !result.bot_ready;
            pair.textContent = result.bot_paired ? 'Telegramni qayta ulash' : 'Telegramni ulash';
          }
          if (!screen.isConnected) return;
          renderThreads();
          moreThreads.hidden = !olderThreads;
          if (selected && (!before || isHistory)) {
            var chat = await App.call('anon_thread', null, {
              query: 'thread=' + thread + (before ? '&before=' + before : '')
            });
            if (!screen.isConnected) return;
            items = AnonChat.merge(items, chat.messages);
            if (before || items.length <= 50) olderMessages = chat.older;
            history.hidden = !olderMessages;
            renderChat(Boolean(before));
          }
          if (status.textContent === pollingError) status.textContent = '';
          pollingError = '';
        } catch (error) {
          pollingError = 'Suhbatlarni yangilab bo‘lmadi.';
          if (!status.textContent || !before) status.textContent = pollingError;
        } finally {
          refreshing = false;
        }
      }

      moreThreads.onclick = function () { refresh(olderThreads, false); };
      if (history) history.onclick = function () { refresh(olderMessages, true); };
      pair.onclick = async function () {
        pair.disabled = true;
        try {
          var result = await App.call('anon_pair', {});
          if (!result.url) throw new Error('Ulash uchun internetga ulaning.');
          if (!screen.isConnected) return;
          App.sheet('<p>Telegramda botni oching va <strong>Start</strong> tugmasini bosing. ' +
            'Ulanganidan keyin yangi anonim xabarlar botda ham ko‘rinadi.</p>' +
            '<a class="btn" href="' + App.esc(result.url) + '" target="_blank" rel="noopener">Telegramda ochish</a>',
            { title: 'Telegramni ulash' });
        } catch (error) {
          status.textContent = error.message;
        } finally {
          pair.disabled = false;
        }
      };

      if (reply) reply.onsubmit = async function (e) {
        e.preventDefault();
        var button = reply.querySelector('[type="submit"]');
        var textarea = reply.querySelector('textarea');
        var value = textarea.value.trim();
        if (!value || button.disabled) return;
        var quote = draft.current();
        var draftKey = JSON.stringify([value, quote]);
        if (draftKey !== previousDraft || !requestId) requestId = crypto.randomUUID();
        previousDraft = draftKey;
        button.disabled = true;
        try {
          var result = await App.call('anon_reply', { thread: thread, text: value, nonce: requestId, reply_to: quote });
          if (textarea.value.trim() === value && draft.current() === quote) {
            textarea.value = '';
            draft.clear(quote);
          }
          requestId = null;
          if (result.offlineSaved) {
            status.textContent = 'Javob navbatda. Internet tiklanganda yuboriladi.';
            return;
          }
          items = AnonChat.merge(items, result.messages);
          renderChat(false, true);
          status.textContent = '';
        } catch (error) {
          status.textContent = 'Javob yuborilmadi. ' + error.message;
        } finally {
          button.disabled = false;
        }
      };

      refresh();
      var clock = setInterval(function () { if (!document.hidden) refresh(); }, 6500);
      cleanup = function () { clearInterval(clock); };
    },
    leave: function () { if (cleanup) cleanup(); }
  });
})();
