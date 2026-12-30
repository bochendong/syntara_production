import {
  ChevronLeft,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { SetStateAction, Dispatch, RefObject } from 'react';
import { MessageResponse } from '@/components/ai-elements/message';
import { LearnWorkspaceDialog } from '@/components/learn/learn-workspace-dialog';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { CourseResourceKind } from './course-resources';
import { SourceLibraryGeneratedCover, SourceLibraryListCardFace } from './source-library-card';
import {
  sourceLibraryTextFromBlocks,
  sourceUploadStatusIsProcessing,
  sourceUploadStatusLabel,
  type LearnSourceUploadItem,
} from './source-uploads';
import type { SourceLibrary } from './use-source-library';
import type { SourceLibraryState } from './use-source-library-state';

type SourceLibraryDialogProps = {
  libraryState: SourceLibraryState;
  canUploadCourseContentFromChat: boolean;
  sourceLibrary: SourceLibrary;
  activeCourseIsOwner: boolean;
  sourceUploading: boolean;
  activeSourceUploadItems: LearnSourceUploadItem[];
  setSourceUploadItems: Dispatch<SetStateAction<LearnSourceUploadItem[]>>;
  activeCourseId: string | null;
  retryCourseResource: (kind: CourseResourceKind) => void;
  sourceDocumentInputRef: RefObject<HTMLInputElement | null>;
};

export function SourceLibraryDialog({
  libraryState,
  canUploadCourseContentFromChat,
  sourceLibrary,
  activeCourseIsOwner,
  sourceUploading,
  activeSourceUploadItems,
  setSourceUploadItems,
  activeCourseId,
  retryCourseResource,
  sourceDocumentInputRef,
}: SourceLibraryDialogProps) {
  const {
    sourceUploadPanelOpen,
    setSourceUploadDialogOpen,
    setSelectedSourceLibraryTileId,
    setSourceLibraryDetailView,
    setSourceLibraryImageExpanded,
    sourceLibraryImageExpanded,
    setSourceLibraryTextCache,
  } = libraryState;
  const {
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
  } = sourceLibrary;
  return (
    <LearnWorkspaceDialog
      open={sourceUploadPanelOpen}
      onOpenChange={setSourceUploadDialogOpen}
      title="原始讲义库"
      description={
        canUploadCourseContentFromChat
          ? '浏览课程文件和整理好的正文；第一个位置用于上传新的课程文件。'
          : '浏览老师提供的课程文件和整理好的正文。'
      }
      showCloseButton={!selectedSourceLibraryTile}
    >
      <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-slate-950">
        {selectedSourceLibraryTile ? (
          <div className="shrink-0 border-b border-slate-200/70 bg-gradient-to-b from-slate-50 to-white px-5 py-4 dark:border-white/10 dark:from-slate-900 dark:to-slate-950 sm:px-6">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedSourceLibraryTileId(null);
                  setSourceLibraryDetailView('image');
                  setSourceLibraryImageExpanded(false);
                }}
                className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-slate-300 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white"
                aria-label="返回原始讲义库"
              >
                <ChevronLeft className="size-4" strokeWidth={1.9} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-700 dark:bg-sky-400/15 dark:text-sky-100">
                    {selectedSourceLibraryTile.typeLabel}
                  </span>
                  {selectedSourceLibraryTile.dateLabel ? (
                    <span className="text-slate-400 dark:text-slate-500">
                      {selectedSourceLibraryTile.dateLabel}
                    </span>
                  ) : null}
                  {selectedSourceLibraryTile.status ? (
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-1',
                        sourceUploadStatusIsProcessing(selectedSourceLibraryTile.status)
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-100'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-100',
                      )}
                    >
                      {sourceUploadStatusLabel(selectedSourceLibraryTile.status)}
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-2 truncate text-lg font-semibold tracking-tight text-slate-950 dark:text-white">
                  {selectedSourceLibraryTile.title}
                </h2>
                <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                  {selectedSourceLibraryTile.subtitle}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {showSourceLibraryViewSwitch ? (
                  <div className="hidden items-center rounded-xl bg-slate-100 p-1 text-xs font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300 sm:inline-flex">
                    {(['text', 'image'] as const).map((view) => (
                      <button
                        key={view}
                        type="button"
                        onClick={() => {
                          setSourceLibraryDetailView(view);
                          if (view === 'text') setSourceLibraryImageExpanded(false);
                        }}
                        className={cn(
                          'rounded-lg px-3 py-1.5 transition',
                          effectiveSourceLibraryDetailView === view
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                            : 'hover:text-slate-900 dark:hover:text-white',
                        )}
                      >
                        {view === 'text' ? '文本' : '图片'}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSourceUploadDialogOpen(false)}
                  className="inline-flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:hover:bg-white/10 dark:hover:text-white"
                  aria-label="关闭原始讲义库"
                >
                  <X className="size-4" strokeWidth={1.9} />
                </button>
                {selectedSourceLibraryTile.sourceHash && activeCourseIsOwner ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDeleteSourceLibraryTile(selectedSourceLibraryTile)}
                    disabled={deletingSourceHashes.includes(selectedSourceLibraryTile.sourceHash)}
                    className="h-9 rounded-full border-rose-200 bg-white px-3 text-xs font-semibold text-rose-600 shadow-sm hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-300/20 dark:bg-white/5 dark:text-rose-200 dark:hover:bg-rose-400/10"
                  >
                    {deletingSourceHashes.includes(selectedSourceLibraryTile.sourceHash) ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" strokeWidth={1.8} />
                    ) : (
                      <Trash2 className="mr-1.5 size-3.5" strokeWidth={1.8} />
                    )}
                    删除原始讲义
                  </Button>
                ) : null}
              </div>
            </div>
            {showSourceLibraryViewSwitch ? (
              <div className="mt-4 inline-flex items-center rounded-xl bg-slate-100 p-1 text-xs font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300 sm:hidden">
                {(['text', 'image'] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => {
                      setSourceLibraryDetailView(view);
                      if (view === 'text') setSourceLibraryImageExpanded(false);
                    }}
                    className={cn(
                      'rounded-lg px-4 py-1.5 transition',
                      effectiveSourceLibraryDetailView === view
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                        : 'hover:text-slate-900 dark:hover:text-white',
                    )}
                  >
                    {view === 'text' ? '文本' : '图片'}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/70 px-6 py-4 dark:border-white/10">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-950 dark:text-white">
                原始讲义库
              </h2>
              <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span>{sourceLibraryStatusText}</span>
                {sourceUploading ? (
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-100">
                    <Loader2 className="size-3 animate-spin" />
                    入库中
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex min-w-0 shrink-0 justify-end">
              {activeSourceUploadItems.some(
                (item) => !sourceUploadStatusIsProcessing(item.status),
              ) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 rounded-full px-3 text-xs"
                  onClick={() =>
                    setSourceUploadItems((items) =>
                      items.filter(
                        (item) =>
                          item.courseId !== activeCourseId ||
                          sourceUploadStatusIsProcessing(item.status),
                      ),
                    )
                  }
                >
                  清空完成项
                </Button>
              ) : null}
            </div>
          </div>
        )}

        {selectedSourceLibraryTile ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-10 pt-6">
            <div className="flex justify-center">
              {effectiveSourceLibraryDetailView === 'text' ? (
                <div className="w-full max-w-[760px] px-6 py-6">
                  {selectedSourceLibraryHasText ? (
                    <MessageResponse className="text-[15px] leading-8 text-slate-800 dark:text-slate-100 [&_a]:text-blue-600 [&_a]:underline-offset-4 hover:[&_a]:underline dark:[&_a]:text-blue-300">
                      {selectedSourceLibraryText}
                    </MessageResponse>
                  ) : (
                    <div className="grid min-h-64 place-items-center text-center text-sm text-slate-500 dark:text-slate-400">
                      <div className="max-w-sm">
                        <FileText className="mx-auto size-7 text-slate-300" strokeWidth={1.7} />
                        <p className="mt-3 font-medium text-slate-700 dark:text-slate-200">
                          {selectedSourceLibraryTextLoading
                            ? '正在读取文本'
                            : selectedSourceLibraryTextState?.status === 'failed'
                              ? '文本读取失败'
                              : '没有可预览的文本'}
                        </p>
                        <p className="mt-1 text-xs leading-5">
                          {selectedSourceLibraryTextLoading
                            ? '正在加载这本笔记的正文内容。'
                            : selectedSourceLibraryTextState?.error ||
                              '这份原始讲义暂时没有整理出的正文文本。'}
                        </p>
                        {selectedSourceLibraryTextState?.status === 'failed' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-4 h-8 rounded-full px-3 text-xs"
                            onClick={() => loadSourceLibraryTileText(selectedSourceLibraryTile)}
                          >
                            <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                            重试读取
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              ) : selectedSourceLibraryTile.coverImagePath ? (
                <div
                  className="relative w-full transition-[max-width] duration-200 ease-out"
                  style={{ maxWidth: sourceLibraryImageExpanded ? 1080 : 760 }}
                >
                  <img
                    src={selectedSourceLibraryTile.coverImagePath}
                    alt=""
                    className="w-full rounded-[18px] border border-slate-200 bg-white shadow-[0_20px_48px_rgba(15,23,42,0.16)] dark:border-white/10 dark:bg-slate-900"
                    loading="lazy"
                  />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setSourceLibraryImageExpanded((expanded) => !expanded)}
                        className="absolute right-3 top-3 inline-flex size-9 items-center justify-center rounded-full border border-white/80 bg-white/85 text-slate-700 shadow-[0_10px_24px_rgba(15,23,42,0.18)] backdrop-blur transition hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 dark:border-white/15 dark:bg-slate-950/78 dark:text-slate-100 dark:hover:bg-slate-900"
                        aria-label={sourceLibraryImageExpanded ? '缩小图片' : '放大图片'}
                      >
                        {sourceLibraryImageExpanded ? (
                          <Minimize2 className="size-4" strokeWidth={1.9} />
                        ) : (
                          <Maximize2 className="size-4" strokeWidth={1.9} />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="left" className="font-medium">
                      {sourceLibraryImageExpanded ? '缩小图片' : '放大图片'}
                    </TooltipContent>
                  </Tooltip>
                </div>
              ) : (
                <div className="aspect-[0.707] w-full max-w-[760px] overflow-hidden rounded-[18px] border border-slate-200 shadow-[0_20px_48px_rgba(15,23,42,0.16)] dark:border-white/10">
                  <SourceLibraryGeneratedCover tile={selectedSourceLibraryTile} size="detail" />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-7">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] content-start gap-x-10 gap-y-11">
              {sourceLibraryPendingEntries.length > 0 || sourceLibraryFailedEntries.length > 0 ? (
                <div
                  role={sourceLibraryFailedEntries.length > 0 ? 'alert' : 'status'}
                  aria-live="polite"
                  className={cn(
                    'col-span-full rounded-2xl border px-4 py-3 text-left text-xs leading-5',
                    sourceLibraryFailedEntries.length > 0
                      ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-300/20 dark:bg-rose-400/10 dark:text-rose-100'
                      : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-300/20 dark:bg-sky-400/10 dark:text-sky-100',
                  )}
                >
                  {sourceLibraryPendingEntries.length > 0 ? (
                    <p className="inline-flex items-center gap-2 font-medium">
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      正在加载
                      {sourceLibraryPendingEntries.map(({ label }) => label).join('、')}
                      ；完成前不会把原始讲义库判定为空。
                    </p>
                  ) : null}
                  {sourceLibraryFailedEntries.map(({ kind, label, state }) => (
                    <div
                      key={kind}
                      className="mt-1 flex flex-wrap items-start justify-between gap-2 first:mt-0"
                    >
                      <p className="min-w-0 flex-1">
                        <span className="font-semibold">{label}加载失败：</span>
                        {state.error || '服务端没有返回错误原因'}
                        {state.usingCachedData ? '（当前保留缓存内容）' : ''}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 rounded-full border-current/30 bg-transparent px-2.5 text-[11px] hover:bg-white/60 dark:hover:bg-white/10"
                        onClick={() => retryCourseResource(kind)}
                      >
                        <RefreshCw className="mr-1 size-3" aria-hidden="true" />
                        重试
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
              {canUploadCourseContentFromChat ? (
                <div className="min-w-0 text-center">
                  <button
                    type="button"
                    disabled={sourceUploading}
                    onClick={() => sourceDocumentInputRef.current?.click()}
                    className="group mx-auto flex aspect-[0.707] w-full max-w-[142px] items-center justify-center rounded-[16px] border-2 border-dashed border-sky-300 bg-white text-sky-600 transition hover:border-sky-400 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-60 dark:border-sky-300/40 dark:bg-white/[0.03] dark:text-sky-200 dark:hover:bg-sky-400/10"
                    aria-label="上传文件"
                  >
                    {sourceUploading ? (
                      <Loader2 className="size-7 animate-spin" strokeWidth={1.8} />
                    ) : (
                      <Plus className="size-8 transition group-hover:scale-110" strokeWidth={1.8} />
                    )}
                  </button>
                  <p className="mt-3 truncate text-sm font-semibold text-sky-600 dark:text-sky-200">
                    上传文件
                  </p>
                </div>
              ) : null}

              {allSourceLibraryTiles.map((tile) => {
                const status = tile.status;
                const deletingSource = tile.sourceHash
                  ? deletingSourceHashes.includes(tile.sourceHash)
                  : false;
                const reindexingSource = tile.sourceHash
                  ? reindexingSourceHashes.includes(tile.sourceHash)
                  : false;
                const openTile = () => {
                  const preloadedText = sourceLibraryTextFromBlocks(tile.textBlocks);
                  if (preloadedText) {
                    setSourceLibraryTextCache((current) => ({
                      ...current,
                      [tile.id]: { status: 'ready', text: preloadedText },
                    }));
                  } else {
                    loadSourceLibraryTileText(tile);
                  }
                  setSourceLibraryDetailView(
                    preloadedText || !tile.coverImagePath ? 'text' : 'image',
                  );
                  setSourceLibraryImageExpanded(false);
                  setSelectedSourceLibraryTileId(tile.id);
                };
                return (
                  <div key={tile.id} className="min-w-0 text-center">
                    <div
                      className={cn(
                        'relative mx-auto w-full',
                        tile.tileKind === 'notebook' ? 'max-w-[210px]' : 'max-w-[142px]',
                      )}
                    >
                      <button
                        type="button"
                        aria-label={`查看 ${tile.title}`}
                        onClick={openTile}
                        disabled={deletingSource}
                        className={cn(
                          'group block w-full focus-visible:outline-none disabled:cursor-wait disabled:opacity-55',
                          tile.tileKind === 'notebook' &&
                            'transition duration-150 hover:-translate-y-1 hover:-rotate-[0.6deg]',
                        )}
                      >
                        <span
                          className={cn(
                            'relative block w-full transition group-focus-visible:ring-2 group-focus-visible:ring-sky-300',
                            tile.tileKind === 'notebook'
                              ? 'aspect-[3/4] min-h-[220px]'
                              : 'aspect-[0.707] overflow-hidden rounded-[14px] border border-slate-200 bg-white shadow-[0_10px_24px_rgba(15,23,42,0.12)] group-hover:-translate-y-0.5 group-hover:shadow-[0_16px_30px_rgba(15,23,42,0.16)] dark:border-white/10 dark:bg-slate-900',
                          )}
                        >
                          <SourceLibraryListCardFace tile={tile} />
                          {status ? (
                            <span
                              className={cn(
                                'absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-sm backdrop-blur',
                                sourceUploadStatusIsProcessing(status)
                                  ? 'bg-sky-100/90 text-sky-700 dark:bg-sky-400/20 dark:text-sky-100'
                                  : 'bg-rose-100/90 text-rose-700 dark:bg-rose-400/20 dark:text-rose-100',
                              )}
                            >
                              {sourceUploadStatusLabel(status)}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </div>
                    {tile.tileKind !== 'notebook' ? (
                      <button
                        type="button"
                        onClick={openTile}
                        disabled={deletingSource}
                        className="mt-3 block w-full min-w-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-wait disabled:opacity-55"
                      >
                        <span className="block line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-sky-600 dark:text-sky-200">
                          {tile.title}
                        </span>
                        <span className="mt-1 block truncate text-xs text-slate-500 dark:text-slate-400">
                          {tile.dateLabel || tile.typeLabel}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-400 dark:text-slate-500">
                          {tile.subtitle}
                        </span>
                      </button>
                    ) : null}
                    {tile.error ? (
                      <span
                        className="mt-1 block line-clamp-2 text-[11px] leading-4 text-rose-600 dark:text-rose-300"
                        title={tile.error}
                      >
                        {tile.error}
                      </span>
                    ) : null}
                    {status === 'index_failed' && tile.sourceHash && activeCourseIsOwner ? (
                      <button
                        type="button"
                        onClick={() => void handleRetrySourceIndex(tile)}
                        disabled={reindexingSource || deletingSource}
                        className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 disabled:cursor-wait disabled:opacity-60 dark:border-sky-300/20 dark:bg-sky-400/10 dark:text-sky-100"
                      >
                        {reindexingSource ? <Loader2 className="size-3 animate-spin" /> : null}
                        重试索引
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </LearnWorkspaceDialog>
  );
}
