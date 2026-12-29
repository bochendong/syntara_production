import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cellExit,
  cellRows,
  minimumLine,
} from '../../apps/native/src/components/word-cell-math.ts';
import { wrapEquation } from '../../apps/native/src/components/word-equation-input.ts';
import {
  insertWordContent,
  insertEquationRows,
} from '../../apps/native/src/components/word-insert.ts';
import {
  equationKey,
  equationSpacing,
  selectedEquations,
} from '../../apps/native/src/components/word-equation-edit.ts';
import { equationScrollDelta } from '../../apps/native/src/components/word-equation-caret.ts';
import {
  answerFramePosition,
  equationOptionsPosition,
  cellClickAnchor,
  continuationOwner,
  draftPageFit,
  draftFrameTop,
  draftHeight,
  draftShift,
  draftRowMarks,
  draftLeading,
  needsCompactFrame,
  nestedParagraphAt,
  equationCell,
} from '../../apps/native/src/components/word-equation-layout.ts';

test('Equation options follow the painted arrow in both the document and the answer viewport', () => {
  const menu = { width: 154, height: 160 };
  const arrow = { right: 374, top: 344, bottom: 376 };
  const document = { left: 0, right: 620, top: 168, bottom: 740 };
  const answer = { left: 96, right: 530, top: 348, bottom: 740 };
  for (const view of [document, answer]) {
    assert.deepEqual(equationOptionsPosition(view, arrow, menu), { x: 220, above: false });
  }
  assert.equal(equationOptionsPosition(answer, { ...arrow, right: 130 }, menu).x, 102);
  assert.equal(equationOptionsPosition(answer, { ...arrow, right: 530 }, menu).x, 370);
  assert.equal(
    equationOptionsPosition(answer, { ...arrow, top: 660, bottom: 692 }, menu).above,
    true,
  );
});

test('Inline answer editing reserves the grip after the preceding text and inside the box', () => {
  for (const scale of [0.65, 1, 1.1, 1.5]) {
    const box = { left: 30, right: 30 + 600 * scale };
    const line = { left: box.left + 14 * scale };
    const end = line.left + 120 * scale;
    const inline = answerFramePosition(box, line, end, true, 32);
    assert.equal(inline.wrap, false);
    assert.ok(inline.left - 10 > end);
    const first = answerFramePosition(box, line, line.left, false, 32);
    assert.ok(first.left - 10 > box.left);
    const next = answerFramePosition(box, line, box.right - 48, true, 32);
    assert.equal(next.wrap, true);
    assert.ok(next.left >= line.left && next.left + 32 + 14 < box.right);
  }
});

test('cell traversal yields to unfinished templates and nested vertical navigation', () => {
  assert.equal(cellExit('Tab', false, false, true), 'nextCell');
  assert.equal(cellExit('Tab', true, false, false), 'previousCell');
  assert.equal(cellExit('Tab', false, true, true), undefined);
  assert.equal(cellExit('ArrowDown', false, false, false), undefined);
  assert.equal(cellExit('ArrowUp', true, false, true), undefined);
  assert.equal(cellExit('ArrowDown', false, false, true), 'cellDown');
  assert.equal(cellExit('ArrowUp', false, false, true), 'cellUp');
});
test('reserve room for tall structures without overriding explicit leading', () => {
  assert.equal(minimumLine(14, 10, null, 0), 0);
  assert.equal(minimumLine(36, 10, 'exact', 200), 0);
  assert.equal(minimumLine(36, 10, 'atLeast', 800), 0);
  assert.equal(minimumLine(36, 10, 'atLeast', 200), 675);
});
test('wrap only top-level terms when a cell is too narrow', () => {
  assert.equal(cellRows(100, 100), 1);
  assert.equal(cellRows(100, 0), 1);
  const rows = cellRows(290, 160);
  const term = String.raw`\frac{a+b}{c+d}`;
  assert.equal(wrapEquation(term, rows), term);
  assert.ok(wrapEquation(term + '+x+y+z', rows).includes('gathered'));
});

test('cell replacements preserve the original target and never paste over a stale edit', async () => {
  const point = { kind: 'text', blockId: 'p1', offset: 0 };
  const target = { kind: 'selection', start: point, end: { ...point, offset: 1 } };
  const calls = [];
  const doc = {
    selection: { extractOoxml: async () => ({ fragment: { xml: 'old' } }) },
    clipboard: {
      insert: async (input) => {
        calls.push(input);
        return { success: true };
      },
    },
  };
  const instance = { activeEditor: { doc } };
  const edit = { kind: 'formula', originalXml: 'old', omml: '<m:oMath/>', inCell: true };
  await insertWordContent(instance, target, edit);
  assert.equal(calls[0].target, target);
  assert.equal(calls[0].fragment.version, 'v2.2');
  assert.deepEqual(calls[0].fragment.blocks[0].inlines, [{ kind: 'math', omml: edit.omml }]);
  await assert.rejects(
    insertWordContent(instance, target, { ...edit, originalXml: 'stale' }),
    /已变化/,
  );
  assert.equal(calls.length, 1);
});

test('both halves of a split formula use inline math in the same table cell', async () => {
  const point = { kind: 'text', blockId: 'p1', offset: 0 };
  const calls = [];
  const doc = {
    history: {
      get: async () => ({ undoDepth: 1 }),
      beginGroup: async () => 1,
      endGroup: async () => ({ closed: true }),
    },
    blocks: {
      split: async ({ target, offset }) => {
        assert.equal(target.nodeId, 'p1');
        assert.equal(offset, 2);
        return { success: true, inserted: { nodeId: 'p2' } };
      },
    },
    clipboard: {
      insert: async (input) => {
        calls.push(input.target.start.blockId);
        return { success: true };
      },
    },
  };
  const { selection } = await insertEquationRows(
    { activeEditor: { doc } },
    { kind: 'selection', start: point, end: point },
    [
      { omml: 'left', length: 2 },
      { omml: 'right', length: 1 },
    ],
    undefined,
    undefined,
    false,
    undefined,
    true,
  );
  assert.deepEqual(calls, ['p1', 'p2']);
  assert.deepEqual(selection.end, { ...point, blockId: 'p2', offset: 1 });
});

test('a column selection skips intervening cells and the enclosing table fragment', () => {
  const cells = [{}, {}, {}];
  const blocks = cells.map((cell, i) => {
    const block = {
      dataset: { sourceNodeId: 'p' + i },
      closest: () => cell,
      querySelectorAll: () => [run],
    };
    const run = {
      dataset: { weStart: '0', weLength: '2', wePoints: '10' },
      closest: () => block,
      querySelector: () => ({}),
    };
    return block;
  });
  const table = {
    dataset: { sourceNodeId: 'table' },
    closest: () => null,
    querySelectorAll: () => blocks.flatMap((b) => b.querySelectorAll()),
  };
  const selected = selectedEquations(
    { querySelectorAll: () => [table, ...blocks] },
    null,
    undefined,
    new Set([cells[0], cells[2]]),
  );
  assert.deepEqual(
    selected.map((s) => s.target.start.blockId),
    ['p0', 'p2'],
  );
});

test('caret and selected matrix slots stay inside the scrollable field', () => {
  const viewport = { left: 100, right: 166 };
  assert.equal(equationScrollDelta(viewport, 115), 0);
  assert.equal(equationScrollDelta(viewport, 96), -7);
  assert.equal(equationScrollDelta(viewport, 160, 175), 13);
  assert.equal(equationScrollDelta(viewport, 190), 28);
});
test('click after a growing row follows the destination paragraph, not the old viewport Y', () => {
  const rect = (top, height) => ({ top, height, left: 10, right: 110, bottom: top + height });
  const cell = { getBoundingClientRect: () => rect(90, 30), querySelectorAll: () => [{}] };
  const paragraph = {
    dataset: { blockId: 'below' },
    closest: () => cell,
    getBoundingClientRect: () => rect(92, 15),
  };
  const root = { querySelectorAll: () => [paragraph] };
  assert.deepEqual(cellClickAnchor(root, 24, 97), { block: 'below', dy: 5 });
  assert.equal(cellClickAnchor(root, 144, 97), undefined);
  assert.equal(cellClickAnchor(root, 24, 89), undefined);
});

test('an empty continuation resolves only to the editable fragment of its own merged cell', () => {
  const cell = (sdCellId, top, paragraph) => ({
    dataset: { sdCellId },
    getBoundingClientRect: () => ({ left: 30, right: 90, top, bottom: top + 35 }),
    querySelector: () => paragraph,
  });
  const owner = { dataset: { blockId: 'first' } };
  const cells = [
    cell('other', 5, {}),
    cell('merged', 50, owner),
    cell('merged', 140, null),
    cell('missing', 190, null),
  ];
  const canvas = {
    querySelectorAll: (selector) => (selector.startsWith('.ts-tchrome-cell') ? cells : []),
  };
  assert.equal(continuationOwner(canvas, 32, 142), owner);
  assert.equal(continuationOwner(canvas, 32, 52), undefined);
  assert.equal(continuationOwner(canvas, 32, 192), undefined);
  assert.deepEqual(cellClickAnchor(canvas, 38, 153), { block: 'first', dy: 1 });
});

test('page-edge drafts grow, jump, reuse a merged continuation and contract without leaving space', () => {
  assert.deepEqual(draftPageFit(3, 5, 150, 32, 0), { jump: 0, growth: 3, space: 0 });
  assert.deepEqual(draftPageFit(32, 5, 150, 32, 0), { jump: 150, growth: 32, space: 64 });
  assert.deepEqual(draftPageFit(32, 5, 150, 32, 64), { jump: 150, growth: 0, space: 32 });
  assert.deepEqual(draftPageFit(74, 5, 150, 32, 64), { jump: 150, growth: 10, space: 42 });
  assert.deepEqual(draftPageFit(0, 5, 150, 32, 64), { jump: 0, growth: 0, space: 0 });
  assert.deepEqual(draftPageFit(32, 5, 0, 32, 64), { jump: 0, growth: 32, space: 27 });
});

function nestedPages() {
  const rect = (left, top, width, height) => () => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const pages = [];
  function addPage(top, id, height) {
    const paragraphs = [];
    const page = {
      getBoundingClientRect: rect(0, top, 400, 200),
      hasAttribute: () => false,
      querySelector: () => inner,
      querySelectorAll: (selector) => (selector.startsWith('.ts-para') ? paragraphs : page.cells),
    };
    function cell(sdCellId, box) {
      return {
        dataset: { sdCellId },
        getBoundingClientRect: box,
        matches: (selector) => selector === '.ts-tchrome-cell',
        contains: () => false,
        closest: (selector) => (selector === '.ts-page' ? page : null),
      };
    }
    const outer = cell('outer', rect(10, top, 360, 200));
    const inner = cell(id, rect(60, top + 10, 100, height));
    const sibling = cell('adjacent', rect(160, top + 50, 100, 40));
    outer.contains = (node) => node === inner || node === sibling;
    inner.parentElement = { children: [inner, sibling] };
    page.cells = [outer, inner, sibling];
    pages.push(page);
    // The renderer mounts paragraphs in the ancestor, independently of the inner grid.
    function addLine(blockId, x, y, empty = false) {
      const line = {
        dataset: { blockId },
        getBoundingClientRect: rect(x, top + y, 40, 16),
        querySelector: (selector) => (empty && selector === '.superdoc-empty-run' ? {} : null),
        closest: (selector) =>
          selector === '.ts-page' ? page : selector === '.ts-para' ? line : outer,
      };
      paragraphs.push(line);
      return line;
    }
    return { inner, addLine };
  }
  const canvas = {
    querySelectorAll: (selector) =>
      selector === '.ts-page' ? pages : pages.flatMap((page) => page.cells),
  };
  return { canvas, addPage };
}

test('third-level hits use the painted grid and skip vertical merge placeholders only', () => {
  const { canvas, addPage } = nestedPages();
  const { inner, addLine } = addPage(0, 'deep', 80);
  const first = addLine('owner', 64, 12);
  addLine('spacer', 64, 51, true);
  const adjacent = addLine('right', 164, 51);
  assert.equal(equationCell(first), inner);
  assert.equal(nestedParagraphAt(canvas, 120, 64), first);
  assert.equal(nestedParagraphAt(canvas, 160, 64), adjacent);
  const blank = addLine('editable', 64, 32, true);
  assert.equal(nestedParagraphAt(canvas, 120, 40), blank);
  assert.equal(nestedParagraphAt(canvas, 64, 95), undefined);
});

test('a nested border fragment follows its own cell across pages but prefers a local line', () => {
  const { canvas, addPage } = nestedPages();
  const first = addPage(0, 'split', 160).addLine('owner', 64, 12);
  const second = addPage(220, 'split', 10);
  addPage(440, 'unrelated', 10);
  assert.equal(nestedParagraphAt(canvas, 73, 233), first);
  assert.equal(nestedParagraphAt(canvas, 73, 453), undefined);
  const local = second.addLine('continued', 64, 11);
  assert.equal(nestedParagraphAt(canvas, 73, 233), local);
});

test('a reopened fraction with empty matrix slots matches only its original structure', () => {
  const row = '<m:mr><m:e><m:r><m:t>1</m:t></m:r></m:e><m:e></m:e></m:mr>';
  const formula = '<m:f><m:num><m:m>' + row + '</m:m></m:num><m:den></m:den></m:f>';
  const key = equationKey(formula);
  assert.equal(
    key,
    equationKey(formula.replace('<m:e></m:e>', '<m:e/>').replace('<m:den></m:den>', '<m:den/>')),
  );
  assert.notEqual(key, equationKey(formula.replace('<m:e></m:e>', '')));
  assert.notEqual(key, equationKey(formula.replace('1', '2')));
  assert.notEqual(key, equationKey(formula.replace('<m:e></m:e>', '<m:e> </m:e>')));
});

test('a standalone equation preserves paragraph margins and the original short line', () => {
  const spacing = (attrs) => ({ getAttributeNS: (_, name) => attrs[name] ?? null });
  assert.deepEqual(equationSpacing(spacing({ before: '80', after: '80' }), 344, 21.4), {
    before: 80,
    after: 80,
    lineRule: 'atLeast',
    line: 321,
  });
  assert.deepEqual(equationSpacing(spacing({ before: '240', after: '100' }), 387, 24.68), {
    before: 240,
    after: 100,
    lineRule: 'atLeast',
    line: 370,
  });
  assert.deepEqual(equationSpacing(spacing({ before: '0' }), 620, 24.68), {
    before: 0,
    lineRule: 'atLeast',
    line: 620,
  });
  assert.equal(equationSpacing(spacing({ lineRule: 'exact' }), 620, 24.68), undefined);
  assert.deepEqual(equationSpacing(undefined, 620), { lineRule: 'atLeast', line: 620 });
});

test('editor and committed line share a centre at different zoom levels and near a cell border', () => {
  for (const zoom of [0.85, 1, 1.1, 1.25]) {
    const row = { top: 520, height: 24 * zoom };
    for (const [frame, twips, leading] of [
      [32, 376, 24],
      [49, 630, 42],
    ]) {
      const top = draftFrameTop(row, frame, twips, zoom);
      assert.ok(Math.abs(top + frame / 2 - (row.top + (leading * zoom) / 2)) < 0.01);
    }
  }
  assert.equal(draftFrameTop({ top: 101, height: 21 }, 33, 330, 1, 100), 101);
  assert.equal(draftFrameTop({ top: 106, height: 24 }, 33, 360, 1, 100), 101.5);
});

test('a short table row stays centred at 80% zoom even with 4px paragraph margins', () => {
  const cell = { top: 100, bottom: 126.56 };
  const row = { top: 104.27, height: 18.03 };
  assert.equal(needsCompactFrame(row, cell, 32), true);
  assert.equal(needsCompactFrame({ top: 106, height: 24 }, { top: 100, bottom: 136 }, 32), false);
  const compact = 19.48;
  const center = draftFrameTop(row, compact, 359, 0.8, cell.top) + compact / 2;
  assert.ok(Math.abs(center - (row.top + draftLeading(row.height, 359, 0.8) / 2)) < 0.01);
});

test('a second edit keeps a short formula stable and a growing row retains its paragraph margins', () => {
  const spacing = {
    getAttributeNS: (_, k) => ({ lineRule: 'atLeast', line: '321', before: '80', after: '80' })[k],
  };
  assert.equal(equationSpacing(spacing, 344).line, 321);
  assert.equal(equationSpacing(spacing, 550).line, 550);
  const scale = 1.1;
  const leading = draftLeading(23.55, 550, scale);
  assert.ok(Math.abs(leading - (equationSpacing(spacing, 550).line / 15) * scale) < 0.01);
});

test('5 × 3 blank grid keeps painted edges and row marks with a growing equation and restores them', () => {
  function layer(kind) {
    const style = {
      height: '16px',
      setProperty(name, val) {
        if (val) this[name] = val;
        else delete this[name];
      },
    };
    return {
      style,
      matches: (selector) => selector.includes(kind),
      hasAttribute: (name) => name === kind,
    };
  }
  const cells = Array.from({ length: 15 }, () => layer('.ts-tchrome-cell'));
  const paint = cells.map((cell, i) => {
    const edge = layer('data-superdoc-cell-border-overlay');
    cell.nextElementSibling = edge;
    edge.nextElementSibling = cells[i + 1];
    return edge.style;
  });
  const double = layer('data-superdoc-thin-double-border-overlay');
  cells[4].nextElementSibling.nextElementSibling = double;
  double.nextElementSibling = cells[5];
  const marks = [0, 1, 2].map((i) => ({
    ...layer('.ts-rowbox'),
    getBoundingClientRect: () => ({ top: 20 + 17.6 * i, bottom: 20 + 17.6 * (i + 1) }),
  }));
  const update = draftRowMarks({ querySelectorAll: () => marks }, 37.6, 1.1);
  for (const height of [25.5, 38.65, 55.9, 25.5, 16]) {
    const extra = height - 16;
    const shift = extra ? extra + 'px' : '';
    cells.slice(0, 5).forEach((c) => draftHeight(c, extra ? height : null));
    assert.equal(paint[5]['--we-border-scale'], undefined);
    cells.slice(5).forEach((c) => draftShift(c, shift));
    update(extra);
    for (const edge of paint.slice(0, 5)) {
      assert.equal(Number(edge['--we-border-scale'] ?? 1) * 16, height);
      assert.equal(edge['--we-border-delta'] ?? '', shift);
      assert.equal(edge.height, '16px');
    }
    assert.equal(double.style['--we-cell-height'], extra ? height + 'px' : undefined);
    for (const edge of paint.slice(5)) assert.equal(edge['--we-row-shift'] ?? '', shift);
    assert.deepEqual(
      marks.map((m) => m.style['--we-mark-shift'] ?? ''),
      [extra ? extra / 2 + 'px' : '', shift, shift],
    );
  }
});
