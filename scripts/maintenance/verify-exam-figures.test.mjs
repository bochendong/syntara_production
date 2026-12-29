import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCanvas, PDFDocument } from '@napi-rs/canvas';
import { createJiti } from 'jiti';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const { attachExamFigures: attach } = await jiti.import(
  '@/lib/server/notebook-problems/exam-figures.ts',
);
const { notebookProblemImportDraftSchema: schema } = await jiti.import(
  '@/lib/problem-bank/schema.ts',
);
const signal = new AbortController().signal;
const crop = { page: 1, box: [100, 100, 400, 400] };
const draft = (figureCrops) =>
  schema.parse({
    draftId: 'diagram',
    source: 'pdf',
    title: 'Read the figure',
    type: 'short_answer',
    publicContent: { type: 'short_answer', stem: 'Describe the shape.' },
    grading: { type: 'short_answer', referenceAnswer: 'A square.' },
    sourceMeta: figureCrops === undefined ? {} : { pageStart: 2, figureCrops },
  });
function multipart(crops) {
  const data = draft(crops);
  return schema.parse({
    ...data,
    type: 'multipart',
    publicContent: {
      type: 'multipart',
      stem: 'Compare the drawings.',
      parts: ['a', 'b'].map((label) => ({ label, points: 1, content: { ...data.publicContent } })),
    },
    grading: {
      type: 'multipart',
      parts: ['a', 'b'].map((label) => ({ label, grading: data.grading })),
    },
  });
}
function documentBytes() {
  const pdf = new PDFDocument();
  for (const colour of ['#0000ff', '#00ff00']) {
    const page = pdf.beginPage(200, 400);
    page.fillStyle = '#ffffff';
    page.fillRect(0, 0, 200, 400);
    page.fillStyle = colour;
    page.fillRect(30, 60, 40, 80);
    // A red marker outside the requested rectangle must never reach this crop.
    page.fillStyle = '#ff0000';
    page.fillRect(130, 250, 40, 80);
    pdf.endPage();
  }
  return pdf.close();
}
const bytes = documentBytes();
const run = (...drafts) => attach(bytes, drafts, 2, signal);
const images = (content) => content.assets?.images ?? [];

test('no requests leave inputs untouched, even without a readable PDF', async () => {
  const data = [draft()];
  assert.equal(await attach(Buffer.alloc(0), data, 0, signal), data);
  const empty = draft([]);
  assert.equal((await run(empty))[0], empty);
});

test('the actual PDF crop is local, bounded, reusable and placed only on the specified part', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', () => {
    throw Error('no network');
  });
  const single = draft([crop, crop]);
  single.validationErrors = ['保留现有警告'];
  const multi = multipart([
    { ...crop, page: 2 },
    { ...crop, part: 'b' },
  ]);
  const [a, b] = await run(single, multi);
  assert.deepEqual(a.validationErrors, single.validationErrors);
  assert.deepEqual(b.validationErrors, []);
  assert.equal(images(single.publicContent).length, 0);
  assert.equal(images(a.publicContent).length, 1);
  assert.equal(images(b.publicContent.parts[0].content).length, 0);
  assert.equal(images(b.publicContent.parts[1].content).length, 1);
  const figure = images(a.publicContent)[0];
  assert.deepEqual(images(b.publicContent.parts[1].content)[0], figure);
  assert.match(figure.sourceImageId, /^exam-crop-/);
  assert.equal(figure.role, 'question');
  assert.equal(figure.pageNumber, 1);
  assert.equal(figure.mimeType, 'image/png');
  const decoded = (img) => sharp(Buffer.from(img.src.split(',')[1], 'base64'));
  const raw = await decoded(figure).raw().toBuffer({ resolveWithObject: true });
  assert.equal(raw.info.width, 420);
  assert.equal(raw.info.height, 840);
  const inspect = async (img) => (await decoded(img).stats()).channels.map((c) => c.min);
  assert.deepEqual(await inspect(figure), [0, 0, 255]);
  const parent = images(b.publicContent)[0];
  assert.equal(parent.pageNumber, 2);
  assert.deepEqual(await inspect(parent), [0, 255, 0]);
  assert.deepEqual(schema.parse(b), b);
  assert.deepEqual((await run(a))[0], a);
  assert.equal(network.mock.callCount(), 0);
});

test('bad rectangles and ambiguous part labels never fall back to a different target', async () => {
  const duplicate = multipart([{ ...crop, part: 'b' }]);
  duplicate.publicContent.parts[0].label = 'b';
  const invalid = [
    draft(null),
    draft('1'),
    draft(Array(9).fill(crop)),
    draft([{ ...crop, page: 3 }]),
    draft([{ ...crop, part: 'a' }]),
    multipart([{ ...crop, part: 'not-a-label' }]),
    multipart([{ ...crop, part: '' }]),
    multipart([{ ...crop, partLabel: 'b' }]),
    duplicate,
    ...[
      [0, 0, 1000, 1000],
      [0, 0, 1001, 900],
      [-1, 0, 10, 10],
      [30, 0, 10, 10],
      [10, 10, 11.2, 12],
      [0, 0, 0, 0],
      [1, 2, 3],
    ].map((box) => draft([{ page: 1, box }])),
  ];
  for (const d of await run(...invalid)) {
    assert.ok(d.validationErrors.some((e) => e.startsWith('试卷配图')));
    assert.ok(!JSON.stringify(d.publicContent).includes('data:image'));
  }
});

test('blank, tiny, missing, unreadable and over-wide tiled sources fail with review messages', async () => {
  const [blank, tiny, tiles] = await run(
    draft([{ page: 1, box: [500, 0, 800, 200] }]),
    draft([{ page: 1, box: [100, 100, 101, 101] }]),
    draft([
      { page: 2, box: [0, 0, 1000, 500] },
      { page: 2, box: [0, 500, 1000, 1000] },
    ]),
  );
  assert.match(blank.validationErrors.join(' '), /空白/);
  assert.match(tiny.validationErrors.join(' '), /尺寸/);
  assert.match(tiles.validationErrors.join(' '), /范围过大/);
  assert.equal(images(tiles.publicContent).length, 1);
  const [missing] = await attach(bytes, [draft([{ ...crop, page: 3 }])], 3, signal);
  const [broken] = await attach(Buffer.from('invalid'), [draft([crop])], 2, signal);
  for (const d of [blank, tiny, missing, broken]) {
    assert.ok(d.validationErrors.length);
    assert.equal(images(d.publicContent).length, 0);
  }
});

test('limit the number of attachments, preserve existing images and respect cancellation', async () => {
  const full = draft([crop]);
  full.publicContent.assets = {
    images: Array.from({ length: 8 }, (_, i) => ({
      id: 'saved-' + i,
      role: 'question',
      src: 'kept',
    })),
  };
  const many = await run(full, ...Array.from({ length: 32 }, () => draft([crop])));
  assert.match(many[0].validationErrors.join(' '), /上限/);
  assert.deepEqual(many[0].publicContent, full.publicContent);
  assert.match(many.at(-1).validationErrors.join(' '), /分批/);
  assert.equal(images(many.at(-1).publicContent).length, 0);
  await assert.rejects(attach(bytes, [draft([crop])], 2, AbortSignal.abort()), {
    name: 'AbortError',
  });
});

test('reject data-heavy scans and count repeated inline bytes towards the batch limit', async () => {
  const pdf = new PDFDocument();
  const page = pdf.beginPage(500, 500);
  const image = createCanvas(600, 600);
  const ctx = image.getContext('2d');
  const pixels = ctx.createImageData(600, 600);
  let state = 99;
  for (let i = 0; i < pixels.data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    pixels.data[i] = i % 4 === 3 ? 255 : state >>> 24;
  }
  ctx.putImageData(pixels, 0, 0);
  page.drawImage(image, 0, 0, 250, 250);
  pdf.endPage();
  const inputs = [
    draft([{ page: 1, box: [0, 0, 500, 500] }]),
    ...Array.from({ length: 30 }, () => draft([{ page: 1, box: [0, 0, 120, 120] }])),
  ];
  const [large, ...smaller] = await attach(pdf.close(), inputs, 1, signal);
  assert.match(large.validationErrors.join(' '), /数据过大/);
  assert.equal(images(large.publicContent).length, 0);
  assert.ok(images(smaller[0].publicContent).length);
  assert.match(smaller.at(-1).validationErrors.join(' '), /总量/);
  const total = smaller
    .flatMap((d) => images(d.publicContent))
    .reduce((sum, img) => sum + img.src.length, 0);
  assert.ok(total > 0 && total <= 1_500_000);
});

test('an existing part image counts towards the same limit as a new parent crop', async () => {
  const group = multipart([crop]);
  const stored = {
    id: 'existing',
    role: 'question',
    src: 'data:image/png;base64,' + 'A'.repeat(1_499_980),
  };
  group.publicContent.parts[1].content.assets = { images: [stored] };
  const [result] = await run(group);
  assert.match(result.validationErrors.join(' '), /总量/);
  assert.equal(images(result.publicContent).length, 0);
  assert.deepEqual(images(result.publicContent.parts[1].content), [stored]);
});
