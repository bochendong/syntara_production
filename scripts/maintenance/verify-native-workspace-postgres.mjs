// Run as a standalone script. Requires local PostgreSQL tools, pgvector and a generated Prisma client.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { temporaryWorkspacePostgres } from './temporary-workspace-postgres.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { NextRequest } = createRequire(import.meta.url)('next/server');

test('workspace route checks bearer identity, personal ownership, course grants and revocation against PostgreSQL', async (t) => {
  let db;
  const { sql, datasourceUrl } = temporaryWorkspacePostgres(t, () => db?.$disconnect());
  sql('-c', 'CREATE EXTENSION vector');
  process.env.DATABASE_URL = datasourceUrl;
  process.env.SYNTARA_NATIVE_API_AUTH_MODE = 'bearer';
  process.env.SYNTARA_NATIVE_ACCESS_POLICY = '';
  process.env.SYNTARA_PUBLIC_API_KEY = '';
  const roles = {
    teacher: 'TEACHER',
    claimed: 'TEACHER',
    assistant: 'TEACHING_ASSISTANT',
    student: 'USER',
    admin: 'ADMIN',
    inactive: 'USER',
    manager: 'TEACHER',
    visitor: 'USER',
    buyer: 'USER',
  };
  const tokens = Object.fromEntries(Object.keys(roles).map((id) => [id, randomUUID()]));
  process.env.SYNTARA_PUBLIC_API_KEYS = JSON.stringify(
    Object.entries(tokens).map(([userId, token]) => ({ userId, token })),
  );
  process.env.CHECKPOINT_DISABLE = '1';
  execFileSync(
    root + 'node_modules/.bin/prisma',
    ['db', 'push', '--skip-generate', '--schema', root + 'prisma/schema.prisma'],
    { cwd: root, stdio: 'pipe' },
  );
  const jiti = createJiti(import.meta.url, { alias: { '@': root } });
  const { getOptionalPrisma } = await jiti.import(root + 'lib/server/prisma-safe.ts');
  db = getOptionalPrisma();
  const handlers = await jiti.import(root + 'app/api/native/v1/workspace-files/route.ts');
  await db.user.createMany({
    data: Object.entries(roles).map(([id, role]) => ({ id, role, isActive: id !== 'inactive' })),
  });
  const courseId = 'course';
  await db.course.create({
    data: {
      id: courseId,
      ownerId: 'teacher',
      claimedTeacherId: 'claimed',
      tags: [],
      name: 'Course',
    },
  });
  await db.courseManager.create({ data: { courseId, userId: 'manager', assignedById: 'teacher' } });
  await db.courseTeachingAssistant.create({ data: { courseId, userId: 'assistant' } });
  await db.courseEnrollment.createMany({
    data: ['student', 'inactive'].map((userId) => ({ userId, courseId })),
  });

  await db.course.create({
    data: { id: 'legacy', ownerId: 'buyer', name: 'Old purchase', tags: [] },
  });
  await db.coursePurchase.create({
    data: { buyerId: 'buyer', sourceCourseId: courseId, clonedCourseId: 'legacy' },
  });
  let count = 0;
  async function invoke(user, method, delta, status = 200) {
    const params = { accountId: user, courseId, ...delta };
    const url =
      'http://localhost/api/native/v1/workspace-files' +
      (method === 'GET' ? '?' + new URLSearchParams(params) : '');
    const request = new NextRequest(url, {
      headers: tokens[user] ? { authorization: 'Bearer ' + tokens[user] } : {},
      ...(method === 'GET' ? {} : { method: 'POST', body: JSON.stringify(params) }),
    });
    const result = await handlers[method](request);
    const json = await result.json();
    assert.equal(
      result.status,
      status,
      [
        user,
        request.method,
        delta?.action || delta?.bucket || 'list',
        result.status,
        json.error?.code,
      ].join(' '),
    );
    assert.equal(json.success, status === 200);
    count++;
    return json.data;
  }

  // Authentication and the role returned to the directory UI.
  await invoke('none', 'GET', {}, 401);
  process.env.SYNTARA_NATIVE_API_AUTH_MODE = 'shared-test';
  await invoke('student', 'GET', {}, 403);
  process.env.SYNTARA_NATIVE_API_AUTH_MODE = 'bearer';
  for (const user of ['visitor', 'inactive']) await invoke(user, 'GET', {}, 403);
  for (const user of ['teacher', 'claimed', 'admin', 'manager', 'assistant', 'student', 'buyer'])
    assert.equal(
      (await invoke(user, 'GET', {})).canManageHandouts,
      ['teacher', 'claimed'].includes(user),
    );

  const { requireCourseMaterialWriter } = await jiti.import(
    root + 'lib/server/course-admissions.ts',
  );
  const { requireProblemDraftTeacher } = await jiti.import(
    root + 'lib/server/course-content-drafts.ts',
  );
  for (const check of [requireCourseMaterialWriter, requireProblemDraftTeacher]) {
    for (const id of ['teacher', 'claimed']) await check(db, id, courseId);
    for (const id of ['admin', 'manager', 'assistant', 'student', 'buyer', 'inactive', 'visitor'])
      await assert.rejects(check(db, id, courseId), (error) => error.status === 403);
  }
  for (const ownerId of ['student', 'assistant']) {
    const id = 'personal-' + ownerId;
    await db.course.create({ data: { id, ownerId, tags: [], name: 'Personal' } });
    await requireProblemDraftTeacher(db, ownerId, id);
    assert.equal((await invoke(ownerId, 'GET', { courseId: id })).canEditMaterials, true);
  }

  // Private notebook previews reuse course access, including after revocation.
  const notebook = { action: 'inkLive', note: 'qa-ink' };
  const join = { ...notebook, op: 'join', name: 'Pad' };
  for (const user of ['visitor', 'inactive']) await invoke(user, 'POST', join, 403);
  await invoke('admin', 'POST', { ...join, accountId: 'student' }, 403);
  const { device, others } = await invoke('student', 'POST', join);
  assert.ok(device);
  assert.deepEqual(others, []);
  const leave = { ...notebook, op: 'leave', device };
  assert.deepEqual(await invoke('teacher', 'POST', leave), { gone: true });
  assert.deepEqual(await invoke('student', 'POST', leave), {});

  // Personal documents stay private, even from course and platform administrators.
  const address = { id: 'qa', bucket: 'file' };
  const metadata = { name: 'qa.txt', kind: 'text', byteLength: 1, savedAt: 42, folder: '笔记' };
  const file = { ...address, expectedRevision: 0, metadata, dataBase64: 'YQ==' };
  await invoke('student', 'POST', file);
  await invoke('student', 'POST', { ...file, expectedRevision: 1 });
  await invoke('student', 'POST', { ...file, expectedRevision: 1 }, 409);
  await invoke('teacher', 'GET', address, 404);
  await invoke('admin', 'GET', address, 404);
  await invoke('teacher', 'GET', { ...address, accountId: 'student' }, 403);
  assert.equal((await invoke('student', 'GET', address)).dataBase64, 'YQ==');

  // Opening the teacher folder never publishes a draft.
  const dest = { id: 'handout:one', bucket: 'handout' };
  const handout = {
    ...file,
    ...dest,
    metadata: { ...metadata, folder: '讲义', sharedHandout: true, localHandout: true },
  };
  const toggle = { action: 'setTeacherHandoutsVisible', visible: true };
  for (const user of ['assistant', 'student', 'buyer', 'manager', 'admin']) {
    await invoke(user, 'POST', handout, 403);
    await invoke(user, 'POST', toggle, 403);
  }
  await invoke('teacher', 'POST', handout);
  await invoke('claimed', 'POST', toggle);
  await invoke('student', 'GET', dest, 404);
  await invoke('teacher', 'POST', {
    ...dest,
    expectedRevision: 1,
    action: 'publish',
    destination: 'teacher',
  });
  assert.equal((await invoke('student', 'GET', dest)).dataBase64, 'YQ==');
  const problem = await db.notebookProblem.create({
    data: {
      courseId,
      type: 'proof',
      title: 'QA',
      status: 'published',
      order: 1,
      tags: [],
      publicContentJson: {},
      gradingJson: {},
    },
  });
  const ink = { action: 'syncLessonInk', expectedRevision: 0, remove: [], add: [] };
  for (const user of ['student', 'claimed', 'manager', 'buyer']) {
    for (const target of [
      {
        id: dest.id,
        version: metadata.savedAt,
        audience: user === 'claimed' ? 'teacher' : 'student',
      },
      { id: problem.id, version: problem.updatedAt.getTime(), audience: 'bank', resetAt: 0 },
    ]) {
      const stroke = {
        id: randomUUID(),
        anchor: 'page:1',
        tool: 'pen',
        color: '#123abc',
        width: 816,
        height: 1056,
        created: 234.5,
        points: [{ x: 0.45, y: 0.36, pressure: 0.75 }],
      };
      assert.deepEqual(await invoke(user, 'POST', { ...ink, ...target }), { revision: 0 });
      await invoke(user, 'POST', { ...ink, ...target, add: [stroke] });
      assert.deepEqual((await invoke(user, 'POST', { ...ink, ...target })).snapshot.marks, [
        stroke,
      ]);
    }
  }
  await invoke('teacher', 'POST', { ...toggle, visible: false });
  await invoke('student', 'GET', dest, 404);
  assert.deepEqual(
    (await invoke('student', 'GET', {})).items.map((row) => row.id),
    ['qa'],
  );

  // Use the same credentials after revocation. No cached course grant may survive.
  await db.courseEnrollment.deleteMany({ where: { courseId, userId: 'student' } });
  await db.courseTeachingAssistant.updateMany({
    where: { courseId },
    data: { removedAt: new Date() },
  });
  await db.courseManager.deleteMany({ where: { courseId } });
  for (const user of ['student', 'assistant', 'manager']) await invoke(user, 'GET', {}, 403);
  await invoke('student', 'POST', { ...file, expectedRevision: 2 }, 403);
  await invoke('student', 'POST', join, 403);
  await invoke('manager', 'POST', toggle, 403);
  await invoke('student', 'GET', { courseId: '__general_chat__', ...address }, 403);

  t.diagnostic(count + ' workspace requests checked');
});
