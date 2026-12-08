"""Server terminalida Instagram sessiyasini yaratish yoki yangilash."""

import argparse
import json
import logging
from getpass import getpass
from pathlib import Path
from tempfile import NamedTemporaryFile

from instagrapi import Client
from instagrapi.exceptions import ChallengeError, TwoFactorRequired


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("session_file", type=Path)
    args = parser.parse_args()
    path = args.session_file
    if not path.is_absolute() or not path.parent.is_dir():
        parser.error("Mavjud, yopiq katalogdagi mutlaq fayl yo‘lini bering.")

    username = input("Instagram foydalanuvchi nomi: ").strip().removeprefix("@")
    password = getpass("Instagram paroli: ")
    if not username or not password:
        parser.error("Foydalanuvchi nomi va parolni kiriting.")
    logger = logging.getLogger("yordamchi.instagram_login")
    logger.disabled = True
    client = Client(logger=logger, with_challenge_flow=False)
    try:
        if path.is_file():
            with path.open(encoding="utf-8") as source:
                saved = json.load(source)
            if saved.get("manage_username", "").lower() == username.lower():
                client.set_settings(saved)
        try:
            client.login(username, password, relogin=bool(client.user_id))
        except TwoFactorRequired:
            code = getpass("Instagram ikki bosqichli tasdiqlash kodi: ").strip()
            client.login(username, password, verification_code=code)
        account = client.account_info()
    except ChallengeError:
        parser.exit(1, "Instagram ilovasidagi tasdiqlashni yakunlab, buyruqni takrorlang.\n")
    except Exception as exc:
        parser.exit(1, f"Instagram sessiyasini ochib bo‘lmadi ({type(exc).__name__}).\n")

    saved = client.get_settings()
    saved["manage_username"] = account.username
    # Vaqtinchalik fayl 0600 huquqi bilan yaratiladi. Almashtirish atomik.
    with NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False) as output:
        temporary = Path(output.name)
        try:
            json.dump(saved, output)
            output.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    print(f"@{account.username} uchun sessiya saqlandi.")


if __name__ == "__main__":
    main()
