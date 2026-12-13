import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createJiti } from 'jiti';
import {
  courseRootFolders,
  isNoteFolder,
  studentFolder,
  uploadDestination,
} from '../../apps/native/src/lib/course-files.ts';

const jiti = createJiti(import.meta.url, {
  alias: { '@': path.resolve(import.meta.dirname, '../..') },
});
const { studentWorkspaceFiles } = jiti('../../lib/server/student-workspace.ts');

test('the student folder needs teaching access, and neither system folder accepts uploads or creation', () => {
  assert.equal(courseRootFolders(false).includes('学生'), false);
  assert.equal(courseRootFolders(true).includes('学生'), true);
  for (const role of [true, false]) assert.ok(courseRootFolders(role).includes('临时文件'));
  for (const name of ['学生', 'students:2026-fall/s1/memories', '临时文件']) {
    assert.equal(studentFolder(name), name !== '临时文件');
    assert.equal(uploadDestination(name), null);
    assert.equal(isNoteFolder(name), false);
  }
});

function fixture() {
  return {
    course: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where.owner, { role: 'TEACHER', isActive: true });
        return where.id === 'course' && where.ownerId === 'teacher'
          ? { organizationId: 'org' }
          : null;
      },
      findUnique: async () => ({
        id: 'course',
        ownerId: 'teacher',
        teachingAssistants: [],
        managers: [],
      }),
    },
    courseEnrollment: {
      findFirst: async ({ where }) => {
        assert.equal(where.courseId, 'course');
        assert.deepEqual(where.source.in, ['store', 'approval']);
        return where.userId === 'student' ? { id: 'enrolled' } : null;
      },
    },
    $queryRaw: async () => [{ id: 'enrolled' }],
  };
}

test('student files require the active teacher owner, an institutional course and a current enrollment', async () => {
  const db = fixture();
  for (const kind of ['problems', 'memories']) {
    for (const [viewer, course, student, status] of [
      ['assistant', 'course', 'student', 403],
      ['teacher', 'other', 'student', 403],
      ['teacher', 'course', 'other', 404],
      ['teacher', 'course', 'teacher', 404],
    ]) {
      await assert.rejects(studentWorkspaceFiles(db, viewer, course, student, kind), { status });
    }
    await assert.rejects(
      studentWorkspaceFiles(
        { ...db, course: { findFirst: async () => ({ organizationId: null }) } },
        'teacher',
        'course',
        'student',
        kind,
      ),
      { status: 403 },
    );
  }
});
test('attempt list counts only the requested student on shared course problems', async () => {
  const db = fixture();
  db.notebookProblem = {
    findMany: async ({ where, select }) => {
      assert.deepEqual(where, {
        courseId: 'course',
        ownerId: null,
        attempts: { some: { userId: 'student' } },
      });
      assert.deepEqual(select._count.select.attempts.where, { userId: 'student' });
      assert.deepEqual(select.attempts.where, { userId: 'student' });
      assert.equal(select.attempts.take, 1);
      return [1, 2].map((n) => ({
        id: n,
        title: 'test',
        _count: { attempts: n },
        attempts: [{ createdAt: new Date(n), status: 'passed' }],
      }));
    },
  };
  const { problems } = await studentWorkspaceFiles(db, 'teacher', 'course', 'student', 'problems');
  assert.deepEqual(
    problems.map((p) => [p.id, p.attemptCount]),
    [
      [2, 2],
      [1, 1],
    ],
  );
});

test('course memories exclude private, unrelated and archived entries, transcripts and hidden references', async () => {
  const db = fixture();
  const base = {
    id: 'ok',
    courseId: 'course',
    scope: 'course',
    targetType: 'course',
    kind: 'learning',
    status: 'active',
    source: 'app',
    notebookId: null,
    conversationId: 'chat',
    question: 'hidden',
    title: 't',
    text: 'summary',
    reason: 'hidden',
    sourceReferences: ['concept:loops', 'conversation:chat', 'problem:p1'],
    createdAt: 1,
    updatedAt: 2,
    confidence: null,
  };
  db.memoryFact = {
    findFirst: async ({ where }) => {
      assert.equal(where.ownerId, 'student');
      assert.equal(where.key, 'course:course');
      return {
        valueJson: {
          memories: [
            base,
            { ...base, id: 'private', scope: 'private' },
            { ...base, id: 'old', status: 'archived' },
            { ...base, id: 'other', courseId: 'other' },
          ],
        },
      };
    },
  };
  db.studyMemory = {
    findMany: async ({ where }) => {
      assert.equal(where.ownerId, 'student');
      assert.equal(where.courseId, 'course');
      assert.equal(where.status, 'active');
      return [];
    },
  };
  const result = await studentWorkspaceFiles(db, 'teacher', 'course', 'student', 'memories');
  assert.deepEqual(result.memories, [
    {
      id: 'ok',
      kind: 'learning',
      title: 't',
      text: 'summary',
      updatedAt: 2,
      sourceReferences: ['concept:loops', 'problem:p1'],
    },
  ]);
});
