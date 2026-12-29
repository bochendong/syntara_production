import type { NotebookProblemGradingTable } from '../../../../../lib/problem-bank/schema';
import { scoreTableAnswers } from '../../../../../lib/problem-bank/table-problem';
import { CodeAnswerEditor } from './code-answer-editor';
import { runPythonDebug } from '../../data/python-debug-runner';
import {
  CSC108_TEST_DESIGN_KEYS as keys,
  testDesignTitles as titles,
} from '../../../../../lib/problem-bank/csc108-test-design';
import { CSC108_TEST_DESIGN_RUNNER } from '../../../../../lib/problem-bank/csc108-test-design-runner';

type Locale = 'en-US' | 'zh-CN';
type Answers = Record<string, string>;
type Verdict = { key: string; correct: boolean };

const messages: Record<string, [string, string]> = {
  legacy: [
    'Check the expected and actual results in your saved five-item tuple.',
    '请检查旧五元组中的预期结果和实际结果。',
  ],
  given_output: [
    'Trace the supplied call and enter the returned list.',
    '追踪给定调用并填写实际返回的列表。',
  ],
  empty: ['Write a test.', '请编写测试。'],
  size: ['Use one short test case.', '请使用一个简短的测试用例。'],
  shape: [
    'Use integer and list values, simple variable assignments, and one equality assertion.',
    '请使用整数和列表、简单变量赋值，以及一条相等断言。',
  ],
  syntax: ['Check the Python syntax.', '请检查 Python 语法。'],
  assert: [
    'Finish with an assert comparing two values using ==.',
    '最后请用 assert 和 == 比较两个值。',
  ],
  call: ['Call get_in_betweens once in this test.', '每个用例调用一次 get_in_betweens。'],
  inputs: [
    'Use a nonempty list of integers and integer bounds with low < high.',
    '使用非空整数列表和满足 low < high 的整数边界。',
  ],
  given: ['Choose inputs different from the supplied example.', '请使用与给定用例不同的输入。'],
  compare: [
    'Compare the returned list with a separately specified expected list.',
    '请把函数的返回值与独立给出的预期列表作比较。',
  ],
  expected: ['The expected result must be a list of integers.', '预期结果应为整数列表。'],
  contract: [
    'This assertion fails on the correct implementation. Check the expected list against the specification.',
    '这条断言在正确实现上也失败了。请根据函数契约检查预期列表。',
  ],
  should_pass: [
    'This test must also pass on the buggy implementation.',
    '这个用例应当也能在有缺陷的实现上通过。',
  ],
  should_fail: [
    'This test passes on the buggy implementation. Choose inputs that expose the bug.',
    '这个用例在有缺陷的实现上也通过了。请选择能暴露错误的输入。',
  ],
  distinct: ['Use different inputs for the two tests.', '两个新用例应使用不同的输入。'],
};

export async function gradeCsc108TestDesign(
  values: Answers,
  locale: Locale,
  grading?: NotebookProblemGradingTable,
) {
  const statuses = await new Promise<string[]>((resolve, reject) => {
    let output = '';
    runPythonDebug(
      CSC108_TEST_DESIGN_RUNNER,
      (event) => {
        if (event.type === 'output' && event.channel === 'stdout') output += event.text;
        if (event.type === 'done') {
          if (event.error) return reject(new Error(event.error));
          try {
            const result = JSON.parse(output);
            if (
              !Array.isArray(result) ||
              result.length !== 3 ||
              !result.every((code) => code === 'ok' || Object.hasOwn(messages, code))
            )
              throw new Error('Invalid test report');
            resolve(result);
          } catch (error) {
            reject(error);
          }
        }
        if (event.type === 'timeout' || event.type === 'output-limit' || event.type === 'stopped')
          reject(
            new Error(
              locale === 'zh-CN'
                ? 'Python 运行未完成，请重试。'
                : 'The Python runner did not finish. Please retry.',
            ),
          );
      },
      { stdin: JSON.stringify(keys.map((key) => values[key] ?? '')) },
    );
  });
  const cells = statuses.map((status, index) => ({ key: keys[index], correct: status === 'ok' }));
  const count = cells.filter((cell) => cell.correct).length;
  const total = cells.length;
  // Old offline copies can have the dedicated test runner without a table
  // key. Preserve equal credit there, and honor any published cell weights.
  const fraction = grading?.cells?.length
    ? scoreTableAnswers(grading, new Map(cells.map(({ key, correct }) => [key, correct]))).fraction
    : count / total;
  const status: 'passed' | 'partial' | 'failed' =
    count === total ? 'passed' : count ? 'partial' : 'failed';
  const summary =
    locale === 'zh-CN' ? `答对 ${count}/${total} 项。` : `${count}/${total} parts correct.`;
  const details = statuses.flatMap((code, index) =>
    code === 'ok'
      ? []
      : [titles[locale][index] + ' — ' + messages[code][locale === 'zh-CN' ? 1 : 0]],
  );
  return {
    status,
    score: fraction,
    autoGraded: true,
    cells,
    feedback: [summary, ...details].join('\n'),
  };
}

export function Csc108TestDesignAnswer({
  values,
  onChange,
  disabled,
  locale,
  results,
}: {
  values: Answers;
  onChange: (next: Answers) => void;
  disabled?: boolean;
  locale: Locale;
  results?: Verdict[];
}) {
  const zh = locale === 'zh-CN';
  return (
    <div className="space-y-5 p-1">
      {keys.map((key, index) => {
        const result = results?.find((cell) => cell.key === key);
        const name = titles[locale][index];
        const update = (text: string) => onChange({ ...values, [key]: text });
        const starter =
          'def test_' +
          (index === 1 ? 'passing' : 'failing') +
          '():\n    nums = [...]\n    low = ...\n    high = ...\n    expected = [...]\n    assert get_in_betweens(nums, low, high) == expected';
        return (
          <section key={key} role="group" aria-label={name}>
            <h3 className="mb-2 font-semibold text-sm">
              {name}
              {result && (
                <span className="ml-2 text-xs">
                  {result.correct ? (zh ? '✓ 正确' : '✓ Correct') : zh ? '✗ 有误' : '✗ Incorrect'}
                </span>
              )}
            </h3>
            {index === 0 ? (
              <input
                aria-label={name}
                className="w-full rounded-md border border-slate-300 p-2 font-mono"
                value={values[key] ?? ''}
                onChange={(event) => update(event.target.value)}
                disabled={disabled}
                spellCheck={false}
                placeholder={zh ? '填写 Python 列表' : 'Enter a Python list'}
              />
            ) : (
              <>
                <p className="mb-2 text-sm text-slate-600">
                  {/^\s*[([]/.test(values[key] ?? '')
                    ? zh
                      ? '此答案使用原来的五元组格式。可以直接修改，或替换为 Python 断言。'
                      : 'This answer uses the previous five-item tuple format. You may edit it or replace it with a Python assertion.'
                    : index === 1
                      ? zh
                        ? '把模板中的 ... 换成你的输入和预期结果。断言应在两种实现上都通过。'
                        : 'Replace the placeholders with your inputs and expected list. The assertion should pass on both implementations.'
                      : zh
                        ? '另选一组输入。断言应在正确实现上通过，在有缺陷的实现上失败。'
                        : 'Choose different inputs. The assertion should pass on the correct implementation and fail on the buggy one.'}
                </p>
                <CodeAnswerEditor
                  value={values[key] ?? starter}
                  onChange={update}
                  disabled={disabled}
                  locale={locale}
                  placeholder="assert get_in_betweens(...) == [...]"
                  language="python"
                  className="!min-h-[210px] h-[210px] !flex-none"
                />
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
