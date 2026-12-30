import type {
  SourcePacket,
  SourceStructuredNotes,
  SourceUsageProfile,
} from '@/features/memory/server/source-packet';
import { compact, sentenceFragment, collapseSpaces, cleanTitle } from './text';

export function stripMarkdownForMemory(input: string): string {
  return compact(
    input
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^\s*[-*]\s+/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\n{2,}/g, '\n')
      .trim(),
    2_400,
  );
}

export function sourceMemoryBoundary(sourcePacket: SourcePacket): string {
  if (sourcePacket.classification.usageProfile === 'daily_use') {
    return '使用边界：这是日常资料索引，不是课程公共规则、答题模板或科研结论；涉及个人安排、偏好和待办时，应优先进入私有上下文并按需回查原文。';
  }
  if (sourcePacket.classification.usageProfile === 'university_course') {
    return '教学边界：这是大学课程资料，应服务课程单元定位、课堂讲解、作业/考试准备和课程模板；完整原文仍应通过 notebook sections/RAG 精确回查。';
  }
  return sourcePacket.classification.documentType === 'paper'
    ? '教学边界：这是论文型资料，不是题库；回答时应解释论文贡献、方法、实验与局限，不要自动伪造题目。'
    : '教学边界：回答时优先检索资料对应的 notebook sections；如果需要练习题，应由单独题目流程生成或导入。';
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function structuredSectionRole(args: {
  key: string;
  title: string;
  usageProfile: SourceUsageProfile;
}): string {
  const text = `${args.key} ${args.title}`.toLowerCase();
  if (args.usageProfile === 'research') {
    if (/background|术语|背景/.test(text)) return 'background';
    if (/method|方法|流程/.test(text)) return 'method';
    if (/result|experiment|实验|结论/.test(text)) return 'experiment';
    if (/limit|局限|关联/.test(text)) return 'limitation';
    return 'overview';
  }
  if (args.usageProfile === 'university_course') {
    if (/目标|position|objective/.test(text)) return 'learning_objectives';
    if (/概念|先修|concept/.test(text)) return 'concepts_prerequisites';
    if (/讲解|flow|课堂/.test(text)) return 'teaching_flow';
    if (/作业|考试|assessment|practice/.test(text)) return 'assessment_practice';
    return 'review_diagnosis';
  }
  if (/待办|decision|risk|决定|风险/.test(text)) return 'actions_decisions';
  if (/时间|timeline|context/.test(text)) return 'timeline_context';
  if (/信息|key-info/.test(text)) return 'key_information';
  if (/索引|追踪|source/.test(text)) return 'source_tracking';
  return 'summary';
}

type StructuredItemSource = {
  sectionKey: string;
  sectionTitle: string;
  text: string;
};

function normalizedSearchText(input: string): string {
  return input.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function sourcePacketStructuredItemSources(sourcePacket: SourcePacket): StructuredItemSource[] {
  return sourcePacket.notebookSections.map((section) => ({
    sectionKey: section.key,
    sectionTitle: section.title,
    text: stripMarkdownForMemory([section.title, section.markdown, section.summary].join('\n')),
  }));
}

function sourceTextFragments(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/(?<=[。！？.!?])\s*|\n+/)
        .map((fragment) => collapseSpaces(fragment.replace(/^[-*]\s+/, '')))
        .filter((fragment) => fragment.length >= 28 && fragment.length <= 260),
    ),
  );
}

function sourceFragmentMatchesLabel(fragment: string, label: string): boolean {
  const normalizedFragment = normalizedSearchText(fragment);
  const normalizedLabel = normalizedSearchText(label);
  if (!normalizedLabel) return false;
  if (normalizedFragment.includes(normalizedLabel)) return true;
  const latinTokens = normalizedLabel.match(/[a-z][a-z0-9_+\-]{2,}/g) || [];
  if (latinTokens.length > 0) {
    return latinTokens.every((token) => normalizedFragment.includes(token));
  }
  const hanTokens = normalizedLabel.match(/[\u3400-\u9fff]{2,}/g) || [];
  if (hanTokens.length > 0 && hanTokens.every((token) => normalizedFragment.includes(token))) {
    return true;
  }
  const hanChars = normalizedLabel.replace(/[^\u3400-\u9fff]/g, '');
  if (hanChars.length < 4) return false;
  const bigrams = Array.from({ length: hanChars.length - 1 }, (_, index) =>
    hanChars.slice(index, index + 2),
  );
  const hits = bigrams.filter((token) => normalizedFragment.includes(token)).length;
  return hits >= Math.min(3, Math.max(2, Math.ceil(bigrams.length * 0.45)));
}

function structuredItemSourcePreference(
  sectionTitle: string,
  itemKind: 'concept' | 'method',
): number {
  const title = normalizedSearchText(sectionTitle);
  if (itemKind === 'method') {
    if (/方法|框架|method|pipeline|流程/.test(title)) return 10;
    if (/实验|结论|result|experiment|评估/.test(title)) return 5;
    if (/总览|overview/.test(title)) return 1;
    return 0;
  }
  if (/背景|问题|术语|concept|background/.test(title)) return 8;
  if (/总览|overview/.test(title)) return 5;
  if (/方法|框架|method/.test(title)) return 3;
  return 0;
}

function structuredItemEvidence(args: {
  label: string;
  itemKind: 'concept' | 'method';
  sources: StructuredItemSource[];
}): { detail: string | null; evidenceRefs: string[] } {
  const labelPattern = new RegExp(escapeRegExp(args.label), 'i');
  let best: {
    detail: string;
    evidenceRefs: string[];
    score: number;
  } | null = null;
  for (const source of args.sources) {
    const fragments = sourceTextFragments(source.text);
    const sourceScore = structuredItemSourcePreference(source.sectionTitle, args.itemKind);
    for (const fragment of fragments) {
      const exact = labelPattern.test(fragment);
      const fuzzy = exact || sourceFragmentMatchesLabel(fragment, args.label);
      if (!fuzzy) continue;
      const cleaned = compact(fragment.replace(/^#{1,6}\s+/, ''), 220);
      if (cleaned.length < Math.min(42, args.label.length + 12)) continue;
      const score =
        (exact ? 24 : 12) +
        sourceScore +
        Math.min(8, Math.floor(cleaned.length / 36)) -
        (/^(?:来源|文档类型|课程|sourceHash)[：:]/.test(cleaned) ? 12 : 0);
      if (!best || score > best.score) {
        best = {
          detail: cleaned,
          evidenceRefs: [source.sectionTitle],
          score,
        };
      }
    }
  }
  return best
    ? { detail: best.detail, evidenceRefs: best.evidenceRefs }
    : { detail: null, evidenceRefs: [] };
}

function structuredItemFallbackDetail(args: {
  label: string;
  itemKind: 'concept' | 'method';
  usageProfile: SourceUsageProfile;
}): string {
  if (args.itemKind === 'method') {
    if (args.usageProfile === 'research') {
      return `${args.label} 是这份论文的方法/工具线索；讲解时要说明它在 pipeline 的哪个环节出现、输入输出是什么、它支撑了哪类实验或评估。`;
    }
    if (args.usageProfile === 'university_course') {
      return `${args.label} 是课程中的方法或流程入口；讲解时应配合例子说明步骤、适用条件和常见误用。`;
    }
    return `${args.label} 是资料中的流程或行动入口；使用时应追踪它对应的对象、负责人、时间和下一步动作。`;
  }

  if (args.usageProfile === 'research') {
    return `${args.label} 是这份论文的核心检索概念；回答时要回到原文 section/RAG，说明它和研究问题、方法框架或实验指标的关系。`;
  }
  if (args.usageProfile === 'university_course') {
    return `${args.label} 是课程学习概念；讲解时应补上定义、先修关系、课堂例子和作业/考试接口。`;
  }
  return `${args.label} 是日常资料中的检索对象；回答时应回到原文确认它对应的人、事、时间或后续动作。`;
}

function isNonKnowledgeMetadataConcept(value: string, usageProfile: SourceUsageProfile): boolean {
  if (usageProfile === 'daily_use') return false;
  const normalized = collapseSpaces(value.normalize('NFKC')).trim();
  return (
    /^(?:MAT|CSC|CPSC|STA|PHY|CHEM|BIO|ECO)\s*-?\s*\d{3}$/i.test(normalized) ||
    /^(?:UTSG|UTM|UTSC|week\s*\d+|class\s*\d*)$/i.test(normalized) ||
    /^\d{4}[/-]\d{1,2}[/-]\d{1,2}$/.test(normalized) ||
    /(?:education|university|college|校区|导师|教师|讲师|免责声明|提供方)/i.test(normalized) ||
    /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}$/.test(normalized)
  );
}

function knownCourseConceptDetail(label: string): string | null {
  const normalized = normalizedSearchText(label).replace(/\s+/g, '');
  if (normalized === 'series' || normalized.includes('级数')) {
    return '级数由部分和序列 S_n 定义；当 lim S_n 存在且有限时级数收敛，否则发散。';
  }
  if (normalized.includes('部分和')) {
    return '部分和 S_n=a_1+⋯+a_n；研究级数敛散，本质上是研究部分和序列的极限。';
  }
  if (normalized.includes('收敛')) {
    return '收敛表示部分和序列趋于有限极限；不能只由一般项 a_n→0 推出。';
  }
  if (normalized.includes('发散')) {
    return '发散表示部分和没有有限极限；a_n 不趋于 0 或极限不存在时可直接判发散。';
  }
  return null;
}

function knownCourseMethodDetail(label: string): string | null {
  const normalized = normalizedSearchText(label).replace(/\s+/g, '');
  if (normalized.includes('发散判别') || normalized.includes('divergencetest')) {
    return '先计算 lim a_n。若极限不为 0 或不存在，则级数发散；若等于 0，此法无结论，必须换方法。';
  }
  if (normalized.includes('积分判别') || normalized.includes('integraltest')) {
    return '把 a_n 写成 f(n)，先检查 f 在 [1,∞) 连续、为正、递减；再用反常积分与级数同敛散。';
  }
  if (normalized.includes('比较法') || normalized.includes('comparisontest')) {
    return '用于正项级数：把 a_n 与已知基准级数 b_n 比较；比较方向必须与要证明的收敛或发散一致。';
  }
  if (normalized.includes('比值判别') || normalized.includes('ratiotest')) {
    return '计算 L=lim|a_{n+1}/a_n|。L<1 收敛，L>1 发散，L=1 无结论。';
  }
  if (normalized.includes('部分和求极限')) {
    return '先写部分和 S_n，再计算 lim S_n；极限存在且有限则收敛，否则发散。';
  }
  return null;
}

function structuredItems(args: {
  values: string[];
  sourcePacket: SourcePacket;
  usageProfile: SourceUsageProfile;
  itemKind: 'concept' | 'method';
}): Array<{
  label: string;
  detail: string;
  evidenceRefs?: string[];
}> {
  const sources = sourcePacketStructuredItemSources(args.sourcePacket);
  const blocked = new Set(
    [
      args.sourcePacket.source.title,
      args.sourcePacket.classification.topic,
      cleanTitle(args.sourcePacket.source.title),
      cleanTitle(args.sourcePacket.classification.topic),
    ]
      .map(normalizedSearchText)
      .filter(Boolean),
  );
  const filteredValues = args.values.filter((value) => {
    const normalized = normalizedSearchText(value);
    if (!normalized) return false;
    if (args.itemKind === 'concept' && blocked.has(normalized)) return false;
    if (args.itemKind === 'concept' && /^\d{4}$/.test(value.trim())) return false;
    if (args.itemKind === 'concept' && isNonKnowledgeMetadataConcept(value, args.usageProfile)) {
      return false;
    }
    return true;
  });
  const values = filteredValues;
  return values.slice(0, 10).map((value) => {
    const evidence = structuredItemEvidence({
      label: value,
      itemKind: args.itemKind,
      sources,
    });
    return {
      label: value,
      detail:
        (args.usageProfile === 'university_course' && args.itemKind === 'concept'
          ? knownCourseConceptDetail(value)
          : null) ||
        (args.usageProfile === 'university_course' && args.itemKind === 'method'
          ? knownCourseMethodDetail(value)
          : null) ||
        evidence.detail ||
        structuredItemFallbackDetail({
          label: value,
          itemKind: args.itemKind,
          usageProfile: args.usageProfile,
        }),
      evidenceRefs: evidence.evidenceRefs,
    };
  });
}

function sourceRetrievalTriggers(args: {
  topic: string;
  sourcePacket: SourcePacket;
  usageProfile: SourceUsageProfile;
}): string[] {
  const base = [
    args.topic,
    ...args.sourcePacket.graph.concepts
      .filter((concept) => !isNonKnowledgeMetadataConcept(concept, args.usageProfile))
      .slice(0, 6),
    ...args.sourcePacket.graph.methods.slice(0, 4),
  ]
    .map((item) => cleanTitle(item))
    .filter(Boolean);
  const contextual =
    args.usageProfile === 'research'
      ? ['论文贡献', '方法 pipeline', '实验指标', '局限边界', '相关 work 对比']
      : args.usageProfile === 'university_course'
        ? ['课程目标', '先修概念', '课堂讲解', '作业考试', '复习易错点']
        : ['关键信息', '待办事项', '决定记录', '截止时间', '后续追踪'];
  return Array.from(new Set([...base, ...contextual])).slice(0, 14);
}

type StructuredControlItem = {
  label: string;
  detail: string;
  evidenceRefs?: string[];
};

type StructuredControlSection = {
  title: string;
  role: string;
  summary: string;
  evidenceRefs: string[];
};

function sourceControlSectionSummary(
  sections: StructuredControlSection[],
  role: string,
  fallback = '',
): string {
  return sections.find((section) => section.role === role)?.summary || fallback;
}

function structuredControlItemLabels(items: StructuredControlItem[], max = 4): string {
  return items
    .slice(0, max)
    .map((item) => item.label)
    .filter(Boolean)
    .join('、');
}

function structuredControlMethodLine(methods: StructuredControlItem[], fallback: string): string {
  const method = methods[0];
  if (!method) return fallback;
  return `${method.label}：${compact(method.detail, 150)}`;
}

function sourceSpecificControlSummary(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  sections: StructuredControlSection[];
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
}): string {
  const overview = sourceControlSectionSummary(args.sections, 'overview', args.topic);
  const method = sourceControlSectionSummary(args.sections, 'method');
  const experiment = sourceControlSectionSummary(args.sections, 'experiment');
  const conceptLine = structuredControlItemLabels(args.concepts, 5);
  const methodLine = structuredControlItemLabels(args.methods, 4);
  if (args.usageProfile === 'research') {
    return compact(
      [
        `这篇资料讲「${args.topic}」：${overview}`,
        method ? `方法主线是 ${method}` : '',
        experiment ? `证据主线是 ${experiment}` : '',
        conceptLine ? `课程召回时把它定位到这些概念：${conceptLine}。` : '',
        methodLine ? `方法入口包括：${methodLine}。` : '',
      ]
        .filter(Boolean)
        .join(' '),
      720,
    );
  }
  if (args.usageProfile === 'university_course') {
    return compact(
      [
        `这份资料补充课程单元「${args.topic}」：${overview}`,
        method ? `课堂讲解应围绕 ${method}` : '',
        conceptLine ? `先修/核心概念是 ${conceptLine}。` : '',
      ]
        .filter(Boolean)
        .join(' '),
      620,
    );
  }
  return compact(`这份资料是「${args.topic}」的个人检索入口：${overview}`, 520);
}

function sourceSpecificPlacement(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  sections: StructuredControlSection[];
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
  templateTitles: string[];
}): Array<{ label: string; detail: string }> {
  const overview = sourceControlSectionSummary(args.sections, 'overview', args.topic);
  const method = sourceControlSectionSummary(args.sections, 'method');
  const limitation = sourceControlSectionSummary(args.sections, 'limitation');
  const conceptLine = structuredControlItemLabels(args.concepts, 6) || args.topic;
  const methodLine = structuredControlMethodLine(args.methods, method || '回到方法 section');
  const rows = [
    { label: args.usageProfile === 'research' ? '资料主张' : '课程单元', detail: overview },
    { label: '核心概念入口', detail: conceptLine },
    { label: '方法入口', detail: methodLine },
  ];
  if (limitation) rows.push({ label: '证据边界', detail: limitation });
  if (args.templateTitles.length > 0) {
    rows.push({ label: '模板线索', detail: args.templateTitles.join('；') });
  }
  return rows;
}

function sourceSpecificUseWhen(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
  sections: StructuredControlSection[];
}): string[] {
  const conceptLine = structuredControlItemLabels(args.concepts, 4);
  const methodLine = structuredControlItemLabels(args.methods, 3);
  const experiment = sourceControlSectionSummary(args.sections, 'experiment');
  if (args.usageProfile === 'research') {
    return [
      conceptLine
        ? `学生问 ${conceptLine} 与「${args.topic}」的关系时，用它做资料入口。`
        : `学生问「${args.topic}」这篇资料在讲什么时，用它做资料入口。`,
      methodLine
        ? `需要解释 ${methodLine} 的工作流、输入输出或评估接口时召回。`
        : '需要解释论文方法链路时召回。',
      experiment
        ? `讨论实验指标、结果主张或 baseline 时，先召回这份资料再回到对应 section/RAG。`
        : '讨论论文证据、指标或结果主张时召回。',
      '需要对比 SMILES/图结构/图像表征等路线时，把它作为“图像表征路线”的案例。',
    ];
  }
  if (args.usageProfile === 'university_course') {
    return [
      conceptLine ? `讲到 ${conceptLine} 时召回这份资料。` : `讲到「${args.topic}」单元时召回。`,
      methodLine
        ? `需要把 ${methodLine} 转成课堂步骤、例子或复习题时使用。`
        : '需要把资料转成课堂讲解或复习清单时使用。',
      '跨 notebook 搜索同一课程资料来源时使用。',
    ];
  }
  return ['用户问这份资料里的关键信息时使用。', '用户追踪日期、决定、待办或后续动作时使用。'];
}

function sourceSpecificDoNotUseWhen(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  concepts: StructuredControlItem[];
  sections: StructuredControlSection[];
}): string[] {
  const conceptLine = structuredControlItemLabels(args.concepts, 3);
  const limitation = sourceControlSectionSummary(args.sections, 'limitation');
  if (args.usageProfile === 'research') {
    return [
      `问题不涉及「${args.topic}」${conceptLine ? `、${conceptLine}` : ''} 或相邻研究路线时，不要强行召回。`,
      '用户要逐字引用、具体数值、表格结果或实验设置时，必须转到 notebook section/RAG，不只用课程控制层。',
      limitation
        ? `不要越过论文边界：${compact(limitation, 180)}`
        : '不要把作者 claim 外推成湿实验验证、真实活性、3D 构象或合成路线结论。',
    ];
  }
  return [
    `问题不属于「${args.topic}」或本课程单元时不要召回。`,
    '需要逐字引用或精确页内证据时，必须回到 notebook/RAG。',
  ];
}

function sourceSpecificTeachingMoves(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  sections: StructuredControlSection[];
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
}): string[] {
  const overview = sourceControlSectionSummary(args.sections, 'overview', args.topic);
  const background = sourceControlSectionSummary(args.sections, 'background');
  const method = sourceControlSectionSummary(args.sections, 'method');
  const experiment = sourceControlSectionSummary(args.sections, 'experiment');
  const limitation = sourceControlSectionSummary(args.sections, 'limitation');
  const conceptLine = structuredControlItemLabels(args.concepts, 4);
  const methodLine = structuredControlItemLabels(args.methods, 4);
  if (args.usageProfile === 'research') {
    return [
      `先用一句话定主线：${compact(overview, 180)}`,
      background
        ? `再解释问题背景：${compact(background, 180)}`
        : conceptLine
          ? `再把核心概念摆出来：${conceptLine}。`
          : '再解释论文要解决的研究缺口。',
      method
        ? `接着讲方法链路：${compact(method, 200)}`
        : `接着讲方法入口：${methodLine || '回到方法 section'}。`,
      experiment ? `然后讲证据：${compact(experiment, 180)}` : '然后讲实验指标、结果和 baseline。',
      limitation ? `最后讲边界：${compact(limitation, 180)}` : '最后讲不能外推的地方。',
    ];
  }
  return [
    `先定位课程单元：${compact(overview, 180)}`,
    conceptLine ? `再补先修和核心概念：${conceptLine}。` : '再补先修和核心概念。',
    method ? `接着转成课堂步骤：${compact(method, 180)}` : '接着转成课堂步骤或例题。',
    '最后生成复习提醒，并标出需要回到原文/RAG 的证据点。',
  ];
}

function sourceSpecificNotebookSummary(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  sections: StructuredControlSection[];
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
}): string {
  const overview = sourceControlSectionSummary(args.sections, 'overview', args.topic);
  const background =
    sourceControlSectionSummary(args.sections, 'background') ||
    sourceControlSectionSummary(args.sections, 'learning_objectives');
  const method =
    sourceControlSectionSummary(args.sections, 'method') ||
    sourceControlSectionSummary(args.sections, 'teaching_flow') ||
    sourceControlSectionSummary(args.sections, 'actions_decisions');
  const experiment =
    sourceControlSectionSummary(args.sections, 'experiment') ||
    sourceControlSectionSummary(args.sections, 'assessment_practice') ||
    sourceControlSectionSummary(args.sections, 'review_diagnosis');
  const limitation = sourceControlSectionSummary(args.sections, 'limitation');
  const conceptLine = structuredControlItemLabels(args.concepts, 5);
  const methodLine = structuredControlItemLabels(args.methods, 4);

  if (args.usageProfile === 'research') {
    return compact(
      [
        `这本笔记围绕「${args.topic}」做论文精读：${overview}`,
        background ? `先读研究动机：${sentenceFragment(background, 180)}。` : '',
        method ? `主体读方法链路：${sentenceFragment(method, 220)}。` : '',
        experiment ? `证据部分看：${sentenceFragment(experiment, 180)}。` : '',
        limitation ? `最后收束边界：${sentenceFragment(limitation, 160)}。` : '',
        conceptLine ? `检索时优先从 ${conceptLine} 进入。` : '',
        methodLine ? `方法/工具入口是 ${methodLine}。` : '',
      ]
        .filter(Boolean)
        .join(' '),
      780,
    );
  }

  if (args.usageProfile === 'university_course') {
    return compact(
      [
        `这本笔记把「${args.topic}」整理成可学习的课程材料：${overview}`,
        conceptLine ? `先抓 ${conceptLine}。` : '',
        method ? `讲解顺序围绕 ${sentenceFragment(method, 200)}。` : '',
        experiment ? `练习或评估时回到 ${sentenceFragment(experiment, 160)}。` : '',
      ]
        .filter(Boolean)
        .join(' '),
      680,
    );
  }

  return compact(
    [
      `这本笔记是「${args.topic}」的个人资料索引：${overview}`,
      method ? `查动作或流程时看 ${sentenceFragment(method, 180)}。` : '',
      conceptLine ? `检索入口包括 ${conceptLine}。` : '',
    ]
      .filter(Boolean)
      .join(' '),
    560,
  );
}

function sourceSpecificNotebookLearningPath(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  sections: StructuredControlSection[];
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
}): string[] {
  const sectionByRole = (role: string) => args.sections.find((section) => section.role === role);
  const orderedRoles =
    args.usageProfile === 'research'
      ? ['overview', 'background', 'method', 'experiment', 'limitation']
      : args.usageProfile === 'university_course'
        ? [
            'learning_objectives',
            'concepts_prerequisites',
            'teaching_flow',
            'assessment_practice',
            'review_diagnosis',
          ]
        : [
            'summary',
            'key_information',
            'timeline_context',
            'actions_decisions',
            'source_tracking',
          ];
  const usedTitles = new Set<string>();
  const path = orderedRoles
    .map((role) => sectionByRole(role))
    .filter((section): section is StructuredControlSection => Boolean(section))
    .map((section) => {
      usedTitles.add(section.title);
      return `${section.title}：${compact(section.summary, 180)}`;
    });

  for (const section of args.sections) {
    if (path.length >= 6) break;
    if (usedTitles.has(section.title)) continue;
    usedTitles.add(section.title);
    path.push(`${section.title}：${compact(section.summary, 180)}`);
  }

  if (path.length === 0) {
    path.push(`${args.topic}：先读笔记本摘要，再回到 RAG 查原文证据。`);
  }
  return path.slice(0, 6);
}

function sourceSpecificNotebookTakeaways(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  sections: StructuredControlSection[];
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
}): string[] {
  const overview =
    sourceControlSectionSummary(args.sections, 'overview') ||
    sourceControlSectionSummary(args.sections, 'learning_objectives') ||
    sourceControlSectionSummary(args.sections, 'summary');
  const method =
    sourceControlSectionSummary(args.sections, 'method') ||
    sourceControlSectionSummary(args.sections, 'teaching_flow') ||
    sourceControlSectionSummary(args.sections, 'actions_decisions');
  const experiment =
    sourceControlSectionSummary(args.sections, 'experiment') ||
    sourceControlSectionSummary(args.sections, 'assessment_practice') ||
    sourceControlSectionSummary(args.sections, 'review_diagnosis');
  const limitation = sourceControlSectionSummary(args.sections, 'limitation');
  const conceptLine = structuredControlItemLabels(args.concepts, 4);
  const methodLine = structuredControlItemLabels(args.methods, 4);
  const takeaways =
    args.usageProfile === 'research'
      ? [
          overview ? `主张：${compact(overview, 180)}` : `主题：${args.topic}`,
          method ? `方法：${compact(method, 180)}` : methodLine ? `方法入口：${methodLine}` : '',
          experiment ? `证据：${compact(experiment, 180)}` : '',
          conceptLine ? `概念：${conceptLine}` : '',
          limitation ? `边界：${compact(limitation, 180)}` : '',
        ]
      : args.usageProfile === 'university_course'
        ? [
            overview ? `课程位置：${compact(overview, 180)}` : `课程单元：${args.topic}`,
            conceptLine ? `先修/核心概念：${conceptLine}` : '',
            method ? `讲解主线：${compact(method, 180)}` : '',
            limitation ? `易错边界：${compact(limitation, 180)}` : '',
          ]
        : [
            overview ? `关键信息：${compact(overview, 180)}` : `资料主题：${args.topic}`,
            method ? `行动/流程：${compact(method, 180)}` : '',
            conceptLine ? `检索入口：${conceptLine}` : '',
          ];
  return takeaways.filter(Boolean).slice(0, 6);
}

function sourceSpecificNotebookAnswerStrategy(args: {
  topic: string;
  usageProfile: SourceUsageProfile;
  concepts: StructuredControlItem[];
  methods: StructuredControlItem[];
}): string[] {
  const conceptLine = structuredControlItemLabels(args.concepts, 4);
  const methodLine = structuredControlItemLabels(args.methods, 4);
  if (args.usageProfile === 'research') {
    return [
      `问「${args.topic}」讲什么时，先用笔记本摘要和学习脉络回答主线。`,
      conceptLine
        ? `问 ${conceptLine} 的定义、作用或关系时，先查概念入口，再回到对应 section。`
        : '问核心概念时，先查概念入口，再回到对应 section。',
      methodLine
        ? `问 ${methodLine} 的工作流时，先查方法/工具入口，再转到方法或实验 section。`
        : '问方法链路时，先查方法/工具入口，再转到方法或实验 section。',
      '问原文引用、精确数值、表格结果或 baseline 细节时，必须使用 notebook section/RAG，不只用这条记忆。',
    ];
  }
  if (args.usageProfile === 'university_course') {
    return [
      `问「${args.topic}」怎么学时，先读学习脉络，再进入对应 section。`,
      conceptLine
        ? `问 ${conceptLine} 时，先查概念入口，再配合课堂例子解释。`
        : '问概念时，先查概念入口，再配合课堂例子解释。',
      '问作业、考试或复习时，先查 Section 导航里的考核/复习入口，再回到原文证据。',
    ];
  }
  return [
    `问「${args.topic}」相关事项时，先用笔记本摘要定位。`,
    '问具体决定、待办、时间或责任人时，转到对应 section/RAG 核对。',
  ];
}

export function buildStructuredSourceNotes(args: {
  sourceTitle: string;
  topic: string;
  sourcePacket: SourcePacket;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  templateTitles: string[];
}): SourceStructuredNotes {
  const usageProfile = args.sourcePacket.classification.usageProfile;
  const sectionCards = args.sections.slice(0, 8).map((section, index) => {
    const packetSection = args.sourcePacket.notebookSections[index];
    return {
      title: section.title,
      role: structuredSectionRole({
        key: packetSection?.key || section.title,
        title: section.title,
        usageProfile,
      }),
      summary: section.summary || packetSection?.summary || '资料段落',
      evidenceRefs: [section.id],
    };
  });
  const retrievalTriggers = sourceRetrievalTriggers({
    topic: args.topic,
    sourcePacket: args.sourcePacket,
    usageProfile,
  });
  const conceptItems = args.sourcePacket.cheatSheet?.keyPoints.length
    ? args.sourcePacket.cheatSheet.keyPoints.map((item) => ({
        label: item.title,
        detail: item.detail,
        evidenceRefs: ['Cheat Sheet / 原文'],
      }))
    : structuredItems({
        values: args.sourcePacket.graph.concepts,
        sourcePacket: args.sourcePacket,
        usageProfile,
        itemKind: 'concept',
      });
  const methodItems = args.sourcePacket.cheatSheet?.methods.length
    ? args.sourcePacket.cheatSheet.methods.map((item) => ({
        label: item.name,
        detail: `${item.trigger}；${item.rule}；边界：${item.boundary}`,
        evidenceRefs: ['Cheat Sheet / 原文'],
      }))
    : structuredItems({
        values: args.sourcePacket.graph.methods,
        sourcePacket: args.sourcePacket,
        usageProfile,
        itemKind: 'method',
      });
  const controlSummary = sourceSpecificControlSummary({
    topic: args.topic,
    usageProfile,
    sections: sectionCards,
    concepts: conceptItems,
    methods: methodItems,
  });
  const controlPlacement = sourceSpecificPlacement({
    topic: args.topic,
    usageProfile,
    sections: sectionCards,
    concepts: conceptItems,
    methods: methodItems,
    templateTitles: args.templateTitles,
  });
  const controlUseWhen = sourceSpecificUseWhen({
    topic: args.topic,
    usageProfile,
    concepts: conceptItems,
    methods: methodItems,
    sections: sectionCards,
  });
  const controlDoNotUseWhen = sourceSpecificDoNotUseWhen({
    topic: args.topic,
    usageProfile,
    concepts: conceptItems,
    sections: sectionCards,
  });
  const controlTeachingMoves = sourceSpecificTeachingMoves({
    topic: args.topic,
    usageProfile,
    sections: sectionCards,
    concepts: conceptItems,
    methods: methodItems,
  });
  const notebookSummary = args.sourcePacket.cheatSheet
    ? compact(
        `${args.sourcePacket.cheatSheet.definition} 主要方法：${args.sourcePacket.cheatSheet.methods.map((item) => item.name).join('、')}。`,
        680,
      )
    : sourceSpecificNotebookSummary({
        topic: args.topic,
        usageProfile,
        sections: sectionCards,
        concepts: conceptItems,
        methods: methodItems,
      });
  const notebookLearningPath = args.sourcePacket.cheatSheet?.learningSteps.length
    ? args.sourcePacket.cheatSheet.learningSteps
    : sourceSpecificNotebookLearningPath({
        topic: args.topic,
        usageProfile,
        sections: sectionCards,
        concepts: conceptItems,
        methods: methodItems,
      });
  const notebookKeyTakeaways = args.sourcePacket.cheatSheet?.keyPoints.length
    ? args.sourcePacket.cheatSheet.keyPoints.map((item) => `${item.title}：${item.detail}`)
    : sourceSpecificNotebookTakeaways({
        topic: args.topic,
        usageProfile,
        sections: sectionCards,
        concepts: conceptItems,
        methods: methodItems,
      });
  const notebookAnswerStrategy = sourceSpecificNotebookAnswerStrategy({
    topic: args.topic,
    usageProfile,
    concepts: conceptItems,
    methods: methodItems,
  });

  if (usageProfile === 'university_course') {
    return {
      version: 1,
      usageProfile,
      notebookKnowledge: {
        componentType: 'course_learning_card',
        title: `课程学习卡：${cleanTitle(args.sourceTitle)}`,
        subtitle: 'Notebook Knowledge Layer',
        summary: notebookSummary,
        learningPath: notebookLearningPath,
        keyTakeaways: notebookKeyTakeaways,
        answerStrategy: notebookAnswerStrategy,
        sections: sectionCards,
        concepts: conceptItems,
        methods: methodItems,
        retrievalTriggers,
      },
      courseControl: {
        componentType: 'course_control_card',
        title: `课程控制卡：${cleanTitle(args.sourceTitle)}`,
        summary: controlSummary,
        placement: controlPlacement,
        useWhen: controlUseWhen,
        doNotUseWhen: controlDoNotUseWhen,
        teachingMoves: controlTeachingMoves,
        boundaryWarnings: [sourceMemoryBoundary(args.sourcePacket)],
        graphLinks: [
          { kind: 'depends_on', items: conceptItems.slice(0, 6).map((item) => item.label) },
          { kind: 'opens_question', items: retrievalTriggers.slice(0, 5) },
        ],
      },
    };
  }

  if (usageProfile === 'daily_use') {
    return {
      version: 1,
      usageProfile,
      notebookKnowledge: {
        componentType: 'daily_index_card',
        title: `日常资料卡：${cleanTitle(args.sourceTitle)}`,
        subtitle: 'Personal Source Index',
        summary: notebookSummary,
        learningPath: notebookLearningPath,
        keyTakeaways: notebookKeyTakeaways,
        answerStrategy: notebookAnswerStrategy,
        sections: sectionCards,
        concepts: conceptItems,
        methods: methodItems,
        retrievalTriggers,
      },
      courseControl: {
        componentType: 'daily_private_card',
        title: `个人追踪卡：${cleanTitle(args.sourceTitle)}`,
        summary: controlSummary,
        placement: [
          ...controlPlacement,
          { label: '公共课程层', detail: '跳过，避免污染课程公共规则。' },
        ],
        useWhen: controlUseWhen,
        doNotUseWhen: ['课程答题模板', '课程知识图谱公共规则', '科研结论引用'],
        teachingMoves: controlTeachingMoves,
        boundaryWarnings: [sourceMemoryBoundary(args.sourcePacket)],
        graphLinks: [{ kind: 'opens_question', items: retrievalTriggers.slice(0, 5) }],
      },
    };
  }

  return {
    version: 1,
    usageProfile,
    notebookKnowledge: {
      componentType: 'research_evidence_card',
      title: `论文精读卡：${cleanTitle(args.sourceTitle)}`,
      subtitle: 'Paper Evidence Card',
      summary: notebookSummary,
      learningPath: notebookLearningPath,
      keyTakeaways: notebookKeyTakeaways,
      answerStrategy: notebookAnswerStrategy,
      sections: sectionCards,
      concepts: conceptItems,
      methods: methodItems,
      retrievalTriggers,
    },
    courseControl: {
      componentType: 'research_control_card',
      title: `研究控制卡：${cleanTitle(args.sourceTitle)}`,
      summary: controlSummary,
      placement: controlPlacement,
      useWhen: controlUseWhen,
      doNotUseWhen: controlDoNotUseWhen,
      teachingMoves: controlTeachingMoves,
      boundaryWarnings: [sourceMemoryBoundary(args.sourcePacket)],
      graphLinks: [
        { kind: 'complements', items: conceptItems.slice(0, 5).map((item) => item.label) },
        { kind: 'opens_question', items: retrievalTriggers.slice(0, 5) },
      ],
    },
  };
}
