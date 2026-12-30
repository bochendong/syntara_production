import { section } from './section.mjs';

export const concepts = {
  'queue-mat136-01-definite-integral': [
    section(
      '面积、位移与黎曼和',
      '用小矩形逼近面积，并从求和式读出区间、宽度和采样点。',
      String.raw`
## 本节目标

定积分先不要背公式，把它看成“很多小矩形面积的极限”。如果区间是 $[a,b]$，分成 $n$ 份：

$$
\Delta x=\frac{b-a}{n},\qquad x_i=a+i\Delta x
$$

右端点黎曼和常写成

$$
\sum_{i=1}^{n} f(x_i)\Delta x
$$

当 $n\to\infty$ 时，小矩形越来越细，极限就是

$$
\int_a^b f(x)\,dx
$$

记住四个部件：区间 $[a,b]$、宽度 $\Delta x$、采样点 $x_i$、高度 $f(x_i)$。
`,
    ),
    section(
      '左右端点与高估低估',
      '用函数单调性判断 left/right sum 是 overestimate 还是 underestimate。',
      String.raw`
## 判断规则

对递增函数：

- 左端点矩形偏低，所以 left-hand sum 是 underestimate。
- 右端点矩形偏高，所以 right-hand sum 是 overestimate。

对递减函数，结论反过来。

## 做题格式

1. 先写出函数在区间上递增还是递减。
2. 再说明采样点在每个小区间的左边还是右边。
3. 最后判断矩形高度比真实曲线高还是低。

不要只看图猜答案；题目给公式时也可以用导数符号或函数形状判断单调性。
`,
    ),
    section(
      '定积分的基础性质',
      '整理线性、拆区间、换方向和零长度区间这些常用性质。',
      String.raw`
## 常用性质

线性性质：

$$
\int_a^b \big(c f(x)+d g(x)\big)\,dx
=c\int_a^b f(x)\,dx+d\int_a^b g(x)\,dx
$$

拆区间：

$$
\int_a^b f(x)\,dx=\int_a^c f(x)\,dx+\int_c^b f(x)\,dx
$$

换方向会变号：

$$
\int_a^b f(x)\,dx=-\int_b^a f(x)\,dx
$$

同一点到同一点面积为 0：

$$
\int_a^a f(x)\,dx=0
$$

这些性质适用于 $c$ 在不在 $[a,b]$ 内的情况；关键是区间方向和符号不能乱。
`,
    ),
    section(
      '微积分基本定理 II：把面积变成端点差',
      '用原函数计算定积分，核心是 F(b)-F(a)。',
      String.raw`
## 公式

如果 $F'(x)=f(x)$，那么

$$
\int_a^b f(x)\,dx=F(b)-F(a)
$$

这就是微积分基本定理第二部分。它把“累积面积”变成“原函数在端点的差”。

## 计算模板

1. 找一个原函数 $F$。
2. 写成 $F(x)\big|_a^b$。
3. 代入上端点减下端点。

例：

$$
\int_1^3 2x\,dx=x^2\big|_1^3=9-1=8
$$
`,
    ),
    section(
      '微积分基本定理 I：变上限积分求导',
      '面积函数求导会回到 integrand；变上限需要链式法则。',
      String.raw`
## 基本形式

定义面积函数

$$
G(x)=\int_a^x f(t)\,dt
$$

则

$$
G'(x)=f(x)
$$

如果上限是 $g(x)$，要乘上限导数：

$$
\frac{d}{dx}\int_a^{g(x)}f(t)\,dt=f(g(x))g'(x)
$$

如果下限也会动：

$$
\frac{d}{dx}\int_{u(x)}^{v(x)}f(t)\,dt
=f(v(x))v'(x)-f(u(x))u'(x)
$$

变量名不重要，$t$、$u$、$s$ 都只是积分内部的 dummy variable。
`,
    ),
    section(
      '从求和式反推定积分',
      '把复杂的极限求和式翻译成一个定积分。',
      String.raw`
## 翻译步骤

看到

$$
\lim_{n\to\infty}\sum_{i=1}^n f(a+i\Delta x)\Delta x
$$

就按下面检查：

1. 找 $\Delta x$，由它判断区间长度 $b-a$。
2. 看采样点 $a+i\Delta x$，读出左端点 $a$。
3. 把高度部分写成 integrand。
4. 得到 $\int_a^b f(x)\,dx$。

## 自检

- 求和号里的 $\Delta x$ 有没有保留下来？
- 区间长度是不是 $n\Delta x$ 的极限？
- integrand 是否只保留成关于 $x$ 的函数？
- 最后结果是定积分，不是还带着 $i$ 和 $n$ 的式子。
`,
    ),
  ],

  'queue-mat136-02-substitution': [
    section(
      '换元法的核心想法',
      '把复杂的内层表达式命名为 u，让积分回到熟悉形状。',
      String.raw`
## 一句话

换元法就是反向使用链式法则。若 $u=g(x)$，则

$$
du=g'(x)\,dx
$$

原积分中如果同时出现 $g(x)$ 和接近 $g'(x)\,dx$ 的部分，就可以把它换成关于 $u$ 的积分。

## 典型结构

$$
\int f(g(x))g'(x)\,dx=\int f(u)\,du
$$

做题时先找“里面那一团”，再检查外面有没有它的导数。
`,
    ),
    section(
      '怎样选择 u',
      '优先选括号、根号、指数、三角函数里面的表达式。',
      String.raw`
## 常见选择

- 括号整体：$(3x+1)^7$ 里选 $u=3x+1$。
- 根号里面：$\sqrt{1+x^2}$ 里选 $u=1+x^2$。
- 指数里面：$e^{5x-2}$ 里选 $u=5x-2$。
- 三角里面：$\sin(2x)$ 里选 $u=2x$。

## 检查 du

选好 $u$ 后立刻写 $du$，例如：

$$
u=3x+1,\qquad du=3\,dx,\qquad dx=\frac{1}{3}du
$$

差一个常数通常可以补出来；如果差的是变量，可能要把剩余变量也改写成 $u$，或者改选 $u$。
`,
    ),
    section(
      '不定积分流程',
      '换元、积分、回代，三步缺一不可。',
      String.raw`
## 标准步骤

1. 令 $u=g(x)$，写出 $du=g'(x)\,dx$。
2. 把 integrand 和 $dx$ 全部改成 $u$ 和 $du$。
3. 在 $u$ 系统里积分。
4. 回代 $u=g(x)$。
5. 加上 $+C$。

例：

$$
\int x(1+x^2)^4\,dx
$$

令 $u=1+x^2$，则 $du=2x\,dx$：

$$
\int x(1+x^2)^4\,dx=\frac12\int u^4\,du
=\frac{u^5}{10}+C=\frac{(1+x^2)^5}{10}+C
$$
`,
    ),
    section(
      '定积分换元',
      '定积分换元时上下限也要换，换完后不必回到 x。',
      String.raw`
## 关键区别

不定积分最后要回代 $x$；定积分可以直接把上下限也换成 $u$。

如果 $u=g(x)$，原区间是 $x=a$ 到 $x=b$，新上下限是

$$
u=g(a)\quad\text{到}\quad u=g(b)
$$

例：

$$
\int_0^1 2x e^{x^2}\,dx
$$

令 $u=x^2$，则 $du=2x\,dx$。上下限变为 $0$ 到 $1$：

$$
\int_0^1 e^u\,du=e-1
$$
`,
    ),
    section(
      '特殊题型：缩放与对称',
      '已知积分值时，重点是变量缩放带来的 dx 因子。',
      String.raw`
## 缩放型

若已知 $\int_a^b f(x)\,dx$，遇到 $\int f(kx+c)\,dx$ 时，令 $u=kx+c$，会出现

$$
dx=\frac{1}{k}du
$$

所以区间和面积都会被缩放。

## 对称型

三角函数或偶奇函数题，先观察区间是否对称。常见结论：

- 奇函数在 $[-a,a]$ 上积分为 0。
- 偶函数在 $[-a,a]$ 上积分为 $2\int_0^a f(x)\,dx$。

但只有确认函数确实是奇函数或偶函数后才能用。
`,
    ),
    section(
      '换元法自检',
      '防止变量残留、常数丢失和上下限错误。',
      String.raw`
## 常见错误

- 换成 $u$ 后 integrand 里还残留 $x$。
- $du$ 中的常数因子漏掉。
- 不定积分忘记回代。
- 定积分换了 integrand，却没有换上下限。
- 把 $dx$ 当成可有可无的装饰，导致少乘一个因子。

## 最后一眼

一行积分里只能有一套变量：要么全是 $x,dx$，要么全是 $u,du$。混着写就是还没换完。
`,
    ),
  ],

  'queue-mat136-03-inverse-substitution': [
    section(
      '逆换元法解决什么问题',
      '用三角代换把根号里的平方结构变简单。',
      String.raw`
## 适用场景

当普通换元不能处理下面这些根号时，可以考虑逆换元法：

$$
\sqrt{a^2-x^2},\qquad \sqrt{a^2+x^2},\qquad \sqrt{x^2-a^2}
$$

核心是把 $x$ 换成三角表达式，让平方恒等式消掉根号。

逆换元不是第一选择。先看普通换元、代数化简和配方；如果根号结构仍然明显，再使用三角代换。
`,
    ),
    section(
      '三种根号对应三种代换',
      '按根号形状选择 sin、tan 或 sec。',
      String.raw`
## 对照表

$$
\sqrt{a^2-x^2}\quad\Rightarrow\quad x=a\sin\theta
$$

因为 $1-\sin^2\theta=\cos^2\theta$。

$$
\sqrt{a^2+x^2}\quad\Rightarrow\quad x=a\tan\theta
$$

因为 $1+\tan^2\theta=\sec^2\theta$。

$$
\sqrt{x^2-a^2}\quad\Rightarrow\quad x=a\sec\theta
$$

因为 $\sec^2\theta-1=\tan^2\theta$。

选择代换后，第一步永远是同时写 $dx$。
`,
    ),
    section(
      'dx、恒等式与回代',
      '代换后要完整替换 x、dx 和根号，最后回到原变量。',
      String.raw`
## 操作模板

以 $x=a\sin\theta$ 为例：

$$
dx=a\cos\theta\,d\theta
$$

并且

$$
\sqrt{a^2-x^2}
=\sqrt{a^2-a^2\sin^2\theta}
=a\cos\theta
$$

不定积分完成后要回代。常用方法是画直角三角形，或者用

$$
\theta=\arcsin\frac{x}{a}
$$

回代时不要把 $\theta$ 留在最后答案里，除非题目本来就要求用三角变量表示。
`,
    ),
    section(
      '定积分中的角度上下限',
      '定积分可以直接把 x 上下限换成 theta 上下限。',
      String.raw`
## 定积分更省事

如果原积分是 $x=\alpha$ 到 $x=\beta$，代换 $x=a\sin\theta$ 后，上下限变成

$$
\theta=\arcsin\frac{\alpha}{a}\quad\text{到}\quad
\theta=\arcsin\frac{\beta}{a}
$$

换完以后可以一直在 $\theta$ 里算到结果，不需要再回到 $x$。

## 注意范围

角度范围要和代换一致。通常选让 $\cos\theta\ge 0$ 或 $\tan\theta\ge 0$ 的主区间，避免根号符号混乱。
`,
    ),
    section(
      '配方后再逆换元',
      '不是所有根号一开始就长成标准形，先把平方配出来。',
      String.raw`
## 配方模板

遇到

$$
\sqrt{-x^2+4x+5}
$$

先整理：

$$
-x^2+4x+5=9-(x-2)^2
$$

此时令

$$
x-2=3\sin\theta
$$

也就是说，被代换的不一定是 $x$ 本身，可能是 $x-c$。

## 做题顺序

先配方，再识别三种形状，最后选代换。
`,
    ),
    section(
      '逆换元法自检',
      '选错形状、漏写 dx、回代不完整是最常见问题。',
      String.raw`
## 检查清单

- 根号是否已经整理成标准形？
- 选择的代换是否匹配平方恒等式？
- $dx$ 是否已经换成关于 $\theta$ 的形式？
- 不定积分最后是否回到 $x$？
- 定积分上下限是否已经换成角度？
- 三角函数平方积分是否需要半角公式？

逆换元法计算量大，写清每一步比心算更重要。
`,
    ),
  ],

  'queue-mat136-04-area-volume': [
    section(
      '曲线间面积',
      '先找交点和上下关系，再建立面积积分。',
      String.raw`
## 竖直切片

如果用 $dx$ 切片，每片高度是上方函数减下方函数：

$$
A=\int_a^b \big(\text{top}-\text{bottom}\big)\,dx
$$

## 水平切片

如果用 $dy$ 切片，每片长度是右边函数减左边函数：

$$
A=\int_c^d \big(\text{right}-\text{left}\big)\,dy
$$

先画区域或至少列交点。谁在上、谁在右如果会改变，就必须分段。
`,
    ),
    section(
      '什么时候换成 dy',
      '水平切片适合左右边界比上下边界更简单的区域。',
      String.raw`
## 选择切片方向

优先选不用分段、边界表达式更简单的方向。

典型需要 $dy$ 的情况：

- 区域用 $x$ 表示成 $y$ 的函数更自然。
- 竖直切片会遇到左右分叉或上下关系变化。
- 几何宽度明显是 right-left。

## 书写提醒

如果用 $dy$，积分上下限必须是 $y$ 值；被积函数也必须写成关于 $y$ 的表达式。
`,
    ),
    section(
      '截面积法算体积',
      '先写每一片的截面积 A(x) 或 A(y)，再积分。',
      String.raw`
## 核心公式

体积可以看成很多薄片截面积的累积：

$$
V=\int_a^b A(x)\,dx
$$

如果用水平切片：

$$
V=\int_c^d A(y)\,dy
$$

常见截面：

- 圆：$A=\pi r^2$
- 正方形：$A=s^2$
- 等腰直角三角形：$A=\frac12 s^2$

题目给几何形状时，重点是先把半径、边长或高度写成变量的函数。
`,
    ),
    section(
      '旋转体：圆盘与垫片',
      '围绕坐标轴旋转时，半径是到旋转轴的距离。',
      String.raw`
## 圆盘法

如果截面是实心圆盘：

$$
V=\pi\int_a^b R(x)^2\,dx
$$

## 垫片法

如果中间有洞：

$$
V=\pi\int_a^b \big(R(x)^2-r(x)^2\big)\,dx
$$

其中 $R$ 是外半径，$r$ 是内半径。半径不是曲线本身，而是“曲线到旋转轴的距离”。
`,
    ),
    section(
      '建立积分的例题模板',
      '面积和体积题通常重在 setup，不要急着算。',
      String.raw`
## 曲线间面积

1. 解交点。
2. 判断上下或左右。
3. 选择 $dx$ 或 $dy$。
4. 写出积分。

## 体积题

1. 判断切片方向。
2. 写出几何截面积。
3. 把几何量转成变量表达式。
4. 对截面积积分。

如果题目只问 setup，停在正确的积分式即可，不需要多算。
`,
    ),
    section(
      '面积与体积自检',
      '避免上下颠倒、方向错用和单位混淆。',
      String.raw`
## 常见错误

- 面积写成 bottom-top 或 left-right，导致负值。
- 已经用 $dy$，却还把函数写成 $y=f(x)$。
- 体积忘记平方半径。
- 垫片法把内外半径顺序写反。
- 截面积法把长度直接积分成体积，少写了面积公式。

## 快速检查

面积单位应是平方单位；体积单位应是立方单位。若 integrand 的单位不对，setup 多半有问题。
`,
    ),
  ],
};

export const examples = {
  'queue-mat136-01-definite-integral': [
    section(
      '例题 1：用右端点黎曼和近似面积',
      '把区间、宽度、采样点和函数高度完整写出来。',
      String.raw`
## 题目

用 4 个右端点矩形近似

$$
\int_0^2 x^2\,dx
$$

## 解法

区间长度是 2，分成 4 份：

$$
\Delta x=\frac{2-0}{4}=\frac12
$$

右端点是

$$
x_1=\frac12,\quad x_2=1,\quad x_3=\frac32,\quad x_4=2
$$

右端点黎曼和：

$$
\left[\left(\frac12\right)^2+1^2+\left(\frac32\right)^2+2^2\right]\frac12
=\frac{15}{4}
$$

## 易错点

矩形宽度 $\Delta x$ 要乘在最后，不能只把高度加起来。
`,
    ),
    section(
      '例题 2：用定积分性质拆区间',
      '练习拆区间、换方向和线性性质。',
      String.raw`
## 题目

已知

$$
\int_1^4 f(x)\,dx=7,\qquad \int_1^2 f(x)\,dx=3
$$

求

$$
\int_4^2 2f(x)\,dx
$$

## 解法

先求

$$
\int_2^4 f(x)\,dx=\int_1^4 f(x)\,dx-\int_1^2 f(x)\,dx=4
$$

换方向：

$$
\int_4^2 f(x)\,dx=-4
$$

乘常数：

$$
\int_4^2 2f(x)\,dx=-8
$$

## 易错点

从 $4$ 到 $2$ 是反方向，符号一定会变。
`,
    ),
    section(
      '例题 3：用微积分基本定理计算',
      '把定积分转成原函数端点差。',
      String.raw`
## 题目

计算

$$
\int_1^3 (2x+1)\,dx
$$

## 解法

原函数是

$$
F(x)=x^2+x
$$

所以

$$
\int_1^3 (2x+1)\,dx=F(3)-F(1)
=(9+3)-(1+1)=10
$$

## 检查

答案是面积型数量。若 integrand 在区间上为正，结果也应为正。
`,
    ),
    section(
      '例题 4：变上下限积分求导',
      '上限和下限都变化时，上限贡献减下限贡献。',
      String.raw`
## 题目

求导：

$$
H(x)=\int_{x}^{x^2}\sqrt{1+t^3}\,dt
$$

## 解法

上限 $x^2$ 的贡献是

$$
\sqrt{1+(x^2)^3}\cdot 2x
$$

下限 $x$ 的贡献要减掉：

$$
\sqrt{1+x^3}\cdot 1
$$

所以

$$
H'(x)=2x\sqrt{1+x^6}-\sqrt{1+x^3}
$$

## 易错点

下限变化不是加号，而是减去下限贡献。
`,
    ),
  ],

  'queue-mat136-02-substitution': [
    section(
      '例题 1：括号整体换元',
      '选括号内部为 u，补出常数因子。',
      String.raw`
## 题目

计算

$$
\int 6x(3x^2+1)^4\,dx
$$

## 解法

令

$$
u=3x^2+1,\qquad du=6x\,dx
$$

于是

$$
\int 6x(3x^2+1)^4\,dx=\int u^4\,du
=\frac{u^5}{5}+C
$$

回代：

$$
\frac{(3x^2+1)^5}{5}+C
$$

## 易错点

不定积分最后要回代到 $x$。
`,
    ),
    section(
      '例题 2：差一个常数的换元',
      'du 和原式差常数时，把常数放到积分外。',
      String.raw`
## 题目

计算

$$
\int x\sqrt{1+x^2}\,dx
$$

## 解法

令

$$
u=1+x^2,\qquad du=2x\,dx
$$

所以

$$
x\,dx=\frac12du
$$

原式变成

$$
\frac12\int u^{1/2}\,du
=\frac12\cdot \frac{2}{3}u^{3/2}+C
=\frac13(1+x^2)^{3/2}+C
$$
`,
    ),
    section(
      '例题 3：定积分换元要换上下限',
      '定积分换元后可以不回代。',
      String.raw`
## 题目

计算

$$
\int_0^1 2x e^{x^2}\,dx
$$

## 解法

令 $u=x^2$，则 $du=2x\,dx$。

上下限：

$$
x=0\Rightarrow u=0,\qquad x=1\Rightarrow u=1
$$

因此

$$
\int_0^1 2x e^{x^2}\,dx=\int_0^1 e^u\,du=e-1
$$

## 易错点

如果已经换了上下限，最后答案直接是数值，不需要再回到 $x$。
`,
    ),
    section(
      '例题 4：三角平方先变形',
      '遇到三角平方，先用恒等式把结构整理清楚。',
      String.raw`
## 题目

计算

$$
\int \sin x\cos^3 x\,dx
$$

## 解法

令

$$
u=\cos x,\qquad du=-\sin x\,dx
$$

则

$$
\int \sin x\cos^3 x\,dx=-\int u^3\,du
=-\frac{u^4}{4}+C
$$

回代：

$$
-\frac{\cos^4 x}{4}+C
$$

## 选择思路

因为 $\sin x\,dx$ 正好接近 $\cos x$ 的导数，所以选 $u=\cos x$。
`,
    ),
  ],

  'queue-mat136-03-inverse-substitution': [
    section(
      '例题 1：根号 a²-x²',
      '用 x=a sin theta 消掉根号。',
      String.raw`
## 题目

计算

$$
\int \sqrt{4-x^2}\,dx
$$

## 解法入口

根号是 $\sqrt{a^2-x^2}$，其中 $a=2$，令

$$
x=2\sin\theta,\qquad dx=2\cos\theta\,d\theta
$$

根号变成

$$
\sqrt{4-4\sin^2\theta}=2\cos\theta
$$

所以原积分变成

$$
\int 4\cos^2\theta\,d\theta
$$

再用半角公式

$$
\cos^2\theta=\frac{1+\cos 2\theta}{2}
$$

完成后用三角形回代。
`,
    ),
    section(
      '例题 2：分母是 sqrt(4-x²)',
      '同一类根号也可能出现在分母。',
      String.raw`
## 题目

计算

$$
\int \frac{1}{\sqrt{4-x^2}}\,dx
$$

## 解法

令

$$
x=2\sin\theta,\qquad dx=2\cos\theta\,d\theta
$$

分母为

$$
\sqrt{4-x^2}=2\cos\theta
$$

因此

$$
\int \frac{1}{2\cos\theta}\cdot 2\cos\theta\,d\theta
=\int 1\,d\theta=\theta+C
$$

回代：

$$
\theta=\arcsin\frac{x}{2}
$$

答案：

$$
\arcsin\frac{x}{2}+C
$$
`,
    ),
    section(
      '例题 3：平方和用 tan',
      'sqrt(a²+x²) 对应 x=a tan theta。',
      String.raw`
## 题目

处理

$$
\int \frac{1}{x^2+9}\,dx
$$

## 解法

这里可令

$$
x=3\tan\theta,\qquad dx=3\sec^2\theta\,d\theta
$$

分母：

$$
x^2+9=9\tan^2\theta+9=9\sec^2\theta
$$

所以

$$
\int \frac{1}{x^2+9}\,dx
=\int \frac{3\sec^2\theta}{9\sec^2\theta}\,d\theta
=\frac13\theta+C
$$

回代：

$$
\frac13\arctan\frac{x}{3}+C
$$
`,
    ),
    section(
      '例题 4：先配方再代换',
      '根号不标准时，先整理成平方结构。',
      String.raw`
## 题目

选择代换来处理

$$
\sqrt{-x^2+4x+5}
$$

## 解法

先配方：

$$
-x^2+4x+5=9-(x-2)^2
$$

因此这是 $a^2-(x-2)^2$ 的形状，令

$$
x-2=3\sin\theta
$$

也就是

$$
x=2+3\sin\theta,\qquad dx=3\cos\theta\,d\theta
$$

## 易错点

代换的对象是 $x-2$，不是单独的 $x$。
`,
    ),
  ],

  'queue-mat136-04-area-volume': [
    section(
      '例题 1：y=x² 与 y=sqrt(x) 的面积',
      '先找交点，再写 top-bottom。',
      String.raw`
## 题目

求 $y=x^2$ 与 $y=\sqrt{x}$ 围成的面积。

## 解法

交点来自

$$
x^2=\sqrt{x}
$$

在 $x\ge 0$ 上得到 $x=0,1$。

在 $[0,1]$ 上，$\sqrt{x}$ 在上，$x^2$ 在下：

$$
A=\int_0^1(\sqrt{x}-x^2)\,dx
$$

计算：

$$
A=\left[\frac{2}{3}x^{3/2}-\frac{x^3}{3}\right]_0^1=\frac13
$$
`,
    ),
    section(
      '例题 2：绝对值曲线先分段',
      '上下关系改变时，必须拆区间。',
      String.raw`
## 题目

建立

$$
y=|x|,\qquad y=1
$$

围成面积的积分。

## 解法

交点是 $x=-1$ 和 $x=1$。在整个区间上，上方是 $1$，下方是 $|x|$：

$$
A=\int_{-1}^{1}(1-|x|)\,dx
$$

若要去掉绝对值，要拆成

$$
A=\int_{-1}^{0}(1+x)\,dx+\int_0^1(1-x)\,dx
$$

## 易错点

不要把 $|x|$ 直接当作 $x$ 用在整个区间。
`,
    ),
    section(
      '例题 3：圆锥体积',
      '用相似比例写半径，再积分截面积。',
      String.raw`
## 题目

高为 $h$、底面半径为 $R$ 的圆锥，求体积。

## 解法

令 $x$ 表示离顶点的高度。相似比例给出截面半径：

$$
r(x)=\frac{R}{h}x
$$

截面积：

$$
A(x)=\pi r(x)^2=\pi\frac{R^2}{h^2}x^2
$$

体积：

$$
V=\int_0^h \pi\frac{R^2}{h^2}x^2\,dx
=\frac{\pi R^2h}{3}
$$
`,
    ),
    section(
      '例题 4：绕 x 轴旋转的圆盘法',
      '半径是曲线到旋转轴的距离。',
      String.raw`
## 题目

把 $y=\sqrt{x}$、$0\le x\le 4$ 下方区域绕 $x$ 轴旋转，求体积。

## 解法

每个截面是圆盘，半径

$$
R(x)=\sqrt{x}
$$

所以

$$
V=\pi\int_0^4 R(x)^2\,dx
=\pi\int_0^4 x\,dx
=8\pi
$$

## 易错点

圆盘法要平方半径。这里半径是 $\sqrt{x}$，平方后才是 $x$。
`,
    ),
  ],
};
