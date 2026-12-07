/* Kun vaqtlari — quyosh va namoz vaqtlari "g'ildirak" ko'rinishida.
 *
 * Vidjetdagi g'ildirak sahifasining aynan o'zi: hozirgi vaqt O'RTADA katta
 * turadi, qolganlari uzoqlashgan sari kichrayib xiralashadi. Barmoq bilan
 * surilganda pastdagisi kattalashib keladi, tepadagisi uzoqlashadi.
 *
 * HAMMASI SHU YERDA HISOBLANADI — internet ham, joylashuv so'rovi ham
 * kerak emas:
 *   - quyosh pozitsiyasi: standart astronomik formula (SunCalc bilan bir xil);
 *   - namoz vaqtlari: quyoshning berilgan balandlikdagi (burchakdagi)
 *     vaqtidan olinadi. Bomdod/Xufton burchagi va asr soyasi
 *     `Vaqtlar.METHOD` da — O'zbekiston uchun 18°/18° va hanafiy asr.
 *
 * Boshqa modullar uchun ochiq: `Vaqtlar.sun(date)`, `Vaqtlar.list(date)`.
 */
(function () {
  'use strict';

  var RAD = Math.PI / 180, DAY_MS = 86400000, J1970 = 2440588, J2000 = 2451545;
  var OBLIQ = RAD * 23.4397;

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }

  /* Hisob usuli. Toshkent uchun odatda Muslim World League qo'llanadi:
     bomdod — quyosh ufqdan 18° past, xufton — 17° past. Asr hanafiy
     (soya narsaning 2 barobari) — O'zbekistondagi amaliyot.
     Boshqa usul kerak bo'lsa `localStorage` dan o'zgartiriladi, kod
     tegilmaydi: pt_fajr / pt_isha / pt_asr. */
  var METHOD = {
    fajr: parseFloat(ls('pt_fajr', '')) || 18,
    isha: parseFloat(ls('pt_isha', '')) || 17,
    asrFactor: parseFloat(ls('pt_asr', '')) || 2
  };
  METHOD.name = (METHOD.fajr === 18 && METHOD.isha === 17)
    ? 'Muslim World League' : 'Maxsus';

  function geo() {
    var lat = parseFloat(ls('geo_lat', '')), lon = parseFloat(ls('geo_lon', ''));
    if (isFinite(lat) && isFinite(lon)) return { lat: lat, lon: lon };
    return { lat: 41.2995, lon: 69.2401 };            // Toshkent
  }

  function toDays(d) { return d.valueOf() / DAY_MS - 0.5 + J1970 - J2000; }
  function fromJulian(j) { return isFinite(j) ? new Date((j + 0.5 - J1970) * DAY_MS) : null; }

  /* Bir kun uchun quyosh orbitasining barcha kerakli kattaliklari.
     Bir marta hisoblanadi — har bir burchak uchun qaytadan emas. */
  function solar(date, lat, lng) {
    var lw = RAD * -lng, phi = RAD * lat, d = toDays(date);
    var J0 = 0.0009;
    var n = Math.round(d - J0 - lw / (2 * Math.PI));
    var ds = J0 + lw / (2 * Math.PI) + n;
    var M = RAD * (357.5291 + 0.98560028 * ds);
    var C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var L = M + C + RAD * 102.9372 + Math.PI;
    var dec = Math.asin(Math.sin(OBLIQ) * Math.sin(L));
    var Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    return { phi: phi, lw: lw, n: n, J0: J0, M: M, L: L, dec: dec, Jnoon: Jnoon };
  }

  /* Quyosh `hDeg` balandlikda turgan ikki lahza (ertalabki va kechki). */
  function atAltitude(s, hDeg) {
    var h0 = RAD * hDeg;
    var cosW = (Math.sin(h0) - Math.sin(s.phi) * Math.sin(s.dec)) / (Math.cos(s.phi) * Math.cos(s.dec));
    if (cosW > 1 || cosW < -1) return { rise: null, set: null };   // bu burchakka yetmaydi
    var w = Math.acos(cosW);
    var a = s.J0 + (w + s.lw) / (2 * Math.PI) + s.n;
    var Jset = J2000 + a + 0.0053 * Math.sin(s.M) - 0.0069 * Math.sin(2 * s.L);
    return { rise: fromJulian(s.Jnoon - (Jset - s.Jnoon)), set: fromJulian(Jset) };
  }

  /* Asr: narsa soyasi o'z bo'yining `factor` barobariga yetgan paytdagi
     quyosh BALANDLIGI (musbat burchak, gradusda). Peshindan keyingi
     yechim kerak, shuning uchun `atAltitude(...).set` olinadi. */
  function asrAltitude(s, factor) {
    return Math.atan(1 / (factor + Math.tan(Math.abs(s.phi - s.dec)))) / RAD;
  }

  /* Quyosh chiqishi/botishi — -0.833° (atmosfera sinishi + disk radiusi). */
  function sun(date) {
    var g = geo();
    var s = solar(date || new Date(), g.lat, g.lon);
    var t = atAltitude(s, -0.833);
    return { rise: t.rise, set: t.set, noon: fromJulian(s.Jnoon) };
  }

  /* Kunning barcha vaqtlari — TARTIB BILAN. */
  function list(date) {
    var g = geo();
    var d = date || new Date();
    var s = solar(d, g.lat, g.lon);
    var day = atAltitude(s, -0.833);
    var fajr = atAltitude(s, -METHOD.fajr);
    var isha = atAltitude(s, -METHOD.isha);
    var asr = atAltitude(s, asrAltitude(s, METHOD.asrFactor));

    var rows = [
      { k: 'bomdod', n: 'Bomdod', sub: 'Tong yorishishi', ic: 'moon', t: fajr.rise },
      { k: 'quyosh', n: 'Quyosh chiqishi', sub: 'Bomdod vaqti tugaydi', ic: 'sunrise', t: day.rise },
      { k: 'peshin', n: 'Peshin', sub: 'Quyosh eng baland nuqtada', ic: 'sun', t: fromJulian(s.Jnoon) },
      { k: 'asr', n: 'Asr', sub: 'Soya ' + METHOD.asrFactor + ' barobar', ic: 'sun', t: asr.set },
      { k: 'shom', n: 'Shom', sub: 'Quyosh botishi', ic: 'sunset', t: day.set },
      { k: 'xufton', n: 'Xufton', sub: 'Shafaq so\'nishi', ic: 'moon', t: isha.set }
    ];
    return rows.filter(function (r) { return r.t && isFinite(r.t.getTime()); });
  }

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }

  function hhmm(d) {
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* "2 soat 15 daqiqa" / "40 daqiqa" */
  function dur(ms) {
    var m = Math.max(0, Math.round(ms / 60000));
    var h = Math.floor(m / 60); m = m % 60;
    if (h && m) return h + ' soat ' + m + ' daqiqa';
    if (h) return h + ' soat';
    return m + ' daqiqa';
  }

  /* Hozir qaysi vaqt yaqin — birinchi KELMAGAN vaqt (hammasi o'tgan bo'lsa oxirgisi). */
  function currentIndex(rows, now) {
    for (var i = 0; i < rows.length; i++) if (rows[i].t > now) return i;
    return rows.length - 1;
  }

  /* =========================================================
     G'ILDIRAK
     Uzoqlashish qonuni BITTA nisbatdan chiqadi, shuning uchun o'lcham va
     xiralik har doim o'zaro mutanosib qoladi:
         o'lcham = SZ^d,  xiralik = AL^d   (d — markazdan uzoqlik)
     ========================================================= */
  var SZ = 0.70, AL = 0.46, ROW_H = 76;

  var W = { box: null, rows: [], raf: 0, timer: null, sel: 0 };

  function paintWheel() {
    var box = W.box;
    if (!box) return;
    var pos = box.scrollTop / ROW_H;
    for (var i = 0; i < W.rows.length; i++) {
      var d = Math.min(Math.abs(i - pos), 3);
      var sc = Math.pow(SZ, d);
      var op = Math.max(0.1, Math.pow(AL, d));
      var el = W.rows[i];
      el.style.transform = 'scale(' + sc.toFixed(3) + ')';
      el.style.opacity = op.toFixed(3);
    }
    var sel = Math.round(pos);
    if (sel !== W.sel) { W.sel = sel; paintDetail(); }
  }

  function onScroll() {
    cancelAnimationFrame(W.raf);
    W.raf = requestAnimationFrame(paintWheel);
  }

  function paintDetail() {
    var el = App.el('vq-detail');
    if (!el || !W.data) return;
    var r = W.data[W.sel];
    if (!r) { el.innerHTML = ''; return; }
    var now = new Date();
    var diff = r.t - now;
    el.innerHTML =
      '<div class="vq-d-name">' + App.esc(r.n) + '</div>' +
      '<div class="vq-d-time">' + hhmm(r.t) + '</div>' +
      '<div class="vq-d-note">' + App.esc(r.sub) + '</div>' +
      '<div class="vq-d-left">' +
        (diff > 0 ? dur(diff) + ' qoldi' : dur(-diff) + ' oldin o\'tdi') +
      '</div>';
  }

  function centerOn(i, smooth) {
    if (!W.box) return;
    W.box.scrollTo({ top: i * ROW_H, behavior: smooth ? 'smooth' : 'auto' });
  }

  App.view('vaqtlar', {
    nav: 'profile',
    render: function (page) {
      var rows = list(new Date());
      var now = new Date();
      var ci = currentIndex(rows, now);
      W.data = rows;
      W.sel = ci;

      var sunT = sun(now);
      var dayLen = (sunT.rise && sunT.set) ? dur(sunT.set - sunT.rise) : '';

      page.innerHTML =
        '<div class="h-top prof-top">' +
          '<button class="prof-back" data-act="goBack" data-arg=\'' + App.arg({ v: 'profile' }) + '\'' +
            ' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
          '<h1 class="prof-title">Kun vaqtlari</h1>' +
          '<button class="prof-now" data-act="vqNow">Hozir</button>' +
        '</div>' +
        '<div class="vq-sub">' + App.esc(App.uzDate(ymd(now))) +
          (dayLen ? ' · kunduz ' + App.esc(dayLen) : '') + '</div>' +
        '<div class="vq-wheel" id="vq-wheel">' +
          '<div class="vq-mark" aria-hidden="true"></div>' +
          '<div class="vq-scroll" id="vq-scroll">' +
            '<div class="vq-pad"></div>' +
            rows.map(function (r, i) {
              return '<div class="vq-row" data-act="vqPick" data-arg=\'' + App.arg({ i: i }) + '\'>' +
                '<span class="vq-t">' + hhmm(r.t) + '</span>' +
                '<span class="vq-n">' + App.esc(r.n) + '</span>' +
                '</div>';
            }).join('') +
            '<div class="vq-pad"></div>' +
          '</div>' +
        '</div>' +
        '<div class="vq-detail" id="vq-detail"></div>' +
        /* Qaysi o'lchov bilan hisoblangani ochiq yozilsin — vaqtlar
           boshqa taqvimdan bir-ikki daqiqa farq qilsa, sababi ko'rinib tursin. */
        '<div class="vq-method">Hisob: ' + App.esc(METHOD.name) +
          ' · bomdod ' + METHOD.fajr + '°, xufton ' + METHOD.isha + '°' +
          ' · asr soya ' + METHOD.asrFactor + '× (hanafiy)</div>';

      App.icons(page);

      W.box = App.el('vq-scroll');
      W.rows = Array.prototype.slice.call(page.querySelectorAll('.vq-row'));
      W.box.addEventListener('scroll', onScroll, { passive: true });

      /* Qator balandligi CSS'da emas, SHU YERDA o'lchanadi — shrift
         o'lchami telefon va kompyuterda farq qiladi, qattiq raqam yozilsa
         markaz bir piksel surilib ketardi. */
      if (W.rows[0]) ROW_H = W.rows[0].getBoundingClientRect().height || ROW_H;
      var pad = page.querySelectorAll('.vq-pad');
      var h = App.el('vq-wheel').getBoundingClientRect().height;
      var padH = Math.max(0, (h - ROW_H) / 2);
      pad[0].style.height = padH + 'px';
      pad[1].style.height = padH + 'px';

      centerOn(ci, false);
      paintWheel();
      paintDetail();

      /* Qolgan vaqt jonli yangilanib tursin. */
      W.timer = setInterval(paintDetail, 30000);
    },

    leave: function () {
      if (W.box) W.box.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(W.raf);
      clearInterval(W.timer);
      W.box = null; W.rows = []; W.timer = null;
    }
  });

  App.actions.vqPick = function (a) { centerOn(+(a && a.i) || 0, true); };
  App.actions.vqNow = function () {
    if (W.data) centerOn(currentIndex(W.data, new Date()), true);
  };

  window.Vaqtlar = { sun: sun, list: list, geo: geo, hhmm: hhmm, dur: dur, METHOD: METHOD };
})();
