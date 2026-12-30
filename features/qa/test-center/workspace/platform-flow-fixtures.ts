import { tokenizeCourseChatQuery, scoreCourseChatText } from '@/lib/chat/course-chat-context';
import { COURSE_ORCHESTRATOR_ID, COURSE_ORCHESTRATOR_NAME } from '@/lib/constants/course-chat';
import type { CourseChatContext } from '@/lib/types/chat';
import type { PlatformFlowOutput } from './types';

export const TOPIC_PRESETS = [
  'Linked List 与 Representation Invariant',
  'Tree / BST recursion',
  'Recursive tracing',
  'OOP 与 class design recipe',
  'Stack、Queue 与 ADT',
];

const MAT136_TOPIC_PRESETS = [
  '无穷级数的收敛判别',
  '积分判别法与比较判别法',
  '幂级数的收敛半径与收敛区间',
  '反常积分的收敛与发散',
  '泰勒级数与余项误差',
];

export const MOCK_NOTEBOOK_CONTENT = {
  CSC148: `# Linked List 与 Representation Invariant

- 链表由节点组成；每个节点保存 item 和指向下一个节点的引用。
- 空链表必须被明确表示；非空链表的 first 指向首节点。
- 修改链表时，要分别检查空表、头节点、中间节点和尾节点边界。
- Representation Invariant 描述对象在每个公开操作前后都必须保持的结构条件。
- 删除节点时需要同时维护连接关系、size，以及可能变化的 first / last。`,
  MAT136: `# 无穷级数的收敛判别

- 级数是否收敛由部分和数列是否存在有限极限定义。
- 若通项极限不为 0 或不存在，则级数发散；通项趋于 0 不能推出级数收敛。
- 积分判别法要求对应函数连续、正且递减。
- 比较判别法需要明确不等式方向：证明收敛找收敛上界，证明发散找发散下界。
- 比值判别法适合含阶乘或指数的通项；极限等于 1 时没有结论。`,
} as const;

export type QuestionSourceCase =
  | 'empty_no_notes'
  | 'empty_with_notes'
  | 'sufficient_bank'
  | 'partial_no_notes'
  | 'partial_with_notes';

export type QuestionSourceSample = {
  id: string;
  courseCode: 'MAT136' | 'CSC148';
  sourceCase: QuestionSourceCase;
  title: string;
  topic: string;
  partialBankSize?: number;
};

export const QUESTION_SOURCE_SAMPLES: QuestionSourceSample[] = [
  {
    id: 'csc148-empty-no-notes',
    courseCode: 'CSC148',
    sourceCase: 'empty_no_notes',
    title: '题库为空 · 没有笔记',
    topic: TOPIC_PRESETS[0],
  },
  {
    id: 'csc148-empty-with-notes',
    courseCode: 'CSC148',
    sourceCase: 'empty_with_notes',
    title: '题库为空 · 有 Mock 笔记',
    topic: TOPIC_PRESETS[0],
  },
  {
    id: 'csc148-sufficient-bank',
    courseCode: 'CSC148',
    sourceCase: 'sufficient_bank',
    title: '题库题量充足',
    topic: TOPIC_PRESETS[2],
  },
  {
    id: 'csc148-partial-no-notes',
    courseCode: 'CSC148',
    sourceCase: 'partial_no_notes',
    title: '题库不全 · 没有笔记',
    topic: TOPIC_PRESETS[3],
    partialBankSize: 2,
  },
  {
    id: 'csc148-partial-with-notes',
    courseCode: 'CSC148',
    sourceCase: 'partial_with_notes',
    title: '题库不全 · 有 Mock 笔记',
    topic: TOPIC_PRESETS[0],
    partialBankSize: 2,
  },
  {
    id: 'mat136-empty-no-notes',
    courseCode: 'MAT136',
    sourceCase: 'empty_no_notes',
    title: '题库为空 · 没有笔记',
    topic: MAT136_TOPIC_PRESETS[0],
  },
  {
    id: 'mat136-empty-with-notes',
    courseCode: 'MAT136',
    sourceCase: 'empty_with_notes',
    title: '题库为空 · 有 Mock 笔记',
    topic: MAT136_TOPIC_PRESETS[0],
  },
  {
    id: 'mat136-sufficient-bank',
    courseCode: 'MAT136',
    sourceCase: 'sufficient_bank',
    title: '题库题量充足',
    topic: MAT136_TOPIC_PRESETS[2],
  },
  {
    id: 'mat136-partial-no-notes',
    courseCode: 'MAT136',
    sourceCase: 'partial_no_notes',
    title: '题库不全 · 没有笔记',
    topic: MAT136_TOPIC_PRESETS[3],
    partialBankSize: 2,
  },
  {
    id: 'mat136-partial-with-notes',
    courseCode: 'MAT136',
    sourceCase: 'partial_with_notes',
    title: '题库不全 · 有 Mock 笔记',
    topic: MAT136_TOPIC_PRESETS[0],
    partialBankSize: 2,
  },
];

export const CONCEPT_PRESETS = [
  '递归为什么需要基线条件',
  'Linked List 的 Representation Invariant',
  '二分查找的不变量',
  'BST 删除节点的三种情况',
  '继承、覆盖与多态',
];

type ExplanationKind = 'concept' | 'problem';

type ExplanationNoteMode = 'without_notes' | 'with_extracted_notes';

type ExplanationNotebookFixture = {
  id: string;
  title: string;
  fileName: string;
  routeKind: 'course' | 'research' | 'daily';
  sections: Array<{
    key: string;
    title: string;
    summary: string;
    markdown: string;
  }>;
};

export type ExplanationTestCase = {
  id: string;
  title: string;
  description: string;
  kind: ExplanationKind;
  noteMode: ExplanationNoteMode;
  topic: string;
  notebook: ExplanationNotebookFixture | null;
};

const CSC148_RECURSION_NOTEBOOK: ExplanationNotebookFixture = {
  id: 'mock-note-csc148-recursion',
  title: 'CSC148 递归设计与跟踪笔记',
  fileName: 'CSC148_Week_04_Recursion.pdf',
  routeKind: 'course',
  sections: [
    {
      key: 'base-case',
      title: '基线条件与终止性',
      summary: '基线条件直接处理最小问题，并阻止新的递归调用。',
      markdown:
        '每一次递归调用都必须让问题朝基线条件靠近。只写基线条件还不够；递归分支的参数必须形成严格更小的问题。',
    },
    {
      key: 'recursive-contract',
      title: '递归契约',
      summary: '在符合 precondition 时，可以假设对更小输入的递归调用已正确完成契约。',
      markdown:
        '设计递归代码时不要在脑中展开全部调用。先明确函数契约，再把对更小实例的调用当成一个能直接使用的正确结果。',
    },
    {
      key: 'trace-check',
      title: '递归跟踪检查',
      summary: '跟踪时分开“向下调用”和“返回求值”两个阶段。',
      markdown:
        '每层写出当前参数、是否命中基线条件、子调用返回值以及本层的最终返回值，可避免把调用顺序与返回顺序混淆。',
    },
  ],
};

const CSC148_DATA_STRUCTURES_NOTEBOOK: ExplanationNotebookFixture = {
  id: 'mock-note-csc148-data-structures',
  title: 'CSC148 Linked List 与 BST 课程笔记',
  fileName: 'CSC148_Week_06_Data_Structures.pdf',
  routeKind: 'course',
  sections: [
    {
      key: 'linked-list-ri',
      title: 'Linked List 的 Representation Invariant',
      summary: '结构条件必须在每个公开操作前后都成立。',
      markdown:
        '空链表的 first 为 None；非空链表的 first 指向首节点。若保存 size，它必须等于从 first 可达的节点数；若保存 last，它必须是唯一 next 为 None 的尾节点。',
    },
    {
      key: 'linked-list-delete',
      title: '删除节点的四个边界',
      summary: '分别检查空表、头节点、中间节点和尾节点。',
      markdown:
        '删除不只是改一条 next，还要同步维护 first、last 和 size。验收时应用单节点链表覆盖“同时删除头和尾”的重叠边界。',
    },
    {
      key: 'bst-delete',
      title: 'BST 删除的三种情况',
      summary: '叶子、只有一个子树、同时有两个子树需分开处理。',
      markdown:
        '两个子树时，可用左子树最大值或右子树最小值替换当前项，再递归删除被搬迁的值。每次返回后都要重新检查 BST ordering invariant。',
    },
  ],
};

const MAT136_SERIES_NOTEBOOK: ExplanationNotebookFixture = {
  id: 'mock-note-mat136-series',
  title: 'MAT136 无穷级数判别法笔记',
  fileName: 'MAT136_09_Series.pdf',
  routeKind: 'course',
  sections: [
    {
      key: 'divergence-test',
      title: '通项检验只能证明发散',
      summary: '若通项极限不为 0 或不存在，级数发散；通项趋于 0 不足以证明收敛。',
      markdown: '选判别法前先计算通项极限。这是必要条件检查，不是一个双向的收敛判定。',
    },
    {
      key: 'integral-test',
      title: '积分判别法的三个前提',
      summary: '对应函数在足够大的区间上应连续、为正且单调递减。',
      markdown:
        '对 a_n = 1/(n\\ln n)，取 f(x)=1/(x\\ln x)。先验证 x\\ge 2 上的连续、正性和递减性，再计算反常积分。',
    },
    {
      key: 'comparison-direction',
      title: '比较判别法的不等式方向',
      summary: '证收敛时找收敛上界，证发散时找发散下界。',
      markdown: '必须同时写出比较对象、不等式成立的范围以及已知级数的收敛性，不能只说“大概一样”。',
    },
  ],
};

const DEFAULT_PROBLEM_EXPLANATION_INPUT = `判断级数
\\[
\\sum_{n=2}^{\\infty} \\frac{1}{n\\ln n}
\\]
是否收敛。请说明选择判别法的理由，并写出完整过程。`;

export const EXPLANATION_TEST_CASES: ExplanationTestCase[] = [
  {
    id: 'concept-recursion-no-notes',
    title: '01 · 递归基线条件',
    description: '知识点 · 无笔记',
    kind: 'concept',
    noteMode: 'without_notes',
    topic: '递归为什么需要基线条件',
    notebook: null,
  },
  {
    id: 'concept-recursion-with-notes',
    title: '02 · 递归契约',
    description: '知识点 · 有模拟笔记',
    kind: 'concept',
    noteMode: 'with_extracted_notes',
    topic: '如何用递归契约设计函数',
    notebook: CSC148_RECURSION_NOTEBOOK,
  },
  {
    id: 'concept-linked-list-ri',
    title: '03 · Linked List RI',
    description: '知识点 · 有模拟笔记',
    kind: 'concept',
    noteMode: 'with_extracted_notes',
    topic: 'Linked List 的 Representation Invariant',
    notebook: CSC148_DATA_STRUCTURES_NOTEBOOK,
  },
  {
    id: 'concept-binary-search-no-notes',
    title: '04 · 二分查找不变量',
    description: '知识点 · 无笔记',
    kind: 'concept',
    noteMode: 'without_notes',
    topic: '二分查找的循环不变量如何保证正确性',
    notebook: null,
  },
  {
    id: 'concept-bst-delete',
    title: '05 · BST 删除',
    description: '知识点 · 有模拟笔记',
    kind: 'concept',
    noteMode: 'with_extracted_notes',
    topic: 'BST 删除节点的三种情况',
    notebook: CSC148_DATA_STRUCTURES_NOTEBOOK,
  },
  {
    id: 'problem-series-no-notes',
    title: '06 · 级数收敛性',
    description: '题目 · 无笔记',
    kind: 'problem',
    noteMode: 'without_notes',
    topic: DEFAULT_PROBLEM_EXPLANATION_INPUT,
    notebook: null,
  },
  {
    id: 'problem-series-with-notes',
    title: '07 · 积分判别法',
    description: '题目 · 有模拟笔记',
    kind: 'problem',
    noteMode: 'with_extracted_notes',
    topic: DEFAULT_PROBLEM_EXPLANATION_INPUT,
    notebook: MAT136_SERIES_NOTEBOOK,
  },
  {
    id: 'problem-recursive-trace',
    title: '08 · 递归跟踪',
    description: '题目 · 有模拟笔记',
    kind: 'problem',
    noteMode: 'with_extracted_notes',
    topic:
      '给定函数 `def f(n): return 1 if n == 0 else n * f(n - 1)`，请跟踪 `f(4)` 的调用与返回顺序，并说明基线条件的作用。',
    notebook: CSC148_RECURSION_NOTEBOOK,
  },
  {
    id: 'problem-linked-list-delete',
    title: '09 · 链表删除边界',
    description: '题目 · 有模拟笔记',
    kind: 'problem',
    noteMode: 'with_extracted_notes',
    topic:
      '一个 LinkedList 同时保存 first、last 和 size。请设计删除第一个值等于 target 的节点的方法，分别说明空表、头节点、中间节点、尾节点和单节点链表如何维护 RI。',
    notebook: CSC148_DATA_STRUCTURES_NOTEBOOK,
  },
  {
    id: 'problem-comparison-test-no-notes',
    title: '10 · 比较判别法',
    description: '题目 · 无笔记',
    kind: 'problem',
    noteMode: 'without_notes',
    topic:
      '判断级数 `\\sum_{n=1}^{\\infty} 1/(n^2+3n)` 是否收敛。请选择合适的比较对象，写明不等式方向和判断依据。',
    notebook: null,
  },
];

export const DEFAULT_PRACTICE_HISTORY = `- 当前主题的基础题：最近 3 题错 2 题，定义会说但应用不稳定
- 当前主题的综合题：最近一次部分正确，推理中间缺少关键依据
- 先修知识：5 题对 4 题，掌握较稳定`;

export const DEFAULT_SCHEDULE = `- 2026-07-13：当前课程小测，覆盖本次测试主题
- 今天可用 45 分钟
- 明天可用 90 分钟`;

export const DEFAULT_QUESTION_HISTORY = `- 问：这个知识点的定义和适用条件有什么区别？
  答：能复述定义，但仍会把必要条件和充分条件混在一起
- 问：解题时第一步应该检查什么？
  答：知道要找已知条件，但还不能稳定连接到结论`;

export const DEFAULT_MEMORY = `- 已掌握：当前主题的基础定义
- 薄弱点：把定义应用到综合题
- 原因：只记住结论，没有显式写出每一步依据
- 下一步教学动作：先做一次证据标注，再完成一道综合题`;

export const DEFAULT_CALENDAR_INSTRUCTION = '下周三晚上添加 45 分钟当前课程主题复习';

export function buildExplanationTestContext(args: {
  testCase: ExplanationTestCase;
  query: string;
}): {
  courseContext: CourseChatContext;
  sourceNotebook: Extract<PlatformFlowOutput, { kind: 'explanation' }>['sourceNotebook'];
  contextPages: Extract<PlatformFlowOutput, { kind: 'explanation' }>['contextPages'];
} {
  const target: CourseChatContext['target'] = {
    kind: 'orchestrator',
    id: COURSE_ORCHESTRATOR_ID,
    name: COURSE_ORCHESTRATOR_NAME,
    role: 'teacher',
  };

  if (args.testCase.noteMode === 'without_notes') {
    return {
      courseContext: {
        course: {
          id: 'platform-test-explanation-without-notes',
          name: '无笔记讲解测试',
          purpose: 'university',
          tags: ['platform-test', 'without-notes'],
        },
        target,
        notebooks: [],
        layeredMemory: {
          storage: 'unavailable',
          prompt:
            '测试条件：没有提供笔记、题库、学习记忆或课程私域规则。只能依据一般知识回答，并明确这一证据边界。',
          counts: { direct: 0, semantic: 0, knowledge: 0, sourceEvidence: 0 },
        },
      },
      sourceNotebook: null,
      contextPages: [],
    };
  }

  const notebook = args.testCase.notebook;
  if (!notebook) throw new Error('这条测试没有配置模拟笔记提取结果。');

  const tokens = tokenizeCourseChatQuery(args.query);
  const selectedSections = notebook.sections
    .map((section, index) => {
      const digest = [section.summary, section.markdown].filter(Boolean).join('\n\n').trim();
      return {
        section,
        index,
        digest,
        sourceScore: scoreCourseChatText(tokens, `${section.title} ${digest}`),
      };
    })
    .sort((a, b) => b.sourceScore - a.sourceScore || a.index - b.index)
    .slice(0, 8)
    .sort((a, b) => a.index - b.index);
  const routeKind = notebook.routeKind;
  const sourceNotebook = {
    runId: notebook.id,
    title: notebook.title,
    fileName: notebook.fileName,
    routeKind,
    sectionCount: notebook.sections.length,
    sourceType: 'mock_extraction' as const,
  };
  const contextPages = selectedSections.map(({ section, digest, sourceScore }) => ({
    id: section.key,
    title: section.title,
    summary: section.summary,
    characterCount: Math.min(digest.length, 5_000),
    sourceScore,
  }));
  const purpose =
    routeKind === 'research' ? 'research' : routeKind === 'daily' ? 'daily' : 'university';

  return {
    courseContext: {
      course: {
        id: 'platform-test-explanation-with-extracted-notes',
        name: notebook.title,
        purpose,
        tags: ['platform-test', 'mock-extracted-notebook', routeKind],
      },
      target,
      notebooks: [
        {
          id: sourceNotebook.runId,
          name: sourceNotebook.title,
          description: `来自当前固定测试的模拟笔记提取：${sourceNotebook.fileName || '未知源文件'}`,
          tags: [routeKind, 'mock-extracted-notebook'],
          pages: selectedSections.map(({ section, index, digest, sourceScore }) => ({
            id: `${sourceNotebook.runId}-${section.key}`,
            order: index + 1,
            title: section.title,
            digest: digest.slice(0, 5_000),
            sourceScore,
          })),
          privateMemories: [],
          sourceScore: selectedSections.reduce((total, section) => total + section.sourceScore, 0),
        },
      ],
      layeredMemory: {
        storage: 'unavailable',
        prompt:
          '测试条件：只允许使用 courseContext.notebooks 中当前页面展示的模拟“笔记提取”结果；没有额外课程数据库、题库或学习记忆。若笔记不足，必须说明缺口后再补充一般知识。',
        counts: {
          direct: selectedSections.length,
          semantic: 0,
          knowledge: 0,
          sourceEvidence: selectedSections.length,
        },
      },
    },
    sourceNotebook,
    contextPages,
  };
}
