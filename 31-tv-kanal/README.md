# Mening TV

O‘zbek va rus tilidagi jonli efirlarni pult yoki klaviatura bilan boshqarish uchun brauzer pleyeri.

## Ishga tushirish

Python 3.10 yoki yangiroq versiya bilan loyiha papkasida `python3 server.py` buyrug‘ini bajaring. Kompyuterda [Mening TV](http://127.0.0.1:8789/) sahifasini oching.

Televizordan ham foydalanish uchun kompyuter va TV’ni bir Wi-Fi tarmog‘iga ulang. Serverni `python3 server.py --tv TV_IP` bilan ishga tushiring. `TV_IP` o‘rniga televizorning mahalliy IPv4 manzilini kiriting. TV brauzerida `http://KOMPYUTER_IP:8789/` ni oching. Server ishlayotganida kompyuter yoqilgan bo‘lishi kerak.

## Boshqaruv

| Tugma | Amal |
| --- | --- |
| ↑ yoki CH+ / ↓ yoki CH− | Keyingi yoki oldingi kanal |
| 0–9 | Kanal raqamini terish. OK darhol tasdiqlaydi. |
| OK / Enter | Yashirin panelni chiqarish, ochiq panelda ro‘yxatni ochish yoki tanlovni tasdiqlash |
| ← → | Panel tugmalarini tanlash yoki ro‘yxatda til va sevimlilarni almashtirish |
| Back / Esc | Ro‘yxatni yopish yoki panelni yashirish |
| Space / M / + / − | Pauza, ovozni o‘chirish va ovoz balandligi |
| L / G / I | Kanallar, dastur jadvali va axborot paneli |
| B | Joriy kanalning boshqa manbasiga o‘tish |
| Q | Tejamkor, Muvozanatli va Maksimal sifat rejimlarini almashtirish |
| Z | Zaxirani Avto, 30, 45 yoki 60 soniyaga sozlash |
| OK / Enter | Zaxira yig‘ilayotganda ▶ orqali boshlash |
| F / S / R | To‘liq ekran, sevimlilar va avvalgi kanalga qaytish |

Brauzer ovoz bilan avtomatik ijroni cheklasa, karnay belgisini bosing. Miracast rejimida boshqaruv kompyuterda ishlaydi. TV brauzerida pultning brauzerga uzatiladigan tugmalari ishlaydi.

## Davlatlar bo‘yicha tanlash

«Kanallar» panelidagi «Davlatlar» tugmasi davlat nomi, bayrog‘i va kanal sonini chiqaradi. Dastlab O‘zbekiston va Rossiya, keyin qolgan davlatlar alifbo tartibida turadi. Davlatni ↑ ↓ va OK bilan tanlang. Orqaga tugmasi davlatlar ro‘yxatiga qaytaradi. Umumiy qidiruv davlat va kanalni birga topadi. Davlat tanlanganda qidiruv uning ichida ishlaydi. Kanal raqamlari va sevimlilar saqlanadi.

Kanal soniga alohida efir variantlari ham kiradi. M3U ro‘yxatida mamlakatni ikki harfli kod bilan, masalan, `tvg-country="KZ"` shaklida yozing. Bu belgi bo‘lmasa, pleyer `tvg-id` oxiridagi mamlakat kodidan foydalanadi. Davlati noaniq kanallar `ZZ` kodi bilan «Aniqlanmagan» guruhida qoladi.

## Toifa bo‘yicha tanlash

«Kanallar» panelida «Davlatlar» yonidagi «Toifalar» tugmasini tanlang. Har bir qatorda toifa va undagi efirlar soni ko‘rsatiladi. ↑ ↓ bilan yo‘nalishni tanlab, OK tugmasini bosing. Qidiruv avval toifani, keyin uning ichidagi kanalni nomi yoki raqami bo‘yicha topadi. Orqaga tugmasi oldingi qidiruv va tanlovga qaytaradi.

Kanallar asosiy mavzusiga ko‘ra bir marta sanaladi. Bitta kanalning turli vaqt mintaqalariga mo‘ljallangan efirlari alohida hisoblanadi. Toifa tildan va davlatdan mustaqil. Yangi M3U qatorida `tvg-category="sport"` kabi belgi qo‘ying. Mavjud qiymatlar `cinema`, `music`, `sport`, `kids`, `news`, `shows`, `docs`, `culture`, `general`, `local` va `faith`. Belgi bo‘lmasa pleyer guruh va kanal nomidan toifani aniqlashga urinadi. Aniqlanmagan efirlar «Boshqa» bo‘limiga tushadi.

## Efir uzilganda

Bir nechta manbasi bor kanalda pastki panelda **↻** belgili manba almashtirish tugmasi chiqadi. Asosiy manba ochilmasa, pleyer shu kanalning navbatdagi manbasini sinaydi. Pultda ← → bilan tugmani tanlab **OK** bosing yoki klaviaturada **B** ni bosing. Kanal raqami, dastur jadvali va sevimlilar o‘zgarmaydi. 20 soniya ishlagan manba shu sahifa ochiq ekan, kanal keyingi safar tanlanganda birinchi sinab ko‘riladi.

Brauzer internet uzilganini bildirsa, pleyer aloqa tiklanishini kutadi. Vaqtinchalik xatoda so‘rovlar orasidagi kutish ortadi. Bitta manbada ro‘yxatning dastlabki javobi uchun 20 soniyadan 32 soniyagacha vaqt beriladi. Zaxirasi bor kanalda birinchi urinish 5 soniyadan boshlanadi. HLS sifatlaridan biri yo‘qolsa, pleyer mavjud boshqa sifatni ham sinaydi. Server ruxsat bermasa yoki manzil o‘chirilgan bo‘lsa, shu manzilga takroriy so‘rov yuborilmaydi. Manbalar tugasa, aniqlangan sabab va «Qayta urinish» tugmasi chiqadi.

M3U faylida `#EXTINF` bilan asosiy URL orasiga shu efirga mos `#EXTBACKUP:` qatorlarini qo‘shish mumkin. Masalan, quyidagi namuna faqat fayl shaklini ko‘rsatadi.

```m3u
#EXTINF:-1,Sinov kanali
#EXTBACKUP:https://backup.example/live.m3u8
https://primary.example/live.m3u8
```

Zaxira tanlashda bir xil nom, mintaqa va vaqt siljishiga ega efirlarni ishlating. Zaxira manzillarini [IPTV-org](https://github.com/iptv-org/iptv) katalogi va mahalliy ro‘yxatlardan tekshirish mumkin. Manbalar mavjudligi provayderga bog‘liq. Oddiy HTTP orqali berilgan manzil HTTPS sahifada bloklanishi mumkin.

## Sifat va zaxira

Chrome yoki MediaSource ishlaydigan brauzerda pultdagi ← → bilan signal belgisini tanlang va **OK** bosing. Klaviaturada **Q** shu vazifani bajaradi. Tanlov shu qurilmada saqlanadi.

| Rejim | Sifat tanlovi | Avto rejimida boshlash uchun maqsad | Bufer maqsadi |
| --- | --- | ---: | ---: |
| Tejamkor | Mavjud eng past bitreyt | 0,75 s | 60 s |
| Muvozanatli | O‘lchangan tezlikka moslashadi | 0,75 s | 45 s |
| Maksimal sifat | Tarmoq ko‘targan yuqori sifatga ustunlik beradi | 0,75 s | 30 s |

**Sust tarmoq.** Brauzer 2G, 3G, 1,5 Mbit/s yoki undan past tezlikni yoxud trafikni tejashni bildirsa, pleyer eng past bitreytni tanlaydi. Avto rejimda boshlanish uchun 5 soniya, qayta ulanishga 8 soniya zaxira mo‘ljallanadi. Qidiruvni ochsangiz, katalog qolgan qismini darhol so‘raydi. Aks holda fon yuklamasi 7 soniyaga kechiktiriladi.

Brauzer tarmoq ma’lumotini bermasa ham, pleyer to‘liq bo‘lakning yuklanish vaqtini uning ijro davomiyligiga solishtiradi. Ikki ketma-ket og‘ir yuklama yoki bitta juda sekin bo‘lakda eng past sifatga tushadi. Aloqa yaxshilanganda oldingi tanlov qaytadi. Uzilishlar takrorlansa, Avto zaxira 8 soniyadan 24 soniyagacha oshadi. Zaxira yig‘ilayotgan payt ▶ tugmasi bilan ertaroq boshlash mumkin.

Avto rejimda ijro birinchi yetarli bo‘lak kelganda boshlanadi. Qolgan zaxira tomosha paytida yig‘iladi. Tez-tez uzilishda soat belgili tugmani yoki **Z** ni bosib, 30, 45 yoki 60 soniya tanlang. Pleyer tanlangan zaxirani yig‘ishga harakat qiladi. Kutishni qisqartirish uchun aylana ichidagi **▶** tugmasini bosing. Paneldagi «Zaxira» soni ayni paytda ijro etishga tayyor videoni ko‘rsatadi. Zaxirani oshirish efirni kechiktiradi. Avto rejimda manbaga qayta ulanganda 2 soniyalik zaxira mo‘ljallanadi.

Alohida ovoz yo‘llari mavjud bo‘lsa, pleyer kanal bo‘limiga mos o‘zbekcha yoki ruscha ovozni tanlashga harakat qiladi. Mos til topilmasa, efir manbasining odatiy ovozi ishlatiladi.

Pleyer faqat efir manbasi taqdim etgan sifatlarni tanlaydi. Bitta variant bo‘lsa, tezlik o‘sha oqimning o‘rtacha bitreytidan past bo‘lganda zaxira vaqt o‘tishi bilan tugashi mumkin. TV qurilmasining ichki pleyeri ishlatilsa, zaxira va sifatni qurilmaning o‘zi belgilaydi.

## Mahalliy media server

Kompyuter HLS ro‘yxati va so‘ralgan video bo‘laklarini qabul qilib, mahalliy brauzer yoki ruxsat berilgan TV ga uzatadi. Oqim qayta kodlanmaydi. Xotirada 96 MiB gacha kesh saqlanadi. Bir xil so‘rovlar birlashtiriladi. Server faqat pleylistga kiritilgan manbalardan foydalanadi. Tashqi URL ni parametr sifatida qabul qilmaydi. Himoyalangan efirlarning kalitlari server orqali uzatilmaydi. Mos kelmagan formatda pleyer asl manzilni brauzer orqali sinab ko‘radi.

Manba tanlashda server javob vaqti, oldingi xatolar va bo‘laklarni yuklash tezligini hisobga oladi. Ijro boshlanganidan 400 ms o‘tgach harakat yo‘nalishidagi, yana 400 ms dan so‘ng qarama-qarshi tomondagi kanal ro‘yxati tekshiriladi. Pult yoki sichqoncha bilan ro‘yxatda bir oz turib qolingan kanal ham tayyorlanadi. Natija 20 soniyagacha ishlatiladi. Sahifa yashirilsa, trafikni tejash yoqilsa yoki tarmoq 2G bo‘lsa, qo‘shni kanallar tayyorlanmaydi. Ko‘rish davomida har daqiqada faol kanalning zaxira manbalarini qayta baholaydi. Qo‘shni kanalning videosi oldindan yuklanmaydi. Server bir vaqtda ko‘pi bilan ikkita fon tekshiruvini bajaradi.

Ijro siljimasa, pleyer avval kichik vaqt siljishi bilan tasvirni tiklashga harakat qiladi. Internet uzilganida tayyor video davom etadi. Vaqtinchalik xatolardan keyin qisqa urinishlar tugasa, pleyer 30, 60 va 120 soniyalik tanaffuslar bilan yana urinadi. Boshqa kanalga o‘tish avvalgi kutishni bekor qiladi. Manba hududiy cheklangan yoki sertifikati yaroqsiz bo‘lsa, yangi ruxsat yoki ishlaydigan boshqa manba zarur.

## Sinovlar

Loyiha papkasida `node --test tests/*.cjs` va `python3 -m unittest discover -s tests` buyruqlarini bajaring. Sinovlar tashqi tarmoqqa chiqmaydi.

## Manbalar

Server mahalliy `data/kanallar.m3u` faylini o‘qiydi. Fayl bo‘lmasa, `data/ochiq.m3u` ro‘yxatini ishlatadi. Shaxsiy pleylist Git orqali tarqatilmaydi. Ro‘yxatda hududiy va vaqt bo‘yicha farqlanuvchi variantlar ham bor. Ayrim manbalar hudud yoki provayder bo‘yicha cheklangan. MTRK kanallari uchun [rasmiy efirlar](https://mtrk.uz/uz/live/ozbekiston-24) ishlatiladi.

Server [Open-EPG](https://www.open-epg.com/app/guides.php) va [IPTVX](https://iptvx.one/EPG_LITE) XMLTV ma’lumotlarini har sakkiz soatda yangilaydi. Birinchi yuklash bir necha daqiqa olishi mumkin. Jadval topilganda pleyer ko‘rsatuv vaqtini qurilmaning mahalliy vaqtiga o‘giradi. Jadvalsiz ham efir ochiladi.

## IPTV-org bilan avtomatik yangilash

`server.py` ishga tushganda avval mahalliy ro‘yxatni va oxirgi muvaffaqiyatli sinxronlashni ochadi. Har 6 soatda [IPTV-org API](https://github.com/iptv-org/api) orqali mavjud davlatlardagi ochiq kanallar, HLS manzillari va logotiplarini oladi. API uzilsa yoki javob to‘liq kelmasa, oxirgi katalog qoladi va 15 daqiqadan so‘ng qayta uriniladi. Kesh `$XDG_CACHE_HOME/mening-tv/iptv-org.json` ichida saqlanadi. `data/kanallar.m3u` asl holida qoladi.

Asosiy kanallar raqami, sevimlilar kaliti va birlamchi manbalari saqlanadi. Yangi efirlar oxiriga qo‘shiladi. Bir efirning muqobil manbalari zaxiraga olinadi, vaqt siljishi bor variantlar alohida qoladi. Hududiy cheklovli yoki maxsus sarlavha talab qiluvchi API manbalari o‘tkazib yuboriladi. Mavjudlik pleyerda kanal tanlanganda tekshiriladi. Katalogdagi son barcha efirlar ayni vaqtda ochilishini bildirmaydi.

Yordamchi sahifasida efirlar soni yonida oxirgi yangilanishning mahalliy vaqti ko‘rinadi. Ochiq pleyer har 10 daqiqada yangilanishni tekshiradi. Yangi katalog kelganda davom etayotgan ijro qayta boshlanmaydi.

Davlatlar oynasida davlat nomi, ikki harfli kod yoki kanal nomini kiriting.
Katta ro‘yxatlar 100 tadan sahifalanadi. Manbalari tugagan kanalga
15 daqiqa davomida undov belgisi qo‘yiladi. Uni ro‘yxatdan yana ochish mumkin.
Muvaffaqiyatli ijro belgini darhol olib tashlaydi.

Server keshi yonidagi ixtiyoriy `verified.json` fayli efir manzilining SHA-256
qiymatini `{"ms": 530}` shaklidagi o‘lchov bilan bog‘laydi. Manzil o‘zgarganda
eski baho ishlatilmaydi. `device` faqat shaxsiy ro‘yxatdagi brauzer orqali
tekshirilgan HTTPS manbalarga tegishli. Sinov natijasi ijroda xato bersa,
pleyer zaxiralarga o‘tadi. Hududiy cheklovlar va himoya kalitlari saqlanadi.
