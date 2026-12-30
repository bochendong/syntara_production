import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileText,
  Loader2,
  Network,
  RefreshCw,
  X,
} from 'lucide-react';
import type { SetStateAction, Dispatch } from 'react';
import { MessageResponse } from '@/components/ai-elements/message';
import { LearnWorkspaceDialog } from '@/components/learn/learn-workspace-dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import type { ResourceLoadState } from './course-resources';
import { SourceLibraryListCardFace } from './source-library-card';
import type { NotebookLibrary } from './use-notebook-library';

type NotebookLibraryDialogProps = {
  notebookLibraryPanelOpen: boolean;
  setNotebookLibraryPanelOpen: Dispatch<SetStateAction<boolean>>;
  notebookLibrary: NotebookLibrary;
  isStudentCourseChat: boolean;
  activeCourse: CourseRecord | null;
  activeCourseId: string | null;
  setReadingNotebook: Dispatch<
    SetStateAction<{ id: string; title?: string; kind?: 'image' | 'markdown' } | null>
  >;
  notebooksLoadState: ResourceLoadState;
};

export function NotebookLibraryDialog({
  notebookLibraryPanelOpen,
  setNotebookLibraryPanelOpen,
  notebookLibrary,
  isStudentCourseChat,
  activeCourse,
  activeCourseId,
  setReadingNotebook,
  notebooksLoadState,
}: NotebookLibraryDialogProps) {
  const {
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
  } = notebookLibrary;
  return (
    <LearnWorkspaceDialog
      open={notebookLibraryPanelOpen}
      onOpenChange={(open) => {
        setNotebookLibraryPanelOpen(open);
        if (!open) {
          setSelectedNotebookLibraryTileId(null);
          setNotebookLibraryQuery('');
          setNotebookLibraryDetailView('content');
        }
      }}
      title="笔记本库"
      description="在课程内按需浏览课程笔记本。"
      showCloseButton={!selectedNotebookLibraryTile}
      contentClassName={
        isStudentCourseChat
          ? 'h-[min(900px,94dvh)] max-w-[1480px] sm:h-[min(900px,94dvh)]'
          : undefined
      }
    >
      <div className="flex min-h-0 flex-1 flex-col bg-slate-50 dark:bg-slate-950">
        <header className="shrink-0 border-b border-slate-200/80 bg-white px-5 py-4 dark:border-white/10 dark:bg-slate-950 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (selectedNotebookLibraryTile) {
                  setSelectedNotebookLibraryTileId(null);
                  setNotebookLibraryDetailView('content');
                  return;
                }
                setNotebookLibraryPanelOpen(false);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <ArrowLeft className="size-3.5" strokeWidth={1.9} />
              {selectedNotebookLibraryTile ? '返回列表' : '返回课程'}
            </button>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
              {activeCourse?.courseCode || activeCourse?.name || '课程'}
            </span>
            {!selectedNotebookLibraryTile ? (
              <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50 px-3 text-slate-400 focus-within:border-sky-300 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-100 dark:border-white/10 dark:bg-white/5 dark:focus-within:ring-sky-300/20">
                <BookOpen className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <input
                  type="search"
                  value={notebookLibraryQuery}
                  onChange={(event) => setNotebookLibraryQuery(event.target.value)}
                  placeholder="搜索笔记本名称"
                  className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-slate-400"
                  autoComplete="off"
                />
              </label>
            ) : null}
            <span className="ml-auto text-xs font-semibold tabular-nums text-slate-500">
              {selectedNotebookLibraryTile
                ? selectedNotebookLibraryTile.typeLabel
                : `${filteredNotebookLibraryTiles.length}/${notebookLibraryTiles.length}`}
            </span>
            {!selectedNotebookLibraryTile ? (
              <button
                type="button"
                onClick={() => setNotebookLibraryPanelOpen(false)}
                className="inline-flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="关闭笔记本库"
              >
                <X className="size-4" strokeWidth={1.9} />
              </button>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <BookOpen className="size-3.5" strokeWidth={1.8} />
              笔记本库 · {notebookLibraryTiles.length} 本
            </span>
            <span>
              {selectedNotebookLibraryTile
                ? selectedNotebookLibraryTile.title
                : '点开后在本机阅读器中查看'}
            </span>
          </div>
        </header>

        {selectedNotebookLibraryTile ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
            <div className="mx-auto w-full max-w-[1040px]">
              <div className="mb-5 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-700 dark:bg-sky-400/15 dark:text-sky-100">
                  {selectedNotebookLibraryTile.typeLabel}
                </span>
                {selectedNotebookLibraryTile.dateLabel ? (
                  <span className="text-slate-400">{selectedNotebookLibraryTile.dateLabel}</span>
                ) : null}
                <span className="text-slate-400">{selectedNotebookLibraryTile.subtitle}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
                  {selectedNotebookLibraryTile.title}
                </h2>
                {isStudentCourseChat && selectedNotebookHasMindMap ? (
                  <div className="flex items-center rounded-full border border-slate-200 bg-white p-1 shadow-sm dark:border-white/10 dark:bg-white/5">
                    <button
                      type="button"
                      onClick={() => setNotebookLibraryDetailView('content')}
                      className={cn(
                        'h-8 rounded-full px-3 text-xs font-semibold transition',
                        notebookLibraryDetailView === 'content'
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white',
                      )}
                    >
                      <BookOpen className="mr-1.5 inline size-3.5" aria-hidden="true" />
                      笔记内容
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotebookLibraryDetailView('mind-map')}
                      className={cn(
                        'h-8 rounded-full px-3 text-xs font-semibold transition',
                        notebookLibraryDetailView === 'mind-map'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-300 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-100',
                      )}
                    >
                      <Network className="mr-1.5 inline size-3.5" aria-hidden="true" />
                      思维导图
                    </button>
                  </div>
                ) : null}
              </div>
              {notebookLibraryDetailView === 'mind-map' &&
              isStudentCourseChat &&
              selectedNotebookHasMindMap &&
              selectedNotebookLibraryId &&
              activeCourseId ? (
                <div className="mt-6 overflow-auto rounded-[18px] border border-slate-200/80 bg-slate-100 p-4 shadow-[0_12px_28px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-slate-900">
                  <img
                    src={`/api/student/courses/${encodeURIComponent(activeCourseId)}/notebooks/${encodeURIComponent(selectedNotebookLibraryId)}/mind-map`}
                    alt={`${selectedNotebookLibraryTile.title} 思维导图`}
                    className="mx-auto h-auto max-h-[720px] max-w-full rounded-[14px] bg-white object-contain shadow-sm"
                  />
                </div>
              ) : selectedNotebookLibraryIsMarkdown ? (
                <div className="mt-6 grid min-h-[420px] overflow-hidden rounded-[18px] border border-slate-200/80 bg-white shadow-[0_12px_28px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-slate-900 md:grid-cols-[240px_minmax(0,1fr)]">
                  <aside className="border-b border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.03] md:border-b-0 md:border-r">
                    <p className="px-2 py-1 text-[11px] font-semibold text-slate-500">章节</p>
                    <div className="mt-1 space-y-1">
                      {(selectedNotebookMarkdownPageState?.sections || []).map((section) => (
                        <button
                          key={section.id}
                          type="button"
                          onClick={() => {
                            if (!selectedNotebookLibraryId) return;
                            setSelectedNotebookSectionIds((selected) => ({
                              ...selected,
                              [selectedNotebookLibraryId]: section.id,
                            }));
                          }}
                          className={cn(
                            'w-full rounded-[10px] px-3 py-2 text-left transition',
                            selectedNotebookSectionId === section.id
                              ? 'bg-white text-sky-700 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-sky-100 dark:ring-white/10'
                              : 'text-slate-600 hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white',
                          )}
                        >
                          <span className="block truncate text-xs font-semibold">
                            {section.title}
                          </span>
                          {section.summary ? (
                            <span className="mt-1 block line-clamp-2 text-[10px] leading-4 text-slate-400">
                              {section.summary}
                            </span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                    {selectedNotebookMarkdownPageState?.status === 'loading' ? (
                      <div className="flex items-center gap-2 px-3 py-4 text-xs text-slate-500">
                        <Loader2 className="size-3.5 animate-spin" />
                        加载章节…
                      </div>
                    ) : null}
                    {selectedNotebookMarkdownPageState?.status === 'failed' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3 h-8 w-full rounded-full px-3 text-xs"
                        onClick={() => {
                          if (selectedNotebookLibraryId) {
                            void loadNotebookMarkdownPageForPopup(
                              selectedNotebookLibraryId,
                              false,
                              true,
                            );
                          }
                        }}
                      >
                        <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                        重试章节列表
                      </Button>
                    ) : null}
                    {selectedNotebookMarkdownPageState?.hasMore ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={selectedNotebookMarkdownPageState.loadingMore}
                        className="mt-3 h-8 w-full rounded-full px-3 text-xs"
                        onClick={() => {
                          if (selectedNotebookLibraryId) {
                            void loadNotebookMarkdownPageForPopup(selectedNotebookLibraryId, true);
                          }
                        }}
                      >
                        {selectedNotebookMarkdownPageState.loadingMore ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : null}
                        加载更多章节
                      </Button>
                    ) : null}
                  </aside>
                  <article className="min-w-0 px-6 py-6">
                    {selectedNotebookLibraryHasText ? (
                      <MessageResponse className="text-[15px] leading-8 text-slate-800 dark:text-slate-100 [&_a]:text-blue-600 [&_a]:underline-offset-4 hover:[&_a]:underline dark:[&_a]:text-blue-300">
                        {selectedNotebookLibraryText}
                      </MessageResponse>
                    ) : (
                      <div className="grid min-h-72 place-items-center text-center text-sm text-slate-500">
                        <div className="max-w-sm">
                          {selectedNotebookLibraryTextLoading ? (
                            <Loader2 className="mx-auto size-6 animate-spin text-sky-500" />
                          ) : (
                            <FileText className="mx-auto size-7 text-slate-300" strokeWidth={1.7} />
                          )}
                          <p className="mt-3 font-medium text-slate-700 dark:text-slate-200">
                            {selectedNotebookLibraryTextLoading
                              ? '正在加载本节正文…'
                              : selectedNotebookLibraryTextState?.status === 'failed'
                                ? '章节打开失败'
                                : selectedNotebookMarkdownPageState?.sections.length
                                  ? '本节暂时没有正文'
                                  : '这本笔记本还没有章节'}
                          </p>
                          <p className="mt-1 text-xs leading-5">
                            {selectedNotebookLibraryTextState?.error ||
                              selectedNotebookMarkdownPageState?.error ||
                              '选择左侧章节后，正文才会按需加载。'}
                          </p>
                          {selectedNotebookLibraryTextState?.status === 'failed' &&
                          selectedNotebookLibraryId &&
                          selectedNotebookSectionId ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="mt-4 h-8 rounded-full px-3 text-xs"
                              onClick={() =>
                                void loadNotebookMarkdownSectionForPopup(
                                  selectedNotebookLibraryId,
                                  selectedNotebookSectionId,
                                  true,
                                )
                              }
                            >
                              <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                              重试本节
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </article>
                </div>
              ) : (
                <div className="mt-6 rounded-[18px] border border-slate-200/80 bg-white px-6 py-6 shadow-[0_12px_28px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-slate-900">
                  <div className="mx-auto max-w-[760px]">
                    <div className="grid min-h-72 place-items-center overflow-hidden rounded-[16px] bg-slate-100 dark:bg-slate-950">
                      {selectedNotebookImagePath ? (
                        <img
                          src={selectedNotebookImagePath}
                          alt={`${selectedNotebookLibraryTile.title} 预览`}
                          className="max-h-[520px] w-full object-contain"
                          loading="lazy"
                        />
                      ) : selectedNotebookImagePreviewState?.status === 'loading' ? (
                        <div className="text-center text-sm text-slate-500">
                          <Loader2 className="mx-auto size-6 animate-spin text-sky-500" />
                          <p className="mt-3">正在加载首张预览…</p>
                        </div>
                      ) : (
                        <div className="max-w-sm text-center text-sm text-slate-500">
                          <BookOpen className="mx-auto size-8 text-slate-300" strokeWidth={1.7} />
                          <p className="mt-3 font-medium text-slate-700 dark:text-slate-200">
                            这本讲义可以在阅读器中打开
                          </p>
                          <p className="mt-1 text-xs leading-5">
                            {selectedNotebookImagePreviewState?.error ||
                              '当前没有可用封面，进入阅读器后可查看完整讲义。'}
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="mt-5 flex justify-end">
                      <Button
                        type="button"
                        className="h-9 rounded-full bg-sky-600 px-4 text-xs text-white hover:bg-sky-700"
                        onClick={() => {
                          if (!selectedNotebookLibraryId) return;
                          setReadingNotebook({
                            id: selectedNotebookLibraryId,
                            title: selectedNotebookLibraryTile.title,
                            kind: 'image',
                          });
                          setNotebookLibraryPanelOpen(false);
                        }}
                      >
                        <BookOpen className="mr-1.5 size-3.5" aria-hidden="true" />
                        进入阅读器
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 sm:px-10">
            {notebooksLoadState.status === 'loading' && notebookLibraryTiles.length === 0 ? (
              <div className="grid min-h-64 place-items-center text-sm text-slate-500">
                <div className="inline-flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  正在加载笔记本库…
                </div>
              </div>
            ) : filteredNotebookLibraryTiles.length === 0 ? (
              <div className="grid min-h-64 place-items-center text-center text-sm text-slate-500">
                <div className="max-w-sm">
                  <CheckCircle2 className="mx-auto size-7 text-slate-300" strokeWidth={1.7} />
                  <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">
                    {notebookLibraryTiles.length ? '没有匹配的笔记本' : '还没有本地笔记本'}
                  </p>
                  <p className="mt-1 text-xs leading-5">
                    {notebookLibraryTiles.length
                      ? '换个关键词再试。'
                      : '导入课程资料后，这里会出现笔记本。'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] content-start gap-x-10 gap-y-11">
                {filteredNotebookLibraryTiles.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    aria-label={`打开 ${tile.title}`}
                    onClick={() => {
                      setNotebookLibraryDetailView('content');
                      setSelectedNotebookLibraryTileId(tile.id);
                    }}
                    className="group relative mx-auto block aspect-[3/4] min-h-[220px] w-full max-w-[210px] text-left transition duration-150 hover:-translate-y-1 hover:-rotate-[0.6deg] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  >
                    <SourceLibraryListCardFace tile={tile} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </LearnWorkspaceDialog>
  );
}
