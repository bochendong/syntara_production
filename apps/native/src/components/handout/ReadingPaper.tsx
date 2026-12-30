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
import { alignDerivations } from '../lesson-math';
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

function paginate(el: HTMLElement, p: ReaderPaper, notes: NotePage[]) {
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
  const step = p.height + 20;
  const ratio = el.getBoundingClientRect().width / p.width || 1;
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
  const extra = new Map<number, number>();
  for (const note of notes) extra.set(note.source, (extra.get(note.source) ?? 0) + 1);
  let used = 0,
    pages = 1;
  for (const [i, unit] of units.entries()) {
    if (metrics[i].panel) unit.style.setProperty('--hl-height', heights[i] + 'px');
    const split = i > 0 && starts.has(i);
    const lift = starts.has(i) ? metrics[i].lift : 0;
    unit.style.marginTop =
      (split ? (1 + continuations[pages - 1] + (extra.get(pages) ?? 0)) * step - used : 0) -
      lift +
      'px';
    if (split) pages++;
    unit.dataset.inkPage = String(pages);
    used = (split ? 0 : used) - lift;
    used += heights[i];
  }
  el.style.minHeight = readingSheets(continuations, notes).length * step - 20 + 'px';
  if (active && anchor !== undefined) {
    const delta = active.getBoundingClientRect().top - anchor;
    if (Math.abs(delta) > 1) pane.scrollTop += delta;
  }
  return continuations;
}
// A collapsed viewport still reports its 22px top and bottom padding.
const hasPaperArea = (pane: HTMLElement) => pane.clientWidth > 0 && pane.clientHeight > 44;

export type PageState = { index: number; count: number; scale: number };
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
  refreshPageRef: RefObject<(() => void) | null>;
  paper: ReaderPaper;
  notes: NotePage[];
  filename: string;
  runningTitle?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [continuations, setContinuations] = useState([0]);
  const sheets = useMemo(() => readingSheets(continuations, notes), [continuations, notes]);
  const [fit, setFit] = useState(1);
  const scale = zoom > 0 ? zoom : fit;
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
  useLayoutEffect(() => {
    const scroller = ref.current!.parentElement!;
    const factor = scale / previousScale.current;
    const wholePage = zoom === -1 && previousZoom.current !== zoom;
    previousZoom.current = zoom;
    if (factor !== 1 || wholePage) {
      if (wholePage) position.current = (page.index - 1) * (p.height + 20);
      scroller.scrollTop = position.current * scale;
      scroller.scrollLeft = Math.max(
        0,
        (scroller.scrollLeft + scroller.clientWidth / 2) * factor - scroller.clientWidth / 2,
      );
      previousScale.current = scale;
    }
  }, [scale, zoom, page.index, p.height]);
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
      const next = paginate(el, p, notes);
      setContinuations((current) =>
        current.length === next.length && next.every((n, i) => n === current[i]) ? current : next,
      );
    }
    const resize = new ResizeObserver(() => {
      if (!visible()) return;
      const width = (scroller.clientWidth - 24) / p.width;
      const height = (scroller.clientHeight - 42) / p.height;
      setFit(Math.max(0.3, Math.min(1, width, zoom === -1 ? height : Infinity)));
      layout();
    });
    function observe() {
      resize.disconnect();
      resize.observe(scroller);
      // A full-page frame masks the natural size of a reference while its
      // diagram or image loads. Repack once that inner height settles.
      for (const u of el.querySelectorAll('[data-unit], .hl-entry > .hl-review')) resize.observe(u);
      layout();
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
      position.current = (resumePage.current - 1) * (p.height + 20);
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
  }, [p, zoom, notes]);
  useEffect(() => {
    const el = ref.current!,
      scroller = el.parentElement!;
    function update() {
      if (!hasPaperArea(scroller)) return;
      position.current = scroller.scrollTop / scale;
      const count = Math.max(
        1,
        Math.round((parseFloat(el.style.minHeight || '0') + 20) / (p.height + 20)),
      );
      const index = Math.min(
        count,
        Math.max(
          1,
          1 +
            Math.floor(
              (scroller.scrollTop + scroller.clientHeight * 0.36) / ((p.height + 20) * scale),
            ),
        ),
      );
      if (index !== page.index || count !== page.count || scale !== page.scale)
        onPage({ index, count, scale });
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    ro.observe(scroller);
    refreshPageRef.current = update;
    scroller.addEventListener('scroll', update);
    update();
    return () => {
      refreshPageRef.current = null;
      ro.disconnect();
      scroller.removeEventListener('scroll', update);
    };
  }, [p, onPage, page, scale, refreshPageRef]);
  return (
    <div
      ref={ref}
      className="wl-pages"
      data-speed-up-reading={p.speedUp || undefined}
      data-speed-up={!!p.layout || undefined}
      style={{
        ['--wl-scale' as string]: scale,
        ['--wl-left' as string]: p.left + 'px',
        ['--wl-right' as string]: p.right + 'px',
        ['--wl-step-limit' as string]: Math.max(64, p.height - p.top - p.bottom - 160) + 'px',
        width: p.width,
        zoom: scale,
        padding: [p.top, p.right, p.bottom, p.left].map((v) => v + 'px').join(' '),
        background:
          'repeating-linear-gradient(white 0 ' +
          p.height +
          'px,#edf0f4 ' +
          p.height +
          'px ' +
          (p.height + 20) +
          'px)',
      }}
    >
      {sheets.map(
        ({ more, printed }, i) =>
          more && (
            <div
              key={'seam-' + printed}
              className="hl-sheet-seam"
              aria-hidden="true"
              style={{ top: i * (p.height + 20) + p.height - 1 }}
            />
          ),
      )}
      {sheets.map(({ source, id, part }, i) => (
        <div
          className="word-ink-sheet"
          key={id || 'ink-' + source + '-' + part}
          data-source={source}
          data-continuation={part || undefined}
          data-note={id || undefined}
          style={{ top: i * (p.height + 20), height: p.height }}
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
                  top: index * (p.height + 20),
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
                  top: n * (p.height + 20) + Math.min(20, p.top - 43),
                  left: p.left,
                  right: p.right,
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
