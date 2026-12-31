// Both Word and the reader lay out one logical question in page-sized pieces.
// A note page or an ordinary paragraph must never be inside a question outline.
export function questionFragments(rows: { choice?: string; page: number }[]) {
  const fragments: { id: string; first: number; last: number; continued: boolean }[] = [];
  for (const [i, { choice, page }] of rows.entries()) {
    if (!choice) continue;
    const previous = rows[i - 1];
    if (previous?.choice === choice && previous.page === page) fragments.at(-1)!.last = i;
    else fragments.push({ id: choice, first: i, last: i, continued: previous?.choice === choice });
  }
  return fragments;
}

type Rect = { left: number; right: number; top: number; bottom: number };

// The empty paragraph marking the end of a question is usable space, not
// the end of the page. Include the whole adjacent frame (e.g. tall tables).
export function questionEdges(
  rows: { page: number; choice?: string; empty: boolean; rect: Rect; bounds: Rect }[],
  first: number,
  last: number,
) {
  const { page, bounds } = rows[first];
  function edge(index: number, step: -1 | 1) {
    while (rows[index]?.page === page && rows[index].empty) index += step;
    if (rows[index]?.page !== page) return step < 0 ? bounds.top : bounds.bottom;
    const { choice, rect } = rows[index];
    const side = step < 0 ? 'bottom' : 'top';
    let limit = rect[side];
    if (choice) {
      index += step;
      while (rows[index]?.page === page && rows[index].choice === choice) {
        const value = rows[index].rect[side];
        limit = step < 0 ? Math.max(limit, value) : Math.min(limit, value);
        index += step;
      }
    }
    return limit;
  }
  return { above: edge(first - 1, -1), below: edge(last + 1, 1) };
}

export function questionBounds(
  page: Rect,
  scale: number,
  parts: Rect[],
  above: number,
  below: number,
  insets?: { left: number; right: number; bodyFollows?: boolean },
) {
  // Leave room on the left for the option letters. Borders use existing white
  // space only, so they do not move text or change the DOCX pagination.
  const left = Math.max(
    page.left + 4,
    Math.min(...parts.map((p) => p.left)) - (insets?.left ?? 56) * scale,
  );
  const right = Math.min(
    page.right - 4,
    Math.max(...parts.map((p) => p.right)) + (insets?.right ?? 56) * scale,
  );
  const top = Math.min(...parts.map((p) => p.top));
  const bottom = Math.max(...parts.map((p) => p.bottom));
  // Fractional zoom can round a 54px gap just below the threshold.
  const headroom = (space: number) =>
    insets && space >= 54 * scale - 0.01
      ? 46 * scale
      : Math.min(14 * scale, Math.max(0, space * 0.65));
  const y = Math.max(page.top + 2, top - headroom(top - above));
  // Do not spend the same gap twice. Reserve the following frame's heading
  // before adding bottom padding, including at the full-size heading threshold.
  const gap = below - bottom;
  // Ordinary prose needs no heading. Keep a small clearance above the
  // following line instead of squeezing the border against the last option.
  const padding = insets?.bodyFollows
    ? gap - scale
    : insets
      ? (gap - headroom(gap)) * 0.65
      : gap * 0.3;
  const end = Math.min(
    page.bottom - 2,
    bottom + Math.min((insets ? 14 : 6) * scale, Math.max(0, padding)),
  );
  return {
    left,
    top: y,
    width: right - left,
    height: end - y,
    tight: top - y < (insets ? 42 : 7) * scale,
  };
}
