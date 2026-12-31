import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { writtenGrid } = load('../../apps/native/src/components/problem-bank/written-grid.ts');
const { AnswerTableBlocks, atAnswerStart } = load(
  '../../apps/native/src/components/word-editor/answer-selection.ts',
);
const { paperTabAt } = load('../../apps/native/src/components/word-editor/answer-hit.ts');
const { selectionLocked } = load('../../apps/native/src/components/word-context.ts');

const { table } = writtenGrid({
  type: 'short_answer',
  stem: 'Fill the payoff matrix.\n| A / B | C | D |\n| --- | --- | --- |\n| E | 待填写 | 待填写 |\n| F | 待填写 | 待填写 |',
});
const paragraph = (nodeId, text = '') => ({ nodeId, text, type: 'paragraph' });
const cell = (nodeId, rowIndex, columnIndex) => ({
  ...paragraph(nodeId),
  tableContext: { tableOrdinal: 0, rowIndex, columnIndex, rowspan: 1, colspan: 1 },
});
const blocks = [
  paragraph('prompt'),
  paragraph('label'),
  cell('heading', 0, 2),
  cell('number', 1, 0),
  cell('given', 1, 1),
  cell('a', 1, 2),
  cell('b', 1, 3),
  cell('c', 2, 2),
  cell('d', 2, 3),
  paragraph('why', 'First'),
  paragraph('more', 'Second'),
];
const point = (blockId, offset = 0) => ({ kind: 'text', blockId, offset });
const select = (start, end = start) => ({
  kind: 'selection',
  start: point(start),
  end: point(end),
});

test('Tab skips mixed-column givens and reaches a blank iteration number and the notes', () => {
  const grid = new AnswerTableBlocks();
  const { table } = writtenGrid({
    type: 'short_answer',
    stem: 'Complete the table for each iteration.\n| Iteration number | value |\n|---|---|\n| 0 | 3 |\n| 1 | |\n| | |',
  });
  grid.update(
    [
      paragraph('prompt'),
      cell('n', 0, 0),
      cell('value', 0, 1),
      cell('zero', 1, 0),
      cell('example', 1, 1),
      cell('one', 2, 0),
      cell('first', 2, 1),
      cell('next', 3, 0),
      cell('second', 3, 1),
      paragraph('note'),
    ],
    table,
  );
  for (const id of ['prompt', 'n', 'value', 'zero', 'example', 'one'])
    assert.equal(selectionLocked(select(id), grid), true);
  assert.deepEqual(grid.range(), select('first'));
  assert.deepEqual(grid.range('first', 'next'), select('next'));
  assert.deepEqual(grid.range('next', 'next'), select('second'));
  assert.deepEqual(grid.range('second', 'next'), select('note'));
  assert.equal(selectionLocked(select('first', 'next'), grid), true);
});

test('Tab reaches the explanation as one range, without crossing the table on edit or backspace', () => {
  const grid = new AnswerTableBlocks();
  grid.update(blocks, table);
  assert.deepEqual(grid.range(), select('a'));
  assert.deepEqual(grid.range('c', 'next'), select('d'));
  assert.deepEqual(grid.range('d', 'next'), select('why'));
  assert.deepEqual(grid.range('more', 'previous'), select('d'));
  assert.deepEqual(grid.range('more', 'all'), { ...select('why'), end: point('more', 6) });
  assert.equal(grid.coordinate('why'), undefined);
  assert.deepEqual(grid.coordinate('d'), cell('d', 2, 3).tableContext);
  assert.deepEqual(grid.range('d', 'all'), select('d'));
  assert.equal(atAnswerStart(select('why'), grid.firstBlock('why')), true);
  assert.equal(atAnswerStart(select('more'), grid.firstBlock('more')), false);
  assert.equal(selectionLocked(select('more', 'why'), grid), false);
  assert.equal(selectionLocked(select('why', 'more'), grid), false);
  for (const id of ['prompt', 'label', 'heading', 'number', 'given', 'unknown']) {
    assert.equal(selectionLocked(select(id), grid), true, id);
  }
  for (const id of ['prompt', 'given', 'd']) {
    assert.equal(selectionLocked(select(id, 'more'), grid), true);
    assert.equal(selectionLocked(select('why', id), grid), true);
  }
});

test('refreshing the grid drops stale paragraphs and only a complete marked matrix unlocks notes', () => {
  const grid = new AnswerTableBlocks();
  grid.update(blocks, table);
  grid.update([...blocks.slice(0, -2), paragraph('new')], table);
  assert.deepEqual(grid.range('d', 'next'), select('new'));
  assert.equal(grid.has('why'), true);
  grid.update(
    blocks.filter((block) => block.nodeId !== 'd'),
    table,
  );
  assert.equal(grid.has('why'), true);
  grid.update(blocks, structuredClone(table));
  assert.deepEqual(grid.range('d', 'next'), select('a'));
  assert.equal(grid.has('why'), true);
  assert.equal(grid.range('more', 'all'), undefined);
});

test('clicks distinguish cells, explanatory text, continuation pages, blank space and margins', () => {
  const grid = new AnswerTableBlocks();
  grid.update(blocks, table);
  const line = (blockId, top) => ({ dataset: { blockId }, getBoundingClientRect: () => ({ top }) });
  const box = (id, left) => ({
    getBoundingClientRect: () => ({ left, right: left + 200, top: 210, bottom: 260 }),
    querySelector: () => line(id, 220),
  });
  const page = {
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 794,
      height: 1123,
      right: 794,
      bottom: 1123,
    }),
    querySelectorAll: (selector) =>
      selector === '.ts-tchrome-cell'
        ? [box('given', 100), box('d', 300)]
        : [line('prompt', 90), line('d', 220), line('why', 270)],
  };
  const root = { querySelectorAll: () => [page] };
  const click = (x, y, review = false) => paperTabAt(root, { x, y }, {}, grid, review);
  assert.equal(click(150, 90), '试题');
  assert.equal(click(150, 220), '试题');
  assert.equal(click(350, 220), '开始');
  assert.equal(click(350, 275), '开始');
  assert.equal(click(350, 700), '开始');
  assert.equal(click(350, 700, true), '试题');
  assert.equal(click(20, 700), '试题');
  assert.equal(click(350, 1100), '试题');
  grid.update(blocks, structuredClone(table));
  assert.equal(click(350, 700), '试题');
  grid.update(blocks, table);
  page.querySelectorAll = (selector) =>
    selector === '.ts-tchrome-cell' ? [] : [line('more', 100)];
  assert.equal(click(350, 120), '开始');
  assert.equal(click(350, 700), '开始');
});
