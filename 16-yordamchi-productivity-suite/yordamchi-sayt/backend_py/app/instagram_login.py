"""Shaxsiy Instagram sessiyasini tekshirish va atomik saqlash."""

from __future__ import annotations

import argparse
import json
import logging
from getpass import getpass
from pathlib import Path
from tempfile import NamedTemporaryFile


def authenticate(path: Path, username: str, password: str, code: str = "", saved: dict | None = None) -> str:
    from instagrapi import Client
    from instagrapi.exceptions import BadCredentials

    logger = logging.getLogger("yordamchi.instagram_sdk")
    logger.disabled = True
    client = Client(logger=logger, with_challenge_flow=False)
    client.private_request_logger = logger
    client.public_request_logger = logger
    if saved and saved.get("manage_username", "").lower() == username.lower():
        client.set_settings(saved)
    client.set_retry_config(request_timeout=10, public_request_retries_count=0, session_retry_total=0)
    client.set_tls_verify(True)
    if not client.login(username, password, relogin=bool(client.user_id), verification_code=code):
        raise BadCredentials()
    account = client.account_info()
    if not client.user_id or not client.sessionid or account.username.lower() != username.lower():
        raise BadCredentials()

    state = client.get_settings()
    state["manage_username"] = account.username
    # Ushbu faylga parol va tasdiqlash kodi yozilmaydi.
    with NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False) as output:
        temporary = Path(output.name)
        try:
            json.dump(state, output)
            output.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    return account.username


def main() -> None:
    from instagrapi.exceptions import ChallengeError, TwoFactorRequired

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("session_file", type=Path)
    path = parser.parse_args().session_file
    if not path.is_absolute() or not path.parent.is_dir():
        parser.error("Mavjud, yopiq katalogdagi mutlaq fayl yo‘lini bering.")

    username = input("Instagram foydalanuvchi nomi: ").strip().removeprefix("@")
    password = getpass("Instagram paroli: ")
    if not username or not password:
        parser.error("Foydalanuvchi nomi va parolni kiriting.")
    try:
        saved = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None
        try:
            account = authenticate(path, username, password, saved=saved)
        except TwoFactorRequired:
            code = getpass("Instagram ikki bosqichli tasdiqlash kodi: ").strip()
            account = authenticate(path, username, password, code, saved)
    except ChallengeError:
        parser.exit(1, "Instagram ilovasidagi tasdiqlashni yakunlab, buyruqni takrorlang.\n")
    except Exception as exc:
        parser.exit(1, f"Instagram sessiyasini ochib bo‘lmadi ({type(exc).__name__}).\n")
    print(f"@{account} uchun sessiya saqlandi.")


if __name__ == "__main__":
    main()
