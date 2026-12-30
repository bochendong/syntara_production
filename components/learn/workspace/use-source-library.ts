import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type SetStateAction,
  type Dispatch,
  type RefObject,
} from 'react';
import { toast } from '@/lib/notifications/client-toast';
import {
  deleteCourseSourceUpload,
  getCourseSourceUploadText,
  retryCourseSourceIndex,
  type CourseSourceUploadRecord,
} from '@/lib/utils/course-source-upload-api';
import type { CourseRecord } from '@/lib/utils/database';
import type { StageListItem } from '@/lib/utils/stage-storage';
import {
  courseSourceUploadIsKnowledgeReady,
  type CourseAssetCacheEntry,
  type CourseResourceKind,
  type ResourceLoadState,
} from './course-resources';
import { loadBoundedNotebookMarkdownText } from './notebook-preview';
import type { SourceLibraryTile } from './source-library-card';
import {
  formatLibraryItemDate,
  persistedSourceUploadTileState,
  sourceLibraryTextFromBlocks,
  sourceUploadKindLabel,
  type LearnSourceUploadItem,
  type SourceLibraryDetailView,
} from './source-uploads';
import type { CourseRequests } from './use-course-requests';
import type { SourceLibraryState } from './use-source-library-state';

type SourceLibraryOptions = {
  activeCourseSourceUploads: CourseSourceUploadRecord[];
  notebooks: StageListItem[];
  activeCourseId: string | null;
  activeSourceUploadItems: LearnSourceUploadItem[];
  sourcesLoadState: ResourceLoadState;
  notebooksHydrationWanted: boolean;
  notebooksLoadState: ResourceLoadState;
  libraryState: SourceLibraryState;
  activeCourse: CourseRecord | null;
  activeCourseIsOwner: boolean;
  setCourseSourceUploads: Dispatch<SetStateAction<CourseSourceUploadRecord[]>>;
  courseAssetCacheRef: RefObject<Map<string, CourseAssetCacheEntry>>;
  requests: Pick<
    CourseRequests,
    'setResourceLoadAttempts' | 'markCourseContentMutation' | 'retryCourseResource'
  >;
};

export function useSourceLibrary({
  activeCourseSourceUploads,
  notebooks,
  activeCourseId,
  activeSourceUploadItems,
  sourcesLoadState,
  notebooksHydrationWanted,
  notebooksLoadState,
  libraryState,
  activeCourse,
  activeCourseIsOwner,
  setCourseSourceUploads,
  courseAssetCacheRef,
  requests,
}: SourceLibraryOptions) {
  const {
    selectedSourceLibraryTileId,
    sourceLibraryTextCache,
    setSourceLibraryTextCache,
    setSelectedSourceLibraryTileId,
    sourceLibraryDetailView,
    setSourceLibraryDetailView,
    setSourceLibraryImageExpanded,
  } = libraryState;
  const { setResourceLoadAttempts, markCourseContentMutation, retryCourseResource } = requests;
  const [deletingSourceHashes, setDeletingSourceHashes] = useState<string[]>([]);
  const [reindexingSourceHashes, setReindexingSourceHashes] = useState<string[]>([]);

  const syncedCourseSourceUploads = useMemo(
    () => activeCourseSourceUploads.filter(courseSourceUploadIsKnowledgeReady),
    [activeCourseSourceUploads],
  );

  const sourceBackedNotebookIds = useMemo(() => {
    const ids = new Set<string>();
    for (const upload of syncedCourseSourceUploads) {
      for (const notebookId of upload.notebookIds) ids.add(notebookId);
    }
    return ids;
  }, [syncedCourseSourceUploads]);

  const sourceLibraryTiles = useMemo<SourceLibraryTile[]>(() => {
    const uploadTiles = syncedCourseSourceUploads.map((upload) => {
      const isProblemBank = upload.allQuestionUpload === true || upload.kind === 'problem_bank';
      const sectionCount = upload.stats.sectionCount || upload.sectionIds.length;
      const problemCount = upload.stats.problemCount || upload.problemIds.length;
      const updatedLabel = formatLibraryItemDate(upload.updatedAt);
      const persistedState = persistedSourceUploadTileState(upload);
      return {
        id: `source-${upload.courseId}-${upload.sourceHash}`,
        courseId: upload.courseId,
        tileKind: 'source' as const,
        title: upload.topic || upload.title,
        subtitle: isProblemBank
          ? problemCount > 0
            ? `${problemCount} 道题`
            : '题库文件'
          : sectionCount > 0
            ? `${sectionCount} 段文本`
            : sourceUploadKindLabel(upload.kind),
        dateLabel: updatedLabel,
        coverImagePath: isProblemBank ? null : upload.coverImagePath,
        placeholderLabel: isProblemBank ? '题库' : '原始讲义',
        typeLabel: isProblemBank ? '题库' : sourceUploadKindLabel(upload.kind),
        updatedAt: Date.parse(upload.updatedAt) || 0,
        isProblemBank,
        status: persistedState.status,
        error: persistedState.error,
        sourceHash: upload.sourceHash,
        textNotebookIds: upload.notebookIds,
        textSectionIds: upload.sectionIds,
        textBlocks: (upload.textSections || []).map((section) => ({
          id: section.id,
          title: section.title,
          markdown: section.markdown,
        })),
      };
    });

    const notebookTiles = notebooks
      .filter((notebook) => !sourceBackedNotebookIds.has(notebook.id))
      .map((notebook) => ({
        id: `notebook-${notebook.id}`,
        courseId: notebook.courseId || activeCourseId || '',
        tileKind: 'notebook' as const,
        title: notebook.name,
        subtitle:
          notebook.notebookKind === 'markdown'
            ? `${notebook.sectionCount || 0} 段文本`
            : `${notebook.sceneCount || 0} 页`,
        dateLabel: formatLibraryItemDate(notebook.updatedAt),
        coverImagePath: notebook.coverImagePath || null,
        placeholderLabel: notebook.notebookKind === 'markdown' ? '资料' : '图片笔记',
        typeLabel: notebook.notebookKind === 'markdown' ? '笔记本' : '图片笔记本',
        updatedAt: notebook.updatedAt || 0,
        isProblemBank: false,
        status: null,
        error: null,
        sourceHash: null,
        textNotebookIds: notebook.notebookKind === 'markdown' ? [notebook.id] : [],
        textSectionIds: [],
        textBlocks: [],
      }));

    return [...uploadTiles, ...notebookTiles].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [activeCourseId, notebooks, sourceBackedNotebookIds, syncedCourseSourceUploads]);

  const transientSourceUploadTiles = useMemo<SourceLibraryTile[]>(
    () =>
      activeSourceUploadItems
        .filter((item) => item.status !== 'stored')
        .map((item) => ({
          id: `transient-${item.courseId}-${item.id}`,
          courseId: item.courseId,
          tileKind: 'transient' as const,
          title: item.fileName,
          subtitle:
            item.status === 'ingesting'
              ? '入库中'
              : item.status === 'ingesting_slow'
                ? '较慢，但仍在处理'
                : '入库失败',
          dateLabel: formatLibraryItemDate(item.updatedAt),
          coverImagePath: null,
          placeholderLabel: item.sourceKind === 'problem_bank' ? '题库' : '原始讲义',
          typeLabel: sourceUploadKindLabel(item.sourceKind),
          updatedAt: item.updatedAt,
          isProblemBank: item.sourceKind === 'problem_bank',
          status: item.status,
          error: item.error ?? null,
          sourceHash: null,
          textNotebookIds: [],
          textSectionIds: [],
          textBlocks: [],
        })),
    [activeSourceUploadItems],
  );

  const allSourceLibraryTiles = useMemo(
    () =>
      [...transientSourceUploadTiles, ...sourceLibraryTiles].filter(
        (tile) => tile.courseId === activeCourseId,
      ),
    [activeCourseId, sourceLibraryTiles, transientSourceUploadTiles],
  );

  const sourceLibraryResourceEntries: Array<{
    kind: CourseResourceKind;
    label: string;
    state: ResourceLoadState;
  }> = [
    { kind: 'sources', label: '原始讲义', state: sourcesLoadState },
    ...(notebooksHydrationWanted ||
    notebooksLoadState.status === 'loading' ||
    notebooksLoadState.status === 'ready' ||
    notebooksLoadState.status === 'empty' ||
    notebooksLoadState.status === 'error'
      ? [{ kind: 'notebooks' as const, label: '笔记本', state: notebooksLoadState }]
      : []),
  ];

  const sourceLibraryPendingEntries = sourceLibraryResourceEntries.filter(
    ({ state }) => state.status === 'idle' || state.status === 'loading',
  );

  const sourceLibraryFailedEntries = sourceLibraryResourceEntries.filter(
    ({ state }) => state.status === 'error',
  );

  const sourceLibraryStatusText = (() => {
    const parts: string[] = [];
    if (allSourceLibraryTiles.length > 0) {
      parts.push(
        sourceLibraryPendingEntries.length > 0 || sourceLibraryFailedEntries.length > 0
          ? `已显示 ${allSourceLibraryTiles.length} 个项目`
          : `${allSourceLibraryTiles.length} 个项目`,
      );
    }
    if (sourceLibraryPendingEntries.length > 0) {
      parts.push(`${sourceLibraryPendingEntries.map(({ label }) => label).join('、')}加载中`);
    }
    if (sourceLibraryFailedEntries.length > 0) {
      parts.push(`${sourceLibraryFailedEntries.map(({ label }) => label).join('、')}加载失败`);
    }
    return parts.length > 0 ? parts.join(' · ') : '0 个项目';
  })();

  const selectedSourceLibraryTile = useMemo(
    () => allSourceLibraryTiles.find((tile) => tile.id === selectedSourceLibraryTileId) ?? null,
    [allSourceLibraryTiles, selectedSourceLibraryTileId],
  );

  const selectedSourceLibraryTextState = selectedSourceLibraryTile
    ? sourceLibraryTextCache[selectedSourceLibraryTile.id]
    : undefined;

  const loadSourceLibraryTileText = useCallback(
    (tile: SourceLibraryTile) => {
      const canLoadSourceText = Boolean(tile.tileKind === 'source' && tile.sourceHash);
      const canLoadNotebookText = tile.textNotebookIds.length > 0;
      if (!canLoadSourceText && !canLoadNotebookText) {
        setSourceLibraryTextCache((current) => ({
          ...current,
          [tile.id]: { status: 'empty', text: '' },
        }));
        return;
      }
      setSourceLibraryTextCache((current) => ({
        ...current,
        [tile.id]: { status: 'loading', text: '' },
      }));
      const textRequest =
        canLoadSourceText && tile.sourceHash
          ? getCourseSourceUploadText({
              courseId: tile.courseId,
              sourceHash: tile.sourceHash,
            }).then((source) => sourceLibraryTextFromBlocks(source.textSections))
          : loadBoundedNotebookMarkdownText(tile.textNotebookIds, tile.textSectionIds);

      void textRequest
        .then((text) => {
          setSourceLibraryTextCache((current) => ({
            ...current,
            [tile.id]: {
              status: text ? 'ready' : 'empty',
              text,
            },
          }));
        })
        .catch((error) => {
          setSourceLibraryTextCache((current) => ({
            ...current,
            [tile.id]: {
              status: 'failed',
              text: '',
              error: error instanceof Error ? error.message : '文本读取失败',
            },
          }));
        });
    },
    [setSourceLibraryTextCache],
  );

  useEffect(() => {
    if (
      !selectedSourceLibraryTileId?.startsWith('notebook-') ||
      selectedSourceLibraryTile ||
      sourcesLoadState.status === 'idle' ||
      sourcesLoadState.status === 'loading'
    ) {
      return;
    }
    const notebookId = selectedSourceLibraryTileId.slice('notebook-'.length);
    const replacement = allSourceLibraryTiles.find(
      (tile) => tile.tileKind === 'source' && tile.textNotebookIds.includes(notebookId),
    );
    if (!replacement) return;
    setSelectedSourceLibraryTileId(replacement.id);
    const preloadedText = sourceLibraryTextFromBlocks(replacement.textBlocks);
    if (preloadedText) {
      setSourceLibraryTextCache((current) => ({
        ...current,
        [replacement.id]: { status: 'ready', text: preloadedText },
      }));
    } else {
      loadSourceLibraryTileText(replacement);
    }
  }, [
    allSourceLibraryTiles,
    loadSourceLibraryTileText,
    selectedSourceLibraryTile,
    selectedSourceLibraryTileId,
    sourcesLoadState.status,
    setSelectedSourceLibraryTileId,
    setSourceLibraryTextCache,
  ]);

  const selectedSourceLibraryHasImage = Boolean(selectedSourceLibraryTile?.coverImagePath);

  const selectedSourceLibraryPreloadedText = selectedSourceLibraryTile
    ? sourceLibraryTextFromBlocks(selectedSourceLibraryTile.textBlocks)
    : '';

  const selectedSourceLibraryText =
    selectedSourceLibraryPreloadedText.trim() || selectedSourceLibraryTextState?.text.trim() || '';

  const selectedSourceLibraryHasText =
    Boolean(selectedSourceLibraryPreloadedText.trim()) ||
    (selectedSourceLibraryTextState?.status === 'ready' && selectedSourceLibraryText.length > 0);

  const selectedSourceLibraryTextResolved =
    selectedSourceLibraryTextState?.status === 'empty' ||
    selectedSourceLibraryTextState?.status === 'failed';

  const selectedSourceLibraryTextLoading =
    selectedSourceLibraryTextState?.status === 'loading' ||
    (Boolean(
      selectedSourceLibraryTile?.sourceHash || selectedSourceLibraryTile?.textNotebookIds.length,
    ) &&
      !selectedSourceLibraryTile?.textBlocks.length &&
      !selectedSourceLibraryTextState);

  const showSourceLibraryViewSwitch = selectedSourceLibraryHasImage && selectedSourceLibraryHasText;

  const effectiveSourceLibraryDetailView: SourceLibraryDetailView = showSourceLibraryViewSwitch
    ? sourceLibraryDetailView
    : selectedSourceLibraryHasText ||
        selectedSourceLibraryTextResolved ||
        selectedSourceLibraryTextLoading ||
        !selectedSourceLibraryHasImage
      ? 'text'
      : 'image';

  const handleDeleteSourceLibraryTile = useCallback(
    async (tile: SourceLibraryTile) => {
      if (
        !activeCourse?.id ||
        !activeCourseIsOwner ||
        tile.courseId !== activeCourse.id ||
        !tile.sourceHash
      )
        return;
      const sourceHash = tile.sourceHash;
      if (deletingSourceHashes.includes(sourceHash)) return;
      const confirmed = window.confirm(
        `确定删除“${tile.title}”吗？\n\n这会删除这份原始讲义生成的正文、笔记本、专属记忆和索引记录；课程题库会完整保留。`,
      );
      if (!confirmed) return;

      setDeletingSourceHashes((current) =>
        current.includes(sourceHash) ? current : [...current, sourceHash],
      );
      try {
        await deleteCourseSourceUpload({
          courseId: activeCourse.id,
          sourceHash,
        });
        setCourseSourceUploads((current) =>
          current.filter(
            (upload) => upload.courseId !== activeCourse.id || upload.sourceHash !== sourceHash,
          ),
        );
        setSourceLibraryTextCache((current) => {
          const next = { ...current };
          delete next[tile.id];
          return next;
        });
        if (selectedSourceLibraryTileId === tile.id) {
          setSelectedSourceLibraryTileId(null);
          setSourceLibraryDetailView('image');
          setSourceLibraryImageExpanded(false);
        }
        const cachedAssets = courseAssetCacheRef.current.get(activeCourse.id) ?? {};
        courseAssetCacheRef.current.set(activeCourse.id, {
          ...cachedAssets,
          sourceUploads: (cachedAssets.sourceUploads ?? activeCourseSourceUploads).filter(
            (upload) => upload.sourceHash !== sourceHash,
          ),
        });
        setResourceLoadAttempts((current) => ({
          notebooks: current.notebooks + 1,
          problems: current.problems + 1,
          sources: current.sources + 1,
        }));
        markCourseContentMutation(activeCourse.id);
        toast.success('已删除原始讲义及相关记录');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '删除原始讲义失败');
      } finally {
        setDeletingSourceHashes((current) => current.filter((hash) => hash !== sourceHash));
      }
    },
    [
      activeCourse?.id,
      activeCourseIsOwner,
      activeCourseSourceUploads,
      deletingSourceHashes,
      markCourseContentMutation,
      selectedSourceLibraryTileId,
      courseAssetCacheRef,
      setCourseSourceUploads,
      setResourceLoadAttempts,
      setSelectedSourceLibraryTileId,
      setSourceLibraryDetailView,
      setSourceLibraryImageExpanded,
      setSourceLibraryTextCache,
    ],
  );

  const handleRetrySourceIndex = useCallback(
    async (tile: SourceLibraryTile) => {
      if (
        !activeCourse?.id ||
        !activeCourseIsOwner ||
        tile.courseId !== activeCourse.id ||
        !tile.sourceHash
      )
        return;
      const sourceHash = tile.sourceHash;
      if (reindexingSourceHashes.includes(sourceHash)) return;

      setReindexingSourceHashes((current) =>
        current.includes(sourceHash) ? current : [...current, sourceHash],
      );
      try {
        await retryCourseSourceIndex({
          courseId: activeCourse.id,
          sourceHash,
        });
        const updatedAt = new Date().toISOString();
        setCourseSourceUploads((current) =>
          current.map((upload) =>
            upload.courseId === activeCourse.id && upload.sourceHash === sourceHash
              ? { ...upload, indexStatus: 'indexing', errorReason: null, updatedAt }
              : upload,
          ),
        );
        const cachedAssets = courseAssetCacheRef.current.get(activeCourse.id);
        if (cachedAssets?.sourceUploads) {
          courseAssetCacheRef.current.set(activeCourse.id, {
            ...cachedAssets,
            sourceUploads: cachedAssets.sourceUploads.map((upload) =>
              upload.sourceHash === sourceHash
                ? { ...upload, indexStatus: 'indexing', errorReason: null, updatedAt }
                : upload,
            ),
          });
        }
        retryCourseResource('sources');
        markCourseContentMutation(activeCourse.id);
        toast.success('已重新提交 AI 索引');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '重新索引失败');
      } finally {
        setReindexingSourceHashes((current) => current.filter((hash) => hash !== sourceHash));
      }
    },
    [
      activeCourse?.id,
      activeCourseIsOwner,
      markCourseContentMutation,
      reindexingSourceHashes,
      retryCourseResource,
      courseAssetCacheRef,
      setCourseSourceUploads,
    ],
  );
  return {
    selectedSourceLibraryTile,
    showSourceLibraryViewSwitch,
    effectiveSourceLibraryDetailView,
    handleDeleteSourceLibraryTile,
    deletingSourceHashes,
    sourceLibraryStatusText,
    selectedSourceLibraryHasText,
    selectedSourceLibraryText,
    selectedSourceLibraryTextLoading,
    selectedSourceLibraryTextState,
    loadSourceLibraryTileText,
    sourceLibraryPendingEntries,
    sourceLibraryFailedEntries,
    allSourceLibraryTiles,
    reindexingSourceHashes,
    handleRetrySourceIndex,
  };
}

export type SourceLibrary = ReturnType<typeof useSourceLibrary>;
