import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const {
  wordControlTable,
  wordSolutionContent,
  wordSolutionGrid,
  wordSolutionOverview,
  wordSolutionProblem,
  wordSolutionTable,
} = load('../../apps/native/src/components/problem-bank/word-solution-data.ts');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { multipartParts } = load('../../apps/native/src/data/multipart-problem.ts');
const { problemSolution } = load('../../apps/native/src/lib/problem-solution.ts');
const { getLocalizedProblemContent } = load('../../lib/problem-bank/i18n.ts');
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const preview = buildAdditionalPreviewProblems({}, 'local');
const mixed = preview.find((p) => p.type === 'multipart');
const fill = preview.find((p) => p.id === 'local-fill-inline');
const table = preview.find((p) => p.type === 'table');

test('matrix reasoning is shown below the completed answer when no separate analysis exists', () => {
  const matrix = '| A | B |\n|---|---|\n| A | (2,2) |';
  const item = {
    type: 'short_answer',
    grading: { referenceAnswer: matrix + '\n\nBoth choose A.' },
    publicContent: { type: 'short_answer', stem: 'Complete the table.' },
  };
  const view = wordSolutionContent(item, 'en-US');
  assert.equal(view.explanation, 'Both choose A.');
  assert.equal(view.answer, matrix);
  const intro = '收益矩阵为：\n' + matrix;
  assert.deepEqual(
    wordSolutionContent(
      { ...item, grading: { referenceAnswer: intro + '\n双方均选择 A。' } },
      'zh-CN',
    ),
    { answer: intro, explanation: '双方均选择 A。', code: '' },
  );
  assert.equal(
    wordSolutionContent(
      { ...item, grading: { ...item.grading, analysis: 'Other explanation' } },
      'en-US',
    ).explanation,
    'Other explanation',
  );
});

test('trace solutions only fill matching published records and never expose raw placeholders', () => {
  const solve = (rows, referenceAnswer) =>
    wordSolutionContent(
      {
        type: 'short_answer',
        grading: { referenceAnswer },
        publicContent: {
          type: 'short_answer',
          stem:
            'Give each iteration.\n| Iteration number | \x60x\x60 | \x60count\x60 |\n|---|---|---|\n' +
            rows,
        },
      },
      'en-US',
    ).answer;
  const rows = '| 0 | 2 | 0 |\n| 1 | | |\n| | | |';
  const records = '{"iteration":0,"x":2,"count":0}\n{"iteration":1,"x":1,"count":1}';
  assert.ok(solve(rows, records).endsWith('| 0 | 2 | 0 |\n| 1 | 1 | 1 |'));
  for (const invalid of [
    records.replace('2', '8'),
    records.replace('count', 'other'),
    records.split('\n')[0],
    records + ' bad',
  ]) {
    assert.equal(solve(rows, invalid), invalid);
  }
  const sentence = 'At the end of iteration 1, \x60x = 2\x60 and \x60count = 1\x60.';
  assert.ok(solve('| 1 | {{x_one}} | {{count_one}} |', sentence).endsWith('| 1 | 2 | 1 |'));
  assert.equal(solve('| 2 | | |', sentence), sentence);
});

test('long option keys get stable display letters without renaming stored options', () => {
  const { optionLetter } = load('../../apps/native/src/components/problem-bank/ut/edition.ts');
  const options = [{ id: 'ketal' }, { id: 'B' }, { id: 'constraint_2' }];
  const problem = { publicContent: { options } };
  assert.deepEqual(
    options.map((o) => optionLetter(problem, o.id)),
    ['A', 'B', 'C'],
  );
  assert.equal(options[0].id, 'ketal');
  assert.equal(optionLetter({ publicContent: { options: [{ id: 'T' }, { id: 'F' }] } }, 'T'), 'T');
});

test('each sheet gets only its own reference even when grading is reordered or absent', () => {
  const parent = {
    ...mixed,
    grading: {
      ...mixed.grading,
      analysis: 'Shared explanation.',
      parts: mixed.grading.parts.filter((p) => p.label !== 'c').reverse(),
    },
  };
  const parts = multipartParts(parent);
  const pages = parts.map((part) => wordSolutionProblem(parent, part));
  assert.deepEqual(pages[0].grading.correctOptionIds, ['C']);
  assert.equal(pages[0].publicContent, parts[0].content);
  assert.deepEqual(pages[2].grading, {});
  assert.equal(problemSolution(pages[2]).answer, '');
  assert.equal(problemSolution(pages[2]).explanation, '');
  assert.match(problemSolution(pages[5]).code, /number % 2 == 0/);
  assert.match(problemSolution(pages[6]).answer, /n=2k/);
  assert.equal(wordSolutionOverview(parent), 'Shared explanation.');
  assert.equal(
    wordSolutionOverview({
      ...mixed,
      grading: { ...mixed.grading, analysis: undefined },
      publicContent: { ...mixed.publicContent, explanation: undefined },
    }),
    undefined,
  );
  for (const page of pages) assert.equal(wordSolutionOverview(page), undefined);
});

test('localized explanations and option labels appear without modifying the original grading', () => {
  const content = {
    ...mixed.publicContent,
    translations: { 'en-US': { explanation: 'Shared explanation.' } },
    parts: [
      {
        label: 'a',
        content: {
          ...mixed.publicContent.parts[0].content,
          translations: {
            'en-US': { explanation: 'Substitute three.', options: [{ id: 'C', label: 'Seven' }] },
          },
        },
      },
    ],
  };
  const parent = {
    ...mixed,
    publicContent: getLocalizedProblemContent(content, 'en-US'),
    grading: { ...mixed.grading, analysis: '整题解析' },
  };
  const [part] = multipartParts(parent);
  const original = structuredClone(part.grading);
  const answer = problemSolution(wordSolutionProblem(parent, part), 'en-US');
  assert.equal(answer.explanation, 'Substitute three.');
  assert.match(answer.answer, /Seven/);
  assert.equal(wordSolutionOverview(parent), 'Shared explanation.');
  assert.deepEqual(part.grading, original);
  assert.equal(parent.grading.analysis, '整题解析');
});

test('blank references respect the displayed order and never combine answer variants', () => {
  const fields = wordFieldsFor(fill.publicContent);
  const reversed = {
    ...fill,
    grading: { ...fill.grading, blanks: [...fill.grading.blanks].reverse() },
  };
  assert.deepEqual(wordSolutionTable(reversed, fields).cells, {
    '1:answer': '9',
    '2:answer': '2x',
    '3:answer': '4',
  });
  const variants = [
    { value: '9.0', derivative: '2*x', slope: '4.0', extra: 'hidden' },
    { value: '9', derivative: '2x', slope: '4' },
  ];
  const problem = { ...fill, grading: { ...fill.grading, answerVariants: variants } };
  assert.deepEqual(wordSolutionTable(problem, fields).cells, {
    '1:answer': '9.0',
    '2:answer': '2*x',
    '3:answer': '4.0',
  });
});

test('empty inline keys do not hide a written reference answer', () => {
  const problem = {
    ...fill,
    grading: {
      blanks: [{ id: 'value', acceptedAnswers: ['   '] }],
      referenceAnswer: '9, 2x, 4',
    },
  };
  assert.equal(wordSolutionTable(problem, wordFieldsFor(fill.publicContent)), undefined);
  assert.equal(wordSolutionContent(problem, 'zh-CN').answer, '9, 2x, 4');
});

test('only declared answer cells receive stored values and no draft values enter the reference', () => {
  const fields = wordFieldsFor(table.publicContent);
  const draft = fields.toCells({ 'r1:output': 'student value' });
  const grading = {
    cells: [
      { rowId: 'r1', colId: 'output', acceptedAnswers: [' 4\n'] },
      { rowId: 'r1', colId: 'code', acceptedAnswers: ['given'] },
      { rowId: 'other', colId: 'output', acceptedAnswers: ['unknown'] },
      { rowId: 'r2', colId: 'output', acceptedAnswers: [] },
      { rowId: 'r3', colId: 'output', matcher: 'run_check', check: 'hidden' },
    ],
  };
  const result = wordSolutionTable({ ...table, grading }, fields);
  assert.equal(result.content, fields.table);
  assert.deepEqual(result.cells, { 'r1:output': ' 4\n' });
  assert.deepEqual(draft, { 'r1:output': 'student value' });
  for (const empty of [{ cells: [] }, {}, { cells: [grading.cells.at(-1)] }]) {
    const projection = wordSolutionTable({ ...table, grading: empty }, fields);
    assert.deepEqual(projection.cells, {});
    assert.equal(wordSolutionGrid(projection).size, 4);
  }
  assert.equal(wordSolutionTable(fill, fields), undefined);
});

test('reference positions skip the header, row numbers and given cells, even for partial keys', () => {
  const fields = wordFieldsFor(table.publicContent);
  const solution = wordSolutionTable(table, fields);
  const grid = wordSolutionGrid(solution);
  assert.deepEqual([...grid.keys()], ['r1.c2', 'r2.c2', 'r3.c2', 'r4.c2']);
  assert.deepEqual(
    [...grid.values()].map((cell) => cell.value),
    ['4', '9', 'NOTHING', 'ERROR'],
  );
  const partial = wordSolutionGrid({ ...solution, cells: { 'r2:output': '9' } });
  assert.equal(partial.get('r1.c2').value, '');
  assert.equal(partial.get('r2.c2').value, '9');
});

test('use the original blank cells when stored values exist, including code blanks', () => {
  assert.deepEqual(
    wordSolutionTable(
      { ...fill, grading: { ...fill.grading, referenceAnswer: 'Complete worked example' } },
      wordFieldsFor(fill.publicContent),
    ).cells,
    { '1:answer': '9', '2:answer': '2x', '3:answer': '4' },
  );
  const code = {
    ...fill,
    publicContent: {
      type: 'fill_blank',
      blankLayout: 'inline',
      stemTemplate: '~~~python\nprint({{x}})\n~~~',
      blanks: [{ id: 'x', answerKind: 'code_token' }],
    },
    grading: { blanks: [{ id: 'x', acceptedAnswers: ['5'] }] },
  };
  assert.deepEqual(wordSolutionTable(code, wordFieldsFor(code.publicContent)).cells, {
    '1:answer': '5',
  });
  assert.equal(problemSolution(code).code, 'print(5)');
});

test('CSC108 test design keeps its dedicated solution renderer', () => {
  const design = {
    ...table,
    id: 'cmx6sxmnf00lqph01oqn557e3',
    publicContent: { ...table.publicContent, tablePracticeMode: 'python_test_design' },
  };
  assert.equal(wordSolutionTable(design, wordFieldsFor(table.publicContent)), undefined);
  assert.equal(wordControlTable(design), undefined);
});

test('structured tables project accepted answers onto public answer columns', () => {
  const result = wordControlTable({
    ...table,
    grading: {
      cells: [
        { rowId: 'r1', colId: 'output', acceptedAnswers: ['4'] },
        { rowId: 'r1', colId: 'code', acceptedAnswers: ['hidden'] },
        { rowId: 'foreign', colId: 'output', acceptedAnswers: ['hidden'] },
        { rowId: 'r2', colId: 'output', matcher: 'run_check', check: 'hidden' },
      ],
    },
  });
  assert.deepEqual(result.cells, { 'r1:output': '4' });
});

test('a Python completion preserves the original docstring and omits analysis without changing grading', () => {
  const original = preview.find((p) => p.id === 'local-code');
  const grading = { ...original.grading, analysis: 'Teacher notes' };
  const problem = { ...original, grading };
  const completed = wordSolutionContent(problem, 'zh-CN');
  assert.equal(completed.answer, '');
  assert.equal(completed.explanation, '');
  assert.match(
    completed.code,
    /"""Return the sum of positive numbers in numbers\."""\n    return sum/,
  );
  assert.doesNotMatch(completed.code, /pass|在这里完成函数/);
  assert.equal(grading.analysis, 'Teacher notes');
  const reference = 'def another(numbers):\n    return 0';
  assert.equal(
    wordSolutionContent({ ...problem, grading: { solutionCode: reference } }, 'en-US').code,
    reference,
  );
  assert.deepEqual(
    wordSolutionContent({ ...problem, grading: { analysis: 'Teacher notes' } }, 'zh-CN'),
    {
      answer: '',
      code: '',
      explanation: '',
    },
  );
});

test('template solutions need the complete published slot set and never include hidden tests', () => {
  const sample = preview.find((p) => p.id === 'local-code-slots');
  const grading = {
    solutionSlots: sample.grading.solutionSlots,
    hiddenTests: [{ expected: 'secret' }],
  };
  const result = wordSolutionContent({ ...sample, grading }, 'zh-CN');
  assert.equal(result.code, sample.grading.solutionCode.trim());
  assert.doesNotMatch(result.code, /secret|\{\{/);
  assert.equal(
    wordSolutionContent(
      { ...sample, grading: { solutionSlots: { condition: 'partial' } } },
      'zh-CN',
    ).code,
    '',
  );
  const legacy = wordSolutionContent(
    { ...sample, grading: { ...grading, referenceAnswer: '~~~python\n' + result.code + '\n~~~' } },
    'en-US',
  );
  assert.equal(legacy.answer, '');
  assert.equal(legacy.code, result.code);
});
