import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

/// Ilovaning qurilmadagi doimiy xotirasi va OTA papkalari.
///
/// Barcha yozuvlar atomik (`*.tmp` -> `rename`) tarzda bajariladi —
/// yozuv o'rtasida ilova yopilsa yoki quvvat o'chsa ham JSON va aktiv
/// veb-fayllar yarim holatda buzilmaydi.
class Store {
  late final Directory root;
  late final Directory filesDir;
  late final Directory cacheDir;
  late final Directory apiCacheDir;
  late final Directory otaDir;
  late final Directory wwwActiveDir;
  late final Directory wwwPrevDir;
  late final Directory wwwStagingDir;
  late final Directory updatesDir;
  late final File otaSnapshotFile;

  late final File _dbFile;
  late final File _authFile;
  late final File _metaFile;
  late final File _queueFile;

  Map<String, dynamic> _data = {};
  Map<String, dynamic> _auth = {};
  Map<String, dynamic> _meta = {};
  List<Map<String, dynamic>> _queue = [];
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

    _dbFile = File('${root.path}/store.json');
    _authFile = File('${root.path}/auth.json');
    _metaFile = File('${root.path}/meta.json');
    _queueFile = File('${root.path}/sync_queue.json');

    _data = await _readJsonMap(_dbFile, quarantineOnError: true);
    _data.putIfAbsent('storage', () => <String, dynamic>{});
    _data.putIfAbsent('mistakes', () => <String, dynamic>{});
    _data.putIfAbsent('activity', () => <dynamic>[]);

    _auth = await _readJsonMap(_authFile);
    _meta = await _readJsonMap(_metaFile);
    _queue = await _readJsonList(_queueFile);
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
    _dirty = false;
    await _atomicWriteJson(_dbFile, _data);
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

  Future<void> enqueueMutation(Map<String, dynamic> item) async {
    const maxItems = 500;
    if (_queue.length >= maxItems) {
      _queue.removeAt(0);
    }
    _queue.add(item);
    await _atomicWriteJson(_queueFile, _queue);
  }

  Future<void> replaceQueue(List<Map<String, dynamic>> items) async {
    _queue = List<Map<String, dynamic>>.from(items);
    await _atomicWriteJson(_queueFile, _queue);
  }

  // ---------------- API javoblar keshi ----------------

  File _cacheFileFor(String action, Map<String, String> query) {
    final sortedKeys = query.keys.toList()..sort();
    final canonical = sortedKeys
        .where((k) => k != '_' && k != 'action')
        .map((k) => '$k=${query[k] ?? ''}')
        .join('&');
    final digest = sha256.convert(utf8.encode('$action?$canonical')).toString();
    return File('${apiCacheDir.path}/$digest.json');
  }

  Future<Map<String, dynamic>?> readApiCache(
    String action,
    Map<String, String> query,
  ) async {
    final f = _cacheFileFor(action, query);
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
    Map<String, dynamic> body,
  ) async {
    final f = _cacheFileFor(action, query);
    await _atomicWriteJson(f, body);
  }

  Future<void> clearApiCache() async {
    if (!await apiCacheDir.exists()) return;
    await for (final entity in apiCacheDir.list()) {
      try {
        await entity.delete(recursive: true);
      } catch (_) {}
    }
  }
}
