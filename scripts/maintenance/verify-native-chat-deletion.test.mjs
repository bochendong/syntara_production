import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const { outputText } = ts.transpileModule(
  readFileSync(new URL('../../apps/native/src/lib/chat-deletion.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
);
const chat = { id: 'target', courseId: 'course', title: 'Chat', createdAt: 1, updatedAt: 2 };
function fixture() {
  const effects = [];
  const account = { id: 'a' };
  const repository = { deleteConversation: async (id) => effects.push(['local', id]) };
  const general = { remove: async (id) => effects.push(['general', id]) };
  const modules = {
    react: { useLayoutEffect: (mount) => mount() },
    '../data/browser-runtime': { browserAccountId: () => account.id },
    '../data/chat-sync': {
      deleteRemoteConversation: async (repo, row) => {
        assert.equal(repo, repository);
        effects.push(['queue', row.courseId, row.id]);
      },
    },
    '../data/chat-temporary-files': {
      forgetChatFiles: async (scope, id) => effects.push(['files', JSON.parse(scope), id]),
    },
    '../data/course-sync': {
      deleteConversationMemories: async (_repo, id) => effects.push(['memories', id]),
    },
    '../data/recent-chats': {},
    '../data/repository': { getLocalRepository: async () => repository },
    './phone-last-chat': {
      readPhoneLastChat: () => ({ courseId: 'course', conversationId: 'target' }),
      writePhoneLastChat: (last) => effects.push(['last', last]),
    },
    './phone-pinned-chats': {
      readPinnedChatIds: () => ['other', 'target'],
      writePinnedChatIds: (ids) => effects.push(['pins', ids]),
    },
  };
  const api = {};
  new Function('require', 'exports', outputText)((path) => modules[path], api);
  api.useChatDeleted((row) => effects.push(['deleted', row]));
  return { remove: (row) => api.deleteChat(row, 'a', general), general, account, modules, effects };
}

test('course deletion queues the target course, detaches files and clears only its own references', async () => {
  const { remove, effects } = fixture();
  assert.equal(await remove(chat), null);
  assert.deepEqual(effects, [
    ['queue', 'course', 'target'],
    ['local', 'target'],
    ['files', ['a', 'course'], 'target'],
    ['memories', 'target'],
    ['last', { courseId: 'course', conversationId: null }],
    ['pins', ['other']],
    ['deleted', { courseId: 'course', id: 'target' }],
  ]);
});

test('general deletion uses its own client and leaves course history alone', async () => {
  const { remove, effects } = fixture();
  assert.equal(await remove({ ...chat, courseId: null }), null);
  assert.deepEqual(effects, [
    ['general', 'target'],
    ['files', ['a', '__general_chat__'], 'target'],
    ['pins', ['other']],
    ['deleted', { courseId: null, id: 'target' }],
  ]);
});

test('failed or stale deletion preserves the chat and pins', async () => {
  const { remove, effects, general, account } = fixture();
  general.remove = async () => {
    throw new Error('unavailable');
  };
  await assert.rejects(remove({ ...chat, courseId: null }), /unavailable/);
  account.id = 'b';
  await assert.rejects(remove(chat), /当前账号已切换/);
  assert.deepEqual(effects, []);
});

test('failure to detach a file reports a warning while still updating the drawer', async () => {
  const { remove, effects, modules } = fixture();
  modules['../data/chat-temporary-files'].forgetChatFiles = async () => {
    throw new Error('failed');
  };
  assert.match(await remove(chat), /聊天已删除/);
  assert.equal(effects.at(-1)[0], 'deleted');
});
