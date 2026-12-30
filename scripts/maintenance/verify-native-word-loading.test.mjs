import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import ts from 'typescript';
import { webBundleBudget } from '../../apps/native/web-bundle-budget.ts';
import { webChunks } from '../../apps/native/web-chunks.ts';

const worker = '/native-web/assets/word-body.worker-abcdefgh.js';
const runtime = 'word-collaboration-xB85_a-b.js';
const scope = JSON.stringify(['learner', 'course']);

function rooms({
  browserApp = true,
  stagingPreview = false,
  prod = true,
  name = runtime,
  storage,
} = {}) {
  const source = readFileSync(
    new URL('../../apps/native/src/data/word-room.ts', import.meta.url),
    'utf8',
  ).replaceAll('import.meta.env', 'env');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const calls = [];
  const exports = {};
  const load = (id) => {
    if (id === './browser-runtime')
      return { browserApp, stagingPreview, browserAccountId: () => 'learner' };
    assert.equal(id, './word-body.worker.ts?worker&url');
    return { default: worker };
  };
  const fetch = async (url, options) => {
    calls.push([url.href, options]);
    return new Response('sample', { status: calls.length === 1 ? 503 : 200 });
  };
  new Function(
    'require',
    'exports',
    'env',
    'Worker',
    'location',
    'document',
    'fetch',
    'sessionStorage',
    outputText,
  )(
    load,
    exports,
    { PROD: prod },
    class {},
    { href: 'https://example.test/test/app' },
    { querySelector: () => ({ content: name }) },
    fetch,
    storage,
  );
  return { ...exports, calls };
}

test('collaboration keeps the original workspace, identity and document gates', () => {
  const { wordRoom, calls } = rooms();
  for (const [workspace, id, version] of [
    [scope, 'file', undefined],
    [undefined, 'file', 1],
    [scope, 'handout:file', 1],
    [JSON.stringify(['other', 'course']), 'file', 1],
    [JSON.stringify(['learner', '__general_chat__']), 'file', 1],
  ])
    assert.equal(wordRoom(workspace, id, version), undefined);
  for (const flags of [{ browserApp: false }, { stagingPreview: true }])
    assert.equal(rooms(flags).wordRoom(scope, 'file', 1), undefined);
  const first = wordRoom(scope, 'file', 1),
    second = wordRoom(scope, 'file', 1);
  assert.equal(first.workerUrls.collaboration, 'https://example.test' + worker);
  assert.notEqual(
    first.collaboration.providerOptions.client,
    second.collaboration.providerOptions.client,
  );
  assert.deepEqual(calls, []);
});

test('tab reload skips the speculative read only after a successful download of this fingerprint', async () => {
  const hints = new Map();
  const storage = {
    getItem: (key) => hints.get(key),
    setItem: (key, value) => hints.set(key, value),
  };
  const page = rooms({ storage });
  const entry = page.wordRoom(scope, 'file', 1).workerUrls.collaboration;
  page.warmWordWorker(entry);
  await setImmediate();
  assert.equal(hints.size, 0);
  page.warmWordWorker(entry);
  await setImmediate();
  assert.deepEqual([...hints.values()], [runtime]);
  const reload = rooms({ storage });
  const room = reload.wordRoom(scope, 'file', 1);
  reload.warmWordWorker(room.workerUrls.collaboration);
  assert.equal(room.workerUrls.collaboration, entry);
  assert.equal(reload.calls.length, 0);
  const update = rooms({ storage, name: 'word-collaboration-newBuild.js' });
  update.warmWordWorker(entry);
  assert.equal(update.calls.length, 1);
});

test('worker hints are scoped, deduplicated, and retry after a failed request', async () => {
  const { wordRoom, warmWordWorker, calls } = rooms();
  const entry = wordRoom(scope, 'file', 1).workerUrls.collaboration;
  warmWordWorker(entry);
  warmWordWorker(entry);
  await setImmediate();
  assert.deepEqual(calls, [
    ['https://example.test/native-web/assets/' + runtime, { mode: 'same-origin', priority: 'low' }],
  ]);
  warmWordWorker(entry);
  await setImmediate();
  warmWordWorker(entry);
  assert.equal(calls.length, 2);
  for (const flags of [
    { prod: false },
    { browserApp: false },
    { name: '../' + runtime },
    { name: 'https://other.test/' + runtime },
  ]) {
    const isolated = rooms(flags);
    isolated.warmWordWorker(entry);
    assert.deepEqual(isolated.calls, []);
  }
});

test('login and workspace keep their static CSS without preloading editors or course tools', () => {
  const workspace = '/app/apps/native/src/workspace-entry.ts';
  const shared = '/app/apps/native/src/data/browser-runtime.ts';
  const ids = new Map([
    [
      'entry',
      { isEntry: true, importedIds: [shared, 'login.css'], dynamicallyImportedIds: [workspace] },
    ],
    [workspace, { importedIds: ['app', shared, 'login.css'], dynamicallyImportedIds: ['editor'] }],
    ['app', { importedIds: ['layout', 'base.css'] }],
    ['layout', { importedIds: ['app', 'layout.css'] }],
    ['editor', { importedIds: ['editor.css'] }],
  ]);
  const chunks = webChunks();
  const api = { getModuleIds: () => ids.keys(), getModuleInfo: (id) => ids.get(id) };
  assert.equal(chunks(shared, api), 'auth');
  assert.equal(chunks('login.css', api), 'login-styles');
  assert.equal(chunks('layout.css', api), 'app-styles');
  assert.equal(chunks('base.css', api), 'app-styles');
  assert.equal(chunks('editor.css', api), undefined);
  for (const source of ['data/handout-prompt-map.ts', 'components/handout/logic-symbols.ts']) {
    assert.equal(chunks('/app/apps/native/src/' + source, api), 'handout-sources');
  }
});

test('web build enforces the app limit even below the vendor warning threshold', () => {
  const { generateBundle } = webBundleBudget();
  function check(name, bytes, type = 'chunk') {
    const fileName = 'assets/' + name + '-Abc_1234.js';
    const file = { type, fileName, code: 'x'.repeat(bytes), source: Buffer.alloc(bytes) };
    generateBundle.call(
      {
        error(message) {
          throw Error(message);
        },
      },
      {},
      { [fileName]: file },
    );
  }
  check('ordinary', 500_000);
  check('word-sdk', 1_100_000);
  assert.throws(() => check('ordinary', 500_001), /budget/);
  assert.throws(() => check('word-sdk-extra', 550_000), /budget/);
  assert.throws(() => check('word-body.worker', 8_001, 'asset'), /budget/);
});
