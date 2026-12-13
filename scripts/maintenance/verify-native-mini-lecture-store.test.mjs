import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { generateStoredNativeMiniLecture, loadNativeMiniLectureManifest } = await jiti.import(
  '../../features/native-api/server/mini-lecture-store.ts',
);
const { JobConflictError } = await jiti.import('../../features/background-jobs/server/store.ts');

const input = {
  idempotencyKey: 'lecture-1',
  course: { id: 'course', name: 'Algorithms' },
  answer: { id: 'message', text: 'Selection sort' },
  message: 'How?',
};
const manifest = {
  lectureId: 'deck',
  title: 'Sorting',
  pages: [{ image: { base64: 'aW1hZ2U=' }, actions: [{ audio: { base64: 'YXVkaW8=' } }] }],
};
const generate = async () => ({ manifest, replayed: false });

// A new client over the same persisted rows has no generator or replay cache.
function database(rows, owner = 'alice') {
  return {
    course: {
      findUnique: async ({ where }) =>
        where.id === 'course'
          ? { id: 'course', ownerId: owner, managers: [], teachingAssistants: [] }
          : null,
    },
    $queryRaw: async () => [],
    coursePurchase: { findFirst: async () => null },
    backgroundJob: {
      findUnique: async ({ where: { ownerId_dedupeKey: key } }) =>
        rows.find((row) => row.ownerId === key.ownerId && row.dedupeKey === key.dedupeKey),
      createMany: async ({ data: [row] }) => {
        if (rows.some((item) => item.id === row.id)) return { count: 0 };
        rows.push(structuredClone(row));
        return { count: 1 };
      },
      findFirst: async ({ where }) =>
        rows.find(
          (row) =>
            where.id.in.includes(row.id) &&
            where.ownerId === row.ownerId &&
            where.kind === row.kind &&
            where.status === row.status,
        ),
    },
  };
}

test('restore full image/audio by local deck and course job ID, replay without generation', async () => {
  const rows = [];
  await generateStoredNativeMiniLecture(database(rows), 'alice', input, generate);
  const restored = database(rows);
  assert.equal(rows[0].payload.input.answer.id, 'message');
  assert.equal(rows[0].payload.lectureSummary.title, manifest.title);
  for (const id of [rows[0].id, manifest.lectureId]) {
    assert.deepEqual(await loadNativeMiniLectureManifest(restored, 'alice', id), manifest);
  }
  assert.deepEqual(await generateStoredNativeMiniLecture(restored, 'alice', input, assert.fail), {
    manifest,
    replayed: true,
  });
  await assert.rejects(
    generateStoredNativeMiniLecture(
      restored,
      'alice',
      {
        ...input,
        message: 'different',
      },
      assert.fail,
    ),
    JobConflictError,
  );
  assert.equal(rows.length, 1);
});

test('deny another account even if enrolled, and block revoked access before replay or reading', async () => {
  const rows = [];
  await generateStoredNativeMiniLecture(database(rows), 'alice', input, generate);
  const revoked = database(rows, 'bob');
  assert.equal(await loadNativeMiniLectureManifest(revoked, 'bob', rows[0].id), null);
  assert.equal(await loadNativeMiniLectureManifest(revoked, 'alice', manifest.lectureId), null);
  assert.equal(await generateStoredNativeMiniLecture(revoked, 'alice', input, assert.fail), null);
});

test('device-only courses stay account private and cannot report success on storage failure', async () => {
  const rows = [];
  const db = database(rows);
  const local = { ...input, course: { id: 'local', name: 'Local' } };
  await generateStoredNativeMiniLecture(db, 'alice', local, generate);
  assert.equal(rows[0].courseId, null);
  assert.deepEqual(await loadNativeMiniLectureManifest(db, 'alice', 'deck'), manifest);
  assert.equal(await loadNativeMiniLectureManifest(db, 'bob', 'deck'), null);
  db.backgroundJob.createMany = async () => {
    throw new Error('offline');
  };
  await assert.rejects(generateStoredNativeMiniLecture(db, 'bob', local, generate), /offline/);
});
