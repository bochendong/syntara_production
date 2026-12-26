import { useState, useEffect, useEffectEvent, type ReactNode, type RefObject } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import {
  ListChecks,
  TextCursorInput,
  Grid2X2Check,
  ListPlus,
  CircleCheck,
  ListMinus,
  Text,
  ChevronDown,
  BetweenHorizontalStart,
} from 'lucide-react';
import type { WordChoice } from '../../../../lib/word-choice';
import { isFill, optionsOf, type WordQuestion, type WordFill } from '../../../../lib/word-question';
import { FillTools, createFill } from './WordFill';
import { cellGroup, check, type TableTarget } from './word-table';
import './word-choice.css';

export type ChoiceEditor = { rows: WordQuestion[]; set: (rows: WordQuestion[]) => void };
const block = (nodeId: string) => ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
const direct = { changeMode: 'direct' } as const;
export function useChoiceTools(
  instance: SuperDocInstance | null,
  canvas: RefObject<HTMLDivElement | null>,
  editor: ChoiceEditor | undefined,
  notice: (s: string) => void,
  table?: TableTarget,
) {
  const [current, select] = useState<string>();
  const [active, activate] = useState(false);
  const [setting, configure] = useState(false);
  const [busy, working] = useState(false);
  const rows = editor?.rows;
  const question = current
    ? rows?.find((row) => row.stem === current || optionsOf(row).includes(current))
    : undefined;
  const q = question && !isFill(question) ? question : undefined;
  const fill = question && isFill(question) ? question : undefined;
  const option = q && current !== q.stem ? current : undefined;
  const stem = question?.stem;
  useEffect(() => {
    activate(!!stem);
    configure(false);
  }, [stem]);
  function update(next: WordQuestion) {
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
      rows.flatMap((row) => [row.stem, ...optionsOf(row)].map((id) => [id, row] as const)),
    );
    const ends = new Set(rows.map((row) => row.after));
    const marked = new Set<HTMLElement>();
    const continuations = new Map<string, string>();
    function read() {
      const point = instance!.ui.selection.getSnapshot().selectionTarget?.start;
      if (point?.kind === 'text')
        select(byId.has(point.blockId) ? point.blockId : continuations.get(point.blockId));
    }
    function clear(p: HTMLElement) {
      delete p.dataset.symbol;
      delete p.dataset.ordinal;
      delete p.dataset.questionStem;
      delete p.dataset.choice;
      delete p.dataset.setting;
      delete p.dataset.letter;
    }
    function paint() {
      const previous = new Set(marked);
      marked.clear();
      continuations.clear();
      const numbered = new Set<string>();
      let ordinal = 0;
      let owner: string | undefined;
      let next: string | undefined;
      const pending: HTMLElement[] = [];
      function mark(p: HTMLElement, row: WordQuestion, anchor: string) {
        clear(p);
        marked.add(p);
        previous.delete(p);
        p.dataset.questionStem = row.stem;
        if (row === q && setting && anchor !== row.stem) p.dataset.setting = anchor;
      }
      for (const p of el!.querySelectorAll<HTMLElement>(
        '.ts-para[data-block-id], .ts-table[data-block-id]',
      )) {
        const id = p.dataset.blockId!;
        const row = byId.get(id);
        if ((!row && !ends.has(id)) || numbered.has(id)) {
          if (next) pending.push(p);
          continue;
        }
        // Only claim the paragraphs and cells between two known boundaries.
        if (owner && id === next) {
          for (const part of pending) {
            mark(part, byId.get(owner)!, owner);
            continuations.set(part.dataset.blockId!, owner);
            part.dataset.choice = 'continuation';
          }
        }
        pending.length = 0;
        owner = row ? id : undefined;
        next =
          row &&
          (isFill(row)
            ? row.after
            : row.stem === id
              ? row.options[0]
              : (row.options[row.options.indexOf(id) + 1] ?? row.after));
        if (!row) continue;
        numbered.add(id);
        mark(p, row, id);
        if (row.stem === id) {
          p.dataset.ordinal = ++ordinal + '.';
          p.dataset.choice = 'stem';
        } else if (!isFill(row)) {
          const correct = row === q && q.answers?.includes(id);
          p.dataset.choice = correct ? 'correct' : 'option';
          p.dataset.symbol = correct ? '✓' : row.multiple ? '□' : '○';
          p.dataset.letter = String.fromCharCode(65 + row.options.indexOf(id)) + '.';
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
      if (e.type === 'click') onPick(p.dataset.setting!);
    }
    paint();
    const stop = instance.ui.selection.observe(read);
    const observer = new MutationObserver(paint);
    observer.observe(el.querySelector('.superdoc-wrapper') ?? el, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-block-id'],
    });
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
    if (!root || !instance || !q || !current) return;
    const ids = [q.stem, ...q.options, q.after];
    const index = ids.indexOf(current);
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
      if (index === 0 && (e.key !== 'Tab' || e.shiftKey)) return;
      if (point.blockId !== current) {
        const paragraph = root.querySelector(
          '.ts-para[data-choice="continuation"][data-block-id="' + CSS.escape(point.blockId) + '"]',
        );
        if (!paragraph || paragraph.closest('.ts-table')) return;
      }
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
  }, [canvas, instance, q, current, setting]);

  async function boundary(last: string) {
    const doc = instance?.activeEditor?.doc;
    const result = await doc?.create.paragraph(
      { at: { kind: 'after', target: block(last) } },
      direct,
    );
    if (!result?.success) throw Error();
    return result.paragraph.nodeId;
  }
  // Legacy questions get an explicit end only when the last option grows.
  async function ensureEnd(row: WordChoice) {
    if (row.after) return row.after;
    const after = await boundary(row.options.at(-1)!);
    update({ ...row, after });
    return after;
  }
  async function extendLast(blockId: string) {
    const row = rows?.find((row) => !row.after && optionsOf(row).at(-1) === blockId);
    if (row && !isFill(row)) await ensureEnd(row);
  }
  async function add(existing?: WordChoice) {
    const doc = instance?.activeEditor?.doc;
    if (!instance || !doc || !editor || busy) return;
    const point = instance.ui.selection.getSnapshot().selectionTarget?.start;
    let anchor =
      (existing ? existing.options.at(-1) : (question?.after ?? q?.options.at(-1))) ??
      (point?.kind === 'text' ? point.blockId : undefined);

    working(true);
    try {
      const ids: string[] = [];
      let after = existing?.after;
      await cellGroup(doc, async () => {
        for (const text of existing
          ? ['选项']
          : ['请输入题干', '选项一', '选项二', '选项三', '选项四']) {
          const result = await doc.create.paragraph(
            {
              at: existing?.after
                ? { kind: 'before', target: block(existing.after) }
                : anchor
                  ? { kind: 'after', target: block(anchor) }
                  : { kind: 'documentEnd' },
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
        after ??= await boundary(ids.at(-1)!);
      });
      if (existing) update({ ...existing, after, options: [...existing.options, ...ids] });
      else
        editor.set([
          ...editor.rows,
          { stem: ids[0], after, options: ids.slice(1), points: 2, multiple: false, answers: [] },
        ]);
      select(ids[0]);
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
  async function appendParagraph() {
    const doc = instance?.activeEditor?.doc;
    if (!instance || !doc || !question || busy) return;
    working(true);
    try {
      const next = isFill(question)
        ? question.after
        : option && q
          ? (q.options[q.options.indexOf(option) + 1] ?? (await ensureEnd(q)))
          : question.options[0];
      const result = await doc.create.paragraph(
        { at: { kind: 'before', target: block(next) } },
        direct,
      );
      if (!result.success) throw Error();
      const start = { kind: 'text' as const, blockId: result.paragraph.nodeId, offset: 0 };
      instance.ui.selection.apply({ kind: 'selection', start, end: start });
      instance.focus({ restoreSelection: true });
    } catch {
      notice('无法续写，请检查题干和选项是否完整。');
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
      const after = await ensureEnd(q);
      const bounds = await doc.blocks.list({ nodeIds: [last, after] });
      const [start, end] = bounds.blocks;
      if (start?.nodeId !== last || end?.nodeId !== after || end.ordinal <= start.ordinal)
        throw Error();
      const limit = end.ordinal - start.ordinal;
      const range = await doc.blocks.list({ offset: start.ordinal, limit, includeText: true });
      const protectedIds = new Set(
        rows?.flatMap((row) => [row.stem, ...optionsOf(row), row.after]),
      );
      if (
        range.revision !== bounds.revision ||
        range.blocks.length !== limit ||
        range.blocks[0].nodeId !== last ||
        range.blocks.some(
          ({ nodeId, nodeType }, i) =>
            (i > 0 && protectedIds.has(nodeId)) ||
            (nodeType !== 'table' && nodeType !== 'paragraph'),
        )
      )
        throw Error();
      await cellGroup(doc, async () => {
        for (const { nodeType, nodeId, text } of range.blocks.reverse()) {
          if (nodeType === 'table') {
            check(await doc.tables.delete({ nodeId }, direct));
            continue;
          }
          // SuperDoc refuses blocks.delete on paragraphs containing Office Math.
          // Clear the inline range first, using the full UTF-16 text including math.
          if (text) {
            const start = { kind: 'text', blockId: nodeId, offset: 0 } as const;
            check(
              await doc.delete(
                {
                  target: { kind: 'selection', start, end: { ...start, offset: text.length } },
                  behavior: 'exact',
                },
                direct,
              ),
            );
          }
          check(await doc.blocks.delete({ target: block(nodeId) }, direct));
        }
      });
      update({
        ...q,
        after,
        options: q.options.slice(0, -1),
        answers: q.answers?.filter((id) => id !== last),
      });
    } catch {
      notice('无法删除末项，请检查选项和后续正文的位置。');
    } finally {
      working(false);
    }
  }
  async function insertFill(kind: WordFill['kind']) {
    if (!editor || !instance || busy) return;
    working(true);
    try {
      const { question: created, boundary } = await createFill(
        instance,
        kind,
        question?.after ?? q?.options.at(-1),
        new Set(editor.rows.map((row) => row.after)),
        table,
      );
      const previous = boundary
        ? editor.rows.map((row) => (row.after === created.stem ? { ...row, after: boundary } : row))
        : editor.rows;
      editor.set([...previous, created]);
      select(created.stem);
      activate(true);
    } catch (e) {
      notice(e instanceof Error && e.message ? e.message : '请在正文中插入题目。');
    } finally {
      working(false);
    }
  }
  async function beforeCode() {
    if (fill) return fill.after;
    if (!q) return;
    if (!option) return q.options[0];
    return q.options[q.options.indexOf(option) + 1] ?? (await ensureEnd(q));
  }
  const content = (inserts: ReactNode) => (
    <div className="wr-commands" role="group" aria-label={option ? '选项内容' : '题干内容'}>
      <button
        type="button"
        title={
          option
            ? '在当前选项末尾加一段。按 Tab 跳到下一项。'
            : fill
              ? '在本题末尾添加一段题干。'
              : '在选项前添加一段题干。题干中按 Enter 换段，按 Tab 跳到选项。'
        }
        disabled={busy}
        onClick={() => void appendParagraph()}
      >
        <i>
          <BetweenHorizontalStart className="wib-icon" />
        </i>
        {option ? '续写选项' : '续写题干'}
      </button>
      {inserts}
    </div>
  );
  return {
    q: question,
    beforeCode,
    extendLast,
    active: !!question && active,
    activate: (on: boolean) => {
      activate(on);
      if (!on) configure(false);
    },
    insert: editor && (
      <>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          disabled={!instance || busy || (!question && !!table)}
          onClick={() => void add()}
        >
          <i>
            <ListChecks className="wib-icon" />
          </i>
          选择题
        </button>
        <button
          type="button"
          disabled={!instance || busy || (!question && !!table)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void insertFill('fill')}
          title="新建填空题，或选中正文中的答案直接设空"
        >
          <i>
            <TextCursorInput className="wib-icon" />
          </i>
          填空题
        </button>
        <button
          type="button"
          disabled={!instance || busy}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void insertFill('table')}
          title="新建表格题，或将选中的单元格设为答题格"
        >
          <i>
            <Grid2X2Check className="wib-icon" />
          </i>
          表格题
        </button>
      </>
    ),
    tools: (inserts: ReactNode) =>
      question &&
      instance && (
        <div
          className="wc-tools"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) e.preventDefault();
          }}
        >
          {fill ? (
            <FillTools
              key={fill.stem}
              q={fill}
              table={table}
              instance={instance}
              update={update}
              notice={notice}
              extra={content(inserts)}
            />
          ) : (
            q && (
              <>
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
                {content(inserts)}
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
              </>
            )
          )}
          <div className="wr-commands">
            <button
              onClick={() => {
                editor?.set(editor.rows.filter((x) => x !== question));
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
