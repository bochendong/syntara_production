import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const load = (name) => jiti.import('@/lib/server/notebook-problems/' + name + '.ts');

// Keep the provider and its database dependencies out of these offline tests.
async function loadBatchHelpers() {
  const id = jiti.resolve('@/lib/ai/llm');
  const original = jiti.cache[id];
  jiti.cache[id] = {
    loaded: true,
    exports: { callLLM: () => assert.fail('Unexpected model request') },
  };
  try {
    return await load('import.core.llm');
  } finally {
    if (original) jiti.cache[id] = original;
    else delete jiti.cache[id];
  }
}
const { alignExamBatch } = await loadBatchHelpers();
const { normalizeCandidateDraft } = await load('import.core.drafts');
const { normalizeTitle, isWeakProblemTitle } = await load('import.core.heuristic');
const { restructureMultipartDrafts } = await load('import.multipart');
const { verifyImportedTableDrafts } = await load('table-verify');
const { evaluateNotebookTableProblem } = await load('table-evaluate');
const pdf = (raw) => {
  const draft = normalizeCandidateDraft(raw, 'pdf');
  assert.equal(draft.type, raw.type, draft.validationErrors.join('\n'));
  assert.notEqual(draft.sourceMeta.importMode, 'fallback', draft.validationErrors.join('\n'));
  return draft;
};

const outline = (index, labels = []) => ({ index, subparts: labels.map((label) => ({ label })) });
const indexed = (scaffoldIndex, labels = []) => ({
  sourceMeta: { scaffoldIndex },
  publicContent: { parts: labels.map((label) => ({ label })) },
});

test('batches follow the outline and preserve each question’s own metadata', () => {
  const first = indexed(8, ['a', ' (b) ']);
  first.sourceMeta.figureCrops = [{ page: 3, part: 'a' }];
  const second = indexed(11);
  const input = [second, first];
  const plan = [outline(8, ['(a)', 'b']), outline(11)];
  const result = alignExamBatch(input, plan);
  assert.equal(result[0], first);
  assert.equal(result[1], second);
  assert.equal(input[0], second);
  const unnumbered = { title: 'Only item' };
  assert.deepEqual(alignExamBatch([unnumbered], [outline(8)]), [unnumbered]);
  assert.throws(() => alignExamBatch([second], [outline(8)]), /scaffoldIndex/);
});

test('shared passages do not merge distinct outline entries or erase later figures', () => {
  const passage =
    'Read the same description before answering the two independent questions. '.repeat(3);
  const questions = [1, 2].map((index) => ({
    draftId: 'reading-' + index,
    source: 'pdf',
    title: 'Reading ' + index,
    type: 'choice',
    publicContent: {
      type: 'choice',
      stem: passage + '\n\nWhich event happened ' + (index === 1 ? 'first?' : 'last?'),
    },
    grading: { type: 'choice', correctOptionIds: ['a'] },
    sourceMeta: {
      scaffoldIndex: index,
      topLevelLabel: 'Reading',
      pageStart: index,
      pageEnd: index * 2,
      marks: index * 2,
      figureCrops: index === 2 ? [{ page: 4, box: [40, 80, 920, 520] }] : [],
    },
    validationErrors: [],
  }));
  const before = structuredClone(questions);
  assert.deepEqual(restructureMultipartDrafts(questions).drafts, before);
  const flat = before.map((d, i) => ({ ...d, sourceMeta: { topLevelLabel: String(i + 1) } }));
  assert.deepEqual(restructureMultipartDrafts(flat).drafts, flat);
});

test('extra, missing, duplicate, unnumbered and renumbered drafts cannot mask each other', () => {
  const plan = [outline(8), outline(11)];
  for (const ids of [[8], [8, 11, 12], [8, 8], [11, 11], [8, undefined], ['8', 11], [8, 12]]) {
    assert.throws(
      () =>
        alignExamBatch(
          ids.map((id) => indexed(id)),
          plan,
        ),
      /drafts|scaffoldIndex/,
    );
  }
  for (const labels of [[], ['a'], ['a', 'a'], ['b', 'a'], ['a', 'c'], ['a', 'b', 'c']]) {
    assert.throws(() => alignExamBatch([indexed(8, labels)], [outline(8, ['a', 'b'])]), /subparts/);
  }
});

test('a missing index on a single question cannot turn an empty record into a draft', () => {
  for (const empty of [null, undefined, '', 0, [], {}, { sourceMeta: {} }]) {
    assert.throws(() => alignExamBatch([empty], [outline(8)]), /draft/i);
  }
});

test('descriptive exam titles survive up to the display limit, while prompts remain weak', () => {
  const title = 'Counting the distinct routes through a network of train stations';
  assert.equal(normalizeTitle(title, 'choice'), title);
  assert.equal(isWeakProblemTitle('A'.repeat(80), 'proof'), false);
  assert.equal(isWeakProblemTitle('A'.repeat(81), 'proof'), true);
  assert.equal(
    isWeakProblemTitle('Prove that every route visits the terminal station', 'proof'),
    true,
  );
  assert.equal(isWeakProblemTitle('Multiple Choice', 'choice'), true);
});

function written(type = 'short_answer') {
  return {
    type,
    title: 'Route planning',
    points: 5,
    publicContent: {
      type,
      stem: 'Discuss your route.\n(a) Describe the steps.\n(b) Justify the choice.',
    },
    grading: {
      type,
      ...(type === 'proof'
        ? { referenceProof: 'By induction.' }
        : { referenceAnswer: 'Take the direct route.' }),
      analysis: 'Private reasoning.',
      rubricCriteria: [
        { id: 'steps', points: 2, description: 'List the steps' },
        { id: 'reason', points: 3, description: 'Justify the route' },
      ],
    },
  };
}

function group(...items) {
  const labels = items.map((_, index) => String.fromCharCode(97 + index));
  return {
    type: 'multipart',
    title: 'Connected tasks',
    publicContent: {
      type: 'multipart',
      stem: 'Complete the tasks.',
      parts: items.map((item, i) => ({
        label: labels[i],
        points: item.points,
        content: item.publicContent,
      })),
    },
    grading: {
      type: 'multipart',
      parts: items.map((item, i) => ({ label: labels[i], grading: item.grading })),
    },
  };
}

test('a complete written response keeps its entire rubric and reference through multipart repair', () => {
  for (const type of ['short_answer', 'proof']) {
    const draft = pdf(written(type));
    assert.deepEqual(draft.validationErrors, []);
    const snapshot = structuredClone(draft);
    assert.deepEqual(restructureMultipartDrafts([draft]), { drafts: [snapshot], warnings: [] });
    const incomplete = written(type);
    delete incomplete.grading.rubricCriteria;
    const [split] = restructureMultipartDrafts([pdf(incomplete)]).drafts;
    assert.equal(split.type, 'multipart');
    assert.deepEqual(
      split.publicContent.parts.map((p) => p.label),
      ['a', 'b'],
    );
  }
});

test('PDF answers and analysis stay in grading, including parts, without changing manual imports', () => {
  for (const type of ['short_answer', 'proof']) {
    const raw = written(type);
    const draft = pdf(raw);
    assert.equal(draft.publicContent.explanation, undefined);
    assert.equal(draft.grading.analysis, raw.grading.analysis);
    assert.equal(
      normalizeCandidateDraft(raw, 'manual').publicContent.explanation,
      raw.grading.analysis,
    );
  }
  const one = written();
  delete one.grading.analysis;
  one.publicContent.explanation = 'Private answer.';
  const two = written('proof');
  two.publicContent.explanation = two.grading.analysis;
  const raw = group(one, two);
  raw.publicContent.explanation = 'Private summary.';
  const draft = pdf(raw);
  assert.deepEqual(draft.validationErrors, []);
  assert.doesNotMatch(JSON.stringify(draft.publicContent), /Private/);
  assert.equal(draft.grading.analysis, 'Private summary.');
  assert.equal(draft.grading.parts[0].grading.analysis, 'Private answer.');
  assert.equal(draft.grading.parts[1].grading.analysis, 'Private reasoning.');
  assert.equal(one.publicContent.explanation, 'Private answer.');
});

test('PDF translation prompts keep their wording while localized solutions remain private', () => {
  const raw = written();
  raw.publicContent.translations = {
    'zh-CN': { stem: '比较两条路线。', explanation: '走东边更快。' },
    'en-US': { stem: 'Compare the routes.', explanation: 'Old solution.' },
  };
  raw.grading.presentation = {
    'zh-CN': { referenceAnswer: '向东。' },
    'en-US': { analysis: 'Updated solution.' },
  };
  const draft = pdf(raw);
  assert.deepEqual(draft.publicContent.translations, {
    'zh-CN': { stem: '比较两条路线。' },
    'en-US': { stem: 'Compare the routes.' },
  });
  assert.deepEqual(draft.grading.presentation, {
    'zh-CN': { referenceAnswer: '向东。', analysis: '走东边更快。' },
    'en-US': { analysis: 'Updated solution.' },
  });
  assert.equal(raw.publicContent.translations['zh-CN'].explanation, '走东边更快。');
  assert.equal(raw.grading.presentation['zh-CN'].analysis, undefined);
});

test('malformed PDF candidates retain only the prompt in the fallback draft', () => {
  const raw = written();
  delete raw.title;
  raw.publicContent.stem = 'Explain the route.';
  raw.grading.rubricCriteria[0].points = -1;
  const draft = normalizeCandidateDraft(raw, 'pdf');
  assert.equal(draft.sourceMeta.importMode, 'fallback');
  assert.ok(draft.validationErrors.length);
  assert.equal(draft.publicContent.stem, raw.publicContent.stem);
  assert.doesNotMatch(JSON.stringify([draft.sourceMeta, draft.title]), /Private reasoning/);
});

test('choice option IDs and answer IDs must each be unique after trimming', () => {
  const choice = {
    type: 'choice',
    title: 'Route selection',
    publicContent: {
      type: 'choice',
      stem: 'Select all possible routes.',
      selectionMode: 'multiple',
      options: [
        { id: 'A', label: 'East' },
        { id: 'B', label: 'West' },
      ],
    },
    grading: { type: 'choice', correctOptionIds: ['A', 'B'] },
  };
  assert.deepEqual(pdf(choice).validationErrors, []);
  choice.publicContent.options[1].id = ' A ';
  choice.grading.correctOptionIds = ['A', ' A '];
  const errors = pdf(group(written(), choice)).validationErrors;
  assert.ok(errors.some((error) => error.includes('(b)') && error.includes('选项编号不能重复')));
  assert.ok(
    errors.some((error) => error.includes('(b)') && error.includes('正确答案编号不能重复')),
  );
});

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
test('only usable question or context images resolve missing diagrams and tables', () => {
  const item = written();
  item.publicContent.stem = 'Compare Diagram I and Table II.';
  const errors = (role, src) => {
    item.publicContent.assets = { images: [{ id: 'illustration', role, src }] };
    return pdf(item).validationErrors;
  };
  const missing = pdf(item).validationErrors;
  assert.equal(missing.length, 2);
  assert.deepEqual(errors('question', png), []);
  assert.deepEqual(errors('context', '/images/chart.png'), []);
  assert.deepEqual(errors('context', 'https://invalid.example/chart.png'), []);
  assert.deepEqual(errors('option', png), missing);
  assert.deepEqual(errors('explanation', png), missing);
  for (const src of [
    '//invalid.example/a',
    'diagram.jpg',
    'data:image/png;base64,YWJj',
    'javascript:void(0)',
  ]) {
    assert.deepEqual(errors('question', src), missing);
  }
  item.publicContent.stem += '\n\n| Name | Count |\n| --- | --- |\n| East | 3 |';
  item.publicContent.memoryDiagram = {
    variables: [{ name: 'x', reference: '1' }],
    objects: [{ id: '1', pythonType: 'int', value: '3' }],
  };
  assert.deepEqual(pdf(item).validationErrors, []);
});

function grid() {
  return {
    type: 'table',
    title: 'Travel times',
    points: 10,
    status: 'published',
    publicContent: {
      type: 'table',
      stem: 'Complete Table I.',
      columns: [
        { id: 'x', role: 'given', cellKind: 'text' },
        { id: 'y', role: 'answer', cellKind: 'text' },
      ],
      rows: [
        { id: 'r1', cells: { x: '1' } },
        { id: 'r2', cells: { x: '2' } },
      ],
    },
    grading: {
      type: 'table',
      cells: [
        { rowId: 'r2', colId: 'y', matcher: 'normalized_exact', acceptedAnswers: ['4'] },
        { rowId: 'r1', colId: 'y', matcher: 'normalized_exact', acceptedAnswers: ['2'] },
      ],
    },
  };
}

function trace() {
  const raw = grid();
  raw.publicContent.taskKind = 'code_reading';
  raw.publicContent.runnable = true;
  raw.publicContent.columns[0].cellKind = 'code';
  raw.publicContent.columns[1].cellKind = 'output';
  raw.publicContent.rows[0].cells.x = 'print(1 + 1)';
  raw.publicContent.rows[1].cells.x = 'print(2 + 3)';
  for (const cell of raw.grading.cells) cell.matcher = 'output';
  return raw;
}

test('code reading tables use displayed row code or setup code and flag an incomplete trace', () => {
  const raw = trace();
  assert.deepEqual(pdf(raw).validationErrors, []);
  raw.publicContent.rows[1].cells.x = '  ';
  assert.match(pdf(raw).validationErrors.join('\n'), /fenced code block/);
  raw.publicContent.setupCode = 'x = 1';
  assert.deepEqual(pdf(raw).validationErrors, []);
  const plain = written();
  plain.publicContent.taskKind = 'code_reading';
  assert.match(pdf(plain).validationErrors.join('\n'), /fenced code block/);
});

const verify = async (draft) => (await verifyImportedTableDrafts([draft]))[0];

test('complete literal grids use every answer key and grade in row order independently of key order', async () => {
  const raw = grid();
  raw.publicContent.setupCode = '  ';
  const original = pdf(raw);
  assert.deepEqual(original.validationErrors, []);
  const result = await verify(original);
  assert.equal(result.status, 'published');
  assert.deepEqual(result.sourceMeta.tableVerification, {
    checkedBy: 'literal-grid',
    corrected: 0,
  });
  assert.deepEqual(result.grading, original.grading);
  assert.deepEqual(result.validationErrors, []);
  const grade = await evaluateNotebookTableProblem({
    problem: result,
    language: 'en-US',
    answer: { cells: { 'r1:y': ' 2 ', 'r2:y': '4' } },
  });
  assert.equal(grade.score, 10);
  assert.equal(grade.status, 'passed');
  const multi = await verify(pdf(group(grid(), written())));
  assert.deepEqual(multi.sourceMeta.tableVerification, result.sourceMeta.tableVerification);
});

async function assertNeedsReview(draft, name) {
  draft.sourceMeta.tableVerification = { checkedBy: 'literal-grid', corrected: 0 };
  draft.validationErrors.push('Keep this note', '表格核对：旧提示');
  const result = await verify(draft);
  assert.equal(result.sourceMeta.tableVerification, undefined, name);
  assert.equal(result.status, 'draft', name);
  assert.equal(result.validationErrors.filter((note) => note.startsWith('表格核对：')).length, 1);
  assert.ok(result.validationErrors.some((note) => note.includes('核对未完成')));
  assert.ok(result.validationErrors.includes('Keep this note'));
}

test('incomplete, ambiguous and executable answers cannot pass as literal grids', async () => {
  const mutations = {
    missing: (_, cells) => cells.pop(),
    duplicate: (_, cells) => (cells[0].rowId = 'r1'),
    wrongColumn: (_, cells) => (cells[0].colId = 'x'),
    blank: (_, cells) => (cells[0].acceptedAnswers = [' ', '\t']),
    check: (_, cells) => Object.assign(cells[0], { matcher: 'run_check', check: '{answer} == 4' }),
    conflictingCheck: (_, cells) => (cells[0].check = '{answer} == 4'),
    setup: (content) => (content.setupCode = 'x = 1'),
    code: (content) => (content.columns[0].cellKind = 'code'),
    runnable: (content) => (content.runnable = true),
    duplicateRow: (content, cells) => {
      content.rows[1].id = ' r1 ';
      cells.shift();
    },
    duplicateColumn: (content) => content.columns.push({ ...content.columns[1], id: ' y ' }),
    conflictingRole: (content) => (content.columns[0].id = 'y'),
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const raw = grid();
    mutate(raw.publicContent, raw.grading.cells);
    await assertNeedsReview(pdf(raw), name);
  }
});

test('a missing multipart table key cannot inherit a verification mark from another part', async () => {
  const missing = pdf(group(grid(), grid()));
  missing.grading.parts.pop();
  await assertNeedsReview(missing, 'missing part');
  const duplicate = pdf(group(grid(), grid()));
  duplicate.grading.parts[1].label = 'a';
  await assertNeedsReview(duplicate, 'duplicate part');
  const runnable = pdf(trace());
  runnable.grading.cells.pop();
  await assertNeedsReview(runnable, 'missing executable answer');
});

test('a mixed multipart question runs the Python trace and corrects only the wrong output', async () => {
  const original = pdf(group(grid(), trace()));
  assert.deepEqual(original.validationErrors, []);
  const result = await verify(original);
  assert.deepEqual(result.sourceMeta.tableVerification, {
    checkedBy: 'python-runner',
    corrected: 1,
  });
  assert.deepEqual(result.grading.parts[0], original.grading.parts[0]);
  assert.deepEqual(
    result.grading.parts[1].grading.cells.map((cell) => cell.acceptedAnswers),
    [['5'], ['2']],
  );
  assert.deepEqual(original.grading.parts[1].grading.cells[0].acceptedAnswers, ['4']);
  assert.match(result.validationErrors.join('\n'), /\(b\).*5/);
});
