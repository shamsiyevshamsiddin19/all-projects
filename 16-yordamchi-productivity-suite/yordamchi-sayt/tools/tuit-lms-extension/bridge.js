'use strict';

(() => {
  const request = 'yordamchi:tuit-lms:request';
  const update = 'yordamchi:tuit-lms:update';

  async function publish(type) {
    try {
      const payload = await chrome.runtime.sendMessage({type});
      if (payload) window.dispatchEvent(new CustomEvent(update, {detail: payload}));
    } catch (_) {
      // The extension may have been reloaded while this tab was open.
    }
  }

  window.addEventListener(request, (event) => { publish(event.detail === 'sync' ? 'sync' : 'read'); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.snapshot || changes.status || changes.enabled)) publish('read');
  });
  publish('read');
})();
