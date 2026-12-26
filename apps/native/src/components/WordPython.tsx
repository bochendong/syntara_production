import { useEffect, useRef, type CSSProperties } from 'react';
import {
  Play,
  Square,
  ListVideo,
  RotateCcw,
  ChevronsDownUp,
  Eraser,
  ListOrdered,
  WrapText,
  Trash2,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react';
import type { WordCell } from '../../../../lib/teaching-activity';
import { pythonBackspaceStart } from './problem-bank/python-editor-indentation';
import { CodeAnswerEditor, highlightPython } from './problem-bank/code-answer-editor';
import { block, codeFontSize, height, sourceHeight, type Notebook } from './useWordPython';
import './word-python.css';
export function QuestionCode({ cell }: { cell: WordCell }) {
  return (
    <pre
      className="wp-example code-answer-highlight"
      data-wrap={!!cell.wrap}
      data-lines={!!cell.lines}
      aria-label="Python 代码"
      style={{ '--wp-font': codeFontSize(cell) + 'px' } as CSSProperties}
    >
      <code>{highlightPython(cell.code)}</code>
    </pre>
  );
}

export function PythonTools({ book: b }: { book: Notebook }) {
  const c = b.current;
  if (!c) return null;
  const example = b.examples.has(c.id);
  function command(
    label: string,
    Icon: LucideIcon,
    action: () => void,
    disabled = false,
    pressed?: boolean,
  ) {
    return (
      <button
        type="button"
        onClick={action}
        disabled={disabled}
        aria-pressed={pressed}
        title={label === '停止' ? '停止并重置此文档的 Python 环境' : label}
      >
        <i>
          <Icon className="wib-icon" />
        </i>
        {label}
      </button>
    );
  }
  return (
    <div
      className="wc-tools"
      onMouseDown={(e) => {
        if ((e.target as Element).closest('button')) e.preventDefault();
      }}
    >
      <div className="wr-commands">
        <div className="wr-stack wc-properties">
          <label className="wr-row">
            语言
            <span className="wr-select">
              <select aria-label="语言">
                <option>Python</option>
              </select>
              <ChevronDown size={13} />
            </span>
          </label>
          <label className="wr-row">
            字号
            <span className="wr-select">
              <select
                aria-label="代码字号"
                value={codeFontSize(c)}
                onChange={(e) =>
                  b.patch(c.id, { size: Number(e.target.value) as WordCell['size'] })
                }
              >
                <option value={14}>五号</option>
                <option value={16}>小四</option>
                <option value={18}>四号</option>
              </select>
              <ChevronDown size={13} />
            </span>
          </label>
        </div>
      </div>
      {!example && (
        <>
          <div className="wr-commands">
            {command('运行', Play, () => b.runRange(c.id), !!b.busy)}
            {command('停止', Square, b.stop, !b.busy)}
            {command('全部运行', ListVideo, b.runAll, !!b.busy)}
            {command('重启', RotateCcw, b.stop)}
          </div>
          <div className="wr-commands">
            {command(
              c.collapsed ? '展开输出' : '折叠输出',
              ChevronsDownUp,
              () => b.patch(c.id, { collapsed: !c.collapsed }),
              !c.output,
            )}
            {command(
              '清除输出',
              Eraser,
              () => b.patch(c.id, { output: undefined, count: undefined, error: false }),
              !c.count,
            )}
          </div>
        </>
      )}
      <div className="wr-commands">
        {command('行号', ListOrdered, () => b.patch(c.id, { lines: !c.lines }), false, !!c.lines)}
        {command('自动换行', WrapText, () => b.patch(c.id, { wrap: !c.wrap }), false, !!c.wrap)}
      </div>
      <div className="wr-commands">
        {b.remove
          ? command('删除', Trash2, b.remove, !!b.busy)
          : command('恢复示例', RotateCcw, () => b.restore(c.id), !!b.busy)}
      </div>
    </div>
  );
}
export function PythonCell({ book: b, cell: c }: { book: Notebook; cell: WordCell }) {
  const ref = useRef<HTMLDivElement>(null);
  const active = b.current?.id === c.id;
  const busy = b.busy === c.id;
  const example = b.examples.has(c.id);
  useEffect(() => {
    const root = ref.current!;
    const input = root.querySelector('textarea')!;
    // Let the browser perform the deletion so undo, selection and IME
    // stay native. beforeinput also covers software keyboards on tablets.
    function beforeDelete(event: InputEvent) {
      if (
        event.inputType !== 'deleteContentBackward' ||
        event.isComposing ||
        event.defaultPrevented
      )
        return;
      const caret = input.selectionStart;
      const from = pythonBackspaceStart(input.value, caret, input.selectionEnd);
      if (from < caret - 1) input.setSelectionRange(from, caret);
    }
    input.addEventListener('beforeinput', beforeDelete);
    input.wrap = c.wrap ? 'soft' : 'off';
    input.maxLength = 32000;
    input.setAttribute('aria-label', 'Python 代码');
    if (active && b.instance && !input.value) input.focus({ preventScroll: true });
    return () => input.removeEventListener('beforeinput', beforeDelete);
  }, [active, b.instance, c.wrap]);
  return (
    <div
      ref={ref}
      className="wp-cell"
      data-ink-grab=""
      data-cell={c.id}
      data-current={active}
      data-wrap={!!c.wrap}
      data-lines={!!c.lines}
      style={{ '--wp-font': codeFontSize(c) + 'px' } as CSSProperties}
      onClick={() => b.focus(c.id)}
      onKeyUp={() => b.focus(c.id)}
    >
      <div className="wp-source" style={{ height: sourceHeight(c) }}>
        {!example && (
          <div className="wp-actions">
            <button
              type="button"
              className="wp-play"
              aria-label={busy ? '停止代码' : '运行代码'}
              title={busy ? '停止并重置运行环境' : '运行代码'}
              disabled={!!b.busy && !busy}
              onClick={() => (busy ? b.stop() : b.runRange(c.id))}
            >
              {busy ? <Square size={15} /> : <Play size={17} strokeWidth={1.65} />}
            </button>
            <label className="wp-options" title="运行选项">
              <ChevronDown size={15} strokeWidth={1.7} />
              <select
                aria-label="运行选项"
                disabled={!!b.busy}
                value=""
                onChange={(e) => {
                  const choice = e.target.value;
                  b.focus(c.id);
                  if (choice === 'all') void b.runAll();
                  else if (choice === 'before' || choice === 'after') void b.runRange(c.id, choice);
                }}
              >
                <option value="" disabled>
                  运行选项
                </option>
                <option value="before">从头运行到此处</option>
                <option value="after">从此处运行到末尾</option>
                <option value="all">全部运行</option>
              </select>
            </label>
            {(busy || c.count) && <span className="wp-count">[{busy ? '*' : c.count}]</span>}
          </div>
        )}
        <span className="wp-language">Python</span>
        <CodeAnswerEditor
          plain
          indentGuides
          language="python"
          locale="zh-CN"
          value={c.code}
          disabled={!!b.busy}
          onChange={(code) =>
            b.patch(c.id, { code, output: undefined, count: undefined, error: false })
          }
        />
      </div>
      {!example &&
        c.output &&
        (c.collapsed ? (
          <button className="wp-expand" onClick={() => b.patch(c.id, { collapsed: false })}>
            展开输出 …
          </button>
        ) : (
          <pre className="wp-out" data-error={c.error} aria-live="polite">
            {c.output}
          </pre>
        ))}
    </div>
  );
}
export function PythonLayer({
  book: b,
  canvas,
}: {
  book: Notebook;
  canvas: React.RefObject<HTMLDivElement | null>;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const doc = b.instance?.activeEditor?.doc;
  const sizes = useRef(new Map<string, number>());
  useEffect(() => {
    if (!doc) return;
    for (const c of b.cells) {
      const old = sizes.current.get(c.id);
      const size = b.examples.has(c.id) ? sourceHeight(c) + 24 : height(c);
      sizes.current.set(c.id, size);
      if ((old ?? height(c)) === size) continue;
      void doc.format.paragraph.setSpacing(
        { target: block(c.id), line: size * 15, lineRule: 'atLeast', before: 0, after: 0 },
        { changeMode: 'direct' },
      );
    }
  }, [doc, b.cells, b.examples]);
  useEffect(() => {
    const root = canvas.current,
      el = layer.current;
    if (!root || !el) return;
    let frame = 0;
    function place() {
      const rect = root!.getBoundingClientRect(),
        parent = el!.parentElement!.getBoundingClientRect();
      Object.assign(el!.style, {
        top: rect.top - parent.top + 'px',
        left: rect.left - parent.left + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
      });
      const paras = new Map(
        Array.from(root!.querySelectorAll<HTMLElement>('.ts-para[data-block-id]'), (p) => [
          p.dataset.blockId,
          p,
        ]),
      );
      for (const child of Array.from(el!.children) as HTMLElement[]) {
        const p = paras.get(child.dataset.cell);
        child.hidden = !p;
        if (!p) continue;
        const r = p.getBoundingClientRect(),
          scale = r.width / (p.offsetWidth || 1);
        Object.assign(child.style, {
          left: r.left - rect.left + 'px',
          top: r.top - rect.top + 'px',
          width: p.offsetWidth + 'px',
          transform: 'scale(' + scale + ')',
        });
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    }
    place();
    const observer = new MutationObserver(schedule);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'transform'],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    root.addEventListener('scroll', schedule, true);
    return () => {
      observer.disconnect();
      resize.disconnect();
      root.removeEventListener('scroll', schedule, true);
      cancelAnimationFrame(frame);
    };
  }, [canvas, b.cells.length]);
  return (
    <div className="wp-layer" ref={layer}>
      {b.cells.map((c) => (
        <PythonCell key={c.id} cell={c} book={b} />
      ))}
    </div>
  );
}
