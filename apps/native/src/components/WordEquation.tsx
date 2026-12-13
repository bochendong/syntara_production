import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import type { MathfieldElement } from 'mathlive';
import katex from 'katex';
import { equation } from './word-insert';
import WordFontSelect from './WordFontSelect';
import {
  equationAt,
  equationFrame,
  equationFamily,
  equationDefaults,
  equationFormatChange,
  equationPixels,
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

const common = structures
  .flatMap((group) => group.examples ?? [])
  .filter(([name]) =>
    ['求根公式', '勾股定理', '幂函数积分', '等差数列求和', '三角恒等式', '自然常数'].includes(name),
  );

const Formula = memo(function Formula({ tex }: { tex: string }) {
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
    index === -2 ? { name: '常用公式', items: common, examples: undefined } : structures[index];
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

const Tools = memo(function Tools({
  add,
  menu,
  setMenu,
}: {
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
    return (
      <button
        type="button"
        className="we-category"
        data-kind={index === -2 ? 'common' : index === -1 ? 'symbols' : 'structure'}
        title={index === -2 ? '常用公式' : name}
        aria-label={index === -2 ? '常用公式' : name}
        data-tall={tex.includes('\\limits') || tex.includes('\\begin')}
        key={name}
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
        <small>{name}</small>
        <ChevronDown size={13} />
      </button>
    );
  }
  return (
    <div ref={bar} className="wr-strip we-tools" data-tab="公式" role="group" aria-label="公式工具">
      {category('公式', '\\pi', -2)}
      {category('符号', '\\Omega', -1)}
      {structures.map(({ name, icon }, index) => category(name, icon, index))}
      {menu !== null && (
        <div
          className="we-gallery"
          id={menuId}
          role="group"
          aria-label={menu === -2 ? '常用公式' : (structures[menu]?.name ?? '数学符号')}
          style={{ left: 'clamp(0px, ' + left + 'px, 100% - min(336px, 100%))' }}
        >
          <Gallery key={menu} index={menu} add={add} />
        </div>
      )}
    </div>
  );
});

type Frame = ReturnType<typeof equationFrame>;
export type EquationAnchor = {
  x: number;
  y: number;
  frame?: Frame;
  inkWidth?: number;
  fractionSeparation?: number;
  click?: { x: number; y: number };
};

// MathLive 0.111 renders both the fraction stack and the insertion caret
// inside the field's shadow tree, outside the document stylesheet.
function styleMathField(field: MathfieldElement, canvas: HTMLElement, separation?: number) {
  const root = field.shadowRoot;
  if (!root) return;
  const caret = canvas.querySelector<HTMLElement>('[data-v2-local-selection-caret]');
  const height = caret?.getBoundingClientRect().height;
  if (caret && height) {
    const em = parseFloat(getComputedStyle(field).fontSize);
    if (em > 0)
      field.style.setProperty(
        '--word-caret-height',
        Math.min(1.5, Math.max(1, height / em)) + 'em',
      );
    const color = getComputedStyle(caret).backgroundColor;
    if (color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') {
      field.style.setProperty('--caret-color', color);
    }
  }
  const fraction = '.ML__base > .ML__mfrac';
  const rows = '> .ML__vlist-t > .ML__vlist-r:first-child > .ML__vlist';
  const ruled = fraction + ':has(' + rows + ' > span > .ML__frac-line)';
  const stack = ruled + ' ' + rows;
  const style = document.createElement('style');
  style.textContent = `
    ${ruled} { padding-block: var(--word-frac-gap, 0.23em); }
    ${stack} > :first-child { translate: 0 var(--word-frac-gap, 0.23em); }
    ${stack} > :last-child { translate: 0 calc(-1 * var(--word-frac-gap, 0.23em)); }
    :host([data-custom-font]) :is(.ML__mathit, .ML__cmr, .ML__text, .ML__mathrm) {
      font-family: var(--we-family);
    }
    :host([data-custom-font]) .ML__mathit { font-style: italic; }
    /* Leave MathLive's hit targets, focused caret and selection live over
       the original Word glyphs. Never scale the visible equation. */
    :host .ML__content > .ML__latex {
      visibility: var(--word-ink-visibility, inherit);
      transform-origin: left center;
      scale: var(--word-hit-scale, 1) 1;
    }
    /* Keep the original 0.76em layout footprint so moving the caret between
       the numerator and denominator never changes the fraction height. */
    :host :is(.ML__caret, .ML__text-caret, .ML__latex-caret)::after {
      --_caret-width: 1px;
      border-right: 1px solid var(--_caret-color);
      border-radius: 0;
      left: 0;
      transform-origin: left center;
      scale: calc(1 / var(--word-hit-scale, 1)) 1;
      height: var(--word-caret-height, 1.25em);
      margin-block: calc((0.76em - var(--word-caret-height, 1.25em)) / 2);
      animation-duration: 1.06s;
    }
    @media (prefers-reduced-motion: reduce) {
      :host :is(.ML__caret, .ML__text-caret, .ML__latex-caret)::after { animation: none; }
    }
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
  hovered,
}: {
  canvas: HTMLElement;
  hovered: RefObject<HTMLElement | null>;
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
      if (!run) return clear();
      if (run === hovered.current) return;
      hovered.current = run;
      setFrame(equationFrame(canvas, run));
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
  }, [canvas, hovered]);
  return (
    frame &&
    createPortal(<div className="we-frame we-hover" aria-hidden="true" style={frame} />, canvas)
  );
}

export default function WordEquation({
  canvas,
  anchor,
  initialSource = '',
  initialPixels,
  initialFormat = {},
  originalXml,
  scale,
  insert,
  close,
  tabs,
}: {
  canvas: HTMLElement;
  anchor: EquationAnchor | null;
  initialSource?: string;
  initialPixels: number;
  initialFormat?: EquationFormat;
  originalXml?: string;
  scale: number;
  insert: (omml: string, source: string) => Promise<void>;
  close: (tab?: string, point?: EquationAnchor) => void;
  tabs: readonly string[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const firstClick = useRef(anchor?.click);
  const entry = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<EquationMode>('edit');
  const selected = mode !== 'edit';
  const field = useRef<MathfieldElement | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [raw, setRaw] = useState(false);
  const [ready, setReady] = useState(false);
  const [source, setSource] = useState(initialSource);
  const [original, setOriginal] = useState(initialSource);
  const { size: initialSize, family: initialFamily } = equationDefaults(
    initialFormat,
    initialPixels,
  );
  const [family, setFamily] = useState(initialFamily);
  const [size, setSize] = useState(initialSize);
  const fontSize =
    (size === initialSize && !initialFormat.size ? initialPixels : equationPixels(size)) * scale;
  const font = equationFamily(family);
  const sameSource = source === original || source === initialSource;
  const unchanged = sameSource && family === initialFamily && size === initialSize;
  const showOriginal = !!anchor?.frame && !raw && unchanged;
  const [busy, setBusy] = useState(false);
  const finishing = useRef(false);
  const [error, setError] = useState('');
  const hasSlots = /□|\\placeholder\b/.test(source);
  const preview = useMemo(() => equation(source), [source]);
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
      node.defaultMode = 'inline-math';
      node.placeholder = '\\text{在此处键入公式}';
      container.replaceChildren(node);
      if (!node.isSelectionEditable) throw new Error('MathLive failed to mount');
      if (initialSource) {
        node.setValue(initialSource, { format: 'latex', selectionMode: 'after' });
        setOriginal(node.value);
        setSource(node.value);
      }
      styleMathField(node, canvas, separation);
      field.current = node;
      node.addEventListener('input', () => {
        setSource(node.value);
        setError('');
      });
      setReady(true);
    }
    void mount().catch((reason) => {
      if (cancelled) return;
      console.warn('Word equation input failed to initialize', reason);
      container.replaceChildren();
      setMode('edit');
      setRaw(true);
      requestAnimationFrame(() => textarea.current?.focus());
    });
    return () => {
      cancelled = true;
      field.current = null;
      container.replaceChildren();
    };
  }, [canvas, initialSource, separation]);

  useLayoutEffect(() => {
    field.current?.toggleAttribute('data-custom-font', !!font);
  }, [font, ready]);

  // Word and MathLive space operators differently. Match the invisible
  // hit area to the painted run before mapping the first pointer position.
  useLayoutEffect(() => {
    const node = field.current;
    const width = anchor?.inkWidth;
    if (!ready || !showOriginal || !node || !width) return;
    const ink = node.shadowRoot?.querySelector('.ML__content > .ML__latex');
    const natural = ink?.getBoundingClientRect().width;
    if (!natural) return;
    node.style.setProperty('--word-hit-scale', String(width / natural));
    return () => {
      node.style.removeProperty('--word-hit-scale');
    };
  }, [ready, showOriginal, anchor, fontSize]);

  useEffect(() => {
    if (selected || raw) firstClick.current = undefined;
    if (selected) {
      const target = mode === 'options' ? '.we-options button' : '.we-grip';
      entry.current?.querySelector<HTMLButtonElement>(target)?.focus({ preventScroll: true });
    } else if (ready && !raw && field.current) {
      const node = field.current;
      node.focus();
      // The first click hit the painted Word run, before MathLive existed.
      // Map it once, after layout. Subsequent clicks belong to MathLive.
      const point = firstClick.current;
      if (!point) return;
      const id = requestAnimationFrame(() => {
        firstClick.current = undefined;
        // MathLive can defer focus until after the first animation frame.
        if (!node.isConnected || field.current !== node) return;
        const offset = node.getOffsetFromPoint(point.x, point.y);
        if (offset >= 0 && offset <= node.lastOffset) node.position = offset;
      });
      return () => cancelAnimationFrame(id);
    }
  }, [ready, raw, mode, selected]);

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

  function switchMode() {
    setMenu(null);
    setError('');
    if (!raw) {
      setSource(source.replace(/\\placeholder\{\}/g, '□'));
      setMode('edit');
      setRaw(true);
      requestAnimationFrame(() => textarea.current?.focus());
    } else {
      const node = field.current;
      if (!node) return;
      if (source.trim() && !hasSlots && !preview) return setError('请先检查 LaTeX 语法');
      node.setValue(templateLatex(source, 'visual'), { selectionMode: 'placeholder' });
      setSource(node.value);
      setRaw(false);
    }
  }

  function add(tex: string) {
    setMode('edit');
    setMenu(null);
    setError('');
    if (raw && textarea.current) {
      const input = textarea.current;
      const next = insertSource(source, input.selectionStart, input.selectionEnd, tex);
      setSource(next.source);
      requestAnimationFrame(() => {
        input.focus();
        input.setSelectionRange(next.start, next.end);
      });
    } else if (field.current) {
      field.current.insert(templateLatex(tex, 'visual'), {
        format: 'latex',
        mode: 'math',
        selectionMode: 'placeholder',
        focus: true,
      });
      setSource(field.current.value);
    }
  }

  async function finish(tab?: string, point?: EquationAnchor) {
    if (finishing.current) return;
    setMode('edit');
    setMenu(null);
    if (!source.trim() || unchanged) {
      close(tab, point);
      return;
    }
    if (!preview) {
      (raw ? textarea : field).current?.focus();
      return;
    }
    finishing.current = true;
    setBusy(true);
    try {
      const preserve = sameSource && originalXml;
      const format = equationFormatChange(
        initialFormat,
        initialPixels,
        { family, size },
        !!preserve,
      );
      const omml = formatEquation(preserve || preview.omml, format);
      await insert(omml, source);
    } catch {
      finishing.current = false;
      setBusy(false);
      setError('公式未写入，内容已保留。请重试或复制公式。');
      requestAnimationFrame(() => (raw ? textarea : field).current?.focus());
      return;
    }
    close(tab, point);
  }

  function keyDown(event: KeyboardEvent) {
    if (event.target instanceof Element && event.target.tagName === 'SELECT') return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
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
      if (mode === 'options') setMode('selected');
      else if (menu !== null) {
        setMenu(null);
        (raw ? textarea : field).current?.focus();
      } else if (!finishing.current) close();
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
    if (!input || event.target !== input || event.shiftKey) return;
    // Keep arrow navigation inside fractions, matrices and text selections.
    const leaveAtEnd =
      event.key === 'ArrowRight' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      preview &&
      (input instanceof HTMLTextAreaElement
        ? input.selectionStart === input.value.length
        : input.selectionIsCollapsed && input.position === input.lastOffset);
    if (event.key === 'Enter' || leaveAtEnd) {
      event.preventDefault();
      event.stopPropagation();
      void finish();
    }
  }
  const hint =
    error ||
    (source.length > 1000
      ? '公式过长，请控制在 1000 字以内'
      : hasSlots
        ? '按 Tab 跳到下一空'
        : source.trim() && !preview
          ? '请检查公式语法'
          : '');
  const frame = !raw ? anchor?.frame : undefined;
  const inline = !raw && !!anchor;
  const left = frame?.left ?? Math.max(10, (anchor?.x ?? 0) - 7);
  const top = frame?.top ?? Math.max(0, (anchor?.y ?? 0) - 8);
  const menuAbove = top + (frame?.height ?? 32) + 120 > canvas.clientHeight;
  return (
    <div className="we-mode" onKeyDownCapture={keyDown}>
      <div className="wr-header">
        <div className="wr-tabs" role="group" aria-label="功能区">
          {tabs.map((tab) => (
            <button key={tab} type="button" disabled={busy} onClick={() => void finish(tab)}>
              {tab}
            </button>
          ))}
          <button
            type="button"
            aria-pressed="true"
            onClick={() => (raw ? textarea.current?.focus() : edit())}
          >
            公式
          </button>
        </div>
        <div className="word-actions">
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
            <WordFontSelect
              math
              id="font-size"
              title="公式字号"
              value={String(size)}
              disabled={busy}
              onChange={(value) => {
                setSize(Number(value));
                resumeInput();
              }}
            />
          </div>
          <div className="we-format" role="group" aria-label="公式输入模式">
            <button
              type="button"
              aria-pressed={!raw}
              disabled={!ready || busy}
              onClick={() => raw && switchMode()}
            >
              <span>√x</span>可视化
            </button>
            <button
              type="button"
              aria-pressed={raw}
              disabled={busy}
              onClick={() => !raw && switchMode()}
            >
              <span>{'{}'}</span>LaTeX
            </button>
          </div>

          {ready && (
            <button
              className="we-switch"
              type="button"
              aria-pressed={raw}
              disabled={!ready || busy}
              onClick={switchMode}
              title={raw ? '返回可视化输入' : '编辑 LaTeX 源码'}
            >
              {raw ? '可视化' : 'LaTeX'}
            </button>
          )}
          <span className="we-finish-hint">按回车或点正文完成</span>
          <button
            type="button"
            title="取消公式 (Esc)"
            aria-label="取消公式"
            disabled={busy}
            onClick={() => close()}
          >
            <X />
          </button>
        </div>
      </div>
      <div className="we-strip-slot" inert={busy || (!ready && !raw)}>
        <Tools add={add} menu={menu} setMenu={setMenu} />
      </div>
      {createPortal(
        <div
          className="we-surface"
          data-compact={!raw && !source && !error}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) event.preventDefault();
          }}
          onClick={(event) => {
            // Focus can also move to the symbol gallery or LaTeX input. Only a
            // click on the document behind the field should commit the draft.
            if (event.target === event.currentTarget) {
              void finish(undefined, { x: event.clientX, y: event.clientY });
            }
          }}
        >
          <div
            ref={entry}
            className="we-entry we-frame"
            data-inline={inline}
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
                    height: frame && unchanged ? frame.height : 'auto',
                    maxWidth: `calc(100% - ${left + 14}px)`,
                    maxHeight: 'calc(100% - ' + top + 'px)',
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
                  <div
                    className="we-options"
                    role="group"
                    aria-label="公式操作"
                    data-above={menuAbove}
                    style={{
                      left: `clamp(${6 - left}px, 100% - 141px, ${canvas.clientWidth - left - 162}px)`,
                    }}
                  >
                    <button type="button" onClick={() => edit()}>
                      编辑公式
                    </button>
                    <button type="button" onClick={() => edit(true)}>
                      全选公式内容
                    </button>
                    <button type="button" onClick={switchMode}>
                      编辑 LaTeX
                    </button>
                  </div>
                )}
              </>
            )}
            <div
              className="we-content"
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
                  <div className="we-preview" dangerouslySetInnerHTML={{ __html: preview.html }} />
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
                    setError('');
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
            {(hint || (raw && !ready)) && (
              <div className="we-hint" role="status">
                {hint || '可视化输入未加载，可用 LaTeX 或上方模板'}
              </div>
            )}
          </div>
        </div>,
        canvas,
      )}
    </div>
  );
}
