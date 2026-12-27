import { useCallback, useLayoutEffect, useRef } from 'react';
import { notebookPageHeight, type HandwritingPage } from '../data/handwriting-draft';
import type { InkLiveSession } from '../data/ink-live';
import { paintStroke } from '../lib/ink-stroke';
import { useInkCanvas } from './problem-bank/use-ink-canvas';
import { useInkViewport } from './problem-bank/use-ink-viewport';

const never = () => false;
const nothing = () => {};

/** The page another device is writing on, drawn as it is written. Only zoom and pan work here. */
export function InkWatch({ page, session }: { page: HandwritingPage; session: InkLiveSession }) {
  const pageHeight = notebookPageHeight(page);
  const { areaRef, view, paperWidth, paperStyle, navigationProps } = useInkViewport({
    disabled: false,
    pageHeight,
    penIsDrawing: never,
  });
  const { inkRef, liveRef, paint, paintLive, clearLive } = useInkCanvas({
    areaRef,
    view,
    paperWidth,
    pageHeight,
    onPaint: nothing,
  });
  const shown = useRef(page.imageId);
  // The finished stroke replaces the live one in the same frame, so it never blinks.
  useLayoutEffect(() => {
    shown.current = page.imageId;
    paint({ strokes: page.strokes });
  }, [page, paint]);
  const follow = useCallback(
    () =>
      session.onStroke((live) => {
        if (!live || live.page !== shown.current) return clearLive();
        const { stroke } = live;
        liveRef.current?.classList.toggle('is-highlighter', stroke.tool === 'highlighter');
        paintLive((context) => paintStroke(context, stroke, { live: true }));
      }),
    [session, clearLive, liveRef, paintLive],
  );
  useLayoutEffect(follow, [follow, page]);
  return (
    <section className="ink-panel ink-watch" aria-label="实时笔迹">
      <div className="ink-stage">
        <div
          ref={areaRef}
          className="ink-paper-area"
          role="region"
          aria-label="实时笔迹，可缩放和移动"
          tabIndex={0}
          {...navigationProps}
        >
          <div className="ink-paper" data-paper={page.paper ?? 'lined'} style={paperStyle} />
          <canvas ref={inkRef} className="ink-layer" aria-hidden="true" />
          <canvas ref={liveRef} className="ink-layer is-live" role="img" aria-label="实时笔迹" />
        </div>
      </div>
    </section>
  );
}
