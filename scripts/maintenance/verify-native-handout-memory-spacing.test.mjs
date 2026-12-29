import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');
const { lessonExercises, speedUpCourse } = load('../../apps/native/src/data/handout-exam.ts');
const { handoutPage, authoredAnswerSpace, practicePages } = load(
  '../../apps/native/src/data/handout-layout.ts',
);
const { practiceSpace } = load('../../apps/native/src/data/mat102-reading.ts');
const rows = [
  { id: 'prompt', text: '在 append(7) 执行后、函数返回前，点击空格选择对象 ID。' },
  { id: 'end', text: '' },
];
const nodes = rows.map(({ id }) => ({ localName: 'p', getAttributeNS: () => id }));
const ranges = choiceRanges(nodes, [
  { kind: 'memory', stem: 'prompt', after: 'end', fields: [{ id: '1' }] },
]);
const exercises = lessonExercises(rows, ranges, 'CSC148');

test('the live CSC148 diagram replaces the reserved Word spacing instead of adding a blank sheet', () => {
  assert.equal(speedUpCourse('CSC148'), undefined);
  assert.equal(speedUpCourse('CSC108'), 'CSC108');
  const replaced = authoredAnswerSpace(rows, exercises);
  assert.deepEqual([...replaced], [1]);
  assert.deepEqual(replaced, practiceSpace(rows, exercises));
  const capacity = (handoutPage.height - handoutPage.top - handoutPage.bottom) / 15;
  const unit = { page: false, keep: false, lift: 0 };
  const question = [
    { ...unit, choice: '1', height: 40, keep: true },
    { ...unit, choice: '1', height: 600, panel: 'control' },
  ];
  const anchor = { ...unit, height: 9600 / 15 };
  assert.deepEqual([...practicePages([...question, anchor], capacity).starts], [0, 2]);
  const live = replaced.has(1) ? question : [...question, anchor];
  assert.deepEqual(practicePages(live, capacity).continuations, [0]);
});

test('the reader keeps other questions, authored content and paragraphs past the exact boundary', () => {
  const [exercise] = exercises;
  for (const patch of [
    { text: 'Next topic' },
    { picture: true },
    { table: true },
    { list: true },
    { code: { code: 'print(a)' } },
    { id: 'another' },
  ]) {
    assert.equal(authoredAnswerSpace([rows[0], { ...rows[1], ...patch }], exercises).size, 0);
  }
  for (const kind of ['true_false', 'fill']) {
    const other = { ...exercise, q: { ...exercise.q, kind } };
    assert.equal(authoredAnswerSpace(rows, [other]).size, 0);
    // An explicitly sized live frame replaces its own blank boundary.
    // Otherwise Auto would put that empty paragraph on an extra sheet.
    for (const answerSize of ['small', 'medium', 'large', 'auto']) {
      const sized = { ...other, q: { ...other.q, answerSize } };
      assert.deepEqual([...authoredAnswerSpace(rows, [sized])], [1]);
      assert.equal(authoredAnswerSpace([rows[0], { ...rows[1], text: '正文' }], [sized]).size, 0);
    }
  }
  assert.equal(authoredAnswerSpace(rows, [exercise, { start: 1 }]).size, 0);
  assert.deepEqual([...authoredAnswerSpace([...rows, { id: 'next', text: '' }], exercises)], [1]);
});

test('written answers replace only their own empty end paragraph and continue before the next prompt', () => {
  for (const kind of ['short_answer', 'code']) {
    const exercise = { ...exercises[0], q: { ...exercises[0].q, kind } };
    assert.deepEqual([...authoredAnswerSpace(rows, [exercise])], [1]);
    assert.equal(
      authoredAnswerSpace([rows[0], { ...rows[1], text: '保留正文' }], [exercise]).size,
      0,
    );
  }
  const sheet = [1, 2, 3, 4].flatMap((n) => [
    { height: 70, choice: String(n), lift: 0, page: true, keep: true },
    { height: 180, choice: String(n), lift: 0, panel: 'written', reserve: 180 },
  ]);
  for (const [height, extra] of [
    [180, 0],
    [800, 1],
    [1970, 2],
    [300, 0],
  ]) {
    sheet[1].height = height;
    const result = practicePages(sheet, 856, 1076);
    assert.deepEqual(result.continuations, [extra, 0, 0, 0]);
    assert.deepEqual([...result.starts], [0, 2, 4, 6]);
  }
});
