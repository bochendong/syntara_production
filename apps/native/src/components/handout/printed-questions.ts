import {
  applyPromptControls,
  matchesScan,
  originalPrompt,
  promptStart,
} from '../../data/handout-prompt-map';
import { printedParts } from '../../data/handout-printed-parts';
import { rowParts } from '../../data/handout-row-parts';
import { numberedParts } from '../../data/handout-numbered-parts';
import type { LessonExercise, LessonRow } from '../../data/handout-exam';
import { prepareMat135Review } from './mat135-review';
import { diagram, typeset } from './printed-content';
import { renderFormula } from '../lesson-math';

// The second membership example in MAT102 repeats the first example's RHS.
// Match both original paragraphs. False statements in exercises stay intact.
export function membershipExample(previous: LessonRow, example: LessonRow) {
  if (previous.id !== '43FCA0DE' || example.id !== '4DB44CCC') return;
  const set = previous.text.replaceAll('\\space ', '').replaceAll(' ', '');
  const claim = example.text.replaceAll('\\space ', '').replaceAll(' ', '');
  if (set === '$\\{1,\\{4,6\\},3\\}$' && claim === '可以说$\\{4,6\\}∈\\{1,2,3\\}$')
    return '\\{4,6\\}\\in\\{1,\\{4,6\\},3\\}';
}

// Update the print row and the expanded question from the same transcript.
// Never change paragraph indices: ink, page breaks and attempts use them.
const solutionScans: Record<string, [string, string]> = {
  '13AE7B99': ['2A631D5D', 'e83ff9b316f8833185fcff0c'],
  '59AC80E2': ['6583C707', '98bf53a702ce8ec86820afd1'],
};

export async function preparePrintedQuestions(
  exercises: LessonExercise[],
  source: LessonRow[],
  rows: HTMLElement[],
) {
  await prepareMat135Review(exercises, source, rows);
  const example = source.findIndex((row) => row.id === '4DB44CCC');
  if (example > 0) {
    const formula = membershipExample(source[example - 1], source[example]);
    const host = rows[example].querySelector<HTMLElement>('.wl-inline');
    if (formula && host) {
      renderFormula(host, formula, false);
      source[example].text = '可以说 $' + formula + '$';
    }
  }
  for (const [index, exercise] of exercises.entries()) {
    if (!exercise.mapped || exercise.q || exercise.code !== undefined) continue;
    const first = promptStart(exercise, source, exercises[index - 1]);
    for (let i = first; i < (exercise.options?.[0] ?? exercise.end); i++) {
      const item = source[i];
      if (item.pictures.length !== 1 || item.table || item.text.trim()) continue;
      const id = item.id.toUpperCase();
      const src = item.pictures[0];
      try {
        const prompt = await originalPrompt(id, src);
        if (!prompt) continue;
        const figure = prompt.figure
          ? await diagram(src, prompt.figure, exercise.options ? 245 : 330)
          : undefined;
        if (prompt.figure && !figure) continue;
        const body = typeset(
          prompt.options ? prompt.text.replaceAll('\n\n', '\n') : prompt.text,
          figure,
        );
        const row = rows[i];
        row.removeAttribute('style');
        row.className = 'hl-printed-question';
        if (prompt.options) row.classList.add('hl-printed-with-options');
        row.replaceChildren(body);
        item.text = prompt.text.replace('@@figure@@', '').trim();
        item.picture = !!figure;
        item.pictures = figure ? [figure.src] : [];
        if (exercise.crop?.row === i) exercise.crop = undefined;
        applyPromptControls(exercise, id, prompt, source);
        if (
          i === exercise.end - 1 &&
          !exercise.grid &&
          !exercise.options &&
          !exercise.inlineChoices
        ) {
          const key = solutionScans[id];
          const original = exercise.answer && source[exercise.answer[0]];
          if (
            !key ||
            (original?.id === key[0] && (await matchesScan(original.pictures[0] ?? '', key[1])))
          )
            exercise.multipart = printedParts(id, prompt, exercise);
        }
      } catch {
        // A WebView without image decoding or SubtleCrypto keeps the scan.
      }
    }
    if (!exercise.multipart && !exercise.grid && !exercise.options && !exercise.inlineChoices)
      exercise.multipart = (await rowParts(exercise, source)) ?? numberedParts(exercise, source);
  }
}
