import 'dart:convert';
import 'dart:io';

import 'package:shared_preferences/shared_preferences.dart';

/// Interaktiv subtitr tarjima natijasi (so'z yoki gap uchun).
class InteractiveTranslationResult {
  const InteractiveTranslationResult({
    required this.sourceText,
    required this.translatedText,
    this.detectedSourceLang = '',
    this.partOfSpeech = '',
    this.alternatives = const [],
  });

  final String sourceText;
  final String translatedText;
  final String detectedSourceLang;
  final String partOfSpeech;
  final List<String> alternatives;
}

/// Subtitr qatoridagi bitta token (so'z va uning tinish belgilari).
class SubtitleWordToken {
  const SubtitleWordToken({
    required this.raw,
    required this.leadingPunct,
    required this.word,
    required this.trailingPunct,
  });

  final String raw;
  final String leadingPunct;
  final String word;
  final String trailingPunct;

  bool get hasWord => word.isNotEmpty;
}

/// Subtitr ustiga sichqoncha olib borilganda so'z va gaplarni tezkor tarjima
/// qiluvchi xizmat (kesh bilan).
class InteractiveTranslator {
  InteractiveTranslator._();
  static final InteractiveTranslator instance = InteractiveTranslator._();

  final Map<String, InteractiveTranslationResult> _cache = {};
  final HttpClient _http = HttpClient()
    ..connectionTimeout = const Duration(seconds: 5);

  /// ASS/HTML teglarini tozalab, toza o'qiladigan matn qaytaradi.
  static String cleanSubtitleText(String raw) {
    if (raw.isEmpty) return '';
    var text = raw.replaceAll(r'\N', '\n').replaceAll(r'\n', '\n');
    // ASS override teglari: {\c&HFFFFFF&}, {\an8}, va h.k.
    text = text.replaceAll(RegExp(r'\{[^}]*\}'), '');
    // HTML teglari: <i>, </i>, <font ...>
    text = text.replaceAll(RegExp(r'<[^>]*>'), '');
    return text.trim();
  }

  /// Qatorni so'z tokenlariga bo'ladi (tinish belgilarini ajratgan holda).
  static List<SubtitleWordToken> tokenizeLine(String line) {
    final parts = line.split(RegExp(r'\s+')).where((p) => p.isNotEmpty);
    final tokens = <SubtitleWordToken>[];
    final wordRe = RegExp(r'^([^\p{L}\p{N}]*)([\p{L}\p{N}\-’ʼ]+)(.*)$', unicode: true);

    for (final part in parts) {
      final m = wordRe.firstMatch(part);
      if (m != null) {
        tokens.add(
          SubtitleWordToken(
            raw: part,
            leadingPunct: m.group(1) ?? '',
            word: m.group(2) ?? '',
            trailingPunct: m.group(3) ?? '',
          ),
        );
      } else {
        tokens.add(
          SubtitleWordToken(
            raw: part,
            leadingPunct: part,
            word: '',
            trailingPunct: '',
          ),
        );
      }
    }
    return tokens;
  }

  Future<InteractiveTranslationResult?> translate(
    String text, {
    String targetLang = 'uz',
    String sourceLang = 'auto',
  }) async {
    final clean = text.trim();
    if (clean.isEmpty) return null;

    final cacheKey = '$sourceLang|$targetLang|${clean.toLowerCase()}';
    final cached = _cache[cacheKey];
    if (cached != null) return cached;

    try {
      final uri = Uri.https('translate.googleapis.com', '/translate_a/single', {
        'client': 'gtx',
        'sl': sourceLang.isEmpty ? 'auto' : sourceLang,
        'tl': targetLang,
        'dt': ['t', 'bd'],
        'q': clean,
      });

      final req = await _http.getUrl(uri);
      req.headers.set('User-Agent', 'SubtitrDesktop/1.1');
      final resp = await req.close().timeout(const Duration(seconds: 6));
      if (resp.statusCode != 200) return null;

      final body = await resp.transform(utf8.decoder).join();
      final parsed = parseGoogleTranslateResponse(clean, body);
      if (parsed != null) {
        if (_cache.length > 500) {
          _cache.remove(_cache.keys.first);
        }
        _cache[cacheKey] = parsed;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  /// Google Translate GTX JSON javobini tahlil qiladi (testlash uchun ochiq).
  static InteractiveTranslationResult? parseGoogleTranslateResponse(
    String sourceText,
    String jsonBody,
  ) {
    try {
      final data = jsonDecode(jsonBody);
      if (data is! List || data.isEmpty) return null;

      final sentences = data[0];
      final buffer = StringBuffer();
      if (sentences is List) {
        for (final item in sentences) {
          if (item is List && item.isNotEmpty && item[0] is String) {
            buffer.write(item[0]);
          }
        }
      }
      final translated = buffer.toString().trim();
      if (translated.isEmpty) return null;

      String detectedLang = '';
      if (data.length > 2 && data[2] is String) {
        detectedLang = data[2] as String;
      } else if (data.length > 3 && data[3] is String) {
        detectedLang = data[3] as String;
      }

      String pos = '';
      final alts = <String>[];
      if (data.length > 1 && data[1] is List) {
        for (final entry in data[1] as List) {
          if (entry is List && entry.isNotEmpty) {
            if (pos.isEmpty && entry[0] is String) {
              pos = entry[0] as String;
            }
            if (entry.length > 1 && entry[1] is List) {
              for (final w in entry[1] as List) {
                if (w is String &&
                    w.trim().isNotEmpty &&
                    w.trim().toLowerCase() != translated.toLowerCase() &&
                    !alts.contains(w.trim())) {
                  alts.add(w.trim());
                  if (alts.length >= 4) break;
                }
              }
            }
          }
          if (alts.length >= 4) break;
        }
      }

      return InteractiveTranslationResult(
        sourceText: sourceText,
        translatedText: translated,
        detectedSourceLang: detectedLang,
        partOfSpeech: pos,
        alternatives: alts,
      );
    } catch (_) {
      return null;
    }
  }
}

/// Vaqt oralig'iga ega bitta subtitr qatori (transkript paneli va gapma-gap sakrash uchun).
class SubtitleCue {
  const SubtitleCue({
    required this.index,
    required this.start,
    required this.end,
    required this.text,
  });

  final int index;
  final Duration start;
  final Duration end;
  final String text;
}

/// `.srt`, `.vtt` va `.ass`/`.ssa` fayllarni tezkor tahlil qiluvchi parser.
class SubtitleCueParser {
  static List<SubtitleCue> parseFile(String path) {
    try {
      final file = File(path);
      if (!file.existsSync()) return const [];
      final raw = file.readAsStringSync();
      final lower = path.toLowerCase();
      if (lower.endsWith('.ass') || lower.endsWith('.ssa')) {
        return parseAss(raw);
      }
      return parseSrtOrVtt(raw);
    } catch (_) {
      return const [];
    }
  }

  static Duration? _parseTimestamp(String raw) {
    final clean = raw.trim().replaceAll(',', '.');
    final parts = clean.split(':');
    try {
      if (parts.length == 3) {
        final h = int.parse(parts[0]);
        final m = int.parse(parts[1]);
        final secParts = parts[2].split('.');
        final s = int.parse(secParts[0]);
        final msStr = secParts.length > 1 ? secParts[1].padRight(3, '0').substring(0, 3) : '0';
        final ms = int.parse(msStr);
        return Duration(hours: h, minutes: m, seconds: s, milliseconds: ms);
      } else if (parts.length == 2) {
        final m = int.parse(parts[0]);
        final secParts = parts[1].split('.');
        final s = int.parse(secParts[0]);
        final msStr = secParts.length > 1 ? secParts[1].padRight(3, '0').substring(0, 3) : '0';
        final ms = int.parse(msStr);
        return Duration(minutes: m, seconds: s, milliseconds: ms);
      }
    } catch (_) {}
    return null;
  }

  static List<SubtitleCue> parseSrtOrVtt(String raw) {
    final cues = <SubtitleCue>[];
    final normalized = raw.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
    final blocks = normalized.split(RegExp(r'\n\s*\n'));
    final timeRe = RegExp(r'(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)');

    for (final block in blocks) {
      final lines = block.split('\n').map((l) => l.trimRight()).where((l) => l.trim().isNotEmpty).toList();
      if (lines.isEmpty) continue;
      int timeLineIdx = -1;
      RegExpMatch? match;
      for (int i = 0; i < lines.length && i < 2; i++) {
        match = timeRe.firstMatch(lines[i]);
        if (match != null) {
          timeLineIdx = i;
          break;
        }
      }
      if (match == null || timeLineIdx < 0) continue;
      final start = _parseTimestamp(match.group(1)!);
      final end = _parseTimestamp(match.group(2)!);
      if (start == null || end == null) continue;
      final body = lines.sublist(timeLineIdx + 1).join('\n');
      final clean = InteractiveTranslator.cleanSubtitleText(body);
      if (clean.isEmpty) continue;
      cues.add(SubtitleCue(index: cues.length, start: start, end: end, text: clean));
    }
    return cues;
  }

  static List<SubtitleCue> parseAss(String raw) {
    final cues = <SubtitleCue>[];
    final normalized = raw.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
    for (final line in normalized.split('\n')) {
      if (!line.startsWith('Dialogue:')) continue;
      final rest = line.substring('Dialogue:'.length).trimLeft();
      final fields = <String>[];
      int pos = 0;
      for (int i = 0; i < 9; i++) {
        final comma = rest.indexOf(',', pos);
        if (comma < 0) break;
        fields.add(rest.substring(pos, comma).trim());
        pos = comma + 1;
      }
      if (fields.length < 9) continue;
      final start = _parseTimestamp(fields[1]);
      final end = _parseTimestamp(fields[2]);
      if (start == null || end == null) continue;
      final style = fields[3].toLowerCase();
      if (style == 'vocabbg') continue;
      final clean = InteractiveTranslator.cleanSubtitleText(rest.substring(pos));
      if (clean.isEmpty) continue;
      cues.add(SubtitleCue(index: cues.length, start: start, end: end, text: clean));
    }
    cues.sort((a, b) => a.start.compareTo(b.start));
    return [
      for (int i = 0; i < cues.length; i++)
        SubtitleCue(index: i, start: cues[i].start, end: cues[i].end, text: cues[i].text),
    ];
  }

  /// Berilgan vaqt uchun aktiv subtitr qatori indeksini binary-search bilan topadi.
  static int findActiveCueIndex(List<SubtitleCue> cues, Duration position) {
    if (cues.isEmpty) return -1;
    int lo = 0;
    int hi = cues.length - 1;
    int best = -1;
    while (lo <= hi) {
      final mid = (lo + hi) >> 1;
      final cue = cues[mid];
      if (position < cue.start) {
        hi = mid - 1;
      } else if (position <= cue.end) {
        return mid;
      } else {
        best = mid;
        lo = mid + 1;
      }
    }
    if (best >= 0 && position >= cues[best].start && position <= cues[best].end) {
      return best;
    }
    return -1;
  }
}

/// Foydalanuvchi saqlagan so'z va uning video konteksti (Anki/CSV eksport uchun).
class SavedVocabItem {
  const SavedVocabItem({
    required this.word,
    required this.translation,
    this.partOfSpeech = '',
    this.contextLine = '',
    this.contextTranslation = '',
    this.videoName = '',
    required this.savedAtMs,
  });

  final String word;
  final String translation;
  final String partOfSpeech;
  final String contextLine;
  final String contextTranslation;
  final String videoName;
  final int savedAtMs;

  Map<String, dynamic> toJson() => {
        'word': word,
        'translation': translation,
        'pos': partOfSpeech,
        'contextLine': contextLine,
        'contextTranslation': contextTranslation,
        'videoName': videoName,
        'savedAtMs': savedAtMs,
      };

  factory SavedVocabItem.fromJson(Map<String, dynamic> json) {
    return SavedVocabItem(
      word: (json['word'] ?? '').toString(),
      translation: (json['translation'] ?? '').toString(),
      partOfSpeech: (json['pos'] ?? '').toString(),
      contextLine: (json['contextLine'] ?? '').toString(),
      contextTranslation: (json['contextTranslation'] ?? '').toString(),
      videoName: (json['videoName'] ?? '').toString(),
      savedAtMs: (json['savedAtMs'] as num?)?.toInt() ?? 0,
    );
  }
}

/// Saqlangan so'zlar ombori (SharedPreferences + Anki CSV eksport).
class SavedVocabStore {
  SavedVocabStore._();
  static final SavedVocabStore instance = SavedVocabStore._();
  static const _prefsKey = 'studio_saved_vocab_v1';

  Future<List<SavedVocabItem>> loadAll() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      if (raw == null || raw.isEmpty) return [];
      final decoded = jsonDecode(raw);
      if (decoded is! List) return [];
      return decoded
          .whereType<Map>()
          .map((m) => SavedVocabItem.fromJson(Map<String, dynamic>.from(m)))
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<SavedVocabItem>> saveWord(SavedVocabItem item) async {
    final list = await loadAll();
    list.removeWhere((e) => e.word.toLowerCase() == item.word.toLowerCase());
    list.insert(0, item);
    if (list.length > 500) {
      list.removeRange(500, list.length);
    }
    await _persist(list);
    return list;
  }

  Future<List<SavedVocabItem>> removeWord(String word) async {
    final list = await loadAll();
    list.removeWhere((e) => e.word.toLowerCase() == word.toLowerCase());
    await _persist(list);
    return list;
  }

  Future<void> _persist(List<SavedVocabItem> list) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefsKey, jsonEncode(list.map((e) => e.toJson()).toList()));
    } catch (_) {}
  }

  static String toCsv(List<SavedVocabItem> items) {
    String esc(String v) => '"${v.replaceAll('"', '""').replaceAll('\n', ' ')}"';
    final buf = StringBuffer('Word,Translation,PartOfSpeech,Sentence,SentenceTranslation,Video\n');
    for (final it in items) {
      buf.writeln(
        '${esc(it.word)},${esc(it.translation)},${esc(it.partOfSpeech)},'
        '${esc(it.contextLine)},${esc(it.contextTranslation)},${esc(it.videoName)}',
      );
    }
    return buf.toString();
  }
}

