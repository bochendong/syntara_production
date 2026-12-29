import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { visiblePhotoPart, PhotoAnswerInput } = load(
  '../../apps/native/src/components/problem-bank/photo-answer-input.tsx',
);
const { handoutPartRecords } = load('../../apps/native/src/data/handout-multipart.ts');

function target(active, ...rows) {
  const pane = {
    getBoundingClientRect: () => ({ top: 140, bottom: 890 }),
    querySelectorAll: () =>
      rows.map(([part, top, bottom, boxTop]) => ({
        dataset: { part },
        querySelector: () =>
          boxTop === undefined
            ? null
            : { getBoundingClientRect: () => ({ top: boxTop, bottom, height: bottom - boxTop }) },
        getBoundingClientRect: () => ({ top, bottom, height: bottom - top }),
      })),
  };
  return visiblePhotoPart(pane, { active, eligible: ['a', 'b', 'c'] });
}

test('scrolling past a whole answer follows the only visible written prompt or answer', () => {
  assert.equal(target('a', ['a', -500, 140], ['b', 320, 475], ['b', 475, 1150]), 'b');
  assert.equal(target('b', ['b', -720, 117], ['c', 315, 481], ['c', 481, 1180]), 'c');
  assert.equal(target('c', ['a', -20, 810], ['b', 890, 1100]), 'a');
});

test('empty page-break margins never count as a visible destination for a photo', () => {
  assert.equal(target('a', ['a', 200, 1160, 925]), undefined);
  assert.equal(target('b', ['a', 200, 465], ['b', 465, 1300, 910]), 'a');
  assert.equal(target('b', ['a', 200, 465], ['b', 465, 1300, 850]), 'b');
});

test('a still-visible manual choice wins and ambiguous or non-written sheets require a click', () => {
  const two = [
    ['b', -200, 170],
    ['c', 230, 1120],
  ];
  assert.equal(target('b', ...two), 'b');
  assert.equal(target('c', ...two), 'c');
  assert.equal(target('a', ...two), undefined);
  assert.equal(target('a', ['code', 201, 800]), undefined);
  assert.equal(target('a', ['c', 315, 315]), undefined);
  assert.equal(target('a'), undefined);
});

test('draft photo uploads name the destination and distinguish temporary storage from grading', () => {
  const render = (draftPreview) =>
    renderToStaticMarkup(
      createElement(PhotoAnswerInput, {
        disabled: false,
        draftPreview,
        submissionLabel: '图片作答 (b)',
      }),
    );
  assert.match(render(true), /图片作答 \(b\).*本次试做中暂存/s);
  assert.doesNotMatch(render(true), /评分/);
  assert.match(render(false), /直接提交评分/);
});

test('carrying a photo forward in a full snapshot does not make it a new submission', () => {
  let parts = {};
  const records = [];
  for (const [label, name] of [
    ['a', 'a1'],
    ['b', 'b1'],
    ['c', 'c1'],
    ['b', 'b2'],
  ]) {
    parts = { ...parts, [label]: { images: [{ name }] } };
    records.unshift({ answer: { kind: 'parts', parts }, result: { submittedLabels: [label] } });
  }
  const photos = (label) =>
    handoutPartRecords(records, label, label === 'a').map(
      ({ answer }) => answer.parts[label].images[0].name,
    );
  assert.deepEqual(photos('a'), ['a1']);
  assert.deepEqual(photos('b'), ['b2', 'b1']);
  assert.deepEqual(photos('c'), ['c1']);
});
