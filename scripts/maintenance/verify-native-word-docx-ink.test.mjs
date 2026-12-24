import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const { paperRun, pageMarks, strokeRun, readStroke, embedInk, unpackInk } = await createJiti(
  import.meta.url,
).import('../../apps/native/src/components/word-docx-ink.ts');

const base = { widthPx: 800, heightPx: 1100 };
const pen = {
  id: 'private-id',
  scope: 'private-scope',
  title: 'private-filename',
  created: 12,
  anchor: 'word:1',
  page: 1,
  tool: 'pen',
  width: 800,
  height: 1100,
  points: [
    { x: 0.25, y: 0.5, pressure: 0.3 },
    { x: 0.5, y: 0.6, pressure: 0.9 },
  ],
};
const reload = (xml) => readStroke(xml.match(/<syn:ink [^>]+>([^<]+)<\/syn:ink>/)[1]);
test('Rebase original and added sheets without exporting private notes, frames or undone pages', () => {
  const marks = ['word:1', 'word-added:new', 'word:2', 'word-added:undone', 'note:local'].map(
    (anchor) => ({ ...pen, anchor }),
  );
  marks.push({ ...pen, frame: 1 });
  const saved = pageMarks(marks, ['word:1', 'word-added:new', 'word:2']);
  assert.deepEqual(
    saved.map((m) => [m.page, m.anchor]),
    [
      [1, 'word:1'],
      [2, 'word:2'],
      [3, 'word:3'],
    ],
  );
  assert.equal(marks[1].anchor, 'word-added:new');
  assert.equal(reload(strokeRun(saved[1], base, 11, 0)).anchor, 'word:2');
});
test('Word vectors float over the page, use unzoomed EMUs and round trip the original pressure', () => {
  const xml = strokeRun(pen, base, 4, 0);
  assert.match(xml, /<wp:positionH relativeFrom="page"><wp:posOffset>1905000</);
  assert.match(xml, /<wp:positionV relativeFrom="page"><wp:posOffset>5238750</);
  assert.match(xml, /<wp:wrapNone\/>/);
  assert.match(xml, /<a:lnTo>/);
  assert.match(xml, /val="2042A2"/);
  assert.doesNotMatch(xml, /private-|<w:p>|<wp:inline/);
  const result = reload(xml);
  assert.deepEqual(result.points, pen.points);
  assert.equal(result.scope, '');
  assert.notEqual(result.id, pen.id);
  assert.equal(result.title, undefined);
});
test('Transparent horizontal highlighter and single pen taps both have nonzero geometry', () => {
  const marker = { ...pen, tool: 'marker', points: [pen.points[0], { ...pen.points[0], x: 0.8 }] };
  const xml = strokeRun(marker, base, 5, 1);
  assert.match(xml, /val="FFD22F"><a:alpha val="38000"/);
  assert.match(xml, /cy="1"/);
  assert.equal(reload(xml).tool, 'marker');
  const dot = strokeRun({ ...pen, points: pen.points.slice(0, 1) }, base, 6, 2);
  assert.match(dot, /prst="ellipse"/);
  assert.equal(reload(dot).points.length, 1);
});
test('Pen settings survive the document and older files keep their first look', () => {
  const written = { ...pen, size: 2.4, color: '#8965c2', pen: 'fountain' };
  const xml = strokeRun(written, base, 7, 3);
  assert.match(xml, /val="8965C2"><a:alpha val="100000"/);
  // Average pressure 0.6 on a 2.4 px nib.
  assert.match(xml, new RegExp(`<a:ln w="${Math.round(2.4 * (0.4 + 1.4 * 0.6) * 9525)}"`));
  const saved = reload(xml);
  for (const key of ['size', 'color', 'pen']) assert.equal(saved[key], written[key]);
  assert.equal('shape' in saved, false);

  const marker = strokeRun({ ...pen, tool: 'marker', size: 20, color: '#7fe07a' }, base, 8, 4);
  assert.match(marker, /val="7FE07A"><a:alpha val="50000"/);
  assert.equal(reload(strokeRun({ ...written, shape: true }, base, 9, 5)).shape, true);

  const old = strokeRun(pen, base, 10, 6);
  assert.match(old, new RegExp(`<a:ln w="${Math.round((1.35 + 1.8 * 0.3) * 9525)}"`));
  for (const key of ['size', 'color', 'pen', 'shape']) assert.equal(key in reload(old), false);
});
test('Unknown pen settings fall back to the first look instead of blocking the document', () => {
  const payload = { ...pen, points: [[0.1, 0.2, 0.9]] };
  for (const change of [{ size: -1 }, { size: 'x' }, { color: 'red"/>' }, { pen: 'brush' }]) {
    const [key] = Object.keys(change);
    assert.equal(key in readStroke(JSON.stringify({ ...payload, ...change })), false);
  }
});
test('Ignore ordinary drawings and reject malformed stroke payloads', async () => {
  const xml = '<w:drawing><wp:anchor/></w:drawing>';
  assert.deepEqual(unpackInk(xml), { xml });
  const payload = { ...pen, points: [[1, 0, 0.9]] };
  for (const change of [
    { page: 0 },
    { width: 0 },
    { points: [] },
    { points: [[0, 2, 0.5]] },
    { tool: 'erase' },
  ])
    assert.throws(() => readStroke(JSON.stringify({ ...payload, ...change })));
  const blob = new Blob(['no strokes']);
  assert.equal(await embedInk(blob, {}, []), blob);
  await assert.rejects(embedInk(blob, {}, [pen]), /分页/);
});

test('Word pencil, ballpoint and marker keep their nib and opacity through export', () => {
  for (const [tool, kind, alpha] of [
    ['pen', 'pencil', 62000],
    ['pen', 'ball', 100000],
    ['marker', undefined, 50000],
  ]) {
    const xml = strokeRun({ ...pen, tool, pen: kind, color: '#348b6c', size: 3 }, base, 14, 0);
    const saved = reload(xml);
    assert.equal(saved.tool, tool);
    assert.equal(saved.pen, kind);
    assert.equal(saved.color, '#348b6c');
    assert.equal(saved.size, 3);
    assert.ok(xml.includes(`<a:alpha val="${alpha}"/>`));
  }
});

test('pencil pressure changes Word shading and survives lossless re-opening', () => {
  for (const [pressure, alpha] of [
    [0.1, 37000],
    [0.9, 77000],
  ]) {
    const points = pen.points.map((p) => ({ ...p, pressure }));
    const xml = strokeRun(
      { ...pen, pen: 'pencil', color: '#313338', size: 3, points },
      base,
      18,
      0,
    );
    assert.ok(xml.includes(`<a:alpha val="${alpha}"/>`));
    assert.deepEqual(reload(xml).points, points);
  }
});

test('Notebook paper exports as a page-sized vector behind text, without a fake stroke', () => {
  for (const paper of ['blank', 'grid', 'lined', 'dots', 'cornell', 'columns', 'ruled', 'graph']) {
    const xml = paperRun({ page: 3, paper }, base, 20);
    assert.match(xml, /behindDoc="1"/);
    assert.ok(
      xml.includes(`<wp:extent cx="${base.widthPx * 9525}" cy="${base.heightPx * 9525}"/>`),
    );
    assert.ok(xml.includes(`page="3" type="${paper}"`));
    assert.equal(xml.includes('fill="none"'), paper !== 'blank');
    assert.equal(xml.includes('<a:custDash>'), paper === 'dots');
    assert.equal(xml.includes('<a:gradFill>'), paper === 'ruled');
    assert.equal(xml.includes('be8c87'), paper === 'ruled');
    assert.equal(xml.includes('f9f7ea'), paper !== 'blank');
    assert.doesNotMatch(xml, /<syn:ink|<w:p>|<wp:inline/);
  }
});
