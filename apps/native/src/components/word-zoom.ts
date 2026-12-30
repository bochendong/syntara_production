import type { SuperDocInstance } from '@superdoc/react';

export const MIN_ZOOM = 25;
export const MIN_EXAM_ZOOM = 10;
export const MAX_ZOOM = 300;

type Point = { x: number; y: number };
type Gesture = Event & { scale: number; clientX?: number; clientY?: number };

// Several sheets can share a row. Include the gutters when pinching between them.
function nearestPage(pages: NodeListOf<HTMLElement>, point: Point, includeGutters: boolean) {
  let nearest: { page: HTMLElement; rect: DOMRect; distance: number } | undefined;
  for (const page of pages) {
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const y = Math.max(0, rect.top - point.y, point.y - rect.bottom);
    if (!includeGutters && y) continue;
    const x = Math.max(0, rect.left - point.x, point.x - rect.left - rect.width);
    const distance = x * x + y * y;
    if (!nearest || distance < nearest.distance) nearest = { page, rect, distance };
    if (!distance) break;
  }
  return nearest;
}

// Capture a page-relative point once. Page margins and gaps don't necessarily
// scale with the text, so scaling scrollTop alone drifts on longer documents.
function pageAnchor(canvas: HTMLElement, point: Point) {
  const pages = canvas.querySelectorAll<HTMLElement>('.superdoc-page');
  const flow = canvas.closest<HTMLElement>('.exam-word-flow');
  const nearest = nearestPage(pages, point, !!flow);
  if (!nearest) return;
  const { page, rect } = nearest;
  // SuperDoc can introduce an inner scroll host in paginated mode.
  let host = page.parentElement;
  while (
    !flow &&
    host &&
    host !== canvas &&
    !/^(auto|scroll)$/.test(getComputedStyle(host).overflowY)
  )
    host = host.parentElement;
  const scroller = flow ?? host;
  if (!scroller || (!flow && scroller === canvas)) return;
  const dx = (point.x - rect.left) / rect.width;
  const dy = (point.y - rect.top) / rect.height;
  const index = page.dataset.pageIndex;
  const section = flow === canvas ? page.closest('.exam-word-part') : canvas;
  return (target: Point) => {
    const current = scroller.contains(page)
      ? page
      : index && section?.querySelector<HTMLElement>(`.superdoc-page[data-page-index="${index}"]`);
    if (!current) return;
    const box = current.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const left = box.left + dx * box.width - target.x;
    const top = box.top + dy * box.height - target.y;
    if (Math.abs(left) >= 0.5) scroller.scrollLeft += left;
    if (Math.abs(top) >= 0.5) scroller.scrollTop += top;
  };
}

export function bindWordZoom(
  canvas: HTMLElement,
  editor: Pick<SuperDocInstance, 'getZoom' | 'setZoom'>,
  reader = false,
) {
  const controller = new AbortController();
  const options = { capture: true, passive: false, signal: controller.signal };
  let frame = 0;
  let pending: number | undefined;
  let restore: ReturnType<typeof pageAnchor>;
  let center: Point;
  let settling = 0;
  let gestureScale = 0;
  let touchDistance = 0;
  let midpoint: Point | undefined;
  const flow = canvas.closest<HTMLElement>('.exam-word-flow');
  const exam = !!canvas.closest('.exam-word-sheet');
  const scrollHost = () =>
    reader ? canvas : (flow ?? canvas.querySelector<HTMLElement>('.superdoc__sub-document'));

  // Pencil pointer events belong to InkRegion. Only cancel Safari's native
  // touch gesture, never the pointer stream used to draw on the page.
  let pencil: number | undefined;
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'pen' && canvas.querySelector('.paper-region[data-pen]')) {
        pencil = event.pointerId;
        restore = undefined;
      }
    },
    options,
  );
  function lift(event: PointerEvent) {
    if (event.pointerId === pencil) pencil = undefined;
  }
  canvas.addEventListener('pointerup', lift, options);
  canvas.addEventListener('pointercancel', lift, options);
  canvas.addEventListener('lostpointercapture', lift, options);

  function paint() {
    frame = 0;
    restore?.(center);
    if (pending !== undefined) {
      editor.setZoom(pending);
      pending = undefined;
      // SuperDoc applies zoom asynchronously. Recheck after layout, then stop.
      settling = 3;
    }
    if (settling-- > 0) frame = requestAnimationFrame(paint);
    else restore = undefined;
  }

  function zoom(factor: number, point: Point) {
    if (!(factor > 0) || !Number.isFinite(factor)) return;
    const value = pending ?? editor.getZoom();
    const next = Math.max(exam ? MIN_EXAM_ZOOM : MIN_ZOOM, Math.min(MAX_ZOOM, value * factor));
    if (next === value) return;
    if (!frame) {
      if (reader) {
        // A bank sheet can move to a different row as the zoom changes.
        const sheet = canvas.closest('.wl-bank')
          ? nearestPage(canvas.querySelectorAll<HTMLElement>('.word-ink-sheet'), point, true)
          : undefined;
        const anchor = sheet?.page ?? canvas.querySelector<HTMLElement>('.wl-pages');
        if (!anchor) return;
        const box = sheet?.rect ?? anchor.getBoundingClientRect();
        if (!box.width || !box.height) return;
        const x = (point.x - box.left) / box.width,
          y = (point.y - box.top) / box.height;
        restore = (target) => {
          const rect = anchor.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          canvas.scrollLeft += rect.left + x * rect.width - target.x;
          canvas.scrollTop += rect.top + y * rect.height - target.y;
        };
      } else restore = pageAnchor(canvas, point);
    }
    center = point;
    pending = next;
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function consume(event: Event) {
    if ((event.target as Element).closest('.we-surface')) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  // Chromium sends trackpad pinches as Ctrl+wheel. Leave two-finger pan alone.
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) {
        restore = undefined;
        return;
      }
      if (!consume(event) || !event.deltaY || gestureScale || touchDistance) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
      zoom(Math.exp(-event.deltaY * unit * (exam ? 0.006 : 0.01)), {
        x: event.clientX,
        y: event.clientY,
      });
    },
    options,
  );

  // WebKit reports cumulative scale. On touchscreens prefer the actual contacts
  // when the same pinch also generates gesture events.
  canvas.addEventListener(
    'gesturestart',
    (event) => {
      if (consume(event)) gestureScale = (event as Gesture).scale || 1;
    },
    options,
  );
  canvas.addEventListener(
    'gesturechange',
    (event) => {
      if (!gestureScale || !consume(event) || touchDistance || pencil !== undefined) return;
      const { scale, clientX, clientY } = event as Gesture;
      if (!(scale > 0)) return;
      const box = canvas.getBoundingClientRect();
      zoom(scale / gestureScale, {
        x: clientX ?? box.left + box.width / 2,
        y: clientY ?? box.top + box.height / 2,
      });
      gestureScale = scale;
    },
    options,
  );
  canvas.addEventListener(
    'gestureend',
    (event) => {
      if (gestureScale) consume(event);
      gestureScale = 0;
    },
    options,
  );

  function touch(event: TouchEvent) {
    const [a, b] = event.touches;
    // Safari includes Pencil contacts in TouchList. A resting hand and a
    // Pencil are not a pinch. Leave single-finger scrolling to the browser.
    if (
      pencil !== undefined ||
      Array.from(event.touches).some(
        (t) => (t as Touch & { touchType?: string }).touchType === 'stylus',
      )
    ) {
      if (
        event.cancelable &&
        (pencil !== undefined || canvas.querySelector('.paper-region[data-pen]'))
      )
        event.preventDefault();
      touchDistance = 0;
      return;
    }
    if (
      event.touches.length !== 2 ||
      !canvas.contains(b.target as Node) ||
      !canvas.contains(a.target as Node) ||
      !consume(event)
    ) {
      touchDistance = 0;
      return;
    }
    const distance = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
    const point = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    if (touchDistance && midpoint) {
      // The browser's two-finger gesture was consumed above. Apply translation
      // as well as scale, even when the fingers stay exactly the same distance apart.
      const host = scrollHost();
      if (host && (point.x !== midpoint.x || point.y !== midpoint.y)) {
        if (restore) center = point;
        else {
          host.scrollLeft += midpoint.x - point.x;
          host.scrollTop += midpoint.y - point.y;
        }
      }
      zoom(distance / touchDistance, point);
    }
    midpoint = point;
    touchDistance = distance;
  }
  canvas.addEventListener('touchstart', touch, options);
  canvas.addEventListener('touchmove', touch, options);
  canvas.addEventListener(
    'touchend',
    () => {
      touchDistance = 0;
    },
    options,
  );
  canvas.addEventListener(
    'touchcancel',
    () => {
      touchDistance = gestureScale = 0;
    },
    options,
  );

  return () => {
    controller.abort();
    if (frame) cancelAnimationFrame(frame);
  };
}
