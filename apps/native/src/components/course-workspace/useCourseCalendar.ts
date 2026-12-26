import { useActiveCourseId } from './useActiveCourseId';
import { calendarProposal } from '../../ai/learning-proposals';
import { saveSyncedCourseEvents, deleteSyncedCourseEvent } from '../../data/calendar-sync';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getLocalRepository, type LocalRepository } from '../../data/repository';
import { reviewPlanEventId, type LocalCourseEvent } from '../../domain/learning-experiences';
import type {
  NativeLearningAction,
  NativeReviewPlan,
  NativeReviewPlanCalendarItem,
  NativeReviewPlanTask,
} from '../../domain/teaching';
import { errorMessage } from '../../lib/error-message';
import {
  scheduleStorageKey,
  parseStoredSchedule,
  inferScheduleKind,
  mergeCourseEvents,
} from '../../lib/course-schedule';

type ScheduleDraft = Pick<LocalCourseEvent, 'title' | 'date' | 'note' | 'kind'> & {
  id: string | null;
};

function blankSchedule(date = ''): ScheduleDraft {
  return { id: null, title: '', date, kind: 'other', note: '' };
}

export function useCourseCalendar({
  courseId,
  courseDataRevision,
  newEventDate,
  setError,
  setNotice,
  onShowCalendar,
  closePanel,
}: {
  courseId: string;
  courseDataRevision: number;
  newEventDate?: string;
  setError: (message: string | null) => void;
  setNotice: (message: string) => void;
  onShowCalendar: () => void;
  closePanel: () => void;
}) {
  const activeCourseIdRef = useActiveCourseId(courseId);
  const [draft, setDraft] = useState<ScheduleDraft | null>(() =>
    newEventDate ? blankSchedule(newEventDate) : null,
  );
  const editingScheduleId = draft?.id;
  const [scheduleItems, setScheduleItems] = useState<LocalCourseEvent[]>([]);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [calendarDialogOpen, setCalendarDialogOpen] = useState(false);
  const [calendarDayItems, setCalendarDayItems] = useState<LocalCourseEvent[]>([]);
  const courseEventMutationIdsRef = useRef(new Set<string>());
  useEffect(() => {
    let cancelled = false;

    if (!courseDataRevision) setScheduleItems([]);

    void getLocalRepository()
      .then(async (repository) => {
        const storedEvents = await repository.listCourseEvents(courseId);
        const legacyStorageKey = scheduleStorageKey(courseId);
        const legacySchedule = window.localStorage.getItem(legacyStorageKey);
        if (legacySchedule !== null) {
          const storedIds = new Set(storedEvents.map((event) => event.id));
          const legacyEvents = parseStoredSchedule(legacySchedule, courseId).filter(
            (event) => !storedIds.has(event.id),
          );
          if (legacyEvents.length) {
            await saveSyncedCourseEvents(repository, legacyEvents);
          }
          window.localStorage.removeItem(legacyStorageKey);
          if (legacyEvents.length) return repository.listCourseEvents(courseId);
        }
        return storedEvents;
      })
      .then((events) => {
        if (!cancelled) {
          setScheduleItems(events.filter((event) => event.status === 'active'));
        }
      })
      .catch((cause) => {
        if (!cancelled) setError(errorMessage(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [courseDataRevision, courseId, setError]);

  const scheduleIdSet = useMemo(
    () => new Set(scheduleItems.map((item) => item.id)),
    [scheduleItems],
  );

  const closeScheduleEditor = useCallback(() => setDraft(null), []);
  const openCalendarDialog = useCallback(() => {
    setCalendarDialogOpen(true);
    setCalendarDayItems([]);
    closePanel();
  }, [closePanel]);

  const editSchedule = useCallback(
    (next: ScheduleDraft) => {
      setCalendarDialogOpen(false);
      setCalendarDayItems([]);
      setDraft(next);
      closePanel();
    },
    [closePanel],
  );
  const openNewSchedule = useCallback(() => editSchedule(blankSchedule()), [editSchedule]);
  const openScheduleEditor = useCallback(
    ({ id, title, date, note, kind }: LocalCourseEvent) => {
      editSchedule({ id, title, date, note, kind });
    },
    [editSchedule],
  );

  const applyCalendarProposal = useCallback(
    async (repository: LocalRepository, messageId: string, action: NativeLearningAction) => {
      const change = calendarProposal(courseId, scheduleItems, messageId, action);
      if (change.type === 'delete') {
        await deleteSyncedCourseEvent(repository, courseId, change.event.id);
      } else {
        await saveSyncedCourseEvents(repository, [change.event]);
      }
      if (activeCourseIdRef.current === courseId) {
        setScheduleItems((current) =>
          change.type === 'delete'
            ? current.filter((item) => item.id !== change.event.id)
            : mergeCourseEvents(current, [change.event]),
        );
      }
      return change;
    },
    [activeCourseIdRef, courseId, scheduleItems],
  );

  function onScheduleImported(events: LocalCourseEvent[]) {
    setScheduleItems((current) => mergeCourseEvents(current, events));
    onShowCalendar();
  }

  const addSchedule = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || scheduleBusy) return;
    const title = draft.title.trim();
    if (!title || !draft.date) return;
    const note = draft.note.trim();
    const timestamp = Date.now();
    const existing = editingScheduleId
      ? (scheduleItems.find((scheduleItem) => scheduleItem.id === editingScheduleId) ?? null)
      : null;
    const item: LocalCourseEvent = {
      id: existing?.id ?? crypto.randomUUID(),
      courseId,
      title,
      date: draft.date,
      note,
      kind: draft.kind === 'other' ? inferScheduleKind(`${title}\n${note}`) : draft.kind,
      source: existing?.source ?? 'manual',
      status: 'active',
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
    };
    setScheduleBusy(true);
    setError(null);
    try {
      const repository = await getLocalRepository();
      await saveSyncedCourseEvents(repository, [item]);
      if (activeCourseIdRef.current !== courseId) return;
      setScheduleItems((current) => mergeCourseEvents(current, [item]));
      closeScheduleEditor();
      onShowCalendar();
      setNotice(
        existing
          ? `已更新日程“${item.title}”。`
          : `已把“${item.title}”保存到课程日历，将自动同步到账号。`,
      );
    } catch (cause) {
      if (activeCourseIdRef.current === courseId) setError(errorMessage(cause));
    } finally {
      if (activeCourseIdRef.current === courseId) setScheduleBusy(false);
    }
  };
  const deleteSchedule = useCallback(
    async (itemId: string) => {
      if (courseEventMutationIdsRef.current.has(itemId)) return;
      const item = scheduleItems.find((scheduleItem) => scheduleItem.id === itemId);
      if (!item) return;
      const confirmed = window.confirm(`确定删除日程“${item.title}”？`);
      if (!confirmed) return;
      courseEventMutationIdsRef.current.add(itemId);

      setError(null);
      try {
        const repository = await getLocalRepository();
        await deleteSyncedCourseEvent(repository, courseId, itemId);
        if (activeCourseIdRef.current === courseId) {
          setScheduleItems((current) => current.filter((item) => item.id !== itemId));
          if (editingScheduleId === itemId) closeScheduleEditor();
          setNotice(`已删除日程“${item.title}”。`);
        }
      } catch (cause) {
        if (activeCourseIdRef.current === courseId) setError(errorMessage(cause));
      } finally {
        courseEventMutationIdsRef.current.delete(itemId);
      }
    },
    [
      activeCourseIdRef,
      closeScheduleEditor,
      editingScheduleId,
      scheduleItems,
      courseId,
      setError,
      setNotice,
    ],
  );

  const toggleReviewPlanCalendar = useCallback(
    async (
      task: NativeReviewPlanTask,
      calendarItem: NativeReviewPlanCalendarItem | null,
      plan: NativeReviewPlan,
    ) => {
      const eventId = reviewPlanEventId(
        courseId,
        plan.id,
        task.id,
        calendarItem?.eventId ?? calendarItem?.id,
      );
      const date = calendarItem?.date ?? task.date;
      if (!date || courseEventMutationIdsRef.current.has(eventId)) return;
      courseEventMutationIdsRef.current.add(eventId);
      const exists = scheduleItems.some((item) => item.id === eventId);
      const timestamp = Date.now();
      const scheduledReview: LocalCourseEvent = {
        id: eventId,
        courseId,
        title: calendarItem?.title ?? task.title,
        date,
        note: `复习计划：${plan.title}\n${calendarItem?.reason ?? task.reason ?? plan.summary ?? ''}`,
        kind: 'progress',
        source: 'review-plan',
        status: 'active',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      setError(null);
      try {
        const repository = await getLocalRepository();
        if (exists) {
          await deleteSyncedCourseEvent(repository, courseId, eventId);
        } else {
          await saveSyncedCourseEvents(repository, [scheduledReview]);
        }
        if (activeCourseIdRef.current !== courseId) return;
        setScheduleItems((current) =>
          exists
            ? current.filter((item) => item.id !== eventId)
            : mergeCourseEvents(current, [scheduledReview]),
        );
      } catch (cause) {
        if (activeCourseIdRef.current === courseId) setError(errorMessage(cause));
      } finally {
        courseEventMutationIdsRef.current.delete(eventId);
      }
    },
    [activeCourseIdRef, scheduleItems, courseId, setError],
  );

  const clearCalendar = useCallback(async () => {
    if (!scheduleItems.length) return;
    const confirmed = window.confirm(
      `确定清空当前课程的 ${scheduleItems.length} 项日程？此操作不会删除已导入的 syllabus 原文。`,
    );
    if (!confirmed) return;

    const eventIds = scheduleItems.map((item) => item.id);
    setError(null);
    try {
      const repository = await getLocalRepository();
      for (const eventId of eventIds) {
        await deleteSyncedCourseEvent(repository, courseId, eventId);
      }
      if (activeCourseIdRef.current === courseId) {
        setScheduleItems([]);
        setNotice(`已清空 ${eventIds.length} 项日历安排。`);
      }
    } catch (cause) {
      if (activeCourseIdRef.current === courseId) setError(errorMessage(cause));
    }
  }, [activeCourseIdRef, scheduleItems, courseId, setError, setNotice]);

  return {
    scheduleItems,
    scheduleIdSet,
    toggleReviewPlanCalendar,
    clearCalendar,
    openCalendarDialog,
    openNewSchedule,
    openScheduleEditor,
    deleteSchedule,
    openScheduleOn: (date: string) => editSchedule(blankSchedule(date)),
    editor: { draft, setDraft, scheduleBusy, closeScheduleEditor, addSchedule, deleteSchedule },
    calendar: {
      calendarDialogOpen,
      setCalendarDialogOpen,
      calendarDayItems,
      setCalendarDayItems,
      scheduleItems,
      openNewSchedule,
      openScheduleEditor,
    },
    applyCalendarProposal,
    onScheduleImported,
  };
}
