import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';
import bank from '../../data/csc148/problem-bank/index.mjs';
import idMap from '../../data/platform-tests/problem-banks/csc148-problem-id-map.json' with { type: 'json' };
import { writeNotebookProblemBank } from './write-notebook-problem-bank.mjs';

test('the local CSC148 bank matches the notebook counts and source order', () => {
  assert.equal(bank.problems.length, bank.stats.total);
  assert.equal(new Set(bank.problems.map((row) => row.id)).size, bank.stats.total);
  const counts = {};
  for (const [index, problem] of bank.problems.entries()) {
    assert.equal(problem.order, index);
    if (problem.notebookTitle) {
      counts[problem.notebookTitle] = (counts[problem.notebookTitle] ?? 0) + 1;
    }
  }
  assert.deepEqual(counts, bank.stats.byNotebook);
});

test('splitting interleaved notebooks preserves question order, metadata and unassigned rows', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'csc148-problem-bank-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = {
    course: 'CSC148',
    stats: { total: 4 },
    problems: ['linked-lists', 'trees', null, 'linked-lists'].map((notebookId, order) => ({
      notebookId,
      order: 1,
      id: `p${order}`,
    })),
  };
  await writeNotebookProblemBank(dir, source);
  const { default: restored } = await import(pathToFileURL(join(dir, 'index.mjs')));
  assert.deepEqual(restored, source);
});

test('the platform CSC148 loader keeps only published IDs in source order and returns fresh data', async () => {
  const jiti = createJiti(import.meta.url, { alias: { '@': join(import.meta.dirname, '../..') } });
  const { loadLocalProblemBank } = await jiti.import(
    '../../features/qa/test-center/server/local-question-rag.ts',
  );
  const platform = await loadLocalProblemBank('CSC148');
  const expected = bank.problems
    .map((problem) => idMap.problemIdsBySourceId[problem.id])
    .filter(Boolean);
  assert.equal(platform.problemCount, expected.length);
  assert.deepEqual(
    platform.problems.map((row) => row.id),
    expected,
  );
  platform.problems[0].title = 'changed in this request';
  const fresh = await loadLocalProblemBank('CSC148');
  assert.notEqual(fresh.problems[0].title, platform.problems[0].title);
});

test('MAT136 keeps questions from different notebooks with the same order in source order', async () => {
  const jiti = createJiti(import.meta.url, { alias: { '@': join(import.meta.dirname, '../..') } });
  const { loadLocalProblemBank } = await jiti.import(
    '../../features/qa/test-center/server/local-question-rag.ts',
  );
  const math = await loadLocalProblemBank('MAT136');
  assert.equal(math.problems.length, math.problemCount);
  assert.equal(math.courseCode, 'MAT136');
  assert.deepEqual(
    math.problems.filter((row) => row.order === 11).map((row) => row.id),
    ['prob-mat136-p1-010-recover-values-left-right-sums', 'cmpwoe8mt000f8onoob5b987p'],
  );
});

test('large notebooks split between questions and oversized inputs leave the last export intact', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'csc148-pages-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const tags = Array.from({ length: 2500 }, (_, i) => `tag-${i}`);
  const source = {
    course: 'CSC148',
    problems: [
      { id: 'a', order: 0, notebookId: 'lists', tags },
      { id: 'b', order: 1, notebookId: 'trees' },
      { id: 'c', order: 2, notebookId: 'lists', tags },
    ],
  };
  await writeNotebookProblemBank(dir, source);
  const files = await readdir(dir);
  assert.deepEqual(files.sort(), [
    'index.mjs',
    'metadata.json',
    'notebook-01-1.json',
    'notebook-01-2.json',
    'notebook-02.json',
  ]);
  for (const name of files) {
    const output = await readFile(join(dir, name), 'utf8');
    assert(output.trimEnd().split('\n').length <= 2_999);
  }

  const bad = structuredClone(source);
  bad.problems[0].title = 'should not be written';
  bad.problems[2].tags = [...tags, ...tags];
  await assert.rejects(writeNotebookProblemBank(dir, bad), /单题 c 超过 2999 行/);
  await assert.rejects(
    writeNotebookProblemBank(dir, { problems: [], tags: [...tags, ...tags] }),
    /题库索引超过 2999 行/,
  );
  const { default: restored } = await import(pathToFileURL(join(dir, 'index.mjs')));
  assert.deepEqual(restored, source);
});
