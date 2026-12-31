import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
// The only model layer in this harness is a local responder. Reject any new dependency.
const modules = {
  '@/lib/problem-bank': await jiti.import('@/lib/problem-bank/index.ts'),
  '@/lib/ai/llm': {
    async callLLM({ model, ...request }) {
      model.calls.push(request);
      return { text: JSON.stringify(model.response) };
    },
  },
  './exam-grading': await jiti.import('@/lib/server/notebook-problems/exam-grading.ts'),
  '@/lib/problem-bank/blank-answer-variants': await jiti.import(
    '@/lib/problem-bank/blank-answer-variants.ts',
  ),
  '@/lib/problem-bank/numeric-answer': {},
  '@/lib/problem-bank/calculation-numeric-match': {},
  '@/lib/server/notebook-problems/judge': {},
  '@/lib/server/notebook-problems/table-evaluate': {},
};
const code = ts.transpileModule(
  readFileSync(root + 'lib/server/notebook-problems/evaluate.ts', 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const evaluator = {};
new Function('require', 'exports', code)((id) => {
  assert.ok(Object.hasOwn(modules, id), id);
  return modules[id];
}, evaluator);
const grade = evaluator.evaluateNotebookNonCodeProblem;
const gradeGroup = evaluator.evaluateNotebookMultipartProblem;
const language = 'en-US';
const modelFor = (response) => ({
  calls: [],
  response: { comment: 'Feedback', readable: true, ...response },
});
const criterion = (id, points) => ({ id, points, description: 'Check ' + id });
const award = (id, earnedPoints) => ({ id, earnedPoints });
const right = { selectedOptionIds: ['A'] };
const text = { text: 'My reasoning' };
const choices = (weights) => {
  const parts = weights.map((points, i) => ({
    label: 'p' + i,
    points,
    content: {
      type: 'choice',
      stem: 'Select one',
      options: [
        { id: 'A', label: 'One' },
        { id: 'B', label: 'Two' },
      ],
    },
  }));
  return {
    id: 'parent',
    source: 'pdf',
    type: 'multipart',
    points: 100,
    publicContent: { type: 'multipart', stem: 'Shared problem', parts },
    grading: {
      type: 'multipart',
      parts: parts.map(({ label }) => ({
        label,
        grading: { type: 'choice', correctOptionIds: ['A'] },
      })),
    },
  };
};
const essay = (type = 'short_answer') => ({
  id: 'written',
  source: 'pdf',
  type,
  points: 100,
  publicContent: { type, stem: 'Show the argument' },
  grading: {
    type,
    ...(type === 'proof' ? { referenceProof: 'By induction' } : { referenceAnswer: 'Reasoning' }),
    rubric: 'Accept equivalent arguments.',
    rubricCriteria: [criterion('method', 60), criterion('result', 40)],
  },
});
const allCorrect = (problem) => ({
  parts: Object.fromEntries(problem.publicContent.parts.map(({ label }) => [label, right])),
});

test('multipart totals conserve cents for equal, weighted, fractional and zero shares', async () => {
  for (const [weights, expected] of [
    [
      [0, 0, 0],
      [33.34, 33.33, 33.33],
    ],
    [
      [1, 1, 1, 1, 1, 1],
      [16.67, 16.67, 16.67, 16.67, 16.66, 16.66],
    ],
    [
      [1, 0, 2],
      [33.33, 0, 66.67],
    ],
    [
      [0.1, 0.2, 0.3],
      [16.67, 33.33, 50],
    ],
    [
      [4, 6],
      [40, 60],
    ],
  ]) {
    const problem = choices(weights);
    const result = await gradeGroup({ problem, answer: allCorrect(problem), language });
    assert.equal(result.status, 'passed');
    assert.equal(result.score, 100);
    assert.equal(result.result.earnedPoints, 100);
    assert.deepEqual(
      result.result.parts.map((p) => p.score),
      expected,
    );
    assert.deepEqual(
      result.result.parts.map((p) => p.points),
      expected,
    );
    assert.deepEqual(
      problem.publicContent.parts.map((p) => p.points),
      weights,
    );
  }
  const problem = choices([0, 0, 0]);
  const partial = await gradeGroup({
    problem,
    answer: { parts: { p0: right, p1: { selectedOptionIds: ['B'] } } },
    language,
  });
  assert.equal(partial.score, 33.34);
  assert.deepEqual(
    partial.result.parts.map((p) => p.status),
    ['passed', 'failed', 'pending'],
  );
});

test('resubmission preserves old full credit and history across cent corrections', async () => {
  for (const n of [3, 6]) {
    const problem = choices(Array(n).fill(0));
    const oldPoints = Math.round(10000 / n) / 100;
    const previous = {
      answer: allCorrect(problem),
      result: {
        parts: problem.publicContent.parts.map(({ label }) => ({
          label,
          score: oldPoints,
          points: oldPoints,
          status: 'passed',
          submissions: 3,
          gradedAt: 7,
        })),
      },
    };
    const result = await gradeGroup({
      problem,
      previous,
      answer: { parts: { p1: right } },
      language,
    });
    assert.equal(result.score, 100);
    assert.ok(result.result.parts.every((p) => p.score === p.points));
    assert.equal(result.result.parts[1].submissions, 4);
    assert.equal(result.result.parts[0].submissions, 3);
    assert.equal(result.result.parts[0].gradedAt, 7);
    assert.equal(previous.result.parts[0].score, oldPoints);
  }
});

test('PDF essays and proofs use private criteria, never the provider total or in-band instructions', async () => {
  for (const type of ['short_answer', 'proof']) {
    const problem = essay(type);
    const marker = 'SAMPLE_UNTRUSTED_TEXT';
    problem.publicContent.stem += marker;
    problem.grading.rubric += marker;
    problem.grading.rubricCriteria[0].description += marker;
    const model = modelFor({ criteria: [award('result', 20), award('method', 60)], score: 0 });
    const result = await grade({
      problem,
      answer: { text: marker },
      language,
      model,
      textPassRatio: 0.8,
    });
    assert.equal(result.status, 'passed');
    assert.equal(result.score, 80);
    assert.equal(result.result.earnedPoints, 80);
    assert.equal(model.calls.length, 1);
    const { system, prompt } = model.calls[0];
    assert.ok(!system.includes(marker));
    assert.ok(system.includes('earnedPoints'));
    assert.ok(!system.includes('accuracy (45)'));
    const data = JSON.parse(prompt);
    assert.deepEqual(data.rubric.criteria, problem.grading.rubricCriteria);
    assert.equal(data.rubric.description, problem.grading.rubric);
    assert.equal(data.studentAnswer, marker);
    assert.deepEqual(data.reference, [type === 'proof' ? 'By induction' : 'Reasoning']);
  }
});

test('invalid or absent PDF criteria and non-PDF essays keep generic scoring', async () => {
  for (const rubricCriteria of [
    undefined,
    [],
    [criterion('only', 99)],
    [criterion('zero', 0)],
    [criterion('same', 40), criterion('same', 60)],
    [criterion('', 100)],
    [criterion('debit', -1), criterion('credit', 101)],
  ]) {
    const problem = essay();
    problem.grading.rubricCriteria = rubricCriteria;
    const model = modelFor({ score: 75 });
    assert.equal((await grade({ problem, model, answer: text, language })).score, 75);
    assert.match(
      model.calls[0].system,
      /accuracy \(45\).*knowledge \(25\).*reasoning \(20\).*clarity \(10\)/,
    );
    assert.ok(!('rubric' in JSON.parse(model.calls[0].prompt)));
  }
  const problem = { ...essay('proof'), source: 'manual' };
  problem.publicContent.assets = { images: [figure(white)] };
  const model = modelFor({ score: 65 });
  assert.equal((await grade({ problem, model, answer: text, language: 'zh-CN' })).score, 65);
  assert.match(model.calls[0].system, /45 分.*25 分.*20 分.*10 分/);
  assert.equal(model.calls[0].messages, undefined);
});

test('incomplete, duplicate, unknown and out-of-range awards fail without a substitute score', async () => {
  const problem = essay();
  for (const criteria of [
    undefined,
    [],
    [award('method', 50)],
    [award('method', 10), award('method', 20)],
    [award('other', 0), award('result', 20)],
    ...[-1, 61, null, '50'].map((value) => [award('method', value), award('result', 20)]),
  ]) {
    const model = modelFor({ criteria, score: 100 });
    const result = await grade({ problem, model, answer: text, language });
    assert.equal(result.status, 'error');
    assert.equal(result.score, 0);
  }
});

const white =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const black =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const figure = (src, role = 'question') => ({
  id: 'fig-' + role,
  role,
  src,
  mimeType: 'image/png',
});
const photo = {
  id: 'scan',
  name: 'solution.png',
  dataUrl: black,
  mimeType: 'image/png',
  size: Buffer.from(black.split(',')[1], 'base64').length,
};
const imageData = (items) =>
  items.filter((item) => item.type === 'image').map((item) => item.image.toString('base64'));

test('shared and part figures are context, isolated from submitted images and untrusted links', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Network disabled'));
  const problem = choices([2, 3]);
  const written = essay();
  problem.publicContent.assets = {
    images: [figure(white, 'context'), figure(black, 'explanation')],
  };
  problem.publicContent.parts[1].content = {
    ...written.publicContent,
    assets: {
      images: [
        figure(black, 'option'),
        figure(white, 'context'),
        figure('https://invalid.example/asset.png'),
        figure('/file/local.png'),
        figure('data:image/png;base64,YWJj'),
        figure('data:image/svg+xml;base64,YWJj'),
        { ...figure(black.replace('image/png', 'image/jpeg')), mimeType: 'image/jpeg' },
      ],
    },
  };
  problem.grading.parts[1].grading = written.grading;
  const answer = { parts: { p0: right, p1: { images: [photo] } } };
  const model = modelFor({ criteria: [award('method', 60), award('result', 20)] });
  const result = await gradeGroup({ problem, answer, model, language });
  assert.equal(result.score, 88);
  assert.equal(result.result.parts[1].score, 48);
  assert.equal(model.calls.length, 1);
  assert.deepEqual(result.answer, answer);
  assert.equal(result.answer.parts.p1.images.length, 1);
  const msg = model.calls[0].messages[0];
  assert.equal(msg.role, 'user');
  assert.equal(JSON.parse(msg.content[0].text).unavailableQuestionFigures, 5);
  assert.ok(!JSON.stringify(msg).includes('invalid.example'));
  assert.match(msg.content[1].text, /Question figures/);
  assert.deepEqual(
    imageData(msg.content),
    [white, black, black].map((x) => x.split(',')[1]),
  );
  assert.match(msg.content.at(-2).text, /Student answer images/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('a question figure cannot substitute for a student answer', async () => {
  const problem = essay();
  problem.publicContent.assets = { images: [figure(white), figure(black, 'explanation')] };
  const model = modelFor({ readable: false });
  assert.equal((await grade({ problem, model, answer: {}, language })).status, 'error');
  assert.equal(model.calls.length, 0);
  const unreadable = await grade({ problem, model, answer: text, language });
  assert.equal(unreadable.status, 'error');
  assert.equal(unreadable.result.correct, null);
  assert.deepEqual(imageData(model.calls[0].messages[0].content), [white.split(',')[1]]);
  assert.equal(JSON.parse(model.calls[0].messages[0].content[0].text).studentAnswerImageCount, 0);
});

test('legacy part weights are normalized once and malformed resubmission keeps the previous grade', async () => {
  const problem = choices([2, 3]);
  const written = essay();
  written.grading.rubricCriteria = [criterion('method', 2), criterion('result', 1)];
  problem.publicContent.parts[1].content = written.publicContent;
  problem.grading.parts[1].grading = written.grading;
  const model = modelFor({ criteria: [award('method', 2), award('result', 0)] });
  const previous = await gradeGroup({
    problem,
    model,
    answer: { parts: { p0: right, p1: text } },
    language: 'zh-CN',
  });
  assert.equal(previous.score, 80);
  assert.deepEqual(
    previous.result.parts.map((x) => [x.score, x.points]),
    [
      [40, 40],
      [40, 60],
    ],
  );
  assert.equal(JSON.parse(model.calls[0].prompt).rubric.total, 3);
  const invalid = modelFor({ score: 100 });
  const result = await gradeGroup({
    problem,
    previous,
    model: invalid,
    answer: { parts: { p0: right, p1: text } },
    language,
  });
  assert.equal(result.score, 80);
  assert.equal(result.result.parts[1].submissions, 1);
  assert.equal(result.result.parts[0].submissions, 2);
});

test('blank points distribute the question total while feedback counts correct fields', async () => {
  const problem = {
    type: 'fill_blank',
    points: 8,
    publicContent: { type: 'fill_blank' },
    grading: {
      type: 'fill_blank',
      blanks: [
        { id: 'a', acceptedAnswers: ['2'] },
        { id: 'b', acceptedAnswers: ['5'], points: 3 },
      ],
    },
  };
  const result = await grade({ problem, answer: { blanks: { b: '5' } }, language });
  assert.equal(result.score, 6);
  assert.equal(result.status, 'partial');
  assert.match(result.result.feedback, /1\/2/);
});
