import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const { readWorkspaceFiles, writeWorkspaceFile, WorkspaceApiError, authorizeChatVideo } =
  await jiti.import('../../lib/server/native-workspace-files.ts');

// Exercise the real course access repository against disposable fixtures. No real users or DB.
function fixture() {
  const rows = [];
  const matches = (row, where) =>
    Object.entries(where).every(([key, value]) =>
      key === 'OR' ? value.some((clause) => matches(row, clause)) : row[key] === value,
    );
  const selectRow = (row, select) =>
    row && Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]));
  const db = {
    user: {
      findUnique({ where: { id } }) {
        const role =
          id === 'admin'
            ? 'ADMIN'
            : id === 'ta'
              ? 'TEACHING_ASSISTANT'
              : ['teacher', 'claimed', 'manager', 'other-teacher'].includes(id)
                ? 'TEACHER'
                : 'USER';
        return { isActive: id !== 'inactive', role };
      },
    },
    course: {
      findUnique({ where: { id }, select }) {
        if (!['course', 'second'].includes(id)) return null;
        const userId = select.managers?.where.userId;
        return {
          id,
          ownerId: 'teacher',
          claimedTeacherId: 'claimed',
          claimedTeacher: { isActive: true },
          externalBinding: null,
          managers: userId === 'manager' ? [{ userId }] : [],
          teachingAssistants: userId === 'ta' ? [{ userId }] : [],
        };
      },
    },
    $queryRaw(_strings, userId) {
      return ['alice', 'bob', 'inactive'].includes(userId) ? [{ id: 'enrollment' }] : [];
    },
    coursePurchase: { findFirst: () => null },
    nativeWorkspaceFile: {
      findMany({ where, select }) {
        return rows.filter((r) => matches(r, where)).map((r) => selectRow(r, select));
      },
      findUnique({ where, select }) {
        return selectRow(
          rows.find((r) => matches(r, where)),
          select,
        );
      },
      create({ data, select }) {
        if (rows.some((r) => r.key === data.key))
          throw Object.assign(new Error('duplicate'), { code: 'P2002' });
        const row = { ...data, revision: 1, updatedAt: new Date() };
        rows.push(row);
        return selectRow(row, select);
      },
      updateManyAndReturn({ where, data, select }) {
        const row = rows.find((r) => matches(r, where));
        if (!row) return [];
        Object.assign(row, {
          ...data,
          revision: row.revision + data.revision.increment,
          updatedAt: new Date(),
        });
        return [selectRow(row, select)];
      },
    },
  };
  return {
    read: (accountId, params = {}) =>
      readWorkspaceFiles(db, accountId, { accountId, courseId: 'course', ...params }),
    write: (accountId, params) =>
      writeWorkspaceFile(db, accountId, {
        accountId,
        courseId: 'course',
        expectedRevision: 0,
        ...params,
      }),
    db,
  };
}

const rejected = (op, status) =>
  assert.rejects(op, (e) => e instanceof WorkspaceApiError && e.status === status);
const bytes = Buffer.from([0, 2, 255, 1]);
const dataBase64 = bytes.toString('base64');
const file = { bucket: 'file', id: 'test' };
const metadata = {
  name: '作业.docx',
  savedAt: 42,
  kind: 'doc',
  folder: '笔记',
  byteLength: bytes.length,
};
const note = { ...file, metadata, dataBase64 };
const shared = { bucket: 'handout', id: 'handout:one' };
const handout = {
  ...shared,
  metadata: { ...metadata, folder: '讲义', localHandout: true, sharedHandout: true },
  dataBase64,
};

test('private files are isolated by course and authenticated account, including from admins', async () => {
  const { read, write } = fixture();
  await write('alice', note);
  for (const id of ['teacher', 'admin', 'bob']) {
    assert.deepEqual((await read(id)).items, []);
    await rejected(read(id, file), 404);
    await rejected(write(id, { ...file, expectedRevision: 1, deleted: true }), 409);
  }
  await rejected(read('alice', { ...file, courseId: 'second' }), 404);
  await rejected(read('bob', { accountId: 'alice' }), 403);
  await rejected(write('alice', { ...note, accountId: 'bob' }), 403);
  for (const id of ['inactive', 'other-teacher', 'stranger']) {
    await rejected(read(id), 403);
    await rejected(write(id, note), 403);
  }
  await rejected(read('admin', { courseId: 'missing' }), 403);
  await write('bob', note);
  const { items } = await read('alice');
  assert.equal(items.length, 1);
  for (const field of ['ownerId', 'key', 'data', 'dataBase64']) assert.ok(!(field in items[0]));
  assert.equal(items[0].sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal((await read('alice', file)).dataBase64, dataBase64);
});

test('only course teachers and admins can publish, edit or delete shared handouts', async () => {
  const { read, write } = fixture();
  let revision = 0;
  for (const id of ['teacher', 'claimed', 'manager', 'admin']) {
    assert.equal((await read(id)).canManageHandouts, true);
    const { item } = await write(id, { ...handout, expectedRevision: revision });
    assert.equal(item.revision, ++revision);
  }
  for (const id of ['alice', 'ta']) {
    const list = await read(id);
    assert.equal(list.canManageHandouts, false);
    assert.deepEqual(
      list.items.map((f) => f.id),
      [shared.id],
    );
    assert.equal((await read(id, shared)).dataBase64, dataBase64);
    await rejected(write(id, handout), 403);
    await rejected(write(id, { ...handout, expectedRevision: revision }), 403);
    await rejected(write(id, { ...shared, expectedRevision: revision, deleted: true }), 403);
  }
  await rejected(write('alice', { ...handout, bucket: 'file' }), 400);
  await rejected(write('alice', { ...handout, ...file }), 400);
  await rejected(write('teacher', { ...handout, id: 'unprefixed' }), 400);
  await write('alice', { ...note, metadata: { ...metadata, folder: '讲义', localHandout: true } });
  assert.equal((await read('bob')).items.length, 1);
  await write('admin', { ...shared, expectedRevision: revision, deleted: true });
  await rejected(read('alice', shared), 404);
});

test('stale writes, stale deletes and offline resurrection fail, outages never return an empty list', async () => {
  const { read, write, db } = fixture();
  await write('alice', note);
  const update = { ...note, expectedRevision: 1, metadata: { ...metadata, name: '改名.docx' } };
  await write('alice', update);
  await rejected(write('alice', update), 409);
  await rejected(write('alice', { ...file, expectedRevision: 1, deleted: true }), 409);
  assert.equal((await read('alice', file)).item.metadata.name, '改名.docx');
  await write('alice', { ...file, expectedRevision: 2, deleted: true });
  const [deleted] = (await read('alice')).items;
  assert.equal(deleted.deleted, true);
  assert.deepEqual(deleted.metadata, {});
  await rejected(write('alice', note), 409);
  await rejected(write('alice', { ...note, expectedRevision: deleted.revision }), 409);
  db.nativeWorkspaceFile.findMany = () => {
    throw Error('offline');
  };
  await assert.rejects(read('alice'), /offline/);
});

test('folders, uploaded originals, practice and lecture bytes survive chat unlink', async () => {
  const { read, write } = fixture();
  await write('alice', {
    bucket: 'folder',
    id: 'local:one',
    metadata: { name: '章节', parent: '笔记' },
    dataBase64: '',
  });
  await write('alice', { ...note, metadata: { ...metadata, kind: 'ink', folder: 'local:one' } });
  for (const kind of ['practice', 'lecture', 'pdf']) {
    const ref = { bucket: 'chat', id: kind };
    const meta = {
      name: '课堂',
      savedAt: 7,
      kind,
      conversations: ['old'],
      ...(kind === 'lecture'
        ? { deckId: 'deck1' }
        : { mimeType: kind === 'pdf' ? 'application/pdf' : 'application/json' }),
    };
    const body = { ...ref, metadata: meta, dataBase64 };
    await write('alice', body);
    await write('alice', {
      ...body,
      expectedRevision: 1,
      metadata: { ...meta, conversations: [] },
    });
    const stored = await read('alice', ref);
    assert.equal(stored.dataBase64, dataBase64);
    assert.deepEqual(stored.item.metadata.conversations, []);
  }
  assert.equal((await read('alice')).items.length, 5);
});

test('reject bad payloads without creating records', async () => {
  const { read, write } = fixture();
  for (const change of [
    { dataBase64: '!' },
    { dataBase64: '' },
    { expectedRevision: -1 },
    { metadata: { ...metadata, byteLength: 1 } },
    { metadata: { ...metadata, scope: 'bob' } },
    {
      bucket: 'folder',
      id: 'local:one',
      metadata: { name: 'bad', parent: 'local:one' },
      dataBase64: '',
    },
    { deleted: true },
  ])
    await rejected(write('alice', { ...note, ...change }), 400);
  await rejected(read('alice', { bucket: 'chat' }), 400);
  assert.deepEqual((await read('alice')).items, []);
});

test('general chat only allows personal attachments and never shares course listings', async () => {
  const { read, write } = fixture();
  const general = { courseId: '__general_chat__' };
  const ref = { bucket: 'chat', id: 'same-id' };
  const upload = {
    ...ref,
    metadata: {
      kind: 'pdf',
      name: 'general.pdf',
      mimeType: 'application/pdf',
      conversations: ['one'],
      savedAt: 1,
    },
    dataBase64,
  };
  await write('alice', { ...upload, ...general });
  const listing = await read('alice', general);
  assert.equal(listing.canManageHandouts, false);
  assert.deepEqual(
    listing.items.map((item) => item.id),
    [ref.id],
  );
  assert.deepEqual((await read('alice')).items, []);
  await rejected(read('alice', ref), 404);
  for (const user of ['bob', 'admin', 'teacher']) {
    assert.deepEqual((await read(user, general)).items, []);
    await rejected(read(user, { ...general, ...ref }), 404);
    await rejected(write(user, { ...handout, ...general }), 403);
    await rejected(write(user, { ...note, ...general }), 403);
    await rejected(read(user, { ...general, bucket: 'folder', id: 'local:one' }), 403);
  }
  await rejected(read('inactive', general), 403);
  await rejected(read('alice', { ...general, accountId: 'bob' }), 403);
  await write('stranger', { ...upload, ...general });
  await write('alice', { ...upload, dataBase64: 'QQ==' });
  assert.equal((await read('alice', { ...ref, ...general })).dataBase64, dataBase64);
  await write('alice', { ...general, ...ref, expectedRevision: 1, deleted: true });
  assert.equal((await read('alice', ref)).dataBase64, 'QQ==');
  assert.equal((await read('stranger', { ...ref, ...general })).dataBase64, dataBase64);
});

test('course chat videos allow enrolled readers without granting publishing rights', async () => {
  const { db } = fixture();
  const grant = (user, overrides = {}) =>
    authorizeChatVideo(db, user, {
      accountId: user,
      courseId: 'course',
      action: 'chatVideo',
      question: 'Q',
      reply: 'A',
      ...overrides,
    });
  assert.deepEqual(await grant('alice'), {
    courseId: 'course',
    input: { question: 'Q', reply: 'A' },
  });
  for (const user of ['inactive', 'unknown']) await rejected(grant(user), 403);
  await rejected(grant('alice', { accountId: 'teacher' }), 403);
  const general = { courseId: '__general_chat__' };
  assert.deepEqual(await grant('unknown', general), {
    courseId: null,
    input: { question: 'Q', reply: 'A' },
  });
  await rejected(grant('inactive', general), 403);
  await rejected(grant('alice', { ...general, accountId: 'bob' }), 403);
  assert.equal((await grant('alice', { mode: 'motion' })).input.mode, 'motion');
  await rejected(grant('alice', { mode: 'script' }), 400);
  await rejected(grant('alice', { mode: 'motion', program: 'external' }), 400);
  await rejected(grant('alice', { dataBase64: 'hidden' }), 400);
  await rejected(grant('alice', { reply: 'a'.repeat(20001) }), 400);
});
