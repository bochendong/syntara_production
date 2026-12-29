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
  BetweenHorizontalStart,
} from 'lucide-react';
import { answerFrameHeight } from '../data/handout-layout';
import { wordAnswerSizes, type WordAnswerSize } from '../../../../lib/word-answer-size';
import type { WordChoice } from '../../../../lib/word-choice';
import {
  isAuthored,
  isFill,
  optionsOf,
  type WordQuestion,
  type WordFill,
} from '../../../../lib/word-question';
import { authoredButtons, AuthoredTools, newAuthored } from './WordAuthored';
import { FillTools, createFill } from './WordFill';
import { paragraphContent } from './word-equation-edit';
import { ensure, sectionAt, type WordDoc } from './word-page-tools';
import { cellGroup, check, type TableTarget } from './word-table';
import './word-choice.css';

export type ChoiceEditor = { rows: WordQuestion[]; set: (rows: WordQuestion[]) => void };
const block = (nodeId: string) => ({ kind: 'block', nodeType: 'paragraph', nodeId }) as const;
const direct = { changeMode: 'direct' } as const;
const choiceTemplate = ['请输入题干', '选项一', '选项二', '选项三', '选项四'];
const extraOption = '选项';
const statementSpace = (count: number) => Math.min(640, 94 + count * 52);
const sizeLabels = {
  small: ['小', '约 1/8 页'],
  medium: ['中', '约 1/4 页'],
  large: ['大', '约半页'],
  auto: ['自动', '铺满本页剩余空间'],
} as const;

export function AnswerSizeTools({
  value = 'auto',
  busy,
  change,
}: {
  value?: WordAnswerSize;
  busy?: boolean;
  change: (value: WordAnswerSize) => void;
}) {
  return (
    <div className="wr-commands wc-sizes" role="group" aria-label="作答区大小">
      {wordAnswerSizes.map((size, i) => {
        const [name, description] = sizeLabels[size];
        return (
          <button
            type="button"
            key={size}
            title={'作答区 · ' + name + '（' + description + '）'}
            aria-pressed={size === value}
            disabled={busy}
            onClick={() => change(size)}
          >
            <i>
              <svg
                className="wib-icon"
                viewBox="0 0 26 30"
                width="26"
                height="30"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="2.5"
                  y="1.5"
                  width="21"
                  height="27"
                  rx="1.6"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
                <path d="M6 5.5h14M6 8.5h9" stroke="currentColor" strokeWidth="1.2" />
                <rect
                  x="6"
                  y="12"
                  width="14"
                  height={[3, 7, 11, 13][i]}
                  fill="#2874d8"
                  fillOpacity=".15"
                  stroke="#2066bd"
                />
                {size === 'auto' && (
                  <path d="M13 14v8m-3-3 3 3 3-3" stroke="#2066bd" strokeWidth="1.5" />
                )}
              </svg>
            </i>
            {name}
          </button>
        );
      })}
    </div>
  );
}

// Keep the editable DOCX boundary in step with the student frame. Only
// adjacent generated prompts have a page break owned by the previous frame.
async function reserveAnswer(doc: WordDoc, next: WordQuestion, adjacent: string[]) {
  if (!next.after) return;
  const size = next.answerSize ?? 'auto';
  if (isFill(next) && isAuthored(next)) {
    let height =
      next.kind === 'memory'
        ? 640
        : next.kind === 'true_false'
          ? statementSpace(next.fields.length)
          : 240;
    if (size !== 'auto') {
      const section = await sectionAt(doc, { kind: 'text', blockId: next.stem, offset: 0 });
      const capacity =
        96 *
        ((section.pageSetup?.height ?? 11) -
          (section.margins?.top ?? 1) -
          (section.margins?.bottom ?? 1));
      height = Math.max(
        next.kind === 'short_answer' ? 0 : height,
        answerFrameHeight(size, capacity) + 24,
      );
    }
    ensure(
      await doc.format.paragraph.setSpacing(
        { target: block(next.after), before: height * 15 },
        direct,
      ),
    );
  }
  if (!adjacent.length) return;
  const { blocks } = await doc.blocks.list({ nodeIds: [next.after, ...adjacent] });
  const boundary = blocks.find((b) => b.nodeId === next.after);
  if (!boundary) return;
  const following = blocks.find((b) => b.ordinal === boundary.ordinal + 1);
  if (following && adjacent.includes(following.nodeId)) {
    ensure(
      await doc.format.paragraph.setFlowOptions(
        { target: block(following.nodeId), pageBreakBefore: size === 'auto' },
        direct,
      ),
    );
  }
}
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
  const [solution, setSolution] = useState<string>();
  const [focusRequest, requestFocus] = useState<{ stem: string; row: number }>();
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
    setSolution((id) => (id === stem ? id : undefined));
  }, [stem]);
  function otherPrompts(stem: string) {
    return (rows ?? [])
      .filter((row) => row.stem !== stem && isFill(row) && isAuthored(row))
      .map((row) => row.stem);
  }
  function update(next: WordQuestion) {
    const doc = instance?.activeEditor?.doc;
    if (doc && isFill(next) && next.kind === 'true_false') {
      const old = rows?.find((row) => row.stem === next.stem);
      if (old && isFill(old) && old.fields.length !== next.fields.length) {
        // Only resize the reserved paragraph when adding or removing a row.
        // Normal typing stays in the field and does not create Word edits.
        const adjacent =
          next.fields.length > old.fields.length && (next.answerSize ?? 'auto') === 'auto'
            ? otherPrompts(next.stem)
            : [];
        void reserveAnswer(doc, next, adjacent).catch(() => notice('未能调整判断题下方的间距。'));
      }
    }
    editor?.set(editor.rows.map((row) => (row.stem === next.stem ? next : row)));
  }
  async function resizeAnswer(answerSize: WordAnswerSize) {
    const doc = instance?.activeEditor?.doc;
    if (!doc || !question || busy || (question.answerSize ?? 'auto') === answerSize) return;
    const next = { ...question, answerSize };
    working(true);
    try {
      if (next.after) {
        const changeBreak = answerSize === 'auto' || (question.answerSize ?? 'auto') === 'auto';
        const adjacent = changeBreak ? otherPrompts(next.stem) : [];
        await cellGroup(doc, () => reserveAnswer(doc, next, adjacent));
      }
      update(next);
    } catch {
      notice('未能调整作答区，请检查题目下方的段落。');
    } finally {
      working(false);
    }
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
      // SuperDoc retains the old text selection while an inline answer has focus.
      if (
        document.activeElement?.closest('.wc-properties') ||
        (el?.contains(document.activeElement) && document.activeElement?.closest('.wq-layer'))
      )
        return;
      const point = instance!.ui.selection.getSnapshot().selectionTarget?.start;
      if (point?.kind === 'text')
        select(byId.has(point.blockId) ? point.blockId : continuations.get(point.blockId));
    }
    function clear(p: HTMLElement) {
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
      let owner: string | undefined;
      let next: string | undefined;
      const pending: HTMLElement[] = [];
      function mark(p: HTMLElement, row: WordQuestion, anchor: string) {
        clear(p);
        marked.add(p);
        previous.delete(p);
        // The question text sits above the answer box, just as it does in the reader.
        if (isFill(row) || anchor !== row.stem) p.dataset.questionStem = row.stem;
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
          p.dataset.choice = 'stem';
        } else if (!isFill(row)) {
          const correct = row === q && q.answers?.includes(id);
          p.dataset.choice = correct ? 'correct' : 'option';
          p.dataset.letter = String.fromCharCode(65 + row.options.indexOf(id));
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
    if (!root || !instance || !question || !current || (fill && !isAuthored(fill))) return;
    const ids = [question.stem, ...optionsOf(question), question.after];
    const index = ids.indexOf(current);
    function move(e: KeyboardEvent) {
      if (!(e.target instanceof Element) || !root?.contains(e.target)) return;
      if (e.target.closest('.wq-layer') || e.isComposing || e.altKey || e.ctrlKey || e.metaKey)
        return;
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
      if (fill && index === 0 && e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        requestFocus({ stem: fill.stem, row: 0 });
        return;
      }
      const position = index + (e.shiftKey ? -1 : 1);
      const target = ids[position];
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      const start = { kind: 'text' as const, blockId: target, offset: 0 };
      // Match the initial insertion selection, but never select the paragraph after a question.
      const placeholder =
        position < ids.length - 1 ? (choiceTemplate[position] ?? extraOption) : '';
      const text = paragraphContent(
        root.querySelector('.ts-para[data-block-id="' + CSS.escape(target) + '"]'),
      );
      const end =
        text === placeholder || (position > 0 && placeholder && text === extraOption)
          ? { ...start, offset: text.length }
          : start;
      instance!.ui.selection.apply({ kind: 'selection', start, end });
      instance!.focus({ restoreSelection: true, preventScroll: true });
      void instance!.ui.viewport?.scrollIntoView({
        target: { kind: 'text', blockId: target, range: { start: 0, end: 0 } },
        block: 'nearest',
        behavior: 'auto',
      });
    }
    window.addEventListener('keydown', move, true);
    return () => window.removeEventListener('keydown', move, true);
  }, [canvas, instance, question, fill, current, setting]);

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
        for (const text of existing ? [extraOption] : choiceTemplate) {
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
          const isStem = !existing && !ids.length;
          if (!isStem) {
            // Word measures paragraph indents and spacing in twips. Keep the caret
            // in the text flow, reserving the same gutter as the reader's buttons.
            check(
              await doc.format.paragraph.setIndentation(
                { target: block(anchor), left: 930, right: 210 },
                direct,
              ),
            );
          }
          await doc.format.paragraph.setSpacing(
            {
              target: block(anchor),
              line: isStem ? 380 : 435,
              lineRule: 'atLeast',
              before: isStem ? 180 : !existing && ids.length === 1 ? 1050 : 0,
              after: isStem ? 50 : 285,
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
        end: { ...start, offset: (existing ? extraOption : choiceTemplate[0]).length },
      });
      instance.focus({ restoreSelection: true });
    } catch {
      notice('无法插入，请将光标放在正文段落内。');
    } finally {
      working(false);
    }
  }
  async function addAuthored(draft: WordFill) {
    const doc = instance?.activeEditor?.doc;
    if (!instance || !doc || !editor || busy) return;
    const point = instance.ui.selection.getSnapshot().selectionTarget?.start;
    const anchor =
      question?.after ?? q?.options.at(-1) ?? (point?.kind === 'text' ? point.blockId : undefined);
    const text =
      draft.kind === 'memory'
        ? '在 append(7) 执行后、函数返回前，点击空格选择对象 ID。'
        : draft.kind === 'true_false'
          ? '判断下列说法是否正确。'
          : choiceTemplate[0];
    working(true);
    try {
      let stem = '',
        after = '';
      await cellGroup(doc, async () => {
        const created = await doc.create.paragraph(
          {
            at: anchor ? { kind: 'after', target: block(anchor) } : { kind: 'documentEnd' },
            text,
          },
          direct,
        );
        if (!created.success) throw Error();
        stem = created.paragraph.nodeId;
        check(
          await doc.format.paragraph.setSpacing(
            { target: block(stem), line: 380, lineRule: 'atLeast', before: 180, after: 50 },
            direct,
          ),
        );
        after = await boundary(stem);
        // Keep each stem with its writing space. A preset on the preceding
        // exercise leaves the rest of the sheet open to the next prompt.
        ensure(
          await doc.format.paragraph.setKeepOptions(
            { target: block(stem), keepNext: true, keepLines: true },
            direct,
          ),
        );
        const previous = question ?? editor.rows.find((row) => anchor && row.after === anchor);
        if (previous && (previous.answerSize ?? 'auto') === 'auto') {
          ensure(
            await doc.format.paragraph.setFlowOptions(
              { target: block(stem), pageBreakBefore: true },
              direct,
            ),
          );
        }
        await reserveAnswer(doc, { ...draft, stem, after }, []);
      });
      editor.set([...editor.rows, { ...draft, stem, after }]);
      const truth = draft.kind === 'true_false';
      if (truth) requestFocus({ stem, row: 0 });
      select(stem);
      activate(true);
      const start = { kind: 'text' as const, blockId: stem, offset: 0 };
      instance.ui.selection.apply({
        kind: 'selection',
        start,
        end: truth ? start : { ...start, offset: text.length },
      });
      instance.focus({ restoreSelection: true });
      void instance.ui.viewport?.scrollIntoView({
        target: { kind: 'text', blockId: stem, range: { start: 0, end: text.length } },
        block: 'center',
        behavior: 'auto',
      });
    } catch {
      notice('请在正文段落中插入题目。');
    } finally {
      working(false);
    }
  }
  function editAnswer(reference: boolean, row = 0) {
    if (!fill) return;
    setSolution(reference ? fill.stem : undefined);
    if (fill.kind === 'short_answer' && !reference) {
      const start = { kind: 'text', blockId: fill.stem, offset: 0 } as const;
      instance?.ui.selection.apply({ kind: 'selection', start, end: start });
      instance?.focus({ restoreSelection: true, preventScroll: true });
      return;
    }
    requestFocus({ stem: fill.stem, row });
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
    <>
      <AnswerSizeTools
        value={question?.answerSize}
        busy={busy}
        change={(size) => void resizeAnswer(size)}
      />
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
    </>
  );
  return {
    q: question,
    solution,
    focusRequest,
    clearRequest: () => requestFocus(undefined),
    focusAnswer: (row: WordFill) => {
      select(row.stem);
      if (row.kind === 'short_answer') setSolution(row.stem);
    },
    update,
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
        {authoredButtons.map(({ kind, title, Icon }) => (
          <button
            key={kind}
            className="wc-insert"
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            disabled={!instance || busy || (!question && !!table)}
            onClick={() => void addAuthored(newAuthored(kind))}
          >
            <i>
              <Icon className="wib-icon" />
            </i>
            {title}
          </button>
        ))}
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
          {fill && isAuthored(fill) ? (
            <>
              <AuthoredTools
                q={fill}
                change={update}
                reference={solution === fill.stem}
                edit={editAnswer}
              />
              {content(inserts)}
            </>
          ) : fill ? (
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
                    <div className="wr-row wc-kind" role="group" aria-label="题型">
                      题型
                      <span>
                        {[false, true].map((multiple) => (
                          <button
                            type="button"
                            key={String(multiple)}
                            aria-pressed={!!q.multiple === multiple}
                            onClick={() => {
                              if (!!q.multiple === multiple) return;
                              update({
                                ...q,
                                multiple,
                                answers: !multiple && (q.answers?.length ?? 0) > 1 ? [] : q.answers,
                              });
                            }}
                          >
                            {multiple ? '多选' : '单选'}
                          </button>
                        ))}
                      </span>
                    </div>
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
