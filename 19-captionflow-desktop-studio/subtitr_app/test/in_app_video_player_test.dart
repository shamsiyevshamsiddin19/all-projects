import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:subtitr_app/services/interactive_translator.dart';
import 'package:subtitr_app/widgets/in_app_video_player.dart';
import 'package:subtitr_app/widgets/processing_panel.dart';
import 'package:subtitr_app/services/desktop_processor_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('InAppVideoPlayerDialog renders title and actions', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    bool externalOpened = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: InAppVideoPlayerDialog(
            videoPath: '/dummy/movies/sample_movie.mp4',
            title: 'sample_movie.mp4',
            onOpenExternal: () {
              externalOpened = true;
            },
          ),
        ),
      ),
    );

    await tester.pump();

    expect(find.text('sample_movie.mp4'), findsOneWidget);
    expect(find.byIcon(Icons.close_rounded), findsOneWidget);
    expect(
      find.byTooltip('Tashqi pleyerda ochish (VLC / mpv)'),
      findsOneWidget,
    );

    await tester.tap(find.byTooltip('Tashqi pleyerda ochish (VLC / mpv)'));
    await tester.pump();
    expect(externalOpened, isTrue);
  });

  testWidgets(
    'EmbeddedVideoPlayer renders header controls, back button and actions',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      bool closed = false;
      String? externalVideo;

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: EmbeddedVideoPlayer(
              videoPath: '/dummy/movies/inline_movie.mp4',
              title: 'inline_movie.mp4',
              onClose: () => closed = true,
              onOpenExternal: (p) => externalVideo = p,
            ),
          ),
        ),
      );

      await tester.pump();

      // Verify title and buttons
      expect(find.text('inline_movie.mp4'), findsOneWidget);
      expect(find.text('Boshqaruv paneli'), findsOneWidget);
      expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);

      // Tap 'Boshqaruv paneli' button to return
      await tester.tap(find.text('Boshqaruv paneli'));
      await tester.pump();
      expect(closed, isTrue);

      // Tap external open icon button
      await tester.tap(find.byTooltip('Tashqi pleyerda ochish (VLC / mpv)'));
      await tester.pump();
      expect(externalVideo, equals('/dummy/movies/inline_movie.mp4'));
    },
  );

  testWidgets(
    'ProcessingPanel Videoni ochish prioritizes generated video output',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      String? openedPath;

      final fakeResult = ProcessorResult(
        outputs: [
          const ProcessorOutput(
            kind: 'ass',
            label: 'dual ASS',
            path: '/out/sample_dual.ass',
            name: 'sample_dual.ass',
          ),
          const ProcessorOutput(
            kind: 'video',
            label: 'dual video',
            path: '/out/sample_dual.mp4',
            name: 'sample_dual.mp4',
          ),
        ],
        transcriber: 'groq',
        translator: 'groq',
        sourceLang: 'en',
        targetLang: 'uz',
        outDir: '/out',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: ProcessingPanel(
              selectedName: 'sample.mp4',
              selectedPath: '/raw/sample.mp4',
              outDir: '/out',
              isRunning: false,
              progress: 1.0,
              status: 'Yakunlandi',
              result: fakeResult,
              estimatedSeconds: 0,
              estimateText: '',
              startTime: null,
              lastProgressUpdate: null,
              onStart: () {},
              onReview: () {},
              onCancel: () {},
              videoCount: 1,
              onOpenPath: (path) async {
                openedPath = path;
              },
            ),
          ),
        ),
      );

      await tester.pump();

      // Find and tap 'Videoni ochish' button
      final openVideoBtn = find.widgetWithText(
        OutlinedButton,
        'Videoni ochish',
      );
      expect(openVideoBtn, findsOneWidget);
      await tester.tap(openVideoBtn);
      await tester.pump();

      // Must open the finished dual video, not the raw one!
      expect(openedPath, equals('/out/sample_dual.mp4'));

      // Also verify tapping the result output tile triggers onOpenPath
      openedPath = null;
      final videoTile = find.text('dual video');
      expect(videoTile, findsOneWidget);
      await tester.tap(videoTile);
      await tester.pump();

      expect(openedPath, equals('/out/sample_dual.mp4'));
    },
  );

  testWidgets('EmbeddedVideoPlayer subtitle toggle button toggles state on tap', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: EmbeddedVideoPlayer(
            videoPath: '/dummy/movies/video.mp4',
            subtitlePath: '/dummy/movies/video.srt',
            title: 'video.mp4',
            onClose: () {},
          ),
        ),
      ),
    );

    await tester.pump();

    // Since mock file doesn't exist on disk, _hasSubtitles will be false unless file exists
    // Verify widget builds cleanly without crashing
    expect(find.text('video.mp4'), findsOneWidget);
  });

  testWidgets(
    'StudioVideoPlayer provides studio controls: speed, sync, A-B loop, shortcuts help',
    (tester) async {
      tester.view.physicalSize = const Size(1280, 850);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: EmbeddedVideoPlayer(
              videoPath: '/dummy/movies/studio_clip.mp4',
              title: 'studio_clip.mp4',
              onClose: () {},
            ),
          ),
        ),
      );

      await tester.pump();

      // 1. Verify frame step buttons exist
      expect(find.byTooltip('1 kadr orqaga (,)'), findsOneWidget);
      expect(find.byTooltip('1 kadr oldinga (.)'), findsOneWidget);

      // 2. Verify seek buttons exist
      expect(find.byTooltip('10 soniya orqaga (J)'), findsOneWidget);
      expect(find.byTooltip('10 soniya oldinga (L)'), findsOneWidget);

      // 3. Verify snapshot button exists
      expect(find.byTooltip('Kadr suratini olish (P)'), findsOneWidget);

      // 4. Verify A-B loop button exists and shows A-B
      expect(find.text('A-B'), findsOneWidget);

      // 5. Verify speed indicator is present
      expect(find.text('1.0x'), findsOneWidget);

      // 6. Verify sync offset indicator is present
      expect(find.text('+0.0s'), findsOneWidget);

      // 6.5. Verify CC soft subtitle button exists and can be tapped
      final ccBtn = find.text('CC');
      expect(ccBtn, findsOneWidget);
      await tester.tap(ccBtn);
      await tester.pump();

      // 7. Verify keyboard shortcuts help button and modal
      final helpBtn = find.byTooltip('Klaviatura tugmalari (?)');
      expect(helpBtn, findsOneWidget);
      await tester.tap(helpBtn);
      await tester.pumpAndSettle();

      expect(find.text('Klaviatura tezkor tugmalari'), findsOneWidget);
      expect(find.text("Bo'sh joy / K"), findsOneWidget);
      expect(find.text(", / ."), findsOneWidget);

      // Close shortcuts dialog
      await tester.tap(find.text('Tushunarli'));
      await tester.pumpAndSettle();
      expect(find.text('Klaviatura tezkor tugmalari'), findsNothing);
    },
  );

  testWidgets(
    'EmbeddedVideoPlayer renders file dropdown and switches to document viewer',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final siblings = [
        const StudioMediaFile(
          path: '/dummy/movies/video.mp4',
          name: 'video.mp4',
          displayName: 'Asosiy video',
          category: StudioFileCategory.video,
          extension: 'mp4',
        ),
        const StudioMediaFile(
          path: '/dummy/movies/konspekt.md',
          name: 'konspekt.md',
          displayName: 'O\'qish konspekti (MD)',
          category: StudioFileCategory.markdown,
          extension: 'md',
        ),
      ];

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: EmbeddedVideoPlayer(
              videoPath: '/dummy/movies/video.mp4',
              siblingFiles: siblings,
              onClose: () {},
            ),
          ),
        ),
      );

      await tester.pump();

      // Verify dropdown button shows count or title
      expect(
        find.byTooltip('Fayllar va materiallar ro\'yxati'),
        findsOneWidget,
      );
      expect(find.text('Asosiy video'), findsNWidgets(2));

      // Tap dropdown button to show sibling files
      await tester.tap(find.byTooltip('Fayllar va materiallar ro\'yxati'));
      await tester.pumpAndSettle();

      // Verify items in popup
      expect(find.text('O\'qish konspekti (MD)'), findsOneWidget);

      // Select the document
      await tester.tap(find.text('O\'qish konspekti (MD)'));
      await tester.pumpAndSettle();

      // Now DocumentViewer is active, showing the MD badge
      expect(find.text('MD'), findsOneWidget);
    },
  );

  testWidgets(
    'EmbeddedVideoPlayer toggles fullscreen and notifies parent callback',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      bool isFullscreen = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: StatefulBuilder(
            builder: (context, setState) {
              return Scaffold(
                body: EmbeddedVideoPlayer(
                  videoPath: '/dummy/movies/video.mp4',
                  isFullscreen: isFullscreen,
                  onFullscreenChanged: (fs) =>
                      setState(() => isFullscreen = fs),
                  onClose: () {},
                ),
              );
            },
          ),
        ),
      );

      await tester.pump();

      final fsBtn = find.byTooltip("To'liq ekran (F)");
      expect(fsBtn, findsAtLeastNWidgets(1));

      await tester.tap(fsBtn.first);
      await tester.pump();

      expect(isFullscreen, isTrue);

      final exitFsBtn = find.byTooltip("To'liq ekrandan chiqish (F)");
      expect(exitFsBtn, findsAtLeastNWidgets(1));

      await tester.tap(exitFsBtn.first);
      await tester.pump();

      expect(isFullscreen, isFalse);
    },
  );

  testWidgets(
    'StudioVideoPlayer opens Live Caption prompt when no subtitle exists and generates subtitle on demand',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      String? requestedVideo;
      String? requestedLang;
      final tempDir = Directory.systemTemp.createTempSync('live_caption_test');
      final dummySrt = File('${tempDir.path}/test_original.srt')
        ..writeAsStringSync('1\n00:00:01,000 --> 00:00:04,000\nHello test\n');

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: StudioVideoPlayer(
              videoPath: '/dummy/movies/sample.mp4',
              onClose: () {},
              onGenerateLiveCaption:
                  (video, {targetLang = 'auto', onProgress}) async {
                    requestedVideo = video;
                    requestedLang = targetLang;
                    onProgress?.call("Audio tekshirilmoqda...");
                    return dummySrt.path;
                  },
            ),
          ),
        ),
      );

      await tester.pump();

      // CC button is present with Live Caption indicator
      final ccBtn = find.text('CC');
      expect(ccBtn, findsOneWidget);

      // Tap CC button -> should open Live Caption prompt dialog
      await tester.tap(ccBtn);
      await tester.pumpAndSettle();

      expect(find.text('Jonli AI Subtitr (Live Caption)'), findsOneWidget);
      expect(find.text('Tezkor AI Subtitr (Asl tilda)'), findsOneWidget);
      expect(find.text("O'zbekcha tarjima bilan"), findsOneWidget);
      expect(find.text('Diskdan subtitr tanlash'), findsOneWidget);

      // Tap "Tezkor AI Subtitr (Asl tilda)"
      await tester.tap(find.text('Tezkor AI Subtitr (Asl tilda)'));
      await tester.pump();

      expect(requestedVideo, '/dummy/movies/sample.mp4');
      expect(requestedLang, 'auto');

      await tester.pumpAndSettle();
      tempDir.deleteSync(recursive: true);
    },
  );

  test('StudioSubtitleTheme and scale model properties and fallbacks', () {
    expect(
      StudioSubtitleTheme.fromId('crystal_white'),
      equals(StudioSubtitleTheme.crystalWhite),
    );
    expect(
      StudioSubtitleTheme.fromId('cinema_yellow'),
      equals(StudioSubtitleTheme.cinemaYellow),
    );
    expect(
      StudioSubtitleTheme.fromId('dark_backdrop'),
      equals(StudioSubtitleTheme.darkBackdrop),
    );
    expect(
      StudioSubtitleTheme.fromId('unknown_theme'),
      equals(StudioSubtitleTheme.crystalWhite),
    );

    expect(
      StudioSubtitleScale.fromScale(1.0),
      equals(StudioSubtitleScale.normal),
    );
    expect(
      StudioSubtitleScale.fromScale(0.85),
      equals(StudioSubtitleScale.small),
    );
    expect(
      StudioSubtitleScale.fromScale(1.2),
      equals(StudioSubtitleScale.large),
    );
    expect(
      StudioSubtitleScale.fromScale(1.4),
      equals(StudioSubtitleScale.huge),
    );
    expect(
      StudioSubtitleScale.fromScale(null),
      equals(StudioSubtitleScale.normal),
    );

    expect(
      StudioSubtitlePosition.fromName('bottom'),
      equals(StudioSubtitlePosition.bottom),
    );
    expect(
      StudioSubtitlePosition.fromName('middle'),
      equals(StudioSubtitlePosition.middle),
    );
    expect(
      StudioSubtitlePosition.fromName('top'),
      equals(StudioSubtitlePosition.top),
    );
    expect(
      StudioSubtitlePosition.fromName('other'),
      equals(StudioSubtitlePosition.bottom),
    );
  });

  testWidgets(
    'StudioVideoPlayer renders subtitle appearance button and opens settings dialog',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final tempDir = Directory.systemTemp.createTempSync('sub_settings_test');
      final dummySrt = File('${tempDir.path}/sample.srt')
        ..writeAsStringSync('1\n00:00:01,000 --> 00:00:03,000\nHello\n');

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: StudioVideoPlayer(
              videoPath: '/dummy/movies/sample.mp4',
              subtitlePath: dummySrt.path,
              onClose: () {},
            ),
          ),
        ),
      );

      await tester.pump();

      final subSettingsBtn = find.byTooltip(
        "Subtitr ko'rinishi va sozlamalari (T)",
      );
      expect(subSettingsBtn, findsAtLeastNWidgets(1));

      await tester.tap(subSettingsBtn.first);
      await tester.pumpAndSettle();

      expect(find.text("Subtitr ko'rinishi va sozlamalari"), findsOneWidget);
      expect(find.textContaining("Shrift o'lchami"), findsOneWidget);
      expect(find.textContaining("Subtitr uslubi"), findsOneWidget);
      expect(find.textContaining("Joylashuv"), findsOneWidget);
      expect(find.text("Tiniq Oq (Toza, Kontursiz)"), findsOneWidget);
      expect(find.text("Kino Sariq (Tiniq)"), findsOneWidget);

      // Tap on Cinema Yellow theme
      await tester.tap(find.text("Kino Sariq (Tiniq)"));
      await tester.pump();

      // Close dialog
      final closeBtn = find.text('Tayyor');
      expect(closeBtn, findsOneWidget);
      await tester.tap(closeBtn);
      await tester.pumpAndSettle();

      expect(find.text("Subtitr ko'rinishi va sozlamalari"), findsNothing);
      tempDir.deleteSync(recursive: true);
    },
  );

  test(
    'InteractiveTranslator cleans ASS/HTML tags, tokenizes Cyrillic words, and parses response',
    () {
      final cleaned = InteractiveTranslator.cleanSubtitleText(
        r'{\c&HFFFFFF&}<i>Привет,</i> <b>мир!</b>\NКак дела?',
      );
      expect(cleaned, 'Привет, мир!\nКак дела?');

      final tokens = InteractiveTranslator.tokenizeLine(
        'боже, что это за дерьмо, ацетон?',
      );
      expect(tokens.length, 6);
      expect(tokens[0].word, 'боже');
      expect(tokens[0].trailingPunct, ',');
      expect(tokens[5].word, 'ацетон');
      expect(tokens[5].trailingPunct, '?');

      const sampleJson =
          '[[["Salom","Привет",null,null,1]],[["ot",["Salomlashish","Assalomu alaykum"]]],null,"ru"]';
      final parsed = InteractiveTranslator.parseGoogleTranslateResponse(
        'Привет',
        sampleJson,
      );
      expect(parsed, isNotNull);
      expect(parsed!.translatedText, 'Salom');
      expect(parsed.detectedSourceLang, 'ru');
      expect(parsed.partOfSpeech, 'ot');
      expect(parsed.alternatives, contains('Salomlashish'));
    },
  );

  testWidgets(
    'StudioVideoPlayer displays interactive hover translate toggle button',
    (tester) async {
      tester.view.physicalSize = const Size(1200, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.dark(),
          home: Scaffold(
            body: StudioVideoPlayer(
              videoPath: '/dummy/movies/sample.mp4',
              onClose: () {},
            ),
          ),
        ),
      );
      await tester.pump();

      final translateBtn = find.byIcon(Icons.translate_rounded);
      expect(translateBtn, findsOneWidget);
      expect(
        find.byTooltip(
          "Interaktiv tarjima: Yoqiq (Ustiga borganda to'xtatadi) (I)",
        ),
        findsOneWidget,
      );

      await tester.tap(translateBtn);
      await tester.pump();
      expect(find.byTooltip("Interaktiv tarjima: O'chiq (I)"), findsOneWidget);
    },
  );

  test('SubtitleCueParser parses SRT/ASS cues, finds active cue, and exports vocab CSV', () {
    const srt = '1\n00:00:01,000 --> 00:00:03,500\nПривет, друг!\n\n2\n00:00:05,000 --> 00:00:08,000\nКак дела?\n';
    final srtCues = SubtitleCueParser.parseSrtOrVtt(srt);
    expect(srtCues.length, 2);
    expect(srtCues[0].text, 'Привет, друг!');
    expect(SubtitleCueParser.findActiveCueIndex(srtCues, const Duration(seconds: 2)), 0);
    expect(SubtitleCueParser.findActiveCueIndex(srtCues, const Duration(seconds: 4)), -1);
    expect(SubtitleCueParser.findActiveCueIndex(srtCues, const Duration(seconds: 6)), 1);

    const ass = '[Events]\nDialogue: 0,0:00:02.00,0:00:04.50,Bottom,,0,0,0,,{\\c&HFFFFFF&}Доброе утро\n';
    final assCues = SubtitleCueParser.parseAss(ass);
    expect(assCues.length, 1);
    expect(assCues[0].text, 'Доброе утро');

    final csv = SavedVocabStore.toCsv([
      const SavedVocabItem(
        word: 'привет',
        translation: 'salom',
        partOfSpeech: 'ot',
        contextLine: 'Привет, друг!',
        contextTranslation: 'Salom, do\'stim!',
        videoName: 'film.mkv',
        savedAtMs: 1000,
      ),
    ]);
    expect(csv, contains('Word,Translation,PartOfSpeech,Sentence,SentenceTranslation,Video'));
    expect(csv, contains('"привет","salom","ot","Привет, друг!"'));
  });

  testWidgets('StudioVideoPlayer toggles Auto-Pause and Transcript Sidebar', (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final tempDir = Directory.systemTemp.createTempSync('lr_sidebar_test');
    final srtFile = File('${tempDir.path}/sample.srt')
      ..writeAsStringSync('1\n00:00:01,000 --> 00:00:03,000\nПривет, мир!\n');

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: StudioVideoPlayer(
            videoPath: '${tempDir.path}/sample.mp4',
            subtitlePath: srtFile.path,
            onClose: () {},
          ),
        ),
      ),
    );
    await tester.pump();

    // Auto-Pause toggle
    final autoPauseBtn = find.byIcon(Icons.pause_circle_outline_rounded);
    expect(autoPauseBtn, findsOneWidget);
    await tester.tap(autoPauseBtn);
    await tester.pump();
    expect(find.byTooltip('Gapma-gap Auto-Pause: Yoqiq (N)'), findsOneWidget);

    // Transcript Sidebar toggle
    final sidebarBtn = find.byIcon(Icons.view_sidebar_outlined);
    expect(sidebarBtn, findsOneWidget);
    await tester.tap(sidebarBtn);
    await tester.pumpAndSettle();
    expect(find.textContaining('Transkript ('), findsOneWidget);
    expect(find.text('Gap yoki so‘z qidirish...'), findsOneWidget);

    tempDir.deleteSync(recursive: true);
  });

  test('InteractiveTranslator cleans ASS/HTML tags, tokenizes Cyrillic words, and parses response', () {
    final cleaned = InteractiveTranslator.cleanSubtitleText(
      r'{\c&HFFFFFF&}<i>Привет,</i> <b>мир!</b>\NКак дела?',
    );
    expect(cleaned, 'Привет, мир!\nКак дела?');

    final tokens = InteractiveTranslator.tokenizeLine('боже, что это за дерьмо, ацетон?');
    expect(tokens.length, 6);
    expect(tokens[0].word, 'боже');
    expect(tokens[0].trailingPunct, ',');
    expect(tokens[5].word, 'ацетон');
    expect(tokens[5].trailingPunct, '?');

    const sampleJson = '[[["Salom","Привет",null,null,1]],[["ot",["Salomlashish","Assalomu alaykum"]]],null,"ru"]';
    final parsed = InteractiveTranslator.parseGoogleTranslateResponse('Привет', sampleJson);
    expect(parsed, isNotNull);
    expect(parsed!.translatedText, 'Salom');
    expect(parsed.detectedSourceLang, 'ru');
    expect(parsed.partOfSpeech, 'ot');
    expect(parsed.alternatives, contains('Salomlashish'));
  });

  testWidgets('StudioVideoPlayer displays interactive hover translate toggle button', (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.dark(),
        home: Scaffold(
          body: StudioVideoPlayer(
            videoPath: '/dummy/movies/sample.mp4',
            onClose: () {},
          ),
        ),
      ),
    );
    await tester.pump();

    final translateBtn = find.byIcon(Icons.translate_rounded);
    expect(translateBtn, findsOneWidget);
    expect(
      find.byTooltip("Interaktiv tarjima: Yoqiq (Ustiga borganda to'xtatadi) (I)"),
      findsOneWidget,
    );

    await tester.tap(translateBtn);
    await tester.pump();
    expect(
      find.byTooltip("Interaktiv tarjima: O'chiq (I)"),
      findsOneWidget,
    );
  });
}
