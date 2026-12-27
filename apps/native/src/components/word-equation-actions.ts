import type { MathfieldElement } from 'mathlive';

type MatrixCommand =
  | 'addRowBefore'
  | 'addRowAfter'
  | 'addColumnBefore'
  | 'addColumnAfter'
  | 'removeRow'
  | 'removeColumn';
export type MathAction = {
  label: string;
  latex?: string;
  command?: MatrixCommand;
  children?: MathAction[];
  divider?: boolean;
  hide?: '上限' | '下限';
};
type Structure = { kind: string; actions: MathAction[] };

// Read one balanced argument, including scripts such as ^2 or _{\frac{a}{b}}.
function argument(source: string) {
  const s = source.trimStart();
  if (!s) return;
  if (s[0] !== '{') {
    const token = s.match(/^\\(?:[A-Za-z]+|.)|^./u)?.[0];
    if (token) return { value: token, rest: s.slice(token.length) };
    return;
  }
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') {
      i++;
      continue;
    }
    if (s[i] === '{') depth++;
    if (s[i] === '}' && --depth === 0) return { value: s.slice(1, i), rest: s.slice(i + 1) };
  }
}

function resize(arg: string | undefined, step: number) {
  if (!arg) return arg;
  const sizes = [
    'tiny',
    'scriptsize',
    'footnotesize',
    'small',
    'normalsize',
    'large',
    'Large',
    'LARGE',
    'huge',
    'Huge',
  ];
  const match = arg.match(
    /^\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)(?![A-Za-z])\s*([\s\S]*)$/,
  );
  const next = Math.min(6, Math.max(2, (match ? sizes.indexOf(match[1]) : 4) + step));
  const text = match?.[2] ?? arg;
  return next === 4 ? text : '\\' + sizes[next] + ' ' + text;
}

function scripts(source: string): Structure | undefined {
  const operator =
    source.match(
      /^\\(?:sum|prod|coprod|bigcup|bigcap|bigvee|bigwedge|int|iint|iiint|oint|oiint|oiiint|lim|min|max|log)(?![a-zA-Z])/,
    )?.[0] ?? '';
  let rest = source.slice(operator.length).trimStart();
  const placement = rest.match(/^\\(?:no)?limits/)?.[0] ?? '';
  rest = rest.slice(placement.length).trimStart();
  let sub: string | undefined, sup: string | undefined;
  while (rest) {
    const key = rest[0];
    if (key !== '_' && key !== '^') return;
    const arg = argument(rest.slice(1));
    if (!arg) return;
    if (key === '_') sub = arg.value;
    else sup = arg.value;
    rest = arg.rest.trimStart();
  }
  if (!operator && !sub && !sup) return;
  const make = (a: string | undefined, b: string | undefined, pos = placement) =>
    operator + pos + (a ? '_{' + a + '}' : '') + (b ? '^{' + b + '}' : '');
  const actions: MathAction[] = [];
  const limits = operator && operator !== '\\log';
  if (limits && (sup || sub))
    actions.push({
      label: '更改限值位置',
      children: [
        { label: '上下堆叠', latex: make(sub, sup, '\\limits') },
        { label: '置于右侧', latex: make(sub, sup, '\\nolimits') },
      ],
    });
  const toggle = (arg: string | undefined, name: string) =>
    (arg ? (limits ? '隐藏' : '删除') : '添加') + name;
  const slot = '\\placeholder{}';
  actions.push(
    {
      label: toggle(sup, limits ? '上限' : '上标'),
      hide: limits && sup ? '上限' : undefined,
      latex: make(sub, sup ? undefined : slot),
    },
    {
      label: toggle(sub, limits ? '下限' : '下标'),
      hide: limits && sub ? '下限' : undefined,
      latex: make(sub ? undefined : slot, sup),
    },
  );
  if (sub || sup)
    for (const step of [1, -1])
      actions.push({
        label: step > 0 ? '增大参数字号' : '减小参数字号',
        divider: step > 0,
        latex: make(resize(sub, step), resize(sup, step)),
      });
  return { kind: limits ? '限值' : '上下标', actions };
}

export function structureActions(source: string): Structure | undefined {
  const bracket = source.match(
    /^\\left(?:\\[{}|]|\\langle|[([|])([\s\S]*)\\right(?:\\[{}|]|\\rangle|[)\]|])$/,
  );
  if (bracket) {
    const inner = bracket[1];
    return {
      kind: '括号',
      actions: [
        { label: '圆括号', latex: '\\left(' + inner + '\\right)' },
        { label: '方括号', latex: '\\left[' + inner + '\\right]' },
        { label: '花括号', latex: '\\left\\{' + inner + '\\right\\}' },
        { label: '绝对值', latex: '\\left|' + inner + '\\right|' },
        { label: '去掉括号', latex: inner, divider: true },
      ],
    };
  }
  const fn = source.match(/^\\(?:arc)?(sin|cos|tan)h?$/);
  if (fn)
    return {
      kind: '函数',
      actions: [
        { label: '三角函数', latex: '\\' + fn[1] },
        { label: '反三角函数', latex: '\\arc' + fn[1] },
        { label: '双曲函数', latex: '\\' + fn[1] + 'h' },
      ],
    };
  if (/^\\(?:approx|equiv|Rightarrow|Leftrightarrow|coloneqq)$/.test(source)) {
    return {
      kind: '运算符',
      actions: [
        { label: '约等于', latex: '\\approx' },
        { label: '恒等于', latex: '\\equiv' },
        { label: '推出', latex: '\\Rightarrow' },
        { label: '等价', latex: '\\Leftrightarrow' },
        { label: '定义为', latex: '\\coloneqq' },
      ],
    };
  }
  const matrix = source.match(/^\\begin\{([bpBvV]?matrix|cases)\}/);
  if (matrix) {
    const cases = matrix[1] === 'cases';
    const actions: MathAction[] = [
      { label: '在上方插入行', command: 'addRowBefore' },
      { label: '在下方插入行', command: 'addRowAfter' },
    ];
    if (!cases)
      actions.push(
        { label: '在左侧插入列', command: 'addColumnBefore' },
        { label: '在右侧插入列', command: 'addColumnAfter' },
      );
    actions.push({ label: '删除行', command: 'removeRow', divider: true });
    if (!cases) actions.push({ label: '删除列', command: 'removeColumn' });
    return { kind: cases ? '分段函数' : '矩阵', actions };
  }
  const frac = source.match(/^\\(?:d|t)?frac/);
  if (frac) {
    const a = argument(source.slice(frac[0].length));
    const b = a && argument(a.rest);
    if (!a || !b || b.rest) return;
    const pair = '{' + a.value + '}{' + b.value + '}';
    return {
      kind: '分式',
      actions: [
        { label: '交换分子分母', latex: frac[0] + '{' + b.value + '}{' + a.value + '}' },
        { label: '竖式分数', latex: '\\dfrac' + pair },
        { label: '小分式', latex: '\\tfrac' + pair },
      ],
    };
  }
  if (source.startsWith('\\sqrt')) {
    const root = source.match(/^\\sqrt(?:\[([^\]]*)\])?(\{[\s\S]*\})$/);
    if (root)
      return {
        kind: '根式',
        actions: [
          { label: '平方根', latex: '\\sqrt' + root[2] },
          { label: '立方根', latex: '\\sqrt[3]' + root[2] },
          { label: '自定义根指数', latex: '\\sqrt[\\placeholder{}]' + root[2] },
        ],
      };
  }
  const accent = source.match(/^\\(?:hat|vec|bar|overline|dot|ddot|tilde)(\{[\s\S]*\})$/);
  if (accent)
    return {
      kind: '标注符号',
      actions: [
        { label: '向量', latex: '\\vec' + accent[1] },
        { label: '上横线', latex: '\\overline' + accent[1] },
        { label: '去掉标注', latex: accent[1] },
      ],
    };
  return scripts(source);
}

// MathLive offsets are in postorder. A structure spans its deeper children
// followed by its own atom. The smallest hit wins for nested fractions.
export function equationHit(
  field: MathfieldElement,
  x: number,
  y: number,
  script?: { end: number; bounds: DOMRect },
) {
  const point = field.getOffsetFromPoint(x, y);
  const atoms = Array.from({ length: field.lastOffset + 1 }, (_, i) => field.getElementInfo(i));
  let hit:
    | (Structure & {
        latex: string;
        bounds: { left: number; right: number; top: number; bottom: number };
        start: number;
        end: number;
        offset: number;
        depth: number;
        distance: number;
      })
    | undefined;
  for (let end = 1; end < atoms.length; end++) {
    const atom = atoms[end];
    if (!atom?.latex) continue;
    const structure = structureActions(atom.latex);
    if (!structure) continue;
    const depth = atom.depth ?? 0;
    let start = end - 1;
    while (start > 0 && (atoms[start]?.depth ?? 0) > depth) start--;
    if (script?.end === end) {
      return {
        ...structure,
        latex: atom.latex,
        bounds: script.bounds,
        start,
        end,
        offset: end - 1,
        depth,
        distance: 0,
      };
    }
    let offset = point;
    let distance = Infinity;
    const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (let j = start + 1; j <= end; j++) {
      const r = atoms[j]?.bounds;
      if (!r || r.width <= 0) continue;
      bounds.left = Math.min(bounds.left, r.left);
      bounds.right = Math.max(bounds.right, r.right);
      bounds.top = Math.min(bounds.top, r.top);
      bounds.bottom = Math.max(bounds.bottom, r.bottom);
      const d = Math.max(0, r.left - x, x - r.right, r.top - y, y - r.bottom);
      if (d < distance) {
        distance = d;
        offset = j;
      }
    }
    if (
      distance > 4 ||
      (hit && (hit.distance < distance || (hit.distance === distance && hit.depth >= depth)))
    )
      continue;
    hit = {
      ...structure,
      latex: atom.latex,
      bounds,
      start,
      end,
      offset: Math.min(end - 1, Math.max(start + 1, offset)),
      depth,
      distance,
    };
  }
  return hit;
}
