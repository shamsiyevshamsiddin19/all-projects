'use strict';

const channel = 'yd-dictation-extension';

window.addEventListener('message', async (event) => {
  if (event.source !== window || event.origin !== location.origin) return;
  const data = event.data;
  if (data?.channel !== channel || !['ping', 'start', 'cancel'].includes(data.type)) return;
  if (data.type !== 'cancel' && !/^#\/video_dictation(?:\?|$)/.test(location.hash)) return;
  try {
    const response = await chrome.runtime.sendMessage({
      type: data.type, request: data.request, video: data.video, lang: data.lang
    });
    window.postMessage({ channel, ...response }, location.origin);
  } catch {
    window.postMessage({ channel, type: 'error', request: data.request, reason: 'disconnected' }, location.origin);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.channel === channel && /^#\/video_dictation(?:\?|$)/.test(location.hash)) {
    window.postMessage(message, location.origin);
  }
});
