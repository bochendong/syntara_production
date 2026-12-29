import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { selectionLocked } from '../word-context';
import { wordDocumentTarget } from '../word-shortcuts';
import { cellEndpoints, clearCellRange } from '../word-table-selection';
import { AnswerTableBlocks, answerRange, atAnswerStart, mutatingKey } from './answer-selection';
import { AnswerTableContext } from './answer-table-session';
import { ExamSection } from './ribbon-extension';
import { isWrittenGrid } from '../problem-bank/written-grid';
import type { EditorRefs, AnswerProps } from './types';

// Keep the prompt protected during focus, select-all, paste and table edits.
export function useAnswerSelection({
  instance,
  canvas,
  answer,
  active,
  file,
  readOnly,
  setNotice,
}: {
  instance: SuperDocInstance | null;
  canvas: EditorRefs['canvas'];
  answer?: AnswerProps['answer'];
  active: boolean;
  file?: File;
  readOnly: boolean;
  setNotice: (message: string) => void;
}) {
  // A part can first mount while solutions are visible. Initialize its grid
  // guard then, but only activate editing once the learner closes the answer.
  const isAnswer = !!answer && !readOnly;
  const promptParagraphs = isAnswer ? answer.promptParagraphs : undefined;
  const table = answer?.table;
  const embeddedGrid = !!(table && answer?.handout);
  const promptBlocks = useRef<Set<string>>(table ? new AnswerTableBlocks() : new Set<string>());
  const firstAnswer = useRef<string | undefined>(undefined);
  const onCellTab = useRef<(() => void) | null>(null);
  const attach = useContext(AnswerTableContext)?.attach;
  const continuous = !!useContext(ExamSection);
  useLayoutEffect(() => {
    const guard = promptBlocks.current;
    const root = canvas.current;
    if (
      !attach ||
      !active ||
      readOnly ||
      !instance ||
      !root ||
      !table ||
      !(guard instanceof AnswerTableBlocks)
    )
      return;
    attach({ instance, root, guard, table });
    return () => attach(null);
  }, [attach, active, readOnly, instance, canvas, table]);
  const selectBody = useCallback(
    async (doc: SuperDocInstance, root: HTMLElement, count: number, all: boolean) => {
      const content = await doc.activeEditor?.doc?.extract({});
      if (!root.isConnected || !root.getClientRects().length) return false;
      const guard = promptBlocks.current;
      const blocks = content?.blocks ?? [];
      if (table && guard instanceof AnswerTableBlocks) guard.update(blocks, table);
      const point = all ? doc.ui.selection.getSnapshot().selectionTarget?.start : undefined;
      const target =
        guard instanceof AnswerTableBlocks
          ? guard.range(point?.kind === 'text' ? point.blockId : undefined, all ? 'all' : 'first')
          : answerRange(blocks, count, guard, all);
      if (!target) throw new Error('缺少作答单元格');
      if (target.start.kind === 'text') firstAnswer.current = target.start.blockId;
      // Set up the guards on every page without stealing the caret from
      // another part when the next page finishes loading.
      if (continuous && !all) return true;
      if (all) clearCellRange(doc, root);
      const applied = doc.ui.selection.apply(target);
      if (!applied.ok) throw new Error();
      doc.focus({ restoreSelection: true, preventScroll: true });
      return true;
    },
    [table, continuous],
  );
  const firstEditable = answer?.handout
    ? undefined
    : (promptParagraphs ?? (!file && !readOnly ? 0 : undefined));
  const focusedEditor = useRef<SuperDocInstance | null>(null);
  // Listen above the editor's hidden IME host. The browser selection belongs
  // to that textarea, not to the visible document. Do not block copy or moving
  // the caret through the question, including backwards selections.
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root || (!promptParagraphs && !table)) return;
    const abort = new AbortController();
    const protect = (event: Event) => {
      if (event.defaultPrevented || !wordDocumentTarget(event.target)) return;
      if (event instanceof KeyboardEvent && !mutatingKey(event)) return;
      if (event instanceof InputEvent && /^history(Undo|Redo)$/.test(event.inputType)) return;
      const selection = instance?.ui.selection.getSnapshot();
      const target = selection?.selectionTarget ?? null;
      const guard = promptBlocks.current;
      const grid = guard instanceof AnswerTableBlocks ? guard : undefined;
      const cells = instance && (!target || grid) ? cellEndpoints(instance) : undefined;
      const block = target?.start.kind === 'text' ? target.start.blockId : undefined;
      if (
        grid &&
        instance &&
        active &&
        event instanceof KeyboardEvent &&
        event.key === 'Tab' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.isComposing &&
        event.keyCode !== 229
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const next = grid.range(block, event.shiftKey ? 'previous' : 'next');
        if (next) {
          clearCellRange(instance, root);
          if (instance.ui.selection.apply(next).ok) onCellTab.current?.();
          instance.focus({ restoreSelection: true, preventScroll: true });
        }
        return;
      }
      const back =
        (event instanceof KeyboardEvent && event.key === 'Backspace') ||
        (event instanceof InputEvent && /^delete.*Backward$/.test(event.inputType));
      if (grid && back && block && atAnswerStart(target, grid.firstBlock(block))) {
        // Backspace at the start of a cell is a no-op, just like Word.
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (
        !grid &&
        back &&
        selection?.empty &&
        target?.start.kind === 'text' &&
        !target.start.offset
      ) {
        // A replacement spanning multiple paragraphs may keep the last ID.
        const paragraphs = root.querySelectorAll<HTMLElement>(
          '.ts-para[data-block-id][data-layout-story="body"]',
        );
        const first = Array.from(paragraphs).find((p) => !guard.has(p.dataset.blockId!));
        if (first && guard.has(paragraphs[0].dataset.blockId!))
          firstAnswer.current = first.dataset.blockId;
      }
      if (
        active &&
        selection?.status === 'ready' &&
        !selectionLocked(target, guard, cells) &&
        !(back && !grid && atAnswerStart(target, firstAnswer.current)) &&
        !(
          grid &&
          (event.type === 'drop' ||
            (event instanceof KeyboardEvent &&
              event.key === 'Enter' &&
              (event.ctrlKey || event.metaKey)))
        ) &&
        !(
          event.type === 'drop' &&
          event instanceof MouseEvent &&
          selectionLocked(
            instance?.ui.contextMenu.contextAt({ x: event.clientX, y: event.clientY }).position
              ?.target,
            guard,
          )
        )
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (active && event.type !== 'input')
        setNotice(
          table && isWrittenGrid(table)
            ? '请在作答格或表格下方的说明区编辑。'
            : grid
              ? '请在作答单元格内编辑。'
              : '题面只读，请在下方作答。',
        );
    };
    for (const type of [
      'keydown',
      'beforeinput',
      'input',
      'compositionstart',
      'compositionupdate',
      'compositionend',
      'cut',
      'paste',
      'drop',
    ])
      root.addEventListener(type, protect, { capture: true, signal: abort.signal });
    return () => abort.abort();
  }, [active, canvas, instance, promptParagraphs, setNotice, table]);
  const answerEdited = useEffectEvent((doc: SuperDocInstance) => answer?.changed(doc));
  // Document changes include typing, IME commits and undo in the paginated editor.
  useLayoutEffect(() => {
    if (!isAnswer || !instance) return;
    const guard = promptBlocks.current;
    let revision = 0;
    function refreshGrid(doc: SuperDocInstance) {
      if (!table || !(guard instanceof AnswerTableBlocks)) return;
      // Splitting paragraphs and undo can replace paragraph IDs inside a cell.
      const version = ++revision;
      void Promise.resolve(doc.activeEditor?.doc?.extract({}))
        .then((content) => {
          if (version === revision && content) guard.update(content.blocks, table);
        })
        .catch(() => {
          if (version === revision) setNotice('无法读取作答格，请重新打开本题。');
        });
    }
    // The reader owns the prompt and scroll position. Index the cells as soon
    // as layout is ready without selecting the first one or focusing the sheet.
    if (embeddedGrid) refreshGrid(instance);
    const stop = instance.ui.document.onChange(() => {
      answerEdited(instance);
      refreshGrid(instance);
    });
    return () => {
      revision++;
      stop();
    };
  }, [isAnswer, instance, table, setNotice, embeddedGrid]);
  useEffect(() => {
    if (firstEditable === undefined || !active || !instance || !canvas.current) return;
    // Closing the solution unlocks every mounted part at once. As on initial
    // load, leave focus to the learner instead of reactivating each section.
    if ((!isAnswer || continuous) && focusedEditor.current === instance) return;
    const root = canvas.current;
    // Waiting for the first painted paragraph avoids focusing a hidden IME host.
    let done = false;
    const focus = () => {
      if (done || !root.getClientRects().length) return;
      const line = root.querySelector('.ts-para, .superdoc-fragment');
      const rect = line?.getBoundingClientRect();
      if (!rect?.height) return;
      done = true;
      if (root.querySelector('.we-surface, .word-scratch-layer :focus')) return;
      if (focusedEditor.current === instance) {
        instance.focus({ restoreSelection: true, preventScroll: true });
        return;
      }
      void selectBody(instance, root, firstEditable, false)
        .then((ok) => {
          if (ok) focusedEditor.current = instance;
        })
        .catch(() => {
          if (isAnswer) setNotice('请在题目下方点击开始作答。');
        });
    };
    const stop = instance.ui.viewport.observe(focus);
    const frame = requestAnimationFrame(focus);
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [firstEditable, active, instance, isAnswer, continuous, canvas, setNotice, selectBody]);

  return { promptParagraphs, promptBlocks, selectBody, onCellTab };
}
