import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:yordamchi_app/ota_updater.dart';
import 'package:yordamchi_app/store.dart';
import 'package:yordamchi_app/sync_engine.dart';

void main() {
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
    expect(SyncEngine.isReadAction('boost_get_all'), isTrue);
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
}

