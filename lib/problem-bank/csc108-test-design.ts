import { tableCellKey } from './table-problem';

export function isCsc108TestDesign(
  problem:
    | { id: string; publicContent: { tablePracticeMode?: unknown } | Record<string, unknown> }
    | null
    | undefined,
): boolean {
  return (
    problem?.id === 'cmx6sxmnf00lqph01oqn557e3' &&
    problem.publicContent.tablePracticeMode === 'python_test_design'
  );
}

export const CSC108_TEST_DESIGN_KEYS = ['given', 'pass', 'fail'].map((row) =>
  tableCellKey(row, 'ans'),
);

export function csc108TestDesignStem(stem: string, locale: 'en-US' | 'zh-CN') {
  const definition = stem.match(/```(?:python|py)\s*\ndef get_in_betweens\([\s\S]*?\n```/)?.[0];
  if (!definition) return stem;
  const instructions =
    locale === 'zh-CN'
      ? [
          '按函数规格，返回的新列表应按原顺序包含严格大于 `low` 且严格小于 `high` 的元素。下面的实现有一处错误。',
          '**给定用例。** 调用 `get_in_betweens([2], 1, 3)`，预期结果是 `[2]`。填写这段代码实际返回的列表。',
          '**编写两个测试。** 为两组新输入各写一条 Python 相等断言。两条断言都应在正确实现上通过。对于题中有缺陷的实现，第一条应通过，第二条应失败。两组输入彼此不同，且都与给定示例不同。使用非空整数列表，整数边界满足 `low < high`。',
        ]
      : [
          'The specification requires a new list of the items strictly between `low` and `high`, in their original order. The implementation below contains a bug.',
          '**Given test.** The call is `get_in_betweens([2], 1, 3)` and the expected result is `[2]`. Enter the list actually returned by the code.',
          '**Write two tests.** Write one Python equality assertion for each new input. Both assertions must pass on a correct implementation. On the implementation shown, the first must pass and the second must fail. Use distinct inputs different from the given example, a nonempty integer list, and integer bounds satisfying `low < high`.',
        ];
  return [instructions[0], definition, ...instructions.slice(1)].join('\n\n');
}
