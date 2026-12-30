import { z } from 'zod';
import {
  MEMORY_REVIEW_PLAN_TOOL_IDS,
  type MemoryReviewPlanToolCall,
  type MemoryReviewPlanEvidence,
  type MemoryReviewPlanResponse,
  type MemoryReviewPlanToolTrace,
} from '@/features/qa/test-center/memory/memory-review-plan-types';

const calendarSchema = z.object({
  id: z.string().trim().min(1).max(240),
  title: z.string().trim().min(1).max(500),
  startsAt: z.string().trim().min(1).max(80),
  endsAt: z.string().trim().max(80).nullable(),
  timezone: z.string().trim().min(1).max(100),
  status: z.string().trim().min(1).max(80),
});

const memorySchema = z.object({
  id: z.string().trim().min(1).max(240),
  title: z.string().trim().min(1).max(500),
  text: z.string().trim().min(1).max(12_000),
  kind: z.string().trim().min(1).max(120),
  scope: z.string().trim().min(1).max(80),
  status: z.string().trim().min(1).max(80),
  updatedAt: z.number(),
});

const attemptSchema = z.object({
  id: z.string().trim().min(1).max(240),
  problemId: z.string().trim().min(1).max(240),
  problemTitle: z.string().trim().min(1).max(500),
  concept: z.string().trim().min(1).max(300),
  status: z.string().trim().min(1).max(80),
  score: z.number(),
  maxScore: z.number().nullable(),
  feedback: z.string().trim().max(8_000),
  createdAt: z.number(),
});

const notebookSchema = z.object({
  id: z.string().trim().min(1).max(240),
  title: z.string().trim().min(1).max(500),
  content: z.string().trim().min(1).max(30_000),
  updatedAt: z.number(),
});

export const requestSchema = z.object({
  action: z.literal('generate_review_plan'),
  user: z.object({
    id: z
      .string()
      .trim()
      .regex(/^memory-test-[a-z0-9_-]{1,120}$/i),
    name: z.string().trim().min(1).max(200),
    courseCode: z.literal('CSC148'),
    learnerProfile: z.unknown(),
    studyHabit: z.unknown(),
  }),
  query: z.string().trim().min(1).max(4_000),
  today: z.string().trim().min(1).max(40),
  constraints: z.object({
    totalMinutes: z.number().int().min(15).max(360),
    maxSessions: z.number().int().min(1).max(8),
    maxQuestionsPerSession: z.number().int().min(1).max(8),
  }),
  sources: z.object({
    calendar: z.array(calendarSchema).max(80),
    memories: z.array(memorySchema).max(120),
    attempts: z.array(attemptSchema).max(240),
    notebooks: z.array(notebookSchema).max(20),
  }),
});

const plannedToolCallSchema = z.object({
  toolId: z.enum(MEMORY_REVIEW_PLAN_TOOL_IDS),
  reason: z.string().trim().min(1).max(800),
  query: z.string().trim().min(1).max(800).nullable(),
  limit: z.number().int().min(1).max(32),
});

export const readPlanSchema = z
  .object({
    reasoning: z.array(z.string().trim().min(1).max(800)).min(1).max(10),
    calls: z.array(plannedToolCallSchema).min(1).max(MEMORY_REVIEW_PLAN_TOOL_IDS.length),
  })
  .superRefine((plan, context) => {
    const ids = plan.calls.map((call) => call.toolId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['calls'],
        message: 'Each read tool can be called at most once.',
      });
    }
  });

export function excerpt(value: string, limit = 1_000) {
  const normalized = value.trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

export function calendarLocalTime(value: string, timezone: string) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(timestamp);
  } catch {
    return value;
  }
}

export function compactNaturalText(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.,，。:：;；!?！？、/\\()[\]{}'"“”‘’·—_-]+/g, '');
}

export function parseSmallHumanNumber(value: string): number | null {
  const normalized = value.normalize('NFKC');
  if (/^\d+$/.test(normalized)) return Number(normalized);
  const digitByCharacter: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (normalized === '十') return 10;
  if (normalized.startsWith('十')) return 10 + (digitByCharacter[normalized[1]] || 0);
  if (normalized.endsWith('十')) return (digitByCharacter[normalized[0]] || 0) * 10;
  if (normalized.includes('十')) {
    const [tens, ones] = normalized.split('十');
    return (digitByCharacter[tens] || 0) * 10 + (digitByCharacter[ones] || 0);
  }
  return digitByCharacter[normalized] ?? null;
}

export function calendarUserFacingFacts(
  item: z.infer<typeof calendarSchema>,
  today: string,
): string[] {
  const timestamp = Date.parse(item.startsAt);
  if (!Number.isFinite(timestamp)) return [item.title];
  try {
    const parts = new Intl.DateTimeFormat('zh-CN', {
      timeZone: item.timezone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(timestamp);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((itemPart) => itemPart.type === type)?.value || '';
    const year = part('year');
    const month = Number(part('month'));
    const day = Number(part('day'));
    const hour = Number(part('hour'));
    const minute = Number(part('minute'));
    const paddedMonth = String(month).padStart(2, '0');
    const paddedDay = String(day).padStart(2, '0');
    const paddedHour = String(hour).padStart(2, '0');
    const paddedMinute = String(minute).padStart(2, '0');
    const dateFacts = [
      `${month}月${day}日`,
      `${month}月${day}号`,
      `${year}-${paddedMonth}-${paddedDay}`,
      `${month}/${day}`,
    ];
    const clockFacts = [
      `${hour}点`,
      `${hour}时`,
      `${hour}:${paddedMinute}`,
      `${paddedHour}:${paddedMinute}`,
    ];
    const todayTimestamp = Date.parse(`${today}T00:00:00`);
    const eventDayTimestamp = Date.parse(`${year}-${paddedMonth}-${paddedDay}T00:00:00`);
    const dayDistance =
      Number.isFinite(todayTimestamp) && Number.isFinite(eventDayTimestamp)
        ? Math.round((eventDayTimestamp - todayTimestamp) / 86_400_000)
        : null;
    const relativeFact =
      dayDistance === 0
        ? '今天'
        : dayDistance === 1
          ? '明天'
          : dayDistance === 2
            ? '后天'
            : dayDistance !== null && dayDistance > 0
              ? `${dayDistance}天后`
              : null;
    return Array.from(
      new Set([item.title, ...dateFacts, ...clockFacts, relativeFact].filter(Boolean) as string[]),
    );
  } catch {
    return [item.title];
  }
}

export function inventoryPrompt(input: z.infer<typeof requestSchema>, problemCount: number) {
  return [
    `用户自然语言请求：${input.query}`,
    `今天：${input.today}`,
    `课程：${input.user.courseCode}`,
    `可用数据数量：全局用户资料 1，日历 ${input.sources.calendar.length}，CSC148 学习记忆 ${input.sources.memories.length}，CSC148 作答 ${input.sources.attempts.length}，CSC148 课程笔记 ${input.sources.notebooks.length}，CSC148 真实题库 ${problemCount}。`,
    `可用总时间：${input.constraints.totalMinutes} 分钟；计划必须完整使用这段时间；最多 ${input.constraints.maxSessions} 个 session；每次最多 ${input.constraints.maxQuestionsPerSession} 题。`,
    '',
    '决定是否调用以下读取工具。只调用确实能改变计划的工具；尊重用户明确说“不读取”的来源。',
    '- read_user_profile：读取不按课程隔离的基本学习资料与通用学习习惯。',
    '- read_calendar：读取精确日程与截止时间。',
    '- search_learning_memory：检索掌握、薄弱、原因和下一教学动作。',
    '- search_problem_attempts：检索近期做题、错题和评分反馈。',
    '- search_problem_bank：对 CSC148 真实题库执行 RAG；只要用户要求出题、选题、做题或安排练习，就必须调用，不能自行生成题目。',
    '- search_notebooks：检索课程笔记与课程特有答题契约；只有请求课程标准、模板或资料依据时调用。',
    'query 写该工具自己的检索词；不需要检索词时填 null。limit 表示需要读取到什么深度。',
  ].join('\n');
}

export function planOutputSchema(evidenceIds: string[], problemIds: string[]) {
  const evidenceIdSchema = z.enum(evidenceIds as [string, ...string[]]);
  const problemIdsSchema = problemIds.length
    ? z.array(z.enum(problemIds as [string, ...string[]])).max(8)
    : z.array(z.string()).max(0);
  return z.object({
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1).max(2_000),
    deadlineSummary: z.string().trim().min(1).max(1_000),
    priorities: z
      .array(
        z.object({
          concept: z.string().trim().min(1).max(240),
          reason: z.string().trim().min(1).max(1_000),
          evidenceIds: z.array(evidenceIdSchema).min(1).max(10),
        }),
      )
      .min(1)
      .max(6),
    sessions: z
      .array(
        z.object({
          id: z
            .string()
            .trim()
            .regex(/^session-[1-8]$/),
          dayLabel: z.string().trim().min(1).max(100),
          date: z.string().trim().min(1).max(40),
          startTime: z.string().trim().min(1).max(40),
          minutes: z.number().int().min(10).max(180),
          focus: z.string().trim().min(1).max(300),
          method: z.string().trim().min(1).max(1_500),
          reason: z.string().trim().min(1).max(1_500),
          evidenceIds: z.array(evidenceIdSchema).min(1).max(12),
          problemIds: problemIdsSchema,
          questionCount: z.number().int().min(0).max(8),
          completionSignal: z.string().trim().min(1).max(1_000),
        }),
      )
      .min(1)
      .max(8),
    warnings: z.array(z.string().trim().min(1).max(1_000)).max(8),
  });
}

export type GeneratedPlan = z.infer<ReturnType<typeof planOutputSchema>>;

export function uniqueStrings(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function queryClauses(query: string) {
  return query
    .split(/[，。！？；;,.!?\n]+/)
    .map((clause) => clause.trim())
    .filter(Boolean);
}

function queryForbidsQuestions(query: string) {
  return queryClauses(query).some((clause) => {
    if (
      /不是(?:不要|不需要|无需|不能|不想).{0,6}(?:出题|选题|做题|练习题|给.{0,3}题)/.test(clause)
    ) {
      return false;
    }
    return /(?:不要|不需要|无需|别|禁止|先不|暂不|这次不|不想|不能|不)(?:再|先|要|需要|用)?(?:给我|给|安排|生成|选择|选|出|做)?(?:任何|新的|额外的|练习)?(?:[0-9一二三四五六七八九十]+\s*道)?(?:题目|题|练习题|做题|出题|选题)/.test(
      clause,
    );
  });
}

function queryForbidsProblemBank(query: string) {
  return queryClauses(query).some((clause) => {
    if (/不是(?:不要|不需要|无需|不能|不想).{0,5}(?:读取|检索|查看|看|用|使用)?题库/.test(clause)) {
      return false;
    }
    return /(?:不要|不需要|无需|别|禁止|先不|暂不|这次不|不想|不能|不)(?:再|先|要|需要)?(?:读取|检索|查看|看|用|使用)?题库/.test(
      clause,
    );
  });
}

export function queryRequestsQuestions(query: string) {
  if (queryForbidsQuestions(query) || queryForbidsProblemBank(query)) return false;
  return /题库|(?:出|做|选|安排|给我).{0,12}(?:题|练习)|(?:题|练习).{0,12}(?:安排|计划)/.test(
    query,
  );
}

export function explicitRequestedQuestionCount(query: string): number | null {
  if (queryForbidsQuestions(query)) return null;
  const counts = Array.from(
    query.matchAll(/([0-9一二三四五六七八九十]+)\s*道(?:真实)?(?:题|练习)/g),
  )
    .map((match) => parseSmallHumanNumber(match[1]))
    .filter((value): value is number => value !== null && value > 0);
  return counts.length ? Math.max(...counts) : null;
}

export function minimumQuestionCount(input: z.infer<typeof requestSchema>) {
  if (!queryRequestsQuestions(input.query)) return 0;
  const explicit = explicitRequestedQuestionCount(input.query);
  if (explicit !== null) return explicit;
  return Math.min(3, Math.max(2, Math.floor(input.constraints.totalMinutes / 15)));
}

export function ensureExplicitSourceReads(
  input: z.infer<typeof requestSchema>,
  rawPlan: z.infer<typeof readPlanSchema>,
): z.infer<typeof readPlanSchema> {
  const negativeClauses = queryClauses(input.query).filter((clause) =>
    /不要|不需要|无需|别|禁止|不读取|不检索|不查看|不用/.test(clause),
  );
  const positiveText = queryClauses(input.query)
    .filter((clause) => !negativeClauses.includes(clause))
    .join('；');
  const forbidden = new Set<MemoryReviewPlanToolCall['toolId']>();
  for (const clause of negativeClauses) {
    if (/全局|个人资料|用户资料|学习习惯/.test(clause)) forbidden.add('read_user_profile');
    if (/日历|日程/.test(clause)) forbidden.add('read_calendar');
    if (/学习记忆|长期记忆|课程记忆/.test(clause)) {
      forbidden.add('search_learning_memory');
    }
    if (/做题记录|作答记录|错题/.test(clause)) forbidden.add('search_problem_attempts');
    if (/课程笔记|笔记本|课程资料/.test(clause)) forbidden.add('search_notebooks');
    if (/题库/.test(clause)) forbidden.add('search_problem_bank');
  }

  const callsById = new Map(
    rawPlan.calls
      .filter((call) => !forbidden.has(call.toolId))
      .map((call) => [call.toolId, call] as const),
  );
  const addExplicitCall = (
    toolId: MemoryReviewPlanToolCall['toolId'],
    reason: string,
    query: string | null,
    limit: number,
  ) => {
    if (forbidden.has(toolId) || callsById.has(toolId)) return;
    callsById.set(toolId, { toolId, reason, query, limit });
  };

  if (/个人学习习惯|平时.{0,8}(?:学习|时段)|学习时段|全局用户资料/.test(positiveText)) {
    addExplicitCall('read_user_profile', '用户明确要求按个人学习习惯安排复习时间。', null, 1);
  }
  if (
    /(?:查看|检查|结合|读取|参考|看看).{0,8}(?:日历|日程)|(?:日历|日程).{0,8}(?:安排|结合|查看|检查)|(?:考试|作业|测验|小测).{0,12}(?:截止|时间)|(?:明天|后天|\d+天后).{0,12}(?:截止|考试|作业)/.test(
      positiveText,
    )
  ) {
    addExplicitCall('read_calendar', '用户明确给出或要求核对考试、作业截止或日历时间。', null, 8);
  }
  if (/学习记忆|课程记忆|薄弱点|近期错误|已经掌握|掌握的/.test(positiveText)) {
    addExplicitCall(
      'search_learning_memory',
      '用户明确要求根据掌握、薄弱或近期错误制定计划。',
      input.query,
      8,
    );
  }
  if (/做题记录|作答记录|近期错误|最近做题|错题/.test(positiveText)) {
    addExplicitCall(
      'search_problem_attempts',
      '用户明确要求参考近期做题或错误记录。',
      input.query,
      10,
    );
  }
  if (/课程笔记|笔记本|课程资料/.test(positiveText)) {
    addExplicitCall('search_notebooks', '用户明确要求检查课程笔记或课程资料。', input.query, 4);
  }

  const order: MemoryReviewPlanToolCall['toolId'][] = [
    'read_user_profile',
    'read_calendar',
    'search_learning_memory',
    'search_problem_attempts',
    'search_notebooks',
    'search_problem_bank',
  ];
  return {
    ...rawPlan,
    calls: order.flatMap((toolId) => {
      const call = callsById.get(toolId);
      return call ? [call] : [];
    }),
  };
}

export function ensureProblemBankRead(
  input: z.infer<typeof requestSchema>,
  rawPlan: z.infer<typeof readPlanSchema>,
): z.infer<typeof readPlanSchema> {
  if (queryForbidsProblemBank(input.query)) {
    return {
      ...rawPlan,
      calls: rawPlan.calls.filter((call) => call.toolId !== 'search_problem_bank'),
    };
  }
  if (
    !queryRequestsQuestions(input.query) ||
    rawPlan.calls.some((call) => call.toolId === 'search_problem_bank')
  ) {
    const minimumCount = minimumQuestionCount(input);
    const bankCalls = rawPlan.calls
      .filter((call) => call.toolId === 'search_problem_bank')
      .map((call) => ({
        ...call,
        limit: Math.min(32, Math.max(call.limit, minimumCount + 6)),
      }));
    return {
      ...rawPlan,
      calls: [
        ...rawPlan.calls.filter((call) => call.toolId !== 'search_problem_bank'),
        ...bankCalls,
      ],
    };
  }
  const minimumCount = minimumQuestionCount(input);
  return {
    reasoning: [
      ...rawPlan.reasoning,
      '用户要求安排练习题；按照题库选择合同，必须先检索真实题库，不能自行生成题目。',
    ].slice(0, 10),
    calls: [
      ...rawPlan.calls,
      {
        toolId: 'search_problem_bank',
        reason: '用户要求安排可直接作答的练习题，必须从真实 CSC148 题库选择。',
        query: input.query,
        limit: Math.min(
          32,
          Math.max(minimumCount + 3, input.constraints.maxQuestionsPerSession * 2),
        ),
      },
    ],
  };
}

export function planPrompt(args: {
  input: z.infer<typeof requestSchema>;
  readPlan: z.infer<typeof readPlanSchema>;
  evidence: MemoryReviewPlanEvidence[];
  problems: MemoryReviewPlanResponse['problemBank']['selected'];
  failedTools: MemoryReviewPlanToolTrace[];
}) {
  const evidenceText = args.evidence
    .map(
      (item, index) =>
        `${index + 1}. [${item.id}] (${item.sourceType}) ${item.title}\n${item.excerpt}`,
    )
    .join('\n\n');
  const problemText = args.problems
    .map(
      (problem) =>
        `[${problem.id}] ${problem.title}\n类型/难度：${problem.type}/${problem.difficulty}\n标签：${problem.tags.join('、')}\n题面：${excerpt(problem.question, 900)}`,
    )
    .join('\n\n');
  return [
    '## 你正在面对的情景',
    '你刚刚作为一名学习教练，完成了一次受权限约束的学习情况调查。现在只需要产出结构化执行计划；服务端会基于归一化后的 session 和真实题目生成学生版短回复，UI 会负责渲染题目链接。',
    'title、summary、priority、session 的 focus/method/reason 会显示在界面中，必须使用学生能理解的教学语言，不能写成后台记录或测试报告。',
    '',
    `用户请求：${args.input.query}`,
    `今天：${args.input.today}`,
    `总时间：${args.input.constraints.totalMinutes} 分钟`,
    `最多 session：${args.input.constraints.maxSessions}`,
    `每次最多题数：${args.input.constraints.maxQuestionsPerSession}`,
    '',
    `读取计划：${JSON.stringify(args.readPlan)}`,
    args.failedTools.length
      ? `读取失败：${args.failedTools.map((item) => `${item.toolId}: ${item.error}`).join('；')}`
      : '读取失败：无',
    '',
    '## 已读取证据',
    evidenceText,
    '',
    '## 已检索的真实 CSC148 题库候选',
    problemText || '没有调用题库或没有返回候选。',
    '',
    '## 学生使用情景',
    '学生会在聊天式学习界面里阅读计划，通常只愿意先看几十秒。结构化结果必须帮助 UI 在第一屏回答：何时开始、先做什么、做多久。完整 evidence 与技术 trace 会单独折叠，不要把验收过程写进 focus、method 或 reason。',
    '在下结论前先检查证据内部是否一致：题目标题、知识点、作答状态和反馈是否在描述同一件事。如果它们彼此冲突，就把该证据视为不可靠，不要把矛盾信息强行编成一个学习故事；可以降低结论置信度、排除这条证据，并在 warnings 中说明。',
    '把 failed、partial、未掌握或明确薄弱的证据作为选题主依据；passed/已掌握证据只用于避免重复训练。只要还有明确薄弱点，就不能仅凭已通过记录另开一个新主题或用已掌握内容凑题量。',
    '每道题必须直接练到它所引用的薄弱证据中的同一知识点、操作或边界；只在大类上相邻不算匹配。例如“树递归调用必须传更小子树”应选会实际编写或检查递归参数的树题，普通嵌套深度题或 BST 搜索复杂度题不能替代。若候选中没有直接题，宁可减少题量并在 warnings 说明，也不要硬套迁移理由。',
    '课程笔记只有在正文与当前请求和 session 主题直接一致时才可引用；检索到了无关笔记不代表它能支撑结论，应明确说明没有找到对口笔记并排除该证据。',
    '把证据翻译成学生能理解的学习判断，而不是复述后台记录。focus 只写本段要解决的具体问题；method 只写可执行动作；reason 用一句话解释近期表现为什么导向这个安排。',
    '如果本轮读到了相关日历事项，必须让学生感知到两件事：第一，日历里具体是哪项考试、截止或学习安排，以及它在什么日期或时间；第二，这项日程怎样改变了复习的先后顺序、强度或留出的缓冲时间。不要只写“我参考了你的日历”。这不是固定句式要求，应自然嵌入当前情景；多项日程只说真正影响决策的事项。如果读取日历却没有找到相关未来事项，也要直接说明没有找到什么，而不是假装日历支持了计划。',
    '当安排题目时，结构化 problemIds 只保存真实题目 ID；不要在 method、reason 和 completionSignal 中反复抄题名。UI 会把题名、简短理由和“做这道题”按钮渲染在同一题卡。',
    '计划必须现实可执行：根据选择题、追踪题、简答题、代码题及其难度估算时间，不要为了显得充实而把过多题目塞进一个时间段。高强度意味着聚焦和及时反馈，不等于题量失真。',
    '只有读到了可靠日历、用户学习时段，或用户自己给出了具体钟点，userMessage 才能承诺绝对日期和开始时间；否则使用“开始后 0–15 分钟”这类相对时间，并让用户自行决定何时开始。',
    '保持信息密度：概括重复证据，不逐条复述后台记录；同一个理由不要在多个 session 里复制。用“表示不变式”“修改对象”“共享引用”“递归调用”“子树”等教学语言，不要使用短期学习状态、稳定薄弱点、阶段 1、练习 9、结构化计划等系统标签。',
    '时间尽量使用 5 分钟的倍数。不要输出 ISO 时间、时区、confirmed/completed 等运行状态，也不要描述“页面下方”或其他无法由模型确认的界面位置。',
    '只谈本轮实际读取且与决策有关的内容；没有可靠证据时要诚实，但不必机械罗列所有未调用来源。',
    '',
    '## 结构化执行结果',
    '生成用户可以直接执行的计划。每个 priority 和 session 都必须引用真实 evidenceId。',
    '每个 session 必须说明日期、开始时间、分钟数、复习方法、原因、题目数量和完成信号；所有 session.minutes 之和必须恰好等于总时间。',
    'sessions 必须按真实执行时间先后排列。同一天 00:30 必须排在 20:00 之前；任何 session 都不能声称已经完成实际上排在它之后的练习。startTime 只写一个开始钟点或一个“开始后 N 分钟”，不要同时在 startTime 中写时间区间；区间长度必须与 minutes 完全一致。',
    'problemIds 只能从上面的真实候选选择；questionCount 必须等于 problemIds 数量。',
    '每个安排了 problemId 的 session 都必须引用对应的 problem:{problemId} evidenceId，并同时引用解释为什么选它的学习记忆、近期作答、日历或课程笔记证据。',
    '如果没有日历证据，deadlineSummary 必须明确说没有可靠截止时间，不能猜考试。',
  ].join('\n');
}
