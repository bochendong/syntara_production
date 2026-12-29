import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createJiti } from 'jiti';
import ts from 'typescript';

const jiti = createJiti(import.meta.url);
const archiveModule = await jiti.import('../../apps/native/src/data/archive.ts');
const { parseSyntaraArchive } = archiveModule;
const { SqliteLocalRepository } = await jiti.import(
  '../../apps/native/src/data/sqlite-repository.ts',
);
const { singleFlight } = await jiti.import('../../apps/native/src/lib/single-flight.ts');

const courseId = 'fixture-course';
const problem = {
  id: 'fixture-question',
  courseId,
  title: 'Fixture',
  type: 'multipart',
  status: 'published',
  order: 12,
  publicContent: {
    type: 'multipart',
    parts: [
      { label: 'b', stem: 'First' },
      { label: 'a', stem: 'Second' },
    ],
  },
  grading: { type: 'multipart', parts: [{ label: 'b' }, { label: 'a' }] },
  createdAt: 100,
  updatedAt: 200,
};
const paper = { sourceQuestion: '3.10', sourceMarks: 7.5, sourcePartMarks: [2, 5.5] };
function archive(...problems) {
  return parseSyntaraArchive(
    JSON.stringify({
      format: 'syntara-native-archive',
      version: 1,
      source: { kind: 'indexeddb' },
      courses: [{ id: courseId, name: 'Fixture' }],
      problems,
    }),
  );
}

test('browser archives retain only valid printed labels, totals and aligned part marks', () => {
  const [legacy, imported] = archive(problem, {
    ...problem,
    ...paper,
    sourceQuestion: 'Q3.10',
    sourceMeta: { notes: 'PRIVATE' },
  }).problems;
  assert.deepEqual(imported, { ...legacy, ...paper });
  for (const sourcePartMarks of [[7.5], [2, 5.5, 1], [2, 3], [-1, 8.5], [2, '5.5']]) {
    assert.deepEqual(archive({ ...problem, ...paper, sourcePartMarks }).problems[0], {
      ...legacy,
      sourceQuestion: '3.10',
      sourceMarks: 7.5,
    });
  }
  assert.deepEqual(
    archive({
      ...problem,
      ...paper,
      sourceQuestion: 'PRIVATE',
      sourceMarks: 0,
      sourceMeta: { topLevelLabel: '9', marks: 7.5, notes: 'PRIVATE' },
    }).problems[0],
    legacy,
  );
});

// Exercise the production SQL and migrations with only the Tauri driver replaced.
function sqliteFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'syntara-paper-'));
  const file = join(dir, 'local.db');
  let db = new DatabaseSync(file);
  t.after(() => {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const migrations = new URL('../../apps/native/src-tauri/migrations/', import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((s) => s.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  function parameters(values) {
    return Object.fromEntries(values.map((value, index) => ['$' + (index + 1), value]));
  }
  function repository() {
    const repo = new SqliteLocalRepository();
    repo.connection = {
      async execute(sql, values = []) {
        const statement = db.prepare(sql);
        const result = values.length ? statement.run(parameters(values)) : statement.run();
        return { rowsAffected: result.changes, lastInsertId: result.lastInsertRowid };
      },
      async select(sql, values = []) {
        const statement = db.prepare(sql);
        return values.length ? statement.all(parameters(values)) : statement.all();
      },
    };
    return repo;
  }
  return {
    repo: repository(),
    reopen() {
      db.close();
      db = new DatabaseSync(file);
      return repository();
    },
    row(id) {
      return db.prepare('SELECT * FROM problems WHERE id = ?').get(id);
    },
  };
}

test('SQLite preserves order and marks after a restart without modifying public content or legacy grading', async (t) => {
  const fixture = sqliteFixture(t);
  const input = archive({ ...problem, ...paper }, { ...problem, id: 'legacy' });
  const [expected, legacy] = structuredClone(input.problems);
  input.problems[0].sourceMeta = { notes: 'PRIVATE' };
  input.problems[0].grading.__syntaraPaperV1 = { sourceQuestion: '99', privateNotes: 'PRIVATE' };
  await fixture.repo.importArchive(input);
  const repo = fixture.reopen();
  const raw = fixture.row(problem.id);
  assert.doesNotMatch(JSON.stringify(raw), /PRIVATE/);
  assert.deepEqual(JSON.parse(raw.public_content_json), problem.publicContent);
  assert.equal(JSON.parse(raw.grading_json).type, problem.grading.type);
  assert.deepEqual(JSON.parse(fixture.row('legacy').grading_json), problem.grading);
  assert.deepEqual((await repo.loadProblemDocument(problem.id)).problem, expected);
  assert.deepEqual((await repo.loadProblemDocument('legacy')).problem, legacy);
  const workspace = await repo.loadCourseWorkspace(courseId);
  const row = workspace.problems.find((item) => item.id === problem.id);
  assert.deepEqual(row, expected);
  assert.deepEqual(archive(row).problems[0], expected);
});

function offlineSync(getNativeProblems) {
  const source = readFileSync(
    new URL('../../apps/native/src/data/problem-sync.ts', import.meta.url),
    'utf8',
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const state = new Map([
    [
      'syntara.problem-sync.v3:' + courseId,
      JSON.stringify({ since: 201, problemIds: [problem.id] }),
    ],
  ]);
  const localStorage = {
    getItem: (key) => state.get(key),
    setItem: (key, value) => state.set(key, value),
  };
  const mocks = {
    './archive': archiveModule,
    './platform-api-client': { getNativeProblems },
    './problem-bank-round': { bankResetTimes: () => ({}) },
    './browser-runtime': { accountStorageKey: (key) => key },
    './chat-sync': { isPlatformCourse: async () => true },
    '../lib/course-layers': { saveProblemLayers() {} },
    '../lib/single-flight': { singleFlight },
    '../../../../lib/problem-bank/photo-answer': {},
  };
  const exports = {};
  new Function('require', 'exports', 'window', code)((id) => mocks[id], exports, { localStorage });
  return exports.syncCourseProblems;
}

test('incremental sync detects same-timestamp mark changes and clears stale fields without a full refresh', async (t) => {
  const fixture = sqliteFixture(t);
  const input = archive(problem);
  const [legacy] = input.problems;
  await fixture.repo.importArchive(input);
  let remote;
  let serverTime = 201;
  const sync = offlineSync(async (id, since) => {
    assert.equal(id, courseId);
    assert.equal(since, serverTime);
    return {
      serverTime: ++serverTime,
      complete: true,
      problemIds: [problem.id],
      problems: [structuredClone(remote)],
      progress: [],
    };
  });
  for (const [fields, changed] of [
    [paper, true],
    [paper, false],
    [{ ...paper, sourcePartMarks: [3, 4.5] }, true],
    [{ sourceQuestion: '3.10', sourceMarks: 7.5 }, true],
    [{ sourceQuestion: '3.10', sourceMarks: 8 }, true],
    [{ sourceQuestion: '4', sourceMarks: 8 }, true],
    [{ sourceQuestion: '4' }, true],
    [{ sourceMarks: 8 }, true],
    [{}, true],
    [{}, false],
  ]) {
    remote = { ...legacy, ...fields };
    assert.equal(await sync(fixture.repo, courseId), changed);
    assert.deepEqual((await fixture.repo.loadProblemDocument(problem.id)).problem, remote);
  }
  assert.deepEqual((await fixture.reopen().loadProblemDocument(problem.id)).problem, legacy);
});
