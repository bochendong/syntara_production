import { INK_HEIGHT, INK_WIDTH, type InkPoint, type InkStroke } from '../data/handwriting-draft';
import { strokeBox, type InkBox } from './ink-stroke';

export type InkXY = { x: number; y: number };
export type InkEraser = { radius: number; whole: boolean; highlighterOnly: boolean };

const lerp = (a: InkPoint, b: InkPoint, t: number): InkPoint => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  pressure: a.pressure + (b.pressure - a.pressure) * t,
});

export function segmentDistance(point: InkXY, a: InkXY, b: InkXY) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}

function nearBox(stroke: InkStroke, point: InkXY, reach: number) {
  const box = strokeBox(stroke);
  return (
    point.x >= box.left - reach &&
    point.x <= box.right + reach &&
    point.y >= box.top - reach &&
    point.y <= box.bottom + reach
  );
}

export function touchesStroke(stroke: InkStroke, point: InkXY, radius: number) {
  const reach = radius + stroke.width / 2;
  if (!nearBox(stroke, point, reach)) return false;
  return stroke.points.some(
    (to, i) => segmentDistance(point, stroke.points[Math.max(0, i - 1)], to) <= reach,
  );
}

/** Remove the part of one stroke under a round eraser. Returns the same stroke when it misses. */
function cutStroke(stroke: InkStroke, centre: InkXY, radius: number): InkStroke[] {
  const reach = radius + stroke.width * 0.3;
  if (!nearBox(stroke, centre, reach)) return [stroke];
  const { points } = stroke;
  const outside = (point: InkXY) => Math.hypot(point.x - centre.x, point.y - centre.y) > reach;
  if (points.length === 1) return outside(points[0]) ? [stroke] : [];
  const pieces: InkPoint[][] = [];
  let piece: InkPoint[] = outside(points[0]) ? [points[0]] : [];
  let cut = !piece.length;
  const close = () => {
    if (piece.length) pieces.push(piece);
    piece = [];
    cut = true;
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const fx = a.x - centre.x;
    const fy = a.y - centre.y;
    const qa = dx * dx + dy * dy;
    const qb = 2 * (fx * dx + fy * dy);
    const root = qb * qb - 4 * qa * (fx * fx + fy * fy - reach * reach);
    if (qa > 0 && root > 0) {
      const enter = (-qb - Math.sqrt(root)) / (2 * qa);
      const leave = (-qb + Math.sqrt(root)) / (2 * qa);
      if (enter < 1 && leave > 0) {
        if (enter > 0) piece.push(lerp(a, b, enter));
        close();
        if (leave < 1) piece.push(lerp(a, b, leave));
      }
    }
    if (outside(b)) piece.push(b);
  }
  if (!cut) return [stroke];
  close();
  return pieces
    .filter(
      (part) =>
        part.reduce(
          (sum, point, i) =>
            i ? sum + Math.hypot(point.x - part[i - 1].x, point.y - part[i - 1].y) : 0,
          0,
        ) > 1.5,
    )
    .map((part) => ({ ...stroke, points: part }));
}

/** Sweep an eraser along one movement. Untouched pages keep the same array. */
export function eraseInk(
  strokes: InkStroke[],
  from: InkXY,
  to: InkXY,
  { radius, whole, highlighterOnly }: InkEraser,
): InkStroke[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(length / Math.max(1, radius * 0.4)));
  let result = strokes;
  for (let step = length ? 1 : steps; step <= steps; step++) {
    const point = {
      x: from.x + ((to.x - from.x) * step) / steps,
      y: from.y + ((to.y - from.y) * step) / steps,
    };
    let changed = false;
    const next: InkStroke[] = [];
    for (const stroke of result) {
      const kept =
        stroke.tool === 'eraser' || (highlighterOnly && stroke.tool !== 'highlighter')
          ? [stroke]
          : whole
            ? touchesStroke(stroke, point, radius)
              ? []
              : [stroke]
            : cutStroke(stroke, point, radius);
      if (kept.length !== 1 || kept[0] !== stroke) changed = true;
      next.push(...kept);
    }
    if (changed) result = next;
  }
  return result;
}

/**
 * Older pages stored eraser marks as strokes painted over the ink. Cut the ink itself before
 * editing, so moved writing does not leave its erased parts behind.
 */
export function settleErasers(strokes: InkStroke[]): InkStroke[] {
  if (!strokes.some((stroke) => stroke.tool === 'eraser')) return strokes;
  let result: InkStroke[] = [];
  for (const stroke of strokes) {
    if (stroke.tool !== 'eraser') {
      result.push(stroke);
      continue;
    }
    const eraser = { radius: stroke.width / 2, whole: false, highlighterOnly: false };
    stroke.points.forEach((point, i) => {
      result = eraseInk(result, stroke.points[Math.max(0, i - 1)], point, eraser);
    });
  }
  return result;
}

function insidePolygon({ x, y }: InkXY, polygon: InkXY[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Circling most of a stroke selects it; a tap selects the top stroke under the pointer. */
export function selectInk(strokes: InkStroke[], lasso: InkXY[]): InkStroke[] {
  const ink = strokes.filter((stroke) => stroke.tool !== 'eraser');
  const xs = lasso.map((point) => point.x);
  const ys = lasso.map((point) => point.y);
  if (Math.max(...xs) - Math.min(...xs) < 8 && Math.max(...ys) - Math.min(...ys) < 8) {
    const hit = [...ink].reverse().find((stroke) => touchesStroke(stroke, lasso[0], 8));
    return hit ? [hit] : [];
  }
  return ink.filter(
    (stroke) =>
      stroke.points.filter((point) => insidePolygon(point, lasso)).length >=
      stroke.points.length * 0.6,
  );
}

export function inkBox(strokes: InkStroke[]): InkBox {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const stroke of strokes) {
    const own = strokeBox(stroke);
    const edge = stroke.width / 2;
    box.left = Math.min(box.left, own.left - edge);
    box.top = Math.min(box.top, own.top - edge);
    box.right = Math.max(box.right, own.right + edge);
    box.bottom = Math.max(box.bottom, own.bottom + edge);
  }
  return box;
}

/** Scale from the selection's top-left corner, then move. */
export type InkTransform = { dx: number; dy: number; scale: number };
export type InkSheet = { width: number; height: number };
const WRITING_PAGE: InkSheet = { width: INK_WIDTH, height: INK_HEIGHT };

export function moveWithinPage(
  box: InkBox,
  dx: number,
  dy: number,
  sheet = WRITING_PAGE,
): InkTransform {
  const clamp = (value: number, low: number, high: number) =>
    low > high ? 0 : Math.max(low, Math.min(high, value));
  return {
    dx: clamp(dx, -box.left, sheet.width - box.right),
    dy: clamp(dy, -box.top, sheet.height - box.bottom),
    scale: 1,
  };
}

export function scaleWithinPage(box: InkBox, corner: InkXY, sheet = WRITING_PAGE): InkTransform {
  const width = Math.max(1, box.right - box.left);
  const height = Math.max(1, box.bottom - box.top);
  const wanted =
    ((corner.x - box.left) * width + (corner.y - box.top) * height) /
    (width * width + height * height);
  const largest = Math.min((sheet.width - box.left) / width, (sheet.height - box.top) / height, 6);
  const smallest = Math.min(1, Math.max(0.2, 16 / Math.max(width, height)));
  return { dx: 0, dy: 0, scale: Math.max(smallest, Math.min(Math.max(1, largest), wanted)) };
}

/** Near an edge, step back towards the middle so a copy never hides the original. */
export function copyOffset(box: InkBox, sheet = WRITING_PAGE, step = 28): InkTransform {
  return {
    dx: box.right + step <= sheet.width ? step : -Math.min(step, box.left),
    dy: box.bottom + step <= sheet.height ? step : -Math.min(step, box.top),
    scale: 1,
  };
}

export function transformInk(stroke: InkStroke, box: InkBox, { dx, dy, scale }: InkTransform) {
  return {
    ...stroke,
    width: stroke.width * scale,
    points: stroke.points.map((point) => ({
      ...point,
      x: box.left + (point.x - box.left) * scale + dx,
      y: box.top + (point.y - box.top) * scale + dy,
    })),
  };
}

function simplify(points: InkXY[], tolerance: number): InkXY[] {
  if (points.length < 3) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let index = 0;
  let farthest = tolerance;
  for (let i = 1; i < points.length - 1; i++) {
    const away = segmentDistance(points[i], first, last);
    if (away > farthest) {
      farthest = away;
      index = i;
    }
  }
  return index
    ? [
        ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
        ...simplify(points.slice(index), tolerance),
      ]
    : [first, last];
}

/** Snap nearly level or upright lines, as when drawing axes or fraction bars. */
export function straightLine(from: InkXY, to: InkXY): InkXY[] {
  const angle = Math.abs(Math.atan2(to.y - from.y, to.x - from.x));
  const near = (target: number) => Math.abs(angle - target) < 0.07;
  if (near(0) || near(Math.PI)) return [from, { x: to.x, y: from.y }];
  if (near(Math.PI / 2)) return [from, { x: from.x, y: to.y }];
  return [from, to];
}

export type InkShape = { kind: 'line' | 'ellipse' | 'polygon'; points: InkPoint[] };

/** Tidy a held stroke into a line, ellipse, triangle or quadrilateral, or leave it alone. */
export function recognizeInkShape(points: InkPoint[]): InkShape | null {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const shape = (kind: InkShape['kind'], corners: InkXY[]): InkShape => ({
    kind,
    points: corners.map(({ x, y }) => ({ x, y, pressure: 0.5 })),
  });
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  if (length < 24) return null;
  const span = Math.hypot(last.x - first.x, last.y - first.y);
  const bend = Math.max(...points.map((point) => segmentDistance(point, first, last)));
  if (span > length * 0.85 && bend < span * 0.09) return shape('line', straightLine(first, last));
  if (span > length * 0.2) return null;

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const rx = (right - left) / 2;
  const ry = (bottom - top) / 2;
  if (rx < 6 || ry < 6) return null;
  const cx = left + rx;
  const cy = top + ry;
  // Measure ellipses first: a coarse polygon also fits a round stroke.
  const errors = points.map((point) =>
    Math.abs(Math.hypot((point.x - cx) / rx, (point.y - cy) / ry) - 1),
  );
  if (errors.reduce((sum, error) => sum + error, 0) / errors.length < 0.075)
    return shape(
      'ellipse',
      Array.from({ length: 73 }, (_, i) => {
        const angle = (i / 72) * Math.PI * 2;
        return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
      }),
    );
  // Start from the farthest point, which is a real corner even if the pen began mid-edge.
  let start = 0;
  points.forEach((point, i) => {
    if (
      Math.hypot(point.x - cx, point.y - cy) >
      Math.hypot(points[start].x - cx, points[start].y - cy)
    )
      start = i;
  });
  const loop = [...points.slice(start), ...points.slice(0, start), points[start]];
  const opposite = loop.reduce(
    (best, point, i) =>
      Math.hypot(point.x - loop[0].x, point.y - loop[0].y) >
      Math.hypot(loop[best].x - loop[0].x, loop[best].y - loop[0].y)
        ? i
        : best,
    0,
  );
  const tolerance = Math.hypot(rx, ry) * 0.2;
  const corners = [
    ...simplify(loop.slice(0, opposite + 1), tolerance).slice(0, -1),
    ...simplify(loop.slice(opposite), tolerance).slice(0, -1),
  ];
  if (corners.length !== 3 && corners.length !== 4) return null;
  const level = corners.every((corner, i) => {
    const next = corners[(i + 1) % corners.length];
    const dx = Math.abs(next.x - corner.x);
    const dy = Math.abs(next.y - corner.y);
    return Math.min(dx, dy) < Math.max(dx, dy) * 0.2;
  });
  if (corners.length === 4 && level)
    return shape('polygon', [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
      { x: left, y: top },
    ]);
  return shape('polygon', [...corners, corners[0]]);
}
