import { backendJson } from '@/lib/utils/backend-api';

export type NotebookMarkdownPageState = {
  status: 'loading' | 'ready' | 'failed';
  sections: NotebookMarkdownSectionListItem[];
  hasMore: boolean;
  nextCursor: string | null;
  loadingMore?: boolean;
  error?: string;
};

export type NotebookImagePreviewState = {
  status: 'loading' | 'ready' | 'empty' | 'failed';
  imagePath: string | null;
  error?: string;
};

type NotebookMarkdownSectionListItem = {
  id: string;
  title: string;
  order: number;
  summary: string | null;
};

type NotebookMarkdownSectionPage = {
  sections: NotebookMarkdownSectionListItem[];
  page: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
};

type NotebookMarkdownSectionDetail = NotebookMarkdownSectionListItem & {
  notebookId: string;
  courseId: string | null;
  markdown: string;
};

type NotebookWithMarkdownSections = {
  id: string;
  markdownSections: NotebookMarkdownSectionDetail[];
};

const NOTEBOOK_MARKDOWN_REQUEST_TIMEOUT_MS = 30_000;

export async function loadNotebookMarkdownSectionPage(notebookId: string, cursor?: string | null) {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  return backendJson<NotebookMarkdownSectionPage>(
    `/api/notebooks/${encodeURIComponent(notebookId)}/markdown-sections?${params.toString()}`,
    { timeoutMs: NOTEBOOK_MARKDOWN_REQUEST_TIMEOUT_MS },
  );
}

export async function loadNotebookMarkdownSectionDetail(notebookId: string, sectionId: string) {
  return backendJson<{ section: NotebookMarkdownSectionDetail }>(
    `/api/notebooks/${encodeURIComponent(notebookId)}/markdown-sections/${encodeURIComponent(
      sectionId,
    )}`,
    { timeoutMs: NOTEBOOK_MARKDOWN_REQUEST_TIMEOUT_MS },
  );
}

async function loadNotebookWithMarkdownSections(notebookId: string) {
  return backendJson<{ notebook: NotebookWithMarkdownSections }>(
    `/api/notebooks/${encodeURIComponent(notebookId)}?includeScenes=0&includeMarkdown=1`,
    { timeoutMs: NOTEBOOK_MARKDOWN_REQUEST_TIMEOUT_MS },
  );
}

export async function loadBoundedNotebookMarkdownText(
  notebookIds: string[],
  textSectionIds: string[],
) {
  const boundedNotebookIds = Array.from(new Set(notebookIds)).slice(0, 4);
  const wantedSectionIds = new Set(textSectionIds);
  const notebooks = await Promise.all(
    boundedNotebookIds.map(async (notebookId) => ({
      notebookId,
      result: await loadNotebookWithMarkdownSections(notebookId),
    })),
  );
  const candidates = notebooks.flatMap(({ result }) =>
    result.notebook.markdownSections.map((section) => ({ section })),
  );
  const selectedCandidates = (
    wantedSectionIds.size > 0
      ? candidates.filter(({ section }) => wantedSectionIds.has(section.id))
      : candidates
  ).slice(0, 6);
  return selectedCandidates
    .map(({ section }, index) => {
      const title = section.title || `文本 ${index + 1}`;
      return [`## ${title}`, section.markdown.trim()].filter(Boolean).join('\n\n');
    })
    .join('\n\n')
    .trim();
}

export function firstSlidePreviewImage(slide: unknown): string | null {
  if (!slide || typeof slide !== 'object' || Array.isArray(slide)) return null;
  const elements = (slide as { elements?: unknown }).elements;
  if (!Array.isArray(elements)) return null;
  for (const element of elements) {
    if (!element || typeof element !== 'object' || Array.isArray(element)) continue;
    const record = element as { type?: unknown; src?: unknown };
    const src = typeof record.src === 'string' ? record.src.trim() : '';
    if (
      record.type === 'image' &&
      (src.startsWith('/') || src.startsWith('http://') || src.startsWith('https://'))
    ) {
      return src;
    }
  }
  return null;
}
