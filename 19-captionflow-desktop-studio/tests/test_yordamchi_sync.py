"""Tests for Yordamchi (y.shamsiyev.uz) POS-grouped vocabulary sync."""
from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

from subtitr.yordamchi_sync import (
    YordamchiClient,
    auto_upload_for_video,
    extract_pos_packs_from_sentences,
    infer_movie_folder,
    load_yordamchi_config,
    parse_srt_lines,
    save_yordamchi_config,
)


def test_parse_srt_lines_strips_tags_and_timestamps(tmp_path: Path):
    srt = tmp_path / "sample.srt"
    srt.write_text(
        "1\n00:00:01,000 --> 00:00:03,000\n<i>Привет, Гарри!</i>\n\n"
        "2\n00:00:04,000 --> 00:00:06,000\n{\\an8}Ты волшебник.\n",
        encoding="utf-8",
    )
    lines = parse_srt_lines(srt)
    assert lines == ["Привет, Гарри!", "Ты волшебник."]


def test_extract_pos_packs_groups_by_part_of_speech():
    sentences = ["Я быстро читаю интересную книгу и смотрю на волшебника."]
    with patch("subtitr.yordamchi_sync.translate_ru_to_uz_batch") as mock_tr:
        mock_tr.side_effect = lambda words: {w: f"uz_{w}" for w in words}
        packs = extract_pos_packs_from_sentences(sentences, translate=True)

    assert "Существительные (Ot)" in packs
    assert "Прилагательные (Sifat)" in packs
    assert "Глаголы (Fe'l)" in packs
    assert "Местоимения (Olmosh)" in packs
    assert "Наречия (Ravish)" in packs
    assert "Служебные слова (Yordamchilar)" in packs

    pron_words = {item["ru"]: item["uz"] for item in packs["Местоимения (Olmosh)"]}
    assert pron_words.get("я") == "men"

    noun_words = {item["ru"] for item in packs["Существительные (Ot)"]}
    assert "книга" in noun_words
    assert "волшебник" in noun_words


def test_infer_movie_folder_harry_potter():
    srt = Path(
        "/home/shamsiddin/Videos/фильм/гарри поттер/"
        "1. Гарри Поттер и философский камень (2001)/"
        "Harry.Potter.and.the.Sorcerers.Stone.2001.ruRU.srt"
    )
    assert (
        infer_movie_folder(srt)
        == "Кино и сериалы/Фильмы на русском/Гарри Поттер/Гарри Поттер и философский камень"
    )


def test_config_roundtrip_and_auto_upload(tmp_path: Path):
    cfg_file = tmp_path / "yordamchi.json"
    save_yordamchi_config(
        {
            "base_url": "https://y.shamsiyev.uz",
            "app_token": "tok_secret_123",
            "auto_upload": True,
            "root_folder": "Кино и сериалы/Фильмы на русском",
        },
        path=cfg_file,
    )
    loaded = load_yordamchi_config(cfg_file)
    assert loaded["app_token"] == "tok_secret_123"
    assert loaded["auto_upload"] is True

    fake_resp = MagicMock()
    fake_resp.read.return_value = json.dumps({"ok": True}).encode("utf-8")
    fake_resp.__enter__.return_value = fake_resp

    with patch("subtitr.yordamchi_sync.translate_ru_to_uz_batch") as mock_tr, patch(
        "urllib.request.urlopen", return_value=fake_resp
    ) as mock_open:
        mock_tr.side_effect = lambda words: {w: f"uz_{w}" for w in words}
        uploaded = auto_upload_for_video(
            Path("/tmp/гарри поттер/1. Гарри Поттер и философский камень (2001)/movie.mkv"),
            ["Я вижу волшебника."],
            source_lang="ru",
            config_path=cfg_file,
        )

    assert len(uploaded) >= 3
    assert mock_open.called
    first_req = mock_open.call_args_list[0][0][0]
    assert first_req.headers.get("Authorization") == "Bearer tok_secret_123"
    assert "action=save_dict_cat" in first_req.full_url


def test_client_login_with_code_extracts_token():
    fake_resp = MagicMock()
    fake_resp.read.return_value = json.dumps({"ok": True, "app_token": "abc_token"}).encode("utf-8")
    fake_resp.__enter__.return_value = fake_resp

    client = YordamchiClient("https://y.shamsiyev.uz")
    with patch("urllib.request.urlopen", return_value=fake_resp):
        tok = client.login_with_code("123456789012")
    assert tok == "abc_token"
    assert client.app_token == "abc_token"

