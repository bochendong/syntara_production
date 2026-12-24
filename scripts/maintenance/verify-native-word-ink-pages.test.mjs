import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insertionIndex,
  paperPages,
  paperPattern,
} from '../../apps/native/src/components/word-paper.ts';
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

test('Page positions include before the first page, between pages and at the end', () => {
  assert.equal(insertionIndex('before', 1, 5), 0);
  assert.equal(insertionIndex('before', 4, 5), 3);
  assert.equal(insertionIndex('after', 2, 5), 2);
  assert.equal(insertionIndex('end', 2, 5), 5);
  assert.throws(() => insertionIndex('before', NaN, 5));
  assert.throws(() => insertionIndex('after', 6, 5));
});

test('Papers follow their anchors independently of ink and undone sheets stay absent', () => {
  const papers = {
    'word:2': 'dots',
    'word-added:a': 'grid',
    'word-added:b': 'blank',
    'word-added:c': 'current',
  };
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(paperPages(wordInkAnchors(layout({ a: 0, c: 3 }, 4), ids), papers), [
    { page: 1, paper: 'grid' },
    { page: 3, paper: 'dots' },
  ]);
  assert.deepEqual(paperPages(wordInkAnchors(layout({ a: 0, b: 1, c: 4 }, 5), ids), papers), [
    { page: 1, paper: 'grid' },
    { page: 2, paper: 'blank' },
    { page: 4, paper: 'dots' },
  ]);
});

test('Letter notebook ruling keeps its gutters, margin and edge-to-edge grid', () => {
  const pattern = (paper) => paperPattern(paper, 816, 1056);
  const { lines } = pattern('columns');
  assert.equal(lines.length, 42 * 3);
  assert.deepEqual(lines.slice(0, 3), [
    [41, 66, 277, 66],
    [290, 66, 526, 66],
    [539, 66, 775, 66],
  ]);
  const ruled = pattern('ruled');
  assert.equal(ruled.marginRule.x, 86);
  assert.equal(ruled.lines.length, 46);
  assert.ok(ruled.lines.every(([x, , end]) => x === 0 && end === 816));
  const graph = pattern('graph');
  assert.equal(graph.lines.filter(([x, , end]) => x === 0 && end === 816).length, 49);
  assert.equal(graph.lines.filter(([, y, , end]) => y === 0 && end === 1056).length, 38);
  assert.deepEqual(pattern('lined').lines[0], [45, 106, 771, 106]);
  assert.deepEqual(pattern('grid').lines[0], [45, 45, 771, 45]);
  assert.equal(pattern('blank').background, 'ffffff');
});
