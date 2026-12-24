import type { SuperDocInstance } from '@superdoc/react';

export const MIN_ZOOM = 25;
export const MAX_ZOOM = 300;

type Point = { x: number; y: number };
type Gesture = Event & { scale: number; clientX?: number; clientY?: number };

// Capture a page-relative point once. Page margins and gaps don't necessarily
// scale with the text, so scaling scrollTop alone drifts on longer documents.
function pageAnchor(canvas: HTMLElement, point: Point) {
  const pages = canvas.querySelectorAll<HTMLElement>('.superdoc-page');
  // Also works over the grey gutters, where the event target isn't a page.
  for (const page of pages) {
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height || point.y < rect.top || point.y > rect.bottom) continue;
    // SuperDoc can introduce an inner scroll host in paginated mode.
    let host = page.parentElement;
    while (host && host !== canvas && !/^(auto|scroll)$/.test(getComputedStyle(host).overflowY)) {
      host = host.parentElement;
    }
    if (!host || host === canvas) return;
    const scroller = host;
    const dx = (point.x - rect.left) / rect.width;
    const dy = (point.y - rect.top) / rect.height;
    const index = page.dataset.pageIndex;
    return (target: Point) => {
      const current = scroller.contains(page)
        ? page
        : index &&
          scroller.querySelector<HTMLElement>(`.superdoc-page[data-page-index="${index}"]`);
      if (!current) return;
      const box = current.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const left = box.left + dx * box.width - target.x;
      const top = box.top + dy * box.height - target.y;
      if (Math.abs(left) >= 0.5) scroller.scrollLeft += left;
      if (Math.abs(top) >= 0.5) scroller.scrollTop += top;
    };
  }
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
  const scrollHost = () =>
    reader ? canvas : canvas.querySelector<HTMLElement>('.superdoc__sub-document');

  // Only a pen stroke that starts in the gutter pans. Crossing the edge of
  // the sheet must never switch an in-progress stroke to a drag, or vice versa.
  let drag: { id: number; y: number; host: HTMLElement } | undefined;
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (drag || event.pointerType !== 'pen' || event.button !== 0 || !event.isPrimary) return;
      const target = event.target as Element;
      if (
        target.closest(
          '.superdoc-page,.paper-region,.ink-panel,.we-surface,button,input,select,a,[role="button"]',
        )
      )
        return;
      if (!canvas.querySelector('.paper-region[data-pen]')) return;
      const host = scrollHost();
      if (!host || host.scrollHeight <= host.clientHeight) return;
      canvas.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, y: event.clientY, host };
      restore = undefined;
      consume(event);
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.host.scrollTop += drag.y - event.clientY;
      drag.y = event.clientY;
      consume(event);
    },
    options,
  );
  function endDrag(event: PointerEvent) {
    if (event.pointerId === drag?.id) drag = undefined;
  }
  canvas.addEventListener('pointerup', endDrag, options);
  canvas.addEventListener('pointercancel', endDrag, options);
  canvas.addEventListener('lostpointercapture', endDrag, options);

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
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value * factor));
    if (next === value) return;
    if (!frame) {
      if (reader) {
        const pages = canvas.querySelector<HTMLElement>('.wl-pages');
        if (!pages) return;
        const box = pages.getBoundingClientRect();
        const x = (point.x - box.left) / box.width,
          y = (point.y - box.top) / box.height;
        restore = (target) => {
          const rect = pages.getBoundingClientRect();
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
      zoom(Math.exp(-event.deltaY * unit * 0.01), { x: event.clientX, y: event.clientY });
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
      if (!gestureScale || !consume(event) || touchDistance) return;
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
      Array.from(event.touches).some(
        (t) => (t as Touch & { touchType?: string }).touchType === 'stylus',
      )
    ) {
      if (drag && event.cancelable) event.preventDefault();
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
