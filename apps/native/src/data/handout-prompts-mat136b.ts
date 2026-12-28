// Original question paragraphs, keyed by the image's Word paragraph ID.
// Preserve the printed notation and subparts. Crops contain only slope fields.
export const mat136bPrompts: Record<
  string,
  { text: string; figure?: [number, number, number, number]; options?: string[] }
> = {
  // MAT136-06
  '138ACDF7': {
    text: String.raw`Example
If we have:
$$
\frac{dy}{dx}=2x,y(3)=5
$$
Write $y$ in $x$ form.`,
  },
  '6F9A5E4C': {
    text: String.raw`Example
As a Scientist studying a particular fluid, you expect the pressure ($P$ measured in Pascals) and its volume ($V$ measured in $m^3$) to satisfy the equation
$$
\frac{dV}{dP}=-\frac{10^{-10}}{P}
$$
What type of a function do you expect $V(P)$ to be?`,
  },
  '0766BFCB': {
    text: String.raw`Example
Consider the differential equation:
$$
\frac{dy}{dx}=-2xe^{x^4}
$$
Which of the following functions is a solution of this differential equation?`,
  },
  '5661AAAC': {
    text: String.raw`Example
Consider the following differential equations
$$
\begin{aligned}
A.\quad &\frac{dy}{dx}=x(x-1)\\
B.\quad &\frac{dy}{dx}=x(y-2)\\
C.\quad &\frac{dy}{dx}=(2-y)(y+1)^2
\end{aligned}
$$
Three of the four slope fields below correspond to one of these differential equations. For the three that match, write the corresponding differential equation below each slope field.`,
    figure: [238, 529, 750, 775],
  },
  '71F7AE01': {
    text: String.raw`Example
Which of the following differential equations corresponds to the slope field down below?`,
    figure: [375, 170, 484, 350],
  },
  '10F9E045': {
    text: String.raw`Example
According to the Alle effect, a goldfish can have a higher chance of survival in a tank, if there are more goldfish around it. The population of N gold fish is modelled by
$$
\frac{dN}{dt}=N\left(\frac{N}{6}-1\right)\left(1-\frac{N}{20}\right)
$$
And initially there are $N(0)=7$ goldfish.
@@figure@@
Judging by the slope filed above, an approximation of the number of goldfish in the tank at $t=2$ by Euler’s method with step $\Delta t=0.5$ would be`,
    figure: [409, 330, 448, 445],
  },
  '3BCEB254': {
    text: String.raw`Example
Consider the following differential equation:
$$
\frac{dy}{dx}=-3x^2e^{-x^6}
$$
Which of the following functions is a solution of the differential equation?`,
  },
  // MAT136-07
  '75764C09': {
    text: String.raw`Example
Given the first six terms of the following sequence
$$
S_n=\frac{n(n+1)}{2}
$$`,
  },
  '63181943': {
    text: String.raw`Example:
$$
a_n=(0.2)^n
$$`,
  },
  '7DE1AC54': {
    text: String.raw`Example:
$$
a_n=(-0.2)^n
$$`,
  },
  '15CAFCB1': {
    text: String.raw`Example:
$$
a_n=3+e^{-2n}
$$`,
  },
  '5CF91F8D': {
    text: String.raw`Example:
$$
a_n=3+e^{2n}
$$`,
  },
  '4F295410': {
    text: String.raw`Example:
$$
a_n=\frac{2n+1}{n}
$$`,
  },
  '4B209212': {
    text: String.raw`Example:
$$
a_n=\frac{(-1)^n}{n}
$$`,
  },
  '6A172228': {
    text: String.raw`Example:
$$
a_n=\frac{\sin(n)}{n}
$$`,
  },
  '26715F70': {
    text: String.raw`Exercise:
Consider the sequence $(a_n)_{n\ge1}$ defined recursively by $a_1=1$ and
$$
a_n=\sqrt{2+a_{n-1}}
$$
Write down the first 3 term of the sequence, prove that it converges and determine its limit.`,
  },
  // MAT136-08
  '0FEC6600': {
    text: String.raw`Example
$$
\int_1^\infty\frac{1}{x^2}\,dx
$$`,
  },
  '24058604': {
    text: String.raw`Example
$$
\int_1^\infty\frac{1}{x}\,dx
$$`,
  },
  '550AEC65': {
    text: String.raw`Example
$$
\int_0^1\frac{1}{\sqrt{x}}\,dx
$$`,
  },
  '390D0FE5': {
    text: String.raw`Example
$$
\int_0^1\frac{1}{x^2}\,dx
$$`,
  },
  '77D481B0': {
    text: String.raw`Example
Determine whether the following integrals converge or diverge
$$
\int_1^\infty\frac{\sin x}{x^2}\,dx
$$`,
  },
  '2063F374': {
    text: String.raw`Example
Determine whether the following integrals converge or diverge
$$
\int_0^1\frac{\sec^2 x}{x\sqrt{x}}\,dx
$$`,
  },
  '54D035F6': {
    text: String.raw`Example
Determine whether the following integrals converge or diverge
$$
\int_0^\pi\frac{\sin^2 x}{\sqrt{x}}\,dx
$$`,
  },
  '7D5D076F': {
    text: String.raw`Example
Determine whether the following integrals converge or diverge
$$
\int_1^\infty\frac{2+e^{-x}}{x}\,dx
$$`,
  },
  '67146EFE': {
    text: String.raw`Example
Determine whether the following integrals converge or diverge
$$
\int_0^\infty\frac{1}{\sqrt{x}(1+x)}\,dx
$$`,
  },
  '055C936B': {
    text: String.raw`Example:.
$$
\int_0^\infty\sin x\,dx
$$`,
  },
  '6CBED087': {
    text: String.raw`Example:
$$
\int_1^\infty\frac{1}{x^3\sqrt{x^2+1}}\,dx
$$`,
  },
  '0E829833': {
    text: String.raw`Example:
$$
\int_1^\infty\frac{(1+e^{-x})}{\sqrt{x}}\,dx
$$`,
  },
  '5CEB5190': {
    text: String.raw`Example:
$$
\int_0^\infty\frac{x^2+1}{x^4+1}\,dx
$$`,
  },
  '78550E28': {
    text: String.raw`Example:
$$
\int_0^\infty\frac{1}{x^{\frac12}+x^{\frac32}}\,dx
$$`,
  },
  '5450635A': {
    text: String.raw`Example:
$$
\int_0^\infty\frac{1}{x^2-3x+2}\,dx
$$`,
  },
  '78025596': {
    text: String.raw`Example
计算
$$
\int_0^1\frac{1}{(x-1)(x-2)}\,dx
$$`,
  },
  '7536D978': {
    text: String.raw`Example
$$
\int\frac{3x^2+5x+1}{(x-1)(x^2+1)^2}\,dx
$$`,
  },
  '1493176A': {
    text: String.raw`Example:
You are given the fact that $\int_0^\infty e^{-x^2}\,dx=\frac{\sqrt{\pi}}{2}$. Use it to evaluate:
$$
\int_2^\infty e^{-\frac{(x-2)^3}{5}}\sqrt{x-2}\,dx
$$`,
  },
  // MAT136-09
  '65BB0DA5': {
    text: String.raw`Example
Investigate the convergence of the series with $a_n=\frac{1}{n(n+1)}$
$$
\sum_{n=1}^\infty a_n=\frac12+\frac16+\cdots
$$`,
  },
  '5785B5C5': {
    text: String.raw`Example
$$
\sum_{n=1}^\infty(-1)^{n-1}
$$`,
  },
  '41A5828F': {
    text: String.raw`Example
$$
\sum_{n=1}^\infty\frac{2}{n+1}
$$`,
  },
  '41D784B5': {
    text: String.raw`Example
$$
\sum_{n=1}^\infty\frac{2n^2+1}{3n^2-1}
$$`,
  },
  '62269635': {
    text: String.raw`Example
$$
\sum_{n=1}^\infty\frac{5^{\frac{1}{n}}+1}{6}
$$`,
  },
  '24440913': {
    text: String.raw`Example
$$
\sum_{n=0}^\infty\cos(n\pi)
$$`,
  },
  '408C792C': {
    text: String.raw`Example
$$
\sum_{n=1}^\infty\frac{1}{n^2}
$$`,
  },
  '22FD490E': {
    text: String.raw`Example
$$
\sum_{n=2}^\infty\frac{\ln n}{n}
$$`,
  },
  // The source uses x in both of these summands, and dx in the second.
  '348B69E5': {
    text: String.raw`Example
判断以下级数是否收敛/发散
$$
\sum_{n=1}^\infty\frac{1}{n^2+3n}
$$`,
  },
  '6EF8D67B': {
    text: String.raw`Example
Analyze
$$
\sum_{n=0}^\infty\frac{5^n}{n!}
$$`,
  },
  '65DD86F6': {
    text: String.raw`Example:
Study the convergence of the following series
$$
\sum_{n=1}^\infty\frac{n(n+2^n)}{n2^n}
$$`,
  },
  '1819078D': {
    text: String.raw`Example:
$$
\sum_{n=1}^\infty\frac{1}{e^n}
$$`,
  },
  '1A8FB2E5': {
    text: String.raw`Example:
$$
\sum_{n=1}^\infty\frac{n+1}{2n+3}
$$`,
  },
  '3678BDEC': {
    text: String.raw`Example:
$$
\sum_{n=1}^\infty\frac{n5^n}{10^{n+1}}
$$`,
  },
  '6769E4BD': {
    text: String.raw`Example:
$$
\sum_{n=1}^\infty\frac{n^2 2^n}{(2n-1)!}
$$`,
  },
  '7390FEDA': {
    text: String.raw`Example
Apply the Ratio Test to determine convergence or divergence, or state the test is inconclusive
$$
\sum_{n=1}^\infty\frac{2n^2}{(2n+5)!}
$$`,
  },
  '514750BD': {
    text: String.raw`Example
Consider the series $\sum_{n=1}^\infty\frac{9^n}{(n+1)6^{2n+1}}$. Evaluate the following limit.
$$
\lim_{n\to\infty}\left|\frac{a_{n+1}}{a_n}\right|
$$`,
  },
  '27BBEA6A': {
    text: String.raw`Example
Apply the Ratio Test to determine convergence or divergence, or state the test is inconclusive
$$
\sum_{n=1}^\infty\frac{256^{\frac{n}{2}}}{4^{2n}}
$$`,
  },
  '598D853A': {
    text: String.raw`Example
Determine:
$$
A_n=\frac{4096^{\frac{n}{2}}}{8^{2n}}
$$
1. Whether $\sum_{n=1}^\infty A_n$ is convergence`,
  },
  // MAT136-10
  '76794FE3': {
    text: String.raw`Example
$$
f(x)=\sum_{n=1}^\infty\frac{n^2}{5^n}(x-2)^n
$$`,
  },
  '46B284EB': {
    text: String.raw`Example
Show that the following power series converges for all x:
$$
1+x+\frac{x^2}{2!}+\frac{x^3}{3!}+\cdots
$$`,
  },
  '044E3149': {
    text: String.raw`Example
Determine the radius of convergence of the series
$$
\frac{x-1}{3}-\frac{(x-1)^2}{2*3^2}+\frac{(x-1)^3}{3*3^3}-\frac{(x-1)^4}{4*3^4}+\cdots
$$`,
  },
  '5B9723A7': {
    text: String.raw`Example
Determine the radius of convergence of the series
$$
\frac{x-1}{3}+\frac{(x-1)^2}{2*3^2}+\frac{(x-1)^3}{3*3^3}+\frac{(x-1)^4}{4*3^4}+\cdots
$$`,
  },
  // MAT136-11
  '74266209': {
    text: String.raw`Example
写出 $e^x$ 的麦克劳林级数`,
  },
  '1B8AAE14': {
    text: String.raw`Example
写出 $\cos x$ 的麦克劳林级数`,
  },
  '2A2359EF': {
    text: String.raw`Example:
写出 $\frac{1}{1-x}$ 的麦克劳林级数`,
  },
  '5B000022': {
    text: String.raw`Example:
假设我站在 $a=0$ 附近,那么
$$
e^x
$$
可以写成`,
  },
  '328EC4DD': {
    text: String.raw`Example:
$$
\frac13(2x+\cos x)
$$
Hint:
$$
\cos x=1-\frac{x^2}{2!}+\frac{x^4}{4!}-\frac{x^6}{6!}+\cdots
$$`,
  },
  '222A524B': {
    text: String.raw`Example:
写出泰勒展开的前 4 项
$$
e^x\cos x
$$
Hint:
$$
e^x=1+x+\frac{x^2}{2!}+\cdots+\frac{x^n}{n!}+\cdots
$$`,
  },
  '5B000030': {
    text: String.raw`那么我们来研究一下 $A(x)=e^x$
$$
a_0=1,a_1=\frac{1}{1!},a_2=\frac{1}{2!},a_3=\frac{1}{3!},a_4=\frac{1}{4!}
$$
$B(x)=\cos x$
$$
b_0=1,b_1=0,b_2=-\frac{1}{2!},b_3=0,b_4=\frac{1}{4!},b_5=0,b_6=-\frac{1}{6!}
$$
那么`,
  },
  '1A23E8A2': {
    text: String.raw`Series by substitution
Find the Taylor series about $x=0$ for $f(x)=\frac{1}{1+x^2}$
Hint:
$$
\frac{1}{1+x}=\sum_{n=0}^\infty(-1)^n x^n=1-x+x^2-x^3+x^4+\cdots,\quad |x|<1
$$`,
  },
  '3C9B903F': {
    text: String.raw`Series by Differentiation
Find the Taylor series about $x=0$ for $f(x)=\frac{1}{(1-x)^2}$ from $\frac{1}{1-x}$
Hint:
$$
\frac{1}{1-x}=\sum_{n=0}^\infty x^n,\quad |x|<1
$$`,
  },
  '2C7E85C6': {
    text: String.raw`Example:
Use ratio test to find the radius of convergence of the power series
$$
2x+2^2(2x)^2+3^2(2x)^3+4^2(2x)^4+\cdots
$$`,
  },
  '63754945': {
    text: String.raw`Example:
Consider the function $y=1-\sin(x^2)$
Write the Taylor expansion for this function about $x=0$`,
  },
  '005E7C4D': {
    text: String.raw`Example:
Consider the function $y=1-\sin(x^2)$
What is the radius of convergence for this function`,
  },
};
