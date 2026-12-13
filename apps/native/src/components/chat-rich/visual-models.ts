export type Plot = {
  kind: 'plot';
  fn: 'quadratic' | 'linear' | 'sine' | 'normal';
  a: number;
  b: number;
  c: number;
};
export type Sequence = {
  kind: 'structure';
  mode: 'stack' | 'queue';
  values: number[];
  ops: string[];
};
export type Trial = { kind: 'experiment'; mode: 'coin' | 'dice'; p: number };
export type Concept = { label: string; detail: string; parent: number };
type Model = Plot | Sequence | Trial | { kind: 'map'; nodes: Concept[] };

function within(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && n >= min && n <= max;
}

/** Only known functions and stack/queue operations are accepted. Never execute source from chat. */
export function visualModel(kind: string, data: Record<string, unknown>): Model | null {
  const { fn, mode } = data;
  if (kind === 'plot') {
    if (fn !== 'quadratic' && fn !== 'linear' && fn !== 'sine' && fn !== 'normal') return null;
    const a = data.a ?? (fn === 'normal' ? 0 : 1);
    const b = data.b ?? (fn === 'normal' || fn === 'sine' ? 1 : 0);
    const c = data.c ?? 0;
    if (!within(a, -5, 5) || !within(b, fn === 'normal' ? 0.2 : -5, 5) || !within(c, -5, 5))
      return null;
    return { kind, fn, a, b, c };
  }
  if (kind === 'experiment') {
    const p = data.p ?? 0.5;
    return (mode === 'coin' || mode === 'dice') && within(p, 0, 1) ? { kind, mode, p } : null;
  }
  if (kind === 'structure') {
    if (mode !== 'stack' && mode !== 'queue') return null;
    const { values, ops } = data;
    const pattern =
      mode === 'stack' ? /^(push -?\d{1,3}|pop|peek)$/ : /^(enqueue -?\d{1,3}|dequeue|peek)$/;
    if (
      !Array.isArray(values) ||
      values.length > 8 ||
      !values.every((v) => within(v, -999, 999) && Number.isInteger(v)) ||
      !Array.isArray(ops) ||
      ops.length < 1 ||
      ops.length > 20 ||
      !ops.every((op) => typeof op === 'string' && pattern.test(op))
    )
      return null;
    return { kind, mode, values, ops };
  }
  if (kind === 'map') {
    if (!Array.isArray(data.nodes) || data.nodes.length < 2 || data.nodes.length > 10) return null;
    const nodes: Concept[] = [];
    for (const row of data.nodes) {
      if (
        !row ||
        typeof row.label !== 'string' ||
        !row.label.trim() ||
        row.label.length > 30 ||
        typeof row.detail !== 'string' ||
        !row.detail.trim() ||
        row.detail.length > 300
      )
        return null;
      // Parents precede children. The root is never its own parent.
      const parent = nodes.length ? (row.parent ?? 0) : -1;
      if (!Number.isInteger(parent) || (nodes.length && (parent < 0 || parent >= nodes.length)))
        return null;
      nodes.push({ label: row.label.trim(), detail: row.detail.trim(), parent });
    }
    return { kind, nodes };
  }
  return null;
}

export function evaluatePlot({ fn, a, b, c }: Plot, x: number) {
  switch (fn) {
    case 'quadratic':
      return a * x * x + b * x + c;
    case 'linear':
      return a * x + b;
    case 'sine':
      return a * Math.sin(b * x) + c;
    case 'normal':
      return Math.exp(-0.5 * ((x - a) / b) ** 2) / (b * Math.sqrt(2 * Math.PI));
  }
}

export function sequenceFrame({ values, mode, ops }: Sequence, step: number) {
  const stack = mode === 'stack';
  const items = values.map((value, id) => ({ value, id }));
  let result = stack
    ? '右端是栈顶，最后入栈的元素最先弹出。'
    : '左端是队首，最早入队的元素最先离开。';
  for (let i = 0; i < step; i++) {
    const op = ops[i];
    if (op.includes(' ')) {
      const value = Number(op.split(' ')[1]);
      items.push({ value, id: values.length + i });
      result = stack ? value + ' 压入栈顶' : value + ' 加入队尾';
    } else if (!items.length) {
      result = stack ? '空栈，操作失败' : '空队列，操作失败';
    } else if (op === 'peek') {
      result =
        (stack ? '查看栈顶 ' : '查看队首 ') +
        items[stack ? items.length - 1 : 0].value +
        '，保留原元素';
    } else {
      const item = stack ? items.pop() : items.shift();
      result = (stack ? '弹出栈顶 ' : '移出队首 ') + item?.value;
    }
  }
  return { items, result };
}

export function runTrial(
  { mode, p }: Trial,
  counts: number[],
  times: number,
  random = Math.random,
) {
  const next = counts.slice();
  for (let i = 0; i < times; i++) {
    const x = random();
    next[mode === 'coin' ? (x < p ? 0 : 1) : Math.floor(x * 6)]++;
  }
  return next;
}

/** The edited graph can refer to later nodes, but never its own descendants. */
export function canAttach(nodes: Concept[], child: number, parent: number) {
  if (child <= 0 || !nodes[child] || !nodes[parent]) return false;
  for (let i = parent; i !== -1; i = nodes[i].parent) if (i === child) return false;
  return true;
}
