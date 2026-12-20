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

  function refreshComposer(state) {
    var ready = Boolean(state.file || state.note.value.trim());
    state.submit.hidden = !ready;
    state.mic.hidden = ready;
  }

  function togglePanel(state, name, focus) {
    state.panel = name;
    Object.keys(state.panels).forEach(function (key) {
      var open = key === name;
      state.panels[key].hidden = !open;
      state.toggles[key].setAttribute('aria-expanded', String(open));
    });
    if (name && focus) state.panels[name].querySelector('button').focus({ preventScroll: true });
  }

  function clearAttachment(state) {
    state.preview.replaceChildren();
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = '';
    state.file = null;
    state.kind = null;
    state.preview.hidden = true;
    state.fileInput.value = '';
    refreshComposer(state);
  }

  function attach(state, file, kind) {
    if (!file.size || file.size > LIMIT) {
      message(state, 'Media fayli bo‘sh yoki 40 MB dan katta.');
      state.fileInput.value = '';
      return false;
    }
    clearAttachment(state);
    state.file = file;
    state.kind = kind;
    state.previewUrl = URL.createObjectURL(file);
    var head = document.createElement('div');
    head.className = 'day-summary-preview-head';
    head.innerHTML = icon(kind === 'audio' ? 'headphones' : 'video') +
      '<span data-filename></span><button type="button" class="day-summary-tool" aria-label="Mediani olib tashlash" title="Mediani olib tashlash">' +
      icon('close') + '</button>';
    head.querySelector('[data-filename]').textContent = file.name;
    head.querySelector('button').onclick = function () {
      clearAttachment(state);
      message(state, '');
      (state.submit.hidden ? state.mic : state.submit).focus({ preventScroll: true });
    };
    state.preview.append(head, player(kind, state.previewUrl, 'Yuborishdan oldin tinglash yoki ko‘rish'));
    state.preview.hidden = false;
    refreshComposer(state);
    message(state, '');
    return true;
  }

  function setCaptureUI(state, phase) {
    state.phase = phase;
    state.write.hidden = phase !== 'idle';
    state.recordBar.hidden = phase === 'idle';
    state.stop.hidden = phase !== 'recording';
    state.recordBar.dataset.phase = phase;
  }

  function releaseCapture(state) {
    clearInterval(state.timer);
    if (state.stream) state.stream.getTracks().forEach(function (track) { track.stop(); });
    state.camera.srcObject = null;
    state.camera.hidden = true;
    state.recorder = null;
    state.stream = null;
  }

  function cancelCapture(state) {
    if (state.phase === 'idle') return;
    state.captureTicket += 1;
    if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop();
    releaseCapture(state);
    setCaptureUI(state, 'idle');
    message(state, '');
  }

  function stopCapture(state) {
    if (!state.recorder || state.recorder.state === 'inactive') return;
    setCaptureUI(state, 'finishing');
    clearInterval(state.timer);
    state.recordTime.textContent = 'Tayyorlanmoqda…';
    state.recorder.stop();
  }

  async function capture(state, kind) {
    if (state.phase !== 'idle' || state.fields.disabled) return;
    var supported = window.MediaRecorder && navigator.mediaDevices?.getUserMedia &&
      TYPES[kind].find(function (format) { return MediaRecorder.isTypeSupported(format[0]); });
    if (!supported) {
      message(state, 'Bu qurilmada bevosita yozish mavjud emas. Tayyor faylni biriktiring.');
      return;
    }
    var ticket = ++state.captureTicket;
    setCaptureUI(state, 'waiting');
    state.cancelRecord.focus({ preventScroll: true });
    state.recordTime.textContent = 'Ruxsat kutilmoqda…';
    message(state, '');
    try {
      var stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'video' ? { facingMode: 'user', width: { ideal: 640 } } : false
      });
      if (ticket !== state.captureTicket || state.closed) {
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
      recorder.ondataavailable = function (event) {
        if (!event.data.size || ticket !== state.captureTicket) return;
        chunks.push(event.data);
        bytes += event.data.size;
        if (bytes >= LIMIT - 1024 * 1024) stopCapture(state);
      };
      recorder.onerror = function () {
        if (ticket !== state.captureTicket) return;
        cancelCapture(state);
        message(state, 'Yozuvni olib bo‘lmadi. Qayta urinib ko‘ring.');
      };
      recorder.onstop = function () {
        if (ticket !== state.captureTicket || state.closed) return;
        releaseCapture(state);
        setCaptureUI(state, 'idle');
        var blob = new File(chunks, (kind === 'video' ? 'Video xabar.' : 'Ovozli xabar.') + supported[1], {
          type: recorder.mimeType || supported[0]
        });
        if (attach(state, blob, kind)) state.submit.focus({ preventScroll: true });
      };
      recorder.start(500);
      if (kind === 'video') {
        state.camera.srcObject = stream;
        state.camera.hidden = false;
        state.camera.play().catch(function () {});
      }
      setCaptureUI(state, 'recording');
      var start = Date.now();
      function tick() {
        var elapsed = Math.floor((Date.now() - start) / 1000);
        var time = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0');
        state.recordTime.textContent = (kind === 'video' ? 'Video' : 'Ovoz') + ' · ' + time;
        if (elapsed >= (kind === 'video' ? 180 : 600)) stopCapture(state);
      }
      tick();
      state.timer = setInterval(tick, 1000);
    } catch (_) {
      if (ticket !== state.captureTicket || state.closed) return;
      cancelCapture(state);
      message(state, 'Kamera yoki mikrofonni ochib bo‘lmadi. Ruxsatni tekshiring yoki fayl biriktiring.');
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
    if (state.fields.disabled || state.phase !== 'idle') return;
    togglePanel(state, null);
    var data = new FormData();
    data.set('request_id', state.requestId);
    data.set('note', note);
    if (state.file) {
      data.set('kind', state.kind);
      data.set('media', state.file);
    }
    var fromDay = state.selected;
    var restoreFocus = document.activeElement === state.note && matchMedia('(pointer: fine)').matches;
    state.fields.disabled = true;
    message(state, 'Yuborilmoqda…');
    try {
      var result = await App.callForm('day_summary_save', data, {
        showProgress: false, timeout: 180000,
        onProgress: function (done, total) {
          message(state, done === total ? 'Saqlanmoqda…' : 'Yuklanmoqda · ' + Math.round(done / total * 100) + '%');
        }
      });
      if (state.closed) return;
      if (!result.entry) throw new Error('Server javobi kutilgan shaklda kelmadi.');
      state.requestId = App._uuid();
      state.note.value = '';
      clearAttachment(state);
      addEntry(state, result.entry, false);
      if (state.selected === fromDay && state.root.dataset.panel === 'thread') {
        showDay(state, result.entry.day);
      } else {
        paintDays(state);
        paintDay(state);
      }
      message(state, '');
    } catch (error) {
      message(state, error.message || 'Saqlab bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      state.fields.disabled = false;
      if (restoreFocus && !state.closed && state.selected === fromDay && state.root.dataset.panel === 'thread' &&
          document.activeElement === document.body) state.note.focus({ preventScroll: true });
    }
  }

  function update(action, fields) {
    var data = new FormData();
    Object.keys(fields).forEach(function (key) { data.set(key, fields[key]); });
    return App.callForm(action, data, { showProgress: false, timeout: 20000 });
  }

  function renderEntry(state, entry) {
    var box = document.createElement('article');
    box.className = 'day-summary-entry' + (entry.media_kind ? ' has-media' : '');
    box.dataset.id = entry.id;
    box.dataset.kind = entry.media_kind || '';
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
        paintDays(state);
        paintDay(state);
        state.feedback.textContent = 'Yozuv o‘chirildi.';
      } catch (error) {
        state.feedback.textContent = error.message;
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
        if (!state.closed) {
          close();
          paintDays(state);
        }
      } catch (error) {
        status.hidden = false;
        status.textContent = error.message;
        cancel.disabled = submit.disabled = false;
      }
    };
  }

  function addEntry(state, entry, older) {
    var group = state.groups.get(entry.day);
    if (!group) {
      group = document.createElement('section');
      group.className = 'day-summary-group';
      group.dataset.day = entry.day;
      group.hidden = entry.day !== state.selected;
      state.groups.set(entry.day, group);
      state.list.append(group);
    }
    if (group.querySelector('[data-id="' + CSS.escape(entry.id) + '"]')) return;
    var box = renderEntry(state, entry);
    if (older) group.prepend(box); else group.append(box);
    App.icons(box);
  }

  function paintDays(state) {
    var focused = state.days.querySelector(':focus')?.dataset.day;
    var current = today();
    var days = Array.from(new Set([current].concat(Array.from(state.groups.keys())))).sort().reverse();
    state.days.replaceChildren();
    days.forEach(function (day) {
      var last = state.groups.get(day)?.lastElementChild;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'day-summary-day';
      button.dataset.day = day;
      if (day === state.selected) button.setAttribute('aria-current', 'date');
      button.innerHTML = '<span class="day-summary-date-tile" aria-hidden="true"></span>' +
        '<span class="day-summary-day-copy"><strong></strong><small></small></span><time></time>';
      button.querySelector('.day-summary-date-tile').textContent = Number(day.slice(-2));
      button.querySelector('strong').textContent = day === current ? 'Bugun' : dateLabel(day).split(' · ')[0];
      button.querySelector('small').textContent = last
        ? last.querySelector('.day-summary-note').textContent.trim() ||
          (last.dataset.kind === 'audio' ? 'Ovozli xabar' : 'Video xabar')
        : dateLabel(day);
      if (last) {
        var time = last.querySelector('time');
        button.querySelector('time').dateTime = time.dateTime;
        button.querySelector('time').textContent = time.textContent;
      }
      button.onclick = function () { showDay(state, day, true); };
      state.days.append(button);
      if (focused === day && matchMedia('(min-width: 760px)').matches) button.focus();
    });
  }

  function paintDay(state) {
    var day = state.selected;
    var current = day === today();
    state.title.textContent = current ? 'Bugun' : dateLabel(day).split(' · ')[0];
    state.date.dateTime = day;
    state.date.textContent = current ? dateLabel(day) : dateLabel(day).split(' · ')[1];
    state.form.hidden = !current;
    state.empty.hidden = state.groups.has(day) || state.loading;
    state.threadIssue.hidden = !state.listError && !state.loading;
    state.threadIssue.querySelector('p').textContent = state.loading ? 'Yuklanmoqda…' : state.listError;
    state.threadIssue.querySelector('button').hidden = !state.listError;
    if (state.listError) state.empty.hidden = true;
    state.empty.querySelector('strong').textContent = current ? 'Bugungi xulosa hali yozilmagan' : 'Bu kunda xulosa yo‘q';
    state.empty.querySelector('p').hidden = !current;
    state.older.hidden = !state.cursor || state.loading || day !== state.oldestDay;
  }

  function showDay(state, day, focusTitle) {
    if (state.selected !== day) {
      togglePanel(state, null);
      cancelCapture(state);
      state.groups.get(state.selected)?.querySelectorAll('audio,video').forEach(function (media) { media.pause(); });
    }
    state.selected = day;
    state.root.dataset.panel = 'thread';
    state.feedback.textContent = '';
    state.groups.forEach(function (group, key) { group.hidden = key !== day; });
    paintDays(state);
    paintDay(state);
    state.scroll.scrollTop = state.scroll.scrollHeight;
    if (focusTitle && matchMedia('(max-width: 759px)').matches) state.title.focus({ preventScroll: true });
  }

  async function load(state, more) {
    if (state.loading) return;
    state.loading = true;
    state.listError = '';
    state.more.disabled = true;
    state.retry.hidden = true;
    state.listStatus.textContent = 'Yuklanmoqda…';
    paintDay(state);
    try {
      var result = await App.call('day_summary_list', null, {
        query: more ? 'before=' + encodeURIComponent(state.cursor) : ''
      });
      if (state.closed) return;
      if (!Array.isArray(result.entries)) throw new Error('Xulosalar yuklanmadi.');
      var sameDay = state.selected;
      var distance = state.scroll.scrollHeight - state.scroll.scrollTop;
      result.entries.forEach(function (entry) { addEntry(state, entry, true); });
      state.cursor = result.next;
      state.oldestDay = result.entries.at(-1)?.day || state.oldestDay;
      state.more.hidden = !state.cursor;
      state.listStatus.textContent = '';
      paintDays(state);
      if (sameDay === state.selected) {
        state.scroll.scrollTop = more ? state.scroll.scrollHeight - distance : state.scroll.scrollHeight;
      }
    } catch (error) {
      if (state.closed) return;
      state.listError = error.message || 'Xulosalar yuklanmadi.';
      state.listStatus.textContent = state.listError;
      state.threadIssue.querySelector('button').onclick = function () { load(state, more); };
      state.retry.hidden = false;
      state.retry.onclick = function () { load(state, more); };
    } finally {
      state.loading = false;
      if (!state.closed) {
        state.more.disabled = false;
        paintDay(state);
      }
    }
  }

  App.view('day_summary', {
    nav: 'kun',
    render: function (page) {
      page.innerHTML =
        '<div class="day-summary" data-panel="thread">' +
        '<aside class="day-summary-rail" aria-label="Xulosa sanalari">' +
        '<header class="day-summary-rail-head">' +
        '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
          App.arg({ v: 'kun' }) + '\' aria-label="Kun hisobiga qaytish">' + icon('arrowLeft') + '</button>' +
        '<h1>Kun xulosasi</h1></header>' +
        '<div class="day-summary-days-scroll"><nav class="day-summary-days" aria-label="Kunlar"></nav>' +
        '<p class="muted day-summary-list-status" role="status"></p>' +
        '<button type="button" class="btn ghost" data-more hidden>Yana kunlar</button>' +
        '<button type="button" class="btn ghost" data-retry hidden>Qayta urinish</button></div></aside>' +
        '<section class="day-summary-thread" aria-labelledby="day-summary-title">' +
        '<header class="day-summary-thread-head">' +
        '<button type="button" class="icon-btn ghost" data-days aria-label="Kunlar ro‘yxati">' + icon('arrowLeft') + '</button>' +
        '<span class="day-summary-head-icon">' + icon('calendar') + '</span>' +
        '<div><h2 id="day-summary-title" tabindex="-1"></h2><time class="day-summary-date"></time></div>' +
        '<p class="day-summary-feedback muted" role="status"></p></header>' +
        '<div class="day-summary-scroll"><button type="button" class="btn ghost" data-older hidden>Avvalgi xabarlar</button>' +
        '<div class="day-summary-thread-issue" hidden><p class="muted" role="status"></p>' +
        '<button type="button" class="btn ghost" data-retry>Qayta urinish</button></div>' +
        '<div class="day-summary-list"></div>' +
        '<div class="day-summary-empty" hidden>' + icon('message') +
        '<strong></strong><p>Matn yozing yoki ovoz va video qo‘shing.</p></div></div>' +
        '<form class="day-summary-compose"><fieldset>' +
        '<video class="day-summary-camera" autoplay muted playsinline hidden aria-label="Kamera ko‘rinishi"></video>' +
        '<div class="day-summary-preview" hidden></div>' +
        '<div class="day-summary-write">' +
        '<button type="button" class="day-summary-tool" data-emoji aria-label="Emoji tanlash" title="Emoji tanlash" aria-expanded="false" aria-controls="day-summary-emojis">' + icon('smile') + '</button>' +
        '<textarea id="day-summary-note" name="note" maxlength="4000" rows="1" aria-label="Xulosa yozish" placeholder="Xabar yozing…"></textarea>' +
        '<button type="button" class="day-summary-tool" data-attach aria-label="Biriktirish" title="Biriktirish" aria-expanded="false" aria-controls="day-summary-attachments">' + icon('paperclip') + '</button>' +
        '<button type="button" class="day-summary-tool" data-capture="audio" aria-label="Ovoz yozish" title="Ovoz yozish">' + icon('mic') + '</button>' +
        '<button type="submit" class="day-summary-tool day-summary-send" aria-label="Yuborish" title="Yuborish" hidden>' + icon('send') + '</button></div>' +
        '<div class="day-summary-record" hidden>' +
        '<button type="button" class="day-summary-tool" data-cancel-record aria-label="Yozuvni bekor qilish" title="Yozuvni bekor qilish">' + icon('trash') + '</button>' +
        '<span class="day-summary-record-time"></span>' +
        '<button type="button" class="day-summary-tool day-summary-stop" data-stop aria-label="Yozishni to‘xtatish" title="Yozishni to‘xtatish">' + icon('stopSquare') + '</button></div>' +
        '<div class="day-summary-popover day-summary-emojis" id="day-summary-emojis" role="group" aria-label="Emojilar" hidden></div>' +
        '<div class="day-summary-popover day-summary-attachments" id="day-summary-attachments" role="group" aria-label="Biriktirish amallari" hidden>' +
        '<button type="button" data-file>' + icon('upload') + 'Fayl tanlash</button>' +
        '<button type="button" data-capture="audio">' + icon('mic') + 'Ovoz yozish</button>' +
        '<button type="button" data-capture="video">' + icon('video') + 'Video yozish</button></div>' +
        '<input type="file" hidden accept=".mp3,.m4a,.wav,.ogg,.oga,.opus,.weba,.aac,.flac,.mp4,.webm,.mov,.m4v,.3gp">' +
        '</fieldset><p class="muted day-summary-status" role="status"></p></form></section></div>';
      var find = page.querySelector.bind(page);
      var form = find('.day-summary-compose');
      view = {
        closed: false, phase: 'idle', captureTicket: 0, events: new AbortController(),
        requestId: App._uuid(), groups: new Map(), selected: today(),
        root: find('.day-summary'), days: find('.day-summary-days'), title: find('#day-summary-title'),
        date: find('.day-summary-date'), scroll: find('.day-summary-scroll'),
        empty: find('.day-summary-empty'), threadIssue: find('.day-summary-thread-issue'), feedback: find('.day-summary-feedback'),
        form: form, fields: form.querySelector('fieldset'), note: form.querySelector('textarea'),
        write: find('.day-summary-write'), recordBar: find('.day-summary-record'),
        recordTime: find('.day-summary-record-time'),
        panels: { emoji: find('#day-summary-emojis'), attach: find('#day-summary-attachments') },
        toggles: { emoji: find('[data-emoji]'), attach: find('[data-attach]') },
        mic: find('.day-summary-write [data-capture]'), submit: form.querySelector('[type=submit]'), older: find('[data-older]'),
        fileInput: find('[type=file]'), stop: find('[data-stop]'), cancelRecord: find('[data-cancel-record]'), camera: find('.day-summary-camera'),
        preview: find('.day-summary-preview'), status: find('.day-summary-status'),
        list: find('.day-summary-list'), listStatus: find('.day-summary-list-status'),
        more: find('[data-more]'), retry: find('[data-retry]')
      };
      var state = view;
      paintDays(state);
      paintDay(state);
      find('[data-days]').onclick = function () {
        togglePanel(state, null);
        cancelCapture(state);
        state.list.querySelectorAll('audio,video').forEach(function (media) { media.pause(); });
        state.root.dataset.panel = 'days';
        state.days.querySelector('[aria-current]')?.focus();
      };
      state.note.onkeydown = function (event) {
        if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
        if (!matchMedia('(pointer: fine)').matches && !event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        if (!state.submit.hidden && !state.fields.disabled) state.form.requestSubmit(state.submit);
      };
      state.note.oninput = function () { refreshComposer(state); };
      state.form.onsubmit = function (event) { save(state, event); };

      var emojis = [
        ['😊', 'Tabassum'], ['😂', 'Kulgi'], ['🤩', 'Hayrat'], ['❤️', 'Yurak'],
        ['👍', 'Ma’qullash'], ['🙌', 'Quvonch'], ['🔥', 'Olov'], ['✨', 'Yaltirash'],
        ['✅', 'Bajarildi'], ['💪', 'Kuch'], ['🎯', 'Maqsad'], ['📚', 'Kitoblar'],
        ['📝', 'Qayd'], ['💡', 'G‘oya'], ['☕', 'Qahva'], ['😴', 'Uyqu'],
        ['😔', 'Xafalik'], ['🤔', 'O‘y'], ['🙏', 'Minnatdorlik'], ['🎉', 'Bayram']
      ];
      emojis.forEach(function (item) {
        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = item[0];
        button.title = item[1];
        button.setAttribute('aria-label', item[1]);
        button.onclick = function () {
          var field = state.note;
          if (field.value.length - (field.selectionEnd - field.selectionStart) + item[0].length > field.maxLength) {
            message(state, 'Xabar 4 000 belgigacha bo‘lishi mumkin.');
            return;
          }
          field.setRangeText(item[0], field.selectionStart, field.selectionEnd, 'end');
          togglePanel(state, null);
          field.focus({ preventScroll: true });
          refreshComposer(state);
        };
        state.panels.emoji.append(button);
      });

      Object.keys(state.toggles).forEach(function (key) {
        state.toggles[key].onclick = function () { togglePanel(state, state.panel === key ? null : key, true); };
      });
      document.addEventListener('pointerdown', function (event) {
        if (state.panel && !state.panels[state.panel].contains(event.target) &&
            !state.toggles[state.panel].contains(event.target)) togglePanel(state, null);
      }, { signal: state.events.signal });
      state.form.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape' || !state.panel) return;
        event.preventDefault();
        var toggle = state.toggles[state.panel];
        togglePanel(state, null);
        toggle.focus({ preventScroll: true });
      });

      page.querySelectorAll('[data-capture]').forEach(function (button) {
        button.onclick = function () {
          togglePanel(state, null);
          capture(state, button.dataset.capture);
        };
      });
      state.stop.onclick = function () { stopCapture(state); };
      state.cancelRecord.onclick = function () {
        cancelCapture(state);
        (state.mic.hidden ? state.submit : state.mic).focus({ preventScroll: true });
      };
      find('[data-file]').onclick = function () {
        togglePanel(state, null);
        state.fileInput.click();
      };
      state.fileInput.onchange = function () {
        var file = state.fileInput.files[0];
        if (!file) return;
        var kind = (file.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|oga|opus|weba|aac|flac)$/i.test(file.name))
          ? 'audio' : 'video';
        if (kind === 'audio' && /\.(mp4|webm)$/i.test(file.name)) {
          var ext = /\.mp4$/i.test(file.name) ? '.m4a' : '.weba';
          file = new File([file], file.name.replace(/\.(mp4|webm)$/i, ext), { type: file.type });
        }
        attach(state, file, kind);
      };

      if (window.visualViewport) {
        var syncViewport = function () {
          var height = window.visualViewport.height;
          var active = window.visualViewport.scale === 1 && window.innerHeight - height > 120;
          var nearBottom = state.scroll.scrollHeight - state.scroll.scrollTop - state.scroll.clientHeight < 48;
          state.root.classList.toggle('day-summary-keyboard', active);
          if (active) state.root.style.setProperty('--day-summary-screen', Math.round(height) + 'px');
          else state.root.style.removeProperty('--day-summary-screen');
          if (nearBottom) state.scroll.scrollTop = state.scroll.scrollHeight;
        };
        window.visualViewport.addEventListener('resize', syncViewport, { signal: state.events.signal });
      }
      state.more.onclick = state.older.onclick = function () { load(state, true); };
      load(state, false);
    },
    leave: function () {
      if (!view) return;
      view.closed = true;
      view.events.abort();
      cancelCapture(view);
      clearAttachment(view);
      view = null;
    }
  });
})();
