import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  MessageCircleQuestion,
  Pencil,
  Play,
  RotateCcw,
  Square,
  StepForward,
} from 'lucide-react';
import { runPythonDebug } from '../../data/python-debug-runner';
import { useChatInteraction } from './chat-interaction';
import { traceProgram, readReplay, type PythonReplay, type PythonStep } from './python-trace';
import './chat-python.css';

export type PythonControls = {
  code: string;
  line?: number;
  selectLine: (line: number) => void;
  tools: ReactNode;
  editor?: (wrap: boolean) => ReactNode;
  panel: ReactNode;
};

function stepText(step: PythonStep) {
  return (
    '第 ' +
    step.line +
    ' 行执行后：' +
    step.variables.map(([name, value]) => name + ' → ' + value).join('，')
  );
}

export function ChatPython({
  source,
  children,
}: {
  source: string;
  children: (controls: PythonControls) => ReactNode;
}) {
  const { report, ask } = useChatInteraction();
  const [code, setCode] = useState(source);
  const [editing, setEditing] = useState(false);
  const [stdin, setStdin] = useState('');
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<PythonReplay>();
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number>();
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(
    () => () => {
      const cancel = stop.current;
      stop.current = undefined;
      cancel?.();
    },
    [],
  );
  const frame = result?.steps[index];
  const line = selected ?? frame?.line;
  const needsInput = /\binput\s*\(/.test(code);
  const output =
    result && frame && index < result.steps.length - 1
      ? Array.from(result.output).slice(0, frame.printed).join('')
      : result?.output;
  const error = result && index >= result.steps.length - 1 ? result.error : undefined;
  const snapshot = 'Python 代码：\n' + code.slice(0, 1600);
  function selectLine(n: number) {
    setSelected(n);
    reportLine(n);
  }
  function reportLine(n: number) {
    report(
      [
        '第 ' + n + ' 行：' + code.split('\n')[n - 1]?.slice(0, 300),
        snapshot,
        error ? error.slice(0, 500) : output ? '输出：' + output.slice(0, 350) : '',
        frame && stepText(frame),
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  function clear() {
    setResult(undefined);
    setIndex(0);
    setSelected(undefined);
  }
  function go(i: number) {
    setIndex(i);
    setSelected(undefined);
    if (result) report(snapshot + '\n' + stepText(result.steps[i]));
  }
  function run(trace: boolean) {
    if (stop.current || !code.trim()) return;
    setEditing(false);
    clear();
    setBusy('正在加载 Python…');
    let text = '';
    function finish(value: PythonReplay) {
      setBusy('');
      setResult(value);
      if (value.error && !value.steps.length) {
        const line = Number(value.error.match(/(?:第 |File "<代码>", line )(\d+)/)?.[1]);
        if (line > 0 && line <= code.split('\n').length) setSelected(line);
      }
      report(
        snapshot +
          '\n' +
          (value.steps[0]
            ? stepText(value.steps[0])
            : value.error || '输出：' + value.output.slice(0, 800)),
      );
    }
    function fail(message: string) {
      finish({ output: trace ? '' : text, error: message, steps: [], truncated: false });
    }
    try {
      stop.current = runPythonDebug(
        trace ? traceProgram(code) : code,
        (event) => {
          if (!stop.current) return;
          if (event.type === 'ready') {
            setBusy('正在运行…');
            return;
          }
          if (event.type === 'output') {
            text += event.text;
            return;
          }
          stop.current = undefined;
          if (event.type === 'stopped') {
            setBusy('');
            return;
          }
          if (event.type === 'timeout') {
            fail(event.message);
            return;
          }
          if (event.type === 'output-limit') {
            fail('输出过长，运行已停止。');
            return;
          }
          if (event.error) {
            const pos = event.error.indexOf('File "<代码>"');
            fail(pos < 0 ? event.error : event.error.slice(pos));
            return;
          }
          if (!trace) {
            finish({ output: text, steps: [], truncated: false });
            return;
          }
          try {
            finish(readReplay(text));
          } catch {
            fail('无法解析执行记录，请尝试直接运行。');
          }
        },
        { stdin: needsInput ? stdin : '' },
      );
    } catch {
      stop.current = undefined;
      fail('当前环境无法启动 Python。');
    }
  }
  const tools = (
    <button
      type="button"
      className="cpy-edit"
      aria-label={editing ? '结束编辑' : '编辑 Python'}
      disabled={!!busy}
      onClick={() => {
        if (editing) report(snapshot);
        setEditing(!editing);
        setSelected(undefined);
      }}
    >
      {editing ? <Check size={15} /> : <Pencil size={14} />}
      <span>{editing ? '完成' : '编辑'}</span>
    </button>
  );
  const editor = editing
    ? (wrap: boolean) => (
        <textarea
          autoFocus
          className="cpy-editor"
          aria-label="编辑 Python 代码"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={Math.min(20, Math.max(4, code.split('\n').length))}
          value={code}
          wrap={wrap ? 'soft' : 'off'}
          onChange={(e) => {
            setCode(e.target.value);
            clear();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              run(false);
              return;
            }
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            const field = e.currentTarget;
            const current = code.slice(0, field.selectionStart).split('\n').pop() ?? '';
            const indent =
              (current.match(/^\s*/)?.[0] ?? '') + (current.trimEnd().endsWith(':') ? '    ' : '');
            if (!indent) return;
            e.preventDefault();
            field.setRangeText('\n' + indent, field.selectionStart, field.selectionEnd, 'end');
            setCode(field.value);
            clear();
          }}
        />
      )
    : undefined;
  const panel = (
    <div className="cpy-panel">
      {needsInput && (
        <textarea
          aria-label="标准输入"
          placeholder="标准输入，每行一个值"
          rows={2}
          value={stdin}
          disabled={!!busy}
          onChange={(e) => {
            setStdin(e.target.value);
            clear();
          }}
        />
      )}
      <div className="cpy-tools">
        {busy ? (
          <>
            <button type="button" onClick={() => stop.current?.()}>
              <Square size={13} />
              停止
            </button>
            <span role="status">{busy}</span>
          </>
        ) : (
          <>
            <button
              type="button"
              className="cpy-run"
              disabled={!code.trim()}
              onClick={() => run(false)}
            >
              <Play size={13} fill="currentColor" />
              运行
            </button>
            <button
              type="button"
              disabled={!code.trim()}
              onClick={() => run(true)}
              title="运行一次，逐行查看变量变化"
            >
              <StepForward size={15} />
              单步
            </button>
            {ask && line && !editing && (
              <button
                type="button"
                onClick={() => {
                  reportLine(line);
                  ask('请讲讲这段 Python 代码的第 ' + line + ' 行。');
                }}
              >
                <MessageCircleQuestion size={15} />
                问第 {line} 行
              </button>
            )}
            {(code !== source || result || stdin || selected) && (
              <button
                type="button"
                className="cpy-reset"
                aria-label="重置 Python"
                title="恢复原始代码"
                onClick={() => {
                  setEditing(false);
                  setCode(source);
                  setStdin('');
                  clear();
                  report('已恢复原始 Python 代码。');
                }}
              >
                <RotateCcw size={15} />
              </button>
            )}
          </>
        )}
      </div>
      {result && (
        <div className="cpy-result" aria-live="polite">
          {frame && (
            <>
              <div className="cpy-nav">
                <strong>第 {frame.line} 行执行后</strong>{' '}
                {frame.scope !== '<module>' && <code>{frame.scope}</code>}
                <button
                  type="button"
                  aria-label="上一步"
                  disabled={!index}
                  onClick={() => go(index - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {index + 1} / {result.steps.length}
                </span>
                <button
                  type="button"
                  aria-label="下一步"
                  disabled={index === result.steps.length - 1}
                  onClick={() => go(index + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={result.steps.length - 1}
                value={index}
                aria-label="Python 执行进度"
                onChange={(e) => go(e.currentTarget.valueAsNumber)}
              />
              <div className="cpy-vars">
                {frame.variables.map(([name, value], i) => (
                  <div key={i}>
                    <code>{name}</code>
                    <span>→</span>
                    <code>{value}</code>
                  </div>
                ))}
                {frame.variables.some(([name]) => name.includes(', ')) && (
                  <small>同一行的变量指向同一个对象。</small>
                )}
              </div>
            </>
          )}
          {result.truncated && (
            <small>仅记录了前 {result.steps.length} 步，末步展示最终输出。</small>
          )}
          {(output || (!frame && !error)) && (
            <>
              <strong>输出</strong>
              <pre>{output || '运行完成，没有打印内容。'}</pre>
            </>
          )}
          {error && <pre className="cpy-error">{error}</pre>}
        </div>
      )}
    </div>
  );
  return children({ code, tools, editor, panel, line, selectLine });
}
