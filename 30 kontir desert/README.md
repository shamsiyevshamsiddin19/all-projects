# Desert xaritasida joylashuvni kuzatish

Linux dasturi Android ekranini USB orqali o‘qiydi. Kalibrlangan devor yoki pol ko‘rinib turganda, yuborilgan xarita rasmiga bitta ko‘k nuqta chizadi. Moslik qisqa vaqt uzilsa, avvalgi nuqta ko‘pi bilan 0,75 soniya «Oxirgi joy» yozuvi bilan turadi. Shundan keyin nuqta yashiriladi. Dastur offline mashg‘ulot uchun.

## Ishga tushirish

Ubuntu yoki Debian terminalida quyidagilarni bajaring. Bu kompyuterda ADB, FFmpeg va loyiha uchun `.venv` allaqachon tayyor.

```bash
# Yangi kompyuterda tizim paketlarini va Python kutubxonalarini o‘rnating.
sudo apt install adb ffmpeg python3-venv libgl1 libxcb-cursor0
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# USB ulanishini tekshirib, dastur oynasini oching.
adb devices -l
.venv/bin/python main.py
```

Telefonning USB debugging ruxsatini tasdiqlang. SFG 2’da **Новая игра → Desert** ni oching va telefonni yonlama holatda tuting. Dastur bitta ruxsat berilgan USB telefonni avtomatik tanlaydi. Internet faqat paketlarni yuklab olishda kerak bo‘lishi mumkin.

Dastur loyiha papkasidagi `png/De_Dust2 Map Locations.jpeg` rasmini ochadi. GitHub nusxasiga xarita rasmi kiritilmagan. Yangi nusxada o‘zingizdagi rasmni shu papkaga joylang. Boshqa sxema uchun `.venv/bin/python main.py --map /xarita.png` buyrug‘idan foydalaning. Fayl yo‘lida bo‘sh joy bo‘lsa, qo‘shtirnoqqa oling.

## Birinchi tayanchni qo‘shish

1. O‘yinda xarita rasmidan ham topa oladigan tekis devor qarshisida to‘xtang. Devorning pastki ikki uchi ko‘rinsin. Keng, g‘isht yoki boshqa naqshli yuzani tanlang.
2. Kompyuterda **Desert** oynasiga bosing va **C** tugmasini bosing. Chapda telefonning shu paytdagi kadri, o‘ngda xarita ochiladi.
3. Chap rasmda devorning to‘rt burchagini ketma-ket bosing. **Chap past → o‘ng past → o‘ng tepa → chap tepa.** Pastki burchaklar polga tegib tursin. Tepada bir xil balandlikdagi ikkita nuqtani tanlang. To‘rt nuqta bitta tekis yuzada bo‘lishi kerak.
4. O‘ngdagi xaritada aynan shu devorning **chap pastki uchini**, keyin **o‘ng pastki uchini** bosing. Ekrandagi tartibni saqlang. **Enter** bilan saqlang. **U** oxirgi bosishni qaytaradi.
5. Telefon bilan sekin yuring. Ko‘k nuqta devor ko‘rinib turgan qismda yangilanadi. Burilishdan keyingi joylarni qamrab olish uchun boshqa tomonga qarab yana bir tayanch qo‘shing. **Q** oynani yopadi.

**P** tugmasi tekis pol orqali kalibrlaydi. Chapda polning bitta nuqtasini va o‘ngda uning xaritadagi o‘rnini navbat bilan bosing. Kamida to‘rtta juftlik kerak. Ularni pol bo‘ylab yoying. Kalibrlash fayllari lokal `kalibrlash/` papkasida saqlanadi. Xato saqlangan tayanchni olib tashlash uchun dasturni yoping va shu tayanchning juft `.json` hamda `.png` fayllarini olib tashlang.

## Mahalliy tayanchlar

Shu kompyuterdagi `kalibrlash/` papkasida o‘yindagi qizil-sariq A belgisi va uning yaqinidagi devor kadrlaridan olingan tayanchlar bor. Tayanch A zonasini xaritadagi Site A belgisi bilan bog‘laydi. Dust II sxemasidagi masofa va yo‘nalish mahalliy baho bo‘lgani uchun oynada **Joy taxminiy** yozuvi chiqadi. A uchun bir nechta burilish kadrlaridan, CT Spawn uchun raund boshlanishidagi ravoq kadrlaridan va B Doors tomonidagi yo‘lak uchun o‘sha joyning devor kadridan tayanchlar qo‘shilgan. Butun xarita qamrab olinmagan.

## Qurilmada tekshirilgan holat

- SFG 2 4.3’ning Desert klassik raundida minimap ko‘rinmadi.
- [Android ADB](https://developer.android.com/tools/adb) orqali USB kadr olindi. Sinovda `screenrecord` 960×432 H.264 tasvirini uzatdi va FFmpeg kadrlarni yechdi. Oqim qisqa o‘lchovda taxminan 48 kadr/s berdi. OpenCV bitta devor tayanchi bilan yozib olingan kadrlar ustida taxminan 12 hisob/s berdi. Bu ikki o‘lchov alohida.
- Telefonning haqiqiy kadrlarida devor tayanchi ikki yurishdan keyin siljishni, to‘xtagandan keyingi ikki kadrda deyarli bir xil joyni ko‘rsatdi. Sinov mahalliy o‘lchovda bajarildi. Menyu kadrida joy qaytmadi.
- O‘yindagi A belgisi topildi va tayanch yuklangach kompyuter oynasida Site A ustida ko‘k nuqta ko‘rindi.
- Fayl Dust II sxemasini ko‘rsatadi. [SFG 2 Desert tavsifida](https://special-forces-group.fandom.com/wiki/Desert_1) Dust II ilhom manbasi sifatida keltiriladi. Barcha devorlar va masofalarning aniq mosligi tasdiqlanmagan. Xarita ustidagi haqiqiy joylashuvni tekshirish uchun mos devor yoki pol nuqtalarini belgilab, o‘sha joyda yurib sinash kerak.

Python interfeys va USB oqimini boshqaradi. OpenCV hamda FFmpeg tasvir hisoblarini mahalliy kompilyatsiyalangan kodda bajaradi. Shu telefonning sinovida ADB video oqimi yetarli bo‘ldi. [scrcpy](https://github.com/Genymobile/scrcpy/blob/master/doc/video.md) USB video uchun sinab ko‘riladigan muqobil vosita. Dastur telefon ekranini o‘qiydi. Root, o‘yin APK’si yoki o‘yin xotirasiga kirish talab qilinmaydi.
