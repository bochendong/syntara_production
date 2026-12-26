import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CircleArrowLeft,
  CircleArrowRight,
  Columns2,
  FileText,
  FolderOpen,
  History,
  PencilLine,
} from 'lucide-react';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import '../word-editor.css';
import './practice-ribbon.css';

type Props = {
  position: number;
  total: number;
  passed: number;
  title?: string;
  locked: boolean;
  back: () => void;
  move: (delta: -1 | 1) => void;
  answerTools: ReactNode;
  submit: ReactNode;
  agent: ReactNode;
  points: ReactNode;
  classroom: ReactNode;
  download: ReactNode;
  history: boolean;
  toggleHistory: () => void;
  language?: ProblemContentLanguage;
  changeLanguage: (language: ProblemContentLanguage) => void;
  languageBusy: boolean;
  paper: boolean;
  setPaper: (paper: boolean) => void;
  renderSheet: (done: () => void) => ReactNode;
};

export function PracticeRibbon({
  position,
  total,
  passed,
  title,
  locked,
  back,
  move,
  answerTools,
  submit,
  agent,
  points,
  classroom,
  download,
  history,
  toggleHistory,
  language,
  changeLanguage,
  languageBusy,
  paper,
  setPaper,
  renderSheet,
}: Props) {
  const [selected, select] = useState('开始');
  const [collapsed, collapse] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const [home, setHome] = useState<HTMLButtonElement | null>(null);
  const tabs = [
    '开始',
    ...(download ? ['文件'] : []),
    '答题卡',
    ...(language || download ? ['视图'] : []),
    ...(classroom ? ['课堂'] : []),
  ];
  const active = tabs.includes(selected) ? selected : '开始';
  useLayoutEffect(() => {
    if (active !== '答题卡' || collapsed) return;
    sheet.current?.querySelector('[aria-current="true"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [position, active, collapsed]);

  const navigation = (
    <div className="wr-commands">
      <button type="button" disabled={locked || position <= 1} onClick={() => move(-1)}>
        <CircleArrowLeft />
        上一题
      </button>
      <button type="button" disabled={locked || position >= total} onClick={() => move(1)}>
        <CircleArrowRight />
        下一题
      </button>
    </div>
  );
  const bank = (
    <button type="button" disabled={locked} onClick={back} aria-label="返回题库">
      <FolderOpen />
      返回题库
    </button>
  );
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
  return (
    <header className="word-ribbon practice-ribbon" data-collapsed={collapsed || undefined}>
      <div className="wr-header">
        <div className="wr-tabs" role="group" aria-label="做题功能区">
          {tabs.map((name) => (
            <button
              key={name}
              ref={name === '开始' ? setHome : undefined}
              type="button"
              aria-pressed={active === name}
              onClick={() => {
                select(name);
                collapse(false);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="word-actions">
          <small className="pr-title" title={title}>
            {title}
          </small>
          <small className="pr-position" aria-label={'第 ' + position + ' 题，共 ' + total + ' 题'}>
            {position} / {total}
          </small>
          {points}
          {submit}
          <button
            type="button"
            aria-label={collapsed ? '展开功能区' : '收起功能区'}
            aria-expanded={!collapsed}
            onClick={() => collapse(!collapsed)}
          >
            {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        </div>
      </div>
      <div className="wr-strip" data-tab={active === '开始' ? '作答' : active}>
        {active === '开始' && (
          <>
            <div className="wr-commands">{bank}</div>
            {navigation}
            <div className="wr-commands" role="group" aria-label="题目操作">
              {answerTools}
              <button type="button" onClick={toggleHistory} disabled={locked}>
                {history ? <PencilLine /> : <History />}
                {history ? '返回作答' : '记录'}
              </button>
            </div>
            {agent && <div className="wr-commands">{agent}</div>}
            {languages}
          </>
        )}
        {active === '文件' && (
          <div className="wr-commands">
            {bank}
            {download}
          </div>
        )}
        {active === '答题卡' && (
          <>
            {navigation}
            <div className="pr-sheet" ref={sheet}>
              {renderSheet(() => {
                select('开始');
                home?.focus({ preventScroll: true });
              })}
            </div>
            <small className="pr-passed">
              {passed} / {total} 通过
            </small>
          </>
        )}
        {active === '视图' && (
          <>
            {download && (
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
            )}
            {languages}
          </>
        )}
        {active === '课堂' && classroom}
      </div>
    </header>
  );
}
