import { ChevronDown, ChevronLeft, ChevronRight, Maximize, PenLine } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { practiceFold, BankQuestionControls } from './problem-bank/PracticeRibbon';
import WordFormattingTools from './WordFormattingTools';
import ExamPageTools, { type MultiplePages } from './word-editor/ExamPageTools';
import type { PageState } from './handout/ReadingPaper';
import type { LocalProblem } from '../domain/models';
import './course-pages/problem-bank-sheet.css';
import { PythonTools } from './WordPython';
import { createPortal } from 'react-dom';
import WordRibbonHeader, { WordRibbonFrame } from './WordRibbonHeader';
import ReaderSearch from './ReaderSearch';
import WordRibbonStrip from './WordRibbonStrip';
import type { Notebook } from './useWordPython';
import type { Pen } from '../data/paper-ink';
import './reader-ribbon.css';
import WordStatusBar, {
  type HandoutLocation,
  WordModeStatus,
  WordSyncStatus,
} from './WordStatusBar';

export type ReaderHeader = {
  workspaceHost?: HTMLElement | null;
  active: boolean;
  syncLabel?: string;
  inkStatus?: string;
  actions?: ReactNode;
  modeSwitch?: ReactNode;
  location?: HandoutLocation;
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

  notebook?: Notebook;
  navigation?: BankNavigation;
  paperGallery?: ReactNode;
  writing: boolean;
  pen: (mode?: Pen) => void;
  inkReady: boolean;
  handwrite?: boolean;
  inkPalette?: ReactNode;
};

const readerLevels = [0.5, 0.65, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const bankLevels = [0.25, 0.3, 0.4, ...readerLevels];

function ZoomMenu({
  zoom,
  setZoom,
  multiple,
}: Pick<Props, 'zoom' | 'setZoom'> & { multiple?: MultiplePages }) {
  const levels = multiple ? bankLevels : readerLevels;
  return (
    <select
      aria-label={multiple ? '试题缩放' : '讲义缩放'}
      value={zoom}
      onChange={(e) => setZoom(+e.target.value)}
    >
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
      <button
        type="button"
        aria-label="上一页"
        title="上一页"
        disabled={!previous}
        onClick={() => go(previous)}
      >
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
      <button
        type="button"
        aria-label="下一页"
        title="下一页"
        disabled={!next}
        onClick={() => go(next)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}

export type BankNavigation = {
  path: string;
  index: number;
  part?: string;
  total: number;
  passed: number;
  disabled: boolean;
  move: (delta: -1 | 1) => void;
  renderSheet: () => ReactNode;
  tools?: ReactNode;
};

// Only explicit interaction changes the selected question or its tools.
// Scrolling through a lesson must not detach the active answer editor.
function useExercise(
  scroll: Props['scroll'],
  problems: Props['problems'],
  finishRef?: ReaderTarget['finishWord'],
) {
  const count = problems?.length ?? 0;
  const [current, setCurrent] = useState<{ index: number; part?: string; tab: string }>(() => ({
    index: 0,
    tab: '试题',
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
          setCurrent((old) => (old.tab === '试题' ? old : { ...old, tab: '试题' }));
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

  const selectTab = useCallback((tab: string) => setCurrent((old) => ({ ...old, tab })), []);
  return { ...current, selectTab, finishWord };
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
    notebook,
    navigation,
    writing,
    pen,
    inkReady,
    inkPalette,
    onNavigate,
  } = props;
  const {
    index,
    part,
    tab: selected,
    selectTab,
    finishWord,
  } = useExercise(scroll, problems, props.finishRef);
  const contextual = notebook?.active
    ? '示例代码'
    : !writing && selected !== '试题'
      ? selected
      : undefined;
  const home = navigation ? '试题' : '开始';
  const tabs = [home, ...(inkReady ? ['绘图'] : []), ...(contextual ? [contextual] : [])];
  const active = writing
    ? '绘图'
    : notebook?.active
      ? '示例代码'
      : tabs.includes(selected)
        ? selected
        : home;
  const collapsed = focus && !writing && !notebook?.active;

  const wordTab = active === '简答' || active === '表格填空';
  const answerStrip = wordTab || active === '填空';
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
    if (writing && name === '绘图') return;
    if (finishWord.current && !(await finishWord.current())) return;
    setFocus(false);
    notebook?.activate(name === '示例代码');
    pen(name === '绘图' ? 'pen' : undefined);
    if (name !== '绘图' && name !== '示例代码') selectTab(name === home ? '试题' : name);
  }
  const showQuestions = active === '试题' && !!navigation && !!problems?.length;
  const spread = zoom === -2 || (page.columns ?? 1) > 1;
  const multiple = navigation && { active: spread, disabled: !spread && page.count < 2 };
  const display = (
    <ExamPageTools
      canvas={scroll}
      editor={null}
      percent={Math.round((zoom > 0 ? zoom : page.scale) * 100)}
      reader={{ zoom, setZoom, multiple }}
    />
  );
  const actions = header && <div className="rr-document-actions">{header.actions}</div>;
  const ribbon = (
    <WordRibbonFrame className="practice-ribbon reader-ribbon" collapsed={collapsed}>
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
        {header?.modeSwitch}
        {collapsed && practiceFold(false, () => setFocus(false))}
        {(notebook || navigation) && <ReaderSearch canvas={scroll} />}
      </WordRibbonHeader>
      {(notebook || navigation) &&
        !collapsed &&
        !writing &&
        (answerStrip ? (
          <div ref={host} className="rr-word-strip" />
        ) : (
          <WordRibbonStrip tab={active}>
            {active === '开始' ? (
              <WordFormattingTools />
            ) : notebook?.active ? (
              <PythonTools book={notebook} />
            ) : (
              <>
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
                      active === '内存图' ? 'wr-commands rr-palette' : 'wr-commands rr-context'
                    }
                    role="group"
                    aria-label="作答工具"
                  />
                )}
                {display}
                {!navigation && (
                  <div className="wr-commands rr-focus">
                    <button aria-label="专注阅读" title="收起工具栏" onClick={() => setFocus(true)}>
                      <Maximize />
                      专注
                    </button>
                  </div>
                )}
                {showQuestions && props.paperGallery}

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
        ))}
    </WordRibbonFrame>
  );
  return (
    <>
      {ribbon}
      {writing && inkPalette}
      {(notebook || navigation) && (
        <WordStatusBar
          percent={Math.round((zoom > 0 ? zoom : page.scale) * 100)}
          setPercent={(percent) => setZoom(percent / 100)}
          menu={<ZoomMenu {...{ zoom, setZoom, multiple }} />}
        >
          {navigation ? (
            <WordModeStatus mode="做题模式" location={navigation.path} />
          ) : (
            <WordModeStatus mode="预览模式" location={header?.location} />
          )}
          <PagePicker {...{ page, scroll, onNavigate }} />
          <WordSyncStatus label={header?.syncLabel} detail={header?.inkStatus} />
        </WordStatusBar>
      )}
    </>
  );
}
