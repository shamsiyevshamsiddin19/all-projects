/* Media kutubxonasi — Rasmlar / Qo'shiqlar / Videolar.
 *
 * Tuzilma: har bo'lim o'z PAPKALARIGA ega (papka — faqat o'sha bo'lim
 * fayllarini saqlaydi), har papka ichida fayllar ro'yxati turadi. Fayl
 * ustiga bosilsa ILOVA ICHIDA ochiladi:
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

  var SECTIONS = {
    image: { label: 'Rasmlar', one: 'Rasm', icon: 'image', accept: '.jpg,.jpeg,.png,.gif,.webp,.bmp,.heic,image/*' },
    audio: { label: 'Qo\'shiqlar', one: 'Qo\'shiq', icon: 'headphones', accept: '.mp3,.ogg,.wav,.m4a,.flac,.aac,.opus,audio/*' },
    video: { label: 'Videolar', one: 'Video', icon: 'video', accept: '.mp4,.webm,.mov,.m4v,.avi,.mkv,video/*' }
  };
  var SEC_ORDER = ['image', 'audio', 'video'];

  var M = { loaded: false, loading: null, folders: [], files: [] };

  function load(force) {
    if (M.loaded && !force) return Promise.resolve(M);
    if (M.loading && !force) return M.loading;
    M.loading = App.call('media_list', {}).then(function (j) {
      M.folders = j.folders || [];
      M.files = j.files || [];
      M.loaded = true;
      M.loading = null;
      return M;
    }).catch(function (e) { M.loading = null; throw e; });
    return M.loading;
  }

  function foldersBySection(sec) {
    return M.folders.filter(function (f) { return f.section === sec; });
  }
  function filesByFolder(fid) {
    return M.files.filter(function (f) { return f.folder_id === fid; })
      .sort(function (a, b) { return a.id - b.id; });
  }
  function folderById(fid) {
    return M.folders.filter(function (f) { return f.id === fid; })[0] || null;
  }
  function fileById(id) {
    return M.files.filter(function (f) { return f.id === id; })[0] || null;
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
    return m + ':' + String(s).padStart(2, '0');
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
      load(true).then(paintTop).catch(function (e) { App.toast('⚠️ ' + e.message); });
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
    }).join('');
    App.icons(box);
  }

  /* ========================================================
     2-DARAJA: bitta bo'limning papkalari
     ======================================================== */

  App.view('media_section', {
    nav: 'media',
    render: function (page, params) {
      var sec = SECTIONS[params.s] ? params.s : 'image';
      var meta = SECTIONS[sec];
      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'{"v":"media"}\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1>' + App.esc(meta.label) + '</h1>' +
        '<button class="icon-btn ghost" style="margin-left:auto" data-act="mediaAddFolder" data-arg=\'' + App.arg({ s: sec }) + '\' aria-label="Papka qo\'shish">' +
        '<span data-icon="folderPlus" data-icon-size="20"></span></button></div>' +
        '<div id="mlib-folders"></div>';
      App.icons(page);
      paintFolders(sec);
      load().then(function () { paintFolders(sec); }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    }
  });

  function paintFolders(sec) {
    var box = App.el('mlib-folders'); if (!box) return;
    var meta = SECTIONS[sec];
    var folders = foldersBySection(sec);
    if (!folders.length) {
      box.innerHTML = App.empty({
        icon: 'folder',
        title: 'Papka yo\'q',
        text: 'Yuqoridagi (+) tugmasi bilan birinchi papkani yarating.'
      });
      App.icons(box);
      return;
    }
    box.className = 'mlib-folder-grid';
    box.innerHTML = folders.map(function (f) {
      var files = filesByFolder(f.id);
      var cover = sec === 'image' && files.length ? files[files.length - 1].path : '';
      return '<button class="mlib-folder-card" data-act="go" data-arg=\'' + App.arg({ v: 'media_folder', p: { id: f.id } }) + '\'>' +
        '<span class="mlib-folder-cover' + (cover ? '' : ' empty') + '"' +
        (cover ? ' style="background-image:url(\'' + App.esc(cover) + '\')"' : '') + '>' +
        (cover ? '' : '<span data-icon="' + meta.icon + '" data-icon-size="22"></span>') + '</span>' +
        '<span class="mlib-folder-n">' + App.esc(f.name) + '</span>' +
        '<span class="mlib-folder-sub">' + files.length + ' ta</span>' +
        '<span class="mlib-folder-menu" data-act="mediaFolderMenu" data-arg=\'' + App.arg({ id: f.id }) + '\' aria-label="Boshqarish">' +
        '<span data-icon="moreH" data-icon-size="16"></span></span>' +
        '</button>';
    }).join('');
    App.icons(box);
  }

  App.actions.mediaAddFolder = function (a) {
    App.prompt({ title: SECTIONS[a.s].label + ' — yangi papka', label: 'Papka nomi' }, function (name) {
      App.call('media_add_folder', { section: a.s, name: name }).then(function () {
        return load(true);
      }).then(function () {
        App.toast('✅ Qo\'shildi');
        App.reload();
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
    var n = filesByFolder(a.id).length;
    App.confirm(
      '"' + a.name + '" papkasi' + (n ? ' va undagi ' + n + ' ta fayl' : '') + ' butunlay o\'chiriladi.',
      function () {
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
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' + App.arg({ v: 'media_section', p: { s: sec } }) + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        '<h1 id="mlib-fname">' + App.esc(f ? f.name : '…') + '</h1>' +
        '<button class="icon-btn ghost" style="margin-left:auto" data-act="mediaUploadPick" data-arg=\'' + App.arg({ id: fid }) + '\' aria-label="Fayl qo\'shish">' +
        '<span data-icon="plus" data-icon-size="20"></span></button>' +
        '<input type="file" id="mlib-file-input" hidden multiple accept="' + meta.accept + '">' +
        '</div>' +
        '<div id="mlib-files"></div>';
      App.icons(page);
      paintFiles(fid);
      load().then(function () {
        var ff = folderById(fid);
        if (ff) App.el('mlib-fname').textContent = ff.name;
        paintFiles(fid);
      }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    }
  });

  function paintFiles(fid) {
    var box = App.el('mlib-files'); if (!box) return;
    var f = folderById(fid);
    var sec = f ? f.section : 'image';
    var meta = SECTIONS[sec];
    var files = filesByFolder(fid);
    if (!files.length) {
      box.innerHTML = App.empty({
        icon: meta.icon,
        title: 'Papka bo\'sh',
        text: 'Yuqoridagi (+) tugmasi bilan ' + meta.one.toLowerCase() + ' qo\'shing.'
      });
      App.icons(box);
      return;
    }
    box.className = 'mlib-file-grid mlib-file-grid-' + sec;
    box.innerHTML = files.map(function (fi, i) {
      return fileTileHtml(fi, i, sec);
    }).join('');
    App.icons(box);

    if (sec === 'audio') {
      // Davomiylik — metama'lumot kelganda tugun ichiga yoziladi.
      files.forEach(function (fi) {
        var el = box.querySelector('[data-dur="' + fi.id + '"]');
        if (!el) return;
        var probe = new Audio();
        probe.preload = 'metadata';
        probe.src = fi.path;
        probe.onloadedmetadata = function () { if (isFinite(probe.duration)) el.textContent = fmtTime(probe.duration); };
      });
    }
  }

  function fileTileHtml(fi, i, sec) {
    var menuBtn = '<span class="mlib-tile-menu" data-act="mediaFileMenu" data-arg=\'' + App.arg({ id: fi.id }) + '\' aria-label="Boshqarish"><span data-icon="moreH" data-icon-size="14"></span></span>';
    var openArg = App.arg({ fid: fi.folder_id, i: i });
    if (sec === 'image') {
      return '<button class="mlib-tile mlib-tile-image" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
        '<img src="' + App.esc(fi.path) + '" alt="" loading="lazy">' + menuBtn + '</button>';
    }
    if (sec === 'video') {
      return '<button class="mlib-tile mlib-tile-video" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
        '<video src="' + App.esc(fi.path) + '#t=0.1" preload="metadata" muted playsinline></video>' +
        '<span class="mlib-tile-play" data-icon="play" data-icon-size="22"></span>' +
        '<span class="mlib-tile-name">' + App.esc(fi.name) + '</span>' + menuBtn + '</button>';
    }
    return '<button class="mlib-tile mlib-tile-audio" data-act="mediaOpen" data-arg=\'' + openArg + '\'>' +
      '<span class="mlib-tile-ic" data-icon="headphones" data-icon-size="20"></span>' +
      '<span class="mlib-tile-name">' + App.esc(fi.name) + '</span>' +
      '<span class="mlib-tile-dur" data-dur="' + fi.id + '">··</span>' + menuBtn + '</button>';
  }

  App.actions.mediaUploadPick = function (a) {
    var input = App.el('mlib-file-input'); if (!input) return;
    input.value = '';
    input.onchange = function () {
      var files = input.files;
      if (!files || !files.length) return;
      var fd = new FormData();
      fd.append('folder_id', a.id);
      Array.prototype.forEach.call(files, function (f) { fd.append('files', f); });
      var label = files.length > 1 ? (files.length + ' ta fayl') : files[0].name;
      App.callForm('media_upload', fd, { label: label, timeout: 180000 }).then(function (res) {
        if (res.errors && res.errors.length) App.toast('⚠️ ' + res.errors.join('; '));
        else App.toast('✅ Yuklandi (' + (res.count || 0) + ')');
        return load(true);
      }).then(function () { App.reload(); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    };
    input.click();
  };

  App.actions.mediaFileMenu = function (a) {
    var fi = fileById(a.id); if (!fi) return;
    var others = foldersBySection(fi.section).filter(function (f) { return f.id !== fi.folder_id; });
    var html =
      '<button class="list-row" data-act="mediaRenameFile" data-arg=\'' + App.arg({ id: fi.id, name: fi.name }) + '\'>' +
      '<span class="li-ic" data-icon="edit" data-icon-size="15"></span><div class="li-main"><div class="li-title">Nomini o\'zgartirish</div></div></button>' +
      (others.length
        ? '<button class="list-row" data-act="mediaMovePick" data-arg=\'' + App.arg({ id: fi.id }) + '\'>' +
          '<span class="li-ic" data-icon="folder" data-icon-size="15"></span><div class="li-main"><div class="li-title">Boshqa papkaga ko\'chirish</div></div></button>'
        : '') +
      '<button class="list-row" data-act="mediaDownload" data-arg=\'' + App.arg({ id: fi.id }) + '\'>' +
      '<span class="li-ic" data-icon="download" data-icon-size="15"></span><div class="li-main"><div class="li-title">Yuklab olish</div></div></button>' +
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
        return load(true);
      }).then(function () { App.toast('✅ Saqlandi'); App.reload(); })
        .catch(function (e) { App.toast('⚠️ ' + e.message); });
    });
  };

  App.actions.mediaMovePick = function (a) {
    var fi = fileById(a.id); if (!fi) return;
    App.closeSheet();
    var others = foldersBySection(fi.section).filter(function (f) { return f.id !== fi.folder_id; });
    var html = others.map(function (f) {
      return '<button class="list-row" data-act="mediaMoveTo" data-arg=\'' + App.arg({ id: fi.id, folder_id: f.id }) + '\'>' +
        '<span class="li-ic" data-icon="folder" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">' + App.esc(f.name) + '</div></div></button>';
    }).join('');
    var sh = App.sheet(html, { title: 'Qaysi papkaga?' });
    App.icons(sh);
  };

  App.actions.mediaMoveTo = function (a) {
    App.closeSheet();
    App.call('media_move_file', { id: a.id, folder_id: a.folder_id }).then(function () {
      return load(true);
    }).then(function () { App.toast('✅ Ko\'chirildi'); App.reload(); })
      .catch(function (e) { App.toast('⚠️ ' + e.message); });
  };

  App.actions.mediaDownload = function (a) {
    App.closeSheet();
    var fi = fileById(a.id); if (!fi) return;
    var link = document.createElement('a');
    link.href = fi.path; link.download = fi.name;
    document.body.appendChild(link); link.click(); link.remove();
  };

  App.actions.mediaDeleteFile = function (a) {
    App.closeSheet();
    App.confirm('"' + a.name + '" o\'chirilsinmi?', function () {
      AudioPlayer.stopIfPlaying(a.id);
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
    var folder = folderById(a.fid);
    var list = filesByFolder(a.fid);
    var sec = folder ? folder.section : (list[0] && list[0].section);
    var i = +a.i || 0;
    if (sec === 'image') ImageViewer.open(list, i);
    else if (sec === 'video') VideoPlayer.open(list, i);
    else AudioPlayer.open(list, i);
  };

  /* ========================================================
     RASM KO'RUVCHI — to'liq ekran, svayp, pinch-zoom, qo'sh-bosib zoom
     ======================================================== */

  var ImageViewer = (function () {
    var root = null, list = [], idx = 0;
    var scale = 1, panX = 0, panY = 0;
    var pinch = null; // {d0, scale0}
    var dragStart = null;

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
      root.querySelector('#mlib-iv-close').onclick = close;
      root.querySelector('#mlib-iv-menu').onclick = function () { App.actions.mediaFileMenu({ id: list[idx].id }); };
      var stage = root.querySelector('#mlib-iv-stage');
      stage.addEventListener('touchstart', onTouchStart, { passive: false });
      stage.addEventListener('touchmove', onTouchMove, { passive: false });
      stage.addEventListener('touchend', onTouchEnd, { passive: true });
      stage.addEventListener('dblclick', onDbl);
      document.addEventListener('keydown', onKey);
    }

    function paint() {
      root.querySelector('#mlib-iv-count').textContent = (idx + 1) + ' / ' + list.length;
      var img = root.querySelector('#mlib-iv-img');
      img.src = list[idx].path;
      img.alt = list[idx].name || '';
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

    function onTouchStart(e) {
      if (e.touches.length === 2) {
        pinch = { d0: dist(e.touches), scale0: scale };
        dragStart = null;
      } else if (e.touches.length === 1) {
        dragStart = { x: e.touches[0].clientX - panX, y: e.touches[0].clientY - panY, t0: e.touches[0].clientX };
        swipeX0 = e.touches[0].clientX;
      }
    }
    var swipeX0 = null;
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
      // Zoom chetga chiqib qolgan bo'lsa minimal holatga qaytaramiz.
      if (scale <= 1.02) resetZoom();
    }
    function onDbl() { scale > 1 ? resetZoom() : (scale = 2.2, applyTransform()); }
    function onKey(e) {
      if (!root) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    }

    function next() { if (idx < list.length - 1) { idx++; paint(); } }
    function prev() { if (idx > 0) { idx--; paint(); } }

    function close() {
      if (!root) return;
      document.removeEventListener('keydown', onKey);
      root.remove(); root = null;
    }

    return {
      open: function (files, i) {
        list = files; idx = Math.max(0, Math.min(i, files.length - 1));
        if (!root) build();
        paint();
      }
    };
  })();

  /* ========================================================
     VIDEO PLEER — to'liq ekran, o'z boshqaruvlari bilan
     ======================================================== */

  var VideoPlayer = (function () {
    var root = null, list = [], idx = 0, hideT = null;
    var video = null;

    function build() {
      root = document.createElement('div');
      root.className = 'mlib-vp';
      root.innerHTML =
        '<video id="mlib-vp-video" playsinline></video>' +
        '<div class="mlib-vp-tap mlib-vp-tap-l" id="mlib-vp-back10"></div>' +
        '<div class="mlib-vp-tap mlib-vp-tap-c" id="mlib-vp-toggle"></div>' +
        '<div class="mlib-vp-tap mlib-vp-tap-r" id="mlib-vp-fwd10"></div>' +
        '<div class="mlib-vp-ui" id="mlib-vp-ui">' +
        '<div class="mlib-vp-top">' +
        '<button class="icon-btn ghost" id="mlib-vp-close"><span data-icon="x" data-icon-size="20"></span></button>' +
        '<span class="mlib-vp-name" id="mlib-vp-name"></span>' +
        '<button class="icon-btn ghost" id="mlib-vp-full"><span data-icon="size" data-icon-size="18"></span></button>' +
        '</div>' +
        '<button class="mlib-vp-center" id="mlib-vp-play"><span data-icon="play" data-icon-size="30"></span></button>' +
        '<div class="mlib-vp-bottom">' +
        '<span class="mlib-vp-time" id="mlib-vp-cur">0:00</span>' +
        '<input type="range" id="mlib-vp-seek" min="0" max="1000" value="0">' +
        '<span class="mlib-vp-time" id="mlib-vp-dur">0:00</span>' +
        '<button class="icon-btn ghost" id="mlib-vp-prev"><span data-icon="skipBack" data-icon-size="18"></span></button>' +
        '<button class="icon-btn ghost" id="mlib-vp-next"><span data-icon="skipFwd" data-icon-size="18"></span></button>' +
        '</div></div>';
      document.body.appendChild(root);
      App.icons(root);
      video = root.querySelector('#mlib-vp-video');

      root.querySelector('#mlib-vp-close').onclick = close;
      root.querySelector('#mlib-vp-toggle').onclick = toggle;
      root.querySelector('#mlib-vp-play').onclick = toggle;
      root.querySelector('#mlib-vp-back10').onclick = function () { video.currentTime = Math.max(0, video.currentTime - 10); showUi(); };
      root.querySelector('#mlib-vp-fwd10').onclick = function () { video.currentTime = Math.min(video.duration || 0, video.currentTime + 10); showUi(); };
      root.querySelector('#mlib-vp-prev').onclick = function (e) { e.stopPropagation(); prev(); };
      root.querySelector('#mlib-vp-next').onclick = function (e) { e.stopPropagation(); next(); };
      root.querySelector('#mlib-vp-full').onclick = function (e) {
        e.stopPropagation();
        if (document.fullscreenElement) document.exitFullscreen();
        else root.requestFullscreen && root.requestFullscreen().catch(function () {});
      };
      var seek = root.querySelector('#mlib-vp-seek');
      seek.oninput = function () {
        if (video.duration) video.currentTime = (seek.value / 1000) * video.duration;
      };
      video.addEventListener('timeupdate', function () {
        if (!video.duration) return;
        seek.value = Math.round((video.currentTime / video.duration) * 1000);
        root.querySelector('#mlib-vp-cur').textContent = fmtTime(video.currentTime);
      });
      video.addEventListener('loadedmetadata', function () {
        root.querySelector('#mlib-vp-dur').textContent = fmtTime(video.duration);
      });
      video.addEventListener('play', function () { setPlayIcon(false); });
      video.addEventListener('pause', function () { setPlayIcon(true); });
      video.addEventListener('ended', function () { next(); });
      document.addEventListener('keydown', onKey);
    }

    function setPlayIcon(paused) {
      var btn = root.querySelector('#mlib-vp-play');
      btn.innerHTML = '<span data-icon="' + (paused ? 'play' : 'pause') + '" data-icon-size="30"></span>';
      App.icons(btn);
      btn.classList.toggle('mlib-vp-center-hide', !paused);
    }
    function toggle() { video.paused ? video.play().catch(function () {}) : video.pause(); showUi(); }
    function showUi() {
      root.classList.add('mlib-vp-show-ui');
      clearTimeout(hideT);
      hideT = setTimeout(function () {
        if (!video.paused) root.classList.remove('mlib-vp-show-ui');
      }, 2600);
    }
    function onKey(e) {
      if (!root) return;
      if (e.key === 'Escape') close();
      else if (e.key === ' ') { e.preventDefault(); toggle(); }
    }

    function paint() {
      var fi = list[idx];
      root.querySelector('#mlib-vp-name').textContent = fi.name || '';
      video.src = fi.path;
      video.play().catch(function () {});
      root.querySelector('#mlib-vp-prev').style.visibility = idx > 0 ? 'visible' : 'hidden';
      root.querySelector('#mlib-vp-next').style.visibility = idx < list.length - 1 ? 'visible' : 'hidden';
      showUi();
    }
    function next() { if (idx < list.length - 1) { idx++; paint(); } else close(); }
    function prev() { if (idx > 0) { idx--; paint(); } }

    function close() {
      if (!root) return;
      document.removeEventListener('keydown', onKey);
      try { video.pause(); } catch (e) {}
      if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) {} }
      root.remove(); root = null; video = null;
    }

    return {
      open: function (files, i) {
        list = files; idx = Math.max(0, Math.min(i, files.length - 1));
        if (!root) build();
        paint();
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

    function ensureBar() {
      if (bar) return;
      bar = document.createElement('div');
      bar.className = 'mlib-ab';
      bar.innerHTML =
        '<div class="mlib-ab-track"><i id="mlib-ab-fill"></i></div>' +
        '<div class="mlib-ab-row">' +
        '<span class="mlib-ab-ic" data-icon="headphones" data-icon-size="17"></span>' +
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
      audio.addEventListener('play', function () { syncPlayIcons(false); });
      audio.addEventListener('pause', function () { syncPlayIcons(true); });
      audio.addEventListener('ended', function () { onEnded(); });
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
      audio.src = fi.path;
      audio.play().catch(function () {});
      ensureBar();
      bar.classList.add('show');
      App.el('mlib-ab-name').textContent = fi.name || '';
      if (sheetEls) paintSheet();
    }

    function toggle() { audio.paused ? audio.play().catch(function () {}) : audio.pause(); }

    function nextIndex() {
      if (!list.length) return -1;
      if (shuffleOn) return Math.floor(Math.random() * list.length);
      return idx + 1 < list.length ? idx + 1 : (repeatMode === 'all' ? 0 : -1);
    }
    function prevIndex() {
      if (!list.length) return -1;
      if (shuffleOn) return Math.floor(Math.random() * list.length);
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
      audio.pause(); audio.src = ''; idx = -1;
      if (bar) bar.classList.remove('show');
      closeSheetOnly();
    }
    function stopIfPlaying(fileId) {
      if (currentFile() && currentFile().id === fileId) stop();
    }

    /* ---- Kengaytirilgan ko'rinish (App.sheet) ---- */
    function openSheet() {
      var html =
        '<div class="mlib-ap">' +
        '<div class="mlib-ap-cover"><span data-icon="headphones" data-icon-size="40"></span></div>' +
        '<div class="mlib-ap-name" id="mlib-ap-name"></div>' +
        '<div class="mlib-ap-seek-row">' +
        '<span class="mlib-ap-time" id="mlib-ap-cur">0:00</span>' +
        '<input type="range" id="mlib-ap-seek" min="0" max="1000" value="0">' +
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
      sh.querySelector('#mlib-ap-play').onclick = toggle;
      sh.querySelector('#mlib-ap-prev').onclick = prev;
      sh.querySelector('#mlib-ap-next').onclick = next;
      sh.querySelector('#mlib-ap-shuf').onclick = function () {
        shuffleOn = !shuffleOn;
        sh.querySelector('#mlib-ap-shuf').classList.toggle('on', shuffleOn);
      };
      sh.querySelector('#mlib-ap-rep').onclick = function () {
        repeatMode = repeatMode === 'off' ? 'all' : (repeatMode === 'all' ? 'one' : 'off');
        var btn = sh.querySelector('#mlib-ap-rep');
        btn.classList.toggle('on', repeatMode !== 'off');
        btn.innerHTML = '<span data-icon="repeat" data-icon-size="18"></span>' +
          (repeatMode === 'one' ? '<i class="mlib-ap-rep-one">1</i>' : '');
        App.icons(btn);
      };
      sh.querySelector('#mlib-ap-seek').oninput = function (e) {
        if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration;
      };
      App.icons(sh);
      paintSheet();
      // Yopilganda referensni tozalaymiz (foydalanuvchi "Bekor" qilib yopsa
      // ham) — aks holda `sheetEls` o'lik DOM'ga ishora qilib qolardi.
      var watcher = setInterval(function () {
        if (!document.body.contains(sh)) { sheetEls = null; clearInterval(watcher); }
      }, 400);
    }
    function closeSheetOnly() {
      if (sheetEls && document.body.contains(sheetEls)) App.closeSheet();
      sheetEls = null;
    }
    function paintSheet() {
      if (!sheetEls) return;
      var fi = currentFile();
      sheetEls.querySelector('#mlib-ap-name').textContent = fi ? (fi.name || '') : '';
      sheetEls.querySelector('#mlib-ap-shuf').classList.toggle('on', shuffleOn);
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
      if (!sheetEls) return;
      var seek = sheetEls.querySelector('#mlib-ap-seek');
      if (audio.duration) seek.value = Math.round((audio.currentTime / audio.duration) * 1000);
      var cur = sheetEls.querySelector('#mlib-ap-cur'); if (cur) cur.textContent = fmtTime(audio.currentTime);
      var dur = sheetEls.querySelector('#mlib-ap-dur'); if (dur) dur.textContent = fmtTime(audio.duration);
    }

    return {
      open: function (files, i) { list = files; playIndex(Math.max(0, Math.min(i, files.length - 1))); openSheet(); },
      playAt: function (i) { playIndex(Math.max(0, Math.min(i, list.length - 1))); },
      stopIfPlaying: stopIfPlaying
    };
  })();

  App.actions.mediaQueuePlay = function (a) { AudioPlayer.playAt(+a.i || 0); };
})();
