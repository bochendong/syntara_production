import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { repairCalculus } = load('../../apps/native/src/data/handout-calculus-repairs.ts');
const { handoutProblems, lessonExercises } = load('../../apps/native/src/data/handout-exam.ts');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');

function row(id, text = 'Prompt', picture = false) {
  return {
    id,
    text,
    picture,
    pictures: picture ? [id + '.png'] : [],
    list: false,
    table: false,
    style: '',
  };
}
const figure = (id) => row(id, '', true);

test('long displays use the original break points without touching other mathematics', () => {
  const limits = ['$$', 'a=b,\\quad', 'c=d,\\quad', 'e=f', '$$'].join('\n');
  const original = { start: 0, end: 1, label: '练习', answerText: limits + '\n$$\nx=y\n$$' };
  const [exercise] = lessonExercises([row('07E06E26')], [], 'MAT135', [original]);
  assert.ok(exercise.answerText.includes('a=b \\\\\nc=d \\\\\ne=f'));
  assert.ok(exercise.answerText.endsWith('$$\nx=y\n$$'));
  assert.ok(original.answerText.startsWith(limits));
});

function example(rows, start = 0, course = 'MAT135') {
  const mapped = {
    start,
    end: rows.length,
    label: '例题',
    answerText: 'Author notes',
  };
  const copy = structuredClone(rows);
  const [exercise] = lessonExercises(rows, [], course, [mapped]);
  assert.notEqual(exercise, mapped);
  assert.deepEqual(rows, copy);
  const {
    problems: [problem],
  } = handoutProblems(rows, [exercise], course);
  assert.equal(problem.id, 'word-handout:' + rows[start].id);
  assert.doesNotMatch(JSON.stringify(problem.publicContent), /Author notes/);
  if (exercise.crop) {
    const { row, x, y, width, height, fullWidth, fullHeight } = exercise.crop;
    assert.ok(rows[row].picture);
    assert.ok(x >= 0 && x + width <= fullWidth);
    assert.ok(y >= 0 && y + height <= fullHeight);
  }
  return { exercise, problem };
}

test('five embedded multiple choice slides use the original option order and keep the key private', () => {
  for (const [id, picture, key, label] of [
    ['5E49CF63', '9DABB681', 'D', 'A and C'],
    ['0947A4E8', '4E4BD81E', 'D', 'A and C'],
    ['35F5FB0D', '284EF1E5', 'D', 'Only III is true'],
    ['7536FDF3', '350A8118', 'C', "$f'(3)<f'(2)<f'(4)<f'(1)$"],
    ['004D8E20', '1EB198E0', 'D', 'A-2, B-3, C-1'],
  ]) {
    const { exercise, problem } = example(
      [row('prefix'), row(id), row('stem'), figure(picture)],
      1,
    );
    assert.equal(exercise.crop.row, 3);
    assert.equal(problem.type, 'choice');
    const { options, selectionMode } = problem.publicContent;
    assert.equal(selectionMode, 'single');
    assert.equal(options.length, 5);
    assert.equal(options.find((option) => option.id === key)?.label, label);
    assert.deepEqual(problem.grading.correctOptionIds, [key]);
    assert.equal(problem.grading.analysis, 'Author notes');
  }
});

test('graph exercises use the original blank positions and preserve the sketch instruction', () => {
  const absolute = example([figure('54EB3350')]);
  const graph = example([row('1D9B4918'), row('29B8D8EA'), figure('123D4704')]);
  for (const [sample, count] of [
    [absolute, 7],
    [graph, 14],
  ]) {
    const { exercise, problem } = sample;
    assert.equal(exercise.keepPrompt, true);
    assert.doesNotMatch(problem.publicContent.stem, /\{\{\d+\}\}/);
    assert.equal(problem.type, 'fill_blank');
    assert.equal(problem.publicContent.assets.images.length, 1);
    const { inline } = wordFieldsFor(problem.publicContent);
    assert.equal(inline.blanks.length, count);
    assert.deepEqual(
      Array.from(inline.template.matchAll(/\{\{(\d+)\}\}/g), (m) => m[1]),
      inline.blanks.map(({ id }) => id),
    );
    assert.deepEqual(
      problem.grading.blanks.map(({ acceptedAnswers }) => acceptedAnswers[0]),
      exercise.grid.values,
    );
  }
  assert.match(absolute.problem.publicContent.stemTemplate, /sketch the graph/);
  assert.deepEqual(graph.exercise.grid.values.slice(0, 7), [
    '是',
    '是',
    '是',
    '是',
    '否',
    '是',
    '否',
  ]);
  assert.deepEqual(graph.exercise.grid.values.slice(7), ['是', '否', '否', '是', '否', '否', '否']);
});

test('the quotient-rule self-check reuses the graph without the neighboring problem and hint', () => {
  const rows = [row('0926A1F9'), row('21B6A8FD'), figure('3D2A8D9D')];
  const first = example(rows);
  const later = example([...rows, row('gap'), row('7E464D26'), row('4AF6FF4B')], 4);
  assert.deepEqual(first.exercise.crop, later.exercise.crop);
  assert.equal(later.exercise.contextInline, true);
  assert.equal(later.exercise.contextRow, 2);
  assert.equal(later.exercise.crop.x, 760);
  assert.deepEqual(
    later.problem.publicContent.assets.images.map((im) => im.src),
    ['3D2A8D9D.png'],
  );
});

test('expanded questions keep transcribed conditions and only the relevant drawing', () => {
  for (const [statement, question, prompt, graph] of [
    ['0F2B3D62', '5B000049', '那么，', true],
    ['5B000059', '5B00005A', 'But why? 根据极限的定义', false],
    ['4A5AE6FB', '328EC4DD', 'Example', false],
  ]) {
    const prior = { ...row(statement, 'Original context', graph), transcribed: true };
    const { problem } = example([prior, row(question, prompt)], 1, 'MAT136');
    assert.ok(problem.publicContent.stem.startsWith('Original context\n\n'));
    assert.equal(problem.publicContent.assets.images.length, graph ? 1 : 0);
    const edited = example([row(statement, 'Edited'), row(question, prompt)], 1, 'MAT136');
    assert.doesNotMatch(edited.problem.publicContent.stem, /Edited/);
  }
});

test('standalone calculus questions include the preceding graph or theorem only once', () => {
  for (const [picture, id, text] of [
    ['0F2B3D62', '5B000049', '那么，'],
    ['5B000059', '5B00005A', 'But why?  根据极限的定义'],
  ]) {
    const { exercise, problem } = example(
      [row('unrelated'), figure(picture), row(id, text)],
      2,
      'MAT136',
    );
    assert.equal(exercise.contextRow, 1);
    assert.equal(exercise.contextInline, undefined);
    assert.deepEqual(problem.publicContent.assets.images, [
      { id: 'figure-0', src: picture + '.png', role: 'question' },
    ]);
  }
});

test('unrelated documents, changed slides, missing graphs and authored choices stay untouched', () => {
  const rows = [row('5E49CF63'), figure('9DABB681')];
  for (const [source, course, overrides] of [
    [rows, 'MAT136', {}],
    [[rows[0], figure('different')], 'MAT135', {}],
    [[row('7E464D26'), row('4AF6FF4B')], 'MAT135', {}],
    [rows, 'MAT135', { q: { stem: '5E49CF63' } }],
    [rows, 'MAT135', { options: [1, 2] }],
    [[figure('5B000059'), row('5B00005A', 'Other')], 'MAT136', { start: 1 }],
  ]) {
    const exercise = { start: 0, end: 2, label: '例题', mapped: true, ...overrides };
    const before = structuredClone(exercise);
    repairCalculus(source, exercise, course);
    assert.deepEqual(exercise, before);
  }
});

test('UTM function classification and reasoned judgments keep the teacher solution separate', () => {
  const rows = [
    row('2BF34C92', '例 5： 判断'),
    row('49C78879', '$f(x)=\\frac{{x}^{3}-4x}{{x}^{2}+5}$'),
    row('4028BEB0', '是偶函数、奇函数还是两者都不是。'),
  ];
  const parity = { start: 0, end: 3, label: '例题', answerText: '代入 $-x$，所以 $f$ 是奇函数。' };
  const [choice] = lessonExercises(rows, [], 'MAT135', [parity]);
  const [problem] = handoutProblems(rows, [choice], 'MAT135').problems;
  assert.equal(problem.type, 'choice');
  assert.deepEqual(problem.grading.correctOptionIds, ['B']);
  assert.equal(problem.grading.analysis, parity.answerText);
  assert.equal(
    lessonExercises([...rows.slice(0, 1), row('49C78879', 'changed'), rows[2]], [], 'MAT135', [
      parity,
    ])[0].inlineChoices,
    undefined,
  );
  for (const [anchor, id, prompt, key, value] of [
    [
      '1E56F6C7',
      '1390C78A',
      '若 $g(3)=4$ 且 $g(-3)=4$，这是否符合函数定义？为什么？',
      '符合。两个不同的输入可以给出同一个输出。',
      '符合',
    ],
    [
      '4AD958C6',
      '0CBD6CA5',
      '判断正误并说明理由。若 $f$ 在 $a$ 不连续，则 $f$ 在 $a$ 不可导。',
      '正确。这是可导必连续的逆否命题。',
      '正确',
    ],
  ]) {
    const source = [row(anchor, '自测题'), row(id, prompt)];
    const mapped = [{ start: 0, end: 2, label: '自测题', answerText: key }];
    const entries = lessonExercises(source, [], 'MAT135', mapped);
    const [p] = handoutProblems(source, entries, 'MAT135').problems;
    const { inline } = wordFieldsFor(p.publicContent);
    assert.equal(inline.requireReason, true);
    assert.ok(inline.statementOptions.includes(value));
    assert.equal(p.grading.blanks[0].acceptedAnswers[0], value);
    assert.equal(p.grading.analysis, key);
    assert.ok(p.publicContent.stem.includes(prompt));
    assert.equal(
      lessonExercises(source, [], 'MAT135', [{ ...mapped[0], answerText: 'Edited' }])[0].grid,
      undefined,
    );
  }
});

test('the distance table keeps its units and takes seven independent inverse values', () => {
  const table = {
    ...row(
      'table',
      '| 时间 | 0 | 5 | 10 | 15 | 20 | 25 | 28.33 |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n| 距离 | 0 | 1.63 | 3.28 | 5.08 | 6.81 | 8.66 | 10 |',
    ),
    table: true,
    tableAnchor: '709379C4',
  };
  const rows = [row('68C085EC'), table, row('35B64699', '写出反函数表格。')];
  const answerText =
    '倒过来读：\n| 距离 $s$（公里） | 0 | 1.63 | 3.28 | 5.08 | 6.81 | 8.66 | 10 |\n| 时间 $d^{-1}(s)$（分钟） | 0 | 5 | 10 | 15 | 20 | 25 | 28.33 |\n因此…';
  const mapped = [{ start: 0, end: 3, label: '例题', answerText }];
  const [entry] = lessonExercises(rows, [], 'MAT135', mapped);
  assert.deepEqual(entry.grid.values, ['0', '5', '10', '15', '20', '25', '28.33']);
  assert.ok(entry.keepPrompt);
  assert.ok(!entry.grid.template.includes('28.33'));
  assert.ok(entry.grid.template.includes('分钟'));
  table.text = table.text.replace('28.33', '27.33');
  assert.equal(lessonExercises(rows, [], 'MAT135', mapped)[0].grid, undefined);
});

test('verified MAT136 original slope fields and convergence decisions use selectable controls', () => {
  const { applyPromptControls } = load('../../apps/native/src/data/handout-prompt-map.ts');
  const { mat136bPrompts } = load('../../apps/native/src/data/handout-prompts-mat136b.ts');
  for (const [id, answer, key] of [
    ['5661AAAC', '2C7BE478', '左上：C\n右上：A\n右下：B'],
    ['77D481B0', '7AA90A17', 'converges'],
    ['2063F374', '548D44FB', 'diverges'],
  ]) {
    const prompt = mat136bPrompts[id];
    const rows = [row(id, prompt.text, id === '5661AAAC'), row(answer, key)];
    const ex = { start: 0, end: 1, label: '例题', mapped: true, answer: [1, 2] };
    applyPromptControls(ex, id, prompt, rows);
    assert.equal(ex.converted, undefined);
    rows[1].transcribed = true;
    applyPromptControls(ex, id, prompt, rows);
    assert.equal(ex.converted, true);
    if (id === '5661AAAC') {
      assert.deepEqual(ex.grid.values, ['C', 'A', '无匹配', 'B']);
      assert.ok(ex.keepPrompt);
    } else {
      assert.deepEqual(ex.inlineChoices.answers, [key === 'converges' ? 'A' : 'B']);
      assert.equal(ex.analysis, key);
    }
  }
});
