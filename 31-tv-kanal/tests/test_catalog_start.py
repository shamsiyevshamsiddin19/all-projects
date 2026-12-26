import gzip
from types import SimpleNamespace
import unittest

from media import catalog
from server import encoded_catalog


class StartTests(unittest.TestCase):
    def test_preview_keeps_whole_rows_backups_and_original_indices(self):
        raw = "#EXTM3U\n" + "".join(
            f'#EXTINF:-1 tvg-relay="{9000000+i}",Kanal {i}\n'
            f'#EXTBACKUP:https://example.org/{i}/other.m3u8\n'
            f'https://example.org/{i}/live.m3u8\n' for i in range(9023))
        library = SimpleNamespace(snapshot=(raw.encode(), 122))
        start, updated, count = encoded_catalog(library, True)
        self.assertEqual((updated, count), (122, 9023))
        self.assertEqual(catalog(gzip.decompress(start).decode()), catalog(raw)[:32])
        self.assertEqual(gzip.decompress(encoded_catalog(library)[0]), raw.encode())
        self.assertIs(encoded_catalog(library, True)[0], start)
        self.assertLess(len(start), 4096)
        library.snapshot = (b"#EXTM3U\n#EXTINF:-1,Test\nhttps://example.org/now.m3u8\n", 123)
        self.assertEqual(encoded_catalog(library, True)[1:], (123, 1))
        self.assertEqual(gzip.decompress(encoded_catalog(library)[0]), library.snapshot[0])

    def test_short_catalog_and_headers(self):
        for count in (1, 31, 32, 33, 741):
            raw = b"#EXTM3U\n" + (b"#EXTINF:-1,TV\nhttps://example.org/feed.m3u8\n" * count)
            model = SimpleNamespace(snapshot=(raw, 1))
            first, _, total = encoded_catalog(model, True)
            self.assertEqual(total, count)
            self.assertEqual(len(catalog(gzip.decompress(first).decode())), min(count, 32))
