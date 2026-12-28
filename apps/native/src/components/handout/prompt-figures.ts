import type { LessonExercise, LessonRow } from '../../data/handout-exam';
import { preparePrintedQuestions } from './printed-questions';

// A slide can include its own answer options below the figure. Use the same
// visible region in the reader and in the expanded Word question. This only
// changes the in-memory rendering, never the source document or its anchors.
export async function preparePromptFigures(
  exercises: LessonExercise[],
  source: LessonRow[],
  rows: HTMLElement[],
) {
  await preparePrintedQuestions(exercises, source, rows);
  const originals = source.map((row) => row.pictures[0]);
  for (const exercise of exercises) {
    const { crop, contextRow, contextInline } = exercise;
    const index = contextRow ?? crop?.row;
    if (index === undefined || !originals[index]) continue;
    const image = new Image();
    image.src = originals[index];
    if (crop && crop.row === index) {
      const { x, y, width, height, fullWidth, fullHeight } = crop;
      try {
        await image.decode();
        if (image.naturalWidth === fullWidth && image.naturalHeight === fullHeight) {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
            image.src = canvas.toDataURL('image/png');
          }
        }
      } catch {
        // Preserve the original if this WebView cannot decode the image.
      }
    }
    image.style.cssText = 'display:block;width:100%;margin:8px auto;object-fit:contain';
    if (crop) {
      const maxHeight = exercise.inlineChoices ? 330 : 405;
      image.style.maxWidth =
        Math.min(crop.width, Math.round((maxHeight * crop.width) / crop.height)) + 'px';
    }
    if (contextRow !== undefined) {
      exercise.contextImage = image.src;
      if (contextInline) rows[exercise.end - 1].append(image);
    } else if (image.src !== originals[index]) {
      const original = rows[index].querySelector('img');
      if (!original) continue;
      const frame = original.parentElement;
      const container =
        frame?.localName === 'div' && frame.childElementCount === 1 ? frame : original;
      container.replaceWith(image);
      source[index].pictures[0] = image.src;
    }
  }
}
