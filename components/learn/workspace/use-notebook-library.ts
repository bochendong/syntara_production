import { useCallback, useEffect, useMemo, useState } from 'react';
import { getFirstSlideByStages, type StageListItem } from '@/lib/utils/stage-storage';
import {
  firstSlidePreviewImage,
  loadNotebookMarkdownSectionDetail,
  loadNotebookMarkdownSectionPage,
  type NotebookImagePreviewState,
  type NotebookMarkdownPageState,
} from './notebook-preview';
import type { SourceLibraryTile } from './source-library-card';
import { formatLibraryItemDate, type SourceLibraryTextState } from './source-uploads';

type NotebookLibraryOptions = {
  notebooks: StageListItem[];
  activeCourseId: string | null;
  notebookLibraryPanelOpen: boolean;
};

export function useNotebookLibrary({
  notebooks,
  activeCourseId,
  notebookLibraryPanelOpen,
}: NotebookLibraryOptions) {
  const [notebookLibraryQuery, setNotebookLibraryQuery] = useState('');
  const [notebookLibraryDetailView, setNotebookLibraryDetailView] = useState<
    'content' | 'mind-map'
  >('content');
  const [selectedNotebookLibraryTileId, setSelectedNotebookLibraryTileId] = useState<string | null>(
    null,
  );
  const [notebookMarkdownPageCache, setNotebookMarkdownPageCache] = useState<
    Record<string, NotebookMarkdownPageState>
  >({});
  const [notebookMarkdownSectionCache, setNotebookMarkdownSectionCache] = useState<
    Record<string, SourceLibraryTextState>
  >({});
  const [selectedNotebookSectionIds, setSelectedNotebookSectionIds] = useState<
    Record<string, string>
  >({});
  const [notebookImagePreviewCache, setNotebookImagePreviewCache] = useState<
    Record<string, NotebookImagePreviewState>
  >({});

  const notebookLibraryTiles = useMemo<SourceLibraryTile[]>(() => {
    return notebooks
      .filter((notebook) => (notebook.courseId || activeCourseId) === activeCourseId)
      .map((notebook) => {
        const isMarkdown = (notebook.notebookKind ?? 'image') === 'markdown';
        const sectionCount = notebook.sectionCount || 0;
        return {
          id: `notebook-library-${notebook.id}`,
          courseId: notebook.courseId || activeCourseId || '',
          tileKind: 'notebook' as const,
          title: notebook.name,
          subtitle: `${sectionCount} 章节`,
          dateLabel: formatLibraryItemDate(notebook.updatedAt),
          coverImagePath: notebook.coverImagePath || null,
          placeholderLabel: 'NOTEBOOK',
          typeLabel: isMarkdown ? 'Markdown' : '讲义',
          updatedAt: notebook.updatedAt || 0,
          isProblemBank: false,
          status: null,
          error: null,
          sourceHash: null,
          textNotebookIds: isMarkdown ? [notebook.id] : [],
          textSectionIds: [],
          textBlocks: [],
        };
      })
      .sort(
        (left, right) =>
          right.updatedAt - left.updatedAt || left.title.localeCompare(right.title, 'zh-CN'),
      );
  }, [activeCourseId, notebooks]);

  const filteredNotebookLibraryTiles = useMemo(() => {
    const query = notebookLibraryQuery.trim().toLowerCase();
    if (!query) return notebookLibraryTiles;
    const terms = query.split(/\s+/).filter(Boolean);
    return notebookLibraryTiles.filter((tile) => {
      const haystack = [tile.title, tile.typeLabel, tile.subtitle].join('\n').toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [notebookLibraryQuery, notebookLibraryTiles]);

  const selectedNotebookLibraryTile = useMemo(
    () => notebookLibraryTiles.find((tile) => tile.id === selectedNotebookLibraryTileId) ?? null,
    [notebookLibraryTiles, selectedNotebookLibraryTileId],
  );

  const selectedNotebookLibraryId = selectedNotebookLibraryTile?.id.startsWith('notebook-library-')
    ? selectedNotebookLibraryTile.id.slice('notebook-library-'.length)
    : null;

  const selectedNotebookLibraryRecord = selectedNotebookLibraryId
    ? notebooks.find((notebook) => notebook.id === selectedNotebookLibraryId)
    : null;

  const selectedNotebookHasMindMap = Boolean(selectedNotebookLibraryRecord?.hasMindMap);

  const selectedNotebookLibraryIsMarkdown = selectedNotebookLibraryTile?.typeLabel === 'Markdown';

  const selectedNotebookMarkdownPageState = selectedNotebookLibraryId
    ? notebookMarkdownPageCache[selectedNotebookLibraryId]
    : undefined;

  const selectedNotebookSectionId = selectedNotebookLibraryId
    ? selectedNotebookSectionIds[selectedNotebookLibraryId] ||
      selectedNotebookMarkdownPageState?.sections[0]?.id ||
      null
    : null;

  const selectedNotebookLibraryTextState =
    selectedNotebookLibraryId && selectedNotebookSectionId
      ? notebookMarkdownSectionCache[`${selectedNotebookLibraryId}:${selectedNotebookSectionId}`]
      : undefined;

  const selectedNotebookLibraryText = selectedNotebookLibraryTextState?.text.trim() || '';

  const selectedNotebookLibraryHasText = selectedNotebookLibraryText.length > 0;

  const selectedNotebookLibraryTextLoading =
    selectedNotebookLibraryTextState?.status === 'loading' ||
    (Boolean(selectedNotebookLibraryTile && selectedNotebookLibraryIsMarkdown) &&
      (selectedNotebookMarkdownPageState?.status === 'loading' ||
        !selectedNotebookMarkdownPageState ||
        (Boolean(selectedNotebookSectionId) && !selectedNotebookLibraryTextState)));

  const selectedNotebookImagePreviewState = selectedNotebookLibraryId
    ? notebookImagePreviewCache[selectedNotebookLibraryId]
    : undefined;

  const selectedNotebookImagePath =
    selectedNotebookLibraryTile?.coverImagePath ||
    selectedNotebookImagePreviewState?.imagePath ||
    null;

  const loadNotebookMarkdownPageForPopup = useCallback(
    async (notebookId: string, loadMore = false, force = false) => {
      const current = notebookMarkdownPageCache[notebookId];
      if (
        (!loadMore &&
          (current?.status === 'ready' ||
            current?.status === 'loading' ||
            (!force && current?.status === 'failed'))) ||
        (loadMore && (!current?.hasMore || !current.nextCursor || current.loadingMore))
      ) {
        return;
      }
      setNotebookMarkdownPageCache((cache) => ({
        ...cache,
        [notebookId]: loadMore
          ? { ...current, status: current?.status || 'loading', loadingMore: true }
          : {
              status: 'loading',
              sections: current?.sections || [],
              hasMore: current?.hasMore || false,
              nextCursor: current?.nextCursor || null,
            },
      }));
      try {
        const result = await loadNotebookMarkdownSectionPage(
          notebookId,
          loadMore ? current?.nextCursor : null,
        );
        const sections = loadMore
          ? Array.from(
              new Map(
                [...(current?.sections || []), ...result.sections].map((section) => [
                  section.id,
                  section,
                ]),
              ).values(),
            )
          : result.sections;
        setNotebookMarkdownPageCache((cache) => ({
          ...cache,
          [notebookId]: {
            status: 'ready',
            sections,
            hasMore: result.page.hasMore,
            nextCursor: result.page.nextCursor,
          },
        }));
        if (sections[0]) {
          setSelectedNotebookSectionIds((selected) =>
            selected[notebookId] ? selected : { ...selected, [notebookId]: sections[0].id },
          );
        }
      } catch (error) {
        setNotebookMarkdownPageCache((cache) => ({
          ...cache,
          [notebookId]: {
            status: 'failed',
            sections: current?.sections || [],
            hasMore: current?.hasMore || false,
            nextCursor: current?.nextCursor || null,
            error: error instanceof Error ? error.message : '章节列表读取失败',
          },
        }));
      }
    },
    [notebookMarkdownPageCache],
  );

  const loadNotebookMarkdownSectionForPopup = useCallback(
    async (notebookId: string, sectionId: string, force = false) => {
      const cacheKey = `${notebookId}:${sectionId}`;
      const current = notebookMarkdownSectionCache[cacheKey];
      if (
        current?.status === 'ready' ||
        current?.status === 'loading' ||
        (!force && current?.status === 'failed')
      ) {
        return;
      }
      setNotebookMarkdownSectionCache((cache) => ({
        ...cache,
        [cacheKey]: { status: 'loading', text: '' },
      }));
      try {
        const result = await loadNotebookMarkdownSectionDetail(notebookId, sectionId);
        const text = result.section.markdown.trim();
        setNotebookMarkdownSectionCache((cache) => ({
          ...cache,
          [cacheKey]: { status: text ? 'ready' : 'empty', text },
        }));
      } catch (error) {
        setNotebookMarkdownSectionCache((cache) => ({
          ...cache,
          [cacheKey]: {
            status: 'failed',
            text: '',
            error: error instanceof Error ? error.message : '章节正文读取失败',
          },
        }));
      }
    },
    [notebookMarkdownSectionCache],
  );

  const loadNotebookImagePreviewForPopup = useCallback(
    async (notebookId: string, coverImagePath: string | null) => {
      const current = notebookImagePreviewCache[notebookId];
      if (
        current?.status === 'ready' ||
        current?.status === 'loading' ||
        current?.status === 'failed'
      ) {
        return;
      }
      if (coverImagePath) {
        setNotebookImagePreviewCache((cache) => ({
          ...cache,
          [notebookId]: { status: 'ready', imagePath: coverImagePath },
        }));
        return;
      }
      setNotebookImagePreviewCache((cache) => ({
        ...cache,
        [notebookId]: { status: 'loading', imagePath: null },
      }));
      try {
        const slides = await getFirstSlideByStages([notebookId]);
        const imagePath = firstSlidePreviewImage(slides[notebookId]);
        setNotebookImagePreviewCache((cache) => ({
          ...cache,
          [notebookId]: {
            status: imagePath ? 'ready' : 'empty',
            imagePath,
          },
        }));
      } catch (error) {
        setNotebookImagePreviewCache((cache) => ({
          ...cache,
          [notebookId]: {
            status: 'failed',
            imagePath: null,
            error: error instanceof Error ? error.message : '封面预览读取失败',
          },
        }));
      }
    },
    [notebookImagePreviewCache],
  );

  useEffect(() => {
    if (!notebookLibraryPanelOpen || !selectedNotebookLibraryTile || !selectedNotebookLibraryId) {
      return;
    }
    if (selectedNotebookLibraryIsMarkdown) {
      void loadNotebookMarkdownPageForPopup(selectedNotebookLibraryId);
      return;
    }
    void loadNotebookImagePreviewForPopup(
      selectedNotebookLibraryId,
      selectedNotebookLibraryTile.coverImagePath,
    );
  }, [
    loadNotebookImagePreviewForPopup,
    loadNotebookMarkdownPageForPopup,
    notebookLibraryPanelOpen,
    selectedNotebookLibraryId,
    selectedNotebookLibraryIsMarkdown,
    selectedNotebookLibraryTile,
  ]);

  useEffect(() => {
    if (
      !notebookLibraryPanelOpen ||
      !selectedNotebookLibraryIsMarkdown ||
      !selectedNotebookLibraryId ||
      !selectedNotebookSectionId
    ) {
      return;
    }
    void loadNotebookMarkdownSectionForPopup(selectedNotebookLibraryId, selectedNotebookSectionId);
  }, [
    loadNotebookMarkdownSectionForPopup,
    notebookLibraryPanelOpen,
    selectedNotebookLibraryId,
    selectedNotebookLibraryIsMarkdown,
    selectedNotebookSectionId,
  ]);
  return {
    setSelectedNotebookLibraryTileId,
    setNotebookLibraryQuery,
    setNotebookLibraryDetailView,
    selectedNotebookLibraryTile,
    notebookLibraryQuery,
    filteredNotebookLibraryTiles,
    notebookLibraryTiles,
    selectedNotebookHasMindMap,
    notebookLibraryDetailView,
    selectedNotebookLibraryId,
    selectedNotebookLibraryIsMarkdown,
    selectedNotebookMarkdownPageState,
    setSelectedNotebookSectionIds,
    selectedNotebookSectionId,
    loadNotebookMarkdownPageForPopup,
    selectedNotebookLibraryHasText,
    selectedNotebookLibraryText,
    selectedNotebookLibraryTextLoading,
    selectedNotebookLibraryTextState,
    loadNotebookMarkdownSectionForPopup,
    selectedNotebookImagePath,
    selectedNotebookImagePreviewState,
  };
}

export type NotebookLibrary = ReturnType<typeof useNotebookLibrary>;
