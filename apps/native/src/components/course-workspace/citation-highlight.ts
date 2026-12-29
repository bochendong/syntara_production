import { useCallback, useRef } from 'react';
import { chunksOf, withoutInlineImages } from '../../ai/context';
import type { LocalNotebookDocument } from '../../domain/models';
import { paragraphKey, passageKey, type Citation } from '../../lib/chat-citation';

// Notebook references are section IDs, with a numbered suffix only for
// multi-part sections. Use the same tokenizer as the chat turn.
export function notebookLocation(
  note: LocalNotebookDocument,
  citation: Citation,
): { index: number; paragraph?: string } | undefined {
  const markdown = note.notebook.kind === 'markdown' && note.markdownSections.length > 0;
  const entries = markdown ? note.markdownSections : note.pages;
  const { chunkId, page, paragraph } = citation;
  if (page && note.notebook.kind === 'image' && page <= entries.length) return { index: page - 1 };
  if (chunkId) {
    const exact = entries.findIndex((row) => row.id === chunkId);
    const index =
      exact >= 0 ? exact : entries.findIndex((row) => row.id === chunkId.replace(/#\d+$/, ''));
    if (index < 0) return;
    const entry = entries[index];
    if (!('markdown' in entry)) return exact >= 0 ? { index } : undefined;
    const chunk = chunksOf({ notebook: note.notebook, markdownSections: [entry], pages: [] }).find(
      (row) => row.id === chunkId,
    );
    return chunk ? { index, paragraph: passageKey(chunk.content) } : undefined;
  }
  if (!paragraph || !markdown) return;
  const hits = note.markdownSections.flatMap((entry, index) =>
    withoutInlineImages(entry.markdown)
      .split('\n')
      .some((line) => paragraphKey(line) === paragraph)
      ? [index]
      : [],
  );
  if (hits.length === 1) return { index: hits[0], paragraph };
}

function match(root: HTMLElement, { paragraph, page }: Citation) {
  if (page) return root.querySelector<HTMLElement>('.cp-sheet[data-page="' + page + '"]');
  if (!paragraph) return;
  const candidates = root.querySelectorAll<HTMLElement>(
    '.local-markdown :is(p, h1, h2, h3, h4, h5, h6, li, pre), .wl-origin > p, .superdoc-page .ts-para[data-layout-story="body"]',
  );
  let found: HTMLElement | undefined;
  for (const node of candidates) {
    if (paragraphKey(node.textContent ?? '') !== paragraph) continue;
    if (found && !found.contains(node)) return;
    found = node;
  }
  return found;
}

// Paint the block itself. Avoid wrappers, browser selections and edits to
// either the Markdown tree or the paginated Word model.
function reveal(target: HTMLElement, pane: HTMLElement) {
  const box = target.getBoundingClientRect();
  const bounds = pane.getBoundingClientRect();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const distance = box.top - bounds.top - Math.max(12, (bounds.height - box.height) / 3);
  pane.scrollBy({
    top: distance,
    behavior: reduced || Math.abs(distance) > bounds.height ? 'instant' : 'smooth',
  });
  if (reduced || target.classList.contains('cp-sheet')) {
    return target.animate?.(
      { outline: ['2px solid #70adf4', '2px solid #70adf4'], outlineOffset: ['2px', '2px'] },
      1800,
    );
  }
  const stroke = {
    backgroundImage: 'linear-gradient(#80c2ff59, #80c2ff59)',
    backgroundRepeat: 'no-repeat',
  };
  return target.animate?.(
    [
      { ...stroke, backgroundSize: '0% 100%', offset: 0 },
      { ...stroke, backgroundSize: '100% 100%', offset: 0.18 },
      { ...stroke, backgroundSize: '100% 100%', offset: 0.83 },
      { ...stroke, backgroundSize: '0% 100%', offset: 1 },
    ],
    { duration: 2200 },
  );
}

// Word and Markdown render asynchronously. Stop a pending jump when the
// reader takes control, the tab changes, or the source cannot be located.
export function showCitation(root: HTMLElement, citation: Citation, consumed: () => void) {
  let frame = 0;
  let mark: Animation | undefined;
  const documentView = root.closest('.cp-document') ?? root;
  const observer = new MutationObserver(schedule);
  const timeout = window.setTimeout(stop, 8000);
  function stop() {
    consumed();
    clear();
  }
  function clear() {
    observer.disconnect();
    window.clearTimeout(timeout);
    cancelAnimationFrame(frame);
    for (const event of ['pointerdown', 'wheel', 'keydown'])
      documentView.removeEventListener(event, stop, true);
  }
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const target = match(root, citation);
      const pane = target?.closest<HTMLElement>(
        '.cp-scroll, .cp-pdf, .wl-scroll, .superdoc__sub-document',
      );
      if (!target || !pane || !target.getBoundingClientRect().height || !pane.clientHeight) return;
      stop();
      mark = reveal(target, pane);
    });
  }
  observer.observe(root, { childList: true, subtree: true });
  for (const event of ['pointerdown', 'wheel', 'keydown'])
    documentView.addEventListener(event, stop, true);
  schedule();
  return () => {
    clear();
    mark?.cancel();
  };
}

export function useFileCitation(citation?: Citation) {
  const lastJump = useRef<Citation | null>(null);
  return useCallback(
    (root: HTMLDivElement | null) => {
      if (!root || !citation || citation === lastJump.current) return;
      return showCitation(root, citation, () => {
        lastJump.current = citation;
      });
    },
    [citation],
  );
}
