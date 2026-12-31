import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { problemWordFile, readProblemWord } = load(
  '../../apps/native/src/components/problem-bank/problem-word.ts',
);
const { wordDocument } = load('../../apps/native/src/ai/workspace-word.ts');
Object.assign(globalThis, { DOMParser, XMLSerializer });
Document.prototype.querySelector = function (name) {
  return this.getElementsByTagName(name)[0] ?? null;
};
Element.prototype.append = function (...nodes) {
  for (const node of nodes) this.appendChild(node);
};
Element.prototype.remove = function () {
  this.parentNode.removeChild(this);
};
Element.prototype.prepend = function (node) {
  this.insertBefore(node, this.firstChild);
};
function appendText(paragraph, value) {
  const element = (tag) =>
    paragraph.ownerDocument.createElementNS(paragraph.namespaceURI, 'w:' + tag);
  const run = element('r'),
    text = element('t');
  text.textContent = value;
  run.append(text);
  paragraph.append(run);
}
async function open(content, grading) {
  const source = await problemWordFile(content, grading);
  const { body, zip, doc } = await wordDocument(source.file);
  const rows = structuredClone(source.rows);
  const save = async () => {
    zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
    return readProblemWord(
      source,
      new Blob([await zip.generateAsync({ type: 'arraybuffer' })]),
      rows,
      content,
      grading,
    );
  };
  return {
    rows,
    body,
    save,
    replace(from, to) {
      const text = Array.from(body.getElementsByTagNameNS('*', 't')).find(
        (t) => t.textContent === from,
      );
      assert.ok(text, from);
      text.textContent = to;
    },
  };
}
const choice = {
  type: 'choice',
  stem: 'Pick one',
  options: [
    { id: 'x', label: 'Alpha' },
    { id: 'y', label: 'Beta' },
  ],
  selectionMode: 'single',
};
const key = { type: 'choice', correctOptionIds: ['y'], analysis: 'private-key' };
test('shared Word edits preserve question ids, private keys, metadata and multipart boundaries', async () => {
  const content = {
    type: 'multipart',
    stem: 'First',
    parts: [
      { label: 'a', points: 2, content: choice },
      {
        label: 'b',
        points: 5,
        content: { type: 'proof', stem: 'Explain $x^2$.', handoutAnswerSize: 'small' },
      },
    ],
  };
  const grading = {
    type: 'multipart',
    parts: [
      { label: 'a', grading: key },
      {
        label: 'b',
        grading: { type: 'proof', referenceProof: 'private-proof', rubric: 'private-rubric' },
      },
    ],
  };
  const { body, rows, save, replace } = await open(content, grading);
  assert.doesNotMatch(body.textContent, /private-/);
  assert.deepEqual(await save(), { content, grading });
  replace('Alpha', 'New option');
  replace('First', 'Second');
  rows[0].answers = [rows[0].options[0]];
  rows[1].fields[0].answer = 'New proof';
  const next = await save();
  assert.equal(next.content.stem, 'Second');
  assert.deepEqual(next.content.parts[0].content.options[0], { id: 'x', label: 'New option' });
  assert.deepEqual(next.grading.parts[0].grading.correctOptionIds, ['x']);
  assert.equal(next.grading.parts[1].grading.referenceProof, 'New proof');
  assert.equal(next.grading.parts[1].grading.rubric, 'private-rubric');
  assert.equal(content.parts[0].content.options[0].label, 'Alpha');
  replace('小问 (b)', '小问 (c)');
  await assert.rejects(save, /错位/);
});
test('code and reference edits retain public tests and private grading details', async () => {
  const content = {
    type: 'code',
    stem: 'Implement `f` now',
    starterCode: 'def f():',
    publicTests: [{ expression: 'f()', expected: '1' }],
  };
  const grading = { type: 'code', solutionCode: 'return 1', analysis: 'private-key' };
  const { rows, body, save, replace } = await open(content, grading);
  assert.doesNotMatch(body.textContent, /private-key|return 1/);
  replace(' now', ' please');
  rows[0].starterCode = 'def f(): pass';
  rows[0].fields[0].answer = 'def f(): return 1';
  const next = await save();
  assert.deepEqual(next.content, {
    ...content,
    stem: 'Implement `f` please',
    starterCode: rows[0].starterCode,
  });
  assert.equal(next.grading.solutionCode, rows[0].fields[0].answer);
});
test('blank identifiers cannot be silently dropped or reassigned', async () => {
  const content = { type: 'fill_blank', stemTemplate: 'Fill {{x}}', blanks: [{ id: 'x' }] };
  const grading = { type: 'fill_blank', blanks: [{ id: 'x', acceptedAnswers: ['test'] }] };
  const { replace, save } = await open(content, grading);
  assert.deepEqual(await save(), { content, grading });
  replace('Fill {{x}}', 'Fill {{other}}');
  await assert.rejects(save, /空位/);
});
test('table prompts use Word cells, preserving grading keys and rejecting reordered rows', async () => {
  const content = {
    type: 'table',
    stem: 'Complete',
    columns: [
      { id: 'a', role: 'given', header: 'Input', cellKind: 'text' },
      { id: 'b', role: 'answer', header: 'Output', cellKind: 'text' },
    ],
    rows: [
      { id: 'r1', cells: { a: 'Alpha' } },
      { id: 'r2', cells: { a: 'Beta' } },
    ],
  };
  const grading = {
    type: 'table',
    cells: [{ rowId: 'r1', colId: 'b', acceptedAnswers: ['private-key'] }],
  };
  const { replace, body, save } = await open(content, grading);
  assert.doesNotMatch(body.textContent, /private-key/);
  assert.deepEqual(await save(), { content, grading });
  const tableEnd = Array.from(body.children).find(
    (p, i, nodes) => nodes[i - 1]?.localName === 'tbl',
  );
  appendText(tableEnd, 'Text after grid');
  assert.deepEqual(await save(), { content, grading });
  replace('Alpha', 'Changed');
  const next = await save();
  assert.equal(next.content.rows[0].cells.a, 'Changed');
  assert.deepEqual(next.grading, grading);
  const { insertAnswerTable, answerTableCells } = load(
    '../../apps/native/src/components/chat-rich/word-table-answer.ts',
  );
  const { tableCellKey } = load('../../lib/problem-bank/table-problem.ts');
  const original = body.getElementsByTagNameNS('*', 'tbl')[0];
  const input = original.getElementsByTagNameNS('*', 'gridCol')[1];
  input.setAttributeNS(input.namespaceURI, 'w:w', '2700');
  const slot = tableCellKey('r1', 'b');
  const sheet = await wordDocument();
  const table = await insertAnswerTable(
    sheet,
    { content: next.content, original, cells: { [slot]: 'Typed' } },
    8640,
    false,
  );
  assert.equal(
    table.getElementsByTagNameNS('*', 'gridCol')[1].getAttributeNS(input.namespaceURI, 'w'),
    '2700',
  );
  assert.match(table.textContent, /Changed/);
  assert.equal(answerTableCells(sheet.body, next.content).get(slot).textContent, 'Typed');
  assert.doesNotMatch(original.textContent, /Typed/);
  const narrow = await insertAnswerTable(
    await wordDocument(),
    { content: next.content, original, cells: {} },
    5400,
    false,
  );
  const widths = (table) =>
    Array.from(table.getElementsByTagNameNS('*', 'gridCol'), (col) =>
      Number(col.getAttributeNS(input.namespaceURI, 'w')),
    );
  const total = (table) => widths(table).reduce((a, b) => a + b, 0);
  assert.equal(total(narrow), 5400);
  assert.ok(Math.abs(widths(narrow)[1] / 5400 - widths(original)[1] / total(original)) < 0.001);
  const [, a, b] = Array.from(body.getElementsByTagNameNS('*', 'tr'));
  a.parentNode.insertBefore(b, a);
  await assert.rejects(save, /行列/);
});

test('an added option uses its displayed letter without changing existing ids', async () => {
  const { body, rows, save } = await open(choice, key);
  const [q] = rows;
  const paragraphs = Array.from(body.children);
  const extra = paragraphs[2].cloneNode(true);
  extra.setAttributeNS(
    'http://schemas.microsoft.com/office/word/2010/wordml',
    'w14:paraId',
    '3FFF0001',
  );
  extra.getElementsByTagNameNS('*', 't')[0].textContent = 'Gamma';
  body.insertBefore(extra, paragraphs[3]);
  q.options.push('3FFF0001');
  q.answers = ['3FFF0001'];
  const { content, grading } = await save();
  assert.deepEqual(content.options, [...choice.options, { id: 'C', label: 'Gamma' }]);
  assert.deepEqual(grading.correctOptionIds, ['C']);
});

const { openProblemWord, saveProblemWord } = load(
  '../../apps/native/src/components/problem-bank/problem-word.ts',
);
const { problemWordSchema } = load('../../lib/problem-bank/word-source.ts');
test('body text after a choice or reserved answer survives without entering the stem or key', async () => {
  const content = {
    type: 'multipart',
    stem: 'Shared',
    parts: [
      { label: 'a', content: choice, points: 3 },
      { label: 'b', content: { type: 'proof', stem: 'Explain' }, points: 4 },
    ],
  };
  const grading = {
    type: 'multipart',
    parts: [
      { label: 'a', grading: key },
      { label: 'b', grading: { type: 'proof', referenceProof: 'private-proof' } },
    ],
  };
  const source = await problemWordFile(content, grading);
  const { body, doc, zip, element: w } = await wordDocument(source.file);
  const ns = 'http://schemas.microsoft.com/office/word/2010/wordml';
  const [a, b] = source.rows.map((row) =>
    Array.from(body.children).find((p) => p.getAttributeNS(ns, 'paraId') === row.after),
  );
  appendText(a, 'After choice');
  const line = w('p');
  line.setAttributeNS(ns, 'w14:paraId', '3FFF0001');
  appendText(line, 'After proof');
  body.insertBefore(line, b.nextSibling);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const file = new Blob([await zip.generateAsync({ type: 'arraybuffer' })]);
  const saved = await saveProblemWord(source, file, source.rows, content, grading);
  assert.deepEqual(saved.content, content);
  assert.deepEqual(saved.grading, grading);
  const [, first, second] = saved.wordFile.index.parts;
  assert.equal(first.after + 1, second.start);
  const opened = await openProblemWord(saved.wordFile, content, grading);
  const original = await wordDocument(opened.file);
  assert.equal(original.body.children[first.after].textContent, 'After choice');
  assert.equal(original.body.children[second.after + 1].textContent, 'After proof');
  assert.deepEqual(
    await saveProblemWord(opened, opened.file, opened.rows, content, grading),
    saved,
  );
});

test('the saved Word bytes survive repeated openings, with layout and private grading separate', async () => {
  const content = {
    type: 'multipart',
    stem: 'Shared',
    parts: [
      { label: 'a', content: choice, points: 3 },
      { label: 'b', content: { type: 'proof', stem: 'Explain' }, points: 4 },
    ],
  };
  const grading = {
    type: 'multipart',
    parts: [
      { label: 'a', grading: key },
      { label: 'b', grading: { type: 'proof', referenceProof: 'not for the reader' } },
    ],
  };
  const source = await problemWordFile(content, grading);
  const { body, doc, zip, element: w } = await wordDocument(source.file);
  body.getElementsByTagNameNS('*', 'pPr')[0].append(w('jc', { val: 'center' }));
  body.getElementsByTagNameNS('*', 'rPr')[0].append(w('color', { val: 'E82217' }));
  body.getElementsByTagNameNS('*', 'sectPr')[0].append(w('pgMar', { left: '1357' }));
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const file = new Blob([await zip.generateAsync({ type: 'arraybuffer' })]);
  const next = await saveProblemWord(source, file, source.rows, content, grading);
  const saved = problemWordSchema.parse(JSON.parse(JSON.stringify(next.wordFile)));
  assert.equal(saved.index.parts.length, 3);
  assert.doesNotMatch(
    JSON.stringify(saved.index),
    /private-key|correctOption|answer|not for the reader/,
  );
  assert.doesNotMatch(new XMLSerializer().serializeToString(doc), /private-key|not for the reader/);
  const opened = await openProblemWord(saved, next.content, next.grading);
  assert.deepEqual(await opened.file.arrayBuffer(), await file.arrayBuffer());
  assert.deepEqual(opened.rows, source.rows);
  const again = await saveProblemWord(opened, opened.file, opened.rows, next.content, next.grading);
  assert.deepEqual(again.wordFile, next.wordFile);
  assert.deepEqual(again.grading, grading);
  await assert.rejects(
    openProblemWord({ ...saved, index: { ...saved.index, parts: [] } }, content, grading),
  );
});

test(
  'Word draft, publication, restricted reads, copy and rollback use the same immutable file',
  {
    skip: process.env.SYNTARA_TEST_EXAM_POSTGRES !== '1',
  },
  async (t) => {
    const { temporaryWorkspacePostgres } = await import('./temporary-workspace-postgres.mjs');
    const { fileURLToPath } = await import('node:url');
    const { execFileSync } = await import('node:child_process');
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const previous = process.env;
    process.env = {
      PATH: previous.PATH,
      HOME: '/tmp',
      LC_ALL: 'C',
      TMPDIR: previous.TMPDIR || '/tmp',
      NODE_ENV: 'test',
      CHECKPOINT_DISABLE: '1',
    };
    t.after(() => {
      process.env = previous;
    });
    let db;
    const { sql, datasourceUrl } = temporaryWorkspacePostgres(t, () => db?.$disconnect());
    const socket = new URL(datasourceUrl).searchParams.get('host');
    assert.match(socket, /^\/tmp\/syn-workspace-/);
    process.env.DATABASE_URL = datasourceUrl;
    process.env.HOME = socket;
    sql('-c', 'CREATE EXTENSION vector');
    execFileSync(
      root + 'node_modules/.bin/prisma',
      ['db', 'push', '--skip-generate', '--schema', root + 'prisma/schema.prisma'],
      { cwd: root, stdio: 'pipe' },
    );
    const jiti = createJiti(import.meta.url, { alias: { '@': root } });
    const server = (name) => jiti.import(root + 'lib/server/' + name + '.ts');
    db = (await server('prisma-safe')).getOptionalPrisma();
    const { readStoredProblemWord, storeProblemWord, copyProblemWord } =
      await server('problem-word');
    const { stageContent, readManagedCourseProblems } = await server('course-content-drafts');
    const { readNativeProblems } = await server('native-problem-sync');
    const { releaseCourseVersion } = await server('store-course-layers');
    await db.user.createMany({
      data: [
        { id: 'owner', role: 'TEACHER', isActive: true },
        { id: 'student', isActive: true },
      ],
    });
    const courseId = 'test';
    await db.course.create({ data: { id: courseId, ownerId: 'owner', name: 'Word', tags: [] } });
    await db.courseEnrollment.create({ data: { courseId, userId: 'student' } });
    const id = 'p1';
    const grading = { type: 'short_answer', referenceAnswer: 'Private solution' };
    const content = { type: 'short_answer', stem: 'Question' };
    await db.notebookProblem.create({
      data: {
        id,
        courseId,
        title: 'Word test',
        type: 'short_answer',
        status: 'published',
        order: 0,
        tags: [],
        publicContentJson: content,
        gradingJson: grading,
      },
    });
    const editor = await problemWordFile(content, grading);
    const { wordFile } = await saveProblemWord(editor, editor.file, editor.rows, content, grading);
    const stage = (wordSource, file = wordFile) =>
      db.$transaction(async (tx) => {
        await stageContent(tx, 'owner', courseId, 'problems', id, {
          publicContent: { ...content, wordSource },
          grading,
          status: 'published',
        });
        await storeProblemWord(tx, courseId, id, wordSource, file);
      });
    const read = (actor, source) => readStoredProblemWord(db, actor, courseId, id, source);
    const a = crypto.randomUUID(),
      b = crypto.randomUUID();
    await stage(a);
    assert.equal(
      (await readManagedCourseProblems(db, 'owner', courseId)).problems[0].publicContent.wordSource,
      a,
    );
    assert.equal((await read('owner', a)).docx, wordFile.docx);
    await assert.rejects(read('student', a), (e) => e.status === 404);
    await releaseCourseVersion(db, courseId, 'owner');
    assert.equal(
      (await readNativeProblems(db, 'student', courseId, null)).problems[0].publicContent
        .wordSource,
      a,
    );
    assert.equal((await read('student', a)).docx, wordFile.docx);
    await assert.rejects(stage(b, { ...wordFile, docx: 'UEsD' }), (e) => e.status === 400);
    assert.equal(await db.courseContentDraft.count(), 0);
    await stage(b);
    await assert.rejects(read('student', b), (e) => e.status === 404);
    assert.equal((await read('student', a)).docx, wordFile.docx);
    await db.$transaction((tx) => copyProblemWord(tx, courseId, id, courseId, 'p2', a));
    assert.equal((await readStoredProblemWord(db, 'owner', courseId, 'p2', a)).docx, wordFile.docx);
    await releaseCourseVersion(db, courseId, 'owner');
    await assert.rejects(read('student', a), (e) => e.status === 404);
    assert.equal((await read('student', b)).docx, wordFile.docx);
  },
);

test('all bank parts expose the shared Word question tools after creation and reopen', async () => {
  const parts = [
    choice,
    { type: 'proof', stem: 'Prove' },
    { type: 'calculation', stem: 'Calculate' },
    { type: 'short_answer', stem: 'Explain' },
    { type: 'code', stem: 'Run' },
    { type: 'fill_blank', stemTemplate: 'Fill {{value}}', blanks: [{ id: 'value' }] },
    {
      type: 'table',
      stem: 'Fill',
      columns: [
        { id: 'a', role: 'given', header: 'A' },
        { id: 'b', role: 'answer', header: 'B' },
      ],
      rows: [{ id: 'r', cells: { a: 'printed' } }],
    },
  ];
  const content = {
    type: 'multipart',
    stem: 'Shared',
    parts: parts.map((content, i) => ({ label: String(i), content, points: 1 })),
  };
  const grading = {
    type: 'multipart',
    parts: parts.map(({ type }, i) => ({
      label: String(i),
      grading: type === 'choice' ? key : { type },
    })),
  };
  const source = await problemWordFile(content, grading);
  assert.deepEqual(
    source.rows.map((q) => q.kind ?? 'choice'),
    ['choice', 'short_answer', 'short_answer', 'short_answer', 'code', 'fill', 'table'],
  );
  assert.equal(source.rows[5].fields[0].id, 'value');
  const table = source.rows[6];
  const binding = source.bindings.get(table.stem);
  assert.equal(binding.cells.get(source.pieces.at(-1).grid[1][1].id), 'r:b');
  assert.equal(table.fields[0].id, 'r:b');
  const saved = await saveProblemWord(source, source.file, source.rows, content, grading);
  const again = await openProblemWord(saved.wordFile, saved.content, saved.grading);
  assert.deepEqual(again.rows, source.rows);
  assert.deepEqual(again.bindings, source.bindings);
});

test('a single new answer cell keeps the adjacent given and grades private answers on reopen', async () => {
  const { notebookProblemPublicTableSchema, notebookProblemGradingTableSchema } = load(
    '../../lib/problem-bank/schema.ts',
  );
  const { tableAnswerKeys, matchTableCellLocally } = load(
    '../../lib/problem-bank/table-problem.ts',
  );
  const { answerTableCells, insertAnswerTable } = load(
    '../../apps/native/src/components/chat-rich/word-table-answer.ts',
  );
  const content = notebookProblemPublicTableSchema.parse({
    type: 'table',
    stem: 'Complete',
    columns: [
      { id: 'a', role: 'given', header: 'In' },
      { id: 'b', role: 'answer', header: 'Out' },
    ],
    rows: [
      { id: 'x', cells: { a: 'secret' } },
      { id: 'y', cells: { a: 'visible' } },
    ],
    translations: {
      'zh-CN': {
        tableCells: [
          { rowId: 'x', colId: 'a', value: '秘密' },
          { rowId: 'y', colId: 'a', value: '示例' },
        ],
      },
    },
  });
  const grading = {
    type: 'table',
    cells: [
      { rowId: 'y', colId: 'b', acceptedAnswers: ['99'], matcher: 'output', points: 0.5 },
      { rowId: 'x', colId: 'b', acceptedAnswers: [], matcher: 'run_check', check: '{answer} > 1' },
    ],
  };
  const source = await problemWordFile(content, grading);
  const { body, doc, zip } = await wordDocument(source.file);
  const rows = structuredClone(source.rows);
  rows[0].fields.unshift({ id: 'x:a', points: 1, answer: 'secret' });
  Object.assign(rows[0].fields[2], {
    answer: '42',
    aliases: ['forty-two'],
    tolerance: 0.1,
    points: 1.5,
  });
  await assert.rejects(saveProblemWord(source, source.file, rows, content, grading), /答题格/);
  const text = Array.from(body.getElementsByTagNameNS('*', 't')).find(
    (t) => t.textContent === 'secret',
  );
  text.textContent = '';
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const file = new Blob([await zip.generateAsync({ type: 'arraybuffer' })]);
  const saved = await saveProblemWord(source, file, rows, content, grading);
  assert.doesNotMatch(
    JSON.stringify([saved.content, saved.wordFile.index]),
    /secret|秘密|forty-two/,
  );
  const next = notebookProblemPublicTableSchema.parse(saved.content);
  assert.deepEqual(tableAnswerKeys(next), ['x:a', 'x:b', 'y:b']);
  const keys = notebookProblemGradingTableSchema.parse(saved.grading);
  assert.deepEqual(keys.cells[1], grading.cells[1]);
  assert.equal(keys.cells[0].points, 1.5);
  assert.equal(matchTableCellLocally(keys.cells[0], '42.05'), true);
  assert.equal(matchTableCellLocally(keys.cells[0], 'forty-two'), true);
  assert.equal(matchTableCellLocally(keys.cells[0], '42.2'), false);
  const again = await openProblemWord(saved.wordFile, next, keys);
  assert.equal(again.rows[0].fields[0].answer, 'secret');
  assert.equal(again.rows[0].fields[2].answer, '42');
  const paper = await wordDocument();
  const table = await insertAnswerTable(
    paper,
    { content: next, cells: {}, original: body.getElementsByTagNameNS('*', 'tbl')[0] },
    9360,
    false,
  );
  assert.match(table.textContent, /visible/);
  assert.doesNotMatch(table.textContent, /secret|forty-two/);
  assert.deepEqual([...answerTableCells(paper.body, next).keys()], tableAnswerKeys(next));
  const restored = structuredClone(again.rows);
  restored[0].fields.shift();
  const unmarked = await saveProblemWord(again, again.file, restored, next, keys);
  assert.deepEqual(tableAnswerKeys(unmarked.content), ['x:b', 'y:b']);
  assert.equal(unmarked.grading.cells.length, 2);
});

test('inline bank blanks keep their IDs and grader metadata, including a new field', async () => {
  const content = {
    type: 'fill_blank',
    stemTemplate: 'Fill {{foo}}',
    blanks: [{ id: 'foo', placeholder: 'number', answerKind: 'number' }],
  };
  const grading = {
    type: 'fill_blank',
    blanks: [{ id: 'foo', acceptedAnswers: ['123'], caseSensitive: true }],
  };
  const { rows, save, replace } = await open(content, grading);
  Object.assign(rows[0].fields[0], { answer: '42', tolerance: 0.01, aliases: ['42.0'] });
  rows[0].fields.push({ id: '1', answer: 'private', points: 1 });
  replace('Fill {{foo}}', 'Fill {{foo}} and {{1}}');
  const next = await save();
  assert.deepEqual(next.content.blanks, [...content.blanks, { id: '1' }]);
  assert.deepEqual(next.grading.blanks[0], {
    id: 'foo',
    acceptedAnswers: ['42', '42.0'],
    caseSensitive: true,
    tolerance: 0.01,
    matcher: 'numeric_tolerance',
  });
  assert.deepEqual(next.grading.blanks[1].acceptedAnswers, ['private']);
  assert.doesNotMatch(JSON.stringify(next.content), /private|42/);
});

const { tableAnswerTargets, updateField } = load(
  '../../apps/native/src/components/word-editor/blank-marks.ts',
);

test('editing a grid answer by paragraph keeps the key out of the student Word and preserves the grading rule', async () => {
  const content = {
    type: 'table',
    stem: 'Complete the table',
    columns: [
      { id: 'in', header: 'Input', role: 'given' },
      { id: 'out', header: 'Output', role: 'answer', answerRowIds: ['second'] },
    ],
    rows: [
      { id: 'first', cells: { in: 'sample', out: 'given' } },
      { id: 'second', cells: { in: 'question' } },
    ],
  };
  const grading = {
    type: 'table',
    cells: [
      {
        rowId: 'second',
        colId: 'out',
        matcher: 'output',
        points: 2,
        acceptedAnswers: ['original', 'alias'],
      },
    ],
  };
  const source = await problemWordFile(content, grading);
  const q = source.rows[0];
  const target = tableAnswerTargets(source.rows, source.bindings);
  const grid = source.pieces[0].grid;
  for (const cell of [grid[0][1], grid[1][1], grid[2][0]])
    assert.equal(target(cell.id, undefined, ''), undefined);
  const actual = target(grid[2][1].id, undefined, '');
  assert.deepEqual(actual, { stem: q.stem, field: 'second:out', bank: true });
  const revised = updateField(
    q,
    q.fields.find((f) => f.id === actual.field),
    { answer: 'private-value' },
  );
  const saved = await saveProblemWord(source, source.file, [revised], content, grading);
  assert.doesNotMatch(
    JSON.stringify([saved.content, saved.wordFile.index]),
    /private-value|original|alias/,
  );
  const reopened = await openProblemWord(saved.wordFile, saved.content, saved.grading);
  const { body } = await wordDocument(reopened.file);
  assert.match(body.textContent, /given/);
  assert.doesNotMatch(body.textContent, /private-value|original|alias/);
  assert.equal(reopened.rows[0].fields[0].answer, 'private-value');
  assert.deepEqual(saved.grading.cells[0], {
    ...grading.cells[0],
    acceptedAnswers: ['private-value', 'alias'],
  });
});

test('handout answer cells use the owning question and never cover plain or undeclared cells', () => {
  const rows = ['a', 'b'].map((stem) => ({
    stem,
    kind: 'table',
    fields: [{ id: '1', answer: stem }],
  }));
  const target = tableAnswerTargets(rows);
  for (const { stem } of rows)
    assert.deepEqual(target('p', stem, '〔空1〕'), { stem, field: '1', bank: false });
  assert.equal(target('p', undefined, '〔空1〕'), undefined);
  assert.equal(target('p', 'b', '〔空2〕'), undefined);
  assert.equal(target('p', 'a', '示例'), undefined);
});

test('private Word blank points survive save and reopen and weight single and multipart grading', async () => {
  const content = {
    type: 'fill_blank',
    stemTemplate: 'Fill {{left}} and {{right}}',
    blanks: [{ id: 'left' }, { id: 'right' }],
  };
  const grading = {
    type: 'fill_blank',
    blanks: [
      { id: 'left', acceptedAnswers: ['a'] },
      { id: 'right', acceptedAnswers: ['b'] },
    ],
  };
  const { rows, save } = await open(content, grading);
  rows[0].fields[1].points = 1.5;
  const next = await save();
  const { notebookProblemGradingFillBlankSchema } = load('../../lib/problem-bank/schema.ts');
  const keys = notebookProblemGradingFillBlankSchema.parse(next.grading);
  const reopened = await problemWordFile(next.content, keys);
  assert.equal(reopened.bindings.get(reopened.rows[0].stem).fixedPoints, false);
  assert.deepEqual(
    reopened.rows[0].fields.map((f) => f.points),
    [1, 1.5],
  );
  assert.deepEqual(next.content.blanks, content.blanks);
  const { gradeLocalProblem } = load('../../apps/native/src/data/local-problem-grading.ts');
  const { gradeLocalPart } = load('../../apps/native/src/data/multipart-problem.ts');
  const { wordAttemptData } = load(
    '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
  );
  const question = { type: 'fill_blank', publicContent: next.content, grading: keys };
  const answer = { kind: 'blanks', blanks: { left: 'x', right: 'b' } };
  const result = gradeLocalProblem(question, answer);
  assert.equal(result.score, 0.6);
  assert.equal(gradeLocalPart(question, { ...question, content: next.content }, answer).score, 0.6);
  assert.deepEqual(wordAttemptData({ ...result, answer }, question).marks, {
    left: false,
    right: true,
  });
});
