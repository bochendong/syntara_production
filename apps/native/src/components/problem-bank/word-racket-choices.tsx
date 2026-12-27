import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import {
  parseRacketTableAnswer,
  racketTableAnswerSource,
  type RacketAnswerSpec,
} from '../../../../../lib/problem-bank/racket-answer';

// Other constants exercises use arbitrary strings, numbers and Racket forms.
// Only replace the editor for an explicit true/false statement table.
export function racketBooleanTable(content: Record<string, unknown>) {
  const table = content as NotebookProblemPublicTable;
  if (
    table.type === 'table' &&
    table.racketAnswer?.mode === 'constants' &&
    table.quickAnswers?.length === 2 &&
    table.quickAnswers.includes('true') &&
    table.quickAnswers.includes('false') &&
    table.columns.length === 2 &&
    table.columns.some((c) => c.role === 'given' && c.id === 'statement') &&
    table.columns.some((c) => c.role === 'answer') &&
    table.rows.every((row) => row.cells.statement?.trim())
  )
    return table;
}

export function racketBooleanDraft(
  table: NotebookProblemPublicTable,
  spec: RacketAnswerSpec,
  code: string,
) {
  try {
    const { cells } = parseRacketTableAnswer(table, spec, code);
    // Do not overwrite comments, custom definitions or an unfinished edit.
    if (
      code === racketTableAnswerSource(table, spec, cells) &&
      Object.values(cells).every((value) => value === 'true' || value === 'false')
    )
      return cells;
  } catch {
    // Hand-written drafts stay in the editor, including invalid code.
  }
}

export function RacketChoices({
  table,
  spec,
  cells,
  disabled,
  update,
}: {
  table: NotebookProblemPublicTable;
  spec: RacketAnswerSpec;
  cells?: Record<string, string>;
  disabled: boolean;
  update: (next: string) => void;
}) {
  const column = table.columns.find((c) => c.role === 'answer')!;
  return (
    <div className="word-racket-choices">
      {table.rows.map((row) => {
        const key = row.id + ':' + column.id;
        return (
          <div key={key} role="group" aria-label={row.cells.statement}>
            <span>{row.cells.statement}</span>
            {cells &&
              ['true', 'false'].map((value) => (
                <button
                  type="button"
                  className="native-problem-choice"
                  key={value}
                  disabled={disabled}
                  aria-pressed={cells[key] === value}
                  onClick={() =>
                    update(
                      racketTableAnswerSource(table, spec, {
                        ...cells,
                        [key]: cells[key] === value ? '' : value,
                      }),
                    )
                  }
                >
                  {value}
                </button>
              ))}
          </div>
        );
      })}
    </div>
  );
}
