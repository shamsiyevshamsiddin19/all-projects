/* Yordamchi service worker — OFFLINE REJIM. */
const VERSION = '20261226-095608';
const SHELL_CACHE = 'yordamchi-shell-' + VERSION;
const DATA_CACHE = 'yordamchi-data-' + VERSION;

/* App shell ro'yxati index.html ning o'zidan o'qiladi. */
async function shellUrls() {
  const urls = new Set(['./', './index.html']);
  try {
    const res = await fetch('./index.html', { cache: 'no-store' });
    const html = await res.text();
    const re = /(?:src|srcset|href)="((?:\.\/)?(?:assets\/|manifest\.webmanifest)[^"]*)"/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      urls.add(m[1].startsWith('./') ? m[1] : './' + m[1]);
    }
  } catch (e) {
    // index.html o'qilmasa — hech bo'lmasa shell qoladi
  }
  // 8000 talik yadro lug'atlar (JSON) va MD kitoblarni oflayn uchun oldindan keshga olamiz
  [
    './assets/data/lexicon-en.json',
    './assets/data/lexicon-ru.json',
    './assets/md_books/229_ta_fel_MUKAMMAL.md',
    './assets/md_books/Rus_tili_1000_soz_MUKAMMAL.md',
    './assets/md_books/Rus_tili_8000_soz_TARJIMA.md',
    './assets/md_books/Rus_tili_8000_soz.md',
    './assets/md_books/Ingliz_tili_8000_soz_TARJIMA.md',
    './assets/md_books/Ingliz_tili_8000_soz.md',
    './assets/study-timer/timer.html?v=timer-sheet-v1',
    './assets/study-timer/style.css?v=timer-sheet-v1',
    './assets/study-timer/js/app.js?v=timer-sheet-v1',
    './assets/study-timer/js/audio.js',
    './assets/study-timer/js/constants.js',
    './assets/study-timer/js/format.js',
    './assets/study-timer/js/i18n.js?v=timer-sheet-v1',
    './assets/study-timer/js/platform.js',
    './assets/study-timer/js/storage.js',
    './assets/study-timer/js/ui.js?v=timer-sheet-v1',
    './assets/study-timer/js/engine/countdown.js',
    './assets/study-timer/js/engine/timer-engine.js',
    './assets/study-timer/fonts/urbanist.woff2',
    './assets/study-timer/fonts/inter.woff2',
    './assets/study-timer/fonts/montserrat.woff2',
    './assets/study-timer/fonts/jetbrainsmono.woff2',
    './assets/study-timer/fonts/cormorantgaramond.woff2'
  ].forEach((b) => urls.add(b));
  return [...urls];
}

/* Offline'da ham ko'rsatish mumkin bo'lgan O'QISH amallari.
   Ro'yxat QO'LDA yozilmaydi — sayt bilan BITTA fayldan o'qiladi, aks holda
   ikki nusxa uzilib qolardi (App shell ro'yxatida ham shu yondashuv). */
importScripts('./assets/js/core/read-actions.js?v=' + VERSION);
const READ_ACTIONS = new Set(self.READ_ACTIONS || []);
const CACHEABLE_POST = new Set(self.CACHEABLE_POST_ACTIONS || []);
const NON_CACHEABLE_READ = new Set(self.NON_CACHEABLE_READ_ACTIONS || []);

/* Bitta fayl yiqilsa butun jarayon to'xtamasin — har birini alohida qo'shamiz.
   Hammasini bir vaqtda so'rash ba'zan tasodifiy yiqilishga olib keladi
   (sinovda 24 tadan bittasi shunday tushib qolgan), shuning uchun:
   kichik guruhlarda yuboramiz va yiqilganlarni bir marta QAYTA urinamiz. */
async function addAll(cache, urls) {
  const failed = [];
  const BATCH = 6;
  for (let i = 0; i < urls.length; i += BATCH) {
    const part = urls.slice(i, i + BATCH);
    await Promise.all(part.map((u) =>
      cache.add(u).catch(() => { failed.push(u); })
    ));
  }
  return failed;
}

async function precache() {
  const list = await shellUrls();
  const c = await caches.open(SHELL_CACHE);
  const failed = await addAll(c, list);
  if (failed.length) await addAll(c, failed);   // ikkinchi urinish
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(precache());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => (k === SHELL_CACHE || k === DATA_CACHE || k === "yordamchi-vocab-categories-v1" ? null : caches.delete(k))));

    /* O'ZINI TIKLASH: brauzer joy bo'shatish uchun keshni tozalashi mumkin,
       yoki SW fayli o'zgarmagani uchun `install` qayta ishlamasligi mumkin
       (sinovda aynan shu holat kuzatildi: kesh qo'lda o'chirilgach, bir xil
       SW qayta ro'yxatdan o'tkazilsa precache umuman ishlamadi). Shuning
       uchun har faollashuvda kesh yetarlimi tekshiramiz. */
    const c = await caches.open(SHELL_CACHE);
    const have = await c.keys();
    if (have.length < 5) await precache();

    await self.clients.claim();
  })());
});

/* Sahifa "keshni tekshir" desa ham tiklaymiz (qo'shimcha himoya). */
self.addEventListener('message', (e) => {
  if (e.data === 'precache') e.waitUntil(precache());

  /* Ilova biror narsani YOZGANDAN keyin yuboradi: o'qish keshi eskirdi,
     keyingi o'qish tarmoqdan olinsin. Keshni tanlab tozalashdan ko'ra
     butunlay bo'shatgan afzal — bir amal bir nechta ro'yxatga ta'sir
     qilishi mumkin (mavzu qo'shilsa `get_topics` ham, `get_structure` ham
     eskiradi), va yozuvdan keyin bitta qo'shimcha so'rov sezilmaydi. */
  if (e.data && e.data.type === 'invalidate-data') {
    e.waitUntil(caches.delete(DATA_CACHE));
  }
});

/* ============================================================
   TELEFON BILDIRISHNOMASI (Web Push)
   Server VAPID kaliti bilan imzolangan xabar yuboradi; ilova YOPIQ
   bo'lsa ham brauzer service worker'ni uyg'otadi va bildirishnoma
   qulflangan ekranda chiqadi (Instagram/YouTube kabi).
   ============================================================ */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: (e.data && e.data.text()) || '' }; }
  const title = d.title || 'Yordamchi';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: './assets/icons/notify-icon.png',
    badge: './assets/icons/notify-icon-192.png',
    /* `tag` — bir xil eslatma ustma-ust to'planib ketmasin: yangisi
       eskisining o'rnini oladi. */
    tag: d.tag || 'yordamchi',
    renotify: true,
    vibrate: [140, 70, 140],
    data: { url: d.url || '/' }
  }));
});

/* Bildirishnoma bosilganda: ilova allaqachon ochiq bo'lsa o'sha oynani
   oldinga chiqaramiz (yangi oyna ochmaymiz), aks holda ochamiz. */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.indexOf(self.location.origin) === 0) {
        await c.focus();
        if ('navigate' in c && target !== '/') { try { await c.navigate(target); } catch (err) {} }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

/* API kesh kaliti: `t=` (cache-buster) va boshqa tasodifiy parametrlarni
   olib tashlaymiz — aks holda har so'rov yangi kalit yasab, kesh hech qachon
   topilmaydi (storage_bootstrap aynan shunday `&t=` bilan chaqiriladi). */
function dataCacheKey(url) {
  const u = new URL(url);
  u.searchParams.delete('t');
  u.searchParams.delete('_');
  u.searchParams.delete('cb');
  u.searchParams.sort();
  return u.toString();
}

function isApi(url) {
  return url.pathname === '/api' || url.pathname.startsWith('/api/');
}

/* ============================================================
   API O'QISHLARI — STALE-WHILE-REVALIDATE
   Ilgari bu yer NETWORK-FIRST edi: har safar Learn (yoki boshqa)
   bo'limiga kirilganda sahifa spinner chizib, Stokgolmdagi serverdan
   javob kelguncha KUTARDI. Ma'lumot keshda turgan bo'lsa ham.

   Endi: keshdagi javob DARHOL beriladi (kutish nolga tushadi), yangisi
   esa orqa fonda olinadi. Yangi tana eskisidan FARQ qilsagina sahifaga
   `data-updated` xabari yuboriladi va u o'sha joyni qayta chizadi.
   Farq bo'lmasa — foydalanuvchi hech narsa sezmaydi.

   Ikki istisno:
     * `storage_bootstrap` — ilovaning O'ZIDA surat bor (remote-storage.js),
       bu yerda eski javob berilsa ikki qavat eskilik hosil bo'lardi.
     * YOZUV amallari — umuman keshlanmaydi va muvaffaqiyatli yozuvdan
       keyin ilova `invalidate-data` yuborib, o'qish keshini bekor qiladi
       (aks holda qo'shilgan mavzu ro'yxatda eski holicha ko'rinardi).
   ============================================================ */
const NO_SWR = new Set(['storage_bootstrap', 'media_list']);

async function notifyClients(msg) {
  const all = await self.clients.matchAll({ type: 'window' });
  all.forEach((c) => c.postMessage(msg));
}

/* Tarmoqdan olib keshga yozadi. Eski tana berilgan bo'lsa va yangisi
   undan farq qilsa — sahifani ogohlantiradi. */
async function revalidate(req, key, cachedText) {
  try {
    const r = await fetch(req);
    if (!r || r.status !== 200) return;
    const copy = r.clone();
    const text = await r.text();
    const c = await caches.open(DATA_CACHE);
    await c.put(key, copy);
    if (typeof cachedText === 'string' && text !== cachedText) {
      await notifyClients({
        type: 'data-updated',
        action: new URL(req.url).searchParams.get('action') || ''
      });
    }
  } catch (e) {
    /* Internet yo'q — keshdagi javob o'z holicha to'g'ri qoladi. */
  }
}

/* Keshda yo'q (birinchi marta): tarmoqdan olamiz, bo'lmasa oflayn javob. */
async function networkFirst(req, key) {
  try {
    const r = await fetch(req);
    if (r && r.status === 200) {
      const copy = r.clone();
      const c = await caches.open(DATA_CACHE);
      await c.put(key, copy);
    }
    return r;
  } catch (e) {
    const c = await caches.open(DATA_CACHE);
    const cached = await c.match(key);
    return cached || new Response(
      JSON.stringify({ success: false, error: 'Oflayn: bu ma\'lumot hali keshlanmagan.', offline: true }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname === '/version.json') return;

  // Boostday bot'ning TO'G'RIDAN-TO'G'RI yo'li (dinamik) — keshlanmaydi.
  // (`/api?action=boost_*` bu emas — u quyida, o'qish bo'lsa keshlanadi.)
  if (url.pathname.startsWith('/boost') || url.pathname.startsWith('/mening-tv/')) return;

  const action = isApi(url) ? (url.searchParams.get('action') || '') : '';
  if (action === 'get_dict_data' && url.searchParams.has('mode')) return;

  /* Odatda faqat GET keshlanadi. Ammo Boostday o'qishlari POST bilan
     yuboriladi (boost.js har safar `{}` payload beradi), shuning uchun
     tanasi natijaga ta'sir qilmaydigan o'qishlarga ruxsat beramiz —
     ular bo'lmasa bosh sahifadagi kunlik statistika offline'da bo'sh
     qolardi. Kesh kaliti URL, shuning uchun ro'yxat qat'iy cheklangan
     (`CACHEABLE_POST`, read-actions.js ga qarang). */
  if (req.method !== 'GET' && !(req.method === 'POST' && CACHEABLE_POST.has(action))) return;

  // --- API ---
  if (isApi(url)) {
    if (!READ_ACTIONS.has(action) || NON_CACHEABLE_READ.has(action)) return;
    const key = dataCacheKey(req.url);

    if (NO_SWR.has(action)) {
      e.respondWith(networkFirst(req, key));
      return;
    }

    /* `waitUntil` SINXRON chaqirilishi shart (hodisa hali "faol" bo'lganda),
       shuning uchun orqa fon vazifasi shu yerda va'da bilan ushlab turiladi. */
    let releaseKeepAlive;
    e.waitUntil(new Promise((resolve) => { releaseKeepAlive = resolve; }));

    e.respondWith((async () => {
      try {
        const c = await caches.open(DATA_CACHE);
        const cached = await c.match(key);

        if (cached) {
          /* Keshdagi javob DARHOL ketadi; yangisi orqa fonda tekshiriladi. */
          const cachedText = await cached.clone().text();
          revalidate(req, key, cachedText).finally(releaseKeepAlive);
          return cached;
        }

        const fresh = await networkFirst(req, key);
        releaseKeepAlive();
        return fresh;
      } catch (err) {
        releaseKeepAlive();
        throw err;
      }
    })());
    return;
  }

  // Navigatsiya uzilib qolsa, oxirgi ishlagan sahifani ochamiz.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(req, { signal: controller.signal });
        if (response.status >= 500) throw new Error('Server xatosi');
        if (response.ok && (url.pathname === '/' || url.pathname === '/index.html') &&
            (response.headers.get('Content-Type') || '').includes('text/html')) {
          const cachedCopy = response.clone();
          await response.clone().text();
          try {
            const cache = await caches.open(SHELL_CACHE);
            await cache.put('./index.html', cachedCopy);
          } catch (_) {}
        }
        return response;
      } catch (_) {
        return await caches.match('./index.html', { ignoreSearch: true }) ||
          new Response('Sahifa yuklanmadi. Ulanishni tekshirib, qayta yuklang.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
      } finally {
        clearTimeout(timer);
      }
    })());
    return;
  }

  if (url.pathname === '/index.html' && url.searchParams.has('app_update')) return;

  // --- Statik (css/js/img/font) — stale-while-revalidate ---
  e.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req)
        .then((r) => {
          if (r && r.status === 200) {
            const copy = r.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
          }
          return r;
        })
        .catch(() => cached || new Response('', { status: 404 }));
      return cached || net;
    })
  );
});
