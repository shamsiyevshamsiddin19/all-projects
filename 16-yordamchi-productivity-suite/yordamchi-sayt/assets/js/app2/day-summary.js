/* Kun xulosasi — matn va media kundaligi. */
(function () {
  'use strict';

  var LIMIT = 40 * 1024 * 1024;
  var MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
    'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  var WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
  var CLOCK = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tashkent'
  });
  var TODAY = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Tashkent'
  });
  var TYPES = {
    audio: [['audio/webm;codecs=opus', 'weba'], ['audio/mp4', 'm4a'], ['audio/ogg;codecs=opus', 'ogg']],
    video: [['video/webm;codecs=vp8,opus', 'webm'], ['video/mp4', 'mp4'], ['video/webm', 'webm']]
  };
  var view;

  function today() {
    var parts = {};
    TODAY.formatToParts(new Date()).forEach(function (part) { parts[part.type] = part.value; });
    return [parts.year, parts.month, parts.day].join('-');
  }

  function dateLabel(day) {
    var date = new Date(day + 'T00:00:00Z');
    return date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()] + ' ' + date.getUTCFullYear() +
      ' · ' + WEEKDAYS[date.getUTCDay()];
  }

  function icon(name) {
    return '<span data-icon="' + name + '" data-icon-size="17" aria-hidden="true"></span>';
  }

  function player(kind, url, label) {
    var node = document.createElement(kind === 'video' ? 'video' : 'audio');
    node.controls = true;
    node.preload = 'none';
    node.setAttribute('playsinline', '');
    node.setAttribute('aria-label', label);
    node.src = url;
    return node;
  }

  function message(state, text) {
    if (!state.closed) state.status.textContent = text;
  }

  function clearAttachment(state) {
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = '';
    state.file = null;
    state.kind = null;
    state.preview.replaceChildren();
    state.preview.hidden = true;
    state.fileInput.value = '';
  }

  function attach(state, file, kind) {
    if (!file.size || file.size > LIMIT) {
      message(state, 'Media fayli bo‘sh yoki 40 MB dan katta.');
      state.fileInput.value = '';
      return;
    }
    clearAttachment(state);
    state.file = file;
    state.kind = kind;
    state.previewUrl = URL.createObjectURL(file);
    state.preview.prepend(player(kind, state.previewUrl, 'Saqlashdan oldin tinglash yoki ko‘rish'));
    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn ghost';
    remove.textContent = 'Mediani olib tashlash';
    remove.onclick = function () { clearAttachment(state); message(state, ''); };
    state.preview.append(remove);
    state.preview.hidden = false;
    message(state, '');
  }

  function setCaptureUI(state, waiting, recording) {
    state.form.querySelectorAll('[data-capture], [data-file]').forEach(function (button) {
      button.disabled = waiting || recording;
    });
    state.stop.hidden = !recording;
    state.submit.disabled = waiting || recording;
  }

  function stopCapture(state) {
    if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop();
  }

  function releaseCapture(state) {
    clearInterval(state.timer);
    if (state.stream) state.stream.getTracks().forEach(function (track) { track.stop(); });
    state.camera.srcObject = null;
    state.camera.hidden = true;
    state.recorder = null;
    state.stream = null;
  }

  async function capture(state, kind) {
    var supported = window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
      TYPES[kind].find(function (format) { return MediaRecorder.isTypeSupported(format[0]); });
    if (!supported) {
      message(state, 'Bu qurilmada bevosita yozish mavjud emas. Tayyor faylni yuklashingiz mumkin.');
      return;
    }
    setCaptureUI(state, true, false);
    message(state, 'Qurilma ruxsati kutilmoqda…');
    try {
      var stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'video' ? { facingMode: 'user', width: { ideal: 640 } } : false
      });
      if (state.closed) {
        stream.getTracks().forEach(function (track) { track.stop(); });
        return;
      }
      state.stream = stream;
      var recorder = new MediaRecorder(stream, {
        mimeType: supported[0], audioBitsPerSecond: 64000, videoBitsPerSecond: 1000000
      });
      state.recorder = recorder;
      var chunks = [];
      var bytes = 0;
      var failed = false;
      recorder.ondataavailable = function (event) {
        if (!event.data.size) return;
        chunks.push(event.data);
        bytes += event.data.size;
        if (bytes >= LIMIT - 1024 * 1024) stopCapture(state);
      };
      recorder.onerror = function () {
        failed = true;
        message(state, 'Yozuvni olib bo‘lmadi. Qayta urinib ko‘ring.');
      };
      recorder.onstop = function () {
        releaseCapture(state);
        if (state.closed) return;
        setCaptureUI(state, false, false);
        if (failed) return;
        var blob = new File(chunks, (kind === 'video' ? 'video.' : 'ovoz.') + supported[1], {
          type: recorder.mimeType || supported[0]
        });
        attach(state, blob, kind);
      };
      recorder.start(500);
      if (kind === 'video') {
        state.camera.srcObject = stream;
        state.camera.hidden = false;
        state.camera.play().catch(function () {});
      }
      setCaptureUI(state, false, true);
      var start = Date.now();
      function tick() {
        var elapsed = Math.floor((Date.now() - start) / 1000);
        var time = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0');
        message(state, 'Yozilmoqda · ' + time);
        if (elapsed >= (kind === 'video' ? 180 : 600)) stopCapture(state);
      }
      tick();
      state.timer = setInterval(tick, 1000);
    } catch (_) {
      releaseCapture(state);
      if (state.closed) return;
      setCaptureUI(state, false, false);
      message(state, 'Kamera yoki mikrofonni ochib bo‘lmadi. Ruxsatni tekshiring yoki fayl yuklang.');
    }
  }

  async function save(state, event) {
    event.preventDefault();
    var note = state.note.value.trim();
    if (!note && !state.file) {
      message(state, 'Matn yozing yoki media qo‘shing.');
      state.note.focus();
      return;
    }
    if (state.submit.disabled) return;
    var data = new FormData();
    data.set('request_id', state.requestId);
    data.set('note', note);
    if (state.file) {
      data.set('kind', state.kind);
      data.set('media', state.file);
    }
    state.fields.disabled = true;
    message(state, 'Saqlanmoqda…');
    try {
      var result = await App.callForm('day_summary_save', data, {
        label: 'Kun xulosasi', timeout: 180000,
        onProgress: function (done, total) {
          message(state, done === total ? 'Saqlanmoqda…' : 'Yuklanmoqda · ' + Math.round(done / total * 100) + '%');
        }
      });
      if (state.closed) return;
      if (!result.entry) throw new Error('Server javobi kutilgan shaklda kelmadi.');
      state.requestId = App._uuid();
      state.note.value = '';
      clearAttachment(state);
      message(state, 'Saqlandi.');
      await load(state, false);
    } catch (error) {
      message(state, error.message || 'Saqlab bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      state.fields.disabled = false;
    }
  }

  function update(action, fields) {
    var data = new FormData();
    Object.keys(fields).forEach(function (key) { data.set(key, fields[key]); });
    return App.callForm(action, data, { label: 'Kun xulosasi', timeout: 20000 });
  }

  function renderEntry(state, entry) {
    var box = document.createElement('article');
    box.className = 'day-summary-entry';
    box.innerHTML =
      '<div class="day-summary-entry-head"><time></time>' +
      '<button class="icon-btn ghost" type="button" data-edit aria-label="Tahrirlash" title="Tahrirlash">' + icon('edit') + '</button>' +
      '<button class="icon-btn ghost" type="button" data-remove aria-label="O‘chirish" title="O‘chirish">' + icon('trash') + '</button></div>' +
      '<p class="day-summary-note"></p>';
    var time = box.querySelector('time');
    time.dateTime = entry.created_at;
    time.textContent = CLOCK.format(new Date(entry.created_at));
    var note = box.querySelector('.day-summary-note');
    note.textContent = entry.note;
    note.hidden = !entry.note;
    if (entry.media_kind) {
      var url = App.api + '?action=media_download&inline=1&summary_id=' + encodeURIComponent(entry.id);
      var media = player(entry.media_kind, url, entry.media_kind === 'audio' ? 'Ovozli xabar' : 'Video xabar');
      box.append(media);
      media.addEventListener('error', function () {
        var error = document.createElement('p');
        error.className = 'muted';
        error.textContent = 'Bu mediani ijro etib bo‘lmadi.';
        media.after(error);
      }, { once: true });
    }
    box.querySelector('[data-edit]').onclick = function () { edit(state, entry, note, box); };
    box.querySelector('[data-remove]').onclick = async function (event) {
      if (!window.confirm('Bu xulosa o‘chirilsinmi?')) return;
      var button = event.currentTarget;
      button.disabled = true;
      try {
        await update('day_summary_delete', { id: entry.id });
        if (state.closed) return;
        var group = box.parentElement;
        box.remove();
        if (!group.querySelector('article')) {
          state.groups.delete(group.dataset.day);
          group.remove();
        }
        if (!state.groups.size) await load(state, false);
        message(state, 'Yozuv o‘chirildi.');
      } catch (error) {
        message(state, error.message);
        button.disabled = false;
      }
    };
    return box;
  }

  function edit(state, entry, note, box) {
    if (box.querySelector('form')) return;
    var form = document.createElement('form');
    form.className = 'day-summary-edit';
    form.innerHTML = '<textarea rows="3" maxlength="4000" aria-label="Xulosa matnini tahrirlash"></textarea>' +
      '<div class="day-summary-actions"><button type="button" class="btn ghost">Bekor qilish</button>' +
      '<button type="submit" class="btn primary">Saqlash</button></div><p class="muted" role="status" hidden></p>';
    var text = form.querySelector('textarea');
    var status = form.querySelector('[role=status]');
    var cancel = form.querySelector('[type=button]');
    var submit = form.querySelector('[type=submit]');
    text.value = entry.note;
    text.required = !entry.media_kind;
    note.hidden = true;
    note.after(form);
    text.focus();
    function close() {
      form.remove();
      note.textContent = entry.note;
      note.hidden = !entry.note;
      box.querySelector('[data-edit]').focus();
    }
    cancel.onclick = close;
    form.onsubmit = async function (event) {
      event.preventDefault();
      cancel.disabled = submit.disabled = true;
      try {
        var result = await update('day_summary_edit', { id: entry.id, note: text.value });
        if (!result.entry) throw new Error('O‘zgarishni saqlab bo‘lmadi.');
        entry.note = result.entry.note;
        if (!state.closed) close();
      } catch (error) {
        status.hidden = false;
        status.textContent = error.message;
        cancel.disabled = submit.disabled = false;
      }
    };
  }

  async function load(state, more) {
    var ticket = ++state.listTicket;
    state.more.hidden = true;
    state.retry.hidden = true;
    state.listStatus.textContent = 'Yuklanmoqda…';
    try {
      var result = await App.call('day_summary_list', null, {
        query: more ? 'before=' + encodeURIComponent(state.cursor) : ''
      });
      if (state.closed || ticket !== state.listTicket) return;
      if (!Array.isArray(result.entries)) throw new Error('Xulosalar yuklanmadi.');
      if (!more) {
        state.groups.clear();
        state.list.replaceChildren();
      }
      result.entries.forEach(function (entry) {
        var group = state.groups.get(entry.day);
        if (!group) {
          group = document.createElement('section');
          group.className = 'day-summary-group';
          group.dataset.day = entry.day;
          var title = document.createElement('h2');
          title.textContent = (entry.day === today() ? 'Bugun · ' : '') + dateLabel(entry.day);
          group.append(title);
          state.groups.set(entry.day, group);
          state.list.append(group);
        }
        group.append(renderEntry(state, entry));
      });
      App.icons(state.list);
      state.cursor = result.next;
      state.more.hidden = !state.cursor;
      state.listStatus.textContent = state.groups.size ? '' : 'Hozircha xulosa yo‘q.';
    } catch (error) {
      if (state.closed || ticket !== state.listTicket) return;
      state.listStatus.textContent = error.message || 'Xulosalar yuklanmadi.';
      state.retry.hidden = false;
      state.retry.onclick = function () { load(state, more); };
    }
  }

  App.view('day_summary', {
    nav: 'kun',
    render: function (page) {
      page.innerHTML =
        '<div class="topbar day-summary-topbar">' +
        '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
          App.arg({ v: 'kun' }) + '\' aria-label="Kun hisobiga qaytish">' + icon('arrowLeft') + '</button>' +
        '<h1>Kun xulosasi</h1></div>' +
        '<div class="day-summary">' +
        '<form class="day-summary-compose"><fieldset>' +
        '<label for="day-summary-note"><strong>Bugungi xulosa</strong><time></time></label>' +
        '<textarea id="day-summary-note" name="note" maxlength="4000" rows="4" placeholder="Bugun kuningiz qanday o‘tdi?"></textarea>' +
        '<video class="day-summary-camera" autoplay muted playsinline hidden aria-label="Kamera ko‘rinishi"></video>' +
        '<div class="day-summary-preview" hidden></div>' +
        '<div class="day-summary-actions">' +
        '<button type="button" class="btn ghost" data-capture="audio">' + icon('mic') + 'Ovoz yozish</button>' +
        '<button type="button" class="btn ghost" data-capture="video">' + icon('video') + 'Video yozish</button>' +
        '<button type="button" class="btn ghost" data-file>' + icon('upload') + 'Fayl yuklash</button>' +
        '<button type="button" class="btn ghost" data-stop hidden>Yozishni to‘xtatish</button>' +
        '<button type="submit" class="btn primary">' + icon('check') + 'Saqlash</button>' +
        '</div><input type="file" hidden accept=".mp3,.m4a,.wav,.ogg,.oga,.opus,.weba,.aac,.flac,.mp4,.webm,.mov,.m4v,.3gp">' +
        '</fieldset><p class="muted day-summary-status" role="status"></p></form>' +
        '<div class="day-summary-list"></div><p class="muted day-summary-list-status" role="status"></p>' +
        '<button type="button" class="btn ghost" data-more hidden>Oldingi yozuvlar</button>' +
        '<button type="button" class="btn ghost" data-retry hidden>Qayta urinish</button></div>';
      var find = page.querySelector.bind(page);
      view = {
        closed: false, requestId: App._uuid(), listTicket: 0, groups: new Map(),
        form: find('form'), fields: find('fieldset'), note: find('textarea'), submit: find('[type=submit]'),
        fileInput: find('[type=file]'), stop: find('[data-stop]'), camera: find('.day-summary-camera'),
        preview: find('.day-summary-preview'), status: find('.day-summary-status'),
        list: find('.day-summary-list'), listStatus: find('.day-summary-list-status'),
        more: find('[data-more]'), retry: find('[data-retry]')
      };
      var state = view;
      var currentDay = today();
      find('time').dateTime = currentDay;
      find('time').textContent = dateLabel(currentDay);
      state.form.onsubmit = function (event) { save(state, event); };
      page.querySelectorAll('[data-capture]').forEach(function (button) {
        button.onclick = function () { capture(state, button.dataset.capture); };
      });
      state.stop.onclick = function () { stopCapture(state); };
      find('[data-file]').onclick = function () { state.fileInput.click(); };
      state.fileInput.onchange = function () {
        var file = state.fileInput.files[0];
        if (!file) return;
        var kind = (file.type === 'audio/webm' || /\.(mp3|m4a|wav|ogg|oga|opus|weba|aac|flac)$/i.test(file.name))
          ? 'audio' : 'video';
        if (kind === 'audio' && /\.webm$/i.test(file.name)) {
          file = new File([file], file.name.replace(/\.webm$/i, '.weba'), { type: file.type });
        }
        attach(state, file, kind);
      };
      state.more.onclick = function () { load(state, true); };
      load(state, false);
    },
    leave: function () {
      if (!view) return;
      view.closed = true;
      stopCapture(view);
      releaseCapture(view);
      clearAttachment(view);
      view = null;
    }
  });
})();
