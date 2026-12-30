import type {
  NotebookProblemGrading,
  NotebookProblemPublicContent,
} from '../../../../lib/problem-bank/schema';
import type { LocalProblem } from '../domain/models';

type PreviewDefaults = Omit<LocalProblem, 'id' | 'title' | 'type' | 'publicContent' | 'grading'>;

type PreviewFixture = {
  id: string;
  title: string;
  publicContent: NotebookProblemPublicContent;
  grading: NotebookProblemGrading;
};

const figure = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="240" viewBox="0 0 720 240"><rect width="720" height="240" rx="20" fill="#f5f7fc"/><g fill="none" stroke="#415478" stroke-width="3"><rect x="60" y="75" width="160" height="90" rx="14"/><rect x="280" y="75" width="160" height="90" rx="14"/><rect x="500" y="75" width="160" height="90" rx="14"/><path d="M220 120h60m-12-9 12 9-12 9M440 120h60m-12-9 12 9-12 9"/></g><g fill="#172b50" font-family="sans-serif" font-size="26" text-anchor="middle"><text x="140" y="130">x = 3</text><text x="360" y="130">× 2</text><text x="580" y="130">[1]</text><text x="360" y="45">f(x) = 2x</text></g></svg>',
)}`;

export const problemPreviewFixtures: PreviewFixture[] = [
  {
    id: 'short-answer',
    title: '简答题 · 解释单射',
    publicContent: {
      type: 'short_answer',
      translations: {
        'en-US': {
          stem: 'Explain in your own words what makes a function injective. Give one injective and one non-injective example. You may use text, equations, pictures or handwriting.',
        },
      },
      stem: '用自己的话解释函数的「单射」性质，并给出一个单射和一个非单射的例子。可以使用文字、公式、图片或手写。',
    },
    grading: {
      presentation: {
        'en-US': {
          analysis:
            'If $2a=2b$, dividing by $2$ gives $a=b$. To disprove injectivity, find two distinct inputs with the same output.',
          referenceAnswer:
            'An injective function maps distinct inputs to distinct outputs. On the real numbers, $f(x)=2x$ is injective, but $g(x)=x^2$ is not because $g(1)=g(-1)=1$.',
        },
      },
      type: 'short_answer',
      referenceAnswer:
        '单射把不同的输入映射到不同的输出。在实数集上，$f(x)=2x$ 是单射，$g(x)=x^2$ 不是单射，因为 $g(1)=g(-1)=1$。',
      analysis:
        '证明单射时，取任意两个输入 $a,b$。若 $2a=2b$，两边除以 $2$ 就得到 $a=b$。否定单射只需找出一对不同的输入，使它们的输出相同。',
      rubric: '定义正确，两个例子正确，并说明非单射例子中不同输入产生相同输出。',
    },
  },
  {
    id: 'calculation',
    title: '计算题 · 定积分',
    publicContent: {
      type: 'calculation',
      translations: {
        'en-US': {
          stem: 'Evaluate $\\displaystyle\\int_0^2(3x^2+1)\\,dx$. Show your work and give the final result.',
        },
      },
      stem: '计算定积分 $\\displaystyle\\int_0^2(3x^2+1)\\,dx$。请给出计算过程与最终结果。',
      showWork: true,
    },
    grading: {
      presentation: {
        'en-US': {
          analysis:
            'An antiderivative is $F(x)=x^3+x$. The fundamental theorem of calculus gives $F(2)-F(0)=(8+2)-(0+0)=10$.',
        },
      },
      type: 'calculation',
      referenceAnswer: '10',
      acceptedForms: ['10', '10.0'],
      tolerance: 0.001,
      analysis:
        '分别对两项积分，得到原函数 $F(x)=x^3+x$。由微积分基本定理，积分值为 $F(2)-F(0)=(8+2)-(0+0)=10$。',
    },
  },
  {
    id: 'single-choice',
    title: '单选题 · 函数值',
    publicContent: {
      type: 'choice',
      translations: { 'en-US': { stem: 'Let $f(x)=2x+1$. What is $f(3)$?' } },
      stem: '设 $f(x)=2x+1$，则 $f(3)$ 等于多少？',
      selectionMode: 'single',
      options: [
        { id: 'A', label: '$5$' },
        { id: 'B', label: '$6$' },
        { id: 'C', label: '$7$' },
        { id: 'D', label: '$8$' },
      ],
    },
    grading: {
      presentation: { 'en-US': { analysis: '$f(3)=2\\cdot3+1=7$.' } },
      type: 'choice',
      correctOptionIds: ['C'],
      analysis: '$f(3)=2\\cdot3+1=7$。',
    },
  },
  {
    id: 'multiple-choice',
    title: '多选题 · 单射函数',
    publicContent: {
      type: 'choice',
      translations: {
        'en-US': { stem: 'Each function has domain $\\mathbb R$. Select all injective functions.' },
      },
      stem: '以下函数的定义域均为 $\\mathbb R$。选择所有单射函数。',
      selectionMode: 'multiple',
      options: [
        { id: 'A', label: '$f(x)=2x+1$' },
        { id: 'B', label: '$f(x)=x^2$' },
        { id: 'C', label: '$f(x)=x^3$' },
        { id: 'D', label: '$f(x)=\\sin x$' },
      ],
    },
    grading: {
      presentation: {
        'en-US': {
          analysis:
            'A and C are strictly increasing. B gives the same value at $-1$ and $1$, and D gives the same value at $0$ and $\\pi$.',
        },
      },
      type: 'choice',
      correctOptionIds: ['A', 'C'],
      analysis:
        'A 中的一次函数和 C 中的立方函数在实数集上严格递增，因此都是单射。B 中 $(-1)^2=1^2$，D 中 $\\sin 0=\\sin\\pi=0$，各有两个不同的输入得到相同输出。',
    },
  },
  {
    id: 'true-false',
    title: '判断题 · 连续与可导',
    publicContent: {
      type: 'choice',
      translations: {
        'en-US': {
          stem: 'True or false? Every function that is continuous at a point is differentiable there.',
          options: [
            { id: 'A', label: 'True' },
            { id: 'B', label: 'False' },
          ],
        },
      },
      stem: '判断：函数在一点连续，则它在该点一定可导。',
      selectionMode: 'single',
      options: [
        { id: 'A', label: '正确' },
        { id: 'B', label: '错误' },
      ],
    },
    grading: {
      presentation: {
        'en-US': {
          analysis:
            'The function $f(x)=|x|$ is continuous at $0$, but its left and right derivatives are $-1$ and $1$.',
        },
      },
      type: 'choice',
      correctOptionIds: ['B'],
      analysis:
        '取 $f(x)=|x|$。当 $x$ 趋近于 $0$ 时，$|x|$ 趋近于 $f(0)=0$，所以函数在该点连续。但它的左导数为 $-1$，右导数为 $1$，两者不相等，因此不可导。',
    },
  },
  {
    id: 'fill-inline',
    title: '填空题 · 行内多空',
    publicContent: {
      type: 'fill_blank',
      blankLayout: 'inline',
      translations: {
        'en-US': {
          stemTemplate:
            "Let $f(x)=x^2$. Then $f(3)=$ {{value}}, the derivative is $f'(x)=$ {{derivative}}, and $f'(2)=$ {{slope}}.",
        },
      },
      stemTemplate:
        "设 $f(x)=x^2$。则 $f(3)=$ {{value}}，导函数 $f'(x)=$ {{derivative}}，且 $f'(2)=$ {{slope}}。",
      blanks: [
        { id: 'value', placeholder: '函数值', answerKind: 'number' },
        { id: 'derivative', placeholder: '导函数', answerKind: 'math_expression' },
        { id: 'slope', placeholder: '斜率', answerKind: 'number' },
      ],
    },
    grading: {
      presentation: {
        'en-US': {
          analysis:
            "Substitute $3$ to get $f(3)=9$. The power rule gives $f'(x)=2x$, so $f'(2)=4$.",
        },
      },
      type: 'fill_blank',
      blanks: [
        { id: 'value', acceptedAnswers: ['9'], caseSensitive: false },
        { id: 'derivative', acceptedAnswers: ['2x', '2*x'], caseSensitive: false },
        { id: 'slope', acceptedAnswers: ['4'], caseSensitive: false },
      ],
      analysis:
        "将 $3$ 代入原函数得 $f(3)=3^2=9$。用幂函数求导法则得到 $f'(x)=2x$，再将 $2$ 代入导函数得 $f'(2)=2\\cdot 2=4$。",
    },
  },
  {
    id: 'fill-figure',
    title: '填空题 · 看图填写',
    publicContent: {
      type: 'fill_blank',
      blankLayout: 'figure',
      translations: {
        'en-US': {
          stemTemplate: 'Use the diagram to fill in the result at [1].',
          assetTexts: [
            {
              id: 'function-flow',
              alt: 'Multiply the input x = 3 by 2 and enter the result in box 1.',
            },
          ],
        },
      },
      stemTemplate: '根据下图的函数流程，填写编号 [1] 处的结果。',
      assets: {
        images: [
          {
            id: 'function-flow',
            src: figure,
            width: 720,
            height: 240,
            alt: '输入 x=3，乘以 2，输出为编号 1 的空格',
            role: 'question',
          },
        ],
      },
      blanks: [
        {
          id: 'output',
          placeholder: '[1] 的值',
          answerKind: 'number',
          figurePosition: {
            imageId: 'function-flow',
            centerX: 580 / 720,
            centerY: 120 / 240,
            width: 120 / 720,
          },
        },
      ],
    },
    grading: {
      presentation: {
        'en-US': {
          analysis: 'Follow the arrows. Multiplying the input by $2$ gives $3\\times 2=6$.',
        },
      },
      type: 'fill_blank',
      blanks: [{ id: 'output', acceptedAnswers: ['6'], caseSensitive: false }],
      analysis: '沿箭头从左往右读，输入是 $3$，中间的运算是乘以 $2$，所以输出 $3\\times 2=6$。',
    },
  },
  {
    id: 'code',
    title: '代码题 · 完整函数',
    publicContent: {
      type: 'code',
      translations: {
        'en-US': {
          stem: 'Implement `sum_positive(numbers)` to return the sum of the positive integers in the list. Return `0` for an empty list. Leave the input list unchanged.',
          constraints: ['Return an integer. Do not print the result.'],
        },
      },
      stem: '实现 `sum_positive(numbers)`，返回列表中所有正数的和。空列表返回 `0`，并且不要修改输入列表。',
      language: 'python',
      starterCode:
        'def sum_positive(numbers: list[int]) -> int:\n    """Return the sum of positive numbers in numbers."""\n    # 在这里完成函数\n    pass\n',
      functionSignature: 'sum_positive(numbers: list[int]) -> int',
      constraints: ['输入为整数列表。', '函数应返回整数，不需要 print。'],
      publicTests: [
        {
          id: 'mixed',
          expression: 'sum_positive([-2, 3, 0, 5])',
          expected: '8',
          description: '包含正数、负数与零',
        },
        { id: 'empty', expression: 'sum_positive([])', expected: '0', description: '空列表' },
      ],
      sampleIO: [{ input: '[-2, 3, 0, 5]', output: '8', explanation: '只累加 3 与 5。' }],
      secretConfigPresent: false,
    },
    grading: {
      type: 'code',
      solutionCode:
        'def sum_positive(numbers: list[int]) -> int:\n    return sum(number for number in numbers if number > 0)\n',
      publishRequirementsMet: false,
      analysis:
        '条件 `number > 0` 只保留正数。对样例中的 `3` 和 `5` 求和得到 `8`。如果列表为空或没有正数，`sum` 就返回 `0`。整个过程只读取原列表。',
    },
  },
  {
    id: 'code-slots',
    title: '代码补全 · 固定代码与空位',
    publicContent: {
      type: 'code',
      translations: {
        'en-US': {
          stem: 'Complete `count_even(numbers)` to return the number of even integers in the list. Edit only the highlighted blanks.',
          constraints: ['Keep the loop and return statement.'],
        },
      },
      stem: '补全 `count_even(numbers)`，返回列表中偶数的个数。只需编辑高亮空位。',
      language: 'python',
      template:
        'def count_even(numbers: list[int]) -> int:\n    count = 0\n    for number in numbers:\n        if {{condition}}:\n            {{increment}}\n    return count\n',
      slots: [
        { id: 'condition', kind: 'expr', placeholder: '判断 number 为偶数', hint: '使用取余运算' },
        { id: 'increment', kind: 'line', placeholder: '更新 count' },
      ],
      constraints: ['保留已有循环和返回语句。'],
      publicTests: [
        {
          id: 'mixed',
          expression: 'count_even([1, 2, 3, 4, 0])',
          expected: '3',
          description: '零也是偶数',
        },
        { id: 'empty', expression: 'count_even([])', expected: '0', description: '空列表' },
      ],
      sampleIO: [],
      secretConfigPresent: false,
    },
    grading: {
      type: 'code',
      solutionSlots: { condition: 'number % 2 == 0', increment: 'count += 1' },
      solutionCode:
        'def count_even(numbers: list[int]) -> int:\n    count = 0\n    for number in numbers:\n        if number % 2 == 0:\n            count += 1\n    return count\n',
      publishRequirementsMet: false,
      analysis:
        '用 `number % 2 == 0` 检查取余结果。每遇到一个偶数就执行一次 `count += 1`。样例中的 `2`、`4` 和 `0` 都满足条件，所以循环结束后返回 `3`。',
    },
  },
  {
    id: 'table',
    title: '表格题 · Python 输出追踪',
    publicContent: {
      type: 'table',
      translations: {
        'en-US': {
          stem: 'Run each row independently and enter the output. Write `ERROR` if an error occurs or `NOTHING` if there is no output.',
          tableColumns: [
            { id: 'code', header: 'Code' },
            { id: 'output', header: 'Output' },
          ],
        },
      },
      stem: '各行代码独立运行，填写输出结果。如果发生错误，填写 `ERROR`；没有输出，填写 `NOTHING`。',
      setupCode: 'values = [2, 4, 6]',
      columns: [
        { id: 'code', header: '代码', role: 'given', cellKind: 'code' },
        { id: 'output', header: '输出', role: 'answer', cellKind: 'output' },
      ],
      rows: [
        { id: 'r1', cells: { code: 'print(values[1])' } },
        { id: 'r2', cells: { code: 'print(values[-1] + len(values))' } },
        { id: 'r3', cells: { code: 'values.append(8)' } },
        { id: 'r4', cells: { code: 'print(values[3])' } },
      ],
      quickAnswers: ['ERROR', 'NOTHING'],
      runnable: true,
    },
    grading: {
      presentation: {
        'en-US': {
          analysis:
            'Each row starts with `values = [2, 4, 6]`.\nRow 1 prints the second element, `4`.\nRow 2 prints `6 + 3`, which is `9`.\nRow 3 modifies the list without printing, so enter `NOTHING`.\nRow 4 uses the original list. Index `3` raises `IndexError`, so enter `ERROR`.',
        },
      },
      type: 'table',
      cells: ['4', '9', 'NOTHING', 'ERROR'].map((value, index) => ({
        rowId: `r${index + 1}`,
        colId: 'output',
        acceptedAnswers: [value],
        matcher: 'output',
      })),
      analysis: [
        '每行都从 `values = [2, 4, 6]` 开始。',
        '第 1 行的索引从零开始，`values[1]` 是第二个元素 `4`。',
        '第 2 行取最后一个元素 `6`，加上列表长度 `3`，得到 `9`。',
        '第 3 行的 `append` 只修改列表，没有打印内容，填 `NOTHING`。',
        '第 4 行仍使用原列表。索引 `3` 越界，会触发 `IndexError`，填 `ERROR`。',
      ].join('\n'),
    },
  },
];

/** Reuse the same type examples inside a mixed problem to review each subquestion layout. */
export function buildAdditionalPreviewProblems(
  common: PreviewDefaults,
  prefix: string,
): LocalProblem[] {
  const mixedIds = [
    'single-choice',
    'fill-inline',
    'calculation',
    'short-answer',
    'table',
    'code-slots',
  ];
  const mixedParts = mixedIds.map((id, index) => {
    const fixture = problemPreviewFixtures.find((item) => item.id === id)!;
    return {
      label: String.fromCharCode(97 + index),
      points: 5,
      content: fixture.publicContent,
      grading: fixture.grading,
    };
  });
  mixedParts.push({
    label: 'g',
    points: 5,
    content: {
      type: 'proof',
      stem: '证明：对于任意偶整数 $n$，$n^2$ 仍然是偶数。',
      translations: {
        'en-US': { stem: 'Prove that if $n$ is an even integer, then $n^2$ is even.' },
      },
    },
    grading: {
      type: 'proof',
      presentation: {
        'en-US': {
          referenceProof:
            'Since $n$ is even, $n=2k$ for some integer $k$. Then $n^2=2(2k^2)$, which is even because $2k^2$ is an integer.',
          analysis:
            'Express the square as twice an integer. Using an arbitrary integer $k$ covers positive and negative even integers as well as zero.',
        },
      },
      referenceProof:
        '因为 $n$ 是偶数，所以存在整数 $k$ 使 $n=2k$。于是 $n^2=(2k)^2=2(2k^2)$。由于 $2k^2$ 是整数，$n^2$ 是偶数。',
      analysis:
        '证明一个数是偶数，只需把它写成 $2$ 与某个整数的乘积。用任意整数 $k$ 表示偶数，可以同时覆盖正偶数、负偶数和零。',
    },
  });
  return [
    ...problemPreviewFixtures.map((fixture) => ({
      ...common,
      ...fixture,
      id: `${prefix}-${fixture.id}`,
      type: fixture.publicContent.type,
    })),
    {
      ...common,
      id: `${prefix}-mixed-parts`,
      title: '综合大题 · 全部小问题型',
      type: 'multipart',
      publicContent: {
        type: 'multipart',
        stem: '本题共七个小问。请分别作答，计算题和证明题需写出过程。',
        translations: {
          'en-US': {
            title: 'Mixed practice',
            stem: 'Answer all seven parts separately. Show your work for calculations and proofs.',
          },
        },
        parts: mixedParts.map(({ grading: _grading, ...part }) => part),
      },
      grading: {
        type: 'multipart',
        parts: mixedParts.map(({ label, grading }) => ({ label, grading })),
      },
    },
  ];
}

/** Local practice previews share their question IDs with the saved demo attempts. */
export function buildPreviewProblems(
  common: PreviewDefaults,
  fixturePrefix: string,
  { tablePreview, gradingCheck }: { tablePreview: boolean; gradingCheck: boolean },
): LocalProblem[] {
  const problems: LocalProblem[] = [
    {
      ...common,
      id: `${fixturePrefix}-single`,
      title: '单题 · 手写证明',
      type: gradingCheck ? 'short_answer' : 'proof',
      publicContent: {
        type: gradingCheck ? 'short_answer' : 'proof',
        translations: gradingCheck
          ? undefined
          : {
              'en-US': {
                stem: 'Prove that if $f:A \\to B$ and $g:B \\to C$ are injective, then $g \\circ f$ is injective.',
              },
            },
        stem: gradingCheck
          ? '计算 $2+2$，只写出结果。'
          : '证明：若 $f:A \\to B$ 与 $g:B \\to C$ 都是单射，则 $g \\circ f$ 也是单射。',
      },
      grading: gradingCheck
        ? { referenceAnswer: '4', points: 5 }
        : {
            type: 'proof',
            presentation: {
              'en-US': {
                referenceProof:
                  'Let $x_1,x_2\\in A$ satisfy $g(f(x_1))=g(f(x_2))$. Since $g$ is injective, $f(x_1)=f(x_2)$. Injectivity of $f$ gives $x_1=x_2$, as required.',
                analysis:
                  'Apply the definition of injectivity first to the outer function and then to the inner function.',
              },
            },
            referenceProof:
              '设 $x_1,x_2\\in A$ 且 $(g\\circ f)(x_1)=(g\\circ f)(x_2)$。由于 $g$ 是单射，得 $f(x_1)=f(x_2)$。再由 $f$ 的单射性，得 $x_1=x_2$。因此 $g\\circ f$ 是单射。',
            analysis:
              '单射的判定条件是输出相同必有输入相同。把复合函数展开为 $g(f(x))$，从最外层的 $g$ 开始逆推，再对内层的 $f$ 使用同一条件。',
          },
    },
    {
      ...common,
      id: `${fixturePrefix}-parts`,
      title: '小问 · 手写解答',
      type: 'multipart',
      publicContent: {
        type: 'multipart',
        stem: '设 $f(x)=x^2$。请回答下面各问。',
        translations: { 'en-US': { stem: 'Let $f(x)=x^2$. Answer the following questions.' } },
        parts: [
          {
            label: 'i',
            type: 'short_answer',
            points: 5,
            prompt: '在实数集上，$f$ 是单射吗？说明理由。',
            content: {
              type: 'short_answer',
              stem: '在实数集上是单射吗？',
              translations: { 'en-US': { stem: 'Is $f$ injective on the real numbers? Explain.' } },
            },
          },
          {
            label: 'ii',
            type: gradingCheck ? 'short_answer' : 'proof',
            points: 5,
            prompt: gradingCheck
              ? '计算 $2+2$，只写出结果。'
              : '限制定义域为非负实数后，证明 $f$ 是单射。',
            content: {
              type: gradingCheck ? 'short_answer' : 'proof',
              translations: gradingCheck
                ? undefined
                : {
                    'en-US': {
                      stem: 'Prove that $f$ is injective on the nonnegative real numbers.',
                    },
                  },
              stem: gradingCheck
                ? '计算 $2+2$，只写出结果。'
                : '限制定义域为非负实数后，证明 $f$ 是单射。',
            },
          },
        ],
      },
      grading: {
        type: 'multipart',
        parts: [
          {
            label: 'i',
            grading: {
              type: 'short_answer',
              referenceAnswer: '不是。$1$ 和 $-1$ 不同，但 $f(1)=f(-1)=1$。',
              presentation: {
                'en-US': {
                  referenceAnswer: 'No. The inputs $1$ and $-1$ are distinct, but $f(1)=f(-1)=1$.',
                  analysis: 'For any $a>0$, the distinct inputs $a$ and $-a$ have the same square.',
                },
              },
              analysis:
                '平方会消去符号，所以对任意 $a>0$ 都有 $f(a)=f(-a)$。这两个不同的输入均在实数定义域内，构成反例。',
            },
          },
          {
            label: 'ii',
            grading: gradingCheck
              ? { type: 'short_answer', referenceAnswer: '4' }
              : {
                  type: 'proof',
                  presentation: {
                    'en-US': {
                      referenceProof:
                        'If $x,y\\ge 0$ and $x^2=y^2$, then $x=\\sqrt{x^2}=\\sqrt{y^2}=y$. Thus the restriction is injective.',
                      analysis:
                        'Use $\\sqrt{x^2}=|x|$ and the fact that both inputs are nonnegative.',
                    },
                  },
                  referenceProof:
                    '若 $x,y\\ge 0$ 且 $x^2=y^2$，则 $x=\\sqrt{x^2}=\\sqrt{y^2}=y$。因此 $f$ 限制在非负实数上是单射。',
                  analysis:
                    '关键是 $\\sqrt{x^2}=|x|$。限制定义域后，$x$ 和 $y$ 都非负，可以直接去掉绝对值符号。',
                },
          },
        ],
      },
    },
  ];
  if (tablePreview) {
    problems.push({
      ...common,
      id: 'word-table-signs',
      title: 'Signs, division and remainder',
      type: 'table',
      publicContent: {
        type: 'table',
        stem: 'Evaluate each expression independently. Use Python floor division and remainder rules. Each row is worth 0.5 marks.',
        translations: {
          'zh-CN': {
            stem: '请独立计算每个表达式的值，遵循 Python 的向下取整除法与取余规则。每行 0.5 分。',
            tableColumns: [
              { id: 'expression', header: '表达式' },
              { id: 'value', header: '值' },
            ],
          },
        },
        columns: [
          { id: 'expression', role: 'given', cellKind: 'code', header: 'Expression' },
          { id: 'value', role: 'answer', cellKind: 'python_value', header: 'Value' },
        ],
        rows: ['-2 ** 2', '17 // -3', '17 % -3', '(-2) ** 2'].map((expression, index) => ({
          id: 'abcd'[index],
          cells: { expression },
        })),
      },
      grading: {
        type: 'table',
        cells: ['-4', '-6', '-1', '4'].map((value, index) => ({
          rowId: 'abcd'[index],
          colId: 'value',
          acceptedAnswers: [value],
          matcher: 'python_value',
        })),
        presentation: {
          'zh-CN': {
            analysis:
              '(a) 幂运算优先，所以 `-2 ** 2` 等于 `-(2 ** 2)`，结果为 `-4`。\n(b) $17/(-3)$ 向下取整为 $-6$。\n(c) 余数为 $17-(-3)(-6)=-1$，与除数同号。\n(d) 括号使 $-2$ 成为底数，所以 $(-2)^2=4$。',
          },
        },
        analysis: [
          '(a) Exponentiation comes first, so `-2 ** 2` means `-(2 ** 2)`, giving `-4`.',
          '(b) Floor division rounds $17/(-3)$ down to $-6$.',
          '(c) The remainder is $17-(-3)(-6)=-1$. It has the same sign as the divisor.',
          '(d) Parentheses make $-2$ the base, so $(-2)^2=4$.',
        ].join('\n'),
      },
    });
  }
  return [...problems, ...buildAdditionalPreviewProblems(common, fixturePrefix)];
}
