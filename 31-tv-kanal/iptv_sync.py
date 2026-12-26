"""IPTV-org ma’lumotlarini shaxsiy pleylistga tegmasdan yangilash."""

import hashlib
import json
import logging
import os
import re
import tempfile
import time
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

from media import Failure, address, catalog

INTERVAL = 6 * 3600
RETRY = 15 * 60
LIMIT = 32 * 1024 * 1024
API = "https://iptv-org.github.io/api/"
# Ixtisoslashgan janr kengroq "general" yoki "entertainment" tegidan ustun.
CATEGORIES = {
    "xxx": "adult", "animation": "animation", "comedy": "comedy", "series": "series",
    "cooking": "cooking", "science": "science", "travel": "travel", "auto": "auto",
    "outdoor": "nature", "weather": "weather", "business": "business", "education": "education",
    "legislative": "politics", "classic": "classic", "family": "family", "shop": "shop",
    "relax": "relax", "interactive": "interactive", "lifestyle": "lifestyle", "public": "public",
    "movies": "cinema", "sports": "sport", "music": "music", "kids": "kids",
    "news": "news", "culture": "culture", "documentary": "docs", "religious": "faith",
    "local": "local", "entertainment": "shows", "general": "general",
}


def genre(channel):
    tags = channel["categories"]
    if channel["is_nsfw"] or "xxx" in tags:
        return "adult"
    return next((code for tag, code in CATEGORIES.items() if tag in tags), "other")


def fetch(name):
    """Faqat katalog metama’lumotlarini yuklaymiz."""
    with urlopen(API + name + ".json", timeout=40) as response:
        raw = response.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("API hajmi chegaradan oshdi")
    rows = json.loads(raw)
    if not isinstance(rows, list) or not rows:
        raise ValueError("API bo‘sh yoki noto‘g‘ri")
    return rows


def valid_url(url, logo=False):
    if not isinstance(url, str) or len(url) > 2048 or re.search(r'[\s"<>]', url):
        return False
    try:
        parts = address(url)
        if logo:
            return parts.scheme == "https" and parts.port in (None, 443) and parts.hostname in {
                "i.imgur.com", "upload.wikimedia.org", "i.ibb.co", "www.tricolor.ru",
                "containercinema.b-cdn.net", "www.cableman.ru", "cdn2-static.ntv.ru",
            }
        return parts.path.lower().endswith(".m3u8") and not parts.fragment
    except (Failure, ValueError):
        return False


def clean(value):
    return re.sub(r'[\x00-\x1f",]+', " ", value).strip()[:120]


def collect(load=fetch):
    channels = {c["id"]: c for c in load("channels") if re.fullmatch(r"[A-Z]{2}", c["country"])
                and not c["closed"]
                and re.fullmatch(r"[\w.-]+", c["id"])}
    logos = {}
    for item in load("logos"):
        if item["channel"] in channels and item["in_use"] and valid_url(item["url"], True):
            logos.setdefault(item["channel"], item["url"])
    groups = defaultdict(list)
    for s in load("streams"):
        key, feed = s["channel"], s["feed"] or "SD"
        if (key not in channels or "Geo-blocked" in s["labels"] or s["user_agent"]
                or s["referrer"] or not valid_url(s["url"])):
            continue
        # Boshqa mintaqa va vaqt siljishlarini asosiy efirga aralashtirmaymiz.
        if feed in ("SD", "HD", "4K"):
            feed = ""
        elif not re.fullmatch(r"Plus[0-9]{1,2}", feed):
            continue
        groups[key, feed].append(s["url"])
    result = []

    def region_first(pair):
        key, feed = pair[0]
        return genre(channels[key]) == "adult", channels[key]["country"] not in ("UZ", "RU"), key, feed

    for (key, feed), urls in sorted(groups.items(), key=region_first):
        c = channels[key]
        suffix = " +" + feed[4:] if feed else ""
        names = [clean(v) + suffix for v in [c["name"], *c["alt_names"]] if clean(v)]
        if not names:
            continue
        category = genre(c)
        result.append(dict(key=key + ("@" + feed if feed else ""), country=c["country"],
                           names=names, category=category, logo=logos.get(key, ""),
                           urls=list(dict.fromkeys(urls))))
    if not {"UZ", "RU"}.issubset(c["country"] for c in result) or not logos:
        raise ValueError("API qisman yoki bo‘sh qaytdi")
    return result


def normalize(name):
    name = re.sub(r"\s*\(\d{3,4}[pi]\)|\s*\[(Geo-blocked|Not 24/7)\]", "", name, flags=re.I)
    return re.sub(r"[^\w+-]", "", name.casefold().replace("ё", "е"))


def merge(base, rows):
    """Avval asl qatorlar va ularning manbalari, keyin API dagi yangilari."""
    entries, ids, names, owners = [], {}, defaultdict(set), {}
    for block in re.split(r"(?m)(?=^#EXTINF:)", base):
        if not block.startswith("#EXTINF:"):
            continue
        info = block.splitlines()[0]
        tags = dict(re.findall(r'([\w-]+)="([^"]*)"', info))
        idx = len(entries)
        urls, = catalog(block)
        entries.append([block.rstrip(), urls, [], ""])
        if tags.get("tvg-id"):
            ids[re.sub(r"@(SD|HD|4K)$", "", tags["tvg-id"])] = idx
        names[tags.get("tvg-country"), normalize(info.rsplit(",", 1)[-1])].add(idx)
        for url in urls:
            owners[url] = idx
    original = len(entries)
    for row in rows:
        key, country = row["key"], row["country"]
        # Bir xil nomdagi odatiy va 18+ efirlar bir-biriga zaxira bo‘lmaydi.
        restricted = row["category"] == "adult"
        idx = ids.get(key)
        if idx is None and not restricted:
            matches = {owners[url] for url in row["urls"] if url in owners}
            if not matches:
                matches = set().union(*(names[country, normalize(n)] for n in row["names"]))
            if not matches and country in ("UZ", "RU"):
                matches = set().union(*(names["ZZ", normalize(n)] for n in row["names"]))
            if len(matches) > 1:
                continue
            idx = next(iter(matches), None)
        fresh = [u for u in row["urls"] if u not in owners]
        if idx is not None:
            old = entries[idx][0]
            if restricted or 'tvg-category="adult"' in old:
                old = re.sub(r' tvg-category="[^"]*"', '', old, count=1)
                entries[idx][0] = old.replace(' ', ' tvg-category="adult" ', 1)
            elif row["category"] not in ("other", "general") and 'tvg-category="' not in old:
                entries[idx][0] = old.replace(' ', f' tvg-category="{row["category"]}" ', 1)
        if idx is None:
            if not fresh:
                continue
            idx = len(entries)
            lang = {"RU": "Ruscha", "UZ": "O‘zbek"}.get(country, "Jahon")
            title = next((n for n in row["names"] if country == "RU" and re.search("[А-Яа-яЁё]", n)),
                         row["names"][0])
            info = (f'#EXTINF:-1 tvg-id="{key}" tvg-country="{country}" '
                    f'tvg-category="{row["category"]}" group-title="{lang}" tvg-api="1",{title}')
            entries.append([info + "\n" + fresh.pop(0), (), [], ""])
            names[country, normalize(title)].add(idx)
        for url in row["urls"]:
            owners.setdefault(url, idx)
        entries[idx][2].extend(fresh)
        if row["logo"] and 'tvg-logo="' not in entries[idx][0]:
            entries[idx][3] = row["logo"]
    output = ["#EXTM3U"]
    routes = {}
    for index, (block, original_urls, extra, logo) in enumerate(entries):
        info, tail = block.split("\n", 1)
        if logo:
            info = info.replace(" ", f' tvg-logo="{logo}" ', 1)
        if extra:
            tail = tail.rsplit("\n", 1)
            tail.insert(-1, "\n".join("#EXTBACKUP:" + u for u in extra))
            tail = "\n".join(tail)
        # Eski ochiq pleyer indeksini yangi kanalga yo‘naltirib yubormaymiz.
        if extra or index >= original:
            urls, = catalog(info + "\n" + tail)
            route = 1000000 + int.from_bytes(hashlib.sha256("\n".join(urls).encode()).digest()[:6], "big")
            if route in routes and routes[route] != urls:
                raise ValueError("Takroriy efir identifikatori")
            routes[route] = urls
            info = info.replace(" ", f' tvg-relay="{route}" tvg-local="{len(original_urls)}" ', 1)
        output.append(info + "\n" + tail)
    text = "\n".join(output) + "\n"
    before, after = catalog(base), catalog(text)
    if not before or len(after) != len(entries) or any(after[i][:len(v)] != v for i, v in enumerate(before)):
        raise ValueError("Asl efirlar saqlanmadi")
    return text, routes


def verified_sources(text, measurements):
    """O‘lchangan manzilga ustuvorlik beramiz. URL va relay indekslari o‘zgarmaydi."""
    if not measurements:
        return text
    entries = iter(catalog(text))

    def annotate(match):
        line = match[0]
        urls = next(entries)
        local = re.search(r' tvg-local="(\d+)"', line)
        count = int(local[1]) if local else len(urls)
        order, direct = [], []
        for index, url in enumerate(urls):
            key = hashlib.sha256(url.encode()).hexdigest()
            sample = measurements.get(key)
            if not isinstance(sample, dict):
                continue
            ms = sample.get("ms")
            if not isinstance(ms, int) or ms < 0:
                continue
            if sample.get("device"):
                # API qo‘shgan URL brauzerga to‘g‘ridan-to‘g‘ri uzatilmaydi.
                if index >= count or not url.startswith("https://"):
                    continue
                direct.append(index)
            order.append((ms, index))
        if not order:
            return line
        # Tez ishlayotgan asosiy kanalni boshqa hududiy nusxaga almashtirmaymiz.
        order.sort(key=lambda item: (item[1] != 0 or item[0] >= 3000, item[0], item[1]))
        tags = ""
        if len(urls) > 1:
            tags += ' tvg-order="' + ",".join(str(i) for _, i in order) + '"'
        if direct:
            tags += ' tvg-device="' + ",".join(map(str, direct)) + '"'
        return re.sub(r"^#EXTINF:[^,\s]*", lambda m: m[0] + tags, line, count=1)

    return re.sub(r"(?m)^#EXTINF:.*$", annotate, text)


class Library:
    def __init__(self, base, cache, relay):
        self.cache = Path(cache)
        self.base = base
        self.relay = relay
        self.measurements = {}
        try:
            samples = json.loads(self.cache.with_name("verified.json").read_text("utf-8"))
            if isinstance(samples, dict):
                self.measurements = samples
        except FileNotFoundError:
            pass
        except (OSError, ValueError):
            logging.warning("Manba sinovlari o‘qilmadi, odatiy tartib saqlandi")
        self.relay.verified = self.measurements
        self.snapshot = (verified_sources(base, self.measurements).encode(), 0)
        self.restricted = b"#EXTM3U\n"
        self.size = 0
        try:
            saved = json.loads(self.cache.read_text("utf-8"))
            self.publish(saved["rows"], saved["updated"], persist=False)
        except FileNotFoundError:
            pass
        except (ValueError, KeyError, TypeError, OSError, IndexError):
            logging.warning("Katalog keshi o‘qilmadi, asl ro‘yxat saqlandi")

    def publish(self, rows, updated, persist=True):
        if not rows or len(rows) < self.size * .7:
            raise ValueError("API katalogi to‘liq emas")
        text, routes = merge(self.base, rows)
        text = verified_sources(text, self.measurements)
        if persist:
            with tempfile.NamedTemporaryFile(dir=self.cache.parent, delete=False) as f:
                tmp = Path(f.name)
                try:
                    f.write(json.dumps(dict(updated=updated, rows=rows)).encode())
                    f.flush()
                    os.fsync(f.fileno())
                    tmp.replace(self.cache)
                finally:
                    tmp.unlink(missing_ok=True)
        # Umumiy katalogga 18+ kanal nomlari, logotiplari va manzillari chiqmaydi.
        public, restricted = ["#EXTM3U"], ["#EXTM3U"]
        for block in re.split(r"(?m)(?=^#EXTINF:)", text):
            if block.startswith("#EXTINF:"):
                header = block.partition("\n")[0]
                target = restricted if 'tvg-category="adult"' in header else public
                target.append(block.rstrip())
        self.relay.install(routes)
        self.restricted = ("\n".join(restricted) + "\n").encode()
        self.snapshot = (("\n".join(public) + "\n").encode(), updated)
        self.size = len(rows)
        logging.info("IPTV-org: %d ta efir, %d ta zaxira", text.count("#EXTINF:"), text.count("#EXTBACKUP:"))

    def run(self, stop):
        delay = max(0, min(INTERVAL, self.snapshot[1] + INTERVAL - time.time()))
        while not stop.wait(delay):
            try:
                rows = collect()
                if self.size > 500 and len({row["country"] for row in rows}) < 100:
                    raise ValueError("Davlatlar ro‘yxati qisman qaytdi")
                self.publish(rows, int(time.time()))
                delay = INTERVAL
            except Exception as error:
                logging.warning("IPTV-org yangilanmadi (%s), 15 daqiqadan keyin qayta urinish",
                                type(error).__name__)
                delay = RETRY
