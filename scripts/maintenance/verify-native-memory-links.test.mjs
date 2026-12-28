import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import {
  practiceMemories,
  relatedMemories,
  exampleMemories,
} from '../../apps/native/src/lib/memory-links.ts';
const jiti = createJiti(import.meta.url);
const { recallMemories } = await jiti.import('../../apps/native/src/ai/context.ts');
const { createNativeChatTools } = await jiti.import('../../features/native-ai/server/tools.ts');
const memory = {
  ...exampleMemories('A')[0],
  id: 'm',
  source: 'ai-proposal-confirmed',
  conversationId: 'chat',
  notebookId: 'note',
  sourceReferences: ['concept:ＳＯＲＴ  keys', 'section:s', 'problem:q'],
};
const problem = { id: 'q', courseId: 'A', title: 'Sort', tags: ['sort keys'] };
const row = { problemId: 'q', lastAttemptAt: 20, status: 'failed', hasIncorrectAttempt: true };
const practice = (patch = {}, reset = {}, hidden = {}) =>
  practiceMemories('A', [problem], [{ ...row, ...patch }], reset, hidden);

test('separate graded errors, corrections, help, resets and dismissed records', () => {
  assert.equal(practice()[0].kind, 'mistake');
  const correction = practice({ status: 'passed' })[0];
  assert.equal(correction.id, practice()[0].id);
  assert.equal(correction.kind, 'reflection');
  assert.equal(practice({ status: 'passed', hasIncorrectAttempt: false }).length, 0);
  assert.equal(practice({ status: 'pending' }).length, 0);
  assert.equal(practice({}, { q: 20 }).length, 0);
  assert.equal(practice({}, {}, { q: 20 }).length, 0);
  assert.equal(practice({ lastAttemptAt: 21 }, {}, { q: 20 }).length, 1);
  assert.equal(practiceMemories('B', [problem], [row], {}, {}).length, 0);
});

test('connections are evidence-based, symmetric and isolated by course, status and demo mode', () => {
  const other = { ...memory, id: 'other', sourceReferences: [], notebookId: null };
  const pool = [
    ...practice(),
    other,
    memory,
    { ...other, id: 'archived', status: 'archived' },
    { ...other, id: 'foreign', courseId: 'B' },
    { ...other, id: 'none', conversationId: null },
    { ...other, id: 'demo', source: 'local-demo' },
  ];
  const links = relatedMemories(memory, pool);
  assert.deepEqual(
    links.map((l) => l.memory.id),
    ['practice:q', 'other'],
  );
  assert.deepEqual(links[0].reasons, ['同一道题', '知识点 · sort keys']);
  assert.deepEqual(links[1].reasons, ['同一段对话']);
  assert.deepEqual(relatedMemories(pool[0], [memory])[0].reasons, links[0].reasons);
  assert.equal(relatedMemories(memory, pool.slice(2)).length, 0);
  assert.deepEqual(
    relatedMemories(memory, [
      { ...other, conversationId: null, notebookId: 'note', sourceReferences: ['section:s'] },
    ])[0].reasons,
    ['同一节笔记', '同一本笔记'],
  );
});
test('focused question, shared concept and active conversation outrank unrelated recency', () => {
  const base = {
    ...memory,
    notebookId: null,
    conversationId: null,
    sourceReferences: [],
    updatedAt: 100,
  };
  const rows = [
    base,
    { ...base, id: 'chat', conversationId: 'thread', updatedAt: 10 },
    { ...base, id: 'tag', sourceReferences: ['concept:SORT keys'], updatedAt: 4 },
    { ...base, id: 'direct', sourceReferences: ['problem:q'], updatedAt: 1 },
  ];
  assert.deepEqual(
    recallMemories(rows, [], [], { problem, conversationId: 'thread' }).map((r) => r.id),
    ['direct', 'tag', 'chat', 'm'],
  );
});
test('confirmed chat proposal only links known problem IDs, with no duplicate references', async () => {
  const proposals = { actions: [] };
  const tools = createNativeChatTools(
    {
      course: { id: 'A' },
      surface: 'desktop',
      messages: [{ role: 'user', text: '请记住这道题关于下标的错因' }],
      context: {
        workspace: { access: 'confirm', results: [] },
        memories: [],
        notes: [],
        calendar: [],
        problems: [problem],
      },
    },
    proposals,
  );
  await tools.remember.execute({
    title: '下标',
    text: '记录下标',
    kind: 'reflection',
    problemIds: ['q', 'other', 'q'],
    noteIds: [],
    concepts: ['Sort Keys'],
  });
  assert.equal(proposals.actions[0].confirmation, 'required');
  assert.deepEqual(proposals.actions[0].payload.memory.sourceReferences, [
    'problem:q',
    'concept:sort keys',
  ]);
});

test('follow a confirmed update across chats without merging away the original', () => {
  const first = { ...memory, conversationId: 'first', sourceReferences: [], notebookId: null };
  const next = { ...first, id: 'next', conversationId: 'second', sourceReferences: ['memory:m'] };
  const other = { ...first, id: 'other', conversationId: 'third', updatedAt: 500 };
  assert.deepEqual(relatedMemories(first, [next])[0].reasons, ['同一学习记录的更新']);
  assert.equal(relatedMemories(next, [{ ...first, status: 'archived' }]).length, 0);
  assert.deepEqual(
    recallMemories([other, next, first], [], [], { memoryId: 'm' }).map((m) => m.id),
    ['m', 'next', 'other'],
  );
});
test('a common exam code or question number is not a topic', () => {
  const a = {
    ...memory,
    conversationId: null,
    notebookId: null,
    sourceReferences: ['concept:Q1', 'concept:midterm'],
  };
  assert.deepEqual(relatedMemories(a, [{ ...a, id: 'b' }]), []);
});
