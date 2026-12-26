"""Mahalliy, faqat belgilangan pleylistdan ishlaydigan HLS uzatgich."""
from collections import OrderedDict
from concurrent.futures import Future, ThreadPoolExecutor, wait, FIRST_COMPLETED
from dataclasses import dataclass
import hashlib
import http.client
import ipaddress
import json
import re
import secrets
import socket
import ssl
import threading
from time import monotonic
from urllib.parse import urljoin, urlsplit

M3U = "application/vnd.apple.mpegurl"
MAX_LIST = 768 * 1024
MAX_PART = 16 * 1024 * 1024
TLS = ssl.create_default_context()
DNS_CACHE = OrderedDict()
DNS_LOCK = threading.Lock()
DNS_JOBS = {}


class Failure(Exception):
    def __init__(self, status):
        self.status = status


@dataclass(frozen=True)
class Reply:
    body: bytes
    mime: str = M3U
    status: int = 200
    span: str = ""


def catalog(text):
    channels, backups = [], None
    for line in map(str.strip, text.splitlines()):
        if line.startswith("#EXTINF:"):
            backups = [] if "," in line else None
        elif backups is not None and line.startswith("#EXTBACKUP:"):
            address = line.partition(":")[2].strip()
            if re.fullmatch(r"https?://\S+", address, re.I):
                backups.append(address)
        elif backups is not None and line and not line.startswith("#"):
            if re.fullmatch(r"https?://\S+", line, re.I):
                channels.append(tuple(dict.fromkeys([line, *backups])))
            backups = None
    return channels


def address(url):
    """Qayta yo‘naltirilganda ham manzilni yangidan tekshiramiz."""
    p = urlsplit(url)
    if (p.scheme not in ("http", "https") or not p.hostname or p.username is not None
            or "\\" in url or any(ord(c) < 32 for c in url) or "%" in p.hostname):
        raise Failure(415)
    if "/blocked/" in p.path.lower() or p.hostname.startswith("zabava-block-"):
        raise Failure(451)
    return p


def public_connection(host_port, timeout, *args, **kwargs):
    # DNS javobidagi tekshirilgan raqamli IP ga ulanamiz. TLS asl nomni tekshiradi.
    host, port = host_port
    deadline = monotonic() + timeout
    last = None
    with DNS_LOCK:
        expires, entries = DNS_CACHE.get(host_port, (0, None))
        lookup = DNS_JOBS.get(host_port)
        resolve = expires <= monotonic() and lookup is None
        if resolve:
            lookup = DNS_JOBS[host_port] = Future()
    if resolve:
        try:
            entries = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
            with DNS_LOCK:
                DNS_CACHE[host_port] = (monotonic() + 60, entries)
                if len(DNS_CACHE) > 128:
                    DNS_CACHE.popitem(last=False)
            lookup.set_result(entries)
        except OSError as error:
            lookup.set_exception(error)
            raise
        finally:
            with DNS_LOCK:
                DNS_JOBS.pop(host_port, None)
    elif lookup:
        entries = lookup.result(timeout=timeout)
    for family, kind, proto, _, target in entries:
        ip = ipaddress.ip_address(target[0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if not ip.is_global or ip.is_multicast:
            continue
        remaining = deadline - monotonic()
        if remaining <= 0:
            raise TimeoutError
        sock = socket.socket(family, kind, proto)
        try:
            sock.settimeout(remaining)
            sock.connect(target)
            return sock
        except OSError as error:
            last = error
            sock.close()
    with DNS_LOCK:
        DNS_CACHE.pop(host_port, None)
    raise last or Failure(403)


def download(url, playlist, span):
    ceiling = MAX_LIST if playlist else MAX_PART
    headers = {"Accept": "*/*", "Accept-Encoding": "identity", "User-Agent": "MeningTV/2.0"}
    if span:
        headers["Range"] = span
    deadline = monotonic() + 32
    for _ in range(5):
        if monotonic() > deadline:
            raise TimeoutError
        p = address(url)
        timeout = max(1, min(20, deadline - monotonic()))
        conn = (http.client.HTTPSConnection(p.hostname, p.port, timeout=timeout, context=TLS)
                if p.scheme == "https" else http.client.HTTPConnection(p.hostname, p.port, timeout=timeout))
        conn._create_connection = public_connection
        try:
            conn.request("GET", (p.path or "/") + ("?" + p.query if p.query else ""), headers=headers)
            response = conn.getresponse()
            if response.status in (301, 302, 303, 307, 308) and response.getheader("Location"):
                url = urljoin(url, response.getheader("Location"))
                continue
            if response.status not in (200, 206):
                raise Failure(response.status if 400 <= response.status < 600 else 502)
            if response.length is not None and response.length > ceiling:
                raise Failure(415)
            mime = response.headers.get_content_type()
            if mime in ("text/html", "application/json", "application/xhtml+xml"):
                raise Failure(415)
            size = response.length
            data = bytearray()
            while len(data) <= ceiling:
                if monotonic() > deadline:
                    raise TimeoutError
                block = response.read1(min(65536, ceiling + 1 - len(data)))
                if not block:
                    break
                data.extend(block)
            data = bytes(data)
            if not data or len(data) > ceiling or (size and len(data) != size):
                raise Failure(502)
            content_range = response.getheader("Content-Range", "")
            if not re.fullmatch(r"bytes \d+-\d+/(?:\d+|\*)", content_range):
                content_range = ""
            if response.status == 206 and not content_range:
                raise Failure(502)
            if not playlist and mime.lower() not in ("video/mp2t", "video/mp4", "audio/mp4", "audio/aac", "text/vtt"):
                mime = "application/octet-stream"
            return Reply(data, mime, response.status, content_range), url
        finally:
            conn.close()
    raise Failure(502)


class Relay:
    def __init__(self, text, fetch=download, budget=96 * 1024 * 1024):
        self.base = dict(enumerate(catalog(text)))
        self.channels = self.base
        self.recent = {}
        self.fetch = fetch
        self.lock = threading.RLock()
        self.cache = OrderedDict()
        self.budget = budget
        self.size = 0
        self.targets = OrderedDict()
        self.tokens = {}
        self.inflight = {}
        self.health = {}
        self.verified = {}
        self.probes = ThreadPoolExecutor(max_workers=4, thread_name_prefix="tv-health")
        self.checking = {}
        self.warming = set()
        self.slots = threading.BoundedSemaphore(10)

    def install(self, routes):
        # Ochilgan pleyer uchun avvalgi ro‘yxatni ham bir davr saqlaymiz.
        with self.lock:
            self.channels = {**self.base, **self.recent, **routes}
            self.recent = routes

    def close(self):
        self.probes.shutdown(wait=False, cancel_futures=True)

    def register(self, source, url, playlist):
        address(url)
        key = (source, url, playlist)
        with self.lock:
            token = self.tokens.get(key)
            if token:
                self.targets.move_to_end(token)
            else:
                token = secrets.token_hex(12)
                self.tokens[key] = token
                self.targets[token] = key
                if len(self.targets) > 8192:
                    _, expired = self.targets.popitem(last=False)
                    del self.tokens[expired]
        return "/media/item/" + token + (".m3u8" if playlist else ".bin")

    def rewrite(self, source, url, body):
        text = body.decode("utf-8-sig").strip()
        if not text.startswith("#EXTM3U") or not re.search(r"(?m)^#EXT(?:INF|-X-STREAM-INF):", text):
            raise Failure(415)
        # Himoyalangan efirni asl pleyerga topshiramiz. Kalitlar keshga tushmaydi.
        if re.search(r"(?m)^#EXT-X-(?:SESSION-KEY|KEY|DEFINE|CONTENT-STEERING):", text):
            raise Failure(415)
        output = []
        variant = False
        for line in text.splitlines():
            line = line.strip()
            if line.startswith("#EXT-X-STREAM-INF:"):
                variant = True
            elif line.startswith("#"):
                nested = line.startswith(("#EXT-X-MEDIA:", "#EXT-X-I-FRAME-STREAM-INF:", "#EXT-X-RENDITION-REPORT:"))
                def replace(match):
                    return 'URI="' + self.register(source, urljoin(url, match[1]), nested) + '"'
                line = re.sub(r'\bURI="([^"]+)"', replace, line)
            elif line:
                line = self.register(source, urljoin(url, line), variant)
                variant = False
            output.append(line)
        return Reply(("\n".join(output) + "\n").encode())

    def record(self, source, elapsed, status):
        with self.lock:
            now = monotonic()
            old, misses, _, _ = self.health.get(source, (elapsed, 0, 0, 0))
            latency = old * .65 + elapsed * .35
            self.health[source] = (latency, min(6, misses + 1) if status else misses * .5, now, status)

    def read(self, source, url, playlist=True, span=""):
        key = (source, url, playlist, span)
        now = monotonic()
        with self.lock:
            cached = self.cache.get(key)
            if cached and cached[0] > now:
                self.cache.move_to_end(key)
                return cached[1]
            future = self.inflight.get(key)
            leader = future is None
            if leader:
                future = self.inflight[key] = Future()
        if not leader:
            return future.result(timeout=35)
        try:
            if not self.slots.acquire(timeout=2):
                raise Failure(503)
            try:
                response, final = self.fetch(url, playlist, span)
            finally:
                self.slots.release()
            if playlist:
                response = self.rewrite(source, final, response.body)
                self.record(source, monotonic() - now, 0)
            elif len(response.body) > 64000:
                # Bo‘lak hajmi turlicha. 256 KiB uchun o‘rtacha vaqtni solishtiramiz.
                self.record(source, (monotonic() - now) * 262144 / len(response.body), 0)
            ttl = (25 if b"#EXT-X-STREAM-INF:" in response.body else .7) if playlist else 90
            with self.lock:
                old = self.cache.pop(key, None)
                if old:
                    self.size -= len(old[1].body)
                self.cache[key] = (monotonic() + ttl, response)
                self.size += len(response.body)
                while self.size > self.budget or len(self.cache) > 1024:
                    _, (_, expired) = self.cache.popitem(last=False)
                    self.size -= len(expired.body)
            future.set_result(response)
            return response
        except Exception as error:
            if isinstance(error, Failure):
                status = error.status
            elif isinstance(error, ssl.SSLCertVerificationError):
                status = 526
            elif isinstance(error, TimeoutError):
                status = 504
            else:
                status = 502
            self.record(source, monotonic() - now, status)
            failure = Failure(status)
            future.set_exception(failure)
            raise failure from error
        finally:
            with self.lock:
                self.inflight.pop(key, None)

    def probe(self, source):
        try:
            self.read(source, self.channels[source[0]][source[1]])
            return True
        except (Failure, TimeoutError):
            return False
        finally:
            with self.lock:
                self.checking.pop(source, None)
                self.warming.discard(source)

    def plan(self, channel, warm=False):
        # Faqat ko‘rilayotgan kanal va uning qo‘shnisi. Video qismlari yuklanmaydi.
        choices = [(channel, i) for i in range(len(self.channels[channel]))]
        with self.lock:
            def score(source):
                latency, errors, seen, status = self.health.get(source, (1.3, 0, 0, 0))
                if source not in self.health or monotonic() - seen > 180:
                    url = self.channels[channel][source[1]]
                    sample = self.verified.get(hashlib.sha256(url.encode()).hexdigest())
                    if isinstance(sample, dict) and not sample.get("device"):
                        ms = sample.get("ms")
                        if isinstance(ms, int) and ms >= 0:
                            return 0 if source[1] == 0 and ms < 3000 else min(1.25, ms / 1000)
                    return 1.3
                return latency + 3 * errors + (30 if status else 0)
            checks = []
            for source in sorted(choices, key=score)[:1 if warm else 3]:
                if source in self.checking:
                    checks.append(self.checking[source])
                # To‘rtta ishchidan kamida ikkitasi faol kanal uchun qoladi.
                elif (not warm or len(self.warming) < 2) and len(self.checking) < 6 and (
                        source not in self.health or
                        monotonic() - self.health[source][2] > (12 if warm else 40)):
                    job = self.probes.submit(self.probe, source)
                    if warm:
                        self.warming.add(source)
                    self.checking[source] = job
                    checks.append(job)
        # Fon so‘rovi natijani pleyerga qaytaradi. Faol kanal tekshiruvni
        # uzoq kutmaydi va davom etayotgan yuklamani read() orqali bo‘lishadi.
        if checks:
            wait(checks, timeout=1.8 if warm else .14, return_when=FIRST_COMPLETED)
        with self.lock:
            ranked = sorted(choices, key=score)
            # Band yoki kechikkan tekshiruvni tayyor natija deb keshlamaymiz.
            if warm and not any(s in self.health and monotonic() - self.health[s][2] < 15
                                for s in choices):
                return Reply(b"{}", "application/json", 202)
            unavailable = [s[1] for s in choices if s in self.health and
                           self.health[s][3] in (401, 403, 404, 410, 451, 526) and
                           monotonic() - self.health[s][2] < 90]
            return Reply(json.dumps({"order": [s[1] for s in ranked],
                                     "unavailable": unavailable}).encode(), "application/json")

    def handle(self, path, span=""):
        if span and not re.fullmatch(r"bytes=\d{1,15}-\d{0,15}", span):
            raise Failure(416)
        match = re.fullmatch(r"/media/(plan|warm|live)/(\d{1,15})(?:/(\d{1,3})/index\.m3u8)?", path)
        if match:
            action, index, part = match.groups()
            channel = int(index)
            if channel not in self.channels:
                raise Failure(404)
            if action != "live":
                if part is not None:
                    raise Failure(404)
                return self.plan(channel, action == "warm")
            if part is None or int(part) >= len(self.channels[channel]):
                raise Failure(404)
            return self.read((channel, int(part)), self.channels[channel][int(part)])
        match = re.fullmatch(r"/media/item/([a-f0-9]{24})\.(?:m3u8|bin)", path)
        with self.lock:
            target = self.targets.get(match[1]) if match else None
        if not target:
            raise Failure(404)
        return self.read(*target, span=span)
