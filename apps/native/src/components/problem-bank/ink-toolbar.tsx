import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Eraser,
  Highlighter,
  LassoSelect,
  Minus,
  PenLine,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { wordInkDefaults } from '../../lib/word-ink-colors';
import { WordInkColors } from '../WordInkColors';
import { HIGHLIGHT_PALETTE, INK_PALETTE } from '../../lib/ink-palette';
import {
  readInkTools,
  saveInkTools,
  ERASER_WIDTHS,
  HIGHLIGHTER_WIDTHS,
  PEN_WIDTHS,
  type InkToolSettings,
} from '../../lib/ink-tools';
import { MAX_INK_ZOOM, MIN_INK_ZOOM } from '../../lib/ink-viewport';
import { marbleImages, type MarbleColor } from '../../lib/learning-action-marbles';

export type InkTool = 'lasso' | 'pen' | 'highlighter' | 'eraser';

const TOOLS = [
  { id: 'lasso', label: '套索', Icon: LassoSelect },
  { id: 'pen', label: '笔', Icon: PenLine },
  { id: 'highlighter', label: '荧光笔', Icon: Highlighter },
  { id: 'eraser', label: '橡皮', Icon: Eraser },
] as const;

export function InkMainBar({
  tool,
  disabled,
  steps,
  zoom,
  onTool,
  onUndo,
  onRedo,
  onZoom,
  onResetZoom,
}: {
  tool: InkTool;
  disabled: boolean;
  steps: { undo: boolean; redo: boolean };
  zoom: number;
  onTool: (tool: InkTool) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoom: (factor: number) => void;
  onResetZoom: () => void;
}) {
  return (
    <fieldset className="ink-mainbar" aria-label="手写工具" disabled={disabled}>
      <div className="ink-mainbar-side" role="group" aria-label="撤销与重做">
        <button
          type="button"
          aria-label="撤销"
          title="撤销（⌘Z，或双指轻点）"
          disabled={!steps.undo}
          onClick={onUndo}
        >
          <Undo2 size={20} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          aria-label="重做"
          title="重做（⇧⌘Z）"
          disabled={!steps.redo}
          onClick={onRedo}
        >
          <Redo2 size={20} strokeWidth={1.8} />
        </button>
      </div>
      <div className="ink-mainbar-tools" role="group" aria-label="绘图工具">
        {TOOLS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={tool === id}
            onClick={() => onTool(id)}
          >
            <Icon size={21} strokeWidth={1.8} />
          </button>
        ))}
      </div>
      <InkZoom zoom={zoom} onZoom={onZoom} onResetZoom={onResetZoom} />
    </fieldset>
  );
}

const Group = ({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) => (
  <div className={`ink-tool-group ${className}`} role="group" aria-label={label}>
    {children}
  </div>
);

type Swatch = { id: string; label: string; color: string; marble?: MarbleColor };

export function InkSwatches({
  palette,
  color,
  noun,
  onColor,
}: {
  palette: readonly Swatch[];
  color?: string;
  noun: string;
  onColor: (color: string) => void;
}) {
  return palette.map((ink) => (
    <button
      type="button"
      key={ink.id}
      className={`ink-color-button is-${ink.id}`}
      style={{ '--swatch': ink.color } as CSSProperties}
      aria-label={ink.label + noun}
      title={ink.label + noun}
      aria-pressed={color === ink.color}
      onClick={() => onColor(ink.color)}
    >
      {ink.marble && (
        <img className="ink-color-bead" src={marbleImages[ink.marble]} alt="" draggable={false} />
      )}
    </button>
  ));
}

function CustomColor({
  value,
  active,
  onColor,
}: {
  value?: string;
  active: boolean;
  onColor: (color: string) => void;
}) {
  return (
    <label
      className="ink-color-button ink-custom-color"
      title="自选颜色"
      data-active={active || undefined}
      style={value ? ({ '--ink-custom': value } as CSSProperties) : undefined}
    >
      <input
        type="color"
        aria-label="自选颜色"
        value={value ?? '#d64545'}
        onClick={() => value && onColor(value)}
        onChange={(event) => onColor(event.target.value)}
      />
    </label>
  );
}

/** The second row belongs to the tool in hand, so every control in it applies right now. */
export function InkOptions({
  tool,
  penPicker,
  settings,
  canClear,
  canSelect,
  onSettings,
  onClear,
  onSelectAll,
}: {
  tool: InkTool;
  penPicker?: ReactNode;
  settings: InkToolSettings;
  canClear?: boolean;
  canSelect?: boolean;
  onSettings: (settings: InkToolSettings) => void;
  /** Left out where the tools are not tied to a single page. */
  onClear?: () => void;
  onSelectAll?: () => void;
}) {
  if (tool === 'lasso')
    return (
      <>
        {penPicker}
        <Group label="套索" className="ink-lasso-options">
          <span>圈住笔迹来移动或修改</span>
          {onSelectAll && (
            <button
              type="button"
              className="ink-text-button"
              disabled={!canSelect}
              onClick={onSelectAll}
            >
              全选
            </button>
          )}
        </Group>
      </>
    );
  if (tool === 'eraser') {
    const { eraser } = settings;
    const set = (patch: Partial<InkToolSettings['eraser']>) =>
      onSettings({ ...settings, eraser: { ...eraser, ...patch } });
    return (
      <>
        {penPicker}
        <Group label="橡皮模式" className="ink-segments">
          <button type="button" aria-pressed={!eraser.whole} onClick={() => set({ whole: false })}>
            标准
          </button>
          <button type="button" aria-pressed={eraser.whole} onClick={() => set({ whole: true })}>
            整笔
          </button>
        </Group>
        <Group label="橡皮大小">
          {ERASER_WIDTHS.map(({ value, label }, i) => (
            <button
              type="button"
              key={value}
              className="ink-width-button"
              aria-label={`${label}号橡皮`}
              title={`${label}号橡皮`}
              aria-pressed={eraser.width === value}
              onClick={() => set({ width: value })}
            >
              <i className="ink-size-ring" style={{ width: 9 + i * 6, height: 9 + i * 6 }} />
            </button>
          ))}
        </Group>
        <Group label="橡皮范围">
          <button
            type="button"
            className="ink-text-button"
            role="switch"
            aria-checked={eraser.highlighterOnly}
            title="只擦荧光笔，不动字迹"
            onClick={() => set({ highlighterOnly: !eraser.highlighterOnly })}
          >
            只擦荧光笔
          </button>
          {onClear && (
            <button
              type="button"
              className="ink-icon-button ink-clear-page"
              aria-label="清空当前页笔迹"
              title="清空当前页笔迹"
              disabled={!canClear}
              onClick={onClear}
            >
              <Trash2 size={19} strokeWidth={1.7} />
            </button>
          )}
        </Group>
      </>
    );
  }
  if (tool === 'highlighter') {
    const { highlighter } = settings;
    const set = (patch: Partial<InkToolSettings['highlighter']>) =>
      onSettings({ ...settings, highlighter: { ...highlighter, ...patch } });
    return (
      <>
        {penPicker}
        <Group label="荧光笔粗细">
          {HIGHLIGHTER_WIDTHS.map(({ value, label }, i) => (
            <button
              type="button"
              key={value}
              className="ink-width-button"
              aria-label={`${label}荧光笔`}
              title={`${label}荧光笔`}
              aria-pressed={highlighter.width === value}
              onClick={() => set({ width: value })}
            >
              <i className="ink-size-dot" style={{ width: 8 + i * 5, height: 8 + i * 5 }} />
            </button>
          ))}
        </Group>
        {penPicker ? (
          <WordInkColors
            key="highlighter"
            tool="highlighter"
            value={highlighter}
            onColor={(color, custom) => set({ color, custom })}
          />
        ) : (
          <Group label="荧光笔颜色" className="ink-color-palette">
            <InkSwatches
              palette={HIGHLIGHT_PALETTE}
              color={highlighter.color}
              noun="荧光笔"
              onColor={(color) => set({ color })}
            />
            <CustomColor
              value={highlighter.custom}
              active={highlighter.color === highlighter.custom}
              onColor={(color) => set({ color, custom: color })}
            />
          </Group>
        )}
      </>
    );
  }
  const { pen } = settings;
  const set = (patch: Partial<InkToolSettings['pen']>) =>
    onSettings({ ...settings, pen: { ...pen, ...patch } });
  return (
    <>
      {penPicker ?? (
        <Group label="笔的种类">
          <button
            type="button"
            className="ink-icon-button"
            aria-label="钢笔"
            title="钢笔：有粗细变化"
            aria-pressed={pen.kind === 'fountain'}
            onClick={() => set({ kind: 'fountain' })}
          >
            <svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true">
              <path
                fill="currentColor"
                d="M2 15.2C5 6 9 2.4 11.3 4.2c2.6 2-1.8 8.200.5 9 2 .7 4.8-3.2 10.2-6.4-4.6 4-7.4 9.600-11 8.600C7.200 14.300 11 7 9.400 6.200 8 5.500 5 9.500 2 15.200Z"
              />
            </svg>
          </button>
          <button
            type="button"
            className="ink-icon-button"
            aria-label="圆珠笔"
            title="圆珠笔：粗细均匀"
            aria-pressed={pen.kind === 'ball'}
            onClick={() => set({ kind: 'ball' })}
          >
            <svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true">
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                d="M2.5 15C5.5 6.5 9 3.500 10.6 5c2 2-1.800 8.600.7 9.500 2.200.8 5.200-4 10.200-7.300"
              />
            </svg>
          </button>
        </Group>
      )}
      <Group label="笔画粗细">
        {PEN_WIDTHS.map(({ value, label }, i) => (
          <button
            type="button"
            key={value}
            className="ink-width-button"
            aria-label={`${label}笔画`}
            title={`${label}笔画`}
            aria-pressed={pen.width === value}
            onClick={() => set({ width: value })}
          >
            <i className="ink-size-line" style={{ height: 1.5 + i * 2 }} />
          </button>
        ))}
      </Group>
      {penPicker ? (
        <WordInkColors
          key={pen.kind === 'pencil' ? 'pencil' : 'ball'}
          tool={pen.kind === 'pencil' ? 'pencil' : 'ball'}
          value={pen}
          onColor={(color, custom) => set({ color, custom })}
        />
      ) : (
        <Group label="墨水颜色" className="ink-color-palette">
          <InkSwatches
            palette={INK_PALETTE}
            color={pen.color}
            noun="墨水"
            onColor={(color) => set({ color })}
          />
          <CustomColor
            value={pen.custom}
            active={pen.color === pen.custom}
            onColor={(color) => set({ color, custom: color })}
          />
        </Group>
      )}
    </>
  );
}

export function StrokeActions({
  undo,
  redo,
  undoStroke,
  redoStroke,
  ribbon,
}: {
  undo: boolean;
  redo: boolean;
  undoStroke: () => void;
  redoStroke: () => void;
  ribbon?: boolean;
}) {
  return (
    <>
      <button
        type="button"
        aria-label="撤销笔画"
        title="撤销笔画"
        disabled={!undo}
        onClick={undoStroke}
      >
        <Undo2 />
        {ribbon && <span>撤销</span>}
      </button>
      <button
        type="button"
        aria-label="重做笔画"
        title="重做笔画"
        disabled={!redo}
        onClick={redoStroke}
      >
        <Redo2 />
        {ribbon && <span>重做</span>}
      </button>
    </>
  );
}

export function useInkPalette(wordTools: boolean, overPrint: boolean) {
  const [saved, changeSettings] = useState(() => {
    const tools = readInkTools(overPrint);
    return wordTools ? wordInkDefaults(tools) : tools;
  });
  const [nib, setNib] = useState<'pencil' | 'ball'>(() =>
    saved.pen.kind === 'ball' ? 'ball' : 'pencil',
  );
  const settings = useMemo<InkToolSettings>(() => {
    if (!wordTools) return saved;
    const tip = nib === 'pencil' ? saved.pencil : saved.pen;
    return { ...saved, pen: { ...tip, kind: nib } };
  }, [wordTools, nib, saved]);
  function onSettings(next: InkToolSettings) {
    // Each nib owns its presets. Preserve the pen type for legacy answer canvases.
    if (wordTools) {
      const { width, color, custom } = next.pen;
      next = {
        ...next,
        pen: nib === 'ball' ? { ...next.pen, kind: saved.pen.kind } : saved.pen,
        pencil: nib === 'pencil' ? { width, color, custom } : saved.pencil,
      };
    }
    changeSettings(next);
    saveInkTools(next);
  }
  return { settings, nib, setNib, onSettings };
}

const SHEET_TOOLS = [
  ['pencil', '铅笔', Pencil],
  ['ball', '圆珠笔', PenLine],
  ['highlighter', '荧光笔', Highlighter],
  ['eraser', '橡皮', Eraser],
  ['lasso', '套索', LassoSelect],
] as const;

export function SheetInkToolbar({
  actions,
  error,
  tool,
  palette,
  onTool,
  disabled,
  ...pageActions
}: {
  actions: ReactNode;
  error?: string;
  tool: InkTool;
  palette: ReturnType<typeof useInkPalette>;
  onTool: (tool: InkTool) => void;
  disabled?: boolean;
  canSelect?: boolean;
  canClear?: boolean;
  onClear?: () => void;
  onSelectAll?: () => void;
}) {
  const { settings, nib, setNib, onSettings } = palette;
  return (
    <>
      <div className="sheet-ink-actions">
        <div role="group" aria-label="笔画操作">
          {actions}
        </div>
        {error && <small role="alert">{error}</small>}
      </div>
      <div className="ink-panel paper-options sheet-ink-palette">
        <fieldset className="ink-tools" aria-label="当前工具选项" disabled={disabled}>
          <InkOptions
            tool={tool}
            settings={settings}
            onSettings={onSettings}
            {...pageActions}
            penPicker={
              <div className="ink-tool-group word-nibs" role="group" aria-label="绘图工具">
                {SHEET_TOOLS.map(([key, label, Icon]) => (
                  <button
                    type="button"
                    className="ink-icon-button"
                    key={key}
                    aria-label={label}
                    title={label}
                    aria-pressed={(tool === 'pen' ? nib : tool) === key}
                    onClick={() => {
                      if (key === 'pencil' || key === 'ball') {
                        setNib(key);
                        onTool('pen');
                      } else onTool(key);
                    }}
                  >
                    <Icon size={23} strokeWidth={1.55} />
                  </button>
                ))}
              </div>
            }
          />
        </fieldset>
      </div>
    </>
  );
}

export function InkZoom({
  zoom,
  onZoom,
  onResetZoom,
}: {
  zoom: number;
  onZoom: (factor: number) => void;
  onResetZoom: () => void;
}) {
  return (
    <div className="ink-mainbar-side ink-zoom" role="group" aria-label="画布视图">
      <button
        type="button"
        className="ink-zoom-step"
        aria-label="缩小画布"
        title="缩小画布"
        disabled={zoom <= MIN_INK_ZOOM}
        onClick={() => onZoom(1 / 1.25)}
      >
        <Minus size={17} />
      </button>
      <button
        type="button"
        className="ink-zoom-reset"
        aria-label={`缩放 ${Math.round(zoom * 100)}%，点击适合宽度`}
        title="适合宽度"
        onClick={onResetZoom}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        className="ink-zoom-step"
        aria-label="放大画布"
        title="放大画布"
        disabled={zoom >= MAX_INK_ZOOM}
        onClick={() => onZoom(1.25)}
      >
        <Plus size={17} />
      </button>
    </div>
  );
}
