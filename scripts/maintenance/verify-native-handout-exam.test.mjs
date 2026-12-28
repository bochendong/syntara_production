import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');
const { lessonExercises, handoutProblems, gradeHandout, submitHandout, handoutTitle } = load(
  '../../apps/native/src/data/handout-exam.ts',
);
const { gradeChoice } = load('../../lib/word-choice.ts');
const { gradeFill } = load('../../lib/word-question.ts');

function row(id, text, pictures = []) {
  return { id, text, style: '', list: false, table: false, picture: !!pictures.length, pictures };
}

function exam(rows, questions = [], course = 'MAT102') {
  // Only paragraph IDs and field marks are read by the Word range validator.
  const nodes = rows.map(({ id, text, table }) => {
    const paragraph = {
      localName: 'p',
      getAttributeNS: () => id,
      getElementsByTagNameNS: () => [{ textContent: text }],
    };
    return table ? { localName: 'tbl', getElementsByTagNameNS: () => [paragraph] } : paragraph;
  });
  const exercises = lessonExercises(rows, choiceRanges(nodes, questions), course);
  return handoutProblems(rows, exercises, course);
}

const choice = {
  stem: 'pick',
  options: ['left', 'right'],
  answers: ['right'],
  multiple: false,
  points: 2,
  after: 'fill',
};
const fill = {
  kind: 'fill',
  stem: 'fill',
  after: 'grid',
  fields: [{ id: '1', points: 2, answer: '42' }],
  points: 2,
};
const grid = {
  kind: 'table',
  stem: 'grid',
  after: 'body',
  fields: [
    { id: '2', points: 1, answer: '16' },
    { id: '1', points: 3, answer: '25' },
  ],
  points: 4,
};

test('explicit Word ranges preserve IDs, option content and field positions in document order', () => {
  const multiple = { ...choice, multiple: true, answers: choice.options };
  const rows = [
    row('pick', 'Choose the squares.'),
    row('left', 'A. $2^2$'),
    row('more', 'First diagram', ['left.png']),
    row('right', 'B. $3^2$'),
    row('fill', 'Six times seven is 〔空1〕.'),
    row('grid', 'Complete the table.'),
    { ...row('', '| $5^2$ | 〔空1〕 |\n| $4^2$ | 〔空2〕 |'), table: true },
    row('body', 'Outside the activity'),
  ];
  const { problems, questions } = exam(rows, [grid, multiple, fill], 'CSC101');
  assert.deepEqual(
    problems.map((p) => questions.get(p.id)),
    [multiple, fill, grid],
  );
  const [select, single, table] = problems;
  assert.equal(select.publicContent.selectionMode, 'multiple');
  assert.deepEqual(select.publicContent.options, [
    { id: 'left', label: '$2^2$\nFirst diagram' },
    { id: 'right', label: '$3^2$' },
  ]);
  assert.deepEqual(select.grading.correctOptionIds, multiple.answers);
  const [image] = select.publicContent.assets.images;
  assert.equal(image.role, 'option');
  assert.equal(image.src, 'left.png');
  assert.equal(single.publicContent.stemTemplate, 'Six times seven is {{1}}.');
  assert.deepEqual(single.grading.blanks, [{ id: '1', acceptedAnswers: ['42'] }]);
  assert.equal(table.title, '表格题');
  assert.equal(
    table.publicContent.stemTemplate,
    'Complete the table.\n| $5^2$ | {{1}} |\n| $4^2$ | {{2}} |',
  );
  assert.deepEqual(
    table.publicContent.blanks.map((field) => field.id),
    ['2', '1'],
  );
  assert.equal(table.grading.points, 4);
  assert.doesNotMatch(JSON.stringify(table.publicContent), /25|16|Outside/);
});

test('a printed Python stub and the closing explanation return to the answer panel', () => {
  const rows = [
    row('q', 'def square(x):'),
    row('stub', 'pass'),
    { ...row('key', 'Answer'), style: '1' },
    row('return', 'return x*x'),
    row('why', '返回平方。'),
    row('next', 'Next problem'),
  ];
  const source = [
    { start: 0, end: 1, code: 'def square(x):\n    ', answer: [2, 4], label: '代码题' },
    { start: 5, end: 6, label: '简答题' },
  ];
  const exercises = lessonExercises(rows, [], 'CSC108', source);
  const { problems } = handoutProblems(rows, exercises, 'CSC108');
  assert.deepEqual(exercises[0].answer, [1, 5]);
  assert.deepEqual(source[0].answer, [2, 4]);
  assert.equal(problems[0].grading.referenceAnswer, 'return x*x');
  assert.equal(problems[0].grading.analysis, '返回平方。');
  assert.equal(problems[1].publicContent.stem, 'Next problem');
  rows[4].style = 'affa';
  assert.deepEqual(lessonExercises(rows, [], 'CSC108', source)[0].answer, [1, 4]);
  rows[1].text = 'assert x > 0';
  assert.deepEqual(lessonExercises(rows, [], 'CSC108', source)[0].answer, [2, 4]);
});

test('MAT102 interleaves unmarked exercises with anchors, without duplicating anchored examples', () => {
  const rows = [
    row('first', 'Example:'),
    row('plain', 'Select an even number.'),
    row('a', 'A.$1$'),
    row('b', 'B. $2$'),
    row('answer', 'Answer:'),
    row('letter', 'A'),
    row('overlap', 'Exercise'),
    row('pick', 'Choose one.'),
    row('left', 'A. $x$'),
    row('right', 'B. $y$'),
    row('fill', 'Summary:'),
    row('last', 'Take Home Exercise:'),
    row('proof', 'Show that $x+x=2x$.'),
    row('lecture', 'Step 1: expand.'),
  ];
  const { problems, questions } = exam(rows, [choice], 'MAT 102');
  assert.deepEqual(
    problems.map((p) => [p.order, p.type]),
    [
      [1, 'choice'],
      [2, 'choice'],
      [3, 'proof'],
    ],
  );
  const [plain, marked, proof] = problems;
  assert.equal(plain.publicContent.stem, 'Select an even number.');
  assert.equal(plain.publicContent.selectionMode, 'single');
  assert.deepEqual(
    plain.publicContent.options.map((option) => option.label),
    ['$1$', '$2$'],
  );
  assert.equal(plain.grading.handoutChoice, 'A');
  assert.equal(plain.grading.correctOptionIds, undefined);
  assert.deepEqual([...questions.entries()], [[marked.id, choice]]);
  assert.deepEqual(marked.grading.correctOptionIds, ['right']);
  assert.equal(proof.publicContent.stem, 'Show that $x+x=2x$.');
  assert.equal(exam(rows, [choice], 'MAT1020').problems.length, 1);
});

test('a marked question terminates the preceding unmarked answer even without a heading', () => {
  const rows = [
    row('plain', 'Exercise:'),
    row('proof', 'Prove that 2 is even.'),
    row('answer', 'Answer:'),
    row('reason', 'Twice one.'),
    row('pick', 'Choose one.'),
    row('left', 'A. Yes'),
    row('right', 'B. No'),
    row('fill', 'Summary:'),
  ];
  const { problems } = exam(rows, [choice]);
  assert.equal(problems.length, 2);
  assert.equal(problems[0].grading.referenceAnswer, 'Twice one.');
});

test('unmarked formulas and picture-only answers remain separate from the question', () => {
  const rows = [
    row('one', 'Exercise'),
    row('math', 'Simplify $x^2/x$ for $x>0$.', ['given.png']),
    row('marker', 'Answer:'),
    row('value', '$x$', ['solution.png']),
    row('two', '考试真题：'),
    row('', '', ['question.png']),
    row('heading', 'Answer:'),
    row('', '', ['answer.png']),
  ];
  const { problems, questions } = exam(rows);
  assert.equal(questions.size, 0);
  const [math, picture] = problems;
  assert.equal(math.type, 'short_answer');
  assert.equal(math.publicContent.stem, rows[1].text);
  assert.equal(math.grading.referenceAnswer, '$x$');
  const images = (problem) =>
    problem.publicContent.assets.images.map(({ role, src }) => [role, src]);
  assert.deepEqual(images(math), [
    ['question', 'given.png'],
    ['explanation', 'solution.png'],
  ]);
  assert.deepEqual(images(picture), [
    ['question', 'question.png'],
    ['explanation', 'answer.png'],
  ]);
});

test('choice grading uses returned option IDs even when local answers are hidden', async () => {
  const { answers, ...publicChoice } = choice;
  for (const [option, status, score] of [
    ['right', 'passed', 1],
    ['left', 'failed', 0],
  ]) {
    const result = await gradeHandout(
      publicChoice,
      { kind: 'choice', selectedOptionIds: [option] },
      async (q, selected) => {
        assert.equal(q, publicChoice);
        return gradeChoice(choice, selected);
      },
    );
    assert.equal(result.status, status);
    assert.equal(result.score, score);
    assert.equal(result.autoGraded, true);
    assert.deepEqual(result.correctOptionIds, answers);
  }
});

test('fill and table grading follows field order, including omitted fields and weighted scores', async () => {
  const correct = await gradeHandout(fill, { kind: 'blanks', blanks: { 1: '42' } }, gradeFill);
  assert.equal(correct.status, 'passed');
  const partial = await gradeHandout(grid, { kind: 'blanks', blanks: { 1: '25' } }, gradeFill);
  assert.equal(partial.status, 'partial');
  assert.equal(partial.score, 0.75);
  assert.deepEqual(partial.cells, [
    { key: '2', correct: false },
    { key: '1', correct: true },
  ]);
});

test('unmarked answers are saved without grading, invalid anchored input never calls the grader', async () => {
  const neverGrade = () => assert.fail('Unexpected grading request');
  const pending = await gradeHandout(
    undefined,
    { kind: 'choice', selectedOptionIds: ['A'] },
    neverGrade,
  );
  assert.equal(pending.autoGraded, false);
  assert.equal(pending.score, null);
  assert.equal(pending.status, 'pending');
  await assert.rejects(
    gradeHandout(choice, { kind: 'choice', selectedOptionIds: [] }, neverGrade),
    /先作答/,
  );
  await assert.rejects(
    gradeHandout(fill, { kind: 'blanks', blanks: { 1: '  ' } }, neverGrade),
    /先作答/,
  );
  await assert.rejects(
    gradeHandout(grid, { kind: 'blanks', blanks: { 1: 'a'.repeat(1025) } }, neverGrade),
    /1024/,
  );
});

test('the reader and expanded practice title use the course name once', () => {
  assert.equal(handoutTitle('02_全称命题.docx', 'MAT102'), '全称命题');
  assert.equal(handoutTitle('MAT102 01_Logic_Sets · 轻排版.docx', 'MAT102'), 'Logic Sets · 轻排版');
  assert.equal(handoutTitle('Data_Layout.docx', 'CSC108'), 'Data_Layout');
});

test('inline and expanded submissions preserve official grades and never grade printed examples', async () => {
  const writes = [];
  const store = {
    saveProblemAttempt: async (input) => {
      writes.push(input);
      return { attempt: input };
    },
  };
  const handout = {
    store,
    grade: (id, answer) => gradeHandout(id === 'pick' ? choice : undefined, answer, gradeChoice),
  };
  const answer = { kind: 'choice', selectedOptionIds: ['right'] };
  const result = await submitHandout(handout, 'pick', answer);
  assert.equal(result.grade.status, 'passed');
  assert.deepEqual(writes[0].result.correctOptionIds, ['right']);
  await submitHandout(handout, 'example', answer);
  assert.equal(writes[1].status, 'pending');
  assert.equal(writes[1].score, null);
  assert.equal(writes[1].result.autoGraded, false);
  assert.deepEqual(writes[1].answer, answer);
  await assert.rejects(
    submitHandout(handout, 'pick', { kind: 'choice', selectedOptionIds: [] }),
    /先作答/,
  );
  assert.equal(writes.length, 2);
});
