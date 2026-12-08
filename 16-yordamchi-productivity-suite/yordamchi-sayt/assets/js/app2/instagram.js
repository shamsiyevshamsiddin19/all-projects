(function () {
  'use strict';

  function dateLabel(value) {
    var time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toLocaleString('uz-UZ') : '';
  }

  function displayMessages(panel, rows) {
    panel.innerHTML = rows.length ? '<ul class="ig-messages">' + rows.slice().reverse().map(function (row) {
      return '<li><strong>' + App.esc(row.sender) + '</strong> <small>' +
        App.esc(dateLabel(row.created_time)) + '</small><p>' +
        App.esc(row.text || 'Matnsiz xabar') + '</p></li>';
    }).join('') + '</ul>' : '<p>Matnli xabarlar topilmadi.</p>';
  }

  function suggestReply(message) {
    var text = String(message || '').trim().toLowerCase();
    if (/^(salom|assalomu alaykum)[!. ]*$/.test(text)) {
      return 'Va alaykum assalom! Sizga qanday yordam bera olaman?';
    }
    if (/^(rahmat|katta rahmat)[!. ]*$/.test(text)) {
      return 'Arzimaydi! Yana savol bo‘lsa, yozishingiz mumkin.';
    }
    return '';
  }

  App.view('manage/instagram-userbot', {
    nav: 'manage',
    render: function (page) {
      page.innerHTML = '<header class="topbar"><h1>Instagram Userbot</h1></header>';
      if (!window.Auth || !Auth.isAdmin()) return;

      page.innerHTML += '<button type="button" class="btn sec" data-act="go" data-arg=\'' +
        App.arg({ v: 'manage' }) + '\'>Orqaga</button>' +
        '<div class="ig-manage">' +
        '<section class="ig-inbox"><div class="ig-heading"><h2>Xabarlar</h2>' +
        '<button type="button" class="btn sec" data-ig-refresh>Yangilash</button></div>' +
        '<div data-ig-status role="status"></div><div data-ig-inbox></div></section>' +
        '<section data-ig-thread hidden><h2 data-ig-person>Suhbat</h2><div data-ig-messages role="status"></div>' +
        '<div data-ig-draft-panel hidden><label class="field"><span>Javob qoralamasi</span>' +
        '<textarea class="textarea" rows="4" maxlength="1000" data-ig-draft></textarea></label>' +
        '<div class="ig-actions"><button type="button" class="btn sec" data-ig-copy>Nusxa olish</button>' +
        '<button type="button" class="btn" data-ig-send disabled>Ko‘rib chiqib yuborish</button></div>' +
        '<p data-ig-send-status role="status"></p></div></section></div>';

      var status = page.querySelector('[data-ig-status]');
      var refresh = page.querySelector('[data-ig-refresh]');
      var inbox = page.querySelector('[data-ig-inbox]');
      var thread = page.querySelector('[data-ig-thread]');
      var messages = page.querySelector('[data-ig-messages]');
      var draftPanel = page.querySelector('[data-ig-draft-panel]');
      var draft = page.querySelector('[data-ig-draft]');
      var send = page.querySelector('[data-ig-send]');
      var sendStatus = page.querySelector('[data-ig-send-status]');
      var drafts = new Map();
      var sequence = 0, selected = null, inbound = '', sending = false;

      function updateSend() {
        send.disabled = sending || !inbound || !draft.value.trim() ||
          !!(window.YordamchiBridge && !window.YordamchiInstagramReply);
      }

      draft.oninput = function () {
        if (selected) drafts.set(selected.dataset.id, draft.value);
        updateSend();
      };

      function sendNow(button, inboundId, text) {
        if (sending || button !== selected || inboundId !== inbound) return;
        var selection = sequence;
        sending = true;
        updateSend();
        sendStatus.textContent = 'Instagram’ga yuborilmoqda…';
        App.call('instagram_reply_ticket', null, {
          query: 'id=' + encodeURIComponent(button.dataset.id) + '&inbound=' + encodeURIComponent(inboundId)
        }).then(function (result) {
          if (!thread.isConnected || sequence !== selection) return;
          return App.call('instagram_reply', { ticket: result.ticket, text: text }, { timeout: 14000 });
        }).then(function (result) {
          if (!thread.isConnected || sequence !== selection || !result) return;
          if (!result.sent) throw new Error('Yuborish tasdiqlanmadi. Suhbatni yangilang.');
          drafts.delete(button.dataset.id);
          draft.value = '';
          inbound = '';
          sendStatus.textContent = 'Javob yuborildi.';
          App.toast('Javob yuborildi');
          selectConversation(button);
        }).catch(function (error) {
          if (thread.isConnected && sequence === selection) sendStatus.textContent = error.message;
        }).finally(function () {
          sending = false;
          updateSend();
        });
      }

      send.onclick = function () {
        var text = draft.value.trim();
        if (!selected || !inbound || !text || send.disabled) return;
        var button = selected, inboundId = inbound;
        App.confirm(button.dataset.name + ' — ' + text, function () {
          sendNow(button, inboundId, text);
        }, { title: 'Instagram javobini tasdiqlang', yes: 'Yuborish' });
      };

      function selectConversation(button) {
        var request = ++sequence;
        selected = button;
        inbound = '';
        sendStatus.textContent = '';
        updateSend();
        Array.from(inbox.querySelectorAll('button')).forEach(function (item) {
          item.setAttribute('aria-pressed', String(item === button));
        });
        thread.hidden = false;
        draftPanel.hidden = true;
        thread.querySelector('[data-ig-person]').textContent = button.dataset.name;
        messages.textContent = 'Xabarlar yuklanmoqda…';
        draft.value = '';
        App.call('instagram_messages', null, { query: 'id=' + encodeURIComponent(button.dataset.id) })
          .then(function (result) {
            if (!thread.isConnected || request !== sequence) return;
            var rows = result.messages || [];
            displayMessages(messages, rows);
            inbound = result.reply_to || '';
            draft.value = drafts.has(button.dataset.id) ? drafts.get(button.dataset.id)
              : (rows.length && rows[0].incoming ? suggestReply(rows[0].text) : '');
            draftPanel.hidden = false;
            sendStatus.textContent = window.YordamchiBridge && !window.YordamchiInstagramReply
              ? 'Ilovada javob yuborish uchun yangi Android versiyasi kerak.'
              : (inbound ? '' : 'Yuborish uchun javobsiz kiruvchi xabar 24 soat ichida kelgan bo‘lishi kerak.');
            updateSend();
            if (matchMedia('(max-width: 680px)').matches) thread.scrollIntoView({ block: 'start' });
          }).catch(function (error) {
            if (thread.isConnected && request === sequence) messages.textContent = error.message;
          });
      }

      function load() {
        if (refresh.disabled) return;
        sequence++;
        selected = null;
        inbound = '';
        updateSend();
        refresh.disabled = true;
        thread.hidden = true;
        inbox.replaceChildren();
        status.textContent = 'Ulanish tekshirilmoqda…';
        App.call('instagram_overview').then(function (result) {
          if (!inbox.isConnected) return;
          if (!result.configured) {
            status.textContent = 'Instagram akkaunti hali ulanmagan. Business yoki Creator akkauntini Meta orqali ulang.';
            return;
          }
          status.textContent = result.username ? '@' + result.username : 'Instagram ulandi';
          if (!result.conversations.length) inbox.textContent = 'Meta hozircha suhbat qaytarmadi. Boshqa akkauntdan kiruvchi xabar kelgach, ro‘yxatni yangilang.';
          result.conversations.forEach(function (item) {
            var row = document.createElement('button');
            row.type = 'button';
            row.className = 'list-row ig-conversation';
            row.dataset.id = item.id;
            row.dataset.name = item.username;
            row.setAttribute('aria-pressed', 'false');
            row.innerHTML = '<span class="li-main"><span class="li-title">' + App.esc(item.username) +
              '</span><span class="li-sub">' + App.esc(dateLabel(item.updated_time)) + '</span></span>';
            row.onclick = function () { selectConversation(row); };
            inbox.appendChild(row);
          });
        }).catch(function (error) {
          if (status.isConnected) status.textContent = error.message;
        }).finally(function () { if (refresh.isConnected) refresh.disabled = false; });
      }

      page.querySelector('[data-ig-copy]').onclick = function () {
        if (!draft.value.trim()) { draft.focus(); return; }
        if (!navigator.clipboard) { draft.select(); return; }
        navigator.clipboard.writeText(draft.value).then(function () {
          App.toast('Qoralama nusxalandi');
        }).catch(function () { draft.select(); });
      };
      refresh.onclick = load;
      load();
    }
  });
})();
