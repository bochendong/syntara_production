import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectionLocked } from '../../apps/native/src/components/word-context.ts';
import { applyWordStyle, paragraphStyles } from '../../apps/native/src/components/word-styles.ts';
import {
  answerRange,
  atAnswerStart,
  mutatingKey,
} from '../../apps/native/src/components/word-editor/answer-selection.ts';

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
