(function () {
  'use strict';

  const prefix = 'ig:workspace:';
  const comparisons = new Map();
  const formats = { Post: 'Post', Reel: 'Reel', Karusel: 'Karusel', Video: 'Video' };

  function node(tag, text, className) {
    const result = document.createElement(tag);
    result.textContent = text ?? '';
    if (className) result.className = className;
    return result;
  }

  function button(text, onClick) {
    const result = node('button', text, 'ig-text-button');
    result.type = 'button';
    result.addEventListener('click', onClick);
    return result;
  }

  function dateKey(value) {
    if (!value) return '';
    const time = new Date(value);
    return Number.isNaN(time.getTime()) ? '' : time.toISOString().slice(0, 10);
  }

  function count(value) {
    return Number.isFinite(value) ? value.toLocaleString('uz-UZ') : '—';
  }

  function csvCell(input) {
    let value = String(input ?? '');
    if (/^\s*[=+@-]|^[\t\r\n]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }

  function comparison(account) {
    if (!comparisons.has(account)) comparisons.set(account, new Map());
    return comparisons.get(account);
  }

  function recordKey(account, type, id) {
    return prefix + account + ':' + type + ':' + id;
  }

  App.instagramPostActions = function (account, item, kind, container, status) {
    const id = String(item.id);
    const key = recordKey(account, 'post', id);
    let saved = false;
    try { saved = Boolean(localStorage.getItem(key)); } catch (_) {}
    const save = button(saved ? 'Saqlangan' : 'Saqlash', () => {
      try {
        if (localStorage.getItem(key)) {
          localStorage.removeItem(key);
          saved = false;
        } else {
          localStorage.setItem(key, JSON.stringify({
            id, caption: String(item.caption || kind).slice(0, 300), kind,
            permalink: item.permalink, timestamp: item.timestamp, detail_ref: item.detail_ref
          }));
          saved = true;
        }
        save.textContent = saved ? 'Saqlangan' : 'Saqlash';
        save.setAttribute('aria-pressed', String(saved));
        status.textContent = saved ? 'Nashr saqlandi.' : 'Saqlanganlardan olib tashlandi.';
      } catch (_) {
        status.textContent = 'Saqlash amalga oshmadi.';
      }
    });
    save.setAttribute('aria-pressed', String(saved));
    const compare = comparison(account);
    const select = button('Solishtirishga qo‘shish', () => {
      if (!compare.has(id) && compare.size >= 2) {
        status.textContent = 'Tanlangan ikki postdan birini olib tashlang.';
        return;
      }
      compare.set(id, item);
      status.textContent = 'Solishtirish uchun ' + compare.size + ' / 2 ta nashr tanlandi.';
    });
    const open = button('Solishtirishga o‘tish', () => {
      App.go('manage/instagram-userbot', { section: 'compare' });
    });
    container.append(save, select, open);
  };

  App.instagramWorkspace = function (root, { kind, refreshProfile }) {
    const get = (part) => root.querySelector('[data-ig-' + part + ']');
    const filter = get('filter-form');
    const note = get('workspace-status');
    const plan = get('plan-form');
    const planRows = get('plan-rows');
    const planStatus = get('plan-status');
    const compareStatus = get('compare-status');
    let media = [];
    let library = {};
    let account = '';
    try { account = localStorage.getItem(prefix + 'account') || ''; } catch (_) {}
    let saved = new Map();

    function storagePrefix(type) {
      return prefix + account + ':' + type + ':';
    }

    function records(type) {
      if (!account) return [];
      const start = storagePrefix(type);
      const values = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key?.startsWith(start)) continue;
          const item = JSON.parse(localStorage.getItem(key));
          if (item && typeof item.id === 'string' && key === start + item.id) values.push(item);
        }
      } catch (error) {
        note.textContent = 'Saqlangan ma’lumotlarni o‘qib bo‘lmadi.';
      }
      return values;
    }

    function persist(type, id, item) {
      if (!account) return false;
      try {
        const key = recordKey(account, type, id);
        if (item) localStorage.setItem(key, JSON.stringify(item));
        else localStorage.removeItem(key);
        return true;
      } catch (error) {
        note.textContent = 'Saqlash amalga oshmadi.';
        return false;
      }
    }

    function reloadSaved() {
      saved = new Map(records('post').map((item) => [item.id, item]));
      const panel = get('saved-rows');
      if (!panel) return;
      panel.replaceChildren();
      saved.forEach((item, id) => {
        const row = node('div', '', 'ig-work-row');
        const details = node('div', '', 'ig-work-copy');
        const caption = node('strong', item.caption);
        details.append(caption, node('small', item.kind + ' · ' + (dateKey(item.timestamp) || 'Sana mavjud emas')));
        const loaded = media.find((post) => String(post.id) === id) || (item.detail_ref ? item : null);
        if (loaded && library.open) {
          row.append(details, button('Ochish', () => library.open(loaded, 'saved')));
        } else {
          const url = App.instagramPostLink(item.permalink, 'Instagram’da ochish');
          if (url) row.append(details, url);
          else row.appendChild(details);
        }
        row.appendChild(button('Olib tashlash', () => {
          if (persist('post', id, null)) reloadSaved();
        }));
        panel.appendChild(row);
      });
      if (!saved.size) panel.textContent = 'Saqlangan nashrlar yo‘q.';
    }

    function renderCompare() {
      const compare = comparison(account);
      const panel = get('compare-rows');
      if (!panel) return;
      panel.replaceChildren();
      const clearBtn = get('compare-clear');
      if (clearBtn) clearBtn.disabled = !compare.size;
      if (compareStatus) compareStatus.textContent = compare.size ? compare.size + '/2 ta nashr tanlandi.' : '';
      compare.forEach((item, id) => {
        const row = node('div', '', 'ig-compare-item');
        row.append(node('strong', item.caption || kind(item)), node('small', dateKey(item.timestamp)));
        const stats = node('dl');
        [['Layk', item.like_count], ['Izoh', item.comments_count]].forEach(([label, value]) => {
          stats.append(node('dt', label), node('dd', count(value)));
        });
        row.append(stats, button('Olib tashlash', () => {
          compare.delete(id);
          renderCompare();
        }));
        panel.appendChild(row);
      });
      if (!compare.size) panel.textContent = 'Nashrni ochib, «Solishtirishga qo‘shish»ni bosing.';
    }

    function resetPlan() {
      if (!plan) return;
      plan.reset();
      plan.elements.record.value = '';
      get('plan-submit').textContent = 'Saqlash';
      get('plan-cancel').hidden = true;
    }

    function renderPlan() {
      if (!planRows) return;
      const rows = records('plan').sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
      planRows.replaceChildren();
      rows.forEach((item) => {
        const row = node('div', '', 'ig-work-row');
        const copy = node('div', '', 'ig-work-copy');
        copy.append(node('strong', item.title), node('small', item.day + ' · ' + item.kind));
        const done = node('input');
        done.type = 'checkbox';
        done.checked = item.done;
        done.setAttribute('aria-label', item.title + ' — bajarildi');
        done.onchange = () => {
          if (!persist('plan', item.id, { ...item, done: done.checked })) done.checked = item.done;
        };
        row.append(done, copy, button('Tahrirlash', () => {
          plan.elements.record.value = item.id;
          plan.elements.titleText.value = item.title;
          plan.elements.day.value = item.day;
          plan.elements.format.value = item.kind;
          get('plan-submit').textContent = 'O‘zgarishni saqlash';
          get('plan-cancel').hidden = false;
          plan.elements.titleText.focus();
        }), button('O‘chirish', () => {
          App.confirm(item.title, () => {
            if (!persist('plan', item.id, null)) return;
            if (plan.elements.record.value === item.id) resetPlan();
            renderPlan();
          }, { title: 'Rejani o‘chirish', yes: 'O‘chirish', danger: true });
        }));
        planRows.appendChild(row);
      });
      if (!rows.length) planRows.textContent = 'Rejalashtirilgan nashrlar yo‘q.';
    }

    if (plan) {
      plan.onsubmit = (event) => {
        event.preventDefault();
        const title = plan.elements.titleText.value.trim();
        const day = plan.elements.day.value;
        const format = plan.elements.format.value;
        if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Object.hasOwn(formats, format)) {
          planStatus.textContent = 'Sarlavha, sana va formatni tekshiring.';
          return;
        }
        const id = plan.elements.record.value || App._uuid();
        const previous = records('plan').find((item) => item.id === id);
        if (!persist('plan', id, { id, title, day, kind: format, done: previous?.done || false })) return;
        resetPlan();
        renderPlan();
        planStatus.textContent = 'Reja saqlandi.';
      };
    }

    if (get('plan-cancel')) get('plan-cancel').onclick = resetPlan;
    if (get('compare-clear')) {
      get('compare-clear').onclick = () => {
        comparison(account).clear();
        renderCompare();
      };
    }

    function visible(items) {
      if (!filter) {
        return items.slice().sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
      }
      const query = filter.elements.search.value.trim().toLocaleLowerCase();
      const format = filter.elements.kind.value;
      const start = filter.elements.start.value;
      const end = filter.elements.end.value;
      const sort = filter.elements.order.value;
      filter.elements.end.setCustomValidity(start && end && end < start ? 'Yakun sanasi boshlanish sanasidan oldin.' : '');
      get('filter-error').textContent = filter.elements.end.validationMessage || '';
      const rows = items.filter((item) => {
        const day = dateKey(item.timestamp);
        return (!query || String(item.caption || '').toLocaleLowerCase().includes(query))
          && (!format || kind(item) === format)
          && (!start || (day && day >= start))
          && (!end || (day && day <= end));
      });
      return rows.sort((a, b) => {
        if (sort === 'like_count' || sort === 'comments_count') {
          return (b[sort] ?? -1) - (a[sort] ?? -1);
        }
        const delta = (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0);
        return sort === 'oldest' ? -delta : delta;
      });
    }

    if (filter) {
      filter.onsubmit = (event) => event.preventDefault();
      filter.oninput = () => library.update?.();
      filter.onreset = () => queueMicrotask(() => library.update?.());
    }
    const periodSel = get('period');
    if (get('profile-refresh')) get('profile-refresh').onclick = () => refreshProfile(periodSel ? periodSel.value : '7');
    if (periodSel) periodSel.onchange = (event) => refreshProfile(event.target.value);

    const exportBtn = get('export');
    if (exportBtn) {
      exportBtn.onclick = () => {
        const rows = visible(media);
        if (!rows.length) {
          note.textContent = 'Eksport qilinadigan nashr topilmadi.';
          return;
        }
        const values = [['Sana (UTC)', 'Format', 'Matn', 'Layk', 'Izoh', 'Havola']];
        rows.forEach((item) => values.push([
          dateKey(item.timestamp), kind(item), item.caption, item.like_count, item.comments_count,
          App.instagramPostLink(item.permalink, '')?.href,
        ]));
        const data = '\uFEFF' + values.map((cells) => cells.map(csvCell).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
        const link = node('a');
        link.href = url;
        link.download = 'instagram-' + dateKey(new Date()) + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        note.textContent = rows.length + ' ta nashr CSV hisobotiga yozildi.';
      };
    }

    function loadWorkspace() {
      if (plan) plan.querySelector('fieldset').disabled = !account;
      reloadSaved();
      renderPlan();
      renderCompare();
    }

    loadWorkspace();

    return {
      connect(info) {
        const next = String(info.id || info.username || '');
        if (account === next) return;
        account = next;
        if (account) {
          try { localStorage.setItem(prefix + 'account', account); } catch (_) {}
        }
        resetPlan();
        loadWorkspace();
      },
      bind(callbacks) {
        library = callbacks;
      },
      setMedia(items, next) {
        media = items;
        const scope = get('export-scope');
        if (scope) {
          scope.textContent = next
            ? media.length + ' ta nashr yuklangan. To‘liqroq hisobot uchun kutubxonada yana yuklang.'
            : media.length + ' ta nashr yuklangan.';
        }
        if (exportBtn) exportBtn.disabled = !media.length;
        reloadSaved();
      },
      mode(collection) {
        if (filter) filter.hidden = collection !== 'media';
      },
      visible
    };
  };
})();
