import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
// Install the fixture before importing the pipeline so the provider is never loaded.
const invoke = mock.fn(async () => assert.fail('Unexpected model call'));
load.cache[load.resolve('@/lib/ai/llm')] = { loaded: true, exports: { callLLM: invoke } };
const judge = load('@/lib/server/notebook-problems/judge');
const { normalizeCandidateDraft } = load('@/lib/server/notebook-problems/import.core.drafts');
const {
  ensureImportedDraftAnswers,
  ensureImportedCodeDraftsJudgeReady,
  mergeAnswerRepairDraft,
  promoteFunctionImplementationDrafts,
} = load('@/lib/server/notebook-problems/import.core.llm');

const args = { language: 'en-US', model: { modelId: 'offline' } };
function respond(t, rows) {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Network disabled'));
  invoke.mock.resetCalls();
  invoke.mock.mockImplementation(async () => ({ text: JSON.stringify(rows), usage: {} }));
  return invoke;
}
const question = (draftId, stem, handoutAnswerSize) =>
  normalizeCandidateDraft(
    {
      draftId,
      type: 'short_answer',
      publicContent: { stem, handoutAnswerSize },
      grading: {},
    },
    'pdf',
  );
const answer = (draftId, stem, value) => ({
  draftId,
  type: 'short_answer',
  publicContent: { type: 'short_answer', stem },
  grading: {
    referenceAnswer: value,
    rubricCriteria: [{ id: 'result', points: 1, description: 'Correct result' }],
  },
});

test('answer repair keeps the original PDF size when the response omits or changes it', async (t) => {
  const first = question('a', 'Enter a number.', 'large');
  const second = question('b', 'Explain your reasoning.', 'auto');
  const patch = answer('b', second.publicContent.stem, 'Second');
  patch.publicContent.handoutAnswerSize = 'small';
  respond(t, [patch, answer('a', first.publicContent.stem, 'First')]);
  const { drafts } = await ensureImportedDraftAnswers({ ...args, drafts: [first, second] });
  assert.deepEqual(
    drafts.map((d) => [d.grading.referenceAnswer, d.publicContent.handoutAnswerSize]),
    [
      ['First', 'large'],
      ['Second', 'auto'],
    ],
  );
  assert.equal(first.grading.referenceAnswer, undefined);
});

test('part sizes follow unique labels and matching types, never array position', () => {
  const group = (parts) => ({
    ...question('shared', 'Read the table.', undefined),
    type: 'multipart',
    publicContent: {
      type: 'multipart',
      stem: 'Read the table.',
      parts: parts.map(([label, size, type = 'short_answer']) => ({
        label,
        points: 1,
        content: { type, stem: 'Explain.', handoutAnswerSize: size },
      })),
    },
  });
  const old = group([
    ['a', 'large'],
    ['b', 'auto'],
    ['c', 'large'],
    ['d', 'auto'],
    ['e', 'medium'],
    ['e', 'auto'],
  ]);
  old.publicContent.handoutAnswerSize = 'auto';
  const patch = group([
    ['(b)', 'small'],
    ['a', 'medium'],
    ['c', 'small', 'calculation'],
    ['d', 'small'],
    ['d', 'medium'],
    ['e', 'large'],
    ['new', 'small'],
  ]);
  const before = structuredClone(patch);
  const { publicContent } = mergeAnswerRepairDraft(old, patch);
  assert.deepEqual(
    publicContent.parts.map((p) => p.content.handoutAnswerSize),
    ['auto', 'large', 'small', 'small', 'medium', 'large', 'small'],
  );
  assert.equal(publicContent.handoutAnswerSize, undefined);
  assert.deepEqual(patch, before);

  const original = group([
    ['a', undefined],
    ['b', 'small'],
  ]);
  original.publicContent.handoutAnswerSize = 'large';
  const reordered = mergeAnswerRepairDraft(
    original,
    group([
      ['b', 'auto'],
      ['(a)', 'medium'],
    ]),
  );
  assert.equal(reordered.publicContent.handoutAnswerSize, 'large');
  assert.deepEqual(
    reordered.publicContent.parts.map((p) => p.content.handoutAnswerSize),
    ['small', 'large'],
  );
});

test('missing or conflicting IDs cannot copy a repair onto a different PDF question', async (t) => {
  const drafts = Array.from({ length: 7 }, (_, i) => ({
    ...question('item-' + i, 'Enter a number.', 'large'),
    sourceMeta: { scaffoldIndex: i + 1, topLevelLabel: '3.' + (i + 1) },
  }));
  const patch = (id, sourceMeta) => ({
    ...answer(id, 'Enter a number.', String(sourceMeta.topLevelLabel ?? sourceMeta.scaffoldIndex)),
    sourceMeta,
  });
  respond(t, [
    patch('item-4', { scaffoldIndex: 5 }),
    patch('unknown', { scaffoldIndex: 1 }),
    patch('item-1', { scaffoldIndex: 3 }),
    patch('item-3', { topLevelLabel: '3.4' }),
    patch('item-3', { topLevelLabel: '3.4' }),
    patch(undefined, { scaffoldIndex: 6 }),
    patch(undefined, { topLevelLabel: 'Q3.7' }),
    patch(undefined, {}),
  ]);
  const result = await ensureImportedDraftAnswers({ ...args, drafts });
  assert.deepEqual(
    result.drafts.map((d) => d.grading.referenceAnswer),
    [undefined, undefined, undefined, undefined, '5', '6', 'Q3.7'],
  );
});

test('a structure repair keeps the original answer frame and corrected prompt', async (t) => {
  const draft = question('table', 'Read the data.\n| A | B |\n| --- | --- |\n| 1 |', 'auto');
  const stem = 'Read the data.\n| A | B |\n| --- | --- |\n| 1 | 2 |';
  const model = respond(t, [answer('table', stem, '2')]);
  const {
    drafts: [result],
  } = await ensureImportedCodeDraftsJudgeReady({ ...args, drafts: [draft] });
  assert.equal(model.mock.calls[0].arguments[1], 'problem-bank-structure-repair');
  assert.equal(result.sourceMeta.structureRepairAttempted, true);
  assert.equal(result.publicContent.stem, stem);
  assert.equal(result.publicContent.handoutAnswerSize, 'auto');
});

test('repairs accept unique prompts and both source label formats, and reject contradictory evidence', async (t) => {
  const drafts = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'].map((stem, i) => ({
    ...question(stem, stem, 'large'),
    sourceMeta: { scaffoldIndex: i + 1, structure: { topLevelLabel: '5.' + (i + 1) }, marks: 3 },
  }));
  respond(t, [
    answer(undefined, 'Alpha', 'same stem'),
    {
      ...answer(undefined, 'Updated beta', 'same index'),
      sourceMeta: { scaffoldIndex: '2', marks: 1 },
    },
    { ...answer(undefined, 'Updated gamma', 'same label'), sourceMeta: { topLevelLabel: 'Q5.3' } },
    {
      ...answer('Delta', 'Delta', 'two labels'),
      sourceMeta: { topLevelLabel: '5.4', structure: { topLevelLabel: '5.1' } },
    },
    answer('Epsilon', 'Zeta', 'another question'),
    {
      ...answer('Zeta', 'Zeta', 'wrong nested label'),
      sourceMeta: { structure: { topLevelLabel: '5.5' } },
    },
  ]);
  const result = await ensureImportedDraftAnswers({ ...args, drafts });
  assert.deepEqual(
    result.drafts.map((d) => d.grading.referenceAnswer),
    ['same stem', 'same index', 'same label', undefined, undefined, undefined],
  );
  assert.equal(result.drafts[1].sourceMeta.scaffoldIndex, 2);
  assert.equal(result.drafts[1].sourceMeta.marks, 3);
});

test('function promotion and a reordered partial judge repair preserve the original code area', async (t) => {
  const drafts = ['f', 'g'].map((name, index) => {
    const q = question(name, 'Implement the function ' + name + '.', index ? 'medium' : 'auto');
    return {
      ...q,
      grading: { type: 'short_answer', referenceAnswer: 'def ' + name + '():\n    return 3' },
    };
  });
  const promoted = promoteFunctionImplementationDrafts(drafts);
  assert.deepEqual(
    promoted.map((q) => [q.type, q.publicContent.handoutAnswerSize]),
    [
      ['code', 'auto'],
      ['code', 'medium'],
    ],
  );
  const model = respond(t, [
    {
      draftId: 'g',
      publicContent: { handoutAnswerSize: 'large' },
      solutionCode: 'def g():\n    return 4',
    },
  ]);
  t.mock.method(judge, 'verifyNotebookCodeDraftReferenceAnswer', async (draft) => ({
    passed: draft.grading.solutionCode.endsWith('4'),
    publicTestCount: 2,
    secretTestCount: 3,
    errors: [],
  }));
  const { drafts: result } = await ensureImportedCodeDraftsJudgeReady({
    ...args,
    drafts,
    repairAttempt: 1,
  });
  assert.equal(model.mock.calls[0].arguments[1], 'problem-bank-import-code-repair');
  assert.equal(result[0].sourceMeta.codeRepairAttempted, undefined);
  assert.equal(result[1].sourceMeta.codeRepairAttempted, true);
  assert.match(result[0].grading.solutionCode, /^def f\(\):\n\s+return 3$/);
  assert.match(result[1].grading.solutionCode, /^def g\(\):\n\s+return 4$/);
  assert.deepEqual(
    result.map((q) => q.publicContent.handoutAnswerSize),
    ['auto', 'medium'],
  );
});
