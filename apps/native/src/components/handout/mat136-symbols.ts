// Corrected transcriptions for scan-only paragraphs. The same Word anchors
// occur in several documents, so corrections are scoped to a specific lesson.
export const mat136Symbols: Record<string, Record<string, [string, string][]>> = {
  'MAT136-02': {
    '55020028': [[String.raw`{)}^{9}$`, String.raw`{)}^{9}\,dx$`]],
  },
  'MAT136-03': {
    '5B000021': [
      [
        'Why choose Sin?',
        String.raw`Why choose $x=\alpha\sin u$ for $\sqrt{\alpha^2-x^2}$ with $\alpha>0$?`,
      ],
    ],
    '5B000023': [
      [String.raw`x=a\sin u`, String.raw`x=\alpha\sin u`],
      [String.raw`{a}^{2}`, String.raw`{\alpha}^{2}`],
      [String.raw`}=a\cos u`, String.raw`}=\alpha\cos u`],
      [String.raw`dx=a\cos u`, String.raw`dx=\alpha\cos u`],
    ],
  },
  'MAT136-11': {
    '5B00003B': [['{x}^{2n}}$', String.raw`{x}^{2n}},\quad |x|<1$`]],
    '5B00003E': [['}$。', String.raw`},\quad |x|\le 1$。`]],
  },
};

export const mat136Crops: Record<string, [number, number, number, number]> = {
  '6D882660': [0, 640, 1230, 450],
  '72A5E692': [0, 935, 1230, 326],
  '690F7BD4': [0, 990, 1230, 486],
};

const trigRoots = String.raw`$$\int\sqrt{a^2-x^2}\,dx=\frac x2\sqrt{a^2-x^2}+\frac{a^2}2\arcsin\frac xa+C$$
$$\int\sqrt{a^2+x^2}\,dx=\frac x2\sqrt{a^2+x^2}+\frac{a^2}2\ln\left|x+\sqrt{a^2+x^2}\right|+C$$
$$\int\sqrt{x^2-a^2}\,dx=\frac x2\sqrt{x^2-a^2}-\frac{a^2}2\ln\left|x+\sqrt{x^2-a^2}\right|+C$$`;
const trigIdentities = String.raw`和差公式
$$\cos(\alpha+\beta)=\cos\alpha\cos\beta-\sin\alpha\sin\beta$$
$$\cos(\alpha-\beta)=\cos\alpha\cos\beta+\sin\alpha\sin\beta$$
$$\sin(\alpha\pm\beta)=\sin\alpha\cos\beta\pm\cos\alpha\sin\beta$$
平方关系
$$\sin^2\alpha+\cos^2\alpha=1$$
$$1+\cot^2\alpha=\csc^2\alpha$$
$$1+\tan^2\alpha=\sec^2\alpha$$`;
const halfAngles = String.raw`二倍角公式
$$\sin 2\alpha=2\sin\alpha\cos\alpha$$
$$\cos 2\alpha=1-2\sin^2\alpha$$
半角公式
$$\sin\frac{\alpha}2=\pm\sqrt{\frac{1-\cos\alpha}2}\quad\Rightarrow\quad\sin^2\alpha=\frac{1-\cos 2\alpha}2$$
$$\cos\frac{\alpha}2=\pm\sqrt{\frac{1+\cos\alpha}2}\quad\Rightarrow\quad\cos^2\alpha=\frac{1+\cos 2\alpha}2$$
$$\tan\frac{\alpha}2=\frac{\sin\alpha}{1+\cos\alpha}=\frac{1-\cos\alpha}{\sin\alpha}$$`;
const powerSeries = String.raw`$$\sum_{n=0}^{\infty}a_n=\sum_{n=0}^{\infty}c_n(x-c)^n=c_0+c_1(x-c)+c_2(x-c)^2+\cdots$$`;
const finiteTaylor = String.raw`$$f(x)=\sum_{k=0}^{n}\frac{f^{(k)}(a)}{k!}(x-a)^k+R_n(x)$$`;

export const mat136Figures: Record<string, Record<string, string>> = {
  'MAT136-01': {
    '6D882660': String.raw`Left-hand Sum and Right-hand Sum
$$L_n=\sum_{i=0}^{n-1}f(t_i)\Delta t=f(t_0)\Delta t+f(t_1)\Delta t+\cdots+f(t_{n-1})\Delta t$$
$$R_n=\sum_{i=1}^n f(t_i)\Delta t=f(t_1)\Delta t+f(t_2)\Delta t+\cdots+f(t_n)\Delta t$$
@@figure@@`,
    '72A5E692': String.raw`Definite Integral
Suppose $f$ is continuous for $a\le t\le b$. The definite integral of $f$ from $a$ to $b$, written $\int_a^b f(t)\,dt$, is the limit of the left-hand or right-hand sums with $n$ subdivisions of $[a,b]$ as $n$ gets arbitrarily large.
$$\int_a^b f(t)\,dt=\lim_{n\to\infty}L_n=\lim_{n\to\infty}\sum_{i=0}^{n-1}f(a+i\Delta t)\Delta t$$
$$\int_a^b f(t)\,dt=\lim_{n\to\infty}R_n=\lim_{n\to\infty}\sum_{i=1}^{n}f(a+i\Delta t)\Delta t$$
@@figure@@`,
    '23326E31': String.raw`If the limits of integration are the same, the interval has zero length and contains no area.
$$\int_a^a f(x)\,dx=0$$
For constant $c$, the integral of the product of a constant and a function is equal to the constant multiplied by the integral of the function.
$$\int_a^b cf(x)\,dx=c\int_a^b f(x)\,dx$$
The integral of a sum is the sum of the integrals.
$$\int_a^b [f(x)+g(x)]\,dx=\int_a^b f(x)\,dx+\int_a^b g(x)\,dx$$
The integral of a difference is the difference of the integrals.
$$\int_a^b [f(x)-g(x)]\,dx=\int_a^b f(x)\,dx-\int_a^b g(x)\,dx$$
Although this formula normally applies when $c$ is between $a$ and $b$, the formula holds for all values of $a$, $b$ and $c$ provided $f(x)$ is integrable on the largest interval.
$$\int_a^b f(x)\,dx=\int_a^c f(x)\,dx+\int_c^b f(x)\,dx$$
The variable does not matter.
$$\int_a^b f(x)\,dx=\int_a^b f(t)\,dt$$`,
    '2448AD54': String.raw`E
取的时间间隔是 $\frac12$，从 $2$ 到 $4$ 分成 $4$ 个小矩形，用右端点：
$$R_4=\frac12\left(6\sqrt{2.5}+6\sqrt3+6\sqrt{3.5}+6\sqrt4\right)$$
因此选最后一个。`,
    '166A1387': String.raw`$\Delta x=2$
$$\int_{30}^{38}\sqrt{x}\,dx\approx L_4=2\sum_{i=0}^{3}\sqrt{30+2i}=2(\sqrt{30}+\sqrt{32}+\sqrt{34}+\sqrt{36})$$
$$\int_{30}^{38}\sqrt{x}\,dx\approx R_4=2\sum_{i=1}^{4}\sqrt{30+2i}=2(\sqrt{32}+\sqrt{34}+\sqrt{36}+\sqrt{38})$$
$\sqrt x$ 递增，用左端点会低估。若函数递减，用左端点会高估。`,
    '4C6C1FE6': String.raw`令 $f(x)=\frac{x}{1+x^4}$，$\Delta x=\frac{b-a}{n}$。
$$\int_a^b\frac{x}{1+x^4}\,dx=\lim_{n\to\infty}\sum_{i=1}^n f(a+i\Delta x)\Delta x$$`,
    '5B00005C': String.raw`$$F'(x)=\lim_{h\to0}\frac{F(x+h)-F(x)}{h}$$
$$=\lim_{h\to0}\frac{\int_a^{x+h}f(t)\,dt-\int_a^x f(t)\,dt}{h}=\lim_{h\to0}\frac1h\int_x^{x+h}f(t)\,dt$$
那么为什么这个极限等于 $f(x)$ 呢？
设 $f$ 在 $x$ 和 $x+h$ 之间的最小值是 $m_h$，最大值是 $M_h$。当 $h>0$ 时，
$$hm_h\le\int_x^{x+h}f(t)\,dt\le hM_h$$
当 $h<0$ 时两个不等号反向。两种情况都有
$$m_h\le\frac1h\int_x^{x+h}f(t)\,dt\le M_h$$
由于 $f$ 连续，$h\to0$ 时 $m_h,M_h$ 都趋于 $f(x)$。因此 $F'(x)=f(x)$。`,
    '7A421643': String.raw`$$g'(x)=3\frac{(3x)^2-1}{(3x)^2+1}-2\frac{(2x)^2-1}{(2x)^2+1}$$
$$=3\frac{9x^2-1}{9x^2+1}-2\frac{4x^2-1}{4x^2+1}$$`,
    '6E6BB4DE': String.raw`$$F(x)=\int_{x^4}^0\cos(-t^2)\,dt$$
可以看成 $F(x)=\int_{u(x)}^{v(x)}f(t)\,dt$，其中 $u(x)=x^4$，$v(x)=0$，$f(t)=\cos(-t^2)$。
套用公式，
$$F'(x)=0-4x^3\cos(-x^8)=-4x^3\cos(x^8)$$
再对 $G(x)=x^3 F(x)$ 用乘积法则，
$$G'(x)=3x^2\int_{x^4}^0\cos(-t^2)\,dt-4x^6\cos(x^8)$$`,
  },
  'MAT136-02': {
    '5009D7C4': String.raw`The first step is to choose an expression for $u$. We choose $u=3x^2+4$ because then $du=6x\,dx$, and we already have $du$ in the integrand. Write the integral in terms of $u$.
$$\int 6x(3x^2+4)^4\,dx=\int u^4\,du$$
Remember that $du=u'(x)\,dx$, regardless of what is inside the integrand. Now we can evaluate the integral with respect to $u$.
$$\int u^4\,du=\frac{u^5}5+C=\frac{(3x^2+4)^5}5+C$$`,
    '31D9EC8D': String.raw`We set $u=\cos t$, then $du=-\sin t\,dt$. Hence
$$\int\frac{\sin t}{\cos^3t}\,dt=-\int u^{-3}\,du=\frac12u^{-2}+C$$
Therefore
$$\int\frac{\sin t}{\cos^3t}\,dt=\frac{1}{2\cos^2t}+C$$`,
  },
  'MAT136-03': {
    '4AF51285': [trigIdentities, halfAngles].join('\n'),
    '01C8ED35': String.raw`上一问，$\sqrt{\alpha^2-x^2}$，我们选择 $x=\alpha\sin u$，因此这一问，我们选择
$$x=2\sin u,\quad dx=2\cos u\,du$$
$$\int_0^1\frac{x^2}{\sqrt{4-x^2}}\,dx=\int_0^{\pi/6}\frac{4\sin^2u}{\sqrt{4-4\sin^2u}}\,2\cos u\,du$$
$$=\int_0^{\pi/6}\frac{4\sin^2u}{2\cos u}\,2\cos u\,du=4\int_0^{\pi/6}\sin^2u\,du$$
Since $\sin^2u=\tfrac{1-\cos 2u}2$,
$$4\int_0^{\pi/6}\sin^2u\,du=2\int_0^{\pi/6}(1-\cos2u)\,du$$
$$=2\left[u-\tfrac12\sin2u\right]_0^{\pi/6}$$
然后代入，就可以得到结果 $\frac\pi3-\frac{\sqrt3}2$。`,
    '4C1DDACF': String.raw`Let $3x=\sec\theta$, then $\sqrt{9x^2-1}=\tan\theta$.
$$dx=\tfrac13\sec\theta\tan\theta\,d\theta,\qquad x^5=\left(\tfrac13\sec\theta\right)^5$$
Therefore
$$\frac{dx}{x^5\sqrt{9x^2-1}}=\frac{\tfrac13\sec\theta\tan\theta}{\tfrac1{243}\sec^5\theta\tan\theta}\,d\theta=81\cos^4\theta\,d\theta$$
因此
$$\int_{\sqrt2/3}^{2/3}\frac{dx}{x^5\sqrt{9x^2-1}}=81\int_{\pi/4}^{\pi/3}\cos^4\theta\,d\theta$$
Since $\cos^2\theta=\tfrac{1+\cos2\theta}2$, therefore
$$\cos^4\theta=\tfrac14(1+2\cos2\theta+\cos^2 2\theta)$$
Since $\cos^2 2\theta=\tfrac{1+\cos4\theta}2$, therefore
$$81\int_{\pi/4}^{\pi/3}\left(\tfrac38+\tfrac12\cos2\theta+\tfrac18\cos4\theta\right)d\theta$$
到这就比较好化简了，代入即可。`,
    '5BDDC471': ['常见三角代换积分', trigRoots].join('\n'),
  },
  'MAT136-04': {
    '52A5F8EF': '@@circle@@',
    '303C5C86': [
      '三角代换积分',
      trigRoots,
      String.raw`三角函数积分
$$\int\cot x\,dx=\ln|\sin x|+C$$
$$\int\sec x\,dx=\ln|\sec x+\tan x|+C$$
$$\int\csc x\,dx=\ln|\csc x-\cot x|+C$$`,
      trigIdentities,
    ].join('\n'),
    '6CE045E0': halfAngles,
  },
  'MAT136-05': {
    '44D27393': 'Evaluate the following definite integrals',
    '4A03E1CF': String.raw`$$\int_a^b u(x)v'(x)\,dx=\big[u(x)v(x)\big]_a^b-\int_a^b u'(x)v(x)\,dx$$`,
    '5B000016': String.raw`$$\big(u(x)v(x)\big)'=u'(x)v(x)+u(x)v'(x)$$
Integrating both sides with respect to $x$ gives
$$\big[u(x)v(x)\big]_a^b=\int_a^b u'(x)v(x)\,dx+\int_a^b u(x)v'(x)\,dx$$
This yields the formula for integration by parts:
$$\int_a^b u(x)v'(x)\,dx=\big[u(x)v(x)\big]_a^b-\int_a^b u'(x)v(x)\,dx$$
For indefinite integrals, omitting the constant of integration,
$$\int u(x)v'(x)\,dx=u(x)v(x)-\int u'(x)v(x)\,dx$$`,
    '137DD0D5': String.raw`分部积分：
$$u(x)=\tan^{-1}x,\qquad v'(x)=1$$
$$u'(x)=\frac1{1+x^2},\qquad v(x)=x$$
$$\int_0^1 \tan^{-1}x\,dx=\left[x\tan^{-1}x\right]_0^1-\int_0^1\frac{x}{1+x^2}\,dx$$
令 $t=1+x^2$，则
$$\int_0^1\frac{x}{1+x^2}\,dx=\frac12\int_1^2\frac{dt}{t}=\frac12\ln 2$$
所以 $\int_0^1\tan^{-1}x\,dx=\frac\pi4-\frac12\ln 2$。`,
    '3862E710': String.raw`若 $f$ 连续可导，令 $x=f(t)$，则 $f^{-1}(x)=t$，$dx=f'(t)\,dt$。
$$\int_0^1 f^{-1}(x)\,dx=\int_0^1 t f'(t)\,dt$$
然后再使用 integration by parts，
$$\int_0^1 t f'(t)\,dt=\big[t f(t)\big]_0^1-\int_0^1 f(t)\,dt=1-\frac13=\frac23$$
题设只要求连续、严格递增。图像把单位正方形分成两部分，交换两轴后，上方的面积就是反函数下方的面积。因此同样有
$$\int_0^1 f^{-1}(x)\,dx=1-\int_0^1 f(t)\,dt=\frac23$$`,
    '00E58B84': String.raw`Let $u(x)=\ln x$, $v'(x)=f''(x)$.
Thus $u'(x)=1/x$, $v(x)=f'(x)$.
$$\int f''(x)\ln x\,dx=f'(x)\ln x-\int\frac{f'(x)}{x}\,dx$$
所以原式变成
$$f'(x)\ln x-\int\frac{f'(x)}x\,dx+\int\frac{f(x)}{x^2}\,dx$$
对 $\int\frac{f'(x)}x\,dx$ 继续分部积分：
$$u(x)=\frac1x,\qquad v'(x)=f'(x)$$
$$u'(x)=-\frac1{x^2},\qquad v(x)=f(x)$$
$$\int\frac{f'(x)}x\,dx=\frac{f(x)}x+\int\frac{f(x)}{x^2}\,dx$$
再代入原式可得
$$f'(x)\ln x-\frac{f(x)}{x}+C$$`,
  },
  'MAT136-06': {
    '3ED479BA': String.raw`D
$$\frac{dV}{dP}=-\frac{10^{-10}}{P}$$
$$\int dV=-10^{-10}\int\frac{dP}{P}$$
$$V=-10^{-10}\ln |P|+C$$`,
    '5A895614': String.raw`D
就是看谁的导数是 $-2xe^{x^4}$。
A. $y'=-2xe^{-x^4}$
B. $y'=-2e^{4x^2}$
C. $y'=-2e^{-4x^2}$
D. $y'=-2xe^{x^4}$`,
  },
  'MAT136-07': {
    '278C4651': String.raw`Sequences of Numbers
A sequence of real numbers $\{a_k\}$ is a function defined on the set of natural numbers $\mathbb N$ with codomain $\mathbb R$.
$$S:\mathbb N\to\mathbb R,\qquad n\mapsto a_n$$
We denote the sequence as follows: $S=(a_n)_{n\in\mathbb N}$.
Example
$$\{1,-1,1,-1,1,-1,\ldots\}=\{(-1)^{k+1}\}_{k=1}^\infty$$
$$\left\{1,\frac12,\frac13,\frac14,\ldots\right\}=\left\{\frac1k\right\}_{k=1}^\infty$$`,
    '3100AABD': String.raw`Recursive Sequences
A sequence $\{a_k\}$ is said to be recursively defined if there is some index $K$ so that for $k>K$, the value of $a_k$ is determined by $a_1,a_2,\ldots,a_{k-1}$. The equation defining $a_k$ in terms of $a_1,a_2,\ldots,a_{k-1}$ is called a recursion formula.
递归数列（recursively defined sequence）是这样的一类数列：从某个初始项开始，每一项都通过前面已知的若干项“递推”得到，而不是直接给出通项公式。
Example
等差数列
$$a_n=a_{n-1}+2,\quad a_1=1$$
等比数列
$$a_n=2a_{n-1},\quad a_1=1$$
$$a_n=\tfrac12a_{n-1},\quad a_1=1$$
$$\{k!\}_{k=0}^\infty=\{1,1,2,6,24,120,720,\ldots\}$$`,
    '2E9F0EEF': String.raw`Bounded Sequence
A real sequence $(a_n)$ is bounded if $\exists k\ge 0$ such that $\forall n\in\mathbb N,\ |a_n|\le k$.
也就是说数列的值不会“跑得太远”，都被夹在 $-k$ 到 $k$ 之间。
Monotonic Sequences（单调数列）
A monotonic sequence $\{a_k\}$ is a sequence that is either always increasing or always decreasing, where
- $\{a_k\}$ is strictly increasing if $a_{k+1}>a_k$ for all $k\ge1$.
- $\{a_k\}$ is strictly decreasing if $a_{k+1}<a_k$ for all $k\ge1$.
$(a_n)$ 收敛 $\Rightarrow (a_n)$ 有界。
$(a_n)$ 有界且单调 $\Rightarrow (a_n)$ 收敛。
单调性是收敛的必要条件吗？看这个反例：
$a_n=\frac{\cos(n\pi)}{n}$`,
    '470A1C6F': String.raw`解题思路：证明有界且单调，数列就收敛。
First three terms: $a_1=1,\ a_2=\sqrt3,\ a_3=\sqrt{2+\sqrt3}$.
由 $a_2>a_1$，假设 $a_n>a_{n-1}$，那么
$$a_{n+1}=\sqrt{2+a_n}>\sqrt{2+a_{n-1}}=a_n$$
因此 $(a_n)$ 是递增数列。
由 $a_1\le 2$，假设 $a_n\le 2$，那么
$$a_{n+1}=\sqrt{2+a_n}\le\sqrt{2+2}=2$$
因此数列收敛，设极限为 $L$。
$$L=\sqrt{2+L}\quad\Rightarrow\quad L^2-L-2=0$$
因为 $L\ge0$，所以 $L=2$。`,
  },
  'MAT136-08': {
    '1A7BB56B': String.raw`$$\int x^{-1/2}\,dx=2\sqrt x+C$$
Thus
$$F(a)=\int_a^1\frac1{\sqrt{x}}\,dx=\left[2\sqrt x\right]_a^1=2-2\sqrt a$$
然后取右极限，
$$\lim_{a\to0^+}F(a)=\lim_{a\to0^+}(2-2\sqrt a)=2$$`,
    '0676A9C6': String.raw`$$\int x^{-2}\,dx=-x^{-1}+C$$
Thus
$$F(a)=\int_a^1\frac1{x^2}\,dx=\left[-x^{-1}\right]_a^1=-1+\frac1a$$
$$\lim_{a\to0^+}F(a)=\lim_{a\to0^+}\left(-1+\frac1a\right)=+\infty$$
因此发散。`,
    '64ABB31E': String.raw`Consider:
$$\int_0^\pi\frac{\sin^2x}{\sqrt x}\,dx=\int_0^{\pi/2}\frac{\sin^2x}{\sqrt x}\,dx+\int_{\pi/2}^{\pi}\frac{\sin^2x}{\sqrt x}\,dx$$
真正有问题的点只有 $x=0$。右段是连续函数在闭区间上的积分，一定是有限值。
当 $0<x\le\pi/2$ 时，$-x\le\sin x\le x$。因此
$$0\le g(x)=\frac{\sin^2x}{\sqrt x}\le f(x)=\frac{x^2}{\sqrt x}=x^{3/2}$$
$$\int_0^{\pi/2}f(x)\,dx=\int_0^{\pi/2}x^{3/2}\,dx<\infty$$
由比较判别法，原积分收敛。`,
    '4C781296': String.raw`$$\int_1^\infty\frac{1+e^{-x}}{\sqrt x}\,dx\ge\int_1^\infty\frac1{\sqrt x}\,dx$$
Since $\int_1^\infty\frac1{\sqrt x}\,dx$ diverges, $\int_1^\infty\frac{1+e^{-x}}{\sqrt x}\,dx$ diverges.`,
    '51CDA9FD': String.raw`$$\int_0^\infty\frac{dx}{x^{1/2}+x^{3/2}}=\int_0^1\frac{dx}{x^{1/2}+x^{3/2}}+\int_1^\infty\frac{dx}{x^{1/2}+x^{3/2}}$$
LHS:
$$0\le\int_0^1\frac{dx}{x^{1/2}+x^{3/2}}\le\int_0^1\frac{dx}{\sqrt x}=2$$
RHS:
$$0\le\int_1^\infty\frac{dx}{x^{1/2}+x^{3/2}}\le\int_1^\infty\frac{dx}{x^{3/2}}=2$$
Both parts converge, so the integral converges.`,
    '2713B9C9': String.raw`$$\int_0^\infty\frac{dx}{x^2-3x+2}=\int_0^\infty\frac{dx}{(x-1)(x-2)}$$
在 $x=1,2$ 时分母为 $0$，因此要分开考察 $(0,1)$、$(1,2)$ 和 $(2,\infty)$ 上的积分。
在 $0\le x<1$ 时，$(x-1)(x-2)=(1-x)(2-x)\le2(1-x)$。
$$\int_0^1\frac{dx}{(x-1)(x-2)}\ge\frac12\int_0^1\frac{dx}{1-x}=+\infty$$
第一段发散，因此原积分发散。`,
    '08989B43': String.raw`Partial Fractions
当看到形如 $\int\frac{P(x)}{Q(x)}\,dx$，并且分母可以因式分解的时候，就要考虑 Partial Fractions。
情况一：分母有不同的一次因子
$$\frac{1}{(x-1)(x-2)}=\frac A{x-1}+\frac B{x-2}$$
$$\frac{1}{(x-1)(x-2)(x-3)}=\frac A{x-1}+\frac B{x-2}+\frac C{x-3}$$
情况二：分母有重复的一次因子
$$\frac{1}{(x-1)^2}=\frac A{x-1}+\frac B{(x-1)^2}$$
$$\frac{1}{(x-1)^3}=\frac A{x-1}+\frac B{(x-1)^2}+\frac C{(x-1)^3}$$
$$\frac{1}{(x-a)^n}=\frac{A_1}{x-a}+\frac{A_2}{(x-a)^2}+\cdots+\frac{A_n}{(x-a)^n}$$
情况三：分母有不可约二次因子
$$\frac{1}{x^2+1}=\frac{Ax+B}{x^2+1}$$
$$\frac{1}{(x^2+1)^2}=\frac{Ax+B}{x^2+1}+\frac{Cx+D}{(x^2+1)^2}$$`,
  },
  'MAT136-09': {
    '604D00E8': String.raw`Theorem
We say the series $\sum_{n=1}^\infty a_n$ converges and that its sum is $S$ if the partial sums $S_N=\sum_{n=1}^N a_n$ have a finite limit $S$. We write
$$\sum_{n=1}^\infty a_n=\lim_{N\to\infty}S_N=S$$
If this finite limit does not exist, we say that the series diverges.`,
    '47C3CF34': String.raw`$\lim_{n\to\infty}(-1)^{n-1}$ does not exist.
Thus $\sum_{n=1}^\infty(-1)^{n-1}$ diverges.`,
    '0A04B33E': String.raw`$\lim_{n\to\infty}\cos(n\pi)$ does not exist.
Thus $\sum_{n=0}^\infty\cos(n\pi)$ diverges.`,
    '77F6DEC7': String.raw`Integral Test
假设函数 $f(x)$ 在 $[a,\infty)$ 上连续（continuous）、正（positive）、递减（decreasing），其中 $a$ 为正整数。
$$\sum_{n=a}^\infty f(n)\text{ converges}\iff\int_a^\infty f(x)\,dx\text{ converges}$$
$$\sum_{n=a}^\infty f(n)\text{ diverges}\iff\int_a^\infty f(x)\,dx\text{ diverges}$$`,
    '1B4353D8': String.raw`$$\int_1^\infty\frac{1}{x^2}\,dx=\left[-\frac1x\right]_1^\infty=1$$
根据 Integral Test，因为 $1/x^2$ 在 $[1,\infty)$ 上连续、正、递减，因此 $\sum_{n=1}^\infty\frac1{n^2}$ 也收敛。`,
    '7B4A4C61': String.raw`Calculate
$$\int_2^\infty\frac{\ln x}{x}\,dx$$
Let $u=\ln x$, then $dx=x\,du$.
$$\int_2^\infty\frac{\ln x}{x}\,dx=\int_{\ln 2}^\infty u\,du=\left[\tfrac12u^2\right]_{\ln 2}^\infty=+\infty$$
$\frac{\ln x}x$ 在 $[3,\infty)$ 上连续、正、递减。根据 Integral Test，去掉首项不影响敛散性，因此 $\sum_{n=2}^\infty\frac{\ln n}n$ 也发散。`,
  },
  'MAT136-10': {
    '6BEC5989': [
      '幂级数（Power Series）',
      '形如',
      powerSeries,
      String.raw`的无穷级数，叫做幂级数。
我们可以把 $e^x$ 写作 $1+x+\frac{x^2}{2!}+\frac{x^3}{3!}+\cdots$。
Example
$$f(x)=e^x,\qquad g(x)=1+x+\frac{x^2}{2!}+\frac{x^3}{3!}+\cdots$$
$$f(1)=e\approx2.71828182846$$
$$g(1)=1+1+\frac1{2!}+\frac1{3!}+\frac1{4!}+\frac1{5!}+\frac1{6!}+\cdots$$
$$=2+0.5+\frac1{3!}+\frac1{4!}+\frac1{5!}+\frac1{6!}+\cdots=\frac{163}{60}+\frac1{6!}+\cdots$$
$$f(2)=e^2\approx7.38905609893$$
（打开 Desmos，注意一步一步添加，会越来越逼近）`,
    ].join('\n'),
    '690F7BD4': String.raw`但是，这么做一定安全吗？对于任意的复杂函数，都能用幂级数来表示吗？
$$\ln(1+x)=x-\frac{x^2}2+\frac{x^3}3-\frac{x^4}4+\cdots,\quad -1<x\le1$$
$$f(x)=\ln(1+x),\quad g(x)=x-\frac{x^2}2+\frac{x^3}3-\frac{x^4}4+\cdots$$
你可以发现，当 $x=0$ 的时候，是完全准确的。
$$f(0)=0,\qquad g(0)=0-\frac02+\frac03-\frac04+\cdots=0$$
当 $x=1$ 的时候，只取前几项就不是那么准了。
$$f(1)=\ln 2\approx0.69314718056$$
$$g(1)=1-\frac12+\frac13-\frac14+\frac15-\frac16+\cdots$$
所以有一种感觉，就是它靠近中心点会比较接近，远了就不好使了。
（打开 Desmos，注意一步一步添加，会越来越逼近）
@@figure@@
它只有在某一段区间，随着项数的增加，会越来越接近原函数。`,
    '189831C2': [
      '本节课，我们并不会研究怎么去求某个复杂函数的幂级数，但是我们需要知道，在什么区间，幂级数是可靠的。',
      powerSeries,
      String.raw`Case 1: $\lim_{n\to\infty}\left|\frac{c_{n+1}}{c_n}\right|=0$，那么幂级数对所有 $x$ 收敛。
Case 2: $\lim_{n\to\infty}\left|\frac{c_{n+1}}{c_n}\right|=\infty$，那么幂级数只在 $x=c$ 收敛。
Case 3: $\lim_{n\to\infty}\left|\frac{c_{n+1}}{c_n}\right|=L$，其中 $0<L<\infty$，那么 $|x-c|<1/L$ 时收敛，两个端点需要单独判定。`,
    ].join('\n'),
    '61C32173': String.raw`当 $x\ne0$ 时，
$$\lim_{n\to\infty}\left|\frac{a_{n+1}}{a_n}\right|=\lim_{n\to\infty}\left|\frac{x^{n+1}}{(n+1)!}\frac{n!}{x^n}\right|=\lim_{n\to\infty}\frac{|x|}{n+1}=0$$
当 $x=0$ 时级数的和为 $1$。因此对所有 $x$ 都收敛。`,
    '51599112': String.raw`$$a_n=\frac{(-1)^{n+1}(x-1)^n}{n3^n}$$
当 $x\ne1$ 时，
$$\lim_{n\to\infty}\left|\frac{a_{n+1}}{a_n}\right|=\lim_{n\to\infty}\frac{|x-1|n}{3(n+1)}=\frac{|x-1|}{3}$$
当 $\frac{|x-1|}{3}<1$ 时绝对收敛，大于 $1$ 时发散。因此收敛半径为 $3$。`,
    '499120E5': String.raw`Assume $z=\frac{x-1}3$, then $\frac{(x-1)^n}{n3^n}=\frac{z^n}n$.
For $z\ne0$,
$$\lim_{n\to\infty}\left|\frac{a_{n+1}}{a_n}\right|=\lim_{n\to\infty}\left|\frac{z^{n+1}}{n+1}\frac{n}{z^n}\right|=\lim_{n\to\infty}|z|\frac n{n+1}=|z|$$
当 $|z|=\left|\frac{x-1}3\right|<1$ 时绝对收敛，大于 $1$ 时发散。因此收敛半径为 $3$。`,
  },
  'MAT136-11': {
    '656AABAD': String.raw`Taylor Series
A Taylor series is a type of power series.
$$\sum_{n=0}^\infty\frac{f^{(n)}(a)}{n!}(x-a)^n$$
When the series represents $f$,
$$f(x)=f(a)+f'(a)(x-a)+\frac{f''(a)}{2!}(x-a)^2+\frac{f^{(3)}(a)}{3!}(x-a)^3+\cdots$$
你可以把泰勒级数理解为：用函数在某点的导数来“拼凑出”这个函数本身。
麦克劳林级数（Maclaurin series）
如果把泰勒级数按 $a=0$ 展开，那么就被称为麦克劳林级数。`,
    '217FCC53': String.raw`Summary
$$e^x=1+x+\frac{x^2}{2!}+\cdots+\frac{x^n}{n!}+\cdots$$
$$\cos x=1-\frac{x^2}{2!}+\frac{x^4}{4!}-\frac{x^6}{6!}+\cdots$$
$$\sin x=x-\frac{x^3}{3!}+\frac{x^5}{5!}-\frac{x^7}{7!}+\cdots$$
$$\frac1{1-x}=\sum_{n=0}^\infty x^n=1+x+x^2+x^3+\cdots,\qquad |x|<1$$
$$\frac1{1+x}=\sum_{n=0}^\infty(-x)^n=1-x+x^2-x^3+\cdots,\qquad |x|<1$$
$$\ln(1+x)=\sum_{n=1}^\infty\frac{(-1)^{n+1}x^n}{n}=x-\frac{x^2}2+\frac{x^3}3-\cdots,\quad -1<x\le1$$`,
    '4135CA75': [
      'Taylor Formula',
      'If $f$ has derivatives of all orders in an open interval $I$ containing $a$, then for each positive integer $n$ and for each $x$ in $I$,',
      finiteTaylor,
      String.raw`where $R_n(x)$ is the error term, and $c$ is between $a$ and $x$.
$$R_n(x)=\frac{f^{(n+1)}(c)}{(n+1)!}(x-a)^{n+1}$$`,
    ].join('\n'),
    '5B000025': [
      '项数越多，越接近原函数。',
      '函数值 = Taylor 多项式 + 误差',
      '也就是',
      finiteTaylor,
    ].join('\n'),
    '383D9B47': String.raw`$$e^x\cos x=\left(1+x+\frac{x^2}{2!}+\frac{x^3}{3!}+\cdots\right)\left(1-\frac{x^2}{2!}+\frac{x^4}{4!}-\cdots\right)$$
$$=e^x-\frac{x^2}{2!}e^x+\frac{x^4}{4!}e^x-\cdots$$
$$=\left(1+x+\frac{x^2}{2!}+\frac{x^3}{3!}+\frac{x^4}{4!}\right)-\frac{x^2}{2!}\left(1+x+\frac{x^2}{2!}\right)+\frac{x^4}{4!}+\cdots$$
$$=1+x-\frac{x^3}{3}-\frac{x^4}{6}+\cdots$$`,
    '6C621682': String.raw`这也太麻烦了，看得人眼花缭乱，有一种更简单的方法：
$$A(x)=e^x=\sum_{n=0}^\infty\frac{x^n}{n!}=\sum_{n=0}^\infty a_nx^n$$
$$B(x)=\cos x=\sum_{n=0}^\infty\frac{(-1)^n x^{2n}}{(2n)!}=\sum_{n=0}^\infty b_nx^n$$
$$(a_0+a_1x+a_2x^2+\cdots)(b_0+b_1x+b_2x^2+\cdots)$$
$$=a_0b_0+(a_0b_1+a_1b_0)x+(a_0b_2+a_1b_1+a_2b_0)x^2$$
$$\quad+(a_0b_3+a_1b_2+a_2b_1+a_3b_0)x^3+\cdots$$
那么如果后面跟的是 $x^n$，前面就应该是
$$a_0b_n+a_1b_{n-1}+a_2b_{n-2}+\cdots+a_nb_0=\sum_{i=0}^n a_ib_{n-i}$$
我们让 $c_n=\sum_{i=0}^n a_ib_{n-i}$，因此
$$A(x)B(x)=\sum_{n=0}^\infty c_nx^n$$`,
    '5B000032': String.raw`$$c_0=a_0b_0=1,\qquad c_1=a_0b_1+a_1b_0=1$$
$$c_2=a_0b_2+a_1b_1+a_2b_0=-\frac12+0+\frac12=0$$
$$c_3=-\frac13,\qquad c_4=-\frac16$$
因此
$$e^x\cos x=1+x-\frac13 x^3-\frac16 x^4+\cdots$$`,
    '689AF290': String.raw`我们知道：
$$\frac1{1+z}=\sum_{n=0}^\infty(-1)^nz^n,\qquad |z|<1$$
因此
$$\frac1{1+x^2}=\sum_{n=0}^\infty(-x^2)^n=\sum_{n=0}^\infty(-1)^n x^{2n},\quad |x|<1$$
$$=1-x^2+x^4-x^6+x^8-\cdots$$`,
    '3B4ADF62': String.raw`因为
$$\frac d{dx}\frac1{1-x}=\frac1{(1-x)^2}$$
那么当 $|x|<1$ 时，
$$\frac1{(1-x)^2}=\frac d{dx}\sum_{n=0}^\infty x^n=\sum_{n=1}^\infty nx^{n-1}$$`,
  },
};

// Keep angles, radian labels and the values table in one order. In the
// scan several radian numerators were missing on the circle itself.
export function unitCircle(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 970 654');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '单位圆和特殊角的三角函数值对照表');
  svg.style.cssText =
    'display:block;width:100%;height:auto;font-size:19px;font-family:Arial,sans-serif';
  const angles = [
    [0, '0', '0', '1', '0'],
    [30, 'π/6', '1/2', '√3/2', '√3/3'],
    [45, 'π/4', '√2/2', '√2/2', '1'],
    [60, 'π/3', '√3/2', '1/2', '√3'],
    [90, 'π/2', '1', '0', '未定义'],
    [120, '2π/3', '√3/2', '−1/2', '−√3'],
    [135, '3π/4', '√2/2', '−√2/2', '−1'],
    [150, '5π/6', '1/2', '−√3/2', '−√3/3'],
    [180, 'π', '0', '−1', '0'],
    [210, '7π/6', '−1/2', '−√3/2', '√3/3'],
    [225, '5π/4', '−√2/2', '−√2/2', '1'],
    [240, '4π/3', '−√3/2', '−1/2', '√3'],
    [270, '3π/2', '−1', '0', '未定义'],
    [300, '5π/3', '−√3/2', '1/2', '−√3'],
    [315, '7π/4', '−√2/2', '√2/2', '−1'],
    [330, '11π/6', '−1/2', '√3/2', '−√3/3'],
    [360, '2π', '0', '1', '0'],
  ] as const;
  const ink = '#172233',
    blue = '#006cb0',
    green = '#177347',
    red = '#ae3026';
  const label = (x: number, y: number, s: string, color = ink) =>
    `<text x="${x}" y="${y}" fill="${color}" text-anchor="middle" dominant-baseline="middle">${s}</text>`;
  let chart = label(240, 22, '单位圆（Unit Circle）') + label(725, 22, '特殊角的三角函数值对照表');
  chart += `<g transform="translate(238 272)">
 <circle r="169" fill="white" stroke="${ink}" stroke-width="2"/>
 <path d="M-212 0H212 M0 -210V210 M0 0L146.36 -84.5" stroke="${ink}"/>
 <path d="M0 0H146.36" stroke="${green}" stroke-width="4"/>
 <path d="M146.36 0V-84.5" stroke="${red}" stroke-width="4"/>
 <path d="M48 0A48 48 0 0 0 41.57 -24" fill="none" stroke="${ink}"/>`;
  chart += '<rect x="96" y="-77" width="34" height="23" fill="white"/>';
  chart += label(61, -16, 'θ') + label(74, 16, 'cos θ', green) + label(113, -39, 'sin θ', red);
  chart += label(-60, -40, 'x² + y² = 1') + label(221, 13, 'x') + label(13, -214, 'y');
  for (const [degrees, rad] of angles.slice(0, -1)) {
    const theta = (degrees * Math.PI) / 180,
      x = Math.cos(theta),
      y = -Math.sin(theta);
    chart += `<circle cx="${169 * x}" cy="${169 * y}" r="3.9" fill="${ink}"/>`;
    chart += label(
      195 * x + (degrees % 180 === 90 ? -29 : 0),
      195 * y + (degrees % 180 === 0 ? -12 : 0),
      degrees + '°',
    );
    chart += label(
      131 * x + (degrees % 180 === 90 ? 29 : 0),
      131 * y + (degrees % 180 === 0 ? 16 : 0),
      rad,
      blue,
    );
  }
  chart += '</g>';
  chart += label(238, 504, 'cos θ = x，sin θ = y，tan θ = y/x  (x ≠ 0)');
  chart += label(238, 544, '第一象限全正，第二象限 sin 为正');
  chart += label(238, 576, '第三象限 tan 为正，第四象限 cos 为正');
  chart += label(238, 620, 'sin² θ + cos² θ = 1，1 + tan² θ = sec² θ');
  const columns = ['弧度', '角度', 'sin θ', 'cos θ', 'tan θ'];
  const colors = [ink, ink, red, green, blue];
  chart += `<rect x="485" y="47" width="480" height="33" fill="${blue}"/>`;
  columns.forEach((name, i) => {
    chart += label(533 + i * 96, 64, name, 'white');
  });
  angles.forEach(([degrees, rad, sin, cos, tan], row) => {
    const y = 80 + row * 33;
    chart += `<rect x="485" y="${y}" width="480" height="33" fill="${row % 2 ? '#f3f6fa' : '#fff'}" stroke="#d3dce6"/>`;
    [rad, degrees + '°', sin, cos, tan].forEach((value, i) => {
      chart += label(533 + i * 96, y + 17, value, colors[i]);
    });
  });
  svg.innerHTML = chart;
  return svg;
}
