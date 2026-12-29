import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { SuperDocInstance } from '@superdoc/react';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import { tableAnswerColumns, tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import { isWrittenGrid, writtenNotes } from './written-grid';

type Draft = { text: string; word: Blob };
type Publish = (text: string, cells?: Record<string, string>, wordDocx?: string) => void;
type Pending = {
  instance: SuperDocInstance;
  key: string;
  publish: Publish;
  table?: NotebookProblemPublicTable;
};

// Scrolling a multipart paper doesn't change the active editor. Put the
// question's history on the sheet in view, even if the caret stayed higher up.
export function visibleExamPart(root: HTMLElement | null) {
  const flow = root?.querySelector('.exam-word-flow');
  if (!flow) return;
  const viewport = flow.getBoundingClientRect();
  let visible = 0;
  let label: string | undefined;
  for (const part of flow.querySelectorAll<HTMLElement>('.exam-word-part')) {
    const bounds = part.getBoundingClientRect();
    const height = Math.min(viewport.bottom, bounds.bottom) - Math.max(viewport.top, bounds.top);
    if (height > visible) {
      visible = height;
      label = part.dataset.part;
    }
  }
  return label;
}

// Compare only answer values in sheet order. A missing key and an empty
// answer are equivalent, including after visiting the split view.
export function tableDraftKey(table: NotebookProblemPublicTable, cells: Record<string, string>) {
  const columns = tableAnswerColumns(table);
  const values = table.rows.map((row) =>
    columns.map((column) => cells[tableCellKey(row.id, column.id)] ?? ''),
  );
  if (isWrittenGrid(table)) values.push([cells[writtenNotes] ?? '']);
  return JSON.stringify(values);
}

// The DOCX belongs only to this open practice session. Grading, history and
// synchronization still use the existing answer schema, never the entire file.
export function createExamDrafts() {
  return { documents: new Map<string, Draft>(), scratch: new Map<string, string>() };
}

export function useExamWord(
  key: string,
  onText: Publish,
  table?: NotebookProblemPublicTable,
  drafts?: ReturnType<typeof createExamDrafts>,
  readDocument?: (word: Blob) => Promise<{ text: string; wordDocx: string }>,
) {
  // A handout stays open while its practice pane closes. Share only the drafts,
  // never a pending Word export or a mounted editor.
  const [{ documents, scratch }] = useState(() => drafts ?? createExamDrafts());
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const owner = useRef<string | undefined>(key);
  const pending = useRef(new Map<string, Pending>());
  const writing = useRef<Promise<boolean> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const locked = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const publish = useRef(onText);
  useLayoutEffect(() => {
    publish.current = onText;
  });
  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    // Detach the entire queue, including any navigation awaiting an old export.
    pending.current = new Map();
    writing.current = null;
    locked.current = false;
    setDirty(false);
    setError('');
  }, []);
  useLayoutEffect(() => {
    owner.current = key;
    return () => {
      owner.current = undefined;
      clear();
    };
  }, [key, clear]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const queue = pending.current;
    const drain = async () => {
      // A Map iterator also visits edits appended during an export. Supersede
      // only the edited page, never another part awaiting its own export.
      for (const request of queue.values()) {
        if (queue !== pending.current) return false;
        const current = () => pending.current.get(request.key) === request;
        try {
          const word = await request.instance.export({
            triggerDownload: false,
            commentsType: 'external',
            isFinalDoc: false,
          });
          if (!current()) continue;
          if (!word?.size) throw new Error('无法保存作答，请保留当前页面并重试。');
          const { readBankWordAnswer, readBankWordTable } =
            await import('../chat-rich/word-answer');
          const cells = request.table && (await readBankWordTable(word, request.table));
          const snapshot = await readDocument?.(word);
          const text =
            snapshot?.text ??
            (request.table && cells
              ? tableDraftKey(request.table, cells)
              : await readBankWordAnswer(word));
          if (!current()) continue;
          documents.set(request.key, { text, word });
          if (locked.current) flushSync(() => request.publish(text, cells, snapshot?.wordDocx));
          else request.publish(text, cells, snapshot?.wordDocx);
          if (current()) queue.delete(request.key);
        } catch (cause) {
          // Save the other pages, retaining this one for retry and blocking navigation.
          if (current())
            setError(cause instanceof Error ? cause.message : '无法读取作答，请重试。');
        }
      }
      if (queue !== pending.current || queue.size) return false;
      setDirty(false);
      setError('');
      return true;
    };
    const task = (writing.current ??= drain());
    try {
      return await task;
    } finally {
      if (writing.current === task) writing.current = null;
    }
  }, [documents, readDocument]);
  const changedPart = useCallback(
    (
      instance: SuperDocInstance,
      draftKey: string,
      save: Publish,
      grid?: NotebookProblemPublicTable,
    ) => {
      if (owner.current !== key) return;
      pending.current.delete(draftKey);
      pending.current.set(draftKey, { instance, key: draftKey, publish: save, table: grid });
      setDirty(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 360);
    },
    [key, flush],
  );
  function changed(instance: SuperDocInstance) {
    changedPart(instance, key, (text, cells, docx) => publish.current(text, cells, docx), table);
  }
  const before = useCallback(
    (action: () => void) => {
      if (locked.current) return;
      if (root.current?.querySelector('.we-mode')) {
        setError('请先按回车完成公式，或在公式菜单中选择“取消公式”。');
        return;
      }
      const queue = pending.current;
      if (!queue.size) {
        setError('');
        return action();
      }
      locked.current = true;
      const sheet = root.current;
      void flush().then((saved) => {
        if (pending.current !== queue) return;
        locked.current = false;
        if (saved && !queue.size && sheet?.isConnected && root.current === sheet) action();
      });
    },
    [flush],
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  return { documents, scratch, root, dirty, error, changed, changedPart, flush, before, clear };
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
