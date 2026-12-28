// Opt-in. Only a fresh PostgreSQL cluster on a local socket, with pgvector.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createJiti } from 'jiti';
import { temporaryWorkspacePostgres } from './temporary-workspace-postgres.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

test(
  'store batches only public handouts, with active external students and no private materials',
  {
    skip: process.env.SYNTARA_TEST_STORE_POSTGRES !== '1',
  },
  async (t) => {
    let db;
    const { sql, datasourceUrl } = temporaryWorkspacePostgres(t, () => db?.$disconnect());
    sql('-c', 'CREATE EXTENSION vector');
    execFileSync(root + 'node_modules/.bin/prisma', ['db', 'push', '--skip-generate'], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: datasourceUrl, CHECKPOINT_DISABLE: '1' },
      stdio: 'pipe',
    });
    const { PrismaClient } = await import('@prisma/client');
    db = new PrismaClient({ datasourceUrl, log: [{ emit: 'event', level: 'query' }] });
    const queries = [];
    db.$on('query', (e) => queries.push(e.query));
    const jiti = createJiti(import.meta.url, { alias: { '@': root } });
    const { listNativeStoreCourses, getNativeStoreCourseDetail } = jiti(
      '../../lib/server/native-store.ts',
    );
    const { findPublicStoreCourseDetail } = jiti(
      '../../lib/server/repositories/store-repository.ts',
    );
    const { writeWorkspaceFile } = jiti('../../lib/server/native-workspace-files.ts');
    await db.user.createMany({
      data: [
        { id: 'teacher', role: 'TEACHER' },
        { id: 'student', role: 'USER' },
        { id: 'other', role: 'TEACHER' },
      ],
    });
    const courseId = 'course';
    await db.course.createMany({
      data: [courseId, 'unlisted', 'external', 'other'].map((id) => ({
        id,
        name: id,
        ownerId: id === 'other' ? 'other' : 'teacher',
        tags: [],
        teacherHandoutsVisible: true,
        listedInCourseStore: id !== 'unlisted',
        sceneCount: 100,
        notebookCount: 100,
      })),
    });
    await db.courseEnrollment.createMany({
      data: [courseId, 'external'].map((courseId) => ({ courseId, userId: 'student' })),
    });
    await db.externalCourseBinding.create({
      data: {
        id: 'external',
        courseId: 'external',
        externalCourseId: 'course',
        provider: 'qa',
        activatedById: 'teacher',
        externalCourseName: 'External',
        memberships: { create: { userId: 'student', role: 'STUDENT', active: false } },
      },
    });
    for (const id of [
      'live',
      'removed',
      'teacher-only',
      'empty',
      'empty-section',
      'deleted',
      'student',
      'other',
      'elsewhere',
      'cover',
    ]) {
      const empty = id === 'empty';
      await db.notebook.create({
        data: {
          id,
          name: id,
          courseId: id === 'elsewhere' ? 'other' : courseId,
          ownerId: ['student', 'other'].includes(id) ? id : 'teacher',
          notebookKind: 'markdown',
          tags: id === 'cover' ? ['封面占位'] : [],
          sectionCount: 1,
          removedAt: id === 'deleted' ? new Date() : null,
          ...(empty
            ? {}
            : {
                markdownSections: {
                  create: {
                    title: 'Section',
                    order: 0,
                    markdown: id === 'empty-section' ? '' : 'Text',
                  },
                },
              }),
        },
      });
    }
    const write = (body) =>
      writeWorkspaceFile(db, 'teacher', {
        accountId: 'teacher',
        courseId,
        expectedRevision: 0,
        ...body,
      });
    await write({
      action: 'handoutDirectory',
      entries: [
        { id: 'removed', source: 'removed', name: 'Old', folder: 'removed' },
        { id: 'teacher-only', source: 'teacher-only', name: 'Secret', folder: '老师讲义' },
        { id: 'live', source: 'live', name: 'Lecture 1', folder: '学生讲义' },
        { id: 'copy:2', source: 'live', name: 'Lecture 2', folder: '学生讲义' },
        { id: 'copy:3', source: 'elsewhere', name: 'Invalid', folder: '学生讲义' },
      ],
    });
    for (const kind of ['public', 'teacher', 'draft', 'deleted', 'private']) {
      const personal = kind === 'private';
      const address = {
        bucket: personal ? 'file' : 'handout',
        id: personal ? 'personal' : 'handout:' + kind,
      };
      await write({
        ...address,
        metadata: {
          name: kind === 'public' ? 'Lecture 3.docx' : kind + '.docx',
          savedAt: 1,
          kind: 'doc',
          ...(personal
            ? { folder: '笔记' }
            : { folder: '讲义', localHandout: true, sharedHandout: true }),
        },
        ...(['public', 'deleted'].includes(kind)
          ? { destination: 'student' }
          : kind === 'teacher'
            ? { destination: 'teacher' }
            : {}),
        dataBase64: 'YQ==',
      });
      if (kind === 'deleted') await write({ ...address, expectedRevision: 1, deleted: true });
    }
    const listing = async () => listNativeStoreCourses(db, 'student');
    await listing(); // Initialize the built-in tutorial before measuring the catalogue.
    queries.length = 0;
    const courses = await listing();
    assert.equal(queries.filter((q) => q.includes('FROM "NativeWorkspaceFile"')).length, 1);
    assert.equal(queries.filter((q) => q.includes('FROM "public"."Notebook"')).length, 1);
    assert.equal(courses.find((c) => c.id === courseId).notebookCount, 3);
    assert.equal(courses.find((c) => c.id === courseId).joined, true);
    assert.equal(courses.find((c) => c.id === 'external').joined, false);
    assert.equal(courses.find((c) => c.id === 'other').notebookCount, 0);
    assert.equal(
      courses.some((c) => c.id === 'unlisted'),
      false,
    );
    await db.externalCourseMembership.updateMany({
      where: { bindingId: 'external' },
      data: { active: true },
    });
    assert.equal((await listing()).find((c) => c.id === 'external').joined, true);
    for (const reader of [getNativeStoreCourseDetail, findPublicStoreCourseDetail]) {
      assert.equal(await reader(db, 'student', 'unlisted'), null);
      const detail = await reader(db, 'student', courseId);
      assert.equal(detail.sceneCount, 0);
      assert.equal(detail.notebookCount, 3);
      assert.deepEqual(
        detail.notebooks.map((n) => n.name),
        ['Lecture 1', 'Lecture 2', 'Lecture 3.docx'],
      );
      for (const chapter of detail.notebooks) {
        for (const key of ['ownerId', 'metadata', 'data', 'entries', 'activities'])
          assert.ok(!(key in chapter));
      }
    }
  },
);
