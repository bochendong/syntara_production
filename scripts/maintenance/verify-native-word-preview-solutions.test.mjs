import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { buildPreviewProblems } = load('../../apps/native/src/qa/problem-preview-fixtures.ts');
const { buildWordPreviewHistory } = load('../../apps/native/src/qa/word-preview-history.ts');
const { multipartParts } = load('../../apps/native/src/data/multipart-problem.ts');
const { problemSolution } = load('../../apps/native/src/lib/problem-solution.ts');
const { wordSolutionProblem, wordSolutionTable } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { assembleCodeFromSlots } = load('../../lib/problem-bank/code-slots.ts');

const questions = buildPreviewProblems({}, 'handwriting-qa', {
  tablePreview: true,
  gradingCheck: false,
});
const history = buildWordPreviewHistory(1_800_000_000_000);
const sheets = questions.flatMap((problem) =>
  problem.type === 'multipart'
    ? multipartParts(problem).map((part) => wordSolutionProblem(problem, part))
    : [wordSolutionProblem(problem)],
);

test('each preview sheet has its own worked explanation, separate from the locked prompt', () => {
  assert.equal(questions.length, 14);
  assert.deepEqual(new Set(questions.map((q) => q.id)), new Set(history.keys()));
  assert.equal(sheets.length, 21);
  for (const sheet of sheets) {
    const { answer, code, explanation } = problemSolution(sheet);
    assert.ok(answer || code, sheet.id);
    assert.ok(explanation, sheet.id);
    assert.notEqual(explanation, answer);
    assert.doesNotMatch(explanation, /\\n|\{\{|\}\}/);
    const content = sheet.publicContent;
    assert.equal(JSON.stringify(content).includes(explanation), false, sheet.id);
    for (const key of [
      'analysis',
      'referenceProof',
      'referenceAnswer',
      'solutionCode',
      'solutionSlots',
      'correctOptionIds',
      'acceptedAnswers',
    ])
      assert.equal(Object.hasOwn(content, key), false, sheet.id + ' ' + key);
  }
});

test('reference values fill the exact fields of the corresponding completed attempt', () => {
  for (const q of questions) {
    const passed = history.get(q.id)[0].answer;
    function check(sheet, answer) {
      const fields = wordFieldsFor(sheet.publicContent);
      if (fields) {
        const table = wordSolutionTable(sheet, fields);
        assert.deepEqual(fields.fromCells(table.cells), answer.blanks ?? answer.cells, sheet.id);
      }
      if (sheet.type === 'choice')
        assert.deepEqual(sheet.grading.correctOptionIds, answer.selectedOptionIds);
      if (sheet.publicContent.slots) {
        const { template, slots } = sheet.publicContent;
        assert.equal(
          assembleCodeFromSlots(template, slots, sheet.grading.solutionSlots),
          problemSolution(sheet).code,
        );
      }
    }
    if (q.type === 'multipart') {
      for (const part of multipartParts(q))
        check(wordSolutionProblem(q, part), passed.parts[part.label]);
    } else check(q, passed);
  }
});

test('the English CSC108 example explains each row, including division by a negative number', () => {
  const signs = questions[2];
  assert.equal(signs.id, 'word-table-signs');
  const { explanation } = problemSolution(signs, 'en-US');
  assert.deepEqual(
    explanation.split('\n').map((line) => line.slice(0, 3)),
    ['(a)', '(b)', '(c)', '(d)'],
  );
  assert.match(explanation, /17-\(-3\)\(-6\)=-1/);
  assert.match(explanation, /Parentheses/);
});

test('the grading check keeps its two short-answer probes without the extra Word table', () => {
  const probes = buildPreviewProblems({}, 'browser-grading-qa', {
    tablePreview: false,
    gradingCheck: true,
  });
  assert.equal(probes.length, 13);
  assert.equal(probes[0].grading.referenceAnswer, '4');
  assert.equal(multipartParts(probes[1])[1].grading.referenceAnswer, '4');
});
