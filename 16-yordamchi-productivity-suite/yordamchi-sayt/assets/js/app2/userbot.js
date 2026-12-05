/* ============================================================
   Manage -> Telegram Userbot boshqaruv paneli (`#/manage/telegram-userbot`)
   Barcha imkoniyatlar: Akkauntlar (+MTProto login), Suhbatlar, Kanallar/Guruhlar/Admin,
   Avtomatika & AI Persona, Ommaviy va yakka chat amallari, Navbat va Jurnal.
   ============================================================ */
(function () {
  'use strict';

  var VIEW_NAME = 'manage/telegram-userbot';
  var PAGE_STEP = 100;

  var TABS = [
    { id: 'chats', label: 'Suhbatlar' },
    { id: 'owned', label: 'Kanallar va Guruhlar' },
    { id: 'automation', label: 'Avtomatika va AI' },
    { id: 'accounts', label: 'Akkauntlar' },
    { id: 'logs', label: 'Jurnal' }
  ];

  var CHAT_FILTERS = [
    { id: 'all', label: 'Barchasi' },
    { id: 'user', label: 'Shaxsiy' },
    { id: 'group', label: 'Guruhlar' },
    { id: 'channel', label: 'Kanallar' },
    { id: 'bot', label: 'Botlar' },
    { id: 'unread', label: 'O‘qilmagan' }
  ];

  var OWNED_FILTERS = [
    { id: 'channels', label: 'Kanallarim' },
    { id: 'groups', label: 'Guruhlarim' },
    { id: 'admin', label: 'Admin chatlar' }
  ];

  var TYPE_LABELS = {
    user: 'Shaxsiy',
    group: 'Guruh',
    channel: 'Kanal',
    bot: 'Bot'
  };

  var AUTOREAD_KIND_LABELS = {
    private: 'Shaxsiy',
    group: 'Guruhlar',
    channel: 'Kanallar',
    bot: 'Botlar'
  };

  var FEATURES = [
    {
      key: 'autoread',
      title: 'Avto-o‘qish',
      desc: 'Tanlangan toifadagi chatlar va alohida biriktirilgan kanallarni fon rejimida o‘qilgan deb belgilaydi.'
    },
    {
      key: 'autoreply',
      title: 'Avto-javob (Gemini AI)',
      desc: 'Shaxsiy yozishmalarda kelgan xabarlarga kontekst va Persona asosida tabiiy javob qaytaradi.'
    },
    {
      key: 'autodraft',
      title: 'Aqlli qoralama (Draft)',
      desc: 'Javobni darhol yubormasdan Telegram kiritish maydoniga qoralama sifatida saqlab qo‘yadi.'
    },
    {
      key: 'autoai',
      title: 'Yarim-avto AI taklifi',
      desc: 'Muhim xabarlarga javob variantini tayyorlab, tasdiqlash uchun ko‘rsatadi.'
    }
  ];

  var CHAT_ACTIONS = [
    { id: 'read', label: 'O‘qilgan deb belgilash', icon: 'check', danger: false },
    { id: 'autoread_add', label: 'Avto-o‘qishga qo‘shish', icon: 'eye', danger: false },
    { id: 'autoread_remove', label: 'Avto-o‘qishdan olish', icon: 'close', danger: false },
    { id: 'autoread_except', label: 'Avto-o‘qishda istisno qilish', icon: 'ban', danger: false },
    { id: 'archive', label: 'Arxivga o‘tkazish', icon: 'archive', danger: false },
    { id: 'leave', label: 'Guruh yoki kanaldan chiqish', icon: 'logOut', danger: true },
    { id: 'block', label: 'Foydalanuvchini bloklash', icon: 'ban', danger: true },
    { id: 'unblock', label: 'Blokdan chiqarish', icon: 'check', danger: false },
    { id: 'delete', label: 'Chat tarixini o‘chirish', icon: 'trash', danger: true },
    { id: 'delete_block', label: 'O‘chirish va bloklash', icon: 'trash', danger: true }
  ];

  var ACTION_LABEL_MAP = {};
  var ACTION_DANGER_MAP = {};
  CHAT_ACTIONS.forEach(function (a) {
    ACTION_LABEL_MAP[a.id] = a.label;
    if (a.danger) ACTION_DANGER_MAP[a.id] = true;
  });
  ACTION_LABEL_MAP.join = 'A’zo bo‘lish';
  ACTION_LABEL_MAP.discover = 'Qidiruv';
  ACTION_LABEL_MAP.discover_kino = 'Kino qidiruvi';
  ACTION_LABEL_MAP.send_pdf = 'PDF yuborish';
  ACTION_LABEL_MAP.diag_thumb = 'Tashxis';

  var S = {
    loaded: false,
    loading: false,
    syncing: false,
    syncPct: 0,
    syncHint: '',
    error: '',
    lastFetchedAt: 0,
    acc: 'acc1',
    tab: 'chats',
    chatFilter: 'all',
    ownedFilter: 'channels',
    search: '',
    visibleLimit: PAGE_STEP,
    batchOpen: false,
    batchAction: '',
    personaDirty: false,
    personaDraft: '',
    accounts: [],
    maxAccounts: 8,
    states: {},
    stats: {},
    autoread: {},
    actionlog: {},
    persona: { text: '', bytes: 0 },
    wizardLoginId: ''
  };

  var autoTimer = null;
  var syncPollTimer = null;
  var progressAnimTimer = null;

  function clearTimers() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    if (syncPollTimer) { clearInterval(syncPollTimer); syncPollTimer = null; }
    if (progressAnimTimer) { clearInterval(progressAnimTimer); progressAnimTimer = null; }
  }

  function avatarUrl(id, updatedAt) {
    var clean = String(id == null ? '' : id).trim();
    if (!clean) return '';
    return App.api + '?action=userbot_avatar&id=' + encodeURIComponent(clean) +
      (updatedAt ? '&t=' + encodeURIComponent(String(Math.floor(Number(updatedAt) || 0))) : '');
  }

  function initialOf(text) {
    var s = String(text || '').replace(/^@/, '').trim();
    return s ? s.slice(0, 1).toUpperCase() : 'U';
  }

  function avatarHtml(id, label, cls, updatedAt) {
    var src = avatarUrl(id, updatedAt);
    var init = App.esc(initialOf(label));
    var extra = cls ? ' ' + cls : '';
    return '<span class="ub-av' + extra + '">' +
      '<span>' + init + '</span>' +
      (src ? '<img src="' + App.esc(src) + '" alt="" loading="lazy" data-ub-av="1">' : '') +
      '</span>';
  }

  function bindAvatars(root) {
    if (!root) return;
    root.querySelectorAll('img[data-ub-av]').forEach(function (img) {
      if (img._ubBound) return;
      img._ubBound = true;
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('loaded');
        return;
      }
      img.onload = function () {
        if (img.naturalWidth > 0) img.classList.add('loaded');
        else img.remove();
      };
      img.onerror = function () { img.remove(); };
    });
  }

  function accountKeys() {
    var set = [];
    (S.accounts || []).forEach(function (a) {
      if (a && a.acc && set.indexOf(a.acc) < 0) set.push(a.acc);
    });
    Object.keys(S.stats || {}).sort().forEach(function (k) {
      if (set.indexOf(k) < 0) set.push(k);
    });
    return set.length ? set : ['acc1'];
  }

  function ensureValidAccount() {
    var keys = accountKeys();
    if (keys.indexOf(S.acc) < 0) S.acc = keys[0];
  }

  function isAccActive(acc) {
    var found = (S.accounts || []).find(function (x) { return x.acc === acc; });
    return found ? !!found.active : true;
  }

  function fullNameOf(prof, fallback) {
    if (!prof) return fallback || '';
    var fn = ((prof.first_name || '') + ' ' + (prof.last_name || '')).trim();
    if (fn && fn !== '-') return fn;
    if (prof.username) return '@' + prof.username;
    return fallback || '';
  }

  function syncUrlSilent() {
    var p = { acc: S.acc, tab: S.tab };
    var qs = App._serializeParams(p);
    var hash = '#/' + VIEW_NAME + (qs ? '?' + qs : '');
    if (location.hash !== hash) {
      history.replaceState({ view: VIEW_NAME, params: p }, '', hash);
    }
    App.state._lastParams = p;
  }

  function formatTimeAgo(ts) {
    if (!ts) return '—';
    var n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return String(ts);
    var d = new Date(n > 1e12 ? n : n * 1000);
    return d.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
  }

  function formatLogTime(ts) {
    if (!ts) return '—';
    var n = Number(ts);
    if (!Number.isFinite(n)) return String(ts);
    var d = new Date(n > 1e12 ? n : n * 1000);
    return d.toLocaleString('uz-UZ', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });
  }

  function utf8Bytes(str) {
    try { return new TextEncoder().encode(str || '').length; } catch (_) { return (str || '').length; }
  }

  function allChatsOf(acc) {
    var st = (S.stats && S.stats[acc]) || {};
    if (Array.isArray(st.chats) && st.chats.length) return st.chats;
    if (Array.isArray(st.recent_dialogs)) return st.recent_dialogs;
    return [];
  }

  function chatNameById(acc, id) {
    var num = Number(id);
    var list = allChatsOf(acc);
    for (var i = 0; i < list.length; i++) {
      if (Number(list[i].id) === num) return list[i].title || String(id);
    }
    return String(id);
  }

  /* ---- Ma'lumotlarni serverdan olish ---- */
  function fetchOverview(silent) {
    if (!silent && !S.loaded) {
      S.loading = true;
      startProgressAnim('Userbot holati va suhbatlar yuklanmoqda…');
      paintShell();
    }
    return App.call('userbot_overview', null, { timeout: 25000 }).then(function (res) {
      S.accounts = res.accounts || [];
      S.maxAccounts = Number(res.max_accounts) || 8;
      S.states = res.states || {};
      S.stats = res.stats || {};
      S.autoread = res.autoread || {};
      S.actionlog = res.actionlog || {};
      if (res.persona && typeof res.persona.text === 'string') {
        S.persona = res.persona;
        if (!S.personaDirty) S.personaDraft = res.persona.text;
      }
      S.loaded = true;
      S.loading = false;
      S.error = '';
      S.lastFetchedAt = Date.now() / 1000;
      ensureValidAccount();
      stopProgressAnim();
      paintShell();
    }).catch(function (err) {
      S.loading = false;
      stopProgressAnim();
      S.error = (err && err.message) || 'Userbot xizmati bilan bog‘lanib bo‘lmadi.';
      if (!silent) App.toast(S.error);
      paintShell();
    });
  }

  function startProgressAnim(hint) {
    S.syncPct = Math.max(S.syncPct, 8);
    S.syncHint = hint || 'Telegram MTProto ma’lumotlari olinmoqda…';
    if (progressAnimTimer) clearInterval(progressAnimTimer);
    progressAnimTimer = setInterval(function () {
      if (S.syncPct < 88) {
        S.syncPct += S.syncPct < 45 ? 6 : 2;
        updateProgressDom();
      }
    }, 180);
  }

  function stopProgressAnim() {
    if (progressAnimTimer) { clearInterval(progressAnimTimer); progressAnimTimer = null; }
    S.syncPct = 100;
  }

  function updateProgressDom() {
    var box = document.getElementById('ub-progress-box');
    if (!box) return;
    var pctEl = box.querySelector('[data-ub-pct]');
    var fillEl = box.querySelector('[data-ub-fill]');
    var hintEl = box.querySelector('[data-ub-hint]');
    if (pctEl) pctEl.textContent = Math.min(100, Math.round(S.syncPct)) + '%';
    if (fillEl) fillEl.style.width = Math.min(100, Math.round(S.syncPct)) + '%';
    if (hintEl && S.syncHint) hintEl.textContent = S.syncHint;
  }

  /* ---- Jonli MTProto sinxronlash (`refresh_stats`) ---- */
  function triggerMtprotoSync() {
    if (S.syncing) return;
    S.syncing = true;
    S.syncPct = 6;
    startProgressAnim('Telegram MTProto bulutidan yangilanish so‘raldi…');
    paintShell();

    App.call('userbot_refresh', {}, { timeout: 20000 }).then(function () {
      var tries = 0;
      if (syncPollTimer) clearInterval(syncPollTimer);
      syncPollTimer = setInterval(function () {
        tries++;
        App.call('userbot_overview', null, { query: 'scope=stats', timeout: 15000 }).then(function (r) {
          if (r && r.stats) S.stats = r.stats;
          if (r && r.actionlog) S.actionlog = r.actionlog;
          var cur = (S.stats[S.acc] && S.stats[S.acc].progress) || {};
          if (cur.percent) {
            S.syncPct = Math.max(S.syncPct, Number(cur.percent) || 0);
            S.syncHint = 'Telegram bulutidan ' + (cur.current || 0) + ' ta chat tekshirildi…';
            updateProgressDom();
          }
          if (cur.status === 'done' || cur.status === 'stale' || tries >= 14) {
            clearInterval(syncPollTimer);
            syncPollTimer = null;
            S.syncing = false;
            stopProgressAnim();
            fetchOverview(true).then(function () {
              App.toast('Suhbatlar va statistika yangilandi');
            });
          }
        }).catch(function () {
          if (tries >= 10) {
            clearInterval(syncPollTimer);
            syncPollTimer = null;
            S.syncing = false;
            stopProgressAnim();
            paintShell();
          }
        });
      }, 900);
    }).catch(function (err) {
      S.syncing = false;
      stopProgressAnim();
      App.toast((err && err.message) || 'Yangilashda xatolik yuz berdi');
      paintShell();
    });
  }

  /* ---- Asosiy sahifa chizmasi ---- */
  function progressHtml() {
    var curProg = (S.stats[S.acc] && S.stats[S.acc].progress) || {};
    var collecting = S.loading || S.syncing || curProg.status === 'collecting';
    if (!collecting) return '';
    var pct = Math.min(100, Math.max(4, Math.round(curProg.percent || S.syncPct || 12)));
    var hint = curProg.status === 'collecting'
      ? ('Telegram bulutidan ' + (curProg.current || 0) + ' ta chat olindi…')
      : (S.syncHint || 'Yuklanmoqda…');
    return '<div class="ub-progress" id="ub-progress-box" role="status">' +
      '<div class="ub-progress-head"><span data-ub-hint>' + App.esc(hint) + '</span>' +
      '<b data-ub-pct>' + pct + '%</b></div>' +
      '<div class="ub-progress-track"><div class="ub-progress-fill" data-ub-fill style="width:' + pct + '%"></div></div>' +
      '</div>';
  }

  function accountStripHtml() {
    var keys = accountKeys();
    return '<div class="ub-acc-strip" role="tablist" aria-label="Telegram akkauntlar">' +
      keys.map(function (acc) {
        var st = S.stats[acc] || {};
        var prof = st.profile || {};
        var sum = st.summary || {};
        var active = isAccActive(acc);
        var label = prof.username ? '@' + prof.username : fullNameOf(prof, acc);
        var total = sum.total_chats != null ? sum.total_chats + ' chat' : acc;
        var unread = Number(sum.unread_messages || 0);
        return '<button type="button" role="tab" aria-selected="' + (acc === S.acc) + '" ' +
          'class="ub-acc-pill' + (acc === S.acc ? ' active' : '') + '" ' +
          'data-act="ubAcc" data-arg=\'' + App.arg({ acc: acc }) + '\'>' +
          '<span class="ub-acc-pill-av">' +
            avatarHtml(prof.id || acc, label, 'sm', st.updated_at) +
            '<span class="ub-acc-dot' + (active ? ' on' : '') + '"></span>' +
          '</span>' +
          '<span class="ub-acc-pill-meta">' +
            '<span class="ub-acc-pill-name">' + App.esc(label) + '</span>' +
            '<span class="ub-acc-pill-sub">' + App.esc(acc + ' · ' + total) + '</span>' +
          '</span>' +
          (unread > 0 ? '<span class="ub-unread-pill">' + unread + '</span>' : '') +
          '</button>';
      }).join('') +
      '</div>';
  }

  function summaryHtml() {
    var st = S.stats[S.acc] || {};
    var prof = st.profile || {};
    var sum = st.summary || {};
    var active = isAccActive(S.acc);
    var name = fullNameOf(prof, S.acc);
    var uname = prof.username ? '@' + prof.username : '';
    var phone = prof.phone ? '+' + String(prof.phone).replace(/^\+/, '') : '';
    var logInfo = S.actionlog[S.acc] || { pending: 0 };

    var priv = Number(sum.private_chats || 0);
    var grp = Number(sum.groups || 0);
    var chan = Number(sum.channels || 0);
    var bots = Number(sum.bots || 0);
    var total = Number(sum.total_chats || (priv + grp + chan + bots) || 0);
    var unread = Number(sum.unread_messages || 0);
    var denom = Math.max(1, priv + grp + chan + bots);

    return '<section class="ub-summary" aria-label="Akkaunt ko‘rsatkichlari">' +
      '<div class="ub-profile-row">' +
        '<div class="ub-profile-left">' +
          avatarHtml(prof.id || S.acc, name, 'lg', st.updated_at) +
          '<div class="ub-profile-info">' +
            '<div class="ub-profile-title">' +
              '<strong>' + App.esc(name) + '</strong>' +
              '<span class="ub-badge ' + (active ? 'ok' : 'warn') + '">' +
                '<span class="ub-badge-dot"></span>' + (active ? 'Ishlayapti' : 'To‘xtagan') +
              '</span>' +
              (prof.premium ? '<span class="ub-badge">Premium</span>' : '') +
              (logInfo.pending > 0 ? '<span class="ub-badge warn">Navbatda: ' + logInfo.pending + '</span>' : '') +
            '</div>' +
            '<div class="ub-profile-chips">' +
              (uname ? '<a href="https://t.me/' + encodeURIComponent(prof.username) + '" target="_blank" rel="noopener noreferrer">' + App.esc(uname) + '</a>' : '') +
              (phone ? '<span>' + App.esc(phone) + '</span>' : '') +
              (prof.id ? '<button type="button" class="ub-id-btn" data-act="ubCopy" data-arg=\'' + App.arg({ text: String(prof.id) }) + '\' title="Telegram ID nusxalash">ID ' + App.esc(prof.id) + '<span data-icon="copy" data-icon-size="11"></span></button>' : '') +
              (st.updated_at ? '<span>Kesh: ' + App.esc(formatTimeAgo(st.updated_at)) + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="ub-metrics">' +
        '<div class="ub-metric"><span>Jami chatlar</span><strong>' + total + '</strong></div>' +
        '<div class="ub-metric"><span>Shaxsiy</span><strong>' + priv + '</strong></div>' +
        '<div class="ub-metric"><span>Guruhlar</span><strong>' + grp + '</strong></div>' +
        '<div class="ub-metric"><span>Kanallar</span><strong>' + chan + '</strong></div>' +
        '<div class="ub-metric"><span>Botlar</span><strong>' + bots + '</strong></div>' +
        '<div class="ub-metric' + (unread > 0 ? ' unread' : '') + '"><span>O‘qilmagan</span><strong>' + unread + '</strong></div>' +
      '</div>' +
      (total > 0 ? (
        '<div class="ub-dist" aria-hidden="true">' +
          '<span class="ub-dist-priv" style="width:' + Math.max(2, Math.round(priv * 100 / denom)) + '%"></span>' +
          '<span class="ub-dist-chan" style="width:' + Math.max(2, Math.round(chan * 100 / denom)) + '%"></span>' +
          '<span class="ub-dist-grp" style="width:' + Math.max(2, Math.round(grp * 100 / denom)) + '%"></span>' +
          '<span class="ub-dist-bot" style="width:' + Math.max(2, Math.round(bots * 100 / denom)) + '%"></span>' +
        '</div>'
      ) : '') +
      '</section>';
  }

  function tabsHtml() {
    var st = S.stats[S.acc] || {};
    var sum = st.summary || {};
    var ownedTotal = Number(sum.created_channels_count || 0) +
      Number(sum.created_groups_count || 0) + Number(sum.admin_chats_count || 0);
    var logObj = S.actionlog[S.acc] || { log: [], pending: 0 };
    var counts = {
      chats: allChatsOf(S.acc).length,
      owned: ownedTotal,
      automation: Object.keys(S.states[S.acc] || {}).filter(function (k) { return !!(S.states[S.acc] || {})[k]; }).length,
      accounts: accountKeys().length,
      logs: (logObj.log || []).length
    };
    return '<nav class="ub-tabs" aria-label="Userbot bo‘limlari">' +
      TABS.map(function (t) {
        var cnt = counts[t.id];
        return '<button type="button" class="ub-tab' + (S.tab === t.id ? ' active' : '') + '" ' +
          'data-act="ubTab" data-arg=\'' + App.arg({ tab: t.id }) + '\'>' +
          '<span>' + App.esc(t.label) + '</span>' +
          (cnt ? '<span class="ub-tab-cnt">' + cnt + '</span>' : '') +
          '</button>';
      }).join('') +
      '</nav>';
  }

  function paintShell() {
    var page = document.getElementById('page');
    if (!page || App.currentView() !== VIEW_NAME) return;

    if (!window.Auth || !Auth.isAdmin()) {
      page.innerHTML = App.empty({ icon: 'lock', title: 'Ruxsat yo‘q', text: 'Ushbu bo‘lim faqat administrator uchun ochiq.' });
      App.icons(page);
      return;
    }

    var syncStamp = S.lastFetchedAt ? ('Yangilangan: ' + formatTimeAgo(S.lastFetchedAt)) : '';
    var canAddAcc = accountKeys().length < S.maxAccounts;

    var html = '<section class="ub-page">' +
      '<div class="ub-toolbar">' +
        '<button type="button" class="btn ghost" data-act="go" data-arg=\'' + App.arg({ v: 'manage' }) + '\'>← Manage</button>' +
        '<div class="ub-toolbar-right">' +
          (syncStamp ? '<span class="ub-sync-stamp">' + App.esc(syncStamp) + '</span>' : '') +
          '<button type="button" class="btn sec' + (S.syncing ? ' ub-spin' : '') + '" data-act="ubRefresh"' + (S.syncing ? ' disabled' : '') + '>' +
            '<span data-icon="refresh" data-icon-size="14"></span><span>' + (S.syncing ? 'Sinxronlanmoqda…' : 'Yangilash') + '</span>' +
          '</button>' +
          (canAddAcc ? '<button type="button" class="btn sec" data-act="ubAddAccSheet"><span data-icon="plus" data-icon-size="14"></span><span>Akkaunt</span></button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="ub-heading">' +
        '<span class="letter-icon" aria-hidden="true">U</span>' +
        '<div class="ub-heading-text">' +
          '<h1>Telegram Userbot</h1>' +
          '<p>MTProto sessiyalar, muloqotlar va AI avtomatika boshqaruvi</p>' +
        '</div>' +
      '</div>';

    if (S.error && !S.loaded) {
      html += progressHtml() +
        '<div class="empty"><span data-icon="alert" data-icon-size="32"></span>' +
        '<b>Bog‘lanishda xatolik</b><span>' + App.esc(S.error) + '</span>' +
        '<div style="margin-top:12px"><button type="button" class="btn sm" data-act="ubReload">Qayta urinish</button></div></div></section>';
      page.innerHTML = html;
      App.icons(page);
      return;
    }

    html += accountStripHtml() +
      progressHtml() +
      summaryHtml() +
      tabsHtml() +
      '<div id="ub-tab-body"></div>' +
      '</section>';

    page.innerHTML = html;
    App.icons(page);
    bindAvatars(page);
    renderActiveTab();
  }

  function renderActiveTab() {
    var host = document.getElementById('ub-tab-body');
    if (!host) return;
    if (S.tab === 'chats') renderChatsTab(host);
    else if (S.tab === 'owned') renderOwnedTab(host);
    else if (S.tab === 'automation') renderAutomationTab(host);
    else if (S.tab === 'accounts') renderAccountsTab(host);
    else if (S.tab === 'logs') renderLogsTab(host);
    App.icons(host);
    bindAvatars(host);
  }

  /* ---- Chat qatori generatori (Suhbatlar va Egalik bo'limlari uchun umumiy) ---- */
  function chatRowHtml(item, roleTag) {
    var st = S.stats[S.acc] || {};
    var ar = S.autoread[S.acc] || { chats: [], except: [] };
    var id = item.id;
    var numId = Number(id);
    var inAr = (ar.chats || []).some(function (x) { return Number(x) === numId; });
    var inEx = (ar.except || []).some(function (x) { return Number(x) === numId; });
    var title = item.title || ('Chat ' + id);
    var uname = item.username ? String(item.username).replace(/^@/, '') : '';
    var unread = Number(item.unread || 0);
    var tag = roleTag || TYPE_LABELS[item.type] || item.type || '';
    var armedCls = S.batchAction ? ' batch-armed' : '';

    var subParts = [];
    if (uname) {
      subParts.push('<a href="https://t.me/' + encodeURIComponent(uname) + '" target="_blank" rel="noopener noreferrer">@' + App.esc(uname) + '</a>');
    } else {
      subParts.push('<span>ID: ' + App.esc(id) + '</span>');
    }
    if (item.date) subParts.push('<span>· ' + App.esc(item.date) + '</span>');
    if (inAr) subParts.push('<span class="ub-badge ok">Avto-o‘qish</span>');
    if (inEx) subParts.push('<span class="ub-badge warn">Istisno</span>');

    return '<div class="ub-chat-row' + armedCls + '" data-ub-chat-id="' + App.esc(id) + '" data-ub-chat-title="' + App.esc(title) + '">' +
      avatarHtml(id, title, '', st.updated_at) +
      '<div class="ub-chat-main">' +
        '<div class="ub-chat-title-row"><span class="ub-chat-title" title="' + App.esc(title) + '">' + App.esc(title) + '</span></div>' +
        '<div class="ub-chat-sub">' + subParts.join(' ') + '</div>' +
      '</div>' +
      '<div class="ub-chat-right">' +
        (unread > 0 ? '<span class="ub-unread-pill">' + unread + '</span>' : '') +
        (tag ? '<span class="ub-type-tag">' + App.esc(tag) + '</span>' : '') +
        '<button type="button" class="ub-mini-btn" data-act="ubCopy" data-arg=\'' + App.arg({ text: String(id) }) + '\' title="ID nusxalash" aria-label="ID nusxalash">' +
          '<span data-icon="copy" data-icon-size="14"></span>' +
        '</button>' +
        '<button type="button" class="ub-mini-btn" data-act="ubChatMenu" data-arg=\'' + App.arg({ id: id, title: title, username: uname }) + '\' title="Amallar" aria-label="Amallar">' +
          '<span data-icon="moreH" data-icon-size="16"></span>' +
        '</button>' +
      '</div>' +
      '</div>';
  }

  function bindBatchRowClicks(container) {
    if (!container || !S.batchAction) return;
    container.querySelectorAll('.ub-chat-row.batch-armed').forEach(function (row) {
      row.onclick = function (ev) {
        if (ev.target.closest('button') || ev.target.closest('a')) return;
        var cid = row.getAttribute('data-ub-chat-id');
        var title = row.getAttribute('data-ub-chat-title') || '';
        executeChatAction(cid, title, S.batchAction, row);
      };
    });
  }

  /* ---- 1-TAB: Suhbatlar ---- */
  function batchBarHtml() {
    if (S.batchAction) {
      var isDanger = !!ACTION_DANGER_MAP[S.batchAction];
      return '<div class="ub-batch-bar armed' + (isDanger ? ' danger' : '') + '">' +
        '<span>Faol rejim: <b>' + App.esc(ACTION_LABEL_MAP[S.batchAction] || S.batchAction) + '</b> — istalgan chat qatorini bosing</span>' +
        '<button type="button" class="btn sm sec" data-act="ubSetBatch" data-arg=\'{"act":""}\'>Rejimdan chiqish</button>' +
        '</div>';
    }
    if (!S.batchOpen) return '';
    return '<div class="ub-batch-bar">' +
      '<div class="ub-pills-row" style="width:100%">' +
        CHAT_ACTIONS.map(function (a) {
          return '<button type="button" class="ub-pill' + (a.danger ? ' danger' : '') + '" ' +
            'data-act="ubSetBatch" data-arg=\'' + App.arg({ act: a.id }) + '\'>' +
            App.esc(a.label) + '</button>';
        }).join('') +
        '<button type="button" class="ub-pill" data-act="ubToggleBatch">Yopish</button>' +
      '</div></div>';
  }

  function renderChatsTab(host) {
    var all = allChatsOf(S.acc);
    var counts = {
      all: all.length,
      user: all.filter(function (c) { return c.type === 'user'; }).length,
      group: all.filter(function (c) { return c.type === 'group'; }).length,
      channel: all.filter(function (c) { return c.type === 'channel'; }).length,
      bot: all.filter(function (c) { return c.type === 'bot'; }).length,
      unread: all.filter(function (c) { return Number(c.unread || 0) > 0; }).length
    };

    host.innerHTML = '<div class="ub-controls">' +
      '<div class="ub-search-row">' +
        '<div class="ub-search-wrap">' +
          '<input type="search" class="ub-search-input" id="ub-chat-search" placeholder="Nom, @username yoki ID bo‘yicha qidirish…" value="' + App.esc(S.search) + '">' +
          '<button type="button" class="ub-search-clear' + (S.search ? '' : ' hidden') + '" id="ub-search-clear" aria-label="Tozalash"><span data-icon="close" data-icon-size="14"></span></button>' +
        '</div>' +
        '<button type="button" class="btn sm sec" data-act="ubToggleBatch">' +
          '<span data-icon="edit" data-icon-size="13"></span><span>Amal rejimi</span>' +
        '</button>' +
      '</div>' +
      '<div class="ub-pills-row" id="ub-chat-pills">' +
        CHAT_FILTERS.map(function (f) {
          return '<button type="button" class="ub-pill' + (S.chatFilter === f.id ? ' active' : '') + '" ' +
            'data-act="ubChatFilter" data-arg=\'' + App.arg({ f: f.id }) + '\'>' +
            '<span>' + App.esc(f.label) + '</span>' +
            '<span class="ub-pill-cnt">' + (counts[f.id] || 0) + '</span>' +
          '</button>';
        }).join('') +
      '</div>' +
      '</div>' +
      batchBarHtml() +
      '<div id="ub-chats-list-box"></div>';

    var inp = host.querySelector('#ub-chat-search');
    var clr = host.querySelector('#ub-search-clear');
    if (inp) {
      inp.oninput = function () {
        S.search = this.value || '';
        S.visibleLimit = PAGE_STEP;
        if (clr) clr.classList.toggle('hidden', !S.search);
        paintChatsListOnly();
      };
    }
    if (clr) {
      clr.onclick = function () {
        S.search = '';
        S.visibleLimit = PAGE_STEP;
        if (inp) { inp.value = ''; inp.focus(); }
        clr.classList.add('hidden');
        paintChatsListOnly();
      };
    }
    paintChatsListOnly();
  }

  function paintChatsListOnly() {
    var box = document.getElementById('ub-chats-list-box');
    if (!box) return;
    var all = allChatsOf(S.acc);
    if (!all.length) {
      box.innerHTML = S.loading
        ? ''
        : '<div class="empty"><span data-icon="message" data-icon-size="32"></span><b>Suhbatlar topilmadi</b>' +
          '<span>Ushbu akkaunt uchun suhbatlar keshlanmagan yoki yangilanmoqda.</span>' +
          '<div style="margin-top:12px"><button type="button" class="btn sm" data-act="ubRefresh">Hozir yangilash</button></div></div>';
      App.icons(box);
      return;
    }

    var filtered = all.filter(function (c) {
      if (S.chatFilter === 'unread') {
        if (!(Number(c.unread || 0) > 0)) return false;
      } else if (S.chatFilter !== 'all' && c.type !== S.chatFilter) {
        return false;
      }
      if (!S.search.trim()) return true;
      var q = S.search.trim().toLowerCase();
      return String(c.title || '').toLowerCase().indexOf(q) >= 0 ||
        String(c.username || '').toLowerCase().indexOf(q) >= 0 ||
        String(c.id || '').indexOf(q) >= 0;
    });

    if (!filtered.length) {
      box.innerHTML = App.empty({ icon: 'list', title: 'Mos suhbat topilmadi', text: 'Qidiruv so‘zini yoki filtrni o‘zgartirib ko‘ring.' });
      App.icons(box);
      return;
    }

    var shown = filtered.slice(0, S.visibleLimit);
    var remain = filtered.length - shown.length;

    box.innerHTML = '<div class="ub-chat-grid">' +
      shown.map(function (item) { return chatRowHtml(item); }).join('') +
      '</div>' +
      (remain > 0
        ? '<div class="ub-more-wrap"><button type="button" class="btn sm sec" data-act="ubShowMore">Yana ko‘rsatish (' + remain + ' ta)</button></div>'
        : '');

    App.icons(box);
    bindAvatars(box);
    bindBatchRowClicks(box);
  }

  /* ---- 2-TAB: Kanallarim, Guruhlarim va Admin chatlar ---- */
  function renderOwnedTab(host) {
    var st = S.stats[S.acc] || {};
    var lists = {
      channels: st.created_channels || [],
      groups: st.created_groups || [],
      admin: st.admin_chats || []
    };

    host.innerHTML = '<div class="ub-controls">' +
      '<div class="ub-search-row">' +
        '<div class="ub-search-wrap">' +
          '<input type="search" class="ub-search-input" id="ub-owned-search" placeholder="Kanal yoki guruh qidirish…" value="' + App.esc(S.search) + '">' +
        '</div>' +
        '<button type="button" class="btn sm sec" data-act="ubJoinPrompt">' +
          '<span data-icon="plus" data-icon-size="13"></span><span>@username a’zo bo‘lish</span>' +
        '</button>' +
      '</div>' +
      '<div class="ub-pills-row">' +
        OWNED_FILTERS.map(function (f) {
          return '<button type="button" class="ub-pill' + (S.ownedFilter === f.id ? ' active' : '') + '" ' +
            'data-act="ubOwnedFilter" data-arg=\'' + App.arg({ f: f.id }) + '\'>' +
            '<span>' + App.esc(f.label) + '</span>' +
            '<span class="ub-pill-cnt">' + (lists[f.id] || []).length + '</span>' +
          '</button>';
        }).join('') +
      '</div>' +
      '</div>' +
      '<div id="ub-owned-list-box"></div>';

    var inp = host.querySelector('#ub-owned-search');
    if (inp) {
      inp.oninput = function () {
        S.search = this.value || '';
        paintOwnedListOnly();
      };
    }
    paintOwnedListOnly();
  }

  function paintOwnedListOnly() {
    var box = document.getElementById('ub-owned-list-box');
    if (!box) return;
    var st = S.stats[S.acc] || {};
    var raw = S.ownedFilter === 'groups'
      ? (st.created_groups || [])
      : (S.ownedFilter === 'admin' ? (st.admin_chats || []) : (st.created_channels || []));
    var roleTag = S.ownedFilter === 'admin' ? 'Admin' : 'Egasi';
    var q = S.search.trim().toLowerCase();
    var filtered = raw.filter(function (item) {
      if (!q) return true;
      return String(item.title || '').toLowerCase().indexOf(q) >= 0 ||
        String(item.username || '').toLowerCase().indexOf(q) >= 0 ||
        String(item.id || '').indexOf(q) >= 0;
    });

    if (!filtered.length) {
      box.innerHTML = App.empty({
        icon: 'globe',
        title: 'Ro‘yxat bo‘sh',
        text: q ? 'Qidiruv bo‘yicha mos kanal yoki guruh topilmadi.' : 'Ushbu toifada chatlar mavjud emas.'
      });
      App.icons(box);
      return;
    }

    box.innerHTML = '<div class="ub-chat-grid">' +
      filtered.map(function (item) { return chatRowHtml(item, roleTag); }).join('') +
      '</div>';
    App.icons(box);
    bindAvatars(box);
  }

  /* ---- 3-TAB: Avtomatika va AI Persona ---- */
  function renderAutomationTab(host) {
    var curState = S.states[S.acc] || {};
    var ar = S.autoread[S.acc] || { kinds: [], chats: [], except: [] };
    var kinds = ar.kinds || [];
    var extraChats = ar.chats || [];
    var exceptChats = ar.except || [];
    var pText = S.personaDirty ? S.personaDraft : (S.persona.text || '');
    var pBytes = utf8Bytes(pText);

    var arSubHtml = '<div class="ub-subchips">' +
      Object.keys(AUTOREAD_KIND_LABELS).map(function (k) {
        var on = kinds.indexOf(k) >= 0;
        return '<button type="button" class="ub-pill' + (on ? ' active' : '') + '" ' +
          'data-act="ubAutoreadKind" data-arg=\'' + App.arg({ kind: k }) + '\'>' +
          App.esc(AUTOREAD_KIND_LABELS[k]) + '</button>';
      }).join('') +
      '<button type="button" class="ub-pill" data-act="ubAddAutoreadChat"><span data-icon="plus" data-icon-size="12"></span>Chat ID</button>' +
      '</div>';

    if (extraChats.length || exceptChats.length) {
      arSubHtml += '<div class="ub-subchips">';
      extraChats.forEach(function (cid) {
        var label = chatNameById(S.acc, cid);
        arSubHtml += '<span class="ub-chip-tag" title="Alohida avto-o‘qish: ' + App.esc(cid) + '">+ ' +
          App.esc(label) +
          '<button type="button" data-act="ubQuickChatAct" data-arg=\'' + App.arg({ id: cid, act: 'autoread_remove', title: label }) + '\' aria-label="Olib tashlash"><span data-icon="close" data-icon-size="12"></span></button>' +
          '</span>';
      });
      exceptChats.forEach(function (cid) {
        var label = chatNameById(S.acc, cid);
        arSubHtml += '<span class="ub-chip-tag" title="Istisno qilingan: ' + App.esc(cid) + '">Istisno: ' +
          App.esc(label) +
          '<button type="button" data-act="ubQuickChatAct" data-arg=\'' + App.arg({ id: cid, act: 'autoread_add', title: label }) + '\' aria-label="Qaytarish"><span data-icon="close" data-icon-size="12"></span></button>' +
          '</span>';
      });
      arSubHtml += '</div>';
    }

    host.innerHTML = '<div class="ub-section-title"><h2>' + App.esc(S.acc) + ' — Avtomatika rejimlari</h2><span>O‘zgarishlar darhol kuchga kiradi</span></div>' +
      '<div class="ub-toggle-list">' +
      FEATURES.map(function (feat) {
        var on = feat.key === 'autoread'
          ? (kinds.length > 0 || extraChats.length > 0 || !!curState.autoread)
          : !!curState[feat.key];
        return '<div class="ub-toggle-row">' +
          '<div class="ub-toggle-info">' +
            '<strong>' + App.esc(feat.title) + '</strong>' +
            '<p>' + App.esc(feat.desc) + '</p>' +
            (feat.key === 'autoread' ? arSubHtml : '') +
          '</div>' +
          '<label class="ub-switch" aria-label="' + App.esc(feat.title) + '">' +
            '<input type="checkbox" data-ub-feat="' + feat.key + '"' + (on ? ' checked' : '') + '>' +
            '<span class="ub-switch-track"></span>' +
          '</label>' +
        '</div>';
      }).join('') +
      '</div>' +
      '<div class="ub-persona-wrap">' +
        '<div class="ub-section-title"><h2>AI Persona yo‘riqnomasi (persona.txt)</h2><span id="ub-persona-bytes">' + pBytes + ' / 20 000 bayt</span></div>' +
        '<textarea class="ub-persona-ta" id="ub-persona-ta" placeholder="AI javob uslubi, ohangi va qoidalari…">' + App.esc(pText) + '</textarea>' +
        '<div class="ub-persona-foot">' +
          '<span class="ub-sync-stamp">Barcha akkauntlarda restart talab qilmasdan qo‘llanadi</span>' +
          '<button type="button" class="btn sm" data-act="ubSavePersona">Saqlash</button>' +
        '</div>' +
      '</div>';

    host.querySelectorAll('input[data-ub-feat]').forEach(function (chk) {
      chk.onchange = function () {
        var feat = chk.getAttribute('data-ub-feat');
        var val = !!chk.checked;
        chk.disabled = true;
        App.call('userbot_toggle', { account: S.acc, feature: feat, value: val }).then(function () {
          if (!S.states[S.acc]) S.states[S.acc] = {};
          S.states[S.acc][feat] = val;
          if (feat === 'autoread') {
            if (!S.autoread[S.acc]) S.autoread[S.acc] = { kinds: [], chats: [], except: [] };
            S.autoread[S.acc].kinds = val ? ['bot', 'channel', 'group'] : [];
          }
          App.toast((val ? 'Yoqildi: ' : 'O‘chirildi: ') + feat);
          renderActiveTab();
        }).catch(function (err) {
          chk.checked = !val;
          chk.disabled = false;
          App.toast((err && err.message) || 'Rejimni o‘zgartirib bo‘lmadi');
        });
      };
    });

    var ta = host.querySelector('#ub-persona-ta');
    var bytesEl = host.querySelector('#ub-persona-bytes');
    if (ta) {
      ta.oninput = function () {
        S.personaDirty = true;
        S.personaDraft = ta.value;
        if (bytesEl) bytesEl.textContent = utf8Bytes(ta.value) + ' / 20 000 bayt';
      };
    }
  }

  /* ---- 4-TAB: Akkauntlar va yangi MTProto ulash ---- */
  function renderAccountsTab(host) {
    var keys = accountKeys();
    var canAdd = keys.length < S.maxAccounts;

    var rows = keys.map(function (acc) {
      var st = S.stats[acc] || {};
      var prof = st.profile || {};
      var sum = st.summary || {};
      var state = S.states[acc] || {};
      var active = isAccActive(acc);
      var name = fullNameOf(prof, acc);
      var uname = prof.username ? '@' + prof.username : '—';
      var phone = prof.phone ? '+' + String(prof.phone).replace(/^\+/, '') : '—';
      var enabled = FEATURES.filter(function (f) { return !!state[f.key]; }).map(function (f) { return f.title.split(' ')[0]; });

      return '<tr>' +
        '<td data-label="Akkaunt">' +
          '<div class="ub-acc-cell">' +
            avatarHtml(prof.id || acc, name, 'sm', st.updated_at) +
            '<div class="ub-acc-cell-txt"><strong title="' + App.esc(name) + '">' + App.esc(name) + '</strong>' +
            '<small>' + App.esc(acc + ' · ' + uname) + '</small></div>' +
          '</div>' +
        '</td>' +
        '<td data-label="Telefon / ID" title="' + App.esc(phone + ' · ' + (prof.id || '')) + '">' +
          App.esc(phone) + (prof.id ? ' · ' + App.esc(prof.id) : '') +
        '</td>' +
        '<td class="col-sm" data-label="Holat">' +
          '<span class="ub-badge ' + (active ? 'ok' : 'warn') + '"><span class="ub-badge-dot"></span>' + (active ? 'Ishlayapti' : 'To‘xtagan') + '</span>' +
        '</td>' +
        '<td class="col-sm" data-label="Chatlar">' + Number(sum.total_chats || 0) + ' ta</td>' +
        '<td data-label="Faol rejimlar">' + App.esc(enabled.length ? enabled.join(', ') : 'O‘chiq') + '</td>' +
        '<td class="col-xs">' +
          (acc === S.acc
            ? '<span class="ub-badge">Tanlangan</span>'
            : '<button type="button" class="btn sm sec" data-act="ubAcc" data-arg=\'' + App.arg({ acc: acc, tab: 'chats' }) + '\'>O‘tish</button>') +
        '</td>' +
        '</tr>';
    }).join('');

    host.innerHTML = '<div class="ub-section-title">' +
        '<h2>Ulangan sessiyalar (' + keys.length + ' / ' + S.maxAccounts + ')</h2>' +
        (canAdd ? '<button type="button" class="btn sm" data-act="ubAddAccSheet"><span data-icon="plus" data-icon-size="14"></span>Yangi akkaunt ulash</button>' : '<span>Slot limiti to‘lgan</span>') +
      '</div>' +
      '<table class="ub-table"><thead><tr>' +
        '<th>Akkaunt</th><th>Telefon / ID</th><th class="col-sm">Holat</th><th class="col-sm">Chatlar</th><th>Faol rejimlar</th><th class="col-xs">Amal</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  /* ---- 5-TAB: Amallar jurnali (`actionlog`) ---- */
  function renderLogsTab(host) {
    var logInfo = S.actionlog[S.acc] || { log: [], pending: 0 };
    var items = (logInfo.log || []).slice().reverse();

    var bodyHtml = !items.length
      ? App.empty({ icon: 'clock', title: 'Jurnal bo‘sh', text: 'Ushbu akkauntda hali navbat orqali chat amallari bajarilmagan.' })
      : '<table class="ub-table"><thead><tr>' +
          '<th class="col-sm">Vaqt</th><th>Chat</th><th class="col-sm">Amal</th><th class="col-sm">Holat</th>' +
        '</tr></thead><tbody>' +
        items.map(function (entry) {
          var ok = entry.ok !== false && !entry.error;
          var actName = ACTION_LABEL_MAP[entry.action] || entry.action || '—';
          var title = entry.title || (entry.chat_id ? String(entry.chat_id) : '—');
          var note = ok ? 'Bajarildi' : String(entry.error || 'Xato');
          return '<tr>' +
            '<td class="col-sm" data-label="Vaqt">' + App.esc(formatLogTime(entry.at || entry.ts || entry.time)) + '</td>' +
            '<td data-label="Chat" title="' + App.esc(title) + '">' + App.esc(title) + '</td>' +
            '<td class="col-sm" data-label="Amal">' + App.esc(actName) + '</td>' +
            '<td class="col-sm" data-label="Holat"><span class="ub-badge ' + (ok ? 'ok' : 'err') + '" title="' + App.esc(note) + '">' + App.esc(note) + '</span></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table>';

    host.innerHTML = '<div class="ub-section-title">' +
        '<h2>' + App.esc(S.acc) + ' — Bajarilgan amallar tarixi</h2>' +
        '<span>Navbatda kutayotgan: ' + Number(logInfo.pending || 0) + ' ta</span>' +
      '</div>' + bodyHtml;
  }

  /* ---- Chat ustida amal yuborish ---- */
  function executeChatAction(chatId, title, actionId, rowEl) {
    if (rowEl) rowEl.classList.add('acting');
    return App.call('userbot_chat_action', {
      acc: S.acc,
      chat_action: actionId,
      chat_id: chatId,
      title: title || ''
    }).then(function (res) {
      if (rowEl) {
        rowEl.classList.remove('acting');
        rowEl.classList.add('done');
      }
      if (!S.actionlog[S.acc]) S.actionlog[S.acc] = { log: [], pending: 0 };
      if (res && typeof res.pending === 'number') S.actionlog[S.acc].pending = res.pending;
      App.toast((title || chatId) + ' — ' + (ACTION_LABEL_MAP[actionId] || actionId) + ' navbatga qo‘shildi');
      if (actionId.indexOf('autoread_') === 0) {
        setTimeout(function () { fetchOverview(true); }, 2200);
      }
    }).catch(function (err) {
      if (rowEl) rowEl.classList.remove('acting');
      App.toast((err && err.message) || 'Amalni bajarib bo‘lmadi');
    });
  }

  /* ---- Yakka chat amallari oynasi (Bottom Sheet) ---- */
  function openChatActionSheet(item) {
    var title = item.title || ('Chat ' + item.id);
    var html = '<div class="ub-sheet-actions">' +
      CHAT_ACTIONS.map(function (a) {
        return '<button type="button" class="ub-sheet-act' + (a.danger ? ' danger' : '') + '" ' +
          'data-ub-sheet-act="' + a.id + '">' +
          '<span data-icon="' + a.icon + '" data-icon-size="16"></span>' +
          '<span>' + App.esc(a.label) + '</span>' +
        '</button>';
      }).join('') +
      '<button type="button" class="ub-sheet-act" data-ub-sheet-copy="1">' +
        '<span data-icon="copy" data-icon-size="16"></span>' +
        '<span>Chat ID nusxalash (' + App.esc(item.id) + ')</span>' +
      '</button>' +
      '</div>';

    var sh = App.sheet(html, { title: title });
    sh.querySelectorAll('[data-ub-sheet-act]').forEach(function (btn) {
      btn.onclick = function () {
        var act = btn.getAttribute('data-ub-sheet-act');
        App.closeSheet();
        if (ACTION_DANGER_MAP[act]) {
          App.confirm(
            '"' + title + '" uchun "' + (ACTION_LABEL_MAP[act] || act) + '" amalini navbatga yuborasizmi?',
            function () { executeChatAction(item.id, title, act, null); },
            { title: 'Amalni tasdiqlang', yes: 'Tasdiqlash', danger: true }
          );
        } else {
          executeChatAction(item.id, title, act, null);
        }
      };
    });
    var copyBtn = sh.querySelector('[data-ub-sheet-copy]');
    if (copyBtn) {
      copyBtn.onclick = function () {
        App.closeSheet();
        copyText(String(item.id));
      };
    }
  }

  /* ---- 3-bosqichli MTProto yangi akkaunt ulash oynasi ---- */
  function openAddAccountWizard() {
    S.wizardLoginId = '';
    var html = '<div id="ub-wiz">' +
      '<div class="ub-wizard-status" id="ub-wiz-status">Xalqaro formatdagi telefon raqamni kiriting.</div>' +
      '<div id="ub-wiz-step-phone">' +
        '<label class="field"><span>Telefon raqam</span>' +
        '<input type="tel" class="input" id="ub-wiz-phone" placeholder="+998901234567" autocomplete="off"></label>' +
        '<div class="btn-row"><button type="button" class="btn sec" id="ub-wiz-cancel-1">Bekor</button>' +
        '<button type="button" class="btn" id="ub-wiz-send-code">Kod yuborish</button></div>' +
      '</div>' +
      '<div id="ub-wiz-step-code" class="hidden">' +
        '<label class="field"><span>Telegram tasdiqlash kodi</span>' +
        '<input type="text" inputmode="numeric" class="input" id="ub-wiz-code" placeholder="12345" autocomplete="one-time-code"></label>' +
        '<div class="btn-row"><button type="button" class="btn sec" id="ub-wiz-cancel-2">Bekor</button>' +
        '<button type="button" class="btn" id="ub-wiz-verify-code">Tasdiqlash</button></div>' +
      '</div>' +
      '<div id="ub-wiz-step-pass" class="hidden">' +
        '<label class="field"><span>Ikki bosqichli bulutli parol (2FA)</span>' +
        '<input type="password" class="input" id="ub-wiz-pass" placeholder="Parolni kiriting" autocomplete="off"></label>' +
        '<div class="btn-row"><button type="button" class="btn sec" id="ub-wiz-cancel-3">Bekor</button>' +
        '<button type="button" class="btn" id="ub-wiz-verify-pass">Kirish</button></div>' +
      '</div>' +
      '</div>';

    var sh = App.sheet(html, { title: 'Yangi Telegram akkaunt ulash' });
    var stEl = sh.querySelector('#ub-wiz-status');
    var sPhone = sh.querySelector('#ub-wiz-step-phone');
    var sCode = sh.querySelector('#ub-wiz-step-code');
    var sPass = sh.querySelector('#ub-wiz-step-pass');
    var iPhone = sh.querySelector('#ub-wiz-phone');
    var iCode = sh.querySelector('#ub-wiz-code');
    var iPass = sh.querySelector('#ub-wiz-pass');

    function setStatus(msg, isErr) {
      if (!stEl) return;
      stEl.textContent = msg || '';
      stEl.classList.toggle('err', !!isErr);
    }

    function showStep(step) {
      sPhone.classList.toggle('hidden', step !== 'phone');
      sCode.classList.toggle('hidden', step !== 'code');
      sPass.classList.toggle('hidden', step !== 'pass');
      var target = step === 'phone' ? iPhone : (step === 'code' ? iCode : iPass);
      if (target) setTimeout(function () { try { target.focus(); } catch (_) {} }, 80);
    }

    function cancelWizard() {
      var lid = S.wizardLoginId;
      S.wizardLoginId = '';
      if (lid) {
        App.call('userbot_account_cancel', { login_id: lid }).catch(function () {});
      }
      App.closeSheet();
    }

    function finishWizard(res) {
      S.wizardLoginId = '';
      App.closeSheet();
      var who = res.username ? ('@' + res.username) : (res.name || res.slot || 'Akkaunt');
      App.toast(who + ' muvaffaqiyatli ulandi (' + (res.slot || '') + ')');
      if (res.slot) S.acc = res.slot;
      fetchOverview(false);
    }

    sh.querySelector('#ub-wiz-cancel-1').onclick = cancelWizard;
    sh.querySelector('#ub-wiz-cancel-2').onclick = cancelWizard;
    sh.querySelector('#ub-wiz-cancel-3').onclick = cancelWizard;

    var btnSend = sh.querySelector('#ub-wiz-send-code');
    btnSend.onclick = function () {
      var phone = (iPhone.value || '').trim();
      if (!phone) { setStatus('Telefon raqamni kiriting.', true); return; }
      btnSend.disabled = true;
      setStatus('Telegram orqali kod yuborilmoqda…', false);
      App.call('userbot_account_start', { phone: phone }, { timeout: 28000 }).then(function (res) {
        btnSend.disabled = false;
        S.wizardLoginId = res.login_id || '';
        setStatus('Slot: ' + (res.slot || '') + ' — Telegram’ga kelgan kodni kiriting.', false);
        showStep('code');
      }).catch(function (err) {
        btnSend.disabled = false;
        setStatus((err && err.message) || 'Kod yuborishda xatolik', true);
      });
    };

    var btnCode = sh.querySelector('#ub-wiz-verify-code');
    btnCode.onclick = function () {
      var code = (iCode.value || '').trim();
      if (!code) { setStatus('Tasdiqlash kodini kiriting.', true); return; }
      btnCode.disabled = true;
      setStatus('Kod tekshirilmoqda…', false);
      App.call('userbot_account_code', { login_id: S.wizardLoginId, code: code }, { timeout: 28000 }).then(function (res) {
        btnCode.disabled = false;
        if (res.need_password) {
          setStatus('Akkauntda 2FA yoqilgan — bulutli parolni kiriting.', false);
          showStep('pass');
          return;
        }
        finishWizard(res);
      }).catch(function (err) {
        btnCode.disabled = false;
        setStatus((err && err.message) || 'Kod noto‘g‘ri', true);
      });
    };

    var btnPass = sh.querySelector('#ub-wiz-verify-pass');
    btnPass.onclick = function () {
      var pw = iPass.value || '';
      if (!pw) { setStatus('Bulutli parolni kiriting.', true); return; }
      btnPass.disabled = true;
      setStatus('Sessiya ochilmoqda…', false);
      App.call('userbot_account_password', { login_id: S.wizardLoginId, password: pw }, { timeout: 28000 }).then(function (res) {
        iPass.value = '';
        btnPass.disabled = false;
        finishWizard(res);
      }).catch(function (err) {
        iPass.value = '';
        btnPass.disabled = false;
        setStatus((err && err.message) || 'Parol tasdiqlanmadi', true);
      });
    };

    setTimeout(function () { try { iPhone.focus(); } catch (_) {} }, 120);
  }

  function copyText(txt) {
    if (!txt) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        App.toast('Nusxalandi: ' + txt);
      }).catch(function () {
        App.toast('Nusxa olinmadi');
      });
    }
  }

  /* ---- Global App.actions ulanmalari ---- */
  App.actions.ubAcc = function (arg) {
    if (!arg || !arg.acc) return;
    S.acc = arg.acc;
    if (arg.tab) S.tab = arg.tab;
    S.visibleLimit = PAGE_STEP;
    S.batchAction = '';
    S.batchOpen = false;
    syncUrlSilent();
    paintShell();
  };

  App.actions.ubTab = function (arg) {
    if (!arg || !arg.tab) return;
    S.tab = arg.tab;
    S.search = '';
    S.visibleLimit = PAGE_STEP;
    S.batchAction = '';
    S.batchOpen = false;
    syncUrlSilent();
    paintShell();
  };

  App.actions.ubChatFilter = function (arg) {
    S.chatFilter = (arg && arg.f) || 'all';
    S.visibleLimit = PAGE_STEP;
    renderActiveTab();
  };

  App.actions.ubOwnedFilter = function (arg) {
    S.ownedFilter = (arg && arg.f) || 'channels';
    renderActiveTab();
  };

  App.actions.ubShowMore = function () {
    S.visibleLimit += PAGE_STEP;
    paintChatsListOnly();
  };

  App.actions.ubToggleBatch = function () {
    S.batchOpen = !S.batchOpen;
    if (!S.batchOpen) S.batchAction = '';
    renderActiveTab();
  };

  App.actions.ubSetBatch = function (arg) {
    S.batchAction = (arg && arg.act) || '';
    S.batchOpen = false;
    renderActiveTab();
  };

  App.actions.ubChatMenu = function (arg) {
    if (!arg || arg.id === undefined) return;
    openChatActionSheet(arg);
  };

  App.actions.ubCopy = function (arg) {
    if (arg && arg.text) copyText(String(arg.text));
  };

  App.actions.ubRefresh = function () {
    triggerMtprotoSync();
  };

  App.actions.ubReload = function () {
    fetchOverview(false);
  };

  App.actions.ubAddAccSheet = function () {
    openAddAccountWizard();
  };

  App.actions.ubAutoreadKind = function (arg) {
    if (!arg || !arg.kind) return;
    var cur = (S.autoread[S.acc] && S.autoread[S.acc].kinds) ? S.autoread[S.acc].kinds.slice() : [];
    var idx = cur.indexOf(arg.kind);
    if (idx >= 0) cur.splice(idx, 1);
    else cur.push(arg.kind);

    App.call('userbot_autoread', { acc: S.acc, kinds: cur }).then(function (res) {
      if (!S.autoread[S.acc]) S.autoread[S.acc] = { kinds: [], chats: [], except: [] };
      S.autoread[S.acc].kinds = (res && res.kinds) || cur;
      if (!S.states[S.acc]) S.states[S.acc] = {};
      S.states[S.acc].autoread = S.autoread[S.acc].kinds.length > 0 || (S.autoread[S.acc].chats || []).length > 0;
      App.toast(AUTOREAD_KIND_LABELS[arg.kind] + (idx >= 0 ? ' o‘chirildi' : ' yoqildi'));
      renderActiveTab();
    }).catch(function (err) {
      App.toast((err && err.message) || 'Saqlashda xatolik');
    });
  };

  App.actions.ubAddAutoreadChat = function () {
    App.prompt({
      title: 'Avto-o‘qishga chat qo‘shish',
      label: 'Chat yoki kanal ID raqami (masalan: -1002365041155)',
      ok: 'Qo‘shish'
    }, function (val) {
      var cid = Number(val.trim());
      if (!Number.isInteger(cid) || cid === 0) {
        App.toast('To‘g‘ri butun sonli Chat ID kiriting');
        return;
      }
      executeChatAction(cid, String(cid), 'autoread_add', null);
    });
  };

  App.actions.ubQuickChatAct = function (arg) {
    if (!arg || !arg.id || !arg.act) return;
    executeChatAction(arg.id, arg.title || String(arg.id), arg.act, null);
  };

  App.actions.ubJoinPrompt = function () {
    App.prompt({
      title: 'Kanal yoki guruhga a’zo bo‘lish',
      label: 'Ommaviy @username kiriting',
      ok: 'Navbatga qo‘shish'
    }, function (val) {
      var uname = val.trim().replace(/^@/, '');
      if (!/^[A-Za-z0-9_]{3,40}$/.test(uname)) {
        App.toast('To‘g‘ri @username kiriting');
        return;
      }
      App.call('userbot_chat_action', {
        acc: S.acc,
        chat_action: 'join',
        chat_id: 0,
        username: uname,
        title: '@' + uname
      }).then(function () {
        App.toast('@' + uname + ' ga a’zo bo‘lish navbatga qo‘shildi');
      }).catch(function (err) {
        App.toast((err && err.message) || 'Xatolik yuz berdi');
      });
    });
  };

  App.actions.ubSavePersona = function () {
    var ta = document.getElementById('ub-persona-ta');
    var text = ta ? ta.value : S.personaDraft;
    if (!text || !text.trim()) {
      App.toast('Persona matni bo‘sh bo‘lmasin');
      return;
    }
    App.call('userbot_persona_save', { text: text }).then(function (res) {
      S.persona = { text: text, bytes: (res && res.bytes) || utf8Bytes(text) };
      S.personaDraft = text;
      S.personaDirty = false;
      App.toast('Persona saqlandi (' + S.persona.bytes + ' bayt)');
      renderActiveTab();
    }).catch(function (err) {
      App.toast((err && err.message) || 'Persona saqlanmadi');
    });
  };

  /* ---- Ko'rinishni ro'yxatdan o'tkazish (`#/manage/telegram-userbot`) ---- */
  App.view(VIEW_NAME, {
    nav: 'manage',
    title: 'Telegram Userbot',
    render: function (_page, params) {
      clearTimers();
      params = params || {};
      if (params.acc) S.acc = String(params.acc);
      if (params.tab && TABS.some(function (t) { return t.id === params.tab; })) {
        S.tab = params.tab;
      }
      S.visibleLimit = PAGE_STEP;
      S.batchOpen = false;
      S.batchAction = '';

      paintShell();
      fetchOverview(S.loaded);

      autoTimer = setInterval(function () {
        if (!document.hidden && !S.syncing && App.currentView() === VIEW_NAME) {
          fetchOverview(true);
        }
      }, 30000);
    },
    leave: function () {
      clearTimers();
    }
  });
})();
