import { compileProgram, finite, type Scalar, type Value, type Builtins } from './paper-language';
import type { Program } from './paper-build';
export const palette = {
  ink: '#172942',
  blue: '#225697',
  rust: '#99471f',
  muted: '#566c82',
  light: '#bccddd',
  soft: '#e8eff6',
  white: '#ffffff',
  green: '#10725b',
  midnight: '#0a2342',
  indigo: '#213f83',
  cobalt: '#215ecc',
  azure: '#2993df',
  marine: '#086c82',
  jade: '#009589',
  aqua: '#50cfca',
  ice: '#acf0ec',
  mist: '#d8eef3',
  ivory: '#fff4d7',
  amber: '#ffb246',
  brass: '#b6742d',
  vermilion: '#ef502c',
  rose: '#ba4161',
  plum: '#603e76',
  violet: '#786bd2',
};
function color(c: Scalar = 'ink') {
  if (typeof c !== 'string' || !Object.hasOwn(palette, c)) throw Error('无效颜色 ' + c);
  return palette[c as keyof typeof palette];
}
export type Control = {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  value: Value;
  kind: 'field' | 'check' | 'range' | 'handle';
  bounds: number[];
};
type Pigment = { fill: string; end: string; stroke: string; width: number };
export type Art =
  | ({ kind: 'path'; points: { op: string; args: number[] }[] } & Pigment)
  | ({ kind: 'oval'; x: number; y: number; rx: number; ry: number; rotation: number } & Pigment)
  | { kind: 'wash'; x: number; y: number; rx: number; ry: number; fill: string };
function pigment(fill: Scalar, stroke: Scalar, width: Scalar): Pigment {
  const stops = String(fill).split('>');
  if (stops.length > 2 || stops.includes('')) throw Error('只支持双色渐变');
  return {
    fill: fill === 'none' ? '' : color(stops[0]),
    end: stops[1] ? color(stops[1]) : '',
    stroke: stroke === 'none' ? '' : color(stroke),
    width: Math.max(0.2, Math.min(12, finite(width))),
  };
}
// A bounded numeric path grammar. Never pass model strings to an SVG or DOM parser.
function contour(raw: Scalar) {
  if (typeof raw !== 'string' || raw.length > 512) throw Error('路径长度超限');
  const tokens = raw.match(/[MLCQZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[^\s,]/g);
  if (!tokens || tokens[0] !== 'M') throw Error('路径缺少 M');
  const commands: { op: string; args: number[] }[] = [];
  for (let i = 0; i < tokens.length; ) {
    const op = tokens[i++];
    const size =
      op === 'Z' ? 0 : op === 'C' ? 6 : op === 'Q' ? 4 : op === 'L' || op === 'M' ? 2 : -1;
    if (size < 0 || i + size > tokens.length) throw Error('仅支持绝对坐标 M L Q C Z，每段均需命令');
    const args = tokens.slice(i, i + size).map((s) => finite(Number(s)));
    if (args.some((n) => Math.abs(n) > 1500)) throw Error('路径坐标溢出');
    commands.push({ op, args });
    i += size;
  }
  return commands;
}
export type Draw =
  | Art
  | { kind: 'alpha'; value: number }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      fill: string;
      align: 'center' | 'left' | 'right';
    }
  | { kind: 'dot'; x: number; y: number; r: number; fill: string }
  | {
      kind: 'line';
      x: number;
      y: number;
      x2: number;
      y2: number;
      stroke: string;
      width: number;
      dash: boolean;
    }
  | { kind: 'rect' | 'image'; x: number; y: number; w: number; h: number; fill: string };
export type Frame = { controls: Control[]; drawing: Draw[] };
export type Answers = Map<string, Value>;
const numeric = (s: Scalar) =>
  String(s).trim() !== '' && Number.isFinite(Number(s)) && Math.abs(Number(s)) <= 1e10;

function bindings(
  frame: Frame,
  answers: Answers,
  height: number,
  hasFigure: boolean,
  phase?: number,
) {
  const api: Builtins = new Map();
  const ids = new Set<string>();
  let segments = 0;
  function draw(d: Draw) {
    if (d.kind === 'path' && (segments += d.points.length) > 4096) throw Error('路径总段数超限');
    if (frame.drawing.length >= 800) throw Error('图形数量超限');
    frame.drawing.push(d);
    return true;
  }
  function point(x: Scalar, y: Scalar) {
    if (finite(x) < 0 || finite(x) > 640 || finite(y) < 0 || finite(y) > height)
      throw Error('画布越界 ' + x + ',' + y);
    return { x: Number(x), y: Number(y) };
  }
  function artPoint(x: Scalar, y: Scalar) {
    if (Math.max(Math.abs(finite(x)), Math.abs(finite(y))) > 1500) throw Error('插画线段越界');
    return { x: finite(x), y: finite(y) };
  }
  function box(x: Scalar, y: Scalar, w: Scalar, h: Scalar) {
    if (finite(w) <= 0 || finite(h) <= 0) throw Error('尺寸无效');
    const p = point(x, y);
    point(p.x + Number(w), p.y + Number(h));
    return { ...p, w: Number(w), h: Number(h) };
  }
  function control(
    kind: Control['kind'],
    id: Scalar,
    label: Scalar,
    x: Scalar,
    y: Scalar,
    w: Scalar,
    initial: Value,
    bounds: number[] = [],
  ) {
    if (
      typeof id !== 'string' ||
      !id ||
      id.length > 64 ||
      ids.has(id) ||
      ids.size >= 64 ||
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 120
    )
      throw Error('无效或重复控件 ' + id);
    ids.add(id);
    const a = answers.get(id);
    let value = initial;
    if (kind === 'field' && typeof a === 'string') value = a.slice(0, 100);
    if (kind === 'check' && typeof a === 'boolean') value = a;
    if (kind === 'range' && typeof a === 'number' && a >= bounds[0] && a <= bounds[1]) value = a;
    if (
      kind === 'handle' &&
      Array.isArray(a) &&
      a.length === 2 &&
      a.every((n, i) => typeof n === 'number' && n >= bounds[i] && n <= bounds[i + 2])
    )
      value = a;
    const p =
      kind === 'handle' ? point((value as Scalar[])[0], (value as Scalar[])[1]) : box(x, y, w, 32);
    frame.controls.push({ ...p, w: finite(w), value, id, label, kind, bounds });
    return value;
  }
  for (const name of [
    'abs',
    'min',
    'max',
    'sqrt',
    'sin',
    'cos',
    'pow',
    'round',
    'floor',
    'ceil',
  ] as const) {
    const op: (...xs: number[]) => number = Math[name];
    api.set(name, (...args) => finite(op(...args.map(finite))));
  }
  if (phase !== undefined) {
    api.set('phase', () => phase);
    api.set('ease', (v) => {
      const t = Math.min(1, Math.max(0, finite(v)));
      return t * t * t * (10 + t * (-15 + 6 * t));
    });
  }
  // Interactive illustrations use the same bounded vector primitives as moving figures.
  {
    api.set('path', (d, fill = 'none', stroke = 'none', width = 1) =>
      draw({ kind: 'path', points: contour(d), ...pigment(fill, stroke, width) }),
    );
    function oval(x: Scalar, y: Scalar, rx: Scalar, ry: Scalar) {
      if (
        [x, y, rx, ry].some((n) => Math.abs(finite(n)) > 1500) ||
        finite(rx) < 0 ||
        finite(ry) < 0
      )
        throw Error('椭圆坐标或半径无效');
      return { x: finite(x), y: finite(y), rx: finite(rx), ry: finite(ry) };
    }
    api.set('oval', (x, y, rx, ry, fill, stroke = 'none', width = 1, rotation = 0) =>
      draw({
        kind: 'oval',
        ...oval(x, y, rx, ry),
        rotation: finite(rotation),
        ...pigment(fill, stroke, width),
      }),
    );
    api.set('wash', (x, y, rx, ry, c) =>
      draw({ kind: 'wash', ...oval(x, y, rx, ry), fill: color(c) }),
    );
    api.set('alpha', (n) => draw({ kind: 'alpha', value: Math.min(1, Math.max(0, finite(n))) }));
  }
  api.set('valid', numeric);
  api.set('num', (s) => (numeric(s) ? Number(s) : 0));
  api.set('fmt', (s, k) => finite(s).toFixed(Math.min(8, Math.max(0, finite(k)))));
  api.set('text', (x, y, s, c = 'ink', align = 'left') => {
    if (!['left', 'right', 'center'].includes(String(align)) || s === undefined)
      throw Error('文字参数无效');
    return draw({
      kind: 'text',
      ...point(x, y),
      text: String(s),
      fill: color(c),
      align: align as 'left' | 'right' | 'center',
    });
  });
  api.set('line', (x, y, u, v, c = 'light', width = 1, dash = false) => {
    const vertex = phase === undefined ? point : artPoint;
    const end = vertex(u, v);
    return draw({
      kind: 'line',
      ...vertex(x, y),
      x2: end.x,
      y2: end.y,
      stroke: color(c),
      width: Math.min(phase === undefined ? 8 : 32, Math.max(0.5, finite(width))),
      dash: !!dash,
    });
  });
  api.set('dot', (x, y, r, c) =>
    draw({ kind: 'dot', ...point(x, y), r: Math.min(40, Math.max(1, finite(r))), fill: color(c) }),
  );
  api.set('rect', (x, y, w, h, c) => draw({ kind: 'rect', ...box(x, y, w, h), fill: color(c) }));
  api.set('image', (x, y, w, h) => {
    if (!hasFigure || frame.drawing.some((d) => d.kind === 'image'))
      throw Error('原图不存在或已引用');
    return draw({ kind: 'image', ...box(x, y, w, h), fill: palette.white });
  });
  api.set('field', (id, x, y, w, label) => control('field', id, label, x, y, w, ''));
  api.set('check', (id, x, y, w, label) => control('check', id, label, x, y, w, false));
  api.set('range', (id, x, y, w, min, max, step, initial, label) => {
    if (
      finite(min) >= finite(max) ||
      finite(step) <= 0 ||
      finite(initial) < Number(min) ||
      Number(initial) > Number(max)
    )
      throw Error('参数范围错误');
    return control('range', id, label, x, y, w, initial, [min, max, step].map(finite));
  });
  api.set('handle', (id, x, y, l, t, r, b, label) => {
    const bounds = [l, t, r, b].map(finite);
    point(l, t);
    point(r, b);
    if (
      finite(x) < bounds[0] ||
      finite(x) > bounds[2] ||
      finite(y) < bounds[1] ||
      finite(y) > bounds[3]
    )
      throw Error('拖动范围错误');
    return control('handle', id, label, x, y, 24, [x, y], bounds);
  });
  return api;
}
export function sceneRuntime(spec: Program, hasFigure: boolean) {
  const empty = (): Frame => ({ controls: [], drawing: [] });
  const run = compileProgram(
    spec.program,
    bindings(empty(), new Map(), spec.height, hasFigure, spec.playback?.poster),
  );
  return (answers: Answers = new Map(), phase = spec.playback?.poster) => {
    const frame = empty();
    if (phase !== undefined && (finite(phase) < 0 || phase > 1)) throw Error('时间进度超出范围');
    run(bindings(frame, answers, spec.height, hasFigure, phase));
    return frame;
  };
}
export function verifyScene(spec: Program, hasFigure: boolean) {
  const render = sceneRuntime(spec, hasFigure);
  const base = render();
  if (spec.playback) {
    const states = new Set<string>();
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      try {
        const f = render(undefined, t);
        if (f.controls.length) throw Error('动态插图不应包含答题控件');
        const shapes = f.drawing.filter((d) => d.kind !== 'text' && d.kind !== 'alpha');
        if (!shapes.length) throw Error('空白画面');
        if (states.size < 8) states.add(JSON.stringify(shapes));
      } catch (e) {
        throw Error('phase = ' + t.toFixed(4) + ' 时 ' + String(e));
      }
    }
    if (states.size < 8) throw Error('图形没有连续运动，请根据 phase() 改变几何位置');
    return base;
  }
  if (!base.controls.length) throw Error('缺少交互控件');
  for (const high of [false, true]) {
    const state: Answers = new Map();
    for (const c of base.controls) {
      state.set(
        c.id,
        c.kind === 'check'
          ? true
          : c.kind === 'field'
            ? high
              ? '1'
              : '文字'
            : c.kind === 'range'
              ? c.bounds[Number(high)]
              : c.bounds.slice(high ? 2 : 0, high ? 4 : 2),
      );
    }
    render(state);
  }
  return base;
}

export function verifyPrint(spec: Program, hasFigure: boolean) {
  const frame = sceneRuntime(spec, hasFigure)();
  if (
    spec.playback ||
    frame.controls.length ||
    !frame.drawing.some((d) => d.kind !== 'text' && d.kind !== 'alpha')
  )
    throw Error('静态插图需要独立的图形，不能包含动画或控件。');
  return frame;
}
