export const logicPrompts: Record<
  string,
  { text: string; figure?: [number, number, number, number]; options?: string[] }
> = {
  '48E9D689': {
    text: String.raw`$$
R=(\forall x\in\mathbb{R})(\exists y\in\mathbb{R})\left[(y\ge 0)\implies (|x-y|=|x|-|y|)\right].
$$`,
  },
  '07BA2E72': {
    text: String.raw`$$
R=(\forall x\in\mathbb{N})(P(x)\land Q(x))\implies(\exists x\in\mathbb{N})\left(\frac{x^2-1}{2}\in\mathbb{Z}\right).
$$`,
  },
  '32BD5B89': {
    text: String.raw`If you were going to use a proof by contradiction to prove the following theorem, which of these would be appropriate assumption to make?
$$
\exists x\in D,\forall y\in C,(P(x)\land P(y))\to Q(x)
$$`,
  },
  '7EB95E19': {
    text: String.raw`$$
\left\{\begin{array}{c}
a_1=2\\
a_{n+1}=3\cdot a_n\ \text{(for }n=1,2,\ldots\text{)}
\end{array}\right.
$$`,
  },
  '5E17A3BF': {
    text: String.raw`Let $P(n)$ be the statement that $10^n-1$ is divisible by 11.

As the base case, we consider $n=\textcolor{#247637}{\boxed{2}^{\checkmark}}$, in which case $\textcolor{#247637}{\boxed{10^{(2)}-1=99}^{\checkmark}}$ is divisible by 11, showing that $P(\textcolor{#247637}{\boxed{2}^{\checkmark}})$ is true.

Now assume $P(\textcolor{#bf2727}{\boxed{k}^{\times}})$ is true and let's show that $P(\textcolor{#bf2727}{\boxed{k+2}^{\times}})$ is true; that is, we assume that $10^{\textcolor{#bf2727}{\boxed{k}}}-1$ is divisible by 11 for some natural number $k\ge 1$ and we'll show that $10^{\textcolor{#bf2727}{\boxed{k+2}}}-1$ is divisible by 11. By hypothesis, we know that $11\mid 10^{\textcolor{#bf2727}{\boxed{k}}}-1$, and so we can write $10^{\textcolor{#bf2727}{\boxed{k}}}-1=11m$ for some integer $m$. Thus
$$
\begin{aligned}
10^{\textcolor{#bf2727}{k+2}}-1
&=\textcolor{#bf2727}{\boxed{10}}(10^{\textcolor{#bf2727}{k}})-1&&\text{exponent rules}\\
&=\textcolor{#bf2727}{\boxed{10}}(10^{\textcolor{#bf2727}{k}}-1+1)-1\\
&=\textcolor{#bf2727}{\boxed{10}}(10^{\textcolor{#bf2727}{k}}-1)+\textcolor{#247637}{\boxed{99}}&&\text{simplify}\\
&=\textcolor{#bf2727}{\boxed{10}}(\textcolor{#247637}{\boxed{11}}m)+\textcolor{#247637}{\boxed{99}}&&\text{by induction hypothesis}\\
&=11(\textcolor{#bf2727}{\boxed{10m+9}})&&\text{factor}
\end{aligned}
$$
Thus $P(\textcolor{#bf2727}{\boxed{k+2}^{\times}})$ is true, showing that $10^n-1$ is divisible by 11 for all even naturals.`,
  },
  '1E369D3D': {
    text: String.raw`(10 marks) Let $F_n$ be the Fibonacci sequence, given by $F_1=1$, $F_2=1$ and $F_{n+1}=F_n+F_{n-1}$ for any $n>1$. Prove that if $n$ is divisible by 3, then $F_n$ is even. **Use mathematical induction (any other proof technique will NOT get any marks).**`,
  },
  '6AB29A33': {
    text: String.raw`(10 points) Consider the following game of *infinite hopscotch*, where all of the positive integers are laid out in a row of squares on the ground in ascending order. To play the game, each player tosses a coin onto this infinite row of numbers and has to hop through the squares, landing on the space containing their coin in order to retrieve it.

As an additional rule, suppose that players are only allowed to hop five spaces, eight spaces, or nine spaces forward at a time. For example, a player can go to square 5 as their first move:
@@figure@@
Show that if a player’s coin lands on the thirteenth square, or any square after that, then that player will always be able to retrieve their coin.`,
    figure: [215, 329, 1063, 217],
  },
  '3B6A2B8F': {
    text: String.raw`Imagine that your country’s postal system only issues 2 cent and 5 cent stamps. Prove that it is possible to pay for postage using only these stamps for any amount $n$ cents, where $n$ is at least 4.`,
  },
  '334D66B6': {
    text: String.raw`What can we assume for a weak induction proof of this problem?`,
    options: [
      String.raw`It is possible to pay for postage using 2 cents and 5 cents stamps for any amount $n$ cents. And then prove this is True for $n-1$.`,
      String.raw`It is possible to pay for postage using 2 cents and 5 cents stamps for any amount $n+1$ cents. And then prove this is True for $n+1$.`,
      String.raw`It is possible to pay for postage using 2 cents and 5 cents stamps for any amount $n-1$ cents. And then prove this is True for $n$.`,
      String.raw`It is possible to pay for postage using 2 cents and 5 cents stamps for any amount $n=4$ cents. And then prove this is True for $n$.`,
    ],
  },
  '4B05818C': {
    text: String.raw`Suppose that $P$, $Q$ and $R$ are predicates.

(i) (2 points) Write the truth table for $P\implies Q$.

(ii) (8 points) Use truth tables to show that $(P\lor Q)\implies R$ is equivalent to $(P\implies R)\land(Q\implies R)$.`,
  },
  '13AE7B99': {
    text: String.raw`(7 marks) Let $A=\mathbb{Z}\times(\mathbb{Z}-\{0\})$. Define a relation $\sim$ on $A$ by the following:
$$
(a,b)\sim(c,d)\ \text{if and only if}\ ad=bc.
$$
(a) (6 marks) Prove that $\sim$ is an equivalence relation on $A$.

(b) (1 marks) Find a condition on $a$ and $b$ such that $[(a,b)]=[(-2,5)]$.`,
  },
  '40F7CE7F': {
    text: String.raw`1.001: $Z$
1.002: $P\to Q$
1.003: $({\sim}S\to PQ)$
1.004: $({\sim}P\to(Q\to P))$
1.005: $(P\to(Q{\sim}R))$
1.006: $(P\to Q\to R)$
1.007: $(({\sim}({\sim}P\to Q)\to Q)\to R)$
1.008: $({\sim}P\to(Q\to{\sim}R)\to S)$
1.009: $({\sim}({\sim}P)\to Q)$
1.010: $\sim({\sim}({\sim}P\to Q))$
1.011: $\sim{\sim}({\sim}(P\to{\sim}Q))$
1.012: $((P\to Q)\to{\sim}G)$
1.013: $({\sim}((P\to Q)\to R)\to(P\to{\sim}Q))$
1.014: $((P\to Q)\to R)$
1.015: $(P)$`,
  },
  '104EFA5F': {
    text: String.raw`$$
\sim Q\ \therefore\ (P\to Q)\to{\sim}P
$$`,
  },
  '7B191947': {
    text: String.raw`$$
\sim(P\to Q)\to Q\ \therefore\ P\to Q
$$`,
  },
  '6DF8D893': {
    text: String.raw`$$
(Q\to{\sim}{\sim}S)\to({\sim}R\to{\sim}S)\ \therefore\ S\to R
$$`,
  },
  '2CEEE86E': {
    text: String.raw`Problem: $\forall x Fx\ \therefore\ \forall y Gy$
$$
\begin{array}{rll}
1 & \text{Show }\forall y Gy & \text{"show conc"}\\
2 & \quad\forall x Fx & \text{pr1 r}\\
3 & \quad\forall y Fy & \text{pr1 av/y}
\end{array}
$$`,
  },
  '09229705': {
    text: String.raw`$Fa,Gb(a)\ \therefore\ \exists x(Fx\land Gb(x))$

QN is disabled. Use UI, EI, and EG in your derivations.
$$
\begin{array}{rll}
1 & \text{Show }\exists x(Fx\land Gb(x)) & \text{"show conc"}\\
2 & \quad\exists x Fx & \text{pr1 EG}\\
3 & \quad\exists x Gb(x) & \text{pr2 EG}\\
4 & \quad\exists x Fx\land\exists x Gb(x) & \text{2 3 ADJ}
\end{array}
$$`,
  },
};
