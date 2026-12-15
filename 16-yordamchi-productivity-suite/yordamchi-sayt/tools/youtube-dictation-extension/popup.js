'use strict';

document.querySelector('.languages').onclick = async (event) => {
  const lang = event.target.closest('button')?.dataset.lang;
  if (!lang) return;
  const params = new URLSearchParams({ lang });
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url && new URL(tab.url);
    if (url?.origin === 'https://www.youtube.com' && ['/watch', '/shorts', '/live'].includes('/' + url.pathname.split('/')[1])) {
      params.set('url', url.href.split('#')[0]);
    }
    await chrome.tabs.create({ url: 'https://y.shamsiyev.uz/#/video_dictation?' + params });
    window.close();
  } catch {
    document.querySelector('#status').textContent = 'Sahifa ochilmadi. Qayta urinib ko‘ring.';
  }
};
