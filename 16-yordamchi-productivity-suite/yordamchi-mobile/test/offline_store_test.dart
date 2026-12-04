import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:yordamchi_app/store.dart';

void main() {
  test('SQLite eski ma’lumotni va oflayn tahrirni saqlaydi', () async {
    final root = await Directory.systemTemp.createTemp('yordamchi-sqlite-');
    addTearDown(() => root.delete(recursive: true));
    await File('${root.path}/store.json').writeAsString(
      jsonEncode({
        'storage': {'grade': '3'},
      }),
    );
    await File('${root.path}/sync_queue.json').writeAsString(
      jsonEncode([
        {
          'id': 'pending',
          'action': 'storage_sync',
          'body': {
            'ops': [
              {'key': 'grade', 'type': 'set', 'value': '4'},
            ],
          },
        },
      ]),
    );
    final store = Store();
    await store.init(overrideRoot: root);
    expect(store.storage['grade'], '4');
    expect(store.queueLength, 1);
    expect(await File('${root.path}/offline.sqlite3').exists(), isTrue);
    await store.settleMutation('pending');
    final reopened = Store();
    await reopened.init(overrideRoot: root);
    expect(reopened.storage['grade'], '4');
    expect(reopened.queueLength, 0);
  });
}
