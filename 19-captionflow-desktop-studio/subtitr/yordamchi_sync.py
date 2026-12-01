"""Yordamchi (y.shamsiyev.uz) lug'at sinxronizatsiyasi va ruscha so'z turkumlari."""
from __future__ import annotations

import collections
import concurrent.futures
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_BASE_URL = "https://y.shamsiyev.uz"
DEFAULT_ROOT_FOLDER = "Кино и сериалы/Фильмы на русском"
CONFIG_PATH = Path.home() / ".config" / "subtitr_desktop" / "yordamchi.json"
TRANSLATION_CACHE_PATH = Path.home() / ".cache" / "subtitr_desktop" / "ru_uz_dict.json"

POS_PACKS: list[tuple[str, str, str]] = [
    ("noun", "Существительные (Ot)", "существительное (ot)"),
    ("adj", "Прилагательные (Sifat)", "прилагательное (sifat)"),
    ("verb", "Глаголы (Fe'l)", "глагол (fe'l)"),
    ("pron", "Местоимения (Olmosh)", "местоимение (olmosh)"),
    ("adv", "Наречия (Ravish)", "наречие (ravish)"),
    ("helper", "Служебные слова (Yordamchilar)", "служебное слово (yordamchi)"),
    ("other", "Другие (Boshqalar)", "другое (boshqa)"),
]

_PYMORPHY_POS_MAP: dict[str, str] = {
    "NOUN": "noun",
    "ADJF": "adj",
    "ADJS": "adj",
    "COMP": "adj",
    "VERB": "verb",
    "INFN": "verb",
    "PRTF": "verb",
    "PRTS": "verb",
    "GRND": "verb",
    "NPRO": "pron",
    "ADVB": "adv",
    "PRED": "adv",
    "PREP": "helper",
    "CONJ": "helper",
    "PRCL": "helper",
    "INTJ": "helper",
    "NUMR": "other",
}

_SINGLE_CHAR_RU = {"я", "в", "с", "к", "у", "о", "и", "а", "ж", "б"}
_RU_UZ_OVERRIDES: dict[str, str] = {
    "я": "men",
    "ты": "sen",
    "он": "u",
    "она": "u",
    "оно": "u",
    "мы": "biz",
    "вы": "siz",
    "они": "ular",
    "себя": "o'zini",
    "кто": "kim",
    "что": "nima",
    "какой": "qanday",
    "который": "qaysi",
    "чей": "kimniki",
    "не": "emas",
    "ни": "na",
    "да": "ha",
    "нет": "yo'q",
    "и": "va",
    "а": "ammo",
    "но": "lekin",
    "или": "yoki",
    "в": "da / ichida",
    "на": "da / ustida",
    "с": "bilan",
    "к": "ga",
    "у": "da / oldida",
    "о": "haqida",
    "от": "dan",
    "до": "gacha",
    "из": "dan",
    "за": "uchun / ortida",
    "по": "bo'yicha",
    "под": "ostida",
    "над": "ustida",
    "при": "oldida",
    "без": "siz",
    "для": "uchun",
}
_RU_WORD_RE = re.compile(r"[А-Яа-яЁё]+(?:-[А-Яа-яЁё]+)*")
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_TIME_RE = re.compile(r"^\d{2}:\d{2}:\d{2}[,\.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,\.]\d{3}")


def load_yordamchi_config(path: Path = CONFIG_PATH) -> dict[str, Any]:
    if not path.exists():
        return {
            "base_url": DEFAULT_BASE_URL,
            "app_token": "",
            "auto_upload": False,
            "root_folder": DEFAULT_ROOT_FOLDER,
        }
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {
                "base_url": str(data.get("base_url") or DEFAULT_BASE_URL).rstrip("/"),
                "app_token": str(data.get("app_token") or ""),
                "auto_upload": bool(data.get("auto_upload", False)),
                "root_folder": str(data.get("root_folder") or DEFAULT_ROOT_FOLDER).strip("/"),
            }
    except Exception:
        pass
    return {
        "base_url": DEFAULT_BASE_URL,
        "app_token": "",
        "auto_upload": False,
        "root_folder": DEFAULT_ROOT_FOLDER,
    }


def save_yordamchi_config(cfg: dict[str, Any], path: Path = CONFIG_PATH) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = {
        "base_url": str(cfg.get("base_url") or DEFAULT_BASE_URL).rstrip("/"),
        "app_token": str(cfg.get("app_token") or ""),
        "auto_upload": bool(cfg.get("auto_upload", False)),
        "root_folder": str(cfg.get("root_folder") or DEFAULT_ROOT_FOLDER).strip("/"),
    }
    path.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return path


def parse_srt_lines(srt_path: Path) -> list[str]:
    """SRT fayldan tozalangan subtitr gaplarini ajratadi."""
    raw = srt_path.read_text(encoding="utf-8-sig", errors="ignore")
    blocks = re.split(r"\r?\n\s*\r?\n", raw.strip())
    sentences: list[str] = []
    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        text_lines: list[str] = []
        for ln in lines:
            if ln.isdigit() and not text_lines:
                continue
            if _TIME_RE.match(ln):
                continue
            cleaned = _HTML_TAG_RE.sub("", ln).strip()
            cleaned = re.sub(r"\{\\[^}]+\}", "", cleaned).strip()
            if cleaned:
                text_lines.append(cleaned)
        if text_lines:
            sentences.append(" ".join(text_lines))
    return sentences


def map_pymorphy_pos(pos_tag: str | None) -> str:
    return _PYMORPHY_POS_MAP.get(pos_tag or "", "other")


def _load_translation_cache(path: Path = TRANSLATION_CACHE_PATH) -> dict[str, str]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {str(k): str(v) for k, v in data.items()}
    except Exception:
        pass
    return {}


def _save_translation_cache(cache: dict[str, str], path: Path = TRANSLATION_CACHE_PATH) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def _google_translate_single(text: str, sl: str = "ru", tl: str = "uz") -> str:
    url = (
        "https://translate.googleapis.com/translate_a/single"
        f"?client=gtx&sl={urllib.parse.quote(sl)}&tl={urllib.parse.quote(tl)}&dt=t&q={urllib.parse.quote(text)}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if isinstance(data, list) and data and isinstance(data[0], list):
            return "".join(str(seg[0]) for seg in data[0] if isinstance(seg, list) and seg and seg[0]).strip()
    except Exception:
        return ""
    return ""


def translate_ru_to_uz_batch(words: list[str], workers: int = 12) -> dict[str, str]:
    """Ruscha so'zlarni o'zbekchaga kesh + parallel Google Translate orqali tarjima qiladi."""
    cache = _load_translation_cache()
    missing = [w for w in words if w not in cache]
    if missing:
        # 20 tadan batch qilib ko'ramiz; mos kelmasa bittalab tarjima qilamiz.
        batch_size = 20
        still_missing: list[str] = []
        batches = [missing[i:i + batch_size] for i in range(0, len(missing), batch_size)]

        def _do_batch(chunk: list[str]) -> tuple[list[str], list[str] | None]:
            joined = "\n".join(chunk)
            tr = _google_translate_single(joined, "ru", "uz")
            parts = [p.strip() for p in tr.splitlines()]
            if len(parts) == len(chunk) and all(parts):
                return chunk, parts
            return chunk, None

        with concurrent.futures.ThreadPoolExecutor(max_workers=min(workers, max(1, len(batches)))) as ex:
            for chunk, parts in ex.map(_do_batch, batches):
                if parts is not None:
                    for src, dst in zip(chunk, parts):
                        cache[src] = dst
                else:
                    still_missing.extend(chunk)

        if still_missing:
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
                results = list(ex.map(lambda w: (w, _google_translate_single(w, "ru", "uz")), still_missing))
            for src, dst in results:
                if dst:
                    cache[src] = dst

        _save_translation_cache(cache)

    return {w: cache.get(w, "") for w in words}


def extract_pos_packs_from_sentences(
    sentences: list[str],
    translate: bool = True,
) -> dict[str, list[dict[str, str]]]:
    """Ruscha gaplar ro'yxatidan so'zlarni lemmatizatsiya qilib so'z turkumi paketlariga ajratadi."""
    import pymorphy3

    morph = pymorphy3.MorphAnalyzer()
    lemma_info: dict[str, dict[str, Any]] = {}

    for sent in sentences:
        for match in _RU_WORD_RE.finditer(sent):
            raw = match.group(0).lower()
            if len(raw) < 2 and raw not in _SINGLE_CHAR_RU:
                continue
            parsed = morph.parse(raw)[0]
            lemma = (parsed.normal_form or raw).strip().lower()
            pos_key = map_pymorphy_pos(parsed.tag.POS)
            info = lemma_info.get(lemma)
            if info is None:
                lemma_info[lemma] = {
                    "pos_key": pos_key,
                    "count": 1,
                    "forms": [raw],
                    "example": sent,
                }
            else:
                info["count"] += 1
                if raw not in info["forms"] and len(info["forms"]) < 5:
                    info["forms"].append(raw)

    lemmas = sorted(lemma_info.keys(), key=lambda k: (-lemma_info[k]["count"], k))
    translations = translate_ru_to_uz_batch(lemmas) if translate else {k: "" for k in lemmas}

    pos_meta = {k: (pack_name, pos_label) for k, pack_name, pos_label in POS_PACKS}
    packs: dict[str, list[dict[str, str]]] = {pack_name: [] for _, pack_name, _ in POS_PACKS}

    for lemma in lemmas:
        info = lemma_info[lemma]
        uz = (_RU_UZ_OVERRIDES.get(lemma) or translations.get(lemma) or "").strip()
        if translate and (not uz or uz.lower() == lemma):
            continue
        pack_name, pos_label = pos_meta[info["pos_key"]]
        forms = [f for f in info["forms"] if f != lemma]
        packs[pack_name].append(
            {
                "ru": lemma,
                "uz": uz,
                "partOfSpeech": pos_label,
                "forms": ", ".join(forms),
                "example": info["example"][:220],
                "note": f"Chastota: {info['count']}x",
            }
        )

    return {k: v for k, v in packs.items() if v}


def extract_pos_packs_from_srt(srt_path: Path, translate: bool = True) -> dict[str, list[dict[str, str]]]:
    """SRT fayldan so'z turkumi bo'yicha lug'at paketlarini tuzadi."""
    sentences = parse_srt_lines(srt_path)
    return extract_pos_packs_from_sentences(sentences, translate=translate)


def infer_movie_folder(file_path: Path, root_folder: str = DEFAULT_ROOT_FOLDER) -> str:
    """Fayl yo'lidan Yordamchi uchun papka yo'lini aniqlaydi."""
    clean_root = root_folder.strip("/")
    parts = [p for p in file_path.resolve().parts if p]
    low_parts = [p.lower() for p in parts]

    # Masalan: .../гарри поттер/1. Гарри Поттер и философский камень (2001)/file.srt
    for i, lp in enumerate(low_parts):
        if "гарри поттер" in lp or "harry potter" in lp:
            series = "Гарри Поттер"
            movie = parts[i + 1] if i + 1 < len(parts) - 1 else file_path.stem
            movie = re.sub(r"^\d+\.\s*", "", movie)
            movie = re.sub(r"\s*\(\d{4}\)\s*$", "", movie).strip()
            if "философск" in movie.lower() or "sorcerer" in movie.lower() or "philosopher" in movie.lower():
                movie = "Гарри Поттер и философский камень"
            return f"{clean_root}/{series}/{movie}"

    parent_name = file_path.parent.name
    title = parent_name if parent_name and parent_name.lower() not in ("фильм", "фильмы", "movies", "videos") else file_path.stem
    title = re.sub(r"^\d+\.\s*", "", title)
    title = re.sub(r"\s*\(\d{4}\)\s*$", "", title).strip()
    return f"{clean_root}/{title}"


class YordamchiClient:
    """Yordamchi (y.shamsiyev.uz) API mijozi."""

    def __init__(self, base_url: str = DEFAULT_BASE_URL, app_token: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.app_token = app_token.strip()

    @classmethod
    def from_config(cls, path: Path = CONFIG_PATH) -> "YordamchiClient":
        cfg = load_yordamchi_config(path)
        return cls(base_url=cfg["base_url"], app_token=cfg["app_token"])

    def _request(self, action: str, payload: dict[str, Any] | None = None, query: str = "") -> dict[str, Any]:
        qs = f"action={urllib.parse.quote(action)}"
        if query:
            qs = f"{qs}&{query}"
        url = f"{self.base_url}/api?{qs}"
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self.app_token:
            headers["Authorization"] = f"Bearer {self.app_token}"
        data = json.dumps(payload or {}, ensure_ascii=False).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")
            try:
                parsed = json.loads(body)
                msg = parsed.get("error") or parsed.get("message") or body
            except Exception:
                msg = body or str(exc)
            raise RuntimeError(f"Yordamchi API xatosi ({exc.code}): {msg}") from exc

    def login_with_code(self, access_code: str, device_name: str = "Subtitr Desktop") -> str:
        res = self._request(
            "auth",
            payload={
                "amal": "kod_bilan_kirish",
                "kod": access_code.strip(),
                "app_client": True,
                "device_name": device_name,
                "platform": "linux",
            },
        )
        token = str(res.get("app_token") or "")
        if not token:
            raise RuntimeError(res.get("message") or res.get("error") or "app_token olinmadi.")
        self.app_token = token
        return token

    def get_dict_data(self, lang: str = "russian") -> dict[str, Any]:
        return self._request("get_dict_data", payload=None, query=f"lang={urllib.parse.quote(lang)}")

    def save_dict_cat(self, lang: str, category: str, words: list[dict[str, str]]) -> dict[str, Any]:
        return self._request(
            "save_dict_cat",
            payload={"lang": lang, "category": category, "words": words},
        )

    def upload_pos_packs(
        self,
        packs: dict[str, list[dict[str, str]]],
        movie_folder: str,
        lang: str = "russian",
    ) -> list[dict[str, Any]]:
        clean_folder = movie_folder.strip("/")
        uploaded: list[dict[str, Any]] = []
        for pack_name, words in packs.items():
            if not words:
                continue
            category = f"{clean_folder}/{pack_name}"
            res = self.save_dict_cat(lang=lang, category=category, words=words)
            uploaded.append({"category": category, "count": len(words), "ok": bool(res.get("ok", True))})
        return uploaded


def auto_upload_for_video(
    video_path: Path,
    sentences: list[str],
    source_lang: str,
    config_path: Path = CONFIG_PATH,
) -> list[dict[str, Any]]:
    """Konfiguratsiyada token va auto_upload yoqilgan bo'lsa, videoning so'zlarini Yordamchiga yuklaydi."""
    if not (source_lang or "").lower().startswith("ru"):
        return []
    cfg = load_yordamchi_config(config_path)
    if not cfg.get("auto_upload") or not cfg.get("app_token"):
        return []
    packs = extract_pos_packs_from_sentences(sentences, translate=True)
    if not packs:
        return []
    movie_folder = infer_movie_folder(video_path, root_folder=cfg.get("root_folder") or DEFAULT_ROOT_FOLDER)
    client = YordamchiClient(base_url=cfg["base_url"], app_token=cfg["app_token"])
    return client.upload_pos_packs(packs, movie_folder=movie_folder, lang="russian")
