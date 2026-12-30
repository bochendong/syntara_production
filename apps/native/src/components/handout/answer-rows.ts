// SuperDoc paints row sizes in unscaled CSS pixels. Word stores them in
// twentieths of a point (15 per CSS pixel), independent of reader zoom.
export function wordRowHeights(root: HTMLElement, count: number) {
  const rows: number[] = [];
  for (const cell of root.querySelectorAll<HTMLElement>('.ts-tchrome-cell[data-sd-cell-id]')) {
    const match = /\.r(\d+)\.c0$/.exec(cell.dataset.sdCellId ?? '');
    if (!match) continue;
    const index = Number(match[1]);
    const height = Math.round(parseFloat(cell.style.height) * 15);
    if (!height) continue;
    // Continuations repeat the header, but split body rows into fragments.
    rows[index] = index ? (rows[index] ?? 0) + height : height;
  }
  return rows.length === count && rows.filter(Boolean).length === count ? rows : undefined;
}

export function tallestRows(views: number[][]) {
  return views[0]?.map((_, i) => Math.max(...views.map((rows) => rows[i])));
}

// Measure the fixed reviews first. Apply their minima when creating the
// editable file, never replace a live draft or touch its selection/undo.
export function reviewRowMinima(root: HTMLElement, count: number, signal: AbortSignal) {
  const entry = root.closest('.hl-entry');
  if (!entry?.querySelector('.word-review-table')) return;
  const views = Array.from(entry.querySelectorAll<HTMLElement>('.word-review-table'));
  return new Promise<number[] | undefined>((resolve) => {
    const observer = new MutationObserver(() => measure());
    // A missing or damaged historical file must not block answering.
    const timeout = window.setTimeout(() => measure(true), 3000);
    const cancel = () => finish(undefined);
    function finish(rows: number[] | undefined) {
      observer.disconnect();
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      resolve(rows);
    }
    function measure(force = false) {
      const rows: number[][] = [];
      for (const view of views) {
        if (!view.isConnected || view.querySelector('[role="alert"]')) continue;
        const heights = wordRowHeights(view, count);
        if (heights) rows.push(heights);
        else if (!force) return;
      }
      finish(tallestRows(rows));
    }
    signal.addEventListener('abort', cancel);
    observer.observe(entry, { childList: true, subtree: true });
    measure();
  });
}

// After opening, the draft can grow or shrink with typing. Refresh only
// the read-only copies, and only when the actual Word row sizes change.
export function followDraftRows(
  root: HTMLElement,
  count: number,
  resize: (rows: number[]) => void,
) {
  const draft = root.closest('.hl-entry')?.querySelector<HTMLElement>('.hl-draft');
  if (!draft) return;
  let previous: number[] | undefined;
  let frame = 0;
  const measure = () => {
    frame = 0;
    const rows = wordRowHeights(draft, count);
    if (!rows || rows.every((h, i) => previous?.[i] === h)) return;
    if (!previous) {
      const current = wordRowHeights(root, count);
      if (!current) return;
      if (rows.every((h, i) => h === current[i])) {
        previous = rows;
        return;
      }
    }
    previous = rows;
    resize(rows);
  };
  const observer = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(measure);
  });
  observer.observe(draft, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style'],
  });
  observer.observe(root, { childList: true, subtree: true });
  measure();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
