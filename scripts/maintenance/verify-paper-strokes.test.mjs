import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const load = (path) => jiti.import(`../../apps/native/src/${path}.ts`);
const { editMarks, markLook } = await load('data/paper-ink');
const { erasePaper, markStroke, paperEdit, strokeMark } = await load('lib/paper-strokes');
const { strokeOutline } = await load('lib/ink-stroke');
const { inkBox, moveWithinPage, transformInk } = await load('lib/ink-edit');

const sheet = { anchor: 'word:1', page: 1, width: 800, height: 1000 };
const old = {
  id: 'old',
  scope: 's',
  anchor: 'word:1',
  tool: 'pen',
  width: 400,
  height: 500,
  created: 5,
  points: [0.1, 0.3, 0.5].map((x) => ({ x, y: 0.2, pressure: 0.5 })),
};
const eraser = { radius: 10, whole: false, highlighterOnly: false };

test('marks from the first version keep their color, width and exact corners', () => {
  assert.deepEqual(markLook(old), { color: '#2042a2', size: 2.25, opacity: 1 });
  assert.deepEqual(markLook({ ...old, tool: 'marker' }), {
    color: '#ffd22f',
    size: 16,
    opacity: 0.38,
  });
  assert.deepEqual(strokeOutline(markStroke(old)), {
    d: 'M40 100L120 100L200 100',
    filled: false,
  });
});

test('cutting an old mark leaves the original for undo and pieces with the same look', () => {
  const before = [markStroke(old, sheet)];
  const at = { x: 240, y: 200 };
  const after = erasePaper(before, at, at, eraser);
  const edit = paperEdit(before, after, sheet);
  assert.deepEqual(edit.remove, [old]);
  assert.equal(edit.add.length, 2);
  for (const piece of edit.add) {
    assert.deepEqual(markLook(piece), { color: '#2042a2', size: 4.5, opacity: 1 });
    assert.equal(piece.created, old.created);
    assert.equal(strokeOutline(markStroke(piece)).filled, false);
  }
  assert.deepEqual(paperEdit(before, after, sheet).add, edit.add);

  const later = { ...old, id: 'later', created: 9 };
  const cut = editMarks([old, later], edit);
  assert.equal(cut.at(-1), later);
  assert.deepEqual(editMarks(cut, { remove: edit.add, add: edit.remove }), [old, later]);
});

test('a missed eraser changes nothing, and highlighter-only leaves writing alone', () => {
  const strokes = [markStroke(old, sheet)];
  const away = { x: 700, y: 900 };
  assert.equal(erasePaper(strokes, away, away, eraser), strokes);
  const on = { x: 240, y: 200 };
  assert.equal(erasePaper(strokes, on, on, { ...eraser, highlighterOnly: true }), strokes);
});

test('the whole-stroke eraser also hits between two far-apart samples', () => {
  const mark = { ...old, points: [old.points[0], old.points[2]] };
  const strokes = [markStroke(mark, sheet)];
  const at = { x: 240, y: 205 };
  assert.deepEqual(erasePaper(strokes, at, at, { ...eraser, whole: true }), []);
});

test('a mark that continues on another page is erased whole', () => {
  const at = { x: 240, y: 200 };
  assert.deepEqual(erasePaper([{ ...markStroke(old, sheet), loose: true }], at, at, eraser), []);
});

test('moved ink stays on the sheet and inside the range a Word file accepts', () => {
  const stroke = markStroke(old, sheet);
  const box = inkBox([stroke]);
  const move = moveWithinPage(box, 9999, 9999, sheet);
  const mark = strokeMark(transformInk(stroke, box, move), sheet);
  for (const { x, y } of mark.points) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
  assert.ok(mark.points.at(-1).x > 0.99);
});

test('a pencil responds to pressure and keeps its lighter stroke after a cut', () => {
  const pencil = { ...old, size: 3, pen: 'pencil', color: '#172b4d' };
  const line = markStroke(pencil);
  const dark = markStroke({
    ...pencil,
    points: pencil.points.map((p) => ({ ...p, pressure: 0.9 })),
  });
  const ball = markStroke({ ...pencil, pen: 'ball' });
  assert.notEqual(strokeOutline(line).d, strokeOutline(dark).d);
  assert.equal(strokeOutline(ball).filled, false);
  assert.equal(markLook(ball.mark).opacity, 1);
  const at = { x: 120, y: 100 };
  const pieces = erasePaper([line], at, at, eraser);
  assert.equal(pieces.length, 2);
  for (const piece of pieces) {
    const saved = strokeMark(piece, pencil);
    assert.equal(saved.pen, 'pencil');
    assert.equal(markLook(saved).opacity, 0.72);
  }
});

test('pencil darkens within a stroke without fountain taper or random redraws', () => {
  const points = [
    { x: 0, y: 0, pressure: 0.1 },
    { x: 100, y: 0, pressure: 1 },
  ];
  const stroke = { tool: 'pen', pen: 'pencil', width: 4, points };
  const graphite = strokeOutline(stroke);
  assert.deepEqual(strokeOutline(stroke), graphite);
  assert.ok(graphite.core);
  assert.notEqual(graphite.d, strokeOutline({ ...stroke, pen: 'fountain' }).d);
  for (const pen of ['fountain', 'ball'])
    assert.equal(strokeOutline({ ...stroke, pen }).core, undefined);
  const tap = (pressure) => strokeOutline({ ...stroke, points: [{ x: 0, y: 0, pressure }] });
  const radius = (d) => Number(d.match(/^M([0-9.]+)/)[1]);
  const light = tap(0.1),
    dark = tap(0.9);
  assert.ok(radius(dark.d) / radius(light.d) < 1.5);
  assert.ok(radius(dark.core) > radius(light.core) * 4);
  assert.equal(radius(graphite.core), radius(light.core));
  assert.ok(!graphite.d.includes('NaN'));
});
