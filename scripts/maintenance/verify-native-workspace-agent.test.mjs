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
const { WorkspaceHandles, directoryEntries, listDirectory } = await jiti.import(
  '../../apps/native/src/ai/workspace-directory.ts',
);
const { textRange } = await jiti.import('../../apps/native/src/ai/workspace-reader.ts');
const { paragraphKey, workspaceCitation } = await jiti.import(
  '../../apps/native/src/lib/chat-citation.ts',
);
const { notebookLocation } = await jiti.import(
  '../../apps/native/src/components/course-workspace/citation-highlight.ts',
);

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
test('teacher workspace retrieves a read-only, citable question file, never arbitrary student IDs', async () => {
  const ctx = fixture();
  const request = { folder: '学生', query: '' };
  const normal = schema.parse({
    ...payload,
    context: { workspace: { access: 'read', readsLeft: 3, profiles: true } },
  });
  const tool = () => tools.createNativeChatTools(normal, { actions: [] }).read_workspace;
  assert.equal(tool().inputSchema.safeParse({ requests: [request] }).success, false);
  assert.equal((await readWorkspace(ctx, [request])).results[0].unavailable, true);
  normal.context.workspace.studentQuestions = true;
  assert.equal(tool().inputSchema.safeParse({ requests: [request] }).success, true);
  assert.equal(
    tool().inputSchema.safeParse({ requests: [{ ...request, userId: 'other' }] }).success,
    false,
  );
  ctx.studentQuestions = async () => ({
    sampled: false,
    questions: [
      { text: 'Python loop', date: '2026-12-12' },
      ...Array.from({ length: 12 }, () => ({ text: 'x'.repeat(530), date: '2026-12-13' })),
    ],
  });
  const [first] = (await readWorkspace(ctx, [request])).results;
  assert.deepEqual(first.target, { kind: 'studentQuestions', id: 'students:week' });
  assert.equal(first.location.movable, undefined);
  assert.equal(first.location.editable, undefined);
  assert.ok(first.location.nextOffset);
  const [next] = (await readWorkspace(ctx, [{ ...request, offset: first.location.nextOffset }]))
    .results;
  assert.equal(next.location.nextOffset, undefined);
  const [match] = (await readWorkspace(ctx, [{ ...request, query: 'python' }])).results;
  assert.match(match.text, /Python loop/);
  assert.doesNotMatch(match.text, /xxxx/);
  assert.equal((await readWorkspace(ctx, [{ ...request, id: 'f1' }])).results[0].unavailable, true);
});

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
  input.messages = [{ role: 'user', text: '请帮我记住这个偏好，并写到我的笔记里。' }];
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
    './classroom': await jiti.import('../../features/native-ai/server/classroom.ts'),
    './tools': tools,
    './prompt': prompt,
    './chat-activities': await jiti.import('../../features/native-ai/server/chat-activities.ts'),
    './attachments': { readNativeChatFiles: async () => [] },
    '@/lib/chat/problem-prompt-images': { appendProblemImages: (msg) => msg },
    '@/lib/ai/llm': {
      streamLLM: async (opts) => {
        assert.match(opts.messages.at(-1).content, /仅作历史参考.*\n.*复习偏好/);
        assert.doesNotMatch(opts.system, /复习偏好/);
        assert.equal('suggest_classroom' in opts.tools, false);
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
    schema.parse({ ...payload, context: { workspace: { access: 'read', earlier: '复习偏好' } } }),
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
        {
          folder: '讲义',
          title: '目标',
          text: 'chapter',
          target: { kind: 'notebook', id: 'n', paragraph: paragraphKey('chapter') },
        },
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
  assert.deepEqual(workspaceCitation(answer.metadata.evidence[0].metadata), {
    paragraph: paragraphKey('chapter'),
  });
  assert.doesNotMatch(JSON.stringify(answer.metadata.evidence), /chapter/);
  await assert.rejects(request({ ...source, id: 'missing' }), /没有读到当前资料/);
  assert.equal(turns.length, 1);
});
test('nested files with matching names have separate, revision-bound handles and paged listings', () => {
  const handles = new WorkspaceHandles();
  const scope = fixture().scope;
  const folders = ['期中', '期末'].map((name, i) => ({ name, id: 'local:' + i, parent: '笔记' }));
  const documents = folders.map(({ id }, i) => ({
    folder: id,
    name: 'Week 1.docx',
    kind: 'doc',
    id: 'internal-' + i,
    savedAt: 3,
  }));
  const entries = () => directoryEntries('笔记', [], [], { documents, folders }, []);
  const list = (query, dir, offset = 0) =>
    listDirectory(scope, handles, entries(), { folder: '笔记', query, list: true, offset }, dir);
  const root = list('');
  assert.doesNotMatch(root.text, /Week|internal-|local:/);
  const folderId = root.text
    .split('\n')
    .find((s) => s.includes('期中'))
    .split(' ')[0];
  const folder = handles.find(scope, entries(), folderId);
  const dir = list('', folder);
  assert.match(dir.text, /笔记\/期中\/Week 1/);
  assert.doesNotMatch(dir.text, /期末/);
  const fileId = dir.text.match(/f\d+/)[0];
  assert.equal(handles.find(scope, entries(), fileId).row.id, 'internal-0');
  assert.equal(handles.find('["other","a"]', entries(), fileId), undefined);
  assert.equal(new WorkspaceHandles().find(scope, entries(), fileId), undefined);
  assert.equal(list('Week').text.match(/\nf\d+/g).length, 2);
  documents[0].savedAt++;
  assert.equal(handles.find(scope, entries(), fileId), undefined);
  for (let i = 0; i < 70; i++)
    documents.push({ ...documents[0], id: 'doc-' + i, name: 'part-' + i });
  const ids = new Set();
  let offset = 0;
  do {
    const page = list('', folder, offset);
    assert.ok(page.text.length <= 4800);
    for (const line of page.text.split('\n').slice(1)) ids.add(line.split(' ')[0]);
    offset = page.location.nextOffset;
  } while (offset);
  assert.equal(ids.size, 71);
});

test('continuing a document preserves emoji and has no missing or repeated characters', () => {
  const text = 'a'.repeat(4399) + '😀中文' + 'b'.repeat(5000);
  let found = '',
    offset = 0;
  do {
    const chunk = textRange(text, offset);
    assert.ok(chunk.text.isWellFormed());
    found += chunk.text;
    offset = chunk.nextOffset;
  } while (offset);
  assert.equal(found, text);
  assert.throws(() => textRange(text, text.length + 1));
});

test('course chat discovers a file, reads it by handle, continues and cites the right numbered result', async () => {
  const ctx = { ...fixture(), handles: new WorkspaceHandles() };
  ctx.workspace.notebooks[0] = { ...handout, kind: 'markdown', updatedAt: 1 };
  let loads = 0;
  ctx.repository.loadNotebookDocument = async (id) => {
    loads++;
    assert.equal(id, handout.id);
    return {
      notebook: ctx.workspace.notebooks[0],
      pages: [],
      assets: [],
      markdownSections: [
        {
          id: 'section',
          notebookId: id,
          courseId: 'a',
          title: '循环',
          markdown: 'A'.repeat(5000) + 'done',
        },
      ],
    };
  };
  const turns = [];
  const { streamNativeChat } = isolated('apps/native/src/ai/chat.ts', {
    '../data/platform-api-client': {
      runNativeChatTurn: async ({ payload: body }) => {
        const input = schema.parse(body);
        const { results = [], readsLeft } = input.context.workspace;
        assert.equal(readsLeft, 3 - turns.length);
        turns.push(body.requestId);
        const proposals = { actions: [] };
        const api = tools.createNativeChatTools(input, proposals);
        assert.equal(api.propose_note, undefined);
        if (results.length === 3) {
          assert.equal(api.read_workspace, undefined);
          assert.ok(results[2].text.endsWith('done'));
          assert.equal(results[2].location.id, results[1].location.id);
          return {
            text: '结束[^w3]',
            finalEvent: {
              assistantMessage: { metadata: { model: { inputTokens: turns.length } } },
            },
          };
        }
        if (results.length === 1) assert.equal(loads, 0);
        const request = { folder: '讲义', query: '' };
        if (!results.length) request.list = true;
        else request.id = results[0].text.match(/f\d+/)[0];
        if (results.length === 2) request.offset = results[1].location.nextOffset;
        assert.ok(api.read_workspace.inputSchema.safeParse({ requests: [request] }).success);
        await api.read_workspace.execute({ requests: [request] });
        return {
          text: 'reading',
          finalEvent: {
            assistantMessage: {
              metadata: { model: { inputTokens: turns.length }, workspaceReads: proposals.reads },
            },
          },
        };
      },
    },
  });
  const answer = await streamNativeChat(
    { ...schema.parse(payload), context: { workspace: { access: 'read', readsLeft: 3 } } },
    { readWorkspace: (requests, budget) => readWorkspace({ ...ctx, ...budget }, requests) },
    () => {},
  );
  assert.equal(new Set(turns).size, 4);
  assert.deepEqual(
    answer.metadata.modelTurns.map((m) => m.inputTokens),
    [1, 2, 3, 4],
  );
  assert.equal(answer.metadata.model.inputTokens, 4);
  assert.equal(answer.metadata.evidence[2].sourceId, handout.id);
  assert.equal(answer.metadata.evidence[2].metadata.workspaceNumber, 3);
  assert.equal(answer.text, '结束[^w3]');
  ctx.layers.hidden.push({ targetType: 'notebook', targetId: handout.id });
  const gone = await readWorkspace(ctx, [{ folder: '讲义', query: '', id: 'f1' }]);
  assert.ok(gone.results[0].unavailable);
  assert.equal(loads, 1); // The second excerpt uses the visible, unchanged revision.
});

test('new lookup tools remain bounded and ignore attempts to switch accounts or supply raw paths', async () => {
  const input = schema.parse(payload);
  input.context.workspace.readsLeft = 3;
  const api = tools.createNativeChatTools(input, { actions: [] });
  for (const extra of [
    { id: '../../x' },
    { path: '/etc' },
    { scope: 'other' },
    { page: 0 },
    { offset: -1 },
  ]) {
    const requests = [{ folder: '临时文件', query: '', ...extra }];
    assert.equal(api.read_workspace.inputSchema.safeParse({ requests }).success, false);
    await assert.rejects(readWorkspace(fixture(), requests));
  }
  input.context.workspace.results = Array(16).fill({ folder: '笔记', title: 'x', text: 'x' });
  assert.equal(tools.createNativeChatTools(input, { actions: [] }).read_workspace, undefined);
  input.context.workspace.results = [];
  const phone = tools.createNativeChatTools({ ...input, surface: 'phone' }, { actions: [] });
  assert.equal(
    (await phone.read_workspace.execute({ requests: [{ folder: '题库', query: '' }] })).ok,
    false,
  );
});

test('full text ranking returns evidence for expanded concepts, refreshes only changed entries and isolates scopes', async () => {
  const { WorkspaceIndex } = await jiti.import('../../apps/native/src/ai/workspace-index.ts');
  const index = new WorkspaceIndex();
  const entries = Array.from({ length: 42 }, (_, i) => ({
    kind: 'file',
    root: '笔记',
    row: { id: 'f' + i, kind: 'text' },
    version: 1,
  }));
  let reads = 0;
  const find = (scope, rows = entries) =>
    index.search(scope, rows, '原地排序', ['in-place sort'], async (entry) => {
      reads++;
      if (scope !== 'course' || entry.version !== 1) return { pages: ['different'] };
      if (entry.row.id === 'f41')
        return { pages: ['封面', 'in-place sort without another array'], total: 2 };
      if (entry.row.id === 'f40') return { pages: ['a'.repeat(1196) + '原地排序需要注意边界'] };
      return { pages: ['different'] };
    });
  const { hits } = await find('course');
  assert.equal(hits.length, 2);
  assert.match(hits.find((h) => h.entry.row.id === 'f40').passage.text, /原地排序/);
  assert.equal(hits.find((h) => h.entry.row.id === 'f41').passage.page, 2);
  assert.equal((await find('course', entries.slice(0, 40))).hits.length, 0);
  assert.equal(reads, 42);
  entries[41].version++;
  assert.equal((await find('course')).hits.length, 1);
  assert.equal(reads, 43);
  assert.equal((await find('other')).hits.length, 0);
  assert.equal(reads, 85);
});

test('citation jumps resolve a current section, exact indexed paragraph or image page only', async () => {
  const ctx = { ...fixture(), handles: new WorkspaceHandles() };
  const notebook = { ...handout, kind: 'markdown', updatedAt: 3 };
  const body = 'The cost of binary search is logarithmic.';
  const section = { notebookId: 'n', courseId: 'a', title: 'Intro' };
  const doc = {
    notebook,
    pages: [],
    assets: [],
    markdownSections: [
      { ...section, id: 'first', order: 1, markdown: 'First section' },
      {
        ...section,
        id: 'second',
        order: 2,
        markdown:
          'example '.repeat(315) + '\n\n## Core ideas\n\n' + body + '\n\n' + 'text '.repeat(90),
      },
    ],
  };
  ctx.workspace.notebooks[0] = notebook;
  ctx.repository.loadNotebookDocument = async () => doc;
  const search = await readWorkspace(ctx, [{ folder: '讲义', query: 'binary search' }]);
  const { paragraph } = search.results[0].target;
  assert.equal(paragraph, paragraphKey(body));
  assert.deepEqual(notebookLocation(doc, { paragraph }), { index: 1, paragraph });
  assert.deepEqual(notebookLocation(doc, { chunkId: 'second#2' }), {
    index: 1,
    paragraph: paragraphKey('Core ideas'),
  });
  assert.equal(notebookLocation(doc, { chunkId: 'second#3' }), undefined);
  assert.equal(notebookLocation(doc, { chunkId: 'other#1' }), undefined);
  doc.markdownSections[0].markdown = body;
  assert.equal(notebookLocation(doc, { paragraph }), undefined);
  const image = { notebook: { ...notebook, kind: 'image' }, pages: [{}, {}] };
  assert.deepEqual(notebookLocation(image, workspaceCitation({ workspacePage: 2 })), { index: 1 });
  assert.equal(notebookLocation(image, { page: 3 }), undefined);
  assert.equal(workspaceCitation({ workspacePage: -1, workspaceParagraph: body }), undefined);
});

test('topic search can resolve an English passage from a Chinese concept, continue and respect later hiding', async () => {
  const ctx = { ...fixture(), handles: new WorkspaceHandles() };
  const notebook = { ...handout, kind: 'markdown', updatedAt: 3 };
  ctx.workspace.notebooks[0] = notebook;
  ctx.repository.loadNotebookDocument = async () => ({
    notebook,
    pages: [],
    assets: [],
    markdownSections: [
      {
        id: 'sec',
        notebookId: 'n',
        courseId: 'a',
        title: 'Intro',
        markdown: 'example '.repeat(800) + 'binary search' + ' result'.repeat(300),
      },
    ],
  });
  const request = { folder: '讲义', query: '二分查找', related: ['binary search'] };
  const row = (await readWorkspace(ctx, [request])).results[0];
  assert.match(row.text, /binary search/);
  assert.ok(row.location.offset > 4000);
  assert.equal(row.location.movable, undefined);
  const exact = (query) => readWorkspace(ctx, [{ ...request, query, related: [] }]);
  assert.ok((await exact('binary tree')).results[0].unavailable);
  const indexed = (await exact('binary search')).results[0];
  assert.match(indexed.text, /binary search/);
  assert.equal(indexed.target.paragraph, undefined, 'no anchor on a cut-off line');
  const next = (
    await readWorkspace(ctx, [
      { folder: '讲义', query: '', id: row.location.id, offset: row.location.nextOffset },
    ])
  ).results[0];
  assert.match(next.text, /result/);
  ctx.layers.hidden.push({ targetType: 'notebook', targetId: 'n' });
  assert.ok((await readWorkspace(ctx, [request])).results[0].unavailable);
});

test('organization is opt-in, bound to listed personal files and only produces a confirmation preview', async () => {
  const { organizationCard, organizationPreview, confirmOrganization } = await jiti.import(
    '../../apps/native/src/ai/workspace-organize.ts',
  );
  const scope = fixture().scope;
  const handles = new WorkspaceHandles();
  const file = { id: 'saved', name: 'lab.py', folder: '笔记', kind: 'text', savedAt: 5 };
  const entries = directoryEntries(
    '笔记',
    [handout],
    [handout.id],
    { folders: [], documents: [file] },
    [],
  );
  const listing = listDirectory(scope, handles, entries, { folder: '笔记', query: '', list: true });
  assert.equal(listing.location.movable.length, 1);
  const [id] = listing.location.movable;
  const moves = [{ id, folders: ['期末', '实验'] }];
  const request = {
    ...payload,
    context: { workspace: { access: 'confirm', readsLeft: 2, indexed: true, results: [listing] } },
  };
  const input = schema.parse(request);
  const proposals = { actions: [] };
  const api = tools.createNativeChatTools(input, proposals);
  const tool = api.propose_organization;
  for (const folders of [['..'], ['a/b'], ['a\\b'], [' '], ['a\nb'], Array(7).fill('x')])
    assert.equal(tool.inputSchema.safeParse({ moves: [{ id, folders }] }).success, false);
  assert.equal((await tool.execute({ moves: [{ id: 'f999', folders: [] }] })).ok, false);
  assert.equal((await tool.execute({ moves: [...moves, ...moves] })).ok, false);
  assert.equal((await tool.execute({ moves })).ok, true);
  assert.equal((await tool.execute({ moves })).ok, false);
  const card = organizationCard(scope, handles, proposals.moves);
  assert.equal(card.status, 'proposed');
  assert.equal(card.confirmation, 'required');
  assert.equal(card.payload.moves[0].savedAt, 5);
  assert.equal(organizationPreview(card.payload), '笔记/lab.py\n→ 笔记/期末/实验/lab.py');
  assert.throws(() => organizationCard(scope, new WorkspaceHandles(), moves));
  assert.throws(() => organizationCard('["different","a"]', handles, moves));
  await assert.rejects(confirmOrganization('["student","b"]', card.payload, []), /课程已切换/);
  for (const override of [
    { access: 'read' },
    { indexed: false },
    { results: [] },
    { results: [{ ...listing, folder: '讲义' }] },
  ]) {
    const changed = {
      ...input,
      context: { ...input.context, workspace: { ...input.context.workspace, ...override } },
    };
    assert.equal(
      tools.createNativeChatTools(changed, { actions: [] }).propose_organization,
      undefined,
    );
  }
});

test('file overviews reuse the scoped text index, keep live practice facts fresh and omit hidden materials', async () => {
  const ctx = { ...fixture(), handles: new WorkspaceHandles() };
  const notebook = { ...handout, kind: 'markdown', tags: ['递归'], updatedAt: 5 };
  ctx.workspace.notebooks[0] = notebook;
  ctx.workspace.notebooks[1].name = '递归 hidden';
  ctx.workspace.notebooks.push({ ...notebook, id: 'mine', name: '递归笔记' });
  ctx.layers.privateNotebookIds = ['mine'];
  ctx.workspace.problems[0].notebookId = notebook.id;
  ctx.workspace.problems[2].notebookId = notebook.id;
  let loads = 0,
    verdict = 'failed',
    progressReads = 0;
  ctx.repository.loadNotebookDocument = async (id) => {
    assert.equal(id, notebook.id);
    loads++;
    return {
      notebook,
      pages: [],
      assets: [],
      markdownSections: [
        {
          id: 's',
          title: '函数调用',
          notebookId: id,
          courseId: 'a',
          markdown: '先修知识：函数、参数\n核心概念：递归、终止条件\n递归每次处理更小的子问题。',
        },
      ],
    };
  };
  ctx.repository.listProblemProgress = async () => {
    progressReads++;
    return [{ problemId: problem.id, status: verdict, attemptedCount: 1, lastAttemptAt: 11 }];
  };
  const read = async (fields) =>
    (await readWorkspace(ctx, [{ folder: '讲义', query: '', ...fields }])).results[0];
  const list = await read({ list: true });
  assert.equal(loads, 0);
  assert.equal(progressReads, 0);
  assert.doesNotMatch(list.text, /profile|递归笔记/);
  const listing = await read({ list: true, overview: true });
  const id = listing.text.match(/f\d+/)[0];
  const get = async () => JSON.parse((await read({ overview: true, id })).text);
  const profile = await get();
  assert.equal(profile.chapter, '第五章');
  assert.match(profile.summary, /子问题/);
  assert.ok(profile.concepts.includes('终止条件'));
  assert.deepEqual(profile.prerequisites, ['函数', '参数']);
  assert.deepEqual(profile.relatedFiles, ['笔记/递归笔记']);
  assert.deepEqual(profile.exercises, [problem.title]);
  assert.match(profile.practice, /1 道需复习/);
  assert.doesNotMatch(listing.text, /hidden|secret|draft|other/);
  verdict = 'passed';
  assert.match((await get()).practice, /1 道正确/);
  ctx.resetTimes.first = 12;
  assert.match((await get()).practice, /暂无/);
  const count = progressReads;
  ctx.phone = true;
  const mobile = await get();
  assert.equal(mobile.practice, undefined);
  assert.equal(mobile.exercises, undefined);
  assert.equal(progressReads, count);
  const found = await read({ overview: true, query: '递归 子问题', related: ['递归'] });
  assert.match(found.text, /正文节选/);
  assert.match(found.text, /递归笔记/);
  assert.equal(found.target.id, notebook.id);
  assert.equal(loads, 1);
  notebook.updatedAt++;
  assert.ok((await read({ id, overview: true })).unavailable);
  await read({ list: true, overview: true });
  assert.equal(loads, 2);
});

test('overview pagination only reads the selected files, and old clients do not receive this option', async () => {
  const ctx = { ...fixture(), handles: new WorkspaceHandles() };
  const rows = Array.from({ length: 8 }, (_, i) => ({
    id: 'doc' + i,
    kind: 'text',
    folder: '笔记',
    savedAt: 5,
    name: 'part' + i,
  }));
  let opened = 0;
  ctx.storage = {
    readDirectory: async () => ({ documents: rows, folders: [] }),
    loadWorkspaceFile: async (scope, id) => {
      opened++;
      assert.equal(scope, ctx.scope);
      return new File(
        ['Chapter 4\nPrerequisites: maps, lists\nFunctions map inputs to outputs.'],
        id,
      );
    },
  };
  const request = { folder: '笔记', query: '', list: true, overview: true };
  const first = (await readWorkspace(ctx, [request])).results[0];
  assert.equal(opened, 6);
  assert.equal(first.location.nextOffset, 6);
  assert.match(first.text, /maps/);
  assert.doesNotMatch(first.text, /part6/);
  const last = (await readWorkspace(ctx, [{ ...request, offset: first.location.nextOffset }]))
    .results[0];
  assert.equal(opened, 8);
  assert.equal(last.location.nextOffset, undefined);
  assert.match(last.text, /part7/);
  const input = schema.parse(payload);
  Object.assign(input.context.workspace, { indexed: true, readsLeft: 2 });
  const tool = () => tools.createNativeChatTools(input, { actions: [] }).read_workspace;
  assert.equal(tool().inputSchema.safeParse({ requests: [request] }).success, false);
  input.context.workspace.profiles = true;
  assert.equal(tool().inputSchema.safeParse({ requests: [request] }).success, true);
  assert.equal(tool().strict, false);
});

test('mixed file and mistake queries tolerate file hints without bypassing course, handle or phone restrictions', async () => {
  const ctx = fixture();
  ctx.workspace.problems[0].notebookId = handout.id;
  ctx.repository.listProblemProgress = async () => [
    {
      problemId: 'first',
      hasIncorrectAttempt: true,
      status: 'failed',
      attemptedCount: 1,
      lastAttemptAt: 12,
    },
  ];
  ctx.repository.loadProblemDocument = async () => ({
    problem: ctx.workspace.problems[0],
    attempts: [
      {
        id: 'a',
        kind: 'submit',
        problemId: 'first',
        createdAt: 12,
        status: 'failed',
        answer: { text: 'wrong answer' },
      },
    ],
  });
  const request = { folder: '错题本', query: 'Test · Q1', overview: true, related: ['test'] };
  const read = async (opts) => (await readWorkspace(ctx, [{ ...request, ...opts }])).results[0];
  const record = await read({});
  assert.match(record.text, /wrong answer/);
  assert.match(record.text, /讲义\/第五章/);
  assert.ok((await read({ id: 'f1' })).unavailable);
  ctx.layers.hidden.push({ targetType: 'notebook', targetId: handout.id });
  assert.doesNotMatch((await read({})).text, /第五章/);
  ctx.phone = true;
  assert.ok((await read({})).unavailable);
});

test('edit and rename require visible personal revisions, literal text and confirmation', async () => {
  const { fileChangeCard, confirmFileChange, replaceTextFragment } = await jiti.import(
    '../../apps/native/src/ai/workspace-edit.ts',
  );
  const ctx = { ...fixture(), handles: new WorkspaceHandles() };
  let loads = 0;
  const file = { id: 'saved', name: 'lab.py', savedAt: 1, kind: 'text', folder: '笔记' };
  ctx.storage = {
    readDirectory: async () => ({ folders: [], documents: [{ ...file }] }),
    loadWorkspaceFile: async (scope, id, version) => {
      loads++;
      assert.deepEqual([scope, id, version], [ctx.scope, file.id, file.savedAt]);
      return new File(['print(' + version + ')'], file.name);
    },
  };
  const read = async (query, id) =>
    (await readWorkspace(ctx, [{ folder: '笔记', query, id }])).results[0];
  const row = await read(file.name);
  assert.equal(row.location.editable, 'text');
  const id = row.location.id;
  assert.equal((await read('', id)).text, 'print(1)');
  assert.equal(loads, 1);
  const proposals = { actions: [] };
  const api = (opts = {}) =>
    tools.createNativeChatTools(
      schema.parse({
        ...payload,
        context: {
          workspace: { access: 'confirm', editing: true, readsLeft: 2, results: [row], ...opts },
        },
      }),
      proposals,
    );
  for (const options of [
    { access: 'read' },
    { editing: false },
    { results: [] },
    { results: [{ ...row, folder: '讲义' }] },
  ]) {
    assert.equal(api(options).propose_edit, undefined);
    assert.equal(api(options).propose_rename, undefined);
  }
  const edit = { id, original: 'print(1)', replacement: 'print(12)' };
  const { propose_edit: tool, propose_rename: rename } = api();
  assert.equal(tool.inputSchema.safeParse({ ...edit, replacement: ' ' }).success, false);
  for (const override of [{ id: 'f55' }, { original: 'print(3)' }, { replacement: edit.original }])
    assert.equal((await tool.execute({ ...edit, ...override })).ok, false);
  assert.equal((await tool.execute(edit)).ok, true);
  assert.equal((await rename.execute({ id, name: 'ok.py' })).ok, false);
  const card = fileChangeCard(ctx.scope, ctx.handles, proposals.change);
  assert.equal(card.confirmation, 'required');
  assert.equal(card.status, 'proposed');
  assert.equal(card.payload.savedAt, 1);
  await assert.rejects(confirmFileChange(ctx.scope, card.id, card.payload, ['saved']), /关闭/);
  await assert.rejects(confirmFileChange('["student","b"]', card.id, card.payload, []), /不能修改/);
  assert.throws(() => fileChangeCard(ctx.scope, ctx.handles, { id, name: 'lab.txt' }));
  assert.throws(() => fileChangeCard(ctx.scope, ctx.handles, { id, name: '../lab.py' }));
  assert.equal(
    fileChangeCard(ctx.scope, ctx.handles, { id, name: 'test.py' }).payload.change.name,
    'test.py',
  );
  file.savedAt++;
  assert.ok((await read('', id)).unavailable);
  assert.equal((await read(file.name)).text, 'print(2)');
  assert.equal(loads, 2);
  const bytes = (s) => new TextEncoder().encode(s).buffer;
  assert.throws(() => replaceTextFragment(bytes('abab'), 'ab', 'b'));
  assert.throws(() => replaceTextFragment(new Uint8Array([0xff, 0x41]).buffer, 'A', 'B'));
  assert.deepEqual(
    replaceTextFragment(bytes('\uFEFFabc\r\n123'), 'bc\n1', 'cc\n2'),
    bytes('\uFEFFacc\r\n223'),
  );
});

test('compact history keeps this conversation and respects character, citation and role boundaries', async () => {
  const { compactHistory } = await jiti.import('../../apps/native/src/ai/chat-history.ts');
  let serial = 0;
  const row = (text, role = 'user', conversationId = 'here') => ({
    id: String(++serial),
    role,
    text,
    conversationId,
  });
  const current = row('怎么复习循环？');
  const goal = row('我想复习循环，请用中文 [^w4]');
  const recent = Array.from({ length: 12 }, (_, i) =>
    row('消息' + i, i % 2 ? 'assistant' : 'user'),
  );
  const past = [
    goal,
    goal,
    row('请用 SECRET', 'user', 'elsewhere'),
    row('请用 SECRET', 'system'),
    ...recent,
    current,
  ];
  const compact = compactHistory(past, current);
  assert.equal(compact.messages.length, 12);
  assert.equal(compact.messages.at(-1).text, current.text);
  assert.equal(compact.earlier.match(/请用中文/g).length, 1);
  assert.doesNotMatch(JSON.stringify(compact), /SECRET|\[\^w4\]/);
  assert.ok(compact.earlier.length <= 1600);
  assert.equal(compactHistory([goal], current).earlier, undefined);
  const long = compactHistory(
    [...past, row('👀'.repeat(5000))],
    row('问' + '😀'.repeat(6000) + '完'),
  );
  assert.ok(long.messages.reduce((n, m) => n + m.text.length, 0) <= 12000);
  assert.ok(long.messages.every((m) => m.text.length <= 6000 && m.text.isWellFormed()));
  assert.ok(long.messages.at(-1).text.endsWith('完'));
  assert.equal(
    schema.safeParse({
      ...payload,
      context: { workspace: { access: 'read', earlier: 'a'.repeat(1601) } },
    }).success,
    false,
  );
});

test('repeated lookups consume no duplicate slots and preserve later citations', async () => {
  const { streamNativeChat } = isolated('apps/native/src/ai/chat.ts', {
    '../data/platform-api-client': {},
  });
  const a = { folder: '笔记', query: 'a' },
    b = { folder: '笔记', query: 'b' };
  const batches = [
    [a, a],
    [{ offset: 0, query: 'a', folder: '笔记', list: false }, b],
    [b, a],
  ];
  let step = 0;
  const reads = [];
  const first = { folder: '笔记', title: 'A', text: 'a', target: { id: 'a', kind: 'file' } };
  const result = await streamNativeChat(
    { ...payload, context: { workspace: { access: 'read', readsLeft: 5 } } },
    {
      readWorkspace: async (requests) => {
        reads.push(requests);
        return {
          images: [],
          results:
            reads.length === 1
              ? [first]
              : [first, { ...first, title: 'B', text: 'b', target: { id: 'b', kind: 'file' } }],
        };
      },
    },
    () => {},
    async ({ payload: body }) => {
      if (step === 3) {
        assert.equal(body.context.workspace.readsLeft, 0);
        assert.deepEqual(
          body.context.workspace.results.map((r) => r.text),
          ['a', 'b'],
        );
      }
      return {
        text: '[^w2]',
        finalEvent: { assistantMessage: { metadata: { workspaceReads: batches[step++] } } },
      };
    },
  );
  assert.deepEqual(reads, [[a], [b]]);
  assert.equal(result.metadata.evidence[1].sourceId, 'b');
  assert.equal(result.metadata.evidence[1].metadata.workspaceNumber, 2);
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

test('practice sheets expose only validated ink prompts and optional scores', async () => {
  const { describeStudy } = await jiti.import(
    '../../apps/native/src/components/chat-rich/study-records.ts',
  );
  const ink = (question, points) =>
    describeStudy({
      kind: 'activity',
      body: JSON.stringify({
        kind: 'ink',
        title: '积分',
        question,
        points,
        answer: 'hidden',
        text: 'hidden',
      }),
    });
  assert.deepEqual(ink('  计算积分  ', 6), {
    category: '手写答题',
    title: '积分',
    content: '计算积分',
    paper: true,
    points: 6,
  });
  for (const points of [0, 1.5, 101, '6']) assert.equal(ink('计算积分', points).points, undefined);
  for (const question of [null, '', '   ', 'x'.repeat(2001)]) assert.equal(ink(question, 6), null);
});

test('Word answers preserve formulas and cell boundaries without deleted text or formatting metadata', async () => {
  const { wordAnswerBody } = await jiti.import(
    '../../apps/native/src/components/chat-rich/word-answer.ts',
  );
  const node = (localName, ...children) => ({ localName, children });
  const t = (textContent) => ({ localName: 't', textContent });
  const fraction = node('oMath', node('f', node('num', t('1')), node('den', t('2'))));
  const body = node(
    'body',
    node('p', node('pPr', t('metadata')), node('r', t('答案为 ')), fraction, node('del', t('old'))),
    node('tbl', node('tr', node('tc', node('p', t('a'))), node('tc', node('p', t('b'))))),
  );
  assert.deepEqual(wordAnswerBody(body), { text: '答案为 $\\frac{1}{2}$\na | b', ids: [] });
  assert.throws(() => wordAnswerBody(node('p', node('oMath', node('unknown')))), /公式/);
  assert.throws(() => wordAnswerBody(node('p', t('字'.repeat(3601)))), /3600/);
});

test('Word grading skips the embedded question but preserves legacy answers and other content controls', async () => {
  const { wordAnswerBody } = await jiti.import(
    '../../apps/native/src/components/chat-rich/word-answer.ts',
  );
  const text = (textContent) => ({ localName: 't', textContent });
  const control = (tag, ...children) => ({
    localName: 'sdt',
    children,
    getElementsByTagNameNS: (_, name) => (name === 'tag' ? [{ getAttributeNS: () => tag }] : []),
  });
  const question = control(
    'syntara.practice.question',
    text('题干'),
    { localName: 'drawing' },
    { localName: 'oMath' },
  );
  const read = (...children) => wordAnswerBody({ localName: 'body', children });
  assert.deepEqual(read(question), { text: '', ids: [] });
  const answer = control('student', text('学生解答'));
  assert.deepEqual(read(question, answer), { text: '学生解答', ids: [] });
  assert.deepEqual(read(question, answer), read(answer));
});

test('stopping a chat suppresses late text and later workspace rounds', async () => {
  const { streamNativeChat } = isolated('apps/native/src/ai/chat.ts', {
    '../data/platform-api-client': {},
  });
  for (const phase of ['stream', 'reading']) {
    const controller = new AbortController();
    const events = [];
    const reply = streamNativeChat(
      { requestId: 'first', context: { workspace: { readsLeft: 2 } } },
      {
        signal: controller.signal,
        readWorkspace: async () => {
          events.push('read');
          controller.abort();
          return { results: [{ text: 'sample' }], images: [] };
        },
      },
      (text) => events.push(text),
      async (input, emit, signal) => {
        assert.equal(signal, controller.signal);
        events.push('request');
        if (phase === 'stream') controller.abort();
        emit({ event: 'text_delta', data: { delta: 'text' } });
        return {
          finalEvent: {
            assistantMessage: {
              metadata: {
                workspaceReads: [{ folder: '讲义', query: 'example' }],
              },
            },
          },
        };
      },
    );
    await assert.rejects(reply, { name: 'AbortError' });
    assert.deepEqual(events, phase === 'stream' ? ['request'] : ['request', 'text', 'read']);
  }
});
