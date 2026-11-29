import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'local_server.dart';
import 'ota_updater.dart';
import 'store.dart';
import 'sync_engine.dart';

/// Yordamchi — Smart Gibrid Mobil Qobiq.
///
/// Ichki loopback server (`127.0.0.1`) orqali oflaynda 100% ishlaydi, internet
/// bo'lganda barcha o'zgarishlarni `https://y.wstore.uz` bilan ikki tomonlama
/// sinxronlaydi va fonda Web Bundle + Snapshot + APK yangilanishlarini o'zi oladi.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Edge-to-edge — WebView butun ekranni egallaydi.
  // Status bar va nav bar shaffof bo'ladi; padding JS orqali yuboriladi.
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: Colors.transparent,
      systemNavigationBarDividerColor: Colors.transparent,
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );
  runApp(const YordamchiApp());
}

class YordamchiApp extends StatelessWidget {
  const YordamchiApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Yordamchi',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF0F1216),
      ),
      home: const AppShell(),
    );
  }
}

class AppShell extends StatefulWidget {
  const AppShell({super.key});

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with WidgetsBindingObserver {
  static const MethodChannel _platformChannel = MethodChannel(
    'uz.wstore.yordamchi/updater',
  );

  final Store _store = Store();
  LocalServer? _server;
  SyncEngine? _sync;
  OtaUpdater? _ota;
  WebViewController? _controller;
  Timer? _bgTimer;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _boot();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_onResume());
    }
  }

  Future<void> _onResume() async {
    final s = _sync;
    final o = _ota;
    if (s != null) {
      await s.syncNow();
    }
    if (o != null) {
      unawaited(o.checkUpdates(silent: true));
    }
    await _runJs(
      'if (window.App && App.checkRemoteSync) App.checkRemoteSync(true);',
    );
  }

  Future<void> _runJs(String code) async {
    final c = _controller;
    if (c == null) return;
    try {
      await c.runJavaScript(code);
    } catch (_) {}
  }

  void _pushStatusToWebView() {
    final o = _ota;
    if (o == null) return;
    final json = jsonEncode(o.statusPayload());
    unawaited(
      _runJs(
        'window.__yordamchiShellStatus = $json;'
        'if (window.App && App.onShellStatus) App.onShellStatus(window.__yordamchiShellStatus);',
      ),
    );
  }

  void _notifyWebViewDataChanged() {
    unawaited(
      _runJs(
        'if (window.RemoteStorageBridge && RemoteStorageBridge.reset) {'
        'var em = (window.Auth && Auth.user && (Auth.user.doktor_email || Auth.user.email)) || "";'
        'RemoteStorageBridge.reset(em).then(function(){ if (window.App && App._onDataUpdated) App._onDataUpdated(); });'
        '} else if (window.App && App._onDataUpdated) {'
        'App._onDataUpdated();'
        '}',
      ),
    );
  }

  String _bridgeJs(String initialStatusJson, {double safeTop = 0, double safeBottom = 0}) =>
      '''
(function () {
  window.__yordamchiShellStatus = $initialStatusJson;

  // Android WebView-da env(safe-area-inset-*) ishlamaydi — Flutter tomon yuboradi.
  (function applySafeArea() {
    var top    = ${safeTop.toStringAsFixed(1)};
    var bottom = ${safeBottom.toStringAsFixed(1)};
    var root = document.documentElement;
    root.style.setProperty('--safe-t', top + 'px');
    root.style.setProperty('--safe-b', bottom + 'px');
    // Brauzer env() variantlari ustiga yozamiz
    root.style.setProperty('--sat', top + 'px');
    root.style.setProperty('--sab', bottom + 'px');
  })();

  function postAction(cmd) {
    try {
      if (window.YordamchiBridge && YordamchiBridge.postMessage) {
        YordamchiBridge.postMessage(cmd);
        return true;
      }
    } catch (_) {}
    return false;
  }
  window.YordamchiShell = {
    isNative: true,
    platform: 'android',
    getStatus: function () { return window.__yordamchiShellStatus || null; },
    syncNow: function () {
      postAction('syncNow');
      return fetch('/__shell/sync_now', { cache: 'no-store' }).then(function (r) { return r.json(); });
    },
    checkUpdates: function () {
      postAction('checkUpdates');
      return fetch('/__shell/check_updates', { cache: 'no-store' }).then(function (r) { return r.json(); });
    },
    applyUpdate: function () {
      postAction('applyUpdate');
      return fetch('/__shell/apply_update', { cache: 'no-store' }).then(function (r) { return r.json(); });
    }
  };
  if (window.App && App.onShellStatus) {
    App.onShellStatus(window.__yordamchiShellStatus);
  }
})();
''';

  Future<void> _boot() async {
    try {
      await _store.init();

      var devName = 'Android';
      var shellVer = '2.0.0';
      try {
        final d = await _platformChannel.invokeMethod<String>('getDeviceName');
        if (d != null && d.trim().isNotEmpty) devName = d.trim();
        final v = await _platformChannel.invokeMethod<String>('getVersion');
        if (v != null && v.trim().isNotEmpty) shellVer = v.trim();
      } catch (_) {}

      late final LocalServer srv;
      late final SyncEngine sync;
      late final OtaUpdater ota;

      sync = SyncEngine(
        store: _store,
        deviceName: devName,
        shellVersion: shellVer,
        onStatusChanged: _pushStatusToWebView,
        onRemoteChanged: _notifyWebViewDataChanged,
        onSessionExpired: () {
          unawaited(
            _runJs(
              'if (window.Auth && Auth.showLogin) Auth.showLogin("Sessiya muddati tugadi. Qayta kiring.");',
            ),
          );
        },
      );

      ota = OtaUpdater(
        store: _store,
        shellVersion: shellVer,
        onStatusChanged: _pushStatusToWebView,
        onSnapshotUpdated: () {
          srv.invalidateSnapshotCache();
          _notifyWebViewDataChanged();
        },
        onApplyReload: () async {
          await _controller?.loadRequest(Uri.parse(srv.origin));
        },
      );
      await ota.initMetadata();

      srv = LocalServer(store: _store, sync: sync, ota: ota);
      srv.onSessionExpiredUi = () async {
        await _runJs(
          'if (window.Auth && Auth.showLogin) Auth.showLogin("Sessiya yakunlandi. Kod bilan qayta kiring.");',
        );
      };
      await srv.start();

      final c = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(const Color(0xFF0F1216))
        ..addJavaScriptChannel(
          'YordamchiBridge',
          onMessageReceived: (JavaScriptMessage msg) {
            final cmd = msg.message;
            if (cmd == 'syncNow') {
              unawaited(sync.syncNow());
            } else if (cmd == 'checkUpdates') {
              unawaited(ota.checkUpdates(silent: false));
            } else if (cmd == 'applyUpdate') {
              unawaited(ota.applyUpdate());
            }
          },
        )
        ..setNavigationDelegate(
          NavigationDelegate(
            onNavigationRequest: (req) {
              if (req.url.startsWith(srv.origin)) {
                return NavigationDecision.navigate;
              }
              return NavigationDecision.prevent;
            },
            onPageFinished: (_) async {
              await ota.markBootHealthy();
              // safe-area insets ni olish (mounted bo'lsa)
              double safeTop = 0;
              double safeBottom = 0;
              if (mounted) {
                final padding = MediaQuery.of(context).padding;
                safeTop = padding.top;
                safeBottom = padding.bottom;
              }
              await _runJs(_bridgeJs(jsonEncode(ota.statusPayload()), safeTop: safeTop, safeBottom: safeBottom));
            },
            onWebResourceError: (e) async {
              if (e.isForMainFrame == true) {
                final rolledBack = await ota.rollbackToPrev();
                if (rolledBack) {
                  await _controller?.loadRequest(Uri.parse(srv.origin));
                  return;
                }
                if (mounted) setState(() => _error = e.description);
              }
            },
          ),
        )
        ..loadRequest(Uri.parse(srv.origin));

      _bgTimer?.cancel();
      _bgTimer = Timer.periodic(const Duration(seconds: 90), (_) {
        unawaited(sync.flushQueue());
        unawaited(sync.refreshSyncMeta(triggerUiRefresh: true));
      });

      if (!mounted) return;
      setState(() {
        _sync = sync;
        _ota = ota;
        _server = srv;
        _controller = c;
      });

      // Dastlabki fonda sinxronlash va OTA yangilanishni tekshirish
      unawaited(sync.flushQueue());
      unawaited(ota.checkUpdates(silent: true));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = '$e');
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _bgTimer?.cancel();
    _server?.stop();
    _sync?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _controller;

    if (_error != null) {
      return Scaffold(
        backgroundColor: const Color(0xFF0F1216),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.error_outline,
                  color: Color(0xFFF0564B),
                  size: 44,
                ),
                const SizedBox(height: 14),
                const Text(
                  'Ilova ochilmadi',
                  style: TextStyle(
                    color: Color(0xFFE7ECF3),
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _error!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Color(0xFF7B8798),
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 18),
                FilledButton(
                  onPressed: () {
                    setState(() => _error = null);
                    _boot();
                  },
                  child: const Text('Qayta urinish'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (c == null) {
      return const Scaffold(
        backgroundColor: Color(0xFF0F1216),
        body: Center(
          child: CircularProgressIndicator(color: Color(0xFF2CBB5D)),
        ),
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        if (await c.canGoBack()) {
          await c.goBack();
        } else {
          SystemNavigator.pop();
        }
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF0F1216),
        // resizeToAvoidBottomInset: klaviatura ochilganda WebView o'lchamini kamaytiradi
        resizeToAvoidBottomInset: true,
        body: _WebViewWithInsets(controller: c),
      ),
    );
  }
}

/// WebView-ni edge-to-edge ko'rsatadi va tizim insets (status bar, nav bar)
/// ni CSS env() o'zgaruvchilari sifatida saytga JS orqali yuboradi.
class _WebViewWithInsets extends StatelessWidget {
  const _WebViewWithInsets({required this.controller});
  final WebViewController controller;

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    final top = mq.padding.top;
    final bottom = mq.padding.bottom;

    // Sahifa yangilanganida ham insets-ni yuboramiz (masalan, orientation o'zgarganda).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      controller.runJavaScript('''
(function() {
  var top = $top, bottom = $bottom;
  var r = document.documentElement;
  // CSS faylida ishlatilayotgan nom: --safe-b va --safe-t
  r.style.setProperty('--safe-b', bottom + 'px');
  r.style.setProperty('--safe-t', top + 'px');
  if (window.App && App.onSafeAreaChanged) {
    App.onSafeAreaChanged({ top: top, bottom: bottom });
  }
})();
''').catchError((_) {});
    });

    return WebViewWidget(controller: controller);
  }
}
