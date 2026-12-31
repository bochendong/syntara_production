import type { createTeacherPracticeStore } from '../../data/teacher-practice-store';
import { canGradeDraftTable } from './draft-word-paper';
import { prepareHandwritingAnswers } from '../../data/handwriting-answer';
import type { answerDiagram } from '../../data/answer-diagram';
import {
  answerHasContent,
  gradeLocalProblem,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import {
  aggregatePartResults,
  gradeLocalPart,
  type multipartParts,
  partAnswerHasContent,
  partQuestionText,
  partShares,
  type LocalPartAnswer,
  type LocalPartResult,
} from '../../data/multipart-problem';
import { gradeNativeAnswer, gradeNativeCode } from '../../data/platform-api-client';
import { isPlatformCourse } from '../../data/chat-sync';
import { pendingCodeSubmission, clearPendingCodeSubmission } from '../../data/code-submission-id';
import { problemAiGradeRequest } from '../../data/problem-ai-grading';
import { assessWordInk } from '../../data/word-ink-grading';
import type { InkSubmission } from './word-ink-answer';
import { queueProblemAttempt } from '../../data/problem-sync';
import { getLocalRepository } from '../../data/repository';
import type { LocalProblem, LocalProblemDocument } from '../../domain/models';
import { gradeCsc108TestDesign } from './csc108-test-design';
import {
  type racketAnswerSpec,
  parseRacketTableAnswer,
  checkRacketTemplate,
} from '../../../../../lib/problem-bank/racket-answer';
import { gradeNativeTable } from '../../data/table-grading';
import {
  type NotebookProblemPublicTable,
  type NotebookProblemGradingTable,
} from '../../../../../lib/problem-bank/schema';
import type { ProblemBankLaunch } from '../ProblemBankPage';
import { groupExamProblem } from './ut/edition';
import { type SubmissionFeedback } from '../../lib/submission-feedback';
import { type ProblemContentLanguage } from '../../lib/problem-language';
import { submitHandout, type HandoutPractice } from '../../data/handout-exam';

export const draftNotice: SubmissionFeedback = {
  tone: 'neutral',
  title: '本次作答已暂存',
  description: '试做时不在线批改，可查看参考答案自行核对。',
};

export function latestPartState(attempts: LocalProblemDocument['attempts']): {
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

export function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export type SubmissionProgress = ReadonlyMap<string | undefined, 'submitting' | 'grading'>;

type GradingContext = {
  onAiGrading?: (label?: string) => void;
  launch: Pick<ProblemBankLaunch, 'classSessionId' | 'teacherPreview'>;
  draftPreview: boolean;
  previewStore: ReturnType<typeof createTeacherPracticeStore> | HandoutPractice['store'] | null;
  mistakeRoundId?: string;
  currentProblem: LocalProblem;
  language: ProblemContentLanguage;
};
// Only announce grading when a validated answer actually goes to the AI.
function aiGrader(onAiGrading: GradingContext['onAiGrading'], label?: string) {
  return (request: Parameters<typeof gradeNativeAnswer>[0]) => {
    onAiGrading?.(label);
    return gradeNativeAnswer(request);
  };
}

export async function gradeAndSaveAnswer({
  onAiGrading,
  ink,
  launch,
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
}: GradingContext & {
  ink?: InkSubmission;
  handout?: HandoutPractice;
  structuredRacket: ReturnType<typeof racketAnswerSpec>;
  isTestDesign: boolean;
  stem: string;
  drawing: ReturnType<typeof answerDiagram>;
  answerGrid?: NotebookProblemPublicTable;
  answerToSubmit: LocalProblemAnswer;
}) {
  const gradeAI = aiGrader(onAiGrading);
  let submittedAnswer = answerToSubmit;
  if (ink) {
    if (
      answerToSubmit.kind === 'choice' ||
      answerToSubmit.kind === 'code' ||
      answerToSubmit.kind === 'parts'
    )
      throw new Error('此题不支持手写判分。');
    submittedAnswer = { ...answerToSubmit, images: ink.images };
  } else if (
    !handout &&
    (answerToSubmit.kind === 'text' || answerToSubmit.kind === 'table') &&
    answerToSubmit.wordDocx &&
    (answerToSubmit.kind === 'text'
      ? answerToSubmit.text.includes('【图')
      : Object.values(answerToSubmit.cells).some((v) => v.includes('【图')))
  ) {
    const { bankWordImages } = await import('../chat-rich/word-answer');
    submittedAnswer = {
      ...answerToSubmit,
      images: await bankWordImages(answerToSubmit.wordDocx, undefined, answerGrid),
    };
  }
  if (!ink && answerToSubmit.kind === 'text' && answerToSubmit.handwriting) {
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
  const inkGrade =
    ink &&
    (await assessWordInk(
      currentProblem,
      stem,
      ink,
      language,
      draftPreview || import.meta.env.VITE_SYNTARA_STAGING_PREVIEW === true ? undefined : gradeAI,
    ));
  let grade =
    inkGrade ??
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
    !ink &&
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
  if (!ink && structuredRacket?.mode === 'template' && submittedAnswer.kind === 'text') {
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
  if (!ink && draftPreview && grade.status === 'pending') grade.feedback = draftNotice.description;
  if (
    !ink &&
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
      const result = await gradeAI({
        ...request,
        question: stem,
        language,
        images: submittedAnswer.images,
      });
      const normalizedScore = Math.max(0, Math.min(1, result.score / points));
      grade = {
        status: normalizedScore >= 0.8 ? 'passed' : normalizedScore >= 0.4 ? 'partial' : 'failed',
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
            ...(inkGrade ? { wordInk: true, annotations: inkGrade.annotations } : {}),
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
  return { grade, saved };
}

export async function gradeAndSaveParts({
  onAiGrading,
  inkParts,
  launch,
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
}: GradingContext & {
  inkParts?: Map<string, InkSubmission>;
  displayedProblem: LocalProblem | null;
  parts: ReturnType<typeof multipartParts>;
  savedParts: ReturnType<typeof latestPartState>;
  partDrafts: Record<string, LocalPartAnswer>;
  photoDrafts?: Record<string, LocalPartAnswer>;
  activeDraft: (label: string, draft: LocalPartAnswer | undefined) => LocalPartAnswer | undefined;
  labels: string[];
}) {
  const shares = partShares(parts);
  const now = Date.now();
  const previous = new Map(savedParts.results.map((item) => [item.label, item]));
  const answers = { ...savedParts.answers };
  const results: LocalPartResult[] = await Promise.all(
    parts.map(async (part, index): Promise<LocalPartResult> => {
      const gradeAI = aiGrader(onAiGrading, part.label);
      const share = shares[index];
      const before = previous.get(part.label);
      const carried: LocalPartResult = before
        ? { ...before, share }
        : { label: part.label, status: 'pending', score: 0, share, submissions: 0 };
      const ink = inkParts?.get(part.label);
      if (ink && part.type !== 'choice' && part.type !== 'code' && labels.includes(part.label)) {
        const grade = await assessWordInk(
          {
            ...currentProblem,
            type: part.type,
            publicContent: part.content,
            grading: part.grading,
            sourceMarks: part.points,
          },
          partQuestionText(displayedProblem ?? currentProblem, index),
          { ...ink, label: part.label },
          language,
          draftPreview || import.meta.env.VITE_SYNTARA_STAGING_PREVIEW === true
            ? undefined
            : gradeAI,
        );
        answers[part.label] = {
          ...(partDrafts[part.label] ?? savedParts.answers[part.label]),
          images: ink.images,
        };
        return {
          label: part.label,
          share,
          status: grade.status,
          score: grade.score ?? 0,
          feedback: grade.feedback,
          submissions: (before?.submissions ?? 0) + 1,
          gradedAt: now,
          wordInk: true,
          annotations: grade.annotations,
        };
      }
      let draft = photoDrafts?.[part.label] ?? activeDraft(part.label, partDrafts[part.label]);
      if (!draft || !labels.includes(part.label) || !partAnswerHasContent(draft)) return carried;
      if (
        draft.wordDocx &&
        (draft.text?.includes('【图') ||
          Object.values(draft.cells ?? {}).some((v) => v.includes('【图')))
      ) {
        const { bankWordImages } = await import('../chat-rich/word-answer');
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
      if (draftPreview && grade.status === 'pending') grade.feedback = draftNotice.description;
      if (
        !draftPreview &&
        !inkParts?.size &&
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
          const reply = await gradeAI({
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
  const completedLabels = new Set(results.filter((r) => r.gradedAt === now).map((r) => r.label));
  if (!completedLabels.size)
    throw new Error(results.find((r) => r.feedback)?.feedback ?? '这一问尚未完成批改，请重试。');
  const awaitingInk = results.some((part) => part.wordInk && part.status === 'pending');
  const overall = awaitingInk
    ? { status: 'pending' as const, score: null }
    : aggregatePartResults(results);
  const passedCount = results.filter((item) => item.status === 'passed').length;
  const summary = awaitingInk
    ? '手写作答待复核。'
    : `答对 ${passedCount}/${results.length} 个小问。`;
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
      gradingProvider:
        inkParts?.size && results.some((r) => r.wordInk && r.status !== 'pending')
          ? 'syntara-platform-ai'
          : 'local',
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
  return { saved, now, overall, results, completedLabels };
}
