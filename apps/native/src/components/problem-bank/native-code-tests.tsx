import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Play, X } from 'lucide-react';
import type { NotebookCodeFile } from '../../../../../lib/problem-bank/schema';
import { runPythonRowsInBrowser } from '../../../../../lib/client/browser-python';
import {
  findServerTestCase,
  publicSuiteRows,
  visibleCodeTests,
} from '../../../../../lib/problem-bank/visible-code-tests';
import { CodeBlock, Console, InlineCode } from '../../../../../lib/code';
import './native-code-tests.css';
import { allPublicTestsPassed } from '../../data/public-test-gate';

type TestCase = ReturnType<typeof visibleCodeTests>[number];
type CaseResult = { passed: boolean; actual: string; code: string };
export type ServerCodeTestRun = (
  code: string,
  caseIds?: string[],
) => Promise<{
  cases: Array<{ id: string; passed: boolean; detail?: string }>;
  feedback?: string;
  total?: number;
} | null>;

export function NativeCodeTests({
  code,
  tests: examples,
  runAllTarget,
  files,
  onRunTests,
  label = '公开测试',
  language,
  assumedHelpersHint = true,
  keyboardInput,
  onPublicTestResult,
  onTestRun,
}: {
  code: string;
  tests: TestCase[];
  /** Undefined keeps the inline action. Null waits for the parent toolbar to mount. */
  runAllTarget?: HTMLElement | null;
  files: NotebookCodeFile[];
  onRunTests?: ServerCodeTestRun;
  label?: '公开测试' | '隐藏测试';
  language?: string;
  /** 服务器跑测试的代码小问才提示「假定辅助函数正确」；Racket 整题也走服务器，不提示 */
  assumedHelpersHint?: boolean;
  keyboardInput?: string;
  onPublicTestResult?: (code: string, passed: boolean) => void;
  /** 测试真的跑完了一次（不含运行环境出错）：用来记录「连续跑不过」 */
  onTestRun?: (code: string, passed: boolean, target: 'public' | 'secret') => void;
}) {
  const [results, setResults] = useState<Record<string, CaseResult>>({});
  const [running, setRunning] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [suite, setSuite] = useState<TestCase[] | null>(null);
  const tests = suite ?? examples;
  const assessExamples = examples[0]?.assessExamples;
  const unmatchedExamples =
    suite && !assessExamples
      ? examples.filter(
          (example) =>
            !suite.some(
              (row) => row.expression === example.expression && row.expected === example.expected,
            ),
        )
      : [];
  async function run(cases: TestCase[]) {
    setRunning(cases.map((test) => test.id));
    setError('');
    const submittedCode = code;
    onPublicTestResult?.(submittedCode, false);
    const report = (updates: Record<string, CaseResult>, checked: TestCase[]) => {
      const next = { ...results, ...updates };
      setResults(next);
      onPublicTestResult?.(submittedCode, allPublicTestsPassed(checked, next, submittedCode));
    };
    const finished = (updates: Record<string, CaseResult>, checked = tests) => {
      report(updates, checked);
      onTestRun?.(
        submittedCode,
        Object.values(updates).every((item) => item.passed),
        label === '隐藏测试' ? 'secret' : 'public',
      );
    };
    try {
      if (onRunTests) {
        const result = await onRunTests(
          submittedCode,
          cases.map((test) => test.id),
        );
        if (!result) throw new Error(`${label}暂时无法运行，请重试。`);
        let checked = tests;
        let selected = cases;
        if (label === '公开测试' && result.total !== undefined) {
          if (!result.total || result.cases.length !== result.total)
            throw new Error(result.feedback || '未收到完整的公开测试结果。');
          checked = publicSuiteRows(result.cases, examples);
          // When the runner checks more than the example calls, show the actual suite it ran.
          if (checked !== examples) {
            setSuite(checked);
            selected = checked;
          }
        }
        const updates: Record<string, CaseResult> = {};
        for (const test of selected) {
          const item = findServerTestCase(result.cases, checked, checked.indexOf(test));
          if (!item) {
            throw new Error(
              (!result.cases.length && result.feedback) || `无法匹配这项${label}的运行结果。`,
            );
          }
          updates[test.id] = {
            passed: item.passed,
            actual: item.detail ?? '',
            code: submittedCode,
          };
        }
        finished(updates, checked);
        return;
      }
      const rows = await runPythonRowsInBrowser({
        setup: submittedCode,
        files: files.filter((file) => file.role !== 'expected_output'),
        rows: cases.map((test) => ({
          id: test.id,
          stdin: test.stdin ?? keyboardInput,
          code: `import json as _syntara_test_json\n_syntara_test_actual = (${test.expression})\n${test.stdin === undefined && keyboardInput === undefined ? '' : 'print()\n'}print(_syntara_test_json.dumps({"passed": _syntara_test_actual == (${test.expected}), "actual": repr(_syntara_test_actual)}))`,
        })),
      });
      const updates: Record<string, CaseResult> = {};
      for (const row of rows) {
        if (row.errorType) {
          updates[row.id] = { passed: false, actual: row.errorType, code: submittedCode };
        } else {
          const value: unknown = JSON.parse(row.stdout.trim().split('\n').at(-1) ?? '');
          if (
            !value ||
            typeof value !== 'object' ||
            !('passed' in value) ||
            !('actual' in value) ||
            typeof value.passed !== 'boolean' ||
            typeof value.actual !== 'string'
          ) {
            throw new Error('无法读取测试结果，请重新运行。');
          }
          updates[row.id] = { passed: value.passed, actual: value.actual, code: submittedCode };
        }
      }
      finished(updates);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setResults((previous) => {
        const next = { ...previous };
        for (const test of cases) delete next[test.id];
        return next;
      });
      onPublicTestResult?.(submittedCode, false);
      setError(message);
    } finally {
      setRunning([]);
    }
  }
  if (!tests.length) return null;
  const runAllButton = (
    <button
      type="button"
      className={runAllTarget ? 'pp-run-button' : undefined}
      onClick={() => void run(tests)}
      disabled={running.length > 0}
      aria-label={label === '隐藏测试' ? '运行全部隐藏测试' : '运行全部'}
    >
      {running.length ? <Loader2 size={13} className="animate-spin" /> : <Play size={12} />}
      运行全部
    </button>
  );
  return (
    <section className="native-code-tests" aria-label={`${label}用例`}>
      {onRunTests && assumedHelpersHint && label === '公开测试' ? (
        <p className="native-code-test-hint">本问按题意假定辅助函数正确，可以独立测试。</p>
      ) : null}
      <header>
        <span>
          {label} <small>{tests.length}</small>
        </span>
        {runAllTarget === undefined ? runAllButton : null}
      </header>
      {runAllTarget ? createPortal(runAllButton, runAllTarget) : null}
      {unmatchedExamples.length > 0 && (
        <details className="mb-3 text-sm">
          <summary>题目示例</summary>
          {unmatchedExamples.map((example) => (
            <div key={example.id} className="py-1">
              <InlineCode code={example.expression} language={language} /> →{' '}
              <InlineCode code={example.expected} language={language} />
            </div>
          ))}
        </details>
      )}
      <div className="native-code-test-list">
        {tests.map((test, index) => {
          const result = results[test.id];
          const stale = result && result.code !== code;
          return (
            <article
              key={test.id}
              className="native-code-test-case"
              data-testid="native-code-test-case"
            >
              <div className="native-code-test-call">
                <span className="native-code-test-number">{index + 1}</span>
                {assessExamples ? (
                  <span style={{ flex: 1, fontSize: 14 }}>测试 {index + 1}</span>
                ) : test.expression === 'course_check()' && test.description ? (
                  <span style={{ flex: 1, fontSize: 14 }}>{test.description}</span>
                ) : (
                  <CodeBlock code={test.expression} language={language} />
                )}
                <button
                  type="button"
                  aria-label={
                    label === '公开测试' ? `运行测试 ${index + 1}` : `运行隐藏测试 ${index + 1}`
                  }
                  disabled={running.length > 0}
                  onClick={() => void run([test])}
                >
                  {running.includes(test.id) ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Play size={12} />
                  )}
                </button>
              </div>
              {!assessExamples && (test.stdin ?? keyboardInput) !== undefined ? (
                <div className="native-code-test-values">
                  <span>键盘输入</span>
                  <Console>{test.stdin ?? keyboardInput}</Console>
                </div>
              ) : null}
              <div className="native-code-test-values">
                <span>
                  {assessExamples || test.expression === 'course_check()' ? (
                    test.coursePoints ? (
                      (result && !stale ? (result.passed ? test.coursePoints : 0) : '–') +
                      ' / ' +
                      test.coursePoints
                    ) : (
                      '课程检查'
                    )
                  ) : (
                    <>
                      预期 <InlineCode code={test.expected} language={language} />
                    </>
                  )}
                </span>
                {result ? (
                  <span data-status={stale ? 'stale' : result.passed ? 'passed' : 'failed'}>
                    {stale ? (
                      '待重跑'
                    ) : result.passed ? (
                      <Check size={12} aria-label="通过" />
                    ) : (
                      <X size={12} aria-label="未通过" />
                    )}
                    {!assessExamples && result.actual ? (
                      <>
                        {result.passed ? '实际' : '失败原因'}{' '}
                        <InlineCode code={result.actual} language="text" />
                      </>
                    ) : result.passed ? (
                      '通过'
                    ) : (
                      '未通过'
                    )}
                  </span>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
