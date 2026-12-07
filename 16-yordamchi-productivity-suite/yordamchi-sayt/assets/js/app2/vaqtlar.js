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

  /* =========================================================
     QO'SHIMCHA ASTRONOMIYA — shafaq bosqichlari, quyosh pozitsiyasi va oy.
     Formulalar SunCalc bilan bir xil (Astronomy Answers / Meeus).
     ========================================================= */

  function rightAscension(l, b) {
    return Math.atan2(Math.sin(l) * Math.cos(OBLIQ) - Math.tan(b) * Math.sin(OBLIQ), Math.cos(l));
  }
  function declination(l, b) {
    return Math.asin(Math.sin(b) * Math.cos(OBLIQ) + Math.cos(b) * Math.sin(OBLIQ) * Math.sin(l));
  }
  function siderealTime(d, lw) { return RAD * (280.16 + 360.9856235 * d) - lw; }
  function azimuthOf(H, phi, dec) {
    return Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  }
  function altitudeOf(H, phi, dec) {
    return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  }
  /* Atmosfera sinishi — ufqqa yaqin joyda balandlikni ko'taradi. */
  function refraction(h) {
    if (h < 0) h = 0;
    return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
  }

  function sunCoords(d) {
    var M = RAD * (357.5291 + 0.98560028 * d);
    var C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var L = M + C + RAD * 102.9372 + Math.PI;
    return { dec: declination(L, 0), ra: rightAscension(L, 0) };
  }

  function moonCoords(d) {
    var L = RAD * (218.316 + 13.176396 * d),
        M = RAD * (134.963 + 13.064993 * d),
        F = RAD * (93.272 + 13.229350 * d),
        l = L + RAD * 6.289 * Math.sin(M),
        b = RAD * 5.128 * Math.sin(F),
        dt = 385001 - 20905 * Math.cos(M);
    return { ra: rightAscension(l, b), dec: declination(l, b), dist: dt };
  }

  function sunPos(date) {
    var g = geo(), lw = RAD * -g.lon, phi = RAD * g.lat, d = toDays(date);
    var c = sunCoords(d), H = siderealTime(d, lw) - c.ra;
    return { az: azimuthOf(H, phi, c.dec) / RAD + 180, alt: altitudeOf(H, phi, c.dec) / RAD, dec: c.dec / RAD };
  }

  function moonPos(date) {
    var g = geo(), lw = RAD * -g.lon, phi = RAD * g.lat, d = toDays(date);
    var c = moonCoords(d), H = siderealTime(d, lw) - c.ra;
    var h = altitudeOf(H, phi, c.dec);
    h += refraction(h);
    return { az: azimuthOf(H, phi, c.dec) / RAD + 180, alt: h / RAD };
  }

  /* Oyning yoritilgan ulushi va fazasi (0 — yangi oy, 0.5 — to'lin oy). */
  function moonIllum(date) {
    var d = toDays(date), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
    var phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) +
      Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    var inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
    var angle = Math.atan2(
      Math.cos(s.dec) * Math.sin(s.ra - m.ra),
      Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return {
      fraction: (1 + Math.cos(inc)) / 2,
      phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / Math.PI
    };
  }

  var PHASES = [
    'Yangi oy', 'O\'suvchi o\'roq', 'Birinchi chorak', 'O\'suvchi qavariq',
    'To\'lin oy', 'Kamayuvchi qavariq', 'Oxirgi chorak', 'Kamayuvchi o\'roq'
  ];
  function phaseName(ph) {
    /* Chorak nuqtalari aniq (±1%), oralig'i esa keng bosqich. */
    if (ph < 0.02 || ph > 0.98) return PHASES[0];
    if (Math.abs(ph - 0.25) < 0.02) return PHASES[2];
    if (Math.abs(ph - 0.5) < 0.02) return PHASES[4];
    if (Math.abs(ph - 0.75) < 0.02) return PHASES[6];
    if (ph < 0.25) return PHASES[1];
    if (ph < 0.5) return PHASES[3];
    if (ph < 0.75) return PHASES[5];
    return PHASES[7];
  }

  /* Oy chiqishi/botishi — soat sayin balandlikni parabola bilan yaqinlashtirib
     topiladi (SunCalc usuli). Oy ba'zi kunlari umuman chiqmaydi yoki
     botmaydi, shunda `null` qaytadi. */
  function moonTimes(date) {
    var t = new Date(date); t.setHours(0, 0, 0, 0);
    var hc = 0.133 * RAD, rise = null, set = null;
    var h0 = moonPos(t).alt * RAD - hc;
    for (var i = 1; i <= 24; i += 2) {
      var h1 = moonPos(new Date(t.getTime() + i * 3600000)).alt * RAD - hc;
      var h2 = moonPos(new Date(t.getTime() + (i + 1) * 3600000)).alt * RAD - hc;
      var a = (h0 + h2) / 2 - h1, b = (h2 - h0) / 2;
      var xe = -b / (2 * a), ye = (a * xe + b) * xe + h1;
      var d2 = b * b - 4 * a * h1, roots = 0, x1 = 0, x2 = 0;
      if (d2 >= 0) {
        var dx = Math.sqrt(d2) / (Math.abs(a) * 2);
        x1 = xe - dx; x2 = xe + dx;
        if (Math.abs(x1) <= 1) roots++;
        if (Math.abs(x2) <= 1) roots++;
        if (x1 < -1) x1 = x2;
      }
      if (roots === 1) { if (h0 < 0) rise = i + x1; else set = i + x1; }
      else if (roots === 2) { rise = i + (ye < 0 ? x2 : x1); set = i + (ye < 0 ? x1 : x2); }
      if (rise !== null && set !== null) break;
      h0 = h2;
    }
    return {
      rise: rise === null ? null : new Date(t.getTime() + rise * 3600000),
      set: set === null ? null : new Date(t.getTime() + set * 3600000)
    };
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
      { k: 'bomdod', n: 'Bomdod', sub: 'Tong yorishishi', ic: 'moon', tag: 'tong yorishishi', t: fajr.rise },
      { k: 'quyosh', n: 'Quyosh chiqishi', sub: 'Bomdod vaqti tugaydi', ic: 'sunrise', t: day.rise },
      { k: 'peshin', n: 'Peshin', sub: 'Quyosh eng baland nuqtada', ic: 'sun', tag: 'quyosh zenitda', t: fromJulian(s.Jnoon) },
      { k: 'asr', n: 'Asr', sub: 'Soya ' + METHOD.asrFactor + ' barobar', ic: 'sun', t: asr.set },
      /* Shom AYNI quyosh botishi payti — g'ildirakda shu ochiq yozilsin,
         alohida qator qo'shilsa bir xil vaqt ikki marta turardi. */
      { k: 'shom', n: 'Shom', sub: 'Quyosh botishi', ic: 'sunset', tag: 'quyosh botishi', t: day.set },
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

  /* =========================================================
     QO'SHIMCHA BO'LIMLAR
     Ro'yxatga faqat kundalik hayotda ishlatiladigan kattaliklar kiradi:
     shafaq bosqichlari, oltin soat, kunduz/tun uzunligi, quyoshning
     hozirgi holati va oy. Galaktika markazi, Somon yo'li va shunga
     o'xshash astronomik "bezak" ma'lumotlari ataylab qoldirilmadi.
     ========================================================= */

  function num(x, dec) {
    return x.toFixed(dec == null ? 1 : dec).replace('.', ',');
  }
  function deg(x) { return num(x) + '°'; }

  function row(label, val, note) {
    return '<div class="vq-i">' +
      '<span class="vq-i-n">' + App.esc(label) + '</span>' +
      '<span class="vq-i-v">' + App.esc(val) +
        (note ? '<i>' + App.esc(note) + '</i>' : '') + '</span>' +
      '</div>';
  }
  function tRow(label, d, note) { return row(label, d ? hhmm(d) : '—', note); }

  function card(title, body, id) {
    return '<section class="vq-card"' + (id ? ' id="' + id + '"' : '') + '>' +
      '<h2 class="vq-c-h">' + App.esc(title) + '</h2>' + body + '</section>';
  }

  /* Quyoshning hozirgi holati — har 30 soniyada qayta chiziladi. */
  function nowRowsHtml() {
    var now = new Date();
    var sp = sunPos(now), mp = moonPos(now);
    var shadow = sp.alt > 0.5 ? num(1 / Math.tan(sp.alt * RAD), 1) + ' : 1' : '—';
    return row('Soat', hhmm(now)) +
      row('Quyosh balandligi', deg(sp.alt)) +
      row('Quyosh azimuti', deg(sp.az)) +
      row('Soya nisbati', shadow, sp.alt > 0.5 ? 'bo\'yiga nisbatan' : 'quyosh past') +
      row('Oy balandligi', deg(mp.alt));
  }

  function paintNow() {
    var el = App.el('vq-now');
    if (el) el.innerHTML = '<h2 class="vq-c-h">Hozir</h2>' + nowRowsHtml();
  }

  function cardsHtml(date) {
    var g = geo(), d = date || new Date();
    var s = solar(d, g.lat, g.lon);
    var astro = atAltitude(s, -18), naut = atAltitude(s, -12), civil = atAltitude(s, -6);
    var day = atAltitude(s, -0.833), gold = atAltitude(s, 6);
    var noon = fromJulian(s.Jnoon), nadir = fromJulian(s.Jnoon - 0.5);
    var decDeg = s.dec / RAD;
    var noonAlt = 90 - Math.abs(g.lat - decDeg);
    var dayMs = (day.rise && day.set) ? (day.set - day.rise) : 0;

    var mi = moonIllum(d), mt = moonTimes(d);
    var age = mi.phase * 29.530588853;

    return '<div class="vq-cards">' +
      card('Tong',
        tRow('Astronomik tong', astro.rise, 'osmon qorayishdan chiqadi') +
        tRow('Nautik tong', naut.rise) +
        tRow('Fuqarolik tongi', civil.rise, 'chiroqsiz ko\'rinadi') +
        tRow('Quyosh chiqishi', day.rise) +
        tRow('Oltin soat tugashi', gold.rise, 'surat uchun yumshoq yorug\'lik') +
        tRow('Peshin — eng baland nuqta', noon)) +
      card('Kech',
        tRow('Oltin soat boshlanishi', gold.set) +
        tRow('Quyosh botishi', day.set) +
        tRow('Fuqarolik shafaqi', civil.set) +
        tRow('Nautik shafaq', naut.set) +
        tRow('Astronomik shafaq', astro.set, 'to\'liq qorong\'i') +
        tRow('Tun yarmi', nadir)) +
      card('Quyosh',
        (dayMs ? row('Kunduz', dur(dayMs)) + row('Tun', dur(86400000 - dayMs)) : '') +
        row('Peshindagi balandlik', deg(noonAlt)) +
        row('Deklinatsiya', deg(decDeg)) +
        row('Joylashuv', num(g.lat, 2) + '° N, ' + num(g.lon, 2) + '° E')) +
      card('Hozir', nowRowsHtml(), 'vq-now') +
      card('Oy',
        tRow('Oy chiqishi', mt.rise) +
        tRow('Oy botishi', mt.set) +
        row('Faza', phaseName(mi.phase)) +
        row('Yoritilganlik', Math.round(mi.fraction * 100) + '%') +
        row('Oy yoshi', num(age, 1) + ' kun')) +
      '</div>';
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
      /* Kunduz davomiyligi yonida u QAYSI ikki vaqt orasi ekani ham tursin. */
      var dayRange = (sunT.rise && sunT.set)
        ? ' | (' + hhmm(sunT.rise) + ' : ' + hhmm(sunT.set) + ')' : '';

      page.innerHTML =
        '<div class="h-top prof-top">' +
          '<button class="prof-back" data-act="goBack" data-arg=\'' + App.arg({ v: 'profile' }) + '\'' +
            ' aria-label="Orqaga"><span data-icon="arrowLeft" data-icon-size="20"></span></button>' +
          '<h1 class="prof-title">Kun vaqtlari</h1>' +
          '<button class="prof-now" data-act="vqNow">Hozir</button>' +
        '</div>' +
        '<div class="vq-sub">' + App.esc(App.uzDate(ymd(now))) +
          (dayLen ? ' · kunduz ' + App.esc(dayLen) + App.esc(dayRange) : '') + '</div>' +
        '<div class="vq-wheel" id="vq-wheel">' +
          '<div class="vq-mark" aria-hidden="true"></div>' +
          '<div class="vq-scroll" id="vq-scroll">' +
            '<div class="vq-pad"></div>' +
            rows.map(function (r, i) {
              return '<div class="vq-row" data-act="vqPick" data-arg=\'' + App.arg({ i: i }) + '\'>' +
                '<span class="vq-t">' + hhmm(r.t) + '</span>' +
                '<span class="vq-n">' + App.esc(r.n) +
                  (r.tag ? '<i class="vq-x">' + App.esc(r.tag) + '</i>' : '') + '</span>' +
                '</div>';
            }).join('') +
            '<div class="vq-pad"></div>' +
          '</div>' +
        '</div>' +
        '<div class="vq-detail" id="vq-detail"></div>' +
        cardsHtml(now) +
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
      paintNow();
      W.timer = setInterval(function () { paintDetail(); paintNow(); }, 30000);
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

  window.Vaqtlar = {
    sun: sun, list: list, geo: geo, hhmm: hhmm, dur: dur, METHOD: METHOD,
    sunPos: sunPos, moonPos: moonPos, moonIllum: moonIllum, moonTimes: moonTimes
  };
})();
