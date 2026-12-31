import { useLayoutEffect, useState, type RefObject } from 'react';
import { CornerDownLeft } from 'lucide-react';
import { createPortal } from 'react-dom';
import { dequal } from 'dequal/lite';
import { wordChoiceInstruction } from './problem-bank/word-exam-prompt';
import type { SuperDocInstance } from '@superdoc/react';
import {
  isAuthored,
  isFill,
  questionType,
  type WordQuestion,
  type WordFill,
} from '../../../../lib/word-question';
import { answerFrameHeight } from '../data/handout-layout';
import type { BankAuthoring } from './word-editor/types';
import {
  answerLimit,
  blankBoxes,
  tableAnswerTargets,
  updateField,
  type BlankTarget,
} from './word-editor/blank-marks';
import { AuthoredPreview } from './WordAuthored';
import { paragraphContent } from './word-equation-edit';
import { questionBounds, questionEdges, questionFragments } from '../data/question-frames';

function hasParagraphText(el: HTMLElement) {
  // A visible pilcrow alone must not turn the empty answer boundary into text.
  // Only inspect the markup for ambiguous runs, not every paragraph on each frame.
  const text = el.textContent?.replace(/[\s\u200b\ufeff]/g, '');
  return text === '¶' ? !!paragraphContent(el).replace(/[\s\u200b\ufeff]/g, '') : !!text;
}

// The paragraph box can include Word's paragraph spacing. Only painted
// lines should limit the space available for the following answer heading.
function contentBox(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  if (el.matches('.ts-table')) return rect;
  const range = document.createRange();
  range.selectNodeContents(el);
  const painted = range.getBoundingClientRect();
  if (!painted.height) return rect;
  return {
    left: rect.left,
    right: rect.right,
    top: painted.top,
    bottom: painted.bottom,
    height: painted.height,
  };
}

function measure(
  root: HTMLElement,
  rows: WordQuestion[],
  tableEnds?: string[],
  bindings?: BankAuthoring['bindings'],
) {
  // Use document coordinates so the browser scrolls the prompt and its
  // controls together, including between React commits on fast trackpads.
  const viewport = root.getBoundingClientRect();
  const origin = {
    top: viewport.top + root.clientTop - root.scrollTop,
    left: viewport.left + root.clientLeft - root.scrollLeft,
  };
  const pages = [...root.querySelectorAll<HTMLElement>('.superdoc-page')];
  const lines = pages.flatMap((node, page) => {
    const bounds = node.getBoundingClientRect();
    if (!bounds.width || !node.offsetWidth) return [];
    const scale = bounds.width / node.offsetWidth;
    return [
      ...node.querySelectorAll<HTMLElement>('.ts-para[data-block-id], .ts-table[data-block-id]'),
    ]
      .filter(
        (el) =>
          !el.parentElement?.closest(
            '.ts-table, .ts-table-origins, .superdoc-page-header, .superdoc-page-footer',
          ),
      )
      .map((el) => ({
        el,
        choice: el.dataset.questionStem,
        empty: !(
          el.dataset.questionStem ||
          el.matches('.ts-table') ||
          hasParagraphText(el) ||
          el.querySelector('img,math')
        ),
        page,
        bounds,
        scale,
        rect: contentBox(el),
      }))
      .filter(({ rect }) => rect.height > 0)
      .sort((a, b) => a.rect.top - b.rect.top);
  });
  const byId = new Map(rows.map((q) => [q.stem, q]));
  const numbers = new Map<string, number>();
  const fragments = questionFragments(lines);
  // Bank grids are native Word tables, without an overlaid answer frame.
  const tables = lines.flatMap(({ el, rect, scale }, i) => {
    const after = lines[i + 1]?.el.dataset.blockId;
    if (!after || lines[i + 1].empty || !tableEnds?.includes(after) || !el.matches('.ts-table'))
      return [];
    return [{ after, top: rect.bottom - origin.top, left: rect.right - origin.left, scale }];
  });
  const frames = fragments.map(({ id, first, last, continued }) => {
    const { page, bounds, scale } = lines[first];
    // Only the reserved spacer belongs to an overlaid answer. Every other
    // blank line is body text, even before the teacher puts a caret there.
    const row = byId.get(id);
    const next = lines[last + 1];
    const reserved =
      row && isFill(row) && isAuthored(row) && next?.empty && next.el.dataset.blockId === row.after;
    const body = reserved ? lines[last + 2] : next;
    const bodyFollows = body?.page === page && !body.choice;
    const edges = questionEdges(lines, first, last);
    const below = bodyFollows ? body.rect.top : edges.below;
    const parts = lines.slice(first, last + 1);
    // SuperDoc positions the paragraph at the page margin even when the run
    // is indented. Measure the first painted line for older, unindented DOCX too.
    const letters = parts
      .filter(({ el }) => el.dataset.letter)
      .map(({ el, rect }) => {
        const range = document.createRange();
        range.selectNodeContents(el.querySelector('.ts-line') ?? el);
        const x = range.getBoundingClientRect().left;
        const indent = x >= rect.left && x < rect.right ? (x - rect.left) / scale : 62;
        return { el, rect, indent: Math.min(62, indent) };
      });
    const box = questionBounds(
      bounds,
      scale,
      parts.map((row) => row.rect),
      edges.above,
      below,
      {
        left: letters.length ? 62 - Math.min(...letters.map((l) => l.indent)) : 0,
        right: 0,
        bodyFollows,
      },
    );
    if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    return {
      id,
      page,
      continued,
      first,
      number: numbers.get(id)!,
      hasBlankLine: !!body?.empty,
      lastFragment: fragments.every((other) => other.id !== id || other.first <= first),
      capacity: bounds.height / scale - 192,
      answerTop: Math.max(...parts.map((p) => p.rect.bottom)) + 18 * scale - origin.top,
      answerBottom: Math.min(bounds.bottom - 96 * scale, below - 18 * scale) - origin.top,
      letters: letters.map(({ el, rect, indent }) => ({
        text: el.dataset.letter,
        correct: el.dataset.choice === 'correct',
        top: rect.top - box.top + Math.min(rect.height, 29 * scale) / 2,
        left: rect.left - box.left + (indent - 38) * scale,
      })),
      tight: box.tight,
      style: {
        left: box.left - origin.left,
        top: box.top - origin.top,
        width: box.width,
        height: box.height,
        fontSize: 15 * scale,
      },
    };
  });
  const targetFor = tableAnswerTargets(rows, bindings);
  const blanks = lines.flatMap(({ el, scale, page }) => {
    if (!el.matches('.ts-table'))
      return blankBoxes(el, origin, scale).map((box) => ({ ...box, page }));
    if (!bindings && !el.dataset.questionStem) return [];
    // Each fragment uses its own page coordinates. Repeated headers and given
    // cells remain native Word content, including in a mixed answer column.
    const boxes: (ReturnType<typeof blankBoxes>[number] & { page: number })[] = [];
    for (const cell of el.querySelectorAll<HTMLElement>('.ts-tchrome-cell[data-sd-cell-id]')) {
      const p = cell.querySelector<HTMLElement>('.ts-para[data-block-id]');
      const blockId = p?.dataset.blockId;
      if (!p || !blockId) continue;
      const target = targetFor(
        blockId,
        p.dataset.questionStem,
        bindings ? '' : paragraphContent(p),
      );
      if (!target) continue;
      const rect = cell.getBoundingClientRect();
      // Leave the Word borders exposed for resizing.
      const inset = Math.max(1, scale);
      if (rect.width <= 2 * inset || rect.height <= 2 * inset) continue;
      boxes.push({
        ...target,
        blockId,
        page,
        from: 0,
        style: {
          left: rect.left - origin.left + inset,
          top: rect.top - origin.top + rect.height / 2,
          width: rect.width - 2 * inset,
          height: rect.height - 2 * inset,
          fontSize: 16 * scale,
        },
      });
    }
    return boxes;
  });
  return { frames, tables, blanks };
}

function ContinueButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      className="wq-continue"
      type="button"
      title="移到作答框后的正文段落"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <CornerDownLeft aria-hidden size="1.2em" />
      题后换行
    </button>
  );
}

export function WordQuestionFrames({
  instance,
  canvas,
  rows,
  tableEnds,
  bindings,
  continueAfter,
  selected,
  choose,
  solutions,
  focusRequest,
  clearRequest,
  focusAnswer,
  change,
}: {
  instance: SuperDocInstance;
  canvas: RefObject<HTMLDivElement | null>;
  rows: WordQuestion[];
  tableEnds?: string[];
  bindings?: BankAuthoring['bindings'];
  continueAfter: (row: WordQuestion | string) => void;
  selected?: string;
  choose: (id: string) => void;
  solutions: ReadonlySet<string>;
  focusRequest?: { stem: string; row: number };
  clearRequest: () => void;
  focusAnswer: (row: WordFill, blank?: BlankTarget) => void;
  change: (row: WordFill) => void;
}) {
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const [{ frames, tables, blanks }, setFrames] = useState<ReturnType<typeof measure>>({
    frames: [],
    tables: [],
    blanks: [],
  });
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    let request = 0;
    function schedule() {
      if (request) return;
      request = requestAnimationFrame(() => {
        request = 0;
        const paper = root!.querySelector<HTMLElement>('.superdoc__sub-document');
        setSurface(paper);
        if (!paper) return;
        const next = measure(paper, rows, tableEnds, bindings);
        setFrames((old) => (dequal(old, next) ? old : next));
      });
    }
    const observer = new MutationObserver(schedule);
    observer.observe(root.querySelector('.superdoc-wrapper') ?? root, {
      subtree: true,
      childList: true,
      characterData: rows.some(
        (row) => isFill(row) && (row.kind === 'fill' || row.kind === 'table'),
      ),
      attributes: true,
      attributeFilter: [
        'style',
        'data-block-id',
        'data-sd-cell-id',
        'data-question-stem',
        'data-page-index',
        'data-choice',
        'data-letter',
      ],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    const stop = instance.activeEditor?.pageMetrics?.subscribe(schedule);
    schedule();
    return () => {
      observer.disconnect();
      resize.disconnect();
      stop?.();
      cancelAnimationFrame(request);
    };
  }, [canvas, instance, rows, tableEnds, bindings]);
  // On insertion the Word paragraphs can arrive after the question data.
  // Wait for the corresponding page frame, including after a mode switch.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const { stem, row } = focusRequest;
    const frame = canvas.current?.querySelector('.wq-frame[data-stem="' + CSS.escape(stem) + '"]');
    const field =
      (solutions.has(stem)
        ? frame?.querySelector<HTMLElement>('[data-graph] [data-blank-id]:enabled')
        : null) ?? frame?.querySelectorAll<HTMLTextAreaElement>('textarea')[row];
    if (!field) return;
    field.focus({ preventScroll: true });
    if (
      solutions.has(stem) &&
      field instanceof HTMLTextAreaElement &&
      field.matches('.code-answer-input')
    ) {
      const item = rows.find((q) => q.stem === stem);
      if (item && isFill(item) && !item.fields[0]?.answer)
        field.setSelectionRange(field.value.length, field.value.length);
    }
    clearRequest();
  }, [focusRequest, clearRequest, canvas, frames, rows, solutions]);
  function revealAnswer(target: HTMLElement) {
    if (!surface) return;
    const view = surface.getBoundingClientRect();
    const top = canvas.current?.getBoundingClientRect().top ?? view.top;
    const field = target.getBoundingClientRect();
    if (field.bottom <= top || field.top >= view.bottom - 30)
      surface.scrollBy(0, field.top - top - 72);
    else if (field.height < 90 && field.bottom > view.bottom)
      surface.scrollBy(0, field.bottom - view.bottom + 12);
  }
  if (!surface) return null;
  const byId = new Map(rows.map((q) => [q.stem, q]));
  return createPortal(
    <div
      className="wq-layer"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {blanks.map(({ stem, field, blockId, from, bank, style, page }) => {
        const row = byId.get(stem);
        if (!row || !isFill(row) || (row.kind !== 'fill' && row.kind !== 'table')) return null;
        const grid = row.kind === 'table';
        const index = row.fields.findIndex((f) => f.id === field);
        const current = row.fields[index];
        if (!current) return null;
        const label =
          '第 ' + (bank ? index + 1 : field) + (grid ? ' 个答题格标准答案' : ' 空标准答案');
        return (
          <input
            key={JSON.stringify([stem, blockId, field, from, page])}
            data-grid={grid || undefined}
            className="wq-blank-answer"
            style={style}
            aria-label={label}
            title={current.answer || label}
            autoComplete="off"
            spellCheck={false}
            maxLength={answerLimit(bank, grid)}
            value={current.answer ?? ''}
            onFocus={(e) => {
              // Moving the Word caret here would scroll the page behind the input.
              focusAnswer(row, { field, blockId });
              e.currentTarget.select();
              revealAnswer(e.currentTarget);
            }}
            onChange={(e) => change(updateField(row, current, { answer: e.target.value }))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                choose(stem);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const inputs = Array.from(
                  e.currentTarget.parentElement!.querySelectorAll<HTMLInputElement>(
                    '.wq-blank-answer',
                  ),
                );
                const next = inputs[inputs.indexOf(e.currentTarget) + (e.shiftKey ? -1 : 1)];
                if (next) next.focus();
                else e.currentTarget.blur();
              }
            }}
          />
        );
      })}
      {tables.map(({ after, top, left, scale }) => (
        <div key={after} style={{ position: 'absolute', top, left, fontSize: 15 * scale }}>
          <ContinueButton onClick={() => continueAfter(after)} />
        </div>
      ))}
      {frames.map(
        ({
          id,
          page,
          first,
          number,
          continued,
          style,
          tight,
          letters,
          lastFragment,
          hasBlankLine,
          capacity,
          answerTop,
          answerBottom,
        }) => {
          const row = byId.get(id);
          if (!row) return null;
          const authored = isFill(row) && isAuthored(row) ? row : undefined;
          if (authored && !lastFragment) return null;
          const reference = !!authored && solutions.has(id);
          const available = Math.max(0, answerBottom - answerTop);
          const preset = answerFrameHeight(row.answerSize ?? 'auto', capacity);
          const scale = style.fontSize / 15;
          const minimum = authored?.kind === 'memory' ? 600 : authored?.kind === 'code' ? 200 : 0;
          const height = !authored
            ? style.height
            : preset
              ? Math.min(available, Math.max(preset, minimum) * scale)
              : available;
          const statements = authored?.kind === 'true_false';
          const multiple = !isFill(row) && row.multiple;
          const hint =
            !isFill(row) &&
            wordChoiceInstruction(
              { type: 'choice', selectionMode: multiple ? 'multiple' : 'single' },
              'zh-CN',
            );
          const label = questionType(row);
          const caption =
            (authored && authored.kind !== 'memory'
              ? authored.kind === 'true_false'
                ? authored.fields.length + ' 项'
                : label
              : isFill(row)
                ? row.fields.length + (row.kind === 'table' ? ' 格' : ' 空')
                : row.options.length + ' 项') +
            ' · ' +
            row.points +
            ' 分';
          const title = '第 ' + number + ' 题 · ' + label + (continued ? '（续）' : '');
          return (
            <div
              key={authored ? id : id + '-' + page + '-' + first}
              className="wq-frame"
              data-stem={id}
              data-statements={statements || undefined}
              data-memory={authored?.kind === 'memory' || undefined}
              data-reference={reference || undefined}
              onMouseDown={(e) => {
                // The frame's padding covers a real body paragraph. Don't let
                // clicks there put the caret behind the answer overlay.
                if (
                  authored &&
                  (e.target === e.currentTarget || (e.target as Element).matches('.wq-preview'))
                ) {
                  e.preventDefault();
                  choose(id);
                }
              }}
              onFocus={(e) => {
                if (!authored || !e.target.closest('.wq-preview')) return;
                focusAnswer(authored);
                revealAnswer(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing && authored) {
                  e.preventDefault();
                  choose(id);
                }
              }}
              data-active={selected === id || undefined}
              data-tight={(authored ? height < 3 * style.fontSize : tight) || undefined}
              data-multiple={multiple || undefined}
              style={
                authored
                  ? {
                      ...style,
                      top: answerTop,
                      height: statements ? 'auto' : height,
                      minHeight: statements && preset ? height : undefined,
                      maxHeight: statements ? available : height,
                    }
                  : style
              }
              role="group"
              aria-label={title + '，' + caption}
            >
              <button
                type="button"
                className="wq-tag"
                aria-label={title + '，编辑题目'}
                title={title + '，' + caption}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(id)}
              >
                {reference ? '参考答案' : continued ? '作答（续）' : '作答'}
              </button>
              {lastFragment && !hasBlankLine && (
                <ContinueButton onClick={() => continueAfter(row)} />
              )}
              {authored && (
                <AuthoredPreview
                  maxHeight={statements ? available : height}
                  q={authored}
                  reference={reference}
                  change={change}
                />
              )}
              {hint && <span className="wq-value">{hint}</span>}
              {letters.map(({ text, correct, top, left }) => (
                <span
                  key={text}
                  aria-hidden="true"
                  className="wq-letter"
                  data-correct={correct || undefined}
                  style={{ top, left }}
                >
                  {text}
                </span>
              ))}
            </div>
          );
        },
      )}
    </div>,
    surface,
  );
}
