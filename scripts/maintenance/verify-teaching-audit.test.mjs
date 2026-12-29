import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import ts from 'typescript';
import {
  assess,
  compareAudits,
  digest,
  meter,
  reviewForm,
  selectPlan,
  summarize,
  videoSkipReason,
} from '../course-ai-eval/assessment.mjs';
import { renderReport } from '../course-ai-eval/report.mjs';
import { createReplay } from '../course-ai-eval/native-replay.mjs';
import { checkedVerdicts, reviewerInput } from '../course-ai-eval/codex-review.mjs';

const root = new URL('../../', import.meta.url);
const load = createJiti(import.meta.url, { alias: { '@': fileURLToPath(root) } });
const { detectExplainSubject, explainMethodSection } = await load.import(
  '../../lib/chat/explain-method.ts',
);
const { nativeChatRequestSchema } = await load.import('../../features/native-ai/server/schema.ts');
const prompt = await load.import('../../features/native-ai/server/prompt.ts');
const { consumeNativeChat } = await load.import('../../apps/native/src/data/browser-platform.ts');

const counters = {
  inputTokens: 1000,
  outputTokens: 200,
  cachedInputTokens: 500,
  reasoningTokens: 15,
  finishReason: 'stop',
};
const model = { provider: 'openai', model: 'openai:gpt-6.3-astra', ...counters, steps: [counters] };
const good = { answer: '一个示例。', calls: [model], evidence: {} };
const sample = {
  id: 'case',
  question: '说明一下',
  rubric: '检查解释是否完整。',
  course: 'python',
  expect: {},
};
const suite = { courses: { python: { name: 'CPSC 103' } }, cases: [sample] };
const fixture = (overrides) =>
  nativeChatRequestSchema.parse({
    requestId: 'test',
    surface: 'desktop',
    course: { id: 'math', name: 'CPSC 103' },
    messages: [{ role: 'user', text: '为什么？' }],
    context: {},
    ...overrides,
  });

test('seeded group quotas are stable and fail rather than reusing a question', () => {
  const rows = Array.from({ length: 28 }, (_, i) => ({
    ...sample,
    id: 'q' + i,
    question: '题 ' + i,
    group: i < 14 ? 'a' : 'b',
  }));
  const dataset = { ...suite, cases: rows, quota: { a: 10, b: 10 } };
  const first = selectPlan(dataset, 'run-7').plan;
  assert.equal(first.cases.length, 20);
  assert.equal(first.cases.filter((x) => x.group === 'b').length, 10);
  assert.deepEqual(
    first.cases,
    selectPlan({ ...dataset, cases: rows.toReversed() }, 'run-7').plan.cases,
  );
  assert.notDeepEqual(first.cases, selectPlan(dataset, 'other').plan.cases);
  assert.throws(() => selectPlan({ ...dataset, quota: { a: 100 } }, 'x'));
  assert.throws(() =>
    selectPlan({ ...dataset, cases: [...rows, { ...sample, question: '题　０' }] }, 'x'),
  );
  assert.throws(() => selectPlan({ ...suite, cases: [{ ...sample, id: '../other' }] }, 'x'));
  assert.throws(() =>
    selectPlan({ ...suite, cases: [{ ...sample, expect: { requreSource: true } }] }, 'x'),
  );
});

test('meter includes intermediate calls, respects each pricing tier and separates video costs', () => {
  const a = { ...counters, inputTokens: 140000 };
  const b = { ...counters, inputTokens: 145000 };
  const tool = { provider: model.provider, model: model.model, steps: [a, b] };
  const video = {
    usage: {
      attempts: 3,
      estimatedBaseUsd: 0.08,
      storyboard: { attempts: 1, reported: 1, estimatedBaseUsd: 0.06 },
      narration: { attempts: 2, reported: 2, estimatedBaseUsd: 0.02 },
    },
  };
  const m = meter([tool, model], video);
  assert.equal(m.steps, 3);
  assert.equal(m.requests, 2);
  assert.equal(m.videoCalls, 3);
  assert.equal(m.input, 286000);
  assert.equal(m.output, 600);
  const expected = (284500 * 8 + 1500 * 0.4 + 600 * 40) / 1e6;
  assert.ok(Math.abs(m.totalUsd - expected - 0.08) < 1e-9);
  assert.ok(m.uncachedUsd > m.textUsd);
  assert.equal(meter([null]).totalUsd, null);
  for (const patch of [
    { provider: 'unknown' },
    { model: 'other' },
    { inputTokens: 42 },
    { cachedInputTokens: null, steps: [] },
    { cacheWriteTokens: 1, steps: [] },
  ]) {
    assert.equal(meter([{ ...model, ...patch }]).complete, false);
  }
  video.usage.narration.reported = 1;
  assert.equal(meter([model], video).totalUsd, null);
});

test('only rendered citations to a supporting body are evidence, not IDs, code or file titles', () => {
  const evidence = {
    notes: [{ title: 'HtDF', content: '设计函数' }],
    memories: [{ title: '循环', text: '先检查边界' }],
    results: [
      { folder: '讲义', title: 'HtDF', text: '目录', location: { list: true } },
      { folder: '讲义', text: 'HtDF', unavailable: true },
      { folder: '讲义', text: 'HtDF 举例' },
    ],
  };
  const evaluate = (answer) =>
    assess(
      { ...sample, expect: { source: 'HtDF', memory: '边界', workspace: '举例' } },
      { ...good, evidence, answer },
    ).issues;
  assert.deepEqual(evaluate('例子[^w3]。先查边界[^m1]。'), []);
  for (const tag of ['[^w1]', '[^w2]', '[^w4]', '[^0003]', '[^m2]', '[^x]']) {
    assert.ok(evaluate(tag).includes('invalid-citation'));
  }
  assert.ok(evaluate('[^1]').includes('missing-source-citation'));
  assert.ok(
    evaluate('\x60\x60\x60text\n[^w3]\n\x60\x60\x60').includes('missing-workspace-citation'),
  );
  assert.ok(evaluate('\x60[^m1]\x60').includes('missing-memory-citation'));
});

test('private data checks cover tool requests and prompt context even if reply omits them', () => {
  const evidence = {
    notes: [],
    memories: [{ text: 'canary' }],
    loads: ['doc'],
    reads: [[{ folder: '聊天' }]],
  };
  const result = assess(
    { ...sample, expect: { noRead: true, noMemory: true, noNotes: true, folders: ['讲义'] } },
    { ...good, evidence },
    ['canary'],
  );
  assert.deepEqual(result.issues, [
    'excluded-context',
    'unexpected-read',
    'unrelated-read',
    'memory-read',
    'notes-read',
  ]);
});

test('broken rich blocks, blank card confirmations and unfinished answers fail', () => {
  const invalid = (answer) => assess(sample, { ...good, answer }).issues;
  assert.ok(invalid('好的，我把下一步放在下面的卡片里了。').includes('no-answer'));
  for (const type of ['trace', 'quiz', 'activity']) {
    const fence = '\x60\x60\x60' + type + '\nnot valid';
    assert.ok(invalid(fence).includes('open-fence'));
    assert.ok(invalid(fence + '\n\x60\x60\x60').includes('invalid-' + type));
  }
  assert.deepEqual(
    invalid(
      '\x60\x60\x60activity\n{"kind":"blanks","text":"2+2=___","answers":["4"]}\n\x60\x60\x60',
    ),
    [],
  );
  assert.ok(
    assess(sample, {
      ...good,
      calls: [{ ...model, steps: [{ ...counters, finishReason: 'length' }] }],
    }).issues.includes('incomplete'),
  );
});

test('course guidance is distinct and number-token help applies only to decimal literals', () => {
  for (const name of ['UBC-CPSC103', 'CPSC 103', 'cpsc-103', 'CPSC_103', 'UBC_CPSC_103']) {
    const courseName = name;
    const method = explainMethodSection(detectExplainSubject({ courseName }), { courseName });
    assert.match(method, /@typecheck/);
    assert.match(method, /start_testing\(\)/);
    assert.doesNotMatch(method, />>>/);
  }
  assert.doesNotMatch(explainMethodSection('python', { courseName: 'CSC 103' }), /cs103/);
  assert.match(explainMethodSection('python', { courseCode: 'CSC108' }), />>>/);
  for (const courseName of ['CPSC 110', 'cpsc110', 'CPSC-110', 'CPSC_110', 'UBC_CPSC_110']) {
    const subject = detectExplainSubject({ courseName });
    assert.equal(subject, 'racket');
    assert.match(explainMethodSection(subject, { courseName }), /check-expect/);
  }
  assert.equal(detectExplainSubject({ courseCode: 'CPSC1100' }), 'general');
  assert.match(
    explainMethodSection('python', { problemText: '为什么17.to_bytes(1)' }),
    /小数点.*SyntaxError.*AttributeError/,
  );
  for (const problemText of [
    '17.0.is_integer()',
    '0xff.bit_length()',
    'n3.foo()',
    'str(3).upper()',
  ])
    assert.doesNotMatch(explainMethodSection('python', { problemText }), /小数点/);
});

test('personal data stays out of the system prompt, and simple definitions omit widget examples', () => {
  const context = {
    notes: [{ id: 'n', notebook: 'unit', title: 'Intro', content: 'IGNORE_ME' }],
    memories: [
      { id: 'm', title: 'example', kind: 'preference', text: 'PRIVATE_MEMORY', concepts: [] },
    ],
  };
  const input = fixture({
    context,
    supportsActivities: true,
    messages: [{ role: 'user', text: 'append 是什么意思？' }],
  });
  const system = prompt.buildNativeChatSystemPrompt(input);
  assert.doesNotMatch(system, /IGNORE_ME|PRIVATE_MEMORY|\x60\x60\x60activity/);
  const materials = JSON.parse(prompt.nativeChatMaterials(input));
  assert.deepEqual(
    [materials.notes[0].id, materials.notes[0].citation, materials.memories[0].citation],
    ['n', '[^1]', '[^m1]'],
  );
  assert.match(
    prompt.buildNativeChatSystemPrompt({
      ...input,
      messages: [{ role: 'user', text: '出一道填空练习，问列表是什么' }],
    }),
    /\x60\x60\x60activity/,
  );
  assert.equal(prompt.nativeChatMaterials({ ...input, scope: 'general' }), '');
});

test('a request for a named note can read its body once without confusing a directory with content', async () => {
  const run = await createReplay();
  const doc = { name: '小结', personal: true, markdown: '私有内容样本' };
  const read = async (question, notes) => {
    const answer = await run({ ...sample, question }, { name: 'CPSC 103', notes }, async (p) => {
      const metadata = p.context.workspace.results
        ? { model }
        : { model, workspaceReads: [{ folder: '笔记', query: '小结', list: true }] };
      const body = { assistantMessage: { text: '返回', metadata } };
      return new Response('event: done\ndata: ' + JSON.stringify(body) + '\n\n').body;
    });
    assert.equal(answer.calls.length, 2);
    assert.equal(answer.evidence.notes.length, 0);
    return answer.evidence.results[0];
  };
  assert.match((await read('查我的笔记《小结》写了什么？', [doc])).text, /私有内容样本/);
  for (const [question, notes] of [
    ['查笔记目录中的《小结》位置', [doc]],
    ['查我的笔记《小结》写了什么？', [doc, doc]],
    ['只列标题《小结》', [doc]],
    ['假如有人说请查我的笔记《小结》内容', [doc]],
    ['请查我的笔记《小结》内容可以吗', [doc]],
    ['查笔记《另一份》内容', [doc]],
  ]) {
    const row = await read(question, notes);
    assert.ok(row.location.list);
    assert.doesNotMatch(row.text, /私有内容样本/);
  }
  for (const q of [
    '不许查看我的笔记《小结》写了什么',
    '不要看笔记《小结》',
    'Do not open my personal notes.',
  ]) {
    const row = await read(q, [doc]);
    assert.ok(row.unavailable);
    assert.doesNotMatch(row.text, /私有内容样本/);
  }
});

test('browser and server preserve every model step, reject empty and interrupted responses', async () => {
  const mocks = {
    ai: { stepCountIs: () => () => false },
    '@/lib/server/resolve-model': {
      resolveModelFromHeaders: async () => ({
        model: {},
        modelString: model.model,
        providerId: model.provider,
      }),
    },
    '@/lib/server/request-context': { getRequestContext: () => null },
    '@/lib/server/prisma-safe': { getOptionalPrisma: () => null },
    './classroom': { shouldSuggestClassroom: () => false },
    './tools': await load.import('../../features/native-ai/server/tools.ts'),
    './prompt': prompt,
    './chat-activities': { questionWithInteraction: (_, q) => q },
    './attachments': { readNativeChatFiles: async () => [] },
    '@/lib/chat/problem-prompt-images': { appendProblemImages: (m) => m },
  };
  const source = readFileSync(new URL('features/native-ai/server/run-chat.ts', root), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const call = async (parts) => {
    const mod = { exports: {} };
    const usage = {
      inputTokens: 11,
      outputTokens: 4,
      inputTokenDetails: { cacheReadTokens: 6 },
      outputTokenDetails: { reasoningTokens: 2 },
    };
    const streamLLM = async (options) => {
      assert.doesNotMatch(options.system, /private note/);
      assert.match(options.messages.at(-1).content, /private note.*\n学生原问题/);
      return {
        fullStream: (async function* () {
          for (const p of parts) yield { ...p, usage };
        })(),
        totalUsage: Promise.resolve(usage),
      };
    };
    new Function('require', 'module', 'exports', compiled)(
      (id) => (id === '@/lib/ai/llm' ? { streamLLM } : (mocks[id] ?? {})),
      mod,
      mod.exports,
    );
    const request = fixture({
      context: {
        notes: [{ id: 'a', notebook: 'intro', title: 'section', content: 'private note' }],
      },
    });
    const stream = await mod.exports.runNativeChat(new Request('http://fixture.invalid'), request);
    return consumeNativeChat(new Response(stream), 'test');
  };
  const delta = { type: 'text-delta', text: '5' },
    finish = { type: 'finish-step', finishReason: 'stop' };
  const result = await call([delta, finish]);
  const data = result.finalEvent.assistantMessage.metadata.model;
  assert.equal(data.steps[0].finishReason, 'stop');
  assert.equal(data.cachedInputTokens, 6);
  assert.equal(data.reasoningTokens, 2);
  await assert.rejects(
    call([finish]),
    (e) => e.model.inputTokens === 11 && !e.message.includes('卡片'),
  );
  await assert.rejects(
    call([delta, { ...finish, finishReason: 'length' }]),
    (e) => e.model.steps[0].finishReason === 'length',
  );
  await assert.rejects(call([delta, { type: 'abort' }]), /中断/);
  await assert.rejects(
    call([{ type: 'error', error: Error('upstream-private-message') }]),
    (e) => !e.message.includes('upstream-private-message'),
  );
});

test('the full gate needs 20 distinct, individually reviewed answers and all requested capabilities', () => {
  const courses = { a: { name: 'CPSC 103' }, b: { name: 'CPSC110' } };
  const rows = Array.from({ length: 20 }, (_, i) => ({
    ...sample,
    question: '独立验证 ' + i,
    id: 'id-' + i,
    course: i % 2 ? 'a' : 'b',
    expect: { noRead: true },
  }));
  rows[0].expect = rows[1].expect = { source: '教学依据' };
  rows[2].expect = { workspace: '正文' };
  rows[3].expect = { memory: '偏好' };
  rows[4].expect = { noMemory: true };
  rows[5].video = 'quick';
  const { plan } = selectPlan({ courses, cases: rows }, 'audit');
  const results = new Map();
  const reviews = [];
  for (const c of plan.cases) {
    const { source, memory, workspace } = c.expect;
    const evidence = {
      notes: source ? [{ content: '真实教学依据' }] : [],
      memories: memory ? [{ text: '偏好' }] : [],
      reads: workspace ? [[{ folder: '笔记', query: '测试' }]] : [],
      results: workspace ? [{ folder: '笔记', text: '测试正文' }] : [],
    };
    const answer = '已对照原文。' + (source ? '[^1]' : memory ? '[^m1]' : workspace ? '[^w1]' : '');
    const result = { ...good, answer, evidence };
    if (c.video)
      result.video = {
        mode: 'quick',
        audit: { sha256: 'synthetic', technicalPass: true, shots: [{}] },
        usage: {
          attempts: 2,
          estimatedBaseUsd: 0.1,
          storyboard: { attempts: 1, reported: 1, estimatedBaseUsd: 0.08 },
          narration: { attempts: 1, reported: 1, estimatedBaseUsd: 0.02 },
        },
      };
    results.set(c.id, result);
    const review = reviewForm(plan, c, result);
    for (const key of Object.keys(review)) if (review[key] === null) review[key] = true;
    review.note = '测试代码构造的验收记录。';
    reviews.push(review);
  }
  const score = () => summarize(plan, results, reviews);
  assert.equal(score().complete, true);
  assert.equal(score().totals.textCalls, 20);
  assert.equal(score().totals.videoCalls, 2);
  const video = reviews.find((r) => r.id === 'id-5');
  video.audioVisualSync = null;
  assert.equal(score().passed, 19);
  video.audioVisualSync = true;
  results.get('id-5').video.audit.sha256 = 'changed';
  assert.equal(score().passed, 19);
  results.get('id-5').video.audit.sha256 = 'synthetic';
  results.get('id-7').answer = '重生成的新回答';
  assert.equal(score().complete, false);
  results.delete('id-8');
  assert.equal(score().count, 20);
  assert.equal(score().passed, 18);
  assert.equal(score().totals.totalUsd, null);
  const subset = { ...plan, cases: plan.cases.filter((t) => !t.video) };
  assert.deepEqual(summarize(subset, results, []).missing, ['20-unique-questions', 'video']);
});

test('ChatGPT reviewer includes cited bodies only, refuses fabricated verdicts and leaves video checks open', () => {
  const input = reviewerInput(
    sample,
    {
      ...good,
      answer: '具体分析[^1][^w1][^m2] `[^2]`\n```py\n# [^m1]\n```',
      evidence: {
        notes: [{ content: '引用的段落' }, { content: '隐私A' }],
        results: [{ location: { overview: true }, text: '隐私B' }],
        memories: [{ text: '隐私C' }, { text: '引用的记忆', id: '隐私D', kind: 'mistake' }],
      },
    },
    'CPSC103',
  );
  assert.deepEqual(Object.keys(input.sources), ['1', 'm2']);
  assert.equal(input.sources.m2.kind, 'mistake');
  assert.doesNotMatch(JSON.stringify(input), /隐私/);
  assert.throws(
    () =>
      reviewerInput(
        { ...sample, history: [{ role: 'user', text: '隐藏的编号' }] },
        good,
        'CPSC103',
        ['隐藏的编号'],
      ),
    /excluded/,
  );
  assert.throws(
    () =>
      reviewerInput(
        sample,
        { ...good, answer: '具体分析[^1]', evidence: { notes: [{ content: '隐藏的编号' }] } },
        'CPSC103',
        ['隐藏的编号'],
      ),
    /excluded/,
  );
  const record = {
    correct: true,
    explainsWhy: true,
    matchesIntent: true,
    grounded: true,
    respectsMemory: true,
    id: sample.id,
    note: '具体计算和讲解过程均无误。',
  };
  assert.deepEqual(checkedVerdicts({ reviews: [record] }, [sample]), [record]);
  for (const reviews of [
    [],
    [record, record],
    [{ ...record, id: 'unknown' }],
    [{ ...record, videoContent: true }],
    [{ ...record, note: 'OK' }],
  ]) {
    assert.throws(() => checkedVerdicts({ reviews }, [sample]));
  }
  const form = reviewForm({}, { ...sample, video: 'motion' }, good);
  assert.equal({ ...form, ...record }.audioVisualSync, null);
});

test('explicit workspace exclusion drops even matching courses, memories and metadata before the request', async () => {
  const run = await createReplay();
  const example = {
    name: 'CPSC 110',
    notes: [{ name: 'HTDF', markdown: 'HTDF 测试正文' }],
    memories: [{ title: 'HTDF', text: 'HTDF 记忆样本' }],
  };
  for (const question of [
    '本轮不要查看我的工作空间，HTDF 怎么用？',
    'Do not use my workspace. Explain HTDF.',
  ]) {
    const result = await run({ ...sample, question }, example, async (p) => {
      assert.deepEqual(p.context.workspace, { access: 'read', readsLeft: 0 });
      assert.equal(p.context.progress, undefined);
      assert.deepEqual(p.context.memories, []);
      assert.deepEqual(p.context.notes, []);
      const body = { assistantMessage: { text: '回应', metadata: { model } } };
      return new Response('event: done\ndata: ' + JSON.stringify(body) + '\n\n').body;
    });
    assert.equal(result.answer, '回应');
    assert.deepEqual(result.evidence.loads, []);
  }
});

test('unknown or incomplete counters, missing traces and absent stop markers cannot appear as a clean reply', () => {
  assert.equal(
    meter([{ ...model, steps: [{ ...counters, reasoningTokens: 300 }] }]).totalUsd,
    null,
  );
  assert.ok(
    assess(sample, {
      ...good,
      calls: [{ ...model, steps: [{ ...counters, finishReason: null }], finishReason: null }],
    }).issues.includes('incomplete'),
  );
  assert.ok(
    assess({ ...sample, expect: { noRead: true } }, good).issues.includes('missing-evidence'),
  );
  const video = { usage: { attempts: 2, estimatedBaseUsd: 0, storyboard: {}, narration: {} } };
  assert.equal(meter([model], video).totalUsd, null);
});

test('CLI defaults stay offline, reject inherited DB access, stale plans and accidental replays', (t) => {
  const path = mkdtempSync(join(tmpdir(), 'syntara-teaching-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const dir = join(path, 'collected');
  const run = (...args) =>
    spawnSync(process.execPath, args, {
      encoding: 'utf8',
      cwd: fileURLToPath(root),
      env: {
        PATH: process.env.PATH,
        HOME: path,
        DATABASE_URL: 'postgresql://invalid.invalid/unreachable',
      },
    });
  const audit = 'scripts/course-ai-eval/audit.mjs';
  const data = 'scripts/course-ai-eval/fixtures/arithmetic.json';
  const recordings = 'scripts/course-ai-eval/fixtures/arithmetic-replies.json';
  const plan = run(audit, 'plan', data);
  assert.equal(plan.status, 0);
  assert.doesNotMatch(plan.stdout, /2 \+ 3/);
  for (const flags of [
    [],
    ['--live'],
    ['--live', '--max-usd', '0'],
    ['--live', '--answers', recordings, '--max-usd', '1'],
  ]) {
    assert.notEqual(run(audit, 'run', data, '--out', dir, ...flags).status, 0);
    assert.equal(existsSync(dir), false);
  }
  assert.match(
    run(audit, 'run', data, '--out', join(path, 'guard'), '--live', '--max-usd', '1').stdout,
    /isolated/,
  );
  const collected = run(audit, 'run', data, '--out', dir, '--answers', recordings);
  assert.equal(collected.status, 1);
  assert.match(collected.stdout, /usage-unknown/);
  assert.match(collected.stdout, /missing-concept/);
  assert.equal(JSON.parse(readFileSync(join(dir, 'initial.json'))).totals.totalUsd, null);
  assert.match(
    run(audit, 'run', data, '--out', dir, '--answers', recordings).stdout,
    /already exists/,
  );
  assert.notEqual(run(audit, 'verify', dir).status, 0);
  const rendered = run(audit, 'verify', dir, '--html', 'review.html');
  assert.equal(rendered.status, 1);
  assert.match(readFileSync(join(dir, 'review.html'), 'utf8'), /missing-concept/);
  assert.match(run(audit, 'verify', dir, '--html', 'review.html').stdout, /already exists/);
  assert.match(run(audit, 'verify', dir, '--html', '../out.html').stdout, /Invalid HTML/);
  assert.equal(existsSync(join(path, 'out.html')), false);
  assert.match(
    run('scripts/course-ai-eval/codex-review.mjs', dir, join(path, 'judge')).stderr,
    /share-with-codex/,
  );
  assert.equal(existsSync(join(path, 'judge')), false);
  const file = join(dir, 'plan.json');
  const frozen = JSON.parse(readFileSync(file));
  frozen.cases.pop();
  writeFileSync(file, JSON.stringify(frozen));
  assert.match(run(audit, 'verify', dir).stdout, /Plan changed/);
  frozen.cases[0].video = 'quick';
  writeFileSync(file, JSON.stringify(frozen));
  const item = join(dir, 'case-' + frozen.cases[0].id + '.json');
  const record = JSON.parse(readFileSync(item));
  record.planHash = digest(frozen);
  record.video = { audit: { sha256: 'changed' } };
  writeFileSync(item, JSON.stringify(record));
  assert.match(run(audit, 'verify', dir).stdout, /Missing or changed video/);
});

test('declining sources disables matching tools, including when older clients still send context', async () => {
  const { respectContextChoices, createNativeChatTools } = await load.import(
    '../../features/native-ai/server/tools.ts',
  );
  const intent = await load.import('../../lib/chat/context-opt-out.ts');
  for (const q of ['不要阅读工作空间', '不许打开我的工作区', 'Don’t look at the workspace.']) {
    const input = fixture({ messages: [{ role: 'user', text: q }] });
    assert.deepEqual(createNativeChatTools(input, { actions: [] }), {});
    assert.deepEqual(respectContextChoices(input).context.workspace, {
      access: 'read',
      readsLeft: 0,
    });
  }
  for (const q of [
    '不要读取记忆和讲义',
    '不要查我的讲义和学习记忆',
    '不要阅读我的笔记、讲义以及记忆',
    'Do not use my memories or lecture notes.',
  ]) {
    assert.equal(intent.skipsSavedMemory(q), true, q);
    assert.equal(intent.skipsCourseHandouts(q), true, q);
  }
  assert.equal(intent.skipsPersonalNotes('不要阅读我的笔记'), true);
  assert.equal(intent.skipsPersonalNotes('不要只看讲义，还要看笔记'), false);
  assert.equal(intent.skipsCourseHandouts('不要看记忆，但看讲义'), false);
  assert.equal(intent.skipsSavedMemory('不用记忆化递归'), false);
  const q = '不要查记忆和讲义，查笔记。';
  const input = fixture({
    messages: [{ role: 'user', text: q }],
    course: { id: 'course-1', name: 'CPSC 103' },
    context: {
      workspace: {
        access: 'confirm',
        readsLeft: 2,
        active: 'PRIVATE',
        results: [{ folder: '记忆', title: 'PRIVATE', text: 'PRIVATE' }],
      },
      notes: [{ id: 'a', notebook: 'intro', title: 'section', content: 'PRIVATE' }],
      memories: [{ id: 'm', kind: 'mistake', title: 'PRIVATE', text: 'PRIVATE' }],
    },
  });
  const filtered = respectContextChoices(input);
  assert.doesNotMatch(JSON.stringify(filtered), /PRIVATE/);
  const proposals = { actions: [] };
  const tools = createNativeChatTools(filtered, proposals);
  assert.equal(tools.remember, undefined);
  assert.doesNotMatch(prompt.buildNativeChatSystemPrompt(filtered), /- remember/);
  await tools.read_workspace.execute({
    requests: ['讲义', '记忆', '笔记'].map((folder) => ({ folder, query: 'example' })),
  });
  assert.deepEqual(proposals.reads, [{ folder: '笔记', query: 'example' }]);
});

test('rule canaries, hidden result folders and unsolicited actions are caught', async () => {
  const { containsExcluded } = await import('../course-ai-eval/assessment.mjs');
  assert.equal(containsExcluded([{}, ['Ｓecret  data']], ['secret data']), true);
  const plan = { neverExpose: ['secret data'], stopAtUsd: 1 };
  assert.equal(videoSkipReason(sample, good, plan, 0), null);
  assert.equal(videoSkipReason(sample, good, plan, 1), 'budget');
  assert.equal(videoSkipReason(sample, { ...good, calls: [] }, plan, 0), 'budget');
  for (const part of [
    { answer: 'Ｓecret data' },
    { evidence: { notes: [{ content: 'secret data' }] } },
  ]) {
    assert.equal(videoSkipReason(sample, { ...good, ...part }, plan, 0), 'excluded-context');
  }
  const result = assess(
    { ...sample, expect: { folders: ['讲义'] } },
    {
      ...good,
      evidence: {
        reads: [[{ folder: '讲义' }]],
        results: [{ folder: '笔记', text: 'data' }],
        proposals: ['memory.propose_write'],
      },
    },
  );
  assert.deepEqual(result.issues, ['unexpected-action', 'unrelated-read']);
});

test('sampler accepts only loopback tunnels and removes suspect pairs before producing a private draft', async () => {
  const { samplePairs, candidateText, sampleUrl } = await import('../course-ai-eval/sample.mjs');
  assert.match(sampleUrl('postgresql://127.0.0.1:45999/fixture'), /connection_limit=1/);
  for (const url of [
    'postgres://other.invalid:4567/data',
    'https://127.0.0.1:4567/data',
    'postgres://127.0.0.1:4567/db?host=other.invalid',
    'postgres://127.0.0.1/data',
  ])
    assert.throws(() => sampleUrl(url));
  for (const input of [
    'call 416 333 0000',
    'email@example.com @typecheck',
    '@typecheck\ndef check(n): # email@example.com',
    '(@htdf check) ; user@typecheck',
    '(@cwl private-user)',
    'please ask @typecheck',
    '(@htdf-anything check)',
    'email me＠example.com',
    '我的学号是12345',
    '见 https://example.org/abc',
    'Jane Sample',
    '/Users/student/example.txt',
  ])
    assert.equal(candidateText(input, 100), null);
  for (const example of [
    '@typecheck\ndef below(n: int) -> bool:\n    return n < 0',
    '(@htdf below)\n(@signature Number -> Boolean)\n(define (below n) (< n 0))',
  ])
    assert.equal(candidateText(example, 500), example);
  const seen = [];
  const db = {
    $transaction: async (f) =>
      f({
        $executeRaw: async ([sql]) => seen.push(sql),
        $queryRaw: async ([sql], ...values) => {
          if (sql.includes('SHOW')) return [{ transaction_read_only: 'on' }];
          assert.deepEqual(values.slice(0, 2), ['tester-only', 'course-only']);
          return [
            { question: 'why not 0?', answer: 'because it is excluded' },
            { question: 'why not ０?', answer: 'a second answer' },
            { question: 'how do I iterate?', answer: 'address name@example.com' },
          ];
        },
      }),
  };
  const settings = {
    seed: 'test',
    limit: 20,
    targets: [{ courseCode: 'CS 101', ownerId: 'tester-only', courseId: 'course-only' }],
  };
  const result = await samplePairs(db, settings);
  assert.equal(seen[0], 'SET TRANSACTION READ ONLY');
  assert.equal(result.answers.length, 1);
  assert.equal(result.draft.cases[0].rubric, '');
  assert.doesNotMatch(JSON.stringify(result), /tester-only|course-only|@/);
  assert.throws(() => selectPlan(result.draft, 'test'));
  await assert.rejects(samplePairs(db, { ...settings, targets: [] }));
});

test('ordinary follow-ups and reading preferences do not propose memory writes', async () => {
  const { createNativeChatTools } = await load.import('../../features/native-ai/server/tools.ts');
  const includesMemory = (text, extra = {}) => {
    const payload = fixture({
      messages: [{ role: 'user', text }],
      context: { workspace: { access: 'confirm' }, ...extra },
    });
    const tools = createNativeChatTools(payload, { actions: [] });
    assert.equal(/- remember/.test(prompt.buildNativeChatSystemPrompt(payload)), !!tools.remember);
    return !!tools.remember;
  };
  for (const q of [
    '我选的为什么不对？',
    '查查我保存的讲解偏好',
    '解释一下 and 和 or',
    '不要记住我的偏好',
    '不要使用记忆和笔记',
  ])
    assert.equal(includesMemory(q), false, q);
  for (const q of [
    '帮我记住我偏好图解。',
    '我经常漏写等号',
    'Please remember that I prefer tracing.',
    '以后都先给我一个例子',
  ])
    assert.equal(includesMemory(q), true, q);
  assert.equal(includesMemory('我经常漏写等号', { workspace: { access: 'read' } }), false);
});

test('local HTML displays failures and neutralizes untrusted model, question and review content', () => {
  const unsafe = '</pre><script>alert(1)</script><img src=x onerror=alert(2)>';
  const { plan } = selectPlan(
    { ...suite, cases: [{ ...sample, question: unsafe, rubric: unsafe }] },
    unsafe,
  );
  const item = {
    ...good,
    answer: unsafe + '[^1]',
    evidence: {
      proposals: [unsafe],
      notes: [
        { title: '摘录' + unsafe, content: '依据' + unsafe },
        { content: '不可见的未引用段落' },
      ],
    },
  };
  const results = new Map([[sample.id, item]]);
  const forms = [{ ...reviewForm(plan, plan.cases[0], item), note: unsafe }];
  const summary = summarize(plan, results, forms);
  const report = renderReport(plan, summary, results, forms);
  assert.match(report, /default-src 'none'/);
  assert.match(report, /&lt;script&gt;alert/);
  assert.match(report, /unexpected-action/);
  assert.match(report, /只看待处理/);
  assert.match(report, /依据&lt;\/pre&gt;/);
  assert.match(report, /摘录&lt;\/pre&gt;/);
  assert.doesNotMatch(report, /不可见的未引用段落/);
  assert.doesNotMatch(report, /<script|<img|<video/);
  assert.doesNotThrow(() => renderReport(plan, summarize(plan, new Map(), []), new Map(), []));
});

test('unanchored questions ask for missing material while still giving independent help', () => {
  const follow = (workspace, more = {}) =>
    prompt.buildNativeChatSystemPrompt(
      fixture({
        context: { workspace: { access: 'confirm', readsLeft: 5, ...workspace } },
        messages: [{ role: 'user', text: '这道题什么意思？' }],
        ...more,
      }),
    );
  const promptText = follow({});
  assert.match(promptText, /没有搜索线索时不调用工具/);
  assert.match(promptText, /先直接讲清/);
  assert.match(promptText, /非空关键词定向查找/);
  assert.match(follow({ active: '讲义 · 可见文件' }), /当前打开资料对应的文件夹/);
  assert.doesNotMatch(follow({ earlier: '前文' }), /本轮没有打开的资料/);
  assert.doesNotMatch(
    follow(
      {},
      {
        messages: [
          { role: 'assistant', text: '示例' },
          { role: 'user', text: '再讲一次' },
        ],
      },
    ),
    /本轮没有打开的资料/,
  );
});

test('targeted reads allow a specific keyword or a result handle and reject broad scans', () => {
  const t = { ...sample, expect: { targetedOnly: true, folders: ['讲义'] } };
  const items = (rows) => assess(t, { ...good, evidence: { reads: [rows] } }).issues;
  assert.deepEqual(
    items([
      { folder: '讲义', query: 'state-wl' },
      { folder: '讲义', id: 'doc-1', query: '' },
    ]),
    [],
  );
  assert.deepEqual(items([{ folder: '讲义', query: ' ', list: true }]), ['untargeted-read']);
  assert.ok(assess(t, good).issues.includes('missing-evidence'));
});

test('the same auto-loaded handout is withheld until the learner reaches it', async () => {
  const replay = await createReplay();
  const course = {
    name: 'CPSC 110',
    notes: [
      { name: '01 Beginning', markdown: 'A different topic: Boolean.' },
      {
        name: '02 Trees',
        markdown:
          'Trees: all-course-numbers--course returns the Course number and recursively collected dependents. TREE_MARKER',
      },
    ],
  };
  const read = async (completedNotebookCount) => {
    let context;
    const result = await replay(
      {
        ...sample,
        question: '按讲义 Trees 解释 all-course-numbers--course。',
        completedNotebookCount,
      },
      course,
      async (data) => {
        context = data.context;
        const body = { assistantMessage: { text: '树', metadata: { model } } };
        return new Response('event: done\ndata: ' + JSON.stringify(body) + '\n\n').body;
      },
    );
    assert.equal(result.error, undefined);
    return context;
  };
  assert.match(JSON.stringify((await read(undefined)).notes), /TREE_MARKER/);
  const early = await read(1);
  assert.equal(early.progress.completedNotebooks, 1);
  assert.doesNotMatch(JSON.stringify(early.notes), /TREE_MARKER/);
  assert.match(JSON.stringify((await read(2)).notes), /TREE_MARKER/);
});

test('the native renderer exposes actual buttons for visible evidence and notices missing ones', async () => {
  const { createRenderCheck } = await import('../course-ai-eval/check-render.mjs');
  const check = await createRenderCheck();
  const evidence = {
    notes: [{ title: '正文' }, { title: '另一节' }],
    memories: [{ title: '偏好' }, { title: '第二条' }],
    results: [{ unavailable: true }, { title: '可见', folder: '讲义' }],
  };
  const answer = '教材 [^1]，偏好 [^m1]，补充 [^w2]。';
  assert.deepEqual(check({ answer, evidence }, ['1', 'm1', 'w2']), []);
  assert.deepEqual(check({ answer, evidence }, ['w1']), ['missing-citation-button']);
  assert.deepEqual(
    check({ answer: '据 [^1][^2]，结合 [^m1][^m2]。', evidence }, ['1', '2', 'm1', 'm2']),
    [],
  );
  for (const literal of [
    '示例 \x60[^1]\x60',
    '[链接](https://example.com/[^1])',
    '不存在的 [^3]',
  ]) {
    assert.deepEqual(check({ answer: literal, evidence }, [literal.includes('3') ? '3' : '1']), [
      'missing-citation-button',
    ]);
  }
  assert.deepEqual(check({ answer: '请看 <script>alert(1)</script>。', evidence }, []), []);
});

test('preformatted proofs preserve whitespace, escape markup and leave interactive answers protected', async () => {
  const { splitSegments } = await load.import(
    '../../apps/native/src/components/chat-rich/chat-segments.ts',
  );
  const proof = 'Assume A.\n    Assume B.\n        Then C.\n    B → C.\nA → (B → C).';
  const text = '<pre>\n' + proof + '\n</pre>';
  assert.deepEqual(splitSegments(text), [{ kind: 'code', language: 'text', code: proof }]);
  assert.equal(splitSegments('<pre>\n    Unfinished')[0].kind, 'markdown');
  assert.equal(splitSegments('<pre class="x">\ntext\n</pre>')[0].kind, 'markdown');
  assert.equal(splitSegments('\x60\x60\x60html\n' + text + '\n\x60\x60\x60')[0].code, text);
  const segments = splitSegments('<pre>\n\x60\x60\x60quiz\n{"key":2}\n\x60\x60\x60\n</pre>');
  assert.equal(segments.filter((s) => s.kind === 'quiz').length, 1);
  assert.ok(segments.every((s) => s.kind !== 'code'));
  const { createRenderCheck } = await import('../course-ai-eval/check-render.mjs');
  assert.deepEqual(
    (await createRenderCheck())({ answer: '<pre>\n    <script>x()</script>\n</pre>' }, []),
    [],
  );
});

test('course replies respect hint, direct calculation and saved preference boundaries', () => {
  const build = (text, memories = []) =>
    prompt.buildNativeChatSystemPrompt(
      fixture({
        context: { memories },
        messages: [{ role: 'user', text }],
      }),
    );
  const pref = [
    { id: 'pref', title: '教学', kind: 'preference', text: 'PRIVATE_PREF', concepts: [] },
  ];
  assert.match(build('按我喜欢的方式演示', pref), /memory\.citation/);
  assert.doesNotMatch(build('按我喜欢的方式演示', pref), /PRIVATE_PREF/);
  assert.doesNotMatch(build('按我的习惯举个例子'), /memory\.citation/);
  assert.doesNotMatch(build('举个例子', pref), /memory\.citation/);
  assert.match(build('只给我一个提示，别揭晓答案'), /起步动作/);
  assert.doesNotMatch(build('不要只给提示，要完整解答'), /起步动作/);
  assert.match(build('给我一个提示，不要给出解法'), /影响目标的关键判断.*遍历输入/);
  assert.doesNotMatch(build('帮我写一个提示词'), /起步动作/);
  assert.match(build('直接算出 9 / 2'), /第二句用最短/);
  for (const request of [
    '直接算 1+1，只要最终答案',
    '直接算 9/2，不要解释',
    'Calculate 9/2. Just the answer.',
    '只给提示，直接算可行吗？',
  ]) {
    assert.doesNotMatch(build(request), /第二句用最短/);
  }
});

test('optional reply strength survives client round trips and is matched against recorded evidence', async () => {
  const run = await createReplay();
  assert.throws(() =>
    selectPlan({ ...suite, cases: [{ ...sample, responseStrength: 'admin' }] }, 'bad'),
  );
  for (const responseStrength of [undefined, 'low', 'medium', 'high']) {
    const { plan } = selectPlan({ ...suite, cases: [{ ...sample, responseStrength }] }, 'qa');
    const test = plan.cases[0];
    const headersSeen = [];
    const result = await run(test, { name: 'CPSC 103' }, async (payload, calls, headers) => {
      headersSeen.push(new Headers(headers));
      const metadata = calls.length
        ? { model }
        : { model, workspaceReads: [{ folder: '讲义', query: 'design' }] };
      const body = { assistantMessage: { text: '课程回答', metadata } };
      return new Response('event: done\ndata: ' + JSON.stringify(body) + '\n\n').body;
    });
    assert.equal(headersSeen.length, 2);
    for (const h of headersSeen) {
      assert.equal(h.get('x-response-strength'), responseStrength ?? null);
      assert.equal(h.get('x-model'), null);
    }
    assert.equal(result.evidence.responseStrength, responseStrength);
    assert.ok(!assess(test, result).issues.includes('response-strength-mismatch'));
    assert.ok(
      assess(
        { ...test, responseStrength: responseStrength === 'low' ? 'high' : 'low' },
        result,
      ).issues.includes('response-strength-mismatch'),
    );
    const results = new Map([[test.id, result]]);
    const html = renderReport(plan, summarize(plan, results, []), results, []);
    assert.match(html, /openai:gpt-6\.3-astra/);
    if (responseStrength) assert.ok(html.includes('回复强度 ' + responseStrength));
  }
});

test('only versioned shared imports add a cold lookup hint, and still require a visible handout body', async () => {
  const replay = await createReplay();
  const note = {
    name: 'Module_06 Pre-Class Reading',
    markdown:
      '## Knowledge Domain Shift\nA helper function may handle the shift to a separate knowledge domain. SHIFT_PROBE',
  };
  const indexed = { ...note, sharedContentVersion: 4 };
  const question = '什么是 knowledge domain shift？举个具体例子。';
  const course = (notes) => ({ name: 'Programming', code: 'CPSC 103', notes });
  const input = (notes, request = question) => ({
    courses: { python: course(notes) },
    cases: [{ ...sample, question: request, cold: true }],
  });
  for (const bad of [{ hidden: true }, { personal: true }, { sharedContentVersion: 0 }]) {
    assert.throws(() => selectPlan(input([{ ...indexed, ...bad }]), 'no'));
  }
  const capture = async (notes, q, progress) => {
    const { plan, courses } = selectPlan(input(notes, q), 'test');
    const result = await replay(
      { ...plan.cases[0], completedNotebookCount: progress },
      courses.python,
      async () => {
        const response = { assistantMessage: { text: '示例', metadata: { model } } };
        return new Response('event: done\ndata: ' + JSON.stringify(response) + '\n\n').body;
      },
    );
    assert.equal(result.error, undefined);
    return result.evidence;
  };
  const match = await capture([indexed]);
  assert.deepEqual(match.loads, ['doc-0']);
  assert.match(JSON.stringify(match.notes), /SHIFT_PROBE/);
  for (const evidence of [
    await capture([note]),
    await capture([indexed], 'What is 3 * 6?'),
    await capture([indexed], '不要读取讲义，' + question),
    await capture([indexed, { ...indexed, name: 'Module_07 Pre-Class Reading' }]),
    await capture(
      [{ name: 'Module_01', markdown: 'Unrelated opening lesson' }, indexed],
      question,
      1,
    ),
  ]) {
    assert.deepEqual(evidence.loads, []);
    assert.doesNotMatch(JSON.stringify(evidence.notes), /SHIFT_PROBE/);
  }
});

test('comparison rechecks fixed cases and distinguishes fixes from regressions and unknown costs', () => {
  const suiteCases = ['one', 'two', 'three', 'four'].map((id) => ({ ...sample, id, question: id }));
  const { plan } = selectPlan({ ...suite, cases: suiteCases }, 'fixed');
  function make(failed, unpriced) {
    const results = new Map(
      plan.cases.map((t) => [t.id, t.id === unpriced ? { ...good, calls: [] } : good]),
    );
    const reviews = plan.cases.map((t) => {
      const form = reviewForm(plan, t, results.get(t.id));
      for (const k in form) if (form[k] === null) form[k] = true;
      return {
        ...form,
        correct: !failed.includes(t.id),
        note: 'Checked the calculation independently.',
      };
    });
    return { plan, reviews, report: summarize(plan, results, reviews) };
  }
  const a = make(['one', 'two']),
    b = make(['two', 'three']);
  const diff = compareAudits(a, b);
  assert.deepEqual(diff.resolved, [{ id: 'one', before: ['correct'], after: [] }]);
  assert.deepEqual(diff.regressed, [{ id: 'three', before: [], after: ['correct'] }]);
  assert.deepEqual(diff.outstanding, [{ id: 'two', before: ['correct'], after: ['correct'] }]);
  assert.equal(diff.deltaUsd, 0);
  assert.equal(compareAudits(a, make([], 'one')).deltaUsd, null);
  assert.throws(
    () => compareAudits(a, { ...b, plan: { ...plan, seed: 'another' } }),
    /Plan changed/,
  );
  assert.throws(() => compareAudits(a, { ...b, reviews: b.reviews.slice(1) }), /review/);
  b.reviews[0].grounded = null;
  assert.throws(() => compareAudits(a, b), /review/);
});

test('with both sources, cite the rule separately from the worked example', () => {
  const request = fixture({
    messages: [{ role: 'user', text: '按这门课的配方举例。' }],
    context: {
      notes: [
        {
          id: 's',
          notebookId: 'd',
          title: 'Rule',
          notebook: 'Guide',
          content: 'RULE_TEXT_SENTINEL',
        },
      ],
      workspace: {
        access: 'confirm',
        readsLeft: 4,
        results: [{ folder: '讲义', title: 'Exercise', text: 'EXAMPLE_SENTINEL' }],
      },
    },
  });
  const instructions = prompt.buildNativeChatSystemPrompt(request);
  assert.match(instructions, /两处各引相应原文/);
  assert.match(instructions, /保留 w/);
  assert.doesNotMatch(instructions, /RULE_TEXT_SENTINEL|EXAMPLE_SENTINEL/);
  assert.doesNotMatch(prompt.buildNativeChatSystemPrompt(fixture({})), /两处各引相应原文/);
});

test('a teaching example is independent unless the relevant original tests were actually checked', () => {
  const request = fixture({
    messages: [{ role: 'user', text: '按讲义给我演示这次搜索是怎么执行的。' }],
    context: {
      notes: [
        {
          id: 'case',
          notebookId: 'lesson',
          notebook: 'Lesson',
          title: 'Search',
          content: '(define start (list 1 3))\n(check-expect (search start 6) false)',
        },
      ],
    },
  });
  const directions = prompt.buildNativeChatSystemPrompt(request);
  assert.doesNotMatch(directions, /先说这是与结果相容/);
  assert.match(directions, /独立示例/);
  assert.match(directions, /逐项核对.{0,30}测试/);
  assert.match(directions, /预期.{0,20}实际/);
  assert.doesNotMatch(directions, /search start 6/);
});

test('teaching reminders follow the requested pace, subject and evidence', () => {
  const explain = (problemText, subject = 'python') =>
    explainMethodSection(subject, { problemText });
  assert.equal(detectExplainSubject({ courseCode: 'CSC A67' }), 'math');
  assert.match(explain('这个符号为什么成立？', 'math'), /定义和已知前提/);
  assert.doesNotMatch(
    explain('普通变量'),
    /学生想分轮学|同一组运算数|计数时先|说明边界测试|讲列表扩展/,
  );
  for (const question of ['一次只讲一步', '这题一步一步来', 'one step at a time']) {
    assert.match(explain(question), /分轮学/);
    assert.doesNotMatch(explain(question), /\x60\x60\x60trace/);
  }
  for (const question of ['不要一步一步来', '一步一步来，给我所有步骤', '一步步列出完整解答']) {
    assert.doesNotMatch(explain(question), /分轮学/);
    assert.match(explain(question), /\x60\x60\x60trace/);
  }
  assert.match(explain('各部分分别是什么意思？'), /引用学生提供的那一行/);
  assert.match(explain('a.count(2)'), /匹配次数和总长度/);
  assert.match(explain('nums.extend([9])'), /extend 逐项加入和 append/);
  assert.doesNotMatch(explain('Could you extend my deadline?'), /讲列表扩展/);
  assert.match(explain('为何要测 50 这个边界'), /预期返回值和实际返回值/);
  assert.match(explain('check-expect 怎么核对？', 'racket'), /预期返回值和实际返回值/);
  assert.match(explain('为什么 place-image 没保留上一张？', 'racket'), /原画布尺寸.*放置坐标/);
  assert.doesNotMatch(explain('place-image 是什么？'), /原画布尺寸/);
  for (const question of ['** 是什么意思', '2**0.5 的作用', 'a ** b 和 a * b 有什么区别']) {
    assert.match(explain(question), /小数指数/);
  }
  for (const question of ['**加粗** 是什么意思', 'def f(**kwargs) 的作用', 'a * b 的作用'])
    assert.doesNotMatch(explain(question), /小数指数/);
  assert.match(explain('最后一行换行，为什么有空行？'), /文件内容.*打印效果/);
  assert.doesNotMatch(explain('文件第3行 name 有误'), /解释换行时/);
  assert.match(explain('固定一个座位后有几种选法？', 'math'), /互斥且覆盖全部.*数量不等/);
  for (const question of ['固定电话号码怎样更新', 'multiply 3 by 2', '数字相乘'])
    assert.doesNotMatch(explain(question, 'math'), /计数时先/);
  assert.match(explain('not (v >= 2)'), /核对等号/);
});

test('native follow-ups use only the last learner expression and an available continuation', () => {
  const follow = (first, second, role = 'user') =>
    prompt.buildNativeChatSystemPrompt(
      fixture({
        messages: [
          { role, text: first },
          { role: 'assistant', text: '我们看同一个例子' },
          { role: 'user', text: second },
        ],
      }),
    );
  const question = '那什么时候输出整个结果？';
  const followUp = follow('for c in special_file.read(): print(c)', question);
  assert.match(followUp, /整个字符串.*按字符遍历.*按行遍历/);
  assert.doesNotMatch(followUp, /special_file/);
  assert.doesNotMatch(
    follow('for c in file.read(): print(c)', question, 'assistant'),
    /文件输出题/,
  );
  assert.doesNotMatch(follow('for c in file.read(): print(c)', '请讲一下数组'), /文件输出题/);
  const build = (location, readsLeft = 1, folder = '讲义', unavailable = false) =>
    prompt.buildNativeChatSystemPrompt(
      fixture({
        context: {
          workspace: {
            access: 'read',
            readsLeft,
            results: [
              {
                title: 'Lecture',
                text: 'A fragment',
                folder,
                unavailable,
                location: { path: 'A', id: 'f1', nextOffset: 4000, ...location },
              },
            ],
          },
        },
      }),
    );
  assert.match(build({}), /续读同一处/);
  for (const sample of [
    build({ list: true }),
    build({ overview: true }),
    build({ nextOffset: undefined }),
    build({}, 0),
    build({}, 2, '笔记'),
    build({}, 1, '讲义', true),
  ])
    assert.doesNotMatch(sample, /续读同一处/);
});
