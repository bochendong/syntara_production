import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { SetStateAction, Dispatch } from 'react';
import type { LearningCalendarDay } from '@/components/learn/learning-calendar-grid';
import { Button } from '@/components/ui/button';
import type {
  LearnerCourseSnapshot,
  LearnerCourseState,
} from '@/lib/learning/course-learner-state';
import { cn } from '@/lib/utils';
import type { CourseContentState } from '@/lib/utils/course-content-state-api';
import type { CourseRecord } from '@/lib/utils/database';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { calendarWeekdays, formatCalendarLoadErrorLabel } from './calendar';
import type { ResourceLoadState } from './course-resources';
import { CourseLearningProgressPanel } from './deferred-panels';
import {
  PROGRESS_SELECTION_COMPLETED_ALL,
  PROGRESS_SELECTION_NOT_STARTED,
  progressSelectionFromSnapshot,
} from './learning-progress';
import type { Syllabus } from './use-syllabus';
import type { LearnRightRailView } from './workspace-rail';
import { rightRailCardClassName, rightRailRowClassName } from './workspace-styles';

type CourseContextPanelProps = {
  syllabus: Syllabus;
  calendarMonthLabel: string;
  setCalendarDialogOpen: Dispatch<SetStateAction<boolean>>;
  calendarDays: LearningCalendarDay[];
  rightRailView: LearnRightRailView;
  setRightRailView: Dispatch<SetStateAction<LearnRightRailView>>;
  persistRightRailCollapsed: (collapsed: boolean) => void;
  rightRailCollapsed: boolean;
  notebooks: StageListItem[];
  notebooksLoadState: ResourceLoadState;
  activeCourseContentState: CourseContentState | null | undefined;
  progressSelection: string;
  snapshot: LearnerCourseSnapshot | null;
  updateLearningPosition: (
    selection: string,
  ) => { state: LearnerCourseState; snapshot: LearnerCourseSnapshot; label: string } | null;
  openNotebookFromProgress: (notebook: StageListItem) => void;
  activeCourse: CourseRecord | null;
  canManageCourseContent: boolean;
};

export function CourseContextPanel({
  syllabus,
  calendarMonthLabel,
  setCalendarDialogOpen,
  calendarDays,
  rightRailView,
  setRightRailView,
  persistRightRailCollapsed,
  rightRailCollapsed,
  notebooks,
  notebooksLoadState,
  activeCourseContentState,
  progressSelection,
  snapshot,
  updateLearningPosition,
  openNotebookFromProgress,
  activeCourse,
  canManageCourseContent,
}: CourseContextPanelProps) {
  const {
    isResearchCourse,
    openManualScheduleDialog,
    calendarLoading,
    syllabusEvents,
    calendarLoadError,
    reloadCalendarEvents,
    calendarEventsTruncated,
    clearLearningCalendar,
    calendarMutating,
    openSyllabusUploadDialog,
  } = syllabus;
  const learningCalendarPanel = (
    <section className={cn(rightRailCardClassName, 'w-full p-3')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CalendarDays className="size-4 text-muted-foreground" strokeWidth={1.8} />
            <p className="text-sm font-semibold text-foreground">
              {isResearchCourse ? '研究日历' : '学习日历'}
            </p>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{calendarMonthLabel}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 shrink-0 rounded-full border-border bg-background px-3 text-xs shadow-sm"
          onClick={openManualScheduleDialog}
        >
          <Plus className="size-3.5" strokeWidth={1.9} />
          添加日程
        </Button>
      </div>

      {calendarLoading && !syllabusEvents.length ? (
        <p className="mt-3 flex items-center gap-2 rounded-[12px] bg-sky-50 px-3 py-2 text-xs font-medium text-sky-700 dark:bg-sky-400/10 dark:text-sky-100">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          正在加载课程日历…
        </p>
      ) : null}
      {calendarLoadError ? (
        <div
          className="mt-3 inline-flex max-w-[13.5rem] items-center gap-2 rounded-[10px] bg-rose-50 px-2.5 py-1.5 text-[11px] leading-4 text-rose-700 dark:bg-rose-400/10 dark:text-rose-100"
          title={calendarLoadError}
        >
          <span className="min-w-0 truncate">
            {formatCalendarLoadErrorLabel(calendarLoadError)}
          </span>
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-0.5 font-semibold"
            onClick={() => void reloadCalendarEvents().catch(() => undefined)}
          >
            <RefreshCw className="size-3" aria-hidden="true" />
            重试
          </button>
        </div>
      ) : null}
      {calendarEventsTruncated ? (
        <p className="mt-3 rounded-[12px] bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-400/10 dark:text-amber-100">
          当前窗口事项超过 120 项，建议缩小查询范围。
        </p>
      ) : null}

      <button
        type="button"
        className="mt-3 block w-full rounded-[16px] border border-slate-200/80 bg-white p-3 text-left shadow-sm transition hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        onClick={() => setCalendarDialogOpen(true)}
        aria-label="打开大日历"
        title="打开大日历"
      >
        <div className="grid grid-cols-7 gap-1 text-center">
          {calendarWeekdays.map((day) => (
            <span
              key={day}
              className="mb-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500"
            >
              {day}
            </span>
          ))}
          {calendarDays.map((day) => (
            <div
              key={day.key}
              className={cn(
                'relative grid aspect-square place-items-center rounded-full text-[11px] font-semibold',
                day.inMonth ? 'text-slate-700' : 'text-slate-300',
                day.isToday ? 'bg-[#ff3b30] text-white' : null,
                (day.planCount || day.syllabusCount) && !day.isToday
                  ? 'ring-1 ring-slate-200'
                  : null,
              )}
              title={[
                day.planCount ? `${day.planCount} 个学习计划` : '',
                day.syllabusCount
                  ? `${day.syllabusCount} 个${isResearchCourse ? '研究日程' : 'syllabus 事项'}`
                  : '',
              ]
                .filter(Boolean)
                .join('，')}
            >
              {day.day}
              {day.planCount || day.syllabusCount ? (
                <span className="absolute bottom-0.5 flex items-center gap-0.5">
                  {day.planCount ? (
                    <span
                      className={cn(
                        'size-1 rounded-full',
                        day.isToday ? 'bg-white' : 'bg-emerald-500',
                      )}
                    />
                  ) : null}
                  {day.syllabusCount ? (
                    <span
                      className={cn('size-1 rounded-full', day.isToday ? 'bg-white' : 'bg-sky-500')}
                    />
                  ) : null}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </button>
    </section>
  );

  const courseToolButtons = [
    {
      key: 'overview',
      label: '概览',
      Icon: Target,
      active: rightRailView === 'overview',
      onSelect: () => {
        setRightRailView('overview');
        persistRightRailCollapsed(false);
      },
    },
    {
      key: 'calendar',
      label: '日历',
      Icon: CalendarDays,
      active: rightRailView === 'calendar',
      onSelect: () => {
        setRightRailView('calendar');
        persistRightRailCollapsed(false);
      },
    },
  ] as const;

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col bg-slate-50/80 transition-[padding] duration-300 dark:bg-slate-950/40',
        rightRailCollapsed ? 'items-center px-1 py-3' : 'px-4 py-5',
      )}
    >
      {rightRailCollapsed ? (
        <>
          <button
            type="button"
            onClick={() => persistRightRailCollapsed(false)}
            className="mb-3 flex size-9 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border/70 transition hover:text-foreground"
            aria-label="展开右侧栏"
            title="展开右侧栏"
          >
            <ChevronLeft className="size-4" strokeWidth={1.75} />
          </button>
          <nav
            className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto"
            aria-label="课程工具"
          >
            {courseToolButtons.map(({ key, label, Icon, active, onSelect }) => (
              <button
                key={key}
                type="button"
                onClick={onSelect}
                className={cn(
                  'flex size-10 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border/70 transition hover:text-foreground',
                  active
                    ? 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-400/10 dark:text-sky-200 dark:ring-sky-300/20'
                    : null,
                )}
                aria-label={label}
                title={label}
              >
                <Icon className="size-[18px]" strokeWidth={1.75} />
              </button>
            ))}
          </nav>
        </>
      ) : (
        <>
          <nav
            className="grid grid-cols-2 gap-[3px] rounded-[10px] bg-slate-100/80 p-[3px] dark:bg-white/5"
            aria-label="课程工具"
          >
            {courseToolButtons.map(({ key, label, Icon, active, onSelect }) => (
              <button
                key={key}
                type="button"
                onClick={onSelect}
                className={cn(
                  'flex min-w-0 flex-col items-center gap-[3px] rounded-[8px] px-1 py-[7px] text-[11px] font-medium text-slate-500 transition hover:bg-white/70 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white',
                  active &&
                    'bg-white text-slate-950 shadow-[0_3px_10px_rgba(72,61,47,0.08)] dark:bg-slate-950 dark:text-slate-50',
                )}
                aria-pressed={active}
              >
                <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </nav>

          {rightRailView === 'calendar' ? (
            <div className="mt-4 min-h-0 flex-1 overflow-y-auto pb-6">
              {learningCalendarPanel}

              <section className={cn(rightRailCardClassName, 'mt-3 p-3')}>
                <div className="flex items-center gap-2">
                  <CalendarDays className="size-4 text-muted-foreground" strokeWidth={1.8} />
                  <p className="text-sm font-semibold text-foreground">日历操作</p>
                </div>
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => void clearLearningCalendar()}
                    disabled={calendarMutating}
                    className={cn(
                      rightRailRowClassName,
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-100 dark:hover:border-white/15 dark:hover:bg-white/10 dark:focus-visible:ring-sky-300/20',
                    )}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-white text-slate-600 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
                      <Trash2 className="size-4" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-foreground">清空日历</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        移除当前课程的全部日程
                      </span>
                    </span>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-muted-foreground"
                      strokeWidth={1.8}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={openSyllabusUploadDialog}
                    className={cn(
                      rightRailRowClassName,
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-100 dark:hover:border-white/15 dark:hover:bg-white/10 dark:focus-visible:ring-sky-300/20',
                    )}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-white text-slate-600 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
                      <UploadCloud className="size-4" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-foreground">上传日程</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        从 syllabus PDF 或图片批量导入
                      </span>
                    </span>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-muted-foreground"
                      strokeWidth={1.8}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={openManualScheduleDialog}
                    className={cn(
                      rightRailRowClassName,
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-100 dark:hover:border-white/15 dark:hover:bg-white/10 dark:focus-visible:ring-sky-300/20',
                    )}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-white text-slate-600 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
                      <Plus className="size-4" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-foreground">添加活动</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        手动添加一项学习日程
                      </span>
                    </span>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-muted-foreground"
                      strokeWidth={1.8}
                    />
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {rightRailView === 'overview' ? (
            <div className="mt-4 min-h-0 flex-1 overflow-y-auto pb-6">
              <section className={cn(rightRailCardClassName, 'p-3')}>
                <CourseLearningProgressPanel
                  notebooks={notebooks}
                  loading={
                    notebooks.length === 0 &&
                    (notebooksLoadState.status === 'loading' ||
                      (notebooksLoadState.status === 'idle' &&
                        (activeCourseContentState?.notebooks.count || 0) > 0))
                  }
                  error={notebooksLoadState.status === 'error' ? notebooksLoadState.error : null}
                  selection={
                    progressSelection ||
                    progressSelectionFromSnapshot(snapshot) ||
                    PROGRESS_SELECTION_NOT_STARTED
                  }
                  notStartedToken={PROGRESS_SELECTION_NOT_STARTED}
                  completedAllToken={PROGRESS_SELECTION_COMPLETED_ALL}
                  onProgressChange={(selection) => {
                    updateLearningPosition(selection);
                  }}
                  onOpenNotebook={openNotebookFromProgress}
                />
              </section>

              {activeCourse && canManageCourseContent ? (
                <section className={cn(rightRailCardClassName, 'mt-3 p-3')}>
                  <div className="flex items-center gap-2">
                    <UploadCloud className="size-4 text-muted-foreground" strokeWidth={1.8} />
                    <p className="text-sm font-semibold text-foreground">
                      {syllabusEvents.length ? '重新上传时间表' : '上传时间表'}
                    </p>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    导入课程大纲后，日历会自动带上考试、作业等安排。
                  </p>
                  <button
                    type="button"
                    onClick={openSyllabusUploadDialog}
                    className={cn(
                      rightRailRowClassName,
                      'mt-3 flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:border-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-100 dark:hover:border-white/15 dark:hover:bg-white/10 dark:focus-visible:ring-sky-300/20',
                    )}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-white text-slate-600 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
                      <FileText className="size-4" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-foreground">
                        {syllabusEvents.length ? '重新上传时间表' : '点击上传'}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        图片 / PDF / 文本均可
                      </span>
                    </span>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-muted-foreground"
                      strokeWidth={1.8}
                    />
                  </button>
                </section>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
