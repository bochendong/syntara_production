import { m } from './markdown.mjs';

export const listsAndRecursion = {
  '07': {
    topicKey: 'linked-lists',
    name: '07 - Linked Lists：节点、链接与变异',
    description:
      'CSC148 中文 Markdown 笔记：linked list nodes、head、next、traversal、mutation 与运行时间。',
    tags: ['CSC148', 'linked list', 'node', 'mutation'],
    imageSource: 'csc148-08-linked-lists.png',
    imageAlt: '链表是一串节点卡片，每个节点保存值和到下一个节点的引用。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/linked-lists/linked_list_intro.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/linked-lists/linked_list_traversal.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/linked-lists/linked_list_mutation.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/linked-lists/linked_list_efficiency.html',
    ],
    customSections: [
      {
        title: '为什么需要 Linked List',
        summary: '链表用引用连接节点，和 Python list 的连续存储模型完全不同。',
        markdown: m`
Python \`list\` 很适合按 index 访问元素：

~~~python
items[0]
items[10]
items[i]
~~~

但它的代价是：元素引用通常连续存放。要在开头插入或删除时，后面的许多元素都可能需要移动。

**Linked List** 采用另一种想法：

> 不要求元素连续存放；每个节点自己保存“下一个节点在哪里”。

![链表是一串节点卡片，每个节点保存值和到下一个节点的引用。](/generated-notebooks/queue-csc148-07-exceptions-runtime/csc148-08-linked-lists.png)

一个链表不是靠 index 组织起来的，而是靠一串引用组织起来的：

~~~text
head -> nodeA -> nodeB -> nodeC -> None
~~~

这会改变你读代码的方式：

- Python list 的问题常常是“第 i 个位置在哪里”。
- Linked list 的问题常常是“我现在手里有哪个节点的引用”。
- 修改 linked list 通常不是移动数据，而是修改 \`next\` 引用。

这一章的核心模型很朴素：

> 节点里存数据，节点之间用引用连接。
        `,
      },
      {
        title: 'Node：链表的最小单位',
        summary: '每个节点保存 item 和 next；next 要么指向下一个节点，要么是 None。',
        markdown: m`
链表通常从一个内部节点类开始：

~~~python
from typing import Any


class _Node:
    """A node in a linked list.

    Instance Attributes:
    - item: The data stored in this node.
    - next: The next node in the list, or None if there is no next node.
    """
    item: Any
    next: _Node | None

    def __init__(self, item: Any) -> None:
        """Initialize a new node storing item."""
        self.item = item
        self.next = None
~~~

\`_Node\` 前面的下划线表示：这是实现细节，不是 client 应该直接使用的 public class。

一个三节点链表可以这样手动搭出来：

~~~python
first = _Node('A')
second = _Node('B')
third = _Node('C')

first.next = second
second.next = third
~~~

内存图应该读成：

~~~text
first -> ['A' | next] -> ['B' | next] -> ['C' | None]
~~~

注意这里的 \`next\` 存的是引用，不是把整个下一个节点“嵌进来”。这和第一章的 memory model 是同一套思想：变量和 attributes 保存对象 id，id 对应的对象存在对象区。
        `,
      },
      {
        title: 'LinkedList class：只暴露链表操作',
        summary: 'LinkedList 对外提供方法，对内只保存 head 这个入口引用。',
        markdown: m`
client 不应该直接拿 \`_Node\` 拼链表。更好的设计是提供一个 \`LinkedList\` class。

~~~python
class LinkedList:
    """A linked list implementation of the List ADT.

    Private Instance Attributes:
    - _first: The first node in this linked list, or None if this list is empty.
    """
    _first: _Node | None

    def __init__(self) -> None:
        """Initialize an empty linked list."""
        self._first = None
~~~

这里 \`_first\` 是链表入口，也常叫 head。

空链表：

~~~text
_first -> None
~~~

非空链表：

~~~text
_first -> nodeA -> nodeB -> nodeC -> None
~~~

这个设计和 ADT 章节连在一起：

- client 看到的是 \`LinkedList\` 的 public methods。
- implementer 管理 \`_first\` 和 \`_Node.next\`。
- client 不应该依赖 \`_first\`、\`_Node\`、\`next\` 这些 private representation。

链表的 RI 通常至少包括：

- 从 \`_first\` 出发，沿 \`next\` 最终会到达 \`None\`。
- 每个 \`next\` 要么是 \`_Node\`，要么是 \`None\`。
- 链表不应该形成环，除非这个 class 明确设计成 cyclic structure。
        `,
      },
      {
        title: 'Traversal：沿 next 一步步走',
        summary: '链表没有随机访问；遍历时用 curr 移动，保留 head 不动。',
        markdown: m`
链表最常见的代码模板是 traversal。

例如求长度：

~~~python
def __len__(self) -> int:
    """Return the number of items in this linked list."""
    curr = self._first
    count = 0

    while curr is not None:
        count += 1
        curr = curr.next

    return count
~~~

关键变量是 \`curr\`。

追踪时这样想：

1. \`curr\` 一开始指向第一个节点。
2. 当前节点处理完后，执行 \`curr = curr.next\`。
3. \`curr\` 指向下一个节点。
4. 如果 \`curr is None\`，说明已经走过最后一个节点。

为什么不用 \`self._first = self._first.next\`？

因为 \`self._first\` 是链表入口。遍历时改掉入口，就可能让前面的节点从链表中消失。遍历应该移动临时变量 \`curr\`，不是移动 head。

查找某个 item 也是同一个模板：

~~~python
def __contains__(self, item: Any) -> bool:
    """Return whether item is in this linked list."""
    curr = self._first

    while curr is not None:
        if curr.item == item:
            return True
        curr = curr.next

    return False
~~~

这两个例子都说明：linked list 的基本动作不是 indexing，而是沿引用走。
        `,
      },
      {
        title: 'Index-based access：为什么是 O(n)',
        summary: '访问第 i 个节点必须从 head 走 i 步，不能像 Python list 一样直接跳过去。',
        markdown: m`
如果要实现 \`lst[i]\` 这样的操作，链表必须从头开始数。

~~~python
def get_at(self, index: int) -> Any:
    """Return the item at position index.

    Preconditions:
    - index >= 0
    - index < len(self)
    """
    curr = self._first
    curr_index = 0

    while curr_index < index:
        curr = curr.next
        curr_index += 1

    return curr.item
~~~

这里即使你想访问第 500 个节点，也必须经过前 499 个节点。

所以：

| 操作 | Python list | linked list |
| --- | --- | --- |
| 访问 \`i\` 号位置 | $O(1)$ | $O(n)$ |
| 从 head 开始遍历所有元素 | $O(n)$ | $O(n)$ |

这就是数据结构取舍：

- Python list 牺牲开头插入/删除，换来快速 index access。
- Linked list 牺牲快速 index access，换来局部 relink 的灵活性。

注意这里的 $n$ 是链表长度。分析 linked list 时，输入规模经常不是“代码里有几个变量”，而是“从 head 能走到多少个节点”。
        `,
      },
      {
        title: 'Insertion：插入不是移动元素，而是改链接',
        summary: '链表插入的关键是先保住旧链，再让前一个节点指向新节点。',
        markdown: m`
在链表开头插入最简单：

~~~python
def prepend(self, item: Any) -> None:
    """Add item to the front of this linked list."""
    new_node = _Node(item)
    new_node.next = self._first
    self._first = new_node
~~~

顺序不能随便换。

正确顺序：

~~~text
new_node.next -> old first
_first -> new_node
~~~

如果先写 \`self._first = new_node\`，旧的链表入口就丢了，后面再想接回去会很麻烦。

插入到中间时，需要找到插入位置前一个节点：

~~~python
def insert_after(prev: _Node, item: Any) -> None:
    """Insert item after prev."""
    new_node = _Node(item)
    new_node.next = prev.next
    prev.next = new_node
~~~

画图时看三件事：

1. \`prev\` 原来指向谁。
2. \`new_node.next\` 先接到旧的后继节点。
3. \`prev.next\` 再改成新节点。

链表插入的本质是 relink。节点对象没有被平移，后面的节点也没有被整体搬家。
        `,
      },
      {
        title: 'Deletion：删除节点就是让链绕过它',
        summary: '删除中间节点需要 previous；删除 head 是一个单独入口更新。',
        markdown: m`
删除链表节点时，不是把对象“擦掉”。你做的是让链表入口不再能走到它。

删除 head：

~~~python
def remove_first(self) -> None:
    """Remove the first item from this linked list.

    Preconditions:
    - self._first is not None
    """
    self._first = self._first.next
~~~

删除中间节点：

~~~python
prev.next = curr.next
~~~

这里：

- \`curr\` 是要删除的节点。
- \`prev\` 是 \`curr\` 前面的节点。
- 改完后，从 \`prev\` 会直接走到 \`curr.next\`。

为什么必须有 \`prev\`？

因为单向链表的节点只知道“下一个是谁”，不知道“上一个是谁”。如果你手里只有 \`curr\`，就不能直接修改前一个节点的 \`next\`。

所以很多删除算法会同时维护两个变量：

~~~python
prev = None
curr = self._first

while curr is not None and curr.item != item:
    prev = curr
    curr = curr.next
~~~

找到后还要分两种情况：

- \`prev is None\`：删除的是 head。
- \`prev is not None\`：删除的是中间或末尾节点。
        `,
      },
      {
        title: 'Linked List 的运行时间取舍',
        summary: '链表的优势不是所有操作都快，而是在已知节点位置时 relink 很快。',
        markdown: m`
Linked list 和 Python list 的差别可以整理成这张表：

| 操作 | Python list | linked list |
| --- | --- | --- |
| 访问 index \`i\` | $O(1)$ | $O(n)$ |
| 搜索某个值 | $O(n)$ | $O(n)$ |
| 在开头插入 | $O(n)$ | $O(1)$ |
| 在开头删除 | $O(n)$ | $O(1)$ |
| 已经有前一个节点时插入/删除 | 通常需要移动元素 | $O(1)$ |

这张表不要机械背，要理解原因：

- Python list 依赖连续位置，所以 index access 快。
- Linked list 依赖节点引用，所以从头走到第 i 个位置慢。
- 但 linked list 一旦拿到相关节点，改 \`next\` 引用很快。

所以 linked list 不是“更高级的 list”。它适合另一类问题：你经常在局部插入/删除，并且可以自然地拿到附近节点。

后面学 trees、BST 时会继续用同一个思想：对象之间用引用连接，结构本身不再是线性的连续数组。
        `,
      },
    ],
  },
  '08': {
    topicKey: 'recursion',
    name: '08 - Recursion：递归结构、调用栈与分支',
    description:
      'CSC148 中文 Markdown 笔记：base case、recursive case、nested lists、partial tracing、call stack 与 branching recursion。',
    tags: ['CSC148', 'recursion', 'call stack', 'nested list'],
    imageSource: 'csc148-09-recursion-basics.png',
    imageAlt: '递归像嵌套任务盒：每层处理更小的同类问题，直到 base case。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/recursion_motivation.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/nested_lists.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/partial_tracing.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/writing_recursive_functions_a.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/writing_recursive_functions_b.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/recursion_failures.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/full_tracing.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/branching_recursion.html',
    ],
    customSections: [
      {
        title: '递归到底在解决什么问题',
        summary: '递归适合把一个问题拆成同类型的小问题，而不是为了少写循环。',
        markdown: m`
递归不是“函数调用自己”这么简单。真正重要的是：

> 当前问题可以拆成一个或多个更小的同类问题。

![递归像嵌套任务盒：每层处理更小的同类问题，直到 base case。](/generated-notebooks/queue-csc148-08-linked-lists/csc148-09-recursion-basics.png)

最简单的例子是列表求和：

~~~python
def sum_list(nums: list[int]) -> int:
    """Return the sum of nums."""
    if nums == []:
        return 0
    else:
        return nums[0] + sum_list(nums[1:])
~~~

这里的拆分是：

- 整个列表的和
- 等于第一个元素
- 加上剩下列表的和

\`sum_list(nums[1:])\` 仍然是“对一个 list[int] 求和”，只是输入更短。

递归函数必须回答两个问题：

1. **base case**：什么时候可以直接回答？
2. **recursive case**：怎样把问题变成更小的同类问题？

如果这两个问题不清楚，递归代码通常会变成靠感觉写。
        `,
      },
      {
        title: 'Base Case 和 Recursive Case',
        summary: 'base case 让递归停下；recursive case 负责向更小的问题前进。',
        markdown: m`
递归函数的结构通常长这样：

~~~python
def f(problem):
    if problem is small enough:
        return direct_answer
    else:
        smaller_answer = f(smaller_problem)
        return combine_current_layer_with(smaller_answer)
~~~

以 factorial 为例：

~~~python
def factorial(n: int) -> int:
    """Return n!.

    Preconditions:
    - n >= 0
    """
    if n == 0:
        return 1
    else:
        return n * factorial(n - 1)
~~~

这里：

- base case：\`n == 0\`
- recursive case：\`n * factorial(n - 1)\`
- progress measure：\`n\` 每次减少 1

如果缺少 progress，递归不会停：

~~~python
def bad_factorial(n: int) -> int:
    if n == 0:
        return 1
    else:
        return n * bad_factorial(n)
~~~

这段代码的问题不是语法，而是 \`n\` 没有变小。每一层都把同一个问题丢给下一层。
        `,
      },
      {
        title: 'Nested List：递归数据结构',
        summary: 'nested list 的元素本身可能还是 nested list，所以天然适合递归。',
        markdown: m`
递归最自然的场景是递归数据结构。

例如 nested list：

~~~python
NestedIntList = int | list['NestedIntList']
~~~

它的定义是递归的：

- 一个 nested int list 可以是一个 \`int\`。
- 也可以是一个 list，里面每个元素又是 nested int list。

例子：

~~~python
3
[1, 2, 3]
[1, [2, 3], [], [4, [5]]]
~~~

统计里面有多少个 int：

~~~python
def count_ints(obj: int | list) -> int:
    """Return the number of integers in obj."""
    if isinstance(obj, int):
        return 1
    else:
        total = 0
        for sublist in obj:
            total += count_ints(sublist)
        return total
~~~

重点是：循环不是递归的对立面。这里外层 list 需要循环遍历每个元素，而每个元素可能需要递归处理。

对 \`[1, [2, 3], []]\`：

- \`1\` 贡献 1。
- \`[2, 3]\` 递归后贡献 2。
- \`[]\` 递归后贡献 0。
- 总数是 3。
        `,
      },
      {
        title: 'isinstance 在递归中的作用',
        summary: 'nested list 递归需要在运行时区分 int base case 和 list recursive case。',
        markdown: m`
在 nested list 代码里，\`isinstance\` 不是可有可无的语法点。它正好对应递归定义的两种情况。

Nested int list 的定义是：

- 如果对象是 \`int\`，它本身就是一个最小 nested list。
- 如果对象是 \`list\`，它里面的每个元素又是 nested list。

所以代码里的分支应该贴着这个定义写：

~~~python
def sum_nested(obj: int | list) -> int:
    """Return the sum of all integers in obj."""
    if isinstance(obj, int):
        return obj
    else:
        total = 0
        for sublist in obj:
            total += sum_nested(sublist)
        return total
~~~

这里 \`isinstance(obj, int)\` 负责识别 base case。只要它是 \`int\`，就不应该继续循环，因为 \`int\` 里面没有子元素。

如果 \`obj\` 不是 \`int\`，根据 type contract \`obj: int | list\`，它就应该是 \`list\`。这时进入 recursive case，遍历每个 sub-nested-list。

常见错误是直接写：

~~~python
for sublist in obj:
    total += sum_nested(sublist)
~~~

如果 \`obj\` 是 \`5\`，这段代码会尝试遍历一个 integer，直接报错。也就是说，它没有处理递归结构中最小的那种对象。

还要注意：\`type(obj) == list\` 通常不如 \`isinstance(obj, list)\` 灵活。后面遇到继承时，\`isinstance\` 会把 subclass 也算作对应 superclass 的 instance。

在递归题里可以把 \`isinstance\` 当作一句问题：

> 当前这一层是 base case，还是 recursive case？
        `,
      },
      {
        title: 'Partial Tracing：不要展开整棵调用树',
        summary: '用递归假设读代码，比手动展开每一层更稳定。',
        markdown: m`
递归追踪有两种方式。

第一种是 full tracing：把每一次调用都画出来。它适合小输入，但很快变得很长。

第二种是 partial tracing：只追踪当前层，并假设递归调用能正确处理更小输入。

看这个函数：

~~~python
def nested_sum(obj: int | list) -> int:
    """Return the sum of all integers in obj."""
    if isinstance(obj, int):
        return obj
    else:
        total = 0
        for sublist in obj:
            total += nested_sum(sublist)
        return total
~~~

如果输入是：

~~~python
[10, [20, 30], [40]]
~~~

partial tracing 可以这样写：

1. 当前对象是 list，不是 int。
2. 对每个元素调用 \`nested_sum\`。
3. 根据递归假设：
   - \`nested_sum(10)\` 返回 10。
   - \`nested_sum([20, 30])\` 返回 50。
   - \`nested_sum([40])\` 返回 40。
4. 当前层把它们加起来，返回 100。

这不是偷懒，而是递归设计的核心：相信更小问题已经被同一个函数正确解决，然后专注当前层如何组合答案。
        `,
      },
      {
        title: '递归设计配方',
        summary: '先识别结构，再写 base case，最后用递归假设完成当前层。',
        markdown: m`
写递归函数时，可以按这个顺序来：

1. 确定输入的递归结构。
2. 写出最小情况，也就是 base case。
3. 写出怎样得到更小的同类输入。
4. 假设递归调用已经正确。
5. 写当前层如何组合结果。

例子：判断 nested list 里是否包含某个值。

~~~python
def nested_contains(obj: int | list, target: int) -> bool:
    """Return whether target appears in obj."""
    if isinstance(obj, int):
        return obj == target
    else:
        for sublist in obj:
            if nested_contains(sublist, target):
                return True
        return False
~~~

这里的 base case 是 \`obj\` 是 int。recursive case 是 \`obj\` 是 list，于是对每个元素递归。

注意短路逻辑：只要某个子结构里找到了 target，就可以直接返回 \`True\`。如果所有子结构都没有，才返回 \`False\`。

递归函数不一定都要加总。有些递归是在找、有些是在判断、有些是在构造新结构。关键是你要说清楚递归调用的返回值代表什么。
        `,
      },
      {
        title: 'Call Stack：每次调用都有自己的 frame',
        summary: '递归不是同一组变量反复改；每次调用都会创建新的局部 frame。',
        markdown: m`
递归难追踪，是因为同一个函数会同时有多层未完成的调用。

~~~python
def factorial(n: int) -> int:
    if n == 0:
        return 1
    else:
        return n * factorial(n - 1)

factorial(3)
~~~

到达 base case 前，call stack 里大致是：

~~~text
factorial(0)
factorial(1)
factorial(2)
factorial(3)
main
~~~

每一层都有自己的 \`n\`：

- \`factorial(3)\` 的 \`n\` 是 3。
- \`factorial(2)\` 的 \`n\` 是 2。
- \`factorial(1)\` 的 \`n\` 是 1。
- \`factorial(0)\` 的 \`n\` 是 0。

当 \`factorial(0)\` 返回 1 后，调用栈开始 unwind：

~~~text
factorial(1) returns 1 * 1 = 1
factorial(2) returns 2 * 1 = 2
factorial(3) returns 3 * 2 = 6
~~~

所以递归 trace 必须写两段：调用向下走，以及返回向上合并。
        `,
      },
      {
        title: 'Branching Recursion',
        summary: '一个调用产生多个递归调用时，trace 形状是树，不是一条线。',
        markdown: m`
有些递归每一层只产生一个递归调用，叫 linear recursion。

有些递归会产生多个递归调用，叫 branching recursion。

典型例子：

~~~python
def fib(n: int) -> int:
    """Return the nth Fibonacci number.

    Preconditions:
    - n >= 0
    """
    if n <= 1:
        return n
    else:
        return fib(n - 1) + fib(n - 2)
~~~

\`fib(4)\` 的调用关系像这样：

~~~text
fib(4)
├─ fib(3)
│  ├─ fib(2)
│  │  ├─ fib(1)
│  │  └─ fib(0)
│  └─ fib(1)
└─ fib(2)
   ├─ fib(1)
   └─ fib(0)
~~~

这里 \`fib(2)\` 被重复计算了。这就是 branching recursion 的重要运行时间风险：代码很短，但调用数量可能增长很快。

遇到 branching recursion，不要把 trace 挤成一条竖线。它的自然形状就是树。
        `,
      },
      {
        title: '递归常见错误',
        summary: '递归错误通常来自 base case 不对、输入没有变小、或者子结果组合错。',
        markdown: m`
递归 bug 通常不是随机的。常见有四类。

### 1. base case 不完整

~~~python
def first(nums: list[int]) -> int:
    return nums[0]
~~~

如果空列表是可能输入，就必须处理；如果空列表不允许，就要写 precondition。

### 2. 输入没有变小

~~~python
return sum_list(nums)
~~~

这会把同一个问题交给下一层，永远到不了 base case。

### 3. recursive case 没有连接到 base case

例如每次递归虽然变化了，但可能跳不过某些状态，或者在某些分支里不变小。

### 4. 组合子结果时含义错了

~~~python
def count_ints(obj: int | list) -> int:
    if isinstance(obj, int):
        return obj
~~~

如果函数目标是“数 int 个数”，base case 应该返回 1，不是返回这个 int 的值。

调试递归时，先别急着 print 很多层。先问：

- base case 是否覆盖了最小输入？
- 每次递归调用的输入是否更小？
- 递归调用返回值的含义和函数 docstring 是否一致？
        `,
      },
    ],
  },
};
