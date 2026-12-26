import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createJiti } from 'jiti';
import ts from 'typescript';

const data = new URL('../../apps/native/src/data/', import.meta.url);
const jiti = createJiti(new URL('browser-repository.ts', data).href);

// Capture module evaluation, including dynamic import, while using the real bundled snapshots.
function repository(database, browserApp, dev = false) {
  const loaded = new Set();
  function load(id) {
    loaded.add(id);
    if (id === './browser-runtime') return { browserApp };
    if (id === 'dexie') return { default: class {} };
    if (id !== './browser-repository' && id !== './browser-preview-seed') return jiti(id);
    const source = readFileSync(new URL(id + '.ts', data), 'utf8').replaceAll(
      'import.meta.env',
      'env',
    );
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    new Function('require', 'exports', 'env', outputText)(load, exports, { DEV: dev });
    return exports;
  }
  const { BrowserLocalRepository } = load('./browser-repository');
  const instance = Object.create(BrowserLocalRepository.prototype);
  instance.database = database;
  return { loaded, instance };
}

test('signed-in web bootstrap opens the account DB without loading offline fixtures', async () => {
  let opens = 0;
  const { instance, loaded } = repository({ open: async () => opens++ }, true, true);
  await instance.bootstrap();
  assert.equal(opens, 1);
  assert.deepEqual(
    [...loaded].filter((id) => /seed|bundled|mock-|sparse-memory/.test(id)),
    [],
  );
});

function table() {
  const rows = new Map();
  const put = (row) => rows.set(row.key ?? row.id, row);
  return {
    rows,
    put,
    add: put,
    count: () => rows.size,
    get: (key) => rows.get(key),
    bulkGet: (keys) => keys.map((key) => rows.get(key)),
    bulkPut: (entries) => entries.forEach(put),
    bulkDelete: (keys) => keys.forEach((key) => rows.delete(key)),
    where: () => ({ equals: () => ({ toArray: () => [] }) }),
  };
}

test('offline bootstrap installs learning content once and keeps existing user data', async () => {
  let transactions = 0;
  const db = {
    courses: table(),
    notebooks: table(),
    conversations: table(),
    messages: table(),
    problems: table(),
    appMetadata: table(),
    markdownSections: table(),
    studyMemories: table(),
    assets: table(),
    lectureDecks: table(),
    lecturePages: table(),
    courseEvents: table(),
    transaction(mode, tables, run) {
      assert.equal(mode, 'rw');
      assert.ok(tables.every(Boolean));
      transactions++;
      return run();
    },
  };
  const { instance, loaded } = repository(db, false);
  assert.ok(!loaded.has('./browser-preview-seed'));
  await instance.bootstrap();
  assert.equal(transactions, 6);
  assert.equal(db.appMetadata.count(), 5);
  assert.equal(db.problems.count(), jiti('./bundled-problem-snapshot').bundledProblemCount);
  assert.equal(
    db.markdownSections.count(),
    jiti('./bundled-learning-content').bundledLearningContentStats.markdownSections,
  );
  for (const name of [
    'courses',
    'notebooks',
    'conversations',
    'messages',
    'studyMemories',
    'assets',
    'lectureDecks',
    'lecturePages',
    'courseEvents',
  ])
    assert.ok(db[name].count() > 0, name);
  assert.ok(!db.courses.get('preview-memory-single'));
  const [id] = db.courses.rows.keys();
  db.courses.put({ id, name: 'Edited' });
  await instance.bootstrap();
  assert.equal(transactions, 6);
  assert.equal(db.courses.get(id).name, 'Edited');
  await repository(db, false, true).instance.bootstrap();
  assert.equal(transactions, 7);
  assert.ok(db.courses.get('preview-memory-single'));
});
