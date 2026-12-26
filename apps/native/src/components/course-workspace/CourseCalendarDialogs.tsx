import { useCallback, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import type { LocalCourseEventKind } from '../../domain/learning-experiences';
import {
  buildEventsByDay,
  buildLearningCalendarDays,
  formatCalendarMonth,
  LearningCalendarGrid,
} from '../LearningCalendarGrid';
import { GlassSpinner } from '../GlassLoadMore';
import { NativeWorkspaceDialog } from '../NativeWorkspaceDialog';
import type { useCourseCalendar } from './useCourseCalendar';
import { scheduleLabels } from '../../lib/course-schedule';

type CourseCalendar = ReturnType<typeof useCourseCalendar>;
export function ScheduleEditor({
  editor: { draft, setDraft, scheduleBusy, closeScheduleEditor, addSchedule, deleteSchedule },
  onCalendarPage,
  isResearchCourse,
}: {
  editor: CourseCalendar['editor'];
  onCalendarPage: boolean;
  isResearchCourse: boolean;
}) {
  if (!draft) return null;
  const {
    id: editingScheduleId,
    title: scheduleTitle,
    date: scheduleDate,
    note: scheduleNote,
    kind: scheduleKind,
  } = draft;
  return (
    <div className={`native-dialog-layer${onCalendarPage ? ' is-calendar-editor' : ''}`}>
      <button
        type="button"
        className="native-dialog-backdrop"
        onClick={closeScheduleEditor}
        aria-label={editingScheduleId ? '关闭编辑安排' : '关闭添加安排'}
      />
      <form
        className="native-action-dialog native-schedule-dialog"
        onSubmit={addSchedule}
        role="dialog"
        aria-modal="true"
        aria-labelledby="native-add-schedule-title"
      >
        <header>
          <div>
            <span>当前课程</span>
            <h2 id="native-add-schedule-title">
              {editingScheduleId ? '编辑学习安排' : '添加学习安排'}
            </h2>
          </div>
          <button
            type="button"
            className="round-ghost-button"
            onClick={closeScheduleEditor}
            aria-label="关闭"
          >
            <X size={17} />
          </button>
        </header>
        <label className="native-dialog-field">
          <span>名称</span>
          <input
            value={scheduleTitle}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            placeholder="例如：完成 Problem Set 2"
            autoFocus
            required
          />
        </label>
        <label className="native-dialog-field">
          <span>日期</span>
          <input
            type="date"
            value={scheduleDate}
            onChange={(event) => setDraft({ ...draft, date: event.target.value })}
            required
          />
        </label>
        <label className="native-dialog-field">
          <span>类型</span>
          <select
            value={scheduleKind}
            onChange={(event) =>
              setDraft({ ...draft, kind: event.target.value as LocalCourseEventKind })
            }
          >
            {Object.entries(scheduleLabels(isResearchCourse)).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="native-dialog-field">
          <span>备注</span>
          <textarea
            rows={3}
            value={scheduleNote}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })}
            placeholder="可选：范围、地点或准备事项"
          />
        </label>
        <footer>
          <div className="native-schedule-dialog-actions">
            {editingScheduleId ? (
              <button
                type="button"
                className="native-danger-button"
                onClick={() => void deleteSchedule(editingScheduleId)}
                disabled={scheduleBusy}
              >
                <Trash2 size={15} />
                删除
              </button>
            ) : null}
            <button
              type="button"
              className="secondary-button secondary-button-quiet"
              onClick={closeScheduleEditor}
            >
              取消
            </button>
          </div>
          <button
            type="submit"
            className="primary-dialog-button"
            disabled={!scheduleTitle.trim() || !scheduleDate || scheduleBusy}
          >
            {scheduleBusy ? <GlassSpinner size={15} /> : <CalendarDays size={15} />}
            {scheduleBusy ? '正在保存…' : editingScheduleId ? '保存修改' : '保存到本机日历'}
          </button>
        </footer>
      </form>
    </div>
  );
}

export function CourseCalendarDialogs({
  calendar: {
    calendarDialogOpen,
    setCalendarDialogOpen,
    calendarDayItems,
    setCalendarDayItems,
    scheduleItems,
    openNewSchedule,
    openScheduleEditor,
  },
  isResearchCourse,
}: {
  calendar: CourseCalendar['calendar'];
  isResearchCourse: boolean;
}) {
  const [calendarReferenceDate, setCalendarReferenceDate] = useState(() => new Date());
  const showCurrentCalendarMonth = useCallback(() => {
    setCalendarReferenceDate(new Date());
  }, []);

  const showPreviousCalendarMonth = useCallback(() => {
    setCalendarReferenceDate(
      (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1),
    );
  }, []);

  const showNextCalendarMonth = useCallback(() => {
    setCalendarReferenceDate(
      (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1),
    );
  }, []);

  const calendarMonthLabel = useMemo(
    () => formatCalendarMonth(calendarReferenceDate),
    [calendarReferenceDate],
  );
  const calendarDays = useMemo(
    () => buildLearningCalendarDays(calendarReferenceDate, scheduleItems),
    [calendarReferenceDate, scheduleItems],
  );
  const eventsByCalendarDay = useMemo(() => buildEventsByDay(scheduleItems), [scheduleItems]);

  const labels = scheduleLabels(isResearchCourse);
  return (
    <>
      <NativeWorkspaceDialog
        open={calendarDialogOpen}
        onClose={() => setCalendarDialogOpen(false)}
        title="学习日历"
        description="查看复习计划、作业、考试和周进度。"
        labelledBy="native-calendar-title"
      >
        <div className="flex h-full min-h-0 bg-white">
          <aside className="hidden w-[230px] shrink-0 flex-col border-r border-slate-200/70 bg-slate-50/80 px-4 py-5 lg:flex">
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold text-slate-500">学习日历</p>
                <div className="mt-3 space-y-2.5 text-sm">
                  {[
                    {
                      label: labels.assignment,
                      count: scheduleItems.filter((item) => item.kind === 'assignment').length,
                      dotClassName: 'bg-[var(--marble-blue-mid)]',
                    },
                    {
                      label: labels.exam,
                      count: scheduleItems.filter((item) => item.kind === 'exam').length,
                      dotClassName: 'bg-[var(--marble-pink-mid)]',
                    },
                    {
                      label: labels.progress,
                      count: scheduleItems.filter((item) => item.kind === 'progress').length,
                      dotClassName: 'bg-[var(--marble-amber-mid)]',
                    },
                    {
                      label: labels.tutorial,
                      count: scheduleItems.filter((item) => item.kind === 'tutorial').length,
                      dotClassName: 'bg-[var(--marble-purple-mid)]',
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`grid size-4 shrink-0 place-items-center rounded-[5px] ${item.dotClassName}`}
                        >
                          <span className="size-1.5 rounded-full bg-white" />
                        </span>
                        <span className="min-w-0 truncate font-medium text-slate-900">
                          {item.label}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setCalendarDialogOpen(false);
                  openNewSchedule();
                }}
              >
                <Plus size={15} />
                添加安排
              </button>
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between gap-4 px-5 pb-4 pt-5 sm:px-6">
              <h2
                id="native-calendar-title"
                className="truncate text-3xl font-semibold tracking-normal text-slate-950 sm:text-4xl"
              >
                {calendarMonthLabel}
              </h2>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={showCurrentCalendarMonth}
                  className="rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-200"
                >
                  今天
                </button>
                <button
                  type="button"
                  onClick={showPreviousCalendarMonth}
                  className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                  aria-label="上一个月"
                  title="上一个月"
                >
                  <ChevronLeft size={16} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={showNextCalendarMonth}
                  className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                  aria-label="下一个月"
                  title="下一个月"
                >
                  <ChevronRight size={16} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="round-ghost-button ml-1"
                  onClick={() => setCalendarDialogOpen(false)}
                  aria-label="关闭"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            <LearningCalendarGrid
              days={calendarDays}
              eventsByDay={eventsByCalendarDay}
              isResearchCourse={isResearchCourse}
              onSelectEvent={(event) => {
                const item = scheduleItems.find((scheduleItem) => scheduleItem.id === event.id);
                if (item) openScheduleEditor(item);
              }}
              onSelectDay={(_date, events) => {
                const eventIds = new Set(events.map((event) => event.id));
                setCalendarDayItems(
                  scheduleItems.filter((scheduleItem) => eventIds.has(scheduleItem.id)),
                );
              }}
            />
          </div>
        </div>
      </NativeWorkspaceDialog>
      <NativeWorkspaceDialog
        open={calendarDayItems.length > 0}
        onClose={() => setCalendarDayItems([])}
        title={calendarDayItems[0]?.date ? `${calendarDayItems[0].date} 的安排` : '当天安排'}
        description="选择一项查看详情、编辑日期或删除。"
        className="native-calendar-day-workspace-dialog"
      >
        <div className="native-calendar-day-dialog">
          <header>
            <div>
              <span>学习日历</span>
              <h2>{calendarDayItems[0]?.date || '当天安排'}</h2>
            </div>
            <button
              type="button"
              className="round-ghost-button"
              onClick={() => setCalendarDayItems([])}
              aria-label="关闭"
            >
              <X size={17} />
            </button>
          </header>
          <div className="native-calendar-day-list">
            {calendarDayItems.map((item) => (
              <button
                type="button"
                className="tool-action-row"
                key={item.id}
                onClick={() => openScheduleEditor(item)}
              >
                <span className="tool-action-icon">
                  <CalendarDays size={16} />
                </span>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.note || '没有备注'}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </div>
      </NativeWorkspaceDialog>
    </>
  );
}
