import { useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { dequal } from 'dequal/lite';
import { ListChecks, Table2, TextCursorInput } from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import { isFill, questionType, type WordQuestion } from '../../../../lib/word-question';
import { questionBounds, questionFragments } from '../data/question-frames';

function measure(root: HTMLElement) {
  const origin = root.getBoundingClientRect();
  const pages = [...root.querySelectorAll<HTMLElement>('.superdoc-page')];
  const lines = pages.flatMap((node, page) => {
    const bounds = node.getBoundingClientRect();
    if (!bounds.width || !node.offsetWidth) return [];
    const scale = bounds.width / node.offsetWidth;
    return [
      ...node.querySelectorAll<HTMLElement>('.ts-para[data-block-id], .ts-table[data-block-id]'),
    ]
      .filter((el) => !el.parentElement?.closest('.ts-table, .ts-table-origins'))
      .map((el) => ({
        el,
        choice: el.dataset.questionStem,
        page,
        bounds,
        scale,
        rect: el.getBoundingClientRect(),
      }))
      .filter(({ rect }) => rect.height > 0);
  });
  const numbers = new Map<string, number>();
  return questionFragments(lines).map(({ id, first, last, continued }) => {
    const { page, bounds, scale } = lines[first];
    const previous = lines[first - 1],
      next = lines[last + 1];
    const gapEdge = (row: (typeof lines)[number] | undefined, side: 'top' | 'bottom') =>
      row?.page === page &&
      (row.choice ||
        row.el.matches('.ts-table') ||
        row.el.textContent?.trim() ||
        row.el.querySelector('img,math'))
        ? row.rect[side]
        : bounds[side === 'top' ? 'bottom' : 'top'];
    const box = questionBounds(
      bounds,
      scale,
      lines.slice(first, last + 1).map((row) => row.rect),
      gapEdge(previous, 'bottom'),
      gapEdge(next, 'top'),
    );
    if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
    return {
      id,
      page,
      continued,
      first,
      number: numbers.get(id)!,
      tight: box.tight,
      style: {
        left: box.left - origin.left,
        top: box.top - origin.top,
        width: box.width,
        height: box.height,
        fontSize: Math.min(13, Math.max(9, 12.5 * scale)),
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
}: {
  instance: SuperDocInstance;
  canvas: RefObject<HTMLDivElement | null>;
  rows: WordQuestion[];
  selected?: string;
  choose: (id: string) => void;
}) {
  const [frames, setFrames] = useState<ReturnType<typeof measure>>([]);
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    let request = 0;
    function schedule() {
      if (request) return;
      request = requestAnimationFrame(() => {
        request = 0;
        const next = measure(root!);
        setFrames((old) => (dequal(old, next) ? old : next));
      });
    }
    const observer = new MutationObserver(schedule);
    observer.observe(root.querySelector('.superdoc-wrapper') ?? root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'data-block-id', 'data-question-stem', 'data-page-index'],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    const stop = instance.activeEditor?.pageMetrics?.subscribe(schedule);
    root.addEventListener('scroll', schedule, true);
    schedule();
    return () => {
      observer.disconnect();
      resize.disconnect();
      stop?.();
      root.removeEventListener('scroll', schedule, true);
      cancelAnimationFrame(request);
    };
  }, [canvas, instance]);
  if (!canvas.current) return null;
  const byId = new Map(rows.map((q) => [q.stem, q]));
  return createPortal(
    <div className="wq-layer">
      {frames.map(({ id, page, first, number, continued, style, tight }) => {
        const row = byId.get(id);
        if (!row) return null;
        const Icon = isFill(row) ? (row.kind === 'table' ? Table2 : TextCursorInput) : ListChecks;
        const label = questionType(row);
        const caption =
          (isFill(row)
            ? row.fields.length + (row.kind === 'table' ? ' 格' : ' 空')
            : row.options.length + ' 项') +
          ' · ' +
          row.points +
          ' 分';
        const title = '第 ' + number + ' 题 · ' + label + (continued ? '（续）' : '');
        return (
          <div
            key={id + '-' + page + '-' + first}
            className="wq-frame"
            data-active={selected === id || undefined}
            data-tight={tight || undefined}
            style={style}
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
              <Icon aria-hidden="true" />
              <b>第 {number} 题</b>
              <span>{continued ? '续' : label}</span>
            </button>
            <span className="wq-value">{caption}</span>
          </div>
        );
      })}
    </div>,
    canvas.current,
  );
}
