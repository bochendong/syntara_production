import type { SuperDocInstance } from '@superdoc/react';
import { PaperBackground, WordPageMenu } from './WordPageMenu';
import { insertionIndex, type WordPaper, type PagePosition } from './word-paper';
import { insertDrawingPage } from './word-page-tools';
import { wordInkAnchors } from './word-ink-pages';
import {
  useRef,
  useImperativeHandle,
  useLayoutEffect,
  useState,
  type Ref,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { WordSyncStatus } from './WordStatusBar';
import { currentSheet, useNotePages } from './NotePages';
import { InkRegion } from './InkRegion';
import { type PageEdit, PaperInk, usePaperInk } from './PaperInk';
import type { WordBase } from '../data/word-ink-sync';
import type { Mark, Pen } from '../data/paper-ink';

type Sheet = { node: HTMLElement; page: number };

// SuperDoc owns and may recycle the page elements during layout and zoom.
export function WordPageInk({
  canvas,
  active,
  instance,
  inserted,
  papers,
  onPage,
  notice,
  lock,
  title,
  storage,
  historyScope,
  snapshot,
  liveBase,
  visible,
  initial,
  changed,
  dirty,
  save,
  syncLabel,
  statusHost,
  mode,
  pen,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  active: boolean;
  instance: SuperDocInstance;
  inserted: string[];
  papers: Record<string, WordPaper>;
  onPage: (id: string, paper: WordPaper) => void;
  notice: (message: string) => void;
  lock: (busy: boolean) => void;
  title: string;
  storage?: string;
  historyScope?: string;
  liveBase?: WordBase;
  visible: boolean;
  snapshot: Ref<{ ready: boolean; marks: Mark[] }>;
  initial?: Mark[];
  changed: () => void;
  dirty: boolean;
  save: () => void;
  syncLabel?: string;
  statusHost: HTMLDivElement | null;
  mode?: Pen;
  pen: (tool?: Pen) => void;
}) {
  // Keep previously created local worksheets accessible. New pages are
  // native Word paragraphs and participate in document undo and export.
  const { notes: allNotes, selected, select } = useNotePages(storage, canvas, pen);
  const pending = useRef(false);
  const metrics = instance.activeEditor?.pageMetrics;
  const anchors = metrics && inserted.length ? wordInkAnchors(metrics, inserted) : [];
  const anchorAt = (page: number) => anchors[page - 1] ?? 'word:' + page;
  async function changePage(
    edit?: PageEdit,
    redo = false,
    position: PagePosition = 'after',
    paper: WordPaper = 'current',
    page = 0,
  ) {
    const root = canvas.current;
    const doc = instance.activeEditor?.doc;
    if (!root || !doc || !metrics || pending.current) return false;
    pending.current = true;
    lock(true);
    try {
      const before = metrics.getSnapshot().pages.length;
      const after = edit?.after ?? insertionIndex(position, page, before);
      const depth = (await doc.history.get()).undoDepth;
      if (edit && depth !== (redo ? edit.depth - 1 : edit.depth))
        throw new Error('正文已变化，请在“开始”中撤销或重做。');
      let id: string;
      // The ink overlay normally uses a viewing surface, which rejects
      // mutations. Enable editing only for this grouped document change.
      instance.setDocumentMode('editing');
      try {
        if (edit) {
          const result = redo ? await doc.history.redo() : await doc.history.undo();
          if (result.noop) throw new Error('无法恢复此页。');
          id = edit.nodeId;
        } else {
          id = await insertDrawingPage(instance, after);
          record({ nodeId: id, after, depth: (await doc.history.get()).undoDepth });
        }
      } finally {
        instance.setDocumentMode('viewing');
      }
      select('');
      const removing = !!edit && !redo;
      const expected = before + (removing ? -1 : 1);
      for (let frame = 0; frame < 30 && metrics.getSnapshot().pages.length !== expected; frame++)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      onPage(id, paper);
      const target = removing
        ? Math.max(0, after - 1)
        : (metrics.pageIndexForBodyTarget({ paraId: id }) ?? after);
      metrics.scrollToPage(target);
      return true;
    } catch (error) {
      notice(error instanceof Error ? error.message : '无法在此处加页。');
      return false;
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  const { value, tools, options, record, undoStroke, redoStroke, wordStatus } = usePaperInk(
    title,
    storage,
    {
      mode,
      pen,
      ribbon: true,
      word: {
        initial,
        changed,
        dirty,
        save,
        syncLabel,
        liveBase,
        visible,
        note: !!selected,
        historyScope,
      },
      pageHistory: changePage,
      extra: (
        <WordPageMenu
          current={() => {
            const sheet = canvas.current ? currentSheet(canvas.current) : undefined;
            const page = Number(sheet?.dataset.source);
            return { sheet, page, paper: papers[anchorAt(page)] ?? 'current' };
          }}
          add={(position, paper, page) => void changePage(undefined, false, position, paper, page)}
        />
      ),
    },
  );
  useImperativeHandle(snapshot, () => ({ ready: value.ready, marks: value.marks }), [
    value.ready,
    value.marks,
  ]);
  useLayoutEffect(() => {
    if (!mode) select('');
    else if (active) {
      // Ribbon mousedown normally preserves the typing selection. In drawing
      // mode focus must leave the text editor and the surrounding preview tabs.
      canvas.current
        ?.closest('.word-pane')
        ?.querySelector<HTMLButtonElement>(
          '.sheet-ink-palette .word-nibs button[aria-pressed="true"]',
        )
        ?.focus({ preventScroll: true });
    }
  }, [mode, select, active, canvas]);
  useLayoutEffect(() => {
    const root = canvas.current?.closest('.word-pane');
    if (!root || !mode || !active) return;
    function shortcut(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented || event.altKey) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target !== document.body &&
        (!(
          root?.contains(target) ||
          (target.closest('.cp-tabs') && root?.closest('.course-preview')?.contains(target))
        ) ||
          target.closest('dialog,input,select,textarea:not([data-v2-ime-host])'))
      )
        return;
      const { selection, select: pick, commit } = value;
      if (selection && event.key === 'Escape') pick(undefined);
      else if (selection && (event.key === 'Backspace' || event.key === 'Delete'))
        commit({ remove: selection.strokes.map((stroke) => stroke.mark), add: [] });
      else if (event.key === 'Escape') pen(undefined);
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        if (event.shiftKey) redoStroke();
        else undoStroke();
      } else return;
      event.preventDefault();
      event.stopPropagation();
    }
    document.addEventListener('keydown', shortcut, true);
    return () => document.removeEventListener('keydown', shortcut, true);
  }, [active, canvas, mode, pen, value, undoStroke, redoStroke]);
  const showSheets =
    !!value.liveInk || !!mode || value.marks.length > 0 || Object.keys(papers).length > 0;
  const [sheets, setSheets] = useState<Sheet[]>([]);
  useLayoutEffect(() => {
    if (!canvas.current || !showSheets) return;
    const root = canvas.current;
    function sync() {
      const next = Array.from(root.querySelectorAll<HTMLElement>('.superdoc-page'), (node, i) => ({
        node,
        page: node.dataset.pageIndex === undefined ? i + 1 : Number(node.dataset.pageIndex) + 1,
      }));
      setSheets((prev) =>
        prev.length === next.length &&
        prev.every((s, i) => s.node === next[i].node && s.page === next[i].page)
          ? prev
          : next,
      );
    }
    const observer = new MutationObserver((changes) => {
      if (
        changes.some(
          (c) =>
            c.type === 'attributes' ||
            [...c.addedNodes, ...c.removedNodes].some(
              (n) =>
                n instanceof Element &&
                (n.matches('.superdoc-page') || n.querySelector('.superdoc-page')),
            ),
        )
      )
        sync();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-page-index'],
    });
    sync();
    return () => {
      observer.disconnect();
      setSheets([]);
    };
  }, [canvas, showSheets]);
  const layout = metrics?.getSnapshot().pages;
  return (
    <PaperInk.Provider value={value}>
      {mode && tools}
      {mode && statusHost && createPortal(<WordSyncStatus label={wordStatus} />, statusHost)}
      {canvas.current && createPortal(options, canvas.current)}
      {sheets.map(({ node, page }) => {
        const anchor = anchorAt(page);
        const paper = papers[anchor];
        const size = paper && layout?.[page - 1]?.base;
        const notes = allNotes.filter((note) => 'word:' + note.source === anchor);
        const id = mode && notes.some((n) => n.id === selected) ? selected : '';
        return createPortal(
          <>
            {size && paper !== 'current' && (
              <PaperBackground paper={paper} width={size.widthPx} height={size.heightPx} />
            )}
            <div className="word-ink-sheet" data-source={page} data-note={id || undefined}>
              <InkRegion key={id || anchor} page={page} anchor={id ? 'note:' + id : anchor}>
                {null}
              </InkRegion>
              {mode && notes.length > 0 && (
                <div
                  className="ink-note-nav"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {id && (
                    <button type="button" onClick={() => select('')}>
                      返回原文
                    </button>
                  )}
                  <select
                    aria-label={'第 ' + page + ' 页演算纸'}
                    value={id}
                    onChange={(e) => {
                      select(e.target.value);
                    }}
                  >
                    <option value="">原文 · {notes.length} 张演算纸</option>
                    {notes.map((note, i) => (
                      <option key={note.id} value={note.id}>
                        演算页 {i + 1}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </>,
          node,
          'word:' + page,
        );
      })}
    </PaperInk.Provider>
  );
}
