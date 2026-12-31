import { useEffect, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { formatPartLabel } from '../../data/multipart-problem';
import type { WordAnswerSize } from '../../../../../lib/word-answer-size';
import { InkRegion } from '../InkRegion';
import type { ReaderTarget } from '../ReaderRibbon';
import WordBlankTools from '../WordBlankTools';
import { GradingStatus } from '../problem-bank/GradingStatus';
import { WordInlineBlanks } from '../problem-bank/WordInlineBlanks';
import { AnswerHeading } from './AnswerHeading';
import { MemoryAnswer } from './MemoryAnswer';
import { ReaderBlanks } from './ReaderBlanks';
import WrittenAnswer from './WrittenAnswer';

function BlankTools({ entry }: { entry: HTMLDivElement | null }) {
  const [current, set] = useState<HTMLElement>();
  useEffect(() => {
    if (!entry) return;
    function sync() {
      const active = document.activeElement;
      if (active instanceof HTMLElement && entry?.contains(active)) set(active);
    }
    sync();
    entry.addEventListener('focusin', sync);
    return () => entry.removeEventListener('focusin', sync);
  }, [entry]);
  const fields = Array.from(
    entry?.querySelectorAll<HTMLElement>(
      '.hl-draft :is(textarea:enabled,input:enabled,select:enabled,[data-blank-id]:not(:disabled))',
    ) ?? [],
  );
  const index = current ? fields.indexOf(current) : -1;
  return (
    <WordBlankTools
      standalone
      index={index}
      count={fields.length}
      focus={(step) => fields[index + step]?.focus()}
    />
  );
}

// A Word table is painted in stages. Keep all views mounted for measurement,
// then reveal the frame and feedback together, once per question.
function useOpeningGrid(entry: HTMLElement | null, grid: boolean) {
  const [opening, setOpening] = useState(grid);
  useEffect(() => {
    if (!grid || !entry || !opening) return;
    let frame = 0;
    let previous = '';
    const finish = () => setOpening(false);
    const check = () => {
      frame = 0;
      if (entry.querySelector('[role="alert"]')) return finish();
      const views = entry.querySelectorAll('.hl-draft, .word-review-table');
      const heights = Array.from(views, (view) => {
        const table = view.querySelector<HTMLElement>('.hl-word[data-grid]');
        return (
          table?.querySelector('.ts-tchrome-cell') &&
          table.style.getPropertyValue('--written-height')
        );
      });
      if (heights.some((value) => !value)) {
        previous = '';
        return;
      }
      const size = heights.join(',') + ':' + entry.offsetHeight;
      if (size === previous) return finish();
      previous = size;
      schedule();
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(check);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(entry, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    schedule();
    // Never block a question indefinitely on an unavailable editor or a
    // virtualized long table. Offscreen questions can wait for their own turn.
    let timeout = 0;
    const visible = new IntersectionObserver((entries) => {
      if (!entries.some((item) => item.isIntersecting)) return;
      visible.disconnect();
      timeout = window.setTimeout(finish, 4000);
    });
    visible.observe(entry);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer.disconnect();
      visible.disconnect();
    };
  }, [entry, grid, opening]);
  return opening;
}

export type InlineDraft = Pick<
  ComponentProps<typeof WordInlineBlanks>,
  'content' | 'values' | 'onChange'
>;

type Props = {
  number?: number | string;
  part?: string;
  kind: string;
  answerSize?: WordAnswerSize;
  pageBreak?: boolean;
  bank?: boolean;
  starterLines?: number;
  choiceOptions?: unknown;
  language?: 'zh-CN' | 'en-US';
  heading: Omit<ComponentProps<typeof AnswerHeading>, 'part' | 'progress'>;
  grading?: boolean;
  error?: ReactNode;
  box: Ref<HTMLDivElement>;
  activation?: Pick<ComponentProps<'div'>, 'onPointerDownCapture' | 'onFocusCapture'>;
  legacyAnchor?: string;
  tools?: ReaderTarget;
  written?: Pick<
    ComponentProps<typeof WrittenAnswer>,
    'answer' | 'grid' | 'session' | 'write' | 'onPending' | 'ref'
  >;
  memory?: Omit<ComponentProps<typeof MemoryAnswer>, 'targetTools' | 'busy'>;
  inlineBlanks?: InlineDraft;
  codeTools?: ReactNode;
  revision?: number;
  instruction?: ReactNode;
  prompt?: ReactNode;
  attachment?: ReactNode;
  children?: ReactNode;
  reviews: ReactNode;
};

// Keep the editor mounted while viewing answers and attempts. The three
// views share a grid cell so pagination always measures the tallest one.
export function AnswerFrame({
  number,
  part,
  kind,
  answerSize,
  pageBreak,
  bank,
  starterLines,
  choiceOptions,
  language,
  heading,
  grading,
  error,
  box,
  activation,
  legacyAnchor,
  tools,
  written,
  memory,
  inlineBlanks,
  codeTools,
  revision,
  instruction,
  prompt,
  attachment,
  children,
  reviews,
}: Props) {
  const { show, busy, canSubmit, verdict, submitted } = heading;
  const [entry, bindEntry] = useState<HTMLDivElement | null>(null);
  const grid = written?.grid;
  const opening = useOpeningGrid(entry, !!grid);
  const program = kind === 'code';
  const shortOptions =
    kind === 'choice' &&
    Array.isArray(choiceOptions) &&
    choiceOptions.length >= 6 &&
    choiceOptions.every((option) => typeof option?.label === 'string' && option.label.length <= 12);
  const panel = memory ? 'memory' : written && !grid ? 'written' : program ? 'program' : 'control';
  const tab = show
    ? undefined
    : memory
      ? '内存图'
      : grid
        ? '表格填空'
        : written
          ? '简答'
          : program && (codeTools || heading.tests)
            ? '代码'
            : inlineBlanks || kind === 'table' || kind === 'blanks'
              ? '填空'
              : undefined;
  const active = tools?.tab === tab && !show ? tools : undefined;
  useEffect(() => {
    if (show) tools?.onReview();
  }, [show, tools]);

  const content = (
    <div
      className="hl-entry"
      ref={bindEntry}
      data-answer-tab={tab}
      data-short-options={shortOptions || undefined}
      inert={busy && !bank}
    >
      {active && tab === '代码' && codeTools && createPortal(codeTools, active.host)}
      {active &&
        !inlineBlanks &&
        tab === '填空' &&
        createPortal(<BlankTools entry={entry} />, active.host)}
      <div className="hl-draft" inert={show}>
        {written ? (
          <WrittenAnswer key={revision} {...written} tools={active} />
        ) : memory ? (
          <MemoryAnswer key={revision} {...memory} targetTools={active} busy={busy} />
        ) : inlineBlanks ? (
          <ReaderBlanks tools={busy ? undefined : active}>
            <div className="word-response-body">
              <WordInlineBlanks {...inlineBlanks} multiline locale={language ?? 'zh-CN'} />
            </div>
          </ReaderBlanks>
        ) : (
          <div className="word-response-body">{children}</div>
        )}
        {attachment}
      </div>
      {reviews}
    </div>
  );
  return (
    <section
      className="hl-response"
      aria-label={
        (number != null ? '第 ' + number + ' 题' : '') +
        (part ? formatPartLabel(part) : '') +
        '作答'
      }
      onKeyDown={(event) => {
        if (
          !event.defaultPrevented &&
          event.key === 'Escape' &&
          show &&
          !submitted &&
          !(event.target as Element).closest('dialog')
        ) {
          event.stopPropagation();
          heading.returnToAnswer();
        }
      }}
    >
      <div
        className="hl-unit"
        aria-busy={grid ? opening : undefined}
        data-unit=""
        data-kind={kind}
        data-answer-size={answerSize}
        data-fill-page-end={bank ? '' : undefined}
        data-bank-program={(bank && program) || undefined}
        data-memory={!!memory || undefined}
        data-review={show || undefined}
        data-empty={(!show && !canSubmit) || undefined}
        data-panel={panel}
        data-starter-lines={starterLines}
        data-page={pageBreak || undefined}
      >
        {instruction}
        {opening && (
          <span className="sr-only bank-grid-opening" role="status">
            {language === 'en-US' ? 'Opening table…' : '正在打开表格…'}
          </span>
        )}
        {grid && (
          <div className="bank-grid-skeleton" aria-hidden="true">
            {grid.content.rows.slice(0, 5).map((row) => (
              <span key={row.id} />
            ))}
          </div>
        )}
        <div
          className="hl-box"
          ref={box}
          inert={opening}
          data-grading={grading || undefined}
          data-verdict={verdict}
          {...activation}
        >
          <AnswerHeading {...heading} part={!!part} progress={grading && <GradingStatus />} />
          {error && <div role="alert">{error}</div>}
          {prompt}
          {legacyAnchor ? (
            <InkRegion anchor={legacyAnchor} legacy oldAnswer>
              {content}
            </InkRegion>
          ) : (
            content
          )}
        </div>
      </div>
    </section>
  );
}
