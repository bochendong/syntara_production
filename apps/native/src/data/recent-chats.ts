import type { GeneralConversation } from './general-chat';
import type { LocalConversation } from '../domain/models';
import type { LocalRepository } from './repository';
import { platformAvailable } from './browser-runtime';
import { listSyncedConversations } from './platform-api-client';
import { syncPrefix } from './sync-outbox';

export interface RecentChat extends GeneralConversation {
  courseId: string | null;
  notebookId?: string | null;
}

// Keep the exact account/course/session keys for this repository's lifetime. A response
// already in flight may arrive after the durable delete has been acknowledged and dequeued.
const deletedChats = new WeakMap<LocalRepository, Set<string>>();

export function rememberChatDelete(repository: LocalRepository, key: string) {
  let keys = deletedChats.get(repository);
  if (!keys) deletedChats.set(repository, (keys = new Set()));
  keys.add(key);
}

export function hasChatDelete(repository: LocalRepository, courseId: string, id: string) {
  const keys = deletedChats.get(repository);
  return keys?.has(syncPrefix('chat-delete', courseId) + encodeURIComponent(id)) ?? false;
}

export async function chatDeletionFilter(repository: LocalRepository, courseId?: string) {
  const prefix = syncPrefix('chat-delete', courseId ?? '');
  // For a multi-course page, drop the empty course segment's trailing separator.
  const entries = await repository.listSyncEntries(
    courseId === undefined ? prefix.slice(0, -1) : prefix,
  );
  for (const entry of entries) rememberChatDelete(repository, entry.key);
  return (course: string, id: string) => hasChatDelete(repository, course, id);
}

/** Scope the course list to the signed-in account before merging ordinary chats. */
export function mergeRecentChats(
  courseIds: string[],
  courseChats: RecentChat[],
  generalChats: GeneralConversation[],
): RecentChat[] {
  const allowed = new Set(courseIds);
  const rows = new Map<string, RecentChat>();
  for (const chat of courseChats) {
    if (!chat.courseId || !allowed.has(chat.courseId)) continue;
    const existing = rows.get(chat.id);
    if (!existing || existing.updatedAt <= chat.updatedAt) rows.set(chat.id, chat);
  }
  for (const chat of generalChats) rows.set(chat.id, { ...chat, courseId: null });
  return [...rows.values()].sort(
    (a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt || a.id.localeCompare(b.id),
  );
}

/** Sync titles only; opening a chat loads its messages through the existing course flow. */
export async function syncRecentChatPage(
  repository: LocalRepository,
  courseIds: string[],
  options: { cursors?: Record<string, string | null>; query?: string } = {},
): Promise<{ cursors: Record<string, string | null>; failed: boolean }> {
  if (!platformAvailable()) return { cursors: {}, failed: false };
  const platformIds = new Set((await repository.getPlatformCourseIds()) ?? []);
  const ids = courseIds.filter(
    (id) => platformIds.has(id) && (!options.cursors || options.cursors[id] !== null),
  );
  if (!ids.length) return { cursors: { ...options.cursors }, failed: false };
  const [local, deleted] = await Promise.all([
    repository.listConversations(ids),
    chatDeletionFilter(repository),
  ]);
  const byId = new Map(local.map((chat) => [chat.id, chat]));
  const cursors: Record<string, string | null> = { ...options.cursors };
  const results = await Promise.allSettled(
    ids.map(async (courseId) => {
      const page = await listSyncedConversations(courseId, {
        limit: 30,
        cursor: options.cursors?.[courseId],
        q: options.query,
      });
      for (const session of page.sessions) {
        if (deleted(courseId, session.id)) continue;
        const previous = byId.get(session.id);
        const updatedAt = new Date(session.updatedAt).getTime();
        if (previous && previous.updatedAt >= updatedAt) continue;
        const chat: LocalConversation = {
          id: session.id,
          courseId,
          notebookId: previous?.notebookId ?? null,
          title: session.title || '新对话',
          createdAt:
            previous?.createdAt ?? new Date(session.createdAt ?? session.updatedAt).getTime(),
          updatedAt,
        };
        await repository.mergeSyncedConversation(chat, []);
      }
      cursors[courseId] = page.nextCursor;
    }),
  );
  return { cursors, failed: results.some((result) => result.status === 'rejected') };
}
