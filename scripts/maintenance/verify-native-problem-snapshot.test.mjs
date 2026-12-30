import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readProblemSnapshot, writeBundledSnapshot } from './native-problem-snapshot.mjs';

test('native snapshot export preserves course and problem order across pages and standalone files', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'native-snapshot-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'production-problem-bank.v1.json');
  const courses = [
    { id: 'b', courseCode: 'B101', problemCount: 101 },
    { id: 'a', courseCode: 'A101', problemCount: 1 },
  ];
  const snapshot = {
    format: 'syntara-native-problem-snapshot',
    schemaVersion: 1,
    courses,
    problems: courses.flatMap(({ id, problemCount }) =>
      Array.from({ length: problemCount }, (_, i) => ({ id: id + i, courseId: id })),
    ),
  };

  await writeFile(path, JSON.stringify(snapshot));
  assert.deepEqual(await readProblemSnapshot(path), snapshot);
  await writeBundledSnapshot(snapshot, path);
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  assert.deepEqual(manifest.problemFiles, ['b101-01.json', 'b101-02.json', 'a101-01.json']);
  assert.deepEqual(await readProblemSnapshot(path), snapshot);
  const { problems } = await import(join(dir, 'production-problem-bank.v1/problems.ts'));
  assert.deepEqual(problems, snapshot.problems);

  await writeFile(path, JSON.stringify({ ...manifest, problemFiles: ['../other.json'] }));
  await assert.rejects(readProblemSnapshot(path), /题库分片文件名无效/);
});

test('formatted pages stay below 3,000 lines without cutting a question in half', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'native-snapshot-lines-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'production-problem-bank.v1.json');
  const tags = Array.from({ length: 1_500 }, (_, i) => `tag-${i}`);
  const snapshot = {
    format: 'syntara-native-problem-snapshot',
    schemaVersion: 1,
    courses: [{ id: 'a', courseCode: 'A101', problemCount: 2 }],
    problems: ['one', 'two'].map((id) => ({ id, courseId: 'a', tags })),
  };
  await writeBundledSnapshot(snapshot, path);
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  assert.deepEqual(manifest.problemFiles, ['a101-01.json', 'a101-02.json']);
  for (const name of manifest.problemFiles) {
    const source = await readFile(join(dir, 'production-problem-bank.v1', name), 'utf8');
    assert(source.trimEnd().split('\n').length < 3_000);
  }
  assert.deepEqual(await readProblemSnapshot(path), snapshot);

  const oversized = structuredClone(snapshot);
  oversized.problems[1].tags = [...tags, ...tags];
  await assert.rejects(writeBundledSnapshot(oversized, path), /单题 two 超过 2999 行/);
  assert.deepEqual(await readProblemSnapshot(path), snapshot);
});
