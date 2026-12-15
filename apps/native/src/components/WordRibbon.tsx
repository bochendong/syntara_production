import { useEffect, useState, useRef, type ReactNode, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import type {
  BuiltInCommandId,
  SelectionTarget,
  ToolbarSnapshotSlice,
  ZoomSlice,
} from 'superdoc/ui';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChartColumn,
  ChevronDown,
  CornerDownLeft,
  Eraser,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pi,
  Redo2,
  Ruler,
  ScanLine,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import WordColorButton, { type WordColorCommand } from './WordColorButton';
import WordStyles from './WordStyles';
import WordFontSelect from './WordFontSelect';
import { MIN_ZOOM, MAX_ZOOM } from './word-zoom';
import WordEquation, { EquationHover, type EquationAnchor } from './WordEquation';
import WordInsertDialog, { type InsertKind } from './WordInsertDialog';
import {
  type EquationFormat,
  equationAt,
  observeEquationFormats,
  equationFrame,
  equationFontSize,
  equationPixels,
  fractionSeparation,
  equationKey,
  readEquation,
} from './word-equation-edit';
import { equation, insertionPoint, insertWordContent } from './word-insert';

const tabs = ['开始', '插入', '布局', '视图'] as const;
export default function WordRibbon({
  canvas,
  instance,
  actions,
  lesson,
  notice,
  changed,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  instance: SuperDocInstance | null;
  actions: ReactNode;
  lesson?: ReactNode;
  notice: (text: string) => void;
  changed: () => void;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('开始');
  const [formula, setFormula] = useState<{
    target: SelectionTarget;
    anchor: EquationAnchor | null;
    fontSize: number;
    format?: EquationFormat;
    source?: string;
    xml?: string;
  } | null>(null);
  const hovered = useRef<HTMLElement | null>(null);
  const sources = useRef(new Map<string, string>());
  const [dialog, setDialog] = useState<{ kind: InsertKind; target: SelectionTarget } | null>(null);
  const [toolbar, setToolbar] = useState<ToolbarSnapshotSlice>();
  const [zoom, setZoom] = useState<ZoomSlice>();
  useEffect(() => instance?.ui.toolbar.observe(setToolbar), [instance]);
  useEffect(() => instance?.ui.zoom.observe(setZoom), [instance]);
  const states = toolbar?.commands;
  useEffect(() => {
    if (instance && canvas.current) return observeEquationFormats(canvas.current, instance);
  }, [canvas, instance]);
  const scale = (zoom?.value || 100) / 100;
  useEffect(() => {
    const root = canvas.current;
    if (!instance || !root || formula || dialog) return;
    let request = 0;
    function select(event: MouseEvent) {
      if (!root || !instance) return;
      const id = ++request;
      if (event.button !== 0) return;
      const overlay = event.target instanceof Element && event.target.closest('.we-hover');
      const run = overlay ? hovered.current : equationAt(event, root);
      if (!run) return;
      const frame = equationFrame(root, run);
      const fontSize = equationFontSize(scale, run);
      const anchor = {
        x: frame.left,
        y: frame.top,
        frame,
        inkWidth: run.getBoundingClientRect().width,
        fractionSeparation: fractionSeparation(run, fontSize * scale),
        click: event.detail > 0 ? { x: event.clientX, y: event.clientY } : undefined,
      };
      void readEquation(instance, run, sources.current)
        .then((edit) => {
          if (id !== request) return;
          if (!equation(edit.source)) return notice('暂不支持编辑这个公式，原式已保留');
          setFormula({ ...edit, anchor, fontSize });
        })
        .catch(() => {
          if (id === request) notice('无法读取这条公式，原式已保留');
        });
    }
    root.addEventListener('click', select, true);
    return () => {
      request++;
      root.removeEventListener('click', select, true);
    };
  }, [canvas, instance, formula, dialog, notice, scale]);
  const [colors, setColors] = useState({ 'text-color': '#DC3030', 'highlight-color': 'yellow' });
  function colorButton(id: WordColorCommand) {
    return (
      <WordColorButton
        command={id}
        value={colors[id]}
        disabled={!instance}
        apply={(value, name) => {
          setColors((prev) => ({ ...prev, [id]: value }));
          if (states?.[id]?.enabled === false) {
            notice(
              '已选' +
                name +
                '，选中文字后点击' +
                (id === 'text-color' ? '字体颜色' : '高亮') +
                '图标应用',
            );
            return;
          }
          void run(id, value);
        }}
      />
    );
  }
  async function run(id: BuiltInCommandId, value?: string | number) {
    if (!instance) return;
    try {
      const result = await instance.ui.toolbar.executeAsync(id, value);
      if (!result || (typeof result !== 'boolean' && !result.success)) throw new Error();
      instance.focus();
    } catch {
      notice('此处无法应用，请先选中正文再试。');
    }
  }

  function command(
    id: BuiltInCommandId,
    title: string,
    Icon: LucideIcon,
    value?: string,
    showLabel = false,
  ) {
    const state = states?.[id];
    return (
      <button
        type="button"
        title={state?.reason === 'range-selection-required' ? title + '（请先选中文字）' : title}
        aria-label={title}
        aria-pressed={
          value !== undefined
            ? state?.value === value
            : id === 'formatting-marks'
              ? !!state?.active
              : state?.active || undefined
        }
        disabled={!instance || state?.enabled === false}
        onClick={() => void run(id, value)}
      >
        <Icon />
        {showLabel && title}
      </button>
    );
  }
  function font(id: 'font-family' | 'font-size', title: string) {
    const active = states?.[id]?.value;
    const current =
      typeof active === 'string' || typeof active === 'number'
        ? String(active).replace(/pt$/, '')
        : '';
    return (
      <WordFontSelect
        id={id}
        title={title}
        value={current}
        disabled={!instance || states?.[id]?.enabled === false}
        onChange={(value) => void run(id, id === 'font-size' ? Number(value) : value)}
      />
    );
  }
  function insert(kind: InsertKind | 'formula', title: string, Icon: LucideIcon) {
    return (
      <button
        type="button"
        aria-haspopup={kind === 'formula' ? undefined : 'dialog'}
        disabled={!instance}
        onClick={() => {
          if (!instance) return;
          const selection = instance.ui.selection.getSnapshot();
          const target = insertionPoint(selection.selectionTarget);
          if (!target || selection.status !== 'ready')
            return notice('请先在正文中点击要插入的位置');
          if (kind === 'formula') {
            const bounds = canvas.current?.getBoundingClientRect();
            const caret = instance.ui.selection.getAnchorRect({ placement: 'end' });
            const anchor =
              caret && bounds ? { x: caret.left - bounds.left, y: caret.top - bounds.top } : null;
            const pt = parseFloat(String(states?.['font-size']?.value ?? '10'));
            const size = Number.isFinite(pt) && pt > 0 ? pt : 10;
            setFormula({ target, anchor, fontSize: equationPixels(size), format: { size } });
          } else setDialog({ kind, target });
        }}
      >
        <Icon />
        {title}
      </button>
    );
  }
  const lists = (
    <div className="wr-group">
      {command('bullet-list', '项目符号', List)}
      {command('numbered-list', '编号', ListOrdered)}
    </div>
  );
  const alignment = (
    <div className="wr-group">
      {command('text-align', '左对齐', AlignLeft, 'left')}
      {command('text-align', '居中', AlignCenter, 'center')}
      {command('text-align', '右对齐', AlignRight, 'right')}
      {command('text-align', '两端对齐', AlignJustify, 'justify')}
    </div>
  );
  const pct = Math.round(zoom?.value || 100);
  return (
    <div
      className="word-ribbon"
      onMouseDown={(e) => {
        // Preserve the document selection for buttons. Native selects need their mouse event.
        if ((e.target as Element).closest('button') && !dialog) e.preventDefault();
      }}
    >
      {!formula && !dialog && instance && canvas.current && (
        <EquationHover key={scale} canvas={canvas.current} hovered={hovered} />
      )}
      {formula && canvas.current && (
        <WordEquation
          canvas={canvas.current}
          anchor={formula.anchor}
          initialSource={formula.source}
          initialPixels={formula.fontSize}
          initialFormat={formula.format}
          originalXml={formula.xml}
          scale={scale}
          tabs={tabs}
          insert={async (omml, source) => {
            if (!instance) throw new Error();
            await insertWordContent(instance, formula.target, {
              kind: 'formula',
              omml,
              originalXml: formula.xml,
            });
            const cache = sources.current;
            cache.set(equationKey(omml), source);
            if (cache.size > 100) cache.delete(cache.keys().next().value!);
            changed();
          }}
          close={async (next, point) => {
            // A click in the margin may have no corresponding caret.
            if (point && instance) {
              try {
                const hit = await instance.ui.viewport.positionAt(point);
                if (hit.status === 'resolved') instance.ui.selection.apply(hit.target);
              } catch {
                // The write has already succeeded. Never retry it for a caret error.
              }
            }
            setFormula(null);
            if (next) setTab(tabs.find((t) => t === next) ?? tab);
            if (instance) requestAnimationFrame(() => instance.focus({ restoreSelection: false }));
          }}
        />
      )}
      {/* Keep the current tab in flow so wrapping and fit-width stay unchanged. */}
      <div className="wr-header" inert={!!formula}>
        <div className="wr-tabs" role="group" aria-label="功能区">
          {tabs.map((t) => (
            <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="word-actions">{actions}</div>
      </div>
      <div
        className="wr-strip"
        inert={!!formula}
        role="group"
        aria-label={tab + '工具'}
        data-tab={tab}
      >
        {tab === '开始' && (
          <>
            <div className="wr-group">
              {command('undo', '撤销', Undo2)}
              {command('redo', '重做', Redo2)}
            </div>
            <div className="wr-group wr-font">
              {font('font-family', '字体')}
              {font('font-size', '字号')}
            </div>
            <div className="wr-group">
              {command('bold', '加粗', Bold)}
              {command('italic', '斜体', Italic)}
              {command('underline', '下划线', Underline)}
              {command('strikethrough', '删除线', Strikethrough)}
            </div>
            <div className="wr-group wr-colors">
              {colorButton('highlight-color')}
              {colorButton('text-color')}
              {command('clear-formatting', '清除格式', Eraser)}
            </div>
            {lists}
            <div className="wr-wide">{alignment}</div>
            <WordStyles
              instance={instance}
              canvas={canvas.current}
              disabled={!instance || !!formula || states?.['linked-style']?.enabled === false}
              notice={notice}
              changed={changed}
            />
          </>
        )}
        {tab === '插入' && (
          <>
            <div className="wr-group">
              {insert('formula', '公式', Pi)}
              {insert('chart', '图表', ChartColumn)}
            </div>
            <div className="wr-group">
              {insert('table', '表格', Table2)}
              {insert('image', '图片', ImagePlus)}
              {insert('link', '链接', Link2)}
              {lesson}
            </div>
          </>
        )}
        {tab === '布局' && (
          <>
            {alignment}
            {lists}
            <div className="wr-group">
              {command('indent-decrease', '减少缩进', IndentDecrease)}
              {command('indent-increase', '增加缩进', IndentIncrease)}
            </div>
            <div className="wr-group">
              <div className="wr-select">
                <select
                  aria-label="行距"
                  title="行距"
                  value=""
                  disabled={!instance || states?.['line-height']?.enabled === false}
                  onChange={(e) => void run('line-height', Number(e.target.value))}
                >
                  <option value="" disabled>
                    行距
                  </option>
                  {[1, 1.15, 1.5, 2].map((value) => (
                    <option key={value} value={value}>
                      {value} 倍行距
                    </option>
                  ))}
                </select>
                <ChevronDown size={13} />
              </div>
            </div>
          </>
        )}
        {tab === '视图' && (
          <>
            <div className="wr-group">
              <button
                type="button"
                title="缩小"
                aria-label="缩小"
                disabled={!instance || pct <= MIN_ZOOM}
                onClick={() => instance?.setZoom(Math.max(MIN_ZOOM, pct - 10))}
              >
                <ZoomOut />
              </button>
              <button
                type="button"
                title="恢复到 100%"
                disabled={!instance}
                onClick={() => instance?.setZoom(100)}
              >
                {pct}%
              </button>
              <button
                type="button"
                title="放大"
                aria-label="放大"
                disabled={!instance || pct >= MAX_ZOOM}
                onClick={() => instance?.setZoom(Math.min(MAX_ZOOM, pct + 10))}
              >
                <ZoomIn />
              </button>
              <button
                type="button"
                disabled={!instance}
                aria-pressed={zoom?.mode === 'fit-width'}
                onClick={() => instance?.setZoomMode('fit-width')}
              >
                <ScanLine />
                适应宽度
              </button>
            </div>
            <div className="wr-group">
              {command('ruler', '标尺', Ruler, undefined, true)}
              {command('formatting-marks', '段落标记', CornerDownLeft, undefined, true)}
            </div>
          </>
        )}
      </div>
      {dialog && instance && (
        <WordInsertDialog
          kind={dialog.kind}
          close={() => {
            setDialog(null);
            requestAnimationFrame(() => instance.focus());
          }}
          insert={async (item) => {
            await insertWordContent(instance, dialog.target, item);
            changed();
          }}
        />
      )}
    </div>
  );
}
