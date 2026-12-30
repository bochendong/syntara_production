import { z } from 'zod';
import type {
  MemoryReviewPlanEvidence,
  MemoryReviewPlanResponse,
} from '@/features/qa/test-center/memory/memory-review-plan-types';
import {
  type GeneratedPlan,
  calendarLocalTime,
  requestSchema,
  readPlanSchema,
  uniqueStrings,
} from './review-plan-input';
import { directEvidenceDomain } from './review-plan-evidence';

export function cleanEvidenceTitle(value: string) {
  return value.replace(
    /\s*·\s*(?:failed|partial|incorrect|needs[_ -]?review|未通过|部分正确|失败)\s*$/i,
    '',
  );
}

function cleanUserFacingEvidence(value: string) {
  return value
    .replace(/(?:来源题目|真实 CSC148 题号|题目记录标识)：[^；。\n]+[；。]?/gi, '')
    .replace(/\b(?:local|fixture)_problem_[a-z0-9_-]+\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[；;，,。\s]+|[；;，,。\s]+$/g, '')
    .trim();
}

export function evidenceFinding(item: MemoryReviewPlanEvidence) {
  const feedback = item.excerpt.match(/反馈：([^；]+)/)?.[1]?.trim();
  if (feedback) return cleanUserFacingEvidence(feedback);
  return cleanUserFacingEvidence(
    item.excerpt
      .replace(/(?:真实 CSC148 题号|题目记录标识)：[^；]+；?/g, '')
      .replace(/知识点：[^；]+；?/g, '')
      .replace(/得分：[^；]+；?/g, '')
      .trim(),
  );
}

export function groundedPriorities(
  priorities: GeneratedPlan['priorities'],
  weakEvidence: MemoryReviewPlanEvidence[],
): GeneratedPlan['priorities'] {
  if (!weakEvidence.length) return priorities;
  const weakIds = new Set(weakEvidence.map((item) => item.id));
  const grounded = priorities.filter((priority) =>
    priority.evidenceIds.some((evidenceId) => weakIds.has(evidenceId)),
  );
  if (grounded.length) return grounded;
  return weakEvidence.slice(0, 3).map((item) => ({
    concept: cleanEvidenceTitle(item.title),
    reason: evidenceFinding(item),
    evidenceIds: [item.id],
  }));
}

function compactChineseSpacing(value: string) {
  let result = value;
  for (let pass = 0; pass < 3; pass += 1) {
    result = result.replace(/([\u3400-\u9fff])\s+([\u3400-\u9fff])/g, '$1$2');
  }
  return result;
}

function shortenNaturalText(value: string, maximumLength: number) {
  const compact = value
    .replace(/\s+/g, ' ')
    .replace(/。[；;]/g, '；')
    .replace(/；{2,}/g, '；')
    .trim();
  if (compact.length <= maximumLength) return compact;
  const candidate = compact.slice(0, maximumLength + 1);
  const boundary = Math.max(
    candidate.lastIndexOf('；'),
    candidate.lastIndexOf('。'),
    candidate.lastIndexOf('，'),
    candidate.lastIndexOf(','),
  );
  return `${candidate.slice(0, boundary >= Math.floor(maximumLength * 0.55) ? boundary : maximumLength).trim()}…`;
}

export function studentFacingTopic(value: string) {
  const domain = directEvidenceDomain(value);
  if (domain === 'recursive-subproblem') return '树递归：每次调用都进入更小的子树';
  if (domain === 'tree-return-composition') return '树遍历：完整合并左右分支结果';
  if (domain === 'representation-invariant') return '表示不变式：修改对象后重新检查合法状态';
  if (domain === 'aliasing-copy') return '浅拷贝、深拷贝与共享引用';
  if (domain === 'abstract-contract') return '抽象与接口契约';
  if (domain === 'complexity-bound') return '复杂度与最坏情况边界';
  if (domain === 'boundary-proof') return '边界情况与正确性检查';
  return shortenNaturalText(
    value
      .replace(/^直接修复近期薄弱点[:：]\s*/i, '')
      .replace(/^稳定薄弱点[:：]\s*/i, '')
      .replace(/^不新增题[:：]\s*复盘\s*/i, '错因复盘：')
      .replace(/\s*·\s*(?:阶段|练习)\s*\d+\s*$/i, '')
      .replace(/^短期学习状态$/i, '当前最需要加固的知识点'),
    48,
  );
}

export function studentFacingQuestionReason(
  problem: { title: string; type: string; difficulty: string; question: string },
  evidenceText: string,
) {
  const topic = studentFacingTopic(evidenceText);
  const domain = directEvidenceDomain(evidenceText);
  const statement = `${problem.title}\n${problem.question}`;
  if (/初始化与表示不变式/.test(problem.title)) {
    return '逐步追踪对象状态的变化，检查每次赋值后表示不变式是否仍成立。';
  }
  if (/BankAccount[\s\S]*(?:deposit|withdraw)/i.test(statement)) {
    return '亲手完成 deposit 和 withdraw，检查每次修改后 balance 仍满足表示不变式。';
  }
  if (/find_max_using_acc/i.test(statement)) {
    if (domain === 'tree-return-composition') {
      return '列出每个子节点返回的最大值，再合并结果，检查是否漏掉任何分支。';
    }
    return '沿 find_max_using_acc 的调用顺序标出每次传入的子节点，检查递归参数是否真的变小。';
  }
  if (/check_height/i.test(statement)) {
    if (domain === 'tree-return-composition') {
      return '列出每个 child 返回的高度，再做 max 合并，检查是否遗漏一支。';
    }
    return '沿 check_height 的 child 参数逐层追踪树高，检查每次调用是否进入更小子树。';
  }
  if (/inorder[\s\S]*preorder[\s\S]*postorder/i.test(statement)) {
    if (domain === 'tree-return-composition') {
      return '分别写出左右子树的返回字符串，再按遍历顺序完整合并。';
    }
    return '亲手写三种遍历，并逐次检查递归调用是否传入 _left 或 _right。';
  }
  const task = shortenNaturalText(
    problem.title.replace(/^(?:编程题|选择题|代码追踪|简答题)[:：]\s*/i, ''),
    30,
  );
  if (problem.type === 'code') {
    return `亲手完成“${task}”，检查你能否真正做到“${topic}”。`;
  }
  if (problem.type === 'choice') {
    return `判断“${task}”各选项的依据，检查你是否真正理解“${topic}”。`;
  }
  return `用“${task}”这道${problem.difficulty === 'hard' ? '综合' : '短'}题检查“${topic}”。`;
}

function studentFacingMethod(value: string) {
  return shortenNaturalText(
    compactChineseSpacing(
      value
        .replace(/^依次完成\s+[\s\S]*?[；;]/, '')
        .replace(/recursive call/gi, '递归调用')
        .replace(/child\/subtree/gi, '子节点或子树')
        .replace(/recursive subproblem/gi, '递归子问题')
        .replace(/base case/gi, '终止条件')
        .replace(/mutation/gi, '修改对象')
        .replace(/aliasing/gi, '共享引用')
        .replace(/guard/gi, '防护条件')
        .replace(/Representation Invariants?/gi, '表示不变式')
        .replace(/\bRI\b/g, '表示不变式')
        .replace(/不新增题[；;]\s*/g, ''),
    ),
    118,
  );
}

function studentFacingReason(value: string) {
  return shortenNaturalText(
    compactChineseSpacing(
      value
        .replace(/^近期记录“[^”]+”显示[:：]\s*/i, '')
        .replace(/[；;。]\s*候选题里[\s\S]*$/i, '')
        .replace(/本段用[\s\S]*$/i, '')
        .replace(/本段只做[\s\S]*$/i, '')
        .replace(/下一教学动作[:：]/g, '建议：')
        .replace(/recursive call/gi, '递归调用')
        .replace(/child\/subtree/gi, '子节点或子树')
        .replace(/recursive subproblem/gi, '递归子问题')
        .replace(/base case/gi, '终止条件')
        .replace(/mutation/gi, '修改对象')
        .replace(/aliasing/gi, '共享引用')
        .replace(/guard/gi, '防护条件')
        .replace(/Representation Invariants?/gi, '表示不变式')
        .replace(/\bRI\b/g, '表示不变式'),
    ),
    82,
  );
}

function studentFacingCalendarTime(startsAt: string, timezone: string) {
  const [date = '', time = ''] = calendarLocalTime(startsAt, timezone).split(' ');
  const [, month = '', day = ''] = date.split('/');
  if (!month || !day || !time) return date || time;
  return `${Number(month)}月${Number(day)}日 ${time}`;
}

function studentFacingSessionStart(
  session: MemoryReviewPlanResponse['plan']['sessions'][number],
  index: number,
) {
  if (/^开始后\s*0\s*分钟$/.test(session.startTime)) return '现在开始';
  if (/^开始后\s*\d+\s*分钟$/.test(session.startTime)) return index === 0 ? '现在开始' : '接着';
  return `${session.dayLabel} ${session.startTime}`;
}

export function buildUserMessage(args: {
  input: z.infer<typeof requestSchema>;
  readPlan: z.infer<typeof readPlanSchema>;
  evidence: MemoryReviewPlanEvidence[];
  title: string;
  priorities: GeneratedPlan['priorities'];
  sessions: MemoryReviewPlanResponse['plan']['sessions'];
}) {
  const calledTools = new Set(args.readPlan.calls.map((call) => call.toolId));
  const scheduleEvidenceSourceIds = new Set(
    args.evidence.filter((item) => item.sourceType === 'schedule').map((item) => item.sourceId),
  );
  const citedScheduleSourceIds = new Set(
    args.sessions
      .flatMap((session) => session.evidenceIds)
      .filter((evidenceId) => evidenceId.startsWith('calendar:'))
      .map((evidenceId) => evidenceId.slice('calendar:'.length)),
  );
  const relevantCalendar = args.input.sources.calendar
    .filter((item) => scheduleEvidenceSourceIds.has(item.id) && citedScheduleSourceIds.has(item.id))
    .sort((left, right) => {
      const priority = (title: string) => (/考试|截止|作业|exam|deadline/i.test(title) ? 0 : 1);
      return (
        priority(left.title) - priority(right.title) ||
        Date.parse(left.startsAt) - Date.parse(right.startsAt)
      );
    })[0];
  const totalMinutes = args.sessions.reduce((sum, session) => sum + session.minutes, 0);
  const totalQuestions = args.sessions.reduce(
    (sum, session) => sum + (session.questions?.length || 0),
    0,
  );
  const firstActionSession =
    args.sessions.find((session) => (session.questions?.length || 0) > 0) || args.sessions[0];
  const firstQuestion = firstActionSession?.questions?.[0];
  const firstAction = firstActionSession
    ? `${studentFacingSessionStart(firstActionSession, args.sessions.indexOf(firstActionSession))}先${
        firstQuestion
          ? `做《${firstQuestion.title}》`
          : studentFacingMethod(firstActionSession.method)
      }（${firstActionSession.minutes} 分钟）`
    : '现在开始复习';
  const lines: string[] = [];
  if (relevantCalendar) {
    const eventKind = /考试|exam/i.test(relevantCalendar.title) ? '考试' : '截止';
    lines.push(
      `${eventKind}：${relevantCalendar.title}，${studentFacingCalendarTime(relevantCalendar.startsAt, relevantCalendar.timezone)}。因此复习会在${eventKind}前完成；${firstAction}。整份计划共 ${totalMinutes} 分钟、${totalQuestions} 道题。`,
    );
  } else {
    lines.push(`${firstAction}。整份计划共 ${totalMinutes} 分钟、${totalQuestions} 道题。`);
  }
  const priorityTopics = uniqueStrings(
    args.sessions.map((session) =>
      studentFacingTopic(`${session.focus}\n${session.method}\n${session.reason}`),
    ),
  ).slice(0, 3);
  if (priorityTopics.length) lines.push(`这轮先解决：${priorityTopics.join('；')}。`);
  if (/避开.{0,12}基础递归|基础递归.{0,12}(?:已经|已)掌握/.test(args.input.query)) {
    lines.push('基础递归已经掌握，这次不再安排。');
  }
  const onlyRecentAttemptsAndBank =
    calledTools.size === 2 &&
    calledTools.has('search_problem_attempts') &&
    calledTools.has('search_problem_bank');
  if (onlyRecentAttemptsAndBank) {
    lines.push('这轮只根据你最近的作答和真实题库安排，不使用日历、长期记忆或课程笔记。');
  } else if (calledTools.has('read_calendar') && !relevantCalendar) {
    lines.push('日历里没有相关考试或截止事项，所以这次只按你给出的可用时间安排。');
  }
  const explainedTopics = new Set<string>();
  const explainedMethods = new Set<string>();
  for (const [index, session] of args.sessions.entries()) {
    const topic = studentFacingTopic(`${session.focus}\n${session.method}\n${session.reason}`);
    const sessionLines = [
      `• ${studentFacingSessionStart(session, index)}｜${session.minutes} 分钟｜${topic}`,
    ];
    if (session.questions?.length) {
      sessionLines.push(
        `  题目：${session.questions.map((question) => `《${question.title}》`).join('、')}`,
      );
    } else {
      sessionLines.push(`  任务：围绕“${topic}”整理一个错因、一个最小反例和一条检查规则`);
    }
    if (session.questions?.length && !explainedMethods.has(topic)) {
      sessionLines.push(`  做法（${topic}）：${studentFacingMethod(session.method)}`);
      explainedMethods.add(topic);
    }
    if (!explainedTopics.has(topic)) {
      const reason = studentFacingReason(session.reason);
      if (reason) sessionLines.push(`  原因：${reason}`);
      explainedTopics.add(topic);
    }
    lines.push(sessionLines.join('\n'));
  }
  if (
    calledTools.has('search_notebooks') &&
    !args.evidence.some((item) => item.sourceType === 'notebook')
  ) {
    lines.push('课程笔记里没有找到与本轮重点直接相关的内容，因此没有拿无关材料支撑安排。');
  }
  if (totalQuestions > 0) {
    lines.push('每道题旁都有“做这道题”按钮，点击即可开始。每题只记录一个最关键错因。');
  }
  return lines.join('\n\n');
}
