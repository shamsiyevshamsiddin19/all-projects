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
CATEGORIES = {"movies": "cinema", "series": "cinema", "sports": "sport",
              "music": "music", "kids": "kids", "news": "news", "culture": "culture",
              "entertainment": "shows", "documentary": "docs", "religious": "faith",
              "general": "general", "local": "local"}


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
    channels = {c["id"]: c for c in load("channels") if c["country"] in ("UZ", "RU")
                and not c["closed"] and not c["is_nsfw"]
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
    for (key, feed), urls in sorted(groups.items()):
        c = channels[key]
        suffix = " +" + feed[4:] if feed else ""
        names = [clean(v) + suffix for v in [c["name"], *c["alt_names"]] if clean(v)]
        if not names:
            continue
        category = next((CATEGORIES[k] for k in c["categories"] if k in CATEGORIES), "other")
        result.append(dict(key=key + ("@" + feed if feed else ""), country=c["country"],
                           names=names, category=category, logo=logos.get(key, ""),
                           urls=list(dict.fromkeys(urls))))
    if {c["country"] for c in result} != {"UZ", "RU"} or not logos:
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
        idx = ids.get(key)
        if idx is None:
            matches = {owners[url] for url in row["urls"] if url in owners}
            if not matches:
                matches = set().union(*(names[country, normalize(n)] for n in row["names"]))
            if not matches:
                matches = set().union(*(names["ZZ", normalize(n)] for n in row["names"]))
            if len(matches) > 1:
                continue
            idx = next(iter(matches), None)
        fresh = [u for u in row["urls"] if u not in owners]
        if idx is None:
            if not fresh:
                continue
            idx = len(entries)
            lang = "Ruscha" if country == "RU" else "O‘zbek"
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


class Library:
    def __init__(self, base, cache, relay):
        self.cache = Path(cache)
        self.base = base
        self.relay = relay
        self.snapshot = (base.encode(), 0)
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
        self.relay.install(routes)
        self.snapshot = (text.encode(), updated)
        self.size = len(rows)
        logging.info("IPTV-org: %d ta efir, %d ta zaxira", text.count("#EXTINF:"), text.count("#EXTBACKUP:"))

    def run(self, stop):
        delay = max(0, min(INTERVAL, self.snapshot[1] + INTERVAL - time.time()))
        while not stop.wait(delay):
            try:
                self.publish(collect(), int(time.time()))
                delay = INTERVAL
            except Exception as error:
                logging.warning("IPTV-org yangilanmadi (%s), 15 daqiqadan keyin qayta urinish",
                                type(error).__name__)
                delay = RETRY
