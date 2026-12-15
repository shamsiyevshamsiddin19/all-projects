# Yordamchi · YouTube diktanti

Chrome uchun Manifest V3 kengaytmasi. Ingliz va rus tili mashqlari uchun YouTube’dagi transkriptni Yordamchiga uzatadi.

## O‘rnatish

1. Arxiv ishlatayotgan bo‘lsangiz, uni oching.
2. Chrome’da `chrome://extensions` manzilini oching.
3. **Developer mode** va **Load unpacked** tugmalarini bosing.
4. Ichida `manifest.json` bor jildni tanlang va Yordamchi sahifasini yangilang.

## Ishlatish

1. Yordamchida **Learn → Ingliz tili yoki Rus tili → Mashqlar → YouTube diktanti** bo‘limiga kiring.
2. YouTube havolasini kiriting va **YouTube subtitrini olish**ni bosing.
3. Kengaytma YouTube’da **Show transcript** panelini ochadi. Transkript olinishi bilan diktant sahifasiga qaytadi. YouTube til tanlashni yoki transkriptni qo‘lda ochishni talab qilsa, ko‘rsatma chiqadi.
4. **Gapni eshitish**ni bosing, eshitganingizni yozing va tekshiring. **Subtitr ko‘rinishi** orqali javob fonining quyuqligini sozlash mumkin.

Chrome panelidagi kengaytma ikonkasidan ham mashqni ochish mumkin. YouTube videosi ochiq bo‘lsa, uning havolasi diktant shakliga joylanadi.

## Qanday ishlaydi

Kengaytma YouTube’ning ko‘rinadigan transkript panelidan boshlanish vaqti va matnni o‘qiydi. Segment oxiri keyingi subtitr boshlangan vaqtdan yoki qisqa taxmindan olinadi. Bitta subtitr qatorida bir nechta gap bo‘lsa, ular ajratiladi va taxminiy vaqtlar ≈ bilan ko‘rsatiladi. Pleyer Yordamchida joriy gap tugaganida to‘xtaydi. Transkript yopiq yoki video joylashga ruxsat bermagan holatlarda sahifa tegishli sababni ko‘rsatadi. Matn brauzer oynalari orasida uzatiladi. Serverga subtitr yuklanmaydi va Gemini chaqirilmaydi.

Arxivni qayta yig‘ish uchun `python3 tools/build_youtube_dictation_extension.py` buyrug‘ini sayt jildida ishga tushiring.
