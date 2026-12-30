import type {
  SyllabusCalendarEvent,
  SyllabusEventKind,
} from '@/features/learn-core/client-calendar-actions';
import {
  savePracticePlan,
  type LearnerCourseSnapshot,
  type LearnerCourseState,
  type PracticeAttemptStatus,
  type PracticePlan,
  type PracticePlanMode,
} from '@/lib/learning/course-learner-state';
import {
  normalizePracticeSelectionText,
  practicePlanTopicFocusLine,
} from '@/lib/learning/practice-problem-selection';
import type { PracticeSessionSummary } from '@/lib/learning/practice-session';
import type { LearnCalendarDraftItem } from '@/lib/types/chat';
import { backendJson } from '@/lib/utils/backend-api';
import type { CourseRecord } from '@/lib/utils/database';
import { addCalendarDays, localDayKey } from './calendar';
import { makeClientId } from './client-id';

const LEARN_DELETED_PRACTICE_PLAN_IDS_PREFIX = 'syntara-learn-deleted-practice-plan-ids:v1';

type TeachingReviewPlanEvidenceItem = {
  id: string;
  sourceType: string;
  sourceId?: string;
  title: string;
  excerpt?: string;
  reason: string;
  target?: { type: string; id: string };
  conceptTags?: string[];
};

type TeachingReviewQuestionCandidate = {
  problemId: string;
  title: string;
  href: string;
  type: string;
  difficulty: string;
  tags: string[];
  latestAttempt?: { status?: string } | null;
  reason: string;
  evidenceIds: string[];
};

type TeachingReviewPlanTask = {
  id: string;
  title: string;
  concepts: string[];
  minutes: number;
  reason: string;
  evidenceIds: string[];
  problemIds: string[];
};

type TeachingReviewPlanOutput = {
  summary: string;
  scheduleSummary: string | null;
  estimatedMinutes: number;
  tasks: TeachingReviewPlanTask[];
  questionCandidates: TeachingReviewQuestionCandidate[];
  rationale: string[];
  evidenceGaps: string[];
};

type TeachingReviewPlanResponse = {
  decision: {
    id: string;
    targetConcepts: string[];
    output: TeachingReviewPlanOutput;
    evidence: {
      items: TeachingReviewPlanEvidenceItem[];
      gaps: Array<{ reason: string; fallback: string }>;
    };
    userFacingRationale: string[];
  };
};

function deletedPracticePlanIdsKey(userId: string, courseId: string) {
  return [
    LEARN_DELETED_PRACTICE_PLAN_IDS_PREFIX,
    encodeURIComponent(userId),
    encodeURIComponent(courseId),
  ].join(':');
}

export function readDeletedPracticePlanIds(userId: string, courseId: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(deletedPracticePlanIdsKey(userId, courseId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
  } catch {
    return new Set();
  }
}

function writeDeletedPracticePlanIds(userId: string, courseId: string, ids: Set<string>) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      deletedPracticePlanIdsKey(userId, courseId),
      JSON.stringify(Array.from(ids).slice(-120)),
    );
  } catch {
    /* localStorage may be unavailable */
  }
}

export function rememberDeletedPracticePlanId(userId: string, courseId: string, planId: string) {
  const next = readDeletedPracticePlanIds(userId, courseId);
  next.add(planId);
  writeDeletedPracticePlanIds(userId, courseId, next);
}

export function visiblePracticePlans(
  plans: PracticePlan[],
  deletedIds: Set<string>,
): PracticePlan[] {
  if (deletedIds.size === 0) return plans;
  return plans.filter((plan) => !deletedIds.has(plan.id));
}

const PRACTICE_PROBLEM_SELECTION_DECISION_ID = 'learn-practice-problem-selection';

export function planIntro(plan: PracticePlan): string {
  if (isProblemSelectionPlan(plan)) return selectedPracticeIntro(plan);
  const noun = plan.mode === 'quiz' ? '测验' : '刷题计划';
  const concepts = plan.targetConcepts.slice(0, 3).join('、') || '当前课程重点';
  const count =
    plan.problemIds.length > 0
      ? `已从题库选择 ${plan.problemIds.length} 题`
      : '题库暂无可用题，本次不安排做题';
  const base = `我根据你当前的学习状态开了一个${noun}：聚焦 ${concepts}，预计 ${plan.estimatedMinutes} 分钟，${count}。`;
  const rationale = plan.evidence?.rationale?.slice(0, 2) || [];
  if (!rationale.length) return base;
  return `${base}\n\n为什么这样排：\n${rationale.map((line, index) => `${index + 1}. ${line}`).join('\n')}`;
}

export function practiceStatusFromAttempt(status: unknown): PracticeAttemptStatus {
  if (status === 'passed' || status === 'partial' || status === 'failed') return status;
  if (status === 'error') return 'failed';
  return 'partial';
}

function defaultScoreFromPracticeStatus(status: PracticeAttemptStatus): number {
  if (status === 'passed') return 1;
  if (status === 'partial') return 0.5;
  return 0;
}

export function normalizedPracticeAttemptScore(
  score: number | null | undefined,
  status: PracticeAttemptStatus,
): number {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return defaultScoreFromPracticeStatus(status);
  }
  return Math.max(0, Math.min(1, score));
}

export function practiceSessionPlanMeta(
  plan: PracticePlan,
  summary?: PracticeSessionSummary | null,
) {
  if (!summary || summary.attempted === 0) {
    return `${plan.estimatedMinutes > 0 ? `${plan.estimatedMinutes} 分钟 · ` : ''}${plan.problemIds.length || 0} 题`;
  }
  return summary.meta;
}

export function mergePlans(local: PracticePlan[], remote: PracticePlan[]): PracticePlan[] {
  const byId = new Map<string, PracticePlan>();
  for (const plan of [...local, ...remote]) {
    const current = byId.get(plan.id);
    if (!current || plan.updatedAt > current.updatedAt) byId.set(plan.id, plan);
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

function uniquePlanStrings(values: Array<string | undefined | null>, limit = 12): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const value of values) {
    const normalized = (value || '').replace(/\s+/g, ' ').trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(normalized.slice(0, 80));
    if (output.length >= limit) break;
  }
  return output;
}

export function practicePlanDisplayRationale(plan: PracticePlan): string[] {
  const raw = plan.evidence?.rationale || [];
  if (!raw.length && plan.questions?.length) return [];
  const topicText = normalizePracticeSelectionText(
    [
      ...plan.targetConcepts,
      ...(plan.evidence?.items || []).flatMap((item) => [
        item.title || '',
        item.reason || '',
        item.excerpt || '',
      ]),
    ].join(' '),
  );
  const isLinkedListPlan = /链表|linked\s*list|linkedlist/.test(topicText);
  const staleLinkedListLine =
    /traversal\/current pointer|insertion\/deletion|head\/next|linked\s*list|链表/i;
  const primaryConcept = plan.targetConcepts[0] || '当前复习点';
  const repaired = raw.map((line) =>
    !isLinkedListPlan && staleLinkedListLine.test(line)
      ? practicePlanTopicFocusLine(topicText, primaryConcept)
      : line,
  );
  return uniquePlanStrings(
    repaired.length
      ? repaired
      : [
          `优先选择题库里命中「${primaryConcept}」及相关标签/标题的题。`,
          practicePlanTopicFocusLine(topicText, primaryConcept),
        ],
    4,
  );
}

export function repairStalePracticeSelectionMessageText(text: string): string {
  if (!text) return text;
  const staleLine = '先覆盖 traversal/current pointer，再覆盖 insertion/deletion 这类引用变更题。';
  if (!text.includes(staleLine)) return text;
  const normalized = normalizePracticeSelectionText(text);
  if (/链表|linked\s*list|linkedlist/.test(normalized)) return text;
  const replacement = practicePlanTopicFocusLine(normalized, '当前复习点');
  return text.replace(staleLine, replacement);
}

export function isProblemSelectionPlan(plan: PracticePlan): boolean {
  return plan.evidence?.decisionId === PRACTICE_PROBLEM_SELECTION_DECISION_ID;
}

export function selectedPracticeIntro(plan: PracticePlan): string {
  const concepts = plan.targetConcepts.slice(0, 3).join('、') || '当前复习点';
  const count = plan.problemIds.length;
  const rationale = practicePlanDisplayRationale(plan).slice(0, 3);
  if (count === 0) {
    return [
      `我检查了题库，但暂时没有找到适合「${concepts}」且可直接打开的题目。`,
      '这次不会临时编题；你可以放宽主题范围，或者先补充题库。',
    ].join('\n\n');
  }
  return [
    `我从题库里为你选好了 ${count} 道 ${concepts} 练习。`,
    rationale.length
      ? `\n为什么这么选：\n${rationale.map((line, index) => `${index + 1}. ${line}`).join('\n')}`
      : '',
    '\n可以直接点击每道题，或点「开始做题」按顺序练习。',
  ]
    .filter(Boolean)
    .join('\n');
}

export function practicePlanCalendarDraftItems(plan: PracticePlan): LearnCalendarDraftItem[] {
  if (isProblemSelectionPlan(plan)) return [];
  const concepts = plan.targetConcepts.length ? plan.targetConcepts : [plan.title];
  const count = Math.min(7, Math.max(1, concepts.length));
  const minutes = Math.max(20, Math.ceil(plan.estimatedMinutes / count));
  return concepts.slice(0, count).map((concept, index) => ({
    id: makeClientId('calendar-draft-item'),
    title: `${plan.mode === 'quiz' ? '小测' : '练习'}：${concept}`,
    date: localDayKey(addCalendarDays(new Date(), index)),
    durationMinutes: minutes,
    courseId: plan.courseId,
    reason: `来自计划「${plan.title}」`,
  }));
}

function reviewPlanScheduleEvents(syllabusEvents: SyllabusCalendarEvent[]): Array<{
  id: string;
  title: string;
  date: string;
  kind: SyllabusEventKind;
  sourceName: string;
  notes?: string;
}> {
  return syllabusEvents.map((event) => {
    const notes = [event.week, event.sourceColumn, event.rawText]
      .filter((item): item is string => Boolean(item?.trim()))
      .join('\n');
    return {
      id: event.id,
      title: event.title,
      date: event.date,
      kind: event.kind,
      sourceName: event.sourceName,
      notes: notes || undefined,
    };
  });
}

function reviewQuestionDifficultyBucket(difficulty: string): keyof PracticePlan['difficultyMix'] {
  const normalized = difficulty.toLowerCase();
  if (/hard|advanced|challenge|difficult|困难|挑战|高/.test(normalized)) return 'hard';
  if (/easy|beginner|basic|基础|简单|入门|低/.test(normalized)) return 'easy';
  return 'medium';
}

function difficultyMixFromReviewQuestions(
  questions: TeachingReviewQuestionCandidate[],
  fallbackCount: number,
): PracticePlan['difficultyMix'] {
  const mix = { easy: 0, medium: 0, hard: 0 };
  for (const question of questions) {
    mix[reviewQuestionDifficultyBucket(question.difficulty)] += 1;
  }
  const selectedCount = mix.easy + mix.medium + mix.hard;
  if (selectedCount > 0) return mix;
  const count = Math.max(1, fallbackCount);
  const easy = Math.max(1, Math.round(count * 0.35));
  const hard = count >= 4 ? Math.max(1, Math.round(count * 0.15)) : 0;
  return { easy, medium: Math.max(0, count - easy - hard), hard };
}

export async function requestTeachingReviewPlan(args: {
  courseId: string;
  prompt: string;
  conversationId: string;
  syllabusEvents: SyllabusCalendarEvent[];
  mode: PracticePlanMode;
  questionCount?: number;
}): Promise<TeachingReviewPlanResponse> {
  const questionCount = Math.max(
    1,
    Math.min(args.questionCount ?? (args.mode === 'quiz' ? 10 : 8), 20),
  );
  return backendJson<TeachingReviewPlanResponse>('/api/teaching/review-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetType: 'course',
      targetId: args.courseId,
      query: args.prompt,
      conversationId: args.conversationId,
      scheduleEvents: reviewPlanScheduleEvents(args.syllabusEvents),
      constraints: {
        today: localDayKey(new Date()),
        questionCount,
        totalMinutes: args.mode === 'quiz' ? Math.max(25, questionCount * 3) : 45,
        maxTasks: 4,
      },
    }),
  });
}

export function practicePlanFromTeachingReviewDecision(args: {
  response: TeachingReviewPlanResponse;
  userId: string;
  course: CourseRecord;
  mode: PracticePlanMode;
  prompt: string;
  state: LearnerCourseState;
  snapshot: LearnerCourseSnapshot;
  targetCount?: number;
}): PracticePlan {
  const { decision } = args.response;
  const output = decision.output;
  const problemIds = uniquePlanStrings(
    [
      ...output.questionCandidates.map((question) => question.problemId),
      ...output.tasks.flatMap((task) => task.problemIds),
    ],
    args.targetCount ?? (args.mode === 'quiz' ? 10 : 8),
  );
  const targetConcepts = uniquePlanStrings(
    [
      ...decision.targetConcepts,
      ...output.tasks.flatMap((task) => task.concepts),
      ...output.questionCandidates.flatMap((question) => question.tags),
      ...args.snapshot.weakConcepts,
      ...args.snapshot.nextConcepts,
    ],
    6,
  );
  const evidenceIdSet = new Set(
    [
      ...output.tasks.flatMap((task) => task.evidenceIds),
      ...output.questionCandidates.flatMap((question) => question.evidenceIds),
    ].filter(Boolean),
  );
  const evidenceItems = decision.evidence.items
    .filter((item) => evidenceIdSet.size === 0 || evidenceIdSet.has(item.id))
    .slice(0, 14)
    .map((item) => ({
      id: item.id,
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      title: item.title,
      reason: item.reason,
      excerpt: item.excerpt,
    }));
  const now = Date.now();
  const concepts = targetConcepts.length ? targetConcepts : ['课程综合复习'];
  const title =
    args.mode === 'quiz'
      ? `${args.course.courseCode || args.course.name} 证据化小测`
      : `${concepts.slice(0, 2).join(' + ')} 复习计划`;

  return savePracticePlan({
    version: 1,
    id: makeClientId(args.mode === 'quiz' ? 'quiz' : 'practice'),
    userId: args.userId || 'anonymous',
    courseId: args.course.id,
    courseName: args.course.name,
    mode: args.mode,
    title,
    targetConcepts: concepts,
    problemIds,
    questions: output.questionCandidates
      .filter((question) => problemIds.includes(question.problemId))
      .map((question) => ({
        problemId: question.problemId,
        title: question.title,
        href:
          question.href ||
          `/course/${encodeURIComponent(args.course.id)}/problem-bank/${encodeURIComponent(question.problemId)}`,
        reason: question.reason,
        difficulty: question.difficulty,
        tags: question.tags,
      })),
    estimatedMinutes:
      output.estimatedMinutes || (args.mode === 'quiz' ? Math.max(15, problemIds.length * 3) : 45),
    difficultyMix: difficultyMixFromReviewQuestions(output.questionCandidates, problemIds.length),
    createdFrom: {
      currentNotebookId: args.snapshot.currentNotebook?.id || args.state.currentNotebookId,
      currentNotebookName: args.snapshot.currentNotebook?.name || args.state.currentSectionLabel,
      weakPoints: args.snapshot.weakConcepts,
      recentAttemptProblemIds: uniquePlanStrings(
        args.state.recentProblemAttempts.map((attempt) => attempt.problemId),
        8,
      ),
      prompt: args.prompt.trim().slice(0, 600),
    },
    status: 'active',
    createdAt: now,
    updatedAt: now,
    evidence: {
      decisionId: decision.id,
      rationale: uniquePlanStrings(
        [...decision.userFacingRationale, ...output.rationale, output.summary],
        8,
      ),
      gaps: uniquePlanStrings(
        [
          ...output.evidenceGaps,
          ...decision.evidence.gaps.map((gap) => `${gap.reason} ${gap.fallback}`),
        ],
        4,
      ),
      items: evidenceItems,
    },
  });
}
