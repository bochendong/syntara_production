import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);
const jiti = createJiti(import.meta.url, { alias: { '@': fileURLToPath(root) } });
const { readWorkspace, visibleWorkspace } = await jiti.import(
  '../../apps/native/src/ai/workspace.ts',
);
const { nativeChatRequestSchema: schema } = await jiti.import(
  '../../features/native-ai/server/schema.ts',
);
const tools = await jiti.import('../../features/native-ai/server/tools.ts');
const prompt = await jiti.import('../../features/native-ai/server/prompt.ts');

const problem = {
  courseId: 'a',
  id: 'first',
  status: 'published',
  title: 'Test · Q1',
  tags: [],
  publicContent: { stem: 'loop' },
  grading: { answer: 'secret' },
};
const memory = { courseId: 'a', id: 'm', status: 'active', title: '循环', text: '先写退出条件' };
const handout = { courseId: 'a', id: 'n', name: '第五章' };
function fixture() {
  return {
    scope: '["student","a"]',
    phone: false,
    imageSlots: 4,
    resetTimes: { first: 10 },
    layers: {
      privateNotebookIds: [],
      problems: {},
      hidden: [{ targetType: 'notebook', targetId: 'hidden' }],
    },
    workspace: {
      course: { id: 'a' },
      notebooks: [
        handout,
        { ...handout, id: 'hidden' },
        { ...handout, id: 'other', courseId: 'b' },
      ],
      memories: [
        memory,
        { ...memory, status: 'archived' },
        { ...memory, courseId: 'b' },
        { ...memory, notebookId: 'hidden' },
      ],
      problems: [
        problem,
        { ...problem, id: 'ten', title: 'Test · Q10' },
        { ...problem, id: 'draft', status: 'draft' },
        { ...problem, id: 'other', courseId: 'b' },
      ],
      conversations: [
        { id: 'past', courseId: 'a', title: '复习' },
        { id: 'other', courseId: 'b', title: '复习' },
      ],
    },
    repository: {
      loadNotebookDocument: async () => null,
      listProblemProgress: async () => [],
      loadProblemDocument: async () => null,
      listMessages: async (id) => [{ conversationId: id, role: 'user', text: '上次复习 ' + id }],
    },
  };
}
const payload = {
  requestId: 'turn',
  surface: 'desktop',
  course: { id: 'a', name: 'CSC 108' },
  messages: [{ role: 'user', text: '我的循环笔记讲了什么？' }],
  context: { workspace: { access: 'read' } },
};
test('limits each lookup to visible resources in the current course and account', async () => {
  const ctx = fixture();
  const visible = visibleWorkspace(ctx.workspace, ctx.layers);
  assert.deepEqual(
    visible.problems.map((p) => p.id),
    ['first', 'ten'],
  );
  assert.deepEqual(visible.notebooks, [handout]);
  assert.deepEqual(visible.memories, [memory]);
  const session = {
    id: 's',
    courseId: 'a',
    name: '复习课',
    joined: true,
    items: [{ title: '循环', myStatus: 'passed' }],
  };
  ctx.classroom = {
    past: [
      session,
      { ...session, id: 'private', joined: false },
      { ...session, id: 'other', courseId: 'b' },
    ],
    sessions: [],
  };
  const { results } = await readWorkspace(
    ctx,
    ['记忆', '课堂', '聊天'].map((folder) => ({ folder, query: '' })),
  );
  assert.deepEqual(
    results.map((r) => r.title),
    ['循环', '复习课', '复习'],
  );
  assert.deepEqual(
    results.map((r) => r.target),
    [
      { kind: 'memory', id: 'm' },
      { kind: 'session', id: 's' },
      { kind: 'chat', id: 'past' },
    ],
  );
  assert.match(results[1].text, /答对 1/);
  assert.match(results[2].text, /上次复习 past/);
  const request = { folder: '题库', query: 'Q1' };
  await assert.rejects(readWorkspace(ctx, [{ ...request, courseId: 'b' }]));
  await assert.rejects(readWorkspace({ ...ctx, scope: '["student","b"]' }, [request]));
  await assert.rejects(readWorkspace(ctx, Array(5).fill(request)));
  assert.ok((await readWorkspace({ ...ctx, phone: true }, [request])).results[0].unavailable);
});

test('listing a folder reads names without fetching any archive or opening documents', async () => {
  const ctx = fixture();
  let reads = 0;
  ctx.repository.loadNotebookDocument = ctx.syncedNotebook = async () => {
    reads++;
    return null;
  };
  const { results } = await readWorkspace(ctx, [{ folder: '讲义', query: '', list: true }]);
  assert.match(results[0].text, /1 份.*\n第五章/);
  assert.equal(reads, 0);
});

test('catalog-only handouts use a scoped, read-only lookup and ignore mismatched sections', async () => {
  const ctx = fixture();
  const section = {
    notebookId: 'n',
    courseId: 'a',
    id: 's',
    title: '循环',
    markdown: '循环不变量',
  };
  ctx.syncedNotebook = async (id) => {
    assert.equal(id, 'n');
    return {
      notebook: handout,
      notebookPages: [],
      markdownSections: [section, { ...section, notebookId: 'hidden', markdown: 'secret' }],
    };
  };
  const request = [{ folder: '讲义', query: '第五章' }];
  const { results } = await readWorkspace(ctx, request);
  assert.deepEqual(
    results.map((r) => r.text),
    ['循环不变量'],
  );
  assert.deepEqual(results[0].target, { kind: 'notebook', id: 'n' });
  ctx.syncedNotebook = async () => ({
    notebook: { ...handout, courseId: 'b' },
    markdownSections: [section],
  });
  assert.ok((await readWorkspace(ctx, request)).results[0].unavailable);
});

test('specific answer distinguishes pending, partial and corrected work from resets and reveal events', async () => {
  const ctx = fixture();
  const attempt = {
    id: 'one',
    kind: 'submit',
    problemId: 'first',
    answer: { text: 'x', images: ['secret'] },
    score: 1,
    status: 'passed',
    createdAt: 21,
  };
  const local = [
    { ...attempt, createdAt: 9, answer: 'secret' },
    { ...attempt, createdAt: 22, status: 'failed', result: { event: 'reveal' }, answer: 'secret' },
    { ...attempt, createdAt: 12, status: 'partial' },
    { ...attempt, createdAt: 23, problemId: 'ten', answer: 'secret' },
    attempt,
  ];
  ctx.repository.loadProblemDocument = async (id) => {
    assert.equal(id, 'first');
    return { problem, attempts: local };
  };
  ctx.repository.listProblemProgress = async () => [
    {
      problemId: 'first',
      attemptedCount: 2,
      lastAttemptAt: 21,
      hasIncorrectAttempt: true,
      status: 'passed',
    },
  ];
  ctx.syncedAnswers = async (p, answers) => {
    assert.equal(p.id, 'first');
    assert.equal(answers.length, 2);
    return [...answers, { ...attempt, createdAt: 24, status: 'pending', score: null }];
  };
  const { results } = await readWorkspace(ctx, [
    { folder: '题库', query: 'Q1' },
    { folder: '错题本', query: 'Test · Q1' },
  ]);
  assert.equal(results.length, 2);
  for (const r of results) {
    assert.deepEqual(r.target, { kind: 'problem', id: 'first' });
    assert.match(r.text, /待判定.*\n.*正确.*得分 1.*\n.*部分正确/);
    assert.doesNotMatch(r.text, /secret|错误/);
  }
});

test('read-only and general modes have no write tools, append requires a retrieved Word note', async () => {
  const proposals = { actions: [] };
  const input = schema.parse(payload);
  assert.deepEqual(tools.createNativeChatTools({ ...input, scope: 'general' }, proposals), {});
  const read = tools.createNativeChatTools(input, proposals);
  assert.ok(read.read_workspace);
  for (const name of ['remember', 'propose_note', 'propose_calendar'])
    assert.equal(read[name], undefined);
  input.context.workspace = {
    access: 'confirm',
    results: [
      { folder: '讲义', title: 'x', text: 'x' },
      { folder: '笔记', title: 'mine', text: 'notes', document: { id: 'doc', savedAt: 20 } },
    ],
  };
  const confirm = tools.createNativeChatTools(input, proposals);
  assert.equal(confirm.read_workspace, undefined);
  const note = { title: '整理', text: '第一章' };
  assert.equal((await confirm.propose_note.execute({ ...note, appendTo: 1 })).ok, false);
  assert.equal(proposals.actions.length, 0);
  await confirm.propose_note.execute({ ...note, appendTo: 2 });
  await confirm.remember.execute({
    ...note,
    kind: 'mistake',
    explicit: true,
    noteIds: [],
    concepts: [],
  });
  assert.equal(proposals.actions.length, 2);
  assert.equal(proposals.actions[0].payload.document.id, 'doc');
  for (const action of proposals.actions) {
    assert.equal(action.confirmation, 'required');
    assert.equal(action.status, 'proposed');
    assert.equal(action.payload.autoConfirm, undefined);
  }
});

// Run the real SSE producer and native continuation against a deterministic offline model.
function isolated(file, mocks) {
  const mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(new URL(file, root), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'module', 'exports', code)((id) => mocks[id] ?? {}, mod, mod.exports);
  return mod.exports;
}
test('a course turn asks once, reads on device, and returns only real sources with the final answer', async () => {
  const requests = [];
  const { runNativeChat } = isolated('features/native-ai/server/run-chat.ts', {
    ai: { stepCountIs: () => () => false },
    '@/lib/server/resolve-model': {
      resolveModelFromHeaders: async () => ({
        model: {},
        modelString: 'fixture',
        providerId: 'fixture',
      }),
    },
    '@/lib/server/request-context': { getRequestContext: () => null },
    '@/lib/server/prisma-safe': { getOptionalPrisma: () => null },
    './tools': tools,
    './prompt': prompt,
    './chat-activities': await jiti.import('../../features/native-ai/server/chat-activities.ts'),
    './attachments': { readNativeChatFiles: async () => [] },
    '@/lib/chat/problem-prompt-images': { appendProblemImages: (msg) => msg },
    '@/lib/ai/llm': {
      streamLLM: async (opts) => {
        if (requests.length === 1) {
          await opts.tools.read_workspace.execute({
            requests: [
              { folder: '聊天', query: '不存在' },
              { folder: '记忆', query: '循环' },
            ],
          });
          assert.ok(opts.stopWhen.some((fn) => fn()));
        } else {
          assert.equal(opts.tools.read_workspace, undefined);
          assert.match(opts.messages.at(-1).content, /先写退出条件/);
          assert.ok(opts.messages.at(-1).content.endsWith(payload.messages[0].text));
        }
        return {
          fullStream: (async function* () {
            if (requests.length === 2) yield { type: 'text-delta', text: '先写退出条件[^w2]' };
          })(),
          totalUsage: Promise.resolve({}),
        };
      },
    },
  });
  const { streamNativeChat } = isolated('apps/native/src/ai/chat.ts', {
    '../data/platform-api-client': {
      runNativeChatTurn: async ({ payload: body }) => {
        if (body.context.workspace.results)
          assert.ok(body.context.workspace.results.every((row) => !('target' in row)));
        requests.push(body.requestId);
        const stream = await runNativeChat(
          new Request('http://fixture.invalid'),
          schema.parse(body),
        );
        const data = await new Response(stream).text();
        const finalEvent = JSON.parse(data.split('event: done\ndata: ')[1]);
        return { text: finalEvent.assistantMessage.text, model: 'fixture', finalEvent };
      },
    },
  });
  const answer = await streamNativeChat(
    schema.parse(payload),
    { readWorkspace: (q) => readWorkspace(fixture(), q) },
    () => {},
  );
  assert.equal(requests.length, 2);
  const [source] = answer.metadata.evidence;
  assert.equal(source.sourceId, 'm');
  assert.equal(source.metadata.workspaceNumber, 2);
  assert.equal(source.metadata.workspaceKind, 'memory');
  assert.equal(source.metadata.courseId, 'a');
  assert.notEqual(requests[0], requests[1]);
  assert.equal(answer.text, '先写退出条件[^w2]');
  assert.deepEqual(
    answer.metadata.evidence.map((e) => e.title),
    ['循环'],
  );
});

test('practice uses only the chosen source, cites it locally and fails closed if absent', async () => {
  const turns = [];
  const { streamNativeChat } = isolated('apps/native/src/ai/chat.ts', {
    '../data/platform-api-client': {
      runNativeChatTurn: async ({ payload: input }) => {
        turns.push(schema.parse(input));
        assert.ok(!input.context.workspace.results.some((r) => 'target' in r));
        return { text: 'test', finalEvent: { assistantMessage: { metadata: {} } } };
      },
    },
  });
  const source = { id: 'n', folder: '讲义' };
  const readWorkspace = async (requests) => {
    assert.deepEqual(requests, [{ folder: '讲义', query: '' }]);
    return {
      results: [
        { folder: '讲义', title: '目标', text: 'chapter', target: { kind: 'notebook', id: 'n' } },
        { folder: '讲义', title: '其他', text: 'unrelated', target: { kind: 'notebook', id: 'm' } },
        { folder: '笔记', title: '其他', text: 'unrelated', target: { kind: 'file', id: 'n' } },
        {
          folder: '讲义',
          title: '无法读取',
          text: 'unavailable',
          unavailable: true,
          target: { kind: 'notebook', id: 'n' },
        },
      ],
      images: [{ name: 'other.jpg' }],
    };
  };
  const request = (practiceSource) =>
    streamNativeChat(schema.parse(payload), { practiceSource, readWorkspace }, () => {});
  const answer = await request(source);
  assert.deepEqual(turns[0].context.workspace.results, [
    { folder: '讲义', title: '目标', text: 'chapter' },
  ]);
  assert.deepEqual(turns[0].images, []);
  assert.equal(answer.metadata.evidence[0].sourceId, 'n');
  assert.equal(answer.metadata.evidence[0].metadata.workspaceNumber, 1);
  await assert.rejects(request({ ...source, id: 'missing' }), /没有读到当前资料/);
  assert.equal(turns.length, 1);
});
test('study exports include sources and responses, excluding unrevealed quiz answers', async () => {
  const { describeStudy, studyText } = await jiti.import(
    '../../apps/native/src/components/chat-rich/study-records.ts',
  );
  const q = {
    question: '2 + 2?',
    options: [
      { text: '4', why: 'hidden' },
      { text: '3', why: 'hidden' },
    ],
    answer: 'A',
    hint: 'hidden',
  };
  const quiz = describeStudy({ kind: 'quiz', body: JSON.stringify({ questions: [q] }) });
  const note = studyText(quiz, '选了 B', ['讲义 · 测试']);
  assert.match(note, /讲义 · 测试/);
  assert.match(note, /A\. 4/);
  assert.match(note, /选了 B/);
  assert.doesNotMatch(note, /hidden|answer/);
  assert.equal(describeStudy({ kind: 'activity', body: '{}' }), null);
  assert.equal(describeStudy({ kind: 'markdown', text: 'Hello' }), null);
});
