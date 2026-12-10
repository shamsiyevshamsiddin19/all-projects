import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';
import 'package:sqlite3/sqlite3.dart';

import 'api_actions.dart';

/// Ilovaning qurilmadagi doimiy xotirasi va OTA papkalari.
///
/// Barcha yozuvlar atomik (`*.tmp` -> `rename`) tarzda bajariladi —
/// yozuv o'rtasida ilova yopilsa yoki quvvat o'chsa ham JSON va aktiv
/// veb-fayllar yarim holatda buzilmaydi.
class Store {
  late final Directory root;
  late final Directory filesDir;
  late final Directory offlineFilesDir;
  late final Directory cacheDir;
  late final Directory apiCacheDir;
  late final Directory otaDir;
  late final Directory wwwActiveDir;
  late final Directory wwwPrevDir;
  late final Directory wwwStagingDir;
  late final Directory updatesDir;
  late final File otaSnapshotFile;

  late final Database _db;
  late final File _authFile;
  late final File _metaFile;

  Map<String, dynamic> _data = {};
  Map<String, dynamic> _auth = {};
  Map<String, dynamic> _meta = {};
  List<Map<String, dynamic>> _queue = [];
  Future<void> _queueUpdate = Future<void>.value();
  bool _dirty = false;

  Future<void> init({Directory? overrideRoot, Directory? overrideCache}) async {
    if (overrideRoot != null) {
      root = overrideRoot;
    } else {
      final docs = await getApplicationDocumentsDirectory();
      root = Directory('${docs.path}/yordamchi');
    }
    cacheDir =
        overrideCache ??
        (overrideRoot != null
            ? Directory('${overrideRoot.path}/cache')
            : await getTemporaryDirectory());

    filesDir = Directory('${root.path}/files');
    offlineFilesDir = Directory('${root.path}/offline_files');
    apiCacheDir = Directory('${root.path}/api_cache');
    otaDir = Directory('${root.path}/ota');
    wwwActiveDir = Directory('${otaDir.path}/www_active');
    wwwPrevDir = Directory('${otaDir.path}/www_prev');
    wwwStagingDir = Directory('${otaDir.path}/www_staging');
    updatesDir = Directory('${cacheDir.path}/updates');
    otaSnapshotFile = File('${otaDir.path}/snapshot.json');

    for (final d in [root, filesDir, apiCacheDir, otaDir, updatesDir]) {
      if (!await d.exists()) {
        await d.create(recursive: true);
      }
    }

    _authFile = File('${root.path}/auth.json');
    _metaFile = File('${root.path}/meta.json');
    _db = sqlite3.open('${root.path}/offline.sqlite3');
    _db.execute('PRAGMA journal_mode = WAL');
    _db.execute(
      'CREATE TABLE IF NOT EXISTS local_state (name TEXT PRIMARY KEY, payload TEXT NOT NULL)',
    );
    if (_readState('data') == null) {
      final legacyData = await _readJsonMap(
        File('${root.path}/store.json'),
        quarantineOnError: true,
      );
      final legacyQueue = await _readJsonList(
        File('${root.path}/sync_queue.json'),
      );
      _db.execute('BEGIN IMMEDIATE');
      try {
        _writeState('data', legacyData);
        _writeState('queue', legacyQueue);
        _db.execute('COMMIT');
      } catch (_) {
        _db.execute('ROLLBACK');
        rethrow;
      }
    }

    _data = (_readState('data') as Map).cast<String, dynamic>();
    _data.putIfAbsent('storage', () => <String, dynamic>{});
    _data.putIfAbsent('mistakes', () => <String, dynamic>{});
    _data.putIfAbsent('activity', () => <dynamic>[]);

    _auth = await _readJsonMap(_authFile);
    _meta = await _readJsonMap(_metaFile);
    _queue = (_readState('queue') as List).cast<Map<String, dynamic>>();
    replayStorageQueue();
    await flush();
  }

  Object? _readState(String name) {
    final result = _db.select(
      'SELECT payload FROM local_state WHERE name = ?',
      [name],
    );
    return result.isEmpty
        ? null
        : jsonDecode(result.first['payload'] as String);
  }

  void _writeState(String name, Object payload) {
    _db.execute(
      'INSERT OR REPLACE INTO local_state (name, payload) VALUES (?, ?)',
      [name, jsonEncode(payload)],
    );
  }

  void replayStorageQueue() {
    for (final item in _queue) {
      final body = item['body'];
      if (item['action'] != 'storage_sync' ||
          body is! Map ||
          body['ops'] is! List)
        continue;
      for (final op in (body['ops'] as List).whereType<Map>()) {
        final key = op['key'];
        if (key is! String) continue;
        if ((op['type'] ?? op['op']) == 'delete') {
          storage.remove(key);
        } else {
          storage[key] = op['value'];
        }
        touch();
      }
    }
  }

  Future<Map<String, dynamic>> _readJsonMap(
    File file, {
    bool quarantineOnError = false,
  }) async {
    if (!await file.exists()) return {};
    try {
      final decoded = jsonDecode(await file.readAsString());
      if (decoded is Map) return decoded.cast<String, dynamic>();
    } catch (_) {
      if (quarantineOnError) {
        try {
          await file.rename('${file.path}.buzuq');
        } catch (_) {}
      }
    }
    return {};
  }

  Future<List<Map<String, dynamic>>> _readJsonList(File file) async {
    if (!await file.exists()) return [];
    try {
      final decoded = jsonDecode(await file.readAsString());
      if (decoded is List) {
        return decoded
            .whereType<Map>()
            .map((m) => m.cast<String, dynamic>())
            .toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> _atomicWriteJson(File file, Object value) async {
    if (!await file.parent.exists()) {
      await file.parent.create(recursive: true);
    }
    final tmp = File(
      '${file.path}.tmp.${DateTime.now().microsecondsSinceEpoch}',
    );
    await tmp.writeAsString(jsonEncode(value), flush: true);
    await tmp.rename(file.path);
  }

  // ---------------- Foydalanuvchi lokal ma'lumotlari ----------------

  Map<String, dynamic> get storage =>
      (_data['storage'] as Map).cast<String, dynamic>();

  List<dynamic> mistakes(String lang) {
    final m = (_data['mistakes'] as Map).cast<String, dynamic>();
    return (m[lang] ??= <dynamic>[]) as List<dynamic>;
  }

  List<dynamic> get activity => (_data['activity'] as List);

  void touch() => _dirty = true;

  Future<void> flush() async {
    if (!_dirty) return;
    _writeState('data', _data);
    _dirty = false;
  }

  // ---------------- Ilova tokeni (xavfsiz alohida faylda) ----------------

  String? get authToken {
    final t = _auth['token']?.toString().trim() ?? '';
    return t.isEmpty ? null : t;
  }

  int? get tokenId => _auth['tokenId'] is int
      ? _auth['tokenId'] as int
      : int.tryParse('${_auth['tokenId']}');

  Map<String, dynamic>? get authUser => _auth['user'] is Map
      ? (_auth['user'] as Map).cast<String, dynamic>()
      : null;

  Future<void> saveAuth({
    String? token,
    int? tokenId,
    Map<String, dynamic>? user,
  }) async {
    if (token != null && token.trim().isNotEmpty) {
      _auth['token'] = token.trim();
    }
    if (tokenId != null) {
      _auth['tokenId'] = tokenId;
    }
    if (user != null) {
      _auth['user'] = user;
    }
    await _atomicWriteJson(_authFile, _auth);
  }

  Future<void> clearAuth() async {
    _auth = {};
    await saveMeta({
      'offlinePreparedVersion': '',
      'offlineFileCount': null,
      'offlineFileTotal': null,
    });
    try {
      if (await offlineFilesDir.exists())
        await offlineFilesDir.delete(recursive: true);
    } on FileSystemException {
      // Downloads remain scoped to the account token.
    }
    await clearApiCache(preserveDictionaries: false);
    if (await _authFile.exists()) {
      await _authFile.delete();
    }
  }

  // ---------------- OTA va sinxronizatsiya metadata ----------------

  String get activeWebVersion => _meta['activeWebVersion']?.toString() ?? '';
  String get activeSnapshotVersion =>
      _meta['activeSnapshotVersion']?.toString() ?? '';
  String get pendingOtaVersion => _meta['pendingOtaVersion']?.toString() ?? '';
  int get otaFailCount =>
      (_meta['otaFailCount'] is int) ? _meta['otaFailCount'] as int : 0;
  int? get offlineFileCount => _meta['offlineFileCount'] as int?;
  int? get offlineFileTotal => _meta['offlineFileTotal'] as int?;
  String get offlinePreparedVersion =>
      _meta['offlinePreparedVersion']?.toString() ?? '';
  String get lastSyncTime => _meta['lastSyncTime']?.toString() ?? '';
  String get pendingApkPath => _meta['pendingApkPath']?.toString() ?? '';
  String get pendingApkVersion => _meta['pendingApkVersion']?.toString() ?? '';

  Future<void> saveMeta(Map<String, dynamic> patch) async {
    _meta.addAll(patch);
    await _atomicWriteJson(_metaFile, _meta);
  }

  // ---------------- Bardoshli oflayn sinxronizatsiya navbati ----------------

  List<Map<String, dynamic>> get queue => List.unmodifiable(_queue);
  int get queueLength => _queue.length;

  Future<bool> enqueueMutation(Map<String, dynamic> item) {
    return _updateQueue(() {
      if (_queue.length >= 500) return null;
      return [..._queue, item];
    });
  }

  Future<bool> settleMutation(Object? id, {int? retryCount}) {
    return _updateQueue(() {
      final index = _queue.indexWhere((item) => item['id'] == id);
      if (index < 0) return null;
      final next = List<Map<String, dynamic>>.of(_queue);
      if (retryCount == null) {
        next.removeAt(index);
      } else {
        next[index] = {...next[index], 'tries': retryCount};
      }
      return next;
    });
  }

  Future<bool> _updateQueue(List<Map<String, dynamic>>? Function() prepare) {
    final update = _queueUpdate.then((_) async {
      final next = prepare();
      if (next == null) return false;
      _writeState('queue', next);
      _queue = next;
      return true;
    });
    // Qolgan yozuvlar birinchi disk xatosidan keyin ham bajarila oladi.
    _queueUpdate = update.then<void>(
      (_) {},
      onError: (Object _, StackTrace _) {},
    );
    return update;
  }

  // ---------------- API javoblar keshi ----------------

  File _cacheFileFor(
    String action,
    Map<String, String> query,
    Map<String, dynamic>? requestBody,
  ) {
    const ignored = {'action', '_', 't', 'cb'};
    final sortedKeys = query.keys.where((k) => !ignored.contains(k)).toList()
      ..sort();
    final params = [
      for (final key in sortedKeys) [key, query[key]],
    ];
    final cacheKey = jsonEncode([action, params, requestBody]);
    final digest = sha256.convert(utf8.encode(cacheKey)).toString();
    return File('${apiCacheDir.path}/$digest.json');
  }

  Future<Map<String, dynamic>?> readApiCache(
    String action,
    Map<String, String> query, {
    Map<String, dynamic>? requestBody,
  }) async {
    var f = _cacheFileFor(action, query, requestBody);
    if (requestBody == null &&
        legacyCacheReadActions.contains(action) &&
        !await f.exists()) {
      final params = query.entries
          .where((entry) => entry.key != 'action' && entry.key != '_')
          .toList();
      // Eski formatdagi ko'p parametrli kalitlar bir qiymat bilan ham
      // ustma-ust tushishi mumkin, shuning uchun ular qayta yuklanadi.
      if (params.length <= 1 &&
          params.every(
            (entry) =>
                RegExp(r'^\w+$').hasMatch(entry.key) &&
                !entry.value.contains('&'),
          )) {
        final legacyQuery = params
            .map((entry) => '${entry.key}=${entry.value}')
            .join();
        final hash = sha256.convert(utf8.encode('$action?$legacyQuery'));
        f = File('${apiCacheDir.path}/$hash.json');
      }
    }
    if (!await f.exists()) return null;
    try {
      final decoded = jsonDecode(await f.readAsString());
      if (decoded is Map) return decoded.cast<String, dynamic>();
    } catch (_) {}
    return null;
  }

  Future<void> writeApiCache(
    String action,
    Map<String, String> query,
    Map<String, dynamic> body, {
    Map<String, dynamic>? requestBody,
  }) async {
    final f = _cacheFileFor(action, query, requestBody);
    await _atomicWriteJson(f, body);
  }

  Future<void> clearApiCache({bool preserveDictionaries = true}) async {
    if (!await apiCacheDir.exists()) return;
    final dictionaries = {
      for (final lang in ['russian', 'english']) ...[
        _cacheFileFor('get_dict_data', {'lang': lang}, null).path,
        '${apiCacheDir.path}/${sha256.convert(utf8.encode('get_dict_data?lang=$lang'))}.json',
      ],
    };
    await for (final entity in apiCacheDir.list()) {
      if (preserveDictionaries && dictionaries.contains(entity.path)) continue;
      try {
        await entity.delete(recursive: true);
      } catch (_) {}
    }
  }
}
