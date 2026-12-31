import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { wordInkRequest, assessWordInk } = await jiti.import(
  '../../apps/native/src/data/word-ink-grading.ts',
);
const { answerAnchor, supportsAnswerInk, inkInFrame } = await jiti.import(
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
test('Zoomed page ink is cropped by handout frame and isolated across spread columns', () => {
  const rect = { left: 420, top: -100, width: 400, height: 500 };
  const layers = [
    { anchor: 'page:1', rect: { ...rect, left: 0 } },
    { anchor: 'page:2', rect },
    { anchor: answerAnchor('b'), rect: { ...rect, left: 470, top: 80, width: 250, height: 120 } },
  ];
  const marks = [
    { anchor: 'page:1', points: [{ x: 0.5, y: 0.5 }] },
    {
      anchor: 'page:2',
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.5, y: 0.5 },
      ],
    },
    { anchor: 'page:2', points: [{ x: 0.1, y: 0.8 }] },
    { anchor: answerAnchor('b'), height: 200, points: [{ x: 0.5, y: 0.6 }] },
    { anchor: 'page:2', frame: 1, points: [{ x: 0.5, y: 0.5 }] },
  ];
  const frame = { left: 470, top: 80, width: 250, height: 120 };
  assert.deepEqual(inkInFrame(layers, marks, frame, 0.5), [marks[1], marks[3]]);
  assert.deepEqual(inkInFrame(layers, marks, rect, 0.5), marks.slice(1, 4));
});

test('The same paper accepts annotations everywhere but choice and code never use ink grading', () => {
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

async function gradingFixture(gradeNativeAnswer) {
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
    './ut/edition': { groupExamProblem: (problem) => problem },
    '../../data/local-problem-grading': {
      gradeLocalProblem: (problem) =>
        problem.type === 'choice'
          ? { status: 'passed', score: 1 }
          : { status: 'pending', score: null },
    },
    '../../data/problem-ai-grading': { problemAiGradeRequest: () => ({ points: 100 }) },
    '../../data/platform-api-client': { gradeNativeAnswer },
    '../../data/multipart-problem': {
      partShares: () => [0.5, 0.5],
      gradeLocalPart: (_, part) =>
        part.type === 'choice'
          ? { status: 'passed', score: 1 }
          : { status: 'pending', score: null },
      partAnswerHasContent: (draft) => Boolean(draft.text || draft.selectedOptionIds?.length),
      partQuestionText: () => 'Calculate.',
      aggregatePartResults: () => ({ status: 'partial', score: 0.5 }),
    },
    './draft-word-paper': { canGradeDraftTable: () => true },
    '../../data/table-grading': {
      gradeNativeTable: () => assert.fail('Must not grade empty cells'),
    },
  };
  const api = {};
  new Function('require', 'exports', outputText)((id) => modules[id] ?? {}, api);
  return { api, store };
}

test('A handwritten table never falls through to grading its empty keyboard cells', async () => {
  const events = [];
  const { api, store } = await gradingFixture(async () => {
    events.push('request');
    return { score: 75, comment: 'Three correct.' };
  });
  for (const draftPreview of [true, false]) {
    const { saved } = await api.gradeAndSaveAnswer({
      onAiGrading: (label) => events.push(['grading', label]),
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
    assert.deepEqual(events, draftPreview ? [] : [['grading', undefined], 'request']);
  }
});

test('Local choices skip AI progress and a failed text request returns a pending attempt', async () => {
  const events = [];
  const { api, store } = await gradingFixture(async () => {
    events.push('request');
    throw new Error('offline');
  });
  const submit = (type, answerToSubmit) =>
    api.gradeAndSaveAnswer({
      currentProblem: { ...fixture, type },
      answerToSubmit,
      launch: {},
      draftPreview: false,
      previewStore: store,
      onAiGrading: () => events.push('grading'),
    });
  await submit('choice', { kind: 'choice', selectedOptionIds: ['a'] });
  assert.deepEqual(events, []);
  const { saved } = await submit('proof', { kind: 'text', text: 'Proof' });
  assert.deepEqual(events, ['grading', 'request']);
  assert.equal(saved.attempt.status, 'pending');
  assert.match(saved.attempt.feedback, /offline/);
});

test('The submitted part signals grading while the AI reply is still outstanding', async () => {
  const reply = Promise.withResolvers();
  const { api, store } = await gradingFixture(() => reply.promise);
  const labels = [];
  const submission = api.gradeAndSaveParts({
    currentProblem: fixture,
    parts: ['a', 'b'].map((label) => ({ ...fixture, label, content: fixture.publicContent })),
    savedParts: { results: [], answers: {} },
    partDrafts: {},
    activeDraft: () => undefined,
    inkParts: new Map([['b', ink]]),
    labels: ['b'],
    launch: {},
    draftPreview: false,
    previewStore: store,
    language: 'en-US',
    onAiGrading: (label) => labels.push(label),
  });
  assert.deepEqual(labels, ['b']);
  reply.resolve({ score: 100, comment: 'Correct.' });
  const { results } = await submission;
  assert.deepEqual(
    results.map((part) => part.status),
    ['pending', 'passed'],
  );
});

test('Only handwritten parts of a mixed submission request AI and keep their own annotations', async () => {
  const requests = [];
  const annotations = [{ page: 1, x: 0.55, y: 0.48, correct: false, note: 'Check sign' }];
  const { api, store } = await gradingFixture(async (request) => {
    requests.push(request);
    return { score: 50, comment: 'One sign error', annotations };
  });
  const sheet = { scope: 'sheet', context: [], images: [{ id: 'page1' }] };
  const { results } = await api.gradeAndSaveParts({
    currentProblem: fixture,
    parts: [
      { label: 'a', type: 'choice' },
      { ...fixture, content: fixture.publicContent, label: 'b' },
    ],
    savedParts: { results: [], answers: {} },
    partDrafts: { a: { selectedOptionIds: ['1'] } },
    activeDraft: (_, draft) => draft,
    inkParts: new Map([
      ['a', sheet],
      ['b', sheet],
    ]),
    labels: ['a', 'b'],
    launch: {},
    draftPreview: false,
    previewStore: store,
    language: 'zh-CN',
  });
  assert.equal(requests.length, 1);
  assert.match(requests[0].userAnswer, /完整试卷页/);
  assert.match(requests[0].commentPrompt, /小问 "b"/);
  assert.deepEqual(
    results.map((r) => [r.label, r.score, r.wordInk]),
    [
      ['a', 1, undefined],
      ['b', 0.5, true],
    ],
  );
  assert.deepEqual(results[1].annotations, annotations);
});
