import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createJiti } from 'jiti';

const root = path.resolve(import.meta.dirname, '../..');
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const { getNativeStoreCourseDetail, listNativeStoreCourses } = jiti(
  '../../lib/server/native-store.ts',
);
const { findPublicStoreCourseDetail } = jiti('../../lib/server/repositories/store-repository.ts');

function fixture({ listed = true, files = [] } = {}) {
  const courseId = 'institution-course';
  const course = {
    id: courseId,
    ownerId: 'institution-owner',
    name: 'CSC108',
    courseCode: 'CSC108',
    description: null,
    avatarUrl: null,
    organization: { id: 'institution', name: 'Speedup', logoUrl: null, verified: false },
    notebookCount: 19,
    sceneCount: 80,
    publishedProblemCount: 0,
    purpose: 'university',
    university: null,
    tags: [],
    notebooks: [],
    _count: { notebooks: 39 },
    updatedAt: new Date('2026-10-23T12:00:00Z'),
  };
  const notebooks = [
    { id: 'official', ownerId: course.ownerId, courseId, removedAt: null },
    { id: 'viewer-private', ownerId: 'viewer', courseId, removedAt: null },
    { id: 'other-student-private', ownerId: 'other-student', courseId, removedAt: null },
    { id: 'removed-official', ownerId: course.ownerId, courseId, removedAt: new Date() },
  ].map((row) => ({
    ...row,
    name: row.id,
    description: null,
    sceneCount: 0,
    publishedProblemCount: 0,
  }));
  let notebookReads = 0;
  const readNotebooks = async ({ where }) => {
    notebookReads += 1;
    return notebooks.filter((row) => {
      if (where.courseId && row.courseId !== where.courseId) return false;
      if (where.removedAt === null && row.removedAt !== null) return false;
      if (!where.OR.some((pair) => pair.ownerId === row.ownerId && pair.courseId === row.courseId))
        return false;
      return true;
    });
  };
  const db = {
    course: {
      findUnique: async () => ({ tags: ['platform-tutorial-v3'] }),
      findMany: async ({ where }) =>
        listed && (!where.id || where.id === course.id) ? [course] : [],
      findFirst: async () => (listed ? course : null),
    },
    coursePurchase: { findMany: async () => [] },
    courseEnrollment: { groupBy: async () => [], findMany: async () => [] },
    courseJoinApplication: { findMany: async () => [] },
    courseReview: { groupBy: async () => [], findMany: async () => [] },
    notebook: { findMany: readNotebooks },
    $queryRaw: async () => files.map((file) => ({ courseId, ...file })),
  };
  return { db, courseId, notebookReads: () => notebookReads };
}

test('App storefront detail exposes institution notebooks, excluding every student private layer', async () => {
  const { db, courseId } = fixture();
  const detail = await getNativeStoreCourseDetail(db, 'viewer', courseId);
  assert.equal(detail.notebookCount, 1);
  assert.equal(detail.sceneCount, 0);
  assert.deepEqual(
    detail.notebooks.map((row) => row.id),
    ['official'],
  );
});

test('web storefront detail uses the same institution-only notebook boundary', async () => {
  const { db, courseId } = fixture();
  const detail = await findPublicStoreCourseDetail(db, 'viewer', courseId);
  assert.equal(detail.notebookCount, 1);
  assert.equal(detail.sceneCount, 0);
  assert.deepEqual(
    detail.notebooks.map((row) => row.id),
    ['official'],
  );
});

test('unlisted courses do not trigger a notebook detail read', async () => {
  const { db, courseId, notebookReads } = fixture({ listed: false });
  assert.equal(await getNativeStoreCourseDetail(db, 'viewer', courseId), null);
  assert.equal(notebookReads(), 0);
});

test('list and both detail endpoints honor hidden originals, public copies and Word titles', async () => {
  const { db, courseId } = fixture({
    files: [
      {
        bucket: 'handoutDirectory',
        entries: [
          { id: 'official', source: 'official', folder: 'removed', name: '-' },
          { id: 'copy:1', source: 'official', folder: '学生讲义', name: 'Lecture 1' },
          { id: 'copy:2', source: 'official', folder: '老师讲义', name: 'Teacher only' },
          { id: 'copy:3', source: 'official', folder: '草稿', name: 'Draft' },
          { id: 'copy:4', source: 'viewer-private', folder: '学生讲义', name: 'Private copy' },
          { id: 'copy:5', source: 'removed-official', folder: '学生讲义', name: 'Stale copy' },
        ],
      },
      { bucket: 'handout', id: 'handout:2', name: 'Lecture 2.docx' },
    ],
  });
  const [listing] = await listNativeStoreCourses(db, 'viewer');
  assert.equal(listing.notebookCount, 2);
  for (const reader of [getNativeStoreCourseDetail, findPublicStoreCourseDetail]) {
    const detail = await reader(db, 'viewer', courseId);
    assert.equal(detail.notebookCount, listing.notebookCount);
    assert.deepEqual(
      detail.notebooks.map(({ id, name }) => [id, name]),
      [
        ['copy:1', 'Lecture 1'],
        ['handout:2', 'Lecture 2.docx'],
      ],
    );
  }
});

test('both store catalogues order Word and renamed legacy handouts by visible lecture', async () => {
  const { db, courseId } = fixture({
    files: [
      { bucket: 'handout', id: 'handout:10', name: 'MAT102 10_群论.docx' },
      { bucket: 'handout', id: 'handout:extra', name: 'MAT102 补充_集合的基数.docx' },
      { bucket: 'handout', id: 'handout:early', name: 'MAT102 公开课_课程导览.docx' },
      {
        bucket: 'handoutDirectory',
        entries: [
          { id: 'official', source: 'official', folder: '学生讲义', name: 'MAT102 2_命题' },
        ],
      },
    ],
  });
  for (const reader of [getNativeStoreCourseDetail, findPublicStoreCourseDetail]) {
    const detail = await reader(db, 'viewer', courseId);
    assert.deepEqual(
      detail.notebooks.map((row) => row.id),
      ['handout:early', 'official', 'handout:10', 'handout:extra'],
    );
  }
});

test('an empty public directory never falls back to the stored notebook total', async () => {
  for (const entries of [
    [{ id: 'official', source: 'official', folder: '草稿', name: 'Hidden' }],
    { malformed: true },
  ]) {
    const { db, courseId } = fixture({ files: [{ bucket: 'handoutDirectory', entries }] });
    const [listing] = await listNativeStoreCourses(db, 'viewer');
    assert.equal(listing.notebookCount, 0);
    const detail = await getNativeStoreCourseDetail(db, 'viewer', courseId);
    assert.equal(detail.notebookCount, 0);
    assert.deepEqual(detail.notebooks, []);
  }
});
