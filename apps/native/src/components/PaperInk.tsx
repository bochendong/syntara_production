import {
  createContext,
  memo,
  useMemo,
  useId,
  useRef,
  useState,
  useEffect,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { liveQuery } from 'dexie';
import { wordChannel, type WordBase } from '../data/word-ink-sync';
import { LiveInk } from '../data/lesson-ink-live';
import { inkDB as db, inkMarks as table, watchLessonInk } from '../data/lesson-ink-sync';
import {
  NotebookPen,
  X,
  PenLine,
  Pencil,
  Highlighter,
  Eraser,
  LassoSelect,
  Undo2,
  Redo2,
  Check,
  Save,
} from 'lucide-react';
import {
  courseInkPrefix,
  editMarks,
  markLook,
  type InkEdit,
  type Mark,
  type Pen,
} from '../data/paper-ink';
import { strokeOutline } from '../lib/ink-stroke';
import { readInkTools, saveInkTools, type InkToolSettings } from '../lib/ink-tools';
import { markStroke, type PaperSheet, type PaperStroke } from '../lib/paper-strokes';
import { wordInkDefaults } from '../lib/word-ink-colors';
import { InkOptions } from './problem-bank/ink-toolbar';
import './problem-bank/handwriting-answer-input.css';
import './paper.css';

export type PageEdit = { nodeId: string; after: number; depth: number };
type Edit = InkEdit | PageEdit;

// A history copy is optional. The saved document itself owns the live marks.
export async function archiveWordInk(scope: string, title: string, marks: Mark[]) {
  if (marks.length)
    await table.bulkAdd(marks.map((mark) => ({ ...mark, scope, title, id: crypto.randomUUID() })));
}
export type PaperSelection = {
  frame?: number;
  sheet: PaperSheet;
  strokes: PaperStroke[];
  /** Region px per screen px, so controls keep their size on a zoomed page. */
  unzoom: number;
};
type Ink = {
  liveInk?: LiveInk;
  beginPen?: () => void;
  ready?: boolean;
  mode?: Pen;
  settings?: InkToolSettings;
  marks: Mark[];
  /** What is on the page right now, including an edit that is still under the pen. */
  byAnchor?: Map<string, Mark[]>;
  selection?: PaperSelection;
  select: (selection?: PaperSelection) => void;
  preview: (edit?: InkEdit) => void;
  commit: (edit: InkEdit) => void;
};
export const PaperInk = createContext<Ink>({
  marks: [],
  select: () => {},
  preview: () => {},
  commit: () => {},
});
const PENS = { pen: 'pen', marker: 'highlighter', erase: 'eraser', lasso: 'lasso' } as const;
const WORD_NIBS = [
  ['pencil', '铅笔', Pencil],
  ['ball', '圆珠笔', PenLine],
  ['marker', '荧光笔', Highlighter],
] as const;
type WordNib = (typeof WORD_NIBS)[number][0];
const SHEET_TOOLS = [
  ...WORD_NIBS,
  ['erase', '橡皮', Eraser],
  ['lasso', '套索', LassoSelect],
] as const;

export function usePaperInk(
  title: string,
  scope?: string,
  control?: {
    extra?: ReactNode;
    syncInk?: boolean;
    ribbon?: boolean;
    /** Use Word's drawing tools without attaching the answer to a DOCX sync session. */
    wordTools?: boolean;
    word?: {
      initial?: Mark[];
      liveBase?: WordBase;
      visible?: boolean;
      changed: () => void;
      dirty: boolean;
      save: () => void;
      syncLabel?: string;
      note: boolean;
      historyScope?: string;
    };
    pageHistory?: (edit: PageEdit, redo: boolean) => Promise<boolean>;
    mode: Pen | undefined;
    pen: (mode?: Pen) => void;
  },
) {
  const [localMode, setLocalMode] = useState<Pen>();
  const { mode: tool, pen } = control ?? { mode: localMode, pen: setLocalMode };
  const word = control?.word;
  const documentInk = !!word;
  const wordTools = documentInk || !!control?.wordTools;
  const initial = word?.initial;
  const [marks, set] = useState<Mark[]>(() => initial ?? []);
  const [undo, history] = useState<Edit[]>([]);
  const [redo, future] = useState<Edit[]>([]);
  const [state, status] = useState(scope ? '读取笔迹…' : '临时板书');
  const [ready, enable] = useState(!scope || !!initial);
  const [cloud, setCloud] = useState('');
  const syncInk = control?.syncInk;
  const base = word?.liveBase;
  const channel = useMemo(() => base && wordChannel(base), [base]);
  const [connection, setConnection] = useState('');
  const [received, setReceived] = useState<WordBase>();
  const remoteInk = !!base && received === base;
  const connected = !!word?.visible && ready && !!channel;
  useEffect(() => {
    if (!connected || !channel) return;
    return channel.watch(({ remove, add }) => {
      const gone = new Set([...remove, ...add.map((m) => m.id)]);
      set((prev) =>
        [...prev.filter((m) => !gone.has(m.id)), ...add].sort((a, b) => a.created - b.created),
      );
      setReceived(base);
    }, setConnection);
  }, [channel, connected, base]);
  const liveInk = useMemo(
    () => (scope && syncInk && !documentInk ? new LiveInk() : undefined),
    [scope, syncInk, documentInk],
  );
  useEffect(() => {
    if (scope && liveInk) return watchLessonInk(scope, title, setCloud, liveInk);
  }, [scope, title, liveInk]);
  const [saved, changeSettings] = useState(() => {
    const tools = readInkTools(true);
    return wordTools ? wordInkDefaults(tools) : tools;
  });
  // Word keeps one toolbar button selected while the nib changes underneath.
  const [nib, setNib] = useState<WordNib>(() => (saved.pen.kind === 'ball' ? 'ball' : 'pencil'));
  const mode = wordTools && tool === 'pen' && nib === 'marker' ? 'marker' : tool;
  const settings = useMemo<InkToolSettings>(() => {
    if (!wordTools || nib === 'marker') return saved;
    const tip = nib === 'pencil' ? saved.pencil : saved.pen;
    return { ...saved, pen: { ...tip, kind: nib } };
  }, [wordTools, nib, saved]);
  const [optionsOpen, showOptions] = useState(true);
  const [draft, preview] = useState<InkEdit>();
  const [chosen, select] = useState<PaperSelection>();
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
  function apply({ remove, add }: InkEdit) {
    set((prev) => editMarks(prev, { remove, add }));
    const inDocument = (mark: Mark) => !!word && !mark.anchor.startsWith('note:');
    if (word && [...remove, ...add].some(inDocument)) {
      channel?.edit({ remove, add });
      word.changed();
    }
    const gone = remove.filter((mark) => !inDocument(mark)).map((mark) => mark.id);
    const fresh = add.filter((mark) => !inDocument(mark));
    if (!scope || (!gone.length && !fresh.length)) return;
    pending.current++;
    if (!failed.current) status('保存中…');
    // One transaction, so a cut stroke is never saved without its pieces.
    void db
      .transaction('rw', table, async () => {
        await table.bulkDelete(gone);
        await table.bulkPut(fresh.map((mark) => ({ ...mark, scope })));
      })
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
  const commit = ({ remove, add }: InkEdit) => {
    if (!remove.length && !add.length) return;
    const edit = { remove, add: add.map((mark) => ({ ...mark, title })) };
    apply(edit);
    record(edit);
  };
  const byAnchor = useMemo(() => {
    const grouped = new Map<string, Mark[]>();
    for (const mark of draft ? editMarks(marks, draft) : marks) {
      const group = grouped.get(mark.anchor);
      if (group) group.push(mark);
      else grouped.set(mark.anchor, [mark]);
    }
    return grouped;
  }, [marks, draft]);
  // Undo or another edit can take selected ink off the page.
  const selection = useMemo(() => {
    if (mode !== 'lasso' || !chosen) return;
    const present = new Set(marks.map((mark) => mark.id));
    return chosen.strokes.every(({ mark }) => present.has(mark.id)) ? chosen : undefined;
  }, [mode, chosen, marks]);
  async function undoStroke() {
    const action = undo.at(-1);
    if (!action) return;
    if ('add' in action) apply({ remove: action.add, add: action.remove });
    else if (!(await control?.pageHistory?.(action, false))) return;
    history(undo.slice(0, -1));
    future([...redo, action]);
  }
  async function redoStroke() {
    const action = redo.at(-1);
    if (!action) return;
    if ('add' in action) apply(action);
    else if (!(await control?.pageHistory?.(action, true))) return;
    history([...undo, action]);
    future(redo.slice(0, -1));
  }
  const historyScope = word?.historyScope ?? scope;
  const inkStatus =
    syncInk && cloud && (state === '本机笔记' || state === '已存本机') ? cloud : state;
  const inkError = state.includes('无法') || state.includes('未能') ? state : undefined;
  const strokeActions = (
    <>
      <button aria-label="撤销笔画" title="撤销笔画" disabled={!undo.length} onClick={undoStroke}>
        <Undo2 />
        {control?.ribbon && <span>撤销</span>}
      </button>
      <button aria-label="重做笔画" title="重做笔画" disabled={!redo.length} onClick={redoStroke}>
        <Redo2 />
        {control?.ribbon && <span>重做</span>}
      </button>
    </>
  );
  const tools = (
    <div className="paper-pens" role="group" aria-label="纸上书写">
      {!mode ? (
        <>
          {scope && <NotebookHistory scope={scope} />}
          {syncInk && cloud && <span role="status">{inkStatus}</span>}
          <button
            disabled={!ready}
            aria-label={control ? '手写' : '书写'}
            title={inkStatus}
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
            data-error={inkError ? true : undefined}
            title={
              word && !word.note
                ? '保存 Word 后，正文页上的笔迹会随文档一起保存'
                : syncInk && cloud
                  ? '批注仅对本人可见，同一版本讲义可跨设备读取'
                  : '批注只保存在本机'
            }
          >
            {word && !word.note && ready && !state.includes('无法')
              ? connected && connection
                ? connection === '实时同步中' && (word.dirty || remoteInk)
                  ? '实时 · 待保存'
                  : connection
                : word.dirty || remoteInk
                  ? '文档待保存'
                  : (word.syncLabel ?? '随文档保存')
              : inkStatus}
          </small>
          {word && !word.note && (
            <button
              type="button"
              aria-label="保存正文和笔迹"
              title={
                word.dirty || remoteInk ? '保存正文和笔迹' : (word.syncLabel ?? '保存正文和笔迹')
              }
              disabled={!ready || (!word.dirty && !remoteInk)}
              onClick={word.save}
            >
              <Save />
            </button>
          )}
          {(
            [
              ['lasso', '套索', LassoSelect],
              ['pen', '笔', PenLine],
              ['marker', '荧光笔', Highlighter],
              ['erase', '橡皮', Eraser],
            ] as const
          )
            .filter(([key]) => !wordTools || key !== 'marker')
            .map(([key, label, Icon]) => (
              <button
                key={key}
                title={label}
                aria-label={label}
                aria-pressed={tool === key}
                onClick={() => {
                  // Tapping the tool in hand shows or hides its options.
                  showOptions(tool !== key || !optionsOpen);
                  pen(key);
                }}
              >
                <Icon />
                {control?.ribbon && <span>{label}</span>}
              </button>
            ))}
          {strokeActions}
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
  // Sheets have no separate tool row. Keep the picker available even with ink selected.
  const sheetPicker = wordTools && !documentInk;
  const options = mode && optionsOpen && (!selection || sheetPicker) && (
    <div className="ink-panel paper-options">
      <fieldset className="ink-tools" aria-label="当前工具选项">
        <InkOptions
          tool={PENS[mode]}
          penPicker={
            sheetPicker || (documentInk && tool === 'pen') ? (
              <div
                className="ink-tool-group word-nibs"
                role="group"
                aria-label={sheetPicker ? '绘图工具' : '笔的种类'}
              >
                {(sheetPicker ? SHEET_TOOLS : WORD_NIBS).map(([key, label, Icon]) => (
                  <button
                    type="button"
                    className="ink-icon-button"
                    key={key}
                    aria-label={label}
                    title={label}
                    aria-pressed={(tool === 'pen' ? nib : tool) === key}
                    onClick={() => {
                      if (sheetPicker) select(undefined);
                      if (key === 'erase' || key === 'lasso') {
                        pen(key);
                      } else {
                        setNib(key);
                        if (tool !== 'pen') pen('pen');
                      }
                    }}
                  >
                    <Icon size={23} strokeWidth={1.55} />
                  </button>
                ))}
              </div>
            ) : undefined
          }
          settings={settings}
          onSettings={(next) => {
            // Pencil and ballpoint have independent presets. Keep the shared
            // pen type unchanged for notebooks and practice sheets.
            if (wordTools) {
              const { width, color, custom } = next.pen;
              next = {
                ...next,
                pen: nib === 'ball' ? { ...next.pen, kind: saved.pen.kind } : saved.pen,
                pencil: nib === 'pencil' ? { width, color, custom } : saved.pencil,
              };
            }
            changeSettings(next);
            saveInkTools(next);
          }}
        />
      </fieldset>
    </div>
  );
  return {
    value: {
      liveInk: connected ? channel?.live : liveInk,
      ready,
      mode,
      settings,
      marks,
      byAnchor,
      selection,
      select,
      preview,
      commit,
      beginPen: () => pen('pen'),
    },
    tools,
    strokeActions,
    inkError,
    options,
    record,
    undoStroke,
    redoStroke,
  };
}

// One small, repeatable paper tile per ink colour on a sheet. No per-stroke
// raster filters, and no fresh random noise when a live stroke is redrawn.
function paperGrain() {
  let seed = 127;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const flecks = ['', ''];
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const value = random();
      if (value < 0.42) continue;
      flecks[value < 0.71 ? 0 : 1] += `M${x} ${y}h1`;
    }
  return flecks;
}

const grain = paperGrain();
const Graphite = memo(function Graphite({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="16" height="16" viewBox="0 0 32 32">
      <rect width="32" height="32" fill={color} opacity=".12" />
      <g stroke={color} transform="translate(0 .5)">
        <path d={grain[0]} opacity=".37" />
        <path d={grain[1]} opacity=".83" />
      </g>
    </pattern>
  );
});

const Path = memo(function Path({ mark: m, texture }: { mark: Mark; texture?: string }) {
  const { color, size, opacity } = markLook(m);
  const { d, filled, core } = strokeOutline(markStroke(m));
  return (
    <svg
      aria-hidden="true"
      viewBox={'0 0 ' + m.width + ' ' + m.height}
      preserveAspectRatio="none"
      style={m.anchor.startsWith('answer:') ? { height: m.height } : undefined}
    >
      {core && <path d={core} fill={color} opacity={0.55} />}
      <path
        d={d}
        fill={texture ? `url(#${texture}) ${color}` : filled ? color : 'none'}
        stroke={filled ? undefined : color}
        strokeWidth={size}
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={texture ? 1 : opacity}
      />
    </svg>
  );
});

/** Highlighter lies under the ink and tints the page, so print stays as dark as it was. */
export function InkSurface({ marks, style }: { marks: Mark[]; style?: CSSProperties }) {
  const prefix = useId();
  const textures = new Map<string, string>();
  for (const mark of marks) {
    if (mark.tool !== 'pen' || mark.pen !== 'pencil') continue;
    const { color } = markLook(mark);
    if (!textures.has(color)) textures.set(color, `${prefix}-lead-${textures.size}`);
  }
  return (['marker', 'pen'] as const).map((tool) => {
    const own = marks.filter((mark) => mark.tool === tool);
    return (
      own.length > 0 && (
        <div key={tool} className="paper-surface" data-tool={tool} style={style}>
          {tool === 'pen' && textures.size > 0 && (
            <svg aria-hidden="true" style={{ width: 0, height: 0 }}>
              <defs>
                {Array.from(textures, ([color, id]) => (
                  <Graphite key={id} id={id} color={color} />
                ))}
              </defs>
            </svg>
          )}
          {own.map((mark) => (
            <Path
              key={mark.id}
              mark={mark}
              texture={mark.pen === 'pencil' ? textures.get(markLook(mark).color) : undefined}
            />
          ))}
        </div>
      )
    );
  });
}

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
            : '这里展示本机留存的个人批注，包括从其他设备同步的笔迹。旧版笔记保留在原版。'}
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
                  <InkSurface marks={items} />
                </div>
              </section>
            );
          })}
      </dialog>
    </>
  );
}
