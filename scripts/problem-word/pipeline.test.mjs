import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { runBatch, select, readJSON, pendingJobs } from './batch.mjs';
import { processProblem } from './worker.mjs';
import { reviewWithModel, checkVerdict, platform, Stop } from './review.mjs';

const { readBook, publicBook } = await platform.import('../../lib/teaching-activity.ts');
const { gradeChoice } = await platform.import('../../lib/word-choice.ts');
const pass = { decision: 'pass', category: 'ok', reason: '已给出独立作答的条件。', action: '' };
const stop = {
  decision: 'stop',
  category: 'context',
  reason: '缺少前问中的定义。',
  action: '请核实函数定义。',
};
function question(id, stem = 'For $x\\in\\mathbb{R}$, determine $x^2$ when $x=3$.') {
  return {
    id,
    courseId: 'test',
    status: 'published',
    title: '题目 ' + id,
    type: 'short_answer',
    publicContent: { type: 'short_answer', stem, explanation: 'explanation-private' },
    grading: { type: 'short_answer', referenceAnswer: 'secret-answer' },
  };
}
function choice(id) {
  return {
    ...question(id),
    type: 'choice',
    points: 4,
    publicContent: {
      type: 'choice',
      stem: 'Select the positive numbers.',
      selectionMode: 'multiple',
      options: [
        { id: 'z', label: '3' },
        { id: 'a', label: '-5' },
        { id: 'b', label: '$6$' },
      ],
    },
    grading: { type: 'choice', correctOptionIds: ['b', 'z'], analysis: 'secret-answer' },
  };
}
function sync(problems) {
  return {
    complete: true,
    courseId: 'test',
    serverTime: 1,
    problems,
    problemIds: problems.map((p) => p.id),
  };
}
async function fixture(t, rows) {
  const dir = await mkdtemp(join(tmpdir(), 'word-pipeline-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = join(dir, 'input.json'),
    out = join(dir, 'out');
  const source = sync(rows);
  await writeFile(input, JSON.stringify(source));
  const reviews = select(source).jobs.map(({ problem, version }) => ({
    id: problem.id,
    version,
    verdict: pass,
  }));
  return { input, out, reviews };
}
async function xml(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  return zip.file('word/document.xml').async('string');
}
test('only full inputs with unique IDs and valid integrity are accepted', async () => {
  assert.throws(() => select(sync([question('x'), question('x')])));
  assert.throws(() => select({ ...sync([]), complete: false }));
  assert.throws(() => select({ ...sync([question('x')]), problemIds: ['y'] }));
  assert.throws(() => select(sync([question('x')]), { ids: ['y'] }));
  const source = await readJSON(
    new URL(
      '../../apps/native/src/data/snapshots/production-problem-bank.v1.json',
      import.meta.url,
    ),
  );
  assert.equal(select(source).jobs.length, source.problems.length);
  source.problems[0].title += 'changed';
  assert.throws(() => select(source));
});

test('unsafe content stops before review even if a reviewer would pass', async () => {
  let calls = 0;
  const c = choice('bad');
  const examples = [
    { ...question('p'), layer: 'private' },
    { ...question('p'), status: 'draft' },
    ...['table', 'code', 'multipart', 'fill_blank', 'unknown'].map((type) => ({
      ...question('x'),
      type,
      publicContent: { type },
      grading: { type },
    })),
    ...[
      { memoryDiagram: {} },
      { racketAnswer: {} },
      { assets: { images: [{ id: 'x', src: 'image' }] } },
      { futureControl: true },
    ].map((mod) => ({ ...c, publicContent: { ...c.publicContent, ...mod } })),
    ...[
      'See the previous question.',
      '题目见上图',
      '未闭合的 $x',
      '$$\\unsupported{x}$$',
      '```python\nx=2',
      '|A|B|\n|---|---|',
      '![image](url)',
      '\u0000',
      '求解。\n参考答案：3',
    ].map((stem) => question('x', stem)),
    { ...c, publicContent: { ...c.publicContent, selectionMode: 'single' } },
    {
      ...c,
      publicContent: {
        ...c.publicContent,
        options: [
          { id: 'a', label: '3' },
          { id: 'b', label: '3' },
        ],
      },
    },
    { ...c, grading: { type: 'choice', correctOptionIds: ['absent'] } },
    { ...c, grading: { type: 'choice', correctOptionIds: ['z', 'z'] } },
  ];
  for (const problem of examples) {
    const r = await processProblem({ problem }, 'agent', () => {
      calls++;
      return 'pass';
    });
    assert.equal(r.status, 'stopped', JSON.stringify(problem));
    assert.equal(r.files, undefined);
    assert.ok(r.reason && r.action);
  }
  assert.equal(calls, 0);
});

test('the reviewer veto is binding, including malformed, ambiguous and incomplete decisions', async () => {
  assert.throws(() => checkVerdict(stop), Stop);
  assert.throws(() => checkVerdict({ ...pass, category: 'context' }));
  assert.throws(() => checkVerdict({ ...pass, action: 'check' }));
  assert.throws(() => checkVerdict({ ...pass, rewrite: 'edit' }));
  for (const reply of [
    { status: 'incomplete', output_text: JSON.stringify(pass) },
    { status: 'completed', output_text: '{' },
  ]) {
    const client = { responses: { create: async () => reply } };
    await assert.rejects(reviewWithModel(client, 'demo', { stem: '?' }));
  }
  const result = await processProblem({ problem: question('x') }, 'agent', async () => {
    throw new Error('secret timeout');
  });
  assert.equal(result.status, 'failed');
  assert.doesNotMatch(JSON.stringify(result), /secret/);
  assert.equal(result.files, undefined);
});

test('parallel reviewed run isolates stops, never writes unreviewed questions and preserves option identities', async (t) => {
  const setup = await fixture(t, [
    choice('x'),
    question('y'),
    question('z'),
    question('missing'),
    question('stale'),
    choice('second'),
  ]);
  setup.reviews[1].verdict = stop;
  setup.reviews[4].version = 'old';
  setup.reviews.splice(3, 1);
  const result = await runBatch({ ...setup, mode: 'reviewed', workers: 3 });
  assert.deepEqual(result.totals, { candidate: 1, converted: 3, stopped: 2, failed: 0 });
  assert.equal(new Set(result.results.map((r) => r.worker)).size, 3);
  assert.deepEqual(
    result.results.filter((r) => r.code).map((r) => r.code),
    ['review_context', 'no_review'],
  );
  const { out } = setup;
  assert.equal((await readdir(join(out, 'students'))).length, 3);
  assert.equal((await readdir(join(out, 'private'))).length, 2);
  const read = (path) => readFile(join(out, path));
  const [first, , written, , , other] = result.results;
  const student = await xml(await read(first.files.student));
  const native = await xml(await read(first.files.native));
  const paper = await xml(await read(written.files.student));
  assert.match(student, /A\. /);
  assert.doesNotMatch(native, /A\. /);
  assert.match(paper, /ℝ/);
  assert.match(paper, /<m:sSup>/);
  assert.doesNotMatch(
    student + native + paper + JSON.stringify(result),
    /secret-answer|explanation-private|correctOptionIds/,
  );
  const book = readBook((await read(first.files.activities)).toString());
  assert.equal(publicBook(book).choices[0].answers, undefined);
  const [q] = book.choices;
  assert.ok(native.includes('w14:paraId="' + q.stem + '"'));
  assert.ok(!(await xml(await read(other.files.native))).includes('w14:paraId="' + q.stem + '"'));
  assert.equal(gradeChoice(q, [q.options[0], q.options[2]]).score, 4);
  assert.equal(gradeChoice(q, [q.options[0]]).score, 0);
  const progress = (await read('progress.jsonl'))
    .toString()
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(new Set(progress.map((r) => r.id)).size, 6);
  await assert.rejects(runBatch({ ...setup, mode: 'reviewed' }), { code: 'EEXIST' });
  const followup = await runBatch({
    input: setup.input,
    out: out + '-next',
    pendingFrom: join(out, 'report.json'),
    mode: 'audit',
  });
  assert.deepEqual(
    followup.results.map((r) => r.id),
    ['missing'],
  );
  const updated = select(sync([question('missing', 'Updated question')]));
  assert.throws(() => pendingJobs(updated.jobs, result), /已变化/);
});

test('audit produces no documents and code snippets preserve indentation and XML characters', async (t) => {
  const p = question('x', 'What is printed?\n```python\nif 2 < 3:\n    print("A&B")\n```');
  const { input, out } = await fixture(t, [p]);
  const report = await runBatch({ input, out });
  assert.equal(report.totals.candidate, 1);
  assert.deepEqual((await readdir(out)).sort(), [
    'progress.jsonl',
    'report.html',
    'report.json',
    'report.md',
  ]);
  const { files } = await processProblem(
    { problem: p, course: 'CSC' },
    'agent',
    async () => 'complete',
  );
  assert.match(await xml(files.student), /    print\("A&amp;B"\)/);
});

test('model mode sends only public question text, handles concurrent replies and continues after rejection or API failure', async (t) => {
  const requests = [];
  let active = 0,
    peak = 0;
  let release;
  const paired = new Promise((resolve) => {
    release = resolve;
  });
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push(body);
    const { stem } = JSON.parse(body.input);
    active++;
    peak = Math.max(peak, active);
    if (active >= 2) release();
    await paired;
    active--;
    res.setHeader('Content-Type', 'application/json');
    if (stem === 'api-error') {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: { message: 'secret from provider' } }));
      return;
    }
    res.end(
      JSON.stringify({
        object: 'response',
        status: 'completed',
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [
              { type: 'output_text', text: JSON.stringify(stem === 'missing data' ? stop : pass) },
            ],
          },
        ],
      }),
    );
  });
  const fallback = setTimeout(() => release(), 10000);
  t.after(() => {
    clearTimeout(fallback);
    server.closeAllConnections();
    server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const config = {
    apiKey: 'test-only',
    baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1',
    modelId: 'test',
  };
  const { input, out } = await fixture(t, [
    question('a', 'missing data'),
    question('b', 'api-error'),
    question('c'),
    choice('d'),
    question('e', 'see previous question'),
  ]);
  const report = await runBatch({ input, out, mode: 'agent', config, workers: 2 });
  assert.deepEqual(
    report.results.map((r) => r.status),
    ['stopped', 'failed', 'converted', 'converted', 'stopped'],
  );
  assert.equal(peak, 2);
  assert.equal(requests.length, 4);
  assert.ok(requests.every((r) => r.store === false && r.text.format.strict));
  assert.doesNotMatch(
    JSON.stringify(requests),
    /explanation-private|secret-answer|correctOptionIds|grading/,
  );
  assert.doesNotMatch(JSON.stringify(report), /secret from provider|test-only/);
  assert.equal((await readdir(join(out, 'students'))).length, 2);
});
