import 'dart:async';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/studio_media_file.dart';
import '../services/interactive_translator.dart';
import '../services/playback_store.dart';
import 'document_viewer.dart';
import 'subtitle_player.dart' show playerAvailable;

export '../models/studio_media_file.dart';

/// Aspect ratio variantlari
enum VideoAspectRatioMode {
  fitMode('Asl (Fit)', BoxFit.contain),
  fillMode("To'ldirish (Fill)", BoxFit.cover),
  widescreen('16:9', BoxFit.contain, 16 / 9),
  standard('4:3', BoxFit.contain, 4 / 3);

  const VideoAspectRatioMode(this.label, this.boxFit, [this.aspectRatio]);
  final String label;
  final BoxFit boxFit;
  final double? aspectRatio;
}

/// Tayyor yoki tanlangan videolarni alohida modal dialogda ko'rish oynasi.
class InAppVideoPlayerDialog extends StatefulWidget {
  const InAppVideoPlayerDialog({
    super.key,
    required this.videoPath,
    this.subtitlePath,
    this.title,
    this.onOpenExternal,
  });

  final String videoPath;
  final String? subtitlePath;
  final String? title;
  final VoidCallback? onOpenExternal;

  static Future<void> show(
    BuildContext context, {
    required String videoPath,
    String? subtitlePath,
    String? title,
    Future<void> Function(String path)? onOpenExternal,
  }) async {
    if (!playerAvailable) {
      if (onOpenExternal != null) {
        await onOpenExternal(videoPath);
      }
      return;
    }

    await showDialog<void>(
      context: context,
      barrierDismissible: true,
      barrierColor: Colors.black.withValues(alpha: 0.88),
      builder: (ctx) => InAppVideoPlayerDialog(
        videoPath: videoPath,
        subtitlePath: subtitlePath,
        title: title,
        onOpenExternal: onOpenExternal == null ? null : () => onOpenExternal(videoPath),
      ),
    );
  }

  @override
  State<InAppVideoPlayerDialog> createState() => _InAppVideoPlayerDialogState();
}

class _InAppVideoPlayerDialogState extends State<InAppVideoPlayerDialog> {
  bool _isFullscreen = false;

  void _toggleFullscreen() {
    setState(() => _isFullscreen = !_isFullscreen);
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final dialogWidth = _isFullscreen ? size.width : (size.width * 0.90).clamp(640.0, 1340.0);
    final dialogHeight = _isFullscreen ? size.height : (size.height * 0.90).clamp(440.0, 880.0);

    return Dialog(
      backgroundColor: Colors.black,
      insetPadding: _isFullscreen ? EdgeInsets.zero : const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(_isFullscreen ? 0 : 16),
        side: BorderSide(color: _isFullscreen ? Colors.transparent : const Color(0xFF26262B)),
      ),
      clipBehavior: Clip.antiAlias,
      child: SizedBox(
        width: dialogWidth,
        height: dialogHeight,
        child: StudioVideoPlayer(
          videoPath: widget.videoPath,
          subtitlePath: widget.subtitlePath,
          title: widget.title,
          onClose: () => Navigator.of(context).pop(),
          onOpenExternal: widget.onOpenExternal != null ? (p) => widget.onOpenExternal!() : null,
          isFullscreen: _isFullscreen,
          onToggleFullscreen: _toggleFullscreen,
          headerLeading: const Icon(Icons.movie_filter_rounded, color: Color(0xFF38BDF8), size: 20),
        ),
      ),
    );
  }
}

typedef LiveCaptionGenerator = Future<String?> Function(
  String videoPath, {
  String targetLang,
  void Function(String message)? onProgress,
});

/// Asosiy oynaning o'ng tomonida to'g'ridan-to'g'ri integratsiya qilingan
/// video va hujjatlar studiyasi (Dropdown orqali boshqa materiallarga o'tish imkoni bilan).
class EmbeddedVideoPlayer extends StatefulWidget {
  const EmbeddedVideoPlayer({
    super.key,
    required this.videoPath,
    this.subtitlePath,
    this.title,
    required this.onClose,
    this.onOpenExternal,
    this.siblingFiles,
    this.isFullscreen = false,
    this.onFullscreenChanged,
    this.onGenerateLiveCaption,
    this.onCancelLiveCaption,
  });

  final String videoPath;
  final String? subtitlePath;
  final String? title;
  final VoidCallback onClose;
  final ValueChanged<String>? onOpenExternal;
  final List<StudioMediaFile>? siblingFiles;
  final bool isFullscreen;
  final ValueChanged<bool>? onFullscreenChanged;
  final LiveCaptionGenerator? onGenerateLiveCaption;
  final VoidCallback? onCancelLiveCaption;

  @override
  State<EmbeddedVideoPlayer> createState() => _EmbeddedVideoPlayerState();
}

class _EmbeddedVideoPlayerState extends State<EmbeddedVideoPlayer> {
  bool _localFullscreen = false;
  bool get _isFullscreen =>
      widget.onFullscreenChanged != null ? widget.isFullscreen : _localFullscreen;
  late String _currentPath;
  String? _currentSubtitlePath;
  List<StudioMediaFile> _files = const [];

  @override
  void initState() {
    super.initState();
    _currentPath = widget.videoPath;
    _currentSubtitlePath = widget.subtitlePath;
    _loadFiles();
  }

  @override
  void didUpdateWidget(covariant EmbeddedVideoPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.videoPath != widget.videoPath ||
        oldWidget.subtitlePath != widget.subtitlePath) {
      _currentPath = widget.videoPath;
      _currentSubtitlePath = widget.subtitlePath;
      _loadFiles();
    }
  }

  void _loadFiles() {
    if (widget.siblingFiles != null && widget.siblingFiles!.isNotEmpty) {
      _files = widget.siblingFiles!;
    } else {
      _files = StudioMediaFile.discover(widget.videoPath);
    }
    if (StudioMediaFile.categorize(_currentPath) == StudioFileCategory.video &&
        _currentSubtitlePath == null) {
      final sub = _files
          .where((f) => f.category == StudioFileCategory.subtitle)
          .firstOrNull;
      if (sub != null) {
        _currentSubtitlePath = sub.path;
      }
    }
  }

  void _selectFile(StudioMediaFile file) {
    setState(() {
      _currentPath = file.path;
      if (file.isVideo) {
        final sub = _files
            .where((f) => f.category == StudioFileCategory.subtitle)
            .firstOrNull;
        _currentSubtitlePath = sub?.path;
      }
    });
  }

  void _toggleFullscreen() {
    final next = !_isFullscreen;
    if (widget.onFullscreenChanged != null) {
      widget.onFullscreenChanged!(next);
    } else {
      setState(() => _localFullscreen = next);
    }
  }

  Widget _buildHeaderLeading(BuildContext context) {
    final activeFile = _files.where((f) => f.path == _currentPath).firstOrNull;
    final fallbackName = File(_currentPath).uri.pathSegments.isNotEmpty
        ? File(_currentPath).uri.pathSegments.last
        : _currentPath;
    final currentTitle = activeFile?.displayName ?? fallbackName;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        OutlinedButton.icon(
          onPressed: _isFullscreen ? _toggleFullscreen : widget.onClose,
          icon: const Icon(Icons.arrow_back_rounded, size: 14),
          label: const Text("Boshqaruv paneli"),
          style: OutlinedButton.styleFrom(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            textStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
            side: const BorderSide(color: Color(0xFF33333C)),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            foregroundColor: const Color(0xFFE2E8F0),
            backgroundColor: const Color(0xFF14151B),
          ),
        ),
        const SizedBox(width: 8),
        if (_files.isNotEmpty)
          Theme(
            data: Theme.of(context).copyWith(
              cardColor: const Color(0xFF161722),
              popupMenuTheme: PopupMenuThemeData(
                color: const Color(0xFF161722),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                  side: const BorderSide(color: Color(0xFF2C2E3E)),
                ),
                elevation: 12,
              ),
            ),
            child: PopupMenuButton<StudioMediaFile>(
              tooltip: 'Fayllar va materiallar ro\'yxati',
              offset: const Offset(0, 36),
              onSelected: _selectFile,
              itemBuilder: (context) {
                return _files.map((file) {
                  final isSelected = file.path == _currentPath;
                  return PopupMenuItem<StudioMediaFile>(
                    value: file,
                    height: 40,
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: file.color.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Icon(file.icon, size: 16, color: file.color),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            file.displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                              color: isSelected ? const Color(0xFF38BDF8) : const Color(0xFFE2E8F0),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                          decoration: BoxDecoration(
                            color: file.color.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(4),
                            border: Border.all(color: file.color.withValues(alpha: 0.3)),
                          ),
                          child: Text(
                            file.badgeText,
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.w700,
                              color: file.color,
                            ),
                          ),
                        ),
                        if (isSelected) ...[
                          const SizedBox(width: 6),
                          const Icon(Icons.check_rounded, size: 16, color: Color(0xFF38BDF8)),
                        ],
                      ],
                    ),
                  );
                }).toList();
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: const Color(0xFF14151B),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: const Color(0xFF2E303E)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      activeFile?.icon ?? Icons.folder_open_rounded,
                      size: 14,
                      color: activeFile?.color ?? const Color(0xFF38BDF8),
                    ),
                    const SizedBox(width: 6),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 160),
                      child: Text(
                        currentTitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFFE2E8F0),
                        ),
                      ),
                    ),
                    if (_files.length > 1) ...[
                      const SizedBox(width: 4),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                        decoration: BoxDecoration(
                          color: const Color(0xFF282A3A),
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: Text(
                          '${_files.length}',
                          style: const TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF94A3B8),
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(width: 4),
                    const Icon(
                      Icons.keyboard_arrow_down_rounded,
                      size: 14,
                      color: Color(0xFF94A3B8),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isVideo = StudioMediaFile.categorize(_currentPath) == StudioFileCategory.video;
    final fileObj = _files.where((f) => f.path == _currentPath).firstOrNull;
    final activeTitle = fileObj?.displayName ?? widget.title;

    final Widget playerWidget;
    if (isVideo) {
      playerWidget = StudioVideoPlayer(
        key: ValueKey(_currentPath),
        videoPath: _currentPath,
        subtitlePath: _currentSubtitlePath,
        title: activeTitle,
        onClose: _isFullscreen ? _toggleFullscreen : widget.onClose,
        onOpenExternal: widget.onOpenExternal,
        isFullscreen: _isFullscreen,
        onToggleFullscreen: _toggleFullscreen,
        headerLeading: _buildHeaderLeading(context),
        onGenerateLiveCaption: widget.onGenerateLiveCaption,
        onCancelLiveCaption: widget.onCancelLiveCaption,
      );
    } else {
      playerWidget = DocumentViewer(
        key: ValueKey(_currentPath),
        filePath: _currentPath,
        title: activeTitle,
        onClose: _isFullscreen ? _toggleFullscreen : widget.onClose,
        onOpenExternal: widget.onOpenExternal,
        headerLeading: _buildHeaderLeading(context),
      );
    }

    if (_isFullscreen) {
      return Container(
        color: Colors.black,
        child: playerWidget,
      );
    }

    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF0A0A0C),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF222226)),
      ),
      clipBehavior: Clip.antiAlias,
      child: playerWidget,
    );
  }
}

/// Subtitr vizual uslubi va ko'rinish mavzulari
enum StudioSubtitleTheme {
  crystalWhite(
    id: 'crystal_white',
    label: "Tiniq Oq (Toza, Kontursiz)",
    textColor: "#FFFFFF",
    borderColor: "#000000",
    borderSize: 0.0,
    backColor: "#00000000",
    shadowOffset: 1.2,
    shadowColor: "#60000000",
    icon: Icons.contrast_rounded,
    badgeColor: Colors.white,
    overrideMode: 'strip',
  ),
  cinemaYellow(
    id: 'cinema_yellow',
    label: "Kino Sariq (Tiniq)",
    textColor: "#FFE600",
    borderColor: "#000000",
    borderSize: 0.0,
    backColor: "#00000000",
    shadowOffset: 1.2,
    shadowColor: "#60000000",
    icon: Icons.star_rounded,
    badgeColor: Color(0xFFFFD700),
    overrideMode: 'strip',
  ),
  thinOutline(
    id: 'thin_outline',
    label: "Nozik Kontur (0.8px)",
    textColor: "#FFFFFF",
    borderColor: "#1A1A1A",
    borderSize: 0.8,
    backColor: "#00000000",
    shadowOffset: 0.0,
    shadowColor: "#00000000",
    icon: Icons.border_clear_rounded,
    badgeColor: Color(0xFFE2E8F0),
    overrideMode: 'strip',
  ),
  darkBackdrop(
    id: 'dark_backdrop',
    label: "Qoraytirilgan Fon (Maksimal Kontrast)",
    textColor: "#FFFFFF",
    borderColor: "#000000",
    borderSize: 0.0,
    backColor: "#75000000", // Soft 45% dark translucent plate
    shadowOffset: 0.0,
    shadowColor: "#00000000",
    icon: Icons.crop_portrait_rounded,
    badgeColor: Color(0xFF94A3B8),
    overrideMode: 'strip',
  ),
  cyberGreen(
    id: 'cyber_green',
    label: "Kripto Neon (Tiniq)",
    textColor: "#39FF14",
    borderColor: "#000000",
    borderSize: 0.0,
    backColor: "#00000000",
    shadowOffset: 1.2,
    shadowColor: "#60000000",
    icon: Icons.bolt_rounded,
    badgeColor: Color(0xFF39FF14),
    overrideMode: 'strip',
  ),
  skyBlue(
    id: 'sky_blue',
    label: "Moviy Siyan (Tiniq)",
    textColor: "#38BDF8",
    borderColor: "#000000",
    borderSize: 0.0,
    backColor: "#00000000",
    shadowOffset: 1.2,
    shadowColor: "#60000000",
    icon: Icons.water_drop_rounded,
    badgeColor: Color(0xFF38BDF8),
    overrideMode: 'strip',
  ),
  aslAss(
    id: 'asl_ass',
    label: "Asl ASS Dizayni",
    textColor: "#FFFFFF",
    borderColor: "#000000",
    borderSize: 2.0,
    backColor: "#00000000",
    shadowOffset: 0.0,
    shadowColor: "#00000000",
    icon: Icons.auto_awesome_rounded,
    badgeColor: Color(0xFF94A3B8),
    overrideMode: 'scale',
  );

  const StudioSubtitleTheme({
    required this.id,
    required this.label,
    required this.textColor,
    required this.borderColor,
    required this.borderSize,
    required this.backColor,
    required this.shadowOffset,
    required this.shadowColor,
    required this.icon,
    required this.badgeColor,
    required this.overrideMode,
  });

  final String id;
  final String label;
  final String textColor;
  final String borderColor;
  final double borderSize;
  final String backColor;
  final double shadowOffset;
  final String shadowColor;
  final IconData icon;
  final Color badgeColor;
  final String overrideMode;

  static StudioSubtitleTheme fromId(String? id) {
    return StudioSubtitleTheme.values.firstWhere(
      (t) => t.id == id,
      orElse: () => StudioSubtitleTheme.crystalWhite,
    );
  }
}

/// Subtitr shrift o'lchami
enum StudioSubtitleScale {
  small(0.85, "Kichik (85%)"),
  normal(1.0, "Standart (100%)"),
  large(1.2, "Katta (120%)"),
  huge(1.4, "Ulkan (140%)");

  const StudioSubtitleScale(this.scale, this.label);
  final double scale;
  final String label;

  static StudioSubtitleScale fromScale(double? val) {
    if (val == null) return StudioSubtitleScale.normal;
    return StudioSubtitleScale.values.reduce(
      (a, b) => (a.scale - val).abs() < (b.scale - val).abs() ? a : b,
    );
  }
}

/// Subtitrning vertikal joylashuvi
enum StudioSubtitlePosition {
  bottom(100.0, 42, "Pastda"),
  middle(90.0, 85, "Balandroq"),
  top(10.0, 42, "Tepada");

  const StudioSubtitlePosition(this.subPos, this.marginY, this.label);
  final double subPos;
  final int marginY;
  final String label;

  static StudioSubtitlePosition fromName(String? name) {
    return StudioSubtitlePosition.values.firstWhere(
      (p) => p.name == name,
      orElse: () => StudioSubtitlePosition.bottom,
    );
  }
}

/// Professional darajadagi kino va subtitr ko'rish pleyeri:
/// - Kadr-ma-kadr ko'rish (Frame stepping: `,` va `.`)
/// - Tezlikni boshqarish (0.5x - 2.0x va `[` / `]`)
/// - Jonli subtitr sinxronlash / kechiktirish (-500ms .. +500ms va `Z` / `X`)
/// - 150% ovoz kuchaytirgich (Volume boost)
/// - A-B takrorlash (A-B loop) va video sikli (`R`)
/// - Kadr suratini olish (Instant screenshot `P` / 📸)
/// - Kadr proporsiyasini o'zgartirish (Fit, Fill, 16:9, 4:3)
/// - Ko'p audio trek (Asl ovoz / AI Dublyaj `A`)
/// - To'liq klaviatura tezkor tugmalari va OSD xabarnomalari
class StudioVideoPlayer extends StatefulWidget {
  const StudioVideoPlayer({
    super.key,
    required this.videoPath,
    this.subtitlePath,
    this.title,
    required this.onClose,
    this.onOpenExternal,
    this.isFullscreen = false,
    this.onToggleFullscreen,
    this.headerLeading,
    this.onGenerateLiveCaption,
    this.onCancelLiveCaption,
  });

  final String videoPath;
  final String? subtitlePath;
  final String? title;
  final VoidCallback onClose;
  final ValueChanged<String>? onOpenExternal;
  final bool isFullscreen;
  final VoidCallback? onToggleFullscreen;
  final Widget? headerLeading;
  final LiveCaptionGenerator? onGenerateLiveCaption;
  final VoidCallback? onCancelLiveCaption;

  @override
  State<StudioVideoPlayer> createState() => _StudioVideoPlayerState();
}

class _StudioVideoPlayerState extends State<StudioVideoPlayer> {
  Player? _player;
  VideoController? _video;
  bool _ready = false;
  String? _error;

  // Stream obunalari
  StreamSubscription<Tracks>? _tracksSub;
  StreamSubscription<Track>? _trackSub;
  StreamSubscription<Duration>? _posSub;
  StreamSubscription<Duration>? _durSub;
  StreamSubscription<bool>? _playingSub;
  StreamSubscription<double>? _volumeSub;
  StreamSubscription<double>? _rateSub;
  StreamSubscription<List<String>>? _subtitleTextSub;

  // Pleyer holati
  Tracks _tracks = const Tracks();
  Track _track = const Track();
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  bool _playing = false;
  double _volume = 100.0;
  double _rate = 1.0;
  bool _isMuted = false;
  double _volumeBeforeMute = 100.0;
  DateTime? _lastPosSaveTime;

  // Subtitr va dublyaj sozlamalari
  bool _subtitlesEnabled = true;
  double _subtitleDelaySec = 0.0;
  bool _isGeneratingLiveCaption = false;
  String _liveCaptionStatus = '';
  StudioSubtitleTheme _subTheme = StudioSubtitleTheme.crystalWhite;
  StudioSubtitleScale _subScale = StudioSubtitleScale.normal;
  StudioSubtitlePosition _subPosition = StudioSubtitlePosition.bottom;

  // Interaktiv subtitr (Language Reactor uslubida ustiga borganda to'xtatib tarjima qilish)
  bool _interactiveHoverEnabled = true;
  String _hoverTargetLang = 'uz';
  String _currentSubtitleText = '';
  bool _pausedBySubHover = false;
  Timer? _hoverResumeTimer;
  String? _hoveredWord;
  int? _hoveredTokenIndex;
  InteractiveTranslationResult? _wordTranslation;
  InteractiveTranslationResult? _lineTranslation;
  bool _translatingHover = false;
  int _hoverRequestSeq = 0;

  // Language Reactor: Transkript yon paneli, gapma-gap navigatsiya va Auto-Pause
  List<SubtitleCue> _cues = const [];
  int _activeCueIndex = -1;
  bool _showTranscriptSidebar = false;
  double _sidebarWidth = 320.0;
  bool _autoPausePerLine = false;
  int _lastAutoPausedCueIdx = -1;
  String _sidebarSearchQuery = '';
  final ScrollController _sidebarScrollController = ScrollController();
  final TextEditingController _sidebarSearchController = TextEditingController();
  Set<String> _savedWordsLower = {};
  String? _tempExtractedSrtPath;

  // A-B takrorlash va sikl
  Duration? _loopA;
  Duration? _loopB;
  bool _isLoopingVideo = false;

  // Ko'rinish va interfeys
  VideoAspectRatioMode _aspectRatioMode = VideoAspectRatioMode.fitMode;
  bool _showRemainingTime = false;
  bool _controlsVisible = true;
  Timer? _controlsHideTimer;

  // On-Screen Display (OSD)
  String? _osdText;
  IconData? _osdIcon;
  Timer? _osdTimer;
  bool _showOsd = false;

  final FocusNode _focusNode = FocusNode();

  String get _displayName {
    if (widget.title != null && widget.title!.isNotEmpty) {
      return widget.title!;
    }
    return File(widget.videoPath).uri.pathSegments.last;
  }

  String? _resolvedSubtitlePath;

  String? _resolveSubtitlePath() {
    if (widget.subtitlePath != null &&
        widget.subtitlePath!.isNotEmpty &&
        File(widget.subtitlePath!).existsSync()) {
      return widget.subtitlePath;
    }

    final videoFile = File(widget.videoPath);
    final dot = videoFile.path.lastIndexOf('.');
    if (dot <= 0) return null;

    final base = videoFile.path.substring(0, dot);
    final parent = videoFile.parent;
    final videoName = videoFile.uri.pathSegments.isNotEmpty
        ? videoFile.uri.pathSegments.last
        : '';
    final nameNoExt = videoName.contains('.')
        ? videoName.substring(0, videoName.lastIndexOf('.'))
        : videoName;

    // 1. Asl (original) subtitr fayllarini birinchi navbatda tekshiramiz
    final originalCandidates = [
      '${base}_original.srt',
      '${base}_original.ass',
      '${base}_uz.srt',
      '${base}_uz.ass',
      '${base}_orig.srt',
      '${base}_orig_soft.ass',
      '${base}_softsub_original.ass',
      '$base.srt',
      '$base.ass',
      '$base.vtt',
      '${base}_softsub.ass',
      '${base}_dual.ass',
    ];

    for (final c in originalCandidates) {
      if (File(c).existsSync()) {
        return c;
      }
    }

    // 2. out/ papkasidan qidirish
    final outDir = Directory('${parent.path}/out');
    if (outDir.existsSync()) {
      final outCandidates = [
        '${outDir.path}/${nameNoExt}_original.srt',
        '${outDir.path}/${nameNoExt}_original.ass',
        '${outDir.path}/${nameNoExt}_uz.srt',
        '${outDir.path}/${nameNoExt}_orig.srt',
        '${outDir.path}/$nameNoExt.srt',
        '${outDir.path}/$nameNoExt.ass',
        '${outDir.path}/${nameNoExt}_softsub_original.ass',
        '${outDir.path}/${nameNoExt}_softsub.ass',
      ];
      for (final c in outCandidates) {
        if (File(c).existsSync()) {
          return c;
        }
      }
    }

    // 3. Subtitr natijalar papkasi (~/Videos/Subtitr natijalar) dan qidirish
    final home = Platform.environment['HOME'] ?? '';
    final searchDirs = [
      if (home.isNotEmpty) Directory('$home/Videos/Subtitr natijalar/$nameNoExt'),
      if (home.isNotEmpty) Directory('$home/Videos/Subtitr natijalar'),
      if (home.isNotEmpty) Directory('$home/Subtitr natijalar/$nameNoExt'),
      Directory('${parent.path}/Subtitr natijalar/$nameNoExt'),
    ];

    for (final dir in searchDirs) {
      if (dir.existsSync()) {
        final candidates = [
          '${dir.path}/${nameNoExt}_original.srt',
          '${dir.path}/${nameNoExt}_original.ass',
          '${dir.path}/${nameNoExt}_uz.srt',
          '${dir.path}/${nameNoExt}_dual.ass',
          '${dir.path}/${nameNoExt}_softsub.ass',
          '${dir.path}/$nameNoExt.srt',
          '${dir.path}/$nameNoExt.ass',
        ];
        for (final c in candidates) {
          if (File(c).existsSync()) return c;
        }
      }
    }

    // 4. Sibling fayllar ro'yxatini tekshirish
    try {
      final siblings = StudioMediaFile.discover(widget.videoPath);
      final sub = siblings.where((f) => f.isSubtitle && File(f.path).existsSync()).firstOrNull;
      if (sub != null) return sub.path;
    } catch (_) {}

    return null;
  }

  bool get _hasSubtitles {
    final sub = _resolvedSubtitlePath ?? widget.subtitlePath;
    return sub != null && sub.isNotEmpty && File(sub).existsSync();
  }

  bool get _isImageFile {
    final lower = widget.videoPath.toLowerCase();
    return lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp') ||
        lower.endsWith('.gif');
  }

  bool get _isBurnedVideo {
    final lower = widget.videoPath.toLowerCase();
    if (lower.contains('softsub')) return false;
    return lower.contains('_dual.') ||
        lower.contains('_single.') ||
        lower.contains('_dual_vocab.') ||
        lower.contains('_original_vocab.') ||
        lower.contains('_original.') ||
        lower.contains('_translated.');
  }

  List<AudioTrack> get _realAudioTracks {
    return _tracks.audio.where((t) => t.id != 'auto' && t.id != 'no').toList();
  }

  List<SubtitleTrack> get _realSubtitleTracks {
    return _tracks.subtitle.where((t) => t.id != 'auto' && t.id != 'no').toList();
  }

  bool get _canToggleSubtitles =>
      !_isBurnedVideo &&
      (_hasSubtitles || _realSubtitleTracks.isNotEmpty || widget.onGenerateLiveCaption != null);

  @override
  void initState() {
    super.initState();
    _resolvedSubtitlePath = _resolveSubtitlePath();
    _subtitlesEnabled = !_isBurnedVideo;
    _loadSubtitlePreferences();
    _initPlayer();
  }

  @override
  void didUpdateWidget(StudioVideoPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.videoPath != oldWidget.videoPath ||
        widget.subtitlePath != oldWidget.subtitlePath) {
      _resolvedSubtitlePath = _resolveSubtitlePath();
      _subtitlesEnabled = !_isBurnedVideo;
      _loopA = null;
      _loopB = null;
      _subtitleDelaySec = 0.0;
      _loadMedia();
    }
  }

  Future<void> _initPlayer() async {
    try {
      final player = Player(
        configuration: const PlayerConfiguration(
          libass: true,
        ),
      );
      final video = VideoController(player);

      _tracksSub = player.stream.tracks.listen((tracks) {
        if (!mounted) return;
        final hadSubtitles = _realSubtitleTracks.isNotEmpty;
        setState(() => _tracks = tracks);
        if (!hadSubtitles && _subtitlesEnabled && _resolvedSubtitlePath == null) {
          final subs = tracks.subtitle.where((t) => t.id != 'auto' && t.id != 'no').toList();
          if (subs.isNotEmpty) {
            player.setSubtitleTrack(subs.first);
            _applySubtitleAppearance();
          }
        }
      });
      _trackSub = player.stream.track.listen((track) {
        if (mounted) setState(() => _track = track);
      });
      _posSub = player.stream.position.listen((pos) {
        if (!mounted) return;
        setState(() => _position = pos);

        // A-B Loop tekshiruvi
        if (_loopA != null && _loopB != null) {
          if (pos >= _loopB! || pos < _loopA!) {
            player.seek(_loopA!);
          }
        }

        // Aktiv subtitr qatori va gapma-gap Auto-Pause tekshiruvi
        if (_cues.isNotEmpty) {
          final delayMs = (_subtitleDelaySec * 1000).round();
          final effectivePos = pos - Duration(milliseconds: delayMs);
          final prevIdx = _activeCueIndex;
          final nextIdx = SubtitleCueParser.findActiveCueIndex(_cues, effectivePos);
          if (nextIdx != prevIdx) {
            setState(() => _activeCueIndex = nextIdx);
            if (_showTranscriptSidebar && nextIdx >= 0 && _sidebarSearchQuery.isEmpty) {
              _scrollSidebarToCue(nextIdx);
            }
          }
          if (_autoPausePerLine &&
              _playing &&
              !_pausedBySubHover &&
              prevIdx >= 0 &&
              nextIdx != prevIdx &&
              _lastAutoPausedCueIdx != prevIdx &&
              effectivePos >= _cues[prevIdx].end) {
            _lastAutoPausedCueIdx = prevIdx;
            player.pause();
            _showOSD("⏸ Gap tugadi (Space — davom | W — qayta)", Icons.pause_circle_outline_rounded);
          }
        }

        // Ko'rish vaqtini davriy ravishda saqlab borish (har 2 soniyada)
        final now = DateTime.now();
        if (_lastPosSaveTime == null ||
            now.difference(_lastPosSaveTime!).inSeconds >= 2) {
          _lastPosSaveTime = now;
          PlaybackPositionStore.instance.savePosition(
            widget.videoPath,
            pos,
            duration: _duration,
          );
        }
      });
      _durSub = player.stream.duration.listen((dur) {
        if (mounted) setState(() => _duration = dur);
      });
      _playingSub = player.stream.playing.listen((p) {
        if (mounted) {
          setState(() => _playing = p);
          if (p) {
            _startControlsHideTimer();
          } else {
            _showControlsPermanently();
            PlaybackPositionStore.instance.savePosition(
              widget.videoPath,
              _position,
              duration: _duration,
            );
          }
        }
      });
      _volumeSub = player.stream.volume.listen((v) {
        if (mounted) setState(() => _volume = v);
      });
      _rateSub = player.stream.rate.listen((r) {
        if (mounted) setState(() => _rate = r);
      });
      _subtitleTextSub = player.stream.subtitle.listen((lines) {
        if (!mounted) return;
        final joined = lines
            .map(InteractiveTranslator.cleanSubtitleText)
            .where((s) => s.isNotEmpty)
            .join('\n');
        if (joined != _currentSubtitleText) {
          setState(() {
            _currentSubtitleText = joined;
            if (!_pausedBySubHover) {
              _hoveredWord = null;
              _hoveredTokenIndex = null;
              _wordTranslation = null;
              _lineTranslation = null;
            }
          });
        }
      });

      // 150% ovoz kuchaytirgich va kristall sifatli subtitr dvijogi
      try {
        if (player.platform is NativePlayer) {
          final np = player.platform as NativePlayer;
          await np.setProperty('volume-max', '150.0');

          // Subtitr sifatini eng yuqori darajaga ko'tarish:
          await np.setProperty('sub-ass-vsfilter-blur-compat', 'no');
          await np.setProperty('sub-ass-scale-with-window', 'yes');
          await np.setProperty('sub-ass-hinting', 'native');
          await np.setProperty('sub-bold', 'yes');
          await np.setProperty('sub-ass-override', _subTheme.overrideMode);

          final fontsDir = _findFontsDirectory();
          if (fontsDir != null) {
            await np.setProperty('sub-fonts-dir', fontsDir);
          }
          await np.setProperty(
            'sub-font',
            'Montserrat Black, Montserrat, Inter, Roboto, sans-serif',
          );
          await np.setProperty('sub-font-size', '48');

          await _applySubtitleAppearance();
        }
      } catch (_) {}

      if (!mounted) {
        await player.dispose();
        return;
      }
      setState(() {
        _player = player;
        _video = video;
      });
      await _loadMedia();
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
      }
    }
  }

  Future<void> _loadMedia() async {
    if (_isImageFile) {
      if (mounted) {
        setState(() {
          _ready = true;
          _error = null;
        });
        _focusNode.requestFocus();
      }
      return;
    }

    final player = _player;
    if (player == null) return;
    try {
      final savedPos = await PlaybackPositionStore.instance.getSavedPosition(widget.videoPath);

      await player.open(
        Media(
          Uri.file(widget.videoPath).toString(),
          start: savedPos,
        ),
        play: true,
      );
      if (savedPos != null && savedPos.inSeconds >= 3) {
        await player.seek(savedPos);
      }
      final subPath = _resolvedSubtitlePath ?? _resolveSubtitlePath();
      if (subPath != null) _resolvedSubtitlePath = subPath;

      if (_subtitlesEnabled && subPath != null && File(subPath).existsSync()) {
        await player.setSubtitleTrack(
          SubtitleTrack.uri(Uri.file(subPath).toString()),
        );
      } else if (_subtitlesEnabled && _realSubtitleTracks.isNotEmpty) {
        await player.setSubtitleTrack(_realSubtitleTracks.first);
      } else {
        await player.setSubtitleTrack(SubtitleTrack.no());
      }
      await _applySubtitleAppearance();
      _loadSubtitleCues();
      _refreshSavedWordsSet();
      if (mounted) {
        setState(() {
          _ready = true;
          _error = null;
        });
        _focusNode.requestFocus();
        if (savedPos != null && savedPos.inSeconds >= 3) {
          _showOSD('Qolgan joyidan davom etilmoqda: ${_formatDuration(savedPos)}', Icons.history_rounded);
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
      }
    }
  }

  @override
  void dispose() {
    _controlsHideTimer?.cancel();
    _osdTimer?.cancel();
    _hoverResumeTimer?.cancel();
    _tracksSub?.cancel();
    _trackSub?.cancel();
    _posSub?.cancel();
    _durSub?.cancel();
    _playingSub?.cancel();
    _volumeSub?.cancel();
    _rateSub?.cancel();
    _subtitleTextSub?.cancel();
    _sidebarScrollController.dispose();
    _sidebarSearchController.dispose();
    if (_tempExtractedSrtPath != null) {
      try {
        File(_tempExtractedSrtPath!).deleteSync();
      } catch (_) {}
    }
    _focusNode.dispose();
    if (_position.inSeconds >= 3) {
      PlaybackPositionStore.instance.savePosition(
        widget.videoPath,
        _position,
        duration: _duration,
      );
    }
    _player?.dispose();
    super.dispose();
  }

  // --- OSD (On-Screen Display) xabarnomalari ---
  void _showOSD(String text, IconData icon) {
    _osdTimer?.cancel();
    if (mounted) {
      setState(() {
        _osdText = text;
        _osdIcon = icon;
        _showOsd = true;
      });
      _osdTimer = Timer(const Duration(milliseconds: 1400), () {
        if (mounted) setState(() => _showOsd = false);
      });
    }
  }

  // --- Boshqaruv panelini avto-yashirish ---
  void _startControlsHideTimer() {
    _controlsHideTimer?.cancel();
    if (_playing) {
      _controlsHideTimer = Timer(const Duration(milliseconds: 3200), () {
        if (mounted && _playing) {
          setState(() => _controlsVisible = false);
        }
      });
    }
  }

  void _onUserInteraction() {
    if (!_controlsVisible) {
      setState(() => _controlsVisible = true);
    }
    _startControlsHideTimer();
  }

  void _showControlsPermanently() {
    _controlsHideTimer?.cancel();
    setState(() => _controlsVisible = true);
  }

  // --- Pleyer amallari ---
  Future<void> _playOrPause() async {
    final player = _player;
    if (player == null) return;
    await player.playOrPause();
    _showOSD(_playing ? "Pauza" : "O'ynatish", _playing ? Icons.pause_rounded : Icons.play_arrow_rounded);
  }

  Future<void> _seekRelative(Duration delta) async {
    final player = _player;
    if (player == null) return;
    final target = _position + delta;
    final clamped = target < Duration.zero
        ? Duration.zero
        : (target > _duration && _duration > Duration.zero ? _duration : target);
    await player.seek(clamped);
    final sign = delta.isNegative ? '' : '+';
    final sec = delta.inSeconds != 0 ? '${delta.inSeconds}s' : '${delta.inMilliseconds}ms';
    _showOSD(
      "$sign$sec (${_formatDuration(clamped)})",
      delta.isNegative ? Icons.replay_5_rounded : Icons.forward_5_rounded,
    );
  }

  Duration _clampDuration(Duration val, Duration min, Duration max) {
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  Future<void> _stepFrame({required bool forward}) async {
    final player = _player;
    if (player == null) return;
    if (_playing) await player.pause();

    try {
      if (player.platform is NativePlayer) {
        final np = player.platform as NativePlayer;
        await np.command([forward ? 'frame-step' : 'frame-back-step']);
      } else {
        final delta = Duration(milliseconds: forward ? 42 : -42);
        await player.seek(_clampDuration(_position + delta, Duration.zero, _duration));
      }
    } catch (_) {
      final delta = Duration(milliseconds: forward ? 42 : -42);
      await player.seek(_clampDuration(_position + delta, Duration.zero, _duration));
    }
    _showOSD(forward ? "+1 kadr (oldinga)" : "-1 kadr (orqaga)", forward ? Icons.last_page_rounded : Icons.first_page_rounded);
  }

  Future<void> _setVolume(double newVol) async {
    final player = _player;
    if (player == null) return;
    final clamped = newVol.clamp(0.0, 150.0);
    setState(() {
      _volume = clamped;
      _isMuted = clamped == 0;
    });
    await player.setVolume(clamped);
    _showOSD(
      clamped > 100.0 ? "Ovoz: ${clamped.round()}% (Kuchaytirilgan 🔥)" : "Ovoz: ${clamped.round()}%",
      clamped == 0 ? Icons.volume_off_rounded : (clamped > 100 ? Icons.volume_up_rounded : Icons.volume_down_rounded),
    );
  }

  Future<void> _toggleMute() async {
    final player = _player;
    if (player == null) return;
    if (_isMuted || _volume == 0) {
      final restore = _volumeBeforeMute > 0 ? _volumeBeforeMute : 100.0;
      await _setVolume(restore);
      _showOSD("Ovoz: ${restore.round()}%", Icons.volume_up_rounded);
    } else {
      _volumeBeforeMute = _volume;
      await _setVolume(0.0);
      _showOSD("Ovozsiz (Muted)", Icons.volume_off_rounded);
    }
  }

  Future<void> _setRate(double rate) async {
    final player = _player;
    if (player == null) return;
    setState(() => _rate = rate);
    await player.setRate(rate);
    _showOSD("Tezlik: ${rate.toStringAsFixed(2)}x", Icons.speed_rounded);
  }

  void _cycleRate({required bool faster}) {
    const rates = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
    int idx = rates.indexWhere((r) => (r - _rate).abs() < 0.05);
    if (idx == -1) idx = 2; // 1.0
    final nextIdx = faster ? (idx + 1).clamp(0, rates.length - 1) : (idx - 1).clamp(0, rates.length - 1);
    _setRate(rates[nextIdx]);
  }

  Future<void> _setSubtitleDelay(double delaySec) async {
    final player = _player;
    if (player == null) return;
    setState(() => _subtitleDelaySec = delaySec);
    try {
      if (player.platform is NativePlayer) {
        final np = player.platform as NativePlayer;
        await np.setProperty('sub-delay', delaySec.toStringAsFixed(2));
      }
    } catch (_) {}
    final sign = delaySec >= 0 ? '+' : '';
    _showOSD("Subtitr sinxroni: $sign${delaySec.toStringAsFixed(2)}s", Icons.sync_rounded);
  }

  String? _findFontsDirectory() {
    final candidates = [
      '${Directory.current.path}/fonts',
      if (Platform.environment['HOME'] != null)
        '${Platform.environment['HOME']}/.local/share/SubtitrDesktop/fonts',
      '/home/shamsiddin/Documents/project/loyihalar/19-captionflow-desktop-studio/fonts',
      '${File(Platform.resolvedExecutable).parent.parent.path}/fonts',
      '${File(Platform.resolvedExecutable).parent.path}/fonts',
    ];
    for (final dir in candidates) {
      if (Directory(dir).existsSync()) {
        final fontFile = File('$dir/Montserrat-Black.ttf');
        if (fontFile.existsSync()) {
          return dir;
        }
      }
    }
    return null;
  }

  Future<void> _loadSubtitlePreferences() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final themeId = prefs.getString('studio_sub_theme');
      final scaleVal = prefs.getDouble('studio_sub_scale');
      final posName = prefs.getString('studio_sub_position');
      final interactiveHover = prefs.getBool('studio_sub_interactive_hover');
      final hoverLang = prefs.getString('studio_sub_hover_lang');

      if (mounted) {
        setState(() {
          if (themeId != null) _subTheme = StudioSubtitleTheme.fromId(themeId);
          if (scaleVal != null) _subScale = StudioSubtitleScale.fromScale(scaleVal);
          if (posName != null) _subPosition = StudioSubtitlePosition.fromName(posName);
          if (interactiveHover != null) _interactiveHoverEnabled = interactiveHover;
          if (hoverLang != null && hoverLang.isNotEmpty) _hoverTargetLang = hoverLang;
        });
        await _applySubtitleAppearance();
      }
    } catch (_) {}
  }

  Future<void> _saveSubtitlePreferences() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('studio_sub_theme', _subTheme.id);
      await prefs.setDouble('studio_sub_scale', _subScale.scale);
      await prefs.setString('studio_sub_position', _subPosition.name);
      await prefs.setBool('studio_sub_interactive_hover', _interactiveHoverEnabled);
      await prefs.setString('studio_sub_hover_lang', _hoverTargetLang);
    } catch (_) {}
  }

  bool get _useInteractiveOverlay =>
      _subtitlesEnabled && _interactiveHoverEnabled && !_isBurnedVideo;

  Future<void> _applySubtitleAppearance() async {
    final player = _player;
    if (player == null) return;
    try {
      if (player.platform is NativePlayer) {
        final np = player.platform as NativePlayer;

        // Interaktiv rejim yoqilganda Flutter qatlami subtitrni o'zi chizadi,
        // mpv esa faqat matn oqimini (sub-text) yuboradi — dublikat chiqmaydi.
        await np.setProperty(
          'sub-visibility',
          (_subtitlesEnabled && !_useInteractiveOverlay) ? 'yes' : 'no',
        );

        // Kristall aniqlik: VSFilter xiralashtirishi o'chiriladi, to'liq ekran ruxsati qo'llaniladi
        await np.setProperty('sub-ass-vsfilter-blur-compat', 'no');
        await np.setProperty('sub-ass-scale-with-window', 'yes');
        await np.setProperty('sub-ass-hinting', 'native');
        await np.setProperty('sub-bold', 'no');
        await np.setProperty('sub-ass-force-margins', 'yes');
        await np.setProperty('secondary-sid', 'no');
        await np.setProperty('sub-ass-override', _subTheme.overrideMode);

        final fontsDir = _findFontsDirectory();
        if (fontsDir != null) {
          await np.setProperty('sub-fonts-dir', fontsDir);
        }
        await np.setProperty(
          'sub-font',
          'Inter, Roboto, Montserrat, Noto Sans, sans-serif',
        );
        await np.setProperty('sub-font-size', '44');

        // Uslub va o'lcham parametrlari
        await np.setProperty('sub-scale', _subScale.scale.toStringAsFixed(2));
        await np.setProperty('sub-color', _subTheme.textColor);
        await np.setProperty('sub-border-color', _subTheme.borderColor);
        await np.setProperty('sub-border-size', _subTheme.borderSize.toStringAsFixed(1));
        await np.setProperty('sub-back-color', _subTheme.backColor);
        await np.setProperty('sub-shadow-offset', _subTheme.shadowOffset.toStringAsFixed(1));
        await np.setProperty('sub-shadow-color', _subTheme.shadowColor);
        await np.setProperty('sub-pos', _subPosition.subPos.toStringAsFixed(1));
        await np.setProperty('sub-margin-y', _subPosition.marginY.toString());
      }
    } catch (_) {}
  }

  void _cycleSubtitleScale() {
    final values = StudioSubtitleScale.values;
    final nextIdx = (values.indexOf(_subScale) + 1) % values.length;
    final next = values[nextIdx];
    setState(() => _subScale = next);
    _applySubtitleAppearance();
    _saveSubtitlePreferences();
    _showOSD("🔤 Shrift o'lchami: ${next.label}", Icons.format_size_rounded);
  }

  void _cycleSubtitleTheme() {
    final values = StudioSubtitleTheme.values;
    final nextIdx = (values.indexOf(_subTheme) + 1) % values.length;
    final next = values[nextIdx];
    setState(() => _subTheme = next);
    _applySubtitleAppearance();
    _saveSubtitlePreferences();
    _showOSD("🎨 Subtitr uslubi: ${next.label}", next.icon);
  }

  void _setSubtitleTheme(StudioSubtitleTheme theme) {
    setState(() => _subTheme = theme);
    _applySubtitleAppearance();
    _saveSubtitlePreferences();
    _showOSD("🎨 Subtitr uslubi: ${theme.label}", theme.icon);
  }

  void _setSubtitleScale(StudioSubtitleScale scale) {
    setState(() => _subScale = scale);
    _applySubtitleAppearance();
    _saveSubtitlePreferences();
    _showOSD("🔤 Shrift o'lchami: ${scale.label}", Icons.format_size_rounded);
  }

  void _setSubtitlePosition(StudioSubtitlePosition pos) {
    setState(() => _subPosition = pos);
    _applySubtitleAppearance();
    _saveSubtitlePreferences();
    _showOSD("↕️ Subtitr joylashuvi: ${pos.label}", Icons.vertical_align_bottom_rounded);
  }

  void _showSubtitleSettingsDialog() {
    showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              backgroundColor: const Color(0xFF0F172A),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: const BorderSide(color: Color(0xFF334155)),
              ),
              title: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: const Color(0xFF38BDF8).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(Icons.palette_rounded, color: Color(0xFF38BDF8), size: 20),
                  ),
                  const SizedBox(width: 10),
                  const Text(
                    "Subtitr ko'rinishi va sozlamalari",
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
                ],
              ),
              content: SizedBox(
                width: 480,
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // 1. Shrift o'lchami
                      const Text(
                        "🔤 Shrift o'lchami (Tugma: T)",
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF94A3B8)),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        children: StudioSubtitleScale.values.map((scale) {
                          final selected = scale == _subScale;
                          return ChoiceChip(
                            label: Text(scale.label),
                            selected: selected,
                            onSelected: (val) {
                              if (val) {
                                _setSubtitleScale(scale);
                                setDialogState(() {});
                              }
                            },
                            selectedColor: const Color(0xFF0284C7),
                            backgroundColor: const Color(0xFF1E293B),
                            labelStyle: TextStyle(
                              fontSize: 11.5,
                              fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                              color: selected ? Colors.white : const Color(0xFFCBD5E1),
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                              side: BorderSide(
                                color: selected ? const Color(0xFF38BDF8) : const Color(0xFF334155),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 18),

                      // 2. Subtitr uslubi (Mavzusi)
                      const Text(
                        "🎨 Subtitr uslubi va kontrasti (Shift + T)",
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF94A3B8)),
                      ),
                      const SizedBox(height: 8),
                      ...StudioSubtitleTheme.values.map((theme) {
                        final selected = theme == _subTheme;
                        return InkWell(
                          onTap: () {
                            _setSubtitleTheme(theme);
                            setDialogState(() {});
                          },
                          borderRadius: BorderRadius.circular(8),
                          child: Container(
                            margin: const EdgeInsets.symmetric(vertical: 3),
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                            decoration: BoxDecoration(
                              color: selected
                                  ? theme.badgeColor.withValues(alpha: 0.15)
                                  : const Color(0xFF1E293B).withValues(alpha: 0.5),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: selected ? theme.badgeColor : const Color(0xFF334155),
                                width: selected ? 1.5 : 1.0,
                              ),
                            ),
                            child: Row(
                              children: [
                                Icon(theme.icon, size: 18, color: theme.badgeColor),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    theme.label,
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: selected ? FontWeight.bold : FontWeight.w500,
                                      color: selected ? Colors.white : const Color(0xFFE2E8F0),
                                    ),
                                  ),
                                ),
                                if (selected)
                                  Icon(Icons.check_circle_rounded, size: 16, color: theme.badgeColor),
                              ],
                            ),
                          ),
                        );
                      }),
                      const SizedBox(height: 18),

                      // 3. Joylashuvi
                      const Text(
                        "↕️ Joylashuv balandligi",
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFF94A3B8)),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: StudioSubtitlePosition.values.map((pos) {
                          final selected = pos == _subPosition;
                          return Expanded(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 3),
                              child: OutlinedButton(
                                onPressed: () {
                                  _setSubtitlePosition(pos);
                                  setDialogState(() {});
                                },
                                style: OutlinedButton.styleFrom(
                                  backgroundColor: selected
                                      ? const Color(0xFF38BDF8).withValues(alpha: 0.2)
                                      : const Color(0xFF1E293B),
                                  side: BorderSide(
                                    color: selected ? const Color(0xFF38BDF8) : const Color(0xFF334155),
                                  ),
                                  padding: const EdgeInsets.symmetric(vertical: 8),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                ),
                                child: Text(
                                  pos.label,
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                                    color: selected ? const Color(0xFF38BDF8) : const Color(0xFFCBD5E1),
                                  ),
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 16),

                      // 4. Sinxronlash va Fayldan yuklash
                      const Divider(color: Color(0xFF334155)),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () {
                                Navigator.of(ctx).pop();
                                _pickExternalSubtitle();
                              },
                              icon: const Icon(Icons.folder_open_rounded, size: 15),
                              label: const Text("Fayl ochish (.srt / .ass)"),
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 8),
                                textStyle: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600),
                                side: const BorderSide(color: Color(0xFF334155)),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                                foregroundColor: const Color(0xFFE2E8F0),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          if (_subtitleDelaySec != 0.0)
                            TextButton.icon(
                              onPressed: () {
                                _setSubtitleDelay(0.0);
                                setDialogState(() {});
                              },
                              icon: const Icon(Icons.restore_rounded, size: 14),
                              label: const Text("Sinxronni tiklash (0s)"),
                              style: TextButton.styleFrom(
                                foregroundColor: const Color(0xFF38BDF8),
                                textStyle: const TextStyle(fontSize: 11),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: const Text("Tayyor", style: TextStyle(color: Color(0xFF38BDF8), fontWeight: FontWeight.bold)),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Widget _buildSubtitleAppearanceButton() {
    return Tooltip(
      message: "Subtitr ko'rinishi va sozlamalari (T)",
      child: InkWell(
        onTap: _showSubtitleSettingsDialog,
        borderRadius: BorderRadius.circular(6),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(6),
            border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.palette_outlined, size: 13, color: _subTheme.badgeColor),
              const SizedBox(width: 4),
              const Text(
                "Uslub",
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFFCBD5E1),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _toggleSubtitles() async {
    if (_isBurnedVideo) {
      _showOSD("Videoga subtitr allaqachon yopishtirilgan (Hardsub)", Icons.info_outline_rounded);
      return;
    }

    if (_isGeneratingLiveCaption) {
      _showOSD("Jonli AI subtitr tayyorlanmoqda...", Icons.hourglass_top_rounded);
      return;
    }

    final subPath = _resolvedSubtitlePath ?? _resolveSubtitlePath();
    if (subPath != null) _resolvedSubtitlePath = subPath;

    final hasExternal = subPath != null && File(subPath).existsSync();
    final hasInternal = _realSubtitleTracks.isNotEmpty;

    if (!hasExternal && !hasInternal) {
      if (widget.onGenerateLiveCaption != null) {
        _showLiveCaptionPrompt();
      } else {
        _showOSD("Yumshoq subtitr topilmadi (Asl .srt/.ass fayl yo'q)", Icons.subtitles_off_rounded);
      }
      return;
    }

    final player = _player;
    if (player == null) return;

    final next = !_subtitlesEnabled;
    setState(() => _subtitlesEnabled = next);
    try {
      if (next) {
        if (hasExternal) {
          await player.setSubtitleTrack(SubtitleTrack.uri(Uri.file(subPath).toString()));
        } else if (hasInternal) {
          await player.setSubtitleTrack(_realSubtitleTracks.first);
        }
        await _applySubtitleAppearance();
      } else {
        await player.setSubtitleTrack(SubtitleTrack.no());
      }
    } catch (_) {}
    _showOSD(
      next ? "Yumshoq subtitr: Asl matn (CC)" : "Subtitr: O'chirildi",
      next ? Icons.closed_caption_rounded : Icons.closed_caption_off_rounded,
    );
  }

  Future<void> _pickExternalSubtitle() async {
    try {
      final result = await FilePicker.pickFiles(
        dialogTitle: "Subtitr faylini tanlang (.srt, .ass, .vtt)",
        type: FileType.custom,
        allowedExtensions: ['srt', 'ass', 'vtt', 'sub'],
      );
      if (result != null && result.files.single.path != null) {
        final selectedPath = result.files.single.path!;
        final player = _player;
        if (player != null) {
          _resolvedSubtitlePath = selectedPath;
          _subtitlesEnabled = true;
          await player.setSubtitleTrack(SubtitleTrack.uri(Uri.file(selectedPath).toString()));
          await _applySubtitleAppearance();
          _showOSD("📁 Subtitr biriktirildi: ${result.files.single.name}", Icons.check_circle_rounded);
          if (mounted) setState(() {});
        }
      }
    } catch (e) {
      _showOSD("Fayl tanlashda xatolik: $e", Icons.error_outline_rounded);
    }
  }

  Future<void> _startLiveCaptionGeneration({String targetLang = 'auto'}) async {
    if (widget.onGenerateLiveCaption == null) {
      _showOSD("Jonli subtitr xizmati ulanmagan", Icons.warning_amber_rounded);
      return;
    }
    if (_isGeneratingLiveCaption) {
      _showOSD("Subtitr yaratish allaqachon jarayonda...", Icons.hourglass_top_rounded);
      return;
    }

    setState(() {
      _isGeneratingLiveCaption = true;
      _liveCaptionStatus = targetLang == 'uz'
          ? "AI O'zbekcha subtitr tayyorlamoqda..."
          : "AI Whisper nutqni aniqlamoqda...";
    });

    _showOSD("⚡ Jonli AI subtitr boshlandi (~5-15s)", Icons.bolt_rounded);

    try {
      final srtPath = await widget.onGenerateLiveCaption!(
        widget.videoPath,
        targetLang: targetLang,
        onProgress: (msg) {
          if (mounted) {
            setState(() => _liveCaptionStatus = msg);
          }
        },
      );

      if (srtPath != null && File(srtPath).existsSync()) {
        _resolvedSubtitlePath = srtPath;
        _subtitlesEnabled = true;
        final player = _player;
        if (player != null) {
          await player.setSubtitleTrack(SubtitleTrack.uri(Uri.file(srtPath).toString()));
        }
        _showOSD("✅ Jonli subtitr ulandi!", Icons.closed_caption_rounded);
      } else {
        _showOSD("Subtitr yaratib bo'lmadi", Icons.error_outline_rounded);
      }
    } catch (e) {
      _showOSD("Xatolik: $e", Icons.error_outline_rounded);
    } finally {
      if (mounted) {
        setState(() {
          _isGeneratingLiveCaption = false;
          _liveCaptionStatus = '';
        });
      }
    }
  }

  void _showLiveCaptionPrompt() {
    showDialog<void>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.7),
      builder: (ctx) => Dialog(
        backgroundColor: const Color(0xFF0F172A),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Color(0xFF334155), width: 1.2),
        ),
        insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: Padding(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFF38BDF8).withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: const Color(0xFF38BDF8).withValues(alpha: 0.3),
                        ),
                      ),
                      child: const Icon(
                        Icons.bolt_rounded,
                        color: Color(0xFF38BDF8),
                        size: 26,
                      ),
                    ),
                    const SizedBox(width: 14),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "Jonli AI Subtitr (Live Caption)",
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          SizedBox(height: 3),
                          Text(
                            "Google Live Caption kabi soniyalarda subtitr",
                            style: TextStyle(
                              color: Color(0xFF94A3B8),
                              fontSize: 12.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close_rounded, color: Color(0xFF94A3B8)),
                      onPressed: () => Navigator.of(ctx).pop(),
                      tooltip: "Yopish",
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                const Text(
                  "Ushbu video uchun subtitr fayli topilmadi. Videoni qayta kodlamasdan (soatlab kutmasdan), AI orqali bir necha soniyada subtitr chiqaramizmi?",
                  style: TextStyle(
                    color: Color(0xFFCBD5E1),
                    fontSize: 13.5,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 20),
                _buildLiveCaptionOption(
                  icon: Icons.bolt_rounded,
                  iconColor: const Color(0xFF38BDF8),
                  title: "Tezkor AI Subtitr (Asl tilda)",
                  badge: "~5-10s",
                  badgeColor: const Color(0xFF0284C7),
                  description: "Groq Whisper nutqni bir zumda aniqlaydi, video qayta ishlanmaydi",
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _startLiveCaptionGeneration(targetLang: 'auto');
                  },
                ),
                const SizedBox(height: 10),
                _buildLiveCaptionOption(
                  icon: Icons.translate_rounded,
                  iconColor: const Color(0xFF10B981),
                  title: "O'zbekcha tarjima bilan",
                  badge: "~10-15s",
                  badgeColor: const Color(0xFF059669),
                  description: "Nutq matnga aylantiriladi va o'zbek tiliga tarjima qilinadi",
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _startLiveCaptionGeneration(targetLang: 'uz');
                  },
                ),
                const SizedBox(height: 10),
                _buildLiveCaptionOption(
                  icon: Icons.folder_open_rounded,
                  iconColor: const Color(0xFFF59E0B),
                  title: "Diskdan subtitr tanlash",
                  badge: "Mavjud fayl",
                  badgeColor: const Color(0xFFD97706),
                  description: "Kompyuteringizdagi .srt yoki .ass faylini to'g'ridan-to'g'ri biriktirish",
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _pickExternalSubtitle();
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildLiveCaptionOption({
    required IconData icon,
    required Color iconColor,
    required String title,
    required String badge,
    required Color badgeColor,
    required String description,
    required VoidCallback onTap,
  }) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        hoverColor: iconColor.withValues(alpha: 0.08),
        splashColor: iconColor.withValues(alpha: 0.15),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: const Color(0xFF1E293B).withValues(alpha: 0.6),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFF334155)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                margin: const EdgeInsets.only(top: 2),
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: iconColor.withValues(alpha: 0.15),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            title,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: badgeColor.withValues(alpha: 0.25),
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: badgeColor.withValues(alpha: 0.5), width: 0.8),
                          ),
                          child: Text(
                            badge,
                            style: TextStyle(
                              color: badgeColor.withValues(alpha: 0.95),
                              fontSize: 10.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      description,
                      style: const TextStyle(
                        color: Color(0xFF94A3B8),
                        fontSize: 12,
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(
                Icons.chevron_right_rounded,
                color: Color(0xFF64748B),
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _cycleAudioTrack() {
    final realList = _realAudioTracks;
    if (realList.length <= 1) return;
    final cur = _track.audio;
    final curIdx = realList.indexWhere((t) => t.id == cur.id);
    final nextIdx = (curIdx + 1) % realList.length;
    final nextTrack = realList[nextIdx];
    _player?.setAudioTrack(nextTrack);
    _showOSD("Audio: ${_formatAudioTrackTitle(nextTrack, nextIdx)}", Icons.audiotrack_rounded);
  }

  void _toggleABLoop() {
    if (_loopA == null) {
      setState(() => _loopA = _position);
      _showOSD("[A] nuqta belgilandi: ${_formatDuration(_position)}", Icons.repeat_one_rounded);
    } else if (_loopB == null) {
      if (_position > _loopA!) {
        setState(() => _loopB = _position);
      } else {
        setState(() {
          _loopB = _loopA;
          _loopA = _position;
        });
      }
      _showOSD("A-B Takrorlash faol: ${_formatDuration(_loopA!)} ➔ ${_formatDuration(_loopB!)}", Icons.repeat_rounded);
    } else {
      setState(() {
        _loopA = null;
        _loopB = null;
      });
      _showOSD("A-B Takrorlash bekor qilindi", Icons.close_rounded);
    }
  }

  Future<void> _toggleVideoLoop() async {
    final player = _player;
    if (player == null) return;
    final next = !_isLoopingVideo;
    setState(() => _isLoopingVideo = next);
    await player.setPlaylistMode(next ? PlaylistMode.single : PlaylistMode.none);
    _showOSD(next ? "Video cheksiz takrorlashda" : "Takrorlash o'chirildi", Icons.loop_rounded);
  }

  Future<void> _takeSnapshot() async {
    final player = _player;
    if (player == null) return;
    try {
      final Uint8List? bytes = await player.screenshot(includeLibassSubtitles: true);
      if (bytes != null && bytes.isNotEmpty) {
        final videoFile = File(widget.videoPath);
        final dir = videoFile.parent;
        final base = videoFile.uri.pathSegments.last.replaceAll(RegExp(r'\.[a-zA-Z0-9]+$'), '');
        final stamp = DateTime.now().millisecondsSinceEpoch;
        final outName = '${base}_kadr_$stamp.jpg';
        final outFile = File('${dir.path}/$outName');
        await outFile.writeAsBytes(bytes);
        _showOSD("📸 Kadr saqlandi: $outName", Icons.camera_alt_rounded);
      } else {
        _showOSD("Kadrni saqlab bo'lmadi", Icons.warning_amber_rounded);
      }
    } catch (e) {
      _showOSD("Kadr xatosi: $e", Icons.error_outline_rounded);
    }
  }

  void _cycleAspectRatio() {
    const modes = VideoAspectRatioMode.values;
    final nextIdx = (_aspectRatioMode.index + 1) % modes.length;
    setState(() => _aspectRatioMode = modes[nextIdx]);
    _showOSD("Kadr: ${_aspectRatioMode.label}", Icons.aspect_ratio_rounded);
  }

  String _formatAudioTrackTitle(AudioTrack t, int index) {
    final title = t.title?.trim();
    if (title != null && title.isNotEmpty) return title;
    final lang = t.language?.trim();
    if (lang != null && lang.isNotEmpty) {
      final lower = lang.toLowerCase();
      if (lower.startsWith('uz')) return "O'zbekcha AI Dublyaj";
      if (lower.startsWith('en')) return "Asl ovoz (Original)";
      if (lower.startsWith('ru')) return "Ruscha ovoz";
      return "${lang.toUpperCase()} ovozi";
    }
    return "${index + 1}-audio trek";
  }

  String get _currentAudioLabel {
    final cur = _track.audio;
    if (cur.id == 'no') return "Ovozsiz";
    final realList = _realAudioTracks;
    final foundIdx = realList.indexWhere((t) => t.id == cur.id);
    if (foundIdx != -1) {
      return _formatAudioTrackTitle(realList[foundIdx], foundIdx);
    }
    if (realList.isNotEmpty) {
      return _formatAudioTrackTitle(realList.first, 0);
    }
    return "Audio trek";
  }

  String _formatSubtitleTrackTitle(SubtitleTrack t, int index) {
    final title = t.title?.trim();
    if (title != null && title.isNotEmpty) return title;
    final lang = t.language?.trim();
    if (lang != null && lang.isNotEmpty) {
      final lower = lang.toLowerCase();
      if (lower.startsWith('uz')) return "O'zbekcha";
      if (lower.startsWith('en')) return "Asl til (English)";
      if (lower.startsWith('ru')) return "Ruscha";
      return lang.toUpperCase();
    }
    return "${index + 1}-subtitr";
  }

  String _formatDuration(Duration d) {
    final h = d.inHours;
    final m = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    if (h > 0) return '$h:$m:$s';
    return '$m:$s';
  }

  void _showShortcutsHelp() {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF141416),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: Color(0xFF2A2A32)),
        ),
        title: const Row(
          children: [
            Icon(Icons.keyboard_rounded, color: Color(0xFF38BDF8), size: 22),
            SizedBox(width: 10),
            Text(
              "Klaviatura tezkor tugmalari",
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
            ),
          ],
        ),
        content: SizedBox(
          width: 520,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                _shortcutRow("Bo'sh joy / K", "O'ynatish / To'xtatish (Play / Pause)"),
                _shortcutRow("← / →", "5 soniya orqaga / oldinga sakrash"),
                _shortcutRow("Shift + ← / →", "1 soniya aniq orqaga / oldinga"),
                _shortcutRow("J / L", "10 soniya orqaga / oldinga sakrash"),
                _shortcutRow(", / .", "1 kadr orqaga / 1 kadr oldinga (Frame step)"),
                _shortcutRow("↑ / ↓", "Ovozni 5% ga ko'tarish / pasaytirish"),
                _shortcutRow("M", "Ovozni o'chirish / yoqish (Mute)"),
                _shortcutRow("[ / ]", "Tezlikni kamaytirish / oshirish (0.5x - 2.0x)"),
                _shortcutRow("Backspace", "Tezlikni 1.0x (normal) ga qaytarish"),
                _shortcutRow("A", "Audio trekni almashtirish (Asl ovoz ↔ Dublyaj)"),
                _shortcutRow("C / S", "Subtitrni yoqish / o'chirish"),
                _shortcutRow("T", "Subtitr shrift o'lchami (85% .. 140%)"),
                _shortcutRow("Shift + T", "Subtitr uslubi (Kristall oq / Kino sariq / Qora fon / Neon)"),
                _shortcutRow("Z / X", "Subtitr sinxroni (-100ms / +100ms)"),
                _shortcutRow("R", "A-B takrorlash nuqtalarini belgilash"),
                _shortcutRow("P", "Joriy kadr suratini saqlash (Snapshot)"),
                _shortcutRow("F / 2x Bosish", "To'liq ekran rejimiga o'tish (Fullscreen)"),
                _shortcutRow("0 .. 9", "Video davomiyligining 0% .. 90% qismiga sakrash"),
                _shortcutRow("? / H", "Ushbu yordam oynasini ochish"),
                _shortcutRow("Esc", "To'liq ekrandan chiqish / Pleyerni yopish"),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text("Tushunarli", style: TextStyle(color: Color(0xFF38BDF8))),
          ),
        ],
      ),
    );
  }

  Widget _shortcutRow(String keyCombination, String action) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4.5),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: const Color(0xFF1E222B),
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: const Color(0xFF333B4D)),
            ),
            child: Text(
              keyCombination,
              style: const TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w700,
                color: Color(0xFF38BDF8),
                fontFamily: 'monospace',
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              action,
              style: const TextStyle(fontSize: 12, color: Color(0xFFCBD5E1)),
            ),
          ),
        ],
      ),
    );
  }

  // --- Klaviatura hodisalari ---
  KeyEventResult _handleKeyEvent(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent) return KeyEventResult.ignored;

    final key = event.logicalKey;
    final isShift = HardwareKeyboard.instance.isShiftPressed;

    if (key == LogicalKeyboardKey.space || key == LogicalKeyboardKey.keyK) {
      _playOrPause();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowLeft) {
      _seekRelative(Duration(seconds: isShift ? -1 : -5));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowRight) {
      _seekRelative(Duration(seconds: isShift ? 1 : 5));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyJ) {
      _seekRelative(const Duration(seconds: -10));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyL) {
      _seekRelative(const Duration(seconds: 10));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.comma) {
      _stepFrame(forward: false);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.period) {
      _stepFrame(forward: true);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowUp) {
      _setVolume(_volume + 5.0);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowDown) {
      _setVolume(_volume - 5.0);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyM) {
      _toggleMute();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.bracketLeft) {
      _cycleRate(faster: false);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.bracketRight) {
      _cycleRate(faster: true);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.backspace) {
      _setRate(1.0);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyA) {
      _cycleAudioTrack();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyC || key == LogicalKeyboardKey.keyS) {
      _toggleSubtitles();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyI) {
      _toggleInteractiveHover();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyQ) {
      _prevCue();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyW) {
      _repeatCurrentCue();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyE) {
      _nextCue();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyN) {
      _toggleAutoPausePerLine();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyG) {
      _toggleTranscriptSidebar();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyV) {
      _showSavedVocabDialog();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyT) {
      if (HardwareKeyboard.instance.isShiftPressed) {
        _cycleSubtitleTheme();
      } else {
        _cycleSubtitleScale();
      }
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyZ) {
      _setSubtitleDelay(_subtitleDelaySec - 0.1);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyX) {
      _setSubtitleDelay(_subtitleDelaySec + 0.1);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyR) {
      _toggleABLoop();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyP) {
      _takeSnapshot();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyF) {
      if (widget.onToggleFullscreen != null) widget.onToggleFullscreen!();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.slash || key == LogicalKeyboardKey.keyH) {
      _showShortcutsHelp();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.escape) {
      if (widget.isFullscreen && widget.onToggleFullscreen != null) {
        widget.onToggleFullscreen!();
      } else {
        widget.onClose();
      }
      return KeyEventResult.handled;
    }

    // 0..9 foizga sakrash
    if (key.keyId >= LogicalKeyboardKey.digit0.keyId && key.keyId <= LogicalKeyboardKey.digit9.keyId) {
      final num = key.keyId - LogicalKeyboardKey.digit0.keyId;
      if (_duration > Duration.zero) {
        final targetMs = (_duration.inMilliseconds * (num / 10.0)).round();
        _player?.seek(Duration(milliseconds: targetMs));
        _showOSD("Sakrash: ${num * 10}% (${_formatDuration(Duration(milliseconds: targetMs))})", Icons.fast_forward_rounded);
      }
      return KeyEventResult.handled;
    }

    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    return Focus(
      focusNode: _focusNode,
      autofocus: true,
      onKeyEvent: _handleKeyEvent,
      child: MouseRegion(
        onHover: (_) => _onUserInteraction(),
        child: Container(
          color: Colors.black,
          child: Row(
            children: [
              Expanded(
                child: Stack(
                  children: [
              // 1. Asosiy video qatlami va Imo-ishoralar
              Positioned.fill(
                child: GestureDetector(
                  onTap: () {
                    _playOrPause();
                    _onUserInteraction();
                  },
                  onDoubleTap: () {
                    if (widget.onToggleFullscreen != null) {
                      widget.onToggleFullscreen!();
                    }
                  },
                  child: Center(
                    child: _buildVideoSurface(),
                  ),
                ),
              ),

              // 2. Markaziy OSD HUD bildirishnomasi
              Center(
                child: AnimatedOpacity(
                  opacity: _showOsd ? 1.0 : 0.0,
                  duration: const Duration(milliseconds: 200),
                  child: IgnorePointer(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.82),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.5)),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.6),
                            blurRadius: 16,
                            spreadRadius: 2,
                          ),
                        ],
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_osdIcon != null) ...[
                            Icon(_osdIcon, color: const Color(0xFF38BDF8), size: 22),
                            const SizedBox(width: 10),
                          ],
                          Text(
                            _osdText ?? '',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),

              // 2.5. Interaktiv subtitr qatlami (ustiga borganda to'xtatib tarjima qilish)
              if (_useInteractiveOverlay && _currentSubtitleText.isNotEmpty)
                _buildInteractiveSubtitleOverlay(),

              // 3. Yuqori sarlavha va boshqaruv paneli (Auto-hide)
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: AnimatedOpacity(
                  opacity: _controlsVisible ? 1.0 : 0.0,
                  duration: const Duration(milliseconds: 250),
                  child: IgnorePointer(
                    ignoring: !_controlsVisible,
                    child: _buildTopHeader(),
                  ),
                ),
              ),

              // 4. Pastki Studio boshqaruv doki (Auto-hide)
              Positioned(
                bottom: 0,
                left: 0,
                right: 0,
                child: AnimatedOpacity(
                  opacity: _controlsVisible ? 1.0 : 0.0,
                  duration: const Duration(milliseconds: 250),
                  child: IgnorePointer(
                    ignoring: !_controlsVisible,
                    child: _buildBottomStudioDock(),
                  ),
                ),
              ),

              // 5. Jonli AI Subtitr (Live Caption) status indikatori
              if (_isGeneratingLiveCaption)
                Positioned(
                  top: 56,
                  left: 0,
                  right: 0,
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0F172A).withValues(alpha: 0.92),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: const Color(0xFF38BDF8).withValues(alpha: 0.6),
                          width: 1.2,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: const Color(0xFF38BDF8).withValues(alpha: 0.25),
                            blurRadius: 16,
                            spreadRadius: 2,
                          ),
                        ],
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF38BDF8)),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Text(
                            _liveCaptionStatus.isNotEmpty
                                ? _liveCaptionStatus
                                : "⚡ Jonli AI subtitr aniqlanmoqda...",
                            style: const TextStyle(
                              color: Color(0xFFE2E8F0),
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          if (widget.onCancelLiveCaption != null) ...[
                            const SizedBox(width: 8),
                            InkWell(
                              onTap: () {
                                widget.onCancelLiveCaption?.call();
                                setState(() {
                                  _isGeneratingLiveCaption = false;
                                  _liveCaptionStatus = '';
                                });
                                _showOSD("AI subtitr bekor qilindi", Icons.close_rounded);
                              },
                              borderRadius: BorderRadius.circular(10),
                              child: const Padding(
                                padding: EdgeInsets.all(2),
                                child: Icon(Icons.close_rounded, size: 14, color: Color(0xFF94A3B8)),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
              ),
              if (_showTranscriptSidebar) _buildTranscriptSidebar(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildVideoSurface() {
    if (_isImageFile) {
      return Center(
        child: Image.file(
          File(widget.videoPath),
          fit: _aspectRatioMode.boxFit,
          errorBuilder: (context, error, stackTrace) => const Center(
            child: Text("Rasmni ochib bo'lmadi", style: TextStyle(color: Colors.white70)),
          ),
        ),
      );
    }

    if (_error != null) {
      return Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.error_outline_rounded, color: Colors.redAccent, size: 48),
            const SizedBox(height: 14),
            const Text(
              "Videoni o'rnatilgan pleyerda ochib bo'lmadi",
              style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.white),
            ),
            const SizedBox(height: 8),
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.grey, fontSize: 12),
            ),
            const SizedBox(height: 18),
            if (widget.onOpenExternal != null)
              FilledButton.icon(
                onPressed: () => widget.onOpenExternal!(widget.videoPath),
                icon: const Icon(Icons.open_in_new_rounded, size: 16),
                label: const Text("Tashqi ilovada ochish"),
              ),
          ],
        ),
      );
    }

    if (!_ready || _video == null) {
      return const SizedBox(
        width: 32,
        height: 32,
        child: CircularProgressIndicator(strokeWidth: 2.5, color: Color(0xFF38BDF8)),
      );
    }

    final mode = _aspectRatioMode;
    if (mode.aspectRatio != null) {
      return AspectRatio(
        aspectRatio: mode.aspectRatio!,
        child: Video(
          controller: _video!,
          controls: NoVideoControls,
          fit: mode.boxFit,
          subtitleViewConfiguration: const SubtitleViewConfiguration(visible: false),
        ),
      );
    }

    return Video(
      controller: _video!,
      controls: NoVideoControls,
      fit: mode.boxFit,
      subtitleViewConfiguration: const SubtitleViewConfiguration(visible: false),
    );
  }

  // --- Interaktiv subtitr (Hover to pause & translate) ---
  void _toggleInteractiveHover() {
    final next = !_interactiveHoverEnabled;
    _hoverResumeTimer?.cancel();
    setState(() {
      _interactiveHoverEnabled = next;
      if (!next) {
        _hoveredWord = null;
        _hoveredTokenIndex = null;
        _wordTranslation = null;
        _lineTranslation = null;
        _pausedBySubHover = false;
      }
    });
    _applySubtitleAppearance();
    _saveSubtitlePreferences();
    _showOSD(
      next
          ? "Interaktiv tarjima: Yoqiq (ustiga borsangiz to'xtaydi)"
          : "Interaktiv tarjima: O'chiq",
      Icons.translate_rounded,
    );
  }

  void _cancelHoverResume() {
    _hoverResumeTimer?.cancel();
  }

  void _scheduleHoverResume() {
    _hoverResumeTimer?.cancel();
    _hoverResumeTimer = Timer(const Duration(milliseconds: 240), () {
      if (!mounted) return;
      final shouldResume = _pausedBySubHover;
      setState(() {
        _hoveredWord = null;
        _hoveredTokenIndex = null;
        _wordTranslation = null;
        _lineTranslation = null;
        _translatingHover = false;
        _pausedBySubHover = false;
      });
      if (shouldResume && !_playing) {
        _player?.play();
      }
    });
  }

  Future<void> _onSubtitleWordHover(String word, int tokenIdx, String fullText) async {
    _cancelHoverResume();
    if (_playing) {
      _pausedBySubHover = true;
      await _player?.pause();
    }
    if (!mounted) return;

    final alreadySame = _hoveredWord == word &&
        _hoveredTokenIndex == tokenIdx &&
        _wordTranslation != null;
    setState(() {
      _hoveredWord = word;
      _hoveredTokenIndex = tokenIdx;
      if (!alreadySame) {
        _translatingHover = true;
        _wordTranslation = null;
      }
    });

    if (alreadySame) return;

    final seq = ++_hoverRequestSeq;
    final cleanLine = fullText.replaceAll('\n', ' ').trim();
    final results = await Future.wait([
      InteractiveTranslator.instance.translate(word, targetLang: _hoverTargetLang),
      if (cleanLine.isNotEmpty && cleanLine.toLowerCase() != word.toLowerCase())
        InteractiveTranslator.instance.translate(cleanLine, targetLang: _hoverTargetLang)
      else
        Future<InteractiveTranslationResult?>.value(null),
    ]);

    if (!mounted || seq != _hoverRequestSeq) return;
    setState(() {
      _wordTranslation = results[0];
      _lineTranslation = results[1];
      _translatingHover = false;
    });
  }

  Future<void> _switchHoverTargetLang(String lang) async {
    if (_hoverTargetLang == lang) return;
    setState(() => _hoverTargetLang = lang);
    _saveSubtitlePreferences();
    final word = _hoveredWord;
    final idx = _hoveredTokenIndex;
    if (word != null && idx != null) {
      setState(() {
        _wordTranslation = null;
        _lineTranslation = null;
        _translatingHover = true;
      });
      final seq = ++_hoverRequestSeq;
      final cleanLine = _currentSubtitleText.replaceAll('\n', ' ').trim();
      final results = await Future.wait([
        InteractiveTranslator.instance.translate(word, targetLang: lang),
        if (cleanLine.isNotEmpty && cleanLine.toLowerCase() != word.toLowerCase())
          InteractiveTranslator.instance.translate(cleanLine, targetLang: lang)
        else
          Future<InteractiveTranslationResult?>.value(null),
      ]);
      if (!mounted || seq != _hoverRequestSeq) return;
      setState(() {
        _wordTranslation = results[0];
        _lineTranslation = results[1];
        _translatingHover = false;
      });
    }
  }

  Color _parseHexColor(String hex, {Color fallback = Colors.white}) {
    final clean = hex.replaceAll('#', '').trim();
    if (clean.length == 6) {
      return Color(int.parse('FF$clean', radix: 16));
    }
    if (clean.length == 8) {
      return Color(int.parse(clean, radix: 16));
    }
    return fallback;
  }

  Widget _buildInteractiveSubtitleOverlay() {
    final textColor = _parseHexColor(_subTheme.textColor, fallback: Colors.white);
    final hasBackdrop = _subTheme == StudioSubtitleTheme.darkBackdrop;
    final fontSize = 21.0 * _subScale.scale;
    final lines = _currentSubtitleText.split('\n').where((l) => l.trim().isNotEmpty).toList();

    final bottomOffset = switch (_subPosition) {
      StudioSubtitlePosition.bottom => _controlsVisible ? 104.0 : 22.0,
      StudioSubtitlePosition.middle => _controlsVisible ? 132.0 : 72.0,
      StudioSubtitlePosition.top => null,
    };
    final topOffset = _subPosition == StudioSubtitlePosition.top
        ? (_controlsVisible ? 68.0 : 24.0)
        : null;

    int globalTokenIdx = 0;

    final subtitleBox = MouseRegion(
      onEnter: (_) => _cancelHoverResume(),
      onExit: (_) => _scheduleHoverResume(),
      child: Container(
        padding: EdgeInsets.symmetric(
          horizontal: hasBackdrop ? 16 : 10,
          vertical: hasBackdrop ? 8 : 4,
        ),
        decoration: BoxDecoration(
          color: hasBackdrop
              ? const Color(0xB8000000)
              : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final line in lines)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 1.5),
                child: Wrap(
                  alignment: WrapAlignment.center,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 5,
                  runSpacing: 2,
                  children: InteractiveTranslator.tokenizeLine(line).map((tok) {
                    final idx = globalTokenIdx++;
                    final isHovered = _hoveredWord == tok.word &&
                        _hoveredTokenIndex == idx &&
                        tok.hasWord;

                    final baseStyle = TextStyle(
                      fontSize: fontSize,
                      fontWeight: FontWeight.w500,
                      height: 1.25,
                      color: isHovered ? const Color(0xFF38BDF8) : textColor,
                      shadows: hasBackdrop
                          ? null
                          : const [
                              Shadow(
                                color: Color(0xCC000000),
                                offset: Offset(0, 1.2),
                                blurRadius: 4.0,
                              ),
                            ],
                    );

                    if (!tok.hasWord) {
                      return Text(tok.raw, style: baseStyle);
                    }

                    return MouseRegion(
                      cursor: SystemMouseCursors.click,
                      onEnter: (_) => _onSubtitleWordHover(tok.word, idx, _currentSubtitleText),
                      child: GestureDetector(
                        onTap: () => _onSubtitleWordHover(tok.word, idx, _currentSubtitleText),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 110),
                          padding: const EdgeInsets.symmetric(horizontal: 2.5, vertical: 1),
                          decoration: BoxDecoration(
                            color: isHovered
                                ? const Color(0xFF38BDF8).withValues(alpha: 0.22)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(5),
                            border: isHovered
                                ? Border(
                                    bottom: BorderSide(
                                      color: const Color(0xFF38BDF8).withValues(alpha: 0.9),
                                      width: 1.6,
                                    ),
                                  )
                                : null,
                          ),
                          child: RichText(
                            text: TextSpan(
                              style: baseStyle,
                              children: [
                                if (tok.leadingPunct.isNotEmpty)
                                  TextSpan(
                                    text: tok.leadingPunct,
                                    style: baseStyle.copyWith(color: textColor),
                                  ),
                                TextSpan(text: tok.word),
                                if (tok.trailingPunct.isNotEmpty)
                                  TextSpan(
                                    text: tok.trailingPunct,
                                    style: baseStyle.copyWith(color: textColor),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
          ],
        ),
      ),
    );

    final popupCard = (_hoveredWord == null)
        ? const SizedBox.shrink()
        : MouseRegion(
            onEnter: (_) => _cancelHoverResume(),
            onExit: (_) => _scheduleHoverResume(),
            child: Container(
              constraints: const BoxConstraints(maxWidth: 460),
              margin: const EdgeInsets.only(bottom: 10, top: 8),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
              decoration: BoxDecoration(
                color: const Color(0xFF0F172A).withValues(alpha: 0.96),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: const Color(0xFF38BDF8).withValues(alpha: 0.55),
                  width: 1.1,
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.55),
                    blurRadius: 18,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          _hoveredWord ?? '',
                          style: const TextStyle(
                            color: Color(0xFF38BDF8),
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (_wordTranslation?.partOfSpeech.isNotEmpty == true) ...[
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: const Color(0xFF1E293B),
                            borderRadius: BorderRadius.circular(5),
                          ),
                          child: Text(
                            _wordTranslation!.partOfSpeech,
                            style: const TextStyle(fontSize: 10.5, color: Color(0xFF94A3B8)),
                          ),
                        ),
                      ],
                      const Spacer(),
                      for (final code in const ['uz', 'ru', 'en'])
                        Padding(
                          padding: const EdgeInsets.only(left: 4),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(5),
                            onTap: () => _switchHoverTargetLang(code),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: _hoverTargetLang == code
                                    ? const Color(0xFF0284C7)
                                    : const Color(0xFF1E293B),
                                borderRadius: BorderRadius.circular(5),
                              ),
                              child: Text(
                                code.toUpperCase(),
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: _hoverTargetLang == code
                                      ? Colors.white
                                      : const Color(0xFF94A3B8),
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  if (_translatingHover)
                    const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: 12,
                          height: 12,
                          child: CircularProgressIndicator(
                            strokeWidth: 1.8,
                            color: Color(0xFF38BDF8),
                          ),
                        ),
                        SizedBox(width: 8),
                        Text(
                          'Tarjima qilinmoqda...',
                          style: TextStyle(fontSize: 12.5, color: Color(0xFF94A3B8)),
                        ),
                      ],
                    )
                  else if (_wordTranslation != null) ...[
                    Text(
                      _wordTranslation!.translatedText,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 14.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (_wordTranslation!.alternatives.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Text(
                        _wordTranslation!.alternatives.join(' · '),
                        style: const TextStyle(
                          fontSize: 12,
                          color: Color(0xFF94A3B8),
                        ),
                      ),
                    ],
                  ] else
                    const Text(
                      'Tarjima topilmadi (internetni tekshiring)',
                      style: TextStyle(fontSize: 12, color: Color(0xFFFCA5A5)),
                    ),
                  if (_lineTranslation != null && !_translatingHover) ...[
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 6),
                      child: Divider(height: 1, color: Color(0xFF1E293B)),
                    ),
                    Text(
                      _lineTranslation!.translatedText,
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: Color(0xFFCBD5E1),
                        height: 1.3,
                      ),
                    ),
                  ],
                  if (!_translatingHover && _wordTranslation != null && (_hoveredWord ?? '').isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        InkWell(
                          borderRadius: BorderRadius.circular(6),
                          onTap: _toggleSaveCurrentWord,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: _savedWordsLower.contains((_hoveredWord ?? '').toLowerCase())
                                  ? const Color(0xFFF59E0B).withValues(alpha: 0.2)
                                  : const Color(0xFF1E293B),
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(
                                color: _savedWordsLower.contains((_hoveredWord ?? '').toLowerCase())
                                    ? const Color(0xFFF59E0B)
                                    : const Color(0xFF334155),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  _savedWordsLower.contains((_hoveredWord ?? '').toLowerCase())
                                      ? Icons.star_rounded
                                      : Icons.star_outline_rounded,
                                  size: 14,
                                  color: _savedWordsLower.contains((_hoveredWord ?? '').toLowerCase())
                                      ? const Color(0xFFF59E0B)
                                      : const Color(0xFFCBD5E1),
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  _savedWordsLower.contains((_hoveredWord ?? '').toLowerCase())
                                      ? 'Saqlangan'
                                      : "So'zni saqlash",
                                  style: const TextStyle(fontSize: 11, color: Colors.white),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const Spacer(),
                        InkWell(
                          borderRadius: BorderRadius.circular(6),
                          onTap: _showSavedVocabDialog,
                          child: const Padding(
                            padding: EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                            child: Text(
                              "Lug'at (V)",
                              style: TextStyle(fontSize: 11, color: Color(0xFF38BDF8)),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          );

    return Positioned(
      left: 24,
      right: 24,
      top: topOffset,
      bottom: bottomOffset,
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: _subPosition == StudioSubtitlePosition.top
              ? [subtitleBox, popupCard]
              : [popupCard, subtitleBox],
        ),
      ),
    );
  }

  // --- Language Reactor: Cue yuklash, gapma-gap sakrash, Auto-Pause, Transkript va Lug'at ---
  Future<void> _loadSubtitleCues() async {
    final extPath = _resolvedSubtitlePath;
    if (extPath != null && File(extPath).existsSync()) {
      final parsed = SubtitleCueParser.parseFile(extPath);
      if (mounted) {
        setState(() {
          _cues = parsed;
          _activeCueIndex = -1;
          _lastAutoPausedCueIdx = -1;
        });
      }
      return;
    }

    // Agar tashqi fayl bo'lmasa, MKV/MP4 ichidagi subtitrni vaqtincha SRT ga ajratamiz
    if (_realSubtitleTracks.isNotEmpty) {
      try {
        final tmpFile = File(
          '${Directory.systemTemp.path}/subtitr_cue_${DateTime.now().millisecondsSinceEpoch}.srt',
        );
        final res = await Process.run('ffmpeg', [
          '-y',
          '-v',
          'error',
          '-i',
          widget.videoPath,
          '-map',
          '0:s:0',
          tmpFile.path,
        ]);
        if (res.exitCode == 0 && tmpFile.existsSync() && tmpFile.lengthSync() > 0) {
          if (_tempExtractedSrtPath != null) {
            try {
              File(_tempExtractedSrtPath!).deleteSync();
            } catch (_) {}
          }
          _tempExtractedSrtPath = tmpFile.path;
          final parsed = SubtitleCueParser.parseFile(tmpFile.path);
          if (mounted) {
            setState(() {
              _cues = parsed;
              _activeCueIndex = -1;
              _lastAutoPausedCueIdx = -1;
            });
          }
          return;
        }
      } catch (_) {}
    }

    if (mounted) {
      setState(() {
        _cues = const [];
        _activeCueIndex = -1;
      });
    }
  }

  Future<void> _refreshSavedWordsSet() async {
    final list = await SavedVocabStore.instance.loadAll();
    if (!mounted) return;
    setState(() {
      _savedWordsLower = list.map((e) => e.word.toLowerCase()).toSet();
    });
  }

  Future<void> _toggleSaveCurrentWord() async {
    final word = _hoveredWord;
    final wt = _wordTranslation;
    if (word == null || word.isEmpty || wt == null) return;
    final lower = word.toLowerCase();
    if (_savedWordsLower.contains(lower)) {
      final updated = await SavedVocabStore.instance.removeWord(word);
      if (!mounted) return;
      setState(() => _savedWordsLower = updated.map((e) => e.word.toLowerCase()).toSet());
      _showOSD("Lug'atdan o'chirildi: $word", Icons.bookmark_remove_outlined);
    } else {
      final item = SavedVocabItem(
        word: word,
        translation: wt.translatedText,
        partOfSpeech: wt.partOfSpeech,
        contextLine: _currentSubtitleText.replaceAll('\n', ' ').trim(),
        contextTranslation: _lineTranslation?.translatedText ?? '',
        videoName: _displayName,
        savedAtMs: DateTime.now().millisecondsSinceEpoch,
      );
      final updated = await SavedVocabStore.instance.saveWord(item);
      if (!mounted) return;
      setState(() => _savedWordsLower = updated.map((e) => e.word.toLowerCase()).toSet());
      _showOSD("Lug'atga saqlandi: $word", Icons.star_rounded);
    }
  }

  Future<void> _jumpToCue(int idx) async {
    if (_cues.isEmpty || idx < 0 || idx >= _cues.length) return;
    final cue = _cues[idx];
    final delayMs = (_subtitleDelaySec * 1000).round();
    final target = cue.start + Duration(milliseconds: delayMs);
    final clamped = target < Duration.zero ? Duration.zero : target;
    _lastAutoPausedCueIdx = -1;
    await _player?.seek(clamped);
    if (!_playing) await _player?.play();
    if (mounted) {
      setState(() => _activeCueIndex = idx);
    }
  }

  void _prevCue() {
    if (_cues.isEmpty) {
      _seekRelative(const Duration(seconds: -5));
      return;
    }
    int targetIdx;
    if (_activeCueIndex > 0) {
      targetIdx = _activeCueIndex - 1;
    } else {
      final delayMs = (_subtitleDelaySec * 1000).round();
      final effective = _position - Duration(milliseconds: delayMs);
      targetIdx = _cues.lastIndexWhere((c) => c.start < effective - const Duration(milliseconds: 500));
      if (targetIdx < 0) targetIdx = 0;
    }
    _jumpToCue(targetIdx);
    _showOSD("⏮ Oldingi gap (${targetIdx + 1}/${_cues.length})", Icons.skip_previous_rounded);
  }

  void _repeatCurrentCue() {
    if (_cues.isEmpty) {
      _seekRelative(const Duration(seconds: -4));
      return;
    }
    int idx = _activeCueIndex;
    if (idx < 0) {
      final delayMs = (_subtitleDelaySec * 1000).round();
      final effective = _position - Duration(milliseconds: delayMs);
      idx = _cues.lastIndexWhere((c) => c.start <= effective);
      if (idx < 0) idx = 0;
    }
    _jumpToCue(idx);
    _showOSD("🔁 Gapni qayta eshitish", Icons.replay_rounded);
  }

  void _nextCue() {
    if (_cues.isEmpty) {
      _seekRelative(const Duration(seconds: 5));
      return;
    }
    int targetIdx;
    if (_activeCueIndex >= 0 && _activeCueIndex + 1 < _cues.length) {
      targetIdx = _activeCueIndex + 1;
    } else {
      final delayMs = (_subtitleDelaySec * 1000).round();
      final effective = _position - Duration(milliseconds: delayMs);
      targetIdx = _cues.indexWhere((c) => c.start > effective);
      if (targetIdx < 0) targetIdx = _cues.length - 1;
    }
    _jumpToCue(targetIdx);
    _showOSD("⏭ Keyingi gap (${targetIdx + 1}/${_cues.length})", Icons.skip_next_rounded);
  }

  void _toggleAutoPausePerLine() {
    final next = !_autoPausePerLine;
    setState(() {
      _autoPausePerLine = next;
      _lastAutoPausedCueIdx = -1;
    });
    _showOSD(
      next
          ? "Gapma-gap Auto-Pause: Yoqiq (N)"
          : "Gapma-gap Auto-Pause: O'chiq (N)",
      Icons.pause_circle_outline_rounded,
    );
  }

  void _toggleTranscriptSidebar() {
    final next = !_showTranscriptSidebar;
    setState(() => _showTranscriptSidebar = next);
    if (next && _cues.isEmpty) {
      _loadSubtitleCues();
    }
    if (next && _activeCueIndex >= 0) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _scrollSidebarToCue(_activeCueIndex));
    }
  }

  void _scrollSidebarToCue(int idx) {
    if (!_sidebarScrollController.hasClients || idx < 0 || _cues.isEmpty) return;
    final pos = _sidebarScrollController.position;
    final viewport = pos.viewportDimension;
    final totalHeight = pos.maxScrollExtent + viewport;
    final itemHeight = totalHeight / _cues.length;
    final target = idx * itemHeight - viewport / 2 + itemHeight / 2;
    _sidebarScrollController.animateTo(
      target.clamp(0.0, pos.maxScrollExtent),
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOut,
    );
  }

  Widget _buildTranscriptSidebar() {
    final q = _sidebarSearchQuery.trim().toLowerCase();
    final filtered = q.isEmpty
        ? _cues
        : _cues.where((c) => c.text.toLowerCase().contains(q)).toList();

    final themeColor = _subTheme.badgeColor;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Drag handle — chapga/o'ngga tort
        MouseRegion(
          cursor: SystemMouseCursors.resizeColumn,
          child: GestureDetector(
            onHorizontalDragUpdate: (d) {
              setState(() {
                _sidebarWidth = (_sidebarWidth - d.delta.dx).clamp(220.0, 600.0);
              });
            },
            child: Container(
              width: 6,
              color: Colors.transparent,
              child: Center(
                child: Container(
                  width: 2,
                  color: const Color(0xFF334155),
                ),
              ),
            ),
          ),
        ),
        Container(
      width: _sidebarWidth,
      decoration: const BoxDecoration(
        color: Color(0xFF0B1120),
        border: Border(left: BorderSide(color: Color(0xFF1E293B), width: 1)),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 8, 8),
            child: Row(
              children: [
                const Icon(Icons.subtitles_outlined, color: Color(0xFF38BDF8), size: 17),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    "Transkript (${_cues.length})",
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 13.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: _autoPausePerLine ? "Auto-Pause: Yoqiq (N)" : "Auto-Pause: O'chiq (N)",
                  onPressed: _toggleAutoPausePerLine,
                  icon: Icon(
                    Icons.pause_circle_outline_rounded,
                    size: 18,
                    color: _autoPausePerLine ? const Color(0xFFF59E0B) : const Color(0xFF64748B),
                  ),
                  visualDensity: VisualDensity.compact,
                ),
                IconButton(
                  tooltip: "Yopish (G)",
                  onPressed: _toggleTranscriptSidebar,
                  icon: const Icon(Icons.close_rounded, size: 18, color: Color(0xFF94A3B8)),
                  visualDensity: VisualDensity.compact,
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 0, 10, 8),
            child: TextField(
              controller: _sidebarSearchController,
              onChanged: (v) => setState(() => _sidebarSearchQuery = v),
              style: const TextStyle(fontSize: 12.5, color: Colors.white),
              decoration: InputDecoration(
                hintText: 'Gap yoki so‘z qidirish...',
                hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                prefixIcon: const Icon(Icons.search_rounded, size: 16, color: Color(0xFF64748B)),
                suffixIcon: _sidebarSearchQuery.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear_rounded, size: 15, color: Color(0xFF64748B)),
                        onPressed: () {
                          _sidebarSearchController.clear();
                          setState(() => _sidebarSearchQuery = '');
                        },
                      )
                    : null,
                isDense: true,
                filled: true,
                fillColor: const Color(0xFF1E293B),
                contentPadding: const EdgeInsets.symmetric(vertical: 8, horizontal: 10),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(8),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 0, 10, 8),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _prevCue,
                    icon: const Icon(Icons.skip_previous_rounded, size: 15),
                    label: const Text('Q', style: TextStyle(fontSize: 11)),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFFCBD5E1),
                      side: const BorderSide(color: Color(0xFF334155)),
                      padding: const EdgeInsets.symmetric(vertical: 4),
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _repeatCurrentCue,
                    icon: const Icon(Icons.replay_rounded, size: 15),
                    label: const Text('W', style: TextStyle(fontSize: 11)),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFF38BDF8),
                      side: const BorderSide(color: Color(0xFF334155)),
                      padding: const EdgeInsets.symmetric(vertical: 4),
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _nextCue,
                    icon: const Icon(Icons.skip_next_rounded, size: 15),
                    label: const Text('E', style: TextStyle(fontSize: 11)),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFFCBD5E1),
                      side: const BorderSide(color: Color(0xFF334155)),
                      padding: const EdgeInsets.symmetric(vertical: 4),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const Divider(height: 1, color: Color(0xFF1E293B)),
          Expanded(
            child: filtered.isEmpty
                ? const Center(
                    child: Padding(
                      padding: EdgeInsets.all(16),
                      child: Text(
                        "Subtitr qatorlari topilmadi.\nYumshoq subtitr (.srt/.ass) ulanganligini tekshiring.",
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Color(0xFF64748B), fontSize: 12.5),
                      ),
                    ),
                  )
                : ListView.builder(
                    controller: _sidebarScrollController,
                    padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 8),
                    itemCount: filtered.length,
                    itemBuilder: (ctx, i) {
                      final cue = filtered[i];
                      final isActive = cue.index == _activeCueIndex;
                      return InkWell(
                        borderRadius: BorderRadius.circular(8),
                        onTap: () => _jumpToCue(cue.index),
                        child: Container(
                          margin: const EdgeInsets.symmetric(vertical: 2),
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          decoration: BoxDecoration(
                            color: isActive
                                ? themeColor.withValues(alpha: 0.15)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: isActive
                                  ? themeColor.withValues(alpha: 0.6)
                                  : Colors.transparent,
                            ),
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _formatDuration(cue.start),
                                style: TextStyle(
                                  fontSize: 11,
                                  fontFamily: 'monospace',
                                  color: isActive ? themeColor : const Color(0xFF64748B),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  cue.text.replaceAll('\n', ' '),
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    height: 1.35,
                                    fontWeight: isActive ? FontWeight.w600 : FontWeight.normal,
                                    color: isActive ? Colors.white : const Color(0xFFCBD5E1),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
        ),
      ],
    );
  }

  Future<void> _showSavedVocabDialog() async {
    var items = await SavedVocabStore.instance.loadAll();
    if (!mounted) return;

    await showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              backgroundColor: const Color(0xFF0F172A),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: const BorderSide(color: Color(0xFF334155)),
              ),
              title: Row(
                children: [
                  const Icon(Icons.bookmarks_rounded, color: Color(0xFF38BDF8), size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      "Saqlangan so'zlar (${items.length})",
                      style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600, color: Colors.white),
                    ),
                  ),
                  if (items.isNotEmpty)
                    TextButton.icon(
                      onPressed: () async {
                        final csv = SavedVocabStore.toCsv(items);
                        final outPath = await FilePicker.saveFile(
                          dialogTitle: "Anki / CSV lug'atni saqlash",
                          fileName: 'subtitr_lugat.csv',
                          type: FileType.custom,
                          allowedExtensions: ['csv'],
                        );
                        if (outPath != null && outPath.isNotEmpty) {
                          File(outPath).writeAsStringSync(csv);
                          if (mounted) {
                            _showOSD("CSV saqlandi!", Icons.download_done_rounded);
                          }
                        }
                      },
                      icon: const Icon(Icons.download_rounded, size: 16, color: Color(0xFF34D399)),
                      label: const Text('Anki / CSV', style: TextStyle(fontSize: 12, color: Color(0xFF34D399))),
                    ),
                ],
              ),
              content: SizedBox(
                width: 520,
                height: 360,
                child: items.isEmpty
                    ? const Center(
                        child: Text(
                          "Hali saqlangan so'z yo'q.\nVideo subtitridagi so'z ustiga sichqoncha olib borib,\n\"So'zni saqlash\" tugmasini bosing.",
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
                        ),
                      )
                    : ListView.separated(
                        itemCount: items.length,
                        separatorBuilder: (_, _) => const Divider(height: 1, color: Color(0xFF1E293B)),
                        itemBuilder: (_, idx) {
                          final it = items[idx];
                          return ListTile(
                            dense: true,
                            contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            title: Row(
                              children: [
                                Text(
                                  it.word,
                                  style: const TextStyle(
                                    color: Color(0xFF38BDF8),
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13.5,
                                  ),
                                ),
                                const Text('  —  ', style: TextStyle(color: Color(0xFF64748B))),
                                Expanded(
                                  child: Text(
                                    it.translation,
                                    style: const TextStyle(color: Colors.white, fontSize: 13),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                            subtitle: it.contextLine.isNotEmpty
                                ? Text(
                                    it.contextLine,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 11.5),
                                  )
                                : null,
                            trailing: IconButton(
                              tooltip: "O'chirish",
                              icon: const Icon(Icons.delete_outline_rounded, size: 17, color: Color(0xFF94A3B8)),
                              onPressed: () async {
                                items = await SavedVocabStore.instance.removeWord(it.word);
                                setDialogState(() {});
                                if (mounted) {
                                  setState(() => _savedWordsLower = items.map((e) => e.word.toLowerCase()).toSet());
                                }
                              },
                            ),
                          );
                        },
                      ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: const Text('Yopish', style: TextStyle(color: Color(0xFF94A3B8))),
                ),
              ],
            );
          },
        );
      },
    );
  }

  // --- Yuqori panel ---
  Widget _buildTopHeader() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Colors.black.withValues(alpha: 0.90),
            Colors.black.withValues(alpha: 0.65),
            Colors.transparent,
          ],
        ),
      ),
      child: Row(
        children: [
          if (widget.headerLeading != null) ...[
            widget.headerLeading!,
            const SizedBox(width: 10),
          ],
          Expanded(
            child: Text(
              _displayName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                fontSize: 13.5,
                color: Colors.white,
              ),
            ),
          ),
          const SizedBox(width: 8),

          // Subtitr sinxron nishoni (agar kechikish bo'lsa)
          if (_subtitleDelaySec != 0.0) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: const Color(0xFF38BDF8).withValues(alpha: 0.18),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.5)),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.sync_rounded, size: 13, color: Color(0xFF38BDF8)),
                  const SizedBox(width: 4),
                  Text(
                    "Sinxron: ${_subtitleDelaySec >= 0 ? '+' : ''}${_subtitleDelaySec.toStringAsFixed(1)}s",
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF38BDF8)),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
          ],

          // Audio trek tanlash
          _buildAudioTrackSelector(),
          if (_realAudioTracks.length > 1) const SizedBox(width: 8),

          // Subtitr tanlash
          _buildSubtitleTrackSelector(),
          const SizedBox(width: 4),

          // Interaktiv tarjima (Hover to pause & translate)
          IconButton(
            tooltip: _interactiveHoverEnabled
                ? "Interaktiv tarjima: Yoqiq (Ustiga borganda to'xtatadi) (I)"
                : "Interaktiv tarjima: O'chiq (I)",
            onPressed: _toggleInteractiveHover,
            icon: Icon(
              Icons.translate_rounded,
              size: 18,
              color: _interactiveHoverEnabled
                  ? const Color(0xFF34D399)
                  : const Color(0xFF64748B),
            ),
            visualDensity: VisualDensity.compact,
          ),

          // Gapma-gap Auto-Pause rejimi (N)
          IconButton(
            tooltip: _autoPausePerLine
                ? "Gapma-gap Auto-Pause: Yoqiq (N)"
                : "Gapma-gap Auto-Pause: O'chiq (N)",
            onPressed: _toggleAutoPausePerLine,
            icon: Icon(
              Icons.pause_circle_outline_rounded,
              size: 18,
              color: _autoPausePerLine
                  ? const Color(0xFFF59E0B)
                  : const Color(0xFF94A3B8),
            ),
            visualDensity: VisualDensity.compact,
          ),

          // Saqlangan so'zlar lug'ati (V)
          IconButton(
            tooltip: "Saqlangan so'zlar va Anki eksport (V)",
            onPressed: _showSavedVocabDialog,
            icon: Icon(
              Icons.bookmarks_outlined,
              size: 18,
              color: _savedWordsLower.isNotEmpty
                  ? const Color(0xFF38BDF8)
                  : const Color(0xFF94A3B8),
            ),
            visualDensity: VisualDensity.compact,
          ),

          // Transkript yon paneli (G)
          IconButton(
            tooltip: _showTranscriptSidebar
                ? "Transkript yon panelini yopish (G)"
                : "Transkript yon paneli (G)",
            onPressed: _toggleTranscriptSidebar,
            icon: Icon(
              Icons.view_sidebar_outlined,
              size: 18,
              color: _showTranscriptSidebar
                  ? const Color(0xFF38BDF8)
                  : const Color(0xFFE2E8F0),
            ),
            visualDensity: VisualDensity.compact,
          ),

          // Subtitr ko'rinishi sozlamalari
          IconButton(
            tooltip: "Subtitr ko'rinishi va sozlamalari (T)",
            onPressed: _showSubtitleSettingsDialog,
            icon: Icon(Icons.palette_outlined, size: 18, color: _subTheme.badgeColor),
            visualDensity: VisualDensity.compact,
          ),
          const SizedBox(width: 8),

          // Kadr suratini olish (Snapshot)
          IconButton(
            tooltip: "Kadr suratini olish (P)",
            onPressed: _takeSnapshot,
            icon: const Icon(Icons.camera_alt_outlined, size: 18, color: Color(0xFFE2E8F0)),
            visualDensity: VisualDensity.compact,
          ),

          // Klaviatura yordam oynasi
          IconButton(
            tooltip: "Klaviatura tugmalari (?)",
            onPressed: _showShortcutsHelp,
            icon: const Icon(Icons.keyboard_outlined, size: 18, color: Color(0xFFE2E8F0)),
            visualDensity: VisualDensity.compact,
          ),

          // Tashqi pleyer
          if (widget.onOpenExternal != null)
            IconButton(
              tooltip: "Tashqi pleyerda ochish (VLC / mpv)",
              onPressed: () {
                _player?.pause();
                widget.onOpenExternal!(widget.videoPath);
              },
              icon: const Icon(Icons.open_in_new_rounded, size: 18, color: Color(0xFFE2E8F0)),
              visualDensity: VisualDensity.compact,
            ),

          // To'liq ekran tugmasi
          if (widget.onToggleFullscreen != null)
            IconButton(
              tooltip: widget.isFullscreen ? "To'liq ekrandan chiqish (F)" : "To'liq ekran (F)",
              onPressed: widget.onToggleFullscreen,
              icon: Icon(
                widget.isFullscreen ? Icons.fullscreen_exit_rounded : Icons.fullscreen_rounded,
                size: 20,
                color: Color(0xFFE2E8F0),
              ),
              visualDensity: VisualDensity.compact,
            ),

          // Yopish tugmasi
          IconButton(
            tooltip: "Yopish (Esc)",
            onPressed: widget.onClose,
            icon: const Icon(Icons.close_rounded, size: 20, color: Color(0xFFE2E8F0)),
            visualDensity: VisualDensity.compact,
          ),
        ],
      ),
    );
  }

  // --- Audio trek tanlagich ---
  Widget _buildAudioTrackSelector() {
    final realList = _realAudioTracks;
    if (realList.length <= 1) return const SizedBox.shrink();

    return PopupMenuButton<AudioTrack>(
      tooltip: "Audio trekni almashtirish (Asl ovoz / O'zbekcha AI Dublyaj)",
      initialValue: _track.audio,
      onSelected: (t) async {
        await _player?.setAudioTrack(t);
      },
      color: const Color(0xFF1E293B),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: Color(0xFF334155)),
      ),
      itemBuilder: (ctx) => [
        for (int i = 0; i < realList.length; i++)
          PopupMenuItem<AudioTrack>(
            value: realList[i],
            height: 38,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  _track.audio.id == realList[i].id
                      ? Icons.check_circle_rounded
                      : Icons.radio_button_unchecked_rounded,
                  size: 16,
                  color: _track.audio.id == realList[i].id ? const Color(0xFF38BDF8) : Colors.grey,
                ),
                const SizedBox(width: 8),
                Text(
                  _formatAudioTrackTitle(realList[i], i),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: _track.audio.id == realList[i].id ? FontWeight.w700 : FontWeight.normal,
                    color: _track.audio.id == realList[i].id ? Colors.white : const Color(0xFFCBD5E1),
                  ),
                ),
              ],
            ),
          ),
      ],
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
        decoration: BoxDecoration(
          color: const Color(0xFF0F172A),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: const Color(0xFF38BDF8).withValues(alpha: 0.5)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.audiotrack_rounded, size: 14, color: Color(0xFF38BDF8)),
            const SizedBox(width: 6),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 150),
              child: Text(
                _currentAudioLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF38BDF8)),
              ),
            ),
            const SizedBox(width: 4),
            const Icon(Icons.arrow_drop_down_rounded, size: 16, color: Color(0xFF38BDF8)),
          ],
        ),
      ),
    );
  }

  // --- Subtitr trek tanlagich ---
  Widget _buildSubtitleTrackSelector() {
    if (!_canToggleSubtitles) return const SizedBox.shrink();

    final realSubs = _realSubtitleTracks;
    final hasSub = _hasSubtitles || realSubs.isNotEmpty;
    final isGenerating = _isGeneratingLiveCaption;

    if (realSubs.length > 1) {
      return PopupMenuButton<SubtitleTrack>(
        tooltip: "Subtitr tilini tanlash / o'chirish (C)",
        onSelected: (st) async {
          final player = _player;
          if (player == null) return;
          if (st.id == 'no') {
            setState(() => _subtitlesEnabled = false);
            await player.setSubtitleTrack(SubtitleTrack.no());
          } else {
            setState(() => _subtitlesEnabled = true);
            await player.setSubtitleTrack(st);
          }
        },
        color: const Color(0xFF1E293B),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: const BorderSide(color: Color(0xFF334155)),
        ),
        itemBuilder: (ctx) => [
          PopupMenuItem<SubtitleTrack>(
            value: SubtitleTrack.no(),
            height: 38,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  !_subtitlesEnabled || _track.subtitle.id == 'no'
                      ? Icons.check_circle_rounded
                      : Icons.radio_button_unchecked_rounded,
                  size: 16,
                  color: !_subtitlesEnabled || _track.subtitle.id == 'no' ? Colors.amberAccent : Colors.grey,
                ),
                const SizedBox(width: 8),
                const Text("Subtitrni o'chirish", style: TextStyle(fontSize: 12, color: Color(0xFFCBD5E1))),
              ],
            ),
          ),
          for (int i = 0; i < realSubs.length; i++)
            PopupMenuItem<SubtitleTrack>(
              value: realSubs[i],
              height: 38,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    _subtitlesEnabled && _track.subtitle.id == realSubs[i].id
                        ? Icons.check_circle_rounded
                        : Icons.radio_button_unchecked_rounded,
                    size: 16,
                    color: _subtitlesEnabled && _track.subtitle.id == realSubs[i].id ? Colors.amberAccent : Colors.grey,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    _formatSubtitleTrackTitle(realSubs[i], i),
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: _subtitlesEnabled && _track.subtitle.id == realSubs[i].id ? FontWeight.w700 : FontWeight.normal,
                      color: _subtitlesEnabled && _track.subtitle.id == realSubs[i].id ? Colors.white : const Color(0xFFCBD5E1),
                    ),
                  ),
                ],
              ),
            ),
        ],
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
          decoration: BoxDecoration(
            color: _subtitlesEnabled ? Colors.amberAccent.withValues(alpha: 0.18) : Colors.white.withValues(alpha: 0.05),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: _subtitlesEnabled ? Colors.amberAccent.withValues(alpha: 0.5) : Colors.white.withValues(alpha: 0.15)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                _subtitlesEnabled ? Icons.subtitles_rounded : Icons.subtitles_off_rounded,
                size: 14,
                color: _subtitlesEnabled ? Colors.amberAccent : Colors.grey,
              ),
              const SizedBox(width: 6),
              Text(
                _subtitlesEnabled ? "Subtitr: Yoqiq" : "Subtitr: O'chiq",
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: _subtitlesEnabled ? Colors.amberAccent : Colors.grey,
                ),
              ),
              const SizedBox(width: 4),
              Icon(Icons.arrow_drop_down_rounded, size: 16, color: _subtitlesEnabled ? Colors.amberAccent : Colors.grey),
            ],
          ),
        ),
      );
    }

    String label;
    IconData icon;
    Color color;

    if (isGenerating) {
      label = "Subtitr: AI aniqlanmoqda...";
      icon = Icons.hourglass_top_rounded;
      color = const Color(0xFF38BDF8);
    } else if (hasSub) {
      label = _subtitlesEnabled ? "Subtitr: Yoqiq" : "Subtitr: O'chiq";
      icon = _subtitlesEnabled ? Icons.subtitles_rounded : Icons.subtitles_off_rounded;
      color = _subtitlesEnabled ? Colors.amberAccent : Colors.grey;
    } else {
      label = "⚡ Jonli Subtitr";
      icon = Icons.bolt_rounded;
      color = const Color(0xFF38BDF8);
    }

    return Tooltip(
      message: isGenerating
          ? "Jonli AI subtitr aniqlanmoqda..."
          : (hasSub
              ? (_subtitlesEnabled ? "Subtitrni o'chirish (C)" : "Subtitrni yoqish (C)")
              : "⚡ Jonli AI Subtitr yaratish (Live Caption) (C)"),
      child: InkWell(
        onTap: _toggleSubtitles,
        borderRadius: BorderRadius.circular(8),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.18),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: color.withValues(alpha: 0.5)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (isGenerating)
                const SizedBox(
                  width: 14,
                  height: 14,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF38BDF8)),
                  ),
                )
              else
                Icon(icon, size: 14, color: color),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: color,
                ),
              ),
              if (!hasSub && !isGenerating) ...[
                const SizedBox(width: 4),
                const Icon(Icons.arrow_drop_down_rounded, size: 16, color: Color(0xFF38BDF8)),
              ],
            ],
          ),
        ),
      ),
    );
  }

  // --- Pastki Studio boshqaruv doki ---
  Widget _buildBottomStudioDock() {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 6, 14, 10),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.bottomCenter,
          end: Alignment.topCenter,
          colors: [
            Colors.black.withValues(alpha: 0.95),
            Colors.black.withValues(alpha: 0.75),
            Colors.transparent,
          ],
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // 1. Interaktiv progress bar va vaqt indikatori
          _buildProgressBar(),

          const SizedBox(height: 4),

          // 2. Asosiy boshqaruv tugmalari paneli
          LayoutBuilder(
            builder: (context, constraints) {
              final rowWidth = constraints.maxWidth < 1020 ? 1020.0 : constraints.maxWidth;
              return FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: SizedBox(
                  width: rowWidth,
                  child: Row(
                    children: [
              // Play / Pause
              IconButton(
                tooltip: _playing ? "To'xtatish (Space)" : "O'ynatish (Space)",
                onPressed: _playOrPause,
                icon: Icon(
                  _playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
                  size: 26,
                  color: const Color(0xFF38BDF8),
                ),
                style: IconButton.styleFrom(
                  backgroundColor: const Color(0xFF1E293B),
                  padding: const EdgeInsets.all(6),
                ),
              ),
              const SizedBox(width: 3),

              // -10s orqaga
              IconButton(
                tooltip: "10 soniya orqaga (J)",
                onPressed: () => _seekRelative(const Duration(seconds: -10)),
                icon: const Icon(Icons.replay_10_rounded, size: 20, color: Color(0xFFCBD5E1)),
                visualDensity: VisualDensity.compact,
              ),

              // +10s oldinga
              IconButton(
                tooltip: "10 soniya oldinga (L)",
                onPressed: () => _seekRelative(const Duration(seconds: 10)),
                icon: const Icon(Icons.forward_10_rounded, size: 20, color: Color(0xFFCBD5E1)),
                visualDensity: VisualDensity.compact,
              ),

              // 1 kadr orqaga (frame step backward)
              IconButton(
                tooltip: "1 kadr orqaga (,)",
                onPressed: () => _stepFrame(forward: false),
                icon: const Icon(Icons.first_page_rounded, size: 19, color: Color(0xFF94A3B8)),
                visualDensity: VisualDensity.compact,
              ),

              // 1 kadr oldinga (frame step forward)
              IconButton(
                tooltip: "1 kadr oldinga (.)",
                onPressed: () => _stepFrame(forward: true),
                icon: const Icon(Icons.last_page_rounded, size: 19, color: Color(0xFF94A3B8)),
                visualDensity: VisualDensity.compact,
              ),

              const SizedBox(width: 4),

              // Ovoz boshqaruvi va 150% boost
              _buildVolumeControl(),

              const SizedBox(width: 6),

              // Vaqt matni
              InkWell(
                onTap: () => setState(() => _showRemainingTime = !_showRemainingTime),
                borderRadius: BorderRadius.circular(4),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                  child: Text(
                    _showRemainingTime
                        ? "${_formatDuration(_position)} / -${_formatDuration(_duration > _position ? _duration - _position : Duration.zero)}"
                        : "${_formatDuration(_position)} / ${_formatDuration(_duration)}",
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: Color(0xFFCBD5E1),
                      fontFamily: 'monospace',
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ),

              const Spacer(),

              // Yumshoq subtitr (CC) tugmasi — Asl matn
              _buildCCButton(),
              const SizedBox(width: 3),

              // Subtitr uslubi va sozlamalari
              _buildSubtitleAppearanceButton(),
              const SizedBox(width: 3),

              // Subtitr sinxronlash popupi
              _buildSubtitleSyncButton(),
              const SizedBox(width: 3),

              // Tezlik menyusi
              _buildSpeedSelector(),
              const SizedBox(width: 3),

              // A-B Takrorlash
              _buildABLoopButton(),
              const SizedBox(width: 2),

              // Video sikli (Loop video)
              IconButton(
                tooltip: _isLoopingVideo ? "Videoni siklda o'ynash yoqilgan" : "Videoni siklda o'ynash (Loop)",
                onPressed: _toggleVideoLoop,
                icon: Icon(
                  Icons.loop_rounded,
                  size: 19,
                  color: _isLoopingVideo ? const Color(0xFF38BDF8) : const Color(0xFF64748B),
                ),
                visualDensity: VisualDensity.compact,
              ),

              // Kadr proporsiyasi (Aspect ratio)
              IconButton(
                tooltip: "Kadr proporsiyasi: ${_aspectRatioMode.label}",
                onPressed: _cycleAspectRatio,
                icon: const Icon(Icons.aspect_ratio_rounded, size: 19, color: Color(0xFFCBD5E1)),
                visualDensity: VisualDensity.compact,
              ),

              // To'liq ekran
              if (widget.onToggleFullscreen != null)
                IconButton(
                  tooltip: widget.isFullscreen ? "Kichik ekranga qaytish (F)" : "To'liq ekran (F)",
                  onPressed: widget.onToggleFullscreen,
                  icon: Icon(
                    widget.isFullscreen ? Icons.fullscreen_exit_rounded : Icons.fullscreen_rounded,
                    size: 21,
                    color: const Color(0xFFCBD5E1),
                  ),
                  visualDensity: VisualDensity.compact,
                ),
            ],
          ),
                ),
              );
            },
          ),
        ],
      ),
    );
  }

  // --- Silliq va A-B takrorlash belgili progress bar ---
  Widget _buildProgressBar() {
    final totalMs = _duration.inMilliseconds;
    final posMs = _position.inMilliseconds.clamp(0, totalMs > 0 ? totalMs : 0);
    final value = totalMs > 0 ? (posMs / totalMs).clamp(0.0, 1.0) : 0.0;

    return SliderTheme(
      data: SliderThemeData(
        trackHeight: 3.5,
        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
        overlayShape: const RoundSliderOverlayShape(overlayRadius: 12),
        activeTrackColor: const Color(0xFF38BDF8),
        inactiveTrackColor: const Color(0xFF26262B),
        thumbColor: Colors.white,
        overlayColor: const Color(0xFF38BDF8).withValues(alpha: 0.25),
      ),
      child: Slider(
        value: value,
        onChanged: (v) {
          if (totalMs > 0) {
            final targetMs = (v * totalMs).round();
            _player?.seek(Duration(milliseconds: targetMs));
          }
        },
      ),
    );
  }

  // --- Ovoz va 150% Super Boost ---
  Widget _buildVolumeControl() {
    final isBoosted = _volume > 100.0;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: _isMuted ? "Ovozni yoqish (M)" : "Ovozsiz qilish (M)",
          onPressed: _toggleMute,
          icon: Icon(
            _isMuted || _volume == 0
                ? Icons.volume_off_rounded
                : (isBoosted ? Icons.volume_up_rounded : (_volume > 50 ? Icons.volume_up_rounded : Icons.volume_down_rounded)),
            size: 19,
            color: _isMuted || _volume == 0
                ? Colors.redAccent
                : (isBoosted ? Colors.amberAccent : const Color(0xFFCBD5E1)),
          ),
          visualDensity: VisualDensity.compact,
        ),
        SizedBox(
          width: 52,
          child: SliderTheme(
            data: SliderThemeData(
              trackHeight: 3.0,
              thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 4.5),
              overlayShape: const RoundSliderOverlayShape(overlayRadius: 9),
              activeTrackColor: isBoosted ? Colors.amberAccent : const Color(0xFF38BDF8),
              inactiveTrackColor: const Color(0xFF26262B),
              thumbColor: isBoosted ? Colors.amberAccent : Colors.white,
            ),
            child: Slider(
              value: _volume.clamp(0.0, 150.0),
              min: 0.0,
              max: 150.0,
              onChanged: _setVolume,
            ),
          ),
        ),
        Text(
          "${_volume.round()}%",
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w600,
            color: isBoosted ? Colors.amberAccent : const Color(0xFF94A3B8),
            fontFamily: 'monospace',
          ),
        ),
      ],
    );
  }

  // --- Yumshoq subtitr (CC) tugmasi — Asl matn / Jonli AI Subtitr ---
  Widget _buildCCButton() {
    final hasSub = _hasSubtitles || _realSubtitleTracks.isNotEmpty;
    final isGenerating = _isGeneratingLiveCaption;
    final isActive = _subtitlesEnabled && hasSub;

    String tooltip;
    if (isGenerating) {
      tooltip = "⚡ Jonli AI subtitr tayyorlanmoqda...";
    } else if (isActive) {
      tooltip = "Yumshoq subtitr (CC): Yoqilgan — Asl matn (C)";
    } else if (hasSub) {
      tooltip = "Yumshoq subtitr (CC) ni yoqish — Asl matn (C)";
    } else {
      tooltip = "⚡ Jonli AI Subtitr yaratish (Live Caption) (C)";
    }

    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: _toggleSubtitles,
        borderRadius: BorderRadius.circular(6),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: isGenerating
                ? const Color(0xFF0284C7).withValues(alpha: 0.25)
                : (isActive
                    ? const Color(0xFF38BDF8).withValues(alpha: 0.22)
                    : Colors.white.withValues(alpha: 0.06)),
            borderRadius: BorderRadius.circular(6),
            border: Border.all(
              color: isGenerating
                  ? const Color(0xFF38BDF8)
                  : (isActive
                      ? const Color(0xFF38BDF8)
                      : Colors.white.withValues(alpha: 0.12)),
              width: (isActive || isGenerating) ? 1.2 : 1.0,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (isGenerating)
                const SizedBox(
                  width: 14,
                  height: 14,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF38BDF8)),
                  ),
                )
              else
                Icon(
                  isActive
                      ? Icons.closed_caption_rounded
                      : (hasSub ? Icons.closed_caption_off_rounded : Icons.bolt_rounded),
                  size: 15,
                  color: (isActive || !hasSub)
                      ? const Color(0xFF38BDF8)
                      : const Color(0xFF94A3B8),
                ),
              const SizedBox(width: 4),
              Text(
                isGenerating ? "AI..." : "CC",
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.4,
                  color: (isActive || isGenerating || !hasSub)
                      ? const Color(0xFF38BDF8)
                      : const Color(0xFFCBD5E1),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // --- Subtitr sinxronlash popup tugmasi ---
  Widget _buildSubtitleSyncButton() {
    return PopupMenuButton<double>(
      tooltip: "Subtitr vaqtini to'g'irlash (Z / X)",
      onSelected: _setSubtitleDelay,
      color: const Color(0xFF1E293B),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: Color(0xFF334155)),
      ),
      itemBuilder: (ctx) => [
        const PopupMenuItem<double>(
          enabled: false,
          child: Text("Subtitr vaqtini siljitish:", style: TextStyle(fontSize: 11, color: Colors.grey)),
        ),
        const PopupMenuItem<double>(value: -0.5, child: Text("-0.50s (Ertaroq)")),
        const PopupMenuItem<double>(value: -0.2, child: Text("-0.20s")),
        const PopupMenuItem<double>(value: -0.1, child: Text("-0.10s (Z)")),
        const PopupMenuItem<double>(value: 0.0, child: Text("0.00s (Asl holat)", style: TextStyle(fontWeight: FontWeight.bold))),
        const PopupMenuItem<double>(value: 0.1, child: Text("+0.10s (X)")),
        const PopupMenuItem<double>(value: 0.2, child: Text("+0.20s")),
        const PopupMenuItem<double>(value: 0.5, child: Text("+0.50s (Kechroq)")),
      ],
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
        decoration: BoxDecoration(
          color: _subtitleDelaySec != 0.0
              ? const Color(0xFF38BDF8).withValues(alpha: 0.2)
              : Colors.white.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(
            color: _subtitleDelaySec != 0.0
                ? const Color(0xFF38BDF8).withValues(alpha: 0.5)
                : Colors.white.withValues(alpha: 0.12),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.sync_rounded, size: 13, color: Color(0xFFCBD5E1)),
            const SizedBox(width: 4),
            Text(
              "${_subtitleDelaySec >= 0 ? '+' : ''}${_subtitleDelaySec.toStringAsFixed(1)}s",
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
                color: _subtitleDelaySec != 0.0 ? const Color(0xFF38BDF8) : const Color(0xFFCBD5E1),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // --- Tezlik tanlash menyusi ---
  Widget _buildSpeedSelector() {
    const speeds = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

    return PopupMenuButton<double>(
      tooltip: "Ijro tezligi ([ / ])",
      initialValue: _rate,
      onSelected: _setRate,
      color: const Color(0xFF1E293B),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: Color(0xFF334155)),
      ),
      itemBuilder: (ctx) => [
        for (final s in speeds)
          PopupMenuItem<double>(
            value: s,
            height: 36,
            child: Row(
              children: [
                Icon(
                  (s - _rate).abs() < 0.05 ? Icons.check_rounded : null,
                  size: 15,
                  color: const Color(0xFF38BDF8),
                ),
                const SizedBox(width: 8),
                Text(
                  s == 1.0 ? "1.0x (Normal)" : "${s}x",
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: (s - _rate).abs() < 0.05 ? FontWeight.bold : FontWeight.normal,
                    color: (s - _rate).abs() < 0.05 ? Colors.white : const Color(0xFFCBD5E1),
                  ),
                ),
              ],
            ),
          ),
      ],
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
        decoration: BoxDecoration(
          color: _rate != 1.0 ? const Color(0xFF38BDF8).withValues(alpha: 0.2) : Colors.white.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(6),
          border: Border.all(
            color: _rate != 1.0 ? const Color(0xFF38BDF8).withValues(alpha: 0.5) : Colors.white.withValues(alpha: 0.12),
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.speed_rounded, size: 13, color: Color(0xFFCBD5E1)),
            const SizedBox(width: 4),
            Text(
              "${_rate.toStringAsFixed(1)}x",
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
                color: _rate != 1.0 ? const Color(0xFF38BDF8) : const Color(0xFFCBD5E1),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // --- A-B Takrorlash tugmasi ---
  Widget _buildABLoopButton() {
    final hasA = _loopA != null;
    final hasAB = _loopA != null && _loopB != null;

    String label = "A-B";
    if (hasAB) {
      label = "A-B Sikl";
    } else if (hasA) {
      label = "[A: ${_formatDuration(_loopA!)}]";
    }

    return Tooltip(
      message: hasAB
          ? "A-B Takrorlashni to'xtatish (R)"
          : (hasA ? "B nuqtani belgilash (R)" : "A nuqtani belgilash (R)"),
      child: InkWell(
        onTap: _toggleABLoop,
        borderRadius: BorderRadius.circular(6),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
          decoration: BoxDecoration(
            color: hasAB
                ? const Color(0xFF38BDF8).withValues(alpha: 0.25)
                : (hasA ? Colors.amberAccent.withValues(alpha: 0.2) : Colors.white.withValues(alpha: 0.06)),
            borderRadius: BorderRadius.circular(6),
            border: Border.all(
              color: hasAB
                  ? const Color(0xFF38BDF8)
                  : (hasA ? Colors.amberAccent : Colors.white.withValues(alpha: 0.12)),
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                hasAB ? Icons.repeat_rounded : Icons.repeat_one_rounded,
                size: 13,
                color: hasAB ? const Color(0xFF38BDF8) : (hasA ? Colors.amberAccent : const Color(0xFFCBD5E1)),
              ),
              const SizedBox(width: 4),
              Text(
                label,
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w600,
                  color: hasAB ? const Color(0xFF38BDF8) : (hasA ? Colors.amberAccent : const Color(0xFFCBD5E1)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
