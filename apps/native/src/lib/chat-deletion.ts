import { useLayoutEffect } from 'react';
import { browserAccountId } from '../data/browser-runtime';
import { deleteRemoteConversation } from '../data/chat-sync';
import { forgetChatFiles } from '../data/chat-temporary-files';
import { deleteConversationMemories } from '../data/course-sync';
import type { GeneralChatClient } from '../data/general-chat';
import type { RecentChat } from '../data/recent-chats';
import { getLocalRepository } from '../data/repository';
import { readPhoneLastChat, writePhoneLastChat } from './phone-last-chat';
import { readPinnedChatIds, writePinnedChatIds } from './phone-pinned-chats';

// A conversation can be open in a background tab as well as in the active drawer.
type DeletedChat = Pick<RecentChat, 'courseId' | 'id'>;
type Listener = (chat: DeletedChat) => void;
const listeners = new Set<Listener>();
export function useChatDeleted(listener: Listener) {
  useLayoutEffect(() => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [listener]);
}

export async function deleteChat(
  chat: RecentChat,
  accountId: string | null | undefined,
  generalClient: GeneralChatClient | null,
) {
  const { id, courseId } = chat;
  const repository = courseId ? await getLocalRepository() : null;
  if (accountId && accountId !== browserAccountId()) throw new Error('当前账号已切换');
  if (courseId && repository) {
    // Keep the existing durable delete ahead of the local change for offline clients.
    await deleteRemoteConversation(repository, {
      ...chat,
      courseId,
      notebookId: chat.notebookId ?? null,
    });
    await repository.deleteConversation(id);
  } else {
    if (!generalClient) throw new Error('普通聊天暂时不可用');
    await generalClient.remove(id);
  }

  // An attachment can be shared with another conversation or workspace.
  const scope = JSON.stringify([accountId ?? null, courseId ?? '__general_chat__']);
  const results = await Promise.allSettled([
    (courseId || accountId) && forgetChatFiles(scope, id),
    repository && deleteConversationMemories(repository, id),
  ]);
  // Let listeners refresh after memory cleanup and never clear another account's pins.
  if (accountId && accountId !== browserAccountId()) return null;
  const last = readPhoneLastChat();
  if (last?.conversationId === id && last.courseId === courseId) {
    writePhoneLastChat({ courseId, conversationId: null });
  }
  const pins = readPinnedChatIds();
  if (pins.includes(id)) writePinnedChatIds(pins.filter((key) => key !== id));
  for (const listener of [...listeners]) listener({ courseId, id });

  return results.some((result) => result.status === 'rejected')
    ? '聊天已删除，部分文件关联或记忆未能清理。'
    : null;
}
