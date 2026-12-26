# Tools → Mening TV

Pleyer va HLS xizmati `all-projects` repozitoriysidagi `31-tv-kanal` loyihasidan olinadi. Yordamchi sahifasi `#/tools/tv` manzilida ochiladi.

1. Serverda tizim uchun `yordamchi-tv` foydalanuvchisini yarating. Uning kirish qobig‘i `/sbin/nologin` bo‘lsin.
2. TV loyihasidan `server.py`, `media.py`, `iptv_sync.py`, `index.html`, `icon.png`, `assets/`, `vendor/` hamda `data/ochiq.m3u` fayllarini `/opt/yordamchi/mening-tv/` ichiga joylang. Kataloglar uchun 750, fayllar uchun 640 va `root:yordamchi-tv` egaligini qo‘llang.
3. Shaxsiy ro‘yxat kerak bo‘lsa, uni shu katalog ichida `data/kanallar.m3u` sifatida alohida joylang. Uni Git, sayt ildizi yoki OTA paketiga kiritmang. Ro‘yxat yangilanganda TV xizmatini qayta ishga tushiring.
4. Python 3.12 bilan `yordamchi-tv.service` xizmatini o‘rnating. Xizmat 127.0.0.1:8789 manzilini tinglaydi. Yordamchi backendini yangilab, Nginx konfiguratsiyasini `nginx -t` orqali tekshiring va qayta yuklang.
5. Kirishsiz `/mening-tv/` ochilishi, `/mening-tv/data/kanallar.m3u` va `/mening-tv/media/live/0/0/index.m3u8` esa 403 qaytarishini tekshiring. Egasi hisobida Tools orqali kanal almashtiring.

Ilovalar har 10 daqiqada 15 daqiqalik TV ruxsatini yangilaydi. Pleyerga beriladigan ruxsat faqat TV so‘rovlarida ishlaydi. Internet uzilganda yoki provayder manbani cheklaganda ayrim kanallar ochilmasligi mumkin.

IPTV-org bilan yangilanish TV xizmatining o‘zida har 6 soatda ishlaydi. API keshi `/var/cache/yordamchi-tv/mening-tv/iptv-org.json` ichida saqlanadi. Yangilanish xatosida avvalgi katalog saqlanib, 15 daqiqadan keyin qayta uriniladi.
