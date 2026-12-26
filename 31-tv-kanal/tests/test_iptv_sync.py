"""Katalog sinovlari tashqi xizmatlarga ulanmaydi."""

import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from iptv_sync import INTERVAL, RETRY, Library, collect, merge
from media import Relay, catalog

BASE = """#EXTM3U
#EXTINF:-0 tvg-country="UZ" tvg-id="A.uz@SD",A
#EXTBACKUP:https://example.org/old.m3u8
https://example.org/main.m3u8
#EXTINF:-1 tvg-country="RU",Первый
https://example.org/first.m3u8
"""


def dataset():
    def channel(key, title):
        return {"id": key, "country": key[-2:].upper(), "name": title, "alt_names": [],
                "closed": None, "is_nsfw": False, "categories": ["news"]}

    def stream(key, path, feed="HD"):
        return {"channel": key, "feed": feed, "url": "https://example.org/" + path + ".m3u8",
                "labels": [], "user_agent": None, "referrer": None}

    return {
        "channels": [channel("A.uz", "A"), channel("One.ru", "Первый")],
        "logos": [{"channel": "A.uz", "url": "https://i.imgur.com/a.png", "in_use": True}],
        "streams": [stream("A.uz", "old"), stream("A.uz", "new"), stream("A.uz", "new"),
                    stream("One.ru", "one"), stream("One.ru", "shift", "Plus2"),
                    dict(stream("One.ru", "region"), labels=["Geo-blocked"]),
                    dict(stream("A.uz", "private"), referrer="example.org")],
    }


class CatalogTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "snapshot.json"
        self.rows = collect(dataset().__getitem__)
        self.relay = Relay(BASE)
        self.addCleanup(self.relay.close)
        self.library = Library(BASE, self.path, self.relay)

    def test_merge_preserves_original_order_and_all_backups(self):
        result, routes = merge(BASE, self.rows)
        entries = catalog(result)
        self.assertEqual(entries[0], catalog(BASE)[0] + ("https://example.org/new.m3u8",))
        self.assertEqual(len(entries), 3)
        self.assertEqual(len(routes), 3)
        self.assertEqual(entries[1][0], catalog(BASE)[1][0])
        self.assertIn("Первый +2", result)
        self.assertIn('tvg-logo="https://i.imgur.com/a.png"', result)
        self.assertNotIn("private.m3u8", result)
        self.assertNotIn("region.m3u8", result)
        self.assertEqual(merge(BASE, self.rows), (result, routes))

    def test_recovery_and_old_relay_ids(self):
        self.library.publish(self.rows, 111)
        previous = self.library.snapshot
        saved = self.path.read_bytes()
        key = int(re.search(rb'tvg-relay="(\d+)"', previous[0])[1])
        with self.assertRaises(ValueError):
            self.library.publish([], 112)
        self.assertEqual(self.path.read_bytes(), saved)
        self.assertEqual(Library(BASE, self.path, self.relay).snapshot, previous)
        self.assertNotIn("main.m3u8", saved.decode())
        replacement = json.loads(saved)["rows"]
        replacement[0]["urls"] = ["https://example.org/change.m3u8"]
        self.library.publish(replacement, 114)
        self.assertEqual(self.relay.channels[key][-1], "https://example.org/new.m3u8")
        self.assertEqual(self.relay.channels[0], catalog(BASE)[0])

    def test_interval_and_retry(self):
        stop = Mock()
        stop.wait.side_effect = [False, False, True]
        with patch("iptv_sync.collect", side_effect=[self.rows, TimeoutError()]):
            self.library.run(stop)
        self.assertEqual([c.args[0] for c in stop.wait.call_args_list], [0, INTERVAL, RETRY])
        self.assertTrue(self.library.snapshot[1])
        self.assertEqual(len(catalog(self.library.snapshot[0].decode())), 3)

    def test_partial_api_and_corrupt_cache(self):
        api = dataset()
        api["channels"].pop()
        with self.assertRaises(ValueError):
            collect(api.__getitem__)
        self.path.write_text("{")
        self.assertEqual(Library(BASE, self.path, self.relay).snapshot, (BASE.encode(), 0))

    def test_verified_sources_follow_urls_without_reordering_or_exposing_api(self):
        import hashlib
        def token(url):
            return hashlib.sha256(url.encode()).hexdigest()

        a, b = catalog(BASE)[0]
        scores = {token(b): {"ms": 200, "device": True}, token(a): {"ms": 4100},
                  token("https://example.org/new.m3u8"): {"ms": 1, "device": True}}
        self.path.with_name("verified.json").write_text(json.dumps(scores))
        lib = Library(BASE, self.path, self.relay)
        lib.publish(self.rows, 120)
        updated = lib.snapshot[0].decode()
        self.assertEqual(catalog(updated), catalog(merge(BASE, self.rows)[0]))
        self.assertIn('tvg-order="1,0"', updated)
        self.assertIn('tvg-device="1"', updated)
        self.assertNotIn('tvg-device="2"', updated)
        self.assertNotIn(token(a), updated)
        self.assertEqual(Library(BASE, self.path, self.relay).snapshot, lib.snapshot)

    def test_stale_url_and_insecure_direct_link_are_ignored(self):
        import hashlib
        from iptv_sync import verified_sources
        old = "http://example.org/old.m3u8"
        entry = "#EXTINF:-1,T\n" + old + "\n"
        key = hashlib.sha256(old.encode()).hexdigest()
        self.assertEqual(verified_sources(entry, {key: {"ms": 9, "device": True}}), entry)
        other = entry.replace("old", "other")
        self.assertEqual(verified_sources(other, {key: {"ms": 9}}), other)

    def test_worldwide_sources_keep_ids_and_exclude_restricted_feeds(self):
        info = dataset()
        for code in ("US", "IN", "TR", "KZ", "DE"):
            key = "World." + code.lower()
            info["channels"].append(dict(info["channels"][0], id=key, country=code, name="World"))
            for label in ([], ["Geo-blocked"]):
                suffix = "-restricted" if label else ""
                info["streams"].append(dict(info["streams"][0], channel=key, labels=label,
                                            url=f"https://example.org/{code}{suffix}.m3u8"))
        rows = collect(info.__getitem__)
        playlist, routes = merge(BASE, rows)
        self.assertEqual(catalog(playlist)[:3], catalog(merge(BASE, self.rows)[0]))
        self.assertEqual(playlist.count('group-title="Jahon"'), 5)
        self.assertNotIn("restricted", playlist)
        self.assertEqual(len(routes), 8)

    def test_restricted_metadata_is_exclusive_and_not_merged_by_name(self):
        data = dataset()
        for code, nsfw, labels in [('Alt.us', True, ['movies']), ('Restricted.ru', False, ['movies', 'xxx']),
                                   ('Series.de', False, ['general', 'series'])]:
            data['channels'].append(dict(data['channels'][0], id=code, name='A', country=code[-2:].upper(),
                                         is_nsfw=nsfw, categories=labels))
            data['streams'].append(dict(data['streams'][0], channel=code,
                                        url=f'https://example.org/{code}.m3u8'))
        rows = collect(data.__getitem__)
        self.library.publish(rows, 123)
        ordinary = self.library.snapshot[0].decode()
        separate = self.library.restricted.decode()
        self.assertEqual(len(catalog(separate)), 2)
        self.assertNotIn('tvg-category="adult"', ordinary)
        self.assertIn('tvg-category="series"', ordinary)
        self.assertEqual(separate.count('tvg-category="adult"'), 2)
        self.assertEqual(separate.count('tvg-relay="'), 2)
        for urls in catalog(separate):
            self.assertNotIn(urls[0], ordinary)
        self.assertEqual(Library(BASE, self.path, self.relay).restricted, self.library.restricted)
