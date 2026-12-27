import { problemSelectionMode } from '../../data/local-problem-grading';
import type { LocalProblem, LocalProblemAttempt } from '../../domain/models';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import { wordAttemptData } from './word-attempt-data';
import type { WordFields } from './word-fields';
import { wordSolutionOverview, wordSolutionTable } from './word-solution-data';
import { wordAttemptPanels } from './WordAttempt';
import { WordInlineBlanks } from './WordInlineBlanks';
import { wordSolutionPanels } from './WordSolution';

export function nextChoice(problem: LocalProblem, selectedIds: string[], id: string): string[] {
  if (problemSelectionMode(problem) === 'single') return [id];
  const selected = new Set(selectedIds);
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  return [...selected];
}

export function wordReviewPanels({
  problem,
  fields,
  locale,
  replay,
  selectedIds,
  partLabel,
  overviewProblem,
}: {
  problem: LocalProblem;
  fields?: WordFields;
  locale: ProblemContentLanguage;
  replay?: LocalProblemAttempt;
  selectedIds?: string[];
  partLabel?: string;
  overviewProblem?: LocalProblem;
}) {
  if (replay) {
    return wordAttemptPanels({
      problem,
      fields,
      locale,
      data: wordAttemptData(replay, problem, partLabel),
    });
  }
  const table = wordSolutionTable(problem, fields);
  const panels = wordSolutionPanels({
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
