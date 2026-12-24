import type { InkStroke } from '../data/handwriting-draft';
import { markLook, type InkEdit, type Mark } from '../data/paper-ink';
import { eraseInk, type InkEraser, type InkSheet, type InkXY } from './ink-edit';

/** Writing pages are 1000 units across and a printed page is 816 px, so a pen feels the same. */
export const PAPER_NIB = 0.816;

/** A handout mark in region px, where the shared pen, eraser and lasso work. */
export type PaperStroke = InkStroke & { mark: Mark; loose?: true };
export type PaperSheet = InkSheet & { anchor: string; page?: number };

export function markStroke(mark: Mark, sheet: InkSheet = mark): PaperStroke {
  const { color, size } = markLook(mark);
  // Marks from the first version were plain lines; keep every corner of them.
  const plain = mark.size === undefined;
  return {
    mark,
    tool: mark.tool === 'pen' ? 'pen' : 'highlighter',
    color,
    width: (size * sheet.width) / mark.width,
    ...(mark.tool === 'pen' && { pen: plain ? 'ball' : (mark.pen ?? 'fountain') }),
    ...((plain || mark.shape) && { shape: true }),
    points: mark.points.map(({ x, y, pressure }) => ({
      x: x * sheet.width,
      y: y * sheet.height,
      pressure,
    })),
  };
}

/** Save an edited stroke as a new mark, so undo can bring the original back untouched. */
export function strokeMark(stroke: PaperStroke, { anchor, page, width, height }: PaperSheet): Mark {
  const unit = (value: number) => Math.max(0, Math.min(1, value));
  return {
    ...stroke.mark,
    id: crypto.randomUUID(),
    anchor,
    page: page ?? stroke.mark.page,
    width,
    height,
    size: stroke.width,
    color: stroke.color,
    pen: stroke.pen,
    shape: stroke.shape,
    points: stroke.points.map(({ x, y, pressure }) => ({
      x: unit(x / width),
      y: unit(y / height),
      pressure,
    })),
  };
}

/** Marks that reach past this sheet are erased whole, since the rest is on another page. */
export function erasePaper(strokes: PaperStroke[], from: InkXY, to: InkXY, eraser: InkEraser) {
  const keep = (list: PaperStroke[], whole: boolean) =>
    eraseInk(list, from, to, { ...eraser, whole }) as PaperStroke[];
  if (eraser.whole || !strokes.some((stroke) => stroke.loose)) return keep(strokes, eraser.whole);
  const next = strokes.flatMap((stroke) => keep([stroke], !!stroke.loose));
  return next.length === strokes.length && next.every((stroke, i) => stroke === strokes[i])
    ? strokes
    : next;
}

const saved = new WeakMap<PaperStroke, Mark>();

/** What changed between two states of a sheet. Repeated calls reuse the marks of cut pieces. */
export function paperEdit(before: PaperStroke[], after: PaperStroke[], sheet: PaperSheet): InkEdit {
  const kept = new Set(after);
  const had = new Set(before);
  return {
    remove: before.filter((stroke) => !kept.has(stroke)).map((stroke) => stroke.mark),
    add: after
      .filter((stroke) => !had.has(stroke))
      .map((stroke) => {
        let mark = saved.get(stroke);
        if (!mark) saved.set(stroke, (mark = strokeMark(stroke, sheet)));
        return mark;
      }),
  };
}
