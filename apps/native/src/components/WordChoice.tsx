import { useState, useEffect, useEffectEvent, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { ListChecks, ListPlus, CircleCheck, ListMinus, Text, ChevronDown } from 'lucide-react';
import type { WordChoice } from '../../../../lib/word-choice';
import { cellGroup } from './word-table';
import './word-choice.css';

export type ChoiceEditor = { rows: WordChoice[]; set: (rows: WordChoice[]) => void };
const block = (nodeId: string) => ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
const direct = { changeMode: 'direct' } as const;
export function useChoiceTools(
  instance: SuperDocInstance | null,
  canvas: RefObject<HTMLDivElement | null>,
  editor: ChoiceEditor | undefined,
  notice: (s: string) => void,
) {
  const [current, select] = useState<string>();
  const [active, activate] = useState(false);
  const [setting, configure] = useState(false);
  const [busy, working] = useState(false);
  const rows = editor?.rows;
  const q = rows?.find((row) => row.stem === current);
  useEffect(() => {
    if (!instance || !rows) return;
    function read() {
      const point = instance?.ui.selection.getSnapshot().selectionTarget?.start;
      if (point?.kind !== 'text') return;
      const next = rows?.find((row) => [row.stem, ...row.options].includes(point.blockId))?.stem;
      select(next);
    }
    read();
    return instance.ui.selection.observe(read);
  }, [instance, rows]);
  useEffect(() => {
    activate(!!current);
    configure(false);
  }, [current]);
  function update(next: WordChoice) {
    editor?.set(editor.rows.map((row) => (row.stem === next.stem ? next : row)));
  }
  function toggle(id: string) {
    if (!q) return;
    const answers = q.answers ?? [];
    update({
      ...q,
      answers: answers.includes(id)
        ? answers.filter((a) => a !== id)
        : q.multiple
          ? [...answers, id]
          : [id],
    });
  }
  const onPick = useEffectEvent(toggle);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !rows?.length || !instance) return;
    const byId = new Map(
      rows.flatMap((row) => [row.stem, ...row.options].map((id) => [id, row] as const)),
    );
    const marked = new Set<HTMLElement>();
    function paint() {
      for (const old of marked) if (!el!.contains(old)) marked.delete(old);
      let ordinal = 0;
      for (const p of el!.querySelectorAll<HTMLElement>('.ts-para[data-block-id]')) {
        const id = p.dataset.blockId!;
        const row = byId.get(id);
        if (!row) continue;
        const i = row.options.indexOf(id);
        if (i < 0) p.dataset.ordinal = String(++ordinal) + '.';
        if (i >= 0)
          p.dataset.symbol = row === q && q.answers?.includes(id) ? '✓' : row.multiple ? '□' : '○';
        if (row === q) p.dataset.chosen = 'true';
        marked.add(p);
        p.dataset.choice =
          i < 0 ? 'stem' : row === q && q.answers?.includes(id) ? 'correct' : 'option';
        p.dataset.letter = i < 0 ? row.points + ' 分' : String.fromCharCode(65 + i) + '.';
        if (setting && row === q && i >= 0) p.dataset.setting = 'true';
      }
    }
    function pick(e: MouseEvent) {
      const p = (e.target as Element).closest<HTMLElement>('[data-setting]');
      if (!setting || !p) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click') onPick(p.dataset.blockId!);
    }
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(el, { subtree: true, childList: true });
    el.addEventListener('mousedown', pick, true);
    el.addEventListener('click', pick, true);
    return () => {
      observer.disconnect();
      el.removeEventListener('mousedown', pick, true);
      el.removeEventListener('click', pick, true);
      for (const p of marked) {
        delete p.dataset.symbol;
        delete p.dataset.ordinal;
        delete p.dataset.chosen;
        delete p.dataset.choice;
        delete p.dataset.setting;
        delete p.dataset.letter;
      }
    };
  }, [canvas, q, setting, rows, instance]);
  useEffect(() => {
    const root = canvas.current;
    if (!root || !instance || !q) return;
    const ids = [q.stem, ...q.options];
    function move(e: KeyboardEvent) {
      if (!(e.target instanceof Element) || !root?.contains(e.target)) return;
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape' && setting) {
        configure(false);
        return;
      }
      if (e.key !== 'Tab' && (e.key !== 'Enter' || e.shiftKey)) return;
      if ((e.target as Element).closest('math-field,textarea:not(.ts-ime),.we-entry')) return;
      const point = instance!.ui.selection.getSnapshot().selectionTarget?.start;
      if (point?.kind !== 'text') return;
      const index = ids.indexOf(point.blockId);
      if (index < 0) return;
      const target = ids[index + (e.shiftKey ? -1 : 1)];
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      const start = { kind: 'text' as const, blockId: target, offset: 0 };
      instance!.ui.selection.apply({ kind: 'selection', start, end: start });
      instance!.focus({ restoreSelection: true, preventScroll: true });
      void instance!.ui.viewport?.scrollIntoView({
        target: { kind: 'text', blockId: target, range: { start: 0, end: 0 } },
        block: 'nearest',
        behavior: 'auto',
      });
    }
    window.addEventListener('keydown', move, true);
    return () => window.removeEventListener('keydown', move, true);
  }, [canvas, instance, q, setting]);
  async function add(existing?: WordChoice) {
    const doc = instance?.activeEditor?.doc;
    if (!instance || !doc || !editor || busy) return;
    const point = instance.ui.selection.getSnapshot().selectionTarget?.start;
    let anchor =
      (existing ?? q)?.options.at(-1) ?? (point?.kind === 'text' ? point.blockId : undefined);

    working(true);
    try {
      const ids: string[] = [];
      await cellGroup(doc, async () => {
        for (const text of existing
          ? ['选项']
          : ['请输入题干', '选项一', '选项二', '选项三', '选项四']) {
          const result = await doc.create.paragraph(
            {
              at: anchor ? { kind: 'after', target: block(anchor) } : { kind: 'documentEnd' },
              text,
            },
            direct,
          );
          if (!result.success) throw Error();
          anchor = result.paragraph.nodeId;
          await doc.format.paragraph.setSpacing(
            {
              target: block(anchor),
              line: 380,
              lineRule: 'atLeast',
              before: !existing && !ids.length ? 180 : 0,
              after: 50,
            },
            direct,
          );
          ids.push(anchor);
        }
      });
      if (existing) update({ ...existing, options: [...existing.options, ...ids] });
      else
        editor.set([
          ...editor.rows,
          { stem: ids[0], options: ids.slice(1), points: 2, multiple: false, answers: [] },
        ]);
      select(existing?.stem ?? ids[0]);
      activate(true);
      const start = { kind: 'text' as const, blockId: ids[0], offset: 0 };
      instance.ui.selection.apply({
        kind: 'selection',
        start,
        end: { ...start, offset: existing ? 2 : 5 },
      });
      instance.focus({ restoreSelection: true });
    } catch {
      notice('无法插入，请将光标放在正文段落内。');
    } finally {
      working(false);
    }
  }
  async function removeOption() {
    const doc = instance?.activeEditor?.doc;
    if (!doc || !q || busy || q.options.length <= 2) return;
    const last = q.options.at(-1)!;
    working(true);
    try {
      const result = await doc.blocks.delete({ target: block(last) }, direct);
      if (!result.success) throw Error();
      update({
        ...q,
        options: q.options.slice(0, -1),
        answers: q.answers?.filter((id) => id !== last),
      });
    } catch {
      notice('无法删除该选项，请先移除其中的特殊内容。');
    } finally {
      working(false);
    }
  }
  return {
    q,
    active: !!q && active,
    activate: (on: boolean) => {
      activate(on);
      if (!on) configure(false);
    },
    insert: editor && (
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        disabled={!instance || busy}
        onClick={() => void add()}
      >
        <i>
          <ListChecks className="wib-icon" />
        </i>
        选择题
      </button>
    ),
    tools: q && (
      <div
        className="wc-tools"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) e.preventDefault();
        }}
      >
        <div className="wr-commands">
          <div className="wr-stack wc-properties">
            <label className="wr-row">
              题型
              <span className="wr-select">
                <select
                  aria-label="题型"
                  value={q.multiple ? '多选题' : '单选题'}
                  onChange={(e) =>
                    update({ ...q, multiple: e.target.value === '多选题', answers: [] })
                  }
                >
                  <option>单选题</option>
                  <option>多选题</option>
                </select>
                <ChevronDown size={13} />
              </span>
            </label>
            <label className="wr-row">
              分值
              <input
                type="number"
                min={1}
                max={1000}
                key={q.stem}
                defaultValue={q.points}
                onChange={(e) => {
                  if (e.target.validity.valid && e.target.value)
                    update({ ...q, points: +e.target.value });
                }}
                onBlur={(e) => {
                  e.target.value = String(q.points);
                }}
              />
            </label>
          </div>
        </div>
        <div className="wr-commands">
          <button
            type="button"
            disabled={busy || q.options.length >= 12}
            onClick={() => void add(q)}
          >
            <i>
              <ListPlus className="wib-icon" />
            </i>
            添加选项
          </button>
          <button
            type="button"
            disabled={busy || q.options.length <= 2}
            onClick={() => void removeOption()}
          >
            <i>
              <ListMinus className="wib-icon" />
            </i>
            删除末项
          </button>
        </div>
        <div className="wr-commands">
          <button type="button" aria-pressed={setting} onClick={() => configure(!setting)}>
            <i>
              <CircleCheck className="wib-icon" />
            </i>
            {setting ? '完成设置' : '设置答案'}
          </button>
          <div
            className="wc-keys"
            role="group"
            aria-label={q.multiple ? '正确答案，可多选' : '正确答案，单选'}
            style={{ gridTemplateColumns: 'repeat(' + Math.ceil(q.options.length / 2) + ', 30px)' }}
          >
            {q.options.map((id, i) => (
              <button
                key={id}
                type="button"
                aria-pressed={q.answers?.includes(id) ?? false}
                onClick={() => toggle(id)}
              >
                {String.fromCharCode(65 + i)}
              </button>
            ))}
          </div>
        </div>
        <div className="wr-commands">
          <button
            onClick={() => {
              editor?.set(editor.rows.filter((x) => x !== q));
              select(undefined);
            }}
          >
            <i>
              <Text className="wib-icon" />
            </i>
            转为正文
          </button>
        </div>
      </div>
    ),
  };
}
