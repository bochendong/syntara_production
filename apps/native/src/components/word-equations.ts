// A square is a fillable slot in the visual editor, and a selectable character in LaTeX.
export type EquationItem = readonly [label: string, latex: string];
type Group = { name: string; icon: string; items: EquationItem[]; examples?: EquationItem[] };

export const structures: Group[] = [
  {
    name: '分式',
    icon: '\\frac{x}{y}',
    items: [
      ['上下分式', '\\frac{□}{□}'],
      ['斜分式', '{□}/{□}'],
      ['小分式', '\\tfrac{□}{□}'],
    ],
    examples: [
      ['导数', '\\frac{dy}{dx}'],
      ['偏导数', '\\frac{\\partial y}{\\partial x}'],
      ['二分之 π', '\\frac{\\pi}{2}'],
      ['分式示例', '\\frac{a+b}{c}'],
    ],
  },
  {
    name: '上下标',
    icon: 'e^x',
    items: [
      ['上标', '{□}^{□}'],
      ['下标', '{□}_{□}'],
      ['上下标', '{□}_{□}^{□}'],
    ],
    examples: [
      ['平方', 'x^2'],
      ['数列', 'a_{n+1}'],
      ['指数', 'e^{-i\\omega t}'],
    ],
  },
  {
    name: '根式',
    icon: '\\sqrt[n]{x}',
    items: [
      ['平方根', '\\sqrt{□}'],
      ['任意次根', '\\sqrt[□]{□}'],
      ['立方根', '\\sqrt[3]{□}'],
    ],
    examples: [
      ['求根公式', 'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'],
      ['勾股定理', '\\sqrt{a^2+b^2}'],
    ],
  },
  {
    name: '积分',
    icon: '\\int_a^b',
    items: [
      ['不定积分', '\\int □\\,d□'],
      ['定积分', '\\int_{□}^{□}□\\,d□'],
      ['上下限积分', '\\int\\limits_{□}^{□}□'],
      ['二重积分', '\\iint_{□}□'],
      ['三重积分', '\\iiint_{□}□'],
      ['围道积分', '\\oint_{□}□'],
    ],
    examples: [['幂函数积分', '\\int_0^1 x^2\\,dx']],
  },
  {
    name: '求和',
    icon: '\\sum\\limits_{i=0}^n',
    items: [
      ['求和', '\\sum_{□}^{□}□'],
      ['连乘', '\\prod_{□}^{□}□'],
      ['余积', '\\coprod_{□}^{□}□'],
      ['并集', '\\bigcup_{□}^{□}□'],
      ['交集', '\\bigcap_{□}^{□}□'],
      ['无上下限求和', '\\sum □'],
    ],
    examples: [['等差数列求和', '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}']],
  },
  {
    name: '括号',
    icon: '(x)',
    items: [
      ['圆括号', '\\left(□\\right)'],
      ['方括号', '\\left[□\\right]'],
      ['花括号', '\\left\\{□\\right\\}'],
      ['绝对值', '\\left|□\\right|'],
      ['范数', '\\left\\|□\\right\\|'],
      ['向下取整', '\\lfloor □\\rfloor'],
      ['分段函数', '\\begin{cases}□&□\\\\□&□\\end{cases}'],
      ['组合数', '\\binom{□}{□}'],
    ],
    examples: [['绝对值函数', 'f(x)=\\begin{cases}-x&x<0\\\\x&x\\ge 0\\end{cases}']],
  },
  {
    name: '函数',
    icon: '\\sin\\theta',
    items: [
      ['正弦', '\\sin{□}'],
      ['余弦', '\\cos{□}'],
      ['正切', '\\tan{□}'],
      ['反正弦', '\\arcsin{□}'],
      ['反余弦', '\\arccos{□}'],
      ['反正切', '\\arctan{□}'],
    ],
    examples: [['三角恒等式', '\\sin^2 x+\\cos^2 x=1']],
  },
  {
    name: '标注',
    icon: '\\ddot{a}',
    items: [
      ['向量', '\\vec{□}'],
      ['帽号', '\\hat{□}'],
      ['上横线', '\\overline{□}'],
      ['点', '\\dot{□}'],
      ['双点', '\\ddot{□}'],
      ['波浪线', '\\tilde{□}'],
    ],
  },
  {
    name: '极限',
    icon: '\\lim\\limits_{n\\to\\infty}',
    items: [
      ['极限', '\\lim_{□\\to □}□'],
      ['对数', '\\log_{□}{□}'],
      ['自然对数', '\\ln{□}'],
      ['最小值', '\\min_{□}□'],
      ['最大值', '\\max_{□}□'],
      ['常用对数', '\\log{□}'],
    ],
    examples: [['自然常数', '\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^n']],
  },
  {
    name: '运算',
    icon: '\\overset{\\Delta}{=}',
    items: [
      ['定义为', '□\\coloneqq □'],
      ['约等于', '□\\approx □'],
      ['恒等于', '□\\equiv □'],
      ['推出', '□\\Rightarrow □'],
      ['等价', '□\\Leftrightarrow □'],
      ['正负', '□\\pm □'],
    ],
  },
  {
    name: '矩阵',
    icon: '\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}',
    items: [
      ['行向量', '\\begin{bmatrix}□&□\\end{bmatrix}'],
      ['列向量', '\\begin{bmatrix}□\\\\□\\end{bmatrix}'],
      ['二阶矩阵', '\\begin{bmatrix}□&□\\\\□&□\\end{bmatrix}'],
      ['圆括号矩阵', '\\begin{pmatrix}□&□\\\\□&□\\end{pmatrix}'],
      ['行列式', '\\begin{vmatrix}□&□\\\\□&□\\end{vmatrix}'],
      ['三阶矩阵', '\\begin{bmatrix}□&□&□\\\\□&□&□\\\\□&□&□\\end{bmatrix}'],
    ],
    examples: [
      ['二阶单位矩阵', '\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}'],
      ['三阶单位矩阵', '\\begin{bmatrix}1&0&0\\\\0&1&0\\\\0&0&1\\end{bmatrix}'],
    ],
  },
];

export const symbols: Record<string, string[]> = {
  基础数学: [
    'pm',
    'infty',
    'ne',
    'times',
    'div',
    'approx',
    'le',
    'ge',
    'equiv',
    'propto',
    'partial',
    'nabla',
    'cdot',
    'circ',
    'to',
    'leftrightarrow',
  ],
  集合与逻辑: [
    'in',
    'notin',
    'subset',
    'subseteq',
    'cup',
    'cap',
    'emptyset',
    'forall',
    'exists',
    'neg',
    'land',
    'lor',
    'Rightarrow',
    'Leftrightarrow',
    'therefore',
    'because',
  ],
  希腊字母: [
    'alpha',
    'beta',
    'gamma',
    'delta',
    'epsilon',
    'theta',
    'lambda',
    'mu',
    'pi',
    'rho',
    'sigma',
    'tau',
    'phi',
    'omega',
    'Delta',
    'Omega',
  ],
};

export function templateLatex(latex: string, mode: 'visual' | 'preview') {
  return latex.replaceAll('□', mode === 'visual' ? '\\placeholder{}' : '\\square ');
}

export function insertSource(source: string, start: number, end: number, latex: string) {
  const next = source.slice(0, start) + latex + source.slice(end);
  const slot = latex.indexOf('□');
  const cursor = start + (slot < 0 ? latex.length : slot);
  return { source: next, start: cursor, end: cursor + (slot < 0 ? 0 : 1) };
}
