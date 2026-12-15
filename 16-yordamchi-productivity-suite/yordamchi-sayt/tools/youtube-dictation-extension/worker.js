'use strict';

const SITE = 'https://y.shamsiyev.uz';
const YOUTUBE = 'https://www.youtube.com';
const CHANNEL = 'yd-dictation-extension';
const TTL = 5 * 60 * 1000;
const prefix = 'dictation:';
const validId = (value) => typeof value === 'string' && /^[\w-]{11}$/.test(value);
const validRequest = (value) => typeof value === 'string' && /^[a-f\d-]{36}$/.test(value);

const key = (request) => prefix + request;
async function lookup(request) {
  const name = key(request);
  const job = (await chrome.storage.session.get(name))[name];
  if (!job) return null;
  if (Date.now() - job.started < TTL) return job;
  await chrome.storage.session.remove(name);
  return null;
}

async function tell(job, request, type, detail = {}) {
  await chrome.tabs.sendMessage(job.siteTab, { channel: CHANNEL, request, type, ...detail }, { frameId: 0 });
}

async function fromSite(data, tabId) {
  if (data.type === 'ping') return { type: 'available', request: data.request };
  if (data.type === 'cancel') {
    const job = await lookup(data.request);
    if (job?.siteTab === tabId) {
      await chrome.storage.session.remove(key(data.request));
      await chrome.tabs.remove(job.youtubeTab).catch(() => {});
    }
    return { type: 'cancelled', request: data.request };
  }
  if (data.type !== 'start' || !validId(data.video) || !['en', 'ru'].includes(data.lang)) return;
  const stored = await chrome.storage.session.get(null);
  const staleEntries = Object.entries(stored)
    .filter(([name, job]) => name.startsWith(prefix) && (job.siteTab === tabId || Date.now() - job.started >= TTL));
  if (staleEntries.length) {
    await chrome.storage.session.remove(staleEntries.map(([name]) => name));
    for (const [, oldJob] of staleEntries) {
      if (oldJob.siteTab === tabId && oldJob.youtubeTab) {
        await chrome.tabs.remove(oldJob.youtubeTab).catch(() => {});
      }
    }
  }

  // Tab ID tayinlangach YouTube ochiladi. Shu tariqa faqat shu tab natija yubora oladi.
  const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
  const job = { siteTab: tabId, youtubeTab: tab.id, video: data.video, lang: data.lang, started: Date.now() };
  try {
    await chrome.storage.session.set({ [key(data.request)]: job });
    const url = new URL('/watch', YOUTUBE);
    url.searchParams.set('v', job.video);
    url.searchParams.set('hl', 'en');
    url.hash = 'yordamchi-diktant=' + data.request;
    await chrome.tabs.update(tab.id, { url: url.href, active: true });
  } catch (error) {
    await chrome.storage.session.remove(key(data.request));
    await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
  return { type: 'opened', request: data.request };
}

function cleanEntries(entries) {
  if (!Array.isArray(entries) || entries.length > 4000) return [];
  return entries.filter((entry) => entry && Number.isFinite(entry.start) &&
    entry.start >= 0 && entry.start <= 86400 && typeof entry.text === 'string')
    .map(({ start, text, end, boundary }) => ({ start, text: text.replace(/\s+/g, ' ').trim().slice(0, 700),
      ...(Number.isFinite(end) && end > start && end <= 86400 ? { end } : {}),
      ...(boundary === true ? { boundary: true } : {}) }))
    .filter(({ text }) => text.length > 0);
}

async function fromYoutube(data, tab, url) {
  const job = await lookup(data.request);
  if (!job || job.youtubeTab !== tab.id || job.video !== url.searchParams.get('v')) return;
  if (data.type === 'read-job') return { lang: job.lang };
  if (data.type === 'dismiss') {
    await chrome.storage.session.remove(key(data.request));
    await tell(job, data.request, 'error', { reason: 'dismissed' });
    return { ok: true };
  }
  if (data.type === 'progress' && ['unavailable', 'no-captions'].includes(data.status)) {
    await chrome.storage.session.remove(key(data.request));
    await tell(job, data.request, 'error', { reason: data.status });
    const youtube = await chrome.tabs.get(job.youtubeTab).catch(() => null);
    if (youtube?.active) await chrome.tabs.update(job.siteTab, { active: true }).catch(() => {});
    await chrome.tabs.remove(job.youtubeTab).catch(() => {});
    return { ok: true };
  }
  if (data.type === 'progress' && ['manual', 'language'].includes(data.status)) {
    await tell(job, data.request, 'progress', { status: data.status });
    return { ok: true };
  }
  if (data.type !== 'captions') return;
  const entries = cleanEntries(data.entries);
  if (!entries.length) return { ok: false };
  await tell(job, data.request, 'captions', {
    video: job.video, entries,
    duration: Number.isFinite(data.duration) && data.duration > 0 ? data.duration : null
  });
  await chrome.storage.session.remove(key(data.request));
  const youtube = await chrome.tabs.get(job.youtubeTab).catch(() => null);
  if (youtube?.active) await chrome.tabs.update(job.siteTab, { active: true }).catch(() => {});
  // Natija Yordamchiga yetgach, aynan kengaytma ochgan yordamchi tab yopiladi.
  // Job oldindan o‘chirilgan: onRemoved muvaffaqiyatni xato deb yubormaydi.
  await chrome.tabs.remove(job.youtubeTab).catch(() => {});
  return { ok: true };
}

chrome.runtime.onMessage.addListener((data, sender, send) => {
  if (sender.frameId !== 0 || !sender.tab || !validRequest(data?.request) || !sender.url) return;
  const url = new URL(sender.url);
  const action = url.origin === SITE ? fromSite(data, sender.tab.id) :
    url.origin === YOUTUBE && url.pathname === '/watch' ? fromYoutube(data, sender.tab, url) : null;
  if (!action) return;
  action.then(send, () => send({ type: 'error', request: data.request, reason: 'transfer' }));
  return true;
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const stored = await chrome.storage.session.get(null);
  for (const [name, job] of Object.entries(stored)) {
    if (!name.startsWith(prefix) || (job.siteTab !== tabId && job.youtubeTab !== tabId)) continue;
    await chrome.storage.session.remove(name);
    if (job.youtubeTab === tabId) {
      await tell(job, name.slice(prefix.length), 'error', { reason: 'closed' }).catch(() => {});
    }
  }
});
