import { useCallback, useContext, useState, useSyncExternalStore } from 'react';
import { Check, Copy, Play, X } from 'lucide-react';
import { runPythonRowsInBrowser } from '../../../../../lib/client/browser-python';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import {
  tableAnswerColumns,
  tableCellKey,
  tableRowCode,
  tableRunResultText,
} from '../../../../../lib/problem-bank/table-problem';
import {
  AnswerTableContext,
  answerCell,
  editAnswerCell,
} from '../word-editor/answer-table-session';
import { answerColumnOffset } from './written-grid';
import './word-table-actions.css';

export function WordTableActions({
  table,
  locale,
  results,
  disabled,
}: {
  table: NotebookProblemPublicTable;
  locale: 'zh-CN' | 'en-US';
  results?: Array<{ key: string; correct: boolean }>;
  disabled?: boolean;
}) {
  const zh = locale === 'zh-CN';
  const session = useContext(AnswerTableContext)?.session;
  const subscribe = useCallback(
    (update: () => void) => session?.instance.ui.selection.observe(update) ?? (() => {}),
    [session],
  );
  const cell = useSyncExternalStore(
    subscribe,
    () => (session ? answerCell(session) : undefined),
    () => undefined,
  );
  const [busy, setBusy] = useState(false);
  const [runs, setRuns] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const columns = tableAnswerColumns(table);
  const copy = columns.length > 1 && table.rows.length > 1;
  const quick = columns.some((col) => col.cellKind === 'output')
    ? [...new Set(table.quickAnswers ?? ['ERROR', 'NOTHING'])]
    : [];
  const runnable = results && table.runnable;
  if (!copy && !quick.length && !runnable && !results?.length) return null;

  const row = cell && table.rows[cell.rowIndex - 1];
  const offset = answerColumnOffset(table);
  const column = cell && table.columns[cell.columnIndex - offset];
  const label =
    row &&
    cell &&
    (!offset
      ? row.cells[table.columns[0].id]
      : /^(?:\d{1,2}|[a-z])$/i.test(row.id)
        ? row.id
        : String(cell.rowIndex));
  const result =
    row && column && results?.find((item) => item.key === tableCellKey(row.id, column.id));
  const code = row && runnable && tableRowCode(table, row.id);
  const locked = disabled || busy || !row || !column;
  async function edit(value?: string) {
    if (locked || !session || !cell) return;
    setBusy(true);
    setError('');
    try {
      await editAnswerCell(session, cell, value);
    } catch {
      setError(
        zh
          ? '请先结束公式编辑并选中一个作答格。'
          : 'Finish editing the equation and select one answer cell.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    if (locked || !code || !row) return;
    setBusy(true);
    setError('');
    try {
      const [run] = await runPythonRowsInBrowser({
        rows: [{ id: row.id, code }],
        setup: table.setupCode,
        files: (table.files ?? []).filter((file) => file.role !== 'expected_output'),
      });
      if (run) {
        const output =
          run.errorType || column?.cellKind === 'output'
            ? tableRunResultText(run)
            : (run.value ?? tableRunResultText(run));
        setRuns((previous) => ({ ...previous, [row.id]: output }));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="word-table-actions"
      role="group"
      aria-label={zh ? '作答格操作' : 'Answer cell actions'}
      onMouseDown={(event) => {
        if ((event.target as Element).closest('button')) event.preventDefault();
      }}
    >
      <span>
        {label
          ? zh
            ? `第 ${label} 行`
            : `Row ${label}`
          : zh
            ? '选择作答格'
            : 'Select an answer cell'}
        {label && columns.length > 1 && column?.header && ` · ${column.header}`}
      </span>
      {result &&
        (result.correct ? (
          <Check size={15} color="#147644" aria-label={zh ? '答对' : 'Correct'} />
        ) : (
          <X size={15} color="#b42318" aria-label={zh ? '答错' : 'Incorrect'} />
        ))}
      {quick.map((answer) => (
        <button
          type="button"
          key={answer}
          title={answer}
          disabled={locked || column?.cellKind !== 'output'}
          onClick={() => void edit(answer)}
        >
          {zh && answer === 'ERROR' ? '报错' : zh && answer === 'NOTHING' ? '无输出' : answer}
        </button>
      ))}
      {copy && (
        <button
          type="button"
          disabled={locked || !cell || cell.rowIndex < 2}
          onClick={() => void edit()}
        >
          <Copy size={13} aria-hidden="true" />
          {zh ? '复制上一行' : 'Copy previous row'}
        </button>
      )}
      {runnable && (
        <button type="button" disabled={locked || !code} onClick={() => void run()}>
          <Play size={13} aria-hidden="true" />
          {zh ? '运行这一行' : 'Run this row'}
        </button>
      )}
      {error ? (
        <span role="alert">{error}</span>
      ) : (
        runnable &&
        row &&
        Object.hasOwn(runs, row.id) && (
          <pre role="status" title={runs[row.id]}>
            {runs[row.id].replace(/\r?\n/g, ' ↵ ')}
          </pre>
        )
      )}
    </div>
  );
}
