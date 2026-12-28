import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewedWordPaper } from '../learn/reviewed-word-paper.mjs';
const version = { id: 'id', courseId: 'eco', type: 'choice', updatedAt: 100 };
const source = {
  ...version,
  title: '题目',
  publicContent: {
    type: 'choice',
    stem: '请选择',
    options: [
      { id: 'a', label: '是' },
      { id: 'b', label: '否' },
    ],
  },
  grading: { type: 'choice', correctOptionIds: ['b'], analysis: '理由' },
};
const text = {
  stem: 'Choose one.',
  options: [
    { id: 'a', label: 'Yes' },
    { id: 'b', label: 'No' },
  ],
};
const edit = {
  ...version,
  translations: { 'en-US': text },
  solution: { analysis: 'Reason', referenceAnswer: 'Do not add' },
};
test('a local edition keeps protected fields and skips unavailable references', () => {
  const copy = structuredClone(source);
  const next = reviewedWordPaper(source, edit);
  assert.deepEqual(source, copy);
  assert.equal(next.publicContent.translations['en-US'].stem, 'Choose one.');
  assert.equal(next.publicContent.stem, '请选择');
  assert.deepEqual(next.grading.presentation, { 'en-US': { analysis: 'Reason' } });
  assert.deepEqual(next.grading.correctOptionIds, ['b']);
  assert.equal(next.grading.analysis, '理由');
  assert.equal(JSON.stringify(next.publicContent).includes('Reason'), false);
});
test('reject stale or mismatched records, reordered options and unexpected fields', () => {
  for (const diff of [
    { updatedAt: 101 },
    { id: 'other' },
    { courseId: 'csc' },
    { type: 'table' },
    { translations: { 'en-US': { options: [...text.options].reverse() } } },
    { solution: { correctOptionIds: ['a'] } },
    { translations: { 'en-US': { assetTexts: [{ id: 'unknown', alt: 'A' }] } } },
  ]) {
    assert.throws(() => reviewedWordPaper(source, { ...edit, ...diff }));
  }
});
test('a changed blank marker or a solution figure cannot be imported as a prompt', () => {
  assert.throws(
    () =>
      reviewedWordPaper(
        {
          ...source,
          type: 'fill_blank',
          publicContent: { type: 'fill_blank', stemTemplate: '{{a}}' },
        },
        { ...version, type: 'fill_blank', translations: { 'en-US': { stemTemplate: '{{b}}' } } },
      ),
    /Blank identifier/,
  );
  assert.throws(
    () =>
      reviewedWordPaper(source, {
        ...version,
        figures: [
          {
            index: 0,
            replace: false,
            image: { id: 'graph', role: 'explanation', src: 'data:image/png;base64,aA==' },
          },
        ],
      }),
    /figure mismatch/,
  );
});
test('part answer translations can only be attached by matching label', () => {
  const row = {
    ...source,
    type: 'multipart',
    publicContent: { type: 'multipart' },
    grading: {
      type: 'multipart',
      parts: [
        { label: 'a', grading: source.grading },
        { label: 'c', grading: { type: 'code' } },
      ],
    },
  };
  const patch = {
    ...version,
    type: 'multipart',
    partSolutions: { a: { analysis: 'Explanation' } },
  };
  const next = reviewedWordPaper(row, patch);
  assert.deepEqual(next.grading.parts[0].grading.presentation, {
    'en-US': { analysis: 'Explanation' },
  });
  assert.deepEqual(next.grading.parts[1], row.grading.parts[1]);
  for (const key of ['b', 'c'])
    assert.throws(
      () => reviewedWordPaper(row, { ...patch, partSolutions: { [key]: patch.partSolutions.a } }),
      /Unknown part/,
    );
});

test('a confirmed transcription error can correct an existing local short answer and duplicate explanation together', () => {
  const before = {
    ...source,
    type: 'short_answer',
    publicContent: { type: 'short_answer', stem: 'Find 85.', explanation: 'Old' },
    grading: { type: 'short_answer', referenceAnswer: '85', analysis: 'Old' },
  };
  const correction = {
    ...version,
    type: 'short_answer',
    englishOriginal: true,
    correctReference: true,
    translations: { 'en-US': { stem: 'Find 8 to the fifth power.' } },
    solution: { referenceAnswer: '32768', analysis: 'Multiply five factors of 8.' },
  };
  const next = reviewedWordPaper(before, correction);
  assert.equal(next.grading.referenceAnswer, '32768');
  assert.equal(next.publicContent.explanation, next.grading.analysis);
  assert.equal(before.grading.referenceAnswer, '85');
  assert.throws(() => reviewedWordPaper({ ...before, grading: {} }, correction), /Missing source/);
});
