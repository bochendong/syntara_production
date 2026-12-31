import { equationInk, measureCellMath, measureCellSource } from './word-cell-render';
import { cellExit, type CellExit } from './word-cell-math';
import {
  wrapEquation,
  syncEquationUndo,
  officeArguments,
  buildFraction,
  mathCommandKey,
  wordBackslash,
  finishScript,
  buildRoot,
  equationParent,
  equationReturn,
  protectRowEdge,
  deletesWholeEquation,
  equationRows,
  matrixStart,
} from './word-equation-input';
import {
  previewEquation,
  equationOptionsPosition,
  equationCell,
  cellClickAnchor,
  type EquationExtension,
  type mixedSelection,
} from './word-equation-layout';
import { wordClipboardText } from './word-unicode-math';
import { wordShortcut } from './word-shortcuts';
import {
  positionBlankEquation,
  type BlankField,
  type BlankEquationStart,
} from './word-editor/blank-equation';
import {
  memo,
  useEffect,
  useId,
  useImperativeHandle,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import type { MathfieldElement } from 'mathlive';
import katex from 'katex';
import { mml2omml } from 'mathml2omml';
import { equation, type EquationRow } from './word-insert';
import type { SelectionTarget } from 'superdoc/ui';
import {
  equationJump,
  observeEquationCaret,
  moveWrappedLine,
  printedOffset,
  printedScriptHit,
  visibleEquationInk,
  createEquationNavigation,
} from './word-equation-caret';
import { equationHit, type MathAction } from './word-equation-actions';
import { WordEquationMenu, type EquationMenuTarget } from './WordEquationMenu';
import WordRibbonStrip from './WordRibbonStrip';
import WordRibbonTip from './WordRibbonTip';
import WordFontSelect from './WordFontSelect';
import {
  toLatex,
  type EquationBoundary,
  equationAt,
  equationArrays,
  equationFrame,
  equationFamily,
  equationDefaults,
  equationFormatChange,
  equationPixels,
  paragraphContent,
  centerNewEquation,
  equationLineHeight,
  formatEquation,
  type EquationFormat,
} from './word-equation-edit';
import {
  insertSource,
  structures,
  symbols,
  templateLatex,
  type EquationItem,
} from './word-equations';

const quickSymbols = [
  ['加减', '±', '\\pm'],
  ['无穷大', '∞', '\\infty'],
  ['等于', '=', '='],
  ['不等于', '≠', '\\ne'],
  ['约等于', '≈', '\\approx'],
  ['乘号', '×', '\\times'],
  ['除号', '÷', '\\div'],
  ['阶乘', '!', '!'],
  ['成比例', '∝', '\\propto'],
  ['小于', '<', '<'],
  ['小于等于', '≤', '\\le'],
  ['大于等于', '≥', '\\ge'],
  ['偏微分', '∂', '\\partial'],
  ['平方根', '√', '\\sqrt{□}'],
  ['求和', '∑', '\\sum'],
  ['积分符号', '∫', '\\int'],
  ['圆周率', 'π', '\\pi'],
  ['西塔', 'θ', '\\theta'],
  ['阿尔法', 'α', '\\alpha'],
  ['贝塔', 'β', '\\beta'],
];
export const commonEquations = structures
  .flatMap((group) => group.examples ?? [])
  .filter(([name]) =>
    [
      '求根公式',
      '勾股定理',
      '幂函数积分',
      '等差数列求和',
      '三角恒等式',
      '自然常数',
      '等比数列求和',
    ].includes(name),
  );

export const Formula = memo(function Formula({ tex }: { tex: string }) {
  const html = katex
    .renderToString(templateLatex(tex, 'preview'), {
      output: 'html',
      displayMode: false,
      trust: false,
      throwOnError: false,
    })
    .replaceAll('□', '<span class="we-slot"></span>');
  return <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
});

function Gallery({ index, add }: { index: number; add: (tex: string) => void }) {
  if (index === -1)
    return (
      <>
        {Object.entries(symbols).map(([title, items]) => (
          <div key={title}>
            <h4>{title}</h4>
            <div className="we-symbols">
              {items.map((code) => (
                <button
                  type="button"
                  key={code}
                  title={'\\' + code}
                  aria-label={code}
                  onClick={() => add('\\' + code + ' ')}
                >
                  <Formula tex={'\\' + code} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </>
    );
  const group =
    index === -2
      ? { name: '常用公式', items: commonEquations, examples: undefined }
      : structures[index];
  function grid(items: EquationItem[], examples = false) {
    return (
      <div className="we-templates" data-columns={items.length === 4 || items.length === 8 ? 4 : 3}>
        {items.map(([title, tex]) => (
          <button
            type="button"
            key={title}
            title={title}
            aria-label={title}
            data-wide={
              ((examples || index === -2) && tex.length > 16) ||
              tex.includes('&□&') ||
              tex.includes('cases')
            }
            onClick={() => add(tex)}
          >
            <Formula tex={tex} />
          </button>
        ))}
      </div>
    );
  }
  return (
    <>
      <h4>{group.name}</h4>
      {grid(group.items)}
      {group.examples && (
        <>
          <h4>常用公式</h4>
          {grid(group.examples, true)}
        </>
      )}
    </>
  );
}

function EquationModes({
  ready,
  raw,
  textMode,
  math,
  latex,
  text,
}: {
  ready: boolean;
  raw: boolean;
  textMode: boolean;
  math: () => void;
  latex: () => void;
  text: () => void;
}) {
  return (
    <div className="we-format" role="group" aria-label="公式输入模式">
      <WordRibbonTip label="可视化输入数学符号">
        <button type="button" aria-pressed={!raw && !textMode} disabled={!ready} onClick={math}>
          Unicode
        </button>
      </WordRibbonTip>
      <button type="button" aria-pressed={raw} onClick={latex}>
        LaTeX
      </button>
      <WordRibbonTip label="在公式中输入普通文字">
        <button
          type="button"
          aria-pressed={!raw && textMode}
          disabled={raw || !ready}
          onClick={text}
        >
          文本
        </button>
      </WordRibbonTip>
    </div>
  );
}

// Only a live equation gets .we-mode. Save and navigation guards rely on it.
// Show Word's actual galleries on focus, but leave the native blank in charge of
// plain typing, selection and Tab until the user chooses an equation command.
export function BlankEquationTools({ open }: { open: (start: BlankEquationStart) => void }) {
  const [menu, setMenu] = useState<number | null>(null);
  return (
    <div
      className="we-ribbon"
      onKeyDown={(event) => {
        if (event.key === 'Escape') setMenu(null);
      }}
    >
      <div className="we-strip-slot">
        <Tools
          add={(template) => open({ template })}
          menu={menu}
          setMenu={setMenu}
          controls={
            <EquationModes
              ready
              raw={false}
              textMode={false}
              math={() => open('math')}
              latex={() => open('latex')}
              text={() => open('text')}
            />
          }
          convert={
            <div className="we-conversion">
              <h4>当前公式</h4>
              <button type="button" onClick={() => open('math')}>
                专业型
              </button>
              <button type="button" onClick={() => open('latex')}>
                线性（LaTeX）
              </button>
            </div>
          }
        />
      </div>
    </div>
  );
}

const Tools = memo(function Tools({
  add,
  menu,
  setMenu,
  controls,
  convert,
}: {
  controls: ReactNode;
  convert: ReactNode;
  add: (tex: string) => void;
  menu: number | null;
  setMenu: (index: number | null) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (menu === null) return;
    function dismiss(event: Event) {
      if (!bar.current?.contains(event.target as Node)) setMenu(null);
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss, true);
    };
  }, [menu, setMenu]);
  function category(name: string, tex: string, index: number) {
    const expanded = menu === index;
    const label = index === -2 ? '常用公式' : name;
    return (
      <WordRibbonTip key={name} label={label}>
        <button
          type="button"
          className="we-category"
          data-short={
            name === '大型运算符'
              ? '求和'
              : name === '极限和对数'
                ? '极限'
                : name === '标注符号'
                  ? '标注'
                  : undefined
          }
          data-kind={index === -2 ? 'common' : 'structure'}
          aria-label={label}
          data-tall={tex.includes('\\limits') || tex.includes('\\begin')}
          aria-expanded={expanded}
          aria-controls={expanded ? menuId : undefined}
          onClick={(event) => {
            setLeft(event.currentTarget.offsetLeft);
            setMenu(expanded ? null : index);
            if (!expanded && event.detail === 0)
              requestAnimationFrame(() =>
                bar.current?.querySelector<HTMLButtonElement>('.we-gallery button')?.focus(),
              );
          }}
        >
          <span>
            <Formula tex={tex} />
          </span>
          <small>
            {name}
            <ChevronDown size={12} />
          </small>
        </button>
      </WordRibbonTip>
    );
  }
  return (
    <WordRibbonStrip ref={bar} tab="公式">
      {category('公式', '\\pi', -2)}
      {controls}
      <button
        type="button"
        className="we-category we-convert"
        aria-expanded={menu === -3}
        aria-label="转换"
        onClick={(e) => {
          setLeft(e.currentTarget.offsetLeft);
          setMenu(menu === -3 ? null : -3);
        }}
      >
        <span>
          <Formula tex="e^x" />
        </span>
        <small>
          转换 <ChevronDown size={12} />
        </small>
      </button>
      <div className="we-favorites">
        {quickSymbols.map(([name, glyph, tex]) => (
          <WordRibbonTip label={name} key={name}>
            <button type="button" aria-label={name} onClick={() => add(tex + ' ')}>
              {glyph}
            </button>
          </WordRibbonTip>
        ))}
      </div>
      <WordRibbonTip label="更多数学符号">
        <button
          type="button"
          className="we-more"
          aria-label="数学符号"
          aria-expanded={menu === -1}
          onClick={(e) => {
            setLeft(e.currentTarget.offsetLeft);
            setMenu(menu === -1 ? null : -1);
          }}
        >
          <span>Ω</span>
          <ChevronDown size={13} />
        </button>
      </WordRibbonTip>
      {structures.map(({ name, icon }, index) => category(name, icon, index))}
      {menu !== null && (
        <div
          className="we-gallery"
          id={menuId}
          role="group"
          aria-label={
            menu === -3
              ? '转换公式'
              : menu === -2
                ? '常用公式'
                : (structures[menu]?.name ?? '数学符号')
          }
          style={{
            left: 'clamp(0px, ' + left + 'px, 100% - min(336px, 100%))',
          }}
        >
          {menu === -3 ? convert : <Gallery key={menu} index={menu} add={add} />}
        </div>
      )}
    </WordRibbonStrip>
  );
});

const wordMathSymbols = new Set([
  ...Object.values(symbols).flat(),
  'surd',
  'wedge',
  'vee',
  'sum',
  'prod',
  'coprod',
  'int',
  'iint',
  'iiint',
  'oint',
  'bigcup',
  'bigcap',
  'leq',
  'geq',
  'neq',
  'sin',
  'cos',
  'tan',
  'log',
  'ln',
  'lim',
  'min',
  'max',
  'dots',
  'cdots',
  'ldots',
]);

type Frame = ReturnType<typeof equationFrame>;
export type EquationAnchor = {
  blank?: BlankField;
  line?: HTMLElement | null;
  cell?: Element | null;
  destination?: { block: string; dy: number };
  x: number;
  y: number;
  frame?: Frame;
  inkWidth?: number;
  printed?: Element | null;
  paragraph?: Element | null;
  edge?: 'start' | 'end';
  fractionSeparation?: number;
  context?: boolean;
  click?: { x: number; y: number };
};

// MathLive 0.111 renders both the fraction stack and the insertion caret
// inside the field's shadow tree, outside the document stylesheet.
function styleMathField(field: MathfieldElement, separation?: number) {
  const root = field.shadowRoot;
  if (!root) return;
  const fraction = '.ML__base > .ML__mfrac';
  const rows = '> .ML__vlist-t > .ML__vlist-r:first-child > .ML__vlist';
  const ruled = fraction + ':has(' + rows + ' > span > .ML__frac-line)';
  const stack = ruled + ' ' + rows;
  const style = document.createElement('style');
  style.textContent = `
    ${ruled} { padding-block: var(--word-frac-gap, 0.23em); }
    ${stack} > :first-child { translate: 0 var(--word-frac-gap, 0.23em); }
    ${stack} > :last-child { translate: 0 calc(-1 * var(--word-frac-gap, 0.23em)); }
    /* Match Word's MathML face and variable glyphs. Keep MathLive's
       specialised fonts for extensible delimiters and large operators. */
    :host :is(.ML__mathit, .ML__cmr, .ML__text, .ML__mathrm) {
      font-family: var(--we-family, var(--we-math-font));
    }
    :host(:not([data-custom-font])) .ML__mathit {
      font-style: normal;
      text-transform: math-auto;
    }
    :host([data-custom-font]) .ML__mathit { font-style: italic; }
    /* Leave MathLive's hit targets, focused caret and selection live over
       the original Word glyphs. Never scale the visible equation. */
    :host .ML__content > .ML__latex {
      visibility: var(--word-ink-visibility, inherit);
      transform-origin: left center;
      scale: var(--word-hit-scale, 1) var(--word-hit-y, 1);
    }
    :host([data-document-ink]) .ML__content > .ML__latex { opacity: 0; }
    /* Keep MathLive's layout footprint and IME anchor. Only the visible
       stroke moves to the unscaled layer above the printed equation. */
    :host :is(.ML__caret,.ML__text-caret,.ML__latex-caret)::after {
      opacity:0;
      --_caret-width:1px;
      animation:none;
    }
    .ML__contains-highlight,.ML__focused .ML__text {background:transparent!important}
    .ML__focused .ML__content-placeholder {opacity:1; color:#4c5562}
    .ML__focused .ML__content-placeholder .ML__text {background:#cbd8ec!important}
    .ML__focused .ML__selected {color:inherit}
  `;
  root.append(style);
  if (separation === undefined) return;
  // Measure once after MathLive has typeset the initial value. The offsets are
  // baseline positions in em, so this correction also follows document zoom.
  requestAnimationFrame(() => {
    if (!field.isConnected) return;
    const list = root.querySelector(fraction + ' ' + rows);
    if (!list || list.childElementCount !== 3) return;
    const lower = (list.firstElementChild as HTMLElement).style.top;
    const upper = (list.lastElementChild as HTMLElement).style.top;
    if (!lower.endsWith('em') || !upper.endsWith('em')) return;
    const distance = parseFloat(lower) - parseFloat(upper);
    const gap = Math.max(0, Math.min(0.35, (separation - distance) / 2));
    field.style.setProperty('--word-frac-gap', gap + 'em');
  });
}

type EquationExit =
  | CellExit
  | EquationBoundary
  | 'before'
  | 'after'
  | 'select'
  | 'paragraph'
  | 'delete';
type EquationMode = 'edit' | 'selected' | 'options';

function EquationControls({
  options,
  onSelect,
  onOptions,
}: {
  options: boolean;
  onSelect: () => void;
  onOptions: () => void;
}) {
  return (
    <>
      <button
        type="button"
        className="we-grip"
        aria-label="选中整个公式"
        title="选中整个公式 (F2)"
        onClick={onSelect}
      />
      <button
        type="button"
        className="we-arrow"
        aria-label="公式选项"
        title="公式选项"
        aria-expanded={options}
        onClick={onOptions}
      />
    </>
  );
}

export function EquationHover({
  canvas,
  promptBlocks,
  hovered,
}: {
  canvas: HTMLElement;
  hovered: RefObject<HTMLElement | null>;
  promptBlocks?: RefObject<Set<string>>;
}) {
  const [frame, setFrame] = useState<Frame | null>(null);
  useEffect(() => {
    function clear() {
      if (!hovered.current) return;
      hovered.current = null;
      setFrame(null);
    }
    function move(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest('.we-hover')) return;
      if (event.buttons || event.pointerType === 'touch') return clear();
      const run = equationAt(event, canvas);
      if (
        !run ||
        promptBlocks?.current.has(
          run.closest<HTMLElement>('[data-source-node-id]')?.dataset.sourceNodeId ?? '',
        )
      )
        return clear();
      if (run === hovered.current) return;
      hovered.current = run;
      setFrame(equationFrame(canvas, run, equationCell(run)));
    }
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', clear);
    canvas.addEventListener('scroll', clear, true);
    window.addEventListener('resize', clear);
    return () => {
      hovered.current = null;
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', clear);
      canvas.removeEventListener('scroll', clear, true);
      window.removeEventListener('resize', clear);
    };
  }, [canvas, hovered, promptBlocks]);
  return (
    frame &&
    createPortal(<div className="we-frame we-hover" aria-hidden="true" style={frame} />, canvas)
  );
}

// Import only mathematical markup. Never put the source HTML on the page.
function clipboardEquation(data: DataTransfer) {
  if (data.getData('application/json+mathlive') || data.getData('application/x-latex')) return;
  const markup =
    data.getData('application/mathml+xml') ||
    data.getData('text/html') ||
    data.getData('text/plain');
  if (!markup || markup.length > 250000) return;
  const office = markup.match(/<m:oMath\b[^]*?<\/m:oMath>/g);
  const math = markup.match(/<math\b[^]*?<\/math>/gi);
  if (!office && !math) {
    const source = wordClipboardText(markup, data.getData('text/plain'));
    return source && equation(source) ? source : undefined;
  }
  if ((office ?? math)?.length !== 1) return;
  try {
    let xml = office?.[0];
    if (!xml && math) {
      const tree = new DOMParser().parseFromString(math[0], 'application/xml');
      if (
        tree.documentElement.localName !== 'math' ||
        tree.querySelector('merror,script,foreignObject')
      )
        return;
      const source = tree.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
      if (source && equation(source)) return source;
      for (const node of tree.querySelectorAll('annotation,annotation-xml')) node.remove();
      xml = mml2omml(new XMLSerializer().serializeToString(tree.documentElement));
    }
    if (!xml) return;
    const root = new DOMParser().parseFromString(
      '<root xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        xml +
        '</root>',
      'application/xml',
    );
    const omml = root.getElementsByTagNameNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/math',
      'oMath',
    )[0];
    if (!omml) return;
    const source = toLatex(omml);
    return equation(source) ? source : undefined;
  } catch {
    return;
  }
}

function renderRows(value: string) {
  if (value.length > 1000) return null;
  const rows = [];
  const parts = equationRows(value);
  if (!parts.some((part) => part.trim())) return null;
  for (const source of parts) {
    if (!source) {
      rows.push({ source, omml: '', math: '', html: '' });
      continue;
    }
    const output = equation(officeArguments(source));
    if (!output) return null;
    rows.push({ ...output, source });
  }
  return rows;
}

function displayCellWidth(anchor: EquationAnchor | null, originalXml?: string) {
  if (!anchor?.cell) return;
  if (
    !anchor.printed?.closest('[data-we-display]') &&
    (originalXml || paragraphContent(anchor.paragraph))
  )
    return;
  const paragraph = (anchor.printed ?? anchor.paragraph)?.closest('.ts-para');
  return (paragraph?.querySelector('.ts-line') ?? anchor.line)?.clientWidth ?? 0;
}

// An edit confined to the original inline ink must not change paragraph
// spacing. In particular MathLive's hidden summation has stacked limits,
// while the printed inline form has shorter, side-by-side limits.
function fitsInline(anchor: EquationAnchor | null, field: HTMLElement | null) {
  if (!anchor?.printed || anchor.cell || anchor.printed.closest('[data-we-display]')) return false;
  const ink = field?.parentElement?.querySelector('.we-ink');
  if (!ink || !field?.hasAttribute('data-document-ink')) return false;
  const height = ink.getBoundingClientRect().height;
  return height > 0 && Math.abs(height - anchor.printed.getBoundingClientRect().height) < 0.5;
}

// Use the same row spacing and cell clearance for the live preview and
// the written Office Math. MathLive's own height can be smaller for matrices.
function documentLine(math: string, size: number, omml: string, cellWidth: number) {
  const sample = equationInk(math);
  let line = sample ? equationLineHeight(sample, size, null) : 0;
  if (cellWidth > 0) {
    const item = new DOMParser().parseFromString(omml, 'application/xml').documentElement;
    const height = measureCellMath(item, cellWidth - 2, size);
    if (height) line = Math.max(line, Math.ceil((height + 9) * 15));
  }
  return line;
}

// Keep the editing model for keyboard, pointer and IME interaction. Paint
// the same MathML as the finished page whenever every argument is complete.
function previewInk(
  field: MathfieldElement,
  markup: string,
  scale: number,
  pixels: number,
  centered: boolean,
  display: boolean,
  cellWidth: number,
  cellRoom: number,
  source: string,
) {
  const host = field.parentElement;
  const root = field.shadowRoot;
  const ink = equationInk(markup);
  if (!host || !root || !ink) return;
  ink.setAttribute('aria-hidden', 'true');
  ink.classList.add('we-ink');
  ink.toggleAttribute('data-we-display', display);
  ink.style.fontSize = pixels / scale + 'px';
  ink.style.transform = 'scale(' + scale + ')';
  host.prepend(ink);
  if (cellWidth > 0 && ink.getBoundingClientRect().width > (cellWidth - 2) * scale) {
    measureCellSource(officeArguments(source), cellWidth - 2, (pixels / scale) * 0.75, ink);
  }
  const wrapped = ink.hasAttribute('data-cell-wrapped');
  if (wrapped) {
    host.setAttribute('data-wrap', '');
    // The grip and dropdown use a few pixels on each side of the cell.
    const room = Math.max(0, Math.min(cellWidth * scale, cellRoom - 26));
    const width = ink.getBoundingClientRect().width;
    if (room > 0 && width > room) ink.style.transform = 'scale(' + (scale * room) / width + ')';
  }
  let composing = false;
  const align = () => {
    const box = host.getBoundingClientRect();
    const hit = root.querySelector('.ML__content > .ML__latex')?.getBoundingClientRect();
    const paper = ink.getBoundingClientRect();
    // Let MathLive own horizontal scrolling for overlong expressions.
    const show =
      !composing &&
      !!hit &&
      !!hit.width &&
      !!paper.width &&
      paper.height <= box.height &&
      paper.width + 3 <= box.width &&
      (wrapped || (hit.left >= box.left && hit.right <= box.right + 1));
    ink.style.visibility = show ? 'visible' : 'hidden';
    field.toggleAttribute('data-document-ink', show);
    if (show) {
      ink.style.top = (box.height - paper.height) / 2 + 'px';
      ink.style.left =
        (centered
          ? (box.width - paper.width - (wrapped || host.closest('[data-narrow="true"]') ? 0 : 3)) /
            2
          : hit.left - box.left) + 'px';
    }
  };
  function composition(event: Event) {
    composing = event.type === 'compositionstart';
    align();
  }
  field.addEventListener('compositionstart', composition, true);
  field.addEventListener('compositionend', composition, true);
  const rect = ink.getBoundingClientRect();
  host.style.minWidth = rect.width + 5 + 'px';
  if (wrapped) host.style.width = rect.width + 5 + 'px';
  // A compact inline operator may have much taller hidden display limits.
  // Keep those limits out of the frame's line measurement.
  const compact = !display && !!ink.querySelector('munderover,mover,munder');
  if (compact || wrapped) field.style.height = Math.ceil(rect.height) + 2 + 'px';
  host.style.minHeight = Math.ceil(rect.height) + 2 + 'px';
  align();
  const resize = new ResizeObserver(align);
  resize.observe(field);
  root.addEventListener('scroll', align, true);
  return () => {
    resize.disconnect();
    root.removeEventListener('scroll', align, true);
    field.removeEventListener('compositionstart', composition, true);
    field.removeEventListener('compositionend', composition, true);
    field.removeAttribute('data-document-ink');
    if (compact || wrapped) field.style.removeProperty('height');
    if (wrapped) {
      host.removeAttribute('data-wrap');
      host.style.removeProperty('width');
    }
    host.style.removeProperty('min-width');
    host.style.removeProperty('min-height');
    ink.remove();
  };
}

// Locked fill-in questions store a scalar answer. Keep the same MathLive
// controls and validation without giving the field write access to the DOCX.
type EquationDestination =
  | {
      remove: (extra?: EquationExtension) => Promise<SelectionTarget>;
      insert: (rows: EquationRow[], extra?: EquationExtension) => Promise<SelectionTarget>;
    }
  | { writeSource: (source: string) => void };

function insertTemplate(node: MathfieldElement, tex: string, focus: boolean, cell = false) {
  node.insert(templateLatex(tex, 'visual'), {
    format: 'latex',
    mode: 'math',
    selectionMode: !cell && matrixStart.test(tex) ? 'after' : 'placeholder',
    focus,
  });
}

export default function WordEquation({
  canvas,
  protectedBlocks,
  anchor,
  initialSource = '',
  initialAction,
  initialPixels,
  initialFormat = {},
  originalXml,
  scale,
  close,
  commit,
  notice,
  ...destination
}: {
  notice: (message: string) => void;
  canvas: HTMLElement;
  protectedBlocks?: ReadonlySet<string>;
  anchor: EquationAnchor | null;
  initialSource?: string;
  initialAction?: BlankEquationStart;
  initialPixels: number;
  initialFormat?: EquationFormat;
  originalXml?: string;
  scale: number;
  close: (edge?: EquationExit, point?: EquationAnchor, written?: SelectionTarget) => void;
  commit: RefObject<((select?: boolean) => Promise<boolean>) | null>;
} & EquationDestination) {
  const host = useRef<HTMLDivElement>(null);
  const typingScript = useRef(false);
  const firstClick = useRef(anchor?.click);
  const navigation = useMemo(createEquationNavigation, []);
  const verticalOrigin = useRef<MathfieldElement['selection'] | null>(null);
  const extension = useRef<ReturnType<typeof mixedSelection> | null>(null);
  const entry = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<EquationMode>('edit');
  const selected = mode !== 'edit';
  const field = useRef<MathfieldElement | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const hiddenLimit = useRef<{ value: string; start: number; label: string; latex: string } | null>(
    null,
  );
  const [context, setContext] = useState<EquationMenuTarget | null>(null);
  const [textMode, setTextMode] = useState(false);
  const [raw, setRaw] = useState(initialAction === 'latex');
  const [ready, setReady] = useState(false);
  const [source, setSource] = useState(initialSource);
  const [original, setOriginal] = useState(initialSource);
  const run = anchor?.printed?.closest<HTMLElement>('.sd-math');
  const fitted = run?.style.getPropertyValue('--we-fit-size') && Number(run.dataset.wePoints);
  const documentPixels = fitted ? equationPixels(fitted) : initialPixels;
  const { size, family: initialFamily } = equationDefaults(initialFormat, documentPixels);
  const [family, setFamily] = useState(initialFamily);
  const font = equationFamily(family);
  const sameSource = source === original || source === initialSource;
  const unchanged = sameSource && family === initialFamily;
  const showOriginal =
    !!anchor?.frame &&
    !raw &&
    unchanged &&
    !anchor.printed?.hasAttribute('data-cell-wrapped') &&
    (!anchor.cell ||
      (!!anchor.printed?.closest('[data-we-display]') &&
        anchor.frame.width + 32 < anchor.cell.getBoundingClientRect().width &&
        anchor.frame.height >= 18));
  // The printed formula may have been fitted to the paragraph's line budget.
  // Keep its hit area and insertion line at that scale until editing changes it.
  const fontSize =
    (showOriginal ? initialPixels : initialFormat.size ? equationPixels(size) : documentPixels) *
    scale;
  const [busy, setBusy] = useState(false);
  const composing = useRef(false);
  const finishing = useRef(false);
  const hasSlots = /□|\\placeholder\b/.test(source);
  const preview = useMemo(() => renderRows(source), [source]);
  const separation = anchor?.fractionSeparation;
  useEffect(() => {
    const container = host.current!;
    let cancelled = false;
    async function mount() {
      // During hot reload the element may already be registered by a previous module.
      if (!customElements.get('math-field')) await import('mathlive');
      if (cancelled) return;
      const MathField = customElements.get('math-field') as typeof MathfieldElement;
      if (!MathField) throw new Error('MathLive failed to register');
      // KaTeX's local font faces are already loaded by the app.
      MathField.fontsDirectory = null;
      MathField.soundsDirectory = null;
      const node = new MathField();
      node.setAttribute('aria-label', '公式输入');
      node.mathVirtualKeyboardPolicy = 'manual';
      node.defaultMode = 'math';
      // A digit does not finish an exponent. Space or Right exits the script.
      node.smartSuperscript = false;
      // Keep true, independently editable space atoms in every math slot.
      node.mathModeSpace = '\\space';
      node.placeholderSymbol = '⬚';
      node.environmentPopoverPolicy = 'off';
      node.popoverPolicy = 'off';
      node.addEventListener(
        'paste',
        (event) => {
          if (!event.clipboardData || composing.current) return;
          const latex = clipboardEquation(event.clipboardData);
          if (!latex) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          node.insert(latex, { format: 'latex', selectionMode: 'after' });
          setSource(node.value);
        },
        true,
      );
      node.addEventListener(
        'copy',
        (event) => {
          if (!event.clipboardData || node.selectionIsCollapsed) return;
          const source = node.getValue(node.selection, 'latex');
          const output = equation(source);
          if (!output) return;
          // Retain MathLive's native structured formats, add portable MathML.
          event.clipboardData.setData('text/html', output.math);
          event.clipboardData.setData('application/mathml+xml', output.math);
        },
        true,
      );
      // MathLive deletes the selected atoms as soon as composition starts.
      // Save the range before its shadow input receives the event, and
      // restore it only if the IME ends without committing any characters.
      let composition: { value: string; selection: MathfieldElement['selection'] } | undefined;
      node.addEventListener(
        'compositionstart',
        () => {
          composing.current = true;
          composition = { value: node.value, selection: node.selection };
        },
        true,
      );
      node.addEventListener(
        'compositionend',
        (event) => {
          const saved = composition;
          composition = undefined;
          queueMicrotask(() => {
            if (!node.isConnected || field.current !== node || composition) return;
            composing.current = false;
            if (saved && !event.data) {
              if (node.value !== saved.value)
                node.setValue(saved.value, { format: 'latex', silenceNotifications: true });
              node.selection = saved.selection;
            }
            setSource(node.value);
          });
        },
        true,
      );
      node.addEventListener('mode-change', () => setTextMode(node.mode === 'text'));
      node.placeholder =
        anchor?.blank || (anchor?.cell && anchor.cell.getBoundingClientRect().width < 158)
          ? '\\text{公式}'
          : '\\text{在此处键入公式}';
      container.replaceChildren(node);
      // UnicodeMath owns pending commands. A physical-key fallback must
      // never enter MathLive's separate, unpainted LaTeX input group.
      node.keybindings = node.keybindings.filter(
        ({ command }) =>
          !(Array.isArray(command) && command[0] === 'switchMode' && command[1] === 'latex'),
      );
      if (!node.isSelectionEditable) throw new Error('MathLive failed to mount');
      if (initialSource) {
        node.setValue(initialSource, {
          format: 'latex',
          selectionMode: anchor?.edge === 'start' ? 'before' : 'after',
        });
        setOriginal(node.value);
        if (initialAction !== 'latex') setSource(node.value);
      }
      if (initialAction === 'text') node.mode = 'text';
      if (typeof initialAction === 'object') {
        insertTemplate(node, initialAction.template, false);
        setSource(node.value);
      }
      styleMathField(node, separation);
      field.current = node;
      node.addEventListener('input', () => {
        setContext((current) => (current?.value === node.value ? current : null));
        setSource(node.value);
      });
      setReady(true);
    }
    void mount().catch((reason) => {
      if (cancelled) return;
      console.warn('Word equation input failed to initialize', reason);
      container.replaceChildren();
      setMode('edit');
      setRaw(true);
    });
    return () => {
      cancelled = true;
      field.current = null;
      container.replaceChildren();
    };
  }, [anchor?.edge, anchor?.cell, anchor?.blank, canvas, initialSource, initialAction, separation]);

  useLayoutEffect(() => {
    field.current?.toggleAttribute('data-custom-font', !!font);
  }, [font, ready]);

  useLayoutEffect(() => {
    const node = field.current;
    if (!ready || !node || raw || selected || context || busy) return;
    return observeEquationCaret(node, anchor?.printed, syncEquationUndo);
  }, [anchor, ready, raw, selected, context, busy]);

  const centerNew = !originalXml && centerNewEquation(anchor?.paragraph);
  const markup = preview?.length === 1 ? preview[0].math : undefined;
  useLayoutEffect(() => {
    const node = field.current;
    if (!ready || !node || raw || showOriginal || hasSlots || textMode || !markup || font) return;
    return previewInk(
      node,
      markup,
      scale,
      fontSize,
      displayCellWidth(anchor, originalXml) !== undefined || centerNew,
      !!anchor?.printed?.closest('[data-we-display]') ||
        (!originalXml && !paragraphContent(anchor?.paragraph)),
      displayCellWidth(anchor, originalXml) ?? 0,
      anchor?.cell?.getBoundingClientRect().width ?? 0,
      source,
    );
  }, [
    ready,
    raw,
    showOriginal,
    hasSlots,
    textMode,
    markup,
    source,
    centerNew,
    font,
    scale,
    fontSize,
    anchor,
    originalXml,
  ]);

  // Word and MathLive space operators differently. Match the invisible
  // hit area to the painted run before mapping the first pointer position.
  useLayoutEffect(() => {
    const node = field.current;
    const width = anchor?.inkWidth;
    if (!ready || !showOriginal || !node || !width) return;
    const ink = node.shadowRoot?.querySelector('.ML__content > .ML__latex');
    const natural = ink?.getBoundingClientRect().width;
    const box = anchor?.frame;
    // Subtract the border and padding of the printed equation frame.
    if (box && node.offsetHeight > box.height - 4) {
      node.style.setProperty('--word-hit-y', String((box.height - 4) / node.offsetHeight));
      node.style.setProperty('--word-hit-height', box.height - 4 + 'px');
    }
    if (!natural) return;
    node.style.setProperty('--word-hit-scale', String(width / natural));
    return () => {
      node.style.removeProperty('--word-hit-scale');
      node.style.removeProperty('--word-hit-height');
      node.style.removeProperty('--word-hit-y');
    };
  }, [ready, showOriginal, anchor, fontSize]);

  useEffect(() => {
    if (selected || raw) firstClick.current = undefined;
    if (selected) {
      const target = mode === 'options' ? '.we-options button' : '.we-grip';
      entry.current?.querySelector<HTMLButtonElement>(target)?.focus({ preventScroll: true });
    } else if (ready && !raw && field.current) {
      const node = field.current;
      // MathLive focuses a hidden input without a preventScroll option.
      // In the reader let observeWrittenFlow reveal the visible frame instead.
      const reader = canvas.closest<HTMLElement>('.wl-scroll');
      const top = reader?.scrollTop;
      node.focus();
      if (reader && top !== undefined && top !== reader.scrollTop) reader.scrollTop = top;
      // The first click hit the painted Word run, before MathLive existed.
      // Map it once, after layout. Subsequent clicks belong to MathLive.
      const click = firstClick.current;
      if (!click) return;
      const id = requestAnimationFrame(() => {
        firstClick.current = undefined;
        // MathLive can defer focus until after the first animation frame.
        if (!node.isConnected || field.current !== node) return;
        // The answer frame reserves room for the grip after the first click.
        // Keep the click on the same glyph, including for the context menu.
        let point = click;
        if (
          showOriginal &&
          anchor?.frame &&
          !anchor.cell &&
          entry.current &&
          canvas.hasAttribute('data-answer-box')
        ) {
          const box = entry.current.getBoundingClientRect();
          const parent = canvas.getBoundingClientRect();
          point = {
            x: click.x + box.left - parent.left - anchor.frame.left,
            y: click.y + box.top - parent.top - anchor.frame.top,
          };
        }
        // A caret can scroll the hidden field before its bounds settle.
        if (anchor?.context && openContext(node, point.x, point.y, anchor.printed)) return;
        const offset =
          printedOffset(node, anchor?.printed, point.x, point.y) ??
          node.getOffsetFromPoint(point.x, point.y);
        if (offset >= 0 && offset <= node.lastOffset) {
          node.position = offset;
          syncEquationUndo(node);
        }
        if (anchor?.context)
          requestAnimationFrame(() => {
            if (node.isConnected && field.current === node)
              openContext(node, point.x, point.y, anchor.printed);
          });
      });
      return () => cancelAnimationFrame(id);
    }
  }, [ready, raw, mode, selected, anchor, canvas, showOriginal]);

  useEffect(() => {
    if (!context) return;
    function resized() {
      setContext(null);
    }
    window.addEventListener('resize', resized);
    function dismiss(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest('.we-context') &&
        !event.target.matches('.we-surface')
      )
        setContext(null);
    }
    document.addEventListener('pointerdown', dismiss, true);
    return () => {
      window.removeEventListener('resize', resized);
      document.removeEventListener('pointerdown', dismiss, true);
    };
  }, [context]);

  function openContext(node: MathfieldElement, x: number, y: number, printed?: Element | null) {
    const ink = visibleEquationInk(node, printed);
    const hit = equationHit(node, x, y, printedScriptHit(node, ink, x, y));
    const rect = node.closest('.we-entry')?.getBoundingClientRect();
    const parent = node.closest('.we-surface')?.getBoundingClientRect();
    if (!hit || !rect || !parent) return false;
    setMode('edit');
    setMenu(null);
    if (hit.actions[0]?.command) node.position = hit.offset;
    else node.selection = { ranges: [[hit.start, hit.end]] };
    const saved = hiddenLimit.current;
    if (saved && saved.value === node.value && saved.start === hit.start) {
      hit.actions = hit.actions.map((a) =>
        a.label === '添加' + saved.label ? { label: '显示' + saved.label, latex: saved.latex } : a,
      );
    }
    const { left, right, top, bottom } = hit.bounds;
    setContext({
      ...hit,
      highlight: {
        left: Math.max(left, rect.left) - parent.left - 1,
        top: Math.max(top, rect.top) - parent.top - 1,
        width: Math.max(0, Math.min(rect.right, right) - Math.max(rect.left, left) + 2),
        height: Math.max(0, Math.min(rect.bottom, bottom) - Math.max(rect.top, top) + 2),
      },
      before: rect.left - parent.left - 18,
      below: rect.bottom - parent.top + 8,
      above: rect.top - parent.top - 8,
      x: rect.right - parent.left + 24,
      y: y - parent.top - 18,
      value: node.value,
    });
    return true;
  }
  function applyAction(item: MathAction) {
    const node = field.current;
    setContext(null);
    if (!node || !context || context.value !== node.value) return;
    node.focus();

    if (item.command) {
      node.position = context.offset;
      if (!node.executeCommand(item.command)) notice('此处无法更改行列');
    } else if (item.latex !== undefined) {
      node.selection = { ranges: [[context.start, context.end]] };
      if (item.latex === '') node.executeCommand('deleteBackward');
      else
        node.insert(item.latex, {
          mode: 'math',
          format: 'latex',
          selectionMode: 'placeholder',
          focus: true,
        });
    }
    if (item.hide)
      hiddenLimit.current = {
        value: node.value,
        start: context.start,
        label: item.hide,
        latex: context.latex,
      };
    setSource(node.value);
    requestAnimationFrame(() => {
      if (node.isConnected) node.focus();
    });
  }

  function edit(all = false) {
    setMode('edit');
    field.current?.focus();
    if (all) field.current?.select();
  }

  function resumeInput() {
    setMenu(null);
    setMode('edit');
    (raw ? textarea : field).current?.focus();
  }

  useLayoutEffect(() => {
    if (raw) textarea.current?.focus();
  }, [raw]);

  function switchMode() {
    setMenu(null);

    if (!raw) {
      setSource((field.current?.value ?? source).replace(/\\placeholder\{\}/g, '□'));
      setMode('edit');
      setRaw(true);
    } else {
      const node = field.current;
      if (!node) return;
      if (source.trim() && !hasSlots && !preview) return notice('请先检查 LaTeX 语法');
      node.setValue(templateLatex(source, 'visual'), { selectionMode: 'placeholder' });
      setSource(node.value);
      node.mode = 'math';
      setTextMode(false);
      setRaw(false);
    }
  }

  function add(tex: string) {
    setMode('edit');
    setMenu(null);

    if (raw && textarea.current) {
      const input = textarea.current;
      const next = insertSource(source, input.selectionStart, input.selectionEnd, tex);
      setSource(next.source);
      requestAnimationFrame(() => {
        input.focus();
        input.setSelectionRange(next.start, next.end);
      });
    } else if (field.current) {
      insertTemplate(field.current, tex, true, !!anchor?.cell);
      setSource(field.current.value);
    }
  }

  async function finish(
    edge: EquationExit = 'after',
    point?: EquationAnchor,
    built?: string,
    extra?: EquationExtension,
  ) {
    if (finishing.current || composing.current) return false;
    setMode('edit');
    setMenu(null);
    // MathLive can deliver input after the next keydown. Commit the live
    // value even when the user immediately leaves with Right or Return.
    // Leaving a blank via Tab, a pointer or the ribbon should build the
    // same fraction as Enter. Preserve explicit linear TeX and deletions.
    if (anchor?.blank && !raw && field.current && built === undefined && edge !== 'delete')
      buildFraction(field.current);
    const value = built ?? (raw ? textarea.current : field.current)?.value ?? source;
    const originalValue = value === original || value === initialSource;
    const pending = !!built || value !== source;
    if (pending && !extra && edge !== 'delete') setSource(value);
    if ('writeSource' in destination && !value.trim()) {
      if (initialSource) destination.writeSource('');
      close(edge, point);
      return true;
    }
    if (
      !value.trim() &&
      'remove' in destination &&
      (originalXml || extra) &&
      (!raw || edge === 'delete')
    ) {
      finishing.current = true;
      setBusy(true);
      try {
        const caret = await destination.remove(extra);
        close(edge, point, caret);
        return true;
      } catch {
        finishing.current = false;
        setBusy(false);
        notice('未能删除公式，原式已保留。');
        return false;
      }
    }
    if (!value.trim() || (!extra && originalXml && originalValue && family === initialFamily)) {
      close(edge, point);
      return true;
    }
    if ('writeSource' in destination && /□|\\placeholder\b/.test(value)) {
      notice('请填完公式中的空位。');
      (raw ? textarea : field).current?.focus();
      return false;
    }
    const outputs = pending ? renderRows(value) : preview;
    if (!outputs) {
      if (hasSlots && matrixStart.test(value)) notice('矩阵内容为空，未写入文档。');
      else if (!hasSlots)
        notice(
          value.length > 1000 ? '公式过长，请控制在 1000 字以内' : '公式格式无效，内容已保留。',
        );
      (raw ? textarea : field).current?.focus();
      return false;
    }
    if ('writeSource' in destination) {
      finishing.current = true;
      destination.writeSource(originalValue && initialSource ? initialSource : value);
      close(edge, point);
      return true;
    }
    finishing.current = true;
    setBusy(true);
    let written: SelectionTarget;
    try {
      const preserve = originalValue && originalXml;
      const format = equationFormatChange(
        initialFormat,
        documentPixels,
        { family, size },
        !!preserve,
      );
      const room = Number(entry.current?.dataset.lineRoom);
      const cellWidth = displayCellWidth(anchor, originalXml);
      const rows = outputs.map((item) => {
        let output = item;
        // A long new expression can use an editable Office equation array.
        // Never rewrite an imported formula just because zoom changed.
        if (cellWidth === undefined && !preserve && item.math && room > 0) {
          const sample = new DOMParser()
            .parseFromString(item.math, 'text/html')
            .querySelector('math');
          if (sample) {
            sample.removeAttribute('display');
            sample.style.cssText =
              'position:fixed;visibility:hidden;left:0;top:0;font-family:"Cambria Math",math;font-size:' +
              size +
              'pt';
            document.body.append(sample);
            const width = sample.getBoundingClientRect().width;
            sample.remove();
            const wrapped = wrapEquation(item.source, Math.ceil(width / room));
            if (wrapped !== item.source) output = renderRows(wrapped)?.[0] ?? item;
          }
        }
        if (!output.omml) return { omml: '', source: '' };
        const xml = output.source.includes('\\begin{gathered}')
          ? equationArrays(output.omml, output.math)
          : output.omml;
        const omml = formatEquation(preserve || xml, format);
        // At Enter the new fraction may not have painted yet. Measure its
        // MathML synchronously, including the document renderer's matrix gaps.
        let line: number | undefined;
        if (
          (pending || !originalXml || !originalValue) &&
          (pending || outputs.length !== 1 || output !== item || !fitsInline(anchor, field.current))
        ) {
          line = equationLineHeight(null, size, outputs.length === 1 ? field.current : null);
          if (anchor?.cell || pending || outputs.length > 1 || output.math.includes('<mtable')) {
            line = Math.max(
              line,
              documentLine(
                output.math,
                size,
                omml,
                cellWidth === undefined ? 0 : cellWidth || room,
              ),
            );
          }
        }
        return { omml, source: output.source, line };
      });
      written = await destination.insert(rows, extra);
    } catch {
      finishing.current = false;
      setBusy(false);
      notice('公式未写入，内容已保留。请重试或复制公式。');
      requestAnimationFrame(() => (raw ? textarea : field).current?.focus());
      return false;
    }
    close(edge, point, written);
    return true;
  }
  useImperativeHandle(commit, () => (select) => finish(select ? 'select' : 'after'));

  function keyDown(event: KeyboardEvent) {
    if (event.target instanceof Element && event.target.tagName === 'SELECT') return;
    const commandStart =
      !raw &&
      !busy &&
      !context &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.target === field.current &&
      field.current?.mode === 'math' &&
      wordBackslash(event.key, event.code);
    if (
      composing.current ||
      event.nativeEvent.isComposing ||
      (event.nativeEvent.keyCode === 229 && !commandStart) ||
      event.key === 'Process'
    )
      return;
    // Space builds a linear power only during uninterrupted input.
    // Navigating back into a built script turns Space into ordinary ink.
    const freshScript = typingScript.current;
    if (
      event.key !== 'Shift' &&
      (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey)
    )
      typingScript.current = false;
    if (event.key === 'F2' && ready && !raw && !busy) {
      event.preventDefault();
      event.stopPropagation();
      setMenu(null);
      setMode(selected ? 'edit' : 'selected');
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (context) {
        setContext(null);
        requestAnimationFrame(() => field.current?.focus());
        return;
      }
      if (mode === 'options') setMode('selected');
      else if (menu !== null) {
        setMenu(null);
        (raw ? textarea : field).current?.focus();
      }
      // Escape dismisses transient UI. Discarding an equation requires
      // the explicit Cancel command, even with a live selection.
      return;
    }
    if (
      selected &&
      event.key === 'Enter' &&
      event.target === entry.current?.querySelector('.we-grip')
    ) {
      event.preventDefault();
      edit();
      return;
    }
    const input = raw ? textarea.current : field.current;
    if (
      anchor?.cell &&
      input &&
      !busy &&
      !context &&
      !event.nativeEvent.isComposing &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (event.target === input || event.target === entry.current?.querySelector('.we-grip'))
    ) {
      const vertical =
        !(input instanceof HTMLTextAreaElement) &&
        input.selectionIsCollapsed &&
        !input.getElementInfo(input.position)?.depth &&
        !input.value.startsWith('\\displaylines');
      if (
        !(input instanceof HTMLTextAreaElement) &&
        (vertical || event.shiftKey) &&
        (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
        moveWrappedLine(input, event.key === 'ArrowUp', event.shiftKey)
      ) {
        event.preventDefault();
        event.stopPropagation();
        syncEquationUndo(input);
        return;
      }
      // Office export turns an empty argument into {}. Tab must still visit
      // that slot (e.g. the denominator) before it can leave the cell.
      const incomplete = /□|\\placeholder\b/.test(input.value);
      const exit = cellExit(event.key, event.shiftKey, incomplete, vertical);
      if (exit) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void finish(exit);
        return;
      }
    }
    if (
      mode === 'selected' &&
      input &&
      !busy &&
      !raw &&
      event.target === entry.current?.querySelector('.we-grip')
    ) {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void finish('delete', undefined, '');
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        edit();
        if (field.current)
          field.current.position = event.key === 'ArrowLeft' ? 0 : field.current.lastOffset;
        return;
      }
    }
    if (!input || event.target !== input) return;
    if (anchor?.blank && !context && !busy && !event.metaKey && !event.ctrlKey && !event.altKey) {
      // A blank is a single answer. Enter inside a superscript must not
      // create a second row there. Tab still visits unfilled template slots.
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void finish();
        return;
      }
      if (event.key === 'Tab' && !/□|\\placeholder\b/.test(input.value)) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void finish(event.shiftKey ? 'previousCell' : 'nextCell');
        return;
      }
    }
    if (!(input instanceof HTMLTextAreaElement) && input.mode === 'math' && !busy && !context) {
      const bridge = extension.current;
      const { key, shiftKey, altKey, ctrlKey, metaKey } = event;
      const left = key === 'ArrowLeft' || key === 'Home';
      const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
      const line = key === 'Home' || key === 'End' || (horizontal && metaKey);
      if (
        bridge &&
        shiftKey &&
        !altKey &&
        !ctrlKey &&
        !metaKey &&
        (key === 'ArrowUp' || key === 'ArrowDown') &&
        input.value &&
        !input.getElementInfo(input.position)?.depth &&
        !input.value.startsWith('\\displaylines')
      ) {
        const up = key === 'ArrowUp';
        const original =
          bridge.value?.lines && verticalOrigin.current ? verticalOrigin.current : input.selection;
        const pos = original.ranges[0][original.direction === 'backward' ? 1 : 0];
        const caret = entry.current?.querySelector('.we-insertion')?.getBoundingClientRect();
        const x =
          input.getElementInfo(pos)?.bounds?.right ??
          caret?.left ??
          input.getBoundingClientRect().left;
        // The draft adds room for its grip, unlike the printed line.
        const printedX =
          anchor && !anchor.frame
            ? canvas.getBoundingClientRect().left + anchor.x
            : input.getBoundingClientRect().left;
        if (bridge.vertical(up, x - input.getBoundingClientRect().left + printedX)) {
          event.preventDefault();
          event.stopPropagation();
          navigation.reset();
          verticalOrigin.current = original;
          input.selection = bridge.value?.lines
            ? {
                ranges: [bridge.value.left ? [0, pos] : [pos, input.lastOffset]],
                direction: bridge.value.left ? 'backward' : 'forward',
              }
            : original;
          return;
        }
        if (bridge.value?.lines) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (
          anchor?.cell &&
          input.selectionIsCollapsed &&
          (anchor.cell.querySelectorAll('.ts-line').length === 1 ||
            (anchor.cell.parentElement?.classList.contains('ts-table-nested') &&
              (anchor.paragraph ?? anchor.printed?.closest('.ts-para'))?.querySelectorAll(
                '.ts-line',
              ).length === 1))
        ) {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) void finish(up ? 'selectCellUp' : 'selectCellDown');
          return;
        }
      }
      if (bridge && shiftKey && !altKey && !ctrlKey && (horizontal || line) && input.value) {
        const [a, b] = input.selection.ranges[0];
        const edge = left ? 0 : input.lastOffset;
        const pos = input.position;
        if (line && !input.getElementInfo(pos)?.depth && pos !== edge) {
          const origin = input.selection.direction === 'backward' ? b : a;
          input.selection = {
            ranges: [[Math.min(origin, edge), Math.max(origin, edge)]],
            direction: left ? 'backward' : 'forward',
          };
        }
        if (bridge.value || (!input.selectionIsCollapsed && input.position === edge)) {
          bridge.move(left, line);
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
      const extra = bridge?.value;
      if (extra && !['Shift', 'Escape', 'Control', 'Alt', 'Meta'].includes(key)) {
        const erase = key === 'Backspace' || key === 'Delete';
        if ((erase || /^[a-zA-Z0-9+=.,-]$/.test(key)) && !metaKey && !ctrlKey && !altKey) {
          event.preventDefault();
          event.stopPropagation();
          const [a, b] = input.selection.ranges[0];
          const replacement = erase ? '' : key;
          if (extra.lines && input.selectionIsCollapsed) {
            void finish(
              extra.left ? 'before' : 'after',
              undefined,
              extra.left ? replacement + input.value : input.value + replacement,
              extra,
            );
            return;
          }
          const value = extra.left
            ? replacement + input.getValue(b, input.lastOffset, 'latex')
            : input.getValue(0, a, 'latex') + replacement;
          void finish(extra.left ? 'before' : 'after', undefined, value, extra);
          return;
        }
        bridge.clear();
      }
    }
    // Handle an empty field before the row-edge guard consumes both keys.
    // In LaTeX mode a selection is source text and can still be edited.
    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      !event.metaKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !context &&
      (input instanceof HTMLTextAreaElement ? !input.value.trim() : deletesWholeEquation(input))
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!busy && !event.repeat) void finish('delete', undefined, '');
      return;
    }
    if (!(input instanceof HTMLTextAreaElement) && input.mode === 'math' && !context && !busy) {
      const { key, shiftKey, altKey, ctrlKey, metaKey } = event;
      const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
      const left = key === 'Home' || key === 'ArrowLeft' || key === 'Backspace';
      const word = horizontal && (altKey || ctrlKey) && !metaKey;
      const line =
        (horizontal && metaKey) || ((key === 'Home' || key === 'End') && !ctrlKey && !metaKey);
      const atEdge = input.position === (left ? 0 : input.lastOffset);
      const erase =
        (key === 'Backspace' || key === 'Delete') && input.selectionIsCollapsed && !shiftKey;
      const extend = horizontal && shiftKey && input.selectionIsCollapsed;
      if (line || word) {
        navigation.reset();
        if (equationJump(input, left, shiftKey, word)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (line) {
          event.preventDefault();
          event.stopPropagation();
          void finish(
            shiftKey
              ? left
                ? 'selectLineLeft'
                : 'selectLineRight'
              : left
                ? 'lineLeft'
                : 'lineRight',
          );
          return;
        }
      }
      if (atEdge && (erase || extend) && !altKey && !ctrlKey && !metaKey && input.value.trim()) {
        event.preventDefault();
        event.stopPropagation();
        if (erase && anchor?.cell && anchor.printed?.closest('[data-we-display]')) return;
        if (!event.repeat)
          void finish(
            erase ? (left ? 'eraseLeft' : 'eraseRight') : left ? 'extendLeft' : 'extendRight',
          );
        return;
      }
    }
    const command = wordShortcut(event.nativeEvent, 'equation')?.[0];
    if (command) {
      event.preventDefault();
      event.stopPropagation();
      if (busy || event.repeat || (!ready && !raw)) return;
      if (command === 'formula') void finish();
      else if (command === 'professional' && !raw && field.current && buildFraction(field.current))
        setSource(field.current.value);
      else if ((command === 'linear' && !raw) || (command === 'professional' && raw)) switchMode();
      return;
    }
    if (
      !(input instanceof HTMLTextAreaElement) &&
      input.mode === 'math' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !context &&
      !busy
    ) {
      const key = commandStart ? '\\' : event.key;
      if (key === '^' || key === '_') typingScript.current = true;
      if ((key === 'Backspace' || key === 'Delete') && protectRowEdge(input, key === 'Backspace')) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (navigation.handle(input, key, event.shiftKey)) {
        if (key.startsWith('Arrow')) syncEquationUndo(input);
        event.preventDefault();
        event.stopPropagation();
        if (key === 'Backspace' || key === 'Delete' || key.length === 1) setSource(input.value);
        return;
      }
      if (mathCommandKey(input, key, wordMathSymbols)) {
        event.preventDefault();
        event.stopPropagation();
        setSource(input.value);
        return;
      }
      if (key === '/') {
        event.preventDefault();
        event.stopPropagation();
        input.insert('/', { format: 'latex', mode: 'math', selectionMode: 'after' });
        setSource(input.value);
        return;
      }
      if (key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        const result = equationReturn(input, event.shiftKey);
        setSource(input.value);
        if (result !== 'stay')
          void finish('paragraph', undefined, result === 'built' ? input.value : undefined);
        return;
      }
      if (
        key === 'Tab' &&
        (matrixStart.test(equationParent(input) ?? '') ||
          matrixStart.test(input.getElementInfo(input.position)?.latex ?? ''))
      ) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (key === ' ' && (finishScript(input, freshScript) || buildRoot(input))) {
        syncEquationUndo(input);
        event.preventDefault();
        event.stopPropagation();
        setSource(input.value);
        return;
      }
      if ([' ', '+', '-', '=', '<', '>', ',', ';'].includes(key) && buildFraction(input)) {
        event.preventDefault();
        event.stopPropagation();
        if (key !== ' ') input.insert(key, { format: 'latex', selectionMode: 'after' });
        setSource(input.value);
        return;
      }
      if (key.length === 1) syncEquationUndo(input, key);
    }
    if (event.shiftKey) return;
    // Keep arrow navigation inside fractions, matrices and text selections.
    const left = event.key === 'ArrowLeft';
    const boundary =
      !context &&
      (left || event.key === 'ArrowRight') &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (input instanceof HTMLTextAreaElement
        ? input.selectionStart === input.selectionEnd &&
          input.selectionStart === (left ? 0 : input.value.length)
        : input.selectionIsCollapsed && input.position === (left ? 0 : input.lastOffset));
    if (event.key === 'Enter' || boundary) {
      event.preventDefault();
      event.stopPropagation();
      void finish(event.key === 'Enter' ? 'paragraph' : left ? 'before' : 'after');
    }
  }
  const emptyDraft = !raw && !source;
  const structure =
    preview?.length === 1 && preview[0].math.includes('<mtable') ? preview[0] : null;
  useLayoutEffect(() => {
    if (!anchor || !entry.current) return;
    if (anchor.blank) return positionBlankEquation(canvas, entry.current, anchor.blank);
    if (raw && !anchor.cell) return;
    const minimum =
      structure && !raw && !showOriginal
        ? documentLine(
            structure.math,
            size,
            structure.omml,
            displayCellWidth(anchor, originalXml) ?? 0,
          )
        : 0;
    const layout = previewEquation(
      canvas,
      entry.current,
      anchor,
      showOriginal,
      scale,
      () =>
        fitsInline(anchor, field.current)
          ? 0
          : Math.max(minimum, equationLineHeight(null, size, field.current)),
      protectedBlocks,
    );
    if (!layout) return;
    extension.current = layout.selection;
    return () => {
      layout.dispose();
      extension.current = null;
    };
  }, [
    anchor,
    canvas,
    raw,
    scale,
    showOriginal,
    size,
    protectedBlocks,
    originalXml,
    structure,
    emptyDraft,
  ]);

  const frame = !raw ? anchor?.frame : undefined;
  const inline = !raw && !!anchor;
  const left = Math.max(
    12,
    Math.min(canvas.clientWidth - 105, frame?.left ?? (anchor?.x ?? 0) - 7),
  );
  const top = Math.max(0, Math.min(canvas.clientHeight - 88, frame?.top ?? (anchor?.y ?? 0) - 8));
  // Centering and wrapping can move the frame away from the insertion
  // caret. Anchor the menu to the painted arrow in either editor.
  useLayoutEffect(() => {
    if (mode !== 'options') return;
    const panel = entry.current?.querySelector<HTMLElement>('.we-options');
    const arrow = entry.current?.querySelector<HTMLElement>('.we-arrow');
    if (!panel || !arrow) return;
    const reader = canvas.closest('.wl-scroll');
    const place = () => {
      const viewport = canvas.getBoundingClientRect();
      const clip = reader?.getBoundingClientRect();
      const anchor = arrow.getBoundingClientRect();
      const { x, above } = equationOptionsPosition(
        {
          left: viewport.left,
          right: viewport.right,
          top: Math.max(viewport.top, clip?.top ?? viewport.top),
          bottom: Math.min(viewport.bottom, clip?.bottom ?? viewport.bottom),
        },
        anchor,
        panel.getBoundingClientRect(),
      );
      // The arrow starts at 100% of the entry's inner width.
      panel.style.left = `calc(100% + ${x - anchor.left}px)`;
      panel.dataset.above = String(above);
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(canvas);
    resize.observe(arrow);
    reader?.addEventListener('scroll', place);
    return () => {
      resize.disconnect();
      reader?.removeEventListener('scroll', place);
    };
  }, [mode, canvas]);
  return (
    <div
      className="we-ribbon we-mode"
      onPointerDownCapture={() => {
        typingScript.current = false;
        navigation.reset();
        extension.current?.clear();
      }}
      onKeyDownCapture={keyDown}
    >
      <div className="we-strip-slot" inert={busy || (!ready && !raw)}>
        <Tools
          add={add}
          menu={menu}
          setMenu={setMenu}
          controls={
            <EquationModes
              ready={ready}
              raw={raw}
              textMode={textMode}
              math={() => {
                if (raw) switchMode();
                else {
                  edit();
                  if (field.current) field.current.mode = 'math';
                }
              }}
              latex={() => !raw && switchMode()}
              text={() => {
                const node = field.current;
                if (node) {
                  edit();
                  node.mode = node.mode === 'text' ? 'math' : 'text';
                  setTextMode(node.mode === 'text');
                }
              }}
            />
          }
          convert={
            <div className="we-conversion">
              <h4>当前公式</h4>
              <button
                type="button"
                disabled={!ready}
                onClick={() => (raw ? switchMode() : resumeInput())}
              >
                专业型{!raw && <Check />}
              </button>
              <button type="button" onClick={() => (raw ? resumeInput() : switchMode())}>
                线性（LaTeX）{raw && <Check />}
              </button>
              <h4>公式字体</h4>
              <div className="wr-font" role="group" aria-label="整条公式格式">
                <WordFontSelect
                  math
                  id="font-family"
                  title="公式字体"
                  value={family}
                  disabled={busy}
                  onChange={(value) => {
                    setFamily(value);
                    resumeInput();
                  }}
                />
              </div>

              <button type="button" onClick={() => void finish()}>
                完成公式
              </button>
              <button type="button" onClick={() => close()}>
                取消公式
              </button>
            </div>
          }
        />
      </div>
      {createPortal(
        <div
          className="we-surface"
          data-compact={emptyDraft}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) event.preventDefault();
          }}
          onClick={(event) => {
            // Focus can also move to the symbol gallery or LaTeX input. Only a
            // click on the document behind the field should commit the draft.
            if (event.target === event.currentTarget) {
              if (context) {
                setContext(null);
                edit();
                return;
              }
              void finish(undefined, {
                x: event.clientX,
                y: event.clientY,
                destination: anchor?.cell
                  ? cellClickAnchor(canvas, event.clientX, event.clientY)
                  : undefined,
              });
            }
          }}
        >
          <div
            ref={entry}
            onCompositionStartCapture={() => {
              composing.current = true;
            }}
            onCompositionEndCapture={() => {
              if (raw) composing.current = false;
            }}
            className="we-entry we-frame"
            data-cell={!!anchor?.cell}
            data-narrow={
              !!anchor?.blank || (!!anchor?.cell && anchor.cell.getBoundingClientRect().width < 120)
            }
            data-inline={inline}
            data-center-new={centerNew}
            data-state={raw ? 'raw' : mode}
            data-show-original={showOriginal}
            data-custom-font={!!font}
            inert={busy}
            style={{
              ...{ '--we-family': font },
              ...(inline
                ? {
                    fontSize,
                    left,
                    top,
                    // MathLive's operator spacing can exceed the painted Word run.
                    // Keep the original left edge and let the last glyph fit.
                    minWidth: frame && `min(${frame.width}px, 100% - ${left + 14}px)`,
                    minHeight: frame?.height ?? 32,
                    width: 'max-content',
                    height: frame && showOriginal ? frame.height : 'auto',
                    maxWidth: `calc(100% - ${left + 14}px)`,
                    // previewEquation scrolls the page with the frame. Its
                    // full height must be measurable near the bottom edge.
                    maxHeight: 'calc(100% - 8px)',
                  }
                : {
                    fontSize,
                    left:
                      'clamp(12px, ' +
                      (anchor ? left + 'px' : '50% - var(--field-width) / 2') +
                      ', 100% - var(--field-width) - 12px)',
                    top: 'clamp(10px, ' + (anchor ? top + 'px' : '15%') + ', 100% - 220px)',
                  }),
            }}
          >
            {!raw && (
              <>
                <EquationControls
                  options={mode === 'options'}
                  onSelect={() => setMode('selected')}
                  onOptions={() => setMode(mode === 'options' ? 'selected' : 'options')}
                />
                {mode === 'options' && (
                  <div className="we-options" role="group" aria-label="公式操作">
                    <button type="button" onClick={() => edit()}>
                      编辑公式
                    </button>
                    <button type="button" onClick={() => edit(true)}>
                      全选公式内容
                    </button>
                    <button type="button" onClick={switchMode}>
                      编辑 LaTeX
                    </button>
                    <button type="button" onClick={() => void finish()}>
                      完成公式
                    </button>
                    <button type="button" onClick={() => close()}>
                      取消公式
                    </button>
                  </div>
                )}
              </>
            )}
            <div
              className="we-content"
              onContextMenuCapture={(e) => {
                const node = field.current;
                if (!node || raw) return;
                if (openContext(node, e.clientX, e.clientY, anchor?.printed)) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              hidden={raw}
              onClick={() => {
                if (selected) edit();
              }}
            >
              <div ref={host} className="we-mathfield" />
            </div>
            {!ready && !raw && !frame && <span role="status">正在加载公式编辑器…</span>}
            {raw && (
              <>
                {preview && (
                  <div
                    className="we-preview"
                    dangerouslySetInnerHTML={{
                      __html: preview.map((row) => row.html).join('<br>'),
                    }}
                  />
                )}
                <textarea
                  ref={textarea}
                  aria-label="LaTeX 公式"
                  value={source}
                  spellCheck={false}
                  rows={2}
                  placeholder="输入 LaTeX 公式"
                  onChange={(e) => {
                    setSource(e.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.key !== 'Tab' ||
                      !hasSlots ||
                      (event.shiftKey && !event.currentTarget.selectionStart)
                    )
                      return;
                    const input = event.currentTarget;
                    const pos = event.shiftKey
                      ? source.lastIndexOf('□', input.selectionStart - 1)
                      : source.indexOf('□', input.selectionEnd);
                    if (pos < 0) return;
                    event.preventDefault();
                    input.setSelectionRange(pos, pos + 1);
                  }}
                />
              </>
            )}
          </div>
          {context && <div aria-hidden="true" className="we-highlight" style={context.highlight} />}
          {context && (
            <WordEquationMenu
              target={context}
              apply={applyAction}
              dismiss={() => {
                setContext(null);
                edit();
              }}
            />
          )}
        </div>,
        canvas,
      )}
    </div>
  );
}
