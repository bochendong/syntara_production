import type { LocalProblemAnswer } from '../data/local-problem-grading';
import type { LocalPartAnswer } from '../data/multipart-problem';
import type { LocalProblemAttempt } from '../domain/models';
import { tableCellKey } from '../../../../lib/problem-bank/table-problem';

function sample(
  answer: LocalProblemAnswer,
  score: number,
  feedback: string,
  detail: Record<string, unknown> = {},
) {
  return {
    answer,
    score,
    status: score === 1 ? 'passed' : score === 0 ? 'failed' : 'partial',
    result: { feedback, ...detail },
  };
}

type Sample = ReturnType<typeof sample>;
type Pair = [Sample, Sample];

function text(answer: string, score: number, feedback: string) {
  return sample({ kind: 'text', text: answer }, score, feedback);
}

function choice(ids: string[], score: number, feedback: string) {
  return sample({ kind: 'choice', selectedOptionIds: ids }, score, feedback);
}

function table(rows: string[], column: string, values: string[], score: number, feedback: string) {
  const cells = Object.fromEntries(rows.map((id, i) => [tableCellKey(id, column), values[i]]));
  return sample({ kind: 'table', cells }, score, feedback);
}

function program(
  code: string,
  feedback: string,
  failure?: { description: string; actual: string },
) {
  return sample({ kind: 'code', code }, failure ? 0.5 : 1, feedback, {
    publicSummary: { passed: failure ? 1 : 2, total: 2 },
    caseResults: failure ? [{ ...failure, id: 'mixed', passed: false }] : [],
  });
}

// Both multipart fixtures have equal weights. Reuse the actual individual
// submissions so the displayed answers, case summaries and totals agree.
function multipart(parts: Record<string, Pair>): Pair {
  function take(index: 0 | 1) {
    const entries = Object.entries(parts).map(([label, pair]) => ({ label, ...pair[index] }));
    const answers: Record<string, LocalPartAnswer> = {};
    for (const { label, answer } of entries) {
      if (answer.kind === 'parts') throw new Error('示例小问不能再包含小问');
      const { kind: _kind, ...fields } = answer;
      answers[label] = fields;
    }
    const score = entries.reduce((sum, part) => sum + part.score, 0) / entries.length;
    const passed = entries.filter((part) => part.status === 'passed').length;
    return sample(
      { kind: 'parts', parts: answers },
      score,
      '通过 ' + passed + ' / ' + entries.length + ' 个小问。',
      {
        parts: entries.map(({ label, status, score, result }) => ({
          label,
          status,
          score,
          ...result,
        })),
      },
    );
  }
  return [take(0), take(1)];
}

/** Offline examples for the Word QA page only. The live practice store starts empty. */
export function buildWordPreviewHistory(now: number) {
  const single: Pair = [
    choice(['B'], 0, '只算了 $2\\cdot 3$，还需要加上常数项。'),
    choice(['C'], 1, '代入 $x=3$，得到 $2\\cdot 3+1=7$。'),
  ];
  const inline: Pair = [
    sample(
      { kind: 'blanks', blanks: { value: '9', derivative: '2x', slope: '2' } },
      2 / 3,
      '前两空正确。第三空要把 $x=2$ 代入导函数。',
    ),
    sample(
      { kind: 'blanks', blanks: { value: '9', derivative: '2x', slope: '4' } },
      1,
      '三空都正确。导函数为 $2x$，在 $x=2$ 处的斜率为 $4$。',
    ),
  ];
  const integral: Pair = [
    text('$[x^3]_0^2=8$', 0.5, '漏掉了常数项 $1$ 的积分。'),
    text('$\\int_0^2(3x^2+1)\\,dx=[x^3+x]_0^2=8+2=10$', 1, '原函数和上下限代入均正确。'),
  ];
  const explanation: Pair = [
    text('不同的输入会得到不同的输出。', 0.5, '定义正确，还需要分别举出单射和非单射的例子。'),
    text(
      '不同输入对应不同输出。实数集上 $f(x)=2x$ 是单射，而 $g(x)=x^2$ 满足 $g(-1)=g(1)$，所以不是单射。',
      1,
      '两个例子都符合定义，反例给出了不同的输入。',
    ),
  ];
  const outputRows = ['r1', 'r2', 'r3', 'r4'];
  const outputs: Pair = [
    table(
      outputRows,
      'output',
      ['4', '9', '8', 'ERROR'],
      0.75,
      '第 3 行只修改列表，没有打印结果。',
    ),
    table(
      outputRows,
      'output',
      ['4', '9', 'NOTHING', 'ERROR'],
      1,
      '四行都正确。每行独立执行，所以第 4 行访问下标 3 时越界。',
    ),
  ];
  const even =
    'def count_even(numbers: list[int]) -> int:\n    count = 0\n    for number in numbers:\n        if number % 2 == 0:\n            count += 1\n    return count';
  const slots: Pair = [
    program(even.replace('== 0', '== 1'), '当前条件统计了奇数。零也应当计入偶数。', {
      description: 'count_even([1, 2, 3, 4, 0])，预期 3',
      actual: '2',
    }),
    program(even, '取余条件正确，混合列表和空列表都通过了测试。'),
  ];
  const positive = 'def sum_positive(numbers: list[int]) -> int:\n    return ';
  const pairs: Record<string, Pair> = {
    single: [
      text('两个函数都是单射，所以复合后也是单射。', 0, '需要从复合函数的输出相等推出输入相等。'),
      text(
        '设 $g(f(x))=g(f(y))$。由 $g$ 的单射性得 $f(x)=f(y)$，再由 $f$ 的单射性得 $x=y$。',
        1,
        '正确地依次应用了两个函数的单射性。',
      ),
    ],
    parts: multipart({
      i: [
        text('不是，$f(1)=f(-1)=1$。', 1, '反例正确。'),
        text('不是，两个不同的输入 $1,-1$ 的函数值相等。', 1, '已给出两个不同的原像。'),
      ],
      ii: [
        text('$x^2=y^2$，所以 $x=y$。', 0.5, '还要说明为何可以排除异号的情形。'),
        text(
          '设 $x,y\\ge 0$ 且 $x^2=y^2$。两边取非负平方根，得到 $x=y$。',
          1,
          '使用了非负定义域的限制。',
        ),
      ],
    }),
    'short-answer': explanation,
    calculation: integral,
    'single-choice': single,
    'multiple-choice': [
      choice(['A'], 0.5, '还漏选了一个在实数集上严格递增的函数。'),
      choice(['A', 'C'], 1, '一次函数和立方函数都严格递增。'),
    ],
    'true-false': [
      choice(['A'], 0, '想一想绝对值函数在原点的左右导数。'),
      choice(['B'], 1, '$f(x)=|x|$ 在原点连续，但左右导数不同。'),
    ],
    'fill-inline': inline,
    'fill-figure': [
      sample({ kind: 'blanks', blanks: { output: '5' } }, 0, '流程图中的运算是乘以 2。'),
      sample({ kind: 'blanks', blanks: { output: '6' } }, 1, '将输入值 3 乘以 2，输出为 6。'),
    ],
    code: [
      program(positive + 'sum(numbers)', '负数也被计入了总和。请先筛选正数。', {
        description: 'sum_positive([-2, 3, 0, 5])，预期 8',
        actual: '6',
      }),
      program(positive + 'sum(n for n in numbers if n > 0)', '只累加正数，空列表的结果也正确。'),
    ],
    'code-slots': slots,
    table: outputs,
    'mixed-parts': multipart({
      a: [single[1], single[1]],
      b: inline,
      c: integral,
      d: [explanation[1], explanation[1]],
      e: outputs,
      f: slots,
      g: [
        text('偶数乘以偶数还是偶数。', 0, '请用偶数的定义写出证明。'),
        text(
          '设 $n=2k$，其中 $k$ 是整数。则 $n^2=2(2k^2)$，所以 $n^2$ 是偶数。',
          1,
          '已将平方写成 2 与整数的乘积。',
        ),
      ],
    }),
  };
  const history = new Map<string, LocalProblemAttempt[]>();
  function add(problemId: string, [first, second]: Pair) {
    const correctedAt = now - (30 + history.size * 15) * 60_000;
    history.set(
      problemId,
      [second, first].map((item, i) => {
        const at = correctedAt - i * 7 * 60_000;
        return {
          ...item,
          id: 'example-' + problemId + '-' + (2 - i),
          problemId,
          kind: 'submit',
          createdAt: at,
          updatedAt: at,
        };
      }),
    );
  }
  const rows = ['a', 'b', 'c', 'd'];
  add('word-table-signs', [
    table(
      rows,
      'value',
      ['4', '-5', '-1', '4'],
      0.5,
      'a 行先计算幂，再取负。b 行的整除结果向下取整。',
    ),
    table(
      rows,
      'value',
      ['-4', '-6', '-1', '4'],
      1,
      '四行都正确。括号改变了幂运算的底数，17 除以 −3 向下取整得到 −6。',
    ),
  ]);
  for (const [id, pair] of Object.entries(pairs)) add('handwriting-qa-' + id, pair);
  return history;
}
