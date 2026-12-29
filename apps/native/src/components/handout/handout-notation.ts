import type { LessonExercise, LessonRow } from '../../data/handout-exam';
import { mat102Notation } from './mat102-notation';
import { phlInstruction } from './phl-instructions';
import { phlNotation } from './phl-notation';
import { typeset } from './printed-content';

// Match the original Word paragraphs, scans and answer keys before formatting.
// The paper, inline controls and expanded problems each have their own copies.
export function formatHandoutNotation(
  course: string,
  source: LessonRow[],
  exercises: LessonExercise[],
  rows: HTMLElement[],
) {
  if (course !== 'PHL245' && course !== 'MAT102') return;
  const logic = course === 'PHL245';
  const notation = logic ? phlNotation : mat102Notation;
  const prompt = (id: string, text: string) => notation(logic ? phlInstruction(id, text) : text);

  for (const exercise of exercises) {
    if (!exercise.mapped || exercise.q || exercise.code !== undefined) continue;
    const id = source[exercise.start].id;
    const { grid, inlineChoices, multipart } = exercise;
    if (grid) exercise.grid = { ...grid, template: prompt(id, grid.template) };
    if (inlineChoices) {
      inlineChoices.stem = prompt(id, inlineChoices.stem);
      inlineChoices.labels = inlineChoices.labels.map(notation);
    }
    if (exercise.choiceStatements)
      exercise.choiceStatements = exercise.choiceStatements.map(notation);
    if (exercise.analysis) exercise.analysis = notation(exercise.analysis);
    if (exercise.answerText && !grid && !inlineChoices && !exercise.options)
      exercise.answerText = notation(exercise.answerText);
    if (multipart) {
      multipart.stem = prompt(id, multipart.stem);
      for (const part of multipart.parts) {
        part.stem = notation(part.stem);
        part.referenceAnswer = notation(part.referenceAnswer);
        if (part.analysis) part.analysis = notation(part.analysis);
      }
    }
  }

  // Only replace plain paragraphs. Preserve Word runs in mixed media,
  // native equations, authored activities and the original ink anchors.
  const authored = new Set<number>();
  for (const { start, end, q } of exercises)
    if (q) for (let i = start; i < end; i++) authored.add(i);
  for (const [i, item] of source.entries()) {
    if (
      !item.text ||
      item.picture ||
      item.code ||
      item.table ||
      item.transcribed ||
      authored.has(i)
    )
      continue;
    const next = prompt(item.id, item.text);
    if (next === item.text || rows[i].querySelector('img,math,.katex')) continue;
    rows[i].replaceChildren(typeset(next));
    rows[i].style.whiteSpace = 'pre-line';
    item.text = next;
  }
}
