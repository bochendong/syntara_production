import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);
const jiti = createJiti(import.meta.url, { alias: { '@': fileURLToPath(root) } });
const { buildHandoutTopicIndex, markdownHandoutTopics, currentHandoutIndex } = jiti(
  '../../lib/handout-topics.ts',
);
const { buildNativeChatContext } = jiti('../../apps/native/src/ai/context.ts');
const { setBrowserAccount } = jiti('../../apps/native/src/data/browser-runtime.ts');
const { syncedHandoutTopics, updateHandoutCatalog } = jiti(
  '../../apps/native/src/data/handout-catalog.ts',
);

// Keep the real import, catalog, sync, archive, and course-send functions.
// Replace only their DB/transport, auth, and unrelated application dependencies.
function load(file, mocks) {
  const path = new URL(file, root);
  const program = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = {};
  Function(
    'exports',
    'require',
    program,
  )(mod, (id) => mocks[id] ?? jiti(id.startsWith('.') ? fileURLToPath(new URL(id, path)) : id));
  return mod;
}

const courseId = 'course';
const ownerId = 'teacher';
const viewer = 'learner';
const scope = JSON.stringify([viewer, courseId]);
const question = '什么时候应该用函数组合？';
const markdown = [
  '# Module 6',
  '## 2. Composition: design rule',
  'Function composition passes the first output to the next function.',
  '### 3. Knowledge domain shift',
  'A knowledge domain shift needs additional expertise.',
].join('\n');
const input = {
  courseId,
  kind: 'notes',
  clientId: 'shared',
  name: 'Module 6',
  text: markdown,
  scope: 'shared',
};
const empty = async () => [];
const deps = {
  '@/lib/server/repositories/notebook-repository': {
    refreshCourseSummaryFields: async () => {},
    listReadableNotebookLibraryItems: async (db) => db.readable,
  },
  '@/lib/server/repositories/course-enrollment-repository': {
    canReadCourseNotebook: async (db, user, course, id) =>
      user === viewer && course === courseId && db.readable.some((b) => b.id === id),
    findCourseAccessRole: async () => 'enrolled',
  },
  '@/lib/server/study-memory-store': {
    listStudyMemoriesForViewer: empty,
    resolveReadableStudyMemoryTarget: async (db) =>
      db.authorized ? { targetOwnerId: ownerId } : null,
  },
  '@/lib/server/course-problem-import-grant': { resolveCourseProblemImportGrant: () => null },
  '@/lib/server/course-problem-import-admin': { resolveCourseProblemImportAdmin: async () => null },
  '@/lib/server/prisma-json': { toPrismaJson: (x) => x },
  '@/lib/server/notebook-problems/service': {},
  '@/lib/problem-bank/schema': {},
  '@/lib/server/memory-fact-store': {},
  './course-content-drafts': {},
};
const { uploadNativeMaterial } = load('lib/server/native-materials.ts', deps);
const { buildNativeCourseData, buildNativeNotebookArchive } = load(
  'lib/server/native-course-sync.ts',
  deps,
);

function database() {
  const now = new Date();
  const rows = new Map(),
    reads = [];
  const db = {
    rows,
    reads,
    readable: [],
    authorized: true,
    $transaction: (fn) => fn(db),
    course: { findUnique: async () => ({ ownerId, language: 'en' }), update: async () => {} },
    notebook: {
      create: async ({ data }) =>
        rows.set(data.id, {
          createdAt: now,
          updatedAt: now,
          removedAt: null,
          contentVersion: 1,
          markdownSections: [],
          ...data,
        }),
      findUnique: async ({ where }) => rows.get(where.id),
      findMany: async ({ where, select }) => {
        assert.deepEqual(where, { id: { in: db.readable.map((n) => n.id) } });
        assert.deepEqual(select.markdownSections, {
          where: {
            courseId,
            order: { gte: 0, lt: 24 },
            notebook: { courseId, ownerId, notebookKind: 'markdown', removedAt: null },
          },
          select: { title: true },
          orderBy: { order: 'asc' },
        });
        return where.id.in.map((id) => {
          const row = rows.get(id);
          return {
            ...row,
            markdownSections: row.markdownSections.map((s) => ({ title: s.title })),
          };
        });
      },
    },
    markdownNotebookSection: {
      create: async ({ data }) =>
        rows
          .get(data.notebookId)
          .markdownSections.push({ id: 's', ...data, createdAt: now, updatedAt: now }),
      findMany: async ({ where }) => {
        reads.push(where.notebookId);
        return rows.get(where.notebookId).markdownSections;
      },
    },
    memoryFact: { findFirst: async () => null },
    learningCalendarEvent: { findMany: empty },
    backgroundJob: { findMany: empty },
    notebookPage: { findMany: empty },
    scene: { findMany: empty },
  };
  return db;
}

async function imported() {
  const db = database();
  const preview = await uploadNativeMaterial(db, ownerId, { ...input, mode: 'preview' });
  assert.equal(preview.status, 'preview');
  assert.equal(db.rows.size, 0);
  const commit = { ...input, mode: 'commit', expectedHash: preview.payloadHash };
  const receipt = await uploadNativeMaterial(db, ownerId, commit);
  assert.equal(receipt.status, 'saved');
  assert.equal(receipt.replayed, false);
  db.readable = [db.rows.get('shared')];
  return { db, commit, row: db.readable[0] };
}

test('only the accepted shared import indexes exact, recognized, non-code headings', async () => {
  const code = '\x60\x60\x60';
  assert.deepEqual(
    markdownHandoutTopics(
      [
        '# Composition',
        'Use a helper function.',
        '## Composition in art',
        '##### Composition',
        code + 'js',
        '## Composition',
        code,
        '~~~',
        '### Graph search',
        '~~~',
        '## 2) 函数组合：例子',
        '#### 空白讲义',
        '## NamedTuple',
        '## NamedTuple',
      ].join('\n'),
    ),
    ['function composition', 'namedtuple'],
  );
  const { db, commit, row } = await imported();
  const saved = JSON.stringify(row);
  assert.equal((await uploadNativeMaterial(db, viewer, commit)).status, 'forbidden');
  assert.equal(
    (await uploadNativeMaterial(db, ownerId, { ...commit, text: 'changed' })).status,
    'conflict',
  );
  assert.equal((await uploadNativeMaterial(db, ownerId, commit)).replayed, true);
  assert.equal(JSON.stringify(row), saved);
  const personal = await uploadNativeMaterial(db, viewer, {
    ...input,
    clientId: 'personal',
    scope: undefined,
  });
  assert.equal(personal.status, 'saved');
  assert.equal(db.rows.get('personal').coverSlideJson, undefined);
  assert.deepEqual(row.coverSlideJson.handoutTopicIndex.topics, [
    'function composition',
    'knowledge domain shift',
  ]);
});

test('only authorized course-owned titles and current stored hints reach the bounded sync projection', async () => {
  const { db, row } = await imported();
  const catalog = async () => (await buildNativeCourseData(db, viewer, courseId)).notebooks[0];
  const note = await catalog();
  assert.deepEqual(note.tags, ['reviewed-course-import']);
  assert.equal(note.description, '');
  assert.equal(currentHandoutIndex(note.topicIndex, note), true);
  assert.doesNotMatch(
    JSON.stringify(note),
    /expertise|design rule|payloadHash|actor|markdownSections/,
  );
  for (const stale of [
    { ownerId: viewer },
    { courseId: 'elsewhere' },
    { removedAt: new Date() },
    { notebookKind: 'image' },
    { updatedAt: new Date(+row.updatedAt + 1) },
    { contentVersion: 2 },
  ]) {
    db.rows.set(row.id, { ...row, ...stale });
    assert.equal((await catalog()).topicIndex, undefined);
  }
  db.rows.set(row.id, row);
  row.contentVersion++;
  assert.equal((await catalog()).topicIndex, undefined);
  row.coverSlideJson = null;
  assert.equal((await catalog()).topicIndex, undefined);
  row.markdownSections[0].title = '4. Knowledge domain shift: unlisted title text';
  const legacy = await catalog();
  assert.deepEqual(legacy.topicIndex.topics, ['knowledge domain shift']);
  assert.doesNotMatch(JSON.stringify(legacy), /unlisted title text/);
  db.authorized = false;
  assert.equal(await buildNativeCourseData(db, viewer, courseId), null);
  assert.deepEqual(db.reads, []);
});

function client(db) {
  setBrowserAccount(viewer);
  const workspace = {
    course: { id: courseId, name: 'Computing', description: '', language: 'en' },
    notebooks: [],
    problems: [],
    memories: [],
    conversations: [],
  };
  const localReads = [];
  const repository = {
    loadCourseWorkspace: async () => workspace,
    loadNotebookDocument: async (id) => {
      localReads.push(id);
      return null;
    },
    listProblemProgress: empty,
    importArchive: async ({ notebooks }) => {
      workspace.notebooks = notebooks;
    },
  };
  const platform = {
    getNativeCourseData: async (id) =>
      JSON.parse(JSON.stringify(await buildNativeCourseData(db, viewer, id))),
    getNativeNotebook: async (id) => buildNativeNotebookArchive(db, viewer, id),
    syncNativeMemories: async () => ({ memories: [] }),
  };
  const chat = { isPlatformCourse: async () => true };
  const { syncCourseData } = load('apps/native/src/data/course-sync.ts', {
    './platform-api-client': platform,
    './chat-sync': chat,
    './calendar-sync': { syncCourseCalendar: async () => false },
    './progress-sync': { flushLearningProgress: async () => {} },
    './problem-sync': {},
    './mini-lecture-persistence': {},
    '../lib/memory-freshness': { readReviewedMap: () => ({}), mergeReviewedMap: () => {} },
  });
  const layers = { hidden: [], privateNotebookIds: [], problems: {} };
  const { requestCourseReply } = load(
    'apps/native/src/components/course-workspace/request-course-reply.ts',
    {
      '../../lib/course-layers': { readCourseLayers: () => layers },
      '../../data/problem-bank-round': { bankResetTimes: () => ({}) },
      '../../data/chat-sync': chat,
      '../../data/platform-api-client': platform,
      '../../data/problem-sync': {},
      '../../data/workspace-files': {},
      '../problem-bank/ProblemAgentCoach': {},
      '../../ai/workspace-organize': {},
      '../../ai/workspace-edit': {},
      '../../ai/chat': {
        detectChatSurface: () => 'phone',
        streamNativeChat: async (payload) => payload,
      },
    },
  );
  const sync = () => syncCourseData(repository, courseId, { skipProblems: true });
  const ask = (text = question) => {
    const messages = [{ role: 'user', text, conversationId: 'thread' }];
    return requestCourseReply({
      context: {
        workspace,
        wordScope: scope,
        activeScope: { current: scope },
        dirty: new Set(),
        courseLearningState: null,
        scheduleItems: [],
        phoneLayout: true,
        agentAccess: 'confirm',
      },
      repository,
      conversationId: 'thread',
      history: messages,
      compact: { messages },
      problem: null,
      requestImages: [],
      requestFiles: [],
      onText: () => {},
      setThinkingRecall: () => {},
    });
  };
  return { sync, ask, workspace, layers, repository, localReads };
}

test('shared import through sync and the real course send gets one versioned passage and no index in chat', async () => {
  const { db } = await imported();
  const { sync, ask, workspace, layers, localReads } = client(db);
  await sync();
  assert.deepEqual(db.reads, []);
  assert.deepEqual(workspace.notebooks[0].tags, ['reviewed-course-import']);
  assert.equal(workspace.notebooks[0].topicIndex, undefined);
  layers.hidden = [{ targetType: 'notebook', targetId: 'shared' }];
  assert.deepEqual((await ask()).context.notes, []);
  layers.hidden = [];
  layers.privateNotebookIds = ['shared'];
  assert.deepEqual((await ask()).context.notes, []);
  layers.privateNotebookIds = [];
  setBrowserAccount('other');
  assert.deepEqual((await ask()).context.notes, []);
  setBrowserAccount(viewer);
  for (const text of [
    '不要查工作空间，讲解函数组合',
    '不用看讲义，解释知识领域转换',
    'What is composition in a painting?',
    '如何组合两个数组？',
    '讲解我的笔记《函数组合》',
    '只查题库中涉及函数组合的题',
    '请查第三讲的函数组合',
    'What is a helper function?',
    '请讲工作表里的函数组合',
    'Which assignment used function composition?',
  ]) {
    assert.deepEqual((await ask(text)).context.notes, [], text);
  }
  assert.deepEqual(db.reads, []);
  localReads.length = 0;
  for (const text of [
    question,
    '不要查我个人笔记，请用讲义解释函数组合。',
    'Check the lecture notes for function composition.',
    'What is a knowledge domain shift?',
    '讲义中的知识领域转换是什么意思？',
  ]) {
    const sent = await ask(text);
    assert.equal(sent.context.notes[0].folder, '讲义');
    assert.equal(sent.context.notes[0].notebookId, 'shared');
    assert.match(sent.context.notes[0].content, /first output/);
    assert.doesNotMatch(JSON.stringify(sent), /topicIndex|handoutTopicIndex|payloadHash/);
  }
  assert.deepEqual(localReads, ['shared']);
  assert.deepEqual(db.reads, ['shared']);
});

test('an existing chapter title works without backfilling the notebook and cannot bypass access checks', async () => {
  const { db, row } = await imported();
  row.coverSlideJson = null;
  row.markdownSections[0].title = 'Composition';
  const before = JSON.stringify(row);
  const { sync, ask } = client(db);
  await sync();
  assert.equal(JSON.stringify(row), before);
  db.readable = [];
  assert.deepEqual((await ask()).context.notes, []);
  assert.deepEqual(db.reads, []);
  db.readable = [row];
  assert.match((await ask()).context.notes[0].content, /first output/);
  assert.deepEqual(db.reads, ['shared']);
});

test('a revised or removed catalog clears stale hints even without changing local tags', async () => {
  const { db, row } = await imported();
  const { sync, ask, repository } = client(db);
  await sync();
  assert.equal(syncedHandoutTopics(repository, courseId, scope).size, 1);
  assert.equal(syncedHandoutTopics(repository, 'other', scope), undefined);
  assert.equal(syncedHandoutTopics({}, courseId, scope), undefined);
  const stale = await buildNativeCourseData(db, viewer, courseId);
  row.contentVersion++;
  await sync();
  assert.equal(syncedHandoutTopics(repository, courseId, scope).size, 0);
  setBrowserAccount('other');
  updateHandoutCatalog(repository, courseId, scope, stale.notebooks);
  setBrowserAccount(viewer);
  assert.deepEqual((await ask()).context.notes, []);
  assert.deepEqual(db.reads, []);
  updateHandoutCatalog(repository, courseId, scope, stale.notebooks);
  updateHandoutCatalog(repository, courseId, scope, []);
  assert.equal(syncedHandoutTopics(repository, courseId, scope).size, 0);
});

test('ambiguous, stale and out-of-progress hints never acquire permission or replace body evidence', async () => {
  const note = {
    id: 'a',
    courseId,
    name: 'Unit 14',
    kind: 'markdown',
    tags: [],
    updatedAt: 7,
    contentVersion: 2,
  };
  const topics = markdownHandoutTopics(markdown);
  const index = buildHandoutTopicIndex(note, topics);
  const reads = [];
  const other = { ...note, id: 'b' };
  let archive = { ...note };
  let content = markdown;
  const localReads = [];
  const repository = {
    loadNotebookDocument: async (id) => {
      localReads.push(id);
      return null;
    },
  };
  const ask = async ({
    notebooks = [note],
    handoutTopics = new Map([[note.id, index]]),
    ...extra
  } = {}) =>
    (
      await buildNativeChatContext({
        workspace: {
          course: { id: courseId },
          notebooks,
          memories: [],
          problems: [],
          conversations: [],
        },
        surface: 'phone',
        scheduleItems: [],
        history: [{ role: 'user', text: question }],
        privateNotebookIds: [],
        readableNotebooks: [],
        learningState: null,
        repository,
        handoutTopics,
        syncedNotebook: async (id) => {
          reads.push(id);
          return {
            notebook: archive,
            notebookPages: [],
            markdownSections: [
              {
                courseId,
                notebookId: id,
                id: 'sec',
                title: 'Unit 14',
                order: 0,
                markdown: content,
              },
            ],
          };
        },
        ...extra,
      })
    ).notes;
  assert.deepEqual(await ask({ privateNotebookIds: undefined }), []);
  assert.deepEqual(await ask({ privateNotebookIds: [note.id] }), []);
  assert.deepEqual(
    await ask({
      notebooks: [other, note],
      readableNotebooks: [other],
      learningState: { completedNotebookCount: 1 },
    }),
    [],
  );
  assert.deepEqual(
    await ask({
      notebooks: [note, other],
      handoutTopics: new Map([
        [note.id, index],
        [other.id, buildHandoutTopicIndex(other, topics)],
      ]),
    }),
    [],
  );
  for (const stale of [
    { version: 2 },
    { notebookId: other.id },
    { courseId: 'other' },
    { name: 'new' },
    { updatedAt: 10 },
    { contentVersion: 3 },
    { topics: ['arbitrary user text'] },
    { topics: [null] },
  ]) {
    assert.deepEqual(
      await ask({ handoutTopics: new Map([[note.id, { ...index, ...stale }]]) }),
      [],
    );
  }
  // A second equally good title outside the local budget prevents fallback.
  const extra = Array.from({ length: 32 }, (_, i) => ({ ...note, id: 'extra-' + i }));
  const secondary = buildHandoutTopicIndex(other, topics);
  const duplicate = new Map([
    [note.id, index],
    [other.id, secondary],
  ]);
  localReads.length = 0;
  assert.deepEqual(await ask({ notebooks: [note, ...extra, other], handoutTopics: duplicate }), []);
  assert.equal(localReads.length, 30);
  assert.deepEqual(reads, []);
  // One matching passage on disk is already enough to avoid a network read.
  const localOnly = await ask({
    notebooks: [other, note],
    repository: {
      loadNotebookDocument: async (id) =>
        id !== other.id
          ? null
          : {
              notebook: other,
              pages: [],
              markdownSections: [
                { id: 'local', notebookId: id, courseId, title: other.name, markdown },
              ],
            },
    },
  });
  assert.equal(localOnly[0].notebookId, other.id);
  assert.deepEqual(reads, []);
  localReads.length = 0;
  archive = { ...note, contentVersion: 1 };
  assert.deepEqual(await ask({ notebooks: [...extra, note] }), []);
  assert.equal(localReads.length, 30);
  assert.equal(new Set(localReads).size, 30);
  assert.equal(localReads.at(-1), note.id);
  archive = note;
  content = 'This is about paintings.';
  assert.deepEqual(await ask(), []);
  assert.deepEqual(reads, ['a', 'a']);
  const revised = { ...note, contentVersion: 3 };
  archive = revised;
  content = markdown;
  const handoutTopics = new Map([[note.id, buildHandoutTopicIndex(revised, topics)]]);
  const result = await ask({ notebooks: [revised], handoutTopics });
  assert.equal(result[0].notebookId, 'a');
  assert.deepEqual(reads, ['a', 'a', 'a']);
});
