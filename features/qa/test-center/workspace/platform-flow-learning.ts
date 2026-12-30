import { askCourseOrchestrator } from '@/lib/chat/ask-course-orchestrator';
import {
  type LearnTurnClientResponse,
  answererHandoffFromLearnTurn,
} from '@/features/learn-core/client-adapters';
import {
  buildMiniLecturePrompt,
  buildMiniLectureDeck,
} from '@/features/learn-core/client-mini-lecture';
import { backendJson } from '@/lib/utils/backend-api';
import { syncRemoteLearnConversation } from '@/features/learn-conversations/client/remote-conversation-api';
import {
  type NotebookProblemClientRecord,
  listCourseProblemsByIds,
} from '@/lib/utils/notebook-problem-api';
import { createTestResultKey } from '@/lib/utils/test-results';
import type { PlatformTestScenario } from '@/features/qa/test-center/registry';
import type {
  QuestionRetrievalTrace,
  QuestionTestItem,
  QuestionTestEvaluation,
  PlatformFlowRunPayload,
  CorePlatformScenarioId,
  PlatformFlowInput,
} from './types';
import {
  type QuestionSourceCase,
  type ExplanationTestCase,
  type QuestionSourceSample,
  MOCK_NOTEBOOK_CONTENT,
  buildExplanationTestContext,
} from './platform-flow-fixtures';
import type { PersistRunInput } from './platform-flow-run';

type FixtureResponse = {
  fixture: {
    resultKey: string;
    attemptedProblemIds: string[];
    attemptCount: number;
    memoryIds: string[];
    memoryCount: number;
    availableProblemCount: number;
  };
};

type TeachingReviewPlanResponse = {
  decision: {
    targetConcepts: string[];
    evidence: {
      items: Array<{ id: string; title: string; excerpt?: string; reason: string }>;
    };
    output: {
      summary: string;
      scheduleSummary: string | null;
      estimatedMinutes: number;
      tasks: Array<{
        id: string;
        title: string;
        concepts: string[];
        minutes: number;
        reason: string;
        evidenceIds: string[];
        problemIds: string[];
      }>;
      questionCandidates: Array<{
        problemId: string;
        title: string;
        type: string;
        difficulty: string;
        tags: string[];
        reason: string;
        evidenceIds: string[];
      }>;
      rationale: string[];
      evidenceGaps: string[];
    };
  };
};

type QuestionSourceResponse = {
  sourcePolicy: 'bank_only_v1';
  selectionStatus: 'fulfilled' | 'insufficient_bank';
  shortfall: {
    requested: number;
    selected: number;
    missing: number;
    missingCoverage: string[];
    reason: string;
  } | null;
  sourceCase: QuestionSourceCase;
  courseCode: 'MAT136' | 'CSC148';
  courseName: string;
  topic: string;
  requestedCount: number;
  localBank: {
    totalCount: number;
    candidateCount: number;
    source: string;
    sourceExportedAt: string | null;
  };
  notebookProvided: boolean;
  decision: {
    route: 'select_only' | 'generate_only' | 'mixed';
    reasoning: string[];
    trace: QuestionRetrievalTrace;
  };
  questions: QuestionTestItem[];
  counts: {
    rawSelectedExisting: number;
    validSelectedExisting: number;
    invalidSelectedExisting: number;
    generated: number;
    returned: number;
  };
  evaluation: QuestionTestEvaluation;
  model: string;
  usage?: PlatformFlowRunPayload['usage'];
};

const scheduleEventsFromFixtureText = (value: string) =>
  value
    .split('\n')
    .map((line, index) => {
      const dateKey = (offset: number) => {
        const date = new Date();
        date.setDate(date.getDate() + offset);
        const month = `${date.getMonth() + 1}`.padStart(2, '0');
        const day = `${date.getDate()}`.padStart(2, '0');
        return `${date.getFullYear()}-${month}-${day}`;
      };
      const date =
        line.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] ||
        (/今天/.test(line) ? dateKey(0) : /明天/.test(line) ? dateKey(1) : undefined);
      if (!date) return null;
      const title = line
        .replace(/^\s*[-*]\s*/, '')
        .replace(date, '')
        .replace(/^\s*[：:]\s*/, '')
        .trim();
      return {
        id: `platform-test-schedule-${index}-${date}`,
        title: title || `学习安排 ${index + 1}`,
        date,
        kind: /考试|小测|quiz|test|exam/i.test(line) ? ('exam' as const) : ('progress' as const),
        sourceName: '平台测试模拟日程',
        notes: line,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

const problemQuestionText = (problem: NotebookProblemClientRecord): string => {
  const content = problem.publicContent as unknown as Record<string, unknown>;
  const main = [content.stem, content.prompt, content.question, content.text].find(
    (value) => typeof value === 'string' && value.trim(),
  ) as string | undefined;
  const options = Array.isArray(content.options)
    ? content.options
        .map((option) => {
          if (!option || typeof option !== 'object') return '';
          const record = option as Record<string, unknown>;
          return `${String(record.label || record.id || '')} ${String(record.text || '')}`.trim();
        })
        .filter(Boolean)
        .join('\n')
    : '';
  return [main || problem.title, options].filter(Boolean).join('\n\n');
};

export function createLearningFlows({
  scenario,
  courseId,
  courseName,
  courseAvatarUrl,
  topic,
  questionSourceCase,
  problemBankCourseCode,
  partialBankSize,
  mockNotebookContent,
  requestedQuestionCount,
  questionHistory,
  practiceHistory,
  memory,
  schedule,
  selectedExplanationTestCase,
  providerId,
  modelId,
  modelHeaders,
  setPhase,
  persistRun,
}: {
  scenario: PlatformTestScenario & { id: CorePlatformScenarioId };
  courseId: string | null;
  courseName: string;
  courseAvatarUrl: string | null;
  topic: string;
  questionSourceCase: QuestionSourceCase;
  problemBankCourseCode: 'MAT136' | 'CSC148';
  partialBankSize: number;
  mockNotebookContent: string;
  requestedQuestionCount: number;
  questionHistory: string;
  practiceHistory: string;
  memory: string;
  schedule: string;
  selectedExplanationTestCase: ExplanationTestCase;
  providerId: string;
  modelId: string;
  modelHeaders: () => Record<string, string>;
  setPhase: (phase: string) => void;
  persistRun: (args: PersistRunInput) => Promise<void>;
}) {
  const explanationKind = selectedExplanationTestCase.kind;
  const explanationNoteMode = selectedExplanationTestCase.noteMode;

  const runQuestionSourceFlow = async (
    sampleOverride?: QuestionSourceSample,
    progressLabel?: string,
  ) => {
    const activeSourceCase = sampleOverride?.sourceCase ?? questionSourceCase;
    const activeCourseCode = sampleOverride?.courseCode ?? problemBankCourseCode;
    const activeTopic = sampleOverride?.topic ?? topic;
    const activePartialBankSize = sampleOverride?.partialBankSize ?? partialBankSize;
    const hasNotes =
      activeSourceCase === 'empty_with_notes' || activeSourceCase === 'partial_with_notes';
    const activeNotebookContent = hasNotes
      ? sampleOverride
        ? MOCK_NOTEBOOK_CONTENT[activeCourseCode]
        : mockNotebookContent
      : '';
    const resultKey = createTestResultKey('run');
    const effectivePartialBankSize = activeSourceCase.startsWith('partial_')
      ? Math.min(activePartialBankSize, Math.max(0, requestedQuestionCount - 1))
      : undefined;
    setPhase(
      sampleOverride
        ? `${progressLabel ? `${progressLabel} · ` : ''}${activeCourseCode} · ${sampleOverride.title}：正在规划检索词、执行 RAG 并验收…`
        : '正在让 AI 规划检索词、执行本地 RAG，并逐题验证候选结果…',
    );
    const response = await backendJson<QuestionSourceResponse>(
      '/api/platform-tests/question-source',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...modelHeaders() },
        signal: AbortSignal.timeout(180_000),
        body: JSON.stringify({
          courseCode: activeCourseCode,
          sourceCase: activeSourceCase,
          topic: activeTopic,
          requestedCount: requestedQuestionCount,
          partialBankSize: effectivePartialBankSize,
          notebookContent: activeNotebookContent,
        }),
      },
    );
    await backendJson('/api/platform-tests/question-source-run-records', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        caseId: `${activeCourseCode.toLowerCase()}-${activeSourceCase.replaceAll('_', '-')}`,
        result: {
          input: {
            courseCode: activeCourseCode,
            sourceCase: activeSourceCase,
            topic: activeTopic,
            requestedCount: requestedQuestionCount,
            partialBankSize: effectivePartialBankSize,
            notebookProvided: hasNotes,
          },
          output: response,
          manualReviewPromptVersion: 'question-bank-selection-v1',
        },
      }),
    });
    await persistRun({
      resultKey,
      input: {
        topic: activeTopic,
        questionSourceCase: activeSourceCase,
        problemBankCourseCode: activeCourseCode,
        requestedQuestionCount,
        partialBankSize: effectivePartialBankSize,
        mockNotebookContent: hasNotes ? activeNotebookContent : undefined,
      },
      output: {
        kind: 'questions',
        topic: activeTopic,
        selectionSummary: [
          `AI 规划了 ${response.decision.trace.initialQueries.length} 组初始检索词，执行 ${response.decision.trace.rounds.length} 轮 RAG 验收。`,
          response.decision.trace.finalStopReason,
          `请求 ${response.requestedCount} 题；只从本地题库返回 ${response.counts.validSelectedExisting} 题，生成 ${response.counts.generated} 题。`,
          response.shortfall
            ? `题库不足，保留 ${response.shortfall.missing} 道缺口：${response.shortfall.reason}`
            : '题库已满足本次选题请求。',
          response.counts.invalidSelectedExisting
            ? `Agent 返回了 ${response.counts.invalidSelectedExisting} 个不存在的题库 ID；页面未替它伪造题目。`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        questions: response.questions,
        requestedCount: response.requestedCount,
        sourceCase: response.sourceCase,
        courseCode: response.courseCode,
        route: response.decision.route,
        sourcePolicy: response.sourcePolicy,
        selectionStatus: response.selectionStatus,
        shortfall: response.shortfall,
        localBankTotal: response.localBank.totalCount,
        candidateCount: response.localBank.candidateCount,
        existingCount: response.counts.validSelectedExisting,
        generatedCount: response.counts.generated,
        invalidExistingCount: response.counts.invalidSelectedExisting,
        decisionTrace: response.decision.trace,
        evaluation: response.evaluation,
      },
      model: response.model,
      usage: response.usage,
      summaryMetadata: {
        sourceCase: response.sourceCase,
        courseCode: response.courseCode,
        requestedCount: response.requestedCount,
        returnedCount: response.counts.returned,
        route: response.decision.route,
        evaluationPassed: response.evaluation.passed,
        invalidFormatCount: response.questions.filter(
          (question) => question.formatValidation?.valid === false,
        ).length,
      },
    });
  };

  const runReviewPlan = async () => {
    if (!courseId) throw new Error('请先进入一门有题库的课程；正式选题器只读取当前课程题库。');
    const resultKey = createTestResultKey('run');
    const needsPracticeFixture = scenario.id === 'memory-review-plan';
    let fixture: FixtureResponse['fixture'] | null = null;
    if (needsPracticeFixture) {
      setPhase('正在把模拟输入写成正式刷题/记忆记录…');
      if (scenario.id === 'memory-review-plan') {
        const now = Date.now();
        const conversationSaved = await syncRemoteLearnConversation({
          courseId,
          sessionId: `platform-test-${resultKey}`,
          title: `[平台测试] 问答记录 · ${topic}`,
          messages: [
            {
              id: `platform-test-question-${resultKey}`,
              role: 'user',
              text: questionHistory,
              createdAt: now,
            },
            {
              id: `platform-test-answer-${resultKey}`,
              role: 'assistant',
              text: `这是一条正式 Conversation/Message 记录，用于复习计划回查。\n\n${questionHistory}`,
              createdAt: now + 1,
            },
          ],
        });
        if (!conversationSaved) throw new Error('模拟问答没有写入正式课程对话记录。');
      }
      const fixtureResponse = await backendJson<FixtureResponse>('/api/platform-tests/fixtures', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          courseId,
          topic,
          resultKey,
          practiceHistory,
          memory: scenario.id === 'memory-review-plan' ? memory : undefined,
        }),
      });
      fixture = fixtureResponse.fixture;
    }

    setPhase('正在调用正式证据化复习计划服务…');
    const scheduleEvents =
      scenario.id === 'memory-review-plan' ? scheduleEventsFromFixtureText(schedule) : [];
    const response = await backendJson<TeachingReviewPlanResponse>('/api/teaching/review-plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        targetType: 'course',
        targetId: courseId,
        query: `围绕「${topic}」制定复习安排，并从真实题库选择 5 道测试题`,
        scheduleEvents,
        constraints: { questionCount: 5, totalMinutes: 45, maxTasks: 4 },
      }),
    });
    const plan = response.decision.output;
    const problems = await listCourseProblemsByIds(
      courseId,
      plan.questionCandidates.map((candidate) => candidate.problemId),
    );
    const questions = plan.questionCandidates.map((candidate) => {
      const problem = problems.find((item) => item.id === candidate.problemId);
      return {
        id: candidate.problemId,
        title: candidate.title,
        type: candidate.type,
        difficulty: candidate.difficulty,
        question: problem ? problemQuestionText(problem) : candidate.title,
        summary: candidate.tags.join('、'),
        sectionTitle: problem?.notebookName || null,
        reason: candidate.reason,
      };
    });

    const input: PlatformFlowInput = {
      topic,
      mockPracticeHistory: needsPracticeFixture ? practiceHistory : undefined,
      mockSchedule: scheduleEvents.length ? schedule : undefined,
      mockQuestionHistory: scenario.id === 'memory-review-plan' ? questionHistory : undefined,
      mockMemory: scenario.id === 'memory-review-plan' ? memory : undefined,
    };
    if (scenario.id !== 'memory-review-plan') {
      await persistRun({
        resultKey,
        input,
        output: {
          kind: 'questions',
          topic,
          selectionSummary: [
            ...plan.rationale,
            fixture
              ? `测试输入层创建了 ${fixture.attemptCount} 条正式作答记录和 ${fixture.memoryCount} 条正式学习记忆。`
              : '',
            questions.length < 5
              ? `当前课程正式题库只能返回 ${questions.length} 道，测试不会从本地样例凑数。`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
          questions,
        },
        model: 'production:teaching-review-plan',
      });
      return;
    }

    const evidenceById = new Map(
      (response.decision.evidence.items || []).map((item) => [item.id, item] as const),
    );
    await persistRun({
      resultKey,
      input,
      output: {
        kind: 'review-plan',
        title: `围绕「${topic}」的证据化复习计划`,
        learnerSummary: [plan.summary, plan.scheduleSummary, ...plan.rationale]
          .filter(Boolean)
          .join('\n'),
        priorities: response.decision.targetConcepts.slice(0, 6),
        tasks: plan.tasks.map((task) => ({
          title: task.title,
          minutes: task.minutes,
          reason: task.reason,
          evidence: task.evidenceIds.map((id) => {
            const item = evidenceById.get(id);
            return item ? `${item.title}：${item.excerpt || item.reason}` : id;
          }),
          completionSignal: task.problemIds.length
            ? `完成并复盘题目：${task.problemIds.join('、')}`
            : `能独立说明：${task.concepts.join('、')}`,
        })),
      },
      model: 'production:teaching-review-plan',
    });
  };

  const runExplanation = async () => {
    if (scenario.id === 'concept-text-explanation') {
      const controlledContext = buildExplanationTestContext({
        testCase: selectedExplanationTestCase,
        query: topic,
      });
      const evidenceBoundary =
        explanationNoteMode === 'with_extracted_notes'
          ? '优先依据页面上完整展示的模拟提取笔记；每个来自笔记的关键结论要标注对应章节。笔记不足时，必须先说明缺口，再把补充内容标为一般知识。'
          : '本次没有任何笔记上下文。只能依据一般知识讲解，并在结尾明确写出“本次未使用课程笔记”。';
      const question =
        explanationKind === 'concept'
          ? `请对下面的知识点做一份可独立学习的文字讲解：

${topic}

要求：
1. 先用一句话说明学生到底要理解什么，再给直觉模型。
2. 给出准确的定义、成立条件或适用边界；不要只给类比。
3. 给一个能逐步检查的例子。
4. 说明至少一个常见误区及其纠正方法。
5. 最后给一个轻量自检问题，但不要擅自创建练习记录。
6. ${evidenceBoundary}`
          : `请完整讲解下面这道题：

${topic}

要求：
1. 先准确重述题意，列出已知、目标和容易漏掉的条件。
2. 说明选择这个方法的触发信号、为什么适用，以及为什么不优先选其他方法。
3. 给出逐步解答；每一步说明目的和依据，不能跳过关键变形或推理。
4. 给出最终结论，并说明如何检查答案。
5. 列出这道题最常见的错误写法。
6. ${evidenceBoundary}`;

      setPhase(
        explanationNoteMode === 'with_extracted_notes'
          ? '正在把页面展示的模拟笔记提取结果交给正式课程总控讲解器…'
          : '正在以无笔记受控上下文调用正式课程总控讲解器…',
      );
      const result = await askCourseOrchestrator({
        courseId: controlledContext.courseContext.course.id,
        courseName: controlledContext.courseContext.course.name,
        orchestratorAvatarUrl: courseAvatarUrl,
        question,
        courseContext: controlledContext.courseContext,
      });
      if (!result.answer.trim()) throw new Error('正式课程总控没有返回可展示的讲解。');
      const resultKey = createTestResultKey('run');
      await persistRun({
        resultKey,
        input: {
          topic,
          explanationTestId: selectedExplanationTestCase.id,
          explanationKind,
          explanationNoteMode,
          sourceNotebookRunId: controlledContext.sourceNotebook?.runId,
          mockNotebookContent: selectedExplanationTestCase.notebook
            ? selectedExplanationTestCase.notebook.sections
                .map(
                  (section) => `## ${section.title}\n\n${section.summary}\n\n${section.markdown}`,
                )
                .join('\n\n')
            : undefined,
        },
        output: {
          kind: 'explanation',
          explanationKind,
          noteMode: explanationNoteMode,
          title: topic,
          markdown: result.answer,
          sourceNotebook: controlledContext.sourceNotebook,
          contextPages: controlledContext.contextPages,
        },
        model: `${providerId}:${modelId}`,
        summaryMetadata: {
          explanationTestId: selectedExplanationTestCase.id,
          explanationKind,
          explanationNoteMode,
          sourceNotebookRunId: controlledContext.sourceNotebook?.runId || null,
          contextPageCount: controlledContext.contextPages.length,
        },
      });
      return;
    }

    if (!courseId) throw new Error('请先进入一门课程；正式 PPT 讲解链路需要当前课程。');
    const question = `请讲解知识点「${topic}」，并准备一个临时迷你课堂。`;
    setPhase('正在调用正式学习回合路由…');
    const turn = await backendJson<LearnTurnClientResponse>('/api/learn/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...modelHeaders() },
      body: JSON.stringify({
        question,
        courseId,
        courseName,
        hasSyllabus: false,
        progressKnown: false,
      }),
    });
    setPhase('正在调用正式课程总控讲解器…');
    const result = await askCourseOrchestrator({
      courseId,
      courseName,
      orchestratorAvatarUrl: courseAvatarUrl,
      question,
      answererHandoff: answererHandoffFromLearnTurn(turn),
    });
    if (!result.answer.trim()) throw new Error('正式课程总控没有返回可展示的讲解。');
    const resultKey = createTestResultKey('run');
    const lecturePrompt = buildMiniLecturePrompt({
      question,
      answer: result.answer,
      course: { name: courseName || '当前课程' },
    });
    if (!lecturePrompt) throw new Error('正式迷你课堂生成器判定这次回答不适合生成 PPT。');
    const deck = buildMiniLectureDeck(lecturePrompt);
    await persistRun({
      resultKey,
      input: { topic },
      output: {
        kind: 'slides',
        title: deck.title,
        slides: deck.pages.map((page, index) => ({
          title: page.title,
          eyebrow: `第 ${index + 1} 页 · 正式迷你课堂`,
          summary: page.regions[0]?.script || deck.sourceAnswer,
          points: page.regions.map((region) => `${region.label}：${region.script}`),
          callout: page.regions.at(-1)?.script || deck.sourceAnswer,
          visualDirection:
            '使用 /learn 正式迷你课堂的 SVG、四角 marker、spotlight 与 speech actions。',
          imageDataUrl: page.imageDataUrl,
        })),
      },
      model: `${providerId}:${modelId}`,
    });
  };

  return { runQuestionSourceFlow, runReviewPlan, runExplanation };
}
