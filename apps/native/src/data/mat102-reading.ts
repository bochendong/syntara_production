import type { LessonExercise } from './handout-exam';
import type { HandoutRow } from './mat102-handout';

type ReadingRow = HandoutRow & { code?: unknown; page?: boolean };

function blank(row: ReadingRow) {
  if (row.picture || row.list || row.code || row.page) return false;
  const text = row.text.trim();
  if (!text) return true;
  // Word sometimes puts a single space in a standalone equation.
  if (!row.table) return /^\$(?:\s*\\space)+\s*\$$/.test(text);
  // exerciseText inserts a Markdown delimiter row even for an empty grid.
  // Keep any table with a label, diagram or other content in even one cell.
  const lines = text.split(/\r?\n/);
  return (
    lines.length >= 2 &&
    lines.every((line, i) =>
      i === 1 ? /^\|(?:\s*---\s*\|)+$/.test(line) : /^\|(?:\s*\|)+$/.test(line),
    )
  );
}

function bodyStart(rows: HandoutRow[]) {
  // The full-page cover image, floating title boxes and disclaimer rely on
  // their original spacing and page breaks. Match the structure, not row IDs.
  if (!rows[0]?.picture) return 0;
  const disclaimer = rows.findIndex((row) => /^Disclaimer$/i.test(row.text.trim()));
  if (disclaimer < 0) return 0;
  const start = rows.findIndex(
    (row, i) => i > disclaimer && row.style === 'afb' && row.text.trim(),
  );
  return start < 0 ? 0 : start;
}

/** Original Word row indices are shared with question ranges and ink anchors. */
export function mat102Reading(rows: HandoutRow[], exercises: LessonExercise[]) {
  const start = bodyStart(rows);
  const empty = rows.map(blank);
  const answers = new Set<number>();

  // The parser owns the exclusive answer range. Never infer its end from
  // an Answer heading alone, since many printed exercises leave it blank.
  for (const exercise of exercises) {
    if (!exercise.answer || exercise.start < start) continue;
    const [from, to] = exercise.answer;
    if (exercise.end <= exercise.start || exercise.end >= from || from >= to || to > rows.length)
      continue;
    let marker = exercise.end;
    while (marker < from && empty[marker]) marker++;
    const heading = rows[marker];
    if (
      marker === from ||
      heading.picture ||
      heading.table ||
      !/^(?:answer|答案)\s*[:：]?$/i.test(heading.text.trim()) ||
      !empty.slice(marker + 1, from).every(Boolean) ||
      empty.slice(from, to).every(Boolean)
    )
      continue;
    for (let i = marker; i < to; i++) answers.add(i);
  }

  const changes = new Map<number, 'space' | 'omit' | 'answer'>();
  let inGap = false;
  for (let i = start; i < rows.length; i++) {
    if (answers.has(i)) changes.set(i, 'answer');
    else if (empty[i]) changes.set(i, inGap ? 'omit' : 'space');
    inGap = empty[i] && !answers.has(i);
  }
  return changes;
}
