(async function () {
  'use strict';

  const request = /^#yordamchi-diktant=([a-f\d-]{36})$/.exec(location.hash)?.[1];
  if (!request) return;
  const video = new URL(location.href).searchParams.get('v');
  const message = (type, detail = {}) => chrome.runtime.sendMessage({ type, request, ...detail });
  const job = await message('read-job').catch(() => null);
  if (!job?.lang) return;

  const language = job.lang === 'ru' ? 'Rus tili' : 'Ingliz tili';
  const matchesLanguage = job.lang === 'ru' ? /russian|русск|\brus\b/i : /english|английск|ingliz/i;
  const knownLanguage = /english|russian|ingliz|\brus\b|русск|английск|spanish|german|french|uzbek|hindi|korean|japanese|portuguese|chinese|arabic|turkish/i;
  const rowSelector = 'ytd-transcript-segment-renderer, transcript-segment-view-model, yt-transcript-segment-view-model, .ytwTranscriptSegmentViewModelHost';
  const panelSelector = 'ytd-transcript-renderer, ytd-transcript-search-panel-renderer, transcript-view-model, yt-transcript-view-model, [target-id*="transcript"]';
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const stillOnVideo = () => new URL(location.href).searchParams.get('v') === video;

  function visible(element) {
    return element?.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
  }

  function readRows(rows) {
    const entries = new Map();
    for (const row of rows) {
      const stamp = row.querySelector('.segment-timestamp, [class*="egment"][class*="imestamp"]')?.textContent;
      const text = row.querySelector('.segment-text, :scope > [role="text"], .ytAttributedStringHost')?.textContent;
      const parts = stamp?.replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim().split(':');
      if (!text?.trim() || !parts || parts.length < 2 || parts.length > 3 ||
          !parts.every(part => /^\d+$/.test(part)) || parts.slice(1).some(part => +part >= 60)) continue;
      const displayedStart = parts.reduce((seconds, part) => seconds * 60 + Number(part), 0);
      const startMs = row.getAttribute('data-start-ms');
      const endMs = row.getAttribute('data-end-ms');
      const start = startMs !== null && Number.isFinite(Number(startMs)) &&
        Math.abs(Number(startMs) / 1000 - displayedStart) < 1.1 ? Number(startMs) / 1000 : displayedStart;
      const end = endMs !== null && Number.isFinite(Number(endMs)) && Number(endMs) / 1000 > start
        ? Number(endMs) / 1000 : undefined;
      const value = text.replace(/\s+/g, ' ').trim();
      const boundary = /^\[[^\]]+\]$/.test(value);
      const previous = entries.get(start);
      const item = { start, text: value, boundary, ...(end ? { end } : {}) };
      if (!previous || (previous.boundary && !boundary)) entries.set(start, item);
      else if (!previous.boundary && !boundary && previous.text !== value) {
        previous.text += ' ' + value;
        if (end) previous.end = Math.max(previous.end || 0, end);
      }
      if (entries.size === 4000) break;
    }
    return Array.from(entries.values()).sort((a, b) => a.start - b.start);
  }

  function transcriptButton() {
    const direct = Array.from(document.querySelectorAll(
      'ytd-video-description-transcript-section-renderer button, transcript-section-view-model button, [class*="ranscriptSection"] button'
    )).find(visible);
    return direct || Array.from(document.querySelectorAll('#description button, #description-inline-expander button'))
      .find((button) => visible(button) &&
        /show transcript|показать (текст|расшифровку)|transkriptni ko.rsatish/i.test(button.textContent + ' ' + button.getAttribute('aria-label')));
  }

  let overlay, status, sendButton, cancelled = false, busy = false;
  function showOverlay(text) {
    if (!overlay) {
      overlay = document.createElement('aside');
      overlay.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
      const root = overlay.attachShadow({ mode: 'closed' });
      root.innerHTML = `<style>
        section{box-sizing:border-box;width:min(340px,calc(100vw - 32px));background:#171717;color:#eee;
          border:1px solid #444;border-radius:14px;padding:15px 16px;font:14px/1.5 system-ui,sans-serif;
          box-shadow:0 12px 36px #0008}
        header{display:flex;justify-content:space-between;align-items:center;gap:8px}
        p{margin:8px 0 12px;color:#c7c7c7} button{font:inherit;cursor:pointer;border:0;border-radius:8px;padding:8px 12px}
        button:focus-visible{outline:2px solid #90bbff;outline-offset:2px}
        .close{background:transparent;color:inherit;padding:2px 8px;font-size:19px}
        .send{font-weight:650;background:#f2f2f2;color:#141414}.send:disabled{opacity:.6}
      </style><section><header><strong>Yordamchi diktanti</strong>
      <button class="close" type="button" aria-label="Oynani yopish">×</button></header>
      <p role="status"></p><button class="send" type="button">Subtitrni Yordamchiga yuborish</button></section>`;
      status = root.querySelector('p');
      sendButton = root.querySelector('.send');
      root.querySelector('.close').onclick = () => {
        cancelled = true;
        overlay.remove();
        void message('dismiss').catch(() => {});
      };
      sendButton.onclick = () => {
        if (!busy) void collect(true);
      };
      document.body.append(overlay);
    }
    status.textContent = text;
  }

  async function collect(manual = false) {
    busy = true;
    if (sendButton) sendButton.disabled = true;
    let descriptionOpened = false, transcriptOpened = false, languageOpened = false;
    let clickedLanguage = false, previousSignature = '', stableAt = 0, clickedAt = 0;
    let needsLanguage = false;
    try {
      for (let i = 0; i < (manual ? 24 : 48) && stillOnVideo() && !cancelled; i++) {
        const playerError = document.querySelector('.yt-playability-error-supported-renderers');
        if (visible(playerError) && playerError.innerText.trim()) {
          await message('progress', { status: 'unavailable' });
          return;
        }
        const player = document.querySelector('#movie_player video, video.html5-main-video');
        if (player && !player.paused) player.pause();
        const rows = Array.from(document.querySelectorAll(rowSelector));
        const panel = rows.find(visible)?.closest(panelSelector);
        if (panel || rows.some(visible)) {
          const activeRows = panel ? Array.from(panel.querySelectorAll(rowSelector)) : rows;
          const picker = panel?.querySelector(
            'ytd-transcript-footer-renderer button, ytd-sort-filter-sub-menu-renderer button, button[aria-haspopup="listbox"], button[aria-haspopup="menu"]'
          );
          const label = picker && (picker.innerText || picker.getAttribute('aria-label') || '').trim();
          needsLanguage = Boolean(label && knownLanguage.test(label) && !matchesLanguage.test(label));
          if (!manual && needsLanguage && !languageOpened && visible(picker)) {
            picker.click();
            languageOpened = true;
          }
          if (languageOpened && !clickedLanguage) {
            const option = Array.from(document.querySelectorAll('tp-yt-paper-item, [role="option"], [role="menuitem"], [role="menuitemradio"]'))
              .find((item) => visible(item) && matchesLanguage.test(item.textContent));
            if (option) {
              option.click();
              clickedLanguage = true;
              clickedAt = Date.now();
              stableAt = 0;
            }
          }
          const entries = readRows(activeRows);
          if (!knownLanguage.test(label || '') && entries.length) {
            const sample = entries.filter(entry => !entry.boundary).slice(0, 20).map(({ text }) => text).join(' ');
            const latin = (sample.match(/\p{Script=Latin}/gu) || []).length;
            const cyrillic = (sample.match(/\p{Script=Cyrillic}/gu) || []).length;
            if (job.lang === 'ru') {
              needsLanguage = latin >= cyrillic;
            } else {
              const sampleWords = sample.match(/\p{L}+/gu) || [];
              const enHits = (sample.match(/\b(?:the|and|to|of|in|is|you|that|it|for|was|on|are|with|this|have|be|not|but|they|we|he|she|at|from|by|or|as|do|can|will|what|so|if|my|your|all|about|just|like|one|out|up)\b/gi) || []).length;
              const nonEnMarks = (sample.match(/[ñ¿¡ßäöüçğışəўқҳ]/gi) || []).length;
              needsLanguage = cyrillic >= latin || nonEnMarks >= 3 || (sampleWords.length >= 15 && enHits === 0);
            }
          }
          const signature = JSON.stringify([entries.length, entries[0], entries.at(-1)]);
          if (signature !== previousSignature) {
            stableAt = Date.now();
            previousSignature = signature;
          }
          if ((manual || !needsLanguage) && entries.some(entry => !entry.boundary) && Date.now() - stableAt >= 500 &&
              Date.now() - clickedAt >= 1000) {
            const result = await message('captions', { entries, duration: player?.duration });
            if (!result?.ok) throw new Error('transfer');
            cancelled = true;
            overlay?.remove();
            return;
          }
        } else if (!transcriptOpened) {
          const button = transcriptButton();
          if (button) {
            button.click();
            transcriptOpened = true;
          } else if (!descriptionOpened) {
            const expand = document.querySelector('#description-inline-expander #expand, #description #expand');
            if (visible(expand)) {
              expand.click();
              descriptionOpened = true;
            }
          }
        }
        await wait(250);
      }
      if (!stillOnVideo() || cancelled) return;
      const text = needsLanguage
        ? language + ' subtitrini transkript menyusidan tanlang, keyin yuboring.'
        : 'Video tavsifidan «Show transcript»ni oching. Transkript ko‘rinsa, shu yerdan yuboring.';
      const cc = document.querySelector('#movie_player .ytp-subtitles-button');
      const missing = !transcriptOpened && cc?.getAttribute('aria-disabled') === 'true';
      showOverlay(missing ? 'YouTube bu video uchun subtitr bermadi. Subtitrli boshqa videoni sinang.' : text);
      sendButton.hidden = missing;
      await message('progress', { status: needsLanguage ? 'language' : missing ? 'no-captions' : 'manual' }).catch(() => {});
    } catch {
      if (stillOnVideo() && !cancelled) showOverlay('Subtitr yuborilmadi. Yordamchida mashq sahifasi ochiqligini tekshiring va qayta urinib ko‘ring.');
    } finally {
      busy = false;
      if (sendButton) sendButton.disabled = false;
    }
  }

  document.addEventListener('yt-navigate-start', () => {
    if (!stillOnVideo()) {
      cancelled = true;
      overlay?.remove();
    }
  });
  await collect();
})();
