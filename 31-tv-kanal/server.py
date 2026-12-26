"""Mahalliy TV pleyeri va XMLTV dasturlar jadvali."""

import argparse
import gzip
import ipaddress
import json
import logging
import os
import re
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from media import Relay, Failure
from iptv_sync import Library

ROOT = Path(__file__).resolve().parent
CACHE = Path(os.getenv("XDG_CACHE_HOME", Path.home() / ".cache")) / "mening-tv"
PLAYLIST = ROOT / "data/kanallar.m3u"
if not PLAYLIST.exists():
    PLAYLIST = ROOT / "data/ochiq.m3u"
SOURCES = {
    "uz": "https://www.open-epg.com/files/uzbekistan.xml.gz",
    "ru": "https://iptvx.one/EPG_LITE",
}
ALIASES = {"my5.uz": "meningyurtim.uz", "sport.uz": "sportuz.uz",
           "milliy.uz": "milliytv.uz", "uzreporttv.uz": "uzreport.uz"}
REFRESH = 8 * 3600
guides = {}
# Tomosha paytida ikki jadval bir-biri va video bilan raqobat qilmasin.
guide_download = threading.Lock()
watching_until = 0.0


def copy_guide(response, output):
    """Tejamkor rejimda jadvalning fon trafigini taxminan 96 kbit/s bilan cheklaydi."""
    while True:
        started = time.monotonic()
        chunk = response.read(12 * 1024)
        if not chunk:
            return
        if output.tell() + len(chunk) > 64 * 1024 * 1024:
            raise ValueError("Jadval hajmi juda katta")
        output.write(chunk)
        if started < watching_until:
            time.sleep(max(0, len(chunk) / (12 * 1024) - (time.monotonic() - started)))


def station_ids(text):
    """Pleylistdagi kanal identifikatorlarini XMLTV nomlariga bog‘laydi."""
    names = re.findall(r'tvg-id="([^"]+)"', text)
    keys = [name.split("@")[0].lower() for name in names]
    return {ALIASES.get(key, key): key for key in keys}


def read_schedule(source, client_ids):
    """Jadvaldan faqat ro‘yxatdagi kanallarning vaqti va nomini oladi."""
    result = {}
    now = time.time()
    with gzip.open(source) as feed:
        events = ET.iterparse(feed, events=("start", "end"))
        _, root = next(events)
        for event, item in events:
            if event != "end" or item.tag not in ("programme", "channel"):
                continue
            key = client_ids.get(item.get("channel", "").lower())
            if key and item.tag == "programme":
                title = (item.findtext("title") or "").strip()
                try:
                    start, stop = [
                        int(datetime.strptime(item.attrib[field], "%Y%m%d%H%M%S %z").timestamp())
                        for field in ("start", "stop")
                    ]
                except (ValueError, KeyError):
                    continue
                if title and start < stop and stop > now and start < now + 86400:
                    result.setdefault(key, []).append([start, stop, title])
            root.clear()
    for entries in result.values():
        entries.sort()
    if not result:
        raise ValueError("Joriy dasturlar topilmadi")
    return result


def refresh(country, url, library):
    """Nosoz yoki uzilgan yuklash ishlayotgan jadvalni almashtirmaydi."""
    cache = CACHE / (country + ".json")
    while True:
        try:
            if cache.exists() and country not in guides:
                try:
                    guides[country] = json.loads(cache.read_text("utf-8"))
                except ValueError:
                    cache.unlink(missing_ok=True)
            if cache.exists():
                remaining = cache.stat().st_mtime + REFRESH - time.time()
                if remaining > 0:
                    time.sleep(min(remaining, REFRESH))
            source = CACHE / f"{country}-{os.getpid()}.xml.gz"
            try:
                with guide_download:
                    with urllib.request.urlopen(url, timeout=45) as response, source.open("wb") as output:
                        copy_guide(response, output)
                data = read_schedule(source, station_ids(library.snapshot[0].decode()))
            finally:
                source.unlink(missing_ok=True)
            temporary = cache.with_suffix(f".{os.getpid()}.tmp")
            temporary.write_text(json.dumps(data, ensure_ascii=False), "utf-8")
            temporary.replace(cache)
            guides[country] = data
        except (OSError, ValueError, EOFError, ET.ParseError) as error:
            logging.warning("%s jadvalini yangilab bo‘lmadi: %s", country, error)
            time.sleep(900)


def encoded_catalog(library, small=False):
    """Bitta yangilanish uchun ikkala hajmni bir marta siqamiz."""
    snapshot = library.snapshot
    saved = getattr(library, "compressed", None)
    if not saved or saved[0] is not snapshot:
        raw, updated = snapshot
        count = raw.count(b"#EXTINF:")
        chunks = raw.split(b"\n#EXTINF:", 33)
        # Boshlang‘ich qatorlarning relay indekslari to‘liq katalog bilan bir xil.
        initial = b"\n#EXTINF:".join(chunks[:33]) + b"\n" if len(chunks) > 33 else raw
        saved = (snapshot, count, gzip.compress(initial, compresslevel=4),
                 gzip.compress(raw, compresslevel=4))
        library.compressed = saved
    return saved[2 if small else 3], snapshot[1], saved[1]


class TVHandler(SimpleHTTPRequestHandler):
    """Kanalga tegishli kichik dastur ro‘yxatini va ilova fayllarini beradi."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_request(self, code="-", size="-"):
        # Har bo‘lak uchun systemd jurnaliga ichki manzil va token yozilmasin.
        if not getattr(self, "path", "").startswith("/media/"):
            super().log_request(code, size)

    def end_headers(self):
        if urlsplit(getattr(self, "path", "")).path == "/data/kanallar.m3u":
            self.send_header("X-TV-Relay", "1")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        global watching_until
        path = urlsplit(self.path).path
        if path.startswith("/media/"):
            if self.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"):
                self.send_error(403)
                return None
            try:
                response = self.server.relay.handle(path, self.headers.get("Range", ""))
            except (Failure, TimeoutError) as error:
                self.send_error(getattr(error, "status", 504))
                return None
            self.send_response(response.status)
            self.send_header("Content-Type", response.mime)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(response.body)))
            if response.span:
                self.send_header("Content-Range", response.span)
            self.end_headers()
            if self.command == "GET":
                try:
                    self.wfile.write(response.body)
                except (BrokenPipeError, ConnectionResetError):
                    pass
            return None
        if path == "/watching":
            watching_until = time.monotonic() + 45
            self.send_response(204)
            self.end_headers()
            return None
        if path.startswith("/guide/"):
            key = path.removeprefix("/guide/")
            country = "uz" if key.endswith(".uz") else "ru"
            entries = guides.get(country, {}).get(key, [])
            now = time.time()
            data = json.dumps([row for row in entries if row[1] > now][:15],
                              ensure_ascii=False).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if self.command == "GET":
                self.wfile.write(data)
            return None
        if path == "/":
            self.path = "/index.html"
        elif path == "/data/kanallar.m3u":
            query = parse_qs(urlsplit(self.path).query)
            if query.get("view") == ["adult"]:
                data, updated = self.server.library.restricted, self.server.library.snapshot[1]
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
            elif query.get("view") == ["start"] or query.get("view") == ["all"]:
                data, updated, count = encoded_catalog(self.server.library, query["view"] == ["start"])
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Encoding", "gzip")
                self.send_header("X-TV-Count", str(count))
            else:
                data, updated = self.server.library.snapshot
                self.send_response(200)
                self.send_header("Content-Type", "application/vnd.apple.mpegurl")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("X-TV-Updated", str(updated))
            self.end_headers()
            if self.command == "GET":
                self.wfile.write(data)
            return None
        elif not re.fullmatch(r"/(?:index\.html|icon\.png|data/ochiq\.m3u|(?:assets|vendor)/[\w.-]+\.(?:js|css|woff2))", path):
            self.send_error(404)
            return None
        return super().send_head()


def main():
    """Ruxsat berilgan TV va mahalliy brauzer uchun serverni yoqadi."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--tv", type=ipaddress.IPv4Address, help="TV Wi-Fi manzili")
    parser.add_argument("--port", type=int, default=8789)
    args = parser.parse_args()
    allowed = {"127.0.0.1", str(args.tv)}

    class LocalServer(ThreadingHTTPServer):
        def verify_request(self, request, client_address):
            return client_address[0] in allowed

    CACHE.mkdir(parents=True, exist_ok=True)
    text = PLAYLIST.read_text("utf-8")
    stop = threading.Event()
    with LocalServer(("0.0.0.0" if args.tv else "127.0.0.1", args.port), TVHandler) as server:
        server.relay = Relay(text)
        server.library = Library(text, CACHE / "iptv-org.json", server.relay)
        threading.Thread(target=server.library.run, args=(stop,), daemon=True).start()
        for country, url in SOURCES.items():
            threading.Thread(target=refresh, args=(country, url, server.library), daemon=True).start()
        try:
            server.serve_forever()
        finally:
            stop.set()
            server.relay.close()


if __name__ == "__main__":
    main()
