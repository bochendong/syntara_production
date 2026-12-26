import { subscribeVisibleRefresh } from '../../lib/visible-refresh';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { markNativeCourseUpdateSeen } from '../../data/platform-api-client';
import { syncCourseProblems } from '../../data/problem-sync';
import {
  pullCourseConversations,
  pullMoreCourseConversations,
  searchCourseConversations,
} from '../../data/chat-sync';
import { syncCourseData } from '../../data/course-sync';
import { getLocalRepository } from '../../data/repository';
import { independentCourseRefresh } from '../../lib/independent-course-refresh';
import { clearPlatformCourseUpdate, readPlatformCourseMeta } from '../../lib/platform-course-meta';
import type { LoadMoreState } from '../GlassLoadMore';
import type { LocalCourseWorkspace } from '../../domain/models';
import type { ConversationPaging } from '../ConversationList';
import type { CourseConversation } from './useCourseConversation';

export function useCourseRefresh({
  workspace,
  wordScope,
  visible,
  onWorkspaceChanged,
  conversation: { busyRef, refreshMessages },
}: {
  workspace: LocalCourseWorkspace;
  wordScope: string;
  visible: boolean;
  onWorkspaceChanged: () => Promise<void>;
  conversation: CourseConversation;
}) {
  const [conversationPage, setConversationPage] = useState<{
    nextCursor: string | null;
    totalCount: number;
    state: LoadMoreState;
  }>({ nextCursor: null, totalCount: 0, state: 'idle' });
  const [pageScope, setPageScope] = useState({ wordScope, visible });
  if (pageScope.wordScope !== wordScope || pageScope.visible !== visible) {
    setPageScope({ wordScope, visible });
    setConversationPage({ nextCursor: null, totalCount: 0, state: 'idle' });
  }
  const activePage = useRef<typeof pageScope | null>(pageScope);
  useLayoutEffect(() => {
    activePage.current = pageScope;
    return () => {
      activePage.current = null;
    };
  }, [pageScope]);
  const [updateNote, setUpdateNote] = useState<{ courseId: string; text: string } | null>(null);
  const updateNoteText = updateNote?.courseId === workspace.course.id ? updateNote.text : null;
  const [courseDataRevision, setCourseDataRevision] = useState(0);
  // 网页上的课程：打开时把网页端的对话拉到本机，两边看到同一份聊天记录。
  const conversationsRef = useRef(workspace.conversations);
  const onWorkspaceChangedRef = useRef(onWorkspaceChanged);
  useEffect(() => {
    conversationsRef.current = workspace.conversations;
    onWorkspaceChangedRef.current = onWorkspaceChanged;
  }, [onWorkspaceChanged, workspace.conversations]);
  // 加入的课里删除、恢复、复制笔记或题目之后：重新同步这门课，本机列表马上跟上。
  const resyncCourseContent = useCallback(async () => {
    const repository = await getLocalRepository();
    await syncCourseData(repository, workspace.course.id).catch((cause) =>
      console.warn('[course-sync] resync failed', cause),
    );
    await onWorkspaceChangedRef.current();
  }, [workspace.course.id]);
  useEffect(() => {
    const courseId = workspace.course.id;
    let cancelled = false;
    if (!visible) return;
    const stop = subscribeVisibleRefresh(async () => {
      if (busyRef.current) return;
      const repository = await getLocalRepository();
      const refreshed = await independentCourseRefresh({
        problems: () => syncCourseProblems(repository, courseId),
        conversations: () =>
          pullCourseConversations(repository, courseId, conversationsRef.current),
        content: () => syncCourseData(repository, courseId, { skipProblems: true }),
        shouldStop: () => cancelled,
        onError: (source, cause) => console.warn(`[course-sync] ${source} sync failed`, cause),
      });
      if (cancelled) return;
      if (refreshed.conversations) {
        setConversationPage({
          nextCursor: refreshed.conversations.nextCursor,
          totalCount: refreshed.conversations.totalCount,
          state: 'idle',
        });
      }
      const synced = refreshed.content;
      if (
        refreshed.problems ||
        refreshed.conversations?.changed ||
        synced?.notebooks ||
        synced?.memories
      )
        await onWorkspaceChangedRef.current();
      if (cancelled) return;
      if (synced?.events || synced?.lectures || synced?.progress) {
        setCourseDataRevision((value) => value + 1);
      }
      // 机构发了新版：打开看过就熄灭课程旁的更新弹珠，别的设备下次同步也会熄灭。
      const courseMetaNow = readPlatformCourseMeta()[courseId];
      if (courseMetaNow?.hasUpdate) {
        setUpdateNote({ courseId, text: courseMetaNow.updateSummary || '机构发布了新版' });
        clearPlatformCourseUpdate(courseId);
        void markNativeCourseUpdateSeen(courseId, courseMetaNow.contentVersion).catch((cause) =>
          console.warn('[store] mark seen failed', cause),
        );
      }

      const deleted = await refreshMessages(repository, () => cancelled);
      if (deleted && !cancelled) await onWorkspaceChangedRef.current();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [workspace.course.id, visible, busyRef, refreshMessages, wordScope]);

  const loadMoreConversations = useCallback(async () => {
    const cursor = conversationPage.nextCursor;
    if (!cursor || conversationPage.state === 'loading') return;
    const courseId = workspace.course.id;
    setConversationPage((current) => ({ ...current, state: 'loading' }));
    try {
      const repository = await getLocalRepository();
      const page = await pullMoreCourseConversations(
        repository,
        courseId,
        cursor,
        conversationsRef.current,
      );
      if (activePage.current !== pageScope) return;
      if (page.changed) await onWorkspaceChangedRef.current();
      if (activePage.current !== pageScope) return;
      setConversationPage({
        nextCursor: page.nextCursor,
        totalCount: page.totalCount,
        state: 'idle',
      });
    } catch (cause) {
      console.warn('[chat-sync] next conversation page failed', cause);
      if (activePage.current === pageScope) {
        setConversationPage((current) => ({ ...current, state: 'error' }));
      }
    }
  }, [conversationPage, workspace.course.id, pageScope]);

  const conversationPaging = useMemo<ConversationPaging>(
    () => ({
      hasMore: Boolean(conversationPage.nextCursor),
      state: conversationPage.state,
      onLoadMore: loadMoreConversations,
    }),
    [conversationPage, loadMoreConversations],
  );

  const searchRemoteConversations = useCallback(
    (query: string) => {
      const courseId = workspace.course.id;
      void getLocalRepository()
        .then((repository) =>
          searchCourseConversations(repository, courseId, query, conversationsRef.current),
        )
        .then((changed) => {
          if (changed && activePage.current === pageScope) return onWorkspaceChangedRef.current();
        })
        .catch((cause) => console.warn('[chat-sync] conversation search failed', cause));
    },
    [workspace.course.id, pageScope],
  );

  return {
    conversationPage,
    conversationPaging,
    searchRemoteConversations,
    resyncCourseContent,
    updateNoteText,
    setUpdateNote,
    courseDataRevision,
  };
}
