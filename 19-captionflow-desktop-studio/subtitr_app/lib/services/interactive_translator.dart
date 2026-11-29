import 'dart:convert';
import 'dart:io';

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

