import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { AnswerHeading, hasWordReference } = (() => {
  const saved = { ...extensions };
  try {
    for (const key of ['.css', '.webp']) extensions[key] = () => {};
    return load('../../apps/native/src/components/handout/AnswerHeading.tsx');
  } finally {
    for (const key of ['.css', '.webp'])
      if (saved[key]) extensions[key] = saved[key];
      else delete extensions[key];
  }
})();
const { gradeLocalProblem, restoreProblemAnswer, answerHasContent } = load(
  '../../apps/native/src/data/local-problem-grading.ts',
);
const { gradeLocalPart } = load('../../apps/native/src/data/multipart-problem.ts');
const { practicePages } = load('../../apps/native/src/data/handout-layout.ts');
const { wordAttemptData } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');

test('shared control row never advertises an absent reference or analysis alone', () => {
  const problem = {
    type: 'short_answer',
    publicContent: { type: 'short_answer' },
    grading: { analysis: 'Consider both cases.' },
  };
  const markup = () =>
    renderToStaticMarkup(
      createElement(AnswerHeading, {
        show: false,
        busy: false,
        canSubmit: false,
        hasKey: hasWordReference(problem, undefined),
      }),
    );
  assert.doesNotMatch(markup(), /查看参考答案|>答案</);
  assert.match(markup(), /提交.*记录.*重置/);
  problem.grading.referenceAnswer = '42';
  assert.match(markup(), /查看参考答案/);
  const choice = {
    type: 'choice',
    publicContent: {
      type: 'choice',
      options: [
        { id: 'a', label: 'first' },
        { id: 'b', label: 'second' },
      ],
    },
    grading: { correctOptionIds: ['unknown'] },
  };
  assert.equal(hasWordReference(choice), false);
  assert.equal(hasWordReference(choice, undefined, undefined, ['b']), true);
  const fill = {
    type: 'fill_blank',
    publicContent: {
      type: 'fill_blank',
      stemTemplate: '1+1={{n}}',
      blanks: [{ id: 'n', answerKind: 'number' }],
    },
    grading: { blanks: [{ id: 'n', acceptedAnswers: ['2'] }] },
  };
  assert.ok(hasWordReference(fill, wordFieldsFor(fill.publicContent)));
});

test('local Word answers restore an editable document and isolate multipart history', () => {
  const problem = { type: 'proof', publicContent: { type: 'proof' }, grading: {} };
  const draft = { kind: 'text', text: '$x=y$', wordDocx: 'DOCX_PACKAGE', images: [] };
  assert.deepEqual(restoreProblemAnswer(problem, draft), draft);
  const attempt = {
    answer: { kind: 'parts', parts: { a: draft, b: { text: 'next' } } },
    status: 'pending',
    score: null,
    result: { submittedLabels: ['a', 'b'] },
  };
  assert.equal(wordAttemptData(attempt, problem, 'a').answer.wordDocx, draft.wordDocx);
  assert.equal(wordAttemptData(attempt, problem, 'b').answer.wordDocx, undefined);
});

test('short parts share paper and a growing Word answer retains its own continuations', () => {
  const stem = { height: 50, keep: true, page: false, lift: 0, choice: '1' };
  const box = { ...stem, keep: false, panel: 'control', height: 160 };
  const units = [
    stem,
    box,
    { ...stem, subquestion: true },
    box,
    { ...stem, subquestion: true },
    { ...box, panel: 'written', reserve: 140, height: 1800 },
  ];
  const layout = practicePages(units, 850, 1050);
  assert.deepEqual([...layout.starts], [0]);
  assert.deepEqual(layout.continuations, [2]);
  const next = practicePages([stem, box, stem, box], 850, 1050);
  assert.deepEqual([...next.starts], [0, 2]);
});

test('a bank sketch uses bindings and aliasing for grading in both single and multipart problems', () => {
  const memoryDiagram = {
    variables: [
      { name: 'a', reference: { blankId: 'a' } },
      { name: 'b', reference: { blankId: 'b' } },
    ],
    objects: [
      { id: 'id1', pythonType: 'list', value: ['id2'] },
      { id: 'id2', pythonType: 'int', value: '7' },
    ],
  };
  const publicContent = { type: 'fill_blank', blanks: [{ id: 'a' }, { id: 'b' }], memoryDiagram };
  const grading = {
    blanks: publicContent.blanks.map(({ id }) => ({ id, acceptedAnswers: ['id1'] })),
  };
  const problem = { type: 'fill_blank', publicContent, grading };
  const sketch = {
    frames: [],
    values: {},
    variables: [
      { name: 'b', reference: 'id90' },
      { name: 'a', reference: 'id90' },
    ],
    objects: [
      { id: 'id40', pythonType: 'int', value: '7' },
      { id: 'id90', pythonType: 'list', value: ['id40'] },
    ],
  };
  const answer = {
    kind: 'blanks',
    blanks: {},
    drawing: { free: true, sketch, layout: { o1: { x: 33, y: 12 } } },
  };
  assert.ok(answerHasContent(answer));
  assert.deepEqual(restoreProblemAnswer(problem, answer), answer);
  assert.equal(gradeLocalProblem(problem, answer).score, 1);
  assert.equal(
    gradeLocalPart(problem, { type: 'fill_blank', content: publicContent, grading }, answer).score,
    1,
  );
  sketch.variables[0].reference = 'id91';
  sketch.objects.push({ id: 'id91', pythonType: 'list', value: ['id40'] });
  assert.equal(gradeLocalProblem(problem, answer).score, 0);
  assert.equal(gradeLocalProblem(problem, { kind: 'blanks', blanks: { a: 'id1' } }).score, 0.5);
});
