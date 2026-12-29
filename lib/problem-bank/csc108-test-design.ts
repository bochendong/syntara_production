import { tableCellKey } from './table-problem';

export function isCsc108TestDesign(
  problem:
    | { id: string; publicContent: { tablePracticeMode?: unknown } | Record<string, unknown> }
    | null
    | undefined,
): boolean {
  if (problem?.publicContent.tablePracticeMode !== 'python_test_design') return false;
  if (problem.id === 'cmx6sxmnf00lqph01oqn557e3') return true;
  // The UTM copy uses exactly the same defective implementation and test
  // cases as the UTSG original. The runner is specific to this exercise.
  if (problem.id !== 'cmx82yg1o00bdqm01d6ucoffc') return false;
  const { stem, rows, columns } = problem.publicContent as Record<string, unknown>;
  return (
    typeof stem === 'string' &&
    stem.includes('get_in_betweens([2], 1, 3)') &&
    stem
      .replaceAll('\r\n', '\n')
      .includes(
        [
          'def get_in_betweens(nums: list[int], low: int, high: int) -> list[int]:',
          '    result = []',
          '    for num in nums:',
          '        if num > low or num < high:',
          '            result.append(num)',
          '    return result',
          '```',
        ].join('\n'),
      ) &&
    Array.isArray(rows) &&
    rows.length === CSC108_TEST_DESIGN_KEYS.length &&
    rows.every((row, i) => row?.id && tableCellKey(row.id, 'ans') === CSC108_TEST_DESIGN_KEYS[i]) &&
    Array.isArray(columns) &&
    columns.length === 2 &&
    columns[0]?.id === 'task' &&
    columns[0].role === 'given' &&
    columns[1]?.id === 'ans' &&
    columns[1].role === 'answer'
  );
}

export const CSC108_TEST_DESIGN_KEYS = ['given', 'pass', 'fail'].map((row) =>
  tableCellKey(row, 'ans'),
);

export const testDesignTitles = {
  'zh-CN': ['给定用例的实际返回值', '在有缺陷的实现上通过的测试', '在有缺陷的实现上失败的测试'],
  'en-US': [
    'Actual result of the given call',
    'Test that passes on the buggy implementation',
    'Test that fails on the buggy implementation',
  ],
};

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
