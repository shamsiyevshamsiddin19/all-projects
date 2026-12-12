(function () {
  'use strict';

  var form = document.getElementById('anon-send');
  var textarea = document.getElementById('anon-text');
  var status = document.getElementById('anon-public-status');
  var log = document.getElementById('anon-public-messages');
  var history = document.getElementById('anon-public-history');
  var telegram = document.getElementById('anon-telegram-link');
  var messages = [], older = null, busy = false, requestId = null, lastText = null;

  async function request(action, body, before) {
    var response = await fetch('/api?action=' + action + (before ? '&before=' + before : ''), {
      cache: 'no-store',
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    var data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Serverga ulanib bo‘lmadi.');
    return data;
  }

  function paint(result, prepend, scroll) {
    messages = AnonChat.merge(messages, result.messages);
    if (prepend || messages.length <= 50) older = result.older;
    history.hidden = !older;
    AnonChat.renderMessages(log, messages, { own: 'incoming', empty: 'Suhbatni boshlash uchun xabar yuboring.', prepend: prepend, scroll: scroll });
    if (result.telegram_url) {
      telegram.href = result.telegram_url;
      telegram.hidden = false;
    }
  }

  async function refresh(before) {
    if (busy) return;
    busy = true;
    try {
      paint(await request('anon_public_chat', null, before), Boolean(before));
    } catch (error) {
      status.textContent = 'Suhbatni yuklab bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.';
    } finally {
      busy = false;
    }
  }

  history.onclick = function () { refresh(older); };
  var ready = refresh();
  form.onsubmit = async function (e) {
    e.preventDefault();
    var button = form.querySelector('button');
    var text = textarea.value.trim();
    if (!text || button.disabled) return;
    if (text !== lastText || !requestId) requestId = crypto.randomUUID();
    lastText = text;
    button.disabled = true;
    try {
      await ready;
      var result = await request('anon_public_send', { text: text, nonce: requestId });
      if (textarea.value.trim() === text) textarea.value = '';
      requestId = null;
      paint(result, false, true);
      status.textContent = 'Xabar yuborildi.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };

  setInterval(function () { if (!document.hidden) refresh(); }, 7500);
})();
