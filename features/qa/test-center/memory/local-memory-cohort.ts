import { type NotebookMemoryItem, saveStudyMemory } from '@/lib/learning/study-memory';
import { addCourseMaterials } from '@/lib/utils/course-material-storage';
import { setQuestionProgress } from '@/lib/utils/quiz-question-progress';
import { CSC148_SOURCE_UPLOAD_CASES } from '@/features/qa/test-center/memory/csc148-source-upload-cases';
import {
  type LocalMemoryTestFile,
  type LocalProblem,
  type LocalAttempt,
  stableSuffix,
  TEST_SCENE_ID,
  type LocalConversation,
  readFile,
  writeFile,
  emptyFile,
  upsertFactInFile,
  type LocalMemoryTestSnapshot,
  resetLocalMemoryTestSandbox,
  getLocalMemoryTestSnapshot,
} from './local-memory-sandbox';
import {
  type LocalMemoryTestUserFixture,
  HISTORY_CONCEPTS,
  LOCAL_PROBLEM_WRITEBACK_CASES,
  LOCAL_MEMORY_TEST_USER_FIXTURES,
} from './local-memory-test-fixtures';

const COHORT_SEED_VERSION = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

function spreadHistoricalTime(now: number, ageDays: number, index: number, count: number) {
  if (count <= 1) return now - Math.min(ageDays, 1) * DAY_MS;
  const fraction = (count - index) / count;
  return now - Math.max(1, Math.round(ageDays * fraction)) * DAY_MS;
}

function buildFixtureHistory(args: {
  fixture: LocalMemoryTestUserFixture;
  file: LocalMemoryTestFile;
  now: number;
}) {
  const { fixture, now } = args;
  const usage = fixture.usageProfile;
  const targetPassed = Math.round(
    (usage.attemptCount * fixture.learnerProfile.masteryPercent) / 100,
  );
  const remaining = usage.attemptCount - targetPassed;
  const targetPartial = Math.round(remaining * 0.55);
  const problems: LocalProblem[] = [];
  const attempts: LocalAttempt[] = [];
  let globalAttemptIndex = 0;

  for (let problemIndex = 0; problemIndex < usage.problemCount; problemIndex += 1) {
    const concept = HISTORY_CONCEPTS[problemIndex % HISTORY_CONCEPTS.length];
    const title = `${concept.label} · 练习 ${problemIndex + 1}`;
    const matchingWritebackCase = LOCAL_PROBLEM_WRITEBACK_CASES.find(
      (testCase) =>
        testCase.fixtureUserId === fixture.userId &&
        testCase.sourceMode === 'existing_problem' &&
        testCase.problemTitle === title,
    );
    const createdAt = spreadHistoricalTime(
      now,
      usage.accountAgeDays,
      problemIndex,
      usage.problemCount,
    );
    const problem: LocalProblem = {
      id: `fixture_problem_${stableSuffix(args.file.user.id)}_${problemIndex + 1}`,
      title,
      prompt:
        matchingWritebackCase?.questionPrompt ||
        `请完成「${concept.label}」练习 ${problemIndex + 1}，写出答案并说明关键边界。`,
      questionType: matchingWritebackCase?.questionType || 'short_answer',
      sceneId: `${TEST_SCENE_ID}-${concept.id}`,
      concept: concept.label,
      difficulty:
        problemIndex / Math.max(usage.problemCount, 1) > 0.72
          ? 'advanced'
          : problemIndex / Math.max(usage.problemCount, 1) > 0.3
            ? 'core'
            : 'intro',
      createdAt,
    };
    problems.push(problem);

    const baseAttemptCount = Math.floor(usage.attemptCount / usage.problemCount);
    const attemptsForProblem =
      baseAttemptCount + (problemIndex < usage.attemptCount % usage.problemCount ? 1 : 0);
    for (let attemptIndex = 0; attemptIndex < attemptsForProblem; attemptIndex += 1) {
      const poolIndex = (globalAttemptIndex * 37) % usage.attemptCount;
      const status: LocalAttempt['status'] =
        poolIndex < targetPassed
          ? 'passed'
          : poolIndex < targetPassed + targetPartial
            ? 'partial'
            : 'failed';
      const feedback =
        status === 'passed'
          ? `${concept.mastered}；本次作答证据通过。`
          : status === 'partial'
            ? `${concept.gap}；已经完成主要步骤，但边界仍需补全。`
            : `${concept.gap}；下一次建议：${concept.next}。`;
      attempts.push({
        id: `fixture_attempt_${stableSuffix(args.file.user.id)}_${globalAttemptIndex + 1}`,
        problemId: problem.id,
        status,
        score: status === 'passed' ? 2 : status === 'partial' ? 1 : 0,
        feedback,
        answerPreview:
          status === 'passed'
            ? `已给出 ${concept.label} 的完整推理和边界检查。`
            : `尝试了 ${concept.label}，但仍有步骤需要修正。`,
        createdAt: createdAt + (attemptIndex + 1) * 45 * 60 * 1000,
      });
      globalAttemptIndex += 1;
    }
  }

  const conversations: LocalConversation[] = Array.from(
    { length: usage.conversationCount },
    (_, conversationIndex) => {
      const concept = HISTORY_CONCEPTS[conversationIndex % HISTORY_CONCEPTS.length];
      const createdAt = spreadHistoricalTime(
        now,
        usage.accountAgeDays,
        conversationIndex,
        usage.conversationCount,
      );
      const id = `fixture_chat_${stableSuffix(args.file.user.id)}_${conversationIndex + 1}`;
      return {
        id,
        title: `${concept.label}答疑 ${conversationIndex + 1}`,
        createdAt,
        messages: [
          {
            id: `${id}_message_1`,
            role: 'user' as const,
            content: `我在${concept.label}这里为什么总是出错？请结合我刚才的作答解释。`,
            createdAt,
          },
          {
            id: `${id}_message_2`,
            role: 'assistant' as const,
            content: `从近期证据看，当前主要问题是：${concept.gap}。`,
            createdAt: createdAt + 60_000,
          },
          {
            id: `${id}_message_3`,
            role: 'user' as const,
            content: `我理解的是“${concept.mastered}”，还缺哪一步？`,
            createdAt: createdAt + 120_000,
          },
          {
            id: `${id}_message_4`,
            role: 'assistant' as const,
            content: `下一步先做这个动作：${concept.next}。`,
            createdAt: createdAt + 180_000,
          },
        ],
      };
    },
  );

  return { problems, attempts, conversations };
}

export async function seedLocalMemoryTestUserFixture(
  fixture: LocalMemoryTestUserFixture,
  targetUserId = fixture.userId,
) {
  let file = readFile(targetUserId);
  if (!file) {
    file = writeFile(emptyFile(targetUserId, fixture.name));
  }

  const seededVersion = file.facts.find(
    (fact) => fact.namespace === 'test_fixture' && fact.key === 'cohort_seed_version',
  )?.valueJson;
  if (seededVersion === COHORT_SEED_VERSION) return;

  const now = Date.now();
  const history = buildFixtureHistory({ fixture, file, now });

  file = writeFile({
    ...file,
    user: { ...file.user, name: fixture.name },
    problems: history.problems,
    attempts: history.attempts,
    conversations: history.conversations,
  });
  file = upsertFactInFile({
    file,
    namespace: 'profile',
    key: 'learner_level',
    valueJson: fixture.learnerProfile,
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });
  file = upsertFactInFile({
    file,
    namespace: 'preference',
    key: 'explanation_style',
    valueJson: fixture.explanationPreference,
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });
  file = upsertFactInFile({
    file,
    namespace: 'habit',
    key: 'study_session',
    valueJson: fixture.studyHabit,
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });
  file = upsertFactInFile({
    file,
    namespace: 'profile',
    key: 'student_context',
    valueJson: {
      program: 'University of Toronto Computer Science',
      currentCourse: 'CSC148',
      timezone: 'Asia/Shanghai',
      preferredLanguage: fixture.explanationPreference.language,
    },
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });
  file = upsertFactInFile({
    file,
    namespace: 'usage',
    key: 'activity_summary',
    valueJson: {
      ...fixture.usageProfile,
      messageCount: history.conversations.reduce(
        (sum, conversation) => sum + conversation.messages.length,
        0,
      ),
      passedAttempts: history.attempts.filter((attempt) => attempt.status === 'passed').length,
      lastActiveAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    },
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });
  file = upsertFactInFile({
    file,
    namespace: 'goal',
    key: 'current_learning_goal',
    valueJson: {
      course: 'CSC148',
      target: fixture.learnerProfile.nextTeachingMove,
      weeklyMinutes: fixture.studyHabit.preferredMinutes * 4,
    },
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });

  for (
    let calendarIndex = 0;
    calendarIndex < fixture.usageProfile.calendarEventCount;
    calendarIndex += 1
  ) {
    const startAt = now + (calendarIndex + 1) * DAY_MS;
    file = upsertFactInFile({
      file,
      namespace: 'calendar',
      key: `event:fixture-${calendarIndex + 1}`,
      valueJson: {
        id: `fixture-calendar-${calendarIndex + 1}`,
        title:
          calendarIndex % 3 === 0
            ? '错题复习'
            : calendarIndex % 3 === 1
              ? 'CSC148 小测准备'
              : '递归专项练习',
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(startAt + fixture.studyHabit.preferredMinutes * 60_000).toISOString(),
        status: calendarIndex % 5 === 4 ? 'completed' : 'planned',
      },
      source: 'local_test_fixture',
      sourceRef: { fixtureUserId: fixture.userId, targetUserId },
    });
  }

  for (const problem of history.problems) {
    const latestAttempt = history.attempts
      .filter((attempt) => attempt.problemId === problem.id)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!latestAttempt) continue;
    setQuestionProgress(file.notebook.id, file.user.id, problem.sceneId, problem.id, {
      status: latestAttempt.status === 'passed' ? 'correct' : 'incorrect',
      updatedAt: latestAttempt.createdAt,
      userAnswer: latestAttempt.answerPreview || '',
      result: {
        questionId: problem.id,
        correct: latestAttempt.status === 'passed',
        status: latestAttempt.status === 'passed' ? 'correct' : 'incorrect',
        earned: latestAttempt.score,
        aiComment: latestAttempt.feedback,
      },
    });
  }

  const materialFiles = Array.from(
    { length: fixture.usageProfile.materialCount },
    (_, materialIndex) => {
      const concept = HISTORY_CONCEPTS[materialIndex % HISTORY_CONCEPTS.length];
      return new File(
        [
          [
            `# CSC148 ${concept.label} 学习资料 ${materialIndex + 1}`,
            '',
            `课程要求：${concept.mastered}。`,
            `常见失败：${concept.gap}。`,
            `建议检查：${concept.next}。`,
          ].join('\n'),
        ],
        `CSC148-${concept.id}-${materialIndex + 1}.md`,
        { type: 'text/markdown' },
      );
    },
  );
  const materials = materialFiles.length
    ? await addCourseMaterials(file.course.id, materialFiles)
    : [];
  file = writeFile({
    ...file,
    materialIds: materials.map((material) => material.id),
  });
  const notebookId = file.notebook.id;

  const privateMemories: NotebookMemoryItem[] = Array.from(
    { length: fixture.usageProfile.durablePrivateMemoryCount },
    (_, memoryIndex) => {
      const concept = HISTORY_CONCEPTS[memoryIndex % HISTORY_CONCEPTS.length];
      const problem = history.problems[memoryIndex % history.problems.length];
      const conversation =
        history.conversations[memoryIndex % Math.max(history.conversations.length, 1)];
      const fromChat = memoryIndex % 3 === 0 && Boolean(conversation);
      const phase = Math.floor(memoryIndex / HISTORY_CONCEPTS.length) + 1;
      const isMastery = (memoryIndex * 23) % 100 < fixture.learnerProfile.masteryPercent;
      const createdAt = spreadHistoricalTime(
        now,
        fixture.usageProfile.accountAgeDays,
        memoryIndex,
        fixture.usageProfile.durablePrivateMemoryCount,
      );
      return {
        id: `private_fixture_${stableSuffix(targetUserId)}_${memoryIndex + 1}`,
        scope: 'private' as const,
        kind: isMastery
          ? ('reflection' as const)
          : memoryIndex % 2
            ? ('mistake' as const)
            : ('knowledge_gap' as const),
        status:
          memoryIndex < Math.floor(fixture.usageProfile.durablePrivateMemoryCount * 0.12)
            ? ('archived' as const)
            : ('active' as const),
        source: fromChat ? ('chat' as const) : ('quiz' as const),
        stageId: notebookId,
        title: `${isMastery ? '掌握证据' : '稳定薄弱点'}：${concept.label} · 阶段 ${phase}`,
        text: isMastery
          ? `综合近期题目与对话，${concept.mastered}。这不是单次作答转存，而是跨多次证据形成的稳定结论。`
          : `多次作答与追问共同显示：${concept.gap}。下一教学动作：${concept.next}。`,
        reason: `由该用户的第 ${memoryIndex + 1} 组本地题目、作答或对话证据提炼。`,
        sourceReferences: [
          {
            notebookId,
            order: memoryIndex + 1,
            title: fromChat
              ? `对话：${conversation?.title || '学习答疑'} (${conversation?.id || 'unknown'})`
              : `题目：${problem?.title || '练习记录'} (${problem?.id || 'unknown'})`,
            why: isMastery ? concept.mastered : concept.gap,
          },
        ],
        createdAt,
        updatedAt: createdAt,
      };
    },
  );

  const materialPublicMemories: NotebookMemoryItem[] = materials
    .slice(0, 3)
    .map((material, index) => {
      const concept = HISTORY_CONCEPTS[index % HISTORY_CONCEPTS.length];
      return {
        id: `public_fixture_${stableSuffix(targetUserId)}_${index + 1}`,
        scope: 'public' as const,
        kind: 'manual' as const,
        status: 'active' as const,
        source: 'notebook_generation' as const,
        stageId: notebookId,
        title: `课程资料规则：${concept.label}`,
        text: `来自上传资料的课程本地要求：${concept.mastered}；作答时需检查“${concept.next}”。原始全文保留在资料库，不复制进记忆。`,
        reason: '只提升会改变后续回答方式的课程约束，原资料仍是权威来源。',
        sourceReferences: [
          {
            notebookId,
            order: index + 1,
            title: `资料：${material.name} (${material.id})`,
            why: '该段是课程本地作答约束。',
          },
        ],
        createdAt: material.createdAt,
        updatedAt: material.updatedAt,
      };
    });
  const knownContractKeys =
    fixture.learnerProfile.levelId === 'advanced'
      ? ['csc148-class-design-recipe']
      : fixture.learnerProfile.levelId === 'intermediate'
        ? ['csc148-testing-evidence-standard']
        : [];
  const knownCourseContractMemories: NotebookMemoryItem[] = knownContractKeys.flatMap(
    (contractKey, index) => {
      const sourceCase = CSC148_SOURCE_UPLOAD_CASES.find(
        (item) => item.contractKey === contractKey,
      );
      if (!sourceCase) return [];
      const createdAt = now - (index + 4) * DAY_MS;
      return [
        {
          id: `public_contract_${stableSuffix(targetUserId)}_${index + 1}`,
          scope: 'public' as const,
          kind: 'manual' as const,
          status: 'active' as const,
          source: 'notebook_generation' as const,
          stageId: notebookId,
          title: sourceCase.memoryTitle,
          text: sourceCase.memoryRules.join('\n'),
          reason: '该模拟人物此前使用过相同的 CSC148 课程答题契约。',
          sourceReferences: [
            {
              notebookId,
              order: 1,
              title: '历史课程笔记本',
              why: `contractKey:${sourceCase.contractKey}`,
            },
          ],
          createdAt,
          updatedAt: createdAt,
        },
      ];
    },
  );
  const publicMemories = [...knownCourseContractMemories, ...materialPublicMemories];

  const recentAttempt = [...history.attempts].sort((a, b) => b.createdAt - a.createdAt)[0];
  const recentProblem = recentAttempt
    ? history.problems.find((problem) => problem.id === recentAttempt.problemId)
    : null;
  const nonPassingProblems = history.problems.filter((problem) => {
    const latest = history.attempts
      .filter((attempt) => attempt.problemId === problem.id)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    return latest && latest.status !== 'passed';
  });

  saveStudyMemory({
    userId: file.user.id,
    stageId: file.notebook.id,
    quizAttempts: history.attempts.length,
    quizCorrect: history.attempts.filter((attempt) => attempt.status === 'passed').length,
    reviewCount: fixture.usageProfile.reviewCount,
    lastTouchedAt: now,
    lastStuckPoint: fixture.learnerProfile.weaknesses[0],
    workingMemory: {
      source: recentAttempt ? 'problem_attempt' : 'manual',
      title: `${fixture.learnerProfile.levelLabel}当前学习状态`,
      summary: fixture.learnerProfile.summary,
      currentTask: recentProblem?.title || 'CSC148 树递归与 Representation Invariants',
      masteredSignal: fixture.learnerProfile.mastered.join('；'),
      stuckPoint: fixture.learnerProfile.weaknesses.join('；'),
      nextTeachingMove: fixture.learnerProfile.nextTeachingMove,
      recentAttempt:
        recentAttempt && recentProblem
          ? {
              problemId: recentProblem.id,
              problemTitle: recentProblem.title,
              status: recentAttempt.status,
              score: recentAttempt.score,
              feedback: recentAttempt.feedback,
            }
          : undefined,
      evidence: recentAttempt
        ? [
            {
              type: 'problem_attempt',
              label: `最近作答 ${recentAttempt.id}`,
              text: recentAttempt.feedback,
            },
          ]
        : [],
      updatedAt: now,
    },
    weakPoints: nonPassingProblems.slice(0, 10).map((problem, index) => ({
      id: `${problem.sceneId}:${problem.id}`,
      sceneId: problem.sceneId,
      questionId: problem.id,
      title: problem.title,
      reason:
        HISTORY_CONCEPTS.find((concept) => concept.label === problem.concept)?.gap ||
        '需要继续复习。',
      status: index < Math.min(fixture.usageProfile.reviewCount, 3) ? 'reviewed' : 'open',
      createdAt: problem.createdAt,
      reviewedAt:
        index < Math.min(fixture.usageProfile.reviewCount, 3)
          ? problem.createdAt + DAY_MS
          : undefined,
    })),
    rememberedQuestions: history.conversations.slice(0, 12).map((conversation) => ({
      id: `remembered_${conversation.id}`,
      text:
        conversation.messages.find((message) => message.role === 'user')?.content ||
        conversation.title,
      createdAt: conversation.createdAt,
    })),
    publicMemories,
    privateMemories,
  });

  file = upsertFactInFile({
    file,
    namespace: 'test_fixture',
    key: 'cohort_seed_version',
    valueJson: COHORT_SEED_VERSION,
    source: 'local_test_fixture',
    sourceRef: { fixtureUserId: fixture.userId, targetUserId },
  });
}

export async function ensureLocalMemoryTestUserCohort(): Promise<LocalMemoryTestSnapshot[]> {
  for (const fixture of LOCAL_MEMORY_TEST_USER_FIXTURES) {
    const existing = readFile(fixture.userId);
    const existingVersion = existing?.facts.find(
      (fact) => fact.namespace === 'test_fixture' && fact.key === 'cohort_seed_version',
    )?.valueJson;
    if (existing && existingVersion !== COHORT_SEED_VERSION) {
      await resetLocalMemoryTestSandbox(fixture.userId);
    }
    await seedLocalMemoryTestUserFixture(fixture);
  }
  return Promise.all(
    LOCAL_MEMORY_TEST_USER_FIXTURES.map((fixture) => getLocalMemoryTestSnapshot(fixture.userId)),
  );
}
