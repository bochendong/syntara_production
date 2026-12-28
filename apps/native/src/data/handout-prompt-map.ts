import type { LessonExercise, LessonRow } from './handout-exam';
import { applyCalculusScan } from './handout-calculus-repairs';
import { promptImages } from './handout-prompt-images';
import { handoutPrompts, graphPrompts, type HandoutPrompt } from './handout-prompts';
import { logicPrompts } from './handout-prompts-logic';
import { mat136aPrompts } from './handout-prompts-mat136a';
import { mat136bPrompts } from './handout-prompts-mat136b';

const prompts: Record<string, HandoutPrompt> = {
  ...handoutPrompts,
  ...graphPrompts,
  ...logicPrompts,
  ...mat136aPrompts,
  ...mat136bPrompts,
};

export async function matchesScan(src: string, expected: string) {
  if (!expected || !src.startsWith('data:image/')) return false;
  const bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const fingerprint = Array.from(new Uint8Array(hash, 0, 12), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  return fingerprint === expected;
}

export async function originalPrompt(id: string, src: string) {
  if (Object.hasOwn(prompts, id) && (await matchesScan(src, promptImages[id]))) return prompts[id];
}

// An answer table sometimes owns the Word anchor, with its question on the
// previous line. Never borrow a row from another exercise or its answer.
export function promptStart(
  exercise: LessonExercise,
  rows: LessonRow[],
  previous?: LessonExercise,
) {
  const { start, end } = exercise;
  if (
    exercise.grid &&
    end === start + 1 &&
    start > (previous?.answer?.[1] ?? previous?.end ?? 0) &&
    rows[start].tableAnchor === '609276BA' &&
    rows[start - 1].id.toUpperCase() === '6B8ECE6F'
  )
    return start - 1;
  return start;
}

export function applyPromptControls(
  exercise: LessonExercise,
  id: string,
  prompt: HandoutPrompt,
  rows: LessonRow[],
) {
  applyCalculusScan(exercise, id, rows);
  // Extend the displayed range only after the original scan was verified
  // and typeset. The live table, field order and draft key stay unchanged.
  if (exercise.grid && rows[exercise.start - 1]?.id.toUpperCase() === id) {
    exercise.gridRow = exercise.start;
    exercise.omitRows = [exercise.start];
    exercise.start--;
    exercise.keepPrompt = true;
  }
  if (
    id === '40F7CE7F' &&
    exercise.answer &&
    rows[exercise.start + 1]?.id === id &&
    !exercise.grid
  ) {
    const statements = prompt.text.split('\n');
    const answers = rows.slice(...exercise.answer).map((row) => row.text.trim());
    const values = answers.map((s) => /^(Official|Informal|NWF)\b/.exec(s)?.[1] ?? '');
    if (statements.length === 15 && values.length === statements.length && values.every(Boolean)) {
      exercise.choiceStatements = statements;
      exercise.statementOptions = ['Official', 'Informal', 'NWF'];
      exercise.grid = {
        template: statements.map((s, i) => s + ' {{' + (i + 1) + '}}').join('\n'),
        values,
      };
      const notes = answers.flatMap((s, i) =>
        s === values[i] ? [] : [statements[i].split(':')[0] + ' ' + s],
      );
      if (notes.length)
        exercise.analysis = [exercise.analysis, ...notes].filter(Boolean).join('\n');
      exercise.omitRows = [exercise.start + 1];
      exercise.keepPrompt = true;
      exercise.converted = true;
    }
  }
  // The Word version contains an assignment of five independent values.
  // Keep the question and its existing answer history on the same anchor.
  if (
    (id === '097B3527' || id === '2D47B7FE') &&
    exercise.answerText?.trim() === 'P 为真，Q、R、S、W 均为假。' &&
    !exercise.options &&
    !exercise.grid
  ) {
    const variables = ['P', 'Q', 'R', 'S', 'W'];
    exercise.choiceStatements = variables.map((letter) => '$' + letter + '$');
    exercise.grid = {
      template: variables.map((letter, i) => '$' + letter + '$ {{' + (i + 1) + '}}').join('\n\n'),
      values: ['True', 'False', 'False', 'False', 'False'],
    };
    exercise.label = '判断题';
    exercise.keepPrompt = true;
    exercise.converted = true;
  }
  if (exercise.inlineChoices && prompt.text) exercise.inlineChoices.stem = '';
  if (!prompt.options || exercise.options || exercise.grid || exercise.inlineChoices) return;
  const answer =
    id === '27C77B34' ? 'E' : id === '334D66B6' && exercise.answerText === 'C' ? 'C' : '';
  exercise.inlineChoices = { stem: '', labels: prompt.options, answers: answer ? [answer] : [] };
  exercise.label = '单选题';
  exercise.converted = true;
}
