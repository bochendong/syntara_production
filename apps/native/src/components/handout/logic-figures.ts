// Match the source paragraph and the original image before replacing a scan.
export const logicScans: Record<string, string> = {
  '53DE0DDA': 'a88a751eda71939029aa7e1d',
  '37FBF44E': 'bf512229c5c57715fb40a9ed',
  '2A59A393': 'df1d2d9558a8a4eaa7028db3',
  '5F1355B7': '67c616fc84d24794d1dc4ae1',
  '726CD2B4': '4798ce7ba75010daf8628c34',
  '162966ED': 'e3a20adc029ed25fbcba6ad4',
  '216D124E': 'f0e25a11961e040db222f44c',
  '57E26650': '830091e0f446b9984ac8c019',
  '66030151': '6d37a5a4e4b0fb11c644e20a',
  '7171C82A': 'd2eb9cc4b836b523e9ddf8cd',
  '6288DB48': '7cf3461c0e852a4c70fc9b8b',
  '49493810': '7936ab4eb31aaf23c7348f3e',
  '2F6DE508': '28cca4d84bb5ebadcd7abf80',
  '2F03F94F': '7936ab4eb31aaf23c7348f3e',
  '65FA7CFF': '226638ea88bbc16bb9404874',
  '347A1B1D': '06316741ccb3b406eea78c8a',
  '61DE18E5': '8c1f33a88fd3d265bb586359',
  '2A4079B4': 'd201d28a52a534e6d15ecaf6',
  '082573E5': 'd57428f5dfb0b66d525f0e45',
  '06C7031A': 'e2ed4436a1832db5fcc26fdd',
  '143B91E5': '766f0d353cd252b77ad82628',
  '0DCFE577': '445c527a116d5d3c42e10032',
  '6A95892B': '2f62a13f2e39f504f1cbb292',
  '0D7C7EB0': '51d305c0ac0bc5e3fc31e231',
  '76CB7FA4': '2f62a13f2e39f504f1cbb292',
  '4C20A66B': '37bea04ab199aa96225514b9',
  '3C64D733': '292f4c960463ddfe00ba2b95',
  '1836A899': 'f8cd4edcd477ac0479c540d4',
  '5C3786E0': 'e3f6ddb2b77e027acc8a6896',
  '384081B6': 'f8cd4edcd477ac0479c540d4',
  '2F786635': '9047b6ab66aeed99b8bf35aa',
  '6050A8AC': 'f27a342e05dbdaea433a8d59',
  '0253BA70': '753320c37894449b88c8da47',
  '64123169': '79e730a33e164fcc2b9d1a99',
  '4E7C19FD': '8a82a0ec7b9f6dd00615fd7a',
  '70528FC6': 'fc8aba09057cdda655a2964c',
  '1592C47D': '705af4ea8db12ab3071fb76f',
  '19116EC6': '9fa11e2e189c785885e65c8b',
  '28B2A7C2': 'd1d187fff29e3d8bf9923f6d',
  '4C42BE57': 'c0f09ac33e67e0e882d02e84',
  '69F70610': 'a13d6497f3a6b557433ec152',
  '6DEDD1F6': '378a4401848da47052c3e46b',
  '51CBB682': '677e4aa61949d0df894ff6cb',
  '30992735': 'f5eef37082676e1eab6b2235',
  '0B96A57B': '983dba5c5e93df4ef5b46dad',
  '1E2730E9': '3ea5335ef9c157458b596890',
  '6E5A0864': 'dca091f061f3999d2f93f55f',
  '2A56D3A9': 'c2f9658953471ea09ac51591',
  '5768594D': 'e48eb327180b7ed28dbae350',
  '40656F06': '3c29797af7a8fe2da220542e',
  '0183DD5E': '4b6dd1ef06076f24f402b683',
  '20EA7875': '3d79b3e0fbe3e4e357257282',
  '310202FA': '5750fd1e0326b916503b854b',
  '0DCC784C': '2a34d14b9438e4412e79ec6d',
};

// Keep the short answer or selected option, with the original working below it.
export const logicDerivations = new Set([
  '6A95892B',
  '4C20A66B',
  '3C64D733',
  '6050A8AC',
  '4E7C19FD',
  '0B96A57B',
  '1E2730E9',
  '6E5A0864',
  '5768594D',
  '40656F06',
]);

const paritySolution = String.raw`(i) **Solution** English: For all integers $m$, there exists an integer $n$ such that $m+n$ is even. The statement is true.

Fix $m\in\mathbb Z$. If $m$ is even, then choose $n=0$ so that $m+n=m$ is even. If $m$ is odd, choose $n=1$. Then by the definition of odd there exists an integer $k$ so that $m+n=(2k+1)+1=2(k+1)$, and so $m+n$ is even.

**Rubric**
• 1 point for the English statement.
• 3 points for the argument.
• 1 point for overall writing quality.

(ii) **Solution** English: There exists an integer $m$ such that for all integers $n$, $m+n$ is even. This statement is false.

We will prove the negation: $\forall m\in\mathbb Z,\exists n\in\mathbb Z,m+n$ is odd. Fix $m\in\mathbb Z$. If $m$ is even, then choose $n=1$ so that $m+n$ is odd. If $m$ is odd, then choose $n=0$ so that $m+n$ is odd.

Alternatively, suppose for a contradiction that such a number $m$ exists. This in turn means that both $m+0=m$ and $m+1$ are even numbers. In the former case, we get that $m$ must be an even number, which contradicts the latter case.

**Rubric**
• 1 point for the English statement.
• 3 points for the argument.
• 1 point for overall writing quality.`;

const contrapositive = String.raw`这两个命题是逻辑等价的。
根据条件命题的定义，$P(x)\to Q(x)$ 等价于 $\sim P(x)\lor Q(x)$。因此，原命题可以写为
$$\forall x,(P(x)\to Q(x))\equiv\forall x,(\sim P(x)\lor Q(x))$$
同样地，逆否命题 $\sim Q(x)\to\sim P(x)$ 可以写成 $\sim(\sim Q(x))\lor\sim P(x)$，即
$$\forall x,(\sim Q(x)\to\sim P(x))\equiv\forall x,(Q(x)\lor\sim P(x))$$`;

export const logicFigures: Record<string, Record<string, string>> = {
  'MAT102-01': {
    '6288DB48': String.raw`| $P$ | $Q$ | $(P\lor Q)\land\sim(P\land Q)$ | $\sim(P\leftrightarrow Q)$ |
| --- | --- | --- | --- |
| T | T | F | F |
| T | F | T | T |
| F | T | T | T |
| F | F | F | F |`,
  },
  'MAT102-02': {
    '49493810': paritySolution,
    '2F6DE508': String.raw`(i) **Solution** Set $A=\{1\}$. It’s not too hard to see that by setting $y=1$ (or any number larger than 1) we get that $x\le 1$ for all $x\in A$.
**Rubric**
• 1 point for a correct example.
• 1 point for a correct argument that the example is in fact bounded above.

(ii) **Solution** There are no sets $A$ with a unique upper bound. Indeed, suppose that $A$ is a set which is bounded above, and that $y$ is an upper bound for $A$. Then for all $x\in A$, $x\le y\le y+1$, and so $y+1$ is also an upper bound for $A$. Since $y\ne y+1$, the set $A$ has at least two upper bounds.
**Rubric**
• 1 point for correctly identifying that there are no such sets with unique upper bounds.
• 4 points for a correct argument behind why upper bounds are not unique.
• 1 point for a well written argument.

(iii) **Solution** A set $A\subset\mathbb R$ is bounded below if there exists $y\in\mathbb R$ such that for all $x\in A$, $x\ge y$.
**Rubric**
• 2 points for a correct statement.`,
  },
  'MAT102-03': {
    '2F03F94F': paritySolution,
    '65FA7CFF': String.raw`取 $y=-x+1$。
则
$$x+y=x+(-x+1)=1>0.$$
因为无论 $x$ 取什么值，总能找到这样一个 $y$，所以命题 **True**。`,
    '347A1B1D': String.raw`取 $y=x-1$。
则
$$x-y=x-(x-1)=1>0.$$
因此对每个 $x$ 都存在满足条件的 $y$。命题 **True**。`,
    '61DE18E5': String.raw`取 $x=2,y=1$。
则
$$x-y=2-1=1>0.$$
所以命题成立。命题 **True**。`,
    '2A4079B4': String.raw`1. 设 $x\in\mathbb N,y\in\mathbb N$。
根据定义，$x\ge 1,\ y\ge 1$。
2. 因此
$$x+y\ge 1+1=2.$$
3. 显然 $x+y>0$ 对所有 $x,y\in\mathbb N$ 都成立。`,
    '082573E5': String.raw`假设存在这样的 $y$。考虑 $x=-y-1$。
则
$$x+y=(-y-1)+y=-1<0,$$
与条件矛盾。
因此不存在这样的 $y$。命题 **False**。`,
    '06C7031A': String.raw`**Solution.** Proof by contradiction.
Assume that there are integers $n,m$ such that $n\cdot m\cdot(n-m)=1011083$. Let us consider the following cases.

**Case 1.** If one of $n,m$ is an even integer, then the product $n\cdot m\cdot(n-m)$ is also an even number. Therefore, it cannot be equal to an odd number $1011083$.

**Case 2.** If both $n$ and $m$ are odd integers, then $(n-m)$ is even, and, hence, the product cannot be equal to an odd number $1011083$.
This is a contradiction.`,
    '143B91E5': String.raw`**Solution.** Let us use the *proof by contradiction*. Assume that there exist natural numbers $x$ and $y$ such that they satisfy the equation
$$x^2=5+9y^2.$$
It follows that $x^2-9y^2=5$, and $(x-3y)(x+3y)=5$. Note that $x+3y\in\mathbb N$. In particular, $x+3y>0$. Since the product $(x-3y)(x+3y)>0$ and the second factor is positive, we have that $x-3y>0$, that is $x-3y\in\mathbb N$. Clearly, $x-3y<x+3y$. Since $5$ is a prime number, we have that $x-3y=1$ and $x+3y=5$. This implies that $6y=4$ and $y=2/3\notin\mathbb N$, a contradiction.`,
    '0DCFE577': String.raw`**Solution.** Assume that there exist $x,y\in\mathbb N$ such that
$$x^2-3=4y^2.$$
This implies that
$$x^2-4y^2=3$$
$$(x-2y)(x+2y)=3.$$
Note that $x+2y>0$. Therefore, $x-2y>0$. Since $x-2y<x+2y$ we have that
$$x+2y=3$$
$$x-2y=1$$
Solving this system we get $x=2$ and $y=0.5$. This contradicts the assumption that both $x$ and $y$ are natural numbers. The proof is complete.`,
    '6A95892B': String.raw`证明这两个命题是逻辑等价的
$$\forall x,\ P(x)\to Q(x)$$
$$\forall x,\ \sim Q(x)\to\sim P(x)$$
${contrapositive}

**这道题**
其逆否命题是
$$\exists x\in D,\forall y\in C,(\sim Q(x)\to(\sim P(x)\lor\sim P(y)))$$`,
    '0D7C7EB0': String.raw`Let us use the *proof by contrapositive*. We need to prove that if $\frac{x}{1+x^2}=\frac{y}{1+y^2}$ for $x,y\in(0,1)$, then $x=y$.
Indeed,
$$\frac{x}{1+x^2}=\frac{y}{1+y^2}\iff$$
$$x+xy^2=y+yx^2\iff$$
$$(x-y)+(xy^2-yx^2)=0\iff$$
$$(x-y)-xy(x-y)=0\iff$$
$$(x-y)\cdot(1-xy)=0.$$
This implies that either $x=y$ or $xy=1$. We note that both $x,y\in(0,1)$, that is, $0<x<1$ and $0<y<1$. It follows that $0<xy<1$. Therefore, $xy\ne1$. Hence, $x=y$, as needed.
The proof is complete.`,
    '76CB7FA4': contrapositive,
    '4C20A66B': String.raw`要使用反证法，你必须假设它的反面并推出矛盾，它的反面是
$$\forall x\in D,\exists y\in C,\sim((P(x)\land P(y))\to Q(x))$$
我们可以将它化简为
$$\forall x\in D,\exists y\in C,((P(x)\land P(y))\land\sim Q(x))$$`,
  },
  'MAT102-04': {
    // Word crops the same board twice. Follow the order of the three
    // section labels in the document and cancel only the nonzero d.
    '1836A899': String.raw`For any $(a,b)\in A$, $(a,b)\sim(a,b)$. Indeed, $ab=ab$.`,
    '5C3786E0': String.raw`If $(a,b)\sim(c,d)$ and $(c,d)\sim(e,f)$, then $(a,b)\sim(e,f)$.
Indeed, $ad=bc$ and $cf=de$. Then
$$adf=bcf=bde.$$
Since $d\ne 0$, $af=be$. Thus $(a,b)\sim(e,f)$.`,
    '384081B6': String.raw`If $(a,b)\sim(c,d)$, then $(c,d)\sim(a,b)$. Indeed, if $(a,b)\sim(c,d)$, then $ad=bc$. Then $cb=da$, so $(c,d)\sim(a,b)$.`,
    '2F786635': String.raw`**(1) Reflexive.** For any $f\in S$, we need to show that $f\sim f$. Indeed, $f(x)-f(x)=0$ (a constant function), so $\sim$ is reflexive.

**(2) Symmetric.** Let $f,g\in S$ such that $f(x)-g(x)=c$, a constant (i.e., $f\sim g$). Clearly, $g(x)-f(x)=-c$, a constant. Thus $g\sim f$, so $\sim$ is symmetric.

**(3) Transitive.** Let $f,g,h\in S$ such that
$$f(x)-g(x)=c_1,\qquad g(x)-h(x)=c_2,$$
where $c_1,c_2$ are constants. Then
$$f(x)-h(x)=(f(x)-g(x))+(g(x)-h(x))=c_1+c_2,$$
which is a constant. Thus $f\sim h$, so $\sim$ is transitive.

Therefore, $\sim$ is an equivalence relation on $S$.`,
    '3C64D733': String.raw`**(3, 6) 和 (6, 9)**
• $|3-6|=3$，满足 $|x-y|<5$。
• $|6-9|=3$，也满足 $|y-z|<5$。
• 但 $|3-9|=6$，不满足 $|x-z|<5$，因此**可以证明这个关系不是传递的**。`,
    '6050A8AC': String.raw`**1. 反身性（Reflexive）**
反身性要求对于所有 $a\in\mathbb N$，必须有 $a\sim a$，即 $a^2+a^2>4$。
我们来看 $a\sim a$ 是否成立。
• 当 $a=1$ 时，$1^2+1^2=2$，显然不大于 4，所以 $1\nsim1$，这说明这个关系**不是反身的**。

**2. 传递性（Transitive）**
传递性要求如果 $a\sim b$ 且 $b\sim c$，那么必须有 $a\sim c$。
举个反例。假设 $a=1,\ b=2,\ c=1$，我们来看
• $a^2+b^2=1^2+2^2=5$，满足 $a\sim b$。
• $b^2+c^2=2^2+1^2=5$，满足 $b\sim c$。
• 但 $a^2+c^2=1^2+1^2=2$，不满足 $a\sim c$。
因此传递性不总是成立，所以这个关系**不是传递的**。

**3. 对称性（Symmetric）**
对称性要求如果 $a\sim b$，那么必须有 $b\sim a$。
由于 $a^2+b^2=b^2+a^2$ 对称成立，所以如果 $a\sim b$，那么 $b\sim a$ 也必然成立。因此，这个关系**具有对称性**。`,
  },
  'MAT102-05': {
    '2BA2C891': String.raw`由函数值的定义，令 $y=f(x)\in B$。
因为 $f$ 是双射，故对每个 $y\in B$ 存在且仅存在一个 $a\in A$ 使得 $f(a)=y$。逆函数 $f^{-1}$ 就是把这个 $y$ 送回到该唯一的 $a$。

现在对我们的 $y=f(x)$ 应用逆函数定义：
$$f^{-1}(f(x))=f^{-1}(y)=a,$$
其中 $a$ 是满足 $f(a)=y=f(x)$ 的唯一元素。由“唯一性”，这个 $a$ 必须就是 $x$。故
$$f^{-1}(f(x))=x.$$

取任意 $x\in B$。因为 $f$ 是**满射**，存在 $a\in A$ 使得 $f(a)=x$。由逆函数的定义，$f^{-1}(x)$ 就是这个把 $x$ 送回的唯一元素，也即 $f^{-1}(x)=a$。于是
$$f(f^{-1}(x))=f(a)=x.$$
两式均证毕，故
$$f^{-1}\circ f=\mathrm{id}_A,\qquad f\circ f^{-1}=\mathrm{id}_B.$$`,
    '0253BA70': String.raw`$$f'(x)=\frac{2(1+x^2)}{(1-x^2)^2}>0\qquad\text{for }-1<x<1.$$`,
    '64123169': String.raw`The **composition** of $g$ with $f$, denoted as $g\circ f$, is the function from $A$ to $C$, given by
$$g\circ f(x)=g(f(x))\qquad\text{for }x\in A.$$`,
    '4E7C19FD': String.raw`Consider the functions $f,g:\mathbb R\to\mathbb R$, given by
$$f(x)=\frac{1}{1+x^2}\qquad\mathrm{and}\qquad g(x)=e^x.$$
If we compose $g$ with $f$, we obtain the function
$$g\circ f(x)=g(f(x))=g\left(\frac{1}{1+x^2}\right)=e^{\frac{1}{1+x^2}}.$$
We can also compose $f$ with $g$ (i.e., apply $g$ first), to get
$$f\circ g(x)=f(g(x))=f(e^x)=\frac{1}{1+(e^x)^2}.$$
As we can see, $g\circ f\ne f\circ g$, which means that when we compose two functions, **the order of composing matters**.`,
    '70528FC6': String.raw`设 $g$ 单射。任取 $x_1,x_2\in A$ 且满足
$$f(x_1)=f(x_2).$$
则
$$g(x_1)=3[f(x_1)]^2+1=3[f(x_2)]^2+1=g(x_2).$$
由 $g$ 的单射性，得 $x_1=x_2$。因此由定义，$f$ 是单射。$\square$`,
  },
  'MAT102-07': {
    '53DE0DDA': String.raw`*Proof.* For the sake of contradiction, assume that $\sqrt2$ is rational and write $\sqrt2=p/q$ where $\gcd(p,q)=1$, that is, $p/q$ is in lowest terms. Hence $q\sqrt2=p$ and by squaring both sides we get
$$2q^2=p^2.$$
Notice that $2q^2$ is even, and so therefore $p^2$ must also be even. By Example 3.15 we know that $p$ is therefore also even, so $p=2k$ for some $k\in\mathbb N$. Substituting this back into our equation, we get
$$2q^2=(2k)^2=4k^2\quad\Leftrightarrow\quad q^2=2k^2$$
so that similarly, $q^2$ is even. This implies that $q$ is even, so $q=2\ell$. However, this is a contradiction. We assumed that $p$ and $q$ were written in lowest terms, but have demonstrated that both are even. Hence $\sqrt2$ is not rational and so must be irrational. $\square$`,
    '37FBF44E': String.raw`*Proof.* We prove the claim by contradiction. Assume that $\sqrt7$ is a rational number. Then $\sqrt7=\frac{a}{b}$ for some nonzero integers $a,b$. As $\sqrt7>0$, we may assume that $a,b>0$. Moreover, we assume that $\gcd(a,b)=1$ (namely, $a$ and $b$ are relatively prime), in which case the fraction $\frac{a}{b}$ is said to be in **lowest terms**, or **completely reduced**.

From the equality $\sqrt7=\frac{a}{b}$, we get
$$7=\frac{a^2}{b^2}\qquad\Rightarrow\qquad7b^2=a^2,$$
and hence $7\mid a^2$ (or $7\mid a\cdot a$). By Euclid’s Lemma, $7\mid a$, and hence $a=7n$ for some integer $n$. Replacing $a$ by $7n$ gives
$$7b^2=(7n)^2\quad\Rightarrow\quad7b^2=49n^2\quad\Rightarrow\quad b^2=7n^2,$$
from which we conclude that $7\mid b^2$. Again, by Euclid’s Lemma, we see that $7\mid b$, leading to a contradiction. The fraction $\frac{a}{b}$ was assumed to be in lowest terms, which is inconsistent with our conclusion, that both $a$ and $b$ are divisible by 7.

Consequently, our initial assumption must be false, and thus $\sqrt7\notin\mathbb Q$. $\square$`,
    '1592C47D': String.raw`We know $d$ divides both $a$ and $b$.
Thus we can write $a=dk$ and $b=d\ell$ for some integers $k,\ell$.
Adding $a$ and $b$ results in the following:
$$a+b=dk+d\ell=d(k+\ell).$$
Therefore $d$ divides $a+b$, as required.`,
    '19116EC6': String.raw`**SOLUTION.** By definition, $x=\gcd(25,5x+4)$ must evenly divide $25$, and $x>0$. Let us list all possible positive divisors of $25$: $1$, $5$ and $25$.
If $x=1$, then $\gcd(25,5+4)=\gcd(25,9)=1$.
If $x=5$, then $\gcd(25,5\cdot5+4)=\gcd(25,29)\ne5$.
If $x=25$, then $\gcd(25,5\cdot25+4)=\gcd(25,129)\ne25$.
Therefore, the only value of $x$ for which the equation is true is $x=1$.`,
    '28B2A7C2': String.raw`*Proof.* To prove the proposition, we show that the pairs $(a,b)$ and $(a-kb,b)$ have the same set of (positive) divisors.
• If $d\in\mathbb N$ divides both $a$ and $b$, then both are multiples of $d$. That is, $a=md$ and $b=ld$ for some $m,l\in\mathbb Z$. But then $a-kb=md-kld=(m-kl)d$, and hence $d\mid a-kb$.
• Conversely, if $d\in\mathbb N$ divides both $a-kb$ and $b$, then $a-kb=td$ and $b=ld$ for some $t,l\in\mathbb Z$. Then we have
$$a=kb+td=kld+td=(kl+t)d,$$
which shows that $d\mid a$.`,
    '4C42BE57': String.raw`$$\begin{array}{rcll}
a &=& q_1\underline{b}+\underline{r_1}, & \mathrm{where}\ 0<r_1<|b|\\
b &=& q_2\underline{r_1}+\underline{r_2}, & \mathrm{where}\ 0<r_2<r_1\\
r_1 &=& q_3\underline{r_2}+\underline{r_3}, & \mathrm{where}\ 0<r_3<r_2\\
\vdots &&&\\
r_{n-2} &=& q_n\underline{r_{n-1}}+\mathbf{r_n}, & \mathrm{where}\ 0<r_n<r_{n-1}\\
r_{n-1} &=& q_{n+1}r_n+0. &
\end{array}$$
This algorithm must terminate in finitely many steps, and moreover $\gcd(a,b)=r_n$.`,
    '69F70610': String.raw`If $a,b,q,r\in\mathbb Z$ satisfy $a=qb+r$ then $\gcd(a,b)=\gcd(b,r)$.`,
    '6DEDD1F6': String.raw`*Solution.* Since $\gcd(504,1155)=21\mid42$ we know that a solution exists. We found in Example 6.13 that
$$\begin{array}{rl}1155&=504(2)+147\\ 504&=147(3)+63\\ 147&=63(2)+21\end{array}$$
Write the last line as $21=147+63(-2)$. We now solve each remaining equation for the remainder to find $63=504+147(-3)$ and $147=1155+504(-2)$. Substituting these we get
$$\begin{array}{rl}
21&=147+63(-2)\\
&=147+[504+147(-3)](-2)\\
&=147(7)+504(-2)\\
&=[1155+504(-2)](7)+504(-2)\\
&=1155(7)+504(-16).
\end{array}$$
This is not the desired solution though, so we multiply through by 2 to get
$$504(-32)+1155(14)=42$$
as required. $\blacksquare$`,
    '51CBB682': String.raw`Suppose that $a,b,c\in\mathbb Z$ and $(x_0,y_0)$ satisfy $ax_0+by_0=c$. If $d=\gcd(a,b)\ne0$ then the general solution to the Diophantine equation $ax+by=c$ is given by
$$x=x_0+n\frac b d,\qquad y=y_0-n\frac a d,\qquad\text{for all }n\in\mathbb Z.$$`,
    '30992735': String.raw`**Proof**
Let $S$ be any nonempty subset of $2\mathbb N$.
Since
$$S\subseteq2\mathbb N\subseteq\mathbb Z_{\ge0},$$
by the Well-Ordering Principle, $S$ has a least element.
Since $S$ was an arbitrary nonempty subset of $2\mathbb N$, every nonempty subset of $2\mathbb N$ has a least element.
Therefore, $2\mathbb N$ is **well-ordered**. $\square$`,
  },
  'MAT102-08': {
    '2A59A393': String.raw`**Proof:** Let $a_1,a_2,b_1$ and $b_2$ be arbitrary integers. Assume that $a_1\equiv b_1\pmod{m}$ and $a_2\equiv b_2\pmod{m}$, so from the definitions of congruence and divisibility there exist integers $k$ and $\ell$ such that $a_1-b_1=km$ and $a_2-b_2=\ell m$.

*For part 1:* We have
$$\begin{array}{rl}
(a_1+a_2)-(b_1+b_2)&=(a_1-b_1)+(a_2-b_2)\\
&=km+\ell m=(k+\ell)m,
\end{array}$$
which implies that $m$ divides $(a_1+a_2)-(b_1+b_2)$, and hence from the definition of congruence we have $a_1+a_2\equiv b_1+b_2\pmod{m}$.

*For part 2:* We have
$$\begin{array}{rl}
(a_1-a_2)-(b_1-b_2)&=(a_1-b_1)-(a_2-b_2)\\
&=km-\ell m=(k-\ell)m,
\end{array}$$
which implies that $m$ divides $(a_1-a_2)-(b_1-b_2)$, and hence from the definition of congruence we have $a_1-a_2\equiv b_1-b_2\pmod{m}$.

*For part 3:* We have
$$\begin{array}{rl}
a_1a_2-b_1b_2&=(b_1+km)(b_2+\ell m)-b_1b_2\\
&=b_1b_2+b_1\ell m+b_2km+k\ell m^2-b_1b_2\\
&=(b_1\ell+b_2k+k\ell m)m,
\end{array}$$
which implies that $m$ divides $a_1a_2-b_1b_2$, and hence from the definition of congruence we have $a_1a_2\equiv b_1b_2\pmod{m}$. $\square$`,
    '0B96A57B': String.raw`**Answer:** An integer is divisible by 5 if and only if it ends with either 5 or 0. Therefore, we have:
$7697\equiv2\pmod5$ (as $7697-2$ is divisible by 5)
$9154\equiv4\pmod5$ (as $9154-4$ is divisible by 5)
By Claim 7.4.3, we get:
$$7697\cdot9154\equiv2\cdot4\equiv8\equiv3\pmod5$$`,
    '1E2730E9': String.raw`**Solution:** Observe that $3^3\equiv27\equiv-1\pmod7$, so from the propositions Congruence Add and Multiply, and Congruence Power, we obtain
$$\begin{array}{rl}
3^{47}&\equiv3^{2+45}\pmod7\\
&\equiv3^2 3^{45}\pmod7\\
&\equiv9(3^3)^{15}\pmod7\\
&\equiv2(-1)^{15}\pmod7\\
&\equiv2(-1)\pmod7\\
&\equiv-2\pmod7\\
&\equiv5\pmod7.
\end{array}$$
Since $0\le5<7$, we conclude from the proposition Congruent To Remainder that the remainder when $3^{47}$ is divided by 7 is equal to 5.`,
    '6E5A0864': String.raw`*Solution.* Note that the last digit $d$ satisfies $d\equiv4^{441}\pmod{10}$. Moreover,
$$4^{441}=(4^3)^{147}=(64)^{147}\equiv4^{147}\pmod{10}.$$
The same trick again gives
$$4^{147}=64^{49}\equiv4^{49}\pmod{10}.$$
Here we need to be a bit more clever. Rather than try to decompose this into $49=7\cdot7$, let's write $49=1+48$ so that
$$\begin{array}{rl}
4^{49}&=4\cdot4^{48}=4\cdot(64)^{16}\equiv4\cdot4^{16}\pmod{10}\\
&\equiv4\cdot(256)^4\pmod{10}\equiv4\cdot6^4\pmod{10}\\
&\equiv4\cdot(36)^2\pmod{10}\equiv4\cdot6\pmod{10}\\
&\equiv4\pmod{10}.
\end{array}$$
Hence the last digit of $4^{441}$ is $4$. $\blacksquare$`,
    '2A56D3A9': String.raw`**Solution:** We apply Claim 7.4.3 repeatedly, to prove the contrapositive. Namely, we show that if $a-3$ is divisible by 7, then so is $a^2+5$ (try to justify each of the following steps).
$$\begin{array}{rl}
 &a-3\equiv0\pmod7\\
\Rightarrow &a\equiv3\pmod7\\
\Rightarrow &a^2\equiv9\equiv2\pmod7\\
\Rightarrow &a^2+5\equiv7\equiv0\pmod7
\end{array}$$`,
    '5768594D': String.raw`首先
$$n!=1\times2\times3\times\cdots\times n$$
因为 $p,q$ 是不同的质数，所以
$$pq\mid n!\iff p\mid n!\ \mathrm{and}\ q\mid n!$$
而一个质数 $p$ 能整除 $n!$，当且仅当 $n\ge p$。
因此，$n!$ 必须同时包含质因数 $p$ 和 $q$。
所以
$$n\ge p\quad\mathrm{and}\quad n\ge q$$
得到
$$\boxed{n=\max(p,q)}$$`,
    '40656F06': String.raw`Since 17 is prime, by Wilson's Theorem,
$$16!\equiv-1\pmod{17}.$$
Since $16!=16\cdot15!$, we have
$$16\cdot15!\equiv-1\pmod{17}.$$
Also, $16\equiv-1\pmod{17}$. Thus,
$$-15!\equiv-1\pmod{17}.$$
Therefore,
$$\boxed{15!\equiv1\pmod{17}}.$$
Hence, the remainder is **1**. $\square$`,
  },
  'MAT102-09': {
    '5F1355B7': String.raw`We are going to prove $P(n):n^3+2n$ is divisible by 3 by mathematical induction.
**Base Case:** $n=1$. By the definition, we have
$$1^3+2(1)=1+2=3$$
Clearly, 3 is divisible by 3. Hence, the base case holds.
**Induction Hypothesis:** Let $k\in\mathbb N$, and assume $P(k)$ is true. Explicitly, we assume that
$$P(k):k^3+2k\text{ is divisible by }3$$
which means there exists some integer $m$ such that
$$k^3+2k=3m$$
**Induction Step:** Now, we want to prove that $P(k+1)$ is true, i.e.
$$P(k+1):(k+1)^3+2(k+1)\text{ is divisible by }3$$
Consider the expression for $(k+1)^3+2(k+1)$:
$$\begin{array}{rl}
(k+1)^3+2(k+1)&=(k^3+3k^2+3k+1)+2k+2\\
&=(k^3+2k)+3k^2+3k+3\\
&=3m+3(k^2+k+1)\ \text{(by I.H.)}\\
&=3(m+k^2+k+1)
\end{array}$$
Since $3(m+k^2+k+1)$ is divisible by 3, $P(k+1)$ is true, completing the induction. $\square$`,
    '726CD2B4': String.raw`We are going to prove $P(n):a_n=n^3-n+1$ by mathematical induction.
**Base Case:** $n=1$. By the definition of the sequence, we have
$$a_1=1.$$
The right-hand side (RHS) is
$$1^3-1+1=1.$$
Hence, the base case holds.
**Induction Hypothesis:** Let $k\in\mathbb N$, and assume $P(k)$ is true. Explicitly, we assume that
$$P(k):a_k=k^3-k+1.$$
**Induction Step:** Now, we want to prove that $P(k+1)$ is true, i.e.
$$P(k+1):a_{k+1}=(k+1)^3-(k+1)+1.$$
Consider the expression for $a_{k+1}$:
$$\begin{array}{rl}
a_{k+1}&=a_k+3k(k+1)\quad\text{(by the recursive definition)}\\
&=(k^3-k+1)+3k(k+1)\quad\text{(by I.H.)}\\
&=k^3-k+1+3k^2+3k\\
&=k^3+3k^2+2k+1.
\end{array}$$
Now, expand the right-hand side of the formula for $P(k+1)$:
$$\begin{array}{rl}
(k+1)^3-(k+1)+1&=(k^3+3k^2+3k+1)-k-1+1\\
&=k^3+3k^2+2k+1.
\end{array}$$
Thus,
$$a_{k+1}=(k+1)^3-(k+1)+1,$$
and $P(k+1)$ is true, completing the induction. $\square$`,
    '162966ED': String.raw`The **predicate** we will prove is
$$P(n):f_n=\frac{(\frac{1+\sqrt5}{2})^n-(\frac{1-\sqrt5}{2})^n}{\sqrt5}.$$
We require two **base cases**: one for $n=1$, and one for $n=2$. These can be checked by simple calculations:
$$\frac{(\frac{1+\sqrt5}{2})^1-(\frac{1-\sqrt5}{2})^1}{\sqrt5}
=\frac{\frac{1+\sqrt5}{2}-\frac{1-\sqrt5}{2}}{\sqrt5}
=\frac{\sqrt5}{\sqrt5}=1=f_1$$
$$\frac{(\frac{1+\sqrt5}{2})^2-(\frac{1-\sqrt5}{2})^2}{\sqrt5}
=\frac{\frac{6+2\sqrt5}{4}-\frac{6-2\sqrt5}{4}}{\sqrt5}
=\frac{\sqrt5}{\sqrt5}=1=f_2$$`,
    '216D124E': String.raw`For the induction step, let $k\ge2$ and assume $P(1),P(2),\ldots,P(k)$ hold. Consider $f_{k+1}$. By the recursive definition, we have
$$f_{k+1}=f_k+f_{k-1}$$
$$=\frac{(\frac{1+\sqrt5}{2})^k-(\frac{1-\sqrt5}{2})^k}{\sqrt5}
+\frac{(\frac{1+\sqrt5}{2})^{k-1}-(\frac{1-\sqrt5}{2})^{k-1}}{\sqrt5}\quad\text{(by I.H.)}$$
$$=\frac{(\frac{1+\sqrt5}{2})^k+(\frac{1+\sqrt5}{2})^{k-1}}{\sqrt5}
-\frac{(\frac{1-\sqrt5}{2})^k+(\frac{1-\sqrt5}{2})^{k-1}}{\sqrt5}$$
$$=\frac{(\frac{1+\sqrt5}{2})^{k-1}(\frac{1+\sqrt5}{2}+1)}{\sqrt5}
-\frac{(\frac{1-\sqrt5}{2})^{k-1}(\frac{1-\sqrt5}{2}+1)}{\sqrt5}$$
$$=\frac{(\frac{1+\sqrt5}{2})^{k-1}\cdot\frac{6+2\sqrt5}{4}}{\sqrt5}
-\frac{(\frac{1-\sqrt5}{2})^{k-1}\cdot\frac{6-2\sqrt5}{4}}{\sqrt5}$$
$$=\frac{(\frac{1+\sqrt5}{2})^{k-1}(\frac{1+\sqrt5}{2})^2}{\sqrt5}
-\frac{(\frac{1-\sqrt5}{2})^{k-1}(\frac{1-\sqrt5}{2})^2}{\sqrt5}$$
$$=\frac{(\frac{1+\sqrt5}{2})^{k+1}}{\sqrt5}
-\frac{(\frac{1-\sqrt5}{2})^{k+1}}{\sqrt5}\quad\blacksquare$$`,
    '57E26650': String.raw`**Base Case**
For binary strings of lengths 1 and 2:
• **Length 1:** A single character (either ‘0’ or ‘1’) trivially begins and ends with the same character. There are no substrings, so the count of $\{01,10\}$ substrings is zero (even). The property holds.
• **Length 2:** There are four possible binary strings of length 2:
– 00: Begins and ends with the same character, contains 0 occurrences of $\{01,10\}$.
– 11: Begins and ends with the same character, contains 0 occurrences of $\{01,10\}$.
– 01: Begins and ends with different characters, contains 1 occurrence of $\{01\}$.
– 10: Begins and ends with different characters, contains 1 occurrence of $\{10\}$.

In all cases, the property holds: the binary string begins and ends with the same character if and only if it has an even number (0) of $\{01,10\}$ substrings.`,
    '66030151': String.raw`**Inductive Hypothesis**
Assume that for a binary string $s$ of length $n$, the property holds: $s$ begins and ends with the same character **if and only if** $s$ contains an even number of $\{01,10\}$ substrings.`,
    '7171C82A': String.raw`**Inductive Step**
Now we need to prove that the property holds for a binary string of length $n+1$.
Consider a binary string $t$ of length $n+1$, which can be formed by adding one character (either ‘0’ or ‘1’) to the end of a binary string $s$ of length $n$.

• Let $t=s0$ (appending ‘0’ to $s$).
– If $s$ ends in ‘0’, appending ‘0’ to $s$ does not introduce any new $\{01,10\}$ substrings, so the count of $\{01,10\}$ substrings remains the same.
– If $s$ ends in ‘1’, appending ‘0’ to $s$ introduces exactly one new $\{10\}$ substring, toggling the parity (even/odd count) of the $\{01,10\}$ substrings.

• Let $t=s1$ (appending ‘1’ to $s$).
– If $s$ ends in ‘1’, appending ‘1’ to $s$ does not introduce any new $\{01,10\}$ substrings, so the count of $\{01,10\}$ substrings remains the same.
– If $s$ ends in ‘0’, appending ‘1’ to $s$ introduces exactly one new $\{01\}$ substring, toggling the parity of the $\{01,10\}$ substrings.

In both cases, appending a character to $s$ either maintains or toggles the parity of the number of $\{01,10\}$ substrings depending on whether it changes the ending character of $s$. Thus, the parity of $\{01,10\}$ substrings in $t$ will be even if and only if $t$ begins and ends with the same character.`,
  },
  'PHL245-01': {
    '0183DD5E': String.raw`| $P$ | $Q$ | $W$ |
| --- | --- | --- |
| F | F | T |`,
    '20EA7875': String.raw`| $P$ | $Q$ | $R$ | $S$ | $W$ |
| --- | --- | --- | --- | --- |
| F | F | F | F | T |`,
  },
  'PHL245-04': {
    '310202FA': String.raw`**BASIC RULES:**
$$\begin{array}{lll}
\dfrac{\square}{\square}:\mathrm R &
\dfrac{\substack{\textstyle \square\to\triangle\\\textstyle \square}}{\triangle}:\mathrm{MP} &
\dfrac{\substack{\textstyle \square\to\triangle\\\textstyle \sim\triangle}}{\sim\square}:\mathrm{MT}\\
\rule{0pt}{2.55em}\dfrac{\square}{\sim\sim\square}:\mathrm{DN} &
\dfrac{\sim\sim\square}{\square}:\mathrm{DN} &
\dfrac{\substack{\textstyle \square\lor\triangle\\\textstyle \sim\triangle}}{\square}:\mathrm{MTP}\\
\rule{0pt}{2.55em}\dfrac{\substack{\textstyle \square\lor\triangle\\\textstyle \sim\square}}{\triangle}:\mathrm{MTP} &
\dfrac{\square}{\square\lor\triangle}:\mathrm{ADD} &
\dfrac{\square}{\triangle\lor\square}:\mathrm{ADD}\\
\rule{0pt}{2.55em}\dfrac{\square\land\triangle}{\square}:\mathrm{SL} &
\dfrac{\square\land\triangle}{\triangle}:\mathrm{SR} &
\dfrac{\substack{\textstyle \square\\\textstyle \triangle}}{\square\land\triangle}:\mathrm{ADJ}\\
\rule{0pt}{2.55em}\dfrac{\substack{\textstyle \square\\\textstyle \triangle}}{\triangle\land\square}:\mathrm{ADJ} &
\dfrac{\square\leftrightarrow\triangle}{\square\to\triangle}:\mathrm{BC} &
\dfrac{\square\leftrightarrow\triangle}{\triangle\to\square}:\mathrm{BC}\\
\rule{0pt}{2.55em}\dfrac{\substack{\textstyle \square\to\triangle\\\textstyle \triangle\to\square}}{\square\leftrightarrow\triangle}:\mathrm{CB} &
\dfrac{\substack{\textstyle \square\to\triangle\\\textstyle \triangle\to\square}}{\triangle\leftrightarrow\square}:\mathrm{CB} &
\end{array}$$
**DERIVED RULES:**
$$\begin{array}{lll}
\dfrac{\sim(\square\land\triangle)}{\sim\square\lor\sim\triangle}:\mathrm{DM} &
\dfrac{\sim(\square\lor\triangle)}{\sim\square\land\sim\triangle}:\mathrm{DM} &
\dfrac{\sim(\square\leftrightarrow\triangle)}{\square\leftrightarrow\sim\triangle}:\mathrm{NB}\\
\rule{0pt}{2.55em}\dfrac{\square\leftrightarrow\sim\triangle}{\sim(\square\leftrightarrow\triangle)}:\mathrm{NB} &
\dfrac{\neg(\square\to\triangle)}{\square\land\neg\triangle}:\mathrm{NC} &
\dfrac{\square\to\triangle}{\sim\square\lor\triangle}:\mathrm{CDJ}\\
\rule{0pt}{2.55em}\dfrac{\substack{\textstyle \square\to\triangle\\\textstyle \sim\square\to\triangle}}{\triangle}:\mathrm{SC} &&
\end{array}$$`,
    '0DCC784C': String.raw`| Modus Ponens (MP or mp) | Modus Tollens (MT or mt) |
| --- | --- |
| $\dfrac{\begin{array}{c}(\phi\to\psi)\\ \phi\end{array}}{\psi}$ | $\dfrac{\begin{array}{c}(\phi\to\psi)\\ \sim\psi\end{array}}{\sim\phi}$ |
| **Double Negation (DN or dn)** | **Repetition (R or r)** |
| $\dfrac{\phi}{\sim\sim\phi}\qquad\dfrac{\sim\sim\phi}{\phi}$ | $\dfrac{\phi}{\phi}$ |
| **Simplification (S/SL/SR or s/sl/sr)** | **Adjunction (ADJ or adj)** |
| $\dfrac{\phi\land\psi}{\phi}\qquad\dfrac{\phi\land\psi}{\psi}$ | $\dfrac{\begin{array}{c}\phi\\ \psi\end{array}}{\phi\land\psi}$ |
| **Addition (ADD or add)** | **Modus Tollendo Ponens (MTP or mtp)** |
| $\dfrac{\phi}{\phi\lor\psi}\qquad\dfrac{\psi}{\phi\lor\psi}$ | $\dfrac{\begin{array}{c}\phi\lor\psi\\ \sim\phi\end{array}}{\psi}\qquad\dfrac{\begin{array}{c}\phi\lor\psi\\ \sim\psi\end{array}}{\phi}$ |
| **Biconditional-Conditional (BC or bc)** | **Conditional-Biconditional (CB or cb)** |
| $\dfrac{\phi\leftrightarrow\psi}{\phi\to\psi}\qquad\dfrac{\phi\leftrightarrow\psi}{\psi\to\phi}$ | $\dfrac{\begin{array}{c}\phi\to\psi\\ \psi\to\phi\end{array}}{\phi\leftrightarrow\psi}$ |`,
  },
};
