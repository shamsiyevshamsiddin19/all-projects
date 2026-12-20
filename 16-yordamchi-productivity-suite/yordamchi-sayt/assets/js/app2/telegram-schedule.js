(function () {
  'use strict';

  var statuses = {
    pending: 'Rejalangan', sending: 'Yuborilmoqda', sent: 'Yuborildi',
    failed: 'Xato', cancelled: 'Bekor qilindi', unknown: 'Kanalda tekshiring'
  };
  var clock = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tashkent'
  });
  var localClock = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Tashkent'
  });
  var limit = 50 * 1024 * 1024;

  function icon(name) {
    return '<span data-icon="' + name + '" data-icon-size="18" aria-hidden="true"></span>';
  }

  function store(action, data, progress) {
    return App.callForm(action, data, { showProgress: false, timeout: 180000, onProgress: progress });
  }

  function render(page, params) {
    var mini = params.tg === '1';
    page.innerHTML = '<section class="tg-cleaner tg-schedule' + (mini ? ' is-mini' : '') + '">' +
      '<header class="topbar tg-cleaner-head"><button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
      App.arg({ v: 'manage/telegram-cleaner', p: { tg: params.tg } }) +
      '\' aria-label="Telegram botga qaytish">' + icon('arrowLeft') + '</button><div><h1>Kanal postlarini rejalash</h1></div>' +
      '<button type="button" class="icon-btn ghost" data-refresh aria-label="Yangilash">' + icon('refresh') + '</button></header>' +
      '<div class="tg-cleaner-body"><section class="tg-cleaner-panel"><h2>Yangi post</h2>' +
      '<form class="tg-schedule-form"><fieldset disabled><div class="tg-schedule-fields">' +
      '<label>Kanal<select name="chat_id" required></select></label>' +
      '<label>Yuborish vaqti · Toshkent<input type="datetime-local" name="publish_at" required></label></div>' +
      '<label>Matn yoki albom izohi<textarea name="caption" rows="4" maxlength="4096" placeholder="Post matnini yozing…"></textarea></label>' +
      '<label class="tg-schedule-pick">' + icon('paperclip') + '<span>Rasm yoki video tanlash</span>' +
      '<input type="file" accept=".jpg,.jpeg,.png,.mp4" multiple></label>' +
      '<p class="tg-schedule-hint">10 tagacha fayl · JPG, PNG yoki MP4 · jami 50 MB</p>' +
      '<ol class="tg-schedule-files" hidden></ol><p data-caption-hint hidden>Bitta izoh butun albom ostida chiqadi.</p>' +
      '<button class="btn primary" type="submit">Rejalash</button></fieldset></form>' +
      '<p class="tg-cleaner-status" role="status" data-status></p></section>' +
      '<section class="tg-cleaner-panel"><h2>Postlar</h2><div class="tg-schedule-posts"></div></section></div></section>';
    var root = page.querySelector('.tg-schedule');
    var form = root.querySelector('form');
    var fields = form.querySelector('fieldset');
    var channel = form.elements.chat_id;
    var time = form.elements.publish_at;
    var caption = form.elements.caption;
    var picker = form.querySelector('[type=file]');
    var files = form.querySelector('.tg-schedule-files');
    var status = root.querySelector('[data-status]');
    var posts = root.querySelector('.tg-schedule-posts');
    var refresh = root.querySelector('[data-refresh]');
    var draft = [];
    var postId = App._uuid();
    var working = false;

    function markBusy(value) {
      working = value;
      refresh.disabled = value;
      fields.disabled = value || !channel.value;
    }

    function paintDraft() {
      files.hidden = !draft.length;
      files.innerHTML = draft.map(function (file, index) {
        return '<li><span>' + App.esc(file.name) + '</span>' +
          '<button type="button" data-file="' + index + '" class="icon-btn ghost" aria-label="Faylni olib tashlash">' +
          icon('close') + '</button></li>';
      }).join('');
      caption.maxLength = draft.length ? 1024 : 4096;
      root.querySelector('[data-caption-hint]').hidden = draft.length < 2;
      App.icons(files);
    }

    function paint(result) {
      if (!root.isConnected) return;
      if (!Array.isArray(result.channels) || !Array.isArray(result.posts)) throw new Error('Rejalar yuklanmadi.');
      var previous = channel.value;
      channel.replaceChildren();
      result.channels.forEach(function (item) { channel.add(new Option(item.title, item.chat_id)); });
      if (Array.from(channel.options).some(function (option) { return option.value === previous; })) channel.value = previous;
      posts.innerHTML = result.posts.length ? result.posts.map(function (post) {
        return '<article class="tg-schedule-post"><div><h3>' + App.esc(post.title) + '</h3><p>' +
          clock.format(new Date(post.publish_at)) + ' · ' +
          (post.media_count > 1 ? post.media_count + ' faylli albom' : post.media_count ? 'Media post' : 'Matn') +
          '</p>' + (post.caption ? '<p class="tg-schedule-snippet">' + App.esc(post.caption) + '</p>' : '') +
          (post.error ? '<p class="tg-cleaner-error">' + App.esc(post.error) + '</p>' : '') +
          '</div><div class="tg-cleaner-chat-action"><span class="tg-cleaner-state' +
          (post.state === 'sent' ? ' is-active' : '') + '">' + App.esc(statuses[post.state] || post.state) + '</span>' +
          (post.state === 'pending' ? '<button type="button" class="btn ghost" data-cancel="' +
          App.esc(post.id) + '">Bekor qilish</button>' : '') + '</div></article>';
      }).join('') : '<p>Hozircha rejalangan post yo‘q.</p>';
      if (!channel.value) status.textContent = 'Avval Telegram botga kanal ulang va unga «Xabar joylash» huquqini bering.';
    }

    async function load() {
      if (working) return;
      markBusy(true);
      status.textContent = 'Yuklanmoqda…';
      try {
        var result = await App.call('telegram_schedule_list');
        status.textContent = '';
        paint(result);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        markBusy(false);
      }
    }

    picker.onchange = function () {
      var added = Array.from(picker.files);
      picker.value = '';
      var combined = draft.concat(added);
      if (combined.length > 10 || combined.reduce(function (sum, file) { return sum + file.size; }, 0) > limit) {
        status.textContent = '10 tagacha fayl tanlang. Jami hajm 50 MB dan oshmasin.';
        return;
      }
      if (added.some(function (file) { return !/\.(jpe?g|png|mp4)$/i.test(file.name) ||
          (/\.(jpe?g|png)$/i.test(file.name) && file.size > 10 * 1024 * 1024); })) {
        status.textContent = 'JPG, PNG yoki MP4 tanlang. Har bir rasm 10 MB gacha.';
        return;
      }
      draft = combined;
      status.textContent = '';
      paintDraft();
    };
    files.onclick = function (event) {
      var button = event.target.closest('[data-file]');
      if (!button || working) return;
      draft.splice(Number(button.dataset.file), 1);
      paintDraft();
      picker.focus();
    };

    form.onsubmit = async function (event) {
      event.preventDefault();
      if (working) return;
      if ((!caption.value.trim() && !draft.length) || caption.value.length > caption.maxLength) {
        status.textContent = 'Matn yozing yoki media tanlang. Matn chegarasi ' + caption.maxLength + ' belgi.';
        return;
      }
      var data = new FormData();
      data.set('post_id', postId);
      data.set('chat_id', channel.value);
      data.set('publish_at', time.value);
      data.set('caption', caption.value);
      draft.forEach(function (file) { data.append('media', file); });
      markBusy(true);
      status.textContent = 'Reja saqlanmoqda…';
      try {
        paint(await store('telegram_schedule_create', data, function (done, size) {
          status.textContent = done >= size ? 'Reja saqlanmoqda…' : 'Yuklanmoqda · ' + Math.round(done / size * 100) + '%';
        }));
        postId = App._uuid();
        time.value = '';
        caption.value = '';
        draft = [];
        paintDraft();
        status.textContent = 'Post rejalandi.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        markBusy(false);
      }
    };

    posts.onclick = async function (event) {
      var button = event.target.closest('[data-cancel]');
      if (!button || working || !window.confirm('Post rejasini bekor qilasizmi?')) return;
      markBusy(true);
      var data = new FormData();
      data.set('post_id', button.dataset.cancel);
      try {
        paint(await store('telegram_schedule_cancel', data));
        status.textContent = 'Post rejasi bekor qilindi.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        markBusy(false);
      }
    };
    time.min = localClock.format(Date.now() + 60000).replace(' ', 'T');
    refresh.onclick = load;
    load();
  }

  window.TelegramSchedule = { render: render };
})();
