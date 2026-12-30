import { m } from './markdown.mjs';

export const objectsAndInheritance = [
  {
    order: '04',
    topicKey: 'oop-basics',
    id: 'queue-csc148-04-oop-basics',
    name: '04 - 面向对象：类、实例与表示不变量',
    description:
      'CSC148 中文 Markdown 笔记：class、instance、attribute、method、constructor、representation invariant。',
    tags: ['CSC148', 'OOP', 'class', 'object'],
    imageSource: 'csc148-04-oop-basics.png',
    imageAlt: '类像蓝图，实例像根据蓝图做出的对象卡片。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/object-oriented-programming/oop_intro.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/object-oriented-programming/representation_invariants.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/object-oriented-programming/class_design_recipe.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/object-oriented-programming/class_design.html',
    ],
    customSections: [
      {
        title: '为什么要有 class',
        summary: '从一组总是一起出现的数据开始，理解 class 是为了组织状态和行为。',
        markdown: m`
面向对象不是“把代码写得高级一点”，而是解决一个很朴素的问题：有些数据总是一起出现，而且围绕这些数据有一组固定操作。

假设我们要表示一条 tweet。最直接的做法可能是 list：

~~~python
tweet = ['david', 'Hello CSC148!', 0]
~~~

这能跑，但问题马上出现：

- \`tweet[0]\` 到底是 user id 还是内容？
- \`tweet[2]\` 能不能是负数？
- 谁负责保证内容不超过长度限制？
- 如果以后还要记录发布时间，所有使用 \`tweet[1]\`、\`tweet[2]\` 的代码会不会一起坏掉？

用 dict 稍微好一点：

~~~python
tweet = {
    'userid': 'david',
    'content': 'Hello CSC148!',
    'likes': 0,
}
~~~

但 dict 仍然只是“散装数据”。任何地方都可以随便写：

~~~python
tweet['likes'] = -100
tweet['content'] = ''
~~~

class 的作用，就是把这些散装数据变成一个有边界的对象：对象保存自己的状态，也提供修改状态的方法。更重要的是，一个设计良好的 class 会说明：什么状态是合法的，什么状态不应该出现。

![类、实例与对象状态示意图](/generated-notebooks/queue-csc148-04-oop-basics/csc148-04-oop-basics.png)

这一章的主线是 **Representation Invariant**，简称 RI。你可以先把它理解成一句话：

> RI 是一个对象内部状态必须一直满足的规则。

没有 RI，class 只是把变量包起来；有了 RI，class 才开始像一个真正的抽象。
        `,
      },
      {
        title: 'Class 和 Instance',
        summary: 'class 是类型定义，instance 是运行时真实存在的对象。',
        markdown: m`
class 和 instance 的区别必须先分清。

- **class**：定义一种对象应该有哪些 attributes、能调用哪些 methods。
- **instance**：根据 class 创建出来的具体对象，运行时真实存在。

例如：

~~~python
class Tweet:
    """A tweet by one user."""


t1 = Tweet()
t2 = Tweet()
~~~

\`Tweet\` 是 class；\`t1\` 和 \`t2\` 是两个不同的 instance。

这件事和 Python 记忆模型完全一致：

- 变量 \`t1\` 保存一个对象 id。
- 变量 \`t2\` 保存另一个对象 id。
- 两个对象都属于 \`Tweet\` 这个 class。
- 但两个对象内部保存的 attribute values 可以不同。

所以不要说“class 里存了这条 tweet 的内容”。更准确的说法是：

> class 定义每个 Tweet 对象应该怎样被创建和使用；每个 instance 才保存自己的具体内容。

这也是后面 RI 的基础。RI 不是约束 class 这个蓝图，而是约束每一个 instance 的内部状态。
        `,
      },
      {
        title: '`__init__`、`self` 和对象创建',
        summary: '用对象创建过程解释 self：self 是当前正在初始化或调用方法的那个对象。',
        markdown: m`
创建对象时，Python 会做两件关键的事：

1. 先创建一个新的 instance 对象。
2. 调用 \`__init__\`，并把这个新对象作为 \`self\` 传进去。

看一个完整版本：

~~~python
class Tweet:
    """A tweet by one user."""

    userid: str
    content: str
    likes: int

    def __init__(self, userid: str, content: str) -> None:
        """Initialize this tweet."""
        self.userid = userid
        self.content = content
        self.likes = 0


t1 = Tweet('david', 'Hello CSC148!')
~~~

执行 \`Tweet('david', 'Hello CSC148!')\` 时，可以按这个顺序追踪：

1. Python 创建一个新的 \`Tweet\` object，假设它的 id 是 \`idA\`。
2. Python 调用 \`Tweet.__init__(idA, 'david', 'Hello CSC148!')\`。
3. 在 \`__init__\` 的 stack frame 里，\`self\` 指向 \`idA\`。
4. \`self.userid = 'david'\` 给 \`idA\` 这个对象加上 \`userid\`。
5. \`self.content = 'Hello CSC148!'\` 给同一个对象加上 \`content\`。
6. \`self.likes = 0\` 给同一个对象加上 \`likes\`。
7. \`__init__\` 结束后，变量 \`t1\` 指向 \`idA\`。

这里最重要的一句是：

> \`self\` 不是特殊对象；它只是当前方法调用中，指向“这个对象”的参数名。

所以 \`self.content\` 的意思不是“class 里的 content”，而是“当前这个 instance 的 content attribute”。
        `,
      },
      {
        title: 'Instance Attributes：对象的内部表示',
        summary: 'attributes 不是随便塞进去的变量，而是一个对象的 representation。',
        markdown: m`
一个对象内部用哪些 attributes 保存状态，叫做它的 **representation**。例如 \`Tweet\` 可以用三个 attributes 表示：

~~~python
class Tweet:
    """A tweet by one user.

    Instance Attributes:
      - userid: the id of the user who wrote this tweet
      - content: the text of this tweet
      - likes: the number of likes this tweet has received
    """

    userid: str
    content: str
    likes: int
~~~

这段文档不是装饰。它告诉你每个 \`Tweet\` instance 内部应该有哪些状态，以及这些状态分别代表什么。

但是只列 attributes 还不够。比如：

~~~python
t = Tweet('david', 'Hello!')
t.likes = -3
~~~

\`likes\` 仍然是 \`int\`，但这个对象已经不合理了。再比如：

~~~python
t.content = 'x' * 10000
~~~

\`content\` 仍然是 \`str\`，但如果我们规定 tweet 内容最多 280 个字符，这个对象也不合理。

因此，一个 class 的设计不能只写“有哪些 attributes”。它还必须写清楚：

> 这些 attributes 满足什么条件时，这个对象才算处于合法状态？

这个问题就是 RI 要回答的问题。
        `,
      },
      {
        title: 'Representation Invariant：对象合法状态的定义',
        summary: 'RI 是所有 instance attributes 必须一直满足的条件。',
        markdown: m`
**Representation Invariant** 是写在 class docstring 里的规则，用来描述每个 instance 的 attributes 必须满足什么条件。

对 \`Tweet\`，我们可以这样写：

~~~python
class Tweet:
    """A tweet by one user.

    Instance Attributes:
      - userid: the id of the user who wrote this tweet
      - content: the text of this tweet
      - likes: the number of likes this tweet has received

    Representation Invariants:
      - self.userid != ''
      - 0 < len(self.content) <= 280
      - self.likes >= 0
    """

    userid: str
    content: str
    likes: int
~~~

这三条 RI 分别排除了三种坏状态：

| RI | 排除的坏状态 |
| --- | --- |
| \`self.userid != ''\` | 不知道是谁发的 tweet |
| \`0 < len(self.content) <= 280\` | 内容为空或太长 |
| \`self.likes >= 0\` | 点赞数为负数 |

RI 的重点不是为了让 docstring 好看，而是为了让后面的代码可以放心推理。

例如，如果我们知道 \`self.likes >= 0\` 一直成立，那么写 \`unlike\` 时就不会允许它把 likes 减到负数。如果我们知道 \`self.content\` 永远非空，那么展示 tweet 时就不用处理空内容的特殊情况。

可以把 RI 当成 class 的“内部法律”：

- 对外：告诉 client code 不要把对象弄坏。
- 对内：提醒 class 的每个 method 修改状态后必须恢复合法状态。
- 对测试：告诉我们哪些状态必须被覆盖。
        `,
      },
      {
        title: 'RI 和 Type Annotation 的关系',
        summary: 'type annotation 是 RI 的一部分，但 RI 还要表达更具体的语义约束。',
        markdown: m`
type annotation 和 RI 很容易混在一起。它们都在描述对象状态，但层次不同。

看这三个 attribute annotations：

~~~python
userid: str
content: str
likes: int
~~~

它们表达的是类型约束：

- \`userid\` 必须是 \`str\`。
- \`content\` 必须是 \`str\`。
- \`likes\` 必须是 \`int\`。

但它们没有表达这些约束：

- \`userid\` 不能是空字符串。
- \`content\` 不能为空，也不能超过 280 个字符。
- \`likes\` 不能是负数。

所以 RI 需要补上 type annotation 表达不了的规则：

~~~python
Representation Invariants:
  - self.userid != ''
  - 0 < len(self.content) <= 280
  - self.likes >= 0
~~~

更一般地说：

| 约束 | 例子 | 解决什么问题 |
| --- | --- | --- |
| Type annotation | \`likes: int\` | 这个 attribute 是什么类型 |
| RI | \`self.likes >= 0\` | 这个 attribute 的合法取值范围 |
| RI | \`self.start <= self.end\` | 多个 attributes 之间的关系 |

第三种尤其重要。很多 RI 不是约束单个 attribute，而是约束 attributes 之间必须保持一致。

例如：

~~~python
class TimeInterval:
    """A time interval.

    Instance Attributes:
      - start: the starting time
      - end: the ending time

    Representation Invariants:
      - self.start <= self.end
    """

    start: int
    end: int
~~~

\`start: int\` 和 \`end: int\` 都成立时，仍然可能出现 \`start > end\` 的坏对象。RI 负责把这种语义错误排除掉。
        `,
      },
      {
        title: '谁负责维护 RI',
        summary: '__init__ 和每个修改状态的方法，都必须让对象保持合法。',
        markdown: m`
RI 一旦写下，就不是“建议”，而是 class 必须维护的承诺。

有两个地方最关键：

1. \`__init__\` 结束时，新对象必须满足 RI。
2. 每个会修改 attributes 的 public method 结束时，对象必须重新满足 RI。

先看 \`__init__\`：

~~~python
class Tweet:
    """A tweet by one user.

    Representation Invariants:
      - self.userid != ''
      - 0 < len(self.content) <= 280
      - self.likes >= 0
    """

    userid: str
    content: str
    likes: int

    def __init__(self, userid: str, content: str) -> None:
        """Initialize this tweet.

        Preconditions:
          - userid != ''
          - 0 < len(content) <= 280
        """
        self.userid = userid
        self.content = content
        self.likes = 0
~~~

这里 \`__init__\` 依赖 preconditions 来保证前两条 RI；它自己把 \`likes\` 设成 \`0\`，保证第三条 RI。

再看一个 mutating method：

~~~python
def like(self, n: int) -> None:
    """Add n likes to this tweet.

    Preconditions:
      - n >= 0
    """
    self.likes += n
~~~

如果调用前 \`self.likes >= 0\`，并且 \`n >= 0\`，那么执行后 \`self.likes >= 0\` 仍然成立。这个 method 维护了 RI。

但是下面这个 method 就有问题：

~~~python
def unlike(self, n: int) -> None:
    """Remove n likes from this tweet.

    Preconditions:
      - n >= 0
    """
    self.likes -= n
~~~

如果原来 \`self.likes == 3\`，调用 \`unlike(10)\` 后会变成 \`-7\`，RI 被破坏。

一种修法是拒绝会破坏 RI 的调用：

~~~python
def unlike(self, n: int) -> bool:
    """Remove n likes from this tweet and return whether it succeeded.

    Preconditions:
      - n >= 0
    """
    if n > self.likes:
        return False

    self.likes -= n
    return True
~~~

判断一个 mutating method 是否正确，不只是看它有没有完成操作，还要看它结束时对象是否仍然合法。
        `,
      },
      {
        title: '违反 RI 会发生什么',
        summary: '对象一旦进入坏状态，后续方法的含义会一起变得不可靠。',
        markdown: m`
RI 最容易被低估，因为坏状态有时不会立刻报错。

看这个对象：

~~~python
t = Tweet('david', 'Hello!')
t.likes = -100
~~~

Python 不会自动阻止这行赋值。可是从这个时刻开始，\`t\` 已经不是一个合法的 \`Tweet\` 对象了。

问题不只在这一行。坏状态会污染后面的所有推理：

~~~python
t.like(5)
print(t.likes)   # -95
~~~

\`like\` 方法本来是增加点赞数，但对象已经处在坏状态里，所以调用后仍然荒谬。

再看内容长度：

~~~python
t.content = ''
~~~

如果 display method 默认认为 \`content\` 非空，就可能写出这样的代码：

~~~python
def first_character(self) -> str:
    """Return the first character of this tweet."""
    return self.content[0]
~~~

这个方法只有在 RI 保持成立时才安全。如果外部代码直接把 \`content\` 改成空字符串，method 本身看起来没错，但调用时会崩。

所以 RI 的意义是把 class 的推理边界固定下来：

- class 内部的方法可以假设 RI 在方法开始时成立。
- 方法自己必须保证 RI 在方法结束时成立。
- client code 不应该绕过 public interface 去制造坏状态。

对象不是一堆可以随便改的字段。对象是一组被 RI 管住的状态。
        `,
      },
      {
        title: 'Public Interface 和 Private Representation',
        summary: '使用者应该依赖 public methods，而不是依赖对象内部怎么存。',
        markdown: m`
如果 client code 可以随便改 attributes，RI 很容易被破坏。所以 class 设计里要区分两件事：

- **public interface**：外部使用者应该怎么使用这个对象。
- **private representation**：对象内部具体怎么保存状态。

Python 没有强制 private，但约定用 leading underscore 表示“这是内部实现，不要直接依赖”：

~~~python
class Tweet:
    """A tweet by one user.

    Instance Attributes:
      - userid: the id of the user who wrote this tweet

    Private Instance Attributes:
      - _content: the text of this tweet
      - _likes: the number of likes this tweet has received

    Representation Invariants:
      - self.userid != ''
      - 0 < len(self._content) <= 280
      - self._likes >= 0
    """

    userid: str
    _content: str
    _likes: int
~~~

这不是说外部代码技术上完全访问不了 \`_likes\`。Python 仍然允许：

~~~python
t._likes = -100
~~~

但是这行代码违反了 class 的使用约定。正确做法是通过 public methods：

~~~python
t.like(3)
t.unlike(1)
~~~

为什么要这样麻烦？因为 public interface 可以保护 RI。比如 \`unlike\` 可以拒绝让 likes 变成负数。

还有一个更深的好处：内部表示可以改变，而外部用法不必改变。

例如第一版用 \`_likes: int\`：

~~~python
_likes: int
~~~

以后我们想记录每个点赞用户，可以改成：

~~~python
_liked_by: set[str]
~~~

只要 \`like\`、\`unlike\`、\`num_likes\` 这些 public methods 的行为不变，client code 就不用知道内部发生了什么变化。

这就是 information hiding：不是为了藏代码，而是为了让抽象稳定。
        `,
      },
      {
        title: 'Class Design Recipe：围绕 RI 设计类',
        summary: '先定义合法对象和 public interface，再写具体 method bodies。',
        markdown: m`
写 class 时，不要先冲进 \`__init__\`。更稳的顺序是：

1. 写一句话说明这个 class 表示什么。
2. 写出 client code 会怎样创建和使用对象。
3. 决定 public attributes 和 public methods。
4. 决定 private attributes。
5. 写出 Representation Invariants。
6. 实现 \`__init__\`，保证新对象满足 RI。
7. 实现 public methods，保证每个 method 结束后 RI 仍然成立。

以 \`Tweet\` 为例，先写目标：

~~~python
class Tweet:
    """A tweet by one user."""
~~~

再写想要的使用方式：

~~~python
t = Tweet('david', 'Hello CSC148!')
t.like(3)
print(t.num_likes())
~~~

这会逼你先设计 public interface：

- \`__init__(userid, content)\`
- \`like(n)\`
- \`unlike(n)\`
- \`num_likes()\`
- \`content()\` 或 \`edit_content(new_content)\`

然后才决定内部表示：

~~~python
userid: str
_content: str
_likes: int
~~~

最后写 RI：

~~~python
Representation Invariants:
  - self.userid != ''
  - 0 < len(self._content) <= 280
  - self._likes >= 0
~~~

这个顺序的好处是：你不是在“给代码补文档”，而是在实现之前先定义什么叫合法对象。

当 class 越来越复杂时，RI 会变得更重要。因为你不可能靠脑子记住所有 attribute 之间的关系；你需要把这些关系写成 class 的设计承诺。
        `,
      },
      {
        title: 'Composition：对象里包含对象',
        summary: '当一个对象保存另一个对象或一组对象时，RI 可以约束对象之间的关系。',
        markdown: m`
class 不只保存 \`int\`、\`str\`、\`list\`。一个对象也可以保存另一个对象。

例如：

~~~python
class User:
    """A user account.

    Instance Attributes:
      - userid: this user's id
      - tweets: tweets written by this user

    Representation Invariants:
      - self.userid != ''
      - all(tweet.userid == self.userid for tweet in self.tweets)
    """

    userid: str
    tweets: list[Tweet]
~~~

这里 \`User\` 和 \`Tweet\` 之间是 composition：\`User\` 对象里有一个 attribute 指向一组 \`Tweet\` 对象。

注意 RI 变复杂了。它不只是说 \`tweets\` 是 \`list[Tweet]\`，还说：

> 这个 user 的 tweets 里，每条 tweet 的 userid 都必须和这个 user 的 userid 一致。

这就是对象设计中很常见的关系型 RI。再看几个例子：

| class | attribute | 可能的 RI |
| --- | --- | --- |
| \`Playlist\` | \`songs: list[Song]\` | \`len(self.songs) == len(set(self.songs))\` |
| \`Course\` | \`students: dict[str, Student]\` | 所有 key 都等于对应 student 的 id |
| \`ShoppingCart\` | \`items: list[CartItem]\` | 每个 item 的 quantity 都大于 0 |

后面学 ADT、linked list、tree 时，你会不断看到这种模式：对象内部有对象，对象之间有关系，而 RI 负责把这些关系写清楚。

所以这一章最后要留下的不是“class 语法”，而是这个设计习惯：

> 先定义对象的合法状态，再实现改变状态的方法。
        `,
      },
    ],
    summary: '建立 class 和 instance 的区别，并学会用 representation invariant 管住对象状态。',
    goals: [
      '区分 class、instance、attribute 和 method。',
      '会追踪 `self` 指向哪个对象。',
      '理解 representation invariant 是对象内部状态的承诺。',
    ],
    coreSummary: '类定义对象能保存什么、能做什么；实例是运行时真实存在的对象。',
    coreIntro: 'OOP 的核心不是“把函数塞进类里”，而是把数据和操作绑定到一个稳定的抽象上。',
    vocabulary: [
      ['class', '对象的蓝图，定义初始化方式和方法。'],
      ['instance', '根据 class 创建出的具体对象。'],
      ['attribute', '对象内部保存的状态，例如 `self.name`。'],
      ['method', '定义在 class 里的函数，第一个参数通常是 `self`。'],
      ['representation invariant', '对象属性必须一直满足的条件。'],
    ],
    coreQuestions: [
      '`self` 现在指向哪个 instance？',
      '这个方法是在读属性，还是在修改属性？',
      '外部用户应该知道哪些 public method，不应该依赖哪些 private attribute？',
      '每个 public method 执行后，RI 是否仍然成立？',
    ],
    tracingRecipe: [
      '创建对象时，先建立一个 instance 对象。',
      '执行 `__init__`，把 `self` 绑定到这个新对象。',
      '方法调用 `obj.method(arg)` 等价于把 `obj` 作为 `self` 传入。',
      '每次改 attribute 后，检查 RI。',
    ],
    goodTrace: [
      '能画出对象和属性引用。',
      '能说明两个 instance 的属性是否共享对象。',
      '能指出哪些方法会改变对象状态。',
    ],
    examples: [
      {
        title: '追踪 `self`',
        prompt: '判断 `counter.value` 最后是多少。',
        code: `
class Counter:
    def __init__(self) -> None:
        self.value = 0

    def bump(self) -> None:
        self.value += 1

counter = Counter()
counter.bump()
counter.bump()
        `,
        trace: [
          '`Counter()` 创建一个新 instance。',
          '`__init__` 把 `value` 设成 `0`。',
          '两次 `bump` 都把同一个对象的 `value` 增加 1。',
        ],
        answer: '`counter.value == 2`。',
      },
      {
        title: '两个对象不是一个对象',
        prompt: '判断 `a` 和 `b` 是否互相影响。',
        code: `
a = Counter()
b = Counter()
a.bump()
        `,
        trace: [
          '`a` 和 `b` 是两个不同 instance。',
          '`a.bump()` 只修改 `a` 指向的对象。',
          '`b.value` 仍然是初始化后的值。',
        ],
        answer: '`a.value == 1`，`b.value == 0`。',
      },
      {
        title: 'RI 约束内部状态',
        prompt: '一个 `BankAccount` 的 balance 应该满足什么？',
        code: `
class BankAccount:
    \"\"\"Representation Invariant: self.balance >= 0\"\"\"
        `,
        trace: [
          '每个 public method 执行前后都应该保持 `balance >= 0`。',
          '如果 `withdraw` 可能让 balance 变负，就要拒绝或抛异常。',
          '测试要覆盖刚好取完、取太多、存款后再取。',
        ],
        answer: 'RI 是类内部状态的安全线。',
      },
    ],
    pitfalls: [
      {
        title: '把 class attribute 当 instance attribute',
        why: 'class attribute 被所有实例共享，容易造成意外别名。',
        fix: '可变状态通常在 `__init__` 里写成 `self.items = []`。',
      },
      {
        title: '直接依赖 private attribute',
        why: '外部代码如果依赖 `_items`，类的表示就被锁死。',
        fix: '通过 public method 交流，保留修改内部表示的空间。',
      },
      {
        title: '方法忘记维护 RI',
        why: '对象一旦进入坏状态，后续方法都会变难推理。',
        fix: '每个修改状态的方法都在结尾检查 RI。',
      },
    ],
    practice: [
      {
        title: '设计一个类',
        prompt: '为 `Playlist` 写出 attributes、RI 和 3 个 public methods。',
        code: '',
        check: 'RI 至少说明歌曲列表里元素类型，以及当前索引是否合法。',
      },
      {
        title: '追踪两个实例',
        prompt: '写一个小例子证明两个 `Counter()` 不共享 `value`。',
        code: '',
        check: '打印两个对象的 `value`，只修改其中一个。',
      },
    ],
    checklist: [
      '我能解释 `self`。',
      '我能区分类和实例。',
      '我能写一个 RI。',
      '我能判断一个方法是否修改对象状态。',
    ],
  },
  {
    order: '05',
    topicKey: 'inheritance-polymorphism',
    id: 'queue-csc148-05-inheritance-polymorphism',
    name: '05 - 继承、重写与多态',
    description:
      'CSC148 中文 Markdown 笔记：inheritance、method overriding、polymorphism、special methods 与 Liskov-style reasoning。',
    tags: ['CSC148', 'OOP', 'inheritance', 'polymorphism'],
    imageSource: 'csc148-05-inheritance.png',
    imageAlt: '继承像一张类的家谱：子类继承父类行为，也可以重写部分方法。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/inheritance/inheritance_methods.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/inheritance/inheritance_attributes.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/inheritance/inheritance_init.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/inheritance/inheritance_design.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/inheritance/python_special_methods.html',
    ],
    customSections: [
      {
        title: '继承解决什么问题',
        summary: '继承不是为了少写几行代码，而是为了表达一组类共享同一个 public interface。',
        markdown: m`
上一章我们把一个 class 看成“状态 + 行为 + RI”。这一章的问题是：如果有几种对象很像，但又不完全一样，应该怎么设计？

例如一个 payroll system 里可能有两类员工：

- \`SalariedEmployee\`：每月固定工资。
- \`HourlyEmployee\`：按小时工资和工作时长计算工资。

它们不完全一样，因为工资算法不同；但它们又确实共享很多东西：

- 每个员工都有 \`id_\` 和 \`name\`。
- 每个员工都应该能计算本月工资。
- client code 想处理“一组员工”，而不是在每个地方分别判断员工类型。

如果不用继承，你很容易写出这样的代码：

~~~python
def monthly_payroll(employees: list) -> float:
    total = 0.0
    for employee in employees:
        if employee.kind == 'salaried':
            total += employee.salary / 12
        elif employee.kind == 'hourly':
            total += employee.hourly_wage * employee.hours_per_month
    return total
~~~

这段代码的问题不是不能运行，而是扩展性很差。每加一种员工，\`monthly_payroll\` 都要改。

继承的目标是把共同的 public interface 放在 superclass 里，让每个 subclass 自己负责不同的实现：

~~~python
def monthly_payroll(employees: list[Employee]) -> float:
    total = 0.0
    for employee in employees:
        total += employee.get_monthly_payment()
    return total
~~~

这段代码只关心一件事：每个对象都支持 \`get_monthly_payment()\`。具体怎么算，由对象自己的 class 决定。

![继承与共享接口示意图](/generated-notebooks/queue-csc148-05-inheritance-polymorphism/csc148-05-inheritance.png)

所以这章的主线是：

> 继承用来定义共享接口；多态让 client code 只依赖接口，而不依赖具体 subclass。
        `,
      },
      {
        title: 'Superclass、Subclass 和 is-a 关系',
        summary: '子类不是“借用父类代码”，而是父类概念的一种具体版本。',
        markdown: m`
继承最基本的语法是：

~~~python
class Employee:
    """An employee of a company."""


class SalariedEmployee(Employee):
    """An employee with a fixed annual salary."""


class HourlyEmployee(Employee):
    """An employee paid by hourly wage."""
~~~

这里：

- \`Employee\` 是 **superclass** / **base class** / **parent class**。
- \`SalariedEmployee\` 和 \`HourlyEmployee\` 是 **subclass** / **derived class** / **child class**。
- \`SalariedEmployee(Employee)\` 表示：\`SalariedEmployee\` 是一种 \`Employee\`。

判断继承是否合适，先问一句：

> 每个 subclass object 是否都可以当作 superclass object 使用？

如果答案是 yes，继承可能合适。比如 salaried employee 确实是一种 employee。

如果答案只是“它们有重复代码”，那不一定该用继承。重复代码可以通过 helper function、composition 或重新设计接口来解决。

Python 里可以用 \`isinstance\` 看这种关系：

~~~python
fred = SalariedEmployee(99, 'Fred', 60000.0)

isinstance(fred, SalariedEmployee)  # True
isinstance(fred, Employee)          # True
~~~

第二个结果很重要：如果一个函数需要 \`Employee\`，那么 \`SalariedEmployee\` object 也可以传进去。这个能力是后面 polymorphism 的基础。
        `,
      },
      {
        title: 'Abstract Class：只定义共同接口',
        summary: '抽象父类可以规定 subclasses 必须实现哪些方法。',
        markdown: m`
有些 superclass 不应该直接创建对象。比如 \`Employee\` 只是“员工”这个共同概念；真正拿工资的对象应该是某种具体员工。

这种 class 可以设计成 **abstract class**。它定义共同接口，但把某些具体实现留给 subclass。

~~~python
class Employee:
    """An employee of a company.

    This is an abstract class. Only subclasses should be instantiated.
    """

    id_: int
    name: str

    def get_monthly_payment(self) -> float:
        """Return this employee's monthly payment."""
        raise NotImplementedError
~~~

\`get_monthly_payment\` 是一个 abstract method。它告诉所有 subclass：

> 如果你想成为一种 Employee，你就必须提供这个方法。

为什么不直接在 \`Employee\` 里写算法？因为 superclass 不知道具体员工怎么算工资。固定工资和按小时工资的算法不同。

但是 abstract method 仍然有价值。它把 shared public interface 写下来，让 client code 可以相信：

~~~python
def print_payment(employee: Employee) -> None:
    print(employee.get_monthly_payment())
~~~

这个函数不需要知道 \`employee\` 的具体 subclass。它只依赖 \`Employee\` 规定的接口。
        `,
      },
      {
        title: 'Override：子类提供自己的实现',
        summary: '子类写同名方法，会替换 superclass 版本。',
        markdown: m`
当 subclass 定义了和 superclass 同名的方法，就叫 **override**。

例如：

~~~python
class SalariedEmployee(Employee):
    """An employee with a fixed annual salary."""

    salary: float

    def get_monthly_payment(self) -> float:
        """Return this employee's monthly payment."""
        return self.salary / 12


class HourlyEmployee(Employee):
    """An employee paid by hourly wage."""

    hourly_wage: float
    hours_per_month: float

    def get_monthly_payment(self) -> float:
        """Return this employee's monthly payment."""
        return self.hourly_wage * self.hours_per_month
~~~

这两个 subclass 都实现了 \`get_monthly_payment\`，但算法不同。

调用时，Python 看的是对象的实际 class：

~~~python
fred: Employee = SalariedEmployee(99, 'Fred', 60000.0)
barney: Employee = HourlyEmployee(23, 'Barney', 25.0, 160.0)

fred.get_monthly_payment()     # SalariedEmployee version
barney.get_monthly_payment()   # HourlyEmployee version
~~~

变量 annotation 是 \`Employee\`，但对象实际类型不同，所以调用到的方法也不同。

override 时要守住一个原则：

> 子类可以改变实现，但不能破坏父类接口的承诺。

如果 \`Employee.get_monthly_payment()\` 承诺返回 \`float\`，subclass 版本也应该返回 \`float\`。如果 client code 按 \`Employee\` 的接口使用对象，subclass 不能偷偷换规则。
        `,
      },
      {
        title: 'Method Lookup：Python 如何找方法',
        summary: '方法查找从对象的实际 class 开始，而不是从变量标注开始。',
        markdown: m`
继承题最常见的追踪问题是：这一行到底调用了哪个方法？

规则很简单：

1. 从对象的实际 class 开始找。
2. 如果这个 class 里有同名方法，就用它。
3. 如果没有，就沿着继承链向 superclass 找。
4. 找到方法后，\`self\` 仍然绑定到原来的对象。

看这个例子：

~~~python
class Employee:
    def get_monthly_payment(self) -> float:
        raise NotImplementedError

    def annual_payment(self) -> float:
        return self.get_monthly_payment() * 12


class SalariedEmployee(Employee):
    salary: float

    def get_monthly_payment(self) -> float:
        return self.salary / 12
~~~

现在执行：

~~~python
fred: Employee = SalariedEmployee(99, 'Fred', 60000.0)
fred.annual_payment()
~~~

追踪顺序是：

1. \`fred\` 指向的对象实际是 \`SalariedEmployee\`。
2. Python 先在 \`SalariedEmployee\` 里找 \`annual_payment\`，找不到。
3. Python 到 \`Employee\` 里找，找到 \`Employee.annual_payment\`。
4. 执行 \`Employee.annual_payment\`，其中 \`self\` 仍然是 \`fred\` 指向的 \`SalariedEmployee\` object。
5. 方法体里调用 \`self.get_monthly_payment()\`。
6. 这次 lookup 又从 \`SalariedEmployee\` 开始，找到 \`SalariedEmployee.get_monthly_payment\`。

这就是为什么 superclass 里的方法可以调用 abstract method：真正运行时，\`self\` 可能是某个已经实现该方法的 subclass object。
        `,
      },
      {
        title: 'Polymorphism：同一段代码处理不同子类',
        summary: 'client code 只依赖 shared interface，不需要 if type 判断。',
        markdown: m`
**Polymorphism** 的意思是：同一段代码可以处理不同具体类型的对象，只要它们支持同一个 interface。

例如：

~~~python
def monthly_payroll(employees: list[Employee]) -> float:
    """Return the total monthly payment for all employees."""
    total = 0.0
    for employee in employees:
        total += employee.get_monthly_payment()
    return total
~~~

这个函数不关心每个 employee 到底是 \`SalariedEmployee\` 还是 \`HourlyEmployee\`。它只依赖 \`Employee\` 的 shared public interface：每个 employee 都有 \`get_monthly_payment()\`。

这比下面这种写法更稳：

~~~python
def monthly_payroll(employees: list[Employee]) -> float:
    total = 0.0
    for employee in employees:
        if isinstance(employee, SalariedEmployee):
            total += employee.salary / 12
        elif isinstance(employee, HourlyEmployee):
            total += employee.hourly_wage * employee.hours_per_month
    return total
~~~

第二种写法的问题：

- client code 知道太多 subclass 的内部 attributes。
- 每新增一种 employee，都要回来改这个函数。
- class 自己的方法失去意义，逻辑散落在外面。

多态写法的好处是：

> 把变化放在 subclass 里，把稳定的调用留给 client code。

这也是继承在这门课里的核心用法：定义一个 shared public interface，让不同 subclass 各自实现。
        `,
      },
      {
        title: '继承 attributes 和 initializer',
        summary: '子类继承方法，不会自动拥有父类 attributes；attributes 来自初始化过程。',
        markdown: m`
继承里最容易误会的一句话是：“子类继承父类 attributes。”

更准确地说：

> 子类继承方法；instance attributes 是运行 \`__init__\` 时被赋值出来的。

如果所有 employee 都有 \`id_\` 和 \`name\`，可以把共同初始化放在 superclass：

~~~python
class Employee:
    id_: int
    name: str

    def __init__(self, id_: int, name: str) -> None:
        """Initialize this employee."""
        self.id_ = id_
        self.name = name
~~~

如果 subclass 还需要额外 attribute，就 override \`__init__\`，并显式调用 superclass initializer：

~~~python
class SalariedEmployee(Employee):
    salary: float

    def __init__(self, id_: int, name: str, salary: float) -> None:
        """Initialize this salaried employee."""
        Employee.__init__(self, id_, name)
        self.salary = salary
~~~

\`Employee.__init__(self, id_, name)\` 这行非常关键。它不是创建一个新的 \`Employee\` 对象，而是把当前这个 \`SalariedEmployee\` object 传给 \`Employee.__init__\`，让它负责初始化共同 attributes。

如果漏掉这行：

~~~python
class SalariedEmployee(Employee):
    def __init__(self, id_: int, name: str, salary: float) -> None:
        self.salary = salary
~~~

那么新对象只有 \`salary\`，没有 \`id_\` 和 \`name\`。不是因为没有“继承 attributes”，而是因为没有运行那段给 attributes 赋值的代码。

记住：

- methods 存在 class 里，可以被 subclass 继承。
- attributes 存在 instance 里，必须由某段初始化代码创建。
        `,
      },
      {
        title: 'Tracing Initialization：初始化时 self 一直是谁',
        summary:
          '追踪 subclass 初始化，要看同一个对象如何依次获得 common attributes 和 subclass-specific attributes。',
        markdown: m`
初始化继承结构时，最容易混乱的是 \`self\`。

看这段代码：

~~~python
fred = SalariedEmployee(99, 'Fred', 60000.0)
~~~

假设新对象 id 是 \`idA\`，追踪过程如下：

1. Python 创建一个新的 \`SalariedEmployee\` object，id 是 \`idA\`。
2. Python 调用 \`SalariedEmployee.__init__(idA, 99, 'Fred', 60000.0)\`。
3. 在 \`SalariedEmployee.__init__\` 里，\`self\` 指向 \`idA\`。
4. 执行 \`Employee.__init__(self, id_, name)\`。
5. 这等价于调用 \`Employee.__init__(idA, 99, 'Fred')\`。
6. \`Employee.__init__\` 给同一个对象 \`idA\` 加上 \`id_\` 和 \`name\`。
7. 回到 \`SalariedEmployee.__init__\`，继续执行 \`self.salary = salary\`。
8. 同一个对象 \`idA\` 现在又有了 \`salary\`。
9. 最后变量 \`fred\` 指向 \`idA\`。

这里没有两个对象。没有“父类对象包着子类对象”。只有一个 \`SalariedEmployee\` object，只是初始化过程复用了 \`Employee.__init__\` 里的代码。

这个模型也解释了为什么 superclass method 能读到 subclass object 上的 attributes：方法执行时，\`self\` 是真实对象，不是方法所在 class 的一个拷贝。
        `,
      },
      {
        title: 'Inherited Method 的四种选择',
        summary: '子类继承一个方法后，可以直接使用、实现抽象方法、完全替换或扩展父类行为。',
        markdown: m`
当 subclass 从 superclass 继承一个方法时，有四种常见选择。

### 1. 直接使用

如果 superclass 里的实现已经适合 subclass，就不要 override。

~~~python
class Employee:
    def annual_payment(self) -> float:
        return self.get_monthly_payment() * 12
~~~

只要每个 subclass 正确实现 \`get_monthly_payment\`，就都可以直接继承 \`annual_payment\`。

### 2. 实现 abstract method

如果 superclass 里的方法只是：

~~~python
def get_monthly_payment(self) -> float:
    raise NotImplementedError
~~~

那么 concrete subclass 必须 override 它。

### 3. 完全替换

如果 superclass 有默认实现，但 subclass 需要完全不同的行为，可以 override 并替换。

~~~python
class SalariedEmployee(Employee):
    def get_monthly_payment(self) -> float:
        return self.salary / 12
~~~

### 4. 扩展父类行为

有时 subclass 想保留 superclass 的一部分逻辑，再加一点自己的工作。initializer 是最典型例子：

~~~python
class SalariedEmployee(Employee):
    def __init__(self, id_: int, name: str, salary: float) -> None:
        Employee.__init__(self, id_, name)
        self.salary = salary
~~~

这不是替换全部初始化逻辑，而是在共同初始化之后扩展 subclass-specific state。

选择哪一种，取决于 subclass 和 superclass 的关系。不要为了“看起来用了继承”而 override；每次 override 都应该有清楚理由。
        `,
      },
      {
        title: '继承设计：什么时候该用，什么时候不该用',
        summary: '继承适合共享 public interface；不适合只为复用几行代码。',
        markdown: m`
继承很强，但不应该乱用。一个简单判断是：

> subclass 是否真的可以在任何需要 superclass 的地方使用？

适合继承的情况：

- 多个 class 共享同一个 public interface。
- client code 希望用同一种方式处理它们。
- subclass 能遵守 superclass 的方法规格。
- superclass 改动不会让 subclass 语义变得奇怪。

不适合继承的情况：

- 只是碰巧有几行重复代码。
- 两个 class 只是“有关联”，不是 is-a 关系。
- subclass 需要改变 public method 的含义。
- subclass 加了太多只有自己能用的 public methods，导致 shared interface 失去意义。

在这门课里，继承最重要的用途是：

> 用 abstract superclass 定义 shared public interface；每个 subclass 实现这个 interface。

所以我们通常希望 subclass 不要随便改变 superclass 的 public interface：

- 不要让 override 后的方法参数含义变窄。
- 不要让返回值保证变弱。
- 不要让 client code 必须知道具体 subclass 才能正确使用。

如果你发现自己在很多地方写 \`if isinstance(...)\`，这通常是一个信号：变化可能应该放回 subclass method 里，而不是散落在 client code 里。
        `,
      },
      {
        title: '`object` 和 Special Methods',
        summary: '所有 class 最终都继承自 object；special methods 也是普通 override 规则的一部分。',
        markdown: m`
Python 里几乎所有对象都可以追溯到一个共同 superclass：\`object\`。

这解释了一个小现象：即使 class body 是空的，也仍然能创建对象。

~~~python
class Empty:
    pass


x = Empty()
~~~

这是因为 \`Empty\` 继承了 \`object.__init__\`。

special methods 也遵守普通的继承和 override 规则。比如 \`print(x)\` 会需要字符串表示，于是 Python 会找 \`__str__\`：

~~~python
class Employee:
    id_: int
    name: str

    def __str__(self) -> str:
        return f'{self.name} ({self.id_})'
~~~

再比如 \`==\` 会找 \`__eq__\`：

~~~python
class Employee:
    id_: int
    name: str

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Employee):
            return False

        return self.id_ == other.id_
~~~

如果你不写 \`__eq__\`，Python 会使用从 \`object\` 继承来的默认行为；默认比较更接近“是不是同一个对象”。如果你写了 \`__eq__\`，就是 override 这个 special method，让 \`==\` 按你的对象语义工作。

所以 special method 并不是另一套规则。它们只是名字特殊，会被 Python 语法或内置函数自动调用。

这一章的最后一句话：

> 继承的机械规则是 method lookup；继承的设计目标是 shared public interface。
        `,
      },
    ],
    summary: '理解继承真正复用的是接口和行为约定，而不只是复制代码。',
    goals: [
      '会追踪 method lookup。',
      '理解 overriding 和 extension 的区别。',
      '能用多态写出不关心具体子类的代码。',
    ],
    coreSummary: '继承让子类获得父类接口；多态让同一段代码可以处理不同子类对象。',
    coreIntro: '继承不是为了炫技。只有当子类确实是父类的一种，并且能遵守父类承诺时，继承才合适。',
    vocabulary: [
      ['superclass', '父类，提供共同接口和默认行为。'],
      ['subclass', '子类，继承父类并可增加或重写行为。'],
      ['override', '子类提供同名方法，替换父类版本。'],
      ['polymorphism', '调用者只依赖共同接口，不需要知道具体类型。'],
      ['special method', '`__str__`、`__eq__`、`__len__` 等由 Python 协议调用的方法。'],
    ],
    coreQuestions: [
      '这个对象的运行时类型是什么？',
      'Python 找方法时先看哪个 class？',
      '子类重写后是否仍满足父类方法的规格？',
      '`super()` 是在复用父类逻辑，还是掩盖设计问题？',
    ],
    tracingRecipe: [
      '从对象的实际 class 开始找方法。',
      '如果子类没有，再沿继承链向父类找。',
      '执行找到的方法时，`self` 仍然是原来的对象。',
      '如果方法调用 `super()`，再转到父类版本继续执行。',
    ],
    goodTrace: [
      '能写出 method lookup 的顺序。',
      '能说明被调用的是哪个 class 里的方法。',
      '能判断多态代码依赖的是接口还是具体实现。',
    ],
    examples: [
      {
        title: 'method lookup',
        prompt: '判断调用的是哪个 `speak`。',
        code: `
class Animal:
    def speak(self) -> str:
        return 'sound'

class Dog(Animal):
    def speak(self) -> str:
        return 'woof'

pet: Animal = Dog()
pet.speak()
        `,
        trace: [
          '变量类型标注是 `Animal`，但对象实际类型是 `Dog`。',
          'method lookup 从 `Dog` 开始。',
          '`Dog.speak` 存在，所以调用它。',
        ],
        answer: "返回 `'woof'`。",
      },
      {
        title: '多态循环',
        prompt: '为什么这个循环不用 `if type(...)`？',
        code: `
def total_area(shapes: list[Shape]) -> float:
    total = 0.0
    for shape in shapes:
        total += shape.area()
    return total
        `,
        trace: [
          '函数只要求每个对象支持 `area()`。',
          '每个具体子类自己决定面积怎么算。',
          '调用者不需要知道是 Circle、Rectangle 还是 Triangle。',
        ],
        answer: '这就是多态带来的接口抽象。',
      },
      {
        title: 'special method',
        prompt: '为什么 `print(obj)` 会调用 `__str__`？',
        code: `
class Card:
    def __str__(self) -> str:
        return 'A♠'
        `,
        trace: [
          '`print` 需要字符串表示。',
          'Python 协议会寻找对象的 `__str__`。',
          '实现 special method 可以让对象融入 Python 语法。',
        ],
        answer: 'special method 是 Python 数据模型的一部分。',
      },
    ],
    pitfalls: [
      {
        title: '用继承表示“碰巧有重复代码”',
        why: '重复代码不等于 is-a 关系。',
        fix: '如果不是一种父类对象，优先考虑组合或 helper。',
      },
      {
        title: '子类破坏父类规格',
        why: '调用者按父类接口使用对象，子类不能偷偷改契约。',
        fix: 'override 时保持输入要求不更强、输出保证不更弱。',
      },
      {
        title: '到处写 `type(x) == ...`',
        why: '这样绕开多态，让代码难扩展。',
        fix: '把变化放进子类方法，调用共同接口。',
      },
    ],
    practice: [
      {
        title: '画 method lookup',
        prompt: '给一个三层继承结构，标出 `obj.method()` 的查找顺序。',
        code: '',
        check: '从实际 class 开始，不从变量标注开始。',
      },
      {
        title: '写多态函数',
        prompt: '设计 `render_all(items)`，只要求每个 item 有 `render()` 方法。',
        code: '',
        check: '函数体里不应该出现具体子类判断。',
      },
    ],
    checklist: [
      '我能追踪 method lookup。',
      '我知道 override 后 `self` 仍是原对象。',
      '我能解释多态为什么减少 `if type`。',
      '我能判断继承是否表达真实 is-a 关系。',
    ],
  },
];
