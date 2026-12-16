(function () {
  'use strict';

  var metricLabels = {
    reach: 'Qamrov', views: 'Ko‘rishlar', saved: 'Saqlashlar', shares: 'Ulashishlar',
    accounts_engaged: 'Faol akkauntlar', total_interactions: 'Jami faollik', profile_links_taps: 'Profil havolasi bosishlari'
  };

  function date(value) {
    var time = new Date(value);
    return Number.isNaN(time.getTime()) ? '' : time.toLocaleString('uz-UZ');
  }

  function text(node, value) {
    node.textContent = value == null ? '' : String(value);
    return node;
  }

  function element(tag, value, css) {
    var node = document.createElement(tag);
    if (css) node.className = css;
    return text(node, value);
  }

  function button(label, action, primary) {
    var node = element('button', label, primary ? 'btn' : 'btn sec');
    node.type = 'button';
    node.onclick = action;
    return node;
  }

  function safeUrl(value, hosts) {
    try {
      var url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password && hosts(url.hostname)) return url.href;
    } catch (_) {}
    return '';
  }

  function link(value, label) {
    var url = safeUrl(value, function (host) { return host === 'instagram.com' || host === 'www.instagram.com'; });
    if (!url) return null;
    var anchor = element('a', label);
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    return anchor;
  }

  function query(values) {
    return { query: new URLSearchParams(values).toString() };
  }

  function send(action, fields, label) {
    var body = new FormData();
    Object.keys(fields).forEach(function (key) { body.append(key, fields[key]); });
    return App.callForm(action, body, { label: label, retries: 1 });
  }

  function metrics(data, section) {
    section.replaceChildren();
    var rows = data.insights || [];
    if (!rows.length) {
      section.textContent = data.insights_error || 'Statistika hali mavjud emas.';
      return;
    }
    var list = element('ul', '', 'ig-reach-list');
    rows.forEach(function (item) {
      var label = metricLabels[item.name] || item.name;
      if (typeof item.value === 'number') {
        list.appendChild(element('li', label + ' · ' + item.value.toLocaleString('uz-UZ')));
      }
      (item.values || []).forEach(function (row) {
        if (typeof row.value !== 'number') return;
        var day = row.end_time ? ' · ' + new Date(row.end_time).toLocaleDateString('uz-UZ') : '';
        list.appendChild(element('li', label + day + ' · ' + row.value.toLocaleString('uz-UZ')));
      });
    });
    if (list.childElementCount) section.appendChild(list);
    else section.textContent = 'Statistika hali mavjud emas.';
  }

  function displayNumber(value) {
    return Number.isFinite(value) ? value.toLocaleString('uz-UZ') : '—';
  }

  function shortDate(value) {
    var day = new Date(value);
    var months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
    return Number.isFinite(day.getTime()) ? day.getDate() + ' ' + months[day.getMonth()] : '';
  }

  function icon(name, size) {
    var node = element('span', '', 'ig-symbol');
    node.innerHTML = AppIcons.svg(name, { size: size || 16, strokeWidth: 1.7 });
    return node;
  }

  function imageUrl(value) {
    if (typeof value === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{16,45000}$/.test(value)) {
      return value;
    }
    return safeUrl(value, function (host) {
      return /\.(?:cdninstagram\.com|fbcdn\.net|instagram\.com)$/.test(host);
    });
  }

  function thumbnail(url, fallback) {
    var frame = element('span', '', 'ig-thumbnail');
    frame.appendChild(icon(fallback, 19));
    if (url) {
      var image = element('img');
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.onerror = function () { image.remove(); };
      image.src = url;
      frame.appendChild(image);
    }
    return frame;
  }

  function cover(item) {
    var url = item.thumbnail_url || (item.media_type === 'VIDEO' ? '' : item.media_url);
    return thumbnail(imageUrl(url), item.media_type === 'VIDEO' ? 'play' : 'image');
  }

  var LOCAL_STATE = { loaded: false, accounts: [], activeHandle: '' };
  var metaLibraries = new Map();
  var ACTIVE_ACC_KEY = 'ig_active_account_v1';

  function getSavedHandle() {
    try { return sessionStorage.getItem(ACTIVE_ACC_KEY) || ''; } catch (_) { return ''; }
  }
  function saveActiveHandle(handle) {
    try { sessionStorage.setItem(ACTIVE_ACC_KEY, handle || ''); } catch (_) {}
  }

  function activeLocalAccount() {
    if (!LOCAL_STATE.accounts.length) return null;
    var found = LOCAL_STATE.accounts.find(function (a) {
      return (a.handle || a.username) === LOCAL_STATE.activeHandle;
    });
    return found || LOCAL_STATE.accounts[0];
  }

  function localHandle(account) {
    return account.handle || account.username || '';
  }

  function postCode(item) {
    const permalink = safeUrl(item.permalink, host => host === 'www.instagram.com' || host === 'instagram.com');
    return permalink ? new URL(permalink).pathname.split('/')[2] || '' : item.code || '';
  }

  async function matchesMetaAccount(account) {
    const linked = await App.call('instagram_meta_profile', null, query({days: '7'}));
    return linked.account?.username?.toLowerCase() === localHandle(account).toLowerCase();
  }

  function metaLibrary(account) {
    const handle = localHandle(account).toLowerCase();
    if (!metaLibraries.has(handle)) {
      const request = (async function () {
        const items = new Map();
        if (!await matchesMetaAccount(account)) return items;
        const wanted = new Set((account.posts || []).map(postCode).filter(Boolean));
        if (!wanted.size) return items;
        let after = '';
        for (let page = 0; page < 3; page++) {
          const result = await App.call('instagram_meta_library', null, query({collection: 'media', after}));
          for (const item of result.items || []) {
            const code = postCode(item);
            if (wanted.has(code)) items.set(code, item);
          }
          if (items.size === wanted.size || !result.after || result.after === after) break;
          after = result.after;
        }
        return items;
      })().catch(error => {
        if (metaLibraries.get(handle) === request) metaLibraries.delete(handle);
        throw error;
      });
      metaLibraries.set(handle, request);
    }
    return metaLibraries.get(handle);
  }

  function openPost(item, section) {
    const account = item.detail_ref ? null : activeLocalAccount();
    const post = item.detail_ref || (account && (item.id || postCode(item)));
    if (!post) return;
    const params = {post: String(post), section};
    if (account) params.account = localHandle(account);
    App.go('manage/instagram-userbot', params);
  }

  App.instagramLocalPost = async function (handle, id, refresh) {
    if (!LOCAL_STATE.loaded || refresh) await fetchLocalSnapshot();
    const account = LOCAL_STATE.accounts.find(entry => localHandle(entry) === handle);
    const item = account?.posts?.find(entry => String(entry.id || postCode(entry)) === id);
    if (!item) throw new Error('Nashr oxirgi sinxronizatsiyada topilmadi. Kutubxonadan qayta oching.');
    if (refresh) metaLibraries.delete(handle.toLowerCase());
    const matches = await metaLibrary(account).catch(() => new Map());
    const meta = matches.get(postCode(item));
    if (meta?.detail_ref) {
      try {
        return await App.call('instagram_meta_post_overview', null,
          query({ref: meta.detail_ref, refresh: refresh ? '1' : '0'}));
      } catch (_) {
        // Meta statistikasi vaqtincha yuklanmasa, sinxronlangan qiymatlar ko‘rinadi.
      }
    }
    return {
      source: 'snapshot', account: handle, is_post: true,
      owner: {username: handle, profile_picture_url: account.avatar},
      item: {...item, ticket: meta?.ticket, media_url: meta?.media_url},
      metrics: {likes: item.like_count, comments: item.comments_count}
    };
  };

  function fetchLocalSnapshot() {
    return fetch(App.api + '?action=instagram_local_snapshot', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (res) {
        var snap = res && res.snapshot;
        if (!res || res.success === false) throw new Error('Instagram sinxronizatsiya ma’lumoti olinmadi.');
        var accs = snap && Array.isArray(snap.accounts) ? snap.accounts.filter(a => a && localHandle(a)) : [];
        // shamsiyev.wn ni birinchi o'ringa qo'yamiz (eng faol asosiy akkaunt)
        accs.sort(function (a, b) {
          var primary = Number(b.handle === 'shamsiyev.wn') - Number(a.handle === 'shamsiyev.wn');
          if (primary) return primary;
          return (b.followers_count || 0) - (a.followers_count || 0);
        });
        metaLibraries.clear();
        LOCAL_STATE.accounts = accs;
        LOCAL_STATE.loaded = true;
        var saved = getSavedHandle();
        if (saved && accs.some(function (a) { return (a.handle || a.username) === saved; })) {
          LOCAL_STATE.activeHandle = saved;
        } else if (accs.length) {
          LOCAL_STATE.activeHandle = accs[0].handle || accs[0].username || '';
        }
        return LOCAL_STATE;
      })
      .catch(function () { return LOCAL_STATE; });
  }

  function igCall(action, body, opts) {
    var acc = activeLocalAccount();
    if (!acc) return App.call(action, body, opts);
    var params = new URLSearchParams((opts && opts.query) || '');
    if (action === 'instagram_meta_profile') {
      return Promise.resolve({
        account: {
          id: acc.user_id || acc.handle,
          username: acc.handle || acc.username,
          name: acc.name || acc.handle,
          followers_count: acc.followers_count || 0,
          follows_count: acc.following_count || 0,
          media_count: acc.posts_count || (acc.posts || []).length,
          profile_picture_url: acc.avatar || ''
        },
        insights: []
      });
    }
    if (action === 'instagram_meta_activity') {
      var kind = params.get('kind') || 'followers';
      if (kind === 'followers') {
        var days = (acc.follower_days || []).map(function (d) {
          return {
            calendar_date: d.date,
            end_time: d.date + 'T23:59:59.000Z',
            value: Number(d.gained_count) || 0,
            unfollowed_count: Number(d.unfollowed_count) || 0,
            followers: d.followers || [],
            unfollowed: d.unfollowed || []
          };
        });
        return Promise.resolve({ insights: [{ name: 'follower_count', values: days }] });
      }
      var likesTotal = (acc.posts || []).reduce(function (s, p) { return s + (Number(p.like_count) || 0); }, 0);
      return Promise.resolve({ insights: [{ name: 'likes', value: likesTotal }] });
    }
    if (action === 'instagram_meta_library') {
      var col = params.get('collection') || 'media';
      if (col === 'stories') {
        return matchesMetaAccount(acc).then(function (matched) {
          if (!matched) throw new Error('Faol storylarni yuklash uchun shu akkauntning Meta ulanishi kerak.');
          return App.call(action, body, opts);
        });
      }
      return Promise.resolve({ items: acc.posts || [], after: '' });
    }
    return App.call(action, body, opts);
  }

  function profile(root, days, workspace, latest) {
    var scope = root.parentElement || root;
    var status = scope.querySelector('[data-ig-meta-account]');
    var reach = root.querySelector('[data-ig-reach]');
    var numbers = root.querySelector('[data-ig-meta-numbers]');
    var selector = root.querySelector('[data-ig-period]');
    var accountMetrics = root.querySelector('[data-ig-meta-insights]');
    function active() { return root.isConnected && latest() && (!selector || selector.value === days); }
    if (reach) reach.textContent = 'Qamrov yuklanmoqda…';
    if (accountMetrics) accountMetrics.textContent = 'Statistika yuklanmoqda…';
    if (numbers) numbers.setAttribute('aria-busy', 'true');
    igCall('instagram_meta_profile', null, query({ days: days })).then(function (data) {
      if (!active()) return;
      var account = data.account;
      if (!account) throw new Error('Meta profilini yuklab bo‘lmadi.');
      var handle = '@' + account.username;
      var labelText = Number.isFinite(account.followers_count) && account.followers_count > 0
        ? handle + ' · ' + displayNumber(account.followers_count)
        : handle;
      var accountLink = link('https://www.instagram.com/' + encodeURIComponent(account.username) + '/', labelText);
      accountLink.prepend(thumbnail(imageUrl(account.profile_picture_url), 'user'));
      status.replaceChildren(accountLink);
      workspace.connect(account);
      if (numbers) numbers.replaceChildren();
      root.querySelectorAll('[data-ig-days]').forEach(function (node) { node.textContent = 'So‘nggi ' + days + ' kun'; });
      var insights = data.insights || [];
      function metric(name) { return insights.find(function (row) { return row.name === name; }) || {}; }
      if (numbers) {
        [
          ['Kuzatuvchilar', account.followers_count, 'Joriy hisob', 'users'],
          ['Ko‘rishlar', metric('views').value, 'So‘nggi ' + days + ' kun', 'eye'],
          ['Jami faollik', metric('total_interactions').value, 'So‘nggi ' + days + ' kun', 'activity'],
          ['Postlar', account.media_count, 'Jami e’lon qilingan', 'image']
        ].forEach(function (pair) {
          var card = element('div');
          var label = element('dt', pair[0]);
          label.prepend(icon(pair[3]));
          card.append(label, element('dd', displayNumber(pair[1])), element('small', pair[2]));
          numbers.appendChild(card);
        });
      }
      var audience = root.querySelector('[data-ig-audience]');
      if (audience) {
        audience.replaceChildren();
        [['Faol akkauntlar', metric('accounts_engaged').value], ['Profil havolasiga bosishlar', metric('profile_links_taps').value]].forEach(function (pair) {
          var row = element('div', '', 'ig-audience-row');
          row.append(element('span', pair[0]), element('b', displayNumber(pair[1])));
          audience.appendChild(row);
        });
      }
      if (reach) {
        var rows = (metric('reach').values || []).filter(function (row) {
          return Number.isFinite(row.value) && Number.isFinite(Date.parse(row.end_time));
        }).sort(function (a, b) { return Date.parse(a.end_time) - Date.parse(b.end_time); });
        reach.replaceChildren();
        if (rows.length) {
          var max = Math.max(1, ...rows.map(function (row) { return row.value; }));
          var bars = element('div', '', 'ig-bars');
          bars.classList.toggle('ig-bars-compact', rows.length > 7);
          rows.forEach(function (row, index) {
            var bar = element('div');
            bar.title = shortDate(row.end_time) + ' · ' + displayNumber(row.value);
            if (index % Math.ceil(rows.length / 6) === 0) bar.className = 'ig-bar-label';
            var track = element('span', '', 'ig-track');
            var fill = element('i');
            fill.style.height = (100 * row.value / max) + '%';
            track.appendChild(fill);
            bar.append(element('b', displayNumber(row.value)), track, element('small', shortDate(row.end_time)));
            bars.appendChild(bar);
          });
          reach.appendChild(bars);
        } else reach.textContent = data.insights_error || 'Kunlik qamrov hali mavjud emas.';
      }
      if (accountMetrics) metrics(data, accountMetrics);
    }).catch(function (error) {
      if (!active()) return;
      if (!status.querySelector('a')) status.textContent = 'Profil yuklanmadi.';
      if (numbers) numbers.replaceChildren();
      var aud = root.querySelector('[data-ig-audience]');
      if (aud) aud.textContent = '—';
      if (reach) reach.textContent = error.message;
      if (accountMetrics) accountMetrics.textContent = error.message;
    }).finally(function () {
      if (active() && numbers) numbers.removeAttribute('aria-busy');
    });
  }

  function mediaKind(item) {
    if (item.media_product_type === 'REELS') return 'Reel';
    if (item.media_type === 'CAROUSEL_ALBUM') return 'Karusel';
    return item.media_type === 'VIDEO' ? 'Video' : 'Post';
  }

  function activityPanel(root, section) {
    var list = root.querySelector('[data-ig-recent]');
    var controls = root.querySelector('[data-ig-activity-tabs]');
    var selected = section === 'activity-likes' || section === 'activity-comments' ? section.slice(9) : 'followers';
    var days = '7';
    var posts = null;
    var postsError = '';
    var revision = 0;
    var cache = new Map();

    function openRow(item, title, detail, avatar, container) {
      var row = element('button', '', 'ig-event');
      row.type = 'button';
      var copy = element('span', '', 'ig-event-copy');
      copy.append(element('strong', title), element('small', detail));
      row.append(avatar, copy);
      row.onclick = function () { openPost(item, 'activity-' + selected); };
      container.appendChild(row);
    }

    function getData(key, load) {
      if (!cache.has(key)) {
        var request = load().catch(function (error) {
          if (cache.get(key) === request) cache.delete(key);
          throw error;
        });
        cache.set(key, request);
      }
      return cache.get(key);
    }

    function accountActivity() {
      return igCall('instagram_meta_activity', null, query({ kind: selected, days: days }));
    }

    async function recentComments() {
      var latest = posts.slice(0, 5);
      var account = activeLocalAccount();
      var matches = account ? await metaLibrary(account) : null;
      var targets = latest.filter(item => item.comments_count !== 0);
      var withTickets = targets.map(item => ({item, ticket: matches ? matches.get(postCode(item))?.ticket : item.ticket}));
      return Promise.allSettled(withTickets.filter(entry => entry.ticket).map(function ({item, ticket}) {
        return App.call('instagram_meta_comments', null, query({ ticket })).then(function (data) {
          return (data.items || []).filter(function (comment) {
            return !comment.hidden && Number.isFinite(Date.parse(comment.timestamp));
          }).map(function (comment) { return { post: item, comment: comment }; });
        });
      })).then(function (results) {
        var rows = results.flatMap(function (result) { return result.status === 'fulfilled' ? result.value : []; });
        rows.sort(function (a, b) { return Date.parse(b.comment.timestamp) - Date.parse(a.comment.timestamp); });
        return { rows: rows.slice(0, 5), failures: results.filter(function (result) { return result.status === 'rejected'; }).length,
          unavailable: withTickets.filter(entry => !entry.ticket).length, checked: latest.length };
      });
    }

    function paint() {
      var version = ++revision;
      function active() { return list.isConnected && version === revision; }
      function showError(error) {
        if (!active()) return;
        list.replaceChildren(element('p', error.message, 'ig-activity-note'), button('Qayta urinish', paint));
      }
      list.textContent = 'Yuklanmoqda…';
      if (selected === 'followers') {
        getData('followers:' + days, accountActivity).then(function (data) {
          if (!active()) return;
          var metric = (data.insights || []).find(function (item) { return item.name === 'follower_count'; });
          var rows = ((metric && metric.values) || []).filter(function (row) {
            return Number.isFinite(row.value) && row.value >= 0 && Number.isFinite(Date.parse(row.end_time));
          }).sort(function (a, b) { return Date.parse(b.end_time) - Date.parse(a.end_time); });
          list.replaceChildren();
          if (!rows.length) {
            list.appendChild(element('p', 'Bu davr uchun obuna statistikasi hali mavjud emas.', 'ig-activity-note'));
            return;
          }
          var maxVal = Math.max(1, ...rows.map(function (r) { return r.value; }));

          function renderPersonRow(person, toneCls) {
            var uname = String(person.username || '').replace(/^@/, '');
            var href = uname ? 'https://www.instagram.com/' + encodeURIComponent(uname) + '/' : '';
            var item = element(href ? 'a' : 'div', '', 'ig-follower-row ' + toneCls);
            if (href) {
              item.href = href;
              item.target = '_blank';
              item.rel = 'noopener noreferrer';
            }
            var av = element('span', '', 'ig-follower-av');
            var imgUrl = imageUrl(person.avatar);
            if (imgUrl) {
              var img = element('img');
              img.src = imgUrl;
              img.alt = '';
              img.loading = 'lazy';
              img.referrerPolicy = 'no-referrer';
              av.appendChild(img);
            } else {
              av.textContent = (person.name || uname || '?').trim().slice(0, 1).toUpperCase();
            }
            var info = element('span', '', 'ig-follower-info');
            info.append(
              element('strong', person.name || uname || 'Foydalanuvchi'),
              element('small', uname ? '@' + uname : '')
            );
            item.append(av, info, element('span', '↗', 'ig-follower-ext'));
            return item;
          }

          rows.forEach(function (row) {
            var details = element('details', '', 'ig-day-acc');
            var summaryRow = element('summary', '', 'ig-activity-day ig-day-bar');
            var day = new Date((row.calendar_date || row.end_time.slice(0, 10)) + 'T12:00:00');
            if (!row.calendar_date) day.setDate(day.getDate() - 1);
            var lost = Number.isFinite(row.unfollowed_count) ? row.unfollowed_count : 0;
            var dateCell = element('span', '', 'ig-day-lbl');
            dateCell.append(element('span', '▸', 'ig-day-chev'), document.createTextNode(shortDate(day)));
            var nums = element('span', '', 'ig-day-nums');
            nums.append(element('b', '+' + displayNumber(row.value), 'is-plus'));
            if (lost > 0) nums.append(element('b', '-' + displayNumber(lost), 'is-minus'));
            summaryRow.append(dateCell, nums);
            details.appendChild(summaryRow);

            var drop = element('div', '', 'ig-day-drop-wrap');
            var gained = Array.isArray(row.followers) ? row.followers : [];
            var left = Array.isArray(row.unfollowed) ? row.unfollowed : [];
            if (gained.length || left.length) {
              if (gained.length) {
                var gHead = element('div', 'Qo‘shilganlar (+' + displayNumber(row.value) + ')', 'ig-drop-title is-plus');
                var gGrid = element('div', '', 'ig-day-drop');
                gained.forEach(function (p) { gGrid.appendChild(renderPersonRow(p, 'is-plus')); });
                drop.append(gHead, gGrid);
              }
              if (left.length) {
                var lHead = element('div', 'Chiqib ketganlar (-' + displayNumber(lost || left.length) + ')', 'ig-drop-title is-minus');
                var lGrid = element('div', '', 'ig-day-drop');
                left.forEach(function (p) { lGrid.appendChild(renderPersonRow(p, 'is-minus')); });
                drop.append(lHead, lGrid);
              }
            } else {
              drop.appendChild(element('p', 'Meta API kunlik sonni beradi; alohida qo‘shilgan va chiqib ketganlar ro‘yxati bu hisobotda taqdim etilmaydi.', 'ig-follower-empty'));
            }
            details.appendChild(drop);
            list.appendChild(details);
          });
        }).catch(showError);
        return;
      }

      if (selected === 'likes') {
        var postList = element('div', '', 'ig-like-list');
        if (posts && posts.length) {
          var sorted = posts.slice().sort(function (a, b) { return (b.like_count || 0) - (a.like_count || 0); });
          var maxLikes = Math.max(1, Number(sorted[0].like_count) || 1);

          sorted.slice(0, 8).forEach(function (item, idx) {
            var eng = (Number(item.like_count) || 0) + (Number(item.comments_count) || 0);
            var row = element('button', '', 'ig-event ig-rich-row');
            row.type = 'button';
            var copy = element('span', '', 'ig-event-copy');
            copy.append(
              element('strong', (idx + 1) + '. ' + (item.caption || mediaKind(item))),
              element('small', mediaKind(item) + ' · ' + shortDate(item.timestamp) + ' · ' + displayNumber(item.comments_count) + ' izoh · Jami faollik: ' + displayNumber(eng))
            );
            var right = element('span', displayNumber(item.like_count) + ' ♥', 'ig-row-metric');
            row.append(cover(item), copy, right);
            row.onclick = function () { openPost(item, 'activity-likes'); };
            postList.appendChild(row);
          });
        } else if (postsError) postList.textContent = postsError;

        list.replaceChildren(postList);
        return;
      }

      if (postsError || !posts) {
        list.textContent = postsError || 'Nashrlar yuklanmoqda…';
        return;
      }
      getData('comments', recentComments).then(function (data) {
        if (!active()) return;
        list.replaceChildren();

        if (!data.rows.length && !data.failures && !data.unavailable) {
          list.appendChild(element('p', 'Izohlar hali yo‘q.', 'ig-activity-note'));
        }
        data.rows.forEach(function (item) {
          var author = item.comment.username ? '@' + item.comment.username : 'Instagram foydalanuvchisi';
          var isQ = /[?？]/u.test(item.comment.text || '');
          var postTitle = (item.post.caption || mediaKind(item.post)).slice(0, 52);
          var row = element('button', '', 'ig-event ig-rich-row');
          row.type = 'button';
          var copy = element('span', '', 'ig-event-copy');
          var top = element('strong', author + ' · ' + (item.comment.text || 'Izoh'));
          copy.append(top, element('small', 'Nashr: ' + postTitle + ' · ' + date(item.comment.timestamp)));
          row.append(thumbnail('', 'message'), copy);
          if (isQ) row.appendChild(element('span', 'Savol', 'ig-q-pill'));
          row.onclick = function () { openPost(item.post, 'activity-comments'); };
          list.appendChild(row);
        });
        if (data.failures) {
          list.append(element('p', 'Ayrim nashrlarning izohlari yuklanmadi.', 'ig-activity-note'),
            button('Qayta urinish', function () { cache.delete('comments'); paint(); }));
        }
        if (data.unavailable) {
          list.appendChild(element('p', 'Ayrim nashrlarning izoh matni uchun shu akkauntning Meta ulanishi kerak.', 'ig-activity-note'));
        }
      }).catch(showError);
    }

    function markSelected() {
      controls.querySelectorAll('button').forEach(function (node) {
        node.setAttribute('aria-pressed', String(node.dataset.igActivity === selected));
      });
    }
    markSelected();
    controls.onclick = function (event) {
      var choice = event.target.closest('[data-ig-activity]');
      if (!choice || choice.dataset.igActivity === selected) return;
      selected = choice.dataset.igActivity;
      markSelected();
      paint();
    };

    return {
      period: function (value) {
        days = value;
        cache.delete('followers:' + days);
        cache.delete('likes:' + days);
        if (selected !== 'comments') paint();
      },
      media: function (items, error) {
        posts = items.slice().sort(function (a, b) { return (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0); });
        postsError = error || '';
        cache.delete('comments');
        if (selected !== 'followers') paint();
      }
    };
  }

  function mediaSummary(root, items, moreAvailable) {
    var mix = root.querySelector('[data-ig-mix]');
    var plot = root.querySelector('[data-ig-frequency]');
    if (!mix || !plot) return;
    mix.replaceChildren();
    plot.replaceChildren();
    root.querySelector('[data-ig-mix-count]').textContent = 'Yuklangan ' + items.length + ' ta nashr';
    if (!items.length) {
      [mix, plot].forEach(function (node) { node.textContent = 'Postlar hali yo‘q.'; });
      return;
    }
    var kinds = new Map();
    var dated = items.filter(function (item) { return Number.isFinite(Date.parse(item.timestamp)); })
      .sort(function (a, b) { return Date.parse(b.timestamp) - Date.parse(a.timestamp); });
    items.forEach(function (item) {
      var kind = mediaKind(item);
      kinds.set(kind, (kinds.get(kind) || 0) + 1);
    });
    kinds.forEach(function (count, kind) {
      var row = element('div', '', 'ig-format');
      var track = element('span');
      var fill = element('i');
      fill.style.width = (100 * count / items.length) + '%';
      track.appendChild(fill);
      row.append(element('strong', kind), track, element('b', displayNumber(count)));
      mix.appendChild(row);
    });
    if (!dated.length) {
      plot.textContent = 'Nashr sanalari mavjud emas.';
      return;
    }
    var earliest = new Date(dated[dated.length - 1].timestamp);
    var points = [];
    for (var offset = 6; offset >= 0; offset--) {
      var day = new Date();
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - offset);
      if (moreAvailable && day < earliest) continue;
      var count = dated.filter(function (item) { return new Date(item.timestamp).toDateString() === day.toDateString(); }).length;
      points.push({ label: shortDate(day), count: count });
    }
    if (!points.length) {
      plot.textContent = 'Bu davr uchun nashr sanalari mavjud emas.';
      return;
    }
    var peak = Math.max(1, ...points.map(function (p) { return p.count; }));
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 280 110');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', points.map(function (p) { return p.label + ' — ' + p.count; }).join(', '));
    var coords = points.map(function (p, index) {
      return [points.length === 1 ? 140 : 6 + index * 268 / (points.length - 1), 104 - p.count * 96 / peak];
    });
    var line = document.createElementNS(svg.namespaceURI, 'polyline');
    line.setAttribute('points', coords.map(function (xy) { return xy.join(','); }).join(' '));
    svg.appendChild(line);
    coords.forEach(function (xy, i) {
      var dot = document.createElementNS(svg.namespaceURI, 'circle');
      dot.setAttribute('cx', xy[0]); dot.setAttribute('cy', xy[1]); dot.setAttribute('r', '3');
      var title = document.createElementNS(svg.namespaceURI, 'title');
      title.textContent = points[i].label + ' · ' + points[i].count;
      dot.appendChild(title);
      svg.appendChild(dot);
    });
    var axis = element('div', '', 'ig-plot-axis');
    points.forEach(function (point) { axis.appendChild(element('span', point.label)); });
    plot.append(element('strong', points.reduce(function (sum, p) { return sum + p.count; }, 0) + ' ta nashr' + (points.length < 7 ? ' · ' + points.length + ' to‘liq kun' : '')), svg, axis);
  }

  function browse(root, workspace, activity) {
    var list = root.querySelector('[data-ig-meta-media]');
    var controls = root.querySelector('[data-ig-meta-filters]');
    var status = root.querySelector('[data-ig-meta-list-status]');
    var more = root.querySelector('[data-ig-meta-more]');
    var collection = 'media';
    var loadedPosts = [];
    var items = [];
    var mediaRevision = 0;
    var after = '';
    var listVersion = 0;

    function focus(item, section) {
      openPost(item, section);
    }

    function card(item) {
      var tile = element('button', '', 'ig-media-tile');
      tile.type = 'button';
      tile.appendChild(cover(item));
      var kind = collection === 'stories' ? (item.media_type === 'VIDEO' ? 'Video story' : 'Rasm story') : mediaKind(item);
      var labels = element('span');
      var tags = String(item.caption || '').match(/#[A-Za-z0-9_]+/g) || [];
      var subText = kind + ' · ' + shortDate(item.timestamp);
      if (collection === 'stories') {
        var ageMs = Date.now() - Date.parse(item.timestamp);
        var leftH = Math.max(0, Math.round((86400000 - ageMs) / 3600000));
        if (Number.isFinite(leftH)) subText += ' · ' + leftH + ' soat qoldi';
      } else if (tags.length) {
        subText += ' · ' + tags.slice(0, 3).join(' ');
      }
      labels.append(element('strong', item.caption || kind), element('small', subText));
      labels.className = 'ig-result-title';
      tile.appendChild(labels);
      if (collection === 'media') {
        var eng = (Number(item.like_count) || 0) + (Number(item.comments_count) || 0);
        [['Layk', item.like_count], ['Izoh', item.comments_count], ['Faollik', eng]].forEach(function (pair) {
          var stat = element('span', '', 'ig-result-stat');
          stat.append(element('small', pair[0]), element('b', displayNumber(pair[1])));
          tile.appendChild(stat);
        });
      }
      tile.onclick = function () {
        focus(item, collection === 'stories' ? 'stories' : 'library');
      };
      return tile;
    }

    function renderItems() {
      var rows = collection === 'media' ? workspace.visible(items) : items;
      list.replaceChildren();
      rows.forEach(function (item) { list.appendChild(card(item)); });
      if (rows.length) {
        status.textContent = collection === 'media' ? rows.length + ' / ' + items.length + ' ta nashr' : rows.length + ' ta faol story';
      } else {
        status.textContent = collection === 'stories' ? 'Faol storylar yo‘q.' : 'Filtrga mos nashr topilmadi.';
      }
    }

    workspace.bind({ open: focus, update: renderItems });

    function load(append) {
      var version = ++listVersion;
      var mediaRequest = collection === 'media' ? ++mediaRevision : 0;
      more.hidden = true;
      status.textContent = 'Kontent yuklanmoqda…';
      igCall('instagram_meta_library', null, query({ collection: collection, after: append ? after : '' }))
        .then(function (data) {
          if (!list.isConnected) return;
          if (!Array.isArray(data.items)) throw new Error('Instagram kontentni qaytarmadi.');
          if (mediaRequest && mediaRequest === mediaRevision) {
            loadedPosts = append ? loadedPosts.concat(data.items) : data.items;
            mediaSummary(root, loadedPosts, !!data.after);
            activity.media(loadedPosts);
            workspace.setMedia(loadedPosts, !!data.after);
          }
          if (version !== listVersion) return;
          items = append ? items.concat(data.items) : data.items;
          renderItems();
          after = data.after || '';
          more.hidden = !after;
        }).catch(function (error) {
          if (!list.isConnected) return;
          if (version === listVersion) {
            status.textContent = error.message;
            more.hidden = !(append && after);
          }
          if (mediaRequest && mediaRequest === mediaRevision && !loadedPosts.length) {
            activity.media([], error.message);
            root.querySelectorAll('[data-ig-mix], [data-ig-frequency]').forEach(function (node) {
              node.textContent = 'Kontent yuklanmadi.';
            });
          }
        });
    }

    controls.addEventListener('click', function (event) {
      var filter = event.target.closest('[data-ig-meta-collection]');
      if (!filter) return;
      if (collection === filter.dataset.igMetaCollection) return;
      collection = filter.dataset.igMetaCollection;
      items = [];
      workspace.mode(collection);
      controls.querySelectorAll('button').forEach(function (item) {
        item.setAttribute('aria-pressed', String(item === filter));
      });
      list.replaceChildren();
      load(false);
    });
    root.querySelector('[data-ig-meta-refresh]').onclick = function () { load(false); };
    more.onclick = function () { load(true); };
    load(false);
  }

  function showComments(media, container, active, aiAvailable) {
    var header = element('div', '', 'ig-heading');
    header.appendChild(element('h3', 'Izohlar'));
    var status = element('p');
    status.setAttribute('role', 'status');
    var list = element('div', '', 'ig-comments');
    var more = button('Yana izohlar', function () { load(true); });
    var cursor = '';
    var rows = [];
    var replyRows = new Map();
    var tools = element('div', '', 'ig-comment-tools');
    var search = element('input');
    search.type = 'search';
    search.placeholder = 'Muallif yoki matn bo‘yicha qidirish';
    search.setAttribute('aria-label', search.placeholder);
    var filter = element('select');
    filter.setAttribute('aria-label', 'Izohlarni filtrlash');
    filter.innerHTML = '<option value="latest">Yangilari</option><option value="likes">Ko‘p layk olganlar</option>' +
      '<option value="questions">Savollar</option><option value="duplicates">Takroriy izohlar</option>' +
      '<option value="hidden">Yashirilgan izohlar</option>';
    var report = element('p', '', 'ig-activity-note');
    var breakdown = element('details', '', 'ig-comment-breakdown');
    var findings = element('dl', '', 'ig-analytics-data');
    breakdown.append(element('summary', 'Yuklangan izohlar tahlili'), findings);
    breakdown.hidden = true;
    var refresh = button('Yangilash', function () { load(false); });
    tools.append(search, filter, refresh, button('CSV', exportComments));
    search.oninput = filter.onchange = repaint;
    var revision = 0;
    var enabled = media.is_comment_enabled !== false;
    var busy = false;

    function mutate(operation, ticket, message, label, confirmation, done) {
      if (busy) return;
      App.confirm(confirmation, function () {
        if (busy || !active()) return;
        busy = true;
        status.textContent = 'Meta javobi kutilmoqda…';
        send('instagram_meta_comment_action', { operation: operation, ticket: ticket, message: message }, label)
          .then(function (data) {
            if (!active()) return;
            if (!data.done) throw new Error('Instagram amalni tasdiqlamadi.');
            if (done) done();
            status.textContent = 'Amal bajarildi.';
            load(false);
          }).catch(function (error) {
            if (active()) status.textContent = error.message;
          }).finally(function () { busy = false; });
      }, { title: label, yes: 'Tasdiqlash', danger: operation === 'delete' });
    }

    var toggle = button(enabled ? 'Izohlarni o‘chirish' : 'Izohlarni yoqish', function () {
      mutate(enabled ? 'disable_comments' : 'enable_comments', media.ticket, '', toggle.textContent,
        'Ushbu post uchun izohlar sozlamasi o‘zgaradi.', function () {
          enabled = !enabled;
          toggle.textContent = enabled ? 'Izohlarni o‘chirish' : 'Izohlarni yoqish';
        });
    });
    header.appendChild(toggle);
    container.append(header, tools, status, report, breakdown, list, more);

    function reply(comment, privateReply, draftText) {
      var label = privateReply ? 'Izoh egasiga DM' : 'Izohga javob';
      App.prompt({ title: label, label: 'Xabar', value: draftText, multiline: true, ok: 'Ko‘rib chiqish' }, function (draft) {
        mutate(privateReply ? 'private_reply' : 'reply', comment.ticket, draft, label, draft);
      });
    }

    function profileLink(username) {
      return /^[a-zA-Z0-9_.]{1,30}$/.test(username || '') ?
        link('https://www.instagram.com/' + username + '/', '@' + username) : null;
    }

    function render(comment, canReadReplies) {
      var row = element('article', '', 'ig-comment');
      row.append(profileLink(comment.username) || element('strong', comment.username || 'Instagram'),
                 element('small', ' · ' + date(comment.timestamp) + (comment.hidden ? ' · Yashirilgan' : '') +
                   (Number.isFinite(comment.likes) ? ' · ' + displayNumber(comment.likes) + ' layk' : ''), 'muted'),
                 element('p', comment.text));
      var actions = element('div', '', 'ig-actions');
      actions.append(
        button('Javob', function () { reply(comment, false); }),
        button('Nusxalash', function () {
          if (navigator.clipboard) navigator.clipboard.writeText(comment.text || '').then(function () {
            status.textContent = 'Izoh nusxalandi.';
          }).catch(function () { status.textContent = 'Izohni nusxalab bo‘lmadi.'; });
        }),
        button(comment.hidden ? 'Ko‘rsatish' : 'Yashirish', function () {
          mutate(comment.hidden ? 'show' : 'hide', comment.ticket, '', 'Izoh ko‘rinishini o‘zgartirish', comment.text);
        }),
        button('O‘chirish', function () { mutate('delete', comment.ticket, '', 'Izohni o‘chirish', comment.text); })
      );
      if (aiAvailable) {
        function assist(mode) {
          var title = mode === 'translate' ? 'Tarjima' : 'AI javob qoralamasi';
          App.confirm('Tanlangan izoh matni Gemini xizmatiga yuboriladi.', function () {
            App.call('instagram_meta_comment_ai', { mode: mode, ticket: comment.ticket }, {timeout:35000})
              .then(function (data) {
                if (!active()) return;
                if (mode === 'draft') reply(comment, false, data.text);
                else row.appendChild(element('p', 'Tarjima · ' + data.text, 'ig-analytics-note'));
              }).catch(function (error) { if (active()) status.textContent = error.message; });
          }, {title:title, yes:'Davom etish'});
        }
        actions.append(button('Tarjima', function () { assist('translate'); }),
          button('AI qoralama', function () { assist('draft'); }));
      }
      if (comment.private_reply_available) {
        actions.appendChild(button('DM', function () { reply(comment, true); }));
      }
      row.appendChild(actions);
      if (canReadReplies && comment.has_replies !== false) {
        var replies = element('div', '', 'ig-comment-replies');
        var next = '';
        var loadingReplies = false;
        var replyButton = button('Javoblarni ko‘rish', loadReplies);
        function loadReplies() {
          if (loadingReplies) return;
          loadingReplies = true;
          replyButton.disabled = true;
          var first = !next;
          App.call('instagram_meta_replies', null, query({ ticket: comment.ticket, after: next })).then(function (data) {
            if (!replies.isConnected) return;
            var items = data.items || [];
            if (first) replies.replaceChildren();
            items.forEach(function (item) { replies.appendChild(render(item, false)); });
            replyRows.set(comment.id, (first ? [] : (replyRows.get(comment.id) || [])).concat(items));
            next = data.after || '';
            replyButton.hidden = !next;
            replyButton.textContent = 'Yana javoblar';
            if (!replies.childElementCount) replies.textContent = 'Javoblar yo‘q.';
          }).catch(function (error) {
            status.textContent = error.message;
          }).finally(function () { replyButton.disabled = loadingReplies = false; });
        }
        actions.appendChild(replyButton);
        row.appendChild(replies);
      }
      return row;
    }

    function exportComments() {
      if (!rows.length) { status.textContent = 'Eksport uchun yuklangan izoh yo‘q.'; return; }
      var values = [['ID', 'Asosiy izoh ID', 'Muallif', 'Matn', 'Vaqt', 'Layklar']];
      rows.forEach(function (row) {
        values.push([row.id, '', row.username, row.text, row.timestamp, row.likes]);
        (replyRows.get(row.id) || []).forEach(function (reply) {
          values.push([reply.id, row.id, reply.username, reply.text, reply.timestamp, reply.likes]);
        });
      });
      App.instagramDownload('instagram-izohlar.csv', values, 'csv');
    }

    function showFindings() {
      breakdown.hidden = !rows.length;
      if (!rows.length) return;
      var authors = new Map(), words = new Map(), emoji = new Map();
      var byLength = [];
      function increment(counter, key) {
        counter.set(key, (counter.get(key) || 0) + 1);
      }
      function first(counter, limit) {
        return Array.from(counter).sort(function (a,b) { return b[1] - a[1]; }).slice(0, limit)
          .map(function (pair) { return pair[0] + ' (' + pair[1] + ')'; }).join(', ') || '—';
      }
      rows.forEach(function (row) {
        var value = (row.text || '').trim();
        if (row.username) increment(authors, '@' + row.username);
        if (value) byLength.push(Array.from(value).length);
        (value.toLocaleLowerCase().match(/[\p{L}\p{M}’‘']{3,}/gu) || []).forEach(function (word) { increment(words, word); });
        (value.match(/\p{Extended_Pictographic}/gu) || []).forEach(function (mark) { increment(emoji, mark); });
      });
      findings.replaceChildren();
      [['Eng faol mualliflar', first(authors, 3)], ['Takrorlangan so‘zlar', first(new Map(Array.from(words).filter(function (pair) {return pair[1] > 1;})), 5)],
        ['Emojilar', first(emoji, 5)], ['Eng qisqa izoh', byLength.length ? Math.min(...byLength) + ' belgi' : '—'],
        ['Eng uzun izoh', byLength.length ? Math.max(...byLength) + ' belgi' : '—']].forEach(function (pair) {
        var row = element('div');
        row.append(element('dt', pair[0]), element('dd', pair[1]));
        findings.appendChild(row);
      });
    }

    function repaint() {
      var term = search.value.trim().toLocaleLowerCase();
      var counts = new Map();
      rows.forEach(function (row) {
        var key = (row.text || '').trim().toLocaleLowerCase();
        counts.set(key, (counts.get(key) || 0) + 1);
      });
      var shown = rows.filter(function (row) {
        var value = (row.text || '').trim().toLocaleLowerCase();
        return (!term || ((row.username || '') + ' ' + value).toLocaleLowerCase().includes(term)) &&
          (filter.value !== 'questions' || /[?？]/u.test(value)) &&
          (filter.value !== 'duplicates' || Boolean(value && counts.get(value) > 1)) &&
          (filter.value !== 'hidden' || row.hidden);
      }).sort(function (a, b) {
        return (filter.value === 'likes' ? ((b.likes ?? -1) - (a.likes ?? -1)) : 0) ||
          (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0);
      });
      list.replaceChildren();
      shown.forEach(function (item) { list.appendChild(render(item, true)); });
      if (rows.length && !shown.length) list.textContent = 'Filtrga mos izoh yo‘q.';
      var authors = new Set(rows.map(function (row) { return row.username; }).filter(Boolean));
      var questions = rows.filter(function (row) { return /[?？]/u.test(row.text || ''); }).length;
      report.textContent = rows.length ? rows.length + ' ta yuklangan · ' + authors.size +
        ' ta nomi ko‘rinadigan muallif · ' + questions + ' ta savol' : '';
      showFindings();
    }

    function load(append) {
      var current = ++revision;
      more.hidden = true;
      status.textContent = 'Izohlar yuklanmoqda…';
      igCall('instagram_meta_comments', null, query({ ticket: media.ticket, after: append ? cursor : '' }))
        .then(function (data) {
          if (!active() || current !== revision) return;
          if (!append) { rows = []; replyRows.clear(); }
          var received = data.items || [];
          var known = new Set(rows.map(function (item) { return item.id || item.ticket; }));
          rows = rows.concat(received.filter(function (item) { return !known.has(item.id || item.ticket); }));
          repaint();
          cursor = data.after || '';
          more.hidden = !cursor;
          var count = media.comments_count;
          status.textContent = rows.length ? '' : count > 0 ?
            'Instagram ' + displayNumber(count) + ' ta izoh hisoblagan. Meta API izohlar ro‘yxatini qaytarmadi.' :
            Number.isFinite(count) && count === 0 && !cursor ? 'Izohlar yo‘q.' : 'Meta izohlar ro‘yxatini qaytarmadi.';
          if (!rows.length && count > 0) {
            var original = link(media.permalink, 'Instagramda tekshirish');
            if (original) list.appendChild(original);
          }
        }).catch(function (error) {
          if (active() && current === revision) {
            more.hidden = !cursor;
            status.textContent = error.message === 'OFFLINE_503' ? 'Meta izohlari yuklanmadi. Ulanishni tekshiring.' : error.message;
          }
        });
    }
    load(false);
  }

  function renderPreview(item, gallery) {
    var url = imageUrl(item.media_url);
    if (!url) return;
    var video = item.media_type === 'VIDEO';
    var media = element(video ? 'video' : 'img');
    if (video) {
      media.controls = true;
      media.playsInline = true;
      media.preload = 'metadata';
      var poster = imageUrl(item.thumbnail_url);
      if (poster) media.poster = poster;
    } else {
      media.alt = 'Instagram nashridagi rasm';
      media.loading = 'lazy';
      media.referrerPolicy = 'no-referrer';
    }
    media.onerror = function () {
      media.replaceWith(element('p', 'Mediani yuklab bo‘lmadi.', 'muted'));
    };
    media.src = url;
    gallery.appendChild(media);
  }

  App.instagramDetailTools = {
    element: element, icon: icon, imageUrl: imageUrl, thumbnail: thumbnail, link: link, date: date,
    button: button, displayNumber: displayNumber, showComments: showComments, renderPreview: renderPreview,
    mediaKind: mediaKind, query: query
  };

  App.instagramPostLink = link;

  function renderTopbarAccounts(container, onSelect) {
    if (!container) return;
    container.replaceChildren();
    var active = activeLocalAccount();
    var activeHandle = active ? (active.handle || active.username) : '';
    LOCAL_STATE.accounts.forEach(function (acc) {
      var handle = String(acc.handle || acc.username || '').replace(/^@/, '');
      if (!handle) return;
      var btn = element('button', '@' + handle, 'ig-local-tab' + (handle === activeHandle ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(handle === activeHandle));
      btn.onclick = function () {
        if (handle === LOCAL_STATE.activeHandle) return;
        LOCAL_STATE.activeHandle = handle;
        saveActiveHandle(handle);
        onSelect(handle);
      };
      container.appendChild(btn);
    });
  }

  App.instagramContent = function (root, section) {
    var topbarSlot = root.parentElement && root.parentElement.querySelector('[data-ig-topbar-slot]');
    var accountControlsHtml = '<div class="ig-local-tabs" data-ig-local-accounts role="group" aria-label="Instagram akkauntlari"></div>' +
      '<span class="ig-account-pill" data-ig-meta-account role="status">Yuklanmoqda…</span>';
    if (topbarSlot) topbarSlot.innerHTML = accountControlsHtml;
    root.innerHTML = (topbarSlot ? '' : '<div class="ig-head-right">' + accountControlsHtml + '</div>') + `
      <nav class="ig-work-nav" aria-label="Instagram bo‘limlari">
        <button type="button" data-ig-tab="recent" aria-pressed="true">Faollik</button>
        <button type="button" data-ig-tab="library" aria-pressed="false">Kutubxona</button>
        <button type="button" class="ig-text-button" data-ig-profile-refresh aria-label="Profil statistikasini yangilash" title="Profil statistikasini yangilash"><span data-icon="refresh" data-icon-size="16"></span></button>
      </nav>
      <div class="ig-dash-grid">
        <section class="ig-box ig-recent" data-ig-pane="recent"><h3>So‘nggi faollik</h3>
          <div class="ig-filters ig-ranking" data-ig-activity-tabs aria-label="Instagram faolligi">
            <button type="button" data-ig-activity="followers" aria-pressed="true">Obunachilar</button>
            <button type="button" data-ig-activity="likes" aria-pressed="false">Layklar</button>
            <button type="button" data-ig-activity="comments" aria-pressed="false">Izohlar</button>
          </div><div data-ig-recent aria-live="polite">Yuklanmoqda…</div></section>
        <section class="ig-box ig-library" data-ig-pane="library" hidden><div class="ig-heading"><h3>Kontent natijalari</h3>
          <button type="button" class="ig-text-button" data-ig-meta-refresh>Yangilash</button></div>
          <div class="ig-filters" data-ig-meta-filters>
            <button type="button" data-ig-meta-collection="media" aria-pressed="true">Postlar va Reels</button>
            <button type="button" data-ig-meta-collection="stories" aria-pressed="false">Faol storylar</button></div>
          <p data-ig-meta-list-status role="status"></p><div class="ig-result-list" data-ig-meta-media></div>
          <button type="button" class="btn sec" data-ig-meta-more hidden>Yana yuklash</button>
        </section>
      </div>
      <p class="ig-message" data-ig-workspace-status role="status"></p>`;
    var revision = 0;
    var activity = activityPanel(root, section);
    var workspace = App.instagramWorkspace(root, { kind: mediaKind, refreshProfile: refreshProfile });
    function refreshProfile(days) {
      var current = ++revision;
      activity.period(days);
      profile(root, days, workspace, function () { return revision === current; });
    }
    function setTab(tabName) {
      var active = tabName === 'library' ? 'library' : 'recent';
      root.querySelectorAll('[data-ig-tab]').forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.igTab === active));
      });
      root.querySelectorAll('[data-ig-pane]').forEach(function (pane) {
        pane.hidden = pane.dataset.igPane !== active;
      });
    }
    root.querySelector('.ig-work-nav').addEventListener('click', function (event) {
      var btn = event.target.closest('[data-ig-tab]');
      if (!btn) return;
      setTab(btn.dataset.igTab);
    });
    AppIcons.render(root);
    var accBox = (topbarSlot || root).querySelector('[data-ig-local-accounts]');
    function startContent() {
      if (!root.isConnected) return;
      renderTopbarAccounts(accBox, function () {
        App.instagramContent(root, section);
      });
      refreshProfile('7');
      browse(root, workspace, activity);
    }
    root.querySelector('[data-ig-profile-refresh]').onclick = async function (event) {
      event.currentTarget.disabled = true;
      await fetchLocalSnapshot();
      if (root.isConnected) App.instagramContent(root, root.querySelector('[data-ig-tab="library"]').getAttribute('aria-pressed') === 'true' ? 'library' : section);
    };
    if (LOCAL_STATE.loaded) {
      startContent();
    } else {
      fetchLocalSnapshot().then(startContent);
    }
    if (section === 'library' || section === 'stories') {
      setTab('library');
      if (section === 'stories') {
        requestAnimationFrame(function () {
          if (root.isConnected) root.querySelector('[data-ig-meta-collection="stories"]').click();
        });
      }
    } else {
      setTab('recent');
    }
  };
})();
