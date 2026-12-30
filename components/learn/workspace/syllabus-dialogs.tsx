import { CalendarDays, FileText, Loader2, UploadCloud, X } from 'lucide-react';
import { LearnWorkspaceDialog } from '@/components/learn/learn-workspace-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SYNTARA_ACTION_DIALOG_CONTENT_CLASS,
  SYNTARA_DIALOG_HEADER_CLASS,
} from '@/components/ui/syntara-dialog-style';
import { Textarea } from '@/components/ui/textarea';
import type { SyllabusEventKind } from '@/features/learn-core/client-calendar-actions';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import type { Syllabus } from './use-syllabus';
import { rightRailRowClassName } from './workspace-styles';

type SyllabusDialogsProps = { syllabus: Syllabus; activeCourse: CourseRecord | null };

export function SyllabusDialogs({ syllabus, activeCourse }: SyllabusDialogsProps) {
  const {
    syllabusDialogOpen,
    setSyllabusDialogOpen,
    syllabusInputRef,
    handleSyllabusFile,
    setSyllabusImportMode,
    syllabusImportMode,
    syllabusImportMessage,
    syllabusImportLoading,
    syllabusPlanDraft,
    setSyllabusPlanDraft,
    handleSimulateSyllabus,
    syllabusCommitMode,
    syllabusDraftEvents,
    addSyllabusDraftEvent,
    updateSyllabusDraftEvent,
    manualScheduleKindOptions,
    removeSyllabusDraftEvent,
    validSyllabusDraftEvents,
    confirmSyllabusDraftEvents,
    calendarMutating,
    manualScheduleDialogOpen,
    setManualScheduleDialogOpen,
    setManualScheduleError,
    confirmManualScheduleEvent,
    isResearchCourse,
    manualScheduleTitle,
    setManualScheduleTitle,
    manualScheduleDate,
    setManualScheduleDate,
    manualScheduleKind,
    setManualScheduleKind,
    manualScheduleError,
  } = syllabus;
  const syllabusImportDialog = (
    <LearnWorkspaceDialog
      open={syllabusDialogOpen}
      onOpenChange={setSyllabusDialogOpen}
      title="上传日程"
      description="上传 syllabus PDF 或图片，检查识别结果后批量添加到你的学习日历。"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-border px-5 py-4 text-left">
          <h2 className="text-base font-semibold text-foreground">上传日程</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            上传 syllabus PDF
            或图片，检查、修改或移除识别出的事项；确认后才会批量写入你的个人学习日历。
          </p>
        </div>
        <input
          ref={syllabusInputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,application/pdf,image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(event) => {
            void handleSyllabusFile(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[360px_1fr]">
          <aside className="min-h-0 border-b border-border/70 bg-muted/25 p-4 lg:border-b-0 lg:border-r">
            <div className="grid grid-cols-2 rounded-full bg-muted p-1 text-sm font-medium">
              {[
                { value: 'file' as const, label: '上传文件' },
                { value: 'plan' as const, label: '描述计划' },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setSyllabusImportMode(item.value)}
                  className={cn(
                    'h-9 rounded-full transition',
                    syllabusImportMode === item.value
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {syllabusImportMessage ? (
              <p
                className={cn(
                  rightRailRowClassName,
                  'mt-4 text-xs leading-5 text-muted-foreground',
                )}
              >
                {syllabusImportMessage}
              </p>
            ) : null}

            {syllabusImportMode === 'file' ? (
              <section className="mt-4 rounded-[18px] border border-border/70 bg-background p-4">
                <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  {syllabusImportLoading ? (
                    <Loader2 className="size-5 animate-spin" strokeWidth={1.8} />
                  ) : (
                    <FileText className="size-5" strokeWidth={1.8} />
                  )}
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">
                  {syllabusImportLoading ? '正在读取 syllabus' : '上传 syllabus 文件'}
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  支持 syllabus 图片、扫描件与 PDF；AI 识别后会先显示可编辑预览。
                </p>
                <Button
                  type="button"
                  className="mt-4 h-9 rounded-full px-4 text-sm"
                  onClick={() => syllabusInputRef.current?.click()}
                  disabled={syllabusImportLoading}
                >
                  {syllabusImportLoading ? '读取中...' : '选择文件'}
                </Button>
              </section>
            ) : (
              <section className="mt-4 rounded-[18px] border border-border/70 bg-background p-4">
                <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
                  <CalendarDays className="size-5" strokeWidth={1.8} />
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">描述你的学习计划</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  没有 syllabus 文件时，可以先描述节奏，我会生成可确认的模拟日程。
                </p>
                <Textarea
                  value={syllabusPlanDraft}
                  onChange={(event) => setSyllabusPlanDraft(event.target.value)}
                  placeholder="例如：我想 8 周学完，每周学习 3 次，有一次期中和一次期末。"
                  className="mt-4 min-h-32 resize-none rounded-[16px] border-border bg-muted/30 text-sm shadow-none focus-visible:ring-1"
                />
                <Button
                  type="button"
                  className="mt-4 h-9 rounded-full px-4 text-sm"
                  onClick={handleSimulateSyllabus}
                  disabled={!activeCourse}
                >
                  生成预览
                </Button>
              </section>
            )}

            <div
              className={cn(rightRailRowClassName, 'mt-4 text-xs leading-5 text-muted-foreground')}
            >
              {syllabusCommitMode === 'replace'
                ? '确认后会替换当前已保存的 syllabus 日程。'
                : '确认后会和你当前的学习日历合并，不会修改课程资料。'}
            </div>
          </aside>

          <section className="flex min-h-0 flex-col bg-background">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">确认添加</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {syllabusDraftEvents.length
                    ? `${syllabusDraftEvents.length} 个待确认事项`
                    : '上传或生成后，这里会显示可编辑的日程预览'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 shrink-0 rounded-full px-3 text-xs"
                onClick={addSyllabusDraftEvent}
                disabled={syllabusImportLoading}
              >
                添加事项
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {syllabusImportLoading ? (
                <div className="grid h-full place-items-center rounded-[22px] border border-dashed border-border bg-muted/20 text-center">
                  <div>
                    <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" />
                    <p className="mt-3 text-sm font-medium text-foreground">正在读取文件</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      读取完成后会显示可编辑的 syllabus 事项。
                    </p>
                  </div>
                </div>
              ) : syllabusDraftEvents.length ? (
                <div className="space-y-3">
                  {syllabusDraftEvents.map((event) => (
                    <div
                      key={event.id}
                      className="rounded-[18px] border border-border/70 bg-background p-3 shadow-sm"
                    >
                      <div className="grid gap-2 lg:grid-cols-[140px_130px_1fr_32px]">
                        <input
                          type="date"
                          value={event.date}
                          onChange={(changeEvent) =>
                            updateSyllabusDraftEvent(event.id, {
                              date: changeEvent.currentTarget.value,
                            })
                          }
                          className="h-9 rounded-full border border-border bg-muted/30 px-3 text-xs text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
                        />
                        <select
                          value={event.kind}
                          onChange={(changeEvent) =>
                            updateSyllabusDraftEvent(event.id, {
                              kind: changeEvent.currentTarget.value as SyllabusEventKind,
                            })
                          }
                          className="h-9 rounded-full border border-border bg-muted/30 px-3 text-xs text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
                        >
                          {manualScheduleKindOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <input
                          value={event.title}
                          onChange={(changeEvent) =>
                            updateSyllabusDraftEvent(event.id, {
                              title: changeEvent.currentTarget.value,
                            })
                          }
                          placeholder="事项标题"
                          className="h-9 min-w-0 rounded-full border border-border bg-muted/30 px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-9 rounded-full text-muted-foreground hover:text-destructive"
                          onClick={() => removeSyllabusDraftEvent(event.id)}
                          aria-label="移除事项"
                          title="移除事项"
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                        {event.week ? (
                          <span className="rounded-full bg-muted px-2 py-0.5">{event.week}</span>
                        ) : null}
                        {event.sourceColumn ? (
                          <span className="rounded-full bg-muted px-2 py-0.5">
                            {event.sourceColumn}
                          </span>
                        ) : null}
                        {event.confidence != null ? (
                          <span className="rounded-full bg-muted px-2 py-0.5">
                            置信度 {Math.round(event.confidence * 100)}%
                          </span>
                        ) : null}
                        {event.rawText ? (
                          <span className="min-w-0 truncate rounded-full bg-muted px-2 py-0.5">
                            {event.rawText}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid h-full place-items-center rounded-[22px] border border-dashed border-border bg-muted/20 text-center">
                  <div>
                    <UploadCloud className="mx-auto size-7 text-muted-foreground" />
                    <p className="mt-3 text-sm font-medium text-foreground">还没有待确认的事项</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      选择 syllabus 文件，或描述学习计划生成预览。
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/70 px-5 py-4">
              <p className="min-w-0 text-xs text-muted-foreground">
                {validSyllabusDraftEvents.length
                  ? `${validSyllabusDraftEvents.length} 个有效事项会被写入日历`
                  : '确认前请至少保留一个有效事项'}
              </p>
              <div className="flex shrink-0 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-full px-4 text-sm"
                  onClick={() => setSyllabusDialogOpen(false)}
                >
                  取消
                </Button>
                <Button
                  type="button"
                  className="h-9 rounded-full px-4 text-sm"
                  onClick={() => void confirmSyllabusDraftEvents()}
                  disabled={
                    syllabusImportLoading || calendarMutating || !validSyllabusDraftEvents.length
                  }
                >
                  {syllabusImportLoading || calendarMutating
                    ? '同步中…'
                    : syllabusCommitMode === 'replace'
                      ? '确认保存'
                      : '确认添加'}
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </LearnWorkspaceDialog>
  );

  const manualScheduleDialog = (
    <Dialog
      open={manualScheduleDialogOpen}
      onOpenChange={(open) => {
        if (calendarMutating) return;
        setManualScheduleDialogOpen(open);
        if (!open) setManualScheduleError(null);
      }}
    >
      <DialogContent className={cn(SYNTARA_ACTION_DIALOG_CONTENT_CLASS, 'max-w-[480px] p-0')}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void confirmManualScheduleEvent();
          }}
        >
          <DialogHeader className={SYNTARA_DIALOG_HEADER_CLASS}>
            <DialogTitle className="text-base">添加日程</DialogTitle>
            <DialogDescription className="text-xs leading-5 text-muted-foreground">
              {isResearchCourse
                ? '手动补充一条会议、DDL、实验节点或研究提醒。'
                : '手动补充一条作业、考试、课程进度或提醒。'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 px-5 py-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">标题</span>
              <input
                value={manualScheduleTitle}
                onChange={(event) => {
                  setManualScheduleTitle(event.currentTarget.value);
                  setManualScheduleError(null);
                }}
                placeholder={isResearchCourse ? '例如：完成消融实验' : '例如：Assignment 2 截止'}
                className="h-10 w-full rounded-[14px] border border-border bg-muted/30 px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-muted-foreground">日期</span>
                <input
                  type="date"
                  value={manualScheduleDate}
                  onChange={(event) => {
                    setManualScheduleDate(event.currentTarget.value);
                    setManualScheduleError(null);
                  }}
                  className="h-10 w-full rounded-[14px] border border-border bg-muted/30 px-3 text-sm text-foreground outline-none transition focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-muted-foreground">类型</span>
                <select
                  value={manualScheduleKind}
                  onChange={(event) =>
                    setManualScheduleKind(event.currentTarget.value as SyllabusEventKind)
                  }
                  className="h-10 w-full rounded-[14px] border border-border bg-muted/30 px-3 text-sm text-foreground outline-none transition focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
                >
                  {manualScheduleKindOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {manualScheduleError ? (
              <p className="rounded-[14px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-700 dark:border-rose-300/20 dark:bg-rose-400/10 dark:text-rose-100">
                {manualScheduleError}
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-full px-4 text-sm"
              onClick={() => setManualScheduleDialogOpen(false)}
              disabled={calendarMutating}
            >
              取消
            </Button>
            <Button
              type="submit"
              className="h-9 rounded-full px-4 text-sm"
              disabled={calendarMutating}
            >
              {calendarMutating ? '同步中…' : '添加'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
  return (
    <>
      {syllabusImportDialog}
      {manualScheduleDialog}
    </>
  );
}
