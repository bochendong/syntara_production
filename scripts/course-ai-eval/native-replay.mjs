import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});

const { compactHistory } = await load.import('../../apps/native/src/ai/chat-history.ts');
const { skipsWorkspace } = await load.import('../../lib/chat/context-opt-out.ts');

export function learnerConversation({ id, history = [], question, scope = 'course' }) {
  const conversationId = 'thread-' + id;
  const messages = [...history, { role: 'user', text: question }].map((m, i) => ({
    ...m,
    id: 'msg-' + i,
    conversationId,
  }));
  const compact = compactHistory(messages.slice(0, -1), messages.at(-1));
  if (scope !== 'course' || skipsWorkspace(question)) delete compact.earlier;
  return { conversationId, messages, compact };
}

// The app and server share this in-memory fixture. No student accounts or writes.
function fixtureWorkspace(
  { name, code, description = '', language = 'zh-CN', notes = [], memories = [] },
  courseId,
  cold,
  topicTools,
) {
  const course = { id: courseId, name, code, description: description.slice(0, 4000), language };
  const documents = new Map();
  const handoutTopics = new Map();
  const layers = { problems: {}, privateNotebookIds: [], hidden: [] };
  const notebooks = notes.map(
    ({ name, markdown, hidden, personal, sharedContentVersion, tags = [] }, index) => {
      const notebookId = 'doc-' + index;
      const notebook = {
        id: notebookId,
        courseId,
        name,
        kind: 'markdown',
        description: '',
        updatedAt: index + 1,
        tags,
      };
      // Simulate metadata from an authorized shared import only when the
      // dataset supplies a content version. Old catalogues stay unindexed.
      if (sharedContentVersion && !hidden && !personal && topicTools) {
        notebook.contentVersion = sharedContentVersion;
        const entry = topicTools.buildHandoutTopicIndex(
          notebook,
          topicTools.markdownHandoutTopics(markdown),
        );
        if (entry) handoutTopics.set(notebookId, entry);
      }
      if (hidden) layers.hidden.push({ targetId: notebookId, targetType: 'notebook' });
      if (personal) layers.privateNotebookIds.push(notebookId);
      documents.set(notebookId, {
        notebook,
        pages: [],
        notebookPages: [],
        pageAssets: [],
        assets: [],
        markdownSections: [
          { id: 'section-' + index, notebookId, courseId, order: 1, title: name, markdown },
        ],
      });
      return notebook;
    },
  );
  const workspace = {
    course,
    notebooks,
    conversations: [],
    problems: [],
    memories: memories.map(({ otherCourse, ...m }, index) => ({
      id: 'mem-' + index,
      courseId: otherCourse ? 'different' : courseId,
      status: 'active',
      scope: 'course',
      source: 'ai-proposal-confirmed',
      kind: 'mistake',
      updatedAt: index + 1,
      sourceReferences: [],
      ...m,
    })),
  };
  const loads = [],
    localReads = [];
  const syncedNotebook = async (key) => {
    loads.push(key);
    return documents.get(key) ?? null;
  };
  const repository = {
    loadCourseWorkspace: async () => workspace,
    loadNotebookDocument: async (key) => {
      if (cold || !documents.has(key)) return null;
      localReads.push(key);
      return documents.get(key);
    },
    listProblemProgress: async () => [],
    loadProblemDocument: async () => null,
    listMessages: async () => [],
  };
  return {
    course,
    layers,
    workspace,
    loads,
    localReads,
    syncedNotebook,
    repository,
    handoutTopics,
  };
}

export async function createReplay() {
  const { notebookProgressCount, readableProgressNotebooks } = await load.import(
    '../../apps/native/src/lib/notebook-translations.ts',
  );
  const { buildNativeChatContext } = await load.import('../../apps/native/src/ai/context.ts');
  const { skipsMemory } = await load.import('../../apps/native/src/ai/memory-recall.ts');
  const { skipsHandouts } = await load.import('../../apps/native/src/ai/handout-search.ts');
  const { WorkspaceHandles } = await load.import('../../apps/native/src/ai/workspace-directory.ts');
  const { visibleWorkspace, readWorkspace } = await load.import(
    '../../apps/native/src/ai/workspace.ts',
  );
  const { streamNativeChat } = await load.import('../../apps/native/src/ai/chat.ts');
  const { consumeNativeChat, browserCommandHeaders } = await load.import(
    '../../apps/native/src/data/browser-platform.ts',
  );
  const { nativeChatRequestSchema } = await load.import(
    '../../features/native-ai/server/schema.ts',
  );

  return async function replay(test, fixture, run, { storage, asOf } = {}) {
    const { id, question, surface = 'desktop', cold = false, scope = 'course' } = test;
    const courseId = 'audit-' + id;
    const topicTools = fixture.notes?.some((n) => n.sharedContentVersion)
      ? await load.import('../../lib/handout-topics.ts')
      : undefined;
    const {
      course,
      layers,
      workspace,
      loads,
      localReads,
      syncedNotebook,
      repository,
      handoutTopics,
    } = fixtureWorkspace(fixture, courseId, cold, topicTools);
    const { conversationId, messages, compact } = learnerConversation(test);
    const available = visibleWorkspace(workspace, layers);
    const visibleIds = new Set(available.notebooks.map((n) => n.id));
    const learningState =
      test.completedNotebookCount == null
        ? null
        : { completedNotebookCount: test.completedNotebookCount, currentNotebookId: null };
    const count = notebookProgressCount(workspace.notebooks, learningState);
    const context =
      scope === 'general'
        ? {}
        : await buildNativeChatContext({
            repository,
            workspace: available,
            privateNotebookIds: layers.privateNotebookIds,
            handoutTopics,
            syncedNotebook,
            surface,
            resetTimes: {},
            readableNotebooks: readableProgressNotebooks(workspace.notebooks, count).filter((n) =>
              visibleIds.has(n.id),
            ),
            learningState,
            scheduleItems: [],
            history: messages,
          });
    if (scope === 'course' && asOf !== undefined) context.today = asOf;
    if (scope === 'course')
      context.workspace = skipsWorkspace(question)
        ? { access: 'read', readsLeft: 0 }
        : {
            access: test.access ?? 'confirm',
            readsLeft: 5,
            indexed: true,
            profiles: true,
            editing: true,
            earlier: compact.earlier,
          };
    const payload = {
      requestId: randomUUID(),
      surface,
      scope,
      supportsSelectionSort: true,
      supportsInlineQuiz: true,
      supportsActivities: true,
      course,
      messages: compact.messages,
      context,
    };
    const handles = new WorkspaceHandles();
    const reads = [],
      files = [];
    async function read(requests, budget) {
      reads.push(requests);
      return readWorkspace(
        {
          repository,
          workspace,
          layers,
          handles,
          scope: JSON.stringify(['audit', courseId]),
          phone: surface === 'phone',
          resetTimes: {},
          question,
          skipMemory: skipsMemory(question),
          skipHandouts: skipsHandouts(question),
          syncedNotebook,
          currentConversation: conversationId,
          storage: {
            readDirectory: storage?.readDirectory ?? (async () => ({ folders: [], documents: [] })),
            loadWorkspaceFile: async (...args) => {
              files.push(args[1]);
              if (!storage?.loadWorkspaceFile) throw Error('Not a fixture file.');
              return storage.loadWorkspaceFile(...args);
            },
            listChatFiles: async () => [],
          },
          ...budget,
        },
        requests,
      );
    }
    const calls = [];
    const evidence = {
      notes: context.notes ?? [],
      memories: context.memories ?? [],
      results: [],
      reads,
      loads,
      localReads,
      files,
      proposals: [],
    };
    let phase = 'prepare';
    const started = Date.now();
    try {
      const result = await streamNativeChat(
        payload,
        { readWorkspace: read, responseStrength: test.responseStrength },
        () => {},
        async (request, onEvent) => {
          const { payload: body } = request;
          const headers = browserCommandHeaders(request);
          if (headers['X-Response-Strength'])
            evidence.responseStrength = headers['X-Response-Strength'];
          phase = 'schema';
          const parsed = nativeChatRequestSchema.parse(body);
          evidence.results = parsed.context.workspace?.results ?? [];
          phase = 'invoke';
          const stream = await run(parsed, calls, headers);
          phase = 'stream';
          const response = await consumeNativeChat(new Response(stream), parsed.requestId, onEvent);
          const metadata = response.finalEvent.assistantMessage.metadata;
          calls.push(metadata.model ?? null);
          evidence.proposals.push(...(metadata.learningActions ?? []).map((a) => a.kind));
          if (metadata.workspaceChange || metadata.workspaceMoves)
            evidence.proposals.push('workspace-file');
          phase = 'workspace';
          return response;
        },
      );
      return { answer: result.text, calls, evidence, elapsedMs: Date.now() - started };
    } catch (error) {
      if (phase === 'stream' || (phase === 'invoke' && !['LIMIT', 'EXCLUDED'].includes(error.code)))
        calls.push(error.model ?? null);
      // Provider errors may contain a request body. Persist only the failure stage.
      return {
        error:
          error.code === 'LIMIT'
            ? 'budget'
            : error.code === 'EXCLUDED'
              ? 'excluded-context'
              : phase,
        answer: '',
        calls,
        evidence,
        elapsedMs: Date.now() - started,
      };
    }
  };
}

export async function localServer() {
  if (
    process.env.DATABASE_URL ||
    !process.env.OPENAI_API_KEY ||
    !process.env.DEFAULT_MODEL ||
    (process.env.OPENAI_BASE_URL &&
      new URL(process.env.OPENAI_BASE_URL).origin !== 'https://api.openai.com')
  ) {
    throw new Error(
      'Use an isolated process with OPENAI_API_KEY, DEFAULT_MODEL and no database or custom endpoint.',
    );
  }
  const { runNativeChat } = await load.import('../../features/native-ai/server/run-chat.ts');
  return async (input, rules = [], headers) =>
    runNativeChat(
      new Request('http://127.0.0.1/api/native/v2/chat', {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(180000),
      }),
      input,
      async () =>
        input.scope === 'course' ? rules.map((content, i) => ({ id: 'rule-' + i, content })) : [],
    );
}
