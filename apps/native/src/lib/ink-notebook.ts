import type { HandwritingDraft, HandwritingPage, InkStroke } from '../data/handwriting-draft';

export function encodeNotebook({ pages, activePageId }: HandwritingDraft) {
  return new Blob([JSON.stringify({ version: 1, pages, activePageId })], {
    type: 'application/json',
  });
}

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
        Number.isFinite(point.y) &&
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

export function addNotebookPage(draft: HandwritingDraft): HandwritingDraft {
  const page = { imageId: crypto.randomUUID(), strokes: [] };
  return { ...draft, pages: [...draft.pages, page], activePageId: page.imageId };
}
