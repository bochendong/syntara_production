import {
  fieldMark,
  fieldPattern,
  isFill,
  withFields,
  type WordQuestion,
  type WordField,
  type WordFill,
} from '../../../../../lib/word-question';
import type { BankAuthoring } from './types';

export const bankPattern = /\{\{\s*([^{}]+?)\s*\}\}/g;

// Inline inputs and the ribbon edit the same private field, including when
// blank IDs are not numeric or the question has aliases and tolerances.
export function updateField(q: WordFill, current: WordField, patch: Partial<WordField>) {
  return withFields(
    q,
    q.fields.map((f) => (f.id === current.id ? { ...f, ...patch } : f)),
  );
}

// Word may split a marker across runs (formatting) or lines (wrapping).
// Use paragraph offsets to keep punctuation, actual code and other braces visible.
type Run = { node: Text; start: number };
export function blankRanges(runs: Run[], fields: WordFill['fields'], bank: boolean) {
  const ids = new Set(fields.map((f) => f.id));
  if (!runs.length || !ids.size) return [];
  const base = runs[0].start;
  let text = '';
  for (const { node, start } of runs) {
    text = text.padEnd(start - base, '\uFFFC') + node.data;
  }
  return [...text.matchAll(bank ? bankPattern : fieldPattern)].flatMap((match) => {
    if (!ids.has(match[1]) || match[0].includes('\uFFFC')) return [];
    const from = base + match.index,
      to = from + match[0].length;
    return runs.flatMap(({ node, start }) => {
      const left = Math.max(0, from - start),
        right = Math.min(to - start, node.length);
      return left < right ? [{ node, left, right, from, to, field: match[1] }] : [];
    });
  });
}

export type BlankTarget = { field: string; blockId: string };

// Bank cells are bound to stable Word paragraph IDs, including empty answer
// cells. Handout markers are local to their question and may reuse numbers.
export function tableAnswerTargets(rows: WordQuestion[], bindings?: BankAuthoring['bindings']) {
  const bankCells = new Map<string, { stem: string; field: string }>();
  const handouts = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (!isFill(row) || row.kind !== 'table') continue;
    const cells = bindings?.get(row.stem)?.cells;
    if (cells) {
      const answers = new Set(row.fields.map((f) => f.id));
      for (const [id, field] of cells) {
        if (answers.has(field)) bankCells.set(id, { stem: row.stem, field });
      }
    } else if (!bindings) {
      handouts.set(row.stem, new Map(row.fields.map((f) => [fieldMark(f.id), f.id])));
    }
  }
  return (blockId: string, stem: string | undefined, text: string) => {
    const bank = bankCells.get(blockId);
    if (bank) return { ...bank, bank: true };
    const field = stem && handouts.get(stem)?.get(text);
    if (stem && field) return { stem, field, bank: false };
  };
}

export function answerLimit(bank: boolean, table: boolean) {
  return bank ? (table ? 8000 : 1000) : 1024;
}

type Marker = BlankTarget & {
  stem: string;
  from: number;
  bank: boolean;
  ranges: Range[];
};

// Share the painted ranges with the existing Word answer overlay. Keys and
// geometry are sufficient here. Answers stay in the private question model.
const markers = new WeakMap<HTMLElement, Marker[]>();

export function blankBoxes(p: HTMLElement, origin: { left: number; top: number }, scale: number) {
  return (markers.get(p) ?? []).flatMap(({ ranges, ...marker }) => {
    // A style change can split a single blank across several text runs.
    // Keep one input on the widest line when a marker wraps.
    const rects = ranges
      .flatMap((range) => [...range.getClientRects()])
      .filter((r) => r.width && r.height);
    if (!rects.length) return [];
    const widest = rects.reduce((a, b) => (a.width > b.width ? a : b));
    const middle = widest.top + widest.height / 2;
    const line = rects.filter((r) => r.top <= middle && r.bottom >= middle);
    const left = Math.min(...line.map((r) => r.left));
    const width = Math.max(...line.map((r) => r.right)) - left;
    const fontSize = Math.min(16 * scale, widest.height);
    return [
      {
        ...marker,
        style: {
          left: left - origin.left,
          top: middle - origin.top,
          width,
          height: Math.max(widest.height, fontSize * 1.45),
          fontSize,
        },
      },
    ];
  });
}

// Mask the source text, including any wrapped fragments outside the input.
// Only the teacher overlay renders the answer, never the Word document.
export function blankMarks() {
  const registry = CSS.highlights;
  const mask =
    registry && typeof Highlight !== 'undefined'
      ? (registry.get('word-blank-line') ?? new Highlight())
      : undefined;
  if (mask && !registry.has('word-blank-line')) registry.set('word-blank-line', mask);
  const paragraphs = new Set<HTMLElement>();
  function clear() {
    for (const p of paragraphs) {
      for (const marker of markers.get(p) ?? []) {
        for (const range of marker.ranges) mask?.delete(range);
      }
      markers.delete(p);
    }
    paragraphs.clear();
  }
  function add(p: HTMLElement, q: WordFill, bank: boolean) {
    const runs: Run[] = [];
    for (const run of p.querySelectorAll<HTMLElement>('.superdoc-text-run[data-pm-start]')) {
      let start = Number(run.dataset.pmStart) - 1;
      const walker = document.createTreeWalker(run, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const node = n as Text;
        runs.push({ node, start });
        start += node.length;
      }
    }
    const slots: Marker[] = [];
    for (const { node, left, right, from, field } of blankRanges(runs, q.fields, bank)) {
      const range = new Range();
      range.setStart(node, left);
      range.setEnd(node, right);
      mask?.add(range);
      if (slots.at(-1)?.from !== from)
        slots.push({
          stem: q.stem,
          field,
          blockId: p.dataset.blockId!,
          from,
          bank,
          ranges: [],
        });
      slots.at(-1)!.ranges.push(range);
    }
    if (slots.length) {
      markers.set(p, slots);
      paragraphs.add(p);
    }
  }
  return { add, clear };
}
