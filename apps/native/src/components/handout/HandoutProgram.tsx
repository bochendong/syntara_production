import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  extractSlotValues,
  type CodeSlotTemplate,
} from '../../../../../lib/problem-bank/code-slots';
import { visibleCodeTests } from '../../../../../lib/problem-bank/visible-code-tests';
import type { NotebookCodeFile } from '../../../../../lib/problem-bank/schema';
import { runPythonDebug } from '../../data/python-debug-runner';
import { CodeBlock } from '../../../../../lib/code';
import { CodeSlots } from '../../../../../lib/code/slots';
import { NativeCodePlayground } from '../problem-bank/native-code-playground';
import { PythonRunOutput, type PythonDebugResult } from '../problem-bank/PythonRunOutput';
import {
  WordCodeAnswer,
  WordCodeTools,
  type WordCodeActions,
} from '../problem-bank/WordCodeAnswer';
import '../course-pages/practice-workspace.css';

// Long debug output can paginate separately. Tests stay in the same
// grid as the editor, just like the question bank.
function useToolPanel(editor: RefObject<HTMLDivElement | null>, open: boolean, covered = false) {
  const [mount] = useState(() => {
    const unit = document.createElement('div');
    unit.className = 'hl-unit hl-code-panel';
    unit.dataset.unit = '';
    unit.dataset.panel = 'review';
    return unit;
  });
  useLayoutEffect(() => {
    const response = editor.current?.closest('.hl-response');
    if (!open || !response) return;
    response.append(mount);
    return () => mount.remove();
  }, [open, editor, mount]);
  // Preserve the footprint of an open debug console without exposing
  // the draft's controls while the reference or a saved attempt is shown.
  useLayoutEffect(() => {
    mount.toggleAttribute('inert', covered);
  }, [covered, mount]);
  return mount;
}

const idle: PythonDebugResult = { phase: 'idle', output: '', error: '' };

// A debug worker can produce up to 64 KiB. Keep the paper height bounded
// even for one very long output line, without a nested scrolling console.
function DebugOutput({ result, stale }: { result: PythonDebugResult; stale: boolean }) {
  const [page, setPage] = useState(0);
  const pages = useMemo(() => {
    const parts = (result.output + result.error).match(/[^\n]{1,44}\n?|\n/gu) ?? [];
    const pages = [];
    let offset = 0;
    for (let i = 0; i < parts.length; i += 15) {
      const text = parts.slice(i, i + 15).join('');
      const split = Math.max(0, result.output.length - offset);
      pages.push({ output: text.slice(0, split), error: text.slice(split) });
      offset += text.length;
    }
    return pages;
  }, [result.output, result.error]);
  const current = Math.max(0, Math.min(page, pages.length - 1));
  return (
    <div className="pp-debug-result">
      <h3>输出</h3>
      {pages.length > 1 && (
        <div className="hl-records">
          <button
            type="button"
            aria-label="上一页输出"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={14} />
          </button>
          {current + 1} / {pages.length}
          <button
            type="button"
            aria-label="下一页输出"
            disabled={current === pages.length - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
      <PythonRunOutput result={{ ...result, ...pages[current] }} stale={stale} />
    </div>
  );
}

export function HandoutProgram({
  draftPanel,
  tools,
  value,
  write,
  previewCode,
  covered,
  setup,
  template,
  content,
}: {
  draftPanel?: Pick<WordCodeActions, 'panel' | 'onPanelChange'>;
  tools?: HTMLElement;
  value: string;
  write: (code: string) => void;
  previewCode?: string;
  covered?: boolean;
  setup?: string;
  template: CodeSlotTemplate | null;
  content: Record<string, unknown>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [previewPanel, setPreviewPanel] = useState<WordCodeActions['panel']>('code');
  const panel = draftPanel?.panel ?? previewPanel;
  const panelHost = useToolPanel(box, !previewCode && panel === 'debug', covered);
  const [input, setInput] = useState('');
  const [runId, setRunId] = useState(0);
  const [ran, setRan] = useState('');
  const [result, setResult] = useState(idle);
  const cancel = useRef<(() => void) | null>(null);
  const tests = useMemo(() => visibleCodeTests(content), [content]);
  const files = Array.isArray(content.files) ? (content.files as NotebookCodeFile[]) : [];
  const runnable = [setup, previewCode ?? value].filter(Boolean).join('\n\n');
  const program = input.trim() ? runnable + '\n\n' + input : runnable;
  const running = result.phase === 'loading' || result.phase === 'running';
  const slots =
    template && extractSlotValues(template.template, template.slots, value) ? template : null;

  useEffect(() => () => cancel.current?.(), []);

  function run() {
    if (cancel.current) {
      cancel.current();
      return;
    }
    setRunId((id) => id + 1);
    setRan(program);
    setResult({ ...idle, phase: 'loading' });
    try {
      cancel.current = runPythonDebug(
        program,
        (event) => {
          if (event.type === 'ready') {
            setResult({ ...idle, phase: 'running' });
          } else if (event.type === 'output') {
            setResult((prev) => ({ ...prev, output: prev.output + event.text }));
          } else {
            cancel.current = null;
            const error =
              event.type === 'done'
                ? (event.error ?? '')
                : event.type === 'timeout'
                  ? event.message
                  : event.type === 'output-limit'
                    ? '输出超过 64 KB，已停止。'
                    : '';
            setResult((prev) => ({
              ...prev,
              error,
              phase: event.type === 'stopped' ? 'stopped' : error ? 'error' : 'success',
            }));
          }
        },
        { files },
      );
    } catch (error) {
      setResult({ ...idle, phase: 'error', error: String(error) });
    }
  }

  const actions: WordCodeActions = {
    language: 'python',
    panel,
    onPanelChange: draftPanel?.onPanelChange ?? setPreviewPanel,
    testsTab: !!draftPanel,
    running,
    disabled: false,
    runDebug: run,
  };
  const editor = (
    <WordCodeAnswer
      {...actions}
      debugHost={previewCode ? undefined : panelHost}
      editor={
        slots ? (
          <CodeSlots
            template={slots}
            locale="zh-CN"
            value={value}
            previewCode={previewCode}
            onChange={write}
          />
        ) : (
          <CodeBlock
            plain
            indentGuides
            locale="zh-CN"
            language="python"
            value={value}
            previewCode={previewCode}
            onChange={write}
          />
        )
      }
      debug={
        <div className="pp-debug-console">
          <label className="pp-debug-input">
            <span>调试代码</span>
            <textarea
              rows={2}
              value={input}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              placeholder={
                tests.length && !tests[0].assessExamples
                  ? 'print(' + tests[0].expression + ')'
                  : 'print(...)'
              }
              onChange={(event) => setInput(event.currentTarget.value)}
            />
          </label>
          <DebugOutput
            key={runId}
            result={result}
            stale={result.phase !== 'idle' && program !== ran}
          />
        </div>
      }
      tests={<NativeCodePlayground code={runnable} files={files} language="python" tests={tests} />}
    />
  );
  return (
    <div className={previewCode ? 'word-response-body hl-program' : 'hl-program'} ref={box}>
      {tools && createPortal(<WordCodeTools {...actions} />, tools)}
      {editor}
    </div>
  );
}
