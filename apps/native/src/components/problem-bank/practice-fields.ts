// Native textareas don't expose a caret rect. Lay out the same text at the
// unscaled field width, including wrapped lines, tabs and the last blank line.
function caretLine(field: HTMLTextAreaElement) {
  const style = getComputedStyle(field);
  const offset =
    field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd;
  const height = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
  const inset = field.clientTop + parseFloat(style.paddingTop);
  if (style.whiteSpace === 'pre') {
    const row = field.value.slice(0, offset).split('\n').length - 1;
    return { top: inset + row * height, height };
  }
  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed',
    visibility: 'hidden',
    pointerEvents: 'none',
    left: '0',
    top: '0',
    width:
      field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 'px',
    boxSizing: 'content-box',
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    tabSize: style.tabSize,
    whiteSpace: style.whiteSpace,
    overflowWrap: style.overflowWrap,
    wordBreak: style.wordBreak,
  });
  const marker = document.createElement('span');
  marker.textContent = field.value.slice(offset) || '\u200b';
  mirror.append(field.value.slice(0, offset), marker);
  document.body.append(mirror);
  const top = inset + marker.offsetTop;
  mirror.remove();
  return { top, height };
}

export function revealPracticeCaret(field: HTMLTextAreaElement) {
  const viewport =
    field.closest<HTMLElement>('.wl-scroll') ??
    field.closest<HTMLElement>('.exam-word-flow') ??
    field.closest<HTMLElement>('.superdoc__sub-document') ??
    field.closest<HTMLElement>('.native-problem-practice-pane-body');
  if (!viewport || !field.offsetHeight) return;
  const rect = field.getBoundingClientRect();
  const outer = viewport.closest<HTMLElement>('.pp-resizable-panes');
  const scroller = outer && outer.scrollHeight > outer.clientHeight + 1 ? outer : viewport;
  const bounds = scroller.getBoundingClientRect();
  const inset = parseFloat(getComputedStyle(scroller).paddingTop) || 0;
  const edge = Math.min(32, bounds.height / 6);
  if (rect.top >= bounds.top + inset + edge && rect.bottom <= bounds.bottom - edge) return;
  const scale = rect.height / field.offsetHeight;
  const line = field.matches('.ts-ime') ? { top: 0, height: field.offsetHeight } : caretLine(field);
  const top = rect.top + line.top * scale;
  const bottom = top + line.height * scale;
  if (bottom > bounds.bottom - edge) scroller.scrollTop += bottom - bounds.bottom + edge;
  else if (top < bounds.top + inset + edge) scroller.scrollTop += top - bounds.top - inset - edge;
}

// Only size user-facing controls. Word manages the IME, selection and page
// breaks for document paragraphs and table cells.
const fields =
  ':is(.hl-response, .word-response-body, .exam-scratchpad, .pp-resizable-panes) textarea:not(.ts-ime)';

export function bindPracticeFields(root: HTMLElement) {
  const abort = new AbortController();
  let frame = 0;
  const auto = CSS.supports('field-sizing', 'content');
  function fit(field: HTMLTextAreaElement) {
    if (auto || !field.clientWidth || field.classList.contains('code-answer-input')) return;
    const height = field.offsetHeight - field.clientHeight;
    const grow = field.style.flexGrow;
    field.style.flexGrow = '0';
    field.style.height = '0px';
    field.style.height = field.scrollHeight + height + 'px';
    field.style.flexGrow = grow;
  }
  function edited(event: Event) {
    const field = event.target;
    if (!(field instanceof HTMLTextAreaElement)) return;
    const word = field.matches('.exam-word-sheet .ts-ime');
    if (word ? event.type !== 'paste' : !field.matches(fields)) return;
    if (
      event instanceof KeyboardEvent &&
      !/^(Arrow|Page|Home|End|Tab|Enter|Backspace|Delete)/.test(event.key)
    )
      return;
    if (event.type === 'input') fit(field);
    // Wait for React and the paper's ResizeObserver, including a newly
    // inserted continuation. Never chase the caret during wheel scrolling.
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (field === document.activeElement) revealPracticeCaret(field);
      });
    });
  }
  for (const type of ['input', 'paste', 'compositionend', 'keydown', 'keyup'])
    root.addEventListener(type, edited, { capture: true, signal: abort.signal });

  // WebViews without field-sizing need to remeasure on mount and width changes.
  if (!auto) {
    const widths = new WeakMap<Element, number>();
    const observer = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        if (widths.get(target) === contentRect.width) continue;
        widths.set(target, contentRect.width);
        fit(target as HTMLTextAreaElement);
      }
    });
    const watch = (node: Element) => {
      if (node.matches(fields)) observer.observe(node);
      node.querySelectorAll(fields).forEach((field) => observer.observe(field));
    };
    watch(root);
    const mount = new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) if (node instanceof Element) watch(node);
    });
    mount.observe(root, { childList: true, subtree: true });
    abort.signal.addEventListener('abort', () => {
      observer.disconnect();
      mount.disconnect();
    });
  }
  return () => {
    abort.abort();
    cancelAnimationFrame(frame);
  };
}
