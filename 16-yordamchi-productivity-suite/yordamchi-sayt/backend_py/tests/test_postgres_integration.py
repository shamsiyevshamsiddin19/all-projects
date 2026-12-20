"""Yangi va mavjud PostgreSQL sxemalarini real API orqali tekshiradi."""

import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.schema import CreateSchema, DropSchema

from app import access_code, db
from app.config import settings
from app.main import app


@pytest.fixture
def postgres_schema(monkeypatch):
    database_url = os.getenv("YORDAMCHI_TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("PostgreSQL integratsiyasi uchun YORDAMCHI_TEST_DATABASE_URL kerak")

    schema = f"test_yordamchi_{uuid4().hex}"
    admin_engine = create_engine(database_url)
    engine = create_engine(database_url, connect_args={"options": f"-c search_path={schema}"})
    try:
        with admin_engine.begin() as conn:
            conn.execute(CreateSchema(schema))
        monkeypatch.setattr(db, "get_engine", lambda: engine)
        yield
    finally:
        engine.dispose()
        with admin_engine.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True, if_exists=True))
        admin_engine.dispose()


def login(client, monkeypatch):
    email = "postgres-test@example.com"
    monkeypatch.setattr(settings, "OWNER_EMAIL", email)
    monkeypatch.setattr(settings, "ALLOWED_EMAILS", [email])
    code = "084736"
    access_code.set_code(code)
    response = client.post("/api", json={"amal": "kod_bilan_kirish", "kod": code})
    assert response.status_code == 200
    assert response.json()["holat"] is True
    return email


def test_fresh_schema_supports_dictionary_and_sport_api(postgres_schema, monkeypatch):
    with TestClient(app, base_url="https://testserver") as client:
        ready = client.get("/healthz")
        assert ready.status_code == 200
        assert ready.json() == {"ok": True}
        login(client, monkeypatch)

        dictionary = client.get("/api?action=get_dict_data&lang=russian")
        assert dictionary.status_code == 200
        assert dictionary.json()["items"] == []
        response = client.post(
            "/api?action=save_dict_cat",
            json={
                "lang": "russian",
                "category": "Sinov",
                "words": [{
                    "ru": "слово", "uz": "so‘z", "note": "Izoh", "example": "Misol",
                    "pair_with": "пара", "meaning_group": "Guruh", "part_of_speech": "Ot",
                    "pronunciation": "slovo", "forms": "слова", "formation": "Tuzilishi",
                    "synonyms": "речь", "antonyms": "молчание",
                    "collocations": "новое слово", "mnemonic": "Eslatma",
                }],
            },
        )
        assert response.status_code == 200
        assert response.json()["count"] == 1
        word = client.get("/api?action=get_dict_data&lang=russian").json()["items"][0]
        assert word["note"] == "Izoh"
        assert word["mnemonic"] == "Eslatma"

        sport = client.get("/api?action=sport_get_all")
        assert sport.status_code == 200
        assert sport.json()["data"]["turnik"] == []
        response = client.post(
            "/api?action=sport_save_exercise",
            data={"category": "turnik", "name": "Tortilish", "start_time": "07:15", "end_time": "07:30"},
        )
        assert response.status_code == 200
        exercise = client.get("/api?action=sport_get_all").json()["data"]["turnik"][0]
        assert (exercise["name"], exercise["start_time"], exercise["end_time"]) == (
            "Tortilish", "07:15", "07:30",
        )


def test_equipment_exercises_are_seeded_once_for_sport_owner(postgres_schema, monkeypatch):
    with TestClient(app, base_url="https://testserver") as client:
        login(client, monkeypatch)

        def get_sport():
            response = client.get("/api?action=sport_get_all")
            assert response.status_code == 200
            return response.json()

        result = get_sport()
        data = result["data"]
        assert [len(data[category]) for category in ("press-rolik", "rezinka", "r-espander")] == [1, 4, 3]
        illustrations = {
            exercise["illustration"]
            for category in ("press-rolik", "rezinka", "r-espander")
            for exercise in data[category]
        }
        assert len(illustrations) == 8
        assert all(path.startswith("/assets/img/sport/ex/equipment-") for path in illustrations)
        roller = data["press-rolik"][0]
        assert roller["progress_type"] == "reps"
        assert roller["progress_mode"] == "manual"
        assert get_sport() == result

        delete = client.post("/api?action=sport_delete_exercise", json={"id": roller["id"]})
        assert delete.status_code == 200
        assert get_sport()["data"]["press-rolik"] == []


def test_legacy_expander_keeps_saved_exercise_id_and_settings(postgres_schema, monkeypatch):
    with TestClient(app, base_url="https://testserver") as client:
        email = login(client, monkeypatch)
        exercise_id = db.execute_returning_id(
            "INSERT INTO sport_exercises (owner_type, owner_key, category, name, rep_count) "
            "VALUES ('user', :email, 'r-espander', 'Espanderni ko‘krak oldida siqish', 14)",
            {"email": email},
        )
        response = client.get("/api?action=sport_get_all")
        assert response.status_code == 200
        exercises = response.json()["data"]["r-espander"]
        assert len(exercises) == 3
        migrated = next(e for e in exercises if e["id"] == exercise_id)
        assert (migrated["name"], migrated["reps"]) == ("Panja espanderini bir qo‘lda siqish", 14)


def test_existing_rows_survive_repeated_schema_upgrade(postgres_schema):
    db.init_schema()
    db.execute("ALTER TABLE dictionary_words DROP COLUMN mnemonic")
    db.execute("ALTER TABLE sport_exercises DROP COLUMN end_time")
    db.execute(
        "INSERT INTO dictionary_words (category, word_ru, word_uz, note) "
        "VALUES ('Eski', 'слово', 'so‘z', 'Saqlangan izoh')"
    )
    db.execute(
        "INSERT INTO sport_exercises (owner_type, owner_key, category, name, start_time) "
        "VALUES ('user', 'postgres-test@example.com', 'turnik', 'Saqlangan mashq', '07:00')"
    )

    db.init_schema()
    db.init_schema()

    assert db.fetch_one("SELECT word_ru, note, mnemonic FROM dictionary_words") == {
        "word_ru": "слово", "note": "Saqlangan izoh", "mnemonic": "",
    }
    assert db.fetch_one("SELECT name, start_time, end_time FROM sport_exercises") == {
        "name": "Saqlangan mashq", "start_time": "07:00", "end_time": "",
    }


def test_startup_fails_when_schema_is_missing(monkeypatch):
    monkeypatch.setattr(db, "_resolve_schema_path", lambda: None)
    with pytest.raises(FileNotFoundError, match="schema.sql"):
        with TestClient(app):
            pytest.fail("API sxemasiz ishga tushdi")


def test_health_reports_unreachable_database(monkeypatch):
    def unavailable(_query):
        raise OperationalError("SELECT 1", None, Exception("sinov bazasi ulangan emas"))

    monkeypatch.setattr(db, "fetch_value", unavailable)
    response = TestClient(app).get("/healthz")
    assert response.status_code == 503
    assert response.json() == {"ok": False}


def test_storage_uses_edit_time_and_keeps_delete_version(postgres_schema, monkeypatch):
    with TestClient(app, base_url="https://testserver") as client:
        login(client, monkeypatch)

        def send(stamp, value=None, kind="set"):
            response = client.post("/api?action=storage_sync", json={"ops": [
                {"key": "school-grade", "type": kind, "value": value, "stamp": stamp},
            ]})
            assert response.status_code == 200
            return response.json()

        assert send(200, "5")["applied"] == 1
        assert send(100, "4")["resolved"] == [
            {"key": "school-grade", "type": "set", "value": "5", "stamp": 200},
        ]
        assert send(200, "5")["applied"] == 0
        assert client.get("/api?action=storage_bootstrap").json()["items"]["school-grade"] == "5"

        assert send(300, kind="delete")["applied"] == 1
        assert send(250, "4")["resolved"] == [
            {"key": "school-grade", "type": "delete", "value": None, "stamp": 300},
        ]
        assert "school-grade" not in client.get("/api?action=storage_bootstrap").json()["items"]
        assert send(400, "3")["applied"] == 1


def test_nested_folder_delete_and_dictionary_create_conflict(postgres_schema, monkeypatch):
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get("/api?action=server_status").status_code == 401
        login(client, monkeypatch)
        for folder in ("A", "A/child", "AB"):
            response = client.post(
                "/api?action=add_topic",
                json={"lang": "russian", "name": folder, "folder": folder},
            )
            assert response.status_code == 200
        response = client.post(
            "/api?action=delete_topic_folder", json={"lang": "russian", "folder": "A"},
        )
        assert response.status_code == 200, response.text
        topics = client.get("/api?action=get_topics&lang=russian").json()["topics"]
        assert [topic["folder"] for topic in topics] == ["AB"]

        payload = {"lang": "russian", "category": "Sinov", "create_only": True}
        assert client.post("/api?action=save_dict_cat", json={
            **payload, "words": [{"ru": "один", "uz": "bir"}],
        }).status_code == 200
        assert client.post("/api?action=save_dict_cat", json={
            **payload, "words": [{"ru": "два", "uz": "ikki"}],
        }).status_code == 409
        words = client.get("/api?action=get_dict_data&lang=russian").json()["items"]
        assert [word["word_ru"] for word in words] == ["один"]


def test_day_summary_private_media_and_retry(postgres_schema, monkeypatch, tmp_path):
    from app.handlers import day_summary

    monkeypatch.setattr(day_summary, "MEDIA_DIR", tmp_path / "private")
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get("/api?action=day_summary_list").status_code == 401
        login(client, monkeypatch)
        headers = {"X-Idempotency-Key": str(uuid4())}
        data = {"request_id": str(uuid4()), "note": "  Bugungi qayd  ", "kind": "audio"}
        content = b"OggS" + b"\x00" * 32

        def save():
            return client.post(
                "/api?action=day_summary_save",
                data=data,
                files={"media": ("ovoz.ogg", content, "audio/ogg")},
                headers=headers,
            )

        first = save()
        assert first.status_code == 200, first.text
        entry = first.json()["entry"]
        assert entry["note"] == "Bugungi qayd"
        assert entry["media_kind"] == "audio"
        assert save().json()["entry"]["id"] == entry["id"]
        assert len(list(day_summary.MEDIA_DIR.iterdir())) == 1
        listed = client.get("/api?action=day_summary_list")
        assert listed.json()["entries"] == [entry]
        assert "no-store" in listed.headers["cache-control"]

        media_url = "/api?action=media_download&inline=1&summary_id=" + entry["id"]
        assert client.head(media_url).headers["content-type"] == "audio/ogg"
        part = client.get(media_url, headers={"Range": "bytes=0-3"})
        assert (part.status_code, part.content) == (206, b"OggS")
        with TestClient(app, base_url="https://testserver") as guest:
            assert guest.get(media_url).status_code == 401

        edited = client.post(
            "/api?action=day_summary_edit",
            files={"id": (None, entry["id"]), "note": (None, "")},
            headers=headers,
        )
        assert edited.json()["entry"]["note"] == ""
        removed = client.post(
            "/api?action=day_summary_delete",
            files={"id": (None, entry["id"])},
            headers=headers,
        )
        assert removed.status_code == 200
        assert client.get(media_url).status_code == 404
        assert list(day_summary.MEDIA_DIR.iterdir()) == []


def test_telegram_cleaner_authorization_and_service_events(postgres_schema, monkeypatch):
    from app.handlers import telegram_cleaner

    monkeypatch.setattr(settings, "TG_CLEANER_WEBHOOK_SECRET", "test-webhook-auth")
    monkeypatch.setattr(settings, "TG_CLEANER_OWNER_ID", 456)
    calls = []

    def telegram(method, payload):
        calls.append((method, payload))
        return True

    monkeypatch.setattr(telegram_cleaner, "_telegram", telegram)
    webhook = "/api?action=telegram_cleaner_webhook"
    headers = {"X-Telegram-Bot-Api-Secret-Token": "test-webhook-auth"}
    chat = {"id": -1000000000012, "type": "channel", "title": "Sinov"}
    member = {"status": "administrator", "can_delete_messages": True}

    def membership(update_id, actor, info=member):
        return {"update_id": update_id, "my_chat_member": {
            "chat": chat, "date": 1800000000, "from": {"id": actor}, "new_chat_member": info,
        }}

    def post(message_id, **fields):
        return {"channel_post": {"chat": chat, "message_id": message_id, **fields}}

    with TestClient(app, base_url="https://testserver") as client:
        assert client.post(webhook, json=membership(1, 456)).status_code == 403
        assert client.get("/api?action=telegram_cleaner_list").status_code == 401
        login(client, monkeypatch)

        assert client.post(webhook, headers=headers, json=membership(1, 123)).status_code == 200
        client.post(webhook, headers=headers, json=post(1, new_chat_photo=[{"file_id": "photo"}]))
        assert calls == []

        assert client.post(webhook, headers=headers, json=membership(2, 456)).status_code == 200
        client.post(webhook, headers=headers, json=post(2, text="Oddiy xabar"))
        client.post(webhook, headers=headers, json=post(3, photo=[{"file_id": "photo"}]))
        client.post(webhook, headers=headers, json=post(4, is_automatic_forward=True, new_chat_title="Forward"))
        assert calls == []
        client.post(webhook, headers=headers, json=post(5, new_chat_photo=[{"file_id": "photo"}]))
        assert calls == [("deleteMessage", {"chat_id": chat["id"], "message_id": 5})]
        listed = client.get("/api?action=telegram_cleaner_list").json()["chats"][0]
        assert listed["enabled"] and listed["deleted_count"] == 1

        paused = client.post(
            "/api?action=telegram_cleaner_toggle",
            files={"chat_id": (None, str(chat["id"])), "enabled": (None, "0")},
            headers={"X-Idempotency-Key": str(uuid4())},
        )
        assert paused.status_code == 200
        client.post(webhook, headers=headers, json=membership(3, 456))
        client.post(webhook, headers=headers, json=post(6, delete_chat_photo=True))
        assert len(calls) == 1
        assert not client.get("/api?action=telegram_cleaner_list").json()["chats"][0]["enabled"]


def test_telegram_scheduled_album_and_cancel(postgres_schema, monkeypatch, tmp_path):
    import asyncio
    import json
    from datetime import datetime, timedelta

    import httpx

    from app.handlers import telegram_schedule as schedule

    with TestClient(app, base_url="https://testserver") as client:
        url = "/api?action=telegram_schedule_"
        assert client.get(url + "list").status_code == 401
        login(client, monkeypatch)
        monkeypatch.setattr(schedule, "MEDIA_ROOT", tmp_path)
        monkeypatch.setattr(settings, "TG_CLEANER_TOKEN", "123:fake_test_value")
        monkeypatch.setattr(schedule, "_telegram", lambda _method, _body: {
            "status": "administrator", "can_post_messages": True,
        })
        db.execute(
            "INSERT INTO telegram_cleaner_chats (chat_id, kind, title, present) "
            "VALUES (-100123, 'channel', 'Sinov kanali', true)"
        )
        post_id = str(uuid4())
        data = {
            "post_id": post_id, "chat_id": "-100123", "caption": "Bitta izoh",
            "publish_at": (datetime.now(schedule.TASHKENT) + timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M"),
        }
        headers = {"X-Idempotency-Key": str(uuid4())}
        files = [("media", ("a.jpg", b"first", "image/jpeg")), ("media", ("b.mp4", b"second", "video/mp4"))]
        created = client.post(url + "create", data=data, files=files, headers=headers)
        assert created.status_code == 200, created.text
        assert created.json()["posts"][0]["media_count"] == 2
        assert client.post(url + "create", data=data, files=files, headers=headers).status_code == 200
        assert len(list(tmp_path.iterdir())) == 1
        assert schedule._claim() is None

        db.execute("UPDATE telegram_scheduled_posts SET publish_at = now()")
        post = schedule._claim()
        assert post is not None and schedule._claim() is None
        with schedule.ExitStack() as stack:
            method, fields, uploaded = schedule._request_body(post, stack)
            media = json.loads(fields["media"])
            assert method == "sendMediaGroup"
            assert [item["type"] for item in media] == ["photo", "video"]
            assert media[0]["caption"] == "Bitta izoh" and "caption" not in media[1]
            assert all(item["media"] == "attach://" + key for item, key in zip(media, uploaded))

        async def check():
            async def telegram(request):
                assert request.url.path.endswith("/sendMediaGroup")
                body = await request.aread()
                assert b"Bitta izoh" in body and b"first" in body and b"second" in body
                return httpx.Response(200, json={"ok": True, "result": []})

            async with httpx.AsyncClient(transport=httpx.MockTransport(telegram)) as sender:
                assert await schedule._send(sender, post) == ("sent", "")

        asyncio.run(check())
        assert client.post(url + "cancel", files={"post_id": (None, post_id)}, headers=headers).status_code == 409

        other = str(uuid4())
        created = client.post(url + "create", data={**data, "post_id": other}, files=files, headers=headers)
        assert created.status_code == 200
        cancelled = client.post(url + "cancel", files={"post_id": (None, other)}, headers=headers)
        assert cancelled.status_code == 200
        assert next(row for row in cancelled.json()["posts"] if row["id"] == other)["state"] == "cancelled"
        assert len(list(tmp_path.iterdir())) == 1


def test_native_tts_uses_authenticated_binary_media_route(postgres_schema, monkeypatch):
    from app.handlers import tts

    async def mp3(_client, text, language):
        assert (text, language) in {("возможно.", "ru"), ("ehtimol.", "uz")}
        return b"ID3" + b"test-audio" * 50

    monkeypatch.setattr(tts, "_fetch_chunk_mp3", mp3)
    url = "/api"
    query = {"action": "media_download", "inline": "1", "tts": "1", "text": "возможно.", "lang": "ru-RU"}
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get(url, params=query).status_code == 401
        login(client, monkeypatch)
        response = client.get(url, params=query, headers={"Range": "bytes=0-"})
        assert response.status_code == 200
        assert response.headers["content-type"] == "audio/mpeg"
        assert response.content.startswith(b"ID3")
        uzbek = client.get(url, params={**query, "lang": "uz-UZ", "text": "ehtimol."})
        assert uzbek.status_code == 200
        assert uzbek.headers["content-type"] == "audio/mpeg"
