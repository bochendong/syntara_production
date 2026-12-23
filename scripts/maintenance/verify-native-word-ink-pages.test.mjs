import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPageStart, wordInkAnchors } from '../../apps/native/src/components/word-ink-pages.ts';

function layout(indices, count) {
  return {
    getSnapshot: () => ({
      pages: Array.from({ length: count }, (_, pageIndex) => ({ pageIndex })),
    }),
    pageIndexForBodyTarget: ({ paraId, blockOffset = 0 }) => {
      const i = indices[paraId];
      return typeof i === 'function' ? i(blockOffset) : (i ?? null);
    },
  };
}

test('Drawing adds a sheet after the viewed page even when typing ended elsewhere', () => {
  const blocks = ['intro', 'body', 'last'].map((nodeId) => ({ nodeId, text: 'example' }));
  const pages = layout({ intro: 0, body: 1, last: 2 }, 3);
  assert.deepEqual(nextPageStart(pages, blocks, 1), { nodeId: 'body', offset: 0 });
  assert.deepEqual(nextPageStart(pages, blocks, 2), { nodeId: 'last', offset: 0 });
  assert.throws(() => nextPageStart(pages, [{ ...blocks[1], tableContext: {} }], 1));
});

test('The first offset of a continued paragraph is the next physical page boundary', () => {
  const pages = layout({ long: (i) => Math.floor(i / 20) }, 3);
  for (const i of [1, 2])
    assert.deepEqual(nextPageStart(pages, [{ nodeId: 'long', text: 'a'.repeat(55) }], i), {
      nodeId: 'long',
      offset: i * 20,
    });
});

test('Inserting and undoing pages preserves each original sheet and hides ink on removed pages', () => {
  const ids = ['middle', 'last'];
  assert.deepEqual(wordInkAnchors(layout({ middle: 1, last: 3 }, 4), ids), [
    'word:1',
    'word-added:middle',
    'word:2',
    'word-added:last',
  ]);
  assert.deepEqual(wordInkAnchors(layout({}, 2), ids), ['word:1', 'word:2']);
});
