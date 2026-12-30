import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { wordInkRequest, assessWordInk } = await jiti.import(
  '../../apps/native/src/data/word-ink-grading.ts',
);
const { answerAnchor, supportsAnswerInk } = await jiti.import(
  '../../apps/native/src/components/problem-bank/word-ink-answer.ts',
);
const { wordAttemptData } = await jiti.import(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);

const fixture = {
  type: 'table',
  grading: { cells: [{ rowId: 'a', colId: 'value', acceptedAnswers: ['-4'] }] },
  publicContent: { stem: 'Calculate.' },
};
const ink = { points: 2, context: [{ id: 'prompt' }], images: [{ id: 'first' }, { id: 'second' }] };
test('Answer ink stays separate from scratch ink and is disabled for choice and programming', () => {
  for (const kind of ['choice', 'code']) {
    assert.equal(supportsAnswerInk(kind), false);
    assert.throws(() => wordInkRequest({ ...fixture, type: kind }, 'Q', ink, 'en-US'), /不支持/);
  }
  for (const kind of ['table', 'blanks', 'text', 'calculation', 'proof'])
    assert.ok(supportsAnswerInk(kind));
  assert.equal(new Set([answerAnchor(), answerAnchor('a'), answerAnchor('b'), 'page:1']).size, 4);
});
test('Screenshots precede the ordered answer pages and include the correct key and printed points', async () => {
  const result = await assessWordInk(
    fixture,
    'Shared stem and part b',
    ink,
    'en-US',
    async (req) => {
      assert.deepEqual(
        req.images.map((i) => i.id),
        ['prompt', 'first', 'second'],
      );
      assert.equal(req.question, 'Shared stem and part b');
      assert.equal(req.inkPages, 2);
      assert.match(req.referenceAnswer, /-4/);
      assert.match(req.commentPrompt, /满分 2 分/);
      return { score: 75, comment: 'Three out of four.' };
    },
  );
  assert.equal(result.score, 0.75);
  assert.equal(result.status, 'partial');
  const fill = wordInkRequest(
    { ...fixture, type: 'fill_blank', grading: { blanks: [{ id: 'x', acceptedAnswers: ['9'] }] } },
    'Q',
    ink,
    'zh-CN',
  );
  assert.match(fill.referenceAnswer, /"9"/);
  assert.throws(
    () => wordInkRequest(fixture, 'Q', { ...ink, images: Array(4).fill({}) }, 'zh-CN'),
    /完整/,
  );
});
test('Preview and unreadable submissions stay unscored; a recorded table shows only the submitted crop', async () => {
  for (const submit of [
    undefined,
    async () => {
      throw Error('unreadable');
    },
  ]) {
    const result = await assessWordInk(fixture, 'Q', ink, 'zh-CN', submit);
    assert.equal(result.status, 'pending');
    assert.equal(result.score, null);
  }
  const image = { dataUrl: 'data:image/png;base64,YWJj' };
  const answer = wordAttemptData(
    {
      answer: { parts: { b: { images: [image] } } },
      result: {
        parts: [{ label: 'b', wordInk: true, status: 'pending', score: 0, submissions: 1 }],
      },
    },
    fixture,
    'b',
  );
  assert.equal(answer.result.wordInk, true);
  assert.deepEqual(answer.answer.images, [image]);
  assert.equal(answer.score, null);
});

test('A handwritten table never falls through to grading its empty keyboard cells', async () => {
  const { readFileSync } = await import('node:fs');
  const { default: ts } = await import('typescript');
  const { outputText } = ts.transpileModule(
    readFileSync('apps/native/src/components/problem-bank/practice-grading.ts', 'utf8').replaceAll(
      'import.meta.env.VITE_SYNTARA_STAGING_PREVIEW',
      'false',
    ),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  );
  const store = { saveProblemAttempt: async (attempt) => ({ attempt }) };
  const modules = {
    '../../data/repository': { getLocalRepository: async () => store },
    '../../data/word-ink-grading': { assessWordInk },
    '../../data/platform-api-client': {
      gradeNativeAnswer: async () => ({ score: 75, comment: 'Three correct.' }),
    },
    './draft-word-paper': { canGradeDraftTable: () => true },
    '../../data/table-grading': {
      gradeNativeTable: () => assert.fail('Must not grade empty cells'),
    },
  };
  const api = {};
  new Function('require', 'exports', outputText)((id) => modules[id] ?? {}, api);
  for (const draftPreview of [true, false]) {
    const { saved } = await api.gradeAndSaveAnswer({
      currentProblem: fixture,
      answerToSubmit: { kind: 'table', cells: {} },
      ink,
      launch: {},
      draftPreview,
      stem: 'Calculate.',
      language: 'en-US',
      previewStore: store,
    });
    assert.equal(saved.attempt.score, draftPreview ? null : 0.75);
    assert.equal(saved.attempt.status, draftPreview ? 'pending' : 'partial');
    assert.deepEqual(saved.attempt.answer.images, ink.images);
    assert.equal(saved.attempt.result.wordInk, true);
  }
});
