import { courseSeries, courseQuestionNumber, paperLabels } from '../data/problem-bank-filters';
import { createTeacherPracticeStore } from '../data/teacher-practice-store';
import { canGradeDraftTable } from './problem-bank/draft-word-paper';
import { bindPracticeFields } from './problem-bank/practice-fields';
import { classroomDraftAccount, classroomProblemDocument } from '../data/classroom-practice-scope';
import { editorAttempts } from '../data/practice-editor';
import { createPracticeMilestones } from '../lib/practice-milestones';
import {
  PracticeCelebration,
  type PracticeCelebrationSnapshot,
} from './problem-bank/PracticeCelebration';
import {
  PracticeGameBannerCard,
  PracticeGamePoints,
  PracticeGameRewardDialog,
} from './problem-bank/PracticeGameNotice';
import {
  gameWallet,
  practiceGameEvents,
  type PracticeGameBanner,
  type PracticeGameReward,
  type PracticeGameStatus,
} from '../lib/practice-game-notify';
import { prepareHandwritingAnswers, prepareProblemHandwriting } from '../data/handwriting-answer';
import { answerDiagram } from '../data/answer-diagram';
import { DrawingAttachment, ExamDrawing } from './problem-bank/ExamDrawing';
import { writtenGrid, writtenGridCells, writtenGridText } from './problem-bank/written-grid';
import { problemAttemptHasMistake } from '../data/problem-attempt-history';
import { HandwritingAnswerInput } from './problem-bank/handwriting-answer-input';
import { TemporaryInkContext } from './problem-bank/handwriting-document-input';
import { bankResetTimes } from '../data/problem-bank-round';
import {
  clearHandwritingDrafts,
  handwritingDraftKey,
  type TemporaryInk,
} from '../data/handwriting-draft';
import { visibleCodeTests } from '../../../../lib/problem-bank/visible-code-tests';
import { untouchedHandoutCode, emptyCodeSlotParts } from '../data/code-slot-submission';
import {
  fillBlankPrompt,
  inlinePythonBlanks,
} from '../../../../lib/problem-bank/fill-blank-presentation';
import { PhotoAnswerInput } from './problem-bank/photo-answer-input';
import { PhoneConfirm } from './PhonePages';
import { useBackDismiss } from '../lib/use-back-dismiss';
import {
  codePassedPublicTests,
  codeReadyToSubmit,
  type PublicTestReceipt,
} from '../data/public-test-gate';
import type { PhotoAnswerImage } from '../data/local-problem-grading';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react';
import {
  ChartNoAxesColumn,
  CheckCircle2,
  CircleDashed,
  CircleMinus,
  CircleX,
  Clock3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileCode2,
  FileText,
  Eye,
  Minus,
  Play,
  PenLine,
  RotateCcw,
  SendHorizontal,
  Square,
  SquareFunction,
  Terminal,
  X,
} from 'lucide-react';

import {
  answerHasContent,
  difficultyLabel,
  emptyAnswerForProblem,
  restoreProblemAnswer,
  gradeLocalProblem,
  problemIsCode,
  problemPublicContent,
  problemStem,
  problemTypeLabel,
  type LocalProblemAnswer,
} from '../data/local-problem-grading';
import {
  aggregatePartResults,
  formatPartLabel,
  gradeLocalPart,
  isMultipartProblem,
  multipartParts,
  partAnswerHasContent,
  partDraftIsDirty,
  partBlankIds,
  partQuestionText,
  partShares,
  type LocalPartAnswer,
  type LocalPartResult,
} from '../data/multipart-problem';
import {
  gradeNativeAnswer,
  gradeNativeCode,
  getNativeHiddenTests,
  runNativeHiddenTests,
  type NativeDeviceUser,
  type RevealedHiddenTests,
} from '../data/platform-api-client';
import { isPlatformCourse } from '../data/chat-sync';
import { pendingCodeSubmission, clearPendingCodeSubmission } from '../data/code-submission-id';
import { problemAiGradeRequest } from '../data/problem-ai-grading';
import {
  queueProblemAttempt,
  queueProblemTestRun,
  syncProblemAttempts,
} from '../data/problem-sync';
import { subscribeVisibleRefresh } from '../lib/visible-refresh';
import { getLocalRepository } from '../data/repository';
import { accountStorageKey } from '../data/browser-runtime';
import { loadNativeAuthSession, subscribeNativeAuth } from '../data/native-auth';
import { teachesCourse } from '../lib/platform-course-meta';
import { usePlatformCourseMeta } from '../lib/use-platform-course-meta';
import { isPrivateProblem, useCourseLayers } from '../lib/course-layers';
import { PracticeClassroomPicker } from './problem-bank/PracticeClassroomPicker';
import {
  problemCodeDraftKey,
  readProblemCodeDraftRecord,
  saveProblemCodeDraft,
} from '../data/problem-code-draft';
import { runPythonDebug } from '../data/python-debug-runner';
import type { LocalProblem, LocalProblemDocument } from '../domain/models';
import { cn } from '../lib/cn';
import { CodeBlock, codeLanguageLabel } from '../../../../lib/code';
import { isRacketLanguage } from '../../../../lib/problem-bank/racket-editor';
import type { ServerCodeTestRun } from './problem-bank/native-code-tests';
import type { BrowserScriptResult } from '../../../../lib/client/browser-python';
import { writtenCode } from './problem-bank/written-code';
import { CodeSlots, InlineCodeBlanks } from '../../../../lib/code/slots';
import { NativeCodePlayground } from './problem-bank/native-code-playground';
import { WorksheetChecklist } from './problem-bank/worksheet-checklist';
import { Csc108TestDesignAnswer, gradeCsc108TestDesign } from './problem-bank/csc108-test-design';
import {
  csc108TestDesignStem,
  isCsc108TestDesign,
} from '../../../../lib/problem-bank/csc108-test-design';
import { NativeTableAnswer } from './problem-bank/native-table-answer';
import { NativeRacketAnswer } from './problem-bank/native-racket-answer';
import { racketBooleanTable } from './problem-bank/word-racket-choices';
import {
  racketAnswerSpec,
  parseRacketTableAnswer,
  checkRacketTemplate,
} from '../../../../lib/problem-bank/racket-answer';
import { gradeNativeTable } from '../data/table-grading';
import {
  notebookDesignRecipeCheckSchema,
  type NotebookProblemPublicTable,
  type NotebookProblemGradingTable,
} from '../../../../lib/problem-bank/schema';
import {
  codeSlotTemplateFor,
  extractSlotValues,
  migrateScriptedInputDraft,
} from '../../../../lib/problem-bank/code-slots';
import type { NotebookCodeSlot, NotebookCodeFile } from '../../../../lib/problem-bank/schema';
import { FormulaReferencePanel } from './problem-bank/formula-reference-panel';
import { PythonRunOutput, type PythonDebugResult } from './problem-bank/PythonRunOutput';
import { readProblemMemoryDiagram } from '../../../../lib/problem-bank/memory-diagram';
import { ProblemMemoryModel } from './problem-bank/problem-memory-diagram';
import {
  asCodeContent,
  ProblemStatement,
  ProblemChoices,
  ProblemReferenceAnswer,
} from './problem-bank/problem-presentation';
import { ProblemImageAssets, ProblemRichText } from './problem-bank/problem-rich-text';
import type { NotebookProblemPublicContent } from './problem-bank/types';
import type { ProblemBankLaunch } from './ProblemBankPage';
import { adjacentPracticeProblem } from '../data/problem-practice-scope';
import {
  SheetCell,
  STATUS_MARBLES,
  notifyProblemProgress,
  useProblemStatuses,
  type ProblemStatus,
} from './problem-bank/answer-sheet';
import { DIFFICULTY_MARBLES, marbleImages } from '../lib/learning-action-marbles';
import './course-pages.css';
import {
  activeResponse,
  paperEdition,
  formatEdition,
  groupExamProblem,
} from './problem-bank/ut/edition';
import { PaperDownload, PaperTools, PracticePanes } from './problem-bank/ut/PaperTools';
import './problem-bank/ut/paper.css';
import type { BankPage } from './problem-bank/BankReader';
import { bankAnswerSize } from '../data/response-size';
import { hasWordReference } from './handout/AnswerHeading';
import { wordAnswerSnapshot } from './handout/WrittenAnswer';
import {
  partHeaderMarks,
  wordPartLayout,
  wordPartAnswer,
  type WordPartLayout,
} from './problem-bank/word-part-layout';
import { WordAttemptPicker } from './problem-bank/WordAttemptPicker';
import { useExamWord, useAfterWordSave, type createExamDrafts } from './problem-bank/use-exam-word';
import { wordMemoryView } from './problem-bank/word-memory-view';
import { editWordBlank, wordFieldsFor } from './problem-bank/word-fields';
import {
  wordChoiceInstruction,
  wordCodePrompt,
  wordDisplayText,
  questionImages,
  constantStatements,
} from './problem-bank/word-exam-prompt';

import { WordCodeAnswer, WordCodeTools, type WordCodeActions } from './problem-bank/WordCodeAnswer';
import { WordInlineBlanks } from './problem-bank/WordInlineBlanks';
import { nextChoice } from './problem-bank/WordReviewPanels';
import { ReviewViews } from './handout/ReviewViews';
import { WordSolutionTools } from './problem-bank/WordSolutionTools';
import { wordSolutionContent, wordSolutionProblem } from './problem-bank/word-solution-data';
import { PracticeRibbon } from './problem-bank/PracticeRibbon';
import { GlassSpinner } from './GlassLoadMore';
import {
  usePartFormulaEditor,
  type PartFormulaHandle,
} from '../../../../lib/problem-bank/use-part-formula-editor';
import {
  MultipartPractice,
  PartSubmitButton,
  type PartCodeRun,
} from './problem-bank/multipart-practice';
import { LearningEmptyState } from './LearningEmptyState';
import { AttemptHistory } from './problem-bank/attempt-history';
import { NativeToast } from './NativeToast';
import { submissionFeedback, type SubmissionFeedback } from '../lib/submission-feedback';
import { ContentLanguageSwitch } from './ContentLanguageSwitch';
import { syncAppMemories } from '../data/course-sync';
import { problemSolution } from '../lib/problem-solution';
import {
  saveProblemLearningSnapshot,
  solutionReminderKey,
  skipsSolutionReminder,
  rememberSolutionReminder,
  type ProblemLearningEvent,
} from '../data/problem-learning-snapshot';
import { ProblemSolutionConfirmation } from './problem-bank/ProblemSolutionConfirmation';
import {
  ProblemAgentAskMenu,
  problemCoachText,
  problemCoachTextForSend,
} from './problem-bank/ProblemAgentCoach';
import type { ProblemChatAttachment } from '../lib/problem-chat';
import type { ProblemCoachMove } from '../../../../lib/problem-bank/problem-coach';
import {
  problemDisplayLanguage,
  hasBilingualProblem,
  localizeProblem,
  type ProblemContentLanguage,
} from '../lib/problem-language';

import { submitHandout, type HandoutPractice } from '../data/handout-exam';
import { handoutPartRecords, submitHandoutParts } from '../data/handout-multipart';

export type ProblemPracticePageProps = {
  /** Unreleased questions have no platform identity. Keep all work in this window. */
  draftPreview?: boolean;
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

type RightTab = 'answer' | 'code' | 'tests' | 'history' | 'solution' | 'stats';
type WordReview =
  | { kind: 'history'; problemId: string; id?: string }
  | { kind: 'solution'; problemId: string };

const draftNotice: SubmissionFeedback = {
  tone: 'neutral',
  title: '本次作答已暂存',
  description: '试做时不在线批改，可查看参考答案自行核对。',
};

const PROGRESS_PRESENTATION: Record<string, { label: string; icon: typeof CheckCircle2 }> = {
  passed: { label: '已通过', icon: CheckCircle2 },
  partial: { label: '部分正确', icon: CircleMinus },
  failed: { label: '未通过', icon: CircleX },
  pending: { label: '待批改', icon: Clock3 },
};

const BankReader = lazy(() => import('./problem-bank/BankReader'));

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

// Keep the previous, inert sheet in place during a short local read. A slow
// read still gets the usual loading UI. Never mount two answer editors at once.
const QuestionContent = memo(
  function QuestionContent({ children }: { children: ReactNode; hold: boolean }) {
    return <>{children}</>;
  },
  (_, next) => next.hold,
);

function useQuestionTurn(root: HTMLElement | null, index: number, loading: boolean) {
  const lastIndex = useRef(index);
  useLayoutEffect(() => {
    const direction = Math.sign(index - lastIndex.current);
    if (!loading) lastIndex.current = index;
    if (!root || !direction || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const sheet = root.querySelector('.bank-surface .wl-scroll, .native-problem-practice-panes');
    if (!sheet?.animate) return;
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

function latestPartState(attempts: LocalProblemDocument['attempts']): {
  answers: Record<string, LocalPartAnswer>;
  submitted: Record<string, LocalPartAnswer>;
  results: LocalPartResult[];
} {
  const latest = attempts[0];
  const graded = attempts.find(
    (a) =>
      a.result?.event !== 'solution_viewed' &&
      a.result?.event !== 'hidden_tests_viewed' &&
      a.result?.event !== 'answer_reset' &&
      Array.isArray(a.result?.parts),
  );
  const answer = recordValue(latest?.answer);
  // A help snapshot restores the learner's draft, but it was never submitted.
  const submitted = recordValue(
    attempts.find(
      (a) => a.result?.event !== 'solution_viewed' && a.result?.event !== 'hidden_tests_viewed',
    )?.answer,
  );
  const result = recordValue(graded?.result);
  return {
    answers:
      answer.kind === 'parts' ? (recordValue(answer.parts) as Record<string, LocalPartAnswer>) : {},
    submitted:
      submitted.kind === 'parts'
        ? (recordValue(submitted.parts) as Record<string, LocalPartAnswer>)
        : {},
    results: Array.isArray(result.parts) ? (result.parts as LocalPartResult[]) : [],
  };
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 一组题都做过了：每题一颗弹珠落进玻璃罐，颜色就是结果。 */
function PracticeFinish({
  title,
  ids,
  statuses,
  onBack,
  onStay,
}: {
  title?: string;
  ids: string[];
  statuses: Map<string, ProblemStatus>;
  onBack: () => void;
  onStay: () => void;
}) {
  const passed = ids.filter((id) => statuses.get(id) === 'passed').length;
  const shown = ids.slice(0, 36);
  return (
    <div className="pp-finish" role="dialog" aria-label="这一组刷完了">
      <div className="pp-finish-card">
        <div className="pp-finish-jar" aria-hidden>
          {shown.map((id, index) => (
            <img
              key={id}
              src={marbleImages[STATUS_MARBLES[statuses.get(id) ?? 'pending']]}
              alt=""
              style={{ animationDelay: `${120 + index * 60}ms` }}
            />
          ))}
        </div>
        <strong>{title ? `${title} 刷完了` : '这一组刷完了'}</strong>
        <small>
          通过 {passed} / {ids.length}
        </small>
        <div className="pp-finish-actions">
          <button type="button" onClick={onStay}>
            再看看
          </button>
          <button type="button" className="is-primary" onClick={onBack}>
            回题库
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProblemPracticePage({
  problems: courseProblems,
  launch: requestedLaunch,
  draftPreview = false,
  onBack,
  embedded = false,
  onProblemChange,
  onLanguageChange,
  onMinimize,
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
  const [hiddenConfirm, setHiddenConfirm] = useState<string | null>(null);
  const [revealedHiddenTests, setRevealedHiddenTests] = useState<
    Record<string, RevealedHiddenTests>
  >({});
  const [solutionSeen, setSolutionSeen] = useState(false);
  const [solutionError, setSolutionError] = useState<string | null>(null);
  const snapshotSequence = useRef(0);
  const [submitting, setSubmitting] = useState(false);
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  // BankReader remounts for each question. Keep the visible rows in place and
  // reveal the new number without moving the paper, ribbon or keyboard focus.
  const sheetScrollTop = useRef(0);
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
    grid.scrollTop = sheetScrollTop.current;
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(grid);
    return () => {
      sheetScrollTop.current = grid.scrollTop;
      observer.disconnect();
    };
  }, []);
  const sheetAnchorRef = useRef<HTMLDivElement>(null);
  const sheetTriggerRef = useRef<HTMLButtonElement>(null);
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
  const readingHistory = review?.kind === 'history';
  const readingSolution =
    !!canShowWord && (solutionTab || (review?.kind === 'solution' && solutionSeen));
  const readingPaper = readingHistory || readingSolution;
  const wordView = canShowWord && (!handwritingMode || readingPaper);
  const historyOpen = wordView ? readingHistory : rightTab === 'history';
  const examples =
    previewStore && (historyOpen || wordView)
      ? (previewLocale?.history ?? previewHistory)?.get(currentId)
      : undefined;
  const attempts = document?.problem.id === currentId ? document.attempts : undefined;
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
    (readingHistory ? records.find((item) => item.id === review.id) : undefined) ??
    records.find((item) => !item.result?.event) ??
    records[0];
  const reviewing = solutionTab || readingSolution || !!replay;
  function closeReview() {
    setWordReview(null);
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
    setSnapshotBusy(false);
    setHiddenConfirm(null);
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
      setSheetOpen(false);
      setCurrentId(target);
    },
    [currentId, orderedIds, setCurrentId],
  );

  useEffect(() => {
    if (!sheetOpen) return;
    const current = sheetRef.current?.querySelector<HTMLButtonElement>('.is-current');
    current?.focus({ preventScroll: true });
    current?.scrollIntoView({ block: 'nearest' });
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !sheetAnchorRef.current?.contains(event.target)) {
        setSheetOpen(false);
      }
    };
    window.addEventListener('pointerdown', dismiss);
    return () => window.removeEventListener('pointerdown', dismiss);
  }, [sheetOpen]);

  useEffect(() => {
    setJustGraded(null);
    setSubmissionNotice(null);
    setSubmitting(false);
  }, [currentId]);

  useEffect(() => {
    if (!submissionNotice) return;
    const timer = window.setTimeout(() => setSubmissionNotice(null), 6_000);
    return () => window.clearTimeout(timer);
  }, [submissionNotice]);

  const toggleChoice = useCallback(
    (optionId: string) => {
      if (!currentProblem) return;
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
    async (images?: PhotoAnswerImage[]) => {
      const answerToSubmit: LocalProblemAnswer | null = images
        ? { kind: 'text', text: '', images }
        : activeAnswer;
      if (!currentProblem || !answerToSubmit || submitting) return;
      if (images ? !answerHasContent(answerToSubmit) : !hasAnswer) return;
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
      setSubmitting(true);
      setError(null);
      try {
        let submittedAnswer = answerToSubmit;
        if (
          !handout &&
          (answerToSubmit.kind === 'text' || answerToSubmit.kind === 'table') &&
          answerToSubmit.wordDocx &&
          (answerToSubmit.kind === 'text'
            ? answerToSubmit.text.includes('【图')
            : Object.values(answerToSubmit.cells).some((v) => v.includes('【图')))
        ) {
          const { bankWordImages } = await import('./chat-rich/word-answer');
          submittedAnswer = {
            ...answerToSubmit,
            images: await bankWordImages(answerToSubmit.wordDocx, undefined, answerGrid),
          };
        }
        if (answerToSubmit.kind === 'text' && answerToSubmit.handwriting) {
          const images = await prepareHandwritingAnswers(
            answerToSubmit.handwriting,
            undefined,
            drawing?.background,
          );
          const { handwriting: _handwriting, ...plain } = answerToSubmit;
          submittedAnswer = { ...plain, images };
          if (!answerHasContent(submittedAnswer)) throw new Error('请先写下解答。');
        }
        const repository = await getLocalRepository();
        let serverCodeId: string | undefined;
        let serverCodeResult: Record<string, unknown> | undefined;
        let codePreview = false;
        const lessonSubmission = handout
          ? await submitHandout(handout, currentProblem.id, submittedAnswer)
          : undefined;
        let grade =
          lessonSubmission?.grade ??
          gradeLocalProblem(groupExamProblem(currentProblem), submittedAnswer);
        if (!draftPreview && submittedAnswer.kind === 'code') {
          if (!previewStore && !(await isPlatformCourse(repository, currentProblem.courseId))) {
            throw new Error('这道代码题需要连接课程服务器才能提交和判分。');
          }
          const attemptId = pendingCodeSubmission(
            currentProblem.id,
            submittedAnswer.code.trim(),
            mistakeRoundId ?? launch.classSessionId,
          );
          const reply = await gradeNativeCode({
            teacherPreview: launch.teacherPreview,
            courseId: currentProblem.courseId,
            problemId: currentProblem.id,
            attemptId,
            mistakeRoundId,
            code: submittedAnswer.code,
            language,
            classSessionId: launch.classSessionId,
          });
          if (
            (!reply.saved && !reply.preview) ||
            reply.status === 'error' ||
            reply.status === 'pending'
          ) {
            throw new Error(reply.result.feedback || '公开测试未通过，请检查代码后重试。');
          }
          codePreview = Boolean(reply.preview);
          serverCodeId = attemptId;
          serverCodeResult = reply.result;
          grade = {
            status: reply.status,
            score: reply.score === null ? null : Math.max(0, Math.min(1, reply.score / 100)),
            feedback: reply.result.feedback || '',
            autoGraded: true,
          };
        }
        let tableCells: Array<{ key: string; correct: boolean }> | undefined;
        if (
          currentProblem.type === 'table' &&
          submittedAnswer.kind === 'table' &&
          (!draftPreview || (!isTestDesign && canGradeDraftTable(currentProblem.grading)))
        ) {
          if (structuredRacket && submittedAnswer.sourceCode !== undefined) {
            const parsed = parseRacketTableAnswer(
              currentProblem.publicContent as NotebookProblemPublicTable,
              structuredRacket,
              submittedAnswer.sourceCode,
            );
            submittedAnswer = { ...submittedAnswer, cells: parsed.cells };
          }
          const tableResult = isTestDesign
            ? await gradeCsc108TestDesign(
                submittedAnswer.cells,
                language,
                currentProblem.grading as NotebookProblemGradingTable,
              )
            : await gradeNativeTable(
                currentProblem.publicContent as NotebookProblemPublicTable,
                currentProblem.grading as NotebookProblemGradingTable,
                submittedAnswer.cells,
              );
          grade = tableResult;
          tableCells = tableResult.cells;
          if (
            currentProblem.id === 'cpsc103-examlet3-c-q1' ||
            currentProblem.id === 'cpsc103-examlet3-c-q2'
          ) {
            const missing = tableCells.filter((cell) => !cell.correct);
            const trace = currentProblem.id.endsWith('q2');
            if (trace && currentProblem.grading.scoring !== 'complete_rows') {
              const rows = (currentProblem.publicContent as NotebookProblemPublicTable).rows.length;
              grade.score = 1 - new Set(missing.map((cell) => cell.key.split(':')[0])).size / rows;
              grade.status = grade.score === 1 ? 'passed' : grade.score > 0 ? 'partial' : 'failed';
            }
            if (missing.length)
              grade.feedback =
                (trace ? '按完整行计分。' : '') +
                '请检查：' +
                missing
                  .map((cell) => {
                    const [row, column] = cell.key.split(':');
                    const number = Number(row.slice(1)) + 1;
                    return trace
                      ? '第 ' + number + ' 次循环的 ' + (column === '1' ? 'has_time(s)' : 'acc')
                      : '第 ' + number + ' 空';
                  })
                  .join('、');
          }
        }
        if (structuredRacket?.mode === 'template' && submittedAnswer.kind === 'text') {
          const checks = checkRacketTemplate(
            submittedAnswer.text,
            String(currentProblem.grading.referenceAnswer || ''),
            structuredRacket,
          );
          const passed = checks.filter((check) => check.passed).length;
          grade = {
            status: passed === checks.length ? 'passed' : passed ? 'partial' : 'failed',
            score: checks.length ? passed / checks.length : 0,
            feedback: `模板检查通过 ${passed}/${checks.length} 项。`,
            autoGraded: true,
          };
        }
        let aiGradingError: string | null = null;
        if (draftPreview && grade.status === 'pending') grade.feedback = draftNotice.description;
        if (
          !draftPreview &&
          !handout &&
          import.meta.env.VITE_SYNTARA_STAGING_PREVIEW !== true &&
          grade.status === 'pending' &&
          submittedAnswer.kind === 'text' &&
          ['short_answer', 'calculation', 'proof', 'fill_blank'].includes(currentProblem.type)
        ) {
          const request = problemAiGradeRequest(
            currentProblem,
            submittedAnswer.text || '请查看附图中的作答。',
          );
          const points = request.points;
          try {
            const result = await gradeNativeAnswer({
              ...request,
              question: stem,
              language,
              images: submittedAnswer.images,
            });
            const normalizedScore = Math.max(0, Math.min(1, result.score / points));
            grade = {
              status:
                normalizedScore >= 0.8 ? 'passed' : normalizedScore >= 0.4 ? 'partial' : 'failed',
              score: normalizedScore,
              feedback: result.comment,
              autoGraded: true,
            };
          } catch (cause) {
            aiGradingError = cause instanceof Error ? cause.message : String(cause);
            grade = {
              status: 'pending',
              score: null,
              feedback: `作答已保存；本次 AI 批改未完成：${aiGradingError}`,
              autoGraded: false,
            };
          }
        }
        const previousDocument = serverCodeId
          ? await (previewStore ?? repository).loadProblemDocument(currentProblem.id)
          : null;
        const priorAttempt = previousDocument?.attempts.find(
          (item) => item.result?.serverCodeId === serverCodeId,
        );
        const saved =
          lessonSubmission ??
          (priorAttempt && previousDocument
            ? { attempt: priorAttempt, document: previousDocument }
            : await (previewStore ?? repository).saveProblemAttempt({
                problemId: currentProblem.id,
                answer: submittedAnswer,
                status: grade.status === 'pending' ? 'pending' : grade.status,
                score: grade.score,
                feedback: grade.feedback,
                result: {
                  ...(mistakeRoundId ? { mistakeRoundId } : {}),
                  classSessionId: launch.classSessionId ?? null,
                  feedback: grade.feedback,
                  autoGraded: grade.autoGraded,
                  ...(tableCells ? { cells: tableCells } : {}),
                  ...(serverCodeId ? { serverCodeId, serverCodeResult } : {}),
                  gradingProvider: structuredRacket
                    ? 'racket-structured'
                    : draftPreview || tableCells !== undefined
                      ? 'local'
                      : grade.autoGraded
                        ? 'syntara-platform-ai'
                        : 'local',
                  aiGradingError,
                },
              }));
        if (serverCodeId)
          clearPendingCodeSubmission(
            currentProblem.id,
            serverCodeId,
            mistakeRoundId ?? launch.classSessionId,
          );
        // Persist/sync even if the learner changed questions while grading.
        if (!previewStore && !serverCodeId && !codePreview)
          void queueProblemAttempt(
            repository,
            currentProblem.courseId,
            saved.attempt,
            launch.classSessionId,
          );
        if (sequence !== snapshotSequence.current) return;
        setDocument(classroomProblemDocument(saved.document, launch.classSessionId));
        setSubmissionNotice(
          draftPreview && grade.status === 'pending'
            ? draftNotice
            : handout && grade.status === 'pending'
              ? { tone: 'neutral', title: '作答已保存', description: '可在记录中查看。' }
              : submissionFeedback([grade]),
        );
        setFeedback(grade.feedback);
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
        if (sequence === snapshotSequence.current) setSubmitting(false);
      }
    },
    [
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
    async (requested: string[], photoDrafts?: Record<string, LocalPartAnswer>) => {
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
      setSubmitting(true);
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
        const shares = partShares(parts);
        const now = Date.now();
        const previous = new Map(savedParts.results.map((item) => [item.label, item]));
        const answers = { ...savedParts.answers };
        const results: LocalPartResult[] = await Promise.all(
          parts.map(async (part, index): Promise<LocalPartResult> => {
            const share = shares[index];
            const before = previous.get(part.label);
            const carried: LocalPartResult = before
              ? { ...before, share }
              : { label: part.label, status: 'pending', score: 0, share, submissions: 0 };
            let draft =
              photoDrafts?.[part.label] ?? activeDraft(part.label, partDrafts[part.label]);
            if (!draft || !labels.includes(part.label) || !partAnswerHasContent(draft))
              return carried;
            if (
              draft.wordDocx &&
              (draft.text?.includes('【图') ||
                Object.values(draft.cells ?? {}).some((v) => v.includes('【图')))
            ) {
              const { bankWordImages } = await import('./chat-rich/word-answer');
              draft = {
                ...draft,
                images: await bankWordImages(
                  draft.wordDocx,
                  180 * 1024,
                  part.type === 'table' ? (part.content as NotebookProblemPublicTable) : undefined,
                ),
              };
            }
            if (draft.handwriting) {
              const images = await prepareHandwritingAnswers(draft.handwriting, 180 * 1024);
              const { handwriting: _handwriting, ...plain } = draft;
              draft = { ...plain, images };
              if (!partAnswerHasContent(draft)) return carried;
            }
            const used = before?.submissions ?? 0;
            let grade = gradeLocalPart(currentProblem, part, draft);
            let tableCells: Array<{ key: string; correct: boolean }> | undefined;
            let codeSummary: Pick<
              LocalPartResult,
              'publicSummary' | 'secretSummary' | 'caseResults' | 'designRecipe'
            > = {};
            if (!draftPreview && part.type === 'code') {
              // 代码小问在服务器上跑公开 + 隐藏测试；结果和其他小问一起存成整题作答
              try {
                const reply = await gradeNativeCode({
                  teacherPreview: launch.teacherPreview,
                  courseId: currentProblem.courseId,
                  problemId: currentProblem.id,
                  attemptId: `part_${crypto.randomUUID().replace(/-/g, '')}`,
                  code: draft.code ?? '',
                  language,
                  part: part.label,
                });
                if (reply.status === 'error' || reply.status === 'pending')
                  return { ...carried, feedback: reply.result.feedback || '这一问没能判分。' };
                const summary = (value: unknown) => {
                  const item = recordValue(value);
                  return typeof item.total === 'number' && typeof item.passed === 'number'
                    ? { passed: item.passed, total: item.total }
                    : undefined;
                };
                // 只留没通过的公开测试和设计配方，「记录」里点开能看到具体哪里错了
                const failedCases = (
                  Array.isArray(reply.result.publicCases) ? reply.result.publicCases : []
                ).filter((item) => recordValue(item).passed === false);
                codeSummary = {
                  publicSummary: summary(reply.result.publicSummary),
                  secretSummary: summary(reply.result.secretSummary),
                  ...(failedCases.length ? { caseResults: failedCases.slice(0, 12) } : {}),
                  ...(Array.isArray(reply.result.designRecipe)
                    ? { designRecipe: reply.result.designRecipe }
                    : {}),
                };
                grade = {
                  status: reply.status,
                  score: reply.status === 'passed' ? 1 : 0,
                  feedback: reply.result.feedback || '',
                  autoGraded: true,
                };
              } catch (cause) {
                return {
                  ...carried,
                  feedback: `判分没完成：${cause instanceof Error ? cause.message : String(cause)}`,
                };
              }
            }
            if (part.type === 'table' && (!draftPreview || canGradeDraftTable(part.grading))) {
              const tableResult = await gradeNativeTable(
                part.content as NotebookProblemPublicTable,
                part.grading as NotebookProblemGradingTable,
                draft.cells ?? {},
              );
              grade = tableResult;
              tableCells = tableResult.cells;
            }
            if (draftPreview && grade.status === 'pending')
              grade.feedback = draftNotice.description;
            if (
              !draftPreview &&
              import.meta.env.VITE_SYNTARA_STAGING_PREVIEW !== true &&
              grade.status === 'pending' &&
              (part.type === 'short_answer' ||
                part.type === 'proof' ||
                (part.type === 'calculation' && Boolean(draft.images?.length)))
            ) {
              try {
                const request = problemAiGradeRequest(
                  {
                    ...currentProblem,
                    type: part.type,
                    publicContent: part.content,
                    grading: part.grading,
                  },
                  draft.text?.trim() || (draft.images?.length ? '请查看附图中的作答。' : ''),
                );
                const reply = await gradeNativeAnswer({
                  ...request,
                  question: partQuestionText(displayedProblem ?? currentProblem, index),
                  images: draft.images,
                  language,
                });
                const ratio = Math.max(0, Math.min(1, reply.score / request.points));
                grade = {
                  status: ratio >= 0.8 ? 'passed' : ratio >= 0.4 ? 'partial' : 'failed',
                  score: ratio,
                  feedback: reply.comment,
                  autoGraded: true,
                };
              } catch (cause) {
                return {
                  ...carried,
                  feedback: `AI 批改没完成：${cause instanceof Error ? cause.message : String(cause)}`,
                };
              }
            }
            answers[part.label] = draft;
            const submissions = used + 1;
            const raw = grade.score ?? 0;
            return {
              label: part.label,
              status: grade.status,
              score: raw,
              share,
              feedback: grade.feedback,
              ...(tableCells ? { cells: tableCells } : {}),
              ...codeSummary,
              gradedAt: now,
              submissions,
            };
          }),
        );
        const completedLabels = new Set(
          results.filter((r) => r.gradedAt === now).map((r) => r.label),
        );
        if (!completedLabels.size)
          throw new Error(
            results.find((r) => r.feedback)?.feedback ?? '这一问尚未完成批改，请重试。',
          );
        const overall = aggregatePartResults(results);
        const passedCount = results.filter((item) => item.status === 'passed').length;
        const summary = `答对 ${passedCount}/${results.length} 个小问。`;
        const repository = await getLocalRepository();
        const saved = await (previewStore ?? repository).saveProblemAttempt({
          problemId: currentProblem.id,
          answer: { kind: 'parts', parts: answers },
          status: overall.status,
          score: overall.score,
          feedback: summary,
          result: {
            ...(mistakeRoundId ? { mistakeRoundId } : {}),
            classSessionId: launch.classSessionId ?? null,
            feedback: summary,
            autoGraded: results.every((item) => item.status !== 'pending'),
            gradingProvider: 'local',
            // The snapshot includes older answers too. Only the submitted parts get a new record.
            submittedLabels: [...completedLabels],
            parts: results,
          },
        });
        if (!previewStore)
          void queueProblemAttempt(
            repository,
            currentProblem.courseId,
            saved.attempt,
            launch.classSessionId,
          ).catch(() => undefined);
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
              ),
        );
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
        if (sequence === snapshotSequence.current) setSubmitting(false);
      }
    },
    [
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
  // 「问 Agent」交给主聊天：发送时现读最新的作答，完整解答答完才记求助。
  const coachInputs = {
    problem: displayedProblem ?? currentProblem,
    answer: isMultipart
      ? ({ kind: 'parts', parts: { ...savedParts.answers, ...partDrafts } } as LocalProblemAnswer)
      : answer,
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
    if (!answer) return;
    await persistLearningAction(
      'solution_viewed',
      isMultipart ? { kind: 'parts', parts: { ...savedParts.answers, ...partDrafts } } : answer,
    );
  };

  const revealHiddenTests = async (part: string, remember: boolean) => {
    if (!currentProblem || !answer || snapshotBusy) return;
    const saved = await persistLearningAction(
      'hidden_tests_viewed',
      isMultipart ? { kind: 'parts', parts: { ...savedParts.answers, ...partDrafts } } : answer,
    );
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
      setHiddenConfirm(null);
      if (remember) {
        try {
          rememberSolutionReminder(
            window.localStorage,
            `${solutionReminderKey(accountStorageKey('syntara.problem-preferences'))}:hidden-tests`,
          );
        } catch {
          // The reveal succeeded even if the optional reminder preference could not be saved.
        }
      }
    } catch (cause) {
      if (sequence === snapshotSequence.current)
        setSolutionError(cause instanceof Error ? cause.message : '隐藏测试暂时无法读取，请重试。');
    } finally {
      if (sequence === snapshotSequence.current) setSnapshotBusy(false);
    }
  };
  const requestHiddenTests = (part = '') => {
    setSubmissionNotice(null);
    if (revealedHiddenTests[part] || snapshotBusy) return;
    setSolutionError(null);
    setHiddenConfirm(part);
    if (
      skipsSolutionReminder(
        window.localStorage,
        `${solutionReminderKey(accountStorageKey('syntara.problem-preferences'))}:hidden-tests`,
      )
    )
      void revealHiddenTests(part, false);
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

  const dirtyLabels = parts
    .filter(
      ({ label }) =>
        !emptyCodeParts.has(label) &&
        partDraftIsDirty(partDrafts[label], savedParts.submitted[label]) &&
        partAnswerHasContent(activeDraft(label, partDrafts[label])),
    )
    .map(({ label }) => label);
  const submitWritten = useAfterWordSave(word.before, (label?: string) => {
    if (label) {
      if (dirtyLabels.includes(label)) void submitParts([label]);
      else setError('请先填写作答内容。');
      return;
    }
    if (isMultipart) {
      if (dirtyLabels.length) void submitParts(dirtyLabels);
      else setError('请先填写作答内容。');
    } else if (hasAnswer) void submitAnswer();
    else setError('请先写下解答。');
  });
  const askAfterSave = useAfterWordSave(word.before, askAgent);
  const solutionAfterSave = useAfterWordSave(word.before, requestSolution);
  const exitButton = embedded ? (
    <button
      type="button"
      className="phone-glass-button"
      onClick={() => word.before(onBack)}
      disabled={snapshotBusy}
      title="返回题库"
      aria-label="返回题库"
    >
      <ChevronLeft size={18} />
    </button>
  ) : (
    <button
      type="button"
      className="phone-glass-button pp-close"
      onClick={() => word.before(onMinimize ?? onBack)}
      disabled={snapshotBusy}
      aria-label={onMinimize ? '最小化做题' : '关闭做题'}
    >
      {onMinimize ? <Minus size={22} /> : <X size={22} />}
    </button>
  );
  if (!currentProblem || orderedIds.length === 0) {
    return (
      <section className="native-problem-practice">
        <header className="pp-header">
          <div className="pp-progress">
            <strong>没有可练习的题目</strong>
          </div>
          {exitButton}
        </header>
      </section>
    );
  }

  const sheetNumber = launch.numbers?.[currentId] ?? currentIndex + 1;
  const sheetEdition = edition ?? {
    course: chapterTitle || (language === 'zh-CN' ? '练习' : 'Practice'),
    source: '',
    marks:
      currentProblem.sourceMarks ??
      (handout && typeof currentProblem.grading.points === 'number'
        ? currentProblem.grading.points
        : null),
  };
  const selectPart = (label: string) =>
    word.before(() => {
      setPartSelection({ problemId: currentProblem.id, label });
      setRightTab('answer');
      setStemCollapsed(false);
      if (
        !parts.some(
          (part) =>
            part.label === label &&
            ['short_answer', 'calculation', 'proof', 'fill_blank'].includes(part.type),
        )
      )
        setLeftTab('description');
    });
  const toggleWriting = () =>
    word.before(() => {
      if (drawing) {
        setDrawingId(draftId);
        return;
      }
      if (!paper && !handwritingMode) resizePanes(25);
      setHandwritingModes((current) => ({ ...current, [handwritingModeKey]: !handwritingMode }));
    });
  const rightTabs: Array<{ id: RightTab; label: string; icon: typeof Code2 }> = isCode
    ? [
        { id: 'code', label: '代码', icon: Code2 },
        { id: 'tests', label: usesWorksheetChecklist ? 'Checklist' : '测试', icon: FileCode2 },
        { id: 'history', label: '记录', icon: Terminal },
      ]
    : [
        {
          id: 'answer',
          label: structuredRacket || (isMultipart && activePart?.type === 'code') ? '代码' : '作答',
          icon:
            structuredRacket || (isMultipart && activePart?.type === 'code')
              ? Code2
              : SendHorizontal,
        },
        ...(activePartCode || structuredRacket
          ? [{ id: 'tests' as const, label: '测试', icon: FileCode2 }]
          : []),
        { id: 'history', label: '记录', icon: Terminal },
      ];
  if (renderClassroomStats) {
    rightTabs.push({ id: 'stats', label: '统计', icon: ChartNoAxesColumn });
  }

  const progressPresentation = PROGRESS_PRESENTATION[document?.progress?.status ?? ''];
  const ProgressIcon = progressPresentation?.icon ?? CircleDashed;
  const lastSubmission = document?.attempts.find(
    (item) => (item.kind === 'answer' || item.kind === 'submit') && !item.result?.event,
  );

  const passed = orderedIds.filter((id) => statuses.get(id) === 'passed').length;
  const renderSheet = (done?: () => void) => (
    <div
      className={wordView ? 'rr-bank-grid' : embedded ? 'pr-sheet-grid' : 'pp-sheet-grid'}
      ref={wordView ? bindInlineSheet : sheetRef}
      role="list"
      aria-label="答题卡"
    >
      {orderedIds.map((id, index) => (
        <span key={id} role="listitem">
          <SheetCell
            size={wordView ? 'inline' : 'sm'}
            disabled={snapshotBusy || submitting || photoBusy}
            number={launch.numbers?.[id] ?? index + 1}
            status={statuses.get(id)}
            previouslyIncorrect={
              !mistakeRoundId &&
              (mistakes.has(id) ||
                (document?.problem.id === id && document.attempts.some(problemAttemptHasMistake)))
            }
            current={id === currentId}
            title={
              paper
                ? problemMap.get(id)?.title.split('·').at(-1)?.trim()
                : problemMap.get(id)?.title
            }
            onClick={() => {
              setCurrentId(id);
              done?.();
            }}
          />
        </span>
      ))}
    </div>
  );
  const classroom =
    !draftPreview &&
    teacher &&
    currentProblem.status === 'published' &&
    !isPrivateProblem(courseLayers, currentProblem.id) ? (
      <PracticeClassroomPicker
        key={`${teacher.id}:${currentProblem.courseId}`}
        teacherId={teacher.id}
        courseId={currentProblem.courseId}
        problemId={currentProblem.id}
      />
    ) : null;
  const photoInput = (
    <PhotoAnswerInput
      key={handwritingModeKey}
      draftPreview={draftPreview}
      bankParts={
        wordView && writtenPart && wordParts.length > 1
          ? {
              root: word.root,
              active: writtenPart.label,
              eligible: wordParts.filter((p) => p.written && !p.fields).map((p) => p.part.label),
              select: (label) => setPartSelection({ problemId: currentProblem.id, label }),
            }
          : undefined
      }
      submissionLabel={
        wordView
          ? writtenPart
            ? `图片作答 ${formatPartLabel(writtenPart.label)}`
            : '图片作答'
          : undefined
      }
      maxImageBytes={writtenPart ? 180 * 1024 : undefined}
      disabled={loading || submitting || snapshotBusy}
      onBusyChange={setPhotoBusy}
      onError={setError}
      onSubmit={async (images) => {
        if (writtenPart) {
          await submitParts([writtenPart.label], {
            [writtenPart.label]: { images },
          });
        } else {
          await submitAnswer(images);
        }
      }}
    />
  );
  const answerTools =
    !readingPaper &&
    rightTab !== 'stats' &&
    (embedded || rightTab !== 'answer' || !handwritingMode) ? (
      <>
        <button
          type="button"
          className="pp-run-button pp-reset-button"
          title={isCode ? '恢复起始代码并重新作答' : '清空本次作答'}
          disabled={reviewing || loading || submitting || snapshotBusy || debugRunning || photoBusy}
          onClick={() => {
            setSolutionError(null);
            setResetConfirm(true);
          }}
        >
          <RotateCcw size={13} />
          重置
        </button>
        {(hasReference || reviewing) && (
          <button
            type="button"
            className={cn('pp-run-button pp-solution-button', reviewing && 'is-active')}
            aria-pressed={reviewing}
            title={reviewing ? '收起答案' : '查看答案'}
            disabled={loading || submitting || snapshotBusy || debugRunning || photoBusy}
            onClick={() => {
              if (reviewing) closeReview();
              else solutionAfterSave();
            }}
          >
            <Eye size={13} />
            答案
          </button>
        )}
      </>
    ) : null;
  const submit = readingPaper ? null : reviewing ? (
    <button type="button" className="pp-submit pp-header-submit" disabled>
      <SendHorizontal size={14} />
      提交
    </button>
  ) : (
    <>
      {(wordView && (word.dirty || isMultipart)) || (paper && loading && isMultipart) ? (
        <button
          type="button"
          className="pp-submit pp-header-submit"
          disabled={
            loading ||
            submitting ||
            snapshotBusy ||
            photoBusy ||
            (!word.dirty && !dirtyLabels.length)
          }
          title={isMultipart ? '提交所有已作答且有改动的小问' : undefined}
          onClick={() => submitWritten()}
        >
          {submitting ? <GlassSpinner size={14} /> : <SendHorizontal size={14} />}
          提交
        </button>
      ) : isMultipart &&
        activePart &&
        (rightTab === 'answer' || (rightTab === 'tests' && activePartCode)) ? (
        <PartSubmitButton
          answer={
            activeDraft(
              activePart.label,
              partDrafts[activePart.label] ?? savedParts.answers[activePart.label],
            ) ?? {}
          }
          dirty={
            !emptyCodeParts.has(activePart.label) &&
            partDraftIsDirty(partDrafts[activePart.label], savedParts.submitted[activePart.label])
          }
          submitting={loading || submitting || snapshotBusy || debugRunning || photoBusy}
          onSubmit={() => void submitParts([activePart.label])}
        />
      ) : null}
      {!isMultipart &&
      !(wordView && word.dirty) &&
      ((rightTab === 'answer' && !isCode) || (wordView && (isCode || !!structuredRacket))) ? (
        <button
          type="button"
          className="pp-submit pp-header-submit"
          disabled={
            loading || !hasAnswer || submitting || debugRunning || photoBusy || snapshotBusy
          }
          onClick={() => (wordView ? submitWritten() : void submitAnswer())}
        >
          {submitting ? <GlassSpinner size={14} /> : <SendHorizontal size={14} />}提交
        </button>
      ) : null}
    </>
  );
  const download =
    edition && displayedProblem ? (
      <PaperDownload
        edition={edition}
        content={displayedProblem.publicContent}
        language={language}
      />
    ) : null;
  const agent =
    !draftPreview && onAskAgent && currentProblem ? (
      <ProblemAgentAskMenu disabled={loading} onAsk={askAfterSave} />
    ) : null;
  const points =
    showGameInvite && gameStatus ? (
      <PracticeGamePoints
        total={gameWallet(gameStatus)}
        gain={gameGain}
        onOpen={gameInvite.onPlay}
      />
    ) : null;
  const header = !embedded && (
    <header className="pp-header">
      <div className="pp-header-context">
        <div
          className="pp-question-picker"
          ref={sheetAnchorRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && sheetOpen) {
              event.preventDefault();
              event.stopPropagation();
              setSheetOpen(false);
              sheetTriggerRef.current?.focus();
            }
          }}
        >
          <button
            ref={sheetTriggerRef}
            type="button"
            className="pp-question-trigger"
            aria-expanded={sheetOpen}
            aria-controls={sheetId}
            disabled={snapshotBusy}
            aria-label={
              paper
                ? sheetEdition.course + ' 答题卡'
                : '第 ' + (currentIndex + 1) + ' 题，共 ' + total + ' 题，答题卡'
            }
            onClick={() => setSheetOpen((open) => !open)}
          >
            {paper ? (
              <span>{sheetEdition.course} · 答题卡</span>
            ) : (
              <>
                {chapterTitle ? <span className="pp-question-chapter">{chapterTitle}</span> : null}
                {displayedProblem &&
                  paperLabels(displayedProblem.tags).some((label) => courseSeries.test(label)) && (
                    <span>{courseQuestionNumber(displayedProblem.tags)}</span>
                  )}
                <span className="pp-question-count">
                  第 {currentIndex + 1} / {total} 题
                </span>
              </>
            )}
            <ChevronDown size={16} aria-hidden />
          </button>
          {sheetOpen ? (
            <div className="pp-sheet-popover" id={sheetId}>
              <div className="pp-sheet-heading">
                <strong>答题卡</strong>
                <span>
                  {passed} / {total} 通过
                </span>
              </div>
              {renderSheet(() => {
                setSheetOpen(false);
                sheetTriggerRef.current?.focus();
              })}
            </div>
          ) : null}
        </div>
        {!teacher && !launch.teacherPreview ? (
          <span
            className="pp-progress-track"
            role="progressbar"
            aria-label="当前题目位置"
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={currentIndex + 1}
          >
            <span style={{ width: Math.round(((currentIndex + 1) / total) * 100) + '%' }}>
              <img src={marbleImages[DIFFICULTY_MARBLES[currentProblem.difficulty]]} alt="" />
            </span>
          </span>
        ) : null}
        {classroom}
      </div>
      <div className="pp-top-answer-actions" role="group" aria-label="题目操作">
        {answerTools}
        {submit}
      </div>
      <div className="pp-header-tools">
        <PaperTools
          paper={paper}
          onToggle={() =>
            word.before(() => {
              closeReview();
              setSplitStudy((v) => !v);
            })
          }
        >
          {download}
        </PaperTools>
        {agent}
        {canSwitchLanguage ? (
          <ContentLanguageSwitch
            label="题目语言"
            value={language}
            onChange={(value) => word.before(() => chooseLanguage(value))}
            busy={submitting || snapshotBusy}
          />
        ) : null}
        {points}
        <div className="pp-nav">
          <button
            type="button"
            className="phone-glass-button"
            disabled={currentIndex <= 0 || snapshotBusy || submitting || photoBusy}
            onClick={() => goRelative(-1)}
            aria-label="上一题"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="phone-glass-button"
            disabled={currentIndex >= total - 1 || snapshotBusy || submitting || photoBusy}
            onClick={() => goRelative(1)}
            aria-label="下一题"
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      {exitButton}
    </header>
  );

  const previousParts =
    paper &&
    edition &&
    ['MAT102', 'MAT135', 'MAT136', 'CSC108'].includes(edition.course) &&
    activePart &&
    activePart !== parts[0] ? (
      <details className="ut-previous-parts" key={currentId}>
        <summary>{language === 'zh-CN' ? '查看前面小问的条件' : 'Review earlier parts'}</summary>
        {parts.slice(0, parts.indexOf(activePart)).map((part) => (
          <ProblemRichText key={part.label} content={'(' + part.label + ') ' + part.prompt} />
        ))}
      </details>
    ) : null;
  const wordResult = savedParts.results.find((result) => result.label === sheetPart?.label);

  const tableResults = sheetPart
    ? wordResult?.cells
    : (attemptsForEditor.find((item) => Array.isArray(item.result?.cells))?.result?.cells as
        | Array<{ key: string; correct: boolean }>
        | undefined);
  const changeCode = (code: string) => {
    setFeedback(null);
    if (draftRef.current) {
      draftRef.current.code = code;
      draftRef.current.dirty = true;
    }
    setAnswer({ kind: 'code', code });
    publicTestReceipts.current.delete(JSON.stringify([currentProblem.id, '']));
  };
  const debugConsole = (
    <div className="pp-debug-console">
      <label className="pp-debug-input">
        <span>调试代码</span>
        <textarea
          value={debugInput}
          onChange={(event) => setDebugInput(event.target.value)}
          placeholder={serverRunsCode ? '(displayln (square 12))' : 'print(square(12))'}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
        />
      </label>
      <div className="pp-debug-result">
        <h3>输出</h3>
        <PythonRunOutput
          result={debugResult}
          stale={debugResult.phase !== 'idle' && debugProgram !== debugCode}
        />
      </div>
    </div>
  );
  const codeEditorFor = (previewCode?: string) =>
    isCode && answer?.kind === 'code' ? (
      codeSlots &&
      (!handout || extractSlotValues(codeSlots.template, codeSlots.slots, answer.code)) ? (
        <CodeSlots
          template={codeSlots}
          locale={language}
          className="min-h-0 flex-1 rounded-none border-0 shadow-none"
          value={answer.code}
          previewCode={previewCode}
          onChange={changeCode}
        />
      ) : (
        <CodeBlock
          plain={wordView}
          value={answer.code}
          previewCode={previewCode}
          onChange={changeCode}
          locale="zh-CN"
          language={codeLanguage}
          placeholder={serverRunsCode ? ';; 在此编写 Racket 代码' : '# 在此编写 Python 代码'}
          className="pp-code-editor"
        />
      )
    ) : null;
  const codeEditor = codeEditorFor(previewCode);
  const codeTests =
    !draftPreview && isCode && answer?.kind === 'code' ? (
      <NativeCodePlayground
        key={currentProblem.id}
        code={runnableCode}
        files={
          Array.isArray(publicContent.files) ? (publicContent.files as NotebookCodeFile[]) : []
        }
        stdin={typeof publicContent.stdin === 'string' ? publicContent.stdin : undefined}
        tests={usesWorksheetChecklist ? [] : visibleCodeTests(codeContent ?? {})}
        checklist={
          usesWorksheetChecklist ? (
            <WorksheetChecklist
              code={displayedCode}
              onCheck={async (code) => {
                const reply = await gradeNativeCode({
                  courseId: currentProblem.courseId,
                  problemId: currentProblem.id,
                  attemptId: `run_${crypto.randomUUID().replace(/-/g, '')}`,
                  code,
                  language: 'en-US',
                  mode: 'run',
                  teacherPreview: launch.teacherPreview,
                });
                const items = notebookDesignRecipeCheckSchema
                  .array()
                  .safeParse(reply.result.designRecipe);
                if (!items.success) throw new Error('The checklist did not return results.');
                return items.data;
              }}
            />
          ) : undefined
        }
        runAllTarget={wordView ? undefined : runAllTarget}
        example={codeContent?.sampleIO?.[0]?.input}
        language={codeLanguage}
        onRunTests={serverRunsPublicTests ? serverRunPublicTests : undefined}
        onPublicTestResult={(code, passed) => {
          if (previewCode || code !== runnableCode) return;
          publicTestReceipts.current.set(JSON.stringify([currentProblem.id, '']), {
            code: answer.code,
            passed,
          });
        }}
        onRunScript={serverRunsCode ? serverRunCode : undefined}
        onTestRun={(code, passed, target) => {
          // 服务端运行的公开测试已由判题接口记录。
          if (previewCode || previewStore || (serverRunsPublicTests && target === 'public')) return;
          void getLocalRepository()
            .then((repository) =>
              queueProblemTestRun(repository, {
                courseId: currentProblem.courseId,
                problemId: currentProblem.id,
                code,
                passed,
                target,
              }),
            )
            .catch(() => undefined);
        }}
        hiddenTests={previewCode ? undefined : revealedHiddenTests['']}
        onViewHiddenTests={
          previewCode || usesWorksheetChecklist ? undefined : () => requestHiddenTests()
        }
        onRunHiddenTests={
          previewCode || loadHiddenTests ? undefined : (code, ids) => runHiddenTests('', code, ids)
        }
      />
    ) : null;
  const partControls = (label?: string) => (
    <MultipartPractice
      responseOnly={wordView && !!label}
      key={`${currentProblem.id}:${handwritingReset}`}
      parts={parts}
      handwritingMode={handwritingMode}
      handwritingHeaderId={handwritingHeaderId}
      handwritingKey={handwritingDraftKey(
        classroomDraftAccount(accountStorageKey('syntara.handwriting.v1'), draftScope),
        currentProblem.courseId,
        currentProblem.id,
      )}
      formulaRef={label ? undefined : partFormulaRef}
      navigationTarget={label ? undefined : partNavigationTarget}
      activePartLabel={label ?? activePart?.label}
      onSelectPart={selectPart}
      locale={language}
      drafts={partDrafts}
      saved={savedParts.answers}
      results={savedParts.results}
      paged={stackedPanes}
      submitting={submitting || snapshotBusy}
      error={error}
      onChange={(label, next) => {
        if (next.code !== partDrafts[label]?.code)
          publicTestReceipts.current.delete(JSON.stringify([currentProblem.id, label]));
        setPartDrafts((current) => ({ ...current, [label]: next }));
      }}
      onSubmit={(labels) => void submitParts(labels)}
      onRunCode={draftPreview ? undefined : runCodePart}
      onPublicTestResult={(label, code, passed) => {
        publicTestReceipts.current.set(JSON.stringify([currentProblem.id, label]), {
          code,
          passed,
        });
      }}
      hiddenTests={revealedHiddenTests}
      onViewHiddenTests={draftPreview ? undefined : requestHiddenTests}
      onRunHiddenTests={draftPreview || loadHiddenTests ? undefined : runHiddenTests}
    />
  );
  const answerControls =
    !isMultipart && !isCode ? (
      <>
        {structuredRacket && (answer?.kind === 'table' || answer?.kind === 'text') ? (
          <NativeRacketAnswer
            key={`${currentProblem.id}:${handwritingReset}`}
            spec={structuredRacket}
            booleanTable={booleanTable}
            content={publicContent}
            grading={currentProblem.grading}
            value={answer.kind === 'table' ? answer : { text: answer.text }}
            draftKey={structuredRacketDraftKey}
            activePanel={!draftPreview && rightTab === 'tests' ? 'tests' : 'code'}
            lastAttemptAt={attemptsForEditor[0]?.createdAt}
            disabled={loading || submitting || snapshotBusy}
            onChange={(sourceCode, cells) => {
              setFeedback(null);
              setAnswer((current) =>
                current?.kind === 'table'
                  ? { ...current, cells, sourceCode }
                  : current?.kind === 'text'
                    ? { ...current, text: sourceCode }
                    : current,
              );
            }}
          />
        ) : null}
        {!structuredRacket && currentProblem.type === 'table' && answer?.kind === 'table' ? (
          <TableInput
            allowRun={!draftPreview}
            content={publicContent as NotebookProblemPublicTable}
            locale={language}
            values={answer.cells}
            results={tableResults}
            disabled={submitting}
            onChange={(cells) =>
              setAnswer((current) => (current?.kind === 'table' ? { ...current, cells } : current))
            }
          />
        ) : null}
        {currentProblem.type === 'choice' && answer?.kind === 'choice' ? (
          <ProblemChoices
            problem={displayedProblem!}
            word={wordView}
            selectedIds={answer.selectedOptionIds}
            onSelect={toggleChoice}
          />
        ) : null}

        {memoryModel?.editable && answer?.kind === 'blanks' ? (
          <ProblemMemoryModel
            diagram={memoryModel.diagram}
            locale={language}
            answer={{
              values: answer.blanks,
              disabled: loading || submitting || snapshotBusy,
              onChange: (id, value) => {
                setFeedback(null);
                setAnswer((current) =>
                  current?.kind === 'blanks'
                    ? { ...current, blanks: { ...current.blanks, [id]: value } }
                    : current,
                );
              },
            }}
          />
        ) : inlineBlanks && answer?.kind === 'blanks' ? (
          <InlineCodeBlanks
            template={inlineBlanks.template}
            values={answer.blanks}
            disabled={submitting}
            onChange={(id, value) => {
              setFeedback(null);
              setAnswer((current) =>
                current?.kind === 'blanks'
                  ? { ...current, blanks: { ...current.blanks, [id]: value } }
                  : current,
              );
            }}
          />
        ) : currentProblem.type === 'fill_blank' && answer?.kind === 'blanks' ? (
          <div className="native-blank-answer-list">
            {(Array.isArray(publicContent.blanks) ? publicContent.blanks : []).map(
              (item, index) => {
                const blank = item as { id: string; placeholder?: string };
                return (
                  <label key={blank.id} className="native-blank-answer-row">
                    <span>{index + 1}</span>
                    <textarea
                      rows={Math.max(1, (answer.blanks[blank.id] ?? '').split('\n').length)}
                      ref={(editor) => blankFormulaEditor.registerEditor(blank.id, editor)}
                      onFocus={() => blankFormulaEditor.activateEditor(blank.id)}
                      aria-label={`第 ${index + 1} 空：${blank.placeholder ?? blank.id}`}
                      placeholder={blank.placeholder ?? '填写答案'}
                      value={answer.blanks[blank.id] ?? ''}
                      disabled={submitting}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => {
                        setFeedback(null);
                        setAnswer({
                          kind: 'blanks',
                          blanks: { ...answer.blanks, [blank.id]: event.target.value },
                        });
                      }}
                    />
                  </label>
                );
              },
            )}
          </div>
        ) : null}
      </>
    ) : null;
  const codeActions: WordCodeActions = {
    language: codeLanguage,
    panel: rightTab === 'tests' ? 'tests' : visibleLeftTab === 'output' ? 'debug' : 'code',
    onPanelChange(panel) {
      setRightTab(panel === 'tests' ? 'tests' : 'code');
      setLeftTab(panel === 'debug' ? 'output' : 'description');
    },
    runDebug,
    running: debugRunning,
    disabled: draftPreview || loading || submitting || snapshotBusy,
  };
  function responseFor(layout?: WordPartLayout) {
    const fields = layout ? layout.fields : wordFields;
    if (fields?.inline) {
      const label = layout?.part.label;
      const values = label
        ? (partDrafts[label] ?? savedParts.answers[label])?.blanks
        : answer?.kind === 'blanks'
          ? answer.blanks
          : undefined;
      return (
        <WordInlineBlanks
          content={fields.inline}
          values={values}
          locale={language}
          onChange={(id, value) => {
            setFeedback(null);
            if (label) {
              setPartDrafts((current) => {
                const draft = current[label] ?? savedParts.answers[label];
                return {
                  ...current,
                  [label]: {
                    ...draft,
                    blanks: editWordBlank(fields.inline, draft?.blanks, id, value),
                  },
                };
              });
            } else {
              setAnswer((current) =>
                current?.kind === 'blanks'
                  ? { ...current, blanks: editWordBlank(fields.inline, current.blanks, id, value) }
                  : current,
              );
            }
          }}
        />
      );
    }
    if (fields?.kind === 'table' || (!layout && matrix)) return null;
    if (layout ? layout.written : writtenResponse) return null;
    const field = layout?.content ?? wordContent;
    const code = layout?.part.type === 'code';
    const selected = !layout || layout === selectedPage;
    const tests = selected && rightTab === 'tests';
    return isCode ? (
      <WordCodeAnswer
        {...codeActions}
        editor={previewCode ? codeEditorFor() : codeEditor}
        tests={codeTests}
        debug={debugConsole}
      />
    ) : (
      <div
        data-multiple={field.selectionMode === 'multiple' || undefined}
        className={cn(
          'word-response',
          code && 'pp-code-body',
          tests ? 'is-code-tests' : 'is-code-editor',
        )}
      >
        {(structuredRacket || code) && (
          <div
            className="pp-tabs"
            role="group"
            aria-label="代码作答"
            data-panel-label={
              tests
                ? '测试'
                : structuredRacket
                  ? 'Racket'
                  : codeLanguageLabel(activePartCode?.language)
            }
          >
            {(['answer', 'tests'] as const).map((id) => (
              <button
                key={id}
                type="button"
                className={cn('pp-tab', id === (tests ? 'tests' : 'answer') && 'is-active')}
                aria-pressed={id === (tests ? 'tests' : 'answer')}
                disabled={draftPreview}
                title={draftPreview && id === 'tests' ? '草稿试做不运行测试' : undefined}
                onClick={() => setRightTab(id)}
              >
                {id === 'answer' ? (booleanTable ? '作答' : '代码') : '测试'}
              </button>
            ))}
          </div>
        )}
        {layout ? partControls(layout.part.label) : answerControls}
      </div>
    );
  }
  const responseTools = draftPreview ? null : isCode ? (
    <WordCodeTools {...codeActions} />
  ) : activePartCode || structuredRacket ? (
    <button
      type="button"
      className="pr-code-panel"
      aria-pressed={rightTab === 'tests'}
      disabled={submitting || snapshotBusy}
      onClick={() => {
        setLeftTab('description');
        setRightTab(rightTab === 'tests' ? 'answer' : 'tests');
      }}
    >
      {rightTab === 'tests' ? <Code2 /> : <FileCode2 />}
      {rightTab === 'tests' ? (booleanTable ? '返回作答' : '返回代码') : '查看测试'}
    </button>
  ) : null;
  const wordStem = () => {
    const source = wordDisplayText(publicContent, wordContent, stem);
    if (!sheetPart && wordFields?.kind === 'table') return wordFields.prompt;
    if (handout && publicContent.handoutPrintedPrompt && wordFields?.inline)
      return [publicContent.stem, wordFields.inline.question].filter(Boolean).join('\n\n');
    if (codeContent)
      return wordCodePrompt(asCodeContent(wordContent), wordContent.template, language);
    if (!booleanTable && structuredRacket?.mode === 'constants' && currentProblem.type === 'table')
      return [source, ...constantStatements(publicContent as NotebookProblemPublicTable)].join(
        '\n\n',
      );
    return sheetPart ? source : (wordFields?.inline?.question ?? wordFields?.prompt ?? source);
  };
  function reviewsFor(layout?: WordPartLayout, template?: ReactNode) {
    if (!displayedProblem) return null;
    const label = layout?.part.label;
    const active = readingPaper && reviewPart === label;
    const review = reviews.get(label);
    if (!review) return null;
    const { problem, records } = review;
    const selected = active && replay ? records.findIndex((item) => item.id === replay.id) : -1;
    const visible = records.slice(0, Math.max(historyVisibleCount, selected + 1));
    const fields = layout ? layout.fields : wordFields;
    const selectedIds = layout
      ? (partDrafts[layout.part.label] ?? savedParts.answers[layout.part.label])?.selectedOptionIds
      : answer?.kind === 'choice'
        ? answer.selectedOptionIds
        : undefined;
    const code = !layout && isCode && answer?.kind === 'code' ? solution?.code : undefined;
    return (
      <ReviewViews
        options={{
          problem,
          fields,
          matrix,
          locale: language,
          selectedIds,
          partLabel: label,
          overviewProblem: layout && layout === wordParts.at(-1) ? displayedProblem : undefined,
        }}
        reference={!!keys.get(label)}
        records={visible}
        mode={!active ? 'answer' : readingHistory ? 'history' : 'solution'}
        selected={replay?.id}
        template={template}
        program={
          code ? (
            <div className="word-response-body">
              <WordCodeAnswer
                {...codeActions}
                panel={previewCode ? codeActions.panel : 'code'}
                editor={codeEditorFor(code)}
                tests={previewCode && codeTests}
                debug={previewCode && debugConsole}
              />
            </div>
          ) : undefined
        }
      />
    );
  }
  const reviewTools = readingSolution ? (
    <WordSolutionTools sheet={word.root} exit={closeReview} code={isCode} parts={parts} />
  ) : (
    readingHistory && (
      <WordAttemptPicker
        inline
        records={records}
        selected={replay?.id}
        exampleCount={exampleCount}
        visibleCount={historyVisibleCount}
        syncing={historySyncing}
        error={historySyncError}
        hasMore={!!historyCursor || records.length > historyVisibleCount}
        loadMore={() => void loadMoreHistory()}
        select={(id) => setWordReview({ kind: 'history', problemId: currentId, id })}
      />
    )
  );
  const historyContent = !wordView && historyOpen && (
    <>
      {historySyncError && (
        <p role="status">
          {historySyncError}{' '}
          <button type="button" disabled={historySyncing} onClick={() => void loadMoreHistory()}>
            重试
          </button>
        </p>
      )}
      {document?.attempts.length || examples?.length ? (
        <AttemptHistory
          key={
            examples
              ? currentProblem.id + ':' + document?.attempts.find((item) => !item.result?.event)?.id
              : currentProblem.id
          }
          attempts={document?.attempts ?? []}
          examples={examples}
          language={historyCodeLanguage}
          visibleCount={historyVisibleCount}
        />
      ) : (
        <LearningEmptyState title="还没有作答记录" compact />
      )}
      {historyCursor ||
      (document?.attempts.length ?? 0) + (examples?.length ?? 0) > historyVisibleCount ? (
        <button type="button" disabled={historySyncing} onClick={() => void loadMoreHistory()}>
          {historySyncing ? '正在同步…' : '加载更早记录'}
        </button>
      ) : null}
    </>
  );
  function examPages(problem: LocalProblem): BankPage[] {
    const prompt = {
      course: sheetEdition.course,
      title: sheetEdition.source,
      question: wordStem(),
      images:
        !isMultipart && wordFields?.inline
          ? wordFields.inline.promptImages
          : questionImages(wordContent),
      number: sheetNumber,
      sourceQuestion: currentProblem?.sourceQuestion,
      language,
    };

    if (!isMultipart) {
      const text = answer?.kind === 'text' ? answer.text : '';
      const editingMatrix = matrix && !reviewing;
      const template =
        !matrix && !handout && writtenResponse && currentProblem?.type === 'short_answer'
          ? writtenCode(prompt.question, text)
          : undefined;
      const response = template ? (
        <div className="word-code-answer">
          <div className="word-code-editor">
            <CodeSlots
              key={wordKey}
              template={template.spec}
              value={template.code}
              locale={language}
              disabled={submitting || snapshotBusy || reviewing}
              onChange={(next) => {
                setFeedback(null);
                setAnswer((current) =>
                  current?.kind === 'text' ? { ...current, text: template.save(next) } : current,
                );
              }}
            />
          </div>
        </div>
      ) : (
        responseFor()
      );
      return [
        {
          draftKey: wordKey,
          answerSize: bankAnswerSize(problem),
          kind: structuredRacket || template ? 'code' : matrix ? 'table' : (answer?.kind ?? 'text'),
          written:
            (writtenResponse && !template && answer?.kind === 'text') ||
            (answerGrid && answer?.kind === 'table')
              ? answer
              : undefined,
          grid:
            answerGrid && answer
              ? {
                  content: answerGrid,
                  cells:
                    answer.kind === 'table' ? answer.cells : writtenGridCells(answerGrid, text),
                }
              : undefined,
          memory: readProblemMemoryDiagram(wordContent),
          blanks: answer?.kind === 'blanks' ? answer : undefined,
          editBlanks: (next) => {
            setFeedback(null);
            setAnswer(next);
          },
          hasKey: !!keys.get(undefined),
          canSubmit: word.dirty || hasAnswer,
          feedback: feedback ?? undefined,
          show: readingPaper,
          prompt: {
            ...prompt,
            question: template?.prompt ?? matrix?.prompt ?? prompt.question,
            points: sheetEdition.marks ?? undefined,
            answerBox: writtenResponse && !editingMatrix && !template,
            answerHint: editingMatrix
              ? language === 'zh-CN'
                ? '在空格内作答，可在表格下方补充说明。'
                : 'Fill in the cells. Add any notes below the table.'
              : wordChoiceInstruction(wordContent, language),
          },
          response,

          attachment: drawing && answer?.kind === 'text' && (
            <DrawingAttachment
              answer={answer.handwriting}
              background={drawing.background}
              edit={toggleWriting}
              busy={submitting || snapshotBusy || photoBusy}
              english={language === 'en-US'}
            />
          ),
          reviews: reviewsFor(
            undefined,
            template && <ProblemRichText content={template.printedTemplate} />,
          ),

          changed: word.changed,
        },
      ];
    }
    // Use the original wording for sizing in both languages. Labels are
    // stable across localized copies, even if their presentation order differs.
    const originalParts = multipartParts(problem);
    const partTotal = parts.reduce((sum, part) => sum + part.points, 0);
    return wordParts.map((layout, index) => {
      const { part, fields } = layout;
      const { label } = part;
      const draftKey = wordKeyFor(label);
      const draft = partDrafts[label] ?? savedParts.answers[label];
      const result = savedParts.results.find((r) => r.label === label);
      return {
        draftKey,
        answerSize: bankAnswerSize(
          problem,
          originalParts.find((source) => source.label === label) ?? part,
        ),
        revision: partRevisions[label],
        kind: part.type === 'fill_blank' ? 'blanks' : layout.written ? 'text' : part.type,
        grid:
          fields?.kind === 'table'
            ? { content: fields.table, cells: fields.toCells(draft?.cells) }
            : undefined,
        written:
          fields?.kind === 'table'
            ? { kind: 'table', cells: draft?.cells ?? {}, wordDocx: draft?.wordDocx }
            : layout.written
              ? {
                  kind: 'text',
                  text: draft?.text ?? '',
                  wordDocx: draft?.wordDocx,
                  images: draft?.images,
                  handwriting: draft?.handwriting,
                }
              : undefined,
        memory: readProblemMemoryDiagram(layout.content),
        blanks:
          part.type === 'fill_blank'
            ? { kind: 'blanks', blanks: draft?.blanks ?? {}, drawing: draft?.drawing }
            : undefined,
        editBlanks: (next) => {
          setFeedback(null);
          setPartDrafts((prev) => ({
            ...prev,
            [label]: { ...prev[label], blanks: next.blanks, drawing: next.drawing },
          }));
        },
        hasKey: !!keys.get(label),
        canSubmit: dirtyLabels.includes(label) || word.isPending(draftKey),
        feedback:
          dirtyLabels.includes(label) ||
          word.isPending(draftKey) ||
          (partDrafts[label] && !partAnswerHasContent(partDrafts[label]))
            ? undefined
            : result?.feedback,
        show: readingPaper && reviewPart === label,
        prompt: {
          ...prompt,
          continuation: index > 0,
          ...(currentProblem?.sourceMarks && !edition
            ? {
                points: currentProblem.sourcePartMarks?.[index],
                totalMarks: currentProblem.sourceMarks,
              }
            : partHeaderMarks(part.points, partTotal, sheetEdition.marks)),
          part: fields?.inline
            ? {
                ...layout.prompt,
                prompt: fields.inline.question,
                images: fields.inline.promptImages,
              }
            : layout.prompt,
          answerBox: layout.written,
          answerHint: wordChoiceInstruction(layout.content, language),
        },
        response: responseFor(layout),

        reviews: reviewsFor(layout),

        changed: (instance) =>
          word.changedPart(
            instance,
            draftKey,
            (text, cells, wordDocx) => {
              setFeedback(null);
              const update = wordPartAnswer(fields, text, cells);
              setPartDrafts((current) => ({
                ...current,
                [label]: { ...current[label], ...update, wordDocx },
              }));
            },
            fields?.kind === 'table' ? fields.table : undefined,
          ),
      };
    });
  }
  const editor =
    wordView && displayedProblem ? (
      <Suspense
        fallback={
          <div className="native-problem-practice-loading">
            <GlassSpinner size={18} />
            正在打开试题…
          </div>
        }
      >
        <BankReader
          temporaryInk={draftPreview}
          key={JSON.stringify([wordKey, language, handwritingReset])}
          session={word}
          problem={displayedProblem}
          pages={examPages(currentProblem)}
          active={sheetPart?.label}
          activate={(label) => {
            setPartSelection({ problemId: currentProblem.id, label });
            if (rightTab === 'tests') setRightTab('answer');
          }}
          busy={submitting || snapshotBusy || photoBusy || debugRunning}
          submit={submitWritten}
          openAnswer={solutionAfterSave}
          closeReview={closeReview}
          history={readingHistory && reviewTools}
          showHistory={(label) => {
            word.before(() => {
              setReviewPart(label);
              setSubmissionNotice(null);
              setWordReview({ kind: 'history', problemId: currentId });
            });
          }}
          reset={(label) =>
            word.before(() => {
              setResetPart(label);
              setSolutionError(null);
              setResetConfirm(true);
            })
          }
          error={error || solutionError || draftError}
          codeTools={responseTools}
          actions={
            <>
              {exitButton}
              {classroom}
              {points}
              {agent}
            </>
          }
          navigation={{
            index: currentIndex,
            part: writtenPart?.label,
            total,
            passed,
            disabled: snapshotBusy || submitting || photoBusy,
            move: goRelative,
            renderSheet,
            tools: (
              <>
                {!readingPaper && writtenResponse && (
                  <div className="wr-commands bank-writing">
                    <button
                      type="button"
                      onClick={toggleWriting}
                      disabled={submitting || snapshotBusy || photoBusy}
                    >
                      <PenLine />
                      {drawing ? '绘图' : '手写'}
                    </button>
                    {photoInput}
                  </div>
                )}
                {renderClassroomStats && (
                  <div className="wr-commands">
                    <button type="button" onClick={() => word.before(() => setRightTab('stats'))}>
                      <ChartNoAxesColumn />
                      统计
                    </button>
                  </div>
                )}
                {canSwitchLanguage && (
                  <div className="wr-commands bank-language">
                    <ContentLanguageSwitch
                      label="题目语言"
                      value={language}
                      onChange={(value) => word.before(() => chooseLanguage(value))}
                      busy={submitting || snapshotBusy}
                    />
                  </div>
                )}
              </>
            ),
          }}
        />
      </Suspense>
    ) : null;
  // Use the same image boundary as the locked Word prompt in split view
  // and while annotating. Explanation figures belong only to solution review.
  const statementImages = (
    <ProblemImageAssets
      content={publicContent as NotebookProblemPublicContent}
      images={questionImages(publicContent)?.filter(
        (image) => image.role !== 'explanation' && image.src?.trim(),
      )}
    />
  );
  const practice = (
    <>
      {submissionNotice ? (
        <NativeToast
          {...submissionNotice}
          className="pp-submission-notice"
          onDismiss={() => setSubmissionNotice(null)}
        />
      ) : null}
      {!wordView && header}
      {drawing && drawingId === draftId && (
        <ExamDrawing
          key={draftId}
          english={language === 'en-US'}
          draftKey={JSON.stringify([
            handwritingDraftKey(
              classroomDraftAccount(accountStorageKey('syntara.handwriting.v1'), draftScope),
              currentProblem.courseId,
              currentProblem.id,
            ),
            'diagram',
            currentProblem.updatedAt,
          ])}
          background={drawing.background}
          close={() => setDrawingId(undefined)}
          onChange={(page) => {
            setFeedback(null);
            setAnswer((current) =>
              current?.kind === 'text' ? { ...current, images: [], handwriting: page } : current,
            );
          }}
        >
          <ProblemRichText content={stem} />
          {statementImages}
        </ExamDrawing>
      )}
      {wordView ? (
        editor
      ) : embedded ? (
        <PracticeRibbon
          handout={!!handout}
          key={paper && handwritingMode ? 'handwriting' : 'practice'}
          title={chapterTitle ?? edition?.course}
          position={currentIndex + 1}
          total={total}
          passed={passed}
          locked={snapshotBusy || submitting || photoBusy}
          back={() => word.before(onBack)}
          move={goRelative}
          answerTools={answerTools}
          submit={submit}
          responseTools={!reviewing && !booleanTable && responseTools}
          inlineBlanks={!!wordFields?.inline && !reviewing}
          handwriting={
            paper && handwritingMode
              ? { headerId: handwritingHeaderId, exit: toggleWriting }
              : undefined
          }
          agent={agent}
          points={points}
          classroom={classroom}
          download={download}
          history={historyOpen}
          reviewTools={reviewTools}
          toggleHistory={toggleHistory}
          language={canSwitchLanguage ? language : undefined}
          changeLanguage={(value) => word.before(() => chooseLanguage(value))}
          languageBusy={submitting || snapshotBusy}
          paper={paper}
          setPaper={(value) =>
            word.before(() => {
              closeReview();
              setSplitStudy(!value);
            })
          }
          renderSheet={renderSheet}
        />
      ) : null}

      {showGameInvite && gameBanner && !celebration ? (
        <PracticeGameBannerCard
          banner={gameBanner}
          onPlay={() => {
            setGameBanner(null);
            gameInvite.onPlay();
          }}
          onLater={() => setGameBanner(null)}
        />
      ) : null}
      {showGameInvite && gameReward && !celebration ? (
        <PracticeGameRewardDialog
          reward={gameReward}
          streak={gameStatus?.streak ?? gameReward.days}
          onPlay={() => {
            setGameReward(null);
            gameInvite.onPlay();
          }}
          onClose={() => setGameReward(null)}
        />
      ) : null}
      {celebration ? (
        <PracticeCelebration
          snapshot={celebration}
          onClose={dismissCelebration}
          onPlayGame={
            showGameInvite
              ? () => {
                  dismissCelebration();
                  gameInvite.onPlay();
                }
              : undefined
          }
          gamePoints={gameInvite?.points}
          gameHint={gameInvite?.hint}
          onContinue={() => {
            dismissCelebration();
            const next = [
              ...orderedIds.slice(currentIndex + 1),
              ...orderedIds.slice(0, currentIndex),
            ].find((id) => statuses.get(id) !== 'passed');
            if (next) setCurrentId(next);
          }}
        />
      ) : finish === 'shown' ? (
        <PracticeFinish
          title={chapterTitle}
          ids={orderedIds}
          statuses={statuses}
          onBack={onBack}
          onStay={() => setFinish('dismissed')}
        />
      ) : null}

      {loading ? (
        <div className="native-problem-practice-loading">
          <GlassSpinner size={18} />
          正在从本机打开题目…
        </div>
      ) : wordView ? null : (
        <PracticePanes
          key={currentId}
          edition={paper ? sheetEdition : null}
          questionNumber={sheetNumber}
          language={language}
          ref={panesRef}
          className={cn(
            'native-problem-practice-panes pp-resizable-panes',
            resizing && 'is-resizing',
          )}
          style={
            {
              '--pp-left-size': `${paneRatio}fr`,
              '--pp-right-size': `${100 - paneRatio}fr`,
            } as CSSProperties
          }
        >
          <section
            className={cn(
              'native-problem-practice-pane',
              handwritingMode && 'pp-statement-handwriting',
            )}
            id={statementId}
            onContextMenu={handwritingMode ? (event) => event.preventDefault() : undefined}
          >
            {isCode ? (
              <header className="native-problem-practice-pane-tabs pp-statement-tabs">
                <div className="pp-tabs" role="group" aria-label="题目参考内容">
                  <button
                    type="button"
                    className={cn('pp-tab', visibleLeftTab === 'description' && 'is-active')}
                    aria-pressed={visibleLeftTab === 'description'}
                    onClick={() => setLeftTab('description')}
                  >
                    <FileText size={13} />
                    描述
                  </button>
                  <button
                    type="button"
                    className={cn('pp-tab', visibleLeftTab === 'output' && 'is-active')}
                    aria-pressed={visibleLeftTab === 'output'}
                    onClick={() => setLeftTab('output')}
                  >
                    <Terminal size={13} />
                    运行结果
                  </button>
                </div>
                <div className="pp-header-actions">
                  {visibleLeftTab === 'output' ? (
                    <button
                      type="button"
                      className="pp-run-button"
                      disabled={loading || submitting || snapshotBusy || answer?.kind !== 'code'}
                      onClick={runDebug}
                    >
                      {debugRunning ? <Square size={13} /> : <Play size={13} />}
                      {debugRunning ? '停止' : '运行'}
                    </button>
                  ) : (
                    <small className="pp-statement-difficulty">
                      {difficultyLabel(currentProblem.difficulty)}
                    </small>
                  )}
                </div>
              </header>
            ) : supportsFormulaReference &&
              !(embedded && paper && handwritingMode && !isMultipart) ? (
              <header className="native-problem-practice-pane-tabs pp-statement-tabs">
                <div className="pp-tabs" role="group" aria-label="题目参考内容">
                  <button
                    type="button"
                    className={cn('pp-tab', visibleLeftTab === 'description' && 'is-active')}
                    aria-pressed={visibleLeftTab === 'description'}
                    onClick={() => setLeftTab('description')}
                  >
                    <FileText size={13} />
                    描述
                  </button>
                  {!handwritingMode ? (
                    <button
                      type="button"
                      className={cn('pp-tab', visibleLeftTab === 'formulas' && 'is-active')}
                      aria-pressed={visibleLeftTab === 'formulas'}
                      onClick={() => setLeftTab('formulas')}
                    >
                      <SquareFunction size={13} />
                      公式表
                    </button>
                  ) : null}
                </div>
                <small className="pp-statement-difficulty">
                  {difficultyLabel(currentProblem.difficulty)}
                </small>
                {isMultipart ? (
                  <div ref={setPartNavigationTarget} className="mp-navigation-host" />
                ) : null}
              </header>
            ) : (
              <header className="pp-pane-head">
                <img src={marbleImages[DIFFICULTY_MARBLES[currentProblem.difficulty]]} alt="" />
                <span>
                  {isTestDesign
                    ? language === 'zh-CN'
                      ? '测试设计'
                      : 'Test design'
                    : structuredRacket
                      ? 'Racket 作答'
                      : problemTypeLabel(currentProblem.type)}
                </span>
                <small>{difficultyLabel(currentProblem.difficulty)}</small>
                {isMultipart ? (
                  <div ref={setPartNavigationTarget} className="mp-navigation-host" />
                ) : null}
              </header>
            )}
            <div className="native-problem-practice-pane-body native-problem-rich-scroll">
              {visibleLeftTab === 'formulas' && supportsFormulaReference ? (
                <FormulaReferencePanel
                  locale={language}
                  insertionHint={
                    isMultipart
                      ? language === 'zh-CN'
                        ? '点击「插入」将公式写入当前小问的光标位置。'
                        : 'Insert a formula at the cursor in the selected part.'
                      : undefined
                  }
                  onInsert={(latex) => {
                    if (isMultipart) {
                      if (!partFormulaRef.current?.insertFormula(latex)) {
                        setError(
                          language === 'zh-CN'
                            ? '请先选择一个可输入文字或公式的小问。'
                            : 'Select a part with a text or formula input first.',
                        );
                      } else {
                        setError(null);
                        setRightTab('answer');
                      }
                      return;
                    }
                    if (answer?.kind === 'blanks') {
                      if (blankFormulaEditor.insertFormula(latex)) {
                        setError(null);
                        setRightTab('answer');
                      }
                      return;
                    }
                    if (answer?.kind !== 'text') return;
                    const input = textAnswerRef.current;
                    const start = input?.selectionStart ?? answer.text.length;
                    const end = input?.selectionEnd ?? start;
                    const scrollTop = input?.scrollTop ?? 0;
                    setAnswer({
                      ...answer,
                      text: answer.text.slice(0, start) + latex + answer.text.slice(end),
                    });
                    setFeedback(null);
                    setRightTab('answer');
                    requestAnimationFrame(() => {
                      const editor = textAnswerRef.current;
                      editor?.focus({ preventScroll: true });
                      editor?.setSelectionRange(start + latex.length, start + latex.length);
                      if (editor) editor.scrollTop = scrollTop;
                    });
                  }}
                />
              ) : isCode && codeContent ? (
                visibleLeftTab === 'output' ? (
                  debugConsole
                ) : (
                  <ProblemStatement
                    content={{ ...publicContent, type: 'code' }}
                    locale={language}
                  />
                )
              ) : isMultipart ? (
                <div
                  className={cn(
                    'mp-stem',
                    !paper && stackedPanes && stemCollapsed && 'is-collapsed',
                  )}
                >
                  <div className="mp-stem-body">
                    <ProblemRichText
                      content={stem}
                      className="text-[15px] leading-7 text-slate-800"
                    />
                    {paper && statementImages}
                    {previousParts}
                    {activePart ? (
                      <section
                        className="mp-current-prompt"
                        aria-label={`当前小问 ${activePart.label}`}
                      >
                        <h3>
                          {paper ? '' : '小问 '}({activePart.label})
                        </h3>
                        <ProblemStatement
                          content={activePart.content}
                          stem={activePartPrompt}
                          locale={language}
                        />
                      </section>
                    ) : null}
                  </div>
                  {!paper && statementImages}
                  {stackedPanes && !paper ? (
                    <button
                      type="button"
                      className="mp-stem-toggle"
                      onClick={() => setStemCollapsed((value) => !value)}
                    >
                      {stemCollapsed ? '展开题干' : '收起题干'}
                    </button>
                  ) : null}
                </div>
              ) : (
                <>
                  <ProblemStatement content={publicContent} stem={stem} locale={language} />
                  {structuredRacket?.mode === 'constants' && currentProblem.type === 'table' ? (
                    <section
                      className="mt-6 space-y-3"
                      aria-label={language === 'zh-CN' ? '题目表述' : 'Statements'}
                    >
                      {(publicContent as NotebookProblemPublicTable).rows.map((row) =>
                        (publicContent as NotebookProblemPublicTable).columns
                          .filter((column) => column.role === 'given' && column.cellKind === 'text')
                          .map((column) =>
                            row.cells[column.id] ? (
                              <ProblemRichText
                                key={`${row.id}:${column.id}`}
                                content={row.cells[column.id]}
                              />
                            ) : null,
                          ),
                      )}
                    </section>
                  ) : null}
                </>
              )}
              {document?.progress && !mistakeRoundId ? (
                <p
                  className="native-problem-practice-progress-note"
                  data-status={document.progress.status}
                  role="status"
                >
                  <ProgressIcon size={16} aria-hidden="true" />
                  <strong>
                    {lastSubmission?.result?.mistakeRoundId ? '最近重做 · ' : ''}
                    {progressPresentation?.label ?? '已作答'}
                  </strong>
                  <span className="native-problem-practice-progress-count">
                    已作答 {document.progress.attemptedCount} 次
                  </span>
                </p>
              ) : null}
            </div>
          </section>

          <div
            className="pp-pane-resizer"
            role="separator"
            tabIndex={0}
            aria-label="调整题目区与作答区宽度"
            aria-orientation="vertical"
            aria-controls={statementId}
            aria-valuemin={25}
            aria-valuemax={75}
            aria-valuenow={Math.round(paneRatio)}
            aria-valuetext={`题目区 ${Math.round(paneRatio)}%，作答区 ${Math.round(100 - paneRatio)}%`}
            title="拖动调整宽度，双击恢复对半分"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.focus();
              event.currentTarget.setPointerCapture(event.pointerId);
              setResizing(true);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                resizeAtPointer(event.clientX);
              }
            }}
            onPointerUp={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
              setResizing(false);
            }}
            onPointerCancel={() => setResizing(false)}
            onLostPointerCapture={() => setResizing(false)}
            onDoubleClick={() => resizePanes(50)}
            onKeyDown={(event) => {
              const next =
                event.key === 'ArrowLeft'
                  ? paneRatio - 5
                  : event.key === 'ArrowRight'
                    ? paneRatio + 5
                    : event.key === 'Home'
                      ? 25
                      : event.key === 'End'
                        ? 75
                        : event.key === 'Enter'
                          ? 50
                          : null;
              if (next !== null) {
                event.preventDefault();
                resizePanes(next);
              }
            }}
          >
            <span aria-hidden />
          </div>

          <section className="native-problem-practice-pane">
            <header className="native-problem-practice-pane-tabs pp-answer-header">
              {!handwritingMode ? (
                <div className="pp-tabs">
                  {rightTabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = rightTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={cn('pp-tab', active && 'is-active')}
                        aria-pressed={active}
                        onClick={() => setRightTab(tab.id)}
                      >
                        <Icon size={13} />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <div
                className={cn('pp-header-actions', handwritingMode && 'is-handwriting')}
                onContextMenu={handwritingMode ? (event) => event.preventDefault() : undefined}
              >
                {!structuredRacket &&
                !(embedded && paper && handwritingMode) &&
                rightTab === 'answer' &&
                (answer?.kind === 'text' || writtenPart) ? (
                  <div className="pp-answer-input-actions" role="group" aria-label="作答输入工具">
                    <button
                      type="button"
                      className={cn('pp-run-button', handwritingMode && 'is-active')}
                      aria-pressed={handwritingMode}
                      disabled={
                        (!paper && stackedPanes) ||
                        loading ||
                        submitting ||
                        snapshotBusy ||
                        photoBusy
                      }
                      title={
                        !paper && stackedPanes
                          ? '窄屏模式不支持手写，请使用宽屏布局'
                          : handwritingMode
                            ? '退出手写，切换到文字作答'
                            : '切换到手写作答'
                      }
                      onClick={toggleWriting}
                    >
                      <PenLine size={14} /> {handwritingMode ? '退出' : '手写'}
                    </button>
                    <span id={handwritingHeaderId} className="pp-handwriting-page-slot" />
                    {!handwritingMode ? photoInput : null}
                  </div>
                ) : null}
                {isCode && rightTab === 'tests' ? <span ref={setRunAllTarget} /> : null}
                {isCode && !isMultipart && (rightTab === 'code' || rightTab === 'tests') ? (
                  <button
                    type="button"
                    className="pp-submit pp-header-submit"
                    disabled={
                      loading ||
                      !hasAnswer ||
                      submitting ||
                      debugRunning ||
                      photoBusy ||
                      snapshotBusy
                    }
                    onClick={() => void submitAnswer()}
                  >
                    {submitting ? <GlassSpinner size={14} /> : <SendHorizontal size={14} />}提交
                  </button>
                ) : null}
                {handwritingMode &&
                typeof window !== 'undefined' &&
                !('__TAURI_INTERNALS__' in window) ? (
                  <p className="pp-handwriting-browser-note">
                    iPad 手写提示：请在「设置 → Apple Pencil」中关闭「随手写」，以免出现漏笔。
                  </p>
                ) : null}
              </div>
            </header>

            {solutionError && hiddenConfirm === null ? (
              <p role="alert" className="native-problem-practice-error">
                {solutionError}
              </p>
            ) : null}
            {draftError ? (
              <p role="alert" className="native-problem-practice-error">
                {draftError}
              </p>
            ) : null}
            <div
              className={cn(
                'native-problem-practice-pane-body native-problem-rich-scroll',
                ((isCode && (rightTab === 'code' || rightTab === 'tests')) ||
                  (activePartCode && (rightTab === 'answer' || rightTab === 'tests'))) &&
                  'pp-code-body',
                rightTab === 'tests' ? 'is-code-tests' : 'is-code-editor',
                rightTab === 'answer' && (answer?.kind === 'text' || writtenPart) && 'pp-text-body',
                rightTab === 'answer' && handwritingMode && 'is-handwriting',
              )}
            >
              {rightTab === 'stats' ? renderClassroomStats?.(currentProblem.id) : null}
              {solutionTab && solution ? (
                <ProblemReferenceAnswer problem={displayedProblem!} locale={language} />
              ) : null}
              {(rightTab === 'code' || rightTab === 'tests') &&
              isCode &&
              answer?.kind === 'code' ? (
                <div className="pp-code-workspace">
                  <div className="pp-code-edit-region">{codeEditor}</div>
                  <div className="pp-code-test-region">
                    {codeTests}
                    <footer className="native-problem-practice-footer">
                      {justGraded && currentIndex < total - 1 ? (
                        <button
                          type="button"
                          className={`pp-next is-${justGraded}`}
                          onClick={() => goRelative(1)}
                        >
                          <img src={marbleImages[STATUS_MARBLES[justGraded]]} alt="" />
                          下一题
                          <ChevronRight size={15} />
                        </button>
                      ) : null}
                      {feedback ? (
                        <p className="native-problem-practice-feedback">{feedback}</p>
                      ) : null}
                      {error ? <p className="native-problem-practice-error">{error}</p> : null}
                    </footer>
                  </div>
                </div>
              ) : null}

              {isMultipart ? (
                <div hidden={rightTab !== 'answer' && !(rightTab === 'tests' && activePartCode)}>
                  {partControls()}
                </div>
              ) : null}

              {(rightTab === 'answer' || (structuredRacket && rightTab === 'tests')) &&
              !isCode &&
              !isMultipart ? (
                <>
                  {answerControls}
                  {!structuredRacket &&
                  (currentProblem.type === 'short_answer' ||
                    currentProblem.type === 'calculation' ||
                    currentProblem.type === 'proof' ||
                    currentProblem.type === 'fill_blank') &&
                  answer?.kind === 'text' ? (
                    <HandwritingAnswerInput
                      key={`${currentProblem.id}:${handwritingReset}`}
                      draftKey={handwritingDraftKey(
                        classroomDraftAccount(
                          accountStorageKey('syntara.handwriting.v1'),
                          draftScope,
                        ),
                        currentProblem.courseId,
                        currentProblem.id,
                      )}
                      handwriting={handwritingMode}
                      headerContainerId={handwritingHeaderId}
                      disabled={loading || submitting || snapshotBusy}
                      onHandwritingChange={(page) => {
                        setFeedback(null);
                        setAnswer((current) =>
                          current?.kind === 'text'
                            ? { ...current, images: [], handwriting: page }
                            : current,
                        );
                      }}
                    >
                      <textarea
                        ref={textAnswerRef}
                        aria-label="解答输入框"
                        className="native-problem-practice-text"
                        value={answer.text}
                        onChange={(event) => {
                          setFeedback(null);
                          setAnswer({ ...answer, text: event.target.value });
                        }}
                        placeholder="写下你的解答，公式用 $…$"
                      />
                    </HandwritingAnswerInput>
                  ) : null}
                  {answer?.kind === 'text' && /\$|\\\(|\\\[/.test(answer.text) ? (
                    <div className="pp-answer-preview">
                      <small>预览</small>
                      <ProblemRichText content={answer.text} />
                    </div>
                  ) : null}

                  <footer className="native-problem-practice-footer">
                    {justGraded && currentIndex < total - 1 ? (
                      <button
                        type="button"
                        className={`pp-next is-${justGraded}`}
                        onClick={() => goRelative(1)}
                      >
                        <img src={marbleImages[STATUS_MARBLES[justGraded]]} alt="" />
                        下一题
                        <ChevronRight size={15} />
                      </button>
                    ) : null}
                    {feedback ? (
                      <p className="native-problem-practice-feedback">{feedback}</p>
                    ) : null}
                    {error ? <p className="native-problem-practice-error">{error}</p> : null}
                  </footer>
                </>
              ) : null}

              {rightTab === 'history' && historyContent}
            </div>
          </section>
        </PracticePanes>
      )}
      {publicTestRequired ? (
        <PhoneConfirm
          title="请先通过公开测试"
          message="提交前，请在「测试」中运行并通过当前代码的全部公开测试。修改或重置代码后需要重新测试。"
          confirmLabel="去公开测试"
          cancelLabel="返回作答"
          onCancel={() => setPublicTestRequired(false)}
          onConfirm={() => {
            setPublicTestRequired(false);
            const label = blockedCodePart.current;
            if (isMultipart && label) {
              setPartSelection({ problemId: currentProblem.id, label });
              word.root.current
                ?.querySelector('[data-part="' + CSS.escape(label) + '"]')
                ?.scrollIntoView({ block: 'start' });
            }
            setRightTab('tests');
          }}
        />
      ) : null}
      {resetConfirm ? (
        <PhoneConfirm
          title={resetPart ? '确定重置当前小问？' : '确定重置本题作答？'}
          message={
            solutionError ??
            (resetPart
              ? '只清空这一问的当前作答，其他小问和提交记录会保留。'
              : isCode
                ? '将恢复起始代码并清空本次作答，历史作答记录会保留。'
                : '将清空本题当前作答，历史作答记录会保留。')
          }
          confirmLabel="确认重置"
          destructive
          busy={snapshotBusy}
          onCancel={() => {
            if (!snapshotBusy) {
              setResetConfirm(false);
              setResetPart(undefined);
            }
          }}
          onConfirm={() => {
            if (resetPart) {
              publicTestReceipts.current.delete(JSON.stringify([currentProblem.id, resetPart]));
              word.documents.delete(wordKeyFor(resetPart));
              setPartDrafts((current) => ({ ...current, [resetPart]: {} }));
              setPartRevisions((current) => ({
                ...current,
                [resetPart]: (current[resetPart] ?? 0) + 1,
              }));
              setResetPart(undefined);
              setResetConfirm(false);
              setFeedback(null);
              setError(null);
              return;
            }
            void persistLearningAction('answer_reset', emptyAnswerForProblem(currentProblem)).then(
              (saved) => {
                if (saved) setResetConfirm(false);
              },
            );
          }}
        />
      ) : null}
      {hiddenConfirm !== null ? (
        <ProblemSolutionConfirmation
          subject="隐藏测试"
          busy={snapshotBusy}
          error={solutionError}
          onCancel={() => {
            setHiddenConfirm(null);
            setSolutionError(null);
          }}
          onConfirm={(remember) => void revealHiddenTests(hiddenConfirm, remember)}
        />
      ) : null}
    </>
  );
  return (
    <TemporaryInkContext.Provider value={temporaryInk}>
      <section
        ref={practiceRef}
        className={cn('native-problem-practice', paper && 'is-ut-paper', embedded && 'pp-document')}
        aria-label="本地做题器"
        aria-busy={loading}
        onKeyDownCapture={(event) => {
          if (
            draftPreview &&
            (event.metaKey || event.ctrlKey) &&
            !event.altKey &&
            event.key.toLowerCase() === 's'
          ) {
            event.preventDefault();
            event.stopPropagation();
            word.before(() =>
              setSubmissionNotice({
                tone: 'neutral',
                title: '仅在本次窗口暂存',
                description: '关闭试做后会清空作答。',
              }),
            );
          }
          if (readingPaper && event.key === 'Escape') {
            if (draftPreview) event.preventDefault();
            event.stopPropagation();
            closeReview();
          }
        }}
        inert={celebration !== null || holdQuestion}
      >
        <QuestionContent hold={holdQuestion}>{practice}</QuestionContent>
      </section>
    </TemporaryInkContext.Provider>
  );
}
