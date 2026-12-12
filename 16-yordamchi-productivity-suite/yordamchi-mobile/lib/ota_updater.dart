import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';

import 'store.dart';

/// OTA Web Bundle (`web-bundle.zip`), `snapshot.json.gz` va native `.apk`
/// yangilanishlarini SHA-256 tekshiruvi va crash-guard rollback bilan boshqaradi.
class OtaUpdater {
  static const MethodChannel _platformChannel = MethodChannel('uz.wstore.yordamchi/updater');

  final Store store;
  final String remoteOrigin;
  String shellVersion;
  String bundledWebVersion;
  final void Function()? onStatusChanged;
  final void Function()? onSnapshotUpdated;
  final Future<void> Function()? onApplyReload;

  String state = 'idle'; // idle | checking | downloading | applying | ready | error
  double progress = 0;
  String message = '';
  String readyVersion = '';
  bool _busy = false;
  bool _applyingApk = false;
  String _pendingType = ''; // 'web' | 'apk'

  OtaUpdater({
    required this.store,
    this.remoteOrigin = 'https://y.shamsiyev.uz',
    this.shellVersion = '2.0.0',
    this.bundledWebVersion = '',
    this.onStatusChanged,
    this.onSnapshotUpdated,
    this.onApplyReload,
  });

  String get currentWebVersion =>
      store.activeWebVersion.isNotEmpty ? store.activeWebVersion : bundledWebVersion;

  /// Build raqamlari `YYYYMMDD-HHMMSS` ko'rinishida — leksikografik
  /// solishtirish vaqt tartibi bilan bir xil chiqadi.
  static int compareBuild(String a, String b) {
    if (a == b) return 0;
    if (a.isEmpty) return -1;
    if (b.isEmpty) return 1;
    return a.compareTo(b);
  }

  static int compareSemver(String a, String b) {
    List<int> parts(String s) {
      final clean = s.split('+').first.split('-').first;
      return clean
          .split('.')
          .map((p) => int.tryParse(p.trim()) ?? 0)
          .toList();
    }

    final pa = parts(a);
    final pb = parts(b);
    final len = pa.length > pb.length ? pa.length : pb.length;
    for (var i = 0; i < len; i++) {
      final va = i < pa.length ? pa[i] : 0;
      final vb = i < pb.length ? pb[i] : 0;
      if (va != vb) return va.compareTo(vb);
    }
    return 0;
  }

  /// ZIP arxividan tashqariga chiqib ketuvchi (`Zip-Slip`) yo'llarni rad etadi.
  static bool isSafeArchivePath(String rawName) {
    if (rawName.isEmpty) return false;
    final clean = rawName.replaceAll('\\', '/');
    if (clean.startsWith('/') || clean.contains(':')) return false;
    for (final seg in clean.split('/')) {
      if (seg == '..' || seg == '.') return false;
    }
    return true;
  }

  static Future<String> _sha256File(File file) async {
    final digest = await sha256.bind(file.openRead()).first;
    return digest.toString().toLowerCase();
  }

  Future<void> initMetadata() async {
    try {
      final v = await _platformChannel.invokeMethod<String>('getVersion');
      if (v != null && v.trim().isNotEmpty) shellVersion = v.trim();
    } catch (_) {}

    // APK ichidagi versiyani HAR DOIM o'qiymiz: quyida u saqlangan OTA
    // paketi bilan solishtiriladi.
    if (bundledWebVersion.isEmpty) {
      try {
        final raw = await rootBundle.loadString('assets/www/version.json');
        final j = jsonDecode(raw);
        if (j is Map && j['build'] != null) {
          bundledWebVersion = j['build'].toString();
        }
      } catch (_) {}
    }

    // Agar `www_active/version.json` mavjud bo'lsa, faol versiyani shundan olamiz.
    final activeVer = File('${store.wwwActiveDir.path}/version.json');
    if (await activeVer.exists()) {
      var active = '';
      try {
        final j = jsonDecode(await activeVer.readAsString());
        if (j is Map && j['build'] != null) active = j['build'].toString();
      } catch (_) {}

      // YANGI APK O'RNATILGAN HOLAT (masalan kabel orqali): APK ichidagi
      // paket saqlangan OTA paketidan yangi bo'lsa, eskisi tashlab
      // yuboriladi. Aks holda ilova yangi qobiq bilan ESKI sahifani
      // ko'rsatib turaverardi — serverdan yangilanish kelmaguncha.
      if (bundledWebVersion.isNotEmpty &&
          compareBuild(bundledWebVersion, active) > 0) {
        try {
          await store.wwwActiveDir.delete(recursive: true);
        } catch (_) {}
        if (await store.wwwPrevDir.exists()) {
          try {
            await store.wwwPrevDir.delete(recursive: true);
          } catch (_) {}
        }
        await store.saveMeta({
          'activeWebVersion': '',
          'pendingOtaVersion': '',
          'otaFailCount': 0,
        });
        return;
      }
      if (active.isNotEmpty) {
        await store.saveMeta({'activeWebVersion': active});
      }
    }

    // Oldingi OTA ishga tushmay yiqilgan bo'lsa — avtomatik orqaga qaytaramiz.
    if (store.pendingOtaVersion.isNotEmpty && store.otaFailCount >= 1) {
      await rollbackToPrev();
    } else if (store.pendingOtaVersion.isNotEmpty) {
      await store.saveMeta({'otaFailCount': store.otaFailCount + 1});
    }
  }

  Future<void> markBootHealthy() async {
    if (store.pendingOtaVersion.isNotEmpty || store.otaFailCount != 0) {
      await store.saveMeta({'pendingOtaVersion': '', 'otaFailCount': 0});
    }
  }

  Future<bool> rollbackToPrev() async {
    if (!await store.wwwPrevDir.exists()) {
      if (await store.wwwActiveDir.exists()) {
        await store.wwwActiveDir.delete(recursive: true);
      }
      await store.saveMeta({'activeWebVersion': '', 'pendingOtaVersion': '', 'otaFailCount': 0});
      return true;
    }
    try {
      if (await store.wwwActiveDir.exists()) {
        await store.wwwActiveDir.delete(recursive: true);
      }
      await store.wwwPrevDir.rename(store.wwwActiveDir.path);
      final vFile = File('${store.wwwActiveDir.path}/version.json');
      var restoredVer = '';
      if (await vFile.exists()) {
        final j = jsonDecode(await vFile.readAsString());
        if (j is Map && j['build'] != null) restoredVer = j['build'].toString();
      }
      await store.saveMeta({
        'activeWebVersion': restoredVer,
        'pendingOtaVersion': '',
        'otaFailCount': 0,
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  Map<String, dynamic> statusPayload() => {
        'platform': 'android',
        'shellVersion': shellVersion,
        'webVersion': currentWebVersion,
        'snapshotVersion': store.activeSnapshotVersion,
        'syncQueueCount': store.queueLength,
        'offlineMedia': true,
        'offlineFileCount': store.offlineFileCount,
        'offlineFileTotal': store.offlineFileTotal,
        'lastSyncTime': store.lastSyncTime,
        'otaState': state,
        'otaProgress': progress,
        'otaVersion': readyVersion,
        'otaMessage': message,
      };

  void _emit(String newState, {double? pct, String? msg, String? ver}) {
    state = newState;
    if (pct != null) progress = pct.clamp(0, 100);
    if (msg != null) message = msg;
    if (ver != null) readyVersion = ver;
    onStatusChanged?.call();
  }

  Future<void> checkUpdates({bool silent = true}) async {
    if (_busy) return;
    _busy = true;
    if (!silent) {
      _emit('checking', pct: 0, msg: 'Yangilanish tekshirilmoqda...');
    }
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      final uri = Uri.parse('$remoteOrigin/api?action=app_manifest&_=${DateTime.now().millisecondsSinceEpoch}');
      final req = await client.getUrl(uri).timeout(const Duration(seconds: 10));
      req.headers.set(HttpHeaders.cacheControlHeader, 'no-store');
      final resp = await req.close().timeout(const Duration(seconds: 10));
      if (resp.statusCode != 200) {
        if (!silent) _emit('error', pct: 0, msg: 'Manifest yuklanmadi (HTTP ${resp.statusCode})');
        return;
      }
      final raw = await utf8.decoder.bind(resp).join();
      final body = jsonDecode(raw);
      if (body is! Map || body['success'] != true || body['manifest'] is! Map) {
        if (!silent) _emit('error', pct: 0, msg: 'Manifest formati noto\'g\'ri');
        return;
      }
      final m = (body['manifest'] as Map).cast<String, dynamic>();

      // 1) Snapshot yangilanishi (lug'at / mavzular / test tuzilmasi)
      final snapVer = m['snapshot_version']?.toString() ?? '';
      final snapUrl = m['snapshot_url']?.toString() ?? '';
      final snapSha = m['snapshot_sha256']?.toString().toLowerCase() ?? '';
      final snapSize = (m['snapshot_size'] is int) ? m['snapshot_size'] as int : 0;
      if (snapVer.isNotEmpty &&
          snapUrl.isNotEmpty &&
          snapSha.length == 64 &&
          snapVer != store.activeSnapshotVersion) {
        await _updateSnapshot(client, snapVer, snapUrl, snapSha, snapSize);
      }

      // 2) Native APK yangilanishi bor-yo'qligini tekshirish
      final minNative = m['min_native_version']?.toString() ?? '1.0.0';
      final shell = (m['shell'] is Map) ? (m['shell'] as Map)['android'] : null;
      final apkVer = (shell is Map) ? (shell['version']?.toString() ?? '') : '';
      final apkUrl = (shell is Map) ? (shell['url']?.toString() ?? '') : '';
      final apkSha = (shell is Map) ? (shell['sha256']?.toString().toLowerCase() ?? '') : '';
      final apkSize = (shell is Map && shell['size'] is int) ? shell['size'] as int : 0;

      if (apkVer.isNotEmpty &&
          apkUrl.isNotEmpty &&
          apkSha.length == 64 &&
          compareSemver(apkVer, shellVersion) > 0) {
        await _downloadApk(client, apkVer, apkUrl, apkSha, apkSize);
        return;
      }

      // 3) Veb OTA bundle (`web-bundle.zip`)
      final webVer = m['web_version']?.toString() ?? '';
      final webUrl = m['web_bundle_url']?.toString() ?? '';
      final webSha = m['web_sha256']?.toString().toLowerCase() ?? '';
      final webSize = (m['web_size'] is int) ? m['web_size'] as int : 0;
      if (webVer.isNotEmpty &&
          webUrl.isNotEmpty &&
          webSha.length == 64 &&
          webVer != currentWebVersion &&
          compareSemver(shellVersion, minNative) >= 0) {
        await _updateWebBundle(client, webVer, webUrl, webSha, webSize);
        if (store.authToken == null) await applyUpdate();
        return;
      }

      if (!silent || state == 'checking') {
        _emit('idle', pct: 100, msg: 'Eng so\'nggi talqin o\'rnatilgan', ver: currentWebVersion);
      }
    } catch (e) {
      if (!silent) {
        _emit('error', pct: 0, msg: 'Yangilanish xatosi: $e');
      }
    } finally {
      _busy = false;
      client.close(force: true);
    }
  }

  Uri _resolveRemoteUrl(String pathOrUrl) {
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      return Uri.parse(pathOrUrl);
    }
    final cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl : '/$pathOrUrl';
    return Uri.parse('$remoteOrigin$cleanPath');
  }

  Future<File> _downloadVerified(
    HttpClient client,
    String urlPath,
    File dest,
    String expectedSha256,
    int fallbackTotalBytes,
    String label,
  ) async {
    if (!await dest.parent.exists()) {
      await dest.parent.create(recursive: true);
    }
    final tmp = File('${dest.path}.part');
    // Sekin/uzilgan tarmoqda har urinish NOLDAN boshlamasin — oldingi
    // qisman faylni davom ettiramiz (HTTP Range). Katta (~15-20 MB) web
    // bundle mobil internetda bir urinishda tugamasligi oddiy holat edi.
    var resumeFrom = await tmp.exists() ? await tmp.length() : 0;

    // A killed process can leave a complete .part file behind.
    if (fallbackTotalBytes > 0 && resumeFrom >= fallbackTotalBytes) {
      if (resumeFrom == fallbackTotalBytes && await _sha256File(tmp) == expectedSha256.toLowerCase()) {
        return tmp.rename(dest.path);
      }
      await tmp.delete();
      resumeFrom = 0;
    }

    Future<HttpClientResponse> requestFrom(int offset) async {
      final request = await client.getUrl(_resolveRemoteUrl(urlPath)).timeout(const Duration(seconds: 20));
      request.headers.set(HttpHeaders.acceptEncodingHeader, 'identity');
      if (offset > 0) request.headers.set(HttpHeaders.rangeHeader, 'bytes=$offset-');
      return request.close().timeout(const Duration(seconds: 30));
    }

    var resp = await requestFrom(resumeFrom);
    if (resumeFrom > 0 && (resp.statusCode == 416 ||
        resp.statusCode == 206 &&
            !(resp.headers.value(HttpHeaders.contentRangeHeader) ?? '').startsWith('bytes $resumeFrom-'))) {
      await resp.drain<void>().timeout(const Duration(seconds: 10));
      await tmp.delete();
      resumeFrom = 0;
      resp = await requestFrom(0);
    }
    final resuming = resp.statusCode == 206 && resumeFrom > 0;
    if (resp.statusCode != 200 && !resuming) {
      throw HttpException('Yuklab bo\'lmadi (HTTP ${resp.statusCode})');
    }
    if (!resuming) resumeFrom = 0;

    final total = resp.contentLength > 0
        ? (resuming ? resumeFrom + resp.contentLength : resp.contentLength)
        : fallbackTotalBytes;
    var received = resumeFrom;
    var lastPct = -1;
    final sink = tmp.openWrite(mode: resuming ? FileMode.append : FileMode.write);
    try {
      await for (final chunk in resp.timeout(const Duration(seconds: 45))) {
        sink.add(chunk);
        received += chunk.length;
        if (total > 0) {
          final pct = ((received * 100) / total).clamp(0, 99).round();
          if (pct != lastPct) {
            lastPct = pct;
            _emit('downloading', pct: pct.toDouble(), msg: '$label ($pct%)');
          }
        }
      }
      await sink.flush();
    } finally {
      await sink.close();
    }

    final actualSha = await _sha256File(tmp);
    if (actualSha != expectedSha256.toLowerCase()) {
      await tmp.delete();
      throw StateError('SHA-256 tekshiruvi mos kelmadi ($label)');
    }
    if (await dest.exists()) await dest.delete();
    await tmp.rename(dest.path);
    return dest;
  }

  Future<void> _updateSnapshot(
    HttpClient client,
    String ver,
    String url,
    String sha,
    int size,
  ) async {
    _emit('downloading', pct: 0, msg: 'Ma\'lumotlar bazasi yuklanmoqda...');
    final gzFile = await _downloadVerified(
      client,
      url,
      File('${store.updatesDir.path}/snapshot-$ver.json.gz'),
      sha,
      size,
      'Ma\'lumotlar surati',
    );
    _emit('applying', pct: 95, msg: 'Snapshot qo\'llanmoqda...');
    final rawBytes = gzip.decode(await gzFile.readAsBytes());
    final parsed = jsonDecode(utf8.decode(rawBytes));
    if (parsed is! Map || !parsed.containsKey('dict') || !parsed.containsKey('topics')) {
      throw const FormatException('Snapshot JSON tarkibi noto\'g\'ri');
    }
    final tmpJson = File('${store.otaSnapshotFile.path}.tmp');
    await tmpJson.writeAsBytes(rawBytes, flush: true);
    await tmpJson.rename(store.otaSnapshotFile.path);
    await store.saveMeta({'activeSnapshotVersion': ver});
    await gzFile.delete().catchError((_) => gzFile);
    onSnapshotUpdated?.call();
  }

  Future<void> _updateWebBundle(
    HttpClient client,
    String ver,
    String url,
    String sha,
    int size,
  ) async {
    _emit('downloading', pct: 0, msg: 'Yangi talqin yuklanmoqda...', ver: ver);
    final zipFile = await _downloadVerified(
      client,
      url,
      File('${store.updatesDir.path}/web-bundle-$ver.zip'),
      sha,
      size,
      'Ilova yangilanishi',
    );
    _emit('applying', pct: 96, msg: 'Fayllar ochilmoqda...', ver: ver);

    if (await store.wwwStagingDir.exists()) {
      await store.wwwStagingDir.delete(recursive: true);
    }
    await store.wwwStagingDir.create(recursive: true);

    final archive = ZipDecoder().decodeBytes(await zipFile.readAsBytes());
    for (final entry in archive) {
      if (!entry.isFile || !isSafeArchivePath(entry.name)) continue;
      final outFile = File('${store.wwwStagingDir.path}/${entry.name}');
      if (!await outFile.parent.exists()) {
        await outFile.parent.create(recursive: true);
      }
      await outFile.writeAsBytes(entry.content as List<int>, flush: true);
    }

    final idx = File('${store.wwwStagingDir.path}/index.html');
    if (!await idx.exists() || await idx.length() < 100) {
      throw const FormatException('Web bundle index.html topilmadi');
    }

    // Atomik almashtirish (`www_active` -> `www_prev`, `www_staging` -> `www_active`)
    if (await store.wwwPrevDir.exists()) {
      await store.wwwPrevDir.delete(recursive: true);
    }
    if (await store.wwwActiveDir.exists()) {
      await store.wwwActiveDir.rename(store.wwwPrevDir.path);
    }
    await store.wwwStagingDir.rename(store.wwwActiveDir.path);
    await zipFile.delete().catchError((_) => zipFile);

    await store.saveMeta({
      'activeWebVersion': ver,
      'pendingOtaVersion': ver,
      'otaFailCount': 0,
    });
    _pendingType = 'web';
    _emit('ready', pct: 100, msg: 'Yangi talqin tayyor ($ver)', ver: ver);
  }

  Future<void> _downloadApk(
    HttpClient client,
    String ver,
    String url,
    String sha,
    int size,
  ) async {
    final dest = File('${store.updatesDir.path}/yordamchi-$ver.apk');
    if (!await dest.exists() || await _sha256File(dest) != sha) {
      _emit('downloading', pct: 0, msg: 'Yangi APK yuklanmoqda (v$ver)...', ver: ver);
      await _downloadVerified(client, url, dest, sha, size, 'Android APK');
    }
    await store.saveMeta({
      'pendingApkPath': dest.path,
      'pendingApkVersion': ver,
    });
    _pendingType = 'apk';
    _emit('ready', pct: 100, msg: 'Ilova yangilanishi tayyor (v$ver)', ver: ver);
  }

  Future<void> applyUpdate() async {
    if (_pendingType == 'apk' && store.pendingApkPath.isNotEmpty) {
      if (_applyingApk) return;
      _applyingApk = true;
      try {
        final result = await _platformChannel.invokeMethod<String>('installApk', {'path': store.pendingApkPath});
        if (result == 'needs_permission') {
          _emit('ready', msg: 'Yordamchi uchun o‘rnatishga ruxsat bering. Qaytib, yangilashni yana bosing.');
        }
      } on PlatformException catch (error) {
        _emit('error', msg: 'APK o‘rnatilmadi: ${error.message ?? error.code}');
      } finally {
        _applyingApk = false;
      }
      return;
    }
    _pendingType = '';
    _emit('idle', pct: 100, msg: 'Yangilandi', ver: currentWebVersion);
    if (onApplyReload != null) {
      await onApplyReload!();
    }
  }
}

