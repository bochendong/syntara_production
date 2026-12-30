type Paper = { width: number; height: number; multiPage?: boolean };

export const pageGap = 20;

// The scroller reserves 12px on each side. Measure in paper coordinates so
// the gutter scales with the pages, including at fractional pinch zooms.
export function readingView(
  paper: Paper,
  zoom: number,
  viewport: { width: number; height: number },
) {
  const width = viewport.width - 24;
  if (width <= 0) return { scale: zoom > 0 ? zoom : 1, capacity: 1 };
  if (paper.multiPage && zoom === -2) {
    const scale = Math.min(
      1,
      width / (2 * paper.width + pageGap),
      (viewport.height - 44) / paper.height,
    );
    return { scale: Math.max(0.1, scale), capacity: 2 };
  }
  if (zoom <= 0) {
    const height = zoom === -1 ? (viewport.height - 42) / paper.height : Infinity;
    return { scale: Math.max(0.3, Math.min(1, width / paper.width, height)), capacity: 1 };
  }
  const across = Math.floor((width / zoom + pageGap) / (paper.width + pageGap));
  return { scale: zoom, capacity: paper.multiPage ? Math.max(1, across) : 1 };
}

// A tall editor is one live control. Continue it down the same column,
// then start the next independent sheet on a fresh row in reading order.
export function readingGrid(paper: Paper, sheets: readonly { part: number }[], capacity: number) {
  let row = 0,
    column = 0,
    columns = 1;
  const cells = sheets.map(({ part }, i) => {
    if (part) row++;
    else if (i && (sheets[i - 1].part || column + 1 >= capacity)) {
      row++;
      column = 0;
    } else if (i) column++;
    columns = Math.max(columns, column + 1);
    return {
      row,
      column,
      top: row * (paper.height + pageGap),
      left: column * (paper.width + pageGap),
    };
  });
  return {
    cells,
    columns,
    rows: cells.map((cell) => cell.row),
    width: columns * (paper.width + pageGap) - pageGap,
    height: (row + 1) * (paper.height + pageGap) - pageGap,
  };
}
