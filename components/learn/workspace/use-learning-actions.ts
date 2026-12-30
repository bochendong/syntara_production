import { useCallback, useEffect, useRef, type SetStateAction, type Dispatch } from 'react';
import { createLearnActionExecutionResult } from '@/features/learn-core/client-actions';
import {
  applyLearningCalendarDelete,
  applyLearningCalendarUpdate,
  learningActionCalendarEvents,
} from '@/features/learn-core/client-calendar-actions';
import type { MiniLectureDeck } from '@/features/learn-core/client-mini-lecture';
import {
  makeLearningCalendarIdempotencyKey,
  searchLearningCalendarEvents,
  type LearningCalendarEventPatch,
  type RemoteLearningCalendarEvent,
} from '@/features/learning-calendar/client/calendar-api';
import type { ProviderId } from '@/lib/ai/providers';
import { applyConfirmedMemoryToLearnerCourseState } from '@/lib/learning/confirmed-memory-shadow-state';
import {
  loadLearnerCourseState,
  saveLearnerCourseState,
  summarizeLearnerCourseState,
  type LearnerCourseSnapshot,
} from '@/lib/learning/course-learner-state';
import { toast } from '@/lib/notifications/client-toast';
import type { LearningAction } from '@/lib/types/chat';
import { backendJson } from '@/lib/utils/backend-api';
import type { CourseRecord } from '@/lib/utils/database';
import { saveRemoteLearnerCourseState } from '@/lib/utils/learner-course-api';
import { writeMemoryWithActivity } from '@/lib/utils/memory-write-api';
import type { CourseProblemClientSummary } from '@/lib/utils/notebook-problem-api';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { calendarEventPatch, type StatusCalendarActivity } from './calendar';
import { makeClientId } from './client-id';
import { CONFIRMABLE_COURSE_CHAT_ACTIONS } from './learning-action-cards';
import {
  actionPayload,
  actionSummary,
  memoryActionConcept,
  memoryActionStructuredText,
  memoryActionTitle,
  memoryActionType,
  memoryCorrectionMode,
  memoryWriteCandidateFromLearningAction,
  payloadString,
} from './memory-actions';
import type { ConversationState } from './use-conversation-state';
import type { Syllabus } from './use-syllabus';
import type { LearnRightRailView } from './workspace-rail';

type LearningActionsOptions = {
  activeCourseId: string | null;
  activeSessionId: string;
  conversation: Pick<
    ConversationState,
    'setMessages' | 'activeMessageStoreKeyRef' | 'localConversationReadyKey' | 'messages'
  >;
  activeCourse: CourseRecord | null;
  calendarReferenceDate: Date;
  syllabus: Pick<
    Syllabus,
    | 'mergeLoadedCalendarEvents'
    | 'setSyllabusImportMessage'
    | 'createCalendarEvents'
    | 'reloadCalendarEvents'
    | 'updateCalendarEvent'
    | 'deleteCalendarEvent'
  >;
  setRightRailCollapsed: Dispatch<SetStateAction<boolean>>;
  setRightRailView: Dispatch<SetStateAction<LearnRightRailView>>;
  setCalendarDialogOpen: Dispatch<SetStateAction<boolean>>;
  setCalendarReferenceDate: Dispatch<SetStateAction<Date>>;
  statusCalendarActivities: StatusCalendarActivity[];
  startStatusCalendarActivity: (activity: StatusCalendarActivity) => Promise<void>;
  providerId: ProviderId;
  modelId: string;
  generateMiniLectureForMessage: (messageId: string) => Promise<MiniLectureDeck | undefined>;
  localUserId: string;
  setSnapshot: Dispatch<SetStateAction<LearnerCourseSnapshot | null>>;
  notebooks: StageListItem[];
  problems: CourseProblemClientSummary[];
};

export function useLearningActions({
  activeCourseId,
  activeSessionId,
  conversation,
  activeCourse,
  calendarReferenceDate,
  syllabus,
  setRightRailCollapsed,
  setRightRailView,
  setCalendarDialogOpen,
  setCalendarReferenceDate,
  statusCalendarActivities,
  startStatusCalendarActivity,
  providerId,
  modelId,
  generateMiniLectureForMessage,
  localUserId,
  setSnapshot,
  notebooks,
  problems,
}: LearningActionsOptions) {
  const { setMessages, activeMessageStoreKeyRef, localConversationReadyKey, messages } =
    conversation;
  const {
    mergeLoadedCalendarEvents,
    setSyllabusImportMessage,
    createCalendarEvents,
    reloadCalendarEvents,
    updateCalendarEvent,
    deleteCalendarEvent,
  } = syllabus;
  const learningActionExecutionIdsRef = useRef(new Set<string>());

  const actionResult = useCallback(
    (
      action: LearningAction,
      args: Omit<
        Parameters<typeof createLearnActionExecutionResult>[1],
        'courseId' | 'conversationId'
      >,
    ) =>
      createLearnActionExecutionResult(action, {
        ...args,
        courseId: activeCourseId || undefined,
        conversationId: activeSessionId,
      }),
    [activeCourseId, activeSessionId],
  );

  const markLearningActionStatus = useCallback(
    (
      actionId: string,
      status: NonNullable<LearningAction['status']>,
      result?: NonNullable<LearningAction['result']>,
    ) => {
      setMessages((current) =>
        current.map((message) =>
          message.learningActions?.some((action) => action.id === actionId)
            ? {
                ...message,
                learningActions: message.learningActions.map((action) =>
                  action.id === actionId
                    ? {
                        ...action,
                        status,
                        result:
                          result ||
                          (status === 'completed' || status === 'failed' || status === 'cancelled'
                            ? actionResult(action, {
                                status,
                                input: {
                                  payload: action.payload || {},
                                },
                              })
                            : action.result),
                      }
                    : action,
                ),
              }
            : message,
        ),
      );
    },
    [actionResult, setMessages],
  );

  const handleLearningActionConfirm = useCallback(
    async (action: LearningAction) => {
      const actionStoreKey = activeMessageStoreKeyRef.current;
      if (!actionStoreKey) return;
      if (localConversationReadyKey !== actionStoreKey) {
        toast.info('会话仍在本地恢复，请稍后再执行学习操作。');
        return;
      }
      if (!CONFIRMABLE_COURSE_CHAT_ACTIONS.has(action.kind)) {
        markLearningActionStatus(action.id, 'cancelled');
        toast.info('这类旧学习操作已停用；当前聊天只允许确认日历变更。');
        return;
      }
      const actionStillBelongsToVisibleSession = () =>
        activeMessageStoreKeyRef.current === actionStoreKey;
      if (!activeCourseId || !activeCourse) {
        markLearningActionStatus(action.id, 'failed');
        toast.error('当前没有可写入的课程。');
        return;
      }
      const executionKey = `${actionStoreKey}:${action.id}`;
      if (learningActionExecutionIdsRef.current.has(executionKey)) {
        toast.info('这个学习操作正在执行。');
        return;
      }
      learningActionExecutionIdsRef.current.add(executionKey);
      markLearningActionStatus(action.id, 'confirmed');

      try {
        if (action.kind === 'calendar.search') {
          const query = payloadString(action.payload?.query) || actionSummary(action);
          const searchResult = await searchLearningCalendarEvents({
            courseId: activeCourseId,
            query,
            referenceDate: calendarReferenceDate,
          });
          if (!actionStillBelongsToVisibleSession()) return;
          mergeLoadedCalendarEvents(searchResult.events);
          setRightRailCollapsed(false);
          setRightRailView('calendar');
          setCalendarDialogOpen(true);
          if (searchResult.events[0]) {
            setCalendarReferenceDate(new Date(`${searchResult.events[0].date}T12:00:00`));
          }
          setSyllabusImportMessage(
            searchResult.events.length
              ? `日历查询「${query}」命中 ${searchResult.events.length} 项。`
              : `日历查询「${query}」没有命中事项。`,
          );
          markLearningActionStatus(
            action.id,
            'completed',
            actionResult(action, {
              status: 'completed',
              summary: `已查询远端学习日历，命中 ${searchResult.events.length} 项。`,
              input: { query },
              output: {
                openedView: 'calendar',
                matchedCount: searchResult.events.length,
                scannedCount: searchResult.scannedCount,
                eventIds: searchResult.events.map((event) => event.id),
                truncated: searchResult.truncated,
              },
            }),
          );
          return;
        }

        if (action.kind === 'calendar.start_recent') {
          const payload = actionPayload(action);
          const activityId = payloadString(payload.activityId);
          const activity =
            statusCalendarActivities.find(
              (item) => item.id === activityId || item.sourceId === activityId,
            ) || statusCalendarActivities[0];
          if (!activity) {
            setMessages((current) => [
              ...current,
              {
                id: makeClientId('assistant-calendar-no-activity'),
                role: 'assistant',
                text: '现在没有可开始的课程日历活动。你可以先生成一个活动计划，或手动添加今天的学习安排。',
                createdAt: Date.now(),
              },
            ]);
            markLearningActionStatus(
              action.id,
              'failed',
              actionResult(action, {
                status: 'failed',
                summary: '没有可开始的课程日历活动。',
                input: { payload: action.payload || {} },
                error: 'No recent calendar activity was available.',
              }),
            );
            return;
          }
          await startStatusCalendarActivity(activity);
          if (!actionStillBelongsToVisibleSession()) return;
          markLearningActionStatus(
            action.id,
            'completed',
            actionResult(action, {
              status: 'completed',
              summary: `已开始学习活动：${activity.title}`,
              input: { payload: action.payload || {} },
              output: {
                activityId: activity.id,
                sourceId: activity.sourceId,
                title: activity.title,
              },
            }),
          );
          return;
        }

        if (action.kind === 'memory.search') {
          const query = payloadString(action.payload?.query) || actionSummary(action);
          const data = await backendJson<{
            answer?: string;
            counts?: Record<string, number>;
          }>('/api/memory/search', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(providerId === 'openai' && modelId ? { 'x-model': `openai:${modelId}` } : {}),
            },
            body: JSON.stringify({
              targetType: 'course',
              targetId: activeCourseId,
              query,
              conversationId: activeSessionId,
            }),
          });
          if (!actionStillBelongsToVisibleSession()) return;
          setMessages((current) => [
            ...current,
            {
              id: makeClientId('assistant-memory-search'),
              role: 'assistant',
              text:
                data.answer ||
                `我查了这门课的学习记忆，但没有找到足够明确的记录来回答「${query}」。`,
              createdAt: Date.now(),
            },
          ]);
          markLearningActionStatus(
            action.id,
            'completed',
            actionResult(action, {
              status: 'completed',
              summary: `已查询学习记忆：${query}`,
              input: { query },
              output: { counts: data.counts || {}, hasAnswer: Boolean(data.answer) },
            }),
          );
          return;
        }

        if (action.kind === 'calendar.propose_add') {
          const events = learningActionCalendarEvents(action).map((event, index) => {
            const clientEventId = `learning-action-${action.id}-${index}`.slice(0, 200);
            return {
              ...event,
              id: clientEventId,
              clientEventId,
              courseId: activeCourseId,
            };
          });
          const createdEvents = await createCalendarEvents(events, {
            idempotencyKey: makeLearningCalendarIdempotencyKey(
              'ai-calendar-add',
              `${activeCourseId}-${action.id}`,
            ),
          });
          if (!actionStillBelongsToVisibleSession()) return;
          setSyllabusImportMessage(`已同步 ${createdEvents.length} 个 AI 学习日程。`);
          setRightRailCollapsed(false);
          setRightRailView('calendar');
          setCalendarReferenceDate(new Date(`${createdEvents[0].date}T12:00:00`));
          markLearningActionStatus(
            action.id,
            'completed',
            actionResult(action, {
              status: 'completed',
              summary: `已加入 ${createdEvents.length} 个学习日历事项。`,
              input: { payload: action.payload || {} },
              output: {
                eventIds: createdEvents.map((event) => event.id),
                eventCount: createdEvents.length,
              },
            }),
          );
          toast.success('已加入学习日历。');
          return;
        }

        if (action.kind === 'calendar.propose_update') {
          const currentEvents = await reloadCalendarEvents();
          if (!actionStillBelongsToVisibleSession()) return;
          const updateResult = applyLearningCalendarUpdate({ events: currentEvents, action });
          if (!updateResult) {
            setRightRailCollapsed(false);
            setRightRailView('calendar');
            setCalendarDialogOpen(true);
            markLearningActionStatus(
              action.id,
              'failed',
              actionResult(action, {
                status: 'failed',
                summary: '日历修改没有命中唯一事项。',
                input: { payload: action.payload || {} },
                error: 'Calendar update target was ambiguous.',
              }),
            );
            toast.error('这个日历修改没有命中唯一事项，请在日历里选择后再改。');
            return;
          }
          const currentById = new Map(currentEvents.map((event) => [event.id, event]));
          const changedEvents = updateResult.events
            .map((event) => {
              const previous = currentById.get(event.id);
              if (!previous) return null;
              const patch = calendarEventPatch(previous, event);
              return Object.keys(patch).length ? { previous, patch } : null;
            })
            .filter(
              (
                item,
              ): item is {
                previous: RemoteLearningCalendarEvent;
                patch: LearningCalendarEventPatch;
              } => Boolean(item),
            );
          if (!changedEvents.length) {
            throw new Error('日历事项已经是目标状态，没有可提交的远端修改。');
          }
          const updatedEvents: RemoteLearningCalendarEvent[] = [];
          for (const item of changedEvents) {
            updatedEvents.push(
              await updateCalendarEvent(item.previous, item.patch, {
                idempotencyKey: makeLearningCalendarIdempotencyKey(
                  'ai-calendar-update',
                  `${activeCourseId}-${action.id}-${item.previous.id}-${item.previous.version}`,
                ),
              }),
            );
          }
          if (!actionStillBelongsToVisibleSession()) return;
          const focusEvent =
            updatedEvents.find((event) => event.id === updateResult.updated.id) || updatedEvents[0];
          setSyllabusImportMessage('Agent 建议的日历调整已同步，请在学习日历中检查。');
          setRightRailCollapsed(false);
          setRightRailView('calendar');
          setCalendarReferenceDate(new Date(`${focusEvent.date}T12:00:00`));
          markLearningActionStatus(
            action.id,
            'completed',
            actionResult(action, {
              status: 'completed',
              summary: `已调整 ${updatedEvents.length} 个日历事项。`,
              input: { payload: action.payload || {} },
              output: {
                eventId: focusEvent.id,
                eventIds: updatedEvents.map((event) => event.id),
                title: focusEvent.title,
                date: focusEvent.date,
              },
            }),
          );
          toast.success('日历调整已记录。');
          return;
        }

        if (action.kind === 'calendar.propose_delete') {
          const currentEvents = await reloadCalendarEvents();
          if (!actionStillBelongsToVisibleSession()) return;
          const deleteResult = applyLearningCalendarDelete({ events: currentEvents, action });
          if (!deleteResult) {
            setRightRailCollapsed(false);
            setRightRailView('calendar');
            setCalendarDialogOpen(true);
            markLearningActionStatus(
              action.id,
              'failed',
              actionResult(action, {
                status: 'failed',
                summary: '日历删除没有命中唯一事项。',
                input: { payload: action.payload || {} },
                error: 'Calendar delete target was ambiguous.',
              }),
            );
            toast.error('这个删除操作没有命中唯一事项，请在日历里手动确认。');
            return;
          }
          for (const event of deleteResult.deletedEvents) {
            const remoteEvent = currentEvents.find((candidate) => candidate.id === event.id);
            if (!remoteEvent) throw new Error(`找不到待删除的远端日历事项：${event.id}`);
            await deleteCalendarEvent(remoteEvent, {
              idempotencyKey: makeLearningCalendarIdempotencyKey(
                'ai-calendar-delete',
                `${activeCourseId}-${action.id}-${remoteEvent.id}-${remoteEvent.version}`,
              ),
            });
          }
          if (!actionStillBelongsToVisibleSession()) return;
          setRightRailCollapsed(false);
          setRightRailView('calendar');
          const deletedCount = deleteResult.deletedEvents.length;
          markLearningActionStatus(
            action.id,
            'completed',
            actionResult(action, {
              status: 'completed',
              summary: `已删除 ${deletedCount} 个日历事项。`,
              input: { payload: action.payload || {} },
              output: {
                eventId: deleteResult.deleted.id,
                eventIds: deleteResult.deletedEvents.map((event) => event.id),
              },
            }),
          );
          toast.success(`已删除 ${deletedCount} 个日历事项。`);
          return;
        }

        if (action.kind === 'classroom.propose_temporary_explanation') {
          const origin = messages.find((message) =>
            message.learningActions?.some((item) => item.id === action.id),
          );
          if (!origin) throw new Error('找不到这张确认卡对应的原回答，请重新发起。');
          const deck = await generateMiniLectureForMessage(origin.id);
          if (!actionStillBelongsToVisibleSession()) return;
          markLearningActionStatus(
            action.id,
            deck ? 'completed' : 'failed',
            actionResult(action, {
              status: deck ? 'completed' : 'failed',
              summary: deck ? '课堂讲解已生成，可以开始学习。' : '课堂讲解未完成，请重试。',
              output: deck ? { lectureId: deck.id, messageId: origin.id } : {},
            }),
          );
          return;
        }

        if (action.kind === 'memory.propose_write') {
          const summary = actionSummary(action);
          const structuredMemoryText = memoryActionStructuredText(action, summary);
          const timestamp = Date.now();
          const memoryType = memoryActionType(action);
          const currentState = loadLearnerCourseState({
            userId: localUserId,
            courseId: activeCourseId,
          });
          const concept = memoryActionConcept(action, summary);
          const shadowUpdate = applyConfirmedMemoryToLearnerCourseState({
            state: currentState,
            memoryType,
            concept,
            title: memoryActionTitle(action),
            evidence: structuredMemoryText,
            timestamp,
            makeId: makeClientId,
            correctionMode:
              memoryType === 'correction' ? memoryCorrectionMode(action, summary) : undefined,
          });

          let durableMemoryId: string | undefined;
          try {
            const writeResponse = await writeMemoryWithActivity({
              candidate: memoryWriteCandidateFromLearningAction({
                action,
                courseId: activeCourseId,
                conversationId: activeSessionId,
                summary: structuredMemoryText,
              }),
            });
            const writeResult = writeResponse.results[0];
            if (
              !writeResult?.executed ||
              writeResult.action !== 'write_study_memory' ||
              !writeResult.memory?.id
            ) {
              throw new Error(
                writeResult?.error || writeResult?.reason || '长期记忆没有完成写入。',
              );
            }
            durableMemoryId = writeResult.memory.id;
          } catch (error) {
            if (!actionStillBelongsToVisibleSession()) return;
            const errorMessage = error instanceof Error ? error.message : '未知错误';
            markLearningActionStatus(
              action.id,
              'failed',
              actionResult(action, {
                status: 'failed',
                summary: `长期学习记忆未写入：${concept}`,
                input: { payload: action.payload || {} },
                output: {
                  concept,
                  memoryType,
                  shadowStateUpdated: false,
                  durableMemorySynced: false,
                },
                error: errorMessage,
              }),
            );
            toast.error(`长期学习记忆未写入：${errorMessage}`);
            return;
          }
          if (!actionStillBelongsToVisibleSession()) return;

          const nextState = shadowUpdate.changed
            ? saveLearnerCourseState(shadowUpdate.state)
            : shadowUpdate.state;
          if (shadowUpdate.changed) {
            setSnapshot(
              summarizeLearnerCourseState({
                state: nextState,
                notebooks,
                problems,
              }),
            );
          }
          const shadowStateNeedsSync = shadowUpdate.change !== 'none';
          const completionResult = (remoteShadowStateSynced: boolean | 'pending') =>
            actionResult(action, {
              status: 'completed',
              summary: `已更新学习记忆：${concept}`,
              input: { payload: action.payload || {} },
              output: {
                concept,
                memoryType,
                shadowChange: shadowUpdate.change,
                shadowStateUpdated: shadowUpdate.changed,
                remoteShadowStateSynced,
                durableMemorySynced: true,
                durableMemoryId,
                weakPointId: shadowUpdate.weakPointId,
                conceptMastery: shadowUpdate.conceptMastery,
              },
            });

          // The canonical StudyMemory write is the success boundary. The
          // learner-state fact is a derived shadow projection and must not keep
          // the confirmation action spinning or turn a successful memory write
          // into a false failure.
          const shadowSyncPromise = shadowStateNeedsSync
            ? saveRemoteLearnerCourseState(nextState)
            : Promise.resolve(true);
          markLearningActionStatus(
            action.id,
            'completed',
            completionResult(shadowStateNeedsSync ? 'pending' : true),
          );
          toast.success('已更新学习记忆。');

          if (shadowStateNeedsSync) {
            void shadowSyncPromise.then((remoteShadowStateSynced) => {
              if (!actionStillBelongsToVisibleSession()) return;
              markLearningActionStatus(
                action.id,
                'completed',
                completionResult(remoteShadowStateSynced),
              );
              if (!remoteShadowStateSynced) {
                toast.warning('长期记忆已保存；学习状态镜像暂未同步，不影响本次记忆。');
              }
            });
          }
          return;
        }
      } catch (error) {
        if (!actionStillBelongsToVisibleSession()) return;
        markLearningActionStatus(
          action.id,
          'failed',
          actionResult(action, {
            status: 'failed',
            summary: '学习动作执行失败。',
            input: { payload: action.payload || {} },
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        toast.error(error instanceof Error ? error.message : '学习动作执行失败。');
      } finally {
        learningActionExecutionIdsRef.current.delete(executionKey);
      }
    },
    [
      generateMiniLectureForMessage,
      messages,
      activeCourse,
      activeCourseId,
      activeSessionId,
      actionResult,
      calendarReferenceDate,
      createCalendarEvents,
      deleteCalendarEvent,
      localUserId,
      markLearningActionStatus,
      mergeLoadedCalendarEvents,
      setMessages,
      modelId,
      notebooks,
      problems,
      providerId,
      reloadCalendarEvents,
      localConversationReadyKey,
      startStatusCalendarActivity,
      statusCalendarActivities,
      updateCalendarEvent,
      activeMessageStoreKeyRef,
      setCalendarDialogOpen,
      setCalendarReferenceDate,
      setRightRailCollapsed,
      setRightRailView,
      setSnapshot,
      setSyllabusImportMessage,
    ],
  );

  const handleLearningActionCancel = useCallback(
    (action: LearningAction) => {
      if (!action?.id) return;
      const actionStoreKey = activeMessageStoreKeyRef.current;
      if (!actionStoreKey || localConversationReadyKey !== actionStoreKey) {
        toast.info('会话仍在本地恢复，请稍后再操作。');
        return;
      }
      markLearningActionStatus(action.id, 'cancelled');
      toast.info('已取消这个学习操作。');
    },
    [localConversationReadyKey, markLearningActionStatus, activeMessageStoreKeyRef],
  );

  useEffect(() => {
    const handleLearningActionEvent = (event: Event) => {
      const action = (event as CustomEvent<LearningAction>).detail;
      if (!action?.id || !action.kind) return;
      handleLearningActionConfirm(action);
    };
    const handleLearningActionCancelEvent = (event: Event) => {
      const action = (event as CustomEvent<LearningAction>).detail;
      if (!action?.id || !action.kind) return;
      handleLearningActionCancel(action);
    };
    window.addEventListener('syntara:learning-action-confirm', handleLearningActionEvent);
    window.addEventListener('syntara:learning-action-cancel', handleLearningActionCancelEvent);
    return () => {
      window.removeEventListener('syntara:learning-action-confirm', handleLearningActionEvent);
      window.removeEventListener('syntara:learning-action-cancel', handleLearningActionCancelEvent);
    };
  }, [handleLearningActionCancel, handleLearningActionConfirm]);
  return {
    handleLearningActionConfirm,
    handleLearningActionCancel,
    markLearningActionStatus,
    actionResult,
  };
}
