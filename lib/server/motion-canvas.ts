import { videoMath, videoFontFamily as family } from './video-math';
import { getQuickJS } from 'quickjs-emscripten';
import type { SKRSContext2D } from '@napi-rs/canvas';
import type { Film } from './motion-director';

const arity = {
  beginPath: 0,
  closePath: 0,
  moveTo: 2,
  lineTo: 2,
  quadraticCurveTo: 4,
  bezierCurveTo: 6,
  rect: 4,
  roundRect: 5,
  arc: 5,
  ellipse: 7,
  fill: 0,
  stroke: 0,
  clip: 0,
  fillRect: 4,
  strokeRect: 4,
  save: 0,
  restore: 0,
  translate: 2,
  rotate: 1,
  scale: 2,
};
const methods = [...Object.keys(arity), 'fillText', 'setLineDash', 'math', 'runs'];
const styles = [
  'fillStyle',
  'strokeStyle',
  'globalAlpha',
  'lineWidth',
  'lineCap',
  'lineJoin',
  'textAlign',
  'textBaseline',
  'font',
];
// This recorder exists only in the guest. Nothing, including its output, is trusted.
const recorder = `
const stream=[],c={},stack=[];let state={};
globalThis.Date=undefined;
Math.random=()=>{throw Error('Use deterministic animation')};
function put(...args){if(stream.length>=4000)throw Error('too many commands');stream.push(args)}
for(const k of ${JSON.stringify(methods)})c[k]=(...args)=>{
  if(k==='save')stack.push({...state});
  if(k==='restore')state=stack.pop()??{};
  put(k,...args)
};
for(const k of ${JSON.stringify(styles)})Object.defineProperty(c,k,{
  get:()=>state[k]??(k==='globalAlpha'||k==='lineWidth'?1:undefined),
  set:v=>{state[k]=v;put(k,v?.gradientId??v)}
});
let seq=0;
for(const k of ['createLinearGradient','createRadialGradient'])c[k]=(...args)=>{
  const id=seq++;put(k,...args);
  return {gradientId:id,addColorStop:(p,color)=>put('stop',id,p,color)}
};
`;
type LabelArgs = [text: string, x: number, y: number, maxWidth: number | undefined, runs: boolean];
export type ObserveLabel = (...args: LabelArgs) => void;
export type LabelOpacity = (...args: LabelArgs) => number | undefined;

const frameBudgetMs = 70;
const frameError = '动画语法错误、超时或内存超限';

export async function motionPainter(v: Film, signal: AbortSignal) {
  const engine = await getQuickJS();
  const typeset = videoMath();
  const body = `((i,t,n)=>{"use strict";try{${recorder}
 ((c,i,t,n)=>{\n${v.program}\n})(c,i,t,n);
 return JSON.stringify(stream)
 } catch(e){return '!'+String(e).slice(0,180)}})`;
  let retries = 0;
  function evaluate(source: string, budgetMs: number) {
    signal.throwIfAborted();
    // Independent WASM guest per frame. No native bindings, module loader, or shared globals.
    const vm = engine.newContext();
    try {
      const end = performance.now() + budgetMs;
      let polls = 0;
      let earlyTimeout = false;
      vm.runtime.setMemoryLimit(8 * 1024 * 1024);
      vm.runtime.setMaxStackSize(256 * 1024);
      vm.runtime.setInterruptHandler(() => {
        if (signal.aborted) return true;
        polls++;
        if (performance.now() <= end) return false;
        earlyTimeout = polls <= 4;
        return true;
      });
      const result = vm.evalCode(source, 'motion.js', { type: 'global' });
      if (result.error) {
        result.error.dispose();
        signal.throwIfAborted();
        if (earlyTimeout) return undefined;
        throw Error(frameError);
      }
      try {
        if (vm.typeof(result.value) !== 'string') throw Error('预期指令流');
        return vm.getString(result.value);
      } finally {
        result.value.dispose();
      }
    } finally {
      vm.dispose();
    }
  }
  return (
    ctx: SKRSContext2D,
    i: number,
    t: number,
    observe?: ObserveLabel,
    opacity?: LabelOpacity,
  ) => {
    const source = body + '(' + i + ',' + t + ',' + v.shots.length + ')';
    // A host scheduling pause can consume the wall deadline before QuickJS has
    // done any substantial work. Retry that frame once in a fresh guest, using
    // only the unused CPU budget. Bound recovery across preflight and encoding.
    const start = process.cpuUsage();
    let raw = evaluate(source, frameBudgetMs);
    if (raw === undefined && retries < 12) {
      const { user, system } = process.cpuUsage(start);
      const remaining = frameBudgetMs - Math.ceil((user + system) / 1000);
      if (remaining >= frameBudgetMs / 2) {
        retries++;
        raw = evaluate(source, remaining);
      }
    }
    if (raw === undefined) throw Error(frameError);
    if (raw.startsWith('!')) throw Error(raw.slice(1, 181));
    if (raw.length > 350000) throw Error('绘图数据超限');
    ctx.reset();
    ctx.save();
    try {
      paint(ctx, JSON.parse(raw), typeset, observe, opacity);
    } finally {
      ctx.restore();
    }
  };
}

function check(ok: unknown, name: string): asserts ok {
  if (!ok) throw Error('无效画笔参数 ' + name.slice(0, 40));
}
function validNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 20000;
}
function color(s: unknown) {
  check(
    typeof s === 'string' &&
      s.length < 90 &&
      /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d., %]+\)|white|black|transparent)$/i.test(
        s,
      ),
    'color',
  );
  return s;
}
export { family };

function visibleInk(ink: SKRSContext2D['fillStyle']) {
  if (typeof ink !== 'string') return true;
  if (ink === 'transparent') return false;
  if (ink.startsWith('#') && (ink.length === 5 || ink.length === 9)) {
    const opacity = ink.length === 5 ? ink[4].repeat(2) : ink.slice(-2);
    return parseInt(opacity, 16) >= 192;
  }
  const alpha = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)(%?)\s*\)$/i.exec(ink);
  return !alpha || Number(alpha[1]) >= (alpha[2] ? 75 : 0.75);
}
// Replay only primitive, bounded operations. No dynamic property assignment on the host.
function paint(
  ctx: SKRSContext2D,
  stream: unknown,
  typeset: ReturnType<typeof videoMath>,
  observe?: ObserveLabel,
  opacity?: LabelOpacity,
) {
  check(Array.isArray(stream) && stream.length > 0 && stream.length <= 4000, 'stream');
  const gradients: ReturnType<SKRSContext2D['createLinearGradient']>[] = [];
  let depth = 0,
    segments = 0,
    work = 0,
    texts = 0,
    formulas = 0,
    clips = 0,
    stops = 0;
  for (const cmd of stream) {
    check(Array.isArray(cmd) && typeof cmd[0] === 'string' && cmd.length <= 9, 'command');
    const [k, ...a] = cmd;
    const [v] = a;
    switch (k) {
      case 'createLinearGradient':
      case 'createRadialGradient': {
        check(gradients.length < 96 && a.every(validNumber), k);
        if (k === 'createLinearGradient') {
          check(a.length === 4, k);
          gradients.push(ctx.createLinearGradient(a[0], a[1], a[2], a[3]));
        } else {
          check(a.length === 6 && a[2] >= 0 && a[5] >= 0, k);
          gradients.push(ctx.createRadialGradient(a[0], a[1], a[2], a[3], a[4], a[5]));
        }
        break;
      }
      case 'stop':
        check(
          ++stops <= 640 &&
            Number.isInteger(v) &&
            v >= 0 &&
            v < gradients.length &&
            validNumber(a[1]) &&
            a[1] >= 0 &&
            a[1] <= 1,
          k,
        );
        gradients[v].addColorStop(a[1], color(a[2]));
        break;
      case 'fillStyle':
      case 'strokeStyle':
        if (typeof v === 'number') {
          check(Number.isInteger(v) && v >= 0 && v < gradients.length, k);
          ctx[k] = gradients[v];
        } else ctx[k] = color(v);
        break;
      case 'globalAlpha':
        check(validNumber(v), k);
        ctx.globalAlpha = Math.min(1, Math.max(0, v));
        break;
      case 'lineWidth':
        check(validNumber(v) && v >= 0 && v <= 320, k);
        ctx.lineWidth = Math.max(v, 0.01);
        break;
      case 'lineCap':
        check(['round', 'square', 'butt'].includes(v), k);
        ctx.lineCap = v;
        break;
      case 'lineJoin':
        check(['bevel', 'round', 'miter'].includes(v), k);
        ctx.lineJoin = v;
        break;
      case 'textAlign':
        check(['start', 'end', 'left', 'right', 'center'].includes(v), k);
        ctx.textAlign = v;
        break;
      case 'textBaseline':
        check(['top', 'hanging', 'middle', 'alphabetic', 'ideographic', 'bottom'].includes(v), k);
        ctx.textBaseline = v;
        break;
      case 'font': {
        check(typeof v === 'string' && v.length <= 150, k);
        const m = /^((?:bold|normal|[1-9]00) )?(\d+(?:\.\d+)?)px\s+/.exec(v);
        check(m && +m[2] >= 1 && +m[2] <= 200, k);
        ctx.font =
          m[0] +
          (/\bmonospace\b/i.test(v) ? '"Menlo","DejaVu Sans Mono",monospace,' + family : family);
        break;
      }
      case 'math':
        check(++formulas <= 24 && a.length >= 5 && a.length <= 7, k);
        typeset(ctx, v, a[1], a[2], a[3], a[4], a[5], a[6]);
        break;
      case 'runs': {
        check(
          a.length === 4 &&
            Array.isArray(v) &&
            v.length > 0 &&
            v.length <= 16 &&
            (texts += v.length) <= 80 &&
            a.slice(1).every(validNumber) &&
            a[3] > 0,
          k,
        );
        let length = 0;
        const parts = v.map((part) => {
          check(
            Array.isArray(part) &&
              part.length === 2 &&
              typeof part[0] === 'string' &&
              (length += part[0].length) <= 160,
            k,
          );
          return { text: part[0], ink: color(part[1]), width: ctx.measureText(part[0]).width };
        });
        const width = parts.reduce((sum, part) => sum + part.width, 0);
        if (!width) break;
        let alpha;
        if ((observe || opacity) && parts.some((part) => visibleInk(part.ink))) {
          const text = parts.map((part) => part.text).join('');
          observe?.(text, a[1], a[2], a[3], true);
          alpha = opacity?.(text, a[1], a[2], a[3], true);
        }
        let x =
          ctx.textAlign === 'center'
            ? -width / 2
            : ['right', 'end'].includes(ctx.textAlign)
              ? -width
              : 0;
        ctx.save();
        if (alpha !== undefined) ctx.globalAlpha = alpha;
        ctx.translate(a[1], a[2]);
        const scale = Math.min(1, a[3] / width);
        ctx.scale(scale, scale);
        ctx.textAlign = 'left';
        for (const part of parts) {
          ctx.fillStyle = part.ink;
          ctx.fillText(part.text, x, 0);
          x += part.width;
        }
        ctx.restore();
        break;
      }
      case 'fillText': {
        check(
          ++texts <= 80 &&
            (typeof v === 'string' || validNumber(v)) &&
            String(v).length <= 100 &&
            [3, 4].includes(a.length) &&
            a.slice(1).every(validNumber),
          k,
        );
        let alpha;
        if ((observe || opacity) && visibleInk(ctx.fillStyle)) {
          observe?.(String(v), a[1], a[2], a[3], false);
          alpha = opacity?.(String(v), a[1], a[2], a[3], false);
        }
        if (alpha !== undefined) {
          ctx.save();
          ctx.globalAlpha = alpha;
        }
        ctx.fillText(String(v), a[1], a[2], a[3]);
        if (alpha !== undefined) ctx.restore();
        break;
      }
      case 'setLineDash':
        check(Array.isArray(v) && v.length <= 20 && v.every((d) => validNumber(d) && d >= 1), k);
        ctx.setLineDash(v);
        break;
      default: {
        check(Object.hasOwn(arity, k), k);
        const key = k as keyof typeof arity;
        if ((key === 'arc' || key === 'ellipse') && a.length === arity[key] + 1)
          check(typeof a.pop() === 'boolean', k);
        check(a.length === arity[key] && a.every(validNumber), k);
        if (key === 'arc' || key === 'ellipse') check(a[2] >= 0 && (key === 'arc' || a[3] >= 0), k);
        if (key === 'save') check(++depth <= 40, k);
        if (key === 'restore') check(--depth >= 0, k);
        if (key === 'beginPath') segments = 0;
        if (key === 'clip') check(++clips <= 48, k);
        if (['fill', 'stroke', 'clip'].includes(k)) check((work += segments) < 15000, k);
        else segments++;
        const args = key === 'arc' || key === 'ellipse' ? [...a, cmd[arity[key] + 1] === true] : a;
        Reflect.apply(ctx[key], ctx, args);
        if (['translate', 'scale', 'rotate'].includes(k)) {
          const { a, b, c, d, e, f } = ctx.getTransform();
          check([a, b, c, d].every((x) => Math.abs(x) <= 32) && [e, f].every(validNumber), k);
        }
      }
    }
  }
  check(depth === 0, 'save/restore');
}
