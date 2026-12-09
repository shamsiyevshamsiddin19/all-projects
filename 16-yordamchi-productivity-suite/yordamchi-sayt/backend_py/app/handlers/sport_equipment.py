"""Sport anjomlari uchun boshlang‘ich mashqlar."""

# Turkum, nom, set, takror va Markdown tavsifi.
EXERCISES = (
    ("press-rolik", "Tizzada press roligini oldinga yumalatish", 2, 6, """## Bajarish
1. Yumshoq taglikka tizzalang. Rolikni yelkalaringiz ostiga qo‘ying.
2. Qorinni tarang tutib, rolikni oldinga sekin yumalating. Belning pastga osilib ketishiga yo‘l qo‘ymang.
3. Bel holatini saqlay oladigan masofada to‘xtang, so‘ng rolikni nazorat bilan o‘zingizga qaytaring.

Boshlash uchun devorga qarab qisqa masofada mashq qiling. Devor rolikning uzoqqa ketishini cheklaydi."""),
    ("rezinka", "Rezinka bilan o‘tirib-turish", 2, 10, """## Bajarish
1. Uzun rezinkaning o‘rtasini ikkala oyoq ostida mahkam bosib turing. Uchlarini yelka yonida ushlang.
2. Sonni orqaga yuborib pastga tushing. Tizzalar oyoq uchlari yo‘nalishida qolsin.
3. Oyoqlarni polga bosib turing va nazorat bilan boshlang‘ich holatga qayting."""),
    ("rezinka", "Rezinkani qovurg‘alar yoniga tortish", 2, 10, """## Bajarish
1. Rezinkani bel balandligidagi mustahkam mahkamlash nuqtasiga ishlab chiqaruvchi yo‘riqnomasiga muvofiq ulang.
2. Tik turib, rezinka uchlarini ushlang. Tirsaklarni orqaga olib, qo‘llarni qovurg‘alar yoniga torting.
3. Yelkalarni ko‘tarmasdan qo‘llarni sekin oldinga qaytaring."""),
    ("rezinka", "Rezinka bilan bitseps bukish", 2, 10, """## Bajarish
1. Uzun rezinkaning o‘rtasini oyoqlaringiz ostida mahkam bosib, uchlarini ushlang.
2. Tirsaklarni tana yonida ushlab, kaftlarni yelkaga yaqinlashtiring.
3. Gavdani tebratmasdan qo‘llarni sekin tushiring."""),
    ("rezinka", "Halqa rezinka bilan yon qadamlar", 2, 8, """## Bajarish
1. Halqa rezinkani tizzadan yuqoriroqqa taqing va tizzalarni biroz buking.
2. Gavdani barqaror tutib, yonga qadam tashlang. Ikkinchi oyoqni nazorat bilan yaqinlashtiring.
3. Belgilangan takrorni har tomonga bajaring."""),
    ("r-espander", "Panja espanderini bir qo‘lda siqish", 2, 8, """## Bajarish
1. Sozlagichni eng yengil qarshilikka qo‘ying. Bir tutqichni kaftga, ikkinchisini bukilgan barmoqlar ostiga joylang.
2. Tirsakni tana yonida, bilakni tabiiy tekis holatda tuting. Barmoqlar bilan tutqichlarni yaqinlashtiring.
3. Panjani sekin oching. Takrorlarni har bir qo‘lda alohida bajaring."""),
    ("r-espander", "Panja espanderini siqib ushlab turish", 2, 6, """## Bajarish
1. Espanderni bir qo‘lda tuting va yengil qarshilikni tanlang.
2. Tutqichlarni og‘riqsiz masofaga yaqinlashtirib, 2 soniya ushlang. Bilakni bukmang va nafasni ushlab qolmang.
3. Tutqichlarni sekin oching. Har bir qo‘lda takrorlang."""),
    ("r-espander", "Panja espanderini sekin bo‘shatish", 2, 6, """## Bajarish
1. Yengil qarshilikda tutqichlarni bir qo‘l bilan ravon siqing.
2. 3 soniya sanab, prujina kuchiga qarshi tutqichlarni asta oching.
3. Bilakni tekis tutib, har bir qo‘lda bir xil takror bajaring."""),
)


LEGACY_GRIP_NAMES = {
    "Panja espanderini bir qo‘lda siqish": "Espanderni ko‘krak oldida siqish",
    "Panja espanderini siqib ushlab turish": "Espanderni siqib ushlab turish",
}

ILLUSTRATIONS = {
    ("press-rolik", "Tizzada press roligini oldinga yumalatish"): "equipment-rollout",
    ("rezinka", "Rezinka bilan o‘tirib-turish"): "equipment-band-squat",
    ("rezinka", "Rezinkani qovurg‘alar yoniga tortish"): "equipment-band-row",
    ("rezinka", "Rezinka bilan bitseps bukish"): "equipment-band-curl",
    ("rezinka", "Halqa rezinka bilan yon qadamlar"): "equipment-band-side-step",
    ("r-espander", "Panja espanderini bir qo‘lda siqish"): "equipment-grip-squeeze",
    ("r-espander", "Panja espanderini siqib ushlab turish"): "equipment-grip-hold",
    ("r-espander", "Panja espanderini sekin bo‘shatish"): "equipment-grip-release",
}
