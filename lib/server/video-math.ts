import { Path2D, type SKRSContext2D } from '@napi-rs/canvas';
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import { SVG } from '@mathjax/src/js/output/svg.js';
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import type { LiteElement } from '@mathjax/src/js/adaptors/lite/Element.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';
import '@mathjax/src/js/input/tex/color/ColorConfiguration.js';

export const videoFontFamily =
  '"PingFang SC","Heiti SC","Noto Sans CJK SC","Noto Sans CJK JP","Arial Unicode MS",sans-serif';

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const math = mathjax.document('', {
  InputJax: new TeX({
    packages: ['base', 'ams', 'color'],
    maxMacros: 120,
    maxBuffer: 2048,
    formatError: (_: unknown, e: Error) => {
      throw e;
    },
  }),
  OutputJax: new SVG({ fontCache: 'none' }),
});
const commands = new Set(
  'frac tfrac dfrac sqrt lim limits to rightarrow leftarrow leftrightarrow Rightarrow Leftarrow Leftrightarrow mapsto implies iff infty sum prod int iint iiint oint partial nabla cdot cdots ldots dots vdots ddots times div pm mp lt gt le ge leq geq ne neq not nless ngtr nleq ngeq approx equiv sim propto ll gg mid in notin subset subseteq supset supseteq emptyset cap cup setminus forall exists neg land lor wedge vee perp parallel angle circ degree ell prime sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln exp min max sup inf det gcd mod pmod binom vec bar overline underline underbrace overbrace boxed hat tilde dot ddot left right big Big bigl bigr Bigl Bigr lvert rvert vert lVert rVert Vert lfloor rfloor lceil rceil langle rangle mathrm mathbf mathit mathbb mathcal operatorname text textcolor quad qquad displaystyle mathrel mathop alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega'.split(
    ' ',
  ),
);
const ink = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('公式超限或含不支持的 LaTeX 指令');
}
function checkSource(tex: string) {
  check(tex.length > 0 && tex.length <= 240 && !/[\x00-\x1f$%~]/u.test(tex));
  let depth = 0;
  for (const c of tex) {
    if (c === '{') check(++depth <= 12);
    if (c === '}') check(--depth >= 0);
  }
  check(depth === 0);
  const rest = tex
    .replace(/\\(?:begin|end)\{(?:[pbvBV]?matrix|cases|aligned)\}/g, '')
    .replace(/\\textcolor\{#[a-fA-F0-9]{6}\}/g, '')
    .replace(/\\(?:[a-zA-Z]+|[\\,;:! |{}%])/g, (name) => {
      check(name.length === 2 || (commands.has(name.slice(1)) && name !== '\\textcolor'));
      return '';
    });
  check(!/[\\#]/u.test(rest));
}
type Paint = (c: SKRSContext2D) => void;
// Replay bounded primitives, never SVG markup, guest styles or external fonts.
function outlines(node: LiteElement): Paint {
  const a = node.attributes;
  const transform = String(a.transform ?? '');
  const ops: Array<(c: SKRSContext2D) => void> = [];
  const rest = transform.replace(
    /(translate|scale)\(([-.\d]+)(?:,\s*([-.\d]+))?\)/g,
    (_, op, x, y) => {
      const u = Number(x),
        v = Number(y ?? (op === 'scale' ? x : 0));
      check(Number.isFinite(u) && Number.isFinite(v));
      ops.push(op === 'scale' ? (c) => c.scale(u, v) : (c) => c.translate(u, v));
      return '';
    },
  );
  check(!rest.trim());
  const fill = a.fill;
  const border = node.kind === 'rect' && fill === 'none';
  if (fill && fill !== 'currentColor' && !border) {
    check(ink.test(fill));
    ops.push((c) => {
      c.fillStyle = fill;
    });
  }
  if (node.kind === 'path') {
    const path = new Path2D(a.d);
    ops.push((c) => c.fill(path));
  } else if (node.kind === 'svg') {
    // MathJax stretches long braces and overlines by clipping a single bar glyph.
    // Accept just that operation, with no scaling of the viewport or nested markup.
    const bar = node.children[0] as LiteElement;
    const [x, y, width, height] = [a.x, a.y, a.width, a.height].map(Number);
    const box = String(a.viewBox).split(/\s+/).map(Number);
    check(
      node.children.length === 1 &&
        bar.kind === 'path' &&
        ['5F', 'AF', '2015'].includes(bar.attributes['data-c']) &&
        box.length === 4 &&
        box[2] === width &&
        box[3] === height &&
        width > 0 &&
        height > 0 &&
        [x, y, ...box].every((n) => Number.isFinite(n) && Math.abs(n) < 60000),
    );
    const rect = new Path2D();
    rect.rect(x, y, width, height);
    ops.push((c) => {
      c.clip(rect);
      c.translate(x - box[0], y - box[1]);
    }, outlines(bar));
  } else if (node.kind === 'rect') {
    const coords = [a.x ?? 0, a.y ?? 0, a.width, a.height].map(Number);
    check(coords.every(Number.isFinite));
    if (border) {
      const width = Number(a['stroke-width']);
      check(width > 0 && width <= 100);
      ops.push((c) => {
        c.lineWidth = width;
        c.strokeStyle = c.fillStyle;
        c.strokeRect(coords[0], coords[1], coords[2], coords[3]);
      });
    } else ops.push((c) => c.fillRect(coords[0], coords[1], coords[2], coords[3]));
  } else if (node.kind === 'text') {
    // MathJax places Han annotations in plain mtext nodes instead of path glyphs.
    // It allocates 1000 local units per character and positions the baseline.
    const label = adaptor.textContent(node);
    check(
      node.parent.attributes['data-mml-node'] === 'mtext' &&
        node.children.length === 1 &&
        node.children[0].kind === '#text' &&
        /^[\p{Script=Han}，、。；：（）]{1,16}$/u.test(label),
    );
    ops.push((c) => {
      c.font = '940px ' + videoFontFamily;
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
      c.fillText(label, 0, 0, 1000 * Array.from(label).length);
    });
  } else {
    check(node.kind === 'g' && !a['data-mjx-error']);
    for (const child of node.children) ops.push(outlines(child as LiteElement));
  }
  return (c) => {
    c.save();
    try {
      for (const op of ops) op(c);
    } finally {
      c.restore();
    }
  };
}
function layout(tex: string) {
  checkSource(tex);
  const wrapper = math.convert(tex, { display: true });
  const svg = adaptor.tags(wrapper, 'svg')[0];
  check(svg);
  const glyphs = adaptor
    .tags(svg, 'text')
    .reduce(
      (n, label) => n + Array.from(adaptor.textContent(label)).length,
      adaptor.tags(svg, 'path').length,
    );
  check(glyphs > 0 && glyphs <= 180);
  const [x, y, width, height] = String(svg.attributes.viewBox).split(/\s+/).map(Number);
  check(
    [x, y, width, height].every(Number.isFinite) &&
      width > 0 &&
      width < 60000 &&
      height > 0 &&
      height < 16000,
  );
  const paint = outlines(svg.children[0] as LiteElement);
  return { x, y, width, height, paint };
}
export function videoMath() {
  const cache = new Map<string, ReturnType<typeof layout>>();
  return function draw(
    c: SKRSContext2D,
    tex: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align = 'center',
    maxWidth = 1200,
    maxHeight = 480,
  ) {
    check(
      typeof tex === 'string' &&
        typeof color === 'string' &&
        ink.test(color) &&
        ['left', 'center', 'right'].includes(align),
    );
    check(
      [x, y, size, maxWidth, maxHeight].every(Number.isFinite) &&
        Math.max(Math.abs(x), Math.abs(y)) <= 20000 &&
        size >= 12 &&
        size <= 140 &&
        maxWidth >= 12 &&
        maxWidth <= 1280 &&
        maxHeight > 0 &&
        maxHeight <= 720,
    );
    let item = cache.get(tex);
    if (!item) {
      check(cache.size < 64);
      item = layout(tex);
      cache.set(tex, item);
    }
    const scale = Math.min(size / 1000, maxWidth / item.width, maxHeight / item.height);
    check(scale >= 0.012);
    const dx = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
    c.save();
    try {
      c.fillStyle = color;
      c.translate(x, y);
      c.scale(scale, scale);
      c.translate(-item.x - item.width * dx, -item.y - item.height / 2);
      item.paint(c);
    } finally {
      c.restore();
    }
    return { width: item.width * scale, height: item.height * scale };
  };
}
