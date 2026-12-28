// Transcribed from the original question images. Paragraph IDs and the
// embedded image must both match before any original content is replaced.
export type HandoutPrompt = {
  text: string;
  figure?: [number, number, number, number];
  options?: string[];
};

const assignment = String.raw`Let $P,Q,R,S,W$ be arbitrary propositions. Given the following three compound propositions, recover a truth-value assignment which renders all of the propositions true simultaneously.
$$
\left\{\begin{array}{ll}
(P\land R)\Longleftrightarrow S & (\star)\\
\neg(P\Longrightarrow (Q\lor W)) & (\star\star)\\
(S\Longrightarrow W)\land(\neg R\Longrightarrow\neg W) & (\star\star\star)
\end{array}\right.
$$`;

export const handoutPrompts: Record<string, HandoutPrompt> = {
  '097B3527': { text: assignment },
  '2D47B7FE': { text: assignment },
  '6B8ECE6F': { text: assignment },
  '03E46C1F': {
    text: String.raw`(10 points) Much of this question will involve creating truth tables. Note that while truth tables are valid proofs, your solution should still contain words explaining your setup, and how you used the truth tables to arrive at your results.

(a) (2 points) Suppose that $P,Q,$ and $R$ are propositions. Prove the following distributive properties:
$$
\begin{gathered}
P\land(Q\lor R)=(P\land Q)\lor(P\land R)\quad\text{and}\\
P\lor(Q\land R)=(P\lor Q)\land(P\lor R).
\end{gathered}
$$
(b) (2 points) A tautology is a logical expression that always evaluates as True. If $P$ and $Q$ are propositions, determine which of the following expressions are tautologies:
i. $P\lor(Q\Longrightarrow P)$
ii. $P\lor(\neg P)$
iii. $P\Longrightarrow(P\lor Q)$
iv. $(P\Longrightarrow Q)\lor(P\Longrightarrow\neg Q)$.

(c) (2 points) A contradiction is a logical expression that always evaluates as False. If $P$ and $Q$ are propositions, determine which of the following expressions are contradictions.
i. $P\land\neg P$
ii. $(P\land Q)\Longrightarrow\neg Q$
iii. $P\Longrightarrow(\neg P)$
iv. $(P\Longrightarrow Q)\land((\neg Q)\land P)$

(d) (4 points) Suppose that $P$ and $Q$ are propositions. Without using a truth table, simplify the following expression as much as possible:
$$
(P\land Q)\lor(P\land\neg Q)\lor((\neg P)\land Q).
$$`,
  },
  '56F9CFA4': {
    text: String.raw`(a) Consider a compound predicate $S$ consisting of two constituent predicates $P$ and $Q$. The predicate $S$ returns true precisely when an even number of its constituent predicates are true. Using only the classical operations of AND $(\land)$, OR $(\lor)$, and NOT $(\neg)$, construct $S$. Use a truth-table to verify that your answer is correct.

(b) Now consider the case of a compound predicate $U$ which consists of three constituent predicates $P,Q,$ and $R$, and returns true precisely when an even number of its constituent predicates are true. Let $S$ be the compound predicate you constructed in part (a). Using only the predicates $R$ and $S$, and the classical operations of AND $(\land)$, OR $(\lor)$, and NOT $(\neg)$, construct $U$. Use a truth-table to verify that your answer is correct.`,
  },
  '9DABB681': {
    text: 'Which of these could be graphs of functions? (Which pass the vertical line test?)',
    figure: [0, 253, 873, 212],
  },
  '4E4BD81E': { text: '', figure: [0, 253, 873, 212] },
  '284EF1E5': {
    text: String.raw`Are the following statements true or false? (Optional extra example.)
I. If $f(x)=\frac1{\sqrt x}$, then $\dfrac{\frac1{\sqrt{3+h}}-\frac1{\sqrt3}}{h}$ is the slope of the tangent of $f$ at $x=3$.
II. If $f$ is an odd function with domain $(-\infty,\infty)$ and $f'(4)=2$ then $f'(-4)=-2$.
III. If $f$ is an odd function with domain $(-\infty,\infty)$ and $f'(4)=2$ then $f'(-4)=2$.`,
  },
};

export const graphPrompts: Record<string, HandoutPrompt> = {
  '569FC694': { text: '', figure: [0, 8, 580, 572] },
  '019B34D7': {
    text: String.raw`Example
A study found that for dogs of a certain breed, the likelihood of kidney disease is related to weight.
$W$ = weight in kg
$R$ = rate of kidney disease, per 1000 dogs
@@figure@@
a) If a dog weighs a lot, is it **more or less likely** to have kidney disease than a dog that weighs less?

b) What type of model do you think would be appropriate here? (Linear, quadratic, exponential, something else?)`,
    figure: [254, 125, 626, 316],
  },
  '035AB1BA': { text: '', figure: [16, 133, 865, 310] },
  '53A8954A': { text: '', figure: [16, 133, 865, 310] },
  '3F60EC62': { text: '', figure: [420, 98, 518, 381] },
  '4E453E24': { text: '', figure: [371, 138, 416, 406] },
  '1A8BC9EB': { text: '', figure: [330, 160, 469, 386] },
  '1EB198E0': {
    text: `(The scale may not be the same in all graphs.)
@@figure@@
1. A cyclist in a bike race on a flat, straight course.
2. A cyclist biking along an empty city street with several traffic lights.
3. A cyclist biking along a busy trail with people to avoid.`,
    figure: [54, 278, 1153, 247],
  },
};
