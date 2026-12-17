"""Bosqichlarni biriktiruvchi oqim: tayyorlash, render, sessiya."""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .core import CACHE_DIR, FFMPEG, OUT_DIR, REQUIREMENTS_FILE, Segment, TMP_DIR, USAGE, VENV_DIR, Word, emit, ensure_dirs, normalize_lang_code, require_disk_space, require_tool, reset_usage, run, safe_stem, venv_python
from .media import normalize_video_path, parse_subtitle, probe_duration_seconds, probe_resolution, quality_height, write_srt
from .transcribe import get_transcription, words_from_segments
from .cache import _cache_enabled, _load_json, _save_json, cache_dir_for, load_transcription, save_transcription
from .translate import ai_translate_batch, build_glossary, translate_segments
from .clean import clean_transcription, enforce_reading_speed, filter_words, polish_segments
from .vocab import build_vocabulary, entry_helper, is_translit_only
from .yordamchi_sync import auto_upload_for_video
from .subtitles import ass_fonts_option, attach_soft_subtitles, burn_subtitles, write_ass
from .documents import build_reading_blocks, build_sentence_pairs, reading_meta, reading_title, reading_vocab_map, write_csv_vocab, write_docx_transcript, write_docx_vocab, write_md_reading, write_pdf_reading, write_txt_reading, write_txt_transcript, write_txt_vocab


def _apply_subtitle_offset(segments: list[Segment], offset: float) -> list[Segment]:
    """Shift all subtitle times safely, discarding lines wholly before zero."""
    if not offset:
        return segments
    return [
        Segment(max(0.0, seg.start + offset), max(0.0, seg.end + offset), seg.text,
                seg.confidence)
        for seg in segments
        if seg.end + offset > 0
    ]


def _prepare_data(
    video_value: str,
    mode: str,
    source_lang: str,
    target_lang: str,
    quality: str | None = None,
    subtitle_path: str | None = None,
    subtitle_offset: float = 0.0,
    voice: str | None = None,
    ducking: float = 0.18,
    no_sidecar: bool = False,
) -> dict[str, Any]:
    """Transkripsiya + (kerak bo'lsa) tarjima + lug'at. Renderlashga kerak
    bo'lgan hamma narsani lug'at (dict) qilib qaytaradi. `process()` (bir-martalik
    oqim) va `prepare` (tahrirlash oqimi) ikkalasi ham shuni ishlatadi — render
    logikasi ikki joyda takrorlanmaydi."""
    ensure_dirs()
    reset_usage()
    require_tool("ffmpeg")
    require_tool("ffprobe")
    video = normalize_video_path(video_value, quality=quality)
    # Transkripsiya uchun siqilmagan WAV ajratiladi (~1 GB/soat) — joy
    # yetmasa buni HOZIR aytish kerak, ffmpeg tushunarsiz xato berganidan
    # ko'ra yaxshiroq.
    require_disk_space(video, TMP_DIR, factor=1.6)
    stem = safe_stem(video.name)
    job_tmp = Path(tempfile.mkdtemp(prefix=stem + "_", dir=str(TMP_DIR)))

    cdir = cache_dir_for(video)
    try:
        emit("progress", message="Video o'qilmoqda", progress=0.05)
        imported = Path(subtitle_path).expanduser().resolve() if subtitle_path else None
        if imported is not None:
            if not imported.is_file():
                raise RuntimeError(f"Subtitr fayli topilmadi: {imported}")
            emit("progress", message=f"Subtitr import qilinmoqda: {imported.name}", progress=0.12)
            original = parse_subtitle(imported)
            if not original:
                raise RuntimeError("Import qilingan subtitrda vaqtli satr topilmadi")
            words = words_from_segments(original)
            detected_lang = source_lang if source_lang != "auto" else ""
            transcriber = "imported_subtitle"
            emit("progress", message="Tayyor subtitr import qilindi", progress=0.35)
        else:
            # Checkpoint: oldingi ishdan transkripsiyani qayta ishlatamiz (Whisper
            # sekin/qimmat — takrorlamaslik uchun).
            cached_tr = load_transcription(cdir, source_lang=source_lang, no_sidecar=no_sidecar)
            if cached_tr is not None:
                original, words, detected_lang, transcriber = cached_tr
                emit("progress", message="Matn keshdan olindi", progress=0.35)
            else:
                original, words, detected_lang, transcriber = get_transcription(
                    video, job_tmp, source_lang, no_sidecar=no_sidecar,
                )
                if not original:
                    raise RuntimeError("Nutq/subtitr topilmadi")
                save_transcription(cdir, original, words, detected_lang, transcriber)
        if not original:
            raise RuntimeError("Nutq/subtitr topilmadi")
        if subtitle_offset:
            # Global siljitish import qilingan ham, avval transkripsiya qilingan
            # satrlarga ham bir xil ishlaydi. Manfiy siljishda boshlanish nolga
            # qisiladi, butunlay videodan oldinga chiqib ketgan satr tashlanadi.
            original = _apply_subtitle_offset(original, subtitle_offset)
            if not original:
                raise RuntimeError("Vaqt siljishi barcha subtitr satrlarini videodan oldinga olib chiqdi")
            if imported is not None:
                words = words_from_segments(original)

        # #2 + #3: soxta matnni tozalash va aqlli birlashtirish/bo'lish.
        # (Whisper natijasiga qo'llaymiz; sozlash: SUBTITR_NO_POLISH=1 o'chiradi.)
        if os.getenv("SUBTITR_NO_POLISH", "") not in {"1", "true", "yes"}:
            cleaned = clean_transcription(original)
            if cleaned:
                original = polish_segments(cleaned) or cleaned
                # Lug'at tozalangan matndagi so'zlardan tuziladi.
                words = filter_words(words, original) or words

        raw_lang = source_lang if source_lang != "auto" else detected_lang
        effective_lang = normalize_lang_code(raw_lang)
        if raw_lang and not effective_lang:
            # Masalan "latin" — bu til emas. Tarjimaga yolg'on til berishdan
            # ko'ra, uni noma'lum deb qoldirib, foydalanuvchini ogohlantiramiz.
            emit(
                "progress",
                message=f"Diqqat: til aniqlanmadi ({raw_lang}) — "
                        "video tilini qo'lda tanlang",
                progress=0.36,
            )
        effective_lang = effective_lang or "en"
        emit("progress", message=f"Matn tayyor ({transcriber})", progress=0.35)

        no_trans = target_lang in {"none", "original", ""}
        needs_translation = (not no_trans or mode in {"translated", "softsub_translated", "dubbing"}) and (mode in {
            "dual", "dual_vocab", "translated", "softsub", "softsub_dual", "softsub_translated", "dubbing", "srt", "transcript", "reading", "all",
        })
        translated: list[Segment] | None = None
        provider = ""
        if needs_translation:
            emit("progress", message="Ismlar izchilligi (glossariy)", progress=0.38)
            glossary = build_glossary(original, target_lang, effective_lang)
            is_dub = (mode == "dubbing")
            emit("progress", message="Kino dublyaji uchun jonli tarjima qilinmoqda" if is_dub else "Tarjima qilinmoqda", progress=0.40)
            tr_cache = (
                cdir / f"dubbing_translation_{effective_lang}_{target_lang}.json"
                if is_dub
                else cdir / f"translation_{effective_lang}_{target_lang}.json"
            )
            translated, provider = translate_segments(
                original, target_lang, effective_lang,
                cache_path=tr_cache, glossary=glossary,
                is_dubbing=is_dub,
            )
            if not is_dub:
                # #5 — o'qishga qulay vaqtlar (juda tez o'tib ketmasin).
                translated = enforce_reading_speed(translated)

        # #5 — original subtitr vaqtlarini ham o'qishga qulay qilamiz.
        display_original = enforce_reading_speed(original)

        VOCAB_MODES = {"vocabulary", "original_vocab", "dual_vocab", "all"}
        needs_vocab = mode in VOCAB_MODES
        entries: list[dict[str, Any]] = []
        # Nom ichidagi versiya: lug'at tuzish mantig'i o'zgarganda eski
        # (yarim bo'sh) lug'at qaytarilib turmasin.
        # v3 — lug'at tarjimasiga kontekst gapi qo'shildi. Versiya
        # oshirilmasa eski (kontekstsiz, shuning uchun yomonroq) lug'at
        # keshdan qaytarilaverardi va tuzatish ko'rinmasdi.
        vocabulary_input = json.dumps(
            [[(s.start, s.end, s.text) for s in original], [(w.start, w.word) for w in words]], ensure_ascii=False,
        )
        signature = hashlib.sha256(vocabulary_input.encode("utf-8")).hexdigest()[:24]
        vocab_cache = cdir / f"vocab_v3_{effective_lang}_{target_lang}_{signature}.json"
        cached_vocab = _load_json(vocab_cache) if _cache_enabled() else None
        if isinstance(cached_vocab, list) and cached_vocab:
            # Tayyor lug'at bo'lsa, uni HAR QANDAY rejim ishlatadi — tekin.
            # "O'qish uchun matn" `.md` dagi {so'z|tarjima} belgilarini shundan
            # oladi, lekin lug'at YO'Q bo'lsa uni o'zi tuzmaydi: bu qo'shimcha
            # AI o'tishi bo'lib, subtitr sifatiga hech narsa qo'shmaydi.
            entries = cached_vocab
        elif needs_vocab:
            emit("progress", message="Lug'at tuzilmoqda", progress=0.58)
            entries = build_vocabulary(
                words, effective_lang, target_lang, segments=original
            )
            if _cache_enabled():
                _save_json(vocab_cache, entries)
        # "Yordamchi so'z" belgisi — so'z va tildan kelib chiqadigan sof
        # hisob, AI emas. Shuning uchun uni keshdagi qiymatga ishonmasdan
        # qayta hisoblaymiz: ro'yxat kengayganda eski lug'atlar ham
        # bepul tuzaladi.
        for entry in entries:
            entry["helper"] = entry_helper(entry, effective_lang)

        width, height = probe_resolution(video)

        # Tahrirlash uchun original+tarjima bitta ro'yxatga birlashtiriladi
        # (write_ass tarjima qatorini indeks bo'yicha juftlaydi, o'z vaqtidan
        # foydalanmaydi — shuning uchun bu render uchun to'liq yetarli).
        segments: list[dict[str, Any]] = []
        for i, seg in enumerate(display_original):
            tr = translated[i].text if (translated and i < len(translated)) else ""
            segments.append({
                "start": round(seg.start, 3),
                "end": round(seg.end, 3),
                # Model shu qatorga qanchalik ishonadi (0..1) yoki null.
                # Tahrirlash oynasi shu bilan "shubhali qator" ni belgilaydi.
                "confidence": (
                    round(seg.confidence, 3) if seg.confidence is not None else None
                ),
                # Cho'zilmagan oxir: `enforce_reading_speed` subtitr oxirini
                # keyingisiga tegguncha uzaytiradi, shuning uchun "end" dan
                # nutqdagi jimlikni bilib bo'lmaydi. "O'qish uchun matn"
                # rejimi abzatsni jimlikka qarab bo'ladi — unga asl oxir kerak.
                "rawEnd": round(original[i].end, 3) if i < len(original) else round(seg.end, 3),
                "original": seg.text,
                "translated": tr,
            })

        return {
            "video": str(video),
            "stem": stem,
            "mode": mode,
            "voice": voice,
            "ducking": ducking,
            "sourceLang": effective_lang,
            "targetLang": target_lang,
            "transcriber": transcriber,
            "translator": provider or "none",
            "width": width,
            "height": height,
            "segments": segments,
            "words": [[round(w.start, 3), round(w.end, 3), w.word] for w in words],
            "vocab": entries,
            # Haqiqatda ketgan AI so'rovlari — `prepare` -> `render` oqimida
            # ham yo'qolmasligi uchun sessiya bilan birga saqlanadi.
            "usage": dict(USAGE),
        }
    finally:
        if os.getenv("KEEP_DESKTOP_TMP", "") not in {"1", "true", "yes"}:
            shutil.rmtree(job_tmp, ignore_errors=True)


# Video chiqishi beradigan rejimlar. `softsub` kadrni kuydirmaydi, ammo
# foydalanuvchi tanlaydigan video natija sifatida qoladi.
VIDEO_MODES = {
    "original", "dual", "original_vocab", "dual_vocab", "translated",
    "softsub", "softsub_dual", "softsub_translated", "softsub_original",
    "dubbing",
}

# "Hammasi" rejimi nimalarni beradi. Video BITTA — `dual_vocab` (original +
# tarjima + lug'at, ya'ni eng to'liq variant).
#
# Ilgari bu yerda `original_vocab` ham bor edi, ya'ni ikkita to'liq render
# ketardi. Render eng sekin bosqich va to'siq GPU kodlagichi: 60 soniyalik
# 1080p da bitta chiqish 6.1s, ikkitasi 12.2s. Bitta o'tishda ikki chiqish
# (filter_complex split) 11.3s, ikki jarayon parallel 10.7s berdi — 7-12%,
# chunki kodlagich ikki oqimni tezroq qila olmaydi. Demak yagona haqiqiy
# tejash kerak bo'lmagan videoni render qilmaslik. Interfeys ham "Hammasi"
# uchun "Video" deb birlikda yozadi.
ALL_MODE_OUTPUTS = ["dual_vocab", "srt", "transcript", "reading", "vocabulary"]


def modes_for(mode: str) -> list[str]:
    """Berilgan rejim qaysi chiqishlarni beradi."""
    return list(ALL_MODE_OUTPUTS) if mode == "all" else [mode]


def _opt_float(value: Any) -> float | None:
    """Sessiya JSON'idan ixtiyoriy son (null yoki yaroqsiz bo'lsa None)."""
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


@dataclass
class RenderData:
    """`job` dan ASS yasash uchun kerak bo'lgan hamma narsa.

    `_render_outputs` va `preview_frame` IKKALASI ham shuni ishlatadi —
    shunda ko'rish oynasidagi kadr kuydirilgan videodan farq qilmaydi
    (shrift, quti, joylashuv, lug'at kartochkasi bir xil)."""

    video: Path
    stem: str
    mode: str
    source_lang: str
    target_lang: str
    transcriber: str
    translator: str
    width: int
    height: int
    display_original: list[Segment]
    translated: list[Segment] | None
    reading_source: list[Segment]
    reading_translated: list[Segment] | None
    words: list[Word]
    entries: list[dict[str, Any]]
    vocab_map: dict[str, str]


def _render_data(job: dict[str, Any]) -> RenderData:
    video = normalize_video_path(str(job["video"]))
    seg_data = job.get("segments") or []
    display_original = [
        Segment(float(s["start"]), float(s["end"]), str(s.get("original", "")),
                _opt_float(s.get("confidence")))
        for s in seg_data
    ]
    has_tr = any((str(s.get("translated") or "")).strip() for s in seg_data)
    translated: list[Segment] | None = (
        [Segment(float(s["start"]), float(s["end"]), str(s.get("translated") or "")) for s in seg_data]
        if has_tr else None
    )
    # O'qish rejimi uchun asl (cho'zilmagan) vaqtlar; eski sessiya faylida
    # "rawEnd" bo'lmasa, "end" ga qaytadi.
    reading_source = [
        Segment(
            float(s["start"]),
            float(s.get("rawEnd", s["end"])),
            str(s.get("original", "")),
        )
        for s in seg_data
    ]
    reading_translated: list[Segment] | None = (
        [
            Segment(float(s["start"]), float(s.get("rawEnd", s["end"])), str(s.get("translated") or ""))
            for s in seg_data
        ]
        if has_tr else None
    )
    entries: list[dict[str, Any]] = list(job.get("vocab") or [])
    return RenderData(
        video=video,
        stem=safe_stem(str(job.get("stem") or video.name)),
        mode=str(job["mode"]),
        source_lang=str(job.get("sourceLang") or "auto"),
        target_lang=str(job.get("targetLang") or "uz"),
        transcriber=str(job.get("transcriber") or ""),
        translator=str(job.get("translator") or "none"),
        width=int(job.get("width") or 1280),
        height=int(job.get("height") or 720),
        display_original=display_original,
        translated=translated,
        reading_source=reading_source,
        reading_translated=reading_translated,
        words=[Word(float(w[0]), float(w[1]), str(w[2])) for w in (job.get("words") or [])],
        entries=entries,
        # Ism va o'zlashmalar kartochkaga chiqmaydi ("Чебурашка · Cheburashka"
        # ekranda joy egallaydi-yu, hech narsa o'rgatmaydi).
        vocab_map={
            str(e["word"]): str(e["translation"])
            for e in entries
            if not is_translit_only(e)
        },
    )


def _render_outputs(
    job: dict[str, Any],
    font_scale: float = 1.0,
    position: str = "bottom",
    sub_color: str = "#FFE680",
    orig_style: str = "box",
    quality: str | None = None,
    upscale: bool = False,
) -> dict[str, Any]:
    """`_prepare_data()` qaytargan (yoki foydalanuvchi tahrirlagan) `job`dan
    SRT/ASS/DOCX fayllar va subtitr kuydirilgan videoni tayyorlaydi."""
    ensure_dirs()
    # Test yoki boshqa oqim vaqtinchalik papkani tozalab yuborgan bo'lishi
    # mumkin; mkdtemp mavjud ota papkani talab qiladi.
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    require_tool("ffmpeg")
    require_tool("ffprobe")
    data = _render_data(job)
    video, stem, mode = data.video, data.stem, data.mode
    job_tmp = Path(tempfile.mkdtemp(prefix=stem + "_render_", dir=str(TMP_DIR)))
    # Render chiqishi manbaga yaqin hajmda bo'ladi; "all" rejimida ikkita.
    require_disk_space(video, OUT_DIR, factor=2.2)
    effective_lang, target_lang = data.source_lang, data.target_lang
    transcriber, provider = data.transcriber, data.translator
    width, height = data.width, data.height
    display_original, translated = data.display_original, data.translated
    reading_source, reading_translated = data.reading_source, data.reading_translated
    words, entries, vocab_map = data.words, data.entries, data.vocab_map

    emit("progress", message="Fayllar tayyorlanmoqda", progress=0.60)

    modes_to_render = modes_for(mode)
    VOCAB_MODES = {"vocabulary", "original_vocab", "dual_vocab"}
    needs_vocab = any(m in VOCAB_MODES for m in modes_to_render)

    outputs: list[dict[str, str]] = []
    # mkdir har bir eksportga, parallel ishlarda ham, alohida papka ajratadi.
    sequence = 1
    while True:
        job_out_dir = OUT_DIR / (stem if sequence == 1 else f"{stem} ({sequence})")
        try:
            job_out_dir.mkdir()
            break
        except FileExistsError:
            sequence += 1

    def add_output(kind: str, label: str, path: Path) -> None:
        outputs.append({"kind": kind, "label": label, "path": str(path), "name": path.name})

    if "srt" in modes_to_render:
        srt_orig = job_out_dir / f"{stem}_original.srt"
        write_srt(srt_orig, display_original)
        add_output("srt", "Original SRT", srt_orig)
        if translated:
            srt_uz = job_out_dir / f"{stem}_{target_lang}.srt"
            write_srt(srt_uz, translated)
            add_output("srt", "Tarjima SRT", srt_uz)

    if "transcript" in modes_to_render:
        emit("progress", message="Matnli transkript yozilmoqda", progress=0.61)
        txt = job_out_dir / f"{stem}_matn.txt"
        docx = job_out_dir / f"{stem}_matn.docx"
        write_txt_transcript(txt, display_original, translated)
        write_docx_transcript(docx, display_original, translated)
        add_output("txt", "Matn TXT", txt)
        add_output("docx", "Matn DOCX", docx)

    if "reading" in modes_to_render:
        emit("progress", message="O'qish uchun PDF tayyorlanmoqda", progress=0.63)
        blocks = build_reading_blocks(reading_source)
        title = reading_title(stem)
        meta = reading_meta(blocks, effective_lang)

        # Bitta ishda hamma variant chiqadi — qaysi biri qulay bo'lsa, o'sha
        # ishlatiladi. Og'ir qism (transkripsiya, tarjima, lug'at) allaqachon
        # bajarilgan, fayllarni yozish esa deyarli bepul.
        pdf = job_out_dir / f"{stem}_oqish.pdf"
        write_pdf_reading(pdf, title, blocks, meta)
        add_output("pdf", "PDF — faqat original", pdf)

        txt = job_out_dir / f"{stem}_oqish.txt"
        write_txt_reading(txt, title, blocks, meta)
        add_output("txt", "Matn TXT", txt)

        if translated:
            emit("progress", message="Tarjimali kitob (PDF) shakllantirilmoqda", progress=0.65)
            tr_blocks = build_reading_blocks(reading_translated or translated)

            pdf_par = job_out_dir / f"{stem}_oqish_tarjimali.pdf"
            write_pdf_reading(
                pdf_par, title, blocks, meta,
                translated=tr_blocks, layout="parallel",
            )
            add_output("pdf", "PDF — tarjimasi bilan", pdf_par)

            pdf_split = job_out_dir / f"{stem}_oqish_alohida.pdf"
            write_pdf_reading(
                pdf_split, title, blocks, meta,
                translated=tr_blocks, layout="split",
            )
            add_output("pdf", "PDF — tarjima alohida", pdf_split)

            tr_txt = job_out_dir / f"{stem}_oqish_tarjima.txt"
            write_txt_reading(
                tr_txt, f"{title} — tarjima",
                tr_blocks, reading_meta(tr_blocks, target_lang),
            )
            add_output("txt", "Tarjima TXT", tr_txt)

            # Yordamchi saytiga yuklash uchun — gap va so'z tarjimalari
            # faylning ichida bo'ladi, sayt tarjimonga murojaat qilmaydi.
            md = job_out_dir / f"{stem}_oqish.md"
            write_md_reading(
                md, title,
                build_sentence_pairs(reading_source, reading_translated or translated),
                reading_vocab_map(entries),
            )
            add_output("md", "Yordamchi uchun MD", md)

    if "vocabulary" in modes_to_render:
        emit("progress", message="Lug'at fayllari (DOCX, CSV) yozilmoqda", progress=0.67)
        txt = job_out_dir / f"{stem}_lugat.txt"
        docx = job_out_dir / f"{stem}_lugat.docx"
        csv = job_out_dir / f"{stem}_lugat.csv"
        write_txt_vocab(txt, entries)
        write_docx_vocab(docx, entries)
        write_csv_vocab(csv, entries)
        add_output("txt", "Lug'at TXT", txt)
        add_output("docx", "Lug'at DOCX", docx)
        add_output("csv", "Lug'at CSV (Anki/Quizlet)", csv)

    render_modes = [m for m in modes_to_render if m in VIDEO_MODES]
    n_render = max(1, len(render_modes))
    for i, render_mode in enumerate(render_modes):
        emit("progress", message=f"ASS tayyorlanmoqda: {render_mode}", progress=0.69)
        ass = job_out_dir / f"{stem}_{render_mode}.ass"
        # Konteyner formati tanlash:
        # - MKV: Softsub rejimlarida ASS subtitr uslublarini (ranglar, shriftlar,
        #   joylashuv) 100% buzmasdan saqlaydi va videoni qayta kodlamasdan 2 soniyada
        #   muxlaydi. Shuningdek, manba MKV bo'lsa konteyner o'zgartirilmaydi.
        # - MP4: Hardsub (videoga yopishtirilgan) rejimlarida barcha telefonlar,
        #   brauzerlar va ijtimoiy tarmoqlar uchun universal standart.
        pref_container = str(job.get("container", "")).strip().lower()
        if position == "center" and render_mode.startswith("softsub"):
            # MP4 uchun ASS mov_text ga aylantirilganda joylashuv yo'qoladi.
            out_suffix = ".mkv"
            if pref_container in {"mp4", ".mp4"}:
                emit("progress", message="O‘rta joylashuvni saqlash uchun MKV tanlandi", progress=0.69)
        elif pref_container in {"mkv", ".mkv"}:
            out_suffix = ".mkv"
        elif pref_container in {"mp4", ".mp4"}:
            out_suffix = ".mp4"
        elif render_mode.startswith("softsub") or video.suffix.lower() == ".mkv":
            out_suffix = ".mkv"
        else:
            out_suffix = ".mp4"
        out = job_out_dir / f"{stem}_{render_mode}{out_suffix}"
        # Render, kadr ko'rish va pleyer UCHALASI ham shu yozuvchidan
        # o'tadi — ko'rinish ajralib ketishi mumkin emas.
        _write_mode_ass(
            ass, data, render_mode, font_scale, position, sub_color, orig_style
        )
        add_output("ass", f"{render_mode} ASS", ass)
        # Render progressini bir necha video orasida bo'lib ko'rsatamiz.
        lo = 0.70 + (0.28 * i / n_render)
        hi = 0.70 + (0.28 * (i + 1) / n_render)
        if render_mode == "softsub":
            if data.translated and data.display_original:
                orig_ass = job_tmp / f"{stem}_orig_soft.ass"
                trans_ass = job_tmp / f"{stem}_trans_soft.ass"
                _write_mode_ass(orig_ass, data, "original", font_scale, position, sub_color, orig_style)
                _write_mode_ass(trans_ass, data, "translated", font_scale, position, sub_color, orig_style)
                attach_soft_subtitles(
                    video, trans_ass, out, secondary_sub=orig_ass,
                    progress_lo=lo, progress_hi=hi, label=render_mode,
                    lang1="uzb" if data.target_lang.startswith("uz") else data.target_lang,
                    title1="O'zbekcha (Tarjima)",
                    lang2="eng" if data.source_lang.startswith("en") else data.source_lang,
                    title2="Asl til (Original)",
                )
            else:
                attach_soft_subtitles(
                    video, ass, out, progress_lo=lo, progress_hi=hi, label=render_mode,
                )
        elif render_mode == "softsub_dual":
            dual_ass = job_tmp / f"{stem}_dual_soft.ass"
            _write_mode_ass(dual_ass, data, "dual", font_scale, position, sub_color, orig_style)
            attach_soft_subtitles(
                video, dual_ass, out,
                progress_lo=lo, progress_hi=hi, label=render_mode,
                lang1="und",
                title1="Ikki qatorli (Asl + Tarjima)",
            )
        elif render_mode == "softsub_translated":
            trans_ass = job_tmp / f"{stem}_trans_soft.ass"
            _write_mode_ass(trans_ass, data, "translated", font_scale, position, sub_color, orig_style)
            attach_soft_subtitles(
                video, trans_ass, out,
                progress_lo=lo, progress_hi=hi, label=render_mode,
                lang1="uzb" if data.target_lang.startswith("uz") else data.target_lang,
                title1="Tarjima subtitri",
            )
        elif render_mode == "softsub_original":
            orig_ass = job_tmp / f"{stem}_orig_soft.ass"
            _write_mode_ass(orig_ass, data, "original", font_scale, position, sub_color, orig_style)
            attach_soft_subtitles(
                video, orig_ass, out,
                progress_lo=lo, progress_hi=hi, label=render_mode,
                lang1="eng" if data.source_lang.startswith("en") else data.source_lang,
                title1="Asl til subtitri (Original)",
            )
        elif render_mode == "dubbing":
            from subtitr.dubbing import (
                build_speech_timeline_wav,
                create_dubbed_video,
                mix_dubbed_soundtrack,
                resolve_voice,
                separate_audio_stems,
                synthesize_all_segments,
            )
            dub_tmp = job_tmp / "dubbing"
            dub_tmp.mkdir(parents=True, exist_ok=True)
            dub_target = data.target_lang
            raw_voice = job.get("voice") or "uz-UZ-SardorNeural"

            # 1. AI Vokal izolyatsiyasi (Fon musiqasi va chet tili nutqini ajratish)
            emit("progress", message="AI Vokal izolyatsiyasi (Musiqa va effektlar tozalash)", progress=lo)
            bg_stem, vocals_stem = separate_audio_stems(
                video, dub_tmp,
                progress_cb=lambda p, msg: emit("progress", message=msg, progress=p),
                progress_lo=lo, progress_hi=lo + (hi - lo) * 0.35,
            )

            # 2. Studiya darajasidagi ovozlashtirish (Multi-voice va xarakterlar bilan)
            dub_segments = data.translated or data.display_original
            placed_clips = synthesize_all_segments(
                dub_segments, voice=raw_voice, work_dir=dub_tmp,
                progress_cb=lambda p, msg: emit("progress", message=msg, progress=p),
                progress_lo=lo + (hi - lo) * 0.35, progress_hi=lo + (hi - lo) * 0.80,
                target_lang=dub_target, reference_audio=vocals_stem,
            )

            # 3. Aniq vaqt o'qi bo'yicha yig'ish
            timeline_wav = dub_tmp / "speech_timeline.wav"
            total_dur = probe_duration_seconds(video)
            build_speech_timeline_wav(placed_clips, total_dur, timeline_wav)

            # 4. Kino soundtrack mikshingi
            emit("progress", message="Kino studiyasi mikshingi va audio mastering", progress=lo + (hi - lo) * 0.85)
            mixed_audio = dub_tmp / "dubbed_mixed.aac"
            ducking_vol = float(job["ducking"] if job.get("ducking") is not None else 0.18)
            mix_dubbed_soundtrack(
                video, timeline_wav, mixed_audio,
                ducking_volume=ducking_vol, dynamic=True,
                isolated_bg_wav=bg_stem,
            )

            # 5. Ko'p tilli audio yo'lakli video hosil qilish
            create_dubbed_video(
                video, mixed_audio, out,
                ass_subtitle_path=None, target_lang=dub_target,
                source_lang=data.source_lang, multi_track=True,
            )
        else:
            burn_subtitles(
                video, ass, out, progress_lo=lo, progress_hi=hi, label=render_mode,
                max_height=quality_height(quality), upscale=upscale,
            )
        add_output("video", f"{render_mode} video", out)

    # Vocab-li video rejimlar uchun lug'at faylini ham saqlab qo'yamiz.
    if needs_vocab and mode in {"dual_vocab", "original_vocab"}:
        txt = job_out_dir / f"{stem}_lugat.txt"
        if not txt.exists():
            write_txt_vocab(txt, entries)
        add_output("txt", "Lug'at TXT", txt)

    # Yordamchi (y.shamsiyev.uz) avtomatik yuklash yoqilgan bo'lsa — so'z turkumiga ajratib yuklaymiz.
    try:
        sentences = [seg.text for seg in (display_original or []) if getattr(seg, "text", "").strip()]
        uploaded_packs = auto_upload_for_video(video, sentences, effective_lang)
        if uploaded_packs:
            emit("progress", message=f"Yordamchiga {len(uploaded_packs)} ta lug'at paketi yuklandi", progress=0.99)
    except Exception as exc:
        import logging
        logging.getLogger("subtitr").warning("Yordamchiga avtomatik yuklashda xatolik: %s", exc)

    shutil.rmtree(job_tmp, ignore_errors=True)
    emit("progress", message="Yakunlandi", progress=1.0)
    return {
        "video": str(video),
        "mode": mode,
        "sourceLang": effective_lang,
        "targetLang": target_lang,
        "translator": provider,
        "transcriber": transcriber,
        "outputs": outputs,
        "outDir": str(job_out_dir),
        "usage": dict(job.get("usage") or USAGE),
    }


# Sessiya fayli ("prepare" natijasi) versiyasi. `_prepare_data` qaytargan
# tuzilma o'zgarganda SHUNI OSHIRING: eski fayl jimgina yarim ishlashdan
# ko'ra (masalan "rawEnd" yo'qligi sababli abzatslar noto'g'ri bo'linishi)
# tushunarli xato berib, foydalanuvchini qaytadan tayyorlashga yuborgani
# yaxshi.
#   1 — birinchi versiya (versiya raqami yo'q edi)
#   2 — segmentlarda "rawEnd" paydo bo'ldi
SESSION_VERSION = 2


def _load_session(session_path: str, segments_path: str | None = None) -> dict[str, Any]:
    """Seans faylini o'qiydi va (berilgan bo'lsa) tahrirlangan segmentlarni
    qo'yadi. `render_session` ham, `preview_frame` ham shuni ishlatadi."""
    data = _load_json(Path(session_path))
    if not isinstance(data, dict) or not data.get("segments"):
        raise RuntimeError("Seans fayli topilmadi yoki buzilgan.")
    version = int(data.get("sessionVersion", 1) or 1)
    if version != SESSION_VERSION:
        raise RuntimeError(
            f"Seans fayli eski ({version}-versiya, hozir {SESSION_VERSION}). "
            "Videoni qaytadan tayyorlang — matn va tarjima keshdan olinadi, "
            "AI'ga qayta so'rov ketmaydi."
        )
    if segments_path:
        edited = _load_json(Path(segments_path))
        if isinstance(edited, list) and edited:
            # Foydalanuvchi tahrirlagan segmentlar butunlay almashtiradi.
            data["segments"] = edited
    return data


def _visual_mode(data: "RenderData", render_mode: str | None) -> str:
    """Kuydiriladigan ko'rinish rejimini tanlaydi.

    Hujjat rejimlarida ("srt", "reading") kuydirilgan subtitr yo'q —
    ko'rish uchun eng to'liq ko'rinishni olamiz."""
    mode = render_mode or data.mode
    if mode == "all":
        return next((m for m in modes_for("all") if m in VIDEO_MODES), "dual_vocab")
    return mode if mode in VIDEO_MODES else "dual_vocab"


def _write_mode_ass(
    path: Path,
    data: "RenderData",
    mode: str,
    font_scale: float,
    position: str,
    sub_color: str,
    orig_style: str,
) -> Path:
    """Berilgan rejim uchun ASS yozadi — render, kadr ko'rish va pleyer
    UCHALASI ham shu funksiyadan o'tadi, shuning uchun ko'rinish bir xil."""
    write_ass(
        path,
        data.display_original,
        data.translated if mode in {
            "dual", "dual_vocab", "translated", "softsub", "softsub_dual", "softsub_translated", "dubbing",
        } else None,
        data.words if mode in {"original_vocab", "dual_vocab"} else None,
        data.vocab_map,
        data.width,
        data.height,
        font_scale=font_scale,
        position=position,
        trans_color=sub_color,
        orig_style=orig_style,
        show_original=mode not in {"translated", "softsub_translated"},
    )
    return path


def subtitle_file(
    session_path: str,
    out_path: str,
    segments_path: str | None = None,
    render_mode: str | None = None,
    font_scale: float = 1.0,
    position: str = "bottom",
    sub_color: str = "#FFE680",
    orig_style: str = "box",
) -> dict[str, Any]:
    """Seans uchun ASS faylini yozadi va yo'lini qaytaradi.

    Tahrirlash oynasidagi pleyer uchun: mpv ASS ni libass bilan O'ZI
    chizadi, shuning uchun jonli ko'rishda subtitr aynan kuydirilgandek
    chiqadi — alohida ko'rinish kodi yozish kerak emas."""
    ensure_dirs()
    job = _load_session(session_path, segments_path)
    data = _render_data(job)
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    mode = _visual_mode(data, render_mode)
    _write_mode_ass(out, data, mode, font_scale, position, sub_color, orig_style)
    return {"path": str(out), "mode": mode, "video": str(data.video)}


def preview_frame(
    session_path: str,
    at: float,
    out_path: str,
    segments_path: str | None = None,
    render_mode: str | None = None,
    font_scale: float = 1.0,
    position: str = "bottom",
    sub_color: str = "#FFE680",
    orig_style: str = "box",
    preview_height: int = 540,
) -> dict[str, Any]:
    """Berilgan soniyadan BITTA kadr chiqaradi, ustiga haqiqiy subtitr bilan.

    Ilova tahrirlash oynasida shuni ko'rsatadi: kuydirishni kutmasdan
    subtitr qanday chiqishini ko'rish mumkin — shrift, sariq quti,
    joylashuv va lug'at kartochkasi bilan. ASS `_render_data()` orqali
    renderning AYNAN o'zi bilan yasaladi, shuning uchun ko'rinish
    yakuniy videodan farq qilmaydi."""
    ensure_dirs()
    require_tool("ffmpeg")
    job = _load_session(session_path, segments_path)
    data = _render_data(job)

    mode = _visual_mode(data, render_mode)

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="preview_", dir=str(TMP_DIR)))
    try:
        ass = tmp_dir / "preview.ass"
        _write_mode_ass(
            ass, data, mode, font_scale, position, sub_color, orig_style
        )
        # `-ss` kirishdan OLDIN — tez qidirish. `-copyts` SHART: usiz ffmpeg
        # vaqtlarni 0 ga qaytaradi va `ass` filtri o'sha daqiqadagi subtitrni
        # topa olmaydi (kadr bo'sh chiqadi).
        filters = f"ass={ass.name}{ass_fonts_option()}"
        if preview_height and data.height > preview_height:
            filters += f",scale=-2:{preview_height}:flags=lanczos"
        proc = run(
            [
                FFMPEG, "-y", "-v", "error",
                "-ss", f"{max(0.0, at):.3f}", "-copyts",
                "-i", str(data.video),
                "-vf", filters,
                "-frames:v", "1", "-q:v", "2",
                str(out),
            ],
            cwd=tmp_dir,
        )
        if proc.returncode != 0 or not out.exists() or out.stat().st_size == 0:
            raise RuntimeError(
                "Kadr chiqarib bo'lmadi: " + (proc.stderr[-400:] or "noma'lum")
            )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    return {"path": str(out), "at": round(at, 3), "mode": mode}


def _session_path_for(job: dict[str, Any]) -> Path:
    d = CACHE_DIR / "sessions"
    d.mkdir(parents=True, exist_ok=True)
    # Provayder hisobi va kesh holati o'zgarsa ham ayni tahrir qayta ochiladi.
    fields = ("sessionVersion", "video", "mode", "sourceLang", "targetLang", "segments", "voice", "ducking")
    def identity(data: dict[str, Any]) -> list[Any]:
        return [data.get(field) for field in fields]

    stem = safe_stem(str(job.get("stem") or "session"))
    old_key = hashlib.sha1(str(job["video"]).encode("utf-8", "replace")).hexdigest()[:10]
    legacy = d / f"{stem}_{old_key}.json"
    previous = _load_json(legacy)
    if isinstance(previous, dict) and identity(previous) == identity(job):
        return legacy
    encoded = json.dumps(identity(job), ensure_ascii=False, sort_keys=True).encode("utf-8")
    return d / f"{stem}_{hashlib.sha256(encoded).hexdigest()[:32]}.json"


def prepare_session(video_value: str, mode: str, source_lang: str, target_lang: str,
                    quality: str | None = None, subtitle_path: str | None = None,
                    subtitle_offset: float = 0.0, voice: str | None = None,
                    ducking: float = 0.18, no_sidecar: bool = False) -> dict[str, Any]:
    """Renderlashdan OLDIN transkripsiya+tarjimani tayyorlab, seans faylига saqlaydi.
    Foydalanuvchi tarjimalarni ko'rib/tahrirlab, keyin `render` bilan yakunlaydi."""
    job = _prepare_data(video_value, mode, source_lang, target_lang, quality=quality,
                        subtitle_path=subtitle_path, subtitle_offset=subtitle_offset,
                        voice=voice, ducking=ducking, no_sidecar=no_sidecar)
    job["sessionVersion"] = SESSION_VERSION
    session_path = _session_path_for(job)
    with tempfile.NamedTemporaryFile(dir=session_path.parent, delete=False) as handle:
        temporary = Path(handle.name)
    try:
        temporary.write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
        temporary.replace(session_path)
    finally:
        temporary.unlink(missing_ok=True)
    return {
        "session": str(session_path),
        "video": job["video"],
        "mode": job["mode"],
        "sourceLang": job["sourceLang"],
        "targetLang": job["targetLang"],
        "transcriber": job["transcriber"],
        "translator": job["translator"],
        "segments": job["segments"],
        "vocabCount": len(job.get("vocab") or []),
    }


def render_session(
    session_path: str,
    segments_path: str | None = None,
    font_scale: float = 1.0,
    position: str = "bottom",
    sub_color: str = "#FFE680",
    orig_style: str = "box",
    quality: str | None = None,
    upscale: bool = False,
    container: str = "auto",
) -> dict[str, Any]:
    """Seans faylini (va agar berilgan bo'lsa, tahrirlangan segmentlarni) o'qib,
    videoni renderlaydi."""
    data = _load_session(session_path, segments_path)
    if container and container != "auto":
        data["container"] = container
    return _render_outputs(
        data, font_scale=font_scale, position=position,
        sub_color=sub_color, orig_style=orig_style, quality=quality,
        upscale=upscale,
    )


def retranslate_session_segment(
    session_path: str,
    index: int,
    segments_path: str | None = None,
) -> dict[str, Any]:
    """Translate one editor line again while keeping immediate context.

    The caller may supply its unsaved editor list via segments_path.
    """
    data = _load_session(session_path, segments_path)
    segments = data.get("segments") or []
    if not isinstance(segments, list) or index < 0 or index >= len(segments):
        raise RuntimeError("Qayta tarjima qilinadigan subtitr qatori topilmadi")
    segment = segments[index]
    if not isinstance(segment, dict):
        raise RuntimeError("Subtitr qatori buzilgan")
    original = str(segment.get("original") or "").strip()
    if not original:
        raise RuntimeError("Bo'sh asl matnni tarjima qilib bo'lmaydi")
    before = [str(item.get("original") or "") for item in segments[max(0, index - 2):index]
              if isinstance(item, dict)]
    after = [str(item.get("original") or "") for item in segments[index + 1:index + 3]
             if isinstance(item, dict)]
    translated, provider = ai_translate_batch(
        [original],
        str(data.get("targetLang") or "uz"),
        source_lang=str(data.get("sourceLang") or ""),
        before=before,
        after=after,
    )
    value = (translated[0] if translated else "").strip()
    if not value:
        raise RuntimeError("AI bu qator uchun tarjima qaytarmadi")
    return {"index": index, "translated": value, "provider": provider}


def process(
    video_value: str,
    mode: str,
    source_lang: str,
    target_lang: str,
    font_scale: float = 1.0,
    position: str = "bottom",
    sub_color: str = "#FFE680",
    orig_style: str = "box",
    quality: str | None = None,
    upscale: bool = False,
    subtitle_path: str | None = None,
    subtitle_offset: float = 0.0,
    voice: str | None = None,
    ducking: float = 0.18,
    container: str = "auto",
    no_sidecar: bool = False,
) -> dict[str, Any]:
    job = _prepare_data(video_value, mode, source_lang, target_lang, quality=quality,
                        subtitle_path=subtitle_path, subtitle_offset=subtitle_offset,
                        voice=voice, ducking=ducking, no_sidecar=no_sidecar)
    if container and container != "auto":
        job["container"] = container
    return _render_outputs(
        job, font_scale=font_scale, position=position,
        sub_color=sub_color, orig_style=orig_style, quality=quality,
        upscale=upscale,
    )


# Zaxira ro'yxat — `desktop_requirements.txt` topilmaganda (masalan ilova
# faqat `subtitr/` paketi bilan ko'chirilgan bo'lsa) ishlatiladi.
FALLBACK_PACKAGES = [
    "python-dotenv>=1.0.0",
    "groq>=0.11.0",
    "openai>=1.40.0",
    "google-genai>=1.0.0",
    "anthropic>=0.40.0",
    "python-docx>=1.1.2",
    "reportlab>=4.0.0",
    "edge-tts>=7.0.0",
    # Lokal transkripsiya zaxirasi SHU paketdan keladi. Undan ham muhimi:
    # Groq yo'lidagi nutq tekshiruvi (`transcribe.speech_regions`,
    # `_speech_seconds_vad`) ham `faster_whisper.vad` ni import qiladi va
    # paket bo'lmasa jimgina `except` ga tushadi — ya'ni to'qilgan matnga
    # qarshi himoya butunlay o'chib qoladi, foydalanuvchi esa buni bilmaydi.
    "faster-whisper>=1.1.0",
]


def required_packages() -> list[str]:
    """O'rnatiladigan paketlar ro'yxati — `desktop_requirements.txt` dan.

    Build skripti ham aynan shu faylni ishlatadi (`linux/build.sh`), shuning
    uchun ro'yxat bitta joyda turadi. Ilgari u shu funksiya ichida qo'lda
    takrorlangan edi va `faster-whisper` o'sha nusxadan tushib qolgan edi."""
    try:
        raw = REQUIREMENTS_FILE.read_text(encoding="utf-8")
    except OSError:
        return list(FALLBACK_PACKAGES)
    packages: list[str] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        # Qator oxiridagi izoh ("paket>=1.0  # nima uchun") kesiladi.
        line = line.split(" #", 1)[0].strip()
        if line:
            packages.append(line)
    return packages or list(FALLBACK_PACKAGES)


def install_deps() -> None:
    if getattr(sys, 'frozen', False):
        emit("done", message="Dastur qadoqlangan, paketlar ichida mavjud")
        return

    packages = required_packages()
    # Debian/Ubuntu (PEP 668) tizim Python'iga `pip install --user` ni bloklaydi,
    # shuning uchun paketlar dastur yonidagi virtual muhitga o'rnatiladi.
    python = venv_python()
    if not python.exists():
        emit("progress", message="Virtual muhit yaratilmoqda", progress=0.05)
        proc = run([sys.executable, "-m", "venv", str(VENV_DIR)])
        if proc.returncode != 0:
            raise RuntimeError(
                (proc.stderr[-800:] or "venv yaratib bo'lmadi")
                + "\n(Ubuntu: `sudo apt install python3-venv` kerak bo'lishi mumkin)"
            )
    emit("progress", message="Python paketlar o'rnatilmoqda", progress=0.1)
    proc = run([str(python), "-m", "pip", "install", "--upgrade", *packages])
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr[-1000:] or "pip install xato")
    emit("done", message="Paketlar o'rnatildi")
