import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createCanvas } from '@napi-rs/canvas';
const jiti = createJiti(import.meta.url);
const load = (path) => jiti.import(`../../apps/native/src/${path}.ts`);
const edit = await load('lib/ink-edit');
const ink = await load('data/handwriting-draft');
const { sampleFountainStroke } = await load('lib/ink-stroke');
const { openInkHistory, recordInk, stepInk } = await load('lib/ink-history');
const { parseInkTools } = await load('lib/ink-tools');

const line = (x1, y1, x2, y2, extra = {}) => ({
  tool: 'pen',
  width: 4,
  points: Array.from({ length: 21 }, (_, i) => ({
    x: x1 + ((x2 - x1) * i) / 20,
    y: y1 + ((y2 - y1) * i) / 20,
    pressure: 0.5,
  })),
  ...extra,
});
const eraser = { radius: 10, whole: false, highlighterOnly: false };
const at = (x, y) => ({ x, y });

test('standard eraser splits a stroke and leaves the original and its neighbours untouched', () => {
  const crossed = line(100, 100, 300, 100);
  const other = line(100, 200, 300, 200);
  const strokes = [crossed, other];
  const copy = structuredClone(strokes);
  const next = edit.eraseInk(strokes, at(200, 80), at(200, 120), eraser);
  assert.equal(next.length, 3);
  assert.equal(next[2], other);
  assert.ok(next[0].points.at(-1).x < 190 && next[1].points[0].x > 210);
  assert.deepEqual(strokes, copy);
  assert.equal(edit.eraseInk(strokes, at(500, 500), at(520, 500), eraser), strokes);
});
test('a fast eraser cuts sparse two-point shapes between their points', () => {
  const ruler = { tool: 'pen', width: 4, shape: true, points: [at(0, 100), at(900, 100)] };
  ruler.points.forEach((point) => (point.pressure = 0.5));
  const next = edit.eraseInk([ruler], at(450, 0), at(450, 400), eraser);
  assert.equal(next.length, 2);
  assert.ok(next.every((piece) => piece.shape));
});
test('whole-stroke and highlighter-only erasing respect their scope', () => {
  const pen = line(100, 100, 300, 100);
  const highlight = line(100, 100, 300, 100, { tool: 'highlighter', width: 24 });
  const page = [highlight, pen];
  const sweep = (options) =>
    edit.eraseInk(page, at(200, 100), at(200, 100), { ...eraser, ...options });
  assert.deepEqual(sweep({ whole: true }), []);
  assert.deepEqual(sweep({ whole: true, highlighterOnly: true }), [pen]);
  assert.equal(sweep({ highlighterOnly: true }).filter((s) => s.tool === 'highlighter').length, 2);
});
test('erasing everything leaves no content to submit', () => {
  const strokes = edit.eraseInk([line(100, 100, 130, 100)], at(80, 100), at(160, 100), {
    ...eraser,
    radius: 35,
  });
  assert.equal(ink.handwritingHasContent({ imageId: 'p', strokes }), false);
});
test('older eraser marks become real cuts, so moved ink keeps its gap', () => {
  const old = [
    line(100, 100, 300, 100),
    { tool: 'eraser', width: 30, points: [at(200, 80), at(200, 120)] },
    line(150, 100, 250, 100, { color: '#c25f88' }),
  ];
  const settled = edit.settleErasers(old);
  assert.deepEqual(
    settled.map((stroke) => stroke.tool),
    ['pen', 'pen', 'pen'],
  );
  assert.equal(settled[2], old[2], 'ink written after the eraser stays whole');
  const canvas = createCanvas(ink.INK_WIDTH, ink.INK_HEIGHT);
  const context = canvas.getContext('2d');
  const box = edit.inkBox(settled.slice(0, 2));
  const moved = settled
    .slice(0, 2)
    .map((s) => edit.transformInk(s, box, { dx: 0, dy: 300, scale: 1 }));
  ink.redrawInk(context, moved);
  assert.equal(context.getImageData(200, 400, 1, 1).data[3], 0);
  assert.ok(context.getImageData(130, 400, 1, 1).data[3] > 0);
  const plain = [line(0, 0, 9, 9)];
  assert.equal(edit.settleErasers(plain), plain);
});

test('lasso takes circled strokes; a tap takes the top stroke under it', () => {
  const a = line(100, 100, 200, 100);
  const b = line(400, 100, 500, 100);
  const loop = [at(80, 60), at(220, 60), at(220, 140), at(80, 140)];
  assert.deepEqual(edit.selectInk([a, b], loop), [a]);
  assert.deepEqual(edit.selectInk([a, b], [at(450, 103)]), [b]);
  assert.deepEqual(edit.selectInk([a, b], [at(300, 300)]), []);
});
test('moving and scaling a selection stays on the page', () => {
  const box = { left: 800, top: 1000, right: 900, bottom: 1100 };
  assert.deepEqual(edit.moveWithinPage(box, 500, -5000), { dx: 100, dy: -1000, scale: 1 });
  assert.equal(edit.scaleWithinPage(box, at(5000, 5000)).scale, 2);
  assert.ok(edit.scaleWithinPage(box, at(0, 0)).scale >= 0.16);
  const scaled = edit.transformInk(line(800, 1000, 900, 1100), box, { dx: 0, dy: 0, scale: 2 });
  assert.equal(scaled.width, 8);
  assert.equal(scaled.points.at(-1).x, 1000);
});

const wobble = (x, y, i) => ({
  x: x + Math.sin(i * 2.3) * 2,
  y: y + Math.cos(i * 1.7) * 2,
  pressure: 0.4,
});
const polygon = (...corners) =>
  corners.slice(1).flatMap(([x, y], c) =>
    Array.from({ length: 15 }, (_, k) => {
      const [px, py] = corners[c];
      return wobble(px + ((x - px) * k) / 14, py + ((y - py) * k) / 14, c * 15 + k);
    }),
  );
test('holding a stroke tidies lines, ellipses, rectangles and triangles', () => {
  const level = edit.recognizeInkShape(polygon([100, 100], [400, 108]));
  assert.equal(level.kind, 'line');
  assert.equal(level.points[0].y, level.points[1].y);
  const round = Array.from({ length: 50 }, (_, i) =>
    wobble(300 + 120 * Math.cos(i / 8), 300 + 70 * Math.sin(i / 8), i),
  );
  assert.equal(edit.recognizeInkShape(round).kind, 'ellipse');
  const rect = polygon([100, 100], [300, 104], [298, 220], [101, 218], [103, 103]);
  assert.equal(edit.recognizeInkShape(rect).points.length, 5);
  const triangle = polygon([200, 100], [320, 260], [90, 255], [198, 104]);
  assert.equal(edit.recognizeInkShape(triangle).points.length, 4);
});
test('ordinary writing is never turned into a shape', () => {
  const two = [
    [112, 125],
    [130, 104],
    [162, 108],
    [170, 132],
    [145, 165],
    [110, 195],
    [145, 190],
    [185, 195],
  ];
  assert.equal(edit.recognizeInkShape(polygon(...two)), null);
  assert.equal(edit.recognizeInkShape([{ x: 1, y: 1, pressure: 0.5 }]), null);
});

test('fountain ink keeps its ends, stays continuous and responds to pressure', () => {
  const light = line(100, 100, 400, 160, { width: 3 });
  light.points.forEach((point, i) => (point.pressure = 0.2 + i * 0.03));
  const samples = sampleFountainStroke(light);
  assert.deepEqual([samples[0].x, samples.at(-1).x], [100, 400]);
  for (let i = 1; i < samples.length; i++)
    assert.ok(Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y) < 4);
  const middle = (part) => samples[Math.floor(samples.length * part)].width;
  assert.ok(middle(0.75) > middle(0.25));
});

test('undo covers erasing, survives reopening a page and ignores a different saved copy', () => {
  const a = [line(0, 0, 50, 50)];
  const b = [...a, line(0, 50, 50, 0)];
  const history = openInkHistory('undo-page', []);
  recordInk(history, [], a);
  recordInk(history, a, b);
  recordInk(history, b, []);
  assert.equal(stepInk(history, [], 'undo'), b);
  assert.equal(openInkHistory('undo-page', structuredClone(b)), history);
  assert.equal(stepInk(history, b, 'undo'), a);
  assert.equal(stepInk(history, a, 'redo'), b);
  assert.equal(openInkHistory('undo-page', a).past.length, 0);
});

test('pages keep their paper and can be added on either side of the current one', () => {
  let draft = ink.createHandwritingDraft('paper');
  const first = draft.activePageId;
  draft = ink.appendHandwritingPage(draft, 'before', 'grid');
  assert.deepEqual(
    draft.pages.map((page) => page.paper),
    ['grid', undefined],
  );
  draft = ink.appendHandwritingPage(draft, 'after', 'dots');
  assert.equal(draft.pages[1].paper, 'dots');
  assert.equal(draft.pages[2].imageId, first);
  draft = ink.setInkPaper(draft, 'blank');
  assert.equal(draft.pages[1].paper, 'blank');
  assert.deepEqual(ink.createHandwritingDraft('paper', structuredClone(draft)), draft);
});

test('tool preferences recover from missing or damaged values', () => {
  const defaults = parseInkTools(null);
  assert.deepEqual(parseInkTools('{broken'), defaults);
  assert.deepEqual(parseInkTools('null'), defaults);
  const saved = {
    ...defaults,
    pen: { kind: 'ball', width: 5, color: '#123456', custom: '#123456' },
  };
  assert.deepEqual(parseInkTools(JSON.stringify(saved)), saved);
  assert.equal(parseInkTools('{"pen":{"color":"url(x)","width":999}}').pen.width, 3);
  assert.notEqual(parseInkTools(null, true).pen.color, defaults.pen.color);
});

test('switching paper keeps legacy ink intact when a notebook exceeds the answer limit', async () => {
  const { addNotebookPage, decodeNotebook, encodeNotebook } = await load('lib/ink-notebook');
  const original = { imageId: 'legacy', strokes: [line(5, 10, 20, 30)] };
  const legacy = new Blob([JSON.stringify({ version: 1, pages: [original] })]);
  const note = await decodeNotebook('legacy-note', legacy);
  assert.deepEqual(note.pages, [original]);
  const grid = ink.setInkPaper(note, 'grid');
  assert.equal(grid.pages[0].strokes, note.pages[0].strokes);
  assert.equal(note.pages[0].paper, undefined);
  let expanded = addNotebookPage(grid, 'before', 'blank');
  expanded = addNotebookPage(expanded, 'after', 'dots');
  expanded = addNotebookPage(expanded, 'end', 'lined');
  assert.equal(ink.appendHandwritingPage(expanded, 'before', 'blank'), expanded);
  expanded = addNotebookPage(expanded, 'end', 'dots');
  assert.deepEqual(
    expanded.pages.map((page) => page.paper),
    ['blank', 'dots', 'grid', 'lined', 'dots'],
  );
  assert.equal(expanded.activePageId, expanded.pages.at(-1).imageId);
  assert.deepEqual(await decodeNotebook(note.key, encodeNotebook(expanded)), expanded);
});

test('undo cannot revive ink from another document or a same-sized revision', () => {
  const strokes = [line(0, 10, 50, 50)];
  const history = openInkHistory('shared-id', [], 'original');
  recordInk(history, [], strokes);
  const copy = openInkHistory('shared-id', structuredClone(strokes), 'copy');
  assert.equal(stepInk(copy, strokes, 'undo'), undefined);
  assert.equal(openInkHistory('shared-id', structuredClone(strokes), 'original'), history);
  const moved = [line(5, 10, 55, 50)];
  const replaced = openInkHistory('shared-id', moved, 'original');
  assert.equal(stepInk(replaced, moved, 'undo'), undefined);
  recordInk(replaced, moved, []);
  assert.equal(stepInk(replaced, [], 'undo'), moved);
  recordInk(replaced, moved, strokes);
  assert.equal(stepInk(replaced, strokes, 'redo'), undefined);
});

test('paper guides never become answer content, and export respects explicit page bounds', async () => {
  const { renderHandwritingPage } = await load('data/handwriting-answer');
  const canvas = createCanvas(1, 1);
  const page = { imageId: 'page', paper: 'grid', strokes: [] };
  assert.equal(renderHandwritingPage(canvas, page), false);
  const height = ink.INK_HEIGHT + 200;
  assert.equal(ink.inkPoint(10, height + 50, 0.5, height).y, height);
  page.strokes.push(line(30, height - 12, 70, height - 12));
  assert.equal(renderHandwritingPage(canvas, page, height), true);
  const context = canvas.getContext('2d');
  assert.ok(context.getImageData(50, height - 12, 1, 1).data[0] < 100);
  assert.deepEqual([...context.getImageData(10, 10, 1, 1).data], [255, 255, 255, 255]);
  ink.redrawInk(context, [], height);
  assert.equal(context.getImageData(50, height - 12, 1, 1).data[3], 0);
});

test('malformed notebook paper and outlier coordinates fail before rendering', async () => {
  const { decodeNotebook, encodeNotebook } = await load('lib/ink-notebook');
  const page = { imageId: 'legacy', strokes: [line(10, 10, 110, 10)] };
  const read = (sheet) => decodeNotebook('bad', encodeNotebook({ pages: [sheet] }));
  await assert.rejects(read({ ...page, paper: {} }), /无法读取手写笔记/);
  page.strokes[0].points[1].y = Number.MAX_VALUE;
  await assert.rejects(read(page), /无法读取手写笔记/);
});
