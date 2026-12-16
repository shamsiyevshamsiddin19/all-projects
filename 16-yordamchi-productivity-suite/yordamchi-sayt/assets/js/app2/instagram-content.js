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

  function profile(root, days, workspace, latest) {
    var status = root.querySelector('[data-ig-meta-account]');
    var reach = root.querySelector('[data-ig-reach]');
    var numbers = root.querySelector('[data-ig-meta-numbers]');
    var selector = root.querySelector('[data-ig-period]');
    var accountMetrics = root.querySelector('[data-ig-meta-insights]');
    function active() { return root.isConnected && latest() && selector.value === days; }
    reach.textContent = 'Qamrov yuklanmoqda…';
    accountMetrics.textContent = 'Statistika yuklanmoqda…';
    numbers.setAttribute('aria-busy', 'true');
    App.call('instagram_meta_profile', null, query({ days: days })).then(function (data) {
      if (!active()) return;
      var account = data.account;
      if (!account) throw new Error('Meta profilini yuklab bo‘lmadi.');
      var handle = '@' + account.username;
      var accountLink = link('https://www.instagram.com/' + encodeURIComponent(account.username) + '/', handle);
      accountLink.prepend(thumbnail(imageUrl(account.profile_picture_url), 'user'));
      status.replaceChildren(accountLink);
      workspace.connect(account);
      numbers.replaceChildren();
      root.querySelectorAll('[data-ig-days]').forEach(function (node) { node.textContent = 'So‘nggi ' + days + ' kun'; });
      var insights = data.insights || [];
      function metric(name) { return insights.find(function (row) { return row.name === name; }) || {}; }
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
      var audience = root.querySelector('[data-ig-audience]');
      audience.replaceChildren();
      [['Faol akkauntlar', metric('accounts_engaged').value], ['Profil havolasiga bosishlar', metric('profile_links_taps').value]].forEach(function (pair) {
        var row = element('div', '', 'ig-audience-row');
        row.append(element('span', pair[0]), element('b', displayNumber(pair[1])));
        audience.appendChild(row);
      });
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
      metrics(data, accountMetrics);
    }).catch(function (error) {
      if (!active()) return;
      if (!status.querySelector('a')) status.textContent = 'Profil yuklanmadi.';
      numbers.replaceChildren();
      root.querySelector('[data-ig-audience]').textContent = '—';
      reach.textContent = error.message;
      accountMetrics.textContent = error.message;
    }).finally(function () {
      if (active()) numbers.removeAttribute('aria-busy');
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
      row.onclick = function () {
        App.go('manage/instagram-userbot', { post: item.detail_ref, section: 'activity-' + selected });
      };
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
      return App.call('instagram_meta_activity', null, query({ kind: selected, days: days }));
    }

    function recentComments() {
      var latest = posts.slice(0, 5);
      var targets = latest.filter(function (item) { return item.comments_count !== 0 && item.ticket; });
      return Promise.allSettled(targets.map(function (item) {
        return App.call('instagram_meta_comments', null, query({ ticket: item.ticket })).then(function (data) {
          return (data.items || []).filter(function (comment) {
            return !comment.hidden && Number.isFinite(Date.parse(comment.timestamp));
          }).map(function (comment) { return { post: item, comment: comment }; });
        });
      })).then(function (results) {
        var rows = results.flatMap(function (result) { return result.status === 'fulfilled' ? result.value : []; });
        rows.sort(function (a, b) { return Date.parse(b.comment.timestamp) - Date.parse(a.comment.timestamp); });
        return { rows: rows.slice(0, 5), failures: results.filter(function (result) { return result.status === 'rejected'; }).length,
          checked: latest.length };
      });
    }

    function paint() {
      var version = ++revision;
      function active() { return root.isConnected && version === revision; }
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
          list.replaceChildren(element('p', 'Kunlik yangi obunalar · so‘nggi ' + days + ' kun', 'ig-activity-note'));
          if (!rows.length) list.appendChild(element('p', 'Bu davr uchun obuna statistikasi hali mavjud emas.'));
          rows.forEach(function (row) {
            var entry = element('div', '', 'ig-activity-day');
            // Meta end_time marks the end of the reported day.
            var day = new Date(row.end_time.slice(0, 10) + 'T12:00:00');
            day.setDate(day.getDate() - 1);
            entry.append(element('span', shortDate(day)), element('b', '+' + displayNumber(row.value)));
            list.appendChild(entry);
          });
        }).catch(showError);
        return;
      }

      if (selected === 'likes') {
        var postList = element('div');
        var total = element('p', 'Layklar soni yuklanmoqda…', 'ig-activity-note');
        list.replaceChildren(total, postList);
        if (posts && posts.length) {
          total.after(element('p', 'So‘nggi nashrlardagi jami layklar', 'ig-activity-note'));
          posts.slice(0, 5).forEach(function (item) {
            openRow(item, item.caption || mediaKind(item), displayNumber(item.like_count) + ' layk · ' + shortDate(item.timestamp), cover(item), postList);
          });
        } else if (postsError) postList.textContent = postsError;
        getData('likes:' + days, accountActivity).then(function (data) {
          if (!active()) return;
          var metric = (data.insights || []).find(function (item) { return item.name === 'likes'; });
          if (metric && Number.isFinite(metric.value) && metric.value >= 0) {
            total.replaceChildren(element('strong', displayNumber(metric.value) + ' layk'),
              document.createTextNode(' · so‘nggi ' + days + ' kun'));
          } else {
            total.textContent = 'Davr bo‘yicha layklar soni mavjud emas.';
          }
        }).catch(function (error) {
          if (!active()) return;
          total.textContent = error.message;
          total.after(button('Qayta urinish', paint));
        });
        return;
      }

      if (postsError || !posts) {
        list.textContent = postsError || 'Nashrlar yuklanmoqda…';
        return;
      }
      getData('comments', recentComments).then(function (data) {
        if (!active()) return;
        list.replaceChildren(element('p', data.checked ? 'Oxirgi ' + data.checked + ' ta nashrdagi izohlar' : 'Nashrlar yo‘q.', 'ig-activity-note'));
        if (!data.rows.length && !data.failures && data.checked) list.appendChild(element('p', 'Izohlar hali yo‘q.'));
        data.rows.forEach(function (item) {
          var author = item.comment.username ? '@' + item.comment.username : 'Instagram foydalanuvchisi';
          openRow(item.post, author + ' · ' + (item.comment.text || 'Izoh'), date(item.comment.timestamp), thumbnail('', 'message'), list);
        });
        if (data.failures) {
          list.append(element('p', 'Ayrim nashrlarning izohlari yuklanmadi.', 'ig-activity-note'),
            button('Qayta urinish', function () { cache.delete('comments'); paint(); }));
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
      if (item.detail_ref) {
        App.go('manage/instagram-userbot', { post: item.detail_ref, section: section });
      }
    }

    function card(item) {
      var tile = element('button', '', 'ig-media-tile');
      tile.type = 'button';
      tile.appendChild(cover(item));
      var kind = collection === 'stories' ? 'Story' : mediaKind(item);
      var labels = element('span');
      labels.append(element('strong', item.caption || kind), element('small', kind + ' · ' + shortDate(item.timestamp)));
      labels.className = 'ig-result-title';
      tile.appendChild(labels);
      if (collection === 'media') {
        [['Layk', item.like_count], ['Izoh', item.comments_count]].forEach(function (pair) {
          var stat = element('span', '', 'ig-result-stat');
          stat.append(element('small', pair[0]), element('b', displayNumber(pair[1])));
          tile.appendChild(stat);
        });
      }
      tile.onclick = function () { focus(item, collection === 'stories' ? 'stories' : 'library'); };
      return tile;
    }

    function renderItems() {
      var rows = collection === 'media' ? workspace.visible(items) : items;
      list.replaceChildren();
      rows.forEach(function (item) { list.appendChild(card(item)); });
      if (rows.length) {
        status.textContent = collection === 'media' ? rows.length + ' / ' + items.length + ' ta nashr' : '';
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
      App.call('instagram_meta_library', null, query({ collection: collection, after: append ? after : '' }))
        .then(function (data) {
          if (!root.isConnected) return;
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
          if (!root.isConnected) return;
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
      App.call('instagram_meta_comments', null, query({ ticket: media.ticket, after: append ? cursor : '' }))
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

  function renderLocalStories(tray, countEl, stories) {
    if (countEl) countEl.textContent = stories.length ? stories.length + ' ta faol' : 'Faol story yo‘q';
    tray.replaceChildren();
    if (!stories.length) {
      tray.appendChild(element('p', 'Hozircha obuna bo‘lganlarda yangi story yo‘q.', 'muted'));
      return;
    }
    stories.forEach(function (st) {
      var url = safeUrl(st.url, function (host) { return host === 'instagram.com' || host === 'www.instagram.com'; });
      var item = element(url ? 'a' : 'div', '', 'ig-story-chip' + (st.seen ? ' is-seen' : ''));
      if (url) {
        item.href = url;
        item.target = '_blank';
        item.rel = 'noopener noreferrer';
      }
      var ring = element('span', '', 'ig-story-ring');
      var av = imageUrl(st.avatar);
      if (av) {
        var img = element('img');
        img.src = av;
        img.alt = '@' + st.username;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = function () { img.replaceWith(element('span', (st.username || '?').slice(0, 1).toUpperCase(), 'ig-story-fallback')); };
        ring.appendChild(img);
      } else {
        ring.appendChild(element('span', (st.username || '?').slice(0, 1).toUpperCase(), 'ig-story-fallback'));
      }
      if (st.count > 0) ring.appendChild(element('em', String(st.count), 'ig-story-cnt'));
      item.append(ring, element('span', '@' + st.username, 'ig-story-name'));
      tray.appendChild(item);
    });
  }

  function loadLocalSession(root) {
    var badge = root.querySelector('[data-ig-local-badge]');
    var tabs = root.querySelector('[data-ig-local-tabs]');
    var tray = root.querySelector('[data-ig-local-tray]');
    var countEl = root.querySelector('[data-ig-local-count]');
    if (!badge || !tray) return;
    badge.textContent = 'Tekshirilmoqda…';
    fetch(App.api + '?action=instagram_local_snapshot', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (res) {
        if (!root.isConnected) return;
        var snap = res && res.snapshot;
        if (!snap) {
          badge.className = 'ig-local-badge';
          badge.textContent = 'Lokal sessiya kutilmoqda';
          if (tabs) tabs.replaceChildren();
          tray.replaceChildren(element('p', 'Kompyuterda `instagram-sync` ishga tushgach obuna bo‘lganlar story’lari shu yerda chiqadi.', 'muted'));
          if (countEl) countEl.textContent = '';
          return;
        }
        var accounts = Array.isArray(snap.accounts) && snap.accounts.length
          ? snap.accounts
          : [{ handle: snap.username || 'account', name: snap.name || snap.username || 'Shaxsiy akkaunt', stories: snap.stories || [] }];
        var t = snap.at ? new Date(snap.at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
        badge.className = 'ig-local-badge ok';
        badge.textContent = '● ' + accounts.length + ' akkaunt ulangan' + (t ? ' · ' + t : '');

        var activeIdx = 0;
        function selectAccount(idx) {
          activeIdx = idx;
          if (tabs) {
            Array.from(tabs.children).forEach(function (btn, i) {
              btn.classList.toggle('active', i === activeIdx);
              btn.setAttribute('aria-pressed', String(i === activeIdx));
            });
          }
          renderLocalStories(tray, countEl, accounts[activeIdx].stories || []);
        }

        if (tabs) {
          tabs.replaceChildren();
          accounts.forEach(function (acc, idx) {
            var label = '@' + (acc.handle || acc.username || 'akkaunt');
            var cnt = Array.isArray(acc.stories) ? acc.stories.length : 0;
            var btn = element('button', label + ' (' + cnt + ')', 'ig-local-tab' + (idx === 0 ? ' active' : ''));
            btn.type = 'button';
            btn.setAttribute('aria-pressed', String(idx === 0));
            btn.onclick = function () { selectAccount(idx); };
            tabs.appendChild(btn);
          });
        }
        selectAccount(0);
      })
      .catch(function () {
        if (!root.isConnected) return;
        badge.className = 'ig-local-badge';
        badge.textContent = 'Ulanish xatosi';
      });
  }

  App.instagramContent = function (root, section) {
    root.innerHTML = `
      <header class="ig-dashboard-head"><h2>Profil statistikasi</h2><span data-ig-meta-account role="status">Ulanish tekshirilmoqda…</span></header>
      <section class="ig-box ig-local-box">
        <div class="ig-local-head">
          <div class="ig-local-title">
            <h3>Obuna bo‘lganlar story’lari</h3>
            <span class="ig-local-badge" data-ig-local-badge>Tekshirilmoqda…</span>
            <small class="ig-local-count" data-ig-local-count></small>
          </div>
          <div class="ig-local-actions">
            <div class="ig-local-tabs" data-ig-local-tabs></div>
            <button type="button" class="ig-text-button" data-ig-local-refresh>Yangilash</button>
          </div>
        </div>
        <div class="ig-local-tray" data-ig-local-tray><p class="muted">Yuklanmoqda…</p></div>
      </section>
      <nav class="ig-work-nav" aria-label="Instagram bo‘limlari">
        <button type="button" data-ig-jump=".ig-reach">Tahlil</button>
        <button type="button" data-ig-jump=".ig-library">Kutubxona</button>
        <button type="button" data-ig-jump=".ig-saved">Saqlanganlar</button>
        <button type="button" data-ig-jump=".ig-compare">Solishtirish</button>
        <button type="button" data-ig-jump=".ig-plan">Kontent rejasi</button>
        <button type="button" data-ig-jump=".ig-export">Hisobot</button>
        <label><span>Davr</span><select data-ig-period><option value="7">7 kun</option><option value="14">14 kun</option><option value="30">30 kun</option></select></label>
        <button type="button" class="ig-text-button" data-ig-profile-refresh aria-label="Profil statistikasini yangilash" title="Profil statistikasini yangilash"><span data-icon="refresh" data-icon-size="16"></span></button>
      </nav>
      <div class="ig-dash-grid">
        <dl class="ig-kpis" data-ig-meta-numbers></dl>
        <section class="ig-box ig-reach"><h3>Kunlik qamrov</h3><p data-ig-days>So‘nggi 7 kun</p><div data-ig-reach>Yuklanmoqda…</div></section>
        <section class="ig-box ig-frequency"><h3>Nashrlar tezligi</h3><p>So‘nggi 7 kun · yuklangan postlar</p><div data-ig-frequency>Yuklanmoqda…</div></section>
        <section class="ig-box ig-recent"><h3>So‘nggi faollik</h3>
          <div class="ig-filters ig-ranking" data-ig-activity-tabs aria-label="Instagram faolligi">
            <button type="button" data-ig-activity="followers" aria-pressed="true">Obunachilar</button>
            <button type="button" data-ig-activity="likes" aria-pressed="false">Layklar</button>
            <button type="button" data-ig-activity="comments" aria-pressed="false">Izohlar</button>
          </div><div data-ig-recent aria-live="polite">Yuklanmoqda…</div></section>
        <section class="ig-box ig-mix"><h3>Auditoriya va kontent</h3><div class="ig-breakdowns"><section><h4>Nashr turlari</h4><small data-ig-mix-count></small><div data-ig-mix>Yuklanmoqda…</div></section>
          <section><h4>Profil faolligi</h4><small data-ig-days>So‘nggi 7 kun</small><div data-ig-audience>—</div></section></div>
          <details><summary>Akkaunt ko‘rsatkichlari</summary><div data-ig-meta-insights>Yuklanmoqda…</div></details>
        </section>
        <section class="ig-box ig-library"><div class="ig-heading"><h3>Kontent natijalari</h3>
          <button type="button" class="ig-text-button" data-ig-meta-refresh>Yangilash</button></div>
          <div class="ig-filters" data-ig-meta-filters>
            <button type="button" data-ig-meta-collection="media" aria-pressed="true">Postlar va Reels</button>
            <button type="button" data-ig-meta-collection="stories" aria-pressed="false">Faol storylar</button></div>
          <form class="ig-filter-form" data-ig-filter-form>
            <label class="ig-search"><span>Matn yoki heshteg</span><input name="search" type="search" placeholder="Nashrlarni qidirish"></label>
            <label><span>Format</span><select name="kind"><option value="">Barchasi</option><option>Post</option><option>Reel</option><option>Karusel</option><option>Video</option></select></label>
            <label><span>Saralash</span><select name="order"><option value="latest">Yangilari</option><option value="oldest">Eskilari</option><option value="like_count">Ko‘p layk</option><option value="comments_count">Ko‘p izoh</option></select></label>
            <details class="ig-date-filters"><summary>Sana oralig‘i</summary>
              <label><span>Dan (UTC)</span><input type="date" name="start"></label>
              <label><span>Gacha (UTC)</span><input type="date" name="end"></label>
              <button type="reset" class="ig-text-button">Filtrlarni tozalash</button>
              <small data-ig-filter-error role="status"></small>
            </details>
          </form>
          <p data-ig-meta-list-status role="status"></p><div class="ig-result-list" data-ig-meta-media></div>
          <button type="button" class="btn sec" data-ig-meta-more hidden>Yana yuklash</button>
        </section>
      </div>
      <div class="ig-tools-grid">
        <section class="ig-box ig-saved"><h3 tabindex="-1">Saqlangan nashrlar</h3><div class="ig-work-list" data-ig-saved-rows>Saqlangan nashrlar yo‘q.</div></section>
        <section class="ig-box ig-compare"><header class="ig-box-head"><h3 tabindex="-1">Postlarni solishtirish</h3><button type="button" class="ig-text-button" data-ig-compare-clear disabled>Tozalash</button></header>
          <div class="ig-compare-rows" data-ig-compare-rows>Nashrni ochib, «Solishtirishga qo‘shish»ni bosing.</div>
          <p data-ig-compare-status role="status"></p></section>
        <section class="ig-box ig-plan"><h3 tabindex="-1">Kontent rejasi</h3>
          <form data-ig-plan-form><fieldset disabled>
            <input type="hidden" name="record">
            <label><span>Sarlavha</span><input name="titleText" maxlength="120" required></label>
            <label><span>Sana</span><input name="day" type="date" required></label>
            <label><span>Format</span><select name="format"><option>Post</option><option>Reel</option><option>Karusel</option><option>Video</option></select></label>
            <button type="submit" class="ig-text-button" data-ig-plan-submit>Saqlash</button>
            <button type="button" class="ig-text-button" data-ig-plan-cancel hidden>Bekor qilish</button>
          </fieldset></form>
          <p data-ig-plan-status role="status"></p>
          <div class="ig-work-list" data-ig-plan-rows>Rejalashtirilgan nashrlar yo‘q.</div>
        </section>
        <section class="ig-box ig-export"><h3 tabindex="-1">CSV hisobot</h3>
          <p>Kutubxonadagi qidiruv, format va sana filtrlari eksportga ham qo‘llanadi.</p><p data-ig-export-scope></p>
          <button type="button" class="ig-text-button" data-ig-export disabled>CSV yuklab olish</button>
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
    root.querySelector('.ig-work-nav').addEventListener('click', function (event) {
      var button = event.target.closest('[data-ig-jump]');
      if (!button) return;
      var target = root.querySelector(button.dataset.igJump);
      var heading = target.querySelector('h3');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    });
    AppIcons.render(root);
    loadLocalSession(root);
    var localRefresh = root.querySelector('[data-ig-local-refresh]');
    if (localRefresh) localRefresh.onclick = function () { loadLocalSession(root); };
    refreshProfile('7');
    browse(root, workspace, activity);
    var target = { ranking: '.ig-recent', 'activity-likes': '.ig-recent', 'activity-comments': '.ig-recent', library: '.ig-library', stories: '.ig-library',
      compare: '.ig-compare', saved: '.ig-saved' }[section];
    if (typeof target === 'string') requestAnimationFrame(function () {
      if (!root.isConnected) return;
      if (section === 'stories') root.querySelector('[data-ig-meta-collection="stories"]').click();
      root.querySelector(target).scrollIntoView({ block: 'start' });
    });
  };
})();
