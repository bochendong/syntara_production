import { classroomDraftAccount } from '../data/classroom-practice-scope';
import { PracticeCelebration } from './problem-bank/PracticeCelebration';
import {
  PracticeGameBannerCard,
  PracticeGamePoints,
  PracticeGameRewardDialog,
} from './problem-bank/PracticeGameNotice';
import { gameWallet } from '../lib/practice-game-notify';
import { DrawingAttachment, ExamDrawing } from './problem-bank/ExamDrawing';
import { writtenGridCells } from './problem-bank/written-grid';
import { problemAttemptHasMistake } from '../data/problem-attempt-history';
import { HandwritingAnswerInput } from './problem-bank/handwriting-answer-input';
import {
  SavedHandwritingTool,
  TemporaryInkContext,
} from './problem-bank/handwriting-document-input';
import { handwritingDraftKey } from '../data/handwriting-draft';
import { visibleCodeTests } from '../../../../lib/problem-bank/visible-code-tests';
import { PhotoAnswerInput } from './problem-bank/photo-answer-input';
import { PhoneConfirm } from './PhonePages';
import { lazy, memo, Suspense, type CSSProperties, type ReactNode } from 'react';
import {
  ChartNoAxesColumn,
  CheckCircle2,
  CircleDashed,
  CircleMinus,
  CircleX,
  Clock3,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileCode2,
  FileText,
  Eye,
  Languages,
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
  difficultyLabel,
  emptyAnswerForProblem,
  problemTypeLabel,
} from '../data/local-problem-grading';
import { multipartParts, partAnswerHasContent, partDraftIsDirty } from '../data/multipart-problem';
import { gradeNativeCode } from '../data/platform-api-client';
import { queueProblemTestRun } from '../data/problem-sync';
import { getLocalRepository } from '../data/repository';
import { accountStorageKey } from '../data/browser-runtime';
import { isPrivateProblem } from '../lib/course-layers';
import { PracticeClassroomPicker } from './problem-bank/PracticeClassroomPicker';
import type { LocalProblem } from '../domain/models';
import { cn } from '../lib/cn';
import { CodeBlock } from '../../../../lib/code';
import { writtenCode } from './problem-bank/written-code';
import { CodeSlots, InlineCodeBlanks } from '../../../../lib/code/slots';
import { NativeCodePlayground } from './problem-bank/native-code-playground';
import { WorksheetChecklist } from './problem-bank/worksheet-checklist';
import { NativeRacketAnswer } from './problem-bank/native-racket-answer';
import {
  notebookDesignRecipeCheckSchema,
  type NotebookProblemPublicTable,
} from '../../../../lib/problem-bank/schema';
import { extractSlotValues } from '../../../../lib/problem-bank/code-slots';
import type { NotebookCodeFile } from '../../../../lib/problem-bank/schema';
import { FormulaReferencePanel } from './problem-bank/formula-reference-panel';
import { PythonRunOutput } from './problem-bank/PythonRunOutput';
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
import {
  progressStatus,
  SheetCell,
  STATUS_MARBLES,
  type ProblemStatus,
} from './problem-bank/answer-sheet';
import { wordAttemptData } from './problem-bank/word-attempt-data';
import { DIFFICULTY_MARBLES, marbleImages } from '../lib/learning-action-marbles';
import './course-pages.css';
import { PaperDownload, PracticePanes } from './problem-bank/ut/PaperTools';
import './problem-bank/ut/paper.css';
import type { BankPage } from './problem-bank/BankReader';
import { GradingStatus } from './problem-bank/GradingStatus';
import { bankAnswerSize } from '../data/response-size';
import {
  partHeaderMarks,
  wordPartAnswer,
  type WordPartLayout,
} from './problem-bank/word-part-layout';
import { WordAttemptPicker } from './problem-bank/WordAttemptPicker';
import { editWordBlank } from './problem-bank/word-fields';
import {
  wordChoiceInstruction,
  wordCodePrompt,
  wordDisplayText,
  questionImages,
  constantStatements,
} from './problem-bank/word-exam-prompt';
import { WordCodeAnswer, WordCodeTools, type WordCodeActions } from './problem-bank/WordCodeAnswer';
import { WordInlineBlanks } from './problem-bank/WordInlineBlanks';
import { ReviewViews } from './handout/ReviewViews';
import { WordSolutionTools } from './problem-bank/WordSolutionTools';
import { PracticeRibbon } from './problem-bank/PracticeRibbon';
import { GlassSpinner } from './GlassLoadMore';
import { MultipartPractice, PartSubmitButton } from './problem-bank/multipart-practice';
import { LearningEmptyState } from './LearningEmptyState';
import { AttemptHistory } from './problem-bank/attempt-history';
import { NativeToast } from './NativeToast';
import { ProblemAgentAskMenu } from './problem-bank/ProblemAgentCoach';
import {
  usePracticeSession,
  type ProblemPracticePageProps,
  type RightTab,
} from './problem-bank/usePracticeSession';

export type { ProblemPracticePageProps };
const PROGRESS_PRESENTATION: Record<string, { label: string; icon: typeof CheckCircle2 }> = {
  passed: { label: '已通过', icon: CheckCircle2 },
  partial: { label: '部分正确', icon: CircleMinus },
  failed: { label: '未通过', icon: CircleX },
  pending: { label: '待批改', icon: Clock3 },
};

const BankReader = lazy(() => import('./problem-bank/BankReader'));

// Keep the previous, inert sheet in place during a short local read. A slow
// read still gets the usual loading UI. Never mount two answer editors at once.
const QuestionContent = memo(
  function QuestionContent({ children }: { children: ReactNode; hold: boolean }) {
    return <>{children}</>;
  },
  (_, next) => next.hold,
);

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

export function ProblemPracticePage(props: ProblemPracticePageProps) {
  const {
    draftPreview = false,
    onBack,
    embedded = false,
    onMinimize,
    onAskAgent,
    gameInvite,
    loadHiddenTests,
    renderClassroomStats,
  } = props;
  const {
    launch,
    handout,
    navigation,
    question,
    answerEditor,
    multipart,
    paperLayout,
    wordEditor,
    progress,
    submission,
    codeRunner,
    reviewState,
  } = usePracticeSession(props);
  const {
    currentId,
    currentIndex,
    currentProblem,
    displayedProblem,
    orderedIds,
    total,
    language,
    edition,
    chapterTitle,
    teacher,
    goRelative,
  } = navigation;
  const {
    isCode,
    publicContent,
    codeContent,
    usesWorksheetChecklist,
    structuredRacket,
    codeSlots,
    TableInput,
    stem,
  } = question;
  const {
    answer,
    setAnswer,
    changeCode,
    handwritingReset,
    handwritingMode,
    drawing,
    textAnswerRef,
    partFormulaRef,
    photoBusy,
  } = answerEditor;
  const {
    isMultipart,
    parts,
    savedParts,
    activePart,
    writtenPart,
    sheetPart,
    activePartCode,
    partDrafts,
    setPartDrafts,
    setPartSelection,
    setPartNavigationTarget,
  } = multipart;
  const {
    paper,
    stackedPanes,
    practiceRef,
    paneRatio,
    setResizing,
    panesRef,
    handwritingHeaderId,
    visibleLeftTab,
    setLeftTab,
    rightTab,
    setRightTab,
  } = paperLayout;
  const {
    word,
    wordView,
    wordContent,
    wordParts,
    wordFields,
    writtenResponse,
    matrix,
    booleanTable,
    answerGrid,
  } = wordEditor;
  const { statuses, justGraded, bindInlineSheet, celebration, activeGameInvite } = progress;
  const {
    document,
    loading,
    holdQuestion,
    submitting,
    snapshotBusy,
    feedback,
    setFeedback,
    error,
    setError,
    resetPart,
    setResetConfirm,
  } = submission;
  const { publicTestReceipts, blockedCodePart, setRunAllTarget, previewCode, debugRunning } =
    codeRunner;
  const {
    closeReview,
    historySyncing,
    historyVisibleCount,
    solutionError,
    readingPaper,
    examples,
    replay,
    reviewing,
  } = reviewState;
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
      paperLayout.setStemCollapsed(false);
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
        answerEditor.setDrawingId(answerEditor.draftId);
        return;
      }
      if (!paper && !handwritingMode) paperLayout.resizePanes(25);
      answerEditor.setHandwritingModes((current) => ({
        ...current,
        [answerEditor.handwritingModeKey]: !handwritingMode,
      }));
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

  const submitted = launch.teacherPreview ? props.previewSubmission : undefined;
  const attempt = submitted?.attempts.get(currentId);
  const sheetStatus = (id: string) =>
    submitted
      ? (progressStatus(submitted.attempts.get(id)?.status) ?? undefined)
      : statuses.get(id);
  const passed = orderedIds.filter((id) => sheetStatus(id) === 'passed').length;
  const renderSheet = (done?: () => void) => (
    <div
      className={done ? 'pr-sheet-grid' : 'rr-bank-grid'}
      ref={done ? undefined : bindInlineSheet}
      role="list"
      aria-label="答题卡"
    >
      {orderedIds.map((id, index) => (
        <span key={id} role="listitem">
          <SheetCell
            size={done ? 'sm' : 'inline'}
            disabled={snapshotBusy || submitting || photoBusy}
            number={launch.numbers?.[id] ?? index + 1}
            status={sheetStatus(id)}
            previouslyIncorrect={
              !submitted &&
              !submission.mistakeRoundId &&
              (progress.mistakes.has(id) ||
                (document?.problem.id === id && document.attempts.some(problemAttemptHasMistake)))
            }
            current={id === currentId}
            title={
              paper
                ? navigation.problemMap.get(id)?.title.split('·').at(-1)?.trim()
                : navigation.problemMap.get(id)?.title
            }
            onClick={() => {
              navigation.setCurrentId(id);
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
    !isPrivateProblem(navigation.courseLayers, currentProblem.id) ? (
      <PracticeClassroomPicker
        key={`${teacher.id}:${currentProblem.courseId}`}
        teacherId={teacher.id}
        courseId={currentProblem.courseId}
        problemId={currentProblem.id}
      />
    ) : null;
  const splitPhotoInput = (
    <PhotoAnswerInput
      key={answerEditor.handwritingModeKey}
      draftPreview={draftPreview}
      maxImageBytes={writtenPart ? 180 * 1024 : undefined}
      disabled={loading || submitting || snapshotBusy}
      onBusyChange={answerEditor.setPhotoBusy}
      onError={setError}
      onSubmit={async (images) => {
        if (writtenPart) {
          await submission.submitParts([writtenPart.label], {
            [writtenPart.label]: { images },
          });
        } else {
          await submission.submitAnswer(images);
        }
      }}
    />
  );
  const answerTools =
    !readingPaper && rightTab !== 'stats' ? (
      <>
        <button
          type="button"
          className="pp-run-button pp-reset-button"
          title={isCode ? '恢复起始代码并重新作答' : '清空本次作答'}
          disabled={reviewing || loading || submitting || snapshotBusy || debugRunning || photoBusy}
          onClick={() => {
            reviewState.setSolutionError(null);
            setResetConfirm(true);
          }}
        >
          <RotateCcw size={13} />
          重置
        </button>
        {(reviewState.hasReference || reviewing) && (
          <button
            type="button"
            className={cn('pp-run-button pp-solution-button', reviewing && 'is-active')}
            aria-pressed={reviewing}
            title={reviewing ? '收起答案' : '查看答案'}
            disabled={loading || submitting || snapshotBusy || debugRunning || photoBusy}
            onClick={() => {
              if (reviewing) closeReview();
              else reviewState.solutionAfterSave();
            }}
          >
            <Eye size={13} />
            答案
          </button>
        )}
      </>
    ) : null;
  const grading = submission.submissionProgress?.get(activePart?.label) === 'grading';
  const submit = readingPaper ? null : grading ? (
    <GradingStatus />
  ) : reviewing ? (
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
            (!word.dirty && !multipart.dirtyLabels.length)
          }
          title={isMultipart ? '提交所有已作答且有改动的小问' : undefined}
          onClick={() => submission.submitWritten()}
        >
          {submitting ? <GlassSpinner size={14} /> : <SendHorizontal size={14} />}
          提交
        </button>
      ) : isMultipart &&
        activePart &&
        (rightTab === 'answer' || (rightTab === 'tests' && activePartCode)) ? (
        <PartSubmitButton
          answer={
            multipart.activeDraft(
              activePart.label,
              partDrafts[activePart.label] ?? savedParts.answers[activePart.label],
            ) ?? {}
          }
          dirty={
            !multipart.emptyCodeParts.has(activePart.label) &&
            partDraftIsDirty(partDrafts[activePart.label], savedParts.submitted[activePart.label])
          }
          submitting={loading || submitting || snapshotBusy || debugRunning || photoBusy}
          onSubmit={() => void submission.submitParts([activePart.label])}
        />
      ) : null}
      {!isMultipart &&
      !(wordView && word.dirty) &&
      ((rightTab === 'answer' && !isCode) || (wordView && (isCode || !!structuredRacket))) ? (
        <button
          type="button"
          className="pp-submit pp-header-submit"
          disabled={
            loading ||
            !answerEditor.hasAnswer ||
            submitting ||
            debugRunning ||
            photoBusy ||
            snapshotBusy
          }
          onClick={() => (wordView ? submission.submitWritten() : void submission.submitAnswer())}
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
      <ProblemAgentAskMenu disabled={loading} onAsk={reviewState.askAfterSave} />
    ) : null;
  const points =
    activeGameInvite && progress.gameStatus ? (
      <PracticeGamePoints
        total={gameWallet(progress.gameStatus)}
        gain={progress.gameGain}
        onOpen={activeGameInvite.onPlay}
      />
    ) : null;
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
    : (reviewState.attemptsForEditor.find((item) => Array.isArray(item.result?.cells))?.result
        ?.cells as Array<{ key: string; correct: boolean }> | undefined);
  const debugConsole = (
    <div className="pp-debug-console">
      <label className="pp-debug-input">
        <span>调试代码</span>
        <textarea
          value={codeRunner.debugInput}
          onChange={(event) => codeRunner.setDebugInput(event.target.value)}
          placeholder={codeRunner.serverRunsCode ? '(displayln (square 12))' : 'print(square(12))'}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
        />
      </label>
      <div className="pp-debug-result">
        <h3>输出</h3>
        <PythonRunOutput
          result={codeRunner.debugResult}
          stale={
            codeRunner.debugResult.phase !== 'idle' &&
            codeRunner.debugProgram !== codeRunner.debugCode
          }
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
          language={question.codeLanguage}
          placeholder={
            codeRunner.serverRunsCode ? ';; 在此编写 Racket 代码' : '# 在此编写 Python 代码'
          }
          className="pp-code-editor"
        />
      )
    ) : null;
  const codeEditor = codeEditorFor(previewCode);
  const codeTests =
    !draftPreview && isCode && answer?.kind === 'code' ? (
      <NativeCodePlayground
        key={currentProblem.id}
        code={codeRunner.runnableCode}
        files={
          Array.isArray(publicContent.files) ? (publicContent.files as NotebookCodeFile[]) : []
        }
        stdin={typeof publicContent.stdin === 'string' ? publicContent.stdin : undefined}
        tests={usesWorksheetChecklist ? [] : visibleCodeTests(codeContent ?? {})}
        checklist={
          usesWorksheetChecklist ? (
            <WorksheetChecklist
              code={codeRunner.displayedCode}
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
        runAllTarget={wordView ? undefined : codeRunner.runAllTarget}
        example={codeContent?.sampleIO?.[0]?.input}
        language={question.codeLanguage}
        onRunTests={codeRunner.serverRunsPublicTests ? codeRunner.serverRunPublicTests : undefined}
        onPublicTestResult={(code, passed) => {
          if (previewCode || code !== codeRunner.runnableCode) return;
          publicTestReceipts.current.set(JSON.stringify([currentProblem.id, '']), {
            code: answer.code,
            passed,
          });
        }}
        onRunScript={codeRunner.serverRunsCode ? codeRunner.serverRunCode : undefined}
        onTestRun={(code, passed, target) => {
          // 服务端运行的公开测试已由判题接口记录。
          if (
            previewCode ||
            submission.previewStore ||
            (codeRunner.serverRunsPublicTests && target === 'public')
          )
            return;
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
        hiddenTests={previewCode ? undefined : codeRunner.revealedHiddenTests['']}
        onViewHiddenTests={
          previewCode || usesWorksheetChecklist ? undefined : () => codeRunner.requestHiddenTests()
        }
        onRunHiddenTests={
          previewCode || loadHiddenTests
            ? undefined
            : (code, ids) => codeRunner.runHiddenTests('', code, ids)
        }
      />
    ) : null;
  const handwritingKey = handwritingDraftKey(
    classroomDraftAccount(accountStorageKey('syntara.handwriting.v1'), answerEditor.draftScope),
    currentProblem.courseId,
    currentProblem.id,
  );
  const partControls = (label?: string) => (
    <MultipartPractice
      responseOnly={wordView && !!label}
      key={`${currentProblem.id}:${handwritingReset}`}
      parts={parts}
      handwritingMode={handwritingMode}
      handwritingHeaderId={handwritingHeaderId}
      handwritingKey={handwritingKey}
      formulaRef={label ? undefined : partFormulaRef}
      navigationTarget={label ? undefined : multipart.partNavigationTarget}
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
      onSubmit={(labels) => void submission.submitParts(labels)}
      onRunCode={draftPreview ? undefined : codeRunner.runCodePart}
      onPublicTestResult={(label, code, passed) => {
        publicTestReceipts.current.set(JSON.stringify([currentProblem.id, label]), {
          code,
          passed,
        });
      }}
      hiddenTests={codeRunner.revealedHiddenTests}
      onViewHiddenTests={draftPreview ? undefined : codeRunner.requestHiddenTests}
      onRunHiddenTests={draftPreview || loadHiddenTests ? undefined : codeRunner.runHiddenTests}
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
            draftKey={question.structuredRacketDraftKey}
            activePanel={!draftPreview && rightTab === 'tests' ? 'tests' : 'code'}
            lastAttemptAt={reviewState.attemptsForEditor[0]?.createdAt}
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
            onSelect={answerEditor.toggleChoice}
          />
        ) : null}

        {question.memoryModel?.editable && answer?.kind === 'blanks' ? (
          <ProblemMemoryModel
            diagram={question.memoryModel.diagram}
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
        ) : question.inlineBlanks && answer?.kind === 'blanks' ? (
          <InlineCodeBlanks
            template={question.inlineBlanks.template}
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
                      ref={(editor) =>
                        answerEditor.blankFormulaEditor.registerEditor(blank.id, editor)
                      }
                      onFocus={() => answerEditor.blankFormulaEditor.activateEditor(blank.id)}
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
    language: question.codeLanguage,
    panel: rightTab === 'tests' ? 'tests' : visibleLeftTab === 'output' ? 'debug' : 'code',
    onPanelChange(panel) {
      setRightTab(panel === 'tests' ? 'tests' : 'code');
      setLeftTab(panel === 'debug' ? 'output' : 'description');
    },
    runDebug: codeRunner.runDebug,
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
    const selected = !layout || layout === wordEditor.selectedPage;
    const tests = selected && rightTab === 'tests';
    return isCode ? (
      <WordCodeAnswer
        {...codeActions}
        testsTab={!draftPreview}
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
        {layout ? partControls(layout.part.label) : answerControls}
      </div>
    );
  }
  const responseTools = draftPreview ? null : isCode ? (
    <WordCodeTools {...codeActions} testsTab={wordView} />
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
  function submittedFor(label?: string) {
    const review = reviewState.reviews.get(label);
    if (!submitted || !attempt || !review) return;
    const { score, status, answer } = wordAttemptData(attempt, review.problem, label);
    return {
      score,
      status,
      selectedIds: answer.selectedOptionIds,
      reference: submitted.reference === (label ?? ''),
      toggle: () => submitted.toggleReference(label ?? ''),
    };
  }
  function resultFor(label?: string): BankPage['result'] {
    if (!replay || reviewState.reviewPart !== label) return;
    const review = reviewState.reviews.get(label);
    if (!review) return;
    const { score, status } = wordAttemptData(replay, review.problem, label);
    return { score, status, justSubmitted: reviewState.readingGrade };
  }
  function reviewsFor(
    grade: ReturnType<typeof submittedFor>,
    layout?: WordPartLayout,
    template?: ReactNode,
  ) {
    if (!displayedProblem) return null;
    const label = layout?.part.label;
    const active = readingPaper && reviewState.reviewPart === label;
    const review = reviewState.reviews.get(label);
    if (!review) return null;
    const { problem, records } = review;
    const fields = layout ? layout.fields : wordFields;
    const selectedIds = layout
      ? (partDrafts[layout.part.label] ?? savedParts.answers[layout.part.label])?.selectedOptionIds
      : answer?.kind === 'choice'
        ? answer.selectedOptionIds
        : undefined;
    const code =
      !grade && !layout && isCode && answer?.kind === 'code'
        ? reviewState.solution?.code
        : undefined;
    return (
      <ReviewViews
        options={{
          problem,
          fields,
          matrix,
          locale: language,
          selectedIds: grade ? grade.selectedIds : selectedIds,
          showPercentage: false,
          partLabel: label,
          overviewProblem: layout && layout === wordParts.at(-1) ? displayedProblem : undefined,
        }}
        reference={!!reviewState.keys.get(label)}
        // A graded paper can only toggle this submission and its reference.
        // Other attempts would open extra Word editors and affect the frame.
        records={grade ? records.filter((record) => record.id === attempt?.id) : records}
        pendingSnapshot={grade ? undefined : reviewState.pendingSnapshot}
        mode={
          grade
            ? grade.reference
              ? 'solution'
              : 'history'
            : !active
              ? 'answer'
              : reviewState.readingHistory || reviewState.readingGrade
                ? 'history'
                : 'solution'
        }
        selected={attempt?.id ?? replay?.id}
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
  const reviewTools = reviewState.readingSolution ? (
    <WordSolutionTools sheet={word.root} exit={closeReview} code={isCode} parts={parts} />
  ) : (
    reviewState.readingHistory && (
      <WordAttemptPicker
        inline
        records={reviewState.records}
        selected={replay?.id}
        exampleCount={reviewState.exampleCount}
        visibleCount={historyVisibleCount}
        syncing={historySyncing}
        error={reviewState.historySyncError}
        hasMore={!!reviewState.historyCursor || reviewState.records.length > historyVisibleCount}
        loadMore={() => void reviewState.loadMoreHistory()}
        select={(id) => reviewState.setWordReview({ kind: 'history', problemId: currentId, id })}
      />
    )
  );
  const historyContent = !wordView && reviewState.historyOpen && (
    <>
      {reviewState.historySyncError && (
        <p role="status">
          {reviewState.historySyncError}{' '}
          <button
            type="button"
            disabled={historySyncing}
            onClick={() => void reviewState.loadMoreHistory()}
          >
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
          language={question.historyCodeLanguage}
          visibleCount={historyVisibleCount}
        />
      ) : (
        <LearningEmptyState title="还没有作答记录" compact />
      )}
      {reviewState.historyCursor ||
      (document?.attempts.length ?? 0) + (examples?.length ?? 0) > historyVisibleCount ? (
        <button
          type="button"
          disabled={historySyncing}
          onClick={() => void reviewState.loadMoreHistory()}
        >
          {historySyncing ? '正在同步…' : '加载更早记录'}
        </button>
      ) : null}
    </>
  );
  function testsFor(label?: string): BankPage['tests'] {
    if (draftPreview) return;
    const active = !readingPaper && rightTab === 'tests' && sheetPart?.label === label;
    return {
      active,
      toggle() {
        if (readingPaper) closeReview();
        if (label) setPartSelection({ problemId: currentId, label });
        setLeftTab('description');
        setRightTab(active ? (isCode ? 'code' : 'answer') : 'tests');
      },
    };
  }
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
      const grade = submittedFor();
      const response = template ? (
        <div className="word-code-answer">
          <div className="word-code-editor">
            <CodeSlots
              key={wordEditor.wordKey}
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
          draftKey: wordEditor.wordKey,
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
          hasKey: !!reviewState.keys.get(undefined),
          canSubmit: word.dirty || answerEditor.hasAnswer,
          feedback: feedback ?? undefined,
          submitted: grade,
          result: resultFor(),
          show: !!attempt || readingPaper,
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
          tests: isCode || structuredRacket ? testsFor() : undefined,
          inlineBlanks: !!wordFields?.inline,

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
            grade,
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
      const draftKey = wordEditor.wordKeyFor(label);
      const draft = partDrafts[label] ?? savedParts.answers[label];
      const result = savedParts.results.find((r) => r.label === label);
      const grade = submittedFor(label);
      return {
        draftKey,
        answerSize: bankAnswerSize(
          problem,
          originalParts.find((source) => source.label === label) ?? part,
        ),
        revision: multipart.partRevisions[label],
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
                  images: result?.wordInk ? undefined : draft?.images,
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
        hasKey: !!reviewState.keys.get(label),
        canSubmit: multipart.dirtyLabels.includes(label) || word.isPending(draftKey),
        feedback:
          multipart.dirtyLabels.includes(label) ||
          word.isPending(draftKey) ||
          (partDrafts[label] && !partAnswerHasContent(partDrafts[label]))
            ? undefined
            : result?.feedback,
        submitted: grade,
        result: resultFor(label),
        show: !!attempt || (readingPaper && reviewState.reviewPart === label),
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
        tests: part.type === 'code' ? testsFor(label) : undefined,
        inlineBlanks: !!fields?.inline,

        reviews: reviewsFor(grade, layout),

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
  const nextLanguage = language === 'zh-CN' ? 'en-US' : 'zh-CN';
  const languageBusy = submitting || snapshotBusy;
  const languageTitle = navigation.canSwitchLanguage
    ? nextLanguage === 'zh-CN'
      ? '切换到中文'
      : 'Switch to English'
    : nextLanguage === 'zh-CN'
      ? '本题暂无中文译文'
      : '本题暂无英文译文';
  const languageTool = (
    <div
      className="wr-commands bank-language"
      role="group"
      aria-label="题目语言"
      title={languageTitle}
    >
      <button
        type="button"
        lang={nextLanguage}
        title={languageTitle}
        disabled={!navigation.canSwitchLanguage || languageBusy}
        aria-busy={languageBusy}
        onClick={() => word.before(() => navigation.chooseLanguage(nextLanguage))}
      >
        {languageBusy ? <GlassSpinner /> : <Languages aria-hidden="true" />}
        {nextLanguage === 'zh-CN' ? '中文' : 'English'}
      </button>
    </div>
  );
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
          allowAnswerInk={!handout}
          temporaryInk={draftPreview}
          key={JSON.stringify([wordEditor.wordKey, language, handwritingReset])}
          zoom={paperLayout.zoom}
          setZoom={paperLayout.setZoom}
          session={word}
          problem={displayedProblem}
          pages={examPages(currentProblem)}
          active={sheetPart?.label}
          activate={(label) => {
            setPartSelection({ problemId: currentProblem.id, label });
            if (rightTab === 'tests') setRightTab('answer');
          }}
          busy={submitting || snapshotBusy || photoBusy || debugRunning}
          submissionProgress={submission.submissionProgress}
          submit={submission.submitWritten}
          openAnswer={reviewState.solutionAfterSave}
          closeReview={closeReview}
          history={reviewState.readingHistory && reviewTools}
          showHistory={(label) => {
            word.before(() => {
              reviewState.setReviewPart(label);
              submission.setSubmissionNotice(null);
              reviewState.setWordReview({ kind: 'history', problemId: currentId });
            });
          }}
          reset={(label) =>
            word.before(() => {
              submission.setResetPart(label);
              reviewState.setSolutionError(null);
              setResetConfirm(true);
            })
          }
          error={error || solutionError || answerEditor.draftError}
          codeTools={isCode ? responseTools : null}
          actions={
            <>
              {(!embedded || launch.teacherPreview) && exitButton}
              {launch.teacherPreview &&
                props.previewPicker?.((action) =>
                  word.before(() => {
                    closeReview();
                    action();
                  }),
                )}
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
                {!attempt &&
                  !readingPaper &&
                  writtenResponse &&
                  (handout || drawing ? (
                    <div className="wr-commands">
                      <button
                        type="button"
                        onClick={toggleWriting}
                        disabled={submitting || snapshotBusy || photoBusy}
                      >
                        <PenLine />
                        {drawing ? '绘图作答' : '手写'}
                      </button>
                    </div>
                  ) : (
                    <SavedHandwritingTool
                      draftKey={
                        writtenPart
                          ? JSON.stringify([handwritingKey, writtenPart.label])
                          : handwritingKey
                      }
                      disabled={submitting || snapshotBusy || photoBusy}
                      open={toggleWriting}
                    />
                  ))}
                {renderClassroomStats && (
                  <div className="wr-commands">
                    <button type="button" onClick={() => word.before(() => setRightTab('stats'))}>
                      <ChartNoAxesColumn />
                      统计
                    </button>
                  </div>
                )}
                {languageTool}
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
      {submission.submissionNotice ? (
        <NativeToast
          {...submission.submissionNotice}
          className="pp-submission-notice"
          onDismiss={() => submission.setSubmissionNotice(null)}
        />
      ) : null}
      {drawing && answerEditor.drawingId === answerEditor.draftId && (
        <ExamDrawing
          key={answerEditor.draftId}
          english={language === 'en-US'}
          draftKey={JSON.stringify([
            handwritingDraftKey(
              classroomDraftAccount(
                accountStorageKey('syntara.handwriting.v1'),
                answerEditor.draftScope,
              ),
              currentProblem.courseId,
              currentProblem.id,
            ),
            'diagram',
            currentProblem.updatedAt,
          ])}
          background={drawing.background}
          close={() => answerEditor.setDrawingId(undefined)}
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
      ) : (
        <PracticeRibbon
          exit={exitButton}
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
          history={reviewState.historyOpen}
          reviewTools={reviewTools}
          toggleHistory={reviewState.toggleHistory}
          languageTool={languageTool}
          paper={paper}
          setPaper={(value) =>
            word.before(() => {
              closeReview();
              paperLayout.setSplitStudy(!value);
            })
          }
          renderSheet={renderSheet}
        />
      )}

      {activeGameInvite && progress.gameBanner && !celebration ? (
        <PracticeGameBannerCard
          banner={progress.gameBanner}
          onPlay={() => {
            progress.setGameBanner(null);
            activeGameInvite.onPlay();
          }}
          onLater={() => progress.setGameBanner(null)}
        />
      ) : null}
      {activeGameInvite && progress.gameReward && !celebration ? (
        <PracticeGameRewardDialog
          reward={progress.gameReward}
          streak={progress.gameStatus?.streak ?? progress.gameReward.days}
          onPlay={() => {
            progress.setGameReward(null);
            activeGameInvite.onPlay();
          }}
          onClose={() => progress.setGameReward(null)}
        />
      ) : null}
      {celebration ? (
        <PracticeCelebration
          snapshot={celebration}
          onClose={progress.dismissCelebration}
          onPlayGame={
            activeGameInvite
              ? () => {
                  progress.dismissCelebration();
                  activeGameInvite.onPlay();
                }
              : undefined
          }
          gamePoints={gameInvite?.points}
          gameHint={gameInvite?.hint}
          onContinue={() => {
            progress.dismissCelebration();
            const next = [
              ...orderedIds.slice(currentIndex + 1),
              ...orderedIds.slice(0, currentIndex),
            ].find((id) => statuses.get(id) !== 'passed');
            if (next) navigation.setCurrentId(next);
          }}
        />
      ) : progress.finish === 'shown' ? (
        <PracticeFinish
          title={chapterTitle}
          ids={orderedIds}
          statuses={statuses}
          onBack={onBack}
          onStay={() => progress.setFinish('dismissed')}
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
            paperLayout.resizing && 'is-resizing',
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
            id={paperLayout.statementId}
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
                      onClick={codeRunner.runDebug}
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
            ) : question.supportsFormulaReference && !(paper && handwritingMode && !isMultipart) ? (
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
                  {question.isTestDesign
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
              {visibleLeftTab === 'formulas' && question.supportsFormulaReference ? (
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
                      if (answerEditor.blankFormulaEditor.insertFormula(latex)) {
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
                    !paper && stackedPanes && paperLayout.stemCollapsed && 'is-collapsed',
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
                          stem={multipart.activePartPrompt}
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
                      onClick={() => paperLayout.setStemCollapsed((value) => !value)}
                    >
                      {paperLayout.stemCollapsed ? '展开题干' : '收起题干'}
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
              {document?.progress && !submission.mistakeRoundId ? (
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
            aria-controls={paperLayout.statementId}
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
                paperLayout.resizeAtPointer(event.clientX);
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
            onDoubleClick={() => paperLayout.resizePanes(50)}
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
                paperLayout.resizePanes(next);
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
                !(paper && handwritingMode) &&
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
                    {!handwritingMode ? splitPhotoInput : null}
                  </div>
                ) : null}
                {isCode && rightTab === 'tests' ? <span ref={setRunAllTarget} /> : null}
                {isCode && !isMultipart && (rightTab === 'code' || rightTab === 'tests') ? (
                  <button
                    type="button"
                    className="pp-submit pp-header-submit"
                    disabled={
                      loading ||
                      !answerEditor.hasAnswer ||
                      submitting ||
                      debugRunning ||
                      photoBusy ||
                      snapshotBusy
                    }
                    onClick={() => void submission.submitAnswer()}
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

            {solutionError ? (
              <p role="alert" className="native-problem-practice-error">
                {solutionError}
              </p>
            ) : null}
            {answerEditor.draftError ? (
              <p role="alert" className="native-problem-practice-error">
                {answerEditor.draftError}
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
              {reviewState.solutionTab && reviewState.solution ? (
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
                      draftKey={handwritingKey}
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
      {codeRunner.publicTestRequired ? (
        <PhoneConfirm
          title="请先通过公开测试"
          message="提交前，请在「测试」中运行并通过当前代码的全部公开测试。修改或重置代码后需要重新测试。"
          confirmLabel="去公开测试"
          cancelLabel="返回作答"
          onCancel={() => codeRunner.setPublicTestRequired(false)}
          onConfirm={() => {
            codeRunner.setPublicTestRequired(false);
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
      {submission.resetConfirm ? (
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
              submission.setResetPart(undefined);
            }
          }}
          onConfirm={() => {
            if (resetPart) {
              word.answerInkRef.current?.clear(resetPart);
              publicTestReceipts.current.delete(JSON.stringify([currentProblem.id, resetPart]));
              word.documents.delete(wordEditor.wordKeyFor(resetPart));
              setPartDrafts((current) => ({ ...current, [resetPart]: {} }));
              multipart.setPartRevisions((current) => ({
                ...current,
                [resetPart]: (current[resetPart] ?? 0) + 1,
              }));
              submission.setResetPart(undefined);
              setResetConfirm(false);
              setFeedback(null);
              setError(null);
              return;
            }
            void submission
              .persistLearningAction('answer_reset', emptyAnswerForProblem(currentProblem))
              .then((saved) => {
                if (saved) setResetConfirm(false);
              });
          }}
        />
      ) : null}
    </>
  );
  return (
    <TemporaryInkContext.Provider value={answerEditor.temporaryInk}>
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
              submission.setSubmissionNotice({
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
