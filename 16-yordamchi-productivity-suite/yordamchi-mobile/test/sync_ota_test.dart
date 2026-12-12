import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:yordamchi_app/local_server.dart';
import 'package:yordamchi_app/ota_updater.dart';
import 'package:yordamchi_app/store.dart';
import 'package:yordamchi_app/sync_engine.dart';

class DelayedSync extends SyncEngine {
  DelayedSync({required super.store});

  final firstStarted = Completer<void>();
  final firstResponse = Completer<UpstreamResponse>();
  final calls = <String?>[];

  @override
  Future<UpstreamResponse> forwardJson({
    required String method,
    required Uri apiUri,
    Map<String, dynamic>? jsonBody,
    String? idempotencyKey,
    bool includeAuth = true,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    calls.add(idempotencyKey);
    if (calls.length == 1) {
      firstStarted.complete();
      return firstResponse.future;
    }
    return const UpstreamResponse(statusCode: 200, body: {'success': true});
  }
}

void main() {
  test('LocalServer forwards authenticated TTS as audio bytes', () async {
    final dir = await Directory.systemTemp.createTemp('yordamchi-tts-');
    final store = Store();
    await store.init(overrideRoot: dir);
    await store.saveAuth(token: 'test-tts-token');
    final upstream = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final sync = SyncEngine(store: store, remoteOrigin: 'http://127.0.0.1:${upstream.port}');
    final server = LocalServer(store: store, sync: sync, ota: OtaUpdater(store: store));
    final client = HttpClient();
    final mp3 = [0x49, 0x44, 0x33, 0xff, 0x00];
    var authorization = '';
    var requestedText = '';
    upstream.listen((request) async {
      authorization = request.headers.value(HttpHeaders.authorizationHeader) ?? '';
      requestedText = request.uri.queryParameters['text'] ?? '';
      request.response.headers.contentType = ContentType('audio', 'mpeg');
      request.response.add(mp3);
      await request.response.close();
    });
    try {
      await server.start();
      final url = Uri.parse('${server.origin}/api').replace(queryParameters: {
        'action': 'tts_audio', 'lang': 'ru', 'text': 'новый дом',
      });
      final response = await (await client.getUrl(url)).close();
      expect(response.statusCode, 200);
      expect(response.headers.contentType?.mimeType, 'audio/mpeg');
      expect(await response.expand((chunk) => chunk).toList(), mp3);
      expect(authorization, 'Bearer test-tts-token');
      expect(requestedText, 'новый дом');
    } finally {
      client.close(force: true);
      await server.stop();
      sync.close();
      await upstream.close(force: true);
      await dir.delete(recursive: true);
    }
  });

  test('compareSemver va Zip-Slip himoyasi', () {
    expect(OtaUpdater.compareSemver('2.0.0', '1.0.0') > 0, isTrue);
    expect(OtaUpdater.compareSemver('2.0.0', '2.0.0'), 0);
    expect(OtaUpdater.compareSemver('1.9.5', '2.0.0') < 0, isTrue);

    expect(OtaUpdater.isSafeArchivePath('assets/js/core.js'), isTrue);
    expect(OtaUpdater.isSafeArchivePath('../etc/passwd'), isFalse);
    expect(OtaUpdater.isSafeArchivePath('/etc/passwd'), isFalse);
    expect(OtaUpdater.isSafeArchivePath('assets/../../evil.js'), isFalse);
    expect(OtaUpdater.isSafeArchivePath(''), isFalse);
  });

  test('SyncEngine read actions navbatga tushmaydi', () {
    expect(SyncEngine.isReadAction('boost_list'), isTrue);
    expect(SyncEngine.isReadAction('boost_get'), isTrue);
    expect(SyncEngine.isReadAction('lms_status'), isTrue);
    expect(SyncEngine.isReadAction('lms_sync'), isFalse);
    expect(SyncEngine.isReadAction('storage_bootstrap'), isTrue);
    expect(SyncEngine.isReadAction('storage_set'), isFalse);
    expect(SyncEngine.isReadAction('add_mistake'), isFalse);
  });

  test('Store atomik saqlash, auth token va FIFO navbat sinovi', () async {
    final dir = await Directory.systemTemp.createTemp('yordamchi_store_test_');
    try {
      final store = Store();
      await store.init(overrideRoot: dir);
      await store.saveAuth(
        token: 'ym_test_secret_token',
        tokenId: 42,
        user: {'ism': 'Owner', 'doktor_email': 'owner@example.com'},
      );
      await store.enqueueMutation({
        'id': '1',
        'action': 'storage_set',
        'query': {},
        'body': {'key': 'k1', 'value': 'v1'},
        'idempotencyKey': 'idem-1',
        'tries': 0,
      });
      await store.writeApiCache('get_dict_data', {'lang': 'russian'}, {
        'success': true,
        'items': [
          {'word_ru': 'дом'}
        ],
      });
      store.storage['theme'] = 'dark';
      store.touch();
      await store.flush();

      // Yangidan yuklab ko'ramiz — atomik disk saqlash ishlashi shart
      final reloaded = Store();
      await reloaded.init(overrideRoot: dir);
      expect(reloaded.authToken, 'ym_test_secret_token');
      expect(reloaded.tokenId, 42);
      expect(reloaded.queueLength, 1);
      expect(reloaded.queue.first['idempotencyKey'], 'idem-1');
      expect(reloaded.storage['theme'], 'dark');
      final cached = await reloaded.readApiCache('get_dict_data', {'lang': 'russian'});
      expect(cached?['success'], isTrue);

      // OTA rollback test (`www_active` + `www_prev`)
      await reloaded.wwwActiveDir.create(recursive: true);
      await File('${reloaded.wwwActiveDir.path}/version.json')
          .writeAsString(jsonEncode({'build': 'bad-ver'}));
      await reloaded.wwwPrevDir.create(recursive: true);
      await File('${reloaded.wwwPrevDir.path}/version.json')
          .writeAsString(jsonEncode({'build': 'good-ver'}));
      await reloaded.saveMeta({'pendingOtaVersion': 'bad-ver', 'otaFailCount': 1});

      final ota = OtaUpdater(store: reloaded);
      await ota.initMetadata();
      expect(reloaded.activeWebVersion, 'good-ver');
      expect(reloaded.pendingOtaVersion, '');
    } finally {
      await dir.delete(recursive: true);
    }
  });

  test('Flush davomida yozuvlar diskda va FIFO navbatida saqlanadi', () async {
    final dir = await Directory.systemTemp.createTemp('yordamchi_queue_test_');
    final store = Store();
    final sync = DelayedSync(store: store);
    try {
      await store.init(overrideRoot: dir);
      await store.saveAuth(token: 'test-token');
      Map<String, dynamic> item(String id) => {
        'id': id,
        'action': 'storage_set',
        'idempotencyKey': '$id-key',
      };
      await store.enqueueMutation(item('first'));
      final flushing = sync.flushQueue();
      await sync.firstStarted.future;
      final writes = [
        store.enqueueMutation(item('second')),
        store.enqueueMutation(item('third')),
      ];
      sync.firstResponse.complete(
        const UpstreamResponse(statusCode: 200, body: {'success': true}),
      );
      expect(await Future.wait(writes), [true, true]);
      expect(await flushing, isTrue);
      expect(sync.calls, ['first-key', 'second-key', 'third-key']);
      final reloaded = Store();
      await reloaded.init(overrideRoot: dir);
      expect(reloaded.queueLength, 0);
    } finally {
      sync.close();
      await dir.delete(recursive: true);
    }
  });
}

