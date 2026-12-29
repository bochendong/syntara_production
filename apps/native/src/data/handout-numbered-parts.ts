import type { WordAnswerSize } from '../../../../lib/word-answer-size';
import type { LessonExercise, LessonRow } from './handout-exam';
import type { PrintedParts } from './handout-printed-parts';

// Only these MAT135 exercises have been matched against their keys. Match
// the whole span, including any common table or figure, before splitting it.
// Table/graph readings, notation and signs need a line. Leave room for
// intermediate steps on the IVT and differentiation exercises.
const layouts = new Map<string, [count: number, size: WordAnswerSize]>([
  ['336C0DE1 19CE974C 760ABD9B 83196FBF FF2E80B8 08993E72 5347CEE3 1D17B5E7', [5, 'small']],
  ['50A7D79A 2F43B1AD 3F60EC62 F08F91C9 01EBFE4A 175F510C E8849652', [4, 'small']],
  ['4B403EEF 96E53AE0 9F59948C 20C72B57 8CA0BBE2', [4, 'small']],
  ['2085551F 665D4791 544A82E5', [2, 'small']],
  ['653BCCDE 37C098C4 03959362 55AEC7E3 2FFDB1A1', [2, 'medium']],
  ['2AE1289C 72A3CE2B 1FE8AB65 9BEDD4DC', [3, 'small']],
  ['66A920E2 10382121 05EAAAEB E121C4ED 39B3EBCD 7E86F5B8 159B7019', [5, 'small']],
  ['5B7B16E2 797BDA96 40215D75 08496ECA 25D8F46A AEC05BD0 DEDDBCEC', [5, 'medium']],
]);

function answers(id: string, key: string, count: number) {
  if (id === '2085551F') {
    // Each point-slope substitution is followed by its own display equation.
    const lines = key.split('\n');
    if (
      lines.length !== 4 ||
      !lines.every((line, i) =>
        i % 2 ? /^\$\$L\(x\)=.+\$\$$/.test(line) : line.startsWith('代入点斜式'),
      )
    )
      return;
    return [lines.slice(0, 2).join('\n'), lines.slice(2).join('\n')];
  }
  if (id === '653BCCDE') {
    const pair = /^第一问(.+?)第二问(.+)$/.exec(key);
    return pair?.slice(1);
  }
  // A numbered answer can span several lines, including a standalone '1.'
  // followed by display math. Keep all lines up to the next marker.
  const markers = [...key.matchAll(/^(\d+)\.(?=\s)/gm)];
  if (
    markers.length !== count ||
    markers[0].index !== 0 ||
    markers.some((m, i) => m[1] !== String(i + 1))
  )
    return;
  return markers.map((m, i) => key.slice(m.index + m[0].length, markers[i + 1]?.index).trim());
}

export function numberedParts(
  exercise: LessonExercise,
  rows: LessonRow[],
): (PrintedParts & { firstPartRow: number }) | undefined {
  const { start, end, answerText } = exercise;
  if (
    !answerText ||
    exercise.analysis ||
    exercise.q ||
    exercise.options ||
    exercise.inlineChoices ||
    exercise.grid ||
    exercise.code !== undefined
  )
    return;
  const span = rows.slice(start, end);
  const ids = span.map((row) => (row.tableAnchor ?? row.id).toUpperCase());
  const layout = layouts.get(ids.join(' '));
  if (!layout || span.length !== end - start) return;
  const [count, answerSize] = layout;
  const keys = answers(ids[0], answerText.trim().replace(/\r\n/g, '\n'), count);
  if (!keys || keys.some((key) => !key.trim())) return;

  const parts: PrintedParts['parts'] = [];
  for (const row of span.slice(-count)) {
    const label = String(parts.length + 1);
    const prefix = /^(?:(\d+)\.\s+|（(\d+)）\s*)/.exec(row.text);
    if (!prefix || (prefix[1] ?? prefix[2]) !== label || row.picture || row.table) return;
    const stem = row.text.slice(prefix[0].length).trim();
    if (!stem) return;
    parts.push({
      label,
      stem,
      type: 'short_answer',
      answerSize,
      referenceAnswer: keys[parts.length],
      row: end - count + parts.length,
    });
  }
  const stem = span
    .slice(0, -count)
    .map((row) => row.text.trim())
    .filter(Boolean)
    .join('\n\n');
  return { stem, parts, firstPartRow: end - count };
}
