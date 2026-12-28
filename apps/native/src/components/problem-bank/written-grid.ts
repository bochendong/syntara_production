import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import type { LocalizableProblemContent } from '../../../../../lib/problem-bank/i18n';

// A short answer can ask for both a matrix and an explanation. Mark only
// locally constructed grids. Imported tables must never unlock extra text.
const written = new WeakSet<NotebookProblemPublicTable>();
const alternateLabels = new WeakMap<NotebookProblemPublicTable, NotebookProblemPublicTable[]>();
export const isWrittenGrid = (table: NotebookProblemPublicTable) => written.has(table);
export const writtenNotes = 'explanation';
type Cells = Record<string, string>;

function columns(line: string) {
  return line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((value) => value.trim());
}

// Match complete empty matrices, not tables of observations with missing data.
// Other question types, mixed given/answer rows and ambiguous grids stay intact.
export function writtenGrid(content: Record<string, unknown>) {
  const grid = parseGrid(content);
  if (!grid) return;
  const { translations } = content as LocalizableProblemContent;
  // A draft from another language contains that version's protected labels.
  // Accept only complete grids from this question with the same dimensions.
  const alternatives = Object.values(translations ?? {}).flatMap((variant) => {
    if (!variant?.stem || variant.stem === content.stem) return [];
    const table = parseGrid({ type: content.type, stem: variant.stem })?.table;
    return table &&
      table.rows.length === grid.table.rows.length &&
      table.columns.length === grid.table.columns.length
      ? [table]
      : [];
  });
  if (alternatives.length) alternateLabels.set(grid.table, alternatives);
  return grid;
}

function parseGrid(content: Record<string, unknown>) {
  if (content.type !== 'short_answer' || typeof content.stem !== 'string') return;
  const stem = content.stem.trim();
  if (!stem.includes('|') || /^\s*(?:~~~|\x60{3})/m.test(stem)) return;
  const lines = stem.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*\|.*\|\s*$/.test(line));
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
    !divider.every((v) => /^:?-{3,}:?$/.test(v))
  )
    return;
  const marker = rows[0][1];
  if (
    !/^(待填写|待填|To be filled|Fill in|Blank)$/i.test(marker) &&
    !(marker === '' && /\b(?:fill in|complete the table|write .{1,12} where)\b/i.test(prompt))
  )
    return;
  if (
    rows.some(
      (row) => !row[0] || row.length !== header.length || row.slice(1).some((v) => v !== marker),
    )
  )
    return;
  const table: NotebookProblemPublicTable = {
    type: 'table',
    stem: prompt,
    columns: header.map((label, i) => ({
      id: 'c' + i,
      header: label,
      cellKind: 'text',
      role: i ? 'answer' : 'given',
    })),
    rows: rows.map(([label], i) => ({ id: String(i + 1), cells: { c0: label } })),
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
// Only the public text answer goes to history, grading and sync. Rebuild
// labels from the protected schema, never from a student's exported DOCX.
export function writtenGridText(table: NotebookProblemPublicTable, cells: Cells) {
  let filled = false;
  const rows = table.rows.map((row) =>
    line(
      table.columns.map((column) => {
        if (column.role === 'given') return row.cells[column.id];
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
    if (parts.length !== table.columns.length || parts[0] !== row.cells.c0) return;
    for (const [j, column] of table.columns.entries()) {
      if (column.role === 'answer')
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
