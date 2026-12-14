import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { sortMistakes, mistakeSnippet } = jiti('../../apps/native/src/data/mistake-book.ts');
const { editorAttempts } = jiti('../../apps/native/src/data/practice-editor.ts');
const { restoreProblemAnswer, emptyAnswerForProblem } = jiti(
  '../../apps/native/src/data/local-problem-grading.ts',
);
const { problemLearningArchive } = jiti('../../apps/native/src/data/problem-learning-snapshot.ts');

const problem = (id, extra = {}) => ({
  id,
  title: id,
  type: 'choice',
  publicContent: { options: [{ id: 'x' }, { id: 'y' }, { id: 'z' }] },
  grading: { correctOptionIds: ['z'] },
  ...extra,
});
const row = (problemId, status, lastAttemptAt, attemptedCount = 2, passedCount = 0) => ({
  problemId,
  status,
  lastAttemptAt,
  attemptedCount,
  passedCount,
});

test('a retry starts blank with starter code intact, without resetting or mutating the bank', () => {
  for (const [type, answer] of [
    ['choice', { kind: 'choice', selectedOptionIds: ['y'] }],
    ['code', { kind: 'code', code: 'return 42' }],
    ['short_answer', { kind: 'text', text: 'previous' }],
    ['fill_blank', { kind: 'blanks', blanks: { a: 'value' } }],
    ['table', { kind: 'table', cells: { a: 'value' } }],
    ['multipart', { kind: 'parts', parts: { a: { text: 'old' } } }],
  ]) {
    const p = problem('p', { type, publicContent: { starterCode: 'def f():\n    pass' } });
    const doc = {
      problem: p,
      attempts: [{ answer, result: null }],
      progress: row('p', 'failed', 100),
    };
    const before = structuredClone(doc);
    const restored = restoreProblemAnswer(p, editorAttempts(doc, 'new')[0]?.answer);
    assert.deepEqual(restored, emptyAnswerForProblem(p));
    if (type === 'code') assert.match(restored.code, /def f/);
    assert.deepEqual(editorAttempts(doc)[0].answer, answer);
    assert.deepEqual(doc, before);
  }
});

test('late sync, previous rounds, multipart grades and reset snapshots stay in their own editor', () => {
  const p = problem('p', { type: 'multipart', tags: [] });
  const base = {
    answer: { kind: 'parts', parts: { a: { text: 'original' } } },
    result: { parts: [{ label: 'a', status: 'passed' }] },
  };
  const retry = {
    answer: { kind: 'parts', parts: { b: { text: 'retry' } } },
    result: { mistakeRoundId: 'first', parts: [{ label: 'b', status: 'failed' }] },
  };
  const doc = { problem: p, attempts: [retry, base], progress: row('p', 'failed', 200) };
  assert.deepEqual(editorAttempts(doc, 'first'), [retry]);
  assert.deepEqual(editorAttempts(doc, 'second'), []);
  for (const event of ['answer_reset', 'solution_viewed', 'hidden_tests_viewed']) {
    const snapshot = problemLearningArchive({
      problem: p,
      answer: emptyAnswerForProblem(p),
      event,
      at: 300,
      id: event,
      progress: doc.progress,
      mistakeRoundId: 'second',
    });
    doc.attempts.unshift(snapshot.attempt);
    assert.equal(editorAttempts(doc, 'second')[0], snapshot.attempt);
    assert.deepEqual(snapshot.archive.problemProgress, []);
  }
  assert.deepEqual(editorAttempts(doc), [base]);
  assert.deepEqual(editorAttempts(doc, 'first'), [retry]);
  assert.deepEqual(editorAttempts(doc, 'third'), []);
  assert.equal(doc.attempts.length, 5);
});

test('every problem ever wrong stays in one list until the student removes it', () => {
  const problems = [
    problem('wrong'),
    problem('fixed'),
    problem('removed'),
    problem('back'),
    problem('never'),
  ];
  const records = new Map(
    [
      row('wrong', 'failed', 10),
      row('fixed', 'passed', 20, 2, 1),
      row('removed', 'passed', 30, 2, 1),
      row('back', 'failed', 50, 3, 1),
      row('never', 'passed', 5, 1, 1),
    ].map((r) => [r.problemId, r]),
  );
  const mistakes = new Set(['wrong', 'fixed', 'removed', 'back']);
  const removed = { removed: 40, back: 40 };
  const tabs = Object.fromEntries(
    sortMistakes(problems, mistakes, records, removed).map((e) => [e.problem.id, e.tab]),
  );
  assert.deepEqual(tabs, { wrong: 'book', fixed: 'book', removed: 'removed', back: 'book' });
});

test('a currently failed problem counts even before its attempt history loads', () => {
  const entries = sortMistakes(
    [problem('p')],
    new Set(),
    new Map([['p', row('p', 'partial', 1, 1)]]),
    {},
  );
  assert.equal(entries[0].tab, 'book');
});

test('snippets show the chosen and correct option letters and failing tests', () => {
  assert.deepEqual(
    mistakeSnippet(problem('c'), { answer: { selectedOptionIds: ['y'] }, result: null }),
    {
      mine: '你选了 B',
      detail: '正确 C',
    },
  );
  const code = mistakeSnippet(problem('k', { type: 'code' }), {
    answer: { code: 'x' },
    result: {
      publicSummary: { passed: 3, total: 5 },
      caseResults: [
        { id: '1', description: '空字符串', passed: false },
        { id: '2', description: '普通', passed: true },
      ],
    },
  });
  assert.deepEqual(code, { mine: '没过：空字符串', detail: '3/5 测试通过' });
});
