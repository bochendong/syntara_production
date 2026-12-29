import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  FileText,
  FolderOpen,
  History,
  Keyboard,
} from 'lucide-react';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import { RibbonExtension, type ExtraRibbonTab } from '../word-editor/ribbon-extension';
import '../word-editor.css';
import './practice-ribbon.css';

type Props = {
  position: number;
  total: number;
  passed: number;
  title?: string;
  handout?: boolean;
  locked: boolean;
  back: () => void;
  move: (delta: -1 | 1) => void;
  answerTools: ReactNode;
  submit: ReactNode;
  photo?: ReactNode;
  responseTools?: ReactNode;
  questionTools?: ReactNode;
  inlineBlanks?: boolean;
  handwriting?: { headerId: string; exit: () => void };
  agent: ReactNode;
  points: ReactNode;
  classroom: ReactNode;
  download: ReactNode;
  history: boolean;
  reviewTools?: ReactNode;
  toggleHistory: () => void;
  language?: ProblemContentLanguage;
  changeLanguage: (language: ProblemContentLanguage) => void;
  languageBusy: boolean;
  paper: boolean;
  children?: ReactNode;
  setPaper: (paper: boolean) => void;
  renderSheet: (done: () => void) => ReactNode;
};

export function PracticeHeader({
  destination,
  back,
  locked,
  tabs,
  active,
  collapsed,
  home,
  select,
  wordHost,
  position,
  total,
  title,
  status,
  children,
}: Pick<Props, 'locked' | 'position' | 'total' | 'title' | 'children'> & {
  destination: string;
  back?: () => void;
  tabs: string[];
  active: string;
  collapsed: boolean;
  home?: (node: HTMLButtonElement | null) => void;
  select: (name: string) => void;
  wordHost?: (node: HTMLDivElement | null) => void;
  status?: ReactNode;
}) {
  return (
    <div className="wr-header">
      <div className="pr-start">
        {back && (
          <button
            type="button"
            className="pr-bank"
            disabled={locked}
            onClick={back}
            aria-label={'返回' + destination}
            title={'返回' + destination}
          >
            <FolderOpen size={17} aria-hidden="true" />
            <span>{destination}</span>
          </button>
        )}
        {wordHost ? (
          <div className="pr-word-host" ref={wordHost} />
        ) : (
          <div className="wr-tabs" role="group" aria-label="做题功能区">
            {tabs.map((name) => (
              <button
                key={name}
                ref={name === '试题' ? home : undefined}
                type="button"
                aria-pressed={active === name}
                aria-expanded={active === name && !collapsed}
                onClick={() => select(name)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      <span className="pr-position" role="status" aria-atomic="true">
        {status ?? (
          <>
            {' '}
            <span aria-hidden="true">
              {position} / {total}
            </span>
            <span className="sr-only">
              第 {position} 题，共 {total} 题
            </span>
          </>
        )}{' '}
      </span>
      <div className="word-actions">
        {title && (
          <small className="pr-title" title={title}>
            {title}
          </small>
        )}
        {children}
      </div>
    </div>
  );
}

export function PracticeNavigation({
  locked,
  position,
  total,
  move,
  children,
}: Pick<Props, 'locked' | 'position' | 'total' | 'move'> & { children?: ReactNode }) {
  return (
    <nav className="wr-commands pr-navigation" aria-label="题目导航">
      <button
        type="button"
        aria-label="上一题"
        title="上一题"
        disabled={locked || position <= 1}
        onClick={() => move(-1)}
      >
        <ChevronLeft aria-hidden="true" />
        上一题
      </button>
      {children}
      <button
        type="button"
        aria-label="下一题"
        title="下一题"
        disabled={locked || position >= total}
        onClick={() => move(1)}
      >
        <ChevronRight aria-hidden="true" />
        下一题
      </button>
    </nav>
  );
}

export const practiceFold = (expanded: boolean, toggle: () => void) => (
  <button
    type="button"
    className="pr-fold"
    aria-label={!expanded ? '展开功能区' : '收起功能区'}
    aria-expanded={expanded}
    onClick={toggle}
  >
    {!expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
  </button>
);

export function PracticeRibbon({
  position,
  total,
  passed,
  title,
  handout,
  locked,
  back,
  move,
  answerTools,
  submit,
  photo,
  responseTools,
  questionTools,
  inlineBlanks,
  handwriting,
  agent,
  points,
  classroom,
  download,
  history,
  reviewTools,
  toggleHistory,
  language,
  changeLanguage,
  languageBusy,
  paper,
  children,
  setPaper,
  renderSheet,
}: Props) {
  const [selected, select] = useState(handwriting ? '手写' : '试题');
  const header = useRef<HTMLElement>(null);
  const [collapsed, collapse] = useState(false);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const word = !!children;
  const destination = handout ? '讲义' : '题库';
  const ink = !!handwriting && !word;
  useLayoutEffect(() => {
    if (!ink) return;
    const root = header.current?.closest('.native-problem-practice');
    if (!root) return;
    function followInk(event: Event) {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('.ink-panel')) select('手写');
      else if (event.target.closest('.pp-statement-handwriting, .ut-paper-heading')) select('试题');
    }
    root.addEventListener('pointerdown', followInk, true);
    root.addEventListener('focusin', followInk, true);
    return () => {
      root.removeEventListener('pointerdown', followInk, true);
      root.removeEventListener('focusin', followInk, true);
    };
  }, [ink]);
  const [home, setHome] = useState<HTMLButtonElement | null>(null);
  const tabs = [
    '试题',
    ...(ink ? ['手写'] : []),
    ...(download ? ['文件'] : []),
    '答题卡',
    ...(classroom ? ['课堂'] : []),
  ];
  const active = tabs.includes(selected) ? selected : '试题';
  const extra: ExtraRibbonTab[] = ['试题', '答题卡'];
  if (classroom) extra.push('课堂');

  const languages = language && (
    <div className="wr-commands pr-languages" role="group" aria-label="题目语言">
      {(['zh-CN', 'en-US'] as const).map((value) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-pressed={value === language}
          disabled={languageBusy}
          onClick={() => changeLanguage(value)}
        >
          {value === 'zh-CN' ? '中文' : 'English'}
        </button>
      ))}
    </div>
  );
  const layout = !handout && (
    <div className="wr-commands" role="group" aria-label="题目布局">
      <button type="button" aria-pressed={paper} onClick={() => setPaper(true)}>
        <FileText />
        试卷
      </button>
      <button type="button" aria-pressed={!paper} onClick={() => setPaper(false)}>
        <Columns2 />
        分栏
      </button>
    </div>
  );
  const question = (pageTools?: ReactNode) => (
    <>
      <div className="pr-question-commands">
        <div className="wr-commands" role="group" aria-label="题目操作">
          {answerTools}
          <button
            type="button"
            className="pp-history-button"
            aria-pressed={history}
            title={history ? '收起作答记录' : '查看作答记录'}
            onClick={toggleHistory}
            disabled={locked}
          >
            <History />
            记录
          </button>
          {submit}
        </div>
        <PracticeNavigation {...{ locked, position, total, move }} />
        {pageTools}
        {questionTools && <div className="wr-commands">{questionTools}</div>}
        {languages}
        {!word && layout}
      </div>
      {agent && <div className="wr-commands">{agent}</div>}
    </>
  );
  function tools(tab: string, done: () => void, pageTools?: ReactNode) {
    switch (tab) {
      case '试题':
        return reviewTools ? (
          <>
            {reviewTools}
            {pageTools}
          </>
        ) : (
          question(pageTools)
        );
      case '文件':
        return <div className="wr-commands">{download}</div>;
      case '答题卡':
        return (
          <PracticeSheet
            position={position}
            total={total}
            passed={passed}
            renderSheet={renderSheet}
            done={done}
          />
        );
      case '课堂':
        return classroom;
    }
  }
  return (
    <>
      <header
        ref={header}
        className="word-ribbon practice-ribbon"
        data-word={word || undefined}
        data-collapsed={(!word && collapsed) || undefined}
      >
        <PracticeHeader
          destination={destination}
          back={back}
          locked={locked}
          tabs={tabs}
          active={active}
          collapsed={collapsed}
          home={setHome}
          select={(name) => {
            select(name);
            collapse(false);
          }}
          wordHost={word ? setHost : undefined}
          position={position}
          total={total}
          title={title}
        >
          {points}
          {photo}
          {!word && practiceFold(!collapsed, () => collapse(!collapsed))}
        </PracticeHeader>
        {((!word && !collapsed) || handwriting) && (
          <div
            className="wr-strip"
            data-tab={active}
            role="group"
            aria-label={active + '工具'}
            style={word ? { display: 'none' } : undefined}
          >
            {/* Keep the handwritten page selector mounted as its editor owns the portal. */}
            {handwriting && (
              <div className="pr-ink" hidden={active !== '手写'}>
                <div className="wr-commands">
                  <button
                    type="button"
                    onClick={handwriting.exit}
                    disabled={locked}
                    title="保留手写草稿，返回键盘作答"
                  >
                    <Keyboard />
                    退出手写
                  </button>
                </div>
                <div id={handwriting.headerId} className="pp-handwriting-page-slot" />
              </div>
            )}
            {!word &&
              !collapsed &&
              tools(active, () => {
                select('试题');
                home?.focus({ preventScroll: true });
              })}
          </div>
        )}
      </header>
      {word && (
        <RibbonExtension.Provider
          value={{
            headerHost: host,
            tabs: reviewTools ? ['试题'] : extra,
            tools,
            file: !reviewTools && download,
            layout: !reviewTools && layout,
            fold: practiceFold,
            inlineBlanks,
            responseHome: responseTools && (
              <div className="wr-commands" role="group" aria-label="作答操作">
                {responseTools}
              </div>
            ),
          }}
        >
          {children}
        </RibbonExtension.Provider>
      )}
    </>
  );
}

export function PracticeSheet({
  position,
  total,
  passed,
  renderSheet,
  done,
}: Pick<Props, 'position' | 'total' | 'passed' | 'renderSheet'> & { done: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    sheet.current?.querySelector('[aria-current="true"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [position]);
  return (
    <>
      <div className="pr-sheet" ref={sheet}>
        {renderSheet(done)}
      </div>
      <small className="pr-passed">
        {passed} / {total} 通过
      </small>
    </>
  );
}
