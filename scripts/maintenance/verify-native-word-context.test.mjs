import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contextSelection } from '../../apps/native/src/components/word-context.ts';

test('Right click outside an existing selection resolves the clicked Word block before the host snapshot updates', () => {
  const range = (id) => ({
    kind: 'selection',
    start: { kind: 'text', blockId: id, offset: 0 },
    end: { kind: 'text', blockId: id, offset: 2 },
  });
  const prompt = range('question'),
    answer = range('answer'),
    guard = new Set(['question']);
  assert.deepEqual(contextSelection(prompt, answer, true, guard), {
    locked: true,
    selected: false,
  });
  assert.deepEqual(contextSelection(answer, prompt, true, guard), {
    locked: false,
    selected: false,
  });
  assert.deepEqual(contextSelection(undefined, answer, true, guard), {
    locked: false,
    selected: true,
  });
  assert.deepEqual(contextSelection(undefined, { ...answer, end: prompt.end }, true, guard), {
    locked: true,
    selected: true,
  });
  assert.deepEqual(contextSelection(undefined, null, true), { locked: false, selected: true });
});
