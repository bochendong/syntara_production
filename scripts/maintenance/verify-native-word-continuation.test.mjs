import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { continuationLayout } = createJiti(import.meta.url)(
  '../../apps/native/src/components/word-editor/answer-continuation.ts',
);
const layout = (end, notes = false) => continuationLayout(1100, 100, 80, end, notes);

test('long code grows by printable sheets and releases them on deletion', () => {
  assert.equal(layout(1020).extraHeight(0), 0);
  assert.equal(layout(1021).extraHeight(0), 0); // rounding at fractional zoom
  assert.equal(layout(1044).extraHeight(0), 920);
  assert.equal(layout(1960).extraHeight(0), 1840);
  assert.equal(layout(400).extraHeight(0), 0);
});

test('notes fit the remaining paper and extend independently of the answer', () => {
  const paper = layout(600, true);
  assert.equal(paper.notesTop, 622);
  assert.equal(paper.notesHeight, 398);
  assert.equal(paper.breakAt, undefined);
  assert.equal(paper.extraHeight(398), 0);
  assert.equal(paper.extraHeight(1800), 1840);
  assert.equal(paper.extraHeight(398), 0);
});

test('a full written page moves the entire scratch or explanation heading past a page gap', () => {
  const paper = layout(1000, true);
  assert.equal(paper.breakAt, 1100);
  assert.equal(paper.notesTop, 1100 + 16 + 100);
  assert.equal(paper.notesHeight, 920);
  assert.equal(paper.extraHeight(920), 1116);
  assert.equal(paper.extraHeight(930), 1116 + 920);
});

test('a standalone control may borrow half the margin without adding a blank sheet', () => {
  const control = (end) => continuationLayout(1123, 96, 75, end, false, true);
  // Three-part CSC108 exercise, part b at fit-to-page zoom.
  assert.equal(control(1069.2).extraHeight(0), 0);
  assert.equal(control(1086).extraHeight(0), 952);
  assert.equal(control(1124).extraHeight(0), 952);
  assert.equal(control(2021).extraHeight(0), 952);
  assert.equal(control(2040).extraHeight(0), 1904);
  assert.equal(continuationLayout(1123, 96, 75, 1069, false).extraHeight(0), 952);
  assert.deepEqual(
    continuationLayout(1100, 100, 80, 1044, true, true).extraHeight(200),
    layout(1044, true).extraHeight(200),
  );
});
