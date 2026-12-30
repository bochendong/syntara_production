import { CodeSlotEditor } from './code-slot-editor';
import { CodePlayground } from './code-playground';
import {
  codeSlotTemplateFor,
  type NotebookProblemPublicCode,
  type NotebookProblemPublicContent,
} from '@/lib/problem-bank';
import { buildCodeTestFile } from '@/lib/problem-bank/code-test-files';
import { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Terminal, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CodeBlock, Console } from '../../lib/code';
import { ProblemRichText } from '@/components/problem-bank/problem-rich-text';
import type { CourseCodeRunResult } from '@/components/problem-bank/use-course-problem-bank-controller';
import type { BrowserScriptResult } from '@/lib/client/browser-python';

type CodeProblemPublicContent = Extract<NotebookProblemPublicContent, { type: 'code' }>;

type CodeProblemTestCase = CodeProblemPublicContent['publicTests'][number];

type CodeTestFile = {
  fileName: string;
  code: string;
};

export function buildCodeTestFiles(
  content: CodeProblemPublicContent,
  secretTests?: CodeProblemTestCase[],
  secretTestCode?: string,
) {
  return {
    publicFile: {
      fileName: 'public_tests.py',
      code:
        content.publicTestCode ??
        buildCodeTestFile(content.publicTests, 'public_tests.py', 'PublicTests'),
    },
    secretFile:
      secretTestCode !== undefined || secretTests?.length
        ? {
            fileName: 'secret_tests.py',
            code:
              secretTestCode ??
              buildCodeTestFile(secretTests ?? [], 'secret_tests.py', 'SecretTests'),
          }
        : undefined,
  };
}

export function CodeTestcasePanel({
  file,
  locale,
}: {
  file?: CodeTestFile;
  locale: 'zh-CN' | 'en-US';
}) {
  return (
    <div className="min-h-0 flex-1 overflow-hidden bg-white dark:bg-slate-950">
      {file ? (
        <CodeBlock code={file.code} lineNumbers className="h-full overflow-auto" />
      ) : (
        <div className="flex min-h-[220px] items-center justify-center px-4 text-center text-sm text-slate-400">
          {locale === 'zh-CN' ? '暂无测试用例。' : 'No test cases yet.'}
        </div>
      )}
    </div>
  );
}

const CODE_OPTION_LANGUAGE_ALIASES: Record<string, string> = {
  c: 'c',
  'c++': 'cpp',
  cpp: 'cpp',
  css: 'css',
  html: 'html',
  java: 'java',
  javascript: 'javascript',
  js: 'javascript',
  py: 'python',
  python: 'python',
  racket: 'racket',
  scheme: 'scheme',
  sql: 'sql',
  ts: 'typescript',
  typescript: 'typescript',
};

function looksLikeCodeLine(line: string): boolean {
  return /^(?:class|def|elif|else|for|from|if|import|return|while)\b|[=(){}\[\]:;]|^\s{2,}\S/.test(
    line,
  );
}

function parseCodeChoiceLabel(label: string): { code: string; language?: string } | null {
  const trimmed = label.trim();
  if (!trimmed) return null;

  const fenced = trimmed.match(/^```([A-Za-z0-9+#-]*)\s*\n([\s\S]*?)\n?```$/);
  if (fenced) {
    return {
      language: CODE_OPTION_LANGUAGE_ALIASES[fenced[1]?.toLowerCase() ?? ''] ?? fenced[1],
      code: fenced[2].trim(),
    };
  }

  const lines = trimmed.split(/\r?\n/).map((line) => line.replace(/\s+$/g, ''));
  const firstLine = lines[0]?.trim().replace(/:$/, '').toLowerCase() ?? '';
  const language = CODE_OPTION_LANGUAGE_ALIASES[firstLine];
  if (language && lines.length > 1) {
    const code = lines.slice(1).join('\n').trim();
    return code ? { language, code } : null;
  }

  if (lines.length > 1 && lines.some(looksLikeCodeLine)) {
    return { code: trimmed };
  }

  return null;
}

export function SolutionChoiceOptions({
  options,
  locale,
}: {
  options: Array<{ id: string; label: string }>;
  locale: 'zh-CN' | 'en-US';
}) {
  return (
    <div className="space-y-2">
      {options.map((option) => {
        const parsedCode = parseCodeChoiceLabel(option.label);

        return (
          <div
            key={option.id}
            className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-sm shadow-sm dark:border-emerald-500/30 dark:bg-emerald-500/10"
          >
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-100">
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-emerald-600 px-2 font-mono text-xs font-bold text-white shadow-sm shadow-emerald-950/10">
                {option.id}
              </span>
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="text-xs font-semibold">
                {locale === 'zh-CN' ? '正确选项' : 'Correct option'}
              </span>
            </div>
            {parsedCode ? (
              <div className="mt-3 space-y-2">
                {parsedCode.language ? (
                  <span className="inline-flex rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    {parsedCode.language}
                  </span>
                ) : null}
                <CodeBlock code={parsedCode.code} language={parsedCode.language} />
              </div>
            ) : (
              <ProblemRichText
                content={option.label}
                className="mt-3 text-slate-800 dark:text-slate-100 [&_.problem-rich-code-block]:my-0 [&_.problem-rich-code-block]:max-w-full"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CodeAnswerWorkspace({
  problemId,
  content,
  value,
  onChange,
  disabled,
  locale,
  onServerRun,
}: {
  problemId: string;
  content: NotebookProblemPublicCode;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  locale: 'zh-CN' | 'en-US';
  onServerRun?: (program: string) => Promise<BrowserScriptResult>;
}) {
  // 有空位（老师定的 template，或旧 docstring 题推出来的函数体）就只让填空位
  const slotTemplate = useMemo(() => codeSlotTemplateFor(content), [content]);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
      <div className="min-h-0 flex-1 overflow-hidden">
        {slotTemplate ? (
          <CodeSlotEditor
            slotTemplate={slotTemplate}
            value={value}
            onChange={onChange}
            disabled={disabled}
            locale={locale}
            className="h-full min-h-0 rounded-none border-0 shadow-none"
          />
        ) : (
          <CodeBlock
            autoPair
            value={value}
            onChange={onChange}
            disabled={disabled}
            locale={locale}
            language={content.language}
            className="h-full min-h-0 rounded-none border-0 shadow-none focus-within:ring-0"
            placeholder={
              locale === 'zh-CN' ? '在这里编写代码并提交。' : 'Write code here and submit.'
            }
          />
        )}
      </div>
      <CodePlayground
        problemId={problemId}
        code={value}
        files={content.files}
        stdin={content.stdin}
        locale={locale}
        runOnServer={onServerRun}
        className="shrink-0"
      />
    </div>
  );
}

export function CodeRunOutputPanel({
  result,
  running,
  locale,
  assessExamples,
}: {
  result?: CourseCodeRunResult;
  running: boolean;
  locale: 'zh-CN' | 'en-US';
  assessExamples?: true;
}) {
  const attempt = result?.attempt;
  const outputResult = attempt?.result;
  const runTarget = result?.target ?? outputResult?.runTarget ?? 'public';
  const caseResults =
    assessExamples && runTarget === 'public'
      ? []
      : (outputResult?.caseResults ?? outputResult?.publicCases ?? []);
  const testSummary =
    runTarget === 'secret'
      ? (outputResult?.secretSummary ?? null)
      : (outputResult?.publicSummary ?? null);
  const testSummaryLabel =
    runTarget === 'secret'
      ? locale === 'zh-CN'
        ? '隐藏测试'
        : 'Secret tests'
      : locale === 'zh-CN'
        ? '公开测试'
        : 'Public tests';
  const error = result?.error;
  const status = attempt?.status ?? (error ? 'error' : null);
  const allPassed = status === 'passed';
  const statusLabel = running
    ? locale === 'zh-CN'
      ? '正在运行'
      : 'Running'
    : status === 'passed'
      ? runTarget === 'code'
        ? locale === 'zh-CN'
          ? '运行完成'
          : 'Finished'
        : locale === 'zh-CN'
          ? '测试通过'
          : 'Passed'
      : status
        ? locale === 'zh-CN'
          ? runTarget === 'code'
            ? '运行出错'
            : '测试未通过'
          : 'Failed'
        : locale === 'zh-CN'
          ? '等待运行'
          : 'Ready';
  const scriptStdout = outputResult?.stdout ?? '';
  const scriptError = outputResult?.error ?? '';
  const hasScriptOutput = Boolean(scriptStdout || scriptError);
  const feedback =
    error ||
    scriptError ||
    (locale === 'zh-CN'
      ? outputResult?.feedback
          ?.replaceAll('Public tests', '公开测试')
          .replaceAll('Secret tests', '隐藏测试')
      : outputResult?.feedback) ||
    (locale === 'zh-CN' ? '点击运行查看运行结果。' : 'Run code to see output.');

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-white dark:bg-slate-950">
      <div className="flex min-h-full flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <span
            className={cn(
              'inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-semibold ring-1',
              running
                ? 'bg-sky-50 text-sky-700 ring-sky-100 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/20'
                : allPassed
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/20'
                  : status
                    ? 'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/20'
                    : 'bg-slate-50 text-slate-500 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800',
            )}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : allPassed ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : status ? (
              <AlertCircle className="h-3.5 w-3.5" />
            ) : (
              <Terminal className="h-3.5 w-3.5" />
            )}
            {statusLabel}
          </span>
          {testSummary ? (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {testSummaryLabel}: {testSummary.passed}/{testSummary.total}
            </span>
          ) : null}
          {result?.ranAt ? (
            <span className="ml-auto text-xs text-slate-400">
              {new Date(result.ranAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          ) : null}
        </div>

        <div className="border-b border-slate-100 px-4 py-3 text-sm leading-6 text-slate-700 dark:border-slate-800 dark:text-slate-200">
          {feedback}
        </div>

        {hasScriptOutput ? (
          <div className="space-y-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            {scriptStdout ? (
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {locale === 'zh-CN' ? '标准输出' : 'stdout'}
                </p>
                <Console>{scriptStdout}</Console>
              </div>
            ) : null}
            {scriptError ? (
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-rose-400">
                  {locale === 'zh-CN' ? '错误' : 'error'}
                </p>
                <Console error>{scriptError}</Console>
              </div>
            ) : null}
          </div>
        ) : null}

        {caseResults.length > 0 ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {caseResults.map((testCase, index) => {
              const hasDetails = Boolean(testCase.stdout || testCase.error || testCase.actual);
              return (
                <section key={`${testCase.id}-${index}`} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex size-5 items-center justify-center rounded-full',
                        testCase.passed
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-200'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200',
                      )}
                    >
                      {testCase.passed ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <h3 className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {testCase.description || testCase.id || `case_${index + 1}`}
                    </h3>
                  </div>

                  {hasDetails ? (
                    <div className="mt-3 space-y-2">
                      {testCase.stdout ? (
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            {locale === 'zh-CN' ? '标准输出' : 'stdout'}
                          </p>
                          <Console>{testCase.stdout}</Console>
                        </div>
                      ) : null}
                      {testCase.error ? (
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-rose-400">
                            {locale === 'zh-CN' ? '错误' : 'error'}
                          </p>
                          <Console error>{testCase.error}</Console>
                        </div>
                      ) : null}
                      {testCase.actual ? (
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            {locale === 'zh-CN' ? '实际输出' : 'actual'}
                          </p>
                          <Console>{testCase.actual}</Console>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">
                      {locale === 'zh-CN' ? '没有额外输出。' : 'No additional output.'}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="flex min-h-[220px] flex-1 items-center justify-center px-4 text-center text-sm text-slate-400">
            {running ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {locale === 'zh-CN' ? '正在运行代码…' : 'Running code...'}
              </>
            ) : runTarget === 'code' && status === 'passed' ? (
              <span>
                {locale === 'zh-CN'
                  ? '代码运行完成，没有标准输出。'
                  : 'Code finished with no stdout.'}
              </span>
            ) : (
              <span>
                {locale === 'zh-CN' ? '点击运行查看运行结果。' : 'Run code to see output.'}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
