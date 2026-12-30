import { assembleCodeFromSlots } from '../../../../lib/problem-bank/code-slots';
import type {
  NotebookProblemPublicCode,
  NotebookProblemPublicFillBlank,
  NotebookProblemPublicTable,
  NotebookProblemType,
} from '../../../../lib/problem-bank/schema';
import { tableCellKey } from '../../../../lib/problem-bank/table-problem';
import type { LocalProblemAnswer } from '../data/local-problem-grading';
import type { LocalProblem, LocalProblemAttempt } from '../domain/models';

type Defaults = Omit<LocalProblem, 'id' | 'title' | 'type' | 'publicContent' | 'grading'>;
type Pair = [string, string];
type Fields = Record<string, unknown>;

// Extra cases for the local bank only. Keep the grading probes and the original
// question links stable. Examples never become the student's current draft.
export function buildBankExamples(common: Defaults) {
  const problems: LocalProblem[] = [];
  const history = new Map<string, LocalProblemAttempt[]>();
  const hidden = new Map<string, { expression: string; expected: string }[]>();

  function add(
    key: string,
    title: string,
    type: NotebookProblemType,
    [zh, en]: Pair,
    content: Fields,
    grading: Fields,
    [analysis, english]: Pair,
    correct: LocalProblemAnswer,
    previous: LocalProblemAnswer,
    feedback: string,
  ) {
    const id = 'word-bank-' + key;
    const stem = type === 'fill_blank' ? 'stemTemplate' : 'stem';
    problems.push({
      ...common,
      id,
      title,
      type,
      publicContent: { type, [stem]: zh, translations: { 'en-US': { [stem]: en } }, ...content },
      grading: { type, analysis, presentation: { 'en-US': { analysis: english } }, ...grading },
    });
    history.set(
      id,
      [correct, previous].map((answer, i) => {
        const at = common.createdAt - (problems.length * 15 + i * 5) * 60_000;
        return {
          id: 'example-' + id + '-' + (2 - i),
          problemId: id,
          kind: 'submit',
          answer,
          createdAt: at,
          updatedAt: at,
          status: i ? 'failed' : 'passed',
          score: i ? 0 : 1,
          result: {
            feedback: i ? feedback : analysis,
            ...(answer.kind === 'parts' && !i
              ? {
                  parts: Object.keys(answer.parts).map((label) => ({
                    label,
                    status: 'passed',
                    score: 1,
                  })),
                }
              : {}),
          },
        };
      }),
    );
  }
  function choice(
    key: string,
    title: string,
    prompt: Pair,
    labels: string[],
    ids: string[],
    wrong: string[],
    analysis: Pair,
    feedback: string,
  ) {
    const options = labels.map((label, i) => ({ id: String.fromCharCode(65 + i), label }));
    add(
      key,
      title,
      'choice',
      prompt,
      { selectionMode: ids.length > 1 ? 'multiple' : 'single', options },
      { correctOptionIds: ids },
      analysis,
      { kind: 'choice', selectedOptionIds: ids },
      { kind: 'choice', selectedOptionIds: wrong },
      feedback,
    );
  }

  const code = (body: string) => '\n\n```python\n' + body + '\n```';
  const alias = code('a = [1, 2]\nb = a\nb.append(3)\nb = b + [4]\nprint(a, b)');
  choice(
    'alias',
    '单选 · 列表引用与重新赋值',
    ['下面的程序会打印什么？' + alias, 'What does this program print?' + alias],
    [
      '[1, 2] [1, 2, 3, 4]',
      '[1, 2, 3] [1, 2, 3, 4]',
      '[1, 2, 3, 4] [1, 2, 3, 4]',
      '[1, 2, 3] [4]',
    ].map((s) => '`' + s + '`'),
    ['B'],
    ['C'],
    [
      '`append` 修改了共享列表。加法创建新列表，只有 `b` 指向它。',
      'Append mutates the shared list. Addition creates a new list for `b`.',
    ],
    '检查列表加法是否原地修改了 a。',
  );
  choice(
    'slice',
    '多选 · 六个代码选项',
    [
      '给定 `s = "abcdef"`，选出所有结果为 `"bdf"` 的表达式。',
      'Given `s = "abcdef"`, select all expressions that evaluate to `"bdf"`.',
    ],
    ['s[1::2]', 's[::2]', 's[-5::2]', 's[1:5:2]', 's[::-2]', 's[1] + s[3] + s[5]'].map(
      (s) => '`' + s + '`',
    ),
    ['A', 'C', 'F'],
    ['A', 'D'],
    [
      '所需下标是 1、3、5。负下标 −5 等于下标 1，切片终点不包含在内。',
      'Use indices 1, 3 and 5. Index −5 is index 1, and the stop is exclusive.',
    ],
    '切片终点 5 不包含字符 f。',
  );

  function fill(
    key: string,
    title: string,
    prompt: Pair,
    kind: NotebookProblemPublicFillBlank['blanks'][number]['answerKind'],
    answers: Record<string, string>,
    wrong: Record<string, string>,
    analysis: Pair,
    feedback: string,
    extra: Fields = {},
  ) {
    const ids = Object.keys(answers).filter((id) => !id.startsWith('reason:'));
    add(
      key,
      title,
      'fill_blank',
      prompt,
      { blankLayout: 'inline', blanks: ids.map((id) => ({ id, answerKind: kind })), ...extra },
      { blanks: ids.map((id) => ({ id, acceptedAnswers: [answers[id]], caseSensitive: true })) },
      analysis,
      { kind: 'blanks', blanks: answers },
      { kind: 'blanks', blanks: wrong },
      feedback,
    );
  }
  fill(
    'reason',
    '判断组 · 错误时说明理由',
    [
      '判断各表达式的值是 True 还是 False。若为 False，请说明原因。',
      'Evaluate each expression. For False, explain why.',
    ],
    'text',
    { a: 'True', b: 'False', c: 'True', 'reason:b': '切片只含索引 0 和 1。' },
    { a: 'False', b: 'True', c: 'False' },
    [
      '空列表为假，切片只取前两项，字符串区分大小写。',
      'An empty list is falsy, the slice stops before index 2, and string comparison is case-sensitive.',
    ],
    '请逐个计算表达式。',
    {
      handoutChoiceStatements: ['`not []`', '`len("abc"[:2]) == 3`', '`"A" != "a"`'],
      handoutStatementOptions: ['True', 'False'],
      handoutReasonOption: 'False',
    },
  );
  fill(
    'options',
    '填空 · 选项与输入混排',
    [
      '已知 `n = 7`。\n\n`n / 2` 的类型是 {{type}}，`n // 2` 的值是 {{value}}，`n % 2 == 0` 为 {{even}}。',
      'Given `n = 7`.\n\n`n / 2` has type {{type}}, `n // 2` has value {{value}}, and `n % 2 == 0` is {{even}}.',
    ],
    'text',
    { type: 'float', value: '3', even: 'False' },
    { type: 'int', value: '3.5', even: 'True' },
    [
      '真除法返回浮点数，整除得 3，余数为 1。',
      'Division gives a float, floor division gives 3 and the remainder is 1.',
    ],
    '注意 / 和 // 的区别。',
    { handoutFieldOptions: [['int', 'float', 'bool'], null, ['True', 'False']] },
  );
  fill(
    'formula',
    '公式填空 · 分式、根式与上标',
    [
      '用公式填写结果，取正平方根。\n\n$2^{-1}=$ {{half}}，$x^2=3$ 的正根是 {{root}}，$a^2a^3=$ {{power}}。',
      'Enter formulas, using the positive square root.\n\n$2^{-1}=$ {{half}}, the positive root of $x^2=3$ is {{root}}, and $a^2a^3=$ {{power}}.',
    ],
    'math_expression',
    { half: '\\frac{1}{2}', root: '\\sqrt{3}', power: 'a^5' },
    { half: '-2', root: '3', power: 'a^6' },
    [
      '负指数对应倒数，正根取正值，同底数相乘时指数相加。',
      'Take the reciprocal, use the positive root and add exponents for equal bases.',
    ],
    '同底数幂的指数应相加。',
  );
  const fragment = code('def ends(s: str) -> str:\n    return s[{{first}}] + s[{{last}}]');
  fill(
    'tokens',
    '代码填空 · 同一行两个空位',
    [
      '只填索引，拼接非空字符串的首尾字符。' + fragment,
      'Fill the indices to join the first and last characters of a nonempty string.' + fragment,
    ],
    'code_token',
    { first: '0', last: '-1' },
    { first: '1', last: '0' },
    ['首字符的索引是 0，末字符的索引是 −1。', 'The first index is 0 and the last is −1.'],
    'Python 的索引从零开始。',
    { handoutInlinePython: true },
  );

  function grid(
    key: string,
    title: string,
    prompt: Pair,
    headers: string[],
    rows: string[][],
    wrong: string[],
    analysis: Pair,
    feedback: string,
    extra: Partial<NotebookProblemPublicTable> = {},
  ) {
    const columns = headers.map((header, i) => ({
      id: 'c' + i,
      header,
      role: i ? 'answer' : 'given',
      cellKind: i ? 'text' : 'code',
    }));
    const cells = rows.flatMap(([, ...values], i) =>
      values.map((answer, j) => ({
        rowId: 'r' + i,
        colId: 'c' + (j + 1),
        acceptedAnswers: [answer],
        matcher: 'normalized_exact',
      })),
    );
    function attempt(earlier: boolean): LocalProblemAnswer {
      return {
        kind: 'table',
        cells: Object.fromEntries(
          cells.map(({ rowId, colId, acceptedAnswers }, i) => [
            tableCellKey(rowId, colId),
            earlier ? wrong[i] : acceptedAnswers[0],
          ]),
        ),
      };
    }
    add(
      key,
      title,
      'table',
      prompt,
      {
        columns,
        rows: rows.map(([label], i) => ({ id: 'r' + i, cells: { c0: label } })),
        ...extra,
      },
      { cells },
      analysis,
      attempt(false),
      attempt(true),
      feedback,
    );
  }
  grid(
    'types',
    '表格 · 同时填写值与类型',
    ['填写各表达式的值和类型名。', 'Enter each expression’s value and type name.'],
    ['Expression', 'Value', 'Type'],
    [
      ['7 / 2', '3.5', 'float'],
      ['7 // 2', '3', 'int'],
      ['7 > 2', 'True', 'bool'],
      ['str(7)', "'7'", 'str'],
    ],
    ['3', 'int', '3.5', 'float', '1', 'int', '7', 'int'],
    [
      '注意整除、比较结果和字符串的引号。',
      'Check floor division, Boolean values and quotes around strings.',
    ],
    '区分值本身和表示该值的字符串。',
  );
  grid(
    'types-menu',
    '表格 · 单元格下拉选择',
    ['为每个表达式选择结果类型。', 'Select the result type of each expression.'],
    ['Expression', 'Type'],
    [
      ['len([])', 'int'],
      ['1 < 3', 'bool'],
      ['"a" * 2', 'str'],
    ],
    ['float', 'int', 'list'],
    [
      '长度是整数，比较结果是布尔值，重复字符串仍是字符串。',
      'Length is an integer, comparisons yield Booleans and repetition preserves the string type.',
    ],
    '请判断结果类型，而非操作数的类型。',
    {
      answerOptions: Object.fromEntries(
        [0, 1, 2].map((i) => [
          tableCellKey('r' + i, 'c1'),
          ['int', 'bool', 'str', 'list', 'float'],
        ]),
      ),
    },
  );
  grid(
    'wide',
    '宽表 · 二分查找边界追踪',
    [
      '用闭区间二分查找 22。每轮填写更新前的边界、中点、元素和比较符号，再填写更新后的边界。',
      'Search for 22 with inclusive bounds. Record the initial bounds, midpoint, value, comparison to 22 and new bounds in each round.',
    ],
    ['Pass', 'lo', 'hi', 'mid', 'a[mid]', '<, >, =', 'lo′', 'hi′'],
    [
      ['1', '0', '30', '15', '30', '>', '0', '14'],
      ['2', '0', '14', '7', '14', '<', '8', '14'],
      ['3', '8', '14', '11', '22', '=', '8', '14'],
    ],
    Array(21).fill('-1'),
    ['找到目标时保留当前边界，停止查找。', 'Stop at equality without changing the bounds.'],
    '每轮都要重新计算中点。',
    { setupCode: 'a = list(range(0, 62, 2))' },
  );
  grid(
    'long',
    '长表 · 跨页输出追踪',
    ['逐行填写程序打印的值。各行独立运行。', 'Enter the printed value for each independent row.'],
    ['Code', 'Output'],
    Array.from({ length: 32 }, (_, i) => [
      'print(divmod(' + i + ', 5))',
      '(' + Math.floor(i / 5) + ', ' + (i % 5) + ')',
    ]),
    Array(32).fill('ERROR'),
    ['结果是由商和余数组成的二元组。', 'Each result is a pair of quotient and remainder.'],
    'divmod 返回两个结果。',
  );

  const loop = code('x = 1\ny = 0\nfor i in range(3):\n    x *= 2\n    y += x');
  function trace(header: string, last: string, mid: string) {
    return (
      '\n\n| ' +
      header +
      ' | x | y |\n| --- | --- | --- |\n| 0 | 1 | 0 |\n| 1 | 2 | ' +
      (last ? '2' : '') +
      ' |\n| 2 | ' +
      (last ? '4' : '') +
      ' | ' +
      mid +
      ' |\n| 3 | ' +
      (last ? '8' : '') +
      ' | ' +
      last +
      ' |'
    );
  }
  const reference = trace('迭代次数', '14', '6').trim() + '\n\n先更新 x，再把新值加到 y。';
  add(
    'trace',
    '简答 · 半填表格与文字解释',
    'short_answer',
    [
      '完成迭代表格，并在表下解释更新顺序。第 0 行是初始状态。' + loop + trace('迭代次数', '', ''),
      'Complete the iteration table and explain the update order below it. Row 0 is the initial state.' +
        loop +
        trace('Iteration number', '', ''),
    ],
    {},
    {
      referenceAnswer: reference,
      rubric: '填写迭代结果并说明更新顺序。',
      presentation: {
        'en-US': {
          referenceAnswer:
            trace('Iteration number', '14', '6').trim() + '\n\nDouble x before adding it to y.',
          analysis: 'The sum is 2 + 4 + 8.',
        },
      },
    },
    ['最后的和是 2 + 4 + 8。', 'The sum is 2 + 4 + 8.'],
    { kind: 'text', text: reference },
    { kind: 'text', text: trace('迭代次数', '7', '3').trim() },
    '累加的是本轮更新后的 x。',
  );

  function program(
    key: string,
    title: string,
    prompt: Pair,
    content: Partial<NotebookProblemPublicCode>,
    solution: string,
    previous: string,
    tests: Pair[],
    analysis: Pair,
    feedback: string,
  ) {
    const slots = content.slots;
    const complete = (body: string) =>
      slots && content.template ? assembleCodeFromSlots(content.template, slots, { body }) : body;
    const cases = tests.map(([expression, expected], i) => ({
      id: 'case' + i,
      expression,
      expected,
    }));
    hidden.set('word-bank-' + key, cases.slice(2));
    add(
      key,
      title,
      'code',
      prompt,
      {
        language: 'python',
        publicTests: cases.slice(0, 2),
        sampleIO: [],
        constraints: [],
        secretConfigPresent: true,
        ...content,
      },
      {
        solutionCode: complete(solution),
        ...(slots ? { solutionSlots: { body: solution } } : {}),
        publishRequirementsMet: false,
      },
      analysis,
      { kind: 'code', code: complete(solution) },
      { kind: 'code', code: complete(previous) },
      feedback,
    );
  }
  program(
    'block',
    '代码补全 · 多行函数体',
    [
      '补全函数体。返回第一个负数的下标，找不到则返回 −1。',
      'Complete the body. Return the index of the first negative element, or −1 if no element is negative.',
    ],
    {
      template: 'def first_negative(xs: list[int]) -> int:\n    {{body}}',
      slots: [{ id: 'body', kind: 'block', placeholder: 'for …' }],
    },
    'for i in range(len(xs)):\n    if xs[i] < 0:\n        return i\nreturn -1',
    'return min(xs)',
    [
      ['first_negative([2, -4, -3])', '1'],
      ['first_negative([])', '-1'],
      ['first_negative([0, 3])', '-1'],
    ],
    [
      '从左到右检查元素，找到负数后立即返回下标。',
      'Scan left to right and return the index on the first match.',
    ],
    '应返回下标，空列表也要处理。',
  );
  const csv = 'def count_passes(path: str, cutoff: int) -> int:\n    ';
  program(
    'csv',
    '编程 · 读取 CSV 附件',
    [
      '读取附件 `scores.csv`，跳过表头，返回分数不低于 `cutoff` 的人数。',
      'Read the attached `scores.csv`. Skip the header and count scores at or above `cutoff`.',
    ],
    {
      starterCode: csv + 'pass',
      files: [
        {
          path: 'scores.csv',
          format: 'csv',
          role: 'input',
          visible: true,
          content: 'name,score\nAda,90\nBo,70\nChen,84\nDee,49\n',
        },
      ],
    },
    csv +
      'with open(path) as f:\n        next(f)\n        return sum(int(row.split(",")[1]) >= cutoff for row in f)',
    csv + 'return 4',
    [
      ["count_passes('scores.csv', 70)", '3'],
      ["count_passes('scores.csv', 85)", '1'],
      ["count_passes('scores.csv', 91)", '0'],
    ],
    [
      '跳过第一行，将第二列转成整数后再比较。',
      'Skip the header and convert the second field to an integer before comparing.',
    ],
    '只统计合格的数据行。',
  );
  const functionCode = 'def clamp(n: int) -> int:\n    return max(0, min(n, 10))\n\n';
  program(
    'assertions',
    '测试设计 · 编写断言',
    [
      '为给定函数写两条断言，分别测试低于 0 和高于 10 的输入。',
      'Write two assertions for the given function, one below 0 and one above 10.',
    ],
    {
      template: functionCode + 'def test_clamp() -> None:\n    {{body}}',
      slots: [{ id: 'body', kind: 'block', placeholder: 'assert …' }],
    },
    'assert clamp(-2) == 0\nassert clamp(11) == 10',
    'assert clamp(-1) == -1',
    [
      ['test_clamp() is None', 'True'],
      ['clamp(5)', '5'],
      ['clamp(10)', '10'],
    ],
    [
      '小于下界时应返回 0，大于上界时应返回 10。',
      'The result is 0 below the range and 10 above it.',
    ],
    '低于下界时，结果应为零。',
  );
  const start =
    'def initials(names: list[str]) -> str:\n    """Return the first character of each nonempty name, in order.\n\n    >>> initials(["Ada", "", "Bo"])\n    \'AB\'\n    """\n    ';
  program(
    'debug',
    '改错 · 文档示例与起始代码',
    [
      '修复函数使其跳过空字符串。保留函数签名和文档示例。',
      'Fix this function to skip empty strings. Keep the signature and the docstring examples.',
    ],
    { starterCode: start + 'return "".join(name[0] for name in names)' },
    start + 'return "".join(name[0] for name in names if name)',
    start + 'return names[0]',
    [
      ['initials(["Ada", "", "Bo"])', "'AB'"],
      ['initials([])', "''"],
      ['initials(["", "A"])', "'A'"],
    ],
    ['读取第一个字符前要检查字符串非空。', 'Check for an empty string before indexing.'],
    '应遍历所有非空名字。',
  );

  const shared = code(
    'def shift(items):\n    old = items.pop(0)\n    items.append(old)\n    return old\n\nxs = [2, 5, 8]\nys = xs\nz = shift(xs)',
  );
  add(
    'follow',
    '综合 · 共享代码与关联小问',
    'multipart',
    [
      '阅读程序，按执行顺序回答两问。' + shared,
      'Read the program and answer both parts in order.' + shared,
    ],
    {
      parts: [
        {
          label: 'a',
          points: 1,
          content: {
            type: 'choice',
            stem: '`z` 的值是多少？',
            translations: { 'en-US': { stem: 'What is the value of `z`?' } },
            selectionMode: 'single',
            options: ['2', '5', '8', 'None'].map((label, i) => ({ id: 'ABCD'[i], label })),
          },
        },
        {
          label: 'b',
          points: 2,
          dependsOn: ['a'],
          content: {
            type: 'fill_blank',
            blankLayout: 'inline',
            stemTemplate:
              '继续执行一次 `shift(ys)`。\n\n`xs` 的值为 {{xs}}，`xs is ys` 为 {{same}}。',
            translations: {
              'en-US': {
                stemTemplate:
                  'Now call `shift(ys)` once more.\n\n`xs` is {{xs}} and `xs is ys` is {{same}}.',
              },
            },
            blanks: [
              { id: 'xs', answerKind: 'code_token' },
              { id: 'same', answerKind: 'code_token' },
            ],
          },
        },
      ],
    },
    {
      parts: [
        {
          label: 'a',
          grading: {
            type: 'choice',
            correctOptionIds: ['A'],
            analysis: '第一次取出并返回 2。',
            presentation: { 'en-US': { analysis: 'The first call removes and returns 2.' } },
          },
        },
        {
          label: 'b',
          grading: {
            type: 'fill_blank',
            blanks: [
              { id: 'xs', acceptedAnswers: ['[8, 2, 5]'] },
              { id: 'same', acceptedAnswers: ['True'] },
            ],
            analysis: '两次左移都修改同一个列表。',
            presentation: { 'en-US': { analysis: 'Both rotations mutate the same list.' } },
          },
        },
      ],
    },
    ['两个变量始终引用同一个列表。', 'Both names refer to one list.'],
    {
      kind: 'parts',
      parts: { a: { selectedOptionIds: ['A'] }, b: { blanks: { xs: '[8, 2, 5]', same: 'True' } } },
    },
    {
      kind: 'parts',
      parts: { a: { selectedOptionIds: ['B'] }, b: { blanks: { xs: '[5, 8, 2]', same: 'False' } } },
    },
    '请追踪两次调用对共享列表的修改。',
  );
  return { problems, history, hidden };
}

// Pick one saved example per question. The reader measures these same records
// while editing, so switching views doesn't replace the document or its layout.
export function buildSubmission(
  problems: LocalProblem[],
  history: Map<string, LocalProblemAttempt[]>,
  now: number,
) {
  const earlier = new Set([
    'handwriting-qa-single-choice',
    'handwriting-qa-code-slots',
    'handwriting-qa-table',
    'handwriting-qa-mixed-parts',
    'word-bank-alias',
    'word-bank-slice',
    'word-bank-debug',
  ]);
  function add(problemId: string, answer: LocalProblemAttempt['answer'], feedback: string) {
    history.set(problemId, [
      {
        problemId,
        id: 'example-' + problemId + '-1',
        kind: 'submit',
        status: 'passed',
        score: 1,
        answer,
        result: { feedback },
        createdAt: now,
        updatedAt: now,
      },
    ]);
  }
  add(
    'word-bank-memory',
    { kind: 'blanks', blanks: { a: 'id1', items: 'id1', last: 'id4', count: '1' } },
    '两个变量都指向同一个列表，追加元素后引用不变。',
  );
  add(
    'word-bank-open',
    { kind: 'text', text: '为什么列表切片后，修改内层列表还会影响原列表？' },
    '问题很具体。可以用一个嵌套列表对比浅拷贝和深拷贝。',
  );
  const attempts = new Map<string, LocalProblemAttempt>();
  for (const { id } of problems) {
    const record = history.get(id)?.[earlier.has(id) ? 1 : 0];
    if (!record) throw new Error('缺少交卷示例 ' + id);
    attempts.set(id, record);
  }
  return attempts;
}
