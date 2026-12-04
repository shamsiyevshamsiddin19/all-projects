/* Sozlamalar — grouped-list uslubi (iOS/Telegram kabi), cardlarsiz */
(function () {
  'use strict';
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function dls() { try { return JSON.parse(ls('home_deadlines_v1', '[]')) || []; } catch (e) { return []; } }
  function saveDls(a) { localStorage.setItem('home_deadlines_v1', JSON.stringify(a)); }
  var THEME_LABEL = { auto: 'Avto', dark: 'Qorong\'u', light: 'Yorug\'' };

  function resizeImage(file, max, cb) {
    var r = new FileReader();
    r.onload = function () {
      var img = new Image();
      img.onload = function () {
        var w = img.width, h = img.height, sc = Math.min(1, max / Math.max(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  }

  App.view('settings', {
    nav: 'settings',
    render: function (page) {
      var theme = ls('app_theme', 'auto');
      var avatar = ls('user_avatar', '') || App.avatarUrl(ls('user_name', 'Yordamchi'));
      var icon = App.appIconSrc();

      page.innerHTML =
        '<div class="topbar" style="margin:-16px -15px 6px"><h1>Sozlamalar</h1></div>' +

        '<button class="list-row" data-act="editProfile" style="padding:10px 1px">' +
        '<img src="' + avatar + '" style="width:46px;height:46px;border-radius:50%;object-fit:cover;flex-shrink:0">' +
        '<div class="li-main"><div class="li-title">' + App.esc(ls('user_name', 'Ism kiritilmagan')) + '</div>' +
        '<div class="li-sub">' + App.esc(ls('user_bio', 'Bio yo\'q')) + '</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="list-label">Ko\'rinish</div>' +
        '<div class="list-row" style="border-bottom:none;padding:9px 1px 15px">' +
        '<div class="seg" style="width:100%">' +
        Object.keys(THEME_LABEL).map(function (v) {
          return '<button class="' + (theme === v ? 'active' : '') + '" data-act="setTheme" data-arg=\'' + App.arg({ v: v }) + '\'>' + THEME_LABEL[v] + '</button>';
        }).join('') + '</div></div>' +


        '<button class="list-row" data-act="pickIcon">' +
        (icon === 'assets/icons/app-icon.png'
          ? '<span class="brand-mark" style="width:34px;height:34px" aria-hidden="true"></span>'
          : '<img data-app-icon src="' + App.esc(icon) + '" alt="" style="width:34px;height:34px;object-fit:contain;flex-shrink:0">') +
        '<div class="li-main"><div class="li-title">Ilova belgisi</div><div class="li-sub">Bosh ekran yorlig\'i uchun</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="list-label">Lug\'at</div>' +
        '<button class="list-row" data-act="vocabLock">' +
        '<span class="li-ic" style="background:#6366f122;color:#6366f1" data-icon="lock" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Lug\'at qulfi</div>' +
        '<div class="li-sub">Qaysi bo\'limlar ochiq bo\'lishini tanlash</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +
        '<div class="list-label">Xavfsizlik</div>' +
        '<button class="list-row" data-act="accessCode">' +
        '<span class="li-ic" style="background:#f59e0b22;color:#f59e0b" data-icon="lock" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Kirish kodi</div>' +
        '<div class="li-sub">Tizimga kirish uchun 12 belgili maxfiy kod</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="list-label">Ilova va Sinxronizatsiya</div>' +
        '<button class="list-row" data-act="syncCenter">' +
        '<span class="li-ic" style="background:#0ea5e922;color:#0ea5e9" data-icon="refresh" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Qurilmalar va sinxronizatsiya</div>' +
        '<div class="li-sub" id="sync-row-sub">Oflayn navbat, OTA yangilanish va ulangan qurilmalar</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<button class="list-row" data-act="downloadApk">' +
        '<span class="li-ic" style="background:#10b98122;color:#10b981" data-icon="download" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Android ilova (.apk)</div>' +
        '<div class="li-sub">Telefon uchun oflayn va avtomatik yangilanadigan ilova</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<button class="list-row" data-act="downloadLinuxDeb">' +
        '<span class="li-ic" style="background:#3b82f622;color:#3b82f6" data-icon="download" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Kompyuter dasturi (Linux / Desktop)</div>' +
        '<div class="li-sub">Ubuntu/Debian (.deb), AppImage va ko\'p platformali qobiq</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="list-label">O\'quv jarayoni</div>' +
        '<button class="list-row" data-act="sessiya">' +
        '<span class="li-ic" style="background:var(--accent-soft);color:var(--accent)" data-icon="calendar" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Sessiya</div>' +
        '<div class="li-sub" id="ss-sub">LMS jadvali, semestr va kun sozlamalari</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="between list-label"><span>Deadlinelar</span>' +
        '<button data-act="addDeadline" style="background:none;border:none;color:var(--accent);font-size:12px;font-weight:700;text-transform:none;letter-spacing:0">+ Qo\'shish</button></div>' +
        '<div id="dl-list"></div>' +

        '<button class="list-row" data-act="navConfig">' +
        '<span class="li-ic" data-icon="menu" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Menyu bo\'limlari</div>' +
        '<div class="li-sub">Kerak bo\'lmaganini yashirish</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="list-label">Ma\'lumotlar bazasi (Zaxira va Tiklash)</div>' +
        '<button class="list-row" data-act="dbExport">' +
        '<span class="li-ic" data-icon="upload" data-icon-size="15" style="transform:rotate(180deg)"></span>' +
        '<div class="li-main"><div class="li-title">To\'liq bazani yuklab olish (.sql)</div>' +
        '<div class="li-sub">Barcha jadvallar, darslar, lug\'at va ma\'lumotlar zaxirasi</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<button class="list-row" data-act="dbImportPrompt">' +
        '<span class="li-ic" data-icon="upload" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Ma\'lumotlar bazasini tiklash</div>' +
        '<div class="li-sub">Kompyuterdagi .sql fayldan bazani qayta tiklash</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<button class="list-row" data-act="exportAll">' +
        '<span class="li-ic" data-icon="list" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title">Lokal sozlamalar zaxirasi (JSON)</div>' +
        '<div class="li-sub">Brauzer sozlamalari va kesh fayli</div></div>' +
        '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

        '<div class="list-label">Xavfsizlik</div>' +
        '<button class="list-row" data-act="logout" style="color:var(--danger)">' +
        '<span class="li-ic" style="background:var(--danger-soft);color:var(--danger)" data-icon="lock" data-icon-size="15"></span>' +
        '<div class="li-main"><div class="li-title" style="color:var(--danger)">Tizimdan chiqish</div></div></button>' +

        '<p class="muted" style="text-align:center;font-size:12px;margin:34px 0 8px">Yordamchi</p>' +
        '<input type="file" id="av-file" hidden accept="image/*"><input type="file" id="icon-file" hidden accept="image/*"><input type="file" id="db-restore-file" hidden accept=".sql,.gz,.dump,.db,.txt">';

      App.icons(page);
      renderDeadlines();
      renderSessiyaSub();
      renderSyncSub();



      App.el('av-file').onchange = function (e) {
        var f = e.target.files[0]; if (!f) return;
        resizeImage(f, 320, function (data) { localStorage.setItem('user_avatar', data); App.toast('✅ Rasm saqlandi'); App.reload(); });
      };
      var dbInp = App.el('db-restore-file');
      if (dbInp) {
        dbInp.onchange = function (e) {
          var f = e.target.files[0];
          if (!f) return;
          var fd = new FormData();
          fd.append('file', f);
          /* `retries: 0` ATAYLAB: bazani import qilish idempotent EMAS.
             Javob yo'qolgan holatda qayta yuborish bazani ikki marta
             tiklashi mumkin — bu yerda kutish xavfsizroq.
             Timeout uzun, chunki import katta bo'lishi mumkin. */
          App.callForm('db_import', fd, {
            label: 'Baza tiklanmoqda: ' + f.name,
            retries: 0,
            timeout: 300000
          })
          .then(function () {
            App.toast('✅ Ma\'lumotlar bazasi muvaffaqiyatli tiklandi!');
            setTimeout(function () { App.reload(); }, 1200);
          })
          .catch(function (err) {
            App.toast('❌ Xatolik: ' + err.message);
          })
          .finally(function () {
            dbInp.value = '';
          });
        };
      }

      App.el('icon-file').onchange = function (e) {
        var f = e.target.files[0]; if (!f) return;
        resizeImage(f, 512, function (data) {
          localStorage.setItem('app_custom_icon', data);
          // Yorliq belgisi va sozlamalardagi ko‘rish oynasini yangilaymiz.
          resizeImage(f, 192, function (d192) {
            localStorage.setItem('app_custom_icon_192', d192);
            App.applyAppIcon();
            // Serverga ham yozamiz: haqiqiy PNG fayl + manifest yangilanadi. Bu telefon
            // bosh ekraniga yorliq QAYTA qo'shilganda yangi belgi tushishi uchun kerak
            // (Android eski yorliqning belgisini keshda saqlaydi, o'zi yangilamaydi).
            App.call('save_app_icon', { icon: data })
              .then(function (r) {
                /* Server qaytargan versiyani SAQLASH shart: fayl nomi o'zgarmaydi
                   (ustiga yoziladi), shuning uchun kesh faqat `?v=` bilan yangilanadi.
                   Ilgari bu qiymat tashlab yuborilardi va ilova ochilganda avval
                   ESKI keshlangan belgi ko'rinib, keyin yangisiga almashardi. */
                if (r && r.version) localStorage.setItem('app_icon_version', String(r.version));
                App.applyAppIcon();
                App.toast('✅ Belgi yangilandi');
              })
              .catch(function (err) { App.toast('⚠️ Serverga saqlanmadi: ' + err.message); });
            App.reload();
          });
        });
      };
    }
  });

  App.actions.editProfile = function () {
    var html =
      '<div class="flex" style="margin-bottom:16px"><img id="pf-av" src="' + (ls('user_avatar', '') || App.avatarUrl(ls('user_name', 'Y'))) + '" style="width:56px;height:56px;border-radius:50%;object-fit:cover">' +
      '<button class="btn sec sm" data-act="pickAvatar"><span data-icon="camera" data-icon-size="15"></span>Rasm</button></div>' +
      '<label class="field"><span>Ism</span><input class="input" id="set-name" value="' + App.esc(ls('user_name', '')) + '" placeholder="Ismingiz"></label>' +
      '<label class="field"><span>Shior (bio)</span><input class="input" id="set-bio" value="' + App.esc(ls('user_bio', '')) + '" placeholder="Maqsad sari olg\'a!"></label>' +
      '<button class="btn" data-act="saveProfile">Saqlash</button>';
    App.sheet(html, { title: 'Profil' });
  };
  App.actions.pickAvatar = function () { App.el('av-file').click(); };
  App.actions.pickIcon = function () { App.el('icon-file').click(); };
  App.actions.saveProfile = function () {
    localStorage.setItem('user_name', App.el('set-name').value.trim());
    var bio = App.el('set-bio').value.trim();
    if (bio) localStorage.setItem('user_bio', bio); else localStorage.removeItem('user_bio');
    App.closeSheet(); App.toast('✅ Saqlandi'); App.reload();
  };

  /* To'liq PostgreSQL ma'lumotlar bazasini .sql fayl qilib yuklab olish */
  App.actions.dbExport = function () {
    App.toast('📦 Baza zaxirasi tayyorlanmoqda...');
    var a = document.createElement('a');
    a.href = '/api?action=db_export';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 1000);
  };

  /* Bazani .sql fayldan qayta tiklash */
  App.actions.dbImportPrompt = function () {
    App.confirm(
      '⚠️ Diqqat! Ushbu amal kompyuteringizdagi .sql zaxira faylidan ma\'lumotlar bazasini to\'liq qayta tiklaydi. Davom etasizmi?',
      function () {
        var inp = App.el('db-restore-file');
        if (inp) inp.click();
      },
      { danger: true, yes: 'Faylni tanlash' }
    );
  };

  /* To'liq zaxira: serverdagi asosiy ma'lumot + brauzerdagi sozlamalar bitta JSON faylga */
  App.actions.exportAll = function () {
    App.toast('Zaxira tayyorlanmoqda...');
    var dump = {
      version: 1,
      olingan: new Date().toISOString(),
      manba: location.origin,
      local: {},
      server: {}
    };
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        dump.local[k] = localStorage.getItem(k);
      }
    } catch (e) {}

    // Serverdan: maqsadlar, lug'atlar (2 til), test tuzilishi va natijalar tarixi
    var jobs = [
      App.call('get_data', null, { query: 'db=Global_Data' }).then(function (j) { dump.server.goals = j; }),
      App.call('get_dict_data', null, { query: 'lang=english' }).then(function (j) { dump.server.dict_english = j; }),
      App.call('get_dict_data', null, { query: 'lang=russian' }).then(function (j) { dump.server.dict_russian = j; }),
      App.call('get_structure').then(function (j) { dump.server.quiz_structure = j; }),
      App.call('get_quiz_results').then(function (j) { dump.server.quiz_results = j; }),
      App.call('get_mistakes', null, { query: 'lang=english' }).then(function (j) { dump.server.mistakes_english = j; }),
      App.call('get_mistakes', null, { query: 'lang=russian' }).then(function (j) { dump.server.mistakes_russian = j; })
    ].map(function (p) { return p.catch(function () {}); }); // bittasi ishlamasa ham qolgani olinsin

    Promise.all(jobs).then(function () {
      var blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var d = new Date();
      a.href = url;
      a.download = 'yordamchi-zaxira-' + d.getFullYear() + '-' +
        ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + '.json';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
      App.toast('✅ Zaxira yuklab olindi');
    });
  };

  /* Menyu bo'limlarini ko'rsatish/yashirish */
  App.actions.navConfig = function () {
    if (!window.NavConfig) return;
    var hidden = NavConfig.hidden();
    var html =
      '<p class="muted" style="font-size:12.5px;margin:0 0 12px">Yashirilgan bo\'limlar menyudan olib tashlanadi. "Bosh" va "Sozlamalar" doim qoladi.</p>' +
      NavConfig.all.filter(function (i) { return i.v !== 'home' && i.v !== 'settings'; }).map(function (i) {
        var on = hidden.indexOf(i.v) < 0;
        return '<div class="list-row"><span class="li-ic" data-icon="' + i.ic + '" data-icon-size="15"></span>' +
          '<div class="li-main"><div class="li-title">' + i.n + '</div></div>' +
          '<button class="nv-tog' + (on ? ' on' : '') + '" data-v="' + i.v + '">' + (on ? 'Ko\'rinadi' : 'Yashirilgan') + '</button></div>';
      }).join('');
    var sh = App.sheet(html, { title: 'Menyu bo\'limlari' });
    sh.querySelectorAll('.nv-tog').forEach(function (b) {
      b.onclick = function () {
        var v = b.getAttribute('data-v');
        var cur = NavConfig.hidden();
        var i = cur.indexOf(v);
        if (i < 0) cur.push(v); else cur.splice(i, 1);
        localStorage.setItem('nav_hidden_v1', JSON.stringify(cur));
        var on = cur.indexOf(v) < 0;
        b.classList.toggle('on', on);
        b.textContent = on ? 'Ko\'rinadi' : 'Yashirilgan';
        if (window.NavRebuild) NavRebuild();
      };
    });
  };

  App.actions.setTheme = function (a) {
    // Tanlov localStorage'ga yoziladi -> remote-storage uni serverga
    // sinxronlaydi -> boshqa qurilmada bootstrap qaytadan qo'llaydi.
    try { localStorage.setItem('app_theme', a.v); } catch (e) {}
    App.applyTheme();   // data-theme + brauzer paneli rangi
    App.reload();
  };

  /* =========================================================
     SESSIYA — o'quv jarayoni sozlamalari.
     LMS (lms.tuit.uz) hisobi shu yerda ulanadi: parol SERVERDA shifrlangan
     holda saqlanadi va hech qachon qaytarilmaydi (localStorage'ga ham
     yozilmaydi — u brauzerga va sinxronga tushib ketardi).
     Tortilgan darslar Kun hisobi va bosh sahifadagi "Bugungi reja"da
     qo'lda kiritilgan kurs/ish vaqtlari bilan BIRGA ko'rinadi.
     ========================================================= */
  function renderSessiyaSub() {
    var el = App.el('ss-sub'); if (!el) return;
    App.call('lms_status').then(function (j) {
      var e = App.el('ss-sub'); if (!e) return;
      if (!j.connected) { e.textContent = 'LMS ulanmagan — bosib ulang'; return; }
      var bits = [j.semester_name || 'semestr tanlanmagan'];
      if (j.lessons) bits.push(j.lessons + ' ta dars');
      if (j.last_error) bits.push('⚠️ ' + j.last_error);
      e.textContent = bits.join(' · ');
    }).catch(function () {});
  }

  App.actions.sessiya = function () {
    var sh = App.sheet('<div id="ss-body"><div class="load-wrap"><div class="spinner"></div></div></div>',
      { title: 'Sessiya' });
    App.icons(sh);
    loadSessiya();
  };

  function loadSessiya() {
    App.call('lms_status').then(drawSessiya).catch(function (e) {
      var b = App.el('ss-body');
      if (b) b.innerHTML = App.empty({ icon: 'alert', title: 'Yuklanmadi', text: e.message });
    });
  }

  function drawSessiya(st) {
    var box = App.el('ss-body'); if (!box) return;
    var sems = st.semesters || [];

    if (!st.connected) {
      box.innerHTML =
        '<p class="muted" style="font-size:12.5px;margin:0 0 14px;line-height:1.6">' +
        'LMS (lms.tuit.uz) hisobingizni ulasangiz, dars jadvali avtomatik tortiladi va ' +
        'Kun hisobida o\'zingiz qo\'shgan kurs/ish vaqtlari bilan birga chiqadi.<br>' +
        '<b>Parol serverda shifrlanadi</b> va brauzerga hech qachon qaytarilmaydi.</p>' +
        '<label class="field"><span>Login (talaba ID)</span>' +
        '<input class="input" id="ss-login" autocomplete="username" placeholder="masalan: 1BK00000"></label>' +
        '<label class="field"><span>Parol</span>' +
        '<input class="input" id="ss-pass" type="password" autocomplete="current-password"></label>' +
        '<button class="btn" id="ss-connect">Ulash va jadvalni tortish</button>';
      box.querySelector('#ss-connect').onclick = function () {
        var login = box.querySelector('#ss-login').value.trim();
        var pass = box.querySelector('#ss-pass').value;
        if (!login || !pass) return App.toast('Login va parolni kiriting');
        var btn = box.querySelector('#ss-connect');
        btn.disabled = true; btn.textContent = 'Ulanmoqda...';
        App.call('lms_connect', { login: login, password: pass }).then(function (j) {
          App.toast('✅ Ulandi — ' + (j.synced || 0) + ' ta dars');
          drawSessiya(j);
          renderSessiyaSub();
          if (window.LmsDay) { LmsDay.setConnected(true); LmsDay.clear(); }
        }).catch(function (e) {
          App.toast('⚠️ ' + e.message);
          btn.disabled = false; btn.textContent = 'Ulash va jadvalni tortish';
        });
      };
      return;
    }

    box.innerHTML =
      '<div class="list-row" style="border-bottom:none">' +
      '<span class="li-ic" style="background:var(--success-soft);color:var(--success)" data-icon="check" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title">' + App.esc(st.student_name || st.login) + '</div>' +
      '<div class="li-sub">' + App.esc(st.login) + ' · ' + (st.lessons || 0) + ' ta dars saqlangan</div></div></div>' +
      (st.last_sync ? '<p class="muted" style="font-size:11.5px;margin:-4px 1px 12px">Oxirgi yangilash: ' + App.esc(st.last_sync) + '</p>' : '') +
      (!st.lessons && !st.last_error
        ? '<p class="muted" style="font-size:12px;margin:-4px 1px 12px;line-height:1.55">' +
          'LMS tizimiga ulangan, ammo hozirda darslar topilmadi (ta\'til bo\'lishi mumkin). ' +
          'O\'zingiz kiritgan mashg\'ulot va ishlar qoladi.</p>'
        : '') +
      (st.last_error ? '<p style="font-size:12px;color:var(--danger);margin:-4px 1px 12px">⚠️ ' + App.esc(st.last_error) + '</p>' : '') +

      '<label class="list-row" style="cursor:pointer">' +
      '<div class="li-main"><div class="li-title">Avtomatik yangilash</div>' +
      '<div class="li-sub">Kun hisobi ochilganda kuniga bir marta jadvalni yangilaydi</div></div>' +
      '<input type="checkbox" id="ss-auto" style="width:20px;height:20px;accent-color:var(--success)"' +
      (st.auto_sync ? ' checked' : '') + '></label>' +

      '<button class="btn" id="ss-sync" style="margin-top:6px">Jadvalni hozir yangilash</button>' +

      '<div class="list-label" style="margin-top:18px">Darsdan tashqari</div>' +
      '<button class="list-row" data-act="sessiyaKun">' +
      '<span class="li-ic" data-icon="calendar" data-icon-size="15"></span>' +
      '<div class="li-main"><div class="li-title">Kurs va ish vaqtlarini qo\'shish</div>' +
      '<div class="li-sub">Kun hisobida: ish, mustaqil o\'qish, sport, uyqu — vaqti bilan</div></div>' +
      '<span class="li-chev" data-icon="arrowLeft" data-icon-size="16" style="transform:rotate(180deg)"></span></button>' +

      '<button class="btn ghost" id="ss-off" style="margin-top:14px;color:var(--danger);border-color:var(--danger-soft)">Hisobni uzish</button>';
    App.icons(box);

    var semSel = box.querySelector('#ss-sem');
    box.querySelector('#ss-sync').onclick = function () {
      var btn = box.querySelector('#ss-sync');
      btn.disabled = true; btn.textContent = 'Yangilanmoqda...';
      App.call('lms_sync', semSel ? { semester_id: semSel.value } : {}).then(function (j) {
        App.toast('✅ ' + (j.synced || 0) + ' ta dars yangilandi');
        if (window.LmsDay) { LmsDay.setConnected(true); LmsDay.clear(); }
        drawSessiya(j); renderSessiyaSub();
      }).catch(function (e) {
        App.toast('⚠️ ' + e.message);
        btn.disabled = false; btn.textContent = 'Jadvalni hozir yangilash';
      });
    };
    box.querySelector('#ss-auto').onchange = function () {
      App.call('lms_options', { auto_sync: this.checked }).catch(function (e) { App.toast('⚠️ ' + e.message); });
    };
    box.querySelector('#ss-off').onclick = function () {
      App.confirm('LMS hisobi uziladi va tortilgan darslar o\'chiriladi. Qo\'lda kiritgan mashg\'ulotlaringizga tegilmaydi.', function () {
        App.call('lms_disconnect', {}).then(function () {
          // Uzilgach `lmsDup` bayroqlari e'tiborga olinmaydi — qo'lda kiritilgan
          // dars jadvali avvalgidek to'liq qaytadi.
          if (window.LmsDay) { LmsDay.setConnected(false); LmsDay.clear(); }
          App.toast('Uzildi'); loadSessiya(); renderSessiyaSub();
        }).catch(function (e) { App.toast('⚠️ ' + e.message); });
      }, { danger: true, yes: 'Uzish' });
    };
  }

  function formatBytes(bytes) {
    var b = Number(bytes || 0);
    if (!b || b <= 0) return '';
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return b + ' B';
  }

  function fetchAppManifest() {
    return fetch(App.api + '?action=app_manifest&_=' + Date.now(), {
      method: 'GET',
      cache: 'no-store'
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  function renderSyncSub() {
    var el = document.getElementById('sync-row-sub');
    var qLen = (App._qRead ? App._qRead().length : 0);
    var st = App.shellStatus || (window.YordamchiShell && YordamchiShell.getStatus ? YordamchiShell.getStatus() : null);
    if (el) {
      if (st) {
        var parts = [];
        if (st.platform) parts.push(String(st.platform).toUpperCase());
        if (st.webVersion) parts.push('v' + st.webVersion);
        if (st.syncQueueCount > 0 || qLen > 0) {
          parts.push('Navbat: ' + Math.max(Number(st.syncQueueCount || 0), qLen));
        } else {
          parts.push('Sinxronlangan');
        }
        if (st.otaState === 'downloading') parts.push('Yuklanmoqda ' + Math.round(st.otaProgress || 0) + '%');
        else if (st.otaState === 'ready') parts.push('Yangilanish tayyor');
        el.textContent = parts.join(' · ');
      } else {
        el.textContent = qLen > 0
          ? 'Yuborilmagan amallar: ' + qLen + ' ta'
          : 'Oflayn navbat, OTA yangilanish va ulangan qurilmalar';
      }
    }
    if (!window._yordamchiSyncSubBound) {
      window._yordamchiSyncSubBound = true;
      window.addEventListener('yordamchi:shell-status', function () { renderSyncSub(); });
    }
  }

  App.actions.downloadApk = function () {
    var sh = App.sheet(
      '<div style="text-align:center;padding:8px 0 16px">' +
      '<div style="width:52px;height:52px;border-radius:14px;background:var(--accent-soft);color:var(--accent);display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px">' +
        '<span data-icon="download" data-icon-size="24"></span>' +
      '</div>' +
      '<h3 style="margin:0 0 6px">Yordamchi Android ilovasi</h3>' +
      '<p class="muted" id="apk-dl-sub" style="font-size:13px;margin:0 0 18px;line-height:1.5">' +
        'Oflayn rejimda ham to\'liq ishlaydi va yangilanishlarni fonda avtomatik yuklaydi.' +
      '</p>' +
      '<a id="apk-dl-link" href="/assets/downloads/yordamchi.apk" download="yordamchi.apk" class="btn" ' +
        'style="display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;width:100%;margin-bottom:10px;background:var(--accent);color:var(--accent-ink)">' +
        '<span data-icon="download" data-icon-size="16"></span>' +
        '<span id="apk-dl-label">Android APK yuklab olish</span>' +
      '</a>' +
      (window._deferredPWAInstallPrompt
        ? '<button class="btn ghost" id="pwa-inst-act-btn" style="width:100%">Brauzer ilovasi sifatida o\'rnatish (PWA)</button>'
        : '') +
      '</div>',
      { title: 'Android ilova' }
    );
    App.icons(sh);
    var pb = document.getElementById('pwa-inst-act-btn');
    if (pb && window._deferredPWAInstallPrompt) {
      pb.onclick = function () {
        window._deferredPWAInstallPrompt.prompt();
        App.closeSheet();
      };
    }
    fetchAppManifest().then(function (res) {
      var m = res && res.manifest;
      var a = m && m.shell && m.shell.android;
      if (!a || !a.url || !sh.isConnected) return;
      var link = sh.querySelector('#apk-dl-link');
      var lbl = sh.querySelector('#apk-dl-label');
      var sub = sh.querySelector('#apk-dl-sub');
      if (link) link.href = a.url;
      if (lbl) lbl.textContent = 'Android APK yuklab olish' + (a.size ? ' (' + formatBytes(a.size) + ')' : '');
      if (sub && a.version) {
        sub.textContent = 'Talqin: v' + a.version + ' · Oflayn ishlaydi va kontent/ilova yangilanishlarini o\'zi yuklab oladi.';
      }
    });
  };

  App.actions.downloadLinuxDeb = function () {
    var sh = App.sheet(
      '<div style="text-align:center;padding:8px 0 14px">' +
      '<div style="width:52px;height:52px;border-radius:14px;background:var(--accent-soft);color:var(--accent);display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px">' +
        '<span data-icon="download" data-icon-size="24"></span>' +
      '</div>' +
      '<h3 style="margin:0 0 6px">Yordamchi Kompyuter Dasturi</h3>' +
      '<p class="muted" id="desk-dl-sub" style="font-size:13px;margin:0 0 16px;line-height:1.5">' +
        'Oflayn kesh, xavfsiz token va avtomatik OTA yangilanish bilan ishlaydi.' +
      '</p>' +
      '<a id="deb-dl-link" href="/assets/downloads/yordamchi_2.0.0_amd64.deb" download="yordamchi_2.0.0_amd64.deb" class="btn" ' +
        'style="display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;width:100%;margin-bottom:10px;background:var(--accent);color:var(--accent-ink)">' +
        '<span data-icon="download" data-icon-size="16"></span>' +
        '<span id="deb-dl-label">Ubuntu / Debian (.deb) yuklab olish</span>' +
      '</a>' +
      '<a id="appimg-dl-link" href="/assets/downloads/Yordamchi-2.0.0.AppImage" download="Yordamchi-2.0.0.AppImage" style="display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;width:100%;margin-bottom:10px" class="btn sec">' +
        '<span data-icon="download" data-icon-size="16"></span>' +
        '<span id="appimg-dl-label">Universal Linux (.AppImage)</span>' +
      '</a>' +
      '<p class="muted" style="font-size:11.5px;margin:8px 0 0;line-height:1.45">' +
        'O\'rnatish: sudo apt install ./yordamchi_2.0.0_amd64.deb' +
      '</p>' +
      '</div>',
      { title: 'Kompyuter dasturi' }
    );
    App.icons(sh);
    fetchAppManifest().then(function (res) {
      var m = res && res.manifest;
      var shObj = m && m.shell;
      if (!shObj || !sh.isConnected) return;
      var deb = shObj.linux_deb;
      if (deb && deb.url) {
        var dl = sh.querySelector('#deb-dl-link');
        var dLbl = sh.querySelector('#deb-dl-label');
        var sub = sh.querySelector('#desk-dl-sub');
        if (dl) {
          dl.href = deb.url;
          dl.setAttribute('download', String(deb.url).split('/').pop() || 'yordamchi_amd64.deb');
        }
        if (dLbl) dLbl.textContent = 'Ubuntu / Debian (.deb)' + (deb.size ? ' (' + formatBytes(deb.size) + ')' : '');
        if (sub && deb.version) {
          sub.textContent = 'Talqin: v' + deb.version + ' · Oflayn ishlaydi va yangilanishlarni avtomatik oladi.';
        }
      }
      var appImg = shObj.linux_appimage;
      if (appImg && appImg.url) {
        var al = sh.querySelector('#appimg-dl-link');
        var aLbl = sh.querySelector('#appimg-dl-label');
        if (al) {
          al.href = appImg.url;
          al.setAttribute('download', String(appImg.url).split('/').pop() || 'Yordamchi.AppImage');
          al.style.display = 'flex';
        }
        if (aLbl) aLbl.textContent = 'Universal Linux (.AppImage)' + (appImg.size ? ' (' + formatBytes(appImg.size) + ')' : '');
      }
    });
  };

  App.actions.syncCenter = function () {
    var sh = App.sheet(
      '<div id="sync-center-body">' +
        '<div id="sync-shell-box" style="margin-bottom:16px"></div>' +
        '<div class="list-label" style="margin-top:4px">Ulangan qurilmalar</div>' +
        '<div id="sync-tokens-box"><div class="load-wrap"><div class="spinner"></div></div></div>' +
      '</div>',
      { title: 'Qurilmalar va sinxronizatsiya', cls: 'wide-sheet' }
    );

    var OTA_LABEL = {
      idle: 'Yangilangan',
      checking: 'Yangilanish tekshirilmoqda...',
      downloading: 'Yangilanish yuklanmoqda...',
      applying: 'Yangi talqin o\'rnatilmoqda...',
      ready: 'Yangi talqin qo\'llashga tayyor',
      error: 'Yangilanishda xatolik'
    };

    function drawShellBox() {
      var box = sh.querySelector('#sync-shell-box');
      if (!box) return;
      var nativeApi = window.YordamchiShell || null;
      var st = App.shellStatus || (nativeApi && nativeApi.getStatus ? nativeApi.getStatus() : null);
      var qLen = (App._qRead ? App._qRead().length : 0);
      var totalPending = Math.max(Number((st && st.syncQueueCount) || 0), qLen);
      var stateKey = (st && st.otaState) || 'idle';
      var pct = Math.max(0, Math.min(100, Math.round(Number((st && st.otaProgress) || 0))));
      var showBar = stateKey === 'downloading' || stateKey === 'checking' || stateKey === 'applying' || stateKey === 'ready';

      box.innerHTML =
        '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:14px;padding:14px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px">' +
            '<div>' +
              '<div style="font-weight:700;font-size:14px">' +
                (nativeApi ? 'Ilova qobig\'i (' + App.esc((st && st.platform) || 'Native') + ')' : 'Veb brauzer rejimi') +
              '</div>' +
              '<div class="muted" style="font-size:12px;margin-top:2px">' +
                (st && st.webVersion ? 'Web: v' + App.esc(st.webVersion) + ' · ' : '') +
                (st && st.shellVersion ? 'Qobiq: v' + App.esc(st.shellVersion) + ' · ' : '') +
                'Oflayn navbat: ' + totalPending + ' ta' +
              '</div>' +
            '</div>' +
            '<span class="muted" style="font-size:11.5px;font-weight:600">' +
              App.esc((st && st.otaMessage) || OTA_LABEL[stateKey] || 'Tayyor') +
            '</span>' +
          '</div>' +
          (showBar
            ? '<div style="margin:8px 0 10px">' +
                '<div style="height:6px;border-radius:999px;background:var(--border);overflow:hidden">' +
                  '<div style="height:100%;width:' + pct + '%;background:var(--accent);transition:width .2s ease"></div>' +
                '</div>' +
                '<div class="muted" style="font-size:11px;margin-top:4px;text-align:right">' + pct + '%</div>' +
              '</div>'
            : '') +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
            '<button type="button" class="btn sm" id="sync-now-btn" style="flex:1;min-width:130px">' +
              '<span data-icon="refresh" data-icon-size="14"></span> Hozir sinxronlash' +
            '</button>' +
            '<button type="button" class="btn sec sm" id="ota-check-btn" style="flex:1;min-width:150px">' +
              '<span data-icon="download" data-icon-size="14"></span> Yangilanishni tekshirish' +
            '</button>' +
            (stateKey === 'ready' && nativeApi && nativeApi.applyUpdate
              ? '<button type="button" class="btn sm" id="ota-sheet-apply-btn" style="width:100%;background:var(--accent);color:var(--accent-ink)">Yangi talqinni qo\'llash</button>'
              : '') +
          '</div>' +
        '</div>';
      App.icons(box);

      var btnSync = box.querySelector('#sync-now-btn');
      if (btnSync) {
        btnSync.onclick = function () {
          btnSync.disabled = true;
          btnSync.textContent = 'Sinxronlanmoqda...';
          var p = (nativeApi && nativeApi.syncNow) ? nativeApi.syncNow() : Promise.resolve();
          Promise.resolve(p)
            .then(function () { return App.syncOffline ? App.syncOffline() : null; })
            .then(function () { return App.checkRemoteSync ? App.checkRemoteSync(true) : null; })
            .then(function () {
              App.toast('Sinxronizatsiya yakunlandi');
              drawShellBox();
              loadTokens();
            })
            .catch(function (e) {
              App.toast('Xatolik: ' + (e && e.message ? e.message : 'Sinxronizatsiya amalga oshmadi'));
              drawShellBox();
            });
        };
      }

      var btnCheck = box.querySelector('#ota-check-btn');
      if (btnCheck) {
        btnCheck.onclick = function () {
          btnCheck.disabled = true;
          btnCheck.textContent = 'Tekshirilmoqda...';
          if (nativeApi && nativeApi.checkUpdates) {
            Promise.resolve(nativeApi.checkUpdates())
              .catch(function () {})
              .finally(function () { drawShellBox(); });
            return;
          }
          fetchAppManifest().then(function (res) {
            btnCheck.disabled = false;
            drawShellBox();
            if (res && res.manifest && res.manifest.web_version) {
              App.toast('Oxirgi server talqini: v' + res.manifest.web_version);
            } else {
              App.toast('Server manifestini olishda xatolik');
            }
          });
        };
      }

      var btnApply = box.querySelector('#ota-sheet-apply-btn');
      if (btnApply && nativeApi && nativeApi.applyUpdate) {
        btnApply.onclick = function () {
          btnApply.disabled = true;
          btnApply.textContent = 'Qo\'llanmoqda...';
          nativeApi.applyUpdate();
        };
      }
    }

    function loadTokens() {
      var box = sh.querySelector('#sync-tokens-box');
      if (!box) return;
      box.innerHTML = '<div class="load-wrap"><div class="spinner"></div></div>';
      App.call('app_tokens_list', null, { method: 'GET' })
        .then(function (res) {
          if (!sh.isConnected) return;
          var list = (res && res.tokens) || [];
          if (!list.length) {
            box.innerHTML =
              '<div style="padding:20px 14px;text-align:center;background:var(--bg-card);border:1px dashed var(--border);border-radius:12px">' +
                '<div style="font-weight:700;font-size:13.5px;margin-bottom:4px">Ulangan ilovalar yo\'q</div>' +
                '<div class="muted" style="font-size:12px;line-height:1.45">Mobil yoki kompyuter ilovasidan kirish kodi bilan kirganingizda qurilma shu yerda ko\'rinadi.</div>' +
              '</div>';
            return;
          }
          box.innerHTML = list.map(function (t) {
            var title = (t.device_name || t.platform || 'Qurilma');
            var meta = [
              String(t.platform || '').toUpperCase(),
              t.app_version ? 'v' + t.app_version : '',
              t.last_used_at ? 'Oxirgi faollik: ' + String(t.last_used_at).slice(0, 16).replace('T', ' ') : ''
            ].filter(Boolean).join(' · ');
            return '<div class="list-row" style="padding:10px 4px">' +
              '<span class="li-ic" style="background:var(--accent-soft);color:var(--accent)" data-icon="globe" data-icon-size="15"></span>' +
              '<div class="li-main">' +
                '<div class="li-title">' + App.esc(title) + '</div>' +
                '<div class="li-sub">' + App.esc(meta) + '</div>' +
              '</div>' +
              '<button type="button" class="btn sec sm sync-rev-btn" data-id="' + Number(t.id) + '" style="color:var(--danger)">Uzish</button>' +
            '</div>';
          }).join('');
          App.icons(box);
          box.querySelectorAll('.sync-rev-btn').forEach(function (b) {
            b.onclick = function () {
              var tid = parseInt(b.getAttribute('data-id'), 10);
              App.confirm('Ushbu qurilma sessiyasini uzishni tasdiqlaysizmi?', function () {
                b.disabled = true;
                App.call('app_token_revoke', { id: tid })
                  .then(function () {
                    App.toast('Qurilma uzildi');
                    loadTokens();
                  })
                  .catch(function (e) {
                    App.toast('Xatolik: ' + e.message);
                    b.disabled = false;
                  });
              }, { danger: true, yes: 'Uzish' });
            };
          });
        })
        .catch(function (err) {
          if (!sh.isConnected) return;
          box.innerHTML =
            '<div style="padding:18px 14px;text-align:center;background:var(--bg-card);border:1px solid var(--border);border-radius:12px">' +
              '<div style="font-weight:700;font-size:13.5px;margin-bottom:4px">Qurilmalarni yuklab bo\'lmadi</div>' +
              '<div class="muted" style="font-size:12px;margin-bottom:10px">' + App.esc(err && err.message ? err.message : 'Tarmoq xatosi') + '</div>' +
              '<button type="button" class="btn sec sm" id="sync-tokens-retry">Qayta urinish</button>' +
            '</div>';
          var rt = box.querySelector('#sync-tokens-retry');
          if (rt) rt.onclick = loadTokens;
        });
    }

    var onStatus = function () {
      if (!sh.isConnected) {
        window.removeEventListener('yordamchi:shell-status', onStatus);
        return;
      }
      drawShellBox();
    };
    window.addEventListener('yordamchi:shell-status', onStatus);

    drawShellBox();
    loadTokens();
  };

  App.actions.sessiyaKun = function () { App.closeSheet(); App.go('kun'); };

  /* Qo'shish va tahrirlash bitta oyna: `a.id` bo'lsa — tahrirlash. */
  function deadlineSheet(existing) {
    var d = existing || { name: '', start: '', end: '', status: '' };
    var html =
      '<label class="field"><span>Nomi</span><input class="input" id="dl-n" placeholder="Masalan: IELTS" value="' + App.esc(d.name || '') + '"></label>' +
      '<label class="field"><span>Boshlanish</span><input class="input" type="date" id="dl-s" value="' + App.esc(d.start || '') + '"></label>' +
      '<label class="field"><span>Tugash</span><input class="input" type="date" id="dl-e" value="' + App.esc(d.end || '') + '"></label>' +
      (existing
        ? '<label class="list-row" style="cursor:pointer"><div class="li-main"><div class="li-title">Bajarildi</div>' +
          '<div class="li-sub">Belgilansa, ro\'yxatda va grafikda faol deadline sifatida chiqmaydi</div></div>' +
          '<input type="checkbox" id="dl-done" style="width:20px;height:20px;accent-color:var(--success)"' +
          (d.status === 'done' ? ' checked' : '') + '></label>'
        : '') +
      '<button class="btn" id="dl-save">' + (existing ? 'Saqlash' : 'Qo\'shish') + '</button>' +
      (existing
        ? '<button class="btn ghost" id="dl-del" style="margin-top:10px;color:var(--danger);border-color:var(--danger-soft)">O\'chirish</button>'
        : '');
    var sh = App.sheet(html, { title: existing ? d.name : 'Yangi deadline' });
    App.icons(sh);

    sh.querySelector('#dl-save').onclick = function () {
      var n = sh.querySelector('#dl-n').value.trim();
      var s = sh.querySelector('#dl-s').value, e = sh.querySelector('#dl-e').value;
      if (!n || !e) return App.toast('Nomi va tugash sanasi kerak');
      if (s && e && s > e) return App.toast('Boshlanish sanasi tugashdan keyin bo\'lmasin');
      var doneEl = sh.querySelector('#dl-done');
      var arr = dls();
      if (existing) {
        arr = arr.map(function (x) {
          return x.id === existing.id
            ? { id: x.id, name: n, start: s, end: e, status: (doneEl && doneEl.checked) ? 'done' : '' }
            : x;
        });
      } else {
        arr.push({ id: 'dl_' + Date.now(), name: n, start: s, end: e, status: '' });
      }
      saveDls(arr);
      App.closeSheet(); App.toast('✅ Saqlandi'); App.reload();
    };

    var delBtn = sh.querySelector('#dl-del');
    if (delBtn) delBtn.onclick = function () {
      App.confirm('"' + d.name + '" deadline o\'chiriladi.', function () {
        saveDls(dls().filter(function (x) { return x.id !== existing.id; }));
        App.closeSheet(); App.reload();
      }, { danger: true, yes: 'O\'chirish' });
    };
  }

  App.actions.addDeadline = function () { deadlineSheet(null); };
  App.actions.editDeadline = function (a) {
    var d = dls().filter(function (x) { return x.id === a.id; })[0];
    if (d) deadlineSheet(d);
  };
  /* Eslatma: deadline o'chirish `deadlineSheet` ichidagi "O'chirish" tugmasi
     orqali (tasdiqlash bilan) bajariladi. Ilgari shu yerda tasdiqlashsiz
     `delDeadline` action ham turardi — hech qayerdan chaqirilmasdi, shuning
     uchun olib tashlandi (bitta ish uchun ikkita yo'l qolmasin). */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function countdownText(target) {
    var now = new Date();
    if (target <= now) return 'Tugadi';
    var y = target.getFullYear() - now.getFullYear();
    var m = target.getMonth() - now.getMonth();
    var d = target.getDate() - now.getDate();
    var h = target.getHours() - now.getHours();
    var mi = target.getMinutes() - now.getMinutes();
    var s = target.getSeconds() - now.getSeconds();
    if (s < 0) { s += 60; mi--; }
    if (mi < 0) { mi += 60; h--; }
    if (h < 0) { h += 24; d--; }
    if (d < 0) { d += new Date(target.getFullYear(), target.getMonth(), 0).getDate(); m--; }
    if (m < 0) { m += 12; y--; }
    return pad2(y) + ':' + pad2(m) + ':' + pad2(d) + ' ' + pad2(h) + ':' + pad2(mi) + ':' + pad2(s);
  }
  function startCountdown(id, target) {
    function tick() {
      var el = document.getElementById('dlc-' + id);
      if (!el) { clearInterval(timer); return; }
      el.textContent = countdownText(target);
    }
    var timer = setInterval(tick, 1000);
    tick();
  }

  function renderDeadlines() {
    var box = App.el('dl-list'); if (!box) return;
    var arr = dls();
    if (!arr.length) { box.innerHTML = '<p class="muted" style="font-size:13px;margin:0 1px 4px">Deadline yo\'q</p>'; return; }
    box.innerHTML = arr.map(function (d) {
      var done = d.status === 'done';
      return '<div class="list-row"' + (done ? ' style="opacity:.55"' : '') + '>' +
        '<div class="li-ic" style="background:' + (done ? 'var(--success)' : 'var(--warn)') + ';color:#3a2a08">' +
        '<span data-icon="' + (done ? 'check' : 'calendar') + '" data-icon-size="15"></span></div>' +
        '<button class="li-main li-btn" data-act="editDeadline" data-arg=\'' + App.arg({ id: d.id }) + '\'>' +
        '<div class="li-title"' + (done ? ' style="text-decoration:line-through"' : '') + '>' + App.esc(d.name) + '</div>' +
        (done
          ? '<div class="li-sub">Bajarildi</div>'
          : '<div class="li-sub dl-count" id="dlc-' + d.id + '"></div>') +
        '</button>' +
        App.dlDates(d) +
        '<button class="icon-btn ghost" style="width:28px;height:28px" data-act="editDeadline" data-arg=\'' + App.arg({ id: d.id }) + '\'><span data-icon="edit" data-icon-size="14"></span></button></div>';
    }).join('');
    App.icons(box);
    // Sanoq faqat bajarilmaganlarida ketadi (bajarilganida matn o'rnini egallagan)
    arr.forEach(function (d) { if (d.status !== 'done') startCountdown(d.id, new Date(d.end)); });
  }


  /* ---------- Favqulodda kirish kodi ----------
     Kod OCHIQ SAQLANMAYDI: bazada faqat bcrypt xeshi turadi. Shuning uchun
     "kodni ko'rsatish" degan narsa yo'q — faqat YANGISINI yasash mumkin va
     u bir marta, aynan shu oynachada ko'rsatiladi. Yo'qotilsa yangisi
     yasaladi, eskisi shu zahoti ishlamay qoladi. */
  /* Favqulodda kirish kodi.

     Kodni EGASI yozadi, tizim yasamaydi. Ilgari aksincha edi va bu
     ishlamadi: tasodifiy kod eslab qolinmasdi, o'sha zahoti ko'chirib
     olinmasa esa butunlay yo'qolardi — favqulodda yo'l aynan kerak
     bo'lgan paytda ochilmasdi.

     Kod yozilayotganda OCHIQ ko'rinadi (yulduzcha bilan berkitilmaydi):
     bu yerga faqat tizimga kirgan egasi tusha oladi, berkitilsa esa
     xato yozib qo'yish ehtimoli ortardi — keyin uni tekshirib
     bo'lmasdi, chunki bazada faqat xesh qoladi. */
  App.actions.accessCode = function () {
    var LEN = 12;
    var sh = App.sheet('<div id="ac-body"><div class="load-wrap"><div class="spinner"></div></div></div>',
      { title: 'Kirish kodi' });

    function draw(st) {
      var body = sh.querySelector('#ac-body'); if (!body) return;
      body.innerHTML =
        '<p class="muted" style="font-size:12.5px;margin:0 0 14px;line-height:1.55">' +
        'Sayt, mobil va kompyuter ilovalariga kirish uchun yagona 12 belgilik maxfiy kod. ' +
        'Kodni <b>o\'zingiz</b> tanlaysiz — eslab qoladigan, lekin taxmin qilinmaydigan bo\'lsin.</p>' +

        (st.bor
          ? '<div class="list-row" style="padding:10px 1px"><div class="li-main">' +
            '<div class="li-title">Kod o\'rnatilgan</div>' +
            '<div class="li-sub">O\'rnatilgan: ' + App.esc(st.yaratilgan || '—') +
            (st.oxirgi_ishlatilgan ? ' · Oxirgi ishlatilgan: ' + App.esc(st.oxirgi_ishlatilgan) : '') +
            '</div></div></div>'
          : '<div class="list-row" style="padding:10px 1px"><div class="li-main">' +
            '<div class="li-title">Kod o\'rnatilmagan</div>' +
            '<div class="li-sub">Hozircha 12 belgili kirish kodi belgilanmagan</div>' +
            '</div></div>') +

        '<label class="field" style="margin:14px 0 6px"><span>' +
          (st.bor ? 'Yangi kod' : 'Kod') + ' (' + LEN + ' belgi)</span>' +
        '<input class="input" id="ac-inp" type="text" autocomplete="off" ' +
          'autocapitalize="characters" spellcheck="false" maxlength="24" ' +
          'placeholder="' + LEN + ' ta belgi kiriting" style="letter-spacing:.06em"></label>' +
        '<div class="muted" id="ac-hint" style="font-size:11.5px;margin:0 0 12px">' +
          'Bo\'shliq va chiziqcha hisobga olinmaydi · 0/' + LEN + '</div>' +

        '<button class="btn" id="ac-save" disabled>' +
        (st.bor ? 'Kodni almashtirish' : 'Kodni o\'rnatish') + '</button>';

      App.icons(body);

      var inp  = body.querySelector('#ac-inp');
      var hint = body.querySelector('#ac-hint');
      var save = body.querySelector('#ac-save');

      /* Serverdagi `normalize()` bilan AYNAN bir xil qoida: ajratgichlar
         tashlanadi, qolgani katta harfga o'tadi. Sanoq shu qoida bo'yicha
         ko'rsatilmasa, "12 ta yozdim" deb turib server rad etardi. */
      function clean(v) { return String(v || '').toUpperCase().replace(/[\s\-_]/g, ''); }

      function refresh() {
        var c = clean(inp.value);
        var uniq = 0, seen = {};
        for (var i = 0; i < c.length; i++) if (!seen[c[i]]) { seen[c[i]] = 1; uniq++; }
        var okLen = c.length === LEN;
        var okUniq = uniq >= 5;
        save.disabled = !(okLen && okUniq);
        hint.textContent = okLen && !okUniq
          ? 'Juda oddiy: kamida 5 xil belgi bo\'lsin · ' + c.length + '/' + LEN
          : 'Bo\'shliq va chiziqcha hisobga olinmaydi · ' + c.length + '/' + LEN;
        hint.style.color = okLen && !okUniq ? 'var(--danger)' : '';
      }
      inp.oninput = refresh;
      refresh();

      save.onclick = function () {
        var kod = clean(inp.value);
        App.confirm(st.bor
          ? 'Eski kod DARHOL ishlamay qoladi va yangisi o\'rnatiladi. Davom etamizmi?'
          : 'Shu kod o\'rnatilsinmi? Uni eslab qoling — keyin ko\'rsatib bo\'lmaydi.',
          function () {
            App.call('kirish_kodi_ornatish', { kod: kod }).then(function (j) {
              draw(j);
              App.toast('Kirish kodi saqlandi');
            }).catch(function (e) { App.toast('Xatolik: ' + e.message); });
          });
      };
    }

    App.call('kirish_kodi_holati', {}).then(function (j) { draw(j); })
      .catch(function (e) {
        var b = sh.querySelector('#ac-body');
        if (b) b.innerHTML = App.empty({ icon: 'alert', title: 'Xatolik', text: e.message });
      });
  };

  /* Lug'at qulfi. Ro'yxat QO'LDA yozilmaydi — `WordLock` uni lentaga
     yuklangan kategoriyalardan o'rganadi, ya'ni yangi bo'lim qo'shilsa
     shu yerda o'zi paydo bo'ladi.

     Boshlang'ich ochiq bo'lim (1-1000 va ОСНОВНЫЕ ПОНЯТИЯ) yopilmaydi:
     hammasi yopilsa foydalanuvchi o'zini butunlay tashqarida qoldirardi. */
  App.actions.vocabLock = function () {
    if (!window.WordLock) return;
    var units = WordLock.units();

    if (!units.length) {
      App.sheet('<p class="muted" style="margin:0;font-size:13px">Lug\'at hali yuklanmadi. ' +
        'Bosh sahifani bir marta oching va qaytib keling.</p>', { title: 'Lug\'at qulfi' });
      return;
    }

    var byRoot = {}, roots = [];
    units.forEach(function (u) {
      if (!byRoot[u.root]) { byRoot[u.root] = []; roots.push(u.root); }
      byRoot[u.root].push(u);
    });

    var html =
      '<p class="muted" style="margin:0 0 12px;font-size:13px;line-height:1.5">' +
      'Qulflangan bo\'lim lentada, qidiruvda va mashqlarda chiqmaydi. ' +
      'Bir vaqtda kam bo\'lim ochiq tursa, diqqat tarqalmaydi.</p>';

    roots.forEach(function (r) {
      html += '<div class="list-label">' + App.esc(r) + '</div>';
      byRoot[r].sort(function (a, b) { return a.name.localeCompare(b.name, 'ru'); });
      byRoot[r].forEach(function (u) {
        var fixed = WordLock.isFixedOpen(u.path);
        html +=
          '<label class="list-row" style="cursor:pointer">' +
          '<span class="li-ic" style="background:' + (u.locked ? '#94a3b822' : '#10b98122') +
            ';color:' + (u.locked ? '#94a3b8' : '#10b981') + '" data-icon="' +
            (u.locked ? 'lock' : 'check') + '" data-icon-size="15"></span>' +
          '<span class="li-main"><span class="li-title">' + App.esc(u.name) + '</span>' +
          '<span class="li-sub">' + u.words + ' so\'z' +
          (fixed ? ' · doim ochiq' : '') + '</span></span>' +
          '<input type="checkbox" class="vl-chk" data-path="' + App.esc(u.path) + '"' +
          (u.locked ? '' : ' checked') + (fixed ? ' disabled' : '') + '>' +
          '</label>';
      });
    });

    html += '<button class="btn" id="vl-save" style="margin-top:14px">Saqlash</button>';

    var sh = App.sheet(html, { title: 'Lug\'at qulfi' });
    App.icons(sh);
    var btn = sh.querySelector('#vl-save');
    if (btn) btn.onclick = function () {
      sh.querySelectorAll('.vl-chk').forEach(function (c) {
        if (c.disabled) return;
        WordLock.setOpen(c.getAttribute('data-path'), c.checked);
      });
      /* Havza ilova ochilganda bir marta yig'iladi — o'zgarish ko'rinishi
         uchun sahifani qaytadan yuklaymiz. Bu kamdan-kam bo'ladigan amal. */
      location.reload();
    };
  };

})();
