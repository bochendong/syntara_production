import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { wordAttemptPanels } = (() => {
  const save = { ...extensions };
  try {
    for (const ext of ['.css', '.webp']) extensions[ext] = () => {};
    return load('../../apps/native/src/components/problem-bank/WordAttempt.tsx');
  } finally {
    for (const ext of ['.css', '.webp']) {
      if (save[ext]) extensions[ext] = save[ext];
      else delete extensions[ext];
    }
  }
})();
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordAttemptData } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);
const { buildWordPreviewHistory } = load('../../apps/native/src/qa/word-preview-history.ts');
const { buildAdditionalPreviewProblems } = load(
  '../../apps/native/src/qa/problem-preview-fixtures.ts',
);
const questions = buildAdditionalPreviewProblems({}, 'handwriting-qa');
const history = buildWordPreviewHistory(1_800_000_000_000);

function replay(id, overrides, locale = 'zh-CN') {
  const problem = questions.find((q) => q.id === 'handwriting-qa-' + id);
  const attempt = history.get(problem.id)[1];
  const data = wordAttemptData({ ...attempt, ...overrides }, problem);
  return view(problem, data, locale);
}

function view(problem, data, locale = 'zh-CN') {
  const panels = wordAttemptPanels({
    problem,
    locale,
    fields: wordFieldsFor(problem.publicContent, locale),
    data,
  });
  const paper = renderToStaticMarkup(panels.solution);
  const feedback = renderToStaticMarkup(panels.explanation);
  assert.match(paper, /class="word-response word-solution word-attempt"/);
  assert.doesNotMatch(
    paper,
    /<(button|input|textarea|select)|contenteditable|参考答案|Reference answer/,
  );
  assert.ok(feedback.includes('word-attempt-feedback'));
  return { paper, feedback };
}

test('replay labels only the selected options and never reveals missed answers', () => {
  for (const id of ['single-choice', 'multiple-choice', 'true-false']) {
    const { paper } = replay(id);
    assert.equal(paper.match(/data-selected="true"/g).length, 1);
    assert.equal(paper.match(/class="word-attempt-mark"/g).length, 1);
    assert.doesNotMatch(paper, /正确答案|data-correct/);
    assert.match(paper, id === 'multiple-choice' ? /✓/ : /✗/);
  }
});

test('saved inline, diagram and table values retain their own marks including omitted cells', () => {
  const { paper } = replay('fill-inline');
  assert.equal(paper.match(/data-mark="true"/g).length, 2);
  assert.equal(paper.match(/data-mark="false"/g).length, 1);
  const diagram = replay('fill-figure').paper;
  assert.match(diagram, /word-blank-marker/);
  assert.match(diagram, /data-mark="false">5/);
  const table = replay('table').paper;
  assert.match(table, /data-grid="true"/);
  assert.match(table, /<dd>8 .*?✗/);
  assert.doesNotMatch(table, /NOTHING/);
  const blank = replay('table', {
    answer: { kind: 'table', cells: {} },
    status: 'pending',
    score: null,
  });
  assert.equal(blank.paper.match(/<dd>—/g).length, 4);
  assert.doesNotMatch(blank.paper, /word-attempt-mark/);
});

test('recorded formula, photos and ungraded snapshots stay distinct from the current answer', () => {
  assert.match(replay('calculation').paper, /katex|mathml|<math/);
  const { paper, feedback } = replay('short-answer', {
    answer: {
      kind: 'text',
      images: [{ id: 'a', name: 'submission', dataUrl: 'data:image/png;base64,AA==' }],
    },
    result: { event: 'answer_reset' },
  });
  assert.match(paper, /alt="submission"/);
  const ink = replay('short-answer', {
    answer: {
      handwriting: {
        pages: [
          { imageId: 'first', strokes: [] },
          { imageId: 'second', strokes: [] },
        ],
      },
    },
  });
  assert.equal(ink.paper.match(/<canvas /g).length, 2);
  assert.match(feedback, /未评分/);
  assert.doesNotMatch(feedback, /待批改|%/);
  assert.match(
    replay('short-answer', { answer: { hasImages: true } }, 'en-US').paper,
    /no saved copy/,
  );
});

test('a replay keeps the given example, typeset logic and saved answer separate from the key', () => {
  const { writtenGrid, writtenGridText } = load(
    '../../apps/native/src/components/problem-bank/written-grid.ts',
  );
  const stem = [
    'Translate these statements into Python.',
    '| Propositional logic | Python translation |',
    '|---|---|',
    '| $p \\lor q$ | \x60p or q\x60 (given example) |',
    '| $\\neg p$ | |',
  ].join('\n');
  const problem = {
    type: 'short_answer',
    publicContent: { type: 'short_answer', stem },
    grading: { referenceAnswer: 'must not leak' },
  };
  const { table } = writtenGrid(problem.publicContent);
  const text = writtenGridText(table, { '2:c1': 'my answer', explanation: 'my note' });
  const { paper } = view(
    problem,
    { answer: { text }, marks: {}, status: 'pending', result: {} },
    'en-US',
  );
  assert.match(paper, /<table/);
  assert.match(paper, /katex|mathml|<math/);
  assert.match(paper, /given example/);
  assert.match(paper, /my answer/);
  assert.match(paper, /my note/);
  assert.doesNotMatch(paper, /must not leak/);
});

test('a drawing submission replays the explanation and the saved figure together', () => {
  const { paper } = replay('short-answer', {
    answer: {
      kind: 'text',
      text: 'drawn at the intersection',
      images: [{ id: 'drawn', name: 'figure', dataUrl: 'data:image/png;base64,AA==' }],
    },
  });
  assert.match(paper, /drawn at the intersection/);
  assert.match(paper, /alt="figure"/);
});

test('code is displayed without running it, with saved public checks in the lower box', () => {
  for (const id of ['code', 'code-slots']) {
    const { paper, feedback } = replay(id);
    assert.match(paper, /word-answer-code/);
    assert.match(paper, id === 'code' ? /sum_positive/ : /count_even/);
    assert.doesNotMatch(paper, /公开测试|实际输出/);
    assert.match(feedback, /50%/);
    assert.match(feedback, /公开测试 1\/2/);
    assert.match(feedback, /实际输出/);
  }
});

test('history retains grading checks and aggregates without revealing private tests', () => {
  const { feedback } = replay('code', {
    result: {
      serverCodeResult: {
        secretSummary: { passed: 2, total: 3 },
        caseResults: [{ description: 'secret case', hidden: true, passed: false }],
        designRecipe: [
          { id: 'template', target: 'solve', passed: false, detail: 'Add a base case' },
        ],
      },
    },
  });
  assert.match(feedback, /隐藏测试 2\/3/);
  assert.match(feedback, /设计配方 0\/1/);
  assert.match(feedback, /Add a base case/);
  assert.doesNotMatch(feedback, /secret case/);
});

test('memory diagrams and structured Racket answers keep their original read-only layout', () => {
  const problem = {
    type: 'fill_blank',
    publicContent: {
      type: 'fill_blank',
      blanks: [{ id: 'ref' }],
      memoryDiagram: {
        variables: [{ name: 'a', reference: { blankId: 'ref' } }],
        objects: [{ id: 'id1', pythonType: 'int', value: '5' }],
      },
    },
  };
  const data = {
    answer: { blanks: { ref: 'id9' } },
    result: {},
    score: 0,
    status: 'failed',
    marks: { ref: false },
  };
  const memory = view(problem, data).paper;
  assert.match(memory, /memory-model-value[^>]*><span>id9 .*?✗/);
  assert.doesNotMatch(memory, /word-attempt-fields/);
  const racket = {
    type: 'table',
    publicContent: {
      type: 'table',
      racketAnswer: { mode: 'constants' },
      quickAnswers: ['true', 'false'],
      columns: [
        { role: 'given', id: 'statement' },
        { role: 'answer', id: 'answer' },
      ],
      rows: [{ id: 'q1', cells: { statement: 'First statement' } }],
    },
  };
  const boolean = view(racket, {
    ...data,
    answer: { cells: { 'q1:answer': 'false' } },
    marks: { 'q1:answer': false },
  }).paper;
  assert.match(
    boolean,
    /First statement.*?<code data-code="inline">(?:<span[^>]*>)+false(?:<\/span>)+<\/code>.*?✗/,
  );
  const source = view(racket, { ...data, answer: { sourceCode: '(define first #t)' } }).paper;
  assert.match(source, /word-answer-code/);
  assert.match(source, /define/);
});
