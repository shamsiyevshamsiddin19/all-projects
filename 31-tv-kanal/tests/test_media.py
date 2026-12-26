"""Mahalliy uzatgich sinovlari tashqi internetga chiqmaydi."""
import json
import re
import socket
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from media import Relay, Reply, Failure, catalog, public_connection

LIST = """#EXTM3U
#EXTINF:-1,A
#EXTBACKUP:https://second.example/live
https://first.example/live
#EXTINF:-1,B
https://third.example/live
"""
MASTER = b'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=320000\nsmall/index.m3u8\n'
BODY = b'#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:3,\nclip.ts?sid=7\n'


class MediaTests(unittest.TestCase):
    def setUp(self):
        self.calls = []

        def origin(url, playlist, span):
            self.calls.append((url, span))
            if not playlist:
                return Reply(b'123456', 'video/mp2t'), url
            if url.endswith('/live'):
                return Reply(MASTER), 'https://cdn.example/tv/master.m3u8'
            return Reply(BODY), url

        self.server = Relay(LIST, origin)
        self.addCleanup(self.server.close)

    def test_nested_links_and_range(self):
        m = self.server.handle('/media/live/0/0/index.m3u8')
        self.assertNotIn(b'cdn.example', m.body)
        link = m.body.decode().splitlines()[-1]
        child = self.server.handle(link)
        self.assertEqual(self.calls[-1][0], 'https://cdn.example/tv/small/index.m3u8')
        init, clip = re.findall(r'/media/item/\w+\.bin', child.body.decode())
        self.assertNotEqual(init, clip)
        self.server.handle(clip, 'bytes=0-5')
        self.assertEqual(self.calls[-1], ('https://cdn.example/tv/small/clip.ts?sid=7', 'bytes=0-5'))
        self.server.handle(clip, 'bytes=0-5')
        self.assertEqual(len(self.calls), 3)
        self.server.handle(clip, 'bytes=6-11')
        self.assertEqual(len(self.calls), 4)

    def test_no_arbitrary_target(self):
        for path in ['/media/item/abc.bin', '/media/live/2/0/index.m3u8',
                     '/media/live/1/3/index.m3u8', '/media/plan/7', '/media/https://example.org']:
            with self.assertRaises(Failure):
                self.server.handle(path)
        with self.assertRaises(Failure):
            self.server.handle('/media/live/0/0/index.m3u8', 'bytes=1-2,3-4')
        self.assertFalse(self.calls)

    def test_only_public_hosts(self):
        for ip in ['127.0.0.1', '10.8.0.2', '169.254.169.254', '::1', '::ffff:127.0.0.1']:
            with patch('socket.getaddrinfo', return_value=[(socket.AF_INET, 1, 6, '', (ip, 80))]):
                with self.assertRaises(Failure):
                    public_connection(('cdn.example', 80), 1)

    def test_restricted_playlists(self):
        for token, code in [(b'#EXT-X-KEY:METHOD=AES-128,URI="key"', 415),
                            (b'https://vendor.example/blocked/list.m3u8', 451),
                            (b'http://zabava-block-cdn.example/a.ts', 451),
                            (b'file:///etc/hosts', 415)]:
            with self.assertRaises(Failure) as error:
                self.server.rewrite((0, 0), 'https://a.example/live', BODY + token)
            self.assertEqual(error.exception.status, code)

    def test_plan_and_warmup(self):
        self.server.record((0, 0), 0.01, 503)
        self.server.record((0, 1), 0.44, 0)
        self.assertEqual(json.loads(self.server.plan(0).body)['order'], [1, 0])
        self.assertEqual(catalog(LIST)[1], ('https://third.example/live',))
        self.server.plan(1, True)
        self.server.probes.shutdown(wait=True)
        self.assertEqual(self.calls, [('https://third.example/live', '')])
        self.server.handle('/media/live/1/0/index.m3u8')
        self.assertEqual(len(self.calls), 1)

    def test_simultaneous_loads_share_cache(self):
        original = self.server.fetch
        release = threading.Event()

        def delayed(*args):
            release.wait(2)
            return original(*args)

        self.server.fetch = delayed
        with ThreadPoolExecutor(4) as pool:
            jobs = [pool.submit(self.server.handle, '/media/live/0/0/index.m3u8') for _ in range(4)]
            release.set()
            self.assertEqual(len({job.result().body for job in jobs}), 1)
        self.assertEqual(len(self.calls), 1)

    def test_cache_limit(self):
        self.server.budget = 9
        for index in range(10):
            self.server.read((0, 0), f'https://a.example/{index}', False)
        self.assertLessEqual(self.server.size, 9)
        self.assertEqual(len(self.server.cache), 1)

    def test_blocked_source_is_not_preferred(self):
        self.server.record((0, 0), .1, 451)
        self.server.record((0, 1), .8, 0)
        reply = json.loads(self.server.handle('/media/plan/0').body)
        self.assertEqual(reply, {"order": [1, 0], "unavailable": [0]})

    def test_certificate_failure_is_distinct(self):
        import ssl
        def expired(*args):
            raise ssl.SSLCertVerificationError("expired")
        self.server.fetch = expired
        with self.assertRaises(Failure) as failed:
            self.server.handle('/media/live/0/0/index.m3u8')
        self.assertEqual(failed.exception.status, 526)

    def test_warm_returns_current_ranking_without_segments(self):
        def blocked(url, playlist, span):
            self.assertTrue(playlist)
            self.calls.append(url)
            raise Failure(403)

        self.server.fetch = blocked
        result = json.loads(self.server.handle('/media/warm/0').body)
        self.assertEqual(result, {"order": [1, 0], "unavailable": [0]})
        self.assertEqual(self.calls, ['https://first.example/live'])
        self.assertFalse(self.server.warming)

    def test_warm_limit_leaves_room_for_foreground(self):
        release = threading.Event()
        started = [threading.Event(), threading.Event()]
        original = self.server.fetch

        def delayed(url, *args):
            if url in ('https://first.example/live', 'https://third.example/live'):
                started[int('third' in url)].set()
                release.wait(3)
            return original(url, *args)

        self.server.install({2: ('https://fourth.example/live',)})
        self.server.fetch = delayed
        with ThreadPoolExecutor(2) as pool:
            jobs = [pool.submit(self.server.plan, i, True) for i in range(2)]
            try:
                for event in started:
                    self.assertTrue(event.wait(1))
                self.assertEqual(self.server.plan(2, True).status, 202)
                self.assertNotIn((2, 0), self.server.checking)
                self.assertFalse(self.calls)
                self.server.plan(2)
                self.assertEqual(self.calls, [('https://fourth.example/live', '')])
            finally:
                release.set()
            for job in jobs:
                job.result()
        self.assertFalse(self.server.warming)

    def test_warm_prefers_verified_backup_and_live_error_takes_priority(self):
        import hashlib
        key = hashlib.sha256(b'https://second.example/live').hexdigest()
        self.server.verified = {key: {"ms": 120}}
        self.server.plan(0, True)
        self.assertEqual(self.calls, [('https://second.example/live', '')])
        self.server.record((0, 1), .1, 404)
        self.assertEqual(json.loads(self.server.plan(0, True).body)['order'][0], 0)
