import { readAnswerSize } from '../../../../lib/word-answer-size';
import type { LocalProblem, LocalProblemAttempt } from '../domain/models';
import type { PrintedParts } from './handout-printed-parts';
import type { HandoutInkGrade } from './handout-exam';
import type { HandoutStore } from './handout-practice-store';
import type { LocalProblemAnswer } from './local-problem-grading';
import {
  aggregatePartResults,
  gradeLocalPart,
  multipartParts,
  partAnswerHasContent,
  partShares,
  type LocalPartAnswer,
  type LocalProblemPart,
  type LocalPartResult,
} from './multipart-problem';

// One exercise, one durable Word anchor. The inline reader and the full
// exam use the same labels, grading keys and multipart submission shape.
export function multipartHandoutProblem(
  problem: LocalProblem,
  { stem, parts }: PrintedParts,
  images: { id: string; src: string }[],
): LocalProblem {
  const teacherSize = readAnswerSize(problem.publicContent.handoutAnswerSize);
  const total = parts.every((part) => part.points)
    ? parts.reduce((sum, part) => sum + (part.points ?? 0), 0)
    : undefined;
  return {
    ...problem,
    type: 'multipart',
    publicContent: {
      type: 'multipart',
      stem: stem.replace('@@figure@@', '').trim(),
      handoutConverted: true,
      assets: { images },
      parts: parts.map(({ label, points, dependsOn, type, stem, classification, answerSize }) => ({
        label,
        points,
        dependsOn: dependsOn ?? [],
        content: {
          type,
          stem,
          handoutAnswerSize: teacherSize ?? answerSize,
          ...(classification && {
            stemTemplate: [
              stem,
              ...classification.statements.map((line, i) => line + ' {{' + (i + 1) + '}}'),
            ].join('\n\n'),
            handoutChoiceStatements: classification.statements,
            handoutStatementOptions: classification.options,
            blanks: classification.statements.map((_, i) => ({
              id: String(i + 1),
              answerKind: 'text',
            })),
          }),
        },
      })),
    },
    grading: {
      type: 'multipart',
      points: total,
      parts: parts.map(({ label, type, referenceAnswer, analysis, classification }) => ({
        label,
        grading: {
          type,
          referenceAnswer,
          analysis,
          blanks: classification?.answers.map((value, i) => ({
            id: String(i + 1),
            acceptedAnswers: [value],
          })),
        },
      })),
    },
  };
}

export function handoutPartRecords(records: LocalProblemAttempt[], label: string, first: boolean) {
  return records.filter((record) => {
    // The former whole-answer draft and submissions are available once,
    // under the first question's history, never as one part's current answer.
    if (record.answer.kind !== 'parts') return first;
    const labels = record.result?.submittedLabels;
    return Array.isArray(labels)
      ? labels.includes(label)
      : Object.hasOwn(record.answer.parts ?? {}, label);
  });
}

export function handoutPartDraft(
  answer: LocalProblemAnswer | undefined,
  { label, type }: LocalProblemPart,
): LocalProblemAnswer {
  const part = answer?.kind === 'parts' ? answer.parts[label] : undefined;
  if (type === 'fill_blank') return { kind: 'blanks', blanks: part?.blanks ?? {} };
  if (type === 'table')
    return { kind: 'table', cells: part?.cells ?? {}, wordDocx: part?.wordDocx };
  return { ...part, kind: 'text', text: part?.text ?? '' };
}

export function partValue(answer: LocalProblemAnswer): LocalPartAnswer {
  if (answer.kind !== 'text' && answer.kind !== 'blanks' && answer.kind !== 'table')
    throw Error('作答类型不匹配。');
  const { kind: _kind, ...draft } = answer;
  return draft;
}

export function writeHandoutPart(
  store: HandoutStore,
  id: string,
  label: string,
  answer: LocalProblemAnswer,
) {
  const current = store.readDraft(id);
  store.writeDraft(id, {
    kind: 'parts',
    parts: { ...(current?.kind === 'parts' && current.parts), [label]: partValue(answer) },
  });
}

// Written exercises have a reference solution, not a local grading rule.
// Carry earlier submissions forward without submitting edits in other parts.
export async function submitHandoutParts(
  store: HandoutStore,
  problem: LocalProblem,
  drafts: Record<string, LocalPartAnswer>,
  inkGrades?: ReadonlyMap<string, HandoutInkGrade>,
) {
  const parts = multipartParts(problem);
  const shares = partShares(parts);
  const previous = store.attempts(problem.id).find((a) => a.answer.kind === 'parts');
  const submitted = previous?.answer.parts as Record<string, LocalPartAnswer> | undefined;
  const prior = previous?.result?.parts as LocalPartResult[] | undefined;
  const answers = { ...submitted };
  const labels: string[] = [];
  const now = Date.now();
  const results = parts.map((part, i): LocalPartResult => {
    const { label } = part;
    const before = prior?.find((r) => r.label === label);
    const draft = drafts[label];
    if (!partAnswerHasContent(draft))
      return before ?? { label, share: shares[i], status: 'pending', score: 0, submissions: 0 };
    labels.push(label);
    answers[label] = draft;
    const ink = inkGrades?.get(label);
    const grade =
      ink ?? (part.type === 'fill_blank' ? gradeLocalPart(problem, part, draft) : undefined);
    return {
      label,
      share: shares[i],
      ...(ink && { wordInk: true, annotations: ink.annotations }),
      status: grade?.status ?? 'pending',
      score: grade?.score ?? 0,
      feedback: grade?.feedback,
      submissions: (before?.submissions ?? 0) + 1,
      gradedAt: now,
    };
  });
  if (!labels.length) throw Error('请先作答。');
  const current = store.readDraft(problem.id);
  const feedback =
    labels
      .map((label) => inkGrades?.get(label)?.feedback)
      .filter(Boolean)
      .join('\n') || '作答已保存';
  const overall =
    results.some((r) => r.wordInk) && results.every((r) => r.status !== 'pending')
      ? aggregatePartResults(results)
      : undefined;
  const saved = await store.saveProblemAttempt({
    problemId: problem.id,
    answer: { kind: 'parts', parts: answers },
    status: overall?.status ?? 'pending',
    score: overall?.score ?? null,
    feedback,
    result: {
      feedback,
      autoGraded: !!overall,
      gradingProvider: 'handout',
      parts: results,
      submittedLabels: labels,
    },
  });
  // Rebase sibling drafts on the new attempt, including explicitly cleared text.
  if (current?.kind === 'parts') {
    const other = Object.entries(current.parts).filter(([key]) => !labels.includes(key));
    if (other.length)
      store.writeDraft(problem.id, {
        kind: 'parts',
        parts: { ...answers, ...Object.fromEntries(other) },
      });
  }
  return saved;
}
