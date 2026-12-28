import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { problemPreviewFixtures, buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const fixture = (id) => problemPreviewFixtures.find((item) => item.id === id).publicContent;

test('inline blanks keep their order and formulas, while only the Word answer column is writable', () => {
  const content = fixture('fill-inline');
  const fields = wordFieldsFor(content, 'zh-CN');
  assert.equal(fields.kind, 'blanks');
  assert.equal(
    fields.prompt,
    "设 $f(x)=x^2$。则 $f(3)=$ [1] ____，导函数 $f'(x)=$ [2] ____，且 $f'(2)=$ [3] ____。",
  );
  assert.deepEqual(
    fields.table.columns.map(({ role }) => role),
    ['given', 'answer'],
  );
  assert.deepEqual(
    fields.table.rows.map(({ id, cells }) => [id, cells.label]),
    [
      ['1', '函数值'],
      ['2', '导函数'],
      ['3', '斜率'],
    ],
  );
  const values = { value: '9', derivative: '\\frac{2x}{1}', slope: '4' };
  const cells = fields.toCells({ ...values, extra: 'never submitted' });
  assert.deepEqual(cells, { '1:answer': '9', '2:answer': '\\frac{2x}{1}', '3:answer': '4' });
  assert.deepEqual(
    fields.fromCells({ ...cells, '1:label': 'changed', '4:answer': 'extra' }),
    values,
  );
});

test('numbered fill-in lines keep the first label with its blank, outside the prompt', () => {
  const content = {
    type: 'fill_blank',
    blanks: [{ id: 'a' }, { id: 'b' }],
    stemTemplate: 'Match each item.\n\n1. A → {{a}}\n2. B → {{b}}',
  };
  const { inline } = wordFieldsFor(content);
  assert.equal(inline.question, 'Match each item.');
  assert.equal(inline.template, '1. A → {{a}}\n2. B → {{b}}');
  const sentence = wordFieldsFor({ ...content, stemTemplate: 'Take 3.5. Enter {{a}} and {{b}}.' });
  assert.equal(sentence.inline.question, 'Take 3.5.');
});

test('a repaired data example stays above the complete R expression with both fields', () => {
  const content = {
    type: 'fill_blank',
    taskKind: 'code_reading',
    blanks: ['file', 'skip'].map((id) => ({ id, answerKind: 'code_token' })),
    stemTemplate: [
      'Read the data below.',
      'text\nHeader\n1 2 3',
      'Complete the call. Do not add spaces.',
      'r\ntraffic <- read_{{file}} $"count.tsv", {{skip}}$',
    ].join('\n\n'),
  };
  const fields = wordFieldsFor(content);
  assert.equal(
    fields.inline.question,
    'Read the data below.\n\n~~~text\nHeader\n1 2 3\n~~~\n\nComplete the call. Do not add spaces.',
  );
  assert.equal(
    fields.inline.template,
    '~~~r\ntraffic <- read_{{file}}("count.tsv", {{skip}})\n~~~',
  );
  const values = { file: 'tsv', skip: 'skip=1' };
  assert.deepEqual(fields.fromCells(fields.toCells(values)), values);
});

test('reference examples stay locked while the code block containing the first slot stays whole', () => {
  const intro = [
    'Read $x^{{2}}$ and `a | b`.',
    '```r',
    'df |> summary()',
    '```',
    'Then fill the call.',
  ];
  const response = [
    '~~~~r',
    'df |>',
    '  filter(x > 1) |>',
    '  {{step}}()',
    '~~~~',
    'Use one function.',
  ];
  const content = {
    type: 'fill_blank',
    blanks: [{ id: 'step' }],
    stemTemplate: [...intro, ...response].join('\r\n'),
  };
  const { inline } = wordFieldsFor(content);
  assert.equal(inline.question, intro.join('\r\n'));
  assert.equal(inline.template, response.join('\r\n'));
  assert.equal(
    wordFieldsFor({ ...content, stemTemplate: response.join('\n') }).inline.question,
    '',
  );
});

test('a reference table stays locked, including formulas, and a table with blanks keeps its header', () => {
  const question = 'Find $|x|$.\n| Input | Cost |\n| --- | ---: |\n| $x$ | $1.50$ |';
  const content = { type: 'fill_blank', blanks: [{ id: 'cost' }] };
  for (const template of [
    '| Result | Value |\n|---|---|\n| Base | 1 |\n| Total | {{cost}} |',
    '{{cost}} | Units\n--- | ---\n1 | two',
    '1. Cost: {{cost}}',
    '$$\n|x| + 1 =\n{{cost}}\n$$',
  ]) {
    const { inline } = wordFieldsFor({ ...content, stemTemplate: question + '\n\n' + template });
    assert.equal(inline.question, question);
    assert.equal(inline.template, template);
  }
});

test('figure blanks retain the source asset and existing numbering, with sparse draft support', () => {
  const content = fixture('fill-figure');
  const fields = wordFieldsFor(content);
  assert.equal(fields.prompt, content.stemTemplate);
  assert.deepEqual(fields.table.assets, content.assets);
  assert.deepEqual(fields.toCells(), {});
  assert.deepEqual(fields.fromCells({ '1:answer': '' }), { output: '' });
});

test('full code templates and literal braces, whitespace and currency survive numbering and mapping', () => {
  const content = {
    type: 'fill_blank',
    blankLayout: 'inline',
    stemTemplate: [
      'Pay $1,000.50 and complete both tokens. Leave {{literal}} and $x^{{2}}$ alone.',
      '```python',
      'def total():',
      '    return {{ price }} + {{rate}} + {{price}}',
      '```',
      'Use exact values.',
    ].join('\n'),
    blanks: [
      { id: 'rate', answerKind: 'code_token' },
      { id: 'price', answerKind: 'code_token' },
    ],
  };
  const fields = wordFieldsFor(content, 'en-US');
  assert.equal(
    fields.prompt,
    content.stemTemplate.replace(
      '    return {{ price }} + {{rate}} + {{price}}',
      '    return [2] ____ + [1] ____ + [2] ____',
    ),
  );
  assert.equal(fields.table.columns[1].cellKind, 'code');
  assert.equal(fields.table.rows[0].cells.label, 'Blank 1');
  const values = { price: '  "$2.50"  \n', rate: '0.01700' };
  assert.deepEqual(fields.fromCells(fields.toCells(values)), values);
});

test('fields layouts can use unusual IDs without leaking other fields or prototype properties', () => {
  const fields = wordFieldsFor({
    type: 'fill_blank',
    blankLayout: 'fields',
    stemTemplate: 'Give the output.',
    blanks: ['2:answer', '__proto__', 'constructor', '中文'].map((id) => ({ id })),
  });
  const values = { '2:answer': 'A', ['__proto__']: 'B', 中文: 'C' };
  const cells = fields.toCells(values);
  assert.deepEqual(cells, { '1:answer': 'A', '2:answer': 'B', '4:answer': 'C' });
  assert.deepEqual(fields.fromCells(cells), values);
});

test('runnable tables keep quick answers and locked setup once, including inside multipart problems', () => {
  const content = fixture('table');
  const fields = wordFieldsFor(content);
  assert.equal(fields.kind, 'table');
  assert.equal(fields.table, content);
  assert.equal(fields.prompt, [content.stem, '', '```python', content.setupCode, '```'].join('\n'));
  assert.equal(wordFieldsFor({ ...content, stem: fields.prompt }).prompt, fields.prompt);
  assert.equal(
    wordFieldsFor({ ...content, setupCode: content.setupCode + '\n' }).prompt,
    fields.prompt,
  );
  const mixed = buildAdditionalPreviewProblems({}, 'local').find(
    (item) => item.type === 'multipart',
  );
  assert.deepEqual(
    mixed.publicContent.parts.map((part) => wordFieldsFor(part.content)?.kind),
    [undefined, 'blanks', undefined, undefined, 'table', undefined, undefined],
  );
});

test('tables keep only declared row and answer pairs across multiple answer columns', () => {
  const table = {
    type: 'table',
    stem: 'Evaluate each expression.',
    columns: [
      { id: 'expr', role: 'given', header: 'Expression', cellKind: 'code' },
      { id: 'x', role: 'answer', header: 'X', cellKind: 'code' },
      { id: 'y', role: 'answer', header: 'Y', cellKind: 'output' },
    ],
    rows: [
      { id: 'a', cells: { expr: '-2 ** 2' } },
      { id: 'b', cells: { expr: '17 // -3' } },
    ],
  };
  const fields = wordFieldsFor(table);
  assert.equal(fields.prompt, table.stem);
  const values = { 'a:x': '-4', 'b:y': '  -6\n' };
  const extras = { 'a:expr': 'changed', 'c:y': 'extra', 'b:x': 6 };
  assert.deepEqual(fields.toCells({ ...values, ...extras }), values);
  assert.deepEqual(fields.fromCells({ ...values, ...extras }), values);
});

test('specialized widgets and malformed or ambiguous sheets are left to their own renderer', () => {
  const table = fixture('table');
  const fill = fixture('fill-inline');
  for (const content of [
    undefined,
    { type: 'choice' },
    { ...fill, memoryDiagram: {} },
    { ...fill, racketAnswer: { mode: 'template' } },
    { ...fill, blanks: [{ id: 'x' }, { id: 'x' }] },
    { ...fill, blanks: [] },
    { ...fill, stemTemplate: '' },
    { ...table, expressionWorkspace: {} },
    { ...table, racketAnswer: { mode: 'constants' } },
    { ...table, answerOptions: { output: ['a', 'b'] } },
    { ...table, tablePracticeMode: 'python_test_design' },
    { ...table, quickAnswers: 'ERROR' },
    { ...table, rows: [] },
    { ...table, rows: [table.rows[0], table.rows[0]] },
    { ...table, columns: [table.columns[0]] },
    { ...table, columns: [...table.columns, table.columns[1]] },
    { ...table, rows: [{ id: 'row:1', cells: {} }] },
    { ...table, rows: [{ id: 'a', cells: { code: 42 } }] },
  ])
    assert.equal(wordFieldsFor(content), undefined);
});
