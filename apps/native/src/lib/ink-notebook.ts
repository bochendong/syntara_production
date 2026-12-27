import type {
  HandwritingDraft,
  HandwritingPage,
  InkPaper,
  InkStroke,
} from '../data/handwriting-draft';

export function encodeNotebook({ pages, activePageId }: HandwritingDraft) {
  return new Blob([JSON.stringify({ version: 1, pages, activePageId })], {
    type: 'application/json',
  });
}

// V1 uses a 1000-unit sheet. Leave room for taller sheets and edge rounding,
// but reject corrupt coordinates before distance-based stroke interpolation.
const MAX_COORDINATE = 2048;

function isStroke(stroke: InkStroke) {
  return (
    stroke &&
    ['pen', 'eraser', 'highlighter'].includes(stroke.tool) &&
    Number.isFinite(stroke.width) &&
    stroke.width > 0 &&
    Array.isArray(stroke.points) &&
    stroke.points.length > 0 &&
    stroke.points.every(
      (point) =>
        point &&
        Number.isFinite(point.x) &&
        Math.abs(point.x) <= MAX_COORDINATE &&
        Number.isFinite(point.y) &&
        Math.abs(point.y) <= MAX_COORDINATE &&
        Number.isFinite(point.pressure),
    )
  );
}

// Workspace notes have no four-page answer limit. Never truncate on load or overwrite a broken note.
export async function decodeNotebook(key: string, file: Blob): Promise<HandwritingDraft> {
  const data = JSON.parse(await file.text());
  const ids = new Set<string>();
  if (
    data?.version !== 1 ||
    !Array.isArray(data.pages) ||
    !data.pages.length ||
    !data.pages.every((page: HandwritingPage) => {
      if (!page || typeof page.imageId !== 'string' || !page.imageId || ids.has(page.imageId))
        return false;
      // The first A4 answer preview used the paper template field for the sheet size.
      if ((page.paper as string | undefined) === 'A4') {
        page.size = 'A4';
        delete page.paper;
      }
      if (page.size !== undefined && page.size !== 'A4') return false;
      if (page.paper !== undefined && typeof page.paper !== 'string') return false;
      ids.add(page.imageId);
      return Array.isArray(page.strokes) && page.strokes.every(isStroke);
    })
  )
    throw new Error('无法读取手写笔记。');
  return {
    key,
    pages: data.pages,
    activePageId: ids.has(data.activePageId) ? data.activePageId : data.pages[0].imageId,
  };
}

export type InkPagePlace = 'before' | 'after' | 'end';

/** Insert a blank sheet around the active one and open it. */
export function addNotebookPage(
  draft: HandwritingDraft,
  place: InkPagePlace = 'end',
  paper?: InkPaper,
): HandwritingDraft {
  const page: HandwritingPage = {
    imageId: crypto.randomUUID(),
    strokes: [],
    ...(paper && { paper }),
  };
  const active = draft.pages.findIndex((item) => item.imageId === draft.activePageId);
  const index =
    place === 'end' || active < 0 ? draft.pages.length : active + (place === 'after' ? 1 : 0);
  return {
    ...draft,
    pages: [...draft.pages.slice(0, index), page, ...draft.pages.slice(index)],
    activePageId: page.imageId,
  };
}
