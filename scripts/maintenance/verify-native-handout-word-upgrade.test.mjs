import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const data = (file) => load('../../apps/native/src/data/' + file + '.ts');
const { bankPromptSections } = load(
  '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
);
const { handoutProblems, lessonExercises, gradeHandout, submitHandout } = data('handout-exam');
const { createHandoutStore } = data('handout-practice-store');
const { parsePracticeMap } = data('handout-practice-map');
const { bankAnswerSize, mappedAnswerSize } = data('response-size');
const { handoutGrid } = load('../../apps/native/src/components/handout/handout-grid.ts');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordSolutionContent, wordSolutionTable } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const grid =
  '| Code | Output |\n| --- | --- |\n| print(1) ↵ print(2) | {{second}} |\n| print(3) | {{first}} |';
function original(overrides = {}) {
  return {
    id: 'word-handout:DEF00014',
    title: '练习',
    type: 'fill_blank',
    updatedAt: 123,
    publicContent: {
      type: 'fill_blank',
      stem: '',
      stemTemplate: grid,
      handoutInlinePython: true,
      blanks: [{ id: 'first' }, { id: 'second' }],
      ...overrides,
    },
    grading: {
      type: 'fill_blank',
      blanks: [
        { id: 'second', acceptedAnswers: ['1\n2'] },
        { id: 'first', acceptedAnswers: ['3'] },
      ],
    },
  };
}
test('whole-cell Word tables keep instructions, assignment order, keys and rich drafts', async (t) => {
  const local = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => local.get(key) ?? null,
      setItem: (key, val) => local.set(key, val),
      removeItem: (key) => local.delete(key),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const p = original({ stemTemplate: 'Write the outputs.\n\n' + grid });
  const a = handoutGrid(p);
  assert.equal(a.instruction, 'Write the outputs.');
  const fields = wordFieldsFor(a.view.publicContent);
  assert.equal(fields.kind, 'table');
  assert.equal(fields.table.columns[0].cellKind, 'code');
  assert.equal(fields.table.rows[0].cells.c0, 'print(1)\nprint(2)');
  assert.deepEqual(wordSolutionTable(a.view, fields).cells, { '1:c1': '1\n2', '2:c1': '3' });
  const q = { kind: 'table', stem: 'DEF00014', points: 2, fields: p.publicContent.blanks };
  const open = () => createHandoutStore('demo', [p], new Map([[p.id, q]]));
  const store = open();
  store.writeDraft(p.id, { kind: 'blanks', blanks: { first: '3' } });
  assert.deepEqual(a.display(open().readDraft(p.id)).cells, { '2:c1': '3' });
  const edited = { kind: 'table', cells: { '1:c1': '1\n2', '2:c1': '3' }, wordDocx: 'local-draft' };
  store.writeDraft(p.id, a.store(edited));
  assert.deepEqual(a.display(open().readDraft(p.id)), edited);
  const grade = (_, answer) =>
    gradeHandout(
      q,
      answer,
      async (_, values) => {
        assert.deepEqual(values, ['3', '1\n2']);
        return { score: 2, answers: ['first', 'second'] };
      },
      p,
    );
  await submitHandout({ grade, store }, p.id, a.store(edited));
  const [saved] = open().attempts(p.id);
  assert.equal(saved.answer.kind, 'blanks');
  assert.equal(saved.score, 1);
  assert.deepEqual(a.replay(saved).answer, edited);
  assert.deepEqual(
    a.replay(saved).result.cells.map((x) => x.key),
    ['2:c1', '1:c1'],
  );
  assert.deepEqual(
    saved.result.cells.map((x) => x.key),
    ['first', 'second'],
  );
  assert.equal(p.type, 'fill_blank');
});
test('never replace choice cells, repeated fields, partial expressions or malformed rows', () => {
  for (const props of [
    { handoutFieldOptions: [['A', 'B'], null] },
    { handoutRequireReason: true },
    { memoryDiagram: {} },
    { blankLayout: 'figure' },
    ...[
      grid.replace('second', 'first'),
      grid.replace('{{first}}', 'x={{first}}'),
      grid.replace('print(3) |', 'print(3) | extra |'),
      grid.replace('{{first}}', '{{other}}'),
      grid.replace('Code', '{{first}}'),
      grid + '\n\nKeep me.',
    ].map((stemTemplate) => ({ stemTemplate })),
  ])
    assert.equal(handoutGrid(original(props)), undefined);
  const noKey = handoutGrid({ ...original(), grading: {} });
  assert.deepEqual(noKey.view.grading.cells, []);
  const math = handoutGrid(
    original({ handoutInlinePython: false, stemTemplate: grid.replace('print(3)', '$|x|$') }),
  );
  assert.equal(math.view.publicContent.rows[1].cells.c0, '$|x|$');
  const text = 'd1 = {‘a’: 1, ‘b’: 2} ↵ d2 = {‘b’: 2, ‘a’: 1}';
  const dict = handoutGrid(original({ stemTemplate: grid.replace('print(3)', text) }));
  assert.equal(
    dict.view.publicContent.rows[1].cells.c0,
    "d1 = {'a': 1, 'b': 2}\nd2 = {'b': 2, 'a': 1}",
  );
});
test('mapped frames respect teachers and reject stale ranges, without consulting keys', () => {
  const row = {
    id: 'DEF00014',
    text: 'Prove that the sum is positive.',
    pictures: [],
    picture: false,
    style: '',
    list: false,
    table: false,
  };
  const plan = (answerSize) => ({
    version: 1,
    course: 'MAT102',
    anchors: [row.id],
    exercises: [{ start: 0, end: 1, label: '例题', answerSize }],
  });
  assert.equal(parsePracticeMap(plan('small'), ['ABC00014']), undefined);
  for (const [preset, expected] of [
    ['invalid', 'large'],
    ['medium', 'medium'],
    ['auto', 'auto'],
    ['small', 'small'],
  ]) {
    const m = parsePracticeMap(plan(preset), [row.id]);
    const ex = lessonExercises([row], [], m.course, m.exercises);
    const p = handoutProblems([row], ex, m.course).problems[0];
    assert.equal(p.publicContent.handoutAnswerSize, expected);
  }
  const automatic = (type, stem, other = {}) =>
    bankAnswerSize({
      type,
      publicContent: { stem, ...other },
      get grading() {
        throw Error('private');
      },
    });
  assert.equal(automatic('choice', 'Pick one.'), 'small');
  assert.equal(automatic('choice', '选出正确的一项，并解释理由'), 'medium');
  assert.equal(
    automatic('fill_blank', '', { stemTemplate: 'Fill in the blanks, then sketch the graph.' }),
    'large',
  );
  const memory = (reference) => ({
    type: 'fill_blank',
    blankLayout: 'figure',
    blanks: [{ id: 'a' }],
    memoryDiagram: {
      variables: [{ name: 'x', reference }],
      objects: [{ id: 'id1', pythonType: 'int', value: '5' }],
    },
  });
  assert.equal(automatic('fill_blank', 'Fill the IDs.', memory({ blankId: 'a' })), 'auto');
  assert.equal(automatic('fill_blank', 'Fill in the code.', memory('id1')), 'small');
  assert.equal(automatic('code', '', { starterCode: 'a\n'.repeat(20) }), 'auto');
  assert.equal(automatic('proof', 'Prove A.', { handoutAnswerSize: 'small' }), 'small');
  assert.equal(
    mappedAnswerSize(
      { type: 'short_answer', title: '符号化练习', publicContent: { stem: 'A only if B.' } },
      'PHL245',
    ),
    'small',
  );
});
test('localized omitted docstrings do not duplicate program listings, while execution changes remain visible', () => {
  const content = handoutGrid(original()).view.publicContent;
  const setupCode = 'def f():\n    """DOCSTRING OMITTED.\n    """\n    return 1';
  const stem =
    '~~~python\n'.replaceAll('~', String.fromCharCode(96)) +
    setupCode.replace('DOCSTRING OMITTED.', '文档字符串被省略。') +
    '\n' +
    String.fromCharCode(96).repeat(3);
  assert.equal(wordFieldsFor({ ...content, stem, setupCode }).prompt, stem);
  assert.ok(
    wordFieldsFor({ ...content, stem, setupCode: setupCode + '0' }).prompt.endsWith(
      'return 10\n' + String.fromCharCode(96).repeat(3),
    ),
  );
});
test('only an exact repetition of every visible key can be suppressed', () => {
  const problem = handoutGrid(original()).view;
  const analysis = (value) =>
    wordSolutionContent({ ...problem, grading: { ...problem.grading, analysis: value } }, 'zh-CN')
      .explanation;
  const serialized = '1 / c1: 1\n2\n2 / c1: 3';
  assert.equal(analysis(serialized), '');
  assert.equal(analysis('(1) c1: 1\n2\n(2) c1: 3'), '');
  assert.ok(analysis(serialized + '，由上式得到。'));
  assert.ok(analysis('1 / c1: 1\n2'));
  assert.ok(analysis('1 / c1: 1\n2\n2 / c1: 42'));
});

test('multi-function prompts may break only between intact adjacent listings', () => {
  const first = 'Give each output.\n\n~~~python\ndef f():\n    pass\n~~~';
  const next = '~~~python\ndef g():\n    pass\n~~~';
  assert.deepEqual(bankPromptSections(first + '\n\n' + next), [first, next]);
  for (const text of [first + '\n\n' + next.slice(0, -2), first + '\n\nPart B\n' + next, first])
    assert.deepEqual(bankPromptSections(text), [text]);
});

test('a completed graph replaces only a matching numbered ID list', () => {
  const content = {
    type: 'fill_blank',
    blanks: [{ id: 'memory-1' }],
    memoryDiagram: {
      variables: [{ name: 'x', reference: { blankId: 'memory-1' } }],
      objects: [{ id: 'id1', pythonType: 'int', value: '5' }],
    },
  };
  const analysis =
    'One consistent assignment: 1: id1. Consistent alternative assignments are accepted.';
  function explanation(id) {
    return wordSolutionContent(
      {
        type: 'fill_blank',
        publicContent: content,
        grading: { analysis, answerVariants: [{ 'memory-1': id }] },
      },
      'zh-CN',
    ).explanation;
  }
  assert.match(explanation('id1'), /引用关系/);
  assert.equal(explanation('id2'), analysis);
});
