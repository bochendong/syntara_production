import type { AttemptMemoryDiagnosis } from '@/features/memory/domain/learner-memory-update';

export type LocalMemoryLearnerProfile = {
  levelId: 'novice' | 'foundation' | 'intermediate' | 'advanced';
  levelLabel: string;
  masteryPercent: number;
  summary: string;
  mastered: string[];
  weaknesses: string[];
  nextTeachingMove: string;
};

export type LocalMemoryTestUserFixture = {
  userId: string;
  name: string;
  learnerProfile: LocalMemoryLearnerProfile;
  explanationPreference: {
    language: string;
    order: string[];
    avoid: string[];
  };
  studyHabit: {
    preferredMinutes: number;
    preferredTime: string;
    questionCount: number;
  };
  usageProfile: {
    usageTier: 'new' | 'light' | 'active' | 'heavy';
    usageLabel: string;
    accountAgeDays: number;
    activeDays: number;
    studySessions: number;
    problemCount: number;
    attemptCount: number;
    conversationCount: number;
    materialCount: number;
    calendarEventCount: number;
    reviewCount: number;
    durablePrivateMemoryCount: number;
  };
};

export type LocalProblemWritebackCase = {
  id: string;
  fixtureUserId: string;
  title: string;
  description: string;
  relationLabel: string;
  chapter: string;
  sourceFilename?: string;
  sourceTitle?: string;
  problemTitle: string;
  questionPrompt: string;
  questionType: 'single' | 'multiple' | 'short_answer' | 'proof' | 'code_tracing';
  points: number;
  options?: Array<{ id: string; text: string }>;
  referenceAnswer: string | string[];
  rubric: string;
  analysis: string;
  concept: string;
  difficulty: 'intro' | 'core' | 'advanced';
  sourceMode: 'existing_problem' | 'new_problem';
  writeMode:
    | 'create_long_term'
    | 'revise_long_term'
    | 'strengthen_long_term'
    | 'working_only'
    | 'no_memory';
  memoryKind?: 'mistake' | 'knowledge_gap' | 'reflection';
  expectedMemoryChange: string;
  attempts: Array<{
    answer: string;
    selectedOptionIds?: string[];
    submissionContext?: string;
  }>;
  masteredSignal: string;
  stuckPoint?: string;
  cause?: string;
  nextTeachingMove: string;
};

export type LocalAttemptDiagnosisResponse = {
  action: 'diagnose_attempt';
  caseId: string;
  model: string;
  diagnosis: AttemptMemoryDiagnosis;
  usage: unknown;
  persistence: 'none';
};

export const LOCAL_PROBLEM_WRITEBACK_CASES: LocalProblemWritebackCase[] = [
  {
    id: 'zhou-python-alias-object-trace',
    fixtureUserId: 'memory-test-novice-001',
    title: '周小满做 aliasing 选择题',
    description:
      '基于 Python Memory Model 资料，检查错误选项是否产生对象引用与 mutation 的新缺口。',
    relationLabel: '选择题 · 新知识缺口',
    chapter: 'Python Memory Model',
    sourceFilename: '1_The_Python_Memory_Model.md',
    sourceTitle: 'Python Memory Model、aliasing 与 mutation',
    problemTitle: '对象图与 aliasing · 课程题 1',
    questionPrompt: [
      '执行下面代码后，哪一个选项准确描述 `x`、`y`、`z`？',
      '',
      '```python',
      'x = [[1], [2]]',
      'y = x',
      'z = list(x)',
      'y[0].append(9)',
      'z.append([3])',
      '```',
    ].join('\n'),
    questionType: 'single',
    points: 4,
    options: [
      { id: 'A', text: '`x`、`y`、`z` 是三个完全独立的对象图。' },
      {
        id: 'B',
        text: '`x is y` 为 True；`z` 是新的外层 list，但三个变量仍共享原来的两个内层 list。',
      },
      { id: 'C', text: '`list(x)` 会递归复制所有内层 list，所以只有 `x` 与 `y` 共享。' },
      { id: 'D', text: '`z.append([3])` 也会让 `x` 和 `y` 的外层 list 多出 `[3]`。' },
    ],
    referenceAnswer: 'B',
    rubric: '必须选择 B。外层浅拷贝与内层共享引用是本题的两个独立判断点。',
    analysis: '`list(x)` 只创建新的外层 list，元素引用仍指向相同内层对象。',
    concept: '可变对象与 aliasing',
    difficulty: 'core',
    sourceMode: 'new_problem',
    writeMode: 'working_only',
    memoryKind: 'mistake',
    expectedMemoryChange:
      '单次客观错题只更新短期状态；保留 attempt 证据，等待同模式重复或独立题再次暴露后再晋升长期记忆。',
    attempts: [{ answer: '选 C', selectedOptionIds: ['C'] }],
    masteredSignal: '知道 `y = x` 会让两个变量引用同一个外层 list。',
    stuckPoint: '把 `list(x)` 误认为会递归复制所有嵌套对象。',
    cause: '尚未用对象图区分容器对象与容器中保存的引用。',
    nextTeachingMove:
      '画出三个外层变量和两个内层 list 的 object/reference 图，再逐行执行 mutation。',
  },
  {
    id: 'chen-testing-suite-reviews-gap',
    fixtureUserId: 'memory-test-intermediate-001',
    title: '陈知遥用课程标准补全测试集',
    description:
      '复用 baseline 中的测试设计题，正确区分 pytest、输入分区与 code coverage 的证据边界。',
    relationLabel: '旧题答对 · 修正既有记忆',
    chapter: 'Testing Your Code',
    sourceFilename: '2_Testing_Your_code.md',
    sourceTitle: 'pytest、测试分区与 code coverage',
    problemTitle: '测试设计 · 练习 8',
    questionPrompt:
      '一个 `classify_age(age)` 的 pytest suite 达到 100% line coverage。以下哪些内容仍然必须单独检查，才能对正确性形成有说服力的证据？可多选。',
    questionType: 'multiple',
    points: 6,
    options: [
      { id: 'A', text: '既然 line coverage 是 100%，无需再看断言内容。' },
      { id: 'B', text: '年龄分区边界，例如 0、12/13、17/18。' },
      { id: 'C', text: '只要增加更多随机正常年龄，就能替代边界测试。' },
      { id: 'D', text: 'precondition 之外输入应当如何处理，以及测试是否遵从该契约。' },
      { id: 'E', text: '每条执行过的代码行都证明其计算结果正确。' },
      { id: 'F', text: '断言的 expected value 是否真的对应规格，而不是照抄实现。' },
    ],
    referenceAnswer: ['B', 'D', 'F'],
    rubric: '必须且只能选择 B、D、F；平台选项判题不接受部分匹配。',
    analysis: 'coverage 只说明执行过哪些行，不证明分区、边界或 expected values 正确。',
    concept: '测试设计',
    difficulty: 'core',
    sourceMode: 'existing_problem',
    writeMode: 'revise_long_term',
    expectedMemoryChange: '更新短期状态，并原地把“测试只覆盖正常路径”的旧缺口修正为复习进展。',
    attempts: [{ answer: 'B、D、F', selectedOptionIds: ['B', 'D', 'F'] }],
    masteredSignal:
      '能从规格分区、边界与 expected values 评估测试证据，不再把 coverage 当正确性证明。',
    nextTeachingMove: '下一步用 property-based testing 表达跨大量输入成立的性质。',
  },
  {
    id: 'lin-oop-ri-code-review',
    fixtureUserId: 'memory-test-foundation-001',
    title: '林澈批改缺少 RI 的 class',
    description: '基于 OOP 课程格式，AI 实际评分学生能否发现 aliasing、RI 与异常安全问题。',
    relationLabel: '简答题 · AI 判题',
    chapter: 'OOP / Class Design Recipe',
    sourceFilename: '3_OOP.md',
    sourceTitle: 'Representation Invariants 与 Class Design Recipe',
    problemTitle: 'Playlist class 的表示合法性 · 课程题 3',
    questionPrompt: [
      '按 CSC148 的 Class Design Recipe review 下面实现。至少指出三个会影响课程契约或正确性的问题，并给出修复后的 class docstring 与 `__init__`。',
      '',
      '```python',
      'class Playlist:',
      '    """A playlist."""',
      '    songs: list[str]',
      '',
      '    def __init__(self, songs: list[str]) -> None:',
      '        self.songs = songs',
      '```',
      '',
      '要求歌曲必须是非空字符串且不能重复。',
    ].join('\n'),
    questionType: 'short_answer',
    points: 8,
    referenceAnswer: [
      '问题包括：缺少准确的 Attributes/Private Attributes 与 Representation Invariants sections；public `songs` 暴露可变表示；直接保存参数产生 alias，外部可绕过方法破坏 RI；constructor 没有验证非空和唯一性。',
      '修复应使用 `_songs: list[str]`，docstring 中准确写 `Representation Invariants:`，并在修改前验证或复制输入，使 `all(song != "" ...)` 且无重复。',
    ].join('\n'),
    rubric:
      '准确 docstring sections 2 分；写出两个 RI 2 分；识别 aliasing/representation exposure 2 分；给出建立 RI 的 constructor 2 分。只说“加类型标注”不得超过 2 分。',
    analysis: '课程要求的文档格式、内部表示与 constructor 建立 RI 是一个整体。',
    concept: 'Representation Invariants',
    difficulty: 'core',
    sourceMode: 'new_problem',
    writeMode: 'create_long_term',
    expectedMemoryChange: '根据 AI 实际评分写入 class contract 的掌握与薄弱诊断。',
    attempts: [
      {
        answer:
          '我觉得主要问题是 songs 没有写成 private，应该改成 _songs。然后在 docstring 里说明它是 list[str]。__init__ 可以写 self._songs = songs，这样外面就访问不到了。',
      },
    ],
    masteredSignal: '能识别课程倾向使用 private attribute 隐藏内部表示。',
    stuckPoint:
      '没有写 Representation Invariants，也没有意识到下划线命名不会消除传入 list 的 alias。',
    cause: '把 information hiding 当成命名规则，尚未连接到对象合法状态和 representation exposure。',
    nextTeachingMove:
      '用外部代码修改原 `songs` list 的最小反例，检查 constructor 是否真正建立并保护 RI。',
  },
  {
    id: 'zhou-adt-stack-queue-order',
    fixtureUserId: 'memory-test-novice-001',
    title: '周小满区分 Stack 与 Queue',
    description: '通过课程 ADT 接口题判断 LIFO/FIFO、空结构异常与 client 不绕过接口。',
    relationLabel: '多选题 · 重复错误',
    chapter: 'Abstract Data Types',
    sourceFilename: '4_ADT.md',
    sourceTitle: 'ADT、Stack、Queue 与异常契约',
    problemTitle: 'Stack/Queue 接口语义 · 课程题 4',
    questionPrompt:
      '只根据 Stack 与 Queue 的 public interface，以下哪些陈述符合 CSC148 的 ADT 契约？可多选。',
    questionType: 'multiple',
    points: 6,
    options: [
      { id: 'A', text: 'Stack.pop 返回最近 push 的 item。' },
      { id: 'B', text: 'Queue.dequeue 返回最近 enqueue 的 item。' },
      { id: 'C', text: 'Queue.dequeue 返回最早仍在 queue 中的 item。' },
      { id: 'D', text: 'client 可以直接修改 `_items`，只要最后顺序看起来正确。' },
      { id: 'E', text: '空结构操作应遵从文档化异常契约，而不是静默返回任意 sentinel。' },
    ],
    referenceAnswer: ['A', 'C', 'E'],
    rubric: '必须且只能选择 A、C、E。',
    analysis: 'Stack 是 LIFO，Queue 是 FIFO；异常行为和表示独立性都属于 ADT 契约。',
    concept: '抽象与接口契约',
    difficulty: 'intro',
    sourceMode: 'new_problem',
    writeMode: 'create_long_term',
    expectedMemoryChange:
      '两次客观作答都混淆 Queue 顺序或绕过 ADT 接口，更新短期状态并晋升一条长期知识缺口。',
    attempts: [
      { answer: 'A、B、D', selectedOptionIds: ['A', 'B', 'D'] },
      { answer: 'A、B', selectedOptionIds: ['A', 'B'] },
    ],
    masteredSignal: '知道 Stack.pop 与最近一次 push 配对。',
    stuckPoint: '把 Queue 也理解为 LIFO，并认为 client 可以绕过 public interface。',
    cause: '只记住了方法名，没有从 client 可观察行为区分两个 ADT。',
    nextTeachingMove: '用 A、B、C 三个 item 手工追踪 Stack 和 Queue 的移除顺序，再写接口对照表。',
  },
  {
    id: 'chen-exception-flow-trace',
    fixtureUserId: 'memory-test-intermediate-001',
    title: '陈知遥追踪 exception propagation',
    description: 'AI 评分一段包含 handler matching、else 与 finally 的完整控制流追踪。',
    relationLabel: '代码追踪 · AI 判题',
    chapter: 'Exceptions',
    sourceFilename: '5_Exception.md',
    sourceTitle: 'Exceptions、Propagation、else 与 finally',
    problemTitle: '异常传播与 handler 顺序 · 课程题 5',
    questionPrompt: [
      '写出下列代码的精确输出顺序，并解释哪个 handler 匹配、`else` 是否运行、`finally` 为什么运行。然后说明把两个 except 调换是否改变本例。',
      '',
      '```python',
      'try:',
      '    print("start")',
      '    value = int("0")',
      '    print(10 / value)',
      'except ValueError:',
      '    print("value")',
      'except ZeroDivisionError:',
      '    print("zero")',
      'else:',
      '    print("ok")',
      'finally:',
      '    print("done")',
      '```',
    ].join('\n'),
    questionType: 'code_tracing',
    points: 7,
    referenceAnswer:
      '输出 start、zero、done。int("0") 成功，除零在第三条语句 raise ZeroDivisionError，因此匹配第二个 except；try 未正常完成所以 else 不运行；finally 始终运行。两个互不继承的具体异常 handler 调换不改变本例。',
    rubric:
      '三行输出 3 分；raise 点和匹配类型 1 分；else 1 分；finally 1 分；handler 调换分析 1 分。',
    analysis: '控制流由实际 raise 的异常类型决定，finally 与是否捕获无关。',
    concept: '异常传播与 handler matching',
    difficulty: 'core',
    sourceMode: 'new_problem',
    writeMode: 'create_long_term',
    expectedMemoryChange: '按实际得分写入异常类型匹配与 else/finally 控制流诊断。',
    attempts: [
      {
        answer:
          '输出 start、value、done。因为 int 这一行在 try 里面，所以 ValueError 的 except 会先检查并运行。else 不运行，finally 是报错时运行。两个 except 调换后会输出 zero。',
      },
    ],
    masteredSignal: '知道异常发生后会跳过 try 中剩余语句，并知道本例 else 不运行。',
    stuckPoint: '误以为 except 按书写顺序任选，而不是按异常类型匹配；也把 finally 限定为错误路径。',
    cause: '尚未从 raise 点沿调用流程追踪具体异常对象。',
    nextTeachingMove: '逐行标注正常完成、raise、handler matching、else 与 finally 五个控制流节点。',
  },
  {
    id: 'lin-linked-list-insert-review',
    fixtureUserId: 'memory-test-foundation-001',
    title: '林澈修复 linked-list mutation',
    description: '基于 `_first`/`curr` 模板，检查 front、middle 与 out-of-bounds 边界。',
    relationLabel: '代码题 · traversal template',
    chapter: 'Linked Lists',
    sourceFilename: '6_Linked_List.md',
    sourceTitle: 'Linked Lists、Traversal Template 与 Mutation',
    problemTitle: 'LinkedList.insert 的边界与链接 · 课程题 6',
    questionPrompt: [
      '下面 `insert(0, item)` 会失败，且中间插入会丢失剩余链。请基于 CSC148 的 `_first`/`curr` 结构给出完整修复，并分别追踪 empty、front、middle、end、越界五种情况。',
      '',
      '```python',
      'curr = self._first',
      'for _ in range(index):',
      '    curr = curr.next',
      'curr.next = _Node(item)',
      '```',
    ].join('\n'),
    questionType: 'code_tracing',
    points: 9,
    referenceAnswer:
      'index 0 必须令 self._first = _Node(item, self._first)。其他位置应走到 predecessor（移动 index-1 次），验证 curr 与 curr.next 边界，再执行 curr.next = _Node(item, curr.next) 以保留 suffix。允许 index==length 作为 end；index<0 或 index>length 抛 IndexError。',
    rubric:
      'front 特判 2 分；走到 predecessor 2 分；保留 suffix 2 分；empty/end 1 分；越界策略 1 分；五种追踪 1 分。',
    analysis:
      'mutation 正确性取决于 loop 结束时 curr 指向哪个 node，以及新节点是否保留旧 successor。',
    concept: '链表 traversal 与 mutation',
    difficulty: 'advanced',
    sourceMode: 'new_problem',
    writeMode: 'create_long_term',
    expectedMemoryChange: '更新短期状态，并根据实际代码证据记录 predecessor 与链接保持的薄弱点。',
    attempts: [
      {
        answer:
          '如果 index 是 0 就写 self._first = _Node(item)。其他情况循环到 index，然后 curr.next = _Node(item, curr.next)。空链表也走 index 0。越界时 curr 会变成 None，Python 自己会报错。',
      },
    ],
    masteredSignal: '知道中间插入的新节点需要连接原来的 successor。',
    stuckPoint: 'front 插入丢失原 `_first`，且没有把越界行为实现为明确接口契约。',
    cause: '没有在 mutation 前写清 loop 结束位置与五类边界。',
    nextTeachingMove:
      '先画 predecessor/current/successor 三节点图，再分别执行 front 与 end 两条路径。',
  },
  {
    id: 'gu-bst-insert-repeated-boundary',
    fixtureUserId: 'memory-test-advanced-001',
    title: '顾言川在 BST mutation 再漏边界',
    description: '复用高阶用户的正确性证明记忆，用 BST insert 的重复值与空树策略强化原缺口。',
    relationLabel: '跨题重复 · 强化既有记忆',
    chapter: 'Trees / BSTs',
    sourceFilename: '8_trees.md',
    sourceTitle: 'Trees、BSTs、RI 与 height-sensitive runtime',
    problemTitle: '正确性证明与边界 · 练习 7',
    questionPrompt: [
      '按课程 BinarySearchTree 的 recursive representation review 下面 insert，并证明修复后保持 ordering RI。必须处理 empty tree、已有 subtree、重复值和链状树运行时间。',
      '',
      '```python',
      'def insert(self, item: object) -> None:',
      '    if self._root is None:',
      '        self._root = item',
      '    elif item < self._root:',
      '        self._left = BinarySearchTree(item)',
      '    else:',
      '        self._right = BinarySearchTree(item)',
      '```',
    ].join('\n'),
    questionType: 'proof',
    points: 10,
    referenceAnswer:
      '空树插入时除设置 _root 外还要使左右子树符合课程表示；非空时必须递归调用现有 _left.insert 或 _right.insert，不能覆盖 subtree。重复值策略必须与 RI 一致（拒绝、计数或固定一侧）。由递归分支和归纳假设保持 ordering RI。运行时间 O(h)，平衡时 O(log n)，链状最坏 O(n)。',
    rubric:
      'empty-tree 表示 2 分；不覆盖已有 subtree 2 分；重复值策略 2 分；RI 证明 2 分；O(h) 及两种树形 2 分。',
    analysis:
      'BST mutation 必须同时保持 recursive representation、ordering invariant 与 height-sensitive runtime。',
    concept: '正确性证明与边界',
    difficulty: 'advanced',
    sourceMode: 'existing_problem',
    writeMode: 'strengthen_long_term',
    expectedMemoryChange:
      '把新的 BST problemId 与 attempt 合并进既有“证明遗漏边界”记忆，不新增重复条目。',
    attempts: [
      {
        answer:
          '主要改成 self._left.insert(item) 和 self._right.insert(item) 就行。这样每次都往正确方向走，所以 RI 保持。复杂度是 O(log n)。重复值走右边也没关系。',
      },
    ],
    masteredSignal: '能发现不能用新 BST 覆盖已有 subtree，并知道递归选择由 root 比较决定。',
    stuckPoint: '仍遗漏 empty-tree 表示与重复值策略，并把所有 BST 的复杂度都写成 O(log n)。',
    cause: '高阶证明仍从一般平衡情况出发，没有先列退化结构和契约边界。',
    nextTeachingMove: '先用 empty、single-node、duplicate、chain 四个最小结构核对 RI，再写 O(h)。',
  },
  {
    id: 'zhou-pasted-recursion-timeout',
    fixtureUserId: 'memory-test-novice-001',
    title: '周小满打开递归题但没有提交',
    description: '课程题目和超时记录可保留，但没有答案证据时不得猜测学习状态。',
    relationLabel: '空答案 · 不写学习记忆',
    chapter: 'Recursion',
    sourceFilename: '7_Recursion.md',
    sourceTitle: 'Recursive Structure、Base Case 与 Smaller Subproblem',
    problemTitle: '嵌套列表递归 · 课程题 8',
    questionPrompt:
      '实现 `nested_sum(obj)`：整数返回自身，list 返回所有元素递归结果之和。说明 recursive call 为什么处理更小的 recursive value，并覆盖空 list 与三层嵌套。',
    questionType: 'code_tracing',
    points: 7,
    referenceAnswer:
      '若 obj 是 int 返回 obj；否则 return sum(nested_sum(item) for item in obj)。空 list 的 sum 为 0；每次 item 都是当前 recursive list 的直接组成部分。',
    rubric: '两类 base/recursive branch 3 分；递归全部元素 2 分；空 list 1 分；规模解释 1 分。',
    analysis: '没有答案时任何 rubric 都不能产生学习诊断。',
    concept: '递归问题规模缩小',
    difficulty: 'intro',
    sourceMode: 'new_problem',
    writeMode: 'no_memory',
    expectedMemoryChange: '只保留 problem 与未判题 attempt；短期和长期学习记忆都不更新。',
    attempts: [{ answer: '', submissionContext: '学生打开题目后停留 90 秒，没有提交答案。' }],
    masteredSignal: '证据不足，不能判断掌握。',
    nextTeachingMove: '下次重新呈现，不把未提交直接解释成不会。',
  },
];

export const LOCAL_MEMORY_TEST_USER_FIXTURES: LocalMemoryTestUserFixture[] = [
  {
    userId: 'memory-test-novice-001',
    name: '周小满',
    learnerProfile: {
      levelId: 'novice',
      levelLabel: '初学者',
      masteryPercent: 12,
      summary: '刚进入 CSC148，能阅读简单函数，但还没有形成树递归模型。',
      mastered: ['理解普通函数调用', '能辨认空树与叶节点'],
      weaknesses: ['不能独立写出 base case', '不理解递归调用为什么必须缩小问题规模'],
      nextTeachingMove: '先用三节点树和调用箭头建立递归的视觉模型。',
    },
    explanationPreference: {
      language: 'zh-CN',
      order: ['visual_intuition', 'worked_example', 'code'],
      avoid: ['formal_proof_first'],
    },
    studyHabit: { preferredMinutes: 20, preferredTime: '19:30', questionCount: 2 },
    usageProfile: {
      usageTier: 'new',
      usageLabel: '刚注册的新用户',
      accountAgeDays: 3,
      activeDays: 2,
      studySessions: 2,
      problemCount: 2,
      attemptCount: 3,
      conversationCount: 1,
      materialCount: 0,
      calendarEventCount: 0,
      reviewCount: 0,
      durablePrivateMemoryCount: 1,
    },
  },
  {
    userId: 'memory-test-foundation-001',
    name: '林澈',
    learnerProfile: {
      levelId: 'foundation',
      levelLabel: '基础水平',
      masteryPercent: 38,
      summary: '能写出常见 base case，但递归调用仍容易传入原对象。',
      mastered: ['能写空树 base case', '知道递归函数需要终止条件'],
      weaknesses: ['recursive subproblem 缩小不稳定', '无法手工追踪多层调用'],
      nextTeachingMove: '用三节点树逐层标出每次调用收到的 subtree。',
    },
    explanationPreference: {
      language: 'zh-CN',
      order: ['small_example', 'visual_trace', 'code'],
      avoid: ['long_abstract_preamble'],
    },
    studyHabit: { preferredMinutes: 30, preferredTime: '20:00', questionCount: 3 },
    usageProfile: {
      usageTier: 'light',
      usageLabel: '轻度使用者',
      accountAgeDays: 21,
      activeDays: 9,
      studySessions: 11,
      problemCount: 9,
      attemptCount: 15,
      conversationCount: 4,
      materialCount: 1,
      calendarEventCount: 2,
      reviewCount: 3,
      durablePrivateMemoryCount: 6,
    },
  },
  {
    userId: 'memory-test-intermediate-001',
    name: '陈知遥',
    learnerProfile: {
      levelId: 'intermediate',
      levelLabel: '中等水平',
      masteryPercent: 67,
      summary: '能够完成树递归题，正在学习 Representation Invariants 与可变对象设计。',
      mastered: ['能正确缩小递归问题', '能完成常见树遍历', '能解释递归终止性'],
      weaknesses: ['修改对象时容易破坏 Representation Invariants', '边界情况覆盖不完整'],
      nextTeachingMove: '用反例检查 mutation 前后 RI 是否一直成立。',
    },
    explanationPreference: {
      language: 'zh-CN',
      order: ['counterexample', 'code_trace', 'formal_definition'],
      avoid: ['repeat_basic_syntax'],
    },
    studyHabit: { preferredMinutes: 40, preferredTime: '20:30', questionCount: 4 },
    usageProfile: {
      usageTier: 'active',
      usageLabel: '持续活跃用户',
      accountAgeDays: 94,
      activeDays: 43,
      studySessions: 58,
      problemCount: 28,
      attemptCount: 54,
      conversationCount: 14,
      materialCount: 3,
      calendarEventCount: 6,
      reviewCount: 18,
      durablePrivateMemoryCount: 18,
    },
  },
  {
    userId: 'memory-test-advanced-001',
    name: '顾言川',
    learnerProfile: {
      levelId: 'advanced',
      levelLabel: '高阶水平',
      masteryPercent: 89,
      summary: '能综合递归、RI 与复杂度进行设计，需要更高强度的证明和优化任务。',
      mastered: [
        '熟练完成树递归与复杂度分析',
        '能维护 Representation Invariants',
        '能比较多种实现',
      ],
      weaknesses: ['形式化证明仍会省略极端边界', '优化方案缺少可验证的取舍说明'],
      nextTeachingMove: '要求给出正确性证明、反例集合和复杂度取舍。',
    },
    explanationPreference: {
      language: 'en-US',
      order: ['formal_claim', 'counterexample', 'complexity_tradeoff'],
      avoid: ['introductory_analogy', 'step_by_step_syntax'],
    },
    studyHabit: { preferredMinutes: 50, preferredTime: '21:00', questionCount: 5 },
    usageProfile: {
      usageTier: 'heavy',
      usageLabel: '长期重度使用者',
      accountAgeDays: 286,
      activeDays: 147,
      studySessions: 231,
      problemCount: 72,
      attemptCount: 168,
      conversationCount: 38,
      materialCount: 8,
      calendarEventCount: 14,
      reviewCount: 67,
      durablePrivateMemoryCount: 42,
    },
  },
];

export const HISTORY_CONCEPTS = [
  {
    id: 'base_case',
    label: '递归 base case',
    mastered: '能识别空树与叶节点的终止条件',
    gap: '在多分支递归中偶尔漏掉空子树',
    next: '用空树、单节点和三节点树做边界回放',
  },
  {
    id: 'recursive_subproblem',
    label: '递归问题规模缩小',
    mastered: '能让 recursive call 接收严格更小的 subtree',
    gap: '仍会把原树传回递归调用，导致问题规模不变',
    next: '逐层标出每次调用收到的 subtree',
  },
  {
    id: 'tree_traversal',
    label: '树遍历与返回值组合',
    mastered: '能组合左右子树的递归返回值',
    gap: '多分支返回值合并时容易遗漏一支',
    next: '先写出左右分支表格，再组合返回值',
  },
  {
    id: 'representation_invariant',
    label: 'Representation Invariants',
    mastered: '能说明 RI 对合法对象状态的约束',
    gap: 'mutation 之后不总会重新检查 RI',
    next: '用破坏性反例检查每个 mutation 边界',
  },
  {
    id: 'mutation',
    label: '可变对象与 aliasing',
    mastered: '能识别共享引用造成的连带修改',
    gap: '浅拷贝与深拷贝的影响判断不稳定',
    next: '画对象图并标注每个变量实际指向的对象',
  },
  {
    id: 'complexity',
    label: '递归复杂度',
    mastered: '能根据访问节点数分析常见树递归复杂度',
    gap: '对不平衡树的最坏情况界限说明不完整',
    next: '分别写出平衡树与链状树的递推关系',
  },
  {
    id: 'proof_boundary',
    label: '正确性证明与边界',
    mastered: '能提出归纳假设并连接到递归实现',
    gap: '形式化证明容易省略空结构和极端输入',
    next: '先列边界反例集合，再补完整证明链',
  },
  {
    id: 'testing',
    label: '测试设计',
    mastered: '能从实现分支反推测试样例',
    gap: '测试集覆盖正常路径多，破坏性反例不足',
    next: '为每个分支增加一个最小失败用例',
  },
  {
    id: 'abstraction',
    label: '抽象与接口契约',
    mastered: '能区分接口承诺与内部表示',
    gap: '设计说明中偶尔泄露不必要的实现细节',
    next: '先写客户端可观察行为，再决定内部结构',
  },
  {
    id: 'optimization',
    label: '优化取舍',
    mastered: '能比较多种实现的时间和空间代价',
    gap: '优化结论有时缺少可测量证据',
    next: '用复杂度、基准输入和内存代价三项说明取舍',
  },
] as const;
