import type { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, type SetStateAction, type Dispatch } from 'react';
import type { CourseProblemPracticeHeaderState } from '@/components/problem-bank/course-problem-bank-view';
import type { CourseProblemPracticeAttemptResolvedEvent } from '@/components/problem-bank/use-course-problem-bank-controller';
import {
  listPracticePlans,
  loadLearnerCourseState,
  loadPracticePlan,
  recordPracticeAttemptResult,
  savePracticePlan,
  summarizeLearnerCourseState,
  type LearnerCourseSnapshot,
  type PracticePlan,
} from '@/lib/learning/course-learner-state';
import {
  ensurePracticeSession,
  listPracticeSessions,
  loadPracticeSession,
  pausePracticeSession,
  practiceSessionAnswers,
  practiceSessionSummary,
  recordPracticeSessionAttempt,
  updatePracticeSessionAnswerDraft,
  updatePracticeSessionCurrentProblem,
  type PracticeSession,
  type PracticeSessionSummary,
} from '@/lib/learning/practice-session';
import { toast } from '@/lib/notifications/client-toast';
import type { NotebookProblemAttemptAnswer } from '@/lib/problem-bank';
import type { ProblemCoachMove } from '@/lib/problem-bank/problem-coach';
import type { CourseRecord } from '@/lib/utils/database';
import {
  listRemotePracticePlans,
  saveRemoteLearnerCourseState,
} from '@/lib/utils/learner-course-api';
import type { CourseProblemClientSummary } from '@/lib/utils/notebook-problem-api';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { progressSelectionFromSnapshot } from './learning-progress';
import {
  mergePlans,
  normalizedPracticeAttemptScore,
  practiceStatusFromAttempt,
  readDeletedPracticePlanIds,
  visiblePracticePlans,
} from './practice-plans';

type PracticeOptions = {
  activeCourseId: string | null;
  localUserId: string;
  activeCourse: CourseRecord | null;
  userId: string;
  notebooks: StageListItem[];
  problems: CourseProblemClientSummary[];
  setSnapshot: Dispatch<SetStateAction<LearnerCourseSnapshot | null>>;
  setProgressSelection: Dispatch<SetStateAction<string>>;
  router: ReturnType<typeof useRouter>;
};

export function usePractice({
  activeCourseId,
  localUserId,
  activeCourse,
  userId,
  notebooks,
  problems,
  setSnapshot,
  setProgressSelection,
  router,
}: PracticeOptions) {
  const [recentPlanCandidates, setRecentPlans] = useState<PracticePlan[]>([]);
  const [practiceSessionCandidates, setPracticeSessions] = useState<PracticeSession[]>([]);
  const [practicePopupSessionId, setPracticePopupSessionId] = useState<string | null>(null);

  const [practiceHeaderState, setPracticeHeaderState] =
    useState<CourseProblemPracticeHeaderState | null>(null);

  // 做题弹窗顶栏的「问 Agent」：交给弹窗里的题库视图拼好这道题，再交回主聊天。
  const [practiceAgentAskRequest, setPracticeAgentAskRequest] = useState<{
    id: number;
    move: ProblemCoachMove;
  } | null>(null);

  const recentPlans = useMemo(
    () => recentPlanCandidates.filter((plan) => plan.courseId === activeCourseId),
    [activeCourseId, recentPlanCandidates],
  );

  const practiceSessions = useMemo(
    () => practiceSessionCandidates.filter((session) => session.courseId === activeCourseId),
    [activeCourseId, practiceSessionCandidates],
  );

  const refreshPracticeSessions = useCallback(() => {
    if (!activeCourseId) {
      setPracticeSessions([]);
      return;
    }
    setPracticeSessions(listPracticeSessions(localUserId, activeCourseId));
  }, [activeCourseId, localUserId]);

  const syncPracticeSessionState = useCallback(
    (session: PracticeSession | null | undefined) => {
      if (!session || (activeCourseId && session.courseId !== activeCourseId)) return;
      setPracticeSessions((current) => {
        const next = [
          session,
          ...current.filter((item) => item.id !== session.id && item.courseId === session.courseId),
        ].sort((a, b) => b.updatedAt - a.updatedAt);
        return next;
      });
    },
    [activeCourseId],
  );

  const practiceSessionByPlanId = useMemo(() => {
    const next = new Map<string, PracticeSession>();
    for (const session of practiceSessions) {
      const current = next.get(session.planId);
      if (!current || session.updatedAt > current.updatedAt) next.set(session.planId, session);
    }
    return next;
  }, [practiceSessions]);

  const practiceSessionSummaryByPlanId = useMemo(() => {
    const next = new Map<string, PracticeSessionSummary>();
    for (const [planId, session] of practiceSessionByPlanId.entries()) {
      next.set(planId, practiceSessionSummary(session));
    }
    return next;
  }, [practiceSessionByPlanId]);

  const activePracticeSession = useMemo(() => {
    if (!practicePopupSessionId) return null;
    return (
      practiceSessions.find((session) => session.id === practicePopupSessionId) ??
      loadPracticeSession(practicePopupSessionId)
    );
  }, [practicePopupSessionId, practiceSessions]);

  const activePracticePlan = useMemo(() => {
    if (!activePracticeSession) return null;
    return (
      recentPlans.find((plan) => plan.id === activePracticeSession.planId) ??
      loadPracticePlan(activePracticeSession.planId)
    );
  }, [activePracticeSession, recentPlans]);

  const activePracticeProblemIds = useMemo(
    () => Array.from(new Set(activePracticePlan?.problemIds.filter(Boolean) ?? [])),
    [activePracticePlan],
  );

  const activePracticeSummary = useMemo(
    () => (activePracticeSession ? practiceSessionSummary(activePracticeSession) : null),
    [activePracticeSession],
  );

  const activePracticeAnswers = useMemo(
    () => practiceSessionAnswers(activePracticeSession),
    [activePracticeSession],
  );

  const practicePopupCompletedCount = activePracticeSummary?.completed ?? 0;

  const practicePopupTotalCount = activePracticeSummary?.total ?? activePracticeProblemIds.length;

  const practicePopupProgressPercent = practicePopupTotalCount
    ? Math.min(
        100,
        Math.max(0, Math.round((practicePopupCompletedCount / practicePopupTotalCount) * 100)),
      )
    : 0;

  const practicePopupCurrentQuestionLabel = practiceHeaderState
    ? practiceHeaderState.progressCurrent > 0
      ? `第 ${practiceHeaderState.progressCurrent} 题`
      : practiceHeaderState.progressLabel
    : null;

  const practicePopupStatusParts: Array<{ label: string; className: string }> = [];

  if (activePracticeSummary?.correct) {
    practicePopupStatusParts.push({
      label: `正确 ${activePracticeSummary.correct}`,
      className:
        'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-200 dark:ring-emerald-300/20',
    });
  }

  if (activePracticeSummary?.partial) {
    practicePopupStatusParts.push({
      label: `半会 ${activePracticeSummary.partial}`,
      className:
        'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-400/10 dark:text-sky-200 dark:ring-sky-300/20',
    });
  }

  if (activePracticeSummary?.failed) {
    practicePopupStatusParts.push({
      label: `错题 ${activePracticeSummary.failed}`,
      className:
        'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-400/10 dark:text-rose-200 dark:ring-rose-300/20',
    });
  }

  if (activePracticeSummary?.stuck) {
    practicePopupStatusParts.push({
      label: `不会 ${activePracticeSummary.stuck}`,
      className:
        'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-100 dark:ring-amber-300/20',
    });
  }

  if (activePracticeSummary?.draft) {
    practicePopupStatusParts.push({
      label: `草稿 ${activePracticeSummary.draft}`,
      className:
        'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-white/10',
    });
  }

  const refreshLearnerSnapshot = useCallback(() => {
    if (!activeCourse) return;
    const localUserId = userId || 'anonymous';
    const nextState = loadLearnerCourseState({
      userId: localUserId,
      courseId: activeCourse.id,
    });
    const nextSnapshot = summarizeLearnerCourseState({ state: nextState, notebooks, problems });
    setSnapshot(nextSnapshot);
    setProgressSelection(progressSelectionFromSnapshot(nextSnapshot));
    void saveRemoteLearnerCourseState(nextState);
    const deletedPlanIds = readDeletedPracticePlanIds(localUserId, activeCourse.id);
    const localPlans = visiblePracticePlans(
      listPracticePlans(localUserId, activeCourse.id),
      deletedPlanIds,
    );
    setRecentPlans(localPlans.slice(0, 4));
    setPracticeSessions(listPracticeSessions(localUserId, activeCourse.id));
    void listRemotePracticePlans(activeCourse.id).then((remotePlans) => {
      const nextDeletedPlanIds = readDeletedPracticePlanIds(localUserId, activeCourse.id);
      const visibleRemotePlans = visiblePracticePlans(remotePlans, nextDeletedPlanIds);
      visibleRemotePlans.forEach(savePracticePlan);
      setRecentPlans(
        mergePlans(visiblePracticePlans(localPlans, nextDeletedPlanIds), visibleRemotePlans).slice(
          0,
          4,
        ),
      );
    });
  }, [activeCourse, notebooks, problems, userId, setProgressSelection, setSnapshot]);

  const openPracticePlan = useCallback(
    (plan: PracticePlan, problemId?: string) => {
      if (plan.courseId !== activeCourseId || plan.userId !== localUserId) {
        toast.error('这组练习不属于当前课程或账号。');
        return;
      }
      if (plan.problemIds.length === 0) {
        toast.error('这组练习还没有题目。');
        return;
      }
      const savedPlan = savePracticePlan(plan);
      let session = ensurePracticeSession({ plan: savedPlan, userId: localUserId });
      if (problemId && plan.problemIds.includes(problemId)) {
        session = updatePracticeSessionCurrentProblem(session.id, problemId) || session;
      }
      syncPracticeSessionState(session);
      setPracticeHeaderState(null);
      setPracticeAgentAskRequest(null);
      setPracticePopupSessionId(session.id);
    },
    [activeCourseId, localUserId, syncPracticeSessionState],
  );

  const openPracticeSession = useCallback(
    (sessionId: string) => {
      const session = loadPracticeSession(sessionId);
      if (!session) {
        toast.error('没有找到这组练习进度。');
        refreshPracticeSessions();
        return;
      }
      syncPracticeSessionState(session);
      router.push(`/practice/${encodeURIComponent(session.planId)}`);
    },
    [refreshPracticeSessions, router, syncPracticeSessionState],
  );

  const handlePracticePopupOpenChange = useCallback(
    (open: boolean) => {
      if (open) return;
      if (practicePopupSessionId) {
        syncPracticeSessionState(pausePracticeSession(practicePopupSessionId));
      }
      setPracticeHeaderState(null);
      setPracticeAgentAskRequest(null);
      setPracticePopupSessionId(null);
      refreshPracticeSessions();
    },
    [practicePopupSessionId, refreshPracticeSessions, syncPracticeSessionState],
  );

  const handlePracticeHeaderStateChange = useCallback(
    (state: CourseProblemPracticeHeaderState | null) => {
      setPracticeHeaderState(state);
    },
    [],
  );

  const handlePracticeProblemChange = useCallback(
    (problemId: string) => {
      if (!practicePopupSessionId) return;
      syncPracticeSessionState(
        updatePracticeSessionCurrentProblem(practicePopupSessionId, problemId),
      );
    },
    [practicePopupSessionId, syncPracticeSessionState],
  );

  const handlePracticeAnswerDraftChange = useCallback(
    (problemId: string, answer: NotebookProblemAttemptAnswer | null) => {
      if (!practicePopupSessionId) return;
      syncPracticeSessionState(
        updatePracticeSessionAnswerDraft(practicePopupSessionId, problemId, answer),
      );
    },
    [practicePopupSessionId, syncPracticeSessionState],
  );

  const handlePracticeAttemptResolved = useCallback(
    (event: CourseProblemPracticeAttemptResolvedEvent) => {
      if (!activePracticeSession) return;
      const status = practiceStatusFromAttempt(event.status);
      const title = event.problemTitle || event.problemId;
      const concepts = event.concepts.length > 0 ? event.concepts : [title];
      syncPracticeSessionState(
        recordPracticeSessionAttempt({
          sessionId: activePracticeSession.id,
          problemId: event.problemId,
          status: event.status,
          score: event.score,
          feedback: event.feedback,
        }),
      );
      const nextState = recordPracticeAttemptResult({
        userId: localUserId,
        courseId: activePracticeSession.courseId,
        result: {
          problemId: event.problemId,
          problemTitle: title,
          concepts,
          status,
          score: normalizedPracticeAttemptScore(event.score, status),
        },
      });
      void saveRemoteLearnerCourseState(nextState);
      refreshLearnerSnapshot();
    },
    [activePracticeSession, localUserId, refreshLearnerSnapshot, syncPracticeSessionState],
  );
  return {
    refreshPracticeSessions,
    recentPlans,
    practiceSessions,
    setPracticeSessions,
    setPracticePopupSessionId,
    setRecentPlans,
    practicePopupSessionId,
    openPracticePlan,
    openPracticeSession,
    refreshLearnerSnapshot,
    handlePracticePopupOpenChange,
    activePracticeSession,
    activePracticePlan,
    practicePopupCurrentQuestionLabel,
    practicePopupCompletedCount,
    practicePopupTotalCount,
    practicePopupStatusParts,
    practiceHeaderState,
    setPracticeAgentAskRequest,
    practicePopupProgressPercent,
    activePracticeProblemIds,
    activePracticeAnswers,
    handlePracticeHeaderStateChange,
    handlePracticeProblemChange,
    handlePracticeAnswerDraftChange,
    handlePracticeAttemptResolved,
    practiceAgentAskRequest,
    practiceSessionSummaryByPlanId,
  };
}

export type Practice = ReturnType<typeof usePractice>;
