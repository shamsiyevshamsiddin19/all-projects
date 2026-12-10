import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';

import 'store.dart';

File? _mediaTarget(Store store, String? token, String id) {
  if (token == null || !RegExp(r'^[1-9]\d{0,17}$').hasMatch(id)) return null;
  final owner = sha256.convert(utf8.encode(token));
  return File('${store.offlineFilesDir.path}/$owner/$id');
}

Future<bool> saveOfflineMedia(
  Store store,
  String origin,
  String token,
  Map entry,
) async {
  final target = _mediaTarget(store, token, '${entry['id']}');
  final size = entry['size'];
  if (target == null || size is! int || size <= 0 || store.authToken != token)
    return false;
  if (await target.exists() && await target.length() == size) return true;
  final temporary = File(
    '${target.path}.${DateTime.now().microsecondsSinceEpoch}.partial',
  );
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    await target.parent.create(recursive: true);
    final uri = Uri.parse('$origin/api').replace(
      queryParameters: {'action': 'media_download', 'id': '${entry['id']}'},
    );
    final request = await client
        .getUrl(uri)
        .timeout(const Duration(seconds: 10));
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
    request.headers.set(HttpHeaders.acceptEncodingHeader, 'identity');
    final response = await request.close().timeout(const Duration(seconds: 15));
    if (response.statusCode != 200 || response.contentLength > size)
      return false;
    final sink = temporary.openWrite();
    var received = 0;
    try {
      await sink.addStream(
        response.timeout(const Duration(seconds: 30)).map((chunk) {
          received += chunk.length;
          if (store.authToken != token || received > size) {
            throw const FileSystemException(
              'Offline file download interrupted',
            );
          }
          return chunk;
        }),
      );
    } finally {
      await sink.close();
    }
    if (store.authToken != token || received != size) return false;
    await temporary.rename(target.path);
    return true;
  } catch (_) {
    return false;
  } finally {
    client.close(force: true);
    try {
      if (await temporary.exists()) await temporary.delete();
    } on FileSystemException {
      // An old partial file is never used as a completed download.
    }
  }
}

bool supportsInlineMedia(String mime) => RegExp(
  r'^(?:image/(?:jpeg|png|gif|webp|avif|bmp)|audio/[a-z0-9.+-]+|video/[a-z0-9.+-]+|application/pdf)$',
  caseSensitive: false,
).hasMatch(mime.split(';').first.trim());

Future<bool> sendOfflineMedia(Store store, HttpRequest request) async {
  final query = request.uri.queryParameters;
  final token = store.authToken;
  final file = _mediaTarget(store, token, query['id'] ?? '');
  if (file == null || !await file.exists()) return false;
  final catalog = await store.readApiCache('media_list', {}, requestBody: {});
  final entries = catalog?['files'];
  if (entries is! List) return false;
  final entry = entries
      .whereType<Map>()
      .where((item) => '${item['id']}' == query['id'])
      .firstOrNull;
  if (entry == null || store.authToken != token) return false;
  final size = await file.length();
  if (size <= 0 || size != entry['size']) return false;

  var start = 0;
  var end = size - 1;
  final range = request.headers.value(HttpHeaders.rangeHeader);
  final response = request.response;
  if (range != null) {
    final match = RegExp(r'^bytes=(\d*)-(\d*)$').firstMatch(range);
    final first = int.tryParse(match?.group(1) ?? '');
    final last = int.tryParse(match?.group(2) ?? '');
    if (first != null) {
      start = first;
      if (last != null) end = min(end, last);
    } else if (last != null) {
      start = max(0, size - last);
    }
    if ((first == null && last == null) || start > end) {
      response.statusCode = 416;
      response.headers.set(HttpHeaders.contentRangeHeader, 'bytes */$size');
      return true;
    }
    response.headers.set(
      HttpHeaders.contentRangeHeader,
      'bytes $start-$end/$size',
    );
  }
  final mime = '${entry['mime'] ?? ''}';
  response.statusCode = range == null ? 200 : 206;
  response.headers.set(
    HttpHeaders.contentTypeHeader,
    RegExp(r'^[a-z0-9.+-]+/[a-z0-9.+-]+$', caseSensitive: false).hasMatch(mime)
        ? mime
        : 'application/octet-stream',
  );
  final name = Uri.encodeComponent('${entry['name'] ?? 'media'}')
      .replaceAll("'", '%27');
  final disposition = query['inline'] == '1' && supportsInlineMedia(mime)
      ? 'inline'
      : 'attachment';
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set(
    'content-disposition',
    "$disposition; filename*=UTF-8''$name",
  );
  response.headers.set('accept-ranges', 'bytes');
  response.headers.set(HttpHeaders.cacheControlHeader, 'private, no-store');
  response.contentLength = end - start + 1;
  await response.addStream(file.openRead(start, end + 1));
  return true;
}
