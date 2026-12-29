import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../', import.meta.url));
const load = createJiti(import.meta.url, { alias: { '@': root } });
const { fillSchema, gradeFill, incomplete, isAuthored, memoryReferenceError, questionType } = load(
  '../../lib/word-question.ts',
);
const { readBook, publicBook } = load('../../lib/teaching-activity.ts');
const { serializeBook } = load('../../apps/native/src/data/teaching-paper.ts');
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');
const { memoryDraft, applyMemoryDraft } = load(
  '../../apps/native/src/components/word-memory-draft.ts',
);
const { readWorkspaceFiles, submitWordChoice, writeWorkspaceFile, WorkspaceApiError } =
  await load.import('../../lib/server/native-workspace-files.ts');

const diagram = {
  variables: [
    { name: 'a', reference: 'id7' },
    { name: 'b', reference: { blankId: '1' } },
  ],
  objects: [
    { id: 'id7', pythonType: 'list', value: ['id3', { blankId: '2' }] },
    { id: 'id3', pythonType: 'int', value: '3' },
    { id: 'id4', pythonType: 'int', value: '4' },
  ],
  listCount: { blankId: '3' },
};
const memory = {
  kind: 'memory',
  stem: 'prompt',
  after: 'tail',
  starterCode: 'a = [3]\nb = a\nb.append(4)',
  memoryDiagram: diagram,
  points: 4,
  // Response order is defined by the fields, independently of diagram traversal.
  fields: [
    { id: '2', points: 2, answer: 'id4', aliases: ['ID4'] },
    { id: '1', points: 1, answer: 'id7' },
    { id: '3', points: 1, answer: '1', tolerance: 0 },
  ],
};
const prompt = {
  ...memory,
  fields: memory.fields.map(({ id, points }) => ({ id, points })),
};
const book = (question) => ({ version: 1, items: [], fills: [question] });

test('memory diagrams reopen at Word anchors with public code and private grading fields', () => {
  const teacher = readBook(serializeBook(book(memory)));
  assert.deepEqual(teacher, book(memory));
  const student = readBook(serializeBook(publicBook(teacher)));
  assert.deepEqual(student, book(prompt));
  assert.deepEqual(publicBook(student), student);
  assert.ok(incomplete(prompt));
  assert.equal(gradeFill(prompt, ['id4', 'id7', '1']), undefined);
  assert.equal(questionType(prompt), '内存模型题');
  assert.ok(isAuthored(prompt));
  const p = (id) => ({
    localName: 'p',
    getAttributeNS: () => id,
    getElementsByTagNameNS: () => [],
  });
  const nodes = [p('prompt'), p('instructions'), p('tail')];
  const [range] = choiceRanges(nodes, student.fills);
  assert.deepEqual([range.start, range.end], [0, 2]);
  assert.throws(() => choiceRanges(nodes.slice(0, -1), student.fills, true));
});

test('stack frames preserve recursive calls and independent bindings in teacher and student books', () => {
  const q = structuredClone(memory);
  q.memoryDiagram.frames = ['__main__', 'append_item', 'append_item'];
  q.memoryDiagram.variables[1].name = 'a';
  q.memoryDiagram.variables[1].frame = 1;
  q.memoryDiagram.variables.push({ name: 'a', frame: 2, reference: 'id3' });
  const [saved] = readBook(serializeBook(book(q))).fills;
  assert.deepEqual(saved, q);
  const draft = memoryDraft(saved, saved.memoryDiagram);
  assert.deepEqual(applyMemoryDraft(saved, draft).memoryDiagram, q.memoryDiagram);
  draft.frames[1] = '  outer  ';
  draft.variables.reverse();
  const edited = applyMemoryDraft(saved, draft);
  assert.equal(saved.memoryDiagram.frames[1], 'append_item');
  const [student] = readBook(serializeBook(publicBook(book(edited)))).fills;
  assert.deepEqual(student.memoryDiagram.frames, ['__main__', 'outer', 'append_item']);
  assert.deepEqual(student.memoryDiagram.variables, [...q.memoryDiagram.variables].reverse());
  assert.doesNotMatch(JSON.stringify(student), /"answer"|"aliases"|"tolerance"/);
  assert.equal(incomplete(edited), false);

  const legacy = memoryDraft(memory, diagram);
  assert.deepEqual(applyMemoryDraft(memory, legacy).memoryDiagram, diagram);
  legacy.variables[0].frame = 0;
  const moduleOnly = fillSchema.parse(applyMemoryDraft(memory, legacy));
  assert.equal(moduleOnly.memoryDiagram.variables[0].frame, 0);
  assert.ok(!Object.hasOwn(moduleOnly.memoryDiagram, 'frames'));
});

test('Word and its draft editor reject invalid frames and duplicate names in the same frame', () => {
  function rejects(edit, message) {
    const q = structuredClone(memory);
    edit(q.memoryDiagram);
    assert.equal(fillSchema.safeParse(q).success, false);
    const draft = memoryDraft(memory, diagram);
    edit(draft);
    assert.throws(() => applyMemoryDraft(memory, draft), message);
  }
  for (const frames of [[], ['  '], ['x'.repeat(65)], Array(21).fill('recur')]) {
    rejects((d) => (d.frames = frames), /栈帧/);
  }
  for (const frame of [-1, 0.5, 1, '0', null]) {
    rejects((d) => (d.variables[1].frame = frame), /栈帧/);
  }
  rejects((d) => {
    d.frames = ['__main__', 'inner'];
    d.variables[1].frame = 2;
  }, /栈帧/);
  for (const frame of [0, 1]) {
    rejects((d) => {
      d.frames = ['__main__', 'inner'];
      if (frame === 1) d.variables[0].frame = 1;
      d.variables[1].name = ' a ';
      d.variables[1].frame = frame;
    }, /变量名/);
  }
  const draft = memoryDraft(memory, diagram);
  draft.frames = ['__main__', ...Array(19).fill('x'.repeat(64))];
  draft.variables[0].frame = 19;
  assert.ok(fillSchema.safeParse(applyMemoryDraft(memory, draft)).success);
});

test('teacher positions follow their nodes through structure edits and public Word round trips', () => {
  const q = structuredClone(memory);
  q.memoryDiagram.variables[1].position = { x: 0, y: 90.5 };
  q.memoryDiagram.objects[0].position = { x: 10_000, y: 0 };
  const [saved] = readBook(serializeBook(book(q))).fills;
  assert.deepEqual(saved, q);
  const draft = memoryDraft(saved, saved.memoryDiagram);
  draft.variables.shift();
  draft.objects.reverse();
  draft.objects[2].position.x = 211.75;
  assert.equal(saved.memoryDiagram.objects[0].position.x, 10_000);
  const edited = applyMemoryDraft(saved, draft);
  const [student] = readBook(serializeBook(publicBook(book(edited)))).fills;
  const { variables, objects } = student.memoryDiagram;
  assert.deepEqual(variables, [{ ...diagram.variables[1], position: { x: 0, y: 90.5 } }]);
  assert.deepEqual(objects[2], { ...diagram.objects[0], position: { x: 211.75, y: 0 } });
  assert.deepEqual(objects[0], diagram.objects[2]);
  assert.doesNotMatch(JSON.stringify(student), /"answer"|"aliases"|"tolerance"|"field"/);
  assert.deepEqual(gradeFill(edited, ['id7', 'id4', '1']), { score: 4, answers: ['1', '2', '3'] });
});

test('position metadata accepts only bounded finite coordinates and strips private properties', () => {
  for (const nodes of ['variables', 'objects']) {
    const q = structuredClone(memory);
    for (const n of [-1, 10000.01, NaN, Infinity, '5', undefined]) {
      for (const axis of ['x', 'y']) {
        q.memoryDiagram[nodes][0].position = { x: 1, y: 2, [axis]: n };
        assert.equal(fillSchema.safeParse(q).success, false);
      }
    }
    q.memoryDiagram[nodes][0].position = { x: 2, y: 1, answer: 'hidden' };
    assert.deepEqual(fillSchema.parse(q).memoryDiagram[nodes][0].position, { x: 2, y: 1 });
  }
});

test('Word accepts only editable memory diagrams with exactly one field per visible blank', () => {
  const { starterCode: _starterCode, ...withoutCode } = memory;
  assert.deepEqual(fillSchema.parse(withoutCode), withoutCode);
  for (const patch of [
    { memoryDiagram: undefined },
    { memoryDiagram: { ...diagram, objects: [] } },
    {
      memoryDiagram: { variables: [], objects: [diagram.objects[1]] },
      fields: [],
      points: 0,
    },
    { memoryDiagram: { ...diagram, listCount: { blankId: '1' } } },
    { memoryDiagram: { ...diagram, listCount: { blankId: '4' } } },
    { memoryDiagram: { ...diagram, listCount: '1' } },
    { fields: memory.fields.slice(0, 2), points: 3 },
    { fields: [memory.fields[0], memory.fields[1], memory.fields[1]] },
    { starterCode: 'x'.repeat(16001) },
    ...[{ statement: 'hidden' }, { answer: 'x'.repeat(1025) }].map((extra) => ({
      fields: memory.fields.map((field) => ({ ...field, ...extra })),
    })),
  ]) {
    assert.equal(fillSchema.safeParse({ ...memory, ...patch }).success, false);
  }
  for (const kind of ['fill', 'table']) {
    assert.equal(fillSchema.safeParse({ ...withoutCode, kind }).success, false);
  }
});

test('unresolved or duplicate object IDs can be saved as drafts but cannot be graded', () => {
  const q = structuredClone(memory);
  q.memoryDiagram.objects[0].id = { blankId: '4' };
  q.fields.push({ id: '4', points: 1, answer: 'id7' });
  q.points++;
  assert.equal(memoryReferenceError(q), undefined);
  assert.equal(incomplete(q), false);
  for (const [edit, message] of [
    [(draft) => (draft.fields[1].answer = 'id999'), /id999/],
    [(draft) => (draft.fields[0].answer = 'id888'), /id888/],
    [(draft) => (draft.memoryDiagram.objects[0].value[0] = 'id123'), /id123/],
    [(draft) => (draft.memoryDiagram.variables[0].reference = 'id456'), /id456/],
    [(draft) => (draft.fields[3].answer = ' ID3 '), /重复/],
    [(draft) => delete draft.fields[3].answer, /对象.*ID/],
  ]) {
    const draft = structuredClone(q);
    edit(draft);
    const [saved] = readBook(serializeBook(book(draft))).fills;
    assert.deepEqual(saved, draft);
    assert.match(memoryReferenceError(saved), message);
    assert.ok(incomplete(saved));
    assert.equal(gradeFill(saved, ['id4', 'id7', '1', 'id7']), undefined);
  }
  // Multiple names and list slots may point at the same object, including the list itself.
  q.memoryDiagram.objects[0].value[0] = 'ID7';
  q.memoryDiagram.objects[1].value = 'not a reference';
  assert.equal(incomplete(q), false);
  assert.equal(memoryReferenceError({ kind: 'table', fields: q.fields }), undefined);
});

// A single in-memory handout exercises the real publish/read/grade handlers offline.
test('students retrieve only the prompt and submit in field order against the saved handout', async () => {
  let row;
  const db = {
    user: {
      findUnique: ({ where }) => ({
        isActive: true,
        role: where.id === 'teacher' ? 'TEACHER' : 'USER',
      }),
    },
    course: {
      findUnique: () => ({
        id: 'course',
        ownerId: 'teacher',
        managers: [],
        teachingAssistants: [],
        externalBinding: null,
      }),
    },
    $queryRaw: () => [{ id: 'enrollment' }],
    coursePurchase: { findFirst: () => null },
    nativeWorkspaceFile: {
      create({ data }) {
        row = { ...data, revision: 1, updatedAt: new Date() };
        return row;
      },
      findUnique: () => row,
      findMany: () => [row],
    },
  };
  const scope = (accountId) => ({ accountId, courseId: 'course' });
  const file = { bucket: 'handout', id: 'handout:memory' };
  const upload = (q) =>
    writeWorkspaceFile(db, 'teacher', {
      ...scope('teacher'),
      ...file,
      expectedRevision: 0,
      destination: 'student',
      dataBase64: 'AA==',
      metadata: {
        name: 'memory.docx',
        savedAt: 42,
        kind: 'doc',
        folder: '讲义',
        byteLength: 1,
        localHandout: true,
        sharedHandout: true,
        activities: JSON.stringify(book(q)),
      },
    });
  const rejected = (request, status) =>
    assert.rejects(request, (e) => e instanceof WorkspaceApiError && e.status === status);
  await rejected(upload(prompt), 400);
  await rejected(upload({ ...memory, memoryDiagram: { ...diagram, listCount: '1' } }), 400);
  const invalid = structuredClone(memory);
  invalid.fields[1].answer = 'id999';
  await rejected(upload(invalid), 400);
  await upload(memory);
  const teacher = await readWorkspaceFiles(db, 'teacher', { ...scope('teacher'), ...file });
  assert.deepEqual(readBook(teacher.item.metadata.activities), book(memory));
  const directory = await readWorkspaceFiles(db, 'student', scope('student'));
  const opened = await readWorkspaceFiles(db, 'student', { ...scope('student'), ...file });
  for (const item of [directory.items[0], opened.item]) {
    assert.deepEqual(JSON.parse(item.metadata.activities), book(prompt));
  }
  const grade = (selected, extra = {}) =>
    submitWordChoice(db, 'student', {
      ...scope('student'),
      action: 'gradeWordFill',
      id: file.id,
      savedAt: 42,
      stem: memory.stem,
      selected,
      ...extra,
    });
  assert.deepEqual(await grade([' ID4 ', 'id7', '１']), { score: 4, answers: ['2', '1', '3'] });
  assert.deepEqual(await grade(['id4', '', '0']), { score: 2, answers: ['2'] });
  assert.deepEqual(await grade(['id7', 'id4', '0']), { score: 0, answers: [] });
  const drawing = {
    frames: ['__main__'],
    variables: [
      { name: 'b', frame: 0, reference: 'foo' },
      { name: 'a', frame: 0, reference: 'foo' },
    ],
    objects: [
      { id: 'r', pythonType: 'int', value: '4' },
      { id: 'foo', pythonType: 'list', value: ['s', 'r'] },
      { id: 's', pythonType: 'int', value: '3' },
    ],
    listCount: '1',
  };
  const marked = await grade([], { drawing });
  assert.deepEqual(marked, gradeFill(memory, [], drawing));
  assert.equal(marked.score, 4);
  assert.doesNotMatch(JSON.stringify(marked), /id7|id3|id4|aliases|tolerance/);
  const split = structuredClone(drawing);
  split.variables[0].reference = 'bar';
  split.objects.push({ ...split.objects[1], id: 'bar' });
  const wrong = await grade([], { drawing: split });
  assert.equal(wrong.score, 1);
  assert.match(wrong.feedback, /同一对象/);
  assert.doesNotMatch(JSON.stringify(wrong), /id7|id3|id4/);
  await rejected(grade([], { drawing, savedAt: 41 }), 409);
  await rejected(grade([], { drawing, accountId: 'teacher' }), 403);
  await rejected(grade([], { drawing, action: 'gradeWordChoice' }), 400);
  await rejected(grade(['x'], { drawing }), 400);
  await rejected(grade([], { drawing: { ...drawing, score: 4 } }), 400);
  await rejected(
    grade([], { drawing: { ...drawing, objects: Array(33).fill(drawing.objects[0]) } }),
    400,
  );
  await rejected(grade(['id4']), 400);
  await rejected(grade(['', '', '']), 400);
  await rejected(grade(['id4', 'id7', '1'], { savedAt: 41 }), 409);
  await rejected(grade(['id4', 'id7', '1'], { accountId: 'teacher' }), 403);
});
