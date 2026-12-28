import type { LessonExercise, LessonRow } from './handout-exam';

// These lecture slides include their own answer choices or empty cells in
// the picture. Match the Word paragraph IDs, never a lecture or page number.
// Only the derived exercise changes. Its original anchor stays the draft key.
export function repairCalculus(rows: LessonRow[], exercise: LessonExercise, course: string): void {
  if (
    exercise.q ||
    exercise.inlineChoices ||
    exercise.options ||
    exercise.grid ||
    exercise.code !== undefined
  )
    return;
  const { start, end } = exercise;
  const anchor = rows[start]?.id?.toUpperCase();
  const last = end - 1;
  const picture = (row: number, id: string) =>
    rows[row]?.id?.toUpperCase() === id && rows[row].pictures.length === 1;

  if (course === 'MAT136') {
    if (
      anchor === '7CA70DC3' &&
      rows[last]?.id === '5B000035' &&
      rows[last].text.includes('\\frac{1}{n\\ln n}') &&
      exercise.answerText?.endsWith('因此级数发散。')
    ) {
      choice('', ['收敛', '发散'], 'B');
      exercise.label = '判断题';
    }
    // A statement immediately above the exercise is already visible on the
    // handout. Carry the verified text and any diagram into the expanded paper.
    const prior = rows[start - 1];
    if (
      (anchor === '5B000049' && picture(start - 1, '0F2B3D62')) ||
      (anchor === '5B00005A' &&
        prior?.id.toUpperCase() === '5B000059' &&
        (prior.transcribed || prior.pictures.length === 1) &&
        rows[start].text.includes('But why?')) ||
      (anchor === '328EC4DD' && prior?.id.toUpperCase() === '4A5AE6FB' && prior.transcribed)
    )
      exercise.contextRow = start - 1;
    return;
  }
  if (course !== 'MAT135') return;

  function choice(stem: string, labels: string[], answer: string) {
    exercise.inlineChoices = { stem, labels, answers: [answer] };
    exercise.analysis = exercise.analysis || exercise.answerText;
  }

  const reason = justifications[anchor];
  if (reason) {
    const [rowId, prompt, value, proof] = reason;
    if (
      last === start + 1 &&
      rows[last]?.id === rowId &&
      rows[last].text === prompt &&
      exercise.answerText?.startsWith(value + '。') &&
      exercise.answerText.includes(proof)
    ) {
      const definition = prompt.includes('函数定义');
      classifications(
        exercise,
        [definition ? '函数定义' : '判断正误'],
        definition ? ['符合', '不符合'] : ['正确', '错误'],
        [value],
      );
      exercise.requireReason = true;
    }
    return;
  }

  switch (anchor) {
    case '68C085EC':
      inverseTable(rows, exercise);
      break;
    case '2BF34C92':
      if (
        rows[start + 1]?.id === '49C78879' &&
        rows[start + 1].text === '$f(x)=\\frac{{x}^{3}-4x}{{x}^{2}+5}$' &&
        rows[last]?.text === '是偶函数、奇函数还是两者都不是。' &&
        exercise.answerText?.endsWith('所以 $f$ 是奇函数。')
      ) {
        choice('', ['偶函数', '奇函数', '两者都不是'], 'B');
        exercise.label = '单选题';
      }
      break;
    case '284DDF93':
      if (
        rows[start].text.includes('比 $g$ 更陡，哪一个导数更小？') &&
        exercise.answerText?.includes("$f'(a)<g'(a)$")
      ) {
        choice('', ["$f'(a)$", "$g'(a)$"], 'A');
        exercise.label = '单选题';
      }
      break;
    case '3C9D30B8':
      if (
        rows[start].text.endsWith('应让输入朝哪个方向变化？') &&
        exercise.answerText === '向较大的方向移动。'
      ) {
        choice('', ['较大的方向', '较小的方向'], 'A');
        exercise.label = '单选题';
      }
      break;
    case '2A103449':
      if (
        rows[last]?.text === "若某区间内 ${f}'(x)>0$，函数在该区间呈何种变化趋势？" &&
        exercise.answerText === '函数在该区间严格递增。'
      ) {
        choice('', ['递增', '递减'], 'A');
        exercise.label = '单选题';
      }
      break;
    case '334F1D32':
      if (
        rows[last]?.text === '图像上的平均变化率和瞬时变化率分别对应哪一种直线的斜率？' &&
        exercise.answerText === '平均变化率对应割线斜率；瞬时变化率对应切线斜率。'
      )
        classifications(exercise, ['平均变化率', '瞬时变化率'], ['割线', '切线'], ['割线', '切线']);
      break;
    // Restore the author's line breaks between independent limits and
    // before the last term of the product rule on a narrow sheet.
    case '07E06E26':
    case '771A9E29':
      if (exercise.answerText)
        exercise.answerText = exercise.answerText.replace(
          /\$\$\n([\s\S]*?)\n\$\$/g,
          (display: string, body: string) => {
            const lines = body.split(/,\\quad\n|\n(?=\+\[f\()/);
            if (lines.length === 1) return display;
            return ['$$', '\\begin{gathered}', lines.join(' \\\\\n'), '\\end{gathered}', '$$'].join(
              '\n',
            );
          },
        );
      break;
    // UTM 01. The example and self-check use the same vertical-line test.
    case '5E49CF63':
    case '0947A4E8':
      if (!picture(last, anchor === '5E49CF63' ? '9DABB681' : '4E4BD81E')) return;
      exercise.crop = {
        row: last,
        x: 0,
        y: 212,
        width: 873,
        height: 253,
        fullWidth: 873,
        fullHeight: 655,
      };
      choice(
        '图像 A、B、C 中，哪些通过垂直线检验？',
        ['A only', 'A and B', 'C only', 'A and C', 'All three'],
        'D',
      );
      break;
    // UTM 02. Keep the drawing grid alongside the seven editable blanks.
    case '54EB3350':
      if (!picture(last, '54EB3350')) return;
      exercise.keepPrompt = true;
      exercise.crop = {
        row: last,
        x: 260,
        y: 336,
        width: 369,
        height: 301,
        fullWidth: 892,
        fullHeight: 669,
      };
      exercise.grid = {
        template: [
          'The absolute value function $f(x)=|x|$ is a piecewise-defined function.',
          'Fill in the blanks, then sketch the graph of $f$.',
          '',
          '$|3|=$ {{1}}   $|-3|=$ {{2}}   $|0|=$ {{3}}',
          '$|x|=$ {{4}} if {{5}}',
          '$|x|=$ {{6}} if {{7}}',
        ].join('\n'),
        values: ['3', '3', '0', 'x', 'x ≥ 0', '−x', 'x < 0'],
      };
      exercise.analysis = exercise.analysis || exercise.answerText;
      break;
    // UTM 08. Retain all three statements, omitting the printed answer list.
    case '35F5FB0D':
      if (!picture(last, '284EF1E5')) return;
      exercise.crop = {
        row: last,
        x: 0,
        y: 90,
        width: 1260,
        height: 238,
        fullWidth: 1260,
        fullHeight: 945,
      };
      choice(
        '奇函数的导数关系',
        [
          'All are false',
          'I and III are true',
          'Only II is true',
          'Only III is true',
          'I and II are true',
        ],
        'D',
      );
      break;
    case '7536FDF3':
      if (!picture(last, '350A8118')) return;
      exercise.crop = {
        row: last,
        x: 505,
        y: 236,
        width: 690,
        height: 673,
        fullWidth: 1260,
        fullHeight: 945,
      };
      choice(
        "根据图像将 $f'(1), f'(2), f'(3), f'(4)$ 从小到大排列。",
        [
          "$f'(1)<f'(2)<f'(3)<f'(4)$",
          "$f'(2)<f'(3)<f'(4)<f'(1)$",
          "$f'(3)<f'(2)<f'(4)<f'(1)$",
          "$f'(3)<f'(2)<f'(1)<f'(4)$",
          'None of the above',
        ],
        'C',
      );
      break;
    case '1D9B4918':
      if (!picture(last, '123D4704')) return;
      exercise.keepPrompt = true;
      exercise.crop = {
        row: last,
        x: 450,
        y: 99,
        width: 805,
        height: 541,
        fullWidth: 1260,
        fullHeight: 945,
      };
      exercise.grid = {
        template: [
          '| $x$ | 0 | 1 | 2 | 3 | 4 | 5 | 6 |',
          '| --- | --- | --- | --- | --- | --- | --- | --- |',
          '| 连续 | {{1}} | {{2}} | {{3}} | {{4}} | {{5}} | {{6}} | {{7}} |',
          '| 可导 | {{8}} | {{9}} | {{10}} | {{11}} | {{12}} | {{13}} | {{14}} |',
        ].join('\n'),
        values: [
          ...['是', '是', '是', '是', '否', '是', '否'],
          ...['是', '否', '否', '是', '否', '否', '否'],
        ],
      };
      exercise.analysis = exercise.analysis || exercise.answerText;
      break;
    case '004D8E20':
      if (!picture(last, '1EB198E0')) return;
      exercise.crop = {
        row: last,
        x: 0,
        y: 90,
        width: 1260,
        height: 602,
        fullWidth: 1260,
        fullHeight: 945,
      };
      choice(
        rows[last - 1].text,
        ['A-1, B-2, C-3', 'A-2, B-1, C-3', 'A-1, B-3, C-2', 'A-2, B-3, C-1', 'A-3, B-2, C-1'],
        'D',
      );
      break;
    // UTSG 10. Use only the labelled graph, excluding an unrelated problem
    // and the instructor's worked hint from the left side of the slide.
    case '0926A1F9':
    case '7E464D26': {
      const reuse = anchor === '7E464D26';
      const row = reuse ? rows.findIndex((r) => r.id?.toUpperCase() === '3D2A8D9D') : last;
      if (!picture(row, '3D2A8D9D') || (reuse && row >= start)) return;
      if (reuse) {
        exercise.contextRow = row;
        exercise.contextInline = true;
      }
      exercise.crop = {
        row,
        x: 760,
        y: 128,
        width: 257,
        height: 261,
        fullWidth: 1043,
        fullHeight: 516,
      };
      break;
    }
  }
}

// The printed question is kept above the response. The answer cells only
// contain the controls, so selecting a result never duplicates the question.
function classifications(
  exercise: LessonExercise,
  statements: string[],
  options: string[],
  values: string[],
) {
  exercise.keepPrompt = true;
  exercise.label = options.length === 2 ? '判断题' : '分类题';
  exercise.choiceStatements = statements;
  exercise.statementOptions = options;
  exercise.grid = {
    template: statements.map((line, i) => '{{' + (i + 1) + '}} ' + line).join('\n'),
    values,
  };
  exercise.analysis ??= exercise.answerText;
}

const justifications: Record<string, [string, string, string, string]> = {
  '1E56F6C7': [
    '1390C78A',
    '若 $g(3)=4$ 且 $g(-3)=4$，这是否符合函数定义？为什么？',
    '符合',
    '两个不同的输入',
  ],
  '435A0E60': [
    '14DEA70D',
    '若 $h(3)=4$ 且 $h(3)=5$，这是否符合函数定义？为什么？',
    '不符合',
    '同时对应',
  ],
  '5C89F381': [
    '032F0E3C',
    '判断正误并说明理由。若 $f$ 在 $a$ 连续，则 $f$ 在 $a$ 可导。',
    '错误',
    '左右导数',
  ],
  '4AD958C6': [
    '0CBD6CA5',
    '判断正误并说明理由。若 $f$ 在 $a$ 不连续，则 $f$ 在 $a$ 不可导。',
    '正确',
    '逆否命题',
  ],
  '08878546': [
    '30B020FC',
    '判断正误并说明理由。若 $f$ 在 $a$ 不可导，则 $f$ 在 $a$ 不连续。',
    '错误',
    '但连续',
  ],
};

// This table asks for the inverse of the given distance data. Fix the
// order of the distances, but keep the corresponding times editable.
function inverseTable(rows: LessonRow[], exercise: LessonExercise) {
  const table = rows[exercise.end - 2];
  if (
    !table?.table ||
    table.tableAnchor !== '709379C4' ||
    rows[exercise.end - 1]?.text !== '写出反函数表格。' ||
    !exercise.answerText
  )
    return;
  const [intro, distance, time, note, ...other] = exercise.answerText.split('\n');
  const cells = (line: string) =>
    line
      ?.split('|')
      .slice(2, -1)
      .map((s) => s.trim());
  const [givenTimes, , givenDistances] = table.text.split('\n');
  const values = cells(time);
  if (
    !intro ||
    !note ||
    other.length ||
    !distance?.startsWith('| 距离 $s$') ||
    !time?.startsWith('| 时间 $d^{-1}(s)$') ||
    values.length !== 7 ||
    !values.every((value) => /^\d+(?:\.\d+)?$/.test(value)) ||
    cells(givenTimes)?.join('|') !== values.join('|') ||
    cells(givenDistances)?.join('|') !== cells(distance).join('|')
  )
    return;
  exercise.label = '表格题';
  exercise.keepPrompt = true;
  exercise.grid = {
    template: [
      distance,
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      '| 时间 $d^{-1}(s)$（分钟） | {{1}} | {{2}} | {{3}} | {{4}} | {{5}} | {{6}} | {{7}} |',
    ].join('\n'),
    values,
  };
  exercise.analysis = [intro.replace(/：$/, '。'), note].join('\n');
}

const convergenceScans: Record<string, [string, string]> = {
  '77D481B0': ['7AA90A17', 'A'],
  '2063F374': ['548D44FB', 'B'],
  '54D035F6': ['64ABB31E', 'A'],
  '7D5D076F': ['4084A45A', 'B'],
  '67146EFE': ['49499852', 'A'],
  '348B69E5': ['5603C4C3', 'A'],
};

// Called only after verifying the printed prompt fingerprint. Also require
// the verified solution scan or its exact paired text from the same edition.
export function applyCalculusScan(exercise: LessonExercise, id: string, rows: LessonRow[]) {
  const { start, end, answer } = exercise;
  if (
    !exercise.mapped ||
    exercise.q ||
    exercise.grid ||
    exercise.inlineChoices ||
    exercise.options ||
    exercise.code !== undefined ||
    end !== start + 1 ||
    rows[start]?.id !== id ||
    !answer ||
    answer[1] !== answer[0] + 1 ||
    exercise.analysis
  )
    return;
  const solution = rows[answer[0]];
  if (!solution?.text) return;
  if (
    id === '5661AAAC' &&
    rows[start].picture &&
    solution.transcribed &&
    solution.id === '2C7BE478' &&
    solution.text === '左上：C\n右上：A\n右下：B'
  ) {
    classifications(
      exercise,
      ['左上', '右上', '左下', '右下'],
      ['A', 'B', 'C', '无匹配'],
      ['C', 'A', '无匹配', 'B'],
    );
    exercise.converted = true;
    return;
  }
  const scan = convergenceScans[id];
  if (!scan || !solution.transcribed || solution.id !== scan[0] || exercise.answerText) return;
  exercise.label = '判断题';
  exercise.inlineChoices = {
    stem: '',
    labels: id === '348B69E5' ? ['收敛', '发散'] : ['Converges', 'Diverges'],
    answers: [scan[1]],
  };
  exercise.analysis = solution.text;
  exercise.converted = true;
}
