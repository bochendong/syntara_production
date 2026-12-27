import type { SuperDocInstance } from '@superdoc/react';
import { examPaper } from '../problem-bank/ut/paper-size';
import { MIN_EXAM_ZOOM } from '../word-zoom';

export type ExamView = 'width' | 'page' | 'manual' | 'multiple';
const gap = 8;

// Word stores 15 twips per CSS pixel. Calculate sizes once for the entire
// paper, including the placeholders for parts which have not mounted yet.
export function paperLayout(
  width: number,
  height: number,
  count: number,
  mode: ExamView,
  percent?: number,
) {
  const across = ((width - 24) * 1500) / examPaper.width;
  const down = ((height - 32) * 1500) / examPaper.height;
  const fit =
    mode === 'width'
      ? Math.min(110, across)
      : Math.min(
          down,
          mode === 'multiple' ? (across - (gap * 1500) / examPaper.width) / 2 : across,
        );
  const zoom = Math.max(MIN_EXAM_ZOOM, percent ?? Math.floor(fit));
  const pageWidth = Math.ceil((examPaper.width * zoom) / 1500) + 2;
  const pageHeight = Math.ceil((examPaper.height * zoom) / 1500);
  const columns =
    mode === 'multiple'
      ? Math.min(count, Math.max(1, Math.floor((width - 16 + gap) / (pageWidth + gap))))
      : 1;
  return { zoom, pageWidth, pageHeight, columns };
}

// Keep the same part and the same point in it in view as preceding rows
// change size. A gesture can refine this to its exact pointer afterwards.
function arrange(paper: HTMLElement, layout: ReturnType<typeof paperLayout>, wholePage: boolean) {
  const { pageWidth, pageHeight, columns } = layout;
  const bounds = paper.getBoundingClientRect();
  const center = bounds.top + paper.clientHeight / 2;
  const atStart = paper.scrollTop === 0;
  const centerX = paper.scrollLeft + paper.clientWidth / 2;
  const horizontal = centerX / (paper.scrollWidth || 1);
  const parts = Array.from(paper.children);
  const visible = parts.filter((part) => {
    const rect = part.getBoundingClientRect();
    return rect.top < bounds.bottom && rect.bottom > bounds.top;
  });
  // In an overview the toolbar has focus. Remember which thumbnail was
  // selected when returning from a row of several pages to one column.
  const selected =
    visible.find((part) => part.matches(':focus-within')) ??
    (Number(paper.style.getPropertyValue('--exam-columns')) > columns
      ? visible.find((part) => part.hasAttribute('data-active'))
      : undefined);
  const anchor =
    selected ??
    visible.find((part) => part.getBoundingClientRect().bottom >= center) ??
    visible.at(-1);
  const before = anchor?.getBoundingClientRect();
  paper.style.setProperty('--exam-columns', String(columns));
  paper.style.setProperty(
    '--exam-cell',
    columns > 1 ? pageWidth + 'px' : 'max(100%, ' + pageWidth + 'px)',
  );
  paper.style.setProperty('--exam-page-height', pageHeight + 'px');
  if (paper.scrollWidth > paper.clientWidth)
    paper.scrollLeft = paper.scrollWidth * horizontal - paper.clientWidth / 2;
  if (anchor && before?.height && (!atStart || selected)) {
    const after = anchor.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (center - before.top) / before.height));
    // A fit command should reveal both edges, even if the user was
    // reading near the top of a large page. A slider keeps that line still.
    const shift =
      wholePage && after.height <= paper.clientHeight
        ? after.top + after.height / 2 - center
        : after.top - before.top + (after.height - before.height) * fraction;
    paper.scrollTop += shift;
  }
}

export function createExamZoom(onMode: (mode: ExamView) => void) {
  const editors = new Set<SuperDocInstance>();
  let paper: HTMLElement | undefined;
  let mode: ExamView = 'width';
  let value = 110;
  let applying = false;
  let width = 0;
  let height = 0;

  function apply(next: ExamView, percent?: number) {
    if (!paper || !width || !height) return;
    const layout = paperLayout(width, height, paper.childElementCount, next, percent);
    if (next !== mode) {
      mode = next;
      onMode(mode);
    }
    arrange(paper, layout, next === 'page' || (next === 'multiple' && percent === undefined));
    value = layout.zoom;
    applying = true;
    try {
      for (const editor of editors) if (editor.getZoom() !== value) editor.setZoom(value);
    } finally {
      applying = false;
    }
  }

  function setZoom(zoom: number) {
    if (!applying && Number.isFinite(zoom) && zoom > 0)
      apply(mode === 'multiple' ? 'multiple' : 'manual', zoom);
  }

  return {
    getZoom: () => value,
    setZoom,
    mount(viewport: HTMLElement) {
      paper = viewport;
      const measure = () => {
        width = viewport.clientWidth;
        height = viewport.clientHeight;
        apply(mode, mode === 'manual' || mode === 'multiple' ? value : undefined);
      };
      const observer = new ResizeObserver(measure);
      observer.observe(viewport);
      measure();
      return () => {
        observer.disconnect();
        paper = undefined;
      };
    },
    select(next: ExamView) {
      apply(next);
    },
    connect(editor: SuperDocInstance) {
      // SuperDoc's v2 renderer needs the real change after ready. An initial
      // percentage alone can leave the page painted at 100% on lazy mount.
      if (editor.getZoom() !== value) editor.setZoom(value);
      editors.add(editor);
      const changed = ({ zoom }: { zoom: number }) => setZoom(zoom);
      editor.on('zoomChange', changed);
      return () => {
        editor.off('zoomChange', changed);
        editors.delete(editor);
      };
    },
  };
}
