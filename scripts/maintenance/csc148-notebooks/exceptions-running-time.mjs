import { m } from './markdown.mjs';

export const exceptionsAndRunningTime = {
  11: {
    topicKey: 'exceptions',
    name: '11 - Exceptions：错误路径与控制流',
    description:
      'CSC148 中文 Markdown 笔记：raise、try/except、exception propagation、else/finally 与异常设计。',
    tags: ['CSC148', 'exceptions', 'control flow'],
    imageSource: 'csc148-07-exceptions-runtime.png',
    imageAlt: '异常沿调用栈向上传播，直到被合适的 handler 捕获。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/exceptions/exceptions-intro.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/exceptions/exceptions-structure.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/exceptions/exceptions-design.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/exceptions/exceptions-additional-clauses.html',
    ],
    customSections: [
      {
        title: 'Exception 是非正常路径的控制流',
        summary: '异常不是返回值；它会打断当前执行路径，并沿 call stack 向上传播。',
        markdown: m`
程序不只需要处理正常输入，也需要说明失败时怎么失败。

![异常沿调用栈向上传播，直到被合适的 handler 捕获。](/generated-notebooks/queue-csc148-11-trees-bsts/csc148-07-exceptions-runtime.png)

看一个简单例子：

~~~python
def parse_age(text: str) -> int:
    """Return text converted to an age."""
    if not text.isdigit():
        raise ValueError
    return int(text)
~~~

\`raise ValueError\` 的意思不是“返回一个错误对象”。它的意思是：

> 当前函数无法正常完成，立刻中断，把异常交给 caller。

如果 caller 没有处理，这个异常会继续向上传播，直到：

- 被某个 matching \`except\` 捕获；或者
- 到达最外层，程序终止并显示 traceback。

所以 exception 是控制流的一部分。它改变程序接下来执行哪一行。
        `,
      },
      {
        title: 'raise：在发现无法继续时报告失败',
        summary: 'raise 应该用于当前函数无法按 contract 正常返回的情况。',
        markdown: m`
什么时候应该 \`raise\`？

当函数发现自己无法满足 docstring 承诺时，就应该考虑 raise。

例子：

~~~python
def reciprocal(n: int) -> float:
    """Return 1 / n.

    Raise a ZeroDivisionError if n is 0.
    """
    if n == 0:
        raise ZeroDivisionError
    return 1 / n
~~~

也可以自己定义更具体的异常：

~~~python
class EmptyStackError(Exception):
    """Raised when calling pop on an empty stack."""
~~~

然后：

~~~python
def pop(self) -> Any:
    """Remove and return the top item.

    Raise an EmptyStackError if this stack is empty.
    """
    if self.is_empty():
        raise EmptyStackError
    return self._items.pop()
~~~

自定义异常的好处是：client 可以精准捕获它，而不是捕获一大类模糊错误。
        `,
      },
      {
        title: 'try/except：谁有恢复策略，谁处理',
        summary: 'except 不应该乱放；只有知道下一步怎么恢复的代码才应该捕获异常。',
        markdown: m`
\`try/except\` 的基本结构：

~~~python
try:
    age = parse_age(user_input)
except ValueError:
    age = 0
~~~

这里 caller 知道输入无效时要用默认值 0，所以它有处理策略。

但如果你只是这样写：

~~~python
try:
    result = complicated_operation()
except Exception:
    pass
~~~

这通常很危险。

问题是：

- \`Exception\` 太宽，会吞掉你没预料到的 bug。
- \`pass\` 没有恢复策略，只是把失败藏起来。
- 程序之后可能在更奇怪的状态下继续运行。

更好的原则：

> 只捕获你知道如何处理的具体异常。

如果当前层不知道怎么处理，就让异常继续传播给更上层。
        `,
      },
      {
        title: 'Propagation：异常如何沿 call stack 传播',
        summary: '异常发生后，当前 frame 结束，异常回到 caller，直到遇到合适 handler。',
        markdown: m`
看这段代码：

~~~python
def f() -> None:
    g()
    print('f done')

def g() -> None:
    h()
    print('g done')

def h() -> None:
    raise ValueError

f()
~~~

执行过程：

1. \`f\` 调用 \`g\`。
2. \`g\` 调用 \`h\`。
3. \`h\` raise \`ValueError\`。
4. \`h\` 立刻结束，没有正常 return。
5. 异常回到 \`g\`；\`g\` 没有 \`except\`，所以 \`print('g done')\` 不执行。
6. 异常回到 \`f\`；\`f\` 没有 \`except\`，所以 \`print('f done')\` 不执行。
7. 程序终止，显示 traceback。

traceback 的顺序会告诉你异常经过哪些 frame。读 traceback 时，不要只看最后一行，也要看调用链。
        `,
      },
      {
        title: '多个 except：从具体到一般',
        summary: '多个 except 会按顺序匹配；更具体的异常应该放前面。',
        markdown: m`
一个 \`try\` 可以有多个 \`except\`：

~~~python
try:
    value = int(text)
    result = 100 / value
except ValueError:
    result = None
except ZeroDivisionError:
    result = float('inf')
~~~

如果 \`text == 'abc'\`，\`int(text)\` raise \`ValueError\`。

如果 \`text == '0'\`，转换成功，但除法 raise \`ZeroDivisionError\`。

多个 except 的匹配规则：

1. 从上到下检查。
2. 第一个 matching handler 执行。
3. 执行完后跳过剩下的 except。

如果你写：

~~~python
except Exception:
    ...
except ValueError:
    ...
~~~

\`ValueError\` 分支永远没有机会执行，因为 \`ValueError\` 也是 \`Exception\` 的一种。通常更具体的异常要写在更一般的异常前面。
        `,
      },
      {
        title: '为什么不要只返回特殊值',
        summary: '异常能把正常结果和失败路径分开，避免 client 忘记检查特殊值。',
        markdown: m`
失败时能不能返回 \`None\` 或 \`-1\`？

有时可以，但要小心。

例如：

~~~python
def find_index(items: list[str], target: str) -> int:
    """Return the index of target, or -1 if target is not present."""
~~~

这里 \`-1\` 是特殊值。client 必须记得检查：

~~~python
index = find_index(names, 'Mina')
if index != -1:
    print(names[index])
~~~

如果忘记检查，Python 的 \`names[-1]\` 反而是合法访问，会拿到最后一个元素，bug 很隐蔽。

异常的优势是：

- 失败路径不会被误当成正常值。
- caller 可以在合适层级处理。
- 正常代码不必层层传递特殊值。

设计时要问：失败是不是这个函数 contract 的正常一部分？如果是，返回 \`None\` 并写进 type annotation 可能合适。如果失败表示无法完成操作，exception 往往更清楚。
        `,
      },
      {
        title: 'else 和 finally',
        summary: 'else 表示没有异常时执行；finally 表示无论是否异常都执行。',
        markdown: m`
\`try/except\` 还可以配 \`else\` 和 \`finally\`。

~~~python
try:
    value = int(text)
except ValueError:
    print('not an integer')
else:
    print('converted:', value)
finally:
    print('done trying')
~~~

含义：

- \`except\`：发生匹配异常时执行。
- \`else\`：try block 没有异常时执行。
- \`finally\`：无论有没有异常都执行。

\`finally\` 常用于清理动作，例如关闭文件、释放资源、记录日志。

需要注意：\`finally\` 不是“处理异常”。如果异常没有被 \`except\` 捕获，\`finally\` 执行完后，异常仍然会继续传播。

所以不要把 \`finally\` 当成万能补救。它保证清理，不保证恢复。
        `,
      },
      {
        title: 'Exception 设计原则',
        summary: '异常设计要写进 docstring，并让错误类型表达真正的问题。',
        markdown: m`
写带异常的函数或方法时，docstring 要说明异常路径：

~~~python
def dequeue(self) -> Any:
    """Remove and return the front item.

    Raise an EmptyQueueError if this queue is empty.
    """
~~~

好的异常设计通常满足：

- 异常类型具体，能表达问题。
- docstring 写清楚什么时候 raise。
- caller 可以选择捕获，也可以让它传播。
- 不用异常隐藏程序员错误。

常见坏味道：

~~~python
except Exception:
    return None
~~~

这会把各种错误混成一个 \`None\`，让 debug 变难。

更好的写法是：

~~~python
try:
    item = queue.dequeue()
except EmptyQueueError:
    item = None
~~~

只处理你真正预期的失败情况。

这一章的主线是：正常路径用 return 表达，异常路径用 raise/except 表达。两条路径都属于函数 contract。
        `,
      },
    ],
  },
  12: {
    topicKey: 'running-time',
    name: '12 - Running Time：Big-O、Omega 与 Theta',
    description:
      'CSC148 中文 Markdown 笔记：runtime analysis、input size、Big-O、Omega、Theta、worst/best case 与常见数据结构成本。',
    tags: ['CSC148', 'running time', 'Big-O', 'Omega', 'Theta'],
    imageSource: 'csc148-12-recursive-sorting.png',
    imageAlt: '运行时间分析关注输入规模变大时，操作数量如何增长。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/abstract-data-types/efficiency.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/linked-lists/linked_list_efficiency.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/binary-search-trees/bst_efficiency.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursive-sorting/recursive_sorting.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursive-sorting/recursive_sorting_efficiency.html',
    ],
    customSections: [
      {
        title: 'Running Time 关心增长，不是秒表数字',
        summary: '运行时间分析关注输入规模变大时，步骤数量如何增长。',
        markdown: m`
运行时间不是问“我的电脑上跑了几秒”。秒表结果会受机器、系统负载、实现细节影响。

![运行时间分析关注输入规模变大时，操作数量如何增长。](/generated-notebooks/queue-csc148-12-recursive-sorting/csc148-12-recursive-sorting.png)

在 CSC148 里，我们更关心：

> 输入规模变大时，算法需要的基本工作量怎样增长？

例如：

~~~python
def contains(items: list[int], target: int) -> bool:
    for item in items:
        if item == target:
            return True
    return False
~~~

如果目标不在 list 中，函数要检查所有元素。输入长度是 $n$，检查次数大约是 $n$。

所以我们说 worst-case running time 是 linear，也就是 $O(n)$。

这里的 $n$ 必须说清楚。它通常是输入 list 的长度、tree 的节点数、字符串长度，或者某个数据结构的 size。
        `,
      },
      {
        title: 'Input Size：先定义 n',
        summary: '复杂度分析前，先说明 n 表示什么，否则答案没有意义。',
        markdown: m`
分析运行时间第一步不是看循环，而是定义输入规模。

例子：

~~~python
def print_grid(rows: int, cols: int) -> None:
    for r in range(rows):
        for c in range(cols):
            print(r, c)
~~~

这里有两个规模：

- $r$ 表示 rows。
- $c$ 表示 cols。

运行时间是 $O(r c)$，不应该随便写成 $O(n^2)$，除非你额外说明 rows 和 cols 都大约是 $n$。

再看 linked list：

~~~python
curr = self._first
while curr is not None:
    curr = curr.next
~~~

这里 $n$ 是从 \`_first\` 出发能走到的节点数。

BST search：

~~~python
if item < self._root:
    return item in self._left
else:
    return item in self._right
~~~

这里运行时间更自然地先用 $h$ 表示 tree height，再讨论 $h$ 和节点数 $n$ 的关系。
        `,
      },
      {
        title: 'Big-O：上界',
        summary: 'Big-O 表示增长速度不超过某个阶，常用于 worst-case upper bound。',
        markdown: m`
**Big-O** 是上界。

直观说：

> $T(n) \\in O(g(n))$ 表示当 $n$ 很大时，$T(n)$ 的增长不会比 $g(n)$ 快太多。

在 CSC148 里，你可以先把它理解成“最多这个量级”。

例子：

~~~python
for item in items:
    print(item)
~~~

如果 \`len(items) == n\`，循环运行 $n$ 次，所以是 $O(n)$。

常数会被忽略：

- $5n$ 是 $O(n)$。
- $100n + 30$ 是 $O(n)$。
- $3n^2 + 10n + 5$ 是 $O(n^2)$。

低阶项也会被忽略，因为当 $n$ 很大时，最高阶项主导增长。

常见阶：

| 记号 | 名字 | 输入翻倍时的直觉 |
| --- | --- | --- |
| $O(1)$ | constant | 大致不变 |
| $O(\\log n)$ | logarithmic | 只多一点 |
| $O(n)$ | linear | 大约翻倍 |
| $O(n^2)$ | quadratic | 大约四倍 |
| $O(2^n)$ | exponential | 增长非常快 |
        `,
      },
      {
        title: 'Omega：下界',
        summary: 'Omega 表示至少需要某个量级的工作，是 lower bound。',
        markdown: m`
**Omega**，写作 $\\Omega$，表示下界。

直观说：

> $T(n) \\in \\Omega(g(n))$ 表示当 $n$ 很大时，$T(n)$ 至少按 $g(n)$ 这个量级增长。

如果 Big-O 是“不会更坏超过这里”，Omega 就是“不会更好低于这里”。

例子：打印 list 所有元素。

~~~python
def print_all(items: list[int]) -> None:
    for item in items:
        print(item)
~~~

这个函数必须打印每个元素，所以至少要做 $n$ 次输出。它是 $\\Omega(n)$。

同时它也不会做超过线性量级的工作，所以它是 $O(n)$。

注意：Omega 不是 best-case 的同义词。它是数学上的 lower bound。课程里如果说 best-case，需要明确是某个输入类别下的运行时间；如果说 $\\Omega$，是在描述增长下界。
        `,
      },
      {
        title: 'Theta：紧确界',
        summary: 'Theta 表示上界和下界同阶，也就是增长量级被夹住了。',
        markdown: m`
**Theta**，写作 $\\Theta$，表示 tight bound。

直观说：

> $T(n) \\in \\Theta(g(n))$ 表示 $T(n)$ 的增长和 $g(n)$ 同一个量级。

也就是：

- $T(n) \\in O(g(n))$
- 且 $T(n) \\in \\Omega(g(n))$

例子：

~~~python
def total(items: list[int]) -> int:
    result = 0
    for item in items:
        result += item
    return result
~~~

如果 \`len(items) == n\`：

- 循环一定运行 $n$ 次，所以是 $\\Omega(n)$。
- 循环只运行 $n$ 次，没有嵌套额外增长，所以是 $O(n)$。
- 因此它是 $\\Theta(n)$。

一句话区分：

| 记号 | 中文直觉 |
| --- | --- |
| $O(g(n))$ | 最多这个量级 |
| $\\Omega(g(n))$ | 至少这个量级 |
| $\\Theta(g(n))$ | 正好这个量级 |
        `,
      },
      {
        title: 'Worst-case、Best-case 和 Average-case',
        summary: '同一段代码在不同输入下可能有不同运行时间，必须说明分析哪一种情况。',
        markdown: m`
看搜索 list：

~~~python
def contains(items: list[int], target: int) -> bool:
    for item in items:
        if item == target:
            return True
    return False
~~~

如果 target 是第一个元素：

- 只检查一次。
- best-case 是 $\\Theta(1)$。

如果 target 不存在：

- 检查所有 $n$ 个元素。
- worst-case 是 $\\Theta(n)$。

如果 target 随机出现在 list 中，average-case 通常仍然是 $\\Theta(n)$，因为平均大约要看一半元素，而 $n/2$ 和 $n$ 同阶。

所以写答案时不要只写“这是 $O(n)$”。更好的表达是：

> worst-case running time is $\\Theta(n)$, where $n$ is the length of \`items\`.

这句话同时说明了 case、bound 和 input size。
        `,
      },
      {
        title: '从代码结构读复杂度',
        summary: '循环层数只是线索，真正要数的是随 n 增长的操作次数。',
        markdown: m`
单层循环通常是 linear：

~~~python
for i in range(n):
    print(i)
~~~

运行 $n$ 次，所以是 $\\Theta(n)$。

固定次数内层循环仍然是 linear：

~~~python
for i in range(n):
    for j in range(10):
        print(i, j)
~~~

总次数是 $10n$，所以是 $\\Theta(n)$，不是 $\\Theta(n^2)$。

两个都随 $n$ 增长的嵌套循环：

~~~python
for i in range(n):
    for j in range(n):
        print(i, j)
~~~

总次数是 $n^2$，所以是 $\\Theta(n^2)$。

三角形循环：

~~~python
for i in range(n):
    for j in range(i):
        print(i, j)
~~~

总次数是：

$$0 + 1 + 2 + \\cdots + (n - 1) = \\frac{n(n - 1)}{2}$$

所以是 $\\Theta(n^2)$。

不要靠“看起来嵌套”判断。要写出次数表达式。
        `,
      },
      {
        title: '数据结构操作成本',
        summary: '同一行代码在不同数据结构里成本不同，复杂度分析要知道底层操作。',
        markdown: m`
运行时间分析不能只看代码行数，还要知道每个操作的成本。

Python list：

| 操作 | 常见成本 |
| --- | --- |
| \`lst[i]\` | $O(1)$ |
| \`append\` 到末尾 | 通常 $O(1)$ |
| \`pop()\` 末尾删除 | $O(1)$ |
| \`insert(0, item)\` | $O(n)$ |
| \`pop(0)\` | $O(n)$ |

Linked list：

| 操作 | 常见成本 |
| --- | --- |
| 访问第 i 个位置 | $O(n)$ |
| 从 head 遍历 | $O(n)$ |
| 已有节点引用时 relink | $O(1)$ |

BST：

| 情况 | search / insert |
| --- | --- |
| balanced | $O(\\log n)$ |
| worst-case chain | $O(n)$ |

所以“同样是 Stack”，如果用 list 末尾当 top，\`push/pop\` 通常是 $O(1)$；如果用 list 开头当 top，操作可能是 $O(n)$。

ADT 行为一样，不代表 implementation efficiency 一样。
        `,
      },
      {
        title: '递归算法的运行时间',
        summary: '递归复杂度要看子问题数量、子问题规模，以及每层额外工作。',
        markdown: m`
递归运行时间可以先用三个问题分析：

1. 每次调用产生几个递归调用？
2. 每个子问题规模变成多大？
3. 当前层除了递归调用，还做多少额外工作？

线性递归：

~~~python
def factorial(n: int) -> int:
    if n == 0:
        return 1
    return n * factorial(n - 1)
~~~

每次只有一个子调用，规模减 1，所以调用层数是 $n$，总时间 $\\Theta(n)$。

branching recursion：

~~~python
def fib(n: int) -> int:
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)
~~~

每层可能产生两个子调用，而且有大量重复计算。运行时间会比线性大很多。

merge sort：

- 每层总共 merge $n$ 个元素。
- 每次规模约减半。
- 层数是 $\\log n$。
- 总时间是 $\\Theta(n \\log n)$。

递归复杂度不是看函数体短不短，而是看调用树有多大。
        `,
      },
      {
        title: 'Sorting 的增长率对比',
        summary: 'merge sort 稳定在 n log n；quicksort 通常快，但 worst-case 可能退化。',
        markdown: m`
Merge sort 的主线：

1. split 成两半。
2. 递归排序两半。
3. merge 两个 sorted lists。

运行时间：

$$\\Theta(n \\log n)$$

因为每层总工作是 $n$，层数是 $\\log n$。

Quicksort 的主线：

1. 选择 pivot。
2. partition 成 smaller、equal、larger。
3. 递归排序 smaller 和 larger。
4. 拼接结果。

如果 partition 很平衡，quicksort 通常是：

$$\\Theta(n \\log n)$$

如果 pivot 每次都很差，partition 极度不平衡，worst-case 可能变成：

$$\\Theta(n^2)$$

所以分析排序时要说清楚：

- 算法是哪一个？
- 分析 average-case 还是 worst-case？
- partition 或 merge 每层做了多少工作？
        `,
      },
      {
        title: '写复杂度答案的格式',
        summary: '一个完整答案要说明 case、变量含义、界的类型和理由。',
        markdown: m`
好的复杂度答案不应该只有一个符号。

推荐格式：

> The worst-case running time is $\\Theta(n)$, where $n$ is the length of \`items\`, because the loop may inspect every element once.

拆开看：

- worst-case：说明情况。
- $\\Theta(n)$：说明 tight bound。
- $n$ is the length of \`items\`：说明输入规模。
- because：给理由。

如果只能证明上界，就写 Big-O：

> The running time is $O(n^2)$.

如果想强调至少要看所有元素，就写 Omega：

> Any algorithm that prints all $n$ items is $\\Omega(n)$, because each item must be output at least once.

如果上下界同阶，就写 Theta：

> This function is $\\Theta(n)$ because it is both $O(n)$ and $\\Omega(n)$.

最后记住：Big-O、Omega、Theta 是关于增长的语言。它们不是程序速度的装饰符，而是你和别人精确讨论算法成本的共同词汇。
        `,
      },
    ],
  },
};
