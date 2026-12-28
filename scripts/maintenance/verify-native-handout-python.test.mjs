import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { pythonListings, pythonParagraph } = load(
  '../../apps/native/src/components/handout/printed-python.ts',
);
const { wordExampleLines } = load('../../apps/native/src/components/word-code-example.ts');

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const paragraph = (contents) =>
  new DOMParser().parseFromString('<w:p xmlns:w="' + word + '">' + contents + '</w:p>', 'text/xml')
    .documentElement;
const font = '<w:rPr><w:rFonts w:ascii="Menlo"/><w:color w:val="000000"/></w:rPr>';
const run = (s) => '<w:r>' + font + '<w:t>' + s + '</w:t></w:r>';

test('a plain Word example keeps its original lines and highlights both output comments', () => {
  const code = [
    'text = "cat123 dog456"',
    '',
    'print(re.findall(r"(cat|dog)\\d+", text))',
    "# ['cat', 'dog']",
    '',
    'print(re.findall(r"(?:cat|dog)\\d+", text))',
    "# ['cat123', 'dog456']",
  ];
  const rows = code.map((s) => paragraph(s ? run(s) : '<w:pPr>' + font + '</w:pPr>'));
  const lines = [undefined, '', ...rows.map(pythonParagraph), '', undefined];
  assert.deepEqual([...pythonListings(lines, () => false)], [{ start: 2, code }]);
  const tokens = wordExampleLines(code);
  assert.deepEqual(
    tokens.map((runs) => runs.map((r) => r.text).join('')),
    code,
  );
  for (const index of [3, 6]) {
    assert.equal(tokens[index][0].italic, true);
    assert.notEqual(tokens[index][0].color, tokens[index - 1][0].color);
  }
});

test('Word runs preserve indentation and skip mixed paragraphs, numbering and hidden text', () => {
  const line = run('print') + run('("hi")');
  for (const indent of ['360', '440']) {
    const style = '<w:pPr><w:ind w:firstLine="' + indent + '"/></w:pPr>';
    assert.equal(pythonParagraph(paragraph(style + run('i += 1'))), '    i += 1');
    assert.equal(pythonParagraph(paragraph(style + run('    print(i)'))), '        print(i)');
  }
  assert.equal(
    pythonParagraph(paragraph('<w:pPr><w:ind w:hanging="360"/></w:pPr>' + line)),
    'print("hi")',
  );
  assert.equal(pythonParagraph(paragraph('<w:r><w:tab/></w:r>' + line)), '\tprint("hi")');
  for (const prefix of [
    '<w:r><w:t>For example </w:t></w:r>',
    '<w:pPr><w:numPr/></w:pPr>',
    '<w:r><w:rPr><w:vanish/></w:rPr><w:t>hidden</w:t></w:r>',
    '<w:r><w:drawing/></w:r>',
    '<w:fldSimple/>',
  ]) {
    assert.equal(pythonParagraph(paragraph(prefix + line)), undefined);
  }
});

test('keep adjacent questions separate and leave plain data alone', () => {
  const lines = ['cat,dog', '1,2', undefined, 'print(1)', 're.findall("a", s)', '', undefined];
  assert.deepEqual(
    [...pythonListings(lines, (i) => i === 4)],
    [
      { start: 3, code: [lines[3]] },
      { start: 4, code: [lines[4]] },
    ],
  );
});

const { lessonExercises, handoutProblems } = load('../../apps/native/src/data/handout-exam.ts');
const { restoreHandoutCode, functionSolution } = load(
  '../../apps/native/src/data/handout-python.ts',
);
const { emptyAnswerForProblem } = load('../../apps/native/src/data/local-problem-grading.ts');
const { codeSlotTemplateFor, extractSlotValues } = load('../../lib/problem-bank/code-slots.ts');
const { emptyCodeSlotAnswer } = load('../../apps/native/src/data/code-slot-submission.ts');
const signature = 'def find_specific(txt: str) -> list[str]:';
const header = 'import re\n\n' + signature;
const previous = header + '\n    ';
const prompt = [
  'Example  find_specific',
  'import re',
  signature,
  '    """Return the matches in <txt>.',
  '',
  '    >>> find_specific("aaabbbabbacb")',
  "    ['abbb', 'abb']",
  '    >>> find_specific("")',
  '    []',
  '    """',
];
test('a space before an opening parenthesis preserves the teacher’s doctest', () => {
  const lines = prompt.map((s) => s.replace('>>> find_specific(', '>>> find_specific ('));
  const { problem } = exercise(lines);
  assert.equal(problem.publicContent.publicTests.length, 2);
  assert.equal(problem.publicContent.publicTests[0].expression, 'find_specific ("aaabbbabbacb")');
});
function exercise(lines, code = previous) {
  const rows = [
    ...lines,
    'Answer',
    '    if txt:',
    '        return re.findall(r"ab+", txt)',
    '    return []',
  ].map((s, i) => ({
    id: String(i),
    text: s.trim(),
    python: i && s !== 'Answer' ? s : undefined,
    picture: false,
    pictures: [],
    table: false,
    list: false,
    style: !i || s === 'Answer' ? '1' : '',
  }));
  const entries = lessonExercises(rows, [], 'CSC108', [
    {
      start: 0,
      end: lines.length,
      answer: [lines.length, rows.length],
      code,
      label: '代码题',
    },
  ]);
  const {
    problems: [problem],
  } = handoutProblems(rows, entries, 'CSC108');
  return { problem, program: entries[0].program };
}

test('a mapped Python exercise has one Word function, a locked docstring and an empty editable body', () => {
  const { problem, program } = exercise(prompt);
  const c = problem.publicContent;
  assert.equal(program.first, 1);
  assert.equal(c.stem, prompt[0]);
  assert.equal(c.starterCode.split(signature).length, 2);
  assert.equal(c.publicTests.length, 2);
  assert.equal(c.publicTests[1].expected, '[]');
  assert.doesNotMatch(JSON.stringify(c), /re\.findall/);
  const blank = emptyAnswerForProblem(problem).code;
  assert.equal(emptyCodeSlotAnswer(codeSlotTemplateFor(c), blank), true);
  assert.match(blank, />>> find_specific/);
  assert.equal(extractSlotValues(c.template, c.slots, blank).body, '');
  assert.match(problem.grading.referenceAnswer, /if txt:\n        return re\.findall/);
  assert.ok(problem.grading.referenceAnswer.startsWith(header));
});

test('a complete Python key fills the original function without replacing the examples', () => {
  const { program, problem } = exercise(prompt);
  const c = problem.publicContent;
  const key = header + '\n    """A different description."""\n    return []';
  const completed = functionSolution(program, key);
  assert.match(completed, />>> find_specific/);
  assert.doesNotMatch(completed, /different description/);
  assert.equal(extractSlotValues(c.template, c.slots, completed).body, 'return []');
  assert.equal(problem.grading.solutionCode, problem.grading.referenceAnswer);
  assert.equal(
    functionSolution(program, problem.grading.referenceAnswer),
    problem.grading.solutionCode,
  );
});

test('unrelated starters and additional instructions never disappear into the editor', () => {
  assert.equal(exercise(prompt, 'def other(txt):\n    ').program, undefined);
  assert.equal(exercise([...prompt, 'Write a second example.']).program, undefined);
  assert.equal(exercise([...prompt, '    initial = 2']).program, undefined);
  assert.equal(exercise([...prompt, '    pass']).program.first, 1);
  const { problem } = exercise([
    ...prompt.slice(0, -1),
    '    >>> find_specific(data)',
    '    []',
    '    """',
  ]);
  assert.equal(problem.publicContent.publicTests.length, 2);
});

test('a bare signature and a function ending with a marked TODO reuse the same code block', () => {
  const bare = exercise(prompt.slice(0, 3)).problem.publicContent;
  assert.equal(bare.stem, prompt[0]);
  assert.equal(bare.template, header + '\n    {{body}}');
  assert.equal(exercise([...prompt, '    # TODO', '    Pass']).program.first, 1);
  const setup = '    length, index = len(txt), 0';
  const c = exercise([...prompt, setup, '', '    # TODO: Complete this function.']).problem
    .publicContent;
  assert.equal(c.stem, prompt[0]);
  assert.ok(c.template.endsWith(setup + '\n    {{body}}'));
  const restored = restoreHandoutCode(c, header + '\n' + setup + '\n    return []');
  assert.equal(restored.split(setup).length, 2);
  assert.ok(restored.endsWith(setup + '\n    return []'));
});

test('long descriptions stay in the same editable function and upgrade the old examples-only draft', () => {
  const { problem } = exercise([
    ...prompt.slice(0, 3),
    '    """',
    ...Array(36).fill('    A long explanation.'),
    ...prompt.slice(4),
  ]);
  const c = problem.publicContent;
  assert.doesNotMatch(c.stem, /def find_specific|>>>|A long explanation/);
  assert.match(c.starterCode, />>> find_specific/);
  assert.equal(c.starterCode.match(/A long explanation/g)?.length, 36);
  assert.ok(problem.grading.solutionCode.includes('A long explanation'));
  const before = [header, '    """', ...prompt.slice(5), '    return []'].join('\n');
  const restored = restoreHandoutCode(c, before);
  assert.equal(restored, c.starterCode.replace(/pass$/, 'return []'));
  assert.equal(restoreHandoutCode(c, restored), restored);
  assert.equal(
    restoreHandoutCode(c, before.replace('>>>', '# changed')),
    before.replace('>>>', '# changed'),
  );
});

test('legacy function drafts keep their typed body, while custom signatures remain untouched', () => {
  const {
    problem: { publicContent: c },
  } = exercise(prompt);
  assert.equal(restoreHandoutCode(c, previous), c.starterCode);
  const body = 'if txt:\n        return [txt]\n    return []';
  const restored = restoreHandoutCode(c, previous + body);
  assert.equal(restored.endsWith(body), true);
  assert.match(restored, />>> find_specific/);
  assert.equal(restoreHandoutCode(c, restored), restored);
  const custom = 'def find_specific(text):\n    return [text]';
  assert.equal(restoreHandoutCode(c, custom), custom);
});

test('only the original Mystery special method gets its Python spelling restored', () => {
  const source = '    def __reqr__(self):';
  const p = paragraph(run(source));
  assert.equal(pythonParagraph(p), source);
  p.setAttributeNS(
    'http://schemas.microsoft.com/office/word/2010/wordml',
    'w14:paraId',
    '7C8C91AD',
  );
  assert.equal(pythonParagraph(p), '    def __repr__(self):');
  assert.equal(p.textContent, source);
});

test('the complete typing import replaces the generated subset without losing the typed body', () => {
  const lines = ['Task 2:', 'from typing import TextIO, Any', 'import csv', ...prompt.slice(2)];
  const skeleton = 'import csv\nfrom typing import Any\n' + signature;
  const {
    problem: { publicContent: c },
  } = exercise(lines, skeleton + '\n    ');
  assert.equal(c.starterCode.match(/from typing import/g)?.length, 1);
  assert.match(c.starterCode, /from typing import TextIO, Any/);
  const old = [skeleton, ...prompt.slice(3), '    return []'].join('\n');
  assert.equal(restoreHandoutCode(c, old), c.starterCode.replace(/pass$/, 'return []'));
  assert.equal(
    restoreHandoutCode(c, old.replace('Return', 'Revised')),
    old.replace('Return', 'Revised'),
  );
});

test('printed matrices and multiline doctests produce independent literal calls only', () => {
  const {
    problem: { publicContent: c },
  } = exercise([
    ...prompt.slice(0, 4),
    '    >>> sample_map = [[1, 2],',
    '    ...               [3, 4]]',
    '    >>> find_specific(sample_map, (0, 0))',
    '    4',
    '    >>> result = find_specific([[1, 2],',
    '    ...                         [3, 4]])',
    "    >>> result == {'a': [1, 4]}",
    '    True',
    '    >>> sample_map = unknown_function()',
    '    >>> find_specific(sample_map)',
    '    100',
    '    >>> find_specific(unknown_function())',
    '    23',
    '    """',
  ]);
  assert.deepEqual(
    c.publicTests.map((t) => [t.expression, t.expected]),
    [
      ['find_specific([[1, 2], [3, 4]], (0, 0))', '4'],
      ['find_specific([[1, 2], [3, 4]])', "{'a': [1, 4]}"],
    ],
  );
});

test('a confirmed correction reaches both the locked example and the test without dropping the draft', () => {
  const { handoutFunction } = load('../../apps/native/src/data/handout-python.ts');
  const code = 'def count_longest_chain_wrap(lst: list[int], e: int) -> int:';
  const body = [
    '    """',
    '    >>> count_longest_chain_wrap([1, 7, 7, 7, 3, 3, 5, 1, 3, 3, 3, 3], 3)',
    '    3',
    '    """',
  ];
  const rows = [code, ...body].map((python, i) => ({
    id: i ? String(i) : '2CE8A5A8',
    text: python.trim(),
    python,
  }));
  const read = () => handoutFunction(rows, { start: 0, end: rows.length, code }).content;
  const c = read();
  assert.equal(c.publicTests[0].expected, '4');
  assert.match(c.starterCode, /\n    4\n/);
  const draft = [code, ...body, '    return 4'].join('\n');
  assert.equal(restoreHandoutCode(c, draft), draft.replace('\n    3\n', '\n    4\n'));
  rows[0].id = 'unrelated';
  assert.equal(read().publicTests[0].expected, '3');
});

test('the two checkout examples follow the printed limit only in the matching lesson', () => {
  const { handoutFunction } = load('../../apps/native/src/data/handout-python.ts');
  const signature = 'def express_checkout(product_to_quantity: dict[str, int]) -> bool:';
  const rows = [
    signature,
    '    """',
    "    >>> express_checkout({'banana': 3, 'soy milk': 1, 'peanut butter': 1})",
    "    >>> express_checkout({'banana': 3, 'soy milk': 1, 'twinkie': 5})",
    '    """',
  ].map((python, i) => ({ id: i ? String(i) : '0774B049', text: python.trim(), python }));
  const read = (limit) =>
    handoutFunction(rows, {
      start: 0,
      end: rows.length,
      code: 'EXPRESS_LIMIT = ' + limit + '\n\n' + signature,
    }).content;
  assert.deepEqual(
    read(8).publicTests.map((t) => t.expected),
    ['True', 'False'],
  );
  assert.deepEqual(read(10).publicTests, []);
});
