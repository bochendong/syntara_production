import { useState } from 'react';
import { Check, Copy, Play, X } from 'lucide-react';
import { AnswerSelect } from './answer-select';
import { ProblemRichText, ProblemTitleText } from './problem-rich-text';
import { InlineCode, CodeBlock, Console } from '../../../../../lib/code';
import { isTableEquation } from './table-equation';
import {
  isTableAnswerCell,
  tableAnswerColumns,
  tableCellKey,
  tableRowCode,
  tableRunResultText,
  tableSetupNeedsDisplay,
} from '../../../../../lib/problem-bank/table-problem';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import { runPythonRowsInBrowser } from '../../../../../lib/client/browser-python';
import { TableExpressionWorkspace } from '../../../../../components/problem-bank/table-expression-workspace';
import './native-table-answer.css';

const chineseOptions: Record<string, string> = {
  constant: '常数',
  linear: '线性',
  quadratic: '二次',
  other: '其他',
  'slower than quadratic': '比二次更慢',
  yes: '是',
  no: '否',
  run: '正常运行',
  error: '报错',
};

function tableLabel(text: string) {
  return /[$\\`]/.test(text) ? <ProblemTitleText content={text} forceInlineMath /> : text;
}

function tableValue(
  content: NotebookProblemPublicTable,
  column: NotebookProblemPublicTable['columns'][number],
  value: string,
) {
  if (!value && column.role === 'answer') return '—';
  if (column.cellKind === 'code' || column.cellKind === 'python_value')
    return (
      <pre>
        <InlineCode code={value} language={content.racketAnswer ? 'racket' : 'python'} />
      </pre>
    );
  // The output is a literal, even if Python printed a math delimiter.
  if (column.cellKind === 'output') return <Console>{value}</Console>;
  if (column.role === 'given') {
    const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(value);
    const asset =
      image && content.assets?.images?.find((i) => i.id === image[2] && i.role !== 'explanation');
    if (asset && /^data:image\/(?:png|webp|jpeg|gif|svg\+xml)[;,]/i.test(asset.src))
      return (
        <img className="native-table-figure" src={asset.src} alt={image[1] || asset.alt || ''} />
      );
    if (value.includes('`')) return <ProblemRichText content={value} />;
  }
  const math = !value.includes('$') && isTableEquation(value) ? '$' + value + '$' : value;
  return <pre>{tableLabel(math)}</pre>;
}

export function NativeTableAnswer({
  content,
  values,
  onChange,
  results,
  disabled,
  locale,
  reference = false,
  allowRun = true,
}: {
  content: NotebookProblemPublicTable;
  values: Record<string, string>;
  onChange: (cells: Record<string, string>) => void;
  results?: Array<{ key: string; correct: boolean }>;
  disabled?: boolean;
  locale: 'zh-CN' | 'en-US';
  reference?: boolean;
  allowRun?: boolean;
}) {
  const zh = locale === 'zh-CN';
  const [runs, setRuns] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const answerColumns = tableAnswerColumns(content);
  // Keep the row/column relationship of a compact value matrix visible
  // on the paper. Long code cells still need the stacked layout.
  const matrix =
    content.columns.length === 3 &&
    !content.answerOptions &&
    content.columns.every((column) => column.cellKind === 'text' && column.header.length <= 16) &&
    content.rows.every((row) => Object.values(row.cells).every((cell) => cell.length <= 16));
  const wide = !reference && content.columns.length > 2 && !matrix;
  const romanRows = content.rows.every(({ id }) => /^[ivx]{1,4}$/i.test(id));
  async function run(rowId: string) {
    if (!allowRun) return;
    const code = tableRowCode(content, rowId);
    if (!code) return;
    try {
      const [result] = await runPythonRowsInBrowser({
        rows: [{ id: rowId, code }],
        setup: content.setupCode,
        files: (content.files ?? []).filter((file) => file.role !== 'expected_output'),
      });
      if (result)
        setRuns((previous) => ({
          ...previous,
          [rowId]: result.errorType
            ? tableRunResultText(result)
            : (result.value ?? tableRunResultText(result)),
        }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div
      className="native-table-answer"
      data-compact={answerColumns.length > 2 || undefined}
      data-wide={wide || undefined}
    >
      {allowRun && content.expressionWorkspace && !reference ? (
        <TableExpressionWorkspace content={content} />
      ) : null}
      {!reference && tableSetupNeedsDisplay(content) && (
        <CodeBlock className="native-table-setup" code={content.setupCode ?? ''} />
      )}
      <div className="native-table-scroll">
        <table>
          <thead>
            <tr>
              <th className="native-table-index">
                <span className="sr-only">{zh ? '行' : 'Row'}</span>
              </th>
              {content.columns.map((column) => (
                <th key={column.id} scope="col" data-kind={column.cellKind} data-role={column.role}>
                  {tableLabel(column.header)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {content.rows.map((row, index) => (
              <tr key={row.id}>
                <th scope="row" className="native-table-index">
                  <span className="native-table-row-label">
                    {romanRows || /^(?:\d{1,2}|[a-z])$/i.test(row.id) ? row.id : index + 1}
                  </span>
                  {allowRun && !reference && results && content.runnable && (
                    <button
                      type="button"
                      onClick={() => void run(row.id)}
                      className="native-table-icon-button"
                      title={zh ? '运行这一行' : 'Run this row'}
                      aria-label={zh ? '运行这一行' : 'Run this row'}
                    >
                      <Play size={13} aria-hidden="true" />
                    </button>
                  )}
                  {!reference && index > 0 && answerColumns.length > 1 && !disabled && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...values,
                          ...Object.fromEntries(
                            answerColumns
                              .filter(
                                (column) =>
                                  isTableAnswerCell(column, row.id) &&
                                  isTableAnswerCell(column, content.rows[index - 1].id),
                              )
                              .map((column) => [
                                tableCellKey(row.id, column.id),
                                values[tableCellKey(content.rows[index - 1].id, column.id)] ?? '',
                              ]),
                          ),
                        })
                      }
                      className="native-table-icon-button"
                      title={zh ? '复制上一行' : 'Copy previous row'}
                      aria-label={zh ? '复制上一行' : 'Copy previous row'}
                    >
                      <Copy size={13} aria-hidden="true" />
                    </button>
                  )}
                </th>
                {content.columns.map((column) => {
                  // The paper can stack the same cells without duplicating controls or draft keys.
                  const caption = wide && (
                    <span className="native-table-caption" aria-hidden="true">
                      {tableLabel(column.header)}
                    </span>
                  );
                  const editable = isTableAnswerCell(column, row.id);
                  const result =
                    editable &&
                    results?.find((item) => item.key === tableCellKey(row.id, column.id));
                  const verdict = result && (
                    <span className="native-table-verdict" data-mark={result.correct}>
                      {result.correct ? (
                        <Check size={14} aria-label={zh ? '答对' : 'Correct'} />
                      ) : (
                        <X size={14} aria-label={zh ? '答错' : 'Incorrect'} />
                      )}
                    </span>
                  );
                  if (!editable || reference) {
                    const value = !editable
                      ? (row.cells[column.id] ?? '')
                      : (values[tableCellKey(row.id, column.id)] ?? '');
                    return (
                      <td
                        key={column.id}
                        className="native-table-given"
                        data-kind={column.cellKind}
                      >
                        {caption}
                        {tableValue(content, column, value)}
                        {verdict}
                      </td>
                    );
                  }
                  return (
                    <td key={column.id} className="native-table-answer-cell">
                      {caption}
                      <div className="native-table-input-wrap">
                        {content.answerOptions?.[tableCellKey(row.id, column.id)] ? (
                          <AnswerSelect
                            label={`${index + 1} · ${column.header}`}
                            options={content.answerOptions[tableCellKey(row.id, column.id)].map(
                              (value) => ({
                                value,
                                label: zh ? (chineseOptions[value.toLowerCase()] ?? value) : value,
                              }),
                            )}
                            placeholder={zh ? '请选择…' : 'Choose an answer…'}
                            disabled={disabled}
                            value={values[tableCellKey(row.id, column.id)] ?? ''}
                            onChange={(value) =>
                              onChange({ ...values, [tableCellKey(row.id, column.id)]: value })
                            }
                          />
                        ) : (
                          <textarea
                            aria-label={`${index + 1} ${column.header}`}
                            data-kind={column.cellKind}
                            disabled={disabled}
                            value={values[tableCellKey(row.id, column.id)] ?? ''}
                            onChange={(event) =>
                              onChange({
                                ...values,
                                [tableCellKey(row.id, column.id)]: event.target.value,
                              })
                            }
                            spellCheck={false}
                            autoCapitalize="off"
                            autoCorrect="off"
                            rows={Math.min(
                              8,
                              Math.max(
                                column.cellKind === 'output' ? 3 : 1,
                                (values[tableCellKey(row.id, column.id)] ?? '').split('\n').length,
                              ),
                            )}
                          />
                        )}
                      </div>
                      {verdict}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {Object.entries(runs).map(([rowId, output]) => (
        <Console className="native-table-run-output" key={rowId}>
          {rowId} · {output}
        </Console>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
