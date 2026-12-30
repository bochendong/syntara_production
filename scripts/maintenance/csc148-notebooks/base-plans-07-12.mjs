export const basePlans = [
  {
    order: '07',
    topicKey: 'exceptions-runtime',
    id: 'queue-csc148-07-exceptions-runtime',
    name: '07 - 异常与运行时间分析',
    description:
      'CSC148 中文 Markdown 笔记：exceptions、raise、try/except、runtime、Big-O 和增长率。',
    tags: ['CSC148', 'exceptions', 'runtime', 'Big-O'],
    imageSource: 'csc148-07-exceptions-runtime.png',
    imageAlt: '异常像安全网，运行时间像随输入规模增长的计时器。',
    summary: '把错误处理和效率分析都看成程序规格的一部分。',
    goals: [
      '理解什么时候 raise，什么时候 catch。',
      '能读懂异常传播路径。',
      '会用 Big-O 描述代码增长趋势。',
    ],
    coreSummary: '异常处理关注非正常路径；运行时间分析关注输入规模变大时成本怎么增长。',
    coreIntro:
      '正确性不只是正常输入返回答案。一个完整程序还要说明失败时怎么失败，以及数据变大时能不能承受。',
    vocabulary: [
      ['raise', '主动报告异常，让调用者知道当前路径无法正常完成。'],
      ['try/except', '捕获并处理某类异常。'],
      ['propagation', '异常沿调用栈向上传播，直到被处理或终止程序。'],
      ['Big-O', '忽略常数和低阶项，只描述增长阶。'],
      ['worst-case', '最坏情况下的运行时间上界。'],
    ],
    coreQuestions: [
      '这里失败是正常业务情况，还是程序员错误？',
      '谁有足够信息处理这个异常？',
      '循环次数和输入长度有什么关系？',
      '嵌套循环是否真的都跑满？',
    ],
    tracingRecipe: [
      '异常题：标出 raise 发生在哪一层调用。',
      '向上找最近能匹配的 except。',
      'runtime 题：先找和输入规模有关的循环或递归。',
      '保留最高阶增长项，丢掉常数因子。',
    ],
    goodTrace: [
      '能说明异常是否被捕获。',
      '能解释为什么某段代码不会继续执行。',
      '能把代码行数转成关于 n 的增长式。',
    ],
    examples: [
      {
        title: '异常传播',
        prompt: '判断 `print` 是否执行。',
        code: `
def parse_age(text: str) -> int:
    if not text.isdigit():
        raise ValueError
    return int(text)

parse_age('ten')
print('done')
        `,
        trace: [
          '`text.isdigit()` 为 False。',
          '函数 raise `ValueError`。',
          '没有 try/except 捕获，程序终止。',
        ],
        answer: "`print('done')` 不执行。",
      },
      {
        title: '捕获异常的位置',
        prompt: '为什么 except 通常放在有恢复策略的地方？',
        code: `
try:
    age = parse_age(user_input)
except ValueError:
    age = 0
        `,
        trace: [
          '调用者知道无效输入时要给默认值。',
          '`parse_age` 只负责发现解析失败。',
          '处理策略和检测位置可以分开。',
        ],
        answer: 'catch 的地方应该有能力决定下一步。',
      },
      {
        title: 'Big-O 读循环',
        prompt: '这段代码是什么阶？',
        code: `
for i in range(n):
    for j in range(10):
        print(i, j)
        `,
        trace: ['外层循环运行 n 次。', '内层循环固定 10 次。', '总步数大约是 10n。'],
        answer: 'Big-O 是 $O(n)$，不是 $O(n^2)$。',
      },
    ],
    pitfalls: [
      {
        title: 'catch 太宽',
        why: '`except Exception` 会吞掉意外 bug。',
        fix: '只捕获你知道如何处理的具体异常。',
      },
      {
        title: '把常数循环看成平方',
        why: '嵌套不一定是 $n^2$，要看每层次数是否随 n 变。',
        fix: '给每个循环写出次数表达式。',
      },
      {
        title: '只看平均直觉',
        why: '课程常问 worst-case。',
        fix: '明确说你分析的是 worst-case、best-case 还是 average-case。',
      },
    ],
    practice: [
      {
        title: '异常路径',
        prompt: '画出一个三层函数调用里异常向上传播的路线。',
        code: '',
        check: '最近的 matching except 会接住它。',
      },
      {
        title: 'runtime 分类',
        prompt: '给三个片段分别判断 $O(1)$、$O(n)$、$O(n^2)$。',
        code: '',
        check: '先数和 n 相关的操作次数。',
      },
    ],
    checklist: [
      '我能解释 raise 和 except 的分工。',
      '我能追踪异常传播。',
      '我能从循环结构推出 Big-O。',
      '我不会只凭“嵌套循环”四个字判断复杂度。',
    ],
  },
  {
    order: '08',
    topicKey: 'linked-lists',
    id: 'queue-csc148-08-linked-lists',
    name: '08 - 链表：节点、链接与变异',
    description:
      'CSC148 中文 Markdown 笔记：linked list nodes、head、rest、traversal、insertion、deletion 与 recursive linked lists。',
    tags: ['CSC148', 'linked list', 'node', 'mutation'],
    imageSource: 'csc148-08-linked-lists.png',
    imageAlt: '链表是一串节点卡片，每个节点保存值和到下一个节点的引用。',
    summary: '用节点和引用理解链表，而不是把链表当成可以随机索引的 list。',
    goals: [
      '会画节点对象和 next 引用。',
      '能追踪 traversal、insert 和 delete。',
      '知道链表操作为什么常常需要保存 previous。',
    ],
    coreSummary: '链表的结构存在于节点之间的引用，不存在于连续数组位置。',
    coreIntro: 'Python list 的核心能力是 index；linked list 的核心能力是从 head 顺着 next 走。',
    vocabulary: [
      ['node', '保存一个值和一个到下个节点引用的对象。'],
      ['head', '链表第一个节点的引用。'],
      ['next', '从当前节点到后继节点的引用。'],
      ['traversal', '从 head 开始逐个节点访问。'],
      ['relink', '修改 next 引用以插入或删除节点。'],
    ],
    coreQuestions: [
      '现在手里有哪个节点的引用？',
      '要访问下一个节点，需要沿哪个 `.next` 走？',
      '如果要删除当前节点，是否还保留 previous？',
      '空链表和单节点链表是否单独处理？',
    ],
    tracingRecipe: [
      '先画 head 指向第一个节点或 None。',
      '每个节点画出 value 和 next。',
      '遍历时移动 curr，不要丢掉 head。',
      '改链接前先保存会被断开的节点引用。',
    ],
    goodTrace: [
      '每次 `.next` 改变都能在图上标出来。',
      '能处理 head 位置插入/删除。',
      '不会把 curr 移动误认为节点消失。',
    ],
    examples: [
      {
        title: '遍历求长度',
        prompt: '为什么要用 `curr`？',
        code: `
count = 0
curr = head
while curr is not None:
    count += 1
    curr = curr.next
        `,
        trace: [
          '`curr` 一开始引用 head 节点。',
          '每轮访问当前节点，然后沿 next 到下一个节点。',
          '`head` 不动，所以链表入口没有丢。',
        ],
        answer: '遍历结束时 `count` 是节点数。',
      },
      {
        title: '在头部插入',
        prompt: '插入新节点到最前面需要几步？',
        code: `
new_node.next = head
head = new_node
        `,
        trace: [
          '先让新节点指向旧 head。',
          '再把 head 改成新节点。',
          '顺序反过来会丢掉旧链表入口。',
        ],
        answer: '插入头部是 $O(1)$。',
      },
      {
        title: '删除中间节点',
        prompt: '为什么需要 previous？',
        code: `
prev.next = curr.next
        `,
        trace: [
          '`prev` 指向要删除节点的前一个节点。',
          '`curr` 是要删除的节点。',
          '把 `prev.next` 跳过 `curr`，链表就不再包含 curr。',
        ],
        answer: '删除不是擦掉对象，而是改链接。',
      },
    ],
    pitfalls: [
      {
        title: '移动 head',
        why: '如果遍历时直接 `head = head.next`，可能丢掉链表入口。',
        fix: '用 `curr` 遍历，保留 head。',
      },
      {
        title: '插入顺序写反',
        why: '先改 head 可能让旧链表不可达。',
        fix: '先连新节点到旧链，再更新入口。',
      },
      {
        title: '忘记空链表',
        why: '空链表没有 head 节点可访问。',
        fix: '访问 `.next` 前先检查是否为 None。',
      },
    ],
    practice: [
      {
        title: '画链表',
        prompt: '画出三个节点的链表，以及 `curr = head.next` 后 curr 指向哪里。',
        code: '',
        check: 'head 没变，curr 指向第二个节点。',
      },
      {
        title: '删除第一个元素',
        prompt: '写出删除 head 节点的两行伪代码。',
        code: '',
        check: '入口变成旧 head 的 next。',
      },
    ],
    checklist: [
      '我能画出节点和 next。',
      '我知道 traversal 不等于 random access。',
      '我能说明插入/删除其实是改引用。',
      '我能处理空链表和头节点特例。',
    ],
  },
  {
    order: '09',
    topicKey: 'recursion-basics',
    id: 'queue-csc148-09-recursion-basics',
    name: '09 - 递归基础：base case 与 self-similar data',
    description:
      'CSC148 中文 Markdown 笔记：recursion、base case、recursive case、nested lists 与递归设计配方。',
    tags: ['CSC148', 'recursion', 'nested list'],
    imageSource: 'csc148-09-recursion-basics.png',
    imageAlt: '递归像嵌套任务盒：每层处理更小的同类问题，直到 base case。',
    summary: '递归不是神秘技巧，而是把问题拆成同形的小问题。',
    goals: [
      '能识别 base case 和 recursive case。',
      '会对嵌套 list 写递归函数。',
      '理解递归调用返回后如何组合结果。',
    ],
    coreSummary: '递归函数调用自己，但每次应该处理更小或更简单的问题。',
    coreIntro: '递归适合结构本身就是递归的资料，比如嵌套 list、linked list、tree。',
    vocabulary: [
      ['base case', '不用继续递归就能直接回答的情况。'],
      ['recursive case', '把问题拆成一个或多个更小的同类问题。'],
      ['nested list', '元素可以是 int，也可以是另一层 list 的结构。'],
      ['combine', '把递归调用结果合成当前层答案。'],
      ['progress measure', '证明递归会停下来的“变小”指标。'],
    ],
    coreQuestions: [
      '输入结构的最小形式是什么？',
      '每次递归调用的输入是否更小？',
      '递归调用返回的结果代表什么？',
      '当前层要如何和子结果组合？',
    ],
    tracingRecipe: [
      '先写 base case，不急着写 recursive case。',
      '假设递归调用对更小输入已经正确。',
      '用这个假设写当前层逻辑。',
      '检查每个分支都会走向 base case。',
    ],
    goodTrace: [
      '能说出每个递归调用的输入。',
      '能标出 base case 何时触发。',
      '能说明返回值如何逐层合并。',
    ],
    examples: [
      {
        title: '列表求和',
        prompt: '递归版 sum 的 base case 是什么？',
        code: `
def sum_list(nums: list[int]) -> int:
    if nums == []:
        return 0
    return nums[0] + sum_list(nums[1:])
        `,
        trace: [
          '空列表直接返回 0。',
          '非空时，把第一个元素和剩余列表的和相加。',
          '`nums[1:]` 比原列表短，所以会停。',
        ],
        answer: 'base case 是空列表。',
      },
      {
        title: '嵌套列表计数',
        prompt: '为什么需要判断元素是不是 list？',
        code: `
def count_ints(obj: int | list) -> int:
    if isinstance(obj, int):
        return 1
    total = 0
    for item in obj:
        total += count_ints(item)
    return total
        `,
        trace: [
          '如果 obj 是 int，直接数 1 个。',
          '如果 obj 是 list，就对每个元素递归。',
          '元素可能还是 list，所以递归结构自然匹配。',
        ],
        answer: '`[1, [2, 3], []]` 的结果是 3。',
      },
      {
        title: '递归假设',
        prompt: '写 recursive case 时能假设什么？',
        code: `
return nums[0] + sum_list(nums[1:])
        `,
        trace: [
          '可以假设 `sum_list(nums[1:])` 已经正确返回剩余元素的和。',
          '当前层只需要把 `nums[0]` 加进去。',
          '这不是循环展开，而是递归设计思想。',
        ],
        answer: '递归假设让代码变短，也让证明变清楚。',
      },
    ],
    pitfalls: [
      {
        title: '没有 progress',
        why: '递归调用输入不变会无限递归。',
        fix: '每次调用都要让结构更小，例如列表更短或树高度更低。',
      },
      {
        title: 'base case 太晚',
        why: '先访问 `nums[0]` 再检查空列表会报错。',
        fix: '先处理最小结构，再拆分。',
      },
      {
        title: '把递归当循环展开',
        why: '手动展开很快失控。',
        fix: '用递归假设：更小问题已经会返回正确答案。',
      },
    ],
    practice: [
      {
        title: '写 base case',
        prompt: '为 `max_nested(obj)` 写出 int 和空 list 的处理策略。',
        code: '',
        check: '先确定空 list 是否在 precondition 里被禁止。',
      },
      {
        title: '追踪返回',
        prompt: '手算 `count_ints([1, [2, []]])`。',
        code: '',
        check: '结果是 2。',
      },
    ],
    checklist: [
      '我能指出 base case。',
      '我能说明递归输入如何变小。',
      '我能用递归假设写当前层。',
      '我能对 nested list 写递归。',
    ],
  },
  {
    order: '10',
    topicKey: 'recursion-tracing',
    id: 'queue-csc148-10-recursion-tracing',
    name: '10 - 递归追踪：调用栈、分支与返回值',
    description:
      'CSC148 中文 Markdown 笔记：recursive tracing、call stack、branching recursion、accumulators 与 debugging recursion。',
    tags: ['CSC148', 'recursion', 'call stack', 'tracing'],
    imageSource: 'csc148-10-recursion-tracing.png',
    imageAlt: '递归调用像一叠 call frame，每层等待更小问题返回。',
    summary: '学会追踪递归调用栈，而不是只盯着函数体一行行看。',
    goals: [
      '能画出 call stack。',
      '能追踪 branching recursion 的多条路径。',
      '能判断返回值如何沿栈向上合并。',
    ],
    coreSummary: '每次递归调用都有自己的局部 frame；返回时才回到上一层继续组合。',
    coreIntro: '递归难不是因为代码长，而是因为同一个函数会同时有很多未完成的调用。',
    vocabulary: [
      ['call frame', '一次函数调用的局部变量和执行位置。'],
      ['unwind', '递归到达 base case 后，返回值逐层回到上层。'],
      ['branching recursion', '一个调用产生多个递归调用。'],
      ['accumulator', '把已经处理的信息作为参数带入下一层。'],
      ['trace tree', '用树状图表示递归调用关系。'],
    ],
    coreQuestions: [
      '当前 frame 的参数是什么？',
      '这一层还在等哪个递归调用返回？',
      '返回值代表整个子问题，还是部分累计结果？',
      'branching 时两个子结果如何合并？',
    ],
    tracingRecipe: [
      '为每次调用写一行：函数名和参数。',
      '遇到 base case 立即写返回值。',
      '返回上一层时，把子结果代回表达式。',
      'branching recursion 用树状 trace，不要挤成一条线。',
    ],
    goodTrace: [
      '每个 frame 的参数不同且更小。',
      '每个返回值都有来源。',
      '能区分调用顺序和最终组合结构。',
    ],
    examples: [
      {
        title: '追踪 factorial',
        prompt: '写出 `fact(4)` 的调用和返回。',
        code: `
def fact(n: int) -> int:
    if n == 0:
        return 1
    return n * fact(n - 1)
        `,
        trace: [
          '调用链：fact(4) -> fact(3) -> fact(2) -> fact(1) -> fact(0)。',
          'fact(0) 返回 1。',
          '返回时依次得到 1、2、6、24。',
        ],
        answer: '`fact(4) == 24`。',
      },
      {
        title: 'branching recursion',
        prompt: '为什么 Fibonacci trace 是树？',
        code: `
def fib(n: int) -> int:
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)
        `,
        trace: [
          '`fib(4)` 会调用 `fib(3)` 和 `fib(2)`。',
          '`fib(3)` 又会调用 `fib(2)` 和 `fib(1)`。',
          '同一参数可能被重复计算。',
        ],
        answer: 'trace 形状是分支树，不是一条调用链。',
      },
      {
        title: 'accumulator 版本',
        prompt: 'accumulator 里的信息代表什么？',
        code: `
def sum_acc(nums: list[int], acc: int) -> int:
    if nums == []:
        return acc
    return sum_acc(nums[1:], acc + nums[0])
        `,
        trace: [
          '`acc` 保存已经处理过的前缀和。',
          '每次递归列表变短，acc 变大。',
          'base case 时 acc 就是总和。',
        ],
        answer: 'accumulator 是跨 frame 传递的部分答案。',
      },
    ],
    pitfalls: [
      {
        title: '混淆局部变量',
        why: '每个 frame 都有自己的参数和局部变量。',
        fix: 'trace 时把每次调用单独写一行。',
      },
      {
        title: '忽略返回阶段',
        why: '递归答案通常在 unwind 时组合出来。',
        fix: 'base case 之后继续写返回值如何回到上一层。',
      },
      {
        title: 'branching trace 画成线',
        why: '多个递归调用会形成树状依赖。',
        fix: '用 trace tree 表示每个子调用。',
      },
    ],
    practice: [
      {
        title: '画 call stack',
        prompt: '画出 `fact(3)` 到 base case 前的 stack。',
        code: '',
        check: '栈里有 fact(3)、fact(2)、fact(1)、fact(0)。',
      },
      {
        title: '画 fib trace tree',
        prompt: '画出 `fib(4)` 的完整调用树。',
        code: '',
        check: '你应该看到 `fib(2)` 出现多次。',
      },
    ],
    checklist: [
      '我能画递归调用栈。',
      '我能写出返回值逐层合并。',
      '我能识别 branching recursion。',
      '我能解释 accumulator 的含义。',
    ],
  },
  {
    order: '11',
    topicKey: 'trees-bsts',
    id: 'queue-csc148-11-trees-bsts',
    name: '11 - Trees 与 Binary Search Trees',
    description:
      'CSC148 中文 Markdown 笔记：tree recursion、root、subtree、traversal、BST invariant、search/insert。',
    tags: ['CSC148', 'trees', 'BST', 'recursion'],
    imageSource: 'csc148-11-trees-bsts.png',
    imageAlt: '树由 root 和 subtrees 组成，BST 的搜索路径由大小关系决定。',
    summary: '把 tree 看成递归数据结构，再用 BST invariant 做高效搜索。',
    goals: [
      '理解 root、children、subtree 的递归结构。',
      '会写 tree traversal。',
      '会用 BST invariant 追踪 search 和 insert。',
    ],
    coreSummary: 'Tree 的每个 subtree 仍然是 tree；BST 给左右子树加上有序约束。',
    coreIntro:
      'Tree 是 CSC148 后半段最重要的递归结构。你写 tree 方法时，几乎总是在对 subtrees 做递归。',
    vocabulary: [
      ['root', '树的入口节点。'],
      ['subtree', '某个 child 为 root 的整棵子树。'],
      ['leaf', '没有 children 的节点。'],
      ['traversal', '按某种顺序访问树中所有节点。'],
      ['BST invariant', '左子树所有值小于 root，右子树所有值大于 root。'],
    ],
    coreQuestions: [
      '当前 root 的值是什么？',
      '要对每个 subtree 做同样问题吗？',
      'traversal 的访问顺序是什么？',
      'BST 搜索时可以丢弃哪半边？',
    ],
    tracingRecipe: [
      '先处理空树或 leaf。',
      '把问题拆给每个 subtree。',
      '按 traversal 顺序组合结果。',
      'BST 题先用 invariant 决定走左还是右。',
    ],
    goodTrace: [
      '能标出每个递归调用处理哪棵 subtree。',
      '能说明 traversal 顺序。',
      'BST 搜索不会同时走左右两边。',
    ],
    examples: [
      {
        title: 'Tree sum',
        prompt: '为什么 tree sum 是递归？',
        code: `
def sum_tree(t: Tree) -> int:
    total = t.root
    for subtree in t.subtrees:
        total += sum_tree(subtree)
    return total
        `,
        trace: [
          '当前层贡献 root 值。',
          '每个 subtree 的和由递归调用给出。',
          '把所有子树结果加起来。',
        ],
        answer: 'tree 的定义直接诱导递归。',
      },
      {
        title: 'BST search',
        prompt: '搜索目标比 root 小时走哪边？',
        code: `
if item == root:
    return True
elif item < root:
    return search(left, item)
else:
    return search(right, item)
        `,
        trace: [
          'BST invariant 保证左边都小于 root。',
          '如果 item < root，右边不可能有答案。',
          '每一步只保留一棵 subtree。',
        ],
        answer: '搜索路径是一条从 root 往下的路线。',
      },
      {
        title: 'inorder traversal',
        prompt: 'BST 的 inorder 为什么得到排序结果？',
        code: `
inorder(left)
visit(root)
inorder(right)
        `,
        trace: [
          '左子树所有值小于 root。',
          '右子树所有值大于 root。',
          '递归地对左右子树使用同一顺序。',
        ],
        answer: 'BST 的 inorder traversal 给出递增序列。',
      },
    ],
    pitfalls: [
      {
        title: '把 tree 当 list',
        why: 'tree 不是线性结构，不能只看 next。',
        fix: '对每个 child/subtree 分别递归。',
      },
      {
        title: 'BST 搜索走两边',
        why: '如果两边都走，就浪费了 BST invariant。',
        fix: '比较 item 和 root，只选择一边。',
      },
      {
        title: '忘记空树',
        why: '很多实现用空树作为 base case。',
        fix: '每个递归方法先处理空结构。',
      },
    ],
    practice: [
      {
        title: '画搜索路径',
        prompt: '在一棵 BST 上搜索 42，标出比较和走向。',
        code: '',
        check: '每一步只走左或右，不会两边都走。',
      },
      {
        title: '写 traversal',
        prompt: '写 preorder、inorder、postorder 的访问顺序。',
        code: '',
        check: '明确 root 在左/右子树访问之前、中间还是之后。',
      },
    ],
    checklist: [
      '我能把 tree 方法写成 root + subtrees 的递归。',
      '我能解释 leaf 和 empty tree 的 base case。',
      '我能用 BST invariant 搜索。',
      '我能说明 inorder traversal 为什么排序。',
    ],
  },
  {
    order: '12',
    topicKey: 'recursive-sorting',
    id: 'queue-csc148-12-recursive-sorting',
    name: '12 - 递归排序：分治、merge sort 与 quicksort',
    description:
      'CSC148 中文 Markdown 笔记：divide and conquer、merge sort、quicksort、partition、runtime tradeoffs。',
    tags: ['CSC148', 'sorting', 'merge sort', 'quicksort'],
    imageSource: 'csc148-12-recursive-sorting.png',
    imageAlt: '递归排序把卡片分成小堆，分别排好，再合并或拼接。',
    summary: '用 divide-and-conquer 理解递归排序，而不是背代码模板。',
    goals: [
      '理解 merge sort 的 split、sort、merge。',
      '理解 quicksort 的 pivot、partition、recursive sort。',
      '会比较递归排序的运行时间和空间权衡。',
    ],
    coreSummary: '递归排序把大问题拆成小问题，小问题排好后再组合成整体有序。',
    coreIntro:
      '排序是递归思想的综合练习：base case、recursive case、combine 和 runtime 都在同一个算法里出现。',
    vocabulary: [
      ['divide and conquer', '分解问题、解决子问题、合并结果。'],
      ['merge', '把两个已排序序列合成一个已排序序列。'],
      ['pivot', 'quicksort 中用来划分小于/大于区间的元素。'],
      ['partition', '按 pivot 把数据分成几组。'],
      ['stable sort', '相等元素保持原相对顺序的排序。'],
    ],
    coreQuestions: [
      'base case 是什么规模？',
      '递归调用处理的是哪些子列表？',
      'combine 步骤是否假设子结果已经排序？',
      '每一层做多少额外工作，总共有多少层？',
    ],
    tracingRecipe: [
      '先画 split 或 partition 的结果。',
      '对子列表递归排序，直到长度 0 或 1。',
      '回到上一层时执行 merge 或拼接。',
      'runtime 分析时分别数层数和每层工作。',
    ],
    goodTrace: [
      '能看出每个子问题更小。',
      'merge sort trace 有合并阶段。',
      'quicksort trace 有 pivot 和 partition。',
    ],
    examples: [
      {
        title: 'merge sort trace',
        prompt: '追踪 `[4, 1, 3, 2]`。',
        code: `
split: [4, 1] and [3, 2]
sort each half
merge [1, 4] and [2, 3]
        `,
        trace: ['每半再拆到单元素。', '单元素天然有序。', '合并时每次取两个有序列表当前较小者。'],
        answer: '最终得到 `[1, 2, 3, 4]`。',
      },
      {
        title: 'quicksort partition',
        prompt: '选择 pivot 3 后如何分组？',
        code: `
items = [4, 1, 3, 2, 5]
pivot = 3
        `,
        trace: [
          '小于 pivot: `[1, 2]`。',
          '等于 pivot: `[3]`。',
          '大于 pivot: `[4, 5]`。',
          '递归排序小于组和大于组。',
        ],
        answer: '组合为 sorted(smaller) + equal + sorted(larger)。',
      },
      {
        title: 'runtime 直觉',
        prompt: '为什么 merge sort 是 $O(n \\log n)$？',
        code: '',
        trace: [
          '每层 merge 总共处理 n 个元素。',
          '每次规模大约减半，所以层数是 $\\log n$。',
          '总工作是每层 $n$ 乘以层数 $\\log n$。',
        ],
        answer: '$O(n \\log n)$。',
      },
    ],
    pitfalls: [
      {
        title: '忘记 combine 的前提',
        why: 'merge 只有在两边已经排序时才正确。',
        fix: '先递归排序子列表，再 merge。',
      },
      {
        title: 'quicksort pivot 选择影响性能',
        why: '极端不平衡 partition 会退化。',
        fix: '分析 worst-case 和 average-case 时要分开说。',
      },
      {
        title: '把 slicing 成本忽略得太随意',
        why: 'Python slicing 会创建新列表。',
        fix: '课程题若关心精确成本，要把复制成本也算进去。',
      },
    ],
    practice: [
      {
        title: '手画 merge',
        prompt: '把 `[1, 5, 8]` 和 `[2, 3, 7]` 合并。',
        code: '',
        check: '每一步比较两个列表当前第一个元素。',
      },
      {
        title: 'quicksort 一层',
        prompt: '对 `[6, 2, 9, 1, 6]` 用 pivot 6 分组。',
        code: '',
        check: '注意等于 pivot 的元素不应该丢。',
      },
    ],
    checklist: [
      '我能画 merge sort 的 split 和 merge。',
      '我能画 quicksort 的 partition。',
      '我能解释 $O(n \\log n)$ 的层数乘每层工作。',
      '我能说出 quicksort worst-case 为什么可能变差。',
    ],
  },
];
