import { useLayoutEffect, useState, type RefObject } from 'react';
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

function measure(root: HTMLElement, caret?: string) {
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
          el.dataset.blockId === caret ||
          el.dataset.questionStem ||
          el.matches('.ts-table') ||
          hasParagraphText(el) ||
          el.querySelector('img,math')
        ),
        page,
        bounds,
        scale,
        rect:
          el.dataset.blockId === caret && !hasParagraphText(el)
            ? (el.querySelector('.ts-line') ?? el).getBoundingClientRect()
            : contentBox(el),
      }))
      .filter(({ rect }) => rect.height > 0)
      .sort((a, b) => a.rect.top - b.rect.top);
  });
  const numbers = new Map<string, number>();
  const fragments = questionFragments(lines);
  return fragments.map(({ id, first, last, continued }) => {
    const { page, bounds, scale } = lines[first];
    const { above, below } = questionEdges(lines, first, last);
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
      above,
      below,
      { left: letters.length ? 62 - Math.min(...letters.map((l) => l.indent)) : 0, right: 0 },
    );
    if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    return {
      id,
      page,
      continued,
      first,
      number: numbers.get(id)!,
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
}

export function WordQuestionFrames({
  instance,
  canvas,
  rows,
  selected,
  choose,
  solution,
  focusRequest,
  clearRequest,
  focusAnswer,
  change,
}: {
  instance: SuperDocInstance;
  canvas: RefObject<HTMLDivElement | null>;
  rows: WordQuestion[];
  selected?: string;
  choose: (id: string) => void;
  solution?: string;
  focusRequest?: { stem: string; row: number };
  clearRequest: () => void;
  focusAnswer: (row: WordFill) => void;
  change: (row: WordFill) => void;
}) {
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const [frames, setFrames] = useState<ReturnType<typeof measure>>([]);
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
        const start = instance.ui.selection.getSnapshot().selectionTarget?.start;
        const editing = document.activeElement?.closest('.wq-layer');
        const next = measure(paper, !editing && start?.kind === 'text' ? start.blockId : undefined);
        setFrames((old) => (dequal(old, next) ? old : next));
      });
    }
    const observer = new MutationObserver(schedule);
    observer.observe(root.querySelector('.superdoc-wrapper') ?? root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        'style',
        'data-block-id',
        'data-question-stem',
        'data-page-index',
        'data-choice',
        'data-letter',
      ],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    // The empty paragraph after a prompt becomes real writing space as soon
    // as the teacher enters it. Keep its caret outside the preview.
    const stopSelection = instance.ui.selection.observe(schedule);
    const stop = instance.activeEditor?.pageMetrics?.subscribe(schedule);
    root.addEventListener('focusin', schedule);
    schedule();
    return () => {
      root.removeEventListener('focusin', schedule);
      observer.disconnect();
      resize.disconnect();
      stopSelection();
      stop?.();
      cancelAnimationFrame(request);
    };
  }, [canvas, instance]);
  // On insertion the Word paragraphs can arrive after the question data.
  // Wait for the corresponding page frame, including after a mode switch.
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const { stem, row } = focusRequest;
    const frame = canvas.current?.querySelector('.wq-frame[data-stem="' + CSS.escape(stem) + '"]');
    const field =
      (stem === solution
        ? frame?.querySelector<HTMLElement>('[data-graph] [data-blank-id]:enabled')
        : null) ?? frame?.querySelectorAll<HTMLTextAreaElement>('textarea')[row];
    if (!field) return;
    field.focus({ preventScroll: true });
    if (
      stem === solution &&
      field instanceof HTMLTextAreaElement &&
      field.matches('.code-answer-input')
    ) {
      const item = rows.find((q) => q.stem === stem);
      if (item && isFill(item) && !item.fields[0]?.answer)
        field.setSelectionRange(field.value.length, field.value.length);
    }
    clearRequest();
  }, [focusRequest, clearRequest, canvas, frames, rows, solution]);
  if (!surface) return null;
  const byId = new Map(rows.map((q) => [q.stem, q]));
  return createPortal(
    <div
      className="wq-layer"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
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
          capacity,
          answerTop,
          answerBottom,
        }) => {
          const row = byId.get(id);
          if (!row) return null;
          const authored = isFill(row) && isAuthored(row) ? row : undefined;
          if (authored && !lastFragment) return null;
          const reference = !!authored && solution === id && selected === id;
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
              onFocus={(e) => {
                if (!authored || !e.target.closest('.wq-preview')) return;
                focusAnswer(authored);
                const view = surface.getBoundingClientRect();
                const top = canvas.current?.getBoundingClientRect().top ?? view.top;
                const field = e.target.getBoundingClientRect();
                if (field.bottom <= top || field.top >= view.bottom - 30)
                  surface.scrollTop += field.top - top - 72;
                else if (field.height < 90 && field.bottom > view.bottom)
                  surface.scrollTop += field.bottom - view.bottom + 12;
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
