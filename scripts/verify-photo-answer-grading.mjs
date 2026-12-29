import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const network = mock.method(globalThis, 'fetch', () => assert.fail('Network disabled'));
// Exercise real schemas and grading helpers. Keep every service dependency explicit.
function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(resolve(root, file), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(
    (id) => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (id === 'next/server' || id === 'zod') return require(id);
      throw new Error(`Unmocked ${id} in ${file}`);
    },
    mod,
    mod.exports,
  );
  return mod.exports;
}
const photo = load('lib/problem-bank/photo-answer.ts');
const image = {
  id: 'photo-1',
  name: 'answer.png',
  mimeType: 'image/png',
  size: 3,
  dataUrl: 'data:image/png;base64,YWJj',
};
assert.ok(photo.isValidPhotoAnswerUpload(image));
for (const patch of [
  { mimeType: 'image/svg+xml' },
  { size: 4 },
  { dataUrl: 'https://example.com/private' },
  { dataUrl: 'data:image/png;base64,!!!!' },
  { dataUrl: `data:image/png;base64,${'A'.repeat(900000)}`, size: 675000 },
])
  assert.equal(photo.isValidPhotoAnswerUpload({ ...image, ...patch }), false);
const maxImage = {
  ...image,
  mimeType: 'image/jpeg',
  size: photo.MAX_PHOTO_UPLOAD_BYTES,
  dataUrl: `data:image/jpeg;base64,${Buffer.alloc(photo.MAX_PHOTO_UPLOAD_BYTES).toString('base64')}`,
};
assert.ok(photo.isValidPhotoAnswerUpload(maxImage));
assert.ok(
  Buffer.byteLength(JSON.stringify({ images: Array(4).fill(maxImage), text: '答'.repeat(40000) })) <
    4_000_000,
);
const bank = await jiti.import('@/lib/problem-bank/index.ts');
let llmResponse = { score: 80, comment: '计算过程正确，单位遗漏。', readable: true };
let captured;
let modelCalls = 0;
const evaluator = load('lib/server/notebook-problems/evaluate.ts', {
  '@/lib/problem-bank': bank,
  '@/lib/problem-bank/blank-answer-variants': await jiti.import(
    '@/lib/problem-bank/blank-answer-variants.ts',
  ),
  '@/lib/problem-bank/numeric-answer': await jiti.import('@/lib/problem-bank/numeric-answer.ts'),
  '@/lib/problem-bank/calculation-numeric-match': await jiti.import(
    '@/lib/problem-bank/calculation-numeric-match.ts',
  ),
  './exam-grading': await jiti.import('@/lib/server/notebook-problems/exam-grading.ts'),
  '@/lib/server/notebook-problems/judge': {},
  '@/lib/server/notebook-problems/table-evaluate': {},
  '@/lib/ai/llm': {
    callLLM: async (args) => {
      modelCalls++;
      captured = args;
      if (llmResponse instanceof Error) throw llmResponse;
      return { text: JSON.stringify(llmResponse) };
    },
  },
});
const model = { modelId: 'test-vision' };
const makeProblem = (type) => ({
  id: 'problem-1',
  courseId: 'course-1',
  notebookId: 'notebook-1',
  type,
  points: 100,
  publicContent: { type, stem: 'Calculate 6 times 7 and explain.' },
  grading: {
    type,
    referenceAnswer: '42',
    referenceProof: '42',
    acceptedForms: ['42'],
    analysis: 'Six groups of seven.',
  },
});
for (const type of ['calculation', 'short_answer', 'proof']) {
  for (const text of [undefined, '补充说明']) {
    const result = await evaluator.evaluateNotebookNonCodeProblem({
      problem: makeProblem(type),
      answer: { images: [image, image], text },
      model,
      language: 'zh-CN',
    });
    assert.equal(result.status, 'partial');
    assert.equal(result.score, 80);
    assert.equal(captured.messages[0].content.filter((p) => p.type === 'image').length, 2);
    assert.match(captured.messages[0].content[0].text, /Calculate 6 times 7/);
    assert.match(captured.messages[0].content[0].text, /42/);
    const data = JSON.parse(captured.messages[0].content[0].text);
    assert.equal(data.studentAnswer, text ?? '');
    assert.equal(data.studentAnswerImageCount, 2);
    assert.ok(Buffer.isBuffer(captured.messages[0].content[1].image));
    assert.equal(captured.messages[0].content[1].image.toString(), 'abc');
  }
}
for (const response of [
  { readable: false, score: 0, comment: '模糊' },
  { score: '80', comment: 'invalid' },
  { score: 150, comment: 'invalid' },
  {},
  new Error('private provider URL'),
]) {
  llmResponse = response;
  const result = await evaluator.evaluateNotebookNonCodeProblem({
    problem: makeProblem('proof'),
    answer: { images: [image] },
    model,
    language: 'zh-CN',
  });
  assert.equal(result.status, 'error');
  assert.ok(!result.result.feedback.includes('private provider URL'));
}
llmResponse = { score: 80, comment: '步骤正确。', readable: true };
const scoring = load('lib/problem-bank/scoring-policy.ts');
const figurePng =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const answerPng =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const scan = {
  ...image,
  dataUrl: 'data:image/png;base64,' + answerPng,
  size: Buffer.byteLength(answerPng, 'base64'),
};
for (const scope of ['courses', 'notebooks']) {
  const saved = [];
  let previous = 0;
  let problem = makeProblem('calculation');
  const service = {
    countNotebookProblemSubmissions: async () => previous,
    getLatestNotebookProblemSubmission: async () => null,
    createNotebookProblemAttempt: async (args) => {
      saved.push(args);
      return { id: 'attempt-1', ...args };
    },
    getCourseProblemForUser: async () => ({ problem }),
    getNotebookProblemForUser: async () => ({ problem }),
  };
  const route = load(`app/api/${scope}/[id]/problems/[problemId]/attempts/submit/route.ts`, {
    '@/lib/problem-bank/teacher-preview-attempt': load(
      'lib/problem-bank/teacher-preview-attempt.ts',
    ),
    '@/lib/problem-bank/photo-answer': photo,
    '@/lib/server/api-auth': { requireUserId: async () => ({ userId: 'student-1' }) },
    '@/lib/server/json-error-response': { safeRoute: async (fn) => fn() },
    '@/lib/server/resolve-model': { resolveModelFromHeaders: async () => ({ model }) },
    '@/lib/server/request-context': { runWithRequestContext: async (_req, _route, fn) => fn() },
    '@/features/problems/server/evaluate': evaluator,
    '@/features/problems/server/judge': {},
    '@/features/problems': bank,
    '@/features/problems/server/service': service,
    '@/lib/server/notebook-problems/course-identity': {
      resolveNotebookProblemCourseIdentity: async () => ({}),
    },
    '@/lib/problem-bank/scoring-policy': scoring,
  });
  const submit = (answer = { images: [image] }) =>
    route.POST(
      new (require('next/server').NextRequest)('http://localhost/submit', {
        method: 'POST',
        body: JSON.stringify(answer),
      }),
      {
        params: Promise.resolve({
          id: scope === 'courses' ? problem.courseId : problem.notebookId,
          problemId: problem.id,
        }),
      },
    );
  const ok = await submit();
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.attempt.score, 80);
  assert.equal(body.attemptNumber, 1);
  assert.equal(body.remainingSubmissions, null);
  assert.deepEqual(saved[0].answer.images, [image]);
  assert.equal(saved[0].result.feedback.includes('步骤正确'), true);
  // Both routes grade later attempts independently and report an unlimited allowance.
  for (previous of [2, 3]) {
    const calls = modelCalls;
    const count = saved.length;
    const retry = await submit();
    assert.equal(retry.status, 200);
    const response = await retry.json();
    assert.equal(response.attemptNumber, previous + 1);
    assert.equal(response.remainingSubmissions, null);
    assert.equal(response.attempt.score, 80);
    assert.equal(modelCalls, calls + 1);
    assert.equal(saved.length, count + 1);
    assert.equal(saved.at(-1).score, 80);
    assert.equal(saved.at(-1).result.earnedPoints, 80);
    assert.deepEqual(saved.at(-1).answer.images, [image]);
  }
  const savedCount = saved.length;
  for (const failure of [
    { readable: false, score: 0, comment: '模糊' },
    new Error('private provider URL'),
  ]) {
    llmResponse = failure;
    const rejected = await submit();
    assert.equal(rejected.status, 422);
    const error = await rejected.json();
    assert.equal(error.code, 'GRADING_FAILED');
    assert.doesNotMatch(error.error, /private provider URL/);
    assert.equal(saved.length, savedCount);
  }
  const calls = modelCalls;
  for (const invalid of [
    { images: [{ ...image, size: 500 }] },
    { images: Array(5).fill(image) },
    { parts: { b: { images: [{ ...image, size: 500 }] } } },
  ]) {
    assert.equal((await submit(invalid)).status, 400);
    assert.equal(saved.length, savedCount);
    assert.equal(modelCalls, calls);
  }
  const numeric = await submit({ text: '42' });
  assert.equal(numeric.status, 200);
  assert.equal((await numeric.json()).attempt.score, 100);
  assert.equal(modelCalls, calls);

  // The exam figure provides context only. A student photo belongs to its part,
  // and the part uses the server-computed rubric total even if score disagrees.
  const proof = makeProblem('proof');
  problem = {
    ...problem,
    type: 'multipart',
    source: 'pdf',
    publicContent: {
      type: 'multipart',
      stem: 'Use the figure.',
      assets: {
        images: [{ id: 'fig', role: 'context', src: 'data:image/png;base64,' + figurePng }],
      },
      parts: [
        { label: 'a', points: 2, content: problem.publicContent },
        { label: 'b', points: 8, content: proof.publicContent },
      ],
    },
    grading: {
      type: 'multipart',
      parts: [
        { label: 'a', grading: problem.grading },
        {
          label: 'b',
          grading: {
            ...proof.grading,
            rubricCriteria: [{ id: 'steps', description: 'Show the steps', points: 8 }],
          },
        },
      ],
    },
  };
  const parts = { a: { text: '42' }, b: { images: [scan] } };
  llmResponse = {
    score: 0,
    criteria: [{ id: 'steps', earnedPoints: 6 }],
    comment: '步骤正确。',
    readable: true,
  };
  const grouped = await submit({ parts });
  assert.equal(grouped.status, 200);
  const graded = await grouped.json();
  assert.equal(graded.attempt.score, 80);
  assert.deepEqual(
    graded.result.parts.map((part) => part.score),
    [20, 60],
  );
  assert.deepEqual(saved.at(-1).answer.parts, parts);
  assert.equal(modelCalls, calls + 1);
  const content = captured.messages[0].content;
  const prompt = JSON.parse(content[0].text);
  assert.equal(prompt.studentAnswerImageCount, 1);
  assert.equal(prompt.rubric.total, 8);
  assert.deepEqual(
    content.filter((part) => part.type === 'image').map((part) => part.image.toString('base64')),
    [figurePng, answerPng],
  );
  llmResponse = { score: 80, comment: '步骤正确。', readable: true };
}
assert.equal(network.mock.callCount(), 0);
network.mock.restore();
console.log(
  'PASS photo-only, mixed and multipart answers, exam figures and rubrics, safe errors, both submit routes, saved images/score/feedback, unlimited retries and request budget',
);
