import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import { tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import type { wordDocument } from '../../ai/workspace-word';
import { wordFont } from '../../data/word-defaults';
import { isTableEquation, tableEquationValue } from '../problem-bank/table-equation';
import { formatEquationRuns, toLatex } from '../word-equation-edit';
import { equation } from '../word-insert';
import { appendWordCode, appendWordCodeRuns, codeCellHeight } from './word-prompt-code';
import { wordPromptInline } from './word-prompt-blocks';
import { promptPictures } from './word-prompt-image';
import { examplePaper, wordExampleLines } from '../../../../../lib/code/format';
import {
  answerColumnOffset,
  editableAnswerCell,
  isWrittenGrid,
} from '../problem-bank/written-grid';

export type WordAnswerTable = {
  original?: Element;
  content: NotebookProblemPublicTable;
  cells: Record<string, string>;
};

const children = (node: Element, name: string) =>
  Array.from(node.children).filter((n) => n.localName === name);
const fixedTag = (row: number, column: number) => `syntara.practice.fixed.${row}.${column}`;

// The original schema, never editable text in the document, identifies the answer cells.
export function answerTableCells(body: Element, content: NotebookProblemPublicTable) {
  const tables = children(body, 'tbl');
  const invalid = new Error('答题表格结构发生变化，请撤销表格修改后重试。');
  if (tables.length !== 1 || tables[0].getElementsByTagNameNS('*', 'tbl').length) throw invalid;
  const rows = children(tables[0], 'tr');
  if (rows.length !== content.rows.length + 1) throw invalid;
  const result = new Map<string, Element>();
  const offset = answerColumnOffset(content);
  for (const [i, row] of rows.entries()) {
    const cells = children(row, 'tc');
    if (cells.length !== content.columns.length + offset) throw invalid;
    for (const [j, cell] of cells.entries()) {
      const span = cell.getElementsByTagNameNS('*', 'gridSpan')[0];
      if (
        (span && span.getAttributeNS(cell.namespaceURI, 'val') !== '1') ||
        ['hMerge', 'vMerge'].some((name) => cell.getElementsByTagNameNS('*', name).length)
      )
        throw invalid;
      // A moved Word row can preserve the dimensions but change the grading key.
      const tag = cell
        .getElementsByTagNameNS('*', 'tag')[0]
        ?.getAttributeNS(cell.namespaceURI, 'val');
      if (tag?.startsWith('syntara.practice.fixed.') && tag !== fixedTag(i, j)) throw invalid;
      const column = content.columns[j - offset];
      if (editableAnswerCell(content, i - 1, j - offset)) {
        if (!children(cell, 'p').length || children(cell, 'sdt').length) throw invalid;
        result.set(tableCellKey(content.rows[i - 1].id, column.id), cell);
      }
    }
  }
  return result;
}

export async function insertAnswerTable(
  sheet: Awaited<ReturnType<typeof wordDocument>>,
  {
    content,
    cells,
    embeddedHeight,
    rowMinima,
    original: authoredTable,
    authoring = false,
  }: WordAnswerTable & { embeddedHeight?: number; rowMinima?: number[]; authoring?: boolean },
  width: number,
  restoring: boolean,
  picture = promptPictures(sheet),
) {
  const { body, doc, element: w } = sheet;
  const saved = restoring ? answerTableCells(body, content) : undefined;
  const written = isWrittenGrid(content);
  if (!authoring)
    for (const child of Array.from(body.children)) {
      if (written && child.localName === 'p') continue;
      if (child.localName !== 'sdt' && child.localName !== 'sectPr') child.remove();
    }
  const table = authoredTable ? doc.importNode(authoredTable, true) : w('tbl');
  const originalRows = authoredTable ? children(table, 'tr') : undefined;
  const mismatch = new Error('表格与题目版本不一致。');
  if (originalRows && originalRows.length !== content.rows.length + 1) throw mismatch;

  const offset = answerColumnOffset(content);
  const numberWidth = offset ? Math.min(640, Math.round(width * 0.11)) : 0;
  const count = content.columns.length;
  // Long substrate names need a wider fixed column than the reaction labels.
  const available = width - numberWidth;
  let labelWidth =
    written && count >= 4 && content.rows.some((row) => row.cells.c0?.length > 14)
      ? Math.floor(available * 0.32)
      : Math.floor(available / count);
  // Wrapping after a Python return can change the apparent program. Reserve
  // at least 24% for each answer column, then fit the entire example column
  // to a common size (Menlo advances about 6.02 twips per half point).
  const first = content.columns[0];
  // Keep parenthesized units together in a wide table of measurements.
  // Leave at least three quarters of the row for the numeric responses.
  if (!written && count >= 5 && first.role === 'given' && first.cellKind === 'text') {
    for (const label of [first.header, ...content.rows.map((row) => row.cells[first.id])]) {
      const unit = label?.match(/（[^（）\n]{1,6}）/u)?.[0];
      if (unit)
        labelWidth = Math.max(
          labelWidth,
          Math.min(Math.floor(available / 4), 300 + 240 * [...unit].length),
        );
    }
  }
  let codeSize = 21;
  const headerHeight = 500;
  const rowHeight = 630;
  let compactCode = false;
  if (
    !written &&
    (count === 2 || count === 3) &&
    first.role === 'given' &&
    first.cellKind === 'code'
  ) {
    let longest = 1;
    let height = headerHeight;
    for (const row of content.rows) {
      const lines = (row.cells[first.id] ?? '').split(/\r?\n/);
      height += Math.max(rowHeight, codeCellHeight(lines.length));
      for (const line of lines) longest = Math.max(longest, line.replaceAll('\t', '    ').length);
    }
    // A second page inside the answer editor also pushes the surrounding
    // question onto another sheet. Tighten only the supplied code examples.
    compactCode = embeddedHeight !== undefined && height > embeddedHeight;
    const maxWidth = Math.floor(available * (1 - 0.24 * (count - 1)));
    const padding = 310; // two 135-twip insets plus borders and rounding
    const advance = 6.03 * longest;
    labelWidth = Math.max(labelWidth, Math.min(maxWidth, Math.ceil(padding + 21 * advance)));
    codeSize = Math.max(17, Math.min(21, Math.floor((labelWidth - padding) / advance)));
  }
  const cellWidth = Math.floor((available - labelWidth) / Math.max(count - 1, 1));
  const widths = content.columns.map((_, i) => (i ? cellWidth : labelWidth));
  widths[count - 1] += available - labelWidth - cellWidth * (count - 1);
  if (offset) widths.unshift(numberWidth);
  if (!authoredTable) {
    const props = w('tblPr');
    const borders = w('tblBorders');
    for (const edge of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
      borders.append(w(edge, { val: 'single', sz: '6', color: '78818C' }));
    props.append(
      w('tblW', { type: 'dxa', w: String(width) }),
      borders,
      w('tblLayout', { type: 'fixed' }),
    );
    const grid = w('tblGrid');
    for (const size of widths) grid.append(w('gridCol', { w: String(size) }));
    table.append(props, grid);
  } else {
    // The response has inner margins. Fit only its private copy, retaining the
    // author's column ratios and leaving smaller tables at their authored width.
    const ns = table.namespaceURI;
    const grid = Array.from(table.getElementsByTagNameNS(ns, 'gridCol'));
    const sizes = grid.map((col) => Number(col.getAttributeNS(ns, 'w')));
    if (sizes.length === widths.length && sizes.every((size) => size > 0)) {
      const total = sizes.reduce((a, b) => a + b, 0);
      const fitted = Math.min(width, total);
      sizes.forEach((size, i) => {
        widths[i] = Math.round((size * fitted) / total);
      });
      widths[widths.length - 1] += fitted - widths.reduce((a, b) => a + b, 0);
      grid.forEach((col, i) => col.setAttributeNS(ns, 'w:w', String(widths[i])));
      const preferred = table.getElementsByTagNameNS(ns, 'tblW')[0];
      if (preferred?.getAttributeNS(ns, 'type') === 'dxa')
        preferred.setAttributeNS(ns, 'w:w', String(fitted));
    }
  }
  body.insertBefore(
    table,
    (authoring ? undefined : children(body, 'p')[0]) ?? children(body, 'sectPr')[0] ?? null,
  );

  for (let i = 0; i <= content.rows.length; i++) {
    const row = content.rows[i - 1];
    const label = !row ? '' : /^(?:\d{1,2}|[a-z])$/i.test(row.id) ? row.id : String(i);
    const tr = originalRows?.[i] ?? w('tr');
    const originalCells = originalRows ? children(tr, 'tc') : undefined;
    if (originalCells && originalCells.length !== widths.length) throw mismatch;
    const height = children(tr, 'trPr')[0]?.getElementsByTagNameNS(tr.namespaceURI, 'trHeight')[0];
    if (height && rowMinima?.[i])
      height.setAttributeNS(
        tr.namespaceURI,
        'w:val',
        String(Math.max(Number(height.getAttributeNS(tr.namespaceURI, 'val')) || 0, rowMinima[i])),
      );

    if (!authoredTable) {
      const rowProps = w('trPr');
      // Keep a wrapped heading together. Answer rows must grow and split
      // across pages, even when one cell alone is taller than the sheet.
      if (!i) rowProps.append(w('cantSplit'));
      const minimum = Math.max(i ? rowHeight : headerHeight, rowMinima?.[i] ?? 0);
      rowProps.append(w('trHeight', { val: String(minimum), hRule: 'atLeast' }));
      if (!i) rowProps.append(w('tblHeader'));
      tr.append(rowProps);
      table.append(tr);
    }
    for (const [j, size] of widths.entries()) {
      const column = content.columns[j - offset];
      const key = editableAnswerCell(content, i - 1, j - offset)
        ? tableCellKey(row.id, column.id)
        : undefined;
      const syntax = column?.cellKind === 'code' || column?.cellKind === 'python_value';
      const example = row && syntax && (column.role === 'given' || (!!column.answerRowIds && !key));
      const tc = originalCells?.[j] ?? w('tc');
      const inset = String(Math.min(135, Math.floor(size / 6)));
      // Keep authored runs in the original cells. Move the lock from the
      // answer slots to the printed cells without changing the table layout.
      const fixed =
        originalCells && !key && !tc.getElementsByTagNameNS('*', 'drawing').length
          ? Array.from(tc.getElementsByTagNameNS(tc.namespaceURI, 'p'))
          : [];
      if (originalCells)
        for (const child of Array.from(tc.children)) if (child.localName !== 'tcPr') child.remove();

      if (!authoredTable) {
        const cellProps = w('tcPr');
        cellProps.append(w('tcW', { type: 'dxa', w: String(size) }));
        if (!i) cellProps.append(w('shd', { val: 'clear', fill: 'EFF1F4' }));
        if (example && column.cellKind === 'code')
          cellProps.append(w('shd', { val: 'clear', fill: examplePaper.fill }));
        const margins = w('tcMar');
        margins.append(w('left', { w: inset, type: 'dxa' }), w('right', { w: inset, type: 'dxa' }));
        cellProps.append(margins, w('vAlign', { val: 'center' }));
        tc.append(cellProps);
        tr.append(tc);
      } else {
        const cellWidth = tc.getElementsByTagNameNS(tc.namespaceURI, 'tcW')[0];
        if (cellWidth?.getAttributeNS(tc.namespaceURI, 'type') === 'dxa')
          cellWidth.setAttributeNS(tc.namespaceURI, 'w:w', String(size));
      }
      const original = key && saved?.get(key);
      if (original) {
        for (const paragraph of children(original, 'p')) tc.append(paragraph);
        continue;
      }
      let target = tc;
      // In edit mode the toolbar can turn a blank back into printed text. Only numbering stays locked.
      if (authoring ? !column : !key) {
        const control = w('sdt');
        const lock = w('sdtPr');
        lock.append(
          w('lock', { val: 'sdtContentLocked' }),
          w('id', { val: String(73130000 + i * widths.length + j) }),
          w('tag', { val: fixedTag(i, j) }),
        );
        target = w('sdtContent');
        control.append(lock, target);
        tc.append(control);
        if (fixed.length) {
          target.append(...fixed);
          continue;
        }
      }
      const value = !column
        ? label
        : !row
          ? column.header
          : key
            ? (cells[key] ?? '')
            : (row.cells[column.id] ?? '');
      if (example) {
        appendWordCode(
          w,
          target,
          value.split(/\r?\n/),
          'python',
          compactCode && j === offset ? 'compact-cell' : 'cell',
          j === offset ? codeSize : 21,
        );
        continue;
      }
      const code = row && column && column.cellKind !== 'text' && (!written || !!key);
      const font = code ? (syntax ? examplePaper.font : 'Courier New') : 'Times New Roman';
      const sizePt = code || width < 6000 ? 11 : 12;
      for (const line of value.split(/\r?\n/)) {
        const p = w('p');
        target.append(p);
        const pr = w('pPr');
        const style = w('rPr');
        style.append(w('rFonts', { ascii: font, hAnsi: font, eastAsia: wordFont }));
        if (!row) style.append(w('b'));
        style.append(w('color', { val: '161D28' }), w('sz', { val: String(sizePt * 2) }));
        pr.append(w('spacing', { before: '40', after: '40', line: '280', lineRule: 'auto' }));
        if (!column || !row) pr.append(w('jc', { val: 'center' }));
        pr.append(style);
        p.append(pr);
        if (!line) continue;
        const appendMath = (source: string, given: boolean) => {
          const xml = (given ? equation(source, 'prompt') : equation(source))?.omml;
          if (!xml) return false;
          const math = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
          // A literal program or output may resemble a formula. Never
          // reinterpret a student's plain-text draft if its value would change.
          if (
            math.localName !== 'oMath' ||
            (!given && tableEquationValue(toLatex(math)) !== source)
          )
            return false;
          formatEquationRuns(math, { size: sizePt });
          p.append(doc.importNode(math, true));
          return true;
        };
        const appendText = (text: string) => {
          const run = w('r');
          const t = w('t');
          t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
          t.textContent = text;
          run.append(style.cloneNode(true), t);
          p.append(run);
        };
        if (key) {
          if (!isTableEquation(line) || !appendMath(line, false)) appendText(line);
          continue;
        }
        // Resolve only question-owned images. Never fetch URLs from a cell.
        const figure = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line);
        const asset =
          figure &&
          content.assets?.images?.find((img) => img.id === figure[2] && img.role !== 'explanation');
        if (asset) {
          p.append(
            await picture(
              { ...asset, alt: figure[1] || asset.alt },
              false,
              Math.max(1, size - 2 * Number(inset) - 30),
            ),
          );
          continue;
        }
        if (row && code && !written) {
          appendText(line);
          continue;
        }
        for (const run of wordPromptInline(line)) {
          if (run.type === 'math' && appendMath(run.value, true)) continue;
          if (run.type === 'code' || (row && syntax && !line.includes('`'))) {
            appendWordCodeRuns(w, p, wordExampleLines([run.value])[0], sizePt * 2);
          } else appendText(run.value);
        }
      }
    }
  }
  return table;
}
