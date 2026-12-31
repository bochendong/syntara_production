import { isTableAnswerCell } from '../../../../../lib/problem-bank/table-problem';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import type { LocalizableProblemContent } from '../../../../../lib/problem-bank/i18n';

// A short answer can ask for both a matrix and an explanation. Mark only
// locally constructed grids. Imported tables must never unlock extra text.
const written = new WeakSet<NotebookProblemPublicTable>();
const iterationHeader = /^(?:iteration (?:number|#)|迭代(?:次数|编号|序号|轮次))$/i;
const alternateLabels = new WeakMap<NotebookProblemPublicTable, NotebookProblemPublicTable[]>();
export const isWrittenGrid = (table: NotebookProblemPublicTable) => written.has(table);
export const writtenNotes = 'explanation';
type Cells = Record<string, string>;

// A trace already has a (usually zero-based) iteration column. A second
// ordinal to the left would label the initial state "1" and shift every row.
export function answerColumnOffset(table: NotebookProblemPublicTable) {
  const first = table.columns[0];
  if (!first) return 1;
  if (isWrittenGrid(table) && iterationHeader.test(first.header)) return 0;
  // A supplied print number can start at 2 after the first example. A second
  // synthetic index in front of it would give the same row two different numbers.
  if (
    first.role === 'given' &&
    /^(?:print number|iteration|pass|blank|输出序号|轮次|趟次|趟数|空位)$/i.test(first.header) &&
    table.rows.every((row) => /^\d+$/.test(row.cells[first.id] ?? ''))
  )
    return 0;
  return 1;
}

// A Word question may mix printed cells and blanks in the same column.
export function editableAnswerCell(
  table: NotebookProblemPublicTable,
  rowIndex: number,
  columnIndex: number,
) {
  const row = table.rows[rowIndex];
  const column = table.columns[columnIndex];
  return (
    !!row &&
    !!column &&
    isTableAnswerCell(column, row.id) &&
    (!isWrittenGrid(table) || !Object.hasOwn(row.cells, column.id))
  );
}

function columns(line: string) {
  return line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((value) => value.trim());
}

export function writtenGrid(content: Record<string, unknown>, originalStem?: unknown) {
  const grid = parseGrid(content);
  if (!grid) return;
  const { translations } = content as LocalizableProblemContent;
  // A draft from another language contains that version's protected labels.
  // Accept only complete grids from this question with the same dimensions.
  const variants = new Set([
    originalStem,
    ...Object.values(translations ?? {}).map((v) => v?.stem),
  ]);
  const alternatives = [...variants].flatMap((stem) => {
    if (!stem || stem === content.stem) return [];
    const table = parseGrid({ type: content.type, stem })?.table;
    return table &&
      table.rows.length === grid.table.rows.length &&
      table.columns.length === grid.table.columns.length &&
      table.rows.every((_, i) =>
        table.columns.every(
          (_, j) => editableAnswerCell(table, i, j) === editableAnswerCell(grid.table, i, j),
        ),
      )
      ? [table]
      : [];
  });
  if (alternatives.length) alternateLabels.set(grid.table, alternatives);
  return grid;
}

function parseGrid(content: Record<string, unknown>) {
  if (content.type !== 'short_answer' || typeof content.stem !== 'string') return;
  const stem = content.stem.trim();
  if (!stem.includes('|')) return;
  const lines = stem.split(/\r?\n/);
  // Python setup code belongs in the locked question. Never interpret a
  // table inside a string/example, or an unclosed fence, as a response area.
  let fence = '';
  let start = -1;
  for (const [i, line] of lines.entries()) {
    const mark = /^\s*(~{3,}|\x60{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = '';
    } else if (mark) fence = mark;
    else if (/^\s*\|.*\|\s*$/.test(line)) {
      start = i;
      break;
    }
  }
  if (start < 1) return;
  let end = start;
  while (end < lines.length && /^\s*\|.*\|\s*$/.test(lines[end])) end++;
  const prompt = [...lines.slice(0, start), ...lines.slice(end)].join('\n').trim();
  if (!prompt || prompt.includes('|')) return;
  const [header, divider, ...rows] = lines.slice(start, end).map(columns);
  if (
    !rows.length ||
    header.length < 2 ||
    header.length > 6 ||
    header.some((v) => !v) ||
    divider.length !== header.length ||
    !divider.every((v) => /^:?-{3,}:?$/.test(v)) ||
    rows.some((row) => row.length !== header.length)
  )
    return;
  // Mixed data and blanks are common in *reference* tables. Only enable
  // partial completion for explicit iteration traces and translation tasks.
  const trace =
    iterationHeader.test(header[0]) &&
    /(?:\biteration\b|迭代)/i.test(prompt) &&
    rows.every((row) => !row[0] || /^\d+$/.test(row[0]));
  const logic =
    header.length === 2 &&
    /^(?:propositional logic|命题逻辑)$/i.test(header[0]) &&
    /python/i.test(header[1]) &&
    /(?:translate|翻译|转换)/i.test(prompt) &&
    rows.every((row) => !!row[0]);
  const marker = rows[0][1];
  const uniform =
    (/^(待填写|待填|To be filled|Fill in|Blank)$/i.test(marker) ||
      (marker === '' &&
        /(?:\b(?:fill in|complete the table|write .{1,12} where)\b|填(?:写|入|满)|完成.{0,6}表格|写.{0,3}X)/i.test(
          prompt,
        ))) &&
    rows.every((row) => row[0] && row.slice(1).every((v) => v === marker));
  if (!trace && !logic && !uniform) return;
  const blanks = rows.map((row) =>
    row.map((value, j) =>
      uniform ? j > 0 : /^(?:|\{\{[\w-]+\}\}|待填写|待填|To be filled|Fill in|Blank)$/i.test(value),
    ),
  );
  if (!blanks.some((row) => row.includes(true))) return;
  const table: NotebookProblemPublicTable = {
    type: 'table',
    stem: prompt,
    columns: header.map((label, i) => ({
      id: 'c' + i,
      header: label,
      cellKind: logic && i === 1 ? 'code' : 'text',
      role: blanks.some((row) => row[i]) ? 'answer' : 'given',
    })),
    rows: rows.map((row, i) => ({
      id: String(i + 1),
      cells: Object.fromEntries(
        row.flatMap((value, j) => (blanks[i][j] ? [] : [['c' + j, value]])),
      ),
    })),
    quickAnswers: [],
  };
  written.add(table);
  return { prompt, table };
}

function line(values: string[]) {
  return '| ' + values.join(' | ') + ' |';
}
function heading(table: NotebookProblemPublicTable) {
  return [line(table.columns.map((c) => c.header)), line(table.columns.map(() => '---'))];
}

// Some official solutions store a trace as JSON lines or a single sentence.
// Only project a complete numeric record onto the matching variables. Leave
// the source untouched if the labels, given values or number of rows differ.
export function traceReference(content: Record<string, unknown>, answer: string) {
  if (!/^(?:\{|At the end of iteration )/.test(answer)) return;
  const table = parseGrid(content)?.table;
  if (!table || !iterationHeader.test(table.columns[0].header)) return;
  const keys = ['iteration', ...table.columns.slice(1).map((c) => c.header.replaceAll('\x60', ''))];
  if (new Set(keys).size !== keys.length || keys.some((k) => !/^[a-z_]\w*$/i.test(k))) return;
  const single =
    /^At the end of iteration (\d+), \x60(\w+) = (-?\d+)\x60 and \x60(\w+) = (-?\d+)\x60\.$/.exec(
      answer,
    );
  let rows: Record<string, unknown>[];
  if (single) {
    rows = [
      {
        iteration: Number(single[1]),
        [single[2]]: Number(single[3]),
        [single[4]]: Number(single[5]),
      },
    ];
  } else {
    try {
      rows = answer.split(/\r?\n/).map((line) => JSON.parse(line));
    } catch {
      return;
    }
  }
  if (
    rows.length > table.rows.length ||
    table.rows.slice(rows.length).some((row) => Object.keys(row.cells).length)
  )
    return;
  const result = heading(table);
  for (const [i, record] of rows.entries()) {
    if (
      !record ||
      typeof record !== 'object' ||
      Array.isArray(record) ||
      Object.keys(record).length !== keys.length ||
      keys.some(
        (k, j) =>
          !Number.isSafeInteger(record[k]) ||
          (!editableAnswerCell(table, i, j) &&
            table.rows[i].cells[table.columns[j].id] !== String(record[k])),
      )
    )
      return;
    result.push(line(keys.map((k) => String(record[k]))));
  }
  return result.join('\n');
}
// Only the public text answer goes to history, grading and sync. Rebuild
// labels from the protected schema, never from a student's exported DOCX.
export function writtenGridText(table: NotebookProblemPublicTable, cells: Cells) {
  let filled = false;
  const rows = table.rows.map((row, i) =>
    line(
      table.columns.map((column, j) => {
        if (!editableAnswerCell(table, i, j)) return row.cells[column.id];
        const value = cells[row.id + ':' + column.id]?.trim() ?? '';
        if (value) filled = true;
        return value
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('|', '&#124;')
          .replaceAll('\n', '<br>');
      }),
    ),
  );
  const notes = cells[writtenNotes]?.trim() ?? '';
  return filled
    ? [[...heading(table), ...rows].join('\n'), notes].filter(Boolean).join('\n\n')
    : notes;
}

export function writtenGridCells(table: NotebookProblemPublicTable, text: string): Cells {
  const lines = text.split('\n');
  for (const candidate of [table, ...(alternateLabels.get(table) ?? [])]) {
    const result = readGrid(candidate, lines);
    if (result) return result;
  }
  return { [writtenNotes]: text };
}

function readGrid(table: NotebookProblemPublicTable, lines: string[]) {
  if (!heading(table).every((v, i) => lines[i] === v)) return;
  const values: Cells = {};
  for (const [index, row] of table.rows.entries()) {
    const raw = lines[index + 2];
    if (!raw?.startsWith('|') || !raw.endsWith('|')) return;
    const parts = columns(raw);
    if (parts.length !== table.columns.length) return;
    for (const [j, column] of table.columns.entries()) {
      if (!editableAnswerCell(table, index, j)) {
        if (parts[j] !== row.cells[column.id]) return;
      } else
        values[row.id + ':' + column.id] = parts[j]
          .replaceAll('<br>', '\n')
          .replaceAll('&#124;', '|')
          .replaceAll('&lt;', '<')
          .replaceAll('&amp;', '&');
    }
  }
  values[writtenNotes] = lines
    .slice(table.rows.length + 2)
    .join('\n')
    .trimStart();
  return values;
}
