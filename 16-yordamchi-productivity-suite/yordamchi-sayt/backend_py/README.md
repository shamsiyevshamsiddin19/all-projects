# Yordamchi — Python (FastAPI) backend

Bu papka eski PHP backend'ini (`api.php`, `config/database.php`) to'liq almashtiradi.
Frontend'ni **o'zgartirish shart emas** — u `api.php?action=...` ni chaqiradi, FastAPI ham
aynan shu manzilda javob beradi.

## Nima o'zgardi (PHP → Python) va qanday kamchiliklar tuzatildi

| Muammo (PHP) | Yechim (Python) |
|---|---|
| Baza paroli kodda va git'da | Barcha maxfiy ma'lumot `.env` da (`app/config.py`), git'ga tushmaydi |
| Xato xabari SQL/baza tuzilishini oshkor qilardi | Markaziy handler faqat log'ga yozadi, foydalanuvchiga umumiy xabar (`errors.py`) |
| Schema har so'rovda `ALTER`/`SHOW` bilan tekshirilardi | Faqat startup'da bir marta (`db.init_schema`) |
| Xavfsizlik sarlavhalari qisman | Har javobga `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` |
| Log fayli cheksiz o'sardi | `RotatingFileHandler` (5MB × 3) |
| `health` host/port'ni oshkor qilardi | Faqat `APP_DEBUG=true` bo'lganda ko'rsatadi |

Barcha SQL prepared statement (named params) — SQL-injection yo'q.

## Login talab qilinmaydi
Bu ilova **login talab qilmaydi** — barcha foydalanuvchilar bitta umumiy ma'lumot fazosida
ishlaydi (`REQUIRE_AUTH=false`, `owner.owner_context` doim `('global','shared')`). Ro'yxatdan
o'tish/kirish UI'si ixtiyoriy bo'lib qoladi, ammo ma'lumotni saqlash uchun kirish shart emas.

## Talablar
- Python 3.10+
- PostgreSQL 12+ (jadvallar `database/schema.sql` dan startup'da avtomatik yaratiladi)

## Lokal ishga tushirish (Windows/Linux)

```bash
cd backend_py
python -m venv .venv
# Windows: .venv\Scripts\activate    Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env          # va qiymatlarni to'ldiring
# SESSION_SECRET yarating:  python -c "import secrets;print(secrets.token_hex(32))"

uvicorn app.main:app --reload --port 8000
```

Frontend'ni ham shu app tarqatishini xohlasangiz `.env` da `SERVE_STATIC=true` qo'ying —
`http://localhost:8000/` sizga `index.html` ni beradi. Aks holda frontend'ni alohida
(nginx yoki `python -m http.server`) tarqating va `api.php` so'rovlarini 8000-portga yo'naltiring.

## VPS (shamsiyev) ga o'rnatish

```bash
# 1. Kod
sudo mkdir -p /var/www/yordamchi
# butun loyiha (index.html, assets/, backend_py/ ...) ni shu yerga ko'chiring

# 2. Virtualenv + kutubxonalar
cd /var/www/yordamchi/backend_py
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 3. Sozlama
cp .env.example .env
python3 -c "import secrets;print('SESSION_SECRET='+secrets.token_hex(32))" >> .env
nano .env        # DB_* va qolganlarini to'ldiring

# 4. Baza (PostgreSQL) — foydalanuvchi va baza yarating (jadvallar startup'da avtomatik yaratiladi)
#    sudo -u postgres psql -c "CREATE USER yordamchi WITH PASSWORD 'CHANGE_ME';"
#    sudo -u postgres psql -c "CREATE DATABASE yordamchi OWNER yordamchi;"
#    Eski MySQL ma'lumotini ko'chirish uchun pgloader ishlating:  pgloader mysql://... postgresql://...

# 5. systemd
sudo cp deploy/yordamchi.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now yordamchi
sudo systemctl status yordamchi

# 6. nginx
sudo cp deploy/nginx.conf /etc/nginx/sites-available/yordamchi
sudo ln -s /etc/nginx/sites-available/yordamchi /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# 7. HTTPS
sudo certbot --nginx -d yordamchi.example.com
```

## Migratsiya tarixi
Loyiha avval PHP'da edi — endi to'liq Python/FastAPI backend + build-siz JS frontend
(`assets/js/app2/`). Eski PHP fayllar (`api.php`, `config/database.php`, `router.php`,
`sozlamalar.php`) va eski frontend (`index.js`, sahifa-boshiga-sahifa `.html`/`.css`) o'chirilgan.

### Manage → Instagram Userbot

#### Shaxsiy akkaunt

`instagrapi` yordamida Manage ichida bitta postga layk qo‘yish, profilni kuzatish, foydalanuvchi nomi bo‘yicha DM yuborish, storyni ochish va JPG yoki MP4 post joylash mumkin. Amalni akkaunt egasi sahifada tasdiqlaydi. Story va post uchun Instagram’ning to‘liq havolasidan foydalaning. Post fayli 40 MB gacha bo‘lishi mumkin.

1. Backend virtual muhitida `requirements.txt` dagi paketlarni o‘rnating (`instagrapi` uchun Python 3.11 yoki yangirog‘i kerak).
2. Sayt papkasidan tashqarida, servis foydalanuvchisiga tegishli `0700` katalog yarating. `INSTAGRAM_USERBOT_SESSION_FILE` ni shu katalogdagi sessiya faylining mutlaq yo‘liga sozlang va `yordamchi-site` servisni qayta ishga tushiring.
3. Saytga administrator sifatida kirib, **Manage → Instagram Userbot** formasida Instagram foydalanuvchi nomi, parol va so‘ralsa tasdiqlash kodini kiriting. Sessiya bekor bo‘lsa, **Qayta ulash** tugmasidan foydalaning.

SSH orqali ulash uchun backend papkasida `.venv/bin/python -m app.instagram_login /mutlaq/yol/instagram-session.json` buyrug‘i ham mavjud. Sessiya fayli Instagram akkauntiga kirish huquqini beradi. Uni Git’ga yoki umumiy kataloglarga qo‘ymang.

[instagrapi sessiya hujjatlari](https://subzeroid.github.io/instagrapi/latest/usage-guide/interactions/#settings)

#### Meta xabarlari

Connect a Business or Creator account using **Instagram API with Instagram Login** in Meta for Developers. Give the app `instagram_business_basic` and `instagram_business_manage_messages`. Set `INSTAGRAM_ACCOUNT_ID`, `INSTAGRAM_API_VERSION`, and `INSTAGRAM_ACCESS_TOKEN` in the backend service's private environment and restart it. Keep the access token out of source files, logs, screenshots, and chat.

The owner-only panel lists up to 25 conversations and 20 latest messages per selected conversation. The administrator can edit, copy, or explicitly confirm a reply. A reply is allowed only to a new inbound message within 24 hours. Duplicate or uncertain sends are blocked, and the panel never sends to a new recipient. Android sending requires shell 2.0.21 or newer.

[Meta's official Instagram API collection](https://www.postman.com/meta/instagram/collection/6yqw8pt/instagram-api)
