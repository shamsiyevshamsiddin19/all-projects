'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  READ_ACTIONS,
  CACHEABLE_POST_ACTIONS,
  LEGACY_CACHE_READ_ACTIONS,
  NON_CACHEABLE_READ_ACTIONS,
  ONLINE_ONLY_WRITE_ACTIONS,
} = require('../assets/js/core/read-actions');

const write = process.argv[2] === '--write';
const project = path.resolve(__dirname, '..', '..');
const header = '// Generated from yordamchi-sayt/assets/js/core/read-actions.js.';
const lists = [
  ['readActions', READ_ACTIONS],
  ['nonCacheableReadActions', NON_CACHEABLE_READ_ACTIONS],
  ['legacyCacheReadActions', LEGACY_CACHE_READ_ACTIONS],
  ['onlineOnlyWriteActions', ONLINE_ONLY_WRITE_ACTIONS],
];

for (const [name, list] of [...lists, ['cacheablePostActions', CACHEABLE_POST_ACTIONS]]) {
  assert.deepEqual(list, [...new Set(list)].sort(), `${name}: sorted unique action names required`);
}
for (const action of [...CACHEABLE_POST_ACTIONS, ...NON_CACHEABLE_READ_ACTIONS, ...LEGACY_CACHE_READ_ACTIONS]) {
  assert.ok(READ_ACTIONS.includes(action), `${action}: cache rule requires a read action`);
}
for (const action of ONLINE_ONLY_WRITE_ACTIONS) {
  assert.ok(!READ_ACTIONS.includes(action), `${action}: a write cannot also be a read`);
}

const js = lists.map(([name, list]) =>
  `const ${name} = new Set([\n${list.map((action) => `  '${action}',`).join('\n')}\n]);`
).join('\n\n');
const dart = lists.map(([name, list]) =>
  `const ${name} = <String>{\n${list.map((action) => `  '${action}',`).join('\n')}\n};`
).join('\n\n');
const destinations = [
  ['yordamchi-app/src/api-actions.js', `'use strict';\n\n${header}\n${js}\n\nmodule.exports = { ${lists.map(([name]) => name).join(', ')} };\n`],
  ['yordamchi-mobile/lib/api_actions.dart', `${header}\n${dart}\n`],
];

for (const [name, content] of destinations) {
  const filename = path.join(project, name);
  if (write) fs.writeFileSync(filename, content);
  else assert.equal(fs.readFileSync(filename, 'utf8'), content, `${name} eskirgan. node tools/sync-api-actions.js --write`);
}
