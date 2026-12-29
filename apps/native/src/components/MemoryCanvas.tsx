import { createPortal } from 'react-dom';
import {
  useRef,
  useState,
  useLayoutEffect,
  type PointerEvent as Pointer,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  LayoutGrid,
  Expand,
  Shrink,
  X,
  Minus,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  Maximize2,
  Layers3,
  ListPlus,
  ListMinus,
} from 'lucide-react';
import {
  memoryPythonTypes,
  type MemoryDiagramCell as Cell,
  type ProblemMemoryDiagram,
} from '../../../../lib/problem-bank/memory-diagram';
import {
  box,
  split,
  memoryGraph,
  pageWidth,
  paperWidth,
  widePaperWidth,
  needsWidePaper,
  objectDrop,
  paletteDrop,
  dropFrame,
  placementOf,
  snapped,
  textOf,
  vacantSpot,
  type GraphNode,
  type Point,
  type Placement,
  type Shape,
} from './memory-graph';
import {
  addSketch,
  combineSketch,
  emptySketch,
  removeSketch,
  resizeSketch,
  type Sketch,
} from './memory-sketch';
import './memory-canvas.css';

type Author = {
  selected?: string;
  select: (key?: string) => void;
  add: (kind: Shape, at: Point, frame?: number, pythonType?: string) => void;
  addFrame: () => void;
  remove: (key: string) => void;
  undo?: () => void;
  redo?: () => void;
};
type Props = {
  diagram: ProblemMemoryDiagram;
  values: Record<string, string>;
  onChange?: (id: string, value: string) => void;
  readOnly?: boolean;
  marks?: Record<string, boolean | undefined>;
  sketchable?: boolean;
  paperPreview?: boolean;
  widePaper?: boolean;
  // undefined keeps standalone and authoring controls inline. null means
  // the reader is showing a different tab or another exercise.
  paletteHost?: HTMLElement | null;
  author?: Author;
  initialSketch?: Sketch;
  onDrawing?: (sketch: Sketch, layout: Placement) => void;
  initialLayout?: () => Placement | undefined;
  onLayout?: (layout: Placement) => void;
};
type Drag = (
  | { kind: 'move'; node: GraphNode }
  | { kind: 'add'; tile: string }
  | { kind: 'pan'; scroll: Point }
) & { start: Point; pointer: number; client: Point };
type Scene = { sketch: Sketch; layout: Placement };
type Step = { id: string; from: string; to: string } | { before: Scene; after: Scene };
const tiles = [
  'function',
  'variable',
  'class',
  'NoneType',
  'int',
  'float',
  'str',
  'bool',
  'list',
  'tuple',
  'set',
  'dict',
];
const examples: Record<string, string> = {
  variable: 'x',
  int: '0',
  float: '0.0',
  str: '""',
  bool: 'False',
  NoneType: 'None',
  list: '[  ]',
  tuple: '(  )',
  dict: '{ : }',
  set: '{  }',
  function: 'ƒ',
  class: '…',
};
const isStack = (t: string) => t === 'variable' || t === 'function';
const shapeOf = (t: string): Shape =>
  t === 'variable'
    ? 'variable'
    : ['class', 'list', 'tuple', 'set', 'dict'].includes(t)
      ? 'list'
      : 'scalar';
function Tool({
  label,
  children,
  action,
  disabled,
}: {
  label: string;
  children: ReactNode;
  action: () => void;
  disabled?: boolean;
}) {
  return (
    <button aria-label={label} type="button" title={label} onClick={action} disabled={disabled}>
      {children}
    </button>
  );
}
export function MemoryCanvas({
  diagram: base,
  values: answers,
  onChange,
  readOnly,
  marks,
  author,
  initialLayout,
  initialSketch,
  onDrawing,
  onLayout,
  sketchable,
  paperPreview,
  widePaper,
  paletteHost,
}: Props) {
  const board = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [moved, move] = useState<Placement>(() => initialLayout?.() ?? {});
  const [preview, setPreview] = useState<Placement>({});
  const [pointer, pointTo] = useState<Point>();
  const [picker, openPicker] = useState<{
    id: string;
    label: string;
    below: boolean;
  }>();
  const idMenu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (picker)
      idMenu.current
        ?.querySelector<HTMLButtonElement>('section button')
        ?.focus({ preventScroll: true });
  }, [picker]);
  const [expanded, expand] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const placeholder = useRef<HTMLDivElement>(null);
  const [reserved, reserve] = useState(0);
  const [picked, pick] = useState<string>();
  const [note, notify] = useState('');
  const [zoom, scale] = useState(1);
  const paper = !!paperPreview || paletteHost !== undefined;
  const dense = paper && (widePaper ?? needsWidePaper(base));
  const logicalWidth = dense ? widePaperWidth : paper ? paperWidth : pageWidth;
  const [area, measure] = useState({ width: logicalWidth, height: 570 });
  const available = area.width;
  const history = useRef<{ past: Step[]; future: Step[] }>({ past: [], future: [] });
  const [changes, updateHistory] = useState({ undo: false, redo: false });
  const [sketch, setSketch] = useState(() => initialSketch ?? emptySketch());
  const [adding, setAdding] = useState<string>();
  const combined = combineSketch(base, sketch);
  const diagram = author
    ? combined
    : {
        ...combined,
        objects: combined.objects.map((o, i) =>
          moved['o' + i] ? { ...o, position: moved['o' + i] } : o,
        ),
      };
  const values = { ...answers, ...sketch.values };
  const embedded = paper && !expanded && !paperPreview;
  const sheetHeight = embedded ? Math.floor((area.height * logicalWidth) / available) : 0;
  const { nodes, width, height, frames } = memoryGraph(
    diagram,
    values,
    {
      ...(author
        ? {}
        : Object.fromEntries(Object.entries(moved).filter(([k]) => k.startsWith('v')))),
      ...preview,
    },
    paper,
    sheetHeight,
    dense,
  );
  const active = author ? author.selected : picked;
  const selected = nodes.find((n) => n.key === active);
  const wide = width,
    tall = height;
  const factor =
    (embedded
      ? Math.min(available / wide, area.height / tall)
      : paperPreview
        ? available / wide
        : Math.max(0.66, Math.min(1.45, available / wide))) * zoom;
  const allow = !!onChange && !readOnly;
  const palette = !!author || (!!sketchable && allow);
  const baseFrames = base.frames?.length ?? 1;
  function extra(key: string) {
    return (
      Number(key.slice(1)) >=
      (key.startsWith('v')
        ? base.variables.length
        : key.startsWith('o')
          ? base.objects.length
          : baseFrames)
    );
  }
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const size = () => {
      const { clientWidth: width, clientHeight: height } = el;
      if (width && height)
        measure((old) => (old.width === width && old.height === height ? old : { width, height }));
    };
    const watch = new ResizeObserver(size);
    size();
    watch.observe(el);
    return () => watch.disconnect();
  }, [expanded]);
  function select(key?: string) {
    if (author) author.select(key);
    else pick(key);
  }
  function cancel() {
    drag.current = null;
    setAdding(undefined);
    setPreview({});
    pointTo(undefined);
    openPicker(undefined);
    notify('');
  }
  function remember(step?: Step) {
    if (author) return;
    const h = history.current;
    if (step) {
      h.past.push(step);
      if (h.past.length > 60) h.past.shift();
      h.future = [];
    }
    updateHistory({ undo: !!h.past.length, redo: !!h.future.length });
  }
  function change(id: string, value: string) {
    const from = values[id] ?? '';
    if (!allow || from === value || value.length > 1024) return;
    if (Object.hasOwn(sketch.values, id)) {
      scene({ ...sketch, values: { ...sketch.values, [id]: value } }, moved);
      return;
    }
    remember({ id, from, to: value });
    onChange(id, value);
  }
  function scene(next: Sketch, positions: Placement, save = true) {
    if (save)
      remember({ before: { sketch, layout: moved }, after: { sketch: next, layout: positions } });
    if (!author) {
      move(positions);
      setSketch(next);
    }
    onDrawing?.(next, positions);
    onLayout?.(Object.fromEntries(Object.entries(positions).filter(([key]) => !extra(key))));
  }
  function layout(next: Placement) {
    scene(sketch, next);
  }
  function undo(redo = false) {
    cancel();
    if (author) {
      (redo ? author.redo : author.undo)?.();
      return;
    }
    const { past, future } = history.current;
    const step = (redo ? future : past).pop();
    if (!step) return;
    if ('id' in step) onChange?.(step.id, redo ? step.to : step.from);
    else {
      const next = redo ? step.after : step.before;
      select();
      scene(next.sketch, next.layout, false);
    }
    (redo ? past : future).push(step);
    remember();
  }
  function point(e: Pointer) {
    const r = board.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * wide) / r.width,
      y: ((e.clientY - r.top) * tall) / r.height,
    };
  }
  function begin(
    e: Pointer,
    action: Pick<Drag, 'kind'> & Partial<{ node: GraphNode; tile: string; scroll: Point }>,
  ) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    e.stopPropagation();
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.focus?.({ preventScroll: true });
    target.setPointerCapture(e.pointerId);
    notify('');
    drag.current = {
      ...action,
      start: point(e),
      pointer: e.pointerId,
      client: { x: e.clientX, y: e.clientY },
    } as Drag;
    if (action.tile) setAdding(action.tile);
    openPicker(undefined);
  }
  function isDrag(d: Drag, e: Pointer) {
    return Math.hypot(d.client.x - e.clientX, d.client.y - e.clientY) > 3;
  }
  function newPosition(d: Drag & { kind: 'move' }, p: Point) {
    const position = snapped(
      { x: d.node.x + p.x - d.start.x, y: d.node.y + p.y - d.start.y },
      d.node,
      wide,
      tall,
    );
    if (d.node.kind === 'variable') return position;
    const aligned = objectDrop(
      nodes.filter((n) => n.key !== d.node.key),
      d.node,
      position,
      wide,
      tall,
    );
    return aligned.y + d.node.h > tall ? { x: d.node.x, y: d.node.y } : aligned;
  }

  // Preview and commit use the same calculation in board coordinates.
  function landing(tile: string, p?: Point, frameNumber?: number) {
    const stack = isStack(tile);
    if (p && (p.x < 0 || p.x > wide || p.y < 0 || p.y > tall || p.x < split !== stack)) return;
    const kind = shapeOf(tile);
    const size = box(kind, author ? 1 : 2, dense);
    const frame = frameNumber ?? (p ? dropFrame(frames, p.y).index : frames.length - 1);
    if (stack) {
      return { kind, size, frame, at: vacantSpot(nodes, 'variable', frames[frame], dense) };
    }
    const desired = p ? { x: p.x - size.w / 2, y: p.y - size.h / 2 } : { x: split, y: 0 };
    const at = paletteDrop(nodes, kind === 'list' ? 'list' : 'scalar', size, desired, wide, tall);
    return { kind, size, frame, at };
  }
  const target = adding && pointer ? landing(adding, pointer) : undefined;
  function add(tile: string, p?: Point, frameNumber?: number) {
    cancel();
    const stack = isStack(tile);
    const drop = landing(tile, p, frameNumber);
    if (!drop) {
      notify(stack ? '请拖到左侧 Call Stack。' : '请拖到右侧 Objects。');
      return;
    }
    const { kind, size, frame, at } = drop;
    if (author) {
      if (tile === 'function') author.addFrame();
      else author.add(kind, at, frame, tile);
    } else {
      const next = addSketch(sketch, base, values, tile, stack ? undefined : at, frame);
      if (next === sketch) {
        notify('已达到画布容量上限。');
        return;
      }
      scene(next, placementOf(nodes.filter((n) => n.kind !== 'variable')));
      select(
        tile === 'function'
          ? 'f' + frames.length
          : stack
            ? 'v' + diagram.variables.length
            : 'o' + diagram.objects.length,
      );
    }
    if (!embedded && at.y + size.h > tall && !stack)
      requestAnimationFrame(() => viewport.current?.scrollTo({ top: at.y * factor - 32 }));
    if (tile === 'function') viewport.current?.scrollTo({ top: 0 });
  }
  function resize(key: string, delta: number) {
    if (!selected) return;
    const next = resizeSketch(sketch, base, key, delta);
    if (next === sketch) return;
    const object = next.objects[selected.index - base.objects.length];
    if (!object || !Array.isArray(object.value)) return;
    const size = box('list', object.value.length, dense);
    const at = objectDrop(
      nodes.filter((n) => n.key !== key),
      size,
      { x: selected.x + (selected.w - size.w) / 2, y: selected.y },
      wide,
      tall,
      false,
    );
    scene(next, { ...moved, [key]: at });
  }
  function remove() {
    cancel();
    if (!active) return;
    if (author) {
      author.remove(active);
      return;
    }
    if (!extra(active)) return;
    const next = removeSketch(sketch, base, active);
    const positions = nodes
      .filter((n) => n.kind !== 'variable' && n.key !== active)
      .map((n, index) => ({ ...n, key: 'o' + index }));
    scene(next, placementOf(positions));
    select();
  }
  function track(e: Pointer) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer || !isDrag(d, e)) return;
    const p = point(e);
    if (d.kind === 'pan') {
      const el = viewport.current!;
      const k = el.clientWidth / el.getBoundingClientRect().width;
      el.scrollLeft = d.scroll.x + (d.client.x - e.clientX) * k;
      el.scrollTop = d.scroll.y + (d.client.y - e.clientY) * k;
    } else if (d.kind === 'move') setPreview({ [d.node.key]: newPosition(d, p) });
    else pointTo(p);
  }
  function finish(e: Pointer) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const p = point(e),
      travelled = isDrag(d, e);
    cancel();
    if (d.kind === 'add') return add(d.tile, travelled ? p : undefined);
    if (d.kind === 'move') {
      select(d.node.key);
      if (travelled) layout({ ...placementOf(nodes), [d.node.key]: newPosition(d, p) });
    } else if (!travelled) select();
  }
  function keyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const step = e.shiftKey ? 16 : 4;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowDown: { x: 0, y: step },
      ArrowUp: { x: 0, y: -step },
    };
    if (e.key === 'Escape') {
      if (expanded && !picker && !drag.current) expand(false);
      cancel();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') undo(e.shiftKey);
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (picker) {
        change(picker.id, '');
        cancel();
      } else remove();
    } else if (delta[e.key] && selected && !readOnly) {
      const d = delta[e.key];
      layout({
        ...placementOf(nodes),
        [selected.key]: snapped({ x: selected.x + d.x, y: selected.y + d.y }, selected, wide, tall),
      });
    } else return;
    e.stopPropagation();
    e.preventDefault();
  }
  function reviewMark(c: Cell) {
    const result = readOnly && typeof c !== 'string' ? marks?.[c.blankId] : undefined;
    if (typeof result === 'boolean')
      return { 'data-mark': result, title: textOf(c, values) + (result ? ' ✓' : ' ✗') };
  }
  function cell(c: Cell, label: string, type = false) {
    const value = textOf(c, values);
    if (typeof c === 'string' || author || readOnly)
      return (
        <code title={value} {...reviewMark(c)}>
          {value || '?'}
        </code>
      );
    const scratch = Object.hasOwn(sketch.values, c.blankId);
    const attrs = {
      className: 'mc-input',
      'data-blank-id': scratch ? undefined : c.blankId,
      'aria-label': label,
      value,
      disabled: !allow,
      onPointerDown: (e: Pointer) => e.stopPropagation(),
    };
    if (type)
      return (
        <select {...attrs} onChange={(e) => change(c.blankId, e.target.value)}>
          <option value="">?</option>
          {[...new Set([...memoryPythonTypes, 'class', ...(value ? [value] : [])])].map((t) => (
            <option value={t} key={t}>
              {t}
            </option>
          ))}
        </select>
      );
    return (
      <input
        {...attrs}
        spellCheck={false}
        autoComplete="off"
        maxLength={scratch ? 160 : 1024}
        placeholder="?"
        onChange={(e) => change(c.blankId, e.target.value)}
      />
    );
  }

  function reference(c: Cell, label: string, n: GraphNode) {
    const value = textOf(c, values);
    if (typeof c === 'string' || readOnly)
      return (
        <code
          className="mc-id"
          data-long={value.length > 3 || undefined}
          title={value}
          {...reviewMark(c)}
        >
          {value || 'id_'}
        </code>
      );
    const scratch = extra(n.key);
    return (
      <button
        type="button"
        className="mc-id"
        data-long={value.length > 3 || undefined}
        title={label + (value ? ' · ' + value : '')}
        aria-label={label}
        data-blank-id={scratch || author ? undefined : c.blankId}
        value={value}
        aria-haspopup="dialog"
        aria-expanded={picker?.id === c.blankId}
        disabled={!allow}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          anchor.current = e.currentTarget;
          select(n.key);
          const area = viewport.current!.getBoundingClientRect();
          openPicker({
            id: c.blankId,
            label,
            below: e.currentTarget.getBoundingClientRect().top < area.top + area.height / 2,
          });
        }}
      >
        <code>{value || 'id_'}</code>
      </button>
    );
  }
  function variableRow(n: GraphNode) {
    const v = diagram.variables[n.index];
    const i = n.index - base.variables.length;
    return (
      <div className="mc-ref">
        {i >= 0 ? (
          <input
            className="mc-input"
            aria-label="变量名"
            maxLength={64}
            onPointerDown={(e) => e.stopPropagation()}
            value={v.name}
            onChange={(e) => {
              const next = structuredClone(sketch);
              next.variables[i].name = e.target.value;
              scene(next, moved);
            }}
          />
        ) : (
          <code title={v.name}>{v.name}</code>
        )}
        {reference(v.reference, '变量 ' + v.name + ' 引用', n)}
      </div>
    );
  }
  function collection(n: GraphNode, cells: Cell[], type?: string) {
    const id = textOf(diagram.objects[n.index].id, values) || '对象 ' + (n.index + 1);
    const indexed = type !== 'dict' && type !== 'set' && type !== 'class';
    return (
      <div className="mc-elements" data-collection={type}>
        {cells.map((c, i) => (
          <div key={i} className="mc-element">
            <span>{indexed ? i : ''}</span>
            {reference(c, id + ' · 下标 ' + i, n)}
          </div>
        ))}
      </div>
    );
  }
  function draw(n: GraphNode) {
    const variable = n.kind === 'variable';
    const o = variable ? undefined : diagram.objects[n.index];
    const label = o ? '对象 ' + (n.index + 1) : '变量 ' + diagram.variables[n.index].name;
    const type = o && textOf(o.pythonType, values);
    return (
      <div
        key={n.key}
        className="mc-node"
        data-node={n.key}
        data-shape={n.kind}
        data-selected={active === n.key || undefined}
        data-extra={extra(n.key) || undefined}
        data-immutable={
          (type && ['int', 'str', 'bool', 'float', 'tuple', 'NoneType', 'range'].includes(type)) ||
          undefined
        }
        style={{ left: n.x, top: n.y, width: n.w, height: n.h }}
        role="group"
        aria-label={label}
        tabIndex={readOnly ? undefined : 0}
        onPointerDown={(e) => {
          if (readOnly) return;
          begin(e, { kind: 'move', node: n });
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            select(n.key);
          }
        }}
      >
        {o && (
          <div className="mc-corners">
            {cell(o.id, label + ' ID')}
            {cell(o.pythonType, label + ' 类型', true)}
          </div>
        )}
        {!o ? (
          variableRow(n)
        ) : Array.isArray(o.value) ? (
          collection(n, o.value, type)
        ) : (
          <div className="mc-value">{cell(o.value, label + ' 的值')}</div>
        )}
      </div>
    );
  }

  function choose(id?: string) {
    if (picker && id !== undefined) change(picker.id, id);
    openPicker(undefined);
    anchor.current?.focus({ preventScroll: true });
  }
  const choices = picker
    ? diagram.objects.map((o) => textOf(o.id, values).trim()).filter(Boolean)
    : [];
  const instruction =
    note ||
    (adding
      ? isStack(adding)
        ? '拖入左侧调用栈'
        : '拖入右侧对象区'
      : author
        ? '拖入组件，点击节点编辑'
        : sketchable
          ? '点 id_ 选择对象，拖入组件作答'
          : allow
            ? '点 ID 方格修改引用'
            : '点击「编辑内存图」修改组件');
  const removable = active && (author || extra(active));
  function tileButton(type: string, frameIndex?: number) {
    const frame = frameIndex !== undefined;
    const label = frame
      ? '添加局部变量'
      : type === 'function'
        ? '添加栈帧'
        : type === 'variable'
          ? '添加变量'
          : '添加 ' + type + ' 对象';
    return (
      <button
        key={type}
        type="button"
        aria-label={label}
        title={label}
        data-stack={isStack(type) || undefined}
        className={frame ? 'mc-plus' : 'mc-tile'}
        onPointerDown={(e) => {
          if (frame) e.stopPropagation();
          else begin(e, { kind: 'add', tile: type });
        }}
        onClick={(e) => {
          if (frame || e.detail === 0) add(type, undefined, frameIndex);
        }}
      >
        {frame ? (
          <Plus />
        ) : (
          <>
            <span>{type}</span>
            <small>{examples[type]}</small>
          </>
        )}
      </button>
    );
  }
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (expanded) modal.current?.showModal();
  }, [expanded]);
  const paletteBar = (
    <div className="mc-header">
      <div
        className="mc-tools"
        data-resize={
          !!(sketchable && active && extra(active) && selected?.kind === 'list') || undefined
        }
      >
        <strong>
          <Layers3 />
          {palette ? 'Palette' : 'Memory'}
        </strong>
        <span role="status">{instruction}</span>
        {palette && (
          <Tool label="删除选中节点" action={remove} disabled={!removable}>
            <Trash2 />
          </Tool>
        )}
        <Tool label="撤销" action={() => undo()} disabled={!(author ? author.undo : changes.undo)}>
          <Undo2 />
        </Tool>
        <Tool
          label="重做"
          action={() => undo(true)}
          disabled={!(author ? author.redo : changes.redo)}
        >
          <Redo2 />
        </Tool>
        {sketchable && active && extra(active) && selected?.kind === 'list' && (
          <>
            <Tool label="减少元素" action={() => resize(active, -1)}>
              <ListMinus />
            </Tool>
            <Tool label="添加元素" action={() => resize(active, 1)}>
              <ListPlus />
            </Tool>
          </>
        )}
        <i />
        <Tool
          label="自动排列"
          action={() => {
            cancel();
            const { nodes } = memoryGraph(
              {
                ...diagram,
                variables: diagram.variables.map((v) => ({ ...v, position: undefined })),
                objects: diagram.objects.map((o) => ({ ...o, position: undefined })),
              },
              values,
              {},
              paper,
              sheetHeight,
              dense,
            );
            layout(placementOf(nodes));
            scale(1);
          }}
        >
          <LayoutGrid />
        </Tool>
        <Tool label="缩小" action={() => scale((z) => z - 0.2)} disabled={zoom <= 0.65}>
          <Minus />
        </Tool>
        <Tool
          label={embedded ? '适合画布' : '适应宽度'}
          action={() => {
            scale(1);
            viewport.current?.scrollTo(0, 0);
          }}
        >
          <Maximize2 />
        </Tool>
        <Tool label="放大" action={() => scale((z) => z + 0.2)} disabled={zoom >= 1.95}>
          <Plus />
        </Tool>
        <Tool
          label={expanded ? '收起画布' : '展开画布'}
          action={() => {
            cancel();
            scale(1);
            if (!expanded) reserve(placeholder.current?.offsetHeight ?? 0);
            expand(!expanded);
          }}
        >
          {expanded ? <Shrink /> : <Expand />}
        </Tool>
      </div>
      {palette && (
        <div className="mc-palette" role="group" aria-label="组件库">
          {tiles.map((t) => tileButton(t))}
        </div>
      )}
    </div>
  );
  const content = (
    <div
      ref={placeholder}
      className="memory-model"
      data-graph=""
      data-static={readOnly || undefined}
      data-paper={embedded || undefined}
      data-dense={dense || undefined}
      onPointerMove={track}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onKeyDown={keyDown}
    >
      {!readOnly &&
        (expanded || paletteHost === undefined
          ? paletteBar
          : paletteHost &&
            createPortal(
              <div className="memory-model" data-graph="" data-ribbon="">
                {paletteBar}
              </div>,
              paletteHost,
            ))}

      <div className="mc-stage">
        {paletteHost && !expanded && (note || (adding && !target)) && (
          <span className="mc-drop-hint" aria-hidden="true">
            {instruction}
          </span>
        )}
        <div
          className="mc-viewport"
          ref={viewport}
          style={{
            maxHeight: expanded
              ? 'calc(94dvh - 162px)'
              : embedded
                ? undefined
                : readOnly
                  ? 'none'
                  : Math.ceil(358 * Math.max(0.66, available / pageWidth)),
          }}
        >
          <div
            style={{
              width: wide * factor,
              margin: embedded ? '0 auto' : undefined,
              height: tall * factor,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              className="mc-board"
              ref={board}
              style={{ width: wide, height: tall, transform: 'scale(' + factor + ')' }}
              onPointerDown={(e) => {
                if (!readOnly)
                  begin(e, {
                    kind: 'pan',
                    scroll: { x: viewport.current!.scrollLeft, y: viewport.current!.scrollTop },
                  });
              }}
            >
              <div
                className="mc-stack"
                data-drop={(adding && isStack(adding)) || undefined}
                style={{ width: split }}
              >
                <strong>Call Stack</strong>
                {frames.map((f) => (
                  <div
                    className="mc-frame"
                    key={f.index}
                    data-target={(adding === 'variable' && target?.frame === f.index) || undefined}
                    style={{ top: f.y, height: f.h }}
                  >
                    {f.index >= baseFrames ? (
                      <input
                        className="mc-input"
                        aria-label="函数名"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          select('f' + f.index);
                        }}
                        value={f.name}
                        maxLength={64}
                        onChange={(e) => {
                          const next = structuredClone(sketch);
                          next.frames[f.index - baseFrames] = e.target.value;
                          scene(next, moved);
                        }}
                      />
                    ) : (
                      <code title={f.name}>{f.name}</code>
                    )}
                    {palette && tileButton('variable', f.index)}
                  </div>
                ))}
              </div>
              <div
                className="mc-heap"
                data-drop={(adding && !isStack(adding)) || undefined}
                style={{ left: split }}
              >
                <strong>Objects</strong>
              </div>
              {nodes.map(draw)}
              {adding && target && !isStack(adding) && (
                <span
                  aria-hidden="true"
                  className="mc-ghost"
                  style={{
                    left: target.at.x,
                    top: Math.min(target.at.y, tall - target.size.h),
                    width: target.size.w,
                    height: target.size.h,
                  }}
                >
                  {target.at.y + target.size.h > tall ? '向下扩展' : adding}
                </span>
              )}
              {adding === 'function' && target && (
                <span
                  className="mc-call-hint"
                  aria-hidden="true"
                  style={{ top: Math.max(4, frames[frames.length - 1].y - 34) }}
                >
                  ＋ 栈帧
                </span>
              )}
            </div>
          </div>
        </div>
        {picker && (
          <div
            className="mc-mask"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) choose();
            }}
          >
            <div
              ref={idMenu}
              className="mc-picker"
              role="dialog"
              aria-label={picker.label}
              data-below={picker.below || undefined}
            >
              <div>
                SELECT ID{' '}
                <Tool label="关闭对象选择" action={() => choose()}>
                  <X />
                </Tool>
              </div>
              <section>
                {choices.map((id, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-pressed={values[picker.id] === id}
                    onClick={() => choose(id)}
                  >
                    {id}
                  </button>
                ))}
                {!choices.length && <span>请先填写对象 ID。</span>}
              </section>
              <button type="button" onClick={() => choose('')}>
                取消赋值
              </button>
            </div>
          </div>
        )}
      </div>
      {diagram.listCount !== undefined && (
        <div className="mc-footer">
          <label>list 对象数量 {cell(diagram.listCount, 'list 对象数量')}</label>
        </div>
      )}
    </div>
  );
  return expanded ? (
    <>
      <div style={{ height: reserved }} />
      {createPortal(
        <dialog
          className="mc-dialog"
          ref={modal}
          aria-label="内存图"
          onCancel={(e) => {
            e.preventDefault();
            if (picker) choose();
            else expand(false);
          }}
        >
          {content}
        </dialog>,
        document.body,
      )}
    </>
  ) : (
    content
  );
}
