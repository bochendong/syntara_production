import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { INK_WIDTH, type InkStroke } from '../../data/handwriting-draft';
import { paintStroke, paintStrokes, type InkBox } from '../../lib/ink-stroke';
import type { InkTransform } from '../../lib/ink-edit';
import type { InkView } from '../../lib/ink-viewport';

type Scene = { strokes: InkStroke[]; hidden?: Set<InkStroke> };

/**
 * Two viewport-sized layers: finished ink, and whatever the pen is doing now. Ink is repainted
 * from its outlines at the screen's resolution, so it stays sharp at any zoom.
 */
export function useInkCanvas({
  areaRef,
  view,
  paperWidth,
  pageHeight,
  onPaint,
}: {
  areaRef: RefObject<HTMLDivElement | null>;
  view: InkView;
  paperWidth: number;
  pageHeight: number;
  onPaint: () => void;
}) {
  const inkRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene>({ strokes: [] });
  const live = useRef<((context: CanvasRenderingContext2D, scale: number) => void) | null>(null);
  const placement = useRef({ view, paperWidth, pageHeight });
  const painted = useRef(onPaint);
  useEffect(() => {
    painted.current = onPaint;
  }, [onPaint]);

  const prepare = useCallback((canvas: HTMLCanvasElement | null) => {
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !canvas.clientWidth) return null;
    const density = canvas.width / canvas.clientWidth;
    const { view: at, paperWidth: width } = placement.current;
    const scale = (width * at.zoom) / INK_WIDTH;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(density * scale, 0, 0, density * scale, density * at.x, density * at.y);
    const visible: InkBox = {
      left: -at.x / scale,
      top: -at.y / scale,
      right: (canvas.clientWidth - at.x) / scale,
      bottom: (canvas.clientHeight - at.y) / scale,
    };
    return { context, scale, visible };
  }, []);

  const clipped = (context: CanvasRenderingContext2D, draw: () => void) => {
    context.save();
    context.beginPath();
    context.rect(0, 0, INK_WIDTH, placement.current.pageHeight);
    context.clip();
    draw();
    context.restore();
  };

  const paint = useCallback(
    (next?: Scene) => {
      if (next) scene.current = next;
      const target = prepare(inkRef.current);
      if (!target) return;
      const { strokes, hidden } = scene.current;
      clipped(target.context, () =>
        paintStrokes(
          target.context,
          hidden ? strokes.filter((stroke) => !hidden.has(stroke)) : strokes,
          target.visible,
        ),
      );
      painted.current();
    },
    [prepare],
  );

  const paintLive = useCallback(
    (draw?: typeof live.current) => {
      if (draw !== undefined) live.current = draw;
      const target = prepare(liveRef.current);
      if (target && live.current)
        clipped(target.context, () => live.current?.(target.context, target.scale));
    },
    [prepare],
  );
  const clearLive = useCallback(() => paintLive(null), [paintLive]);

  useLayoutEffect(() => {
    placement.current = { view, paperWidth, pageHeight };
    paint();
    paintLive();
  }, [view, paperWidth, pageHeight, paint, paintLive]);

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const resize = () => {
      const density = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(area.clientWidth * density);
      const height = Math.round(area.clientHeight * density);
      if (!width || !height) return;
      for (const canvas of [inkRef.current, liveRef.current]) {
        if (!canvas || (canvas.width === width && canvas.height === height)) continue;
        canvas.width = width;
        canvas.height = height;
      }
      paint();
      paintLive();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    return () => observer.disconnect();
  }, [areaRef, paint, paintLive]);

  return { inkRef, liveRef, paint, paintLive, clearLive };
}

/** Preview moved or scaled ink from its existing outline; nothing is rebuilt until release. */
export function paintTransformed(
  context: CanvasRenderingContext2D,
  strokes: InkStroke[],
  box: InkBox,
  { dx, dy, scale }: InkTransform,
) {
  context.save();
  context.translate(box.left + dx, box.top + dy);
  context.scale(scale, scale);
  context.translate(-box.left, -box.top);
  for (const stroke of strokes) paintStroke(context, stroke);
  context.restore();
}
