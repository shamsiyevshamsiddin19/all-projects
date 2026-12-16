"""Meta kontent paneli uchun ruxsat, xavfsiz media va nashr oqimlari."""

import base64
import io
import json
from unittest.mock import AsyncMock
from urllib.parse import urlsplit

import pytest
from httpx import ASGITransport, AsyncClient
from itsdangerous import TimestampSigner
from PIL import Image

from app import idempotency, security
from app.config import settings
from app.errors import ApiError
from app.handlers import instagram_content, instagram_publish
from app.main import app

pytestmark = pytest.mark.anyio
_HEADERS = {"X-Idempotency-Key": "test-request"}
_API = "/api?action=instagram_meta_"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "APP_ROOT", tmp_path)
    monkeypatch.setattr(settings, "INSTAGRAM_ACCOUNT_ID", "123")
    monkeypatch.setattr(settings, "INSTAGRAM_ACCESS_TOKEN", "test-only")
    monkeypatch.setattr(settings, "INSTAGRAM_API_VERSION", "v27.0")
    monkeypatch.setattr(security, "check_request_rate", lambda request: None)
    monkeypatch.setattr(idempotency, "begin", lambda *args: None)
    monkeypatch.setattr(idempotency, "finish", lambda *args: None)
    monkeypatch.setattr(idempotency, "release", lambda *args: None)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://testserver") as http:
        yield http


def _login(client, email="admin@example.com"):
    session = base64.b64encode(json.dumps({"doktor_id": 1, "doktor_email": email}).encode())
    client.cookies.clear()
    client.cookies.set(settings.SESSION_COOKIE, TimestampSigner(settings.SESSION_SECRET).sign(session).decode())


def _jpeg():
    image = io.BytesIO()
    Image.new("RGB", (16, 16)).save(image, "JPEG")
    return image.getvalue()


async def _form(client, action, **fields):
    return await client.post(_API + action, headers=_HEADERS,
                             files={name: (None, value) for name, value in fields.items()})


async def test_only_admin_can_use_studio(client):
    assert (await client.get(_API + "profile")).status_code == 401
    _login(client, "other@example.com")
    assert (await client.get(_API + "library")).status_code == 403
    assert (await _form(client, "publish_finish", job="test")).status_code == 403


async def test_library_returns_cursor_and_derived_ticket_without_leaking_graph_urls(client, monkeypatch):
    _login(client)
    upstream = AsyncMock(return_value={
        "data": [{"id": "456", "caption": "Hello"}],
        "paging": {"cursors": {"after": "YWJj"}, "next": "https://example.test/?access_token=test-only"},
    })
    monkeypatch.setattr(instagram_content, "_graph", upstream)
    response = await client.get(_API + "library")
    data = response.json()
    assert data["after"] == "YWJj"
    assert "access_token" not in response.text
    assert response.headers["cache-control"] == "no-store"
    assert data["items"][0]["ticket"]

    replies = await client.get(_API + "comments&ticket=" + data["items"][0]["ticket"])
    assert replies.status_code == 200
    assert upstream.await_args.args[0] == "456/comments"
    assert (await client.get(_API + "comments&ticket=456")).status_code == 422


async def test_prepared_media_is_served_only_by_signed_url_and_publishes_once(client, monkeypatch):
    _login(client)
    photo = _jpeg()
    upstream = AsyncMock(side_effect=[{"id": "456"}, {"status_code": "FINISHED"}, {"id": "789"}])
    monkeypatch.setattr(instagram_publish, "_graph", upstream)
    request = await client.post(
        _API + "publish_start", headers=_HEADERS, data={"kind": "photo", "caption": "Post"},
        files={"files": ("image.jpg", photo, "image/jpeg")},
    )
    assert request.status_code == 200, request.text
    draft_id = request.json()["job"]["id"]
    asset = urlsplit(upstream.await_args.kwargs["payload"]["image_url"])
    asset_path = asset.path + "?" + asset.query
    client.cookies.clear()
    fetched = await client.get(asset_path)
    assert fetched.content == photo
    assert (await client.head(asset_path)).headers["content-type"] == "image/jpeg"
    assert (await client.get(_API + "asset&ticket=/etc/passwd")).status_code == 404
    _login(client)
    for _ in range(2):
        result = await _form(client, "publish_finish", job=draft_id)
        assert result.json()["job"]["published_id"] == "789"
    assert upstream.await_count == 3
    assert (await client.get(asset_path)).status_code == 404


async def test_uncertain_publication_rechecks_same_container(client, monkeypatch):
    _login(client)
    upstream = AsyncMock(side_effect=[
        {"id": "456"}, {"status_code": "FINISHED"}, ApiError("network", 502), {"status_code": "PUBLISHED"},
    ])
    monkeypatch.setattr(instagram_publish, "_graph", upstream)
    response = await client.post(
        _API + "publish_start", headers=_HEADERS, data={"kind": "photo"},
        files={"files": ("image.jpg", _jpeg(), "image/jpeg")},
    )
    job_id = response.json()["job"]["id"]
    assert (await _form(client, "publish_finish", job=job_id)).json()["job"]["status"] == "uncertain"
    assert (await _form(client, "publish_finish", job=job_id)).json()["job"]["status"] == "published"
    assert sum(call.args[0].endswith("/media_publish") for call in upstream.await_args_list) == 1


async def test_carousel_waits_for_children_and_parent(client, monkeypatch):
    _login(client)
    photo = _jpeg()
    statuses = iter(["IN_PROGRESS", "FINISHED", "FINISHED", "FINISHED", "FINISHED"])
    containers = iter(["456", "457", "458"])

    async def graph(path, **kwargs):
        if path == "123/media":
            return {"id": next(containers)}
        if path == "123/media_publish":
            return {"id": "900"}
        return {"status_code": next(statuses)}

    upstream = AsyncMock(side_effect=graph)
    monkeypatch.setattr(instagram_publish, "_graph", upstream)
    response = await client.post(
        _API + "publish_start", headers=_HEADERS, data={"kind": "carousel"},
        files=[("files", (f"{i}.jpg", photo, "image/jpeg")) for i in range(2)],
    )
    job_id = response.json()["job"]["id"]
    for _ in range(2):
        assert (await _form(client, "publish_finish", job=job_id)).json()["job"]["status"] == "processing"
    result = await _form(client, "publish_finish", job=job_id)
    assert result.json()["job"]["status"] == "published"
    assert any(call.kwargs.get("payload", {}).get("children") == "456,457" for call in upstream.await_args_list)


async def test_profile_period_is_validated_and_passed_to_insights(client, monkeypatch):
    _login(client)
    graph = AsyncMock(return_value={"data": []})
    monkeypatch.setattr(instagram_content, "_graph", graph)
    response = await client.get(_API + "profile&days=999")
    assert response.status_code == 422
    graph.assert_not_awaited()

    response = await client.get(_API + "profile&days=30")
    assert response.status_code == 200
    period = response.json()["period"]
    assert period["until"] - period["since"] == 30 * 86400
    requests = [call.kwargs for call in graph.await_args_list if call.args[0].endswith("/insights")]
    assert len(requests) == 2
    assert all(call["since"] == period["since"] and call["until"] == period["until"] for call in requests)


async def test_post_detail_ref_for_own_media_only(client, monkeypatch):
    upstream = AsyncMock(side_effect=[
        {"data": [{"id": "456", "caption": "Birinchi post"}]},
        {"id": "456", "caption": "To‘liq matn", "like_count": 0},
    ])
    monkeypatch.setattr(instagram_content, "_graph", upstream)
    assert (await client.get(_API + "detail&ref=456")).status_code == 401
    _login(client)
    response = await client.get(_API + "library")
    item = response.json()["items"][0]
    response = await client.get(_API + "detail", params={"action": "instagram_meta_detail", "ref": item["detail_ref"]})
    assert response.status_code == 200
    assert response.json()["item"]["caption"] == "To‘liq matn"
    assert response.json()["item"]["like_count"] == 0
    assert response.json()["is_post"]
    assert upstream.await_args.args[0] == "456"

    assert (await client.get(_API + "detail&ref=" + item["ticket"])).status_code == 422
    wrong_owner = instagram_content._detail_refs().dumps(["999", "456", "media"])
    assert (await client.get(_API + "detail&ref=" + wrong_owner)).status_code == 422
    assert upstream.await_count == 2


async def test_activity_uses_real_series_and_totals(client, monkeypatch):
    graph = AsyncMock(side_effect=[
        {"data": [{"name": "follower_count", "values": [{"value": 0, "end_time": "2026-12-14T08:00:00+0000"}]}]},
        {"data": [{"name": "likes", "total_value": {"value": 4}}]},
    ])
    monkeypatch.setattr(instagram_content, "_graph", graph)
    assert (await client.get(_API + "activity&kind=followers")).status_code == 401
    _login(client)
    assert (await client.get(_API + "activity&kind=unknown")).status_code == 422
    assert (await client.get(_API + "activity&kind=likes&days=999")).status_code == 422
    graph.assert_not_awaited()

    followers = await client.get(_API + "activity&kind=followers&days=14")
    likes = await client.get(_API + "activity&kind=likes")
    assert followers.json()["insights"][0]["values"][0]["value"] == 0
    assert likes.json()["insights"][0]["value"] == 4
    assert followers.headers["cache-control"] == "no-store"
    params = graph.await_args_list[0].kwargs
    assert params["until"] - params["since"] == 14 * 86400
    assert params["metric_type"] == "time_series"
    assert graph.await_args_list[1].kwargs["metric_type"] == "total_value"


async def test_recent_comments_and_private_reply_use_seven_day_window(client, monkeypatch):
    from datetime import datetime, timezone

    _login(client)
    timestamp = datetime.now(timezone.utc).isoformat()
    graph = AsyncMock(side_effect=[
        {"data": [{"id": "789", "text": "Salom", "timestamp": timestamp}]},
        {"timestamp": timestamp},
        {"message_id": "reply"},
    ])
    monkeypatch.setattr(instagram_content, "_graph", graph)
    ticket = instagram_content._grant("media", "456")
    result = await client.get(_API + "comments&ticket=" + ticket)
    item = result.json()["items"][0]
    assert item["private_reply_available"]
    response = await _form(client, "comment_action", operation="private_reply", ticket=item["ticket"], message="Test")
    assert response.json()["done"]


async def test_overview_formulas_history_and_no_missing_zero(client, monkeypatch):
    from datetime import datetime, timezone
    from app.handlers import instagram_analytics as analytics

    async def graph(path, **params):
        if path == "456":
            return {"id": "456", "caption": "Post", "media_type": "IMAGE", "media_product_type": "FEED",
                    "like_count": 14, "comments_count": 2, "timestamp": "2026-12-10T10:00:00Z"}
        if path == "123":
            return {"id": "123", "username": "owner"}
        data = {"reach": 212, "views": 654, "saved": 0, "shares": 0, "follows": 0}
        return {"data": [{"name": name, "values": [{"value": data[name]}]}
                         for name in params["metric"].split(",") if name in data]}

    saved = []
    monkeypatch.setattr(analytics, "_overview_cache", {})
    monkeypatch.setattr(analytics, "_graph", graph)
    monkeypatch.setattr(instagram_content, "_graph", graph)
    monkeypatch.setattr(analytics, "_save", lambda *args: saved.append(args))
    monkeypatch.setattr(analytics.db, "fetch_one", lambda *args: None)
    monkeypatch.setattr(analytics, "_history", lambda *args: [
        {"fetched_at": datetime.now(timezone.utc), "metrics": {"reach": 212}}
    ])
    ref = instagram_content._detail_refs().dumps(["123", "456", "media"])
    query = "&ref=" + ref
    assert (await client.get(_API + "post_overview" + query)).status_code == 401
    _login(client)
    result = await client.get(_API + "post_overview" + query)
    assert result.status_code == 200, result.text
    data = result.json()
    assert data["metrics"]["saved"] == 0
    assert data["metrics"]["profile_visits"] is None
    assert data["derived"]["engagement"] == 16
    assert data["derived"]["engagement_rate"] == 7.55
    assert data["derived"]["views_per_reached"] == 3.08
    assert data["derived"]["profile_conversion"] is None
    await client.get(_API + "post_overview" + query)
    assert len(saved) == 1
    await client.get(_API + "post_overview" + query + "&refresh=1")
    assert len(saved) == 2
    result = await client.get(_API + "post_history" + query)
    assert result.json()["snapshots"][0]["metrics"] == {"reach": 212, "engagement": None}
    result = await client.get(_API + "post_xlsx" + query)
    assert result.status_code == 200 and result.content.startswith(b"PK")
    import zipfile
    with zipfile.ZipFile(io.BytesIO(result.content)) as workbook:
        assert b"Kuzatuvlar" in workbook.read("xl/workbook.xml")
        assert b"212" in workbook.read("xl/worksheets/sheet2.xml")


async def test_empty_comment_page_can_advance_to_comment(client, monkeypatch):
    graph = AsyncMock(side_effect=[
        {"data": [], "paging": {"cursors": {"after": "YWJj"}, "next": "https://example.test/?token=hidden"}},
        {"data": [{"id": "789", "text": "Izoh"}]},
    ])
    monkeypatch.setattr(instagram_content, "_graph", graph)
    _login(client)
    ticket = instagram_content._grant("media", "456")
    response = await client.get(_API + "comments&ticket=" + ticket)
    assert response.status_code == 200
    assert response.json()["items"][0]["id"] == "789"
    assert graph.await_args.kwargs["after"] == "YWJj"
    assert "token=" not in response.text


def test_analytics_timeline_marks_observation_interval_for_milestones():
    from datetime import datetime, timedelta, timezone
    from app.handlers.instagram_analytics import history_analysis

    when = datetime(2026, 12, 14, tzinfo=timezone.utc)
    points = [
        {"fetched_at": when, "metrics": {"likes": 8, "views": 110}},
        {"fetched_at": when + timedelta(hours=1), "metrics": {"likes": 12, "views": 133}},
        {"fetched_at": when + timedelta(hours=3), "metrics": {"likes": 11, "views": 141}},
    ]
    result = history_analysis(points, when - timedelta(days=1))
    assert result["likes"]["change"] == 3
    assert result["likes"]["peak_interval"]["per_hour"] == 4
    assert result["likes"]["milestones"]["10"]["before"] == when.isoformat()
    assert result["views"]["milestones"]["100"]["before"] is None
    assert "reach" not in result


def test_meta_timestamp_accepts_timezone_without_colon():
    from datetime import timedelta
    from app.handlers.instagram import _created_time

    for value in ("2026-12-14T01:30:00Z", "2026-12-14T01:30:00+0000", "2026-12-14T01:30:00+00:00"):
        assert _created_time(value).utcoffset() == timedelta(0)
    assert _created_time("2026-12-14T01:30:00-0400").utcoffset() == timedelta(hours=-4)
