import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Dexie from 'dexie';
import type { SuperDocInstance } from '@superdoc/react';
import type { HandwritingPage } from '../../data/handwriting-draft';

export type PracticeDraft = {
  page: HandwritingPage;
  text: string;
  writing: boolean;
  word?: Blob;
};

const db = new Dexie('syntara-workspace-practice-v1');
db.version(1).stores({ drafts: '' });
const drafts = db.table<PracticeDraft, string>('drafts');
// A tab can be reopened while the previous editor is still exporting the final keystroke.
const pending = new Map<string, Promise<boolean>>();

export function usePracticeDraft(key: string) {
  const [draft, setDraft] = useState<PracticeDraft>();
  const current = useRef<PracticeDraft | undefined>(undefined);
  const [status, setStatus] = useState('正在读取…');
  const revision = useRef(0);
  const unsaved = useRef(false);
  const editor = useRef<SuperDocInstance | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    let live = true;
    async function open() {
      const saved = await pending.get(key);
      const value = await drafts.get(key);
      if (!live) return;
      current.current = value ?? {
        writing: false,
        page: { imageId: crypto.randomUUID(), strokes: [] },
        text: '',
      };
      setDraft(current.current);
      setStatus(saved === false ? '上次保存失败，请核对草稿' : value ? '已保存' : '');
    }
    void open().catch(() => {
      if (live) setStatus('无法读取本机草稿，请重新打开练习。');
    });
    return () => {
      live = false;
    };
  }, [key]);

  const persist = useCallback(
    (instance?: SuperDocInstance) => {
      const token = ++revision.current;
      unsaved.current = true;
      setStatus('保存中…');
      async function write() {
        if (instance) {
          const word = await instance.export({
            triggerDownload: false,
            commentsType: 'external',
            isFinalDoc: false,
          });
          if (!word?.size) throw new Error();
          if (token !== revision.current) return false;
          current.current = { ...current.current!, word, text: '' };
          setDraft(current.current);
        }
        await drafts.put(current.current!, key);
        if (token === revision.current) {
          unsaved.current = false;
          setStatus('已保存');
        }
        return true;
      }
      const task = write().catch(() => {
        if (token === revision.current) {
          if (instance) editor.current = instance;
          setStatus('保存失败，请勿关闭');
        }
        return false;
      });
      pending.set(key, task);
      void task.then(() => {
        if (pending.get(key) === task) pending.delete(key);
      });
      return task;
    },
    [key],
  );

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const instance = editor.current;
    editor.current = null;
    const task = pending.get(key);
    const saved = await (instance
      ? persist(instance)
      : (task ?? (unsaved.current ? persist() : undefined)));
    if (saved === false || editor.current || unsaved.current) return;
    return current.current;
  }, [key, persist]);

  useLayoutEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (editor.current || pending.has(key) || unsaved.current) event.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      void flush();
    };
  }, [key, flush]);

  function changed(instance: SuperDocInstance) {
    revision.current++;
    editor.current = instance;
    setStatus('保存中…');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 350);
  }

  function update(patch: Partial<PracticeDraft>) {
    current.current = { ...current.current!, ...patch };
    setDraft(current.current);
    void persist();
  }
  return { draft, status, update, changed, flush };
}
