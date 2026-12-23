import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pageMarks,
  strokeRun,
  readStroke,
  embedInk,
  unpackInk,
} from '../../apps/native/src/components/word-docx-ink.ts';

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
