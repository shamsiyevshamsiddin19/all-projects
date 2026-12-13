/* Media kutubxonasi — Rasmlar / Qo'shiqlar / Videolar.
 *
 * Tuzilma: har bo'lim o'z PAPKALARIGA hamda to'g'ridan-to'g'ri bo'limga
 * qo'shilgan FAYLLARIGA ega. Har bir bo'lim tepasida (+) tugmasi bor:
 * bosilganda 2 ta tanlov chiqadi:
 *   1) Rasm qo'shish / Musiqa qo'shish / Video qo'shish
 *   2) Papka qo'shish
 *
 * Fayl ustiga bosilsa ILOVA ICHIDA ochiladi:
 *   - rasm  -> svayp/zoom qiladigan to'liq ekran ko'ruvchi;
 *   - qo'shiq -> pastda doim turuvchi mini-pleer (sahifa almashsa ham
 *     ijro davom etadi), bosilsa kattalashadi;
 *   - video -> o'z boshqaruvlari bilan to'liq ekran pleer.
 *
 * Fayllar serverda DISKKA saqlanadi (`backend_py/app/handlers/media.py`),
 * bazada faqat yo'l turadi — shuning uchun katta video ham bazani
 * shishirmaydi.
 */
(function () {
  'use strict';

  var REMOTE_ORIGIN = 'https://y.shamsiyev.uz';

  var DOCUMENT_EXTENSIONS = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.odt,.ods,.odp,.rtf';
  var SECTIONS = {
    image: {
      label: 'Rasmlar',
      one: 'Rasm',
      addLabel: 'Rasm yuklash',
      icon: 'image',
      accept: '.jpg,.jpeg,.jfif,.png,.gif,.webp,.bmp,.heic,.avif,image/*'
    },
    audio: {
      label: 'Qo\'shiqlar',
      one: 'Qo\'shiq',
      addLabel: 'Qo\'shiq yuklash',
      icon: 'headphones',
      accept: '.mp3,.ogg,.oga,.wav,.m4a,.m4b,.flac,.aac,.opus,.weba,audio/*'
    },
    video: {
      label: 'Videolar',
      one: 'Video',
      addLabel: 'Video yuklash',
      icon: 'video',
      accept: '.mp4,.webm,.mov,.m4v,.avi,.mkv,.3gp,.mpeg,.mpg,video/*'
    },
    documents: {
      label: 'Dokumentlar',
      one: 'Dokument',
      addLabel: "Dokument yuklash",
      icon: 'fileText',
      accept: DOCUMENT_EXTENSIONS
    },
    records: {
      label: 'Hujjatlar',
      one: 'Hujjat',
      addLabel: "Hujjat yuklash",
      icon: 'folder',
      accept: DOCUMENT_EXTENSIONS
    }
  };
  var SEC_ORDER = ['image', 'audio', 'video', 'documents', 'records'];

  var M = { loaded: false, loading: null, folders: [], files: [] };
  var durCache = {};
  var durQueue = [];
  var durActive = 0;

  /* Android APK va Linux Desktop ilovalar `http://127.0.0.1:<port>` lokal
     proxy orqali ochiladi; `/uploads/...` fayllar esa jonli serverda turadi. */
  function isLocalShell() {
    var h = (typeof location !== 'undefined' && location.hostname) || '';
    return h === '127.0.0.1' || h === 'localhost' || (typeof location !== 'undefined' && location.protocol === 'file:');
  }

  function mediaUrl(relPath) {
    var p = String(relPath || '').trim();
    if (!p) return '';
    if (/^(?:https?:|blob:|data:)/i.test(p)) return p;
    var clean = p.replace(/^\/+/, '');
    if (isLocalShell()) {
      var status = window.YordamchiShell && YordamchiShell.getStatus();
      if (status && status.offlineMedia) {
        var file = M.files.find(function (entry) {
          return entry.path === clean || entry.stream === clean;
        });
        if (file) return App.api + '?action=media_download&inline=1&id=' + encodeURIComponent(file.id) +
          (file.stream === clean ? '&variant=stream' : '');
      }
      return REMOTE_ORIGIN + '/' + clean;
    }
    return clean;
  }

  function load(force) {
    if (M.loaded && !force) return Promise.resolve(M);
    if (M.loading && !force) return M.loading;
    var pending = App.call('media_list', {}).then(function (j) {
      if (M.loading !== pending) return M.loading || M;
      if (!j || !Array.isArray(j.folders) || !Array.isArray(j.files)) {
        throw new Error("Media ro'yxatini olib bo'lmadi");
      }
      if (j && Array.isArray(j.folders)) M.folders = j.folders;
      if (j && Array.isArray(j.files)) M.files = j.files;
      M.loaded = true;
      M.loading = null;
      return M;
    }).catch(function (e) {
      if (M.loading === pending) M.loading = null;
      throw e;
    });
    M.loading = pending;
    return pending;
  }

  function sortFiles(arr) {
    return arr.slice().sort(function (a, b) {
      var sa = a.sort_order != null ? a.sort_order : a.id;
      var sb = b.sort_order != null ? b.sort_order : b.id;
      return sa !== sb ? sa - sb : a.id - b.id;
    });
  }

  function foldersBySection(sec) {
    return M.folders.filter(function (f) { return f.section === sec; });
  }
  function childFolders(sec, fid) {
    return M.folders.filter(function (f) {
      return f.section === sec && Number(f.parent_id || 0) === fid;
    });
  }

  function folderRoute(folder, section) {
    return folder ? { v: 'media_folder', p: { id: folder.id } }
      : { v: 'media_section', p: { s: section } };
  }

  function folderPath(folder) {
    var names = [];
    while (folder) {
      names.push(folder.name);
      folder = folder.parent_id ? folderById(folder.parent_id) : null;
    }
    return names.reverse().join(' / ');
  }

  function folderListHtml(folders) {
    return '<div class="mlib-folder-list">' + folders.map(function (folder) {
      return '<div class="mlib-folder-item"><button type="button" class="mlib-folder-open" data-act="go" data-arg=\'' +
        App.arg(folderRoute(folder)) + '\'>' +
        '<span class="mlib-folder-icon" data-icon="folder" data-icon-size="25" aria-hidden="true"></span>' +
        '<span class="mlib-folder-n">' + App.esc(folder.name) + '</span></button>' +
        '<button type="button" class="mlib-folder-menu icon-btn ghost" data-act="mediaFolderMenu" data-arg=\'' +
        App.arg({ id: folder.id }) + '\' aria-label="Boshqarish: ' + App.esc(folder.name) + '">' +
        '<span data-icon="moreH" data-icon-size="16"></span></button></div>';
    }).join('') + '</div>';
  }

  function filesByFolder(fid) {
    return sortFiles(M.files.filter(function (f) { return Number(f.folder_id || 0) === Number(fid); }));
  }
  function rootFilesBySection(sec) {
    return sortFiles(M.files.filter(function (f) {
      return f.section === sec && (!f.folder_id || Number(f.folder_id) === 0);
    }));
  }
  function folderById(fid) {
    fid = Number(fid) || 0;
    return M.folders.filter(function (f) { return Number(f.id) === fid; })[0] || null;
  }
  function fileById(id) {
    id = Number(id) || 0;
    return M.files.filter(function (f) { return Number(f.id) === id; })[0] || null;
  }

  function showProgress(container, label, percent) {
    var status = container.querySelector('.mlib-loading');
    if (!status) {
      status = document.createElement('div');
      status.className = 'mlib-loading';
      status.innerHTML = '<span role="status"></span><progress max="100"></progress>';
      container.appendChild(status);
    }
    status.hidden = !label;
    var bar = status.lastElementChild;
    bar.hidden = label === 'Media ochilmadi';
    status.firstElementChild.textContent = label && percent != null ? label + ' ' + percent + '%' : label;
    bar.setAttribute('aria-label', label || 'Yuklanish');
    if (percent == null) bar.removeAttribute('value');
    else bar.value = percent;
  }

  /* Ovoz va videoni oqim sifatida ijro etamiz. Foiz brauzer buferidan olinadi. */
  function trackPlayback(media, update) {
    var waiting = false;
    function paint() {
      var duration = media.duration;
      var buffered = media.buffered;
      var total = 0;
      for (var i = 0; i < buffered.length; i++) total += buffered.end(i) - buffered.start(i);
      var percent = isFinite(duration) && duration > 0
        ? Math.min(100, Math.floor(total / duration * 100)) : null;
      if (waiting) update('Yuklanmoqda…', percent);
    }
    ['loadstart', 'waiting', 'seeking', 'stalled'].forEach(function (event) {
      media.addEventListener(event, function () {
        if (!media.getAttribute('src') || (event === 'stalled' && media.readyState >= 3)) return;
        waiting = true;
        paint();
      });
    });
    ['progress', 'loadedmetadata', 'durationchange'].forEach(function (event) {
      media.addEventListener(event, paint);
    });
    ['playing', 'canplay', 'emptied', 'error'].forEach(function (event) {
      media.addEventListener(event, function () {
        waiting = false;
        update(event === 'error' ? 'Media ochilmadi' : '');
      });
    });
    return function () { waiting = true; update('Yuklanmoqda…', 0); };
  }

  function fmtSize(n) {
    n = n || 0;
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  }
  function fmtTime(sec) {
    if (!isFinite(sec)) return '--:--';
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }

  /* Audio davomiyligini navbat bilan (2 tadan) o'qiymiz — 30 ta qo'shiq
     birdaniga 30 ta HTTP ulanish ochib tarmoqni to'sib qo'ymasligi uchun. */
  function pumpDurQueue() {
    while (durActive < 2 && durQueue.length) {
      (function (item) {
        if (durCache[item.id]) {
          if (item.el) item.el.textContent = durCache[item.id];
          return;
        }
        durActive++;
        var probe = new Audio();
        var done = false;
        var finish = function (txt) {
          if (done) return;
          done = true;
          durActive = Math.max(0, durActive - 1);
          if (txt) {
            durCache[item.id] = txt;
            document.querySelectorAll('[data-dur="' + item.id + '"]').forEach(function (n) {
              n.textContent = txt;
            });
          }
          try { probe.removeAttribute('src'); probe.load(); } catch (e) {}
          pumpDurQueue();
        };
        var t = setTimeout(function () { finish(''); }, 8000);
        probe.preload = 'metadata';
        probe.onloadedmetadata = function () {
          clearTimeout(t);
          finish(isFinite(probe.duration) && probe.duration > 0 ? fmtTime(probe.duration) : '');
        };
        probe.onerror = function () { clearTimeout(t); finish(''); };
        probe.src = mediaUrl(item.path);
      })(durQueue.shift());
    }
  }

  function probeAudioDurations(box, files) {
    files.forEach(function (fi) {
      var el = box.querySelector('[data-dur="' + fi.id + '"]');
      if (!el) return;
      if (durCache[fi.id]) {
        el.textContent = durCache[fi.id];
        return;
      }
      if (!durQueue.some(function (q) { return q.id === fi.id; })) {
        durQueue.push({ id: fi.id, path: fi.path, el: el });
      }
    });
    pumpDurQueue();
  }

  /* ========================================================
     1-DARAJA: uchta bo'lim (Rasmlar / Qo'shiqlar / Videolar)
     ======================================================== */

  App.view('media', {
    nav: 'media',
    render: function (page) {
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'{"v":"home"}\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>Media</h1></div>' +
        '<div id="mlib-top" class="mlib-sec-grid"></div>';
      App.icons(page);
      paintTop();
      load(true).then(paintTop).catch(function (e) { if (!M.loaded) App.toast('⚠️ ' + e.message); });
    }
  });

  function paintTop() {
    var box = App.el('mlib-top'); if (!box) return;
    box.innerHTML = SEC_ORDER.map(function (sec) {
      var meta = SECTIONS[sec];
      var folders = foldersBySection(sec);
      var fileCount = M.files.filter(function (f) { return f.section === sec; }).length;
      return '<button class="mlib-sec-card" data-act="go" data-arg=\'' + App.arg({ v: 'media_section', p: { s: sec } }) + '\'>' +
        '<span class="mlib-sec-ic" data-icon="' + meta.icon + '" data-icon-size="26"></span>' +
        '<span class="mlib-sec-n">' + App.esc(meta.label) + '</span>' +
        '<span class="mlib-sec-sub">' + folders.length + ' ta papka · ' + fileCount + ' ta fayl</span>' +
        '</button>';
    }).join('') + '<button class="mlib-sec-card" data-act="go" data-arg=\'' +
      App.arg({v: 'media_links'}) + '\'><span class="mlib-sec-ic" data-icon="globe" data-icon-size="26"></span>' +
      '<span class="mlib-sec-n">Linklar</span><span class="mlib-sec-sub">' +
      readLinks().length + ' ta havola</span></button>';
    App.icons(box);
  }

  /* ========================================================
     2-DARAJA: bitta bo'lim (papkalar + to'g'ridan-to'g'ri fayllar)
     Tepadagi (+) bosilganda 2 ta tanlov beradi:
       1) Rasm / Musiqa / Video qo'shish
       2) Papka qo'shish
     ======================================================== */

  function linkStorageKey(collection) {
    return collection === 'archive' ? 'arxiv_links_v1' : 'media_links_v1';
  }

  function linkUrl(raw) {
    var value = String(raw || '').trim();
    if (!value || value.length > 8192 || /[\u0000-\u001f\u007f]/.test(value)) return null;
    if (/^\/\//.test(value)) value = 'https:' + value;
    else if (!/^[a-z][a-z\d+.-]*:/i.test(value) || /^[^/:]+:\d+(?:[/?#]|$)/.test(value)) {
      value = 'https://' + value;
    }
    try {
      var url = new URL(value);
      return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url : null;
    } catch (_) { return null; }
  }

  function showLinkAddress(url) {
    var sheet = App.sheet('<label class="field"><span>Havola manzili</span>' +
      '<input class="input" readonly value="' + App.esc(url.href) + '"></label>',
      {title: 'Brauzerda ochish uchun nusxalang'});
    if (sheet) {
      var input = sheet.querySelector('input');
      input.focus();
      input.select();
    }
  }

  App.openSavedLink = function (raw, event) {
    var url = linkUrl(raw);
    if (!url) {
      if (event) event.preventDefault();
      App.toast('Manzil noto‘g‘ri. HTTPS havolasini tekshiring.');
      return;
    }
    var shell = window.YordamchiShell;
    if (isLocalShell() && (shell && shell.platform === 'android' || window.YordamchiBridge)) {
      if (event) event.preventDefault();
      var status = shell && shell.getStatus();
      var version = String(status && status.shellVersion || '').split('.').map(Number);
      var supported = window.YordamchiOpenLink || version[0] > 2 ||
        version[0] === 2 && (version[1] > 0 || version[1] === 0 && version[2] >= 28);
      if (supported && window.YordamchiBridge) {
        try {
          window.YordamchiBridge.postMessage(JSON.stringify({cmd: 'openMediaLink', url: url.href}));
          return;
        } catch (_) {}
      }
      showLinkAddress(url);
      return;
    }
    if (!event) window.open(url.href, '_blank', 'noopener,noreferrer');
  };

  function readLinks(collection) {
    try {
      var items = JSON.parse(localStorage.getItem(linkStorageKey(collection)) || '[]');
      return Array.isArray(items) ? items.filter(function (item) {
        return item && typeof item.id === 'string' && typeof item.title === 'string' && linkUrl(item.url);
      }) : [];
    } catch (_) { return []; }
  }

  function writeLinks(items, collection) {
    try {
      localStorage.setItem(linkStorageKey(collection), JSON.stringify(items));
      return true;
    } catch (_) {
      App.toast('Havolani saqlab bo‘lmadi. Qurilma xotirasini tekshiring.');
      return false;
    }
  }

  App.actions.mediaLinkEdit = function (args) {
    var collection = args && args.collection;
    var existing = readLinks(collection).find(function (item) { return args && item.id === args.id; });
    var sheet = App.sheet('<form id="media-link-form">' +
      '<label class="field"><span>Nomi</span><input class="input" name="linkTitle" maxlength="120" value="' +
      App.esc(existing ? existing.title : '') + '"></label>' +
      '<label class="field"><span>Havola</span><input class="input" name="linkAddress" inputmode="url" maxlength="8192" required ' +
      'autocapitalize="none" spellcheck="false" placeholder="https://example.com" value="' +
      App.esc(existing ? existing.url : '') + '"></label>' +
      '<p class="muted" role="alert" hidden></p><button type="submit" class="btn">Saqlash</button></form>',
      {title: existing ? 'Havolani tahrirlash' : 'Havola qo‘shish'});
    if (!sheet) return;
    var form = sheet.querySelector('#media-link-form');
    var address = form.elements.namedItem('linkAddress');
    var feedback = form.querySelector('[role="alert"]');
    address.addEventListener('input', function () {
      feedback.hidden = true;
      address.removeAttribute('aria-invalid');
    });
    form.onsubmit = function (event) {
      event.preventDefault();
      var url = linkUrl(address.value);
      if (!url) {
        feedback.textContent = 'HTTPS havolasini to‘liq kiriting, masalan https://example.com.';
        feedback.hidden = false;
        address.setAttribute('aria-invalid', 'true');
        address.focus();
        return;
      }
      var item = {id: existing ? existing.id : App._uuid(),
        title: form.elements.namedItem('linkTitle').value.trim() || url.hostname, url: url.href};
      var items = readLinks(collection);
      var updated = existing ? items.map(function (link) { return link.id === existing.id ? item : link; }) :
        [item].concat(items);
      if (writeLinks(updated, collection)) {
        App.closeSheet();
        App.reload();
      }
    };
  };

  App.actions.mediaLinkDelete = function (args) {
    App.confirm('Havola ro‘yxatdan o‘chirilsinmi?', function () {
      var items = readLinks(args.collection).filter(function (item) { return item.id !== args.id; });
      if (writeLinks(items, args.collection)) App.reload();
    }, args.collection === 'archive' ? { danger: true, yes: 'O‘chirish' } : undefined);
  };

  App.renderSavedLinks = function (container, search, collection) {
    var query = String(search || '').trim().toLowerCase();
    var items = readLinks(collection).filter(function (item) {
      return !query || (item.title + ' ' + item.url).toLowerCase().includes(query);
    });
    container.innerHTML = items.length ? '<div class="chat-list">' + items.map(function (item) {
      var url = linkUrl(item.url);
      var arg = App.arg({id: item.id, collection: collection});
      var archived = collection === 'archive';
      var actions = archived ? App.learnHold('arxivLinkMenu', {
        id: item.id, url: url.href, title: item.title
      }) : '';
      return '<div class="chat-item"><a class="chat-row" href="' + App.esc(url.href) +
        '" target="_blank" rel="noopener noreferrer" data-media-link style="text-decoration:none;color:inherit"' + actions + '>' +
        '<span class="chat-av"><span data-icon="globe" data-icon-size="20"></span></span>' +
        '<span class="chat-main"><span class="chat-title">' + App.esc(item.title) +
        '</span><span class="chat-sub">' + App.esc(url.hostname) + '</span></span></a>' +
        (archived ?
        '<button type="button" class="icon-btn ghost" aria-label="Havolani nusxalash" title="Havolani nusxalash" ' +
        'data-act="arxivCopyAddress" data-arg=\'' + App.arg({url: url.href}) +
        '\'><span data-icon="copy" data-icon-size="17"></span></button>' :
        '<button type="button" class="icon-btn ghost" aria-label="Tahrirlash" data-act="mediaLinkEdit" data-arg=\'' + arg +
        '\'><span data-icon="edit" data-icon-size="17"></span></button>' +
        '<button type="button" class="icon-btn ghost" aria-label="O‘chirish" data-act="mediaLinkDelete" data-arg=\'' + arg +
        '\'><span data-icon="trash" data-icon-size="17"></span></button>') + '</div>';
    }).join('') + '</div>' : App.empty({icon: 'globe', title: query ? 'Havola topilmadi' : 'Havolalar hali yo‘q'});
    container.querySelectorAll('[data-media-link]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        App.openSavedLink(link.href, event);
      });
    });
    App.icons(container);
  };

  App.view('media_links', {
    nav: 'media',
    render: function (page) {
      page.innerHTML = '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button type="button" class="icon-btn ghost" aria-label="Ortga" data-act="go" data-arg=\'{"v":"media"}\'>' +
        '<span data-icon="arrowLeft" data-icon-size="20"></span></button><h1>Linklar</h1>' +
        '<button type="button" class="btn sm" data-act="mediaLinkEdit" data-arg=\'{}\' style="margin-left:auto">+ Havola</button></div>' + '<div id="media-link-list"></div>';
      App.renderSavedLinks(page.querySelector('#media-link-list'));
    }
  });

  App.view('media_section', {
    nav: 'media',
    render: function (page, params) {
      var sec = SECTIONS[params.s] ? params.s : 'image';
      var meta = SECTIONS[sec];
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'{"v":"media"}\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>' + App.esc(meta.label) + '</h1>' +
        '<button class="icon-btn ghost" style="margin-left:auto" data-act="mediaSectionPlus" data-arg=\'' + App.arg({ s: sec }) + '\' aria-label="Qo\'shish">' +
        '<span data-icon="plus" data-icon-size="20"></span></button>' +
        '<input type="file" id="mlib-sec-file-input" hidden multiple accept="' + meta.accept + '">' +
        '</div>' +
        '<div id="mlib-section-body"></div>';
      App.icons(page);
      if (M.loaded) paintSection(sec);
      var body = App.el('mlib-section-body');
      load(true).then(function () {
        if (App.el('mlib-section-body') === body) paintSection(sec);
      })
        .catch(function (e) { if (!M.loaded) App.toast('⚠️ ' + e.message); });
    }
  });

  function paintSection(sec) {
    var box = App.el('mlib-section-body'); if (!box) return;
    var meta = SECTIONS[sec];
    var folders = childFolders(sec, 0);
    var rootFiles = rootFilesBySection(sec);

    if (!folders.length && !rootFiles.length) {
      box.innerHTML = App.empty({
        icon: meta.icon,
        title: meta.label + ' bo\'sh',
        text: 'Yuqoridagi (+) tugmasi orqali ' + meta.one.toLowerCase() + ' yoki yangi papka qo\'shing.'
      });
      App.icons(box);
      return;
    }

    var html = '';
    if (folders.length) {
      if (rootFiles.length) html += '<div class="mlib-subhead">Papkalar (' + folders.length + ')</div>';
      html += folderListHtml(folders);
    }

    if (rootFiles.length) {
      if (folders.length) html += '<div class="mlib-subhead">' + App.esc(meta.label) + ' (' + rootFiles.length + ')</div>';
      html += '<div class="mlib-file-grid mlib-file-grid-' + (isDocumentSection(sec) ? 'audio' : sec) + '">' +
        rootFiles.map(function (fi, i) { return fileTileHtml(fi, i, sec, 0); }).join('') +
        '</div>';
    }

    box.innerHTML = html;
    App.icons(box);
    if (sec === 'audio' && rootFiles.length) probeAudioDurations(box, rootFiles);
  }

  /* Bo'lim ichidagi tepadagi (+) tugmasi: 2 ta tanlov oynasi */
  App.actions.mediaSectionPlus = function (a) {
    var folder = a.id ? folderById(a.id) : null;
    if (a.id && !folder) return;
    var sec = folder ? folder.section : a.s;
    if (!SECTIONS[sec]) return;
    var meta = SECTIONS[sec];
    var html =
      '<button class="list-row" data-act="mediaSectionAddFile" data-arg=\'' + App.arg({ s: sec, id: a.id }) + '\'>' +
      '<span class="li-ic" data-icon="' + meta.icon + '" data-icon-size="16"></span>' +
      '<div class="li-main"><div class="li-title">' + App.esc(meta.addLabel) + '</div>' +
      '<div class="li-sub">Qurilmadan ' + App.esc(meta.one.toLowerCase()) + ' tanlab yuklash</div></div></button>' +
      '<button class="list-row" data-act="mediaAddFolder" data-arg=\'' + App.arg({ s: sec, id: a.id }) + '\'>' +
      '<span class="li-ic" data-icon="folderPlus" data-icon-size="16"></span>' +
      '<div class="li-main"><div class="li-title">Papka qo\'shish</div>' +
      '<div class="li-sub">' + App.esc(folder ? folder.name : meta.label) + ' ichida yangi papka ochish</div></div></button>';
    var sh = App.sheet(html, { title: (folder ? folder.name : meta.label) + ' — qo\'shish' });
    App.icons(sh);
  };

  App.actions.mediaSectionAddFile = function (a) {
    var folder = a.id ? folderById(a.id) : null;
    if (a.id && !folder) return;
    var sec = folder ? folder.section : a.s;
    if (!SECTIONS[sec]) return;
    App.closeSheet();
    var input = App.el(folder ? 'mlib-file-input' : 'mlib-sec-file-input');
    if (!input) return;
    triggerFileInput(input, { folder_id: folder ? folder.id : 0, section: sec });
  };

  App.actions.mediaAddFolder = function (a) {
    var folder = a.id ? folderById(a.id) : null;
    if (a.id && !folder) return;
    var sec = folder ? folder.section : a.s;
    if (!SECTIONS[sec]) return;
    App.closeSheet();
    App.prompt({ title: (folder ? folder.name : SECTIONS[sec].label) + ' — yangi papka', label: 'Papka nomi' }, function (name) {
      App.call('media_add_folder', { section: sec, name: name, parent_id: folder ? folder.id : null }).then(function (result) {
        var id = Number(result.id);
        if (id > 0 && !folderById(id)) M.folders.push({ id: id, section: sec, name: name, parent_id: folder ? folder.id : null });
        if (folder && App.currentView() === 'media_folder' &&
            Number(App.state._lastParams.id) === Number(folder.id)) paintFiles(folder.id);
        if (App.currentView() === 'media_section' && App.state._lastParams.s === sec) paintSection(sec);
        App.toast("✅ Papka qo'shildi");
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    });
  };

  App.actions.mediaFolderMenu = function (a) {
    var f = folderById(a.id); if (!f) return;
    var html =
      '<button class="list-row" data-act="mediaRenameFolder" data-arg=\'' + App.arg({ id: f.id, name: f.name }) + '\'>' +
      '<span class="li-ic" data-icon="edit" data-icon-size="15"></span><div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      '<button class="list-row" data-act="mediaDeleteFolder" data-arg=\'' + App.arg({ id: f.id, name: f.name }) + '\' style="color:var(--danger)">' +
      '<span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="trash" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title" style="color:var(--danger)">Papkani o\'chirish</div></div></button>';
    var sh = App.sheet(html, { title: f.name });
    App.icons(sh);
  };

  App.actions.mediaRenameFolder = function (a) {
    App.closeSheet();
    App.prompt({ title: 'Nomini o\'zgartirish', label: 'Papka nomi', value: a.name }, function (name) {
      App.call('media_rename_folder', { id: a.id, name: name }).then(function () {
        return load(true);
      }).then(function () { App.toast('✅ Saqlandi'); App.reload(); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    });
  };

  App.actions.mediaDeleteFolder = function (a) {
    App.closeSheet();
    if (M.folders.some(function (f) { return Number(f.parent_id) === Number(a.id); })) {
      App.toast("Avval ichki papkalarni o'chiring.");
      return;
    }
    var folderFiles = filesByFolder(a.id);
    var n = folderFiles.length;
    App.confirm(
      '"' + a.name + '" papkasi' + (n ? ' va undagi ' + n + ' ta fayl' : '') + ' butunlay o\'chiriladi.',
      function () {
        folderFiles.forEach(function (fi) {
          AudioPlayer.onFileRemoved(fi.id);
          ImageViewer.onFileRemoved(fi.id);
          VideoPlayer.onFileRemoved(fi.id);
        });
        App.call('media_delete_folder', { id: a.id }).then(function () {
          return load(true);
        }).then(function () { App.toast('O\'chirildi'); App.reload(); })
          .catch(function (e) { App.toast('⚠️ ' + e.message); });
      }, { danger: true, yes: 'O\'chirish' }
    );
  };

  /* ========================================================
     3-DARAJA: bitta papkaning fayllari
     ======================================================== */

  App.view('media_folder', {
    nav: 'media',
    render: function (page, params) {
      var fid = +(params.id) || 0;
      var f = folderById(fid);
      var sec = f ? f.section : 'image';
      var meta = SECTIONS[sec];
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" id="mlib-fback" data-act="go" data-arg=\'' + App.arg(folderRoute(f && folderById(f.parent_id), sec)) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1 id="mlib-fname">' + App.esc(f ? f.name : '…') + '</h1>' +
        '<button class="icon-btn ghost" style="margin-left:auto" data-act="mediaSectionPlus" data-arg=\'' + App.arg({ id: fid }) + '\' aria-label="Qo\'shish">' +
        '<span data-icon="plus" data-icon-size="20"></span></button>' +
        '<input type="file" id="mlib-file-input" hidden multiple accept="' + meta.accept + '">' +
        '</div>' +
        '<div id="mlib-files"></div>';
      App.icons(page);
      var body = App.el('mlib-files');
      if (f) paintFiles(fid);
      else showProgress(body, "Papka yuklanmoqda…");
      load(true).then(function () {
        if (App.el('mlib-files') !== body) return;
        var ff = folderById(fid);
        if (!ff) {
          body.innerHTML = App.empty({ icon: 'folder', title: 'Papka topilmadi' });
          App.icons(body);
          return;
        }
        var fnameEl = App.el('mlib-fname');
        if (fnameEl) fnameEl.textContent = ff.name;
        /* Sahifa to'g'ridan-to'g'ri `#/media_folder?id=...` da yangilangan bo'lsa,
           dastlab `f` null bo'lgani uchun orqaga tugmasi va `accept` atributini
           haqiqiy bo'limga moslab yangilaymiz. */
        var backEl = App.el('mlib-fback');
        if (backEl) backEl.setAttribute('data-arg', JSON.stringify(folderRoute(folderById(ff.parent_id), ff.section)));
        var inpEl = App.el('mlib-file-input');
        if (inpEl && SECTIONS[ff.section]) inpEl.setAttribute('accept', SECTIONS[ff.section].accept);
        paintFiles(fid);
      }).catch(function () {
        if (App.el('mlib-files') !== body || f) return;
        body.innerHTML = '<button type="button" class="btn sec" data-act="mediaFolderRetry">Papka yuklanmadi · Qayta urinish</button>';
      });
    }
  });

  App.actions.mediaFolderRetry = function () { App.reload(); };

  function paintFiles(fid) {
    var box = App.el('mlib-files'); if (!box) return;
    var f = folderById(fid);
    var sec = f ? f.section : 'image';
    var meta = SECTIONS[sec];
    var files = filesByFolder(fid);
    var folders = childFolders(sec, Number(fid));
    if (!files.length && !folders.length) {
      box.className = '';
      box.innerHTML = App.empty({
        icon: meta.icon,
        title: 'Papka bo\'sh',
        text: 'Yuqoridagi (+) tugmasi bilan ' + meta.one.toLowerCase() + ' yoki yangi papka qo\'shing.'
      });
      App.icons(box);
      return;
    }
    box.innerHTML = (folders.length ? folderListHtml(folders) : '') + (files.length ?
      (folders.length ? '<div class="mlib-subhead">Fayllar</div>' : '') +
      '<div class="mlib-file-grid mlib-file-grid-' + (isDocumentSection(sec) ? 'audio' : sec) + '">' +
      files.map(function (fi, i) { return fileTileHtml(fi, i, sec, fid); }).join('') + '</div>' : '');
    App.icons(box);

    if (sec === 'audio') probeAudioDurations(box, files);
  }

  function isDocumentSection(sec) { return sec === 'documents' || sec === 'records'; }

  function mediaDownloadUrl(fileId) {
    return App.api + '?action=media_download&id=' + encodeURIComponent(fileId);
  }

  function artworkHtml(file, icon, size) {
    return '<span data-icon="' + icon + '" data-icon-size="' + size + '" aria-hidden="true"></span>' +
      (file && file.preview ? '<img src="' + App.esc(mediaUrl(file.preview)) +
        '" loading="lazy" decoding="async" alt="">' : '');
  }

  function fileTileHtml(fi, i, sec, fid) {
    var src = mediaUrl(fi.path);
    var menuTag = sec === 'video' ? 'button' : 'span';
    var menuBtn = '<' + menuTag + (menuTag === 'button' ? ' type="button"' : '') +
      ' class="mlib-tile-menu" data-act="mediaFileMenu" data-arg=\'' + App.arg({ id: fi.id }) +
      '\' aria-label="Boshqarish"><span data-icon="moreH" data-icon-size="14"></span></' + menuTag + '>';
    var openArg = App.arg({ fid: fid || 0, s: sec, i: i });
    if (sec === 'image') {
      return '<button class="mlib-tile mlib-tile-image" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
        '<img src="' + App.esc(src) + '" alt="' + App.esc(fi.name || '') + '" loading="lazy">' + menuBtn + '</button>';
    }
    if (sec === 'video') {
      return '<div class="mlib-video-entry"><button type="button" class="mlib-tile mlib-tile-video" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
        '<span class="mlib-video-preview">' + artworkHtml(fi, 'video', 32) +
        '<span class="mlib-tile-play" data-icon="play" data-icon-size="18"></span></span>' +
        '<span class="mlib-tile-name">' + App.esc(fi.name) + '</span>' +
        '<span class="mlib-video-meta">' + App.esc((fi.ext || '').toUpperCase()) + ' · ' + fmtSize(fi.size) + '</span>' +
        '</button>' + menuBtn + '</div>';
    }
    if (isDocumentSection(sec)) {
      return '<button type="button" class="mlib-tile mlib-tile-audio" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
        '<span class="mlib-tile-ic" data-icon="fileText" data-icon-size="20"></span>' +
        '<span class="mlib-tile-name">' + App.esc(fi.name) + '</span>' +
        '<span class="mlib-tile-dur">' + fmtSize(fi.size) + '</span>' + menuBtn + '</button>';
    }
    var isPlaying = AudioPlayer.currentId() === fi.id;
    var durText = durCache[fi.id] || '··';
    return '<button class="mlib-tile mlib-tile-audio' + (isPlaying ? ' playing' : '') + '" data-audio-id="' + fi.id + '" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
      '<span class="mlib-audio-art">' + artworkHtml(fi, 'headphones', 19) + '</span>' +
      '<span class="mlib-tile-name">' + App.esc(fi.name) + '</span>' +
      '<span class="mlib-tile-dur" data-dur="' + fi.id + '">' + durText + '</span>' + menuBtn + '</button>';
  }

  function triggerFileInput(input, target) {
    input.value = '';
    input.onchange = function () {
      var files = input.files;
      if (!files || !files.length) return;
      var fd = new FormData();
      if (target.folder_id && Number(target.folder_id) > 0) {
        fd.append('folder_id', String(target.folder_id));
      } else {
        fd.append('folder_id', '0');
        fd.append('section', target.section || 'image');
      }
      Array.prototype.forEach.call(files, function (f) { fd.append('files', f); });
      var label = files.length > 1 ? (files.length + ' ta fayl') : files[0].name;
      App.callForm('media_upload', fd, { label: label, timeout: 300000 }).then(function (res) {
        if (res.errors && res.errors.length) App.toast('⚠️ ' + res.errors.join('; '));
        else App.toast('✅ Yuklandi (' + (res.count || 0) + ')');
        return load(true);
      }).then(function () { App.reload(); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    };
    input.click();
  }

  App.actions.mediaFileMenu = function (a) {
    var fi = fileById(a.id); if (!fi) return;
    var curFid = Number(fi.folder_id || 0);
    var others = foldersBySection(fi.section).filter(function (f) { return Number(f.id) !== curFid; });
    var canMoveToRoot = curFid > 0;
    var canMove = others.length > 0 || canMoveToRoot;
    var html =
      '<button class="list-row" data-act="mediaRenameFile" data-arg=\'' + App.arg({ id: fi.id, name: fi.name }) + '\'>' +
      '<span class="li-ic" data-icon="edit" data-icon-size="15"></span><div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      (canMove
        ? '<button class="list-row" data-act="mediaMovePick" data-arg=\'' + App.arg({ id: fi.id }) + '\'>' +
          '<span class="li-ic" data-icon="folder" data-icon-size="15"></span><div class="li-main"><div class="li-title">' +
          (curFid > 0 ? 'Boshqa joyga ko\'chirish' : 'Papkaga joylash') + '</div></div></button>'
        : '') +
      '<button class="list-row" data-act="mediaDownload" data-arg=\'' + App.arg({ id: fi.id }) + '\'>' +
      '<span class="li-ic" data-icon="download" data-icon-size="15"></span><div class="li-main"><div class="li-title">Yuklab olish</div>' +
      (fi.size ? '<div class="li-sub">' + fmtSize(fi.size) + '</div>' : '') + '</div></button>' +
      '<button class="list-row" data-act="mediaDeleteFile" data-arg=\'' + App.arg({ id: fi.id, name: fi.name }) + '\' style="color:var(--danger)">' +
      '<span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="trash" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title" style="color:var(--danger)">O\'chirish</div></div></button>';
    var sh = App.sheet(html, { title: fi.name });
    App.icons(sh);
  };

  App.actions.mediaRenameFile = function (a) {
    App.closeSheet();
    App.prompt({ title: 'Nomini o\'zgartirish', label: 'Fayl nomi', value: a.name }, function (name) {
      App.call('media_rename_file', { id: a.id, name: name }).then(function () {
        AudioPlayer.onFileRenamed(a.id, name);
        ImageViewer.onFileRenamed(a.id, name);
        VideoPlayer.onFileRenamed(a.id, name);
        return load(true);
      }).then(function () { App.toast('✅ Saqlandi'); App.reload(); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    });
  };

  App.actions.mediaMovePick = function (a) {
    var fi = fileById(a.id); if (!fi) return;
    App.closeSheet();
    var curFid = Number(fi.folder_id || 0);
    var others = foldersBySection(fi.section).filter(function (f) { return Number(f.id) !== curFid; });
    var meta = SECTIONS[fi.section] || SECTIONS.image;
    var html = '';
    if (curFid > 0) {
      html += '<button class="list-row" data-act="mediaMoveTo" data-arg=\'' + App.arg({ id: fi.id, folder_id: 0 }) + '\'>' +
        '<span class="li-ic" data-icon="' + meta.icon + '" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">' + App.esc(meta.label) + ' (papkadan tashqariga)</div></div></button>';
    }
    html += others.map(function (f) {
      return '<button class="list-row" data-act="mediaMoveTo" data-arg=\'' + App.arg({ id: fi.id, folder_id: f.id }) + '\'>' +
        '<span class="li-ic" data-icon="folder" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">' + App.esc(folderPath(f)) + '</div></div></button>';
    }).join('');
    var sh = App.sheet(html, { title: 'Qayerga ko\'chirilsin?' });
    App.icons(sh);
  };

  App.actions.mediaMoveTo = function (a) {
    App.closeSheet();
    App.call('media_move_file', { id: a.id, folder_id: a.folder_id || 0 }).then(function () {
      ImageViewer.onFileRemoved(a.id);
      VideoPlayer.onFileRemoved(a.id);
      return load(true);
    }).then(function () { App.toast('✅ Ko\'chirildi'); App.reload(); })
      .catch(function (e) { App.toast('⚠️ ' + e.message); });
  };

  App.actions.mediaDownload = function (a) {
    App.closeSheet();
    var fi = fileById(a.id); if (!fi) return;
    if (window.YordamchiBridge && window.YordamchiMediaDownload) {
      window.YordamchiBridge.postMessage(JSON.stringify({ cmd: 'mediaDownload', id: fi.id, name: fi.name }));
      return;
    }
    if (isDocumentSection(fi.section)) {
      var link = document.createElement('a');
      link.href = mediaDownloadUrl(fi.id);
      link.download = fi.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    var url = mediaUrl(fi.path);
    var fileName = String(fi.name || 'media').replace(/[\\/:*?"<>|]/g, '_');
    App.toast('Yuklab olinmoqda…');
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.blob();
    }).then(function (blob) {
      var bUrl = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = bUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(bUrl); }, 4000);
    }).catch(function () {
      /* Fallback: to'g'ridan-to'g'ri server endpointi yangi oynada */
      var direct = isLocalShell()
        ? url
        : (App.api + '?action=media_download&id=' + encodeURIComponent(fi.id));
      var link = document.createElement('a');
      link.href = direct;
      link.download = fileName;
      link.target = '_blank';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
    });
  };

  App.actions.mediaDeleteFile = function (a) {
    App.closeSheet();
    App.confirm('"' + a.name + '" o\'chirilsinmi?', function () {
      AudioPlayer.stopIfPlaying(a.id);
      AudioPlayer.onFileRemoved(a.id);
      ImageViewer.onFileRemoved(a.id);
      VideoPlayer.onFileRemoved(a.id);
      App.call('media_delete_file', { id: a.id }).then(function () {
        return load(true);
      }).then(function () { App.toast('O\'chirildi'); App.reload(); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    }, { danger: true, yes: 'O\'chirish' });
  };

  /* ========================================================
     OCHISH: bo'limga qarab mos pleer ishga tushadi
     ======================================================== */

  App.actions.mediaOpen = function (a) {
    var fid = +(a && a.fid) || 0;
    var list, sec;
    if (fid > 0) {
      var folder = folderById(fid);
      list = filesByFolder(fid);
      sec = folder ? folder.section : (list[0] && list[0].section);
    } else {
      sec = SECTIONS[a && a.s] ? a.s : 'image';
      list = rootFilesBySection(sec);
    }
    if (!list || !list.length) return;
    var i = +(a && a.i) || 0;
    if (sec === 'image') ImageViewer.open(list, i);
    else if (sec === 'video') VideoPlayer.open(list, i);
    else if (sec === 'audio') AudioPlayer.open(list, i);
    else if (isDocumentSection(sec) && list[i]) App.actions.mediaDownload({ id: list[i].id });
  };

  /* ========================================================
     RASM KO'RUVCHI — to'liq ekran, svayp, pinch-zoom, qo'sh-bosib zoom
     ======================================================== */

  var ImageViewer = (function () {
    var root = null, list = [], idx = 0;
    var scale = 1, panX = 0, panY = 0;
    var pinch = null; // {d0, scale0}
    var dragStart = null;
    var mouseDrag = null;
    var pushedHistory = false;

    function build() {
      root = document.createElement('div');
      root.className = 'mlib-iv';
      root.innerHTML =
        '<div class="mlib-iv-top">' +
        '<button class="icon-btn ghost" id="mlib-iv-close" aria-label="Yopish"><span data-icon="x" data-icon-size="20"></span></button>' +
        '<span class="mlib-iv-count" id="mlib-iv-count"></span>' +
        '<button class="icon-btn ghost" id="mlib-iv-menu" aria-label="Boshqarish"><span data-icon="moreH" data-icon-size="20"></span></button>' +
        '</div>' +
        '<div class="mlib-iv-stage" id="mlib-iv-stage"><img id="mlib-iv-img" alt=""></div>';
      document.body.appendChild(root);
      App.icons(root);
      root.querySelector('#mlib-iv-close').onclick = function () { close(false); };
      root.querySelector('#mlib-iv-menu').onclick = function () {
        if (!list[idx]) return;
        var fileId = list[idx].id;
        if (document.fullscreenElement === root) {
          document.exitFullscreen().then(function () { App.actions.mediaFileMenu({ id: fileId }); });
        } else App.actions.mediaFileMenu({ id: fileId });
      };
      var stage = root.querySelector('#mlib-iv-stage');
      stage.addEventListener('touchstart', onTouchStart, { passive: false });
      stage.addEventListener('touchmove', onTouchMove, { passive: false });
      stage.addEventListener('touchend', onTouchEnd, { passive: true });
      stage.addEventListener('dblclick', onDbl);
      stage.addEventListener('wheel', onWheel, { passive: false });
      stage.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      document.addEventListener('keydown', onKey);
      window.addEventListener('popstate', onPopState);
    }

    var imageRequest = null;
    var imageObjectUrl = '';

    function clearImageRequest() {
      if (imageRequest) imageRequest.abort();
      imageRequest = null;
      if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
      imageObjectUrl = '';
    }

    function paint() {
      if (!root || !list.length) return;
      idx = Math.max(0, Math.min(idx, list.length - 1));
      var fi = list[idx];
      root.querySelector('#mlib-iv-count').textContent = (idx + 1) + ' / ' + list.length + (fi.name ? ' · ' + fi.name : '');
      var img = root.querySelector('#mlib-iv-img');
      clearImageRequest();
      img.removeAttribute('src');
      var src = mediaUrl(fi.path);
      showProgress(root, 'Yuklanmoqda…', 0);
      img.onload = function () { if (root) showProgress(root, ''); };
      img.onerror = function () { if (root) showProgress(root, 'Media ochilmadi'); };
      var request = new XMLHttpRequest();
      imageRequest = request;
      request.open('GET', mediaDownloadUrl(fi.id));
      request.responseType = 'blob';
      request.timeout = 20000;
      request.onprogress = function (event) {
        if (imageRequest !== request || !root) return;
        var total = event.lengthComputable ? event.total : Number(fi.size);
        showProgress(root, 'Yuklanmoqda…', total > 0 ? Math.min(99, Math.floor(event.loaded / total * 100)) : null);
      };
      request.onload = function () {
        if (imageRequest !== request || !root) return;
        imageRequest = null;
        if (request.status >= 200 && request.status < 300 && /^image\//.test(request.response.type)) {
          imageObjectUrl = URL.createObjectURL(request.response);
          img.src = imageObjectUrl;
        } else if (isLocalShell()) {
          showProgress(root, 'Yuklanmoqda…');
          img.src = src;
        } else showProgress(root, 'Media ochilmadi');
      };
      request.onerror = function () {
        if (imageRequest !== request || !root) return;
        imageRequest = null;
        showProgress(root, 'Yuklanmoqda…');
        img.src = src;
      };
      request.ontimeout = function () {
        if (imageRequest !== request || !root) return;
        imageRequest = null;
        showProgress(root, 'Media ochilmadi');
      };
      request.send();
      img.alt = fi.name || '';
      resetZoom();
    }

    function resetZoom() {
      scale = 1; panX = 0; panY = 0;
      applyTransform();
    }
    function applyTransform() {
      var img = root && root.querySelector('#mlib-iv-img');
      if (img) img.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + scale + ')';
    }

    function dist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }

    var swipeX0 = null;
    function onTouchStart(e) {
      if (e.touches.length === 2) {
        pinch = { d0: dist(e.touches) || 1, scale0: scale };
        dragStart = null;
      } else if (e.touches.length === 1) {
        dragStart = { x: e.touches[0].clientX - panX, y: e.touches[0].clientY - panY };
        swipeX0 = e.touches[0].clientX;
      }
    }
    function onTouchMove(e) {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        var r = dist(e.touches) / pinch.d0;
        scale = Math.min(4, Math.max(1, pinch.scale0 * r));
        applyTransform();
      } else if (dragStart && e.touches.length === 1) {
        if (scale > 1.02) {
          e.preventDefault();
          panX = e.touches[0].clientX - dragStart.x;
          panY = e.touches[0].clientY - dragStart.y;
          applyTransform();
        }
      }
    }
    function onTouchEnd(e) {
      if (scale <= 1.02 && swipeX0 !== null && e.changedTouches.length) {
        var dx = e.changedTouches[0].clientX - swipeX0;
        if (Math.abs(dx) > 60) { dx < 0 ? next() : prev(); }
      }
      pinch = null; dragStart = null; swipeX0 = null;
      if (scale <= 1.02) resetZoom();
    }
    function onWheel(e) {
      if (!root) return;
      e.preventDefault();
      var delta = e.deltaY < 0 ? 1.15 : 0.87;
      scale = Math.min(4, Math.max(1, scale * delta));
      if (scale <= 1.02) resetZoom();
      else applyTransform();
    }
    function onMouseDown(e) {
      if (scale <= 1.02 || e.button !== 0) return;
      e.preventDefault();
      mouseDrag = { x: e.clientX - panX, y: e.clientY - panY };
    }
    function onMouseMove(e) {
      if (!mouseDrag) return;
      panX = e.clientX - mouseDrag.x;
      panY = e.clientY - mouseDrag.y;
      applyTransform();
    }
    function onMouseUp() { mouseDrag = null; }
    function onDbl() { scale > 1 ? resetZoom() : (scale = 2.2, applyTransform()); }
    function onKey(e) {
      if (!root) return;
      if (e.key === 'Escape') close(false);
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    }
    function onPopState() {
      if (root) { pushedHistory = false; close(true); }
    }

    function next() { if (idx < list.length - 1) { idx++; paint(); } }
    function prev() { if (idx > 0) { idx--; paint(); } }

    function close(fromPop) {
      if (!root) return;
      clearImageRequest();
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('popstate', onPopState);
      root.remove(); root = null; mouseDrag = null;
      if (!fromPop && pushedHistory) {
        pushedHistory = false;
        try { history.back(); } catch (e) {}
      }
    }

    return {
      open: function (files, i) {
        list = files.slice();
        idx = Math.max(0, Math.min(i, list.length - 1));
        if (!root) {
          build();
          try {
            history.pushState({ view: App.currentView(), params: App.state._lastParams || {}, mediaOverlay: 'iv' }, '');
            pushedHistory = true;
          } catch (e) {}
        }
        paint();
      },
      onFileRemoved: function (id) {
        if (!root) return;
        var pos = list.findIndex(function (f) { return Number(f.id) === Number(id); });
        if (pos < 0) return;
        list.splice(pos, 1);
        if (!list.length) { close(false); return; }
        if (idx >= list.length) idx = list.length - 1;
        paint();
      },
      onFileRenamed: function (id, newName) {
        var f = list.find(function (x) { return Number(x.id) === Number(id); });
        if (f) { f.name = newName; if (root) paint(); }
      }
    };
  })();

  /* ========================================================
     VIDEO PLEER — to'liq ekran, o'z boshqaruvlari bilan
     ======================================================== */

  var VideoPlayer = (function () {
    var root = null, list = [], idx = 0, hideT = null;
    var video = null;
    var pushedHistory = false;
    var rate = 1;
    var scrubbing = false;
    var lastSavedSecond = -1;
    var speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
    var usingStream = false;

    function positionKey() { return 'media-watch-' + list[idx].id; }

    function readPosition() {
      var storage = window.RemoteStorageBridge;
      return Number(storage ? storage.localGet(positionKey()) : localStorage.getItem(positionKey()));
    }

    function savePosition(finished) {
      if (!video || !list[idx] || !Number.isFinite(video.duration)) return;
      var position = Math.floor(video.currentTime);
      if (!finished && position === lastSavedSecond) return;
      lastSavedSecond = position;
      try {
        var value = finished || position >= video.duration - 2 || position < 3 ? null : String(position);
        var storage = window.RemoteStorageBridge;
        if (storage) storage.localSet(positionKey(), value);
        else if (value === null) localStorage.removeItem(positionKey());
        else localStorage.setItem(positionKey(), value);
      } catch (_) {}
    }

    function playVideo() {
      video.play().catch(function (error) {
        if (error.name === 'NotAllowedError') showUi();
      });
    }

    function seekBy(offset) {
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + offset));
      showUi();
    }

    function updateTimeline() {
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
      var seek = root.querySelector('#mlib-vp-seek');
      if (!scrubbing) seek.value = Math.round(video.currentTime / video.duration * 1000);
      var bufferedEnd = video.currentTime;
      for (var i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= video.currentTime && video.currentTime <= video.buffered.end(i)) {
          bufferedEnd = video.buffered.end(i);
          break;
        }
      }
      seek.style.setProperty('--played', (seek.value / 10) + '%');
      seek.style.setProperty('--buffered', (bufferedEnd / video.duration * 100) + '%');
      root.querySelector('#mlib-vp-cur').textContent = fmtTime(scrubbing ? seek.value / 1000 * video.duration : video.currentTime);
    }


    function build() {
      root = document.createElement('div');
      root.className = 'mlib-vp';
      root.innerHTML =
        '<video id="mlib-vp-video" playsinline preload="metadata"></video>' +
        '<div class="mlib-vp-tap mlib-vp-tap-l" id="mlib-vp-back10"></div>' +
        '<div class="mlib-vp-tap mlib-vp-tap-c" id="mlib-vp-toggle"></div>' +
        '<div class="mlib-vp-tap mlib-vp-tap-r" id="mlib-vp-fwd10"></div>' +
        '<div class="mlib-vp-ui" id="mlib-vp-ui">' +
        '<div class="mlib-vp-top">' +
        '<button class="icon-btn ghost" id="mlib-vp-close" aria-label="Yopish"><span data-icon="x" data-icon-size="20"></span></button>' +
        '<span class="mlib-vp-name" id="mlib-vp-name"></span>' +
        '<button class="icon-btn ghost" id="mlib-vp-menu" aria-label="Boshqarish"><span data-icon="moreH" data-icon-size="18"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-vp-full" aria-label="To\'liq ekran"><span data-icon="size" data-icon-size="18"></span></button>' +
        '</div>' +
        '<div class="mlib-vp-center">' +
        '<button class="mlib-vp-jump" id="mlib-vp-rewind" aria-label="10 soniya orqaga">−10</button>' +
        '<button id="mlib-vp-play" aria-label="Ijro"><span data-icon="play" data-icon-size="30"></span></button>' +
        '<button class="mlib-vp-jump" id="mlib-vp-forward" aria-label="10 soniya oldinga">+10</button></div>' +
        '<div class="mlib-vp-bottom">' +
        '<input type="range" id="mlib-vp-seek" aria-label="Video vaqti" min="0" max="1000" value="0" disabled>' +
        '<div class="mlib-vp-toolbar"><span class="mlib-vp-time" id="mlib-vp-cur">0:00</span>' +
        '<span aria-hidden="true">/</span><span class="mlib-vp-time" id="mlib-vp-dur">0:00</span>' +
        '<span class="mlib-vp-spacer"></span>' +
        '<button class="icon-btn ghost" id="mlib-vp-prev" aria-label="Oldingi video"><span data-icon="skipBack" data-icon-size="18"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-vp-next" aria-label="Keyingi video"><span data-icon="skipFwd" data-icon-size="18"></span></button>' +
        '<select id="mlib-vp-rate" aria-label="Ijro tezligi">' +
        speeds.map(function (speed) { return '<option value="' + speed + '">' + speed + '×</option>'; }).join('') +
        '</select></div></div></div>';
      document.body.appendChild(root);
      App.icons(root);
      video = root.querySelector('#mlib-vp-video');
      startVideoProgress = trackPlayback(video, function (label, percent) {
        if (root) showProgress(root, label, percent);
      });

      root.querySelector('#mlib-vp-close').onclick = function () { close(false); };
      root.querySelector('#mlib-vp-menu').onclick = function (e) {
        e.stopPropagation();
        if (list[idx]) App.actions.mediaFileMenu({ id: list[idx].id });
      };
      root.querySelector('#mlib-vp-toggle').onclick = revealOrToggle;
      root.querySelector('#mlib-vp-play').onclick = toggle;
      root.querySelector('#mlib-vp-rewind').onclick = function () { seekBy(-10); };
      root.querySelector('#mlib-vp-forward').onclick = function () { seekBy(10); };
      root.querySelector('#mlib-vp-back10').onclick = showUi;
      root.querySelector('#mlib-vp-fwd10').onclick = showUi;
      root.querySelector('#mlib-vp-back10').ondblclick = function () { seekBy(-10); };
      root.querySelector('#mlib-vp-fwd10').ondblclick = function () { seekBy(10); };
      root.querySelector('#mlib-vp-prev').onclick = prev;
      root.querySelector('#mlib-vp-next').onclick = next;
      root.querySelector('#mlib-vp-rate').value = rate;
      root.querySelector('#mlib-vp-rate').onchange = function (event) {
        rate = Number(event.target.value);
        video.playbackRate = rate;
        showUi();
      };
      root.querySelector('#mlib-vp-full').onclick = function () {
        if (document.fullscreenElement === root) { document.exitFullscreen(); return; }
        if (root.requestFullscreen) root.requestFullscreen().catch(nativeFullscreen);
        else nativeFullscreen();
      };
      var seek = root.querySelector('#mlib-vp-seek');
      seek.oninput = function () { scrubbing = true; updateTimeline(); showUi(); };
      seek.onchange = function () {
        if (Number.isFinite(video.duration)) video.currentTime = seek.value / 1000 * video.duration;
        scrubbing = false;
        updateTimeline();
      };
      seek.onpointercancel = function () { scrubbing = false; updateTimeline(); };
      video.addEventListener('timeupdate', function () {
        if (!root || !video) return;
        updateTimeline();
        if (!video.paused && Math.floor(video.currentTime) % 5 === 0) savePosition(false);
      });
      video.addEventListener('progress', updateTimeline);
      video.addEventListener('loadedmetadata', function () {
        if (!root || !video) return;
        root.querySelector('#mlib-vp-dur').textContent = fmtTime(video.duration);
        seek.disabled = !Number.isFinite(video.duration) || video.duration <= 0;
        try {
          var position = readPosition();
          if (position > 0 && position < video.duration - 2) video.currentTime = position;
        } catch (_) {}
        updateTimeline();
      });
      video.addEventListener('play', function () { setPlayIcon(false); showUi(); });
      video.addEventListener('pause', function () { setPlayIcon(true); showUi(); });
      video.addEventListener('error', function () {
        if (!root || !video || !video.getAttribute('src')) return;
        if (usingStream && list[idx]) {
          usingStream = false;
          savePosition(false);
          video.src = mediaUrl(list[idx].path);
          video.playbackRate = rate;
          startVideoProgress();
          playVideo();
          return;
        }
        showUi();
        showProgress(root, 'Video ochilmadi · Format yoki ulanishni tekshiring');
      });
      video.addEventListener('ended', function () {
        savePosition(true);
        next();
      });
      document.addEventListener('fullscreenchange', syncFullIcon);
      document.addEventListener('keydown', onKey);
      window.addEventListener('popstate', onPopState);
    }

    var startVideoProgress;

    function nativeFullscreen() {
      if (video && video.webkitEnterFullscreen) {
        try { video.webkitEnterFullscreen(); } catch (_) {}
      }
    }

    function syncFullIcon() {
      if (!root) return;
      var btn = root.querySelector('#mlib-vp-full');
      if (!btn) return;
      var isFull = !!document.fullscreenElement;
      btn.innerHTML = '<span data-icon="' + (isFull ? 'minimize' : 'size') + '" data-icon-size="18"></span>';
      App.icons(btn);
    }

    function setPlayIcon(paused) {
      if (!root) return;
      var btn = root.querySelector('#mlib-vp-play');
      btn.innerHTML = '<span data-icon="' + (paused ? 'play' : 'pause') + '" data-icon-size="30"></span>';
      App.icons(btn);
      btn.setAttribute('aria-label', paused ? 'Ijro etish' : 'Pauza');
    }
    function toggle() {
      if (!video) return;
      if (video.error) { paint(); return; }
      if (video.paused) playVideo(); else video.pause();
      showUi();
    }
    function revealOrToggle() {
      if (root.classList.contains('mlib-vp-show-ui')) toggle();
      else showUi();
    }

    function showUi() {
      if (!root) return;
      root.classList.add('mlib-vp-show-ui');
      clearTimeout(hideT);
      hideT = setTimeout(function () {
        if (root && video && !video.paused && !scrubbing && document.activeElement.tagName !== 'SELECT') root.classList.remove('mlib-vp-show-ui');
      }, 2600);
    }
    function onKey(e) {
      if (!root || !video) return;
      if (e.key === 'Escape') close(false);
      else if (e.target.matches && e.target.matches('input, button, select, textarea, [contenteditable]')) return;
      else if (e.key === ' ') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); seekBy(-5); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); seekBy(5); }
    }
    function onPopState() {
      if (root) { pushedHistory = false; close(true); }
    }

    function paint() {
      if (!root || !video || !list.length) return;
      idx = Math.max(0, Math.min(idx, list.length - 1));
      var fi = list[idx];
      root.querySelector('#mlib-vp-name').textContent = fi.name || '';
      root.querySelector('#mlib-vp-cur').textContent = '0:00';
      root.querySelector('#mlib-vp-dur').textContent = '0:00';
      var seek = root.querySelector('#mlib-vp-seek');
      seek.value = 0;
      seek.disabled = true;
      seek.style.setProperty('--played', '0%');
      seek.style.setProperty('--buffered', '0%');
      scrubbing = false;
      lastSavedSecond = -1;
      if (fi.preview) video.poster = mediaUrl(fi.preview);
      else video.removeAttribute('poster');
      usingStream = !!fi.stream;
      video.src = mediaUrl(fi.stream || fi.path);
      video.playbackRate = rate;
      startVideoProgress();
      playVideo();
      root.querySelector('#mlib-vp-prev').disabled = idx === 0;
      root.querySelector('#mlib-vp-next').disabled = idx === list.length - 1;
      showUi();
    }
    function next() { if (idx < list.length - 1) { savePosition(video.ended); idx++; paint(); } }
    function prev() { if (idx > 0) { savePosition(video.ended); idx--; paint(); } }

    function close(fromPop) {
      if (!root) return;
      savePosition(video.ended);
      clearTimeout(hideT);
      document.removeEventListener('fullscreenchange', syncFullIcon);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPopState);
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
      if (document.fullscreenElement === root) document.exitFullscreen().catch(function () {});
      root.remove(); root = null; video = null;
      if (!fromPop && pushedHistory) {
        pushedHistory = false;
        try { history.back(); } catch (e) {}
      }
    }

    return {
      open: function (files, i) {
        /* Video ochilganda fonda musiqa aytayotgan bo'lsa pauza qilamiz —
           ikki ovoz bir-biriga aralashib ketmasligi uchun. */
        AudioPlayer.pauseIfPlaying();
        list = files.slice();
        idx = Math.max(0, Math.min(i, list.length - 1));
        if (!root) {
          build();
          try {
            history.pushState({ view: App.currentView(), params: App.state._lastParams || {}, mediaOverlay: 'vp' }, '');
            pushedHistory = true;
          } catch (e) {}
        }
        paint();
      },
      onFileRemoved: function (id) {
        if (!root) return;
        var pos = list.findIndex(function (f) { return Number(f.id) === Number(id); });
        if (pos < 0) return;
        list.splice(pos, 1);
        if (!list.length) { close(false); return; }
        if (pos !== idx) {
          if (pos < idx) idx--;
          root.querySelector('#mlib-vp-prev').disabled = idx === 0;
          root.querySelector('#mlib-vp-next').disabled = idx === list.length - 1;
          return;
        }
        idx = Math.min(idx, list.length - 1);
        paint();
      },
      onFileRenamed: function (id, newName) {
        var f = list.find(function (x) { return Number(x.id) === Number(id); });
        if (f) {
          f.name = newName;
          if (root && list[idx] && Number(list[idx].id) === Number(id)) {
            root.querySelector('#mlib-vp-name').textContent = newName;
          }
        }
      }
    };
  })();

  /* ========================================================
     AUDIO PLEER — doim pastda turuvchi mini-bar + kengaytirilgan ko'rinish
     Sahifa almashsa ham ijro UZILMAYDI: elementlar `document.body` ga
     to'g'ridan-to'g'ri qo'shiladi (App.go har safar faqat `#page` ichini
     tozalaydi, body'ga tegmaydi).
     ======================================================== */

  var AudioPlayer = (function () {
    var audio = new Audio();
    var list = [], idx = -1;
    var shuffleOn = false, repeatMode = 'off'; // off | all | one
    var bar = null, sheetEls = null;
    var startAudioProgress;
    var loadingLabel = '', loadingPercent = null;

    function updateAudioProgress(label, percent) {
      loadingLabel = label;
      loadingPercent = percent;
      showProgress(bar, label, percent);
      if (sheetEls && sheetEls.classList.contains('show')) showProgress(sheetEls.querySelector('.mlib-ap'), label, percent);
    }

    function ensureBar() {
      if (bar) return;
      bar = document.createElement('div');
      bar.className = 'mlib-ab';
      bar.innerHTML =
        '<div class="mlib-ab-track"><i id="mlib-ab-fill"></i></div>' +
        '<div class="mlib-ab-row">' +
        '<span class="mlib-ab-ic mlib-audio-art"></span>' +
        '<span class="mlib-ab-name" id="mlib-ab-name"></span>' +
        '<button class="icon-btn ghost" id="mlib-ab-play" aria-label="Pleer"><span data-icon="pause" data-icon-size="17"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-ab-close" aria-label="Yopish"><span data-icon="x" data-icon-size="16"></span></button>' +
        '</div>';
      document.body.appendChild(bar);
      App.icons(bar);
      bar.querySelector('#mlib-ab-play').onclick = function (e) { e.stopPropagation(); toggle(); };
      bar.querySelector('#mlib-ab-close').onclick = function (e) { e.stopPropagation(); stop(); };
      bar.onclick = function () { openSheet(); };
      audio.addEventListener('timeupdate', function () {
        if (!audio.duration) return;
        var fill = App.el('mlib-ab-fill'); if (fill) fill.style.width = (audio.currentTime / audio.duration * 100) + '%';
        if (sheetEls) updateSheetTime();
      });
      audio.addEventListener('loadedmetadata', function () {
        var cur = currentFile();
        if (cur && isFinite(audio.duration) && audio.duration > 0) {
          durCache[cur.id] = fmtTime(audio.duration);
        }
        if (sheetEls) updateSheetTime();
      });
      audio.addEventListener('play', function () { syncPlayIcons(false); });
      audio.addEventListener('pause', function () { syncPlayIcons(true); });
      audio.addEventListener('ended', function () { onEnded(); });
      startAudioProgress = trackPlayback(audio, updateAudioProgress);
    }

    function syncActiveTiles() {
      var curId = currentFile() ? currentFile().id : 0;
      document.querySelectorAll('[data-audio-id]').forEach(function (el) {
        el.classList.toggle('playing', Number(el.getAttribute('data-audio-id')) === Number(curId));
      });
    }

    function syncPlayIcons(paused) {
      var b1 = App.el('mlib-ab-play');
      if (b1) { b1.innerHTML = '<span data-icon="' + (paused ? 'play' : 'pause') + '" data-icon-size="17"></span>'; App.icons(b1); }
      var b2 = sheetEls && sheetEls.querySelector('#mlib-ap-play');
      if (b2) { b2.innerHTML = '<span data-icon="' + (paused ? 'play' : 'pause') + '" data-icon-size="28"></span>'; App.icons(b2); }
    }

    function currentFile() { return list[idx] || null; }

    function playIndex(i) {
      if (i < 0 || i >= list.length) return;
      idx = i;
      var fi = list[idx];
      ensureBar();
      audio.src = mediaUrl(fi.path);
      startAudioProgress();
      audio.play().catch(function () {});
      bar.classList.add('show');
      document.body.classList.add('mlib-audio-on');
      App.el('mlib-ab-name').textContent = fi.name || '';
      App.el('mlib-ab-fill').style.width = '0%';
      var art = bar.querySelector('.mlib-ab-ic');
      art.innerHTML = artworkHtml(fi, 'headphones', 19);
      App.icons(art);
      syncMediaSession(fi);
      syncActiveTiles();
      if (sheetEls) paintSheet();
    }

    function syncMediaSession(file) {
      if (!navigator.mediaSession || typeof MediaMetadata !== 'function') return;
      navigator.mediaSession.metadata = file ? new MediaMetadata({
        title: file.name,
        artwork: file.preview ? [{ src: new URL(mediaUrl(file.preview), location.href).href, type: 'image/jpeg' }] : []
      }) : null;
      var controls = {
        play: function () { audio.play().catch(function () {}); }, pause: function () { audio.pause(); },
        previoustrack: prev, nexttrack: next, stop: stop
      };
      Object.keys(controls).forEach(function (action) {
        try { navigator.mediaSession.setActionHandler(action, file ? controls[action] : null); } catch (_) {}
      });
    }

    function toggle() { audio.paused ? audio.play().catch(function () {}) : audio.pause(); }

    function nextIndex() {
      if (!list.length) return -1;
      if (shuffleOn) {
        if (list.length === 1) return 0;
        var r = idx;
        while (r === idx) r = Math.floor(Math.random() * list.length);
        return r;
      }
      return idx + 1 < list.length ? idx + 1 : (repeatMode === 'all' ? 0 : -1);
    }
    function prevIndex() {
      if (!list.length) return -1;
      if (shuffleOn) {
        if (list.length === 1) return 0;
        var r = idx;
        while (r === idx) r = Math.floor(Math.random() * list.length);
        return r;
      }
      return idx > 0 ? idx - 1 : -1;
    }
    function next() { var n = nextIndex(); if (n >= 0) playIndex(n); }
    function prev() {
      if (audio.currentTime > 3) { audio.currentTime = 0; return; }
      var n = prevIndex(); if (n >= 0) playIndex(n);
    }
    function onEnded() {
      if (repeatMode === 'one') { audio.currentTime = 0; audio.play().catch(function () {}); return; }
      var n = nextIndex();
      if (n >= 0) playIndex(n); else syncPlayIcons(true);
    }

    function stop() {
      audio.pause(); audio.removeAttribute('src'); try { audio.load(); } catch (e) {}
      idx = -1;
      syncMediaSession(null);
      if (bar) bar.classList.remove('show');
      document.body.classList.remove('mlib-audio-on');
      syncActiveTiles();
      closeSheetOnly();
    }
    function stopIfPlaying(fileId) {
      if (currentFile() && Number(currentFile().id) === Number(fileId)) stop();
    }

    /* ---- Kengaytirilgan ko'rinish (App.sheet) ---- */
    function syncRepeatBtn(btn) {
      if (!btn) return;
      btn.classList.toggle('on', repeatMode !== 'off');
      btn.innerHTML = '<span data-icon="repeat" data-icon-size="18"></span>' +
        (repeatMode === 'one' ? '<i class="mlib-ap-rep-one">1</i>' : '');
      App.icons(btn);
    }

    function openSheet() {
      var html =
        '<div class="mlib-ap">' +
        '<div class="mlib-ap-cover mlib-audio-art"></div>' +
        '<div class="mlib-ap-name" id="mlib-ap-name"></div>' +
        '<div class="mlib-ap-seek-row">' +
        '<span class="mlib-ap-time" id="mlib-ap-cur">0:00</span>' +
        '<input type="range" aria-label="Ijro vaqti" id="mlib-ap-seek" min="0" max="1000" value="0">' +
        '<span class="mlib-ap-time" id="mlib-ap-dur">0:00</span></div>' +
        '<div class="mlib-ap-ctrl">' +
        '<button class="icon-btn ghost" id="mlib-ap-shuf" aria-label="Aralash"><span data-icon="shuffle" data-icon-size="18"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-ap-prev" aria-label="Oldingi"><span data-icon="skipBack" data-icon-size="20"></span></button>' +
        '<button class="mlib-ap-play-btn" id="mlib-ap-play" aria-label="Ijro"><span data-icon="pause" data-icon-size="28"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-ap-next" aria-label="Keyingi"><span data-icon="skipFwd" data-icon-size="20"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-ap-rep" aria-label="Takrorlash"><span data-icon="repeat" data-icon-size="18"></span></button>' +
        '</div>' +
        '<div class="mlib-ap-queue" id="mlib-ap-queue"></div>' +
        '</div>';
      var sh = App.sheet(html, { title: 'Ijro etilmoqda', cls: 'mlib-ap-sheet' });
      sheetEls = sh;
      showProgress(sh.querySelector('.mlib-ap'), loadingLabel, loadingPercent);
      sh.querySelector('#mlib-ap-play').onclick = toggle;
      sh.querySelector('#mlib-ap-prev').onclick = prev;
      sh.querySelector('#mlib-ap-next').onclick = next;
      sh.querySelector('#mlib-ap-shuf').onclick = function () {
        shuffleOn = !shuffleOn;
        sh.querySelector('#mlib-ap-shuf').classList.toggle('on', shuffleOn);
      };
      sh.querySelector('#mlib-ap-rep').onclick = function () {
        repeatMode = repeatMode === 'off' ? 'all' : (repeatMode === 'all' ? 'one' : 'off');
        syncRepeatBtn(sh.querySelector('#mlib-ap-rep'));
      };
      sh.querySelector('#mlib-ap-seek').oninput = function (e) {
        if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration;
      };
      App.icons(sh);
      paintSheet();
      var watcher = setInterval(function () {
        if (!sh.isConnected) { if (sheetEls === sh) sheetEls = null; clearInterval(watcher); }
      }, 400);
    }
    function closeSheetOnly() {
      if (sheetEls && sheetEls.classList.contains('show')) App.closeSheet();
      sheetEls = null;
    }
    function paintSheet() {
      if (!sheetEls || !sheetEls.classList.contains('show')) return;
      var fi = currentFile();
      var cover = sheetEls.querySelector('.mlib-ap-cover');
      cover.innerHTML = artworkHtml(fi, 'headphones', 48);
      App.icons(cover);
      sheetEls.querySelector('#mlib-ap-name').textContent = fi ? (fi.name || '') : '';
      sheetEls.querySelector('#mlib-ap-shuf').classList.toggle('on', shuffleOn);
      syncRepeatBtn(sheetEls.querySelector('#mlib-ap-rep'));
      syncPlayIcons(audio.paused);
      var q = sheetEls.querySelector('#mlib-ap-queue');
      q.innerHTML = list.map(function (f, i) {
        return '<button class="mlib-ap-q-row' + (i === idx ? ' on' : '') + '" data-act="mediaQueuePlay" data-arg=\'' + App.arg({ i: i }) + '\'>' +
          '<span data-icon="headphones" data-icon-size="14"></span>' +
          '<span class="mlib-ap-q-n">' + App.esc(f.name) + '</span></button>';
      }).join('');
      App.icons(q);
      updateSheetTime();
    }
    function updateSheetTime() {
      if (!sheetEls || !sheetEls.classList.contains('show')) return;
      var seek = sheetEls.querySelector('#mlib-ap-seek');
      if (audio.duration) seek.value = Math.round((audio.currentTime / audio.duration) * 1000);
      var cur = sheetEls.querySelector('#mlib-ap-cur'); if (cur) cur.textContent = fmtTime(audio.currentTime);
      var dur = sheetEls.querySelector('#mlib-ap-dur'); if (dur) dur.textContent = fmtTime(audio.duration);
    }

    return {
      open: function (files, i) {
        list = files.slice();
        playIndex(Math.max(0, Math.min(i, list.length - 1)));
        openSheet();
      },
      playAt: function (i) { playIndex(Math.max(0, Math.min(i, list.length - 1))); },
      currentId: function () { return currentFile() ? currentFile().id : 0; },
      pauseIfPlaying: function () { if (!audio.paused) audio.pause(); },
      stopIfPlaying: stopIfPlaying,
      onFileRemoved: function (fileId) {
        var pos = list.findIndex(function (f) { return Number(f.id) === Number(fileId); });
        if (pos < 0) return;
        if (pos === idx) {
          stop();
          list.splice(pos, 1);
          return;
        }
        list.splice(pos, 1);
        if (pos < idx) idx--;
        if (sheetEls) paintSheet();
      },
      onFileRenamed: function (fileId, newName) {
        var f = list.find(function (x) { return Number(x.id) === Number(fileId); });
        if (!f) return;
        f.name = newName;
        if (currentFile() && Number(currentFile().id) === Number(fileId)) {
          var abName = App.el('mlib-ab-name');
          if (abName) abName.textContent = newName;
          syncMediaSession(f);
        }
        if (sheetEls) paintSheet();
      }
    };
  })();

  App.actions.mediaQueuePlay = function (a) { AudioPlayer.playAt(+a.i || 0); };
})();
