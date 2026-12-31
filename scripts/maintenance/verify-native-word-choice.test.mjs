import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { readerBreaks } from '../../apps/native/src/data/handout-layout.ts';
import {
  questionBounds,
  questionEdges,
  questionFragments,
} from '../../apps/native/src/data/question-frames.ts';

const jiti = createJiti(import.meta.url);
const { choiceRanges } = await jiti.import('../../apps/native/src/data/choice-rows.ts');

const q = { stem: 'p', options: ['a', 'b'], answers: ['b'], multiple: false, points: 2 };
const second = { ...q, stem: 'next', options: ['c', 'd'], answers: ['c'] };
const p = (id) => ({
  localName: 'p',
  getAttributeNS(ns, name) {
    assert.equal(ns, 'http://schemas.microsoft.com/office/word/2010/wordml');
    assert.equal(name, 'paraId');
    return id;
  },
});
const table = { localName: 'tbl' };

test('Word choices keep rich stem blocks in document order without changing answer IDs', () => {
  const nodes = [
    p('intro'),
    p('p'),
    p('formula'),
    table,
    p(null),
    p('image'),
    table,
    p('a'),
    p('b'),
    p('ordinary'),
    p('next'),
    p('c'),
    p('d'),
    p('after'),
  ];
  const ranges = choiceRanges(nodes, [second, q]);
  assert.deepEqual(ranges, [
    { q, start: 1, optionStarts: [7, 8], end: 9 },
    { q: second, start: 10, optionStarts: [11, 12], end: 13 },
  ]);
  assert.equal(ranges[0].q, q);
  assert.deepEqual(choiceRanges(nodes, [second, q], true), ranges);
});

test('options include all their paragraphs and tables but never the following body or question', () => {
  const rich = { ...q, after: 'body' };
  const nodes = [
    p('p'),
    table,
    p('a'),
    table,
    p('formula'),
    p('image'),
    p('b'),
    p(null),
    table,
    p('caption'),
    p('body'),
    table,
    p('next'),
    p('c'),
    p('d'),
  ];
  assert.deepEqual(choiceRanges(nodes, [rich, second]), [
    { q: rich, start: 0, optionStarts: [2, 6], end: 10 },
    { q: second, start: 12, optionStarts: [13, 14], end: 15 },
  ]);
  assert.equal(choiceRanges(nodes, [q])[0].end, 7);
  for (const bad of [
    nodes.filter((n) => n !== nodes[10]),
    [...nodes, p('body')],
    [p('p'), p('a'), p('body'), p('b')],
    [p('p'), p('a'), p('b'), { localName: 'sectPr' }, p('body')],
  ]) {
    for (const saving of [false, true]) assert.throws(() => choiceRanges(bad, [rich], saving));
  }
  assert.throws(() =>
    choiceRanges([...nodes.slice(0, 10), ...nodes.slice(12), p('body')], [rich, second]),
  );
});

test('Word choice saving can discard a complete undo, reading never discards a missing question', () => {
  const nodes = [p('intro'), p('next'), p('c'), p('d')];
  assert.deepEqual(
    choiceRanges(nodes, [q, second], true).map((r) => r.q),
    [second],
  );
  assert.throws(() => choiceRanges(nodes, [q, second]));
});

test('Word choice validation rejects broken anchors, reordered options and nested questions', () => {
  for (const nodes of [
    [p('p'), p('b')],
    [p('a'), p('b')],
    [p('p'), p('a'), p('b'), p('a')],
    [p('p'), p('p'), p('a'), p('b')],
    [p('p'), p('b'), p('a')],
    [p('a'), p('b'), p('p')],
    [p('p'), { localName: 'sectPr' }, p('a'), p('b')],
  ]) {
    for (const saving of [false, true]) assert.throws(() => choiceRanges(nodes, [q], saving));
  }
  const nested = ['p', 'next', 'c', 'd', 'a', 'b'].map(p);
  assert.throws(() => choiceRanges(nested, [q, second], true));
  assert.throws(() => choiceRanges(nested, [second, q]));
});

test('short questions stay intact, long stems flow and keep the final prompt with the options', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({
    height: 40,
    keep: i >= 18 && i < 23,
    page: false,
    lift: 0,
    choice: 'stem',
  }));
  const before = { height: 270, keep: false, page: false, lift: 0 };
  assert.deepEqual([...readerBreaks([before, ...rows.slice(16)], 400)], [0, 1]);
  assert.deepEqual([...readerBreaks(rows, 400)], [0, 10, 18]);
  rows[8].page = true;
  assert.deepEqual([...readerBreaks(rows, 400)], [0, 8, 18]);
});

test('long questions can break between rich options while keeping each caption with its table', () => {
  const unit = (height, keep = false) => ({ height, keep, choice: 'p', page: false, lift: 0 });
  const units = [
    unit(50, true), // stem
    unit(40, true),
    unit(180), // A
    unit(40, true),
    unit(160), // B
    unit(40, true),
    unit(160, true),
    unit(50), // C and submit
  ];
  assert.deepEqual([...readerBreaks(units, 400)], [0, 3, 5]);
});

test('an oversized linked group does not reserve an entire page for every paragraph', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({
    height: 40,
    keep: i < 23,
    page: false,
    lift: 0,
  }));
  assert.equal(readerBreaks(rows, 400).size, 3);
});

test('question outlines stop at the next question, page or ordinary text', () => {
  const row = (choice, page = 1) => ({ choice, page });
  assert.deepEqual(
    questionFragments([
      row(),
      row('A'),
      row('A'),
      row('A', 2),
      row('A', 2),
      row('B', 2),
      row(undefined, 2),
      row('C', 2),
      row('C', 4),
      row(undefined, 4),
    ]),
    [
      { id: 'A', first: 1, last: 2, continued: false },
      { id: 'A', first: 3, last: 4, continued: true },
      { id: 'B', first: 5, last: 5, continued: false },
      { id: 'C', first: 7, last: 7, continued: false },
      { id: 'C', first: 8, last: 8, continued: true },
    ],
  );
});

test('a frame follows the widest table and lowest picture without covering the next question', () => {
  const page = { left: 0, right: 816, top: 0, bottom: 1056 };
  const parts = [
    { left: 96, right: 720, top: 100, bottom: 125 },
    { left: 80, right: 750, top: 125, bottom: 280 },
    { left: 96, right: 720, top: 255, bottom: 270 },
  ];
  const box = questionBounds(page, 1, parts, 65, 290);
  assert.deepEqual(box, { left: 24, top: 86, width: 782, height: 197, tight: false });
  const next = questionBounds(page, 1, [{ ...parts[0], top: 290, bottom: 325 }], 280, 340);
  assert.ok(box.top + box.height < next.top);
  assert.equal(next.tight, true);
  const half = questionBounds(page, 0.5, parts, 65, 290);
  assert.equal(half.left, 52);
  assert.equal(half.top, 93);
  const clipped = questionBounds(page, 1, [{ ...page }], 0, 1056);
  assert.ok(clipped.left > 0 && clipped.left + clipped.width < page.right);
});

test('empty Word boundaries preserve adjacent tables and text without crossing pages', () => {
  const bounds = { left: 0, right: 816, top: 0, bottom: 1056 };
  const row = (top, bottom, choice, empty = false, page = 1) => ({
    page,
    bounds,
    rect: { ...bounds, top, bottom },
    choice,
    empty,
  });
  const rows = [
    row(140, 270, 'A'),
    row(230, 260, 'A'),
    row(270, 280, undefined, true),
    row(280, 290, undefined, true),
    row(290, 315, 'B'),
    row(315, 320, undefined, true),
    row(325, 345),
    row(100, 130, 'C', false, 2),
  ];
  assert.deepEqual(questionEdges(rows, 0, 1), { above: 0, below: 290 });
  assert.deepEqual(questionEdges(rows, 4, 4), { above: 270, below: 325 });
  assert.deepEqual(questionEdges(rows, 7, 7), { above: 0, below: 1056 });
});

test('an editable paragraph below the last option gets caret clearance without a second heading', () => {
  const page = { left: 0, right: 816, top: 0, bottom: 1056 };
  for (const scale of [0.5, 1, 1.1, 2]) {
    const option = { ...page, top: 150, bottom: 230 };
    const line = option.bottom + 8 * scale;
    const box = questionBounds(page, scale, [option], 0, line, {
      left: 0,
      right: 0,
      bodyFollows: true,
    });
    assert.ok(Math.abs(box.top + box.height - (line - scale)) < 0.01);
  }
});

test('adjacent editor frames share the available gap at every zoom and heading threshold', () => {
  const page = { left: 0, right: 816, top: 0, bottom: 1056 };
  const insets = { left: 0, right: 0 };
  for (const scale of [0.5, 1, 1.1, 2]) {
    for (const gap of [0, 2, 10, 20, 53, 54, 55, 60, 80]) {
      const a = { ...page, top: 150, bottom: 230 };
      const b = { ...page, top: a.bottom + gap * scale, bottom: 425 };
      const first = questionBounds(page, scale, [a], 0, b.top, insets);
      const second = questionBounds(page, scale, [b], a.bottom, 600, insets);
      assert.ok(first.top + first.height <= second.top);
      if (gap) assert.ok(first.top + first.height < second.top);
      assert.equal(second.tight, gap < 54);
    }
  }
});

test('mixed Word questions map slots across runs and cells, excluding code and adjacent text', () => {
  const para = (id, ...runs) => ({
    ...p(id),
    getElementsByTagNameNS: (_, name) =>
      name === 't' ? runs.map((textContent) => ({ textContent })) : [],
  });
  const tbl = (...cells) => ({
    ...table,
    getElementsByTagNameNS: (_, name) => (name === 'p' ? cells : []),
  });
  const fill = { kind: 'fill', stem: 'fill', after: 'body', fields: [{ id: '1' }] };
  const grid = { kind: 'table', stem: 'grid', after: 'end', fields: [{ id: '1' }, { id: '2' }] };
  const nodes = [
    para('fill', 'before 〔空', '1〕'),
    para('code', 'print("〔空1〕")'),
    p('body'),
    p('p'),
    p('a'),
    p('b'),
    para('grid'),
    tbl(para('cell1', '〔空2〕'), para('cell2', '〔空1〕')),
    p('end'),
  ];
  const mixed = [grid, fill, q];
  const codes = new Set(['code']);
  assert.deepEqual(choiceRanges(nodes, mixed, false, codes), [
    { q: fill, start: 0, end: 2, optionStarts: [] },
    { q, start: 3, end: 6, optionStarts: [4, 5] },
    { q: grid, start: 6, end: 8, optionStarts: [] },
  ]);
  assert.throws(() => choiceRanges(nodes, mixed));
  for (const bad of [
    para('x', '〔空1〕〔空2〕'),
    tbl(para('x', '〔空1〕')),
    tbl(para('x', '〔空1〕〔空1〕')),
    tbl(para('x', '〔空3〕〔空2〕')),
  ]) {
    assert.throws(() => choiceRanges([...nodes.slice(0, 7), bad, nodes[8]], mixed, true, codes));
  }
  assert.throws(() => choiceRanges(nodes, [{ ...fill, after: 'grid' }, q], true, codes));
  assert.throws(() => choiceRanges(nodes.slice(1), mixed, true, codes));
  assert.deepEqual(choiceRanges(nodes.slice(3), [fill], true), []);
});

test('Word execution skips all question examples for single, range and all commands', async () => {
  const { splitWordCode, executionQueue, exampleSource } = await jiti.import(
    '../../apps/native/src/data/word-code.ts',
  );
  const questions = [
    { ...q, after: 'end' },
    {
      kind: 'fill',
      stem: 'fill',
      after: 'after-fill',
      fields: [{ id: '1', points: 1 }],
      points: 1,
    },
    {
      kind: 'table',
      stem: 'grid',
      after: 'after-grid',
      fields: [{ id: '1', points: 1 }],
      points: 1,
    },
    second,
  ];
  const order = [
    'intro',
    'p',
    'stem-example',
    'a',
    'option-example',
    'b',
    'last-example',
    'end',
    'middle',
    'fill',
    'blank-example',
    'after-fill',
    'grid',
    'grid-example',
    'after-grid',
    'next',
    'legacy-example',
    'c',
    'd',
    'tail',
  ];
  const cell = (id) => ({
    id,
    code: 'print("' + id + '")',
    count: 1,
    output: 'old result',
    error: false,
    collapsed: true,
    lines: true,
    size: 16,
    wrap: true,
  });
  const samples = [
    'stem-example',
    'option-example',
    'last-example',
    'blank-example',
    'grid-example',
    'legacy-example',
  ];
  const cells = ['tail', ...samples, 'middle', 'detached', 'intro'].map(cell);
  const { body, examples } = splitWordCode(order, questions, cells);
  assert.deepEqual([...examples], samples);
  assert.deepEqual(executionQueue(body), ['intro', 'middle', 'tail'].map(cell));
  assert.deepEqual(executionQueue(body, 'middle', 'before'), ['intro', 'middle'].map(cell));
  assert.deepEqual(executionQueue(body, 'middle', 'after'), ['middle', 'tail'].map(cell));
  assert.deepEqual(executionQueue(body, 'middle'), [cell('middle')]);
  for (const id of samples) {
    for (const direction of [undefined, 'before', 'after'])
      assert.deepEqual(executionQueue(body, id, direction), []);
    assert.deepEqual(exampleSource(cell(id)), {
      id,
      code: cell(id).code,
      lines: true,
      size: 16,
      wrap: true,
    });
  }
  // Removing a question frame restores normal body behavior. A partial deletion
  // must never silently turn a question example into runnable code.
  assert.ok(
    splitWordCode(order, questions.slice(1), cells).body.some((c) => c.id === 'option-example'),
  );
  assert.throws(() =>
    splitWordCode(
      order.filter((id) => id !== 'end'),
      questions,
      cells,
    ),
  );
});
