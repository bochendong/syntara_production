import type { SuperDocInstance } from '@superdoc/react';
import { borderMarks, borderPlan, type TableTarget } from './word-table';
type Doc = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
type Cell = Awaited<ReturnType<Doc['tables']['getCells']>>['cells'][number];
type Diagonal = 'diagonalDown' | 'diagonalUp';
type Slants = Map<string, Partial<Record<Diagonal, string>>>;

// SuperDoc draws shared edges once, often in an SVG on the neighbouring cell.
// Resolve by the rendered line coordinates, not just CSS on the current cell.
export function readBorderMarks(
  root: HTMLElement,
  cells: Cell[],
  selected: TableTarget['cells'],
  slants: Slants,
) {
  const ids = new Set(selected.map((c) => c.nodeId));
  const owners = cells.filter((c) => ids.has(c.nodeId));
  const sides = new Map<string, Set<string>>();
  const lines = new Set<string>();
  const key = (axis: string, at: number, along: number) =>
    axis + ':' + Math.round(at) + ':' + Math.round(along);
  const rects = new Map<string, DOMRect>();
  const found = new Set<Element>();
  for (const cell of owners) {
    if (!cell.firstParagraphNodeId) continue;
    const el = root
      .querySelector('[data-block-id="' + CSS.escape(cell.firstParagraphNodeId) + '"]')
      ?.closest('[data-sd-cell-id]');
    if (!el) continue;
    rects.set(cell.nodeId, el.getBoundingClientRect());
    const table = el.closest('.ts-table');
    if (!table || found.has(table)) continue;
    found.add(table);
    const overlays = new Map<string, Set<string>>();
    for (const svg of table.querySelectorAll<SVGElement>(
      ':scope > [data-superdoc-cell-border-overlay]',
    )) {
      overlays.set(
        svg.style.left + ',' + svg.style.top,
        new Set(
          Array.from(svg.querySelectorAll('[data-side]'), (n) => n.getAttribute('data-side')!),
        ),
      );
    }
    for (const node of table.querySelectorAll<HTMLElement>(':scope > [data-sd-cell-id]')) {
      const rect = node.getBoundingClientRect();
      const painted = overlays.get(node.style.left + ',' + node.style.top) ?? new Set<string>();
      const style = getComputedStyle(node);
      for (const side of ['left', 'right', 'top', 'bottom'] as const) {
        const css = style.getPropertyValue('border-' + side + '-color');
        if (
          !painted.has(side) &&
          (!parseFloat(style.getPropertyValue('border-' + side + '-width')) ||
            css === 'rgba(0, 0, 0, 0)')
        )
          continue;
        const horizontal = side === 'top' || side === 'bottom';
        lines.add(
          key(
            horizontal ? 'h' : 'v',
            rect[side],
            horizontal ? rect.x + rect.width / 2 : rect.y + rect.height / 2,
          ),
        );
      }
    }
  }
  for (const [id, rect] of rects) {
    const active = new Set<string>();
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const horizontal = side === 'top' || side === 'bottom';
      if (
        lines.has(
          key(
            horizontal ? 'h' : 'v',
            rect[side],
            horizontal ? rect.x + rect.width / 2 : rect.y + rect.height / 2,
          ),
        )
      )
        active.add(side);
    }
    sides.set(id, active);
  }
  return borderMarks(borderPlan(owners), ({ nodeId, edge }) =>
    edge === 'diagonalDown' || edge === 'diagonalUp'
      ? !!slants.get(nodeId)?.[edge]
      : !!sides.get(nodeId)?.has(edge),
  );
}

// The editor serializes w:tl2br / w:tr2bl but its canvas paints only the four
// ordinary sides. Derive diagonal strokes from the document, including on undo.

export async function readSlants(doc: Doc, id: string, cells: Cell[]) {
  const result: Slants = new Map();
  const node = { kind: 'block', nodeType: 'table', nodeId: id } as const;
  const capture = await doc.selection.extractOoxml({
    at: {
      kind: 'selection',
      start: { kind: 'nodeEdge', node, edge: 'before' },
      end: { kind: 'nodeEdge', node, edge: 'after' },
    },
  });
  const { fragment } = capture;
  if (!/tl2br|tr2bl/.test(fragment.xml)) return result;
  const root = document.implementation.createDocument(null, 'root');
  for (const [name, uri] of Object.entries(fragment.namespaces))
    root.documentElement.setAttributeNS(
      'http://www.w3.org/2000/xmlns/',
      name ? 'xmlns:' + name : 'xmlns',
      uri,
    );
  const wrapper = new XMLSerializer().serializeToString(root).replace('/>', '>');
  const xml = new DOMParser().parseFromString(
    wrapper + fragment.xml + '</root>',
    'application/xml',
  );
  const table = xml.getElementsByTagNameNS('*', 'tbl')[0];
  if (
    !table ||
    table.parentElement !== xml.documentElement ||
    xml.documentElement.childElementCount !== 1
  )
    throw new Error('Invalid table fragment');

  const attr = (el: Element | undefined, k: string) => el?.getAttribute('w:' + k);
  const direct = (el: Element | undefined, name: string) =>
    el && Array.from(el.children).find((c) => c.localName === name);
  const byCoord = new Map(cells.map((c) => [c.rowIndex + ',' + c.columnIndex, c.nodeId]));
  Array.from(table.children)
    .filter((r) => r.localName === 'tr')
    .forEach((row, i) => {
      let j = 0;
      for (const cell of Array.from(row.children).filter((c) => c.localName === 'tc')) {
        const props = direct(cell, 'tcPr'),
          borders = direct(props, 'tcBorders');
        const owner = byCoord.get(i + ',' + j);
        j += Number(attr(direct(props, 'gridSpan'), 'val') || 1);
        if (!owner) continue;
        if (!borders) continue;
        for (const [tag, key] of [
          ['tl2br', 'diagonalDown'],
          ['tr2bl', 'diagonalUp'],
        ] as const) {
          const stroke = direct(borders, tag),
            style = attr(stroke, 'val');
          if (!style || style === 'nil' || style === 'none') continue;
          const color = attr(stroke, 'color') || '';
          const ink = /^[a-f0-9]{6}$/i.test(color) ? '#' + color : '#000';
          const width = Math.max(0.5, Math.min(16, Number(attr(stroke, 'sz') || 4) / 12));
          const dir = key === 'diagonalDown' ? 'right bottom' : 'right top';
          result.set(owner, {
            ...result.get(owner),
            [key]:
              'linear-gradient(to ' +
              dir +
              ', transparent calc(50% - ' +
              width +
              'px), ' +
              ink +
              ' 50%, transparent calc(50% + ' +
              width +
              'px))',
          });
        }
      }
    });
  return result;
}
