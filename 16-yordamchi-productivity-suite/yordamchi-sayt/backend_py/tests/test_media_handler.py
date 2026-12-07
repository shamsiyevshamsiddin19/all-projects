"""Media handler (rasmlar/qo'shiqlar/videolar) testlari."""

from __future__ import annotations

from unittest.mock import patch

import pytest

from app.errors import ApiError
from app.handlers import media


def test_section_rejects_unknown_value():
    with pytest.raises(ApiError) as exc:
        media._section("boshqa")
    assert exc.value.status == 422


def test_section_accepts_known_values():
    assert media._section("image") == "image"
    assert media._section("audio") == "audio"
    assert media._section("video") == "video"
    assert media._section("  VIDEO  ") == "video"


def test_safe_display_name_truncates_preserving_extension():
    long_name = "a" * 300 + ".mp4"
    res = media._safe_display_name(long_name, 250)
    assert len(res) == 250
    assert res.endswith(".mp4")


def test_add_folder_requires_name(user_request):
    with pytest.raises(ApiError) as exc:
        media.add_folder(user_request, {"section": "image", "name": ""})
    assert exc.value.message == "Papka nomini kiriting."


def test_add_folder_rejects_bad_section(user_request):
    with pytest.raises(ApiError):
        media.add_folder(user_request, {"section": "pdf", "name": "Tatillar"})


def test_delete_folder_missing_id(user_request):
    with pytest.raises(ApiError) as exc:
        media.delete_folder(user_request, {})
    assert exc.value.message == "Papka ID kelmadi."


def test_delete_file_missing_id(user_request):
    with pytest.raises(ApiError) as exc:
        media.delete_file(user_request, {})
    assert exc.value.message == "Fayl ID kelmadi."


def test_delete_file_not_found(user_request):
    with patch.object(media.db, "fetch_one", return_value=None):
        with pytest.raises(ApiError) as exc:
            media.delete_file(user_request, {"id": 999})
        assert exc.value.status == 404


def test_rename_file_requires_name(user_request):
    with pytest.raises(ApiError):
        media.rename_file(user_request, {"id": 5, "name": ""})


def test_rename_file_not_found(user_request):
    with patch.object(media.db, "fetch_one", return_value=None):
        with pytest.raises(ApiError) as exc:
            media.rename_file(user_request, {"id": 404, "name": "yangi.mp3"})
        assert exc.value.status == 404


def test_move_file_rejects_cross_section(user_request):
    folder = {"id": 2, "section": "video", "name": "Konsertlar"}
    file_row = {"id": 1, "section": "image", "folder_id": None}
    with patch.object(media, "_ensure_nullable_folder_id"):
        with patch.object(media, "_folder_row", return_value=folder):
            with patch.object(media.db, "fetch_one", return_value=file_row):
                with pytest.raises(ApiError) as exc:
                    media.move_file(user_request, {"id": 1, "folder_id": 2})
                assert "boshqa turdagi" in exc.value.message


def test_move_file_to_section_root(user_request):
    file_row = {"id": 7, "section": "audio", "folder_id": 3}
    with patch.object(media, "_ensure_nullable_folder_id"):
        with patch.object(media.db, "fetch_one", return_value=file_row):
            with patch.object(media.db, "fetch_value", return_value=4):
                with patch.object(media.db, "execute") as mock_exec:
                    res = media.move_file(user_request, {"id": 7, "folder_id": 0})
                    assert res.status_code == 200
                    args = mock_exec.call_args[0]
                    assert args[1]["fid"] is None


def test_unlink_ignores_paths_outside_media_dir():
    """Diskdan o'chirish FAQAT `uploads/media/...` ostidagi yo'llarga ruxsat beradi —
    boshqa joydagi yo'l (masalan `../../etc/passwd`) jimgina e'tiborsiz qoldiriladi."""
    with patch("pathlib.Path.unlink") as mock_unlink:
        media._unlink("../../etc/passwd")
        media._unlink("uploads/sport/x.jpg")
        mock_unlink.assert_not_called()
        media._unlink("uploads/media/image/abc.jpg")
        mock_unlink.assert_called_once()


def test_ext_by_section_disjoint_enough():
    """Video kengaytmasi rasm ro'yxatiga, aksincha tushib qolmasin — aks holda
    foydalanuvchi videoni "rasmlar" bo'limiga yuklay olib, player buzilib qolardi."""
    img, aud, vid = media.EXT_BY_SECTION["image"], media.EXT_BY_SECTION["audio"], media.EXT_BY_SECTION["video"]
    assert not (img & vid)
    assert not (img & aud)
    assert not (aud & vid)
