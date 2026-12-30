import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { AnswerSizeTools } = load('../../apps/native/src/components/AnswerSizeTools.tsx');
const { bankAnswerSize, mappedAnswerSize } = load('../../apps/native/src/data/response-size.ts');
const { wordAnswerSizes } = load('../../lib/word-answer-size.ts');
const { DraftAnswerSize } = load(
  '../../apps/native/src/components/problem-bank/DraftAnswerSize.tsx',
);
const { changeDraftSize, draftAnswerAreas, draftReviewPatch, sizedDraft } = load(
  '../../apps/native/src/components/problem-bank/draft-answer-size.ts',
);
const { draftWordPaper } = load(
  '../../apps/native/src/components/problem-bank/draft-word-paper.ts',
);

const row = {
  id: 'single',
  title: 'Example',
  type: 'short_answer',
  publicContent: { type: 'short_answer', stem: 'Explain your reasoning.' },
  grading: { type: 'short_answer', referenceAnswer: 'Teacher only.' },
  updatedAt: 713,
  warnings: ['Check the diagram.'],
  reviewFigures: true,
};
const grouped = {
  ...row,
  type: 'multipart',
  id: 'parts',
  publicContent: {
    type: 'multipart',
    stem: 'Shared question.',
    handoutAnswerSize: 'medium',
    parts: [
      { label: 'i', points: 5, content: { type: 'proof', stem: 'Show that…' } },
      {
        label: 'ii',
        points: 1,
        dependsOn: ['i'],
        content: { ...row.publicContent, handoutAnswerSize: 'small' },
      },
    ],
  },
};
function render(problem, changes = new Map(), props = {}) {
  return renderToStaticMarkup(createElement(DraftAnswerSize, { problem, changes, ...props }));
}

test('Word and draft controls share presets, descriptions and pressed states', () => {
  for (const value of wordAnswerSizes) {
    const ribbon = renderToStaticMarkup(
      createElement(AnswerSizeTools, { layout: 'ribbon', value }),
    );
    const draft = render(row, new Map([[-1, value]]));
    const controls = (html) =>
      [...html.matchAll(/title="([^"]+)" aria-label="([^"]+)" aria-pressed="(true|false)"/g)].map(
        ([, title, detail, pressed]) => [title, detail, pressed],
      );
    const buttons = controls(ribbon);
    assert.deepEqual(controls(draft), buttons);
    assert.deepEqual(
      buttons.map(([, detail]) => detail),
      ['小 · 1/8 页', '中 · 1/4 页', '大 · 1/2 页', '自动 · 铺满剩余'],
    );
    assert.deepEqual(
      buttons.map(([, , pressed]) => pressed),
      wordAnswerSizes.map((size) => String(size === value)),
    );
    assert.equal(ribbon.match(/<svg/g)?.length, 4);
    assert.doesNotMatch(draft, /<svg/);
  }
});

test('teacher choices survive a practice preview and override subject-specific layout hints', () => {
  const legacy = {
    ...row,
    title: '证明',
    publicContent: { ...row.publicContent, stem: '证明下列命题。' },
  };
  assert.equal(mappedAnswerSize(legacy), 'large');
  const [area] = draftAnswerAreas(legacy.publicContent);
  for (const size of wordAnswerSizes) {
    const edited = sizedDraft(legacy, changeDraftSize(new Map(), area, size));
    const [preview] = draftWordPaper([edited]).problems;
    assert.equal(bankAnswerSize(preview), size);
    assert.equal(mappedAnswerSize(preview), size);
  }
});

test('invalid part sizes inherit the parent while explicit Auto overrides it', () => {
  const exercise = structuredClone(grouped);
  const [first, second] = exercise.publicContent.parts;
  first.content.handoutAnswerSize = 'invalid';
  second.content.handoutAnswerSize = 'auto';
  const [a, b] = draftAnswerAreas(exercise.publicContent);
  assert.equal(a.inherited, true);
  assert.equal(b.inherited, false);
  assert.equal(a.size, 'medium');
  assert.equal(b.size, 'auto');
  assert.equal(bankAnswerSize(exercise, first), a.size);
  assert.equal(bankAnswerSize(exercise, second), b.size);
});

test('a legacy draft has no selected size until the teacher explicitly chooses one', () => {
  const html = render(row);
  assert.match(html, /沿用原布局/);
  assert.doesNotMatch(html, /aria-pressed="true"|保存大小|Teacher only/);
  assert.equal(sizedDraft(row, new Map()), row);
  const [area] = draftAnswerAreas(row.publicContent);
  for (const [size, title] of [
    ['small', '小 · 1/8 页'],
    ['medium', '中 · 1/4 页'],
    ['large', '大 · 1/2 页'],
    ['auto', '自动 · 铺满剩余'],
  ]) {
    const changed = changeDraftSize(new Map(), area, size);
    const next = sizedDraft(row, changed);
    assert.deepEqual(next.publicContent, { ...row.publicContent, handoutAnswerSize: size });
    assert.ok(render(row, changed).includes('aria-pressed="true">' + title));
    assert.match(render(row, changed), /保存大小/);
  }
  assert(!('handoutAnswerSize' in row.publicContent));
});

test('each part shows its effective size and only explicit changes override inherited values', () => {
  const [a, b] = draftAnswerAreas(grouped.publicContent);
  assert.equal(a.size, 'medium');
  assert.equal(b.size, 'small');
  assert.match(render(grouped), /小问 i · 中.*小问 ii · 小/);
  const one = changeDraftSize(new Map(), b, 'auto');
  const both = changeDraftSize(one, a, 'large');
  assert.match(render(grouped, both), /撤销本问.*撤销全部/);
  assert.doesNotMatch(render(grouped, one), /撤销全部/);
  const next = sizedDraft(grouped, both);
  assert.equal(next.publicContent.handoutAnswerSize, 'medium');
  assert.deepEqual(
    next.publicContent.parts.map((p) => p.content.handoutAnswerSize),
    ['large', 'auto'],
  );
  const back = changeDraftSize(both, a, 'medium');
  assert.deepEqual(back, one);
  assert.equal(both.size, 2);
  const revised = sizedDraft(grouped, back);
  assert.equal(revised.publicContent.parts[0], grouped.publicContent.parts[0]);
  assert.deepEqual(revised.publicContent.parts[1].dependsOn, ['i']);
  assert.equal(revised.publicContent.parts[1].points, 1);
  assert(!('handoutAnswerSize' in grouped.publicContent.parts[0].content));
  assert.equal(grouped.publicContent.parts[1].content.handoutAnswerSize, 'small');
  assert.equal(sizedDraft(grouped, changeDraftSize(back, b, 'small')), grouped);
});

test('Word trial and revision-guarded save use the same snapshot without confirming any figure', () => {
  const [a] = draftAnswerAreas(grouped.publicContent);
  const edited = sizedDraft(grouped, changeDraftSize(new Map(), a, 'auto'));
  const paper = draftWordPaper([row, edited], edited);
  assert.equal(paper.launch.initialProblemId, paper.problems[1].id);
  const publicContent = paper.problems[1].publicContent;
  assert.equal(publicContent.parts[0].content.handoutAnswerSize, 'auto');
  assert.deepEqual(draftReviewPatch(grouped, { kind: 'size', publicContent }), {
    draftRevision: 713,
    publicContent,
  });
  assert.deepEqual(draftReviewPatch(grouped, { kind: 'figure', publicContent }), {
    draftRevision: 713,
    publicContent,
    grading: grouped.grading,
  });
  assert.deepEqual(draftReviewPatch(grouped, { kind: 'confirmFigures' }), {
    draftRevision: 713,
    confirmFigures: true,
  });
  assert.equal(edited.reviewFigures, true);
  assert.equal(edited.warnings, grouped.warnings);
});

test('a pending crop or a save disables all four controls', () => {
  const pending = render(row, new Map(), { pendingFigure: true });
  assert.equal(pending.match(/disabled=""/g)?.length, 4);
  assert.match(pending, /先保存题图或清除选区/);
  assert.equal(render(row, new Map(), { busy: true }).match(/disabled=""/g)?.length, 4);
});
