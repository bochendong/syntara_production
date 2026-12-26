import { useState, useEffect, useEffectEvent, type ReactNode, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import {
  ListChecks,
  ListPlus,
  CircleCheck,
  ListMinus,
  Text,
  ChevronDown,
  BetweenHorizontalStart,
} from 'lucide-react';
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
    const continuations = new Map<string, string>();
    function read() {
      const point = instance!.ui.selection.getSnapshot().selectionTarget?.start;
      if (point?.kind === 'text')
        select(byId.get(point.blockId)?.stem ?? continuations.get(point.blockId));
    }
    function clear(p: HTMLElement) {
      delete p.dataset.symbol;
      delete p.dataset.ordinal;
      delete p.dataset.chosen;
      delete p.dataset.choice;
      delete p.dataset.setting;
      delete p.dataset.letter;
    }
    function paint() {
      const previous = new Set(marked);
      marked.clear();
      continuations.clear();
      const numbered = new Set<string>();
      let stem: WordChoice | undefined;
      const pending: HTMLElement[] = [];
      function mark(p: HTMLElement, row: WordChoice) {
        marked.add(p);
        previous.delete(p);
        if (row === q) p.dataset.chosen = 'true';
        else delete p.dataset.chosen;
      }
      for (const p of el!.querySelectorAll<HTMLElement>('.ts-para[data-block-id]')) {
        const id = p.dataset.blockId!;
        const row = byId.get(id);
        if (!row || (row.stem === id && numbered.has(id))) {
          if (stem) pending.push(p);
          continue;
        }
        // Don't mark unrelated text if an anchor is removed or off screen.
        // Cell paragraphs belong to the question but keep table navigation.
        if (stem === row && id === row.options[0]) {
          for (const part of pending) {
            mark(part, row);
            continuations.set(part.dataset.blockId!, row.stem);
            part.dataset.choice = 'continuation';
          }
        }
        pending.length = 0;
        mark(p, row);
        stem = row.stem === id ? row : undefined;
        if (stem) {
          numbered.add(id);
          p.dataset.ordinal = numbered.size + '.';
          p.dataset.choice = 'stem';
          p.dataset.letter = row.points + ' 分';
        } else {
          const correct = row === q && q.answers?.includes(id);
          p.dataset.choice = correct ? 'correct' : 'option';
          p.dataset.symbol = correct ? '✓' : row.multiple ? '□' : '○';
          p.dataset.letter = String.fromCharCode(65 + row.options.indexOf(id)) + '.';
          if (setting && row === q) p.dataset.setting = 'true';
        }
      }
      previous.forEach(clear);
      read();
    }
    function pick(e: MouseEvent) {
      const p = (e.target as Element).closest<HTMLElement>('[data-setting]');
      if (!setting || !p) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click') onPick(p.dataset.blockId!);
    }
    paint();
    const stop = instance.ui.selection.observe(read);
    const observer = new MutationObserver(paint);
    observer.observe(el, { subtree: true, childList: true });
    el.addEventListener('mousedown', pick, true);
    el.addEventListener('click', pick, true);
    return () => {
      observer.disconnect();
      el.removeEventListener('mousedown', pick, true);
      el.removeEventListener('click', pick, true);
      stop();
      marked.forEach(clear);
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
      if (index <= 0) {
        if (e.key !== 'Tab' || e.shiftKey) return;
        if (index < 0) {
          const paragraph = root.querySelector(
            '.ts-para[data-choice="continuation"][data-block-id="' +
              CSS.escape(point.blockId) +
              '"]',
          );
          if (!paragraph || paragraph.closest('.ts-table')) return;
        }
      }
      const target = ids[Math.max(0, index) + (e.shiftKey ? -1 : 1)];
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
  async function appendStem() {
    const doc = instance?.activeEditor?.doc;
    if (!instance || !doc || !q || busy) return;
    working(true);
    try {
      const result = await doc.create.paragraph(
        { at: { kind: 'before', target: block(q.options[0]) } },
        direct,
      );
      if (!result.success) throw Error();
      const start = { kind: 'text' as const, blockId: result.paragraph.nodeId, offset: 0 };
      instance.ui.selection.apply({ kind: 'selection', start, end: start });
      instance.focus({ restoreSelection: true });
    } catch {
      notice('无法续写题干，请检查首个选项是否完整。');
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
    tools: (inserts: ReactNode) =>
      q && (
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
          <div className="wr-commands" role="group" aria-label="题干内容">
            <button
              type="button"
              title="在选项前添加一段题干。题干中按 Enter 换段，按 Tab 跳到选项。"
              disabled={busy}
              onClick={() => void appendStem()}
            >
              <i>
                <BetweenHorizontalStart className="wib-icon" />
              </i>
              续写题干
            </button>
            {inserts}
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
              style={{
                gridTemplateColumns: 'repeat(' + Math.ceil(q.options.length / 2) + ', 30px)',
              }}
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
