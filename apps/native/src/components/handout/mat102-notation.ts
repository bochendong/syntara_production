// These lines also identify the original exercises and their grading keys.
// Format only a display copy, after the controls have matched the source.
const notation = new Map<string, string>([
  ['P → Q', '$P\\to Q$'],
  ['Q → P', '$Q\\to P$'],
  [
    'P 是 Q 的必要条件可写为 Q → P。有火才可以推出有氧气。',
    '$P$ 是 $Q$ 的必要条件可写为 $Q\\to P$。有火才可以推出有氧气。',
  ],
  [
    'P 是 Q 的充分条件可写为 P → Q。这里按题设的充分条件判断。',
    '$P$ 是 $Q$ 的充分条件可写为 $P\\to Q$。这里按题设的充分条件判断。',
  ],
  [
    '含义不同。If P then Q 对应 P → Q，Only if P then Q 对应 Q → P。',
    '含义不同。If $P$ then $Q$ 对应 $P\\to Q$，Only if $P$ then $Q$ 对应 $Q\\to P$。',
  ],
  ['(P → Q) → (S → ¬R)', '$(P\\to Q)\\to(S\\to\\neg R)$'],
  ['¬S → (P → Q)', '$\\neg S\\to(P\\to Q)$'],
  ['¬(R ∨ S) → (Q → P)', '$\\neg(R\\lor S)\\to(Q\\to P)$'],
  [
    '清醒需要咖啡，写作 P → Q。睡得好足以避免碰撞，写作 S → ¬R。',
    '清醒需要咖啡，写作 $P\\to Q$。睡得好足以避免碰撞，写作 $S\\to\\neg R$。',
  ],
  [
    'S = (P ∧ Q) ∨ (¬P ∧ ¬Q)。U = (S ∧ ¬R) ∨ (¬S ∧ R)。',
    '$S=(P\\land Q)\\lor(\\neg P\\land\\neg Q)$。$U=(S\\land\\neg R)\\lor(\\neg S\\land R)$。',
  ],
  [
    '(P ∧ ¬Q ∧ ¬R) ∨ (¬P ∧ Q ∧ ¬R) ∨ (¬P ∧ ¬Q ∧ R) ∨ (P ∧ Q ∧ R)',
    '$(P\\land\\neg Q\\land\\neg R)\\lor(\\neg P\\land Q\\land\\neg R)\\lor(\\neg P\\land\\neg Q\\land R)\\lor(P\\land Q\\land R)$',
  ],
  [
    '集合忽略元素的顺序和重复次数。第三组中重复的 {c} 仅计一次。',
    '集合忽略元素的顺序和重复次数。第三组中重复的 $\\{c\\}$ 仅计一次。',
  ],
  [
    '集合 A 的元素依次是 1、2、{3,4}、5。3 属于内部集合，{1,5} 是 A 的子集。',
    '集合 $A$ 的元素依次是 1、2、$\\{3,4\\}$、5。3 属于内部集合，$\\{1,5\\}$ 是 $A$ 的子集。',
  ],
  [
    '{c,d} 整体属于 B，所以 {{c,d}} 是 B 的子集。c 和 d 单独都不属于 B。',
    '$\\{c,d\\}$ 整体属于 $B$，所以 $\\{\\{c,d\\}\\}$ 是 $B$ 的子集。$c$ 和 $d$ 单独都不属于 $B$。',
  ],
  [
    '{∅} 有一个元素。空集是任何集合的子集，取 A = ∅ 即可反驳最后一项。',
    '$\\{\\emptyset\\}$ 有一个元素。空集是任何集合的子集，取 $A=\\emptyset$ 即可反驳最后一项。',
  ],
  [
    'A 不含 ∅，故 A ∩ {∅} 和 A ∩ ∅ 都是空集。',
    '$A$ 不含 $\\emptyset$，故 $A\\cap\\{\\emptyset\\}$ 和 $A\\cap\\emptyset$ 都是空集。',
  ],
  ['正确等式为 {a,b,c} ∪ ∅ = {a,b,c}。', '正确等式为 $\\{a,b,c\\}\\cup\\emptyset=\\{a,b,c\\}$。'],
  [
    '空集没有元素。要把空集作为一个新元素加入，需要与 {∅} 取并集。',
    '空集没有元素。要把空集作为一个新元素加入，需要与 $\\{\\emptyset\\}$ 取并集。',
  ],
  [
    '任取 x ∈ A ∩ B。由交集定义，x ∈ A 且 x ∈ B，特别地 x ∈ A。因此 A ∩ B ⊆ A。',
    '任取 $x\\in A\\cap B$。由交集定义，$x\\in A$ 且 $x\\in B$，特别地 $x\\in A$。因此 $A\\cap B\\subseteq A$。',
  ],
  [
    '两步，分别证明 A ∖ B ⊆ A ∩ Bᶜ 和 A ∩ Bᶜ ⊆ A ∖ B。',
    '两步，分别证明 $A\\setminus B\\subseteq A\\cap B^c$ 和 $A\\cap B^c\\subseteq A\\setminus B$。',
  ],
  [
    '任取 x。由定义，x ∈ A ∖ B 等价于 x ∈ A 且 x ∉ B，等价于 x ∈ A 且 x ∈ Bᶜ，即 x ∈ A ∩ Bᶜ。这串等价关系同时证明两个方向。',
    '任取 $x$。由定义，$x\\in A\\setminus B$ 等价于 $x\\in A$ 且 $x\\notin B$，等价于 $x\\in A$ 且 $x\\in B^c$，即 $x\\in A\\cap B^c$。这串等价关系同时证明两个方向。',
  ],
  [
    '任取 x。x 属于左边等价于“x 在 B 中且不在 A 中，或 x 在 C 中且不在 A 中”。提取共同条件，等价于 x 在 B ∪ C 中且不在 A 中，即 x 属于右边。逐步逆推即可证明反向包含。',
    '任取 $x$。$x$ 属于左边等价于“$x$ 在 $B$ 中且不在 $A$ 中，或 $x$ 在 $C$ 中且不在 $A$ 中”。提取共同条件，等价于 $x$ 在 $B\\cup C$ 中且不在 $A$ 中，即 $x$ 属于右边。逐步逆推即可证明反向包含。',
  ],
  [
    '任取 x。x ∈ A ∖ (B ∪ C) 当且仅当 x ∈ A、x ∉ B 且 x ∉ C，也即 x 同时属于 A ∖ B 和 A ∖ C，故两集合相等。',
    '任取 $x$。$x\\in A\\setminus(B\\cup C)$ 当且仅当 $x\\in A$、$x\\notin B$ 且 $x\\notin C$，也即 $x$ 同时属于 $A\\setminus B$ 和 $A\\setminus C$，故两集合相等。',
  ],
  ['1、1/2、1/3、1/4。', '1、$\\frac{1}{2}$、$\\frac{1}{3}$、$\\frac{1}{4}$。'],
  ['按 n = 1、2、3、4 的顺序代入。', '按 $n=1,2,3,4$ 的顺序代入。'],
  [
    '{∅, {1}, {2}, {3}, {1,2}, {1,3}, {2,3}, {1,2,3}}',
    '$\\{\\emptyset,\\{1\\},\\{2\\},\\{3\\},\\{1,2\\},\\{1,3\\},\\{2,3\\},\\{1,2,3\\}\\}$',
  ],
  [
    '三个元素各有选或不选两种状态，共有 2³ = 8 个子集。',
    '三个元素各有选或不选两种状态，共有 $2^3=8$ 个子集。',
  ],
  ['ϕ(A) = 10⁻² + 10⁻⁴ + 10⁻⁶ = 0.010101。', '$\\phi(A)=10^{-2}+10^{-4}+10^{-6}=0.010101$。'],
  [
    'Ψ(0) = {n ∈ ℤ⁺ ∣ qₙ < 0}，Ψ(1) = {n ∈ ℤ⁺ ∣ qₙ < 1}。',
    '$\\Psi(0)=\\{n\\in\\mathbb{Z}^+\\mid q_n<0\\}$，$\\Psi(1)=\\{n\\in\\mathbb{Z}^+\\mid q_n<1\\}$。',
  ],
  ['例如 f(x) = 1 和 g(x) = 2。', '例如 $f(x)=1$ 和 $g(x)=2$。'],
  [
    '按题干写出的映射方向 ℝ → ℕ，两函数对任意实数都给出自然数。',
    '按题干写出的映射方向 $\\mathbb{R}\\to\\mathbb{N}$，两函数对任意实数都给出自然数。',
  ],
  ['分别代入 5x + 1，得到有理数 1 和 6。', '分别代入 $5x+1$，得到有理数 1 和 6。'],
  ['例如 {2} 和 {1, 2}。', '例如 $\\{2\\}$ 和 $\\{1,2\\}$。'],
  [
    'f(x) 恒等于 2026。另取 g(x) 在 x < 2 时等于 0，在 x ≥ 2 时等于 2026。',
    '$f(x)$ 恒等于 2026。另取 $g(x)$ 在 $x<2$ 时等于 0，在 $x\\ge 2$ 时等于 2026。',
  ],
  ['条件只限制 x ≥ 2 的函数值。', '条件只限制 $x\\ge 2$ 的函数值。'],
  ['例如 x² 和 x² − 1。', '例如 $x^2$ 和 $x^2-1$。'],
  [
    '取 n=2，则 2²=4 是偶数。所以 ∃n∈ℕ P(n)。',
    '取 $n=2$，则 $2^2=4$ 是偶数。所以 $\\exists n\\in\\mathbb{N}\\;P(n)$。',
  ],
  [
    '第二个坐标须满足 0 < y² < 100。C 中 (1/2)² = 1/4，满足条件。只有 D 的第二个坐标为 0，不满足条件。',
    '第二个坐标须满足 $0<y^2<100$。C 中 $(\\frac{1}{2})^2=\\frac{1}{4}$，满足条件。只有 D 的第二个坐标为 0，不满足条件。',
  ],
  [
    '(a) If S is the set of students in MAT102, define f₁ : S → N which maps each person to their student number.',
    '(a) If $S$ is the set of students in MAT102, define $f_1\\colon S\\to\\mathbb{N}$ which maps each person to their student number.',
  ],
  [
    '(b) Define f₂ : Q → Z by f₂(a/b) = a.',
    '(b) Define $f_2\\colon\\mathbb{Q}\\to\\mathbb{Z}$ by $f_2(\\frac{a}{b})=a$.',
  ],
  [
    '(c) Define f₃ : N → N by taking n ∈ N to the nearest prime to n.',
    '(c) Define $f_3\\colon\\mathbb{N}\\to\\mathbb{N}$ by taking $n\\in\\mathbb{N}$ to the nearest prime to $n$.',
  ],
  [
    '(d) Let B be the set of all books, and define f₄ : B → R by taking b ∈ B to its word count.',
    '(d) Let $B$ be the set of all books, and define $f_4\\colon B\\to\\mathbb{R}$ by taking $b\\in B$ to its word count.',
  ],
  [
    '(e) Define f₅ : R → N by f₅(n) = n!.',
    '(e) Define $f_5\\colon\\mathbb{R}\\to\\mathbb{N}$ by $f_5(n)=n!$.',
  ],
  [
    '(f) Define f₆ : N → R by f₆(n) = n!.',
    '(f) Define $f_6\\colon\\mathbb{N}\\to\\mathbb{R}$ by $f_6(n)=n!$.',
  ],
  ['The function g is injective', 'The function $g$ is injective'],
  ['The function h is surjective,', 'The function $h$ is surjective,'],
  [
    'The function r is both an injection and a surjection,',
    'The function $r$ is both an injection and a surjection,',
  ],
  [
    'g is not surjective as there is a "lonely" element in B, which is not the image of an element in A.',
    '$g$ is not surjective as there is a "lonely" element in $B$, which is not the image of an element in $A$.',
  ],
  [
    'c、d 都映到 γ，且 δ 和 ε 都没有原像。',
    '$c$、$d$ 都映到 $\\gamma$，且 $\\delta$ 和 $\\varepsilon$ 都没有原像。',
  ],
  [
    'f(2) = f(−2) = 1/5。又因为所有函数值都为正，−1 没有原像。',
    '$f(2)=f(-2)=\\frac{1}{5}$。又因为所有函数值都为正，$-1$ 没有原像。',
  ],
  [
    '在 (−1,1) 上，f′(x) = 2(1+x²)/(1−x²)² > 0。因此 f 严格递增，从而是单射。',
    "在 $(-1,1)$ 上，$f'(x)=\\frac{2(1+x^2)}{(1-x^2)^2}>0$。因此 $f$ 严格递增，从而是单射。",
  ],
  [
    '取 f(x)=x+1，g(x)=2x，则 (g∘f)(x)=2x+2，而 (f∘g)(x)=2x+1。',
    '取 $f(x)=x+1$，$g(x)=2x$，则 $(g\\circ f)(x)=2x+2$，而 $(f\\circ g)(x)=2x+1$。',
  ],
  [
    'g∘f 有定义，方向为 A → C。仅凭题设不能保证 f∘g 有定义。',
    '$g\\circ f$ 有定义，方向为 $A\\to C$。仅凭题设不能保证 $f\\circ g$ 有定义。',
  ],
  [
    '要定义 f∘g，需使 g 的所有输出都落在 f 的定义域 A 中。',
    '要定义 $f\\circ g$，需使 $g$ 的所有输出都落在 $f$ 的定义域 $A$ 中。',
  ],
  [
    '按 f 从 [0,∞) 映到 ℝ 理解，有左逆 g(y)=y²，没有右逆。',
    '按 $f$ 从 $[0,\\infty)$ 映到 $\\mathbb{R}$ 理解，有左逆 $g(y)=y^2$，没有右逆。',
  ],
  [
    'g(f(x))=x，而 f(g(y))=∣y∣。若陪域也限制为 [0,∞)，则 g 同时是右逆。',
    '$g(f(x))=x$，而 $f(g(y))=|y|$。若陪域也限制为 $[0,\\infty)$，则 $g$ 同时是右逆。',
  ],
  [
    '若 f 从 ℝ 映到 [0,∞)，有右逆 g(y)=√y，没有左逆。',
    '若 $f$ 从 $\\mathbb{R}$ 映到 $[0,\\infty)$，有右逆 $g(y)=\\sqrt{y}$，没有左逆。',
  ],
  [
    'f(g(y))=y，而 f(1)=f(−1)，故没有左逆。若陪域取 ℝ，因负数没有原像，也没有右逆。',
    '$f(g(y))=y$，而 $f(1)=f(-1)$，故没有左逆。若陪域取 $\\mathbb{R}$，因负数没有原像，也没有右逆。',
  ],
  [
    '以 P(2k) 为假设，证明 P(2k+2)。若 10²ᵏ − 1 = 11m，则 10²ᵏ⁺² − 1 = 100(10²ᵏ − 1) + 99 = 11(100m + 9)。',
    '以 $P(2k)$ 为假设，证明 $P(2k+2)$。若 $10^{2k}-1=11m$，则 $10^{2k+2}-1=100(10^{2k}-1)+99=11(100m+9)$。',
  ],
  [
    '图中没有明确限定 k 为偶数，且指数加 2 要乘以 100。也可假设 k 为正偶数，从 P(k) 推出 P(k+2)。',
    '图中没有明确限定 $k$ 为偶数，且指数加 2 要乘以 100。也可假设 $k$ 为正偶数，从 $P(k)$ 推出 $P(k+2)$。',
  ],
  [
    '固定一个任意的正整数 k，假设 P(1) 到 P(k) 都成立，接着证明 P(k+1)。不能预先假设这一串结论对所有 k 已经成立。',
    '固定一个任意的正整数 $k$，假设 $P(1)$ 到 $P(k)$ 都成立，接着证明 $P(k+1)$。不能预先假设这一串结论对所有 $k$ 已经成立。',
  ],
  [
    'F₃ = 2 是偶数。设 F₃ₖ 为偶数，由递推式 F₃ₖ₊₃ = 2F₃ₖ₊₁ + F₃ₖ 也是偶数。归纳得每个正的 3 的倍数下标对应的斐波那契数都为偶数。',
    '$F_3=2$ 是偶数。设 $F_{3k}$ 为偶数，由递推式 $F_{3k+3}=2F_{3k+1}+F_{3k}$ 也是偶数。归纳得每个正的 3 的倍数下标对应的斐波那契数都为偶数。',
  ],
  [
    '13 = 5+8，14 = 5+9，15 = 5+5+5，16 = 8+8，17 = 8+9。',
    '$13=5+8$，$14=5+9$，$15=5+5+5$，$16=8+8$，$17=8+9$。',
  ],
  [
    '上述五个起点均可达。对任意 n ≥ 18，若从 13 到 n−1 都可达，则 n−5 可达，再跳 5 即可到 n。由强归纳法得证。',
    '上述五个起点均可达。对任意 $n\\ge 18$，若从 13 到 $n-1$ 都可达，则 $n-5$ 可达，再跳 5 即可到 $n$。由强归纳法得证。',
  ],
  [
    '从金额 n−1 的一种凑法构造金额 n 的凑法。4 可用两枚 2 分凑出。若有两枚 2 分，用一枚 5 分替代。否则必有 5 分，将其替换为三枚 2 分。每次都恰好多 1 分。',
    '从金额 $n-1$ 的一种凑法构造金额 $n$ 的凑法。4 可用两枚 2 分凑出。若有两枚 2 分，用一枚 5 分替代。否则必有 5 分，将其替换为三枚 2 分。每次都恰好多 1 分。',
  ],
  [
    '选项 D 的 n! 后缺少命题，按现有题面无法确定唯一答案。',
    '选项 D 的 $n!$ 后缺少命题，按现有题面无法确定唯一答案。',
  ],
]);

export function mat102Notation(text: string): string {
  return text.replace(/[^\r\n]+/g, (line) => {
    const original = line.replace(/^\s*\{\{\d+\}\}\s*/, '').trim();
    const replacement = notation.get(original);
    return replacement ? line.replace(original, () => replacement) : line;
  });
}
