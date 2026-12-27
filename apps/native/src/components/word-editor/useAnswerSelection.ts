import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { selectionLocked } from '../word-context';
import { wordDocumentTarget } from '../word-shortcuts';
import { cellEndpoints, clearCellRange } from '../word-table-selection';
import { answerRange, atAnswerStart, mutatingKey } from './answer-selection';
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
  const isAnswer = !!answer;
  const promptParagraphs = answer?.promptParagraphs;
  const promptBlocks = useRef(new Set<string>());
  const firstAnswer = useRef<string | undefined>(undefined);
  async function selectBody(doc: SuperDocInstance, root: HTMLElement, count: number, all: boolean) {
    const content = await doc.activeEditor?.doc?.extract({});
    if (!root.isConnected || !root.getClientRects().length) return false;
    const target = answerRange(content?.blocks ?? [], count, promptBlocks.current, all);
    if (target.start.kind === 'text') firstAnswer.current = target.start.blockId;
    if (all) clearCellRange(doc, root);
    const applied = doc.ui.selection.apply(target);
    if (!applied.ok) throw new Error();
    doc.focus({ restoreSelection: true, preventScroll: true });
    return true;
  }
  const firstEditable = promptParagraphs ?? (!file && !readOnly ? 0 : undefined);
  const focusedEditor = useRef<SuperDocInstance | null>(null);
  // Listen above the editor's hidden IME host. The browser selection belongs
  // to that textarea, not to the visible document. Do not block copy or moving
  // the caret through the question, including backwards selections.
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root || !promptParagraphs) return;
    const abort = new AbortController();
    const protect = (event: Event) => {
      if (event.defaultPrevented || !wordDocumentTarget(event.target)) return;
      if (event instanceof KeyboardEvent && !mutatingKey(event)) return;
      if (event instanceof InputEvent && /^history(Undo|Redo)$/.test(event.inputType)) return;
      const selection = instance?.ui.selection.getSnapshot();
      const target = selection?.selectionTarget ?? null;
      const guard = promptBlocks.current;
      const cells = instance && !target ? cellEndpoints(instance) : undefined;
      const back =
        (event instanceof KeyboardEvent && event.key === 'Backspace') ||
        (event instanceof InputEvent && /^delete.*Backward$/.test(event.inputType));
      if (back && selection?.empty && target?.start.kind === 'text' && !target.start.offset) {
        // A replacement spanning multiple paragraphs may keep the last ID.
        const paragraphs = root.querySelectorAll<HTMLElement>('.ts-para[data-block-id]');
        const first = Array.from(paragraphs).find((p) => !guard.has(p.dataset.blockId!));
        if (first && guard.has(paragraphs[0].dataset.blockId!))
          firstAnswer.current = first.dataset.blockId;
      }
      if (
        active &&
        selection?.status === 'ready' &&
        !selectionLocked(target, guard, cells) &&
        !(back && atAnswerStart(target, firstAnswer.current)) &&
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
      if (active && event.type !== 'input') setNotice('题面只读，请在下方作答。');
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
  }, [active, canvas, instance, promptParagraphs, setNotice]);
  const answerEdited = useEffectEvent((doc: SuperDocInstance) => answer?.changed(doc));
  // Document changes include typing, IME commits and undo in the paginated editor.
  useEffect(() => {
    if (isAnswer && instance) return instance.ui.document.onChange(() => answerEdited(instance));
  }, [isAnswer, instance]);
  useEffect(() => {
    if (firstEditable === undefined || !active || !instance || !canvas.current) return;
    if (!isAnswer && focusedEditor.current === instance) return;
    const root = canvas.current;
    // Waiting for the first painted paragraph avoids focusing a hidden IME host.
    let done = false;
    const focus = () => {
      if (done || !root.getClientRects().length) return;
      const line = root.querySelector('.ts-para, .superdoc-fragment');
      const rect = line?.getBoundingClientRect();
      if (!rect?.height) return;
      done = true;
      if (root.querySelector('.we-surface')) return;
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
  }, [firstEditable, active, instance, isAnswer, canvas, setNotice]);

  return { promptParagraphs, promptBlocks, selectBody };
}
