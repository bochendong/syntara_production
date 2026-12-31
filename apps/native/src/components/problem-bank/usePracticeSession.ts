import { createTeacherPracticeStore } from '../../data/teacher-practice-store';
import { bindPracticeFields } from './practice-fields';
import {
  classroomDraftAccount,
  classroomProblemDocument,
} from '../../data/classroom-practice-scope';
import { editorAttempts } from '../../data/practice-editor';
import { createPracticeMilestones } from '../../lib/practice-milestones';
import { type PracticeCelebrationSnapshot } from './PracticeCelebration';
import {
  practiceGameEvents,
  type PracticeGameBanner,
  type PracticeGameReward,
  type PracticeGameStatus,
} from '../../lib/practice-game-notify';
import { prepareProblemHandwriting } from '../../data/handwriting-answer';
import type { AnswerInk, InkSubmission } from './word-ink-answer';
import { matchesGradedChoice } from './word-attempt-data';
import { answerDiagram } from '../../data/answer-diagram';
import { writtenGrid, writtenGridText } from './written-grid';
import { bankResetTimes } from '../../data/problem-bank-round';
import {
  clearHandwritingDrafts,
  handwritingDraftKey,
  type TemporaryInk,
} from '../../data/handwriting-draft';
import { untouchedHandoutCode, emptyCodeSlotParts } from '../../data/code-slot-submission';
import {
  fillBlankPrompt,
  inlinePythonBlanks,
} from '../../../../../lib/problem-bank/fill-blank-presentation';
import { useBackDismiss } from '../../lib/use-back-dismiss';
import {
  codePassedPublicTests,
  codeReadyToSubmit,
  type PublicTestReceipt,
} from '../../data/public-test-gate';
import type { PhotoAnswerImage } from '../../data/local-problem-grading';
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  answerHasContent,
  restoreProblemAnswer,
  problemIsCode,
  problemPublicContent,
  problemStem,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import {
  isMultipartProblem,
  multipartParts,
  partAnswerHasContent,
  partDraftIsDirty,
  partBlankIds,
  type LocalPartAnswer,
} from '../../data/multipart-problem';
import {
  gradeNativeCode,
  getNativeHiddenTests,
  runNativeHiddenTests,
  type NativeDeviceUser,
  type RevealedHiddenTests,
} from '../../data/platform-api-client';
import { queueProblemAttempt, syncProblemAttempts } from '../../data/problem-sync';
import { subscribeVisibleRefresh } from '../../lib/visible-refresh';
import { getLocalRepository } from '../../data/repository';
import { accountStorageKey } from '../../data/browser-runtime';
import { loadNativeAuthSession, subscribeNativeAuth } from '../../data/native-auth';
import { teachesCourse } from '../../lib/platform-course-meta';
import { usePlatformCourseMeta } from '../../lib/use-platform-course-meta';
import { useCourseLayers } from '../../lib/course-layers';
import {
  problemCodeDraftKey,
  readProblemCodeDraftRecord,
  saveProblemCodeDraft,
} from '../../data/problem-code-draft';
import { runPythonDebug } from '../../data/python-debug-runner';
import type { LocalProblem, LocalProblemDocument } from '../../domain/models';
import { isRacketLanguage } from '../../../../../lib/problem-bank/racket-editor';
import type { ServerCodeTestRun } from './native-code-tests';
import type { BrowserScriptResult } from '../../../../../lib/client/browser-python';
import { Csc108TestDesignAnswer } from './csc108-test-design';
import {
  csc108TestDesignStem,
  isCsc108TestDesign,
} from '../../../../../lib/problem-bank/csc108-test-design';
import { NativeTableAnswer } from './native-table-answer';
import { racketBooleanTable } from './word-racket-choices';
import { racketAnswerSpec } from '../../../../../lib/problem-bank/racket-answer';
import {
  codeSlotTemplateFor,
  migrateScriptedInputDraft,
} from '../../../../../lib/problem-bank/code-slots';
import type { NotebookCodeSlot } from '../../../../../lib/problem-bank/schema';
import { type PythonDebugResult } from './PythonRunOutput';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import { asCodeContent } from './problem-presentation';
import type { ProblemBankLaunch } from '../ProblemBankPage';
import { adjacentPracticeProblem } from '../../data/problem-practice-scope';
import { notifyProblemProgress, useProblemStatuses, type ProblemStatus } from './answer-sheet';
import { activeResponse, paperEdition, formatEdition } from './ut/edition';
import { hasWordReference } from '../handout/AnswerHeading';
import { wordAnswerSnapshot } from '../handout/WrittenAnswer';
import { wordPartLayout } from './word-part-layout';
import { useExamWord, useAfterWordSave, type createExamDrafts } from './use-exam-word';
import { wordMemoryView } from './word-memory-view';
import { wordFieldsFor } from './word-fields';
import { nextChoice } from './WordReviewPanels';
import { wordSolutionContent, wordSolutionProblem } from './word-solution-data';
import {
  usePartFormulaEditor,
  type PartFormulaHandle,
} from '../../../../../lib/problem-bank/use-part-formula-editor';
import { type PartCodeRun } from './multipart-practice';
import { submissionFeedback, type SubmissionFeedback } from '../../lib/submission-feedback';
import { syncAppMemories } from '../../data/course-sync';
import { problemSolution } from '../../lib/problem-solution';
import {
  problemLearningAttempt,
  saveProblemLearningSnapshot,
  type ProblemLearningEvent,
} from '../../data/problem-learning-snapshot';
import { problemCoachText, problemCoachTextForSend } from './ProblemAgentCoach';
import type { ProblemChatAttachment } from '../../lib/problem-chat';
import type { ProblemCoachMove } from '../../../../../lib/problem-bank/problem-coach';
import {
  problemDisplayLanguage,
  hasBilingualProblem,
  localizeProblem,
  type ProblemContentLanguage,
} from '../../lib/problem-language';
import { type HandoutPractice } from '../../data/handout-exam';
import { handoutPartRecords, submitHandoutParts } from '../../data/handout-multipart';
import {
  draftNotice,
  gradeAndSaveAnswer,
  gradeAndSaveParts,
  latestPartState,
  recordValue,
  type SubmissionProgress,
} from './practice-grading';

export type ProblemPracticePageProps = {
  courseName?: string;
  canEditMaterials?: boolean;
  /** Unreleased questions have no platform identity. Keep all work in this window. */
  draftPreview?: boolean;
  onEditDraft?: () => void;
  handout?: HandoutPractice & {
    drafts: ReturnType<typeof createExamDrafts>;
    scope: string;
    initialPart?: string;
  };
  problems: LocalProblem[];
  launch: ProblemBankLaunch;
  onBack: () => void;
  embedded?: boolean;
  onProblemChange?: (problem: LocalProblem) => void;
  onLanguageChange?: (language: ProblemContentLanguage) => void;
  onMinimize?: () => void;
  /** iPad/桌面：「问 Agent」把这道题交给课程主聊天。没有时不显示按钮。 */
  onAskAgent?: (attachment: ProblemChatAttachment, move: ProblemCoachMove) => void;
  /**
   * 做题时的游戏通知：顶部积分条、每题「+N」、够抽了横幅、连续学习解锁弹窗，
   * 以及庆祝卡片上的「去玩一把」。手机、老师试做和上课做题时不传或不显示。
   */
  gameInvite?: {
    onPlay: () => void;
    /** 做对一道之前没做对过的题：App 去服务器重新拿游戏状态。 */
    onPassed?: () => void;
    /** 横幅或弹窗已经给学生看过：App 外面的同类提示就不再弹。 */
    onNoticeSeen?: () => void;
    /** 服务器给的游戏状态；还没拿到是 null。 */
    status?: PracticeGameStatus | null;
    points?: number;
    hint?: string | null;
  };
  loadHiddenTests?: (problemId: string, part?: string) => Promise<RevealedHiddenTests>;
  teacherPracticeStore?: ReturnType<typeof createTeacherPracticeStore>;
  /** A preview picker must flush the current Word sheet before switching questions. */
  previewNavigationRef?: Ref<(id: string) => void>;
  previewPicker?: (before: (action: () => void) => void) => ReactNode;
  previewSubmission?: {
    attempts: ReadonlyMap<string, LocalProblemDocument['attempts'][number]>;
    reference?: string;
    toggleReference: (label: string) => void;
  };
  /** Read-only demo rows. Never restore these as answers or count them as progress. */
  previewHistory?: ReadonlyMap<string, LocalProblemDocument['attempts']>;
  /** Offline samples may have a different chart and example feedback in each language. */
  previewLocales?: Partial<
    Record<
      ProblemContentLanguage,
      {
        problems: LocalProblem[];
        history: ReadonlyMap<string, LocalProblemDocument['attempts']>;
      }
    >
  >;
  renderClassroomStats?: (problemId: string) => ReactNode;
  showClassroomStatsInitially?: boolean;
};

export type RightTab = 'answer' | 'code' | 'tests' | 'history' | 'solution' | 'stats';
type WordReview =
  | { kind: 'editing'; problemId: string }
  | { kind: 'graded'; problemId: string; id: string }
  | { kind: 'history'; problemId: string; id?: string }
  | { kind: 'solution'; problemId: string };

const PANE_RATIO_KEY = 'syntara.practice-pane-ratio';
const clampPaneRatio = (value: number) => Math.min(75, Math.max(25, value));

function readPaneRatio() {
  try {
    const stored = window.localStorage.getItem(PANE_RATIO_KEY);
    const value = stored === null ? 50 : Number(stored);
    return Number.isFinite(value) ? clampPaneRatio(value) : 50;
  } catch {
    return 50;
  }
}

function useStackedPanes() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  useEffect(() => (element ? bindPracticeFields(element) : undefined), [element]);
  const [stacked, setStacked] = useState(() => window.matchMedia('(max-width: 980px)').matches);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      // Hidden document tabs have no width. Keep their answer mode until shown again.
      if (entry.contentRect.width > 0) setStacked(entry.contentRect.width <= 980);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [stacked, setElement, element] as const;
}
function useQuestionTurn(root: HTMLElement | null, index: number, loading: boolean) {
  const lastIndex = useRef(index);
  useLayoutEffect(() => {
    const direction = Math.sign(index - lastIndex.current);
    if (!loading) lastIndex.current = index;
    if (!root || !direction || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const sheet = root.querySelector('.bank-surface .wl-scroll, .native-problem-practice-panes');
    if (!sheet?.animate || sheet.querySelector('.bank-grid-opening')) return;
    // Let the old sheet move out while reading, without delaying a fast load.
    const rest = { transform: 'translateX(0)', opacity: 1 };
    const animation = loading
      ? sheet.animate([rest, { transform: `translateX(${direction * -10}px)`, opacity: 0.45 }], {
          duration: 115,
          easing: 'ease-out',
          fill: 'forwards',
        })
      : sheet.animate([{ transform: `translateX(${direction * 20}px)`, opacity: 0.35 }, rest], {
          duration: 210,
          easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)',
        });
    return () => animation.cancel();
  }, [root, index, loading]);
}

export function usePracticeSession({
  canEditMaterials,
  problems: courseProblems,
  launch: requestedLaunch,
  draftPreview = false,
  embedded = false,
  onProblemChange,
  onLanguageChange,
  onAskAgent,
  gameInvite,
  loadHiddenTests,
  teacherPracticeStore,
  previewNavigationRef,
  handout: requestedHandout,
  previewHistory,
  previewLocales,
  renderClassroomStats,
  showClassroomStatsInitially = false,
}: ProblemPracticePageProps) {
  const handout = draftPreview ? undefined : requestedHandout;
  const launch = useMemo(
    () =>
      draftPreview
        ? { ...requestedLaunch, teacherPreview: true, classSessionId: undefined }
        : requestedLaunch,
    [draftPreview, requestedLaunch],
  );
  // A workspace refresh replaces the course objects. Keep this tab's snapshot
  // so the document loading effect won't overwrite an in-progress answer.
  const [openedProblems] = useState(courseProblems);
  const problems = embedded ? openedProblems : courseProblems;
  const lessonStore = handout?.store;
  const initialHandoutPart = handout?.initialPart;
  const previewStore = useMemo(
    () =>
      draftPreview
        ? createTeacherPracticeStore(problems)
        : (lessonStore ??
          (launch.teacherPreview
            ? (teacherPracticeStore ?? createTeacherPracticeStore(problems))
            : null)),
    [draftPreview, launch.teacherPreview, problems, teacherPracticeStore, lessonStore],
  );
  const [previewDraftScope] = useState(
    () => handout?.scope ?? `teacher-preview:${crypto.randomUUID()}`,
  );
  // Each launch owns its round, including while its document tab is in the background.
  const [mistakeRoundId] = useState(() => (launch.freshRound ? crypto.randomUUID() : undefined));
  const [temporaryInk] = useState<TemporaryInk | undefined>(() =>
    mistakeRoundId || draftPreview ? new Map() : undefined,
  );
  const roundDrafts = useRef(
    new Map<
      string,
      {
        answer: LocalProblemAnswer;
        parts: Record<string, LocalPartAnswer>;
      }
    >(),
  );
  const [languageChoice, setLanguageChoice] = useState<ProblemContentLanguage | undefined>(
    launch.language,
  );
  function chooseLanguage(value: ProblemContentLanguage) {
    setLanguageChoice(value);
    onLanguageChange?.(value);
  }
  const problemMap = useMemo(
    () => new Map(problems.map((problem) => [problem.id, problem])),
    [problems],
  );
  const orderedIds = useMemo(
    () => launch.problemIds.filter((id) => problemMap.has(id)),
    [launch.problemIds, problemMap],
  );
  const [currentId, selectId] = useState(
    orderedIds.includes(launch.initialProblemId) ? launch.initialProblemId : orderedIds[0],
  );
  const [holdQuestion, setHoldQuestion] = useState(false);
  const showProblem = useCallback(
    (id: string) => {
      const problem = problemMap.get(id);
      if (!problem || currentId === id) return;
      setHoldQuestion(true);
      setLoading(true);
      selectId(id);
      onProblemChange?.(problem);
    },
    [currentId, problemMap, onProblemChange],
  );
  const [document, setDocument] = useState<LocalProblemDocument | null>(null);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historySyncError, setHistorySyncError] = useState<string | null>(null);
  const [historySyncing, setHistorySyncing] = useState(false);
  const [historyVisibleCount, setHistoryVisibleCount] = useState(20);
  const [wordReview, setWordReview] = useState<WordReview | null>(null);
  const historyCursorInitialized = useRef(false);
  const textAnswerRef = useRef<HTMLTextAreaElement>(null);
  const partFormulaRef = useRef<PartFormulaHandle>(null);
  const [partNavigationTarget, setPartNavigationTarget] = useState<HTMLDivElement | null>(null);
  const [runAllTarget, setRunAllTarget] = useState<HTMLSpanElement | null>(null);
  const [partSelection, setPartSelection] = useState<{ problemId: string; label: string } | null>(
    null,
  );
  const [answer, setAnswer] = useState<LocalProblemAnswer | null>(null);
  const draftRef = useRef<{ key: string; code: string; dirty: boolean } | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const saveDraft = useCallback(() => {
    if (launch.teacherPreview || mistakeRoundId) return;
    const draft = draftRef.current;
    if (!draft?.dirty) return;
    try {
      saveProblemCodeDraft(window.localStorage, draft.key, draft.code);
      draft.dirty = false;
      setDraftError(null);
    } catch {
      setDraftError('代码草稿保存失败，请保留当前代码后重试。');
    }
  }, [launch.teacherPreview, mistakeRoundId]);
  useEffect(() => {
    window.addEventListener('pagehide', saveDraft);
    return () => window.removeEventListener('pagehide', saveDraft);
  }, [saveDraft]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!loading || !holdQuestion) return;
    const timer = window.setTimeout(() => setHoldQuestion(false), 250);
    return () => window.clearTimeout(timer);
  }, [loading, holdQuestion, currentId]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [handwritingReset, setHandwritingReset] = useState(0);
  const [drawingId, setDrawingId] = useState<string>();
  const [handwritingModes, setHandwritingModes] = useState<Record<string, boolean>>({});
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [reviewPart, setReviewPart] = useState<string>();
  const [partRevisions, setPartRevisions] = useState<Record<string, number>>({});
  const [resetPart, setResetPart] = useState<string>();
  const [resetConfirm, setResetConfirm] = useState(false);
  const publicTestReceipts = useRef(new Map<string, PublicTestReceipt>());
  const blockedCodePart = useRef<string | undefined>(undefined);
  const [publicTestRequired, setPublicTestRequired] = useState(false);
  useBackDismiss(publicTestRequired, () => setPublicTestRequired(false), 40);
  useBackDismiss(
    resetConfirm,
    () => {
      if (!snapshotBusy) setResetConfirm(false);
    },
    40,
  );
  const [revealedHiddenTests, setRevealedHiddenTests] = useState<
    Record<string, RevealedHiddenTests>
  >({});
  const [solutionSeen, setSolutionSeen] = useState(false);
  const [solutionError, setSolutionError] = useState<string | null>(null);
  const snapshotSequence = useRef(0);
  const [submissionProgress, setSubmissionProgress] = useState<SubmissionProgress | null>(null);
  const submitting = submissionProgress !== null;
  const beginSubmission = useCallback((sequence: number, labels: (string | undefined)[]) => {
    setSubmissionProgress(new Map(labels.map((label) => [label, 'submitting'] as const)));
    return (label?: string) => {
      if (sequence !== snapshotSequence.current) return;
      setSubmissionProgress((current) =>
        current?.has(label) ? new Map(current).set(label, 'grading') : current,
      );
    };
  }, []);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<RightTab>(
    showClassroomStatsInitially && renderClassroomStats ? 'stats' : 'answer',
  );
  const [leftTab, setLeftTab] = useState<'description' | 'output' | 'formulas'>('description');
  const [debugResult, setDebugResult] = useState<PythonDebugResult>({
    phase: 'idle',
    output: '',
    error: '',
  });
  const cancelDebugRef = useRef<(() => void) | null>(null);
  const [debugCode, setDebugCode] = useState('');
  const [debugInput, setDebugInput] = useState('');
  const debugSequence = useRef(0);
  const debugRunning = debugResult.phase === 'loading' || debugResult.phase === 'running';
  const [statuses, setStatuses, mistakes] = useProblemStatuses(
    problems[0]?.courseId ?? '',
    launch,
    launch.classSessionId,
    orderedIds,
    previewStore,
    launch.freshRound,
  );
  const [justGraded, setJustGraded] = useState<ProblemStatus | null>(null);
  const milestones = useRef(createPracticeMilestones());
  const [celebration, setCelebration] = useState<PracticeCelebrationSnapshot | null>(null);
  const [finish, setFinish] = useState<'hidden' | 'shown' | 'dismissed'>('hidden');
  /** 这次打开后交过的题；错题重做时只有这一轮每题都交过才算刷完。 */
  const roundAnswered = useRef(new Set<string>());
  // BankReader remounts for each question. Keep the visible rows in place and
  // reveal the new number without moving the paper, ribbon or keyboard focus.
  const sheetScrollTop = useRef(0);
  const revealCurrent = useRef<(() => void) | null>(null);
  // In split practice the grid stays mounted when the question changes.
  useLayoutEffect(() => {
    revealCurrent.current?.();
  }, [currentId]);
  const bindInlineSheet = useCallback((grid: HTMLDivElement | null) => {
    if (!grid) return;
    const reveal = () => {
      const cell = grid.querySelector<HTMLElement>('[aria-current="true"]');
      if (!cell || !grid.clientHeight) return;
      const top = cell.offsetTop;
      const bottom = top + cell.offsetHeight;
      if (top < grid.scrollTop) grid.scrollTop = top;
      else if (bottom > grid.scrollTop + grid.clientHeight)
        grid.scrollTop = bottom - grid.clientHeight;
    };
    revealCurrent.current = reveal;
    grid.scrollTop = sheetScrollTop.current;
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(grid);
    return () => {
      revealCurrent.current = null;
      sheetScrollTop.current = grid.scrollTop;
      observer.disconnect();
    };
  }, []);
  const [submissionNotice, setSubmissionNotice] = useState<SubmissionFeedback | null>(null);
  const [stackedPanes, practiceRef, practiceRoot] = useStackedPanes();
  const [partDrafts, setPartDrafts] = useState<Record<string, LocalPartAnswer>>({});
  const restoredAnswer = useRef<LocalProblemAnswer | null>(null);
  const [stemCollapsed, setStemCollapsed] = useState(true);
  const [paneRatio, setPaneRatio] = useState(readPaneRatio);
  const [resizing, setResizing] = useState(false);
  const panesRef = useRef<HTMLDivElement>(null);
  const statementId = useId();
  const handwritingHeaderId = useId();

  const resizePanes = useCallback((value: number) => {
    const pane = panesRef.current;
    const available = pane ? pane.clientWidth - 36 - 14 : 0;
    const minimum = available > 0 ? Math.max(25, (280 / available) * 100) : 25;
    const next = Math.min(100 - minimum, Math.max(minimum, clampPaneRatio(value)));
    setPaneRatio(next);
    try {
      window.localStorage.setItem(PANE_RATIO_KEY, String(next));
    } catch {
      // Resizing still works when browser storage is unavailable.
    }
  }, []);

  const resizeAtPointer = useCallback(
    (clientX: number) => {
      const pane = panesRef.current;
      if (!pane) return;
      const rect = pane.getBoundingClientRect();
      const available = rect.width - 36 - 14;
      if (available > 0) resizePanes(((clientX - rect.left - 18 - 7) / available) * 100);
    },
    [resizePanes],
  );

  const currentIndex = Math.max(0, orderedIds.indexOf(currentId));
  useQuestionTurn(practiceRoot, currentIndex, loading);
  const currentProblem = problemMap.get(currentId) || null;
  const [splitStudy, setSplitStudy] = useState(false);
  // Each question mounts a fresh reader, but the zoom mode belongs to this practice tab.
  const [zoom, setZoom] = useState(0);
  const paper = !splitStudy;
  useEffect(() => {
    if (paper && !loading) panesRef.current?.scrollTo(0, 0);
  }, [paper, loading, currentId]);
  useEffect(() => {
    if (paper && embedded && rightTab === 'history')
      panesRef.current?.querySelector('.pp-answer-header')?.scrollIntoView({ block: 'start' });
  }, [embedded, paper, rightTab]);
  const canSwitchLanguage = useMemo(
    () => !!currentProblem && hasBilingualProblem(currentProblem),
    [currentProblem],
  );
  const language = useMemo(
    () =>
      currentProblem
        ? problemDisplayLanguage(currentProblem, languageChoice ?? launch.preferredLanguage)
        : 'en-US',
    [currentProblem, languageChoice, launch.preferredLanguage],
  );
  const edition = useMemo(
    () => (currentProblem ? paperEdition(currentProblem, language) : null),
    [currentProblem, language],
  );
  const resetAt = currentProblem && bankResetTimes(currentProblem.courseId)[currentProblem.id];
  const draftScope = mistakeRoundId
    ? `mistake:${mistakeRoundId}`
    : launch.teacherPreview
      ? previewDraftScope
      : (launch.classSessionId ?? (resetAt ? `bank-round-${resetAt}` : undefined));
  const [practiceAccount, setPracticeAccount] = useState<NativeDeviceUser | null>(null);
  useEffect(() => {
    if (draftPreview) return;
    let useInitialSession = true;
    const unsubscribe = subscribeNativeAuth((session) => {
      useInitialSession = false;
      setPracticeAccount(session?.user ?? null);
    });
    void loadNativeAuthSession()
      .then((session) => {
        if (useInitialSession) setPracticeAccount(session?.user ?? null);
      })
      .catch(() => undefined);
    return () => {
      useInitialSession = false;
      unsubscribe();
    };
  }, [draftPreview]);
  const courseMeta = usePlatformCourseMeta()[currentProblem?.courseId ?? ''];
  const teacher = teachesCourse(practiceAccount?.role, courseMeta) ? practiceAccount : null;
  const courseLayers = useCourseLayers(currentProblem?.courseId ?? '');
  const returnedKeys =
    lessonStore && document?.problem.id === currentId
      ? document.attempts.find((attempt) => Array.isArray(attempt.result?.correctOptionIds))?.result
          ?.correctOptionIds
      : undefined;
  const previewLocale = launch.teacherPreview ? previewLocales?.[language] : undefined;
  const sourceProblem = previewLocale?.problems.find((p) => p.id === currentId) ?? currentProblem;
  const displayedProblem = useMemo(() => {
    if (!sourceProblem) return null;
    const localized = localizeProblem(sourceProblem, language);
    if (Array.isArray(returnedKeys) && returnedKeys.length)
      return { ...localized, grading: { ...localized.grading, correctOptionIds: returnedKeys } };
    return edition ? formatEdition(localized) : localized;
  }, [sourceProblem, language, edition, returnedKeys]);
  const chapterTitle = launch.title || displayedProblem?.chapterName || undefined;
  const total = orderedIds.length;
  const showGameInvite = gameInvite && !launch.classSessionId && !launch.teacherPreview;
  const gameStatus = showGameInvite ? (gameInvite.status ?? null) : null;
  // 每次服务器状态变了，跟上一次比：到账多少积分、是不是刚够抽、有没有新解锁。
  const [gameGain, setGameGain] = useState<{ id: number; points: number } | null>(null);
  const [gameBanner, setGameBanner] = useState<PracticeGameBanner | null>(null);
  const [gameReward, setGameReward] = useState<PracticeGameReward | null>(null);
  const lastGameStatus = useRef<PracticeGameStatus | null>(null);
  useEffect(() => {
    if (!gameStatus) return;
    const events = practiceGameEvents(lastGameStatus.current, gameStatus);
    lastGameStatus.current = gameStatus;
    if (events.gained > 0)
      setGameGain((previous) => ({ id: (previous?.id ?? 0) + 1, points: events.gained }));
    if (events.banner) setGameBanner(events.banner);
    if (events.reward) setGameReward(events.reward);
  }, [gameStatus]);
  useEffect(() => {
    if (!gameGain) return;
    const timer = window.setTimeout(() => setGameGain(null), 1800);
    return () => window.clearTimeout(timer);
  }, [gameGain]);
  const noticeSeen = gameInvite?.onNoticeSeen;
  useEffect(() => {
    if (gameBanner || gameReward) noticeSeen?.();
  }, [gameBanner, gameReward, noticeSeen]);
  const celebrateSubmission = useCallback(
    (problemId: string, status: ProblemStatus, nextStatuses: Map<string, ProblemStatus>) => {
      if (draftPreview) return;
      if (showGameInvite && status === 'passed' && statuses.get(problemId) !== 'passed')
        gameInvite.onPassed?.();
      const newlyPassed = milestones.current.record(problemId, statuses.get(problemId), status);
      if (newlyPassed === null) return;
      setCelebration({
        newlyPassed,
        passed: orderedIds.filter((id) => nextStatuses.get(id) === 'passed').length,
        attempted: orderedIds.filter((id) => nextStatuses.has(id)).length,
        total: orderedIds.length,
        title: chapterTitle || '这一组题',
      });
    },
    [draftPreview, chapterTitle, gameInvite, orderedIds, showGameInvite, statuses],
  );
  const dismissCelebration = () => {
    setCelebration(null);
    if (finish === 'shown') setFinish('dismissed');
  };

  const isCode = currentProblem ? problemIsCode(currentProblem) : false;
  const publicContent = useMemo(
    () => (displayedProblem ? problemPublicContent(displayedProblem) : {}),
    [displayedProblem],
  );
  const codeContent = isCode ? asCodeContent(publicContent) : null;
  const usesWorksheetChecklist = publicContent.codePracticeMode === 'design-checklist';
  const structuredRacket = racketAnswerSpec(publicContent);
  const structuredRacketDraftKey =
    currentProblem && !mistakeRoundId && !draftPreview
      ? problemCodeDraftKey(
          classroomDraftAccount(accountStorageKey('syntara.racket-answer-draft.v1'), draftScope),
          currentProblem.courseId,
          currentProblem.id,
        )
      : undefined;
  const codeLanguage = codeContent?.language ?? 'python';
  // 「记录」里代码的语言：分小问的大题取第一个代码小问的
  const historyCodeLanguage = isCode
    ? codeLanguage
    : ((Array.isArray(recordValue(publicContent).parts)
        ? (recordValue(publicContent).parts as unknown[])
        : []
      )
        .map((part) => recordValue(recordValue(part).content))
        .find((content) => content.type === 'code' && typeof content.language === 'string')
        ?.language as string | undefined);
  // Racket 在浏览器里跑不了：运行、公开测试和「自己试」都交给服务器判题器
  const serverRunsCode = isRacketLanguage(codeLanguage);
  const serverRunsPublicTests =
    serverRunsCode ||
    Boolean(publicContent.courseRubric) ||
    (Array.isArray(publicContent.assumedHelpers) && publicContent.assumedHelpers.length > 0);
  const codeSlots = codeContent
    ? codeSlotTemplateFor({
        starterCode: codeContent.starterCode,
        template: typeof publicContent.template === 'string' ? publicContent.template : undefined,
        slots: Array.isArray(publicContent.slots)
          ? (publicContent.slots as NotebookCodeSlot[])
          : undefined,
      })
    : null;
  const rawStem = displayedProblem ? problemStem(displayedProblem) : '';
  const isTestDesign = isCsc108TestDesign(currentProblem);
  const TableInput = isTestDesign ? Csc108TestDesignAnswer : NativeTableAnswer;
  const inlineBlanks = useMemo(
    () =>
      publicContent.type === 'fill_blank'
        ? inlinePythonBlanks({
            ...publicContent,
            stemTemplate: rawStem,
            ...(paper &&
            !publicContent.blankLayout &&
            Array.isArray(publicContent.blanks) &&
            /\x60{3}(?:py|python)\s/.test(rawStem)
              ? {
                  blankLayout: 'inline' as const,
                  blanks: publicContent.blanks.map(({ id, placeholder }) => ({
                    id,
                    placeholder,
                    answerKind: 'code_token' as const,
                  })),
                }
              : {}),
          })
        : null,
    [publicContent, rawStem, paper],
  );
  const memoryModel = useMemo(() => readProblemMemoryDiagram(publicContent), [publicContent]);
  const stem =
    displayedProblem?.type === 'fill_blank'
      ? inlineBlanks?.stem ||
        fillBlankPrompt(
          rawStem,
          Array.isArray(publicContent.blanks)
            ? publicContent.blanks.map((blank) => (blank as { id: string }).id)
            : [],
        )
      : isTestDesign
        ? csc108TestDesignStem(rawStem, language)
        : rawStem;
  const isMultipart = currentProblem ? isMultipartProblem(currentProblem) : false;
  const parts = useMemo(
    () => (displayedProblem && isMultipart ? multipartParts(displayedProblem) : []),
    [displayedProblem, isMultipart],
  );
  const attemptsForEditor = useMemo(
    () => editorAttempts(document, mistakeRoundId),
    [document, mistakeRoundId],
  );
  const savedParts = useMemo(() => latestPartState(attemptsForEditor), [attemptsForEditor]);
  const activePart =
    parts.find(
      (part) => partSelection?.problemId === currentId && part.label === partSelection.label,
    ) ??
    (paper ? parts[0] : undefined) ??
    parts.find(
      (part) =>
        savedParts.results.find((result) => result.label === part.label)?.status !== 'passed',
    ) ??
    parts[0];
  const writtenPart =
    activePart && ['short_answer', 'proof', 'calculation'].includes(activePart.type)
      ? activePart
      : null;
  const sheetPart = isMultipart ? activePart : undefined;
  const wordContent = useMemo(
    () => wordMemoryView(publicContent, language, 'paper'),
    [publicContent, language],
  );
  const wordParts = useMemo(
    () => parts.map((part) => wordPartLayout(part, language)),
    [parts, language],
  );
  const selectedPage = wordParts.find((layout) => layout.part === sheetPart);
  const fieldContent = selectedPage?.content ?? wordContent;
  const wordFields = useMemo(
    () =>
      selectedPage
        ? selectedPage.fields
        : !structuredRacket && !isTestDesign
          ? wordFieldsFor(fieldContent, language)
          : undefined,
    [structuredRacket, selectedPage, isTestDesign, fieldContent, language],
  );

  const writtenResponse =
    !structuredRacket && !wordFields && (sheetPart ? !!writtenPart : answer?.kind === 'text');
  const matrix = useMemo(
    () =>
      !isMultipart && writtenResponse && !handout
        ? writtenGrid(wordContent, sourceProblem?.publicContent.stem)
        : undefined,
    [isMultipart, writtenResponse, handout, wordContent, sourceProblem],
  );
  const drawing = useMemo(
    () =>
      sourceProblem && !handout && !isMultipart && writtenResponse
        ? answerDiagram(sourceProblem.publicContent)
        : undefined,
    [sourceProblem, handout, isMultipart, writtenResponse],
  );
  const handwritingModeKey = JSON.stringify([
    currentId,
    writtenPart?.label ?? '',
    handwritingReset,
  ]);
  const handwritingMode =
    !structuredRacket &&
    rightTab === 'answer' &&
    (paper || !stackedPanes) &&
    Boolean(handwritingModes[handwritingModeKey]);
  const activeAnswer: LocalProblemAnswer | null =
    answer?.kind === 'text' && !drawing ? activeResponse(answer, handwritingMode) : answer;
  const hasAnswer =
    answerHasContent(activeAnswer) &&
    !(
      activeAnswer?.kind === 'code' &&
      untouchedHandoutCode(codeSlots, activeAnswer.code, codeContent?.starterCode)
    );
  const emptyCodeParts = useMemo(() => emptyCodeSlotParts(parts, partDrafts), [parts, partDrafts]);
  const activeDraft = useCallback(
    (label: string, draft: LocalPartAnswer | undefined): LocalPartAnswer | undefined => {
      if (!draft || !('handwriting' in draft || 'text' in draft)) return draft;
      return activeResponse(
        draft,
        (paper || !stackedPanes) &&
          Boolean(handwritingModes[JSON.stringify([currentId, label, handwritingReset])]),
      );
    },
    [currentId, handwritingModes, handwritingReset, paper, stackedPanes],
  );
  const draftId = JSON.stringify([
    accountStorageKey('exam'),
    draftScope,
    currentProblem?.courseId,
    currentId,
    currentProblem?.updatedAt,
  ]);
  // Only remember answers edited in this tab. Opening a question must not pin
  // an outdated local attempt ahead of a later history synchronization.
  useEffect(() => {
    if (loading || !answer || document?.problem.id !== currentId) return;
    if (mistakeRoundId || answer !== restoredAnswer.current || Object.keys(partDrafts).length) {
      roundDrafts.current.set(draftId, { answer, parts: partDrafts });
    } else if (answer.kind === 'parts') roundDrafts.current.delete(draftId);
  }, [mistakeRoundId, loading, answer, document, currentId, draftId, partDrafts]);
  useEffect(() => {
    if (
      !lessonStore ||
      loading ||
      !answer ||
      (answer.kind === 'parts'
        ? !Object.keys(partDrafts).length
        : answer === restoredAnswer.current) ||
      document?.problem.id !== currentId
    )
      return;
    try {
      lessonStore.writeDraft(
        currentId,
        answer.kind === 'parts'
          ? { kind: 'parts', parts: { ...savedParts.answers, ...partDrafts } }
          : answer,
      );
      setDraftError(null);
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : '讲义作答未保存。');
    }
  }, [lessonStore, loading, answer, document?.problem.id, currentId, savedParts, partDrafts]);
  const wordKeyFor = (label?: string) =>
    handout && label === undefined ? currentId : JSON.stringify([draftId, label]);
  const wordKey = wordKeyFor();
  const answerGrid = !isMultipart
    ? (matrix?.table ?? (wordFields?.kind === 'table' ? wordFields.table : undefined))
    : undefined;
  const word = useExamWord(
    wordKey,
    (text, cells, wordDocx) => {
      setFeedback(null);
      setAnswer((current) => {
        if (current?.kind === 'table' && cells) return { ...current, cells, wordDocx };
        if (current?.kind !== 'text') return current;
        return {
          ...current,
          images: [],
          text: matrix && cells ? writtenGridText(matrix.table, cells) : text,
          wordDocx,
        };
      });
    },
    answerGrid,
    handout?.drafts,
    wordAnswerSnapshot,
  );
  const setCurrentId = useAfterWordSave(word.before, showProblem);
  const canJump = launch.teacherPreview && !snapshotBusy && !submitting && !photoBusy;
  useImperativeHandle(canJump ? previewNavigationRef : undefined, () => setCurrentId, [
    setCurrentId,
  ]);

  const activePartMemoryModel = useMemo(
    () => (activePart ? readProblemMemoryDiagram(activePart.content) : null),
    [activePart],
  );
  const solutionTab = rightTab === 'solution' && solutionSeen;
  const canShowWord =
    paper &&
    !loading &&
    (solutionTab ||
      rightTab === 'answer' ||
      (isCode && rightTab === 'code') ||
      (rightTab === 'tests' && (isCode || !!structuredRacket || sheetPart?.type === 'code'))) &&
    document?.problem.id === currentId &&
    (isMultipart ? !!sheetPart : !!answer);
  const review = canShowWord && wordReview?.problemId === currentId ? wordReview : null;
  const attempts = document?.problem.id === currentId ? document.attempts : undefined;
  // Bind the result to this exact submission, never a different history row or snapshot.
  const restoredChoice =
    canShowWord &&
    !review &&
    !previewStore &&
    !solutionTab &&
    answer?.kind === 'choice' &&
    matchesGradedChoice(attemptsForEditor[0], answer.selectedOptionIds);
  const graded =
    review?.kind === 'graded'
      ? attempts?.find((row) => row.id === review.id)
      : restoredChoice
        ? attemptsForEditor[0]
        : undefined;
  const readingHistory = review?.kind === 'history';
  const readingSolution =
    !!canShowWord && (solutionTab || (review?.kind === 'solution' && solutionSeen));
  const readingPaper = !!graded || readingHistory || readingSolution;
  const wordView = canShowWord && (!handwritingMode || readingPaper);
  const historyOpen = wordView ? readingHistory : rightTab === 'history';
  const examples =
    previewStore && (historyOpen || wordView)
      ? (previewLocale?.history ?? previewHistory)?.get(currentId)
      : undefined;
  // The picker and the paper must measure the same attempts for each part,
  // even before a student first opens history.
  const reviews = useMemo(() => {
    const byPart = new Map<
      string | undefined,
      {
        problem: LocalProblem;
        records: LocalProblemDocument['attempts'];
        exampleCount: number;
      }
    >();
    if (!displayedProblem || !wordView) return byPart;
    for (const part of parts.length ? parts : [undefined]) {
      const filter = (rows: LocalProblemDocument['attempts'] = []) =>
        part ? handoutPartRecords(rows, part.label, false) : rows;
      const samples = filter(examples);
      byPart.set(part?.label, {
        problem: wordSolutionProblem(displayedProblem, part),
        records: [...filter(attempts), ...samples],
        exampleCount: samples.length,
      });
    }
    return byPart;
  }, [displayedProblem, wordView, parts, attempts, examples]);
  const { records = [], exampleCount = 0 } = (readingHistory && reviews.get(reviewPart)) || {};
  const replay =
    graded ??
    (readingHistory ? records.find((item) => item.id === review.id) : undefined) ??
    records.find((item) => !item.result?.event) ??
    records[0];
  const reviewing = solutionTab || readingSolution || !!replay;
  function closeReview() {
    setSubmissionNotice(null);
    setWordReview({ kind: 'editing', problemId: currentId });
    setReviewPart(undefined);
    if (solutionTab) setRightTab(isCode ? 'code' : 'answer');
  }
  function showSolution() {
    if (canShowWord) setWordReview({ kind: 'solution', problemId: currentId });
    else setRightTab('solution');
  }
  function toggleHistory() {
    if (readingHistory) {
      closeReview();
    } else if (canShowWord) {
      word.before(() => {
        setSubmissionNotice(null);
        setWordReview({ kind: 'history', problemId: currentId });
      });
    } else {
      word.before(() => setRightTab(historyOpen ? (isCode ? 'code' : 'answer') : 'history'));
    }
  }
  const visibleLeftTab = handwritingMode ? 'description' : leftTab;
  const booleanTable = wordView ? racketBooleanTable(publicContent) : undefined;
  const activePartCode = activePart?.type === 'code' ? asCodeContent(activePart.content) : null;
  const activePartPrompt =
    activePart?.type === 'fill_blank'
      ? fillBlankPrompt(activePart.prompt, partBlankIds(activePart))
      : activePart?.prompt;
  const supportsFormulaReference =
    !structuredRacket &&
    (answer?.kind === 'text' ||
      (answer?.kind === 'blanks' && !memoryModel?.editable) ||
      (isMultipart &&
        Boolean(
          activePart &&
          !activePartMemoryModel?.editable &&
          ['short_answer', 'calculation', 'proof', 'fill_blank'].includes(activePart.type),
        )));
  const blankFormulaEditor = usePartFormulaEditor({
    disabled: submitting || snapshotBusy,
    onInsertText: (id, text) => {
      setAnswer((current) =>
        current?.kind === 'blanks'
          ? { ...current, blanks: { ...current.blanks, [id]: text } }
          : current,
      );
      setFeedback(null);
    },
  });
  const solution = useMemo(
    () =>
      !displayedProblem
        ? null
        : isCode
          ? wordSolutionContent(displayedProblem, language)
          : problemSolution(displayedProblem, language),
    [displayedProblem, language, isCode],
  );
  const previewCode =
    readingSolution && isCode && answer?.kind === 'code' ? solution?.code || undefined : undefined;
  const displayedCode = previewCode ?? (answer?.kind === 'code' ? answer.code : '');
  const setup =
    handout && typeof displayedProblem?.grading.pythonSetup === 'string'
      ? displayedProblem.grading.pythonSetup
      : '';
  const runnableCode = setup ? setup + '\n\n' + displayedCode : displayedCode;

  useEffect(() => {
    debugSequence.current += 1;
    cancelDebugRef.current?.();
    cancelDebugRef.current = null;
    setDebugResult({ phase: 'idle', output: '', error: '' });
    setDebugInput('');
    return () => {
      debugSequence.current += 1;
      cancelDebugRef.current?.();
      cancelDebugRef.current = null;
    };
  }, [currentId]);

  /** 服务器整段运行（Racket）：返回和浏览器运行相同的结构。 */
  const serverRunCode = async (code: string): Promise<BrowserScriptResult> => {
    if (!currentProblem) return { stdout: '', error: '题目不可用，请重试。', files: [] };
    try {
      const reply = await gradeNativeCode({
        teacherPreview: launch.teacherPreview,
        courseId: currentProblem.courseId,
        problemId: currentProblem.id,
        attemptId: `run_${crypto.randomUUID().replace(/-/g, '')}`,
        code,
        language,
        mode: 'run',
        target: 'code',
      });
      const stdout = typeof reply.result.stdout === 'string' ? reply.result.stdout : '';
      const error =
        typeof reply.result.error === 'string'
          ? reply.result.error
          : reply.status === 'error'
            ? reply.result.feedback || '运行失败，请重试。'
            : null;
      return { stdout, error, files: [] };
    } catch (cause) {
      return {
        stdout: '',
        error: cause instanceof Error ? cause.message : String(cause),
        files: [],
      };
    }
  };
  const serverRunPublicTests: ServerCodeTestRun = async (code) => {
    if (!currentProblem) return null;
    const reply = await gradeNativeCode({
      teacherPreview: launch.teacherPreview,
      courseId: currentProblem.courseId,
      problemId: currentProblem.id,
      attemptId: `run_${crypto.randomUUID().replace(/-/g, '')}`,
      code,
      language,
      mode: 'run',
    });
    const cases = Array.isArray(reply.result.publicCases)
      ? reply.result.publicCases.map(recordValue)
      : [];
    const summary = recordValue(reply.result.publicSummary);
    return {
      feedback: reply.result.feedback,
      total: typeof summary.total === 'number' ? summary.total : undefined,
      cases: cases.map((item) => {
        const detail = String(item.error ?? item.actual ?? '').trim();
        return {
          id: String(item.id ?? ''),
          passed: item.passed === true,
          detail: detail ? detail.split('\n').pop() : undefined,
        };
      }),
    };
  };

  const debugProgram = debugInput.trim() ? [runnableCode, debugInput].join('\n\n') : runnableCode;

  const runDebug = () => {
    if (draftPreview) return;
    if (debugRunning) {
      cancelDebugRef.current?.();
      cancelDebugRef.current = null;
      return;
    }
    if (answer?.kind !== 'code') return;
    if (!previewCode) saveDraft();
    const sequence = ++debugSequence.current;
    setDebugCode(debugProgram);
    setDebugResult({ phase: 'loading', output: '', error: '' });
    setLeftTab('output');
    if (serverRunsCode) {
      setDebugResult({ phase: 'running', output: '', error: '' });
      void serverRunCode(debugProgram).then((result) => {
        if (sequence !== debugSequence.current) return;
        setDebugResult({
          phase: result.error ? 'error' : 'success',
          output: result.stdout,
          error: result.error ?? '',
        });
      });
      return;
    }
    try {
      cancelDebugRef.current = runPythonDebug(
        debugProgram,
        (event) => {
          if (sequence !== debugSequence.current) return;
          if (event.type === 'output') {
            setDebugResult((previous) => ({ ...previous, output: previous.output + event.text }));
          } else if (event.type === 'ready') {
            setDebugResult((previous) => ({ ...previous, phase: 'running' }));
          } else {
            cancelDebugRef.current = null;
            const error =
              event.type === 'done'
                ? (event.error ?? '')
                : event.type === 'timeout'
                  ? event.message
                  : event.type === 'output-limit'
                    ? '输出超过 64 KB，已停止。'
                    : '';
            setDebugResult((previous) => ({
              ...previous,
              error,
              phase: event.type === 'stopped' ? 'stopped' : error ? 'error' : 'success',
            }));
          }
        },
        {
          files: (codeContent?.files ?? []).filter((file) => file.role !== 'expected_output'),
          stdin: codeContent?.stdin,
        },
      );
    } catch (cause) {
      setDebugResult({
        phase: 'error',
        output: '',
        error: cause instanceof Error ? cause.message : String(cause),
      });
    }
  };

  useEffect(() => {
    if (!orderedIds.includes(currentId) && orderedIds[0]) {
      setCurrentId(orderedIds[0]);
    }
  }, [currentId, orderedIds, setCurrentId]);

  useEffect(() => {
    if (!currentProblem) return;
    let alive = true;
    setHistoryCursor(null);
    setWordReview(null);
    setReviewPart(undefined);
    historyCursorInitialized.current = false;
    setHistorySyncError(null);
    setHistoryVisibleCount(20);
    draftRef.current = null;
    const draftKey = problemCodeDraftKey(
      classroomDraftAccount(accountStorageKey('syntara.problem-code-draft.v1'), draftScope),
      currentProblem.courseId,
      currentProblem.id,
    );
    const existing = roundDrafts.current.get(draftId);
    const restoreAnswer = (
      nextDocument: LocalProblemDocument | null,
      expectedAnswer?: LocalProblemAnswer,
    ) => {
      const latest = editorAttempts(nextDocument, mistakeRoundId)[0];
      let next =
        existing?.answer ??
        lessonStore?.readDraft(currentProblem.id) ??
        restoreProblemAnswer(currentProblem, latest?.answer);
      if (next.kind === 'code') {
        try {
          const draft =
            !draftPreview &&
            !mistakeRoundId &&
            readProblemCodeDraftRecord(window.localStorage, draftKey);
          if (draft && draft.savedAt >= (latest?.createdAt ?? 0))
            next = { kind: 'code', code: draft.code };
        } catch {
          setDraftError('无法读取代码草稿，请检查本机存储是否可用。');
        }
        const content = asCodeContent(problemPublicContent(currentProblem));
        if (content?.stdin !== undefined) {
          next = { kind: 'code', code: migrateScriptedInputDraft(next.code, content) };
        }
        if (!expectedAnswer) draftRef.current = { key: draftKey, code: next.code, dirty: false };
      }
      restoredAnswer.current = next;
      if (lessonStore && next.kind === 'parts' && !existing) setPartDrafts(next.parts);
      setAnswer((current) => (expectedAnswer && current !== expectedAnswer ? current : next));
      return next;
    };
    snapshotSequence.current += 1;
    setSubmissionProgress(null);
    setSnapshotBusy(false);
    setResetConfirm(false);
    setResetPart(undefined);
    setPartRevisions({});
    setPublicTestRequired(false);
    blockedCodePart.current = undefined;
    publicTestReceipts.current.clear();
    setRevealedHiddenTests({});
    setSolutionSeen(false);
    setSolutionError(null);
    setPartDrafts(existing?.parts ?? {});
    setPartSelection(
      initialHandoutPart && currentProblem.id === launch.initialProblemId
        ? { problemId: currentProblem.id, label: initialHandoutPart }
        : null,
    );
    setStemCollapsed(true);
    setLoading(true);
    setError(null);
    setFeedback(null);
    const defaultTab = problemIsCode(currentProblem) ? 'code' : 'answer';
    setRightTab((tab) => (tab === 'stats' ? tab : defaultTab));
    setLeftTab('description');
    setPhotoBusy(false);
    void (async () => {
      try {
        const repository = await getLocalRepository();
        const localDocument = await (previewStore ?? repository).loadProblemDocument(
          currentProblem.id,
        );
        if (!alive) return;
        setDocument(classroomProblemDocument(localDocument, launch.classSessionId));
        const originalAnswer = restoreAnswer(
          classroomProblemDocument(localDocument, launch.classSessionId),
        );
        setHoldQuestion(false);
        setLoading(false);
        if (previewStore) return;
        try {
          const cursor = await syncProblemAttempts(
            repository,
            currentProblem.courseId,
            currentProblem.id,
            undefined,
            launch.classSessionId,
          );
          if (!alive) return;
          setHistoryCursor(cursor);
          historyCursorInitialized.current = true;
          const nextDocument = await (previewStore ?? repository).loadProblemDocument(
            currentProblem.id,
          );
          if (!alive) return;
          setDocument(classroomProblemDocument(nextDocument, launch.classSessionId));
          if (!previewStore) notifyProblemProgress();
          // A slow connection must not replace text/options edited since the local page opened.
          restoreAnswer(
            classroomProblemDocument(nextDocument, launch.classSessionId),
            originalAnswer,
          );
        } catch {
          if (!alive) return;
          setHistorySyncError('作答记录同步失败，暂时显示本机记录。');
        }
      } catch (cause) {
        if (!alive) return;
        setHoldQuestion(false);
        setError(cause instanceof Error ? cause.message : String(cause));
        setDocument(null);
        restoreAnswer(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
      snapshotSequence.current += 1;
      saveDraft();
    };
  }, [
    currentProblem,
    draftPreview,
    saveDraft,
    launch.classSessionId,
    previewStore,
    lessonStore,
    initialHandoutPart,
    launch.initialProblemId,
    draftScope,
    mistakeRoundId,
    draftId,
  ]);

  // Refresh history without replacing the learner's current answer or unsent draft.
  useEffect(() => {
    if (previewStore || !currentProblem || !historyOpen || loading || submitting || snapshotBusy)
      return;
    let alive = true;
    const stop = subscribeVisibleRefresh(async () => {
      try {
        const repository = await getLocalRepository();
        const cursor = await syncProblemAttempts(
          repository,
          currentProblem.courseId,
          currentProblem.id,
          undefined,
          launch.classSessionId,
        );
        const next = await (previewStore ?? repository).loadProblemDocument(currentProblem.id);
        if (!alive) return;
        if (!historyCursorInitialized.current) {
          setHistoryCursor(cursor);
          historyCursorInitialized.current = true;
        }
        setDocument(classroomProblemDocument(next, launch.classSessionId));
        setHistorySyncError(null);
      } catch {
        if (alive) setHistorySyncError('作答记录同步失败，暂时显示本机记录。');
      }
    });
    return () => {
      alive = false;
      stop();
    };
  }, [
    currentProblem,
    historyOpen,
    loading,
    submitting,
    snapshotBusy,
    launch.classSessionId,
    previewStore,
  ]);

  const loadMoreHistory = async () => {
    if (!currentProblem || historySyncing) return;
    const problemId = currentProblem.id;
    if (previewStore || (!historyCursor && !historySyncError)) {
      setHistoryVisibleCount((count) => count + 20);
      return;
    }
    const sequence = snapshotSequence.current;
    setHistorySyncing(true);
    try {
      const repository = await getLocalRepository();
      const cursor = await syncProblemAttempts(
        repository,
        currentProblem.courseId,
        problemId,
        historyCursor,
        launch.classSessionId,
      );
      const next = await (previewStore ?? repository).loadProblemDocument(problemId);
      if (sequence !== snapshotSequence.current) return;
      setDocument(classroomProblemDocument(next, launch.classSessionId));
      setHistoryCursor(cursor);
      setHistorySyncError(null);
      setHistoryVisibleCount((count) => count + 20);
    } catch {
      if (sequence === snapshotSequence.current) setHistorySyncError('作答记录同步失败，请重试。');
    } finally {
      setHistorySyncing(false);
    }
  };

  const goRelative = useCallback(
    (delta: -1 | 1) => {
      const target = adjacentPracticeProblem(orderedIds, currentId, delta);
      if (!target) return;
      setCurrentId(target);
    },
    [currentId, orderedIds, setCurrentId],
  );

  useEffect(() => {
    setJustGraded(null);
    setSubmissionNotice(null);
  }, [currentId]);

  useEffect(() => {
    if (!submissionNotice) return;
    const timer = window.setTimeout(() => setSubmissionNotice(null), 6_000);
    return () => window.clearTimeout(timer);
  }, [submissionNotice]);

  const toggleChoice = useCallback(
    (optionId: string) => {
      if (!currentProblem) return;
      // Matching a previous selection while editing is not a new submission.
      setWordReview({ kind: 'editing', problemId: currentProblem.id });
      setFeedback(null);
      setAnswer((current) => ({
        kind: 'choice',
        selectedOptionIds: nextChoice(
          currentProblem,
          current?.kind === 'choice' ? current.selectedOptionIds : [],
          optionId,
        ),
      }));
    },
    [currentProblem],
  );

  const submitAnswer = useCallback(
    async (images?: PhotoAnswerImage[], pen?: AnswerInk) => {
      const answerToSubmit: LocalProblemAnswer | null = images
        ? { kind: 'text', text: '', images }
        : activeAnswer;
      if (!currentProblem || !answerToSubmit || submitting) return;
      if (!pen && (images ? !answerHasContent(answerToSubmit) : !hasAnswer)) return;
      if (
        !draftPreview &&
        answerToSubmit.kind === 'code' &&
        !usesWorksheetChecklist &&
        !codeReadyToSubmit(
          publicContent,
          publicTestReceipts.current.get(JSON.stringify([currentProblem.id, ''])),
          answerToSubmit.code,
        )
      ) {
        setPublicTestRequired(true);
        return;
      }
      saveDraft();
      const sequence = snapshotSequence.current;
      setSubmissionNotice(null);
      const onAiGrading = beginSubmission(sequence, [undefined]);
      setError(null);
      try {
        const { grade, saved } = await gradeAndSaveAnswer({
          onAiGrading,
          ink: await pen?.capture(),
          launch: { classSessionId: launch.classSessionId, teacherPreview: launch.teacherPreview },
          draftPreview,
          handout,
          previewStore,
          mistakeRoundId,
          currentProblem,
          language,
          structuredRacket,
          isTestDesign,
          stem,
          drawing,
          answerGrid,
          answerToSubmit,
        });
        if (sequence !== snapshotSequence.current) return;
        setDocument(classroomProblemDocument(saved.document, launch.classSessionId));
        setSubmissionNotice(
          draftPreview && grade.status === 'pending'
            ? draftNotice
            : handout && grade.status === 'pending'
              ? { tone: 'neutral', title: '作答已保存', description: '可在记录中查看。' }
              : submissionFeedback([grade], false, !wordView),
        );
        if (wordView && !handout && grade.status !== 'pending') {
          setReviewPart(undefined);
          setWordReview({ kind: 'graded', problemId: currentProblem.id, id: saved.attempt.id });
          setFeedback(null);
        } else setFeedback(grade.feedback);
        const status: ProblemStatus = grade.status === 'pending' ? 'pending' : grade.status;
        const nextStatuses = new Map(statuses);
        nextStatuses.set(currentProblem.id, status);
        setStatuses(nextStatuses);
        if (!previewStore) notifyProblemProgress();
        setJustGraded(status);
        celebrateSubmission(currentProblem.id, status, nextStatuses);
        roundAnswered.current.add(currentProblem.id);
        // 这一组每题都做过了：弹珠落进罐子。
        if (
          !draftPreview &&
          finish === 'hidden' &&
          orderedIds.every((id) =>
            launch.freshRound ? roundAnswered.current.has(id) : nextStatuses.has(id),
          )
        ) {
          setFinish('shown');
        }
      } catch (cause) {
        if (sequence !== snapshotSequence.current) return;
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(message);
        setSubmissionNotice({ tone: 'error', title: '提交未完成', description: message });
      } finally {
        if (sequence === snapshotSequence.current) setSubmissionProgress(null);
      }
    },
    [
      beginSubmission,
      draftPreview,
      launch.freshRound,
      mistakeRoundId,
      activeAnswer,
      answerGrid,
      drawing,
      hasAnswer,
      currentProblem,
      finish,
      orderedIds,
      saveDraft,
      setStatuses,
      statuses,
      celebrateSubmission,
      submitting,
      language,
      stem,
      publicContent,
      isTestDesign,
      usesWorksheetChecklist,
      structuredRacket,
      launch.classSessionId,
      launch.teacherPreview,
      previewStore,
      handout,
      wordView,
    ],
  );

  /** 代码小问「运行公开测试」：服务器只跑公开测试，不算提交。 */
  const runCodePart = useCallback(
    async (label: string, code: string): Promise<PartCodeRun | null> => {
      if (!currentProblem) return null;
      const key = JSON.stringify([currentProblem.id, label]);
      publicTestReceipts.current.delete(key);
      try {
        const reply = await gradeNativeCode({
          teacherPreview: launch.teacherPreview,
          courseId: currentProblem.courseId,
          problemId: currentProblem.id,
          attemptId: `run_${crypto.randomUUID().replace(/-/g, '')}`,
          code,
          language,
          part: label,
          mode: 'run',
        });
        const summary = recordValue(reply.result.publicSummary);
        publicTestReceipts.current.set(key, {
          code,
          passed:
            typeof summary.total === 'number' &&
            summary.total > 0 &&
            summary.passed === summary.total &&
            reply.status !== 'error',
        });
        const cases = Array.isArray(reply.result.publicCases)
          ? reply.result.publicCases.map(recordValue)
          : [];
        return {
          feedback: reply.result.feedback,
          passed: typeof summary.passed === 'number' ? summary.passed : 0,
          total: typeof summary.total === 'number' ? summary.total : 0,
          cases: cases.map((item) => {
            const detail = String(item.error ?? item.actual ?? '').trim();
            return {
              id: String(item.id ?? ''),
              passed: item.passed === true,
              detail: detail ? detail.split('\n').pop() : undefined,
            };
          }),
        };
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        return null;
      }
    },
    [currentProblem, language, launch.teacherPreview],
  );

  /** 大题：只批改这几问，其余小问沿用上次结果，再存成一条完整的作答。 */
  const submitParts = useCallback(
    async (requested: string[], photoDrafts?: Record<string, LocalPartAnswer>, pen?: AnswerInk) => {
      if (!currentProblem || !isMultipart || submitting || snapshotBusy) return;
      const labels = requested.filter((label) => !emptyCodeParts.has(label));
      if (!labels.length) return;
      const untested = parts.find((part) => {
        if (part.type !== 'code' || !labels.includes(part.label)) return false;
        const draft = partDrafts[part.label];
        if (!partAnswerHasContent(draft)) return false;
        return !codePassedPublicTests(
          publicTestReceipts.current.get(JSON.stringify([currentProblem.id, part.label])),
          draft?.code ?? '',
        );
      });
      if (!draftPreview && untested) {
        blockedCodePart.current = untested.label;
        setPublicTestRequired(true);
        return;
      }
      const sequence = snapshotSequence.current;
      setSubmissionNotice(null);
      const onAiGrading = beginSubmission(sequence, labels);
      setError(null);
      try {
        if (lessonStore) {
          const drafts: Record<string, LocalPartAnswer> = {};
          for (const label of labels) {
            const draft = photoDrafts?.[label] ?? activeDraft(label, partDrafts[label]);
            if (draft) drafts[label] = draft;
          }
          const saved = await submitHandoutParts(lessonStore, currentProblem, drafts);
          if (sequence !== snapshotSequence.current) return;
          setDocument(saved.document);
          setPartDrafts((current) =>
            Object.fromEntries(
              Object.entries(current).filter(([label]) => !labels.includes(label)),
            ),
          );
          setSubmissionNotice({
            tone: 'neutral',
            title: '作答已保存',
            description: '可在记录中查看。',
          });
          return;
        }
        const inkParts = new Map<string, InkSubmission>();
        for (const label of labels) {
          if (pen?.has(label)) inkParts.set(label, await pen.capture(label));
        }
        const { saved, now, overall, results, completedLabels } = await gradeAndSaveParts({
          onAiGrading,
          inkParts,
          launch: { classSessionId: launch.classSessionId, teacherPreview: launch.teacherPreview },
          draftPreview,
          previewStore,
          mistakeRoundId,
          currentProblem,
          language,
          displayedProblem,
          parts,
          savedParts,
          partDrafts,
          photoDrafts,
          activeDraft,
          labels,
        });
        if (sequence !== snapshotSequence.current) return;
        setDocument(classroomProblemDocument(saved.document, launch.classSessionId));
        setSubmissionNotice(
          draftPreview &&
            results.some((part) => completedLabels.has(part.label) && part.status === 'pending')
            ? draftNotice
            : submissionFeedback(
                results
                  .filter((part) => labels.includes(part.label))
                  .map((part) =>
                    part.gradedAt === now ? part : { ...part, status: 'pending' as const },
                  ),
                true,
                !wordView,
              ),
        );
        const gradedPart = results.find(
          (part) =>
            completedLabels.has(part.label) && part.gradedAt === now && part.status !== 'pending',
        );
        if (wordView && gradedPart) {
          setReviewPart(gradedPart.label);
          setWordReview({ kind: 'graded', problemId: currentProblem.id, id: saved.attempt.id });
        }
        setPartDrafts((current) => {
          const next = { ...current };
          for (const label of completedLabels) delete next[label];
          return next;
        });
        const status: ProblemStatus = overall.status;
        const nextStatuses = new Map(statuses);
        nextStatuses.set(currentProblem.id, status);
        setStatuses(nextStatuses);
        if (!previewStore) notifyProblemProgress();
        setJustGraded(status);
        celebrateSubmission(currentProblem.id, status, nextStatuses);
        roundAnswered.current.add(currentProblem.id);
        if (
          !draftPreview &&
          finish === 'hidden' &&
          results.every((part) => Boolean(part.gradedAt)) &&
          orderedIds.every(
            (id) =>
              id === currentProblem.id ||
              (launch.freshRound
                ? roundAnswered.current.has(id)
                : nextStatuses.get(id) === 'passed' || nextStatuses.get(id) === 'failed'),
          )
        ) {
          setFinish('shown');
        }
      } catch (cause) {
        if (sequence !== snapshotSequence.current) return;
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(message);
        setSubmissionNotice({ tone: 'error', title: '本问提交未完成', description: message });
      } finally {
        if (sequence === snapshotSequence.current) setSubmissionProgress(null);
      }
    },
    [
      beginSubmission,
      draftPreview,
      launch.freshRound,
      mistakeRoundId,
      currentProblem,
      displayedProblem,
      language,
      finish,
      isMultipart,
      orderedIds,
      partDrafts,
      lessonStore,
      wordView,
      emptyCodeParts,
      activeDraft,
      parts,
      savedParts,
      setStatuses,
      statuses,
      celebrateSubmission,
      submitting,
      snapshotBusy,
      launch.classSessionId,
      launch.teacherPreview,
      previewStore,
    ],
  );

  const persistLearningAction = async (
    event: ProblemLearningEvent,
    nextAnswer: LocalProblemAnswer,
    options: { openSolution?: boolean } = {},
  ) => {
    if (!currentProblem || snapshotBusy) return false;
    setSubmissionNotice(null);
    saveDraft();
    const problem = currentProblem;
    const sequence = ++snapshotSequence.current;
    setSnapshotBusy(true);
    setSolutionError(null);
    try {
      const repository = await getLocalRepository();
      const preparedAnswer =
        event === 'answer_reset'
          ? nextAnswer
          : await prepareProblemHandwriting(nextAnswer, drawing?.background);
      const saved = await saveProblemLearningSnapshot(previewStore ?? repository, {
        problem,
        answer: preparedAnswer,
        progress: document?.progress ?? null,
        mistakeRoundId,
        event,
        classSessionId: launch.classSessionId,
        at: Date.now(),
        id: crypto.randomUUID(),
      });
      if (!previewStore)
        void queueProblemAttempt(
          repository,
          problem.courseId,
          saved.attempt,
          launch.classSessionId,
        ).catch(() => undefined);
      if (!previewStore && (event === 'solution_viewed' || event === 'hidden_tests_viewed'))
        void syncAppMemories(repository, problem.courseId).catch(() => undefined);
      if (sequence !== snapshotSequence.current) return false;
      if (event === 'answer_reset') {
        if (structuredRacket && structuredRacketDraftKey)
          window.localStorage.removeItem(structuredRacketDraftKey);
        await clearHandwritingDrafts(
          handwritingDraftKey(
            classroomDraftAccount(accountStorageKey('syntara.handwriting.v1'), draftScope),
            problem.courseId,
            problem.id,
          ),
          temporaryInk,
        );
        word.answerInkRef.current?.clear();
        word.clear();
        roundDrafts.current.delete(draftId);
        for (const label of [undefined, ...parts.map((part) => part.label)]) {
          word.documents.delete(wordKeyFor(label));
        }
        setHandwritingReset((value) => value + 1);
        setPartSelection(null);
      }
      setDocument(classroomProblemDocument(saved.document, launch.classSessionId));
      if (event === 'answer_reset') {
        publicTestReceipts.current.clear();
        setAnswer(nextAnswer);
        if (nextAnswer.kind === 'parts')
          setPartDrafts(Object.fromEntries(parts.map((p) => [p.label, {}])));
        if (nextAnswer.kind === 'code' && draftRef.current) {
          draftRef.current.code = nextAnswer.code;
          draftRef.current.dirty = true;
          saveDraft();
        }
        setFeedback(null);
        setError(null);
        setJustGraded(null);
        setFinish('hidden');
        setSolutionSeen(false);
        setRevealedHiddenTests({});
        setDebugResult({ phase: 'idle', output: '', error: '' });
        setRightTab(problemIsCode(problem) ? 'code' : 'answer');
      } else if (event === 'solution_viewed') {
        setSolutionSeen(true);
        if (options.openSolution !== false) showSolution();
      }
      return true;
    } catch (cause) {
      if (sequence === snapshotSequence.current)
        setSolutionError(cause instanceof Error ? cause.message : '保存进度失败，请重试。');
      return false;
    } finally {
      if (sequence === snapshotSequence.current) setSnapshotBusy(false);
    }
  };
  const snapshotAnswer = useMemo<LocalProblemAnswer | null>(
    () =>
      isMultipart ? { kind: 'parts', parts: { ...savedParts.answers, ...partDrafts } } : answer,
    [isMultipart, savedParts.answers, partDrafts, answer],
  );
  // 「问 Agent」交给主聊天：发送时现读最新的作答，完整解答答完才记求助。
  const coachInputs = {
    problem: displayedProblem ?? currentProblem,
    answer: snapshotAnswer,
    latestAttempt: attemptsForEditor[0],
    runOutput: [debugResult.output, debugResult.error].filter(Boolean).join('\n'),
    solutionSeen,
    persistLearningAction,
  };
  const coachInputsRef = useRef(coachInputs);
  useEffect(() => {
    coachInputsRef.current = coachInputs;
  });
  const askAgent = (move: ProblemCoachMove) => {
    const problem = coachInputs.problem;
    if (!onAskAgent || !problem) return;
    saveDraft();
    let snapshot = problemCoachText({ ...coachInputs, problem });
    onAskAgent(
      {
        problemId: problem.id,
        courseId: problem.courseId,
        title: problem.title,
        readContext: () => {
          const live = coachInputsRef.current;
          // 学生已经翻到别的题时，仍然用交出去那一刻的这道题。
          if (live.problem?.id === problem.id) {
            snapshot = problemCoachTextForSend({ ...live, problem });
          }
          return snapshot;
        },
        onSolutionDelivered: () => {
          // 和点「答案」一样留一条求助记录，不主动展开答案。
          const live = coachInputsRef.current;
          if (live.problem?.id !== problem.id || live.solutionSeen || !live.answer) return;
          void live.persistLearningAction('solution_viewed', live.answer, { openSolution: false });
        },
      },
      move,
    );
  };
  const keys = useMemo(() => {
    const result = new Map<string | undefined, boolean>();
    if (displayedProblem) {
      if (!isMultipart)
        result.set(
          undefined,
          hasWordReference(
            displayedProblem,
            wordFields,
            wordSolutionContent(displayedProblem, language),
          ),
        );
      for (const layout of wordParts) {
        const view = wordSolutionProblem(displayedProblem, layout.part);
        result.set(
          layout.part.label,
          hasWordReference(view, layout.fields, wordSolutionContent(view, language)),
        );
      }
    }
    return result;
  }, [displayedProblem, wordParts, wordFields, isMultipart, language]);
  const hasReference = !!keys.get(sheetPart?.label);
  // Opening the first reference records an ungraded copy of the current
  // draft. Reserve its space before the click, even for a multi-part draft.
  const pendingSnapshot = useMemo(() => {
    if (
      !wordView ||
      solutionSeen ||
      !currentProblem ||
      !snapshotAnswer ||
      ![...keys.values()].some(Boolean)
    )
      return;
    // The page capture is already reserved by its graded record. It is
    // never an uploaded photo in the hypothetical solution-view draft.
    let preview = snapshotAnswer;
    if (snapshotAnswer.kind === 'parts') {
      const parts = { ...snapshotAnswer.parts };
      for (const { label, wordInk } of savedParts.results) {
        if (
          wordInk &&
          parts[label]?.images === savedParts.answers[label]?.images &&
          parts[label]?.images
        )
          parts[label] = { ...parts[label], images: undefined };
      }
      preview = { kind: 'parts', parts };
    }
    return problemLearningAttempt({
      id: 'pending-solution-view',
      event: 'solution_viewed',
      problem: currentProblem,
      answer: preview,
      progress: null,
      at: 0,
    });
  }, [wordView, solutionSeen, currentProblem, snapshotAnswer, keys, savedParts]);
  const requestSolution = async (label?: string) => {
    setReviewPart(label);
    setSubmissionNotice(null);
    if (!keys.get(label ?? sheetPart?.label)) {
      setSolutionError('这道题尚未配置参考答案。');
      return;
    }
    if (solutionSeen) {
      showSolution();
      return;
    }
    if (!answer || !snapshotAnswer) return;
    await persistLearningAction('solution_viewed', snapshotAnswer);
  };

  const requestHiddenTests = async (part = '') => {
    if (!currentProblem || !answer || !snapshotAnswer || snapshotBusy || revealedHiddenTests[part])
      return;
    const saved = await persistLearningAction('hidden_tests_viewed', snapshotAnswer);
    if (!saved) return;
    const sequence = snapshotSequence.current;
    setSnapshotBusy(true);
    try {
      const result = loadHiddenTests
        ? await loadHiddenTests(currentProblem.id, part || undefined)
        : await getNativeHiddenTests({
            courseId: currentProblem.courseId,
            problemId: currentProblem.id,
            ...(part ? { part } : {}),
          });
      if (sequence !== snapshotSequence.current) return;
      setRevealedHiddenTests((current) => ({ ...current, [part]: result }));
    } catch (cause) {
      if (sequence === snapshotSequence.current)
        setSolutionError(cause instanceof Error ? cause.message : '隐藏测试暂时无法读取，请重试。');
    } finally {
      if (sequence === snapshotSequence.current) setSnapshotBusy(false);
    }
  };
  const runHiddenTests = (part: string, code: string, caseIds?: string[]) => {
    if (!currentProblem) return Promise.reject(new Error('题目不可用，请重试。'));
    return runNativeHiddenTests({
      courseId: currentProblem.courseId,
      problemId: currentProblem.id,
      ...(part ? { part } : {}),
      code,
      language,
      ...(caseIds ? { indices: caseIds.map((id) => Number(id.replace(/^hidden-/, ''))) } : {}),
    });
  };

  const changeCode = (code: string) => {
    if (!currentProblem) return;
    setFeedback(null);
    if (draftRef.current) {
      draftRef.current.code = code;
      draftRef.current.dirty = true;
    }
    setAnswer({ kind: 'code', code });
    publicTestReceipts.current.delete(JSON.stringify([currentProblem.id, '']));
  };

  const dirtyLabels = parts
    .filter(
      ({ label }) =>
        !emptyCodeParts.has(label) &&
        partDraftIsDirty(partDrafts[label], savedParts.submitted[label]) &&
        partAnswerHasContent(activeDraft(label, partDrafts[label])),
    )
    .map(({ label }) => label);
  const submitWritten = useAfterWordSave(word.before, (label?: string) => {
    const pen = word.answerInkRef.current ?? undefined;
    if (label) {
      if (dirtyLabels.includes(label) || pen?.has(label)) void submitParts([label], undefined, pen);
      else setError('请先填写作答内容。');
      return;
    }
    if (isMultipart) {
      const labels = parts
        .map((part) => part.label)
        .filter((key) => dirtyLabels.includes(key) || pen?.has(key));
      if (labels.length) void submitParts(labels, undefined, pen);
      else setError('请先填写作答内容。');
    } else if (pen?.has()) void submitAnswer(undefined, pen);
    else if (hasAnswer) void submitAnswer();
    else setError('请先写下解答。');
  });
  const askAfterSave = useAfterWordSave(word.before, askAgent);
  const solutionAfterSave = useAfterWordSave(word.before, requestSolution);

  return {
    launch,
    handout,
    navigation: {
      currentId,
      currentIndex,
      currentProblem,
      displayedProblem,
      problemMap,
      orderedIds,
      total,
      language,
      canSwitchLanguage,
      chooseLanguage,
      edition,
      chapterTitle,
      teacher,
      canEditMaterials: canEditMaterials ?? courseMeta?.canEditMaterials === true,
      courseLayers,
      setCurrentId,
      goRelative,
    },
    question: {
      isCode,
      publicContent,
      codeContent,
      usesWorksheetChecklist,
      structuredRacket,
      structuredRacketDraftKey,
      codeLanguage,
      historyCodeLanguage,
      codeSlots,
      isTestDesign,
      TableInput,
      inlineBlanks,
      memoryModel,
      stem,
      supportsFormulaReference,
    },
    answerEditor: {
      answer,
      setAnswer,
      toggleChoice,
      hasAnswer,
      changeCode,
      draftError,
      draftId,
      draftScope,
      handwritingReset,
      handwritingMode,
      handwritingModeKey,
      setHandwritingModes,
      drawing,
      drawingId,
      setDrawingId,
      temporaryInk,
      textAnswerRef,
      partFormulaRef,
      blankFormulaEditor,
      photoBusy,
      setPhotoBusy,
    },
    multipart: {
      isMultipart,
      parts,
      savedParts,
      activePart,
      writtenPart,
      sheetPart,
      activePartCode,
      activePartPrompt,
      partDrafts,
      setPartDrafts,
      activeDraft,
      emptyCodeParts,
      dirtyLabels,
      partRevisions,
      setPartRevisions,
      setPartSelection,
      partNavigationTarget,
      setPartNavigationTarget,
    },
    paperLayout: {
      paper,
      zoom,
      setZoom,
      setSplitStudy,
      stackedPanes,
      practiceRef,
      paneRatio,
      resizing,
      setResizing,
      panesRef,
      resizePanes,
      resizeAtPointer,
      statementId,
      handwritingHeaderId,
      visibleLeftTab,
      setLeftTab,
      rightTab,
      setRightTab,
      stemCollapsed,
      setStemCollapsed,
    },
    wordEditor: {
      word,
      wordView,
      wordKey,
      wordKeyFor,
      wordContent,
      wordParts,
      selectedPage,
      wordFields,
      writtenResponse,
      matrix,
      booleanTable,
      answerGrid,
    },
    progress: {
      statuses,
      mistakes,
      justGraded,
      finish,
      setFinish,
      bindInlineSheet,
      celebration,
      dismissCelebration,
      activeGameInvite: showGameInvite ? gameInvite : undefined,
      gameStatus,
      gameGain,
      gameBanner,
      setGameBanner,
      gameReward,
      setGameReward,
    },
    submission: {
      previewStore,
      mistakeRoundId,
      document,
      loading,
      holdQuestion,
      submitting,
      submissionProgress,
      snapshotBusy,
      feedback,
      setFeedback,
      error,
      setError,
      submissionNotice,
      setSubmissionNotice,
      submitAnswer,
      submitParts,
      submitWritten,
      persistLearningAction,
      resetPart,
      setResetPart,
      resetConfirm,
      setResetConfirm,
    },
    codeRunner: {
      publicTestReceipts,
      blockedCodePart,
      publicTestRequired,
      setPublicTestRequired,
      revealedHiddenTests,
      requestHiddenTests,
      runHiddenTests,
      runAllTarget,
      setRunAllTarget,
      serverRunsCode,
      serverRunsPublicTests,
      serverRunCode,
      serverRunPublicTests,
      previewCode,
      displayedCode,
      runnableCode,
      debugProgram,
      debugResult,
      debugCode,
      debugInput,
      setDebugInput,
      debugRunning,
      runDebug,
      runCodePart,
    },
    reviewState: {
      closeReview,
      toggleHistory,
      historyCursor,
      historySyncError,
      historySyncing,
      historyVisibleCount,
      setWordReview,
      reviewPart,
      setReviewPart,
      solutionError,
      setSolutionError,
      attemptsForEditor,
      solutionTab,
      readingHistory,
      readingGrade: !!graded,
      readingSolution,
      readingPaper,
      historyOpen,
      examples,
      reviews,
      pendingSnapshot,
      records,
      exampleCount,
      replay,
      reviewing,
      solution,
      loadMoreHistory,
      keys,
      hasReference,
      askAfterSave,
      solutionAfterSave,
    },
  } as const;
}
