import { useEffect, useEffectEvent, useRef } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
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
  async function selectBody(doc: SuperDocInstance, root: HTMLElement, count: number, all: boolean) {
    const content = await doc.activeEditor?.doc?.extract({});
    if (!root.isConnected || !root.getClientRects().length) return false;
    const blocks = content?.blocks ?? [];
    const first = blocks[count];
    const last = blocks.at(-1);
    if (!first || !last) throw new Error();
    promptBlocks.current = new Set(blocks.slice(0, count).map((block) => block.nodeId));
    const start = { kind: 'text', blockId: first.nodeId, offset: 0 } as const;
    const end = all
      ? ({ kind: 'text', blockId: last.nodeId, offset: last.text.length } as const)
      : start;
    const applied = doc.ui.selection.apply({ kind: 'selection', start, end });
    if (!applied.ok) throw new Error();
    doc.focus({ restoreSelection: true, preventScroll: true });
    return true;
  }
  const firstEditable = promptParagraphs ?? (!file && !readOnly ? 0 : undefined);
  const focusedEditor = useRef<SuperDocInstance | null>(null);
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
