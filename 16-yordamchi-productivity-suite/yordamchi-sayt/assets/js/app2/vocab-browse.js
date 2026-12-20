/* ---------- Lug'at ko'rgichi: butun lug'at bitta ekranda ----------
 *
 * Lug'at bo'limidagi C (rus) / V (ingliz) tugmalari shu yerni ochadi.
 *
 * Lug‘at ko‘rinishi va tanlangan so‘zlardan bevosita mashq. Yuklangan hamma bo‘lim
 * (8000, 229 va keyin qo'shilganlar) zich to'r ko'rinishida chiqadi,
 * shunda qaysi so'zni bilish/bilmaslikni bir qarashda belgilash mumkin.
 *
 * So'z bosilganda uchta amal ochiladi:
 *   1. O'rgandim  — so'z HAMMA joydan chiqadi (flashcard, svayp, reels,
 *                   test, bosh sahifa lentasi). `WordState.forPractice`.
 *   2. Saqlash    — "hozir o'rganyapman" ro'yxati.
 *   3. Rang       — o'zi uchun guruhlash; bir xil rangdagilar "Guruhlar"
 *                   bo'limida birga turadi.
 *
 * Kompyuterda sichqoncha so'z ustiga borsa tarjima darhol ko'rinadi
 * (`title` emas, o'z qalqib chiquvchi oynachasi — brauzerning `title`
 * kechikishi ro'yxatni ko'rib chiqishni sekinlashtiradi).
 */
(function () {
  'use strict';

  var LANGS = {
    russian: { name: 'Rus tili', key: 'C' },
    english: { name: 'Ingliz tili', key: 'V' }
  };

  /* `mode` — TEZ REJIM. Bo'sh bo'lsa so'z bosilganda oynacha ochiladi.
     'master' | 'save' | '#rrggbb' bo'lsa esa oynacha OCHILMAYDI, bosilgan
     so'zga o'sha amal darrov qo'llanadi. Yuzlab so'zni tartiblashda har
     safar oynacha ochib yopish juda sekin edi. */
  var B = { lang: 'russian', tab: 'all', q: '', data: null, order: [], mode: '', folder: '', flip: false };

  /* Kategoriya SHU papka ichidami. Bo'sh papka = ildiz = hammasi. */
  function inScope(cat) {
    if (!B.folder) return true;
    return cat === B.folder || String(cat).indexOf(B.folder + '/') === 0;
  }

  /* Guruh sarlavhasi uchun nom: papka ostidagi BIRINCHI bo'lak.
     Ildizda bu odatdagi `topSeg`, papka ichida esa bir pog'ona pastdagi
     nom — aks holda "1-1000" ichida ham guruh "1-8000" deb yozilardi. */
  function groupSeg(cat) {
    if (!B.folder) return topSeg(cat);
    var rest = String(cat).slice(B.folder.length + 1);
    var i = rest.indexOf('/');
    return i < 0 ? (rest || leafSeg(cat)) : rest.slice(0, i);
  }

  function WS() { return window.WordState; }

  /* ---------- Tomonni almashtirish (ru -> uz / uz -> ru) ----------
     Katakchada QAYSI til turishini hal qiladi. Ikki yo'nalish ikki xil
     mashq: chet tilidagi so'zni ko'rib tarjimasini eslash — va aksincha,
     o'zbekchasini ko'rib chet tilidagi so'zni eslash. Ilgari faqat
     birinchisi mumkin edi.

     Tanlov qurilmada saqlanadi: har kirganda qayta bosish zerikarli. */
  var FLIP_KEY = 'vocab_browse_flip_v1';
  function readFlip() {
    try { return localStorage.getItem(FLIP_KEY) === '1'; } catch (e) { return false; }
  }
  function writeFlip(on) {
    try { localStorage.setItem(FLIP_KEY, on ? '1' : '0'); } catch (e) {}
  }

  /* Katakchada ko'rinadigan matn va oynachadagi juftlik shu yerdan
     olinadi — ikkalasi bir joyda tursin, aks holda biri almashib
     ikkinchisi eskisicha qolardi. */
  function faceOf(w) {
    /* Qisqartirish `WordState` da — Lug'at ro'yxati ham AYNI qoidani
       ishlatadi, ikki nusxa bo'lsa biri o'zgarib ikkinchisi qolardi. */
    var ws = WS();
    return B.flip ? ((ws ? ws.firstMeaning(w.uz) : w.uz) || w.ru) : w.ru;
  }
  function backOf(w) {
    return B.flip ? w.ru : w.uz;
  }

  /* Tugma yozuvi: rus bo'limida "RU → UZ", ingliz bo'limida "EN → UZ". */
  function flipLabel() {
    var src = B.lang === 'russian' ? 'RU' : 'EN';
    return B.flip ? 'UZ → ' + src : src + ' → UZ';
  }

  /* ---------- Ma'lumot ---------- */
  /* ---------- Ko'rinish ---------- */
  App.view('vocab_browse', {
    nav: 'languages',
    render: function (page, params) {
      var lang = params.lang === 'english' ? 'english' : 'russian';
      if (B.mode === 'save' && B.lang !== lang) {
        B.mode = '';
        B.quickDestination = null;
      }
      B.lang = lang;
      B.tab = ['all', 'todo', 'saved', 'groups', 'learned'].includes(params.tab) ? params.tab : 'all';
      B.q = params.q || '';
      B.savedPlace = B.tab === 'saved' ? params.place || '' : '';
      B.back = params.back === 'practice' ? 'practice' : '';
      B.savedSelection = null;
      B.searchResult = null;
      B.folder = params.folder || '';
      B.flip = readFlip();

      /* ORTGA QAYERGA.
         Odatda "C" papka sahifasida bosiladi va ortga o'sha papkaga
         qaytiladi. Lekin bitta lug'at ichidan bosilganda `folder` —
         PAPKA emas, kategoriyaning to'liq yo'li; uni `vocab` ga
         uzatsak, mavjud bo'lmagan papka ochilib "Bo'sh papka" chiqardi.
         Shuning uchun chaqiruvchi `back=practice` deb belgilaydi. */
      var backArg = params.back === 'practice'
        ? App.arg({ v: 'vocab_practice', p: { lang: B.lang, cat: B.folder } })
        : App.arg({ v: 'vocab', p: { lang: B.lang, folder: B.folder } });

      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 12px">' +
        '<button class="icon-btn ghost" data-act="go" data-arg=\'' +
        backArg + '\'><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
        /* Sarlavha QAYERDAN kelinganini aytadi. Ilgari doim til nomi
           turardi, endi esa "1-1000" ichidan kirilsa shu yoziladi —
           aks holda ekrandagi so'zlar qaysi to'plamdanligi bilinmasdi. */
        '<h1>' + App.esc(B.folder ? leafSeg(B.folder) : LANGS[B.lang].name) + '</h1>' +
        '<button class="icon-btn ghost vb-mode-btn" id="vb-mode" style="margin-left:auto" ' +
        'title="Tez rejim"><span data-icon="edit" data-icon-size="18"></span></button>' +
        '</div>' +
        '<div id="vb-body"><div class="load-wrap"><div class="spinner"></div></div></div>';
      App.icons(page);

      var modeBtn = page.querySelector('#vb-mode');
      if (modeBtn) modeBtn.onclick = function () { openModePicker(page); };
      syncModeBtn(page);

      var body = page.querySelector('#vb-body');
      function renderData(res) {
        if (!body.isConnected) return;
        if (res.unavailable) {
          body.innerHTML = App.empty({ icon: 'alert', title: 'Lug‘at yuklanmadi', text: 'Ulanishni tekshirib qayta urinib ko‘ring.' }) +
            '<button type="button" class="btn sec">Qayta urinish</button>';
          body.querySelector('button').onclick = App.reload;
          App.icons(body);
          return;
        }
        B.data = res.data;
        var order = new Set(res.order);
        Object.keys(res.data).forEach(function (cat) { order.add(cat); });
        B.order = Array.from(order).filter(inScope);
        paint(page);
      }

      function lexiconDictForScope(lang, scopeFolder) {
        if (!window.Lexicon || typeof window.Lexicon.load !== 'function') return Promise.resolve(null);
        return window.Lexicon.load(lang).then(function (store) {
          if (!store || !store.byBlock) return null;
          var data = Object.create(null);
          var order = [];
          store.byBlock.forEach(function (entries, block) {
            if (scopeFolder && block !== scopeFolder && block.indexOf(scopeFolder + '/') !== 0) return;
            order.push(block);
            data[block] = entries.map(function (e) { return { ru: e.word, uz: e.uz }; });
          });
          return order.length ? { data: data, order: order } : null;
        }).catch(function () { return null; });
      }

      var isLexiconFolder = B.folder === '1-8000' || B.folder.indexOf('1-8000/') === 0;
      var cached = App.vocabData.cached(B.lang);
      if (isLexiconFolder) {
        lexiconDictForScope(B.lang, B.folder).then(function (fast) {
          if (fast) renderData(fast);
          else if (cached) renderData(cached);
          else App.vocabData.get(B.lang).then(renderData);
        });
      } else if (params.back === 'practice' && B.folder) {
        App.vocabData.category(B.lang, B.folder).then(renderData);
      } else if (cached) {
        renderData(cached);
        App.vocabData.get(B.lang);
      } else if (!B.folder) {
        lexiconDictForScope(B.lang, '').then(function (fast) {
          if (fast) renderData(fast);
          App.vocabData.get(B.lang).then(function (full) {
            if (!full || full.unavailable) { if (!fast) renderData(full); return; }
            if (body.isConnected && !B.q) renderData(full);
          });
        });
      } else {
        App.vocabData.get(B.lang).then(renderData);
      }

      bindZoomKeys(page);
      savedRefresh = function () {
        syncModeBtn(page);
        if (B.tab === 'saved' && page.querySelector('#vb-content')) paintContent(page);
      };
      window.addEventListener('remote-storage:refreshed', savedRefresh);
      window.addEventListener('scroll', repositionTip, true);
    },
    leave: function () {
      unbindZoomKeys();
      window.removeEventListener('remote-storage:refreshed', savedRefresh);
      window.removeEventListener('scroll', repositionTip, true);
      hideTip();
      if (tipEl) tipEl.remove();
      tipEl = null;
      savedRefresh = null;
    }
  });

  var savedRefresh = null;
  var zoomKeyHandler = null;
  function unbindZoomKeys() {
    if (zoomKeyHandler) {
      window.removeEventListener('keydown', zoomKeyHandler, true);
      zoomKeyHandler = null;
    }
  }
  function stepZoom(page, delta) {
    var cur = typeof B.scale === 'number' ? B.scale : readViewCfg().scale;
    var next = delta === 0 ? 1 : Math.round(Math.min(2.5, Math.max(0.7, cur + delta)) * 10) / 10;
    B.scale = next;
    writeViewCfg({ style: B.viewStyle || 'words', cols: B.cols || 0, scale: B.scale });
    applyGridPrefs(App.el('vb-content'));
    var lbl = App.el('vb-zoom-val');
    if (lbl) lbl.textContent = Math.round(B.scale * 100) + '%';
    var btn = App.el('vb-flip');
    if (btn) {
      btn.classList.toggle('flipped', B.flip || B.viewStyle === 'dict' || B.cols > 0 || B.scale !== 1);
      var t = btn.querySelector('.vb-flip-txt');
      if (t) t.textContent = viewBtnLabel();
    }
    App.toast('Shrift: ' + Math.round(B.scale * 100) + '%');
  }
  function bindZoomKeys(page) {
    unbindZoomKeys();
    zoomKeyHandler = function (e) {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      var k = e.key;
      if (k === '+' || k === '=' || k === 'Add') {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(page, 0.1);
      } else if (k === '-' || k === '_' || k === 'Subtract') {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(page, -0.1);
      } else if (k === '0') {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(page, 0);
      }
    };
    window.addEventListener('keydown', zoomKeyHandler, true);
  }

  var VIEW_CFG_KEY = 'vb_view_cfg_v1';
  function readViewCfg() {
    try {
      var raw = JSON.parse(localStorage.getItem(VIEW_CFG_KEY) || '{}') || {};
      var sc = Number(raw.scale);
      return {
        style: raw.style === 'dict' ? 'dict' : 'words',
        cols: Number.isInteger(raw.cols) && raw.cols >= 0 && raw.cols <= 10 ? raw.cols : 0,
        scale: Number.isFinite(sc) && sc >= 0.7 && sc <= 2.5 ? Math.round(sc * 10) / 10 : 1
      };
    } catch (_) {
      return { style: 'words', cols: 0, scale: 1 };
    }
  }
  function writeViewCfg(cfg) {
    try { localStorage.setItem(VIEW_CFG_KEY, JSON.stringify({ style: cfg.style, cols: cfg.cols, scale: cfg.scale || 1 })); } catch (_) {}
  }

  function viewBtnLabel() {
    var langTxt = flipLabel();
    var styleTxt = B.viewStyle === 'dict' ? 'Lug‘at' : langTxt;
    var parts = [styleTxt];
    if (B.viewStyle === 'dict') parts.push(langTxt);
    if (B.cols > 0) parts.push(B.cols + ' ustun');
    if (B.scale && B.scale !== 1) parts.push(Math.round(B.scale * 100) + '%');
    return parts.join(' · ');
  }

  function applyGridPrefs(host) {
    if (!host) return;
    host.classList.toggle('vb-is-dict', B.viewStyle === 'dict');
    host.style.setProperty('--vb-scale', String(B.scale || 1));
    if (B.cols > 0) {
      host.classList.add('vb-custom-cols');
      host.setAttribute('data-cols', String(B.cols));
      host.style.setProperty('--vb-cols', String(B.cols));
    } else {
      host.classList.remove('vb-custom-cols');
      host.removeAttribute('data-cols');
      host.style.removeProperty('--vb-cols');
    }
  }

  function openViewSettings(page) {
    var isEn = B.lang === 'english';
    var fLabel = isEn ? 'EN → UZ' : 'RU → UZ';
    var rLabel = isEn ? 'UZ → EN' : 'UZ → RU';
    var colChoices = [0, 1, 2, 3, 4, 5, 6, 8, 10];
    var pct = Math.round((B.scale || 1) * 100);
    var html =
      '<div class="vb-cfg">' +
        '<div class="vb-cfg-sec">' +
          '<div class="vb-cfg-lbl">Ko‘rinish uslubi</div>' +
          '<div class="vb-cfg-row">' +
            '<button type="button" class="vb-cfg-pill' + (B.viewStyle === 'words' ? ' active' : '') + '" data-vstyle="words">Faqat so‘zlar</button>' +
            '<button type="button" class="vb-cfg-pill' + (B.viewStyle === 'dict' ? ' active' : '') + '" data-vstyle="dict">Lug‘at (tarjima bilan)</button>' +
          '</div>' +
        '</div>' +
        '<div class="vb-cfg-sec">' +
          '<div class="vb-cfg-lbl">Til yo‘nalishi</div>' +
          '<div class="vb-cfg-row">' +
            '<button type="button" class="vb-cfg-pill' + (!B.flip ? ' active' : '') + '" data-vflip="0">' + fLabel + '</button>' +
            '<button type="button" class="vb-cfg-pill' + (B.flip ? ' active' : '') + '" data-vflip="1">' + rLabel + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="vb-cfg-sec">' +
          '<div class="vb-cfg-lbl">Ustunlar soni</div>' +
          '<div class="vb-cfg-row is-wrap">' +
            colChoices.map(function (n) {
              return '<button type="button" class="vb-cfg-pill is-num' + (B.cols === n ? ' active' : '') + '" data-vcols="' + n + '">' + (n === 0 ? 'Avto' : n) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="vb-cfg-sec">' +
          '<div class="vb-cfg-lbl">Shrift masshtabi (Ctrl/Alt + / − / 0)</div>' +
          '<div class="vb-cfg-row">' +
            '<button type="button" class="vb-cfg-pill is-num" data-vzoom="-0.1" aria-label="Kichraytirish">−</button>' +
            '<button type="button" class="vb-cfg-pill" id="vb-zoom-val" data-vzoom="0" title="100% ga qaytarish">' + pct + '%</button>' +
            '<button type="button" class="vb-cfg-pill is-num" data-vzoom="0.1" aria-label="Kattalashtirish">+</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    var sh = App.sheet(html, { title: 'Ko‘rinish sozlamalari' });
    sh.addEventListener('click', function (ev) {
      var zBtn = ev.target.closest('[data-vzoom]');
      if (zBtn) {
        stepZoom(page, parseFloat(zBtn.getAttribute('data-vzoom')));
        return;
      }
      var stBtn = ev.target.closest('[data-vstyle]');
      if (stBtn) {
        B.viewStyle = stBtn.getAttribute('data-vstyle') === 'dict' ? 'dict' : 'words';
        writeViewCfg({ style: B.viewStyle, cols: B.cols, scale: B.scale });
        sh.querySelectorAll('[data-vstyle]').forEach(function (b) { b.classList.toggle('active', b === stBtn); });
        syncViewUi(page);
        return;
      }
      var flBtn = ev.target.closest('[data-vflip]');
      if (flBtn) {
        B.flip = flBtn.getAttribute('data-vflip') === '1';
        writeFlip(B.flip);
        sh.querySelectorAll('[data-vflip]').forEach(function (b) { b.classList.toggle('active', b === flBtn); });
        syncViewUi(page);
        return;
      }
      var colBtn = ev.target.closest('[data-vcols]');
      if (colBtn) {
        B.cols = parseInt(colBtn.getAttribute('data-vcols'), 10) || 0;
        writeViewCfg({ style: B.viewStyle, cols: B.cols, scale: B.scale });
        sh.querySelectorAll('[data-vcols]').forEach(function (b) { b.classList.toggle('active', b === colBtn); });
        syncViewUi(page);
      }
    });
  }

  function syncViewUi(page) {
    var btn = App.el('vb-flip');
    if (btn) {
      btn.classList.toggle('flipped', B.flip || B.viewStyle === 'dict' || B.cols > 0 || (B.scale && B.scale !== 1));
      var t = btn.querySelector('.vb-flip-txt');
      if (t) t.textContent = viewBtnLabel();
    }
    paintContent(page);
  }

  function paint(page) {
    var cfg = readViewCfg();
    if (B.viewStyle === undefined) B.viewStyle = cfg.style;
    if (B.cols === undefined) B.cols = cfg.cols;
    if (B.scale === undefined) B.scale = cfg.scale;
    var box = App.el('vb-body'); if (!box) return;
    box.innerHTML =
      '<div class="vb-tabs">' +
        tabBtn('all', 'Lug\'at') +
        /* "Yodlanmaganlar" — "O'rganilganlar" ning TESKARISI. Ro'yxatda
           eng ko'p kerak bo'ladigan ko'rinish aynan shu: qaysi so'z hali
           qolganini ko'rish. Shuning uchun u "Lug'at" dan keyin, birinchi
           o'ringa qo'yildi. */
        tabBtn('todo', 'Yodlanmaganlar') +
        tabBtn('saved', 'Saqlanganlar') +
        tabBtn('groups', 'Guruhlar') +
        tabBtn('learned', 'O\'rganilganlar') +
      '</div>' +
      /* Chapda — yagona ko'rinish sozlamalari (uslub, ustunlar, RU/UZ),
         o'ngda — qidiruv. */
      '<div class="vb-bar">' +
        '<button type="button" class="vb-flip' + ((B.flip || B.viewStyle === 'dict' || B.cols > 0) ? ' flipped' : '') + '" id="vb-flip" ' +
          'aria-label="Ko\'rinish sozlamalari" title="Uslub, ustunlar va til yo\'nalishi">' +
          '<span class="vb-flip-ic" data-icon="sliders" data-icon-size="14"></span>' +
          '<span class="vb-flip-txt">' + App.esc(viewBtnLabel()) + '</span>' +
        '</button>' +
        '<button type="button" class="vb-practice" id="vb-practice" aria-haspopup="dialog">' +
          '<span data-icon="zap" data-icon-size="16" aria-hidden="true"></span><span>Mashq qilish</span></button>' +
        '<div class="vb-search">' +
          '<span data-icon="search" data-icon-size="15"></span>' +
          '<input class="vb-inp" id="vb-q" placeholder="So\'z qidirish..." value="' + App.esc(B.q) + '">' +
        '</div>' +
      '</div>' +
      '<div id="vb-content"></div>';
    App.icons(box);

    box.querySelectorAll('.vb-tab').forEach(function (t) {
      t.onclick = function () {
        B.tab = t.getAttribute('data-t');
        B.savedSelection = null;
        paint(page);
      };
    });

    var flipBtn = box.querySelector('#vb-flip');
    if (flipBtn) flipBtn.onclick = function () {
      openViewSettings(page);
    };

    var practice = box.querySelector('#vb-practice');
    var inp = box.querySelector('#vb-q');
    practice.onclick = function () {
      if (B.q !== inp.value) {
        B.q = inp.value;
        B.searchResult = null;
        paintContent(page);
      }
      openPractice();
    };
    if (inp) {
      var timer = null;
      function searchMore(term) {
        if (B.folder || B.tab !== 'all' || term.length < 2) return;
        App.vocabData.search(B.lang, term).then(function (result) {
          if (!result || !inp.isConnected || inp.value.trim() !== term) return;
          B.searchResult = result;
          paintContent(page);
        });
      }
      inp.oninput = function () {
        clearTimeout(timer);
        B.searchResult = null;
        timer = setTimeout(function () {
          if (!inp.isConnected) return;
          B.q = inp.value;
          paintContent(page);
          searchMore(B.q.trim());
        }, 180);
      };
      if (B.q && !B.searchResult) searchMore(B.q.trim());
    }
    paintContent(page);
  }

  function openPractice() {
    var words = B.practiceWords;
    if (!words.length) {
      App.toast('Mashq qilish uchun mos so‘z yo‘q.');
      return;
    }
    var placeName = B.tab === 'saved' && B.savedPlace
      ? readSavedPlaces().places.find(function (place) { return place.id === B.savedPlace; })?.name
      : '';
    var title = placeName || (B.folder ? leafSeg(B.folder) : LANGS[B.lang].name);
    var filter = document.querySelector('.vb-tab.active');
    var sheet = App.sheet(
      '<p class="muted vb-practice-scope">' + App.esc(filter ? filter.textContent : '') +
      ' · ' + words.length + ' ta so‘z</p><div class="vb-practice-modes">' +
      App.vocabData.practiceMethods.map(function (method) {
        return '<button type="button" class="btn ' + method[3] + '" data-practice="' + method[0] +
          '"><span data-icon="' + method[1] + '" data-icon-size="16" aria-hidden="true"></span>' +
          App.esc(method[2]) + '</button>';
      }).join('') + '</div>',
      { title: 'Mashq qilish' }
    );
    sheet.addEventListener('click', function (event) {
      var button = event.target.closest('[data-practice]');
      if (!button) return;
      var id = App.vocabData.startBrowsePractice(words, title, {
        lang: B.lang, folder: B.folder, tab: B.tab, q: B.q, place: B.savedPlace, back: B.back
      }, B.flip);
      App.closeSheet();
      App.go(button.dataset.practice, { lang: B.lang, browse: id });
    });
  }

  function tabBtn(id, label) {
    return '<button class="vb-tab' + (B.tab === id ? ' active' : '') + '" data-t="' + id + '">' +
      App.esc(label) + '</button>';
  }

  function matches(w) {
    if (!B.q) return true;
    var q = B.q.toLowerCase();
    return (w.ru || '').toLowerCase().indexOf(q) >= 0 ||
           (w.uz || '').toLowerCase().indexOf(q) >= 0;
  }

  function paintContent(page) {
    hideTip();
    var host = App.el('vb-content'); if (!host) return;
    applyGridPrefs(host);
    B.practiceWords = [];
    B.practiceCategories = new WeakMap();
    [B.data, B.searchResult && B.searchResult.data].filter(Boolean).forEach(function (data) {
      Object.keys(data).forEach(function (cat) {
        data[cat].forEach(function (word) { B.practiceCategories.set(word, cat); });
      });
    });
    if (B.tab === 'saved') return paintSaved(host, page);
    if (B.tab === 'groups') return paintGroups(host, page);
    if (B.tab === 'learned') return paintMastery(host, page, true);
    if (B.tab === 'todo') return paintMastery(host, page, false);
    paintAll(host, page);
  }

  /* Bir so'z katakchasi. `data-ru` — amallar shu orqali topadi. */
  function chip(w) {
    B.practiceWords.push(Object.assign({}, w, { cat: B.practiceCategories.get(w) || null }));
    var ws = WS();
    var mastered = ws && ws.isMastered(w.ru);
    var saved = ws && ws.isSaved(w.ru);
    var color = ws ? ws.colorOf(w.ru) : '';
    var style = color ? ' style="--wcolor:' + color + '"' : '';

    if (B.viewStyle === 'dict') {
      var primary = B.flip ? (w.uz || w.ru) : (w.ru || '');
      var secondary = B.flip ? (w.ru || '') : (w.uz || '');
      var dcls = 'vb-w is-dict' + (mastered ? ' done' : '') + (saved ? ' saved' : '') + (color ? ' tinted' : '');
      return '<button type="button" class="' + dcls + '" data-ru="' + App.esc(w.ru) + '"' + style + '>' +
        '<span class="vb-w-main">' + App.esc(primary) + '</span>' +
        '<span class="vb-w-sub">' + App.esc(secondary) + '</span>' +
        '</button>';
    }

    var face = faceOf(w);
    var n = (face || '').length;
    var sizeCls = n >= 16 ? ' len-l' : (n >= 11 ? ' len-m' : '');
    var cls = 'vb-w' + sizeCls + (mastered ? ' done' : '') + (saved ? ' saved' : '');
    return '<button type="button" class="' + cls + (color ? ' tinted' : '') + '" data-ru="' + App.esc(w.ru) + '"' +
      style + '>' + App.esc(face) + '</button>';
  }

  /* "1-8000/1-1000/1-100" -> guruh "1-8000", bo'lim "1-100".
     To'liq yo'lni sarlavha qilib yozish o'qishga qiyin va takroriy edi. */
  function topSeg(cat) {
    var i = String(cat || '').indexOf('/');
    return i < 0 ? cat : cat.slice(0, i);
  }
  function leafSeg(cat) {
    var i = String(cat || '').lastIndexOf('/');
    return i < 0 ? cat : cat.slice(i + 1);
  }

  function paintAll(host, page) {
    /* Har lug'at ALOHIDA guruh bo'ladi: ilgari 8000 ning bo'limlari va
       229 lik ro'yxat ketma-ket oqib ketardi va qaysi lug'at qayerda
       tugaganini bilib bo'lmasdi. */
    var groups = [], byTop = {};
    var data = B.searchResult && B.q ? B.searchResult.data : B.data;
    var order = B.searchResult && B.q ? B.searchResult.order : B.order;
    order.forEach(function (cat) {
      var words = (data[cat] || []).filter(matches);
      if (!words.length) return;
      var top = groupSeg(cat);
      if (!byTop[top]) { byTop[top] = { name: top, secs: [], total: 0 }; groups.push(byTop[top]); }
      byTop[top].secs.push({ cat: cat, leaf: leafSeg(cat), words: words });
      byTop[top].total += words.length;
    });

    if (!groups.length) {
      /* Ikki xil bo'shlik bor va ularni ajratish kerak: qidiruv natija
         bermadimi, yoki bu papkada umuman so'z yo'qmi (qulflangan yoki
         hali to'ldirilmagan). Bitta "Topilmadi" ikkalasiga ham yaramasdi. */
      host.innerHTML = B.q
        ? App.empty({ icon: 'search', title: 'Topilmadi',
                      text: '"' + B.q + '" bo\'yicha so\'z yo\'q. Boshqa so\'z kiritib ko\'ring.' })
        : App.empty({ icon: 'list', title: 'Bo\'sh',
                      text: 'Bu bo\'limda ko\'rsatiladigan so\'z yo\'q — qulflangan yoki hali to\'ldirilmagan.' });
      App.icons(host);
      return;
    }

    host.innerHTML = groups.map(function (g) {
      /* Bitta bo'limli lug'at (masalan 229 lik) — ortiqcha ichki sarlavha
         berilmaydi, guruh sarlavhasining o'zi yetarli. */
      var single = g.secs.length === 1 && g.secs[0].leaf === g.name;
      return '<div class="vb-group">' +
        '<div class="vb-group-h"><span>' + App.esc(g.name) + '</span>' +
        '<i>' + g.total + ' so\'z</i></div>' +
        g.secs.map(function (sec) {
          return '<div class="vb-sec">' +
            (single ? '' :
              '<div class="vb-sec-h"><span>' + App.esc(sec.leaf) + '</span>' +
              '<i>' + sec.words.length + '</i></div>') +
            '<div class="vb-grid">' + sec.words.map(chip).join('') + '</div></div>';
        }).join('') +
        '</div>';
    }).join('');
    App.icons(host);
    bindWords(host, page);
  }

  function allWords() {
    var out = [];
    B.order.forEach(function (c) { (B.data[c] || []).forEach(function (w) { out.push(w); }); });
    if (B.searchResult && B.tab === 'all') {
      var seen = new Set(out.map(function (word) { return word.ru; }));
      B.searchResult.order.forEach(function (cat) {
        (B.searchResult.data[cat] || []).forEach(function (word) {
          if (!seen.has(word.ru)) { seen.add(word.ru); out.push(word); }
        });
      });
    }
    return out;
  }

  /* Jildlar til bo‘yicha saqlanadi. Eski xatcho‘plar ro‘yxati so‘zning
     saqlanganligini belgilaydi, bu kalit esa faqat uning joyini yozadi. */
  function readSavedPlaces() {
    var value;
    try { value = JSON.parse(localStorage.getItem(savedPlacesKey()) || '{}'); } catch (e) {}
    value = value || {};
    return {
      places: Array.isArray(value.places) ? value.places : [],
      words: Object.assign(Object.create(null), value.words)
    };
  }

  function savedPlacesKey() {
    return 'vocab_saved_places_v1_' + B.lang;
  }

  function writeSavedPlaces(state) {
    try {
      localStorage.setItem(savedPlacesKey(), JSON.stringify(state));
      return true;
    } catch (e) {
      App.toast('O‘zgarishni saqlab bo‘lmadi. Qayta urinib ko‘ring.');
      return false;
    }
  }

  function savedPlacePath(place, byId) {
    var path = [];
    while (place) {
      path.unshift(place.name);
      place = byId.get(place.parent);
    }
    return path;
  }

  function savedButton(action, icon, label) {
    return '<button type="button" class="vb-cfg-pill vb-saved-btn" data-saved-action="' + action + '">' +
      '<span data-icon="' + icon + '" data-icon-size="15"></span>' + label + '</button>';
  }

  function paintSaved(host, page) {
    var ws = WS();
    var savedWords = new Set(ws ? ws.savedList() : []);
    var state = readSavedPlaces();
    var byId = new Map(state.places.map(function (place) { return [place.id, place]; }));
    if (B.savedPlace && !byId.has(B.savedPlace)) {
      B.savedPlace = '';
      B.savedSelection = null;
    }
    var current = byId.get(B.savedPlace);
    var seen = new Set();
    var words = allWords().filter(function (w) {
      var location = byId.has(state.words[w.ru]) ? state.words[w.ru] : '';
      if (!savedWords.has(w.ru) || location !== B.savedPlace || !matches(w) || seen.has(w.ru)) return false;
      seen.add(w.ru);
      return true;
    });

    /* Nomlangan guruhda asosiy lug‘atda topilmagan saqlangan so‘zlar
       ham turadi, masalan kitob mashqlaridan olingan fe’llar. */
    if (current && current.kind === 'group') {
      savedWords.forEach(function (word) {
        if (state.words[word] !== current.id || seen.has(word)) return;
        var entry = { ru: word, uz: '' };
        if (!matches(entry)) return;
        seen.add(word);
        words.push(entry);
      });
    }

    var selection = B.savedSelection;
    if (selection) selection.forEach(function (word) { if (!seen.has(word)) selection.delete(word); });
    var toolbar = '<div class="vb-saved-tools">';
    if (current) {
      toolbar += savedButton('parent', 'arrowLeft', 'Orqaga') +
        '<span class="vb-saved-path">' + App.esc(savedPlacePath(current, byId).join(' / ')) + '</span>';
    }
    if (!current) toolbar += savedButton('group', 'plus', 'Yangi guruh');
    else if (current.kind === 'group') toolbar += savedButton('manage', 'moreH', 'Guruh amallari');
    if (selection) {
      toolbar += savedButton('all', 'check', 'Barchasini tanlash') +
        savedButton('move', 'folder', 'Ko‘chirish (' + selection.size + ')') +
        savedButton('cancel', 'x', 'Bekor qilish');
    } else if (words.length) {
      toolbar += savedButton('select', 'check', 'Tanlash');
    }
    toolbar += '</div>';

    var children = state.places.filter(function (place) { return place.parent === B.savedPlace; });
    var counts = new Map();
    savedWords.forEach(function (word) {
      var placeId = state.words[word];
      if (placeId) counts.set(placeId, (counts.get(placeId) || 0) + 1);
    });
    var placesHtml = children.map(function (place) {
      var id = App.esc(place.id);
      var name = App.esc(place.name);
      var count = counts.get(place.id) || 0;
      var menu = place.kind === 'group'
        ? '<span class="vb-saved-place-count" title="' + count + ' ta so‘z">' + count + '</span>' +
          '<button type="button" class="icon-btn ghost vb-saved-place-menu" data-saved-manage="' + id + '"' +
          ' aria-label="' + name + ' guruhi amallari" aria-haspopup="dialog">' +
          '<span data-icon="moreH" data-icon-size="20"></span></button>'
        : '';
      return '<div class="vb-saved-place-row">' +
        '<button type="button" class="vb-saved-place" data-saved-place="' + id + '">' +
        '<span data-icon="' + (place.kind === 'folder' ? 'folder' : 'list') + '" data-icon-size="17"></span>' +
        '<span>' + name + '</span></button>' + menu + '</div>';
    }).join('');
    var content = words.length
      ? '<div class="vb-sec"><div class="vb-sec-h"><span>' + (current ? 'So‘zlar' : 'Hozir o‘rganyapman') +
        '</span><i>' + words.length + '</i></div><div class="vb-grid">' + words.map(chip).join('') + '</div></div>'
      : App.empty({
        icon: B.q ? 'search' : 'bookmark',
        title: B.q ? 'So‘z topilmadi' : 'Saqlangan so‘z yo‘q',
        text: !B.q && !current && !children.length
          ? 'Lug‘atdan so‘z tanlab, «Saqlash» tugmasini bosing.' : ''
      });

    host.innerHTML = toolbar + (placesHtml ? '<div class="vb-saved-places">' + placesHtml + '</div>' : '') + content;
    App.icons(host);

    function visit(id) {
      B.savedPlace = id;
      B.savedSelection = null;
      B.q = '';
      var input = page.querySelector('#vb-q');
      if (input) input.value = '';
      paintContent(page);
    }

    host.querySelectorAll('[data-saved-place]').forEach(function (button) {
      button.onclick = function () { visit(button.dataset.savedPlace); };
    });
    host.querySelectorAll('[data-saved-manage]').forEach(function (button) {
      button.onclick = function () { openSavedGroupActions(page, byId.get(button.dataset.savedManage), visit); };
    });
    var actions = {
      parent: function () { visit(current.parent); },
      group: function () { openSavedGroupForm(page); },
      manage: function () { openSavedGroupActions(page, current, visit); },
      select: function () { B.savedSelection = new Set(); paintContent(page); },
      cancel: function () { B.savedSelection = null; paintContent(page); },
      all: function () { B.savedSelection = new Set(seen); paintContent(page); },
      move: function () { openSavedMove(Array.from(selection), page); }
    };
    host.querySelectorAll('[data-saved-action]').forEach(function (button) {
      button.onclick = actions[button.dataset.savedAction];
    });

    if (!selection) {
      bindWords(host, page);
      return;
    }

    var selectAll = host.querySelector('[data-saved-action="all"]');
    var move = host.querySelector('[data-saved-action="move"]');
    function syncSelection() {
      selectAll.disabled = selection.size === words.length;
      move.disabled = selection.size === 0;
      move.lastChild.textContent = 'Ko‘chirish (' + selection.size + ')';
    }
    syncSelection();
    var byWord = new Map(words.map(function (entry) { return [entry.ru, entry]; }));
    host.querySelectorAll('.vb-w').forEach(function (button) {
      var word = button.dataset.ru;
      bindWordTip(button, byWord.get(word));
      button.setAttribute('aria-pressed', String(selection.has(word)));
      button.onclick = function () {
        if (selection.has(word)) selection.delete(word); else selection.add(word);
        button.setAttribute('aria-pressed', String(selection.has(word)));
        syncSelection();
      };
    });
  }

  function openSavedGroupActions(page, group, visit) {
    var sh = App.sheet(
      '<div class="vb-saved-tools">' +
      savedButton('rename', 'edit', 'Nomini o‘zgartirish') +
      savedButton('delete', 'trash', 'Guruhni o‘chirish') +
      '</div>',
      { title: group.name }
    );
    sh.querySelector('[data-saved-action="rename"]').onclick = function () {
      openSavedGroupForm(page, group);
    };
    sh.querySelector('[data-saved-action="delete"]').onclick = function () {
      App.confirm('«' + group.name + '» guruhi o‘chirilsinmi? So‘zlar «Hozir o‘rganyapman» ro‘yxatiga qaytadi.', function () {
        var state = readSavedPlaces();
        var index = state.places.findIndex(function (place) {
          return place.id === group.id && place.kind === 'group';
        });
        if (index < 0) {
          App.toast('Guruh topilmadi.');
          visit('');
          return;
        }
        state.places.splice(index, 1);
        /* Joylashuvni olib tashlash xatcho‘plar ro‘yxatiga tegmaydi. */
        Object.keys(state.words).forEach(function (word) {
          if (state.words[word] === group.id) delete state.words[word];
        });
        if (!writeSavedPlaces(state)) return;
        syncModeBtn(page);
        visit('');
        App.toast('Guruh o‘chirildi.');
      }, { title: 'Guruhni o‘chirish', yes: 'O‘chirish', danger: true });
    };
  }

  function openSavedGroupForm(page, group) {
    var sh = App.sheet(
      '<form><label class="field"><span>Guruh nomi</span><input class="input" name="placeName" maxlength="80" required></label>' +
      '<div class="btn-row"><button type="button" class="btn sec" data-act="closeSheet">Bekor</button>' +
      '<button type="submit" class="btn">' + (group ? 'Saqlash' : 'Yaratish') + '</button></div></form>',
      { title: group ? 'Guruh nomini o‘zgartirish' : 'Yangi guruh' }
    );
    var form = sh.querySelector('form');
    if (group) form.elements.placeName.value = group.name;
    bindSavedGroupForm(form, function () {
      App.closeSheet();
      syncModeBtn(page);
      paintContent(page);
      if (group) App.toast('Guruh nomi yangilandi.');
    }, group && group.id);
  }

  function bindSavedGroupForm(form, onSaved, groupId) {
    var input = form.elements.placeName;
    input.setCustomValidity('');
    input.oninput = function () { input.setCustomValidity(''); };
    form.onsubmit = function (event) {
      event.preventDefault();
      var name = input.value.trim().normalize('NFC');
      var state = readSavedPlaces();
      var group = groupId && state.places.find(function (place) {
        return place.id === groupId && place.kind === 'group';
      });
      if (groupId && !group) {
        App.toast('Guruh topilmadi.');
        return;
      }
      var parent = group ? group.parent : '';
      if (!name || state.places.some(function (place) {
        return place.id !== groupId && place.parent === parent &&
          place.name.normalize('NFC').toLowerCase() === name.toLowerCase();
      })) {
        input.setCustomValidity(name ? 'Bu nom band.' : 'Nom kiriting.');
        input.reportValidity();
        return;
      }
      if (group) {
        group.name = name;
      } else {
        group = { id: crypto.randomUUID(), parent: '', name: name, kind: 'group' };
        state.places.push(group);
      }
      if (writeSavedPlaces(state)) onSaved(group);
    };
    input.focus();
  }

  function savedGroups(places) {
    var byId = new Map(places.map(function (place) { return [place.id, place]; }));
    return places.filter(function (place) { return place.kind === 'group'; }).map(function (group) {
      return { id: group.id, label: savedPlacePath(group, byId).join(' / ') };
    }).sort(function (a, b) { return a.label.localeCompare(b.label, 'uz'); });
  }

  function savedDestinationSelect(destinations) {
    return '<select class="input" name="destination" required><option value="">Joy tanlang</option>' +
      destinations.map(function (destination) {
        return '<option value="place:' + App.esc(destination.id) + '">' + App.esc(destination.label) + '</option>';
      }).join('') + '</select>';
  }

  function openSavedMove(words, page) {
    var destinations = savedGroups(readSavedPlaces().places).filter(function (group) {
      return group.id !== B.savedPlace;
    });
    if (B.savedPlace) destinations.unshift({ id: '', label: 'Saqlanganlar bosh sahifasi' });
    if (!destinations.length) {
      App.toast('Avval guruh yarating.');
      return;
    }

    var sh = App.sheet(
      '<form><label class="field"><span>Qayerga ko‘chirilsin?</span>' +
      savedDestinationSelect(destinations) + '</label>' +
      '<div class="btn-row"><button type="button" class="btn sec" data-act="closeSheet">Bekor</button>' +
      '<button type="submit" class="btn">Ko‘chirish</button></div></form>',
      { title: words.length === 1 ? words[0] + ' · Ko‘chirish' : words.length + ' ta so‘zni ko‘chirish' }
    );
    var form = sh.querySelector('form');
    form.onsubmit = function (event) {
      event.preventDefault();
      var destination = form.elements.destination.value.slice(6);
      var latest = readSavedPlaces();
      if (destination && !latest.places.some(function (place) { return place.id === destination && place.kind === 'group'; })) {
        App.toast('Tanlangan joy topilmadi.');
        return;
      }
      var savedWords = new Set(WS().savedList());
      var moved = 0;
      words.forEach(function (word) {
        if (!savedWords.has(word) || (latest.words[word] || '') === destination) return;
        if (destination) latest.words[word] = destination; else delete latest.words[word];
        moved++;
      });
      if (moved && !writeSavedPlaces(latest)) return;
      B.savedSelection = null;
      App.closeSheet();
      App.toast(moved ? moved + ' ta so‘z ko‘chirildi.' : 'Ko‘chiriladigan so‘z qolmadi.');
      paintContent(page);
    };
  }

  function paintGroups(host, page) {
    var ws = WS(); if (!ws) return;
    var byColor = ws.byColor();
    var keys = Object.keys(byColor);
    if (!keys.length) {
      host.innerHTML = App.empty({
        icon: 'star', title: 'Guruh yo\'q',
        text: 'So\'zni tanlab rang bering — bir xil rangli so\'zlar shu yerda birga turadi.'
      });
      App.icons(host); return;
    }
    var index = {};
    allWords().forEach(function (w) { index[w.ru] = w; });

    var html = '';
    ws.COLORS.forEach(function (c) {
      var list = (byColor[c.hex] || [])
        .map(function (ru) { return index[ru] || { ru: ru, uz: '' }; })
        .filter(matches);
      if (!list.length) return;
      html += '<div class="vb-sec">' +
        '<div class="vb-sec-h"><span class="vb-dot" style="background:' + c.hex + '"></span>' +
        '<span>' + App.esc(c.name) + '</span><i>' + list.length + '</i></div>' +
        '<div class="vb-grid">' + list.map(chip).join('') + '</div></div>';
    });
    host.innerHTML = html;
    bindWords(host, page);
  }

  /* ---------- So'z bilan ishlash ---------- */
  function bindWords(host, page) {
    var index = {};
    allWords().forEach(function (w) { index[w.ru] = w; });

    host.querySelectorAll('.vb-w').forEach(function (el) {
      var ru = el.getAttribute('data-ru');
      var w = index[ru] || { ru: ru, uz: '' };
      var timer = null, fired = false, sx = 0, sy = 0;

      function stop() {
        if (timer) { clearTimeout(timer); timer = null; }
        el.classList.remove('vb-holding');
      }

      el.addEventListener('pointerdown', function (e) {
        if (e.button != null && e.button !== 0) return;
        sx = e.clientX; sy = e.clientY;
        fired = false;
        el.classList.add('vb-holding');
        timer = setTimeout(function () {
          fired = true;
          stop();
          try { if (navigator.vibrate) navigator.vibrate(30); } catch (ex) {}
          var ws = WS();
          if (ws) {
            var on = ws.toggleMastered(w.ru);
            el.classList.toggle('done', on);
            if (on) el.classList.remove('saved');
            App.toast(on ? '✓ Yodlangan: ' + w.ru : 'Yodlanganlik olindi: ' + w.ru);
            if (B.tab === 'saved') paintContent(page);
          }
        }, 550);
      });

      el.addEventListener('pointermove', function (e) {
        if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) stop();
      });

      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        el.addEventListener(ev, stop);
      });

      bindWordTip(el, w);

      el.onclick = function (e) {
        if (fired) {
          fired = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        e.stopPropagation();
        hideTip();
        /* Tez rejim yoqilgan bo'lsa oynacha ochilmaydi — amal darrov
           qo'llanadi va ro'yxat joyida yangilanadi. */
        if (B.mode) {
          applyMode(w.ru, el, page);
          if (B.tab === 'saved') paintContent(page);
          return;
        }
        openActions(el, w, page);
      };
    });
  }

  /* Saqlangan yoki ranglangan so‘z joriy lug‘at bo‘limidan tashqarida
     bo‘lsa, tarjimasini kitobdan yoki to‘liq lug‘atdan olamiz. */
  var dictionaryIndexes = new WeakMap();
  function resolveTranslation(word) {
    if (word.uz) return Promise.resolve(word.uz);
    var lang = B.lang;
    var dict = App.vocabData;
    var book = lang === 'russian' && dict.bookVerbTranslations
      ? dict.bookVerbTranslations() : Promise.resolve(new Map());
    return book.then(function (entries) {
      if (entries.has(word.ru)) return entries.get(word.ru);
      return dict.get(lang).then(function (data) {
        if (!data || data.unavailable) return '';
        var index = dictionaryIndexes.get(data);
        if (!index) {
          index = new Map();
          Object.keys(data.data).forEach(function (category) {
            data.data[category].forEach(function (entry) {
              if (entry.uz && !index.has(entry.ru)) index.set(entry.ru, entry.uz);
            });
          });
          dictionaryIndexes.set(data, index);
        }
        return index.get(word.ru) || '';
      });
    }).catch(function () { return ''; });
  }

  var tipEl = null;
  var tipAnchor = null;
  function bindWordTip(el, word) {
    el.onpointerenter = function (event) {
      if (event.pointerType !== 'touch') showTip(el, word);
    };
    el.onpointerleave = hideTip;
    el.onfocus = function () {
      if (el.matches(':focus-visible')) showTip(el, word);
    };
    el.onblur = hideTip;
  }

  function showTip(el, word) {
    tipAnchor = el;
    if (word.uz) renderTip(word);
    else resolveTranslation(word).then(function (translation) {
      if (translation && tipAnchor === el && el.isConnected) {
        renderTip({ ru: word.ru, uz: translation });
      }
    });
  }

  function renderTip(word) {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'vb-pop';
      tipEl.id = 'vb-pop';
      tipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tipEl);
    }
    tipEl.innerHTML = '<b>' + App.esc(faceOf(word)) + '</b><span>' + App.esc(backOf(word)) + '</span>';
    tipEl.hidden = false;
    repositionTip();
  }

  function repositionTip() {
    if (!tipEl || tipEl.hidden || !tipAnchor) return;
    var r = tipAnchor.getBoundingClientRect();
    if (!tipAnchor.isConnected || r.bottom < 0 || r.top > window.innerHeight) {
      hideTip();
      return;
    }
    tipEl.style.left = '0px';
    tipEl.style.top = '0px';
    var pop = tipEl.getBoundingClientRect();
    var left = Math.max(8, Math.min(r.left + (r.width - pop.width) / 2, window.innerWidth - pop.width - 8));
    var top = r.top - pop.height - 8;
    if (top < 8) top = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - pop.height - 8));
    tipEl.style.left = Math.round(left) + 'px';
    tipEl.style.top = Math.round(top) + 'px';
  }

  function hideTip() {
    tipAnchor = null;
    if (tipEl) tipEl.hidden = true;
  }

  /* ---------- Tez rejim ---------- */

  function modeLabel(m) {
    if (m === 'master') return 'O\'rgandim';
    if (m === 'save') return 'Saqlash → ' + B.quickDestination.label;
    if (m) {
      var ws = WS();
      var hit = ws && ws.COLORS.filter(function (c) { return c.hex === m; })[0];
      return hit ? hit.name : 'Rang';
    }
    return '';
  }

  /* Tugma yoqilganda "chiroq kabi" yonib turadi va joriy rejim rangini oladi */
  function syncModeBtn(page) {
    var btn = (page || document).querySelector('#vb-mode');
    if (!btn) return;
    if (B.mode === 'save') {
      var id = B.quickDestination.id;
      B.quickDestination = savedGroups(readSavedPlaces().places).find(function (group) {
        return group.id === id;
      }) || null;
      if (!B.quickDestination) B.mode = '';
    }
    var on = !!B.mode;
    btn.classList.toggle('on', on);
    btn.style.color = (B.mode && B.mode.charAt(0) === '#') ? B.mode : '';
    btn.setAttribute('title', on ? 'Tez rejim: ' + modeLabel(B.mode) : 'Tez rejim');
  }

  /* Bosilgan so'zga joriy rejimni qo'llaydi. Butun ro'yxat qayta
     chizilmaydi — 8000 katakni qayta yasash sezilarli sekinlik berardi;
     faqat shu katakning ko'rinishi yangilanadi. */
  function applyMode(ru, el, page) {
    var ws = WS(); if (!ws) return;
    if (B.mode === 'master') ws.toggleMastered(ru);
    else if (B.mode === 'save') {
      if (!quickSaveWord(ru, ws, page)) return;
    }
    else ws.setColor(ru, ws.colorOf(ru) === B.mode ? '' : B.mode);

    var mastered = ws.isMastered(ru), saved = ws.isSaved(ru), color = ws.colorOf(ru);
    el.classList.toggle('done', mastered);
    el.classList.toggle('saved', saved);
    el.classList.toggle('tinted', !!color);
    if (color) el.style.setProperty('--wcolor', color); else el.style.removeProperty('--wcolor');
  }

  function quickSaveWord(word, ws, page) {
    var state = readSavedPlaces();
    var destination = B.quickDestination.id;
    if (!state.places.some(function (place) { return place.id === destination && place.kind === 'group'; })) {
      B.mode = '';
      B.quickDestination = null;
      syncModeBtn(page);
      App.toast('Tanlangan joy topilmadi. Yangi joy tanlang.');
      openQuickSave(page);
      return false;
    }

    var alreadySaved = ws.savedList().includes(word);
    var previousPlace = state.words[word] || '';
    var removing = alreadySaved && previousPlace === destination;
    var nextPlace = removing ? '' : destination;
    var placementChanged = previousPlace !== nextPlace;
    if (placementChanged) {
      if (nextPlace) state.words[word] = nextPlace; else delete state.words[word];
      if (!writeSavedPlaces(state)) return false;
    }

    if (removing || !alreadySaved) {
      ws.toggleSaved(word);
      if (ws.savedList().includes(word) !== !removing) {
        if (placementChanged) {
          if (previousPlace) state.words[word] = previousPlace; else delete state.words[word];
          writeSavedPlaces(state);
        }
        App.toast('Saqlanganlik holatini o‘zgartirib bo‘lmadi. Qayta urinib ko‘ring.');
        return false;
      }
    }
    App.toast(word + ' · ' + (removing ? 'Guruhdan chiqarildi' : (alreadySaved ? 'Ko‘chirildi' : 'Saqlandi')));
    return true;
  }

  function setMode(page, mode, destination) {
    B.mode = mode;
    B.quickDestination = destination || null;
    App.closeSheet();
    syncModeBtn(page);
    if (mode && B.savedSelection) {
      B.savedSelection = null;
      paintContent(page);
    }
    App.toast(B.mode ? 'Tez rejim: ' + modeLabel(B.mode) : 'Tez rejim o‘chirildi');
  }

  function openQuickSave(page) {
    var groups = savedGroups(readSavedPlaces().places);
    var sh = App.sheet(
      '<form data-quick-pick hidden><label class="field"><span>Qaysi guruhga saqlansin?</span>' +
      savedDestinationSelect(groups) + '</label>' +
      '<div class="vb-saved-tools">' + savedButton('group', 'plus', 'Yangi guruh') + '</div>' +
      '<div class="btn-row"><button type="button" class="btn sec" data-act="closeSheet">Bekor</button>' +
      '<button type="submit" class="btn">Tanlash</button></div></form>' +
      '<form data-quick-create hidden><label class="field"><span>Guruh nomi</span>' +
      '<input class="input" name="placeName" maxlength="80" required></label>' +
      '<div class="btn-row"><button type="button" class="btn sec" data-quick-back>' +
      (groups.length ? 'Orqaga' : 'Bekor') + '</button>' +
      '<button type="submit" class="btn">Yaratish va tanlash</button></div></form>',
      { title: 'Tezkor saqlash' }
    );
    var pick = sh.querySelector('[data-quick-pick]');
    var create = sh.querySelector('[data-quick-create]');
    var select = pick.elements.destination;
    var initial = B.quickDestination ? B.quickDestination.id : (B.tab === 'saved' ? B.savedPlace : '');
    select.value = 'place:' + initial;
    if (select.selectedIndex < 0) select.selectedIndex = 0;

    pick.onsubmit = function (event) {
      event.preventDefault();
      var id = select.value.slice(6);
      var group = savedGroups(readSavedPlaces().places).find(function (item) { return item.id === id; });
      if (group) setMode(page, 'save', group);
      else App.toast('Tanlangan guruh topilmadi.');
    };

    function showCreate() {
      create.reset();
      pick.hidden = true;
      create.hidden = false;
      bindSavedGroupForm(create, function (group) {
        setMode(page, 'save', { id: group.id, label: group.name });
        if (B.tab === 'saved') paintContent(page);
      });
    }

    pick.querySelector('[data-saved-action="group"]').onclick = showCreate;
    create.querySelector('[data-quick-back]').onclick = function () {
      if (!groups.length) {
        App.closeSheet();
        return;
      }
      create.hidden = true;
      pick.hidden = false;
      select.focus();
    };
    if (groups.length) pick.hidden = false; else showCreate();
  }

  function openModePicker(page) {
    var ws = WS(); if (!ws) return;
    var html =
      '<p class="muted" style="font-size:12.5px;margin:0 0 12px">' +
      'Rejimni tanlang — shundan keyin bosilgan HAR SO\'Z shu belgini oladi. ' +
      'Ko\'p so\'zni tez tartiblash uchun.</p>' +
      '<div class="vb-act-row">' +
        '<button class="vb-act' + (B.mode === 'master' ? ' on' : '') + '" data-m="master">' +
          '<span data-icon="check" data-icon-size="17"></span><b>O\'rgandim</b>' +
          '<i>Hech qayerda chiqmaydi</i></button>' +
        '<button class="vb-act' + (B.mode === 'save' ? ' on' : '') + '" data-m="save">' +
          '<span data-icon="bookmark" data-icon-size="17"></span><b>Saqlash</b>' +
          '<i>' + (B.quickDestination ? 'Guruhni o‘zgartirish' : 'Guruhga saqlash') + '</i></button>' +
      '</div>' +
      (B.mode
        ? '<div class="vb-saved-tools"><button type="button" class="btn sec sm" data-m="">Rejimni o‘chirish</button></div>'
        : '') +
      '<div class="vb-act-lbl">Rang bilan guruhlash</div>' +
      '<div class="vb-colors">' +
        ws.COLORS.map(function (c) {
          return '<button class="vb-color' + (B.mode === c.hex ? ' on' : '') + '" data-m="' + c.hex +
            '" title="' + App.esc(c.name) + '" style="background:' + c.hex + '"></button>';
        }).join('') +
      '</div>';
    var sh = App.sheet(html, { title: 'Tez rejim' });
    App.icons(sh);
    sh.querySelectorAll('[data-m]').forEach(function (b) {
      b.onclick = function () {
        var m = b.getAttribute('data-m');
        if (m === 'save') openQuickSave(page);
        else setMode(page, B.mode === m ? '' : m);
      };
    });
  }

  /* ---------- O'rganilganlar / Yodlanmaganlar ----------

     Ikkala ko'rinish AYNI: so'zlar o'z bo'limida turadi (1-100,
     101-200 ...), ya'ni qaysi qismni qanchalik o'zlashtirganingiz
     ko'rinadi. Tekis ro'yxat buni ko'rsatmasdi.

     Farqi FAQAT filtrda: `want = true` — "O'rgandim" deb belgilanganlar,
     `want = false` — hali belgilanmaganlar. Ikkita alohida funksiya
     yozilmadi: ular bir-birining nusxasi bo'lardi va birini tuzatib
     ikkinchisini unutish oson bo'lardi. */
  var MASTERY = {
    'true': {
      icon: 'check',
      emptyTitle: 'Hali o\'rganilgan so\'z yo\'q',
      emptyText: 'So\'zni bosib "O\'rgandim" ni tanlang — u shu yerga tushadi va mashqlarda chiqmaydi.',
      unit: 'o\'rganilgan'
    },
    'false': {
      icon: 'list',
      emptyTitle: 'Hammasi o\'rganilgan',
      emptyText: 'Bu bo\'limdagi har bir so\'z "O\'rgandim" deb belgilangan.',
      unit: 'qoldi'
    }
  };

  function paintMastery(host, page, want) {
    var ws = WS(); if (!ws) return;
    var L = MASTERY[want ? 'true' : 'false'];
    var groups = [], byTop = {}, total = 0;

    B.order.forEach(function (cat) {
      var all = B.data[cat] || [];
      var words = all.filter(function (w) {
        return !!ws.isMastered(w.ru) === want && matches(w);
      });
      if (!words.length) return;
      total += words.length;
      var top = groupSeg(cat);
      if (!byTop[top]) { byTop[top] = { name: top, secs: [], total: 0 }; groups.push(byTop[top]); }
      byTop[top].secs.push({ leaf: leafSeg(cat), words: words, all: all.length });
      byTop[top].total += words.length;
    });

    if (!total) {
      /* Qidiruv natija bermagani bilan bo'lim bo'shligi BOSHQA narsa —
         "Hammasi o'rganilgan" deb yozib qo'yish chalg'itardi. */
      host.innerHTML = B.q
        ? App.empty({ icon: 'search', title: 'Topilmadi',
                      text: '"' + B.q + '" bo\'yicha bu bo\'limda so\'z yo\'q.' })
        : App.empty({ icon: L.icon, title: L.emptyTitle, text: L.emptyText });
      App.icons(host);
      return;
    }

    host.innerHTML = groups.map(function (g) {
      return '<div class="vb-group">' +
        '<div class="vb-group-h"><span>' + App.esc(g.name) + '</span>' +
        '<i>' + g.total + ' ' + L.unit + '</i></div>' +
        g.secs.map(function (sec) {
          return '<div class="vb-sec">' +
            '<div class="vb-sec-h"><span>' + App.esc(sec.leaf) + '</span>' +
            '<i>' + sec.words.length + '/' + sec.all + '</i></div>' +
            '<div class="vb-grid">' + sec.words.map(chip).join('') + '</div></div>';
        }).join('') +
        '</div>';
    }).join('');
    App.icons(host);
    bindWords(host, page);
  }

  /* Uchta amal + rang tanlash */
  function openActions(el, w, page) {
    var ws = WS(); if (!ws) return;
    var mastered = ws.isMastered(w.ru);
    var saved = ws.isSaved(w.ru);
    var color = ws.colorOf(w.ru);

    var html =
      '<div class="vb-act-head"><b>' + App.esc(w.ru) + '</b>' +
      '<span data-vb-translation' + (w.uz ? '' : ' hidden') + '>' + App.esc(w.uz) + '</span></div>' +
      '<div class="vb-act-row">' +
        '<button class="vb-act' + (mastered ? ' on' : '') + '" data-a="master">' +
          '<span data-icon="check" data-icon-size="17"></span>' +
          '<b>' + (mastered ? 'O\'rgandim ✓' : 'O\'rgandim') + '</b>' +
          '<i>Hech qayerda chiqmaydi</i>' +
        '</button>' +
        '<button class="vb-act' + (saved ? ' on' : '') + '" data-a="save">' +
          '<span data-icon="bookmark" data-icon-size="17"></span>' +
          '<b>' + (saved ? 'Saqlangan' : 'Saqlash') + '</b>' +
          '<i>Hozir o\'rganaman</i>' +
        '</button>' +
        (saved && B.tab === 'saved'
          ? '<button type="button" class="vb-act" data-a="move"><span data-icon="folder" data-icon-size="17"></span>' +
            '<b>Ko‘chirish</b><i>Guruhga</i></button>' : '') +
      '</div>' +
      '<div class="vb-act-lbl">Rang bilan guruhlash</div>' +
      '<div class="vb-colors">' +
        ws.COLORS.map(function (c) {
          return '<button class="vb-color' + (color === c.hex ? ' on' : '') + '" ' +
            'data-hex="' + c.hex + '" title="' + App.esc(c.name) + '" ' +
            'style="background:' + c.hex + '"></button>';
        }).join('') +
        '<button class="vb-color none' + (color ? '' : ' on') + '" data-hex="" title="Rangsiz">✕</button>' +
      '</div>';

    var sh = App.sheet(html, { title: 'So\'z' });
    App.icons(sh);
    if (!w.uz) resolveTranslation(w).then(function (translation) {
      if (!translation || !sh.classList.contains('show')) return;
      var label = sh.querySelector('[data-vb-translation]');
      label.textContent = translation;
      label.hidden = false;
    });

    /* ENTER — eng ko'p ishlatiladigan amal, ya'ni "O'rgandim".
       Ro'yxatni ko'rib chiqishda qo'lni sichqonchadan uzmasdan tez
       belgilash mumkin bo'lsin. Oynacha yopilganda tinglagich ham
       olib tashlanadi (aks holda ular yig'ilib qolardi). */
    function onKey(e) {
      if (e.key !== 'Enter' || !sh.classList.contains('show') || sh.contains(e.target)) return;
      e.preventDefault();
      var on = ws.toggleMastered(w.ru);
      App.toast(on ? '✓ O\'rgandim — endi mashqlarda chiqmaydi' : 'Belgi olib tashlandi');
      document.removeEventListener('keydown', onKey, true);
      App.closeSheet();
      paintContent(page);
    }
    document.addEventListener('keydown', onKey, true);
    var mo = new MutationObserver(function () {
      if (!document.body.contains(sh)) {
        document.removeEventListener('keydown', onKey, true);
        mo.disconnect();
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    sh.querySelectorAll('.vb-act').forEach(function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-a');
        if (a === 'move') {
          document.removeEventListener('keydown', onKey, true);
          openSavedMove([w.ru], page);
          return;
        }
        if (a === 'master') {
          var on = ws.toggleMastered(w.ru);
          App.toast(on ? '✓ O\'rgandim — endi mashqlarda chiqmaydi' : 'Belgi olib tashlandi');
        } else {
          var s = ws.toggleSaved(w.ru);
          App.toast(s ? '🔖 Saqlandi' : 'Saqlanganlardan olib tashlandi');
        }
        App.closeSheet();
        paintContent(page);
      };
    });

    sh.querySelectorAll('.vb-color').forEach(function (b) {
      b.onclick = function () {
        ws.setColor(w.ru, b.getAttribute('data-hex'));
        App.closeSheet();
        paintContent(page);
      };
    });
  }
})();
