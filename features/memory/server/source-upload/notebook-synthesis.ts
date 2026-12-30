import { Output, type LanguageModel, type UserModelMessage } from 'ai';
import { z } from 'zod';
import {
  buildSourcePacket,
  type SourceCheatSheet,
  type SourceAnswerContract,
  type SourcePacket,
  type SourcePacketNotebookSection,
  type SourceUsageProfile,
  type SourceUploadKind,
} from '@/features/memory/server/source-packet';
import { callLLM } from '@/lib/ai/llm';
import type { SourceUploadIngestionResult, SourceCoverPromptPreview } from './types';
import { MAX_SOURCE_TEXT_CHARS, compact, sha256 } from './text';
import { extractTopic, usageProfileLabel } from './classification';

function textWindowByKeywords(args: {
  text: string;
  keywords: RegExp[];
  fallbackRatio: number;
  maxChars: number;
}): string {
  const lowerBound = Math.floor(args.text.length * args.fallbackRatio);
  const matches = args.keywords
    .map((keyword) => {
      const flags = keyword.flags.includes('g') ? keyword.flags : `${keyword.flags}g`;
      const matcher = new RegExp(keyword.source, flags);
      for (const match of args.text.matchAll(matcher)) {
        const index = match.index ?? -1;
        if (index >= Math.max(0, lowerBound - args.maxChars)) return index;
      }
      return -1;
    })
    .filter((index) => index >= 0)
    .sort((a, b) => a - b);
  const center = matches[0] ?? lowerBound;
  const start = Math.max(0, center - Math.floor(args.maxChars * 0.25));
  return compact(args.text.slice(start, start + args.maxChars), args.maxChars);
}

function buildSynthesisSourceSample(text: string): string {
  const windows = [
    ['开头/摘要', compact(text.slice(0, 7000), 7000)],
    [
      '方法附近',
      textWindowByKeywords({
        text,
        keywords: [/method/i, /approach/i, /framework/i, /pipeline/i, /model/i],
        fallbackRatio: 0.28,
        maxChars: 5000,
      }),
    ],
    [
      '实验/结果附近',
      textWindowByKeywords({
        text,
        keywords: [/experiment/i, /evaluation/i, /result/i, /dataset/i, /metric/i],
        fallbackRatio: 0.56,
        maxChars: 5000,
      }),
    ],
    [
      '讨论/局限附近',
      textWindowByKeywords({
        text,
        keywords: [/discussion/i, /limitation/i, /conclusion/i, /future work/i],
        fallbackRatio: 0.76,
        maxChars: 5000,
      }),
    ],
  ];
  const seen = new Set<string>();
  return windows
    .map(([label, value]) => {
      const body = String(value || '').trim();
      const key = body.slice(0, 200);
      if (!body || seen.has(key)) return '';
      seen.add(key);
      return `## ${label}\n${body}`;
    })
    .filter(Boolean)
    .join('\n\n---\n\n');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const sourceAnswerContractCategorySchema = z.enum([
  'solution_format',
  'method_choice',
  'notation',
  'proof_style',
  'grading',
  'forbidden_move',
  'private_setting',
]);

const sourceAnswerContractSchema = z.object({
  shouldPersist: z.boolean(),
  title: z.string(),
  courseCode: z.string().nullable(),
  summary: z.string(),
  rules: z.array(
    z.object({
      category: sourceAnswerContractCategorySchema,
      rule: z.string(),
      when: z.string(),
      example: z.string(),
      evidence: z.string(),
    }),
  ),
});

const sourceNotebookCommonSchema = z.object({
  topic: z.string(),
  publicMemoryText: z.string(),
  privateUpdatePolicy: z.string(),
  sections: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      summary: z.string(),
      markdown: z.string(),
    }),
  ),
  graph: z.object({
    concepts: z.array(z.string()),
    methods: z.array(z.string()),
  }),
  answerContract: sourceAnswerContractSchema,
});

const sourceCourseNotebookGuideSchema = z.object({
  lectureFocus: z.string(),
  definitions: z.array(
    z.object({
      term: z.string(),
      statement: z.string(),
      notation: z.string(),
      conditions: z.array(z.string()),
      sourceRef: z.string(),
    }),
  ),
  knowledgeMap: z.array(
    z.object({
      from: z.string(),
      relation: z.string(),
      to: z.string(),
    }),
  ),
  problemSolving: z.object({
    guidingIdea: z.string(),
    methodSelection: z.array(
      z.object({
        when: z.string(),
        idea: z.string(),
        method: z.string(),
        why: z.string(),
      }),
    ),
    solutionFormat: z.array(
      z.object({
        stage: z.string(),
        purpose: z.string(),
        writeLike: z.string(),
      }),
    ),
    checks: z.array(z.string()),
  }),
  representativeProblems: z.array(
    z.object({
      title: z.string(),
      represents: z.string(),
      trigger: z.string(),
      solutionOutline: z.array(z.string()),
      sourceRef: z.string(),
    }),
  ),
  commonMistakes: z.array(
    z.object({
      mistake: z.string(),
      correction: z.string(),
    }),
  ),
  quickLookup: z.array(
    z.object({
      question: z.string(),
      answer: z.string(),
      sourceRef: z.string(),
    }),
  ),
  noteDesign: z.object({
    notePurpose: z.string(),
    inclusionRules: z.array(z.string()),
    omissionRules: z.array(z.string()),
    howToUse: z.array(z.string()),
  }),
});

const sourceResearchNotebookGuideSchema = z.object({
  researchQuestion: z.string(),
  coreClaims: z.array(
    z.object({
      claim: z.string(),
      evidence: z.string(),
      boundary: z.string(),
      sourceRef: z.string(),
    }),
  ),
  methodPipeline: z.array(
    z.object({
      stage: z.string(),
      input: z.string(),
      action: z.string(),
      output: z.string(),
    }),
  ),
  evidenceMap: z.array(
    z.object({
      experimentOrSource: z.string(),
      metric: z.string(),
      result: z.string(),
      supports: z.string(),
      boundary: z.string(),
    }),
  ),
  limitations: z.array(z.string()),
  reproducibility: z.array(
    z.object({
      item: z.string(),
      detail: z.string(),
      status: z.enum(['explicit', 'partial', 'missing']),
    }),
  ),
  retrievalKeywords: z.array(z.string()),
  quickLookup: z.array(
    z.object({
      question: z.string(),
      answer: z.string(),
      sourceRef: z.string(),
    }),
  ),
  noteDesign: z.object({
    notePurpose: z.string(),
    inclusionRules: z.array(z.string()),
    omissionRules: z.array(z.string()),
    howToUse: z.array(z.string()),
  }),
});

const sourceDailyNotebookGuideSchema = z.object({
  essentialInformation: z.array(z.string()),
  actions: z.array(z.string()),
  timeline: z.array(z.string()),
  quickLookup: z.array(
    z.object({ question: z.string(), answer: z.string(), sourceRef: z.string() }),
  ),
  noteDesign: z.object({
    notePurpose: z.string(),
    inclusionRules: z.array(z.string()),
    omissionRules: z.array(z.string()),
    howToUse: z.array(z.string()),
  }),
});

const sourceCourseNotebookSynthesisSchema = sourceNotebookCommonSchema.extend({
  courseGuide: sourceCourseNotebookGuideSchema,
});

const sourceResearchNotebookSynthesisSchema = sourceNotebookCommonSchema.extend({
  researchGuide: sourceResearchNotebookGuideSchema,
});

const sourceDailyNotebookSynthesisSchema = sourceNotebookCommonSchema.extend({
  dailyGuide: sourceDailyNotebookGuideSchema,
});

const sourceNotebookRouteSchema = z.object({
  usageProfile: z.enum(['university_course', 'research', 'daily_use']),
  confidence: z.number(),
  reasons: z.array(z.string()),
  sourceSignals: z.array(z.string()),
});

export type SourceNotebookRouteDecision = z.infer<typeof sourceNotebookRouteSchema> & {
  source: 'ai' | 'user_override';
};

export type SourceCourseNotebookGuide = z.infer<typeof sourceCourseNotebookGuideSchema>;

export type SourceResearchNotebookGuide = z.infer<typeof sourceResearchNotebookGuideSchema>;

export type SourceDailyNotebookGuide = z.infer<typeof sourceDailyNotebookGuideSchema>;

export type SourceNotebookStudyGuide =
  | { kind: 'course'; content: SourceCourseNotebookGuide }
  | { kind: 'research'; content: SourceResearchNotebookGuide }
  | { kind: 'daily'; content: SourceDailyNotebookGuide };

function uniqueCompactStrings(values: Array<string | null | undefined>, limit: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const item = compact(value || '', 220);
    const key = item.normalize('NFKC').toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

/**
 * The notebook synthesis already contains the facts needed by the cover.
 * Deriving the cheat-sheet payload from that same structured result keeps the
 * production cover grounded without paying for a second full-file model pass.
 */
function sourceCheatSheetFromStudyGuide(studyGuide: SourceNotebookStudyGuide): SourceCheatSheet {
  if (studyGuide.kind === 'course') {
    const guide = studyGuide.content;
    const definitions = guide.definitions.slice(0, 3);
    const definition =
      definitions.length > 0
        ? definitions
            .map((item) =>
              compact(
                `${item.term}：${item.statement}${
                  item.conditions.length ? `；条件：${item.conditions.join('、')}` : ''
                }`,
                360,
              ),
            )
            .join('\n')
        : compact(guide.lectureFocus, 720);
    const methodSelection = guide.problemSolving.methodSelection.slice(0, 5);
    const representativeFallback = guide.representativeProblems.slice(0, 5);
    const methods =
      methodSelection.length > 0
        ? methodSelection.map((item) => ({
            name: compact(item.method, 80),
            trigger: compact(item.when, 180),
            rule: compact(item.idea, 220),
            boundary: compact(item.why, 220),
          }))
        : representativeFallback.map((item) => ({
            name: compact(item.title, 80),
            trigger: compact(item.trigger, 180),
            rule: compact(item.represents, 220),
            boundary: compact(item.solutionOutline.join(' → '), 220),
          }));
    const keyPoints = [
      ...definitions.map((item) => ({
        title: compact(item.term, 80),
        detail: compact(
          `${item.statement}${
            item.conditions.length ? `；适用条件：${item.conditions.join('、')}` : ''
          }`,
          260,
        ),
      })),
      ...guide.commonMistakes.slice(0, Math.max(0, 6 - definitions.length)).map((item) => ({
        title: compact(`易错：${item.mistake}`, 80),
        detail: compact(item.correction, 260),
      })),
    ].slice(0, 6);
    const learningSteps = uniqueCompactStrings(
      [
        ...guide.problemSolving.solutionFormat.map(
          (item) => `${item.stage}：${item.purpose}；书写：${item.writeLike}`,
        ),
        ...guide.noteDesign.howToUse,
      ],
      6,
    );
    const keywords = uniqueCompactStrings(
      [
        ...guide.definitions.map((item) => item.term),
        ...guide.problemSolving.methodSelection.map((item) => item.method),
        ...guide.representativeProblems.map((item) => item.title),
      ],
      12,
    );
    return { definition, methods, keyPoints, learningSteps, keywords };
  }

  if (studyGuide.kind === 'research') {
    const guide = studyGuide.content;
    return {
      definition: compact(guide.researchQuestion, 720),
      methods: guide.methodPipeline.slice(0, 5).map((item) => ({
        name: compact(item.stage, 80),
        trigger: compact(item.input, 180),
        rule: compact(item.action, 220),
        boundary: compact(`输出：${item.output}`, 220),
      })),
      keyPoints: guide.coreClaims.slice(0, 6).map((item) => ({
        title: compact(item.claim, 80),
        detail: compact(`${item.evidence}；边界：${item.boundary}`, 260),
      })),
      learningSteps: uniqueCompactStrings(
        guide.methodPipeline.map(
          (item) => `${item.stage}：${item.input} → ${item.action} → ${item.output}`,
        ),
        6,
      ),
      keywords: uniqueCompactStrings(guide.retrievalKeywords, 12),
    };
  }

  const guide = studyGuide.content;
  return {
    definition: compact(guide.essentialInformation.join('；'), 720),
    methods: guide.actions.slice(0, 5).map((action, index) => ({
      name: `行动 ${index + 1}`,
      trigger: '需要推进该资料对应事项时',
      rule: compact(action, 220),
      boundary: '执行前回查原始资料中的对象、时间与限制。',
    })),
    keyPoints: [
      ...guide.essentialInformation.map((item, index) => ({
        title: `关键信息 ${index + 1}`,
        detail: compact(item, 260),
      })),
      ...guide.timeline.map((item, index) => ({
        title: `时间节点 ${index + 1}`,
        detail: compact(item, 260),
      })),
    ].slice(0, 6),
    learningSteps: uniqueCompactStrings([...guide.actions, ...guide.noteDesign.howToUse], 6),
    keywords: uniqueCompactStrings(
      guide.quickLookup.flatMap((item) => [item.question, item.answer]),
      12,
    ),
  };
}

const sourceCheatSheetSchema = z.object({
  definition: z.string(),
  methods: z.array(
    z.object({
      name: z.string(),
      trigger: z.string(),
      rule: z.string(),
      boundary: z.string(),
    }),
  ),
  keyPoints: z.array(z.object({ title: z.string(), detail: z.string() })),
  learningSteps: z.array(z.string()),
  keywords: z.array(z.string()),
});

function normalizeSynthesizedSection(args: {
  value: unknown;
  index: number;
  sourceTitle: string;
  sourceHash: string;
}): SourcePacketNotebookSection {
  const record = asRecord(args.value);
  if (!record) throw new Error(`sections[${args.index}] must be an object`);
  const key = typeof record.key === 'string' ? record.key.trim() : '';
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  const summary = typeof record.summary === 'string' ? record.summary.trim() : '';
  const markdown = typeof record.markdown === 'string' ? record.markdown.trim() : '';
  if (!key || !title || !summary || !markdown) {
    throw new Error(`sections[${args.index}] is missing key, title, summary, or markdown`);
  }
  return {
    key,
    title,
    summary,
    markdown,
    sourceRefs: [
      {
        sourceHash: args.sourceHash,
        sourceTitle: args.sourceTitle,
        note: `synthesized-note-${args.index + 1}`,
      },
    ],
  };
}

function normalizeSynthesizedAnswerContract(value: unknown): SourceAnswerContract {
  const record = asRecord(value);
  if (!record) throw new Error('answerContract must be an object');
  const allowedCategories = new Set([
    'solution_format',
    'method_choice',
    'notation',
    'proof_style',
    'grading',
    'forbidden_move',
    'private_setting',
  ]);
  if (!Array.isArray(record.rules)) throw new Error('answerContract.rules must be an array');
  const rules = record.rules.map((value, index) => {
    const rule = asRecord(value);
    if (!rule) throw new Error(`answerContract.rules[${index}] must be an object`);
    if (typeof rule.category !== 'string' || !allowedCategories.has(rule.category)) {
      throw new Error(`answerContract.rules[${index}].category is invalid`);
    }
    const text = typeof rule.rule === 'string' ? rule.rule.trim() : '';
    const when = typeof rule.when === 'string' ? rule.when.trim() : '';
    const example = typeof rule.example === 'string' ? rule.example.trim() : '';
    const evidence = typeof rule.evidence === 'string' ? rule.evidence.trim() : '';
    if (!text || !evidence) {
      throw new Error(`answerContract.rules[${index}] is missing rule or evidence`);
    }
    return {
      category: rule.category as SourceAnswerContract['rules'][number]['category'],
      rule: text,
      when,
      example,
      evidence,
    };
  });
  if (typeof record.shouldPersist !== 'boolean') {
    throw new Error('answerContract.shouldPersist must be a boolean');
  }
  if (typeof record.title !== 'string' || typeof record.summary !== 'string') {
    throw new Error('answerContract.title and summary must be strings');
  }
  if (record.courseCode !== null && typeof record.courseCode !== 'string') {
    throw new Error('answerContract.courseCode must be a string or null');
  }
  return {
    shouldPersist: record.shouldPersist,
    title: record.title.trim(),
    courseCode: typeof record.courseCode === 'string' ? record.courseCode.trim() : null,
    summary: record.summary.trim(),
    rules,
  };
}

function synthesisSectionPlan(profile: SourceUsageProfile): string {
  if (profile === 'daily_use') {
    return '一页摘要、关键信息、待办/决定/风险、时间线与上下文、原文索引与追踪';
  }
  if (profile === 'university_course') {
    return '从学习目标和主线进入，按知识依赖解释核心概念与方法；源材料含有代表性例题、证明、代码或推导时完整走读，并在适合的位置解释选法、步骤、结果、易错点和检查方法；最后形成复习与迁移入口。章节数量和篇幅由资料本身决定';
  }
  return '资料总览、背景与问题、方法框架、实验与结论、局限与证据边界';
}

function synthesisMemoryRequirement(profile: SourceUsageProfile): string {
  if (profile === 'daily_use') {
    return 'publicMemoryText 要写成与资料信息量相称的日常资料索引：资料是什么、关键日期/人物/对象、待办与追踪入口；不要写成课程知识或科研综述。privateUpdatePolicy 要说明日常资料默认不自动写课程公共记忆；涉及个人偏好、长期计划或待办时，应进入私有/个人上下文，必要时等待用户确认。';
  }
  if (profile === 'university_course') {
    return 'publicMemoryText 要写成与资料信息量相称的课程控制记忆：课程单元定位、学习目标、先修关系、核心概念、作业/考试/模板线索、后续教学动作；不要写成论文综述。privateUpdatePolicy 要说明课程资料上传没有学习者作答时不写私有记忆。';
  }
  return 'publicMemoryText 要写成与资料信息量相称的公共记忆摘要：资料用途、核心知识、检索入口、教学边界。privateUpdatePolicy 要说明本次是否写私有记忆；课程资料上传没有学习者答题行为时，应明确“不写入私有记忆”。';
}

function normalizeSynthesizedCheatSheet(value: unknown): SourceCheatSheet {
  const record = asRecord(value);
  if (!record) throw new Error('Cheat Sheet response must be an object');
  if (typeof record.definition !== 'string' || !record.definition.trim()) {
    throw new Error('Cheat Sheet definition must be a non-empty string');
  }
  if (!Array.isArray(record.methods)) throw new Error('Cheat Sheet methods must be an array');
  if (!Array.isArray(record.keyPoints)) {
    throw new Error('Cheat Sheet keyPoints must be an array');
  }
  if (!Array.isArray(record.learningSteps)) {
    throw new Error('Cheat Sheet learningSteps must be an array');
  }
  if (!Array.isArray(record.keywords)) throw new Error('Cheat Sheet keywords must be an array');
  const methods = record.methods.map((item, index) => {
    const row = asRecord(item);
    if (!row) throw new Error(`Cheat Sheet methods[${index}] must be an object`);
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    const trigger = typeof row.trigger === 'string' ? row.trigger.trim() : '';
    const rule = typeof row.rule === 'string' ? row.rule.trim() : '';
    const boundary = typeof row.boundary === 'string' ? row.boundary.trim() : '';
    if (!name || !trigger || !rule) {
      throw new Error(`Cheat Sheet methods[${index}] is missing name, trigger, or rule`);
    }
    return { name, trigger, rule, boundary };
  });
  const keyPoints = record.keyPoints.map((item, index) => {
    const row = asRecord(item);
    if (!row) throw new Error(`Cheat Sheet keyPoints[${index}] must be an object`);
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const detail = typeof row.detail === 'string' ? row.detail.trim() : '';
    if (!title || !detail) {
      throw new Error(`Cheat Sheet keyPoints[${index}] is missing title or detail`);
    }
    return { title, detail };
  });
  const parseStringList = (value: unknown[], field: string) =>
    value.map((item, index) => {
      if (typeof item !== 'string' || !item.trim()) {
        throw new Error(`Cheat Sheet ${field}[${index}] must be a non-empty string`);
      }
      return item.trim();
    });
  return {
    definition: record.definition.trim(),
    methods,
    keyPoints,
    learningSteps: parseStringList(record.learningSteps, 'learningSteps'),
    keywords: parseStringList(record.keywords, 'keywords'),
  };
}

export async function synthesizeSourceCheatSheetWithModel(args: {
  model?: LanguageModel;
  modelProviderId?: string | null;
  sourceTitle: string;
  sourceKind: SourceUploadKind;
  sourceFileMime?: string | null;
  openaiFileId?: string | null;
  text: string;
  language: 'zh-CN' | 'en-US';
  usageSource?: string;
}): Promise<{
  cheatSheet: SourceCheatSheet | null;
  inputMode: SourceUploadIngestionResult['source']['aiSynthesisInput'];
  usage: SourceCoverPromptPreview['usage'];
}> {
  if (!args.model) throw new Error('Cheat Sheet generation requires a configured AI model.');
  const useOpenAIFileInput = Boolean(
    args.modelProviderId === 'openai' &&
    args.sourceKind === 'pdf' &&
    args.sourceFileMime !== 'application/octet-stream' &&
    args.openaiFileId?.startsWith('file-'),
  );
  const inputMode = useOpenAIFileInput ? 'openai_file_id' : 'extracted_text';
  const sample = useOpenAIFileInput ? '' : buildSynthesisSourceSample(args.text);
  const outputLanguage = args.language === 'en-US' ? 'English' : 'Simplified Chinese';
  const prompt = [
    `资料标题：${args.sourceTitle}`,
    '',
    useOpenAIFileInput
      ? '请直接阅读附加的原始文件，生成一页式学习 Cheat Sheet，并填充提供的结构化输出。'
      : '请基于下面的原文抽样，生成一页式学习 Cheat Sheet，并填充提供的结构化输出。',
    `输出语言：${outputLanguage}。`,
    '',
    `JSON schema:
{
  "definition": "主题定义、目标或总判定标准",
  "methods": [
    {"name": "方法名", "trigger": "何时考虑", "rule": "具体条件和结论", "boundary": "无结论或不能使用的情形"}
  ],
  "keyPoints": [{"title": "短标题", "detail": "准确的关键条件、易错点或证据边界"}],
  "learningSteps": ["从定义到做题或复述的 5 个步骤"],
  "keywords": ["可回查原文的概念与方法词"]
}`,
    '',
    '质量要求：',
    '- 这是考试复习用 Cheat Sheet，不是资料封面、课程介绍、元数据索引或广告。',
    '- definition 必须写知识定义或总判定目标；不能写课程日期、用途或来源背景。',
    '- methods 覆盖原文中的主要方法；每个方法应写出具体的 trigger、rule、boundary。',
    '- keyPoints 只保留真正影响理解或做题的条件、结论和易错边界，数量由资料内容决定。',
    '- learningSteps 形成可执行的复习或解题顺序，步骤数量由知识链路决定。',
    '- keywords 选择能有效回查原文的定义、对象、性质和方法术语。',
    '- 保留必要公式和英文术语，但说明以简体中文为主。',
    '- 禁止把课程代码、校区、周次、日期、教师、作者、机构、免责声明放入任何字段。',
    '- 不确定的规则写“原文未明确”，不得编造。',
    useOpenAIFileInput ? '' : `\n原文抽样：\n${sample}`,
  ]
    .filter(Boolean)
    .join('\n');
  const messages: UserModelMessage[] | undefined = useOpenAIFileInput
    ? [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'file',
              data: args.openaiFileId!,
              filename: args.sourceTitle,
              mediaType: args.sourceFileMime || 'application/pdf',
            },
          ],
        },
      ]
    : undefined;
  const result = await callLLM(
    {
      model: args.model,
      system:
        'You extract source-faithful one-page study cheat sheets. Return content through the provided structured output schema.',
      ...(messages ? { messages } : { prompt }),
      output: Output.object({
        schema: sourceCheatSheetSchema,
        name: 'source_cheat_sheet',
        description: 'Source-faithful content for one Chinese study cheat sheet.',
      }),
      temperature: 0.1,
      maxOutputTokens: 2600,
      maxRetries: 0,
    },
    args.usageSource || 'course-source-cheat-sheet-synthesis',
    undefined,
    { enabled: false },
  );
  return {
    cheatSheet: normalizeSynthesizedCheatSheet(result.output),
    inputMode,
    usage: {
      inputTokens: Math.max(0, result.usage.inputTokens ?? 0),
      outputTokens: Math.max(0, result.usage.outputTokens ?? 0),
      cachedInputTokens: Math.max(0, result.usage.cachedInputTokens ?? 0),
      totalTokens:
        Math.max(0, result.usage.totalTokens ?? 0) ||
        Math.max(0, result.usage.inputTokens ?? 0) + Math.max(0, result.usage.outputTokens ?? 0),
    },
  };
}

async function routeSourceNotebookWithModel(args: {
  model: LanguageModel;
  sourceTitle: string;
  sourceFileMime?: string | null;
  openaiFileId?: string | null;
  sample: string;
  useOpenAIFileInput: boolean;
  usageProfileOverride?: SourceUsageProfile;
}): Promise<SourceNotebookRouteDecision> {
  if (args.usageProfileOverride) {
    return {
      usageProfile: args.usageProfileOverride,
      confidence: 1,
      reasons: ['测试输入明确指定了生成路径，跳过 AI 自动路由。'],
      sourceSignals: [args.sourceTitle],
      source: 'user_override',
    };
  }
  const prompt = [
    `资料标题：${args.sourceTitle}`,
    '',
    '判断这份资料应该进入哪一种笔记生成路径：',
    '- university_course：讲义、教材章节、习题课、复习资料；目标是理解定义、形成知识结构并解决题目。',
    '- research：论文、研究报告、实验分析；目标是识别研究问题、主张、方法、证据、指标和局限。',
    '- daily_use：行政文件、个人资料、项目清单或其他非课程、非研究资料。',
    '',
    '根据文件实际内容判断，不要因为当前页面课程、文件夹名称或用户身份猜测。reasons 写清判断依据，sourceSignals 写可在原文定位的信号。',
    args.useOpenAIFileInput ? '' : `\n原文抽样：\n${args.sample}`,
  ]
    .filter(Boolean)
    .join('\n');
  const messages: UserModelMessage[] | undefined = args.useOpenAIFileInput
    ? [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'file',
              data: args.openaiFileId!,
              filename: args.sourceTitle,
              mediaType: args.sourceFileMime || 'application/pdf',
            },
          ],
        },
      ]
    : undefined;
  const result = await callLLM(
    {
      model: args.model,
      system:
        'Route source documents to course, research, or daily notebook generation using only evidence from the source.',
      ...(messages ? { messages } : { prompt }),
      output: Output.object({
        schema: sourceNotebookRouteSchema,
        name: 'source_notebook_route',
        description: 'Evidence-backed choice of the appropriate notebook generator.',
      }),
      maxOutputTokens: 900,
      maxRetries: 0,
    },
    'course-source-notebook-routing',
    undefined,
    { enabled: false },
  );
  const routing = sourceNotebookRouteSchema.parse(result.output);
  return { ...routing, source: 'ai' };
}

export async function synthesizeSourcePacketWithModel(args: {
  model?: LanguageModel;
  modelProviderId?: string | null;
  sourcePacket: SourcePacket;
  sourceTitle: string;
  sourceKind: SourceUploadKind;
  sourceFileMime?: string | null;
  openaiFileId?: string | null;
  sourceHash: string;
  topic: string;
  text: string;
  language: 'zh-CN' | 'en-US';
  usageProfileOverride?: SourceUsageProfile;
}): Promise<{
  sourcePacket: SourcePacket;
  inputMode: SourceUploadIngestionResult['source']['aiSynthesisInput'];
  routing: SourceNotebookRouteDecision | null;
  studyGuide: SourceNotebookStudyGuide | null;
}> {
  if (args.sourcePacket.classification.allQuestionUpload) {
    return {
      sourcePacket: args.sourcePacket,
      inputMode: 'not_used',
      routing: null,
      studyGuide: null,
    };
  }
  if (!args.model) {
    throw new Error('Markdown notebook generation requires the configured AI model.');
  }

  const useOpenAIFileInput = Boolean(
    args.modelProviderId === 'openai' &&
    args.sourceKind === 'pdf' &&
    args.sourceFileMime !== 'application/octet-stream' &&
    args.openaiFileId?.startsWith('file-'),
  );
  if (args.sourceKind === 'pdf' && !useOpenAIFileInput) {
    throw new Error(
      'PDF Markdown generation requires a successful OpenAI Files API upload; extracted-text fallback is disabled.',
    );
  }
  const inputMode = useOpenAIFileInput ? 'openai_file_id' : 'extracted_text';
  const sample = useOpenAIFileInput ? '' : buildSynthesisSourceSample(args.text);
  if (!useOpenAIFileInput && sample.length < 500) {
    throw new Error('Source text is too short for Markdown notebook generation.');
  }
  const routing = await routeSourceNotebookWithModel({
    model: args.model,
    sourceTitle: args.sourceTitle,
    sourceFileMime: args.sourceFileMime,
    openaiFileId: args.openaiFileId,
    sample,
    useOpenAIFileInput,
    usageProfileOverride: args.usageProfileOverride,
  });
  const outputLanguage = args.language === 'en-US' ? 'English' : 'Simplified Chinese';
  const usageProfile = routing.usageProfile;
  const sectionPlan = synthesisSectionPlan(usageProfile);
  const graphConceptLabel = usageProfile === 'research' ? '科研概念' : '课程概念';
  const routeFieldDescription =
    usageProfile === 'university_course'
      ? 'courseGuide：本讲重点、完整定义、知识关系、做题关键想法、选法逻辑、标准书写格式、检查项、代表题型、常见错误、快速查阅入口和好笔记原则。'
      : usageProfile === 'research'
        ? 'researchGuide：研究问题、核心主张、方法 pipeline、证据与指标、每条证据支持什么、证据边界、局限、复现状态、检索词、快速查阅入口和好研究笔记原则。'
        : 'dailyGuide：必要信息、行动、时间线、快速查阅入口和好资料索引原则。';
  const routeRequirements =
    usageProfile === 'university_course'
      ? [
          '- 课程型笔记既要便于检索，也必须是一份学生可以从头阅读、跟着学习和用于复习解题的完整 Markdown 讲义。',
          '- 先建立本讲要解决的问题、学习目标和教学主线，再按知识依赖推进；不要按 PDF 页码机械切分。',
          '- definitions 必须给出原文支持的完整定义、条件和记号，不能只给一句模糊摘要。',
          '- 不要罗列全部题目。源材料中存在值得教学的例题、证明、代码或推导时，选择能代表不同方法、触发条件或边界的内容完整走读；不要为了满足数量虚构案例。',
          '- 完整走读应根据材料自然包含问题或目标、方法选择、关键步骤、结果，以及适用时的易错点、验算或迁移提示。',
          '- problemSolving.guidingIdea 写做题的核心想法；methodSelection 写如何从题目特征选择方法；solutionFormat 写学生落笔时的步骤与格式。三者不能互相替代。',
          '- noteDesign 明确什么应进入好笔记、什么应省略，以及学生查定义、选法和复习时分别如何使用。',
        ]
      : usageProfile === 'research'
        ? [
            '- 研究型笔记不使用课程做题模板；核心是快速判断论文在问什么、声称什么、怎么证明、证据多强、边界在哪里。',
            '- coreClaims 的每条主张必须连接到证据和适用边界；不能把作者动机当成实验结论。',
            '- methodPipeline 写清每阶段输入、动作和输出；evidenceMap 保留指标、结果、支持的主张和不能推出的结论。',
            '- reproducibility 区分原文明确、部分给出和缺失的信息；不得补造实验细节。',
            '- noteDesign 说明好研究笔记如何减少全文翻找，并保留复核主张所需的检索入口。',
          ]
        : [
            '- 日常资料只保留支持行动和回查的必要信息，不写成课程讲义或论文综述。',
            '- noteDesign 说明如何快速查找信息、行动和时间节点。',
          ];
  const answerContractRequirements =
    usageProfile === 'university_course'
      ? [
          '- answerContract 是独立的课程解题规范，不要把规则散落到普通知识正文。',
          '- answerContract 只收录会改变答案形状的本地规则：老师要求的步骤顺序、符号、证明或计算格式、必须检查的条件、评分检查、禁止做法、课程私域设置。',
          '- 通用定义、通用公式、普通知识点和完整例题不属于 answerContract。',
          '- 每条 answerContract rule 必须带可回查的原文证据；没有明确证据时 shouldPersist=false 且 rules=[]，禁止猜老师偏好。',
          '- answerContract.courseCode 只能从原始文件读取，不能使用当前页面或目标课程上下文猜测。',
          '- 若 answerContract.shouldPersist=true，sections 中必须生成一节独立的课程专属解题规范。',
        ]
      : [
          '- 当前不是课程生成路径；answerContract.shouldPersist=false，rules=[]，不要套用课程做题模板。',
        ];
  const prompt = [
    `资料标题：${args.sourceTitle}`,
    `主题：${args.topic}`,
    `资料类型：${args.sourcePacket.classification.documentType}`,
    `使用链路：${usageProfileLabel(usageProfile)} (${usageProfile})`,
    '',
    useOpenAIFileInput
      ? '请直接阅读随消息附加的原始 PDF 文件，并填充提供的结构化输出；不要额外解释。'
      : '请基于下面抽样原文填充提供的结构化输出；不要额外解释。',
    '结构化输出包含通用字段 topic、sections、graph、answerContract、publicMemoryText、privateUpdatePolicy，以及当前生成路径专属字段。',
    routeFieldDescription,
    '',
    `要求：`,
    `- 输出语言：${outputLanguage}。本平台默认中文；除专有名词外，不要整段英文。`,
    `- sections 按资料实际知识结构和教学递进自然组织，不设固定数量或长度门槛；可参考但不要机械照抄：${sectionPlan}。`,
    '- 每个 markdown 必须是已经重写好的学生笔记，不是原文摘抄、OCR 清洗结果或页面索引。',
    '- 每个 section 完成一个清楚的教学动作；讲清为什么、什么时候使用、如何执行，而不只是列定义或结论。',
    '- 数学公式必须重建为 $...$ 或 $$...$$ LaTeX；看不清的公式标注“原式需回看对应页”，禁止输出破碎 OCR 字符。',
    '- 每节使用清晰的二三级标题、短段落和必要列表；只在确实需要比较时使用表格。',
    '- section.title 由页面单独渲染，因此 markdown 正文不得再写同名一级标题；直接从讲解正文或 ## 小标题开始。',
    '- 不要为每一节重复资料标题、来源、课程位置、日期、教师或“入库状态”。',
    '- 删除封面、Disclaimer、机构宣传、版权/销售文字、页眉页脚、页码和教师姓名。',
    '- 可以保留英文术语，但必须给中文解释，例如 diffusion model（扩散模型）。',
    '- 不确定的内容写“原文未明确”，不要编造。',
    '- 课程代码、校区、周次、日期、教师、作者、机构、免责声明属于来源元数据，绝不能放入 graph.concepts 或普通方法内容。',
    '- 输出前自行检查是否覆盖当前路径真正需要的信息，并避免重复标题、宣传/版权文字和大段原文搬运。程序不会在生成后重试、补写或改写结果。',
    `- ${synthesisMemoryRequirement(usageProfile)}`,
    usageProfile === 'daily_use'
      ? '- graph.concepts 只保留真正可检索对象，例如人、项目、地点、日期节点、行动主题；不要放 pdf、article、of 等噪声。'
      : `- graph.concepts 只保留真正${graphConceptLabel}（定义、对象、性质、关系），不要放课程代码、校区、周次、日期、教师、作者、机构、pdf、article、of 等元数据或噪声。`,
    '- graph.methods 只保留方法/流程名。',
    ...answerContractRequirements,
    ...routeRequirements,
    '',
    useOpenAIFileInput ? '原始 PDF 已通过 OpenAI Files API 的 file_id 附加。' : '抽样原文：',
    sample,
  ].join('\n');

  const structuredOutput =
    usageProfile === 'university_course'
      ? Output.object({
          schema: sourceCourseNotebookSynthesisSchema,
          name: 'course_markdown_notebook',
          description:
            'A retrieval-efficient course notebook with complete definitions and problem-solving guidance.',
        })
      : usageProfile === 'research'
        ? Output.object({
            schema: sourceResearchNotebookSynthesisSchema,
            name: 'research_markdown_notebook',
            description:
              'A research notebook organized around claims, methods, evidence, metrics, and boundaries.',
          })
        : Output.object({
            schema: sourceDailyNotebookSynthesisSchema,
            name: 'daily_markdown_notebook',
            description: 'A concise daily-use information and action notebook.',
          });

  try {
    const messages: UserModelMessage[] | undefined = useOpenAIFileInput
      ? [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'file',
                data: args.openaiFileId!,
                filename: args.sourceTitle,
                mediaType: 'application/pdf',
              },
            ],
          },
        ]
      : undefined;
    const result = await callLLM(
      {
        model: args.model,
        system:
          usageProfile === 'university_course'
            ? 'Read the original file and create a retrieval-efficient course notebook. Preserve complete definitions, representative problem types, method-selection reasoning, solution format, formulas, and only evidence-backed course-local answer conventions. Do not reproduce every exercise. Return the provided structured output.'
            : usageProfile === 'research'
              ? 'Read the original research source and create a retrieval-efficient research notebook organized around research question, claims, method pipeline, evidence, metrics, boundaries, limitations, and reproducibility. Do not apply a course exercise template. Return the provided structured output.'
              : 'Read the original source and create a concise retrieval-and-action notebook containing only necessary information, actions, timing, and lookup anchors. Return the provided structured output.',
        ...(messages ? { messages } : { prompt }),
        output: structuredOutput,
        maxOutputTokens: 24_000,
        maxRetries: 2,
      },
      'course-source-upload-synthesis',
      undefined,
      { enabled: false },
    );
    const parsed = asRecord(result.output);
    if (!parsed) throw new Error('Notebook synthesis response must be a JSON object.');
    const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
    const sections = rawSections.map((section, index) =>
      normalizeSynthesizedSection({
        value: section,
        index,
        sourceTitle: args.sourceTitle,
        sourceHash: args.sourceHash,
      }),
    );
    if (sections.length === 0) throw new Error('Notebook synthesis returned no sections.');
    const graphRecord = asRecord(parsed.graph);
    if (!graphRecord) throw new Error('Notebook synthesis graph must be an object.');
    const answerContract = normalizeSynthesizedAnswerContract(parsed.answerContract);
    const parseStringList = (value: unknown, field: string) => {
      if (!Array.isArray(value)) throw new Error(`${field} must be an array.`);
      return value.map((item, index) => {
        if (typeof item !== 'string' || !item.trim()) {
          throw new Error(`${field}[${index}] must be a non-empty string.`);
        }
        return item.trim();
      });
    };
    const graphConcepts = parseStringList(graphRecord.concepts, 'graph.concepts');
    const graphMethods = parseStringList(graphRecord.methods, 'graph.methods');
    if (typeof parsed.publicMemoryText !== 'string') {
      throw new Error('publicMemoryText must be a string.');
    }
    if (typeof parsed.privateUpdatePolicy !== 'string') {
      throw new Error('privateUpdatePolicy must be a string.');
    }
    if (typeof parsed.topic !== 'string' || !parsed.topic.trim()) {
      throw new Error('topic must be a non-empty string.');
    }
    const publicSummary = parsed.publicMemoryText;
    const privateUpdatePolicy = parsed.privateUpdatePolicy;
    const topic = parsed.topic.trim();
    const studyGuide: SourceNotebookStudyGuide =
      usageProfile === 'university_course'
        ? {
            kind: 'course',
            content: sourceCourseNotebookGuideSchema.parse(parsed.courseGuide),
          }
        : usageProfile === 'research'
          ? {
              kind: 'research',
              content: sourceResearchNotebookGuideSchema.parse(parsed.researchGuide),
            }
          : {
              kind: 'daily',
              content: sourceDailyNotebookGuideSchema.parse(parsed.dailyGuide),
            };
    const cheatSheet = sourceCheatSheetFromStudyGuide(studyGuide);
    return {
      inputMode,
      routing,
      studyGuide,
      sourcePacket: {
        ...args.sourcePacket,
        classification: {
          ...args.sourcePacket.classification,
          topic,
          usageProfile,
          usageProfileConfidence: routing.confidence,
          usageProfileReasons: routing.reasons,
        },
        notebookSections: sections,
        answerContract,
        cheatSheet,
        graph: {
          ...args.sourcePacket.graph,
          concepts: graphConcepts,
          methods: graphMethods,
          sourceRefs: args.sourcePacket.graph.sourceRefs,
        },
        memory: {
          ...args.sourcePacket.memory,
          publicSummary,
          privateUpdatePolicy,
        },
      },
    };
  } catch (error) {
    throw new Error(
      `AI file-to-Markdown generation failed; no fallback was applied: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export type SourceMarkdownNotebookPreview = {
  source: {
    title: string;
    hash: string;
    openaiFileId: string | null;
    aiSynthesisInput: SourceUploadIngestionResult['source']['aiSynthesisInput'];
  };
  classification: {
    documentType: SourcePacket['classification']['documentType'];
    usageProfile: SourceUsageProfile;
    topic: string;
    courseCode: string | null;
  };
  title: string;
  routing: SourceNotebookRouteDecision;
  studyGuide: SourceNotebookStudyGuide;
  sections: Array<{
    key: string;
    title: string;
    summary: string;
    markdown: string;
  }>;
  answerContract: SourceAnswerContract | null;
};

/**
 * Generate Markdown directly from the original OpenAI file input without any
 * course/database writes. Production ingestion and the QA page share the same
 * source-packet synthesis function. Content quality is requested in the prompt;
 * the caller does not retry, repair, rewrite, or fall back to extracted PDF text.
 */
export async function prepareSourceMarkdownNotebook(args: {
  sourceTitle: string;
  sourceKind: SourceUploadKind;
  sourceFileMime?: string | null;
  text: string;
  rawFileHash?: string | null;
  openaiFileId?: string | null;
  parser?: string | null;
  pageCount?: number | null;
  slideCount?: number | null;
  language?: 'zh-CN' | 'en-US';
  usageProfile?: SourceUsageProfile;
  model?: LanguageModel;
  modelProviderId?: string | null;
}): Promise<SourceMarkdownNotebookPreview> {
  const processedText = compact(args.text, MAX_SOURCE_TEXT_CHARS);
  const sourceHash =
    args.rawFileHash?.trim() ||
    sha256([args.sourceTitle, args.sourceKind, processedText].join('\n\n'));
  const topic = extractTopic({
    sourceTitle: args.sourceTitle,
    text: processedText,
    artifacts: [],
    drafts: [],
  });
  let sourcePacket = buildSourcePacket({
    sourceTitle: args.sourceTitle,
    sourceKind: args.sourceKind,
    sourceFileMime: args.sourceFileMime,
    sourceHash,
    rawFileHash: args.rawFileHash,
    openaiFileId: args.openaiFileId,
    parser: args.parser,
    pageCount: args.pageCount,
    slideCount: args.slideCount,
    courseCode: null,
    topic,
    text: processedText,
    allQuestionUpload: false,
    problemExtractionEligible: false,
    problemSignalCount: 0,
    usageProfile: args.usageProfile,
    artifacts: [],
    drafts: [],
  });
  const synthesis = await synthesizeSourcePacketWithModel({
    model: args.model,
    modelProviderId: args.modelProviderId,
    sourcePacket,
    sourceTitle: args.sourceTitle,
    sourceKind: args.sourceKind,
    sourceFileMime: args.sourceFileMime,
    openaiFileId: args.openaiFileId,
    sourceHash,
    topic,
    text: processedText,
    language: args.language || 'zh-CN',
    usageProfileOverride: args.usageProfile,
  });
  sourcePacket = synthesis.sourcePacket;
  const resolvedTopic = sourcePacket.classification.topic || topic;
  return {
    source: {
      title: args.sourceTitle,
      hash: sourceHash,
      openaiFileId: args.openaiFileId || null,
      aiSynthesisInput: synthesis.inputMode,
    },
    classification: {
      documentType: sourcePacket.classification.documentType,
      usageProfile: sourcePacket.classification.usageProfile,
      topic: resolvedTopic,
      courseCode: sourcePacket.answerContract?.courseCode || null,
    },
    title: resolvedTopic,
    routing:
      synthesis.routing ||
      (() => {
        throw new Error('Notebook routing result is missing.');
      })(),
    studyGuide:
      synthesis.studyGuide ||
      (() => {
        throw new Error('Notebook study guide is missing.');
      })(),
    sections: sourcePacket.notebookSections.map((section) => ({
      key: section.key,
      title: section.title,
      summary: section.summary,
      markdown: section.markdown,
    })),
    answerContract: sourcePacket.answerContract || null,
  };
}
