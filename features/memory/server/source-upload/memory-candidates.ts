import type { SourceMemoryArtifact } from '@/features/memory/server/source-ingestion';
import type {
  SourceAnswerContract,
  SourcePacket,
  SourceStructuredNotes,
  SourceUsageProfile,
  SourceUploadKind,
} from '@/features/memory/server/source-packet';
import type { MemoryWriteCandidate } from '@/lib/server/memory-write-router';
import type { SourceUploadNotebookCoverResult, SourceUploadIngestionResult } from './types';
import { compact, cleanTitle } from './text';
import { usageProfileLabel } from './classification';
import { stripMarkdownForMemory, sourceMemoryBoundary } from './structured-notes';

function sourceMemoryConceptLine(sourcePacket: SourcePacket): string {
  return sourcePacket.graph.concepts.length
    ? `可检索概念：${sourcePacket.graph.concepts.slice(0, 14).join('；')}。`
    : '';
}

function sourceMemoryMethodLine(sourcePacket: SourcePacket): string {
  return sourcePacket.graph.methods.length
    ? `方法/流程线索：${sourcePacket.graph.methods.slice(0, 10).join('；')}。`
    : '';
}

export function buildAnswerContractMemoryCandidate(args: {
  courseId: string;
  currentCourseCode: string | null;
  sourceTitle: string;
  sourceHash: string;
  sourcePacket: SourcePacket;
}): MemoryWriteCandidate | null {
  const contract = args.sourcePacket.answerContract;
  if (!contract?.shouldPersist || contract.rules.length === 0) return null;
  const normalizeCourseCode = (value: string | null) =>
    value?.toUpperCase().replace(/\s+/g, '') || '';
  const currentCourseCode = normalizeCourseCode(args.currentCourseCode);
  const sourceCourseCode = normalizeCourseCode(contract.courseCode);
  if (currentCourseCode && sourceCourseCode && currentCourseCode !== sourceCourseCode) {
    return null;
  }
  const categoryLabels: Record<SourceAnswerContract['rules'][number]['category'], string> = {
    solution_format: '解题格式',
    method_choice: '选法顺序',
    notation: '符号与记号',
    proof_style: '证明风格',
    grading: '评分与检查',
    forbidden_move: '禁止做法',
    private_setting: '课程私域设置',
  };
  const text = [
    `# ${contract.title}`,
    '',
    contract.courseCode ? `课程：${contract.courseCode}` : '',
    contract.summary,
    '',
    ...contract.rules.flatMap((rule, index) => [
      `## ${index + 1}. ${categoryLabels[rule.category]}`,
      rule.rule,
      ...(rule.when ? [`- 适用时机：${rule.when}`] : []),
      ...(rule.example ? [`- 格式示例：${rule.example}`] : []),
      `- 证据：${rule.evidence}`,
      '',
    ]),
    '> 仅把这些会改变答案形状的本地规则用于后续回答；普通定义、公式与完整例题仍从 notebook/RAG 检索。',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    trigger: 'source_import',
    contentType: 'course_requirement',
    targetType: 'course',
    targetId: args.courseId,
    privacy: 'public',
    source: 'openai-file-answer-contract',
    sourceRef: {
      sourceTitle: args.sourceTitle,
      sourceHash: args.sourceHash,
      sourceCourseCode: contract.courseCode,
    },
    studyMemory: {
      targetType: 'course',
      targetId: args.courseId,
      scope: 'public',
      kind: 'course_template',
      title: contract.title,
      text,
      reason: '从原始文件直接识别出的课程专属解题格式、教师偏好或私域规则。',
      sourceReferences: contract.rules.map((rule, index) => ({
        order: index + 1,
        title: args.sourceTitle,
        why: rule.evidence,
        sourceHash: args.sourceHash,
        courseCode: contract.courseCode,
      })),
    },
  };
}

function sourceMemorySectionDigest(args: {
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourcePacket: SourcePacket;
  maxExcerptChars?: number;
}): string[] {
  return args.sourcePacket.notebookSections.slice(0, 6).map((section, index) => {
    const persisted = args.sections.find((item) => item.title === section.title);
    const summary = persisted?.summary || section.summary;
    const excerpt = stripMarkdownForMemory(section.markdown)
      .replace(new RegExp(`^${section.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '')
      .trim();
    return compact(
      `${index + 1}. ${section.title}: ${summary || '资料段落'}${
        excerpt ? `\n${compact(excerpt, args.maxExcerptChars ?? 360)}` : ''
      }`,
      560,
    );
  });
}

function markdownCell(value: string | null | undefined): string {
  return compact(value || '无', 260)
    .replace(/\|/g, '\\|')
    .replace(/\n+/g, '<br>');
}

function markdownList(items: string[], fallback = '无'): string {
  const cleaned = items.map((item) => compact(item, 220)).filter((item) => item.trim());
  if (cleaned.length === 0) return `- ${fallback}`;
  return cleaned.map((item) => `- ${item}`).join('\n');
}

function structuredMemorySectionQuestion(section: { title: string; role: string }): string {
  if (section.role === 'overview') return '这份资料的核心主张是什么？';
  if (section.role === 'background') return '为什么需要这个研究问题？';
  if (section.role === 'method') return '作者用了什么方法链路？';
  if (section.role === 'experiment') return '哪些实验/指标支撑结论？';
  if (section.role === 'limitation') return '哪些结论不能外推？';
  if (section.role === 'learning_objectives') return '学生学完应该会什么？';
  if (section.role === 'concepts_prerequisites') return '先修和核心概念是什么？';
  if (section.role === 'teaching_flow') return '课堂应该按什么顺序讲？';
  if (section.role === 'assessment_practice') return '作业、考试或练习怎么连接？';
  if (section.role === 'review_diagnosis') return '复习时应优先查哪里？';
  if (section.role === 'actions_decisions') return '有哪些决定、待办或下一步？';
  if (section.role === 'timeline_context') return '时间线和上下文是什么？';
  if (section.role === 'key_information') return '哪些信息需要直接查询？';
  return `什么时候查「${section.title}」？`;
}

function structuredMemorySectionNavigationTable(notes: SourceStructuredNotes): string[] {
  const sections = notes.notebookKnowledge.sections.slice(0, 8);
  if (sections.length === 0) return ['无结构化 section。'];
  return [
    '| Section | 它回答的问题 | 关键内容 | 证据入口 |',
    '| --- | --- | --- | --- |',
    ...sections.map(
      (section) =>
        `| ${markdownCell(section.title)} | ${markdownCell(structuredMemorySectionQuestion(section))} | ${markdownCell(section.summary)} | ${markdownCell(section.evidenceRefs.join('；') || '回到 notebook/RAG')} |`,
    ),
  ];
}

function structuredMemoryItemTable(
  items: Array<{ label: string; detail: string; evidenceRefs?: string[] }>,
  emptyText: string,
  itemKind: 'concept' | 'method',
): string[] {
  const candidateRows = items.slice(0, 10);
  const evidencedRows = candidateRows.filter((item) => item.evidenceRefs?.length);
  const rows = evidencedRows.length > 0 ? evidencedRows : candidateRows;
  if (rows.length === 0) return [emptyText];
  const headers =
    itemKind === 'concept'
      ? ['概念', '解释/重要性', '证据入口']
      : ['方法/工具', '作用/怎么用', '证据入口'];
  return [
    `| ${headers.map(markdownCell).join(' | ')} |`,
    '| --- | --- | --- |',
    ...rows.map(
      (item) =>
        `| ${markdownCell(item.label)} | ${markdownCell(item.detail)} | ${markdownCell(item.evidenceRefs?.join('；') || '回到对应 section/RAG')} |`,
    ),
  ];
}

function buildStructuredCourseMemoryText(args: {
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourcePacket: SourcePacket;
  templateTitles: string[];
  notebookId: string | null;
  notes: SourceStructuredNotes;
}): string {
  const control = args.notes.courseControl;
  const knowledge = args.notes.notebookKnowledge;
  const placementRows = control?.placement.slice(0, 8) || [];
  const graphRows = control?.graphLinks.slice(0, 6) || [];

  return compact(
    [
      `# 课程控制层：${cleanTitle(args.sourceTitle)}`,
      '',
      '| 字段 | 结构化值 |',
      '| --- | --- |',
      `| 主题 | ${markdownCell(args.topic)} |`,
      `| 使用链路 | ${markdownCell(usageProfileLabel(args.sourcePacket.classification.usageProfile))} |`,
      `| 资料类型 | ${markdownCell(args.sourcePacket.classification.documentType)} |`,
      `| 控制组件 | ${markdownCell(control?.componentType || 'course_control_card')} |`,
      `| 对应 Notebook | ${markdownCell(args.notebookId || 'N/A')} |`,
      `| 可查询 Sections | ${markdownCell(args.sections.map((section) => section.title).join('；') || '无')} |`,
      `| 模板/答题契约 | ${markdownCell(args.templateTitles.join('；') || '未识别到静态课程模板')} |`,
      '',
      '## 控制摘要',
      control?.summary || knowledge.summary,
      '',
      '## 课程定位',
      placementRows.length
        ? [
            '| 维度 | 控制值 |',
            '| --- | --- |',
            ...placementRows.map(
              (item) => `| ${markdownCell(item.label)} | ${markdownCell(item.detail)} |`,
            ),
          ].join('\n')
        : '无额外课程定位。',
      '',
      '## 何时使用',
      markdownList(control?.useWhen || [], '没有可升级为课程控制层的使用场景。'),
      '',
      '## 不要用于',
      markdownList(control?.doNotUseWhen || [], '无额外限制；仍需回到原文证据核对。'),
      '',
      '## 教学动作',
      markdownList(control?.teachingMoves || [], '先检索 notebook/RAG，再组织回答。'),
      '',
      '## 图谱连接',
      graphRows.length
        ? [
            '| 关系 | 节点/触发词 |',
            '| --- | --- |',
            ...graphRows.map(
              (row) => `| ${markdownCell(row.kind)} | ${markdownCell(row.items.join('；'))} |`,
            ),
          ].join('\n')
        : '无图谱连接。',
      '',
      '## 证据边界',
      markdownList(control?.boundaryWarnings || [sourceMemoryBoundary(args.sourcePacket)]),
      '',
      '## 与笔记本知识层的关系',
      '课程控制层只负责“什么时候召回、怎么安排教学、哪些边界不能越过”；逐段讲解、引用原文、生成笔记内容时，应转到笔记本知识层和 RAG。',
    ]
      .filter((line) => String(line).trim())
      .join('\n'),
    5_600,
  );
}

function buildStructuredNotebookMemoryText(args: {
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourcePacket: SourcePacket;
  templateTitles: string[];
  notes: SourceStructuredNotes;
}): string {
  const knowledge = args.notes.notebookKnowledge;
  const control = args.notes.courseControl;
  const learningPath = knowledge.learningPath?.length
    ? knowledge.learningPath
    : knowledge.sections.slice(0, 6).map((section) => `${section.title}：${section.summary}`);
  const keyTakeaways = knowledge.keyTakeaways?.length
    ? knowledge.keyTakeaways
    : knowledge.sections.slice(0, 5).map((section) => `${section.title}：${section.summary}`);
  const answerStrategy = knowledge.answerStrategy?.length
    ? knowledge.answerStrategy
    : [
        '问资料主线时，先读笔记本摘要和学习脉络。',
        '问概念定义或方法作用时，先查概念/方法入口，再回到对应 section。',
        '问原文引用、数值、表格或实验细节时，必须转到 notebook section/RAG。',
      ];

  return compact(
    [
      `# 笔记本知识层：${cleanTitle(args.sourceTitle)}`,
      '',
      '| 字段 | 结构化值 |',
      '| --- | --- |',
      `| 主题 | ${markdownCell(args.topic)} |`,
      `| 使用链路 | ${markdownCell(usageProfileLabel(args.sourcePacket.classification.usageProfile))} |`,
      `| 资料类型 | ${markdownCell(args.sourcePacket.classification.documentType)} |`,
      `| 知识组件 | ${markdownCell(knowledge.componentType)} |`,
      `| Section 数量 | ${markdownCell(String(args.sections.length))} |`,
      `| 模板/答题契约 | ${markdownCell(args.templateTitles.join('；') || '无')} |`,
      '',
      '## 笔记本摘要',
      knowledge.summary,
      '',
      '## 学习脉络',
      markdownList(learningPath, '无学习脉络。'),
      '',
      '## Section 导航',
      structuredMemorySectionNavigationTable(args.notes).join('\n'),
      '',
      '## 可直接复述的要点',
      markdownList(keyTakeaways, '无可复述要点。'),
      '',
      '## 概念入口',
      structuredMemoryItemTable(knowledge.concepts, '无结构化概念入口。', 'concept').join('\n'),
      '',
      '## 方法/工具入口',
      structuredMemoryItemTable(knowledge.methods, '无结构化方法入口。', 'method').join('\n'),
      '',
      '## 检索触发词',
      markdownList(knowledge.retrievalTriggers.slice(0, 12), '无检索触发词。'),
      '',
      '## 查询/回答路径',
      markdownList(answerStrategy),
      '',
      '## 边界',
      markdownList(control?.boundaryWarnings || [sourceMemoryBoundary(args.sourcePacket)]),
    ]
      .filter((line) => String(line).trim())
      .join('\n'),
    6_400,
  );
}

function buildCourseKnowledgeMemoryText(args: {
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourcePacket: SourcePacket;
  templateTitles: string[];
  notebookId: string | null;
}): string {
  if (args.sourcePacket.structuredNotes) {
    return buildStructuredCourseMemoryText({
      ...args,
      notes: args.sourcePacket.structuredNotes,
    });
  }

  if (args.sourcePacket.classification.usageProfile === 'university_course') {
    const digest = sourceMemorySectionDigest({
      sections: args.sections,
      sourcePacket: args.sourcePacket,
      maxExcerptChars: 180,
    }).join('\n');
    const templateLine = args.templateTitles.length
      ? `课程模板/答题契约：${args.templateTitles.join('；')}。后续答题、批改和讲解要优先遵守这些本地要求。`
      : '本次没有识别出可静态注入的课程模板；普通知识点保留在 notebook/RAG 中检索。';
    const conceptLine = sourceMemoryConceptLine(args.sourcePacket);
    const methodLine = sourceMemoryMethodLine(args.sourcePacket);
    return compact(
      [
        `大学课程链路 - 课程控制层：课程新增资料《${args.sourceTitle}》，主题为「${args.topic}」。这条记忆用于同一课程内的教学控制、跨 notebook 检索和复习规划，不是论文综述。`,
        `资料类型判定：${args.sourcePacket.classification.documentType}；链路判定：${usageProfileLabel(args.sourcePacket.classification.usageProfile)}，置信度 ${args.sourcePacket.classification.usageProfileConfidence.toFixed(2)}。`,
        '',
        '课程层应该记住的不是全文，而是：这份资料属于哪个课程单元、它新增哪些学习目标、需要哪些先修概念、和作业/考试/模板有什么关系。',
        '',
        '课程组织线索：',
        digest,
        '',
        templateLine,
        args.sections.length
          ? `对应 notebook ${args.notebookId || 'N/A'} 中有 ${args.sections.length} 个可查询 section。逐段讲解、引用原文、生成复习材料时，应跳到 notebook 层/RAG。`
          : '',
        conceptLine,
        methodLine,
        sourceMemoryBoundary(args.sourcePacket),
      ]
        .filter((line) => line.trim())
        .join('\n'),
      2_800,
    );
  }

  if (args.sourcePacket.classification.usageProfile === 'daily_use') {
    return compact(
      [
        `日常使用链路 - 课程层跳过说明：上传资料《${args.sourceTitle}》主题为「${args.topic}」，但它被判定为日常使用资料，不应升级成课程公共规则。`,
        '如需在当前课程空间中检索，应使用 notebook/RAG；如需记录个人待办、偏好或长期计划，应写入私有记忆而不是课程控制层。',
        sourceMemoryBoundary(args.sourcePacket),
      ].join('\n'),
      1_200,
    );
  }

  const publicSummary = args.sourcePacket.memory?.publicSummary
    ? compact(args.sourcePacket.memory.publicSummary, 1_450)
    : sourceMemorySectionDigest({
        sections: args.sections,
        sourcePacket: args.sourcePacket,
        maxExcerptChars: 180,
      }).join('\n');
  const conceptLine = sourceMemoryConceptLine(args.sourcePacket);
  const methodLine = sourceMemoryMethodLine(args.sourcePacket);
  const templateLine = args.templateTitles.length
    ? `同时识别到课程模板/要求：${args.templateTitles.join('；')}。`
    : '';
  const sectionTitles = args.sections.map((section) => section.title).join('；');

  return compact(
    [
      `课程层记忆：课程新增资料《${args.sourceTitle}》，主题为「${args.topic}」。这条记忆用于同一课程内的跨笔记本问答、检索路由和课程知识地图更新；不要把它当作当前 notebook 的章节笔记原文。`,
      `资料类型判定：${args.sourcePacket.classification.documentType}，置信度 ${args.sourcePacket.classification.confidence.toFixed(2)}。`,
      '',
      '它给课程增加的知识范围：',
      publicSummary,
      '',
      args.sections.length
        ? `对应笔记本 ${args.notebookId || 'N/A'} 中有 ${args.sections.length} 个可查询 section：${sectionTitles}。需要逐段讲解或引用原文时，应跳到笔记本层/RAG，而不是只用这条课程层摘要。`
        : '',
      conceptLine,
      methodLine,
      templateLine,
      sourceMemoryBoundary(args.sourcePacket),
    ]
      .filter((line) => line.trim())
      .join('\n'),
    2_800,
  );
}

function buildNotebookKnowledgeMemoryText(args: {
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourcePacket: SourcePacket;
  templateTitles: string[];
}): string {
  if (args.sourcePacket.structuredNotes) {
    return buildStructuredNotebookMemoryText({
      ...args,
      notes: args.sourcePacket.structuredNotes,
    });
  }

  if (args.sourcePacket.classification.usageProfile === 'university_course') {
    const sectionDigest = sourceMemorySectionDigest({
      sections: args.sections,
      sourcePacket: args.sourcePacket,
      maxExcerptChars: 360,
    });
    const conceptLine = sourceMemoryConceptLine(args.sourcePacket);
    const methodLine = sourceMemoryMethodLine(args.sourcePacket);
    const templateLine = args.templateTitles.length
      ? `本 notebook 带有课程模板/要求线索：${args.templateTitles.join('；')}。`
      : '';

    return compact(
      [
        `大学课程链路 - 笔记本知识层：本 notebook 是资料《${args.sourceTitle}》的课程学习入口，主题为「${args.topic}」。它用于当前 notebook 内的课堂讲解、复习、例题定位和原文回查。`,
        `资料类型判定：${args.sourcePacket.classification.documentType}；链路判定：${usageProfileLabel(args.sourcePacket.classification.usageProfile)}，置信度 ${args.sourcePacket.classification.usageProfileConfidence.toFixed(2)}。`,
        args.sections.length
          ? `可查询纯文本已写入 ${args.sections.length} 个 Markdown sections：${args.sections.map((section) => section.title).join('；')}。`
          : '可查询纯文本已写入本笔记本。',
        '',
        '本 notebook 的课程学习脉络：',
        ...sectionDigest,
        '',
        '回答当前 notebook 的问题时，优先按“课程位置 -> 核心概念 -> 课堂讲解 -> 题目/考试接口 -> 复习易错点”的顺序组织。不要把它写成科研论文综述。',
        conceptLine,
        methodLine,
        templateLine,
        sourceMemoryBoundary(args.sourcePacket),
      ]
        .filter((line) => line.trim())
        .join('\n'),
      3_400,
    );
  }

  if (args.sourcePacket.classification.usageProfile === 'daily_use') {
    const sectionDigest = sourceMemorySectionDigest({
      sections: args.sections,
      sourcePacket: args.sourcePacket,
      maxExcerptChars: 300,
    });
    return compact(
      [
        `日常使用链路 - 笔记本索引层：本 notebook 是资料《${args.sourceTitle}》的个人/日常资料入口，主题为「${args.topic}」。它用于快速查找摘要、关键信息、待办、决定、时间线和原文证据。`,
        `资料类型判定：${args.sourcePacket.classification.documentType}；链路判定：${usageProfileLabel(args.sourcePacket.classification.usageProfile)}，置信度 ${args.sourcePacket.classification.usageProfileConfidence.toFixed(2)}。`,
        args.sections.length
          ? `可查询纯文本已写入 ${args.sections.length} 个 Markdown sections：${args.sections.map((section) => section.title).join('；')}。`
          : '可查询纯文本已写入本笔记本。',
        '',
        '本 notebook 的日常检索入口：',
        ...sectionDigest,
        '',
        '回答时优先帮用户回忆事实、整理行动项、定位截止时间和后续追踪；不要把它提升为课程知识图谱的教学规则。',
        sourceMemoryBoundary(args.sourcePacket),
      ]
        .filter((line) => line.trim())
        .join('\n'),
      2_800,
    );
  }

  const sectionDigest = sourceMemorySectionDigest({
    sections: args.sections,
    sourcePacket: args.sourcePacket,
    maxExcerptChars: 420,
  });
  const conceptLine = sourceMemoryConceptLine(args.sourcePacket);
  const methodLine = sourceMemoryMethodLine(args.sourcePacket);
  const templateLine = args.templateTitles.length
    ? `本笔记本还带有课程模板/要求线索：${args.templateTitles.join('；')}。`
    : '';

  return compact(
    [
      `笔记本层记忆：本 notebook 是资料《${args.sourceTitle}》的局部学习入口，主题为「${args.topic}」。这条记忆用于当前 notebook 内的章节导航、局部讲解、回到原文段落和课堂问答；不要把它当作整门课的全局规则。`,
      `资料类型判定：${args.sourcePacket.classification.documentType}，置信度 ${args.sourcePacket.classification.confidence.toFixed(2)}。`,
      args.sections.length
        ? `可查询纯文本已写入 ${args.sections.length} 个 Markdown sections：${args.sections.map((section) => section.title).join('；')}。`
        : '可查询纯文本已写入本笔记本。',
      '',
      '本 notebook 的章节导航：',
      ...sectionDigest,
      conceptLine,
      methodLine,
      templateLine,
      `${sourceMemoryBoundary(args.sourcePacket)} 当前 notebook 层回答时，应优先使用这些 section 的纯文本笔记和原始证据。`,
    ]
      .filter((line) => line.trim())
      .join('\n'),
    3_400,
  );
}

export function buildNotebookSummaryCandidate(args: {
  notebookId: string;
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourceKind: SourceUploadKind;
  sourceHash: string;
  sourcePacket: SourcePacket;
  artifacts: SourceMemoryArtifact[];
}): MemoryWriteCandidate {
  const templateTitles = args.artifacts
    .filter((artifact) => artifact.staticInjectionCandidate)
    .map((artifact) => artifact.title)
    .slice(0, 8);
  return {
    trigger: 'source_import',
    contentType: 'notebook_requirement',
    targetType: 'notebook',
    targetId: args.notebookId,
    privacy: 'public',
    source: 'source-upload-ingestion',
    sourceRef: {
      sourceTitle: args.sourceTitle,
      sourceKind: args.sourceKind,
      sourceHash: args.sourceHash,
      sectionIds: args.sections.map((section) => section.id),
      documentType: args.sourcePacket.classification.documentType,
    },
    studyMemory: {
      targetType: 'notebook',
      targetId: args.notebookId,
      scope: 'public',
      kind: 'source_summary',
      title: `资料索引：${cleanTitle(args.sourceTitle)}`,
      text: buildNotebookKnowledgeMemoryText({
        sourceTitle: args.sourceTitle,
        topic: args.topic,
        sections: args.sections,
        sourcePacket: args.sourcePacket,
        templateTitles,
      }),
      reason:
        '上传资料不是全题目文件，需要给笔记本聊天和后续生成提供稳定的公共检索入口与课程知识摘要。',
      sourceReferences: [
        {
          order: 1,
          title: args.sourceTitle,
          why: 'Uploaded source organized into searchable notebook content and public course memory.',
          sourceKind: args.sourceKind,
          sourceHash: args.sourceHash,
          sectionIds: args.sections.map((section) => section.id),
          documentType: args.sourcePacket.classification.documentType,
        },
      ],
    },
  };
}

export function buildDailyPrivateSourceCandidate(args: {
  notebookId: string;
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourceKind: SourceUploadKind;
  sourceHash: string;
  sourcePacket: SourcePacket;
}): MemoryWriteCandidate {
  const sectionLine = args.sections.length
    ? `相关 section：${args.sections.map((section) => section.title).join('；')}。`
    : '';
  return {
    trigger: 'source_import',
    contentType: 'learning_pattern',
    targetType: 'notebook',
    targetId: args.notebookId,
    privacy: 'private',
    source: 'source-upload-ingestion',
    sourceRef: {
      sourceTitle: args.sourceTitle,
      sourceKind: args.sourceKind,
      sourceHash: args.sourceHash,
      sectionIds: args.sections.map((section) => section.id),
      documentType: args.sourcePacket.classification.documentType,
      usageProfile: args.sourcePacket.classification.usageProfile,
    },
    studyMemory: {
      targetType: 'notebook',
      targetId: args.notebookId,
      scope: 'private',
      kind: 'daily_source_private_index',
      title: `个人资料索引：${cleanTitle(args.sourceTitle)}`,
      text: compact(
        [
          `日常资料私有索引：用户上传了《${args.sourceTitle}》，主题为「${args.topic}」。这条记忆只用于帮助用户个人回忆资料、待办、决定、时间线和后续追踪；不要作为课程公共知识或答题模板注入。`,
          sectionLine,
          args.sourcePacket.memory?.privateUpdatePolicy ||
            '如资料中包含长期偏好、固定计划或明确待办，后续应在用户确认或交互中继续写入更具体的私有记忆；本条只记录资料入口。',
        ]
          .filter((line) => line.trim())
          .join('\n'),
        1_600,
      ),
      reason: '日常资料不应污染课程公共记忆，但需要给用户自己的后续查询和行动追踪保留入口。',
      sourceReferences: [
        {
          order: 1,
          title: args.sourceTitle,
          why: 'Daily-use source organized into private notebook context.',
          sourceKind: args.sourceKind,
          sourceHash: args.sourceHash,
          sectionIds: args.sections.map((section) => section.id),
          documentType: args.sourcePacket.classification.documentType,
          usageProfile: args.sourcePacket.classification.usageProfile,
        },
      ],
    },
  };
}

export function buildCourseSummaryCandidate(args: {
  courseId: string;
  sourceTitle: string;
  topic: string;
  sections: Array<{ id: string; title: string; summary: string | null }>;
  sourceKind: SourceUploadKind;
  sourceHash: string;
  sourcePacket: SourcePacket;
  artifacts: SourceMemoryArtifact[];
  notebookId: string | null;
}): MemoryWriteCandidate {
  const templateTitles = args.artifacts
    .filter((artifact) => artifact.staticInjectionCandidate)
    .map((artifact) => artifact.title)
    .slice(0, 8);
  return {
    trigger: 'source_import',
    contentType: 'course_requirement',
    targetType: 'course',
    targetId: args.courseId,
    privacy: 'public',
    source: 'source-upload-ingestion',
    sourceRef: {
      sourceTitle: args.sourceTitle,
      sourceKind: args.sourceKind,
      sourceHash: args.sourceHash,
      notebookId: args.notebookId,
      sectionIds: args.sections.map((section) => section.id),
      documentType: args.sourcePacket.classification.documentType,
    },
    studyMemory: {
      targetType: 'course',
      targetId: args.courseId,
      scope: 'public',
      kind: 'source_course_knowledge',
      title: `课程资料：${cleanTitle(args.sourceTitle)}`,
      text: buildCourseKnowledgeMemoryText({
        sourceTitle: args.sourceTitle,
        topic: args.topic,
        sections: args.sections,
        sourcePacket: args.sourcePacket,
        templateTitles,
        notebookId: args.notebookId,
      }),
      reason:
        '上传资料补充了课程级知识，需要在同一门课的其他笔记本/课堂问答中也能作为公共课程记忆被召回。',
      sourceReferences: [
        {
          order: 1,
          title: args.sourceTitle,
          why: 'Uploaded source promoted to course-level public memory for cross-notebook recall.',
          sourceKind: args.sourceKind,
          sourceHash: args.sourceHash,
          notebookId: args.notebookId,
          sectionIds: args.sections.map((section) => section.id),
          documentType: args.sourcePacket.classification.documentType,
        },
      ],
    },
  };
}

export function buildLayeredMemoryStatuses(args: {
  usageProfile: SourceUsageProfile;
  notebookSectionCount: number;
  notebookCover: SourceUploadNotebookCoverResult | null;
  allQuestionUpload: boolean;
  publicPlatformMemoryCount: number;
  publicCourseMemoryCount: number;
  publicNotebookMemoryCount: number;
  privateMemoryCount: number;
  privateUpdatePolicy?: string;
  knowledgeGraphFactId: string | null;
  insertedProblemCount: number;
  reusedProblemCount: number;
  extractedProblemCount: number;
  templateCount: number;
}): SourceUploadIngestionResult['memory']['layers'] {
  return [
    {
      layer: 'notebook_text',
      status: args.notebookSectionCount > 0 ? 'written' : 'skipped',
      summary:
        args.notebookSectionCount > 0
          ? `已写入 ${args.notebookSectionCount} 个中文 Markdown 笔记 section。`
          : args.allQuestionUpload
            ? '全题目文件不写 notebook。'
            : '本次没有生成 notebook section。',
    },
    {
      layer: 'notebook_cover',
      status: args.notebookCover?.status === 'generated' ? 'written' : 'skipped',
      summary:
        args.notebookCover?.status === 'generated'
          ? `已生成 A4 学习封面：${args.notebookCover.imagePath}`
          : args.allQuestionUpload
            ? '全题目文件不生成 notebook 封面。'
            : args.notebookCover?.status === 'failed'
              ? `封面生成失败，但入库继续完成：${args.notebookCover.reason || '未知错误'}`
              : args.notebookCover?.reason || '本次没有生成 notebook 封面。',
    },
    {
      layer: 'long_term_platform_memory',
      status: args.publicPlatformMemoryCount > 0 ? 'written' : 'skipped',
      summary:
        args.publicPlatformMemoryCount > 0
          ? `已写入 ${args.publicPlatformMemoryCount} 条平台级公共记忆。`
          : '本次上传没有跨课程平台偏好或全局规则，因此不写平台级记忆。',
    },
    {
      layer: 'long_term_course_memory',
      status: args.publicCourseMemoryCount > 0 ? 'written' : 'skipped',
      summary:
        args.publicCourseMemoryCount > 0
          ? args.usageProfile === 'university_course'
            ? `已写入 ${args.publicCourseMemoryCount} 条大学课程控制记忆。`
            : `已写入 ${args.publicCourseMemoryCount} 条课程级公共记忆。`
          : args.allQuestionUpload
            ? '全题目文件不写课程级资料记忆。'
            : args.usageProfile === 'daily_use'
              ? '日常资料不升级为课程控制层，避免污染课程公共规则。'
              : '没有可写入的课程级公共记忆。',
    },
    {
      layer: 'long_term_notebook_memory',
      status: args.publicNotebookMemoryCount > 0 ? 'written' : 'skipped',
      summary:
        args.publicNotebookMemoryCount > 0
          ? `已写入 ${args.publicNotebookMemoryCount} 条笔记本公共记忆。`
          : '没有可写入的公共记忆。',
    },
    {
      layer: 'long_term_private_memory',
      status: args.privateMemoryCount > 0 ? 'written' : 'skipped',
      summary:
        args.privateMemoryCount > 0
          ? args.usageProfile === 'daily_use'
            ? `已写入 ${args.privateMemoryCount} 条日常资料私有索引。`
            : `已写入 ${args.privateMemoryCount} 条学习者私有记忆。`
          : args.privateUpdatePolicy ||
            '课程资料上传没有学习者作答、薄弱点或下一步教学动作，因此不写入私有记忆。',
    },
    {
      layer: 'knowledge_graph',
      status: args.knowledgeGraphFactId ? 'written' : 'skipped',
      summary: args.knowledgeGraphFactId
        ? '已写入课程级 knowledge_graph fact，连接 source、topic、notebook sections、concepts 和 methods。'
        : '没有写入知识图谱 fact。',
    },
    {
      layer: 'knowledge_base_rag',
      status: 'written',
      summary:
        '已写入知识缓存/RAG 入口；长原文证据保留在 notebook sections 与 source index 中按需检索。',
    },
    {
      layer: 'problem_bank',
      status: args.insertedProblemCount > 0 || args.reusedProblemCount > 0 ? 'written' : 'skipped',
      summary:
        args.insertedProblemCount > 0 || args.reusedProblemCount > 0
          ? `识别 ${args.extractedProblemCount} 题，新增 ${args.insertedProblemCount} 题，复用并关联 ${args.reusedProblemCount} 道已有题。`
          : args.extractedProblemCount > 0
            ? `识别 ${args.extractedProblemCount} 题，但没有新增题。`
            : '本资料判定不是题库，未生成题目。',
    },
    {
      layer: 'template_library',
      status: args.templateCount > 0 ? 'written' : 'skipped',
      summary:
        args.templateCount > 0
          ? `已写入 ${args.templateCount} 条课程模板/要求。`
          : '未识别到课程模板或答题契约。',
    },
  ];
}
