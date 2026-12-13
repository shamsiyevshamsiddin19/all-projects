'use strict';

const alarmName = 'tuit-lms-sync';
const appUrl = 'https://y.shamsiyev.uz/';
const lmsOrigin = 'https://lms.tuit.uz';
const renewalCooldown = 60 * 60 * 1000;
const popupUrl = chrome.runtime.getURL('popup.html');
const parserUrl = chrome.runtime.getURL('offscreen.html');
let running;
let generation = 0;

async function schedule() {
  const {enabled} = await chrome.storage.local.get('enabled');
  if (enabled && !(await chrome.alarms.get(alarmName))) {
    await chrome.alarms.create(alarmName, {periodInMinutes: 15});
  }
}

function waitForLms(tabId) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(false), 20000);
    function finish(ready) {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      resolve(ready);
    }
    function inspect(tab) {
      if (tab.status !== 'complete' || !tab.url?.startsWith(lmsOrigin + '/')) return;
      const path = new URL(tab.url).pathname;
      if (path === '/oauth/oneid' || path.startsWith('/dashboard/') || path.startsWith('/student/')) finish(true);
      if (path === '/auth/login') finish(false);
    }
    function onUpdated(id, change, tab) {
      if (id === tabId) inspect(tab);
    }
    function onRemoved(id) {
      if (id === tabId) finish(false);
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    chrome.tabs.get(tabId).then(inspect, () => finish(false));
  });
}

async function renewLmsSession(runGeneration, attemptedAt) {
  if (runGeneration !== generation || Date.now() - attemptedAt < renewalCooldown) return false;
  await chrome.storage.local.set({renewalAttempt: Date.now()});
  if (runGeneration !== generation) return false;

  // This top-level navigation lets OneID reuse its own browser session.
  // The extension observes only the return to the LMS and verifies it by reading the course list.
  const tab = await chrome.tabs.create({url: lmsOrigin + '/login/oneid', active: false});
  try {
    return await waitForLms(tab.id);
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function runSync(runGeneration) {
  const {enabled, snapshot: previous, seen = {}, renewalAttempt = 0} =
    await chrome.storage.local.get(['enabled', 'snapshot', 'seen', 'renewalAttempt']);
  if (!enabled) return;
  try {
    const open = await chrome.runtime.getContexts({contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [parserUrl]});
    if (!open.length) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html', reasons: ['DOM_PARSER'],
        justification: 'Read the assignment and grade tables from the signed-in TUIT LMS.'
      });
    }
    let renewedInThisRun = false;
    let result = await chrome.runtime.sendMessage({type: 'collect-lms'});
    if (result?.error === 'login') {
      renewedInThisRun = await renewLmsSession(runGeneration, renewalAttempt).catch(() => false);
      if (runGeneration !== generation) return;
      if (renewedInThisRun) result = await chrome.runtime.sendMessage({type: 'collect-lms'});
    }
    if (!result?.snapshot) throw new Error(result?.error || 'network');
    if (runGeneration !== generation) return;

    const snapshot = {...result.snapshot, at: Date.now()};
    const initialized = Object.hasOwn(seen, snapshot.semester);
    const ids = new Set(initialized ? seen[snapshot.semester] : []);
    // The first successful scan establishes the baseline for this semester.
    const added = snapshot.tasks.filter((task) => initialized && !ids.has(task.id) && !task.done);
    snapshot.tasks.forEach((task) => ids.add(task.id));
    await chrome.storage.local.set({
      snapshot, seen: {...seen, [snapshot.semester]: [...ids]}, status: 'ok'
    });
    if (renewalAttempt || renewedInThisRun) await chrome.storage.local.remove('renewalAttempt');
    if (added.length && runGeneration === generation) {
      await chrome.notifications.create('tuit-lms-' + snapshot.at, {
        type: 'basic', iconUrl: 'icon.png', title: 'TUIT-LMS',
        message: added.length === 1 ? added[0].title : `${added.length} ta yangi topshiriq`
      }).catch(() => {});
    }
  } catch (error) {
    if (runGeneration === generation) {
      const status = ['login', 'format'].includes(error.message) ? error.message : 'network';
      await chrome.storage.local.set({status, ...(previous ? {} : {snapshot: null})});
    }
  } finally {
    await chrome.offscreen.closeDocument().catch(() => {});
  }
}

function sync() {
  if (!running) {
    const runGeneration = generation;
    running = runSync(runGeneration).finally(() => { running = null; });
  }
  return running;
}

async function readState() {
  const {enabled, snapshot, status} = await chrome.storage.local.get(['enabled', 'snapshot', 'status']);
  return enabled ? {snapshot, status: status || 'waiting'} : {status: 'disabled'};
}

chrome.runtime.onInstalled.addListener(() => { schedule().then(sync); });
chrome.runtime.onStartup.addListener(() => { schedule().then(sync); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === alarmName) sync(); });
chrome.notifications.onClicked.addListener((notificationId) => {
  if (!notificationId.startsWith('tuit-lms-')) return;
  chrome.tabs.create({url: appUrl + '#/tools_lms'});
  chrome.notifications.clear(notificationId);
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const fromApp = sender.id === chrome.runtime.id && sender.frameId === 0 && sender.url?.startsWith(appUrl);
  const fromPopup = sender.id === chrome.runtime.id && sender.url === popupUrl && !sender.tab;
  if (!fromApp && !fromPopup) return;
  const allowed = fromPopup ? ['read', 'sync', 'enable', 'disable'] : ['read', 'sync'];
  if (!allowed.includes(message.type)) return;

  (async () => {
    if (message.type === 'enable') {
      await chrome.storage.local.set({enabled: true});
      await schedule();
      await sync();
    } else if (message.type === 'disable') {
      generation++;
      await chrome.storage.local.set({enabled: false});
      await chrome.alarms.clear(alarmName);
      if (running) await running;
      await chrome.storage.local.remove(['snapshot', 'seen', 'status', 'renewalAttempt']);
    } else if (message.type === 'sync') {
      const state = await readState();
      if (state.status !== 'disabled' && Date.now() - (state.snapshot?.at || 0) >= 60000) await sync();
    }
    return readState();
  })().then(respond, () => respond({status: 'network'}));
  return true;
});
