# Mening TV Android

Android 7.0 yoki yangiroq telefonlar uchun mustaqil pleyer. Efir telefondan bevosita manba orqali ochiladi. Kompyuter va mahalliy server kerak bo‘lmaydi. Kanallar ro‘yxati internet uzilganda ham ochiladi. Efir uchun internet zarur.

Kanal tanlang, yulduzcha bilan saqlang yoki telefonni gorizontal tuting. To‘liq ekranda pleyerga bir marta tegsangiz tugmalar ko‘rinadi. Avto rejimida Media3 sifatni tarmoqqa moslaydi. Tejamkor rejim mavjud sifatlarning eng pastini tanlaydi. Bitta sifatli kanalda bitreytni kamaytirib bo‘lmaydi. Bir nechta manbali kanalda manbani qo‘lda tanlash ham mumkin.

## Yig‘ish

JDK 17, Gradle 9.3.1, Android SDK 36, Build Tools 36.0.0, Node.js, OpenSSL va unzip kerak. SDK manzilini ANDROID_HOME, Gradle dasturini GRADLE orqali ko‘rsatish mumkin. Ushbu jilddan ishga tushiring.

```sh
./build-apk.sh
```

Natija `app/build/outputs/Mening-TV.apk` fayliga yoziladi. Skriptga birinchi argument sifatida boshqa chiqish manzilini berish mumkin. Imzo kaliti va paroli birinchi yig‘ishda `~/.config/mening-tv/android/` ichida yaratiladi. Yangilanishlar uchun shu kalitni maxfiy saqlang va versionCode qiymatini oshiring.

Katalog birinchi navbatda `../data/kanallar.m3u` faylidan, u bo‘lmasa `../data/ochiq.m3u` faylidan olinadi. Yig‘ilgan APK ichidan oqim manzillarini o‘qish mumkin. Shaxsiy ro‘yxatli APKni ommaga tarqatmang. Ayrim manbalar faqat shifrlanmagan HTTP orqali ishlaydi. Ilova hozircha kompyuter versiyasining teledastur xizmatidan foydalanmaydi.
