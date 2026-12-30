import { bindWrittenSelection } from './written-selection';

// The Word SDK gives even an empty document a full paper-sized zoom box.
// Count occupied lines, not that box or the spare space the reader assigned.
export function observeWrittenFlow(root: HTMLElement) {
  const pane = root.closest<HTMLElement>('.wl-scroll');
  const unbind = pane && bindWrittenSelection(root, pane);
  let frame = 0;
  let reveal = 0;
  let lastCaret: number | undefined;
  let pointing = false;
  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  // The clicked line is already on screen. Don't nudge it into the typing
  // margin, even if a previous caret reveal is waiting for the next frame.
  root.addEventListener(
    'pointerdown',
    () => {
      pointing = true;
      cancelAnimationFrame(reveal);
    },
    options,
  );
  for (const type of ['keydown', 'beforeinput', 'input', 'paste', 'cut', 'drop']) {
    root.addEventListener(
      type,
      () => {
        pointing = false;
      },
      options,
    );
  }
  function measure() {
    frame = 0;
    const bounds = root.getBoundingClientRect();
    if (!bounds.width || !root.offsetWidth) return;
    const scale = bounds.width / root.offsetWidth;
    const pages = root.querySelectorAll<HTMLElement>('.superdoc-page');
    const last = pages[pages.length - 1];
    if (!last) return;
    // The SDK creates an empty page before laying out its first table. Its
    // temporary paragraph is not the height of the student's response.
    if (
      root.hasAttribute('data-grid') &&
      !root.querySelector('.ts-tchrome-cell[data-sd-cell-id]')?.getBoundingClientRect().height
    )
      return;
    // Include table borders, floating pictures and the last empty paragraph
    // after Enter. Let an unpainted continuation enter the SDK's viewport.
    let bottom = last.getBoundingClientRect().top;
    for (const node of last.querySelectorAll(
      ':scope > .superdoc-fragment, :scope > .ts-para, :scope > .ts-table, .ts-float, .ts-line, [data-sd-image-id]',
    )) {
      bottom = Math.max(bottom, node.getBoundingClientRect().bottom);
    }
    const entry = root.querySelector('.we-entry');
    const caret = entry ?? root.querySelector('[data-v2-local-selection-caret]');
    const box = caret?.getBoundingClientRect();
    if (entry && box) bottom = Math.max(bottom, box.bottom);
    const height = Math.ceil(Math.max(0, bottom - bounds.top) / scale + 12);
    if (root.style.getPropertyValue('--written-height') !== height + 'px')
      root.style.setProperty('--written-height', height + 'px');
    if (!pane || !box?.height || !root.contains(document.activeElement)) return;
    const line = Math.round(box.bottom - bounds.top);
    if (lastCaret === line) return;
    lastCaret = line;
    cancelAnimationFrame(reveal);
    reveal = requestAnimationFrame(() => {
      if (!caret?.isConnected || !root.contains(document.activeElement)) return;
      const at = caret.getBoundingClientRect();
      const view = pane.getBoundingClientRect();
      if (pointing && at.bottom > view.top && at.top < view.bottom) return;
      if (at.bottom > view.bottom - 24) pane.scrollTop += at.bottom - view.bottom + 24;
      else if (at.top < view.top + 24) pane.scrollTop += at.top - view.top - 24;
    });
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }
  const observer = new MutationObserver((changes) => {
    if (changes.some((change) => change.target !== root)) schedule();
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'data-v2-page-content'],
  });
  const resize = new ResizeObserver(schedule);
  resize.observe(root);
  schedule();
  return () => {
    events.abort();
    unbind?.();
    observer.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(reveal);
  };
}
