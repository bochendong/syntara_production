import { ChevronLeft, ChevronRight, Eraser } from 'lucide-react';
import WordRibbonStrip from './WordRibbonStrip';
import type { ReactNode } from 'react';

export default function WordBlankTools({
  index = -1,
  count,
  focus,
  clear,
  grid = false,
  standalone,
  disabled,
  children,
}: {
  index?: number;
  count?: number;
  focus: (step: -1 | 1) => void;
  clear?: () => void;
  grid?: boolean;
  standalone?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  // Before the first focus, “next” takes the user to the first field.
  const navigate = grid || count === undefined || count > 1;
  const tools = (
    <div
      className={grid ? 'wr-commands wr-grid-nav' : 'wr-commands'}
      role="group"
      aria-label={grid ? '作答格导航' : '填空操作'}
    >
      {children}
      {navigate && (
        <>
          <button
            type="button"
            aria-label="上一空"
            title="上一空 (Shift+Tab)"
            disabled={disabled || index <= 0}
            onClick={() => focus(-1)}
          >
            <ChevronLeft />
            {!grid && '上一空'}
          </button>
          {grid && (
            <span aria-live="polite">
              {index < 0 ? '–' : index + 1} / {count}
            </span>
          )}
          <button
            type="button"
            aria-label="下一空"
            title="下一空 (Tab)"
            disabled={disabled || (count !== undefined && index + 1 >= count)}
            onClick={() => focus(1)}
          >
            <ChevronRight />
            {!grid && '下一空'}
          </button>
        </>
      )}
      {clear && (
        <button type="button" disabled={disabled || index < 0} onClick={clear}>
          <Eraser />
          清空此处
        </button>
      )}
    </div>
  );
  return standalone ? <WordRibbonStrip tab="填空">{tools}</WordRibbonStrip> : tools;
}
