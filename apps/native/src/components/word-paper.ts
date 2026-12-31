export const paperLabels = {
  current: '当前模板',
  blank: '完全空白',
  lined: '横线纸',
  columns: '三栏横线',
  ruled: '红边横线',
  graph: '满版方格',
  grid: '方格纸',
  dots: '点阵纸',
  cornell: '康奈尔笔记',
} as const;
export type WordPaper = keyof typeof paperLabels;
export type PaperPage = { page: number; paper: Exclude<WordPaper, 'current'> };
export type PagePosition = 'before' | 'after' | 'end';

export function insertionIndex(position: PagePosition, page: number, count: number) {
  if (position === 'end') return count;
  if (!Number.isInteger(page) || page < 1 || page > count) throw new Error('请先滚动到正文页。');
  return position === 'before' ? page - 1 : page;
}

export function paperPages(anchors: string[], papers: Record<string, WordPaper>) {
  const pages: PaperPage[] = [];
  anchors.forEach((anchor, index) => {
    const paper = papers[anchor];
    if (paper && paper !== 'current') pages.push({ paper, page: index + 1 });
  });
  return pages;
}

export type AnswerGrid = { left: number; right: number; rows: number[] };

// Keep the answer borders fixed. Fit whole cells between consecutive borders,
// then extend the ruling into the margins at the normal pitch.
function gridAxis(anchors: number[], step: number, min: number, max: number) {
  const ticks: number[] = [];
  const first = anchors[0] ?? min + step;
  for (let x = first - step; x >= min; x -= step) ticks.unshift(x);
  ticks.push(first);
  for (const end of anchors.slice(1)) {
    const start = ticks[ticks.length - 1];
    const count = Math.max(1, Math.round((end - start) / step));
    for (let i = 1; i <= count; i++) ticks.push(start + ((end - start) * i) / count);
  }
  for (let x = ticks[ticks.length - 1] + step; x <= max; x += step) ticks.push(x);
  return ticks;
}

// Shared geometry for thumbnails, the unzoomed page and Word vector export.
export function paperPattern(paper: WordPaper, width: number, height: number, frame?: AnswerGrid) {
  const lines: [number, number, number, number][] = [];
  // Keep the original templates' spacing so saved pen strokes still line up.
  // The references have a 16 pt grid and a slightly wider three-column ruling.
  const columns = paper === 'columns';
  const graph = paper === 'graph';
  const ruled = paper === 'ruled';
  const cornell = paper === 'cornell';
  const dots = paper === 'dots';
  let step = columns ? 70 / 3 : graph || ruled ? 64 / 3 : paper === 'grid' || dots ? 22 : 32;
  const edge = Math.round(width * 0.055);
  const left = cornell ? Math.round(width * 0.3) : edge;
  const bottom = cornell ? Math.round(height * 0.8) : height - edge;
  const lined = paper === 'lined';
  const top = cornell || lined ? Math.round(height * 0.1) : edge;
  if (frame && (graph || paper === 'grid' || dots)) {
    const inner = frame.right - frame.left;
    step = inner / Math.round(inner / step);
    const margin = graph ? 0 : edge - step / 2;
    const xs = gridAxis([frame.left, frame.right], step, margin, width - margin);
    const ys = gridAxis(frame.rows, step, margin, height - margin);
    // Each dot is a 0.1px round-capped dash. Center the first and last on
    // the grid intersections and use the fitted step for the SVG dash pitch.
    const inset = dots ? 0.05 : 0;
    const start = graph ? 0 : xs[0] - inset;
    const end = graph ? width : xs[xs.length - 1] + inset;
    for (const y of ys) lines.push([start, y, end, y]);
    if (!dots)
      for (const x of xs) lines.push([x, graph ? 0 : ys[0], x, graph ? height : ys[ys.length - 1]]);
  } else if (lined && frame?.rows.length) {
    // Only adjust row spacing. Keep the paper margins and the original
    // 32px pitch outside the answer frames, independent of their width.
    for (const row of gridAxis(frame.rows, step, top, bottom))
      lines.push([edge, row, width - edge, row]);
  } else if (graph || ruled || columns) {
    const start = graph ? step : height / 16;
    const end = graph ? height : height * 0.975;
    const margin = width * 0.05;
    const gutter = width / 60;
    const column = (width - 2 * (margin + gutter)) / 3;
    const rows = frame?.rows.length ? gridAxis(frame.rows, step, start, end) : [];
    if (!rows.length) {
      for (let y = start; y < end; y += step) rows.push(Math.round(y));
    }
    for (const row of rows) {
      if (columns) {
        for (let i = 0; i < 3; i++) {
          const x = margin + i * (column + gutter);
          lines.push([Math.round(x), row, Math.round(x + column), row]);
        }
      } else lines.push([0, row, width, row]);
    }
    if (graph) {
      for (let x = step; x < width; x += step)
        lines.push([Math.round(x), 0, Math.round(x), height]);
    }
  } else if (paper !== 'blank' && paper !== 'current') {
    const right =
      paper === 'grid' ? edge + step * Math.floor((width - 2 * edge) / step) : width - edge;
    const last = top + step * Math.floor((bottom - top) / step);
    for (let y = top; y <= last; y += step)
      lines.push([cornell && (y === top || y === last) ? edge : left, y, right, y]);
    if (cornell) lines.push([left, top, left, last]);
    if (paper === 'grid') for (let x = edge; x <= right; x += step) lines.push([x, top, x, last]);
  }
  return {
    lines,
    background: paper === 'blank' || paper === 'current' ? 'ffffff' : 'f9f7ea',
    color: dots ? 'b7b5a9' : 'dedccf',
    marginRule: ruled ? { x: Math.round(width * 0.105), color: 'be8c87', width: 1.2 } : undefined,
    weight: dots ? 2.5 : 1,
    step,
    dots,
  };
}
