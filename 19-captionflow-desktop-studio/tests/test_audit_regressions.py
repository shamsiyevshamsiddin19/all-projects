"""Eksport, seans va kesh chegaralaridagi regressiyalar."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from subtitr import cache, media, pipeline


class StudioDataTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.video = self.root / "lesson.mp4"
        self.video.touch()
        self.job = dict(video=str(self.video), stem="lesson", mode="srt",
                        sourceLang="en", targetLang="uz", sessionVersion=2,
                        segments=[dict(start=0, end=1, original="Hello", translated="Salom")])
        for module in (cache, pipeline):
            override = patch.object(module, "CACHE_DIR", self.root / "cache")
            override.start()
            self.addCleanup(override.stop)

    def test_exports_preserve_preexisting_and_same_named_inputs(self):
        out = self.root / "out"
        (out / "lesson").mkdir(parents=True)
        previous = out / "lesson/lesson_original.srt"
        previous.write_text("Old export")
        with (patch.object(pipeline, "OUT_DIR", out), patch.object(pipeline, "TMP_DIR", self.root),
              patch.object(pipeline, "ensure_dirs"), patch.object(pipeline, "require_tool"),
              patch.object(pipeline, "emit")):
            first = pipeline._render_outputs(self.job)
            other = self.root / "other/lesson.mp4"
            other.parent.mkdir()
            other.touch()
            second = pipeline._render_outputs(dict(self.job, video=str(other)))
        self.assertEqual(previous.read_text(), "Old export")
        self.assertNotEqual(first["outDir"], second["outDir"])
        for result in (first, second):
            self.assertTrue(Path(result["outputs"][0]["path"]).is_file())

    def test_reopens_matching_legacy_session_without_reusing_wrong_draft(self):
        sessions = cache.CACHE_DIR / "sessions"
        sessions.mkdir(parents=True)
        key = hashlib.sha1(str(self.video).encode()).hexdigest()[:10]
        legacy = sessions / f"lesson_{key}.json"
        legacy.write_text(json.dumps(self.job))
        self.assertEqual(pipeline._session_path_for(self.job), legacy)
        for changed in (dict(targetLang="ru"), dict(mode="dual"),
                        dict(segments=[dict(start=0, end=1, original="Goodbye")])):
            job = dict(self.job, **changed)
            new = pipeline._session_path_for(job)
            self.assertNotEqual(new, legacy)
            self.assertEqual(new, pipeline._session_path_for(dict(job, usage={"tokens": 5})))

    def test_cache_prune_and_clear_preserve_sessions_and_drafts(self):
        sessions = cache.CACHE_DIR / "sessions"
        sessions.mkdir(parents=True)
        draft = sessions / "lesson.json.draft.json"
        draft.write_text("user edits")
        item = cache.CACHE_DIR / "cached"
        item.mkdir()
        (item / "tr.json").write_text("text")
        self.assertEqual(cache.prune_transcript_cache(max_dirs=0), 4)
        with patch.object(cache, "TMP_DIR", self.root / "tmp"), patch.object(cache, "MODEL_DIR", self.root / "models"):
            result = cache.clear_cache("transcripts")
        self.assertEqual(draft.read_text(), "user edits")
        self.assertEqual(result["total"], 0)

    def test_download_cache_separates_requested_heights(self):
        url = "https://example.invalid/lesson"
        self.assertNotEqual(media.download_cache_key(url, "720"), media.download_cache_key(url, "2160"))
        self.assertEqual(media.download_cache_key(url), media.download_cache_key(url, media.DEFAULT_QUALITY))

    def test_changed_subtitle_rebuilds_vocabulary_but_repeat_reuses_it(self):
        subtitle = self.root / "lesson.srt"
        def vocabulary(words, *args, **kwargs):
            return [{"word": words[0].word, "translation": "sinov"}]

        with (patch.object(pipeline, "TMP_DIR", self.root), patch.object(pipeline, "ensure_dirs"),
              patch.object(pipeline, "require_tool"), patch.object(pipeline, "probe_resolution", return_value=(320, 180)),
              patch.object(pipeline, "build_vocabulary", side_effect=vocabulary) as build):
            results = []
            for text in ("First example.", "Second example.", "Second example."):
                subtitle.write_text(f"1\n00:00:00,000 --> 00:00:01,000\n{text}\n")
                job = pipeline._prepare_data(str(self.video), "vocabulary", "en", "uz", subtitle_path=str(subtitle))
                results.append(job["vocab"][0]["word"])
        self.assertEqual(build.call_count, 2)
        self.assertNotEqual(results[0], results[1])
        self.assertEqual(results[1], results[2])

    def test_translation_only_preview_matches_mux_track(self):
        data = pipeline._render_data(self.job)
        files = []
        for mode in ("translated", "softsub_translated"):
            ass = self.root / f"{mode}.ass"
            pipeline._write_mode_ass(ass, data, mode, 1, "bottom", "#FFE680", "box")
            files.append(ass.read_text())
        self.assertIn("Salom", files[0])
        self.assertNotIn("Hello", files[0])
        self.assertEqual(*files)
