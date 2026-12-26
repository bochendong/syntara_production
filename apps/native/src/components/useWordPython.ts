import { useState, useRef, useEffect } from 'react';
import type { WordCell } from '../../../../lib/teaching-activity';
import type { SuperDocInstance } from '@superdoc/react';
import { cellGroup } from './word-table';
export const block = (nodeId: string) =>
  ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
const direct = { changeMode: 'direct' } as const;
export const codeFontSize = (cell: WordCell) => cell.size ?? 14;
export const sourceHeight = (c: WordCell) => 46 + 22 * Math.min(12, c.code.split('\n').length);
export const height = (c: WordCell) =>
  sourceHeight(c) +
  24 +
  (c.output ? (c.collapsed ? 28 : 14 + 22 * Math.min(8, c.output.split('\n').length)) : 0);
export function useWordPython(
  initial: WordCell[] = [],
  teacher?: {
    instance: SuperDocInstance | null;
    changed: () => void;
    notice: (s: string) => void;
  },
  storage?: string,
) {
  const key = storage && 'word-python:' + storage;
  const [cells, set] = useState(() => {
    if (key)
      try {
        const edits = JSON.parse(localStorage.getItem(key) || '{}');
        return initial.map((c) =>
          typeof edits[c.id] === 'string' && edits[c.id].length <= 32000 && edits[c.id] !== c.code
            ? { ...c, code: edits[c.id], output: undefined, count: undefined }
            : c,
        );
      } catch {
        /* Storage may be disabled. */
      }
    return initial;
  });
  const [selected, select] = useState<string>();
  const [active, activate] = useState(false);
  const current = cells.find((c) => c.id === selected);
  const [busy, running] = useState<string>();
  const worker = useRef<Worker | null>(null);
  const count = useRef(0);
  const executing = useRef(false);
  const timer = useRef<number>(0);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
      window.clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!key || !cells.length) return;
    try {
      localStorage.setItem(
        key,
        JSON.stringify(Object.fromEntries(cells.map((c) => [c.id, c.code]))),
      );
    } catch {
      /* Keep the experiment in memory. */
    }
  }, [key, cells]);
  useEffect(() => {
    if (!selected) return;
    function outside(e: MouseEvent) {
      if (
        !(e.target as Element).closest('.wp-cell,.word-ribbon,.wr-tabs,[aria-label="代码工具"]')
      ) {
        select(undefined);
        activate(false);
      }
    }
    document.addEventListener('click', outside, true);
    return () => document.removeEventListener('click', outside, true);
  }, [selected]);
  function focus(id: string) {
    if (teacher?.instance && selected !== id) {
      // Keep question and option tools anchored to the selected code block.
      const start = { kind: 'text' as const, blockId: id, offset: 0 };
      teacher.instance.ui.selection.apply({ kind: 'selection', start, end: start });
    }
    select(id);
    activate(true);
  }
  const selection = teacher?.instance?.ui.selection;
  useEffect(() => {
    if (!selection || !selected) return;
    return selection.observe(() => {
      // SuperDoc may replay its previous caret after a layout pass. While
      // typing in the overlay the textarea owns the active code tools.
      if (document.activeElement?.closest('.wp-cell')) return;
      const point = selection.getSnapshot().selectionTarget?.start;
      if (point?.kind === 'text' && point.blockId !== selected) {
        select(undefined);
        activate(false);
      }
    });
  }, [selection, selected]);
  function patch(id: string, values: Partial<WordCell>) {
    set((rows) => rows.map((c) => (c.id === id ? { ...c, ...values } : c)));
    teacher?.changed();
  }
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    executing.current = false;
    count.current = 0;
    window.clearTimeout(timer.current);
    running(undefined);
  }
  function run(queue: WordCell[]) {
    if (executing.current || !queue.length) return;
    const w = (worker.current ??= new Worker(
      new URL('../data/word-python.worker.ts', import.meta.url),
      { type: 'module' },
    ));
    executing.current = true;
    function next(index: number) {
      const c = queue[index];
      if (!c) {
        executing.current = false;
        running(undefined);
        return;
      }
      running(c.id);
      const n = ++count.current;
      function fail(output: string) {
        if (worker.current !== w) return;
        stop();
        patch(c.id, {
          count: n,
          error: true,
          output: output + '（运行环境已重置）',
          collapsed: false,
        });
      }
      timer.current = window.setTimeout(() => fail('Python 加载超时'), 45000);
      w.onerror = () => fail('Python 加载失败');
      w.onmessage = ({ data }) => {
        if (worker.current !== w) return;
        window.clearTimeout(timer.current);
        if (data.type === 'ready') {
          timer.current = window.setTimeout(() => fail('运行超过 10 秒'), 10000);
          return;
        }
        if (data.type === 'limit') {
          fail(data.output + '\n输出过长');
          return;
        }
        patch(c.id, { output: data.output, count: n, error: data.error, collapsed: false });
        if (data.error) {
          executing.current = false;
          running(undefined);
        } else next(index + 1);
      };
      w.postMessage({
        code: c.code,
        indexURL: new URL(import.meta.env.BASE_URL + 'python-runtime/', window.location.href).href,
      });
    }
    next(0);
  }
  const instance = teacher?.instance;
  const doc = instance?.activeEditor?.doc;
  async function add(before?: string) {
    if (!instance || !doc) return;
    if (cells.length >= 100) return teacher?.notice('每份讲义最多支持 100 个代码块。');
    const point = instance.ui.selection.getSnapshot().selectionTarget?.start;
    const anchor = current?.id ?? (point?.kind === 'text' ? point.blockId : undefined);
    try {
      const added = await cellGroup(doc, async () => {
        const result = await doc.create.paragraph(
          {
            at: before
              ? { kind: 'before', target: block(before) }
              : anchor
                ? { kind: 'after', target: block(anchor) }
                : { kind: 'documentEnd' },
            text: 'Python',
          },
          direct,
        );
        if (!result.success) throw Error();
        const id = result.paragraph.nodeId;
        const cell = { id, code: '' };
        await doc.format.paragraph.setSpacing(
          { target: block(id), line: height(cell) * 15, lineRule: 'atLeast', before: 0, after: 0 },
          direct,
        );
        if (!before)
          await doc.create.paragraph(
            { at: { kind: 'after', target: block(id) }, text: ' ' },
            direct,
          );
        return cell;
      });
      set((rows) => [...rows, added]);
      focus(added.id);
      teacher?.changed();
    } catch {
      teacher?.notice('请在正文段落中插入代码块。');
    }
  }
  async function remove() {
    if (!doc || !current) return;
    try {
      const result = await doc.blocks.delete({ target: block(current.id) }, direct);
      if (!result.success) throw Error();
      set((rows) => rows.filter((c) => c.id !== current.id));
      select(undefined);
      teacher?.changed();
    } catch {
      teacher?.notice('无法删除代码块。');
    }
  }
  async function runRange(id?: string, direction?: 'before' | 'after') {
    try {
      let ordered = cells;
      if (doc) {
        const ids = (await doc.extract({})).blocks.map((b) => b.nodeId);
        ordered = cells
          .filter((c) => ids.includes(c.id))
          .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      }
      if (!id) return run(ordered);
      const index = ordered.findIndex((c) => c.id === id);
      if (index < 0) return;
      run(direction === 'before' ? ordered.slice(0, index + 1) : ordered.slice(index));
    } catch {
      teacher?.notice('无法读取代码块顺序，请重试。');
    }
  }
  function restore(id: string) {
    const source = initial.find((c) => c.id === id);
    if (source) set((rows) => rows.map((c) => (c.id === id ? source : c)));
  }
  return {
    runAll: () => runRange(),
    runRange,
    restore,
    cells,
    current,
    focus,
    activate,
    active: active && !!current,
    busy,
    patch,
    stop,
    run,
    add,
    remove: teacher ? remove : undefined,
    instance,
  };
}
export type Notebook = ReturnType<typeof useWordPython>;
