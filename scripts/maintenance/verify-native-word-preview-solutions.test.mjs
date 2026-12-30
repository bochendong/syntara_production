import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { buildPreviewProblems } = load('../../apps/native/src/qa/problem-preview-fixtures.ts');
const { buildWordPreviewHistory } = load('../../apps/native/src/qa/word-preview-history.ts');
const { multipartParts } = load('../../apps/native/src/data/multipart-problem.ts');
const { problemSolution } = load('../../apps/native/src/lib/problem-solution.ts');
const { hasBilingualProblem, localizeProblem } = load(
  '../../apps/native/src/lib/problem-language.ts',
);
const { wordSolutionProblem, wordSolutionTable } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { assembleCodeFromSlots } = load('../../lib/problem-bank/code-slots.ts');
const { buildBankExamples, buildSubmission } = load('../../apps/native/src/qa/bank-examples.ts');
const { wordAttemptData } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);
const { notebookProblemPublicContentSchema, notebookProblemGradingSchema } = load(
  '../../lib/problem-bank/schema.ts',
);
const { tableReferenceValues } = load('../../lib/problem-bank/table-problem.ts');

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

test('every Word sample has switchable prompts, including all seven parts of question 14', () => {
  for (const problem of questions) {
    assert.ok(hasBilingualProblem(problem), problem.id);
    const zh = localizeProblem(problem, 'zh-CN');
    const en = localizeProblem(problem, 'en-US');
    const prompt = (content) => content.stemTemplate ?? content.stem;
    assert.notEqual(prompt(en.publicContent), prompt(zh.publicContent), problem.id);
    const parts = multipartParts(zh);
    for (const [i, part] of multipartParts(en).entries()) {
      assert.equal(part.label, parts[i].label);
      assert.notEqual(part.prompt, parts[i].prompt, part.label);
      assert.doesNotMatch(part.prompt, /\p{Script=Han}/u);
    }
  }
  const mixed = questions[13];
  const parts = multipartParts(localizeProblem(mixed, 'en-US'));
  assert.equal(parts.length, 7);
  assert.deepEqual(
    parts[4].content.columns.map((column) => column.header),
    ['Code', 'Output'],
  );
  assert.deepEqual(parts[4].grading.cells, multipartParts(mixed)[4].grading.cells);
  assert.deepEqual(parts[4].content.rows, multipartParts(mixed)[4].content.rows);
  assert.match(parts[4].grading.analysis, /Each row/);
});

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

test('additional bank examples have bilingual prompts, distinct attempts and matching answer keys', () => {
  const bank = buildBankExamples({ createdAt: 1_800_000_000_000 });
  assert.equal(bank.problems.length, 16);
  assert.equal(bank.history.size, bank.problems.length);
  for (const q of bank.problems) {
    const content = notebookProblemPublicContentSchema.parse(q.publicContent);
    const key = notebookProblemGradingSchema.parse(q.grading);
    assert.equal(content.type, key.type, q.id);
    assert.ok(hasBilingualProblem(q), q.id);
    const [correct, earlier] = bank.history.get(q.id);
    assert.equal(correct.status, 'passed');
    assert.notDeepEqual(correct.answer, earlier.answer);
    const answer = correct.answer;
    if (key.type === 'table') assert.deepEqual(answer.cells, tableReferenceValues(key), q.id);
    if (key.type === 'choice')
      assert.deepEqual(answer.selectedOptionIds, key.correctOptionIds, q.id);
    if (key.type === 'fill_blank') {
      for (const blank of key.blanks)
        assert.ok(blank.acceptedAnswers.includes(answer.blanks[blank.id]), q.id);
    }
    if (key.type === 'code') {
      assert.equal(answer.code, key.solutionCode, q.id);
      assert.ok(content.publicTests.length && bank.hidden.get(q.id).length);
      if (content.slots)
        assert.equal(
          assembleCodeFromSlots(content.template, content.slots, key.solutionSlots),
          answer.code,
        );
    }
    if (key.type === 'multipart')
      assert.deepEqual(
        Object.keys(answer.parts),
        multipartParts(q).map((part) => part.label),
      );
  }
});

test('the submitted preview replays one measured record per question and grades every part', () => {
  const now = 1_800_000_000_000;
  const bank = buildBankExamples({ createdAt: now });
  const problems = [
    ...questions,
    { id: 'word-bank-memory' },
    { id: 'word-bank-open' },
    ...bank.problems,
  ];
  const records = new Map([...history, ...bank.history]);
  const submitted = buildSubmission(problems, records, now);
  assert.equal(submitted.size, problems.length);
  const verdicts = new Set();
  for (const problem of problems) {
    const record = submitted.get(problem.id);
    assert.equal(record.problemId, problem.id);
    assert.ok(records.get(problem.id).includes(record));
    if (problem.type !== 'multipart') continue;
    for (const part of multipartParts(problem)) {
      const grade = wordAttemptData(record, wordSolutionProblem(problem, part), part.label);
      assert.equal(grade.missing, false);
      assert.notEqual(grade.score, null);
      verdicts.add(grade.status);
    }
  }
  assert.deepEqual(verdicts, new Set(['passed', 'partial', 'failed']));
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
