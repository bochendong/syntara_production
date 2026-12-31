import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointer,
} from 'react';
import type { LiveInk } from '../data/lesson-ink-live';
import { inkPoint, type InkEdit, type Mark } from '../data/paper-ink';
import type { InkBox } from '../lib/ink-stroke';
import {
  copyOffset,
  inkBox,
  recognizeInkShape,
  selectInk,
  straightLine,
  transformInk,
  type InkShape,
  type InkTransform,
  type InkXY,
} from '../lib/ink-edit';
import {
  erasePaper,
  markStroke,
  paperEdit,
  PAPER_NIB,
  strokeMark,
  type PaperSheet,
  type PaperStroke,
} from '../lib/paper-strokes';
import { InkSurface, PaperInk } from './PaperInk';
import { InkSelection } from './problem-bank/ink-selection';

const HOLD_MS = 550;

type Active = { pointer: number; sheet: PaperSheet; commit: (edit: InkEdit) => void } & (
  | {
      kind: 'draw';
      mark: Mark;
      held: InkXY;
      choice?: HTMLButtonElement;
      timer: number;
      shape?: InkShape['kind'];
    }
  | { kind: 'erase'; before: PaperStroke[]; after: PaperStroke[]; last: InkXY }
  | { kind: 'lasso'; loop: InkXY[] }
);

// In drawing mode a short tap still selects an option. A stroke over the
// same printed option belongs to the page, just like one in the margin.
function choiceAt(el: HTMLElement, x: number, y: number) {
  const paper = el.closest('.wl-pages');
  if (!paper || el.closest('[data-note]')) return;
  return document
    .elementsFromPoint(x, y)
    .find(
      (node): node is HTMLButtonElement =>
        node instanceof HTMLButtonElement &&
        node.matches('.native-problem-choice:enabled') &&
        paper.contains(node),
    );
}

function settle(active: Active) {
  if (active.kind === 'draw') {
    window.clearTimeout(active.timer);
    active.commit({ remove: [], add: [active.mark] });
  } else if (active.kind === 'erase')
    active.commit(paperEdit(active.before, active.after, active.sheet));
}

function IncomingInk({
  live,
  anchor,
  frame,
  visible,
}: {
  live: LiveInk;
  anchor: string;
  frame?: number;
  visible: Mark[];
}) {
  const [paths, setPaths] = useState<Mark[]>([]);
  useEffect(() => {
    const timers = new Map<string, number>();
    function receive(mark?: Mark) {
      if (!mark) {
        timers.forEach((timer) => window.clearTimeout(timer));
        timers.clear();
        setPaths([]);
        return;
      }
      if (mark.anchor !== anchor || mark.frame !== frame) return;
      window.clearTimeout(timers.get(mark.id));
      timers.set(
        mark.id,
        window.setTimeout(() => {
          timers.delete(mark.id);
          setPaths((old) => old.filter((m) => m.id !== mark.id));
        }, 4000),
      );
      setPaths((old) => [...old.filter((m) => m.id !== mark.id), mark]);
    }
    live.listeners.add(receive);
    return () => {
      live.listeners.delete(receive);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [live, anchor, frame]);
  // Retire previews as soon as the canonical stroke arrives, even if later erased.
  const pending = paths.filter(
    (m) => m.anchor === anchor && m.frame === frame && !visible.some((v) => v.id === m.id),
  );
  if (pending.length !== paths.length) setPaths(pending);
  return pending.length ? <InkSurface marks={pending} /> : null;
}

/** Ink written over a page, a figure or one frozen frame of an animation. */
export function InkRegion({
  anchor,
  frame,
  captureFrame,
  children,
  freeze,
  page,
  legacy,
  oldAnswer,
}: {
  /** Old answer-relative marks are still visible and erasable on the page. */
  oldAnswer?: boolean;
  page?: number;
  legacy?: boolean;
  anchor?: string;
  frame?: number;
  captureFrame?: () => number;
  children: ReactNode;
  freeze?: () => void;
}) {
  const { liveInk, ready, mode, settings, byAnchor, selection, commit, preview, select, beginPen } =
    useContext(PaperInk);
  const region = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const live = useRef<Active | null>(null);
  const [draft, setDraft] = useState<Mark>();
  function sketch(mark?: Mark) {
    setDraft(mark);
    if (mark && !(live.current?.kind === 'draw' && live.current.choice)) liveInk?.send?.(mark);
  }
  const [loop, circle] = useState<InkXY[]>();
  const [moving, shift] = useState<InkTransform | null>(null);
  useEffect(
    () => () => {
      if (!live.current) return;
      settle(live.current);
      live.current = null;
      preview();
    },
    [preview],
  );
  if (!anchor) return <>{children}</>;
  const visible = (byAnchor?.get(anchor) ?? []).filter((m) => m.frame === frame);

  const pointIn = (el: HTMLElement, event: { clientX: number; clientY: number }): InkXY => {
    const { clientX, clientY } = event;
    const { x, y } = inkPoint(el.getBoundingClientRect(), { clientX, clientY, pressure: 0 });
    return { x: x * el.offsetWidth, y: y * el.offsetHeight };
  };
  /** Ink under this region in its own px, with older notes that hang on single paragraphs. */
  function strokesOn(el: HTMLElement, sheet: PaperSheet) {
    const strokes = visible.map((mark) => markStroke(mark, sheet));
    if (!page) return strokes;
    const paper = el.getBoundingClientRect();
    const scale = sheet.width / paper.width;
    for (const part of el
      .closest('.wl-pages')
      ?.querySelectorAll<HTMLElement>('[data-legacy-ink]') ?? []) {
      const box = part.getBoundingClientRect();
      if (box.bottom < paper.top || box.top > paper.bottom) continue;
      const left = (box.left - paper.left) * scale;
      const top = (box.top - paper.top) * scale;
      for (const mark of byAnchor?.get(part.dataset.legacyInk!) ?? []) {
        if (mark.frame !== undefined) continue;
        const own = markStroke(mark, {
          width: box.width * scale,
          height: mark.anchor.startsWith('answer:') ? mark.height : box.height * scale,
        });
        const points = own.points.map((p) => ({ ...p, x: p.x + left, y: p.y + top }));
        const inside = (p: InkXY) =>
          p.x >= 0 && p.y >= 0 && p.x <= sheet.width && p.y <= sheet.height;
        if (points.some(inside))
          strokes.push({ ...own, points, ...(!points.every(inside) && { loose: true }) });
      }
    }
    return strokes;
  }
  const eraser = settings && {
    radius: (settings.eraser.width / 2) * PAPER_NIB,
    whole: settings.eraser.whole,
    highlighterOnly: settings.eraser.highlighterOnly,
  };
  function showRing(e?: ReactPointer<HTMLElement>) {
    const el = ring.current;
    if (!el) return;
    el.hidden = !e || (mode !== 'erase' && live.current?.kind !== 'erase');
    if (!e || el.hidden || !eraser) return;
    const { x, y } = pointIn(region.current!, e);
    Object.assign(el.style, {
      left: x + 'px',
      top: y + 'px',
      width: eraser.radius * 2 + 'px',
      height: eraser.radius * 2 + 'px',
    });
  }
  function eraseTo(active: Extract<Active, { kind: 'erase' }>, to: InkXY) {
    const after = erasePaper(active.after, active.last, to, eraser!);
    active.last = to;
    if (after === active.after) return;
    active.after = after;
    preview(paperEdit(active.before, after, active.sheet));
  }
  /** Resting the pen at the end of a line or outline tidies it into a shape. */
  function hold() {
    const active = live.current;
    if (active?.kind !== 'draw' || active.shape) return;
    const { sheet } = active;
    const shape = recognizeInkShape(markStroke(active.mark, sheet).points);
    if (!shape) return;
    active.shape = shape.kind;
    straighten(active, shape.points);
  }
  function straighten(active: Extract<Active, { kind: 'draw' }>, points: InkXY[]) {
    const { width, height } = active.sheet;
    const unit = (value: number) => Math.max(0, Math.min(1, value));
    active.mark = {
      ...active.mark,
      shape: true,
      points: points.map(({ x, y }) => ({
        x: unit(x / width),
        y: unit(y / height),
        pressure: 0.5,
      })),
    };
    sketch(active.mark);
  }

  function down(e: ReactPointer<HTMLDivElement>) {
    // Button 5 is the eraser end of a stylus.
    const flipped = e.button === 5;
    if (
      legacy ||
      !ready ||
      !settings ||
      !e.isPrimary ||
      (e.button !== 0 && !flipped) ||
      live.current ||
      e.pointerType === 'touch' ||
      (!mode && e.pointerType !== 'pen')
    )
      return;
    if ((e.target as Element).closest('button,select,[data-ink-grab]')) return;
    if ((e.target as Element).closest('input')) return;
    e.stopPropagation();
    const el = e.currentTarget;
    const start = inkPoint(el.getBoundingClientRect(), e);
    e.preventDefault();
    if (!mode) beginPen?.();
    freeze?.();
    const sheet: PaperSheet = {
      anchor: anchor!,
      page: page ?? (Number(el.closest<HTMLElement>('[data-unit]')?.dataset.inkPage) || undefined),
      width: el.offsetWidth,
      height: el.offsetHeight,
    };
    const at = { x: start.x * sheet.width, y: start.y * sheet.height };
    const session = { pointer: e.pointerId, sheet, commit };
    const using = flipped ? 'erase' : (mode ?? 'pen');
    el.setPointerCapture(e.pointerId);
    select();
    if (using === 'lasso') {
      live.current = { ...session, kind: 'lasso', loop: [at] };
      return;
    }
    if (using === 'erase') {
      const strokes = strokesOn(el, sheet);
      live.current = { ...session, kind: 'erase', before: strokes, after: strokes, last: at };
      eraseTo(live.current, at);
      showRing(e);
      return;
    }
    const { pen, highlighter } = settings;
    const mark: Mark = {
      id: crypto.randomUUID(),
      scope: '',
      ...sheet,
      frame: captureFrame?.() ?? frame,
      points: [start],
      created: performance.timeOrigin + e.timeStamp,
      ...(using === 'pen'
        ? { tool: 'pen', pen: pen.kind, color: pen.color, size: pen.width * PAPER_NIB }
        : { tool: 'marker', color: highlighter.color, size: highlighter.width * PAPER_NIB }),
    };
    live.current = {
      ...session,
      kind: 'draw',
      mark,
      held: { x: e.clientX, y: e.clientY },
      choice: page && using === 'pen' ? choiceAt(el, e.clientX, e.clientY) : undefined,
      timer: window.setTimeout(hold, HOLD_MS),
    };
    sketch(mark);
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    if (e.pointerType !== 'touch') showRing(e);
    const a = live.current;
    if (!a || a.pointer !== e.pointerId) return;
    const el = e.currentTarget;
    const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const samples = coalesced.length ? coalesced : [e.nativeEvent];
    if (a.kind === 'erase') {
      for (const sample of samples) eraseTo(a, pointIn(el, sample));
      return;
    }
    if (a.kind === 'lasso') {
      a.loop = [...a.loop, ...samples.map((sample) => pointIn(el, sample))];
      circle(a.loop);
      return;
    }
    if (a.shape) {
      // A straightened line still follows the pen; closed shapes stay as drawn.
      if (a.shape === 'line')
        straighten(a, straightLine(markStroke(a.mark, a.sheet).points[0], pointIn(el, e)));
      return;
    }
    const rect = el.getBoundingClientRect();
    a.mark = {
      ...a.mark,
      points: [...a.mark.points, ...samples.map((sample) => inkPoint(rect, sample))],
    };
    if (Math.hypot(e.clientX - a.held.x, e.clientY - a.held.y) > 3) {
      a.choice = undefined;
      a.held = { x: e.clientX, y: e.clientY };
      window.clearTimeout(a.timer);
      a.timer = window.setTimeout(hold, HOLD_MS);
    }
    sketch(a.mark);
  }
  function end(e: ReactPointer<HTMLDivElement>) {
    const a = live.current;
    if (!a || a.pointer !== e.pointerId) return;
    live.current = null;
    if (
      a.kind === 'draw' &&
      a.choice &&
      e.type === 'pointerup' &&
      Math.hypot(e.clientX - a.held.x, e.clientY - a.held.y) <= 3 &&
      choiceAt(e.currentTarget, e.clientX, e.clientY) === a.choice
    ) {
      window.clearTimeout(a.timer);
      sketch();
      a.choice.click();
      return;
    }
    settle(a);
    sketch(undefined);
    circle(undefined);
    preview();
    showRing(e.pointerType === 'mouse' ? e : undefined);
    if (a.kind !== 'lasso') return;
    const el = e.currentTarget;
    const whole = strokesOn(el, a.sheet).filter((stroke) => !stroke.loose);
    const found = selectInk(whole, a.loop) as PaperStroke[];
    if (!found.length) return;
    shift(null);
    const unzoom = a.sheet.width / el.getBoundingClientRect().width;
    select({ frame, sheet: a.sheet, strokes: found, unzoom });
  }

  const picked =
    selection?.sheet.anchor === anchor && selection.frame === frame ? selection : undefined;
  /** Swap the selected ink for an edited version and keep that selected. */
  function change(strokes: PaperStroke[], copy = false) {
    if (!picked) return;
    const { sheet } = picked;
    const now = performance.timeOrigin + performance.now();
    const add = strokes.map((stroke) => ({
      ...strokeMark(stroke, sheet),
      ...(copy && { created: now }),
    }));
    commit({ remove: copy ? [] : picked.strokes.map((stroke) => stroke.mark), add });
    shift(null);
    preview();
    select(
      add.length ? { ...picked, strokes: add.map((mark) => markStroke(mark, sheet)) } : undefined,
    );
  }
  const transformed = (box: InkBox, transform: InkTransform) =>
    picked!.strokes.map((stroke) => transformInk(stroke, box, transform) as PaperStroke);
  const box = picked && inkBox(picked.strokes);

  return (
    <div
      ref={region}
      className="paper-region"
      data-pen={legacy ? undefined : mode}
      data-answer-ink={oldAnswer}
      data-ink-anchor={anchor}
      onClick={
        page && mode
          ? (e) => {
              if ((e.nativeEvent as PointerEvent).pointerType === 'touch')
                choiceAt(e.currentTarget, e.clientX, e.clientY)?.click();
            }
          : undefined
      }
      style={
        !oldAnswer
          ? undefined
          : { minHeight: visible.reduce((height, mark) => Math.max(height, mark.height), 0) }
      }
      data-paper-page={page}
      data-legacy-ink={legacy ? anchor : undefined}
      onPointerDownCapture={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onPointerLeave={() => showRing()}
    >
      {children}
      <InkSurface marks={draft ? [...visible, draft] : visible} />
      {liveInk && !legacy && (
        <IncomingInk live={liveInk} anchor={anchor} frame={frame} visible={visible} />
      )}
      {loop && (
        <svg className="paper-lasso" aria-hidden="true">
          <polygon points={loop.map(({ x, y }) => x + ',' + y).join(' ')} />
        </svg>
      )}
      {picked && box && moving && (
        <InkSurface
          marks={paperEdit([], picked.strokes, picked.sheet).add}
          style={{
            transformOrigin: `${box.left}px ${box.top}px`,
            transform: `translate(${moving.dx}px, ${moving.dy}px) scale(${moving.scale})`,
          }}
        />
      )}
      {picked && box && (
        <div className="ink-panel paper-selection">
          <InkSelection
            key={picked.strokes[0].mark.id}
            strokes={picked.strokes}
            box={box}
            sheet={picked.sheet}
            unzoom={picked.unzoom}
            areaWidth={picked.sheet.width}
            topRoom={0}
            toArea={(point) => point}
            toPage={(event) => pointIn(region.current!, event)}
            onPreview={(transform) => {
              if (!transform) preview();
              else if (!moving)
                preview({ remove: picked.strokes.map((stroke) => stroke.mark), add: [] });
              shift(transform);
            }}
            onCommit={(transform) => change(transformed(box, transform))}
            onCopy={() => change(transformed(box, copyOffset(box, picked.sheet)), true)}
            onColor={(color) => change(picked.strokes.map((stroke) => ({ ...stroke, color })))}
            onDelete={() => change([])}
          />
        </div>
      )}
      {mode && !legacy && <div ref={ring} className="ink-eraser-cursor" hidden />}
    </div>
  );
}
