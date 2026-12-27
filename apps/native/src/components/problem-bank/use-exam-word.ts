import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { SuperDocInstance } from '@superdoc/react';

type Draft = { text: string; word: Blob };
type Pending = { instance: SuperDocInstance; key: string };

// The DOCX belongs only to this open practice session. Grading, history and
// synchronization still use the existing answer schema, never the entire file.
export function useExamWord(key: string, onText: (text: string) => void) {
  const [documents] = useState(() => new Map<string, Draft>());
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<Pending | null>(null);
  const writing = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const locked = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const publish = useRef(onText);
  useLayoutEffect(() => {
    publish.current = onText;
  });
  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    pending.current = null;
    setDirty(false);
    setError('');
  }, []);
  useLayoutEffect(() => clear, [key, clear]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    while (pending.current) {
      const request = pending.current;
      // Serialize exports. A keystroke arriving during an export supersedes
      // that result and must be included before moving to another question.
      const write = async () => {
        const word = await request.instance.export({
          triggerDownload: false,
          commentsType: 'external',
          isFinalDoc: false,
        });
        if (request !== pending.current) return;
        if (!word?.size) throw new Error('无法保存作答，请保留当前页面并重试。');
        const { readBankWordAnswer } = await import('../chat-rich/word-answer');
        const text = await readBankWordAnswer(word);
        if (request !== pending.current) return;
        const draft = { text, word };
        documents.set(request.key, draft);
        pending.current = null;
        if (locked.current) flushSync(() => publish.current(text));
        else publish.current(text);
        setDirty(false);
        setError('');
      };
      const task = (writing.current ??= write());
      try {
        await task;
      } catch (cause) {
        if (request === pending.current) {
          setError(cause instanceof Error ? cause.message : '无法读取作答，请重试。');
          return false;
        }
      } finally {
        if (writing.current === task) writing.current = null;
      }
    }
    return true;
  }, [documents]);
  function changed(instance: SuperDocInstance) {
    pending.current = { key, instance };
    setDirty(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 360);
  }
  const before = useCallback(
    (action: () => void) => {
      if (locked.current) return;
      if (root.current?.querySelector('.we-mode')) {
        setError('请先按回车完成公式，或按 Esc 取消。');
        return;
      }
      if (!pending.current) {
        setError('');
        return action();
      }
      locked.current = true;
      const sheet = root.current;
      void flush().then((saved) => {
        locked.current = false;
        if (saved && sheet?.isConnected && root.current === sheet) action();
      });
    },
    [flush],
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  return { documents, root, dirty, error, changed, flush, before, clear };
}

// Resolve the callback after the final text has reached the grading state.
// This also keeps the navigation functions stable while typing.
export function useAfterWordSave<Args extends unknown[]>(
  before: (action: () => void) => void,
  action: (...args: Args) => void,
) {
  const latest = useRef(action);
  useLayoutEffect(() => {
    latest.current = action;
  });
  return useCallback((...args: Args) => before(() => latest.current(...args)), [before]);
}

export function wordCanShowPrompt(content: Record<string, unknown>, text: string) {
  const images = (content.assets as { images?: unknown[] } | undefined)?.images;
  // The locked text converter does not import arbitrary media or Markdown tables.
  return !images?.length && !content.memoryDiagram && !/!\[|`{3}|^\s*\|.*\|/m.test(text);
}
