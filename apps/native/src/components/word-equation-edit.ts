import type { EquationExtension } from './word-equation-layout';
import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';

const mathNS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const runSelector = '.sd-math, [data-ts-math-id]';

// SuperDoc positions the document caret using the line box, which can include
// extra leading below a math run. Measure the painted MathML in viewport pixels.
export function equationCaretShift(
  caret: Pick<DOMRect, 'top' | 'left' | 'bottom' | 'height'>,
  run: DOMRect,
  math: DOMRect,
) {
  if (!caret.height || !math.height) return 0;
  if (Math.min(Math.abs(caret.left - run.left), Math.abs(caret.left - run.right)) > 2) return 0;
  const center = math.top + math.height / 2;
  if (center < caret.top || center > caret.bottom) return 0;
  return center - (caret.top + caret.height / 2);
}

// SuperDoc measures each formula at its fallback font size. A styled formula
// can move all following text on the line, including in centered paragraphs.
export function equationOffset(
  x: number,
  widths: { left: number; width: number; measured: number }[],
  align: string,
) {
  const diff = widths.reduce((sum, r) => sum + r.width - r.measured, 0);
  let dx = align === 'center' ? -diff / 2 : align === 'right' || align === 'end' ? -diff : 0;
  for (const run of widths) {
    if (x + dx < run.left + run.measured - 1) break;
    dx += run.width - run.measured;
  }
  return dx;
}

export function documentCaretAtMath(canvas: HTMLElement, caret: HTMLElement) {
  const rect = caret.getBoundingClientRect();
  const scale = rect.height / (parseFloat(caret.style.height) || rect.height);
  if (!rect.height || !scale) return;
  for (const x of [rect.left - 2, rect.left + 2]) {
    const line = canvas.ownerDocument
      .elementsFromPoint(x, rect.top + rect.height / 2)
      .find((hit) => hit.matches('.superdoc-line,.ts-line'));
    if (!line || !canvas.contains(line)) continue;
    const runs = [...line.querySelectorAll<HTMLElement>(runSelector)];
    if (!runs.length) continue;
    const boxes = runs.map((run) => {
      const box = run.getBoundingClientRect();
      const measured = run.hasAttribute('data-we-formatted')
        ? parseFloat(run.style.width) * scale
        : box.width;
      return { run, box, left: box.left, width: box.width, measured: measured || box.width };
    });
    const dx = equationOffset(rect.left, boxes, getComputedStyle(line).textAlign);
    const left = rect.left + dx;
    const before = boxes.find((r) => Math.abs(r.box.left - left) < 1.5);
    const after = boxes.find((r) => Math.abs(r.box.right - left) < 1.5);
    const adjacent = before ?? after;
    const dy = adjacent
      ? equationCaretShift(
          { left, top: rect.top, height: rect.height, bottom: rect.bottom },
          adjacent.box,
          adjacent.run.querySelector('math')?.getBoundingClientRect() ?? adjacent.box,
        )
      : 0;
    const size =
      adjacent &&
      parseFloat(getComputedStyle(adjacent.run.querySelector('math') ?? adjacent.run).fontSize);
    // Leave a pixel of white space at the edge of an isolated fraction.
    // Inline runs must stay flush with their neighboring text.
    const standalone = adjacent?.run.hasAttribute('data-we-display');
    const edge = standalone ? (before ? -2 : 1) : 0;
    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const strokeX = Math.round((left + edge) * dpr) / dpr;
    return {
      dx: (strokeX - rect.left) / scale,
      dy: dy / scale,
      before: before?.run,
      after: after?.run,
      height: size ? Math.min(rect.height / scale, size * 1.3) : undefined,
      scale,
    };
  }
}

// SuperDoc paints selection rectangles at the fallback math width. Map
// both endpoints separately so a mixed selection grows with the equation.
function alignEquationSelection(canvas: HTMLElement) {
  const rects = canvas.querySelectorAll<HTMLElement>('.ts-sel');
  if (!rects.length) return;
  for (const mark of rects) {
    mark.style.removeProperty('--we-highlight-x');
    mark.style.removeProperty('--we-highlight-width');
    const r = mark.getBoundingClientRect();
    const scale = r.width / parseFloat(mark.style.width);
    if (!Number.isFinite(scale) || !scale) continue;
    const y = r.top + r.height / 2;
    for (const x of [r.left + 1, r.right - 1]) {
      const line = canvas.ownerDocument
        .elementsFromPoint(x, y)
        .find((el) => el.matches('.ts-line,.superdoc-line'));
      if (!line || !canvas.contains(line)) continue;
      const runs = [...line.querySelectorAll<HTMLElement>(runSelector)].map((run) => {
        const box = run.getBoundingClientRect();
        return {
          left: box.left,
          width: box.width,
          measured: parseFloat(run.style.width) * scale || box.width,
        };
      });
      if (!runs.length) break;
      const align = getComputedStyle(line).textAlign;
      const dx = equationOffset(r.left, runs, align);
      const end = equationOffset(r.right, runs, align);
      mark.style.setProperty('--we-highlight-x', dx / scale + 'px');
      mark.style.setProperty(
        '--we-highlight-width',
        Math.max(1, r.width + end - dx) / scale + 'px',
      );
      break;
    }
  }
}

// Use the insertion font, not the tallest run on the line. A positioned
// run has a 0.65em box, shifted from its unscaled text baseline.
export function textCaretMetrics(
  em: number,
  script: string | undefined,
  lineHeight: number,
  baselineCenter: number,
) {
  const height = em * (script ? 0.65 : 1.25);
  const offset = script === 'superscript' ? -0.16 : script === 'subscript' ? 0.31 : 0;
  const center = baselineCenter + offset * em;
  const dy = Math.min(
    Math.max(0, (lineHeight - height) / 2),
    Math.max((height - lineHeight) / 2, center),
  );
  return { height, dy };
}

function textCaret(canvas: HTMLElement, rect: DOMRect, scale: number, dx: number) {
  const script = canvas.dataset.wordScript;
  const em = (Number(canvas.dataset.wordCaretSize) * 4) / 3;
  const center = rect.top + rect.height / 2;
  const left = rect.left + dx * scale;
  const lineHeight = rect.height / scale;
  for (const x of [left - 1, left + 1]) {
    const line = canvas.ownerDocument
      .elementsFromPoint(x, center)
      .find((el) => el.matches('.ts-line'));
    if (!line || !canvas.contains(line)) continue;
    for (const run of line.querySelectorAll<HTMLElement>('.superdoc-text-run')) {
      const box = run.getBoundingClientRect();
      if (!box.width || left < box.left - 1 || left > box.right + 1) continue;
      const middle = (box.top + box.height / 2 - center) / scale;
      const size = parseFloat(getComputedStyle(run).fontSize);
      if (run.matches('.ts-positioned-run') && run.style.lineHeight === '1') {
        const raised = parseFloat(run.style.top) < 0;
        if (
          script &&
          raised === (script === 'superscript') &&
          (!em || Math.abs(em * 0.65 - size) < 0.1)
        )
          return { height: box.height / scale, dy: middle };
        continue;
      }
      return textCaretMetrics(em || size, script, lineHeight, middle);
    }
    break;
  }
  return textCaretMetrics(em || lineHeight / 1.25, script, lineHeight, 0);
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
    caret.parentElement?.style.removeProperty('--we-caret-x');
    caret.parentElement?.style.removeProperty('--we-caret-width');
    caret.parentElement?.style.removeProperty('--we-caret-height');
  }
  function update() {
    frame = 0;
    alignEquationSelection(canvas);
    if (!caret?.isConnected) {
      observer.disconnect();
      caret = canvas.querySelector<HTMLElement>('[data-v2-local-selection-caret]');
      if (caret) observer.observe(caret, { attributes: true, attributeFilter: ['style'] });
    }
    if (!caret?.parentElement) return;
    const math = documentCaretAtMath(canvas, caret);
    const rect = caret.getBoundingClientRect();
    const scale = rect.height / parseFloat(caret.style.height);
    if (!scale || !Number.isFinite(scale)) return clear();
    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const dx = math?.dx ?? (Math.round(rect.left * dpr) / dpr - rect.left) / scale;
    const shift =
      math?.before || math?.after ? math : { ...textCaret(canvas, rect, scale, dx), scale, dx };
    caret.parentElement.style.setProperty('--we-caret-width', 1 / shift.scale + 'px');
    caret.parentElement.style.setProperty(
      '--we-caret-height',
      shift.height ? shift.height + 'px' : '100%',
    );
    caret.parentElement.style.setProperty('--we-caret-x', shift.dx + 'px');
    caret.parentElement.style.setProperty('--we-caret-shift', shift.dy + 'px');
    caret.setAttribute('data-we-adjacent', '');
  }
  const paint = new MutationObserver((records) => {
    if (records.some((record) => record.target === canvas && record.type === 'attributes'))
      restartBlink();
    else schedule();
  });
  paint.observe(canvas, {
    subtree: true,
    attributes: true,
    childList: true,
    attributeFilter: ['data-we-formatted', 'data-word-script', 'data-word-caret-size'],
  });
  // Restart only the SDK's blink. Preserve its blur, range and IME visibility.
  function restartBlink() {
    for (const animation of caret?.getAnimations() ?? []) {
      if ('animationName' in animation && animation.animationName === 'sd-v2-local-caret-blink')
        animation.currentTime = 0;
    }
    schedule();
  }
  const events = ['focusin', 'pointerdown', 'keydown', 'input', 'compositionupdate'];
  for (const event of events) canvas.addEventListener(event, restartBlink, true);
  const unsubscribe = instance.ui.selection.observe(restartBlink);
  const stopZoom = instance.ui.zoom.observe(schedule);
  return () => {
    for (const event of events) canvas.removeEventListener(event, restartBlink, true);
    paint.disconnect();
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
  // In deeply nested grids the hit surface belongs to the outer cell.
  // Its text layer is a sibling of the innermost equation, not its parent.
  const runs =
    line && canvas.contains(line) ? [...line.querySelectorAll<HTMLElement>(runSelector)] : [];
  const containsPoint = (item: HTMLElement) => {
    const r = item.getBoundingClientRect();
    return (
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom
    );
  };
  const local = runs.find(containsPoint);
  if (local) return local;
  const page = event.target.closest('.ts-page');
  if (page && canvas.contains(page) && page.querySelector('.ts-table-nested'))
    return [...page.querySelectorAll<HTMLElement>(runSelector)].find(containsPoint);
  return null;
}

// Use the painted dimensions, including the document zoom, for both states.
export function equationFrame(canvas: HTMLElement, run: HTMLElement, owner?: Element | null) {
  const bounds = canvas.getBoundingClientRect();
  const box = run.getBoundingClientRect();
  const width = box.width + 14;
  let height = Math.max(32, box.height + 16);
  const paragraph = run.closest?.('.ts-para,.superdoc-fragment');
  const cell = (owner ?? paragraph?.closest?.('.ts-tchrome-cell,td'))?.getBoundingClientRect();
  if (cell)
    height = Math.min(
      height,
      box.height + 2 * Math.max(0, Math.min(box.top - cell.top, cell.bottom - box.bottom)),
    );
  const prev = paragraph?.previousElementSibling?.querySelector('math');
  const next = paragraph?.nextElementSibling?.querySelector('math');
  // The frame, including the selection fill, must clear other printed rows.
  if (prev || next) {
    const gap = Math.min(
      prev ? box.top - prev.getBoundingClientRect().bottom : Infinity,
      next ? next.getBoundingClientRect().top - box.bottom : Infinity,
    );
    height = Math.min(height, box.height + 2 * Math.max(2, gap - 2));
  }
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

// Word paragraph spacing is measured in twips. Measure a detached copy
// at the requested size, without the preview's line-fitting constraint.
export function equationLineHeight(
  printed: Element | null | undefined,
  size: number,
  field: HTMLElement | null,
) {
  const em = equationPixels(size);
  let height = em;
  if (printed) {
    const sample = printed.cloneNode(true) as MathMLElement;
    sample.style.cssText =
      'position:fixed;visibility:hidden;left:0;top:0;math-style:normal;font-family:"Cambria Math",math;font-size:' +
      size +
      'pt;';
    document.body.append(sample);
    height = sample.getBoundingClientRect().height;
    sample.remove();
  } else if (field) {
    const ink = field.shadowRoot?.querySelector('.ML__latex');
    const current = parseFloat(getComputedStyle(field).fontSize);
    if (ink && current) height = (ink.getBoundingClientRect().height * em) / current;
  }
  return Math.ceil((Math.max(em, height) + 6) * 15);
}

// Enter normally clones paragraph spacing. A tall equation's minimum line
// height belongs to that paragraph only, not to the blank one just created.
export function resumeTextAfterEquation(instance: SuperDocInstance, run: HTMLElement) {
  const { empty, selectionTarget } = instance.ui.selection.getSnapshot();
  const before = selectionTarget?.end;
  if (!empty || before?.kind !== 'text') return;
  const id = before.blockId;
  const paragraph = run.closest('.ts-para, .superdoc-fragment');
  const canvas = run.closest('.word-canvas');
  const centered =
    !run.closest('.ts-tchrome-cell,td,.ts-table-origins') &&
    getComputedStyle(run.closest('.ts-line') ?? run).textAlign === 'center';
  // The SDK publishes the new selection after painting the paragraph.
  async function check(attempt: number) {
    if (!canvas?.isConnected) return;
    const current = instance.ui.selection.getSnapshot();
    const point = current.selectionTarget?.end;
    if (point?.kind === 'text' && point.blockId === id && attempt < 4) {
      requestAnimationFrame(() => void check(attempt + 1));
      return;
    }
    if (
      !current.empty ||
      point?.kind !== 'text' ||
      point.offset !== 0 ||
      point.blockId === id ||
      (current.selectionTarget?.story?.storyType &&
        current.selectionTarget.story.storyType !== 'body')
    )
      return;
    const next = paragraph?.nextElementSibling;
    if (next?.isConnected && (paragraphContent(next) || next.querySelector('math'))) return;
    try {
      if (centered)
        await instance.activeEditor?.doc?.format.paragraph.setAlignment(
          {
            target: { kind: 'block', nodeType: 'paragraph', nodeId: point.blockId },
            alignment: 'left',
          },
          { changeMode: 'direct' },
        );
      await instance.activeEditor?.doc?.format.paragraph.setSpacing(
        {
          target: { kind: 'block', nodeType: 'paragraph', nodeId: point.blockId },
          lineRule: 'auto',
          line: 240,
        },
        { changeMode: 'direct' },
      );
    } catch {
      // The paragraph may have disappeared on undo. Leave the editing session intact.
    }
  }
  requestAnimationFrame(() => void check(0));
}

// Document selections count the UTF-16 text of each OMML object. A mixed
// range may start or finish inside a paragraph on either side of the math.
export function equationRangeSelected(
  startIndex: number,
  startOffset: number,
  endIndex: number,
  endOffset: number,
  index: number,
  offset: number,
  length: number,
): boolean {
  if (startIndex > endIndex || (startIndex === endIndex && startOffset > endOffset))
    return equationRangeSelected(
      endIndex,
      endOffset,
      startIndex,
      startOffset,
      index,
      offset,
      length,
    );
  return (
    index >= startIndex &&
    index <= endIndex &&
    (index !== startIndex || offset >= startOffset) &&
    (index !== endIndex || offset + length <= endOffset)
  );
}

export function selectedEquations(
  canvas: HTMLElement,
  selection?: SelectionTarget | null,
  protectedBlocks?: Set<string>,
  cells?: ReadonlySet<Element>,
) {
  const { start, end } = selection ?? {};
  const blocks = [...canvas.querySelectorAll<HTMLElement>('.ts-para,.superdoc-fragment')];
  const ids = blocks.map((block) => block.dataset.sourceNodeId ?? block.dataset.blockId);
  if (selection?.story && selection.story.storyType !== 'body') return [];
  const from = start?.kind === 'text' ? ids.indexOf(start.blockId) : cells ? 0 : -1,
    to = end?.kind === 'text' ? ids.indexOf(end.blockId) : cells ? ids.length - 1 : -1;
  if (from < 0 || to < 0) return [];
  return blocks.flatMap((block, index) => {
    const blockId = ids[index];
    if (cells) {
      const owner = block.closest('.ts-tchrome-cell,td');
      if (!owner || !cells.has(owner)) return [];
    }
    if (
      !blockId ||
      protectedBlocks?.has(blockId) ||
      index < Math.min(from, to) ||
      index > Math.max(from, to)
    )
      return [];
    return [...block.querySelectorAll<HTMLElement>('[data-we-start]')].flatMap((run) => {
      const paragraph = run.closest?.('.ts-para,.superdoc-fragment');
      if (paragraph && paragraph !== block) return [];
      const offset = Number(run.dataset.weStart),
        length = Number(run.dataset.weLength);
      const printed = run.querySelector('math');
      if (
        !printed ||
        !length ||
        (!cells &&
          (start?.kind !== 'text' ||
            end?.kind !== 'text' ||
            !equationRangeSelected(from, start.offset, to, end.offset, index, offset, length)))
      )
        return [];
      const point = { kind: 'text', blockId, offset } as const;
      const target: SelectionTarget = {
        kind: 'selection',
        start: point,
        end: { ...point, offset: offset + length },
      };
      const single =
        !cells &&
        start?.kind === 'text' &&
        end?.kind === 'text' &&
        start.blockId === end.blockId &&
        Math.abs(start.offset - end.offset) === length;
      return [{ target, printed, size: Number(run.dataset.wePoints), single }];
    });
  });
}

// setSpacing replaces w:spacing, including the space above and below
// the paragraph. Only the line height belongs to the equation.
export function equationSpacing(spacing: Element | undefined, line: number, originalHeight = 0) {
  const read = (name: string) => spacing?.getAttributeNS(wordNS, name);
  const before = read('before');
  const after = read('after');
  const rule = read('lineRule');
  if (rule === 'exact') return;
  // Preserve the original line box for a short standalone insertion.
  // The field's required line includes padding and is rounded to twips.
  const previous = rule === 'atLeast' ? Number(read('line')) : 0;
  const natural = Math.round(originalHeight * 15);
  // A small width-only edit can change the measured height by a font
  // rounding step. Retain the previous minimum within the same tolerance.
  const keep = previous > 0 && Math.abs(previous - line) <= 30;
  return {
    ...(before != null && { before: Number(before) }),
    ...(after != null && { after: Number(after) }),
    lineRule: 'atLeast' as const,
    line: keep ? previous : natural && line <= natural + 30 ? natural : line,
  };
}

export async function setEquationSpacing(
  instance: SuperDocInstance,
  blockId: string,
  line: number,
  originalHeight = 0,
) {
  const paragraph = await paragraphXml(instance, blockId);
  const props = child(paragraph, 'pPr');
  const spacing = equationSpacing(props && child(props, 'spacing'), line, originalHeight);
  if (!spacing) return;
  const result = await instance.activeEditor?.doc?.format.paragraph.setSpacing(
    {
      target: { kind: 'block', nodeType: 'paragraph', nodeId: blockId },
      ...spacing,
    },
    { changeMode: 'direct' },
  );
  if (!result?.success) throw new Error('公式段落行距未调整');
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

export function equationLength(value: Element | string) {
  const item = typeof value === 'string' ? parse(value) : value;
  return [...item.getElementsByTagNameNS(mathNS, 't')].reduce(
    (sum, run) => sum + (run.textContent?.length ?? 0),
    0,
  );
}

// Inline extraction omits empty spacing runs and may redeclare namespaces.
export function equationKey(xml: string) {
  return (
    xml
      .replace(/\s+xmlns(?::[\w.-]+)?="[^"]*"/g, '')
      // Selection XML spells empty arguments as paired tags, whereas
      // XMLSerializer emits self-closing tags. Preserve their count and order.
      .replace(/<m:(e|num|den|deg|sup|sub|lim|t)><\/m:\1>/g, '<m:$1/>')
      .replace(
        /<m:r><m:rPr><m:nor\/><\/m:rPr><m:t xml:space="preserve"(?:\/>|><\/m:t>)<\/m:r>/g,
        '',
      )
  );
}

const commands: Record<string, string> = {
  '√': 'surd',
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
    .replace(/(arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|log|ln|lim|min|max)\u2061/g, '\\$1 ')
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
export function toLatex(node: Element, mode?: 'lesson'): string {
  if (node.localName === 't') return mathText(node.textContent ?? '');
  const convert = (el: Element) => toLatex(el, mode);
  const part = (name: string) => {
    const el = child(node, name);
    return el ? convert(el) : '';
  };
  const body = () =>
    [...node.children]
      .filter((el) => !el.localName.endsWith('Pr'))
      .map(convert)
      .join('');
  const limits = () => {
    const sub =
        part('sub') || (['sSub', 'sSubSup'].includes(node.localName) ? '\\placeholder{}' : ''),
      sup = part('sup') || (['sSup', 'sSubSup'].includes(node.localName) ? '\\placeholder{}' : '');
    return (sub ? '_{' + sub + '}' : '') + (sup ? '^{' + sup + '}' : '');
  };
  // A reader can show the final revision. The editor must still reject
  // constructs it cannot round-trip without discarding tracked changes.
  if (mode === 'lesson') {
    // Word marks deleted structures (e.g. an entire old exponent) on
    // ctrlPr, separately from the deleted text inside each run.
    const settings = child(node, node.localName + 'Pr');
    const control = settings && child(settings, 'ctrlPr');
    if (control && child(control, 'del')) return '';
    switch (node.localName) {
      case 'ins':
        return body();
      case 'del':
      case 'br':
      case 'lastRenderedPageBreak':
        return '';
      case 'borderBox':
        return '\\boxed{' + part('e') + '}';
      case 'groupChr': {
        const mark = prop(node, 'chr', '⏟');
        if (mark === '⏟' || mark === '⏞')
          return (mark === '⏟' ? '\\underbrace{' : '\\overbrace{') + part('e') + '}';
        break;
      }
    }
  }
  switch (node.localName) {
    case 'r': {
      const text = body();
      // Office may merge adjacent math runs on save. Preserve spaces
      // from the source tokens, not the delimiters added by mathText().
      const literal = [...node.children]
        .filter((el) => el.localName === 't')
        .map((el) => el.textContent ?? '')
        .join('');
      const props = child(node, 'rPr');
      if (mode === 'lesson' && prop(node, 'scr') === 'double-struck') {
        // A single run can include punctuation and spaces next to the set.
        return literal
          .split(/([A-Z]+)/)
          .map((s) => (/^[A-Z]+$/.test(s) ? '\\mathbb{' + s + '}' : mathText(s)))
          .join('');
      }
      if (props && child(props, 'nor')) {
        if (!text) return '\\,';
        // Normal text inside an equation includes units and multi-word labels.
        if (/^[a-zA-Z][a-zA-Z \u00a0]*$/.test(text))
          return '\\text{' + text.replaceAll('\u00a0', ' ') + '}';
      }
      return /[ \u00a0]/.test(literal)
        ? literal
            .split(/([ \u00a0])/)
            .map((part) => (/^[ \u00a0]$/.test(part) ? '\\space ' : mathText(part)))
            .join('')
        : text;
    }
    case 'sup':
    case 'sub': {
      const props = child(node, 'argPr');
      const step = Number(props && child(props, 'argSz')?.getAttributeNS(mathNS, 'val'));
      const prefix = ['\\footnotesize ', '\\small ', '', '\\large ', '\\Large '][step + 2];
      const text = body();
      return text ? (prefix || '') + text : '';
    }
    case 'e':
    case 'num':
    case 'den':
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
        (part('num') || '\\placeholder{}') +
        '}{' +
        (part('den') || '\\placeholder{}') +
        '}'
      );
    case 'rad': {
      const degree = part('deg');
      return (
        '\\sqrt' + (degree ? '[' + degree + ']' : '') + '{' + (part('e') || '\\placeholder{}') + '}'
      );
    }
    case 'sPre':
      return '{}' + limits() + '{' + part('e') + '}';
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
      const limit = part('lim');
      if (node.localName === 'limUpp' && limit === '⏞') return '\\overbrace{' + base + '}';
      if (node.localName === 'limLow' && limit === '⏟') return '\\underbrace{' + base + '}';
      const op = /^(lim|min|max)$/.test(base) ? '\\' + base : base;
      return op + (node.localName === 'limLow' ? '_{' : '^{') + limit + '}';
    }
    case 'acc': {
      const command = accents[prop(node, 'chr', '̂')];
      if (!command) break;
      return '\\' + command + '{' + part('e') + '}';
    }
    case 'bar':
      return (prop(node, 'pos') === 'bot' ? '\\underline' : '\\overline') + '{' + part('e') + '}';
    case 'eqArr':
      return (
        '\\begin{gathered}' +
        [...node.children]
          .filter((e) => e.localName === 'e')
          .map((cell) => convert(cell) || (mode ? '{}' : '\\placeholder{}'))
          .join('\\\\') +
        '\\end{gathered}'
      );
    case 'm':
      return (
        '\\begin{matrix}' +
        [...node.children]
          .filter((e) => e.localName === 'mr')
          .map(convert)
          .join('\\\\') +
        '\\end{matrix}'
      );
    case 'mr':
      return [...node.children]
        .filter((e) => e.localName === 'e')
        .map((cell) => convert(cell) || (mode ? '{}' : '\\placeholder{}'))
        .join('&');
    case 'd': {
      const left = prop(node, 'begChr', '('),
        right = prop(node, 'endChr', ')');
      const elements = [...node.children].filter((e) => e.localName === 'e');
      if (!elements.length || (elements.length !== 1 && !mode)) break;
      const separator = prop(node, 'sepChr', '|');
      const inner = elements.map(convert).join(separator === '|' ? '\\mid ' : mathText(separator));
      if (left === '(' && right === ')' && inner.startsWith('\\binom')) return inner;
      const delimiter = (c: string) => (c === '‖' || c === '∥' ? '\\|' : mathText(c || '.'));
      return '\\left' + delimiter(left) + inner + '\\right' + delimiter(right);
    }
  }
  throw new Error('暂不支持编辑该公式结构');
}

// SuperDoc appends non-document formatting marks (including ¶) to the
// same paragraph as an otherwise empty run, especially in answer sheets.
export function paragraphContent(paragraph?: Element | null) {
  if (!paragraph) return '';
  const marks = paragraph.querySelectorAll('.superdoc-formatting-paragraph-mark');
  if (!marks.length) return paragraph.textContent?.trim() ?? '';
  const copy = paragraph.cloneNode(true) as Element;
  copy.querySelectorAll('.superdoc-formatting-paragraph-mark').forEach((el) => el.remove());
  return copy.textContent?.trim() ?? '';
}

// SuperDoc may detach the paragraph between insertion and the spacing
// callback. Its inline alignment survives, computed styles do not.
export function centerNewEquation(paragraph?: Element | null) {
  if (!paragraph || paragraphContent(paragraph)) return false;
  const align =
    (paragraph instanceof HTMLElement && paragraph.style.textAlign) ||
    getComputedStyle(paragraph).textAlign;
  return !['right', 'end', 'justify'].includes(align);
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

// KaTeX represents gathered lines and matrices with the same MathML tag.
// Restore Word's equation-array structure only for the single-column,
// zero-spacing gathered tables. A genuine column vector must stay a matrix.
export function equationArrays(xml: string, math: string) {
  const root = parse(xml);
  const tables = [...parse(math).getElementsByTagName('mtable')];
  const matrices = [...root.getElementsByTagNameNS(mathNS, 'm')];
  if (tables.length !== matrices.length) return xml;
  for (const [i, matrix] of matrices.entries()) {
    if (tables[i].getAttribute('columnspacing') !== '0em') continue;
    const rows = [...matrix.children].filter((row) => row.localName === 'mr');
    if (
      !rows.length ||
      rows.some((row) => row.children.length !== 1 || row.firstElementChild?.localName !== 'e')
    )
      continue;
    const array = root.ownerDocument.createElementNS(mathNS, 'm:eqArr');
    for (const row of rows) array.append(row.firstElementChild!);
    matrix.replaceWith(array);
  }
  return new XMLSerializer().serializeToString(root);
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
  if (paragraph?.dataset.sourceNodeId && paragraph.closest('.ts-tchrome-cell,td,.ts-table-origins'))
    return paragraph.dataset.sourceNodeId;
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

async function paragraphXml(instance: SuperDocInstance, blockId: string) {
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

  return root;
}

async function paragraphContents(instance: SuperDocInstance, blockId: string) {
  const root = await paragraphXml(instance, blockId);
  // Layout counts one atomic run per formula. The public selection API counts
  // the UTF-16 text of all its math runs, including numerator and denominator.
  let offset = 0,
    painted = 0;
  let text = '';
  const equations: { item: Element; offset: number; painted: number; length: number }[] = [];
  function visit(item: Element) {
    if (['del', 'moveFrom'].includes(item.localName) || item.localName.endsWith('Pr')) return;
    if (item.localName === 'oMath') {
      const length = equationLength(item);
      equations.push({ item, offset, painted, length });
      text += '\uFFFC'.repeat(length);
      offset += length;
      painted++;
    } else if (['t', 'tab', 'br', 'cr'].includes(item.localName)) {
      const length = item.localName === 't' ? (item.textContent?.length ?? 0) : 1;
      offset += length;
      painted += length;
      text += item.localName === 't' ? (item.textContent ?? '') : '\n';
    } else for (const child of item.children) visit(child);
  }
  visit(root);
  return { text, equations };
}

async function paragraphEquations(instance: SuperDocInstance, blockId: string) {
  return (await paragraphContents(instance, blockId)).equations;
}

export type EquationBoundary =
  | 'eraseLeft'
  | 'eraseRight'
  | 'extendLeft'
  | 'extendRight'
  | 'lineLeft'
  | 'lineRight'
  | 'selectLineLeft'
  | 'selectLineRight';

// Word offsets count UTF-16 units. A user deletion must never split a
// surrogate pair, a combining sequence, or an emoji joined with ZWJ.
export function adjacentText(text: string, offset: number, left: boolean) {
  if (offset < 0 || offset > text.length) return offset;
  const segment = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    .segment(text)
    .containing(left ? offset - 1 : offset);
  if (!segment) return offset;
  const end = segment.index + segment.segment.length;
  return left ? (end === offset ? segment.index : offset) : segment.index === offset ? end : offset;
}

export async function equationBoundary(
  instance: SuperDocInstance,
  target: SelectionTarget,
  edge: EquationBoundary,
  protectedBlocks?: ReadonlySet<string>,
) {
  const doc = instance.activeEditor?.doc;
  const left = edge.endsWith('Left');
  const point = left ? target.start : target.end;
  if (!doc || point.kind !== 'text' || protectedBlocks?.has(point.blockId)) throw new Error();
  const { text, equations } = await paragraphContents(instance, point.blockId);
  const adjacent = equations.find(({ offset, length }) =>
    left ? offset + length === point.offset : offset === point.offset,
  );
  const line = edge.toLowerCase().startsWith('line') || edge.startsWith('selectLine');
  const offset = line
    ? left
      ? 0
      : text.length
    : adjacent
      ? left
        ? adjacent.offset
        : adjacent.offset + adjacent.length
      : adjacentText(text, point.offset, left);
  const to = { ...point, offset };
  const near: SelectionTarget = { ...target, start: left ? to : point, end: left ? point : to };
  if (edge.startsWith('erase') && point.offset !== offset && !adjacent) {
    // Recheck the exact slice. A field, change-tracked run or drawing can
    // use a different offset convention from the surrounding paragraph.
    const { fragment } = await doc.selection.extractOoxml({ at: near });
    const xml = parse(fragment.xml);
    const actual = [...xml.getElementsByTagNameNS(wordNS, 't')].map((t) => t.textContent).join('');
    const expected = text.slice(Math.min(offset, point.offset), Math.max(offset, point.offset));
    if (actual !== expected || xml.getElementsByTagNameNS(mathNS, 'oMath').length)
      throw new Error();
    const result = await doc.delete({ target: near, behavior: 'exact' }, { changeMode: 'direct' });
    if (!result.success) throw new Error();
    return { selection: { ...near, end: near.start }, changed: true };
  }
  const selection = edge.startsWith('line') ? { ...near, start: to, end: to } : near;
  return { selection, changed: false, textOnly: !adjacent && point.offset !== offset };
}

// Replacing a text range via the plain-text adapter can normalize it to
// the previous text run across a math atom. Preserve the adjacent run style.
export async function replaceAfterEquation(
  instance: SuperDocInstance,
  target: SelectionTarget,
  text: string,
) {
  const doc = instance.activeEditor?.doc;
  if (!doc) throw new Error();
  const { fragment } = await doc.selection.extractOoxml({ at: target });
  const xml = parse(fragment.xml);
  const tokens = [...xml.getElementsByTagNameNS(wordNS, 't')];
  const run = tokens[0]?.parentElement;
  if (!run || run.localName !== 'r' || xml.getElementsByTagNameNS(mathNS, 'oMath').length)
    throw new Error();
  tokens[0].textContent = text;
  tokens[0].setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  for (const extra of tokens.slice(1)) extra.remove();
  const value = new XMLSerializer().serializeToString(run);
  const result = await doc.replace(
    { target, type: 'ooxml', value, namespaces: { w: wordNS } },
    { changeMode: 'direct' },
  );
  if (!result.success) throw new Error();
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
  if (key !== equationKey(new XMLSerializer().serializeToString(match.item))) {
    throw new Error('公式范围已变化');
  }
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

// A paragraph consisting solely of a formula uses display math. In the
// absence of explicit run formatting, use the nearby body font, not the
// math renderer's 10pt fallback. Do not change the source document.
function surroundingFont(paragraph: Element | null) {
  for (const sibling of [paragraph?.previousElementSibling, paragraph?.nextElementSibling]) {
    const text = sibling?.querySelector('.superdoc-text-run:not(.sd-math)');
    if (!text || !text.textContent?.trim()) continue;
    const size = parseFloat(getComputedStyle(text).fontSize);
    if (size > 0) return size + 'px';
  }
  return '';
}

export function equationRoom(room: number, height: number, above: number, below: number) {
  // Use extra space on either side without running into neighboring paragraphs.
  const extra = Math.max(0, height - room);
  const top = Math.max(0, above - 3);
  const bottom = Math.max(0, below - 3);
  const used = Math.min(extra, top + bottom);
  const up = Math.min(top, Math.max(used / 2, used - bottom));
  return { limit: room + used, up, down: used - up };
}

export function equationInsets(above: number, below: number) {
  const clearance = (gap: number) => Math.max(0, 2 - Math.max(0, gap));
  return { top: clearance(above), bottom: clearance(below) };
}

// The line breaker already reserved a box for each inline equation. On a
// tightly set line, measuring the other runs after font substitution can
// consume that box a second time. Only fit ink that grew beyond its box.
export function equationWidthBudget(line: number, others: number, reserved: number) {
  const available = line - 2;
  return Math.min(available, Math.max(available - others, reserved));
}

// SuperDoc positions lines before the browser paints stacked limits. Use
// available paragraph spacing first, then fit only the preview to the line.
function fitTallEquation(run: HTMLElement, math: MathMLElement) {
  run.style.removeProperty('margin-block');
  math.style.removeProperty('translate');
  run.style.removeProperty('--we-fit-size');
  const line = run.closest<HTMLElement>('.superdoc-line,.ts-line');
  // SuperDoc's flex line sets a fixed leading margin based on the fallback
  // math width. Let the flex line align the actual glyphs after formatting.
  if (line && run.hasAttribute('data-we-display')) {
    const align = getComputedStyle(line).textAlign;
    if (align === 'center' || align === 'right' || align === 'end') {
      run.dataset.weCellAlign = align;
    } else delete run.dataset.weCellAlign;
  } else delete run.dataset.weCellAlign;
  // An oversized indivisible structure (e.g. a wide matrix) must stay
  // inside the page. Scale only the on-screen ink, never its OOXML size.
  if (line?.clientWidth && run.offsetWidth) {
    const others = [...line.children].reduce(
      (n, el) =>
        n +
        (el !== run && el instanceof HTMLElement && el.hasAttribute('data-run-id')
          ? el.offsetWidth
          : 0),
      0,
    );
    const reserved = run.style.width.endsWith('px') ? parseFloat(run.style.width) : 0;
    const room = equationWidthBudget(line.clientWidth, others, reserved);
    if (room > 0 && run.offsetWidth > room) {
      const px = parseFloat(getComputedStyle(math).fontSize);
      run.style.setProperty('--we-fit-size', (px * room) / run.offsetWidth + 'px');
    }
  }
  if (
    !line ||
    (!math.querySelector(
      'munderover,munder,mover,msubsup,msub,msup,mtable,mfrac,mroot,msqrt,mo[largeop]',
    ) &&
      !run.hasAttribute('data-we-display'))
  )
    return;
  const height = run.offsetHeight;
  const lineHeight = line.clientHeight;
  if (!lineHeight) return;
  if (height <= lineHeight) {
    // MathML's ink box is smaller than the inline-block that contains
    // it. Align the visible formula to the same line as the live field.
    // A format-only change can leave the SDK's native MathML in place.
    // Use the same line center before and after the first content edit.
    const row = line.getBoundingClientRect();
    const ink = math.getBoundingClientRect();
    const scale = row.height / lineHeight;
    if (scale && ink.height && ink.height <= row.height) {
      // Baseline-aligned flex items cancel opposite block margins.
      // Shift only the glyphs, leaving adjacent text on its baseline.
      const zoom = row.height / parseFloat(getComputedStyle(line).height) || scale;
      const dy = (row.top + row.bottom - ink.top - ink.bottom) / (2 * zoom);
      if (run.hasAttribute('data-we-display'))
        run.style.setProperty('margin-block', dy + 'px ' + -dy + 'px');
      else math.style.translate = '0 ' + dy + 'px';
    }
    return;
  }
  const rect = line.getBoundingClientRect();
  const scale = rect.height / lineHeight;
  if (!scale) return;
  const prev = line.previousElementSibling ?? line.parentElement?.previousElementSibling;
  const next = line.nextElementSibling ?? line.parentElement?.nextElementSibling;
  // Two consecutive formulas must not both claim the entire paragraph gap.
  function gap(neighbor: Element | null | undefined, distance: number) {
    // The live editor lifts following paragraphs temporarily. Do not
    // allocate that temporary space to a newly painted equation.
    const shift =
      neighbor instanceof HTMLElement
        ? parseFloat(neighbor.style.getPropertyValue('--we-preview-shift')) || 0
        : 0;
    return (distance / scale - shift) / (neighbor?.querySelector(runSelector) ? 2 : 1);
  }
  const cell = line.closest('.ts-tchrome-cell,td')?.getBoundingClientRect();
  if (cell) {
    // A one-line run's CSS line box may be a pixel taller than its ink.
    // Do not shrink ordinary variables just to fit that rounding error.
    const ink = math.getBoundingClientRect();
    if (
      ink.top >= Math.max(cell.top, rect.top) - 1 &&
      ink.bottom <= Math.min(cell.bottom, rect.bottom) + 1
    )
      return;
  }
  const above = prev
    ? gap(prev, rect.top - prev.getBoundingClientRect().bottom)
    : cell
      ? (rect.top - cell.top) / scale
      : Infinity;
  const below = next
    ? gap(next, next.getBoundingClientRect().top - rect.bottom)
    : cell
      ? (cell.bottom - rect.bottom) / scale
      : Infinity;
  // Empty paragraphs created by Enter can touch the preceding line box.
  // Reserve clearance inside the box when there is no external leading.
  const inset = equationInsets(above, below);
  const room = Math.max(1, lineHeight - inset.top - inset.bottom);
  const budget = equationRoom(room, height, above, below);
  if (height > budget.limit) {
    const px = parseFloat(getComputedStyle(math).fontSize);
    run.style.setProperty('--we-fit-size', (px * budget.limit) / height + 'px');
  }
  const { up, down } = equationRoom(room, run.offsetHeight, above, below);
  run.style.setProperty('margin-block', inset.top - up + 'px ' + (inset.bottom - down) + 'px');
}

// SuperDoc preserves w:rPr in OMML but its painted MathML uses one default
// face. Style only the disposable page view, including pages remounted on scroll.
export function observeEquationFormats(
  canvas: HTMLElement,
  instance: SuperDocInstance,
  wrapCell: (math: MathMLElement, item: Element, room: number) => void,
  paintInk: (math: MathMLElement, item: Element) => void,
) {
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
          paintInk(math, match.item);
          const { family, size } = readFormat(match.item);
          const font = equationFamily(family);
          // A regenerated run can be wider than the SDK's cached box
          // (notably when it contains spaces). Let it occupy its real width.
          const natural =
            math.hasAttribute('data-we-ink') || !!math.querySelector('munderover,munder,mover');
          const display =
            !!paragraph &&
            paragraphContent(paragraph) === math.textContent?.trim() &&
            paragraph.querySelectorAll(runSelector).length === 1;
          run.dataset.weStart = String(match.offset);
          run.dataset.weLength = String(match.length);
          const inherited = display && !size ? surroundingFont(paragraph) : '';
          run.dataset.wePoints = String(
            size ??
              Math.round(
                (parseFloat(inherited) || parseFloat(getComputedStyle(math).fontSize)) * 1.5,
              ) / 2,
          );
          if (!display && !natural && !font && !size && !run.hasAttribute('data-we-formatted'))
            return;
          run.toggleAttribute('data-we-display', display);
          const spacing = match.item.ownerDocument.documentElement?.getElementsByTagNameNS(
            wordNS,
            'spacing',
          )[0];
          const minimum =
            spacing?.getAttributeNS(wordNS, 'lineRule') === 'atLeast'
              ? Number(spacing.getAttributeNS(wordNS, 'line'))
              : 0;
          run.toggleAttribute('data-we-min-line', display && !!size && minimum >= size * 20 + 90);
          run.style.setProperty('--we-family', font);
          run.style.setProperty('--we-size', size ? size + 'pt' : inherited);
          run.toggleAttribute('data-we-formatted', display || natural || !!font || !!size);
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
          if (display && run.closest('.ts-tchrome-cell,td,.ts-table-origins')) {
            const room = run.closest<HTMLElement>('.ts-line,.superdoc-line')?.clientWidth;
            if (room && run.offsetWidth > room) wrapCell(math, match.item, room - 2);
          }
          fitTallEquation(run, math);
        } catch {
          // A page or paragraph may disappear while its selection is being read.
          // Retain the SDK's original rendering if there is no exact match.
        }
      }),
    );
  }
  const observer = new MutationObserver((records) => {
    const runs = new Set<HTMLElement>();
    const neighbors = new Set<HTMLElement>();
    for (const record of records) {
      // SuperDoc reuses the equation paragraph when a neighboring paragraph
      // is inserted or removed. Refit only those neighbors, without rereading XML.
      if (record.type === 'childList') {
        for (const node of [record.previousSibling, record.nextSibling]) {
          if (
            !(node instanceof Element) ||
            !node.matches('.ts-para,.superdoc-fragment,.ts-line,.superdoc-line')
          )
            continue;
          node
            .querySelectorAll<HTMLElement>('[data-we-formatted]')
            .forEach((run) => neighbors.add(run));
        }
      }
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
    for (const run of neighbors) {
      if (!canvas.contains(run) || runs.has(run)) continue;
      const math = run.querySelector('math');
      if (math) fitTallEquation(run, math);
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

// Validate the exact text being extended into before replacing it together
// with an equation. Do not cross another math object, drawing or prompt.
export async function extendedEquationTarget(
  instance: SuperDocInstance,
  formula: { target: SelectionTarget; xml?: string },
  extra: EquationExtension | undefined,
  protectedBlocks?: ReadonlySet<string>,
) {
  if (!extra) return { ...formula, blocks: undefined };
  const doc = instance.activeEditor?.doc;
  const { start, end } = formula.target;
  if (
    !doc ||
    start.kind !== 'text' ||
    end.kind !== 'text' ||
    start.blockId !== end.blockId ||
    protectedBlocks?.has(start.blockId) ||
    extra.blocks?.some((id) => protectedBlocks?.has(id)) ||
    (extra.endpoint && protectedBlocks?.has(extra.endpoint.blockId))
  )
    throw new Error('范围不可用');
  const target = {
    ...formula.target,
    start: extra.left
      ? { ...start, ...(extra.endpoint ?? { offset: start.offset - extra.text.length }) }
      : start,
    end: extra.left
      ? end
      : { ...end, ...(extra.endpoint ?? { offset: end.offset + extra.text.length }) },
  };
  if (
    formula.xml &&
    (await doc.selection.extractOoxml({ at: formula.target })).fragment.xml !== formula.xml
  )
    throw new Error('原式已变化');
  const xml = (await doc.selection.extractOoxml({ at: target })).fragment.xml;
  const tree = parse('<root>' + xml + '</root>');
  const actual = [...tree.getElementsByTagNameNS(wordNS, 't')].map((t) => t.textContent).join('');
  if (
    actual !== extra.text ||
    tree.querySelector('drawing,pict,object,fldSimple,del,br,tab') ||
    (extra.endpoint &&
      tree.getElementsByTagNameNS(wordNS, 'p').length >
        new Set([start.blockId, ...(extra.blocks ?? [])]).size) ||
    tree.getElementsByTagNameNS(mathNS, 'oMath').length !== (formula.xml ? 1 : 0)
  )
    throw new Error('相邻文字已变化');
  const blocks = [...new Set([start.blockId, ...(extra.blocks ?? [])])];
  if (extra.left) blocks.reverse();
  const first = tree.getElementsByTagNameNS(wordNS, 'p')[0];
  const length = first
    ? [...first.getElementsByTagNameNS(wordNS, 't')].reduce(
        (n, t) => n + (t.textContent?.length ?? 0),
        0,
      ) + equationLength(first)
    : 0;
  return {
    target,
    xml,
    blocks: {
      ids: blocks,
      length,
      mathLength: formula.xml && extra.left ? equationLength(formula.xml) : 0,
    },
  };
}
