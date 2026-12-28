import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { handoutPythonContext } = load('../../apps/native/src/data/handout-python-context.ts');
const { notebookCodeFileSchema } = load('../../lib/problem-bank/schema.ts');

function problem(id, starterCode, solutionCode, courseId = 'CSC108') {
  return {
    id: 'word-handout:' + id,
    type: 'code',
    courseId,
    publicContent: { type: 'code', language: 'python', starterCode },
    grading: { solutionCode },
  };
}

test('a lecture supplies only earlier matching functions in dependency order, never the current key or a public field', () => {
  const chain = problem(
    '348C761F',
    'def longest_chain(lst):',
    'from typing import List\n\ndef longest_chain(lst: List[int]):\n    return len(lst)',
  );
  const area = problem(
    '5AAE038C',
    'def largest_at_position(m,r,c):',
    'def largest_at_position(m,r,c):\n    return longest_chain(m[r])',
  );
  const whole = problem(
    '4496403A',
    'def largest_in_matrix(m):',
    'def largest_in_matrix(m):\n    return largest_at_position(m,0,0)',
  );
  const sequence = [chain, area, whole];
  const before = JSON.stringify(sequence.map((p) => p.publicContent));
  handoutPythonContext(sequence, []);
  assert.equal(chain.grading.pythonSetup, undefined);
  assert.equal(area.grading.pythonSetup, chain.grading.solutionCode);
  assert.equal(
    whole.grading.pythonSetup,
    chain.grading.solutionCode + '\n\n' + area.grading.solutionCode,
  );
  assert.equal(JSON.stringify(sequence.map((p) => p.publicContent)), before);
});

test('a plain class is available to the following class but class-level calls are not', () => {
  const person = problem(
    '4D3C3AF8',
    'class Person:',
    'class Person:\n    def __init__(self,name):\n        self.name = name',
  );
  const network = () => problem('7C329A45', 'class Network:', 'class Network:\n    pass');
  const first = network();
  handoutPythonContext([person, first], []);
  assert.equal(first.grading.pythonSetup, person.grading.solutionCode);
  person.grading.solutionCode = 'class Person:\n    print("example")';
  const second = network();
  handoutPythonContext([person, second], []);
  assert.equal(second.grading.pythonSetup, undefined);
});

test('unrelated lessons, later definitions, extra statements and missing prerequisites are not loaded', () => {
  const fn = 'def sum_string(s):';
  const valid = fn + '\n    return 0';
  for (const source of [
    valid + '\nprint("sample")',
    fn + '\n    return other()',
    'def other(s):\n    return 0',
    'import csv\n' + valid,
    '@decorate\n' + valid,
    'def sum_string(s=init()):\n    return s',
  ]) {
    const target = problem('626FE8FA', 'def substring_with_largest_sum(s):', '');
    handoutPythonContext([problem('055D4481', fn, source), target], []);
    assert.equal(target.grading.pythonSetup, undefined);
  }
  const target = problem('626FE8FA', 'def substring_with_largest_sum(s):', '');
  handoutPythonContext(
    [
      problem('055D4481', fn, valid, 'MAT102'),
      problem('other', fn, valid),
      target,
      problem('055D4481', fn, valid),
    ],
    [],
  );
  assert.equal(target.grading.pythonSetup, undefined);
});

test('CSV input preserves table values including commas, quotes and empty cells, and respects explicit files', () => {
  const header = 'PassengerId,Survived,Pclass,Name,Sex,Age,SibSp,Parch,Ticket,Fare,Cabin,Embarked';
  const rows = [
    {
      id: '',
      tableAnchor: '288FFEC2',
      table: true,
      text: [
        header.split(','),
        Array(12).fill('---'),
        ['1', '0', '3', 'Last, "First"', 'male', '22', '1', '0', 'A1', '7.25', '', 'S'],
      ]
        .map((r) => '| ' + r.join(' | ') + ' |')
        .join('\n'),
    },
  ];
  const reader = () =>
    problem(
      '156ED3E6',
      'def read_class_data(filename: str):\n    """\n    >>> read_class_data("titanic_small.csv")\n    """',
      '',
    );
  const csv = reader();
  handoutPythonContext([csv], rows);
  const [file] = csv.publicContent.files;
  assert.deepEqual(notebookCodeFileSchema.parse(file), {
    path: 'titanic_small.csv',
    content: header + '\n1,0,3,"Last, ""First""",male,22,1,0,A1,7.25,,S\n',
    role: 'input',
    format: 'csv',
    visible: true,
  });
  const missing = reader();
  handoutPythonContext([missing], []);
  assert.equal(missing.publicContent.files, undefined);
  const explicit = reader();
  explicit.publicContent.files = [];
  handoutPythonContext([explicit], rows);
  assert.deepEqual(explicit.publicContent.files, []);
});

test('expanded table carries the original setup and preserves indentation, fields and keys', () => {
  const template = '| Code | Output |\n| --- | --- |\n| item = Mystery(1,2) | {{1}} |';
  const table = () => ({
    id: 'word-handout:3',
    type: 'fill_blank',
    courseId: 'CSC108',
    publicContent: { stem: template, stemTemplate: template },
    grading: {},
  });
  const rows = [
    { id: '0E10EDEC', text: 'class Mystery:', python: 'class Mystery:' },
    { id: 'A', text: 'def some_function(self):', python: '    def some_function(self):' },
    { id: 'B', text: 'return self.n', python: '        return self.n' },
    { id: '', table: true, tableAnchor: '6A5E41A9', text: 'table' },
  ];
  const original = table();
  handoutPythonContext([original], rows);
  assert.equal(
    original.publicContent.stem,
    '~~~python\nclass Mystery:\n    def some_function(self):\n        return self.n\n~~~',
  );
  assert.equal(original.publicContent.stemTemplate, template);
  assert.equal(original.publicContent.handoutPrintedPrompt, true);
  for (const changed of [{ id: 'other' }, { table: true }, { text: 'Answer:' }]) {
    const guarded = table();
    handoutPythonContext([guarded], [{ ...rows[0], ...changed }, ...rows.slice(1)]);
    assert.deepEqual(guarded, table());
  }
});

test('a second file-reading table inherits only the common direction, never the first table', () => {
  const template = '| Code | Output |\n| --- | --- |\n| for line in f.read(): | {{1}} |';
  const second = {
    id: 'word-handout:2',
    type: 'fill_blank',
    courseId: 'CSC108',
    publicContent: { stem: template, stemTemplate: template },
    grading: {},
  };
  const instruction = 'On the right side is the content of a plaintext file';
  const rows = [
    { id: '65048DF9', text: instruction },
    { id: '', table: true, tableAnchor: '51CB4328', text: 'other table' },
    { id: '', table: true, tableAnchor: '5B00018F', text: 'table' },
  ];
  handoutPythonContext([second], rows);
  assert.equal(second.publicContent.stem, instruction);
});
