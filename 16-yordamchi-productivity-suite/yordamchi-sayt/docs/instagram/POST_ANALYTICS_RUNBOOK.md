# Instagram Post Analytics

## Ishlash tartibi

Postlar panelidan bitta nashrni oching. Kartada bosilgan ko‘rsatkich mos tahlil bo‘limini tanlaydi. «Izohlar» avtomatik yuklanadi. Javoblar izoh ostida talab bo‘yicha ochiladi. Qidiruv va tahlil yuklangan izohlar asosida ishlaydi. Izohlar CSV fayliga yuklangan javoblar ham qo‘shiladi.

Meta Post Insights qiymatlari umumiy yig‘indi. «Tarix» ularning tizim haqiqatan kuzatgan paytdagi holatini ko‘rsatadi. Vaqt filtrlari post e’lon qilinganidan keyingi birinchi 5 daqiqadan 90 kungacha bo‘lgan oraliqlarni ajratadi. Kuzatuvlar orasidagi o‘zgarish individual layk, obuna yoki ko‘rish vaqti hisoblanmaydi.

## Server va baza

- API Yordamchining administrator sessiyasi bilan ishlaydi. Post uchun akkauntga bog‘langan imzolangan havola tekshiriladi. Izoh amallari muddati cheklangan tiketdan foydalanadi.
- PostgreSQL jadvallari `instagram_post_watches`, `instagram_post_snapshots` va `instagram_analytics_scans`. Faol Meta ulanishida server ishga tushganda jadvallar yaratiladi. Eski jadvallar va yozuvlar saqlanadi.
- Kuzatuvchi har daqiqada navbatni tekshiradi, har besh daqiqada eng yangi sakkizta postni qidiradi. Bir siklda ko‘pi bilan beshta post olinadi. Baza blokirovkasi bir nechta ishchining ayni yozuvni birga olishiga yo‘l qo‘ymaydi. Bir post uchun har besh daqiqada bitta kuzatuv saqlanadi. Tarix API eng so‘nggi 400 yozuvni qaytaradi.
- Metodlar mavjud `/api?action=instagram_meta_post_overview`, `instagram_meta_post_history`, `instagram_meta_post_compare`, `instagram_meta_post_xlsx`, `instagram_meta_post_ai` va `instagram_meta_comment_ai` orqali ishlaydi.
- Excel ikkita varaqda joriy statistika va kuzatuvlarni beradi. CSV va JSON ham haqiqiy kuzatuv yozuvlarini oladi. PDF brauzerning chop etish oynasi orqali saqlanadi. PNG grafik uchun kamida bitta yozuv kerak.
- AI ixtiyoriy. Serverga `INSTAGRAM_ANALYSIS_GEMINI_KEY` va `INSTAGRAM_ANALYSIS_GEMINI_MODEL` qo‘yilganda tugma ishlaydi. Post tahliliga matn va yig‘indi raqamlar yuboriladi. Izoh tarjimasi yoki qoralamasi uchun yuborishdan oldin tasdiq olinadi. AI dan olingan javob ko‘rib chiqish va tasdiqlashdan keyin jo‘natiladi.

## Qamrov va sinov

[226 bandlik imkoniyatlar jadvali](POST_ANALYTICS_CAPABILITIES.md) joriy integratsiyadagi manbalar va cheklovlarni ko‘rsatadi. Backend testlari nisbatlar, nol va yetishmayotgan qiymat, imzo va ruxsat, bo‘sh izoh sahifasini o‘tkazish, tarix va Excelni tekshiradi. Jonli sinovda Meta post ko‘rsatkichlari, PostgreSQL kuzatuv yozuvi va XLSX javobi olingan. AI sozlanmagani uchun haqiqiy AI so‘rovi sinovdan o‘tkazilmagan.
