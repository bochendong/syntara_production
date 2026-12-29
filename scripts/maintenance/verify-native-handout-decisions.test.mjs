import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { lessonExercises, handoutProblems, gradeHandout } = load(
  '../../apps/native/src/data/handout-exam.ts',
);
const { handoutFieldOptions } = load('../../apps/native/src/data/handout-decisions.ts');
const { membershipExample } = load('../../apps/native/src/components/handout/printed-questions.ts');
const { wordPromptInline } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const { wordFieldsFor, editWordBlank, statementReasonKey } = load(
  '../../apps/native/src/components/problem-bank/word-fields.ts',
);
const { extensions } = createRequire(import.meta.url);
const { WordInlineBlanks } = (() => {
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/problem-bank/WordInlineBlanks.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
})();

function exercise(course, id, lines, extra, table = false) {
  const rows = lines.map((text, i) => ({
    text,
    id: i ? String(i) : table ? '' : id,
    table,
    tableAnchor: table ? id : undefined,
    pictures: [],
    picture: false,
    list: false,
    style: '',
  }));
  const entries = lessonExercises(rows, [], course, [
    { start: 0, end: lines.length, label: '判断题', ...extra },
  ]);
  return handoutProblems(rows, entries, course).problems[0];
}

function render(problem, values = {}, readOnly = false) {
  const { inline } = wordFieldsFor(problem.publicContent);
  return renderToStaticMarkup(
    createElement(WordInlineBlanks, {
      content: inline,
      values,
      locale: 'zh-CN',
      onChange: readOnly ? undefined : () => {},
    }),
  );
}

const grade = (problem, blanks) =>
  gradeHandout(
    undefined,
    { kind: 'blanks', blanks },
    () => assert.fail('unexpected remote grade'),
    problem,
  );

test('PHL245 formal notation preserves all nine strings, with reasons only for rejected expressions', async () => {
  const instruction = '按本讲的正式记法逐一判断下列式子是否合规，并说明不合规的原因。';
  const formulas = '(P∨Q)　(P→R)　~T∨T　(X)　((S∧T)→(R∧Z))　~(~P)　(P→~Q)　(P→~G)　((P→~(Q→Z))→R))';
  const answerText = '依次为合规、合规、不合规、不合规、合规、不合规、合规、不合规、不合规。';
  const make = (row, answer) =>
    exercise('PHL245', '6E89B7B2', [instruction + '\n' + row], { answerText: answer });
  const p = make(formulas, answerText);
  const { inline } = wordFieldsFor(p.publicContent);
  assert.equal(inline.question, instruction);
  assert.deepEqual(inline.statementOptions, ['Official', 'Not Official']);
  assert.deepEqual(
    inline.choiceStatements,
    formulas
      .replaceAll('~', '∼')
      .split('　')
      .map((s) => '$' + s + '$'),
  );
  const html = render(p);
  assert.equal(html.match(/<button/g)?.length, 18);
  assert.equal(html.match(/data-syntara-math="inline"/g)?.length, 9);
  assert.doesNotMatch(html, /<textarea|aria-pressed="true"/);
  const correct = Object.fromEntries(
    inline.blanks.map(({ id }) => [
      id,
      ['1', '2', '5', '7'].includes(id) ? 'Official' : 'Not Official',
    ]),
  );
  const reason = statementReasonKey('9');
  const filled = editWordBlank(inline, correct, reason, '多了一个右括号');
  assert.equal(render(p, filled).match(/<textarea/g)?.length, 5);
  const history = render(p, filled, true);
  assert.match(history, /多了一个右括号/);
  assert.doesNotMatch(history, /<textarea/);
  assert.equal((await grade(p, filled)).score, 1);
  const switched = editWordBlank(inline, filled, '9', 'Official');
  assert.equal(switched[reason], undefined);
  assert.equal(editWordBlank(inline, filled, '9', '')[reason], undefined);
  assert.equal((await grade(p, switched)).score, 8 / 9);
  assert.equal(make(formulas.slice(0, -1), answerText).publicContent.type, 'short_answer');
  assert.equal(make(formulas, '已更新').publicContent.type, 'short_answer');
});

test('PHL245 notation and main connector keep two selectable fields for every formula', async () => {
  const lines = [
    'Are the following symbolic sentences in Official notation, Informal notation, or Not Well-Formed? Circle your answer and state the main connector.',
    ...Array.from('ABCDEFG').flatMap((x) => ['$' + x + '$', 'Official Informal Not Well-Formed']),
  ];
  const p = exercise('PHL245', '0187BC3B', lines, {
    label: '分类题',
    answerText:
      'A. Informal，↔。\nB. Not Well-Formed。\nC. Not Well-Formed。\nD. Official，∨。\nE. Informal，→。\nF. Not Well-Formed。\nG. Official，∧。',
  });
  const html = render(p);
  assert.match(html, /word-choice-pairs/);
  assert.equal(html.match(/<button/g)?.length, 63);
  assert.equal(html.match(/>NWF</g)?.length, 7);
  assert.doesNotMatch(html, /<input|<textarea|aria-pressed="true"/);
  const answers = [
    'Informal',
    '↔',
    'Not Well-Formed',
    '—',
    'Not Well-Formed',
    '—',
    'Official',
    '∨',
    'Informal',
    '→',
    'Not Well-Formed',
    '—',
    'Official',
    '∧',
  ];
  const correct = Object.fromEntries(answers.map((value, i) => [String(i + 1), value]));
  assert.equal(render(p, correct, true).match(/aria-pressed="true"/g)?.length, 14);
  assert.equal((await grade(p, correct)).score, 1);
});

test('the third membership statement is 3 in A, separate from its number and still false', async () => {
  const lines = [
    'Exercise：',
    '设有集合$A=\\{1,2,\\left\\{3,4\\right\\},5\\}$，回答下列问题\n1. $2∈A$ 是否为真',
    '2. $\\left\\{3,\\space 4\\right\\}∈A$是否为真',
    '3. $3∈A$是否为真',
    '4. $\\left\\{1,5\\right\\}∈A$是否为真',
  ];
  const p = exercise('MAT102', '4147E723', lines, { answerText: '真、真、假、假。' });
  const runs = [...wordPromptInline(lines[3])];
  assert.deepEqual(
    runs.map(({ type, value }) => [type, value]),
    [
      ['text', '3. '],
      ['math', '3∈A'],
      ['text', '是否为真'],
    ],
  );
  for (const readOnly of [false, true]) {
    const html = render(p, { 3: 'False' }, readOnly);
    assert.equal(html.match(/class="word-truth-index"/g)?.length, 4);
    assert.equal(html.match(/data-syntara-math="inline"/g)?.length, 4);
    assert.equal(html.match(/class="mrel">∈/g)?.length, 4);
    assert.doesNotMatch(html, /3\.3∈A|2。|4。/);
  }
  const correct = { 1: 'True', 2: 'True', 3: 'False', 4: 'False' };
  assert.equal((await grade(p, correct)).score, 1);
  assert.equal((await grade(p, { ...correct, 3: 'True' })).score, 0.75);
});

test('only correct the original nested-set example beside its matching definition', () => {
  const set = { id: '43FCA0DE', text: '$\\{1,\\space \\{4,\\space 6\\},\\space 3\\}$' };
  const example = {
    id: '4DB44CCC',
    text: '可以说 $\\{4,\\space 6\\}∈\\{1,\\space 2,\\space 3\\}$',
  };
  assert.equal(membershipExample(set, example), '\\{4,6\\}\\in\\{1,\\{4,6\\},3\\}');
  assert.equal(membershipExample({ ...set, text: '$A$' }, example), undefined);
  assert.equal(membershipExample(set, { ...example, id: '655F85DB' }), undefined);
  assert.equal(membershipExample(set, { ...example, text: '$3∈A$' }), undefined);
});

test('MAT102 set equality offers both decisions on all three rows even with a uniform key', async () => {
  const problem = exercise(
    'MAT102',
    '3CCCC301',
    [
      'Exercise：',
      '判断 {1, 2, 3} 和 {3, 1, 2} 是否相等',
      '判断 {1, 2,{3,4}} 和 {1, {3, 4}, 2} 是否相等',
      '判断 {a, b,{c}} 和 {{c}, b, a, {c}} 是会否相等',
    ],
    { answerText: '三组都相等。', analysis: '集合忽略元素的顺序和重复次数。' },
  );
  assert.equal(problem.id, 'word-handout:3CCCC301');
  const markup = render(problem);
  assert.equal(markup.match(/>不相等<\/button>/g).length, 3);
  assert.equal(markup.match(/>相等<\/button>/g).length, 3);
  assert.doesNotMatch(markup, /是会否|<input|<textarea|aria-pressed="true"/);
  const draft = { 1: '相等', 2: '不相等', 3: '相等' };
  assert.equal((await grade(problem, draft)).feedback, '答对 2 / 3 项');
  assert.equal((await grade(problem, { ...draft, 2: '相等' })).status, 'passed');
  assert.equal(render(problem, draft, true).match(/aria-pressed="true"/g).length, 3);
  assert.match(render(problem, { 1: '原有文字' }), /原有文字/);
  assert.equal(problem.grading.analysis, '集合忽略元素的顺序和重复次数。');
});

test('MAT135 statements keep their formulas and the teacher’s explanation, not a second copy of the first statement', () => {
  const answerText = '1. 正确。2. 正确。3. 错误。';
  const p = exercise(
    'MAT135',
    '7A717477',
    [
      '判断正误例题',
      '判断以下陈述。',
      '1. 若 $f$ 可逆，则其反函数也可逆。',
      '2. $f(x)=\\sqrt[3]{x}$ 可逆。',
      '3. 若 $f(x)=2x$，则 $f^{-1}(x)=1/(2x)$。',
    ],
    { answerText },
  );
  const { inline } = wordFieldsFor(p.publicContent);
  assert.equal(inline.question, '判断以下陈述。');
  assert.deepEqual(inline.statementOptions, ['正确', '错误']);
  assert.equal(inline.choiceStatements.length, 3);
  assert.equal(p.grading.analysis, answerText);
  assert.equal(render(p).match(/<button/g).length, 6);
});

test('a binary question with an added proof request or a changed key keeps writing space', () => {
  const question = '这两个是一样的吗？';
  for (const [text, answerText, type] of [
    [question, '一般不同。', 'choice'],
    [question + ' 请证明。', '一般不同。', 'proof'],
    [question, '视定义而定。', 'short_answer'],
  ]) {
    const p = exercise('MAT102', '41ACEDC0', [text], { answerText });
    assert.equal(p.type, type);
  }
});

test('table-cell anchors work without renaming drafts and either truth value is valid for a free variable', async () => {
  const grid = {
    template: '| P | Q | R | S |\n| --- | --- | --- | --- |\n| {{1}} | {{2}} | {{3}} | {{4}} |',
    values: ['T', 'T', 'F', 'T 或 F'],
  };
  const p = exercise('PHL245', '0F0F8513', ['PQRS'], { grid }, true);
  assert.equal(p.id, 'word-handout:0');
  assert.equal(render(p).match(/<button/g).length, 8);
  for (const s of ['T', 'F'])
    assert.equal((await grade(p, { 1: 'T', 2: 'T', 3: 'F', 4: s })).status, 'passed');
  const other = exercise('PHL245', 'FFFFFFFF', ['PQRS'], { grid }, true);
  assert.doesNotMatch(render(other), /<button/);
});

test('only the declared decision columns become buttons', () => {
  const grid = {
    template:
      '| Test | Output |\n| --- | --- |\n' +
      Array.from(
        { length: 4 },
        (_, i) => '| {{' + (2 * i + 1) + '}} | {{' + (2 * i + 2) + '}} |',
      ).join('\n'),
    values: ['a', 'True', 'b', 'False', 'c', 'False', 'd', 'False'],
  };
  const p = exercise('CSC108', '02E17385', ['Test'], { grid }, true);
  assert.equal(render(p).match(/<button/g).length, 8);
  assert.equal(render(p).match(/<input/g).length, 4);
  assert.equal(handoutFieldOptions('CSC108', '02E17385', ['True']), undefined);
  assert.equal(handoutFieldOptions('MAT135', '02E17385', grid.values), undefined);
  assert.equal(handoutFieldOptions('MAT136', '5B000019', ['a', 'b', 'c', 'd']), undefined);
});

test('a justification follows either decision through changes and replays independently of marks', async () => {
  const problem = exercise(
    'PHL245',
    '4431A39D',
    ['判断下面的论证是否有效，并解释原因。', 'Conclusion：苏格拉底会死亡'],
    { label: '有效性判断', answerText: '有效。' },
  );
  const { inline } = wordFieldsFor(problem.publicContent);
  assert.equal(inline.requireReason, true);
  assert.doesNotMatch(render(problem), /textarea/);
  const reason = statementReasonKey('1');
  const saved = editWordBlank(inline, { 1: '无效' }, reason, '由前提可以推出结论');
  assert.match(render(problem, saved), /textarea/);
  const changed = editWordBlank(inline, saved, '1', '有效');
  assert.equal(changed[reason], saved[reason]);
  assert.match(render(problem, changed), /第 1 项的理由/);
  assert.match(render(problem, changed, true), /由前提可以推出结论/);
  assert.doesNotMatch(render(problem, changed, true), /textarea/);
  assert.equal((await grade(problem, changed)).score, 1);
  const conditional = exercise(
    'PHL245',
    '40C4D074',
    ['判断下面的论证是否有效。若无效，给出反例。', 'Conclusion：下雨了'],
    { label: '有效性判断', answerText: '无效。' },
  );
  assert.match(render(conditional, { 1: '无效' }), /反例.*<\/textarea/);
  assert.doesNotMatch(render(conditional, { 1: '有效' }), /textarea/);
});

test('logic blanks show typeset formulas without changing an answer or connector value', async () => {
  const rows = [{ id: '7A5CF2E5', text: 'Main connectors', pictures: [] }];
  const grid = { template: '1. {{1}}\n2. {{2}}', values: ['∨', '~'] };
  const source = [{ start: 0, end: 1, label: '逻辑题', grid }];
  const [p] = handoutProblems(rows, source, 'Renamed course', 'PHL245').problems;
  assert.equal(p.courseId, 'Renamed course');
  const answers = { 1: '∨', 2: '~' };
  const choices = render(p, answers);
  assert.equal(choices.match(/data-syntara-math="inline"/g)?.length, 10);
  assert.equal(choices.match(/aria-pressed="true"/g)?.length, 2);
  assert.match(choices, /∼/);
  assert.equal((await grade(p, answers)).score, 1);

  const value = '~(P→Q)∧(S→~T)';
  const make = (subject) =>
    exercise(subject, '2D1CF800', ['Example'], { grid: { template: '{{1}}', values: [value] } });
  const example = make('PHL245');
  assert.match(render(example, { 1: value }, true), /class="katex"/);
  assert.match(render(example, { 1: value }), /value="~\(P→Q\)∧\(S→~T\)"/);
  assert.doesNotMatch(render(make('CSC108'), { 1: value }, true), /class="katex"/);
  assert.deepEqual(example.grading.blanks[0].acceptedAnswers, [value]);
});
