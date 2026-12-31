import { blankScoreFraction } from '../../../../../lib/problem-bank/blank-answer-variants';
import type {
  NotebookProblemGradingFillBlank,
  NotebookProblemGradingTable,
  NotebookTableCellGrading,
} from '../../../../../lib/problem-bank/schema';
import {
  syncedAttemptAnswer,
  syncedAttemptResult,
} from '../../../../../lib/problem-bank/synced-attempt';
import {
  matchTableCellLocally,
  scoreTableAnswers,
  tableCellKey,
} from '../../../../../lib/problem-bank/table-problem';
import { gradeLocalProblem } from '../../data/local-problem-grading';
import { inkAnnotations } from '../../../../../lib/problem-bank/ink-annotations';
import { gradeLocalPart, type LocalPartAnswer } from '../../data/multipart-problem';
import type { LocalProblem, LocalProblemAttempt } from '../../domain/models';

type RecordValue = Record<string, unknown>;

/** A reopened choice may have a newer unsubmitted draft. Never grade it from an older selection. */
export function matchesGradedChoice(attempt: LocalProblemAttempt | undefined, selection: string[]) {
  if (
    !attempt ||
    attempt.result?.event ||
    !['passed', 'partial', 'failed'].includes(attempt.status)
  )
    return false;
  const saved = attempt.answer.selectedOptionIds;
  return (
    attempt.answer.kind === 'choice' &&
    Array.isArray(saved) &&
    selection.length > 0 &&
    selection.length === saved.length &&
    selection.every((id) => saved.includes(id))
  );
}
type AttemptAnswer = LocalPartAnswer & { hasImages?: boolean; sourceCode?: string };
export type WordAttemptData = {
  answer: AttemptAnswer;
  result: RecordValue;
  status: string;
  score: number | null;
  marks: Record<string, boolean | undefined>;
  missing: boolean;
};

function record(value: unknown): RecordValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {};
}

function savedAnswer(raw: RecordValue): AttemptAnswer {
  // Sync knows all supported text fields, including legacy answers without kind.
  // On the original device we can also show the actual images or ink.
  const answer: AttemptAnswer = syncedAttemptAnswer(raw);
  if (record(raw.drawing).sketch) answer.drawing = raw.drawing as LocalPartAnswer['drawing'];
  if (typeof raw.wordDocx === 'string' && raw.wordDocx) answer.wordDocx = raw.wordDocx;
  if (Array.isArray(raw.images)) {
    answer.images = raw.images.filter((image) => {
      const url = record(image).dataUrl;
      return typeof url === 'string' && url.startsWith('data:image/');
    });
  }
  const ink = record(raw.handwriting);
  if (Array.isArray(ink.strokes) || Array.isArray(ink.pages)) {
    answer.handwriting = raw.handwriting as LocalPartAnswer['handwriting'];
  }
  return answer;
}

// Remove non-public cases before syncedAttemptResult discards their visibility
// flags. In particular, a secret test run also uses the caseResults field.
function publicResult(value: unknown): RecordValue {
  const raw = record(value);
  const result = { ...raw };
  // Explanation text can contain the answer key. History only shows the
  // feedback recorded for this submission.
  delete result.analysis;
  for (const key of ['caseResults', 'publicCases']) {
    if (!Array.isArray(raw[key])) continue;
    result[key] =
      raw.runTarget === 'secret'
        ? []
        : raw[key].filter((item) => {
            const test = record(item);
            return (
              test.hidden !== true &&
              test.secret !== true &&
              test.visibility !== 'hidden' &&
              test.visibility !== 'secret'
            );
          });
  }
  if (raw.serverCodeResult) result.serverCodeResult = publicResult(raw.serverCodeResult);
  if (Array.isArray(raw.parts)) result.parts = raw.parts.map(publicResult);
  return result;
}

function tableMark(cell: NotebookTableCellGrading, value: string) {
  const keys = cell.acceptedAnswers;
  if (!Array.isArray(keys) || !keys.length || keys.some((key) => typeof key !== 'string')) return;
  const direct = matchTableCellLocally(cell, value);
  if (direct !== null) return direct;
  // Never run a check or replay submitted Python in history. Signed decimal
  // integer literals can be compared exactly without invoking Python.
  if (cell.matcher !== 'python_value') return;
  const literals = [value, ...keys].map((text) => text.trim());
  if (literals.every((text) => /^-?(?:0|[1-9]\d*)$/.test(text))) {
    const [actual, ...accepted] = literals.map((text) => (text === '-0' ? '0' : text));
    return accepted.includes(actual);
  }
}

function blankMarks(
  problem: LocalProblem,
  blanks: Record<string, string>,
  score: number | null,
  label?: string,
) {
  const spec = problem.grading as NotebookProblemGradingFillBlank;
  if (!Array.isArray(spec.blanks) || !spec.blanks.length) return [];
  const variants =
    Array.isArray(spec.answerVariants) && spec.answerVariants.length ? spec.answerVariants : [null];
  const candidates = variants.map((variant) => {
    const marks = spec.blanks.map((blank) => {
      const id = blank.id;
      const acceptedAnswers = variant ? [variant[id]] : blank.acceptedAnswers;
      if (
        !Array.isArray(acceptedAnswers) ||
        !acceptedAnswers.length ||
        acceptedAnswers.some((text) => typeof text !== 'string')
      )
        return;
      if (!Object.hasOwn(blanks, id)) return false;
      const grading = { blanks: [{ ...blank, acceptedAnswers }] };
      // Standalone blanks and multipart blanks have different normalization rules.
      const grade =
        label === undefined
          ? gradeLocalProblem({ ...problem, grading }, { kind: 'blanks', blanks })
          : gradeLocalPart(
              problem,
              {
                label,
                points: 1,
                dependsOn: [],
                type: 'fill_blank',
                prompt: '',
                content: problem.publicContent,
                grading,
              },
              { blanks },
            );
      return grade.status === 'passed';
    });
    return { marks, fraction: blankScoreFraction(spec.blanks, marks) };
  });
  // A variant describes a complete answer. Mixing individual matches across
  // variants would mark mutually inconsistent answers as correct.
  const best = Math.max(...candidates.map((candidate) => candidate.fraction));
  if (score !== null && Math.abs(score - best) > 0.001) return [];
  const winners = candidates.filter((candidate) => candidate.fraction === best);
  return spec.blanks.map(({ id }, i) => {
    const value = winners[0].marks[i];
    return [
      id,
      winners.every((candidate) => candidate.marks[i] === value) ? value : undefined,
    ] as const;
  });
}

function itemMarks(
  problem: LocalProblem,
  answer: AttemptAnswer,
  result: RecordValue,
  status: string,
  score: number | null,
  label?: string,
) {
  const marks = new Map<string, boolean>();
  if ((problem.type === 'table' || problem.type === 'fill_blank') && Array.isArray(result.cells)) {
    for (const item of result.cells) {
      const { key, correct } = record(item);
      if (typeof key === 'string' && typeof correct === 'boolean') marks.set(key, correct);
    }
  }
  if (problem.type === 'table' && answer.cells) {
    const grading = problem.grading as NotebookProblemGradingTable;
    if (Array.isArray(grading.cells)) {
      const saved = new Map(marks);
      for (const cell of grading.cells) {
        const key = tableCellKey(cell.rowId, cell.colId);
        if (marks.has(key)) continue;
        const correct = tableMark(cell, answer.cells[key] ?? '');
        if (correct !== undefined) marks.set(key, correct);
      }
      // The current key may have changed since submission. Keep historical
      // verdicts, but suppress a reconstruction that contradicts the saved score.
      if (
        score !== null &&
        grading.cells.every((cell) => marks.has(tableCellKey(cell.rowId, cell.colId))) &&
        Math.abs(score - scoreTableAnswers(grading, marks).fraction) > 0.001
      )
        return Object.fromEntries(saved);
    }
  }
  if (problem.type === 'fill_blank' && answer.blanks) {
    for (const [id, correct] of blankMarks(problem, answer.blanks, score, label)) {
      if (correct !== undefined && !marks.has(id)) marks.set(id, correct);
    }
  }
  if (problem.type === 'choice' && answer.selectedOptionIds) {
    // An unselected option gets no badge, including any missed correct options.
    const correct = problem.grading.correctOptionIds;
    for (const id of answer.selectedOptionIds) {
      if (status === 'passed') marks.set(id, true);
      else if (problem.publicContent.selectionMode !== 'multiple' && status === 'failed')
        marks.set(id, false);
      else if (Array.isArray(correct) && correct.length) marks.set(id, correct.includes(id));
    }
  }
  return Object.fromEntries(marks);
}

/** Only read this submission. A part never inherits an adjacent answer or the parent's grade. */
export function wordAttemptData(
  attempt: LocalProblemAttempt,
  problem: LocalProblem,
  label?: string,
): WordAttemptData {
  const parts = record(attempt.answer.parts);
  const raw =
    label === undefined ? attempt.answer : Object.hasOwn(parts, label) ? record(parts[label]) : {};
  const root = record(attempt.result);
  const partResults = Array.isArray(root.parts) ? root.parts : [];
  const detail =
    label === undefined ? root : record(partResults.find((item) => record(item).label === label));
  const event =
    typeof root.event === 'string'
      ? root.event
      : ['solution_viewed', 'hidden_tests_viewed', 'answer_reset'].includes(attempt.kind)
        ? attempt.kind
        : undefined;
  const missing =
    label !== undefined && (!Object.keys(raw).length || (!event && detail.submissions === 0));
  const savedStatus = label === undefined ? attempt.status : detail.status;
  const status = !missing && !event && typeof savedStatus === 'string' ? savedStatus : 'pending';
  const graded = ['passed', 'partial', 'failed'].includes(status);
  const savedScore = label === undefined ? attempt.score : detail.score;
  const score =
    graded && typeof savedScore === 'number' && Number.isFinite(savedScore) ? savedScore : null;
  const answer = missing ? {} : savedAnswer(raw);
  const result: RecordValue = missing ? {} : (syncedAttemptResult(publicResult(detail)) ?? {});
  if (!missing && detail.wordInk && answer.images?.length) {
    result.wordInk = true;
    result.annotations = inkAnnotations(detail.annotations, answer.images.length);
  }
  if (event) result.event = event;
  return {
    answer,
    result,
    status,
    score,
    marks: graded ? itemMarks(problem, answer, result, status, score, label) : {},
    missing,
  };
}
