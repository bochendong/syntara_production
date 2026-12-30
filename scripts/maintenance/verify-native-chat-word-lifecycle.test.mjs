import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as cancellation from '../../apps/native/src/lib/chat-cancellation.ts';
import * as history from '../../apps/native/src/ai/chat-history.ts';
import * as messages from '../../apps/native/src/components/course-workspace/conversation-messages.ts';
import {
  registerWordCapture,
  takeWordPosition,
} from '../../apps/native/src/components/word-session.ts';
import * as folders from '../../apps/native/src/lib/course-files.ts';
import * as errors from '../../apps/native/src/lib/error-message.ts';

// Render a single hook snapshot using React. Drive the returned event handlers with deferred
// repository calls. No effects, device login, browser storage, model or network are needed.
function renderHook(read) {
  let result;
  function Harness() {
    result = read();
    return null;
  }
  renderToStaticMarkup(React.createElement(Harness));
  return result;
}
function load(file, adapters) {
  const source = readFileSync(
    new URL('../../apps/native/src/components/' + file + '.ts', import.meta.url),
    'utf8',
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const modules = { react: React, ...adapters };
  new Function('require', 'exports', outputText)((id) => {
    assert.ok(Object.hasOwn(modules, id), 'Unexpected runtime dependency: ' + id);
    return modules[id];
  }, exports);
  return exports;
}

test('older pages preserve the streamed message, scroll anchor and distinct IDs', () => {
  const live = { id: 'live', createdAt: 2, text: 'part 1' };
  const first = { id: 'first', createdAt: 1 };
  const result = messages.prependMessages([live], [first, first, { ...live, text: '' }]);
  assert.deepEqual(result, [first, live]);
  assert.equal(result[1], live);
  assert.equal(messages.prependMessages(result, [first]), result);
  assert.equal(messages.anchoredScrollTop({ top: 50, height: 2000 }, 2620), 670);
  const saved = { id: 'reply', createdAt: 3 };
  assert.deepEqual(messages.finishReply([...result, saved], 'live', saved), [first, saved]);
});

test('cold chats wait for history and warm chats stay usable through a failed sync', async (t) => {
  t.mock.method(console, 'warn', () => {});
  for (const mode of ['cold', 'warm', 'offline', 'empty']) {
    const download = Promise.withResolvers();
    let rows = mode === 'warm' ? [{ id: 'cached' }] : [];
    const repository = { listMessages: () => rows, listMiniLectureDecks: () => [] };
    // Run only the mount effects. Keep their state updates for subsequent server snapshots.
    const effects = [];
    const state = [];
    let slot = 0;
    const { useCourseConversation } = load('course-workspace/useCourseConversation', {
      react: {
        ...React,
        useEffect: (setup) => effects.push(setup),
        useState(initial) {
          const key = slot++;
          const [value] = React.useState(initial);
          if (!(key in state)) state[key] = value;
          return [
            state[key],
            (next) => {
              state[key] = typeof next === 'function' ? next(state[key]) : next;
            },
          ];
        },
      },
      '../../data/chat-temporary-files': {},
      '../../data/chat-sync': { refreshConversationMessages: () => download.promise },
      '../../data/repository': { getLocalRepository: async () => repository },
      './conversation-messages': messages,
    });
    const snapshot = () => {
      slot = 0;
      return renderHook(() =>
        useCourseConversation({
          workspace: { course: { id: 'c' }, conversations: [{ id: 'a' }] },
          initialConversationId: 'a',
          wordScope: 'c',
        }),
      );
    };
    assert.equal(snapshot().scopeReady, false);
    for (const setup of effects) t.after(setup());
    await new Promise(setImmediate);
    assert.equal(snapshot().scopeReady, mode === 'warm');
    if (mode === 'offline' || mode === 'warm') download.reject(Error('offline'));
    else {
      // A different pane can populate the local store first, leaving zero inserts.
      if (mode === 'cold') rows = [{ id: 'synced' }];
      download.resolve({ inserted: 0, olderCursor: null });
    }
    await new Promise(setImmediate);
    const chat = snapshot();
    assert.equal(chat.scopeReady, true);
    assert.equal(Boolean(chat.historyError), mode === 'offline');
    assert.deepEqual(chat.messages, rows);
  }
});

test('an old deletion check cannot deselect another conversation or a reopened conversation', async () => {
  const { useCourseConversation } = load('course-workspace/useCourseConversation', {
    '../../data/chat-temporary-files': {},
    '../../data/chat-sync': { refreshConversationMessages: async () => {} },
    '../../data/repository': {},
    '../../lib/error-message': errors,
    './conversation-messages': messages,
  });
  for (const reopen of [false, true]) {
    const chat = renderHook(() =>
      useCourseConversation({
        workspace: { course: { id: 'c' }, conversations: [{ id: 'a' }] },
        initialConversationId: 'a',
        wordScope: 'c',
      }),
    );
    const lookup = Promise.withResolvers();
    const started = Promise.withResolvers();
    const pending = chat.refreshMessages(
      {
        listConversations: () => {
          started.resolve();
          return lookup.promise;
        },
      },
      () => false,
    );
    await started.promise;
    chat.changeConversation('b');
    if (reopen) chat.changeConversation('a');
    lookup.resolve([]);
    assert.equal(await pending, false);
    assert.equal(chat.selection.current.id, reopen ? 'a' : 'b');
  }
});

function chatFixture({ initial = 'a', reply, create, append } = {}) {
  const selection = { current: { id: initial } };
  const busyRef = { current: false };
  const stored = [];
  const state = { rows: [], draft: 'question', errors: [], selection, busyRef };
  const repository = {
    createConversation: create,
    appendMessage: async (row) => {
      if (append) await append(row);
      const message = { ...row, id: String(stored.length), createdAt: stored.length };
      stored.push(message);
      return message;
    },
  };
  const { useCourseChatSend } = load('course-workspace/useCourseChatSend', {
    '../../ai/chat-history': history,
    '../../lib/chat-cancellation': cancellation,
    '../../data/chat-temporary-files': {
      saveSubmittedFiles: async () => {},
      savePractice: async () => {},
    },
    '../../data/chat-sync': { pushConversation: async () => {} },
    '../../data/repository': { getLocalRepository: async () => repository },
    '../../lib/onboarding': {},
    '../../lib/error-message': errors,
    './conversation-messages': messages,
    './request-course-reply': { requestCourseReply: reply },
  });
  const changeConversation = (id) => {
    selection.current = { id };
    state.rows = [];
  };
  const { send } = renderHook(() =>
    useCourseChatSend({
      context: {
        workspace: { course: { id: 'course' }, conversations: [] },
        wordScope: 'scope',
        activeScope: { current: 'scope' },
      },
      conversation: {
        selectedConversationId: initial,
        selection,
        changeConversation,
        busyRef,
        setBusy: (value) => (busyRef.current = value),
        messages: [],
        setMessages: (update) => (state.rows = update(state.rows)),
      },
      attachments: { pending: [], images: [], files: [], reset() {} },
      draft: state.draft,
      setDraft: (text) => (state.draft = text),
      chatAvailable: true,
      interactionLog: { read() {}, clear() {} },
      setError: (message) => {
        if (message) state.errors.push(message);
      },
      setNotice() {},
      onWorkspaceChanged: async () => {},
    }),
  );
  return { send, stored, state, changeConversation };
}

test('a late stream persists in the original chat without writing into the next one', async () => {
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  const { send, stored, state, changeConversation } = chatFixture({
    reply: async ({ onText }) => {
      onText('reading');
      onText('');
      onText('first', true);
      started.resolve();
      await gate.promise;
      onText(' second', true);
      return { text: 'first second' };
    },
  });
  const pending = send();
  await started.promise;
  assert.equal(state.rows.at(-1).text, 'first');
  await send();
  changeConversation('b');
  gate.resolve();
  await pending;
  assert.deepEqual(
    stored.map((row) => [row.conversationId, row.role]),
    [
      ['a', 'user'],
      ['a', 'assistant'],
    ],
  );
  assert.deepEqual(state.rows, []);
  assert.deepEqual(state.errors, []);
  assert.equal(state.busyRef.current, false);
});

test('late creation cannot take over a chat selected while the first message was saving', async () => {
  const create = Promise.withResolvers();
  const { send, state, stored, changeConversation } = chatFixture({
    initial: null,
    create: () => create.promise,
    reply: async () => ({ text: 'answer' }),
  });
  const pending = send();
  changeConversation('existing');
  create.resolve({ id: 'created' });
  await pending;
  assert.equal(state.selection.current.id, 'existing');
  assert.deepEqual(state.rows, []);
  assert.deepEqual(
    stored.map((row) => row.conversationId),
    ['created', 'created'],
  );
});

test('a failed user save restores the draft, a failed stream leaves the saved user message', async () => {
  const fail = async () => {
    throw Error('offline');
  };
  const first = chatFixture({ append: fail });
  await first.send();
  assert.equal(first.state.draft, 'question');
  assert.deepEqual(first.state.errors, ['offline']);
  const second = chatFixture({ reply: fail });
  await second.send();
  assert.equal(second.state.draft, '');
  assert.deepEqual(second.state.errors, ['offline']);
  assert.deepEqual(
    second.state.rows.map((row) => row.role),
    ['user'],
  );
});

test('learning pages retain desktop tabs and return phone users to the drawer', () => {
  const { useCourseNavigation } = load('course-workspace/useCourseNavigation', {
    'lucide-react': {},
  });
  for (const phoneLayout of [true, false]) {
    let step = 0;
    const result = renderHook(() => {
      const nav = useCourseNavigation({
        workspace: { course: { id: 'course' }, notebooks: [], problems: [], memories: [] },
        initialPage: 'notes',
        phoneLayout,
        compactLayout: phoneLayout,
      });
      // Drive the real React state and refs through successive renders of the same workspace.
      if (step === 0) {
        step++;
        nav.openFromDrawer(() => nav.openMemoryDialog('memory-1'));
      } else if (step === 1) {
        step++;
        assert.equal(nav.phonePage, 'memory');
        assert.equal(nav.focusedMemoryId, 'memory-1');
        assert.deepEqual(nav.learningPages, phoneLayout ? ['memory'] : ['notes', 'memory']);
        nav.closePhonePage();
      }
      return nav;
    });
    assert.equal(step, 2);
    assert.equal(result.phonePage, null);
    assert.equal(result.mobilePanel, phoneLayout ? 'sessions' : null);
    assert.deepEqual(result.learningPages, phoneLayout ? [] : ['notes', 'memory']);
  }
});

test('evidence opens visible memories and ignores foreign or stale file references', async () => {
  const files = Promise.withResolvers();
  const opened = [];
  const failures = [];
  const { openCourseEvidence } = load('course-workspace/open-course-evidence', {
    '../../lib/chat-citation': load('../lib/chat-citation'),
    '../../ai/workspace': {
      visibleWorkspace: () => ({ memories: [{ id: 'visible' }], notebooks: [{ id: 'note' }] }),
    },
    '../../lib/course-layers': { readCourseLayers: () => ({}) },
    '../../../../../lib/student-chat-files': {},
    '../../lib/course-files': folders,
    '../../data/chat-temporary-files': {},
    '../../data/workspace-files': { listWorkspaceFiles: () => files.promise },
    '../course-files/useFileOpening': { openSavedFile: () => opened.push('file') },
  });
  const activeScope = { current: 'a' };
  const open = (sourceId, workspaceKind, courseId = 'a', location) =>
    openCourseEvidence(
      { sourceId, metadata: { workspaceKind, courseId, ...location } },
      {
        workspace: { course: { id: 'a' } },
        wordScope: 'a',
        activeScope,
        preview: {
          tabs: [{ kind: 'doc', id: 'existing' }],
          show: (tab, citation) => opened.push([tab.id, citation]),
          openNote: (note, citation) => opened.push([note.id, citation]),
        },
        openMemoryDialog: (id) => opened.push(id),
        setError: (error) => error && failures.push(error),
      },
    );
  await open('visible', 'memory');
  await open('hidden', 'memory');
  await open('visible', 'memory', 'b');
  await open('note', 'notebook', 'a', { workspaceParagraph: '52-14ab' });
  await open('existing', 'file', 'a', { workspacePage: 4 });
  const pending = open('doc', 'file');
  activeScope.current = 'b';
  files.resolve([{ id: 'doc' }]);
  await pending;
  assert.deepEqual(opened, [
    'visible',
    ['note', { paragraph: '52-14ab' }],
    ['existing', { page: 4 }],
  ]);
  assert.equal(failures.length, 3);
});

test('practice opens published peers and limits review to distinct available problems', () => {
  const { useCoursePractice } = load('course-workspace/useCoursePractice', {
    '../../data/problem-practice-scope': { practiceTab: (_, __, launch) => launch },
  });
  const launches = [];
  const problems = ['published', 'draft', 'published', 'archived'].map((status, id) => ({
    id: String(id),
    status,
  }));
  const practice = renderHook(() =>
    useCoursePractice({
      problems,
      preview: { tabs: [], show: (launch) => launches.push(launch) },
      preferredLanguage: 'en',
      closePanel() {},
      onOpenPractice: (launch) => launches.push(launch),
    }),
  );
  practice.openProblem(problems[0]);
  const plan = { tasks: [{ problemIds: ['2', 'missing', '2', '0'] }] };
  practice.openReviewPlanProblem('missing', plan);
  practice.openReviewPlanProblem('2', plan);
  assert.deepEqual(launches, [
    { initialProblemId: '0', problemIds: ['0', '2'], preferredLanguage: 'en' },
    { initialProblemId: '2', problemIds: ['2', '0'] },
  ]);
});

test('a sleeping Word tab consumes its position once and an old cleanup cannot detach its successor', () => {
  const session = { position: { top: 45 } };
  const previous = registerWordCapture(session, () => null);
  assert.equal(session.capture(), null);
  const current = registerWordCapture(session, () => ({ top: 80 }));
  previous();
  assert.deepEqual(session.capture(), { top: 80 });
  assert.deepEqual(takeWordPosition(session), { top: 45 });
  assert.equal(takeWordPosition(session), undefined);
  current();
  assert.equal(session.capture, undefined);
});

const exporter = load('word-editor/word-export', {
  '../word-python-docx': {},
  '../word-paste-layout': { removeSelectionHints: async (file) => new Blob([file, ' clean']) },
  '../../data/word-font-export': {},
  '../word-docx-ink': { embedInk: async (file) => file, pageMarks: (marks) => marks },
  '../word-paper': { paperPages: () => [] },
  '../word-ink-pages': {},
  '../../data/teaching-paper': { serializeBook: JSON.stringify },
  '../../lib/course-files': folders,
  '../../../../../lib/word-question': {},
  '../../data/choice-rows': {},
});
test('whole-document paste preserves original bytes until edited and removes layout hints on export', async () => {
  const options = {
    instance: { export: async () => new Blob(['edited']) },
    current: 1,
    inkSnapshot: { current: null },
    papers: {},
    insertedIds: [],
    selectionDoc: { applied: true, revision: 1, layout: { original: new Blob(['original']) } },
  };
  assert.equal(await (await exporter.exportWordDocument(options)).blob.text(), 'original');
  assert.equal(
    await (await exporter.exportWordDocument({ ...options, current: 2 })).blob.text(),
    'edited clean',
  );
  await assert.rejects(
    exporter.exportWordDocument({ ...options, editableInk: true }),
    /正在读取笔迹/,
  );
  await assert.rejects(
    exporter.exportWordDocument({ ...options, papers: { a: 'ruled' } }),
    /正在分页/,
  );
});

const destination = { name: 'note.docx', folder: '笔记' };
test('read-only documents, handout rights and interactive content retain their save restrictions', async () => {
  const save = (options) =>
    exporter.prepareWordSave({
      workspace: {},
      destination,
      notebook: { cells: [] },
      choices: [],
      blob: new Blob(['doc']),
      ...options,
    });
  await assert.rejects(save({ workspace: { readOnly: true } }), /权限/);
  await assert.rejects(save({ destination: { ...destination, folder: '讲义' } }), /权限/);
  await assert.rejects(save({ destination: { ...destination, handout: '草稿' } }), /无效/);
  await assert.rejects(save({ choices: [{}] }), /互动题/);
  await assert.rejects(save({ notebook: { cells: [{}] } }), /代码块/);
});

function wordFixture({ write, exportBody } = {}) {
  const state = { notices: [], writes: [], session: {}, dirty: true };
  const refs = {
    version: { current: 1 },
    editor: {
      current: { getInstance: () => ({ export: exportBody ?? (async () => new Blob(['body'])) }) },
    },
    inkSnapshot: { current: { ready: true, marks: [] } },
  };
  const { useWordSave } = load('word-editor/useWordSave', {
    '../../data/chat-files': {},
    '../PaperInk': { archiveWordInk: async () => {} },
    '../../data/paper-ink': { readingKey: () => 'history' },
    '../../data/workspace-files': {
      saveWorkspaceFile: async (...args) => {
        state.writes.push(args);
        await write?.();
        return 23;
      },
    },
    '../../lib/course-files': folders,
    './word-export': exporter,
  });
  const { save } = renderHook(() =>
    useWordSave({
      props: {
        id: 'file',
        name: destination.name,
        wordScope: 'course',
        session: state.session,
        workspaceTime: 17,
        onSaved() {},
        onRename() {},
        onDirty: (_id, value) => (state.dirty = value),
      },
      refs,
      feedback: {
        setNotice: (message) => state.notices.push(message),
        setBusy: (value) => (state.busy = value),
      },
      loaded: true,
      editableInk: true,
      notebook: { cells: [] },
      choices: [],
      collaboration: {
        room: {},
        wordBase: {},
        savedTime: 17,
        papers: {},
        insertedIds: [],
        setSavedTime() {},
        setSavedInk() {},
        setInkHistory() {},
      },
    }),
  );
  return { refs, state, save: () => save(destination) };
}

test('overlapping Word saves write once and retain the exact committed version for reopening', async () => {
  const { save, state } = wordFixture();
  await Promise.all([save(), save()]);
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].at(-1), 17);
  assert.equal(state.session.saved.lastModified, 23);
  assert.equal(await state.session.saved.text(), 'body');
  assert.equal(state.dirty, false);
  assert.equal(state.busy, false);
});

test('a peer editing the body or ink during export prevents committing a stale overlay', async () => {
  for (const layer of ['正文', '笔迹']) {
    const gate = Promise.withResolvers();
    const { save, refs, state } = wordFixture({ exportBody: () => gate.promise });
    const pending = save();
    if (layer === '正文') refs.version.current++;
    else refs.inkSnapshot.current.marks = [{}];
    gate.resolve(new Blob(['old']));
    await pending;
    assert.equal(state.writes.length, 0);
    assert.ok(state.notices.at(-1).includes(layer + '已更新'));
    assert.equal(state.dirty, true);
    assert.equal(state.busy, false);
  }
});

test('edits during the database write stay dirty and do not replace the suspended tab snapshot', async () => {
  const { save, state, refs } = wordFixture({ write: () => refs.version.current++ });
  await save();
  assert.equal(state.writes.length, 1);
  assert.equal(state.dirty, true);
  assert.equal(state.session.saved, undefined);
  assert.match(state.notices.at(-1), /仍有新的修改/);
});

test('stop releases the composer without waiting for a non-cancellable device command', async () => {
  const pending = Promise.withResolvers();
  const controller = new AbortController();
  const result = cancellation.untilStopped(controller.signal, pending.promise);
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  pending.reject(new Error('late device failure'));
  await assert.rejects(cancellation.untilStopped(controller.signal, Promise.resolve('stale')), {
    name: 'AbortError',
  });
  assert.equal(
    await cancellation.untilStopped(new AbortController().signal, Promise.resolve('new reply')),
    'new reply',
  );
});
