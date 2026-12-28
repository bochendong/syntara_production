import type { LessonExercise } from './handout-exam';
import { mat102ChoiceExplanation, type HandoutRow } from './mat102-handout';

type ReadingRow = HandoutRow & { code?: unknown; page?: boolean };

// docx-preview keeps the full source bitmap and clips a rectangle from it.
// Fit that rectangle into the Word drawing frame without importing transforms.
export function wordCrop(clip: string) {
  const match = /^rect\(([\d.]+)% ([\d.]+)% ([\d.]+)% ([\d.]+)%\)$/.exec(clip);
  if (!match) return;
  const [top, right, bottom, left] = match.slice(1).map(Number);
  const width = right - left,
    height = bottom - top;
  if (!(right <= 100 && bottom <= 100 && width >= 5 && height >= 5)) return;
  return `scale(${100 / width}, ${100 / height}) translate(-${left}%, -${top}%)`;
}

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
    if (exercise.end <= exercise.start || exercise.end > from || from >= to || to > rows.length)
      continue;
    let marker = exercise.end;
    while (marker < from && empty[marker]) marker++;
    const heading = rows[marker];
    if (marker === from) {
      if (
        exercise.options &&
        exercise.options.length >= 2 &&
        to === from + 1 &&
        mat102ChoiceExplanation(heading)
      )
        answers.add(from);
      continue;
    }
    if (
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

// The live response replaces Word's writing lines, including an empty
// Answer heading. Keep all such markers in the static and print versions.
export function practiceSpace(rows: HandoutRow[], exercises: LessonExercise[]) {
  const skip = new Set<number>();
  for (const exercise of exercises) {
    let i = exercise.end;
    const gap = () => {
      while (i < rows.length && blank(rows[i])) skip.add(i++);
    };
    gap();
    if (exercise.answer) {
      i = exercise.answer[1];
      gap();
    } else if (
      rows[i] &&
      !rows[i].picture &&
      !rows[i].table &&
      !rows[i].list &&
      /^(answer|答案)\s*[:：]?$/i.test(rows[i].text.trim())
    ) {
      const marker = i++;
      gap();
      if (
        !rows[i] ||
        exercises.some((next) => next.start === i) ||
        /^(?:aff1|affa|afb)$/.test(rows[i].style)
      )
        skip.add(marker);
    }
  }
  return skip;
}
