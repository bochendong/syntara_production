import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { temporaryWorkspacePostgres } from './temporary-workspace-postgres.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const {
  readWorkspaceFiles,
  submitWordChoice,
  writeWorkspaceFile,
  watchWorkspaceInk,
  previewWorkspaceInk,
  WorkspaceApiError,
  authorizeChatVideo,
  authorizeHandoutBatch,
  authorizeSlides,
  authorizePaperProposal,
} = await jiti.import('../../lib/server/native-workspace-files.ts');

// Exercise the real course access repository against disposable fixtures. No real users or DB.
function fixture() {
  const rows = [];
  const visible = new Map();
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
      update({ where: { id }, data }) {
        visible.set(id, data.teacherHandoutsVisible);
        return data;
      },
      findUnique({ where: { id }, select }) {
        if (!['course', 'second'].includes(id)) return null;
        const userId = select.managers?.where.userId;
        return {
          id,
          ownerId: 'teacher',
          teacherHandoutsVisible: visible.get(id) ?? false,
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
        ...(params.action === 'setTeacherHandoutsVisible' ? {} : { expectedRevision: 0 }),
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

test('direct uploads respect the selected folder and require a course manager', async () => {
  const { read, write } = fixture();
  const student = { ...handout, destination: 'student' };
  await rejected(write('alice', student), 403);
  await rejected(write('teacher', { ...note, destination: 'student' }), 400);
  await write('teacher', student);
  assert.equal((await read('alice', shared)).dataBase64, dataBase64);
  await rejected(
    write('teacher', { ...student, expectedRevision: 1, destination: 'teacher' }),
    400,
  );
  const teacher = {
    ...handout,
    id: 'handout:private',
    destination: 'teacher',
    metadata: { ...handout.metadata, teacherHandout: true },
  };
  const result = await write('teacher', teacher);
  assert.equal(result.item.metadata.teacherHandout, true);
  assert.equal(result.item.metadata.draft, undefined);
  await rejected(read('alice', { bucket: 'handout', id: teacher.id }), 404);
  assert.equal((await read('alice')).items.length, 1);
});

test('pasting preserves drafts and renaming cannot move files across handout folders', async () => {
  const { read, write } = fixture();
  await write('teacher', handout);
  const copy = {
    ...shared,
    action: 'transferHandout',
    expectedRevision: 1,
    destination: 'student',
    copyId: 'handout:copy',
    name: '副本.docx',
  };
  await rejected(write('alice', copy), 403);
  await rejected(write('teacher', { ...copy, expectedRevision: 2 }), 409);
  await write('teacher', copy);
  const [published] = (await read('alice')).items;
  assert.equal(published.id, copy.copyId);
  assert.equal(published.metadata.name, copy.name);
  assert.equal(
    (await read('alice', { bucket: 'handout', id: copy.copyId })).dataBase64,
    dataBase64,
  );
  assert.equal((await read('teacher', shared)).item.metadata.draft, true);
  const move = {
    ...shared,
    id: copy.copyId,
    action: 'transferHandout',
    expectedRevision: 1,
    destination: 'teacher',
    name: '更名.docx',
  };
  await rejected(write('teacher', move), 409);
  await rejected(write('teacher', { ...move, destination: 'draft' }), 409);
  await write('teacher', { ...move, destination: 'student' });
  const renamed = (await read('alice')).items;
  assert.equal(renamed.length, 1);
  assert.equal(renamed[0].metadata.name, move.name);
  assert.equal((await read('teacher', shared)).item.metadata.draft, true);
});

test('course notebook entries follow folder visibility, permissions and directory revisions', async () => {
  const { read, write } = fixture();
  const change = {
    action: 'handoutDirectory',
    entries: [
      { source: 'original', id: 'original', folder: '草稿', name: 'private draft' },
      { source: 'original', id: 'copy:1', folder: '学生讲义', name: 'public copy' },
      { source: 'original', id: 'copy:2', folder: '老师讲义', name: 'teacher copy' },
    ],
  };
  await rejected(write('alice', change), 403);
  await write('teacher', change);
  await rejected(write('teacher', change), 409);
  const listing = await read('alice');
  assert.deepEqual(listing.items, []);
  assert.deepEqual(
    listing.directory.entries.map((e) => e.name),
    ['-', 'public copy'],
  );
  assert.deepEqual((await read('teacher')).directory.entries, change.entries);
  await write('teacher', { action: 'setTeacherHandoutsVisible', visible: true });
  assert.equal((await read('alice')).directory.entries.length, 3);
  await write('teacher', { ...change, expectedRevision: 1, entries: [] });
  assert.equal((await read('alice')).directory.revision, 2);
});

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

test('drafts stay private across edits, conversions, stale publishes and deletion', async () => {
  const { read, write } = fixture();
  const publish = { ...shared, action: 'publish', expectedRevision: 1 };
  const created = await write('teacher', handout);
  assert.equal(created.item.metadata.draft, true);
  const converted = {
    ...handout,
    id: 'handout:copy',
    metadata: { ...handout.metadata, templated: true, draft: true },
  };
  await write('teacher', converted);
  await write('teacher', { ...handout, expectedRevision: 1 });
  await rejected(write('teacher', publish), 409);
  await rejected(write('teacher', { ...publish, expectedRevision: 2, dataBase64 }), 400);
  await rejected(write('teacher', { ...publish, courseId: 'second' }), 409);
  for (const user of ['alice', 'ta']) {
    assert.deepEqual((await read(user)).items, []);
    await rejected(read(user, shared), 404);
    await rejected(write(user, { ...publish, expectedRevision: 2 }), 403);
  }
  assert.equal((await read('admin')).items.length, 0);
  assert.equal((await read('claimed')).items.length, 2);
  await write('teacher', { ...publish, id: converted.id });
  await rejected(write('teacher', { ...publish, id: converted.id, expectedRevision: 2 }), 409);
  await rejected(write('teacher', { ...converted, expectedRevision: 2 }), 409);
  const visible = (await read('alice')).items;
  assert.deepEqual(
    visible.map((item) => item.id),
    [converted.id],
  );
  assert.equal(visible[0].metadata.templated, true);
  await rejected(read('alice', shared), 404);
  await write('teacher', { ...shared, expectedRevision: 2, deleted: true });
  assert.deepEqual((await read('alice')).items, visible);
});

test('teacher folder visibility covers listing and bytes, never drafts or other courses', async () => {
  const { read, write } = fixture();
  const visibility = (visible) => ({
    action: 'setTeacherHandoutsVisible',
    visible,
  });
  const publish = { ...shared, action: 'publish', expectedRevision: 1, destination: 'teacher' };
  await write('teacher', handout);
  await write('teacher', { ...handout, id: 'handout:unfinished' });
  await write('teacher', { ...handout, id: 'handout:student' });
  await write('teacher', { ...publish, id: 'handout:student', destination: 'student' });
  const teacher = await write('teacher', publish);
  assert.equal(teacher.item.metadata.teacherHandout, true);
  assert.equal(teacher.item.metadata.draft, undefined);
  assert.equal((await read('teacher')).items.length, 3);
  assert.equal((await read('alice')).teacherHandoutsVisible, false);
  assert.deepEqual(
    (await read('alice')).items.map((item) => item.id),
    ['handout:student'],
  );
  await rejected(read('alice', shared), 404);
  for (const user of ['alice', 'ta', 'other-teacher']) {
    await rejected(write(user, visibility(true)), 403);
  }
  const edited = await write('teacher', { ...handout, expectedRevision: 2 });
  assert.equal(edited.item.metadata.teacherHandout, true);
  await rejected(read('alice', shared), 404);
  await write('teacher', visibility(true));
  assert.equal((await read('alice')).teacherHandoutsVisible, true);
  assert.equal((await read('admin', { courseId: 'second' })).teacherHandoutsVisible, false);
  assert.equal((await read('alice')).items.length, 2);
  assert.equal((await read('alice', shared)).dataBase64, dataBase64);
  await rejected(read('alice', { ...shared, id: 'handout:unfinished' }), 404);
  await write('teacher', visibility(false));
  await rejected(read('alice', shared), 404);
  assert.equal((await read('alice')).items.length, 1);
  assert.equal((await read('teacher', shared)).dataBase64, dataBase64);
});

test('existing handouts with no draft marker remain available', async () => {
  const { read, write, db } = fixture();
  await write('teacher', handout);
  // Represent the pre-draft schema directly in the disposable store.
  db.nativeWorkspaceFile.updateManyAndReturn({
    where: shared,
    data: { metadata: handout.metadata, revision: { increment: 1 } },
    select: {},
  });
  assert.equal((await read('alice', shared)).dataBase64, dataBase64);
  await write('teacher', { ...handout, expectedRevision: 2 });
  assert.equal((await read('alice')).items.length, 1);
});

test('only creators and claiming teachers can publish, edit or delete shared handouts', async () => {
  const { read, write } = fixture();
  let revision = 0;
  for (const id of ['teacher', 'claimed']) {
    assert.equal((await read(id)).canManageHandouts, true);
    const { item } = await write(id, { ...handout, expectedRevision: revision });
    assert.equal(item.revision, ++revision);
  }
  await write('claimed', { ...shared, expectedRevision: revision, action: 'publish' });
  revision++;
  for (const id of ['alice', 'ta', 'manager', 'admin']) {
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
  await write('teacher', { ...shared, expectedRevision: revision, deleted: true });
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

test('AI organization requires active course management and validates the batch before inference', async () => {
  const { db } = fixture();
  const request = {
    accountId: 'teacher',
    courseId: 'course',
    action: 'organizeHandout',
    batch: { context: '', blocks: [{ id: 1, kind: 'body', text: 'Sets', locked: false }] },
  };
  for (const accountId of ['alice', 'ta', 'other-teacher', 'inactive']) {
    await assert.rejects(authorizeHandoutBatch(db, accountId, { ...request, accountId }), {
      status: 403,
    });
  }
  await assert.rejects(authorizeHandoutBatch(db, 'alice', request), { status: 403 });
  await assert.rejects(
    authorizeHandoutBatch(db, 'teacher', { ...request, batch: { context: '', blocks: [] } }),
    { status: 400 },
  );
  assert.deepEqual(await authorizeHandoutBatch(db, 'teacher', request), request);
});

test('AI batches preserve source order and reject foreign ids, duplicate edits and malformed grids', async () => {
  const { handoutBatches, checkHandoutEdits } = await jiti.import('../../lib/handout-plan.ts');
  const rows = Array.from({ length: 60 }, (_, id) => ({
    id,
    kind: id % 20 ? 'body' : 'section',
    text: 'Example ' + id,
    locked: id === 1,
  }));
  const batches = handoutBatches(rows);
  assert.deepEqual(
    batches.flatMap((b) => b.blocks),
    rows,
  );
  assert.ok(batches[1].context.includes('Example 19'));
  const edit = {
    id: 1,
    kind: 'body',
    heading: '',
    text: 'changed',
    lines: 6,
    grid: [],
    newPage: false,
  };
  const check = (...edits) => checkHandoutEdits(batches[0], { edits });
  assert.equal(check(edit)[0].text, '');
  assert.throws(() => check(edit, edit));
  assert.throws(() => check({ ...edit, id: 999 }));
  assert.throws(() => check({ ...edit, lines: 20 }));
  assert.throws(() => check({ ...edit, grid: [['P', 'Q'], ['T']] }));
  assert.deepEqual(
    check({
      ...edit,
      id: 2,
      grid: [
        ['P', 'Q'],
        ['T', ''],
      ],
    })[0].grid,
    [
      ['P', 'Q'],
      ['T', ''],
    ],
  );
});

test('AI edits may typeset a relation but cannot silently reverse it or lose a numeric condition', async () => {
  const { preservesHandoutFacts: valid } = await jiti.import('../../lib/handout-plan.ts');
  assert.ok(valid('A \\ B', '$A \\setminus B$'));
  assert.ok(valid('Show A ⊆ A ∪ B.', 'Show $A \\subseteq A \\cup B$.'));
  assert.ok(valid('3 < x² ≤ 80', '$3 < x^2 \\leq 80$'));
  assert.ok(!valid('3 < x² ≤ 80', '$3 \\le x^2 \\le 80$'));
  assert.ok(!valid('3 < x² ≤ 80', '$3 < x^2 \\le 8$'));
  assert.ok(!valid('x − 1', '$x + 1$'));
  assert.ok(!valid('P ∧ Q', '$P \\lor Q$'));
});

test('slide input is limited to consecutive local JPEG pages for course managers', async () => {
  const { db } = fixture();
  const page = 'data:image/jpeg;base64,/9j/4AAQ';
  const blocks = [5, 6].map((id) => ({ id, text: 'Derivative', kind: 'body', locked: false }));
  const batch = { context: '', blocks, pages: [page, page] };
  const req = { accountId: 'teacher', courseId: 'course', action: 'organizeHandout', batch };
  assert.deepEqual(await authorizeHandoutBatch(db, 'teacher', req), req);
  await assert.rejects(authorizeHandoutBatch(db, 'alice', { ...req, accountId: 'alice' }), {
    status: 403,
  });
  for (const invalid of [
    { pages: ['https://example.org/a.jpg', page] },
    { pages: [page] },
    { blocks: [blocks[0], { ...blocks[1], id: 8 }] },
  ]) {
    await assert.rejects(
      authorizeHandoutBatch(db, 'teacher', { ...req, batch: { ...batch, ...invalid } }),
      { status: 400 },
    );
  }
});
test('slide results must cover every frame once and reference only their own images', async () => {
  const { checkSlidePlan } = await jiti.import('../../lib/handout-plan.ts');
  const batch = { pages: ['a', 'b'], blocks: [{ id: 3 }, { id: 4 }] };
  const item = { kind: 'figure', text: '', page: 4, box: [100, 110, 820, 940] };
  const section = { start: 3, end: 4, title: 'Slope', items: [item] };
  const verify = (...sections) => checkSlidePlan(batch, { sections });
  assert.deepEqual(verify(section), { sections: [section] });
  assert.throws(() => verify(section, section));
  assert.throws(() => verify({ ...section, start: 4 }));
  assert.throws(() => verify({ ...section, end: 5 }));
  for (const change of [
    { page: 2 },
    { box: [10, 200, 1, 500] },
    { box: [10, 200, 800, 1200] },
    { kind: 'formula', text: '$x', box: [] },
  ])
    assert.throws(() => verify({ ...section, items: [{ ...item, ...change }] }));
});

test('teaching activities share navigation, source parameters and slope calculations', async () => {
  const { slopes, fromChat, stepIndex, activitySchema, graph } = await jiti.import(
    '../../apps/native/src/data/teaching.ts',
  );
  const g = fromChat('plot', 'f', {
    fn: 'quadratic',
    a: 2,
    b: 0,
    c: 0,
    x: -2,
    student: 'untrusted',
  });
  assert.deepEqual(g, graph('f'));
  assert.equal(stepIndex(100, 3), 2);
  assert.equal(stepIndex(-1, 3), 0);
  assert.deepEqual(slopes(g, 1, 0.5), { tangent: 4, secant: 5, y: 2 });
  assert.ok(Math.abs(slopes(g, 1, 0.1).secant - 4.2) < 1e-10);
  assert.deepEqual(slopes(g, 1, 0), { tangent: 4, secant: null, y: 2 });
  for (const bad of [
    { fn: 'eval' },
    { step: 0 },
    { min: g.max },
    { a: Infinity },
    { fn: 'normal', b: 0 },
    { extra: 'script' },
  ])
    assert.equal(activitySchema.safeParse({ ...g, ...bad }).success, false);
  const derive = fromChat('derive', 't', {
    problem: 'q',
    steps: [{ answer: '4x|4*x', why: 'why', hint: 'hint', input: 'student' }],
  });
  assert.deepEqual(derive.steps, ['$4x$ why']);
  assert.equal(fromChat('order', 't', { steps: ['a', 'b'] }), undefined);
});

test('student listing and direct download exclude all private answers and unreviewed objects', async () => {
  const { read, write } = fixture();
  const entry = (id, access, answer) => ({
    id: id.repeat(16),
    count: 2,
    activity: { kind: 'answer', prompt: 'p', lines: 1, answer, access },
  });
  const items = [
    entry('a', 'teacher', 'SECRET'),
    entry('b', 'self', 'visible'),
    { ...entry('c', 'self', 'PENDING'), review: 'source' },
  ];
  const upload = (items) => ({
    ...handout,
    metadata: { ...handout.metadata, activities: JSON.stringify({ version: 1, items }) },
  });
  await rejected(write('teacher', upload([items[0], items[0]])), 400);
  await write('teacher', upload(items));
  await rejected(read('alice', shared), 404);
  await write('teacher', { ...shared, action: 'publish', expectedRevision: 1 });
  for (const user of ['alice', 'bob', 'ta']) {
    const row = (await read(user)).items[0];
    const download = await read(user, shared);
    assert.deepEqual(row, download.item);
    assert.doesNotMatch(JSON.stringify(download), /SECRET|PENDING/);
    assert.deepEqual(JSON.parse(row.metadata.activities).items, [items[1]]);
    assert.equal(download.dataBase64, dataBase64);
  }
  assert.match(JSON.stringify(await read('teacher', shared)), /SECRET/);
  await rejected(write('teacher', { ...upload(items), expectedRevision: 2 }), 409);
});

test('handout diagrams keep the printable geometry and use valid, reviewed proof references', async () => {
  const { graph, activitySchema, publicBook } = await jiti.import(
    '../../apps/native/src/data/teaching.ts',
  );
  const { plotImage, geometry, chartHeight } = await jiti.import(
    '../../apps/native/src/data/teaching-graph.ts',
  );
  const proof = 'a'.repeat(16);
  const g = activitySchema.parse({ ...graph(''), section: '6.2', proof });
  assert.equal(activitySchema.safeParse({ ...g, proof: 'invalid' }).success, false);
  assert.equal(activitySchema.safeParse({ ...g, section: '1'.repeat(17) }).success, false);
  const steps = {
    id: proof,
    count: 1,
    review: 'pending',
    activity: { kind: 'steps', steps: ['private'], initial: 1, prompt: '' },
  };
  const student = publicBook({
    version: 1,
    items: [steps, { id: 'b'.repeat(16), count: 1, activity: g }],
  });
  assert.equal(student.items.length, 1);
  assert.ok(!JSON.stringify(student).includes('private'));
  const chart = geometry(g, 1, 0.5, true);
  assert.deepEqual(
    chart.dots.map((d) => [d.x, d.y]),
    [
      [chart.X(1), chart.Y(2)],
      [chart.X(1.5), chart.Y(4.5)],
    ],
  );
  assert.equal(geometry(g, 1, 0, true).dots.length, 1);
  assert.equal(geometry(g, 1, 0, true).lines.length, 2);
  assert.ok(plotImage(g, 1, 0.5, true).includes('viewBox="0 0 600 ' + chartHeight + '"'));
  assert.match(plotImage(g, 1, 0.5), /viewBox="0 0 600 318"/);
});

test('lesson formulas preserve prime, lower limit, fraction, text units and unknown structures', async () => {
  const { lessonLatex } = await jiti.import('../../apps/native/src/components/lesson-math.ts');
  const n = (localName, ...children) => ({ localName, children });
  const run = (textContent, ...properties) =>
    n('r', ...properties, { localName: 't', textContent });
  const fraction = (a, b) => n('f', n('num', a), n('den', b));
  const prime = n('sSup', n('e', run('f')), n('sup', run('′', n('rPr', n('nor')))));
  for (const lim of ['lim', 'lim\u2061']) {
    const source = n(
      'oMath',
      prime,
      run('(x)='),
      n('limLow', n('e', run(lim)), n('lim', run('h→0'))),
      fraction(run('f(x+h)−f(x)'), run('h')),
    );
    assert.equal(
      lessonLatex(source).replaceAll(' ', ''),
      "{f}'(x)=\\lim_{h\\to0}\\frac{f(x+h)-f(x)}{h}",
    );
  }
  const unit = (text) => run(text, n('rPr', n('nor')));
  assert.equal(
    lessonLatex(n('oMath', fraction(unit('Unit\u00a0of\u00a0output'), unit('Unit of input')))),
    '\\frac{\\text{Unit of output}}{\\text{Unit of input}}',
  );
  assert.throws(() => lessonLatex(n('oMath', n('unsupported', run('x')))));
});

test('paper proposals authorize the current course manager without permitting writes', async () => {
  const { db } = fixture();
  const request = {
    action: 'proposePaper',
    accountId: 'teacher',
    courseId: 'course',
    request: { instruction: '分步推导', selection: '2x²', current: null },
  };
  assert.deepEqual(await authorizePaperProposal(db, 'teacher', request), request);
  for (const user of ['alice', 'ta', 'other-teacher', 'inactive']) {
    await assert.rejects(authorizePaperProposal(db, user, { ...request, accountId: user }), {
      status: 403,
    });
  }
  await assert.rejects(authorizePaperProposal(db, 'alice', request), { status: 403 });
  await assert.rejects(authorizePaperProposal(db, 'teacher', { ...request, action: 'publish' }), {
    status: 400,
  });
  await assert.rejects(
    authorizePaperProposal(db, 'teacher', {
      ...request,
      request: { ...request.request, selection: 'x'.repeat(6001) },
    }),
    { status: 400 },
  );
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

test('only course managers can request slide rendering, with bounded bytes and no remote file IDs', async () => {
  const { db } = fixture();
  const input = {
    accountId: 'teacher',
    courseId: 'course',
    action: 'prepareSlides',
    dataBase64: 'UEsDBA==',
  };
  assert.equal((await authorizeSlides(db, 'teacher', input)).bytes.length, 4);
  for (const user of ['ta', 'alice', 'other-teacher', 'inactive'])
    await assert.rejects(authorizeSlides(db, user, { ...input, accountId: user }), { status: 403 });
  await assert.rejects(authorizeSlides(db, 'alice', input), { status: 403 });
  for (const extra of [
    { fileId: 'file-1' },
    { dataBase64: 'QQ==' },
    { dataBase64: 'UEsDBA==!' },
    { dataBase64: 'UEsD' + 'A'.repeat(14000000) },
  ])
    await assert.rejects(authorizeSlides(db, 'teacher', { ...input, ...extra }), { status: 400 });
});

test('whole-slide file input requires complete coverage and keeps code indentation and dollar signs', async () => {
  const { requestHandoutModel, parseHandoutModel } = await jiti.import(
    '../../lib/server/handout-model.ts',
  );
  const file = { fileId: 'file-fixture', pageCount: 2 };
  const request = await requestHandoutModel(
    { responses: { create: (params) => params } },
    file,
    new AbortController().signal,
  );
  assert.deepEqual(request.input[0].content[1], { type: 'input_file', file_id: file.fileId });
  assert.equal(request.store, false);
  const code = { kind: 'code', text: 'if n:\\n    print("$")', page: 2, box: [] };
  const result = { sections: [{ title: 'Price', start: 1, end: 2, items: [code] }] };
  assert.deepEqual(parseHandoutModel(file, JSON.stringify(result)), result);
  for (const pageCount of [1, 3])
    assert.throws(() => parseHandoutModel({ ...file, pageCount }, JSON.stringify(result)));
});

const inkRequest = {
  action: 'syncLessonInk',
  id: shared.id,
  version: metadata.savedAt,
  audience: 'student',
  add: [],
  remove: [],
};
const stroke = {
  id: crypto.randomUUID(),
  anchor: 'page:1',
  tool: 'pen',
  color: '#123abc',
  width: 816,
  height: 1056,
  created: 234.5,
  points: [{ x: 0.45, y: 0.36, pressure: 0.75 }],
};

test('private annotations follow the same reader and handout across devices without modifying the shared file', async () => {
  const { write, read } = fixture();
  await write('teacher', { ...handout, destination: 'student' });
  const first = await read('alice', shared);
  const notes = [{ source: 1, id: crypto.randomUUID() }];
  assert.deepEqual(await write('alice', { ...inkRequest, add: [stroke], notes }), { revision: 1 });
  assert.deepEqual(await write('alice', inkRequest), {
    revision: 1,
    snapshot: { marks: [stroke], notes },
  });
  assert.deepEqual(await write('alice', { ...inkRequest, expectedRevision: 1 }), { revision: 1 });
  assert.deepEqual(await write('bob', inkRequest), { revision: 0 });
  await rejected(write('bob', { ...inkRequest, accountId: 'alice' }), 403);
  await rejected(write('alice', { ...inkRequest, courseId: 'second' }), 403);
  await rejected(write('alice', { ...inkRequest, version: 43 }), 409);
  await rejected(write('alice', { ...inkRequest, audience: 'teacher' }), 403);
  await rejected(read('alice', { bucket: 'file', id: shared.id }), 400);
  assert.deepEqual(
    (await read('alice')).items.map((i) => i.bucket),
    ['handout'],
  );
  assert.deepEqual(await read('bob', shared), first);
  await rejected(write('alice', { ...inkRequest, add: [{ ...stroke, points: [] }] }), 400);
  await rejected(write('alice', { ...inkRequest, add: [{ ...stroke, color: 'url(x)' }] }), 400);
});

test('drafts keep teacher handwriting separate from student preview and enforce draft access', async () => {
  const { write } = fixture();
  await write('teacher', handout);
  const request = { ...inkRequest, audience: 'teacher' };
  await write('teacher', { ...request, add: [stroke] });
  await rejected(write('alice', inkRequest), 403);
  assert.deepEqual(await write('teacher', { ...request, audience: 'preview' }), { revision: 0 });
  assert.deepEqual((await write('teacher', request)).snapshot.marks, [stroke]);
});

test('a stale device can merge a pending stroke, a remote erasure and a new scratch sheet', async () => {
  const { write } = fixture();
  const { inkDifference, mergeInkPages, lessonInkIdentity } =
    await import('../../apps/native/src/data/lesson-ink-state.ts');
  const { readingKey } = await import('../../apps/native/src/data/paper-ink.ts');
  for (const audience of ['teacher', 'preview', 'student']) {
    assert.deepEqual(
      lessonInkIdentity(readingKey(JSON.stringify(['alice', 'course']), shared.id, 42, audience)),
      { accountId: 'alice', courseId: 'course', id: shared.id, version: 42, audience },
    );
  }
  assert.equal(lessonInkIdentity(readingKey('["a","b"]', 'plain-note', 42, 'teacher')), undefined);
  await write('teacher', { ...handout, destination: 'student' });
  await write('alice', { ...inkRequest, add: [stroke] });
  const b = { ...stroke, id: crypto.randomUUID() },
    c = { ...stroke, id: crypto.randomUUID() };
  const remote = { id: crypto.randomUUID(), source: 1 },
    local = { id: crypto.randomUUID(), source: 1 };
  await write('alice', {
    ...inkRequest,
    expectedRevision: 1,
    add: [b],
    remove: [stroke.id],
    notes: [remote],
  });
  const stale = await write('alice', {
    ...inkRequest,
    expectedRevision: 1,
    add: [c],
    notes: [local],
  });
  assert.equal(stale.revision, 2);
  const ids = stale.snapshot.marks.map((m) => m.id);
  assert.deepEqual(inkDifference([stroke.id], [stroke.id, c.id], ids), {
    add: [b.id],
    remove: [stroke.id],
  });
  assert.deepEqual(inkDifference(ids, ids, [b.id, c.id]), { add: [c.id], remove: [] });
  const notes = mergeInkPages(stale.snapshot.notes, [local]);
  assert.deepEqual(notes, [remote, local]);
  await write('alice', { ...inkRequest, expectedRevision: 2, add: [c], notes });
  assert.deepEqual((await write('alice', inkRequest)).snapshot, { marks: [b, c], notes });
  assert.deepEqual(inkDifference([b.id, c.id], [c.id], [b.id, c.id]), { add: [], remove: [] });
});

test('live ink streams a private in-progress stroke and only commits a successful revision', async (t) => {
  const { db, write } = fixture();
  await write('teacher', handout);
  const address = {
    accountId: 'teacher',
    courseId: 'course',
    id: shared.id,
    version: 42,
    audience: 'teacher',
    action: 'watchLessonInk',
  };
  const controller = new AbortController();
  t.after(() => controller.abort());
  const watch = (params = {}) =>
    watchWorkspaceInk(db, 'teacher', { ...address, ...params }, controller.signal);
  await rejected(watch({ accountId: 'alice' }), 403);
  await rejected(watch({ version: 41 }), 409);
  const connect = async (params) => {
    const res = await watch(params);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const reader = res.body.getReader();
    const next = async () =>
      JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6));
    const { session } = await next();
    return { session, next, reader };
  };
  const ipad = await connect();
  assert.deepEqual(await ipad.next(), { peers: 0 });
  const preview = await connect({ audience: 'preview' });
  assert.deepEqual(await preview.next(), { peers: 0 });
  const desktop = await connect();
  assert.deepEqual(await ipad.next(), { peers: 1 });
  assert.deepEqual(await desktop.next(), { peers: 1 });
  const sample = { action: 'previewLessonInk', session: ipad.session, mark: stroke };
  assert.throws(() => previewWorkspaceInk('alice', sample), { status: 403 });
  assert.throws(
    () => previewWorkspaceInk('teacher', { ...sample, mark: { ...stroke, points: [] } }),
    { status: 400 },
  );
  previewWorkspaceInk('teacher', sample);
  assert.deepEqual(await desktop.next(), { mark: stroke });
  const cmd = { ...inkRequest, audience: 'teacher', session: ipad.session };
  assert.deepEqual(await write('teacher', cmd), { revision: 0 });
  await write('teacher', { ...cmd, add: [stroke] });
  assert.deepEqual(await desktop.next(), { revision: 1, change: { add: [stroke], remove: [] } });
  await write('teacher', { ...cmd, remove: [stroke.id] }); // stale, must not publish
  await write('teacher', { ...cmd, expectedRevision: 1, remove: [stroke.id] });
  assert.deepEqual(await desktop.next(), { revision: 2, change: { add: [], remove: [stroke.id] } });
  await ipad.reader.cancel();
  assert.deepEqual(await desktop.next(), { peers: 0 });
  assert.throws(() => previewWorkspaceInk('teacher', sample), { status: 403 });
  controller.abort();
  assert.equal((await preview.reader.read()).done, true);
  assert.equal((await desktop.reader.read()).done, true);
});

test('bank draft keys share a stream across parts and exclude local practice and previews', async () => {
  const { lessonInkIdentity } = await import('../../apps/native/src/data/lesson-ink-state.ts');
  const key = (round, part, owner = 'exam:alice') =>
    'bank:' + JSON.stringify([JSON.stringify([owner, round, 'course', 'q1', 42]), part]);
  const address = {
    accountId: 'alice',
    courseId: 'course',
    id: 'q1',
    version: 42,
    audience: 'bank',
    resetAt: 0,
  };
  assert.deepEqual(lessonInkIdentity(key()), address);
  assert.deepEqual(lessonInkIdentity(key(undefined, 'a')), address);
  assert.deepEqual(lessonInkIdentity(key('bank-round-111', 'a')), { ...address, resetAt: 111 });
  for (const round of ['mistake:abc', 'teacher-preview:abc', 'classroom', 'bank-round-NaN'])
    assert.equal(lessonInkIdentity(key(round)), undefined);
  assert.equal(lessonInkIdentity(key(null, null, 'exam')), undefined);
  assert.equal(lessonInkIdentity('bank:demo'), undefined);
});

test(
  'two bank readers share previews, answers, erasures and undo only in the same private round',
  { timeout: 15000 },
  async (t) => {
    const { db, write, read } = fixture();
    db.notebook = { findMany: () => [] };
    db.courseContentHide = { findMany: () => [] };
    let resetAt = null;
    db.notebookProblem = {
      findFirst({ where, select }) {
        assert.ok(where.AND.length >= 2);
        assert.ok(['alice', 'bob'].includes(select.progress.where.userId));
        if (where.courseId !== 'course' || !['q1', 'q2'].includes(where.id)) return null;
        return { updatedAt: new Date(42), progress: [{ resetAt }] };
      },
    };
    const addr = {
      accountId: 'alice',
      courseId: 'course',
      audience: 'bank',
      version: 42,
      id: 'q1',
      resetAt: 0,
    };
    const ctrl = new AbortController();
    t.after(() => ctrl.abort());
    const connect = async (overrides = {}) => {
      const request = { ...addr, ...overrides, action: 'watchLessonInk' };
      const res = await watchWorkspaceInk(db, request.accountId, request, ctrl.signal);
      const reader = res.body.getReader();
      const next = async () =>
        JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6));
      const { session } = await next();
      return { session, next };
    };
    const ipad = await connect();
    assert.deepEqual(await ipad.next(), { peers: 0 });
    for (const other of [{ accountId: 'bob' }, { id: 'q2' }]) {
      const isolated = await connect(other);
      assert.deepEqual(await isolated.next(), { peers: 0 });
    }
    const desktop = await connect();
    assert.deepEqual(await ipad.next(), { peers: 1 });
    assert.deepEqual(await desktop.next(), { peers: 1 });
    const answer = { ...stroke, anchor: 'answer:"b"' };
    const page = { ...stroke, id: crypto.randomUUID(), anchor: 'page:1' };
    previewWorkspaceInk('alice', {
      action: 'previewLessonInk',
      session: ipad.session,
      mark: answer,
    });
    assert.deepEqual(await desktop.next(), { mark: answer });
    const cmd = { ...addr, action: 'syncLessonInk', add: [], remove: [] };
    const send = (device, expectedRevision, add, remove) =>
      write('alice', { ...cmd, session: device.session, expectedRevision, add, remove });
    await send(ipad, 0, [answer], []);
    assert.deepEqual(await desktop.next(), { revision: 1, change: { add: [answer], remove: [] } });
    const stale = await send(desktop, 0, [page], []);
    assert.deepEqual(stale.snapshot.marks, [answer]);
    await send(desktop, 1, [page], [answer.id]);
    assert.deepEqual(await ipad.next(), {
      revision: 2,
      change: { add: [page], remove: [answer.id] },
    });
    await send(desktop, 2, [answer], [page.id]);
    assert.deepEqual(await ipad.next(), {
      revision: 3,
      change: { add: [answer], remove: [page.id] },
    });
    assert.deepEqual((await write('alice', cmd)).snapshot.marks, [answer]);
    assert.deepEqual(await write('alice', { ...cmd, id: 'q2' }), { revision: 0 });
    assert.deepEqual(await write('bob', { ...cmd, accountId: 'bob' }), { revision: 0 });
    assert.deepEqual((await read('alice')).items, []);
    await rejected(write('bob', cmd), 403);
    await rejected(connect({ id: 'invisible' }), 403);
    await rejected(connect({ version: 43 }), 409);
    await rejected(write('alice', { ...cmd, add: [{ ...stroke, anchor: 'word:1' }] }), 400);
    resetAt = new Date(88);
    await rejected(write('alice', cmd), 409);
    assert.deepEqual(await write('alice', { ...cmd, resetAt: 88 }), { revision: 0 });
  },
);

test('ordinary Word ink shares a preview and erasures without overwriting the underlying docx', async (t) => {
  const { db, write, read } = fixture();
  await write('alice', note);
  const saved = await read('alice', file);
  const addr = {
    action: 'watchLessonInk',
    accountId: 'alice',
    courseId: 'course',
    id: file.id,
    version: metadata.savedAt,
    audience: 'word',
  };
  const ctl = new AbortController();
  t.after(() => ctl.abort());
  const connect = async () => {
    const res = await watchWorkspaceInk(db, 'alice', addr, ctl.signal);
    const reader = res.body.getReader();
    const next = async () =>
      JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6));
    const { session } = await next();
    await next();
    return { session, next };
  };
  const a = await connect(),
    b = await connect();
  assert.deepEqual(await a.next(), { peers: 1 });
  const mark = { ...stroke, anchor: 'word:1', page: 1 };
  previewWorkspaceInk('alice', { action: 'previewLessonInk', session: a.session, mark });
  assert.deepEqual(await b.next(), { mark });
  const cmd = { ...addr, action: 'syncLessonInk', add: [], remove: [] };
  const original = '00000001-0000-4000-8000-000000000001';
  assert.deepEqual(
    await write('alice', { ...cmd, session: a.session, add: [mark], remove: [original] }),
    { revision: 1 },
  );
  assert.deepEqual(await b.next(), { revision: 1, change: { add: [mark], remove: [original] } });
  const local = { ...mark, id: crypto.randomUUID() };
  const stale = await write('alice', { ...cmd, add: [local] });
  assert.deepEqual(stale.snapshot, { marks: [mark], notes: [], removed: [original] });
  await write('alice', { ...cmd, expectedRevision: 1, add: [local] });
  assert.deepEqual((await write('alice', cmd)).snapshot.marks, [mark, local]);
  await write('alice', {
    ...cmd,
    expectedRevision: 2,
    remove: [local.id],
    add: [{ ...mark, id: original }],
  });
  assert.deepEqual((await write('alice', cmd)).snapshot.removed, [local.id]);
  assert.deepEqual(await read('alice', file), saved);
  assert.deepEqual(
    (await read('alice')).items.map((r) => r.bucket),
    ['file'],
  );
  await rejected(write('alice', { ...cmd, add: [stroke] }), 400);
  await rejected(write('bob', { ...cmd, accountId: 'bob' }), 403);
  await rejected(write('alice', { ...cmd, courseId: 'second' }), 403);
  await rejected(
    watchWorkspaceInk(db, 'teacher', { ...addr, accountId: 'teacher' }, ctl.signal),
    403,
  );
  await write('bob', note);
  assert.deepEqual(await write('bob', { ...cmd, accountId: 'bob' }), { revision: 0 });
  await write('alice', { ...note, metadata: { ...metadata, savedAt: 43 }, expectedRevision: 1 });
  await rejected(write('alice', cmd), 409);
  assert.deepEqual(await write('alice', { ...cmd, version: 43 }), { revision: 0 });
});

test('Word body imports once, catches up concurrent clients and isolates checkpoints by owner and saved version', async (t) => {
  const { db, write, read } = fixture();
  await write('alice', note);
  const a = {
    action: 'syncWordBody',
    audience: 'word',
    id: file.id,
    version: metadata.savedAt,
    client: crypto.randomUUID(),
  };
  const b = { ...a, client: crypto.randomUUID() };
  const original = await read('alice', file);
  const snapshot = Buffer.from('base').toString('base64');
  const delta = Buffer.from('change').toString('base64');
  const ctl = new AbortController();
  t.after(() => ctl.abort());
  const stream = await watchWorkspaceInk(
    db,
    'alice',
    {
      accountId: 'alice',
      courseId: 'course',
      action: 'watchLessonInk',
      audience: 'word',
      id: file.id,
      version: metadata.savedAt,
    },
    ctl.signal,
  );
  const reader = stream.body.getReader();
  const next = async () =>
    JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6));
  await next();
  await next();
  assert.deepEqual(await write('alice', a), { revision: 1, create: true });
  assert.deepEqual(await write('alice', b), { retry: true });
  assert.deepEqual(
    await write('alice', { ...a, expectedRevision: 1, checkpoint: true, update: snapshot }),
    { revision: 2, accepted: true },
  );
  assert.equal((await next()).word.revision, 2);
  assert.deepEqual(await write('alice', b), { revision: 2, snapshot, updates: [] });
  const first = { ...a, expectedRevision: 2, update: delta };
  assert.deepEqual(await write('alice', first), { revision: 3, accepted: true });
  assert.deepEqual((await next()).word, { revision: 3, update: delta, client: a.client });
  assert.deepEqual(await write('alice', { ...first, client: b.client }), {
    revision: 3,
    updates: [delta],
  });
  assert.deepEqual(await write('alice', { ...b, expectedRevision: 3, update: 'Yg==' }), {
    revision: 4,
    accepted: true,
  });
  assert.deepEqual(await write('alice', a), {
    revision: 4,
    snapshot,
    dirty: true,
    updates: [delta, 'Yg=='],
  });
  await rejected(write('alice', { ...a, expectedRevision: 4, update: '????' }), 400);
  assert.deepEqual(
    await write('alice', { ...a, expectedRevision: 4, update: 'AAAA'.repeat(33000) }),
    { revision: 4, compact: true },
  );
  assert.deepEqual(
    await write('alice', { ...a, expectedRevision: 4, checkpoint: true, update: delta }),
    { revision: 5, accepted: true },
  );
  assert.deepEqual(await write('alice', { ...b, expectedRevision: 3 }), {
    revision: 5,
    snapshot: delta,
    updates: [],
    dirty: true,
  });
  assert.deepEqual(await read('alice', file), original);
  assert.deepEqual(
    (await read('alice')).items.map((r) => r.bucket),
    ['file'],
  );
  await rejected(write('bob', a), 403);
  await rejected(write('alice', { ...a, courseId: 'second' }), 403);
  await write('bob', note);
  assert.deepEqual(await write('bob', b), { revision: 1, create: true });
  await write('alice', { ...note, metadata: { ...metadata, savedAt: 43 }, expectedRevision: 1 });
  await rejected(write('alice', a), 409);
  assert.deepEqual(await write('alice', { ...a, version: 43 }), { revision: 6, create: true });
});

test('ink on an inserted Word page keeps its paragraph anchor', async () => {
  const { write } = fixture();
  await write('alice', note);
  const cmd = {
    action: 'syncLessonInk',
    audience: 'word',
    id: file.id,
    version: metadata.savedAt,
    remove: [],
    add: [],
  };
  const added = { ...stroke, anchor: 'word-added:51DEEC9A' };
  await write('alice', { ...cmd, add: [added] });
  assert.deepEqual((await write('alice', cmd)).snapshot.marks, [added]);
  await rejected(write('alice', { ...cmd, add: [{ ...stroke, anchor: 'word-added:' }] }), 400);
});

// Opt in with SYNTARA_TEST_WORD_POSTGRES=1. Requires local PostgreSQL tools.
// Only the disposable socket below is used, never the application's DATABASE_URL.
test(
  'PostgreSQL permits private Word sync rows and enforces owner/course scope',
  {
    skip: process.env.SYNTARA_TEST_WORD_POSTGRES !== '1',
  },
  async (t) => {
    const { PrismaClient } = await import('@prisma/client');
    let client;
    const { sql, datasourceUrl } = temporaryWorkspacePostgres(t, () => client?.$disconnect());
    sql(
      '-c',
      `CREATE TABLE "User"(id TEXT PRIMARY KEY);CREATE TABLE "Course"(id TEXT PRIMARY KEY);
      INSERT INTO "User" VALUES ('alice');INSERT INTO "Course" VALUES ('course');`,
    );
    sql('-f', root + 'prisma/migrations/20261213090000_native_workspace_files/migration.sql');
    client = new PrismaClient({ datasourceUrl });
    const { db, write, read } = fixture();
    db.nativeWorkspaceFile = client.nativeWorkspaceFile;
    await write('alice', note);
    const saved = await read('alice', file);
    const addr = { audience: 'word', id: file.id, version: metadata.savedAt };
    const body = { ...addr, action: 'syncWordBody', client: crypto.randomUUID() };
    const ink = {
      ...addr,
      action: 'syncLessonInk',
      add: [{ ...stroke, anchor: 'word:1' }],
      remove: [],
    };
    const scopeError = /NativeWorkspaceFile_scope/;
    await assert.rejects(write('alice', body), scopeError);
    await assert.rejects(write('alice', ink), scopeError);
    sql('-f', root + 'prisma/migrations/20261226041000_native_workspace_word_sync/migration.sql');
    const directory = {
      action: 'handoutDirectory',
      entries: [{ id: 'md', source: 'md', name: 'Removed', folder: 'removed' }],
    };
    await assert.rejects(write('teacher', directory), scopeError);
    sql(
      '-f',
      root + 'prisma/migrations/20261228120000_native_workspace_handout_directory/migration.sql',
    );
    await write('teacher', directory);
    assert.deepEqual((await read('teacher')).directory.entries, directory.entries);
    assert.deepEqual((await read('alice')).directory.entries, [
      { ...directory.entries[0], name: '-' },
    ]);
    await write('teacher', { ...directory, expectedRevision: 1, entries: [] });
    await rejected(write('alice', { ...directory, expectedRevision: 2 }), 403);
    for (const invalid of [
      { courseId: null },
      { ownerId: 'alice' },
      { bucket: 'unknown' },
      { id: 'other' },
      { data: Buffer.from('personal') },
      { size: 1 },
      { metadata: {} },
      { deleted: true },
      { sha256: 'not-empty' },
    ]) {
      await assert.rejects(
        client.nativeWorkspaceFile.create({
          data: {
            key: 'invalid',
            courseId: 'course',
            bucket: 'handoutDirectory',
            id: 'handoutDirectory',
            metadata: [],
            size: 0,
            sha256: '',
            ...invalid,
          },
        }),
        scopeError,
      );
    }
    assert.deepEqual(await write('alice', body), { revision: 1, create: true });
    await write('alice', { ...body, expectedRevision: 1, checkpoint: true, update: 'YQ==' });
    await write('alice', { ...body, expectedRevision: 2, update: 'Yg==' });
    assert.deepEqual((await write('alice', { ...body, client: crypto.randomUUID() })).updates, [
      'Yg==',
    ]);
    await write('alice', ink);
    assert.deepEqual((await write('alice', { ...ink, add: [] })).snapshot.marks, ink.add);
    assert.deepEqual(await read('alice', file), saved);
    assert.deepEqual(
      (await read('alice')).items.map((r) => r.bucket),
      ['file'],
    );
    for (const bucket of ['wordBody', 'wordInk']) {
      for (const missing of ['ownerId', 'courseId']) {
        await assert.rejects(
          client.nativeWorkspaceFile.create({
            data: {
              key: 'invalid',
              ownerId: 'alice',
              courseId: 'course',
              [missing]: null,
              bucket,
              id: file.id,
              metadata: {},
              sha256: '',
              size: 0,
            },
          }),
          scopeError,
        );
      }
    }
  },
);

test('Word truth drafts require statements before upload, publication or transfer', async () => {
  const { write, read } = fixture();
  const truth = {
    kind: 'true_false',
    stem: 'judge',
    after: 'end',
    fields: [{ id: '1', statement: '  ', answer: 'False', points: 1 }],
    points: 1,
  };
  const draft = {
    ...handout,
    metadata: {
      ...handout.metadata,
      activities: JSON.stringify({ version: 1, items: [], fills: [truth] }),
    },
  };
  await assert.rejects(write('teacher', { ...draft, destination: 'student' }), {
    status: 400,
    message: /空白判断项/,
  });
  await write('teacher', draft);
  const saved = (await read('teacher', shared)).item.metadata;
  assert.deepEqual(JSON.parse(saved.activities).fills, [truth]);
  for (const action of [
    { action: 'publish' },
    {
      action: 'transferHandout',
      destination: 'student',
      copyId: 'handout:copy',
      name: '副本.docx',
    },
  ])
    await assert.rejects(write('teacher', { ...shared, ...action, expectedRevision: 1 }), {
      status: 409,
      message: /空白判断项/,
    });
  assert.equal((await read('alice')).items.length, 0);
});

test('Word choices publish without keys and grade only one authorized question/version', async () => {
  const { read, write, db } = fixture();
  const single = {
    stem: 'p1',
    options: ['a', 'b', 'c'],
    points: 2,
    multiple: false,
    answers: ['b'],
  };
  const multi = {
    stem: 'p2',
    after: 'body',
    options: ['d', 'e', 'f'],
    points: 5,
    multiple: true,
    answers: ['d', 'f'],
  };
  const draft = (choices) => ({
    ...handout,
    metadata: {
      ...handout.metadata,
      activities: JSON.stringify({ version: 1, items: [], choices }),
    },
  });
  const submit = (delta = {}) =>
    submitWordChoice(db, 'alice', {
      accountId: 'alice',
      courseId: 'course',
      id: shared.id,
      action: 'gradeWordChoice',
      savedAt: 42,
      stem: 'p1',
      selected: ['a'],
      ...delta,
    });
  await rejected(write('teacher', draft([{ ...single, answers: ['d'] }])), 400);
  await rejected(write('teacher', draft([single, { ...multi, after: 'p1' }])), 400);
  await rejected(write('teacher', draft([{ ...multi, after: 'f' }])), 400);
  await write('teacher', draft([{ ...single, answers: [] }]));
  await rejected(submit(), 404);
  await rejected(write('teacher', { ...shared, expectedRevision: 1, action: 'publish' }), 409);
  await write('teacher', { ...draft([single, multi]), expectedRevision: 1 });
  await write('teacher', { ...shared, expectedRevision: 2, action: 'publish' });
  for (const row of [(await read('alice')).items[0], (await read('alice', shared)).item]) {
    const visible = JSON.parse(row.metadata.activities);
    assert.equal(visible.choices.length, 2);
    assert.equal(visible.choices[1].after, 'body');
    assert.ok(visible.choices.every((q) => !('answers' in q)));
  }
  assert.deepEqual(await submit(), { score: 0, answers: ['b'] });
  assert.deepEqual(await submit({ selected: ['b'] }), { score: 2, answers: ['b'] });
  assert.equal((await submit({ stem: 'p2', selected: ['f', 'd'] })).score, 5);
  assert.equal((await submit({ stem: 'p2', selected: ['f'] })).score, 0);
  await rejected(submit({ accountId: 'teacher' }), 403);
  await rejected(submit({ savedAt: 41 }), 409);
  for (const selected of [[], ['a', 'b'], ['d'], ['b', 'b']])
    await rejected(submit({ selected }), 400);
});

test('new Word choices in the teacher folder respect visibility and require answers', async () => {
  const { write, read, db } = fixture();
  const upload = (answers) => ({
    ...handout,
    destination: 'teacher',
    metadata: {
      ...handout.metadata,
      teacherHandout: true,
      activities: JSON.stringify({
        version: 1,
        items: [],
        choices: [{ stem: 'p1', options: ['a', 'b'], points: 1, multiple: false, answers }],
      }),
    },
  });
  await rejected(write('teacher', upload([])), 400);
  await write('teacher', upload(['a']));
  const grade = () =>
    submitWordChoice(db, 'alice', {
      action: 'gradeWordChoice',
      id: shared.id,
      courseId: 'course',
      accountId: 'alice',
      selected: ['a'],
      savedAt: 42,
      stem: 'p1',
    });
  await rejected(grade(), 403);
  await write('teacher', { action: 'setTeacherHandoutsVisible', visible: true });
  assert.equal((await grade()).score, 1);
  assert.doesNotMatch((await read('alice', shared)).item.metadata.activities, /answers/);
});

test('Word Python cells publish with teacher outputs and require distinct anchors', async () => {
  const { write, read } = fixture();
  const cell = { id: 'p1', code: 'x=5\nprint(x)', output: '5', count: 1 };
  const upload = (cells) => ({
    ...handout,
    destination: 'teacher',
    metadata: {
      ...handout.metadata,
      teacherHandout: true,
      activities: JSON.stringify({ version: 1, items: [], cells }),
    },
  });
  await rejected(write('teacher', upload([cell, cell])), 400);
  await write('teacher', upload([cell]));
  await write('teacher', { action: 'setTeacherHandoutsVisible', visible: true });
  assert.deepEqual(JSON.parse((await read('alice', shared)).item.metadata.activities).cells, [
    cell,
  ]);
});

test('Word tables and inline blanks share private grading with partial credit in mixed lessons', async () => {
  const { write, read, db } = fixture();
  const cell = { id: 'code', code: 'def double(n):\n    return n * 2' };
  const single = {
    stem: 'choose',
    options: ['a', 'b'],
    multiple: false,
    answers: ['b'],
    points: 1,
  };
  const inline = {
    kind: 'fill',
    stem: 'inline',
    after: 'next',
    points: 2,
    fields: [{ id: '1', answer: '零', aliases: ['zero'], points: 2 }],
  };
  const table = {
    kind: 'table',
    stem: 'table',
    after: 'tail',
    points: 4,
    fields: [
      { id: '2', answer: '3.14', tolerance: 0.01, points: 3 },
      { id: '1', answer: 'six', points: 1 },
    ],
  };
  const upload = (fills) => ({
    ...handout,
    metadata: {
      ...handout.metadata,
      activities: JSON.stringify({
        version: 1,
        items: [],
        choices: [single],
        cells: [cell],
        fills,
      }),
    },
  });
  const grade = (selected, extra = {}) =>
    submitWordChoice(db, 'alice', {
      action: 'gradeWordFill',
      accountId: 'alice',
      courseId: 'course',
      savedAt: 42,
      id: shared.id,
      stem: 'table',
      selected,
      ...extra,
    });
  for (const bad of [
    { ...table, stem: 'a' },
    { ...table, after: 'code' },
    { ...table, points: 3 },
    { ...table, fields: table.fields.map((f) => ({ ...f, id: '1' })) },
  ])
    await rejected(write('teacher', upload([bad])), 400);
  await write('teacher', upload([{ ...inline, fields: [{ id: '1', points: 2 }] }]));
  await rejected(grade(['3.14', 'six']), 404);
  await rejected(write('teacher', { ...shared, expectedRevision: 1, action: 'publish' }), 409);
  await write('teacher', { ...upload([inline, table]), expectedRevision: 1 });
  await write('teacher', { ...shared, expectedRevision: 2, action: 'publish' });
  for (const row of [(await read('alice')).items[0], (await read('alice', shared)).item]) {
    assert.doesNotMatch(row.metadata.activities, /answer|aliases|tolerance|zero|six|3\.14/);
    const publicData = JSON.parse(row.metadata.activities);
    assert.deepEqual(publicData.fills[1].fields, [
      { id: '2', points: 3 },
      { id: '1', points: 1 },
    ]);
    assert.deepEqual(publicData.cells, [cell]);
    assert.equal(publicData.choices.length, 1);
  }
  assert.deepEqual(await grade(['  zero '], { stem: 'inline' }), { score: 2, answers: ['1'] });
  assert.deepEqual(await grade(['３.１５', 'six']), { score: 4, answers: ['2', '1'] });
  assert.deepEqual(await grade(['3.14', '']), { score: 3, answers: ['2'] });
  assert.deepEqual(await grade(['3.16', 'SIX']), { score: 0, answers: [] });
  for (const values of [['3.14'], [' ', ''], ['0'.repeat(1025), 'six']])
    await rejected(grade(values), 400);
  await rejected(grade(['0', 'six'], { accountId: 'teacher' }), 403);
  await rejected(grade(['0', 'six'], { savedAt: 41 }), 409);
  await rejected(grade(['0', 'six'], { action: 'gradeWordChoice' }), 409);
});

test('revoking enrollment invalidates fresh reads, mutations, Word sync, grading and subscriptions', async (t) => {
  const { read, write, db } = fixture();
  const scope = { accountId: 'alice', courseId: 'course' };
  await write('alice', note);
  await write('teacher', { ...handout, destination: 'student' });
  assert.equal((await read('alice', shared)).dataBase64, dataBase64);
  const controller = new AbortController();
  t.after(() => controller.abort());
  db.$queryRaw = () => [];
  await rejected(read('alice'), 403);
  await rejected(read('alice', file), 403);
  await rejected(read('alice', shared), 403);
  await rejected(write('alice', { ...note, expectedRevision: 1 }), 403);
  await rejected(write('alice', inkRequest), 403);
  await rejected(
    write('alice', {
      action: 'syncWordBody',
      audience: 'word',
      id: file.id,
      version: metadata.savedAt,
      client: crypto.randomUUID(),
    }),
    403,
  );
  await rejected(
    watchWorkspaceInk(
      db,
      'alice',
      {
        ...scope,
        action: 'watchLessonInk',
        id: shared.id,
        version: metadata.savedAt,
        audience: 'student',
      },
      controller.signal,
    ),
    403,
  );
  for (const action of ['gradeWordChoice', 'gradeWordFill'])
    await rejected(
      submitWordChoice(db, 'alice', {
        ...scope,
        action,
        id: shared.id,
        savedAt: metadata.savedAt,
        stem: 'q',
        selected: ['a'],
      }),
      403,
    );
});
