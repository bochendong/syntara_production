import { m } from './markdown.mjs';

export const functionsAndTesting = [
  {
    order: '02',
    topicKey: 'functions-design-recipe',
    id: 'queue-csc148-02-functions-design-recipe',
    name: '02 - 函数、契约与设计配方',
    description:
      'CSC148 中文 Markdown 笔记：函数调用、参数、返回值、precondition、type annotation 与设计配方。',
    tags: ['CSC148', 'Python', '函数', '设计配方'],
    imageSource: 'csc148-02-call-stack.png',
    imageAlt: '函数调用栈示意图：main frame 调用 mess_about frame，return 后函数 frame 消失。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/python-recap/memory_model_part2.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/python-recap/design_recipe.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/python-recap/preconditions.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/python-recap/type_annotations.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/nested_lists.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/inheritance/inheritance_methods.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/recursion/full_tracing.html',
    ],
    customSections: [
      {
        title: '函数不是代码片段，而是一份契约',
        summary: '先建立 CSC148 对函数的基本要求：名字、输入、输出、说明、例子、测试。',
        markdown: m`
很多初学者一看到题目就立刻写函数体。但在还没确认问题、输入、输出和例子之前，直接写代码很容易写出“看起来像答案”的东西。

这一章把函数当成一份 **contract** 来读：

- 调用者需要知道：这个函数叫什么、要传什么、返回什么、什么时候可以调用。
- 实现者需要知道：可以假设什么、必须保证什么、有没有修改外部可见对象。
- 阅读者需要看到：至少几个例子，最好包含普通例子和边界例子。

一个合格的 CSC148 函数通常至少要有这些部分：

1. meaningful name：名字说明函数要做什么。
2. parameter list：每个参数有清楚的名字。
3. type annotations：参数和返回值的类型写在 header 里。
4. docstring：一句话说明返回值，必要时说明 preconditions。
5. examples：用 doctest 风格给出调用和预期结果。
6. body：只在规格清楚之后写。
7. tests：用例子和额外边界情况检查实现。

先看一个很小但完整的函数：

~~~python
def is_even(value: int) -> bool:
    """Return whether value is even.

    >>> is_even(2)
    True
    >>> is_even(17)
    False
    """
    return value % 2 == 0
~~~

这里的重点不是 \`%\`，而是结构：\`value: int\` 和 \`-> bool\` 是 type contract；docstring 说明返回值；两个例子告诉读者函数应该怎么用。
        `,
      },
      {
        title: 'Function Design Recipe：五步写函数',
        summary: '按设计配方的五步流程，从例子到测试，而不是从函数体开始。',
        markdown: m`
Function Design Recipe 可以拆成五步。顺序很重要：

1. **Write example uses**：先写函数调用例子和预期返回值。
2. **Write the function header**：写函数名、参数名、type contract。
3. **Write the function description**：在 docstring 里说明返回什么。
4. **Implement the function body**：现在才写函数体。
5. **Test the function**：用前面的例子和额外 corner cases 检查。

例如题目是：写一个函数，判断一个字符串是否包含大写字母。

第一步不要写循环，先写例子：

~~~python
"""
>>> has_uppercase('CSC148')
True
>>> has_uppercase('python')
False
>>> has_uppercase('')
False
"""
~~~

第二、三步写 header 和说明：

~~~python
def has_uppercase(text: str) -> bool:
    """Return whether text contains at least one uppercase letter.

    >>> has_uppercase('CSC148')
    True
    >>> has_uppercase('python')
    False
    >>> has_uppercase('')
    False
    """
~~~

第四步写函数体：

~~~python
def has_uppercase(text: str) -> bool:
    """Return whether text contains at least one uppercase letter.

    >>> has_uppercase('CSC148')
    True
    >>> has_uppercase('python')
    False
    >>> has_uppercase('')
    False
    """
    for ch in text:
        if ch.isupper():
            return True
    return False
~~~

第五步测试时，不只测普通字符串，也要测空字符串、全大写、含数字但无大写等边界情况。

这套流程的目的不是形式主义，而是逼你在写实现前先回答三个问题：输入是什么？输出是什么？什么情况算正确？
        `,
      },
      {
        title: 'Python Type Annotations：基础写法',
        summary: '解释 Python 中对象有类型、变量没有固定类型，以及函数 annotation 的基本语法。',
        markdown: m`
Python 和很多语言不同：**对象有类型，变量名本身没有固定类型**。所以变量可以先指向一个 \`int\`，之后再指向一个 \`str\`。但是写函数时，我们仍然要说明希望调用者传入什么类型的对象。

基本类型直接写类型名：

| 类型 | 例子 |
| --- | --- |
| \`int\` | \`0\`, \`148\`, \`-3\` |
| \`float\` | \`4.53\`, \`2.0\` |
| \`str\` | \`'hello'\`, \`''\` |
| \`bool\` | \`True\`, \`False\` |
| \`None\` | \`None\` |

函数参数 annotation 写在参数名后面：

~~~python
def can_divide(num: int, divisor: int) -> bool:
    """Return whether num is evenly divisible by divisor."""
    return num % divisor == 0
~~~

复合类型用方括号写“里面装的类型”：

~~~python
def total_length(words: list[str]) -> int:
    """Return the total length of all strings in words."""
    return sum(len(word) for word in words)
~~~

三个最常见的复合类型：

| type contract | 意思 | 例子 |
| --- | --- | --- |
| \`list[int]\` | 元素都是 \`int\` 的 list | \`[1, 2, 3]\` |
| \`dict[str, int]\` | key 是 \`str\`，value 是 \`int\` | \`{'a': 1}\` |
| \`tuple[str, bool, float]\` | 固定长度，每个位置有自己的类型 | \`('ok', True, 3.5)\` |

注意：\`list\` 和 \`list[int]\` 不一样。\`list\` 只说“这是个列表”，\`list[int]\` 还说“每个元素都是整数”。在 CSC148 里，能具体就不要偷懒。
        `,
      },
      {
        title: '比较难写的 Type Contract',
        summary: '集中讲嵌套类型、union、None、Any、Callable、method annotation。',
        markdown: m`
这一节专门整理 CSC148 里容易写错的 type contract。

### 1. 返回两个列表

\`split_numbers\` 这个例子的返回值不是一个 list，而是一个 tuple，里面有两个 list：

~~~python
def split_numbers(numbers: list[int]) -> tuple[list[int], list[int]]:
    """Return non-negative numbers and negative numbers separately."""
    pos = []
    neg = []
    for n in numbers:
        if n >= 0:
            pos.append(n)
        else:
            neg.append(n)
    return pos, neg
~~~

\`tuple[list[int], list[int]]\` 的意思是：返回一个长度为 2 的 tuple，第一个位置是 \`list[int]\`，第二个位置也是 \`list[int]\`。

### 2. 嵌套 list

~~~python
def flatten_once(groups: list[list[int]]) -> list[int]:
    """Return a new list containing the numbers from each inner list."""
    result = []
    for group in groups:
        result.extend(group)
    return result
~~~

\`list[list[int]]\` 不是“二维数组”这个模糊说法，而是一个 list，里面的每个元素又是 \`list[int]\`。

### 3. 字典里装 tuple

~~~python
def item_names(inventory: dict[int, tuple[str, int]]) -> list[str]:
    """Return the names of all items in inventory."""
    return [item_info[0] for item_info in inventory.values()]
~~~

这里 \`dict[int, tuple[str, int]]\` 表示 key 是商品编号，value 是 \`(description, quantity)\`。

### 4. 可能失败时返回 \`None\`

~~~python
def find_pos(numbers: list[int]) -> int | None:
    """Return the first positive number, or None if there is none."""
    for n in numbers:
        if n > 0:
            return n
    return None
~~~

\`int | None\` 比“可能返回 int，也可能没有结果”清楚得多。

### 5. 参数本身是函数：Callable

~~~python
from typing import Callable


def compare_nums(num1: int, num2: int,
                 comp: Callable[[int, int], bool]) -> int:
    """Return num1 or num2 depending on comp(num1, num2)."""
    if comp(num1, num2):
        return num1
    else:
        return num2
~~~

\`Callable[[int, int], bool]\` 的意思是：\`comp\` 是一个函数，它接收两个 \`int\`，返回一个 \`bool\`。

### 6. class 里 method 的 annotation

method 的第一个参数 \`self\` 按惯例不写 annotation：

~~~python
from __future__ import annotations


class Inventory:
    size: int
    items: dict[int, tuple[str, int]]

    def add_item(self, item: str, quantity: int) -> None:
        ...

    def copy(self) -> Inventory:
        ...
~~~

\`from __future__ import annotations\` 让类的方法可以在 annotation 里写这个类自己的名字。

### 7. Any 要少用

~~~python
from typing import Any


def get_first(items: list) -> Any:
    return items[0]
~~~

\`Any\` 的意思是“任何非 \`None\` 类型”。它有时必要，但滥用会让 type annotation 失去沟通价值。能写 \`list[str]\` 就不要写 \`list\` 或 \`Any\`。
        `,
      },
      {
        title: 'isinstance：运行时类型判断',
        summary: '`isinstance` 用来检查对象当前属于哪类；它和 type annotation 解决的是不同问题。',
        markdown: m`
Type annotation 写在函数 header 里，表达“这个函数希望接收什么类型”。但它本身不是普通 \`if\` 条件，也不会在函数体里自动帮你分支。

如果代码运行时需要根据对象类型走不同分支，就会用到 \`isinstance\`。

基本写法：

~~~python
isinstance(5, int)       # True
isinstance(5, str)       # False
isinstance('hi', str)    # True
~~~

\`isinstance(obj, T)\` 问的是：

> \`obj\` 当前引用的对象，是不是 \`T\` 这个类型的 instance？

它常和 union type 搭配出现。例如 nested list 的参数可能是 \`int | list\`：

~~~python
def describe(obj: int | list) -> str:
    """Return a short description of obj."""
    if isinstance(obj, int):
        return 'single integer'
    else:
        return 'list structure'
~~~

这里 \`obj: int | list\` 是 contract，说明合法输入有两类；\`isinstance(obj, int)\` 是运行时检查，决定这一轮到底走哪个分支。

在继承里，\`isinstance\` 会考虑 subclass 关系：

~~~python
employee = SalariedEmployee(99, 'Ada', 90000.0)

isinstance(employee, SalariedEmployee)  # True
isinstance(employee, Employee)          # True
~~~

这和 \`type(employee) == Employee\` 不一样。后者只问“实际 class 是否正好是 Employee”，不会把 subclass 算进去。

什么时候该用 \`isinstance\`？

- 处理 union type，例如 \`int | list\`。
- 在 \`__eq__\` 里确认 \`other\` 是否支持同一种比较语义。
- 需要区分 built-in type 或 class hierarchy 时。

什么时候不要滥用？

如果你发现代码里到处写：

~~~python
if isinstance(shape, Circle):
    ...
elif isinstance(shape, Rectangle):
    ...
~~~

这通常说明应该考虑 polymorphism：把变化放进 class method，让 client 调用共同 interface。

一句话总结：

> type annotation 是写给 contract 和工具看的；\`isinstance\` 是程序运行时真的执行的类型分支。
        `,
      },
      {
        title: 'Preconditions：函数什么时候可以被调用',
        summary: '解释 precondition 是调用者必须满足的条件，也是函数设计的一部分。',
        markdown: m`
type contract 只能说明“类型对不对”，但不能表达所有要求。比如一个 list 是 \`list[int]\`，它可能为空、可能未排序、可能长度不够。

**Precondition** 是函数参数必须满足的额外条件。它写在 docstring 里，是函数 interface 的一部分。

看这个例子：

~~~python
def decreases_at(numbers: list[int]) -> int:
    """Return the index of the first number that is less than its predecessor.

    >>> decreases_at([3, 6, 9, 12, 2, 1, 8, 5])
    4
    """
~~~

这里只写了 \`list[int]\` 还不够。为了保证函数一定能返回一个 index，我们还需要类似这样的 precondition：

~~~python
def decreases_at(numbers: list[int]) -> int:
    """Return the index of the first number that is less than its predecessor.

    Preconditions:
      - len(numbers) >= 2
      - there is at least one index i such that numbers[i] < numbers[i - 1]
    """
~~~

precondition 的两面：

- 对调用者：限制你怎么用函数。你必须先保证条件满足。
- 对实现者：允许你少写一些防御代码，让实现更简单或更快。

例如 binary search 的前提是 list 已排序。如果每次搜索都先检查 list 是否排序，检查本身可能比搜索还慢。所以这个要求通常写成 precondition：调用者必须传入 sorted list。
        `,
      },
      {
        title: '检查 Preconditions：assert 和 check_contracts',
        summary: '用 max_length 讲 docstring、assert、PythonTA check_contracts 的关系。',
        markdown: m`
precondition 写在 docstring 里，理论上靠调用者阅读。但实际写代码时，我们常常希望它能被检查。

我们用这个 running example 来看 precondition 检查：

~~~python
def max_length(strings: list[str]) -> int:
    """Return the maximum length of a string in strings.

    Preconditions:
      - strings != []
    """
    max_so_far = -1
    for s in strings:
        if len(s) > max_so_far:
            max_so_far = len(s)

    return max_so_far
~~~

一种直接办法是在函数体开头加 \`assert\`：

~~~python
def max_length(strings: list[str]) -> int:
    """Return the maximum length of a string in strings.

    Preconditions:
      - strings != []
    """
    assert strings != [], 'Precondition violated: empty list.'

    max_so_far = -1
    for s in strings:
        if len(s) > max_so_far:
            max_so_far = len(s)

    return max_so_far
~~~

但这样会把同一个条件写两遍：docstring 一次，\`assert\` 一次。CSC148 使用 PythonTA 的 \`check_contracts\` 来自动检查 type annotations 和 preconditions：

~~~python
from python_ta.contracts import check_contracts


@check_contracts
def max_length(strings: list[str]) -> int:
    """Return the maximum length of a string in strings.

    Preconditions:
      - strings != []
    """
    max_so_far = -1
    for s in strings:
        if len(s) > max_so_far:
            max_so_far = len(s)

    return max_so_far
~~~

\`@check_contracts\` 是 decorator。它给函数增加额外行为：每次调用时检查 argument 是否符合 type annotation，也检查 docstring 里的 precondition；函数返回时也会检查 return type。
        `,
      },
      {
        title: 'Call Stack：函数调用时 Python 保存什么',
        summary: '解释 frame、parameter binding、local variable、return 后 frame 消失。',
        markdown: m`
函数调用不是“跳进函数体”这么简单。Python 必须记录当前正在运行哪个函数，以及这个函数里的局部变量。这个记录单位叫 **stack frame**，一叠 frame 组成 **call stack**。

每次调用函数时，Python 做三件事：

1. 创建一个新的 frame，并把它放到 call stack 顶部。
2. 在这个 frame 里创建参数名。
3. 从左到右计算 arguments，把得到的对象引用绑定给对应参数。

看这个例子：

~~~python
def mess_about(n: int, s: str) -> None:
    message = s * n
    print(message)


if __name__ == '__main__':
    count = 13
    word = 'nonsense'
    mess_about(count, word)
~~~

调用 \`mess_about(count, word)\` 时，可以把参数绑定理解成：

~~~python
n = count
s = word
~~~

但这两个名字是在新的 \`mess_about\` frame 里创建的，不是在 main frame 里创建的。

![函数调用栈示意图](/generated-notebooks/queue-csc148-02-functions-design-recipe/csc148-02-call-stack.png)

执行到 \`message = s * n\` 后，\`message\` 也是 \`mess_about\` frame 里的 local variable。函数 return 或走到函数末尾时，这个 frame 会被删除，\`n\`、\`s\`、\`message\` 都消失。

所以如果函数调用结束后写：

~~~python
print(n)
~~~

会得到 \`NameError\`，因为 \`n\` 从来不是 main frame 里的变量。
        `,
      },
      {
        title: 'Call Stack 例题：return、局部变量和 alias',
        summary: '用三个小例子训练学生判断函数调用结束后外部变量是否改变。',
        markdown: m`
### 例 1：重新赋值局部变量，不影响外部变量

~~~python
def emphasized(s: str) -> str:
    s = s + s + '!'
    return s


word = 'moo'
result = emphasized(word)
~~~

追踪：

- 调用时创建 \`emphasized\` frame。
- parameter \`s\` 和 main frame 里的 \`word\` 一开始都引用 \`'moo'\`。
- \`s = s + s + '!'\` 创建新字符串 \`'moomoo!'\`，然后让局部变量 \`s\` 指向它。
- \`word\` 仍然指向 \`'moo'\`。
- return value 是 \`'moomoo!'\`，被 main frame 里的 \`result\` 接住。

结论：\`word == 'moo'\`，\`result == 'moomoo!'\`。

### 例 2：对 list 重新赋值，不等于修改 list

~~~python
def add_words(lst: list[str]) -> None:
    lst = lst + ['believe', 'me!']


sentence = ['winter', 'is', 'coming']
add_words(sentence)
~~~

\`lst = lst + [...]\` 创建新 list，只让局部变量 \`lst\` 改指向新对象。调用结束后这个局部变量消失，外部的 \`sentence\` 没变。

结论：\`sentence == ['winter', 'is', 'coming']\`。

### 例 3：调用 list method，真的修改对象

~~~python
def add_words(lst: list[str]) -> None:
    lst.extend(['believe', 'me!'])


sentence = ['winter', 'is', 'coming']
add_words(sentence)
~~~

\`extend\` 修改的是 \`lst\` 和 \`sentence\` 共同引用的那个 list 对象。frame 消失后，对象仍然存在，修改也仍然存在。

结论：\`sentence == ['winter', 'is', 'coming', 'believe', 'me!']\`。

判断这类题时，不要问“函数里变量名叫什么”，要问“这个语句是让局部变量改指向，还是修改了某个可变对象本身？”
        `,
      },
      {
        title: '练习与自测',
        summary:
          '给学生可立即检查的练习，覆盖 design recipe、annotation、precondition、call stack。',
        markdown: m`
### 练习 1：补全设计配方

写一个函数 \`first_long_word(words: list[str], min_length: int) -> str\`，返回第一个长度大于 \`min_length\` 的字符串。

要求：

- 先写两个 doctest examples。
- 写清楚 type annotations。
- 如果你打算假设一定存在这样的字符串，把它写成 precondition。

### 练习 2：写 type contract

给下面这些规格写函数 header：

1. 输入一个 \`dict[str, list[int]]\`，返回所有整数的总和。
2. 输入一个 \`list[tuple[str, int]]\`，返回分数最高的名字。
3. 输入两个整数和一个比较函数，比较函数接收两个 \`int\` 并返回 \`bool\`。
4. 输入一个 \`list[int]\`，返回第一个偶数；如果没有偶数，返回 \`None\`。

参考答案：

~~~python
def total_values(data: dict[str, list[int]]) -> int:
    ...


def best_name(scores: list[tuple[str, int]]) -> str:
    ...


from typing import Callable


def choose(num1: int, num2: int,
           comp: Callable[[int, int], bool]) -> int:
    ...


def first_even(numbers: list[int]) -> int | None:
    ...
~~~

### 练习 3：画 call stack

追踪下面代码执行到 \`return total\` 之前时的 call stack：

~~~python
def total_after_tax(price: float, tax_rate: float) -> float:
    tax = price * tax_rate
    total = price + tax
    return total


subtotal = 20.0
final = total_after_tax(subtotal, 0.13)
~~~

你应该画出两个 frame：

- main frame：\`subtotal\` 保存 \`id20\`
- \`total_after_tax\` frame：\`price\` 保存 \`id20\`，\`tax_rate\` 保存 \`id013\`，\`tax\` 保存 \`id26\`，\`total\` 保存 \`id226\`

对象区可以写：

- \`id20\`：\`type=float\`，\`value=20.0\`
- \`id013\`：\`type=float\`，\`value=0.13\`
- \`id26\`：\`type=float\`，\`value=2.6\`
- \`id226\`：\`type=float\`，\`value=22.6\`

调用结束后，函数 frame 消失，main frame 新增 \`final\`，它保存返回值对象的 id：\`id226\`。

### 自测清单

- 我能按五步 design recipe 写函数，而不是先写函数体。
- 我能解释 type annotation 是一种 contract，不是 Python 变量的永久类型。
- 我能写 \`tuple[list[int], list[int]]\`、\`int | None\`、\`Callable[[int, int], bool]\` 这类 contract。
- 我能区分 type contract 和 precondition。
- 我能解释 \`@check_contracts\` 检查 argument、precondition 和 return type。
- 我能画出函数调用时 frame 被 push，return 后 frame 被 pop。
        `,
      },
    ],
    summary: '把函数看成有契约的计算单元，而不是一段临时拼起来的代码。',
    goals: [
      '区分 parameter、argument、return value 和 side effect。',
      '会写 docstring、type annotation 和 precondition。',
      '能用 design recipe 把问题拆成签名、例子、主体和测试。',
    ],
    coreSummary: '函数是带名字的计算过程，契约决定调用者和实现者各自负责什么。',
    coreIntro:
      'CSC148 里的函数不是“能跑就行”。一个函数应该让调用者知道它要什么、保证什么、什么时候不负责。',
    vocabulary: [
      ['parameter', '函数定义里的名字，例如 `def f(x):` 里的 `x`。'],
      ['argument', '函数调用时传入的对象，例如 `f(10)` 里的 `10`。'],
      ['return', '函数把一个对象交回给调用者；没有显式 return 时结果是 `None`。'],
      ['precondition', '调用者必须保证的条件；函数体可以在这个前提下工作。'],
      ['side effect', '函数除了返回值之外，还修改了外部可见状态。'],
    ],
    coreQuestions: [
      '函数调用前，每个 argument 指向哪个对象？',
      '函数内部的 parameter 是否只是新的局部变量名？',
      '函数有没有修改可变对象，还是只返回了新对象？',
      'precondition 没满足时，错在调用者还是函数实现？',
    ],
    tracingRecipe: [
      '先计算所有 argument 表达式。',
      '创建函数调用的局部 frame，把 parameter 绑定到 argument 的对象引用。',
      '逐行执行函数体，记录 return 或 side effect。',
      '调用结束后，局部变量消失，但被修改的可变对象仍然保留修改。',
    ],
    goodTrace: [
      '能标出哪些变量是局部的，哪些对象来自调用者。',
      '能说明 return value 是新对象、旧对象，还是 `None`。',
      '能判断调用结束后外部变量看到什么变化。',
    ],
    examples: [
      {
        title: '返回新列表，不改旧列表',
        prompt: '判断 `nums` 在调用后是否改变。',
        code: `
def add_one_all(nums: list[int]) -> list[int]:
    return [n + 1 for n in nums]

nums = [10, 20]
result = add_one_all(nums)
        `,
        trace: [
          '`nums` 和 parameter `nums` 在函数内部一开始指向同一个列表对象。',
          '列表推导式创建了一个新列表 `[11, 21]`。',
          '原来的列表 `[10, 20]` 没有被改。',
        ],
        answer: '`nums == [10, 20]`，`result == [11, 21]`。',
      },
      {
        title: '修改参数指向的可变对象',
        prompt: '判断函数有没有 side effect。',
        code: `
def drop_first(items: list[str]) -> None:
    items.pop(0)

names = ['Ada', 'Grace', 'Lin']
drop_first(names)
        `,
        trace: [
          '`items` 是局部变量名，但它引用调用者传入的同一个 list。',
          '`pop(0)` 修改这个 list 对象本身。',
          '函数返回 `None`，但外部的 `names` 会看到修改。',
        ],
        answer: "`names == ['Grace', 'Lin']`。",
      },
      {
        title: 'precondition 不是自动检查',
        prompt: '这个函数什么时候是调用者的责任？',
        code: `
def first_longer(words: list[str], length: int) -> str:
    \"\"\"Precondition: there is a word longer than length.\"\"\"
    for word in words:
        if len(word) > length:
            return word
        `,
        trace: [
          'docstring 写了 precondition，表示调用者必须提供至少一个符合条件的词。',
          '如果没有这样的词，函数会隐式返回 `None`，这违反了返回类型。',
          '要么调用者保证条件，要么函数需要改成显式处理失败情况。',
        ],
        answer: '在 CSC148 中，写清楚 precondition 后，调用者不能随便传坏输入。',
      },
    ],
    pitfalls: [
      {
        title: '把 parameter 当成外部变量本身',
        why: 'parameter 是局部名字，不是外部变量名的替身。',
        fix: '看它是否修改了同一个可变对象，而不是看 parameter 名字是否相同。',
      },
      {
        title: '忘记 return',
        why: 'Python 没有显式 return 时返回 `None`。',
        fix: '每个声明返回非 `None` 的分支，都要能走到 return。',
      },
      {
        title: 'precondition 写了但不使用',
        why: 'precondition 是契约，不是装饰。',
        fix: '实现时可以依赖它，测试时也要包含违反 precondition 的讨论。',
      },
    ],
    practice: [
      {
        title: '追踪局部变量',
        prompt: '写出调用结束后 `x` 和 `y` 的值。',
        code: `
def f(x: list[int]) -> list[int]:
    x = x + [99]
    return x

x = [1, 2]
y = f(x)
        `,
        check: '`x` 没被改；`y` 指向新列表。',
      },
      {
        title: '设计一个 helper',
        prompt: '写一个 `count_positive(nums)`，要求没有 side effect，并给出两个例子。',
        code: '',
        check: '函数只读 `nums`，返回 `int`，不要修改 `nums`。',
      },
    ],
    checklist: [
      '我能解释 argument 和 parameter 的区别。',
      '我能判断一个函数是否有 side effect。',
      '我能写出有 precondition 的 docstring。',
      '我能用 design recipe 写一个小函数，而不是直接堆代码。',
    ],
  },
  {
    order: '03',
    topicKey: 'testing',
    id: 'queue-csc148-03-testing',
    name: '03 - 测试：例子、边界与性质',
    description:
      'CSC148 中文 Markdown 笔记：单元测试、边界情况、pytest、doctest 与 property-based testing 思维。',
    tags: ['CSC148', 'Python', 'testing', 'pytest'],
    imageSource: 'csc148-03-testing.png',
    imageAlt: '测试像实验台：输入样本经过测试装置，输出通过或失败的信号。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/testing/how_to_test.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/testing/choosing_tests.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/testing/code_coverage.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/testing/hypothesis.html',
    ],
    customSections: [
      {
        title: '测试不是“跑一下没报错”',
        summary: '建立测试的目标：用可重复的证据检查函数规格。',
        markdown: m`
函数设计完成后，下一步不是手动在 console 里随便试两个输入，而是写一套可以反复运行的测试。

![测试笔记示意图](/generated-notebooks/queue-csc148-03-testing/csc148-03-testing.png)

这一章先抓住一句话：

> 测试不是证明程序永远正确；测试是用有代表性的输入，尽早暴露实现和规格之间的差异。

手动复制粘贴例子有两个问题：

- 容易看错输出，尤其是 list/dict/string 很长的时候。
- 不能稳定重复运行；你改完代码后很难确认旧功能有没有被破坏。

所以 CSC148 会用三层工具：

1. \`doctest\`：把 docstring 里的小例子自动跑起来。
2. \`pytest\`：把更完整的 unit tests 放在单独测试文件里。
3. coverage / property-based testing：帮助你发现测试没覆盖到的分支或性质。

这本 notebook 的重点是第二层：怎么写真正有用的 unit tests。
        `,
      },
      {
        title: 'Doctest：docstring 里的最小例子',
        summary: '先保留少量例子用于沟通规格，但不要把所有测试塞进 docstring。',
        markdown: m`
doctest 会读取 docstring 里的 \`>>>\` 例子，并自动比较实际输出和预期输出。

例如有一个函数：

~~~python
def is_even(value: int) -> bool:
    """Return whether value is even.

    >>> is_even(2)
    True
    >>> is_even(17)
    False
    """
    return value % 2 == 0
~~~

在文件底部加入：

~~~python
if __name__ == '__main__':
    import doctest
    doctest.testmod()
~~~

运行这个文件时，Python 会自动运行 docstring 里的两个例子。

doctest 适合做两件事：

- 给读者展示“这个函数怎么用”。
- 做最基础的 sanity check。

但它不适合承担完整测试套件。原因很简单：如果把所有边界情况都写进 docstring，函数说明会变得很长，真正的规格反而不清楚。所以 docstring 里留 2-3 个核心例子，完整测试放到单独的 test file。
        `,
      },
      {
        title: 'Pytest Unit Test：一个函数一个清楚场景',
        summary: '用 pytest 写 CSC148 常见的 unit test 文件。',
        markdown: m`
本课程用 \`pytest\` 来组织 unit tests。约定很简单：

- 测试文件通常叫 \`test_xxx.py\`。
- 每个测试函数名以 \`test_\` 开头。
- 每个测试函数可以有多个 \`assert\`，但最好围绕一个清楚场景。

假设源文件 \`numbers.py\` 里有：

~~~python
def largest(numbers: list[int]) -> int:
    """Return the largest number in numbers.

    Preconditions:
      - numbers != []
    """
    biggest = numbers[0]
    for number in numbers:
        if number > biggest:
            biggest = number
    return biggest
~~~

测试文件 \`test_numbers.py\` 可以这样写：

~~~python
from numbers import largest


def test_largest_one_item() -> None:
    """Test largest on the smallest valid list."""
    actual = largest([7])
    expected = 7

    assert actual == expected


def test_largest_at_beginning() -> None:
    """Test when the largest item is first."""
    assert largest([9, 2, 3, 4]) == 9


def test_largest_at_end() -> None:
    """Test when the largest item is last."""
    assert largest([2, 3, 4, 9]) == 9


def test_largest_all_negative() -> None:
    """Test a list of negative numbers."""
    assert largest([-10, -3, -25]) == -3
~~~

注意：这些测试不是为了“数量多”，而是为了覆盖不同场景。一个好的测试名应该让你不看函数体也知道它在检查什么。
        `,
      },
      {
        title: '怎么选测试：按输入性质分类',
        summary: '把无限多输入分成有意义的类别，再为每类挑代表测试。',
        markdown: m`
测试的难点不在语法，而在选哪些输入。

核心策略是：

1. 把所有可能调用分成有意义的类别。
2. 每个类别选一个代表输入。
3. 用这些测试给出“如果每类都过，就比较可信”的论证。

对 \`largest(numbers)\`，可以这样分类：

| 输入性质 | 代表测试 | 为什么重要 |
| --- | --- | --- |
| 最小合法输入 | \`[7]\` | 检查 precondition 下的最小情况 |
| 最大值在开头 | \`[9, 2, 3]\` | 检查初始化是否正确 |
| 最大值在中间 | \`[2, 9, 3]\` | 检查循环更新 |
| 最大值在结尾 | \`[2, 3, 9]\` | 检查循环没有提前停 |
| 全是负数 | \`[-10, -3, -25]\` | 抓住错误初始化为 0 的 bug |
| 有重复最大值 | \`[5, 9, 9, 1]\` | 检查重复值不影响结果 |

对应 pytest：

~~~python
def test_largest_in_middle() -> None:
    assert largest([2, 9, 3]) == 9


def test_largest_duplicate_max() -> None:
    assert largest([5, 9, 9, 1]) == 9
~~~

你写测试时可以问这些问题：

- list 是否可能为空？如果空违反 precondition，就不要当作普通正确性测试。
- 长度 1 有没有单独测？
- 关键元素在开头、中间、结尾会不会影响算法？
- 负数、0、重复值、已排序/逆序是否相关？
- 多个参数之间的关系是否相关？例如第一个数大于第二个数，还是相反？
        `,
      },
      {
        title: '测试 Side Effect：返回值不是唯一结果',
        summary: '用会修改 list 的函数讲如何检查变异。',
        markdown: m`
有些函数的目的不是返回新值，而是修改传入的可变对象。这类函数的 unit test 不能只检查 return value。

例如：

~~~python
def insert_after(lst: list[int], n1: int, n2: int) -> None:
    """After each occurrence of n1 in lst, insert n2.

    >>> nums = [5, 1, 2, 1, 6]
    >>> insert_after(nums, 1, 99)
    >>> nums
    [5, 1, 99, 2, 1, 99, 6]
    """
~~~

测试要检查两件事：

1. 函数返回 \`None\`。
2. 原来的 list 对象内容被正确修改。

~~~python
from insert import insert_after


def test_insert_after_one_occurrence() -> None:
    nums = [5, 1, 6]
    result = insert_after(nums, 1, 99)

    assert result is None
    assert nums == [5, 1, 99, 6]


def test_insert_after_multiple_occurrences() -> None:
    nums = [1, 1, 2]
    insert_after(nums, 1, 99)

    assert nums == [1, 99, 1, 99, 2]


def test_insert_after_no_occurrences() -> None:
    nums = [5, 6, 7]
    insert_after(nums, 1, 99)

    assert nums == [5, 6, 7]
~~~

这类测试和第一本 memory model 是连着的：如果函数通过 alias 修改了 list 对象，调用者的变量也会看到变化。所以测试必须检查调用后的对象状态。
        `,
      },
      {
        title: 'Preconditions 怎么测',
        summary: '区分合法输入测试、违反 precondition 的测试，以及 check_contracts 的错误测试。',
        markdown: m`
precondition 是调用者必须满足的条件。普通 unit tests 应该测试 **满足 precondition 的输入**。

例如：

~~~python
def middle(items: list[int]) -> int:
    """Return the middle item of items.

    Preconditions:
      - len(items) % 2 == 1
      - items != []
    """
    return items[len(items) // 2]
~~~

好的普通测试：

~~~python
def test_middle_one_item() -> None:
    assert middle([8]) == 8


def test_middle_three_items() -> None:
    assert middle([10, 20, 30]) == 20


def test_middle_five_items() -> None:
    assert middle([1, 2, 3, 4, 5]) == 3
~~~

不要把 \`middle([])\` 或 \`middle([1, 2])\` 当作“函数应该返回什么”的普通测试，因为这些调用违反 precondition。

如果课程代码用了 \`@check_contracts\` 或你显式写了 \`assert\` 来检查 precondition，可以单独测试“坏输入会被拒绝”：

~~~python
import pytest


def test_middle_rejects_empty_list() -> None:
    with pytest.raises(AssertionError):
        middle([])
~~~

判断规则：

- 如果规格说输入必须满足某条件，正确性测试只覆盖满足条件的输入。
- 如果实现有 runtime checking，才用 \`pytest.raises\` 测违反条件时是否抛错。
        `,
      },
      {
        title: '标准库 unittest 长什么样',
        summary: '补充 Python unittest.TestCase 写法，帮助学生认出另一种常见单元测试格式。',
        markdown: m`
本课程主要用 \`pytest\`，但你也会在别的项目里看到 Python 标准库的 \`unittest\`。它表达的是同一件事：写 unit tests，只是语法更像一个测试类。

同样测试 \`largest\`：

~~~python
import unittest
from numbers import largest


class TestLargest(unittest.TestCase):
    def test_one_item(self) -> None:
        self.assertEqual(largest([7]), 7)

    def test_largest_at_end(self) -> None:
        self.assertEqual(largest([2, 3, 9]), 9)

    def test_all_negative(self) -> None:
        self.assertEqual(largest([-10, -3, -25]), -3)


if __name__ == '__main__':
    unittest.main()
~~~

对应关系：

| pytest | unittest |
| --- | --- |
| \`assert actual == expected\` | \`self.assertEqual(actual, expected)\` |
| \`assert result is None\` | \`self.assertIsNone(result)\` |
| \`with pytest.raises(Error)\` | \`with self.assertRaises(Error)\` |

本课程写作业时优先按课程要求使用 \`pytest\`；但理解 \`unittest\` 有助于你读别人的测试。
        `,
      },
      {
        title: 'Code Coverage：测试有没有跑到每一行',
        summary: '用 shortest_string 展示 coverage 如何发现遗漏分支。',
        markdown: m`
只按输入类别做 black-box testing 有时还不够。复杂函数里可能有某个分支从来没被测试跑到。**Code coverage** 是一种 white-box testing 工具：它关心测试运行时哪些代码行被执行过。

看这个函数：

~~~python
def shortest_string(strings: list[str]) -> str | None:
    """Return the shortest string in strings.

    If there is a tie, return the smaller string using <.
    Return None if strings is empty.
    """
    if strings == []:
        return None

    shortest = strings[0]
    for string in strings:
        if len(string) < len(shortest):
            shortest = string
        elif len(string) == len(shortest) and string < shortest:
            shortest = string

    return shortest
~~~

这些测试看起来不错：

~~~python
def test_shortest_empty() -> None:
    assert shortest_string([]) is None


def test_shortest_no_ties() -> None:
    assert shortest_string(['cat', 'a', 'computer']) == 'a'


def test_shortest_tie() -> None:
    assert shortest_string(['cat', 'a', 'b']) == 'a'
~~~

但第三个测试并没有执行 \`elif\` 里的赋值，因为 \`'b' < 'a'\` 是 False。要覆盖这个分支，需要让更小的同长度字符串出现在后面：

~~~python
def test_shortest_tie_smaller_string_second() -> None:
    assert shortest_string(['cat', 'b', 'a']) == 'a'
~~~

重点：100% coverage 不等于程序一定正确，但 coverage 能提醒你“有代码从来没被测到”。
        `,
      },
      {
        title: 'Property-Based Testing：从单个例子到性质',
        summary: '简要引入 Hypothesis，用性质检查大量生成输入。',
        markdown: m`
普通 unit test 是具体输入输出对：

~~~python
def test_insert_after_example() -> None:
    nums = [5, 1, 2, 1, 6]
    insert_after(nums, 1, 99)
    assert nums == [5, 1, 99, 2, 1, 99, 6]
~~~

property-based testing 换一个角度：找出对很多输入都应该成立的性质。可以用 \`insert_after\` 这个函数举例：

- \`insert_after\` 总是返回 \`None\`。
- list 长度增加的数量，等于原 list 中 \`n1\` 出现的次数。

用 Hypothesis 可以这样写：

~~~python
from hypothesis import given
from hypothesis.strategies import integers, lists

from insert import insert_after


@given(lists(integers()), integers(), integers())
def test_insert_after_returns_none(lst: list[int], n1: int, n2: int) -> None:
    assert insert_after(lst, n1, n2) is None


@given(lists(integers()), integers(), integers())
def test_insert_after_length_change(lst: list[int], n1: int, n2: int) -> None:
    original_length = len(lst)
    n1_count = lst.count(n1)

    insert_after(lst, n1, n2)

    assert len(lst) - original_length == n1_count
~~~

property test 不取代 unit tests。它适合补充：用少量代码跑很多输入，检查函数必须满足的整体性质。
        `,
      },
      {
        title: '常见错误与自测清单',
        summary: '收束测试章节，给出测试写作检查标准。',
        markdown: m`
### 常见错误

1. **只测 happy path**
   - 错误：只测 \`largest([3, 6, 4])\`。
   - 修正：加入长度 1、负数、重复最大值、最大值在不同位置。

2. **测试里复制实现逻辑**
   - 错误：为了算 expected，在测试里又写一遍复杂算法。
   - 修正：小输入手算 expected，或检查独立性质。

3. **忘记测试 side effect**
   - 错误：只写 \`assert insert_after(nums, 1, 99) is None\`。
   - 修正：还要 \`assert nums == expected\`。

4. **把违反 precondition 的输入当普通测试**
   - 错误：规格说 \`items != []\`，却要求函数必须处理空 list。
   - 修正：普通 correctness tests 只测满足 precondition 的输入；runtime check 另测。

### 自测清单

- 我能解释 doctest 和 pytest unit test 各自适合放什么。
- 我能为一个函数按输入性质列出测试类别。
- 我能写至少 4 个 pytest 测试函数，每个名字说明场景。
- 我能测试返回值，也能测试 list/dict 的变异。
- 我能判断违反 precondition 的输入是否应该进入普通测试。
- 我能用 coverage 思维发现没有跑到的分支。
- 我能写出一个简单 property-based testing 的性质。
        `,
      },
    ],
    summary: '把测试当成对规格的检验，而不是运行几次代码看看没报错。',
    goals: [
      '会从 docstring 和 precondition 推出测试案例。',
      '会区分 normal case、edge case 和 invalid case。',
      '能写出能抓 bug 的 pytest 测试。',
    ],
    coreSummary: '测试的目标不是证明程序正确，而是用有代表性的案例暴露错误。',
    coreIntro: '好测试来自规格。你先读函数应该做什么，再挑输入覆盖重要分支和边界。',
    vocabulary: [
      ['unit test', '针对一个函数或方法的小测试。'],
      ['edge case', '空结构、单元素、重复值、边界数值等容易出错的输入。'],
      ['fixture', '测试前准备的对象或数据。'],
      ['regression test', '针对已经发现的 bug 写的测试，防止以后改回去。'],
      ['property', '很多输入都应该满足的性质，例如排序后长度不变。'],
    ],
    coreQuestions: [
      '函数的输入空间有哪些类别？',
      '每个分支至少有没有一个测试？',
      '边界情况是否覆盖空、单元素、重复、极端数值？',
      '测试是在检查返回值，还是也要检查 side effect？',
    ],
    tracingRecipe: [
      '先写出函数规格：输入、输出、precondition、side effect。',
      '按类别列测试，而不是随便挑几个数字。',
      '每个测试只检查一个清晰事实。',
      '先让测试失败一次，再修实现，确认测试真的能抓 bug。',
    ],
    goodTrace: [
      '测试名称能说明场景。',
      'assert 的期望值来自手算，不来自被测函数。',
      '对 mutable 输入，测试调用前后对象状态。',
    ],
    examples: [
      {
        title: '测试返回值',
        prompt: '为 `middle` 写三个测试类别。',
        code: `
def middle(items: list[int]) -> int:
    \"\"\"Return the middle item. Precondition: len(items) is odd.\"\"\"
    return items[len(items) // 2]
        `,
        trace: [
          'normal case: 长度 3 或 5。',
          'edge case: 长度 1。',
          'invalid case: 长度偶数违反 precondition，不作为正常测试。',
        ],
        answer: '`[9] -> 9` 是必须有的边界测试。',
      },
      {
        title: '测试 side effect',
        prompt: '测试 `clear_small` 时不能只看 return。',
        code: `
def clear_small(nums: list[int], limit: int) -> None:
    nums[:] = [n for n in nums if n >= limit]
        `,
        trace: [
          '返回值应该是 `None`。',
          '真正要检查的是原 list 对象内容被改。',
          '还要测全部保留、全部删除、空列表。',
        ],
        answer: '测试应 assert `nums == expected`，而不是只 assert 函数返回。',
      },
      {
        title: '性质测试的想法',
        prompt: '排序函数可以检查哪些性质？',
        code: `
def sorted_copy(nums: list[int]) -> list[int]:
    ...
        `,
        trace: [
          '结果长度和输入长度相同。',
          '结果元素多重集合和输入相同。',
          '结果相邻元素满足非降序。',
          '如果规格说不修改输入，还要检查输入不变。',
        ],
        answer: '性质测试比只测一个 `[3, 1, 2]` 更有力量。',
      },
    ],
    pitfalls: [
      {
        title: '测试复制实现逻辑',
        why: '如果测试里也写同样的错误算法，测试不会发现 bug。',
        fix: '期望结果用手算、小样本或独立性质得到。',
      },
      {
        title: '只测 happy path',
        why: '大部分 bug 出现在空、单元素、重复和边界。',
        fix: '每个函数至少先问空结构和最小合法输入。',
      },
      {
        title: '忽略 mutable 输入',
        why: '函数可能返回正确，但偷偷改了输入。',
        fix: '对 list/dict/对象参数，调用前后都检查。',
      },
    ],
    practice: [
      {
        title: '给函数列测试类别',
        prompt: '为 `all_same(items)` 列 5 个测试输入。',
        code: '',
        check: '至少包含空、单元素、全相同、前两个不同、最后一个不同。',
      },
      {
        title: '写一个 regression test',
        prompt: '假设 `remove_first` 在找不到元素时错误地删除最后一个元素，写一个测试抓住它。',
        code: '',
        check: '输入中不含目标元素时，列表应该保持不变。',
      },
    ],
    checklist: [
      '我能从规格推出测试类别。',
      '我能区分正常输入和违反 precondition 的输入。',
      '我能测试 side effect。',
      '我能写出至少一个性质测试思路。',
    ],
  },
];
