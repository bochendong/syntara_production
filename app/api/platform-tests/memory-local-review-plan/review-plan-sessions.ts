import { z } from 'zod';
import type {
  MemoryReviewPlanResponse,
  MemoryReviewPlanEvidence,
  MemoryReviewPlanQuestion,
} from '@/features/qa/test-center/memory/memory-review-plan-types';
import {
  requestSchema,
  type GeneratedPlan,
  uniqueStrings,
  calendarLocalTime,
  explicitRequestedQuestionCount,
  minimumQuestionCount,
  compactNaturalText,
} from './review-plan-input';
import {
  evidenceProblemScore,
  weakEvidenceRepresentatives,
  relevanceTokens,
  lexicalScore,
  questionTimeFitScore,
  isDirectEvidenceProblemMatch,
  estimatedQuestionMinutes,
  directSkillIds,
  directEvidenceDomain,
} from './review-plan-evidence';
import {
  cleanEvidenceTitle,
  evidenceFinding,
  studentFacingQuestionReason,
  studentFacingTopic,
} from './review-plan-presentation';

function mergeSessionText(left: string, right: string) {
  if (!right || left.includes(right)) return left;
  return `${left}；${right}`;
}

export function normalizePlanSessions(args: {
  input: z.infer<typeof requestSchema>;
  sessions: GeneratedPlan['sessions'];
  problems: MemoryReviewPlanResponse['problemBank']['selected'];
  weakEvidence: MemoryReviewPlanEvidence[];
  priorityEvidenceIds: string[];
  hasGroundedClock: boolean;
}): MemoryReviewPlanResponse['plan']['sessions'] {
  const { input } = args;
  const maximumByMinutes = Math.max(1, Math.floor(input.constraints.totalMinutes / 10));
  const maximumSessions =
    input.constraints.totalMinutes <= 30
      ? 1
      : input.constraints.totalMinutes <= 120
        ? Math.min(3, input.constraints.maxSessions, maximumByMinutes)
        : Math.min(input.constraints.maxSessions, maximumByMinutes);
  const minimumSessions = Math.min(
    maximumSessions,
    input.constraints.totalMinutes >= 120 ? 3 : input.constraints.totalMinutes >= 60 ? 2 : 1,
  );
  const targetSessionCount = Math.max(
    minimumSessions,
    Math.min(args.sessions.length, maximumSessions),
  );
  const sessions = args.sessions.slice(0, targetSessionCount).map((session) => ({
    ...session,
    evidenceIds: uniqueStrings(session.evidenceIds),
    problemIds: [...session.problemIds],
  }));

  while (sessions.length < targetSessionCount) {
    const template = sessions[sessions.length - 1] || args.sessions[0];
    sessions.push({
      ...template,
      id: `session-${sessions.length + 1}`,
      dayLabel: `${template.dayLabel}（续）`,
      problemIds: [],
      questionCount: 0,
    });
  }

  for (const extra of args.sessions.slice(targetSessionCount)) {
    const target = sessions[sessions.length - 1];
    target.focus = mergeSessionText(target.focus, extra.focus);
    target.method = mergeSessionText(target.method, extra.method);
    target.reason = mergeSessionText(target.reason, extra.reason);
    target.completionSignal = mergeSessionText(target.completionSignal, extra.completionSignal);
    target.evidenceIds = uniqueStrings([...target.evidenceIds, ...extra.evidenceIds]);
    target.problemIds.push(...extra.problemIds);
    target.minutes += extra.minutes;
  }

  const exactClockPattern = /^([01]?\d|2[0-3]):([0-5]\d)$/;
  const sessionSortKey = (session: (typeof sessions)[number]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(session.date) || !exactClockPattern.test(session.startTime)) {
      return Number.POSITIVE_INFINITY;
    }
    return Date.parse(`${session.date}T${session.startTime}:00`);
  };
  const useAbsoluteClock =
    args.hasGroundedClock &&
    sessions.every(
      (session) =>
        /^\d{4}-\d{2}-\d{2}$/.test(session.date) && exactClockPattern.test(session.startTime),
    );
  if (useAbsoluteClock) {
    for (const session of sessions) {
      session.startTime = roundClockToFiveMinutes(session.startTime);
    }
    sessions.sort((left, right) => sessionSortKey(left) - sessionSortKey(right));
  }
  const calendarWindowMinuteCap = (session: (typeof sessions)[number]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(session.date) || !exactClockPattern.test(session.startTime)) {
      return Number.POSITIVE_INFINITY;
    }
    const sessionStart = Date.parse(`${session.date}T${session.startTime}:00`);
    const matchingWindowMinutes = input.sources.calendar.flatMap((item) => {
      if (!item.endsAt || !/(?:复习|准备|学习|study|review|prep)/i.test(item.title)) return [];
      const eventStart = Date.parse(
        calendarLocalTime(item.startsAt, item.timezone).replaceAll('/', '-').replace(' ', 'T'),
      );
      const eventEnd = Date.parse(
        calendarLocalTime(item.endsAt, item.timezone).replaceAll('/', '-').replace(' ', 'T'),
      );
      return Number.isFinite(sessionStart) &&
        Number.isFinite(eventStart) &&
        Number.isFinite(eventEnd) &&
        sessionStart >= eventStart &&
        sessionStart < eventEnd
        ? [Math.floor((eventEnd - sessionStart) / 60_000)]
        : [];
    });
    return matchingWindowMinutes.length
      ? Math.min(...matchingWindowMinutes)
      : Number.POSITIVE_INFINITY;
  };

  const problemById = new Map(args.problems.map((problem) => [problem.id, problem] as const));
  const originalProblemIds = new Map(
    sessions.map((session) => [session.id, [...session.problemIds]] as const),
  );
  const usedProblemIds = new Set<string>();
  const exactQuestionTarget = explicitRequestedQuestionCount(input.query);
  const pedagogicalQuestionLimit =
    input.constraints.totalMinutes <= 60
      ? minimumQuestionCount(input)
      : input.constraints.totalMinutes <= 120
        ? minimumQuestionCount(input) + 1
        : Math.floor(input.constraints.totalMinutes / 30);
  const automaticQuestionLimit = Math.max(minimumQuestionCount(input), pedagogicalQuestionLimit);
  const maximumQuestionTarget = exactQuestionTarget ?? automaticQuestionLimit;
  const weakEvidence = args.weakEvidence;
  const weakEvidenceById = new Map(weakEvidence.map((item) => [item.id, item] as const));
  const bestWeakEvidence = (problem: (typeof args.problems)[number]) =>
    [...weakEvidence]
      .map((item) => ({ item, score: evidenceProblemScore(item, problem) }))
      .sort((left, right) => right.score - left.score)[0] || null;
  const primaryWeakEvidenceBySession = new Map<string, MemoryReviewPlanEvidence | undefined>();
  const representativeWeakEvidence = weakEvidenceRepresentatives({
    query: input.query,
    items: weakEvidence,
    priorityEvidenceIds: args.priorityEvidenceIds,
  });

  for (const [index, session] of sessions.entries()) {
    const explicit = session.evidenceIds
      .map((evidenceId) => weakEvidenceById.get(evidenceId))
      .find(Boolean);
    const sessionTokens = relevanceTokens(`${session.focus}\n${session.method}\n${session.reason}`);
    const inferred = [...weakEvidence]
      .map((item) => ({ item, score: lexicalScore(item, sessionTokens) }))
      .sort((left, right) => right.score - left.score)[0];
    primaryWeakEvidenceBySession.set(
      session.id,
      representativeWeakEvidence[index % representativeWeakEvidence.length] ||
        explicit ||
        (inferred?.score ? inferred.item : weakEvidence[index % weakEvidence.length]),
    );
  }

  for (const session of sessions) {
    const remainingQuestionCapacity = Math.max(0, maximumQuestionTarget - usedProblemIds.size);
    const requestedCount = Math.min(
      input.constraints.maxQuestionsPerSession,
      session.problemIds.filter((problemId) => problemById.has(problemId)).length,
      remainingQuestionCapacity,
    );
    if (!weakEvidence.length) {
      session.problemIds = session.problemIds
        .filter((problemId) => problemById.has(problemId) && !usedProblemIds.has(problemId))
        .slice(0, requestedCount);
    } else {
      const sessionTokens = relevanceTokens(
        `${session.focus}\n${session.method}\n${session.reason}`,
      );
      const primaryWeak = primaryWeakEvidenceBySession.get(session.id);
      const rankedProblems = [...args.problems]
        .filter((problem) => !usedProblemIds.has(problem.id))
        .map((problem) => {
          const weakScore = primaryWeak ? evidenceProblemScore(primaryWeak, problem) : 0;
          const sessionScore = lexicalScore(problem, sessionTokens);
          const modelBonus = originalProblemIds.get(session.id)?.includes(problem.id) ? 0.25 : 0;
          const timeFitBonus = questionTimeFitScore(problem, input.constraints.totalMinutes);
          return {
            id: problem.id,
            score: weakScore * 4 + sessionScore + modelBonus + timeFitBonus,
          };
        })
        .sort((left, right) => right.score - left.score);
      const directlyGrounded = primaryWeak
        ? rankedProblems.filter((item) => {
            const problem = problemById.get(item.id);
            return Boolean(problem && isDirectEvidenceProblemMatch(primaryWeak, problem));
          })
        : rankedProblems;
      session.problemIds = directlyGrounded.slice(0, requestedCount).map((item) => item.id);
    }
    session.problemIds.forEach((problemId) => usedProblemIds.add(problemId));
  }

  const desiredQuestionCount = Math.min(
    args.problems.length,
    maximumQuestionTarget,
    exactQuestionTarget ?? Math.max(minimumQuestionCount(input), usedProblemIds.size),
  );
  const remainingProblems = [...args.problems].sort((left, right) => {
    const leftScore = bestWeakEvidence(left)?.score || 0;
    const rightScore = bestWeakEvidence(right)?.score || 0;
    return rightScore - leftScore || right.hybridScore - left.hybridScore;
  });
  for (const problem of remainingProblems) {
    if (usedProblemIds.size >= desiredQuestionCount) break;
    if (usedProblemIds.has(problem.id)) continue;
    const target = [...sessions]
      .filter((session) => session.problemIds.length < input.constraints.maxQuestionsPerSession)
      .map((session) => {
        const primaryWeak = primaryWeakEvidenceBySession.get(session.id);
        return {
          session,
          score: primaryWeak ? evidenceProblemScore(primaryWeak, problem) : 0,
          direct: primaryWeak ? isDirectEvidenceProblemMatch(primaryWeak, problem) : true,
        };
      })
      .filter((candidate) => !weakEvidence.length || candidate.direct)
      .sort(
        (left, right) =>
          right.score - left.score ||
          left.session.problemIds.length - right.session.problemIds.length,
      )[0]?.session;
    if (!target) break;
    target.problemIds.push(problem.id);
    target.evidenceIds = uniqueStrings([...target.evidenceIds, `problem:${problem.id}`]);
    usedProblemIds.add(problem.id);
  }

  for (const emptySession of sessions.filter((session) => session.problemIds.length === 0)) {
    const primaryWeak = primaryWeakEvidenceBySession.get(emptySession.id);
    const donor = [...sessions]
      .filter((session) => session.problemIds.length > 1)
      .sort((left, right) => right.problemIds.length - left.problemIds.length)
      .find((session) =>
        session.problemIds.some((problemId) => {
          const problem = problemById.get(problemId);
          return Boolean(
            problem && (!primaryWeak || isDirectEvidenceProblemMatch(primaryWeak, problem)),
          );
        }),
      );
    if (!donor) continue;
    const movableIndex = donor.problemIds.findIndex((problemId) => {
      const problem = problemById.get(problemId);
      return Boolean(
        problem && (!primaryWeak || isDirectEvidenceProblemMatch(primaryWeak, problem)),
      );
    });
    if (movableIndex < 0) continue;
    const [problemId] = donor.problemIds.splice(movableIndex, 1);
    emptySession.problemIds.push(problemId);
  }

  if (input.constraints.totalMinutes <= 30) {
    const shortAssignments = new Map(sessions.map((session) => [session.id, [] as string[]]));
    const assignedShortProblemIds = new Set<string>();
    let madeProgress = true;
    while (assignedShortProblemIds.size < desiredQuestionCount && madeProgress) {
      madeProgress = false;
      for (const session of sessions) {
        const assigned = shortAssignments.get(session.id) || [];
        if (assigned.length >= input.constraints.maxQuestionsPerSession) continue;
        const primaryWeak = primaryWeakEvidenceBySession.get(session.id);
        const candidate = [...args.problems]
          .filter(
            (problem) =>
              problem.type === 'choice' &&
              !assignedShortProblemIds.has(problem.id) &&
              (!primaryWeak || isDirectEvidenceProblemMatch(primaryWeak, problem)),
          )
          .sort((left, right) => {
            if (!primaryWeak) return right.hybridScore - left.hybridScore;
            return (
              evidenceProblemScore(primaryWeak, right) - evidenceProblemScore(primaryWeak, left) ||
              right.hybridScore - left.hybridScore
            );
          })[0];
        if (!candidate) continue;
        assigned.push(candidate.id);
        shortAssignments.set(session.id, assigned);
        assignedShortProblemIds.add(candidate.id);
        madeProgress = true;
        if (assignedShortProblemIds.size >= desiredQuestionCount) break;
      }
    }
    if (assignedShortProblemIds.size === desiredQuestionCount) {
      usedProblemIds.clear();
      for (const session of sessions) {
        session.problemIds = shortAssignments.get(session.id) || [];
        session.problemIds.forEach((problemId) => usedProblemIds.add(problemId));
      }
    }
  } else if (input.constraints.totalMinutes <= 60) {
    const directScore = (problem: (typeof args.problems)[number]) =>
      Math.max(
        ...sessions.map((session) => {
          const primaryWeak = primaryWeakEvidenceBySession.get(session.id);
          return primaryWeak && isDirectEvidenceProblemMatch(primaryWeak, problem)
            ? evidenceProblemScore(primaryWeak, problem)
            : Number.NEGATIVE_INFINITY;
        }),
      );
    const directlyGrounded = [...args.problems]
      .filter((problem) => Number.isFinite(directScore(problem)))
      .sort(
        (left, right) =>
          directScore(right) - directScore(left) || right.hybridScore - left.hybridScore,
      );
    const compactCandidates = [
      ...directlyGrounded
        .filter((problem) => problem.type === 'code' && problem.difficulty !== 'hard')
        .slice(0, 1),
      ...directlyGrounded.filter((problem) => problem.type === 'choice'),
      ...directlyGrounded
        .filter((problem) => problem.type === 'code' && problem.difficulty !== 'hard')
        .slice(1),
      ...directlyGrounded.filter((problem) => problem.type !== 'choice' && problem.type !== 'code'),
      ...directlyGrounded.filter(
        (problem) => problem.type === 'code' && problem.difficulty === 'hard',
      ),
    ];
    const compactSelection = Array.from(
      new Map(compactCandidates.map((problem) => [problem.id, problem] as const)).values(),
    ).slice(0, desiredQuestionCount);
    if (compactSelection.length === desiredQuestionCount) {
      const compactAssignments = new Map(
        sessions.map((session) => [session.id, [] as string[]] as const),
      );
      for (const problem of compactSelection) {
        const target = [...sessions]
          .filter((session) => {
            const primaryWeak = primaryWeakEvidenceBySession.get(session.id);
            return (
              (compactAssignments.get(session.id)?.length || 0) <
                input.constraints.maxQuestionsPerSession &&
              (!primaryWeak || isDirectEvidenceProblemMatch(primaryWeak, problem))
            );
          })
          .sort((left, right) => {
            const load = (session: (typeof sessions)[number]) =>
              (compactAssignments.get(session.id) || []).reduce((sum, problemId) => {
                const assignedProblem = problemById.get(problemId);
                return sum + (assignedProblem ? estimatedQuestionMinutes(assignedProblem) : 0);
              }, 0);
            return load(left) - load(right);
          })[0];
        if (!target) continue;
        compactAssignments.get(target.id)?.push(problem.id);
      }
      if (
        Array.from(compactAssignments.values()).reduce(
          (sum, problemIds) => sum + problemIds.length,
          0,
        ) === desiredQuestionCount
      ) {
        usedProblemIds.clear();
        for (const session of sessions) {
          session.problemIds = compactAssignments.get(session.id) || [];
          session.problemIds.forEach((problemId) => usedProblemIds.add(problemId));
        }
      }
    }
  }

  const selectedTitleKeys = new Set<string>();
  for (const session of sessions) {
    const deduplicatedProblemIds: string[] = [];
    for (const problemId of session.problemIds) {
      const problem = problemById.get(problemId);
      if (!problem) continue;
      const titleKey = compactNaturalText(problem.title);
      if (!selectedTitleKeys.has(titleKey)) {
        selectedTitleKeys.add(titleKey);
        deduplicatedProblemIds.push(problemId);
        continue;
      }
      usedProblemIds.delete(problemId);
      const primaryWeak = primaryWeakEvidenceBySession.get(session.id);
      const replacement = [...args.problems]
        .filter(
          (candidate) =>
            !usedProblemIds.has(candidate.id) &&
            !selectedTitleKeys.has(compactNaturalText(candidate.title)) &&
            (!primaryWeak || isDirectEvidenceProblemMatch(primaryWeak, candidate)),
        )
        .sort((left, right) => {
          if (!primaryWeak) return right.hybridScore - left.hybridScore;
          return (
            evidenceProblemScore(primaryWeak, right) - evidenceProblemScore(primaryWeak, left) ||
            right.hybridScore - left.hybridScore
          );
        })[0];
      if (replacement) {
        deduplicatedProblemIds.push(replacement.id);
        usedProblemIds.add(replacement.id);
        selectedTitleKeys.add(compactNaturalText(replacement.title));
      } else if (exactQuestionTarget !== null) {
        throw new Error(`真实题库无法在不重复题目的前提下满足 ${exactQuestionTarget} 道题。`);
      }
    }
    session.problemIds = deduplicatedProblemIds;
  }

  if (exactQuestionTarget === null) {
    const requiredQuestionCount = minimumQuestionCount(input);
    for (const session of sessions) {
      const windowCap = calendarWindowMinuteCap(session);
      const estimatedSessionQuestions = () =>
        session.problemIds.reduce((sum, problemId) => {
          const problem = problemById.get(problemId);
          return sum + (problem ? estimatedQuestionMinutes(problem) : 0);
        }, 0);
      while (
        estimatedSessionQuestions() > windowCap &&
        usedProblemIds.size > requiredQuestionCount
      ) {
        const removableProblemId = [...session.problemIds].sort((leftId, rightId) => {
          const left = problemById.get(leftId);
          const right = problemById.get(rightId);
          return (
            (right ? estimatedQuestionMinutes(right) : 0) -
            (left ? estimatedQuestionMinutes(left) : 0)
          );
        })[0];
        if (!removableProblemId) break;
        session.problemIds = session.problemIds.filter(
          (problemId) => problemId !== removableProblemId,
        );
        usedProblemIds.delete(removableProblemId);
      }
    }
    const estimatedPlanMinimum = () =>
      sessions.reduce((sum, session) => {
        const questionMinutes = session.problemIds.reduce((questionSum, problemId) => {
          const problem = problemById.get(problemId);
          return questionSum + (problem ? estimatedQuestionMinutes(problem) : 0);
        }, 0);
        return sum + Math.max(10, questionMinutes);
      }, 0);
    while (
      estimatedPlanMinimum() > input.constraints.totalMinutes &&
      usedProblemIds.size > requiredQuestionCount
    ) {
      const removable = sessions
        .flatMap((session) =>
          session.problemIds.map((problemId) => ({
            session,
            problemId,
            problem: problemById.get(problemId),
          })),
        )
        .filter((item) => item.problem)
        .sort((left, right) => {
          const leftCrowded = left.session.problemIds.length > 1 ? 1 : 0;
          const rightCrowded = right.session.problemIds.length > 1 ? 1 : 0;
          return (
            rightCrowded - leftCrowded ||
            estimatedQuestionMinutes(right.problem!) - estimatedQuestionMinutes(left.problem!) ||
            (bestWeakEvidence(left.problem!)?.score || 0) -
              (bestWeakEvidence(right.problem!)?.score || 0)
          );
        })[0];
      if (!removable) break;
      removable.session.problemIds = removable.session.problemIds.filter(
        (problemId) => problemId !== removable.problemId,
      );
      usedProblemIds.delete(removable.problemId);
    }
  }

  for (const session of sessions) {
    const before = originalProblemIds.get(session.id) || [];
    const changed = before.join('|') !== session.problemIds.join('|');
    const selected = session.problemIds
      .map((problemId) => problemById.get(problemId))
      .filter((problem): problem is NonNullable<typeof problem> => Boolean(problem));
    const primary = primaryWeakEvidenceBySession.get(session.id);
    const allMatchPrimary = Boolean(
      primary && selected.every((problem) => isDirectEvidenceProblemMatch(primary, problem)),
    );
    if (changed && selected.length && primary && allMatchPrimary) {
      const titles = selected.map((problem) => `《${problem.title}》`).join('、');
      const primarySkills = new Set(directSkillIds(`${primary.title}\n${primary.excerpt}`));
      const primaryDomain = directEvidenceDomain(`${primary.title}\n${primary.excerpt}`);
      session.focus = `直接修复近期薄弱点：${cleanEvidenceTitle(primary.title)}`;
      session.reason = `近期记录“${cleanEvidenceTitle(primary.title)}”显示：${evidenceFinding(primary)}。本段用 ${titles} 直接复查同一能力，不用已掌握内容凑题量。`;
      session.method = primarySkills.has('recursive-subproblem')
        ? `依次完成 ${titles}；本题统一采用递归解法，不使用显式栈或 DFS/BFS 迭代；先圈出所有 recursive call 的实参，确认它确实移动到 child/subtree，再计算输出或补全代码。`
        : primarySkills.has('representation-invariant')
          ? `依次完成 ${titles}；每题标出 mutation 前后的对象状态，逐条检查表示不变式，并写出阻止非法状态的 guard。`
          : primaryDomain === 'tree-return-composition'
            ? `依次完成 ${titles}；统一采用递归解法，不使用显式栈或 DFS/BFS 迭代；先列出每个 child/subtree 的返回值，再按遍历顺序组合左右分支，最后核对是否遗漏任一分支。`
            : `依次完成 ${titles}；每题先独立写出关键步骤和边界，再依据结果记录一个具体错因。`;
      session.completionSignal = `你能解释每道题怎样检验“${cleanEvidenceTitle(primary.title)}”暴露的问题，并在同类边界下稳定作答。`;
      session.evidenceIds = uniqueStrings([
        ...session.evidenceIds.filter(
          (id) => id.startsWith('calendar:') || id.startsWith('profile:'),
        ),
        primary.id,
      ]);
    } else if (!selected.length) {
      const evidenceLabel = primary ? cleanEvidenceTitle(primary.title) : '本轮证据';
      session.focus = `不新增题：复盘${evidenceLabel}`;
      session.method =
        '不新增题；只根据这条学习证据整理一个具体错因、一个最小反例和一条可复用检查清单。';
      session.reason = primary
        ? `近期记录“${evidenceLabel}”显示：${evidenceFinding(primary)}。本段只做复盘，不声称安排新的题目。`
        : '本段只做证据复盘，不声称安排新的题目。';
      session.completionSignal = '能用自己的话说清一个具体错因，并写出下一次可直接执行的检查步骤。';
      session.evidenceIds = uniqueStrings([
        ...session.evidenceIds.filter((id) => !id.startsWith('problem:')),
        ...(primary ? [primary.id] : []),
      ]);
    }
  }

  const baseMinutes = 10;
  const minuteStep = input.constraints.totalMinutes % 5 === 0 ? 5 : 1;
  const requestedMinutes = sessions.map((session) => session.minutes);
  const minimumMinutes = sessions.map((session) => {
    const questionMinutes = session.problemIds.reduce((sum, problemId) => {
      const problem = problemById.get(problemId);
      return sum + (problem ? estimatedQuestionMinutes(problem) : 0);
    }, 0);
    const rawMinimum = Math.max(baseMinutes, questionMinutes);
    return Math.ceil(rawMinimum / minuteStep) * minuteStep;
  });
  const minimumMinuteTotal = minimumMinutes.reduce((sum, value) => sum + value, 0);
  if (minimumMinuteTotal > input.constraints.totalMinutes) {
    throw new Error(
      `按题型与难度估算至少需要 ${minimumMinuteTotal} 分钟，但用户只有 ${input.constraints.totalMinutes} 分钟；不会生成无法执行的计划。`,
    );
  }
  const weights = requestedMinutes.map((value) => Math.max(1, value));
  const sessionMinuteCaps = sessions.map(calendarWindowMinuteCap);
  const impossibleWindowIndex = minimumMinutes.findIndex(
    (value, index) => value > sessionMinuteCaps[index],
  );
  if (impossibleWindowIndex >= 0) {
    throw new Error(
      `第 ${impossibleWindowIndex + 1} 个复习段至少需要 ${minimumMinutes[impossibleWindowIndex]} 分钟，但引用的日历窗口只有 ${sessionMinuteCaps[impossibleWindowIndex]} 分钟。`,
    );
  }
  const normalizedMinutes = [...minimumMinutes];
  let remaining = input.constraints.totalMinutes - minimumMinuteTotal;
  while (remaining > 0) {
    const nextIncrement = Math.min(minuteStep, remaining);
    const targetIndex = sessions
      .map((_, index) => index)
      .filter((index) => normalizedMinutes[index] + nextIncrement <= sessionMinuteCaps[index])
      .sort((left, right) => {
        const leftExtra = normalizedMinutes[left] - minimumMinutes[left];
        const rightExtra = normalizedMinutes[right] - minimumMinutes[right];
        return weights[right] / (rightExtra + 1) - weights[left] / (leftExtra + 1) || left - right;
      })[0];
    if (targetIndex === undefined) {
      throw new Error('所有复习段都受日历窗口限制，无法容纳用户给定的总复习时长。');
    }
    normalizedMinutes[targetIndex] += nextIncrement;
    remaining -= nextIncrement;
  }

  if (useAbsoluteClock && /未来\s*三天|未来3天/.test(input.query)) {
    const deadlineEvent = [...input.sources.calendar]
      .filter((item) => /考试|截止|作业|exam|deadline/i.test(item.title))
      .sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt))[0];
    if (deadlineEvent) {
      const deadlineDate = calendarLocalTime(deadlineEvent.startsAt, deadlineEvent.timezone)
        .slice(0, 10)
        .replaceAll('/', '-');
      const deadlineDay = Date.parse(`${deadlineDate}T12:00:00Z`);
      const lastPlanningDate = new Date(deadlineDay - 86_400_000).toISOString().slice(0, 10);
      for (const [index, session] of sessions.entries()) {
        if (session.date < deadlineDate) continue;
        session.date = lastPlanningDate;
        const previousEndMinute = sessions.slice(0, index).reduce((latest, previous, prevIndex) => {
          if (previous.date !== lastPlanningDate) return latest;
          const match = previous.startTime.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
          if (!match) return latest;
          return Math.max(
            latest,
            Number(match[1]) * 60 + Number(match[2]) + normalizedMinutes[prevIndex],
          );
        }, 20 * 60);
        const startMinute = previousEndMinute + 10;
        if (startMinute + normalizedMinutes[index] >= 24 * 60) {
          throw new Error('考试前三天的可用时间不足以容纳全部复习段。');
        }
        session.startTime = `${String(Math.floor(startMinute / 60)).padStart(2, '0')}:${String(
          startMinute % 60,
        ).padStart(2, '0')}`;
      }
    }
  }
  if (useAbsoluteClock) {
    for (let index = 1; index < sessions.length; index += 1) {
      const previous = sessions[index - 1];
      const current = sessions[index];
      if (previous.date !== current.date) continue;
      const previousMatch = previous.startTime.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      const currentMatch = current.startTime.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      if (!previousMatch || !currentMatch) continue;
      const previousEnd =
        Number(previousMatch[1]) * 60 + Number(previousMatch[2]) + normalizedMinutes[index - 1];
      const currentStart = Number(currentMatch[1]) * 60 + Number(currentMatch[2]);
      if (currentStart >= previousEnd) continue;
      const shiftedStart = previousEnd + 10;
      if (shiftedStart + normalizedMinutes[index] >= 24 * 60) {
        throw new Error('同一天的复习段在时长归一化后无法排成不重叠时间线。');
      }
      current.startTime = `${String(Math.floor(shiftedStart / 60)).padStart(2, '0')}:${String(
        shiftedStart % 60,
      ).padStart(2, '0')}`;
    }
  }

  let elapsedMinutes = 0;
  return sessions.map((session, index) => {
    const minutes = normalizedMinutes[index];
    const problemEvidenceIds = session.problemIds.map((problemId) => `problem:${problemId}`);
    const evidenceIds = uniqueStrings([
      ...session.evidenceIds.filter((id) => !id.startsWith('problem:')),
      ...problemEvidenceIds,
    ]);
    const questions: MemoryReviewPlanQuestion[] = session.problemIds.map((problemId) => {
      const problem = problemById.get(problemId);
      if (!problem || !problem.href) {
        throw new Error(`无法把题库题 ${problemId} 解析为可作答链接。`);
      }
      const primary = primaryWeakEvidenceBySession.get(session.id);
      const matched =
        primary && isDirectEvidenceProblemMatch(primary, problem)
          ? { item: primary, score: evidenceProblemScore(primary, problem) }
          : bestWeakEvidence(problem);
      const questionEvidenceIds = uniqueStrings([
        ...(matched && isDirectEvidenceProblemMatch(matched.item, problem)
          ? [matched.item.id]
          : session.evidenceIds),
        `problem:${problemId}`,
      ]);
      return {
        problemId,
        title: problem.title,
        href: problem.href,
        type: problem.type,
        difficulty: problem.difficulty,
        tags: problem.tags,
        reason: studentFacingQuestionReason(problem, `${session.focus}\n${session.reason}`),
        evidenceIds: questionEvidenceIds,
      };
    });
    const normalizedDate = useAbsoluteClock ? session.date : input.today;
    let normalizedStartTime = useAbsoluteClock
      ? session.startTime
      : `开始后 ${elapsedMinutes} 分钟`;
    if (useAbsoluteClock) {
      const proposedStart = Date.parse(`${normalizedDate}T${session.startTime}:00`);
      const containingStudyWindow = input.sources.calendar.find((item) => {
        if (!item.endsAt || !/(?:复习|准备|学习|study|review|prep)/i.test(item.title)) {
          return false;
        }
        const localStart = Date.parse(
          calendarLocalTime(item.startsAt, item.timezone).replaceAll('/', '-').replace(' ', 'T'),
        );
        const localEnd = Date.parse(
          calendarLocalTime(item.endsAt, item.timezone).replaceAll('/', '-').replace(' ', 'T'),
        );
        return (
          [proposedStart, localStart, localEnd].every(Number.isFinite) &&
          proposedStart >= localStart &&
          proposedStart < localEnd &&
          proposedStart + minutes * 60_000 > localEnd &&
          minutes * 60_000 <= localEnd - localStart
        );
      });
      if (containingStudyWindow) {
        normalizedStartTime = roundClockToFiveMinutes(
          calendarLocalTime(containingStudyWindow.startsAt, containingStudyWindow.timezone).slice(
            -5,
          ),
        );
      }
    }
    const dateTimestamp = Date.parse(`${normalizedDate}T00:00:00`);
    const todayTimestamp = Date.parse(`${input.today}T00:00:00`);
    const dayDistance =
      Number.isFinite(dateTimestamp) && Number.isFinite(todayTimestamp)
        ? Math.round((dateTimestamp - todayTimestamp) / 86_400_000)
        : null;
    const dayLabel =
      dayDistance === 0
        ? '今天'
        : dayDistance === 1
          ? '明天'
          : dayDistance === 2
            ? '后天'
            : dayDistance !== null && dayDistance > 2
              ? `${dayDistance}天后`
              : session.dayLabel;
    const normalized = {
      ...session,
      id: `session-${index + 1}`,
      dayLabel,
      date: normalizedDate,
      startTime: normalizedStartTime,
      minutes,
      focus: studentFacingTopic(`${session.focus}\n${session.method}\n${session.reason}`),
      method: session.method.replace(/前两次/g, '近期练习').replace(/白天做过/g, '近期做过'),
      reason: session.reason.replace(/前两次/g, '近期练习').replace(/白天做过/g, '近期做过'),
      evidenceIds,
      questions,
      questionCount: questions.length,
    };
    elapsedMinutes += minutes;
    return normalized;
  });
}

function roundClockToFiveMinutes(value: string) {
  const match = value.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return value;
  const totalMinutes = Number(match[1]) * 60 + Number(match[2]);
  const roundedMinutes = Math.min(23 * 60 + 55, Math.ceil(totalMinutes / 5) * 5);
  return `${String(Math.floor(roundedMinutes / 60)).padStart(2, '0')}:${String(
    roundedMinutes % 60,
  ).padStart(2, '0')}`;
}
