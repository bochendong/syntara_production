import { useId, type ComponentProps } from 'react';
import { tableCellKey } from '../../../../../lib/problem-bank/table-problem';
import { highlightPython } from './code-answer-editor';
import { AnswerSelect } from './answer-select';
import { Code2, ListChecks } from 'lucide-react';
import { CodeProblemStatementHeading } from './code-problem-statement';
import { ProblemRichText } from './problem-rich-text';
import './native-code-slots.css';
import './python-shell-trace.css';
import { NativeTableAnswer } from './native-table-answer';

type TableProps = ComponentProps<typeof NativeTableAnswer>;
type Locale = TableProps['locale'];
type Props = TableProps & { problemId: string };
type Trace = { fn: string; en: string; zh: string };

const traces: Record<string, Trace> = {
  cmx6sxmm500leph01ue0vi9n9: {
    fn: 'func1',
    en: 'Enter the last integer in each list so that the two calls return the values shown.',
    zh: '在两个列表末尾各填一个整数，使两次调用分别返回示例中的值。',
  },
  cmx6sxmmc00lgph01fm22sm6a: {
    fn: 'func2',
    en: 'Enter the starting list and the function call that changes it to the displayed list.',
    zh: '填写初始列表和一次函数调用，使调用后的列表与显示结果一致。',
  },
  cmx6sxmmh00liph01esewls5o: {
    fn: 'func3',
    en: 'Fill in the first call’s return value and the second call’s missing list item. Each is an integer.',
    zh: '先填第一次调用的返回值，再填第二次调用缺少的列表元素。每空填一个整数。',
  },
  cmx6sxmmn00lkph01p8smeu1d: {
    fn: 'func4',
    en: 'Enter the variable name at the final prompt, then the list displayed by the shell.',
    zh: '在最后一条命令中填入变量名，再填交互环境显示的列表。',
  },
};

// These reviewed UTM copies have the same prompt, shell and graded cell
// identifiers as the corresponding UTSG questions. Never alias saved drafts.
const traceSources: Record<string, string> = {
  cmx82yg0m00b1qm01v8ju1sdd: 'cmx6sxmm500leph01ue0vi9n9',
  cmx82yg0s00b3qm01k2wqvjal: 'cmx6sxmmc00lgph01fm22sm6a',
  cmx82yg0y00b5qm01xtnnbk47: 'cmx6sxmmh00liph01esewls5o',
  cmx82yg1400b7qm01oydkhj3c: 'cmx6sxmmn00lkph01p8smeu1d',
};
function traceFor(id: string) {
  const source = Object.hasOwn(traceSources, id) ? traceSources[id] : id;
  return Object.hasOwn(traces, source) ? traces[source] : undefined;
}

export function isPythonShellTrace(problemId: string, stem: string): boolean {
  const trace = traceFor(problemId);
  if (!trace || !stem.includes('def ' + trace.fn + '(')) return false;
  const lines = stem.match(exampleBlock)?.[1].split('\n') ?? [];
  return (
    lines.filter((line) => line.includes('____')).length === 2 &&
    !lines.some((line) => line.split('____').length > 2)
  );
}

const exampleBlock = /```(?:python|py)\s*\n(>>> [\s\S]*?)\n```/;

export function pythonShellTraceStem(problemId: string, stem: string, locale: Locale): string {
  if (!isPythonShellTrace(problemId, stem)) return stem;
  const definition = stem.match(/```(?:python|py)\s*\ndef [\s\S]*?\n```/)?.[0];
  if (!definition) return stem;
  const name = traceFor(problemId)!.fn;
  const intro =
    locale === 'zh-CN'
      ? `根据下面的定义，追踪 \`${name}\` 的执行过程。`
      : `Use the definition below to trace \`${name}\`.`;
  return intro + '\n\n' + definition;
}

const runtimeOptions = [
  ['constant', '常数'],
  ['linear', '线性'],
  ['quadratic', '二次'],
  ['other', '其他'],
] as const;

function Result({ correct, zh }: { correct?: boolean; zh: boolean }) {
  if (correct === undefined) return null;
  return (
    <span
      className={correct ? 'ml-1 text-emerald-700' : 'ml-1 text-red-700'}
      aria-label={correct ? (zh ? '正确' : 'Correct') : zh ? '错误' : 'Incorrect'}
    >
      {correct ? '✓' : '✗'}
    </span>
  );
}

export function PythonShellTrace({ problemId, ...props }: Props) {
  const { content, values, onChange, disabled, locale, results } = props;
  const groupId = useId();
  const trace = traceFor(problemId);
  const shell = content.stem.match(exampleBlock)?.[1];
  const blanks = content.rows.filter((row) => row.id !== 'runtime');
  const answerColumn = content.columns.find((column) => column.role === 'answer');
  const givenColumn = content.columns.find((column) => column.role === 'given');
  if (
    !trace ||
    !shell ||
    blanks.length !== 2 ||
    shell.split('____').length !== 3 ||
    !content.rows.some((row) => row.id === 'runtime') ||
    !answerColumn ||
    !givenColumn
  ) {
    return <NativeTableAnswer {...props} />;
  }

  const zh = locale === 'zh-CN';
  const runtimeKey = tableCellKey('runtime', answerColumn.id);
  const correct = (key: string) => results?.find((result) => result.key === key)?.correct;
  const update = (key: string, value: string) => onChange({ ...values, [key]: value });
  let blankNumber = 0;

  return (
    <div className="space-y-8 python-shell-trace">
      <section className="space-y-4" aria-labelledby={groupId + '-shell'}>
        <div id={groupId + '-shell'}>
          <CodeProblemStatementHeading
            icon={Code2}
            kind="examples"
            label={zh ? '补全交互示例' : 'Complete the shell example'}
          />
        </div>
        <div className="space-y-3 border-l border-slate-200 pl-4 dark:border-slate-800">
          <ProblemRichText content={zh ? trace.zh : trace.en} />
          <div className="native-slot-sheet python-shell-trace-sheet">
            <pre className="native-slot-source">
              <code>
                {shell.split('\n').map((line, i) => {
                  const [prefix, suffix] = line.split('____');
                  if (suffix === undefined) {
                    return (
                      <span className="block" key={i}>
                        {highlightPython(line)}
                      </span>
                    );
                  }
                  const index = blankNumber++;
                  const row = blanks[index];
                  const key = tableCellKey(row.id, answerColumn.id);
                  return (
                    <span className="python-shell-trace-line" key={i}>
                      <span>{highlightPython(prefix)}</span>
                      <span className="python-shell-trace-blank">
                        <span className="python-shell-trace-measure" aria-hidden="true">
                          {values[key] || `〔${index + 1}〕`}
                        </span>
                        <input
                          type="text"
                          aria-label={row.cells[givenColumn.id]}
                          autoCapitalize="off"
                          autoComplete="off"
                          autoCorrect="off"
                          spellCheck={false}
                          disabled={disabled}
                          value={values[key] ?? ''}
                          onChange={(event) => update(key, event.target.value)}
                          placeholder={`〔${index + 1}〕`}
                        />
                      </span>
                      <span
                        className={
                          suffix.trimStart().startsWith('#')
                            ? 'python-shell-trace-comment'
                            : undefined
                        }
                      >
                        {highlightPython(suffix)}
                      </span>
                      <Result correct={correct(key)} zh={zh} />
                    </span>
                  );
                })}
              </code>
            </pre>
          </div>
        </div>
      </section>
      <section className="space-y-4" aria-labelledby={groupId + '-runtime'}>
        <div id={groupId + '-runtime'} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <CodeProblemStatementHeading
              icon={ListChecks}
              kind="requirements"
              label={zh ? '最坏时间复杂度' : 'Worst-case running time'}
            />
          </div>
          <Result correct={correct(runtimeKey)} zh={zh} />
        </div>
        <div className="space-y-3 border-l border-slate-200 pl-4 dark:border-slate-800">
          <ProblemRichText
            content={
              zh
                ? `当 \`len(L)\` 增大时，\`${trace.fn}\` 的最坏运行时间如何增长？`
                : `As \`len(L)\` grows, how does the worst-case running time of \`${trace.fn}\` grow?`
            }
          />
          <AnswerSelect
            label={zh ? '最坏时间复杂度' : 'Worst-case running time'}
            placeholder={zh ? '请选择…' : 'Choose an answer…'}
            value={values[runtimeKey] ?? ''}
            options={runtimeOptions.map(([value, translated]) => ({
              value,
              label: zh ? translated : value,
            }))}
            disabled={disabled}
            onChange={(value) => update(runtimeKey, value)}
          />
        </div>
      </section>
    </div>
  );
}
