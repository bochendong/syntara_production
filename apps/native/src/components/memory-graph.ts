import type {
  MemoryDiagramCell,
  MemoryPosition,
  ProblemMemoryDiagram,
} from '../../../../lib/problem-bank/memory-diagram';
export type Point = MemoryPosition;
export type Placement = Record<string, Point>;
export type Shape = 'variable' | 'list' | 'scalar';
export type GraphFrame = { name: string; index: number; y: number; h: number };
type Size = { w: number; h: number; kind?: Shape; parent?: GraphFrame };
export type GraphNode = Point & Size & { key: string; index: number; kind: Shape };
export const pageWidth = 600;
// The paper has room for a third object column. Keep the same unit system
// for authored positions, reference cells and dragging in both editors.
export const paperWidth = 765;
// A wide sheet trades vertical padding for another column of objects.
export const widePaperWidth = 980;
export const split = 190;
const top = 36,
  columnTop = 40,
  margin = 10,
  frameX = 11,
  frameW = 168,
  title = 32;
const variableX = 26,
  listX = 207,
  scalarX = 421;
// Decide from the exercise, not the live drag or the viewport. Saved positions
// must use the same grid when switching between the page and the dialog.
export function needsWidePaper(diagram: ProblemMemoryDiagram) {
  const collections = diagram.objects.filter((o) => Array.isArray(o.value)).length;
  return (
    (diagram.frames?.length ?? 1) >= 5 ||
    diagram.variables.length >= 12 ||
    collections >= 5 ||
    diagram.objects.length - collections > (collections ? 14 : 21)
  );
}
export const head = 60;
export const row = 74;
export function box(kind: Shape, n = 1, dense = false) {
  if (kind === 'variable') return { w: 138, h: dense ? 30 : 46 };
  if (kind === 'scalar') return { w: 156, h: 90 };
  const cellsPerRow = dense ? 5 : 4;
  return {
    w: Math.max(156, (dense ? 28 : 44) + Math.min(cellsPerRow, n) * (dense ? 50 : 46)),
    h: n ? (dense ? 44 : head) + Math.ceil(n / cellsPerRow) * (dense ? 62 : row) : 76,
  };
}
export function textOf(cell: MemoryDiagramCell, values: Record<string, string>) {
  return typeof cell === 'string' ? cell : (values[cell.blankId] ?? '');
}
const columnHeight = (count: number, h: number, gap: number) =>
  count * h + Math.max(0, count - 1) * gap;

// Measure the page from its contents, never from the live drag coordinates.
// This keeps the page and every other node still when dragging against a boundary.
export function memoryGraph(
  diagram: ProblemMemoryDiagram,
  _values: Record<string, string>,
  moved: Placement = {},
  paper = false,
  sheetHeight = 0,
  dense = paper && needsWidePaper(diagram),
) {
  const width = dense ? widePaperWidth : paper ? paperWidth : pageWidth;
  const frameGap = dense ? 8 : 12;
  const variableGap = dense ? 4 : 6;
  const scalarGap = dense ? 8 : 14;
  const listGap = dense ? 10 : 18;
  const size = (kind: Shape, n?: number) => box(kind, n, dense);
  const names = diagram.frames?.length ? diagram.frames : ['__main__'];
  const counts = names.map(() => 0);
  for (const v of diagram.variables) counts[v.frame ?? 0]++;
  const variableH = size('variable').h;
  const heights = counts.map((count) =>
    Math.max(
      dense ? 72 : paper ? (count ? 123 : 72) : 128,
      title + (dense ? 12 : 16) + columnHeight(count, variableH, variableGap),
    ),
  );
  const stackH = heights.reduce((sum, h) => sum + h, 0) + (names.length - 1) * frameGap;
  const lists = diagram.objects.flatMap((o) =>
    Array.isArray(o.value) ? [size('list', o.value.length)] : [],
  );
  const scalarCount = diagram.objects.length - lists.length;
  const scalar = size('scalar');
  const paired = scalarCount === lists.length;
  const rows = lists.map(({ h }) => (paired ? Math.max(h, scalar.h) : h));
  const listH = rows.reduce((sum, h) => sum + h, 0) + Math.max(0, rows.length - 1) * listGap;
  // Use spare horizontal space before making every ID on a dense page smaller.
  // Expanded canvases have no fixed sheet height. Keep a paper-sized row
  // budget there too, so opening a large diagram doesn't make one long strip.
  const rowBudget = sheetHeight || paperWidth;
  const scalarRows = Math.max(
    1,
    Math.floor((rowBudget - columnTop - 2 * margin + scalarGap) / (scalar.h + scalarGap)),
  );
  const listWidth = Math.max(0, ...lists.map((l) => l.w));
  const room = width - split - 2 * margin - listWidth;
  // Share the gutters with wide lists before dropping an entire scalar column.
  const minGap = 6;
  const capacity = Math.floor((room + (listWidth ? 0 : minGap)) / (scalar.w + minGap));
  const columns =
    paper && !paired ? Math.max(1, Math.min(Math.ceil(scalarCount / scalarRows), capacity)) : 1;
  const gutters = listWidth ? columns : columns - 1;
  const gap =
    columns > 1
      ? Math.min(scalarGap, Math.floor((room - columns * scalar.w) / gutters))
      : scalarGap;
  const scalarH = columnHeight(Math.ceil(scalarCount / columns), scalar.h, gap);
  // A free-form layout can use space above or beside a collection. Only reserve
  // full columns until the positions are committed, or when auto-arranging.
  const arranged = diagram.objects.every((o) => o.position);
  const bounds = diagram.objects.map(
    (o) =>
      (o.position?.y ?? 0) +
      (Array.isArray(o.value) ? size('list', o.value.length) : size('scalar')).h +
      margin,
  );
  const height = Math.max(
    paper ? Math.max(410, sheetHeight) : 358,
    top + 24 + stackH,
    ...bounds,
    arranged ? 0 : columnTop + 2 * margin + Math.max(listH, scalarH),
  );
  let bottom = height - 12;
  const frames: GraphFrame[] = names.map((name, index) => {
    const h = heights[index];
    const y = bottom - h;
    bottom = y - frameGap;
    return { name, index, y, h };
  });
  const nextVariable = frames.map(
    ({ index, y, h }) =>
      y + title + (h - title - columnHeight(counts[index], variableH, variableGap)) / 2,
  );
  const nodes: GraphNode[] = [];
  function place(
    kind: Shape,
    index: number,
    fallback: Point,
    position?: Point,
    n?: number,
    parent?: GraphFrame,
  ) {
    const key = (kind === 'variable' ? 'v' : 'o') + index;
    const node: GraphNode = {
      key,
      index,
      kind,
      ...size(kind, n),
      ...fallback,
      ...(parent ? { parent } : {}),
    };
    if (position) Object.assign(node, constrain(position, node, width, height));
    nodes.push(node);
  }
  diagram.variables.forEach((v, i) => {
    const frame = v.frame ?? 0;
    place(
      'variable',
      i,
      { x: variableX, y: nextVariable[frame] },
      v.position,
      undefined,
      frames[frame],
    );
    nextVariable[frame] += variableH + variableGap;
  });
  // A resized frame can put a saved position on top of an automatic row. Resolve
  // that on the underlying diagram, before applying the user's live drag.
  for (const frame of frames) {
    const locals = nodes.filter((n) => n.parent === frame).sort((a, b) => a.y - b.y);
    if (!locals.some((node, i) => i > 0 && node.y < locals[i - 1].y + variableH)) continue;
    const step = variableH + variableGap;
    let y = frame.y + title + 6;
    for (const [i, node] of locals.entries()) {
      const last = frame.y + frame.h - 6 - variableH - (locals.length - i - 1) * step;
      node.y = Math.max(y, Math.min(last, node.y));
      y = node.y + step;
    }
  }
  // A fourth cell needs both columns to use the available outer margins.
  const wide = scalarCount > 0 && lists.some(({ w }) => listX + w > scalarX);
  const left = columns > 1 ? split + margin : paper ? split + 64 : wide ? split + margin : listX;
  const right =
    columns > 1
      ? width - margin - columnHeight(columns, scalar.w, gap)
      : paper
        ? width - 68 - scalar.w
        : wide
          ? width - margin - scalar.w
          : scalarX;
  let ly = (height + columnTop - listH) / 2;
  const centers = rows.map((h) => {
    const center = ly + h / 2;
    ly += h + listGap;
    return center;
  });
  let listIndex = 0,
    scalarIndex = 0;
  diagram.objects.forEach((o, i) => {
    if (Array.isArray(o.value)) {
      const y = centers[listIndex] - lists[listIndex].h / 2;
      place(
        'list',
        i,
        { x: dense ? left + (listWidth - lists[listIndex].w) / 2 : left, y },
        o.position,
        o.value.length,
      );
      listIndex++;
    } else {
      const y = paired
        ? centers[scalarIndex] - scalar.h / 2
        : (height + columnTop - scalarH) / 2 + Math.floor(scalarIndex / columns) * (scalar.h + gap);
      place('scalar', i, { x: right + (scalarIndex % columns) * (scalar.w + gap), y }, o.position);
      scalarIndex++;
    }
  });
  for (const n of nodes) {
    if (moved[n.key]) Object.assign(n, constrain(moved[n.key], n, width, height));
  }
  return { nodes, frames, width, height };
}
export function placementOf(nodes: GraphNode[]): Placement {
  return Object.fromEntries(nodes.map(({ key, x, y }) => [key, { x, y }]));
}

function constrain(p: Point, size: Size, width: number, height: number): Point {
  const { w, h, parent } = size;
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
  if (
    size.kind === 'variable' ||
    (!size.kind && w === box('variable').w && h === box('variable').h)
  ) {
    const minY = (parent?.y ?? top + 12) + title + 6;
    const maxY = (parent ? parent.y + parent.h : height - 12) - h - 6;
    return { x: clamp(p.x, frameX + 6, frameX + frameW - w - 6), y: clamp(p.y, minY, maxY) };
  }
  return {
    x: clamp(p.x, split + margin, width - w - margin),
    y: clamp(p.y, top, height - h - margin),
  };
}

export function snapped(p: Point, size: Size, width: number, height: number): Point {
  const snap = (n: number) => Math.min(10000, Math.round(n / 4) * 4);
  return constrain({ x: snap(p.x), y: snap(p.y) }, size, width, height);
}

// The stack grows upwards. In the gap between two frames, choose the closest
// edge instead of always adding the variable to the most recent call.
export function dropFrame(frames: GraphFrame[], y: number) {
  const distance = (f: GraphFrame) => Math.max(f.y - y, y - f.y - f.h, 0);
  return frames.reduce((best, f) => (distance(f) < distance(best) ? f : best));
}

const clearance = 6;
function unoccupied(nodes: GraphNode[], size: Size, x: number, y: number) {
  return !nodes.some(
    (n) =>
      n.kind !== 'variable' &&
      n.x + n.w + clearance > x &&
      x + size.w + clearance > n.x &&
      n.y + n.h + clearance > y &&
      y + size.h + clearance > n.y,
  );
}

// Keep the centre of each list on the same axis as it gains cells. Reserve
// the maximum single-row width, so dropping scalars first works just as well.
export function paletteDrop(
  nodes: GraphNode[],
  kind: 'list' | 'scalar',
  size: Size,
  desired: Point,
  width: number,
  height: number,
) {
  const dense = width === widePaperWidth;
  const list = box('list', dense ? 5 : 4, dense);
  const scalar = box('scalar');
  const room = width - split - 2 * margin - list.w;
  const columns = Math.max(1, Math.floor(room / (scalar.w + clearance)));
  const gap = Math.min(dense ? 8 : 14, Math.floor((room - columns * scalar.w) / columns));
  const lane = kind === 'list' ? list : scalar;
  const pitch = lane.h + (kind === 'list' ? (dense ? 10 : 18) : gap);
  const rows = Math.max(1, Math.floor((height - top - margin - lane.h) / pitch) + 1);
  const y0 = Math.max(top, Math.floor((height + top - margin - lane.h - (rows - 1) * pitch) / 2));
  const x0 =
    kind === 'list'
      ? split + margin + (list.w - size.w) / 2
      : width - margin - columnHeight(columns, scalar.w, gap);
  let best = Infinity;
  let result: Point | undefined;
  let firstFree: Point | undefined;
  // Honour an explicit empty target. For repeated drops on an occupied
  // slot, fill holes in reading order so the IDs stay easy to scan.
  for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
    const y = y0 + rowIndex * pitch;
    if (y + size.h > height - margin) break;
    for (let c = 0; c < (kind === 'list' ? 1 : columns); c++) {
      const x = x0 + c * (scalar.w + gap);
      const score = (x - desired.x) ** 2 + (y - desired.y) ** 2;
      if (score >= best && firstFree) continue;
      const slot = unoccupied(nodes, size, x, y) ? { x, y } : undefined;
      firstFree ??= slot;
      if (score < best) {
        best = score;
        result = slot;
      }
    }
  }
  return result ?? firstFree ?? objectDrop(nodes, size, desired, width, height);
}

// Align nearby edges and centres for a manual move. Further away, leave
// the pointer in control. Search this sheet before allowing vertical growth.
export function objectDrop(
  nodes: GraphNode[],
  size: Size,
  p: Point,
  width = pageWidth,
  height = Infinity,
  align = true,
) {
  const others = nodes.filter((n) => n.kind !== 'variable');
  const gap = clearance;
  const xs = [split + margin, width - size.w - margin];
  const ys = [top];
  const alignsX: number[] = [],
    alignsY: number[] = [];
  for (const n of others) {
    xs.push(n.x + n.w + gap, n.x - size.w - gap);
    ys.push(n.y + n.h + gap, n.y - size.h - gap);
    alignsX.push(n.x + (n.w - size.w) / 2, n.x, n.x + n.w - size.w);
    alignsY.push(n.y, n.y + (n.h - size.h) / 2, n.y + n.h - size.h);
  }
  const magnet = (v: number, guides: number[]) => {
    let best = 13,
      aligned = v;
    for (const target of guides) {
      const distance = Math.abs(target - v);
      if (distance < best) {
        aligned = target;
        best = distance;
      }
    }
    return aligned;
  };
  const px = align ? magnet(p.x, alignsX) : p.x,
    py = align ? magnet(p.y, alignsY) : p.y;
  xs.unshift(px, p.x);
  ys.unshift(py, p.y);
  if (Number.isFinite(height)) ys.push(height - margin - size.h);
  let result: Point | undefined;
  let best = Infinity;
  for (const x of xs)
    for (const y of ys) {
      if (x < split + margin || x + size.w > width - margin || y < top || y > 10000) continue;
      const distance = (x - px) ** 2 + (y - py) ** 2 + (y + size.h > height - margin ? 1e9 : 0);
      if (distance >= best || !unoccupied(others, size, x, y)) continue;
      result = { x, y };
      best = distance;
    }
  return result ?? p;
}

// Passing a frame also lets callers add the first variable to an empty frame.
export function vacantSpot(
  nodes: GraphNode[],
  kind: Shape,
  parent?: GraphFrame,
  dense = false,
): Point {
  const { w, h } = box(kind, 1, dense);
  const variable = kind === 'variable';
  const frame = parent ?? nodes.find((n) => n.parent?.index === 0)?.parent;
  const firstY = variable ? (frame?.y ?? top + 12) + title + 10 : top + margin;
  const lastY = variable && frame ? frame.y + frame.h - h - 6 : 10000;
  const xs = variable
    ? [variableX]
    : [kind === 'list' ? listX : scalarX, split + margin, pageWidth - margin - w];
  const gap = variable ? 8 : 14;
  const neighbors = nodes.filter((n) => (n.kind === 'variable') === variable);
  const ys = [firstY, ...neighbors.map((n) => n.y + n.h + gap)].sort((a, b) => a - b);
  for (const y of ys) {
    if (y < firstY || y > lastY) continue;
    for (const x of xs) {
      if (
        neighbors.every(
          (n) =>
            x >= n.x + n.w + gap ||
            x + w + gap <= n.x ||
            y >= n.y + n.h + gap ||
            y + h + gap <= n.y,
        )
      )
        return { x, y };
    }
  }
  return { x: xs[0], y: lastY };
}
