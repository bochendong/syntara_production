import { m } from './markdown.mjs';

export const trees = {
  '09': {
    topicKey: 'binary-search-trees',
    name: '09 - Binary Search Trees：有序树与搜索',
    description:
      'CSC148 中文 Markdown 笔记：BST invariant、search、insert、delete、height 与 worst-case/best-case。',
    tags: ['CSC148', 'BST', 'tree', 'search'],
    imageSource: 'csc148-11-trees-bsts.png',
    imageAlt: 'BST 的搜索路径由 root 比较决定，每一步只保留左或右子树。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/binary-search-trees/bst_intro.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/binary-search-trees/bst_implementation.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/binary-search-trees/bst_mutation.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/binary-search-trees/bst_efficiency.html',
    ],
    customSections: [
      {
        title: 'BST 是带顺序约束的 Tree',
        summary: 'BST 在普通二叉树上加入 invariant，让搜索可以每一步丢掉半边。',
        markdown: m`
Binary Search Tree，简称 **BST**，是一种带有顺序约束的二叉树。

![BST 的搜索路径由 root 比较决定，每一步只保留左或右子树。](/generated-notebooks/queue-csc148-09-recursion-basics/csc148-11-trees-bsts.png)

BST 的核心 invariant：

> 对每个节点，左子树里的所有值都小于当前节点；右子树里的所有值都大于当前节点。

一棵 BST 可以这样画：

~~~text
        10
       /  \\
      4    15
     / \\     \\
    2   7     20
~~~

检查 root 10：

- 左边 4、2、7 都小于 10。
- 右边 15、20 都大于 10。

还要递归检查每棵子树：

- 以 4 为 root 的子树也满足 BST invariant。
- 以 15 为 root 的子树也满足 BST invariant。

所以 BST invariant 不是只检查 root 一层，而是每一个节点都要满足。
        `,
      },
      {
        title: 'Multiset ADT 和 BST 的关系',
        summary: 'BST 常用来实现支持 search、insert、delete 的集合类 ADT。',
        markdown: m`
BST 常常用来实现 Set 或 Multiset 这样的 ADT。

一个 Multiset 可以支持：

- \`contains(item)\`
- \`insert(item)\`
- \`delete(item)\`
- \`is_empty()\`

ADT 层面只关心这些操作的行为。BST 是一种 implementation choice。

为什么 BST 适合做这种实现？

因为有了顺序 invariant，搜索不用扫描所有元素。

假设搜索 7：

~~~text
        10
       /  \\
      4    15
     / \\     \\
    2   7     20
~~~

追踪：

1. 7 小于 10，所以右子树全部丢掉。
2. 7 大于 4，所以 4 的左子树丢掉。
3. 到达 7，找到。

每一步都用比较结果决定方向。这是 BST 和普通 tree 最大的不同。
        `,
      },
      {
        title: 'BST 的表示与空树',
        summary: '实现 BST 时，空树通常是一个 root 为 None 的对象，而不是 None 本身。',
        markdown: m`
一种常见实现是：

~~~python
from typing import Any


class BinarySearchTree:
    """A Binary Search Tree.

    Private Instance Attributes:
    - _root: The item stored at the root, or None if this tree is empty.
    - _left: The left subtree.
    - _right: The right subtree.
    """
    _root: Any | None
    _left: BinarySearchTree | None
    _right: BinarySearchTree | None
~~~

空树可以表示为：

~~~python
self._root = None
self._left = None
self._right = None
~~~

非空树通常满足：

~~~python
self._root is not None
self._left is not None
self._right is not None
~~~

这样做的好处是：每棵子树本身仍然是 \`BinarySearchTree\` 对象，递归方法写起来一致。

但也带来一个 RI：

- 如果 \`_root is None\`，那么 \`_left\` 和 \`_right\` 都应该是 \`None\`。
- 如果 \`_root is not None\`，那么左右子树应该是 \`BinarySearchTree\`。
- 左子树所有元素小于 root。
- 右子树所有元素大于 root。
        `,
      },
      {
        title: 'Search：每一步只走一边',
        summary: 'BST search 的关键是利用 invariant，而不是遍历整棵树。',
        markdown: m`
BST search 可以写成：

~~~python
def __contains__(self, item: Any) -> bool:
    """Return whether item is in this BST."""
    if self.is_empty():
        return False
    elif item == self._root:
        return True
    elif item < self._root:
        return item in self._left
    else:
        return item in self._right
~~~

这段代码最重要的是两个 \`elif\`：

- \`item < self._root\`：只搜左边。
- \`item > self._root\`：只搜右边。

如果你在 BST search 里同时搜左右两边，就没有用上 BST invariant。

追踪搜索 20：

~~~text
10 -> 15 -> 20
~~~

每一步都是一次比较：

1. 20 > 10，走右。
2. 20 > 15，走右。
3. 20 == 20，找到。

搜索失败也类似。只要走到空树，就说明目标不存在，因为每一步被丢掉的半边都不可能包含目标。
        `,
      },
      {
        title: 'Insert：递归地找到空位置',
        summary: '插入新值时保持 BST invariant，目标是把 item 放到正确的空子树位置。',
        markdown: m`
BST insert 的基本思路：

1. 如果当前树为空，把 item 放到 root。
2. 如果 item 小于 root，插入左子树。
3. 如果 item 大于 root，插入右子树。
4. 如果 item 等于 root，看 ADT 规格决定是否允许重复。

代码骨架：

~~~python
def insert(self, item: Any) -> None:
    """Insert item into this BST."""
    if self.is_empty():
        self._root = item
        self._left = BinarySearchTree()
        self._right = BinarySearchTree()
    elif item < self._root:
        self._left.insert(item)
    elif item > self._root:
        self._right.insert(item)
~~~

追踪插入 6：

~~~text
        10
       /
      4
       \\
        7
~~~

1. 6 < 10，去左子树。
2. 6 > 4，去右子树。
3. 6 < 7，去 7 的左子树。
4. 该位置为空，放入 6。

插入不是“找一个 list 位置插进去”，而是沿比较路径找到一棵空子树。
        `,
      },
      {
        title: 'Delete：最麻烦的是两个 children',
        summary: '删除节点时要同时保持二叉树结构和 BST invariant。',
        markdown: m`
BST deletion 分情况讨论。

### 1. 删除 leaf

直接让这棵子树变空。

### 2. 删除只有一个 child 的节点

用唯一的 child 替代当前节点。

### 3. 删除有两个 children 的节点

不能随便拿一个 child 上来，因为可能破坏 BST invariant。

常见做法：

1. 找到当前节点的 predecessor，也就是左子树里最大的值。
2. 用 predecessor 替换当前 root。
3. 在左子树中删除那个 predecessor。

为什么 predecessor 合适？

- 它小于当前节点右子树里的所有值。
- 它大于或等于当前节点左子树里剩余的所有值。
- 放到 root 位置后，左右顺序仍然成立。

也可以使用 successor：右子树里最小的值。思想相同。

删除题一定要画图。只靠脑子想，很容易把某一棵子树弄丢。
        `,
      },
      {
        title: 'Height 决定效率',
        summary: 'BST search/insert/delete 的时间取决于走过的高度，不只取决于元素个数。',
        markdown: m`
BST 的搜索路径从 root 往下走，所以运行时间和树高有关。

如果树比较平衡：

~~~text
        8
      /   \\
     4     12
    / \\   /  \\
   2   6 10  14
~~~

搜索路径长度大约是 $\\log n$。

如果树退化成一条链：

~~~text
2
 \\
  4
   \\
    6
     \\
      8
~~~

搜索路径可能是 $n$。

所以：

| 情况 | search / insert |
| --- | --- |
| best / balanced | $O(\\log n)$ |
| worst / chain-like | $O(n)$ |

BST 不是自动保证快速。它快的前提是高度小。输入顺序、插入策略、是否自平衡都会影响高度。
        `,
      },
      {
        title: 'BST Trace 的检查清单',
        summary: 'BST 题最重要的是每一步说明比较结果和被丢弃的子树。',
        markdown: m`
做 BST 题时，每一步 trace 都应该写出：

- 当前 root 是什么。
- 目标值和 root 的比较结果。
- 下一步走左还是右。
- 哪一半被排除，为什么。

例如搜索 5：

~~~text
        10
       /  \\
      4    15
     / \\\x20
    2   7
~~~

trace：

1. 5 < 10，所以只可能在左子树。
2. 5 > 4，所以只可能在 4 的右子树。
3. 5 < 7，所以只可能在 7 的左子树。
4. 7 的左子树为空，因此 5 不在树中。

这个答案比“没找到”好，因为它展示了 BST invariant 如何一步步排除不可能的区域。

记住一句话：

> 普通 tree search 可能要看所有节点；BST search 每一步只保留一个方向。
        `,
      },
    ],
  },
  10: {
    topicKey: 'trees',
    name: '10 - Trees：递归树结构与遍历',
    description:
      'CSC148 中文 Markdown 笔记：root、subtrees、tree recursion、traversal、mutation 与 expression trees。',
    tags: ['CSC148', 'trees', 'recursion', 'traversal'],
    imageSource: 'csc148-11-trees-bsts.png',
    imageAlt: '树由 root 和 subtrees 递归组成，每棵 subtree 仍然是一棵 tree。',
    sourceUrls: [
      'https://www.teach.cs.toronto.edu/~csc148h/notes/trees/tree_introduction.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/trees/tree_implementation.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/trees/mutating_trees.html',
      'https://www.teach.cs.toronto.edu/~csc148h/notes/trees/expression_trees.html',
    ],
    customSections: [
      {
        title: 'Tree 是非线性的递归结构',
        summary: 'tree 的每个 child 又是 subtree，所以 tree 方法天然用递归表达。',
        markdown: m`
Linked list 每个节点最多只有一个 next。Tree 不同：一个节点可以有多个 children。

![树由 root 和 subtrees 递归组成，每棵 subtree 仍然是一棵 tree。](/generated-notebooks/queue-csc148-10-recursion-tracing/csc148-11-trees-bsts.png)

tree 的递归定义：

> 一棵 tree 有一个 root value，以及零棵或多棵 subtrees。

例子：

~~~text
        A
      / | \\
     B  C  D
       / \\
      E   F
~~~

这里：

- \`A\` 是 root。
- \`B\`、\`C\`、\`D\` 是 A 的 children。
- 以 \`C\` 为 root 的部分也是一棵 tree。
- \`B\`、\`E\`、\`F\`、\`D\` 是 leaves。

Tree 题的关键不是“从左到右扫”，而是：

> 当前 root 做一部分工作，把剩下的同类问题交给 subtrees。
        `,
      },
      {
        title: 'Tree class 的表示',
        summary: '一个 Tree object 保存 root 和 subtrees；subtrees 是 Tree 对象列表。',
        markdown: m`
一种常见实现：

~~~python
from typing import Any


class Tree:
    """A recursive tree data structure.

    Private Instance Attributes:
    - _root: The item stored at this tree's root, or None if the tree is empty.
    - _subtrees: The list of all subtrees of this tree.
    """
    _root: Any | None
    _subtrees: list[Tree]
~~~

空树：

~~~python
self._root = None
self._subtrees = []
~~~

非空树：

~~~python
self._root is not None
self._subtrees == [Tree(...), Tree(...), ...]
~~~

这个表示有一个重要 RI：

- 如果 \`_root is None\`，那么 \`_subtrees\` 必须为空。
- 如果 \`_root is not None\`，那么 \`_subtrees\` 中每个元素都是 \`Tree\`。

为什么不是 \`_children: list[Any]\`？

因为 child 不是只有一个值。child 下面可能还有自己的 children。用 \`list[Tree]\` 才能表达完整 subtree。
        `,
      },
      {
        title: 'Tree Recursion：root + subtrees',
        summary: '写 tree 方法时，通常先处理 root，再递归处理每一棵 subtree。',
        markdown: m`
求 tree 中所有值的数量：

~~~python
def __len__(self) -> int:
    """Return the number of items in this tree."""
    if self.is_empty():
        return 0
    else:
        size = 1
        for subtree in self._subtrees:
            size += len(subtree)
        return size
~~~

结构是：

1. 空树直接返回 0。
2. 非空树的 root 贡献 1。
3. 每棵 subtree 的大小由递归调用给出。
4. 当前层把结果加起来。

求 tree 中是否包含某个 item：

~~~python
def __contains__(self, item: Any) -> bool:
    """Return whether item is in this tree."""
    if self.is_empty():
        return False
    elif self._root == item:
        return True
    else:
        for subtree in self._subtrees:
            if item in subtree:
                return True
        return False
~~~

这段代码会在普通 tree 中搜索，最坏情况下可能看完所有节点。和 BST 不同，普通 tree 没有大小顺序帮助你排除某些 subtree。
        `,
      },
      {
        title: 'Traversal：访问顺序本身也是设计',
        summary: 'preorder、postorder 和 level-order 给出不同的访问顺序和用途。',
        markdown: m`
Tree traversal 指按某种顺序访问所有节点。

### Preorder

先访问 root，再访问 subtrees。

~~~python
def preorder(t: Tree) -> list:
    if t.is_empty():
        return []

    items = [t._root]
    for subtree in t._subtrees:
        items.extend(preorder(subtree))
    return items
~~~

### Postorder

先访问 subtrees，最后访问 root。

~~~python
def postorder(t: Tree) -> list:
    if t.is_empty():
        return []

    items = []
    for subtree in t._subtrees:
        items.extend(postorder(subtree))
    items.append(t._root)
    return items
~~~

对于这棵树：

~~~text
        A
      / | \\
     B  C  D
       / \\
      E   F
~~~

- preorder: A, B, C, E, F, D
- postorder: B, E, F, C, D, A

Traversal 的区别不是语法细节，而是“什么时候处理 root”。
        `,
      },
      {
        title: 'Tree Mutation：空树是特殊情况',
        summary: '修改 tree 时，要同时维护 root/subtrees 的 RI，尤其小心空树。',
        markdown: m`
Tree mutation 比只读递归更容易错，因为要维护 representation invariant。

例如向 tree 添加一个 child：

~~~python
def add_subtree(self, subtree: Tree) -> None:
    """Add subtree as a subtree of this tree.

    Preconditions:
    - not self.is_empty()
    """
    self._subtrees.append(subtree)
~~~

这里 precondition 很重要：空树没有 root，给空树添加 child 会让结构变得奇怪。

删除某个值时，也要小心：

- 如果删除 root，要决定整棵树如何重组。
- 如果删除 subtree 中的某个值，要递归修改那棵 subtree。
- 如果某棵 subtree 变空，要决定是否从 \`_subtrees\` 中移除。

Tree mutation 的通用检查：

1. 操作前是否可能是空树？
2. 操作后 \`_root is None\` 和 \`_subtrees == []\` 是否仍然一致？
3. 有没有把某棵 subtree 从 list 里丢掉？
4. recursive call 修改的是正确那棵 subtree 吗？
        `,
      },
      {
        title: 'Tree 的运行时间',
        summary: '普通 tree 没有排序 invariant，许多操作最坏情况下要访问所有节点。',
        markdown: m`
普通 tree search：

~~~python
def __contains__(self, item: Any) -> bool:
    if self.is_empty():
        return False
    elif self._root == item:
        return True
    else:
        return any(item in subtree for subtree in self._subtrees)
~~~

最坏情况：

- item 不在 tree 中。
- item 在最后才访问到的 leaf。

这时可能要看每个节点，所以是 $O(n)$，其中 $n$ 是 tree 中节点数。

tree 的高度也常常重要：

- height 是从 root 到最深 leaf 的最长路径长度。
- 一些操作和 height 有关。
- 对普通 tree 来说，height 可能接近 $n$，也可能远小于 $n$。

不要自动把 tree 操作想成 $O(\\log n)$。只有像 BST 这样有额外结构约束，并且高度比较小的时候，才可能出现 logarithmic 行为。
        `,
      },
      {
        title: 'Expression Tree',
        summary: '表达式树把算式表示成 root operator 和 operand subtrees。',
        markdown: m`
Tree 不只用来存层级数据，也可以表示表达式。

算式：

~~~text
(3 + 5) * 2
~~~

可以表示成：

~~~text
       mul
       / \\
      +   2
     / \\
    3   5
~~~

这里：

- leaf 是数字。
- internal node 是 operator。
- 每棵 subtree 是一个子表达式。

求值时自然递归：

1. 如果是数字节点，直接返回数字。
2. 如果是 operator 节点，先递归求左右子表达式。
3. 再把 operator 应用到两个结果上。

这说明 tree 的力量在于：它能直接表达“整体由子结构组成”的对象。表达式、文件夹、网页 DOM、组织结构，都可以用类似模型理解。
        `,
      },
      {
        title: 'Tree 和 BST 的边界',
        summary: 'BST 是一种特殊 tree；普通 tree traversal 不能直接套用 BST search 结论。',
        markdown: m`
Tree 和 BST 的关系：

> 每棵 BST 都是一棵 tree，但不是每棵 tree 都是 BST。

普通 tree：

- children 数量可以是 0、1、2 或更多。
- 没有值大小顺序。
- search 最坏情况通常要看所有节点。

BST：

- 每个节点最多有 left 和 right 两棵子树。
- 左边小于 root，右边大于 root。
- search 可以每一步只走一边。

所以不要把 BST 的性质误用到普通 tree：

~~~python
if item < t._root:
    search only left side
~~~

这只在 BST 里成立。普通 tree 的 children 没有排序含义。

学习顺序上，可以这样理解：

- Tree 给你递归结构。
- BST 在 tree 上加 invariant。
- Invariant 带来更快的 search，但也要求 insert/delete 更小心。
        `,
      },
    ],
  },
};
