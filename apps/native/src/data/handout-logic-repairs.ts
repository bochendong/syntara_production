import type { LessonExercise, LessonRow } from './handout-exam';

function table(headers: string[], rows: string[][]) {
  return [headers, headers.map(() => '---'), ...rows]
    .map((row) => '| ' + row.join(' | ') + ' |')
    .join('\n');
}

function fields(question: string, statements: string[], values: string[], options?: string[]) {
  const lines = statements.map((statement, i) => statement + '  {{' + (i + 1) + '}}');
  return { template: [question, ...lines].join('\n\n'), values, statements, options };
}

// This example precedes the definition of informal notation. The original
// solution distinguishes only Official and Not Official. Preserve malformed
// expressions literally, including the unmatched closing parenthesis.
function formalNotation(prompt: string, key: string) {
  const [question, row, ...rest] = prompt.split('\n');
  const expressions = row?.split(/\s+/);
  if (
    question !== '按本讲的正式记法逐一判断下列式子是否合规，并说明不合规的原因。' ||
    rest.length ||
    expressions?.join(' ') !==
      '(P∨Q) (P→R) ~T∨T (X) ((S∧T)→(R∧Z)) ~(~P) (P→~Q) (P→~G) ((P→~(Q→Z))→R))' ||
    key !== '依次为合规、合规、不合规、不合规、合规、不合规、合规、不合规、不合规。'
  )
    return;
  const options = ['Official', 'Not Official'];
  return fields(
    question,
    expressions.map((formula) => '$' + formula.replaceAll('~', '∼') + '$'),
    key
      .slice(3, -1)
      .split('、')
      .map((value) => (value === '合规' ? options[0] : options[1])),
    options,
  );
}

// Each printed connective has its own column. Reproduce the given atom
// columns and transpose the answer's column strings into row-major order.
function truthTable(lines: string[], answer: string) {
  if (
    lines.length !== 2 ||
    lines[0] !== 'Complete the full truth-table. (4)' ||
    lines[1] !== String.raw`$\{P\lor ∼Q\to R,\space ∼(P\land Q\leftrightarrow R)\}$`
  )
    return;
  const columns = [...answer.matchAll(/为 ([TF]{8})(?=[，。])/g)].map((m) => m[1]);
  if (columns.join(',') !== 'FFTTFFTT,TTTTFFTT,TFTFTTTF,TTFFFFFF,TFFTFTFT,FTTFTFTF') return;
  const values: string[] = [];
  const rows = Array.from({ length: 8 }, (_, i) => {
    const [p, q, r] = [4, 2, 1].map((bit) => (i & bit ? 'F' : 'T'));
    const slot = (column: number) => '{{' + values.push(columns[column][i]) + '}}';
    return [p, q, r, p, slot(1), slot(0), q, slot(2), r, slot(5), p, slot(3), q, slot(4), r];
  });
  const headers = ['P', 'Q', 'R', 'P', '∨', '~', 'Q', '→', 'R', '~', '(P', '∧', 'Q', '↔', 'R)'];
  return { template: lines.join('\n') + '\n\n' + table(headers, rows), values };
}

function notation(lines: string[], answer: string) {
  const keys = answer.split('\n');
  if (
    lines.length !== 15 ||
    keys.length !== 7 ||
    !lines[0].endsWith('Circle your answer and state the main connector.')
  )
    return;
  const values: string[] = [];
  const body: string[][] = [];
  for (const [i, key] of keys.entries()) {
    const formula = lines[2 * i + 1];
    const match = /^([A-G])\. (?:(Official|Informal)，([↔∨→∧])|(Not Well-Formed))。$/.exec(key);
    if (
      !match ||
      match[1] !== String.fromCharCode(65 + i) ||
      !/^\$[^|]+\$$/.test(formula) ||
      lines[2 * i + 2] !== 'Official Informal Not Well-Formed'
    )
      return;
    // Do not give away which strings are ill-formed before revealing the key.
    body.push([
      match[1] + '. ' + formula,
      '{{' + values.push(match[2] ?? match[4]) + '}}',
      '{{' + values.push(match[3] ?? '—') + '}}',
    ]);
  }
  return {
    template: lines[0] + '\n\n' + table(['Sentence', 'Notation', 'Main connector'], body),
    values,
  };
}

function mathFields(id: string, lines: string[], answer: string) {
  if (
    id === '01387C4F' &&
    lines[0] ===
      'In each case, indicate whether the number on the left divides the number on the right.'
  ) {
    const parts = answer.replace(/。$/, '').split('，');
    if (parts.length !== 5 || lines.length !== parts.length + 1) return;
    const values: string[] = [];
    const template = [lines[0]];
    for (const [i, part] of parts.entries()) {
      const match = /^([−\d]+) ([∣∤]) (\d+)$/.exec(part);
      const item = lines[i + 1];
      if (!match || item.replace(/\s/g, '') !== match[1].replace('−', '-') + '__' + match[3])
        return;
      template.push(item.replace(/\s*__\s*/, ' {{' + values.push(match[2]) + '}} '));
    }
    return { template: template.join('\n\n'), values };
  }
  if (
    id === '0B2735D0' &&
    answer === '2' &&
    lines.length === 1 &&
    lines[0] ===
      '$' +
        '{\\left[3\\right]}_{5}+{\\left[4\\right]}_{5}={[\\_\\_]}_{5}$(enter an integer between 0 and 4)'
  ) {
    return {
      template: '$[3]_{5}+[4]_{5}=$ [{{1}}]₅ (enter an integer between 0 and 4)',
      values: [answer],
    };
  }
  const [heading, ...items] = lines;
  if (
    (id === '4147E723' || id === '7C961B6E' || id === '69CBD7E0') &&
    /^[真假](、[真假]){3}。$/.test(answer)
  ) {
    if (id === '4147E723' && items[0]?.includes('回答下列问题\n1. '))
      items.splice(0, 1, ...items[0].split('\n'));
    const title = id === '69CBD7E0' ? heading : items.shift();
    if (
      !title ||
      items.length !== 4 ||
      (id === '69CBD7E0' ? title !== 'True or False:' : !items.every((x) => x.endsWith('是否为真')))
    )
      return;
    return fields(title, items, answer.slice(0, -1).split('、'));
  }
  if (
    id === '11144080' &&
    heading === 'True or False:' &&
    items.length === 4 &&
    items[0].endsWith('The intersection of A and B is:') &&
    items[2].endsWith('The intersection of A and B is:') &&
    answer === '第一项为假，第二项为真。'
  ) {
    return fields(
      heading,
      [items[0] + ' ' + items[1], items[2] + ' ' + items[3]],
      ['False', 'True'],
    );
  }
  if (
    (id === '18E935F9' || id === '11B24272') &&
    items.length === 3 &&
    items[0].endsWith('True还是False？') &&
    answer === '第一式为 False，第二式为 True。'
  )
    return fields(items[0], items.slice(1), ['False', 'True']);
  if (
    id === '3CCCC301' &&
    items.length === 3 &&
    items.every((item) => item.startsWith('判断 ') && item.endsWith('相等')) &&
    answer === '三组都相等。'
  )
    return fields(
      heading,
      items.map((s) => s.replace('是会否相等', '是否相等')),
      ['相等', '相等', '相等'],
      ['相等', '不相等'],
    );
  if (id === '2D8261DF' && answer === '四种情况依次为真、真、真、假。') {
    const parts = items.flatMap((s) => s.split('\n'));
    if (parts.length === 7 && parts[0] === 'He will definitely die unless we operate')
      return fields(parts.slice(0, 3).join('\n'), parts.slice(3), ['真', '真', '真', '假']);
  }
  if (
    id === '542932CB' &&
    heading.includes('阿贝尔群') &&
    items.length === 3 &&
    answer === '三式均成立。'
  )
    return fields(heading, items, ['成立', '成立', '成立'], ['成立', '不成立']);
  // The first three statements share a paragraph. Preserve the Word
  // exponent and radical, including when a hard break occurs inside math.
  if (
    id === '7381A813' &&
    answer === '四项都为真。' &&
    heading === 'Determine whether each of the quantified statements is true or false.' &&
    items.length === 2 &&
    items[1].startsWith('4. $∃x∈N,∃y∈N,x/y∈N.')
  ) {
    const first = items[0].replaceAll('\\space ', '').replace(/\s/g, '');
    if (
      first !== '1.$∀x∈N,{x}^{2}≥0$2.$∃x∈R,x=\\sqrt{1},$3.$∀x∈Q,∀y∈Q,x+y∈Q,$' &&
      first !== '1.∀x∈N,x2≥02.∃x∈R,x=1,3.∀x∈Q,∀y∈Q,x+y∈Q,'
    )
      return;
    return fields(
      heading,
      ['1. $∀x∈N, x^{2}≥0$', '2. $∃x∈R, x=\\sqrt{1}$', '3. $∀x∈Q,∀y∈Q,x+y∈Q$', items[1]],
      Array(4).fill('True'),
    );
  }
}

// The two classification exercises refer to the adjacent lists of properties
// and orders. One relation can have several properties at once.
function relationGrid(id: string, lines: string[], key: string) {
  const properties = id === '79C8ECFB';
  if (
    (properties
      ? lines[1] !== '下面的关系满足以上哪种properties？' ||
        key !== '父子关系反自反、反对称。< 反自反、反对称且传递。≤ 自反、反对称、传递且完全。'
      : id !== '6C7CBCF1' ||
        lines[1] !== '下面的关系满足以上哪种细分关系？' ||
        key !== '父子关系不满足所列各类。< 是严格序。≤ 是弱序，也是全序。') ||
    lines.slice(2).join('').replaceAll('\\space ', '') !== '$aRb:aisthesonofb$$aRb:a<b$$aRb:a≤b$'
  )
    return;
  // Same order as the definitions in the lecture. Total includes the case a=b.
  const tests: [string, boolean, boolean, boolean][] = properties
    ? [
        ['Reflexive', false, false, true],
        ['Irreflexive', true, true, false],
        ['Transitive', false, true, true],
        ['Symmetric', false, false, false],
        ['Anti-symmetric', true, true, true],
        ['Total', false, false, true],
        ['Left-total', false, true, true],
      ]
    : [
        ['Equivalence', false, false, false],
        ['Weak order', false, false, true],
        ['Strong order', false, true, false],
        ['Total order', false, false, true],
        ['Partial order', false, false, true],
      ];
  const values: string[] = [];
  const body = tests.map(([name, ...checks]) => [
    name,
    ...checks.map((value) => '{{' + values.push(value ? 'Yes' : 'No') + '}}'),
  ]);
  return {
    template:
      lines[1] +
      '\n\n' +
      table([properties ? 'Property' : 'Relation', 'a is the son of b', '$a<b$', '$a≤b$'], body),
    values,
  };
}

// Keep the printed stem in its original style. Only the response lines move
// into the controls, with stable field IDs in print and expanded mode.
function reasonedChoice(
  exercise: LessonExercise,
  statements: string[],
  options: string[],
  values: string[],
  reasonOption?: string,
) {
  exercise.keepPrompt = true;
  exercise.choiceStatements = statements;
  exercise.statementOptions = options;
  if (reasonOption) exercise.reasonOption = reasonOption;
  else exercise.requireReason = true;
  exercise.grid = {
    template: statements.map((s, i) => '{{' + (i + 1) + '}} ' + s).join('\n'),
    values,
  };
}

// A Word table is sometimes the only mapped row even though the exercise
// depends on the paragraph(s) directly before it. Keep the original table
// anchor for drafts and keep those paragraphs visible only once.
const tablePrompts: Record<string, [number, string, string]> = {
  '7D7CBB97': [3, '308FF6EB', '5A61ABF5'],
  '7CE1832A': [8, '5E8D16BD', '2E03E9A9'],
  '277A0858': [7, '241B90FB', '4CD652E2'],
  '3D677D7A': [5, '043B555A', '6169BE07'],
  '01B72705': [5, '0658BE78', '622841F7'],
  '0B33BA54': [10, '4B5D40EA', '52814C4E'],
  '0F0F8513': [2, '0EEC1DB5', '133C6586'],
};
function includeTablePrompt(rows: LessonRow[], exercise: LessonExercise) {
  const { start, end } = exercise;
  const anchor = rows[start]?.tableAnchor;
  if (!anchor || !Object.hasOwn(tablePrompts, anchor) || end !== start + 1 || exercise.keepPrompt)
    return;
  const [count, first, last] = tablePrompts[anchor];
  if (start < count) return;
  const prompt = rows.slice(start - count, start);
  if (
    prompt[0].id !== first ||
    prompt.filter((r) => r.text.trim()).at(-1)?.id !== last ||
    prompt.some((row) => row.picture || row.table || row.code)
  )
    return;
  exercise.gridRow = start;
  exercise.omitRows = [start];
  exercise.start = start - count;
  exercise.keepPrompt = true;
}

// Restrict repairs to the mapped source paragraphs, not the ordinal of the
// lecture or exercise. A revised handout can supply its own interactive key.
export function repairLogic(rows: LessonRow[], exercise: LessonExercise, course: string): void {
  if (
    course === 'PHL245' &&
    exercise.mapped &&
    exercise.grid &&
    !exercise.q &&
    !exercise.options &&
    !exercise.inlineChoices &&
    exercise.code === undefined
  )
    includeTablePrompt(rows, exercise);
  if (
    !exercise.mapped ||
    exercise.q ||
    exercise.grid ||
    exercise.code !== undefined ||
    exercise.options ||
    exercise.inlineChoices ||
    !exercise.answerText
  )
    return;
  const source = rows.slice(exercise.start, exercise.end);
  const id = source[0]?.id;
  if (!id || source.some((row) => row.code || row.table || (row.picture && id !== '2DAD67DF')))
    return;
  const lines = source.map((row) => row.text.trim()).filter(Boolean);
  const key = exercise.answerText.trim();
  if (!lines.length) return;
  if (course === 'MAT102') {
    // The scan filed after the next question contains two distinct solutions.
    // Use the teacher's first proof only for the corrected contrapositive.
    if (
      id === '4CC14162' &&
      key === '按原式，两命题不等价。正确的逆否命题是 ∀x (¬Q(x) → ¬P(x))。' &&
      lines.at(-1) === '$∀x,\\sim Q\\left(x\\right)\\to \\sim P(x)$'
    ) {
      const scan = rows
        .slice(exercise.end, exercise.end + 16)
        .find((r) => r.id === '6A95892B' && r.transcribed);
      exercise.answerText = '这两个命题是逻辑等价的。';
      exercise.analysis =
        scan?.text.split('**这道题**')[0].split('这两个命题是逻辑等价的。')[1]?.trim() ||
        '由条件命题的定义，$P(x)\\to Q(x)$ 和 $\\sim Q(x)\\to\\sim P(x)$ 分别等价于 $\\sim P(x)\\lor Q(x)$ 和 $Q(x)\\lor\\sim P(x)$。两式由交换律等价。';
      return;
    }
    if (
      id === '23807543' &&
      exercise.answer &&
      rows[exercise.answer[0]]?.id === '6A95892B' &&
      exercise.analysis?.includes('**这道题**')
    ) {
      exercise.analysis = exercise.analysis.split('**这道题**')[1].trim();
      return;
    }
    const relations = relationGrid(id, lines, key);
    if (relations) {
      exercise.grid = relations;
      exercise.label = '分类题';
      return;
    }
    if (
      id === '33022921' &&
      key === '左全、对称、不自反。' &&
      lines[1]?.includes('Justify your answer by giving a brief proof or a counter-example') &&
      lines[1].includes('|x-y|=\\space 1') &&
      lines.slice(2).join(',') === 'Left-Total,Symmetric,Reflexive'
    ) {
      reasonedChoice(exercise, lines.slice(2), ['Yes', 'No'], ['Yes', 'Yes', 'No']);
      exercise.omitRows = source.flatMap((r, i) =>
        lines.slice(2).includes(r.text.trim()) ? [exercise.start + i] : [],
      );
      return;
    }
    const grid = mathFields(id, lines, key);
    if (grid) {
      exercise.grid = grid;
      // The two choices are part of the question, even when every row
      // happens to have the same correct answer.
      if ('statements' in grid && grid.statements) {
        exercise.choiceStatements = grid.statements;
        exercise.statementOptions = grid.options;
        exercise.label = '判断题';
      }
    }
  } else if (course === 'PHL245') {
    if (
      id === '2D1CF800' &&
      lines.length === 1 &&
      lines[0] ===
        '改写为非正式记法，保留消除歧义所必需的括号。\n(P∨Q)　(P∨(Q→(P∨R)))　((P→Q)→R)　(~(P→Q)∧(S→~T))' &&
      key === 'P∨Q，P∨(Q→P∨R)，(P→Q)→R，~(P→Q)∧(S→~T)。'
    ) {
      const [heading, formulas] = lines[0].split('\n');
      const body = formulas
        .split('　')
        .map((s, i) => ['$' + s.replaceAll('~', '∼') + '$', '{{' + (i + 1) + '}}']);
      exercise.grid = {
        template: heading + '\n\n' + table(['Official Notation', 'Informal Notation'], body),
        values: key.slice(0, -1).split('，'),
      };
      return;
    }
    if (
      id === '4431A39D' &&
      key === '有效。' &&
      lines[0] === '判断下面的论证是否有效，并解释原因。' &&
      lines.at(-1) === 'Conclusion：苏格拉底会死亡'
    )
      return reasonedChoice(exercise, ['论证'], ['有效', '无效'], ['有效']);
    if (
      id === '40C4D074' &&
      key === '无效。' &&
      lines[0] === '判断下面的论证是否有效。若无效，给出反例。' &&
      lines.at(-1) === 'Conclusion：下雨了'
    )
      return reasonedChoice(exercise, ['论证'], ['有效', '无效'], ['无效'], '无效');

    // Both shortened tables have a unique satisfying assignment.
    const compact = lines
      .at(-1)
      ?.replaceAll('\\space ', '')
      .replaceAll('\\left(', '(')
      .replaceAll('\\right)', ')');
    const witness =
      id === '09928065' &&
      key === '取 W=T，Q=F，P=F，原式为真。' &&
      compact === '$(W\\leftrightarrow ∼(Q\\lor P))\\land ∼(W\\to Q)$';
    const counterexample =
      id === '2BA3C104' &&
      key === '取 P=Q=R=S=F，W=T。' &&
      compact === '$∼(P⟷∼Q).S\\lor (∼W\\to R\\land P).∴∼R\\to P\\lor S$';
    if (witness || counterexample) {
      const headers = witness ? ['P', 'Q', 'W'] : ['P', 'Q', 'R', 'S', 'W'];
      exercise.grid = {
        template: table(headers, [headers.map((_, i) => '{{' + (i + 1) + '}}')]),
        values: headers.map((s) => (s === 'W' ? 'T' : 'F')),
      };
      exercise.keepPrompt = true;
      exercise.label = '真值表';
      return;
    }
    if (id === '6E89B7B2' && exercise.label === '判断题' && source.length === 1) {
      const grid = formalNotation(lines[0], key);
      if (!grid) return;
      exercise.grid = grid;
      exercise.choiceStatements = grid.statements;
      exercise.statementOptions = grid.options;
      exercise.reasonOption = 'Not Official';
    } else if (
      id === '2DAD67DF' &&
      source.length === 4 &&
      source[3].picture &&
      exercise.label === '真值表'
    ) {
      const grid = truthTable(lines, key);
      if (grid) exercise.grid = grid;
    } else if (id === '0187BC3B' && exercise.label === '分类题') {
      const grid = notation(lines, key);
      if (grid) exercise.grid = grid;
    } else if (
      id === '7A5CF2E5' &&
      lines.length === 4 &&
      lines[0] === '分别指出下列两个式子的主连接词。' &&
      key === '第一式为 ∨，第二式为 ~。'
    ) {
      exercise.grid = fields(lines[0], lines.slice(2), ['∨', '~']);
    } else if (
      id === '27FBCCFF' &&
      lines[0] === 'Example: which one is correct?' &&
      key === '第二个推导正确。' &&
      lines.filter((line) => line.endsWith('1 UI') || line.endsWith('2 EI')).join(' ') ===
        '$P(m)$1 UI $C(m)$2 EI $C(m)$2 EI $P(m)$1 UI'
    ) {
      exercise.inlineChoices = { stem: '', labels: ['第一个推导', '第二个推导'], answers: ['B'] };
    }
  }
}
