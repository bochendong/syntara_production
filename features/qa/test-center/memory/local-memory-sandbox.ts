import {
  type NotebookWorkingMemory,
  type NotebookMemoryItem,
  type StudyMemoryProfile,
  loadStudyMemory,
  clearStudyMemory,
} from '@/lib/learning/study-memory';
import {
  type CourseMaterialListItem,
  listCourseMaterials,
  deleteCourseMaterial,
} from '@/lib/utils/course-material-storage';
import { clearQuestionProgress } from '@/lib/utils/quiz-question-progress';
import type { QuizQuestion } from '@/lib/types/stage';
import { MEMORY_TEST_RESULT_STORAGE_CONTRACT } from '@/features/qa/test-center/memory/result-storage-contract';

const STORAGE_PREFIX = MEMORY_TEST_RESULT_STORAGE_CONTRACT.localSandbox.storagePrefix;

const DEFAULT_USER_NAME = '第二阶段本地记忆模拟用户';

export const TEST_SCENE_ID = 'memory-local-recursion-scene';

export type LocalMemoryTestFact = {
  id: string;
  namespace: string;
  key: string;
  valueJson: unknown;
  source: string;
  sourceRef: unknown;
  validFrom: number;
  updatedAt: number;
};

export type LocalMemoryFactEvent = {
  id: string;
  factId: string | null;
  namespace: string;
  key: string;
  eventType: 'created' | 'superseded' | 'deleted';
  oldValueJson: unknown;
  newValueJson: unknown;
  createdAt: number;
};

export type LocalProblem = {
  id: string;
  title: string;
  prompt: string;
  questionType: QuizQuestion['type'];
  sceneId: string;
  concept: string;
  difficulty: 'intro' | 'core' | 'advanced';
  createdAt: number;
};

export type LocalAttempt = {
  id: string;
  problemId: string;
  status: 'ungraded' | 'failed' | 'partial' | 'passed';
  score: number;
  maxScore?: number;
  feedback: string;
  answerPreview?: string;
  selectedOptionIds?: string[];
  submissionContext?: string;
  gradingSource?: 'platform_objective' | 'platform_ai' | 'not_graded';
  gradingReliable?: boolean;
  createdAt: number;
};

export type LocalConversation = {
  id: string;
  title: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt: number;
  }>;
  createdAt: number;
};

export type LocalMemoryTestFile = {
  version: 1;
  user: { id: string; name: string; email: string };
  course: { id: string; name: string; courseCode: string };
  notebook: { id: string; name: string };
  facts: LocalMemoryTestFact[];
  factEvents: LocalMemoryFactEvent[];
  problems: LocalProblem[];
  attempts: LocalAttempt[];
  conversations: LocalConversation[];
  materialIds: string[];
  createdAt: number;
  updatedAt: number;
};

export type LocalMemoryTestSnapshot = {
  storage: 'browser-local';
  storageDetails: {
    studyMemory: 'localStorage';
    factsAndSources: 'localStorage';
    uploadedMaterials: 'IndexedDB';
  };
  user: LocalMemoryTestFile['user'];
  course: LocalMemoryTestFile['course'];
  notebook: LocalMemoryTestFile['notebook'];
  counts: {
    studyMemories: number;
    activeFacts: number;
    factEvents: number;
    materials: number;
    problems: number;
    attempts: number;
    conversations: number;
    calendarEvents: number;
  };
  studyMemories: Array<{
    id: string;
    title: string;
    text: string;
    kind: string;
    source: string;
    scope: string;
    status: string;
    sourceReferences: unknown;
    updatedAt: number;
  }>;
  workingMemory: NotebookWorkingMemory | null;
  facts: LocalMemoryTestFact[];
  factEvents: LocalMemoryFactEvent[];
  sources: {
    problems: Array<{
      id: string;
      title: string;
      prompt: string;
      questionType: LocalProblem['questionType'];
      concept: string;
      difficulty: LocalProblem['difficulty'];
      attemptCount: number;
      latestStatus: LocalAttempt['status'] | null;
      latestScore: number | null;
      createdAt: number;
    }>;
    attempts: Array<{
      id: string;
      problemId: string;
      problemTitle: string;
      status: LocalAttempt['status'];
      score: number;
      maxScore: number | null;
      answerPreview: string | null;
      selectedOptionIds: string[];
      submissionContext: string | null;
      gradingSource: LocalAttempt['gradingSource'];
      gradingReliable: boolean;
      feedback: string;
      createdAt: number;
    }>;
    conversations: Array<{
      id: string;
      title: string;
      messageCount: number;
      lastUserMessage: string | null;
      createdAt: number;
    }>;
    materials: CourseMaterialListItem[];
  };
};

export type LocalMemoryMutationResponse = {
  action: string;
  result?: unknown;
  delta: Record<keyof LocalMemoryTestSnapshot['counts'], number>;
  before: LocalMemoryTestSnapshot;
  after: LocalMemoryTestSnapshot;
  snapshot: LocalMemoryTestSnapshot;
};

export type LocalMemoryEvidence = {
  id: string;
  layer: 'profile' | 'exact_fact' | 'working_memory' | 'public_memory' | 'private_memory';
  title: string;
  content: string;
};

function storageAvailable() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function assertTestUserId(value: string) {
  const userId = value.trim();
  if (!/^memory-test-[a-z0-9_-]{1,80}$/i.test(userId)) {
    throw new Error('模拟用户 ID 必须以 memory-test- 开头，并且只能包含字母、数字、_ 或 -。');
  }
  return userId;
}

export function stableSuffix(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function storageKey(userId: string) {
  return `${STORAGE_PREFIX}:${assertTestUserId(userId)}`;
}

export function createId(prefix: string) {
  const suffix =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replaceAll('-', '').slice(0, 18)
      : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${suffix}`;
}

export function emptyFile(userId: string, name = DEFAULT_USER_NAME): LocalMemoryTestFile {
  const suffix = stableSuffix(userId);
  const now = Date.now();
  return {
    version: 1,
    user: {
      id: userId,
      name,
      email: `${userId}@local.test`,
    },
    course: {
      id: `memory-local-course-${suffix}`,
      name: '第二阶段本地记忆测试 · CSC148',
      courseCode: 'CSC148',
    },
    notebook: {
      id: `memory-local-notebook-${suffix}`,
      name: '递归、树与表示不变量',
    },
    facts: [],
    factEvents: [],
    problems: [],
    attempts: [],
    conversations: [],
    materialIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function readFile(userId: string): LocalMemoryTestFile | null {
  if (!storageAvailable()) return null;
  const raw = localStorage.getItem(storageKey(userId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LocalMemoryTestFile;
    return parsed?.version === 1 && parsed.user?.id === userId ? parsed : null;
  } catch {
    return null;
  }
}

export function writeFile(file: LocalMemoryTestFile) {
  if (!storageAvailable()) throw new Error('当前浏览器不支持 localStorage。');
  const next = { ...file, updatedAt: Date.now() };
  localStorage.setItem(storageKey(file.user.id), JSON.stringify(next));
  return next;
}

export function requireFile(userId: string) {
  const normalized = assertTestUserId(userId);
  const file = readFile(normalized);
  if (!file) throw new Error('请先创建这个本地模拟用户。');
  return file;
}

export function memoryReferenceContains(item: NotebookMemoryItem, sourceId: string) {
  return JSON.stringify(item.sourceReferences || []).includes(sourceId);
}

function profileMemoryItems(profile: StudyMemoryProfile): LocalMemoryTestSnapshot['studyMemories'] {
  const items: LocalMemoryTestSnapshot['studyMemories'] = [
    ...profile.publicMemories,
    ...profile.privateMemories,
  ].map((item) => ({
    id: item.id,
    title: item.title,
    text: item.text,
    kind: item.kind || 'knowledge_gap',
    source: item.source,
    scope: item.scope,
    status: item.status || 'active',
    sourceReferences: item.sourceReferences || [],
    updatedAt: item.updatedAt,
  }));
  if (profile.workingMemory) {
    const working = profile.workingMemory;
    items.unshift({
      id: `working-memory:${profile.stageId}`,
      title: working.title,
      text: [
        working.summary,
        working.masteredSignal ? `掌握：${working.masteredSignal}` : '',
        working.stuckPoint ? `薄弱：${working.stuckPoint}` : '',
        working.nextTeachingMove ? `下一步：${working.nextTeachingMove}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      kind: 'working_state',
      source: working.source,
      scope: 'private',
      status: 'active',
      sourceReferences: {
        recentAttempt: working.recentAttempt,
        evidence: working.evidence,
      },
      updatedAt: working.updatedAt,
    });
  }
  return items;
}

export async function ensureLocalMemoryTestSandbox(args: {
  userId: string;
  name?: string;
}): Promise<LocalMemoryTestSnapshot> {
  const userId = assertTestUserId(args.userId);
  const existing = readFile(userId);
  if (!existing) writeFile(emptyFile(userId, args.name?.trim() || DEFAULT_USER_NAME));
  return getLocalMemoryTestSnapshot(userId);
}

export async function getLocalMemoryTestSnapshot(userId: string): Promise<LocalMemoryTestSnapshot> {
  const file = requireFile(userId);
  const profile = loadStudyMemory(file.user.id, file.notebook.id);
  const materials = (await listCourseMaterials(file.course.id)).filter((material) =>
    file.materialIds.includes(material.id),
  );
  const studyMemories = profileMemoryItems(profile);
  const calendarEvents = file.facts.filter((fact) => fact.namespace === 'calendar').length;
  return {
    storage: 'browser-local',
    storageDetails: {
      studyMemory: 'localStorage',
      factsAndSources: 'localStorage',
      uploadedMaterials: 'IndexedDB',
    },
    user: file.user,
    course: file.course,
    notebook: file.notebook,
    counts: {
      studyMemories: studyMemories.length,
      activeFacts: file.facts.length,
      factEvents: file.factEvents.length,
      materials: materials.length,
      problems: file.problems.length,
      attempts: file.attempts.length,
      conversations: file.conversations.length,
      calendarEvents,
    },
    studyMemories,
    workingMemory: profile.workingMemory || null,
    facts: [...file.facts].sort((a, b) => b.updatedAt - a.updatedAt),
    factEvents: [...file.factEvents].sort((a, b) => b.createdAt - a.createdAt),
    sources: {
      problems: file.problems.map((problem) => {
        const attempts = file.attempts
          .filter((attempt) => attempt.problemId === problem.id)
          .sort((a, b) => b.createdAt - a.createdAt);
        return {
          id: problem.id,
          title: problem.title,
          prompt: problem.prompt,
          questionType: problem.questionType,
          concept: problem.concept,
          difficulty: problem.difficulty,
          attemptCount: attempts.length,
          latestStatus: attempts[0]?.status || null,
          latestScore: attempts[0]?.score ?? null,
          createdAt: problem.createdAt,
        };
      }),
      attempts: file.attempts.map((attempt) => ({
        id: attempt.id,
        problemId: attempt.problemId,
        problemTitle:
          file.problems.find((problem) => problem.id === attempt.problemId)?.title || '已删除题目',
        status: attempt.status,
        score: attempt.score,
        maxScore: attempt.maxScore ?? null,
        answerPreview: attempt.answerPreview || null,
        selectedOptionIds: attempt.selectedOptionIds || [],
        submissionContext: attempt.submissionContext || null,
        gradingSource: attempt.gradingSource,
        gradingReliable: attempt.gradingReliable ?? true,
        feedback: attempt.feedback,
        createdAt: attempt.createdAt,
      })),
      conversations: file.conversations.map((conversation) => ({
        id: conversation.id,
        title: conversation.title,
        messageCount: conversation.messages.length,
        lastUserMessage:
          [...conversation.messages].reverse().find((message) => message.role === 'user')
            ?.content || null,
        createdAt: conversation.createdAt,
      })),
      materials,
    },
  };
}

export async function resetLocalMemoryTestSandbox(userId: string) {
  const file = requireFile(userId);
  const materials = await listCourseMaterials(file.course.id);
  await Promise.all(materials.map((material) => deleteCourseMaterial(material.id)));
  for (const problem of file.problems) {
    clearQuestionProgress(file.notebook.id, file.user.id, problem.sceneId, problem.id);
  }
  clearStudyMemory(file.notebook.id, file.user.id);
  localStorage.removeItem(storageKey(file.user.id));
}

export function upsertFactInFile(args: {
  file: LocalMemoryTestFile;
  namespace: string;
  key: string;
  valueJson: unknown;
  source: string;
  sourceRef?: unknown;
}) {
  const now = Date.now();
  const existing = args.file.facts.find(
    (fact) => fact.namespace === args.namespace && fact.key === args.key,
  );
  const fact: LocalMemoryTestFact = existing
    ? {
        ...existing,
        valueJson: args.valueJson,
        source: args.source,
        sourceRef: args.sourceRef || existing.sourceRef,
        updatedAt: now,
      }
    : {
        id: createId('local_fact'),
        namespace: args.namespace,
        key: args.key,
        valueJson: args.valueJson,
        source: args.source,
        sourceRef: args.sourceRef || null,
        validFrom: now,
        updatedAt: now,
      };
  const event: LocalMemoryFactEvent = {
    id: createId('local_fact_event'),
    factId: fact.id,
    namespace: args.namespace,
    key: args.key,
    eventType: existing ? 'superseded' : 'created',
    oldValueJson: existing?.valueJson ?? null,
    newValueJson: args.valueJson,
    createdAt: now,
  };
  return writeFile({
    ...args.file,
    facts: [fact, ...args.file.facts.filter((item) => item.id !== fact.id)],
    factEvents: [event, ...args.file.factEvents].slice(0, 200),
  });
}
