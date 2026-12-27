import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { mat102Reading } = load('../../apps/native/src/data/mat102-reading.ts');
const { lessonExercises } = load('../../apps/native/src/data/handout-exam.ts');
const row = (text = '', extra = {}) => ({
  text,
  style: '',
  picture: false,
  table: false,
  list: false,
  ...extra,
});
const picture = () => row('', { picture: true });
const title = (text) => row(text, { style: 'afb' });
const table = (text) => row(text, { table: true });
const read = (rows) => mat102Reading(rows, lessonExercises(rows, [], 'MAT102'));

test('keeps the original cover and disclaimer spacing, then compresses writing room by original row ID', () => {
  const rows = [
    picture(),
    row(),
    row(),
    row('Instructor'),
    row('Disclaimer'),
    row(),
    row('Text'),
    row(),
    row(),
    title('Basic Logic'),
    row('Exercise:'),
    row('Draw a diagram'),
    ...Array.from({ length: 36 }, () => row()),
    picture(),
  ];
  const before = structuredClone(rows);
  const changes = read(rows);
  assert.equal(changes.size, 36);
  assert.equal(changes.get(12), 'space');
  for (let i = 13; i < 48; i++) assert.equal(changes.get(i), 'omit');
  assert.deepEqual(rows, before);
});

test('only whitespace, empty equations and wholly empty grids join the same gap', () => {
  const rows = [
    picture(),
    row(' \u00a0'),
    row('$\\space $'),
    table('|  |  |\n| --- | --- |\n|  |  |'),
    table(''),
    table('|  | P |\n| --- | --- |\n|  |  |'),
    row(),
    table('|  |  |\n| --- | --- |\n| --- |  |'),
    row('$x$'),
    row('', { page: true }),
    row('', { code: { code: 'print(1)' } }),
    row('', { list: true }),
    row('', { picture: true, table: true }),
    row(),
  ];
  assert.deepEqual(
    [...read(rows)],
    [
      [1, 'space'],
      [2, 'omit'],
      [3, 'omit'],
      [4, 'omit'],
      [6, 'space'],
      [13, 'space'],
    ],
  );
});

test('folds only explicit parsed answers, including image answers and their internal spacing', () => {
  const rows = [
    title('Quantifiers'),
    row('Example：'),
    row('Study the figure'),
    picture(),
    row(),
    row(),
    row('Answer:'),
    row(),
    picture(),
    row(),
    row('Exercise'),
    row('Compute.'),
    row('答案：'),
    row('$1$'),
    row(),
    table('| A |\n| --- |\n| B |'),
    row('同时，还有另一个概念。'),
    title('Next unit'),
  ];
  assert.deepEqual(
    [...read(rows)],
    [
      [4, 'space'],
      [5, 'omit'],
      [6, 'answer'],
      [7, 'answer'],
      [8, 'answer'],
      [9, 'space'],
      [12, 'answer'],
      [13, 'answer'],
      [14, 'answer'],
      [15, 'answer'],
    ],
  );
});

test('an unparsed Answer heading, empty response or unrelated discussion never starts a fold', () => {
  const rows = [
    row('Example'),
    row('Write a proof'),
    row('Answer:'),
    row(),
    row(),
    row('Exercise'),
    row('Prove another claim.'),
    row('Answer：'),
    row(),
    title('Truth table'),
    row('Read this carefully.'),
  ];
  assert.deepEqual(
    [...read(rows)],
    [
      [3, 'space'],
      [4, 'omit'],
      [8, 'space'],
    ],
  );
  const discussion = [
    row('Example'),
    row('Question'),
    row('Answer'),
    row('Remark'),
    row('Lecture text'),
  ];
  assert.deepEqual([...mat102Reading(discussion, [])], []);
  assert.deepEqual([...mat102Reading(discussion, [{ start: 0, end: 2, answer: [4, 5] }])], []);
  assert.deepEqual([...mat102Reading(discussion, [{ start: 0, end: 2, answer: [3, 8] }])], []);
});
