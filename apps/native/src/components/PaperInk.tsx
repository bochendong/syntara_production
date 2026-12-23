import {
  createContext,
  memo,
  useMemo,
  useContext,
  useRef,
  useState,
  useEffect,
  type ReactNode,
  type PointerEvent as ReactPointer,
} from 'react';
import Dexie, { liveQuery } from 'dexie';
import { NotebookPen, X, PenLine, Highlighter, Eraser, Undo2, Redo2, Check } from 'lucide-react';
import { courseInkPrefix, hits, inkPoint, type Mark, type Pen } from '../data/paper-ink';
import './paper.css';

const db = new Dexie('syntara-paper-ink-v1');
db.version(1).stores({ marks: 'id,scope' });
const table = db.table<Mark, string>('marks');
type Action = { mark: Mark; remove: boolean };
export type PageEdit = { nodeId: string; after: number; depth: number };
type Edit = Action | PageEdit;

// A history copy is optional. The saved document itself owns the live marks.
export async function archiveWordInk(scope: string, title: string, marks: Mark[]) {
  if (marks.length)
    await table.bulkAdd(marks.map((mark) => ({ ...mark, scope, title, id: crypto.randomUUID() })));
}
type Ink = {
  beginPen?: () => void;
  ready?: boolean;
  mode?: Pen;
  marks: Mark[];
  byAnchor?: Map<string, Mark[]>;
  commit: (action: Action) => void;
};
export const PaperInk = createContext<Ink>({ marks: [], commit: () => {} });
export function usePaperInk(
  title: string,
  scope?: string,
  control?: {
    extra?: ReactNode;
    ribbon?: boolean;
    word?: {
      initial?: Mark[];
      changed: () => void;
      dirty: boolean;
      note: boolean;
      historyScope?: string;
    };
    pageHistory?: (edit: PageEdit, redo: boolean) => Promise<boolean>;
    mode: Pen | undefined;
    pen: (mode?: Pen) => void;
  },
) {
  const [localMode, setLocalMode] = useState<Pen>();
  const { mode, pen } = control ?? { mode: localMode, pen: setLocalMode };
  const word = control?.word;
  const documentInk = !!word;
  const initial = word?.initial;
  const [marks, set] = useState<Mark[]>(() => initial ?? []);
  const [undo, history] = useState<Edit[]>([]);
  const [redo, future] = useState<Edit[]>([]);
  const [state, status] = useState(scope ? '读取笔迹…' : '临时板书');
  const [ready, enable] = useState(!scope || !!initial);
  const pending = useRef(0);
  const failed = useRef(false);
  useEffect(() => {
    if (!scope) return;
    // Old Word files only had a local overlay. Import it once, never
    // overwrite a live document (or a newly erased stroke) from IndexedDB.
    if (documentInk) {
      let live = true;
      void table
        .where('scope')
        .equals(scope)
        .sortBy('created')
        .then(
          (rows) => {
            if (!live) return;
            set((prev) => [
              ...prev,
              ...rows.filter(
                (m) => m.anchor.startsWith('note:') || (!initial && m.anchor.startsWith('word:')),
              ),
            ]);
            enable(true);
            status('本机笔记');
          },
          () => {
            if (!live) return;
            status('本机笔记无法读取');
            enable(true);
          },
        );
      return () => {
        live = false;
      };
    }
    const subscription = liveQuery(() =>
      table.where('scope').equals(scope).sortBy('created'),
    ).subscribe({
      next: (rows) => {
        if (!failed.current) {
          set(rows);
          enable(true);
          if (!pending.current) status('本机笔记');
        }
      },
      error: () => {
        failed.current = true;
        status('笔记无法读取');
      },
    });
    return () => subscription.unsubscribe();
  }, [scope, documentInk, initial]);
  function apply({ mark, remove }: Action) {
    set((prev) =>
      remove
        ? prev.filter((m) => m.id !== mark.id)
        : [...prev.filter((m) => m.id !== mark.id), mark],
    );
    if (word && !mark.anchor.startsWith('note:')) {
      word.changed();
      return;
    }
    if (!scope) return;
    pending.current++;
    if (!failed.current) status('保存中…');
    void Promise.resolve<void | string>(
      remove ? table.delete(mark.id) : table.put({ ...mark, scope }),
    )
      .catch(() => {
        failed.current = true;
        status('未能保存，请勿关闭');
      })
      .finally(() => {
        pending.current--;
        if (!pending.current && !failed.current) status('已存本机');
      });
  }
  const record = (action: Edit) => {
    history((list) => [...list.slice(-99), action]);
    future([]);
  };
  const commit = (action: Action) => {
    action.mark.title = title;
    apply(action);
    record(action);
  };
  const byAnchor = useMemo(() => {
    const grouped = new Map<string, Mark[]>();
    for (const mark of marks) {
      const group = grouped.get(mark.anchor);
      if (group) group.push(mark);
      else grouped.set(mark.anchor, [mark]);
    }
    return grouped;
  }, [marks]);
  async function undoStroke() {
    const action = undo.at(-1);
    if (!action) return;
    if ('mark' in action) apply({ ...action, remove: !action.remove });
    else if (!(await control?.pageHistory?.(action, false))) return;
    history(undo.slice(0, -1));
    future([...redo, action]);
  }
  async function redoStroke() {
    const action = redo.at(-1);
    if (!action) return;
    if ('mark' in action) apply(action);
    else if (!(await control?.pageHistory?.(action, true))) return;
    history([...undo, action]);
    future(redo.slice(0, -1));
  }
  const historyScope = word?.historyScope ?? scope;
  const tools = (
    <div className="paper-pens" role="group" aria-label="纸上书写">
      {!mode ? (
        <>
          {scope && <NotebookHistory scope={scope} />}
          <button
            disabled={!ready}
            aria-label={control ? '手写' : '书写'}
            title={state}
            onClick={() => pen('pen')}
          >
            <PenLine />
            {control ? '手写' : '书写'}
          </button>
        </>
      ) : (
        <>
          <small
            role="status"
            data-error={state.includes('无法') || state.includes('未能') || undefined}
            title={word && !word.note ? '保存和导出 Word 时会包含正文页上的笔迹' : undefined}
          >
            {word && !word.note && ready && !state.includes('无法')
              ? word.dirty
                ? '文档待保存'
                : '随文档保存'
              : state}
          </small>
          {(
            [
              ['pen', '钢笔', PenLine],
              ['marker', '荧光笔', Highlighter],
              ['erase', '整笔擦除', Eraser],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              title={label}
              aria-label={label}
              aria-pressed={mode === key}
              onClick={() => pen(key)}
            >
              <Icon />
              {control?.ribbon && <span>{key === 'erase' ? '橡皮擦' : label}</span>}
            </button>
          ))}
          <button
            aria-label="撤销笔画"
            title="撤销笔画"
            disabled={!undo.length}
            onClick={undoStroke}
          >
            <Undo2 />
            {control?.ribbon && <span>撤销</span>}
          </button>
          <button
            aria-label="重做笔画"
            title="重做笔画"
            disabled={!redo.length}
            onClick={redoStroke}
          >
            <Redo2 />
            {control?.ribbon && <span>重做</span>}
          </button>
          {control?.extra}
          {control?.ribbon && historyScope && <NotebookHistory scope={historyScope} ribbon />}
          <button title="完成书写" aria-label="完成书写" onClick={() => pen(undefined)}>
            <Check />
            完成
          </button>
        </>
      )}
    </div>
  );
  return {
    value: { ready, mode, marks, byAnchor, commit, beginPen: () => pen('pen') },
    tools,
    record,
    undoStroke,
    redoStroke,
  };
}

const Path = memo(function Path({ mark: m }: { mark: Mark }) {
  const points = m.points.map((p) => [p.x * m.width, p.y * m.height].join(',')).join(' ');
  return (
    <svg aria-hidden="true" viewBox={'0 0 ' + m.width + ' ' + m.height} preserveAspectRatio="none">
      <polyline
        points={m.points.length === 1 ? points + ' ' + points : points}
        fill="none"
        stroke={m.tool === 'pen' ? '#2042a2' : '#ffd22f'}
        strokeWidth={m.tool === 'pen' ? 1.35 + 1.8 * m.points[0].pressure : 16}
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={m.tool === 'pen' ? 1 : 0.38}
      />
    </svg>
  );
});

function NotebookHistory({ scope, ribbon }: { scope: string; ribbon?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entries, list] = useState<Mark[]>([]);
  const [message, setMessage] = useState('');
  async function open() {
    dialog.current?.showModal();
    setMessage('正在查找本机笔迹…');
    try {
      const prefix = courseInkPrefix(scope);
      if (!prefix) throw Error();
      const rows = await table.where('scope').startsWith(prefix).sortBy('created');
      list(rows.reverse());
      setMessage(rows.length ? '' : '这门课程还没有本机笔迹。');
    } catch {
      setMessage('暂时无法读取笔记。');
    }
  }
  const groups = new Map<string, Mark[]>();
  for (const row of entries) {
    const key = JSON.stringify([row.scope, row.anchor, row.frame]);
    const items = groups.get(key) ?? [];
    items.push(row);
    groups.set(key, items);
  }
  return (
    <>
      <button
        aria-label={ribbon ? '笔迹历史' : '本机笔记'}
        title="查看本机留存的各版笔迹"
        onClick={() => void open()}
      >
        <NotebookPen />
        {ribbon && <span>笔迹历史</span>}
      </button>
      <dialog
        ref={dialog}
        className="paper-history"
        aria-label="本课程的本机笔记"
        onClose={() => list([])}
      >
        <header>
          <strong>本课程的本机笔记</strong>
          <button aria-label="关闭笔记" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </header>
        <p>
          {ribbon
            ? '这里展示本机留存的历史版本。正文页上的笔迹会随 Word 文件保存和导出。'
            : '仅展示你在本机写下的笔迹。旧版笔记保留在原版，不会自动贴到新题上。'}
        </p>
        {message ||
          [...groups.entries()].map(([key, items]) => {
            const m = items[0];
            return (
              <section key={key}>
                <strong>
                  {m.title || '课堂讲义'} · {m.scope === scope ? '当前版本' : '其他版本或讲义'}
                </strong>
                <div>
                  {new Date(m.created).toLocaleString()}　{m.page ? '第 ' + m.page + ' 页　' : ''}
                  {m.frame !== undefined ? '定格 ' + (m.frame / 100).toFixed(2) + ' 秒　' : ''}
                  {m.anchor.startsWith('note:') && '演算页　'}
                  {items.length} 笔
                </div>
                <div className="paper-sample" style={{ aspectRatio: m.width + '/' + m.height }}>
                  <div className="paper-surface">
                    {items.map((item) => (
                      <Path key={item.id} mark={item} />
                    ))}
                  </div>
                </div>
              </section>
            );
          })}
      </dialog>
    </>
  );
}

export function InkRegion({
  anchor,
  frame,
  captureFrame,
  children,
  freeze,
  page,
  legacy,
}: {
  page?: number;
  legacy?: boolean;
  anchor?: string;
  frame?: number;
  captureFrame?: () => number;
  children: ReactNode;
  freeze?: () => void;
}) {
  const { ready, mode, marks, byAnchor, commit, beginPen } = useContext(PaperInk);
  const live = useRef<{ pointer: number; mark: Mark; finish: (a: Action) => void } | null>(null);
  const [draft, preview] = useState<Mark>();
  useEffect(
    () => () => {
      const active = live.current;
      if (active) {
        live.current = null;
        active.finish({ mark: active.mark, remove: false });
      }
    },
    [],
  );
  if (!anchor) return <>{children}</>;
  const visible = (byAnchor?.get(anchor) ?? []).filter((m) => m.frame === frame);
  function down(e: ReactPointer<HTMLDivElement>) {
    if (
      legacy ||
      !ready ||
      !e.isPrimary ||
      e.button !== 0 ||
      live.current ||
      e.pointerType === 'touch' ||
      (!mode && e.pointerType !== 'pen')
    )
      return;
    if ((e.target as Element).closest('button,input,select')) return;
    e.stopPropagation();
    const el = e.currentTarget;
    const start = inkPoint(el.getBoundingClientRect(), e);
    e.preventDefault();
    if (!mode && e.pointerType === 'pen') beginPen?.();
    freeze?.();
    if (mode === 'erase') {
      let hit = [...visible].reverse().find((m) => hits(m, start));
      // Older handouts stored strokes relative to individual paragraphs.
      if (!hit && page) {
        for (const region of el
          .closest('.wl-pages')
          ?.querySelectorAll<HTMLElement>('[data-legacy-ink]') ?? []) {
          const box = region.getBoundingClientRect();
          if (
            e.clientX < box.left ||
            e.clientX > box.right ||
            e.clientY < box.top ||
            e.clientY > box.bottom
          )
            continue;
          const point = inkPoint(box, e);
          hit = [...marks]
            .reverse()
            .find((m) => m.anchor === region.dataset.legacyInk && hits(m, point));
          if (hit) break;
        }
      }
      if (hit) commit({ mark: hit, remove: true });
      return;
    }
    el.setPointerCapture(e.pointerId);
    const mark: Mark = {
      id: crypto.randomUUID(),
      scope: '',
      anchor: anchor!,
      page: page ?? (Number(el.closest<HTMLElement>('[data-unit]')?.dataset.inkPage) || undefined),
      frame: captureFrame?.() ?? frame,
      points: [start],
      tool: mode ?? 'pen',
      width: el.offsetWidth,
      height: el.offsetHeight,
      created: performance.timeOrigin + e.timeStamp,
    };
    live.current = { pointer: e.pointerId, mark, finish: commit };
    preview(mark);
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    const a = live.current;
    if (!a || a.pointer !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length ? samples : [e.nativeEvent])
      a.mark.points.push(inkPoint(rect, sample));
    preview({ ...a.mark });
  }
  function end(e: ReactPointer<HTMLDivElement>) {
    const a = live.current;
    if (!a || a.pointer !== e.pointerId) return;
    live.current = null;
    preview(undefined);
    a.finish({ mark: a.mark, remove: false });
  }
  return (
    <div
      className="paper-region"
      data-pen={mode}
      data-paper-page={page}
      data-legacy-ink={legacy ? anchor : undefined}
      onPointerDownCapture={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      {children}
      {(visible.length > 0 || draft) && (
        <div className="paper-surface">
          {visible.map((m) => (
            <Path key={m.id} mark={m} />
          ))}
          {draft && <Path mark={draft} />}
        </div>
      )}
    </div>
  );
}
