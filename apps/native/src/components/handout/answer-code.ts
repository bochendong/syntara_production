import { examplePaper, pythonColors, wordExampleLines } from '../../../../../lib/code/format';

// The browser paints these ranges independently from Word's document. Changing
// syntax must never create undo steps, replace a selection or interrupt the IME.
const name = (color: string) => 'word-code-' + color;
export const answerCodeStyles = [...new Set(Object.values(pythonColors))]
  .map((color) => '::highlight(' + name(color) + ') { color: #' + color + '; }')
  .join('\n');

type Paint = (node: Text, start: number, end: number, color: string) => void;

// A single token can cross a soft wrap or a font/weight change. Tokenize the
// original paragraphs together, then project their offsets back to text nodes.
export function paintCodeLines(lines: Text[][], paint: Paint) {
  const source = lines.map((nodes) => nodes.map((node) => node.data).join(''));
  wordExampleLines(source).forEach((tokens, i) => {
    let index = 0,
      offset = 0;
    for (const token of tokens) {
      let remaining = token.text.length;
      while (remaining > 0 && index < lines[i].length) {
        const node = lines[i][index];
        const size = Math.min(remaining, node.length - offset);
        if (size && token.color !== pythonColors.text)
          paint(node, offset, offset + size, token.color);
        remaining -= size;
        offset += size;
        if (offset === node.length) {
          index++;
          offset = 0;
        }
      }
    }
  });
}

function paintTable(root: HTMLElement, paint: Paint) {
  let cell: string | undefined;
  let paragraph: string | undefined;
  let lines: Text[][] = [];
  function flush() {
    if (lines.length) paintCodeLines(lines, paint);
    lines = [];
  }
  for (const run of root.querySelectorAll<HTMLElement>(
    '.ts-table :is(.superdoc-text-run, .sd-math, [data-ts-math-id], [data-sd-image-id])',
  )) {
    const p = run.closest<HTMLElement>('.ts-para');
    if (!p || p.classList.contains('superdoc-structured-content-block')) continue;
    const id = p.closest<HTMLElement>('[data-sd-cell-id]')?.dataset.sdCellId;
    if (id !== cell) flush();
    cell = id;
    if (
      !id ||
      !run.classList.contains('superdoc-text-run') ||
      getComputedStyle(run).fontFamily.split(',')[0].replace(/["']/g, '').trim() !==
        examplePaper.font
    ) {
      flush();
      continue;
    }
    if (!lines.length || paragraph !== p.dataset.blockId) lines.push([]);
    paragraph = p.dataset.blockId;
    const text = document.createTreeWalker(run, NodeFilter.SHOW_TEXT);
    for (let node = text.nextNode(); node; node = text.nextNode()) lines.at(-1)!.push(node as Text);
  }
  flush();
}

export function observeAnswerCode(root: HTMLElement) {
  if (!CSS.highlights || typeof Highlight === 'undefined') return;
  // The registry is document-wide. Remove only this answer's own ranges.
  const owned = new Map<Range, Highlight>();
  function clear() {
    for (const [range, mark] of owned) mark.delete(range);
    owned.clear();
  }
  let frame = 0;
  function refresh() {
    frame = 0;
    clear();
    paintTable(root, (node, start, end, color) => {
      const range = new Range();
      range.setStart(node, start);
      range.setEnd(node, end);
      const key = name(color);
      let mark = CSS.highlights.get(key);
      if (!mark) {
        mark = new Highlight();
        CSS.highlights.set(key, mark);
      }
      mark.add(range);
      owned.set(range, mark);
    });
  }
  // A zoom or a page break replaces the painted text even without a keystroke.
  const observer = new MutationObserver((changes) => {
    if (
      !frame &&
      changes.some((change) => {
        const target =
          change.target instanceof Element ? change.target : change.target.parentElement;
        if (target?.closest('.ts-table')) return true;
        return (
          change.type === 'childList' &&
          [...change.addedNodes, ...change.removedNodes].some(
            (node) =>
              node instanceof Element &&
              (node.matches('.ts-table') || node.querySelector('.ts-table')),
          )
        );
      })
    )
      frame = requestAnimationFrame(refresh);
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  refresh();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    clear();
  };
}
