import type { InkPoint, InkStroke } from '../data/handwriting-draft';
import { DEFAULT_INK_COLOR, INK_PALETTE } from './ink-palette';

type Sink = Pick<Path2D, 'moveTo' | 'lineTo' | 'arc' | 'closePath' | 'quadraticCurveTo'>;
type Sample = { x: number; y: number; width: number };
export type InkBox = { left: number; top: number; right: number; bottom: number };

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Settle small hand and sensor jitter without moving either end of the stroke. */
function steady(points: InkPoint[]) {
  const result = [points[0]];
  let { x, y, pressure } = points[0];
  for (let i = 1; i < points.length; i++) {
    const point = points[i];
    x += (point.x - x) * 0.65;
    y += (point.y - y) * 0.65;
    pressure += (point.pressure - pressure) * 0.4;
    result.push({ x, y, pressure });
  }
  const last = points[points.length - 1];
  if (distance(result[result.length - 1], last) > 0.1) result.push({ ...last, pressure });
  return result;
}

/** A mouse reports constant pressure, so speed stands in for it: slower is heavier. */
function penPressure(points: InkPoint[]) {
  if (points.length < 3 || points.some((point) => point.pressure !== points[0].pressure))
    return points;
  return points.map((point, i) => {
    const speed = distance(points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]);
    return { ...point, pressure: point.pressure * (1.25 - 0.55 * Math.min(1, speed / 60)) };
  });
}

function samplePressure(stroke: InkStroke): InkPoint[] {
  if (stroke.shape) return stroke.points;
  const points = steady(penPressure(stroke.points));
  const samples = [points[0]];
  const middle = (a: InkPoint, b: InkPoint) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    pressure: (a.pressure + b.pressure) / 2,
  });
  let from = points[0];
  for (let i = 1; i < points.length; i++) {
    const control = points[i];
    const to = i === points.length - 1 ? control : middle(control, points[i + 1]);
    const steps = Math.max(1, Math.ceil((distance(from, control) + distance(control, to)) / 2.5));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = 1 - t;
      samples.push({
        x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
        y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
        pressure: from.pressure * u + to.pressure * t,
      });
    }
    from = to;
  }
  return samples;
}

export function sampleFountainStroke(stroke: InkStroke): Sample[] {
  const samples = samplePressure(stroke).map(({ x, y, pressure }) => ({
    x,
    y,
    width: stroke.width * (0.4 + 1.4 * pressure),
  }));
  // Fine entry and exit strokes give the line a nib without shortening it.
  const lengths = [0];
  for (let i = 1; i < samples.length; i++)
    lengths.push(lengths[i - 1] + distance(samples[i - 1], samples[i]));
  const total = lengths[lengths.length - 1];
  const taper = Math.min(stroke.width * 2.5, total / 4);
  if (taper > 0)
    samples.forEach((sample, i) => {
      const start = Math.min(1, lengths[i] / taper);
      const end = Math.min(1, (total - lengths[i]) / taper);
      sample.width *= (0.7 + 0.3 * start) * (0.5 + 0.5 * end);
    });
  return samples;
}

/** Every piece winds the same way, so a non-zero fill joins them without seams or holes. */
function traceNib(sink: Sink, samples: Sample[]) {
  const dot = ({ x, y, width }: Sample) => {
    sink.moveTo(x + width / 2, y);
    sink.arc(x, y, width / 2, 0, Math.PI * 2);
    sink.closePath();
  };
  dot(samples[0]);
  if (samples.length < 2) return;
  const directions = samples.slice(1).map((sample, i) => {
    const length = distance(samples[i], sample) || 1;
    return { x: (sample.x - samples[i].x) / length, y: (sample.y - samples[i].y) / length };
  });
  const normals = samples.map((_, i) => {
    const a = directions[Math.max(0, i - 1)];
    const b = directions[Math.min(directions.length - 1, i)];
    const x = a.x + b.x;
    const y = a.y + b.y;
    const length = Math.hypot(x, y);
    return length > 0.01 ? { x: -y / length, y: x / length } : { x: -b.y, y: b.x };
  });
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    const na = normals[i - 1];
    const nb = normals[i];
    sink.moveTo(a.x - (na.x * a.width) / 2, a.y - (na.y * a.width) / 2);
    sink.lineTo(b.x - (nb.x * b.width) / 2, b.y - (nb.y * b.width) / 2);
    sink.lineTo(b.x + (nb.x * b.width) / 2, b.y + (nb.y * b.width) / 2);
    sink.lineTo(a.x + (na.x * a.width) / 2, a.y + (na.y * a.width) / 2);
    sink.closePath();
    const before = directions[i - 1];
    const after = directions[i];
    if (!after || before.x * after.x + before.y * after.y < 0.92) dot(b);
  }
}

function traceLine(sink: Sink, stroke: InkStroke) {
  const points = stroke.shape ? stroke.points : steady(stroke.points);
  sink.moveTo(points[0].x, points[0].y);
  if (stroke.shape || points.length < 3) {
    for (const point of points.slice(1)) sink.lineTo(point.x, point.y);
    return;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const next = points[i + 1];
    sink.quadraticCurveTo(
      points[i].x,
      points[i].y,
      i === points.length - 2 ? next.x : (points[i].x + next.x) / 2,
      i === points.length - 2 ? next.y : (points[i].y + next.y) / 2,
    );
  }
}

const isFountain = (stroke: InkStroke) =>
  stroke.tool === 'pen' && (stroke.pen === 'fountain' || !stroke.pen) && !stroke.shape;
const isDot = (stroke: InkStroke) => stroke.points.length < 2;

function trace(sink: Sink, stroke: InkStroke) {
  if (isFountain(stroke)) traceNib(sink, sampleFountainStroke(stroke));
  else if (isDot(stroke)) {
    const [point] = stroke.points;
    sink.arc(point.x, point.y, stroke.width / 2, 0, Math.PI * 2);
  } else traceLine(sink, stroke);
}

/** The same outline as SVG path data, for ink that lives in the page instead of on a canvas. */
function svgPath(draw: (sink: Sink) => void) {
  const round = (value: number) => Math.round(value * 100) / 100;
  let d = '';
  const add = (command: string, ...values: number[]) => {
    d += command + values.map(round).join(' ');
  };
  draw({
    moveTo: (x, y) => add('M', x, y),
    lineTo: (x, y) => add('L', x, y),
    quadraticCurveTo: (...values) => add('Q', ...values),
    closePath: () => add('Z'),
    // Strokes only ever draw whole circles.
    arc: (x, y, r) => {
      add('M', x + r, y);
      add('A', r, r, 0, 1, 1, x - r, y);
      add('A', r, r, 0, 1, 1, x + r, y);
    },
  });
  return d;
}

// A pencil keeps a nearly constant contact area. Pressure packs more graphite
// into its centre, leaving the paper grain visible along both edges.
export function strokeOutline(stroke: InkStroke): { d: string; filled: boolean; core?: string } {
  if (stroke.tool === 'pen' && stroke.pen === 'pencil') {
    const points = samplePressure(stroke);
    const layer = (base: number, gain: number) =>
      svgPath((sink) =>
        traceNib(
          sink,
          points.map(({ x, y, pressure }) => ({
            x,
            y,
            width: stroke.width * (base + gain * Math.min(pressure, 1)),
          })),
        ),
      );
    return { d: layer(0.82, 0.34), core: layer(0.07, 1.04), filled: true };
  }
  return { d: svgPath((sink) => trace(sink, stroke)), filled: isFountain(stroke) || isDot(stroke) };
}

/** Finished strokes are never mutated, so their outline can be reused on every pan and zoom. */
const paths = new WeakMap<InkStroke, Path2D>();
const boxes = new WeakMap<InkStroke, InkBox>();

export function strokeBox(stroke: InkStroke): InkBox {
  const known = boxes.get(stroke);
  if (known) return known;
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const { x, y } of stroke.points) {
    box.left = Math.min(box.left, x);
    box.top = Math.min(box.top, y);
    box.right = Math.max(box.right, x);
    box.bottom = Math.max(box.bottom, y);
  }
  boxes.set(stroke, box);
  return box;
}

const legacyHighlights = new Set<string>(INK_PALETTE.map((ink) => ink.color));

export function paintStroke(
  context: CanvasRenderingContext2D,
  stroke: InkStroke,
  { live = false }: { live?: boolean } = {},
) {
  if (!stroke.points.length) return;
  const color = stroke.color ?? DEFAULT_INK_COLOR;
  context.save();
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = stroke.width;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (stroke.tool === 'eraser') context.globalCompositeOperation = 'destination-out';
  if (stroke.tool === 'highlighter') {
    // Multiplying one whole path keeps writing underneath crisp, with no dark joints.
    context.globalCompositeOperation = 'multiply';
    context.globalAlpha = legacyHighlights.has(color) ? 0.3 : 0.5;
  }
  const filled = isFountain(stroke) || isDot(stroke);
  if (live || typeof Path2D === 'undefined') {
    context.beginPath();
    trace(context, stroke);
    if (filled) context.fill();
    else context.stroke();
  } else {
    let path = paths.get(stroke);
    if (!path) {
      path = new Path2D();
      trace(path, stroke);
      paths.set(stroke, path);
    }
    if (filled) context.fill(path);
    else context.stroke(path);
  }
  context.restore();
}

/** Paint in order. `view` skips strokes that are entirely outside the visible part of the page. */
export function paintStrokes(
  context: CanvasRenderingContext2D,
  strokes: Iterable<InkStroke>,
  view?: InkBox,
) {
  for (const stroke of strokes) {
    if (view && stroke.points.length) {
      const box = strokeBox(stroke);
      const edge = stroke.width;
      if (
        box.right + edge < view.left ||
        box.left - edge > view.right ||
        box.bottom + edge < view.top ||
        box.top - edge > view.bottom
      )
        continue;
    }
    paintStroke(context, stroke);
  }
}
