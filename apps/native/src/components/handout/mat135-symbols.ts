// The original slide recaps the three preceding interactive exercises.
export const mat135Figures: Record<string, Record<string, string>> = {
  'MAT135-sg-08': {
    '34F62502': String.raw`**Differentiability**
Determine which of the following functions are differentiable at $x=0$ using the definition
$$f(x)=\begin{cases}x^3,&\text{if }x<0\\ x^2,&\text{if }x\ge 0\end{cases}$$
$$g(x)=\sqrt{|x|}=\begin{cases}\sqrt{-x},&\text{if }x<0\\ \sqrt{x},&\text{if }x\ge 0\end{cases}$$
$$h(x)=\begin{cases}4x+1,&\text{if }x<0\\ 2x+1,&\text{if }x\ge 0\end{cases}$$`,
  },
};

// Replace only matching text in these Word paragraphs and their answer keys.
// An increasing function can have a horizontal tangent (e.g. x³ at zero).
export const mat135Symbols: Record<string, Record<string, [string, string][]>> = {
  'MAT135-all-01': {
    // The graph of sqrt(x - 1) includes (1, 0), and its inverse includes (0, 1).
    '12C66487': [
      ['$(1,\\infty', '$[1,\\infty'],
      ['$(0,\\infty', '$[0,\\infty'],
    ],
  },
  // The follow-up questions move to their own pages. Carry forward only
  // the givens from the earlier example, never its worked solution.
  'MAT135-m-01': {
    '1C51B6C2': [['表中给出 $f(2)=3$', '已知 $f(2)=3$']],
  },
  'MAT135-m-02': {
    '604FA1A9': [['计算 f(−3)、f(1.5)、f(3)、f(7)', '计算 $f(-3)$、$f(1.5)$、$f(3)$、$f(7)$']],
    '2603FF0C': [
      [
        '对分段函数，计算',
        String.raw`对分段函数 $f(x)=\begin{cases}x^2,&x<1,\\2-x,&1\le x<3,\\x-1,&x\ge3.\end{cases}$，计算`,
      ],
    ],
    '768A4D8D': [['模型对 $W=25$', '模型 $R=0.13W+3.4$ 对 $W=25$']],
  },
  'MAT135-m-05': {
    '5E9144E0': [
      ['活体标本含有 $30$ 克碳-14', '碳-14 的半衰期为 $5730$ 年。活体标本含有 $30$ 克碳-14'],
    ],
    '417C658B': [['若计算得到约', '给青蛙标本断代时，若计算得到约']],
  },
  'MAT135-m-07': {
    A526A0CA: [['依次为 1、7.5、√2。', '依次为 $1$、$7.5$、$\\sqrt{2}$。']],
  },
  'MAT135-m-08': {
    '7B9A7501': [
      [
        '取区间 [0, 1]。函数在该闭区间上连续，f(0) = e − 5 < 0，f(1) = e³ − 6 > 0。',
        '取区间 $[0,1]$。函数在该闭区间上连续，$f(0)=e-5<0$，$f(1)=e^3-6>0$。',
      ],
    ],
  },
  'MAT135-sg-06': {
    '79080E49': [
      ["对 ${d}'(2)=110$", "设 $d(t)$ 表示你在第 $t$ 小时已行驶的公里数。对 ${d}'(2)=110$"],
    ],
  },
  'MAT135-sg-01': {
    '7F7EF926': [
      ['是分母为偶数的有理数', '是约分后分母为偶数的有理数'],
      ['只对 $x≥0$ 有定义', '要求 $x≥0$，当 $α<0$ 时还须排除 $x=0$'],
    ],
  },
  'MAT135-sg-07': {
    '5F672C08': [['两条切线斜率都为正', '两条切线斜率都非负']],
    '6770F7B7': [['(a)>0.', '(a)≥0.']],
    '284DDF93': [['递减时两个导数都为负', '递减时两个导数都非正']],
    '30912C0B': [['两条切线的斜率都为负', '两条切线的斜率都非正']],
    '75B850CB': [
      ['递增，因此 $', '递增，在二阶导数存在处有 $'],
      ["''>0$", "''≥0$"],
    ],
  },
};
