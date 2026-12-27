import type { InkStroke } from '../data/handwriting-draft';

/** Finished strokes are immutable, so each step only holds a list of references. */
export type InkHistory = { past: InkStroke[][]; future: InkStroke[][]; current: InkStroke[] };
const STEPS = 100;
const PAGES = 24;
const histories = new Map<string, InkHistory>();

// A saved page can be rehydrated from IndexedDB. Point counts alone cannot tell
// whether a selection moved, or a stale local version was replaced by a sync.
function sameInk(a: InkStroke[], b: InkStroke[]) {
  return (
    a === b ||
    (a.length === b.length &&
      a.every((stroke, i) => {
        const other = b[i];
        return (
          stroke === other ||
          (stroke.tool === other.tool &&
            stroke.pen === other.pen &&
            stroke.shape === other.shape &&
            stroke.width === other.width &&
            stroke.color === other.color &&
            stroke.points.length === other.points.length &&
            stroke.points.every(({ x, y, pressure }, j) => {
              const point = other.points[j];
              return x === point.x && y === point.y && pressure === point.pressure;
            }))
        );
      }))
  );
}

/** Copies keep their image IDs. Scope history to the document as well as the page. */
export function openInkHistory(
  pageId: string,
  strokes: InkStroke[],
  historyKey?: string,
): InkHistory {
  const key = JSON.stringify([historyKey, pageId]);
  const known = histories.get(key);
  histories.delete(key);
  const history =
    known && sameInk(known.current, strokes) ? known : { past: [], future: [], current: strokes };
  histories.set(key, history);
  if (histories.size > PAGES) histories.delete(histories.keys().next().value!);
  return history;
}

export function recordInk(history: InkHistory, before: InkStroke[], after: InkStroke[]) {
  history.past.push(before);
  if (history.past.length > STEPS) history.past.shift();
  history.future = [];
  history.current = after;
}

/** Returns the page after stepping, or nothing at either end. */
export function stepInk(history: InkHistory, current: InkStroke[], direction: 'undo' | 'redo') {
  const from = direction === 'undo' ? history.past : history.future;
  const next = from.pop();
  if (!next) return undefined;
  (direction === 'undo' ? history.future : history.past).push(current);
  history.current = next;
  return next;
}
