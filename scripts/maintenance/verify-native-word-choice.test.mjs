import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { readerBreaks } from '../../apps/native/src/data/handout-layout.ts';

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
    { q, start: 1, first: 7, end: 9 },
    { q: second, start: 10, first: 11, end: 13 },
  ]);
  assert.equal(ranges[0].q, q);
  assert.deepEqual(choiceRanges(nodes, [second, q], true), ranges);
});

test('Word choice saving can discard a complete undo, reading never discards a missing question', () => {
  const nodes = [p('intro'), p('next'), p('c'), p('d')];
  assert.deepEqual(
    choiceRanges(nodes, [q, second], true).map((r) => r.q),
    [second],
  );
  assert.throws(() => choiceRanges(nodes, [q, second]));
});

test('Word choice validation rejects broken anchors, nonconsecutive options and nested questions', () => {
  for (const nodes of [
    [p('p'), p('b')],
    [p('a'), p('b')],
    [p('p'), p('a'), p('b'), p('a')],
    [p('p'), p('p'), p('a'), p('b')],
    [p('p'), p('b'), p('a')],
    [p('a'), p('b'), p('p')],
    [p('p'), p('a'), table, p('b')],
    [p('p'), p('a'), p('extra'), p('b')],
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

test('an oversized linked group does not reserve an entire page for every paragraph', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({
    height: 40,
    keep: i < 23,
    page: false,
    lift: 0,
  }));
  assert.equal(readerBreaks(rows, 400).size, 3);
});
