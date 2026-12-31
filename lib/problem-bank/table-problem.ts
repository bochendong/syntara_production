import { parseNumericScalar } from './numeric-answer';
import { samePythonFragment } from './blank-answer-variants';
import type {
  NotebookProblemPublicTable,
  NotebookProblemGradingTable,
  NotebookTableCellGrading,
  NotebookTableColumn,
} from './schema';

/** 表格题的格子 key：answer.cells / result.cells 都用它。 */
export function tableCellKey(rowId: string, colId: string): string {
  return `${rowId}:${colId}`;
}

export function scoreTableAnswers(
  grading: NotebookProblemGradingTable,
  verdicts: ReadonlyMap<string, boolean>,
) {
  const completeRows = grading.scoring === 'complete_rows';
  const units = new Map<string | number, { correct: boolean; weight: number }>();
  for (const [index, cell] of grading.cells.entries()) {
    const key = tableCellKey(cell.rowId, cell.colId);
    const unit = completeRows ? cell.rowId : index;
    units.set(unit, {
      correct: (units.get(unit)?.correct ?? true) && verdicts.get(key) === true,
      weight: completeRows ? 1 : cell.points && cell.points > 0 ? cell.points : 1,
    });
  }
  let correct = 0;
  let points = 0;
  let available = 0;
  for (const unit of units.values()) {
    available += unit.weight;
    if (unit.correct) {
      correct += 1;
      points += unit.weight;
    }
  }
  return { correct, total: units.size, fraction: available > 0 ? points / available : 0 };
}

export function tableReferenceValues(grading: NotebookProblemGradingTable): Record<string, string> {
  return Object.fromEntries(
    grading.cells.flatMap(({ rowId, colId, acceptedAnswers }) =>
      acceptedAnswers.length ? [[tableCellKey(rowId, colId), acceptedAnswers[0]]] : [],
    ),
  );
}

export function tableAnswerColumns(content: NotebookProblemPublicTable): NotebookTableColumn[] {
  return content.columns.filter((column) => column.role === 'answer');
}

/** Keep execution setup available to the runner without repeating code already in the prompt. */
export function tableSetupNeedsDisplay(
  content: Pick<NotebookProblemPublicTable, 'stem' | 'setupCode' | 'expressionWorkspace'>,
): boolean {
  if (content.expressionWorkspace) return false;
  const setup = content.setupCode?.trim();
  if (!setup) return false;
  const blocks = [...content.stem.matchAll(/```(?:python|py)?\s*\n([\s\S]*?)```/g)].map((match) =>
    match[1].trim(),
  );
  const normalize = (code: string) =>
    code
      .split(/\r?\n/)
      // The translated placeholder is prose. Match it only as a standalone
      // omitted docstring, preserving every executable line and literal.
      .map((line) => line.trimEnd().replace(/^(\s*""")文档字符串被省略。$/, '$1DOCSTRING OMITTED.'))
      .filter((line) => line.trim())
      .join('\n');
  return normalize(blocks.join('\n\n')) !== normalize(setup);
}

export function isTableAnswerCell(column: NotebookTableColumn, rowId: string) {
  return column.role === 'answer' && (!column.answerRowIds || column.answerRowIds.includes(rowId));
}

export function tableAnswerKeys(content: NotebookProblemPublicTable): string[] {
  const columns = tableAnswerColumns(content);
  return content.rows.flatMap((row) =>
    columns
      .filter((column) => isTableAnswerCell(column, row.id))
      .map((column) => tableCellKey(row.id, column.id)),
  );
}

/** 一行里第一个 code 格，就是这一行要运行的片段。 */
export function tableRowCode(content: NotebookProblemPublicTable, rowId: string): string | null {
  const row = content.rows.find((item) => item.id === rowId);
  const column = content.columns.find(
    (item) => !isTableAnswerCell(item, rowId) && item.cellKind === 'code',
  );
  const code = row && column ? row.cells[column.id] : undefined;
  return code?.trim() ? code : null;
}

/** print 输出的比较方式：去掉行尾空格和末尾空行。 */
export function normalizeTableOutput(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

/**
 * Racket/HtDP 表达式的比较形式：去掉 ; 注释，空白折叠，括号内侧不留空格，
 * [ ] 当作 ( )，#true/#t、#false/#f 当作 true/false。字符串字面量原样保留。
 */
export function normalizeSexp(value: string): string {
  const tokens: string[] = [];
  let atom = '';
  const flush = () => {
    if (!atom) return;
    tokens.push(
      (
        { '#t': 'true', '#true': 'true', '#f': 'false', '#false': 'false' } as Record<
          string,
          string
        >
      )[atom] ?? atom,
    );
    atom = '';
  };
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === '"') {
      flush();
      let end = i + 1;
      while (end < value.length && value[end] !== '"') end += value[end] === '\\' ? 2 : 1;
      tokens.push(value.slice(i, end + 1));
      i = end;
    } else if (char === ';') {
      flush();
      while (i < value.length && value[i] !== '\n') i += 1;
    } else if (/\s/.test(char)) {
      flush();
    } else if ('()[]'.includes(char)) {
      flush();
      tokens.push(char === '[' ? '(' : char === ']' ? ')' : char);
    } else {
      atom += char;
    }
  }
  flush();
  return tokens.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

function isKeyword(value: string, keyword: 'ERROR' | 'NOTHING') {
  return value.trim().toUpperCase().startsWith(keyword);
}

/**
 * 不需要 Python 就能判的格子在这里判；python_value / run_check 返回 null，交给服务器运行。
 * ERROR 开头算写了 ERROR（后面的原因不卡分）。
 */
export function matchTableCellLocally(
  cell: NotebookTableCellGrading,
  answer: string,
): boolean | null {
  const trimmed = answer.trim();
  if (!trimmed) return false;
  if (cell.acceptedAnswers.some((accepted) => isKeyword(accepted, 'ERROR'))) {
    if (isKeyword(trimmed, 'ERROR')) return true;
  }
  if (cell.acceptedAnswers.some((accepted) => accepted.trim().toUpperCase() === 'NOTHING')) {
    if (trimmed.toUpperCase() === 'NOTHING') return true;
  }
  if (isKeyword(trimmed, 'ERROR') || trimmed.toUpperCase() === 'NOTHING') return false;
  if (cell.matcher === 'run_check') return null;
  const tolerance = cell.tolerance;
  if (tolerance !== undefined) {
    const actual = parseNumericScalar(trimmed);
    if (
      actual != null &&
      cell.acceptedAnswers.some((value) => {
        const expected = parseNumericScalar(value);
        return expected != null && Math.abs(actual - expected) <= tolerance;
      })
    )
      return true;
  }
  if (cell.matcher === 'python_value') return null;
  if (cell.matcher === 'python_tokens')
    return cell.acceptedAnswers.some((accepted) => samePythonFragment(trimmed, accepted));
  if (cell.matcher === 'sexp') {
    const normalized = normalizeSexp(trimmed);
    return cell.acceptedAnswers.some((accepted) => normalizeSexp(accepted) === normalized);
  }
  if (cell.matcher === 'normalized_exact') {
    const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
    return cell.acceptedAnswers.some((accepted) => normalize(accepted) === normalize(trimmed));
  }
  const output = normalizeTableOutput(answer);
  return cell.acceptedAnswers.some((accepted) => normalizeTableOutput(accepted) === output);
}

/** 一行代码真跑出来的结果，写成和学生答案同样的格式。 */
export function tableRunResultText(run: { stdout: string; errorType?: string | null }): string {
  if (run.errorType) return `ERROR (${run.errorType})`;
  const output = normalizeTableOutput(run.stdout);
  return output || 'NOTHING';
}
