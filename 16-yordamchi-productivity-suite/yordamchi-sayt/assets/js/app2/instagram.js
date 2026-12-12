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

  function bindUserbot(panel) {
    var form = panel.querySelector('[data-ig-action-form]');
    var login = panel.querySelector('[data-ig-login-form]');
    var reconnect = panel.querySelector('[data-ig-reconnect]');
    var loginStatus = panel.querySelector('[data-ig-login-status]');
    var loginFields = login.querySelector('fieldset');
    var operation = form.elements.operation;
    var target = form.elements.target;
    var message = form.elements.message;
    var file = form.elements.file;
    var submit = form.querySelector('button');
    var status = panel.querySelector('[data-ig-userbot-status]');
    var result = panel.querySelector('[data-ig-userbot-result]');
    var preview = panel.querySelector('[data-ig-userbot-preview]');
    var maxBytes = 0, busy = false, username = '';
    var settings = {
      like: { target: 'Post yoki Reel havolasi', label: 'Layk qo‘yish', done: 'Layk qo‘yildi.' },
      follow: { target: 'Foydalanuvchi nomi', label: 'Kuzatish', done: 'Kuzatuv yoqildi yoki so‘rov yuborildi.' },
      dm: { target: 'Foydalanuvchi nomi', label: 'DM yuborish', done: 'Xabar yuborildi.' },
      story: { target: 'Story havolasi', label: 'Storyni ko‘rish', done: 'Story ko‘rildi deb belgilandi.' },
      publish: { label: 'Post joylash', done: 'Post joylandi.' }
    };

    function field(input, visible, required) {
      input.closest('label').hidden = !visible;
      input.disabled = !visible;
      input.required = visible && required;
    }

    function closeLogin() {
      login.reset();
      field(login.elements.code, false, false);
      loginStatus.textContent = '';
      login.hidden = true;
    }

    reconnect.onclick = function () {
      if (busy || loginFields.disabled) return;
      if (login.hidden) {
        login.hidden = false;
        login.elements.username.focus();
        reconnect.textContent = 'Bekor qilish';
      } else {
        closeLogin();
        reconnect.textContent = 'Qayta ulash';
      }
    };

    login.onsubmit = function (event) {
      event.preventDefault();
      if (loginFields.disabled || busy || login.hidden) return;
      var payload = new FormData(login);
      loginFields.disabled = true;
      loginStatus.textContent = 'Instagram javobi kutilmoqda…';
      var focusCode = false;
      App.callForm('instagram_userbot_connect', payload, { label: 'Instagram’ga kirish', retries: 1 })
        .then(function (data) {
          if (!login.isConnected) return;
          if (data.verification_required) {
            field(login.elements.code, true, true);
            login.elements.code.value = '';
            loginStatus.textContent = 'Instagram ikki bosqichli tasdiqlash kodini so‘radi.';
            focusCode = true;
            return;
          }
          if (!data.connected) throw new Error('Instagram kirishni tasdiqlamadi.');
          closeLogin();
          reconnect.hidden = false;
          reconnect.textContent = 'Qayta ulash';
          username = data.username;
          status.textContent = '@' + username;
          form.hidden = false;
        }).catch(function (error) {
          login.elements.password.value = '';
          login.elements.code.value = '';
          loginStatus.textContent = error.message;
        }).finally(function () {
          loginFields.disabled = false;
          if (focusCode) login.elements.code.focus();
        });
    };
    field(login.elements.code, false, false);

    function update() {
      var kind = operation.value, current = settings[kind];
      var link = kind === 'like' || kind === 'story';
      field(target, !!current.target, true);
      target.type = link ? 'url' : 'text';
      target.placeholder = link ? 'https://www.instagram.com/…' : '@username';
      form.querySelector('[data-ig-target-label]').textContent = current.target || '';
      field(message, kind === 'dm' || kind === 'publish', kind === 'dm');
      message.maxLength = kind === 'publish' ? 2200 : 1000;
      form.querySelector('[data-ig-message-label]').textContent = kind === 'publish' ? 'Post izohi' : 'Xabar';
      field(file, kind === 'publish', true);
      submit.textContent = current.label;
    }

    operation.onchange = function () {
      target.value = '';
      message.value = '';
      file.value = '';
      result.textContent = '';
      preview.replaceChildren();
      update();
    };

    form.onsubmit = function (event) {
      event.preventDefault();
      if (busy || loginFields.disabled || form.hidden) return;
      var kind = operation.value, current = settings[kind], upload = file.files[0];
      if (upload && upload.size > maxBytes) {
        result.textContent = 'Fayl 40 MB dan katta.';
        return;
      }
      var payload = new FormData(form);
      var confirmedUsername = username;
      payload.set('expected_username', confirmedUsername);
      var account = confirmedUsername ? '@' + confirmedUsername : 'Shaxsiy akkaunt';
      var description = [account, upload ? upload.name : target.value.trim(), message.disabled ? '' : message.value.trim()]
        .filter(Boolean).join('\n');
      App.confirm(description, function () {
        if (busy || loginFields.disabled || !form.isConnected) return;
        if (username !== confirmedUsername) {
          result.textContent = 'Instagram akkaunti o‘zgardi. Amalni qayta tasdiqlang.';
          return;
        }
        busy = true;
        form.querySelector('fieldset').disabled = true;
        preview.replaceChildren();
        result.textContent = 'Instagram javobi kutilmoqda…';
        App.callForm('instagram_userbot_action', payload, { label: current.label, retries: 1 }).then(function (data) {
          if (!form.isConnected) return;
          if (!data.success) throw new Error('Instagram amali tasdiqlanmadi.');
          result.textContent = current.done;
          if (kind === 'dm') message.value = '';
          if (kind === 'publish') {
            file.value = '';
            message.value = '';
          }
          if (data.story_url) {
            var media = document.createElement(data.video ? 'video' : 'img');
            if (data.video) {
              media.controls = true;
              media.playsInline = true;
            } else {
              media.alt = 'Instagram story';
              media.referrerPolicy = 'no-referrer';
            }
            media.src = data.story_url;
            media.onerror = function () { result.textContent = 'Story mediasini ochib bo‘lmadi.'; };
            preview.appendChild(media);
          }
          if (data.post_url) {
            var link = document.createElement('a');
            link.href = data.post_url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'Postni Instagram’da ochish';
            preview.appendChild(link);
          }
        }).catch(function (error) {
          result.textContent = error.message + ' Takrorlashdan oldin Instagram’ni tekshiring.';
        }).finally(function () {
          busy = false;
          form.querySelector('fieldset').disabled = false;
        });
      }, { title: current.label, yes: 'Tasdiqlash' });
    };

    update();
    App.call('instagram_userbot_status').then(function (data) {
      if (!panel.isConnected) return;
      if (typeof data.configured !== 'boolean') throw new Error('Shaxsiy akkaunt holatini tekshirib bo‘lmadi.');
      maxBytes = data.max_upload_bytes;
      if (!data.configured) {
        login.hidden = !data.login_available;
        status.textContent = data.issue || (data.login_available ? '' : 'Instagram kirishi serverda sozlanmagan.');
        return;
      }
      username = data.username || '';
      status.textContent = username ? '@' + username : 'Shaxsiy akkaunt';
      form.hidden = false;
      reconnect.hidden = !data.login_available;
    }).catch(function (error) { status.textContent = error.message; });
  }

  App.view('manage/instagram-userbot', {
    nav: 'manage',
    render: function (page) {
      page.innerHTML = '<header class="topbar"><h1>Instagram Userbot</h1></header>';
      if (!window.Auth || !Auth.isAdmin()) return;

      page.innerHTML += '<button type="button" class="btn sec" data-act="go" data-arg=\'' +
        App.arg({ v: 'manage' }) + '\'>Orqaga</button>' +
        '<section class="ig-userbot"><h2>Shaxsiy akkaunt</h2>' +
        '<p data-ig-userbot-status role="status">Sessiya tekshirilmoqda…</p>' +
        '<button type="button" class="btn sec" data-ig-reconnect hidden>Qayta ulash</button>' +
        '<form data-ig-login-form method="post" hidden><fieldset>' +
        '<label class="field"><span>Instagram foydalanuvchi nomi</span><input class="input" name="username" required maxlength="31" autocomplete="username" autocapitalize="none"></label>' +
        '<label class="field"><span>Instagram paroli</span><input class="input" name="password" type="password" required maxlength="256" autocomplete="current-password"></label>' +
        '<label class="field" hidden><span>Ikki bosqichli tasdiqlash kodi</span><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}"></label>' +
        '<button type="submit" class="btn">Instagram’ga kirish</button></fieldset>' +
        '<p data-ig-login-status role="status"></p></form>' +
        '<form data-ig-action-form hidden><fieldset><label class="field"><span>Amal</span>' +
        '<select name="operation" class="input"><option value="like">Layk qo‘yish</option>' +
        '<option value="follow">Kuzatish</option><option value="dm">DM yuborish</option>' +
        '<option value="story">Storyni ko‘rish</option><option value="publish">Post joylash</option></select></label>' +
        '<label class="field"><span data-ig-target-label></span><input class="input" name="target" maxlength="512" autocomplete="off"></label>' +
        '<label class="field"><span data-ig-message-label></span><textarea class="textarea" name="message" rows="3"></textarea></label>' +
        '<label class="field"><span>Media (JPG yoki MP4, 40 MB gacha)</span>' +
        '<input class="input" name="file" type="file" accept=".jpg,.jpeg,.mp4"></label>' +
        '<button type="submit" class="btn"></button></fieldset></form>' +
        '<p data-ig-userbot-result role="status"></p><div data-ig-userbot-preview></div></section>' +
        '<div class="ig-manage">' +
        '<section class="ig-inbox"><div class="ig-heading"><h2>Meta xabarlari</h2>' +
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
      bindUserbot(page.querySelector('.ig-userbot'));
      load();
    }
  });
})();
