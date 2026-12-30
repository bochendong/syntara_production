import { useCallback, type SetStateAction, type Dispatch, type RefObject } from 'react';
import {
  createLearnProgressRequest,
  type LearnPendingCourseAction as PendingCourseAction,
} from '@/features/learn-core/client-progress';
import type { RemoteLearningCalendarEvent } from '@/features/learning-calendar/client/calendar-api';
import type { ChatResponseStrength } from '@/lib/ai/chat-response-strength';
import { askCourseOrchestrator } from '@/lib/chat/ask-course-orchestrator';
import {
  previewLearnerProgressCheckpoint,
  savePracticePlan,
  seedLearnerCourseStateFromCourse,
  setLearnerPlanningScope,
  setLearnerProgressCheckpoint,
  summarizeLearnerCourseState,
  type LearnerCourseSnapshot,
  type LearnerCourseState,
  type PracticePlan,
  type PracticePlanMode,
} from '@/lib/learning/course-learner-state';
import { toast } from '@/lib/notifications/client-toast';
import type { CourseChatTeachingMode, LearnArtifact } from '@/lib/types/chat';
import type { CourseRecord } from '@/lib/utils/database';
import {
  saveRemoteLearnerCourseState,
  saveRemotePracticePlan,
} from '@/lib/utils/learner-course-api';
import type { CourseProblemClientSummary } from '@/lib/utils/notebook-problem-api';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { syllabusPlanningEvents } from './calendar';
import { learnMessagesForCourseAnswerer, streamedCourseAnswerFromMessages } from './chat-response';
import { makeClientId } from './client-id';
import {
  failedResourceLoadState,
  settledResourceLoadState,
  type ResourceLoadState,
} from './course-resources';
import {
  progressCheckpointForSelection,
  progressLabelForSelection,
  progressSelectionFromSnapshot,
} from './learning-progress';
import {
  mergePlans,
  planIntro,
  practicePlanCalendarDraftItems,
  practicePlanFromTeachingReviewDecision,
  requestTeachingReviewPlan,
} from './practice-plans';
import type { ConversationState } from './use-conversation-state';
import type { Practice } from './use-practice';

type CourseProgressOptions = {
  activeCourse: CourseRecord | null;
  userId: string;
  notebooks: StageListItem[];
  problems: CourseProblemClientSummary[];
  setSnapshot: Dispatch<SetStateAction<LearnerCourseSnapshot | null>>;
  setProgressSelection: Dispatch<SetStateAction<string>>;
  progressSavePromiseRef: RefObject<{ courseId: string; promise: Promise<boolean> } | null>;
  activeCourseIdRef: RefObject<string | null>;
  setError: Dispatch<SetStateAction<string | null>>;
  conversation: Pick<
    ConversationState,
    | 'setMessages'
    | 'activeMessageStoreKeyRef'
    | 'setSending'
    | 'messages'
    | 'localConversationReadyKey'
  >;
  practice: Pick<Practice, 'setRecentPlans' | 'refreshLearnerSnapshot' | 'openPracticePlan'>;
  syllabusEvents: RemoteLearningCalendarEvent[];
  activeSessionId: string;
  problemsLoadState: ResourceLoadState;
  ensureProblemsLoaded: () => Promise<CourseProblemClientSummary[]>;
  userName: string;
  chatTeachingMode: CourseChatTeachingMode;
  chatResponseStrength: ChatResponseStrength;
};

export function useCourseProgress({
  activeCourse,
  userId,
  notebooks,
  problems,
  setSnapshot,
  setProgressSelection,
  progressSavePromiseRef,
  activeCourseIdRef,
  setError,
  conversation,
  practice,
  syllabusEvents,
  activeSessionId,
  problemsLoadState,
  ensureProblemsLoaded,
  userName,
  chatTeachingMode,
  chatResponseStrength,
}: CourseProgressOptions) {
  const { setMessages, activeMessageStoreKeyRef, setSending, messages, localConversationReadyKey } =
    conversation;
  const { setRecentPlans, refreshLearnerSnapshot, openPracticePlan } = practice;
  const updateLearningPosition = useCallback(
    (selection: string) => {
      if (!activeCourse || !selection) return null;
      const localUserId = userId || 'anonymous';
      const checkpoint = progressCheckpointForSelection(selection);
      if (!checkpoint) return null;
      const nextState = setLearnerProgressCheckpoint({
        userId: localUserId,
        courseId: activeCourse.id,
        notebooks,
        kind: checkpoint.kind,
        notebookId: checkpoint.notebookId,
      });
      const nextSnapshot = summarizeLearnerCourseState({ state: nextState, notebooks, problems });
      const label = progressLabelForSelection(selection, notebooks);
      setSnapshot(nextSnapshot);
      setProgressSelection(progressSelectionFromSnapshot(nextSnapshot));
      const savePromise = saveRemoteLearnerCourseState(nextState);
      progressSavePromiseRef.current = { courseId: activeCourse.id, promise: savePromise };
      void savePromise.then((saved) => {
        if (!saved && activeCourseIdRef.current === activeCourse.id) {
          setError('学习进度已保存在当前浏览器，但同步到账号失败；发送问题前请重试。');
        }
      });
      return { state: nextState, snapshot: nextSnapshot, label };
    },
    [
      activeCourse,
      notebooks,
      problems,
      userId,
      activeCourseIdRef,
      progressSavePromiseRef,
      setError,
      setProgressSelection,
      setSnapshot,
    ],
  );

  const confirmPlanningScope = useCallback(
    (selection: string, action: PendingCourseAction | undefined) => {
      if (!activeCourse || !selection || !action) return null;
      const checkpoint = progressCheckpointForSelection(selection);
      if (!checkpoint) return null;
      const localUserId = userId || 'anonymous';
      const seededState = seedLearnerCourseStateFromCourse({
        userId: localUserId,
        course: activeCourse,
        notebooks,
        problems,
      });
      const savedState = setLearnerPlanningScope({
        userId: localUserId,
        courseId: activeCourse.id,
        notebooks,
        kind: checkpoint.kind,
        notebookId: checkpoint.notebookId,
        purpose: action.kind,
        prompt: action.prompt,
      });
      const scopedState = previewLearnerProgressCheckpoint({
        state: savedState,
        notebooks,
        kind: checkpoint.kind,
        notebookId: checkpoint.notebookId,
      });
      const nextSnapshot = summarizeLearnerCourseState({
        state: seededState,
        notebooks,
        problems,
      });
      const scopedSnapshot = summarizeLearnerCourseState({
        state: scopedState,
        notebooks,
        problems,
      });
      const label = progressLabelForSelection(selection, notebooks);
      setSnapshot(nextSnapshot);
      setProgressSelection(progressSelectionFromSnapshot(nextSnapshot));
      void saveRemoteLearnerCourseState(savedState).then((saved) => {
        if (!saved && activeCourseIdRef.current === activeCourse.id) {
          setError('计划范围已保存在当前浏览器，但同步到账号失败；请重试。');
        }
      });
      return { state: scopedState, snapshot: scopedSnapshot, label };
    },
    [
      activeCourse,
      notebooks,
      problems,
      userId,
      activeCourseIdRef,
      setError,
      setProgressSelection,
      setSnapshot,
    ],
  );

  const updateMessageProgressProposal = useCallback(
    (messageId: string, selection: string) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId && message.progressProposal
            ? {
                ...message,
                progressProposal: {
                  ...message.progressProposal,
                  selection,
                  label: progressLabelForSelection(selection, notebooks),
                },
              }
            : message,
        ),
      );
    },
    [notebooks, setMessages],
  );

  const dismissMessageProgressProposal = useCallback(
    (messageId: string) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId && message.progressProposal
            ? {
                ...message,
                text: '好的，我先不更新学习进度。你也可以随时点“更新学习进度”手动调整。',
                progressProposal: undefined,
                pendingAction: undefined,
              }
            : message,
        ),
      );
    },
    [setMessages],
  );

  const addAssistantPlan = useCallback(
    (plan: PracticePlan, textOverride?: string, extraArtifacts: LearnArtifact[] = []) => {
      const savedPlan = savePracticePlan(plan);
      const calendarDraftItems = practicePlanCalendarDraftItems(savedPlan);
      const artifacts: LearnArtifact[] = [
        ...(calendarDraftItems.length
          ? [
              {
                kind: 'calendar_draft' as const,
                id: makeClientId('calendar-draft'),
                title: `${savedPlan.title} 日历草稿`,
                items: calendarDraftItems,
                sourceArtifactId: savedPlan.id,
              },
            ]
          : []),
        ...extraArtifacts,
      ];
      void saveRemotePracticePlan(savedPlan);
      setRecentPlans((current) => mergePlans([savedPlan], current).slice(0, 4));
      setMessages((current) => [
        ...current,
        {
          id: makeClientId('assistant-plan'),
          role: 'assistant',
          text: textOverride || planIntro(savedPlan),
          createdAt: Date.now(),
          plan: savedPlan,
          artifacts,
        },
      ]);
      refreshLearnerSnapshot();
    },
    [refreshLearnerSnapshot, setMessages, setRecentPlans],
  );

  const buildEvidenceBasedPlan = useCallback(
    async (args: {
      mode: PracticePlanMode;
      prompt: string;
      targetCount?: number;
      stateOverride?: LearnerCourseState;
      snapshotOverride?: LearnerCourseSnapshot;
      allowUnconfirmedSchedule?: boolean;
    }) => {
      if (!activeCourse) return null;
      const localUserId = userId || 'anonymous';
      const planState =
        args.stateOverride ||
        seedLearnerCourseStateFromCourse({
          userId: localUserId,
          course: activeCourse,
          notebooks,
          problems,
        });
      const planSnapshot =
        args.snapshotOverride ||
        summarizeLearnerCourseState({
          state: planState,
          notebooks,
          problems,
        });
      if (
        !planSnapshot.progressKnown &&
        !(args.allowUnconfirmedSchedule && syllabusPlanningEvents(syllabusEvents).length > 0)
      ) {
        return null;
      }

      try {
        const response = await requestTeachingReviewPlan({
          courseId: activeCourse.id,
          prompt: args.prompt,
          conversationId: activeSessionId,
          syllabusEvents,
          mode: args.mode,
          questionCount: args.targetCount,
        });
        return practicePlanFromTeachingReviewDecision({
          response,
          userId: localUserId,
          course: activeCourse,
          mode: args.mode,
          prompt: args.prompt,
          state: planState,
          snapshot: planSnapshot,
          targetCount: args.targetCount,
        });
      } catch (error) {
        console.warn(
          '[learn] evidence-based review plan unavailable:',
          error instanceof Error ? error.message : error,
        );
        return null;
      }
    },
    [activeCourse, activeSessionId, notebooks, problems, syllabusEvents, userId],
  );

  const continuePendingAction = useCallback(
    async (
      action: PendingCourseAction | undefined,
      nextState: LearnerCourseState,
      nextSnapshot: LearnerCourseSnapshot,
    ) => {
      if (!action || !activeCourse) return;
      const pendingStoreKey = activeMessageStoreKeyRef.current;
      if (!pendingStoreKey) return;
      setSending(true);
      if (action.kind === 'practice_plan') {
        let pendingProblems = problems;
        let pendingProblemsState = problemsLoadState;
        try {
          pendingProblems = await ensureProblemsLoaded();
          pendingProblemsState = settledResourceLoadState({
            courseId: activeCourse.id,
            itemCount: pendingProblems.length,
          });
        } catch (resourceError) {
          pendingProblemsState = failedResourceLoadState({
            courseId: activeCourse.id,
            error: resourceError,
            usingCachedData: pendingProblems.length > 0,
          });
        }
        if (
          pendingProblemsState.status === 'idle' ||
          pendingProblemsState.status === 'loading' ||
          (pendingProblemsState.status === 'error' && pendingProblems.length === 0)
        ) {
          setMessages((current) => [
            ...current,
            {
              id: makeClientId('assistant-problem-resource-unresolved'),
              role: 'assistant',
              text: `题库状态尚未确认${pendingProblemsState.error ? `：${pendingProblemsState.error}` : ''}。资源加载完成前，我不会生成“无题库”结论。请先重试题库加载。`,
              createdAt: Date.now(),
            },
          ]);
          setSending(false);
          return;
        }
        try {
          const evidencePlan = await buildEvidenceBasedPlan({
            mode: action.mode,
            prompt: action.prompt,
            stateOverride: nextState,
            snapshotOverride: nextSnapshot,
          });
          if (activeMessageStoreKeyRef.current !== pendingStoreKey) return;
          if (evidencePlan) {
            addAssistantPlan(evidencePlan);
            return;
          }
          setMessages((current) => [
            ...current,
            {
              id: makeClientId('assistant-plan-empty'),
              role: 'assistant',
              text: '进度已经更新，但 Agent 没有返回可用的练习计划。我没有使用本地计划兜底，请重试一次或换一个模型。',
              createdAt: Date.now(),
            },
          ]);
        } finally {
          setSending(false);
        }
        return;
      }

      const messagePrefix =
        action.kind === 'preview_plan' ? 'assistant-preview-plan' : 'assistant-review-plan';

      try {
        const answererConversation = learnMessagesForCourseAnswerer(messages);
        const historicalMessageIds = new Set(answererConversation.map((item) => item.id));
        const result = await askCourseOrchestrator({
          courseId: activeCourse.id,
          courseName: activeCourse.name,
          question: action.prompt,
          conversation: answererConversation,
          orchestratorAvatarUrl: activeCourse.avatarUrl,
          userProfile: { nickname: userName },
          surface: 'student-course-chat',
          teachingMode: chatTeachingMode,
          responseStrength: chatResponseStrength,
        });
        if (activeMessageStoreKeyRef.current !== pendingStoreKey) return;
        const answer = streamedCourseAnswerFromMessages(result.messages, historicalMessageIds);
        const text = answer?.text.trim() || '';
        if (!text && !answer?.learningActions?.length) {
          throw new Error('Agent 没有返回可展示的计划草稿。');
        }
        setMessages((current) => [
          ...current,
          {
            id: makeClientId(messagePrefix),
            role: 'assistant',
            text,
            createdAt: Date.now(),
            learningActions: answer?.learningActions,
            publicTrace: answer?.publicTrace,
            contextCompression: answer?.contextCompression,
          },
        ]);
        refreshLearnerSnapshot();
      } catch (error) {
        if (activeMessageStoreKeyRef.current !== pendingStoreKey) return;
        const message = error instanceof Error ? error.message : 'Agent 没有完成计划草稿';
        setMessages((current) => [
          ...current,
          {
            id: makeClientId('assistant-course-agent-error'),
            role: 'assistant',
            text: `${message}。请稍后重试或换一个模型。`,
            createdAt: Date.now(),
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [
      activeCourse,
      addAssistantPlan,
      buildEvidenceBasedPlan,
      chatResponseStrength,
      chatTeachingMode,
      ensureProblemsLoaded,
      messages,
      problems,
      problemsLoadState,
      refreshLearnerSnapshot,
      setMessages,
      userName,
      activeMessageStoreKeyRef,
      setSending,
    ],
  );

  const confirmMessageProgressProposal = useCallback(
    (messageId: string, selection: string) => {
      const proposalStoreKey = activeMessageStoreKeyRef.current;
      if (!proposalStoreKey || localConversationReadyKey !== proposalStoreKey) {
        toast.info('会话仍在本地恢复，请稍后再确认进度。');
        return;
      }
      if (!selection) return;
      const message = messages.find((item) => item.id === messageId);
      const writeMode = message?.progressProposal?.writeMode ?? 'progress';
      const result =
        writeMode === 'planning_scope'
          ? confirmPlanningScope(selection, message?.pendingAction)
          : updateLearningPosition(selection);
      if (!result) return;
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId && message.progressProposal
            ? {
                ...message,
                text:
                  writeMode === 'planning_scope'
                    ? `已确认本次范围：${result.label}。`
                    : `已更新学习进度：${result.label}。`,
                progressProposal: {
                  ...message.progressProposal,
                  selection,
                  label: result.label,
                  confirmed: true,
                },
                pendingAction: undefined,
              }
            : message,
        ),
      );
      void continuePendingAction(message?.pendingAction, result.state, result.snapshot);
    },
    [
      confirmPlanningScope,
      continuePendingAction,
      messages,
      localConversationReadyKey,
      setMessages,
      updateLearningPosition,
      activeMessageStoreKeyRef,
    ],
  );

  const addProgressRequestMessage = useCallback(
    (args: { snapshot: LearnerCourseSnapshot | null }) => {
      const progressKnown = Boolean(args.snapshot?.progressKnown);
      const selection = progressSelectionFromSnapshot(args.snapshot);
      const progressRequest = createLearnProgressRequest({
        progressKnown,
        snapshotSelection: selection,
        selectionLabel: progressLabelForSelection(selection, notebooks),
      });
      const messageId = makeClientId('assistant-progress-proposal');
      setMessages((current) => [
        ...current,
        {
          id: messageId,
          role: 'assistant',
          text: progressRequest.text,
          createdAt: Date.now(),
          progressProposal: progressRequest.proposal,
          pendingAction: progressRequest.pendingAction,
        },
      ]);
    },
    [notebooks, setMessages],
  );

  const startPlan = useCallback(
    (plan: PracticePlan, problemId?: string) => {
      const planStoreKey = activeMessageStoreKeyRef.current;
      if (!planStoreKey || localConversationReadyKey !== planStoreKey) {
        toast.info('会话仍在本地恢复，请稍后再开始练习。');
        return;
      }
      openPracticePlan(plan, problemId);
    },
    [localConversationReadyKey, openPracticePlan, activeMessageStoreKeyRef],
  );
  return {
    addProgressRequestMessage,
    updateLearningPosition,
    startPlan,
    updateMessageProgressProposal,
    confirmMessageProgressProposal,
    dismissMessageProgressProposal,
  };
}
