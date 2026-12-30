'use client';

import {
  updateNotebookWorkingMemory,
  recordNotebookPrivateMemory,
  loadStudyMemory,
  type NotebookMemoryItem,
  saveStudyMemory,
  recordNotebookPublicMemory,
} from '@/lib/learning/study-memory';
import {
  addCourseMaterials,
  type CourseMaterialListItem,
  deleteCourseMaterial,
} from '@/lib/utils/course-material-storage';
import { setQuestionProgress, clearQuestionProgress } from '@/lib/utils/quiz-question-progress';
import {
  isObjectiveQuestion,
  gradeObjectiveQuestions,
  type AnswerValue,
  gradeTextQuestion,
} from '@/components/scene-renderers/quiz-view-utils';
import type { QuizQuestion } from '@/lib/types/stage';
import {
  type Csc148SourceUploadCase,
  getCsc148SourceUploadCase,
} from '@/features/qa/test-center/memory/csc148-source-upload-cases';
import {
  type LocalQuestionDiagnosisResponse,
  getCsc148QuestionWritebackCase,
} from '@/features/qa/test-center/memory/csc148-question-writeback-cases';
import type { PlatformFlowOutput } from '@/features/qa/test-center/workspace/types';
import { backendJson } from '@/lib/utils/backend-api';
import { normalizeAttemptMemoryDiagnosis } from '@/features/memory/domain/learner-memory-update';
import {
  requireFile,
  type LocalProblem,
  createId,
  TEST_SCENE_ID,
  type LocalAttempt,
  writeFile,
  memoryReferenceContains,
  type LocalMemoryTestFile,
  type LocalConversation,
  upsertFactInFile,
  stableSuffix,
  readFile,
  resetLocalMemoryTestSandbox,
  type LocalMemoryTestSnapshot,
  getLocalMemoryTestSnapshot,
  type LocalMemoryMutationResponse,
  assertTestUserId,
  type LocalMemoryEvidence,
} from './local-memory-sandbox';
import { seedLocalMemoryTestUserFixture } from './local-memory-cohort';
import {
  LOCAL_PROBLEM_WRITEBACK_CASES,
  LOCAL_MEMORY_TEST_USER_FIXTURES,
  type LocalAttemptDiagnosisResponse,
  type LocalMemoryTestUserFixture,
} from './local-memory-test-fixtures';

export {
  type LocalMemoryTestFact,
  type LocalMemoryFactEvent,
  type LocalMemoryTestSnapshot,
  type LocalMemoryMutationResponse,
  type LocalMemoryEvidence,
  ensureLocalMemoryTestSandbox,
  getLocalMemoryTestSnapshot,
  resetLocalMemoryTestSandbox,
} from './local-memory-sandbox';
export { ensureLocalMemoryTestUserCohort } from './local-memory-cohort';
export {
  type LocalMemoryLearnerProfile,
  type LocalMemoryTestUserFixture,
  type LocalProblemWritebackCase,
  type LocalAttemptDiagnosisResponse,
  LOCAL_PROBLEM_WRITEBACK_CASES,
  LOCAL_MEMORY_TEST_USER_FIXTURES,
} from './local-memory-test-fixtures';

async function recordProblemAttempts(userId: string) {
  let file = requireFile(userId);
  const now = Date.now();
  const problem: LocalProblem = {
    id: createId('local_problem'),
    title: '递归树遍历：为什么必须正确缩小问题规模',
    prompt: '修复递归树遍历函数，使每个 recursive call 都接收严格更小的 subtree，并说明终止条件。',
    questionType: 'code',
    sceneId: TEST_SCENE_ID,
    concept: '递归问题规模缩小',
    difficulty: 'core',
    createdAt: now,
  };
  const attempts: LocalAttempt[] = [
    {
      id: createId('local_attempt'),
      problemId: problem.id,
      status: 'failed',
      score: 0,
      answerPreview:
        'def size(tree):\n    if tree is None:\n        return 0\n    return 1 + size(tree) + size(tree)',
      feedback: '递归调用仍然传入原树，问题规模没有缩小。',
      createdAt: now + 1,
    },
    {
      id: createId('local_attempt'),
      problemId: problem.id,
      status: 'partial',
      score: 1,
      answerPreview:
        'def size(tree):\n    if tree is None:\n        return 0\n    return 1 + size(tree)  # 我以为有 base case 就会停',
      feedback: 'base case 正确，但递归参数仍未移动到子树。',
      createdAt: now + 2,
    },
  ];
  file = writeFile({
    ...file,
    problems: [problem, ...file.problems],
    attempts: [...attempts, ...file.attempts],
  });
  const latest = attempts[1];
  setQuestionProgress(file.notebook.id, file.user.id, problem.sceneId, problem.id, {
    status: 'incorrect',
    updatedAt: latest.createdAt,
    userAnswer: 'if tree is empty: return 0; return 1 + size(tree)',
    result: {
      questionId: problem.id,
      correct: false,
      status: 'incorrect',
      earned: latest.score,
      aiComment: latest.feedback,
    },
  });
  updateNotebookWorkingMemory({
    userId: file.user.id,
    stageId: file.notebook.id,
    memory: {
      source: 'problem_attempt',
      title: '短期学习状态',
      summary: '学生知道递归需要 base case，但连续两次没有在递归调用中缩小树的问题规模。',
      currentTask: problem.title,
      masteredSignal: '能够识别并写出空树的 base case。',
      stuckPoint: '递归调用仍传入原树，不理解 recursive subproblem 必须严格缩小。',
      nextTeachingMove: '先用三节点树逐步标出每次调用收到的子树，再写递归参数。',
      recentAttempt: {
        problemId: problem.id,
        problemTitle: problem.title,
        status: latest.status,
        score: latest.score,
        feedback: latest.feedback,
      },
      evidence: [
        {
          type: 'problem_attempt',
          label: '两次本地作答',
          text: attempts.map((attempt) => `${attempt.status}: ${attempt.feedback}`).join('\n'),
        },
      ],
    },
  });
  const memory = recordNotebookPrivateMemory({
    userId: file.user.id,
    stageId: file.notebook.id,
    title: `做题记录观察：${problem.title}`,
    text: [
      '掌握：能够识别空树 base case。',
      '薄弱：递归调用没有缩小到子树。',
      '原因：尚未建立 recursive subproblem 必须严格缩小的不变量。',
      '下一步：用三节点树逐步追踪递归参数。',
      `来源题目：${problem.id}`,
    ].join('\n'),
    reason: '连续两次未通过的本地作答形成稳定学习信号。',
    kind: 'mistake',
    source: 'quiz',
    sourceReferences: [
      {
        notebookId: file.notebook.id,
        order: 1,
        title: `problem:${problem.id}`,
        why: `attempts:${attempts.map((attempt) => attempt.id).join(',')}`,
      },
    ],
  });
  return { problem, attempts, memory: memory.item };
}

async function recordProblemWritebackCase(
  userId: string,
  testCaseId: string,
  modelString?: string,
) {
  const testCase = LOCAL_PROBLEM_WRITEBACK_CASES.find((item) => item.id === testCaseId);
  if (!testCase) throw new Error('未知的做题记忆写回测试。');
  const fixture = LOCAL_MEMORY_TEST_USER_FIXTURES.find(
    (item) => item.userId === testCase.fixtureUserId,
  );
  if (!fixture) throw new Error('做题记忆写回测试缺少对应的四水平模拟用户。');

  let file = requireFile(userId);
  const now = Date.now();
  let problem =
    testCase.sourceMode === 'existing_problem'
      ? file.problems.find((item) => item.title === testCase.problemTitle) ||
        file.problems.find((item) => item.concept === testCase.concept)
      : undefined;
  const reusedProblem = Boolean(problem);

  if (!problem) {
    problem = {
      id: createId('local_problem'),
      title: testCase.problemTitle,
      prompt: testCase.questionPrompt,
      questionType: testCase.questionType,
      sceneId: `${TEST_SCENE_ID}-${testCase.id}`,
      concept: testCase.concept,
      difficulty: testCase.difficulty,
      createdAt: now,
    };
    file = writeFile({
      ...file,
      problems: [problem, ...file.problems],
    });
  }

  const quizQuestion: QuizQuestion = {
    id: problem.id,
    type: testCase.questionType,
    question: testCase.questionPrompt,
    options: testCase.options?.map((option) => ({ label: option.text, value: option.id })),
    answer: testCase.referenceAnswer,
    proof:
      testCase.questionType === 'proof' && typeof testCase.referenceAnswer === 'string'
        ? testCase.referenceAnswer
        : undefined,
    commentPrompt: testCase.rubric,
    analysis: testCase.analysis,
    points: testCase.points,
  };
  const attempts: LocalAttempt[] = [];
  for (const [index, submission] of testCase.attempts.entries()) {
    const selectedOptionIds = submission.selectedOptionIds || [];
    const hasSubmittedAnswer = isObjectiveQuestion(quizQuestion)
      ? selectedOptionIds.length > 0
      : submission.answer.trim().length > 0;

    if (!hasSubmittedAnswer) {
      attempts.push({
        id: createId('local_attempt'),
        problemId: problem.id,
        status: 'ungraded',
        score: 0,
        maxScore: testCase.points,
        feedback: '没有收到可判定的答案，平台未执行正误判断。',
        answerPreview: submission.answer,
        selectedOptionIds,
        submissionContext: submission.submissionContext,
        gradingSource: 'not_graded',
        gradingReliable: false,
        createdAt: now + index + 1,
      });
      continue;
    }

    const gradingResult = isObjectiveQuestion(quizQuestion)
      ? gradeObjectiveQuestions([quizQuestion], {
          [quizQuestion.id]: selectedOptionIds as AnswerValue,
        })[0]
      : await gradeTextQuestion(quizQuestion, submission.answer, 'zh-CN');
    const gradingReliable = Boolean(gradingResult && gradingResult.correct !== null);
    const score = gradingReliable && gradingResult ? gradingResult.earned : 0;
    const scoreRatio = score / testCase.points;
    const status: LocalAttempt['status'] = !gradingReliable
      ? 'ungraded'
      : scoreRatio >= 0.8
        ? 'passed'
        : score > 0
          ? 'partial'
          : 'failed';
    const feedback = gradingReliable
      ? gradingResult.aiComment ||
        (gradingResult.correct
          ? '平台按题目保存的正确选项判定：回答正确。'
          : '平台按题目保存的正确选项判定：回答不正确。')
      : gradingResult?.aiComment || '评分服务没有返回可信结果，本次不生成学习记忆。';

    attempts.push({
      id: createId('local_attempt'),
      problemId: problem.id,
      status,
      score,
      maxScore: testCase.points,
      feedback,
      answerPreview: submission.answer,
      selectedOptionIds,
      submissionContext: submission.submissionContext,
      gradingSource: isObjectiveQuestion(quizQuestion) ? 'platform_objective' : 'platform_ai',
      gradingReliable,
      createdAt: now + index + 1,
    });
  }
  file = writeFile({
    ...file,
    attempts: [...attempts, ...file.attempts],
  });

  const latestAttempt = attempts[attempts.length - 1];
  const gradingReliable = attempts.every((attempt) => attempt.gradingReliable === true);
  const baselineProfile = loadStudyMemory(file.user.id, file.notebook.id);
  const existingDurableMemory = baselineProfile.privateMemories.find(
    (memory) =>
      memory.title.toLowerCase().includes(testCase.concept.toLowerCase()) ||
      memory.text.toLowerCase().includes(testCase.concept.toLowerCase()) ||
      memoryReferenceContains(memory, problem.id),
  );
  const submittedAttempts = attempts.filter(
    (attempt) =>
      (attempt.answerPreview?.trim().length || 0) > 0 ||
      (attempt.selectedOptionIds?.length || 0) > 0,
  );
  const diagnosisResponse: LocalAttemptDiagnosisResponse =
    submittedAttempts.length === 0 || !gradingReliable
      ? {
          action: 'diagnose_attempt',
          caseId: testCase.id,
          model: 'deterministic:evidence-gate',
          diagnosis: normalizeAttemptMemoryDiagnosis({
            raw: {
              knowledgePoint: testCase.concept,
              nextTeachingMove: '下次重新呈现题目；没有提交答案时不推断学生会或不会。',
              durableMemoryReason: '没有可靠、已提交且可判定的答案。',
            },
            concept: testCase.concept,
            attempts: attempts.map((attempt) => ({
              status: attempt.status,
              answer: attempt.answerPreview || attempt.selectedOptionIds?.join('、') || '',
              feedback: attempt.feedback,
              gradingSource: attempt.gradingSource || 'not_graded',
              gradingReliable: attempt.gradingReliable === true,
            })),
            hasExistingDurableMemory: Boolean(existingDurableMemory),
          }),
          usage: null,
          persistence: 'none',
        }
      : await backendJson<LocalAttemptDiagnosisResponse>(
          '/api/platform-tests/memory-local-attempt-diagnosis',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-generation-test-no-charge': 'true',
              ...(modelString ? { 'x-model': modelString } : {}),
            },
            body: JSON.stringify({
              action: 'diagnose_attempt',
              caseId: testCase.id,
              problem: {
                id: problem.id,
                title: problem.title,
                prompt: testCase.questionPrompt,
                questionType: testCase.questionType,
                concept: testCase.concept,
                points: testCase.points,
                referenceAnswer: testCase.referenceAnswer,
                rubric: testCase.rubric,
                analysis: testCase.analysis,
              },
              attempts: attempts.map((attempt) => ({
                id: attempt.id,
                status: attempt.status,
                score: attempt.score,
                maxScore: attempt.maxScore || testCase.points,
                answer: attempt.answerPreview || attempt.selectedOptionIds?.join('、') || '',
                feedback: attempt.feedback,
                gradingSource: attempt.gradingSource || 'not_graded',
                gradingReliable: attempt.gradingReliable === true,
              })),
              baseline: {
                level: fixture.learnerProfile.levelLabel,
                summary: fixture.learnerProfile.summary,
                mastered: fixture.learnerProfile.mastered,
                weaknesses: fixture.learnerProfile.weaknesses,
                hasExistingDurableMemory: Boolean(existingDurableMemory),
                existingDurableMemory: existingDurableMemory
                  ? `${existingDurableMemory.title}\n${existingDurableMemory.text}`
                  : null,
              },
            }),
          },
        );
  const diagnosis = diagnosisResponse.diagnosis;
  const canWriteLearningMemory = diagnosis.workingMemoryAction === 'update';
  if (gradingReliable) {
    setQuestionProgress(file.notebook.id, file.user.id, problem.sceneId, problem.id, {
      status: latestAttempt.status === 'passed' ? 'correct' : 'incorrect',
      updatedAt: latestAttempt.createdAt,
      userAnswer: latestAttempt.answerPreview || latestAttempt.selectedOptionIds?.join(', ') || '',
      result: {
        questionId: problem.id,
        correct: latestAttempt.status === 'passed',
        status: latestAttempt.status === 'passed' ? 'correct' : 'incorrect',
        earned: latestAttempt.score,
        aiComment: latestAttempt.feedback,
      },
    });
  }

  const workingResult = !canWriteLearningMemory
    ? null
    : updateNotebookWorkingMemory({
        userId: file.user.id,
        stageId: file.notebook.id,
        memory: {
          source: 'problem_attempt',
          title: `短期学习状态：${testCase.concept}`,
          summary: [
            `${testCase.title}。`,
            `平台最新判题：${latestAttempt.status}，${latestAttempt.score}/${testCase.points} 分。`,
            `判题反馈：${latestAttempt.feedback}`,
          ].join('\n'),
          currentTask: problem.title,
          masteredSignal: diagnosis.masteredSignal || undefined,
          stuckPoint: diagnosis.stuckPoint || undefined,
          probableCause: diagnosis.cause || undefined,
          nextTeachingMove: diagnosis.nextTeachingMove,
          recentAttempt: {
            problemId: problem.id,
            problemTitle: problem.title,
            status: latestAttempt.status,
            score: latestAttempt.score,
            feedback: latestAttempt.feedback,
          },
          evidence: attempts.map((attempt) => ({
            type: 'problem_attempt' as const,
            label: attempt.id,
            text: [
              `${attempt.status} · ${attempt.score}/${testCase.points}: ${attempt.feedback}`,
              attempt.answerPreview ? `提交答案：${attempt.answerPreview}` : '',
              attempt.selectedOptionIds?.length
                ? `提交选项：${attempt.selectedOptionIds.join('、')}`
                : '',
              attempt.submissionContext ? `提交上下文：${attempt.submissionContext}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          })),
        },
      });

  let longTermMemory: NotebookMemoryItem | null = null;
  let longTermChange: 'created' | 'revised' | 'skipped' = 'skipped';
  if (canWriteLearningMemory && diagnosis.durableMemoryAction === 'create') {
    const memoryResult = recordNotebookPrivateMemory({
      userId: file.user.id,
      stageId: file.notebook.id,
      title: `做题写回：${diagnosis.knowledgePoint}`,
      text: [
        diagnosis.masteredSignal ? `掌握：${diagnosis.masteredSignal}` : '',
        diagnosis.stuckPoint ? `薄弱：${diagnosis.stuckPoint}` : '',
        diagnosis.cause ? `原因：${diagnosis.cause}` : '',
        `平台判题：${attempts
          .map(
            (attempt, index) =>
              `第 ${index + 1} 次 ${attempt.score}/${testCase.points} 分，${attempt.feedback}`,
          )
          .join('；')}`,
        `下一步：${diagnosis.nextTeachingMove}`,
        `证据趋势：${diagnosis.trend}`,
      ]
        .filter(Boolean)
        .join('\n'),
      reason: diagnosis.durableMemoryReason,
      kind: latestAttempt.status === 'failed' ? 'mistake' : 'knowledge_gap',
      source: 'quiz',
      sourceReferences: [
        {
          notebookId: file.notebook.id,
          order: 1,
          title: `problem:${problem.id}`,
          why: `attempts:${attempts.map((attempt) => attempt.id).join(',')}`,
        },
      ],
    });
    longTermMemory = memoryResult.item;
    longTermChange = memoryResult.created ? 'created' : 'skipped';
  } else if (
    canWriteLearningMemory &&
    (diagnosis.durableMemoryAction === 'revise' || diagnosis.durableMemoryAction === 'strengthen')
  ) {
    const profile = loadStudyMemory(file.user.id, file.notebook.id);
    const existing = profile.privateMemories.find(
      (memory) =>
        memoryReferenceContains(memory, problem.id) || memory.title.includes(testCase.concept),
    );
    if (existing) {
      const improving = diagnosis.durableMemoryAction === 'revise';
      longTermMemory = {
        ...existing,
        kind: improving ? 'reflection' : 'knowledge_gap',
        status: 'active',
        source: 'quiz',
        title: improving
          ? `复习进展：${diagnosis.knowledgePoint}改善中`
          : `稳定薄弱点：${testCase.concept}跨题重复`,
        text: improving
          ? [
              diagnosis.masteredSignal ? `新证据：${diagnosis.masteredSignal}` : '',
              `本次结果：${latestAttempt.feedback}`,
              '状态：改善中；单次通过不等于稳定掌握。',
              `下一步：${diagnosis.nextTeachingMove}`,
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `新增证据：${diagnosis.stuckPoint || latestAttempt.feedback}`,
              diagnosis.cause ? `原因：${diagnosis.cause}` : '',
              `下一步：${diagnosis.nextTeachingMove}`,
              '处理策略：合并到既有薄弱记忆，不新增重复条目。',
            ]
              .filter(Boolean)
              .join('\n'),
        reason: diagnosis.durableMemoryReason,
        sourceReferences: [
          ...(existing.sourceReferences || []),
          {
            notebookId: file.notebook.id,
            order: (existing.sourceReferences?.length || 0) + 1,
            title: `problem:${problem.id}`,
            why: `${improving ? 'improving' : 'repeated_gap'}_attempts:${attempts
              .map((attempt) => attempt.id)
              .join(',')}`,
          },
        ].slice(-6),
        updatedAt: now,
      };
      saveStudyMemory({
        ...profile,
        privateMemories: profile.privateMemories.map((memory) =>
          memory.id === existing.id ? longTermMemory! : memory,
        ),
        lastTouchedAt: now,
      });
      longTermChange = 'revised';
    }
  }

  const latestProfile = loadStudyMemory(file.user.id, file.notebook.id);
  const weakPointId = `${problem.sceneId}:${problem.id}`;
  const canReviseWeakPoint = diagnosis.durableMemoryAction === 'revise';
  const canOpenWeakPoint =
    diagnosis.durableMemoryAction === 'create' || diagnosis.durableMemoryAction === 'strengthen';
  let weakPoints = latestProfile.weakPoints;
  if (canWriteLearningMemory && latestAttempt.status === 'passed' && canReviseWeakPoint) {
    weakPoints = latestProfile.weakPoints.map((item) =>
      item.questionId === problem.id
        ? { ...item, status: 'reviewed' as const, reviewedAt: now }
        : item,
    );
  } else if (
    canWriteLearningMemory &&
    latestAttempt.status !== 'passed' &&
    canOpenWeakPoint &&
    !latestProfile.weakPoints.some((item) => item.questionId === problem.id)
  ) {
    weakPoints = [
      {
        id: weakPointId,
        sceneId: problem.sceneId,
        questionId: problem.id,
        title: problem.title,
        reason: diagnosis.stuckPoint || latestAttempt.feedback,
        status: 'open' as const,
        createdAt: now,
      },
      ...latestProfile.weakPoints,
    ];
  }
  if (canWriteLearningMemory) {
    saveStudyMemory({
      ...latestProfile,
      quizAttempts: latestProfile.quizAttempts + attempts.length,
      quizCorrect:
        latestProfile.quizCorrect +
        attempts.filter((attempt) => attempt.status === 'passed').length,
      reviewCount: latestProfile.reviewCount + (diagnosis.durableMemoryAction === 'revise' ? 1 : 0),
      lastTouchedAt: now,
      weakPoints: weakPoints.slice(0, 80),
    });
  }

  return {
    testCaseId: testCase.id,
    fixtureUserId: testCase.fixtureUserId,
    reusedProblem,
    problem,
    attempts,
    diagnosisResponse,
    workingMemory: workingResult?.memory || null,
    longTermMemory,
    longTermChange,
    gradingReliable,
  };
}

async function recordSourceUpload(userId: string, sourceTitle?: string, sourceText?: string) {
  let file = requireFile(userId);
  const title = sourceTitle?.trim() || 'CSC148 表示不变量与递归设计资料.md';
  const text =
    sourceText?.trim() ||
    [
      '# CSC148 class contract',
      'A class docstring states the data type, public attributes, and Representation Invariants.',
      'Attribute annotations document expected types; the constructor establishes valid initial state.',
      'For recursive tree methods, every recursive call receives a strictly smaller subtree.',
    ].join('\n\n');
  const [material] = await addCourseMaterials(file.course.id, [
    new File([text], title, { type: 'text/markdown' }),
  ]);
  file = writeFile({
    ...file,
    materialIds: [material.id, ...file.materialIds],
  });
  const memory = recordNotebookPublicMemory({
    userId: file.user.id,
    stageId: file.notebook.id,
    title: 'CSC148 class contract：课程本地约束',
    text: [
      '讲解或批改 class 时，先检查 class docstring、public attributes 与 Representation Invariants。',
      '递归树方法的 recursive call 必须接收严格更小的 subtree。',
      '不要只给通用 OOP 定义，要先遵循这份 CSC148 课程资料中的回答契约。',
      `来源资料：${material.id}`,
    ].join('\n'),
    reason: '只把会改变未来回答形状的课程本地契约提升为公共记忆。',
    kind: 'manual',
    source: 'notebook_generation',
    sourceReferences: [
      {
        notebookId: file.notebook.id,
        order: 1,
        title: `uploaded_material:${material.id}`,
        why: title,
      },
    ],
  });
  return { material, memory: memory.item };
}

type QueueSourceResponse = {
  sourceId: string;
  filename: string;
  queuePath: string;
  content: string;
  size: number;
  modifiedAt: number;
};

type GeneratedSourceNotebook = Extract<PlatformFlowOutput, { kind: 'notebook' }>;

type GeneratedSourceCover = Extract<PlatformFlowOutput, { kind: 'image' }>;

function sourceContractMarker(sourceCase: Csc148SourceUploadCase) {
  return `contractKey:${sourceCase.contractKey}`;
}

function generatedNotebookMarkdown(output: GeneratedSourceNotebook) {
  return [
    `# ${output.title}`,
    '',
    ...output.sections.flatMap((section) => [
      `## ${section.title}`,
      '',
      section.markdown.trim(),
      '',
    ]),
  ]
    .join('\n')
    .trim();
}

async function generatedCoverFile(output: GeneratedSourceCover, basename: string) {
  if (!output.imageUrl) throw new Error('正式图片生成链路没有返回可保存的封面图。');
  const response = await fetch(output.imageUrl);
  if (!response.ok) throw new Error(`无法保存生成封面图：HTTP ${response.status}`);
  const blob = await response.blob();
  const mimeType = blob.type || 'image/png';
  const extension = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
  return new File([blob], `${basename}-cover.${extension}`, { type: mimeType });
}

function upsertSourceContractMemory(args: {
  file: LocalMemoryTestFile;
  sourceCase: Csc148SourceUploadCase;
  material: CourseMaterialListItem;
}) {
  const profile = loadStudyMemory(args.file.user.id, args.file.notebook.id);
  const marker = sourceContractMarker(args.sourceCase);
  const existing = profile.publicMemories.find(
    (memory) =>
      memory.title === args.sourceCase.memoryTitle ||
      memory.sourceReferences?.some((reference) => reference.why?.includes(marker)),
  );
  const sourceReference = {
    notebookId: args.file.notebook.id,
    order: (existing?.sourceReferences?.length || 0) + 1,
    title: `uploaded_material:${args.material.id}`,
    why: `${marker};queue/CSC148/${args.sourceCase.filename}`,
  };

  if (existing) {
    const updatedAt = Date.now();
    const updated: NotebookMemoryItem = {
      ...existing,
      source: 'notebook_generation',
      status: 'active',
      text: args.sourceCase.memoryRules.join('\n'),
      reason: '检测到相同课程契约，保留原 memoryId 并合并新的教师笔记本来源。',
      sourceReferences: [...(existing.sourceReferences || []), sourceReference].slice(-12),
      updatedAt,
    };
    saveStudyMemory({
      ...profile,
      publicMemories: profile.publicMemories.map((memory) =>
        memory.id === existing.id ? updated : memory,
      ),
      lastTouchedAt: updatedAt,
    });
    return { action: 'merged' as const, item: updated, matchedMemoryId: existing.id };
  }

  const result = recordNotebookPublicMemory({
    userId: args.file.user.id,
    stageId: args.file.notebook.id,
    title: args.sourceCase.memoryTitle,
    text: args.sourceCase.memoryRules.join('\n'),
    reason: '只提升会改变未来讲解、代码格式或批改标准的 CSC148 教师课程契约。',
    kind: 'manual',
    source: 'notebook_generation',
    sourceReferences: [{ ...sourceReference, order: 1 }],
  });
  if (!result.item) throw new Error('课程契约记忆内容为空，无法写入。');
  return { action: 'created' as const, item: result.item, matchedMemoryId: null };
}

async function recordSourceUploadMemoryCase(userId: string, testCaseId: string) {
  const sourceCase = getCsc148SourceUploadCase(testCaseId);
  if (!sourceCase) throw new Error('未知的 CSC148 queue 文件测试。');
  let file = requireFile(userId);

  const response = await fetch(
    `/api/platform-tests/memory-local-source?caseId=${encodeURIComponent(sourceCase.id)}`,
    { cache: 'no-store' },
  );
  const payload = (await response.json()) as QueueSourceResponse & { error?: string };
  if (!response.ok) throw new Error(payload.error || '无法读取本地 CSC148 queue 文件。');

  const [sourceMaterial] = await addCourseMaterials(file.course.id, [
    new File([payload.content], sourceCase.filename, { type: 'text/markdown' }),
  ]);
  file = writeFile({ ...file, materialIds: [sourceMaterial.id, ...file.materialIds] });

  const memoryResult = upsertSourceContractMemory({ file, sourceCase, material: sourceMaterial });
  return {
    testCaseId: sourceCase.id,
    fixtureUserId: sourceCase.fixtureUserId,
    source: {
      queuePath: payload.queuePath,
      filename: payload.filename,
      size: payload.size,
      modifiedAt: payload.modifiedAt,
      material: sourceMaterial,
    },
    memory: {
      action: memoryResult.action,
      matchedMemoryId: memoryResult.matchedMemoryId,
      item: memoryResult.item,
      contractKey: sourceCase.contractKey,
    },
  };
}

async function saveSourceUploadNotebook(
  userId: string,
  testCaseId: string,
  output: GeneratedSourceNotebook,
) {
  const sourceCase = getCsc148SourceUploadCase(testCaseId);
  if (!sourceCase) throw new Error('未知的 CSC148 queue 文件测试。');
  let file = requireFile(userId);
  const notebookContent = generatedNotebookMarkdown(output);
  const notebookFilename = `${sourceCase.id}-generated-notebook.md`;
  const [notebookMaterial] = await addCourseMaterials(file.course.id, [
    new File([notebookContent], notebookFilename, { type: 'text/markdown' }),
  ]);
  file = writeFile({ ...file, materialIds: [notebookMaterial.id, ...file.materialIds] });
  return {
    testCaseId: sourceCase.id,
    fixtureUserId: sourceCase.fixtureUserId,
    notebook: {
      material: notebookMaterial,
      filename: notebookFilename,
      content: notebookContent,
      output,
    },
  };
}

async function saveSourceUploadCover(
  userId: string,
  testCaseId: string,
  output: GeneratedSourceCover,
) {
  const sourceCase = getCsc148SourceUploadCase(testCaseId);
  if (!sourceCase) throw new Error('未知的 CSC148 queue 文件测试。');
  let file = requireFile(userId);
  const coverFile = await generatedCoverFile(output, sourceCase.id);
  const [coverMaterial] = await addCourseMaterials(file.course.id, [coverFile]);
  file = writeFile({ ...file, materialIds: [coverMaterial.id, ...file.materialIds] });
  return {
    testCaseId: sourceCase.id,
    fixtureUserId: sourceCase.fixtureUserId,
    cover: {
      material: coverMaterial,
      filename: coverFile.name,
      output,
    },
  };
}

async function recordQuestion(userId: string, customQuestion?: string) {
  let file = requireFile(userId);
  const now = Date.now();
  const conversationId = createId('local_conversation');
  const question =
    customQuestion?.trim() || '树递归里我知道要写 base case，但为什么每次递归都必须缩小问题规模？';
  const conversation: LocalConversation = {
    id: conversationId,
    title: '树递归的规模缩小',
    createdAt: now,
    messages: [
      { id: createId('local_message'), role: 'user', content: question, createdAt: now },
      {
        id: createId('local_message'),
        role: 'assistant',
        content: '先用三节点树观察每次调用收到的 subtree，再把这个变化写成终止性不变量。',
        createdAt: now + 1,
      },
    ],
  };
  file = writeFile({
    ...file,
    conversations: [conversation, ...file.conversations],
  });
  updateNotebookWorkingMemory({
    userId: file.user.id,
    stageId: file.notebook.id,
    memory: {
      source: 'chat_turn',
      title: '短期学习状态',
      summary: '学生掌握 base case 的用途，但尚未把规模严格缩小与递归终止联系起来。',
      currentTask: '理解树递归的终止性与 recursive subproblem',
      masteredSignal: '知道递归函数需要 base case。',
      stuckPoint: '不理解 recursive call 为什么必须处理严格更小的 subtree。',
      nextTeachingMove: '先画三节点树的调用序列，再让学生指出每一步规模如何减少。',
      evidence: [
        {
          type: 'student_message',
          label: `conversation:${conversation.id}`,
          text: question.slice(0, 160),
        },
      ],
    },
  });
  // Legacy explanation fixtures keep this single question in overwriteable
  // working memory only. A direct concept question is not durable evidence of
  // a recurring learner pattern.
  return { conversation, memory: null, durableMemoryAction: 'skip' as const };
}

async function recordQuestionWritebackCase(
  userId: string,
  testCaseId: string,
  diagnosisResponse: LocalQuestionDiagnosisResponse,
) {
  const testCase = getCsc148QuestionWritebackCase(testCaseId);
  if (!testCase) throw new Error('未知的提问记忆写回测试。');
  if (
    diagnosisResponse.action !== 'diagnose_question' ||
    diagnosisResponse.caseId !== testCase.id
  ) {
    throw new Error('提问诊断结果与当前测试不匹配。');
  }

  let file = requireFile(userId);
  const now = Date.now();
  const conversationId = createId('local_conversation');
  const studentMessageId = createId('local_message');
  const assistantMessageId = createId('local_message');
  const conversation: LocalConversation = {
    id: conversationId,
    title: testCase.title,
    createdAt: now,
    messages: [
      {
        id: studentMessageId,
        role: 'user',
        content: testCase.userMessage,
        createdAt: now,
      },
      {
        id: assistantMessageId,
        role: 'assistant',
        content: diagnosisResponse.assistantReply,
        createdAt: now + 1,
      },
    ],
  };
  file = writeFile({ ...file, conversations: [conversation, ...file.conversations] });

  const diagnosis = diagnosisResponse.diagnosis;
  const workingResult =
    diagnosis.workingMemoryAction === 'update'
      ? updateNotebookWorkingMemory({
          userId: file.user.id,
          stageId: file.notebook.id,
          memory: {
            source: 'chat_turn',
            title: `短期学习状态：${diagnosis.knowledgePoint}`,
            summary: [
              diagnosis.masteredSignal ? `掌握：${diagnosis.masteredSignal}` : '',
              diagnosis.stuckPoint ? `薄弱：${diagnosis.stuckPoint}` : '',
              diagnosis.cause ? `原因：${diagnosis.cause}` : '',
              `下一步：${diagnosis.nextTeachingMove}`,
            ]
              .filter(Boolean)
              .join('\n'),
            currentTask: diagnosis.knowledgePoint,
            masteredSignal: diagnosis.masteredSignal || undefined,
            stuckPoint: diagnosis.stuckPoint || undefined,
            probableCause: diagnosis.cause || undefined,
            nextTeachingMove: diagnosis.nextTeachingMove,
            evidence: diagnosis.evidenceFromMessage.map((text, index) => ({
              type: 'student_message' as const,
              label: `conversation:${conversation.id};excerpt:${index + 1}`,
              text,
            })),
          },
        })
      : null;

  let durableMemory: NotebookMemoryItem | null = null;
  let durableMemoryChange: 'created' | 'revised' | 'skipped' = 'skipped';
  if (diagnosis.durableMemoryAction === 'create') {
    const result = recordNotebookPrivateMemory({
      userId: file.user.id,
      stageId: file.notebook.id,
      title: `提问诊断：${diagnosis.knowledgePoint}`,
      text: [
        diagnosis.masteredSignal ? `掌握：${diagnosis.masteredSignal}` : '',
        diagnosis.stuckPoint ? `薄弱：${diagnosis.stuckPoint}` : '',
        diagnosis.cause ? `原因：${diagnosis.cause}` : '',
        `下一步：${diagnosis.nextTeachingMove}`,
        `置信度：${diagnosis.confidence}`,
      ]
        .filter(Boolean)
        .join('\n'),
      reason: diagnosis.durableMemoryReason,
      kind: 'knowledge_gap',
      source: 'chat',
      sourceReferences: [
        {
          notebookId: file.notebook.id,
          order: 1,
          title: `conversation:${conversation.id}`,
          why: `message:${studentMessageId};course_source:${testCase.sourceFilename || 'none'}`,
        },
      ],
    });
    durableMemory = result.item;
    durableMemoryChange = result.created ? 'created' : 'skipped';
  } else if (diagnosis.durableMemoryAction === 'revise') {
    const profile = loadStudyMemory(file.user.id, file.notebook.id);
    const existing = profile.privateMemories.find(
      (memory) =>
        memory.title.includes(diagnosis.knowledgePoint) ||
        memory.text.toLowerCase().includes(diagnosis.knowledgePoint.toLowerCase()),
    );
    if (existing) {
      durableMemory = {
        ...existing,
        title: `提问诊断更新：${diagnosis.knowledgePoint}`,
        text: [
          diagnosis.masteredSignal ? `掌握：${diagnosis.masteredSignal}` : '',
          diagnosis.stuckPoint ? `薄弱：${diagnosis.stuckPoint}` : '',
          diagnosis.cause ? `原因：${diagnosis.cause}` : '',
          `下一步：${diagnosis.nextTeachingMove}`,
          `置信度：${diagnosis.confidence}`,
        ]
          .filter(Boolean)
          .join('\n'),
        reason: diagnosis.durableMemoryReason,
        source: 'chat',
        sourceReferences: [
          ...(existing.sourceReferences || []),
          {
            notebookId: file.notebook.id,
            order: (existing.sourceReferences?.length || 0) + 1,
            title: `conversation:${conversation.id}`,
            why: `message:${studentMessageId};course_source:${testCase.sourceFilename || 'none'}`,
          },
        ].slice(-8),
        updatedAt: now,
      };
      saveStudyMemory({
        ...profile,
        privateMemories: profile.privateMemories.map((memory) =>
          memory.id === existing.id ? durableMemory! : memory,
        ),
        lastTouchedAt: now,
      });
      durableMemoryChange = 'revised';
    }
  }

  return {
    testCaseId: testCase.id,
    fixtureUserId: testCase.fixtureUserId,
    conversation,
    diagnosisResponse,
    workingMemory: workingResult?.memory || null,
    durableMemory,
    durableMemoryChange,
  };
}

function seedPreferences(userId: string) {
  let file = requireFile(userId);
  const facts = [
    ['profile', 'display_name', file.user.name],
    [
      'profile',
      'program',
      { school: 'University of Toronto', program: 'Computer Science', year: 2 },
    ],
    ['preference', 'language', 'zh-CN'],
    [
      'preference',
      'explanation_style',
      {
        order: ['visual_intuition', 'small_example', 'formal_definition', 'code'],
        avoid: ['long_abstract_preamble'],
      },
    ],
    ['habit', 'study_session', { preferredMinutes: 35, preferredTime: '20:00', questionCount: 3 }],
  ] as const;
  for (const [namespace, key, valueJson] of facts) {
    file = upsertFactInFile({
      file,
      namespace,
      key,
      valueJson,
      source: 'memory-phase2-local-explicit',
      sourceRef: { trigger: 'explicit_user' },
    });
  }
  return { facts: file.facts };
}

function upsertFact(args: { userId: string; namespace: string; key: string; valueJson: unknown }) {
  const file = upsertFactInFile({
    file: requireFile(args.userId),
    namespace: args.namespace.trim(),
    key: args.key.trim(),
    valueJson: args.valueJson,
    source: 'memory-phase2-local-manual',
    sourceRef: { trigger: 'manual_test' },
  });
  return {
    fact: file.facts.find((fact) => fact.namespace === args.namespace && fact.key === args.key),
  };
}

function upsertCalendar(args: {
  userId: string;
  eventId?: string;
  title?: string;
  startsAt?: string;
  durationMinutes?: number;
}) {
  const eventId = args.eventId?.trim() || 'recursion-review';
  const file = upsertFactInFile({
    file: requireFile(args.userId),
    namespace: 'calendar',
    key: `event:${eventId}`,
    valueJson: {
      id: eventId,
      title: args.title?.trim() || '复习树递归与 Representation Invariants',
      startsAt: args.startsAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      durationMinutes: args.durationMinutes || 35,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      status: 'confirmed',
    },
    source: 'calendar-memory-local',
    sourceRef: { sourceType: 'calendar', sourceId: eventId },
  });
  return {
    fact: file.facts.find(
      (fact) => fact.namespace === 'calendar' && fact.key === `event:${eventId}`,
    ),
  };
}

function deleteMemory(userId: string, layer: string, memoryId: string) {
  let file = requireFile(userId);
  if (layer === 'structured_fact') {
    const fact = file.facts.find((item) => item.id === memoryId);
    if (!fact) return { deleted: false };
    const now = Date.now();
    file = writeFile({
      ...file,
      facts: file.facts.filter((item) => item.id !== memoryId),
      factEvents: [
        {
          id: createId('local_fact_event'),
          factId: fact.id,
          namespace: fact.namespace,
          key: fact.key,
          eventType: 'deleted' as const,
          oldValueJson: fact.valueJson,
          newValueJson: null,
          createdAt: now,
        },
        ...file.factEvents,
      ].slice(0, 200),
    });
    return { deleted: true, fact };
  }
  const profile = loadStudyMemory(file.user.id, file.notebook.id);
  if (memoryId === `working-memory:${file.notebook.id}`) {
    saveStudyMemory({ ...profile, workingMemory: undefined, lastTouchedAt: Date.now() });
    return { deleted: true, memoryId };
  }
  const beforeCount = profile.publicMemories.length + profile.privateMemories.length;
  const publicMemories = profile.publicMemories.filter((item) => item.id !== memoryId);
  const privateMemories = profile.privateMemories.filter((item) => item.id !== memoryId);
  saveStudyMemory({
    ...profile,
    lastTouchedAt: Date.now(),
    publicMemories,
    privateMemories,
  });
  return {
    deleted: publicMemories.length + privateMemories.length < beforeCount,
    memoryId,
  };
}

async function deleteSource(userId: string, sourceType: string, sourceId: string) {
  let file = requireFile(userId);
  if (sourceType === 'problem') {
    const problem = file.problems.find((item) => item.id === sourceId);
    if (problem) {
      clearQuestionProgress(file.notebook.id, file.user.id, problem.sceneId, problem.id);
    }
    file = writeFile({
      ...file,
      problems: file.problems.filter((item) => item.id !== sourceId),
      attempts: file.attempts.filter((item) => item.problemId !== sourceId),
    });
  } else if (sourceType === 'conversation') {
    file = writeFile({
      ...file,
      conversations: file.conversations.filter((item) => item.id !== sourceId),
    });
  } else if (sourceType === 'uploaded_material') {
    await deleteCourseMaterial(sourceId);
    file = writeFile({
      ...file,
      materialIds: file.materialIds.filter((item) => item !== sourceId),
    });
  }

  const profile = loadStudyMemory(file.user.id, file.notebook.id);
  const workingMatches =
    profile.workingMemory?.recentAttempt?.problemId === sourceId ||
    JSON.stringify(profile.workingMemory?.evidence || []).includes(sourceId);
  const publicMemories = profile.publicMemories.filter(
    (item) => !memoryReferenceContains(item, sourceId),
  );
  const privateMemories = profile.privateMemories.filter(
    (item) => !memoryReferenceContains(item, sourceId),
  );
  const deletedMemories =
    profile.publicMemories.length +
    profile.privateMemories.length -
    publicMemories.length -
    privateMemories.length +
    (workingMatches ? 1 : 0);
  saveStudyMemory({
    ...profile,
    workingMemory: workingMatches ? undefined : profile.workingMemory,
    publicMemories,
    privateMemories,
    lastTouchedAt: Date.now(),
  });
  return { sourceType, sourceId, deletedMemories };
}

function scenarioRunUserId(scenarioId: string, fixture: LocalMemoryTestUserFixture) {
  return `memory-test-run-${fixture.learnerProfile.levelId}-${stableSuffix(scenarioId)}`;
}

export async function disposeLocalMemoryTestScenarioRun(userId: string) {
  if (!readFile(userId)) return;
  await resetLocalMemoryTestSandbox(userId);
}

export async function prepareLocalMemoryTestScenarioRun(args: {
  scenarioId: string;
  fixtureUserId: string;
}): Promise<LocalMemoryTestSnapshot> {
  const fixture = LOCAL_MEMORY_TEST_USER_FIXTURES.find(
    (item) => item.userId === args.fixtureUserId,
  );
  if (!fixture) throw new Error('未知的四水平模拟用户。');

  const runUserId = scenarioRunUserId(args.scenarioId, fixture);
  await disposeLocalMemoryTestScenarioRun(runUserId);
  await seedLocalMemoryTestUserFixture(fixture, runUserId);

  if (args.scenarioId === 'memory-layered-query') {
    await recordProblemAttempts(runUserId);
    upsertCalendar({ userId: runUserId });
  } else if (args.scenarioId === 'memory-source-cascade-delete') {
    await recordProblemAttempts(runUserId);
    await recordQuestion(runUserId);
    await recordSourceUpload(runUserId);
  } else if (args.scenarioId === 'memory-ai-question-generation') {
    await recordProblemAttempts(runUserId);
  } else if (args.scenarioId === 'memory-ai-explanation') {
    await recordQuestion(runUserId);
  } else if (args.scenarioId === 'memory-ai-review-plan') {
    await recordProblemAttempts(runUserId);
  } else if (args.scenarioId === 'memory-ai-next-action') {
    await recordProblemAttempts(runUserId);
    upsertCalendar({ userId: runUserId });
  }

  return getLocalMemoryTestSnapshot(runUserId);
}

function countDelta(
  before: LocalMemoryTestSnapshot['counts'],
  after: LocalMemoryTestSnapshot['counts'],
) {
  return Object.fromEntries(
    (Object.keys(before) as Array<keyof typeof before>).map((key) => [
      key,
      after[key] - before[key],
    ]),
  ) as LocalMemoryMutationResponse['delta'];
}

export async function runLocalMemoryTestAction(input: {
  action: string;
  userId: string;
  [key: string]: unknown;
}): Promise<LocalMemoryMutationResponse> {
  const userId = assertTestUserId(input.userId);
  const before = await getLocalMemoryTestSnapshot(userId);
  let result: unknown;
  if (input.action === 'record_problem_attempts') {
    result =
      typeof input.testCaseId === 'string'
        ? await recordProblemWritebackCase(
            userId,
            input.testCaseId,
            typeof input.modelString === 'string' ? input.modelString : undefined,
          )
        : await recordProblemAttempts(userId);
  } else if (input.action === 'record_source_upload_memory_case') {
    result = await recordSourceUploadMemoryCase(userId, String(input.testCaseId || ''));
  } else if (input.action === 'save_source_upload_notebook') {
    const notebook = input.generatedNotebook as GeneratedSourceNotebook | undefined;
    if (notebook?.kind !== 'notebook') throw new Error('缺少第一阶段结构化笔记本结果。');
    result = await saveSourceUploadNotebook(userId, String(input.testCaseId || ''), notebook);
  } else if (input.action === 'save_source_upload_cover') {
    const cover = input.generatedCover as GeneratedSourceCover | undefined;
    if (cover?.kind !== 'image') throw new Error('缺少第一阶段正式封面图结果。');
    result = await saveSourceUploadCover(userId, String(input.testCaseId || ''), cover);
  } else if (input.action === 'record_source_upload') {
    result = await recordSourceUpload(
      userId,
      typeof input.sourceTitle === 'string' ? input.sourceTitle : undefined,
      typeof input.text === 'string' ? input.text : undefined,
    );
  } else if (input.action === 'record_question') {
    result = await recordQuestion(
      userId,
      typeof input.question === 'string' ? input.question : undefined,
    );
  } else if (input.action === 'record_question_case') {
    if (!input.diagnosisResponse || typeof input.diagnosisResponse !== 'object') {
      throw new Error('缺少模型生成的提问诊断结果。');
    }
    result = await recordQuestionWritebackCase(
      userId,
      String(input.testCaseId || ''),
      input.diagnosisResponse as LocalQuestionDiagnosisResponse,
    );
  } else if (input.action === 'seed_preferences') {
    result = seedPreferences(userId);
  } else if (input.action === 'upsert_fact') {
    result = upsertFact({
      userId,
      namespace: String(input.namespace || ''),
      key: String(input.key || ''),
      valueJson: input.valueJson,
    });
  } else if (input.action === 'upsert_calendar') {
    result = upsertCalendar({
      userId,
      eventId: typeof input.eventId === 'string' ? input.eventId : undefined,
      title: typeof input.title === 'string' ? input.title : undefined,
      startsAt: typeof input.startsAt === 'string' ? input.startsAt : undefined,
      durationMinutes:
        typeof input.durationMinutes === 'number' ? input.durationMinutes : undefined,
    });
  } else if (input.action === 'upsert_calendar_roundtrip') {
    const eventId = typeof input.eventId === 'string' ? input.eventId : 'recursion-review';
    const created = upsertCalendar({
      userId,
      eventId,
      title: '第一次安排：树递归复习',
      startsAt: '2026-07-15T12:00:00.000Z',
      durationMinutes: 20,
    });
    const updated = upsertCalendar({
      userId,
      eventId,
      title: typeof input.title === 'string' ? input.title : undefined,
      startsAt: typeof input.startsAt === 'string' ? input.startsAt : undefined,
      durationMinutes:
        typeof input.durationMinutes === 'number' ? input.durationMinutes : undefined,
    });
    result = { created, updated };
  } else if (input.action === 'delete_memory') {
    result = deleteMemory(userId, String(input.layer || ''), String(input.memoryId || ''));
  } else if (input.action === 'delete_source') {
    result = await deleteSource(
      userId,
      String(input.sourceType || ''),
      String(input.sourceId || ''),
    );
  } else {
    throw new Error(`未知本地测试操作：${input.action}`);
  }
  const after = await getLocalMemoryTestSnapshot(userId);
  return {
    action: input.action,
    result,
    delta: countDelta(before.counts, after.counts),
    before,
    after,
    snapshot: after,
  };
}

function queryTokens(query: string) {
  const lower = query.toLowerCase();
  const latin = lower.match(/[a-z0-9_:-]{2,}/g) || [];
  const cjkRuns = lower.match(/[\u3400-\u9fff]{2,}/g) || [];
  const cjkBigrams = cjkRuns.flatMap((run) =>
    Array.from({ length: Math.max(0, run.length - 1) }, (_, index) => run.slice(index, index + 2)),
  );
  return Array.from(new Set([...latin, ...cjkBigrams])).slice(0, 40);
}

function matchScore(value: unknown, tokens: string[]) {
  const text = JSON.stringify(value).toLowerCase();
  return tokens.reduce((score, token) => score + (text.includes(token) ? 1 : 0), 0);
}

export async function queryLocalMemoryTest(userId: string, query: string) {
  const snapshot = await getLocalMemoryTestSnapshot(userId);
  const tokens = queryTokens(query);
  const facts = snapshot.facts
    .map((fact) => ({ fact, score: matchScore(fact, tokens) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
  const memories = snapshot.studyMemories
    .map((memory) => ({ memory, score: matchScore(memory, tokens) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
  return {
    storage: snapshot.storage,
    query,
    tokens,
    readPlan: [
      '1. 精确当前值：本地 facts（资料、偏好、习惯、日历）',
      '2. 当前学习状态：NotebookWorkingMemory',
      '3. 本地公共/私有 StudyMemory',
      '4. 本地关键词召回；此测试不访问服务端向量库或数据库',
    ],
    counts: {
      exactFacts: facts.length,
      workingMemory: snapshot.workingMemory ? 1 : 0,
      matchedMemories: memories.length,
    },
    facts,
    workingMemory: snapshot.workingMemory,
    memories,
  };
}

export async function buildLocalMemoryEvidence(userId: string): Promise<{
  instruction: string;
  evidence: LocalMemoryEvidence[];
  snapshot: LocalMemoryTestSnapshot;
}> {
  const snapshot = await getLocalMemoryTestSnapshot(userId);
  const evidence: LocalMemoryEvidence[] = [
    {
      id: `local-user:${snapshot.user.id}`,
      layer: 'profile',
      title: '本地模拟用户',
      content: JSON.stringify({
        user: snapshot.user,
        course: snapshot.course,
        notebook: snapshot.notebook,
      }),
    },
    ...snapshot.facts.map((fact) => ({
      id: fact.id,
      layer: 'exact_fact' as const,
      title: `${fact.namespace}:${fact.key}`,
      content: JSON.stringify(fact.valueJson),
    })),
    ...snapshot.studyMemories.map((memory) => ({
      id: memory.id,
      layer:
        memory.kind === 'working_state'
          ? ('working_memory' as const)
          : memory.scope === 'public'
            ? ('public_memory' as const)
            : ('private_memory' as const),
      title: memory.title,
      content: memory.text,
    })),
  ];
  return {
    instruction: [
      '以下证据全部来自浏览器本地模拟用户。',
      '精确事实优先于文本记忆；当前工作记忆优先于较旧的公共/私有记忆。',
      '只能引用下列真实 evidence id，不得编造。',
    ].join('\n'),
    evidence,
    snapshot,
  };
}
