import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { ChevronDown, GripVertical } from 'lucide-react';
import {
  HandwritingDocumentInput,
  type HandwritingPageEditorProps,
} from './handwriting-document-input';
import {
  InkMainBar,
  InkOptions,
  InkZoom,
  SheetInkToolbar,
  StrokeActions,
  useInkPalette,
  type InkTool,
} from './ink-toolbar';
import { InkSelection } from './ink-selection';
import { useFloatingInkToolbar } from './use-floating-ink-toolbar';
import { paintTransformed, useInkCanvas } from './use-ink-canvas';
import { useInkViewport } from './use-ink-viewport';
import { useInkGlass } from './use-ink-glass';
import {
  inkPoint,
  INK_HEIGHT,
  INK_WIDTH,
  MAX_INK_POINTS,
  type HandwritingDocument,
  type HandwritingPage,
  type InkPoint,
  type InkStroke,
} from '../../data/handwriting-draft';
import {
  copyOffset,
  eraseInk,
  inkBox,
  recognizeInkShape,
  selectInk,
  settleErasers,
  straightLine,
  transformInk,
  type InkTransform,
  type InkXY,
} from '../../lib/ink-edit';
import { openInkHistory, recordInk, stepInk, type InkHistory } from '../../lib/ink-history';
import { paintStroke, type InkBox } from '../../lib/ink-stroke';
import marblePen from '../../assets/handwriting/marble-pen.webp?url';
import './handwriting-answer-input.css';
import './ink-paper.css';

/** Pause at the end of a stroke this long to tidy it into a line or shape. */
const HOLD_MS = 550;
const TOOLBAR_ROOM = 66;

type Props = {
  draftKey: string;
  headerContainerId?: string;
  disabled: boolean;
  handwriting?: boolean;
  children?: ReactNode;
  onHandwritingChange: (document: HandwritingDocument) => void;
};

export function HandwritingAnswerInput({ children, handwriting = false, ...props }: Props) {
  return (
    <section
      className="ink-answer-editor"
      aria-label="作答方式"
      onTouchStart={(event) => event.stopPropagation()}
      onTouchEnd={(event) => event.stopPropagation()}
    >
      <div hidden={handwriting} className="ink-text-slot">
        {children}
      </div>
      {handwriting ? (
        <div className="ink-panel-slot">
          <HandwritingDocumentInput {...props} PageEditor={HandwritingPanel} />
        </div>
      ) : null}
    </section>
  );
}

type Active =
  | {
      kind: 'draw';
      pointerId: number;
      stroke: InkStroke;
      pointLimit: number;
      held: { x: number; y: number };
      timer: number;
      shape?: 'line' | 'ellipse' | 'polygon';
    }
  | { kind: 'erase'; pointerId: number; before: InkStroke[]; last: InkPoint }
  | { kind: 'lasso'; pointerId: number; points: InkXY[] };

const countPoints = (strokes: InkStroke[]) =>
  strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);

export function HandwritingPanel({
  label = '手写作答面板',
  notebook = false,
  pageHeight = INK_HEIGHT,
  underlay,
  page,
  historyKey,
  disabled,
  onPageChange,
  onWritingChange,
  onLive,
  writing,
}: HandwritingPageEditorProps & {
  label?: string;
  notebook?: boolean;
  pageHeight?: number;
  underlay?: ReactNode;
  /** The page and the stroke under the pen, while either is still changing. */
  onLive?: (page: HandwritingPage, stroke: InkStroke | null) => void;
}) {
  const sheet = { width: INK_WIDTH, height: pageHeight };
  const paperRef = useRef<HTMLDivElement>(null);
  const eraserCursor = useRef<HTMLDivElement>(null);
  const eraserPosition = useRef<{ x: number; y: number } | null>(null);
  const {
    panelRef,
    toolbarRef,
    corner,
    dragging,
    style: toolbarStyle,
    handleProps,
    collapsed,
    setCollapsed,
    consumeDragClick,
  } = useFloatingInkToolbar();

  // Strokes are replaced, never edited, so pages, history and cached outlines can share them.
  const draft = useRef<HandwritingPage>(page);
  const openPage = useRef<string | null>(null);
  const history = useRef<InkHistory | null>(null);
  const active = useRef<Active | null>(null);
  const change = useRef(onPageChange);
  useEffect(() => {
    change.current = onPageChange;
  }, [onPageChange]);
  const [steps, setSteps] = useState({ undo: false, redo: false });
  const [tool, setTool] = useState<InkTool>('pen');
  const palette = useInkPalette(notebook, notebook || !!underlay);
  const { settings } = palette;
  const [selection, setSelection] = useState<{ strokes: InkStroke[]; box: InkBox } | null>(null);
  const [error, setError] = useState('');

  const marbleButtonRef = useRef<HTMLButtonElement>(null);
  const collapseButtonRef = useRef<HTMLButtonElement>(null);
  const focusToolbar = useRef(false);
  const toggleCollapsed = (value: boolean) => {
    focusToolbar.current = true;
    setCollapsed(value);
  };
  useLayoutEffect(() => {
    if (!focusToolbar.current) return;
    (collapsed ? marbleButtonRef.current : collapseButtonRef.current)?.focus({
      preventScroll: true,
    });
    focusToolbar.current = false;
  }, [collapsed]);

  const undoRef = useRef(() => {});
  const penIsDrawing = useCallback(() => !!active.current, []);
  const onTwoFingerTap = useCallback(() => undoRef.current(), []);
  const topRoom = notebook || (!collapsed && corner.startsWith('top')) ? TOOLBAR_ROOM : 0;
  const { areaRef, zoom, view, paperWidth, paperStyle, zoomBy, resetView, navigationProps } =
    useInkViewport({
      disabled,
      pageHeight,
      penIsDrawing,
      onTwoFingerTap,
      top: topRoom,
      bottom: !notebook && !collapsed && corner.startsWith('bottom') ? TOOLBAR_ROOM : 0,
    });
  const refresh = useRef<(point?: { clientX: number; clientY: number }) => void>(() => {});
  const onPaint = useCallback(() => refresh.current(), []);
  const { inkRef, liveRef, paint, paintLive, clearLive } = useInkCanvas({
    areaRef,
    view,
    paperWidth,
    pageHeight,
    onPaint,
  });
  const { glassRef, refreshGlass } = useInkGlass({
    toolbarRef,
    paperRef,
    inkRef,
    collapsed: notebook || collapsed,
  });
  useLayoutEffect(() => {
    refresh.current = refreshGlass;
  }, [refreshGlass]);

  const show = (strokes: InkStroke[]) => {
    draft.current = { ...draft.current, strokes };
    paint({ strokes });
    const { past, future } = history.current!;
    setSteps({ undo: past.length > 0, redo: future.length > 0 });
  };
  const commit = (before: InkStroke[], after: InkStroke[]) => {
    recordInk(history.current!, before, after);
    show(after);
    change.current(draft.current);
  };
  const deselect = () => {
    setSelection(null);
    clearLive();
  };
  const step = (direction: 'undo' | 'redo') => {
    if (active.current || disabled || !history.current) return;
    const next = stepInk(history.current, draft.current.strokes, direction);
    if (!next) return;
    deselect();
    show(next);
    change.current(draft.current);
  };
  useEffect(() => {
    undoRef.current = () => step('undo');
  });

  useLayoutEffect(() => {
    const key = JSON.stringify([historyKey, page.imageId]);
    if (openPage.current === key) {
      // Only the paper can change from outside while a page is open.
      draft.current = { ...draft.current, paper: page.paper };
      return;
    }
    openPage.current = key;
    draft.current = page;
    history.current = openInkHistory(page.imageId, page.strokes, historyKey);
    setSteps({
      undo: history.current.past.length > 0,
      redo: history.current.future.length > 0,
    });
    setSelection(null);
    setError('');
    clearLive();
    paint({ strokes: page.strokes });
  }, [page, historyKey, paint, clearLive]);

  /** End the current gesture and return what the page should now contain. */
  const settle = (): { before: InkStroke[]; after: InkStroke[] } | null => {
    const current = active.current;
    active.current = null;
    if (!current || current.kind === 'lasso') return null;
    if (current.kind === 'erase')
      return current.before === draft.current.strokes
        ? null
        : { before: current.before, after: draft.current.strokes };
    window.clearTimeout(current.timer);
    return {
      before: draft.current.strokes,
      after: [...draft.current.strokes, { ...current.stroke, points: [...current.stroke.points] }],
    };
  };
  const settleRef = useRef(settle);
  useEffect(() => {
    settleRef.current = settle;
  });
  useEffect(
    () => () => {
      // A layout change can unmount the page before the pen's pointerup arrives.
      const result = settleRef.current();
      if (!result) return;
      recordInk(history.current!, result.before, result.after);
      draft.current = { ...draft.current, strokes: result.after };
      change.current(draft.current);
    },
    [],
  );

  const pointOf = (event: { clientX: number; clientY: number; pressure?: number }) => {
    const rect = paperRef.current!.getBoundingClientRect();
    return inkPoint(
      ((event.clientX - rect.left) / rect.width) * INK_WIDTH,
      ((event.clientY - rect.top) / rect.height) * pageHeight,
      event.pressure ?? 0.5,
      pageHeight,
    );
  };
  const onPaper = (event: { clientX: number; clientY: number }) => {
    const rect = paperRef.current!.getBoundingClientRect();
    return (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  };
  const eraserOf = () => ({
    radius: settings.eraser.width / 2,
    whole: settings.eraser.whole,
    highlighterOnly: settings.eraser.highlighterOnly,
  });

  const updateEraserCursor = () => {
    const cursor = eraserCursor.current;
    const area = areaRef.current;
    const position = eraserPosition.current;
    if (!cursor || !area || !paperRef.current) return;
    const erasing = tool === 'eraser' || active.current?.kind === 'erase';
    if (
      !position ||
      !erasing ||
      disabled ||
      !onPaper({ clientX: position.x, clientY: position.y })
    ) {
      cursor.hidden = true;
      return;
    }
    const viewport = area.getBoundingClientRect();
    const diameter = (settings.eraser.width / INK_WIDTH) * paperWidth * zoom;
    cursor.style.width = `${diameter}px`;
    cursor.style.height = `${diameter}px`;
    cursor.style.left = `${position.x - viewport.left}px`;
    cursor.style.top = `${position.y - viewport.top}px`;
    cursor.hidden = false;
  };
  useLayoutEffect(() => {
    updateEraserCursor();
  });
  const trackEraserCursor = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch') return;
    eraserPosition.current = { x: event.clientX, y: event.clientY };
    updateEraserCursor();
  };

  const paintActive = () => {
    const current = active.current;
    if (current?.kind === 'draw') {
      paintLive((context) => paintStroke(context, current.stroke, { live: true }));
      onLive?.(draft.current, current.stroke);
    } else if (current?.kind === 'lasso')
      paintLive((context, scale) => {
        context.beginPath();
        current.points.forEach(({ x, y }) => context.lineTo(x, y));
        context.closePath();
        context.fillStyle = 'rgb(52 120 202 / 8%)';
        context.fill();
        context.strokeStyle = '#3478ca';
        context.lineWidth = 1.5 / scale;
        context.setLineDash([6 / scale, 5 / scale]);
        context.stroke();
      });
  };
  const hold = () => {
    const current = active.current;
    if (current?.kind !== 'draw' || current.shape) return;
    const shape = recognizeInkShape(current.stroke.points);
    if (!shape || shape.points.length > current.pointLimit) return;
    current.shape = shape.kind;
    current.stroke = { ...current.stroke, shape: true, points: shape.points };
    paintActive();
  };
  const eraseTo = (point: InkPoint) => {
    const current = active.current;
    if (current?.kind !== 'erase') return;
    const next = eraseInk(draft.current.strokes, current.last, point, eraserOf());
    current.last = point;
    if (next === draft.current.strokes) return;
    draft.current = { ...draft.current, strokes: next };
    paint({ strokes: next });
    onLive?.(draft.current, null);
  };

  const begin = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    trackEraserCursor(event);
    // Button 5 is the eraser end of a stylus.
    const flipped = event.button === 5;
    if (
      disabled ||
      active.current ||
      (event.button !== 0 && !flipped) ||
      event.pointerType === 'touch'
    )
      return;
    event.preventDefault();
    setError('');
    if (selection) deselect();
    if (!onPaper(event)) return;
    areaRef.current?.focus({ preventScroll: true });
    const point = pointOf(event);
    const { pointerId } = event;
    const using = flipped ? 'eraser' : tool;
    if (using === 'lasso' || using === 'eraser') {
      const strokes = settleErasers(draft.current.strokes);
      if (using === 'lasso') {
        draft.current = { ...draft.current, strokes };
        active.current = { kind: 'lasso', pointerId, points: [point] };
      } else {
        active.current = {
          kind: 'erase',
          pointerId,
          before: draft.current.strokes,
          last: point,
        };
        draft.current = { ...draft.current, strokes };
        eraseTo(point);
        // Converting older eraser marks alone is not an edit.
        if (draft.current.strokes === strokes) active.current.before = strokes;
      }
    } else {
      const pointLimit = MAX_INK_POINTS - countPoints(draft.current.strokes);
      if (pointLimit <= 0) {
        setError('这一页的笔迹已达到上限，请清理部分笔迹后继续。');
        return;
      }
      const { pen, highlighter } = settings;
      active.current = {
        kind: 'draw',
        pointerId,
        pointLimit,
        stroke:
          using === 'pen'
            ? { tool: 'pen', pen: pen.kind, color: pen.color, width: pen.width, points: [point] }
            : {
                tool: 'highlighter',
                color: highlighter.color,
                width: highlighter.width,
                points: [point],
              },
        held: { x: event.clientX, y: event.clientY },
        timer: window.setTimeout(hold, HOLD_MS),
      };
    }
    onWritingChange(true);
    event.currentTarget.setPointerCapture(pointerId);
    paintActive();
    updateEraserCursor();
  };
  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    trackEraserCursor(event);
    const current = active.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    const coalesced = event.nativeEvent.getCoalescedEvents?.() ?? [];
    const samples = (coalesced.length ? coalesced : [event.nativeEvent]).map(pointOf);
    if (current.kind === 'erase') {
      samples.forEach(eraseTo);
      return;
    }
    if (current.kind === 'draw' && current.shape) {
      // A straightened line still follows the pen; closed shapes stay as drawn.
      if (current.shape === 'line') {
        const [from] = current.stroke.points;
        current.stroke.points = straightLine(from, samples[samples.length - 1]).map((point) => ({
          ...point,
          pressure: 0.5,
        }));
        paintActive();
      }
      return;
    }
    const points: InkXY[] = current.kind === 'draw' ? current.stroke.points : current.points;
    for (const point of samples) {
      if (current.kind === 'draw' && points.length >= current.pointLimit) {
        setError('这一页的笔迹已达到上限，请清理部分笔迹后继续。');
        break;
      }
      const previous = points[points.length - 1];
      if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 0.5) points.push(point);
    }
    if (
      current.kind === 'draw' &&
      Math.hypot(event.clientX - current.held.x, event.clientY - current.held.y) > 3
    ) {
      current.held = { x: event.clientX, y: event.clientY };
      window.clearTimeout(current.timer);
      current.timer = window.setTimeout(hold, HOLD_MS);
    }
    paintActive();
    refreshGlass(event);
  };
  const finish = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = active.current;
    if (current?.pointerId !== event.pointerId) return;
    const result = settle();
    onWritingChange(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (result) commit(result.before, result.after);
    clearLive();
    updateEraserCursor();
    if (current.kind === 'lasso') select(selectInk(draft.current.strokes, current.points));
  };

  const select = (strokes: InkStroke[]) =>
    setSelection(strokes.length ? { strokes, box: inkBox(strokes) } : null);
  /** Replace the selected strokes in place and keep the result selected. */
  const editSelection = (edit: (stroke: InkStroke) => InkStroke) => {
    if (!selection) return;
    const chosen = new Set(selection.strokes);
    const edited: InkStroke[] = [];
    const before = draft.current.strokes;
    commit(
      before,
      before.map((stroke) => {
        if (!chosen.has(stroke)) return stroke;
        const next = edit(stroke);
        edited.push(next);
        return next;
      }),
    );
    clearLive();
    select(edited);
  };
  const previewSelection = (transform: InkTransform | null) => {
    if (!selection) return;
    const { strokes } = draft.current;
    if (!transform) {
      paint({ strokes });
      clearLive();
      return;
    }
    paint({ strokes, hidden: new Set(selection.strokes) });
    paintLive((context) => paintTransformed(context, selection.strokes, selection.box, transform));
  };
  const copySelection = () => {
    if (!selection) return;
    const before = draft.current.strokes;
    if (countPoints(before) + countPoints(selection.strokes) > MAX_INK_POINTS) {
      setError('这一页的笔迹已达到上限，请清理部分笔迹后继续。');
      return;
    }
    const { box } = selection;
    const shift = copyOffset(box, sheet);
    const copies = selection.strokes.map((stroke) => transformInk(stroke, box, shift));
    commit(before, [...before, ...copies]);
    select(copies);
  };
  const deleteSelection = () => {
    if (!selection) return;
    const chosen = new Set(selection.strokes);
    const before = draft.current.strokes;
    commit(
      before,
      before.filter((stroke) => !chosen.has(stroke)),
    );
    deselect();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    event.stopPropagation();
    if (disabled || active.current) return;
    const command = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (command && (key === 'z' || key === 'y')) {
      event.preventDefault();
      step(key === 'y' || event.shiftKey ? 'redo' : 'undo');
    } else if (selection && (key === 'backspace' || key === 'delete')) {
      event.preventDefault();
      deleteSelection();
    } else if (selection && key === 'escape') deselect();
  };
  const pickTool = (next: InkTool) => {
    if (active.current) return;
    // Tapping the tool in hand shows or hides its options.
    if (!notebook && next === tool) setCollapsed(!collapsed);
    deselect();
    setTool(next);
  };
  const scale = (paperWidth * zoom) / INK_WIDTH;
  const canEditInk = page.strokes.length > 0 && !writing;
  const pageActions = {
    canClear: canEditInk,
    canSelect: canEditInk,
    onClear: () => commit(draft.current.strokes, []),
    onSelectAll: () => {
      const strokes = settleErasers(draft.current.strokes);
      draft.current = { ...draft.current, strokes };
      paint({ strokes });
      select(strokes);
    },
  };
  return (
    <section
      className="ink-panel"
      aria-label={label}
      data-printed={underlay ? true : undefined}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {!notebook && (
        <InkMainBar
          tool={tool}
          disabled={disabled}
          steps={steps}
          zoom={zoom}
          onTool={pickTool}
          onUndo={() => step('undo')}
          onRedo={() => step('redo')}
          onZoom={zoomBy}
          onResetZoom={resetView}
        />
      )}
      <div ref={panelRef} className="ink-stage">
        {notebook ? (
          <>
            <SheetInkToolbar
              tool={tool}
              palette={palette}
              onTool={pickTool}
              disabled={disabled || writing}
              actions={
                <StrokeActions
                  undo={!disabled && steps.undo}
                  redo={!disabled && steps.redo}
                  undoStroke={() => step('undo')}
                  redoStroke={() => step('redo')}
                />
              }
              {...pageActions}
            />
            <fieldset className="ink-mainbar ink-note-zoom" disabled={disabled}>
              <InkZoom zoom={zoom} onZoom={zoomBy} onResetZoom={resetView} />
            </fieldset>
          </>
        ) : (
          <fieldset
            ref={toolbarRef}
            className={`ink-tools ${dragging ? 'is-dragging' : ''} ${collapsed ? 'is-collapsed' : ''}`}
            style={toolbarStyle}
            data-corner={corner}
            disabled={disabled}
            aria-label={collapsed ? '工具选项（已收起）' : '工具选项'}
          >
            <canvas
              ref={glassRef}
              className="ink-glass-surface"
              aria-hidden="true"
              hidden={collapsed}
            />
            <button
              ref={marbleButtonRef}
              type="button"
              className="ink-marble-button"
              hidden={!collapsed}
              aria-label="展开工具选项"
              aria-expanded={false}
              title="点击展开；拖动移动；方向键吸附边角"
              {...handleProps}
              onClick={(event) => {
                if (!consumeDragClick(event)) toggleCollapsed(false);
              }}
            >
              <img src={marblePen} alt="" draggable={false} />
            </button>
            {!collapsed ? (
              <>
                <button
                  type="button"
                  className="ink-toolbar-grip"
                  aria-label="拖动工具选项"
                  title="拖动后吸附到边角，也可用方向键调整"
                  {...handleProps}
                >
                  <GripVertical size={18} />
                </button>
                <InkOptions
                  tool={tool}
                  settings={settings}
                  {...pageActions}
                  onSettings={palette.onSettings}
                />
                <button
                  ref={collapseButtonRef}
                  type="button"
                  className="ink-icon-button ink-collapse"
                  aria-label="收起工具选项"
                  aria-expanded={true}
                  title="收起"
                  onClick={() => toggleCollapsed(true)}
                >
                  <ChevronDown size={18} strokeWidth={1.7} />
                </button>
              </>
            ) : null}
          </fieldset>
        )}
        <div
          ref={areaRef}
          className="ink-paper-area"
          role="region"
          aria-label="可缩放手写画布，双指缩放，单指移动"
          tabIndex={0}
          {...navigationProps}
        >
          {underlay && (
            <div className="ink-underlay" style={paperStyle}>
              {underlay}
            </div>
          )}
          <div
            ref={paperRef}
            className="ink-paper"
            data-paper={underlay ? undefined : (page.paper ?? 'lined')}
            style={paperStyle}
          />
          <canvas ref={inkRef} className="ink-layer" aria-hidden="true" />
          <canvas
            ref={liveRef}
            className={`ink-layer is-live is-${tool}`}
            role="img"
            aria-label="手写画布"
            onPointerEnter={trackEraserCursor}
            onPointerLeave={() => {
              eraserPosition.current = null;
              updateEraserCursor();
            }}
            onPointerDown={begin}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
          />
          {selection && !disabled ? (
            <InkSelection
              key={`${selection.box.left}:${selection.box.top}:${selection.box.right}:${selection.strokes.length}`}
              strokes={selection.strokes}
              box={selection.box}
              sheet={sheet}
              toArea={({ x, y }) => ({ x: x * scale + view.x, y: y * scale + view.y })}
              toPage={(event) => {
                const rect = paperRef.current!.getBoundingClientRect();
                return {
                  x: ((event.clientX - rect.left) / rect.width) * INK_WIDTH,
                  y: ((event.clientY - rect.top) / rect.height) * pageHeight,
                };
              }}
              areaWidth={paperWidth + 16}
              topRoom={topRoom}
              onPreview={previewSelection}
              onCommit={(transform) =>
                editSelection((stroke) => transformInk(stroke, selection.box, transform))
              }
              onCopy={copySelection}
              onColor={(color) => {
                const all = selection.strokes.every((stroke) => stroke.tool === 'highlighter');
                editSelection((stroke) =>
                  all || stroke.tool === 'pen' ? { ...stroke, color } : stroke,
                );
              }}
              onDelete={deleteSelection}
            />
          ) : null}
          <div ref={eraserCursor} className="ink-eraser-cursor" aria-hidden="true" hidden />
        </div>
      </div>
      {error ? (
        <p role="alert" className="native-problem-practice-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
