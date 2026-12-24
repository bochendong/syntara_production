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

// Shared geometry for thumbnails, the unzoomed page and Word vector export.
export function paperPattern(paper: WordPaper, width: number, height: number) {
  const lines: [number, number, number, number][] = [];
  // Keep the original templates' spacing so saved pen strokes still line up.
  // The references have a 16 pt grid and a slightly wider three-column ruling.
  const columns = paper === 'columns';
  const graph = paper === 'graph';
  const ruled = paper === 'ruled';
  const cornell = paper === 'cornell';
  const dots = paper === 'dots';
  const step = columns ? 70 / 3 : graph || ruled ? 64 / 3 : paper === 'grid' || dots ? 22 : 32;
  const edge = Math.round(width * 0.055);
  const left = cornell ? Math.round(width * 0.3) : edge;
  const bottom = cornell ? Math.round(height * 0.8) : height - edge;
  const top = cornell || paper === 'lined' ? Math.round(height * 0.1) : edge;
  if (graph || ruled || columns) {
    const start = graph ? step : height / 16;
    const end = graph ? height : height * 0.975;
    const margin = width * 0.05;
    const gutter = width / 60;
    const column = (width - 2 * (margin + gutter)) / 3;
    for (let y = start; y < end; y += step) {
      const row = Math.round(y);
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
