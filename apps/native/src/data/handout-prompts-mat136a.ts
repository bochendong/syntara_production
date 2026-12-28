// Original MAT136 prompts, keyed by the Word paragraph containing the scan.
// The optional rectangle keeps the diagram without duplicating the text.
export const mat136aPrompts: Record<
  string,
  { text: string; figure?: [number, number, number, number]; options?: string[] }
> = {
  // Lecture 01
  '27C77B34': {
    text: String.raw`Example
(5 points) Charles the cougar runs in one direction along a straight path, with velocity $v(t)=6\sqrt{t}$ in metres per second, where $t$ is the time in seconds since he started running.

Which of the following is a **right-hand sum** that estimates the distance that Charles travelled from time $t=2$ seconds to $t=4$ seconds? Select one correct answer and sketch the sum below.

Illustrate the sum on the graph below.`,
    options: [
      String.raw`$\displaystyle\sum_{i=0}^{3}6\sqrt{\frac{i}{2}}\cdot\frac{1}{2}$`,
      String.raw`$\displaystyle\sum_{i=1}^{4}6\sqrt{\frac{i}{2}}\cdot\frac{1}{2}$`,
      String.raw`$\displaystyle\sum_{i=2}^{4}6\sqrt{\frac{i}{2}}\cdot\frac{1}{2}$`,
      String.raw`$\displaystyle\sum_{i=4}^{8}6\sqrt{\frac{i}{2}}\cdot\frac{1}{2}$`,
      String.raw`$\displaystyle\sum_{i=5}^{8}6\sqrt{\frac{i}{2}}\cdot\frac{1}{2}$`,
    ],
    figure: [60, 435, 1138, 357],
  },
  '6056C05F': {
    text: String.raw`Example
Let $f:[a,b]\to R$ be any real valued function that is both continuous and strictly increasing.

Then, prove/disprove (finding counter-example) that $\forall n\in N,R_n\le R_{n+1}$.`,
  },
  '59AC80E2': {
    text: String.raw`Example
Consider the following Riemann sum approximation with $n$ subdivisions to $\int_a^b f(x)\,dx$.
@@figure@@
a) Is it a left or right Riemann sum?

b) What are $a,b,n$ and $\Delta x$?`,
    figure: [465, 190, 325, 218],
  },
  '5D6DF609': {
    text: String.raw`Example
Find a four-term Left Riemann sum approximation for the integral below. Show all of your reasoning. Is this a under-estimate or a over-estimate?
$$
\int_{30}^{38}\sqrt{x}\,dx
$$`,
  },
  '238E038A': {
    text: String.raw`Example
Write the Riemann sum for the above integral
$$
\int_a^b\frac{x}{1+x^4}\,dx
$$`,
  },
  '7103D7F4': {
    text: String.raw`Example
What is the value of $b$ and $f(x)$
$$
\int_0^b f(x)\,dx=\lim_{n\to\infty}\sum_{i=1}^{n}\frac5n\left(7-\left(\frac{5i}{n}\right)^2\right)
$$`,
  },
  '4B1894C7': {
    text: String.raw`Example
What is the value of $b$ and $f(x)$
$$
\int_0^b f(x)\,dx=\lim_{n\to\infty}\sum_{i=1}^{n}\frac5n\left(7-\frac{5i}{n}\right)^2
$$`,
  },
  '5FB411AA': {
    text: String.raw`Example
What is the value of $b$ and $f(x)$
$$
\int_0^b f(x)\,dx=\lim_{n\to\infty}\sum_{i=1}^{n}\frac6n\left(\frac{12i}{n}-\left(\frac{6i}{n}\right)^2\right)
$$`,
  },
  '5B00004F': {
    text: String.raw`(5 points) To control its depth, a submarine pumps water into a tank called the “ballast tank”. The more water in its ballast tank, the deeper it can dive. Let $V=f(t)$ be the volume of water (measured in litres) in a submarine’s ballast tank $t$ minutes after leaving the dock. The graph below represents the rate of change of the volume of water in the tank during the first 8 minutes after leaving dock.`,
    figure: [211, 145, 835, 268],
  },
  '3CAA6237': {
    text: String.raw`Example:
Let $f(x)=\sin^2 x$. Define $F(x)=\int_0^x f(t)\,dt$

What is $F''(\frac{\pi}{2})$`,
  },
  '2F9234DD': {
    text: String.raw`$$
F(x)=\int_{u(x)}^{v(x)}f(t)\,dt
$$

$$
F'(x)=f(v(x))v'(x)-f(u(x))u'(x)
$$`,
  },
  '6938FFEA': {
    text: String.raw`Example:
For each function $F$ below, find all of its critical points.
$$
F(x)=\int_{x^2}^1 t-1\,dt
$$`,
  },
  '0C6603BC': {
    text: String.raw`$$
F(x)=\int_0^{\sin x}1\,dt
$$`,
  },
  '3CEC1484': {
    text: String.raw`Example:
Find derivative of or differentiate below functions
$$
g(x)=\int_0^x\sqrt{t+t^3}\,dt
$$`,
  },
  '0E103D4C': {
    text: String.raw`Example:
$$
F(x)=\int_x^0\sqrt{1+\sec t}\,dt
$$`,
  },
  '558C2C20': {
    text: String.raw`Example:
$$
g(x)=\int_{2x}^{3x}\frac{u^2-1}{u^2+1}\,du
$$`,
  },
  '494FCBFE': {
    text: String.raw`(b) Suppose $\int_1^5 f(x)\,dx=1$ and $\int_1^8 f(x)\,dx=4$. Determine $\int_5^8 (2f(x)+3)\,dx$.`,
  },
  '5B000078': { text: String.raw`(b) Evaluate $\int_{-1}^1 |x|\,dx$.` },
  '69590F09': {
    text: String.raw`Example
$$
\int 10x^4-2\sec^2 x\,dx
$$`,
  },
  '495704E8': {
    text: String.raw`Example
$$
\int (x+1)(x+2)\,dx
$$`,
  },
  '4CFE275C': {
    text: String.raw`Example
$$
\int \frac1x+e^{7x}+x^\pi+7\,dx
$$`,
  },
  '3ECA7730': {
    text: String.raw`Example
$$
\int \frac5{\sqrt{1-x^2}}\,dx
$$`,
  },
  '4FCE45CA': {
    text: String.raw`Example
$$
\int \frac1{5+5x^2}\,dx
$$`,
  },
  '6EC99100': {
    text: String.raw`Exercise:
$$
\int_1^2 \frac1x-\frac1{x^2}\,dx
$$`,
  },
  '6F2F5C5B': {
    text: String.raw`Example
$$
\int_0^{\frac{\pi}{3}}\tan x\cos x\,dx
$$`,
  },
  '399024C6': {
    text: String.raw`Example:
If we let
$$
G(x)=x^3\int_{x^4}^{0}\cos(-t^2)\,dt
$$
What is $G'(x)$?`,
  },

  // Lecture 03
  '0C11C449': {
    text: String.raw`Example:
Evaluate $\int\sqrt{5+4x-x^2}\,dx$`,
  },
  '3876F0DD': {
    text: String.raw`Example:
Assume $\alpha>0$, calculate
$$
\int_a^b\sqrt{\alpha^2-x^2}\,dx
$$`,
  },
  '203F2869': {
    text: String.raw`Example:
$$
\int_0^1\frac{x^2}{\sqrt{4-x^2}}\,dx
$$`,
  },
  '2958695B': {
    text: String.raw`Example:
$$
\int_{\frac{\sqrt{2}}{3}}^{\frac{2}{3}}\frac{1}{x^5\sqrt{9x^2-1}}\,dx
$$`,
  },
  '1CD1FFDD': {
    text: String.raw`Example:
化简成带三角函数的积分
$$
\int\frac{x^2}{\sqrt{x^2+16}}\,dx
$$`,
  },

  // Lecture 04
  '455ED8DD': {
    text: String.raw`把下列黎曼积分，转化为定积分
$$
\lim_{n\to\infty}\sum_{i=1}^n\left(2\sqrt{49-h_i^2}\right)\Delta h
$$`,
  },
  '6A058783': {
    text: String.raw`Exercise:
$$
\int(1+\tan^2 x)\sqrt{1-\cos^2 x}\,dx
$$`,
  },
  '0BFC3F96': {
    text: String.raw`Exercise:
Determine the total area of the region bound between $y=x^2$ and $y=\sqrt{x}$.`,
  },
  '795209D3': {
    text: String.raw`Exercise:
Determine the total area of the region bound between them.
$$
f(x)=|2x|,\,g(x)=x+2
$$`,
  },
  '1DF3D858': {
    text: String.raw`Exercise:
Determine the total area of the region bound between them.
$$
f(x)=\sin 2x,\,g(x)=\cos 2x,\,\text{on }[0,\tfrac{\pi}{2}]
$$`,
  },
  '3A8DE12C': {
    text: String.raw`Review:
Determine the tangent line approximation of the integral function
$$
f(x)=x^2
$$
At $x=2$`,
  },
  '05C2BE33': {
    text: String.raw`Example
使用水平切片建立定积分来计算等腰三角形的面积`,
    figure: [314, 115, 620, 578],
  },
  '3E0A1769': {
    text: String.raw`Example
使用水平切片建立定积分来计算半圆的面积`,
    figure: [349, 153, 549, 548],
  },
  '4344AB82': {
    text: String.raw`Example
使用水平切片建立定积分来计算圆锥的面积`,
    figure: [250, 115, 748, 466],
  },
  '3EBE6DBF': {
    text: String.raw`Example
使用水平切片建立定积分来计算圆球的面积`,
    figure: [239, 113, 768, 425],
  },
  '6522580B': {
    text: String.raw`Example
埃及开罗的吉萨大金字塔建于 4500 多年前，高 481 英尺，底座为 756 英尺 x 756 英尺的正方形。计算其原始体积（以立方英尺为单位）。`,
    figure: [310, 166, 627, 366],
  },
  '07425EE8': {
    text: String.raw`Example
The region bounded by the curve $y=e^{-x}$ and the $x$-axis between $x=0$ and $x=1$ is revolved around the $x$-axis. Find the volume of this solid of revolution.`,
    figure: [374, 180, 524, 470],
  },
  '3D6B0AAD': {
    text: String.raw`Example
A table leg in Figure below has a circular cross section with radius $r$ cm at a height of $y$ cm above the ground given by $r=3+\cos\left(\frac{\pi}{25}y\right)$. Find the volume of the table leg.`,
    figure: [513, 259, 217, 355],
  },

  // Lecture 05
  '54DE8EB3': {
    text: String.raw`$$
\int_a^b u(x)v'(x)\,dx=\big[u(x)v(x)\big]_a^b-\int_a^b u'(x)v(x)\,dx
$$

解题思路：
一般规律：选择 u 的时候，以下列优先级选择：
1. Log
2. Polynomials
3. Exponential Functions`,
  },
  '07D0826A': {
    text: String.raw`Example:
Evaluate $\int xe^x\,dx$`,
  },
  '70EC6043': {
    text: String.raw`Example:
Evaluate $\int\ln x\,dx$`,
  },
  '74471C94': {
    text: String.raw`Example:
Evaluate $\int x\ln x\,dx$`,
  },
  '0BE5228D': {
    text: String.raw`Example:
$$
\int x^3e^x\,dx
$$`,
  },
  '4E9ED1EF': {
    text: String.raw`Example:
$$
\int\sin x\cos x\,dx
$$`,
  },
  '55F8A1A9': {
    text: String.raw`Example:
$$
\int\frac{1}{\sqrt{4x-1}}\,dx
$$`,
  },
  '52011A88': {
    text: String.raw`Example:
$$
\int x^3\cos x^2\,dx
$$`,
  },
  '4D37B3B2': {
    text: String.raw`Example:
$$
\int_0^1\tan^{-1} x\,dx
$$`,
  },
  '686DD012': {
    text: String.raw`Example:
$$
\int\frac{\ln((\ln x)^3)}{x}\,dx
$$`,
  },
  '20D953C2': {
    text: String.raw`Example:
Use integration by parts to write the following expression in a form which has no integrals. Your answer will be in terms of $f$.
$$
\int f''(x)\ln(x)\,dx+\int\frac{f(x)}{x^2}\,dx
$$`,
  },
  '2B55738E': {
    text: String.raw`Example:
Suppose $f$ is continuous and increasing. Furthermore, $f(0)=0,f(1)=1$, and
$$
\int_0^1 f(x)\,dx=\frac13
$$
Evaluate the integral
$$
\int_0^1 f^{-1}(x)\,dx
$$`,
  },
  '4F5D329A': {
    text: String.raw`(9 points) The table below contains certain values of a function $f$ and its derivative. Assume that the graph of $f$ is nice and smooth and doesn’t have any cusps or discontinuities; $f''(x)$ exists everywhere.
$$
\begin{array}{|c|c|c|c|c|c|c|}\hline
x&0&1&2&3&4&5\\\hline
f(x)&2&0.25&0.6&1&4.5&8\\\hline
f'(x)&-4&-2&0.5&2&3.5&6.5\\\hline
\end{array}
$$
Calculate the **exact value** of each of the following definite integrals, using the information provided. Do not round your answers. If you do not have enough information to do so, then please write “NA” as your answer and explain what other information you’d need.`,
  },
};
