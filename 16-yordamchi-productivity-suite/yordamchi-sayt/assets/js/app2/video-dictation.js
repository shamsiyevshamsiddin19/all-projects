(function () {
  'use strict';

  const SITE = 'https://y.shamsiyev.uz';
  const CHANNEL = 'yd-player';
  const EXTENSION = 'yd-dictation-extension';
  const MAX_TRACK = 2000000;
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

  function timestamp(value) {
    const match = /^(?:(\d+):)?(\d{1,3}):(\d{2})[.,](\d{3})$/.exec(value);
    if (!match || +match[3] > 59 || (match[1] && +match[2] > 59)) return NaN;
    return (+match[1] || 0) * 3600 + +match[2] * 60 + +match[3] + +match[4] / 1000;
  }

  function captionText(value) {
    const decoder = document.createElement('textarea');
    const plain = value.replace(/<[^>]*>/g, '');
    decoder.innerHTML = plain;
    return decoder.value.replace(/\s+/g, ' ').trim();
  }

  function parseTrack(text) {
    const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const cues = [];
    for (const block of normalized.split(/\n[ \t]*\n/)) {
      if (/^(NOTE|STYLE|REGION)(\s|$)/.test(block.trimStart())) continue;
      const lines = block.split('\n');
      const i = lines.findIndex(line => line.includes('-->'));
      if (i < 0) continue;
      const match = /^\s*(\S+)\s+-->\s+(\S+)/.exec(lines[i]);
      if (!match) continue;
      cues.push({ start: timestamp(match[1]), end: timestamp(match[2]),
        text: captionText(lines.slice(i + 1).join(' ')) });
    }
    return buildSegments(cues, true);
  }

  function parseYoutubeTranscript(text) {
    const entries = [];
    let start = NaN;
    let parts = [];
    const flush = () => {
      const caption = captionText(parts.join(' '));
      if (Number.isFinite(start) && caption && !/^\[[^\]]+\]$/.test(caption)) {
        entries.push({ start, text: caption });
      }
    };

    for (const raw of text.replace(/[\u200e\u200f\u202a-\u202e]/g, '').split(/\r?\n/)) {
      const line = raw.trim();
      const match = /^((?:\d+:)?\d{1,3}:\d{2})(?:\s+([\s\S]+))?$/.exec(line);
      if (match) {
        const next = timestamp(match[1] + '.000');
        if (!Number.isFinite(next) || next < start) continue;
        if (next !== start) {
          flush();
          start = next;
          parts = [];
        }
        if (match[2]) parts.push(match[2]);
      } else if (Number.isFinite(start) && line) {
        parts.push(line);
      }
    }
    flush();
    return transcriptSegments(entries);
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
        '<button type="submit" class="btn" data-yd="import"><span data-icon="download" data-icon-size="16"></span>YouTube subtitrini olish</button>' +
        '<button type="button" class="btn sec" data-yd="cancel" hidden>Bekor qilish</button></div></form>' +
        (!native ? '<div class="yd-extension-help" hidden><a href="/downloads/yordamchi-youtube-diktanti.zip" download>Kengaytmani yuklab olish</a>' +
          '<p class="muted">ZIP’ni oching. Chrome’da <code>chrome://extensions</code> → Developer mode → Load unpacked. ZIP’dan chiqqan jildni tanlab, bu sahifani yangilang.</p></div>' : '') +
        '<details class="yd-transcript" style="margin-top:12px">' +
        '<summary style="cursor:pointer;font-weight:700;padding-block:6px">YouTube transkripti</summary>' +
        '<p class="muted" style="margin:4px 0 9px">YouTube’da «Transkriptni ko‘rsatish»ni oching va matnni vaqt belgilari bilan shu yerga joylang.</p>' +
        '<textarea class="textarea" name="transcript" rows="4" maxlength="' + MAX_TRACK + '" aria-label="YouTube transkripti" style="width:100%" placeholder="0:03&#10;Good to meet you.&#10;0:06&#10;How are you?"></textarea>' +
        '<button class="btn" type="button" data-yd="load-transcript" style="margin-top:8px">Transkript bilan boshlash</button></details>' +
        '<details style="margin-top:12px"><summary style="cursor:pointer;padding-block:6px">Subtitr fayli</summary>' +
        '<label class="btn sec yd-file"><span data-icon="upload" data-icon-size="16"></span>SRT / VTT yuklash' +
        '<input type="file" name="subtitles" aria-label="SRT yoki VTT faylini yuklash" accept=".srt,.vtt,text/vtt"></label></details>' +
        '<p class="yd-status muted" role="status"></p>' +
        (native ? '<p class="yd-browser"><a rel="noopener noreferrer" target="_blank" href="' + browser.href + '">Brauzerda ochish</a></p>' : '') +
        '<div class="yd-practice" hidden><div class="yd-viewer"></div>' +
        '<div class="yd-caption" lang="' + code + '"><span class="yd-caption-matched"></span><span class="yd-caption-remaining"></span></div>' +
        '<div class="yd-progress"><span class="yd-position"></span><span class="yd-time muted"></span></div>' +
        '<progress aria-label="Mashq jarayoni"></progress>' +
        '<div class="yd-actions yd-navigation">' +
        '<button class="btn sec" type="button" data-yd="previous">Oldingi</button>' +
        '<button class="btn" type="button" data-yd="play" disabled><span data-icon="play" data-icon-size="16"></span><span class="yd-play-label">Gapni eshitish</span></button>' +
        '<button class="btn sec" type="button" data-yd="next">Keyingi</button></div>' +
        '<form class="yd-answer"><label class="field"><span>Eshitgan gapingiz</span>' +
        '<textarea class="textarea" name="answer" rows="2" maxlength="700" lang="' + code + '" autocomplete="off" spellcheck="false"></textarea></label>' +
        '<div class="yd-actions"><button class="btn" type="submit">Tekshirish</button>' +
        '<button class="btn sec" type="button" data-yd="reveal">Subtitrni ko‘rsatish</button></div></form>' +
        '<div class="yd-feedback" aria-live="polite" hidden><small class="muted"></small><p></p></div>' +
        '<details class="yd-display"><summary>Subtitr ko‘rinishi</summary>' +
        '<label><span>Fon quyuqligi</span><input type="range" min="0" max="100" step="5" value="80" name="caption-opacity"></label></details></div></section>';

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
      let disposed = false, generation = 0, timer, playbackTimer;
      let request, extensionTimer;
      const player = new URL('/assets/js/video-dictation/player.html?v=caption-guide-1', native ? SITE : location.origin);

      if (params.url && videoId(params.url)) source.elements.url.value = params.url;
      const importButton = select('[data-yd="import"]');
      const cancelButton = select('[data-yd="cancel"]');
      const help = select('.yd-extension-help');
      const opacity = select('[name="caption-opacity"]');
      const preference = 'yd-caption-opacity';
      try { opacity.value = localStorage.getItem(preference) ?? opacity.value; } catch (_) {}
      function setOpacity() {
        feedback.style.setProperty('--yd-caption-opacity', opacity.value + '%');
      }
      setOpacity();
      opacity.oninput = () => {
        setOpacity();
        try { localStorage.setItem(preference, opacity.value); } catch (_) {}
      };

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
        feedback.hidden = !saved;
        if (saved) showFeedback(saved.label);
      }

      function renderCaption() {
        const current = segments[index];
        if (!current) return;
        const progress = captionProgress(input.value, current.text);
        select('.yd-caption-matched').textContent = progress.matched;
        select('.yd-caption-remaining').textContent = progress.remaining;
      }

      input.addEventListener('input', renderCaption);
      select('.yd-caption').addEventListener('click', () => input.focus());

      function showFeedback(label) {
        feedback.querySelector('small').textContent = label;
        feedback.querySelector('p').textContent = segments[index].text;
        feedback.hidden = false;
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
          writeStatus('Eshitgan gapingizni yozing.');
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

      select('[data-yd="load-transcript"]').onclick = () => {
        const id = getId();
        if (!id) return;
        const text = select('[name="transcript"]').value.trim();
        if (!text) return writeStatus('YouTube transkriptini vaqt belgilari bilan joylang.');
        const cues = parseYoutubeTranscript(text);
        if (!cues.length) return writeStatus('Vaqt belgilari topilmadi. YouTube transkriptida 0:15 kabi vaqtlar ko‘rinib tursin.');
        generation++;
        resetImport(true);
        openVideo(id, cues);
        practice.insertAdjacentHTML('afterbegin', '<p class="muted yd-browser-note">Manba — YouTube transkripti</p>');
      };

      const file = select('[name="subtitles"]');
      file.onchange = async () => {
        const selected = file.files[0], id = getId();
        file.value = '';
        if (!id || !selected) return;
        if (selected.size > MAX_TRACK) return writeStatus('Subtitr fayli 2 MB dan kichik bo‘lsin.');
        const current = ++generation;
        resetImport(true);
        try {
          const cues = parseTrack(await selected.text());
          if (!disposed && current === generation) openVideo(id, cues);
        } catch (error) {
          if (!disposed && current === generation) writeStatus(error.message);
        }
      };

      source.onsubmit = (event) => {
        event.preventDefault();
        const id = getId();
        if (!id || request) return;
        if (native || !window.isSecureContext) {
          return writeStatus('YouTube subtitrini olish uchun Chrome’da Yordamchi saytini oching.');
        }
        generation++;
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
      select('[data-yd="previous"]').onclick = () => { if (index > 0) { index--; renderSegment(); } };
      select('[data-yd="next"]').onclick = () => { if (index + 1 < segments.length) { index++; renderSegment(); } };
      select('.yd-answer').onsubmit = (event) => {
        event.preventDefault();
        if (!words(input.value).length || !segments[index]) return writeStatus('Avval javobingizni yozing.');
        const percentage = score(input.value, segments[index].text);
        const label = percentage === 100 ? 'To‘g‘ri' : percentage + '% moslik';
        attempts.set(index, { text: input.value, label });
        showFeedback(label);
        writeStatus('');
      };
      select('[data-yd="reveal"]').onclick = () => {
        if (segments[index]) showFeedback('Subtitr');
      };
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
