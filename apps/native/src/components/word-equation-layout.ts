// The nested grid paints borders separately from its paragraphs. The
// paragraphs can live in an outer cell or in a page-level origin layer.
function nestedAt(page: Element, x: number, y: number) {
  let hit: HTMLElement | undefined;
  for (const cell of page.querySelectorAll<HTMLElement>('.ts-table-nested > .ts-tchrome-cell')) {
    const b = cell.getBoundingClientRect();
    if (x >= b.left && x < b.right && y >= b.top && y < b.bottom && (!hit || hit.contains(cell)))
      hit = cell;
  }
  return hit;
}

export function equationCell(node: Element | null | undefined) {
  const direct = node?.closest<HTMLElement>('.ts-tchrome-cell,td');
  const page = node?.closest('.ts-page');
  if (!page || !node || !page.querySelector('.ts-table-nested')) return direct;
  const line = node.closest('.ts-para') ?? node;
  const r = line.getBoundingClientRect();
  return (
    nestedAt(page, r.left + Math.min(2, r.width / 2), r.top + Math.min(3, r.height / 2)) ?? direct
  );
}

// A vertical merge can leave an empty paragraph at each subsequent row
// boundary. Keep real blank lines inside the first cell editable.
function isMergeSpacer(cell: HTMLElement, para: Element) {
  if (!para.querySelector('.superdoc-empty-run')) return false;
  const b = cell.getBoundingClientRect(),
    r = para.getBoundingClientRect();
  if (r.top - b.top < r.height * 0.6) return false;
  return [...(cell.parentElement?.children ?? [])].some((sibling) => {
    if (!sibling.matches('.ts-tchrome-cell')) return false;
    const edge = sibling.getBoundingClientRect().top;
    return (
      edge > b.top + 1 &&
      edge < b.bottom - 1 &&
      Math.abs(r.top - edge) < Math.max(2, r.height * 0.15)
    );
  });
}

function nearestParagraph(cell: HTMLElement, y: number) {
  const page = cell.closest('.ts-page');
  if (!page) return;
  const b = cell.getBoundingClientRect();
  let match: HTMLElement | undefined;
  let distance = Infinity;
  for (const para of page.querySelectorAll<HTMLElement>('.ts-para[data-block-id]')) {
    const r = para.getBoundingClientRect();
    if (r.left < b.left - 1 || r.left >= b.right || r.top < b.top - 1 || r.top >= b.bottom)
      continue;
    const dy = Math.max(0, r.top - y, y - r.bottom);
    if (dy < distance && equationCell(para) === cell && !isMergeSpacer(cell, para)) {
      match = para;
      distance = dy;
    }
  }
  return match;
}

// A split row may paint just its bottom border on the following page.
// Only search other fragments if the clicked fragment has no editable line.
export function nestedParagraphAt(canvas: HTMLElement, x: number, y: number) {
  for (const page of canvas.querySelectorAll<HTMLElement>('.ts-page')) {
    if (!page.querySelector?.('.ts-table-nested')) continue;
    const p = page.getBoundingClientRect();
    if ((y < p.top || y >= p.bottom) && !page.hasAttribute('data-we-continued')) continue;
    const cell = nestedAt(page, x, y);
    if (!cell) continue;
    const match = nearestParagraph(cell, y);
    if (match) return match;
    if (!cell.dataset.sdCellId) return;
    for (const other of canvas.querySelectorAll<HTMLElement>(
      '.ts-table-nested > .ts-tchrome-cell',
    )) {
      if (other === cell || other.dataset.sdCellId !== cell.dataset.sdCellId) continue;
      const owner = nearestParagraph(other, y);
      if (owner) return owner;
    }
  }
}

// When the SDK reports the containing paragraph, recover the nearest
// grapheme edge in the painted inner line. Math runs use OMML offsets.
export function nestedTextOffset(para: HTMLElement, x: number, y: number) {
  const lines = [...para.querySelectorAll<HTMLElement>('.ts-line')];
  const line = lines.find((el) => el.getBoundingClientRect().bottom >= y) ?? lines.at(-1);
  let offset = 0,
    delta = Infinity;
  const consider = (at: number, edge: number) => {
    if (Math.abs(x - edge) < delta) {
      delta = Math.abs(x - edge);
      offset = at;
    }
  };
  for (const run of line?.querySelectorAll<HTMLElement>(':scope > [data-run-id]') ?? []) {
    const start =
      run.dataset.weStart !== undefined
        ? Number(run.dataset.weStart)
        : Number(run.dataset.pmStart) - 1;
    if (!(start >= 0)) continue;
    const b = run.getBoundingClientRect();
    consider(start, b.left);
    if (run.dataset.weLength) {
      consider(start + Number(run.dataset.weLength), b.right);
    } else if (
      run.firstChild instanceof Text &&
      run.childNodes.length === 1 &&
      run.textContent?.trim()
    ) {
      const range = document.createRange();
      range.selectNodeContents(run.firstChild);
      for (const { index, segment } of new Intl.Segmenter().segment(run.firstChild.data)) {
        const end = index + segment.length;
        range.setEnd(run.firstChild, end);
        const right = range.getBoundingClientRect().right;
        consider(start + end, right);
        if (right > x) break;
      }
    }
  }
  return offset;
}

// A vertical merge can paint a second, empty cell shell on another page.
// It has no paragraph of its own. Resolve it by logical cell ID, never by
// choosing the nearest paragraph (which may belong to a neighbour).
export function continuationOwner(canvas: HTMLElement, x: number, y: number) {
  const cells = canvas.querySelectorAll<HTMLElement>('.ts-tchrome-cell[data-sd-cell-id]');
  for (const cell of cells) {
    if (!cell.dataset.sdCellId || cell.querySelector('.ts-para')) continue;
    const r = cell.getBoundingClientRect();
    if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue;
    for (const fragment of cells) {
      if (fragment.dataset.sdCellId !== cell.dataset.sdCellId) continue;
      const paragraph = fragment.querySelector<HTMLElement>('.ts-para[data-block-id]');
      if (paragraph) return paragraph;
    }
  }
}

// SuperDoc places up to two transparent-border paint layers immediately
// after a cell. They are siblings, so neither height nor translate follows
// the cell. Keep the SDK's cached SVG geometry intact during a draft.
function* cellBorders(cell: HTMLElement) {
  if (!cell.matches('.ts-tchrome-cell')) return;
  for (let node = cell.nextElementSibling; node; node = node.nextElementSibling) {
    if (
      !node.matches(
        '[data-superdoc-cell-border-overlay],[data-superdoc-thin-double-border-overlay]',
      )
    )
      break;
    yield node as SVGSVGElement;
  }
}

export function draftHeight(element: HTMLElement, height: number | null) {
  const value = height === null ? '' : height + 'px';
  element.style.setProperty('--we-cell-height', value);
  for (const svg of cellBorders(element)) {
    // Double rules are percentage-based. Single rules have fixed paths
    // in a viewBox. Move the bottom edge and extend just the verticals
    // so the stroke weight and the position of the top edge stay fixed.
    if (svg.hasAttribute('data-superdoc-thin-double-border-overlay')) {
      svg.style.setProperty('--we-cell-height', value);
      continue;
    }
    const base = parseFloat(svg.style.height);
    if (!(base > 0)) continue;
    svg.style.setProperty('--we-border-delta', height === null ? '' : height - base + 'px');
    svg.style.setProperty('--we-border-scale', height === null ? '' : String(height / base));
  }
}

export function draftShift(element: HTMLElement, value: string) {
  element.style.setProperty('--we-row-shift', value);
  for (const svg of cellBorders(element)) svg.style.setProperty('--we-row-shift', value);
}

function draftFlag(element: HTMLElement, flag: string, active: boolean) {
  element.toggleAttribute(flag, active);
  for (const svg of cellBorders(element)) svg.toggleAttribute(flag, active);
}

// Row-end marks are pseudo-elements in the separate text-origin layer.
// Move only the mark, never its row box (which can own nested text).
export function draftRowMarks(page: HTMLElement, boundary: number, scale: number) {
  const marks = [...page.querySelectorAll<HTMLElement>('.ts-table-origins .ts-rowbox')].flatMap(
    (element) => {
      const rect = element.getBoundingClientRect();
      if (rect.bottom < boundary - 1) return [];
      return [{ element, below: rect.top >= boundary - 1 }];
    },
  );
  return (growth: number, jump = 0) => {
    for (const { element, below } of marks) {
      const offset = below ? growth : growth / 2 + jump / scale;
      element.style.setProperty('--we-mark-shift', offset ? offset + 'px' : '');
    }
  };
}

// Work in unzoomed document pixels. Once the two halves of a merge are
// on the same page, use any empty space in the second half before growing
// the neighbouring rows.
export function draftPageFit(
  extra: number,
  remaining: number,
  distance: number,
  rowHeight: number,
  continuation: number,
) {
  const overflow = Math.max(0, extra - remaining);
  const jump = distance && overflow > 1 ? distance : 0;
  const growth = jump ? Math.max(0, extra - continuation) : extra;
  return { jump, growth, space: jump ? rowHeight + growth : overflow };
}

// During a draft SuperDoc still owns the old page boxes. Move a complete
// last row to its table's continuation when it no longer fits. Don't break
// through a vertical span which starts above the row.
function reservePageSpace(
  page: HTMLElement,
  table: HTMLElement,
  moved: HTMLElement[],
  row: HTMLElement[],
  slivers: HTMLElement[],
  cell: HTMLElement,
  scale: number,
) {
  const pages: HTMLElement[] = [page];
  for (let el = page.nextElementSibling; el; el = el.nextElementSibling)
    if (el instanceof HTMLElement && el.matches('.ts-page')) pages.push(el);
  const zoom = page.closest<HTMLElement>('.ts-zoom-box');
  const height = zoom?.getBoundingClientRect().height ?? 0;
  const last = moved.filter((el) => el.parentElement === page).at(-1) ?? table;
  const next = pages[1]?.querySelector<HTMLElement>(':scope > .ts-table');
  const box = page.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(page).getPropertyValue('--wr-bottom')) || 0;
  const remaining = Math.max(
    0,
    (box.bottom - last.getBoundingClientRect().bottom) / scale - margin,
  );
  const tableTop = table.getBoundingClientRect().top;
  const r = row[0]?.getBoundingClientRect();
  const canMove =
    r &&
    next &&
    !moved.length &&
    table.dataset.tableId &&
    table.dataset.tableId === next.dataset.tableId &&
    Math.abs(next.getBoundingClientRect().left - table.getBoundingClientRect().left) < 1 &&
    row.every((el) => Math.abs(el.getBoundingClientRect().top - r.top) < 1);
  const distance = canMove ? next.getBoundingClientRect().top - r.top : 0;
  const rowHeight = distance
    ? Math.max(...row.map((el) => el.getBoundingClientRect().height)) / scale
    : 0;
  const nextMarks =
    distance && next ? draftRowMarks(pages[1], next.getBoundingClientRect().top, scale) : undefined;
  const rule = distance ? getComputedStyle(row[0]).borderTop : '';
  const below = distance
    ? [...pages[1].querySelectorAll<HTMLElement>(':scope > :is(.ts-table,.ts-para)')]
    : [];
  const heights = pages.slice(0, 2).map((p) => p.getBoundingClientRect().height / scale);
  const joins = distance
    ? row.flatMap((el) => {
        const id = el.dataset.sdCellId;
        const continuation =
          id && next?.querySelector<HTMLElement>('[data-sd-cell-id="' + CSS.escape(id) + '"]');
        return continuation ? [{ el, continuation }] : [];
      })
    : [];
  const tail = joins.find((pair) => pair.el === cell)?.continuation;
  const capacity =
    tail && !tail.querySelector('.ts-para') ? tail.getBoundingClientRect().height / scale : 0;
  let previous = 0;
  return (extra: number) => {
    const fit = draftPageFit(extra, remaining, distance, rowHeight, capacity);
    if (previous === extra) return fit;
    const { space } = fit;
    const jump = !!fit.jump;
    previous = extra;
    const offset = jump ? 1 : 0;
    if (distance) {
      page.toggleAttribute('data-we-continued', jump);
      table.style.setProperty('--we-end-rule', jump ? rule : '');
      table.style.setProperty('--we-end-y', jump ? (r.top - tableTop) / scale + 'px' : '');
      for (const el of slivers) draftFlag(el, 'data-we-sliver', jump);
      for (const el of row) draftShift(el, jump ? distance / scale + 'px' : '');
      nextMarks?.(jump ? space : 0);
      for (const el of below) draftShift(el, jump ? space + 'px' : '');
      for (const { el, continuation } of joins) {
        draftFlag(el, 'data-we-join-below', jump);
        draftFlag(continuation, 'data-we-join-above', jump);
      }
    }
    zoom?.style.setProperty('--we-page-height', space ? height + space * scale + 'px' : '');
    pages.forEach((p, i) => {
      if (i < 2)
        p.style.setProperty(
          '--we-page-height',
          space && i === offset ? heights[i] + space + 'px' : '',
        );
      if (i) p.style.setProperty('--we-page-shift', space && i > offset ? space + 'px' : '');
    });
    return fit;
  };
}

// Collect a single vertical cut through a nested row and every enclosing
// table. Border boxes and paragraphs live in separate paint layers. Move
// a paragraph separately only when none of its ancestors already moves.
function nestedCut(
  page: HTMLElement,
  table: HTMLElement,
  boundary: number,
  scale: number,
  prepend = false,
) {
  const grow: { element: HTMLElement; base: number }[] = [];
  const move: HTMLElement[] = [];
  let outer = table;
  let container: HTMLElement | null = table;
  while (container) {
    outer = container;
    grow.push({ element: container, base: container.getBoundingClientRect().height / scale });
    for (const sibling of container.querySelectorAll<HTMLElement>(':scope > .ts-tchrome-cell')) {
      const r = sibling.getBoundingClientRect();
      if (r.top >= boundary - 1 && !(prepend && container !== table && r.top <= boundary + 1))
        move.push(sibling);
      else if (r.bottom >= boundary - 1) grow.push({ element: sibling, base: r.height / scale });
    }
    container = container.parentElement?.closest<HTMLElement>('.ts-table') ?? null;
  }
  for (const item of page.querySelectorAll<HTMLElement>(
    '.ts-table-nested,.ts-para,:scope > .ts-table',
  )) {
    if (
      item.contains(table) ||
      item.getBoundingClientRect().top < boundary - 1 ||
      move.some((el) => el.contains(item))
    )
      continue;
    move.push(item);
  }
  const reserve = reservePageSpace(page, outer, move, [], [], table, scale);
  return {
    grow,
    move,
    apply(extra: number, shrink = 0) {
      reserve(shrink ? 0 : extra);
      for (const { element, base } of grow) {
        const delta = shrink && element.parentElement !== table ? -shrink : extra;
        draftHeight(element, delta ? Math.max(0, base + delta) : null);
      }
      for (const el of move) draftShift(el, extra ? extra + 'px' : '');
    },
  };
}

function nestedLayout(
  page: HTMLElement,
  table: HTMLElement,
  cell: HTMLElement,
  scale: number,
  editor: HTMLElement,
) {
  const box = cell.getBoundingClientRect();
  const here = nestedCut(page, table, box.bottom, scale);
  const next = page.nextElementSibling;
  const id = table.dataset.tableId;
  const continuation =
    id &&
    next?.querySelector<HTMLElement>('.ts-table-nested[data-table-id="' + CSS.escape(id) + '"]');
  const row = here.grow.map((g) => g.element).filter((el) => el.parentElement === table);
  const margin = parseFloat(getComputedStyle(page).getPropertyValue('--wr-bottom')) || 0;
  const remaining = Math.max(
    0,
    (page.getBoundingClientRect().bottom - box.bottom) / scale - margin,
  );
  const ordinary = (extra: number) => {
    here.apply(extra);
    return { jump: 0, growth: extra };
  };
  // Never split an unrelated vertical merge or carry an inner row into a
  // different table. A border-only remnant at the bottom is safe to hide.
  if (
    !(next instanceof HTMLElement) ||
    !continuation ||
    !row.length ||
    Math.abs(continuation.getBoundingClientRect().left - table.getBoundingClientRect().left) > 1 ||
    row.some((el) => Math.abs(el.getBoundingClientRect().top - box.top) > 1) ||
    here.move.some((el) => el.getBoundingClientRect().height > 3 * scale)
  )
    return ordinary;
  const start = continuation.getBoundingClientRect().top;
  const tail = [...continuation.querySelectorAll<HTMLElement>(':scope > .ts-tchrome-cell')].filter(
    (el) => row.some((prev) => prev.dataset.sdCellId === el.dataset.sdCellId),
  );
  if (tail.some((el) => nearestParagraph(el, start))) return ordinary;
  const tailHeight = tail[0]?.getBoundingClientRect().height ?? 0;
  const there = nestedCut(next, continuation, start + tailHeight, scale, true);
  const nextMarks = draftRowMarks(next, start + tailHeight, scale);
  const carry = [
    ...row,
    ...[...page.querySelectorAll<HTMLElement>('.ts-para')].filter((p) => {
      const b = p.getBoundingClientRect();
      if (b.top < box.top - 1 || b.top >= box.bottom - 1) return false;
      const owner = equationCell(p);
      return owner && row.includes(owner);
    }),
  ];
  const distance = start - box.top;
  const trim = (table.getBoundingClientRect().bottom - box.top) / scale;
  const tableTop = table.getBoundingClientRect().top;
  const border = getComputedStyle(row[0]).borderTop;
  return (extra: number) => {
    // The empty prompt is temporary. Once there is ink, a short formula
    // can also push the row onto the next page, even below 36px.
    const empty = editor.closest('.we-surface')?.getAttribute('data-compact') === 'true';
    const jump = !empty && extra > remaining + 1 ? distance : 0;
    const delta = jump ? extra + (box.height - tailHeight) / scale : 0;
    nextMarks(delta);
    if (jump) {
      here.apply(extra, trim);
      there.apply(delta);
    } else {
      there.apply(0);
      here.apply(extra);
    }
    page.toggleAttribute('data-we-continued', !!jump);
    table.style.setProperty('--we-end-rule', jump ? border : '');
    table.style.setProperty('--we-end-y', jump ? (box.top - tableTop) / scale + 'px' : '');
    for (const part of [...here.move, ...tail]) draftFlag(part, 'data-we-sliver', !!jump);
    for (const el of carry) draftShift(el, jump ? jump / scale + 'px' : '');
    return { jump, growth: extra };
  };
}

// Match the 2px allowance in equationSpacing in unzoomed document units.
export function draftLeading(height: number, requiredTwips: number, scale: number) {
  const required = (requiredTwips / 15) * scale;
  return required > height + 2 * scale ? required : height;
}

// A zoomed-out line can have generous margins but still be shorter
// than the default editor. Leave 1px on each side of the frame.
export function needsCompactFrame(
  row: Pick<DOMRect, 'top' | 'height'>,
  cell: Pick<DOMRect, 'top' | 'bottom'>,
  minHeight: number,
) {
  const center = row.top + row.height / 2;
  const room = Math.min(center - cell.top, cell.bottom - center);
  return row.top - cell.top < 4 || room < minHeight / 2 + 1;
}

// The frame straddles the line, while taller structures grow downwards.
export function draftFrameTop(
  row: Pick<DOMRect, 'top' | 'height'>,
  height: number,
  requiredTwips: number,
  scale: number,
  cellTop?: number,
) {
  const leading = draftLeading(row.height, requiredTwips, scale);
  const y = row.top + Math.max(-8, (leading - height) / 2);
  return cellTop === undefined ? y : Math.max(cellTop + 1, y);
}

export function equationOptionsPosition(
  view: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>,
  arrow: Pick<DOMRect, 'right' | 'top' | 'bottom'>,
  menu: Pick<DOMRect, 'width' | 'height'>,
) {
  const below = view.bottom - arrow.bottom;
  return {
    x: Math.max(view.left + 6, Math.min(arrow.right - menu.width, view.right - menu.width - 6)),
    above: below < menu.height + 5 && arrow.top - view.top > below,
  };
}

// The answer's text margin is fixed. Reserve the grip on the equation side
// of the insertion point, including when reopening a saved inline equation.
export function answerFramePosition(
  box: Pick<DOMRect, 'left' | 'right'>,
  line: Pick<DOMRect, 'left'>,
  x: number,
  hasPrefix: boolean,
  width: number,
) {
  const start = Math.max(box.left + 12, line.left);
  const left = Math.max(box.left + 12, x + (hasPrefix ? 12 : -7));
  const wrap = hasPrefix && left + width + 16 > box.right;
  return { left: wrap ? start : left, wrap };
}

// The document is immutable while a draft is open. Reserve space only on
// the painted page and restore all temporary styles before the next paint.
export function previewEquation(
  canvas: HTMLElement,
  editor: HTMLElement,
  anchor: {
    x: number;
    y: number;
    printed?: Element | null;
    paragraph?: Element | null;
    line?: HTMLElement | null;
  },
  original: boolean,
  scale: number,
  measureLine: () => number,
  protectedBlocks?: ReadonlySet<string>,
) {
  const bounds = canvas.getBoundingClientRect();
  const printed = anchor.printed?.closest<HTMLElement>('.sd-math,[data-ts-math-id]');
  const x = printed?.getBoundingClientRect().left ?? bounds.left + anchor.x;
  const y = bounds.top + anchor.y + 5;
  const line =
    printed?.closest<HTMLElement>('.ts-line,.superdoc-line') ??
    (anchor.line?.isConnected ? anchor.line : undefined) ??
    [...(anchor.paragraph ?? canvas).querySelectorAll<HTMLElement>('.ts-line,.superdoc-line')].find(
      (el) => {
        const r = el.getBoundingClientRect();
        return r.left <= x + 2 && r.right >= x - 2 && r.top <= y + 4 && r.bottom >= y;
      },
    );
  const paragraph = line?.closest('.ts-para,.superdoc-fragment') ?? anchor.paragraph;
  if (!paragraph) return;
  const cell = equationCell(paragraph);
  const table = cell?.closest<HTMLElement>('.ts-table');
  const nested = table?.classList.contains('ts-table-nested');
  const lines: HTMLElement[] = [];
  const following: HTMLElement[] = [];
  for (let el = line?.nextElementSibling; el; el = el.nextElementSibling)
    if (el instanceof HTMLElement && el.matches('.ts-line,.superdoc-line')) lines.push(el);
  for (let el = paragraph.nextElementSibling; el; el = el.nextElementSibling)
    if (
      el instanceof HTMLElement &&
      el.matches('.ts-para,.superdoc-fragment') &&
      (!cell || (equationCell(el) === cell && (!nested || !isMergeSpacer(cell, el))))
    )
      following.push(el);
  const next = lines[0] ?? following[0];
  const nextTop = next?.getBoundingClientRect().top ?? Infinity;
  const suffix: HTMLElement[] = [];
  const prefix: HTMLElement[] = [];
  const rect = line?.getBoundingClientRect();
  const start = printed?.getBoundingClientRect().right ?? x;
  let splitAt = 0;
  let split: HTMLElement | undefined;
  let copy: HTMLElement | undefined;
  let right = start;
  if (line && rect) {
    for (const el of line.querySelectorAll<HTMLElement>(':scope > .superdoc-text-run')) {
      if (el === printed) continue;
      const r = el.getBoundingClientRect();
      if (r.right <= x + 1) {
        prefix.push(el);
        continue;
      }
      if (r.left >= start - 1) {
        suffix.push(el);
        right = Math.max(right, r.right);
        continue;
      }
      if (printed || el.childNodes.length !== 1 || !(el.firstChild instanceof Text)) continue;
      // The insertion can be in the middle of a single shaped text run.
      // Clip, don't edit or split SuperDoc's text node.
      const text = el.firstChild;
      const range = document.createRange();
      range.selectNodeContents(text);
      let best = Infinity,
        index = 0,
        cut = x;
      for (const segment of new Intl.Segmenter().segment(text.data)) {
        const end = segment.index + segment.segment.length;
        range.setEnd(text, end);
        const endX = range.getBoundingClientRect().right;
        if (Math.abs(endX - x) < best) {
          index = end;
          cut = endX;
          best = Math.abs(endX - x);
        }
        if (endX > x) break;
      }
      if (!index || index === text.length) continue;
      splitAt = index;
      split = el;
      el.style.clipPath = 'inset(0 ' + (r.right - cut) / scale + 'px 0 0)';
      copy = document.createElement('span');
      copy.className = el.className;
      copy.style.cssText = el.style.cssText;
      copy.style.clipPath = '';
      copy.style.position = 'absolute';
      copy.style.top = '0';
      copy.style.left = (cut - rect.left) / scale + 'px';
      copy.style.width = 'max-content';
      copy.style.pointerEvents = 'none';
      copy.setAttribute('aria-hidden', 'true');
      copy.textContent = text.data.slice(index);
      line.append(copy);
      suffix.push(copy);
      right = Math.max(right, r.right);
    }
  }
  const cellBox = cell?.getBoundingClientRect();
  const answerBox =
    !cell && canvas.hasAttribute('data-answer-box')
      ? paragraph.closest('.ts-page')?.querySelector('.word-answer-box')?.getBoundingClientRect()
      : undefined;
  const grow: { element: HTMLElement; base: number }[] = [];
  const move: HTMLElement[] = [];
  const slivers: HTMLElement[] = [];
  // Each cell is absolutely positioned. Grow the whole row temporarily,
  // including merged siblings crossing its lower edge. Leave the model
  // untouched until the equation is committed.
  const page = table?.closest<HTMLElement>('.ts-page');
  const nestedPreview =
    nested && table && page && cell ? nestedLayout(page, table, cell, scale, editor) : undefined;
  if (!nested && cellBox && table) {
    const bottom = table.getBoundingClientRect().bottom;
    const siblings = [...table.querySelectorAll<HTMLElement>(':scope > .ts-tchrome-cell')].map(
      (element) => ({ element, rect: element.getBoundingClientRect() }),
    );
    // A page break may leave just the borders of the next row on this
    // page. Those strips must not grow into an extra blank row.
    let boundary = cellBox.bottom;
    for (const { element, rect: r } of siblings) {
      if (
        r.height <= 3 * scale &&
        Math.abs(r.bottom - bottom) < 1 &&
        !element.querySelector('.ts-para')
      ) {
        slivers.push(element);
        boundary = Math.min(boundary, r.top);
      }
    }
    for (const { element, rect: r } of siblings) {
      if (slivers.includes(element)) continue;
      if (r.top >= boundary - 1) move.push(element);
      else if (r.bottom >= boundary - 1)
        grow.push({ element, base: (Math.max(r.bottom, cellBox.bottom) - r.top) / scale });
    }
    for (let el = table.nextElementSibling; el; el = el.nextElementSibling) {
      if (el instanceof HTMLElement && el.matches('.ts-para,.ts-table')) move.push(el);
    }
  }
  const rowMarks = page && cellBox ? draftRowMarks(page, cellBox.bottom, scale) : undefined;
  const previewPage =
    nestedPreview ??
    (page && table && cell
      ? reservePageSpace(
          page,
          table,
          move,
          grow.map((g) => g.element),
          slivers,
          cell,
          scale,
        )
      : undefined);
  const scroller = paragraph.closest<HTMLElement>('.superdoc__sub-document');
  const initialScroll = scroller?.scrollTop ?? 0;
  const followingBottom = (following.at(-1) ?? lines.at(-1))?.getBoundingClientRect().bottom;
  if (printed && !original) printed.style.visibility = 'hidden';
  // A cell's first word may have no spare left margin. Reserve the
  // handle on the formula side instead of translating text outside the cell.
  const prefixRoom =
    prefix.length && cellBox
      ? Math.max(0, prefix[0].getBoundingClientRect().left - cellBox.left - 2)
      : 18;
  const shiftPrefix = printed && prefix.length && !answerBox ? Math.min(18, prefixRoom) : 0;
  const shiftInk = printed && prefix.length && cellBox ? 18 - shiftPrefix : 0;
  const standalone = !prefix.length && !suffix.length;
  const raw = editor.dataset.state === 'raw';
  // In a tight row reserve the height of the actual field, without
  // inheriting the padding of an enclosing table's hover frame.
  const tight = !!(
    cellBox &&
    rect &&
    !original &&
    !raw &&
    needsCompactFrame(rect, cellBox, parseFloat(editor.style.minHeight) || 32)
  );
  editor.toggleAttribute('data-we-tight', tight);
  if (rect) {
    const room = standalone
      ? rect.width
      : rect.width - Math.max(0, x - rect.left) - Math.max(0, right - start);
    editor.dataset.lineRoom = String(Math.max(rect.width * 0.5, room) / scale);
  }
  function adjust() {
    editor.style.translate = '';
    const edge = rect ? Math.min(rect.right, bounds.right) : bounds.right;
    const inset = !printed && x > (rect?.left ?? x) + 1 && !original ? 12 : -7;
    const answer =
      answerBox && rect
        ? answerFramePosition(
            answerBox,
            rect,
            x,
            !!prefix.length || !!split,
            printed ? start - x + 14 : 104,
          )
        : undefined;
    const wrap =
      answer?.wrap ?? (!original && !standalone && x + inset + (cell ? 50 : 104) > edge && !!rect);
    if (answer && original && printed && rect) {
      // Shift the painted run and the transparent input by the same distance.
      const dx = answer.left - (x - 7);
      const dy = wrap ? rect.bottom + 2 - (bounds.top + anchor.y) : 0;
      printed.style.translate = dx / scale + 'px ' + dy / scale + 'px';
      editor.style.left = answer.left - bounds.left + 'px';
      editor.style.top = anchor.y + dy + 'px';
    } else if (cellBox && rect && !original) {
      const padding = raw
        ? 3
        : editor.querySelector('.we-mathfield[data-wrap]')
          ? 9
          : editor.dataset.narrow === 'true'
            ? 11
            : 15;
      const origin = Math.max(
        cellBox.left + padding,
        wrap || standalone ? cellBox.left + padding : x + inset + shiftInk,
      );
      const available = Math.max(1, cellBox.right - origin - padding);
      editor.style.minWidth =
        Math.min(available, Math.max(30, printed?.getBoundingClientRect().width ?? 0)) + 'px';
      editor.style.maxWidth = available + 'px';
      const width = editor.getBoundingClientRect().width;
      const left = standalone
        ? Math.max(
            origin,
            Math.min(cellBox.right - width - padding, (rect.left + rect.right - width) / 2),
          )
        : origin;
      editor.style.left = left - bounds.left + 'px';
      if (wrap || raw)
        editor.style.top =
          Math.max(cellBox.top + (raw ? 3 : 2), wrap ? rect.bottom + 2 : rect.top) -
          bounds.top +
          'px';
    } else if (!original && rect) {
      const alignment = standalone && line ? getComputedStyle(line).textAlign : '';
      const centered =
        standalone && (editor.dataset.centerNew === 'true' || alignment === 'center');
      const rightAligned = alignment === 'right' || alignment === 'end';
      const width = editor.getBoundingClientRect().width;
      const left = centered
        ? Math.max(rect.left, (rect.left + rect.right - width) / 2)
        : rightAligned
          ? Math.max(rect.left, rect.right - width + 7)
          : answer
            ? answer.left
            : wrap
              ? rect.left
              : Math.max(bounds.left + 12, x + inset);
      editor.style.left = left - bounds.left + 'px';
      editor.style.maxWidth =
        Math.max(60, edge - (centered || rightAligned ? rect.left : left) - 16) + 'px';
      if (wrap) editor.style.top = rect.bottom - bounds.top + 2 + 'px';
    }
    let lineBottom = 0;
    let baselineShift = 0;
    if (rect && !original && !raw && !wrap) {
      // The frame surrounds the text. Its padding must not push the
      // baseline down or consume a second line at the viewport edge.
      const h = editor.getBoundingClientRect().height;
      const required = measureLine();
      const top = draftFrameTop(rect, h, required, scale, cellBox?.top);
      baselineShift = (draftLeading(rect.height, required, scale) - rect.height) / 2 / scale;
      if (standalone && cellBox && !next) {
        // Keep the paragraph's bottom margin when a short line grows. Do
        // not treat unused height in a tall or merged cell as a margin.
        const margin = Math.max(0, Math.min(rect.top - cellBox.top, cellBox.bottom - rect.bottom));
        lineBottom = rect.top + draftLeading(rect.height, required, scale) + margin;
      }
      editor.style.top = top - bounds.top + 'px';
    }
    const box = editor.getBoundingClientRect();
    let bottom = box.bottom;
    for (const run of prefix)
      run.style.translate = -shiftPrefix / scale + 'px ' + baselineShift + 'px';
    if (suffix.length && rect) {
      const newline = box.right + 16 + right - start > edge || wrap;
      const dx = ((newline ? rect.left : box.right + 16) - start) / scale;
      const dy = newline ? (Math.max(bottom + 3, rect.bottom) - rect.top) / scale : baselineShift;
      for (const run of suffix) run.style.translate = dx + 'px ' + dy + 'px';
      if (newline) bottom = rect.bottom + dy * scale;
    }
    const shift = Math.max(0, bottom + 4 - nextTop) / scale;
    let jump = 0;
    if (cellBox) {
      // SuperDoc reuses the same DOM nodes and can update their inline
      // height while committing. Remove only our transient CSS override.
      const contentBottom = Math.max(
        bottom,
        followingBottom === undefined ? bottom : followingBottom + shift * scale,
      );
      const extra =
        Math.max(0, Math.max(contentBottom + (raw ? 3 : 1), lineBottom) - cellBox.bottom) / scale;
      const fit = previewPage?.(extra) ?? { jump: 0, growth: extra };
      jump = fit.jump;
      const growth = fit.growth;
      rowMarks?.(growth, jump);
      for (const { element, base } of grow) draftHeight(element, extra ? base + growth : null);
      for (const element of [...move, ...slivers]) draftShift(element, extra ? extra + 'px' : '');
    }
    if (cellBox || (rect && !raw)) {
      // Only the document may scroll. Browser focus scrolling of the floating
      // editor alone would detach the frame from its cell in short viewports.
      if (scroller) {
        const top = box.top + jump + initialScroll - scroller.scrollTop;
        const delta = Math.min(
          top - bounds.top - 4,
          Math.max(0, top + box.height + 4 - bounds.bottom),
        );
        if (Math.abs(delta) >= 1) scroller.scrollTop += delta;
      }
      const dy = jump + initialScroll - (scroller?.scrollTop ?? 0);
      if (dy) editor.style.translate = '0 ' + dy + 'px';
    }
    for (const row of [...lines, ...following])
      row.style.setProperty('--we-preview-shift', shift + 'px');
  }
  adjust();
  const resize = new ResizeObserver(adjust);
  resize.observe(editor);
  const selection = mixedSelection(
    editor,
    prefix,
    suffix,
    split,
    splitAt,
    canvas,
    line,
    protectedBlocks,
  );
  return {
    selection,
    dispose() {
      selection.clear();
      resize.disconnect();
      previewPage?.(0);
      rowMarks?.(0);
      editor.style.translate = '';
      for (const { element } of grow) draftHeight(element, null);
      for (const element of [...move, ...slivers]) draftShift(element, '');
      editor.removeAttribute('data-we-tight');
      delete editor.dataset.lineRoom;
      copy?.remove();
      if (split) split.style.clipPath = '';
      if (printed && !original) printed.style.visibility = '';
      if (printed && original && answerBox) printed.style.translate = '';
      for (const run of [...suffix, ...prefix]) run.style.translate = '';
      for (const row of [...lines, ...following]) row.style.removeProperty('--we-preview-shift');
    },
  };
}

// A document selection cannot start halfway through SuperDoc's atomic
// math run. Let MathLive keep its anchor and paint only the adjacent text.
export type EquationExtension = {
  left: boolean;
  text: string;
  lines?: number;
  endpoint?: { blockId: string; offset: number };
  blocks?: string[];
};
export function mixedSelection(
  editor: HTMLElement,
  prefix: HTMLElement[],
  suffix: HTMLElement[],
  split: HTMLElement | undefined,
  splitAt: number,
  canvas: HTMLElement,
  line: HTMLElement | null | undefined,
  protectedBlocks?: ReadonlySet<string>,
) {
  let current: EquationExtension | undefined;
  const markers: HTMLElement[] = [];
  function clear() {
    current = undefined;
    while (markers.length) markers.pop()?.remove();
  }
  function markRect(b: DOMRect, origin: DOMRect) {
    const mark = document.createElement('span');
    mark.className = 'we-extension';
    Object.assign(mark.style, {
      left: b.left - origin.left - 1 + 'px',
      top: b.top - origin.top - 1 + 'px',
      width: b.width + 'px',
      height: b.height + 'px',
    });
    editor.append(mark);
    markers.push(mark);
  }
  function move(left: boolean, wholeLine = false) {
    const side = current?.left ?? left;
    const runs = side ? [...prefix, ...(split ? [split] : [])].reverse() : suffix;
    const previous = current?.text ?? '';
    let count = wholeLine
      ? Infinity
      : [...new Intl.Segmenter().segment(previous)].length + (side === left ? 1 : -1);
    clear();
    if (count <= 0) return true;
    const origin = editor.getBoundingClientRect();
    let selected = '';
    for (const run of runs) {
      if (run.childNodes.length !== 1 || !(run.firstChild instanceof Text)) break;
      const node = run.firstChild;
      const text = run === split ? node.data.slice(0, splitAt) : node.data;
      const segments = [...new Intl.Segmenter().segment(text)];
      const n = Math.min(segments.length, count);
      if (n === 0) continue;
      const start = side ? segments[segments.length - n].index : 0;
      const end = side ? text.length : (segments[n]?.index ?? text.length);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      const b = range.getBoundingClientRect();
      markRect(b, origin);
      const part = text.slice(start, end);
      selected = side ? part + selected : selected + part;
      count -= n;
      if (!count) break;
    }
    if (selected) current = { left: side, text: selected };
    return !!current;
  }

  // Word keeps the x-coordinate of the original insertion point while
  // Shift+Up/Down extends through lines of different lengths.
  let goal = 0;
  function vertical(up: boolean, x: number) {
    if (!line || !canvas) return false;
    const cell = equationCell(line);
    const n = (current?.lines ?? 0) + (up ? -1 : 1);
    if (!n) {
      clear();
      return true;
    }
    const left = n < 0;
    const scope = cell?.parentElement?.classList.contains('ts-table-nested')
      ? cell.closest('.ts-page')
      : cell;
    const rows = [...(scope ?? canvas).querySelectorAll<HTMLElement>('.ts-line')].filter(
      (row) => !cell || equationCell(row) === cell,
    );
    const index = rows.indexOf(line);
    if (index === -1 || !rows[index + n]) return false;
    if (!current?.lines) goal = x;
    const blockIds = new Set<string>();
    const ranges: Range[] = [];
    let endpoint: EquationExtension['endpoint'];
    let text = '';
    for (let i = left ? -1 : 1; Math.abs(i) <= Math.abs(n); i += left ? -1 : 1) {
      const row = rows[index + i];
      const id = row.closest<HTMLElement>('[data-source-node-id]')?.dataset.sourceNodeId;
      if (
        !id ||
        protectedBlocks?.has(id) ||
        equationCell(row) !== cell ||
        row.querySelector('math,img,svg')
      )
        return false;
      blockIds.add(id);
      const runs = [...row.querySelectorAll<HTMLElement>(':scope > [data-run-id]')];
      if (!runs.length && row.textContent?.trim()) return false;
      let nearest = Infinity,
        offset = 0;
      const parts: { node: Text; start: number }[] = [];
      for (const run of runs) {
        const node = run.firstChild;
        const start = Number(run.dataset.pmStart) - 1;
        if (
          !(node instanceof Text) ||
          run.childNodes.length !== 1 ||
          !Number.isFinite(start) ||
          start < 0
        )
          return false;
        parts.push({ node, start });
        if (i !== n) continue;
        const r = document.createRange();
        r.selectNodeContents(node);
        const consider = (px: number, k: number) => {
          if (Math.abs(px - goal) < nearest) {
            nearest = Math.abs(px - goal);
            offset = start + k;
          }
        };
        consider(run.getBoundingClientRect().left, 0);
        for (const segment of new Intl.Segmenter().segment(node.data)) {
          const end = segment.index + segment.segment.length;
          r.setEnd(node, end);
          const px = r.getBoundingClientRect().right;
          consider(px, end);
          if (px >= goal) break;
        }
      }
      let chunk = '';
      for (const { node, start } of parts) {
        const boundary = Math.max(0, Math.min(node.length, offset - start));
        const a = i === n && left ? boundary : 0;
        const b = i === n && !left ? boundary : node.length;
        if (a === b) continue;
        const range = document.createRange();
        range.setStart(node, a);
        range.setEnd(node, b);
        ranges.push(range);
        chunk += node.data.slice(a, b);
      }
      text = left ? chunk + text : text + chunk;
      endpoint = { blockId: id, offset };
    }
    if (!endpoint) return false;
    move(left, true);
    const near = current?.text ?? '';
    const origin = editor.getBoundingClientRect();
    for (const range of ranges) markRect(range.getBoundingClientRect(), origin);
    const last = rows[index + n];
    const ending = last.getBoundingClientRect();
    if (!ranges.length || left) {
      const edge = left
        ? last.getBoundingClientRect().left + last.scrollWidth
        : line.getBoundingClientRect().left;
      const run = last.lastElementChild?.getBoundingClientRect();
      markRect(
        new DOMRect(left ? (run?.right ?? edge) : edge, ending.top, 6, ending.height),
        origin,
      );
    }
    current = {
      left,
      lines: n,
      text: left ? text + near : near + text,
      endpoint,
      blocks: [...blockIds],
    };
    return true;
  }

  return {
    vertical,
    move,
    clear,
    get value() {
      return current;
    },
  };
}

// Anchor a pointer exit to the paragraph as it appears during the draft.
// Its viewport Y can change once the row contracts or grows on commit.
export function cellClickAnchor(canvas: HTMLElement, x: number, y: number) {
  const nested = nestedParagraphAt(canvas, x, y);
  if (nested?.dataset.blockId) {
    const b = nested.getBoundingClientRect();
    return { block: nested.dataset.blockId, dy: Math.max(1, Math.min(b.height - 1, y - b.top)) };
  }
  for (const el of canvas.querySelectorAll<HTMLElement>(
    '.ts-para[data-block-id]:not(.ts-table-origins *)',
  )) {
    const cell = el.closest('.ts-tchrome-cell');
    const bounds = cell?.getBoundingClientRect() ?? el.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) continue;
    const box = el.getBoundingClientRect();
    if (cell && cell.querySelectorAll('.ts-para').length > 1 && (y < box.top || y > box.bottom))
      continue;
    const block = el.dataset.blockId;
    if (block) return { block, dy: Math.max(1, Math.min(box.height - 1, y - box.top)) };
  }
  const owner = continuationOwner(canvas, x, y);
  if (owner?.dataset.blockId) return { block: owner.dataset.blockId, dy: 1 };
}
