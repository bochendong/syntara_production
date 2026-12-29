import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const {
  AnswerHeading,
  hasWordReference,
  WordAttemptPicker,
  AnswerReview,
  wordReviewPanels,
  ReviewViews,
} = (() => {
  const saved = { ...extensions };
  try {
    for (const key of ['.css', '.webp']) extensions[key] = () => {};
    return {
      ...load('../../apps/native/src/components/handout/AnswerHeading.tsx'),
      ...load('../../apps/native/src/components/handout/ReviewViews.tsx'),
      ...load('../../apps/native/src/components/problem-bank/WordAttemptPicker.tsx'),
      ...load('../../apps/native/src/components/problem-bank/WordReviewPanels.tsx'),
    };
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

test('the answer and its analysis share a single inline body, with no empty second panel', () => {
  const display = (analysis) => {
    const problem = {
      type: 'short_answer',
      publicContent: { type: 'short_answer' },
      grading: { referenceAnswer: 'reference', analysis },
    };
    const panels = wordReviewPanels({ problem, locale: 'zh-CN' });
    return renderToStaticMarkup(createElement(AnswerReview, panels));
  };
  const html = display('why');
  assert.equal(html.match(/class="word-response-body"/g)?.length, 1);
  assert.match(html, /reference.*hl-review-detail.*解析.*why/s);
  assert.doesNotMatch(html, /data-unit|hl-secondary|<dialog/);
  assert.doesNotMatch(display(''), /hl-review-detail|暂无解析/);
});

test('the reference, analysis and every loaded attempt contribute to layout before opening', () => {
  const problem = {
    type: 'short_answer',
    publicContent: { type: 'short_answer' },
    grading: { referenceAnswer: 'solution-text', analysis: 'analysis-text' },
  };
  const records = ['recent', 'older'].map((id) => ({
    id,
    answer: { kind: 'text', text: id + '-text' },
    kind: 'submit',
    status: 'passed',
    score: 1,
    result: { feedback: id + '-feedback' },
  }));
  const render = (mode, selected, reference = true) =>
    renderToStaticMarkup(
      createElement(ReviewViews, {
        options: { problem, locale: 'zh-CN' },
        records,
        reference,
        mode,
        selected,
      }),
    )
      .split('<div class="hl-review"')
      .slice(1);
  const initial = render('answer');
  assert.equal(initial.length, 3);
  assert.match(initial[0], /solution-text.*analysis-text/s);
  assert.match(initial[1], /recent-text.*recent-feedback/s);
  assert.match(initial[2], /older-text.*older-feedback/s);
  for (const [mode, selected, active] of [
    ['answer', undefined, -1],
    ['solution', undefined, 0],
    ['history', 'recent', 1],
    ['history', 'older', 2],
  ]) {
    const views = render(mode, selected);
    assert.equal(views.length, initial.length);
    views.forEach((view, index) => {
      assert.equal(view.startsWith(' inert=""'), index !== active);
      assert.equal(view.replace(/^ inert=""/, ''), initial[index].replace(/^ inert=""/, ''));
    });
  }
  assert.deepEqual(render('answer', undefined, false), initial.slice(1));
});

test('the same answer and history controls stay in place and indicate the active view', () => {
  for (const mode of ['draft', 'solution', 'history']) {
    const html = renderToStaticMarkup(
      createElement(AnswerHeading, {
        show: mode !== 'draft',
        hasKey: true,
        canSubmit: true,
        history: mode === 'history' && createElement('span', null, '暂无作答记录'),
      }),
    );
    const controls = Array.from(
      html.matchAll(/<button([^>]*)>(.*?)<\/button>/gs),
      ([, attrs, body]) => [
        body.replace(/<[^>]*>/g, '').trim(),
        attrs.includes('disabled'),
        attrs.match(/aria-pressed="(true|false)"/)?.[1],
      ],
    );
    assert.deepEqual(controls, [
      ['提交', mode !== 'draft', undefined],
      ['答案', false, String(mode === 'solution')],
      ['记录', false, String(mode === 'history')],
      ['重置', mode !== 'draft', undefined],
    ]);
    assert.doesNotMatch(html, /返回作答|hl-return/);
  }
});

test('history uses an in-frame selector and stays toggleable without records or a reference', () => {
  const records = ['newer', 'older'].map((id, i) => ({
    id,
    createdAt: 2000 - i,
    status: 'passed',
    score: 1,
  }));
  const display = (rows, hasKey) =>
    renderToStaticMarkup(
      createElement(AnswerHeading, {
        show: true,
        hasKey,
        history: createElement(WordAttemptPicker, {
          inline: true,
          records: rows,
          selected: rows.at(-1)?.id,
          select: () => {},
        }),
      }),
    );
  const html = display(records, true);
  assert.match(
    html,
    /作答记录.*较新记录.*<select.*value="older" selected.*较早记录.*查看参考答案.*收起记录/s,
  );
  assert.doesNotMatch(html, /wa-entries|<dialog|退出记录|返回作答/);
  const empty = display([], false);
  assert.match(empty, /暂无作答记录.*收起记录.*aria-pressed="true".*记录<\/button>/s);
  assert.doesNotMatch(empty, /<select|查看参考答案|>答案</);
});

test('reviewing a written answer keeps the same frame edge and leaves the next sheet in place', () => {
  const stem = { height: 83.25, keep: true, page: false, lift: 0, choice: '1' };
  const layout = (height) =>
    practicePages(
      [
        stem,
        { ...stem, keep: false, panel: 'written', reserve: 156, height },
        { ...stem, subquestion: true },
        { ...stem, keep: false, panel: 'control', height: 205 },
      ],
      880,
      1076,
    );
  const base = layout(156);
  for (const h of [269.17, 332.9]) {
    const review = layout(h);
    assert.equal(review.heights[1], base.heights[1]);
    assert.deepEqual([...review.starts], [0, 2]);
    assert.deepEqual(review.continuations, [0, 0]);
  }
  assert.deepEqual(layout(1250).continuations, [1, 0]);
});

test('the reference and previous memory answers use the same read-only stack and objects on paper', () => {
  const problem = {
    type: 'fill_blank',
    publicContent: {
      type: 'fill_blank',
      blanks: [{ id: 'ref' }],
      memoryDiagram: {
        variables: [{ name: 'a', reference: { blankId: 'ref' } }],
        objects: [{ id: 'id1', pythonType: 'int', value: '7' }],
      },
    },
    grading: { blanks: [{ id: 'ref', acceptedAnswers: ['id1'] }], analysis: 'one integer' },
  };
  const display = (replay) =>
    renderToStaticMarkup(
      createElement(AnswerReview, wordReviewPanels({ problem, locale: 'zh-CN', replay })),
    );
  const reference = display();
  const attempt = display({
    id: 'attempt',
    status: 'failed',
    score: 0,
    answer: { kind: 'blanks', blanks: { ref: 'id7' } },
    result: { cells: [{ key: 'ref', correct: false }], feedback: 'try again' },
  });
  for (const html of [reference, attempt]) {
    assert.match(html, /data-static="true".*mc-stack.*mc-heap/s);
    assert.doesNotMatch(html, /mc-palette|memory-model-value|<input|<button|<select/);
  }
  assert.match(reference, /one integer/);
  assert.match(attempt, /data-mark="false"[^>]*>id7</);
  assert.match(attempt, /try again/);
  assert.doesNotMatch(attempt, /one integer/);
});
