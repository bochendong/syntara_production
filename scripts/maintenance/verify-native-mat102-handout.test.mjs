import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { mat102Exercises } = createJiti(import.meta.url)(
  '../../apps/native/src/data/mat102-handout.ts',
);

function row(text, fields = {}) {
  return { text, style: '', picture: false, list: false, table: false, ...fields };
}

const item = (text) => row(text, { list: true });

test('keeps Word positions across blank paragraphs and separates explicit answers', () => {
  const rows = [
    row('Introduction', { style: 'afb' }),
    row('Example：', { style: '1' }),
    row(''),
    row('Which of the following is even?'),
    row('A.$5$'),
    row(''),
    row('B. $6$'),
    row('Answer:'),
    row(' '),
    row('B'),
    row(''),
    row('Next unit', { style: 'aff1' }),
    row('Lecture text'),
  ];
  assert.deepEqual(mat102Exercises(rows), [
    { start: 1, end: 7, label: 'Example', options: [4, 6], answer: [9, 10] },
  ]);
});

test('counts pictures and tables as content but skips empty questions and empty answers', () => {
  const rows = [
    row('Exercise'),
    row(''),
    row('考试真题'),
    row('', { picture: true }),
    row('Answer：'),
    row(''),
    row('考试真题：'),
    row('Draw a grid'),
    row('Answer'),
    row('', { picture: true }),
    row('Example'),
    row('Fill the table'),
    row('答案：'),
    row('$x$'),
    row('', { table: true }),
    row('同时，还有一个新概念。'),
    row('Exercise:'),
  ];
  assert.deepEqual(mat102Exercises(rows), [
    { start: 2, end: 4, label: '考试真题' },
    { start: 6, end: 8, label: '考试真题', answer: [9, 10] },
    { start: 10, end: 12, label: 'Example', answer: [13, 15] },
  ]);
});

test('distinguishes Word choices from numbered subquestions and true/false statements', () => {
  const rows = [
    row('Example'),
    row('Select the correct assignment.'),
    item('A = False, B = True'),
    item('A = True, B = False'),
    row('True or False:'),
    item('$p$'),
    item('$q$'),
    row('Exercise:'),
    row('For each value'),
    item('Give an example.'),
    item('Prove it.'),
    row('将以下转化为符号语言'),
    row('两个选项：'),
    item('$x$'),
    item('$y$'),
    row('Summary:'),
    row('Review'),
  ];
  assert.deepEqual(mat102Exercises(rows), [
    { start: 0, end: 4, label: 'Example', options: [2, 3] },
    { start: 4, end: 7, label: 'True or False' },
    { start: 7, end: 11, label: 'Exercise' },
    { start: 11, end: 15, label: '将以下转化为符号语言', options: [13, 14] },
  ]);
});

test('does not include worked proofs or extract duplicate take-home questions', () => {
  const rows = [
    row('Show that $p=p$.'),
    row('Step 1. Write down the definition.'),
    row('Step 2. Apply the definition.'),
    row('Take Home Exercise:'),
    row(''),
    row('Show that $q=q$.'),
    row(''),
    row('Question 01'),
    row('What is equality?'),
    row('Here is a discussion.'),
    row('Next', { style: 'affa' }),
  ];
  assert.deepEqual(mat102Exercises(rows), [
    { start: 0, end: 1, label: 'Show that' },
    { start: 3, end: 6, label: 'Take Home Exercise' },
    { start: 7, end: 9, label: 'Question 01' },
  ]);
});

test('recognizes only the single printed explanation after each quantifier choice', () => {
  const rows = [
    row('Example'),
    row('有以下几种可能：'),
    row('$p$'),
    row('$q$'),
    row(''),
    row('那么显然第一种是错误的。'),
    row('Example'),
    row('有以下几种可能：'),
    row('$r$'),
    row('$s$'),
    row('因此我们当然要选择第一种了，第一种才解释除了我们文字的意思'),
    row('Canonical Form', { style: 'aff1' }),
    row('我们把这两种统称为Canonical Form'),
  ];
  const exercises = mat102Exercises(rows);
  assert.deepEqual(exercises, [
    { start: 0, end: 4, label: 'Example', options: [2, 3], answer: [5, 6] },
    { start: 6, end: 10, label: 'Example', options: [8, 9], answer: [10, 11] },
  ]);
  const { handoutProblems } = createJiti(import.meta.url)(
    '../../apps/native/src/data/handout-exam.ts',
  );
  const { problems } = handoutProblems(
    rows.map((row, i) => ({ ...row, id: 'p' + i, pictures: [] })),
    exercises,
    'MAT102',
  );
  for (const [i, exercise] of exercises.entries()) {
    const problem = problems[i];
    assert.equal(problem.id, 'word-handout:p' + exercise.start);
    assert.deepEqual(problem.grading, {
      type: 'choice',
      analysis: '原稿答案：' + rows[exercise.answer[0]].text,
    });
  }
});

test('leaves unrelated discussions, headings and explanations after non-choice prompts alone', () => {
  const options = [row('Example'), row('有以下几种可能：'), row('$p$'), row('$q$')];
  const explanation = '那么显然第一种是错误的。';
  for (const extra of [
    [row('那么显然第一种是错误的吗？')],
    [row('因此我们当然要选择第一种了吗？')],
    [row('因此要选择合适的定义。')],
    [row('Summary'), row(explanation)],
    [row(explanation, { style: 'aff1' })],
    [row(explanation, { picture: true })],
  ]) {
    assert.equal(mat102Exercises([...options, ...extra])[0].answer, undefined);
  }
  const [written] = mat102Exercises([row('Exercise'), row('Give a proof'), row(explanation)]);
  assert.equal(written.answer, undefined);
});

test('separates standalone instructions and does not infer an answer from a discussion', () => {
  const rows = [
    row('Example'),
    row('有以下几种可能：'),
    row('$p$'),
    row('$q$'),
    row('显然第二个才对。'),
    row('Determine whether these statements hold.'),
    item('Statement 1'),
    item('Statement 2'),
    row('易错考点：'),
    row('Why?'),
    row(''),
  ];
  assert.deepEqual(mat102Exercises(rows), [
    { start: 0, end: 4, label: 'Example', options: [2, 3] },
    { start: 5, end: 8, label: 'Determine whether' },
    { start: 8, end: 10, label: '易错考点' },
  ]);
});
