import type {
  NotebookProblemPublicTable,
  NotebookProblemPublicFillBlank,
  NotebookProblemGradingFillBlank,
  NotebookProblemGradingTable,
} from '../../../../../lib/problem-bank/schema';
import { readAnswerSize } from '../../../../../lib/word-answer-size';
import { tableAnswerKeys, tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import { withFields, type WordFill, type WordField } from '../../../../../lib/word-question';

type Grid = { id: string; value: string }[][];
type Json = Record<string, unknown>;
type Answer = { acceptedAnswers: string[]; tolerance?: number; points?: number };
export type BankFields = {
  cells?: Map<string, string>;
  fixedLayout: boolean;
  fixedPoints: boolean;
  checks: Set<string>;
};

function field(id: string, key?: Answer): WordField {
  return {
    id,
    points: key?.points ?? 1,
    answer: key?.acceptedAnswers[0],
    aliases: key?.acceptedAnswers.slice(1),
    tolerance: key?.tolerance,
  };
}

// Keep the bank's stable row/column and blank IDs, including non-numeric IDs.
// Only the private grading data contains the keys and per-field scores.
export function bindFields(
  bindings: Map<string, BankFields>,
  piece: Json,
  grade: Json,
  stem: string,
  after: string,
  grid?: Grid,
) {
  const meta: BankFields = { fixedLayout: false, fixedPoints: false, checks: new Set() };
  bindings.set(stem, meta);
  let fields: WordField[];
  if (grid) {
    const table = piece as NotebookProblemPublicTable;
    const keys = new Map(
      ((grade as NotebookProblemGradingTable).cells ?? []).map((k) => [
        tableCellKey(k.rowId, k.colId),
        k,
      ]),
    );
    const cells = new Map<string, string>();
    meta.cells = cells;
    meta.fixedLayout = !!(
      table.tablePracticeMode ||
      table.expressionWorkspace ||
      table.racketAnswer ||
      Object.keys(table.answerOptions ?? {}).length
    );
    meta.fixedPoints = grade.scoring === 'complete_rows';
    table.rows.forEach((row, i) =>
      table.columns.forEach((col, j) => {
        const id = tableCellKey(row.id, col.id);
        cells.set(grid[i + 1][j].id, id);
        if (keys.get(id)?.matcher === 'run_check') meta.checks.add(id);
      }),
    );
    fields = tableAnswerKeys(table).map((id) => field(id, keys.get(id)));
  } else {
    const blank = piece as NotebookProblemPublicFillBlank;
    const keys = new Map(
      ((grade as NotebookProblemGradingFillBlank).blanks ?? []).map((k) => [k.id, k]),
    );
    meta.fixedPoints = !!blank.memoryDiagram;
    meta.fixedLayout = !!(
      blank.racketAnswer ||
      piece.handoutFieldOptions ||
      piece.handoutChoiceStatements ||
      blank.memoryDiagram ||
      blank.blankLayout === 'figure' ||
      blank.blankLayout === 'fields' ||
      grade.answerVariants ||
      Object.values(blank.translations ?? {}).some((t) => t?.stemTemplate) ||
      blank.blanks.some((b) => b.figurePosition || !blank.stemTemplate.includes('{{' + b.id + '}}'))
    );
    fields = blank.blanks.map(({ id }) => field(id, keys.get(id)));
  }
  return withFields(
    {
      kind: grid ? 'table' : 'fill',
      stem,
      after,
      answerSize: readAnswerSize(piece.handoutAnswerSize),
      points: 0,
      fields: [],
    },
    fields,
  );
}

function saveKey(key: Answer, f: WordField) {
  if (f.answer !== undefined || f.aliases?.length)
    key.acceptedAnswers = [f.answer ?? '', ...(f.aliases ?? [])];
  if (key.points !== undefined || f.points !== 1) key.points = f.points;
  if (f.tolerance !== undefined) key.tolerance = f.tolerance;
  else delete key.tolerance;
}

export function saveGridFields(
  table: NotebookProblemPublicTable,
  grading: NotebookProblemGradingTable,
  q: WordFill,
) {
  const fields = new Map(q.fields.map((f) => [f.id, f]));
  const allowed = new Set(
    table.rows.flatMap((row) => table.columns.map((column) => tableCellKey(row.id, column.id))),
  );
  if (fields.size !== q.fields.length || q.fields.some((f) => !allowed.has(f.id)))
    throw Error('答题格与表格不匹配。');
  if (!fields.size || fields.size > 160) throw Error('请保留 1 至 160 个答题格。');
  const original = new Set(tableAnswerKeys(table));
  for (const column of table.columns) {
    const ids = table.rows
      .filter((row) => fields.has(tableCellKey(row.id, column.id)))
      .map((row) => row.id);
    column.role = ids.length ? 'answer' : 'given';
    if (ids.length && ids.length < table.rows.length) column.answerRowIds = ids;
    else delete column.answerRowIds;
  }
  const cells = (grading.cells ?? []).filter((k) => fields.has(tableCellKey(k.rowId, k.colId)));
  const keys = new Map(cells.map((k) => [tableCellKey(k.rowId, k.colId), k]));
  for (const [id, f] of fields) {
    let key = keys.get(id);
    if (!key) {
      if (
        original.has(id) &&
        f.answer === undefined &&
        !f.aliases?.length &&
        f.points === 1 &&
        f.tolerance === undefined
      )
        continue;
      const [rowId, colId] = id.split(':');
      key = { rowId, colId, matcher: 'normalized_exact', acceptedAnswers: [] };
      cells.push(key);
    }
    saveKey(key, f);
  }
  if (cells.length || grading.cells) grading.cells = cells;
  for (const translation of Object.values(table.translations ?? {})) {
    if (translation?.tableCells)
      translation.tableCells = translation.tableCells.filter(
        (k) => !fields.has(tableCellKey(k.rowId, k.colId)),
      );
  }
}

export function saveBlankFields(
  piece: Json,
  grade: Json,
  q: WordFill,
  text: string,
  initial: string,
) {
  const blank = piece as NotebookProblemPublicFillBlank;
  const grading = grade as NotebookProblemGradingFillBlank;
  const ids = (s: string) => Array.from(s.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g), (m) => m[1]);
  const expected = ids(initial).filter(
    (id) => !blank.blanks.some((b) => b.id === id) || q.fields.some((f) => f.id === id),
  );
  for (const f of q.fields) if (!blank.blanks.some((b) => b.id === f.id)) expected.push(f.id);
  if (
    !q.fields.length ||
    q.fields.length > 32 ||
    JSON.stringify(ids(text).sort()) !== JSON.stringify(expected.sort())
  )
    throw Error('填空标记已变化，请在「题目」中设置空位。');
  const keys = grading.blanks ?? [];
  const retained = keys.filter((k) => q.fields.some((f) => f.id === k.id));
  blank.blanks = q.fields.map((f) => {
    let key = retained.find((k) => k.id === f.id);
    if (!key && (f.answer !== undefined || f.points !== 1 || f.aliases?.length)) {
      key = { id: f.id, acceptedAnswers: [], caseSensitive: false };
      retained.push(key);
    }
    if (key) {
      if (!f.answer?.trim()) throw Error('请补全填空题的标准答案。');
      if (f.tolerance !== key.tolerance)
        key.matcher = f.tolerance !== undefined ? 'numeric_tolerance' : 'normalized_exact';
      saveKey(key, f);
    }
    return blank.blanks.find((b) => b.id === f.id) ?? { id: f.id };
  });
  if (retained.length || grading.blanks) grading.blanks = retained;
}
