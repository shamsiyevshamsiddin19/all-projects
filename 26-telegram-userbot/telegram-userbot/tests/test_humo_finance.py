import asyncio
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from plugins import humo_finance


class HumoSyncTests(unittest.IsolatedAsyncioTestCase):
    async def test_failed_receipt_is_retried_and_restart_resumes_after_success(self):
        receipt = SimpleNamespace(id=42, out=False, raw_text="receipt", date=datetime.now(timezone.utc))
        attempts = []

        class Client:
            async def get_input_entity(self, name):
                return name

            async def iter_messages(self, peer, **kwargs):
                if kwargs.get("min_id", 0) < receipt.id:
                    yield receipt

        class Wake:
            def clear(self):
                pass

            async def wait(self):
                raise asyncio.CancelledError()

        def submit(message, token):
            attempts.append(message.id)
            if len(attempts) == 1:
                raise OSError("connection interrupted")
            return 1

        async def retry_delay(seconds):
            self.assertFalse(cursor.exists())

        with tempfile.TemporaryDirectory() as directory:
            cursor = Path(directory) / "cursor"
            with patch.object(humo_finance, "CURSOR", cursor), patch.object(humo_finance, "post_message", submit), patch.object(asyncio, "sleep", retry_delay):
                for _ in range(2):
                    with self.assertRaises(asyncio.CancelledError):
                        await humo_finance.synchronize(Client(), "test", Wake())
                self.assertEqual(attempts, [42, 42])
                self.assertEqual(cursor.read_text(), "42")
