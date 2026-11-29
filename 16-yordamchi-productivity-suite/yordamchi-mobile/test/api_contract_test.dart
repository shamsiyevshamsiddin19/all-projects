import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yordamchi_app/store.dart';

void main() {
  test('POST keshi rejalarning so‘rov tanasini ajratadi', () async {
    final directory = await Directory.systemTemp.createTemp('yordamchi-cache-');
    addTearDown(() => directory.delete(recursive: true));
    final store = Store();
    await store.init(overrideRoot: directory, overrideCache: directory);
    await store.writeApiCache(
      'boost_get',
      {},
      {'id': 1},
      requestBody: {'id': 1},
    );
    await store.writeApiCache(
      'boost_get',
      {},
      {'id': 2},
      requestBody: {'id': 2},
    );

    expect(await store.readApiCache('boost_get', {}, requestBody: {'id': 1}), {
      'id': 1,
    });
    expect(await store.readApiCache('boost_get', {}, requestBody: {'id': 2}), {
      'id': 2,
    });
    expect(
      await store.readApiCache('boost_get', {}, requestBody: {'id': 3}),
      isNull,
    );
  });

  test('Avvalgi GET keshi tanali POST javobi sifatida ishlamaydi', () async {
    final directory = await Directory.systemTemp.createTemp('yordamchi-cache-');
    addTearDown(() => directory.delete(recursive: true));
    final store = Store();
    await store.init(overrideRoot: directory, overrideCache: directory);
    final hash = sha256.convert(utf8.encode('get_dict_data?lang=russian'));
    await File('${store.apiCacheDir.path}/$hash.json')
        .writeAsString('{"success":true}');

    expect(await store.readApiCache('get_dict_data', {'lang': 'russian'}), {
      'success': true,
    });
    expect(
      await store.readApiCache(
        'get_dict_data',
        {'lang': 'russian'},
        requestBody: {'query': 'other'},
      ),
      isNull,
    );
  });
}
