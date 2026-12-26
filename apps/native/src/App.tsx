import { ChatDesk, type ChatTab } from './components/ChatDesk';
import { flushPendingAccountChanges } from './data/pending-sync';
import { syncAccountPreferences } from './data/preferences-sync';
import { subscribeVisibleRefresh } from './lib/visible-refresh';
import { syncCourseCalendar } from './data/calendar-sync';
import { AppNavigationRail } from './components/AppNavigationRail';
import { AppNavigationContext, type AppNavigation } from './components/app-navigation-context';
import { browserApp, platformAvailable } from './data/browser-runtime';
import type { NativeAuthSession } from './data/native-auth';
import { CreateCourseDialog } from './components/CreateCourseDialog';
import { CoursePublishDialog } from './components/CoursePublishDialog';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

import { CourseWorkspace } from './components/CourseWorkspace';
import { ChatWorkspaceShell } from './components/ChatWorkspaceShell';
import { LearningEmptyState } from './components/LearningEmptyState';
import { GeneralChatWorkspace } from './components/GeneralChatWorkspace';
import { GlassSpinner } from './components/GlassLoadMore';
import { NativeAuthGate } from './components/NativeAccountControl';
import { NotebookLibraryPage } from './components/NotebookLibraryPage';
import { StandaloneProblemBank, type ProblemBankLaunch } from './components/ProblemBankPage';
import { ProblemPracticePage } from './components/ProblemPracticePage';
import { PracticeOverlay } from './components/PracticeOverlay';
import { NativeToast } from './components/NativeToast';
import { problemPaperSets, usesCsc108PaperNames } from './data/problem-bank-filters';
import { syncPlatformCourses } from './data/chat-sync';
import { getLocalRepository, type LocalBackendKind } from './data/repository';
import {
  accessibleChatCourses,
  practiceEntry,
  selectChatCourse,
  type CourseOpenTarget,
} from './lib/native-launch';
import { readPhoneLastChat } from './lib/phone-last-chat';
import { CourseProblemBanksPage } from './components/CourseProblemBanksPage';
import { GlobalCalendarApp } from './components/GlobalCalendarApp';
import { PhoneConfirm, PhoneProfilePage } from './components/PhonePages';
import { StorePage } from './components/StorePage';
import {
  ClassroomLiveBadge,
  classroomAvailable,
  useClassroomState,
  type ClassroomOpenProblem,
} from './components/ClassroomPanel';
import { syncCourseData } from './data/course-sync';
import { syncCourseProblems } from './data/problem-sync';
import { ClassroomPage } from './components/ClassroomPage';
import { TeachPage } from './components/TeachPage';
import { AdminPage } from './components/AdminPage';
import { GamePage } from './components/GamePage';
import { GameNudge, useGameStudy } from './components/GameNudge';
import { gameStreakHint } from './lib/game-nudge';
import { OnboardingCoach } from './components/OnboardingCoach';
import { SpeedupPhoneDialog } from './components/SpeedupPhoneDialog';
import { completeOnboardingStep, PLATFORM_TUTORIAL_COURSE_ID } from './lib/onboarding';
import { guideCourseCreated } from './lib/onboarding-guide';
import { deleteNativeCourse, editNativeCourse } from './data/platform-api-client';
import { courseSettingsRole, readCoursePreferences } from './lib/course-preferences';
import { teachesCourse } from './lib/platform-course-meta';
import { usePlatformCourseMeta } from './lib/use-platform-course-meta';
import { resolveNativeCourseAvatar } from './assets';
import { marbleImages } from './lib/learning-action-marbles';
import type { LocalCourseEvent } from './domain/learning-experiences';
import type { ChatResponseStrength } from './data/ai-client';
import './components/global-calendar.css';
import { useBackDismiss } from './lib/use-back-dismiss';
import { useCompactLayout, usePhoneLayout } from './lib/use-phone-layout';
import { useAvatarTheme } from './lib/use-avatar-theme';
import type { LocalCourseSummary, LocalCourseWorkspace } from './domain/models';
import type { ProblemChatAttachment, ProblemChatRequest } from './lib/problem-chat';
import type { ProblemCoachMove } from '../../../lib/problem-bank/problem-coach';

type AppSurface = 'general' | 'launch' | 'course' | 'problem-bank' | 'notebook-library';
const appHomeHref = import.meta.env.VITE_SYNTARA_HOME_URL || '/';

function updateWithPlatformTransition(update: () => void) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!('__TAURI_INTERNALS__' in window) && !reduceMotion && document.startViewTransition) {
    const transition = document.startViewTransition(update);
    // Rapid navigation may skip an animation while still applying the update.
    void transition.ready.catch(() => undefined);
    void transition.finished.catch((cause) => console.error('[navigation] update failed', cause));
    return;
  }
  update();
}

function AuthenticatedApp({
  accountId,
  accountRole,
}: {
  accountId: string | null;
  accountRole: NativeAuthSession['user']['role'] | null;
}) {
  const avatarTheme = useAvatarTheme();
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [managedCourse, setManagedCourse] = useState<{
    course: LocalCourseSummary;
    action: 'edit' | 'delete' | 'publish';
  } | null>(null);
  const [removingCourse, setRemovingCourse] = useState(false);
  const [chatDraft, setChatDraft] = useState({ text: '', revision: 0 });
  const [courses, setCourses] = useState<LocalCourseSummary[]>([]);
  const [platformCourseIds, setPlatformCourseIds] = useState<string[] | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [initialGeneralConversationId, setInitialGeneralConversationId] = useState<string | null>(
    null,
  );
  const [initialConversationId, setInitialConversationId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<LocalCourseWorkspace | null>(null);
  const [surface, setSurface] = useState<AppSurface>('launch');
  const [linkedPractice, setLinkedPractice] = useState<ProblemBankLaunch>();
  const [practiceMinimized, setPracticeMinimized] = useState(false);
  const [problemChatRequest, setProblemChatRequest] = useState<ProblemChatRequest | null>(null);
  const [practiceSession, setPracticeSession] = useState<{
    id: number;
    launch: ProblemBankLaunch;
    problems: LocalCourseWorkspace['problems'];
    onReturn?: () => void;
  } | null>(null);
  const [backendKind, setBackendKind] = useState<LocalBackendKind>('indexeddb');
  const [loading, setLoading] = useState(true);
  const [settledCourseId, setSettledCourseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const phoneLayout = usePhoneLayout();
  // 老师上课的课堂码入口：网页版、iPad、电脑 App 有，手机没有（手机不做题）。
  const classroomEnabled = classroomAvailable(phoneLayout);
  const canAdmin = accountRole === 'ADMIN';
  const courseMeta = usePlatformCourseMeta();
  const assistantCourseId =
    accountRole === 'TEACHING_ASSISTANT' &&
    selectedCourseId &&
    courseMeta[selectedCourseId]?.assistant
      ? selectedCourseId
      : undefined;
  const canTeach = canAdmin || teachesCourse(accountRole, courseMeta[selectedCourseId ?? '']);
  const assignedClassroomCourseIds =
    accountRole === 'TEACHING_ASSISTANT'
      ? Object.keys(courseMeta).filter((id) => courseMeta[id]?.assistant)
      : undefined;
  const teacherClassroomOnly = canAdmin || accountRole === 'TEACHER';
  const studentClassroomEnabled = classroomEnabled && !teacherClassroomOnly;
  const compactLayout = useCompactLayout();
  const [globalPage, setGlobalPage] = useState<
    | 'problem-banks'
    | 'calendar'
    | 'profile'
    | 'store'
    | 'teach'
    | 'classroom'
    | 'admin'
    | 'game'
    | null
  >(null);
  const classroom = useClassroomState(studentClassroomEnabled, globalPage === 'classroom');
  const studentClassroom = useMemo(() => {
    if (accountRole !== 'TEACHING_ASSISTANT') return classroom.state;
    return {
      sessions: classroom.state.sessions.filter(
        (session) => !courseMeta[session.courseId]?.assistant,
      ),
      past: classroom.state.past.filter((session) => !courseMeta[session.courseId]?.assistant),
    };
  }, [accountRole, classroom.state, courseMeta]);
  const refreshClassroom = classroom.refresh;
  const [dismissedClassroomId, setDismissedClassroomId] = useState<string | null>(null);
  const [classroomVisit, setClassroomVisit] = useState(0);
  // 从「上课中」胶囊进来时直接打开那节课。
  const [classroomTarget, setClassroomTarget] = useState<string | null>(null);
  const [globalEvents, setGlobalEvents] = useState<LocalCourseEvent[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [launchRevision, setLaunchRevision] = useState(0);
  const navigationRequest = useRef(0);
  const chatHomeRef = useRef<(() => void) | null>(null);
  const [workspaceBankVisible, setWorkspaceBankVisible] = useState(false);
  const cancelPendingNavigation = useCallback(() => {
    navigationRequest.current += 1;
  }, []);
  const [responseStrength, setResponseStrength] = useState<ChatResponseStrength>(() => {
    try {
      const stored = localStorage.getItem('syntara.phone.response-strength.v1');
      return stored === 'low' || stored === 'high' ? stored : 'medium';
    } catch {
      return 'medium';
    }
  });
  const [initialPage, setInitialPage] = useState<CourseOpenTarget['page'] | undefined>();
  const [newEventDate, setNewEventDate] = useState<string | undefined>();
  const [calendarDate, setCalendarDate] = useState<string | undefined>();
  const switchingCourse = surface !== 'launch' && settledCourseId !== selectedCourseId;

  const loadCourses = useCallback(async (preferredCourseId?: string) => {
    const repository = await getLocalRepository();
    await repository.bootstrap();
    setPlatformCourseIds(await syncPlatformCourses(repository));
    const loadedCourses = await repository.listCourseSummaries();
    setBackendKind(repository.kind);
    setCourses(loadedCourses);
    setSelectedCourseId((currentCourseId) => {
      if (preferredCourseId && loadedCourses.some((course) => course.id === preferredCourseId)) {
        return preferredCourseId;
      }
      return currentCourseId && loadedCourses.some((course) => course.id === currentCourseId)
        ? currentCourseId
        : null;
    });
  }, []);

  useEffect(
    () =>
      subscribeVisibleRefresh(
        async () => {
          const repository = await getLocalRepository();
          await syncAccountPreferences().catch((cause) =>
            console.warn('[preferences-sync] deferred', cause),
          );
          const ids = await syncPlatformCourses(repository);
          setPlatformCourseIds(ids);
          setCourses(await repository.listCourseSummaries());
          await flushPendingAccountChanges(repository, ids ?? []);
        },
        60_000,
        ['syntara-native-learner-profile-changed'],
      ),
    [],
  );

  const loadWorkspace = useCallback(async (courseId: string | null) => {
    if (!courseId) {
      setWorkspace(null);
      return;
    }
    const repository = await getLocalRepository();
    const loadedWorkspace = await repository.loadCourseWorkspace(courseId);
    setWorkspace(loadedWorkspace);
  }, []);

  useEffect(() => {
    async function initialize() {
      try {
        await loadCourses();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setLoading(false);
      }
    }
    void initialize();
  }, [loadCourses]);

  useEffect(() => {
    if (surface === 'launch' || !selectedCourseId) return;
    let cancelled = false;
    void getLocalRepository()
      .then((repository) => repository.loadCourseWorkspace(selectedCourseId))
      .then((loadedWorkspace) => {
        if (!cancelled) setWorkspace(loadedWorkspace);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!cancelled) setSettledCourseId(selectedCourseId);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCourseId, surface]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2_400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const openCourse = useCallback(
    (courseId: string, conversationId?: string, target?: CourseOpenTarget, draft = '') => {
      navigationRequest.current += 1;
      // Chat navigation must commit together with its loaded workspace, without a page transition.
      setGlobalPage(null);
      setChatDraft((current) => ({ text: draft, revision: current.revision + 1 }));
      setLaunchRevision((revision) => revision + 1);
      setSelectedCourseId(courseId);
      setInitialConversationId(conversationId ?? null);
      setInitialPage(target?.page);
      setLinkedPractice(undefined);
      setCalendarDate(target?.date);
      setNewEventDate(target?.createEvent ? target.date : undefined);
      setSurface('course');
    },
    [],
  );

  // Native courses remain account-scoped. The isolated browser preview may use bundled courses.
  const launchCourses = useMemo(
    () =>
      accessibleChatCourses(
        courses,
        platformCourseIds,
        !browserApp && !('__TAURI_INTERNALS__' in window),
      ),
    [courses, platformCourseIds],
  );
  const openRecentCourse = useCallback(
    async (courseId: string, target?: CourseOpenTarget) => {
      const request = ++navigationRequest.current;
      try {
        const latest = await (await getLocalRepository()).latestCourseConversation(courseId);
        const last = readPhoneLastChat();
        const conversationId =
          last?.courseId === courseId && last.conversationId ? last.conversationId : latest?.id;
        if (request === navigationRequest.current) openCourse(courseId, conversationId, target);
      } catch (cause) {
        if (request === navigationRequest.current)
          setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [openCourse],
  );

  const openGeneralChat = useCallback((draft = '', conversationId: string | null = null) => {
    setInitialGeneralConversationId(conversationId);
    navigationRequest.current += 1;
    setChatDraft((current) => ({ text: draft, revision: current.revision + 1 }));
    setGlobalPage(null);
    setSurface('general');
    setSelectedCourseId(null);
    setWorkspace(null);
  }, []);

  const openRecentChat = async (courseId: string | null, conversationId: string) => {
    if (!courseId) {
      if (browserApp || canTeach) openGeneralChat('', conversationId);
      return;
    }
    if (!launchCourses.some((course) => course.id === courseId)) return;
    const request = ++navigationRequest.current;
    try {
      // A newly synced chat may not be in the already-open course snapshot yet.
      const next = await (await getLocalRepository()).loadCourseWorkspace(courseId);
      if (request !== navigationRequest.current) return;
      if (!next) throw new Error('未找到这门课程');
      setWorkspace(next);
      setSettledCourseId(courseId);
      openCourse(courseId, conversationId);
    } catch (cause) {
      if (request === navigationRequest.current)
        setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const changeChatScope = useCallback(
    async (courseId: string | null, draft: string) => {
      if (courseId) {
        if (!launchCourses.some((course) => course.id === courseId)) return;
        const request = ++navigationRequest.current;
        try {
          const next = await (await getLocalRepository()).loadCourseWorkspace(courseId);
          if (request !== navigationRequest.current) return;
          if (!next) throw new Error('未找到这门课程');
          setWorkspace(next);
          setSettledCourseId(courseId);
          openCourse(courseId, undefined, undefined, draft);
        } catch (cause) {
          if (request === navigationRequest.current)
            setError(cause instanceof Error ? cause.message : String(cause));
        }
      } else openGeneralChat(draft);
    },
    [launchCourses, openCourse, openGeneralChat],
  );

  const openChat = useCallback(() => {
    setGlobalPage(null);
    setSurface('course');
  }, []);
  useBackDismiss(globalPage !== null, () => setGlobalPage(null));
  useBackDismiss(['problem-bank', 'notebook-library'].includes(surface), openChat, 0);

  useEffect(() => {
    if (globalPage === 'teach' && !canTeach) setGlobalPage(null);
  }, [canTeach, globalPage]);

  // 窗口缩到手机宽度时关掉游戏页（手机不提供游戏）。
  useEffect(() => {
    if (phoneLayout && globalPage === 'game') setGlobalPage(null);
  }, [phoneLayout, globalPage]);

  useEffect(() => {
    if (globalPage !== 'calendar') return;
    let cancelled = false;
    setCalendarLoading(true);
    setCalendarError(null);
    const stop = subscribeVisibleRefresh(async () => {
      const repository = await getLocalRepository();
      await Promise.all(
        launchCourses.map((course) =>
          syncCourseCalendar(repository, course.id).catch((cause) =>
            console.warn('[calendar-sync] using cached events', cause),
          ),
        ),
      );
      try {
        const groups = await Promise.all(
          launchCourses.map((course) => repository.listCourseEvents(course.id)),
        );
        if (!cancelled) setGlobalEvents(groups.flat());
      } catch (cause) {
        if (!cancelled)
          setCalendarError(cause instanceof Error ? cause.message : '暂时无法读取课程安排');
      } finally {
        if (!cancelled) setCalendarLoading(false);
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [globalPage, launchCourses, calendarRevision]);

  const openProblemBank = useCallback(() => {
    updateWithPlatformTransition(() => {
      setSurface('problem-bank');
    });
  }, []);

  const startPractice = useCallback(
    (
      launch: ProblemBankLaunch,
      problems: LocalCourseWorkspace['problems'],
      onReturn?: () => void,
    ) => {
      const courseId = problems.find((problem) => problem.id === launch.initialProblemId)?.courseId;
      const preferredLanguage =
        courseId && !launch.teacherPreview
          ? readCoursePreferences(accountId, courseId).language
          : undefined;
      setPracticeMinimized(false);
      setPracticeSession((previous) => ({
        id: (previous?.id ?? 0) + 1,
        launch: { ...launch, preferredLanguage },
        problems,
        onReturn,
      }));
    },
    [accountId],
  );

  const openPractice = useCallback(
    (launch: ProblemBankLaunch, onReturn?: () => void) => {
      if (workspace) startPractice(launch, workspace.problems, onReturn);
    },
    [startPractice, workspace],
  );

  const openLinkedPractice = useCallback(
    async ({ courseId, problemId, paperSet }: NonNullable<ReturnType<typeof practiceEntry>>) => {
      openCourse(courseId, undefined, { page: 'problems' });
      const request = navigationRequest.current;
      try {
        const repository = await getLocalRepository();
        await syncCourseProblems(repository, courseId);
        const loaded = await repository.loadCourseWorkspace(courseId);
        if (request !== navigationRequest.current) return;
        const problem = loaded?.problems.find(
          (item) => item.id === problemId && item.status === 'published',
        );
        if (!loaded || !problem) {
          setToast('这道题暂时不可用。');
          return;
        }
        const set = paperSet
          ? problemPaperSets(
              loaded.problems.filter((item) => item.status === 'published'),
              usesCsc108PaperNames(loaded.course),
            ).find(
              (item) => item.name === paperSet && item.problems.some((p) => p.id === problemId),
            )
          : undefined;
        setWorkspace(loaded);
        setLinkedPractice({
          problemIds: set?.problems.map((item) => item.id) ?? [problem.id],
          initialProblemId: problem.id,
          title: set?.name ?? problem.title,
        });
      } catch {
        if (request === navigationRequest.current) setToast('这道题暂时无法同步，请稍后重试。');
      }
    },
    [openCourse],
  );

  useEffect(() => {
    if (loading || surface !== 'launch' || globalPage !== null) return;
    const entry = browserApp ? new URLSearchParams(window.location.search) : null;
    const requested = launchCourses.find((course) => course.id === entry?.get('courseId'));
    const linked = practiceEntry(entry);
    if (linked) {
      if (requested) void openLinkedPractice(linked);
      else {
        setToast('当前账号无法打开这门课的练习。');
        setSurface('general');
      }
      return;
    }
    const course = requested ?? selectChatCourse(launchCourses, readPhoneLastChat());
    if (course)
      void openRecentCourse(
        course.id,
        requested && entry?.get('page') === 'notes' ? { page: 'notes' } : undefined,
      );
    else if (browserApp || canTeach) setSurface('general');
  }, [loading, surface, launchCourses, openRecentCourse, openLinkedPractice, canTeach, globalPage]);

  // 老师在课上发的题：先把这门课和题同步到本机，再打开平常的做题弹窗。
  const openClassroomProblem = useCallback<ClassroomOpenProblem>(
    async ({ courseId, problemIds, problemId, title, classSessionId }) => {
      const repository = await getLocalRepository();
      if (!courses.some((course) => course.id === courseId)) await loadCourses();
      await syncCourseData(repository, courseId);
      const loaded = await repository.loadCourseWorkspace(courseId);
      if (!loaded) throw new Error('这门课还没同步到本机，请稍后再试。');
      const available = problemIds.filter((id) =>
        loaded.problems.some((problem) => problem.id === id),
      );
      if (!available.includes(problemId)) {
        throw new Error('这道题还没同步到本机，请稍后再试。');
      }
      if (selectedCourseId !== courseId || surface === 'launch' || surface === 'general') {
        openCourse(courseId);
        // 做题弹窗盖在课堂页上，关掉要回到课堂页。
        setGlobalPage('classroom');
      }
      setWorkspace(loaded);
      startPractice(
        { problemIds: available, initialProblemId: problemId, title, classSessionId },
        loaded.problems,
      );
    },
    [courses, loadCourses, openCourse, selectedCourseId, startPractice, surface],
  );

  const minimizePractice = () => {
    setPracticeMinimized(true);
    practiceSession?.onReturn?.();
    if (globalPage === 'classroom') void refreshClassroom();
  };
  const practiceExpanded = practiceSession !== null && !practiceMinimized;

  // 「去玩一把」：手机没有游戏，老师不提示；做题、上课和别的整页功能打开时先不打扰。
  const gameAvailable = !phoneLayout && !canTeach && (!browserApp || accountRole !== null);
  const gameNudgeBlocked =
    loading || practiceExpanded || globalPage !== null || studentClassroom.sessions.length > 0;
  // 做完题、从游戏回来后重新问一次：连续学习天数、能领的限定奖励、免费单抽、待领积分。
  const [gameStudyRevision, setGameStudyRevision] = useState(0);
  const refreshGameStudy = useCallback(() => setGameStudyRevision((value) => value + 1), []);
  const gameStudy = useGameStudy({
    enabled: gameAvailable && !loading,
    blocked: gameNudgeBlocked,
    refreshKey:
      gameStudyRevision + (practiceExpanded ? 0 : 0.5) + (globalPage === 'game' ? 0 : 0.25),
  });
  const openGame = () => {
    gameStudy.markSeen();
    setGlobalPage('game');
  };
  const playGame = () => {
    if (practiceExpanded) minimizePractice();
    openGame();
  };

  const gameInvite = gameAvailable
    ? {
        onPlay: playGame,
        // 作答要先同步到服务器，积分才会变：马上问一次，隔几秒再问一次。
        onPassed: () => {
          window.setTimeout(refreshGameStudy, 800);
          window.setTimeout(refreshGameStudy, 4000);
        },
        onNoticeSeen: gameStudy.markSeen,
        status: gameStudy.status,
        points: gameStudy.status?.pendingPoints,
        hint: gameStreakHint(gameStudy.status),
      }
    : undefined;

  // 做题页「问 Agent」：做题收成右下角弹珠，题目上下文交给课程聊天。
  const askAgentInCourseChat = (attachment: ProblemChatAttachment, move: ProblemCoachMove) => {
    minimizePractice();
    setProblemChatRequest((previous) => ({ id: (previous?.id ?? 0) + 1, attachment, move }));
    if (selectedCourseId === attachment.courseId) openChat();
    else openCourse(attachment.courseId);
  };

  const backFromProblemBank = useCallback(() => {
    updateWithPlatformTransition(() => {
      setSurface('course');
    });
  }, []);

  const backFromNotebookLibrary = useCallback(() => {
    updateWithPlatformTransition(() => {
      setSurface('course');
    });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    await Promise.all([
      loadWorkspace(selectedCourseId),
      loadCourses(selectedCourseId ?? undefined),
    ]);
  }, [loadCourses, loadWorkspace, selectedCourseId]);

  const backendLabel =
    backendKind === 'sqlite' ? '本机 SQLite' : browserApp ? '浏览器缓存' : '本机预览库';

  if (loading) {
    return (
      <div className="launch-state">
        <span className="launch-orb">
          <GlassSpinner size={23} />
        </span>
        <strong>正在载入 Learn</strong>
        <span>正在恢复本地课程、笔记本与会话…</span>
      </div>
    );
  }

  if (error && courses.length === 0) {
    return (
      <div className="launch-state launch-state-error">
        <span className="launch-orb">
          <AlertTriangle size={23} />
        </span>
        <strong>本地资料库无法打开</strong>
        <span>{error}</span>
        <button type="button" onClick={() => window.location.reload()}>
          重新打开
        </button>
      </div>
    );
  }

  const renderGeneral = (tab?: ChatTab) => (
    <GeneralChatWorkspace
      accountId={accountId}
      homeHref={appHomeHref}
      initialConversationId={tab ? tab.conversationId : initialGeneralConversationId}
      onOpenRecentChat={openRecentChat}
      key={chatDraft.revision}
      initialDraft={tab?.draft ?? chatDraft.text}
      onChangeChatScope={changeChatScope}
      courses={launchCourses}
      onCreateCourse={() => setCreatingCourse(true)}
      onCreateCourseChat={(id) => openCourse(id)}
      onOpenCourseTool={(id, page) => void openRecentCourse(id, { page })}
      responseStrength={responseStrength}
    />
  );

  const renderCourse = (
    workspace: LocalCourseWorkspace,
    tab?: ChatTab,
    refresh = refreshWorkspace,
  ) => (
    <CourseWorkspace
      accountId={accountId}
      teacherAccount={accountRole === 'TEACHER'}
      settingsRole={courseSettingsRole(accountRole, courseMeta[workspace.course.id])}
      studentRecords={
        studentClassroomEnabled
          ? {
              state: studentClassroom,
              openSession: (id) => {
                cancelPendingNavigation();
                setClassroomVisit((visit) => visit + 1);
                setClassroomTarget(id);
                setGlobalPage('classroom');
              },
            }
          : undefined
      }
      chatHomeRef={tab ? undefined : chatHomeRef}
      onProblemBankVisibilityChange={tab ? undefined : setWorkspaceBankVisible}
      homeHref={appHomeHref}
      onOpenRecentChat={openRecentChat}
      key={`${workspace.course.id}:${launchRevision}`}
      initialDraft={tab?.draft ?? chatDraft.text}
      onChangeChatScope={changeChatScope}
      workspace={workspace}
      backendLabel={backendLabel}
      courses={launchCourses}
      onBack={openChat}
      onCreateCourse={browserApp ? () => setCreatingCourse(true) : undefined}
      onNewChat={browserApp ? () => openGeneralChat() : undefined}
      onSwitchCourse={(courseId) => void openRecentCourse(courseId)}
      onCreateCourseChat={(id) => openCourse(id)}
      onOpenCourseTool={(id, page) => void openRecentCourse(id, { page })}
      initialConversationId={tab ? tab.conversationId : initialConversationId}
      initialPage={tab ? tab.page : initialPage}
      newEventDate={tab ? undefined : newEventDate}
      calendarDate={tab ? undefined : calendarDate}
      onOpenProblemBank={openProblemBank}
      gameInvite={gameInvite}
      linkedPractice={tab ? undefined : linkedPractice}
      onOpenPractice={
        tab ? (launch, back) => startPractice(launch, workspace.problems, back) : openPractice
      }
      problemChatRequest={
        !tab && problemChatRequest?.attachment.courseId === workspace.course.id
          ? problemChatRequest
          : null
      }
      onProblemChatHandled={(id) =>
        setProblemChatRequest((current) => (current?.id === id ? null : current))
      }
      onWorkspaceChanged={refresh}
    />
  );

  let content: ReactNode = null;
  if (surface === 'launch') {
    content = (
      <div className="launch-state launch-state-light">
        {launchCourses.length ? (
          <>
            <GlassSpinner size={23} />
            <strong>正在打开聊天</strong>
            {error ? <p role="alert">{error}</p> : null}
            <button type="button" onClick={() => window.location.reload()}>
              重新载入
            </button>
          </>
        ) : (
          <div className="launch-empty">
            <LearningEmptyState
              title="还没有课程"
              action={
                browserApp
                  ? {
                      label: '新建课程',
                      icon: <img src={marbleImages.purple} alt="" />,
                      onClick: () => setCreatingCourse(true),
                    }
                  : {
                      label: '去商城挑一门',
                      icon: <img src={marbleImages.blue} alt="" />,
                      onClick: () => setGlobalPage('store'),
                    }
              }
            />
            <div className="launch-empty-links">
              {browserApp ? (
                <button type="button" onClick={() => setGlobalPage('store')}>
                  商城
                </button>
              ) : null}
              <button type="button" onClick={() => setGlobalPage('profile')}>
                我的
              </button>
              <button type="button" onClick={() => window.location.reload()}>
                重新载入
              </button>
            </div>
          </div>
        )}
      </div>
    );
  } else if (surface === 'general') {
    content = renderGeneral();
  } else if (!workspace || workspace.course.id !== selectedCourseId) {
    content = (
      <div className="launch-state launch-state-light">
        <span className="launch-orb">
          <GlassSpinner size={23} />
        </span>
        <strong>正在打开课程</strong>
      </div>
    );
  } else if (surface === 'problem-bank') {
    content = (
      <div className="native-course-subview is-bank-active">
        <StandaloneProblemBank
          workspace={workspace}
          canManageDrafts={
            canAdmin ||
            (accountRole === 'TEACHER' && courseMeta[workspace.course.id]?.accessRole === 'owner')
          }
          onBack={backFromProblemBank}
          preferredLanguage={readCoursePreferences(accountId, workspace.course.id).language}
          onUpload={() => void openRecentCourse(workspace.course.id, { page: 'materials' })}
          onContentChanged={async () => {
            await syncCourseProblems(await getLocalRepository(), workspace.course.id);
            await refreshWorkspace();
          }}
        />
      </div>
    );
  } else if (surface === 'notebook-library') {
    content = (
      <div className="native-course-subview">
        <NotebookLibraryPage workspace={workspace} onBack={backFromNotebookLibrary} />
      </div>
    );
  } else {
    content = renderCourse(workspace);
  }

  const showingBank = surface === 'problem-bank' || (surface === 'course' && workspaceBankVisible);
  const navigation: AppNavigation = {
    active:
      globalPage === 'profile'
        ? 'settings'
        : (globalPage ?? (showingBank ? 'problem-banks' : 'chat')),
    onOpenProblemBanks: () => {
      cancelPendingNavigation();
      setGlobalPage('problem-banks');
    },
    avatarUrl: avatarTheme.avatarUrl,
    onOpenCalendar: () => setGlobalPage('calendar'),
    onOpenStore: () => setGlobalPage('store'),
    // 手机屏幕太小玩不了，只在 iPad、电脑和网页版放入口。
    onOpenGame: phoneLayout ? undefined : openGame,
    gameHint: gameStudy.hint,
    onOpenSettings: () => setGlobalPage('profile'),
    onOpenClassroom: classroomEnabled
      ? () => {
          cancelPendingNavigation();
          setClassroomVisit((visit) => visit + 1);
          setClassroomTarget(null);
          setGlobalPage('classroom');
        }
      : undefined,
    assistantCourseId,
    onOpenTeach:
      classroomEnabled && canTeach
        ? () => {
            cancelPendingNavigation();
            setGlobalPage('teach');
          }
        : undefined,
    onOpenAdmin: canAdmin ? () => setGlobalPage('admin') : undefined,
    onManageCourse: platformAvailable()
      ? (course, action) => setManagedCourse({ course, action })
      : undefined,
  };

  const removeCourse = async (course: LocalCourseSummary) => {
    setRemovingCourse(true);
    try {
      await deleteNativeCourse(course.id);
      if (course.id === PLATFORM_TUTORIAL_COURSE_ID) completeOnboardingStep('delete');
      await loadCourses();
      setManagedCourse(null);
      if (course.id === selectedCourseId) {
        // 删掉的是正在看的课：回到上次的其他课，没有就回到普通聊天。
        setSelectedCourseId(null);
        setWorkspace(null);
        setSurface('launch');
      }
      setToast(`已删除「${course.courseCode || course.name}」`);
    } catch (cause) {
      setManagedCourse(null);
      setToast(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRemovingCourse(false);
    }
  };

  return (
    <AppNavigationContext.Provider value={navigation}>
      <main
        className={`syntara-native-shell${compactLayout ? '' : ' has-global-navigation'}${avatarTheme.themed ? ' has-avatar-theme' : ''}`}
        style={avatarTheme.style}
      >
        {compactLayout ? null : (
          <AppNavigationRail
            {...navigation}
            onOpenChat={() => {
              cancelPendingNavigation();
              if (practiceExpanded) minimizePractice();
              setInitialPage(undefined);
              chatHomeRef.current?.();
              if (surface === 'general' || surface === 'launch') setGlobalPage(null);
              else openChat();
            }}
          />
        )}
        <div className="app-chat-surface" inert={globalPage !== null || practiceExpanded}>
          <ChatWorkspaceShell enabled={!phoneLayout} onLocalNavigation={cancelPendingNavigation}>
            {surface === 'general' ||
            (surface === 'course' && workspace?.course.id === selectedCourseId) ? (
              <ChatDesk
                key={chatDraft.revision}
                courseId={selectedCourseId}
                courses={launchCourses}
                workspace={workspace}
                refresh={refreshWorkspace}
                allowed={(id) =>
                  id
                    ? launchCourses.some((c) => c.id === id)
                    : browserApp || canTeach || surface === 'general'
                }
                render={(tab, data, refresh) =>
                  data ? renderCourse(data, tab, refresh) : renderGeneral(tab)
                }
              >
                {content}
              </ChatDesk>
            ) : (
              content
            )}
          </ChatWorkspaceShell>
        </div>
        {practiceSession ? (
          <PracticeOverlay
            key={practiceSession.id}
            onClose={minimizePractice}
            minimized={practiceMinimized}
            onRestore={() => setPracticeMinimized(false)}
            onDismiss={() => {
              setPracticeSession(null);
              setPracticeMinimized(false);
            }}
          >
            <ProblemPracticePage
              problems={practiceSession.problems}
              launch={practiceSession.launch}
              onBack={minimizePractice}
              onMinimize={minimizePractice}
              onAskAgent={phoneLayout ? undefined : askAgentInCourseChat}
              gameInvite={gameInvite}
            />
          </PracticeOverlay>
        ) : null}
        {managedCourse?.action === 'publish' ? (
          <CoursePublishDialog
            courseId={managedCourse.course.id}
            onClose={() => setManagedCourse(null)}
            onPublished={async () => {
              await loadCourses(selectedCourseId ?? undefined);
              await refreshWorkspace();
              setManagedCourse(null);
            }}
          />
        ) : managedCourse?.action === 'edit' ? (
          <CreateCourseDialog
            editing={{
              name: managedCourse.course.name,
              description: managedCourse.course.description,
            }}
            createCourse={async (name, description) => {
              await editNativeCourse({ courseId: managedCourse.course.id, name, description });
              return { id: managedCourse.course.id };
            }}
            onCancel={() => setManagedCourse(null)}
            onCreated={async () => {
              // The synced profile must reach local storage before reloading the open course.
              await loadCourses(selectedCourseId ?? undefined);
              if (selectedCourseId === managedCourse.course.id)
                await loadWorkspace(selectedCourseId);
              setManagedCourse(null);
            }}
          />
        ) : managedCourse ? (
          <PhoneConfirm
            title={`删除「${managedCourse.course.courseCode || managedCourse.course.name}」？`}
            message={
              courseMeta[managedCourse.course.id]?.accessRole === 'enrolled'
                ? '只是从你的课程里移走，以后还能去商城加回来。'
                : '课程里的笔记、题目和聊天会一起删掉，无法恢复。'
            }
            confirmLabel="删除"
            destructive
            busy={removingCourse}
            confirmOnboarding={
              managedCourse.course.id === PLATFORM_TUTORIAL_COURSE_ID
                ? 'course-delete-confirm'
                : undefined
            }
            onConfirm={() => void removeCourse(managedCourse.course)}
            onCancel={() => setManagedCourse(null)}
          />
        ) : null}
        {creatingCourse ? (
          <CreateCourseDialog
            onCancel={() => setCreatingCourse(false)}
            onCreated={async (id) => {
              completeOnboardingStep('course');
              await loadCourses(id);
              setCreatingCourse(false);
              openCourse(id);
              guideCourseCreated(id);
            }}
          />
        ) : null}

        {surface !== 'launch' && switchingCourse && workspace ? (
          <div className="course-switch-progress" role="status">
            <GlassSpinner size={14} />
            正在切换课程
          </div>
        ) : null}

        {globalPage ? (
          <div className="native-global-page" inert={practiceExpanded}>
            {globalPage === 'problem-banks' ? (
              <CourseProblemBanksPage
                courses={launchCourses}
                onBack={() => setGlobalPage(null)}
                onOpenCourse={(id) => openCourse(id, undefined, { page: 'problems' })}
              />
            ) : globalPage === 'calendar' ? (
              <>
                <GlobalCalendarApp
                  courses={launchCourses}
                  events={globalEvents}
                  onOpenCourse={(id, date, createEvent) =>
                    void openRecentCourse(id, { page: 'calendar', date, createEvent })
                  }
                  onBack={() => setGlobalPage(null)}
                />
                {calendarLoading ? (
                  <div className="native-global-status" role="status">
                    正在读取课程安排…
                  </div>
                ) : calendarError ? (
                  <div className="native-global-status" role="alert">
                    {calendarError}
                    <button
                      type="button"
                      onClick={() => setCalendarRevision((revision) => revision + 1)}
                    >
                      重试
                    </button>
                  </div>
                ) : null}
              </>
            ) : globalPage === 'teach' && canTeach ? (
              <TeachPage
                key={assistantCourseId ?? 'teaching'}
                assistantCourseId={assistantCourseId}
                onBack={() => setGlobalPage(null)}
                onCourseChanged={async () => {
                  await loadCourses();
                  await refreshWorkspace();
                }}
              />
            ) : globalPage === 'classroom' ? (
              <ClassroomPage
                key={classroomVisit}
                teacherOnly={teacherClassroomOnly}
                assignedCourseIds={assignedClassroomCourseIds}
                courses={launchCourses.filter(
                  (course) => !teachesCourse(accountRole, courseMeta[course.id]),
                )}
                state={studentClassroom}
                onState={classroom.setState}
                initialSessionId={classroomTarget}
                onBack={() => setGlobalPage(null)}
                onJoinedCourse={async (courseId) => {
                  if (!courses.some((course) => course.id === courseId)) await loadCourses();
                }}
                onOpenProblem={openClassroomProblem}
              />
            ) : globalPage === 'admin' ? (
              <AdminPage onBack={() => setGlobalPage(null)} />
            ) : globalPage === 'game' ? (
              <GamePage
                onBack={compactLayout ? () => setGlobalPage(null) : undefined}
                onOpenPractice={navigation.onOpenProblemBanks}
              />
            ) : globalPage === 'store' ? (
              <StorePage
                onBack={() => setGlobalPage(null)}
                onJoined={(id) => loadCourses(id)}
                onOpenCourse={(id) => {
                  setGlobalPage(null);
                  void openRecentCourse(id);
                }}
              />
            ) : (
              <PhoneProfilePage
                courses={launchCourses}
                currentCourseId={selectedCourseId ?? ''}
                currentCourseAvatarUrl={
                  workspace
                    ? resolveNativeCourseAvatar(workspace.course.id, workspace.course.courseCode)
                    : ''
                }
                conversationCount={launchCourses.reduce(
                  (sum, course) => sum + course.conversationCount,
                  0,
                )}
                responseStrength={responseStrength}
                onResponseStrengthChange={(strength) => {
                  setResponseStrength(strength);
                  try {
                    localStorage.setItem('syntara.phone.response-strength.v1', strength);
                  } catch {
                    /* Retain the session preference. */
                  }
                }}
                onOpenCourseJar={(id) => void openRecentCourse(id, { page: 'memory' })}
                onBack={() => setGlobalPage(null)}
              />
            )}
          </div>
        ) : null}

        {studentClassroomEnabled &&
        globalPage !== 'classroom' &&
        !practiceExpanded &&
        studentClassroom.sessions[0]?.id !== dismissedClassroomId ? (
          <ClassroomLiveBadge
            sessions={studentClassroom.sessions}
            abovePractice={Boolean(practiceSession && practiceMinimized)}
            onDismiss={() => setDismissedClassroomId(studentClassroom.sessions[0]?.id ?? null)}
            onOpen={() => {
              setClassroomTarget(studentClassroom.sessions[0]?.id ?? null);
              setGlobalPage('classroom');
            }}
          />
        ) : null}

        {gameStudy.prompt ? (
          <GameNudge
            key={gameStudy.prompt.key}
            kind={gameStudy.prompt.kind}
            eyebrow={gameStudy.prompt.eyebrow}
            title={gameStudy.prompt.title}
            onPlay={playGame}
            onDismiss={gameStudy.markSeen}
          />
        ) : null}

        {!canTeach && (
          <>
            <OnboardingCoach courses={courses} />
            <SpeedupPhoneDialog courseCount={courses.length} />
          </>
        )}

        {toast ? <NativeToast title={toast} /> : null}
      </main>
    </AppNavigationContext.Provider>
  );
}

function App() {
  return (
    <>
      <div className="native-window-drag-region" data-tauri-drag-region aria-hidden />
      <NativeAuthGate>
        {(user) => (
          <AuthenticatedApp
            key={user ? `${user.id}:${user.role}` : 'preview'}
            accountId={user?.id ?? null}
            accountRole={user?.role ?? null}
          />
        )}
      </NativeAuthGate>
    </>
  );
}

export default App;
