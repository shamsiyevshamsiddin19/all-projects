import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart' show rootBundle;

import 'api_actions.dart';
import 'ota_updater.dart';
import 'offline_files.dart';
import 'store.dart';
import 'sync_engine.dart';

/// Ilova ichidagi gibrid HTTP server (`127.0.0.1`).
///
/// 1. Statik fayllarni avval `ota/www_active/` (avtomatik yangilangan nusxa),
///    bo'lmasa APK ichidagi `assets/www/` dan beradi.
/// 2. Oldin yuklangan oflayn nusxani qurilma xotirasidan o'qiydi.
/// 3. `/api` so'rovlarini onlaynda `https://y.shamsiyev.uz` ga `Bearer <app_token>` bilan
///    uzatadi, keshlaydi; oflaynda esa kesh + `sync_queue.json` bilan ishlaydi.
class LocalServer {
  final Store store;
  final SyncEngine sync;
  final OtaUpdater ota;

  HttpServer? _server;
  Map<String, dynamic>? _snapshot;
  Future<void> Function()? _onSessionExpiredUi;

  LocalServer({required this.store, required this.sync, required this.ota});

  int get port => _server?.port ?? 0;
  String get origin => 'http://127.0.0.1:$port';

  set onSessionExpiredUi(Future<void> Function()? fn) {
    _onSessionExpiredUi = fn;
  }

  void invalidateSnapshotCache() {
    _snapshot = null;
  }

  Future<void> start() async {
    _server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _server!.listen(_handle, onError: (_) {});
  }

  Future<void> stop() async {
    await _server?.close(force: true);
    _server = null;
  }

  Future<Map<String, dynamic>> _snap() async {
    if (_snapshot != null) return _snapshot!;
    if (await store.otaSnapshotFile.exists()) {
      try {
        final decoded = jsonDecode(await store.otaSnapshotFile.readAsString());
        if (decoded is Map<String, dynamic>) {
          _snapshot = decoded;
          return _snapshot!;
        }
      } catch (_) {}
    }
    _snapshot = <String, dynamic>{};
    return _snapshot!;
  }

  Future<void> _handle(HttpRequest req) async {
    try {
      final path = req.uri.path;
      if (path == '/api') {
        await _api(req);
      } else if (path.startsWith('/__shell/')) {
        await _shellEndpoint(req, path);
      } else {
        await _static(req, path);
      }
    } catch (e) {
      req.response.statusCode = 500;
      req.response.headers.contentType = ContentType.json;
      req.response.write(jsonEncode({'success': false, 'error': '$e'}));
    }
    await req.response.close();
  }

  Future<void> _shellEndpoint(HttpRequest req, String path) async {
    Map<String, dynamic> out;
    if (path == '/__shell/sync_now') {
      await sync.syncNow();
      out = ota.statusPayload();
    } else if (path == '/__shell/check_updates') {
      unawaited(ota.checkUpdates(silent: false));
      out = ota.statusPayload();
    } else if (path == '/__shell/apply_update') {
      unawaited(ota.applyUpdate());
      out = {'ok': true};
    } else {
      out = ota.statusPayload();
    }
    req.response.headers.contentType = ContentType.json;
    req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
    req.response.write(jsonEncode(out));
  }

  static const _mime = {
    'html': 'text/html; charset=utf-8',
    'js': 'application/javascript; charset=utf-8',
    'css': 'text/css; charset=utf-8',
    'json': 'application/json; charset=utf-8',
    'webmanifest': 'application/manifest+json; charset=utf-8',
    'md': 'text/markdown; charset=utf-8',
    'svg': 'image/svg+xml',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'webp': 'image/webp',
    'ico': 'image/x-icon',
    'woff2': 'font/woff2',
    'ttf': 'font/ttf',
    'mp4': 'video/mp4',
  };

  Future<void> _static(HttpRequest req, String path) async {
    var rel = path == '/' ? '/index.html' : path;
    rel = Uri.decodeComponent(rel);
    final q = rel.indexOf('?');
    if (q >= 0) rel = rel.substring(0, q);

    if (rel.contains('..')) {
      req.response.statusCode = 403;
      req.response.write('forbidden');
      return;
    }

    // Lokal qobiq ichida SW keshini o'chirib turamiz: statik fayllar va OTA
    // to'g'ridan-to'g'ri LocalServer (`ota/www_active`) tomonidan boshqariladi.
    if (rel == '/service-worker.js') {
      req.response.headers.set(HttpHeaders.contentTypeHeader, _mime['js']!);
      req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      req.response.write(
        "self.addEventListener('install',function(){self.skipWaiting();});"
        "self.addEventListener('activate',function(e){"
        "e.waitUntil(caches.keys().then(function(ks){"
        "return Promise.all(ks.map(function(k){return caches.delete(k);}));"
        "}).then(function(){return self.clients.claim();}));});",
      );
      return;
    }

    if (rel == '/assets/data/snapshot.json' &&
        await store.otaSnapshotFile.exists()) {
      req.response.headers.set(HttpHeaders.contentTypeHeader, _mime['json']!);
      req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      await req.response.addStream(store.otaSnapshotFile.openRead());
      return;
    }

    // 1. Yangilangan OTA papkadan qidiramiz (`www_active`)
    if (await store.wwwActiveDir.exists()) {
      final diskFile = File('${store.wwwActiveDir.path}$rel');
      if (await diskFile.exists()) {
        final ext = rel.contains('.') ? rel.split('.').last.toLowerCase() : '';
        req.response.headers.set(
          HttpHeaders.contentTypeHeader,
          _mime[ext] ?? 'application/octet-stream',
        );
        req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
        await req.response.addStream(diskFile.openRead());
        return;
      }
    }

    // 2. APK ichidagi boshlang'ich `assets/www` dan beramiz
    final key = rel == '/assets/data/snapshot.json'
        ? 'assets/data/snapshot.json'
        : 'assets/www$rel';
    try {
      final data = await rootBundle.load(key);
      final ext = rel.contains('.') ? rel.split('.').last.toLowerCase() : '';
      req.response.headers.set(
        HttpHeaders.contentTypeHeader,
        _mime[ext] ?? 'application/octet-stream',
      );
      req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      req.response.add(
        data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
      );
    } catch (_) {
      if (!rel.contains('.')) {
        final activeIdx = File('${store.wwwActiveDir.path}/index.html');
        if (await activeIdx.exists()) {
          req.response.headers.set(
            HttpHeaders.contentTypeHeader,
            _mime['html']!,
          );
          req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
          await req.response.addStream(activeIdx.openRead());
          return;
        }
        final data = await rootBundle.load('assets/www/index.html');
        req.response.headers.set(HttpHeaders.contentTypeHeader, _mime['html']!);
        req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
        req.response.add(
          data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
        );
      } else {
        req.response.statusCode = 404;
        req.response.write('not found');
      }
    }
  }

  Future<void> _api(HttpRequest req) async {
    final action = req.uri.queryParameters['action'] ?? '';
    final ct = req.headers.contentType;

    if (req.method == 'GET' &&
        (action == 'userbot_avatar' || action == 'media_download' || action == 'tts_audio')) {
      await _proxyBinaryGet(req);
      return;
    }

    // Ko'p qismli fayl yuklash (`db_import`, audio, fayl biriktirish) — faqat onlayn proxy
    if (req.method == 'POST' &&
        ct != null &&
        ct.mimeType == 'multipart/form-data') {
      await _proxyMultipart(req);
      return;
    }

    Map<String, dynamic> body = {};
    if (req.method == 'POST') {
      final raw = await utf8.decoder.bind(req).join();
      if (raw.trim().isNotEmpty) {
        try {
          final parsed = jsonDecode(raw);
          if (parsed is Map) body = parsed.cast<String, dynamic>();
        } catch (_) {}
      }
    }

    // Auth amallari (`?action=` siz `amal` bilan)
    if (action.isEmpty && body['amal'] != null) {
      final authRes = await sync.handleAuthAmal(body);
      req.response.headers.contentType = ContentType.json;
      req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      req.response.write(jsonEncode(authRes));
      return;
    }

    final result = await _dispatchHybrid(req, action, body);
    await store.flush();

    req.response.statusCode = result.statusCode;
    req.response.headers.contentType = ContentType.json;
    req.response.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
    req.response.write(jsonEncode(result.body));
  }

  Future<void> _proxyBinaryGet(HttpRequest req) async {
    final action = req.uri.queryParameters['action'];
    final isMedia = action == 'media_download';
    final isAudio = action == 'tts_audio';
    final token = store.authToken;
    if (token == null) {
      req.response.statusCode = isMedia || isAudio ? 401 : 204;
      return;
    }
    if (isMedia && await sendOfflineMedia(store, req)) return;
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
    try {
      var target = Uri.parse('${sync.remoteOrigin}/api').replace(
        queryParameters: req.uri.queryParameters.isEmpty
            ? null
            : req.uri.queryParameters,
      );
      if (isMedia && req.uri.queryParameters['variant'] == 'stream') {
        final catalog = await store.readApiCache(
          'media_list',
          {},
          requestBody: {},
        );
        final entries = catalog?['files'];
        final entry = entries is List
            ? entries
                  .whereType<Map>()
                  .where(
                    (item) => '${item['id']}' == req.uri.queryParameters['id'],
                  )
                  .firstOrNull
            : null;
        final variant = entry?['stream'];
        if (variant is String &&
            !variant.contains('..') &&
            RegExp(
              r'^uploads/media/video/[a-z0-9_./-]+$',
              caseSensitive: false,
            ).hasMatch(variant)) {
          target = Uri.parse('${sync.remoteOrigin}/$variant');
        }
      }
      final outReq = await client
          .getUrl(target)
          .timeout(const Duration(seconds: 8));
      outReq.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      final range = req.headers.value(HttpHeaders.rangeHeader);
      if (isMedia && range != null)
        outReq.headers.set(HttpHeaders.rangeHeader, range);
      final up = await outReq.close().timeout(const Duration(seconds: 10));
      if (isAudio) {
        if (up.statusCode != 200 || up.headers.contentType?.mimeType != 'audio/mpeg') {
          req.response.statusCode = up.statusCode == 200 ? 502 : up.statusCode;
          return;
        }
        req.response.headers.contentType = ContentType('audio', 'mpeg');
        req.response.headers.set(HttpHeaders.cacheControlHeader, 'private, no-store');
        if (up.contentLength >= 0) req.response.contentLength = up.contentLength;
        await req.response.addStream(up.timeout(const Duration(seconds: 20)));
        return;
      }
      if (up.statusCode == 200 || isMedia && up.statusCode == 206) {
        req.response.statusCode = up.statusCode;
        final ct =
            up.headers.value(HttpHeaders.contentTypeHeader) ?? 'image/jpeg';
        req.response.headers.set(HttpHeaders.contentTypeHeader, ct);
        req.response.headers.set(
          HttpHeaders.cacheControlHeader,
          isMedia ? 'private, no-store' : 'private, max-age=86400',
        );
        if (isMedia) {
          final disposition = up.headers.value('content-disposition');
          req.response.headers.set('x-content-type-options', 'nosniff');
          final inline =
              req.uri.queryParameters['inline'] == '1' &&
              supportsInlineMedia(ct);
          if (!inline) {
            req.response.headers.set(
              'content-disposition',
              disposition ?? 'attachment',
            );
          }
          for (final name in [
            'accept-ranges',
            HttpHeaders.contentRangeHeader,
          ]) {
            final value = up.headers.value(name);
            if (value != null) req.response.headers.set(name, value);
          }
          if (up.contentLength >= 0) {
            req.response.contentLength = up.contentLength;
          }
        }
        await req.response.addStream(up);
        return;
      }
      req.response.statusCode = isMedia ? up.statusCode : 204;
    } catch (_) {
      try {
        req.response.statusCode = isMedia || isAudio ? 502 : 204;
      } on StateError {
        // Oqim boshlanganidan keyin HTTP holatini o'zgartirib bo'lmaydi.
      }
    } finally {
      client.close(force: true);
    }
  }

  Future<void> _proxyMultipart(HttpRequest req) async {
    final token = store.authToken;
    if (token == null) {
      req.response.statusCode = 401;
      req.response.headers.contentType = ContentType.json;
      req.response.write(
        jsonEncode({'success': false, 'error': 'Avtorizatsiya talab qilinadi'}),
      );
      return;
    }
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 15);
    try {
      final target = Uri.parse('${sync.remoteOrigin}/api').replace(
        queryParameters: req.uri.queryParameters.isEmpty
            ? null
            : req.uri.queryParameters,
      );
      final outReq = await client
          .postUrl(target)
          .timeout(const Duration(seconds: 30));
      outReq.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      final origCt = req.headers.value(HttpHeaders.contentTypeHeader);
      if (origCt != null)
        outReq.headers.set(HttpHeaders.contentTypeHeader, origCt);
      final idem = req.headers.value('X-Idempotency-Key');
      if (idem != null) outReq.headers.set('X-Idempotency-Key', idem);
      await outReq.addStream(req);
      final up = await outReq.close().timeout(const Duration(minutes: 5));
      final raw = await utf8.decoder.bind(up).join();
      req.response.statusCode = up.statusCode;
      req.response.headers.contentType = ContentType.json;
      req.response.write(raw.isEmpty ? '{}' : raw);
    } catch (_) {
      req.response.statusCode = 503;
      req.response.headers.contentType = ContentType.json;
      req.response.write(
        jsonEncode({
          'success': false,
          'error': 'Fayl yuklash uchun internet ulanishi kerak.',
        }),
      );
    } finally {
      client.close(force: true);
    }
  }

  Future<UpstreamResponse> _dispatchHybrid(
    HttpRequest req,
    String action,
    Map<String, dynamic> body,
  ) async {
    final q = req.uri.queryParameters;
    final onlineOnly = onlineOnlyWriteActions.contains(action);
    final isKnownRead = SyncEngine.isReadAction(action);
    final isRead = isKnownRead || (req.method == 'GET' && !onlineOnly);

    if (isRead) {
      final canCache =
          isKnownRead &&
          (!nonCacheableReadActions.contains(action) ||
              action == 'finance_list');
      final requestBody = req.method == 'POST' ? body : null;
      final cached = canCache && store.authToken != null
          ? await store.readApiCache(action, q, requestBody: requestBody)
          : null;
      final offlineReady =
          cached != null ||
          action == 'storage_bootstrap' ||
          (action == 'get_dict_data' &&
              await store.readApiCache(action, {
                    'lang': q['lang'] == 'english' ? 'english' : 'russian',
                  }) !=
                  null);
      if (action == 'app_manifest' || store.authToken != null) {
        final up = await sync.forwardJson(
          method: req.method,
          apiUri: req.uri,
          jsonBody: requestBody,
          includeAuth: action != 'app_manifest',
          timeout: Duration(
            milliseconds: action == 'userbot_overview'
                ? 15000
                : (offlineReady ? 1500 : 5500),
          ),
        );
        if (up.statusCode == 401) {
          if (_onSessionExpiredUi != null) {
            unawaited(_onSessionExpiredUi!());
          }
          return up;
        }
        if (!up.networkError && up.statusCode >= 200 && up.statusCode < 300) {
          if (canCache && up.body['success'] != false) {
            await store.writeApiCache(
              action,
              q,
              up.body,
              requestBody: requestBody,
            );
            sync.mirrorReadToStore(action, q, up.body);
            if (action == 'storage_bootstrap') {
              return UpstreamResponse(
                statusCode: 200,
                body: _ok({'items': store.storage}),
              );
            }
          }
          return up;
        }
        if (!up.networkError &&
            up.statusCode < 500 &&
            up.statusCode != 408 &&
            up.statusCode != 429) {
          return up;
        }
      }

      if (action == 'storage_bootstrap') {
        return UpstreamResponse(
          statusCode: 200,
          body: await _dispatchOffline(action, q, body),
        );
      }
      // Oflayn: keshdan yoki snapshot/store dan o'qiymiz
      if (canCache && store.authToken != null) {
        final cached = await store.readApiCache(
          action,
          q,
          requestBody: requestBody,
        );
        if (cached != null) {
          return UpstreamResponse(statusCode: 200, body: cached);
        }
      }
      final fallback = await _dispatchOffline(action, q, body);
      return UpstreamResponse(statusCode: 200, body: fallback);
    }

    // ---- YOZISH AMALI ----
    final idem =
        req.headers.value('X-Idempotency-Key') ??
        SyncEngine.generateIdempotencyKey();

    final canSend =
        store.authToken != null &&
        (onlineOnly || store.queueLength == 0 || await sync.flushQueue());
    if (canSend && store.authToken != null) {
      final up = await sync.forwardJson(
        method: 'POST',
        apiUri: req.uri,
        jsonBody: body,
        idempotencyKey: idem,
        timeout: const Duration(seconds: 15),
      );
      if (up.statusCode == 401) {
        if (_onSessionExpiredUi != null) {
          unawaited(_onSessionExpiredUi!());
        }
        return up;
      }
      final retryable = const {408, 409, 425, 429}.contains(up.statusCode);
      if (!up.networkError &&
          up.statusCode < 500 &&
          (onlineOnly || !retryable)) {
        if (up.statusCode >= 200 &&
            up.statusCode < 300 &&
            up.body['success'] != false) {
          if (!onlineOnly) {
            sync.applyLocalMutation(action, body);
            sync.applyStorageResolution(action, up.body);
          }
          unawaited(sync.refreshSyncMeta(triggerUiRefresh: false));
        }
        return up;
      }
    }

    // Tarmoq yo'q: kritik onlayn amallardan tashqari hammasini navbatga qo'yamiz
    if (onlineOnly) {
      return const UpstreamResponse(
        statusCode: 503,
        body: {
          'success': false,
          'error': 'Bu amal internet ulanishini talab qiladi.',
        },
      );
    }

    final cleanQuery = Map<String, String>.from(q)
      ..remove('action')
      ..remove('_');
    var saved = false;
    try {
      saved = await store.enqueueMutation({
        'id': SyncEngine.generateIdempotencyKey(),
        'action': action,
        'query': cleanQuery,
        'body': body,
        'idempotencyKey': idem,
        'createdAt': DateTime.now().toUtc().toIso8601String(),
        'tries': 0,
      });
    } on FileSystemException {
      // Saqlanmagan o'zgarishni foydalanuvchiga muvaffaqiyat deb ko'rsatmaymiz.
    }
    if (!saved) {
      return const UpstreamResponse(
        statusCode: 507,
        body: {
          'success': false,
          'error':
              'Oflayn o‘zgarish saqlanmadi. Joyni tekshirib, qayta urining.',
        },
      );
    }
    sync.applyLocalMutation(action, body);
    sync.onStatusChanged?.call();

    return const UpstreamResponse(
      statusCode: 200,
      body: {'success': true, 'offlineSaved': true},
    );
  }

  Map<String, dynamic> _ok([Map<String, dynamic>? payload]) => {
    'success': true,
    ...?payload,
  };

  Future<Map<String, dynamic>> _canned(String key) async {
    final c = (await _snap())['canned'];
    if (c is Map && c[key] is Map) {
      return Map<String, dynamic>.from(c[key] as Map);
    }
    return _ok();
  }

  Future<Map<String, dynamic>> _dispatchOffline(
    String action,
    Map<String, String> q,
    Map<String, dynamic> body,
  ) async {
    switch (action) {
      case 'get_dict_data':
        final lang = q['lang'] == 'english' ? 'english' : 'russian';
        final snapshot = (await _snap())['dict'];
        final cached = await store.readApiCache(action, {'lang': lang});
        final d = cached ?? (snapshot is Map ? snapshot[lang] : null);
        if (d is! Map || d['items'] is! List) {
          return {'success': false, 'error': 'Lug‘at hali yuklab olinmagan.'};
        }
        final items = (d['items'] as List).whereType<Map>().toList();
        final order = d['order'] is List
            ? (d['order'] as List).whereType<String>().toList()
            : <String>[];
        if (q['mode'] == 'catalog') {
          final counts = <String, int>{};
          for (final item in items) {
            final category = item['category'].toString();
            counts[category] = (counts[category] ?? 0) + 1;
          }
          return _ok({
            'counts': counts,
            'order': {...order, ...counts.keys}.toList(),
          });
        }
        if (q['mode'] == 'category') {
          final category = q['category'] ?? '';
          return _ok({
            'items': items
                .where((item) => item['category'] == category)
                .toList(),
            'order': [category],
          });
        }
        if (q['mode'] == 'search') {
          final term = (q['q'] ?? '').trim().toLowerCase();
          final matches = term.isEmpty
              ? []
              : items
                    .where(
                      (item) => [item['word_ru'], item['word_uz']].any(
                        (word) => (word ?? '')
                            .toString()
                            .toLowerCase()
                            .contains(term),
                      ),
                    )
                    .toList();
          return _ok({'items': matches, 'order': order});
        }
        return _ok({'items': items, 'order': order});
      case 'get_topics':
        {
          final lang = q['lang'] ?? '';
          final prepared = store.authToken == null
              ? null
              : await store.readApiCache(
                  'get_topics',
                  {},
                  requestBody: {'offline_bundle': true},
                );
          final all =
              prepared?['topics'] as List? ??
              (await _snap())['topics'] as List? ??
              const [];
          final items = all
              .where((t) => lang.isEmpty || t['lang'] == lang)
              .map(
                (t) => {
                  'id': t['id'],
                  'lang': t['lang'],
                  'folder': t['folder'],
                  'name': t['name'],
                  'has_content': (t['content'] ?? '').toString().isNotEmpty,
                },
              )
              .toList();
          return _ok({'topics': items, 'items': items});
        }
      case 'get_topic':
        {
          final id = int.tryParse(q['id'] ?? '') ?? -1;
          final prepared = store.authToken == null
              ? null
              : await store.readApiCache(
                  'get_topics',
                  {},
                  requestBody: {'offline_bundle': true},
                );
          final all =
              prepared?['topics'] as List? ??
              (await _snap())['topics'] as List? ??
              const [];
          for (final t in all) {
            if (t['id'] == id) return _ok(Map<String, dynamic>.from(t));
          }
          return {'success': false, 'error': 'Material topilmadi'};
        }
      case 'storage_bootstrap':
        return _ok({'items': store.storage, 'storage': store.storage});
      case 'storage_set':
      case 'storage_delete':
      case 'storage_sync':
        return _ok({'offlineSaved': true});
      case 'get_mistakes':
        return _ok({'mistakes': store.mistakes(q['lang'] ?? 'russian')});
      case 'get_activity_log':
        return _ok({'items': store.activity, 'log': store.activity});
      case 'get_structure':
        return _canned('get_structure');
      case 'get_quiz_results':
        return _canned('quiz_results');
      case 'sport_get_all':
        return _canned('sport_get_all');
      case 'get_data':
        {
          final name = (q['db'] ?? '').trim();
          if (name.isEmpty || name == 'Global_Data')
            return _canned('global_data');
          return _ok({'questions': [], 'solved': [], 'flags': []});
        }
      case 'log_client':
      case 'save_state':
        return _ok();
      case 'app_manifest':
        return {
          'success': true,
          'manifest': {
            'schema': 1,
            'web_version': ota.currentWebVersion,
            'snapshot_version': store.activeSnapshotVersion,
            'shell': {},
          },
        };
      case 'sync_meta':
        return {'success': true, 'offline': true, 'revisions': {}};
      default:
        if (action.startsWith('boost_') ||
            action.startsWith('lms_') ||
            action.startsWith('userbot_')) {
          return {
            'success': false,
            'error':
                'Bu bo\'lim internet talab qiladi (oflayn rejimda ishlamaydi).',
          };
        }
        return {
          'success': false,
          'error': 'Bu amal oflayn rejimda mavjud emas: $action',
        };
    }
  }
}
