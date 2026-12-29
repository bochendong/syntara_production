import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');
const { lessonExercises, speedUpCourse } = load('../../apps/native/src/data/handout-exam.ts');
const { handoutPage, memoryAnswerSpace, practicePages } = load(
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
  const replaced = memoryAnswerSpace(rows, exercises);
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
    assert.equal(memoryAnswerSpace([rows[0], { ...rows[1], ...patch }], exercises).size, 0);
  }
  for (const kind of ['true_false', 'code', 'short_answer', 'fill']) {
    const other = { ...exercise, q: { ...exercise.q, kind } };
    assert.equal(memoryAnswerSpace(rows, [other]).size, 0);
  }
  assert.equal(memoryAnswerSpace(rows, [exercise, { start: 1 }]).size, 0);
  assert.deepEqual([...memoryAnswerSpace([...rows, { id: 'next', text: '' }], exercises)], [1]);
});
