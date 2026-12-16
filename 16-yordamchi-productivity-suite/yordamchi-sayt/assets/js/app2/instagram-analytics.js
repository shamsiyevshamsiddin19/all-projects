(function () {
  'use strict';

  const countLabels = {
    likes: 'Layklar', comments: 'Izohlar', views: 'Ko‘rishlar', reach: 'Unikal qamrov', saved: 'Saqlashlar',
    shares: 'Ulashishlar', follows: 'Postdan kelgan obunalar', profile_visits: 'Profilga tashriflar',
    profile_activity: 'Profildagi amallar', meta_interactions: 'Meta interaksiyalari', reposts: 'Repostlar',
    replies: 'Story javoblari', watch_total_ms: 'Jami tomosha vaqti', watch_average_ms: 'O‘rtacha tomosha vaqti',
    skip_rate: 'Dastlabki 3 soniyada o‘tkazib yuborilgan'
  };
  const formulaLabels = {
    engagement: 'Jami faollik', engagement_rate: 'Faollik darajasi',
    views_engagement_rate: 'Ko‘rishga nisbatan faollik', like_rate: 'Layk foizi',
    comment_rate: 'Izoh foizi', save_rate: 'Saqlash foizi', share_rate: 'Ulashish foizi',
    follow_rate: 'Obuna foizi', profile_visit_rate: 'Profilga o‘tish foizi',
    profile_conversion: 'Profilga kirganlardan obuna bo‘lganlar', views_per_reached: 'Akkaunt boshiga ko‘rish',
    save_per_like: 'Layk boshiga saqlash', share_per_like: 'Layk boshiga ulashish'
  };
  const labels = { ...countLabels, ...formulaLabels };
  const sections = {
    overview: 'Umumiy tahlil', likes: 'Layklar', comments: 'Izohlar', follows: 'Obunachilar',
    views: 'Ko‘rishlar', reach: 'Qamrov', saved: 'Saqlashlar', shares: 'Ulashishlar',
    audience: 'Auditoriya', engagement: 'Faollik', timeline: 'Vaqt bo‘yicha tahlil',
    content: 'Kontent tahlili', hashtags: 'Hashtaglar', video: 'Video statistikasi',
    ai: 'Sun’iy intellekt', compare: 'Solishtirish', history: 'Tarix', export: 'Eksport', tech: 'Texnik ma’lumotlar'
  };
  const metricSection = {
    likes: 'likes', comments: 'comments', views: 'views', reach: 'reach', saved: 'saved', shares: 'shares',
    follows: 'follows', profile_visits: 'audience', profile_activity: 'audience', views_per_reached: 'views',
    engagement: 'engagement', engagement_rate: 'engagement', meta_interactions: 'engagement'
  };
  const historyMetrics = ['likes', 'comments', 'views', 'reach', 'saved', 'shares', 'follows'];
  const windows = [
    [300, '5 daqiqa'], [900, '15 daqiqa'], [1800, '30 daqiqa'], [3600, '1 soat'],
    [10800, '3 soat'], [21600, '6 soat'], [43200, '12 soat'], [86400, '24 soat'],
    [172800, '48 soat'], [604800, '7 kun'], [1209600, '14 kun'], [2592000, '30 kun'],
    [7776000, '90 kun'], [0, 'Barcha vaqt']
  ];
  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23'
  });
  const format = new Intl.NumberFormat('uz-UZ', { maximumFractionDigits: 2 });
  const symbols = { likes: 'heart', comments: 'message', views: 'eye', reach: 'users', saved: 'archive',
    shares: 'send', follows: 'user', engagement_rate: 'activity' };

  function time(value) {
    const date = new Date(value || NaN);
    if (!Number.isFinite(+date)) return '—';
    const parts = Object.fromEntries(localTime.formatToParts(date).map(({type,value}) => [type,value]));
    const month = ['yan','fev','mar','apr','may','iyun','iyul','avg','sen','okt','noy','dek'][Number(parts.month)-1];
    const day = {Mon:'Dush', Tue:'Sesh', Wed:'Chor', Thu:'Pay', Fri:'Jum', Sat:'Shan', Sun:'Yak'}[parts.weekday];
    return parts.day + ' ' + month + ' ' + parts.year + ' · ' + day + ', ' + parts.hour + ':' + parts.minute;
  }

  function valueText(key, value) {
    if (!Number.isFinite(value)) return '—';
    if (key.endsWith('_ms')) return format.format(value / 1000) + ' s';
    if (key.endsWith('_rate') || key === 'profile_conversion') return format.format(value) + '%';
    return format.format(value);
  }

  function csvCell(value) {
    let text = String(value ?? '');
    if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }

  App.instagramDownload = function (name, data, type) {
    const csv = type === 'csv';
    const file = csv ? '\uFEFF' + data.map(row => row.map(csvCell).join(',')).join('\r\n') : JSON.stringify(data, null, 2);
    const url = URL.createObjectURL(new Blob([file], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  App.instagramDetail = function (root, ref, account) {
    const { element, icon, link, button, showComments, renderPreview, mediaKind, query, thumbnail, imageUrl } = App.instagramDetailTools;
    let report;
    let activeTab = 'overview';
    let history = null;
    let timelineSummary = {};
    let peers = null;
    let aiText = '';
    let activeLoad = 0;
    let tabRevision = 0;
    let mediaNodes = [];
    let mediaError = '';
    let tools;
    let reportPanel;
    let comments;
    let selector;
    const busyText = () => element('p', 'Ma’lumot yuklanmoqda…', 'ig-analytics-skeleton');

    function info(text) {
      return element('p', text, 'ig-analytics-note');
    }
    function quick(label, action) {
      const control = button(label, action);
      control.className = 'ig-text-button';
      return control;
    }
    function summary(title, pairs) {
      const block = element('section', '', 'ig-analytics-summary');
      const list = element('dl', '', 'ig-analytics-data');
      pairs.forEach(([name, value]) => {
        const row = element('div');
        row.append(element('dt', name), element('dd', value ?? '—'));
        list.appendChild(row);
      });
      block.append(element('h3', title), list);
      return block;
    }
    function stats(title, keys) {
      const block = element('section', '', 'ig-analytics-summary');
      const list = element('div', '', 'ig-kpi-interactive');
      if (title) block.appendChild(element('h3', title));
      keys.forEach(key => {
        const value = dataValues()[key];
        const card = quick('', () => open(metricSection[key] || sectionFor(key), true));
        card.className = 'ig-metric-card';
        card.append(icon(symbols[key] || 'chart'), element('span', labels[key]),
          element('strong', valueText(key, value)));
        if (!Number.isFinite(value)) card.appendChild(element('small', 'Mavjud emas'));
        card.setAttribute('aria-label', labels[key] + ' · ' + valueText(key, value) + ' · batafsil');
        list.appendChild(card);
      });
      block.appendChild(list);
      return block;
    }
    function sectionFor(key) {
      if (key.includes('watch') || key === 'skip_rate') return 'video';
      if (key.includes('follow') || key === 'profile_conversion') return 'follows';
      if (key.includes('save')) return 'saved';
      if (key.includes('share') || key === 'reposts') return 'shares';
      if (key.includes('profile')) return 'audience';
      return 'engagement';
    }
    function dataValues() {
      return { ...report.metrics, ...report.derived };
    }
    function dataSection(title, keys, explanation) {
      return [summary(title, keys.map(key => [labels[key], valueText(key, dataValues()[key])])), info(explanation)];
    }
    function captionTags() {
      return [...new Set((report.item.caption || '').match(/#[\p{L}\p{N}_]+/gu) || [])];
    }
    function mentions() {
      return [...new Set((report.item.caption || '').match(/@[a-zA-Z0-9_.]+/g) || [])];
    }

    function snapshotRows() {
      return history || [];
    }
    function loadHistory() {
      if (history) return Promise.resolve(history);
      return App.call('instagram_meta_post_history', null, query({ref})).then(data => {
        timelineSummary = data.summary || {};
        history = data.snapshots || [];
        return history;
      });
    }
    function loadPeers() {
      if (peers) return Promise.resolve(peers);
      return App.call('instagram_meta_post_compare', null, query({ref})).then(data => peers = data);
    }
    function renderAsync(version, work, draw) {
      reportPanel.appendChild(busyText());
      work().then(data => {
        if (!root.isConnected || version !== tabRevision) return;
        reportPanel.replaceChildren(...draw(data));
      }).catch(error => {
        if (!root.isConnected || version !== tabRevision) return;
        reportPanel.replaceChildren(info(error.message), quick('Qayta urinish', () => open(activeTab)));
      });
    }

    function renderTimeline(tableOnly) {
      const options = element('div', '', 'ig-comment-tools');
      const metric = element('select');
      metric.setAttribute('aria-label', 'Grafik ko‘rsatkichi');
      [...historyMetrics, 'engagement'].forEach(key => {
        const option = element('option', labels[key]);
        option.value = key;
        metric.appendChild(option);
      });
      const period = element('select');
      period.setAttribute('aria-label', 'Nashr yoshiga ko‘ra davr');
      windows.forEach(([seconds, label]) => {
        const option = element('option', label);
        option.value = seconds;
        period.appendChild(option);
      });
      period.value = '0';
      const body = element('div');
      options.append(metric, period);
      function draw() {
        const maxAge = Number(period.value);
        const published = Date.parse(report.item.timestamp);
        const key = metric.value;
        const points = snapshotRows().filter(row => {
          const age = (Date.parse(row.fetched_at) - published) / 1000;
          return Number.isFinite(row.metrics[key]) && (!maxAge || (age >= 0 && age <= maxAge));
        });
        if (!points.length) {
          body.replaceChildren(info('Tanlangan davrda kuzatuv yozuvi yo‘q.'));
          return;
        }
        const first = Date.parse(points[0].fetched_at);
        const last = Date.parse(points.at(-1).fetched_at);
        const min = Math.min(...points.map(row => row.metrics[key]));
        const max = Math.max(...points.map(row => row.metrics[key]));
        const coords = points.map(row => [24 + (last === first ? 276 : 552 * (Date.parse(row.fetched_at) - first) / (last - first)),
          174 - (min === max ? 64 : (row.metrics[key] - min) * 140 / (max - min))]);
        const caption = info(time(points[0].fetched_at) + ' — ' + time(points.at(-1).fetched_at) +
          ' · ' + points.length + ' ta kuzatuv · farq ' + format.format(points.at(-1).metrics[key] - points[0].metrics[key]));
        const grid = element('div', '', 'ig-history-scroll');
        const table = element('table', '', 'ig-analytics-table');
        const header = table.createTHead().insertRow();
        ['Kuzatilgan vaqt', labels[key], 'Oldingi yozuvdan farq'].forEach(label => header.appendChild(element('th', label)));
        const tbody = table.createTBody();
        points.slice().reverse().forEach((point, index) => {
          const before = points[points.length - index - 2];
          const row = tbody.insertRow();
          [time(point.fetched_at), valueText(key, point.metrics[key]), before ?
            format.format(point.metrics[key] - before.metrics[key]) : '—'].forEach(value => row.insertCell().textContent = value);
        });
        grid.appendChild(table);
        body.replaceChildren(caption);
        if (!maxAge && timelineSummary[key]) {
          const stats = timelineSummary[key];
          const peak = stats.peak_interval;
          const milestones = Object.entries(stats.milestones || {});
          if (peak || milestones.length) {
            const details = [];
            if (peak) details.push(['Eng tez kuzatilgan o‘sish', '+' + format.format(peak.per_hour) + ' / soat']);
            if (peak) details.push(['Ikki kuzatuv oralig‘i', time(peak.from) + ' — ' + time(peak.to)]);
            milestones.forEach(([threshold, interval]) => details.push([threshold + ' chegarasi',
              interval.before ? time(interval.before) + ' — ' + time(interval.observed) :
                time(interval.observed) + ' gacha · birinchi kuzatuv']));
            body.appendChild(summary('Kuzatuvlardan chiqarilgan tahlil', details));
          }
        }
        if (!tableOnly) {
          const chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          function mark(name, attributes) {
            const node = document.createElementNS(chart.namespaceURI, name);
            Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
            chart.appendChild(node);
            return node;
          }
          chart.setAttribute('viewBox', '0 0 600 200');
          chart.setAttribute('role', 'img');
          chart.setAttribute('aria-label', labels[key] + ' tarixi');
          chart.classList.add('ig-analytics-chart');
          [38, 106, 174].forEach(y => mark('line', {x1:24, x2:576, y1:y, y2:y, class:'ig-chart-gridline'}));
          mark('polyline', { points: coords.map(point => point.join(',')).join(' '), class: 'ig-chart-series' });
          coords.forEach(([x, y], i) => {
            const dot = mark('circle', {cx:x, cy:y, r:points.length > 40 ? 2 : 4, class:'ig-chart-dot'});
            const title = document.createElementNS(chart.namespaceURI, 'title');
            title.textContent = time(points[i].fetched_at) + ' · ' + valueText(key, points[i].metrics[key]);
            dot.appendChild(title);
          });
          if (points.length > 1) {
            chart.tabIndex = 0;
            let selected = points.length - 1;
            function showSelected(index) {
              selected = index;
              caption.textContent = time(points[index].fetched_at) + ' · ' + labels[key] + ' ' + valueText(key, points[index].metrics[key]);
            }
            chart.onclick = event => {
              const rect = chart.getBoundingClientRect();
              const x = ((event.clientX - rect.left) / rect.width) * 600;
              const index = coords.reduce((near, point, i) => Math.abs(point[0] - x) < Math.abs(coords[near][0] - x) ? i : near, 0);
              showSelected(index);
            };
            chart.onkeydown = event => {
              if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
              event.preventDefault();
              showSelected(Math.max(0, Math.min(points.length - 1, selected + (event.key === 'ArrowLeft' ? -1 : 1))));
            };
          }
          body.append(chart, quick('Grafikni PNG yuklash', () => downloadChart(coords, labels[key], points)));
        }
        body.appendChild(grid);
      }
      metric.onchange = period.onchange = draw;
      draw();
      return [options, info('Kuzatuvlar post joylangan vaqtdan boshlab tanlangan oraliq bo‘yicha filtrlanadi.'), body];
    }

    function downloadChart(coords, title, points) {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 460;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#101412';
      ctx.fillRect(0,0,1200,460);
      ctx.fillStyle = '#f4f6ee';
      ctx.font = '26px sans-serif';
      ctx.fillText(title, 48, 35);
      ctx.font = '18px sans-serif';
      ctx.fillText(time(points[0].fetched_at) + ' — ' + time(points.at(-1).fetched_at), 48, 427);
      ctx.strokeStyle = '#a9d954';
      ctx.fillStyle = '#a9d954';
      ctx.lineWidth = 4;
      ctx.beginPath();
      coords.forEach(([x,y], i) => i ? ctx.lineTo(x*2,y*2+40) : ctx.moveTo(x*2,y*2+40));
      ctx.stroke();
      coords.forEach(([x,y]) => { ctx.beginPath(); ctx.arc(x*2,y*2+40,4,0,Math.PI*2); ctx.fill(); });
      const anchor = document.createElement('a');
      anchor.download = 'instagram-' + report.item.id + '-grafik.png';
      anchor.href = canvas.toDataURL('image/png');
      anchor.click();
    }

    function comparisonPanel(data) {
      const controls = element('div', '', 'ig-comment-tools');
      const size = element('select');
      size.setAttribute('aria-label', 'Taqqoslash namunasi');
      for (const [key, label] of [['previous','Oldingi post'],['5','Oxirgi 5 ta'],['10','Oxirgi 10 ta'],
        ['30','Oxirgi 30 ta'],['same','Bir xil format'],['same_age','Bir xil yosh'],['best','Eng yaxshi'],['worst','Eng past']]) {
        const option = element('option', label);
        option.value = key;
        size.appendChild(option);
      }
      const metric = element('select');
      metric.setAttribute('aria-label', 'Saralash ko‘rsatkichi');
      historyMetrics.forEach(key => {
        const option = element('option', labels[key]);
        option.value = key;
        metric.appendChild(option);
      });
      controls.append(size, metric);
      const output = element('div');
      function draw() {
        const group = (data.groups || {})[size.value] || {};
        const key = metric.value;
        let items = (group.items || []).slice().sort((a,b) => (b.metrics[key] ?? -1) - (a.metrics[key] ?? -1));
        if (size.value === 'worst') items = items.filter(item => Number.isFinite(item.metrics[key])).slice(-1);
        if (size.value === 'best') items = items.filter(item => Number.isFinite(item.metrics[key])).slice(0,1);
        const breakdown = (group.summary || {})[key] || {};
        output.replaceChildren(summary(labels[key], [
          ['Ushbu post', valueText(key, dataValues()[key])],
          [size.value === 'previous' ? 'Oldingi post' : 'Namunadagi o‘rtacha', valueText(key, breakdown.average)],
          ['O‘rtachadan farq', valueText('change_rate', breakdown.change)],
          ['Reyting · namuna ichida', breakdown.rank ? breakdown.rank + ' / ' + (breakdown.count + 1) : '—']
        ]));
        if (size.value === 'same_age') {
          output.appendChild(info('Post e’lon qilinganidan keyingi teng vaqtga yaqin saqlangan kuzatuvlar. Eng katta oraliq 6 soat.'));
        }
        if (!items.length) { output.appendChild(info('Mos postlar yoki qiymatlar mavjud emas.')); return; }
        items.forEach((item) => {
          const row = quick('', () => App.go('manage/instagram-userbot', { post:item.ref, section:'library' }));
          row.className = 'ig-peer-row';
          row.append(element('span', item.caption || item.kind), element('b', valueText(key, item.metrics[key])));
          output.appendChild(row);
        });
      }
      size.onchange = metric.onchange = draw;
      draw();
      return [info('Umr bo‘yi yig‘ilgan qiymatlar. Boshqa postlarning qamrov va ko‘rishlari saqlangan kuzatuvlardan olinadi.'), controls, output];
    }

    function renderExport() {
      const actions = element('div', '', 'ig-comment-tools ig-print-hide');
      const historyReport = (type) => {
        loadHistory().then(rows => {
          const fields = Object.keys(labels);
          if (type === 'csv') {
            App.instagramDownload('instagram-' + report.item.id + '.csv', [
              ['Manba', 'Vaqt', ...fields.map(key => labels[key])],
              ['Joriy Meta hisobi', report.fetched_at, ...fields.map(key => dataValues()[key])],
              ...rows.map(row => ['Kuzatuv', row.fetched_at, ...fields.map(key => row.metrics[key])])
            ], 'csv');
          } else {
            const { id, caption, permalink, media_type, timestamp } = report.item;
            App.instagramDownload('instagram-' + id + '.json', {
              post: { id, caption, permalink, media_type, timestamp }, ...report.metrics,
              derived: report.derived, fetched_at: report.fetched_at, history: rows, analysis: aiText || null
            }, 'json');
          }
        }).catch(error => { tools.textContent = error.message; });
      };
      const excel = element('a', 'Excel', 'ig-text-button');
      excel.href = App.api + '?action=instagram_meta_post_xlsx&' + query({ref}).query;
      actions.append(quick('CSV va tarix', () => historyReport('csv')), quick('JSON va tarix', () => historyReport('json')),
        excel, quick('PDF / chop etish', () => window.print()),
        quick('PNG grafik', () => open('timeline', true)));
      return [actions, info('Post ' + report.item.id + ' · ' + time(report.fetched_at)),
        summary('Statistik hisobot', Object.entries(dataValues()).filter(([key]) => labels[key])
          .map(([key, value]) => [labels[key], valueText(key, value)])),
        ...(aiText ? [element('pre', aiText, 'ig-ai-text')] : [])];
    }

    function renderAi() {
      const box = element('div', '', 'ig-ai-report');
      const value = dataValues();
      box.append(summary('Faktlar', [
        ['Qamrov', valueText('reach', value.reach)], ['Faollik darajasi', valueText('engagement_rate', value.engagement_rate)],
        ['Post orqali obuna', valueText('follows', value.follows)]
      ]));
      const result = element('pre', aiText, 'ig-ai-text');
      if (!report.ai_available) {
        box.append(info('AI tahlili uchun serverda Gemini API kaliti va model nomi kerak.'));
      } else {
        const generate = quick('AI tahlilini yaratish', () => {
          generate.disabled = true;
          result.textContent = 'Tahlil tayyorlanmoqda…';
          App.call('instagram_meta_post_ai', {ref}, {timeout: 35000}).then(data => {
            aiText = data.analysis;
            result.textContent = aiText;
          }).catch(error => { result.textContent = error.message; }).finally(() => { generate.disabled = false; });
        });
        box.append(info('Tahlil uchun post matni va umumiy ko‘rsatkichlar Gemini xizmatiga yuboriladi.'), generate, result);
      }
      return [box];
    }

    function mediaDetails() {
      const node = mediaNodes.find(item => item.tagName === 'IMG' || item.tagName === 'VIDEO');
      const width = node?.naturalWidth || node?.videoWidth;
      const height = node?.naturalHeight || node?.videoHeight;
      return { size: width && height ? width + ' × ' + height : '—',
        duration: Number.isFinite(node?.duration) ? format.format(node.duration) + ' s' : '—' };
    }

    function open(key, focus) {
      activeTab = key;
      selector.value = key;
      const current = ++tabRevision;
      comments.hidden = key !== 'comments' && key !== 'overview';
      reportPanel.hidden = key === 'comments';
      Array.from(root.querySelectorAll('[data-ig-panel]')).forEach(node => {
        node.setAttribute('aria-pressed', String(node.dataset.igPanel === key));
      });
      reportPanel.replaceChildren();
      switch (key) {
        case 'overview':
          if (report.source === 'snapshot') {
            reportPanel.append(...dataSection('Sinxronlangan natijalar', ['likes', 'comments'],
              'Qamrov, ko‘rishlar va boshqa tahlillar Meta ulanishi orqali olinadi.'));
            break;
          }
          reportPanel.append(...dataSection('Natijalar', ['engagement','engagement_rate','views_per_reached',
            'follows','profile_visits','profile_activity','meta_interactions'], 'Ko‘rsatkichlar oxirgi sinxronizatsiya holatida.'));
          break;
        case 'comments':
          break;
        case 'likes':
          reportPanel.append(...dataSection('Layklar', ['likes','like_rate'],
            'Rasmiy Meta API layk sonini qaytaradi. Layk bosgan profillar ro‘yxati ushbu ulanishda mavjud emas.'));
          break;
        case 'follows':
          reportPanel.append(...dataSection('Meta tasdiqlagan post obunalari', ['follows','follow_rate','profile_conversion'],
            'Hisobga faqat Meta ushbu postga bog‘lab qaytargan obunalar kiradi. Shaxslar, obuna vaqti hamda postga tegishliligi aniqlanmagan akkauntlar bu yerda mavjud emas.'));
          break;
        case 'views':
          reportPanel.append(...dataSection('Ko‘rishlar', ['views','views_per_reached','views_engagement_rate'],
            'O‘rtacha ko‘rishlar ko‘rishlar sonini unikal qamrovga bo‘lish orqali hisoblanadi.'));
          break;
        case 'reach':
          reportPanel.append(...dataSection('Qamrov', ['reach','engagement_rate'],
            'Obunachi va obunachi bo‘lmaganlar bo‘yicha post darajasidagi kesim joriy ulanishda mavjud emas.'));
          break;
        case 'saved':
          reportPanel.append(...dataSection('Saqlashlar', ['saved','save_rate','save_per_like'],
            'Meta saqlagan akkauntlarning ismlarini ochmaydi.'));
          break;
        case 'shares':
          reportPanel.append(...dataSection('Ulashishlar', ['shares','share_rate','share_per_like','reposts'],
            'Ulashgan shaxslar va qaysi xususiy suhbatda ulashilgani joriy API orqali mavjud emas.'));
          break;
        case 'audience':
          reportPanel.append(...dataSection('Auditoriya va profil', ['reach','follows','profile_visits','profile_visit_rate','profile_activity'],
            'Bu post uchun auditoriya demografiyasi va organik/reklama kesimi joriy Meta ulanishida mavjud emas.'));
          break;
        case 'engagement':
          reportPanel.append(...dataSection('Faollik hisoblari', ['engagement','engagement_rate','views_engagement_rate','meta_interactions',
            'like_rate','comment_rate','save_rate','share_rate'],
            'Jami faollik layk, izoh, saqlash va ulashish yig‘indisi. Kerakli qiymat yetishmasa yoki maxraj nol bo‘lsa, natija chiqarilmaydi.'));
          break;
        case 'timeline':
        case 'history':
          renderAsync(current, loadHistory, () => renderTimeline(key === 'history'));
          break;
        case 'content': {
          const caption = report.item.caption || '';
          reportPanel.append(summary('Kontent', [['Turi', report.item.media_product_type || report.item.media_type],
            ['Matn uzunligi', String(Array.from(caption).length)], ['So‘zlar', String(caption.trim() ? caption.trim().split(/\s+/u).length : 0)],
            ['Hashtaglar', String(captionTags().length)], ['Mentionlar', String(mentions().length)]]),
            element('p', caption || 'Matn mavjud emas.', 'ig-post-caption'));
          break;
        }
        case 'hashtags': {
          const tagList = element('div', '', 'ig-comment-tools');
          captionTags().forEach(tag => {
            const anchor = link('https://www.instagram.com/explore/tags/' + encodeURIComponent(tag.slice(1)) + '/', tag);
            if (anchor) { anchor.className = 'ig-text-button'; tagList.appendChild(anchor); }
          });
          mentions().forEach(name => {
            const anchor = link('https://www.instagram.com/' + encodeURIComponent(name.slice(1)) + '/', name);
            if (anchor) { anchor.className = 'ig-text-button'; tagList.appendChild(anchor); }
          });
          reportPanel.append(info('Post matnidagi hashtaglar va mentionlar. Har bir hashtagning alohida qamrovi mavjud emas.'),
            tagList.childElementCount ? tagList : info('Hashtag yoki mention topilmadi.'));
          break;
        }
        case 'video': {
          const media = mediaDetails();
          reportPanel.append(...dataSection('Video statistikasi', ['watch_total_ms','watch_average_ms','skip_rate','views'],
            'Tomosha vaqti va o‘tkazib yuborish ko‘rsatkichi Meta uni ushbu Reel uchun qaytarsa ko‘rinadi.'));
          reportPanel.appendChild(summary('Media', [['Davomiylik', media.duration], ['O‘lcham', media.size]]));
          break;
        }
        case 'ai':
          reportPanel.append(...renderAi());
          break;
        case 'compare':
          renderAsync(current, loadPeers, comparisonPanel);
          break;
        case 'export':
          reportPanel.append(...renderExport());
          break;
        case 'tech': {
          const item = report.item;
          const age = Math.floor((Date.now() - Date.parse(item.timestamp)) / 60000);
          reportPanel.append(summary('Texnik ma’lumotlar', [
            ['Media ID', item.id], ['Shortcode', item.shortcode || '—'], ['E’lon qilingan', time(item.timestamp)],
            ['O‘tgan vaqt', Number.isFinite(age) && age >= 0 ? Math.floor(age / 1440) + ' kun · ' + Math.floor(age % 1440 / 60) + ' soat' : '—'],
            ['Yangilangan', time(report.fetched_at)], ['Muallif', item.username || report.owner?.username || '—'],
            ['Format', item.media_type], ['O‘lcham', mediaDetails().size], ['Karusel elementlari',
              item.media_type === 'CAROUSEL_ALBUM' && mediaNodes.length && !mediaError ? String(mediaNodes.length) : '—'],
            ['Izohlar', item.is_comment_enabled === true ? 'Ochiq' : item.is_comment_enabled === false ? 'Yopiq' : '—']
          ]), info('Geolokatsiya, tahrir vaqti, arxiv, pinned holat va original fayl hajmi joriy Meta ulanishida mavjud emas.'));
          break;
        }
      }
      if (focus) {
        const target = key === 'comments' ? comments : reportPanel;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'start'});
      }
    }

    function render() {
      const item = report.item;
      const fromSnapshot = report.source === 'snapshot';
      const kind = report.is_post ? mediaKind(item) : 'Story';
      const media = element('section', '', 'ig-box ig-compact-media');
      const gallery = element('div', '', 'ig-compact-gallery');
      const mediaNav = element('div', '', 'ig-media-nav');
      media.append(gallery, mediaNav);
      const overview = element('section', '', 'ig-box ig-analytics-header');
      const identity = element('div', '', 'ig-analytics-identity');
      const owner = report.owner || {};
      const name = item.username || owner.username;
      const ownerUrl = name ? link('https://www.instagram.com/' + encodeURIComponent(name) + '/', '@' + name) : null;
      identity.append(thumbnail(imageUrl(owner.profile_picture_url), 'user'), ownerUrl || element('span', kind),
        element('small', kind + ' · ' + time(item.timestamp)));
      const header = element('header', '', 'ig-analytics-topline');
      const actions = element('div', '', 'ig-post-actions');
      const original = link(item.permalink, 'Instagramda ochish');
      if (original) { original.className = 'ig-text-button'; actions.appendChild(original); }
      tools = element('p', '', 'ig-analytics-note');
      tools.setAttribute('role', 'status');
      if (report.is_post) App.instagramPostActions(report.account, item, kind, actions, tools);
      actions.appendChild(quick('Yangilash', () => load(true)));
      header.append(identity, actions);

      const caption = element('details', '', 'ig-caption-fold');
      caption.append(element('summary', 'Post matni'), element('p', item.caption || 'Matn mavjud emas.', 'ig-post-caption'));
      if (item.caption && item.caption.length <= 120) caption.open = true;
      overview.append(header, caption, stats('', fromSnapshot ? ['likes', 'comments'] : report.is_post ?
        ['likes','comments','views','reach','saved','shares','follows','engagement_rate'] :
        ['views','reach','shares','follows','profile_visits','replies']), tools);
      if (report.history_error) overview.appendChild(info(report.history_error));

      const hero = element('div', '', 'ig-analytics-hero');
      hero.append(media, overview);
      const nav = element('nav', '', 'ig-analytics-nav');
      nav.setAttribute('aria-label', 'Nashr tahlili bo‘limlari');
      const tabs = fromSnapshot ? ['overview', 'comments'] : ['overview', 'comments', 'timeline', 'compare', 'export'];
      for (const key of tabs) {
        const tab = quick(sections[key], () => open(key, true));
        tab.dataset.igPanel = key;
        nav.appendChild(tab);
      }
      selector = element('select');
      selector.setAttribute('aria-label', 'Tahlil bo‘limini tanlash');
      for (const [key,label] of Object.entries(sections)) {
        if (fromSnapshot && !['overview', 'comments', 'likes'].includes(key)) continue;
        const option = element('option', label);
        option.value = key;
        selector.appendChild(option);
      }
      selector.onchange = () => open(selector.value);
      nav.appendChild(selector);

      reportPanel = element('section', '', 'ig-box ig-analytics-panel');
      reportPanel.tabIndex = -1;
      comments = element('section', '', 'ig-box ig-post-comments');
      comments.tabIndex = -1;
      root.replaceChildren(hero, nav, reportPanel, comments);
      const commentPanel = comments;
      if (report.is_post && item.ticket) showComments(item, commentPanel, () => commentPanel.isConnected, report.ai_available);
      else if (report.is_post) {
        const count = item.comments_count;
        commentPanel.append(element('h3', 'Izohlar'), info(count === 0 ? 'Izohlar yo‘q.' :
          (Number.isFinite(count) ? count + ' ta izoh hisoblangan. ' : '') +
          'Izoh matnini yuklash uchun shu akkauntning Meta ulanishi kerak.'));
        const originalComments = link(item.permalink, 'Izohlarni Instagramda ochish');
        if (originalComments && count !== 0) commentPanel.appendChild(originalComments);
      }
      else comments.append(info('Bu Stories nashrining javoblari post izohlari sifatida ko‘rinmaydi.'));

      function showMedia(items) {
        if (!gallery.isConnected) return;
        mediaNav.replaceChildren();
        mediaNodes = [];
        gallery.replaceChildren();
        items.forEach(entry => renderPreview(entry, gallery));
        mediaNodes = Array.from(gallery.querySelectorAll('img,video'));
        gallery.classList.toggle('is-unavailable', !mediaNodes.length);
        if (!mediaNodes.length) { gallery.appendChild(info(mediaError || 'Media mavjud emas.')); return; }
        if (mediaNodes.length <= 1) return;
        let position = 0;
        const indicator = element('span');
        function move(offset) {
          position = (position + offset + mediaNodes.length) % mediaNodes.length;
          for (const [i,node] of mediaNodes.entries()) {
            node.hidden = i !== position;
            if (node.hidden && node.tagName === 'VIDEO') node.pause();
          }
          indicator.textContent = (position+1) + ' / ' + mediaNodes.length;
        }
        const prev = quick('‹', () => move(-1)), next = quick('›', () => move(1));
        prev.setAttribute('aria-label', 'Oldingi media');
        next.setAttribute('aria-label', 'Keyingi media');
        mediaNav.append(prev, indicator, next);
        move(0);
      }
      if (item.media_type === 'CAROUSEL_ALBUM' && item.ticket) {
        gallery.appendChild(busyText());
        App.call('instagram_meta_children', null, query({ticket:item.ticket})).then(data => {
          if (!data.items?.length) mediaError = 'Meta karusel elementlarini qaytarmadi.';
          showMedia(data.items?.length ? data.items : [item]);
        }).catch(error => { mediaError = error.message; showMedia([item]); });
      } else showMedia([item.media_url || !item.thumbnail_url ? item :
        {...item, media_url: item.thumbnail_url, media_type: 'IMAGE'}]);
      open(fromSnapshot && !['overview', 'comments', 'likes'].includes(activeTab) ? 'overview' : activeTab);
    }

    function load(refresh) {
      const current = ++activeLoad;
      ++tabRevision;
      root.replaceChildren(busyText());
      const request = account ? App.instagramLocalPost(account, ref, refresh) :
        App.call('instagram_meta_post_overview', null, query({ref, refresh: refresh ? '1' : '0'}));
      request.then(data => {
        if (!root.isConnected || current !== activeLoad) return;
        report = data;
        history = peers = null;
        mediaError = '';
        render();
      }).catch(error => {
        if (!root.isConnected || current !== activeLoad) return;
        root.replaceChildren(info(error.message === 'OFFLINE_503' ? 'Meta bilan ulanishni tekshiring.' : error.message),
          quick('Qayta urinish', load));
      });
    }
    load();
  };
})();
