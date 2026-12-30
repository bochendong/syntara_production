import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
  type Dispatch,
} from 'react';
import type {
  SyllabusCalendarEvent,
  SyllabusEventKind,
} from '@/features/learn-core/client-calendar-actions';
import { makeLearningCalendarIdempotencyKey } from '@/features/learning-calendar/client/calendar-api';
import { useLearningCalendarRange } from '@/features/learning-calendar/client/use-learning-calendar-range';
import { toast } from '@/lib/notifications/client-toast';
import { useSettingsStore } from '@/lib/store/settings';
import type { CourseRecord } from '@/lib/utils/database';
import type { StageListItem } from '@/lib/utils/stage-storage';
import {
  localDayKey,
  parseSyllabusEventsFromText,
  RESEARCH_EVENT_KIND_OPTIONS,
  simulateSyllabusEventsFromPlan,
  SYLLABUS_EVENT_KIND_OPTIONS,
  syllabusEventBelongsToCourse,
  type SyllabusCommitMode,
  type SyllabusImportMode,
} from './calendar';
import { makeClientId } from './client-id';
import {
  isSyllabusImageFile,
  isSyllabusPdfFile,
  MAX_SYLLABUS_DOCUMENT_FILE_BYTES,
  MAX_SYLLABUS_IMAGE_FILE_BYTES,
  MAX_SYLLABUS_TEXT_FILE_BYTES,
  parseSyllabusFileWithOpenAI,
  readSyllabusFileText,
} from './syllabus-files';
import type { LearnRightRailView } from './workspace-rail';

type SyllabusOptions = {
  rightRailView: LearnRightRailView;
  calendarDialogOpen: boolean;
  calendarReferenceDate: Date;
  activeCourseId: string | null;
  activeCourse: CourseRecord | null;
  setRightRailView: Dispatch<SetStateAction<LearnRightRailView>>;
  setCalendarReferenceDate: Dispatch<SetStateAction<Date>>;
  notebooks: StageListItem[];
};

export function useSyllabus({
  rightRailView,
  calendarDialogOpen,
  calendarReferenceDate,
  activeCourseId,
  activeCourse,
  setRightRailView,
  setCalendarReferenceDate,
  notebooks,
}: SyllabusOptions) {
  const syllabusInputRef = useRef<HTMLInputElement>(null);
  const pdfProviderId = useSettingsStore((state) => state.pdfProviderId);
  const pdfProvidersConfig = useSettingsStore((state) => state.pdfProvidersConfig);
  const [syllabusImportMessage, setSyllabusImportMessage] = useState<string | null>(null);
  const [syllabusDialogOpen, setSyllabusDialogOpen] = useState(false);
  const [syllabusImportMode, setSyllabusImportMode] = useState<SyllabusImportMode>('file');
  const [syllabusCommitMode, setSyllabusCommitMode] = useState<SyllabusCommitMode>('merge');
  const [syllabusImportLoading, setSyllabusImportLoading] = useState(false);
  const [syllabusDraftEvents, setSyllabusDraftEvents] = useState<SyllabusCalendarEvent[]>([]);
  const [syllabusDraftSourceName, setSyllabusDraftSourceName] = useState('');
  const [syllabusPlanDraft, setSyllabusPlanDraft] = useState('');
  const [manualScheduleDialogOpen, setManualScheduleDialogOpen] = useState(false);
  const [manualScheduleTitle, setManualScheduleTitle] = useState('');
  const [manualScheduleDate, setManualScheduleDate] = useState(() => localDayKey(new Date()));
  const [manualScheduleKind, setManualScheduleKind] = useState<SyllabusEventKind>('assignment');
  const [manualScheduleError, setManualScheduleError] = useState<string | null>(null);

  const calendarDemanded =
    rightRailView === 'calendar' ||
    calendarDialogOpen ||
    syllabusDialogOpen ||
    manualScheduleDialogOpen;

  const {
    events: remoteSyllabusEvents,
    loading: calendarLoading,
    mutating: calendarMutating,
    error: calendarLoadError,
    truncated: calendarEventsTruncated,
    reload: reloadCalendarEvents,
    createEvents: createCalendarEvents,
    updateEvent: updateCalendarEvent,
    deleteEvent: deleteCalendarEvent,
    mergeLoadedEvents: mergeLoadedCalendarEvents,
  } = useLearningCalendarRange({
    referenceDate: calendarReferenceDate,
    courseId: activeCourseId || undefined,
    rangeMode: 'compact',
    enabled: Boolean(activeCourseId && calendarDemanded),
  });

  const syllabusEvents = useMemo(
    () =>
      activeCourse
        ? remoteSyllabusEvents.filter((event) => syllabusEventBelongsToCourse(event, activeCourse))
        : [],
    [activeCourse, remoteSyllabusEvents],
  );

  const isResearchCourse = activeCourse?.purpose === 'research';

  const manualScheduleKindOptions = isResearchCourse
    ? RESEARCH_EVENT_KIND_OPTIONS
    : SYLLABUS_EVENT_KIND_OPTIONS;

  const pdfProviderConfig = pdfProvidersConfig[pdfProviderId];

  const validSyllabusDraftEvents = useMemo(
    () =>
      syllabusDraftEvents
        .map((event) => ({
          ...event,
          title: event.title.trim(),
          sourceName: event.sourceName.trim() || syllabusDraftSourceName || 'syllabus',
        }))
        .filter((event) => event.title && /^\d{4}-\d{2}-\d{2}$/.test(event.date)),
    [syllabusDraftEvents, syllabusDraftSourceName],
  );

  useEffect(() => {
    if (!activeCourseId) {
      return;
    }

    setSyllabusImportMessage(null);
    setSyllabusDialogOpen(false);
    setSyllabusPlanDraft('');
    setSyllabusImportMode('file');
    setSyllabusCommitMode('merge');
    setSyllabusImportLoading(false);
    setSyllabusDraftEvents([]);
    setSyllabusDraftSourceName('');
    setManualScheduleDialogOpen(false);
    setManualScheduleTitle('');
    setManualScheduleDate(localDayKey(new Date()));
    setManualScheduleKind('assignment');
    setManualScheduleError(null);
  }, [activeCourseId]);

  const commitSyllabusEvents = useCallback(
    async (
      incomingEvents: SyllabusCalendarEvent[],
      message: string,
      activityLabel: string,
      mode: SyllabusCommitMode,
    ) => {
      if (!activeCourseId || !incomingEvents.length) return;
      setSyllabusImportLoading(true);
      setSyllabusImportMessage(null);
      try {
        let currentEvents = syllabusEvents;
        if (mode === 'replace') {
          currentEvents = await reloadCalendarEvents();
          for (const event of currentEvents) {
            await deleteCalendarEvent(event, {
              idempotencyKey: makeLearningCalendarIdempotencyKey(
                'course-calendar-replace-delete',
                `${activeCourseId}-${event.id}-${event.version}`,
              ),
            });
          }
        }

        const existingKeys = new Set(
          currentEvents.map(
            (event) =>
              `${event.date}:${event.kind}:${event.title.trim().toLocaleLowerCase('zh-CN')}`,
          ),
        );
        const eventsToCreate = incomingEvents
          .filter(
            (event) =>
              mode === 'replace' ||
              !existingKeys.has(
                `${event.date}:${event.kind}:${event.title.trim().toLocaleLowerCase('zh-CN')}`,
              ),
          )
          .map((event) => ({
            ...event,
            courseId: activeCourseId,
            origin: event.origin || ('syllabus' as const),
            sourceRef:
              event.sourceRef ||
              ({
                type: 'syllabus' as const,
                id: event.sourceName || 'course-syllabus',
              } satisfies NonNullable<SyllabusCalendarEvent['sourceRef']>),
          }));
        if (eventsToCreate.length) {
          await createCalendarEvents(eventsToCreate, {
            idempotencyKey: makeLearningCalendarIdempotencyKey(
              'course-calendar-syllabus',
              `${activeCourseId}-${eventsToCreate.map((event) => event.id).join('-')}`,
            ),
          });
        }

        setSyllabusImportMessage(
          eventsToCreate.length ? message : '这些事项已经存在于课程日历中，没有重复写入。',
        );
        setSyllabusDialogOpen(false);
        setSyllabusDraftEvents([]);
        setSyllabusDraftSourceName('');
        setRightRailView('calendar');

        const today = localDayKey(new Date());
        const focusEvent =
          incomingEvents
            .slice()
            .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
            .find((event) => event.date >= today) || incomingEvents[0];
        setCalendarReferenceDate(new Date(`${focusEvent.date}T12:00:00`));
      } catch (commitError) {
        setSyllabusImportMessage(
          commitError instanceof Error
            ? `课程日历保存失败：${commitError.message}`
            : '课程日历保存失败，请稍后重试。',
        );
        void reloadCalendarEvents().catch(() => undefined);
      } finally {
        setSyllabusImportLoading(false);
      }
    },
    [
      activeCourseId,
      createCalendarEvents,
      deleteCalendarEvent,
      reloadCalendarEvents,
      syllabusEvents,
      setCalendarReferenceDate,
      setRightRailView,
    ],
  );

  const openManualScheduleDialog = useCallback(() => {
    setManualScheduleTitle('');
    setManualScheduleDate(localDayKey(new Date()));
    setManualScheduleKind('assignment');
    setManualScheduleError(null);
    setManualScheduleDialogOpen(true);
  }, []);

  const clearLearningCalendar = useCallback(async () => {
    if (!activeCourseId) return;
    if (!syllabusEvents.length) {
      toast.success('日历里暂时没有可清空的日程。');
      return;
    }
    const confirmed = window.confirm(
      `确定清空当前课程日历中的 ${syllabusEvents.length} 项日程吗？此操作无法撤销。`,
    );
    if (!confirmed) return;
    setSyllabusImportMessage('正在清空课程日历…');
    try {
      for (const event of syllabusEvents) {
        await deleteCalendarEvent(event, {
          idempotencyKey: makeLearningCalendarIdempotencyKey(
            'course-calendar-clear',
            `${activeCourseId}-${event.id}-${event.version}`,
          ),
        });
      }
      setSyllabusImportMessage('已清空当前加载范围内的课程日历。');
      toast.success('已清空课程日历');
    } catch (clearError) {
      setSyllabusImportMessage(
        clearError instanceof Error
          ? `日历仅完成了部分清理：${clearError.message}`
          : '清空日历失败，请重试。',
      );
      void reloadCalendarEvents().catch(() => undefined);
      toast.error('清空日历没有完整完成，请重试。');
    }
  }, [activeCourseId, deleteCalendarEvent, reloadCalendarEvents, syllabusEvents]);

  const openSyllabusUploadDialog = useCallback(() => {
    setSyllabusImportMode('file');
    setSyllabusImportMessage(null);
    setSyllabusDialogOpen(true);
  }, []);

  const confirmManualScheduleEvent = useCallback(async () => {
    if (!activeCourseId) return;
    const title = manualScheduleTitle.trim();
    if (!title) {
      setManualScheduleError('请填写日程标题。');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(manualScheduleDate)) {
      setManualScheduleError('请选择有效日期。');
      return;
    }

    const event: SyllabusCalendarEvent = {
      id: makeClientId('syllabus-event'),
      courseId: activeCourseId,
      title,
      kind: manualScheduleKind,
      date: manualScheduleDate,
      sourceName: '手动添加',
      origin: 'manual',
      sourceRef: { type: 'manual', id: activeCourseId },
      status: 'planned',
      createdAt: Date.now(),
    };
    setManualScheduleError(null);
    try {
      await createCalendarEvents([event], {
        idempotencyKey: makeLearningCalendarIdempotencyKey(
          'course-calendar-manual',
          `${activeCourseId}-${event.id}`,
        ),
      });
      setSyllabusImportMessage(`已添加日程「${title}」。`);
      setCalendarReferenceDate(new Date(`${manualScheduleDate}T12:00:00`));
      setRightRailView('calendar');
      setManualScheduleDialogOpen(false);
      setManualScheduleTitle('');
      setManualScheduleDate(localDayKey(new Date()));
      setManualScheduleKind('assignment');
      setManualScheduleError(null);
    } catch (createError) {
      setManualScheduleError(
        createError instanceof Error ? createError.message : '日程保存失败，请稍后重试。',
      );
    }
  }, [
    activeCourseId,
    createCalendarEvents,
    manualScheduleDate,
    manualScheduleKind,
    manualScheduleTitle,
    setCalendarReferenceDate,
    setRightRailView,
  ]);

  const handleSyllabusFile = useCallback(
    async (fileList: FileList | null) => {
      if (!activeCourseId) return;
      const file = fileList?.[0];
      if (!file) return;
      const isPdfFile = isSyllabusPdfFile(file);
      const isImageFile = isSyllabusImageFile(file);
      const isAiFile = isPdfFile || isImageFile;
      const maxSize = isPdfFile
        ? MAX_SYLLABUS_DOCUMENT_FILE_BYTES
        : isImageFile
          ? MAX_SYLLABUS_IMAGE_FILE_BYTES
          : MAX_SYLLABUS_TEXT_FILE_BYTES;
      if (file.size > maxSize) {
        setSyllabusDraftEvents([]);
        setSyllabusImportMessage(
          isPdfFile
            ? 'PDF 文件太大，请上传 20MB 以内的 syllabus。'
            : isImageFile
              ? '图片文件太大，请上传 12MB 以内的 syllabus 图片。'
              : 'Syllabus 文件太大，请先导出为较短的文本或 Markdown。',
        );
        return;
      }
      try {
        setSyllabusImportLoading(true);
        setSyllabusDraftEvents([]);
        setSyllabusDraftSourceName(file.name);
        setSyllabusImportMessage(
          isAiFile ? `正在用 AI 读取 syllabus ${isPdfFile ? 'PDF' : '图片'}...` : null,
        );
        let parsedEvents: SyllabusCalendarEvent[];
        let parseWarnings: string[] = [];
        if (isAiFile) {
          try {
            const parsed = await parseSyllabusFileWithOpenAI(file, {
              courseName: activeCourse?.name,
              courseDescription: activeCourse?.description,
            });
            parseWarnings = parsed.warnings;
            parsedEvents = parsed.events.map((event) => ({
              id: makeClientId('syllabus-event'),
              title: event.title,
              kind: event.kind,
              date: event.date,
              sourceName: file.name,
              createdAt: Date.now(),
              week: event.week,
              sourceColumn: event.sourceColumn,
              rawText: event.rawText,
              confidence: event.confidence,
            }));
          } catch (error) {
            const message = error instanceof Error ? error.message : '未知错误';
            throw new Error(`AI 读取 syllabus ${isPdfFile ? 'PDF' : '图片'}失败：${message}`);
          }
        } else {
          const text = await readSyllabusFileText(file, {
            pdfProviderId,
            pdfProviderConfig,
          });
          parsedEvents = parseSyllabusEventsFromText(text, file.name);
        }
        if (!parsedEvents.length) {
          setSyllabusImportMessage('没有识别到带日期的作业、考试或课程进度。');
          return;
        }
        const warningText = parseWarnings.length ? ` ${parseWarnings[0]}` : '';
        setSyllabusDraftEvents(parsedEvents);
        setSyllabusImportMessage(
          `识别出 ${parsedEvents.length} 个 syllabus 事项。请检查后确认添加。${warningText}`,
        );
      } catch (err) {
        setSyllabusDraftEvents([]);
        setSyllabusImportMessage(err instanceof Error ? err.message : 'Syllabus 导入失败');
      } finally {
        setSyllabusImportLoading(false);
      }
    },
    [
      activeCourse?.description,
      activeCourse?.name,
      activeCourseId,
      pdfProviderConfig,
      pdfProviderId,
    ],
  );

  const handleSimulateSyllabus = useCallback(() => {
    if (!activeCourse || !activeCourseId) return;
    const generatedEvents = simulateSyllabusEventsFromPlan({
      course: activeCourse,
      notebooks,
      planText: syllabusPlanDraft,
    });
    setSyllabusDraftSourceName('模拟 syllabus');
    setSyllabusDraftEvents(generatedEvents);
    setSyllabusImportMessage(`已生成 ${generatedEvents.length} 个模拟事项。请检查后确认添加。`);
  }, [activeCourse, activeCourseId, notebooks, syllabusPlanDraft]);

  const updateSyllabusDraftEvent = useCallback(
    (eventId: string, patch: Partial<SyllabusCalendarEvent>) => {
      setSyllabusDraftEvents((current) =>
        current.map((event) => (event.id === eventId ? { ...event, ...patch } : event)),
      );
    },
    [],
  );

  const removeSyllabusDraftEvent = useCallback((eventId: string) => {
    setSyllabusDraftEvents((current) => current.filter((event) => event.id !== eventId));
  }, []);

  const addSyllabusDraftEvent = useCallback(() => {
    setSyllabusDraftEvents((current) => [
      ...current,
      {
        id: makeClientId('syllabus-draft'),
        title: '',
        kind: 'other',
        date: localDayKey(new Date()),
        sourceName: syllabusDraftSourceName || '手动添加',
        createdAt: Date.now(),
      },
    ]);
  }, [syllabusDraftSourceName]);

  const confirmSyllabusDraftEvents = useCallback(async () => {
    if (!validSyllabusDraftEvents.length) {
      setSyllabusImportMessage('请至少保留一个标题和日期都有效的事项。');
      return;
    }
    const sourceLabel = syllabusDraftSourceName || 'syllabus';
    const modeLabel = syllabusCommitMode === 'replace' ? '已更新' : '已添加';
    await commitSyllabusEvents(
      validSyllabusDraftEvents.map((event) => ({
        ...event,
        sourceName: event.sourceName || sourceLabel,
        createdAt: event.createdAt || Date.now(),
      })),
      `${modeLabel} ${validSyllabusDraftEvents.length} 个 syllabus 事项。`,
      `${sourceLabel}，${validSyllabusDraftEvents.length} 个事项`,
      syllabusCommitMode,
    );
    setSyllabusPlanDraft('');
  }, [commitSyllabusEvents, syllabusCommitMode, syllabusDraftSourceName, validSyllabusDraftEvents]);
  return {
    syllabusEvents,
    isResearchCourse,
    deleteCalendarEvent,
    syllabusDraftEvents,
    setSyllabusDraftEvents,
    mergeLoadedCalendarEvents,
    setSyllabusImportMessage,
    createCalendarEvents,
    reloadCalendarEvents,
    updateCalendarEvent,
    openManualScheduleDialog,
    calendarLoading,
    calendarLoadError,
    calendarEventsTruncated,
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
    manualScheduleTitle,
    setManualScheduleTitle,
    manualScheduleDate,
    setManualScheduleDate,
    manualScheduleKind,
    setManualScheduleKind,
    manualScheduleError,
    clearLearningCalendar,
    openSyllabusUploadDialog,
  };
}

export type Syllabus = ReturnType<typeof useSyllabus>;
