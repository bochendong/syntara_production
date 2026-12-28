import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowLeft, BookOpenText, FileCheck2 } from 'lucide-react';
import { visibleExamPart } from './use-exam-word';

type Props = {
  sheet: RefObject<HTMLElement | null>;
  exit: () => void;
  code?: boolean;
  parts?: ReadonlyArray<{ label: string; type: string }>;
};

// The active editor can be several pages away from the part the learner
// has scrolled to. Find the visible part on each click, without activating it.
export function jumpToWordSolution(sheet: HTMLElement | null, section: 'answer' | 'explanation') {
  if (!sheet) return;
  const label = visibleExamPart(sheet);
  const page = label
    ? sheet.querySelector<HTMLElement>('[data-part="' + CSS.escape(label) + '"]')
    : sheet;
  const target =
    section === 'explanation'
      ? page?.querySelector<HTMLElement>('.exam-explanation')
      : (page?.querySelector<HTMLElement>('.word-solution-cell') ??
        page?.querySelector<HTMLElement>('.word-response-layer'));
  if (!target) return;
  // Keep a short page dominant in the viewport so the next jump stays on this part.
  const flow = label && sheet.querySelector('.exam-word-flow');
  const anchor = flow && page && page.offsetHeight <= flow.clientHeight ? page : target;
  anchor.scrollIntoView({ block: 'start', inline: 'nearest' });
}

export function WordSolutionTools({ sheet, exit, code, parts }: Props) {
  const back = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState<string>();
  useLayoutEffect(() => {
    if (!parts?.some((part) => part.type === 'code')) return;
    const root = sheet.current;
    const flow = root?.querySelector('.exam-word-flow');
    const update = () => setVisible(visibleExamPart(root));
    update();
    flow?.addEventListener('scroll', update, { passive: true });
    return () => flow?.removeEventListener('scroll', update);
  }, [parts, sheet]);
  const showExplanation = !code && parts?.find((part) => part.label === visible)?.type !== 'code';
  useLayoutEffect(() => {
    back.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      className="wa-picker wa-reference"
      role="group"
      aria-label={showExplanation ? '答案与解析' : '答案'}
    >
      <button
        type="button"
        ref={back}
        className="wa-exit"
        title="退出答案，返回当前作答 (Esc)"
        onClick={exit}
      >
        <ArrowLeft size={22} />
        退出答案
      </button>
      <div className="wa-jump">
        <button
          type="button"
          title="定位本问的参考答案"
          onClick={() => jumpToWordSolution(sheet.current, 'answer')}
        >
          <FileCheck2 size={22} />
          参考答案
        </button>
        {showExplanation && (
          <button
            type="button"
            title="定位本问的解析"
            onClick={() => jumpToWordSolution(sheet.current, 'explanation')}
          >
            <BookOpenText size={22} />
            解析
          </button>
        )}
      </div>
    </div>
  );
}
