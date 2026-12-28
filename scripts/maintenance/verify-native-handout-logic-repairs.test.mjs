import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { repairLogic } = load('../../apps/native/src/data/handout-logic-repairs.ts');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordPromptBlocks } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);

function repair(id, lines, answerText, label, course = 'MAT102', extra = {}) {
  const rows = ['before', ...lines, 'after'].map((line, i) => ({
    id: i === 1 ? id : String(i),
    text: line ?? '',
    picture: line === null,
    pictures: line === null ? ['img'] : [],
    table: false,
  }));
  const exercise = { mapped: true, start: 1, end: lines.length + 1, answerText, label, ...extra };
  repairLogic(rows, exercise, course);
  return exercise;
}

function inline({ template, values }) {
  const { inline } = wordFieldsFor({
    type: 'fill_blank',
    stemTemplate: template,
    blanks: values.map((_, i) => ({ id: String(i + 1), answerKind: 'code_token' })),
  });
  const ids = [...inline.template.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  assert.deepEqual(
    ids,
    values.map((_, i) => i + 1),
  );
  return inline;
}

test('MAT102 divides and residue blanks stay inside their equations', () => {
  const question =
    'In each case, indicate whether the number on the left divides the number on the right.';
  const lines = [question, '', '', '12 __ 6', '-3 __ 27', '24 __ 96', '0 __ 25', '25__0'];
  const answer = '12 ∤ 6，−3 ∣ 27，24 ∣ 96，0 ∤ 25，25 ∣ 0。';
  const { grid } = repair('01387C4F', lines, answer, '填空题');
  assert.equal(inline(grid).question, question);
  assert.equal(inline(grid).template.split('\n\n')[4], '25 {{5}} 0');
  assert.deepEqual(grid.values, ['∤', '∣', '∣', '∤', '∣']);
  assert.equal(repair('01387C4F', lines, answer.replace('24', '25'), '填空题').grid, undefined);
  const original =
    '$' +
    '{\\left[3\\right]}_{5}+{\\left[4\\right]}_{5}={[\\_\\_]}_{5}$(enter an integer between 0 and 4)';
  const residue = repair('0B2735D0', [original], '2', '填空题').grid;
  assert.ok(inline(residue).template.includes('[{{1}}]₅'));
  assert.deepEqual(residue.values, ['2']);
});

test('MAT102 groups each truth value with the statement, preserving Word formulas', () => {
  const lines = [
    'Exercise：',
    '设有集合$A=\\{1,2,\\left\\{3,4\\right\\},5\\}$，回答下列问题\n1. $2∈A$ 是否为真',
    '2. $\\left\\{3,4\\right\\}∈A$是否为真',
    '3. $3∈A$是否为真',
    '4. $\\left\\{1,5\\right\\}∈A$是否为真',
  ];
  const { grid } = repair('4147E723', lines, '真、真、假、假。', '判断题');
  assert.deepEqual(grid.values, ['真', '真', '假', '假']);
  assert.ok(inline(grid).template.includes('1. $2∈A$ 是否为真  {{1}}'));
  assert.ok(inline(grid).question.includes('设有集合'));
});

test('PHL245 fills only the six operator columns in the printed 8-row truth table', () => {
  const lines = [
    'Complete the full truth-table. (4)',
    '$\\{P\\lor ∼Q\\to R,\\space ∼(P\\land Q\\leftrightarrow R)\\}$',
    '',
    null,
  ];
  const key =
    '按图中从上到下的顺序，~Q 为 FFTTFFTT，P∨~Q 为 TTTTFFTT，(P∨~Q)→R 为 TFTFTTTF。P∧Q 为 TTFFFFFF，(P∧Q)↔R 为 TFFTFTFT，~((P∧Q)↔R) 为 FTTFTFTF。';
  const { grid } = repair('2DAD67DF', lines, key, '真值表', 'PHL245');
  const { template } = inline(grid);
  const [{ rows }] = wordPromptBlocks(template);
  assert.equal(rows.length, 9);
  assert.equal(grid.values.length, 48);
  for (let i = 0; i < 8; i++) {
    const [p, q, r] = [4, 2, 1].map((b) => !(i & b));
    const tf = (x) => (x ? 'T' : 'F');
    const given = rows[i + 1].filter((s) => !s.startsWith('{{'));
    assert.deepEqual(given, [p, q, r, p, q, r, p, q, r].map(tf));
    assert.deepEqual(
      grid.values.slice(i * 6, i * 6 + 6),
      [p || !q, !q, !(p || !q) || r, (p && q) !== r, p && q, (p && q) === r].map(tf),
    );
  }
  assert.equal(
    repair('2DAD67DF', lines, key.replace('FFTTFFTT', 'FFFFFFFF'), '真值表', 'PHL245').grid,
    undefined,
  );
});

test('PHL245 classification keeps the connector field on every row until reveal', () => {
  const instruction =
    'Are the following symbolic sentences in Official notation, Informal notation, or Not Well-Formed? Circle your answer and state the main connector.';
  const lines = [
    instruction,
    ...Array.from('ABCDEFG').flatMap((x) => ['$' + x + '$', 'Official Informal Not Well-Formed']),
  ];
  const answer =
    'A. Informal，↔。\nB. Not Well-Formed。\nC. Not Well-Formed。\nD. Official，∨。\nE. Informal，→。\nF. Not Well-Formed。\nG. Official，∧。';
  const { grid } = repair('0187BC3B', lines, answer, '分类题', 'PHL245');
  assert.equal(inline(grid).question, instruction);
  assert.deepEqual(grid.values.slice(0, 4), ['Informal', '↔', 'Not Well-Formed', '—']);
  assert.equal(grid.values.length, 14);
  assert.equal(
    repair('0187BC3B', lines, answer.replace('C.', 'D.'), '分类题', 'PHL245').grid,
    undefined,
  );
});

test('a specific EI/UI comparison offers the two derivations without intercepting other exercises', () => {
  const make = (course, extra) =>
    repair(
      '27FBCCFF',
      ['Example: which one is correct?', '$P(m)$1 UI', '$C(m)$2 EI', '$C(m)$2 EI', '$P(m)$1 UI'],
      '第二个推导正确。',
      '辨析题',
      course,
      extra,
    );
  assert.deepEqual(make('PHL245').inlineChoices.answers, ['B']);
  assert.equal(make('MAT102').inlineChoices, undefined);
  for (const extra of [
    { q: {} },
    { options: [2, 3] },
    { mapped: false },
    { grid: {} },
    { code: '' },
  ])
    assert.equal(make('PHL245', extra).inlineChoices, undefined);
});

test('MAT102 relation matrices grade each property independently of the others', () => {
  const { handoutFieldOptions } = load('../../apps/native/src/data/handout-decisions.ts');
  const expressions = [
    '$aRb:a\\space is\\space the\\space son\\space of\\space b$',
    '$aRb:a<\\space b$',
    '$aRb:a≤\\space b$',
  ];
  for (const [id, header, answer, num] of [
    [
      '79C8ECFB',
      '下面的关系满足以上哪种properties？',
      '父子关系反自反、反对称。< 反自反、反对称且传递。≤ 自反、反对称、传递且完全。',
      21,
    ],
    [
      '6C7CBCF1',
      '下面的关系满足以上哪种细分关系？',
      '父子关系不满足所列各类。< 是严格序。≤ 是弱序，也是全序。',
      15,
    ],
  ]) {
    const { grid } = repair(id, ['Example:', header, ...expressions], answer, '判断题');
    assert.equal(grid.values.length, num);
    assert.equal(inline(grid).question, header);
    assert.deepEqual(
      handoutFieldOptions('MAT102', id, grid.values),
      Array(num).fill(['Yes', 'No']),
    );
    assert.deepEqual(
      grid.values.slice(-3),
      num === 21 ? ['No', 'Yes', 'Yes'] : ['No', 'No', 'Yes'],
    );
    assert.equal(
      repair(id, ['Example:', header, ...expressions, 'edited'], answer, '判断题').grid,
      undefined,
    );
  }
});

test('PHL245 assigns a unique T/F countermodel and witness in the given column order', () => {
  const tables = [
    repair(
      '09928065',
      [
        'Example：',
        'Show the following is not a contradiction',
        '$(W\\leftrightarrow ∼(Q\\lor P))\\land ∼(W\\to Q)$',
      ],
      '取 W=T，Q=F，P=F，原式为真。',
      '证明题',
      'PHL245',
    ),
    repair(
      '2BA3C104',
      [
        'Example：',
        'Show the following is invalid',
        '$∼(P⟷∼Q).S\\lor (∼W\\to R\\land P).∴∼R\\to P\\lor S$',
      ],
      '取 P=Q=R=S=F，W=T。',
      '反例题',
      'PHL245',
    ),
  ];
  for (const [i, ex] of tables.entries()) {
    assert.equal(ex.keepPrompt, true);
    const n = i ? 5 : 3;
    const keys = [];
    for (let bits = 0; bits < 2 ** n; bits++) {
      const row = Array.from({ length: n }, (_, j) => Boolean(bits & (1 << j)));
      const [p, q, r, s] = row,
        w = row.at(-1);
      const pass = i
        ? p !== !q && (s || w || (r && p)) && !(r || p || s)
        : w === !(q || p) && w && !q;
      if (pass) keys.push(row.map((b) => (b ? 'T' : 'F')));
    }
    assert.deepEqual(keys, [ex.grid.values]);
  }
});

test('PHL245 keeps the table anchor while including the actual question in expanded mode', () => {
  const rows = [
    { id: '0EEC1DB5', text: 'Show this is not a tautology.' },
    { id: '133C6586', text: '$P$' },
    { id: '', text: 'P Q R S', table: true, tableAnchor: '0F0F8513' },
  ];
  const ex = { start: 2, end: 3, mapped: true, grid: { template: '{{1}}', values: ['F'] } };
  repairLogic(rows, ex, 'PHL245');
  assert.equal(ex.start, 0);
  assert.deepEqual(ex.omitRows, [2]);
  assert.equal(ex.gridRow, 2);
  assert.equal(ex.keepPrompt, true);
});

test('validity decisions keep the requested explanation or conditional counterexample', () => {
  const first = repair(
    '4431A39D',
    ['判断下面的论证是否有效，并解释原因。', 'Conclusion：苏格拉底会死亡'],
    '有效。',
    '有效性判断',
    'PHL245',
  );
  assert.equal(first.requireReason, true);
  assert.deepEqual(first.grid.values, ['有效']);
  const second = repair(
    '40C4D074',
    ['判断下面的论证是否有效。若无效，给出反例。', 'Conclusion：下雨了'],
    '无效。',
    '有效性判断',
    'PHL245',
  );
  assert.equal(second.reasonOption, '无效');
  assert.deepEqual(second.grid.values, ['无效']);
});

test('the two contrapositive exercises share a scan but not their explanations', () => {
  const { logicFigures } = load('../../apps/native/src/components/handout/logic-figures.ts');
  const text = logicFigures['MAT102-03']['6A95892B'];
  const rows = [
    { id: '4CC14162', text: '$∀x,\\sim Q\\left(x\\right)\\to \\sim P(x)$' },
    { id: '23807543', text: 'Exercise：' },
    { id: '6A95892B', transcribed: true, text },
  ];
  const a = {
    mapped: true,
    start: 0,
    end: 1,
    answerText: '按原式，两命题不等价。正确的逆否命题是 ∀x (¬Q(x) → ¬P(x))。',
  };
  const b = {
    mapped: true,
    start: 1,
    end: 2,
    answer: [2, 3],
    analysis: text,
    answerText: 'Assume ¬Q(x). Show that ¬P(x) ∨ ¬P(y).',
  };
  repairLogic(rows, a, 'MAT102');
  repairLogic(rows, b, 'MAT102');
  assert.equal(a.answerText, '这两个命题是逻辑等价的。');
  assert.match(a.analysis, /根据条件命题的定义/);
  assert.doesNotMatch(a.analysis, /这道题|exists/);
  assert.doesNotMatch(b.analysis, /逻辑等价/);
  assert.match(b.analysis, /exists/);
});
