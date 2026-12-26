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
export function questionBounds(
  page: Rect,
  scale: number,
  parts: Rect[],
  above: number,
  below: number,
) {
  // Leave room on the left for the option letters. Borders use existing white
  // space only, so they do not move text or change the DOCX pagination.
  const left = Math.max(page.left + 4, Math.min(...parts.map((p) => p.left)) - 56 * scale);
  const right = Math.min(page.right - 4, Math.max(...parts.map((p) => p.right)) + 56 * scale);
  const top = Math.min(...parts.map((p) => p.top));
  const bottom = Math.max(...parts.map((p) => p.bottom));
  const y = Math.max(page.top + 2, top - Math.min(14 * scale, Math.max(0, (top - above) * 0.65)));
  const end = Math.min(
    page.bottom - 2,
    bottom + Math.min(6 * scale, Math.max(0, (below - bottom) * 0.3)),
  );
  return { left, top: y, width: right - left, height: end - y, tight: top - y < 7 * scale };
}
