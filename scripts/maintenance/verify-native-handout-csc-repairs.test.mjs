import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { handoutOutputLines, repairCsc } = createJiti(import.meta.url)(
  '../../apps/native/src/data/handout-csc-repairs.ts',
);
const { gradeHandout, handoutProblems, lessonExercises } = createJiti(import.meta.url)(
  '../../apps/native/src/data/handout-exam.ts',
);
const { wordFieldsFor } = createJiti(import.meta.url)(
  '../../apps/native/src/components/problem-bank/word-fields.ts',
);

test('legacy output rows display line breaks without interpreting escapes inside Python values', () => {
  const content = Object.freeze({
    handoutInlinePython: true,
    stemTemplate: [
      '| Code | Plaintext | Output or Cause of Error |',
      '| --- | --- | --- |',
      '| f.readline() ↵ print(f.readline().strip()) | Mei ↵ You ↵ Wu ↵ De | {{1}} |',
      '| f.readline() ↵ print(f.readlines()) | Da ↵ Yi ↵ Le | {{2}} |',
      '| for line in f.readlines(): ↵     print(line) ↵     f.readline() | Mei ↵ You ↵ Shan ↵ Kai | {{3}} |',
    ].join('\n'),
  });
  const lines = 'B\\nD';
  const list = "['B\\n', 'C']";
  assert.equal(handoutOutputLines(content, '1', lines), 'B\nD');
  assert.equal(handoutOutputLines(content, '3', 'A\\nB\\nC\\nD'), 'A\nB\nC\nD');
  assert.equal(handoutOutputLines(content, '2', list), list);
  assert.equal(handoutOutputLines(content, '1', list), list);
  assert.equal(handoutOutputLines(content, '2', lines), lines);
  assert.equal(handoutOutputLines({ ...content, handoutInlinePython: false }, '1', lines), lines);
  assert.equal(
    handoutOutputLines({ ...content, stemTemplate: '| Code | {{1}} |' }, '1', lines),
    lines,
  );
});

test('projected output preserves trailing and repeated lines, and leaves real newlines alone', () => {
  const content = {
    handoutInlinePython: true,
    stemTemplate: [
      '| Code | Output or Cause of Error |',
      '| --- | --- |',
      '| print(lst1==lst2) ↵  ↵ d1 = {} ↵ print(d1 == d2) | {{1}} |',
      '| for line in f.readlines(): ↵     print(line) | {{2}} |',
      "| f.writelines('a\\nb\\nc\\n') | {{3}} |",
    ].join('\n'),
  };
  assert.equal(handoutOutputLines(content, '1', 'True\\nFalse'), 'True\nFalse');
  const written = 'Line 1\n\nLine 2\n\nLine 3\n\n';
  assert.equal(handoutOutputLines(content, '2', written.replaceAll('\n', '\\n')), written);
  assert.equal(handoutOutputLines(content, '2', written), written);
  assert.equal(handoutOutputLines(content, '3', 'a\\nb\\nc\\n'), 'a\nb\nc\n');
  assert.ok(content.stemTemplate.includes("f.writelines('a\\nb\\nc\\n')"));
});

test('converted multiple choices use the full set of confirmed option IDs', async () => {
  const problem = {
    type: 'choice',
    publicContent: { handoutConverted: true, selectionMode: 'multiple' },
    grading: { correctOptionIds: ['A', 'D', 'E'] },
  };
  const check = (selectedOptionIds) =>
    gradeHandout(
      undefined,
      { kind: 'choice', selectedOptionIds },
      () => assert.fail('remote grading'),
      problem,
    );
  assert.equal((await check(['E', 'D', 'A'])).status, 'passed');
  assert.notEqual((await check(['A'])).status, 'passed');
  problem.grading = { handoutChoice: 'D' };
  assert.equal((await check(['D'])).status, 'pending');
});

function apply(anchor, lines, overrides, course = 'CSC108') {
  const rows = ['not part of the exercise', ...lines, 'next paragraph'].map((line, i) =>
    Object.freeze({
      id: i === 1 ? anchor : String(i),
      text: line.trim(),
      python: line,
      picture: false,
      table: false,
      pictures: [],
    }),
  );
  const exercise = { start: 1, end: 1 + lines.length, label: '例题', mapped: true, ...overrides };
  repairCsc(rows, exercise, course);
  return exercise;
}

test('Boolean exercises use one control per statement in both lecture variants', () => {
  const expressions = [
    'C and (not (A or B and C)) and (not (A and B and C))',
    '(not C) or (not (A or B and C)) or (not A and (B or not C))',
  ];
  const lines = [
    'Example：',
    '',
    '当A, B, C都为False的时候，下列式子是True还是False？',
    '',
    expressions[0],
    '',
    expressions[1],
  ];
  for (const id of ['293277F2', '679B3908']) {
    const key = { answerText: 'False\nTrue' };
    const result = apply(id, lines, key);
    assert.deepEqual(
      result.choiceStatements,
      expressions.map((s) => '`' + s + '`'),
    );
    assert.deepEqual(result.grid.values, ['False', 'True']);
    assert.equal(apply(id, [...lines, 'Why?'], key).grid, undefined);
    assert.equal(apply(id, lines, { answerText: 'True' }).grid, undefined);
  }
  const logic = [
    '当AND的第一个运算数的值为false时，其结果必定为False；',
    '当OR的第一个运算数为true时，最后结果必定为True',
  ];
  const loops = ['有可能body of a while loop一次都不会被执行', '有可能while loop不会停止'];
  for (const [id, source, expected] of [
    ['1D8E0946', ['True or False:', '', logic[0], '', '', logic[1]], logic],
    ['06CCC6C4', ['\nTrue or False', ...logic], logic],
    ['5C9B60E5', ['True or False', ...loops], loops],
  ]) {
    const result = apply(id, source, { answerText: 'True\nTrue' });
    assert.deepEqual(result.choiceStatements, expected);
    assert.deepEqual(result.grid.values, ['True', 'True']);
    assert.equal(result.statementOptions, undefined);
  }
});

test('a trailing question mark stays with the Boolean expression and explanation questions stay written', () => {
  const expression = 'C and (not (A or B and C)) or (not (A and B and C))';
  const condition = 'If A, B, C are all False？';
  for (const id of ['5FCBD209', '4274F24A']) {
    const lines = ['Exercise:', 'What is the result of ', expression, condition];
    const rows = lines.map((text, i) => ({ id: i ? String(i) : id, text, pictures: [] }));
    const entries = [{ start: 0, end: 4, label: '例题', answerText: 'True' }];
    const exercises = lessonExercises(rows, [], 'CSC108', entries);
    const [problem] = handoutProblems(rows, exercises, 'CSC108').problems;
    const { inline } = wordFieldsFor(problem.publicContent);
    assert.equal(inline.question, 'What is the result of');
    assert.deepEqual(inline.choiceStatements, ['`' + expression + '` ' + condition]);
    assert.equal(apply(id, [...lines, 'Why?'], { answerText: 'True' }).grid, undefined);
  }
});

test('range and binary search retain their own alternatives, answer order and explanations', () => {
  const range = apply('564F199E', ['Question：里面能加小数吗'], {
    answerText: '不可以。range 的起点、终点、步长都应使用整数。',
  });
  assert.deepEqual(range.statementOptions, ['可以', '不可以']);
  assert.deepEqual(range.grid.values, ['不可以']);
  const questions = [
    'Can you perform a binary search on a list of strings sorted in alphabetical order?',
    'What about unsorted list of numbers?',
  ];
  const answerText =
    '按字母顺序排列的字符串列表可以使用二分查找。无序数字列表不能直接使用二分查找。';
  const search = apply('13557866', ['Exercise:', '', questions.join(' ')], { answerText });
  assert.deepEqual(search.choiceStatements, questions);
  assert.deepEqual(search.statementOptions, ['Yes', 'No']);
  assert.deepEqual(search.grid.values, ['Yes', 'No']);
  assert.equal(search.analysis, answerText);
});

test('explicit multiple selection works without guessing the author’s grading policy', () => {
  const signature = 'def volume(r:int, h:int) -> int';
  const note = '第一段会触发 SyntaxError。第二段语法有效，但类型不符。';
  const lines = [
    'Example:',
    '下面哪种方程写法是错的（可多选）',
    '',
    signature,
    '    return 0.0',
    '',
    signature + ':',
    '   return 0.0',
  ];
  const repaired = apply('6CEE8A6A', lines, { answerText: note, analysis: '类型说明' });
  assert.equal(repaired.inlineChoices.multiple, true);
  assert.deepEqual(repaired.inlineChoices.answers, []);
  assert.equal(repaired.inlineChoices.labels.length, 2);
  assert.equal(repaired.analysis, note + '\n类型说明');
  assert.equal(apply('6CEE8A6A', lines, { answerText: 'A' }).inlineChoices, undefined);
});

test('function choices keep original whitespace and move only alternatives into the answer', () => {
  const choices = ['f', 'g', 'h', 'square_sum'].flatMap((name) => [
    'def ' + name + '(x, y):',
    '    return x * x + y * y',
    '',
  ]);
  const lines = [
    'Example:',
    'Given a math function',
    '$x^2+y^2$',
    '',
    'Which is the best option among the following?',
    '',
    ...choices.slice(0, -1),
  ];
  const key = { answerText: '第四个。函数命名更清楚。' };
  for (const id of ['10E88750', '34BA173B']) {
    const repaired = apply(id, lines, key);
    assert.equal(repaired.inlineChoices.labels.length, 4);
    assert.equal(
      repaired.inlineChoices.labels[3],
      '~~~python\ndef square_sum(x, y):\n    return x * x + y * y\n~~~',
    );
    assert.deepEqual(repaired.inlineChoices.answers, ['D']);
    assert.equal(repaired.analysis, '函数命名更清楚。');
    assert.match(repaired.inlineChoices.stem, /\$x\^2\+y\^2\$/);
    assert.doesNotMatch(repaired.inlineChoices.stem, /def /);
    assert.equal(repaired.omitRows[0], 7);
    assert.equal(repaired.omitRows.at(-1), 17);
  }
  assert.equal(apply('34BA173B', lines, key, 'MAT102').inlineChoices, undefined);
  assert.equal(apply('12345678', lines, key).inlineChoices, undefined);
  assert.equal(apply('34BA173B', lines.slice(1), key).inlineChoices, undefined);
  assert.equal(apply('34BA173B', lines, { ...key, options: [7, 10] }).inlineChoices, undefined);
});

test('a single paragraph containing a file setup and five options keeps the setup in both views', () => {
  const lines = [
    'Example:',
    '',
    'Which strategy?',
    '',
    '',
    '',
    '',
    [
      'You may assume that this line of code has already been executed:',
      'file = open("book.txt", "r")',
      'A. file.read[0]',
      'B. file.read().split("\\n")[0]',
      'C. file.readline()',
      'D. file.readlines()[0]',
      'E. All of the strategies work',
    ].join('\n\n'),
  ];
  const repaired = apply('7C40DBF6', lines, {
    answerText: 'C. file.readline()',
    analysis: 'Read only one line.',
  });
  const { stem, promptSuffix, labels, answers } = repaired.inlineChoices;
  assert.equal(stem, 'Which strategy?\n' + promptSuffix);
  assert.match(promptSuffix, /file = open/);
  assert.doesNotMatch(stem, /file\.read/);
  assert.deepEqual(repaired.omitRows, [8]);
  assert.equal(labels[1], '~~~python\nfile.read().split("\\n")[0]\n~~~');
  assert.equal(labels[4], 'All of the strategies work');
  assert.deepEqual(answers, ['C']);
  assert.equal(repaired.analysis, 'Read only one line.');
});

test('a dictionary question uses five selectable expressions, retaining the wrapped last option', () => {
  const lines = [
    'Example:',
    'Consider this code:',
    '',
    'name_to_binomial = {',
    '   "x": 1',
    '}',
    '',
    'Circle the expressions that evaluate to True.',
    '',
    '(a) True',
    '(b) False',
    '(c) False',
    '(d) True',
    '(e) name_to_binomial == {',
    '        "x": 1',
    '    }',
  ];
  const { inlineChoices } = apply('7C0D595C', lines, { answerText: '(a)、(d)、(e)' });
  assert.equal(inlineChoices.multiple, true);
  assert.deepEqual(inlineChoices.answers, ['A', 'D', 'E']);
  assert.equal(inlineChoices.labels[4], '~~~python\nname_to_binomial == {\n    "x": 1\n}\n~~~');
  assert.doesNotMatch(inlineChoices.stem, /\(a\)/);
});

test('sorting directions below the choices stay visible while the printed writing line is hidden', () => {
  const lines = [
    'Exercise:',
    '',
    'Lists:',
    '',
    'A: [4]',
    'B: [1]',
    'C: [3]',
    'D: [2]',
    'E: [5]',
    '',
    'SELECTION SORT. State all that apply.',
    '',
    '________',
  ];
  const { inlineChoices, omitRows } = apply('08F56A1A', lines, { answerText: 'D' });
  assert.equal(inlineChoices.stem, 'Lists:\nSELECTION SORT. State all that apply.');
  assert.deepEqual(omitRows, [5, 6, 7, 8, 9, 13]);
  assert.equal(inlineChoices.multiple, true);
});

test('only exact matching stubs disappear, including those separated by teacher instructions', () => {
  const first = 'def test_first():\n    pass';
  const second = 'def test_second():\n    assert x == ...';
  const code = 'from typing import Callable\n\n' + first + '\n\n' + second;
  const lines = [
    'Example:',
    'def original():',
    '    return 1',
    ...first.split('\n'),
    'Keep these instructions.',
    'def test_second():',
    '    assert x == ______________',
  ];
  const repaired = apply('7735C6AF', lines, { code });
  assert.deepEqual(repaired.omitRows, [4, 5, 7, 8]);
  assert.equal(repaired.code, code);
  assert.deepEqual(
    apply('7735C6AF', [...lines.slice(0, -1), '    assert y == ______'], { code }).omitRows,
    [4, 5],
  );
  assert.equal(apply('OTHER', lines, { code }).omitRows, undefined);
});

test('list mutation calls the local function, with selectable printed answers in both views', () => {
  const lines = [
    'def function_2(lst):',
    '    lst[0] = lst[0] + 1',
    '',
    'arr = [1, 2, 3, 4]',
    'function_1(arr)',
    '',
    'print(arr)',
    '',
    '',
    '上述代码的输出是',
    '[1, 2, 3 ,4]',
    '[2, 2, 3, 4]',
  ];
  const rows = lines.map((python, i) => ({
    id: i === 0 ? '121C2B58' : i === 4 ? '2AAFDCA8' : String(i),
    python,
    text: python.trim(),
    pictures: [],
  }));
  const answerText =
    '按原文调用 function_1(arr) 报错。若调用本段定义的 function_2(arr)，则输出 [2, 2, 3, 4]。';
  const entry = { start: 0, end: lines.length, label: '读码题', answerText };
  const exercises = lessonExercises(rows, [], 'CSC108', [entry]);
  const [p] = handoutProblems(rows, exercises, 'CSC108').problems;
  assert.equal(rows[4].python, 'function_2(arr)');
  assert.match(p.publicContent.stem, /function_2\(arr\)/);
  assert.equal(p.publicContent.options.length, 2);
  assert.deepEqual(p.grading.correctOptionIds, ['B']);
  assert.equal(p.grading.analysis, answerText);
  assert.equal(apply('121C2B58', lines, { answerText }).inlineChoices, undefined);
});

test('DFA questions keep the shared figure and offer the actual machine states on each row', () => {
  const source = [
    'Exercise:',
    '',
    'To what states does the DFA go if ...?',
    '000',
    '0001',
    '11000',
    '1011000',
  ];
  const rows = source.map((text, i) => ({
    id: i === 0 ? '7E94CC76' : i === 1 ? '2D74D4E3' : String(i),
    text,
    pictures: i === 1 ? ['dfa.png'] : [],
  }));
  const answerText = '000 → s₂\n0001 → s₀\n11000 → s₂\n1011000 → s₂';
  const ex = lessonExercises(rows, [], 'CSC108', [{ start: 0, end: 7, answerText, label: '例题' }]);
  const [p] = handoutProblems(rows, ex, 'CSC108').problems;
  const { inline } = wordFieldsFor(p.publicContent);
  assert.deepEqual(inline.statementOptions, ['s₀', 's₁', 's₂']);
  assert.equal(inline.choiceStatements.length, 4);
  assert.deepEqual(
    p.grading.blanks.map((b) => b.acceptedAnswers[0]),
    ['s₂', 's₀', 's₂', 's₂'],
  );
  assert.equal(p.publicContent.assets.images[0].src, 'dfa.png');
  assert.doesNotMatch(p.publicContent.stem, /11000/);
  const repeated = Array.from({ length: 12 }, (_, i) => ({
    id: i === 0 ? '35E4032B' : i === 11 ? '7AE531B0' : String(i),
    text: i === 11 ? 'Describe inputs that lead you to each state' : '',
    pictures: i === 0 ? ['previous.png'] : [],
  }));
  const [question] = lessonExercises(repeated, [], 'CSC108', [
    { start: 11, end: 12, label: '例题' },
  ]);
  assert.equal(question.contextRow, 0);
  assert.equal(question.contextInline, true);
});

test('the regex output table keeps escapes, groups and exactly one answer per call', () => {
  const calls = ['re.findall(r"(\\d{3})", "123")', 're.findall(r"(x)(y)", "xy")'];
  const values = ["['123']", "[('x', 'y')]"];
  const rows = ['Exercise:', ...calls, 'Answer:', ...values].map((text, i) => ({
    id: i ? String(i) : '3133D8EC',
    text,
    python: text,
    pictures: [],
  }));
  const entries = [{ start: 0, end: 3, label: '输出题', answer: [3, 6] }];
  const ex = lessonExercises(rows, [], 'CSC108', entries);
  const [p] = handoutProblems(rows, ex, 'CSC108').problems;
  const { inline } = wordFieldsFor(p.publicContent);
  assert.ok(inline.template.includes(calls[0]));
  assert.deepEqual(
    p.grading.blanks.map((b) => b.acceptedAnswers[0]),
    values,
  );
  assert.deepEqual(ex[0].omitRows, [1, 2]);
  assert.equal(
    lessonExercises(rows, [], 'CSC108', [{ ...entries[0], answer: [3, 5] }])[0].grid,
    undefined,
  );
});

test('sorting worksheets retain the trace and bind each writing line once', () => {
  const prompt = [
    'Exercise:',
    'Initial list',
    'What Sorting algorithm is being executed?',
    '',
    '____________',
    '',
    'What will List look like after the third pass?',
    '',
    '____________',
  ];
  const answerText = '选择排序。\n[2, 3, 4, 10, 8, 5, 9, 7]';
  const ex = apply('7CECF32B', prompt, { answerText });
  assert.equal(ex.keepPrompt, true);
  assert.deepEqual(ex.grid.values, ['选择排序', '[2, 3, 4, 10, 8, 5, 9, 7]']);
  assert.match(ex.grid.template, /after the third pass\? \{\{2\}\}/);
  assert.doesNotMatch(ex.grid.template, /___/);
  assert.equal(apply('7CECF32B', prompt.slice(0, -1), { answerText }).grid, undefined);
});

test('each Titanic function keeps its instruction and the original CSV and draft anchor', () => {
  const code = 'import csv\ndef read_class_data(filename: str) -> list[int]:';
  const rows = ['Task 1:', '每个舱位都有多少票', '读文件', '', code.split('\n')[1]].map(
    (text, i) => ({
      id: ['76578F8D', '182AFB7A', '1F4AED32', '23831208', '156ED3E6'][i],
      text,
      pictures: [],
      python: i === 4 ? text : undefined,
    }),
  );
  const mapped = [{ start: 4, end: 5, label: '代码题', code }];
  const exercise = lessonExercises(rows, [], 'CSC108', mapped);
  const [problem] = handoutProblems(rows, exercise, 'CSC108').problems;
  assert.equal(problem.id, 'word-handout:156ED3E6');
  assert.match(problem.publicContent.stem, /Task 1:[\s\S]*读文件/);
  assert.doesNotMatch(problem.publicContent.stem, /def read_class_data/);
  assert.ok(problem.publicContent.starterCode.startsWith(code));
  rows[2].text = '其他内容';
  assert.equal(lessonExercises(rows, [], 'CSC108', mapped)[0].start, 4);
});
