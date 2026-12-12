(function (root) {
  'use strict';

  var formatter = new Intl.DateTimeFormat('uz-UZ', { dateStyle: 'short', timeStyle: 'short' });
  var statuses = { pending: 'Telegramga yuborilmoqda', sent: 'Telegramga yuborildi', failed: 'Telegramga yetkazilmadi' };

  function date(value) {
    var time = new Date(value);
    return Number.isNaN(time.getTime()) ? '' : formatter.format(time);
  }

  function button(label, className, handler) {
    var element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.textContent = label;
    element.addEventListener('click', handler);
    return element;
  }

  function author(message, options) {
    return message.direction === options.own ? 'Siz' : options.other;
  }

  function excerpt(value) {
    var text = value.replace(/\s+/g, ' ').trim();
    return text.length > 170 ? text.slice(0, 170) + '…' : text;
  }

  function jumpTo(container, id) {
    var bubble = container.querySelector('[data-message-id="' + Number(id) + '"]');
    if (!bubble) return false;
    bubble.scrollIntoView({ block: 'center' });
    bubble.classList.remove('anon-highlight');
    void bubble.offsetWidth;
    bubble.classList.add('anon-highlight');
    return true;
  }

  function composer(form, options) {
    var selected = null;
    var row = document.createElement('div');
    row.className = 'anon-draft-quote';
    row.hidden = true;
    var content = document.createElement('div');
    var name = document.createElement('strong');
    var body = document.createElement('p');
    content.append(name, body);
    var dismiss = button('×', 'anon-dismiss', function () { set(null); });
    dismiss.setAttribute('aria-label', 'Javob tanlovini bekor qilish');
    row.append(content, dismiss);
    form.before(row);

    function set(message) {
      selected = message;
      row.hidden = !message;
      if (!message) return;
      name.textContent = author(message, options) + ' · Javob';
      body.textContent = excerpt(message.body);
      form.querySelector('textarea').focus({ preventScroll: true });
    }

    return {
      select: set,
      current: function () { return selected ? selected.id : null; },
      clear: function (sent) { if (selected && selected.id === sent) set(null); }
    };
  }

  function enableSwipeReply(bubble, onReply) {
    var start = null;
    bubble.classList.add('anon-swipeable');
    bubble.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'touch' || !event.isPrimary || event.target.closest('button')) return;
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    bubble.addEventListener('pointermove', function (event) {
      if (!start || start.id !== event.pointerId) return;
      var dx = event.clientX - start.x;
      var dy = event.clientY - start.y;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        bubble.style.setProperty('--anon-swipe', Math.max(-25, Math.min(25, dx)) + 'px');
      }
    });
    bubble.addEventListener('pointerup', function (event) {
      if (!start || start.id !== event.pointerId) return;
      var across = Math.abs(event.clientX - start.x);
      var vertical = Math.abs(event.clientY - start.y);
      reset();
      if (across >= 42 && across > vertical * 1.5) onReply();
    });
    bubble.addEventListener('pointercancel', reset);
    function reset() {
      start = null;
      bubble.style.removeProperty('--anon-swipe');
    }
  }

  function renderMessages(container, messages, options) {
    var bottom = container.scrollHeight - container.clientHeight - container.scrollTop < 80;
    var first = container.scrollHeight;
    var key = JSON.stringify(messages);
    if (container.dataset.version === key) return;
    container.dataset.version = key;
    var content = document.createDocumentFragment();
    if (!messages.length) {
      var empty = document.createElement('p');
      empty.className = 'anon-empty';
      empty.textContent = options.empty;
      content.appendChild(empty);
    }
    messages.forEach(function (message) {
      var own = message.direction === options.own;
      var bubble = document.createElement('article');
      bubble.className = 'anon-bubble' + (own ? ' is-mine' : '');
      bubble.dataset.messageId = message.id;
      if (message.reply_to) {
        var quote = message.reply_to;
        var quoted = button('', 'anon-quote', function () {
          if (!jumpTo(container, quote.id) && options.onQuote) options.onQuote(quote.id);
        });
        var by = document.createElement('strong');
        by.textContent = author(quote, options);
        var sample = document.createElement('span');
        sample.textContent = excerpt(quote.body);
        quoted.append(by, sample);
        bubble.appendChild(quoted);
      }
      var body = document.createElement('p');
      body.textContent = message.body;
      var time = document.createElement('time');
      time.textContent = date(message.created_at);
      if (options.showDelivery && statuses[message.delivery]) {
        time.textContent += ' · ' + statuses[message.delivery];
      }
      var meta = document.createElement('div');
      meta.className = 'anon-bubble-meta';
      if (options.onReply) {
        meta.appendChild(button('Javob', 'anon-message-action', function () { options.onReply(message); }));
        if (options.swipeToReply) enableSwipeReply(bubble, function () { options.onReply(message); });
      }
      if (message.delivery === 'failed' && options.onRetry) {
        meta.appendChild(button('Qayta yuborish', 'anon-message-action', function (event) {
          options.onRetry(message.id, event.currentTarget);
        }));
      }
      if ((options.showDelivery || options.showAnswered) && message.answered) {
        var answered = document.createElement('span');
        answered.className = 'anon-answered';
        answered.textContent = 'Javob berildi';
        meta.appendChild(answered);
      }
      meta.appendChild(time);
      bubble.append(body, meta);
      content.appendChild(bubble);
    });
    container.replaceChildren(content);
    if (options.prepend) {
      container.scrollTop += container.scrollHeight - first;
    } else if (bottom || options.scroll) {
      container.scrollTop = container.scrollHeight;
    }
  }

  function merge(older, newer) {
    var messages = new Map();
    older.concat(newer).forEach(function (item) { messages.set(item.id, item); });
    return Array.from(messages.values()).sort(function (a, b) { return a.id - b.id; });
  }

  root.AnonChat = { renderMessages: renderMessages, merge: merge, composer: composer, jumpTo: jumpTo };
})(window);
