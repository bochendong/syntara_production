import type { SuperDocInstance } from '@superdoc/react';
import { equationCell } from './word-equation-layout';
type Endpoints = { start: { blockId: string }; end: { blockId: string } };
// A second Shift+Arrow can arrive before the async host snapshot
// catches up. Remember only the range we just applied, never a text span
// inferred from the rectangle's bounding box.
const requested = new WeakMap<SuperDocInstance, Endpoints>();
const extending = new WeakMap<SuperDocInstance, { id: string; anchor: number; head: number }>();
export function clearCellRange(instance: SuperDocInstance, root: HTMLElement) {
  extending.delete(instance);
  if (!requested.delete(instance)) return;
  for (const cell of root.querySelectorAll('[data-wt-selected]'))
    cell.removeAttribute('data-wt-selected');
}
export function cellEndpoints(instance: SuperDocInstance): Endpoints | undefined {
  const range = requested.get(instance);
  if (range) return range;
  return (instance.ui.selection.capture() as { _tableCellSelectionTarget?: Endpoints } | null)
    ?._tableCellSelectionTarget;
}
function cellAt(root: HTMLElement, id: string) {
  return equationCell(root.querySelector('.ts-para[data-block-id="' + CSS.escape(id) + '"]'));
}
function paragraphs(cell: HTMLElement) {
  const owner = cell.parentElement?.classList.contains('ts-table-nested')
    ? cell.closest('.ts-page')
    : cell;
  return [...(owner?.querySelectorAll<HTMLElement>('.ts-para') ?? [])].filter(
    (p) => equationCell(p) === cell,
  );
}
export function selectCellRange(
  instance: SuperDocInstance,
  first: string,
  last: string,
  root: HTMLElement,
) {
  clearCellRange(instance, root);
  const start = { kind: 'text', blockId: first, offset: 0 } as const;
  // The host collapses a one-cell capture to a caret. Keep its logical
  // identity while the cursor is there, including empty cells.
  if (first === last) {
    const cell = cellAt(root, first);
    if (!cell || !instance.ui.selection.apply({ kind: 'selection', start, end: start }).ok)
      return false;
    requested.set(instance, { start, end: start });
    const id = cell.dataset.sdCellId;
    if (id)
      for (const part of root.querySelectorAll('[data-sd-cell-id="' + CSS.escape(id) + '"]'))
        part.setAttribute('data-wt-selected', '');
    else cell.setAttribute('data-wt-selected', '');
    return true;
  }
  const capture = {
    ...instance.ui.selection.getSnapshot(),
    target: null,
    selectionTarget: null,
    capturedAt: Date.now(),
    _tableCellSelectionTarget: { kind: 'selection', start, end: { ...start, blockId: last } },
  };
  if (!instance.ui.selection.restore(capture).ok) return false;
  requested.set(instance, capture._tableCellSelectionTarget);
  return true;
}

export function extendCellRange(
  instance: SuperDocInstance,
  root: HTMLElement,
  key: string,
  protectedBlocks?: ReadonlySet<string>,
) {
  const range = cellEndpoints(instance);
  const snapshot = instance.ui.selection.getSnapshot();
  const point = snapshot.selectionTarget?.end;
  const held = extending.get(instance);
  const id = range?.end.blockId ?? held?.id ?? (point?.kind === 'text' ? point.blockId : undefined);
  if (!id) return false;
  const cell = cellAt(root, id),
    table = cell?.parentElement;
  if (!cell || !table || protectedBlocks?.has(table.getAttribute('data-block-id') ?? ''))
    return false;
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight',
    back = key === 'ArrowLeft' || key === 'ArrowUp';
  if (!range) {
    const start = snapshot.selectionTarget?.start;
    if (
      !held &&
      (start?.kind !== 'text' || point?.kind !== 'text' || cellAt(root, start.blockId) !== cell)
    )
      return false;
    if (horizontal) {
      const edge = back ? start : point;
      const paras = paragraphs(cell);
      const para = paras[back ? 0 : paras.length - 1];
      if (!para || para.dataset.blockId !== id) return false;
      if (
        paras.length === 1 &&
        !para.querySelector('.sd-math,img') &&
        (held || (snapshot.empty && point?.kind === 'text'))
      ) {
        const text = [...para.querySelectorAll('.superdoc-text-run')]
          .map((e) => e.textContent)
          .join('');
        const anchor = held?.anchor ?? (point?.kind === 'text' ? point.offset : 0);
        const head = held?.head ?? anchor;
        const stops = [
          ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
        ].map((g) => g.index);
        stops.push(text.length);
        const index = stops.indexOf(head);
        if (index === -1) return false;
        const to = stops[index + (back ? -1 : 1)];
        if (to !== undefined) {
          const pos = (offset: number) => ({ kind: 'text', blockId: id, offset }) as const;
          if (
            !instance.ui.selection.apply({
              kind: 'selection',
              start: pos(Math.min(anchor, to)),
              end: pos(Math.max(anchor, to)),
            }).ok
          )
            return false;
          extending.set(instance, { id, anchor, head: to });
          return true;
        }
        if (head !== anchor) return selectCellRange(instance, id, id, root);
      }
      if (edge?.kind !== 'text' || para.dataset.blockId !== edge.blockId) return false;
      const end = [...para.querySelectorAll<HTMLElement>('[data-pm-end]')].at(-1);
      const length = Number(end?.dataset.pmEnd ?? 1) - 1;
      if (back ? edge.offset > 0 : edge.offset < length) return false;
      if (!snapshot.empty) return selectCellRange(instance, id, id, root);
    } else {
      const lines = cell.querySelectorAll('.ts-line');
      const caret = root.querySelector('[data-v2-local-selection-caret]')?.getBoundingClientRect();
      const edge = lines[back ? 0 : lines.length - 1]?.getBoundingClientRect();
      if (
        lines.length > 1 &&
        (!caret || !edge || (back ? caret.top > edge.bottom : caret.bottom < edge.top))
      )
        return false;
    }
  }
  const rect = cell.getBoundingClientRect();
  const x = horizontal ? (back ? rect.left - 2 : rect.right + 2) : (rect.left + rect.right) / 2;
  const y = horizontal ? (rect.top + rect.bottom) / 2 : back ? rect.top - 2 : rect.bottom + 2;
  let dest = [...table.querySelectorAll<HTMLElement>(':scope > .ts-tchrome-cell')].find((el) => {
    const box = el.getBoundingClientRect();
    return box.left <= x && x < box.right && box.top <= y && y < box.bottom;
  });
  if (!horizontal && !dest && table.dataset.tableId) {
    const pieces = [
      ...root.querySelectorAll<HTMLElement>(
        '[data-table-id="' + CSS.escape(table.dataset.tableId) + '"]',
      ),
    ];
    const next = pieces[pieces.indexOf(table) + (back ? -1 : 1)];
    if (next) {
      const at = x - table.getBoundingClientRect().left + next.getBoundingClientRect().left;
      const parts = [...next.querySelectorAll<HTMLElement>(':scope > .ts-tchrome-cell')].filter(
        (el) => {
          const b = el.getBoundingClientRect();
          return b.left <= at && at < b.right && el.dataset.sdCellId !== cell.dataset.sdCellId;
        },
      );
      dest = parts.at(back ? -1 : 0);
    }
  }
  const last = dest && paragraphs(dest)[0]?.dataset.blockId;
  const first = range?.start.blockId ?? id;
  if (!last || protectedBlocks?.has(first) || protectedBlocks?.has(last)) return !!range;
  return selectCellRange(instance, first, last, root);
}
