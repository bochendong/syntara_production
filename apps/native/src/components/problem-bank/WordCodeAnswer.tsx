import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Code2, ListChecks, Loader2, Play, Square, Terminal } from 'lucide-react';
import { isRacketLanguage } from '../../../../../lib/problem-bank/racket-editor';
import { codeLanguageLabel } from '../../../../../lib/code';
import './word-code-answer.css';

type CodePanel = 'code' | 'debug' | 'tests';

export type WordCodeActions = {
  language: string;
  panel: CodePanel;
  onPanelChange: (panel: CodePanel) => void;
  runDebug: () => void;
  running: boolean;
  disabled: boolean;
};

// The same actions are available in Home or beside the program when the
// ribbon is folded or showing another tab. Opening Tests only changes views.
export function WordCodeTools({
  language,
  panel,
  onPanelChange,
  runDebug,
  running,
  disabled,
  inline,
}: WordCodeActions & { inline?: { debug: string; tests: string } }) {
  // Only the local Python runner supports cancellation.
  const waitingForServer = running && isRacketLanguage(language);
  const RunIcon = waitingForServer ? Loader2 : running ? Square : Play;
  const toggle = (name: 'debug' | 'tests', label: string, Icon: typeof Terminal) => {
    const open = panel === name;
    const PanelIcon = open && !inline ? Code2 : Icon;
    return (
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={inline?.[name]}
        title={open ? '返回代码' : '查看' + label}
        onClick={() => onPanelChange(open ? 'code' : name)}
      >
        <PanelIcon size={14} />
        {open && !inline ? '返回代码' : label}
      </button>
    );
  };
  return (
    <>
      {toggle('debug', '调试', Terminal)}
      {toggle('tests', '测试', ListChecks)}
      <button
        type="button"
        className={inline ? 'pp-run-button' : 'wr-code-run'}
        data-running={running || undefined}
        disabled={disabled || waitingForServer}
        onClick={() => {
          onPanelChange('debug');
          runDebug();
        }}
      >
        <RunIcon size={13} className={waitingForServer ? 'animate-spin' : undefined} />
        {waitingForServer ? '运行中' : running ? '停止' : '运行'}
      </button>
    </>
  );
}

export function WordCodeAnswer({
  editor,
  tests,
  debug,
  panelHost,
  ...actions
}: WordCodeActions & {
  editor: ReactNode;
  tests: ReactNode;
  debug: ReactNode;
  panelHost?: HTMLElement;
}) {
  const debugId = useId();
  const testsId = useId();
  const root = useRef<HTMLDivElement>(null);
  const { panel, language } = actions;
  useLayoutEffect(() => {
    if (panel === 'code') return;
    const frame = requestAnimationFrame(() => {
      if (panelHost) {
        panelHost.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
      root.current
        ?.querySelector('.word-code-controls')
        ?.scrollIntoView({ block: 'start', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [panel, panelHost]);
  // Keep custom test inputs and results mounted while editing. Handouts
  // can paginate these panels independently of the editor and action bar.
  const panels = (
    <>
      <div id={debugId} className="word-code-panel" hidden={panel !== 'debug'}>
        {debug}
      </div>
      <div id={testsId} className="word-code-panel" hidden={panel !== 'tests'}>
        {tests}
      </div>
    </>
  );
  return (
    <div ref={root} className="word-code-answer" contentEditable={false}>
      <div className="word-code-editor">{editor}</div>
      <div className="word-code-controls">
        <span>{codeLanguageLabel(language)}</span>
        <WordCodeTools {...actions} inline={{ debug: debugId, tests: testsId }} />
      </div>
      {panelHost ? createPortal(panels, panelHost) : panels}
    </div>
  );
}
