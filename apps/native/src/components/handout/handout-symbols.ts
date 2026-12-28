import type { LessonRow } from '../../data/handout-exam';
import type { readPracticeMap } from '../../data/handout-practice-map';
import { matchesScan } from '../../data/handout-prompt-map';
import { paragraphText } from '../../data/teaching-paper';
import { renderFormula } from '../lesson-math';
import { logicDerivations, logicFigures, logicScans } from './logic-figures';
import { logicAnswers, logicSymbols } from './logic-symbols';
import { mat135Figures, mat135Symbols } from './mat135-symbols';
import { calculusCrops, calculusFigures, calculusScans } from './mat136-scan-text';
import { mat136Crops, mat136Figures, mat136Symbols, unitCircle } from './mat136-symbols';
import { diagram, typeset } from './printed-content';
import { symbolLessons, symbolScans } from './symbol-sources';

type Edits = [string, string][];
type PracticeMap = NonNullable<Awaited<ReturnType<typeof readPracticeMap>>>;
export const handoutFigures: Record<string, Record<string, string>> = {
  ...logicFigures,
  ...mat135Figures,
  ...mat136Figures,
};
for (const [lesson, figures] of Object.entries(calculusFigures)) {
  handoutFigures[lesson] = { ...handoutFigures[lesson], ...figures };
}

// Paragraph IDs can recur in another lecture with a different image.
export function scanSignatures(lesson: string, id: string): string[] {
  const key = lesson + ':' + id;
  const signature = calculusScans[key] ?? logicScans[key] ?? logicScans[id] ?? symbolScans[id];
  return Array.isArray(signature) ? signature : [signature];
}

// One scan starts partway through a paragraph. Its transcription includes
// the introductory sentence, so an edit to that sentence must also win.
export function matchesScanParagraph(lesson: string, id: string, text: string, node: Element) {
  const caption =
    lesson === 'MAT102-09' && id === '216D124E'
      ? 'For the induction step, let k ≥ 2 and assume P(1), P(2), . . . , P(k) hold. Consider fk+1 . By the recursive definition, we have'
      : '';
  if (text.trim() !== caption) return false;
  // The same photograph is cropped to different proof steps. Its bytes alone
  // cannot distinguish which step the teacher has kept.
  if (lesson !== 'MAT102-04' || (id !== '1836A899' && id !== '384081B6')) return true;
  const crop = node.getElementsByTagNameNS('*', 'srcRect')[0];
  const [top, bottom] = id === '1836A899' ? ['2101', '81922'] : ['18344', '61231'];
  return (
    crop?.getAttribute('t') === top &&
    crop.getAttribute('b') === bottom &&
    !Number(crop.getAttribute('l')) &&
    !Number(crop.getAttribute('r'))
  );
}

type Rect = [number, number, number, number];
export function figureCrops(lesson: string, id: string): Rect[] {
  const key = lesson + ':' + id;
  const crop = calculusScans[key] ? (calculusCrops[key] ?? calculusCrops[id]) : mat136Crops[id];
  if (!crop) return [];
  return Array.isArray(crop[0]) ? (crop as Rect[]) : [crop as Rect];
}
export const symbolEdits: Record<string, Record<string, Edits>> = {
  ...logicSymbols,
  ...mat135Symbols,
  ...mat136Symbols,
  'CSC108-01': {
    '428A5AB2': [['*，/\\space ,\\space \\%', '*,\\space /,\\space //,\\space \\%']],
    '4216C37B': [['6/2*(1+2)=', '6/2*(1+2)\\ne ']],
    '49AAE1DA': [['$3*(3)=9.0$', '$3.0*(3)=9.0$']],
  },
  'CSC108-10': {
    '33ED609A': [['O(logn)', 'O(\\log n)']],
    '2360655C': [['O\\space notation', 'O\\text{ notation}']],
    '64512694': [['+logn', '+\\log n']],
    '121CFCD4': [
      ['log\\space n', '\\log n'],
      ['nlogn', 'n\\log n'],
    ],
  },
};

export function replaceSymbols(text: string, edits: Edits) {
  for (const [from, to] of edits) {
    if (from) text = text.replaceAll(from, () => to);
    else if (!text) text = to;
  }
  return text;
}

// Word equations in paragraphText are delimited individually, including
// adjacent ones in different cells. Don't read two cell boundaries as $$.
const expression = /\$([^$]+)\$/g;
function updatePrintedRow(
  row: HTMLElement,
  before: string,
  after: string,
  table: boolean,
  edits: Edits,
) {
  const originals = Array.from(before.matchAll(expression), (m) => m[1]);
  const corrected = Array.from(after.matchAll(expression), (m) => m[1]);
  const hosts = row.querySelectorAll<HTMLElement>('.wl-inline,.wl-display');
  const sameText = before.replace(expression, '$') === after.replace(expression, '$');
  if (
    originals.length === corrected.length &&
    hosts.length === corrected.length &&
    (table || sameText)
  ) {
    hosts.forEach((host, i) => {
      if (originals[i] !== corrected[i])
        renderFormula(host, corrected[i], host.classList.contains('wl-display'));
    });
    if (sameText) return;
  }
  if (table) {
    for (const p of row.querySelectorAll('td p,th p')) {
      if (p.querySelector('img,math,.katex')) continue;
      const text = p.textContent ?? '';
      const next = replaceSymbols(text, edits);
      if (next !== text) (p.querySelector('span:only-child') ?? p).textContent = next;
    }
    return;
  }
  row.replaceChildren(typeset(after));
}

// Keep paper, expanded prompt and reference answer in sync. Never insert
// or delete a Word row: annotations and saved responses use these anchors.
export async function correctHandoutSymbols(
  map: PracticeMap,
  nodes: Element[],
  source: LessonRow[],
  rows: HTMLElement[],
) {
  const lesson = symbolLessons[map.anchors[map.exercises[0].start]];
  if (!lesson?.startsWith(map.course + '-')) return;
  const changes = symbolEdits[lesson];
  const figures = handoutFigures[lesson];
  for (const [i, id] of map.anchors.entries()) {
    if (lesson === 'MAT102-extra-1' && id === '195C7408' && source[i].table) {
      const table = rows[i] as HTMLTableElement;
      for (const [n, inputs, result] of [
        [1, 'TrueTrue', 'True'],
        [2, 'TrueFalse', 'False'],
      ] as const) {
        const cells = table.rows[n]?.cells;
        if (!cells || cells.length !== 4 || cells[1].textContent + cells[2].textContent !== inputs)
          continue;
        const cell = cells[3];
        if (!/^(True|False)$/.test(cell.textContent ?? '')) continue;
        (cell.querySelector('p span') ?? cell).textContent = result;
        const lines = source[i].text.split('\n');
        lines[n + 1] = lines[n + 1].replace(/(True|False) \|$/, result + ' |');
        source[i].text = lines.join('\n');
      }
    }
    const edits = changes?.[id];
    const text = figures?.[id];
    if (!edits && !text) continue;
    const item = source[i];
    const row = rows[i];
    if (edits && !item.picture) {
      const before = item.table ? paragraphText(nodes[i]).trim() : item.text;
      const after = replaceSymbols(before, edits);
      if (after === before) continue;
      updatePrintedRow(row, before, after, !!item.table, edits);
      if (item.table) {
        // The expanded copy has Markdown cell boundaries in place of
        // the original Word table. Transfer equations in their cell order.
        const values = Array.from(after.matchAll(expression), (m) => m[0]);
        let j = 0;
        item.text = replaceSymbols(item.text, edits).replace(expression, (s) => values[j++] ?? s);
      } else item.text = after;
    } else if (
      text &&
      item.pictures.length &&
      matchesScanParagraph(lesson, id, item.text, nodes[i])
    ) {
      const src = item.pictures[0];
      try {
        const expected = scanSignatures(lesson, id);
        if (item.pictures.length !== expected.length) continue;
        const matches = await Promise.all(
          item.pictures.map((picture, n) => matchesScan(picture, expected[n])),
        );
        if (!matches.every(Boolean)) continue;
        const crops = figureCrops(lesson, id);
        const images: HTMLImageElement[] = [];
        for (const crop of crops) {
          const figure = await diagram(src, crop, 300);
          if (figure) images.push(figure);
        }
        if (images.length !== crops.length) continue;
        const chart = text === '@@circle@@';
        row.replaceChildren(chart ? unitCircle() : typeset(text, images));
        row.removeAttribute('style');
        row.className = 'hl-printed-question';
        item.text = chart ? '' : text.replaceAll('@@figure@@', '').trim();
        item.transcribed = true;
        item.picture = images.length > 0 || chart;
        item.pictures = chart ? [src] : images.map((image) => image.src);
      } catch {
        // A WebView unable to verify or decode the image keeps the original.
      }
    }
  }
  for (const exercise of map.exercises) {
    const id = map.anchors[exercise.start];
    const answer = logicAnswers[id];
    if (answer && exercise.answerText === answer.original) {
      exercise.answerText = answer.answerText;
      exercise.analysis = answer.analysis;
      if (answer.label) exercise.label = answer.label;
    }
    if (!exercise.answer) continue;
    for (let i = exercise.answer[0]; i < exercise.answer[1]; i++) {
      const index = map.anchors[i];
      const edits = changes?.[index];
      // The first line of a scanned choice solution is the option letter.
      // Once the choices are live, its derivation belongs under that selection.
      const key = source[i].transcribed && /^([A-E])\n([\s\S]+)/.exec(source[i].text);
      if (key && (!exercise.answerText || exercise.answerText === key[1])) {
        exercise.answerText = key[1];
        exercise.analysis ??= key[2];
      }
      // Keep the short grading key; the verified scan contains the teacher's steps.
      if (
        logicDerivations.has(index) &&
        source[i].transcribed &&
        exercise.answerText &&
        exercise.answer[1] === exercise.answer[0] + 1
      )
        exercise.analysis = source[i].text;
      if (edits && exercise.answerText)
        exercise.answerText = replaceSymbols(exercise.answerText, edits);
      if (edits && exercise.analysis) exercise.analysis = replaceSymbols(exercise.analysis, edits);
    }
  }
}
