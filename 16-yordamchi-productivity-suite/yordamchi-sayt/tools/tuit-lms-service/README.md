# TUIT-LMS server sinxronlashi

Serverdagi o‘rnatish katalogi `/opt/yordamchi/tuit-lms`. Shu katalogga xizmat fayllarini ko‘chiring va alohida Python muhitiga `requirements.txt` ni o‘rnating. Playwright Chromium’ni shu katalogdagi `browsers` ostiga yuklang. Bir martalik ulanish uchun TigerVNC, `xauth` va shu katalogdagi `novnc` kerak bo‘ladi.

`pair.sh` ni serverdagi ilova foydalanuvchisi sifatida ishga tushiring. Brauzer oynasiga faqat SSH orqali serverning `127.0.0.1:6084` manzilini yo‘naltirib ulaning. Mahalliy ko‘rish sahifasi o‘sha urinish uchun yaratilgan vaqtinchalik VNC paroli bilan avtomatik ulanadi. OneID tasdiqlangach xizmat birinchi sinxronlashni bajaradi va ulanish oynasini yopadi. Brauzer sessiyasi va natijalar saytga ochiq bo‘lmagan `state` katalogida saqlanadi.

`tuit-lms-sync.timer` har 15 daqiqada joriy semestrni yangilaydi. Birinchi o‘qish boshlang‘ich ro‘yxatni saqlaydi. Keyingi yangi ochiq topshiriqlar haqida Boostday bot hisob egasining shaxsiy chatiga xabar yuboradi. Qabul qiluvchi bot sozlamasida yagona administrator bo‘lishi kerak. `worker.py check-notifications` xabar yubormasdan chat tayyorligini tekshiradi.

OneID yana tasdiqlashni talab qilsa, Yordamchi oxirgi muvaffaqiyatli sinxronlash natijasini ko‘rsatadi.

Kirish LMS sahifasidagi OneID tugmasidan boshlanadi. Yo‘naltirish 403 qaytarsa, xizmat LMS kirish sahifasidan bir marta takrorlaydi. Ikkinchi urinish ham rad etilsa, avtomatik so‘rovlar to‘xtaydi. Rasmiy kirish ruxsati tiklangach, egasi `pair.sh` orqali yana ulashi mumkin.
