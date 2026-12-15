import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';

const mathNS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const runSelector = '.sd-math, [data-ts-math-id]';

// SuperDoc positions the document caret using the line box, which can include
// extra leading below a math run. Measure the painted MathML in viewport pixels.
export function equationCaretShift(caret: DOMRect, run: DOMRect, math: DOMRect) {
  if (!caret.height || !math.height) return 0;
  if (Math.min(Math.abs(caret.left - run.left), Math.abs(caret.left - run.right)) > 2) return 0;
  const center = math.top + math.height / 2;
  if (center < caret.top || center > caret.bottom) return 0;
  return center - (caret.top + caret.height / 2);
}

function adjacentMathShift(canvas: HTMLElement, caret: DOMRect) {
  if (!caret.height) return 0;
  // Probe just inside each edge. A painted line can receive the hit instead
  // of its MathML child. Only inspect runs on that line, even in long files.
  for (const x of [caret.left - 2, caret.left + 2]) {
    const hits = canvas.ownerDocument.elementsFromPoint(x, caret.top + caret.height / 2);
    const line = hits.find((hit) => hit.matches('.superdoc-line, .ts-line'));
    if (!line || !canvas.contains(line)) continue;
    for (const run of line.querySelectorAll(runSelector)) {
      const rect = run.getBoundingClientRect();
      const math = run.querySelector('math')?.getBoundingClientRect() ?? rect;
      const shift = equationCaretShift(caret, rect, math);
      if (shift) return shift;
    }
  }
  return 0;
}

export function alignDocumentCaret(canvas: HTMLElement, instance: SuperDocInstance) {
  let caret: HTMLElement | null = null;
  let frame = 0;
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  const observer = new MutationObserver(schedule);
  function clear() {
    if (!caret?.hasAttribute('data-we-adjacent')) return;
    caret.removeAttribute('data-we-adjacent');
    caret.parentElement?.style.removeProperty('--we-caret-shift');
  }
  function update() {
    frame = 0;
    if (!caret?.isConnected) {
      observer.disconnect();
      caret = canvas.querySelector<HTMLElement>('[data-v2-local-selection-caret]');
      if (caret) observer.observe(caret, { attributes: true, attributeFilter: ['style'] });
    }
    if (!caret?.parentElement) return;
    const rect = caret.getBoundingClientRect();
    const shift = adjacentMathShift(canvas, rect);
    if (!shift) return clear();
    // Only move the painted stroke, preserving the SDK's selection geometry.
    const scale = rect.height / (parseFloat(caret.style.height) || rect.height);
    caret.parentElement.style.setProperty('--we-caret-shift', shift / scale + 'px');
    caret.setAttribute('data-we-adjacent', '');
  }
  const unsubscribe = instance.ui.selection.observe(schedule);
  const stopZoom = instance.ui.zoom.observe(schedule);
  return () => {
    unsubscribe();
    stopZoom();
    observer.disconnect();
    cancelAnimationFrame(frame);
    clear();
  };
}

export function equationAt(event: MouseEvent, canvas: HTMLElement) {
  if (!(event.target instanceof Element) || event.shiftKey) return null;
  const run = event.target.closest<HTMLElement>(runSelector);
  if (run) return run;
  // The painted line may receive the click instead of its MathML child.
  const line = event.target.closest('.superdoc-line, .ts-line');
  if (!line || !canvas.contains(line)) return null;
  return [...line.querySelectorAll<HTMLElement>(runSelector)].find((item) => {
    const r = item.getBoundingClientRect();
    return (
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom
    );
  });
}

// Use the painted dimensions, including the document zoom, for both states.
export function equationFrame(canvas: HTMLElement, run: HTMLElement) {
  const bounds = canvas.getBoundingClientRect();
  const box = run.getBoundingClientRect();
  const width = box.width + 14;
  const height = Math.max(32, box.height + 16);
  return {
    left: box.left - bounds.left - 7,
    top: box.top - bounds.top - (height - box.height) / 2,
    width,
    height,
  };
}

// Compare the base letters, not the full rows: a superscript such as the k in
// n / 2^k would move the denominator's bounding-box center toward the bar.
export function fractionSeparation(run: HTMLElement, fontPixels: number) {
  const fractions = run.querySelectorAll('math mfrac');
  if (fractions.length !== 1 || !(fontPixels > 0)) return;
  const [upper, lower] = fractions[0].children;
  function center(row: Element | undefined) {
    const token = row?.matches('mi, mn') ? row : row?.querySelector('mi, mn');
    const box = token?.getBoundingClientRect();
    return box?.height ? box.top + box.height / 2 : undefined;
  }
  const a = center(upper);
  const b = center(lower);
  if (a !== undefined && b !== undefined && b > a) return (b - a) / fontPixels;
}

export function equationPixels(pt: number) {
  return ((Number.isFinite(pt) && pt > 0 ? pt : 10) * 96) / 72;
}

// Recover the unzoomed size once. The ribbon observes fit-width changes while editing.
export function equationFontSize(zoom: number, sample: HTMLElement) {
  const rect = sample.getBoundingClientRect();
  const width = sample.hasAttribute('data-we-formatted') ? 0 : parseFloat(sample.style.width);
  const view = sample.ownerDocument.defaultView;
  const size = parseFloat(
    view?.getComputedStyle(sample.querySelector('math') ?? sample).fontSize ||
      sample.style.fontSize,
  );
  const scale = width > 0 && rect.width > 0 ? rect.width / width / zoom : 1;
  return size > 0 && Number.isFinite(scale) ? size * scale : equationPixels(10);
}

function parse(xml: string) {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  if (root.localName === 'parsererror') throw new Error('无法读取公式');
  return root;
}

// Inline extraction omits empty spacing runs and may redeclare namespaces.
export function equationKey(xml: string) {
  return xml
    .replace(/\s+xmlns(?::[\w.-]+)?="[^"]*"/g, '')
    .replace(/<m:r><m:rPr><m:nor\/><\/m:rPr><m:t xml:space="preserve"(?:\/>|><\/m:t>)<\/m:r>/g, '');
}

const commands: Record<string, string> = {
  '∧': 'land',
  '∨': 'lor',
  '¬': 'neg',
  '→': 'to',
  '↔': 'leftrightarrow',
  '⇒': 'Rightarrow',
  '⇔': 'Leftrightarrow',
  '∫': 'int',
  '∬': 'iint',
  '∭': 'iiint',
  '∮': 'oint',
  '∑': 'sum',
  '∏': 'prod',
  '∐': 'coprod',
  '⋃': 'bigcup',
  '⋂': 'bigcap',
  '∂': 'partial',
  '∞': 'infty',
  '≔': 'coloneqq',
  '∅': 'emptyset',
  '∇': 'nabla',
};
const accents: Record<string, string> = {
  '⃗': 'vec',
  '̂': 'hat',
  '‾': 'overline',
  '̅': 'overline',
  '̇': 'dot',
  '̈': 'ddot',
  '̃': 'tilde',
};

function mathText(text: string) {
  return Array.from(text, (char) => {
    if (/[\u{1D400}-\u{1D7FF}]/u.test(char)) char = char.normalize('NFKC');
    if (commands[char]) return '\\' + commands[char] + ' ';
    if ('{}%$#&_'.includes(char)) return '\\' + char;
    if (char === '\\') return '\\backslash ';
    return char === '−' ? '-' : char;
  })
    .join('')
    .replace(/(arcsin|arccos|arctan|sin|cos|tan|log|ln|lim|min|max)\u2061/g, '\\$1 ')
    .replaceAll('\u2061', '');
}

function child(node: Element, name: string) {
  return [...node.children].find((el) => el.localName === name);
}
function prop(node: Element, name: string, fallback = '') {
  const props = child(node, node.localName + 'Pr');
  return (props && child(props, name)?.getAttributeNS(mathNS, 'val')) ?? fallback;
}

// Imported DOCX files contain Office Math trees rather than the original LaTeX.
// Reject unknown structures instead of silently flattening them to their text.
export function toLatex(node: Element): string {
  const part = (name: string) => {
    const el = child(node, name);
    return el ? toLatex(el) : '';
  };
  const body = () =>
    [...node.children]
      .filter((el) => !el.localName.endsWith('Pr'))
      .map(toLatex)
      .join('');
  const limits = () => {
    const sub = part('sub'),
      sup = part('sup');
    return (sub ? '_{' + sub + '}' : '') + (sup ? '^{' + sup + '}' : '');
  };
  switch (node.localName) {
    case 't':
      return mathText(node.textContent ?? '');
    case 'r': {
      const text = body();
      const props = child(node, 'rPr');
      if (props && child(props, 'nor')) {
        if (!text) return '\\,';
        // Normal text inside an equation includes units and multi-word labels.
        if (/^[a-zA-Z][a-zA-Z \u00a0]*$/.test(text))
          return '\\text{' + text.replaceAll('\u00a0', ' ') + '}';
      }
      return text;
    }
    case 'e':
    case 'num':
    case 'den':
    case 'sup':
    case 'sub':
    case 'deg':
    case 'lim':
    case 'oMath':
    case 'fName':
    case 'func':
    case 'box':
      return body();
    case 'f':
      return (
        (prop(node, 'type') === 'noBar' ? '\\binom' : '\\frac') +
        '{' +
        part('num') +
        '}{' +
        part('den') +
        '}'
      );
    case 'rad': {
      const degree = part('deg');
      return '\\sqrt' + (degree ? '[' + degree + ']' : '') + '{' + part('e') + '}';
    }
    case 'sSup':
    case 'sSub':
    case 'sSubSup': {
      const base = part('e');
      // Grouping a standalone function turns its exponent into plain text in OMML.
      return (/^\\[a-zA-Z]+ $/.test(base) ? base : '{' + base + '}') + limits();
    }
    case 'nary': {
      const operator = mathText(prop(node, 'chr', '∫'));
      const placement = prop(node, 'limLoc');
      const modifier =
        placement === 'undOvr' ? '\\limits' : placement === 'subSup' ? '\\nolimits' : '';
      return operator + modifier + limits() + '{' + part('e') + '}';
    }
    case 'limLow':
    case 'limUpp': {
      const base = part('e');
      const op = /^(lim|min|max)$/.test(base) ? '\\' + base : base;
      return op + (node.localName === 'limLow' ? '_{' : '^{') + part('lim') + '}';
    }
    case 'acc': {
      const command = accents[prop(node, 'chr', '̂')];
      if (!command) break;
      return '\\' + command + '{' + part('e') + '}';
    }
    case 'bar':
      return (prop(node, 'pos') === 'bot' ? '\\underline' : '\\overline') + '{' + part('e') + '}';
    case 'm':
      return (
        '\\begin{matrix}' +
        [...node.children]
          .filter((e) => e.localName === 'mr')
          .map(toLatex)
          .join('\\\\') +
        '\\end{matrix}'
      );
    case 'mr':
      return [...node.children]
        .filter((e) => e.localName === 'e')
        .map(toLatex)
        .join('&');
    case 'd': {
      const left = prop(node, 'begChr', '('),
        right = prop(node, 'endChr', ')');
      const elements = [...node.children].filter((e) => e.localName === 'e');
      if (elements.length !== 1) break;
      const inner = part('e');
      if (left === '(' && right === ')' && inner.startsWith('\\binom')) return inner;
      const delimiter = (c: string) => (c === '‖' || c === '∥' ? '\\|' : mathText(c || '.'));
      return '\\left' + delimiter(left) + inner + '\\right' + delimiter(right);
    }
  }
  throw new Error('暂不支持编辑该公式结构');
}

export type EquationFormat = { family?: string; size?: number };

// Reuse the original XML for format-only edits. Regenerated OMML needs both
// properties, even when the user changed only the formula's contents.
export function equationFormatChange(
  initial: EquationFormat,
  initialPixels: number,
  current: Required<EquationFormat>,
  preserve: boolean,
): EquationFormat {
  const { family, size } = equationDefaults(initial, initialPixels);
  const format: EquationFormat = preserve ? {} : { ...initial };
  if (current.family !== family) format.family = current.family;
  if (current.size !== size) format.size = current.size;
  return format;
}

export function equationDefaults(initial: EquationFormat, pixels: number) {
  return {
    family: initial.family ?? 'Cambria Math',
    size: initial.size ?? Math.round(((pixels * 72) / 96) * 2) / 2,
  };
}

function readFormat(item: Element): EquationFormat {
  const props = item
    .getElementsByTagNameNS(mathNS, 'r')[0]
    ?.getElementsByTagNameNS(wordNS, 'rPr')[0];
  const fonts = props && child(props, 'rFonts');
  const family =
    fonts?.getAttributeNS(wordNS, 'ascii') || fonts?.getAttributeNS(wordNS, 'hAnsi') || undefined;
  const size = Number(props && child(props, 'sz')?.getAttributeNS(wordNS, 'val')) / 2;
  return { family, size: size >= 1 && size <= 1638 ? size : undefined };
}

// Only touch the requested properties. Preserve Word's math structure, run
// styling, revisions and any existing formatting on individual symbols.
export function formatEquation(xml: string, { family, size }: EquationFormat) {
  if (!family && !size) return xml;
  const root = parse(xml);
  formatEquationRuns(root, { family, size });
  return new XMLSerializer().serializeToString(root);
}

export function formatEquationRuns(root: Element, { family, size }: EquationFormat) {
  const doc = root.ownerDocument;
  const runs = [
    ...root.getElementsByTagNameNS(mathNS, 'r'),
    ...root.getElementsByTagNameNS(mathNS, 'ctrlPr'),
  ];
  for (const run of runs) {
    let props = [...run.children].find(
      (el) => el.namespaceURI === wordNS && el.localName === 'rPr',
    );
    if (!props) {
      props = doc.createElementNS(wordNS, 'w:rPr');
      run.insertBefore(props, child(run, 't') ?? null);
    }
    if (family) {
      let fonts = child(props, 'rFonts');
      if (!fonts) {
        fonts = doc.createElementNS(wordNS, 'w:rFonts');
        const style = child(props, 'rStyle');
        props.insertBefore(fonts, style ? style.nextSibling : props.firstChild);
      }
      for (const key of ['ascii', 'hAnsi', 'eastAsia', 'cs']) {
        fonts.removeAttributeNS(wordNS, key === 'cs' ? 'cstheme' : key + 'Theme');
        fonts.setAttributeNS(wordNS, 'w:' + key, family);
      }
    }
    if (size) {
      for (const name of ['sz', 'szCs']) {
        let el = child(props, name);
        if (!el) {
          el = doc.createElementNS(wordNS, 'w:' + name);
          const next = [...props.children].find((n) =>
            [
              'szCs',
              'highlight',
              'u',
              'effect',
              'bdr',
              'shd',
              'vertAlign',
              'lang',
              'rPrChange',
            ].includes(n.localName),
          );
          props.insertBefore(el, next ?? null);
        }
        el.setAttributeNS(wordNS, 'w:val', String(Math.round(size * 2)));
      }
    }
  }
}

async function equationBlock(instance: SuperDocInstance, run: HTMLElement) {
  const rect = run.getBoundingClientRect();
  const paragraph = run.closest<HTMLElement>('.superdoc-fragment, .ts-para');
  const hit = await instance.ui.viewport.positionAt({
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  });
  const point = hit.status === 'resolved' ? hit.target.start : null;
  const blockId =
    point?.kind === 'text'
      ? point.blockId
      : (paragraph?.dataset.sourceNodeId ?? paragraph?.dataset.blockId);
  if (
    !blockId ||
    (hit.status === 'resolved' && hit.target.story && hit.target.story.storyType !== 'body')
  )
    throw new Error('无法定位正文公式');
  return blockId;
}

async function paragraphEquations(instance: SuperDocInstance, blockId: string) {
  const doc = instance.activeEditor?.doc;
  if (!doc) throw new Error('文档未就绪');
  const node = { kind: 'block', nodeType: 'paragraph', nodeId: blockId } as const;
  const { fragment } = await doc.selection.extractOoxml({
    at: {
      kind: 'selection',
      start: { kind: 'nodeEdge', node, edge: 'before' },
      end: { kind: 'nodeEdge', node, edge: 'after' },
    },
  });
  const root = parse(fragment.xml);
  if (root.localName !== 'p') throw new Error('无法定位公式所在段落');

  // Layout counts one atomic run per formula. The public selection API counts
  // the UTF-16 text of all its math runs, including numerator and denominator.
  let offset = 0,
    painted = 0;
  const equations: { item: Element; offset: number; painted: number; length: number }[] = [];
  function visit(item: Element) {
    if (['del', 'moveFrom'].includes(item.localName) || item.localName.endsWith('Pr')) return;
    if (item.localName === 'oMath') {
      const length = [...item.getElementsByTagNameNS(mathNS, 't')].reduce(
        (sum, t) => sum + (t.textContent?.length ?? 0),
        0,
      );
      equations.push({ item, offset, painted, length });
      offset += length;
      painted++;
    } else if (['t', 'tab', 'br', 'cr'].includes(item.localName)) {
      const length = item.localName === 't' ? (item.textContent?.length ?? 0) : 1;
      offset += length;
      painted += length;
    } else for (const child of item.children) visit(child);
  }
  visit(root);
  return equations;
}

function equationIn(equations: Awaited<ReturnType<typeof paragraphEquations>>, run: HTMLElement) {
  const paintedOffset = Number(run.dataset.pmStart) - 1;
  return equations.length === 1 ? equations[0] : equations.find((e) => e.painted === paintedOffset);
}

export async function readEquation(
  instance: SuperDocInstance,
  run: HTMLElement,
  sources: ReadonlyMap<string, string>,
) {
  const doc = instance.activeEditor?.doc;
  if (!doc) throw new Error('文档未就绪');
  const blockId = await equationBlock(instance, run);
  const match = equationIn(await paragraphEquations(instance, blockId), run);
  if (!match?.length) throw new Error('无法确定公式范围');
  const start = { kind: 'text', blockId, offset: match.offset } as const;
  const target: SelectionTarget = {
    kind: 'selection',
    start,
    end: { ...start, offset: start.offset + match.length },
  };
  const selected = await doc.selection.extractOoxml({ at: target });
  const xml = selected.fragment.xml;
  const key = equationKey(xml);
  if (key !== equationKey(new XMLSerializer().serializeToString(match.item)))
    throw new Error('公式范围已变化');
  // The converter encodes a cases environment as a left brace followed by a matrix.
  const source =
    sources.get(key) ??
    toLatex(match.item)
      .trim()
      .replace(/\\\{\\begin\{matrix\}([^]*?)\\end\{matrix\}/g, '\\begin{cases}$1\\end{cases}');
  return { source, target, xml, format: readFormat(match.item) };
}

// Keep font names from imported documents a single CSS family, even if the
// name includes spaces, quotes or punctuation.
export function equationFamily(family?: string) {
  if (!family || family === 'Cambria Math') return '';
  return '"' + family.replace(/["\\\n\r\f]/g, '') + '", "Cambria Math", math';
}

// SuperDoc preserves w:rPr in OMML but its painted MathML uses one default
// face. Style only the disposable page view, including pages remounted on scroll.
export function observeEquationFormats(canvas: HTMLElement, instance: SuperDocInstance) {
  let stopped = false;
  async function paint(runs: Set<HTMLElement>) {
    const blocks = new Map<string, ReturnType<typeof paragraphEquations>>();
    await Promise.all(
      [...runs].map(async (run) => {
        const math = run.querySelector('math');
        if (!math || !canvas.contains(run)) return;
        try {
          const paragraph = run.closest<HTMLElement>('.superdoc-fragment, .ts-para');
          const id =
            paragraph?.dataset.sourceNodeId ||
            paragraph?.dataset.blockId ||
            (await equationBlock(instance, run));
          if (!blocks.has(id)) blocks.set(id, paragraphEquations(instance, id));
          const match = equationIn(await blocks.get(id)!, run);
          if (!match || stopped || !canvas.contains(math)) return;
          const { family, size } = readFormat(match.item);
          const font = equationFamily(family);
          if (!font && !size && !run.hasAttribute('data-we-formatted')) return;
          run.style.setProperty('--we-family', font);
          run.style.setProperty('--we-size', size ? size + 'pt' : '');
          run.toggleAttribute('data-we-formatted', !!font || !!size);
          if (font) {
            for (const token of math.querySelectorAll('mi,mn')) {
              // Mathematical italic code points bypass ordinary text faces.
              const text = token.textContent ?? '';
              const italic = /^[\u{1D434}-\u{1D467}ℎ]+$/u.test(text);
              if (italic) token.textContent = text.normalize('NFKC');
              if (
                italic ||
                (token.localName === 'mi' &&
                  text.length === 1 &&
                  !token.hasAttribute('mathvariant'))
              ) {
                token.setAttribute('data-we-italic', '');
              }
            }
          }
        } catch {
          // A page or paragraph may disappear while its selection is being read.
          // Retain the SDK's original rendering if there is no exact match.
        }
      }),
    );
  }
  const observer = new MutationObserver((records) => {
    const runs = new Set<HTMLElement>();
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof HTMLElement)
        runs.add(record.target);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node instanceof HTMLElement && node.matches(runSelector)) runs.add(node);
        else if (node.localName === 'math' && node.parentElement?.matches(runSelector))
          runs.add(node.parentElement);
        else if (node.childElementCount)
          node.querySelectorAll<HTMLElement>(runSelector).forEach((run) => runs.add(run));
      }
    }
    if (runs.size) void paint(runs);
  });
  observer.observe(canvas, {
    childList: true,
    subtree: true,
    attributeFilter: ['data-ts-math-id'],
  });
  void paint(new Set(canvas.querySelectorAll<HTMLElement>(runSelector)));
  return () => {
    stopped = true;
    observer.disconnect();
  };
}
