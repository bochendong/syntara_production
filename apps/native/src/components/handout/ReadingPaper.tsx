import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { SpeedUpCover, SpeedUpRunning, type SpeedUpLayout } from './SpeedUpPages';
import { bindPracticeFields } from '../problem-bank/practice-fields';
import { bindWordZoom } from '../word-zoom';
import { paperSheets, type NotePage } from '../../data/paper-ink';
import { readAnswerSize } from '../../../../../lib/word-answer-size';
import { practicePages } from '../../data/handout-layout';
import { InkRegion } from '../InkRegion';
import { PaperBackground } from '../WordPageMenu';
import type { PaperPage } from '../word-paper';
import { alignDerivations } from '../lesson-math';
import { pageGap, readingGrid, readingView } from './reading-layout';
import '../word-lesson.css';

type ReaderPaper = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  layout?: SpeedUpLayout;
  speedUp?: boolean;
  multiPage?: boolean;
};

// Keep the original page IDs for notes and ink. Continuations belong to
// the same source sheet and precede any personal pages attached to it.
function readingSheets(continuations: number[], notes: NotePage[]) {
  let printed = 0;
  return paperSheets(continuations.length, notes).flatMap(({ source, id }) => {
    const count = id ? 0 : continuations[source - 1];
    return Array.from({ length: count + 1 }, (_, part) => ({
      source,
      id,
      part,
      more: part < count,
      printed: id ? 0 : ++printed,
    }));
  });
}

// Reserve the actual empty form, including the teacher's code, any images,
// and the rows of a table. A draft can already be present on first mount.
const emptyHeights = new WeakMap<HTMLElement, number>();
function responseOpening(unit: HTMLElement, height: number) {
  const { kind, empty, starterLines } = unit.dataset;
  if (!kind || kind === 'choice') return;
  if (empty && !unit.matches(':focus-within')) emptyHeights.set(unit, height);
  const measured = emptyHeights.get(unit);
  if (measured) return measured;
  // When restoring directly into a draft, allow space for the original
  // editor chrome and starter rows even before the empty form has rendered.
  if (kind === 'code') return Math.max(290, 163 + Number(starterLines || 0) * 20);
  return 180;
}
// All views share one auto-sized row. Measure that row without the spare
// space the sheet gives an editor. Keep the original opening when reviewing.
function responseSize(unit: HTMLElement, height: number) {
  if (!unit.dataset.kind) return { height };
  return {
    height,
    reserve: unit.dataset.panel === 'memory' ? undefined : responseOpening(unit, height),
  };
}

function paginate(
  el: HTMLElement,
  p: ReaderPaper,
  notes: NotePage[],
  capacity: number,
  alignGrid: boolean,
) {
  // Capture the actual screen position before temporarily removing the
  // page heights. Measuring an unpadded sheet as the anchor drifts on every
  // keystroke, even when the answer did not grow.
  // Bank keys and history only take space while open. A tall review can
  // move its whole subquestion to the next sheet. Keep the clicked heading
  // in place in both directions, including when Escape closes a review.
  const focused = document.activeElement;
  const active =
    focused?.closest<HTMLElement>('.wl-bank .hl-heading') ??
    focused?.closest('.hl-entry')?.closest<HTMLElement>('.hl-unit:not([data-review])');
  const pane = el.parentElement!;
  const anchor = active && el.contains(active) ? active.getBoundingClientRect().top : undefined;
  const units = Array.from(el.querySelectorAll<HTMLElement>('[data-unit]'));
  alignDerivations(units);
  const space = p.height - p.top - p.bottom;
  const step = p.height + pageGap;
  const ratio = el.getBoundingClientRect().width / parseFloat(el.style.width) || 1;
  el.toggleAttribute('data-measuring', true);
  const metrics = units.map((u) => {
    const height = u.getBoundingClientRect().height / ratio;
    const answerSize = readAnswerSize(u.dataset.answerSize);
    const box =
      answerSize && answerSize !== 'auto' && u.querySelector<HTMLElement>(':scope > .hl-box');
    return {
      answerSize,
      // The preset measures the answer frame, excluding the gap above it.
      outside: box ? height - box.getBoundingClientRect().height / ratio : 0,
      panel: u.dataset.panel as 'written' | 'program' | 'control' | 'review' | 'memory' | undefined,
      ...responseSize(u, height),
      choice: u.closest<HTMLElement>('[data-question]')?.dataset.question,
      prose: u.dataset.prose,
      keep: !!u.dataset.keep,
      page: !!u.dataset.page,
      subquestion: u.hasAttribute('data-subquestion'),
      fillPageEnd: u.hasAttribute('data-fill-page-end'),
      bankProgram: u.hasAttribute('data-bank-program'),
      // Suppress the space before the first line on a new sheet.
      lift: u.classList.contains('wl-plot')
        ? Math.max(0, p.top - 64)
        : u.dataset.prose
          ? parseFloat(u.style.paddingTop) || 0
          : 0,
    };
  });
  el.removeAttribute('data-measuring');
  const { starts, heights, continuations } = practicePages(metrics, space, step);
  const sheets = readingSheets(continuations, notes);
  const grid = readingGrid(p, sheets, capacity);
  const origins = grid.cells.filter((_, i) => !sheets[i].id && !sheets[i].part);
  let used = 0,
    source = 0;
  for (const [i, unit] of units.entries()) {
    if (metrics[i].panel) unit.style.setProperty('--hl-height', heights[i] + 'px');
    if (metrics[i].fillPageEnd)
      unit.toggleAttribute('data-page-end', i === units.length - 1 || starts.has(i + 1));
    const split = i > 0 && starts.has(i);
    const lift = starts.has(i) ? metrics[i].lift : 0;
    if (split) source++;
    const origin = origins[source];
    unit.dataset.inkPage = String(source + 1);
    const gap = split ? origin.top - origins[source - 1].top - used : 0;
    used = (split ? 0 : used) - lift;
    if (grid.columns > 1) {
      const block = unit.closest<HTMLElement>('.wl-response-unit') ?? unit;
      block.style.setProperty('--unit-top', origin.top + p.top + used + 'px');
      block.style.setProperty('--unit-left', origin.left + p.left + 'px');
      unit.style.marginTop = '0px';
    } else unit.style.marginTop = gap - lift + 'px';
    used += heights[i];
  }
  el.style.minHeight = grid.height + 'px';
  // Read the finished frames together, in page coordinates. Never resize the
  // fields to fit the ruling: that would also move handwriting and page breaks.
  const rows: number[][] = [];
  if (alignGrid) {
    const top = el.getBoundingClientRect().top;
    const firstSheets = sheets.flatMap((s, i) => (!s.id && !s.part ? [i] : []));
    for (const unit of units) {
      if (!unit.hasAttribute('data-fill-page-end') || unit.hasAttribute('data-memory')) continue;
      const box = unit.querySelector(':scope > .hl-box')?.getBoundingClientRect();
      if (!box?.height) continue;
      const first = firstSheets[Number(unit.dataset.inkPage) - 1];
      // A long answer can end on a continuation in the same column.
      for (const y of [(box.top - top) / ratio + 0.5, (box.bottom - top) / ratio - 0.5]) {
        const relative = y - grid.cells[first].top;
        const part = Math.floor(relative / step);
        const row = Math.round((relative - part * step) * 2) / 2;
        if (part < 0 || part > continuations[sheets[first].source - 1] || row > p.height) continue;
        (rows[first + part] ??= []).push(row);
      }
    }
  }
  if (active && anchor !== undefined) {
    const delta = active.getBoundingClientRect().top - anchor;
    if (Math.abs(delta) > 1) pane.scrollTop += delta;
  }
  return { continuations: continuations.length ? continuations : [0], rows };
}
// Moving a floating toolbar's clearance into scrollable padding must not
// change fit-page zoom or the threshold for advancing the current page.
const paperHeight = (pane: HTMLElement) =>
  pane.clientHeight - (parseFloat(getComputedStyle(pane).getPropertyValue('--wl-tool-inset')) || 0);
const hasPaperArea = (pane: HTMLElement) => pane.clientWidth > 0 && paperHeight(pane) > 44;

export type PageState = {
  index: number;
  count: number;
  scale: number;
  columns?: number;
  rows?: readonly number[];
};
export type ReadingControls = {
  page: PageState;
  onPage: (state: PageState) => void;
  zoom: number;
  setZoom: (value: number) => void;
  course: string;
  courseTitle?: string;
};
export function ReadingPaper({
  refreshPageRef,
  paper: p,
  background,
  notes,
  filename,
  runningTitle,
  course,
  courseTitle,
  zoom,
  page,
  onPage,
  setZoom,
  children,
}: ReadingControls & {
  refreshPageRef: RefObject<((requested?: number) => void) | null>;
  paper: ReaderPaper;
  background?: PaperPage['paper'];
  notes: NotePage[];
  filename: string;
  runningTitle?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [continuations, setContinuations] = useState([0]);
  const alignGrid = !!background && background !== 'blank' && background !== 'cornell';
  const [answerRows, setAnswerRows] = useState<number[][]>([]);
  const sheets = useMemo(() => readingSheets(continuations, notes), [continuations, notes]);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const { scale, capacity } = readingView(p, zoom, viewport);
  const grid = useMemo(() => readingGrid(p, sheets, capacity), [p, sheets, capacity]);
  const spread = grid.columns > 1;
  const previousScale = useRef(scale);
  useEffect(() => {
    const el = ref.current!;
    return bindWordZoom(
      el.parentElement!,
      {
        getZoom: () => previousScale.current * 100,
        setZoom: (value: number) => setZoom(value / 100),
      },
      true,
    );
  }, [setZoom]);
  const resumePage = useRef(page.index);
  // Shrinking the paper clamps scrollTop before the layout effect runs. Keep
  // the last visible offset in sheet coordinates so the last page stays put.
  const position = useRef(0);
  const previousZoom = useRef(zoom);
  const previousGrid = useRef(grid);
  const selection = useRef<{ index: number; scrollTop: number } | null>(null);
  useLayoutEffect(() => {
    const scroller = ref.current!.parentElement!;
    const factor = scale / previousScale.current;
    const wholePage = zoom < 0 && previousZoom.current !== zoom;
    const old = previousGrid.current;
    const reflow = grid.columns !== old.columns;
    previousGrid.current = grid;
    previousZoom.current = zoom;
    if (factor !== 1 || wholePage || reflow) {
      const top = grid.cells[page.index - 1]?.top ?? 0;
      if (wholePage) position.current = top;
      else if (reflow) {
        const offset = position.current - (old.cells[page.index - 1]?.top ?? 0);
        position.current = top + Math.max(0, offset);
      }
      scroller.scrollTop = position.current * scale;
      if (p.multiPage && (wholePage || reflow || selection.current))
        selection.current = { index: page.index, scrollTop: scroller.scrollTop };
      scroller.scrollLeft = Math.max(
        0,
        (scroller.scrollLeft + scroller.clientWidth / 2) * factor - scroller.clientWidth / 2,
      );
      previousScale.current = scale;
    }
  }, [scale, zoom, page.index, p.multiPage, grid]);
  const lecture = filename.match(/(?:lecture|lec|第)\s*0*(\d+)/i)?.[1];
  useLayoutEffect(() => {
    const el = ref.current!,
      scroller = el.parentElement!;
    const unbindFields = bindPracticeFields(el);
    // Workspace tabs remain mounted while hidden. Their zero dimensions
    // cannot be used to recompute page breaks, zoom or the reading position.
    const visible = () => hasPaperArea(scroller);
    function layout() {
      if (!visible()) return;
      const { continuations: next, rows } = paginate(el, p, notes, capacity, alignGrid);
      if (alignGrid)
        setAnswerRows((current) =>
          JSON.stringify(current) === JSON.stringify(rows) ? current : rows,
        );
      setContinuations((current) =>
        current.length === next.length && next.every((n, i) => n === current[i]) ? current : next,
      );
    }
    function measure() {
      if (!visible()) return;
      if (zoom <= 0 || p.multiPage) {
        const width = scroller.clientWidth,
          height = paperHeight(scroller);
        setViewport((v) => (v.width === width && v.height === height ? v : { width, height }));
      }
      layout();
    }
    const resize = new ResizeObserver(measure);
    function observe() {
      resize.disconnect();
      resize.observe(scroller);
      // A full-page frame masks the natural size of a reference while its
      // diagram or image loads. Repack once that inner height settles.
      for (const u of el.querySelectorAll('[data-unit], .hl-entry > .hl-review')) resize.observe(u);
      // Fit the new paper before its first paint instead of flashing at 100% on each turn.
      measure();
    }
    // A full-height frame can mask a shrinking field from ResizeObserver.
    // Only remeasure after a line-height change or a panel switch.
    let pending = 0;
    const schedule = () => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        layout();
      });
    };
    function edit(event: Event) {
      const field = event.target;
      if (field instanceof HTMLTextAreaElement && field.closest('.hl-unit')) schedule();
    }
    el.addEventListener('input', edit, true);
    const observer = new MutationObserver((changes) => {
      // Frame labels and vector ink never add layout units.
      if (
        changes.some((change) =>
          [...change.addedNodes, ...change.removedNodes].some(
            (n) =>
              n instanceof Element &&
              (n.hasAttribute('data-unit') || n.querySelector('[data-unit]')),
          ),
        )
      )
        observe();
      else if (
        changes.some(({ target }) => target instanceof Element && target.closest('.hl-unit'))
      )
        schedule();
    });
    observer.observe(el, { childList: true, subtree: true });
    observe();
    // A reader remount (edit, then read, or a change of audience) should
    // preserve the page. Later zoom changes use the precise scroll offset.
    if (resumePage.current > 1) {
      position.current = (resumePage.current - 1) * (p.height + pageGap);
      scroller.scrollTop = position.current * previousScale.current;
      resumePage.current = 1;
    }
    return () => {
      cancelAnimationFrame(pending);
      unbindFields();
      el.removeEventListener('input', edit, true);
      resize.disconnect();
      observer.disconnect();
    };
  }, [p, zoom, notes, capacity, spread, scale, alignGrid]);
  useEffect(() => {
    const el = ref.current!,
      scroller = el.parentElement!;
    const { columns, rows } = grid;
    const count = rows.length;
    function update(requested?: number) {
      const height = paperHeight(scroller);
      if (!scroller.clientWidth || height <= 44) return;
      position.current = scroller.scrollTop / scale;
      // A jump may target the right page or a row already fully visible.
      // Keep that exact page until the user actually scrolls away.
      if (requested) selection.current = { index: requested, scrollTop: scroller.scrollTop };
      if (selection.current && selection.current.scrollTop !== scroller.scrollTop)
        selection.current = null;
      const step = (p.height + pageGap) * scale;
      const inset = Math.min(height * 0.36, step * 0.5);
      const row = Math.max(
        0,
        Math.min(rows[count - 1], Math.floor((scroller.scrollTop + inset) / step)),
      );
      const current = rows[page.index - 1] === row ? page.index : rows.indexOf(row) + 1;
      const index = Math.min(count, selection.current?.index ?? current);
      if (
        index !== page.index ||
        count !== page.count ||
        scale !== page.scale ||
        (p.multiPage && rows !== page.rows)
      )
        onPage({ index, count, scale, ...(p.multiPage && { columns, rows }) });
    }
    function selectSheet(event: PointerEvent) {
      const bounds = el.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / scale;
      const y = (event.clientY - bounds.top) / scale;
      const index = grid.cells.findIndex(
        ({ left, top }) => x >= left && x < left + p.width && y >= top && y < top + p.height,
      );
      if (index >= 0) update(index + 1);
    }
    const sync = () => update();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    ro.observe(scroller);
    refreshPageRef.current = update;
    scroller.addEventListener('scroll', sync);
    if (columns > 1) el.addEventListener('pointerdown', selectSheet, true);
    update();
    return () => {
      refreshPageRef.current = null;
      ro.disconnect();
      scroller.removeEventListener('scroll', sync);
      el.removeEventListener('pointerdown', selectSheet, true);
    };
  }, [p, onPage, page, scale, refreshPageRef, grid]);
  return (
    <div
      ref={ref}
      className="wl-pages"
      data-stationery={background ? '' : undefined}
      data-spread={spread || undefined}
      data-speed-up-reading={p.speedUp || undefined}
      data-speed-up={!!p.layout || undefined}
      style={{
        ['--wl-scale' as string]: scale,
        ['--wl-left' as string]: p.left + 'px',
        ['--wl-right' as string]: p.right + 'px',
        ['--wl-step-limit' as string]: Math.max(64, p.height - p.top - p.bottom - 160) + 'px',
        ['--unit-width' as string]: p.width - p.left - p.right + 'px',
        width: grid.width,
        minHeight: grid.height,
        zoom: scale,
        padding: [p.top, p.right, p.bottom, p.left].map((v) => v + 'px').join(' '),
        background: spread
          ? 'transparent'
          : 'repeating-linear-gradient(white 0 ' +
            p.height +
            'px,#edf0f4 ' +
            p.height +
            'px ' +
            (p.height + pageGap) +
            'px)',
      }}
    >
      {(spread || background) &&
        grid.cells.map(({ top, left }, i) => (
          <div
            key={'paper-' + i}
            className="wl-page-background"
            aria-hidden="true"
            style={{ top, left, width: p.width, height: p.height }}
          >
            {background && (
              <PaperBackground
                paper={background}
                width={p.width}
                height={p.height}
                answerGrid={
                  alignGrid
                    ? {
                        left: p.left + 0.5,
                        right: p.width - p.right - 0.5,
                        rows: answerRows[i] ?? [],
                      }
                    : undefined
                }
              />
            )}
          </div>
        ))}
      {sheets.map(
        ({ more, printed }, i) =>
          more && (
            <div
              key={'seam-' + printed}
              className="hl-sheet-seam"
              aria-hidden="true"
              style={{
                top: grid.cells[i].top + p.height - 1,
                left: grid.cells[i].left,
                width: p.width,
              }}
            />
          ),
      )}
      {sheets.map(({ source, id, part }, i) => (
        <div
          className="word-ink-sheet"
          key={id || 'ink-' + source + '-' + part}
          data-source={source}
          data-row={grid.cells[i].row}
          data-column={grid.cells[i].column}
          data-continuation={part || undefined}
          data-note={id || undefined}
          style={{
            top: grid.cells[i].top,
            left: grid.cells[i].left,
            width: p.width,
            height: p.height,
          }}
        >
          <InkRegion
            anchor={id ? 'note:' + id : 'page:' + source + (part ? ':part:' + part : '')}
            page={source}
          >
            {id && <span className="ink-note-label">第 {source} 页 · 演算</span>}
          </InkRegion>
        </div>
      ))}
      {p.layout &&
        sheets.map(
          ({ source, id, part, more, printed }, index) =>
            !id &&
            !(part && more) && (
              <div
                key={'band-' + source + '-' + part}
                className="wl-sheet-art"
                style={{
                  top: grid.cells[index].top,
                  height: p.height,
                  clipPath: more
                    ? 'inset(0 0 ' + p.bottom + 'px)'
                    : part
                      ? 'inset(' + p.top + 'px 0 0)'
                      : undefined,
                }}
              >
                {source === 1 && p.layout?.cover ? (
                  <SpeedUpCover layout={p.layout!} />
                ) : (
                  <SpeedUpRunning layout={p.layout!} page={printed} />
                )}
              </div>
            ),
        )}
      {!p.layout &&
        p.top >= 52 &&
        sheets.map(
          ({ id, part }, n) =>
            !id &&
            !part && (
              <div
                className="wl-running"
                key={'page-' + n}
                aria-hidden="true"
                style={{
                  top: grid.cells[n].top + Math.min(20, p.top - 43),
                  left: grid.cells[n].left + p.left,
                  right: grid.width - p.width - grid.cells[n].left + p.right,
                }}
              >
                <strong>{course}</strong>
                {courseTitle && courseTitle !== course && <span>{courseTitle}</span>}
                <em>
                  {runningTitle ??
                    (lecture
                      ? 'LECTURE ' + lecture.padStart(2, '0')
                      : filename.replace(/\.docx$/i, ''))}
                </em>
              </div>
            ),
        )}
      {children}
    </div>
  );
}
