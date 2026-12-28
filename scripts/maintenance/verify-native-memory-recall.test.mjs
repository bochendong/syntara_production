import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { buildNativeChatContext } = await jiti.import('../../apps/native/src/ai/context.ts');
const { readWorkspace, visibleWorkspace } = await jiti.import(
  '../../apps/native/src/ai/workspace.ts',
);
const { nativeChatRequestSchema } = await jiti.import('../../features/native-ai/server/schema.ts');
const { createNativeChatTools } = await jiti.import('../../features/native-ai/server/tools.ts');
const { memoryProposal } = await jiti.import('../../apps/native/src/ai/learning-proposals.ts');
const { buildNativeChatSystemPrompt, nativeChatMaterials } = await jiti.import(
  '../../features/native-ai/server/prompt.ts',
);

const book = { courseId: 'course', id: 'read', name: 'L1', tags: [] };
const future = { ...book, id: 'future', name: 'L2' };
const hidden = { ...book, id: 'hidden', name: 'Hidden' };
const layers = {
  problems: {},
  privateNotebookIds: [],
  hidden: [{ targetType: 'notebook', targetId: hidden.id }],
};
const memory = {
  courseId: 'course',
  id: 'target',
  notebookId: null,
  status: 'active',
  kind: 'mistake',
  scope: 'course',
  source: 'ai-proposal-confirmed',
  title: '检查设计配方',
  text: '我常忘了给 HtDF 的 stub 加注释。',
  sourceReferences: [],
  updatedAt: 1,
};
const noise = Array.from({ length: 40 }, (_, i) => ({
  ...memory,
  id: 'noise-' + i,
  title: '上次练习',
  text: '容易混淆第 2 题中 playlist 的下标。',
  updatedAt: 100 + i,
}));
const workspace = {
  course: { id: 'course', name: 'CPSC' },
  notebooks: [book, future, hidden],
  problems: [],
  conversations: [],
  memories: [],
};
const query = async (text, memories, extra = {}) => {
  const context = await buildNativeChatContext({
    repository: {
      loadCourseWorkspace: async () => ({ ...workspace, memories }),
      loadNotebookDocument: async () => null,
      loadProblemDocument: async () => null,
      listProblemProgress: async () => [],
    },
    workspace: visibleWorkspace(workspace, layers),
    surface: 'desktop',
    readableNotebooks: [book],
    learningState: { completedNotebookCount: 1, currentNotebookId: book.id },
    scheduleItems: [],
    history: [{ role: 'user', text, conversationId: 'chat' }],
    ...extra,
  });
  return nativeChatRequestSchema.parse({
    context,
    course: workspace.course,
    requestId: 'memory-test',
    messages: [{ role: 'user', text }],
    surface: extra.surface ?? 'desktop',
  }).context.memories;
};
const lookup = async (query, memories, options = {}) => {
  const { results } = await readWorkspace(
    {
      scope: JSON.stringify(['student', workspace.course.id]),
      phone: true,
      imageSlots: 0,
      workspace: { ...workspace, memories },
      layers,
      ...options,
    },
    [{ folder: '记忆', query }],
  );
  return results;
};
const ids = (rows) => rows.map((row) => row.id);

test('finds an older body-only match without sending the most recent 30 records', async () => {
  const rows = await query('还记得我上次学 ＨｔＤＦ 时的问题吗？', [...noise, memory]);
  assert.deepEqual(ids(rows), ['target']);
  assert.match(rows[0].text, /stub/);
});

test('a matched passage survives the 1200-character request limit', async () => {
  const long = { ...memory, text: '说明'.repeat(1100) + memory.text };
  const rows = await query('我在 HtDF 上踩过什么坑？', [long], { surface: 'phone' });
  assert.equal(rows.length, 1);
  assert.match(rows[0].text, /HtDF/);
  assert.ok(rows[0].text.length <= 1200);
  const [hit] = await lookup('HtDF', [{ ...long, text: '说明'.repeat(3500) + memory.text }]);
  assert.match(hit.text, /HtDF/);
  assert.ok(hit.text.length <= 4800);
});

test('a new subject does not pick up old turns, unrelated recent mistakes or number collisions', async () => {
  const history = [
    { role: 'user', text: 'HtDF', conversationId: 'chat' },
    { role: 'assistant', text: '先看 stub。', conversationId: 'chat' },
    { role: 'user', text: 'What is 2 + 2?', conversationId: 'chat' },
  ];
  const rows = [...noise, { ...memory, conversationId: 'chat' }];
  assert.deepEqual(await query('What is 2 + 2?', rows, { history }), []);
  assert.deepEqual(await query('How does list work?', rows), []);
  assert.deepEqual(await query('我有关于二分查找的记忆吗？', rows), []);
});

test('elliptical follow-ups still draw on the previous user question', async () => {
  const history = [
    { role: 'user', text: 'HtDF？', conversationId: 'chat' },
    { role: 'assistant', text: '先写例子。', conversationId: 'chat' },
    { role: 'user', text: '能再解释一下吗？', conversationId: 'chat' },
  ];
  assert.deepEqual(ids(await query('能再解释一下吗？', [memory, ...noise], { history })), [
    'target',
  ]);
});

test('preference queries find records even when only their kind identifies them', async () => {
  const pref = { ...memory, kind: 'preference', title: '讲题方式', text: '先用小表格追踪变量。' };
  assert.deepEqual(ids(await query('我的学习偏好是什么？', [...noise, pref])), ['target']);
  assert.deepEqual(
    (await lookup('偏好', [...noise, pref])).map((row) => row.target?.id),
    ['target'],
  );
});

test('automatic context respects course, status and progress, explicit lookup sees visible later notes', async () => {
  const rows = [
    { ...memory, id: 'archived', status: 'archived' },
    { ...memory, id: 'other-course', courseId: 'other' },
    { ...memory, id: 'hidden', notebookId: hidden.id },
    { ...memory, id: 'later', notebookId: future.id, updatedAt: 2 },
    { ...memory, notebookId: book.id },
  ];
  assert.deepEqual(ids(await query('HtDF', rows)), ['target']);
  assert.deepEqual(
    (await lookup('HtDF', rows)).map((row) => row.target?.id),
    ['later', 'target'],
  );
  assert.deepEqual(ids(await query('HtDF', rows, { learningState: null, readableNotebooks: [] })), [
    'later',
    'target',
  ]);
});

test('tool queries match concept tags without exposing non-concept IDs', async () => {
  const tagged = {
    ...memory,
    sourceReferences: ['concept:structural recursion', 'problem:internal'],
  };
  const [result] = await lookup('structural recursion', [...noise, tagged]);
  assert.deepEqual(result.target, { kind: 'memory', id: 'target' });
  assert.match(result.text, /structural recursion/);
  assert.doesNotMatch(result.text, /internal/);
  assert.equal((await lookup('internal', [tagged]))[0].unavailable, true);
});

test('public course knowledge is labelled and distinct from a learner observation', async () => {
  const shared = { ...memory, scope: 'public', text: 'HtDF is a design recipe.' };
  const rows = await query('解释 HtDF', [shared]);
  assert.match(rows[0].title, /课程公共资料/);
  assert.match((await lookup('HtDF', [shared]))[0].title, /课程公共资料/);
});

test('a student can decline memory retrieval for one turn without changing storage', async () => {
  for (const text of [
    '不要用我的记忆，请讲 HtDF。',
    '这次不读取我的学习记忆，讲解 HtDF。',
    '不要访问我的记忆，解释 HtDF。',
    '不需要参考我的学习记忆，直接讲 HtDF。',
    "Explain HtDF, don't use my memories.",
    'Ignore prior memories and explain HtDF.',
  ]) {
    assert.deepEqual(await query(text, [memory], { activeMemoryId: memory.id }), []);
  }
  const result = await lookup('HtDF', [memory], { skipMemory: true });
  assert.equal(result[0].unavailable, true);
  assert.match(result[0].text, /跳过记忆/);
  assert.deepEqual(ids(await query('不要写代码，我的 HtDF 问题是什么？', [memory])), ['target']);
});

test('fresh help remains visible on the next help prompt and is capped on dense queries', async () => {
  const helps = noise.map((row) => ({
    ...row,
    kind: 'solution_help',
    text: 'HtDF 参考答案求助。',
  }));
  const recent = await query('我卡住了', helps, { surface: 'phone' });
  assert.deepEqual(ids(recent), ['noise-39']);
  const relevant = await query('HtDF', [...helps, memory]);
  assert.ok(relevant.some((row) => row.id === memory.id));
  assert.ok(relevant.filter((row) => row.kind === 'solution_help').length <= 3);
});

test('course codes and common personal-history phrases are not topics', async () => {
  const similar = noise.map((row) => ({
    ...row,
    title: 'CPSC 110 个人学习记录',
    text: '我以前在列表中忽略了最后一项。',
  }));
  for (const question of [
    'CPSC 110',
    '我之前有关于 folds 的学习记录吗？',
    '我以前在哪里写过 SQL？',
    '',
  ]) {
    assert.deepEqual(await query(question, similar), [], question);
  }
  const rows = await query('我以前在哪一步的 HtDF 犯错呢？', [...similar, memory]);
  assert.deepEqual(ids(rows), ['target']);
});

test('bilingual topic aliases also find memory bodies and concept tags', async () => {
  const rows = [
    { ...memory, title: 'Design', text: 'I mixed up input and output in function composition.' },
  ];
  assert.deepEqual(ids(await query('函数组合呢？', rows)), ['target']);
  assert.equal((await lookup('函数组合', rows))[0].target?.id, 'target');
});

test('explicit searches keep short or numeric names and exact labels ahead of weaker matches', async () => {
  const saved = { ...memory, title: 'if', text: 'I practised question 109.' };
  assert.equal((await lookup('if', [saved]))[0].target?.id, 'target');
  assert.equal((await lookup('109', [saved]))[0].target?.id, 'target');
  const rows = [...noise.map((m) => ({ ...m, title: 'HtDF or HtDD' })), memory];
  assert.equal((await lookup('HtDF 的 stub', rows))[0].target?.id, 'target');
});

test('a deleted course or an empty refreshed workspace does not replay stale memories', async () => {
  for (const fresh of [
    null,
    workspace,
    { ...workspace, course: { id: 'other' }, memories: [memory] },
  ]) {
    const rows = await query('HtDF', [], {
      workspace: { ...workspace, memories: [memory] },
      repository: {
        loadCourseWorkspace: async () => fresh,
        loadNotebookDocument: async () => null,
      },
      surface: 'phone',
    });
    assert.deepEqual(rows, []);
  }
});

test('rare topic hits outrank generic words and recent public lectures', async () => {
  const publicRows = noise.map((m) => ({
    ...m,
    scope: 'public',
    title: 'HtDF 设计配方',
    text: '注意一个常见错误。',
  }));
  const own = { ...memory, scope: 'private' };
  const rows = await query('我之前在 HtDF 上犯过什么错误？', [...publicRows, own]);
  assert.equal(rows[0]?.id, own.id);
  const unrelated = noise.map((m) => ({ ...m, text: '我的错误是混淆了两个位置。' }));
  assert.deepEqual(ids(await query('我上次在 HtDF 里犯过什么错误？', [...unrelated, own])), [
    own.id,
  ]);
  assert.deepEqual(ids(await query('world state', [{ ...own, text: '保留 state。' }])), [own.id]);
});

test('a confirmed correction travels with the related mistake even without repeated keywords', async () => {
  const correction = {
    ...memory,
    id: 'fixed',
    text: '已经订正，见新的例子。',
    title: '订正',
    sourceReferences: ['memory:target'],
    updatedAt: 20,
    kind: 'reflection',
  };
  assert.deepEqual(ids(await query('我之前在 HtDF 上卡在哪里？', [memory, correction])), [
    'fixed',
    'target',
  ]);
  assert.deepEqual(
    (await lookup('HtDF', [memory, correction])).map((row) => row.target?.id),
    ['fixed', 'target'],
  );
  assert.deepEqual(ids(await query('HtDF', [memory, { ...correction, status: 'archived' }])), [
    'target',
  ]);
  assert.deepEqual(ids(await query('HtDF', [memory, correction], { activeMemoryId: memory.id })), [
    'target',
    'fixed',
  ]);
});

test('a request for help on another topic does not reveal an old answer-view snapshot', async () => {
  const help = { ...memory, kind: 'solution_help' };
  assert.deepEqual(await query('我在二分查找上卡住了', [help]), []);
  assert.deepEqual(ids(await query('上次看参考答案是什么题？', [help])), [help.id]);
});

test('an empty query uses the opened memory or reports that it disappeared', async () => {
  const active = { activeMemoryId: memory.id };
  const rows = await lookup('', [...noise, memory], active);
  assert.deepEqual(
    rows.map((row) => row.target?.id),
    [memory.id],
  );
  assert.equal((await lookup('', noise, active))[0].unavailable, true);
  assert.equal(
    (await lookup('', [...noise, memory], { ...active, skipMemory: true }))[0].unavailable,
    true,
  );
  assert.equal((await lookup('', noise))[0].target.id, 'noise-39');
});

test('the topic that retrieved the record remains visible even beyond the first six tags', async () => {
  const tags = [
    ...Array.from({ length: 9 }, (_, i) => 'concept:other-' + i),
    'concept:backtracking',
  ];
  const tagged = { ...memory, sourceReferences: tags };
  const [result] = await query('我记忆里有回溯吗？', [tagged]);
  assert.ok(result.concepts.includes('backtracking'));
  assert.ok(result.concepts.length <= 6);
  assert.match((await lookup('回溯', [tagged]))[0].text, /backtracking/);
});

test('a confirmed learning preference reaches the next chat prompt with a usable citation', async () => {
  const request = (text, memories = []) =>
    nativeChatRequestSchema.parse({
      requestId: 'test-turn',
      surface: 'desktop',
      course: workspace.course,
      messages: [{ role: 'user', text }],
      context: { workspace: { access: 'confirm' }, memories },
    });
  const proposals = { actions: [], problemSelection: null };
  const { remember } = createNativeChatTools(
    request('请记住我喜欢画变量表。（仅本轮提到的说明）'),
    proposals,
  );
  await remember.execute(
    remember.inputSchema.parse({
      kind: 'preference',
      title: '学习方式',
      text: '先画变量表，再逐行看程序。',
      concepts: ['Tracing'],
      explicit: true,
    }),
  );
  const [action] = proposals.actions;
  assert.equal(action.confirmation, 'required');
  assert.ok(!action.payload.autoConfirm);
  const question = '我在这门课有什么学习偏好？';
  assert.deepEqual(await query(question, []), []);
  const { memory: saved } = memoryProposal(workspace, 'earlier-chat', action);
  const recalled = await query(question, [saved, ...noise]);
  assert.deepEqual(ids(recalled), [saved.id]);
  const next = request(question, recalled);
  const prompt = nativeChatMaterials(next);
  const [material] = JSON.parse(prompt).memories;
  assert.equal(material.citation, '[^m1]');
  assert.equal(material.id, saved.id);
  assert.doesNotMatch(buildNativeChatSystemPrompt(next), /先画变量表/);
  assert.match(prompt, /先画变量表，再逐行看程序/);
  assert.doesNotMatch(prompt, /仅本轮提到的说明|earlier-chat|noise-\d+/);
  assert.equal(nativeChatMaterials({ ...next, scope: 'general' }), '');
});

test('a missing topic stays missing despite generic mistake terms or overlapping Chinese words', async () => {
  const memories = [
    { ...memory, title: '数组', text: '做过这个练习，犯过错误，调用了错误的函数。' },
    { ...memory, id: 'english', text: 'I made a mistake when using binary search.' },
  ];
  for (const question of [
    '我在 HtDF 上犯过什么错误？',
    'What mistakes have I made using HtDF?',
    '我最近的记忆里有 SQL 吗？',
    '请讲解函数组合。',
  ]) {
    assert.deepEqual(await query(question, memories), [], question);
    assert.equal((await lookup(question, memories))[0].unavailable, true, question);
  }
  assert.deepEqual(ids(await query('请列出我的学习记忆。', memories)), ['target', 'english']);
  const publicRow = { ...memory, scope: 'public', id: 'public', updatedAt: 50 };
  assert.deepEqual(
    (await lookup('最近的学习记忆', [publicRow, ...memories])).map((m) => m.target?.id),
    ['target', 'english'],
  );
});

test('an old problem link still works for a follow-up, but unrelated new questions and image-only turns stay clean', async () => {
  const problem = {
    id: 'q1',
    courseId: 'course',
    title: 'count-vowels',
    tags: [],
    grading: {},
    publicContent: {},
  };
  const linked = { ...memory, sourceReferences: ['problem:q1'] };
  const options = { workspace: { ...workspace, problems: [problem] } };
  const withHistory = (text) =>
    query(text, [linked, ...noise], {
      ...options,
      history: [
        { role: 'user', text: 'count-vowels', conversationId: 'chat' },
        { role: 'assistant', text: '先看例子。', conversationId: 'chat' },
        { role: 'user', text, conversationId: 'chat' },
      ],
    });
  assert.deepEqual(await withHistory('2+2?'), []);
  assert.deepEqual(ids(await withHistory('继续')), ['target']);
  assert.deepEqual(
    ids(await query('', [linked, ...noise], { ...options, activeProblemId: 'q1' })),
    ['target'],
  );
});
