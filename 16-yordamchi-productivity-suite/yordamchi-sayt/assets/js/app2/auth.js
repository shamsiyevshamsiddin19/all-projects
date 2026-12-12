/* Kirish (auth) — ilk sozlash, login, chiqish. Ilova faqat kirilgandan keyin ochiladi. */
(function () {
  'use strict';

  var Auth = { user: null, checked: false };

  function post(payload) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 10000);
    return fetch(App.api, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: controller.signal
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!j || j.holat !== true) throw new Error((j && j.xabar) || 'Xatolik yuz berdi');
        return j;
      });
    }).catch(function (error) {
      if (controller.signal.aborted) throw new Error('Server javob bermadi. Qayta urinib ko‘ring.');
      throw error;
    }).finally(function () { clearTimeout(timer); });
  }

  function screen(html) {
    var el = document.getElementById('auth-screen');
    if (!el) {
      el = document.createElement('div');
      el.id = 'auth-screen';
      document.body.appendChild(el);
    }
    el.innerHTML = '<div class="auth-box">' + html + '</div>';
    App.icons(el);
    return el;
  }

  function closeScreen() {
    var el = document.getElementById('auth-screen');
    if (el) el.remove();
  }

  function logoHtml() {
    return '<span class="brand-mark auth-logo-img" aria-hidden="true"></span>';
  }

  /* --- Yagona ega kirishi (12 belgilik maxfiy kod) ---
     Google OAuth va ko'p foydalanuvchilik olib tashlangan: sayt, kompyuter
     va mobil ilovalar faqat egasining 12 belgilik maxfiy kodi bilan ochiladi. */

  /* Telegram aloqasi — bo'sh bo'lsa blok umuman chizilmaydi. */
  var TG_USER = 'shamsiyev_shamsiddin';

  function tgHtml() {
    if (!TG_USER) return '';
    var u = String(TG_USER).replace(/^@/, '');
    return '<a class="agate-tg" href="https://t.me/' + encodeURIComponent(u) + '" ' +
      'target="_blank" rel="noopener noreferrer">' +
      '<span data-icon="send" data-icon-size="15"></span>' +
      '<span>Bog\'lanish — @' + App.esc(u) + '</span></a>';
  }

  /* `sessiya_tekshir` javobi — kirish ekrani shunga qarab chiziladi */
  var AUTH_INFO = {};

  function loginScreenModern(msg) {
    var el = screen(
      '<div class="auth-desktop-wrap">' +
        '<!-- Desktop uchun video art paneli (omyznfqvll.mp4) -->' +
        '<div class="desktop-art-side">' +
          '<div class="art-video-box">' +
            '<video id="au-art-vid-1" class="art-bg-video active" autoplay loop muted playsinline preload="auto" src="/assets/video/omyznfqvll.mp4"></video>' +
            '<video id="au-art-vid-2" class="art-bg-video inactive" muted playsinline preload="auto" src="/assets/video/omyznfqvll.mp4"></video>' +
          '</div>' +
          '<div class="art-video-overlay">' +
            '<div class="art-brand">' +
              '<span class="brand-mark art-brand-img" aria-hidden="true"></span>' +
              '<span class="art-brand-name">Yordamchi</span>' +
            '</div>' +
            '<div class="art-footer">' +
              '© ' + (new Date().getFullYear()) + ' Yordamchi • Shaxsiy o\'quv maydoni' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<!-- Kirish kartasi -->' +
        '<div class="auth-form-side">' +
          '<div class="login-card">' +
            '<div class="login-header">' +
              '<svg class="login-avatar-icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' +
                '<circle cx="32" cy="20" r="11"/>' +
                '<path d="M14 54c0-11 8-19 18-19s18 8 18 19"/>' +
              '</svg>' +
              '<svg class="login-curve-svg" viewBox="0 0 350 70" preserveAspectRatio="none">' +
                '<path d="M 0 0 C 18 40, 65 67, 150 69 L 350 70 L 350 71 L 0 71 Z" fill="#ffffff"/>' +
              '</svg>' +
            '</div>' +

            '<div class="login-body">' +
              '<h1 class="login-title">Kirish</h1>' +
              '<p class="login-sub">Yordamchi — shaxsiy o\'quv maydoni</p>' +

              (msg ? '<div class="login-err" id="au-err-box" style="display:flex;">' +
                       '<span data-icon="alert" data-icon-size="16"></span>' +
                       '<span id="au-err-text">' + App.esc(msg) + '</span>' +
                     '</div>'
                   : '<div class="login-err" id="au-err-box" style="display:none;">' +
                       '<span data-icon="alert" data-icon-size="16"></span>' +
                       '<span id="au-err-text"></span>' +
                     '</div>') +

              '<div class="login-field">' +
                '<label class="login-field-label" for="au-code-input">12 belgilik maxfiy kalit</label>' +
                '<div class="login-input-wrap">' +
                  '<input type="text" class="login-input" id="au-code-input" ' +
                         'name="yordamchi_auth_key_' + Math.floor(Math.random()*9999) + '" ' +
                         'placeholder="••••  ••••  ••••" maxlength="18" ' +
                         'autocomplete="off" autocorrect="off" autocapitalize="characters" ' +
                         'spellcheck="false" data-lpignore="true" data-1p-ignore="true">' +
                  '<button type="button" class="login-eye-btn" id="au-eye-toggle" aria-label="Ko\'rsatish">' +
                    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                      '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>' +
                      '<circle cx="12" cy="12" r="3"/>' +
                    '</svg>' +
                  '</button>' +
                '</div>' +
              '</div>' +

              '<div class="login-meta-row">' +
                '<a class="login-meta-link" href="https://t.me/shamsiyev_shamsiddin" target="_blank" rel="noopener noreferrer">Kalitni unutdingizmi?</a>' +
              '</div>' +

              '<button type="button" class="login-btn" id="au-login-btn">Kirish</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    var errBox = el.querySelector('#au-err-box');
    var errText = el.querySelector('#au-err-text');
    function setErr(t) {
      if (!errBox || !errText) return;
      if (t) {
        errText.textContent = t;
        errBox.style.display = 'flex';
      } else {
        errBox.style.display = 'none';
        errText.textContent = '';
      }
    }

    var passInp = el.querySelector('#au-code-input');
    var eyeBtn = el.querySelector('#au-eye-toggle');
    var isPass = true;

    if (passInp) {
      passInp.addEventListener('input', function () {
        var raw = this.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        var parts = [];
        for (var i = 0; i < raw.length; i += 4) {
          parts.push(raw.slice(i, i + 4));
        }
        this.value = parts.join(' - ');
      });
      setTimeout(function () { try { passInp.focus(); } catch (_) {} }, 50);
    }

    if (eyeBtn && passInp) {
      eyeBtn.onclick = function () {
        isPass = !isPass;
        if (isPass) {
          passInp.classList.remove('revealed');
          eyeBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
        } else {
          passInp.classList.add('revealed');
          eyeBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
        }
      };
    }

    var loginBtn = el.querySelector('#au-login-btn');
    var submitCode = function () {
      var kod = (passInp.value || '').replace(/[^A-Z0-9]/gi, '').trim();
      if (!kod) {
        setErr('12 belgilik maxfiy kalitni kiriting.');
        passInp.focus();
        return;
      }
      setErr('');
      loginBtn.disabled = true;
      loginBtn.textContent = 'Tekshirilmoqda…';
      post({ amal: 'kod_bilan_kirish', kod: kod })
        .then(function (j) {
          applyUser(j);
          gateRemember(true);
          closeScreen();
          resyncThenStart();
        })
        .catch(function (e) {
          loginBtn.disabled = false;
          loginBtn.textContent = 'Kirish';
          setErr(e && e.message ? e.message : 'Kod noto\'g\'ri.');
          passInp.focus();
        });
    };

    if (loginBtn) loginBtn.onclick = submitCode;
    if (passInp) {
      passInp.onkeydown = function (e) { if (e.key === 'Enter') submitCode(); };
    }

    /* Desktop fon videosi uchun uzluksiz choksiz (seamless) loop kontrolleri */
    (function initSeamlessVideo() {
      var v1 = el.querySelector('#au-art-vid-1');
      var v2 = el.querySelector('#au-art-vid-2');
      if (!v1 || !v2) return;

      var active = v1;
      var next = v2;
      var isFading = false;
      var crossfadeSec = 0.8;

      function checkLoop() {
        if (!el.isConnected) return;
        if (active && active.duration && !isFading) {
          if (active.currentTime >= active.duration - crossfadeSec) {
            isFading = true;
            next.currentTime = 0;
            var p = next.play();
            if (p && p.then) {
              p.then(function () {
                next.style.opacity = '1';
                next.style.zIndex = '2';
                active.style.opacity = '0';
                active.style.zIndex = '1';
                setTimeout(function () {
                  try { active.pause(); active.currentTime = 0; } catch (_) {}
                  var tmp = active;
                  active = next;
                  next = tmp;
                  isFading = false;
                }, crossfadeSec * 1000);
              }).catch(function () {
                isFading = false;
              });
            } else {
              isFading = false;
            }
          }
        }
        requestAnimationFrame(checkLoop);
      }

      try { v1.play().catch(function () {}); } catch (_) {}
      requestAnimationFrame(checkLoop);
    })();
  }

  function loginScreen(msg) {
    loginScreenModern(msg);
  }

  function codeScreen(msg) {
    loginScreenModern(msg);
  }

  /* --- Chiqish --- */
  App.actions.logout = function () {
    App.confirm('Tizimdan chiqasizmi?', function () {
      /* Oflayn rejim uchun API javoblari service worker keshida saqlanadi
         (maqsad, lug'at, mavzular va h.k.). Chiqishda uni ham tozalaymiz —
         aks holda chiqqandan keyin ham internetsiz holatda eski shaxsiy
         ma'lumot ko'rinib qolardi. */
      var clearData = (window.caches && caches.keys)
        ? caches.keys().then(function (keys) {
            return Promise.all(keys
              .filter(function (k) { return k.indexOf('yordamchi-data') === 0; })
              .map(function (k) { return caches.delete(k); }));
          }).catch(function () {})
        : Promise.resolve();

      /* Chiqishda "oxirgi safar kirgan edingiz" eslatmasi ham o'chadi —
         aks holda qayta yuklanganda ilova bir lahza ochilib ko'rinardi. */
      gateRemember(false);
      window.Auth.clearPermSnapshot();
      if (App.resetStudyTimer) App.resetStudyTimer();
      if (window.RemoteStorageBridge && window.RemoteStorageBridge.purgeUserStorage) {
        window.RemoteStorageBridge.purgeUserStorage();
      }

      post({ amal: 'chiqish' }).catch(function () {})
        .then(function () { return clearData; })
        .then(function () { location.reload(); });
    }, { yes: 'Chiqish' });
  };

  var startApp = function () {};

  /* Kirishdan oldingi so'rovlar 401 bilan qaytgani uchun sinxronlash o'chib qolgan
     bo'lishi mumkin — kirgach uni qaytadan ulab, so'ng ilovani ishga tushiramiz. */
  function resyncThenStart(userEmail) {
    var email = userEmail || (Auth.user && (Auth.user.doktor_email || Auth.user.email)) || '';
    var done = false;
    var go = function () { if (done) return; done = true; startApp(); };
    if (window.RemoteStorageBridge && window.RemoteStorageBridge.reset) {
      window.RemoteStorageBridge.reset(email).then(go).catch(go);
      setTimeout(go, 4000); // xavfsizlik: server javob bermasa ham ochiladi
    } else { go(); }
  }
  /* ---------- Oxirgi kirish holatini eslab qolish ----------
     `sessiya_tekshir` — ilova ochilishidagi UCHINCHI majburiy kutish edi:
     javob kelmaguncha splash ekran turardi, ya'ni har ochilishda serverga
     bir borib-kelish. Endi oxirgi natija shu qurilmada saqlanadi va ilova
     uni ishonib DARHOL ochiladi; tekshiruv esa orqa fonda ketadi.

     Bu FAQAT ijobiy natija uchun eslab qolinadi (kirgan yoki himoya
     o'chirilgan). Orqa fondagi tekshiruv "kirmagansiz" desa — kirish
     ekrani o'sha zahoti chiqadi va eslatma o'chiriladi. Shu orada ko'ringan
     ma'lumot ayni shu qurilmaning o'z suratidan olinadi, ya'ni yangi
     ma'lumot ochilib qolmaydi. Saqlanadigan narsa — bitta bayroq, hech
     qanday shaxsiy ma'lumot yoki parol emas. */
  var GATE_KEY = 'auth_gate_ok_v1';

  function gateRemember(ok, userEmail) {
    try {
      if (window.RemoteStorageBridge && window.RemoteStorageBridge.localSet) {
        window.RemoteStorageBridge.localSet(GATE_KEY, ok ? '1' : null);
        var email = userEmail || (Auth.user && (Auth.user.doktor_email || Auth.user.email)) || '';
        window.RemoteStorageBridge.localSet('auth_last_email_v1', ok && email ? email : null);
      }
    } catch (e) {}
  }

  function gateRemembered() {
    try {
      return !!(window.RemoteStorageBridge &&
                window.RemoteStorageBridge.localGet &&
                window.RemoteStorageBridge.localGet(GATE_KEY) === '1');
    } catch (e) { return false; }
  }

  /* --- RUXSAT SURATI (qurilma-lokal) ---
     Ilova sessiya javobini KUTMASDAN ochiladi (`gate()`, "oxirgi safar
     hammasi joyida bo'lsa kutmaymiz") — bu ataylab qilingan tezlik
     yechimi. Ammo o'sha lahzada `Auth.user` hali `null`, va `isAdmin()`
     bunda `true` qaytarardi. Natijada oddiy foydalanuvchi sahifani
     yangilaganda yon menyu TO'LIQ chiqib ketardi, bosilganda esa
     "ruxsat berilmagan" derdi.

     Endi oxirgi ma'lum ruxsatlar shu qurilmada saqlanadi: menyu darrov
     TO'G'RI quriladi, haqiqiy javob kelganda esa farq bo'lsa qayta
     chiziladi. Kalit `__remote_storage_` prefiksida — serverga
     sinxronlanmaydi va boshqa qurilmaga tarqalmaydi. */
  /* `localOnlySet/Get` o'zi `__remote_storage_` prefiksini qo'shadi, shuning
     uchun bu yerda prefiks YOZILMAYDI (aks holda ikki marta qo'shilardi).
     `GATE_KEY` bilan bir xil uslub. */
  var PERM_KEY = 'auth_perm_v1';
  var permSnap = null;

  function permRead() {
    try {
      var B = window.RemoteStorageBridge;
      var raw = (B && B.localGet) ? B.localGet(PERM_KEY) : null;
      var o = raw ? JSON.parse(raw) : null;
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }

  function permWrite(u) {
    try {
      var B = window.RemoteStorageBridge;
      if (!B || !B.localSet) return;
      B.localSet(PERM_KEY, u ? JSON.stringify({
        role: u.role || '', ruxsatlar: u.ruxsatlar || null
      }) : null);
    } catch (e) {}
  }

  function permSig(u) {
    if (!u) return '';
    return String(u.role || '') + '|' + JSON.stringify(u.ruxsatlar || null);
  }

  /* Haqiqiy foydalanuvchi bo'lmasa — qurilmadagi surat. */
  function effUser() { return Auth.user || permSnap; }

  /* ==== FOYDALANUVCHINI O'RNATISHNING YAGONA YO'LI ====
     Ilgari setter faqat `window.Auth` da edi, kod esa hamma joyda ICHKI
     `Auth.user = j` deb yozardi — ya'ni setter chetlab o'tilardi va surat
     HECH QACHON yozilmasdi (2026-09-08). Endi barcha joy shuni chaqiradi;
     `tests/run.js` buni struktura darajasida tekshirib turadi. */
  function applyUser(u) {
    var before = permSig(effUser());
    Auth.user = u;
    if (!u) return;
    permSnap = { role: u.role || '', ruxsatlar: u.ruxsatlar || null };
    permWrite(u);
    if (permSig(u) !== before) {
      /* Surat noto'g'ri bo'lgan ekan — menyu va sahifa qayta chiziladi.
         Farq bo'lmasa hech narsa qilinmaydi (odatdagi holat). */
      try { if (window.NavRebuild) window.NavRebuild(); } catch (e) {}
      try { if (window.App && window.App.reload) window.App.reload(); } catch (e) {}
    }
  }

  /* Suratni SHU YERDA o'qiymiz — `PERM_KEY` va `permRead` yuqorida
     allaqachon qiymat olgan. Yuqoriroqda chaqirilsa `var` hoisting tufayli
     `PERM_KEY` hali `undefined` bo'lardi va surat hech qachon o'qilmasdi. */
  try { permSnap = permRead(); } catch (e) {}

  window.Auth = {
    data: Auth,
    get user() { return Auth.user; },
    set user(u) { applyUser(u); },
    /* Suratni tozalash — chiqishda chaqiriladi, aks holda keyingi
       foydalanuvchi oldingisining ruxsatlarini bir lahza ko'rardi. */
    clearPermSnapshot: function () { permSnap = null; permWrite(null); },
    isAdmin: function () {
      var u = effUser();
      if (!u) return true;   // hech qanday ma'lumot yo'q (ilk kirish) — ochiq
      if (u.role === 'admin') return true;
      if (Array.isArray(u.ruxsatlar) && u.ruxsatlar.indexOf('*') >= 0) return true;
      return false;
    },
    isReadOnly: function () {
      return !window.Auth.isAdmin();
    },
    isAllowed: function (view) {
      if (window.Auth.isAdmin()) return true;
      var _u = effUser();
      var r = (_u && _u.ruxsatlar) || [];
      if (!Array.isArray(r)) return false;
      if (r.indexOf('*') >= 0 || r.indexOf(view) >= 0) return true;
      var VIEW_GROUP_MAP = {
        tools: 'tools', gpa: 'tools', tools_timer: 'tools',
        manage: 'manage', 'manage/telegram-userbot': 'manage', 'manage/instagram-userbot': 'manage',
        languages: 'languages', english: 'languages', russian: 'languages',
        grammar: 'languages', grammar_topic: 'languages', ru_phrase_practice: 'languages', library: 'languages',
        library_doc: 'languages', reading_doc: 'languages', listening_doc: 'languages',
        listening_hub: 'languages',
        /* Говорение / Письмо ko'rinishlari (talkwrite.js). Prefiks zaxirasi
           bularni topa olmaydi (`speaking`/`writing` guruhi yo'q), shuning
           uchun ATAYLAB yozildi. */
        speaking_doc: 'languages', writing_doc: 'languages',
        vocab: 'languages', vocab_browse: 'languages',
        /* Lug'at ichidagi EKRANLAR. Bular xaritada yo'q edi va oddiy
           foydalanuvchi lug'at kategoriyasini bosganda "ruxsat etilmagan"
           chiqardi — 2026-09-08 da 29 ta shunday ekran topildi. */
        vocab_flash: 'languages', vocab_list: 'languages', vocab_memo: 'languages',
        vocab_mistakes: 'languages', vocab_pair: 'languages', vocab_practice: 'languages',
        vocab_quiz: 'languages', vocab_reels: 'languages', vocab_speaker: 'languages',
        vocab_speech: 'languages', vocab_md_list: 'languages', vocab_md_read: 'languages',
        listening_practice: 'languages', practice: 'languages',
        fanlar: 'fanlar', quiz: 'fanlar', quiz_run: 'fanlar', quiz_result: 'fanlar',
        fanlar_subject: 'fanlar', quiz_dashboard: 'fanlar', quiz_list: 'fanlar',
        quiz_manage: 'fanlar', quiz_play: 'fanlar',
        home: 'home',
        stats: 'stats',
        kun: 'kun', habits: 'kun', finance: 'kun',
        sport: 'sport', workout: 'sport',
        sport_cat: 'sport', sport_exercise: 'sport', sport_mine: 'sport',
        workout_skill: 'sport',
        coding: 'coding',
        goals: 'goals',
        tarix: 'tarix', tarix_day: 'tarix',
        boost: 'boost', boost_plan: 'boost', boost_stats: 'boost',
        arxiv: 'arxiv', arxiv_doc: 'arxiv',
        qoidalar: 'qoidalar', qoida_doc: 'qoidalar',
        profile: 'profile', vaqtlar: 'profile',
        media: 'media', media_section: 'media', media_folder: 'media',
        settings: 'settings'
      };
      var mapped = VIEW_GROUP_MAP[view];
      if (!mapped) {
        /* ZAXIRA: yangi ekran qo'shilganda xaritaga yozish unutiladi va u
           jimgina "ruxsat etilmagan" bo'lib qolardi — hech qanday xato
           ko'rinmasdi. Shuning uchun prefiksdan ham izlaymiz:
           `vocab_yangi` -> `vocab` -> `languages`. */
        var us = view.indexOf('_');
        if (us > 0) mapped = VIEW_GROUP_MAP[view.slice(0, us)];
      }
      mapped = mapped || view;
      return r.indexOf(mapped) >= 0;
    },
    loginScreen: loginScreenModern,
    showLogin: function (msg) { loginScreenModern(msg); },
    /* bootstrap.js shu orqali ishga tushadi */
    gate: function (onReady) {
      startApp = onReady;

      var opened = false;
      var open = function () { if (opened) return; opened = true; onReady(); };
      if (gateRemembered() && permSnap) open();

      post({ amal: 'sessiya_tekshir' }).then(function (j) {
        Auth.checked = true;

        if (j.kirganmi) { applyUser(j); gateRemember(true); open(); return; }

        AUTH_INFO = j;
        if (!j.himoya) { gateRemember(true); open(); return; }

        gateRemember(false);
        showLocked(function () { loginScreenModern(); });
      }).catch(function () {
        if (!opened) showLocked(function () {
          loginScreenModern('Server bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.');
        });
      });
    }
  };

  /* Orqa fondagi tekshiruv "ruxsat yo'q" desa: ilova allaqachon ochilgan
     bo'lsa ham uni yopib, kerakli ekranni ko'rsatamiz. */
  function showLocked(screenFn) {
    hideSplash();
    screenFn();
  }

  function hideSplash() {
    var sp = document.getElementById('splash');
    if (sp) setTimeout(function () {
      sp.classList.add('gone');
      setTimeout(function () { sp.remove(); }, 350);
    }, Math.max(0, 3000 - performance.now()));
  }
})();
