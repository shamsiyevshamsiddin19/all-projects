"""Manage formalarini Instagram bilan aloqa qilmasdan tekshiradi."""

import base64
import io
import json
import subprocess
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from httpx import ASGITransport, AsyncClient
from imageio_ffmpeg import get_ffmpeg_exe
from itsdangerous import TimestampSigner
from PIL import Image

from app import idempotency, security
from app.config import settings
from app.handlers import instagram_userbot
from app.main import app

pytest.importorskip("instagrapi")
from instagrapi.exceptions import BadPassword, ClientNeedsUpgradeError, TwoFactorRequired

pytestmark = pytest.mark.anyio

_STATUS = "/api?action=instagram_userbot_status"
_ACTION = "/api?action=instagram_userbot_action"
_CONNECT = "/api?action=instagram_userbot_connect"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(monkeypatch, tmp_path):
    session_file = tmp_path / "session.json"
    session_file.write_text(json.dumps({
        "authorization_data": {"sessionid": "test-only"},
        "manage_username": "test_account",
    }))
    session_file.chmod(0o600)
    monkeypatch.setattr(settings, "INSTAGRAM_USERBOT_SESSION_FILE", str(session_file))
    monkeypatch.setattr(security, "check_request_rate", lambda request: None)

    responses = {}

    def finish(key, response):
        responses[key] = response

    monkeypatch.setattr(idempotency, "begin", lambda key, owner, action: responses.get(key))
    monkeypatch.setattr(idempotency, "finish", finish)
    monkeypatch.setattr(idempotency, "release", lambda key: None)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as http:
        yield http


def _login(client, email):
    session = base64.b64encode(json.dumps({"doktor_id": 1, "doktor_email": email}).encode())
    client.cookies.clear()
    client.cookies.set(settings.SESSION_COOKIE, TimestampSigner(settings.SESSION_SECRET).sign(session).decode())


async def _execute(client, key="test-request", **fields):
    return await client.post(_ACTION, headers={"X-Idempotency-Key": key},
                       files={name: (None, value) for name, value in fields.items()})


async def test_status_and_actions_require_admin(client, monkeypatch):
    upstream = Mock()
    monkeypatch.setattr(instagram_userbot, "_client", upstream)
    assert (await client.get(_STATUS)).status_code == 401
    _login(client, "other@example.com")
    assert (await client.get(_STATUS)).status_code == 403
    assert (await _execute(client, operation="like", target="ignored")).status_code == 403
    _login(client, "admin@example.com")
    response = await client.get(_STATUS)
    assert response.json()["username"] == "test_account"
    assert response.headers["cache-control"] == "no-store"
    assert (await client.post(_ACTION, json={"operation": "like"})).status_code == 422
    upstream.assert_not_called()


async def test_missing_session_file_stays_unconfigured(client, monkeypatch, tmp_path):
    _login(client, "admin@example.com")
    monkeypatch.setattr(settings, "INSTAGRAM_USERBOT_SESSION_FILE", str(tmp_path / "not-connected.json"))
    response = await client.get(_STATUS)
    assert response.status_code == 200
    assert response.json()["configured"] is False
    assert response.json()["login_available"] is True
    assert (await _execute(client, operation="dm", target="@test", message="Salom")).status_code == 422


async def _connect(client, **fields):
    return await client.post(_CONNECT, headers={"X-Idempotency-Key": "test-login"},
                             files={name: (None, value) for name, value in fields.items()})


async def test_connect_requires_admin_and_request_key(client, monkeypatch):
    authenticate = Mock()
    monkeypatch.setattr(instagram_userbot, "authenticate", authenticate)
    _login(client, "other@example.com")
    assert (await _connect(client, username="test", password="secret")).status_code == 403
    _login(client, "admin@example.com")
    assert (await client.post(_CONNECT, files={"password": (None, "secret")})).status_code == 422
    authenticate.assert_not_called()


async def test_two_factor_then_connected(client, monkeypatch, tmp_path):
    _login(client, "admin@example.com")
    destination = tmp_path / "new-session.json"
    monkeypatch.setattr(settings, "INSTAGRAM_USERBOT_SESSION_FILE", str(destination))
    authenticate = Mock(side_effect=[TwoFactorRequired(), "test"])
    monkeypatch.setattr(instagram_userbot, "authenticate", authenticate)
    first = await _connect(client, username="@test", password="secret")
    assert first.json()["verification_required"] is True
    assert first.headers["cache-control"] == "no-store"
    second = await _connect(client, username="@test", password="secret", code="123456")
    assert second.json()["connected"] is True
    authenticate.assert_called_with(destination, "test", "secret", "123456", {})


async def test_sdk_error_details_are_never_returned_or_logged(client, monkeypatch, caplog):
    _login(client, "admin@example.com")
    authenticate = Mock(side_effect=BadPassword("sensitive-upstream-details"))
    monkeypatch.setattr(instagram_userbot, "authenticate", authenticate)
    response = await _connect(client, username="test", password="secret")
    assert response.status_code == 422
    assert response.headers["cache-control"] == "no-store"
    assert "sensitive-upstream-details" not in response.text + caplog.text


async def test_instagram_client_version_rejection_has_specific_feedback(client, monkeypatch, caplog):
    _login(client, "admin@example.com")
    authenticate = Mock(side_effect=ClientNeedsUpgradeError("private-upstream-details"))
    monkeypatch.setattr(instagram_userbot, "authenticate", authenticate)
    response = await _connect(client, username="test", password="secret")
    assert response.status_code == 502
    assert "joriy versiyasida" in response.json()["error"]
    assert "ClientNeedsUpgradeError" in caplog.text
    assert "private-upstream-details" not in response.text + caplog.text


async def test_dm_is_not_repeated_when_delivery_is_uncertain(client, monkeypatch):
    _login(client, "admin@example.com")
    upstream = Mock()
    upstream.user_info_by_username_v1.return_value = SimpleNamespace(pk="123")
    upstream.direct_send.side_effect = TimeoutError()
    monkeypatch.setattr(instagram_userbot, "_client", lambda saved: upstream)

    for _ in range(2):
        response = await _execute(client, operation="dm", target="@recipient", message="Salom")
        assert response.status_code == 502
        assert response.headers["cache-control"] == "no-store"
    upstream.direct_send.assert_called_once_with("Salom", user_ids=["123"])


async def test_story_fetch_and_seen_use_the_resolved_id(client, monkeypatch):
    _login(client, "admin@example.com")
    upstream = Mock()
    upstream.user_info_by_username_v1.return_value = SimpleNamespace(pk="123")
    upstream.story_info_v1.return_value = SimpleNamespace(
        thumbnail_url="https://scontent.cdninstagram.com/story.jpg", video_url=None,
    )
    monkeypatch.setattr(instagram_userbot, "_client", lambda saved: upstream)

    response = await _execute(client, operation="story", target="https://www.instagram.com/stories/test/456/?igsh=test")
    assert response.json()["story_url"] == upstream.story_info_v1.return_value.thumbnail_url
    upstream.story_info_v1.assert_called_once_with("456_123")
    upstream.story_seen.assert_called_once_with(["456_123"])


async def test_non_instagram_link_is_rejected(client, monkeypatch):
    _login(client, "admin@example.com")
    upstream = Mock()
    monkeypatch.setattr(instagram_userbot, "_client", lambda saved: upstream)

    response = await _execute(client, operation="like", target="https://instagram.com@other.example/p/test/")
    assert response.status_code == 422
    upstream.media_like.assert_not_called()


async def test_like_and_follow_dispatch(client, monkeypatch):
    _login(client, "admin@example.com")
    upstream = Mock()
    upstream.media_pk_from_code.return_value = "456"
    upstream.user_info_by_username_v1.return_value = SimpleNamespace(pk="123")
    upstream.user_follow.return_value = False
    upstream.user_friendship_v1.return_value = SimpleNamespace(following=False, outgoing_request=True)
    monkeypatch.setattr(instagram_userbot, "_client", lambda saved: upstream)

    assert (await _execute(client, "like", operation="like", target="https://www.instagram.com/reel/code/")).status_code == 200
    assert (await _execute(client, "follow", operation="follow", target="@test")).status_code == 200
    upstream.media_pk_from_code.assert_called_once_with("code")
    upstream.media_like.assert_called_once_with("456")
    upstream.user_follow.assert_called_once_with("123")


async def test_action_rejects_account_changed_since_confirmation(client, monkeypatch):
    _login(client, "admin@example.com")
    upstream = Mock()
    upstream.user_info_by_username_v1.return_value = SimpleNamespace(pk="123")
    connect_client = Mock(return_value=upstream)
    monkeypatch.setattr(instagram_userbot, "_client", connect_client)

    stale = await _execute(
        client, operation="dm", target="@recipient", message="Salom", expected_username="old_account",
    )
    assert stale.status_code == 409
    connect_client.assert_not_called()

    confirmed = await _execute(
        client, operation="dm", target="@recipient", message="Salom", expected_username="TEST_ACCOUNT",
    )
    assert confirmed.status_code == 200
    upstream.direct_send.assert_called_once_with("Salom", user_ids=["123"])


async def test_jpeg_publish_uses_and_removes_private_temp_file(client, monkeypatch):
    _login(client, "admin@example.com")
    upstream = Mock()

    def upload(path, caption):
        assert path.is_file()
        assert caption == "Yangi post"
        return SimpleNamespace(code="My_Post")

    upstream.photo_upload.side_effect = upload
    monkeypatch.setattr(instagram_userbot, "_client", lambda saved: upstream)
    image = io.BytesIO()
    Image.new("RGB", (8, 8)).save(image, format="JPEG")

    response = await client.post(
        _ACTION, headers={"X-Idempotency-Key": "test-publish"},
        data={"operation": "publish", "message": "Yangi post"},
        files={"file": ("photo.jpg", image.getvalue(), "image/jpeg")},
    )
    assert response.json()["post_url"] == "https://www.instagram.com/p/My_Post/"
    assert not upstream.photo_upload.call_args.args[0].exists()


async def test_mp4_publish_provides_a_thumbnail(client, monkeypatch, tmp_path):
    _login(client, "admin@example.com")
    upstream = Mock()

    def upload(path, caption, thumbnail):
        assert path.is_file()
        with Image.open(thumbnail) as image:
            assert image.format == "JPEG"
        return SimpleNamespace(code="Video_Post")

    upstream.video_upload.side_effect = upload
    monkeypatch.setattr(instagram_userbot, "_client", lambda saved: upstream)
    video = tmp_path / "clip.mp4"
    subprocess.run([
        get_ffmpeg_exe(), "-v", "error", "-f", "lavfi", "-i", "color=size=32x32",
        "-frames:v", "1", str(video),
    ], check=True, timeout=15)
    response = await client.post(
        _ACTION, headers={"X-Idempotency-Key": "test-video"},
        data={"operation": "publish"},
        files={"file": ("clip.mp4", video.read_bytes(), "video/mp4")},
    )

    assert response.json()["post_url"] == "https://www.instagram.com/p/Video_Post/"
    assert not upstream.video_upload.call_args.kwargs["thumbnail"].exists()
