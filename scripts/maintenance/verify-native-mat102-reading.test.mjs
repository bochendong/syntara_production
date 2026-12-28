import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { mat102Reading, practiceSpace, wordCrop } = load(
  '../../apps/native/src/data/mat102-reading.ts',
);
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

test('rebuilds only a bounded rectangular Word crop inside the existing picture frame', () => {
  assert.equal(wordCrop('rect(20% 70% 45% 20%)'), 'scale(2, 4) translate(-20%, -20%)');
  assert.match(wordCrop('rect(39.78% 63.51% 68.61% 37.51%)'), /^scale\(3\.846/);
  for (const clip of [
    'none',
    'rect(10% 15% 15% 19%)',
    'rect(1% 101% 50% 0%)',
    'rect(1% 80% 8% 79%)',
    'url(other)',
  ])
    assert.equal(wordCrop(clip), undefined);
});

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

test('folds only the parsed quantifier explanation and preserves adjacent teaching paragraphs', () => {
  const rows = [
    row('Example'),
    row('有以下几种可能：'),
    row('$p$'),
    row('$q$'),
    row(),
    row(),
    row('那么显然第一种是错误的。'),
    row('Example'),
    row('有以下几种可能：'),
    row('$x$'),
    row('$y$'),
    row('因此我们当然要选择第一种了，第一种才解释除了我们文字的意思'),
    title('Canonical Form'),
    row('我们把这两种统称为Canonical Form'),
  ];
  assert.deepEqual(
    [...read(rows)],
    [
      [4, 'space'],
      [5, 'omit'],
      [6, 'answer'],
      [11, 'answer'],
    ],
  );
  assert.equal(mat102Reading(rows, []).has(6), false);
  const exercise = { start: 7, end: 11, options: [9, 10] };
  assert.equal(mat102Reading(rows, [{ ...exercise, answer: [11, 13] }]).has(11), false);
  assert.equal(mat102Reading(rows, [{ ...exercise, answer: [12, 13] }]).has(12), false);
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

test('live exercise boxes take the place of empty Answer lines without eating a following section', () => {
  const rows = [
    row('Example'),
    row('A'),
    row(),
    row('Answer:'),
    row(),
    row('Exercise'),
    row('B'),
    row('Answer：'),
    row(),
    title('Sets'),
    row('An exercise follows.'),
  ];
  const exercises = lessonExercises(rows, [], 'MAT102');
  assert.deepEqual(
    [...practiceSpace(rows, exercises)].sort((a, b) => a - b),
    [2, 3, 4, 7, 8],
  );
  assert.equal(mat102Reading(rows, exercises).has(3), false);
});
