import type { ReactNode } from 'react';
import { InlineReviewTables } from '../word-editor/WordResponseLayer';
import { problemSelectionMode } from '../../data/local-problem-grading';
import type { LocalProblem, LocalProblemAttempt } from '../../domain/models';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import { wordAttemptData } from './word-attempt-data';
import type { WordFields } from './word-fields';
import type { writtenGrid } from './written-grid';
import { wordSolutionOverview, wordSolutionTable } from './word-solution-data';
import { wordAttemptPanels } from './WordAttempt';
import { WordInlineBlanks } from './WordInlineBlanks';
import { wordSolutionPanels } from './WordSolution';
import './exam-word-sheet.css';

export function ExamScratchpad({
  scratch,
  draftKey,
  locale = 'zh-CN',
  hidden,
}: {
  scratch: Map<string, string>;
  draftKey: string;
  locale?: ProblemContentLanguage;
  hidden?: boolean;
}) {
  const label = locale === 'en-US' ? 'Scratch work' : '草稿';
  return (
    <label
      className="exam-scratchpad"
      key={draftKey}
      hidden={hidden}
      contentEditable={false}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onPaste={(event) => event.stopPropagation()}
    >
      <span>
        {label}
        <small>{locale === 'en-US' ? 'Not submitted' : '不提交'}</small>
      </span>
      <textarea
        aria-label={label}
        defaultValue={scratch.get(draftKey) ?? ''}
        onChange={({ currentTarget }) => {
          if (currentTarget.value) scratch.set(draftKey, currentTarget.value);
          else scratch.delete(draftKey);
        }}
      />
    </label>
  );
}

export function nextChoice(problem: LocalProblem, selectedIds: string[], id: string): string[] {
  if (problemSelectionMode(problem) === 'single') return [id];
  const selected = new Set(selectedIds);
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  return [...selected];
}

// Both readers keep the solution and its explanation (or a submission
// and its grading feedback) in the same flow as the original answer.
export function AnswerReview({
  solution,
  explanation,
}: {
  solution?: ReactNode;
  explanation?: ReactNode;
}) {
  return (
    <InlineReviewTables.Provider value>
      <div className="word-response-body">
        {solution}
        {explanation && <div className="hl-review-detail">{explanation}</div>}
      </div>
    </InlineReviewTables.Provider>
  );
}

export function wordReviewPanels({
  problem,
  fields,
  matrix,
  locale,
  replay,
  selectedIds,
  partLabel,
  overviewProblem,
}: {
  problem: LocalProblem;
  fields?: WordFields;
  matrix?: ReturnType<typeof writtenGrid>;
  locale: ProblemContentLanguage;
  replay?: LocalProblemAttempt;
  selectedIds?: string[];
  partLabel?: string;
  overviewProblem?: LocalProblem;
}) {
  if (replay) {
    return wordAttemptPanels({
      paperAttemptId: replay.id,
      problem,
      fields,
      matrix,
      locale,
      data: wordAttemptData(replay, problem, partLabel),
    });
  }
  const table = wordSolutionTable(problem, fields);
  const panels = wordSolutionPanels({
    inline: true,
    problem,
    locale,
    selectedIds,
    table,
    overview: overviewProblem && wordSolutionOverview(overviewProblem),
    overviewContent: overviewProblem?.publicContent,
  });
  if (fields?.inline && table) {
    panels.solution = (
      <section
        className="word-response word-solution"
        aria-label={locale === 'zh-CN' ? '参考答案' : 'Reference answer'}
      >
        <WordInlineBlanks
          content={fields.inline}
          values={fields.fromCells(table.cells)}
          locale={locale}
        />
      </section>
    );
  }
  return panels;
}
