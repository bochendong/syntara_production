import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createJiti } from 'jiti';
const load = createJiti(import.meta.url);
const { videoMath } = await load.import('../../lib/server/video-math.ts');
const { motionPainter } = await load.import('../../lib/server/motion-canvas.ts');
const limit = "f'(a)=\\lim_{h\\to0}\\frac{f(a+h)-f(a)}{h}";
const c = createCanvas(1280, 720).getContext('2d');
test('vector formulas fit at fixed aspect ratio and preserve surrounding text style', () => {
  const draw = videoMath();
  c.fillStyle = '#99aaaa';
  const a = draw(c, limit, 640, 152, 48, '#ffffff');
  const b = draw(c, limit, 640, 370, 48, '#ffffff', 'center', 300);
  assert.ok(a.height > 85 && a.width > 500);
  assert.ok(Math.abs(b.width - 300) < 0.001);
  assert.ok(Math.abs(a.width / a.height - b.width / b.height) < 1e-6);
  // Check the painted pixels. The native canvas getter can report a stale
  // string after restore() even though the original color is in effect.
  c.fillRect(0, 0, 2, 2);
  assert.deepEqual([...c.getImageData(0, 0, 1, 1).data], [153, 170, 170, 255]);
  assert.ok(c.getImageData(340, 90, 600, 130).data.some((x) => x));
});
test('superscripts, integrals, roots and matrices render even without system math fonts', () => {
  const draw = videoMath();
  for (const eq of [
    'x^2',
    "f'(a)",
    '\\int_0^1 x^2\\,dx',
    '\\sqrt{x^2+y^2}',
    '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}',
  ]) {
    c.reset();
    draw(c, eq, 200, 120, 44, '#fff');
    assert.ok(
      c.getImageData(0, 0, 400, 240).data.some((x) => x),
      eq,
    );
  }
});
test('animated equations preserve local highlighting and clipping', async () => {
  const tex = '\\frac{\\textcolor{#ff0000}{-2}}{1}';
  const program =
    'c.save();c.beginPath();c.rect(0,0,500,300);c.clip();c.math(' +
    JSON.stringify(tex) +
    ",100+t*600,120,48,'#00ff00');c.restore()";
  const draw = await motionPainter(
    { program, shots: [{ voice: '一段配音' }] },
    new AbortController().signal,
  );
  draw(c, 0, 0);
  const pixels = c.getImageData(40, 50, 120, 150).data;
  assert.ok(pixels.some((x, i) => i % 4 === 0 && x > 200));
  assert.ok(pixels.some((x, i) => i % 4 === 1 && x > 200));
  draw(c, 0, 1);
  assert.ok(!c.getImageData(0, 0, 1280, 720).data.some((x) => x));
});
test('rejects external content, macros, invalid sizes and unbounded per-frame formulas', () => {
  const draw = videoMath();
  for (const eq of [
    '\\href{file}{x}',
    '\\def\\x{a}',
    '\\input{b}',
    '\\textcolor{url(x)}{x}',
    'x'.repeat(241),
    '\\frac{1}',
    '{{x}',
  ]) {
    assert.throws(() => draw(c, eq, 200, 100, 44, '#fff'), eq);
  }
  assert.throws(() => draw(c, 'x', 1, 2, NaN, '#fff'));
  for (let i = 0; i < 64; i++) draw(c, String(i), 40, 60, 36, '#fff');
  assert.throws(() => draw(c, '64', 40, 60, 36, '#fff'));
  draw(c, '0', 40, 60, 36, '#fff');
});
