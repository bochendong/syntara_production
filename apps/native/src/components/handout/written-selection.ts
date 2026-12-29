// In an embedded answer SuperDoc uses the edge of its own page to start
// autoscroll, but scrolls the nearest scrollable ancestor (the whole lesson).
// Keep its hit testing and selection. Only offer it scrolling at the reader edge.
export function bindWrittenSelection(root: HTMLElement, pane: HTMLElement) {
  const host = root.ownerDocument.defaultView!;
  let gesture: AbortController | undefined;
  function end() {
    if (!gesture) return;
    gesture.abort();
    gesture = undefined;
    pane.removeAttribute('data-selecting-answer');
  }
  function start(event: MouseEvent) {
    end();
    if (
      event.button !== 0 ||
      !(event.target instanceof Element) ||
      !event.target.closest('.superdoc-page') ||
      event.target.closest('.we-surface, [data-sd-image-id], button, input, textarea')
    )
      return;
    const { clientX: x, clientY: y } = event;
    gesture = new AbortController();
    const options = { capture: true, signal: gesture.signal };
    let dragging = false;
    host.addEventListener(
      'mousemove',
      (move) => {
        if (!(move.buttons & 1)) return end();
        // Even a single mousemove with the button down starts the SDK's
        // animation loop. Allow normal down/up, double clicks and pointer events.
        if (!dragging && Math.hypot(move.clientX - x, move.clientY - y) < 4) {
          move.stopPropagation();
          return;
        }
        dragging = true;
        const view = pane.getBoundingClientRect();
        const up = move.clientY < y - 4 && move.clientY <= view.top + 24;
        const down = move.clientY > y + 4 && move.clientY >= view.bottom - 24;
        pane.toggleAttribute('data-selecting-answer', !up && !down);
      },
      options,
    );
    host.addEventListener('mouseup', end, options);
    host.addEventListener('pointercancel', end, options);
    host.addEventListener('blur', end, { signal: gesture.signal });
  }
  root.addEventListener('mousedown', start, true);
  return () => {
    end();
    root.removeEventListener('mousedown', start, true);
  };
}
