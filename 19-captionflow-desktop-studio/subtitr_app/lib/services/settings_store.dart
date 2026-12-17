import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'desktop_processor_service.dart';
import 'key_store.dart';

/// Persists user-supplied API keys and optional model overrides.
///
/// Keys are stored locally with [SharedPreferences] (per-user, on Windows this
/// lives under the roaming AppData folder) and are injected into the Python
/// processor as environment variables at launch time. Nothing is shipped with
/// the app — every user enters their own keys.
class AppSettings {
  const AppSettings({
    this.groqApiKey = '',
    this.openaiApiKey = '',
    this.geminiApiKey = '',
    this.anthropicApiKey = '',
    this.groqWhisperModel = '',
    this.openaiModel = '',
    this.geminiModel = '',
    this.anthropicModel = '',
    this.preferredProvider = 'auto',
    this.preferredTranscriber = 'auto',
  });

  final String groqApiKey;
  final String openaiApiKey;
  final String geminiApiKey;
  final String anthropicApiKey;
  final String groqWhisperModel;
  final String openaiModel;
  final String geminiModel;
  final String anthropicModel;
  final String preferredProvider; // 'auto', 'openai', 'claude', 'gemini', 'groq'
  final String preferredTranscriber; // 'auto', 'groq', 'faster_whisper'

  bool get hasAnyKey =>
      groqApiKey.trim().isNotEmpty ||
      openaiApiKey.trim().isNotEmpty ||
      geminiApiKey.trim().isNotEmpty ||
      anthropicApiKey.trim().isNotEmpty;

  /// Provider labels that are currently configured (non-empty key).
  List<String> get configuredProviders => [
    if (groqApiKey.trim().isNotEmpty) 'Groq',
    if (openaiApiKey.trim().isNotEmpty) 'OpenAI',
    if (geminiApiKey.trim().isNotEmpty) 'Gemini',
    if (anthropicApiKey.trim().isNotEmpty) 'Claude',
  ];

  /// Maps the saved settings to the environment variables the Python
  /// processor reads.
  Map<String, String> toEnvironment() {
    String t(String v) => v.trim();
    return <String, String>{
      // API keys — empty disables that provider (won't inherit a system key).
      'GROQ_API_KEY': t(groqApiKey),
      'OPENAI_API_KEY': t(openaiApiKey),
      'GEMINI_API_KEY': t(geminiApiKey),
      'ANTHROPIC_API_KEY': t(anthropicApiKey),
      // Model overrides — empty falls back to the processor's default model.
      'GROQ_WHISPER_MODEL': t(groqWhisperModel),
      'OPENAI_MODEL': t(openaiModel),
      'GEMINI_MODEL': t(geminiModel),
      'ANTHROPIC_MODEL': t(anthropicModel),
      // Preferred provider overrides
      if (preferredProvider.isNotEmpty && preferredProvider != 'auto')
        'PREFERRED_TRANSLATE_PROVIDER': t(preferredProvider),
      if (preferredTranscriber.isNotEmpty && preferredTranscriber != 'auto')
        'PREFERRED_TRANSCRIBER': t(preferredTranscriber),
      // Pin to official endpoints so a user's key is never routed through an
      // inherited proxy base URL.
      'ANTHROPIC_BASE_URL': 'https://api.anthropic.com',
      'OPENAI_BASE_URL': 'https://api.openai.com/v1',
    };
  }

  AppSettings copyWith({
    String? groqApiKey,
    String? openaiApiKey,
    String? geminiApiKey,
    String? anthropicApiKey,
    String? groqWhisperModel,
    String? openaiModel,
    String? geminiModel,
    String? anthropicModel,
    String? preferredProvider,
    String? preferredTranscriber,
  }) {
    return AppSettings(
      groqApiKey: groqApiKey ?? this.groqApiKey,
      openaiApiKey: openaiApiKey ?? this.openaiApiKey,
      geminiApiKey: geminiApiKey ?? this.geminiApiKey,
      anthropicApiKey: anthropicApiKey ?? this.anthropicApiKey,
      groqWhisperModel: groqWhisperModel ?? this.groqWhisperModel,
      openaiModel: openaiModel ?? this.openaiModel,
      geminiModel: geminiModel ?? this.geminiModel,
      anthropicModel: anthropicModel ?? this.anthropicModel,
      preferredProvider: preferredProvider ?? this.preferredProvider,
      preferredTranscriber: preferredTranscriber ?? this.preferredTranscriber,
    );
  }
}

/// Subtitle appearance preferences (passed to the processor as run args, not
/// environment variables).
class AppearanceSettings {
  const AppearanceSettings({
    this.fontScale = 1.0,
    this.position = 'bottom',
    this.subColor = '#39FF14',
    this.origStyle = 'box',
    this.quality = '1080',
    this.upscale = false,
    this.container = 'auto',
  });

  final double fontScale; // 0.85 kichik, 1.0 o'rta, 1.2 katta
  final String position; // 'bottom' | 'center' | 'top'
  final String subColor; // tarjima qatori rangi (hex)
  final String origStyle; // asl matn uslubi: 'box' (sariq quti) yoki 'plain'
  final String quality; // video sifati: '720' | '1080' | '1440' | '2160'
  // Manba past sifatli bo'lsa ham tanlangan o'lchamga kattalashtirish.
  // Tasvirga tafsilot qo'shmaydi, lekin subtitr matni yangi o'lchamda
  // vektor sifatida chizilib, ancha tiniq chiqadi.
  final bool upscale;
  final String container; // 'auto' | 'mp4' | 'mkv'

  AppearanceSettings copyWith({
    double? fontScale,
    String? position,
    String? subColor,
    String? origStyle,
    String? quality,
    bool? upscale,
    String? container,
  }) {
    return AppearanceSettings(
      fontScale: fontScale ?? this.fontScale,
      position: position ?? this.position,
      subColor: subColor ?? this.subColor,
      origStyle: origStyle ?? this.origStyle,
      quality: quality ?? this.quality,
      upscale: upscale ?? this.upscale,
      container: container ?? this.container,
    );
  }
}

/// A reusable job configuration. API keys are deliberately excluded: presets
/// describe output choices only and can safely be stored in preferences.
class JobPreset {
  const JobPreset({
    required this.name,
    required this.mode,
    required this.source,
    required this.target,
    required this.appearance,
    required this.subtitleOffset,
    this.voice = 'uz-UZ-SardorNeural',
    this.ducking = 0.18,
  });

  final String name;
  final String mode;
  final String source;
  final String target;
  final AppearanceSettings appearance;
  final double subtitleOffset;
  final String voice;
  final double ducking;

  Map<String, Object> toJson() => {
    'name': name,
    'mode': mode,
    'source': source,
    'target': target,
    'fontScale': appearance.fontScale,
    'position': appearance.position,
    'subColor': appearance.subColor,
    'origStyle': appearance.origStyle,
    'quality': appearance.quality,
    'upscale': appearance.upscale,
    'subtitleOffset': subtitleOffset,
    'voice': voice,
    'ducking': ducking,
  };

  factory JobPreset.fromJson(Map<String, dynamic> json) => JobPreset(
    name: json['name'] as String? ?? '',
    mode: json['mode'] as String? ?? 'dual_vocab',
    source: json['source'] as String? ?? 'auto',
    target: json['target'] as String? ?? 'uz',
    appearance: AppearanceSettings(
      fontScale: (json['fontScale'] as num?)?.toDouble() ?? 1,
      position: json['position'] as String? ?? 'bottom',
      subColor: json['subColor'] as String? ?? '#39FF14',
      origStyle: json['origStyle'] as String? ?? 'box',
      quality: json['quality'] as String? ?? '1080',
      upscale: json['upscale'] as bool? ?? false,
    ),
    subtitleOffset: (json['subtitleOffset'] as num?)?.toDouble() ?? 0,
    voice: json['voice'] as String? ?? 'uz-UZ-SardorNeural',
    ducking: (json['ducking'] as num?)?.toDouble() ?? 0.18,
  );
}

class SettingsStore {
  SettingsStore({KeyStore? keyStore}) : _keys = keyStore ?? KeyStore();

  /// API kalitlar SharedPreferences da EMAS — uning JSON fayli hamma
  /// o'qiydigan ruxsat bilan yaratiladi. `KeyStore` ni ko'ring.
  final KeyStore _keys;

  static const _kGroq = 'groq_api_key';
  static const _kOpenai = 'openai_api_key';
  static const _kGemini = 'gemini_api_key';
  static const _kAnthropic = 'anthropic_api_key';
  static const _kGroqModel = 'groq_whisper_model';
  static const _kOpenaiModel = 'openai_model';
  static const _kGeminiModel = 'gemini_model';
  static const _kAnthropicModel = 'anthropic_model';
  static const _kPreferredProvider = 'preferred_provider';
  static const _kPreferredTranscriber = 'preferred_transcriber';

  static const _keyNames = [_kGroq, _kOpenai, _kGemini, _kAnthropic];

  Future<AppSettings> load() async {
    final prefs = await SharedPreferences.getInstance();
    var keys = await _keys.read();
    if (keys.isEmpty) {
      keys = await _keys.migrateLegacyLinuxApplicationId();
    }
    if (keys.isEmpty) {
      // Yangilanishdan oldin kiritilgan kalitlar hali eski (hamma
      // o'qiydigan) faylda — bir marta ko'chirib, eskisini tozalaymiz.
      final migrated = await _keys.migrateFrom({
        for (final name in _keyNames) name: prefs.getString(name),
      });
      if (migrated.isNotEmpty) {
        for (final name in _keyNames) {
          await prefs.remove(name);
        }
        keys = migrated;
      }
    }
    return AppSettings(
      groqApiKey: keys[_kGroq] ?? '',
      openaiApiKey: keys[_kOpenai] ?? '',
      geminiApiKey: keys[_kGemini] ?? '',
      anthropicApiKey: keys[_kAnthropic] ?? '',
      groqWhisperModel: prefs.getString(_kGroqModel) ?? '',
      openaiModel: prefs.getString(_kOpenaiModel) ?? '',
      geminiModel: prefs.getString(_kGeminiModel) ?? '',
      anthropicModel: prefs.getString(_kAnthropicModel) ?? '',
      preferredProvider: prefs.getString(_kPreferredProvider) ?? 'auto',
      preferredTranscriber: prefs.getString(_kPreferredTranscriber) ?? 'auto',
    );
  }

  Future<void> save(AppSettings settings) async {
    final prefs = await SharedPreferences.getInstance();
    await _keys.write({
      _kGroq: settings.groqApiKey,
      _kOpenai: settings.openaiApiKey,
      _kGemini: settings.geminiApiKey,
      _kAnthropic: settings.anthropicApiKey,
    });
    for (final name in _keyNames) {
      await prefs.remove(name);
    }
    await prefs.setString(_kGroqModel, settings.groqWhisperModel.trim());
    await prefs.setString(_kOpenaiModel, settings.openaiModel.trim());
    await prefs.setString(_kGeminiModel, settings.geminiModel.trim());
    await prefs.setString(_kAnthropicModel, settings.anthropicModel.trim());
    await prefs.setString(_kPreferredProvider, settings.preferredProvider);
    await prefs.setString(_kPreferredTranscriber, settings.preferredTranscriber);
  }

  Future<Map<String, String>> loadJobPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    return {
      'mode': prefs.getString('job_mode') ?? 'dual_vocab',
      'source': prefs.getString('job_source') ?? 'auto',
      'target': prefs.getString('job_target') ?? 'uz',
      'voice': prefs.getString('job_voice') ?? 'uz-UZ-SardorNeural',
      'ducking': prefs.getString('job_ducking') ?? '0.18',
    };
  }

  Future<void> saveJobPrefs({
    required String mode,
    required String source,
    required String target,
    String? voice,
    double? ducking,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('job_mode', mode);
    await prefs.setString('job_source', source);
    await prefs.setString('job_target', target);
    if (voice != null) await prefs.setString('job_voice', voice);
    if (ducking != null) await prefs.setString('job_ducking', ducking.toString());
  }

  /// Returns true at most once per [minInterval] (default: 1 day). Used to
  /// throttle the yt-dlp self-update so it runs on the first launch of the day
  /// but not on every app start.
  ///
  /// The caller must invoke [markYtDlpUpdated] after a successful update so
  /// that the throttle window starts from the moment the update actually
  /// finished, not from the moment we decided to try.
  Future<bool> shouldUpdateYtDlp({
    Duration minInterval = const Duration(days: 1),
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final last = prefs.getInt('ytdlp_last_update_ms') ?? 0;
    final now = DateTime.now().millisecondsSinceEpoch;
    if (now - last < minInterval.inMilliseconds) return false;
    return true;
  }

  /// Records that a yt-dlp update succeeded. Call after [updateYtDlp] returns
  /// successfully so the next [shouldUpdateYtDlp] check measures from this
  /// point.
  Future<void> markYtDlpUpdated() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(
      'ytdlp_last_update_ms',
      DateTime.now().millisecondsSinceEpoch,
    );
  }

  Future<AppearanceSettings> loadAppearance() async {
    final prefs = await SharedPreferences.getInstance();
    return AppearanceSettings(
      fontScale: prefs.getDouble('sub_font_scale') ?? 1.0,
      position: prefs.getString('sub_position') ?? 'bottom',
      subColor: prefs.getString('sub_color') ?? '#39FF14',
      origStyle: prefs.getString('sub_orig_style') ?? 'box',
      quality: prefs.getString('sub_quality') ?? '1080',
      upscale: prefs.getBool('sub_upscale') ?? false,
      container: prefs.getString('sub_container') ?? 'auto',
    );
  }

  Future<void> saveAppearance(AppearanceSettings a) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble('sub_font_scale', a.fontScale);
    await prefs.setString('sub_position', a.position);
    await prefs.setString('sub_color', a.subColor);
    await prefs.setString('sub_orig_style', a.origStyle);
    await prefs.setString('sub_quality', a.quality);
    await prefs.setBool('sub_upscale', a.upscale);
    await prefs.setString('sub_container', a.container);
  }

  static const _kLastResult = 'last_processor_result';
  static const _kJobPresets = 'job_presets_v1';

  Future<List<JobPreset>> loadPresets() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kJobPresets);
    if (raw == null || raw.isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded
          .whereType<Map>()
          .map((v) => JobPreset.fromJson(Map<String, dynamic>.from(v)))
          .where((v) => v.name.trim().isNotEmpty)
          .toList(growable: false);
    } catch (_) {
      return const [];
    }
  }

  Future<void> savePreset(JobPreset preset) async {
    final prefs = await SharedPreferences.getInstance();
    final presets = (await loadPresets())
        .where((item) => item.name.toLowerCase() != preset.name.toLowerCase())
        .toList();
    presets.add(preset);
    await prefs.setString(
      _kJobPresets,
      jsonEncode(presets.map((v) => v.toJson()).toList()),
    );
  }

  Future<void> deletePreset(String name) async {
    final prefs = await SharedPreferences.getInstance();
    final presets = (await loadPresets())
        .where((item) => item.name != name)
        .map((v) => v.toJson())
        .toList();
    await prefs.setString(_kJobPresets, jsonEncode(presets));
  }

  /// Remembers the most recently finished job's result so it is still shown
  /// when the app is reopened (instead of starting from an empty screen).
  Future<void> saveLastResult(ProcessorResult result) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kLastResult, jsonEncode(result.toJson()));
  }

  /// Returns `null` when nothing was saved yet or the saved JSON is corrupt.
  Future<ProcessorResult?> loadLastResult() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kLastResult);
    if (raw == null || raw.isEmpty) return null;
    try {
      return ProcessorResult.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }
}
