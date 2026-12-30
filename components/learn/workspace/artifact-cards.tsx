import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildLearningCalendarDays,
  buildSyllabusEventsByDay,
  LearningCalendarGrid,
} from '@/components/learn/learning-calendar-grid';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SYNTARA_DIALOG_HEADER_CLASS,
  SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
  SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS,
} from '@/components/ui/syntara-dialog-style';
import {
  createCalendarAddActionFromArtifacts,
  matchingCalendarAddActionForArtifact,
} from '@/features/learn-core/client-artifacts';
import type { SyllabusCalendarEvent } from '@/features/learn-core/client-calendar-actions';
import type { LearnAnswerEvidenceSource, LearnArtifact, LearningAction } from '@/lib/types/chat';
import { cn } from '@/lib/utils';
import {
  LEARN_CONFIRMATION_PRIMARY_CLASS,
  LEARN_CONFIRMATION_SECONDARY_CLASS,
  LEARN_CONFIRMATION_SURFACE_CLASS,
} from '../learn-confirmation-card';
import { addCalendarDays, formatCalendarMonth, localDayKey } from './calendar';
import { finalizePublicTraceSteps, payloadRecord } from './chat-response';
import type { LearnPublicTraceStep } from './chat-types';
import { makeClientId } from './client-id';
import { payloadString } from './memory-actions';

function calendarDraftEvents(
  draft: Extract<LearnArtifact, { kind: 'calendar_draft' }>,
): SyllabusCalendarEvent[] {
  return draft.items.map((item, index) => ({
    id: item.id || `${draft.id}-item-${index}`,
    title: item.title,
    kind: 'progress',
    date: item.date || localDayKey(addCalendarDays(new Date(), index)),
    sourceName: draft.title || '日程规划草稿',
    createdAt: Date.now(),
    origin: 'ai_plan',
    sourceRef: { type: 'plan', id: draft.sourceArtifactId || draft.id },
    durationMinutes: item.durationMinutes,
    status: 'planned',
    rawText: item.reason || null,
  }));
}

function calendarDraftInitialDate(draft: Extract<LearnArtifact, { kind: 'calendar_draft' }>) {
  const firstDate = draft.items.map((item) => item.date).find(Boolean);
  return new Date(`${firstDate || localDayKey(new Date())}T12:00:00`);
}

function CalendarDraftPreview({
  draft,
  addAction,
  completed,
  disabled = false,
  isResearchCourse,
  onAddToCalendar,
  onClose,
}: {
  draft: Extract<LearnArtifact, { kind: 'calendar_draft' }>;
  addAction: LearningAction | null;
  completed: boolean;
  disabled?: boolean;
  isResearchCourse: boolean;
  onAddToCalendar?: (action: LearningAction) => void;
  onClose: () => void;
}) {
  const [referenceDate, setReferenceDate] = useState(() => calendarDraftInitialDate(draft));
  useEffect(() => {
    setReferenceDate(calendarDraftInitialDate(draft));
  }, [draft]);
  const draftEvents = useMemo(() => calendarDraftEvents(draft), [draft]);
  const calendarDays = useMemo(
    () => buildLearningCalendarDays(referenceDate, [], draftEvents),
    [draftEvents, referenceDate],
  );
  const eventsByDay = useMemo(() => buildSyllabusEventsByDay(draftEvents), [draftEvents]);
  const firstDate = draftEvents[0]?.date;
  const monthLabel = useMemo(() => formatCalendarMonth(referenceDate), [referenceDate]);

  const showPreviousMonth = useCallback(() => {
    setReferenceDate((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1));
  }, []);
  const showNextMonth = useCallback(() => {
    setReferenceDate((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1));
  }, []);
  const showDraftStart = useCallback(() => {
    setReferenceDate(calendarDraftInitialDate(draft));
  }, [draft]);

  return (
    <>
      <div className="min-h-0 flex-1 overflow-hidden px-5 py-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-2xl font-semibold text-foreground">{monthLabel}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {draft.items.length} 个活动{firstDate ? ` · 从 ${firstDate} 开始` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={showDraftStart}
              className="rounded-full bg-muted px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              首日
            </button>
            <button
              type="button"
              onClick={showPreviousMonth}
              className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground transition hover:bg-muted/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label="上一个月"
              title="上一个月"
            >
              <ChevronLeft className="size-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={showNextMonth}
              className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground transition hover:bg-muted/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label="下一个月"
              title="下一个月"
            >
              <ChevronRight className="size-4" strokeWidth={2} />
            </button>
          </div>
        </div>
        <LearningCalendarGrid
          days={calendarDays}
          syllabusEventsByCalendarDay={eventsByDay}
          isResearchCourse={isResearchCourse}
          maxVisibleItems={4}
          className="h-[min(430px,52dvh)] rounded-[18px] border border-border/70"
        />
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
        <Button
          type="button"
          variant="outline"
          className={LEARN_CONFIRMATION_SECONDARY_CLASS}
          onClick={onClose}
        >
          关闭
        </Button>
        <Button
          type="button"
          disabled={disabled || !addAction || completed}
          className={LEARN_CONFIRMATION_PRIMARY_CLASS}
          onClick={() => {
            if (!addAction || !onAddToCalendar) return;
            onAddToCalendar(addAction);
            onClose();
          }}
        >
          {completed ? '已添加到日历' : '添加到日历'}
        </Button>
      </div>
    </>
  );
}

function answerEvidenceSourceLink(
  source: LearnAnswerEvidenceSource,
  courseId?: string,
): { href: string; external: boolean; label: string } | null {
  const metadata = source.metadata || {};
  const explicitHref =
    payloadString(metadata.href) ||
    payloadString(metadata.url) ||
    payloadString(metadata.sourceUrl) ||
    payloadString(metadata.source_url);
  if (/^https?:\/\//i.test(explicitHref)) {
    return { href: explicitHref, external: true, label: '打开网页来源' };
  }
  if (!courseId) return null;

  const encodedCourseId = encodeURIComponent(courseId);
  const notebookId =
    source.notebookId ||
    payloadString(metadata.notebookId) ||
    payloadString(metadata.notebook_id) ||
    null;
  if (source.sourceType === 'notebook' && notebookId) {
    return {
      href: `/classroom/${encodeURIComponent(notebookId)}`,
      external: false,
      label: '打开课程笔记',
    };
  }
  if (source.sourceType === 'problem_bank') {
    const problemId =
      source.sourceId ||
      payloadString(metadata.problemId) ||
      payloadString(metadata.problem_id) ||
      source.id;
    if (problemId) {
      return {
        href: `/course/${encodedCourseId}/problem-bank/${encodeURIComponent(problemId)}`,
        external: false,
        label: '打开题目',
      };
    }
    return {
      href: `/course/${encodedCourseId}/problem-bank`,
      external: false,
      label: '打开课程题库',
    };
  }
  if (source.sourceType === 'memory') {
    return notebookId
      ? {
          href: `/classroom/${encodeURIComponent(notebookId)}`,
          external: false,
          label: '打开关联笔记本',
        }
      : null;
  }
  if (source.sourceType === 'calendar') {
    return { href: '/calendar', external: false, label: '打开学习日历' };
  }
  if (source.sourceType === 'source') {
    return notebookId
      ? {
          href: `/classroom/${encodeURIComponent(notebookId)}`,
          external: false,
          label: '打开来源笔记',
        }
      : null;
  }
  return null;
}

function AnswerEvidenceSourceCard({
  artifactId,
  source,
  courseId,
  disabled = false,
}: {
  artifactId: string;
  source: LearnAnswerEvidenceSource;
  courseId?: string;
  disabled?: boolean;
}) {
  const link = answerEvidenceSourceLink(source, courseId);
  const content = (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-normal text-indigo-700 dark:bg-indigo-300/15 dark:text-indigo-100">
          {source.sourceType}
        </span>
        <span className="min-w-0 flex-1 truncate font-semibold">{source.title}</span>
        {link ? (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-100">
            {link.label}
            <ChevronRight className="size-3" />
          </span>
        ) : null}
      </div>
      {source.previewText ? (
        <p className="mt-1 line-clamp-2 text-indigo-800/65 dark:text-indigo-100/60">
          {source.previewText}
        </p>
      ) : null}
    </>
  );
  const className =
    'block rounded-md bg-white/70 px-2 py-1.5 text-indigo-900/80 shadow-sm transition dark:bg-white/10 dark:text-indigo-100/80';
  const linkedClassName = disabled
    ? `${className} cursor-not-allowed opacity-60`
    : `${className} hover:bg-white hover:ring-1 hover:ring-indigo-200 dark:hover:bg-white/15 dark:hover:ring-indigo-300/25`;
  const key = `${artifactId}-${source.sourceType}-${source.id || source.sourceId || source.title}`;

  if (!link) {
    return (
      <div key={key} className={className}>
        {content}
      </div>
    );
  }
  if (link.external) {
    return (
      <a
        key={key}
        href={link.href}
        target="_blank"
        rel="noreferrer"
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : undefined}
        onClick={disabled ? (event) => event.preventDefault() : undefined}
        className={linkedClassName}
      >
        {content}
      </a>
    );
  }
  return (
    <Link
      key={key}
      href={link.href}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : undefined}
      onClick={disabled ? (event) => event.preventDefault() : undefined}
      className={linkedClassName}
    >
      {content}
    </Link>
  );
}

export function LearnArtifactCards({
  artifacts,
  actions,
  courseId,
  disabled = false,
  isResearchCourse,
  onConfirmCalendarAction,
}: {
  artifacts?: LearnArtifact[];
  actions?: LearningAction[];
  courseId?: string;
  disabled?: boolean;
  isResearchCourse?: boolean;
  onConfirmCalendarAction?: (action: LearningAction) => void;
}) {
  const [openCalendarDraftId, setOpenCalendarDraftId] = useState<string | null>(null);
  if (!artifacts?.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {artifacts.map((artifact) => {
        if (artifact.kind === 'web_search_result') {
          return (
            <div
              key={artifact.id}
              className="rounded-lg border border-sky-100 bg-sky-50/70 px-3 py-2.5 text-xs dark:border-sky-300/15 dark:bg-sky-400/10"
            >
              <p className="font-semibold text-sky-950 dark:text-sky-100">
                网页搜索：{artifact.query}
              </p>
              {artifact.answer ? (
                <p className="mt-1 line-clamp-3 text-sky-800/80 dark:text-sky-100/75">
                  {artifact.answer}
                </p>
              ) : null}
              {artifact.sources.length ? (
                <div className="mt-2 space-y-1">
                  {artifact.sources.slice(0, 3).map((source) => (
                    <a
                      key={`${artifact.id}-${source.url}`}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-200"
                    >
                      {source.title}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          );
        }

        if (artifact.kind === 'calendar_draft') {
          const matchingAction = matchingCalendarAddActionForArtifact(artifact, actions);
          const addAction =
            matchingAction ||
            createCalendarAddActionFromArtifacts({
              artifacts: [artifact],
              id: makeClientId('calendar-add-action'),
            });
          const completed =
            matchingAction?.status === 'completed' || matchingAction?.status === 'confirmed';
          return (
            <div key={artifact.id}>
              <button
                type="button"
                onClick={() => setOpenCalendarDraftId(artifact.id)}
                className={cn(
                  LEARN_CONFIRMATION_SURFACE_CLASS,
                  'flex w-full items-center gap-3 p-3.5 text-left text-xs transition hover:border-sky-200 dark:hover:border-sky-300/25',
                )}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-100 dark:bg-sky-400/10 dark:text-sky-200 dark:ring-sky-300/15">
                  <CalendarDays className="size-4" strokeWidth={1.9} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                    {artifact.title || '日程规划'}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {artifact.items.length} 个活动 · 点击查看这次规划
                  </span>
                </span>
                {completed ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:border-emerald-300/20 dark:bg-emerald-400/10 dark:text-emerald-100">
                    <CheckCircle2 className="size-3.5" />
                    已添加
                  </span>
                ) : null}
              </button>

              <Dialog
                open={openCalendarDraftId === artifact.id}
                onOpenChange={(open) => setOpenCalendarDraftId(open ? artifact.id : null)}
              >
                <DialogContent
                  overlayClassName={SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS}
                  className={cn(
                    SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
                    'h-auto max-h-[min(720px,86dvh)] max-w-2xl',
                  )}
                >
                  <DialogHeader className={SYNTARA_DIALOG_HEADER_CLASS}>
                    <DialogTitle className="flex items-center gap-2 text-base">
                      <span className="grid size-8 place-items-center rounded-[10px] bg-amber-50 text-amber-700 ring-1 ring-amber-100 dark:bg-amber-400/10 dark:text-amber-100 dark:ring-amber-300/15">
                        <CalendarDays className="size-4" />
                      </span>
                      {artifact.title || '日程规划'}
                    </DialogTitle>
                    <DialogDescription>
                      只显示这一次生成的活动安排。添加后会进入当前课程的学习日历。
                    </DialogDescription>
                  </DialogHeader>
                  <CalendarDraftPreview
                    draft={artifact}
                    addAction={addAction}
                    completed={completed}
                    disabled={disabled}
                    isResearchCourse={Boolean(isResearchCourse)}
                    onAddToCalendar={onConfirmCalendarAction}
                    onClose={() => setOpenCalendarDraftId(null)}
                  />
                </DialogContent>
              </Dialog>
            </div>
          );
        }

        if (artifact.kind === 'image_prompt_draft') {
          return (
            <div
              key={artifact.id}
              className="rounded-lg border border-violet-100 bg-violet-50/70 px-3 py-2.5 text-xs dark:border-violet-300/15 dark:bg-violet-400/10"
            >
              <p className="font-semibold text-violet-950 dark:text-violet-100">图片草稿</p>
              <p className="mt-1 line-clamp-3 text-violet-800/80 dark:text-violet-100/75">
                {artifact.prompt}
              </p>
              {artifact.imageUrl ? (
                <img
                  src={artifact.imageUrl}
                  alt="生成的学习图片"
                  className="mt-2 max-h-72 rounded-lg border border-white/70 object-contain shadow-sm dark:border-white/10"
                />
              ) : null}
            </div>
          );
        }

        if (artifact.kind === 'activity_plan') {
          return (
            <div
              key={artifact.id}
              className="rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-2.5 text-xs dark:border-emerald-300/15 dark:bg-emerald-400/10"
            >
              <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                {artifact.title}
              </p>
              <div className="mt-2 space-y-1">
                {artifact.tasks.slice(0, 4).map((task, index) => (
                  <p key={`${artifact.id}-${index}`} className="text-emerald-800/85">
                    {task.title}
                    {task.minutes ? ` · ${task.minutes} 分钟` : ''}
                  </p>
                ))}
              </div>
            </div>
          );
        }

        if (artifact.kind === 'answer_evidence') {
          return (
            <details
              key={artifact.id}
              className="group rounded-lg border border-indigo-100 bg-indigo-50/45 px-3 py-2 text-xs dark:border-indigo-300/15 dark:bg-indigo-400/10"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-indigo-900 dark:text-indigo-100">
                <span className="min-w-0 truncate font-medium">
                  {artifact.title || '本次回答证据'} · {artifact.sources.length} 个来源
                </span>
                <span className="shrink-0 text-[11px] text-indigo-700/70 group-open:hidden dark:text-indigo-100/60">
                  展开
                </span>
                <span className="hidden shrink-0 text-[11px] text-indigo-700/70 group-open:inline dark:text-indigo-100/60">
                  收起
                </span>
              </summary>
              {artifact.usedFor ? (
                <p className="mt-2 line-clamp-2 text-indigo-800/70 dark:text-indigo-100/65">
                  {artifact.usedFor}
                </p>
              ) : null}
              <div className="mt-2 space-y-1.5">
                {artifact.sources.slice(0, 4).map((source) => (
                  <AnswerEvidenceSourceCard
                    key={`${artifact.id}-${source.sourceType}-${source.id || source.sourceId || source.title}`}
                    artifactId={artifact.id}
                    source={source}
                    courseId={courseId}
                    disabled={disabled}
                  />
                ))}
              </div>
            </details>
          );
        }

        if (artifact.kind === 'review_plan') {
          const learningGoal = payloadString(artifact.learningGoal);
          const focusPoints = Array.isArray(artifact.focusPoints)
            ? artifact.focusPoints.map((item) => payloadRecord(item)).slice(0, 3)
            : [];
          const selfChecks = Array.isArray(artifact.selfChecks)
            ? artifact.selfChecks.map((item) => payloadRecord(item)).slice(0, 3)
            : [];
          const practiceBridge = payloadRecord(artifact.practiceBridge);
          const practiceProblemIds = Array.isArray(practiceBridge.problemIds)
            ? practiceBridge.problemIds.map((item) => String(item)).filter(Boolean)
            : [];
          const nextSteps = Array.isArray(artifact.nextSteps)
            ? artifact.nextSteps
                .map((item) => String(item))
                .filter(Boolean)
                .slice(0, 3)
            : [];
          return (
            <div
              key={artifact.id}
              className="rounded-lg border border-emerald-100 bg-emerald-50/70 px-3 py-3 text-xs dark:border-emerald-300/15 dark:bg-emerald-400/10"
            >
              <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                {artifact.title}
              </p>
              {learningGoal ? (
                <p className="mt-1.5 text-emerald-900/75 dark:text-emerald-100/75">
                  {learningGoal}
                </p>
              ) : null}
              <div className="mt-2 space-y-1">
                {artifact.tasks.slice(0, 4).map((task, index) => (
                  <p key={`${artifact.id}-${index}`} className="text-emerald-800/85">
                    {task.title}
                    {task.minutes ? ` · ${task.minutes} 分钟` : ''}
                  </p>
                ))}
              </div>
              {focusPoints.length ? (
                <div className="mt-3 border-t border-emerald-200/70 pt-2 dark:border-emerald-200/10">
                  <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                    先过这几个点
                  </p>
                  <div className="mt-1.5 space-y-2">
                    {focusPoints.map((point, index) => (
                      <div key={`${artifact.id}-focus-${index}`}>
                        <p className="font-medium text-emerald-900 dark:text-emerald-100">
                          {payloadString(point.title) || `重点 ${index + 1}`}
                        </p>
                        {payloadString(point.explanation) ? (
                          <p className="mt-0.5 text-emerald-800/75 dark:text-emerald-100/65">
                            {payloadString(point.explanation)}
                          </p>
                        ) : null}
                        {payloadString(point.checkQuestion) ? (
                          <p className="mt-0.5 text-emerald-900/80 dark:text-emerald-100/75">
                            问自己：{payloadString(point.checkQuestion)}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {selfChecks.length ? (
                <div className="mt-3 border-t border-emerald-200/70 pt-2 dark:border-emerald-200/10">
                  <p className="font-semibold text-emerald-950 dark:text-emerald-100">小自测</p>
                  <div className="mt-1.5 space-y-2">
                    {selfChecks.map((check, index) => (
                      <div key={`${artifact.id}-check-${index}`}>
                        <p className="text-emerald-900 dark:text-emerald-100">
                          {index + 1}. {payloadString(check.question)}
                        </p>
                        {payloadString(check.expectedAnswer) ? (
                          <p className="mt-0.5 text-emerald-800/70 dark:text-emerald-100/60">
                            要点：{payloadString(check.expectedAnswer)}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {payloadString(practiceBridge.summary) || practiceProblemIds.length ? (
                <div className="mt-3 border-t border-emerald-200/70 pt-2 dark:border-emerald-200/10">
                  <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                    {payloadString(practiceBridge.title) || '练习衔接'}
                  </p>
                  {payloadString(practiceBridge.summary) ? (
                    <p className="mt-0.5 text-emerald-800/75 dark:text-emerald-100/65">
                      {payloadString(practiceBridge.summary)}
                    </p>
                  ) : null}
                  {practiceProblemIds.length ? (
                    <p className="mt-0.5 text-emerald-800/75 dark:text-emerald-100/65">
                      题库可用：{practiceProblemIds.slice(0, 4).join('、')}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {nextSteps.length ? (
                <p className="mt-2 border-t border-emerald-200/70 pt-2 text-emerald-900/75 dark:border-emerald-200/10 dark:text-emerald-100/70">
                  下一步：{nextSteps.join('；')}
                </p>
              ) : null}
            </div>
          );
        }

        if (artifact.kind === 'memory_candidate') {
          return (
            <div
              key={artifact.id}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.04]"
            >
              <p className="font-semibold text-slate-900 dark:text-slate-100">记忆候选</p>
              <p className="mt-1 line-clamp-3 text-slate-500 dark:text-slate-400">
                {artifact.summary}
              </p>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

export function LearnPublicTraceCard({
  steps,
  transient,
}: {
  steps?: LearnPublicTraceStep[];
  transient?: boolean;
}) {
  const displaySteps = transient ? steps : finalizePublicTraceSteps(steps);
  if (!displaySteps?.length) return null;
  const blockedStep = displaySteps.find((step) => step.status === 'blocked');
  const activeStep =
    blockedStep ||
    displaySteps.find((step) => step.status === 'waiting') ||
    displaySteps[displaySteps.length - 1];
  const completedCount = displaySteps.filter((step) => step.status === 'done').length;
  return (
    <div
      className={cn(
        'mb-2 flex items-start gap-2 rounded-[10px] border px-2.5 py-2 text-xs',
        blockedStep
          ? 'border-amber-200 bg-amber-50/70 dark:border-amber-300/15 dark:bg-amber-400/[0.07]'
          : 'border-sky-100 bg-sky-50/55 dark:border-sky-300/10 dark:bg-sky-400/[0.05]',
      )}
      role="status"
      aria-live="polite"
    >
      <span
        className={cn(
          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
          blockedStep
            ? 'bg-amber-100 text-amber-700 dark:bg-amber-400/10 dark:text-amber-100'
            : 'bg-white text-sky-700 shadow-sm ring-1 ring-sky-100 dark:bg-white/10 dark:text-sky-100 dark:ring-sky-300/10',
        )}
      >
        {blockedStep ? (
          <AlertTriangle className="size-3" strokeWidth={1.9} />
        ) : (
          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" strokeWidth={1.9} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
            {activeStep.title}
          </p>
          {!blockedStep && completedCount > 0 ? (
            <span className="shrink-0 text-[10px] text-emerald-700 dark:text-emerald-200">
              {completedCount} 项已完成
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 line-clamp-2 leading-4 text-slate-600 dark:text-slate-300">
          {activeStep.detail}
        </p>
        {activeStep.evidence?.length ? (
          <p className="mt-1 truncate text-[10px] text-slate-500 dark:text-slate-400">
            {activeStep.evidence.slice(0, 3).join(' · ')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
