import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import 'local_server.dart';
import 'ota_updater.dart';
import 'store.dart';
import 'sync_engine.dart';
import 'wheel_page.dart';

final GlobalKey<NavigatorState> _navKey = GlobalKey<NavigatorState>();

/// Vidjetdan ochilgan veb-marshrut (masalan `#/profile`). Ortga bosilganda
/// ilova bosh sahifasiga qaytmasdan, to'g'ridan-to'g'ri bosh ekranga chiqamiz.
String? _widgetHash;

/// true bo'lsa marshrut shu yerda ishlandi (g'ildirak sahifasi).
bool _openNative(String route) {
  if (route != 'wheel') return false;
  // Animatsiyasiz: vidjetdan bosilganda sahifa darhol chiqadi, ortga qaytganda
  // esa ostidagi bosh sahifa ko'rinib ketmaydi.
  _navKey.currentState?.push(
    PageRouteBuilder(
      transitionDuration: Duration.zero,
      reverseTransitionDuration: Duration.zero,
      opaque: true,
      pageBuilder: (_, __, ___) => const WheelPage(),
    ),
  );
  return true;
}

/// Yordamchi — Smart Gibrid Mobil Qobiq.
///
/// Ichki loopback server (`127.0.0.1`) orqali oflaynda 100% ishlaydi, internet
/// bo'lganda barcha o'zgarishlarni `https://y.shamsiyev.uz` bilan ikki tomonlama
/// sinxronlaydi va fonda Web Bundle + Snapshot + APK yangilanishlarini o'zi oladi.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Tizim panellari shaffof, WebView chegaralarini esa SafeArea belgilaydi.
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  runApp(const YordamchiApp());
}

class YordamchiApp extends StatelessWidget {
  const YordamchiApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: _navKey,
      title: 'Yordamchi',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.light(),
      darkTheme: ThemeData.dark(),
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
  bool _timerFullscreen = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _platformChannel.setMethodCallHandler((call) async {
      if (call.method == 'navigate') {
        final route = (call.arguments ?? '').toString().trim();
        if (route.isNotEmpty && !_openNative(route)) {
          _widgetHash = '#/$route';
          await _runJs(
            'if (window.App && App.go) App.go(${jsonEncode(route)});',
          );
        }
      }
      return null;
    });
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

  String _bridgeJs(String initialStatusJson) =>
      '''
(function () {
  window.__yordamchiShellStatus = $initialStatusJson;

  // Flutter SafeArea tizim paneli uchun joyni WebView tashqarisida ajratadi.
  document.documentElement.style.setProperty('--safe-b', '0px');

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
    setTimerSystemBars: function (hidden, fullscreen) {
      postAction(JSON.stringify({
        cmd: 'timerSystemBars', hidden: hidden === true, fullscreen: fullscreen
      }));
    },
    getStatus: function () { return window.__yordamchiShellStatus || null; },
    syncNow: function () {
      postAction('syncNow');
      return fetch('/__shell/sync_now', { cache: 'no-store' }).then(function (r) { return r.json(); });
    },
    checkUpdates: function () {
      if (postAction('checkUpdates')) return Promise.resolve(window.__yordamchiShellStatus);
      return fetch('/__shell/check_updates', { cache: 'no-store' }).then(function (r) { return r.json(); });
    },
    applyUpdate: function () {
      if (postAction('applyUpdate')) return Promise.resolve({ok: true});
      return fetch('/__shell/apply_update', { cache: 'no-store' }).then(function (r) { return r.json(); });
    },
    notify: function (payload) {
      postAction(JSON.stringify({ cmd: 'notify', payload: payload || {} }));
      return Promise.resolve({ ok: true });
    },
    scheduleNotifications: function (items) {
      postAction(JSON.stringify({ cmd: 'scheduleNotifications', items: Array.isArray(items) ? items : [] }));
      return Promise.resolve({ ok: true });
    },
    requestNotifyPermission: function () {
      postAction('requestNotifyPermission');
      return Promise.resolve('granted');
    },
    notifyHealth: function () {
      return new Promise(function (resolve) {
        var done = false;
        window.__ntHealth = function (r) { if (done) return; done = true; resolve(r); };
        postAction(JSON.stringify({ cmd: 'notifyHealth' }));
        setTimeout(function () { if (!done) { done = true; resolve(null); } }, 4000);
      });
    },
    notifyFix: function (kind) {
      postAction(JSON.stringify({ cmd: 'notifyFix', kind: String(kind || 'notif') }));
      return Promise.resolve({ ok: true });
    }
  };
  if (window.App && App.onShellStatus) {
    App.onShellStatus(window.__yordamchiShellStatus);
  }
  window.dispatchEvent(new Event('yordamchi:timer-bridge-ready'));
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

      late final WebViewController c;
      c = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(Colors.transparent)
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
            } else if (cmd == 'requestNotifyPermission') {
              unawaited(
                _platformChannel
                    .invokeMethod<dynamic>('requestNotifyPermission')
                    .catchError((_) => null),
              );
            } else if (cmd.startsWith('{')) {
              try {
                final data = jsonDecode(cmd) as Map<String, dynamic>;
                final c = data['cmd'];
                if (c == 'timerSystemBars' && data['hidden'] is bool) {
                  final fullscreen = data['fullscreen'];
                  unawaited(_setTimerSystemBars(
                    data['hidden'] as bool,
                    fullscreen: fullscreen is bool ? fullscreen : null,
                  ));
                } else if (c == 'openMediaLink') {
                  final raw = data['url'];
                  final url = raw is String ? Uri.tryParse(raw) : null;
                  if (url != null && url.scheme == 'https' && url.host.isNotEmpty && url.userInfo.isEmpty) {
                    unawaited(_platformChannel.invokeMethod<void>('openMediaLink', {'url': raw})
                        .catchError((Object _) => _runJs('App.toast("Havolani ochib bo‘lmadi");')));
                  }
                } else if (c == 'mediaDownload') {
                  final id = int.tryParse(data['id'].toString());
                  if (id != null && id > 0) {
                    unawaited(() async {
                      try {
                        await _platformChannel.invokeMethod<void>('downloadMedia', {
                          'url': '${srv.origin}/api?action=media_download&id=$id',
                          'name': (data['name'] ?? 'Media').toString(),
                        });
                        await _runJs('if (window.App) App.toast("Fayl yuklab olinmoqda…");');
                      } catch (_) {
                        await _runJs('if (window.App) App.toast("Yuklab olish boshlanmadi");');
                      }
                    }());
                  }
                } else if (c == 'notify') {
                  final p = (data['payload'] as Map?) ?? {};
                  final rawId = p['id'];
                  final notifId = rawId is num ? rawId.toInt() : null;
                  unawaited(
                    _platformChannel.invokeMethod<dynamic>('showNotification', {
                      if (notifId != null) 'id': notifId,
                      'title': (p['title'] ?? 'Yordamchi').toString(),
                      'body': (p['body'] ?? '').toString(),
                      'route': (p['route'] ?? 'kun').toString(),
                      'secName': (p['secName'] ?? '').toString(),
                      'color': (p['color'] ?? '').toString(),
                      'silent': p['silent'] == true,
                      'icon': (p['icon'] ?? '').toString(),
                    }).catchError((_) => null),
                  );
                } else if (c == 'notifyHealth') {
                  unawaited(() async {
                    try {
                      final r = await _platformChannel.invokeMethod<dynamic>('notifyHealth');
                      await _runJs('if (window.__ntHealth) window.__ntHealth(${jsonEncode(r)});');
                    } catch (_) {
                      await _runJs('if (window.__ntHealth) window.__ntHealth(null);');
                    }
                  }());
                } else if (c == 'notifyFix') {
                  unawaited(
                    _platformChannel.invokeMethod<dynamic>(
                      'notifyFix',
                      {'kind': (data['kind'] ?? 'notif').toString()},
                    ).catchError((_) => null),
                  );
                } else if (c == 'scheduleNotifications') {
                  final items = (data['items'] as List?) ?? const [];
                  unawaited(
                    _platformChannel.invokeMethod<dynamic>(
                      'scheduleNotifications',
                      {'items': items},
                    ).catchError((_) => null),
                  );
                }
              } catch (_) {}
            }
          },
        )
        ..setNavigationDelegate(
          NavigationDelegate(
            onPageStarted: (_) =>
                unawaited(_setTimerSystemBars(false, fullscreen: false)),
            onNavigationRequest: (req) {
              if (req.url.startsWith(srv.origin)) {
                return NavigationDecision.navigate;
              }
              return NavigationDecision.prevent;
            },
            onPageFinished: (_) async {
              await c.runJavaScript(
                'window.YordamchiOpenLink = true; window.YordamchiMediaDownload = true; window.YordamchiInstagramReply = true;',
              );
              await c.runJavaScript(_bridgeJs(jsonEncode(ota.statusPayload())));
              await ota.markBootHealthy();
              try {
                final pending = await _platformChannel.invokeMethod<String>(
                  'consumePendingRoute',
                );
                if (pending != null && pending.trim().isNotEmpty && !_openNative(pending.trim())) {
                  _widgetHash = '#/${pending.trim()}';
                  await _runJs(
                    'if (window.App && App.go) App.go(${jsonEncode(pending.trim())});',
                  );
                }
              } catch (_) {}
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
        );
      final platform = c.platform;
      if (platform is AndroidWebViewController) {
        await platform.setMediaPlaybackRequiresUserGesture(false);
        await platform.setOnShowFileSelector((params) async {
          try {
            final files = await _platformChannel.invokeListMethod<String>('pickUploadFiles', {
              'multiple': params.mode == FileSelectorMode.openMultiple,
              'mimeTypes': params.acceptTypes,
            });
            return files ?? const [];
          } on PlatformException {
            return const [];
          }
        });
      }
      await c.loadRequest(Uri.parse(srv.origin));

      _bgTimer?.cancel();
      _bgTimer = Timer.periodic(const Duration(seconds: 90), (_) {
        unawaited(sync.syncNow().catchError((Object _) {}));
        if (_store.authToken == null) unawaited(ota.checkUpdates(silent: true));
      });

      if (!mounted) return;
      setState(() {
        _sync = sync;
        _ota = ota;
        _server = srv;
        _controller = c;
      });

      // Dastlabki fonda sinxronlash va OTA yangilanishni tekshirish
      if (_store.authToken != null &&
          _store.offlinePreparedVersion != sync.shellVersion) {
        unawaited(sync.bootstrapAfterLogin().catchError((Object _) {}));
      } else {
        unawaited(sync.flushQueue());
      }
      unawaited(ota.checkUpdates(silent: true));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = '$e');
    }
  }

  @override
  void dispose() {
    _timerFullscreen = false;
    unawaited(_setTimerSystemBars(false));
    WidgetsBinding.instance.removeObserver(this);
    _bgTimer?.cancel();
    _server?.stop();
    _sync?.close();
    super.dispose();
  }

  Future<void> _setTimerSystemBars(bool hidden, {bool? fullscreen}) async {
    if (mounted && fullscreen != null && _timerFullscreen != fullscreen) {
      setState(() => _timerFullscreen = fullscreen);
    }
    try {
      await _platformChannel.invokeMethod<void>('timerSystemBars', {
        'hidden': hidden,
        'fullscreen': fullscreen ?? _timerFullscreen,
      });
    } on PlatformException {
      // Unsupported windows keep their platform defaults.
    } on MissingPluginException {
      // This bridge is implemented by the Android shell.
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = _controller;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final background = dark ? const Color(0xFF111111) : const Color(0xFFF4F6F9);
    final ink = dark ? Colors.white : const Color(0xFF111111);
    final systemIcons = dark ? Brightness.light : Brightness.dark;
    SystemChrome.setSystemUIOverlayStyle(
      SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: _timerFullscreen ? Brightness.light : systemIcons,
        systemNavigationBarColor: Colors.transparent,
        systemNavigationBarDividerColor: Colors.transparent,
        systemNavigationBarIconBrightness: _timerFullscreen ? Brightness.light : systemIcons,
        systemStatusBarContrastEnforced: _timerFullscreen ? false : null,
        systemNavigationBarContrastEnforced: !_timerFullscreen,
      ),
    );

    if (_error != null) {
      return Scaffold(
        backgroundColor: background,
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
                Text(
                  'Ilova ochilmadi',
                  style: TextStyle(
                    color: ink,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _error!,
                  textAlign: TextAlign.center,
                  style: TextStyle(color: ink.withAlpha(178), fontSize: 13),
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
      final colorFolder = dark ? 'oq' : 'qora';
      return Scaffold(
        backgroundColor: background,
        body: SafeArea(
          child: Stack(
            fit: StackFit.expand,
            children: [
              Center(
                child: Image.asset(
                  'assets/www/assets/icons/sh-png/$colorFolder/sh-192.png',
                  width: 96,
                  height: 96,
                  semanticLabel: 'Yordamchi yuklanmoqda',
                ),
              ),
              Positioned(
                left: 16,
                right: 16,
                bottom: 28,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Powered by',
                      style: TextStyle(color: ink.withAlpha(178), fontSize: 12),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      'Shamsiyev Shamsiddin',
                      style: TextStyle(
                        color: ink,
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        // Vidjetdan ochilgan sahifada turgan bo'lsak — bosh sahifaga o'tmasdan,
        // bir harakatda bosh ekranga (vidjet yoniga) qaytamiz.
        final wh = _widgetHash;
        if (wh != null) {
          final url = await c.currentUrl();
          if (url != null && url.endsWith(wh)) {
            _widgetHash = null;
            try {
              await _platformChannel.invokeMethod('moveToBack');
            } catch (_) {
              SystemNavigator.pop();
            }
            return;
          }
        }
        if (await c.canGoBack()) {
          await c.goBack();
        } else {
          SystemNavigator.pop();
        }
      },
      child: Scaffold(
        backgroundColor: background,
        // resizeToAvoidBottomInset: klaviatura ochilganda WebView o'lchamini kamaytiradi
        resizeToAvoidBottomInset: true,
        body: SafeArea(
          left: !_timerFullscreen,
          top: !_timerFullscreen,
          right: !_timerFullscreen,
          bottom: !_timerFullscreen,
          child: WebViewWidget(controller: c),
        ),
      ),
    );
  }
}
