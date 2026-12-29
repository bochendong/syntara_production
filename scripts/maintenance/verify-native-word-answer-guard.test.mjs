import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';
import { currentTable } from '../../apps/native/src/components/word-table.ts';
import { selectionLocked } from '../../apps/native/src/components/word-context.ts';
import { applyWordStyle, paragraphStyles } from '../../apps/native/src/components/word-styles.ts';
const { AnswerTableBlocks, answerRange, atAnswerStart, mutatingKey } = createJiti(import.meta.url)(
  '../../apps/native/src/components/word-editor/answer-selection.ts',
);

const point = (blockId, offset = 0) => ({ kind: 'text', blockId, offset });
const select = (start, end = start) => ({ kind: 'selection', start, end });
const paragraphs = ['course', 'question', 'label', 'first', 'last'].map((nodeId) => ({
  nodeId,
  text: nodeId,
}));

test('Word answer focus and select-all share the same live set of protected paragraphs', () => {
  const ids = new Set(['old']);
  const first = answerRange(paragraphs, 3, ids, false);
  assert.deepEqual([...ids], ['course', 'question', 'label']);
  assert.deepEqual(first, select(point('first')));
  const all = answerRange(paragraphs, 3, ids, true);
  assert.deepEqual(all, select(point('first'), point('last', 4)));
  assert.equal(selectionLocked(all, ids), false);
  assert.throws(() => answerRange(paragraphs, 5, ids, true), /缺少作答/);
  assert.equal(ids.has('question'), true);
});

test('answer mutations reject locked and mixed ranges in either direction, including native paste targets', () => {
  const ids = new Set(['question']);
  const q = point('question', 4),
    a = point('answer', 3);
  for (const target of [
    null,
    select(q),
    select(q, a),
    select(a, q),
    select({ kind: 'nodeEdge' }, a),
    { ...select(a), story: { storyType: 'header' } },
    select({ ...a, story: { storyType: 'footer' } }),
  ]) {
    assert.equal(selectionLocked(target, ids), true);
    assert.equal(selectionLocked(target), false);
  }
  assert.equal(selectionLocked(select(a), new Set()), true);
  assert.equal(selectionLocked(select(a), ids), false);
  assert.equal(selectionLocked(null, ids, select(a, a)), false);
  assert.equal(selectionLocked(null, ids, select(a, q)), true);
  assert.equal(selectionLocked(select(a), ids, select(q, a)), true);
});

test('backspace is guarded at the prompt boundary only, including after select-all and replacement', () => {
  assert.equal(atAnswerStart(select(point('first')), 'first'), true);
  assert.equal(atAnswerStart(select(point('first', 1)), 'first'), false);
  assert.equal(atAnswerStart(select(point('first'), point('last')), 'first'), false);
  assert.equal(atAnswerStart(select(point('last')), 'first'), false);
  assert.equal(atAnswerStart(select(point('last')), 'last'), true);
});

test('typing, deletion and formatting must be checked, copy, select-all, navigation and undo remain available', () => {
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'])
    assert.equal(mutatingKey({ key }), false);
  for (const key of ['a', '空', 'Backspace', 'Delete', 'Enter', 'Tab'])
    assert.equal(mutatingKey({ key }), true);
  for (const mod of ['metaKey', 'ctrlKey']) {
    for (const key of ['x', 'v', 'b', 'i', 'u'])
      assert.equal(mutatingKey({ key, [mod]: true }), true);
    for (const key of ['a', 'c', 'f', 's', 'z', 'y'])
      assert.equal(mutatingKey({ key, [mod]: true }), false);
    assert.equal(mutatingKey({ key: 'Z', [mod]: true, shiftKey: true }), false);
  }
});

test('a delayed style lookup cannot format a question selected while it was loading', async () => {
  let locked = false;
  const instance = {
    activeEditor: {
      doc: {
        styles: {
          getCatalog: async () => {
            locked = true;
            return {
              styles: [
                {
                  id: 'Heading1',
                  name: 'Heading 1',
                  type: 'paragraph',
                  aliases: [],
                  visibility: { effectivelyHidden: false },
                },
              ],
            };
          },
        },
      },
    },
    ui: { toolbar: { executeAsync: () => assert.fail('must never change the prompt') } },
  };
  const style = paragraphStyles([])[1];
  await assert.rejects(
    applyWordStyle(instance, style, 'Arial', () => locked),
    /题面只读/,
  );
});

const table = {
  rows: [{}, {}],
  columns: [{ role: 'given' }, { role: 'answer' }, { role: 'given' }, { role: 'answer' }],
};
const cell = (nodeId, rowIndex, columnIndex, options) => ({
  nodeId,
  text: nodeId,
  tableContext: { tableOrdinal: 0, rowIndex, columnIndex, rowspan: 1, colspan: 1, ...options },
});
const gridBlocks = [
  ...paragraphs,
  cell('header', 0, 2),
  cell('rowLabel', 1, 0),
  cell('given', 1, 1),
  cell('a', 1, 2),
  cell('continuation', 1, 2),
  cell('givenBetweenAnswers', 1, 3),
  cell('b', 1, 4),
  cell('c', 2, 2),
  cell('d', 2, 4),
  cell('nested', 1, 2, { parentTableOrdinal: 0 }),
  cell('extraTable', 1, 2, { tableOrdinal: 1 }),
  cell('extraRow', 3, 2),
  cell('merged', 1, 2, { colspan: 2 }),
];

test('a Word table restricts editing to known paragraphs in a single answer cell', () => {
  const grid = new AnswerTableBlocks();
  assert.equal(selectionLocked(select(point('a')), grid), true);
  grid.update(gridBlocks, table);
  for (const id of [
    'header',
    'course',
    'question',
    'label',
    'rowLabel',
    'given',
    'givenBetweenAnswers',
    'nested',
    'extraTable',
    'extraRow',
    'merged',
    'unknown',
  ]) {
    assert.equal(selectionLocked(select(point(id)), grid), true, id);
  }
  for (const id of ['a', 'b', 'c', 'd', 'continuation']) {
    assert.equal(selectionLocked(select(point(id)), grid), false, id);
  }
  assert.equal(selectionLocked(select(point('a'), point('continuation')), grid), false);
  assert.equal(selectionLocked(select(point('b'), point('a')), grid), true);
  assert.equal(selectionLocked(select(point('a'), point('c')), grid), true);
  assert.equal(selectionLocked(select(point('b')), grid, select(point('b'))), true);
  assert.equal(selectionLocked(null, grid, select(point('b'))), true);
  assert.equal(
    currentTable(
      {
        inTable: true,
        tableNodeId: 'exam-table',
        cellNodeId: 'cell-a',
        rowIndex: 1,
        columnIndex: 2,
      },
      grid,
    ),
    undefined,
  );
});

test('image-only answers keep their paragraph target and Tab order', () => {
  const grid = new AnswerTableBlocks();
  grid.update(
    gridBlocks.map((b) =>
      b.nodeId === 'b' ? { ...b, type: 'image', nodeId: 'img:b:0', text: '' } : b,
    ),
    table,
  );
  assert.deepEqual(grid.position('b'), { index: 1, count: 4 });
  assert.deepEqual(grid.range('a', 'next'), select(point('b')));
  assert.deepEqual(grid.range('b', 'next'), select(point('c')));
  assert.deepEqual(grid.range('c', 'previous'), select(point('b')));
  assert.equal(grid.has('given'), true);
});

test('Word table focus and Tab stay in answer cells and select-all is local to one cell', () => {
  const grid = new AnswerTableBlocks();
  grid.update(gridBlocks, table);
  assert.deepEqual(grid.range(), select(point('a')));
  assert.deepEqual(
    grid.range('continuation', 'all'),
    select(point('a'), point('continuation', 12)),
  );
  assert.equal(grid.range('given', 'all'), undefined);
  assert.equal(grid.firstBlock('continuation'), 'a');
  assert.deepEqual(grid.position('given'), { index: -1, count: 4 });
  assert.deepEqual(grid.position('continuation'), { index: 0, count: 4 });
  assert.deepEqual(grid.position('d'), { index: 3, count: 4 });
  for (const [from, to] of [
    ['continuation', 'b'],
    ['b', 'c'],
    ['c', 'd'],
    ['d', 'a'],
  ]) {
    assert.deepEqual(grid.range(from, 'next'), select(point(to)));
    assert.deepEqual(grid.range(to, 'previous'), select(point(grid.firstBlock(from))));
  }
  grid.update([paragraphs[0], cell('afterUndo', 1, 2)], table);
  assert.equal(selectionLocked(select(point('a')), grid), true);
  assert.equal(selectionLocked(select(point('afterUndo')), grid), false);
  assert.deepEqual(grid.range(), select(point('afterUndo')));
});
