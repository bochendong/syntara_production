import {
  palette,
  verifyPrint,
  verifyScene,
  type Art,
  type Frame,
} from '../../../../lib/paper-runtime';
import type { Scene } from '../../../../lib/paper-build';

export async function loadFigure(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}
// A fixed grain tile in page coordinates. Soft light leaves unprinted white paper
// untouched, and the same fibres remain in place when the illustration moves.
const fibres = new WeakMap<HTMLCanvasElement, CanvasPattern>();
function printGrain(ctx: CanvasRenderingContext2D, height: number) {
  let pattern = fibres.get(ctx.canvas);
  if (!pattern) {
    const tile = ctx.canvas.ownerDocument?.createElement('canvas');
    if (!tile) return;
    const size = 384;
    tile.width = tile.height = size;
    const paper = tile.getContext('2d')!;
    const pixels = paper.createImageData(size, size);
    let seed = 893;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < pixels.data.length; i += 4) {
      const v = (random() + random()) * 128;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
      pixels.data[i + 3] = 255;
    }
    paper.putImageData(pixels, 0, 0);
    for (let i = 0; i < 1800; i++) {
      const x = random() * size,
        y = random() * size;
      paper.strokeStyle = i % 2 ? '#fff4' : '#0003';
      paper.beginPath();
      paper.moveTo(x, y);
      paper.lineTo(x + random() * 9, y + (random() - 0.5) * 5);
      paper.stroke();
    }
    pattern = ctx.createPattern(tile, 'repeat') ?? undefined;
    if (!pattern) return;
    fibres.set(ctx.canvas, pattern);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.36;
  ctx.scale(0.5, 0.5);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, 1280, height * 2);
  ctx.restore();
}
// Fine marbling in saturated washes, generated once in paper coordinates.
// Small, parallel filaments ride a shared flow field instead of flickering
// independently or bending the model's geometry.
const plates = new WeakMap<HTMLCanvasElement, CanvasPattern>();
function intaglio(ctx: CanvasRenderingContext2D) {
  let ink = plates.get(ctx.canvas);
  if (ink) return ink;
  const tile = ctx.canvas.ownerDocument?.createElement('canvas');
  if (!tile) return;
  tile.width = 1280;
  tile.height = 1240;
  const p = tile.getContext('2d')!;
  p.scale(2, 2);
  let seed = 7891;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const { sin, cos } = Math;
  // Draw neighbouring ribbons from back to front, each one with a dark
  // undercut, a translucent body and a hairline of reflected light.
  for (let i = -5; i < 45; i++) {
    const offset = i * 17;
    const gold = i % 6 === 0;
    const edge = gold ? '#ffda91' : '#cefbff';
    const g = p.createLinearGradient(0, offset, 600, offset + 26);
    for (let j = 0; j <= 8; j++) {
      const amt = sin(j * 2.1 + i * 0.34);
      g.addColorStop(j / 8, amt > 0.4 ? '#16a9bb' : amt < -0.3 ? '#041939' : '#004493');
    }
    const xstep = 2;
    const points = [];
    for (let x = -2; x < 645; x += xstep) {
      const y =
        offset +
        26 * sin(x * 0.018 + i * 0.19) +
        15 * cos(x * 0.031 - i * 0.13) +
        8 * sin(x * 0.044 + i * 0.46) +
        1.9 * sin(x * 0.098 + i * 0.32) +
        0.42 * sin(x * 0.37 + i * 0.19);
      points.push(y);
    }
    p.beginPath();
    points.forEach((y, n) => p.lineTo(n * xstep - 2, y));
    p.lineTo(644, offset + 90);
    p.lineTo(-2, offset + 90);
    p.closePath();
    p.fillStyle = g;
    p.fill();
    p.lineWidth = 1.5;
    p.strokeStyle = '#041936';
    p.stroke();
    for (let j = 0; j < 7; j++) {
      p.beginPath();
      points.forEach((y, n) =>
        p.lineTo(n * xstep - 2, y + j * (1.25 + 0.8 * sin(n * 0.035 + i)) + 0.25 * rand()),
      );
      p.lineWidth = j === 0 ? (gold ? 1.55 : 0.86) : 0.34;
      p.strokeStyle = j === 0 ? edge : j % 2 ? '#ffffff77' : '#0006198c';
      p.stroke();
    }
    if (gold) {
      p.fillStyle = '#ffd17f';
      for (let k = 0; k < 165; k++) {
        const n = Math.floor(rand() * points.length);
        p.fillRect(n * xstep - 2 + rand(), points[n] + (rand() - 0.5) * 14, rand() * 2, 0.7);
      }
    }
  }
  ink = ctx.createPattern(tile, 'no-repeat') ?? undefined;
  if (ink) plates.set(ctx.canvas, ink);
  return ink;
}
function paintArt(ctx: CanvasRenderingContext2D, d: Art) {
  if (d.kind === 'wash') {
    if (!d.rx || !d.ry) return;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(d.rx, d.ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, d.fill);
    g.addColorStop(1, d.fill + '00');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  let top = Infinity,
    bottom = -Infinity;
  if (d.kind === 'oval') {
    ctx.ellipse(d.x, d.y, d.rx, d.ry, d.rotation, 0, Math.PI * 2);
    const h = Math.hypot(d.ry * Math.cos(d.rotation), d.rx * Math.sin(d.rotation));
    top = d.y - h;
    bottom = d.y + h;
  } else {
    for (const { op, args: a } of d.points) {
      for (let i = 1; i < a.length; i += 2) {
        top = Math.min(top, a[i]);
        bottom = Math.max(bottom, a[i]);
      }
      if (op === 'M') ctx.moveTo(a[0], a[1]);
      else if (op === 'L') ctx.lineTo(a[0], a[1]);
      else if (op === 'Q') ctx.quadraticCurveTo(a[0], a[1], a[2], a[3]);
      else if (op === 'C') ctx.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]);
      else ctx.closePath();
    }
  }
  if (d.fill) {
    if (d.end && top < bottom) {
      const g = ctx.createLinearGradient(0, top, 0, bottom);
      g.addColorStop(0, d.fill);
      g.addColorStop(1, d.end);
      ctx.fillStyle = g;
    } else ctx.fillStyle = d.fill;
    ctx.fill();
    if (
      d.kind === 'path' &&
      d.end &&
      [
        palette.indigo,
        palette.blue,
        palette.cobalt,
        palette.marine,
        palette.midnight,
        palette.azure,
      ].includes(d.fill)
    ) {
      const ink = intaglio(ctx);
      if (ink) {
        ctx.save();
        ctx.scale(0.5, 0.5);
        ctx.globalAlpha *= 0.74;
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.restore();
      }
    }
  }
  if (d.stroke) {
    ctx.setLineDash([]);
    ctx.lineWidth = d.width;
    ctx.strokeStyle = d.stroke;
    ctx.stroke();
  }
}
export function paint(
  canvas: HTMLCanvasElement,
  frame: Frame,
  height: number,
  image?: HTMLImageElement,
  printing = false,
) {
  const ctx = canvas.getContext('2d')!;
  const scale = printing ? 3 : 2;
  if (canvas.width !== 640 * scale) canvas.width = 640 * scale;
  if (canvas.height !== height * scale) canvas.height = height * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 640, height);
  ctx.textBaseline = 'middle';
  ctx.font = '16px "Microsoft YaHei","PingFang SC",sans-serif';
  function line(
    x: number,
    y: number,
    x2: number,
    y2: number,
    stroke: string,
    width = 1,
    dash = false,
  ) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash ? [4, 4] : []);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // Move an isolated axis letter out of the adjoining tick label's line.
  const labels = frame.drawing.filter((d) => d.kind === 'text');
  for (const d of frame.drawing) {
    if (d.kind === 'alpha') {
      ctx.globalAlpha = d.value;
      continue;
    }
    if (d.kind === 'line') {
      line(d.x, d.y, d.x2, d.y2, d.stroke, d.width, d.dash);
      continue;
    }
    if (d.kind === 'oval' || d.kind === 'path' || d.kind === 'wash') {
      paintArt(ctx, d);
      continue;
    }
    ctx.fillStyle = d.fill;
    if (d.kind === 'text') {
      ctx.textAlign = d.align;
      const close =
        /^[A-Za-z]$/.test(d.text) &&
        labels.some(
          (label) =>
            /^[-−]?\d/.test(label.text) &&
            Math.abs(label.y - d.y) < 16 &&
            Math.abs(label.x - d.x) < 13,
        );
      const x = close ? Math.max(15, Math.min(625, d.x + (d.x < 320 ? -19 : 19))) : d.x;
      // Some installed CJK fonts lack mathematical italic codepoints.
      const label = d.text.replace(/[\u{1D434}-\u{1D467}ℎ]/gu, (s) => s.normalize('NFKC'));
      if (label !== d.text) {
        ctx.save();
        ctx.font = 'italic 16px Georgia,serif';
      }
      ctx.fillText(label, x, d.y);
      if (label !== d.text) ctx.restore();
    } else if (d.kind === 'dot') {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, 2 * Math.PI);
      ctx.fill();
    } else if (d.kind === 'rect') ctx.fillRect(d.x, d.y, d.w, d.h);
    else if (image) ctx.drawImage(image, d.x, d.y, d.w, d.h);
  }
  ctx.globalAlpha = 1;
  // Skip the screen grain in exports. Random pixels make six otherwise small PNGs exceed the document limit.
  if (!printing && frame.drawing.some((d) => d.kind === 'path' || d.kind === 'oval'))
    printGrain(ctx, height);
  if (!printing) return;
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  ctx.setLineDash([]);
  for (const c of frame.controls) {
    const { x, y, w } = c;
    if (c.kind === 'field') line(x, y + 30, x + w, y + 30, palette.muted);
    if (c.kind === 'check') {
      ctx.setLineDash([]);
      ctx.strokeStyle = palette.muted;
      ctx.strokeRect(x + 1, y + 9, 14, 14);
      ctx.fillText(c.label, x + 23, y + 16, w - 23);
    }
    if (c.kind === 'handle') {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (c.kind === 'range') {
      line(x, y + 16, x + w, y + 16, palette.light);
      ctx.fillRect(
        x + (w * (Number(c.value) - c.bounds[0])) / (c.bounds[1] - c.bounds[0]) - 2,
        y + 11,
        4,
        10,
      );
    }
  }
}
export async function scenePNG(scene: Scene, printOnly = false) {
  const canvas = document.createElement('canvas');
  const frame = (printOnly ? verifyPrint : verifyScene)(scene, !!scene.figure);
  paint(
    canvas,
    frame,
    scene.height,
    scene.figure ? await loadFigure(scene.figure) : undefined,
    true,
  );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('无法生成静态互动插图。');
  return { bytes: await blob.arrayBuffer(), width: 414, height: (scene.height * 414) / 640 };
}
