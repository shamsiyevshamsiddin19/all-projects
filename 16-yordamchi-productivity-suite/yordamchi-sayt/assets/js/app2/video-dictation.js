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

  App.view('video_dictation', {
    nav: 'languages',
    leave() { dispose(); },
    render(page, params) {
      const lang = params.lang === 'russian' ? 'russian' : 'english';
      const code = lang === 'russian' ? 'ru' : 'en';
      const browser = new URL('/#/video_dictation?lang=' + lang, SITE);
      const native = Boolean(window.YordamchiShell) || location.hostname === '127.0.0.1';
      page.innerHTML = '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button type="button" class="icon-btn ghost" data-act="go" data-arg=\'' +
        App.arg({ v: 'practice', p: { lang } }) + '\' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>YouTube diktanti</h1></div>' +
        '<section class="yd">' +
        '<form class="yd-source"><label class="field"><span>YouTube havolasi</span>' +
        '<input class="input" name="url" type="url" inputmode="url" placeholder="https://youtu.be/…" maxlength="500" required></label>' +
        '<div class="yd-actions">' +
        '<button type="submit" class="btn" data-yd="import"><span data-icon="download" data-icon-size="16"></span>Mashqni boshlash</button>' +
        '<button type="button" class="btn sec" data-yd="cancel" hidden>Bekor qilish</button></div></form>' +
        (!native ? '<div class="yd-extension-help" hidden><a href="/downloads/yordamchi-youtube-diktanti.zip" download>Kengaytmani yuklab olish</a>' +
          '<p class="muted">ZIP’ni oching. Chrome’da <code>chrome://extensions</code> → Developer mode → Load unpacked. ZIP’dan chiqqan jildni tanlab, bu sahifani yangilang.</p></div>' : '') +
        '<p class="yd-status muted" role="status"></p>' +
        (native ? '<p class="yd-browser"><a rel="noopener noreferrer" target="_blank" href="' + browser.href + '">Brauzerda ochish</a></p>' : '') +
        '<div class="yd-practice" hidden>' +
        '<div class="yd-progress"><span class="yd-position"></span><span class="yd-time muted"></span></div>' +
        '<progress aria-label="Mashq jarayoni"></progress>' +
        '<div class="yd-viewer"></div>' +
        '<div class="yd-caption" lang="' + code + '"><span class="yd-caption-matched"></span><span class="yd-caption-remaining"></span></div>' +
        '<div class="yd-actions yd-navigation">' +
        '<button class="btn sec" type="button" data-yd="previous">Oldingi</button>' +
        '<button class="btn" type="button" data-yd="play" disabled><span data-icon="play" data-icon-size="16"></span><span class="yd-play-label">Gapni eshitish</span></button>' +
        '<button class="btn sec" type="button" data-yd="next">Keyingi</button></div>' +
        '<form class="yd-answer"><label class="field yd-answer-field"><span class="yd-answer-label">Eshitgan gapingiz</span>' +
        '<textarea class="textarea" name="answer" rows="2" maxlength="700" lang="' + code + '" autocomplete="off" spellcheck="false" placeholder="Gapni shu yerga yozing…"></textarea></label>' +
        '<div class="yd-answer-footer"><div class="yd-answer-meta"><div class="yd-feedback" aria-live="polite" hidden></div>' +
        '<small class="yd-keyboard-hint muted">Enter · tekshirish / keyingi &nbsp; Ctrl+Enter · qayta eshitish</small></div>' +
        '<button class="btn" type="submit">Tekshirish</button></div></form></div></section>';

      const view = page.querySelector('.yd');
      const select = (selector) => view.querySelector(selector);
      const source = select('.yd-source');
      const status = select('.yd-status');
      const practice = select('.yd-practice');
      const input = select('[name="answer"]');
      const playButton = select('[data-yd="play"]');
      const feedback = select('.yd-feedback');
      const attempts = new Map();
      let iframe, segments = [], index = 0, ready = false, playing = false, token = 0;
      let disposed = false, timer, playbackTimer;
      let request, extensionTimer;
      const player = new URL('/assets/js/video-dictation/player.html?v=caption-guide-1', native ? SITE : location.origin);

      if (params.url && videoId(params.url)) source.elements.url.value = params.url;
      const importButton = select('[data-yd="import"]');
      const cancelButton = select('[data-yd="cancel"]');
      const help = select('.yd-extension-help');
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

      function receiveExtension(data) {
        if (!request || data.request !== request) return;
        if (data.type === 'available') {
          clearTimeout(extensionTimer);
          extensionTimer = setTimeout(() => {
            resetImport(true);
            writeStatus('YouTube oynasi ochilmadi. Qayta urinib ko‘ring.');
          }, 12000);
          extensionMessage('start', { video: videoId(source.elements.url.value.trim()), lang: code });
        } else if (data.type === 'opened') {
          clearTimeout(extensionTimer);
          extensionTimer = setTimeout(() => {
            resetImport(true);
            writeStatus('Vaqt tugadi. YouTube subtitrini olishni qayta bosing.');
          }, 5 * 60 * 1000);
          writeStatus('YouTube transkripti ochilmoqda…');
        } else if (data.type === 'progress') {
          writeStatus(data.status === 'language'
            ? 'YouTube oynasida mashq tilini tanlang va subtitrni yuboring.'
            : 'YouTube oynasida «Show transcript»ni oching va subtitrni yuboring.');
        } else if (data.type === 'captions') {
          resetImport();
          const id = videoId(source.elements.url.value.trim());
          if (data.video !== id || !Array.isArray(data.entries)) return;
          const cues = transcriptSegments(data.entries.slice(0, 4000).filter((entry) =>
            entry && Number.isFinite(entry.start) && entry.start >= 0 && typeof entry.text === 'string'), data.duration);
          if (!cues.length) return writeStatus('YouTube transkriptida mashq qilish uchun gaplar topilmadi.');
          openVideo(id, splitSentences(cues, code));
          practice.insertAdjacentHTML('afterbegin', '<p class="muted yd-browser-note">Manba · YouTube subtitri</p>');
        } else if (data.type === 'error') {
          resetImport();
          if (help && data.reason === 'disconnected') help.hidden = false;
          const errors = {
            closed: 'Subtitr olish oynasi yopildi. Qayta urinib ko‘ring.',
            dismissed: 'Subtitr olish oynasi yopildi. Qayta urinib ko‘ring.',
            disconnected: 'Kengaytmani o‘rnating yoki Chrome’da yoqib, sahifani yangilang.',
            unavailable: 'YouTube bu videoni ocholmadi. Boshqa videoni sinang.',
            'no-captions': 'YouTube bu video uchun subtitr bermadi. Subtitrli boshqa videoni sinang.',
          };
          writeStatus(errors[data.reason] || 'Kengaytma bilan aloqa uzildi. Sahifani yangilab qayta urinib ko‘ring.');
        }
      }

      function send(type, data = {}) {
        if (iframe) iframe.contentWindow.postMessage({ channel: CHANNEL, type, ...data }, player.origin);
      }

      function playLabel() {
        select('.yd-play-label').textContent = playing ? 'To‘xtatish' : 'Gapni eshitish';
        playButton.disabled = !ready;
      }

      function writeStatus(text) { if (!disposed) status.textContent = text; }
      function renderSegment() {
        send('pause');
        clearTimeout(playbackTimer);
        token++;
        playing = false;
        playLabel();
        const current = segments[index];
        select('.yd-position').textContent = (index + 1) + ' / ' + segments.length + ' gap';
        const time = select('.yd-time');
        time.textContent = (current.estimated ? '≈ ' : '') + timeLabel(current.start) + ' – ' + timeLabel(current.end);
        time.title = current.estimated ? 'YouTube bu qator ichidagi gaplar uchun alohida vaqt belgilari bermagan.' : '';
        const bar = select('progress');
        bar.max = segments.length;
        bar.value = index + 1;
        select('[data-yd="previous"]').disabled = index === 0;
        select('[data-yd="next"]').disabled = index === segments.length - 1;
        const saved = attempts.get(index);
        input.value = saved ? saved.text : '';
        renderCaption();
        feedback.hidden = true;
        if (saved && Number.isFinite(saved.percentage)) showFeedback(saved.percentage);
        updateFeedbackButton();
      }

      function renderCaption() {
        const current = segments[index];
        if (!current) return;
        const progress = captionProgress(input.value, current.text);
        select('.yd-caption-matched').textContent = progress.matched;
        select('.yd-caption-remaining').textContent = progress.remaining;
      }

      input.addEventListener('input', () => {
        const saved = attempts.get(index);
        if (segments[index] && (!saved || saved.text !== input.value)) {
          attempts.set(index, { text: input.value });
          feedback.hidden = true;
        }
        renderCaption();
        updateFeedbackButton();
      });
      select('.yd-caption').addEventListener('click', () => input.focus());

      function showFeedback(percentage) {
        feedback.textContent = percentage === 100 ? 'To‘g‘ri' : percentage + '% moslik · qayta urinib ko‘ring';
        feedback.dataset.quality = percentage === 100 ? 'correct' : 'retry';
        feedback.hidden = false;
      }

      function updateFeedbackButton() {
        const saved = attempts.get(index);
        const complete = saved?.percentage === 100 && saved.text === input.value;
        select('.yd-answer button[type="submit"]').textContent =
          complete && index + 1 < segments.length ? 'Keyingi gap' : 'Tekshirish';
      }

      function moveSegment(delta) {
        const next = index + delta;
        if (next < 0 || next >= segments.length) return;
        index = next;
        renderSegment();
        input.focus({ preventScroll: true });
      }

      function receive(event) {
        if (event.source === window && event.origin === location.origin && event.data?.channel === EXTENSION) {
          receiveExtension(event.data);
          return;
        }
        if (event.origin !== player.origin || !iframe || event.source !== iframe.contentWindow) return;
        const data = event.data;
        if (!data || data.channel !== CHANNEL) return;
        if (data.type === 'ready') {
          clearTimeout(timer);
          ready = true;
          playLabel();
          writeStatus('');
        }
        if (data.type === 'finished' && data.token === token) {
          clearTimeout(playbackTimer);
          playing = false;
          playLabel();
          writeStatus('');
          input.focus({ preventScroll: true });
        }
        if (data.type === 'playing' && data.token === token) {
          clearTimeout(playbackTimer);
          playing = true;
          playLabel();
          writeStatus('');
        }
        if (data.type === 'blocked') writeStatus('Video ichidagi ijro tugmasini bosing.');
        if (data.type === 'error') {
          clearTimeout(timer);
          clearTimeout(playbackTimer);
          ready = false;
          playing = false;
          playLabel();
          writeStatus('YouTube videoni bu oynada ocholmadi. Joylashga ruxsat berilgan boshqa videoni sinang.');
        }
      }

      function openVideo(id, cues) {
        if (!cues.length) throw new Error('Vaqt belgilari bilan yozilgan subtitr topilmadi.');
        select('.yd-browser-note')?.remove();
        select('.yd-viewer').removeAttribute('aria-label');
        attempts.clear();
        segments = cues;
        index = 0;
        ready = false;
        practice.hidden = false;
        renderSegment();
        iframe = document.createElement('iframe');
        iframe.title = 'YouTube diktanti pleyeri';
        iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        iframe.allowFullscreen = true;
        player.searchParams.set('video', id);
        player.searchParams.set('parent', location.origin);
        iframe.src = player.href;
        select('.yd-viewer').replaceChildren(iframe);
        writeStatus('Video yuklanmoqda…');
        clearTimeout(timer);
        timer = setTimeout(() => writeStatus('YouTube pleyeri javob bermadi. Videoni qayta yuklang yoki brauzerda oching.'), 12000);
      }

      function getId() {
        const id = videoId(source.elements.url.value.trim());
        if (!id) writeStatus('To‘g‘ri YouTube havolasini kiriting.');
        return id;
      }

      source.onsubmit = (event) => {
        event.preventDefault();
        const id = getId();
        if (!id || request) return;
        if (native || !window.isSecureContext) {
          return writeStatus('YouTube subtitrini olish uchun Chrome’da Yordamchi saytini oching.');
        }
        if (playing) {
          send('pause');
          token++;
          clearTimeout(playbackTimer);
          playing = false;
          playLabel();
        }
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

      cancelButton.onclick = () => { resetImport(true); writeStatus('Subtitr olish bekor qilindi.'); };
      source.elements.url.oninput = () => {
        if (request) { resetImport(true); writeStatus(''); }
      };

      playButton.onclick = () => {
        if (!ready) return;
        if (playing) {
          send('pause');
          token++;
          clearTimeout(playbackTimer);
          playing = false;
          playLabel();
          return;
        }
        const segment = segments[index];
        send('play', { start: segment.start, end: segment.end, token: ++token });
        playing = true;
        playLabel();
        writeStatus('');
        playbackTimer = setTimeout(() => {
          playing = false;
          playLabel();
          writeStatus('Ijro boshlanmadi. Video ichidagi ijro tugmasini bosing.');
        }, 9000);
      };
      select('[data-yd="previous"]').onclick = () => moveSegment(-1);
      select('[data-yd="next"]').onclick = () => moveSegment(1);
      select('.yd-answer').onsubmit = (event) => {
        event.preventDefault();
        if (!words(input.value).length || !segments[index]) {
          feedback.textContent = 'Avval javobingizni yozing.';
          feedback.dataset.quality = 'retry';
          feedback.hidden = false;
          input.focus();
          return;
        }
        const previous = attempts.get(index);
        if (previous?.percentage === 100 && previous.text === input.value && index + 1 < segments.length) {
          moveSegment(1);
          return;
        }
        const percentage = score(input.value, segments[index].text);
        attempts.set(index, { text: input.value, percentage });
        showFeedback(percentage);
        updateFeedbackButton();
        writeStatus('');
      };
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
        event.preventDefault();
        if (event.ctrlKey || event.metaKey) {
          if (ready && !playing) playButton.click();
          return;
        }
        select('.yd-answer').requestSubmit();
      });
      window.addEventListener('message', receive);
      dispose = () => {
        disposed = true;
        resetImport(true);
        clearTimeout(timer);
        clearTimeout(playbackTimer);
        window.removeEventListener('message', receive);
        if (iframe) iframe.remove();
      };
    },
  });
})();
