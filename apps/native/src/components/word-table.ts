import type { SuperDocInstance } from '@superdoc/react';
import type { TableContextInfo } from 'superdoc/ui';

export const tableTabs = ['表格设计', '表格布局'] as const;
export const options = [
  ['headerRow', '标题行'],
  ['lastRow', '汇总行'],
  ['bandedRows', '镶边行'],
  ['firstColumn', '第一列'],
  ['lastColumn', '最后一列'],
  ['bandedColumns', '镶边列'],
] as const;
export const presets = [
  ['word.table-grid', '网格型', 'TableGrid'],
  ['word.grid-table-light', '网格型浅色', 'TableGridLight'],
  ['word.plain-table-1', '无格式表格 1', 'PlainTable1'],
  ['word.plain-table-2', '无格式表格 2', 'PlainTable2'],
  ['word.plain-table-3', '无格式表格 3', 'PlainTable3'],
  ['word.plain-table-4', '无格式表格 4', 'PlainTable4'],
  ['word.plain-table-5', '无格式表格 5', 'PlainTable5'],
] as const;
// DOCX style IDs use the family, variant and optional theme accent.
export function tableStyles(group: 'grid' | 'list') {
  const accents = [0, 1, 2, 3, 4, 5, 6] as const;
  const variants = ['1-light', '2', '3', '4', '5-dark', '6-colorful', '7-colorful'] as const;
  const prefix = group === 'grid' ? 'GridTable' : 'ListTable';
  return variants.flatMap((variant, i) =>
    accents.map((accent) => {
      const suffix = accent ? '-accent-' + accent : '';
      const name =
        (group === 'grid' ? '网格表' : '清单表') +
        ' ' +
        (i + 1) +
        [' 浅色', '', '', '', ' 深色', ' 彩色', ' 彩色'][i] +
        (accent ? ' - 着色 ' + accent : '');
      const styleId =
        prefix +
        ['1Light', '2', '3', '4', '5Dark', '6Colorful', '7Colorful'][i] +
        (accent ? '-Accent' + accent : '');
      const id = ('word.' +
        group +
        '-table-' +
        variant +
        suffix) as `word.${typeof group}-table-${typeof variant}${'' | `-accent-${Exclude<typeof accent, 0>}`}`;
      return { id, name, styleId, accent };
    }),
  );
}
export const tableGallery = [
  { label: '普通表格', items: presets.map(([id, name, styleId]) => ({ id, name, styleId })) },
  { label: '网格表', items: tableStyles('grid') },
  { label: '清单表', items: tableStyles('list') },
];
export type GalleryItem = (typeof tableGallery)[number]['items'][number];
export type TableLook = Record<(typeof options)[number][0], boolean>;
export function tableLook(flags?: Partial<TableLook>): TableLook {
  // For a table without a look, start the gallery with Word's new-table
  // options. Preserve explicit false flags and partial imported tblLook.
  if (!flags || !Object.keys(flags).length)
    return {
      headerRow: true,
      firstColumn: true,
      bandedRows: true,
      lastRow: false,
      lastColumn: false,
      bandedColumns: false,
    };
  return Object.fromEntries(
    options.map(([key]) => [key, flags[key] ?? defaultTableFlag(key)]),
  ) as TableLook;
}
function gridStep(i: number, key: string, width: number, size: number) {
  const row = i - (i % width);
  switch (key) {
    case 'ArrowLeft':
      return Math.max(row, i - 1);
    case 'ArrowRight':
      return Math.min(row + width - 1, i + 1);
    case 'ArrowUp':
      return i >= width ? i - width : i;
    case 'ArrowDown':
      return i + width < size ? i + width : i;
    case 'Home':
      return row;
    case 'End':
      return row + width - 1;
  }
}
export function galleryStep(i: number, key: string) {
  return gridStep(
    i,
    key,
    tableGallery[0].items.length,
    tableGallery.reduce((size, g) => size + g.items.length, 0),
  );
}
export function tableGridStep(i: number, key: string) {
  return gridStep(i, key, 10, 80);
}
// Missing tblLook has neither of the two negative banding flags set.
export function defaultTableFlag(flag: string) {
  return flag === 'bandedRows' || flag === 'bandedColumns';
}
export function currentTable(c: TableContextInfo, protectedBlocks?: ReadonlySet<string>) {
  const id = c.tableNodeId;
  if (!c.inTable || !id || c.rowIndex == null || c.columnIndex == null || protectedBlocks?.has(id))
    return;
  const { rowIndex, columnIndex } = c;
  const selection = c.tableSelection;
  if (selection && selection.tableId !== id) return;
  const cells = selection?.cells.length
    ? selection.cells
    : c.cellNodeId
      ? [{ nodeId: c.cellNodeId, rowIndex, columnIndex, rowspan: 1, colspan: 1 }]
      : [];
  if (!cells.length || cells.some((cell) => protectedBlocks?.has(cell.nodeId))) return;
  const rect = selection ??
    c.cellRange ?? { start: { rowIndex, columnIndex }, end: { rowIndex, columnIndex } };
  return {
    id,
    rowIndex,
    columnIndex,
    cells,
    start: rect.start,
    end: rect.end,
    merge:
      cells.length > 1 && selection?.isRectangular === true && selection.selectionMode === 'cells',
    merged: cells.length === 1 && (cells[0].colspan > 1 || cells[0].rowspan > 1),
  };
}
export type TableTarget = NonNullable<ReturnType<typeof currentTable>>;
type Doc = NonNullable<NonNullable<SuperDocInstance['activeEditor']>['doc']>;
export function check(result: { success: boolean }) {
  if (!result.success) throw new Error('无法应用此表格操作');
}

export async function cellGroup<T>(doc: Doc, action: () => Promise<T>) {
  const history = doc.history;
  const depth = (await history.get()).undoDepth;
  const group = await history.beginGroup();
  let complete = false;
  try {
    const output = await action();
    complete = true;
    return output;
  } finally {
    const result = await history.endGroup(group);
    if (
      !complete &&
      result.closed &&
      depth !== undefined &&
      (await history.get()).undoDepth === depth + 1
    )
      await history.undo();
  }
}

export async function focusCell(
  instance: SuperDocInstance,
  nodeId: string,
  rowIndex = 0,
  columnIndex = 0,
) {
  const doc = instance.activeEditor?.doc;
  if (!doc) return;
  const { cells } = await doc.tables.getCells({ nodeId, rowIndex, columnIndex });
  const blockId = cells[0]?.firstParagraphNodeId;
  if (!blockId) return;
  const point = { kind: 'text', blockId, offset: 0 } as const;
  instance.ui.selection.apply({ kind: 'selection', start: point, end: point });
  await instance.ui.viewport?.scrollIntoView({
    target: { kind: 'text', blockId, range: { start: 0, end: 0 } },
    block: 'nearest',
    behavior: 'auto',
  });
}

export const borderGroups = [
  [
    ['bottom', '下框线'],
    ['top', '上框线'],
    ['left', '左框线'],
    ['right', '右框线'],
  ],
  [
    ['none', '无框线'],
    ['all', '所有框线'],
    ['outside', '外侧框线'],
    ['inside', '内部框线'],
  ],
  [
    ['insideH', '内部横框线'],
    ['insideV', '内部竖框线'],
  ],
  [['rule', '水平线']],
  [
    ['draw', '绘制表格'],
    ['grid', '查看网格线'],
    ['settings', '边框和底纹…'],
  ],
] as const;
// Imported cells can have diagonals, but the editor can only write straight edges.
type Diagonal = 'diagonalDown' | 'diagonalUp';
export type BorderCommand = (typeof borderGroups)[number][number][0];
export type BorderChoice = Exclude<BorderCommand, 'rule' | 'grid' | 'settings' | 'draw'>;
export type BorderMark = BorderChoice | Diagonal;
type Side = 'top' | 'bottom' | 'left' | 'right';
type Edge = Side | Diagonal;
type Stroke = { nodeId: string; edge: Edge };
type Cell = TableTarget['cells'][number];
export type BorderPen = { lineStyle: string; lineWeightPt: number; color: string };

// Classify edges by actual cell membership, including merged owners. Never
// expand a text selection into every cell in its bounding box.
export function borderPlan(cells: readonly Cell[]) {
  const result: Record<BorderMark, Stroke[]> = {
    top: [],
    bottom: [],
    left: [],
    right: [],
    outside: [],
    inside: [],
    insideH: [],
    insideV: [],
    all: [],
    none: [],
    diagonalDown: [],
    diagonalUp: [],
  };
  const at = new Map<string, string>();
  for (const c of cells) {
    for (let i = 0; i < c.rowspan; i++)
      for (let j = 0; j < c.colspan; j++)
        at.set(c.rowIndex + i + ',' + (c.columnIndex + j), c.nodeId);
  }
  for (const c of cells) {
    const { nodeId, rowIndex: r, columnIndex: k, colspan: w, rowspan: h } = c;
    for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
      const horizontal = edge === 'top' || edge === 'bottom';
      const adjacent = Array.from({ length: horizontal ? w : h }, (_, i) =>
        horizontal
          ? at.has((edge === 'top' ? r - 1 : r + h) + ',' + (k + i))
          : at.has(r + i + ',' + (edge === 'left' ? k - 1 : k + w)),
      );
      // An edge with only partial coverage is addressed via the shorter neighbours.
      if (adjacent.some(Boolean) && !adjacent.every(Boolean)) continue;
      const stroke = { nodeId, edge };
      const inner = adjacent[0];
      result[inner ? 'inside' : 'outside'].push(stroke);
      result[inner ? (horizontal ? 'insideH' : 'insideV') : edge].push(stroke);
      result.all.push(stroke);
    }
    for (const edge of ['diagonalDown', 'diagonalUp'] as const) result[edge].push({ nodeId, edge });
  }
  result.none = result.all;
  return result;
}
export function borderMarks(plan: ReturnType<typeof borderPlan>, visible: (s: Stroke) => boolean) {
  const checked = new Set<BorderMark>();
  for (const key of Object.keys(plan) as BorderMark[]) {
    if (key === 'none' || key === 'all' || key === 'inside') continue;
    if (plan[key].length && plan[key].every(visible)) checked.add(key);
  }
  const inner = plan.inside.length > 0 && plan.inside.every(visible);
  if (inner) checked.add('inside');
  if (inner && checked.has('outside')) checked.add('all');
  if (!plan.all.some(visible) && !checked.has('diagonalDown') && !checked.has('diagonalUp'))
    checked.add('none');
  return checked;
}

// A shared rule can be painted by either owner. Mirror an outside
// stroke only when it covers the neighbour's complete side.
export function sharedEdges(all: readonly Cell[], strokes: Stroke[]) {
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  const byId = new Map(all.map((c) => [c.nodeId, c]));
  const result = new Map(strokes.map((s) => [s.nodeId + ':' + s.edge, s]));
  const lines = new Set<string>();
  function segments(c: Cell, side: Side) {
    const horizontal = side === 'top' || side === 'bottom';
    const r = c.rowIndex + (side === 'bottom' ? c.rowspan : 0);
    const k = c.columnIndex + (side === 'right' ? c.colspan : 0);
    return Array.from(
      { length: horizontal ? c.colspan : c.rowspan },
      (_, i) => side + ':' + (r + (horizontal ? 0 : i)) + ',' + (k + (horizontal ? i : 0)),
    );
  }
  for (const { nodeId, edge } of strokes) {
    const c = byId.get(nodeId);
    if (c && edge !== 'diagonalDown' && edge !== 'diagonalUp')
      for (const segment of segments(c, edge)) lines.add(segment.replace(edge, opposite[edge]));
  }
  for (const c of all)
    for (const edge of Object.keys(opposite) as Side[])
      if (segments(c, edge).every((k) => lines.has(k)))
        result.set(c.nodeId + ':' + edge, { nodeId: c.nodeId, edge });
  return [...result.values()];
}

export async function writeBorders(doc: Doc, strokes: Stroke[], pen: BorderPen | null) {
  const mode = { changeMode: 'direct' } as const;
  for (const stroke of strokes) {
    const result = await doc.tables.setBorder(
      { ...stroke, ...(pen ?? { lineStyle: 'nil', color: 'auto', lineWeightPt: 0.5 }) },
      mode,
    );
    if (!result.success && result.failure.code !== 'NO_OP') check(result);
  }
}

export function cellEdits(target: TableTarget, text: string, paste = false) {
  // In Word a keystroke replaces the first cell, whereas a single
  // clipboard value fills the whole selection. Delete is handled separately.
  if (!paste && text) return [{ nodeId: target.cells[0].nodeId, text }];
  const rows = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '')
    .split('\n')
    .map((row) => row.split('\t'));
  return target.cells.map((c) => {
    const row = rows[(c.rowIndex - target.start.rowIndex) % rows.length];
    return { nodeId: c.nodeId, text: row[(c.columnIndex - target.start.columnIndex) % row.length] };
  });
}
export async function replaceCells(
  instance: SuperDocInstance,
  target: TableTarget,
  text: string,
  paste = false,
) {
  const doc = instance.activeEditor?.doc;
  if (!doc) throw new Error();
  const edits = cellEdits(target, text, paste);
  await cellGroup(doc, async () => {
    for (const edit of edits) {
      const result = await doc.tables.setCellText(edit, { changeMode: 'direct' });
      if (!result.success && result.failure.code !== 'NO_OP') check(result);
    }
  });
  const first = target.cells[0];
  const cell = (
    await doc.tables.getCells({
      nodeId: target.id,
      rowIndex: first.rowIndex,
      columnIndex: first.columnIndex,
    })
  ).cells[0];
  if (cell?.firstParagraphNodeId) {
    const start = {
      kind: 'text',
      blockId: cell.firstParagraphNodeId,
      offset: edits[0].text.length,
    } as const;
    instance.ui.selection.apply({ kind: 'selection', start, end: start });
  }
}

export async function deleteCells(
  doc: Doc,
  target: TableTarget,
  mode: 'shiftLeft' | 'shiftUp' | 'row' | 'column',
) {
  const direct = { changeMode: 'direct' } as const;
  const { start, end, id: nodeId } = target;
  const { cells } = await doc.tables.getCells({ nodeId });
  const fullRows = cells.every((c) => c.rowIndex >= start.rowIndex && c.rowIndex <= end.rowIndex);
  const fullCols = cells.every(
    (c) => c.columnIndex >= start.columnIndex && c.columnIndex <= end.columnIndex,
  );
  if (
    ((mode === 'shiftLeft' && !fullCols) || (mode === 'shiftUp' && !fullRows)) &&
    target.cells.length > 1
  )
    return cellGroup(doc, () =>
      editTable(doc, nodeId, (table) => shiftCells(table, target, mode === 'shiftLeft')),
    );
  if (mode === 'shiftLeft' && fullCols) mode = 'row';
  if (mode === 'shiftUp' && fullRows) mode = 'column';
  if ((mode === 'row' && fullRows) || (mode === 'column' && fullCols))
    return check(await doc.tables.delete({ nodeId }, direct));
  await cellGroup(doc, async () => {
    if (mode === 'row' || mode === 'column') {
      const row = mode === 'row';
      for (
        let i = row ? end.rowIndex : end.columnIndex;
        i >= (row ? start.rowIndex : start.columnIndex);
        i--
      )
        check(
          row
            ? await doc.tables.deleteRow({ nodeId, rowIndex: i }, direct)
            : await doc.tables.deleteColumn({ nodeId, columnIndex: i }, direct),
        );
    } else check(await doc.tables.deleteCell({ nodeId: target.cells[0].nodeId, mode }, direct));
  });
}

// The host only accepts one rectangular deleteCell at a time. After
// the first delete the remaining rows are ragged. Transform the native
// table fragment once instead, retaining full cell content and formatting.
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
function children(parent: Element | undefined, name: string) {
  return parent
    ? [...parent.children].filter((e) => e.namespaceURI === word && e.localName === name)
    : [];
}
const val = (el: Element | undefined, attr = 'val') => Number(el?.getAttributeNS(word, attr) ?? 0);
function gridCells(row: Element) {
  let index = val(children(children(row, 'trPr')[0], 'gridBefore')[0]);
  const result = new Map<number, Element>();
  for (const cell of children(row, 'tc')) {
    result.set(index, cell);
    index += val(children(children(cell, 'tcPr')[0], 'gridSpan')[0]) || 1;
  }
  return result;
}
async function readTable(doc: Doc, tableId: string) {
  const nodeId = tableId.split('/')[0];
  const path = tableId.slice(nodeId.length);
  const target = { kind: 'block', nodeType: 'table', nodeId } as const;
  const at = {
    kind: 'selection',
    start: { kind: 'nodeEdge', node: target, edge: 'before' },
    end: { kind: 'nodeEdge', node: target, edge: 'after' },
  } as const;
  const { fragment, evaluatedRevision } = await doc.selection.extractOoxml({ at });
  const wrapper = document.implementation.createDocument(null, 'root');
  for (const [name, ns] of Object.entries(fragment.namespaces))
    wrapper.documentElement.setAttributeNS(
      'http://www.w3.org/2000/xmlns/',
      name ? 'xmlns:' + name : 'xmlns',
      ns,
    );
  const serializer = new XMLSerializer();
  const xml = new DOMParser().parseFromString(
    serializer.serializeToString(wrapper).replace('/>', '>') + fragment.xml + '</root>',
    'application/xml',
  );
  const table = children(xml.documentElement, 'tbl')[0];
  if (!table || xml.documentElement.childElementCount !== 1) throw new Error('invalid table');
  let owner = table;
  if (path) {
    const cells = (await doc.tables.getCells({ nodeId: tableId })).cells;
    const id = cells.find((c) => c.firstParagraphNodeId)?.firstParagraphNodeId;
    const para = [...table.getElementsByTagNameNS(word, 'p')].find(
      (p) => id && p.getAttribute('w14:paraId') === id,
    );
    let parent = para?.parentElement;
    while (parent && parent.localName !== 'tbl') parent = parent.parentElement;
    if (!parent || parent === table) throw new Error('missing nested table');
    owner = parent;
  }
  return { nodeId, path, fragment, evaluatedRevision, owner, table, serializer, target };
}

// A whole single-cell selection is represented by a collapsed host caret.
// Read the actual paragraphs, not the painted page fragments or paragraph marks.
export async function singleCellText(doc: Doc, target: TableTarget, cut: boolean) {
  const { owner } = await readTable(doc, target.id);
  const { rowIndex, columnIndex } = target.cells[0];
  const row = children(owner, 'tr')[rowIndex];
  const cell = row && gridCells(row).get(columnIndex);
  if (!cell || target.cells.length !== 1) throw new Error('missing cell');
  if (
    cut &&
    ['tbl', 'drawing', 'pict', 'oMath', 'object'].some(
      (name) => cell.getElementsByTagNameNS('*', name).length,
    )
  )
    throw new Error('cannot cut rich cell as text');
  return [...cell.getElementsByTagNameNS(word, 'p')]
    .map((p) =>
      [...p.getElementsByTagNameNS('*', '*')]
        .map((el) => {
          if (el.localName === 't') return el.textContent;
          if (el.localName === 'tab') return '\t';
          if (el.localName === 'br' || el.localName === 'cr') return '\n';
          return '';
        })
        .join(''),
    )
    .join('\n');
}
async function editTable(doc: Doc, tableId: string, edit: (table: Element) => void) {
  const { nodeId, path, fragment, evaluatedRevision, owner, table, serializer, target } =
    await readTable(doc, tableId);
  edit(owner);
  // The OOXML writer owns the closing </tc></tr></tbl> on the next
  // paragraph. Keep that paragraph in the same write, also at document end.
  const source = await doc.blocks.list({ nodeIds: [nodeId] });
  if (source.revision !== evaluatedRevision) throw new Error('stale table');
  const src = source.blocks.find((b) => b.nodeId === nodeId);
  if (!src || src.nodeType !== 'table') throw new Error('missing table');
  const next = (await doc.blocks.list({ offset: src.ordinal + 1, limit: 1 })).blocks[0];
  let anchor: string;
  let tail = '<w:p/>';
  let namespaces = fragment.namespaces;
  const direct = { changeMode: 'direct' } as const;
  if (next?.nodeType === 'paragraph') {
    anchor = next.nodeId;
    const node = { kind: 'block', nodeType: 'paragraph', nodeId: anchor } as const;
    const saved = await doc.selection.extractOoxml({
      at: {
        kind: 'selection',
        start: { kind: 'nodeEdge', node, edge: 'before' },
        end: { kind: 'nodeEdge', node, edge: 'after' },
      },
    });
    if (saved.evaluatedRevision !== evaluatedRevision) throw new Error('stale paragraph');
    tail = saved.fragment.xml;
    namespaces = { ...namespaces, ...saved.fragment.namespaces };
  } else {
    const added = await doc.create.paragraph({ at: { kind: 'after', target } }, direct);
    if (!added.success) throw new Error('missing paragraph');
    anchor = added.paragraph.nodeId;
  }
  check(await doc.tables.delete({ nodeId }, direct));
  check(
    await doc.replace(
      {
        type: 'ooxml',
        target: { kind: 'block', nodeType: 'paragraph', nodeId: anchor },
        value: serializer.serializeToString(table) + tail,
        namespaces,
      },
      direct,
    ),
  );
  const [inserted, following] = (await doc.blocks.list({ offset: src.ordinal, limit: 2 })).blocks;
  if (
    inserted?.nodeType !== 'table' ||
    following?.nodeType !== 'paragraph' ||
    (next?.nodeType === 'paragraph' && following.textPreview !== next.textPreview)
  )
    throw new Error('invalid table boundary');
  const updated = inserted.nodeId + path;
  return table.getElementsByTagNameNS(word, 'tbl').length
    ? { ordinal: src.ordinal, path, revision: (await doc.blocks.list({ limit: 1 })).revision }
    : updated;
}

// Direct paint wins over conditional styles. Address it in place: replacing
// the table would invalidate the cell IDs, selection and nested content.
const directStyle = { changeMode: 'direct' } as const;
function checkStyle(result: Awaited<ReturnType<Doc['tables']['applyPreset']>>) {
  if (!result.success && result.failure.code !== 'NO_OP') check(result);
}
async function clearPaint(doc: Doc, nodeId: string, props?: Element) {
  if (!props) return;
  if (children(props, 'shd').length)
    checkStyle(await doc.tables.clearShading({ nodeId }, directStyle));
  const borders = children(props, 'tcBorders')[0] ?? children(props, 'tblBorders')[0];
  if (!borders) return;
  for (const edge of ['top', 'bottom', 'left', 'right', 'insideH', 'insideV'] as const)
    if (children(borders, edge).length)
      checkStyle(await doc.tables.clearBorder({ nodeId, edge }, directStyle));
}

async function clearTablePaint(doc: Doc, nodeId: string, owner: Element) {
  const { cells } = await doc.tables.getCells({ nodeId });
  const rows = children(owner, 'tr').map(gridCells);
  await clearPaint(doc, nodeId, children(owner, 'tblPr')[0]);
  const byRow = new Map<number, Element[]>();
  for (const cell of cells) {
    const tc = rows[cell.rowIndex]?.get(cell.columnIndex);
    if (!tc) continue;
    await clearPaint(doc, cell.nodeId, children(tc, 'tcPr')[0]);
    const paragraphs = byRow.get(cell.rowIndex) ?? [];
    paragraphs.push(...children(tc, 'p'));
    byRow.set(cell.rowIndex, paragraphs);
  }
  // Uniform direct row colors from imported tables can make a dark header
  // unreadable. Preserve mixed emphasis, hyperlinks, fields and equations.
  for (const paragraphs of byRow.values()) {
    const runs = paragraphs.flatMap((p) => children(p, 'r')).filter((r) => children(r, 't').length);
    const colors = runs.map((run) => children(children(run, 'rPr')[0], 'color')[0]);
    const first = colors[0];
    if (!first || !colors.every((el) => el && el.isEqualNode(first))) continue;
    for (const p of paragraphs) {
      const blockId = p.getAttribute('w14:paraId');
      if (
        !blockId ||
        [...p.children].some(
          (el) => el.namespaceURI !== word || !['r', 'pPr'].includes(el.localName),
        )
      )
        continue;
      const text = children(p, 'r')
        .flatMap((run) => children(run, 't'))
        .map((t) => t.textContent)
        .join('');
      if (
        !text ||
        text !== p.textContent ||
        ['br', 'tab', 'drawing', 'object', 'fldChar'].some(
          (k) => p.getElementsByTagNameNS(word, k).length,
        )
      )
        continue;
      const point = { kind: 'text', blockId, offset: 0 } as const;
      const result = await doc.format.apply(
        {
          target: { kind: 'selection', start: point, end: { ...point, offset: text.length } },
          inline: { color: null },
        },
        directStyle,
      );
      if (!result.success && result.failure.code !== 'NO_OP') check(result);
    }
  }
}
export async function applyTableDesign(
  doc: Doc,
  nodeId: string,
  item: GalleryItem,
  styleOptions: TableLook,
) {
  return cellGroup(doc, async () => {
    // Minimal DOCX files may not have a theme part. The previous preset
    // can then block XML capture. Temporarily use the unthemed grid within
    // the same transaction so cell-level formatting is still discoverable.
    const { owner } = await readTable(doc, nodeId).catch(async (e: unknown) => {
      if (
        !(e instanceof Error) ||
        !e.message.includes('Selected theme definitions are unavailable')
      )
        throw e;
      checkStyle(
        await doc.tables.applyPreset(
          { nodeId, preset: 'word.table-grid', styleOptions },
          directStyle,
        ),
      );
      return readTable(doc, nodeId);
    });
    await clearTablePaint(doc, nodeId, owner);
    checkStyle(
      await doc.tables.applyPreset({ nodeId, preset: item.id, styleOptions }, directStyle),
    );
  });
}

function shiftCells(table: Element, target: TableTarget, left: boolean) {
  const rows = children(table, 'tr');
  const grid = rows.map(gridCells);
  const { start, end } = target;
  for (const row of grid) {
    for (const c of row.values()) {
      const props = children(c, 'tcPr')[0];
      if (children(props, 'vMerge').length || val(children(props, 'gridSpan')[0]) > 1)
        throw new Error('merged grid');
    }
  }
  if (left) {
    for (const { rowIndex, columnIndex } of target.cells) {
      const cell = grid[rowIndex].get(columnIndex);
      if (!cell) throw new Error('missing cell');
      cell.remove();
    }
  } else {
    const count = end.rowIndex - start.rowIndex + 1;
    for (let col = start.columnIndex; col <= end.columnIndex; col++) {
      const column = grid.slice(start.rowIndex).map((r) => r.get(col));
      column.forEach((cell, i) => {
        if (!cell) throw new Error('missing cell');
        const next = column[i + count];
        if (next) cell.replaceWith(next.cloneNode(true));
        else {
          // Trailing empty cells preserve the positions of columns to the right.
          for (const child of [...cell.children]) if (child.localName !== 'tcPr') child.remove();
          cell.append(table.ownerDocument.createElementNS(word, 'w:p'));
        }
      });
    }
  }
}

// The V2 engine initially projects nested tables inserted through a native
// XML fragment as siblings. Its history restores from the actual package.
// Only replay our just-closed group, never a later edit or another undo step.
type NestedEdit = { ordinal: number; path: string; revision: string };
export type TableResult = string | void | NestedEdit;
export async function tableChange(doc: Doc, action: () => Promise<TableResult>) {
  const depth = (await doc.history.get()).undoDepth;
  const result = await action();
  if (!result || typeof result === 'string') return result;
  const history = await doc.history.get();
  if (
    history.undoDepth !== depth + 1 ||
    history.redoDepth ||
    (await doc.blocks.list({ limit: 1 })).revision !== result.revision
  )
    throw new Error('table changed');
  const undone = await doc.history.undo();
  if (undone.noop) throw new Error('cannot refresh table');
  const restored = await doc.history.redo();
  if (restored.noop) throw new Error('cannot restore table');
  const [table] = (await doc.blocks.list({ offset: result.ordinal, limit: 1 })).blocks;
  if (table?.nodeType !== 'table') throw new Error('missing table');
  return table.nodeId + result.path;
}

export function cellWidths(
  columns: readonly { columnIndex: number; widthPt?: number | null }[] | undefined,
  start: number,
  span: number,
) {
  const widths = Array.from(
    { length: span },
    (_, i) => columns?.find((c) => c.columnIndex === start + i)?.widthPt ?? 0,
  );
  if (widths.some((w) => w <= 0)) return;
  return { widths, total: widths.reduce((a, b) => a + b, 0) };
}
// Keep the table's total width stable. Otherwise the DOCX writer scales
// every column on export, including the width just entered in the ribbon.
export function resizedGrid(widths: number[], start: number, span: number, widthPt: number) {
  if (
    !Number.isFinite(widthPt) ||
    widthPt <= 0 ||
    span < 1 ||
    start < 0 ||
    start + span > widths.length ||
    widths.some((n) => !Number.isFinite(n) || n <= 0)
  )
    throw new Error('invalid grid width');
  const end = start + span;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const selected = sum(widths.slice(start, end));
  const delta = widthPt - selected;
  const result = widths.map((w, i) => (i >= start && i < end ? (w * widthPt) / selected : w));
  if (span === widths.length) return result;
  const next = end < widths.length ? end : start - 1;
  if (result[next] - delta >= 1) result[next] -= delta;
  else {
    const spare = sum(widths) - selected;
    if (spare <= delta) throw new Error('insufficient table width');
    for (let i = 0; i < result.length; i++)
      if (i < start || i >= end) result[i] *= (spare - delta) / spare;
  }
  return result;
}
// Preserve all old grid positions used by other rows. Word divides the
// physical width evenly, even if the original grid columns were unequal.
export function splitBoundaries(widths: number[], x: number, w: number, cols: number) {
  if (
    !Number.isInteger(cols) ||
    cols < 1 ||
    cols > 63 ||
    !widths.length ||
    widths.some((n) => !Number.isFinite(n) || n <= 0) ||
    x < 0 ||
    w < 1 ||
    x + w > widths.length
  )
    throw new Error('invalid grid');
  const before = [0];
  for (const width of widths) before.push(before[before.length - 1] + width);
  const width = before[x + w] - before[x];
  if (width < cols) throw new Error('columns too small');
  const edges = Array.from(
    { length: cols + 1 },
    (_, i) => before[x] + Math.round((width * i) / cols),
  );
  const after = [...new Set([...before, ...edges])].sort((a, b) => a - b);
  return {
    widths: after.slice(1).map((pos, i) => pos - after[i]),
    old: before.map((p) => after.indexOf(p)),
    cuts: edges.map((p) => after.indexOf(p)),
  };
}
function writeSpan(props: Element, count: number) {
  const current = children(props, 'gridSpan')[0];
  if (count === 1) {
    current?.remove();
    return;
  }
  const span = current ?? props.ownerDocument.createElementNS(word, 'w:gridSpan');
  span.setAttributeNS(word, 'w:val', String(count));
  if (!current)
    props.insertBefore(span, children(props, 'tcW')[0]?.nextSibling ?? props.firstChild);
}
export function blocksPerColumn(count: number, cols: number) {
  return Array.from(
    { length: cols },
    (_, i) => Math.floor(count / cols) + Number(i < count % cols),
  );
}
// Splitting one physical row adds continuation cells on either side.
// Never copy neighbouring paragraphs, nested tables or their identifiers.
function extendSplitRow(row: Element, x: number, count: number) {
  const xml = row.ownerDocument;
  const cells = gridCells(row);
  if (!cells.has(x)) throw new Error('missing split cell');
  const rowProps = children(row, 'trPr')[0];
  const height = children(rowProps, 'trHeight')[0];
  if (height && val(height))
    height.setAttributeNS(word, 'w:val', String(Math.ceil(val(height) / count)));
  const parts = Array.from(cells, ([column, tc]) => {
    let pr = children(tc, 'tcPr')[0];
    if (!pr) {
      pr = xml.createElementNS(word, 'w:tcPr');
      tc.prepend(pr);
    }
    if (!children(pr, 'vMerge').length) {
      const merge = xml.createElementNS(word, 'w:vMerge');
      merge.setAttributeNS(word, 'w:val', 'restart');
      const rest = [...pr.children].find(
        (e) => !['cnfStyle', 'tcW', 'gridSpan', 'hMerge'].includes(e.localName),
      );
      pr.insertBefore(merge, rest ?? null);
    } else if (column === x) throw new Error('unexpected vertical merge');
    return pr;
  });
  const fragment = xml.createDocumentFragment();
  for (let n = 1; n < count; n++) {
    const added = xml.createElementNS(word, 'w:tr');
    if (rowProps) added.append(rowProps.cloneNode(true));
    for (const pr of parts) {
      const cell = xml.createElementNS(word, 'w:tc');
      const props = pr.cloneNode(true) as Element;
      children(props, 'vMerge')[0].setAttributeNS(word, 'w:val', 'continue');
      cell.append(props, xml.createElementNS(word, 'w:p'));
      added.append(cell);
    }
    fragment.append(added);
  }
  row.after(fragment);
}
export async function splitGridCell(
  doc: Doc,
  nodeId: string,
  cell: Cell,
  rows: number,
  cols: number,
) {
  return editTable(doc, nodeId, (table) => {
    const xml = table.ownerDocument;
    const columns = children(children(table, 'tblGrid')[0], 'gridCol');
    const { columnIndex: x, rowIndex: y, colspan: w, rowspan } = cell;
    const h = rowspan === 1 ? rows : rowspan;
    const lines = children(table, 'tr');
    if (!Number.isInteger(rows) || rows <= 0 || h % rows || lines.length + h - rowspan > 32767)
      throw new Error('incompatible row count');
    const { widths, old, cuts } = splitBoundaries(
      columns.map((c) => val(c, 'w')),
      x,
      w,
      cols,
    );
    if (rowspan === 1 && rows > 1) extendSplitRow(lines[y], x, rows);
    const grid = children(table, 'tr').map(gridCells);
    if (widths.length !== columns.length) {
      for (const [i, column] of columns.entries()) {
        for (let n = old[i]; n < old[i + 1]; n++) {
          const part = column.cloneNode(true) as Element;
          part.setAttributeNS(word, 'w:w', String(widths[n]));
          column.before(part);
        }
        column.remove();
      }
      for (const [r, line] of grid.entries()) {
        for (const [k, tc] of line) {
          if (r >= y && r < y + h && k === x) continue;
          const props = children(tc, 'tcPr')[0];
          const count = val(children(props, 'gridSpan')[0]) || 1;
          const span = old[k + count] - old[k];
          if (span === count) continue;
          if (!span) throw new Error('misaligned grid');
          if (!props) tc.prepend(xml.createElementNS(word, 'w:tcPr'));
          writeSpan(children(tc, 'tcPr')[0], span);
        }
      }
    }
    for (let j = 0; j < h; j++) {
      const tc = grid[y + j].get(x);
      const props = children(tc, 'tcPr')[0];
      if (!tc || !props || (val(children(props, 'gridSpan')[0]) || 1) !== w)
        throw new Error('grid changed');
      const merge = children(props, 'vMerge')[0];
      if (h > 1 && !merge) throw new Error('different merge');
      if (h === rows) merge?.remove();
      else merge.setAttributeNS(word, 'w:val', j % (h / rows) ? 'continue' : 'restart');
      const content = [...tc.children].filter((c) => c !== props);
      const counts = blocksPerColumn(content.length, cols);
      for (const block of content) block.remove();
      let prev = tc;
      for (let i = 0; i < cols; i++) {
        const part = i ? xml.createElementNS(word, 'w:tc') : tc;
        const pr = i ? (props.cloneNode(true) as Element) : props;
        if (i) {
          part.append(pr);
          prev.after(part);
          prev = part;
        }
        writeSpan(pr, cuts[i + 1] - cuts[i]);
        const width = children(pr, 'tcW')[0];
        if (width) {
          width.setAttributeNS(word, 'w:type', 'dxa');
          width.setAttributeNS(
            word,
            'w:w',
            String(widths.slice(cuts[i], cuts[i + 1]).reduce((a, b) => a + b, 0)),
          );
        }
        part.append(...content.splice(0, counts[i]));
        if (part.lastElementChild?.localName !== 'p') part.append(xml.createElementNS(word, 'w:p'));
      }
    }
  });
}
