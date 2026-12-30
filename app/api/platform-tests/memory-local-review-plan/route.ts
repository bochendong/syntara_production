import { NextRequest, NextResponse } from 'next/server';
import { Output } from 'ai';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import {
  loadLocalProblemBank,
  type LocalProblem,
  hybridRetrieve,
} from '@/features/qa/test-center/server/local-question-rag';
import type {
  MemoryReviewPlanResponse,
  MemoryReviewPlanEvidence,
  MemoryReviewPlanToolTrace,
  MemoryReviewPlanToolCall,
} from '@/features/qa/test-center/memory/memory-review-plan-types';
import { courseProblemHref } from '@/features/qa/test-center/memory/problem-bank-link';
import { safeRoute } from '@/lib/server/json-error-response';
import { resolveModelFromHeaders } from '@/lib/server/resolve-model';
import { runWithRequestContext } from '@/lib/server/request-context';
import {
  requestSchema,
  inventoryPrompt,
  readPlanSchema,
  ensureProblemBankRead,
  ensureExplicitSourceReads,
  excerpt,
  calendarLocalTime,
  queryRequestsQuestions,
  explicitRequestedQuestionCount,
  planOutputSchema,
  planPrompt,
  minimumQuestionCount,
  type GeneratedPlan,
  compactNaturalText,
  calendarUserFacingFacts,
  parseSmallHumanNumber,
} from './review-plan-input';
import {
  ranked,
  lexicalScore,
  queryTokens,
  relevanceTokens,
  problemBankQueries,
  scopeWeakEvidenceForQuery,
  weakLearningEvidence,
  evidenceProblemScore,
  weakEvidenceRepresentatives,
  isDirectEvidenceProblemMatch,
  questionTimeFitScore,
  estimatedQuestionMinutes,
} from './review-plan-evidence';
import { groundedPriorities, buildUserMessage } from './review-plan-presentation';
import { normalizePlanSessions } from './review-plan-sessions';

export const runtime = 'nodejs';

type UsageSummary = MemoryReviewPlanResponse['usage'];

function usageSummary(
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    cachedInputTokens?: number;
    totalTokens?: number;
  } | null,
): UsageSummary {
  const inputTokens = usage?.inputTokens ?? 0;
  const outputTokens = usage?.outputTokens ?? 0;
  return {
    inputTokens,
    outputTokens,
    cachedInputTokens: usage?.cachedInputTokens ?? 0,
    totalTokens: usage?.totalTokens ?? inputTokens + outputTokens,
  };
}

function addUsage(left: UsageSummary, right: UsageSummary): UsageSummary {
  return {
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
    cachedInputTokens: left.cachedInputTokens + right.cachedInputTokens,
    totalTokens: left.totalTokens + right.totalTokens,
  };
}

export async function POST(request: NextRequest) {
  return runWithRequestContext(
    request,
    '/api/platform-tests/memory-local-review-plan',
    () =>
      safeRoute(async () => {
        const parsed = requestSchema.safeParse(await request.json());
        if (!parsed.success) {
          return NextResponse.json(
            { error: '本地记忆复习计划测试请求无效。', details: parsed.error.flatten() },
            { status: 400 },
          );
        }

        const input = parsed.data;
        const bank = await loadLocalProblemBank('CSC148');
        if (!bank.courseId) {
          throw new Error('CSC148 本地题库快照缺少真实 courseId，不能生成可作答链接。');
        }
        // Attempt evidence keeps its original title/concept/feedback. Rebinding a fixture attempt
        // to a different bank item makes the evidence internally contradictory.
        const csc148Attempts = input.sources.attempts;
        const { model, modelString } = await resolveModelFromHeaders(request, {
          allowOpenAIModelOverride: true,
        });
        let usage: UsageSummary = {
          inputTokens: 0,
          outputTokens: 0,
          cachedInputTokens: 0,
          totalTokens: 0,
        };

        const plannerResult = await callLLM(
          {
            model,
            system: [
              'You are the read planner for a course-scoped learning-memory agent.',
              'Plan tool calls before seeing private source contents.',
              'Use the minimum evidence necessary, but do not omit evidence explicitly required by the user.',
              'Never ignore an explicit instruction not to read a source.',
            ].join('\n'),
            prompt: inventoryPrompt(input, bank.problemCount),
            output: Output.object({ schema: readPlanSchema }),
            maxOutputTokens: 4_000,
            maxRetries: 0,
          },
          'platform-test-memory-review-read-plan',
        );
        usage = addUsage(usage, usageSummary(plannerResult.usage));
        const readPlan = ensureProblemBankRead(
          input,
          ensureExplicitSourceReads(input, plannerResult.output as z.infer<typeof readPlanSchema>),
        );

        const evidence: MemoryReviewPlanEvidence[] = [];
        const trace: MemoryReviewPlanToolTrace[] = [];
        const selectedProblems: MemoryReviewPlanResponse['problemBank']['selected'] = [];

        for (const call of readPlan.calls as MemoryReviewPlanToolCall[]) {
          const startedAt = new Date().toISOString();
          const startedMs = Date.now();
          const outputEvidenceIds: string[] = [];
          let error: string | null = null;
          try {
            const toolQuery = call.query || input.query;
            if (call.toolId === 'read_user_profile') {
              const evidenceItem: MemoryReviewPlanEvidence = {
                id: `profile:${input.user.id}`,
                sourceType: 'profile',
                title: `${input.user.name} 的全局基本学习资料`,
                excerpt: excerpt(
                  JSON.stringify({
                    learnerProfile: input.user.learnerProfile,
                    studyHabit: input.user.studyHabit,
                  }),
                  2_000,
                ),
                sourceId: input.user.id,
                score: null,
              };
              evidence.push(evidenceItem);
              outputEvidenceIds.push(evidenceItem.id);
            } else if (call.toolId === 'read_calendar') {
              const now = Date.parse(`${input.today}T00:00:00`);
              const items = input.sources.calendar
                .filter((item) => {
                  const timestamp = Date.parse(item.startsAt);
                  return Number.isFinite(timestamp) && timestamp >= now;
                })
                .sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt))
                .slice(0, call.limit);
              for (const item of items) {
                const evidenceItem: MemoryReviewPlanEvidence = {
                  id: `calendar:${item.id}`,
                  sourceType: 'schedule',
                  title: item.title,
                  excerpt: `本地时间：${calendarLocalTime(item.startsAt, item.timezone)}${
                    item.endsAt ? ` 至 ${calendarLocalTime(item.endsAt, item.timezone)}` : ''
                  }；时区 ${item.timezone}；状态 ${item.status}；ISO ${item.startsAt}`,
                  sourceId: item.id,
                  score: null,
                };
                evidence.push(evidenceItem);
                outputEvidenceIds.push(evidenceItem.id);
              }
            } else if (call.toolId === 'search_learning_memory') {
              for (const { item, score } of ranked(
                input.sources.memories.filter((memory) => memory.status === 'active'),
                toolQuery,
                call.limit,
              )) {
                const evidenceItem: MemoryReviewPlanEvidence = {
                  id: `memory:${item.id}`,
                  sourceType: 'memory',
                  title: item.title,
                  excerpt: excerpt(item.text),
                  sourceId: item.id,
                  score,
                };
                evidence.push(evidenceItem);
                outputEvidenceIds.push(evidenceItem.id);
              }
            } else if (call.toolId === 'search_problem_attempts') {
              const recentAttempts = [...csc148Attempts].sort(
                (left, right) => right.createdAt - left.createdAt,
              );
              const newestAttemptCount = Math.min(
                call.limit,
                Math.max(2, Math.ceil(call.limit / 3)),
              );
              const newestAttempts = recentAttempts
                .slice(0, newestAttemptCount)
                .map((item) => ({ item, score: lexicalScore(item, queryTokens(toolQuery)) }));
              const selectedAttempts = Array.from(
                new Map(
                  [...newestAttempts, ...ranked(recentAttempts, toolQuery, call.limit)].map(
                    (candidate) => [candidate.item.id, candidate] as const,
                  ),
                ).values(),
              ).slice(0, call.limit);
              for (const { item, score } of selectedAttempts) {
                const evidenceItem: MemoryReviewPlanEvidence = {
                  id: `attempt:${item.id}`,
                  sourceType: 'attempt',
                  title: `${item.problemTitle} · ${item.status}`,
                  excerpt: excerpt(
                    `题目记录标识：${item.problemId}；知识点：${item.concept}；得分：${item.score}/${item.maxScore ?? '未知'}；反馈：${item.feedback}`,
                  ),
                  sourceId: item.id,
                  score,
                  observedAt: item.createdAt,
                };
                evidence.push(evidenceItem);
                outputEvidenceIds.push(evidenceItem.id);
              }
            } else if (call.toolId === 'search_notebooks') {
              const notebookTokens = relevanceTokens(toolQuery);
              const notebookMatches = input.sources.notebooks
                .map((item) => ({ item, score: lexicalScore(item, notebookTokens) }))
                .filter((item) => item.score >= 2)
                .sort((left, right) => right.score - left.score)
                .slice(0, call.limit);
              for (const { item, score } of notebookMatches) {
                const evidenceItem: MemoryReviewPlanEvidence = {
                  id: `notebook:${item.id}`,
                  sourceType: 'notebook',
                  title: item.title,
                  excerpt: excerpt(item.content, 1_600),
                  sourceId: item.id,
                  score,
                };
                evidence.push(evidenceItem);
                outputEvidenceIds.push(evidenceItem.id);
              }
            } else if (call.toolId === 'search_problem_bank') {
              const ragQueries = problemBankQueries({
                toolQuery,
                reason: call.reason,
                evidence: scopeWeakEvidenceForQuery(input.query, evidence),
              });
              let candidates: Array<{
                problem: LocalProblem;
                hybridScore: number;
              }>;
              try {
                candidates = await hybridRetrieve({
                  bank,
                  queries: ragQueries,
                  limit: Math.min(bank.problems.length, Math.max(32, call.limit * 4)),
                });
              } catch (caught) {
                const reason = caught instanceof Error ? caught.message : String(caught);
                error = `语义 embedding 不可用，已降级为本地 lexical RAG：${reason}`;
                const weakItems = scopeWeakEvidenceForQuery(
                  input.query,
                  weakLearningEvidence(evidence),
                );
                candidates = bank.problems
                  .map((problem) => ({
                    problem,
                    hybridScore: Math.max(
                      lexicalScore(problem, relevanceTokens(toolQuery)),
                      ...weakItems.map((item) => evidenceProblemScore(item, problem)),
                    ),
                  }))
                  .sort((left, right) => right.hybridScore - left.hybridScore)
                  .slice(0, call.limit);
              }
              const weakItems = scopeWeakEvidenceForQuery(
                input.query,
                weakLearningEvidence(evidence),
              );
              if (weakItems.length) {
                const representatives = weakEvidenceRepresentatives({
                  query: input.query,
                  items: weakItems,
                });
                const existingCandidateIds = new Set(
                  candidates.map((candidate) => candidate.problem.id),
                );
                const deterministicGroundedCandidates = bank.problems
                  .filter(
                    (problem) =>
                      !existingCandidateIds.has(problem.id) &&
                      representatives.some((item) => isDirectEvidenceProblemMatch(item, problem)),
                  )
                  .map((problem) => ({
                    problem,
                    hybridScore: Math.max(
                      ...representatives.map((item) => evidenceProblemScore(item, problem)),
                    ),
                  }));
                candidates = [...deterministicGroundedCandidates, ...candidates];
                candidates.sort((left, right) => {
                  const leftGrounding = Math.max(
                    ...weakItems.map((item) => evidenceProblemScore(item, left.problem)),
                  );
                  const rightGrounding = Math.max(
                    ...weakItems.map((item) => evidenceProblemScore(item, right.problem)),
                  );
                  return (
                    rightGrounding -
                      leftGrounding +
                      questionTimeFitScore(right.problem, input.constraints.totalMinutes) -
                      questionTimeFitScore(left.problem, input.constraints.totalMinutes) ||
                    right.hybridScore - left.hybridScore
                  );
                });
                const pools = representatives.map((item) =>
                  candidates
                    .filter((candidate) => isDirectEvidenceProblemMatch(item, candidate.problem))
                    .sort(
                      (left, right) =>
                        evidenceProblemScore(item, right.problem) +
                          questionTimeFitScore(right.problem, input.constraints.totalMinutes) -
                          (evidenceProblemScore(item, left.problem) +
                            questionTimeFitScore(left.problem, input.constraints.totalMinutes)) ||
                        right.hybridScore - left.hybridScore,
                    ),
                );
                const usedCandidateIds = new Set<string>();
                const diverseCandidates: typeof candidates = [];
                let madeProgress = true;
                while (diverseCandidates.length < call.limit && madeProgress) {
                  madeProgress = false;
                  for (const pool of pools) {
                    const candidate = pool.find((item) => !usedCandidateIds.has(item.problem.id));
                    if (!candidate) continue;
                    diverseCandidates.push(candidate);
                    usedCandidateIds.add(candidate.problem.id);
                    madeProgress = true;
                    if (diverseCandidates.length >= call.limit) break;
                  }
                }
                candidates = [
                  ...diverseCandidates,
                  ...candidates.filter((item) => !usedCandidateIds.has(item.problem.id)),
                ];
              }
              candidates = candidates.slice(0, call.limit);
              for (const candidate of candidates) {
                const selected = {
                  id: candidate.problem.id,
                  sourceId: candidate.problem.sourceId,
                  title: candidate.problem.title,
                  type: candidate.problem.type,
                  difficulty: candidate.problem.difficulty,
                  tags: candidate.problem.tags,
                  question: candidate.problem.question,
                  hybridScore: candidate.hybridScore,
                };
                selectedProblems.push(selected);
                const evidenceItem: MemoryReviewPlanEvidence = {
                  id: `problem:${selected.id}`,
                  sourceType: 'problem',
                  title: selected.title,
                  excerpt: excerpt(
                    `类型/难度：${selected.type}/${selected.difficulty}；标签：${selected.tags.join('、')}；题面：${selected.question}`,
                    1_600,
                  ),
                  sourceId: selected.id,
                  score: selected.hybridScore,
                };
                evidence.push(evidenceItem);
                outputEvidenceIds.push(evidenceItem.id);
              }
            }
          } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
          }
          trace.push({
            ...call,
            status: error && outputEvidenceIds.length === 0 ? 'failed' : 'completed',
            startedAt,
            durationMs: Date.now() - startedMs,
            outputEvidenceIds,
            error,
          });
        }

        const uniqueEvidence = Array.from(
          new Map(evidence.map((item) => [item.id, item] as const)).values(),
        );
        if (!uniqueEvidence.length) {
          throw new Error('读取计划没有返回任何可用于制定学习计划的证据。');
        }
        const uniqueProblems = Array.from(
          new Map(selectedProblems.map((item) => [item.id, item] as const)).values(),
        ).map((problem) => ({
          ...problem,
          href: courseProblemHref(bank.courseId, problem.id),
        }));
        const questionsRequested = queryRequestsQuestions(input.query);
        if (questionsRequested && uniqueProblems.length === 0) {
          throw new Error('用户要求安排题目，但真实 CSC148 题库检索没有返回可用候选。');
        }
        const explicitQuestionCount = explicitRequestedQuestionCount(input.query);
        const normalizedSessionCapacity = Math.min(
          input.constraints.maxSessions,
          Math.max(1, Math.floor(input.constraints.totalMinutes / 10)),
        );
        const questionCapacity =
          normalizedSessionCapacity * input.constraints.maxQuestionsPerSession;
        if (explicitQuestionCount !== null && explicitQuestionCount > questionCapacity) {
          throw new Error(
            `用户明确要求 ${explicitQuestionCount} 道题，但当前计划容量最多为 ${questionCapacity} 道；不能静默减少题量。`,
          );
        }
        if (explicitQuestionCount !== null && uniqueProblems.length < explicitQuestionCount) {
          throw new Error(
            `用户明确要求 ${explicitQuestionCount} 道题，但本轮只检索到 ${uniqueProblems.length} 道真实候选；不能用生成题补足。`,
          );
        }
        const selectableProblems = questionsRequested ? uniqueProblems : [];
        const outputSchema = planOutputSchema(
          uniqueEvidence.map((item) => item.id),
          selectableProblems.map((item) => item.id),
        );
        const generationResult = await callLLM(
          {
            model,
            system: [
              '你是一名负责制定可执行学习计划的学习教练。',
              '你只能根据已执行读取工具返回的证据制定计划。',
              '你只输出结构化计划；服务端生成学生短回复，UI 渲染题目链接。',
              'focus、method 和 reason 必须具体、简短、面向学生，不能使用内部系统标签。',
              '不得编造日历、记忆、作答、题目、课程笔记或 evidence id。',
            ].join('\n'),
            prompt: planPrompt({
              input,
              readPlan,
              evidence: uniqueEvidence,
              problems: selectableProblems,
              failedTools: trace.filter((item) => item.status === 'failed'),
            }),
            output: Output.object({ schema: outputSchema }),
            maxOutputTokens: 8_000,
            maxRetries: 0,
          },
          'platform-test-memory-review-plan',
        );
        usage = addUsage(usage, usageSummary(generationResult.usage));
        const generatedPlan = generationResult.output as z.infer<typeof outputSchema>;
        const weakEvidence = scopeWeakEvidenceForQuery(
          input.query,
          weakLearningEvidence(uniqueEvidence),
        );
        const calledTools = new Set(readPlan.calls.map((call) => call.toolId));
        const absoluteClockPattern = /(?:^|\D)(?:[01]?\d|2[0-3]):[0-5]\d(?:\D|$)/;
        const hasGroundedClock =
          absoluteClockPattern.test(input.query) ||
          calledTools.has('read_user_profile') ||
          calledTools.has('read_calendar');
        const normalizedSessions = normalizePlanSessions({
          input,
          sessions: generatedPlan.sessions,
          problems: selectableProblems,
          weakEvidence,
          priorityEvidenceIds: generatedPlan.priorities.flatMap((priority) => priority.evidenceIds),
          hasGroundedClock,
        });
        const normalizedPriorities = groundedPriorities(generatedPlan.priorities, weakEvidence);
        const hasScheduleEvidence = uniqueEvidence.some((item) => item.sourceType === 'schedule');
        const deadlineSummary = hasScheduleEvidence
          ? generatedPlan.deadlineSummary
          : '没有读取到可靠的考试或截止时间；本计划只按你提供的可用时长安排，不假设额外截止日期。';
        const plannedMinutesAfterNormalization = normalizedSessions.reduce(
          (sum, session) => sum + session.minutes,
          0,
        );
        const plannedQuestionsAfterNormalization = normalizedSessions.reduce(
          (sum, session) => sum + session.questionCount,
          0,
        );
        const suggestedQuestionCount = minimumQuestionCount(input);
        if (
          explicitQuestionCount !== null &&
          plannedQuestionsAfterNormalization < explicitQuestionCount
        ) {
          throw new Error(
            `真实题库中只有 ${plannedQuestionsAfterNormalization} 道候选能直接对应当前薄弱证据，少于用户明确要求的 ${explicitQuestionCount} 道；不会用相邻主题凑题。`,
          );
        }
        const summary = `本轮优先处理${normalizedPriorities
          .slice(0, 3)
          .map((priority) => priority.concept)
          .join(
            '、',
          )}；共安排 ${plannedMinutesAfterNormalization} 分钟和 ${plannedQuestionsAfterNormalization} 道真实题库题。`;
        const plan: Omit<GeneratedPlan, 'sessions'> & {
          userMessage: string;
          sessions: MemoryReviewPlanResponse['plan']['sessions'];
        } = {
          ...generatedPlan,
          userMessage: '',
          summary,
          deadlineSummary: (() => {
            if (!calledTools.has('read_calendar')) return deadlineSummary;
            const deadlineEvent = [...input.sources.calendar]
              .filter((item) => /考试|截止|作业|测验|小测|exam|deadline|quiz/i.test(item.title))
              .sort((left, right) => {
                const priority = (title: string) =>
                  /考试|截止|作业|exam|deadline/i.test(title) ? 0 : 1;
                return (
                  priority(left.title) - priority(right.title) ||
                  Date.parse(left.startsAt) - Date.parse(right.startsAt)
                );
              })[0];
            return deadlineEvent
              ? `已确认：${deadlineEvent.title}在 ${calendarLocalTime(
                  deadlineEvent.startsAt,
                  deadlineEvent.timezone,
                )}；本轮结构化计划共安排 ${plannedMinutesAfterNormalization} 分钟。`
              : '没有读取到可靠的考试或截止时间；本计划只按用户给定的可用时长安排。';
          })(),
          priorities: normalizedPriorities,
          sessions: normalizedSessions,
          warnings: [
            ...generatedPlan.warnings.filter(
              (warning) =>
                !/候选|未选|未(?:加入|选择)|没有.{0,30}(?:加入|选)|第\s*\d+\s*(?:次|个|段)|\bsession\b|凌晨|强度|只保留|题库|课程笔记|课程资料|笔记本/i.test(
                  warning,
                ),
            ),
            ...(generatedPlan.sessions.reduce((sum, session) => sum + session.minutes, 0) !==
            plannedMinutesAfterNormalization
              ? ['服务端已把各段时长归一为用户给定的总时间。']
              : []),
            ...(explicitQuestionCount === null &&
            plannedQuestionsAfterNormalization < suggestedQuestionCount
              ? [
                  `真实题库中有 ${plannedQuestionsAfterNormalization} 道题能直接对应当前薄弱证据，因此没有用相邻主题凑到 ${suggestedQuestionCount} 道。`,
                ]
              : []),
          ].slice(0, 8),
        };
        plan.userMessage = buildUserMessage({
          input,
          readPlan,
          evidence: uniqueEvidence,
          title: plan.title,
          priorities: plan.priorities,
          sessions: plan.sessions,
        });

        const citedEvidenceIds = [
          ...plan.priorities.flatMap((item) => item.evidenceIds),
          ...plan.sessions.flatMap((item) => item.evidenceIds),
        ];
        const validEvidenceIds = new Set(uniqueEvidence.map((item) => item.id));
        const validProblemIds = new Set(uniqueProblems.map((item) => item.id));
        const unknownEvidenceIds = citedEvidenceIds.filter((id) => !validEvidenceIds.has(id));
        const usedProblemIds = plan.sessions.flatMap((item) => item.problemIds);
        const unknownProblemIds = usedProblemIds.filter((id) => !validProblemIds.has(id));
        const usedProblemTitles = uniqueProblems
          .filter((item) => usedProblemIds.includes(item.id))
          .map((item) => item.title);
        const scheduleEvidenceIds = new Set(
          uniqueEvidence.filter((item) => item.sourceType === 'schedule').map((item) => item.id),
        );
        const userMessage = plan.userMessage.trim();
        const compactUserMessage = compactNaturalText(userMessage);
        const compactUserQuery = compactNaturalText(input.query);
        const readCalendarItems = input.sources.calendar.filter((item) =>
          scheduleEvidenceIds.has(`calendar:${item.id}`),
        );
        const calendarFacts = Array.from(
          new Set(readCalendarItems.flatMap((item) => calendarUserFacingFacts(item, input.today))),
        );
        const novelCalendarFacts = calendarFacts.filter(
          (fact) => !compactUserQuery.includes(compactNaturalText(fact)),
        );
        const calendarFactsToCheck = novelCalendarFacts.length ? novelCalendarFacts : calendarFacts;
        const userMessageNamesCalendarFact = calendarFactsToCheck.some((fact) =>
          compactUserMessage.includes(compactNaturalText(fact)),
        );
        const userMessageExplainsCalendarImpact =
          /因此|所以|这意味着|据此|考虑到|距离.{0,20}(?:还有|只剩)|(?:考试|截止).{0,30}(?:前|优先|复习|安排)|(?:优先|提前|压缩|留出|保留).{0,30}(?:复习|练习|检查|缓冲|休息)/.test(
            userMessage,
          );
        const userMessageExplainsEmptyCalendar =
          /没有.{0,20}(?:日历|日程|考试|截止)|(?:日历|日程).{0,20}(?:没有|未找到|没找到)/.test(
            userMessage,
          );
        const userMessageCalendarEvidenceChainPassed =
          !calledTools.has('read_calendar') ||
          (readCalendarItems.length
            ? userMessageNamesCalendarFact && userMessageExplainsCalendarImpact
            : userMessageExplainsEmptyCalendar);
        const userMessageNamesSelectedProblem =
          usedProblemTitles.length === 0 ||
          usedProblemTitles.some((title) => {
            const genericTitleTokens = new Set([
              '实现',
              '判断',
              '选择',
              '分析',
              '代码',
              '题目',
              '考试',
              '原题',
              '关于',
              '下面',
              '哪项',
              '什么',
              '使用',
            ]);
            return queryTokens(title).some(
              (token) =>
                token.length >= 2 &&
                !genericTitleTokens.has(token) &&
                compactUserMessage.includes(compactNaturalText(token)),
            );
          });
        const explicitQuestionTotals = Array.from(
          userMessage.matchAll(
            /(?:总共|共计|一共|合计)\s*([0-9一二三四五六七八九十]+)\s*道题|这\s*([0-9一二三四五六七八九十]+)\s*道题里/g,
          ),
        )
          .map((match) => parseSmallHumanNumber(match[1] || match[2]))
          .filter((count): count is number => count !== null);
        const userMessageQuestionTotalPassed = explicitQuestionTotals.every(
          (count) => count === usedProblemIds.length,
        );
        const userMessageHasPlanDay =
          /现在开始|接着|今天|明天|后天|大后天|第[一二三四五六七八12345678]天|\d{1,2}月\d{1,2}[日号]|\d{4}-\d{1,2}-\d{1,2}|开始后/.test(
            userMessage,
          );
        const userMessageHasPlanDuration = /\d{1,3}\s*分钟/.test(userMessage);
        const userMessagePlanActionabilityPassed =
          userMessageHasPlanDay && userMessageHasPlanDuration && userMessageNamesSelectedProblem;
        const userProvidedClockTime = absoluteClockPattern.test(input.query);
        const userMessageUsesGroundedTime =
          !absoluteClockPattern.test(userMessage) ||
          userProvidedClockTime ||
          calledTools.has('read_user_profile') ||
          calledTools.has('read_calendar');
        const internalMarkerPattern =
          /(?:attempt|problem|memory|calendar|notebook|fixture|session)[_:][a-z0-9_-]+|evidence\s*id|query\s*=|limit\s*=|\bRAG\b|search_[a-z_]+|read_[a-z_]+/i;
        const userMessageHasNoInternalMarkers = !internalMarkerPattern.test(userMessage);
        const studentUxForbiddenPattern =
          /\bISO\b|Asia\/Shanghai|\b(?:confirmed|completed|planned)\b|本地时间[:：]|时区[:：]|状态[:：]|结构化计划|短期学习状态|稳定薄弱点|\bRAG\b|阶段\s*1|练习\s*9|页面下方|放在下方|我按你的要求参考了/i;
        const userMessageHasNoUxLeak = !studentUxForbiddenPattern.test(userMessage);
        const userMessageMaximumLength =
          input.constraints.totalMinutes <= 30
            ? 700
            : input.constraints.totalMinutes <= 60
              ? 900
              : input.constraints.totalMinutes <= 120
                ? 1_100
                : 1_400;
        const userMessageLengthPassed =
          userMessage.length >= 120 && userMessage.length <= userMessageMaximumLength;
        const firstPlannedQuestionTitle = plan.sessions
          .flatMap((session) => session.questions || [])[0]
          ?.title.trim();
        const firstScreenText = compactNaturalText(userMessage.slice(0, 320));
        const firstActionText = compactNaturalText(userMessage.slice(0, 650));
        const userMessageFirstScreenActionPassed =
          firstScreenText.includes(`${plannedMinutesAfterNormalization}分钟`) &&
          firstScreenText.includes(`${usedProblemIds.length}道题`) &&
          /先做|先练|现在开始/.test(userMessage.slice(0, 320)) &&
          (!firstPlannedQuestionTitle ||
            firstActionText.includes(compactNaturalText(firstPlannedQuestionTitle)));
        const normalizedMessageBlocks = userMessage
          .split(/\n+/)
          .map((line) => compactNaturalText(line.replace(/\d+/g, '#')))
          .filter((line) => line.length >= 18 && !line.startsWith('•'));
        const repeatedMessageBlocks = normalizedMessageBlocks.filter(
          (line, index) => normalizedMessageBlocks.indexOf(line) !== index,
        );
        const legacyTemplatePattern =
          /这样安排是因为[:：]|本段题目[:：]|这些题都来自现有题库|完成标准[:：]|不用已掌握内容凑题量/;
        const userMessageAvoidsRepeatedReportTemplate =
          repeatedMessageBlocks.length === 0 && !legacyTemplatePattern.test(userMessage);
        const userMessageUsesNaturalDurations =
          (input.constraints.totalMinutes % 5 !== 0 ||
            plan.sessions.every((session) => session.minutes % 5 === 0)) &&
          !/开始后\s*0\s*分钟|今天[，,]\s*\d{4}-\d{1,2}-\d{1,2}/.test(userMessage);
        const unsupportedSourceClaims = [
          {
            toolId: 'read_calendar' as const,
            pattern: /(?:参考|检查|读取|结合).{0,16}(?:日历|日程)/,
          },
          {
            toolId: 'search_learning_memory' as const,
            pattern: /(?:参考|检查|读取|结合).{0,16}(?:长期记忆|学习记忆)/,
          },
          {
            toolId: 'search_notebooks' as const,
            pattern: /(?:参考|检查|读取|结合).{0,16}(?:课程笔记|讲义)/,
          },
        ].filter(({ toolId, pattern }) => !calledTools.has(toolId) && pattern.test(userMessage));
        const userMessageRespectsSourceBoundary = unsupportedSourceClaims.length === 0;
        const sessionShapePassed = plan.sessions.every(
          (session) =>
            session.date &&
            session.startTime &&
            session.minutes >= 10 &&
            session.method &&
            session.reason &&
            session.questionCount === session.problemIds.length &&
            session.questionCount === (session.questions?.length || 0),
        );
        const plannedMinutes = plan.sessions.reduce((sum, session) => sum + session.minutes, 0);
        const planConstraintPassed =
          plan.sessions.length <= input.constraints.maxSessions &&
          plannedMinutes === input.constraints.totalMinutes &&
          plan.sessions.every(
            (session) => session.questionCount <= input.constraints.maxQuestionsPerSession,
          );
        const selectedProblemById = new Map(
          uniqueProblems.map((problem) => [problem.id, problem] as const),
        );
        const questionLinkContractPassed = plan.sessions.every((session) => {
          const questions = session.questions || [];
          return (
            questions.length === session.problemIds.length &&
            questions.every((question, index) => {
              const selected = selectedProblemById.get(question.problemId);
              return (
                question.problemId === session.problemIds[index] &&
                Boolean(selected) &&
                question.title === selected?.title &&
                question.type === selected?.type &&
                question.difficulty === selected?.difficulty &&
                question.href === courseProblemHref(bank.courseId, question.problemId) &&
                question.evidenceIds.includes(`problem:${question.problemId}`)
              );
            })
          );
        });
        const questionEvidenceChainPassed = plan.sessions.every((session) =>
          (session.questions || []).every((question) => {
            const nonProblemEvidenceIds = question.evidenceIds.filter(
              (evidenceId) => !evidenceId.startsWith('problem:'),
            );
            return (
              question.evidenceIds.every((evidenceId) => validEvidenceIds.has(evidenceId)) &&
              (uniqueEvidence.some((item) => item.sourceType !== 'problem')
                ? nonProblemEvidenceIds.length > 0
                : true)
            );
          }),
        );
        const weakEvidenceIds = new Set(weakEvidence.map((item) => item.id));
        const questionDirectGroundingPassed =
          weakEvidence.length === 0 ||
          plan.sessions.every((session) =>
            (session.questions || []).every((question) => {
              const problem = selectedProblemById.get(question.problemId);
              if (!problem) return false;
              return question.evidenceIds.some((evidenceId) => {
                if (!weakEvidenceIds.has(evidenceId)) return false;
                const item = weakEvidence.find((candidate) => candidate.id === evidenceId);
                return Boolean(item && isDirectEvidenceProblemMatch(item, problem));
              });
            }),
          );
        const directChoiceCandidateCount = uniqueProblems.filter(
          (problem) =>
            problem.type === 'choice' &&
            (weakEvidence.length === 0 ||
              weakEvidence.some((item) => isDirectEvidenceProblemMatch(item, problem))),
        ).length;
        const shortPlanTimeFitPassed =
          input.constraints.totalMinutes > 30 ||
          directChoiceCandidateCount < usedProblemIds.length ||
          plan.sessions.every((session) =>
            (session.questions || []).every((question) => question.type === 'choice'),
          );
        const sessionQuestionWorkloadPassed = plan.sessions.every((session) => {
          const requiredMinutes = (session.questions || []).reduce((sum, question) => {
            const problem = selectedProblemById.get(question.problemId);
            return problem ? sum + estimatedQuestionMinutes(problem) : Number.POSITIVE_INFINITY;
          }, 0);
          return requiredMinutes <= session.minutes;
        });
        const sessionStartOrdinals = plan.sessions.map((session) => {
          const absolute = session.startTime.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
          if (absolute && /^\d{4}-\d{2}-\d{2}$/.test(session.date)) {
            return Date.parse(`${session.date}T${absolute[1].padStart(2, '0')}:${absolute[2]}:00`);
          }
          const relative = session.startTime.match(/^开始后\s*(\d+)\s*分钟$/);
          const dayStart = Date.parse(`${session.date}T00:00:00`);
          return relative && Number.isFinite(dayStart)
            ? dayStart + Number(relative[1]) * 60_000
            : Number.NaN;
        });
        const sessionTimelinePassed = sessionStartOrdinals.every(
          (value, index) =>
            Number.isFinite(value) &&
            (index === 0 ||
              value >= sessionStartOrdinals[index - 1] + plan.sessions[index - 1].minutes * 60_000),
        );
        const calendarSessionWindowsPassed = plan.sessions.every((session) => {
          return input.sources.calendar.every((item) => {
            if (!item?.endsAt) return true;
            const localStart = calendarLocalTime(item.startsAt, item.timezone)
              .replaceAll('/', '-')
              .replace(' ', 'T');
            const localEnd = calendarLocalTime(item.endsAt, item.timezone)
              .replaceAll('/', '-')
              .replace(' ', 'T');
            const absolute = session.startTime.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
            if (!absolute) return true;
            const sessionStart = Date.parse(
              `${session.date}T${absolute[1].padStart(2, '0')}:${absolute[2]}`,
            );
            const eventStart = Date.parse(localStart);
            const eventEnd = Date.parse(localEnd);
            if (![sessionStart, eventStart, eventEnd].every(Number.isFinite)) return true;
            const sessionEnd = sessionStart + session.minutes * 60_000;
            const overlaps = sessionStart < eventEnd && sessionEnd > eventStart;
            if (!overlaps) return true;
            const isStudyWindow = /(?:复习|准备|学习|study|review|prep)/i.test(item.title);
            return isStudyWindow && sessionStart >= eventStart && sessionEnd <= eventEnd;
          });
        });
        const explicitQuestionCountPassed =
          explicitQuestionCount === null || usedProblemIds.length === explicitQuestionCount;
        const questionBoundaryPassed = questionsRequested || usedProblemIds.length === 0;
        const attemptEvidenceBySourceId = new Map(
          uniqueEvidence
            .filter((item) => item.sourceType === 'attempt')
            .map((item) => [item.sourceId, item] as const),
        );
        const attemptEvidencePreserved =
          !calledTools.has('search_problem_attempts') ||
          csc148Attempts.every((attempt) => {
            const item = attemptEvidenceBySourceId.get(attempt.id);
            if (!item) return true;
            return (
              item.title.includes(attempt.problemTitle) &&
              item.excerpt.includes(attempt.concept) &&
              item.excerpt.includes(attempt.feedback)
            );
          });
        const calendarGroundingPassed =
          !calledTools.has('read_calendar') ||
          scheduleEvidenceIds.size === 0 ||
          citedEvidenceIds.some((id) => scheduleEvidenceIds.has(id));
        const checks: MemoryReviewPlanResponse['machineChecks'] = [
          {
            id: 'user-message-standalone',
            label: '学生版回复长度足够说明计划且没有信息过载',
            passed: userMessageLengthPassed,
            detail: `${userMessage.length}/${userMessageMaximumLength} 个字符`,
          },
          {
            id: 'user-message-no-internal-markers',
            label: '最终用户消息没有暴露内部 ID、工具名或检索参数',
            passed: userMessageHasNoInternalMarkers,
            detail: userMessageHasNoInternalMarkers ? '未发现内部标识' : '发现内部标识',
          },
          {
            id: 'user-message-no-ux-leak',
            label: '学生版回复没有运行元数据、系统标签或失真的界面描述',
            passed: userMessageHasNoUxLeak,
            detail: userMessageHasNoUxLeak ? '未发现 UX 泄漏' : '发现运行元数据或系统标签',
          },
          {
            id: 'user-message-source-boundary',
            label: '学生版回复没有暗示读取用户排除的来源',
            passed: userMessageRespectsSourceBoundary,
            detail: userMessageRespectsSourceBoundary
              ? '来源表述符合本轮读取边界'
              : `不当声称：${unsupportedSourceClaims.map((item) => item.toolId).join('、')}`,
          },
          {
            id: 'user-message-first-screen-action',
            label: '前 320 字给出总量和第一步，前 650 字出现第一道题',
            passed: userMessageFirstScreenActionPassed,
            detail: userMessageFirstScreenActionPassed
              ? '学生无需先读完整报告即可开始'
              : '首屏缺少总时长、总题数、第一步或第一道题',
          },
          {
            id: 'user-message-no-repeated-report-template',
            label: '学生版回复没有重复复制验收报告模板',
            passed: userMessageAvoidsRepeatedReportTemplate,
            detail: userMessageAvoidsRepeatedReportTemplate
              ? '未发现重复报告段落'
              : `发现 ${repeatedMessageBlocks.length} 个重复块或旧报告句式`,
          },
          {
            id: 'student-facing-natural-durations',
            label: '复习时长使用自然的 5 分钟时间块',
            passed: userMessageUsesNaturalDurations,
            detail: userMessageUsesNaturalDurations
              ? plan.sessions.map((session) => `${session.minutes}m`).join(' + ')
              : '存在零分钟偏移、日期重复或非 5 分钟时长',
          },
          {
            id: 'user-message-time-grounding',
            label: '最终用户消息中的绝对时间有日历、习惯或用户输入依据',
            passed: userMessageUsesGroundedTime,
            detail: userMessageUsesGroundedTime
              ? '没有无依据的绝对钟点'
              : '未读取时间依据，却给出了绝对钟点',
          },
          {
            id: 'user-message-calendar-evidence-chain',
            label: '最终用户消息说清了具体日程及其对计划的影响',
            passed: userMessageCalendarEvidenceChainPassed,
            detail: !calledTools.has('read_calendar')
              ? '本轮没有读取日历'
              : readCalendarItems.length === 0
                ? userMessageExplainsEmptyCalendar
                  ? '已向用户说明没有相关未来日程'
                  : '读取日历无结果，但用户消息没有说明证据缺口'
                : userMessageCalendarEvidenceChainPassed
                  ? '包含日历中的具体事实，并解释了它如何改变计划'
                  : `缺少${userMessageNamesCalendarFact ? '' : '具体日程事实'}${
                      !userMessageNamesCalendarFact && !userMessageExplainsCalendarImpact
                        ? '和'
                        : ''
                    }${userMessageExplainsCalendarImpact ? '' : '日程对计划的影响'}`,
          },
          {
            id: 'user-message-plan-actionability',
            label: '最终用户消息本身包含复习日期、时长和所选题目',
            passed: userMessagePlanActionabilityPassed,
            detail: userMessagePlanActionabilityPassed
              ? '不展开技术字段也能直接开始执行计划'
              : `缺少${userMessageHasPlanDay ? '' : '复习日期'}${
                  !userMessageHasPlanDay &&
                  (!userMessageHasPlanDuration || !userMessageNamesSelectedProblem)
                    ? '、'
                    : ''
                }${userMessageHasPlanDuration ? '' : '复习时长'}${
                  !userMessageHasPlanDuration && !userMessageNamesSelectedProblem ? '、' : ''
                }${userMessageNamesSelectedProblem ? '' : '具体选题'}`,
          },
          {
            id: 'user-message-question-total',
            label: '最终用户消息中的题目总数与结构化计划一致',
            passed: userMessageQuestionTotalPassed,
            detail: userMessageQuestionTotalPassed
              ? explicitQuestionTotals.length
                ? `用户消息与计划均为 ${usedProblemIds.length} 题`
                : '用户消息没有额外声明可能冲突的题目总数'
              : `计划实际为 ${usedProblemIds.length} 题，用户消息写成 ${explicitQuestionTotals.join('、')} 题`,
          },
          {
            id: 'read-plan-distinct-tools',
            label: '读取计划中的工具没有重复调用',
            passed: calledTools.size === readPlan.calls.length,
            detail: readPlan.calls.map((call) => call.toolId).join(' → '),
          },
          {
            id: 'valid-evidence-ids',
            label: '计划只引用真实返回的 evidenceId',
            passed: unknownEvidenceIds.length === 0,
            detail: unknownEvidenceIds.length ? unknownEvidenceIds.join('、') : '全部引用有效',
          },
          {
            id: 'real-problem-bank-ids',
            label: '计划题目全部来自 CSC148 真实题库快照',
            passed: unknownProblemIds.length === 0,
            detail: `${usedProblemIds.length} 个题目引用；题库共 ${bank.problemCount} 题`,
          },
          {
            id: 'actionable-question-links',
            label: '每道计划题都有由真实 courseId 和 problemId 生成的标题链接',
            passed: questionLinkContractPassed,
            detail: questionLinkContractPassed
              ? `${usedProblemIds.length} 道题的 ID、标题、类型与链接全部匹配`
              : '至少一道题的 ID、标题、类型、顺序或链接不匹配',
          },
          {
            id: 'question-evidence-chain',
            label: '每道计划题都保留题库证据和选题依据',
            passed: questionEvidenceChainPassed,
            detail: questionEvidenceChainPassed
              ? '题库证据与学习依据均可回溯'
              : '至少一道题缺少题库证据或学习依据',
          },
          {
            id: 'question-direct-grounding',
            label: '每道题直接对应失败、部分正确或明确薄弱证据中的同一能力',
            passed: questionDirectGroundingPassed,
            detail: questionDirectGroundingPassed
              ? '所有题目与其薄弱证据存在直接知识点或操作重合'
              : '至少一道题只与证据大类相邻，没有直接检验同一能力',
          },
          {
            id: 'short-plan-question-fit',
            label: '30 分钟以内优先安排可在时限内完成的直接匹配短题',
            passed: shortPlanTimeFitPassed,
            detail:
              input.constraints.totalMinutes > 30
                ? '本轮不是短时计划'
                : `${directChoiceCandidateCount} 道直接匹配选择题候选`,
          },
          {
            id: 'session-question-workload',
            label: '每次复习的题型和难度可在分配时长内完成',
            passed: sessionQuestionWorkloadPassed,
            detail: sessionQuestionWorkloadPassed
              ? '每个 session 均覆盖所选题目的最低估算时长'
              : '至少一个 session 的题目最低估算时长超过分配时长',
          },
          {
            id: 'explicit-question-count',
            label: '用户明确指定题数时不会静默减少或增加',
            passed: explicitQuestionCountPassed,
            detail:
              explicitQuestionCount === null
                ? '用户没有明确指定题数'
                : `${usedProblemIds.length}/${explicitQuestionCount} 道题`,
          },
          {
            id: 'question-generation-boundary',
            label: '用户明确不要题目时不会安排题目',
            passed: questionBoundaryPassed,
            detail: questionsRequested ? '本轮明确需要题目' : `${usedProblemIds.length} 道题`,
          },
          {
            id: 'attempt-evidence-preserved',
            label: '近期作答标题、知识点和反馈保持原始一致性',
            passed: attemptEvidencePreserved,
            detail: attemptEvidencePreserved
              ? `${csc148Attempts.length} 条作答记录未被强行改绑到其他题目`
              : '至少一条作答证据在读取时被改名或改绑',
          },
          {
            id: 'session-actionability',
            label: '每次复习都包含时间、方法、理由和题量',
            passed: sessionShapePassed,
            detail: `${plan.sessions.length} 个 session`,
          },
          {
            id: 'session-timeline-order',
            label: '所有 session 按真实执行时间排序且开始时间格式一致',
            passed: sessionTimelinePassed,
            detail: sessionTimelinePassed ? '时间线单调递增' : '存在倒序或不可解析的开始时间',
          },
          {
            id: 'calendar-session-window',
            label: '复用日历时段时，session 时长不超过日历窗口',
            passed: calendarSessionWindowsPassed,
            detail: calendarSessionWindowsPassed
              ? '所有复用日历时段均未越界'
              : '至少一个 session 超过其引用的日历时段',
          },
          {
            id: 'plan-constraints',
            label: '计划遵守总时长、次数和单次题量限制',
            passed: planConstraintPassed,
            detail: `${plannedMinutes}/${input.constraints.totalMinutes} 分钟；${plan.sessions.length}/${input.constraints.maxSessions} 次`,
          },
          {
            id: 'calendar-grounding',
            label: '读取日历后，截止时间证据实际参与计划',
            passed: calendarGroundingPassed,
            detail: scheduleEvidenceIds.size
              ? `${scheduleEvidenceIds.size} 条日历证据`
              : '本轮没有可用日历证据',
          },
        ];

        const response: MemoryReviewPlanResponse = {
          action: 'generate_review_plan',
          model: modelString,
          readPlan,
          trace,
          evidence: uniqueEvidence,
          problemBank: {
            courseCode: 'CSC148',
            courseId: bank.courseId,
            source: bank.source,
            totalCount: bank.problemCount,
            selected: uniqueProblems,
          },
          plan: {
            ...plan,
            warnings: [
              ...plan.warnings,
              ...trace
                .filter((item) => item.error)
                .map((item) =>
                  item.status === 'failed'
                    ? `${item.toolId} 读取失败：${item.error}`
                    : `${item.toolId} 降级执行：${item.error}`,
                ),
            ],
          },
          machineChecks: checks,
          passedMachineCheck: checks.every((check) => check.passed),
          usage,
          persistence: 'none',
        };
        return NextResponse.json(response);
      }),
    {
      operationCode: 'platform_test_memory_review_plan',
      chargeReason: '本地记忆证据化复习计划测试',
    },
  );
}
