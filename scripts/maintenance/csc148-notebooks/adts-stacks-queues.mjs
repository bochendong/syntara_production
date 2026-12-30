import { m } from './markdown.mjs';

export const adtsStacksQueues = [
  {
    order: '06',
    topicKey: 'adts-stacks-queues',
    id: 'queue-csc148-06-adts-stacks-queues',
    name: '06 - 抽象数据类型：Stack、Queue 与接口',
    description:
      'CSC148 中文 Markdown 笔记：ADT、interface、implementation、Stack、Queue 与 client reasoning。',
    tags: ['CSC148', 'ADT', 'stack', 'queue'],
    imageSource: 'csc148-06-adts.png',
    imageAlt: 'ADT 像一份接口契约：用户看到行为，具体实现藏在后面。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/abstract-data-types/introduction.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/abstract-data-types/stacks_and_queues.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/abstract-data-types/exceptions.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/abstract-data-types/efficiency.html',
    ],
    customSections: [
      {
        title: '什么是 Abstract Data Type',
        summary: 'ADT 用“数据是什么、能做什么”定义类型，而不是先谈怎么存。',
        markdown: m`
这一章开始，重点从“怎样写一个 class”转到“怎样设计一个可以被别人稳定使用的数据类型”。

![ADT 像一份接口契约：用户看到行为，具体实现藏在后面。](/generated-notebooks/queue-csc148-06-adts-stacks-queues/csc148-06-adts.png)

**Abstract Data Type**，简称 **ADT**，可以先这样理解：

> ADT 是一组数据和操作的行为规格。它告诉 client 可以做什么，不要求 client 知道内部怎么做。

比如一个成绩册可以支持这些操作：

- 新增一名学生的成绩。
- 查询某个学生某次作业的成绩。
- 修改某个成绩。
- 删除一条记录。

这些操作描述的是成绩册这个“类型”的行为。至于底层用什么存，都还不是重点。你可以用 list of lists：

~~~python
grades = [['Sadia', 78, 82],
          ['Yuan', 75, 64],
          ['Elise', 80, 71]]
items = ['A1', 'midterm']
~~~

也可以用 dictionary of dictionaries：

~~~python
grades = {
    'A1': {'Sadia': 78, 'Yuan': 75, 'Elise': 80},
    'midterm': {'Sadia': 82, 'Yuan': 64, 'Elise': 71},
}
~~~

这两种存法都可能实现同一个“成绩册”抽象。ADT 的核心句子是：

> 先说清楚外部行为，再决定内部表示。

这和前面学过的 class design recipe 是连在一起的。public methods 是别人能依赖的承诺，private attributes 是实现者可以调整的内部细节。
        `,
      },
      {
        title: 'Interface vs Implementation',
        summary: 'interface 是 client 能依赖的边界，implementation 是 class 内部的实现选择。',
        markdown: m`
学习 ADT 时，最重要的分界线是：

| 角度 | 问的问题 | 例子 |
| --- | --- | --- |
| interface | 这个对象支持哪些 public operations？ | \`push\`、\`pop\`、\`is_empty\` |
| implementation | 这些 operations 内部怎么完成？ | 用 \`list\`、linked list、或别的数据结构 |

当你是 **client**，你只应该依赖 interface：

~~~python
if stack.is_empty():
    print('nothing to remove')
else:
    item = stack.pop()
~~~

当你是 **implementer**，你才需要关心内部表示：

~~~python
class Stack:
    _items: list

    def __init__(self) -> None:
        self._items = []
~~~

不要写这样的 client code：

~~~python
if stack._items == []:
    print('nothing to remove')
~~~

这段代码的问题不是“Python 不允许”。Python 确实允许你访问 \`_items\`。问题是它越过了抽象边界：如果以后 \`Stack\` 不再用 list 实现，所有偷看 \`_items\` 的 client code 都会坏。

所以 ADT 给我们的是一种合作方式：

- client 承诺只调用 public methods。
- implementer 承诺 public methods 的行为稳定。
- private representation 可以在不通知 client 的情况下改变。

这就是为什么 \`list\`、\`dict\` 不是 ADT 本身。它们是 Python 里已经选定内部实现的具体数据结构。ADT 是更抽象的行为规格。
        `,
      },
      {
        title: 'Stack ADT：LIFO 行为',
        summary: 'Stack 的核心规则是 last-in, first-out：最后加入的元素最先被移除。',
        markdown: m`
**Stack** 存一组 item，但它不允许 client 随便指定删除哪一个 item。Stack 只允许从“顶端”删除。

Stack 的核心行为叫 **LIFO**：

> Last-In, First-Out：最后进入的 item，最先出来。

把 Stack 想成一叠盘子：新盘子只能放到最上面，拿盘子也只能从最上面拿。

常见 Stack interface：

| operation | 行为 |
| --- | --- |
| \`is_empty()\` | 判断 stack 是否没有 item |
| \`push(item)\` | 把 \`item\` 加到 stack 顶端 |
| \`pop()\` | 删除并返回 stack 顶端的 item |

追踪例子：

~~~python
s = Stack()
s.push('A')
s.push('B')
s.push('C')
x = s.pop()
s.push('D')
y = s.pop()
~~~

一步一步看抽象状态：

| 代码 | stack 从底到顶 | 返回值 |
| --- | --- | --- |
| \`s = Stack()\` | \`[]\` | |
| \`s.push('A')\` | \`[A]\` | |
| \`s.push('B')\` | \`[A, B]\` | |
| \`s.push('C')\` | \`[A, B, C]\` | |
| \`x = s.pop()\` | \`[A, B]\` | \`x == 'C'\` |
| \`s.push('D')\` | \`[A, B, D]\` | |
| \`y = s.pop()\` | \`[A, B]\` | \`y == 'D'\` |

最后 \`x\` 是 \`'C'\`，\`y\` 是 \`'D'\`。不要按“加入顺序”猜，要按“谁现在在顶端”追踪。
        `,
      },
      {
        title: 'Stack 的接口设计',
        summary: '接口要写清楚操作、返回值、变异效果，以及空 stack 时的行为。',
        markdown: m`
一个好的 ADT interface 不只是列方法名。它还要说清楚每个方法的 contract。

下面是一个只写 interface 的 \`Stack\` class。方法体先不实现，重点看 docstring。

~~~python
from typing import Any


class Stack:
    """A last-in-first-out stack of items."""

    def __init__(self) -> None:
        """Initialize a new empty stack."""

    def is_empty(self) -> bool:
        """Return whether this stack contains no items."""

    def push(self, item: Any) -> None:
        """Add item to the top of this stack."""

    def pop(self) -> Any:
        """Remove and return the item at the top of this stack.

        Preconditions:
        - not self.is_empty()
        """
~~~

这里有四个设计点：

1. \`__init__\` 创建空 stack。
2. \`is_empty\` 不修改 stack，只回答状态。
3. \`push\` 会修改 stack，但没有返回值。
4. \`pop\` 既会修改 stack，又会返回被删除的 item。

\`pop\` 的 precondition 很关键：如果 stack 是空的，\`pop\` 没有正常答案。因为没有“顶端 item”可以返回。

在追踪 \`pop\` 时，要同时写出两个变化：

- 返回了哪个 item。
- stack 本身少了哪个 item。

例如：

~~~python
s.push('A')
s.push('B')
item = s.pop()
~~~

执行后：

- \`item == 'B'\`
- \`s\` 里还剩 \`'A'\`

很多错误答案只写返回值，忘了 \`pop\` 是 mutating method。
        `,
      },
      {
        title: '用 list 实现 Stack',
        summary: '同一个 Stack interface 可以由 list 实现；这里选择 list 的末尾作为栈顶。',
        markdown: m`
现在从 implementer 的角度看：如果用 Python \`list\` 实现 \`Stack\`，需要先做一个内部表示选择。

我们选择：

> \`self._items\` 的末尾表示 stack 顶端。

代码可以这样写：

~~~python
from typing import Any


class Stack:
    """A last-in-first-out stack of items.

    Private Instance Attributes:
    - _items: The items stored in this stack.
              The end of the list represents the top of the stack.
    """
    _items: list

    def __init__(self) -> None:
        """Initialize a new empty stack."""
        self._items = []

    def is_empty(self) -> bool:
        """Return whether this stack contains no items."""
        return self._items == []

    def push(self, item: Any) -> None:
        """Add item to the top of this stack."""
        self._items.append(item)

    def pop(self) -> Any:
        """Remove and return the item at the top of this stack.

        Preconditions:
        - not self.is_empty()
        """
        return self._items.pop()
~~~

注意：\`_items\` 是 private instance attribute。它只是这个版本的实现方式，不是 Stack ADT 的一部分。

我们也可以选择 list 的开头作为栈顶：

~~~python
def push(self, item: Any) -> None:
    self._items.insert(0, item)

def pop(self) -> Any:
    return self._items.pop(0)
~~~

这个版本仍然可以满足 Stack 的 LIFO 行为。也就是说，ADT 层面它是对的。但它的效率会差很多，这一点后面会回到。

先把层次分清：

- interface 问：\`push\` 后谁在顶端，\`pop\` 返回谁？
- implementation 问：顶端到底存在 list 的哪一端？
- efficiency 问：这个选择快不快？
        `,
      },
      {
        title: 'Queue ADT：FIFO 行为',
        summary: 'Queue 的核心规则是 first-in, first-out：最早加入的元素最先被移除。',
        markdown: m`
**Queue** 和 Stack 一样，也是一组 item，加进去、拿出来。但 Queue 的删除顺序不同。

Queue 的核心行为叫 **FIFO**：

> First-In, First-Out：最早进入的 item，最先出来。

常见 Queue interface：

| operation | 行为 |
| --- | --- |
| \`is_empty()\` | 判断 queue 是否没有 item |
| \`enqueue(item)\` | 把 \`item\` 加到 queue 末尾 |
| \`dequeue()\` | 删除并返回 queue 最前面的 item |

追踪例子：

~~~python
q = Queue()
q.enqueue('A')
q.enqueue('B')
q.enqueue('C')
x = q.dequeue()
q.enqueue('D')
y = q.dequeue()
~~~

一步一步看抽象状态：

| 代码 | queue 从前到后 | 返回值 |
| --- | --- | --- |
| \`q = Queue()\` | \`[]\` | |
| \`q.enqueue('A')\` | \`[A]\` | |
| \`q.enqueue('B')\` | \`[A, B]\` | |
| \`q.enqueue('C')\` | \`[A, B, C]\` | |
| \`x = q.dequeue()\` | \`[B, C]\` | \`x == 'A'\` |
| \`q.enqueue('D')\` | \`[B, C, D]\` | |
| \`y = q.dequeue()\` | \`[C, D]\` | \`y == 'B'\` |

最后 \`x\` 是 \`'A'\`，\`y\` 是 \`'B'\`。

Stack 和 Queue 最容易混的地方是：它们都支持“加入”和“删除”，但删除规则完全不同。
        `,
      },
      {
        title: 'Queue 的接口设计',
        summary: 'Queue 的接口要强调队首和队尾，并说明 dequeue 对空 queue 的要求。',
        markdown: m`
Queue 的 interface 和 Stack 很像，但方法名会提醒你不同的抽象图像。

~~~python
from typing import Any


class Queue:
    """A first-in-first-out queue of items."""

    def __init__(self) -> None:
        """Initialize a new empty queue."""

    def is_empty(self) -> bool:
        """Return whether this queue contains no items."""

    def enqueue(self, item: Any) -> None:
        """Add item to the back of this queue."""

    def dequeue(self) -> Any:
        """Remove and return the item at the front of this queue.

        Preconditions:
        - not self.is_empty()
        """
~~~

这里的关键词是 **front** 和 **back**：

- \`enqueue\` 加到 back。
- \`dequeue\` 从 front 删除。

如果用 list 实现 Queue，有两种常见选择：

| 表示选择 | enqueue | dequeue |
| --- | --- | --- |
| list 开头是 front | \`append(item)\` | \`pop(0)\` |
| list 末尾是 front | \`insert(0, item)\` | \`pop()\` |

这两种都可以实现 FIFO。差别是效率：一个操作会在 list 开头插入或删除，可能需要移动很多元素。

所以 Queue 是一个非常好的提醒：

> 行为正确只是第一步；实现选择还会影响运行时间。

但不管实现怎么选，client code 都应该长这样：

~~~python
if not q.is_empty():
    next_item = q.dequeue()
~~~

client 不应该知道 front 在 \`_items[0]\` 还是 \`_items[-1]\`。
        `,
      },
      {
        title: 'Stack 和 Queue 的共同抽象',
        summary: '两者都隐藏内部存储，只让 client 通过固定操作改变抽象状态。',
        markdown: m`
Stack 和 Queue 看起来只是顺序不同，但它们共同训练的是同一种抽象能力。

它们都有三类操作：

| 操作类型 | Stack | Queue |
| --- | --- | --- |
| 判断是否为空 | \`is_empty()\` | \`is_empty()\` |
| 加入 item | \`push(item)\` | \`enqueue(item)\` |
| 删除并返回 item | \`pop()\` | \`dequeue()\` |

它们的不同点只在删除规则：

- Stack 删除最近加入的 item。
- Queue 删除最早加入的 item。

看一段 client code：

~~~python
def process_all(container) -> list:
    """Remove every item from container and return the removal order."""
    removed = []
    while not container.is_empty():
        removed.append(container.remove())
    return removed
~~~

如果我们想让 Stack、Queue、PriorityQueue 都被同一段代码处理，可以设计一个更一般的接口：\`is_empty\`、\`add\`、\`remove\`。

不同 ADT 可以共享操作名字，但给出不同的 remove 语义：

- Stack 的 \`remove\`：删除 newest item。
- Queue 的 \`remove\`：删除 oldest item。
- PriorityQueue 的 \`remove\`：删除 priority 最高的 item。

这就是 ADT 的价值：client 可以围绕一组稳定操作写程序，而实现者可以在类内部决定“下一项”到底意味着什么。

以后你看到一个问题时，可以先问：

> 我需要按什么顺序拿出 item？

如果答案是“最近的先处理”，常常是 Stack。如果答案是“先来的先处理”，常常是 Queue。
        `,
      },
      {
        title: '空 Stack / 空 Queue：Precondition 还是 Exception',
        summary: '空结构上的 remove 操作没有正常返回值，接口必须说清楚怎么处理。',
        markdown: m`
\`pop\` 和 \`dequeue\` 都有一个共同问题：如果结构是空的，应该发生什么？

有两种常见设计。

第一种：把“非空”写成 precondition。

~~~python
def pop(self) -> Any:
    """Remove and return the item at the top of this stack.

    Preconditions:
    - not self.is_empty()
    """
~~~

这种设计的意思是：client 有责任在调用前保证 stack 非空。

~~~python
if not s.is_empty():
    item = s.pop()
~~~

如果 client 违反 precondition，method 不需要保证正常行为。

第二种：让 method 在空结构上 raise 一个 exception。

~~~python
def pop(self) -> Any:
    """Remove and return the item at the top of this stack.

    Raise an EmptyStackError if this stack is empty.
    """
~~~

这种设计的意思是：\`pop\` 自己会检查空结构，并用明确的异常报告失败。

两种设计都可以，但不要含糊。最糟糕的是不写清楚，让 client 不知道空结构时会返回 \`None\`、raise error，还是做别的事。

在 CSC148 里，ADT 的异常行为也是 interface 的一部分。也就是说，client 可以依赖的不只是“正常情况下返回什么”，还包括“失败时如何失败”。
        `,
      },
      {
        title: '自定义 Exception 作为接口的一部分',
        summary: '自定义异常能让错误信息更具体，也让 client 精准处理失败情况。',
        markdown: m`
如果所有错误都只用 \`ValueError\` 或 \`IndexError\`，client 很难判断到底哪里出问题。

对 Stack，可以定义一个更具体的异常：

~~~python
class EmptyStackError(Exception):
    """Exception raised when calling pop on an empty stack."""
~~~

然后在 \`pop\` 里使用：

~~~python
class Stack:
    _items: list

    def pop(self) -> Any:
        """Remove and return the item at the top of this stack.

        Raise an EmptyStackError if this stack is empty.
        """
        if self.is_empty():
            raise EmptyStackError
        else:
            return self._items.pop()
~~~

client 可以选择处理这个异常：

~~~python
try:
    item = s.pop()
except EmptyStackError:
    item = None
~~~

也可以在函数里把异常转化成自己的返回规格：

~~~python
def second_from_top(s: Stack) -> Any | None:
    """Return the second item from the top of s.

    Return None if s has fewer than two items.
    Do not change s.
    """
    try:
        top = s.pop()
    except EmptyStackError:
        return None

    try:
        second = s.pop()
    except EmptyStackError:
        s.push(top)
        return None

    s.push(second)
    s.push(top)
    return second
~~~

这段代码有两个细节值得看：

- 如果 stack 原本只有一个 item，函数会把 \`top\` 放回去，保证“不改变 s”。
- 返回类型写成 \`Any | None\`，因为失败情况会返回 \`None\`。

异常不是和 contract 分开的东西。异常就是 contract 的一部分。
        `,
      },
      {
        title: 'Implementation 会影响效率',
        summary: '同一个 ADT 行为可以有多个正确实现，但运行时间可能完全不同。',
        markdown: m`
ADT 把 interface 和 implementation 分开，不代表 implementation 不重要。

看两个 Stack 实现。

版本 A：list 末尾是栈顶。

~~~python
def push(self, item: Any) -> None:
    self._items.append(item)

def pop(self) -> Any:
    return self._items.pop()
~~~

版本 B：list 开头是栈顶。

~~~python
def push(self, item: Any) -> None:
    self._items.insert(0, item)

def pop(self) -> Any:
    return self._items.pop(0)
~~~

这两个版本在 Stack 行为上都正确，都会满足 LIFO。但版本 A 通常快很多。

原因来自 Python list 的内存模型：

- list 的元素引用连续存放。
- 访问 \`lst[i]\` 很快，因为可以直接算位置。
- 在 list 末尾添加或删除通常很快。
- 在 list 开头插入或删除通常很慢，因为后面的元素都要移动。

用 Big-O 粗略描述：

| 操作 | list 末尾 | list 开头 |
| --- | --- | --- |
| 添加 | 通常 $O(1)$ | $O(n)$ |
| 删除 | $O(1)$ | $O(n)$ |

所以我们会说：用 list 末尾表示 stack top，是更好的 implementation choice。

Queue 也会遇到类似问题。如果用普通 list，一端插入另一端删除，总有一个操作可能需要移动很多元素。之后学习 linked list 时，会看到另一种更适合实现 Queue 的底层结构。

这里要把三句话分开：

- 这个实现是否符合 ADT 行为？这是 correctness。
- 这个实现是否隐藏了 private representation？这是 design。
- 这个实现随着数据变大会不会变慢？这是 efficiency。
        `,
      },
      {
        title: 'ADT 思维总结',
        summary: '用 ADT 思考，就是先建立行为契约，再让实现服务于契约。',
        markdown: m`
这一章真正想训练的不是背 Stack 和 Queue 的方法名，而是一种读程序和设计程序的方式。

看到一个数据类型时，先问 interface：

- 它存的是什么抽象数据？
- client 可以调用哪些 public methods？
- 每个 method 是否 mutates the object？
- 每个 method 的返回值是什么？
- 边界情况是 precondition，还是会 raise exception？

然后再问 implementation：

- private attributes 是什么？
- representation invariant 是什么？
- public methods 是否维护这个 RI？
- client 有没有偷看 private attributes？

最后再问 efficiency：

- 常用操作会不会随着 item 数量增长而变慢？
- 当前底层结构适不适合这个 ADT？
- 有没有更好的实现可以不改变 client code？

把 Stack 和 Queue 放在一起记：

| ADT | 加入 | 删除 | 顺序 |
| --- | --- | --- | --- |
| Stack | \`push\` 到 top | \`pop\` from top | LIFO |
| Queue | \`enqueue\` 到 back | \`dequeue\` from front | FIFO |

一个成熟的 ADT 设计应该让 client 有这样的体验：

> 我知道怎么用它，也知道它承诺什么；至于里面怎么存，我不需要知道。

这就是抽象的作用。它不是把细节变没，而是把细节放到正确的位置：client 看到行为，implementer 管理表示。
        `,
      },
    ],
  },
];
