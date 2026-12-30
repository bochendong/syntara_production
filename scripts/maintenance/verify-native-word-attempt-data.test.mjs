import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { wordAttemptData, matchesGradedChoice } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);
const { wordSolutionProblem } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const { multipartParts } = load('../../apps/native/src/data/multipart-problem.ts');
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const { buildWordPreviewHistory } = load('../../apps/native/src/qa/word-preview-history.ts');
const fixtures = buildAdditionalPreviewProblems({}, 'handwriting-qa');
const history = buildWordPreviewHistory(Date.UTC(2026, 11, 27));
const problem = (name) => fixtures.find((item) => item.id === 'handwriting-qa-' + name);
const first = (name) => history.get(problem(name).id)[1];
const read = (name) => wordAttemptData(first(name), problem(name));

test('only a matching graded choice reopens marked, never a new draft, reset or pending result', () => {
  const attempt = { answer: { kind: 'choice', selectedOptionIds: ['B'] }, status: 'failed' };
  assert.equal(matchesGradedChoice(attempt, ['B']), true);
  assert.equal(matchesGradedChoice(attempt, ['C']), false);
  assert.equal(matchesGradedChoice(attempt, []), false);
  assert.equal(matchesGradedChoice({ ...attempt, status: 'pending' }, ['B']), false);
  assert.equal(
    matchesGradedChoice({ ...attempt, result: { event: 'answer_reset' } }, ['B']),
    false,
  );
  assert.equal(matchesGradedChoice(undefined, ['B']), false);
});

test('preview submissions keep their own text, scores, feedback and code', () => {
  for (const item of fixtures) {
    for (const attempt of history.get(item.id)) {
      const original = structuredClone(attempt);
      const data = wordAttemptData(attempt, item);
      assert.equal(data.missing, false);
      assert.equal(data.status, attempt.status);
      assert.equal(data.score, attempt.score);
      assert.equal(data.result.feedback, attempt.result.feedback);
      assert.equal(data.answer.code, attempt.answer.code);
      assert.equal(data.answer.text, attempt.answer.text);
      assert.deepEqual(attempt, original);
    }
  }
  assert.equal(read('code-slots').result.caseResults[0].actual, '2');
  assert.match(read('calculation').answer.text, /x\^3/);
});

test('choice, true/false and multiple choice mark only the options submitted', () => {
  assert.deepEqual(read('single-choice').marks, { B: false });
  assert.deepEqual(read('true-false').marks, { A: false });
  assert.deepEqual(read('multiple-choice').marks, { A: true });
  const item = problem('multiple-choice');
  const answer = { selectedOptionIds: ['A', 'B'] };
  const attempt = { ...first('multiple-choice'), answer };
  assert.deepEqual(wordAttemptData(attempt, item).marks, { A: true, B: false });
  assert.deepEqual(wordAttemptData(attempt, { ...item, grading: {} }).marks, {});
});

test('table fallback handles native output and safe integer values without running Python', () => {
  assert.deepEqual(read('table').marks, {
    'r1:output': true,
    'r2:output': true,
    'r3:output': false,
    'r4:output': true,
  });
  const cells = ['-4', '-6', '-1', '4'].map((value, i) => ({
    rowId: 'abcd'[i],
    colId: 'value',
    matcher: 'python_value',
    acceptedAnswers: [value],
  }));
  const item = { type: 'table', grading: { cells } };
  const [passed, partial] = history.get('word-table-signs');
  assert.deepEqual(wordAttemptData(partial, item).marks, {
    'a:value': false,
    'b:value': false,
    'c:value': true,
    'd:value': true,
  });
  assert.deepEqual(Object.values(wordAttemptData(passed, item).marks), [true, true, true, true]);
  const dynamic = {
    type: 'table',
    grading: {
      cells: [
        { ...cells[0], matcher: 'run_check' },
        { ...cells[1], acceptedAnswers: ['[1]'] },
      ],
    },
  };
  assert.deepEqual(wordAttemptData(partial, dynamic).marks, {});
});

test('saved table verdicts survive key changes and exclude expected answers', () => {
  const attempt = {
    ...first('table'),
    result: { cells: [{ key: 'r3:output', correct: true, expected: 'private' }] },
  };
  const data = wordAttemptData(attempt, problem('table'));
  assert.equal(data.marks['r3:output'], true);
  assert.doesNotMatch(JSON.stringify(data), /private/);
  const altered = { ...first('table'), score: 1, status: 'passed' };
  assert.deepEqual(wordAttemptData(altered, problem('table')).marks, {});
});

test('blanks honor local Python, exact and numeric matchers and coherent variants', () => {
  assert.deepEqual(read('fill-inline').marks, { value: true, derivative: true, slope: false });
  const blanks = [
    { id: 'a', matcher: 'python_tokens', acceptedAnswers: ['f(x)'] },
    { id: 'b', matcher: 'numeric_tolerance', tolerance: 0.1, acceptedAnswers: ['10'] },
    { id: 'c', matcher: 'exact', acceptedAnswers: ['ABC'] },
  ];
  const item = { type: 'fill_blank', grading: { blanks } };
  const attempt = {
    ...first('fill-inline'),
    answer: { blanks: { a: 'f( x )', b: '10.01', c: 'abc' } },
  };
  assert.deepEqual(wordAttemptData(attempt, item).marks, { a: true, b: true, c: false });
  const answerVariants = [
    { a: 'f(x)', b: '0', c: 'abc' },
    { a: 'f(y)', b: '10', c: 'abc' },
  ];
  const alternatives = { ...item, grading: { blanks, answerVariants } };
  assert.deepEqual(wordAttemptData(attempt, alternatives).marks, { c: true });
  assert.deepEqual(wordAttemptData(attempt, { ...item, grading: {} }).marks, {});
});

test('multipart lookup follows labels, preserving each answer and independent mark', () => {
  const item = problem('mixed-parts');
  const attempt = structuredClone(first('mixed-parts'));
  attempt.result.parts.reverse();
  const byLabel = (label) =>
    wordAttemptData(
      attempt,
      wordSolutionProblem(
        item,
        multipartParts(item).find((p) => p.label === label),
      ),
      label,
    );
  assert.deepEqual(byLabel('a').marks, { C: true });
  assert.deepEqual(byLabel('b').marks, read('fill-inline').marks);
  assert.equal(byLabel('b').score, 2 / 3);
  assert.deepEqual(byLabel('e').marks, read('table').marks);
  assert.equal(byLabel('f').result.caseResults[0].actual, '2');
  assert.equal(byLabel('g').score, 0);
  assert.equal(byLabel('g').status, 'failed');
  delete attempt.answer.parts.b;
  assert.equal(byLabel('b').missing, true);
  assert.equal(byLabel('b').score, null);
  assert.deepEqual(byLabel('b').marks, {});
  assert.deepEqual(byLabel('b').answer, {});
  assert.deepEqual(byLabel('b').result, {});
  const unsubmitted = attempt.result.parts.find((p) => p.label === 'e');
  Object.assign(unsubmitted, { status: 'pending', submissions: 0, score: 0 });
  assert.equal(byLabel('e').missing, true);
  assert.equal(byLabel('e').score, null);
  assert.equal(byLabel('constructor').missing, true);
});

test('pending grades, errors, resets and pre-reveal snapshots have no inferred verdict', () => {
  for (const event of ['answer_reset', 'solution_viewed', 'hidden_tests_viewed']) {
    const attempt = { ...first('mixed-parts'), result: { event } };
    const data = wordAttemptData(attempt, problem('fill-inline'), 'b');
    assert.deepEqual(data.answer.blanks, attempt.answer.parts.b.blanks);
    assert.equal(data.result.event, event);
    assert.equal(data.score, null);
    assert.equal(data.status, 'pending');
    assert.deepEqual(data.marks, {});
  }
  for (const status of ['pending', 'error']) {
    const data = wordAttemptData({ ...first('table'), status, result: null }, problem('table'));
    assert.equal(data.status, status);
    assert.deepEqual(data.marks, {});
    assert.equal(data.score, null);
  }
});

test('history keeps code, photos, ink and remote image indicators, never private cases', () => {
  const answer = {
    sourceCode: '(define n 4)',
    images: [{ dataUrl: 'data:image/png;base64,AAAA' }],
    handwriting: { pages: [] },
  };
  const result = {
    serverCodeResult: {
      analysis: 'private reference solution',
      publicSummary: { passed: 1, total: 2 },
      secretSummary: { passed: 0, total: 2 },
      publicCases: [
        { id: 'ok', passed: true },
        { id: 'private', hidden: true, passed: false },
      ],
      secretCases: [{ id: 'private' }],
      caseResults: [{ id: 'private', visibility: 'hidden' }],
    },
    runTarget: 'secret',
    caseResults: [{ description: 'private' }],
  };
  const data = wordAttemptData({ ...first('code'), answer, result }, problem('code'));
  assert.equal(data.answer.sourceCode, answer.sourceCode);
  assert.deepEqual(data.answer.images, answer.images);
  assert.deepEqual(data.answer.handwriting, answer.handwriting);
  assert.deepEqual(data.result.serverCodeResult.publicCases, [{ id: 'ok', passed: true }]);
  assert.deepEqual(data.result.serverCodeResult.secretSummary, { passed: 0, total: 2 });
  assert.doesNotMatch(JSON.stringify(data), /private/);
  assert.equal(
    wordAttemptData(
      { ...first('short-answer'), answer: { hasImages: true } },
      problem('short-answer'),
    ).answer.hasImages,
    true,
  );
});
