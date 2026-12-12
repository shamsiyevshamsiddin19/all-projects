(function (root) {
  'use strict';

  var formatter = new Intl.DateTimeFormat('uz-UZ', { dateStyle: 'short', timeStyle: 'short' });
  var statuses = { pending: 'Telegramga yuborilmoqda', sent: 'Telegramga yuborildi', failed: 'Telegramga yetkazilmadi' };

  function date(value) {
    var time = new Date(value);
    return Number.isNaN(time.getTime()) ? '' : formatter.format(time);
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
      var body = document.createElement('p');
      body.textContent = message.body;
      var time = document.createElement('time');
      time.textContent = date(message.created_at);
      if (options.showDelivery && statuses[message.delivery]) {
        time.textContent += ' · ' + statuses[message.delivery];
      }
      bubble.append(body, time);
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

  root.AnonChat = { renderMessages: renderMessages, merge: merge, date: date };
})(window);
