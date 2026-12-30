import { useCallback, useMemo, type Dispatch, type SetStateAction } from 'react';
import { buildLearningCalendarDays } from '@/components/learn/learning-calendar-grid';
import { makeLearningCalendarIdempotencyKey } from '@/features/learning-calendar/client/calendar-api';
import type { ChatResponseStrength } from '@/lib/ai/chat-response-strength';
import { askCourseOrchestrator } from '@/lib/chat/ask-course-orchestrator';
import { deletePracticePlan } from '@/lib/learning/course-learner-state';
import {
  deletePracticeSession,
  loadPracticeSession,
  practiceSessionSummary,
} from '@/lib/learning/practice-session';
import { toast } from '@/lib/notifications/client-toast';
import type { CourseChatTeachingMode } from '@/lib/types/chat';
import type { CourseRecord } from '@/lib/utils/database';
import {
  activeActivityArtifactFromEvent,
  buildCalendarActivityStartText,
  formatCalendarMonth,
  localDayKey,
  planCalendarTimestamp,
  scheduleEventLabel,
  syllabusEventTone,
  type StatusCalendarActivity,
} from './calendar';
import { learnMessagesForCourseAnswerer, streamedCourseAnswerFromMessages } from './chat-response';
import { makeClientId } from './client-id';
import { rememberDeletedPracticePlanId } from './practice-plans';
import type { ConversationState } from './use-conversation-state';
import type { Practice } from './use-practice';
import type { Syllabus } from './use-syllabus';
import type { LearnRightRailView } from './workspace-rail';

type CalendarActivitiesOptions = {
  calendarReferenceDate: Date;
  practice: Pick<
    Practice,
    | 'recentPlans'
    | 'practiceSessions'
    | 'setPracticeSessions'
    | 'setPracticePopupSessionId'
    | 'setRecentPlans'
    | 'practicePopupSessionId'
    | 'openPracticePlan'
    | 'openPracticeSession'
    | 'refreshLearnerSnapshot'
  >;
  syllabus: Pick<
    Syllabus,
    | 'syllabusEvents'
    | 'isResearchCourse'
    | 'deleteCalendarEvent'
    | 'syllabusDraftEvents'
    | 'setSyllabusDraftEvents'
  >;
  activeCourseId: string | null;
  localUserId: string;
  conversation: Pick<
    ConversationState,
    'sending' | 'activeMessageStoreKeyRef' | 'messages' | 'setMessages' | 'setSending'
  >;
  setRightRailCollapsed: Dispatch<SetStateAction<boolean>>;
  setRightRailView: Dispatch<SetStateAction<LearnRightRailView>>;
  setCalendarReferenceDate: Dispatch<SetStateAction<Date>>;
  activeCourse: CourseRecord | null;
  userName: string;
  chatTeachingMode: CourseChatTeachingMode;
  chatResponseStrength: ChatResponseStrength;
};

export function useCalendarActivities({
  calendarReferenceDate,
  practice,
  syllabus,
  activeCourseId,
  localUserId,
  conversation,
  setRightRailCollapsed,
  setRightRailView,
  setCalendarReferenceDate,
  activeCourse,
  userName,
  chatTeachingMode,
  chatResponseStrength,
}: CalendarActivitiesOptions) {
  const {
    recentPlans,
    practiceSessions,
    setPracticeSessions,
    setPracticePopupSessionId,
    setRecentPlans,
    practicePopupSessionId,
    openPracticePlan,
    openPracticeSession,
    refreshLearnerSnapshot,
  } = practice;
  const {
    syllabusEvents,
    isResearchCourse,
    deleteCalendarEvent,
    syllabusDraftEvents,
    setSyllabusDraftEvents,
  } = syllabus;
  const { sending, activeMessageStoreKeyRef, messages, setMessages, setSending } = conversation;

  const calendarDays = useMemo(
    () => buildLearningCalendarDays(calendarReferenceDate, recentPlans, syllabusEvents),
    [calendarReferenceDate, recentPlans, syllabusEvents],
  );

  const calendarMonthLabel = useMemo(
    () => formatCalendarMonth(calendarReferenceDate),
    [calendarReferenceDate],
  );

  const statusCalendarActivities = useMemo<StatusCalendarActivity[]>(() => {
    const todayKey = localDayKey(new Date());
    const sessionPlanIds = new Set(practiceSessions.map((session) => session.planId));
    const practiceSessionActivities = practiceSessions.slice(0, 8).map((session) => {
      const summary = practiceSessionSummary(session);
      return {
        id: `practice-session-${session.id}`,
        source: 'practice_session' as const,
        sourceId: session.id,
        title: session.planTitle,
        date: localDayKey(session.updatedAt),
        meta: summary.meta,
        dotClassName:
          summary.failed > 0 || summary.stuck > 0
            ? 'bg-amber-500'
            : summary.completed >= summary.total && summary.total > 0
              ? 'bg-sky-500'
              : 'bg-emerald-500',
        actionLabel: summary.actionLabel,
        session,
      };
    });
    const planActivities = recentPlans
      .filter((plan) => !sessionPlanIds.has(plan.id))
      .map((plan) => {
        const date = localDayKey(planCalendarTimestamp(plan));
        return {
          id: `plan-${plan.id}`,
          source: 'plan' as const,
          sourceId: plan.id,
          title: plan.title,
          date,
          meta: `${plan.mode === 'quiz' ? '小测' : '刷题'} · ${plan.estimatedMinutes} 分钟`,
          dotClassName: plan.mode === 'quiz' ? 'bg-violet-500' : 'bg-emerald-500',
          actionLabel: plan.mode === 'quiz' ? '开始小测' : '开始刷题',
        };
      });
    const syllabusActivities = syllabusEvents.map((event) => ({
      id: `syllabus-${event.id}`,
      source: 'syllabus' as const,
      sourceId: event.id,
      title: event.title,
      date: event.date,
      meta: `${scheduleEventLabel(event.kind, isResearchCourse)}${event.sourceName ? ` · ${event.sourceName}` : ''}`,
      dotClassName: syllabusEventTone(event.kind),
      actionLabel:
        event.origin === 'ai_plan' || event.kind === 'progress' ? '开始活动' : '查看日程',
      event,
    }));
    const allActivities = [...practiceSessionActivities, ...planActivities, ...syllabusActivities];
    const upcoming = allActivities
      .filter((activity) => activity.date >= todayKey)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.title.localeCompare(b.title, 'zh-CN') ||
          a.id.localeCompare(b.id),
      );
    return upcoming.slice(0, 4);
  }, [isResearchCourse, practiceSessions, recentPlans, syllabusEvents]);

  const removeStatusCalendarActivity = useCallback(
    async (activity: StatusCalendarActivity) => {
      if (!activeCourseId) return;

      if (activity.source === 'plan') {
        rememberDeletedPracticePlanId(localUserId, activeCourseId, activity.sourceId);
        deletePracticePlan(activity.sourceId, localUserId);
        setRecentPlans((current) => current.filter((plan) => plan.id !== activity.sourceId));
        return;
      }

      if (activity.source === 'practice_session') {
        const session = activity.session ?? loadPracticeSession(activity.sourceId);
        deletePracticeSession(activity.sourceId, localUserId);
        if (session?.planId) {
          rememberDeletedPracticePlanId(localUserId, activeCourseId, session.planId);
          deletePracticePlan(session.planId, localUserId);
          setRecentPlans((current) => current.filter((plan) => plan.id !== session.planId));
        }
        setPracticeSessions((current) =>
          current.filter((sessionItem) => sessionItem.id !== activity.sourceId),
        );
        if (practicePopupSessionId === activity.sourceId) setPracticePopupSessionId(null);
        return;
      }

      const event = syllabusEvents.find((candidate) => candidate.id === activity.sourceId);
      if (!event) return;
      try {
        await deleteCalendarEvent(event, {
          idempotencyKey: makeLearningCalendarIdempotencyKey(
            'course-calendar-activity-delete',
            `${activeCourseId}-${event.id}-${event.version}`,
          ),
        });
        if (syllabusDraftEvents.some((candidate) => candidate.id === activity.sourceId)) {
          setSyllabusDraftEvents((current) =>
            current.filter((candidate) => candidate.id !== activity.sourceId),
          );
        }
      } catch (deleteError) {
        toast.error(
          deleteError instanceof Error ? deleteError.message : '日历活动删除失败，请稍后重试。',
        );
      }
    },
    [
      activeCourseId,
      deleteCalendarEvent,
      localUserId,
      practicePopupSessionId,
      syllabusDraftEvents,
      syllabusEvents,
      setPracticePopupSessionId,
      setPracticeSessions,
      setRecentPlans,
      setSyllabusDraftEvents,
    ],
  );

  const startStatusCalendarActivity = useCallback(
    async (activity: StatusCalendarActivity) => {
      if (sending) return;
      const activityStoreKey = activeMessageStoreKeyRef.current;
      if (!activityStoreKey) return;
      if (activity.source === 'plan') {
        const plan = recentPlans.find((item) => item.id === activity.sourceId);
        if (plan) {
          openPracticePlan(plan);
        } else {
          toast.error('没有找到这组练习计划。');
        }
        return;
      }
      if (activity.source === 'practice_session') {
        openPracticeSession(activity.sourceId);
        return;
      }

      const event = syllabusEvents.find((item) => item.id === activity.sourceId);
      if (!event) {
        toast.error('没有找到这个日历活动。');
        return;
      }

      setRightRailCollapsed(false);
      setRightRailView('calendar');
      setCalendarReferenceDate(new Date(`${event.date}T12:00:00`));
      const activeArtifact = activeActivityArtifactFromEvent({
        event,
        course: activeCourse,
      });
      const messageId = makeClientId('assistant-calendar-activity-start');
      if (!activeCourse) {
        setMessages((current) => [
          ...current,
          {
            id: messageId,
            role: 'assistant',
            text: buildCalendarActivityStartText({
              event,
              course: activeCourse,
              isResearchCourse,
            }),
            createdAt: Date.now(),
            artifacts: [activeArtifact],
          },
        ]);
        return;
      }

      const activityQuestion = [
        `开始日历活动：${event.title}`,
        `日期：${event.date}`,
        `类型：${scheduleEventLabel(event.kind, isResearchCourse)}`,
        event.durationMinutes ? `预计时长：${event.durationMinutes} 分钟` : '',
        event.rawText ? `来源内容：${event.rawText}` : '',
        '请直接带我执行这个活动；需要课程资料、真实题库或日历信息时使用对应工具。',
      ]
        .filter(Boolean)
        .join('\n');
      setSending(true);
      try {
        const answererConversation = learnMessagesForCourseAnswerer(messages);
        const historicalMessageIds = new Set(answererConversation.map((item) => item.id));
        const result = await askCourseOrchestrator({
          courseId: activeCourse.id,
          courseName: activeCourse.name,
          question: activityQuestion,
          conversation: answererConversation,
          orchestratorAvatarUrl: activeCourse.avatarUrl,
          userProfile: { nickname: userName },
          surface: 'student-course-chat',
          teachingMode: chatTeachingMode,
          responseStrength: chatResponseStrength,
        });
        if (activeMessageStoreKeyRef.current !== activityStoreKey) return;
        const answer = streamedCourseAnswerFromMessages(result.messages, historicalMessageIds);
        const text = answer?.text.trim() || '';
        if (!text && !answer?.learningActions?.length) {
          throw new Error('Agent 没有返回可展示的活动执行内容。');
        }
        setMessages((current) => [
          ...current,
          {
            id: messageId,
            role: 'assistant',
            text,
            createdAt: Date.now(),
            learningActions: answer?.learningActions,
            artifacts: [activeArtifact],
            publicTrace: answer?.publicTrace,
            contextCompression: answer?.contextCompression,
          },
        ]);
        refreshLearnerSnapshot();
      } catch (error) {
        if (activeMessageStoreKeyRef.current !== activityStoreKey) return;
        const message = error instanceof Error ? error.message : '活动执行失败';
        setMessages((current) => [
          ...current,
          {
            id: messageId,
            role: 'assistant',
            text: `${message}。我没有使用本地活动兜底，请稍后重试或换一个模型。`,
            createdAt: Date.now(),
            artifacts: [activeArtifact],
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [
      activeCourse,
      chatResponseStrength,
      chatTeachingMode,
      isResearchCourse,
      messages,
      openPracticePlan,
      openPracticeSession,
      recentPlans,
      refreshLearnerSnapshot,
      setMessages,
      setCalendarReferenceDate,
      setRightRailCollapsed,
      setRightRailView,
      sending,
      syllabusEvents,
      userName,
      activeMessageStoreKeyRef,
      setSending,
    ],
  );

  return {
    calendarDays,
    calendarMonthLabel,
    statusCalendarActivities,
    removeStatusCalendarActivity,
    startStatusCalendarActivity,
  };
}
