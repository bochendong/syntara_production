import type { InkColor } from '../lib/ink-palette';
import { addNotebookPage, type InkPagePlace } from '../lib/ink-notebook';
import { paintStrokes } from '../lib/ink-stroke';
import Dexie, { type Table } from 'dexie';

export type InkPoint = { x: number; y: number; pressure: number };
export type InkStroke = {
  tool: 'pen' | 'eraser' | 'highlighter';
  width: number;
  color?: InkColor;
  /** Ballpoints keep one width. Strokes without a kind are fountain pen. */
  pen?: 'fountain' | 'ball' | 'pencil';
  /** Tidied lines and shapes keep their corners instead of being smoothed. */
  shape?: true;
  points: InkPoint[];
};
export const INK_PAPERS = [
  { id: 'lined', label: '横线' },
  { id: 'grid', label: '方格' },
  { id: 'dots', label: '点阵' },
  { id: 'blank', label: '空白' },
] as const;
export type InkPaper = (typeof INK_PAPERS)[number]['id'];
/** Pages from before paper templates have no `paper` and stay lined. */
export type HandwritingPage = {
  imageId: string;
  strokes: InkStroke[];
  paper?: InkPaper;
  size?: 'A4';
};
export type HandwritingDocument = { pages: HandwritingPage[] };
export type HandwritingAnswer = HandwritingPage | HandwritingDocument;
export type HandwritingDraft = HandwritingDocument & {
  key: string;
  activePageId: string;
};
type LegacyHandwritingDraft = HandwritingPage & { key: string };
export const MAX_HANDWRITING_PAGES = 4;

export function handwritingPages(answer: HandwritingAnswer): HandwritingPage[] {
  return ('pages' in answer ? answer.pages : [answer])
    .slice(0, MAX_HANDWRITING_PAGES)
    .map(({ imageId, strokes, paper, size }) => ({
      imageId,
      strokes,
      ...(paper && { paper }),
      ...(size && { size }),
    }));
}

export function handwritingHasContent(answer: HandwritingAnswer | undefined) {
  return (
    !!answer &&
    handwritingPages(answer).some((page) => page.strokes.some((stroke) => stroke.tool !== 'eraser'))
  );
}

export function createHandwritingDraft(
  key: string,
  stored?: HandwritingDraft | LegacyHandwritingDraft,
): HandwritingDraft {
  const pages = stored ? handwritingPages(stored) : [];
  if (!pages.length) pages.push({ imageId: crypto.randomUUID(), strokes: [] });
  const activePageId =
    stored && 'activePageId' in stored && pages.some((page) => page.imageId === stored.activePageId)
      ? stored.activePageId
      : pages[0].imageId;
  return { key, pages, activePageId };
}

/** Answers are capped at four sheets; notebooks are not. */
export function appendHandwritingPage(
  draft: HandwritingDraft,
  place: InkPagePlace = 'end',
  paper?: InkPaper,
): HandwritingDraft {
  if (draft.pages.length >= MAX_HANDWRITING_PAGES) return draft;
  return addNotebookPage(draft, place, paper);
}

export function setInkPaper(draft: HandwritingDraft, paper: InkPaper): HandwritingDraft {
  return {
    ...draft,
    pages: draft.pages.map((page) =>
      page.imageId === draft.activePageId ? { ...page, paper } : page,
    ),
  };
}

/** Remove one sheet and select its nearest remaining neighbor. */
export function removeHandwritingPage(draft: HandwritingDraft, imageId: string): HandwritingDraft {
  const index = draft.pages.findIndex((page) => page.imageId === imageId);
  if (draft.pages.length <= 1 || index < 0) return draft;
  const pages = draft.pages.filter((item) => item.imageId !== imageId);
  return {
    ...draft,
    pages,
    activePageId:
      draft.activePageId === imageId
        ? pages[Math.min(index, pages.length - 1)].imageId
        : draft.activePageId,
  };
}

export const INK_WIDTH = 1000;
// Keep existing strokes at their original coordinates and extend the answer page downwards.
export const INK_HEIGHT = Math.round((INK_WIDTH * 297) / 210);
export const MAX_INK_POINTS = 100_000;

// Standalone notebooks keep the original canvas. Answers saved as notes retain the entire sheet.
export function notebookPageHeight(page: HandwritingPage) {
  return page.size === 'A4' ? INK_HEIGHT : 1200;
}

export function handwritingDraftKey(account: string, course: string, problem: string, part = '') {
  return JSON.stringify([account, course, problem, part]);
}

export function inkPoint(
  x: number,
  y: number,
  pressure: number,
  pageHeight = INK_HEIGHT,
): InkPoint {
  return {
    x: Math.max(0, Math.min(INK_WIDTH, x)),
    y: Math.max(0, Math.min(pageHeight, y)),
    pressure: Math.max(0.2, Math.min(1, pressure || 0.5)),
  };
}

export function redrawInk(
  context: CanvasRenderingContext2D,
  strokes: InkStroke[],
  pageHeight = INK_HEIGHT,
) {
  context.clearRect(0, 0, INK_WIDTH, pageHeight);
  context.globalCompositeOperation = 'source-over';
  paintStrokes(context, strokes);
}

let drafts: Table<HandwritingDraft | LegacyHandwritingDraft, string> | undefined;
function table() {
  if (!drafts) {
    const db = new Dexie('syntara-handwriting-drafts-v1');
    db.version(1).stores({ drafts: 'key' });
    drafts = db.table('drafts');
  }
  return drafts;
}
export type TemporaryInk = Map<string, HandwritingDraft>;

export async function readHandwritingDraft(key: string, temporary?: TemporaryInk) {
  return createHandwritingDraft(key, temporary ? temporary.get(key) : await table().get(key));
}
export async function saveHandwritingDraft(draft: HandwritingDraft, temporary?: TemporaryInk) {
  if (temporary) {
    temporary.set(draft.key, draft);
    return draft.key;
  }
  return table().put(draft);
}

export async function clearHandwritingDrafts(key: string, temporary?: TemporaryInk) {
  const partPrefix = JSON.stringify([key]).slice(0, -1) + ',';
  const matches = (candidate: string) => candidate === key || candidate.startsWith(partPrefix);
  if (temporary) {
    for (const id of temporary.keys()) if (matches(id)) temporary.delete(id);
    return;
  }
  await table()
    .filter((draft) => matches(draft.key))
    .delete();
}
