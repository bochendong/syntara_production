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

test('bank grids follow all four borders of each answer without changing other paper', () => {
  const left = 96.5,
    right = 719.5;
  for (const paper of ['grid', 'graph']) {
    for (const rows of [[160.5, 968], [134, 444, 509.5, 672, 770, 968.5], [112], [968], []]) {
      const { lines } = paperPattern(paper, 816, 1056, { left, right, rows });
      const xs = lines.filter(([x, , end]) => x === end).map(([x]) => x);
      const ys = lines.filter(([, y, , end]) => y === end).map(([, y]) => y);
      assert.ok(xs.includes(left) && xs.includes(right));
      for (const row of rows) assert.ok(ys.includes(row));
      for (const ticks of [xs, ys]) {
        for (let i = 1; i < ticks.length; i++) {
          const gap = ticks[i] - ticks[i - 1];
          assert.ok(gap >= 18 && gap <= 26, String(gap));
        }
      }
      assert.ok(lines.every(([x, y, u, v]) => x >= 0 && y >= 0 && u <= 816 && v <= 1056));
      if (paper === 'graph')
        assert.ok(lines.every(([x, y, u, v]) => (x === 0 && u === 816) || (y === 0 && v === 1056)));
    }
  }
  for (const paper of ['blank', 'cornell']) {
    assert.deepEqual(
      paperPattern(paper, 816, 1056, { left, right, rows: [157, 968] }),
      paperPattern(paper, 816, 1056),
    );
  }
});

test('bank ruling passes through every top and bottom edge while preserving paper margins', () => {
  const frame = { left: 96.5, right: 719.5, rows: [134, 444.5, 509.5, 672, 770, 968.5] };
  for (const paper of ['lined', 'ruled', 'columns']) {
    const original = paperPattern(paper, 816, 1056);
    const aligned = paperPattern(paper, 816, 1056, frame);
    const segments = paper === 'columns' ? 3 : 1;
    assert.equal(aligned.step, original.step);
    assert.deepEqual(aligned.marginRule, original.marginRule);
    for (const row of frame.rows) {
      assert.deepEqual(
        aligned.lines.filter(([, y]) => y === row),
        original.lines.slice(0, segments).map(([x, , u]) => [x, row, u, row]),
      );
    }
    const rows = [...new Set(aligned.lines.map(([, y]) => y))];
    for (let i = 1; i < rows.length; i++) {
      const gap = rows[i] - rows[i - 1];
      assert.ok(gap > original.step * 0.75 && gap < original.step * 1.25);
    }
    assert.deepEqual(paperPattern(paper, 816, 1056, { ...frame, rows: [] }), original);
  }
});

test('bank dots land on every frame corner and match the square grid between answers', () => {
  const frame = { left: 96.5, right: 719.5, rows: [134, 444, 509.5, 672, 770, 968.5] };
  const { lines, dots, step } = paperPattern('dots', 816, 1056, frame);
  const grid = paperPattern('grid', 816, 1056, frame).lines;
  assert.ok(dots);
  assert.deepEqual(
    lines.map(([, y]) => y),
    grid.filter(([, y, , v]) => y === v).map(([, y]) => y),
  );
  const xs = grid.filter(([x, , u]) => x === u).map(([x]) => x);
  for (const [start, y, end, v] of lines) {
    assert.equal(y, v);
    assert.deepEqual(
      xs.map((_, i) => start + 0.05 + i * step),
      xs,
    );
    assert.equal(end - 0.05, xs.at(-1));
  }
  const notebook = paperPattern('dots', 816, 1056);
  assert.equal(notebook.step, 22);
  assert.deepEqual(notebook.lines[0], [45, 45, 771, 45]);
});
