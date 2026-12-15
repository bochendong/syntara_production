import {
  createContext,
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
type Ink = {
  beginPen?: () => void;
  ready?: boolean;
  mode?: Pen;
  marks: Mark[];
  commit: (action: Action) => void;
};
export const PaperInk = createContext<Ink>({ marks: [], commit: () => {} });
export function usePaperInk(title: string, scope?: string) {
  const [mode, pen] = useState<Pen>();
  const [marks, set] = useState<Mark[]>([]);
  const [undo, history] = useState<Action[]>([]);
  const [redo, future] = useState<Action[]>([]);
  const [state, status] = useState(scope ? '读取笔迹…' : '临时板书');
  const [ready, enable] = useState(!scope);
  const pending = useRef(0);
  const failed = useRef(false);
  useEffect(() => {
    if (!scope) return;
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
  }, [scope]);
  function apply({ mark, remove }: Action) {
    set((prev) =>
      remove
        ? prev.filter((m) => m.id !== mark.id)
        : [...prev.filter((m) => m.id !== mark.id), mark],
    );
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
  const commit = (action: Action) => {
    action.mark.title = title;
    apply(action);
    history((list) => [...list.slice(-99), action]);
    future([]);
  };
  const tools = (
    <div className="paper-pens" role="group" aria-label="纸上书写">
      {!mode ? (
        <>
          {scope && <NotebookHistory scope={scope} />}
          <button disabled={!ready} aria-label="书写" title={state} onClick={() => pen('pen')}>
            <PenLine />
            书写
          </button>
        </>
      ) : (
        <>
          <small role="status">{state}</small>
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
            </button>
          ))}
          <button
            aria-label="撤销笔画"
            title="撤销笔画"
            disabled={!undo.length}
            onClick={() => {
              const action = undo.at(-1)!;
              apply({ ...action, remove: !action.remove });
              history(undo.slice(0, -1));
              future([...redo, action]);
            }}
          >
            <Undo2 />
          </button>
          <button
            aria-label="重做笔画"
            title="重做笔画"
            disabled={!redo.length}
            onClick={() => {
              const action = redo.at(-1)!;
              apply(action);
              history([...undo, action]);
              future(redo.slice(0, -1));
            }}
          >
            <Redo2 />
          </button>
          <button title="完成书写" aria-label="完成书写" onClick={() => pen(undefined)}>
            <Check />
            完成
          </button>
        </>
      )}
    </div>
  );
  return { value: { ready, mode, marks, commit, beginPen: () => pen('pen') }, tools };
}

function Path({ mark: m }: { mark: Mark }) {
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
}

function NotebookHistory({ scope }: { scope: string }) {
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
        aria-label="本机笔记"
        title="本机笔记 · 查看本课程各版笔迹"
        onClick={() => void open()}
      >
        <NotebookPen />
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
        <p>仅展示你在本机写下的笔迹。旧版笔记保留在原版，不会自动贴到新题上。</p>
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
}: {
  anchor?: string;
  frame?: number;
  captureFrame?: () => number;
  children: ReactNode;
  freeze?: () => void;
}) {
  const { ready, mode, marks, commit, beginPen } = useContext(PaperInk);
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
  const visible = marks.filter((m) => m.anchor === anchor && m.frame === frame);
  function down(e: ReactPointer<HTMLDivElement>) {
    if (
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
      const hit = [...visible].reverse().find((m) => hits(m, start));
      if (hit) commit({ mark: hit, remove: true });
      return;
    }
    el.setPointerCapture(e.pointerId);
    const mark: Mark = {
      id: crypto.randomUUID(),
      scope: '',
      anchor: anchor!,
      page: Number(el.closest<HTMLElement>('[data-unit]')?.dataset.inkPage) || undefined,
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
