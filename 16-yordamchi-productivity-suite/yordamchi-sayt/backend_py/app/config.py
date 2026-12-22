"""Ilova konfiguratsiyasi — barcha maxfiy ma'lumotlar muhit o'zgaruvchilaridan (.env) o'qiladi.

PHP versiyasida baza paroli kodga yozib qo'yilgan va git'ga tushган edi. Bu versiyada
hech qanday maxfiy ma'lumot kodda yo'q — hammasi env orqali beriladi.
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

try:
    from dotenv import load_dotenv

    # .env faylini backend_py/ ildizidan yuklaymiz (mavjud bo'lsa).
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except Exception:  # dotenv o'rnatilmagan bo'lsa ham ishlashda davom etamiz
    pass


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, "").strip() or default)
    except ValueError:
        return default


APP_ROOT = Path(__file__).resolve().parent.parent  # backend_py/
# Statik frontend (index.html, assets/ ...) — PHP loyihaning ildizi:
FRONTEND_ROOT = Path(os.getenv("FRONTEND_ROOT", str(APP_ROOT.parent))).resolve()


class Settings:
    # --- Yo'llar (modul-darajadagi qiymatlar; instansiya orqali ham ochiq) ---
    APP_ROOT: Path = APP_ROOT
    FRONTEND_ROOT: Path = FRONTEND_ROOT

    # --- Baza (PostgreSQL) ---
    DB_HOST: str = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT: int = _int("DB_PORT", 5432)
    DB_NAME: str = os.getenv("DB_NAME", "yordamchi")
    DB_USER: str = os.getenv("DB_USER", "yordamchi")
    DB_PASS: str = os.getenv("DB_PASS", "")
    DB_POOL_SIZE: int = _int("DB_POOL_SIZE", 5)
    DB_MAX_OVERFLOW: int = _int("DB_MAX_OVERFLOW", 10)

    # --- Sessiya / xavfsizlik ---
    # Ishlab chiqarishda ALBATTA uzun tasodifiy qiymat bering (yo'q bo'lsa app ishga tushmaydi).
    SESSION_SECRET: str = os.getenv("SESSION_SECRET", "")
    SESSION_COOKIE: str = os.getenv("SESSION_COOKIE", "yordamchi_session")
    SESSION_HTTPS_ONLY: bool = _bool("SESSION_HTTPS_ONLY", True)
    SESSION_MAX_AGE: int = _int("SESSION_MAX_AGE", 60 * 60 * 24 * 30)  # 30 kun

    # Yozuv VA o'qish uchun login talab qilinsinmi?
    #
    # STANDART QIYMAT `True` — ATAYLAB. Ilgari `False` edi va izohda "bu ilova
    # login talab qilmaydi" deb yozilgan edi; sayt esa 2026-08-29 da Google
    # bilan QULFLANGAN, ya'ni izoh eskirgan va standart xavfli qolgan edi.
    # Oqibati: `.env` yo'qolsa, bo'sh fayl bilan almashsa yoki yangi serverga
    # ko'chirishda unutilsa — `require_write_access()` darhol `return` qiladi
    # va BUTUN sayt (o'qish ham, yozish ham) hammaga ochilib qolardi.
    #
    # Shu faylda to'g'ri namuna allaqachon bor: `ALLOWED_EMAILS` bo'sh bo'lsa
    # hech kim kira olmaydi. Mantiq bir xil bo'lishi kerak — himoyani
    # o'chirish ANIQ harakat bo'lsin (`.env` da `REQUIRE_AUTH=false`),
    # unutish natijasi emas.
    REQUIRE_AUTH: bool = _bool("REQUIRE_AUTH", True)

    # --- Instagram Login (serverdagi maxfiy sozlamalar) ---
    TG_CLEANER_TOKEN: str = os.getenv("YORDAMCHI_TG_CLEANER_TOKEN", "").strip()
    TG_CLEANER_WEBHOOK_SECRET: str = os.getenv("YORDAMCHI_TG_CLEANER_WEBHOOK_SECRET", "").strip()
    TG_CLEANER_OWNER_ID: int = _int("YORDAMCHI_TG_CLEANER_OWNER_ID", 0)
    TG_CLEANER_USERNAME: str = os.getenv("YORDAMCHI_TG_CLEANER_USERNAME", "").strip()

    INSTAGRAM_ACCESS_TOKEN: str = os.getenv("INSTAGRAM_ACCESS_TOKEN", "").strip()
    INSTAGRAM_ACCOUNT_ID: str = os.getenv("INSTAGRAM_ACCOUNT_ID", "").strip()
    INSTAGRAM_API_VERSION: str = os.getenv("INSTAGRAM_API_VERSION", "").strip()
    INSTAGRAM_MEDIA_ORIGIN: str = os.getenv("INSTAGRAM_MEDIA_ORIGIN", "https://y.shamsiyev.uz").rstrip("/")
    INSTAGRAM_USERBOT_SESSION_FILE: str = os.getenv("INSTAGRAM_USERBOT_SESSION_FILE", "").strip()

    # --- Yagona ega kirishi (12 belgilik maxfiy kod) ------------------------
    # Google OAuth va ko'p foydalanuvchilik olib tashlangan: sayt, kompyuter
    # va mobil ilovalar faqat egasining 12 belgilik maxfiy kodi bilan ochiladi.
    # Standart `code` — fail-closed.
    AUTH_MODE: str = (os.getenv("AUTH_MODE", "code").strip().lower() or "code")

    # Eski muhit mosligi uchun saqlanadi, auth oqimida ishlatilmaydi.
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "").strip()

    # Egasining email / kanonik bazaviy kaliti (vergul bilan).
    # BO'SH BO'LSA admin tekshiruvi False qaytaradi (fail-closed).
    ALLOWED_EMAILS: list[str] = [
        e.strip().lower() for e in os.getenv("ALLOWED_EMAILS", "").split(",") if e.strip()
    ]
    OWNER_EMAIL: str = os.getenv("OWNER_EMAIL", "").strip().lower()

    @property
    def owner_email(self) -> str:
        if self.OWNER_EMAIL:
            return self.OWNER_EMAIL
        return self.ALLOWED_EMAILS[0] if self.ALLOWED_EMAILS else ""

    # Debug rejimi: True bo'lsa xatolik tafsilotlari javobga chiqadi (faqat local uchun).
    DEBUG: bool = _bool("APP_DEBUG", False)

    # CORS: frontend boshqa domendan chaqirsa (odatda bir domen — bo'sh qoldiring).
    CORS_ORIGINS: list[str] = [
        o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()
    ]

    # Statik frontend'ni shu app o'zi tarqatsinmi (True) yoki nginx qilsinmi (False)?
    SERVE_STATIC: bool = _bool("SERVE_STATIC", False)

    # LOKAL uchun: `/boost/*` chaqiruvlarini Boostday bot xizmatiga yo'naltirish manzili.
    # Bo'sh bo'lsa (production'da nginx yo'naltiradi) proxy o'chirilgan.
    BOOST_PROXY_URL: str = os.getenv("BOOST_PROXY_URL", "")
    # Boostday bot API (sayt shu orqali rejalarni boshqaradi)
    BOOST_API_URL: str = os.getenv("BOOST_API_URL", "http://127.0.0.1:8090/boost/api")
    BOOST_SITE_SECRET: str = os.getenv("BOOST_SITE_SECRET", "")

    # Telegram Userbot boshqaruv API (shamsiyev.uz serveridagi xizmat)
    USERBOT_API_URL: str = os.getenv("USERBOT_API_URL", "https://userbot.shamsiyev.uz").rstrip("/")
    USERBOT_AUTH_TOKEN: str = os.getenv("USERBOT_AUTH_TOKEN", "").strip()
    MY_BOOKS_SYNC_TOKEN: str = os.getenv("MY_BOOKS_SYNC_TOKEN", "").strip()
    MY_BOOKS_OCR: bool = _bool("MY_BOOKS_OCR", False)

    # Gemini AI (kontekstli tarjima va boshqa AI xizmatlari uchun)
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"

    # --- Fayllar ---
    UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", str(FRONTEND_ROOT / "uploads")))
    ICON_DIR: Path = Path(os.getenv("ICON_DIR", str(FRONTEND_ROOT / "assets" / "icons")))
    APP_UPDATES_DIR: Path = Path(
        os.getenv("APP_UPDATES_DIR", str(FRONTEND_ROOT / "assets" / "downloads"))
    )
    MANIFEST_FILE: Path = Path(
        os.getenv("MANIFEST_FILE", str(FRONTEND_ROOT / "manifest.webmanifest"))
    )
    REJA_MAX_BYTES: int = _int("REJA_MAX_BYTES", 50 * 1024 * 1024)
    # Media kutubxonasi: rasm/qo'shiq/video — videolar katta bo'lgani uchun
    # yuqoriroq limit, lekin server diski cheklanganidan ehtiyot: 1 fayl <= 150 MB.
    MEDIA_MAX_BYTES: int = _int("MEDIA_MAX_BYTES", 150 * 1024 * 1024)
    ICON_MAX_BYTES: int = _int("ICON_MAX_BYTES", 2 * 1024 * 1024)
    # Bitta app_storage yozuvining maksimal hajmi (bazani to'ldirishdan himoya).
    STORAGE_MAX_VALUE_BYTES: int = _int("STORAGE_MAX_VALUE_BYTES", 5 * 1024 * 1024)

    # --- Login rate-limit (brute-force himoyasi) ---
    LOGIN_MAX_ATTEMPTS: int = _int("LOGIN_MAX_ATTEMPTS", 8)
    LOGIN_WINDOW_SECONDS: int = _int("LOGIN_WINDOW_SECONDS", 300)
    # Umumiy so'rov cheklovi (bir IP uchun). 0 = o'chirilgan.
    # Oddiy foydalanishda daqiqasiga ~30-60 so'rov bo'ladi, 300 keng zaxira qoldiradi.
    RATE_LIMIT_REQUESTS: int = _int("RATE_LIMIT_REQUESTS", 300)
    RATE_LIMIT_WINDOW_SECONDS: int = _int("RATE_LIMIT_WINDOW_SECONDS", 60)

    # --- Log ---
    LOG_DIR: Path = Path(os.getenv("LOG_DIR", str(APP_ROOT / "logs")))

    @property
    def database_url(self) -> str:
        from urllib.parse import quote_plus

        return (
            f"postgresql+psycopg://{self.DB_USER}:{quote_plus(self.DB_PASS)}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.SESSION_SECRET:
        # Local debug'da avtomatik vaqtinchalik kalit; prod'da xato tashlaymiz.
        if s.DEBUG:
            s.SESSION_SECRET = "dev-insecure-secret-change-me"
        else:
            raise RuntimeError(
                "SESSION_SECRET muhit o'zgaruvchisi berilmagan. "
                "Ishlab chiqarishda uzun tasodifiy qiymat bering: "
                "`openssl rand -hex 32`"
            )
    return s


settings = get_settings()
