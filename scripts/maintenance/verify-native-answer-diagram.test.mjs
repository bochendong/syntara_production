import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import test from 'node:test';
import { createCanvas, Image, loadImage } from '@napi-rs/canvas';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { answerDiagram, diagramFrame } = await jiti.import(
  '../../apps/native/src/data/answer-diagram.ts',
);
const { renderHandwritingPage, prepareProblemHandwriting } = await jiti.import(
  '../../apps/native/src/data/handwriting-answer.ts',
);
const { isValidPhotoAnswerUpload } = await jiti.import('../../lib/problem-bank/photo-answer.ts');

function figure(width, height) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, width, height);
  return canvas.toDataURL('image/png');
}

const src = figure(200, 100);
const question = { role: 'question', src };
const stem = 'Draw a demand curve and mark equilibrium on the provided graph.';
const task = { type: 'short_answer', stem };

test('explicit drawing tasks enable ink while graph interpretation and random draws do not', () => {
  const diagram = answerDiagram({ ...task, stem: 'Draw the supply and demand curves.' });
  assert.ok(diagram);
  assert.equal(diagram.background, undefined);
  assert.ok(answerDiagram({ ...task, stem: '请画出市场需求曲线。' }));
  assert.equal(answerDiagram({ ...task, type: 'choice' }), undefined);
  assert.equal(answerDiagram({ type: 'short_answer' }), undefined);
  assert.equal(answerDiagram({ ...task, stem: 'Read the price from the given graph.' }), undefined);
  assert.equal(
    answerDiagram({ ...task, stem: 'Draw without replacement from a labelled urn.' }),
    undefined,
  );
});

test('plots and illustrated proofs support drawing, but reading plots and optional hints do not', () => {
  for (const [type, stem] of [
    ['short_answer', 'Use an appropriate graph to show profits and losses.'],
    ['short_answer', 'Demonstrate graphically the effect on demand.'],
    ['short_answer', 'Give a graphical explanation of the derivative.'],
    ['short_answer', 'Submit the drawings requested above.'],
    ['proof', 'Draw the graph of a function with these properties.'],
    ['proof', 'Provide a step-by-step curved-arrow mechanism.'],
    ['calculation', 'Plot and clearly label your gain.'],
    ['short_answer', 'Draw a sign chart for $x$.'],
    ['short_answer', 'Give a graph of a function continuous at 2.'],
    ['short_answer', 'Construct and describe a graph of a function.'],
    ['short_answer', 'Sketch or describe the derivative.'],
    ['short_answer', '绘制反应产物的结构。'],
  ])
    assert.ok(answerDiagram({ type, stem }), stem);
  for (const stem of [
    'Read the graph to find the maximum.',
    'Use the graph to show the value at 2.',
    'Hint: A sketch of the derivative might help.',
    'Use structural sketches where helpful.',
    'Draw with replacement from a labelled set.',
    '科学家绘制了图 1，解释他们如何得到这张图。',
    '顾问绘制图 1 的数据。用对数性质证明关系。',
  ])
    assert.equal(answerDiagram({ ...task, stem }), undefined, stem);
});

test('only an unambiguous local question figure can become the drawing background', () => {
  const pick = (images) => answerDiagram({ ...task, assets: { images } });
  const solution = { role: 'explanation', src: figure(100, 200) };
  assert.equal(pick([question, solution]).background, src);
  for (const stem of [
    'Draw the slope field for $x$, on Figure 1.',
    'Draw the exact graph of $y=x^2$ on Figure 2.',
    '在图 2 上画出函数曲线。',
  ])
    assert.equal(answerDiagram({ ...task, stem, assets: { images: [question] } }).background, src);
  for (const images of [
    [solution],
    [{ role: 'question' }],
    [{ ...question, role: 'context' }],
    [question, { ...question, src: figure(30, 30) }],
    [{ ...question, src: 'https://example.invalid/figure.png' }],
    [{ ...question, src: 'data:image/svg+xml;base64,PHN2Zy8+' }],
  ]) {
    const diagram = pick(images);
    assert.ok(diagram);
    assert.equal(diagram.background, undefined);
  }
  const separate = answerDiagram({
    ...task,
    stem: 'Draw a new graph.',
    assets: { images: [question] },
  });
  assert.ok(separate);
  assert.equal(separate.background, undefined);
});

const pen = { tool: 'pen', width: 20, points: [{ x: 500, y: 160, pressure: 0.5 }] };
const erased = [pen, { ...pen, tool: 'eraser', width: 48 }];
const sheet = { imageId: 'written', strokes: [pen] };
function pixel(canvas, x, y) {
  return [...canvas.getContext('2d').getImageData(Math.floor(x), Math.floor(y), 1, 1).data];
}

test('landscape and portrait backgrounds fit the editor frame, top-centred beneath ink', async () => {
  const green = [0, 255, 0, 255];
  const white = [255, 255, 255, 255];
  // The 2:1 figure is width-limited; the 1:2 figure is height-limited.
  const wide = 1000 * diagramFrame.width;
  const tall = 1200 * diagramFrame.height;
  for (const [url, height, left, imageHeight] of [
    [src, 1414, 1000 * diagramFrame.x, wide / 2],
    [figure(100, 200), 1200, (1000 - tall / 2) / 2, tall],
  ]) {
    const image = await loadImage(url);
    const canvas = createCanvas(1, 1);
    assert.ok(renderHandwritingPage(canvas, sheet, height, image));
    assert.deepEqual([canvas.width, canvas.height], [1000, height]);
    const top = height * diagramFrame.y;
    const bottom = top + imageHeight;
    assert.deepEqual(pixel(canvas, left + 3, top + 3), green);
    assert.deepEqual(pixel(canvas, 1000 - left - 3, bottom - 3), green);
    assert.deepEqual(pixel(canvas, left - 3, 160), white);
    assert.deepEqual(pixel(canvas, 1000 - left + 3, 160), white);
    assert.deepEqual(pixel(canvas, 500, top - 3), white);
    assert.deepEqual(pixel(canvas, 500, bottom + 3), white);
    assert.ok(pixel(canvas, 500, 160)[1] < 100);
  }
});

test('the background alone never counts as an answer, even after erasing all ink', async () => {
  const canvas = createCanvas(1, 1);
  const image = await loadImage(src);
  assert.ok(renderHandwritingPage(canvas, sheet, undefined, image));
  for (const strokes of [[], erased]) {
    assert.equal(renderHandwritingPage(canvas, { ...sheet, strokes }, undefined, image), false);
    assert.equal(pixel(canvas, 500, 160)[3], 0);
  }
});

// Supply only the browser APIs needed for the PNG to JPEG round trip, entirely in memory.
function localCanvas(t) {
  globalThis.Image = class extends Image {
    set src(value) {
      this.source = value;
    }
    async decode() {
      const blob = resolveObjectURL(this.source);
      if (!blob) assert.match(this.source, /^data:image\//);
      super.src = blob ? Buffer.from(await blob.arrayBuffer()) : this.source;
      await super.decode();
    }
  };
  globalThis.document = { createElement: () => createCanvas(1, 1) };
  t.after(() => {
    delete globalThis.Image;
    delete globalThis.document;
  });
}

test('saved snapshots retain the diagram and ink, skipping blank sheets without renumbering', async (t) => {
  localCanvas(t);
  const pages = [
    { imageId: 'empty', strokes: [] },
    sheet,
    { imageId: 'erased', strokes: erased },
    { ...sheet, imageId: 'last' },
  ];
  const answer = { kind: 'text', text: 'Q=12', handwriting: { pages } };
  const saved = await prepareProblemHandwriting(answer, src);
  assert.equal(saved.text, answer.text);
  assert.ok(!('handwriting' in saved));
  assert.deepEqual(
    saved.images.map(({ id, name }) => [id, name]),
    [
      ['written', '手写作答_第2页.jpg'],
      ['last', '手写作答_第4页.jpg'],
    ],
  );
  for (const image of saved.images) {
    assert.ok(isValidPhotoAnswerUpload(image));
    const decoded = await loadImage(image.dataUrl);
    assert.deepEqual([decoded.naturalWidth, decoded.naturalHeight], [1000, 1414]);
    const canvas = createCanvas(1000, 1414);
    canvas.getContext('2d').drawImage(decoded, 0, 0);
    const [r, g, b] = pixel(canvas, 300, 160);
    assert.ok(r < 20 && g > 235 && b < 20);
    assert.ok(pixel(canvas, 500, 160)[1] < 100);
  }
});

test('an unreadable diagram stops submission instead of silently exporting ink alone', async (t) => {
  localCanvas(t);
  const answer = { kind: 'text', text: '', handwriting: sheet };
  await assert.rejects(prepareProblemHandwriting(answer, 'data:image/png;base64,bm90cG5n'), /底图/);
});
