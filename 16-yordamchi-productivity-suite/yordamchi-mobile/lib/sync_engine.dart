import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'api_actions.dart';
import 'offline_files.dart';
import 'store.dart';

class UpstreamResponse {
  final int statusCode;
  final Map<String, dynamic> body;
  final bool networkError;

  const UpstreamResponse({
    required this.statusCode,
    required this.body,
    this.networkError = false,
  });
}

/// Server (`https://y.shamsiyev.uz`) bilan ikki tomonlama sinxronizatsiya va proxy dvigateli.
///
/// - Onlaynda so'rovlarni to'g'ridan-to'g'ri serverga yuboradi (`Authorization: Bearer <token>`).
/// - Oflaynda o'qish amallarini lokal `api_cache` / `snapshot.json` dan beradi,
///   yozish amallarini esa `X-Idempotency-Key` bilan SQLite navbatiga yozadi.
/// - Tarmoq qaytishi bilan navbatni ketma-ket (`FIFO`) serverga yetkazadi.
class SyncEngine {
  static const String defaultRemoteOrigin = 'https://y.shamsiyev.uz';

  static bool isReadAction(String action) => readActions.contains(action);

  static String generateIdempotencyKey() {
    final r = Random.secure();
    final bytes = List<int>.generate(16, (_) => r.nextInt(256));
    return bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  }

  final Store store;
  final String remoteOrigin;
  final String deviceName;
  final String shellVersion;
  final void Function()? onStatusChanged;
  final void Function()? onSessionExpired;
  final void Function()? onRemoteChanged;

  final HttpClient _http = HttpClient();
  Future<bool>? _flushInFlight;
  Future<void>? _prepareInFlight;
  String? _lastSyncMetaSig;
  bool _syncing = false;
  DateTime? _lastPrepareAttempt;
  bool _needsOfflineRefresh = false;

  SyncEngine({
    required this.store,
    this.remoteOrigin = defaultRemoteOrigin,
    this.deviceName = 'Android',
    this.shellVersion = '2.0.0',
    this.onStatusChanged,
    this.onSessionExpired,
    this.onRemoteChanged,
  }) {
    _http.connectionTimeout = const Duration(seconds: 10);
  }

  bool get isSyncing => _syncing;

  void close() {
    _http.close(force: true);
  }

  Future<UpstreamResponse> forwardJson({
    required String method,
    required Uri apiUri,
    Map<String, dynamic>? jsonBody,
    String? idempotencyKey,
    bool includeAuth = true,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final target = Uri.parse('$remoteOrigin/api').replace(
        queryParameters: apiUri.queryParameters.isEmpty
            ? null
            : apiUri.queryParameters,
      );
      final req = await _http.openUrl(method, target).timeout(timeout);
      req.headers.set(HttpHeaders.acceptHeader, 'application/json');
      req.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      final token = store.authToken;
      if (includeAuth && token != null && token.isNotEmpty) {
        req.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      }
      if (idempotencyKey != null && idempotencyKey.isNotEmpty) {
        req.headers.set('X-Idempotency-Key', idempotencyKey);
      }
      if (method == 'POST') {
        req.headers.contentType = ContentType.json;
        req.write(jsonEncode(jsonBody ?? const {}));
      }

      final resp = await req.close().timeout(timeout);
      final raw = await utf8.decoder.bind(resp).join().timeout(timeout);
      Map<String, dynamic> decoded = {};
      if (raw.trim().isNotEmpty) {
        try {
          final parsed = jsonDecode(raw);
          if (parsed is Map) decoded = parsed.cast<String, dynamic>();
        } catch (_) {}
      }

      if (resp.statusCode == 401 && includeAuth && token != null) {
        await store.clearAuth();
        onSessionExpired?.call();
        onStatusChanged?.call();
      }
      return UpstreamResponse(statusCode: resp.statusCode, body: decoded);
    } catch (_) {
      return const UpstreamResponse(
        statusCode: 503,
        body: {'success': false, 'error': 'Tarmoq ulanmagan'},
        networkError: true,
      );
    }
  }

  /// Tizimga kirish va chiqish so'rovlarini (`amal`) qayta ishlaydi.
  Future<Map<String, dynamic>> handleAuthAmal(Map<String, dynamic> body) async {
    final amal = body['amal']?.toString() ?? '';
    final existingToken = store.authToken;

    if (amal == 'sessiya_tekshir') {
      final res = await forwardJson(
        method: 'POST',
        apiUri: Uri(path: '/api'),
        jsonBody: {'amal': 'sessiya_tekshir'},
        includeAuth: true,
        timeout: const Duration(seconds: 7),
      );
      if (!res.networkError) {
        if (res.statusCode == 200 && res.body['kirganmi'] == true) {
          await store.saveAuth(user: res.body);
          unawaited(flushQueue());
          return res.body;
        }
        if (res.statusCode == 200 && res.body['kirganmi'] == false) {
          await store.clearAuth();
          return res.body;
        }
        return res.body;
      }

      // Oflayn: agar ilgari muvaffaqiyatli kirilgan bo'lsa — egasiga ruxsat beriladi
      if (existingToken != null && store.authUser != null) {
        final u = Map<String, dynamic>.from(store.authUser!);
        u['holat'] = true;
        u['kirganmi'] = true;
        u['offline_mode'] = true;
        return u;
      }

      return {
        'holat': true,
        'kirganmi': false,
        'sozlanganmi': true,
        'himoya': true,
        'kirish_usuli': 'kod',
        'offline_unauthenticated': true,
      };
    }

    if (amal == 'kod_bilan_kirish') {
      final payload = Map<String, dynamic>.from(body);
      payload['app_client'] = true;
      payload['platform'] = 'android';
      payload['device_name'] = deviceName;
      payload['app_version'] = shellVersion;

      final res = await forwardJson(
        method: 'POST',
        apiUri: Uri(path: '/api'),
        jsonBody: payload,
        includeAuth: false,
        timeout: const Duration(seconds: 12),
      );
      if (res.networkError) {
        return {
          'holat': false,
          'xabar': 'Birinchi marta kirish uchun internet ulanishi kerak.',
        };
      }
      final out = Map<String, dynamic>.from(res.body);
      if (out['holat'] == true) {
        final tok = out.remove('app_token')?.toString();
        final tid = out['token_id'] is int
            ? out['token_id'] as int
            : int.tryParse('${out['token_id']}');
        await store.saveAuth(token: tok, tokenId: tid, user: out);
        onStatusChanged?.call();
        unawaited(bootstrapAfterLogin());
      }
      return out;
    }

    if (amal == 'chiqish') {
      if (existingToken != null) {
        await forwardJson(
          method: 'POST',
          apiUri: Uri(path: '/api'),
          jsonBody: {'amal': 'chiqish'},
          includeAuth: true,
          timeout: const Duration(seconds: 5),
        );
      }
      await store.clearAuth();
      onStatusChanged?.call();
      return {'holat': true};
    }

    final res = await forwardJson(
      method: 'POST',
      apiUri: Uri(path: '/api'),
      jsonBody: body,
      includeAuth: true,
    );
    return res.body;
  }

  Future<void> bootstrapAfterLogin() {
    return _prepareInFlight ??= _prepareOffline().whenComplete(() {
      _prepareInFlight = null;
    });
  }

  Future<void> _prepareOffline() async {
    if (!await flushQueue()) return;
    final token = store.authToken;
    if (token == null) return;
    _lastPrepareAttempt = DateTime.now();
    _needsOfflineRefresh = false;
    const reads = <Map<String, String>>[
      {'action': 'storage_bootstrap'},
      {'action': 'get_dict_data', 'lang': 'russian'},
      {'action': 'get_dict_data', 'lang': 'english'},
      {'action': 'get_data', 'db': 'Global_Data'},
      {'action': 'sport_get_all'},
      {'action': 'get_quiz_results'},
      {'action': 'get_structure'},
      {'action': 'get_mistakes', 'lang': 'russian'},
      {'action': 'get_mistakes', 'lang': 'english'},
      {'action': 'boost_habits_list'},
      {'action': 'boost_list'},
      {'action': 'get_topics'},
      {'action': 'media_list'},
      {'action': 'finance_list'},
    ];
    final headers = <String, Map<String, dynamic>>{};
    var complete = true;
    Future<Map<String, dynamic>?> cache(Map<String, String> query) async {
      if (store.authToken != token) return null;
      final action = query['action']!;
      final Map<String, dynamic>? body = action == 'get_topics'
          ? {'offline_bundle': true}
          : action.startsWith('boost_') || action == 'media_list'
          ? {}
          : null;
      final result = await forwardJson(
        method: body == null ? 'GET' : 'POST',
        apiUri: Uri(path: '/api', queryParameters: query),
        jsonBody: body,
        timeout: const Duration(seconds: 30),
      );
      if (store.authToken != token ||
          result.statusCode != 200 ||
          result.body['success'] != true) {
        complete = false;
        return null;
      }
      await store.writeApiCache(action, query, result.body, requestBody: body);
      mirrorReadToStore(action, query, result.body);
      await store.flush();
      return result.body;
    }

    for (var i = 0; i < reads.length && store.authToken == token; i += 2) {
      await Future.wait(
        reads.skip(i).take(2).map((query) async {
          final result = await cache(query);
          if (result != null) headers[query['action']!] = result;
        }),
      );
    }

    final more = <Map<String, String>>[];
    final bases = headers['get_structure']?['structure'];
    if (bases is List) {
      for (final base in bases.whereType<Map>()) {
        final name = base['full'];
        if (name is String && name.isNotEmpty)
          more.add({'action': 'get_data', 'db': name});
      }
    }
    final finance = headers['finance_list']?['summary'];
    final months = finance is Map ? finance['months'] : null;
    if (months is List) {
      for (final month in months.whereType<String>()) {
        if (RegExp(r'^[0-9]{4}-(0[1-9]|1[0-2])$').hasMatch(month)) {
          more.add({'action': 'finance_list', 'report_month': month});
        }
      }
    }
    for (var i = 0; i < more.length && store.authToken == token; i += 2) {
      await Future.wait(more.skip(i).take(2).map(cache));
    }

    final files = headers['media_list']?['files'];
    var saved = 0;
    if (files is List) {
      for (final entry in files.whereType<Map>()) {
        if (store.authToken != token) return;
        if (await saveOfflineMedia(store, remoteOrigin, token, entry)) {
          saved++;
        } else {
          complete = false;
        }
      }
    } else {
      complete = false;
    }
    if (store.authToken == token) {
      await store.saveMeta({
        'offlinePreparedVersion': complete ? shellVersion : '',
        'offlineFileCount': saved,
        'offlineFileTotal': files is List ? files.length : null,
      });
      onStatusChanged?.call();
    }
  }

  /// Navbatdagi oflayn o'zgarishlarni ketma-ket (`FIFO`) serverga yuboradi.
  Future<bool> flushQueue() {
    return _flushInFlight ??= Future<bool>.microtask(() async {
      _syncing = true;
      var didSyncAny = false;
      try {
        onStatusChanged?.call();
        while (store.queueLength > 0 && store.authToken != null) {
          final item = store.queue
              .where((entry) => ((entry['tries'] as int?) ?? 0) < 3)
              .firstOrNull;
          if (item == null) break;
          final action = item['action']?.toString() ?? '';
          if (isReadAction(action) || onlineOnlyWriteActions.contains(action)) {
            await store.settleMutation(item['id']);
            continue;
          }
          final queryRaw = item['query'];
          final q = queryRaw is Map
              ? queryRaw.map((k, v) => MapEntry(k.toString(), v.toString()))
              : <String, String>{};
          q['action'] = action;
          final body = (item['body'] is Map)
              ? (item['body'] as Map).cast<String, dynamic>()
              : <String, dynamic>{};
          final idem = item['idempotencyKey']?.toString() ?? '';

          final res = await forwardJson(
            method: 'POST',
            apiUri: Uri(path: '/api', queryParameters: q),
            jsonBody: body,
            idempotencyKey: idem.isEmpty ? null : idem,
            timeout: const Duration(seconds: 15),
          );

          if (res.networkError ||
              res.statusCode >= 500 ||
              const {401, 408, 409, 425, 429}.contains(res.statusCode)) {
            break;
          }
          if (res.statusCode >= 200 &&
              res.statusCode < 300 &&
              res.body['success'] != false) {
            await store.settleMutation(item['id']);
            applyStorageResolution(action, res.body);
            didSyncAny = true;
            continue;
          }

          // Keyingi yozuvlar jo‘natiladi, rad etilgan yozuv diskda qoladi.
          final tries = ((item['tries'] is int) ? item['tries'] as int : 0) + 1;
          await store.settleMutation(item['id'], retryCount: tries);
          if (tries < 3) break;
        }

        if (didSyncAny) {
          await store.flush();
          await store.saveMeta({
            'lastSyncTime': DateTime.now().toUtc().toIso8601String(),
          });
          onRemoteChanged?.call();
        }
        return store.queueLength == 0;
      } on FileSystemException {
        // Yozuv diskda tasdiqlanmagan bo'lsa, keyingi flush uni qayta yuboradi.
        return false;
      } finally {
        _syncing = false;
        _flushInFlight = null;
        onStatusChanged?.call();
      }
    });
  }

  /// `sync_meta` orqali serverda boshqa qurilmadan o'zgarish bo'lgan-bo'lmaganini tekshiradi.
  Future<bool> refreshSyncMeta({bool triggerUiRefresh = false}) async {
    if (store.authToken == null) return false;
    final res = await forwardJson(
      method: 'GET',
      apiUri: Uri(path: '/api', queryParameters: const {'action': 'sync_meta'}),
      timeout: const Duration(seconds: 8),
    );
    if (res.networkError ||
        res.statusCode != 200 ||
        res.body['success'] != true) {
      return false;
    }
    final revs = res.body['revisions'];
    if (revs is! Map) return false;
    final sig = jsonEncode(revs);
    final changed = _lastSyncMetaSig != null && _lastSyncMetaSig != sig;
    _lastSyncMetaSig = sig;
    if (changed) {
      _needsOfflineRefresh = true;
      await store.saveMeta({
        'lastSyncTime': DateTime.now().toUtc().toIso8601String(),
      });
      if (triggerUiRefresh) {
        onRemoteChanged?.call();
      }
    } else if (store.lastSyncTime.isEmpty) {
      await store.saveMeta({
        'lastSyncTime': DateTime.now().toUtc().toIso8601String(),
      });
    }
    onStatusChanged?.call();
    return changed;
  }

  Future<void> syncNow() async {
    await flushQueue();
    await refreshSyncMeta(triggerUiRefresh: true);
    final age = _lastPrepareAttempt == null
        ? const Duration(hours: 1)
        : DateTime.now().difference(_lastPrepareAttempt!);
    if (store.authToken != null &&
        (age >= const Duration(minutes: 30) ||
            ((_needsOfflineRefresh ||
                    store.offlinePreparedVersion != shellVersion) &&
                age >= const Duration(minutes: 5)))) {
      unawaited(bootstrapAfterLogin().catchError((Object _) {}));
    }
  }

  /// Lokal saqlangan ma'lumot oynasini serverdan kelgan javoblar bilan yangilab boradi.
  void mirrorReadToStore(
    String action,
    Map<String, String> q,
    Map<String, dynamic> resp,
  ) {
    if (resp['success'] != true) return;
    if (action == 'storage_bootstrap') {
      final items = resp['items'] ?? resp['storage'];
      if (items is Map) {
        store.storage
          ..clear()
          ..addAll(items.cast<String, dynamic>());
        store.replayStorageQueue();
        store.touch();
      }
    } else if (action == 'get_mistakes') {
      final lang = q['lang'] ?? 'russian';
      final list = resp['mistakes'];
      if (list is List) {
        final target = store.mistakes(lang);
        target
          ..clear()
          ..addAll(list);
        store.touch();
      }
    } else if (action == 'get_activity_log') {
      final list = resp['items'] ?? resp['log'];
      if (list is List) {
        store.activity
          ..clear()
          ..addAll(list);
        store.touch();
      }
    }
  }

  /// Yozish amali oflaynga tushganda yoki muvaffaqiyatli o'tganda lokal nusxani darhol moslaydi.
  void applyStorageResolution(String action, Map<String, dynamic> response) {
    final resolved = response['resolved'];
    if (action != 'storage_sync' || resolved is! List) return;
    final edits = resolved.whereType<Map>().where((edit) {
      return !store.queue.any((item) {
        final body = item['body'];
        final pending = body is Map ? body['ops'] : null;
        return item['action'] == 'storage_sync' &&
            pending is List &&
            pending.whereType<Map>().any(
              (op) =>
                  op['key'] == edit['key'] &&
                  (num.tryParse('${op['stamp']}') ?? 0) >
                      (num.tryParse('${edit['stamp']}') ?? 0),
            );
      });
    }).toList();
    if (edits.isNotEmpty) applyLocalMutation(action, {'ops': edits});
  }

  void applyLocalMutation(String action, Map<String, dynamic> body) {
    if (action == 'storage_set') {
      final k = body['key']?.toString();
      if (k != null) {
        store.storage[k] = body['value'];
        store.touch();
      }
    } else if (action == 'storage_delete') {
      final k = body['key']?.toString();
      if (k != null) {
        store.storage.remove(k);
        store.touch();
      }
    } else if (action == 'storage_sync') {
      final ops = body['ops'];
      if (ops is List) {
        for (final op in ops) {
          if (op is! Map) continue;
          final key = op['key']?.toString();
          if (key == null) continue;
          if ((op['type'] ?? op['op']) == 'delete') {
            store.storage.remove(key);
          } else {
            store.storage[key] = op['value'];
          }
          store.touch();
        }
      }
    } else if (action == 'add_mistake') {
      final lang = body['lang']?.toString() ?? 'russian';
      final ru = body['ru']?.toString() ?? '';
      final cat = body['category']?.toString() ?? '';
      final list = store.mistakes(lang);
      final exists = list.any(
        (m) => m is Map && m['word_ru'] == ru && m['category'] == cat,
      );
      if (!exists && ru.isNotEmpty) {
        list.add({
          'word_ru': ru,
          'word_uz': body['uz']?.toString() ?? '',
          'category': cat,
        });
        store.touch();
      }
    } else if (action == 'remove_mistake') {
      final lang = body['lang']?.toString() ?? 'russian';
      final ru = body['ru']?.toString() ?? '';
      final cat = body['category']?.toString() ?? '';
      store
          .mistakes(lang)
          .removeWhere(
            (m) => m is Map && m['word_ru'] == ru && m['category'] == cat,
          );
      store.touch();
    } else if (action == 'log_activity') {
      store.activity.add({
        ...body,
        'created_at': DateTime.now().toIso8601String(),
      });
      if (store.activity.length > 2000) {
        store.activity.removeRange(0, store.activity.length - 2000);
      }
      store.touch();
    }
  }
}
