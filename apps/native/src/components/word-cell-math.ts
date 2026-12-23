const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

export type CellExit =
  | 'nextCell'
  | 'previousCell'
  | 'cellUp'
  | 'cellDown'
  | 'selectCellUp'
  | 'selectCellDown';
export function cellExit(
  key: string,
  shift: boolean,
  slots: boolean,
  vertical: boolean,
): CellExit | undefined {
  if (key === 'Tab' && !slots) return shift ? 'previousCell' : 'nextCell';
  if (!vertical || shift) return;
  if (key === 'ArrowUp') return 'cellUp';
  if (key === 'ArrowDown') return 'cellDown';
}

export function cellRows(width: number, room: number) {
  return room > 0 && width > room ? Math.ceil(width / (room * 0.9)) : 1;
}

export function minimumLine(height: number, points: number, rule: string | null, line: number) {
  if (rule === 'exact' || !height || height < points * 1.6) return 0;
  const required = Math.ceil((height + 9) * 15);
  const existing = rule === 'atLeast' ? line : (line / 240) * points * 24;
  return existing >= required ? 0 : required;
}

type Measure = (item: Element, room: number, points: number) => number;

// SuperDoc lays out table rows before painting the browser's MathML. Reserve
// minimum paragraph leading rather than stretching a row after pagination.
export function prepareCellMath(xml: string, measure: Measure) {
  if (!xml.includes(':oMath') || !xml.includes(':tc>')) return xml;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const child = (parent: Element | undefined, tag: string) =>
    parent && [...parent.children].find((el) => el.namespaceURI === W && el.localName === tag);
  const create = (tag: string) => doc.createElementNS(W, 'w:' + tag);
  let changed = false;
  const seen = new Set<Element>();
  for (const item of doc.getElementsByTagNameNS(M, 'oMath')) {
    const p = item.closest('p');
    const cell = p?.closest('tc');
    if (!p || !cell || seen.has(p) || item.closest('del,moveFrom')) continue;
    seen.add(p);
    const width = child(child(cell, 'tcPr'), 'tcW');
    let room =
      width?.getAttributeNS(W, 'type') === 'dxa'
        ? Number(width.getAttributeNS(W, 'w')) / 15 - 16
        : 0;
    if (!(room > 0)) {
      const grid = child(cell.closest('tbl') ?? undefined, 'tblGrid');
      const span = (td: Element) =>
        Number(child(child(td, 'tcPr'), 'gridSpan')?.getAttributeNS(W, 'val')) || 1;
      let start = 0;
      for (let prev = cell.previousElementSibling; prev; prev = prev.previousElementSibling)
        if (prev.localName === 'tc') start += span(prev);
      const cols = grid ? [...grid.children].filter((col) => col.localName === 'gridCol') : [];
      room =
        cols
          .slice(start, start + span(cell))
          .reduce((n, c) => n + Number(c.getAttributeNS(W, 'w')), 0) /
          15 -
        16;
    }
    const standalone =
      p.getElementsByTagNameNS(M, 'oMath').length === 1 &&
      ![...p.getElementsByTagNameNS(W, 't')].some((t) => t.textContent?.trim()) &&
      !p.querySelector('tab,br,drawing,object');
    let props = child(p, 'pPr');
    const spacing = child(props, 'spacing');
    let line = 0;
    for (const math of p.getElementsByTagNameNS(M, 'oMath')) {
      const size =
        Number(math.getElementsByTagNameNS(W, 'sz')[0]?.getAttributeNS(W, 'val')) / 2 || 10;
      try {
        line = Math.max(
          line,
          minimumLine(
            measure(math, standalone ? room : 0, size),
            size,
            spacing?.getAttributeNS(W, 'lineRule') ?? null,
            Number(spacing?.getAttributeNS(W, 'line')),
          ),
        );
      } catch {
        /* Unknown OMML stays intact. */
      }
    }
    const center = standalone && !child(props, 'jc');
    if (!line && !center) continue;
    changed = true;
    if (!props) p.prepend((props = create('pPr')));
    if (line) {
      const sp = spacing ?? create('spacing');
      if (!spacing)
        props.insertBefore(
          sp,
          child(props, 'ind') ?? child(props, 'jc') ?? child(props, 'rPr') ?? null,
        );
      sp.setAttributeNS(W, 'w:lineRule', 'atLeast');
      sp.setAttributeNS(W, 'w:line', String(line));
    }
    if (center) {
      const jc = create('jc');
      jc.setAttributeNS(W, 'w:val', 'center');
      props.insertBefore(jc, child(props, 'rPr') ?? null);
    }
  }
  return changed ? new XMLSerializer().serializeToString(doc) : xml;
}
