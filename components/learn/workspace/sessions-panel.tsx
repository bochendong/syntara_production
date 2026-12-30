import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageSquarePlus,
  Play,
  Target,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import type { useRouter } from 'next/navigation';
import { LearnCourseSidebar } from '@/components/learn/learn-course-sidebar';
import { Button } from '@/components/ui/button';
import type { LearnerCourseSnapshot } from '@/lib/learning/course-learner-state';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import { formatShortCalendarDate, type StatusCalendarActivity } from './calendar';
import { formatLearnSessionMeta, learnSessionIsBlank } from './conversation';
import type { ConversationState } from './use-conversation-state';
import type { SessionNavigation } from './use-session-navigation';
import type { Syllabus } from './use-syllabus';
import type { CourseRailTool } from './workspace-rail';
import {
  rightRailIconButtonClassName,
  rightRailRowClassName,
  rightRailSectionIconClassName,
  rightRailSectionTitleClassName,
} from './workspace-styles';

type SessionsPanelProps = {
  statusCalendarActivities: StatusCalendarActivity[];
  startStatusCalendarActivity: (activity: StatusCalendarActivity) => Promise<void>;
  removeStatusCalendarActivity: (activity: StatusCalendarActivity) => Promise<void>;
  syllabus: Pick<Syllabus, 'calendarMutating' | 'isResearchCourse'>;
  leftRailCollapsed: boolean;
  conversation: ConversationState;
  persistLeftRailCollapsed: (collapsed: boolean) => void;
  hasActiveCourse: boolean;
  navigation: Pick<
    SessionNavigation,
    'createNewLearnSession' | 'learnSessionHref' | 'selectLearnSession'
  >;
  router: ReturnType<typeof useRouter>;
  activeCourse: CourseRecord | null;
  courseRailTools: CourseRailTool[];
  missingLearningSetup: boolean;
  snapshot: LearnerCourseSnapshot | null;
  addProgressRequestMessage: (args: { snapshot: LearnerCourseSnapshot | null }) => void;
  activeSessionId: string;
  isStudentCourseChat: boolean;
  uiPreviewMode: boolean;
};

export function SessionsPanel({
  statusCalendarActivities,
  startStatusCalendarActivity,
  removeStatusCalendarActivity,
  syllabus,
  leftRailCollapsed,
  conversation,
  persistLeftRailCollapsed,
  hasActiveCourse,
  navigation,
  router,
  activeCourse,
  courseRailTools,
  missingLearningSetup,
  snapshot,
  addProgressRequestMessage,
  activeSessionId,
  isStudentCourseChat,
  uiPreviewMode,
}: SessionsPanelProps) {
  const { calendarMutating, isResearchCourse } = syllabus;
  const {
    sending,
    railLearnSessions,
    deletingLearnSessionIds,
    learnSessions,
    visibleMessages,
    setPendingDeleteLearnSession,
    messages,
    activeLearnSessionListState,
    setAllSessionsDialogOpen,
    setLearnSessionListRefreshAttempt,
  } = conversation;
  const { createNewLearnSession, learnSessionHref, selectLearnSession } = navigation;
  const recentActivityPanel = (
    <section className="min-h-0">
      <div className="flex items-center gap-2 px-1">
        <CalendarDays className={rightRailSectionIconClassName} strokeWidth={1.8} />
        <p className={rightRailSectionTitleClassName}>最近活动</p>
      </div>
      <div className="mt-2 space-y-1.5">
        {statusCalendarActivities.length ? (
          statusCalendarActivities.map((activity) => (
            <div key={activity.id} className={cn(rightRailRowClassName, 'text-[12px] leading-4')}>
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void startStatusCalendarActivity(activity);
                  }}
                  className="-m-1 min-w-0 flex-1 rounded-[12px] p-1 text-left transition hover:bg-slate-50/80 focus-visible:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-100 dark:hover:bg-white/5 dark:focus-visible:bg-white/5 dark:focus-visible:ring-sky-300/20"
                  aria-label={`${activity.actionLabel ?? '打开'}：${activity.title}`}
                  title={activity.actionLabel ?? '打开'}
                >
                  <span className="flex items-center gap-2">
                    <span className={cn('size-1.5 shrink-0 rounded-full', activity.dotClassName)} />
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-800 dark:text-slate-100">
                      {activity.title}
                    </span>
                    <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {formatShortCalendarDate(activity.date)}
                    </span>
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sky-50 text-sky-700 ring-1 ring-sky-100 dark:bg-sky-400/10 dark:text-sky-100 dark:ring-sky-300/15">
                      <Play className="size-3.5" fill="currentColor" strokeWidth={1.8} />
                    </span>
                  </span>
                  <span className="mt-1 block truncate pl-3.5 text-[11px] font-medium leading-4 text-slate-500 dark:text-slate-400">
                    {activity.meta}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void removeStatusCalendarActivity(activity)}
                  disabled={calendarMutating}
                  className="grid size-6 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:bg-rose-50 focus-visible:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-100 dark:hover:bg-rose-400/10 dark:hover:text-rose-200 dark:focus-visible:bg-rose-400/10 dark:focus-visible:text-rose-200 dark:focus-visible:ring-rose-300/20"
                  aria-label={`删除日历活动：${activity.title}`}
                  title="删除"
                >
                  <Trash2 className="size-3.5" strokeWidth={1.8} />
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className={cn(rightRailRowClassName, 'text-[12px] leading-4 text-muted-foreground')}>
            暂无未来活动。
          </p>
        )}
      </div>
    </section>
  );

  const legacySessionsPanel = (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col bg-slate-50/80 transition-[padding] duration-300 dark:bg-slate-950/40',
        leftRailCollapsed ? 'items-center px-1 py-3' : 'px-4 py-5',
      )}
    >
      {leftRailCollapsed ? (
        <>
          <Link
            href="/learn"
            onClick={(event) => {
              if (sending) event.preventDefault();
            }}
            aria-disabled={sending}
            className="mb-3 flex size-9 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border/70 transition hover:text-foreground"
            aria-label="返回所有课程"
            title="所有课程"
          >
            <ArrowLeft className="size-4" strokeWidth={1.75} />
          </Link>
          <button
            type="button"
            onClick={() => persistLeftRailCollapsed(false)}
            className="mb-3 flex size-9 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border/70 transition hover:text-foreground"
            aria-label="展开会话历史"
            title="展开会话历史"
          >
            <ChevronRight className="size-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={hasActiveCourse ? createNewLearnSession : () => router.push('/learn')}
            disabled={sending}
            className={rightRailIconButtonClassName}
            aria-label="添加新会话"
            title="添加新会话"
          >
            <MessageSquarePlus className="size-4" strokeWidth={1.8} />
          </button>
        </>
      ) : (
        <>
          <Link
            href="/learn"
            onClick={(event) => {
              if (sending) event.preventDefault();
            }}
            aria-disabled={sending}
            className="mb-4 inline-flex h-9 w-fit items-center gap-2 rounded-[9px] bg-transparent px-2 text-xs font-medium text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/8 dark:hover:text-white"
          >
            <ArrowLeft className="size-3.5" strokeWidth={1.8} />
            所有课程
          </Link>

          {activeCourse ? (
            <section className="mb-5 rounded-[18px] border border-slate-200/80 bg-white/65 p-2 shadow-sm dark:border-white/10 dark:bg-white/[0.035]">
              <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
                <p className="text-[11px] font-semibold tracking-[0.08em] text-slate-500">
                  课程导航
                </p>
                <span className="max-w-[104px] truncate text-[10px] font-medium text-slate-400">
                  {activeCourse.courseCode || '当前课程'}
                </span>
              </div>
              <nav className="space-y-1" aria-label="课程导航">
                {courseRailTools.slice(0, 2).map((tool) => {
                  const Icon = tool.Icon;
                  return (
                    <button
                      key={tool.label}
                      type="button"
                      onClick={tool.onSelect}
                      className="group flex min-h-12 w-full min-w-0 items-center gap-2.5 rounded-[13px] px-2.5 text-left text-slate-700 transition hover:bg-white hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:text-slate-200 dark:hover:bg-white/8 dark:focus-visible:ring-sky-300/20"
                      aria-label={tool.label}
                      title={tool.label}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-white text-slate-500 shadow-sm ring-1 ring-slate-200/70 transition group-hover:text-sky-700 dark:bg-white/8 dark:text-slate-300 dark:ring-white/10 dark:group-hover:text-sky-200">
                        <Icon className="size-4" strokeWidth={1.8} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">{tool.label}</span>
                        <span className="mt-0.5 block truncate text-[10px] font-medium text-slate-400">
                          {tool.description}
                        </span>
                      </span>
                      <ChevronRight className="size-3.5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
                    </button>
                  );
                })}
                {courseRailTools.length > 2 ? (
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    {courseRailTools.slice(2).map((tool) => {
                      const Icon = tool.Icon;
                      return (
                        <button
                          key={tool.label}
                          type="button"
                          onClick={tool.onSelect}
                          className="flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-[11px] px-2 text-[10px] font-semibold text-slate-500 transition hover:bg-white hover:text-slate-800 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-slate-100"
                          title={tool.description}
                        >
                          <Icon className="size-3.5 shrink-0" strokeWidth={1.8} />
                          <span className="truncate">{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </nav>
              {!missingLearningSetup && !snapshot?.progressKnown ? (
                <button
                  type="button"
                  onClick={() => addProgressRequestMessage({ snapshot })}
                  className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-[11px] border border-sky-100 bg-sky-50/80 px-2 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 dark:border-sky-300/15 dark:bg-sky-400/10 dark:text-sky-200 dark:focus-visible:ring-sky-300/20"
                >
                  <Target className="size-3.5" strokeWidth={1.8} />
                  {isResearchCourse ? '更新研究进度' : '更新学习进度'}
                </button>
              ) : null}
            </section>
          ) : null}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className={rightRailSectionIconClassName} strokeWidth={1.8} />
                <p className="text-[19px] font-semibold leading-none text-slate-950 dark:text-slate-50">
                  会话历史
                </p>
              </div>
              <p className="mt-1.5 truncate text-xs text-slate-500">
                {activeCourse?.courseCode || activeCourse?.name || '当前课程'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => persistLeftRailCollapsed(true)}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border/70 transition hover:text-foreground"
              aria-label="收起会话历史"
              title="收起会话历史"
            >
              <ChevronLeft className="size-4" strokeWidth={1.75} />
            </button>
          </div>

          <Button
            type="button"
            onClick={hasActiveCourse ? createNewLearnSession : () => router.push('/learn')}
            disabled={sending}
            className="mt-4 h-[38px] w-full justify-center rounded-[11px] border border-slate-900 bg-slate-950 px-3 text-xs font-semibold text-white shadow-[0_7px_18px_rgba(15,23,42,0.14)] hover:bg-slate-800 dark:border-white dark:bg-white dark:text-slate-950"
          >
            <MessageSquarePlus className="size-3.5" strokeWidth={1.8} />
            新对话
          </Button>

          <nav
            className="mt-3 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pb-6"
            aria-label="当前课程会话历史"
          >
            {!hasActiveCourse ? (
              <div className={cn(rightRailRowClassName, 'text-xs leading-5 text-muted-foreground')}>
                请返回课程首页选择一门课程；进入后这里只显示当前课程的会话。
              </div>
            ) : null}
            {hasActiveCourse
              ? railLearnSessions.map((session) => {
                  const active = session.id === activeSessionId;
                  const deleting = deletingLearnSessionIds.includes(session.id);
                  const onlyBlankSession =
                    learnSessions.length <= 1 && active && learnSessionIsBlank(visibleMessages);
                  const deleteDisabled = deleting || onlyBlankSession || sending;
                  return (
                    <div
                      key={session.id}
                      className={cn(
                        'group flex min-h-10 min-w-0 items-center gap-1 rounded-[10px] border pr-1 text-[12px] font-medium leading-4 tracking-normal text-slate-600 transition hover:border-slate-200 hover:bg-white/80 dark:text-slate-100 dark:hover:bg-white/5',
                        active
                          ? 'border-slate-200/80 bg-white shadow-[0_4px_14px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-white/5'
                          : 'border-transparent bg-transparent',
                      )}
                    >
                      <Link
                        href={learnSessionHref(session.id)}
                        onClick={(event) => {
                          event.preventDefault();
                          selectLearnSession(session.id);
                        }}
                        aria-disabled={sending}
                        aria-current={active ? 'page' : undefined}
                        className="flex min-h-10 min-w-0 flex-1 items-center px-3 py-2"
                      >
                        <span className="min-w-0 flex-1 truncate">{session.title}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setPendingDeleteLearnSession(session);
                        }}
                        disabled={deleteDisabled}
                        className={cn(
                          'grid size-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:pointer-events-none disabled:opacity-60 dark:text-slate-500 dark:hover:bg-rose-500/10 dark:hover:text-rose-300',
                          active ? 'opacity-100' : 'opacity-70 group-hover:opacity-100',
                          onlyBlankSession && 'opacity-35',
                        )}
                        aria-label={
                          onlyBlankSession ? '空白新对话无需删除' : `删除会话：${session.title}`
                        }
                        title={onlyBlankSession ? '空白新对话无需删除' : '删除会话'}
                      >
                        {deleting ? (
                          <Loader2 className="size-3.5 animate-spin" strokeWidth={1.9} />
                        ) : (
                          <Trash2 className="size-3.5" strokeWidth={1.9} />
                        )}
                      </button>
                    </div>
                  );
                })
              : null}
          </nav>
          <div className="my-3 h-px shrink-0 bg-slate-200/80 dark:bg-white/10" />
          <div className="max-h-[45%] min-h-[180px] shrink-0 overflow-y-auto pb-6">
            {recentActivityPanel}
          </div>
        </>
      )}
    </div>
  );

  return !leftRailCollapsed && activeCourse ? (
    <LearnCourseSidebar
      course={{
        name: activeCourse.name,
        code: activeCourse.courseCode,
      }}
      sessions={learnSessions.map((session) => ({
        id: session.id,
        title: session.title,
        updatedAt: session.updatedAt,
        meta: formatLearnSessionMeta(session.updatedAt),
        deleting: deletingLearnSessionIds.includes(session.id),
        deleteDisabled:
          sending ||
          (learnSessions.length <= 1 &&
            session.id === activeSessionId &&
            learnSessionIsBlank(messages)),
      }))}
      activeSessionId={activeSessionId}
      totalCount={activeLearnSessionListState.totalCount}
      loading={activeLearnSessionListState.loading && learnSessions.length === 0}
      hasMore={activeLearnSessionListState.hasMore}
      error={activeLearnSessionListState.error}
      interactionDisabled={sending}
      showWeeklyUsage={isStudentCourseChat && !uiPreviewMode}
      onCreateSession={createNewLearnSession}
      onSelectSession={(session) => selectLearnSession(session.id)}
      onDeleteSession={(session) => {
        const target = learnSessions.find((item) => item.id === session.id);
        if (target) setPendingDeleteLearnSession(target);
      }}
      onShowAllSessions={() => setAllSessionsDialogOpen(true)}
      onRetry={() => setLearnSessionListRefreshAttempt((current) => current + 1)}
    />
  ) : (
    legacySessionsPanel
  );
}
