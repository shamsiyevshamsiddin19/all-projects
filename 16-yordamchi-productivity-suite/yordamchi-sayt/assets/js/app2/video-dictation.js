(function () {
  'use strict';

  const SITE = 'https://y.shamsiyev.uz';
  const CHANNEL = 'yd-player';
  const EXTENSION = 'yd-dictation-extension';
  let dispose = () => {};

  function videoId(input) {
    try {
      const url = new URL(input);
      if (!['https:', 'http:'].includes(url.protocol)) return '';
      const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
      const path = url.pathname.split('/').filter(Boolean);
      let id;
      if (host === 'youtu.be') id = path[0];
      if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        id = path[0] === 'watch' ? url.searchParams.get('v') :
          ['shorts', 'embed', 'live'].includes(path[0]) ? path[1] : '';
      }
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
    } catch (_) { return ''; }
  }

  function transcriptSegments(entries, duration) {
    return buildSegments(entries.map((entry, i) => {
      const next = entries[i + 1]?.start;
      const estimate = entry.start + Math.min(9, Math.max(1.3, words(entry.text).length / 2 + 0.35));
      const boundary = next ?? (Number.isFinite(duration) ? duration : Infinity);
      const end = next !== undefined && next - entry.start <= 12 ? next : Math.min(boundary, estimate);
      return { ...entry, end };
    }), true);
  }

  // Adjacent caption cues often contain fragments of the same sentence.
  function buildSegments(cues, merge) {
    const segments = [];
    const available = cues.filter(cue => Number.isFinite(cue.start) && Number.isFinite(cue.end) &&
      cue.start >= 0 && cue.end > cue.start && /[\p{L}\p{N}]/u.test(cue.text))
      .sort((a, b) => a.start - b.start);
    for (const cue of available.slice(0, 4000)) {
      const previous = segments[segments.length - 1];
      let snippet = cue.text.trim().slice(0, 700);
      if (previous && cue.start < previous.end) {
        if (previous.text === snippet) {
          previous.end = Math.max(previous.end, cue.end);
          continue;
        }
        if (merge && snippet.startsWith(previous.text + ' ')) snippet = snippet.slice(previous.text.length + 1);
      }
      if (previous && merge && cue.start <= previous.end + 0.8 &&
          cue.end - previous.start <= 15 && previous.text.length + snippet.length < 280 &&
          !/[.!?…][”"»’)]*$/.test(previous.text)) {
        previous.text += ' ' + snippet;
        previous.end = Math.max(previous.end, cue.end);
      } else {
        // Avoid replaying overlap between separate subtitle segments.
        if (previous && cue.start > previous.start) previous.end = Math.min(previous.end, cue.start);
        segments.push({ start: cue.start, end: cue.end, text: snippet });
      }
    }
    return segments;
  }

  function splitSentences(cues, language) {
    const segmenter = new Intl.Segmenter(language, { granularity: 'sentence' });
    return cues.flatMap((cue) => {
      const sentences = Array.from(segmenter.segment(cue.text), ({ segment }) => segment.trim())
        .filter((sentence) => words(sentence).length);
      if (sentences.length < 2) return [cue];
      const weights = sentences.map((sentence) => Math.max(5, sentence.length));
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let start = cue.start;
      let elapsedWeight = 0;
      return sentences.map((text, i) => {
        elapsedWeight += weights[i];
        const end = i === sentences.length - 1 ? cue.end :
          cue.start + (cue.end - cue.start) * elapsedWeight / total;
        const segment = { text, start, end, estimated: true };
        start = end;
        return segment;
      });
    });
  }

  function words(text) {
    return text.toLowerCase().normalize('NFC').replaceAll('ё', 'е').replace(/[’‘]/g, "'")
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];
  }

  // Matnning to‘g‘ri yozilgan qismini jonli ajratamiz. Tinish belgilari
  // baholashdagi kabi ixtiyoriy, katta-kichik harflar va ё/е teng.
  function captionProgress(typed, expected) {
    const normalize = (value) => value.normalize('NFC').toLowerCase().replaceAll('ё', 'е');
    const key = (char) => /[\p{L}\p{N}]/u.test(char) ? normalize(char) :
      /\s/u.test(char) ? ' ' : '';
    const entered = Array.from(normalize(typed).replace(/\s+/g, ' ').trimStart(), key).filter(Boolean);
    const reference = Array.from(expected.normalize('NFC'));
    let count = 0;
    let boundary = 0;
    for (let i = 0; i < reference.length; i++) {
      const char = key(reference[i]);
      if (!char) {
        if (count > 0 && count <= entered.length) boundary = i + 1;
        continue;
      }
      if (count >= entered.length || char !== entered[count]) break;
      count++;
      boundary = i + 1;
    }
    return {
      matched: reference.slice(0, boundary).join(''),
      remaining: reference.slice(boundary).join(''),
    };
  }

  // Yozilgan xato belgilar ham ko‘rinadi; kulrang asl gap o‘z joyida qoladi.
  function typingPresentation(typed, expected) {
    const progress = captionProgress(typed, expected);
    const letters = (text) => Array.from(text.normalize('NFC').replace(/\s+/g, ' ').trimStart())
      .filter(char => /[\p{L}\p{N}\s]/u.test(char));
    return { ...progress, wrong: letters(typed).slice(letters(progress.matched).length).join('') };
  }

  // Klaviatura boshqaruvi matn yozish bilan aralashib ketmasin.
  function shortcutAction(event, typing) {
    if (event.isComposing || event.repeat || event.metaKey || event.ctrlKey) return '';
    if (event.code === 'Escape' && typing) return 'blur';
    if (event.code === 'Enter' && !event.altKey && !event.shiftKey) return 'next';
    if (typing && !event.altKey) return '';
    if (!typing && event.altKey) return '';
    return ({ KeyQ: 'previous', KeyW: 'replay', KeyE: 'next', Space: 'toggle' })[event.code] || '';
  }

  // Clipboarddagi boshqa matnlar saqlanmaydi va hech qayerga yuborilmaydi.
  function youtubeClipboard(value) {
    const text = String(value || '').trim();
    return text.length <= 500 && videoId(text) ? text : '';
  }

  function score(typed, expected) {
    const a = words(typed), b = words(expected);
    let column = Array.from({ length: b.length + 1 }, (_, i) => i);
    a.forEach((word, i) => {
      const next = [i + 1];
      b.forEach((entry, j) => {
        next.push(Math.min(column[j + 1] + 1, next[j] + 1, column[j] + (word === entry ? 0 : 1)));
      });
      column = next;
    });
    return Math.round(100 * (1 - column[b.length] / Math.max(a.length, b.length, 1)));
  }

  function timeLabel(seconds) {
    return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  }

  const ENTRY = 'video_dictation';
  const PRACTICE = 'languages_video_dictation';
  const SESSION_KEY = 'yd-practice-session-v2';
  let activeSession = null;

  function header(back, lang) {
    return '<div class="topbar" style="margin:-16px -15px 12px">' +
      '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
      App.arg({ v: back, p: { lang } }) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
      '<h1>YouTube diktanti</h1></div>';
  }

  function storeSession(session) {
    activeSession = session;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (_) {}
  }

  function getSession(id, lang) {
    let session = activeSession;
    if (!session || session.id !== id || session.lang !== lang) {
      try { session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (_) { session = null; }
    }
    if (!session || session.id !== id || session.lang !== lang || !Array.isArray(session.cues) ||
        !session.cues.length || session.cues.length > 4000 ||
        !session.cues.every(cue => cue && Number.isFinite(cue.start) && Number.isFinite(cue.end) &&
          cue.start >= 0 && cue.end > cue.start && typeof cue.text === 'string')) return null;
    return session;
  }

  App.view(ENTRY, {
    nav: 'languages',
    leave() { dispose(); },
    render(page, params) {
      const lang = params.lang === 'russian' ? 'russian' : 'english';
      const code = lang === 'russian' ? 'ru' : 'en';
      const native = Boolean(window.YordamchiShell) || location.hostname === '127.0.0.1';
      const browser = new URL('/#/video_dictation?lang=' + lang, SITE);
      page.innerHTML = header('practice', lang) +
        '<section class="yd yd-entry"><form class="yd-source" autocomplete="off">' +
        '<label class="field"><span>YouTube havolasi</span>' +
        '<input class="input" name="yd-video-link" type="url" inputmode="url" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="https://youtu.be/…" maxlength="500" required></label>' +
        '<div class="yd-actions"><button type="submit" class="btn" data-yd="import"><span data-icon="download" data-icon-size="16"></span>Mashqni boshlash</button>' +
        '<button type="button" class="btn sec" data-yd="cancel" hidden>Bekor qilish</button></div></form>' +
        (!native ? '<div class="yd-extension-help" hidden><a href="/downloads/yordamchi-youtube-diktanti.zip?v=1.1.0" download>Kengaytmani yuklab olish</a>' +
          '<p class="muted">Chrome kengaytmasini yoqing va sahifani yangilang.</p></div>' :
          '<p class="yd-browser"><a rel="noopener noreferrer" target="_blank" href="' + browser.href + '">Chrome brauzerida ochish</a></p>') +
        '<p class="yd-status muted" role="status"></p></section>';

      const view = page.querySelector('.yd-entry');
      const select = selector => view.querySelector(selector);
      const source = select('.yd-source');
      const urlInput = source.querySelector('input');
      const status = select('.yd-status');
      const importButton = select('[data-yd="import"]');
      const cancelButton = select('[data-yd="cancel"]');
      const help = select('.yd-extension-help');
      let alive = true, request = null, extensionTimer, requestedVideo = '', userEdited = false;
      let clipboardRead = false;

      if (params.url && videoId(params.url)) urlInput.value = params.url;
      async function fillClipboard() {
        if (!alive || clipboardRead || userEdited || urlInput.value || !document.hasFocus() ||
            !navigator.clipboard?.readText) return;
        clipboardRead = true;
        try {
          const value = youtubeClipboard(await navigator.clipboard.readText());
          if (alive && !userEdited && !urlInput.value && value) urlInput.value = value;
        } catch (_) { /* Ruxsat bo‘lmasa oddiy qo‘lda kiritish ishlaydi. */ }
      }
      void fillClipboard();
      window.addEventListener('focus', fillClipboard);
      const writeStatus = text => { if (alive) status.textContent = text; };
      function extensionMessage(type, detail = {}) {
        window.postMessage({ channel: EXTENSION, type, request, ...detail }, location.origin);
      }
      function resetImport(notify = false) {
        if (notify && request) extensionMessage('cancel');
        request = null;
        clearTimeout(extensionTimer);
        importButton.disabled = false;
        cancelButton.hidden = true;
      }
      function receive(event) {
        if (event.source !== window || event.origin !== location.origin) return;
        const data = event.data;
        if (!request || data?.channel !== EXTENSION || data.request !== request) return;
        if (data.type === 'available') {
          clearTimeout(extensionTimer);
          extensionTimer = setTimeout(() => { resetImport(true); writeStatus('YouTube oynasi ochilmadi. Qayta urinib ko‘ring.'); }, 12000);
          extensionMessage('start', { video: requestedVideo, lang: code });
        } else if (data.type === 'opened') {
          clearTimeout(extensionTimer);
          extensionTimer = setTimeout(() => { resetImport(true); writeStatus('Vaqt tugadi. Qayta urinib ko‘ring.'); }, 5 * 60 * 1000);
          writeStatus('YouTube subtitrlari olinmoqda…');
        } else if (data.type === 'progress') {
          writeStatus(data.status === 'language' ? 'YouTube oynasida mashq tilini tanlang.' : 'YouTube oynasida transkriptni oching.');
        } else if (data.type === 'captions') {
          if (data.video !== requestedVideo || !Array.isArray(data.entries)) return;
          const id = requestedVideo;
          resetImport();
          const cues = transcriptSegments(data.entries.slice(0, 4000).filter(entry =>
            entry && Number.isFinite(entry.start) && entry.start >= 0 && typeof entry.text === 'string'), data.duration);
          const sentences = splitSentences(cues, code).slice(0, 4000);
          if (!sentences.length) return writeStatus('Mashq qilish uchun subtitr topilmadi.');
          storeSession({ id, lang, cues: sentences, duration: data.duration });
          App.go(PRACTICE, { lang, video: id });
        } else if (data.type === 'error') {
          resetImport();
          if (help && data.reason === 'disconnected') help.hidden = false;
          const errors = {
            closed: 'Subtitr olish oynasi yopildi. Qayta urinib ko‘ring.',
            dismissed: 'Subtitr olish bekor qilindi.',
            disconnected: 'Chrome kengaytmasini yoqing va sahifani yangilang.',
            unavailable: 'YouTube bu videoni ocholmadi.',
            'no-captions': 'YouTube bu video uchun subtitr bermadi.',
          };
          writeStatus(errors[data.reason] || 'Kengaytma bilan aloqa uzildi. Qayta urinib ko‘ring.');
        }
      }
      source.onsubmit = event => {
        event.preventDefault();
        const id = videoId(urlInput.value.trim());
        if (!id) return writeStatus('To‘g‘ri YouTube havolasini kiriting.');
        if (request) return;
        if (native || !window.isSecureContext) return writeStatus('Mashqni Chrome brauzerida oching.');
        requestedVideo = id;
        request = crypto.randomUUID();
        importButton.disabled = true;
        cancelButton.hidden = false;
        if (help) help.hidden = true;
        writeStatus('Chrome kengaytmasiga ulanmoqda…');
        extensionTimer = setTimeout(() => {
          resetImport(true);
          if (help) help.hidden = false;
          writeStatus('Yordamchi kengaytmasi topilmadi.');
        }, 3000);
        extensionMessage('ping');
      };
      urlInput.addEventListener('input', () => {
        userEdited = true;
        if (request) { resetImport(true); writeStatus(''); }
      });
      cancelButton.onclick = () => { resetImport(true); writeStatus('Subtitr olish bekor qilindi.'); };
      window.addEventListener('message', receive);
      dispose = () => {
        alive = false;
        resetImport(true);
        window.removeEventListener('message', receive);
        window.removeEventListener('focus', fillClipboard);
      };
    },
  });

  App.view(PRACTICE, {
    nav: 'languages',
    fullscreen: true,
    leave() { dispose(); },
    render(page, params) {
      const lang = params.lang === 'russian' ? 'russian' : 'english';
      const code = lang === 'russian' ? 'ru' : 'en';
      const id = params.video;
      const session = getSession(id, lang);
      if (!session) {
        setTimeout(() => App.go(ENTRY, { lang, ...(id && /^[\w-]{11}$/.test(id) ? { url: 'https://www.youtube.com/watch?v=' + id } : {}) }), 0);
        return;
      }
      const segments = session.cues;
      page.innerHTML = header(ENTRY, lang) + '<section class="yd yd-practice" tabindex="-1">' +
        '<div class="yd-progress"><span class="yd-position"></span><span class="yd-time muted"></span></div>' +
        '<progress aria-label="Mashq jarayoni"></progress>' +
        '<div class="yd-viewer"></div>' +
        '<p class="yd-status muted" role="status"></p>' +
        '<div class="yd-typing" lang="' + code + '"><label class="yd-caption"><span class="yd-caption-display" aria-hidden="true">' +
        '<span class="yd-caption-matched"></span><span class="yd-caption-wrong"></span><span class="yd-caption-caret"></span><span class="yd-caption-remaining"></span></span>' +
        '<textarea name="answer" rows="1" maxlength="700" aria-label="Subtitrni shu yerga yozing" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea></label>' +
        '<div class="yd-feedback" aria-live="polite"></div></div>' +
        '<div class="yd-actions yd-navigation">' +
        '<button class="btn sec" type="button" data-yd="previous" aria-label="Oldingi gap (Q)"><span data-icon="arrowLeft" data-icon-size="18"></span><kbd>Q</kbd></button>' +
        '<button class="btn sec" type="button" data-yd="replay" aria-label="Hozirgi gapni qayta eshitish (W)"><span data-icon="refresh" data-icon-size="18"></span><kbd>W</kbd></button>' +
        '<button class="btn" type="button" data-yd="play" disabled><span class="yd-play-label">Ijro etish</span><kbd>Space</kbd></button>' +
        '<button class="btn sec" type="button" data-yd="next" aria-label="Keyingi gap (E)"><span data-icon="arrowLeft" data-icon-size="18" style="display:inline-flex;transform:rotate(180deg)"></span><kbd>E</kbd></button></div>' +
        '<small class="yd-keyboard-hint muted">Enter — keyingi gap · Esc — klaviatura boshqaruvi · yozayotganda Alt+Q/W/E/Space</small></section>';

      const view = page.querySelector('.yd-practice');
      const select = selector => view.querySelector(selector);
      const input = select('[name="answer"]');
      const feedback = select('.yd-feedback');
      const status = select('.yd-status');
      const playButton = select('[data-yd="play"]');
      const attempts = new Map();
      const player = new URL('/assets/js/video-dictation/player.html?v=sentence-mode-2', location.origin);
      player.searchParams.set('video', id);
      player.searchParams.set('parent', location.origin);
      let index = 0, ready = false, playing = false, finished = false, active = false, token = 0;
      let currentTime = segments[0].start, duration = Number(session.duration) || 0;
      let focusWriting = true;
      let alive = true, timer, playbackTimer;
      const iframe = document.createElement('iframe');
      iframe.title = 'YouTube diktanti pleyeri';
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      iframe.src = player.href;
      select('.yd-viewer').append(iframe);

      function send(type, detail = {}) {
        iframe.contentWindow?.postMessage({ channel: CHANNEL, type, ...detail }, player.origin);
      }
      function writeStatus(text) { if (alive) status.textContent = text; }
      function playLabel() {
        select('.yd-play-label').textContent = playing ? 'Pauza' : 'Ijro etish';
        playButton.disabled = !ready;
        select('[data-yd="replay"]').disabled = !ready;
        select('[data-yd="previous"]').disabled = !ready || index === 0;
        select('[data-yd="next"]').disabled = !ready || index === segments.length - 1;
      }
      function updateTimeline() {
        select('progress').max = Math.max(duration, segments.at(-1).end);
        select('progress').value = currentTime;
        select('.yd-time').textContent = timeLabel(currentTime) + (duration > 0 ? ' / ' + timeLabel(duration) : '');
      }
      function renderCaption() {
        const progress = typingPresentation(input.value, segments[index].text);
        select('.yd-caption-matched').textContent = progress.matched;
        select('.yd-caption-wrong').textContent = progress.wrong;
        select('.yd-caption-remaining').textContent = progress.remaining;
      }
      function showFeedback(percentage) {
        feedback.textContent = Number.isFinite(percentage) ? (percentage === 100 ? 'To‘g‘ri' : percentage + '% moslik') : '';
        feedback.dataset.quality = percentage === 100 ? 'correct' : 'retry';
      }
      function renderSegment() {
        select('.yd-position').textContent = (index + 1) + ' / ' + segments.length + ' gap';
        const saved = attempts.get(index);
        input.value = saved?.text || '';
        renderCaption();
        showFeedback(saved?.percentage);
        updateTimeline();
        playLabel();
      }
      function saveInput(check = false) {
        const expected = segments[index].text;
        const progress = typingPresentation(input.value, expected);
        const complete = input.value.trim() && !progress.remaining && !progress.wrong;
        const percentage = (check || complete) && input.value.trim() ? score(input.value, expected) : undefined;
        attempts.set(index, { text: input.value, percentage });
        renderCaption();
        showFeedback(percentage);
      }
      function startSegment(next, focusInput = true) {
        if (!ready || next < 0 || next >= segments.length) return;
        clearTimeout(playbackTimer);
        index = next;
        focusWriting = focusInput;
        const cue = segments[index];
        currentTime = cue.start;
        finished = false;
        active = true;
        playing = true;
        token++;
        renderSegment();
        send('segment', { start: cue.start, end: cue.end, token });
        writeStatus('');
        playbackTimer = setTimeout(() => {
          playing = false;
          playLabel();
          writeStatus('Ijro etish tugmasini bosing.');
        }, 9000);
        (focusWriting ? input : view).focus({ preventScroll: true });
      }
      function toggle(focusInput = true) {
        if (!ready) return;
        if (playing) {
          send('pause', { token });
          playing = false;
          clearTimeout(playbackTimer);
        } else if (!active || finished) {
          startSegment(index, focusInput);
          return;
        } else {
          send('play', { token });
          playing = true;
        }
        playLabel();
        focusWriting = focusInput;
        (focusWriting ? input : view).focus({ preventScroll: true });
      }
      function action(name, focusInput = true) {
        if (name === 'blur') { focusWriting = false; input.blur(); view.focus({ preventScroll: true }); return; }
        if (!ready) return;
        if (name === 'previous') startSegment(index - 1, focusInput);
        if (name === 'replay') startSegment(index, focusInput);
        if (name === 'toggle') toggle(focusInput);
        if (name === 'next') {
          saveInput(true);
          if (index + 1 < segments.length) startSegment(index + 1, focusInput);
          else {
            send('pause', { token });
            playing = false;
            finished = true;
            playLabel();
            writeStatus('Mashq yakunlandi.');
          }
        }
      }
      function keydown(event) {
        const typing = event.target === input;
        if (!typing && event.target?.matches?.('input, textarea, [contenteditable="true"]')) return;
        const name = shortcutAction(event, typing);
        if (!name) return;
        event.preventDefault();
        action(name, typing || event.code === 'Enter');
      }
      function receive(event) {
        if (event.origin !== player.origin || event.source !== iframe.contentWindow) return;
        const data = event.data;
        if (!data || data.channel !== CHANNEL) return;
        if (data.type === 'ready') {
          clearTimeout(timer);
          ready = true;
          playLabel();
          startSegment(0);
          return;
        }
        if (data.type === 'error') {
          clearTimeout(timer);
          clearTimeout(playbackTimer);
          ready = false;
          playing = false;
          playLabel();
          writeStatus('YouTube bu videoni ichki pleyerda ocholmadi.');
          return;
        }
        if (data.token !== token) return;
        if (data.type === 'time' && Number.isFinite(data.time)) {
          currentTime = Math.max(segments[index].start, Math.min(segments[index].end, data.time));
          if (Number.isFinite(data.duration) && data.duration > 0) duration = data.duration;
          updateTimeline();
        }
        if (data.type === 'playing') { clearTimeout(playbackTimer); playing = true; writeStatus(''); }
        if (data.type === 'paused' || data.type === 'finished' || data.type === 'blocked') {
          clearTimeout(playbackTimer);
          playing = false;
          finished = data.type === 'finished';
          if (finished) {
            currentTime = segments[index].end;
            updateTimeline();
            (focusWriting ? input : view).focus({ preventScroll: true });
          }
          if (data.type === 'blocked') writeStatus('Ijro etish tugmasini bosing.');
        }
        playLabel();
      }
      input.addEventListener('input', () => saveInput());
      input.addEventListener('compositionend', () => saveInput());
      input.addEventListener('focus', () => { focusWriting = true; });
      input.addEventListener('click', () => input.setSelectionRange(input.value.length, input.value.length));
      select('[data-yd="previous"]').onclick = () => action('previous');
      select('[data-yd="next"]').onclick = () => action('next');
      select('[data-yd="replay"]').onclick = () => action('replay');
      playButton.onclick = () => action('toggle');
      window.addEventListener('keydown', keydown);
      window.addEventListener('message', receive);
      renderSegment();
      writeStatus('Video yuklanmoqda…');
      timer = setTimeout(() => writeStatus('YouTube pleyeri javob bermadi.'), 12000);
      dispose = () => {
        alive = false;
        clearTimeout(timer);
        clearTimeout(playbackTimer);
        window.removeEventListener('keydown', keydown);
        window.removeEventListener('message', receive);
        iframe.remove();
      };
    },
  });
})();
