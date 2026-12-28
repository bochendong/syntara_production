import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import katex from 'katex';

const load = createJiti(import.meta.url);
const data = (name) => load('../../apps/native/src/data/handout-' + name + '.ts');
const { handoutPrompts, graphPrompts } = data('prompts');
const { logicPrompts } = data('prompts-logic');
const { mat136aPrompts } = data('prompts-mat136a');
const { mat136bPrompts } = data('prompts-mat136b');
const { originalPrompt, applyPromptControls, promptStart } = data('prompt-map');
const { promptImages } = data('prompt-images');
const { handoutProblems, lessonExercises, gradeHandout } = data('exam');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { styledPromptRuns } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const row = (id, text) => ({
  id,
  text,
  pictures: [],
  picture: false,
  style: '',
  list: false,
  table: false,
});

test('every transcription is bound to one source image and has typesettable formulas', async () => {
  const ids = new Set();
  for (const group of [
    handoutPrompts,
    graphPrompts,
    logicPrompts,
    mat136aPrompts,
    mat136bPrompts,
  ]) {
    for (const [id, prompt] of Object.entries(group)) {
      assert.ok(!ids.has(id), id);
      ids.add(id);
      assert.match(promptImages[id], /^[a-f0-9]{24}$/);
      assert.ok(prompt.text || prompt.figure);
      if (prompt.text.includes('@@figure@@')) assert.ok(prompt.figure);
      for (const source of [prompt.text, ...(prompt.options ?? [])]) {
        for (const run of styledPromptRuns(source)) {
          if (run.type === 'math') {
            assert.doesNotThrow(
              () =>
                katex.renderToString(run.value, { displayMode: run.displayMode, strict: 'ignore' }),
              id + ' ' + run.value,
            );
          }
        }
      }
    }
  }
  assert.equal(ids.size, Object.keys(promptImages).length);
  assert.equal(await originalPrompt('097B3527', 'data:image/png;base64,AA=='), undefined);
  assert.equal(await originalPrompt('unknown', 'https://example.org/'), undefined);
});

test('the scanned assignment becomes a selectable question and five independent truth values', async () => {
  const id = '097B3527';
  const prompt = handoutPrompts[id];
  const rows = [row('313CEDCA', '考试真题'), row(id, prompt.text)];
  const entry = {
    start: 0,
    end: 2,
    label: '综合题',
    mapped: true,
    answerText: 'P 为真，Q、R、S、W 均为假。',
  };
  applyPromptControls(entry, id, prompt, rows);
  const [problem] = handoutProblems(rows, [entry], 'MAT102').problems;
  assert.equal(problem.id, 'word-handout:313CEDCA');
  assert.match(problem.publicContent.stem, /truth-value assignment/);
  assert.doesNotMatch(problem.publicContent.stem, /\{\{\d+\}\}/);
  assert.deepEqual(problem.publicContent.assets.images, []);
  assert.deepEqual(wordFieldsFor(problem.publicContent).inline.choiceStatements, [
    '$P$',
    '$Q$',
    '$R$',
    '$S$',
    '$W$',
  ]);
  assert.ok(problem.publicContent.handoutConverted);
  const check = (blanks) =>
    gradeHandout(undefined, { kind: 'blanks', blanks }, () => assert.fail('remote grade'), problem);
  const answers = { 1: 'True', 2: 'False', 3: 'False', 4: 'False', 5: 'False' };
  assert.equal((await check(answers)).status, 'passed');
  assert.equal((await check({ ...answers, 2: 'True' })).score, 0.8);
});

test('PHL245 includes the scan before the table without changing its answer order or storage key', async () => {
  const id = '6B8ECE6F';
  const prompt = handoutPrompts[id];
  assert.equal(promptImages[id], promptImages['097B3527']);
  assert.equal(prompt.text, handoutPrompts['097B3527'].text);
  assert.equal(await originalPrompt(id, 'data:image/png;base64,AA=='), undefined);
  const rows = [
    row('5611021A', 'Example'),
    row(id, ''),
    { ...row('', 'PRSQW'), table: true, tableAnchor: '609276BA' },
  ];
  const grid = {
    template:
      '| P | R | S | Q | W |\n| --- | --- | --- | --- | --- |\n| {{1}} | {{2}} | {{3}} | {{4}} | {{5}} |',
    values: ['T', 'F', 'F', 'F', 'F'],
  };
  const [entry] = lessonExercises(rows, [], 'PHL245', [
    { start: 2, end: 3, label: '真值表', grid },
  ]);
  const problem = () => handoutProblems(rows, [entry], 'PHL245').problems[0];
  const original = problem();
  assert.equal(promptStart(entry, rows), 1);
  assert.equal(promptStart(entry, rows, { end: 1, answer: [1, 2] }), 2);
  assert.equal(promptStart(entry, [rows[0], row('12345678', ''), rows[2]]), 2);
  assert.equal(promptStart(entry, [rows[0], rows[1], row('other', '')]), 2);
  assert.equal(entry.start, 2);
  rows[1].text = prompt.text;
  applyPromptControls(entry, id, prompt, rows);
  assert.equal(entry.start, 1);
  assert.deepEqual(entry.omitRows, [2]);
  const updated = problem();
  assert.equal(updated.id, original.id);
  assert.equal(updated.publicContent.stem, prompt.text);
  assert.equal(updated.publicContent.handoutPrintedPrompt, true);
  assert.deepEqual(updated.publicContent.assets.images, []);
  const { inline } = wordFieldsFor(updated.publicContent);
  assert.equal(inline.question, '');
  assert.equal(inline.template, grid.template);
  assert.deepEqual(inline.fieldOptions, Array(5).fill(['T', 'F']));
  const blanks = { 1: 'T', 2: 'F', 3: 'F', 4: 'F', 5: 'F' };
  assert.equal(
    (await gradeHandout(undefined, { kind: 'blanks', blanks }, () => assert.fail(), updated)).score,
    1,
  );
});

test('earlier typed True / False answers use the same keys and local scoring', async () => {
  const rows = [
    'Exercise:',
    '当A, B, C都为False的时候，下列式子是True还是False？',
    'C and (not (A or B and C)) and (not (A and B and C))',
    '(not C) or (not (A or B and C)) or (not A and (B or not C))',
  ].map((s, i) => row(i ? String(i) : '18E935F9', s));
  const entries = lessonExercises(rows, [], 'MAT102', [
    { start: 0, end: 4, label: '判断题', answerText: '第一式为 False，第二式为 True。' },
  ]);
  const [problem] = handoutProblems(rows, entries, 'MAT102').problems;
  const { inline } = wordFieldsFor(problem.publicContent);
  assert.deepEqual(
    inline.choiceStatements,
    rows.slice(2).map((r) => r.text),
  );
  assert.deepEqual(
    inline.blanks.map((b) => b.id),
    ['1', '2'],
  );
  const result = await gradeHandout(
    undefined,
    { kind: 'blanks', blanks: { 1: 'false', 2: '真' } },
    () => assert.fail('unexpected remote grade'),
    problem,
  );
  assert.equal(result.status, 'passed');
  assert.equal(result.feedback, '答对 2 / 2 项');
});

test('only explicit statement lists use truth controls, leaving ordinary blanks alone', () => {
  const c = {
    type: 'fill_blank',
    stemTemplate: 'A {{1}}',
    blanks: [{ id: '1', answerKind: 'text' }],
  };
  assert.equal(wordFieldsFor(c).inline.choiceStatements, undefined);
  assert.equal(
    wordFieldsFor({ ...c, handoutChoiceStatements: ['A', 'B'] }).inline.choiceStatements,
    undefined,
  );
});

test('the notation exercise preserves the original fifteen classifications and comments', async () => {
  const id = '40F7CE7F';
  const prompt = logicPrompts[id];
  const values = [
    'Official',
    'Informal',
    'NWF',
    'Official',
    'NWF',
    'NWF',
    'Official',
    'NWF',
    'NWF',
    'NWF',
    'NWF',
    'NWF',
    'Official',
    'Official',
    'NWF',
  ];
  const rows = [
    row('classify', '把下列十五个式子依次归为正式记法、非正式记法或不合式。'),
    row(id, prompt.text),
    ...values.map((v, i) => row(String(i), i === 11 ? v + ' （只能P到Z）' : v)),
  ];
  const entry = { start: 0, end: 2, label: '分类题', mapped: true, answer: [2, 17] };
  applyPromptControls(entry, id, prompt, rows);
  const [problem] = handoutProblems(rows, [entry], 'PHL245').problems;
  const { inline } = wordFieldsFor(problem.publicContent);
  assert.deepEqual(inline.statementOptions, ['Official', 'Informal', 'NWF']);
  assert.equal(inline.choiceStatements.length, 15);
  assert.equal(inline.question, '');
  assert.match(problem.grading.analysis, /1\.012 NWF （只能P到Z）/);
  const blanks = Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
  assert.equal(
    (await gradeHandout(undefined, { kind: 'blanks', blanks }, () => assert.fail(), problem)).score,
    1,
  );
});
