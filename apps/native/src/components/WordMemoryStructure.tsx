import { useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, X } from 'lucide-react';
import {
  memoryPythonTypes,
  type MemoryPosition,
  type ProblemMemoryDiagram,
} from '../../../../lib/problem-bank/memory-diagram';
import type { WordFill } from '../../../../lib/word-question';
import { MemoryCanvas } from './MemoryCanvas';
import { memoryGraph, placementOf } from './memory-graph';
import {
  applyMemoryDraft,
  memoryDraft,
  type MemoryDraft,
  type MemorySlot,
} from './word-memory-draft';
import './word-memory-inspector.css';

const given = (text: string): MemorySlot => ({ text, blank: false });
const blank = (text = ''): MemorySlot => ({ text, blank: true });
const containers = ['list', 'tuple', 'set', 'dict', 'class'];
const scalars = memoryPythonTypes.filter((t) => !containers.includes(t));
const scalarDefaults: Record<string, string> = {
  int: '0',
  float: '0.0',
  str: "''",
  bool: 'False',
  NoneType: 'None',
  range: 'range(0)',
};
const keyOf = (id: string) => id.trim().toLowerCase();
const countLists = (d: MemoryDraft) => d.objects.filter((o) => o.pythonType.text === 'list').length;

type Snapshot = { draft: MemoryDraft; selected?: string; hiddenCount?: MemorySlot };
type History = { current: Snapshot; past: Snapshot[]; future: Snapshot[]; typing?: string };

// A change to the call stack moves its bindings, but not the heap objects.
function reflowStack(d: MemoryDraft) {
  for (const variable of d.variables) delete variable.position;
}

// Canvas ports are local editing handles, independent of the stable grading IDs.
// Even a given reference must be draggable when building a question.
function ports(d: MemoryDraft) {
  const refs: Record<string, MemorySlot> = {};
  d.variables.forEach((v, i) => (refs['v' + i] = v.reference));
  d.objects.forEach((o, i) => {
    if (Array.isArray(o.value)) o.value.forEach((slot, j) => (refs['o' + i + '.' + j] = slot));
  });
  return refs;
}

function graph(d: MemoryDraft) {
  const refs = ports(d);
  const slots = Object.values(refs);
  if (d.listCount) slots.push(d.listCount);
  const diagram: ProblemMemoryDiagram = {
    frames: d.frames ?? ['__main__'],
    variables: d.variables.map(({ name, frame, position }, i) => ({
      name,
      frame,
      position,
      reference: { blankId: 'v' + i },
    })),
    objects: d.objects.map(({ id, pythonType, value, position }, i) => {
      slots.push(id, pythonType);
      if (!Array.isArray(value)) slots.push(value);
      return {
        id: id.text,
        pythonType: pythonType.text,
        position,
        value: Array.isArray(value)
          ? value.map((_, j) => ({ blankId: 'o' + i + '.' + j }))
          : value.text,
      };
    }),
  };
  return {
    diagram,
    values: Object.fromEntries(Object.entries(refs).map(([id, slot]) => [id, slot.text])),
    blanks: slots.filter((s) => s.blank).length,
    missing: slots.filter((s) => !s.text.trim()).length,
  };
}

function connect(slot: MemorySlot, value: string) {
  slot.text = value;
  // An empty connection can be saved as a draft, never as an empty given.
  if (!value) slot.blank = true;
}

export function MemoryStructure({
  q,
  diagram,
  apply,
}: {
  q: WordFill;
  diagram: ProblemMemoryDiagram;
  apply: (next?: WordFill) => void;
}) {
  const [history, setHistory] = useState<History>(() => ({
    current: { draft: memoryDraft(q, diagram), selected: diagram.variables.length ? 'v0' : 'o0' },
    past: [],
    future: [],
  }));
  const [error, setError] = useState('');
  const [functionName, setFunctionName] = useState('');
  const { draft, selected } = history.current;
  const { variables, objects, listCount } = draft;
  const frames = draft.frames ?? ['__main__'];
  const top = frames.length - 1;
  const canvas = useMemo(() => graph(draft), [draft]);
  const index = Number(selected?.slice(1));
  const variable = selected?.startsWith('v') ? variables[index] : undefined;
  const object = selected?.startsWith('o') ? objects[index] : undefined;
  const targets = objects.map((o) => o.id.text).filter(Boolean);
  const elements = (d: MemoryDraft) => d.objects[index].value as MemorySlot[];

  function edit(
    change: (d: MemoryDraft, snapshot: Snapshot, before: MemoryDraft) => void,
    typing?: string,
  ) {
    setError('');
    setHistory(({ current, past, typing: previous }) => {
      // One undo per text edit, even if the ID temporarily becomes empty or
      // collides with another ID while typing. Keep the original wire targets.
      const merge = !!typing && typing === previous;
      const before = merge ? past[past.length - 1].draft : current.draft;
      const next = { ...current, draft: structuredClone(current.draft) };
      change(next.draft, next, before);
      const count = countLists(next.draft);
      if (next.draft.listCount && count !== countLists(current.draft))
        next.draft.listCount.text = String(count);
      return {
        current: next,
        past: merge ? past : [...past.slice(-59), current],
        future: [],
        typing,
      };
    });
  }
  function travel(back: boolean) {
    setError('');
    setHistory(({ current, past, future }) => {
      const source = back ? past : future;
      if (!source.length) return { current, past, future };
      return {
        current: source[source.length - 1],
        past: back ? past.slice(0, -1) : [...past, current],
        future: back ? [...future, current] : future.slice(0, -1),
      };
    });
  }
  function commit() {
    try {
      apply(applyMemoryDraft(q, draft));
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法应用内存图。');
    }
  }
  function pushFrame() {
    if (frames.length >= 20) return setError('最多 20 层调用栈。');
    // A palette drop has no name yet. Open the new frame in the inspector.
    const name = functionName.trim() || 'f';
    edit((d, snapshot) => {
      d.frames = [...frames, name];
      snapshot.selected = undefined;
      reflowStack(d);
    });
    setFunctionName('');
  }
  function popFrame() {
    if (!top) return;
    edit((d, snapshot) => {
      const previous = variable && d.variables[index];
      d.frames = frames.slice(0, -1);
      d.variables = d.variables.filter((v) => v.frame !== top);
      if (previous) {
        const retained = d.variables.indexOf(previous);
        snapshot.selected = retained < 0 ? undefined : 'v' + retained;
      }
      reflowStack(d);
    });
  }
  function add(
    kind: 'variable' | 'scalar' | 'list',
    position: MemoryPosition,
    frame = 0,
    pythonType?: string,
  ) {
    if (kind === 'variable' && variables.length >= 24) return setError('最多添加 24 个变量。');
    if (kind !== 'variable' && objects.length >= 32) return setError('最多添加 32 个对象。');
    const positions = placementOf(memoryGraph(canvas.diagram, canvas.values).nodes);
    edit((d, snapshot) => {
      d.objects.forEach((obj, i) => {
        obj.position = positions['o' + i];
      });
      if (kind === 'variable') {
        const names = new Set(
          d.variables.filter((v) => (v.frame ?? 0) === frame).map((v) => v.name.trim()),
        );
        let i = 0;
        while (names.has(String.fromCharCode(97 + i))) i++;
        snapshot.selected = 'v' + d.variables.length;
        d.variables.push({
          name: String.fromCharCode(97 + i),
          reference: blank(),
          position,
          frame,
        });
      } else {
        const ids = new Set(d.objects.map((o) => keyOf(o.id.text)));
        let i = 1;
        while (ids.has('id' + i)) i++;
        const types = kind === 'list' ? containers : scalars;
        const type = pythonType && types.includes(pythonType) ? pythonType : types[0];
        snapshot.selected = 'o' + d.objects.length;
        d.objects.push({
          id: given('id' + i),
          pythonType: given(type),
          value: kind === 'list' ? [blank()] : given(scalarDefaults[type] ?? '0'),
          position,
        });
      }
    });
  }
  function remove(key: string) {
    const i = Number(key.slice(1));
    if (key.startsWith('o') && objects.length === 1) return setError('请至少保留一个对象。');
    edit((d, snapshot) => {
      if (key.startsWith('v')) d.variables.splice(i, 1);
      else {
        const [removed] = d.objects.splice(i, 1);
        const id = keyOf(removed.id.text);
        for (const slot of Object.values(ports(d)))
          if (id && keyOf(slot.text) === id) connect(slot, '');
      }
      snapshot.selected = undefined;
    });
  }
  function toggle(label: string, read: (d: MemoryDraft) => MemorySlot) {
    const masked = read(draft).blank;
    const action = masked ? '改为已知' : '设为填空';
    return (
      <button
        type="button"
        aria-label={label + ' · ' + action}
        aria-pressed={masked}
        title={action}
        onClick={() =>
          edit((d) => {
            read(d).blank = !masked;
          })
        }
      >
        {masked ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    );
  }
  function input(
    label: string,
    read: (d: MemoryDraft) => MemorySlot,
    choices?: string[] | 'references',
  ) {
    const slot = read(draft);
    const link = choices === 'references';
    const options = link ? targets : choices;
    function set(text: string) {
      edit(
        (d, _, before) => {
          if (link) return connect(read(d), text);
          if (slot === object?.pythonType && choices === scalars) {
            const { value } = d.objects[index];
            if (!Array.isArray(value) && value.text === scalarDefaults[slot.text])
              value.text = scalarDefaults[text] ?? value.text;
          }
          if (slot === object?.id) {
            const old = keyOf(before.objects[index].id.text);
            const refs = ports(d);
            for (const [key, ref] of Object.entries(ports(before)))
              if (old && keyOf(ref.text) === old) refs[key].text = text;
          }
          read(d).text = text;
        },
        options ? undefined : label,
      );
    }
    return (
      <div className="wm-slot" data-blank={slot.blank || undefined}>
        {options ? (
          <select aria-label={label} value={slot.text} onChange={(e) => set(e.target.value)}>
            {link && <option value="">未连接</option>}
            {!options.includes(slot.text) && (!link || slot.text) && (
              <option value={slot.text}>{slot.text || '选择'}</option>
            )}
            {options.map((t, i) => (
              <option key={i}>{t}</option>
            ))}
          </select>
        ) : (
          <input
            autoComplete="off"
            spellCheck={false}
            aria-label={label}
            placeholder={label}
            maxLength={slot.blank ? 1024 : 160}
            value={slot.text}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {toggle(label, read)}
      </div>
    );
  }
  return (
    <div className="wm-workbench">
      <div className="wm-structure wm-actions">
        <div className="wm-row">
          <div className="wm-stack-tools">
            <div className="wm-slot">
              <input
                aria-label="函数名"
                placeholder="函数名"
                autoComplete="off"
                spellCheck={false}
                maxLength={64}
                value={functionName}
                onChange={(e) => setFunctionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  e.stopPropagation();
                  pushFrame();
                }}
              />
            </div>
            <button
              type="button"
              disabled={!functionName.trim() || frames.length >= 20}
              title={frames.length >= 20 ? '最多 20 层调用栈' : '添加函数调用帧'}
              onClick={pushFrame}
            >
              入栈
            </button>
            <button
              type="button"
              disabled={!top}
              title={top ? '移除 ' + frames[top] + ' 及其局部变量' : '保留模块帧'}
              onClick={popFrame}
            >
              出栈
            </button>
          </div>
          <span className="wm-status" aria-live="polite">
            {canvas.blanks} 空{canvas.missing > 0 && ' · ' + canvas.missing + ' 项待补全'}
          </span>
          <button type="button" onClick={() => apply()}>
            取消
          </button>
          <button type="button" className="wm-apply" onClick={commit}>
            应用
          </button>
        </div>
        {error && <div role="alert">{error}</div>}
      </div>
      <MemoryCanvas
        diagram={canvas.diagram}
        values={canvas.values}
        onChange={(id, value) => {
          if (value !== canvas.values[id]) edit((d) => connect(ports(d)[id], value));
        }}
        onLayout={(layout) =>
          edit((d) => {
            d.variables.forEach((v, i) => (v.position = layout['v' + i]));
            d.objects.forEach((o, i) => (o.position = layout['o' + i]));
          })
        }
        author={{
          selected,
          select: (key) =>
            setHistory((h) => ({
              ...h,
              current: { ...h.current, selected: key },
              typing: undefined,
            })),
          add,
          addFrame: pushFrame,
          remove,
          undo: history.past.length ? () => travel(true) : undefined,
          redo: history.future.length ? () => travel(false) : undefined,
        }}
      />
      <div
        className="wm-structure wm-inspector"
        onBlur={() => setHistory((h) => (h.typing ? { ...h, typing: undefined } : h))}
      >
        <div className="wm-row wm-legend">
          <strong>
            {variable ? '变量' : object ? '对象' : top ? '栈顶调用帧' : '选择节点以编辑属性'}
          </strong>
          <span>
            <Eye size={14} /> 已知
          </span>
          <span>
            <EyeOff size={14} /> 填空
          </span>
          <label>
            <input
              type="checkbox"
              checked={!!listCount}
              onChange={() =>
                edit((d, snapshot) => {
                  if (d.listCount) {
                    snapshot.hiddenCount = d.listCount;
                    d.listCount = undefined;
                  } else {
                    d.listCount = {
                      ...(snapshot.hiddenCount ?? blank()),
                      text: String(countLists(d)),
                    };
                  }
                })
              }
            />
            列表计数
          </label>
          {listCount && (
            <div className="wm-slot wm-count" data-blank={listCount.blank || undefined}>
              <span>{listCount.text}</span>
              {toggle('不同列表的数量', (d) => d.listCount!)}
            </div>
          )}
        </div>
        {!selected && top > 0 && (
          <div className="wm-slot">
            <input
              aria-label="栈顶函数名"
              placeholder="函数名"
              value={frames[top]}
              autoComplete="off"
              spellCheck={false}
              maxLength={64}
              onChange={(e) => {
                const name = e.target.value;
                edit((d) => {
                  d.frames![top] = name;
                }, 'frame');
              }}
            />
          </div>
        )}
        {variable && (
          <div className="wm-properties">
            {top > 0 && (
              <div>
                <span>调用帧</span>
                <div className="wm-slot">
                  <select
                    aria-label={'变量 ' + variable.name + ' 调用帧'}
                    value={variable.frame ?? 0}
                    onChange={(e) => {
                      const frame = Number(e.target.value);
                      edit((d) => {
                        d.variables[index].frame = frame;
                        reflowStack(d);
                      });
                    }}
                  >
                    {frames.map((name, i) => (
                      <option key={i} value={i}>
                        {i} · {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            <div>
              <span>变量名</span>
              <div className="wm-slot">
                <input
                  aria-label={'变量名 ' + (index + 1)}
                  placeholder="变量名"
                  value={variable.name}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={64}
                  onChange={(e) => {
                    const name = e.target.value;
                    edit((d) => {
                      d.variables[index].name = name;
                    }, 'name');
                  }}
                />
              </div>
            </div>
            <div>
              <span>引用</span>
              {input(
                '变量 ' + variable.name + ' 引用',
                (d) => d.variables[index].reference,
                'references',
              )}
            </div>
          </div>
        )}
        {object && (
          <>
            <div className="wm-properties">
              <div>
                <span>对象 ID</span>
                {input('对象 ID ' + (index + 1), (d) => d.objects[index].id)}
              </div>
              <div>
                <span>类型</span>
                {input(
                  object.id.text + ' 类型',
                  (d) => d.objects[index].pythonType,
                  Array.isArray(object.value) ? containers : scalars,
                )}
              </div>
              {!Array.isArray(object.value) && (
                <div>
                  <span>值</span>
                  {input(object.id.text + ' 值', (d) => d.objects[index].value as MemorySlot)}
                </div>
              )}
            </div>
            {Array.isArray(object.value) && (
              <div className="wm-cells" key={selected}>
                {object.value.map((_, i) => (
                  <div key={i}>
                    <span>[{i}]</span>
                    {input(object.id.text + ' 下标 ' + i, (d) => elements(d)[i], 'references')}
                    <button
                      type="button"
                      title="删除元素"
                      aria-label={object.id.text + ' 删除元素 ' + i}
                      onClick={() =>
                        edit((d) => {
                          elements(d).splice(i, 1);
                        })
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={object.value.length >= 24}
                  onClick={() =>
                    edit((d) => {
                      elements(d).push(blank());
                    })
                  }
                >
                  <Plus size={15} /> 添加元素
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
