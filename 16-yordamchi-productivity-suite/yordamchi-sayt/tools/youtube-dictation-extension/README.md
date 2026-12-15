# Yordamchi · YouTube diktanti

Chrome uchun Manifest V3 kengaytmasi. Ingliz va rus tili mashqlari uchun YouTube’dagi transkriptni Yordamchiga uzatadi.

## O‘rnatish

1. Arxiv ishlatayotgan bo‘lsangiz, uni oching.
2. Chrome’da `chrome://extensions` manzilini oching.
3. **Developer mode** va **Load unpacked** tugmalarini bosing.
4. Ichida `manifest.json` bor jildni tanlang va Yordamchi sahifasini yangilang.

## Ishlatish

1. Yordamchida **Learn → Ingliz tili yoki Rus tili → Mashqlar → YouTube diktanti** bo‘limiga kiring.
2. YouTube havolasini kiriting va **Mashqni boshlash**ni bosing.
3. Kengaytma YouTube’da **Show transcript** panelini ochadi. Transkript olinishi bilan diktant sahifasiga qaytadi va kengaytma ochgan YouTube sahifasini yopadi. YouTube til tanlashni yoki transkriptni qo‘lda ochishni talab qilsa, ko‘rsatma chiqadi.
4. Videoni ijro eting va videoning tagidagi kulrang subtitrning o‘zida yozing. To‘g‘ri qism oq bo‘ladi, gap tugagach video to‘xtaydi; Enter keyingi gapga o‘tkazadi.

Chrome panelidagi kengaytma ikonkasidan ham mashqni ochish mumkin. YouTube videosi ochiq bo‘lsa, uning havolasi diktant shakliga joylanadi.

## Qanday ishlaydi

Kengaytma YouTube’ning ko‘rinadigan transkript panelidan boshlanish vaqti va matnni o‘qiydi. Gap oxiri subtitrning haqiqiy tugash vaqtida, mavjud bo‘lmasa keyingi subtitr yoki musiqa/qarsak belgisi chegarasida aniqlanadi. Uzun jimliklarda nutq tezligi bo‘yicha taxmin ishlatiladi. Bitta subtitr qatorida bir nechta gap bo‘lsa, ular ajratiladi va taxminiy vaqtlar ≈ bilan ko‘rsatiladi. Pleyer gapning oxirida avtomatik pauza qiladi. Enter keyingi gapni ijro etadi; Q/W/E/Space boshqaruvi yozuvdan tashqarida ishlaydi. Transkript yopiq yoki video joylashga ruxsat bermagan holatlarda sahifa tegishli sababni ko‘rsatadi. Matn brauzer oynalari orasida uzatiladi. Serverga subtitr yuklanmaydi va Gemini chaqirilmaydi.

Arxivni qayta yig‘ish uchun `python3 tools/build_youtube_dictation_extension.py` buyrug‘ini sayt jildida ishga tushiring.
