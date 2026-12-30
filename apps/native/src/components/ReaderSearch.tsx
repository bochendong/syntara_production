import { useMemo, type RefObject } from 'react';
import { Tooltip } from 'radix-ui';
import WordSearch, { type FindController, type FindState } from './WordSearch';

// Match within a printed paragraph or code block, even across syntax-highlight
// spans. Ranges leave the paginated DOM and the student's input fields intact.
function matches(root: HTMLElement, query: string) {
  const ranges: Range[] = [];
  if (!query) return ranges;
  const needle = query.toLowerCase();
  for (const block of root.querySelectorAll(
    '.wl-static, .hl-instruction, .hl-box > .prose, .native-problem-choice',
  )) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const segments: { node: Node; offset: number }[] = [];
    let text = '';
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (
        !n.nodeValue ||
        n.parentElement?.closest('[hidden],[inert],.sr-only,.katex-mathml,select,textarea')
      )
        continue;
      segments.push({ node: n, offset: text.length });
      text += n.nodeValue;
    }
    const lower = text.toLowerCase();
    let from = 0,
      to = 0;
    for (
      let start = lower.indexOf(needle);
      start >= 0;
      start = lower.indexOf(needle, start + needle.length)
    ) {
      const end = start + needle.length;
      if (end > text.length) break;
      while (segments[from + 1]?.offset <= start) from++;
      while (segments[to + 1]?.offset < end) to++;
      const range = document.createRange();
      range.setStart(segments[from].node, start - segments[from].offset);
      range.setEnd(segments[to].node, end - segments[to].offset);
      if (range.getClientRects().length) ranges.push(range);
    }
  }
  return ranges;
}

function readerFind(canvas: RefObject<HTMLDivElement | null>): FindController {
  let state: FindState = {
    available: true,
    open: false,
    query: '',
    activeIndex: -1,
    total: 0,
    canReplace: false,
  };
  let update: ((state: FindState) => void) | undefined;
  let results: Range[] = [];
  function show(index: number) {
    const active = results[state.activeIndex];
    const registry = CSS.highlights;
    const mark = registry?.get('reader-find');
    if (active) mark?.delete(active);
    const current = results[index];
    const pane = canvas.current;
    if (current && pane) {
      if (registry) {
        if (mark) mark.add(current);
        else registry.set('reader-find', new Highlight(current));
      } else {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(current);
      }
      const box = current.getBoundingClientRect(),
        viewport = pane.getBoundingClientRect();
      pane.scrollTop += box.top - viewport.top - viewport.height * 0.4;
      if (box.left < viewport.left || box.right > viewport.right)
        pane.scrollLeft += box.left - viewport.left - 24;
    }
    state = { ...state, activeIndex: index, total: results.length };
    update?.(state);
  }
  function clear() {
    const current = results[state.activeIndex];
    if (current) {
      const mark = CSS.highlights?.get('reader-find');
      if (mark) mark.delete(current);
      else {
        const selection = window.getSelection();
        if (selection?.rangeCount && selection.getRangeAt(0) === current)
          selection.removeRange(current);
      }
    }
    results = [];
  }
  function find(query: string) {
    clear();
    state = { ...state, query, open: true, activeIndex: -1 };
    if (canvas.current) results = matches(canvas.current, query);
    show(results.length ? 0 : -1);
  }
  return {
    getSnapshot: () => state,
    observe: (listener) => {
      update = listener;
      return () => {
        update = undefined;
      };
    },
    open: () => find(state.query),
    close: () => {
      clear();
      state = { ...state, open: false, total: 0, activeIndex: -1 };
      update?.(state);
    },
    find,
    previous: () => {
      if (results.length) show((state.activeIndex + results.length - 1) % results.length);
    },
    next: () => {
      if (results.length) show((state.activeIndex + 1) % results.length);
    },
  };
}
export default function ReaderSearch({ canvas }: { canvas: RefObject<HTMLDivElement | null> }) {
  const search = useMemo(() => readerFind(canvas), [canvas]);
  return (
    <Tooltip.Provider delayDuration={320} skipDelayDuration={160} disableHoverableContent>
      <WordSearch canvas={canvas} reader={search} replaceable={false} />
    </Tooltip.Provider>
  );
}
