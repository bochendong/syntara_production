import { section } from './section.mjs';

export const concepts = {
  'queue-mat136-05-integration-by-parts': [
    section(
      '分部积分来自乘积法则',
      '把乘积求导公式反过来用，处理两个函数相乘的积分。',
      String.raw`
## 公式

乘积法则：

$$
(uv)'=u'v+uv'
$$

移项并积分得到分部积分：

$$
\int u\,dv=uv-\int v\,du
$$

也常写成

$$
\int u v'\,dx=uv-\int u'v\,dx
$$

分部积分的目标不是套公式，而是让剩下的积分更简单。
`,
    ),
    section(
      '如何选择 u 和 dv',
      '选 u 的原则是求导后变简单，选 dv 的原则是容易积分。',
      String.raw`
## 选择经验

常用优先级可以记作：

反三角、对数、多项式、三角、指数

它不是硬规则，只是提醒：$u$ 最好求导后更简单，$dv$ 最好能直接积分。

## 四格表

每题建议先列：

- $u$
- $du$
- $dv$
- $v$

然后再代入 $\int u\,dv=uv-\int v\,du$。
`,
    ),
    section(
      '基础例题模板',
      '用 x e^x、ln x、x cos x 这些题掌握结构。',
      String.raw`
## 例：$\int x e^x\,dx$

令

$$
u=x,\qquad dv=e^x\,dx
$$

则

$$
du=dx,\qquad v=e^x
$$

所以

$$
\int x e^x\,dx=xe^x-\int e^x\,dx=xe^x-e^x+C
$$

## 单函数也能分部

例如 $\int \ln x\,dx$，把 $1\,dx$ 当作 $dv$。
`,
    ),
    section(
      '重复分部与先换元再分部',
      '多项式乘指数或三角时，可能要连续分部。',
      String.raw`
## 重复分部

遇到 $x^n e^x$、$x^n\sin x$、$x^n\cos x$，通常让 $u=x^n$，因为每次求导次数都会下降。

## 先判断是否需要换元

有些题看起来像分部积分，但先换元会更轻：

$$
\int x^3\cos(x^2)\,dx
$$

可先令 $u=x^2$，把 $x^3\,dx$ 拆成 $x^2\cdot x\,dx$，再看是否需要分部。

先化简结构，再决定工具。
`,
    ),
    section(
      '定积分版本',
      '边界项 uv 也要代上下限，不能只处理剩余积分。',
      String.raw`
## 公式

$$
\int_a^b u\,dv=uv\big|_a^b-\int_a^b v\,du
$$

定积分分部时有两个地方要处理边界：

1. 边界项 $uv\big|_a^b$。
2. 剩余定积分 $\int_a^b v\,du$。

如果中途换元，也要保证上下限属于当前变量系统。
`,
    ),
    section(
      '分部积分自检',
      '主要检查角色、符号、边界和剩余积分是否真的变简单。',
      String.raw`
## 常见错误

- 把 $u$ 和 $dv$ 选反，导致剩余积分更难。
- 忘记减号：$uv-\int v\,du$。
- $v$ 积分时漏常数因子。
- 定积分边界项没有代入。
- 多次分部时符号没有跟住。

## 判断是否成功

分部后剩下的积分应当更简单。如果没有变轻，回头重新选 $u$ 和 $dv$。
`,
    ),
  ],

  'queue-mat136-06-differential-equations': [
    section(
      '微分方程和初值问题',
      '微分方程给变化率，初值从一族解中选出一条曲线。',
      String.raw`
## 基本概念

微分方程描述函数和它的导数之间的关系，例如：

$$
\frac{dy}{dx}=2x
$$

积分得到一族解：

$$
y=x^2+C
$$

若再给初值 $y(3)=5$，就可以求出唯一的 $C$。

## 做题顺序

先求通解，再代初值。不要一开始就把初值塞进导数方程里。
`,
    ),
    section(
      '直接积分与分离变量',
      '把 dy/dx 改写成可积分的形式。',
      String.raw`
## 直接积分

如果右边只含 $x$：

$$
\frac{dy}{dx}=f(x)
\quad\Rightarrow\quad
y=\int f(x)\,dx
$$

## 分离变量

如果可以整理成

$$
g(y)\,dy=f(x)\,dx
$$

就两边积分。

积分后通常会出现常数 $C$。如果有初值，用初值确定它。
`,
    ),
    section(
      '用微积分基本定理检查积分形式的解',
      '变上限积分求导时要同时用微积分基本定理和链式法则。',
      String.raw`
## 常见题型

题目给出一个候选函数：

$$
y(x)=\int_{a}^{g(x)} f(t)\,dt
$$

要求判断它是否满足某个微分方程。

直接求导：

$$
y'(x)=f(g(x))g'(x)
$$

如果下限也会动，则上限贡献减下限贡献。

这类题不一定需要算出积分的闭式表达；直接用微积分基本定理检查即可。
`,
    ),
    section(
      '斜率场怎么读',
      '斜率场把每个点的 dy/dx 画成一小段方向线。',
      String.raw`
## 读图规则

若

$$
\frac{dy}{dx}=F(x,y)
$$

每个点 $(x,y)$ 的小线段斜率就是 $F(x,y)$。

常见特征：

- 只依赖 $x$：同一竖线上的斜率相同。
- 只依赖 $y$：同一水平线上的斜率相同。
- 有零斜率线：解曲线经过那里会变平。
- 平衡解：若 $F(x,y)=0$ 对某个 $y$ 恒成立，解可能停在该水平线上。

匹配斜率场先看正负区域，再看零斜率线和条纹方向。
`,
    ),
    section(
      '欧拉方法',
      '用当前点的斜率走一小步，近似下一点。',
      String.raw`
## 更新公式

给步长 $h$，当前点是 $(x_n,y_n)$：

$$
y_{n+1}=y_n+hF(x_n,y_n)
$$

$$
x_{n+1}=x_n+h
$$

每一步都要用“当前点”的斜率，不是用终点斜率。

## 误差判断

如果真实解曲线向上凹，切线法常低估；如果向下凹，常高估。具体仍要结合图像和方程判断。
`,
    ),
    section(
      '微分方程自检',
      '检查变量、常数、初值和斜率场特征。',
      String.raw`
## 常见错误

- 忘记积分常数 $C$。
- 初值没有代回去求 $C$。
- 分离变量时把 $x$ 和 $y$ 混在同一侧。
- 微积分基本定理求导漏乘上限导数。
- 欧拉方法每一步没有更新斜率。
- 斜率场只靠视觉猜，不检查零斜率线。

## 最后检查

把答案对原微分方程求导验证一次，是最稳的收尾。
`,
    ),
  ],
};

export const examples = {
  'queue-mat136-05-integration-by-parts': [
    section(
      '例题 1：x e^x',
      '最基础的分部积分模板。',
      String.raw`
## 题目

计算

$$
\int x e^x\,dx
$$

## 解法

取

$$
u=x,\qquad dv=e^x\,dx
$$

则

$$
du=dx,\qquad v=e^x
$$

所以

$$
\int x e^x\,dx=xe^x-\int e^x\,dx=xe^x-e^x+C
$$
`,
    ),
    section(
      '例题 2：ln x',
      '单个对数也能把 1 dx 当作 dv。',
      String.raw`
## 题目

计算

$$
\int \ln x\,dx
$$

## 解法

令

$$
u=\ln x,\qquad dv=1\,dx
$$

则

$$
du=\frac1x\,dx,\qquad v=x
$$

所以

$$
\int \ln x\,dx=x\ln x-\int x\cdot \frac1x\,dx
=x\ln x-x+C
$$
`,
    ),
    section(
      '例题 3：先换元再分部',
      '有些题先换元会让分部积分更轻。',
      String.raw`
## 题目

计算

$$
\int x^3\cos(x^2)\,dx
$$

## 解法

先令

$$
w=x^2,\qquad dw=2x\,dx
$$

把 $x^3\,dx$ 写成 $x^2\cdot x\,dx$：

$$
\int x^3\cos(x^2)\,dx
=\frac12\int w\cos w\,dw
$$

再分部积分：取 $u=w$，$dv=\cos w\,dw$。

得到

$$
\frac12\left(w\sin w+\cos w\right)+C
=\frac12\left(x^2\sin(x^2)+\cos(x^2)\right)+C
$$
`,
    ),
    section(
      '例题 4：定积分分部',
      '边界项 uv 也要代入上下限。',
      String.raw`
## 题目

计算

$$
\int_0^1 x e^x\,dx
$$

## 解法

仍取 $u=x$，$dv=e^x\,dx$。定积分版本：

$$
\int_0^1 x e^x\,dx=xe^x\big|_0^1-\int_0^1 e^x\,dx
$$

计算：

$$
xe^x\big|_0^1=e
$$

$$
\int_0^1 e^x\,dx=e-1
$$

所以结果是

$$
e-(e-1)=1
$$
`,
    ),
  ],

  'queue-mat136-06-differential-equations': [
    section(
      '例题 1：初值问题',
      '先求通解，再用初值确定常数。',
      String.raw`
## 题目

解

$$
\frac{dy}{dx}=2x,\qquad y(3)=5
$$

## 解法

积分：

$$
y=x^2+C
$$

代入初值：

$$
5=3^2+C
$$

所以 $C=-4$，解为

$$
y=x^2-4
$$
`,
    ),
    section(
      '例题 2：分离变量',
      '把 y 和 x 放到不同侧再积分。',
      String.raw`
## 题目

解

$$
\frac{dy}{dx}=xy
$$

## 解法

若 $y\ne 0$，分离变量：

$$
\frac1y\,dy=x\,dx
$$

积分：

$$
\ln|y|=\frac{x^2}{2}+C
$$

指数化：

$$
y=Ce^{x^2/2}
$$

零解 $y=0$ 也满足原方程。
`,
    ),
    section(
      '例题 3：检查积分定义的解',
      '不需要算出积分，直接求导验证。',
      String.raw`
## 题目

令

$$
y(x)=\int_1^{x^2}\sin(t^3)\,dt
$$

求 $y'(x)$。

## 解法

由微积分基本定理和链式法则：

$$
y'(x)=\sin((x^2)^3)\cdot 2x=2x\sin(x^6)
$$

## 易错点

把上限 $x^2$ 代入 integrand 后，还要乘 $2x$。
`,
    ),
    section(
      '例题 4：欧拉方法走两步',
      '每一步都用当前点的斜率。',
      String.raw`
## 题目

用步长 $h=0.5$ 对

$$
y'=x+y,\qquad y(0)=1
$$

做两步欧拉近似。

## 解法

第 0 步：$(x_0,y_0)=(0,1)$，斜率 $0+1=1$。

$$
y_1=1+0.5(1)=1.5,\qquad x_1=0.5
$$

第 1 步：当前点 $(0.5,1.5)$，斜率 $2$。

$$
y_2=1.5+0.5(2)=2.5,\qquad x_2=1
$$

所以 $y(1)\approx 2.5$。
`,
    ),
  ],
};
