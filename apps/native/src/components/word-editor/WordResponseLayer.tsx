import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SuperDocInstance } from '@superdoc/react';
import { answerBoxHeight, answerBoxInset, examPaper } from '../problem-bank/ut/paper-size';
import { continuationLayout } from './answer-continuation';
import { revealPracticeCaret } from '../problem-bank/practice-fields';
import type { AnswerProps, EditorRefs } from './types';

type PaintedCell = { node: HTMLElement; id: string };
// Only the standalone DOCX viewer has painted table cells to target.
export const InlineReviewTables = createContext(false);
const WordResponseCells = createContext<PaintedCell[]>([]);
type Placement = 'control' | 'grid' | 'written';

// Review is painted over the student's rows. A reference value or previous
// attempt can need more lines than the current draft. In that case reveal
// that cell's full transcript below the table without resizing the draft.
export function useWordReviewGrid() {
  const cells = useContext(WordResponseCells);
  const [continued, setContinued] = useState(new Set<string>());
  useLayoutEffect(() => {
    const values = cells.flatMap(({ node, id }) => {
      const key = /\.(r\d+\.c\d+)$/.exec(id)?.[1];
      const box = node.querySelector<HTMLElement>(':scope > .word-solution-cell');
      return key && box ? [{ key, box }] : [];
    });
    function measure() {
      const keys = new Set<string>();
      for (const { key, box } of values)
        if (box.clientHeight && box.scrollHeight > box.clientHeight + 1) keys.add(key);
      setContinued((prev) =>
        prev.size === keys.size && [...keys].every((key) => prev.has(key)) ? prev : keys,
      );
    }
    const observer = new ResizeObserver(measure);
    for (const { box } of values) {
      observer.observe(box);
      if (box.firstElementChild) observer.observe(box.firstElementChild);
    }
    measure();
    return () => observer.disconnect();
  }, [cells]);
  return { cells, continued, inline: useContext(InlineReviewTables) };
}

// Use the same unzoomed coordinates as Word. Each visible continuation
// page gets its own border without adding anything to the document model.
function answerFrames(root: HTMLElement, hasScratch: boolean) {
  return Array.from(root.querySelectorAll<HTMLElement>('.superdoc-page')).flatMap((page) => {
    const lines = page.querySelectorAll<HTMLElement>(
      '.ts-para[data-block-id][data-layout-story="body"]:not(.superdoc-structured-content-block)',
    );
    if (!lines.length || !page.offsetWidth) return [];
    const { top, height } = answerBoxBounds(page, lines[0], hasScratch, lines[lines.length - 1]);
    const side = (page.offsetWidth * examPaper.side) / examPaper.width;
    return [{ page, top, height, side }];
  });
}

// A table already has its own outline. Join the locked answer label to
// the top border of the first row without shrinking any columns.
function gridHeaders(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>('.superdoc-page')).flatMap((page) => {
    const cell = page.querySelector('.ts-tchrome-cell:not(.ts-band-hf *)');
    const bounds = page.getBoundingClientRect();
    if (!cell || !bounds.width || !page.offsetWidth) return [];
    const firstRow = cell.getBoundingClientRect().top;
    const label = Array.from(
      page.querySelectorAll('.ts-para.superdoc-structured-content-block[data-block-id]'),
    )
      .reverse()
      .find((line) => line.getBoundingClientRect().bottom <= firstRow + 1);
    if (!label) return [];
    const scale = bounds.width / page.offsetWidth;
    const top = (label.getBoundingClientRect().top - bounds.top) / scale - answerBoxInset / 15;
    const side = (page.offsetWidth * examPaper.side) / examPaper.width;
    return [{ page, top, height: (firstRow - bounds.top) / scale - top, side }];
  });
}

function answerBoxBounds(
  page: HTMLElement,
  first: HTMLElement,
  hasScratch: boolean,
  last?: HTMLElement,
) {
  const bounds = page.getBoundingClientRect();
  const scale = bounds.width / page.offsetWidth || 1;
  const unit = page.offsetHeight / examPaper.height;
  const inset = answerBoxInset * unit;
  // The last locked paragraph is the answer label. Continuation pages
  // start with the editable text itself. Keep the same writing space in both modes.
  const label = Array.from(
    page.querySelectorAll('.ts-para.superdoc-structured-content-block[data-block-id]'),
  ).at(-1);
  const top = ((label ?? first).getBoundingClientRect().top - bounds.top) / scale - inset;
  const offset = (first.getBoundingClientRect().top - bounds.top) / scale - top;
  const available = page.offsetHeight - examPaper.vertical * unit - top;
  // Handout pages without a second panel can use the full printable height.
  const minimum = hasScratch
    ? Math.min(available, answerBoxHeight * unit + offset - inset)
    : available;
  const content = last
    ? (last.getBoundingClientRect().bottom - bounds.top) / scale + inset - top
    : 0;
  return { top, height: Math.max(content, minimum), offset };
}

// The last paragraph can sit halfway up a table cell.
function gridBottom(page: HTMLElement, paragraph: HTMLElement) {
  let bottom = paragraph.getBoundingClientRect().bottom;
  for (const cell of page.querySelectorAll('.ts-tchrome-cell:not(.ts-band-hf *)'))
    bottom = Math.max(bottom, cell.getBoundingClientRect().bottom);
  return bottom;
}

function positionPaper(
  root: HTMLElement,
  extension: HTMLElement,
  layer: HTMLElement | null,
  instance: SuperDocInstance,
  response: HTMLElement | null,
  written: ReturnType<typeof answerFrames> | undefined,
) {
  const page = Array.from(root.querySelectorAll<HTMLElement>('.superdoc-page')).at(-1);
  // Outside the Word textbox so typing in notes cannot reveal Word's caret.
  const surface = page?.closest<HTMLElement>('.superdoc__sub-document');
  const finalPage = instance.activeEditor?.pageMetrics?.getSnapshot().pages.at(-1)?.pageIndex;
  if (
    !page ||
    !surface ||
    !page.offsetWidth ||
    response?.hidden ||
    (finalPage !== undefined && Number(page.dataset.pageIndex) !== finalPage)
  ) {
    if (layer) layer.hidden = true;
    return;
  }
  const bounds = page.getBoundingClientRect();
  const scale = bounds.width / page.offsetWidth;
  if (!scale) return;
  // Read the paper and its scroll origin in the same layout. Shrinking
  // the old scratch layer can clamp an inner scroll offset immediately.
  const origin = surface.getBoundingClientRect();
  const pageTop = (bounds.top - origin.top + surface.scrollTop) / scale;
  const pageLeft = (bounds.left - origin.left + surface.scrollLeft) / scale;
  let bottom: number;
  if (response) {
    // Include dynamically sized code and choice controls.
    bottom = (response.getBoundingClientRect().bottom - bounds.top) / scale;
  } else if (written) {
    const frame = written.find((item) => item.page === page);
    if (!frame) {
      if (layer) layer.hidden = true;
      return;
    }
    bottom = frame.top + frame.height;
  } else {
    const last = Array.from(
      page.querySelectorAll<HTMLElement>('.ts-para[data-block-id][data-layout-story="body"]'),
    ).at(-1);
    if (!last) {
      if (layer) layer.hidden = true;
      return;
    }
    bottom = (gridBottom(page, last) - bounds.top) / scale;
  }
  const margin = (page.offsetWidth * examPaper.side) / examPaper.width;
  const unit = page.offsetHeight / examPaper.height;
  const layout = continuationLayout(
    page.offsetHeight,
    examPaper.topWithHeader * unit,
    examPaper.vertical * unit,
    bottom,
    !!layer,
    !!response?.querySelector('[data-placement="control"]'),
  );
  if (layer) {
    layer.hidden = false;
    if (layer.parentNode !== surface) surface.append(layer);
    layer.style.zoom = String(scale);
    layer.style.top = pageTop + layout.notesTop + 'px';
    layer.style.left = pageLeft + margin + 'px';
    layer.style.width = page.offsetWidth - 2 * margin + 'px';
    layer.style.minHeight = layout.notesHeight + 'px';
  }

  const box = page.closest<HTMLElement>('.ts-zoom-box');
  const paper = page.closest<HTMLElement>('.ts-root');
  if (!box || !paper) return;
  const extra = layout.extraHeight(layer?.offsetHeight ?? 0);
  const minimum = extra ? Math.ceil((paper.offsetHeight + extra) * scale) + 'px' : '';
  if (box.style.minHeight !== minimum) box.style.minHeight = minimum;
  if (!extra) {
    extension.remove();
    return;
  }
  // Extend only the painted paper. No blank paragraphs enter the submission.
  const paperRect = paper.getBoundingClientRect();
  const start = page.offsetHeight - examPaper.vertical * unit;
  extension.style.top = (bounds.top - paperRect.top) / scale + start + 'px';
  extension.style.left = (bounds.left - paperRect.left) / scale + 'px';
  extension.style.width = page.offsetWidth + 'px';
  extension.style.height = page.offsetHeight - start + extra + 'px';
  extension.style.setProperty('--paper-side', margin + 'px');
  extension.style.setProperty('--paper-body', layout.body + 'px');
  extension.style.setProperty('--paper-bottom', page.offsetHeight - start + 'px');
  extension.toggleAttribute('data-break', !!layout.breakAt);
  if (layout.breakAt) extension.style.setProperty('--paper-break', layout.breakAt - start + 'px');
  if (extension.parentNode !== paper) paper.append(extension);
}

function positionResponse(
  root: HTMLElement,
  host: HTMLElement,
  instance: SuperDocInstance,
  placement: Placement,
  framed: boolean,
  hasScratch: boolean,
) {
  const paragraphs = Array.from(
    root.querySelectorAll<HTMLElement>(
      '.superdoc-page .ts-para[data-block-id][data-layout-story="body"]',
    ),
  );
  // The "Answer" heading is the last locked paragraph in the body. Place
  // a written solution at the first draft line, even for multiline answers.
  const anchor =
    placement === 'written'
      ? paragraphs.find(
          (p, i) =>
            paragraphs[i - 1]?.classList.contains('superdoc-structured-content-block') &&
            !p.classList.contains('superdoc-structured-content-block'),
        )
      : paragraphs.at(-1);
  const page = anchor?.closest<HTMLElement>('.superdoc-page');
  // Render beside the visual pages. SuperDoc marks those pages aria-hidden
  // and exposes a separate text transcript to assistive technologies.
  const surface = page?.closest<HTMLElement>('.ts-root');
  if (!anchor || !page || !surface || !page.offsetWidth) {
    host.hidden = true;
    return;
  }
  // A long stem may be virtualized. Never put controls on the last visible
  // fragment of a question while the actual final page is off screen.
  const finalPage = instance.activeEditor?.pageMetrics?.getSnapshot().pages.at(-1)?.pageIndex;
  if (
    placement !== 'written' &&
    finalPage !== undefined &&
    Number(page.dataset.pageIndex) !== finalPage
  ) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  const bounds = page.getBoundingClientRect();
  if (!bounds.width) return;
  const scale = bounds.width / page.offsetWidth;
  const start =
    placement === 'grid' ? gridBottom(page, anchor) : anchor.getBoundingClientRect().top;
  let top = (start - bounds.top) / scale;
  let controlInset = 0;
  if (placement === 'control') {
    // The empty placeholder follows the locked answer label in the same page.
    const label = paragraphs.at(-2);
    if (label && page.contains(label)) {
      const inset = answerBoxInset / 15;
      const offset = (start - label.getBoundingClientRect().top) / scale + inset;
      top -= offset;
      controlInset = offset + inset;
      host.style.setProperty('--answer-content-offset', offset + 'px');
    }
  }
  if (framed) {
    const frame = answerBoxBounds(page, anchor, hasScratch);
    top = frame.top;
    host.style.setProperty('--answer-box-height', frame.height + 'px');
    host.style.setProperty('--answer-content-offset', frame.offset + 'px');
  }
  const margin = (page.offsetWidth * examPaper.side) / examPaper.width;
  const bottom = (page.offsetHeight * examPaper.vertical) / examPaper.height;
  const origin = surface.getBoundingClientRect();
  host.style.top = (bounds.top - origin.top) / scale + top + 'px';
  host.style.left = (bounds.left - origin.left) / scale + margin + 'px';
  host.style.width = page.offsetWidth - 2 * margin + 'px';
  const space = page.offsetHeight - top - bottom;
  // Only flexible code editors use this variable. Leave space for notes on
  // sheets with enough room for both the editor and a few lines of scratch work.
  const reserve = hasScratch && placement === 'control' && space > 440 ? 160 : 0;
  host.style.setProperty(
    '--word-response-height',
    Math.max(0, space - reserve - controlInset) + 'px',
  );
  if (host.parentNode !== surface) surface.append(host);
}
// The final Word paragraph reserves space below the locked prompt. Keep the
// control tree mounted across page repaints so test results and selection live
// as long as the question does. The page supplies scrolling and zoom.
export function WordResponseLayer({
  canvas,
  instance,
  answer: { response, solution, table, answerBox, scratch },
}: {
  canvas: EditorRefs['canvas'];
  instance: SuperDocInstance;
  answer: AnswerProps['answer'];
}) {
  const placement = response ? 'control' : table ? 'grid' : 'written';
  const framed = !!answerBox && placement === 'written';
  const editingBox = framed && !solution;
  const showResponse = !!(response || solution);
  const hasScratch = !!scratch;
  const [frames, setFrames] = useState<ReturnType<typeof answerFrames>>([]);
  const [cells, setCells] = useState<PaintedCell[]>([]);
  const [host] = useState(() => {
    const element = document.createElement('div');
    element.className = 'word-response-layer';
    return element;
  });
  const [scratchHost] = useState(() => {
    const element = document.createElement('div');
    element.className = 'word-scratch-layer';
    return element;
  });
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!framed || !root) return;
    // Word stores twenty twips per point. Keep the prompt rules and crop
    // marks at the original margins while the answer uses the inner ones.
    root.style.setProperty('--answer-box-inset', answerBoxInset / 20 + 'pt');
    root.style.setProperty('--answer-box-side', examPaper.side / 20 + 'pt');
    return () => {
      root.style.removeProperty('--answer-box-inset');
      root.style.removeProperty('--answer-box-side');
    };
  }, [canvas, framed]);
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const extension = document.createElement('div');
    extension.className = 'word-paper-extension';
    extension.setAttribute('aria-hidden', 'true');
    const place = () => {
      const written =
        placement === 'written' && !showResponse ? answerFrames(root, hasScratch) : undefined;
      if (showResponse) positionResponse(root, host, instance, placement, framed, hasScratch);
      positionPaper(
        root,
        extension,
        hasScratch ? scratchHost : null,
        instance,
        showResponse ? host : null,
        written,
      );
      const next = placement === 'grid' ? gridHeaders(root) : editingBox ? written : undefined;
      if (next) {
        setFrames((previous) =>
          previous.length === next.length &&
          previous.every(
            ({ page, top, height, side }, i) =>
              page === next[i].page &&
              top === next[i].top &&
              height === next[i].height &&
              side === next[i].side,
          )
            ? previous
            : next,
        );
      }
      if (placement !== 'grid' || !showResponse) return;
      // SuperDoc replaces visual cells when it repaginates. Only retarget
      // the portals when the nodes or their logical positions change.
      const painted = Array.from(
        root.querySelectorAll<HTMLElement>(
          '.superdoc-page .ts-tchrome-cell[data-sd-cell-id]:not(.ts-band-hf *)',
        ),
        (node) => ({ node, id: node.dataset.sdCellId! }),
      );
      setCells((previous) =>
        previous.length === painted.length &&
        previous.every(({ node, id }, i) => node === painted[i].node && id === painted[i].id)
          ? previous
          : painted,
      );
    };
    let next = 0;
    function queue() {
      if (!next)
        next = requestAnimationFrame(() => {
          next = 0;
          place();
        });
    }
    const observer = new MutationObserver((changes) => {
      if (
        changes.some(
          ({ target, type }) =>
            (target === scratchHost && type === 'childList') ||
            (!host.contains(target) && !scratchHost.contains(target) && target !== extension),
        )
      )
        queue();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributeFilter: showResponse ? ['data-sd-cell-id'] : ['data-block-id', 'style'],
    });
    // ResizeObserver runs after layout but before paint. Keep a rapidly
    // scaled sheet and its external inputs on the same frame during a drag.
    const paper = root.querySelector('.ts-zoom-box');
    const resize = new ResizeObserver((entries) => {
      const resized = entries.some(({ target }) => target === paper || target === root);
      const field = document.activeElement;
      if (!resized && !(field instanceof HTMLTextAreaElement && root.contains(field)))
        return queue();
      cancelAnimationFrame(next);
      next = 0;
      place();
      // Pasting many lines can carry the caret beyond the previous scroll
      // limit. Reveal it only once the new paper extent is in the layout.
      if (
        !resized &&
        field instanceof HTMLTextAreaElement &&
        (host.contains(field) || scratchHost.contains(field))
      )
        revealPracticeCaret(field);
    });
    resize.observe(root);
    if (showResponse) resize.observe(host);
    if (hasScratch) resize.observe(scratchHost);
    if (paper) resize.observe(paper);
    const unsubscribe = instance.activeEditor?.pageMetrics?.subscribe(queue);
    place();
    return () => {
      observer.disconnect();
      resize.disconnect();
      unsubscribe?.();
      cancelAnimationFrame(next);
      root.querySelector<HTMLElement>('.ts-zoom-box')?.style.removeProperty('min-height');
      host.remove();
      scratchHost.remove();
      extension.remove();
    };
  }, [
    canvas,
    instance,
    host,
    placement,
    framed,
    editingBox,
    showResponse,
    scratchHost,
    hasScratch,
  ]);
  // A control that renders its own read-only key remains mounted once, with
  // the same geometry and local state when the learner returns to editing.
  const overlay = solution === response ? null : solution;
  return (
    <>
      {(editingBox || placement === 'grid') &&
        frames.map(({ page, top, height, side }) =>
          createPortal(
            <div
              aria-hidden="true"
              className="word-answer-box"
              data-grid-header={placement === 'grid' || undefined}
              style={{ top, height, left: side, right: side }}
            />,
            page,
            page.dataset.pageIndex,
          ),
        )}
      {showResponse &&
        createPortal(
          <div
            className="word-response-body"
            data-placement={placement}
            data-answer-box={framed || undefined}
            contentEditable={false}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            onPaste={(event) => event.stopPropagation()}
          >
            {response && <div hidden={!!overlay}>{response}</div>}
            <WordResponseCells.Provider value={cells}>{overlay}</WordResponseCells.Provider>
          </div>,
          host,
        )}
      {scratch && createPortal(scratch, scratchHost)}
    </>
  );
}
