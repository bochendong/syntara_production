import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudCheck,
  LayoutGrid,
  Maximize,
  MessageSquareQuote,
  Minus,
  PenLine,
  Plus,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Popover } from 'radix-ui';
import {
  practiceFold,
  PracticeNavigation,
  BankQuestionControls,
  questionLabel,
} from './problem-bank/PracticeRibbon';
import { SheetCell, progressStatus } from './problem-bank/answer-sheet';
import ExamPageTools, { type MultiplePages } from './word-editor/ExamPageTools';
import type { PageState } from './handout/ReadingPaper';
import type { LocalProblem } from '../domain/models';
import type { HandoutPractice } from '../data/handout-exam';
import './course-pages/problem-bank-sheet.css';
import { PythonTools } from './WordPython';
import { createPortal } from 'react-dom';
import WordRibbonHeader from './WordRibbonHeader';
import ReaderSearch from './ReaderSearch';
import WordRibbonStrip from './WordRibbonStrip';
import type { Notebook } from './useWordPython';
import type { Pen } from '../data/paper-ink';
import './reader-ribbon.css';

export type ReaderHeader = {
  workspaceHost?: HTMLElement | null;
  active: boolean;
  syncLabel?: string;
  actions?: ReactNode;
};

export type ReaderTarget = {
  index: number;
  part?: string;
  host: HTMLElement;
  wordTabs?: HTMLDivElement | null;
  finishWord?: RefObject<(() => Promise<boolean>) | null>;
  onReview: () => void;
  tab: string;
};

type Props = {
  focus: boolean;
  setFocus: (focus: boolean) => void;
  onNavigate: (requested?: number) => void;
  finishRef?: ReaderTarget['finishWord'];
  setTarget: (target?: ReaderTarget) => void;
  header?: ReaderHeader;
  page: PageState;
  zoom: number;
  setZoom: (value: number) => void;
  scroll: RefObject<HTMLDivElement | null>;
  problems?: LocalProblem[];
  practice?: HandoutPractice;
  excerpt: string;
  quote: (text: string) => void;
  notebook?: Notebook;
  navigation?: BankNavigation;
  paperGallery?: ReactNode;
  writing: boolean;
  pen: (mode?: Pen) => void;
  inkReady: boolean;
  handwrite?: boolean;
  tools?: ReactNode;
};

const readerLevels = [0.5, 0.65, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const bankLevels = [0.25, 0.3, 0.4, ...readerLevels];

function Zoom({
  zoom,
  setZoom,
  page,
  multiple,
}: Pick<Props, 'zoom' | 'setZoom' | 'page'> & { multiple?: MultiplePages }) {
  const levels = multiple ? bankLevels : readerLevels;
  const ratio = zoom > 0 ? zoom : page.scale;
  const prev = levels.filter((v) => v < ratio - 0.001).at(-1);
  const next = levels.find((v) => v > ratio + 0.001);
  return (
    <div className="rr-stepper">
      <button aria-label="缩小" title="缩小" disabled={!prev} onClick={() => prev && setZoom(prev)}>
        <Minus />
      </button>
      <label>
        {Math.round(ratio * 100)}% <ChevronDown />
        <select aria-label="讲义缩放" value={zoom} onChange={(e) => setZoom(+e.target.value)}>
          <option value={0}>适合页宽</option>
          <option value={-1}>整页</option>
          {multiple && (
            <option value={-2} disabled={multiple.disabled}>
              多页
            </option>
          )}
          {zoom > 0 && !levels.includes(zoom) && (
            <option value={zoom}>{Math.round(zoom * 100)}%</option>
          )}
          {levels.map((v) => (
            <option key={v} value={v}>
              {Math.round(v * 100)}%
            </option>
          ))}
        </select>
      </label>
      <button aria-label="放大" title="放大" disabled={!next} onClick={() => next && setZoom(next)}>
        <Plus />
      </button>
    </div>
  );
}

function PagePicker({
  page: { index, count, columns = 1, rows },
  scroll,
  onNavigate,
}: Pick<Props, 'page' | 'scroll' | 'onNavigate'>) {
  // Continuation sheets can occupy a row on their own in a two-column view.
  const sheetRows = rows ?? Array.from({ length: count }, (_, i) => Math.floor(i / columns));
  const row = sheetRows[index - 1];
  const first = sheetRows.indexOf(row) + 1;
  const last = sheetRows.lastIndexOf(row) + 1;
  const previous = sheetRows.indexOf(row - 1) + 1;
  const next = sheetRows.indexOf(row + 1) + 1;
  function go(n: number) {
    const pane = scroll.current;
    const sheet = pane?.querySelectorAll('.word-ink-sheet')[n - 1];
    if (pane && sheet) {
      pane.scrollBy(0, sheet.getBoundingClientRect().top - pane.getBoundingClientRect().top - 22);
      // The browser may deliver the scroll event after the next zoom command.
      onNavigate(n);
    }
  }
  return (
    <div className="rr-stepper">
      <button aria-label="上一页" title="上一页" disabled={!previous} onClick={() => go(previous)}>
        <ChevronLeft />
      </button>
      <label>
        {first === last ? index : first + '–' + last} / {count} 页 <ChevronDown />
        <select aria-label="跳转页码" value={index} onChange={(e) => go(+e.target.value)}>
          {sheetRows.map((_, i) => (
            <option key={i} value={i + 1}>
              第 {i + 1} 页
            </option>
          ))}
        </select>
      </label>
      <button aria-label="下一页" title="下一页" disabled={!next} onClick={() => go(next)}>
        <ChevronRight />
      </button>
    </div>
  );
}

export type BankNavigation = {
  index: number;
  part?: string;
  total: number;
  passed: number;
  disabled: boolean;
  move: (delta: -1 | 1) => void;
  renderSheet: () => ReactNode;
  tools?: ReactNode;
};

function QuestionPicker({
  problems,
  index,
  part,
  practice,
  jump,
}: {
  problems: LocalProblem[];
  index: number;
  part?: string;
  practice?: HandoutPractice;
  jump: (n: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const count = problems.length;
  const label = questionLabel(index, count, part);
  // Read the latest results on open, including submissions made without changing tabs.
  const sheet = open
    ? problems.map((problem) => {
        try {
          return progressStatus(
            practice?.store.attempts(problem.id).find((a) => a.kind === 'submit')?.status,
          );
        } catch {
          return null;
        }
      })
    : [];
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        ref={setTrigger}
        className="rr-number"
        aria-label={'答题卡，' + label}
        title="答题卡"
      >
        <LayoutGrid />
        <span>
          {index + 1}
          {part && '(' + part + ')'} / {count}
          <ChevronDown />
        </span>
      </Popover.Trigger>
      <Popover.Portal container={trigger?.closest('dialog')}>
        <Popover.Content
          className="rr-sheet"
          sideOffset={8}
          collisionPadding={10}
          aria-label="答题卡"
          onOpenAutoFocus={(event) => {
            const selected = (event.target as HTMLElement).querySelector<HTMLElement>(
              '[aria-current="true"]',
            );
            if (selected) {
              event.preventDefault();
              selected.focus();
            }
          }}
        >
          <header>
            答题卡
            <small>
              {sheet.filter((s) => s === 'passed').length} / {count} 通过
            </small>
          </header>
          <div className="rr-sheet-grid">
            {sheet.map((status, i) => (
              <SheetCell
                key={i}
                size="sm"
                number={i + 1}
                status={status}
                current={index === i}
                onClick={() => {
                  setOpen(false);
                  jump(i);
                }}
              />
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// Only explicit interaction changes the selected question or its tools.
// Scrolling through a lesson must not detach the active answer editor.
function useExercise(
  scroll: Props['scroll'],
  problems: Props['problems'],
  onNavigate: Props['onNavigate'],
  finishRef?: ReaderTarget['finishWord'],
) {
  const count = problems?.length ?? 0;
  const [current, setCurrent] = useState<{ index: number; part?: string; tab: string }>(() => ({
    index: 0,
    tab: count ? '试题' : '视图',
  }));
  const localFinish = useRef<(() => Promise<boolean>) | null>(null);
  const finishWord = finishRef ?? localFinish;
  useEffect(() => {
    const pane = scroll.current;
    if (!pane || !count) return;
    async function choose(event: Event) {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        target.closest('.wl-scroll dialog, .we-surface, .ink-panel, .word-ink-sheet, .wp-cell')
      )
        return;
      if (target.closest('.hl-tools')) {
        if (event.type === 'pointerdown' && pane?.querySelector('.rr-blanks .we-surface'))
          void finishWord.current?.();
        return;
      }
      // Word owns clicks within the formula surface. Commit before another
      // question can detach its ribbon and unmount the live math field.
      if (finishWord.current && !target.closest('.hl-word:has(.we-surface)')) {
        if (event.type !== 'pointerdown' && event.type !== 'focusin') return;
        if (!(await finishWord.current()) || events.signal.aborted) return;
      }
      const unit = target.closest<HTMLElement>('[data-response], [data-question]');
      if (!unit) {
        if (event.type === 'pointerdown' && (target.closest('.wl-pages') || target === pane))
          setCurrent((old) =>
            old.tab === '视图' || old.tab === '试题' ? old : { ...old, tab: '试题' },
          );
        return;
      }
      const index =
        unit.dataset.response !== undefined
          ? Number(unit.dataset.response)
          : parseInt(unit.dataset.question ?? '', 10) - 1;
      if (index < 0 || index >= count || !Number.isInteger(index)) return;
      const part = unit.dataset.part;
      // The actual answer field owns its contextual tab. A visible prompt,
      // page change or non-editable solution never selects the answer.
      const entry = target.closest<HTMLElement>('.hl-entry[data-answer-tab]:not([inert])');
      const tab = entry?.dataset.answerTab ?? (target.closest('.hl-code-panel') ? '代码' : '试题');
      setCurrent((old) =>
        old.index === index && old.part === part && old.tab === tab ? old : { index, part, tab },
      );
    }
    const events = new AbortController();
    // Capture before a draggable canvas item takes pointer capture.
    for (const type of ['focusin', 'pointerdown', 'click', 'input'])
      pane.addEventListener(type, choose, { capture: true, signal: events.signal });
    return () => events.abort();
  }, [scroll, count, finishWord]);

  function jump(n: number) {
    const pane = scroll.current;
    if (!pane) return;
    const response = pane.querySelector<HTMLElement>('[data-response="' + n + '"]');
    const prompt = pane.querySelector<HTMLElement>('[data-exercise="' + n + '"]') ?? response;
    if (!prompt) return;
    const unit = prompt.matches('[data-unit]')
      ? prompt
      : prompt.querySelector<HTMLElement>('[data-unit]');
    const sheet = pane.querySelector(
      '.word-ink-sheet[data-source="' +
        unit?.dataset.inkPage +
        '"]:not([data-note],[data-continuation])',
    );
    const start = prompt.getBoundingClientRect().top;
    const top = sheet?.getBoundingClientRect().top ?? start;
    const target = start - top > pane.clientHeight * 0.58 ? start - 36 : top - 22;
    // At fit-width the question often fits even when the running header
    // and footer don't. Keep the last editable field on screen with the stem.
    const end = response?.getBoundingClientRect().bottom;
    const fitQuestion =
      response?.querySelector('[data-panel="memory"]') &&
      end &&
      end - start + 36 <= pane.clientHeight;
    const position = fitQuestion ? Math.max(target, end - pane.clientHeight + 18) : target;
    pane.scrollBy(0, position - pane.getBoundingClientRect().top);
    onNavigate();
    setCurrent({ index: n, tab: '试题' });
  }

  const selectTab = useCallback((tab: string) => setCurrent((old) => ({ ...old, tab })), []);
  return { ...current, jump, selectTab, finishWord };
}

export default function ReaderRibbon(props: Props) {
  const {
    focus,
    setFocus,
    setTarget,
    header,
    page,
    zoom,
    setZoom,
    scroll,
    problems,
    practice,
    excerpt,
    quote,
    notebook,
    navigation,
    writing,
    pen,
    inkReady,
    tools,
    onNavigate,
  } = props;
  const count = problems?.length ?? 0;
  const {
    index,
    part,
    tab: selected,
    jump,
    selectTab,
    finishWord,
  } = useExercise(scroll, problems, onNavigate, props.finishRef);
  const contextual = notebook?.active
    ? '示例代码'
    : !writing && selected !== '试题' && selected !== '视图'
      ? selected
      : undefined;
  const tabs = [
    ...(count ? ['试题'] : []),
    ...(inkReady ? ['绘图'] : []),
    ...(!navigation ? ['视图'] : []),
    ...(contextual ? [contextual] : []),
  ];
  const active = writing
    ? '绘图'
    : notebook?.active
      ? '示例代码'
      : tabs.includes(selected)
        ? selected
        : count
          ? '试题'
          : '视图';
  const collapsed = focus && !writing && !notebook?.active;
  const bankDrawing = writing && !!navigation;
  const wordTab = active === '简答' || active === '表格填空';
  const wordTabs = useRef<HTMLDivElement>(null);
  const host = useCallback(
    (el: HTMLDivElement | null) => {
      setTarget(
        el
          ? {
              index,
              part,
              tab: active,
              host: el,
              wordTabs: wordTabs.current,
              finishWord,
              onReview: () => selectTab('试题'),
            }
          : undefined,
      );
    },
    [index, part, active, setTarget, selectTab, finishWord],
  );
  async function select(name: string) {
    if (bankDrawing && name === '绘图') return;
    if (finishWord.current && !(await finishWord.current())) return;
    setFocus(false);
    notebook?.activate(name === '示例代码');
    pen(name === '绘图' ? 'pen' : undefined);
    if (name !== '绘图' && name !== '示例代码') selectTab(name);
  }
  const showQuestions = active === '试题' && !!problems?.length;
  const spread = zoom === -2 || (page.columns ?? 1) > 1;
  const multiple = navigation && { active: spread, disabled: !spread && page.count < 2 };
  const display = (
    <ExamPageTools
      canvas={scroll}
      editor={null}
      percent={Math.round((zoom > 0 ? zoom : page.scale) * 100)}
      reader={{ zoom, setZoom, multiple, showFitWidth: !navigation }}
    />
  );
  const actions = header && (
    <div className="rr-document-actions">
      {header.syncLabel && (
        <span title={header.syncLabel} aria-label={header.syncLabel}>
          {header.syncLabel === '已同步' ? <CloudCheck /> : <Cloud />}
        </span>
      )}
      {header.actions}
    </div>
  );
  const ask = excerpt && (
    <div className="wr-commands">
      <button
        type="button"
        title="引用选文到课程聊天"
        aria-label="引用到聊天"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => quote(excerpt)}
      >
        <MessageSquareQuote />问 AI
      </button>
    </div>
  );
  return (
    <header
      className="word-ribbon practice-ribbon reader-ribbon"
      data-collapsed={collapsed || undefined}
    >
      <WordRibbonHeader
        tabs={
          notebook || navigation
            ? tabs.filter((name) => !wordTab || name !== active || collapsed)
            : []
        }
        extraTabs={wordTab && !collapsed && <div className="rr-word-tabs" ref={wordTabs} />}
        contextual={contextual}
        active={active}
        select={select}
        expanded={!collapsed}
      >
        {header?.workspaceHost
          ? header.active && createPortal(actions, header.workspaceHost)
          : actions}
        {collapsed && practiceFold(false, () => setFocus(false))}
        {(notebook || navigation) && <ReaderSearch canvas={scroll} />}
      </WordRibbonHeader>
      {(notebook || navigation) && !collapsed && !bankDrawing && (
        <WordRibbonStrip tab={active}>
          {writing ? (
            tools
          ) : notebook?.active ? (
            <PythonTools book={notebook} />
          ) : (
            <>
              {!navigation && showQuestions && (
                <PracticeNavigation
                  position={index + 1}
                  total={count}
                  locked={false}
                  move={(delta) => jump(index + delta)}
                >
                  <QuestionPicker {...{ problems, part, practice, jump, index }} />
                </PracticeNavigation>
              )}
              {showQuestions && navigation && props.handwrite && (
                <div className="wr-commands">
                  <button
                    type="button"
                    onClick={() => void select('绘图')}
                    disabled={navigation.disabled || !inkReady}
                    title="在试卷上手写作答"
                  >
                    <PenLine />
                    手写
                  </button>
                </div>
              )}
              {showQuestions && navigation?.tools}
              {contextual && (
                <div
                  ref={host}
                  className={
                    active === '内存图'
                      ? 'wr-commands rr-palette'
                      : wordTab || active === '填空'
                        ? 'rr-word-strip'
                        : 'wr-commands rr-context'
                  }
                  role="group"
                  aria-label="作答工具"
                />
              )}
              {!wordTab && active !== '填空' && (
                <>
                  {display}
                  <div className="wr-commands rr-display" role="group" aria-label="缩放和显示设置">
                    <Zoom {...{ page, zoom, setZoom, multiple }} />
                    <PagePicker {...{ page, scroll, onNavigate }} />
                  </div>
                </>
              )}
              {active === '视图' && (
                <div className="wr-commands rr-scale">
                  <button title="实际大小" aria-pressed={zoom === 1} onClick={() => setZoom(1)}>
                    <strong>100%</strong>实际大小
                  </button>
                  <input
                    type="range"
                    aria-label="调整页面缩放"
                    min="25"
                    max="200"
                    step="5"
                    value={Math.round((zoom > 0 ? zoom : page.scale) * 100)}
                    onChange={(event) => setZoom(Number(event.target.value) / 100)}
                  />
                </div>
              )}
              {!navigation && !wordTab && active !== '填空' && (
                <div className="wr-commands rr-focus">
                  <button aria-label="专注阅读" title="收起工具栏" onClick={() => setFocus(true)}>
                    <Maximize />
                    专注
                  </button>
                </div>
              )}
              {showQuestions && props.paperGallery}
              {ask}
              {navigation && showQuestions && (
                <BankQuestionControls
                  position={navigation.index + 1}
                  total={navigation.total}
                  passed={navigation.passed}
                  part={navigation.part}
                  locked={navigation.disabled}
                  move={navigation.move}
                  renderSheet={navigation.renderSheet}
                />
              )}
            </>
          )}
        </WordRibbonStrip>
      )}
    </header>
  );
}
