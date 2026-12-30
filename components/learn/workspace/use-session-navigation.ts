import type { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, type RefObject } from 'react';
import {
  deleteLearnSessionRemoteBase,
  makeLearnSessionId,
  mergeLearnSessions,
  readDeletedLearnMessageIds,
  readLearnSessions,
  rememberDeletedLearnMessageId,
  rememberDeletedLearnSessionId,
  sortLearnSessionsForList,
  writeLearnSessionComposerDraft,
  writeLearnSessionRemoteBase,
  writeLearnSessions,
  type LearnChatSession,
} from '@/features/learn-conversations/client/local-session-cache';
import {
  deleteRemoteLearnConversation,
  getRemoteLearnConversationBaseSnapshot,
  listRemoteLearnSessionsPage,
  loadRemoteLearnConversationOrThrow,
} from '@/features/learn-conversations/client/remote-conversation-api';
import { toast } from '@/lib/notifications/client-toast';
import {
  clearLearnChatMessageAttachments,
  clearLearnChatSessionAttachments,
  revokeLearnChatAttachmentUrls,
} from '@/lib/utils/learn-chat-attachment-storage';
import type { LearnMessage } from './chat-types';
import {
  copyableLearnMessageText,
  deleteLearnSessionMessages,
  excludePendingDeletedLearnSessions,
  hydrateLearnMessageAttachments,
  learnMessageHasContent,
  learnSessionIsBlank,
  learnSessionScopedKey,
  learnSessionTitleFromMessages,
  learnSessionUpdatedAtFromMessages,
  mergeOlderRemoteLearnMessages,
  readLearnSessionMessages,
  remoteLearnSessionToLocal,
  remoteMessageToLearnMessage,
  writeLearnSessionMessages,
  writeLearnSessionTabMessages,
} from './conversation';
import type { ChatComposer } from './use-chat-composer';
import type { ConversationState } from './use-conversation-state';

type SessionNavigationOptions = {
  searchParams: ReturnType<typeof useSearchParams>;
  activeCourseId: string | null;
  localUserId: string;
  composer: Pick<ChatComposer, 'composerAttachmentsBySessionRef' | 'draft' | 'attachments'>;
  activeCourseIdRef: RefObject<string | null>;
  conversation: ConversationState;
  urlCourseId: string;
  urlSessionId: string;
  showLearnHomeDashboard: boolean;
  draftSessionId: string;
  router: ReturnType<typeof useRouter>;
  activeSessionId: string;
  activeMessageStoreKey: string;
  conversationScrollContainerRef: RefObject<HTMLDivElement | null>;
};

export function useSessionNavigation({
  searchParams,
  activeCourseId,
  localUserId,
  composer,
  activeCourseIdRef,
  conversation,
  urlCourseId,
  urlSessionId,
  showLearnHomeDashboard,
  draftSessionId,
  router,
  activeSessionId,
  activeMessageStoreKey,
  conversationScrollContainerRef,
}: SessionNavigationOptions) {
  const { composerAttachmentsBySessionRef, draft, attachments } = composer;
  const {
    learnSessionsRef,
    setLearnSessions,
    clearMessagesFromRead,
    setLocalConversationReadyKey,
    setRemoteConversationReadyKey,
    setMessages,
    sending,
    visibleMessages,
    learnSessions,
    pendingDeletedSessionKeysRef,
    setDeletingLearnSessionIds,
    setPendingDeleteLearnSession,
    setLearnSessionListState,
    dirtyConversationMessagesRef,
    learnSessionListState,
    setLearnSessionListRefreshAttempt,
    learnSessionListCourseIdRef,
    remoteConversationMessagePage,
    setRemoteConversationMessagePageState,
    activeMessageStoreKeyRef,
    replaceMessagesFromRead,
    setRemoteConversationSummaryState,
    hydratedAttachmentUrlsRef,
  } = conversation;
  const learnSessionHref = useCallback(
    (sessionId: string) => {
      const next = new URLSearchParams(searchParams.toString());
      if (activeCourseId) next.set('courseId', activeCourseId);
      next.set('session', sessionId);
      const query = next.toString();
      return query ? `/learn?${query}` : '/learn';
    },
    [activeCourseId, searchParams],
  );

  const registerLocalOnlyLearnSession = useCallback(
    (args: {
      courseId: string;
      sessionId: string;
      title?: string;
      messageCount?: number;
      resetMessages?: boolean;
    }): LearnChatSession => {
      const now = Date.now();
      const existingSessions = readLearnSessions(localUserId, args.courseId);
      const existing = existingSessions.find((session) => session.id === args.sessionId);
      if (args.resetMessages) {
        deleteLearnSessionMessages(localUserId, args.courseId, args.sessionId);
        writeLearnSessionComposerDraft(localUserId, args.courseId, args.sessionId, '');
        composerAttachmentsBySessionRef.current.delete(
          `${localUserId}:${args.courseId}:${args.sessionId}`,
        );
      }
      const session: LearnChatSession = {
        id: args.sessionId,
        title: args.title ?? existing?.title ?? '新对话',
        createdAt: existing?.createdAt ?? now,
        updatedAt: existing?.updatedAt ?? now,
        messageCount: args.messageCount ?? (args.resetMessages ? 0 : (existing?.messageCount ?? 0)),
        currentRevision: 0,
        remoteState: 'local-only',
      };
      const nextSessions = sortLearnSessionsForList(localUserId, args.courseId, [
        session,
        ...existingSessions.filter((item) => item.id !== args.sessionId),
      ]);
      writeLearnSessions(localUserId, args.courseId, nextSessions);
      writeLearnSessionRemoteBase(localUserId, args.courseId, args.sessionId, {
        revision: 0,
        title: session.title,
        messages: [],
        messageWindow: { hasMore: false, isComplete: true },
      });
      if (activeCourseIdRef.current === args.courseId) {
        learnSessionsRef.current = nextSessions;
        setLearnSessions(nextSessions);
      }
      return session;
    },
    [
      localUserId,
      activeCourseIdRef,
      composerAttachmentsBySessionRef,
      learnSessionsRef,
      setLearnSessions,
    ],
  );

  useEffect(() => {
    if (
      !activeCourseId ||
      activeCourseId !== urlCourseId ||
      urlSessionId ||
      showLearnHomeDashboard
    ) {
      return;
    }
    registerLocalOnlyLearnSession({
      courseId: activeCourseId,
      sessionId: draftSessionId,
      resetMessages: true,
    });
    clearMessagesFromRead();
    router.replace(learnSessionHref(draftSessionId), { scroll: false });
  }, [
    activeCourseId,
    clearMessagesFromRead,
    draftSessionId,
    learnSessionHref,
    registerLocalOnlyLearnSession,
    router,
    showLearnHomeDashboard,
    urlCourseId,
    urlSessionId,
  ]);

  const replaceDeletedSessionWithFallback = useCallback(
    (args: {
      courseId: string;
      deletedSessionId: string;
      carriedMessages?: LearnMessage[];
      recoveredSessionId?: string;
    }) => {
      const carriedMessages = args.carriedMessages ?? [];
      const availableSessions = readLearnSessions(localUserId, args.courseId).filter(
        (session) => session.id !== args.deletedSessionId,
      );
      const now = Date.now();
      const fallbackSession =
        carriedMessages.length > 0
          ? ({
              id: args.recoveredSessionId ?? makeLearnSessionId(),
              title: learnSessionTitleFromMessages(carriedMessages, '已恢复的本地对话'),
              createdAt: now,
              updatedAt: learnSessionUpdatedAtFromMessages(carriedMessages) ?? now,
              messageCount: carriedMessages.filter(learnMessageHasContent).length,
              currentRevision: 0,
              remoteState: 'local-only',
            } satisfies LearnChatSession)
          : (availableSessions[0] ??
            ({
              id: makeLearnSessionId(),
              title: '新对话',
              createdAt: now,
              updatedAt: now,
              messageCount: 0,
              currentRevision: 0,
              remoteState: 'local-only',
            } satisfies LearnChatSession));
      const nextSessions = sortLearnSessionsForList(localUserId, args.courseId, [
        fallbackSession,
        ...availableSessions.filter((session) => session.id !== fallbackSession.id),
      ]);
      if (carriedMessages.length > 0) {
        writeLearnSessionMessages(localUserId, args.courseId, fallbackSession.id, carriedMessages);
        writeLearnSessionTabMessages(
          localUserId,
          args.courseId,
          fallbackSession.id,
          carriedMessages,
        );
      } else if (fallbackSession.remoteState === 'local-only') {
        deleteLearnSessionMessages(localUserId, args.courseId, fallbackSession.id);
        writeLearnSessionComposerDraft(localUserId, args.courseId, fallbackSession.id, '');
      }
      if (fallbackSession.remoteState === 'local-only') {
        writeLearnSessionRemoteBase(localUserId, args.courseId, fallbackSession.id, {
          revision: 0,
          title: fallbackSession.title,
          messages: [],
          messageWindow: { hasMore: false, isComplete: true },
        });
      }
      writeLearnSessions(localUserId, args.courseId, nextSessions);
      setLearnSessions(nextSessions);
      clearMessagesFromRead();
      setLocalConversationReadyKey('');
      setRemoteConversationReadyKey('');
      router.replace(learnSessionHref(fallbackSession.id), { scroll: false });
      return fallbackSession;
    },
    [
      clearMessagesFromRead,
      learnSessionHref,
      localUserId,
      router,
      setLearnSessions,
      setLocalConversationReadyKey,
      setRemoteConversationReadyKey,
    ],
  );

  const deleteLearnMessage = useCallback(
    (messageId: string) => {
      if (activeCourseId) {
        rememberDeletedLearnMessageId(localUserId, activeCourseId, activeSessionId, messageId);
        void clearLearnChatMessageAttachments({
          ownerId: localUserId,
          courseId: activeCourseId,
          sessionId: activeSessionId,
          messageId,
        }).catch(() => undefined);
      }
      setMessages((current) => current.filter((message) => message.id !== messageId));
    },
    [activeCourseId, activeSessionId, localUserId, setMessages],
  );

  const copyLearnMessage = useCallback(async (message: LearnMessage) => {
    const text = copyableLearnMessageText(message);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard can be unavailable in some browser permission states.
    }
  }, []);

  const selectLearnSession = useCallback(
    (sessionId: string) => {
      if (!activeCourseId || sending) return;
      if (sessionId === activeSessionId) return;
      router.push(learnSessionHref(sessionId));
    },
    [activeCourseId, activeSessionId, learnSessionHref, router, sending],
  );

  const createNewLearnSession = useCallback(() => {
    if (!activeCourseId) return;
    if (learnSessionIsBlank(visibleMessages) && !draft.trim() && attachments.length === 0) return;
    const nextSessionId = makeLearnSessionId();
    registerLocalOnlyLearnSession({
      courseId: activeCourseId,
      sessionId: nextSessionId,
      resetMessages: true,
    });
    clearMessagesFromRead();
    const next = new URLSearchParams(searchParams.toString());
    next.set('courseId', activeCourseId);
    next.set('session', nextSessionId);
    router.push(`/learn?${next.toString()}`);
  }, [
    activeCourseId,
    attachments.length,
    clearMessagesFromRead,
    draft,
    registerLocalOnlyLearnSession,
    router,
    searchParams,
    visibleMessages,
  ]);

  const deleteLearnSession = useCallback(
    async (session: LearnChatSession) => {
      if (!activeCourseId) return;
      const deleteCourseId = activeCourseId;
      const deleteWasActiveSession = session.id === activeSessionId;
      const sessionMessages = deleteWasActiveSession
        ? visibleMessages
        : readLearnSessionMessages(localUserId, deleteCourseId, session.id);
      if (learnSessions.length <= 1 && learnSessionIsBlank(sessionMessages)) return;
      const localOnlyDraft = session.remoteState === 'local-only' && session.currentRevision === 0;

      const previousSessions = readLearnSessions(localUserId, deleteCourseId);
      const optimisticRemaining = previousSessions.filter((item) => item.id !== session.id);
      const pendingDeleteKey = learnSessionScopedKey(localUserId, deleteCourseId, session.id);
      pendingDeletedSessionKeysRef.current.add(pendingDeleteKey);
      writeLearnSessions(localUserId, deleteCourseId, optimisticRemaining);
      setDeletingLearnSessionIds((current) =>
        current.includes(session.id) ? current : [...current, session.id],
      );
      setPendingDeleteLearnSession(null);
      setLearnSessions((current) => current.filter((item) => item.id !== session.id));
      setLearnSessionListState((current) =>
        current.courseId === deleteCourseId
          ? {
              ...current,
              totalCount: localOnlyDraft
                ? Math.max(
                    optimisticRemaining.length,
                    current.totalCount > previousSessions.length
                      ? current.totalCount
                      : current.totalCount - 1,
                  )
                : Math.max(0, current.totalCount - 1),
            }
          : current,
      );
      if (deleteWasActiveSession) {
        replaceDeletedSessionWithFallback({
          courseId: deleteCourseId,
          deletedSessionId: session.id,
        });
      }

      try {
        if (!localOnlyDraft) {
          const remoteDeleted = await deleteRemoteLearnConversation(
            deleteCourseId,
            session.id,
            localUserId,
          );
          if (!remoteDeleted) {
            const restoredSessions = mergeLearnSessions(
              localUserId,
              deleteCourseId,
              readLearnSessions(localUserId, deleteCourseId),
              previousSessions,
            );
            writeLearnSessions(localUserId, deleteCourseId, restoredSessions);
            if (activeCourseIdRef.current === deleteCourseId) {
              setLearnSessions(restoredSessions);
              setLearnSessionListState((current) =>
                current.courseId === deleteCourseId
                  ? {
                      ...current,
                      totalCount: Math.max(current.totalCount + 1, restoredSessions.length),
                    }
                  : current,
              );
            }
            toast.error('远端会话没有删除成功，列表已经恢复。请重试。');
            return;
          }
        }

        rememberDeletedLearnSessionId(localUserId, deleteCourseId, session.id);
        dirtyConversationMessagesRef.current.delete(
          `${localUserId}:${deleteCourseId}:${session.id}`,
        );
        deleteLearnSessionMessages(localUserId, deleteCourseId, session.id);
        writeLearnSessionComposerDraft(localUserId, deleteCourseId, session.id, '');
        composerAttachmentsBySessionRef.current.delete(
          `${localUserId}:${deleteCourseId}:${session.id}`,
        );
        void clearLearnChatSessionAttachments({
          ownerId: localUserId,
          courseId: deleteCourseId,
          sessionId: session.id,
        }).catch(() => undefined);
        deleteLearnSessionRemoteBase(localUserId, deleteCourseId, session.id);
        toast.success(localOnlyDraft ? '本地草稿已删除。' : '会话已删除。');
      } catch (deleteError) {
        console.error('[learn] failed to delete session', deleteError);
        const restoredSessions = mergeLearnSessions(
          localUserId,
          deleteCourseId,
          readLearnSessions(localUserId, deleteCourseId),
          previousSessions,
        );
        writeLearnSessions(localUserId, deleteCourseId, restoredSessions);
        if (activeCourseIdRef.current === deleteCourseId) {
          setLearnSessions(restoredSessions);
          setLearnSessionListState((current) =>
            current.courseId === deleteCourseId
              ? {
                  ...current,
                  totalCount: Math.max(current.totalCount + 1, restoredSessions.length),
                }
              : current,
          );
        }
        toast.error('删除会话失败，列表已经恢复。请稍后再试。');
      } finally {
        pendingDeletedSessionKeysRef.current.delete(pendingDeleteKey);
        setDeletingLearnSessionIds((current) => current.filter((id) => id !== session.id));
      }
    },
    [
      activeCourseId,
      activeSessionId,
      learnSessions,
      localUserId,
      replaceDeletedSessionWithFallback,
      visibleMessages,
      activeCourseIdRef,
      composerAttachmentsBySessionRef,
      dirtyConversationMessagesRef,
      pendingDeletedSessionKeysRef,
      setDeletingLearnSessionIds,
      setLearnSessionListState,
      setLearnSessions,
      setPendingDeleteLearnSession,
    ],
  );

  const loadMoreLearnSessions = useCallback(async () => {
    if (!activeCourseId) return;
    const requestCourseId = activeCourseId;
    if (learnSessionListState.courseId !== requestCourseId) return;
    if (learnSessionListState.loadingMore) return;
    if (learnSessionListState.error && !learnSessionListState.hasMore) {
      setLearnSessionListRefreshAttempt((current) => current + 1);
      return;
    }
    if (!learnSessionListState.hasMore) return;
    const cursor = learnSessionListState.nextCursor;
    if (!cursor) {
      setLearnSessionListState((current) =>
        current.courseId === requestCourseId ? { ...current, hasMore: false } : current,
      );
      return;
    }

    setLearnSessionListState((current) =>
      current.courseId === requestCourseId
        ? { ...current, loadingMore: true, error: null }
        : current,
    );
    const page = await listRemoteLearnSessionsPage(requestCourseId, {
      cursor,
      limit: 5,
      ownerScope: localUserId,
    });
    if (
      activeCourseIdRef.current !== requestCourseId ||
      learnSessionListCourseIdRef.current !== requestCourseId
    ) {
      return;
    }
    if (!page || page.storage !== 'database') {
      setLearnSessionListState((current) =>
        current.courseId === requestCourseId
          ? {
              ...current,
              loadingMore: false,
              error: '更多会话暂时加载失败，请重试。',
            }
          : current,
      );
      return;
    }

    const mergedSessions = excludePendingDeletedLearnSessions(
      localUserId,
      requestCourseId,
      mergeLearnSessions(
        localUserId,
        requestCourseId,
        learnSessionsRef.current,
        page.sessions.map(remoteLearnSessionToLocal),
      ),
      pendingDeletedSessionKeysRef.current,
    );
    writeLearnSessions(localUserId, requestCourseId, mergedSessions);
    learnSessionsRef.current = mergedSessions;
    setLearnSessions(mergedSessions);
    setLearnSessionListState((current) =>
      current.courseId === requestCourseId
        ? {
            ...current,
            // totalCount is exact server metadata; merged length also covers
            // unsynced local drafts without inflating overlap between pages.
            totalCount: Math.max(page.totalCount, mergedSessions.length),
            hasMore: page.hasMore,
            nextCursor: page.nextCursor,
            loadingMore: false,
            error: null,
          }
        : current,
    );
  }, [
    activeCourseId,
    learnSessionListState,
    localUserId,
    activeCourseIdRef,
    learnSessionListCourseIdRef,
    learnSessionsRef,
    pendingDeletedSessionKeysRef,
    setLearnSessionListRefreshAttempt,
    setLearnSessionListState,
    setLearnSessions,
  ]);

  const loadOlderLearnMessages = useCallback(async () => {
    if (!activeCourseId || activeCourseId !== urlCourseId || !urlSessionId) return;
    const detailKey = activeMessageStoreKey;
    const pageState = remoteConversationMessagePage;
    if (!detailKey || !pageState || pageState.loading || !pageState.hasMore) return;
    const cursor = pageState.nextCursor;
    if (!cursor) {
      setRemoteConversationMessagePageState((current) =>
        current?.key === detailKey
          ? { ...current, error: '更早消息的游标不可用，请重新打开这条会话。' }
          : current,
      );
      return;
    }

    setRemoteConversationMessagePageState((current) =>
      current?.key === detailKey ? { ...current, loading: true, error: null } : current,
    );
    try {
      const remoteConversation = await loadRemoteLearnConversationOrThrow(
        activeCourseId,
        urlSessionId,
        localUserId,
        {
          before: cursor,
          messageLimit: pageState.limit,
          preserveLocalBaseline: true,
        },
      );
      if (activeMessageStoreKeyRef.current !== detailKey) return;
      if (remoteConversation.storage !== 'database' || !remoteConversation.session) {
        throw new Error('更早消息暂时不可用，请稍后重试。');
      }

      const deletedMessageIds = readDeletedLearnMessageIds(
        localUserId,
        activeCourseId,
        urlSessionId,
      );
      const serverDeletedMessageIds = new Set(remoteConversation.deletedMessageIds ?? []);
      const olderMessages = remoteConversation.messages
        .map(remoteMessageToLearnMessage)
        .filter(
          (message) =>
            !deletedMessageIds.has(message.id) && !serverDeletedMessageIds.has(message.id),
        );
      const scrollContainer = conversationScrollContainerRef.current;
      const previousScrollHeight = scrollContainer?.scrollHeight ?? 0;
      replaceMessagesFromRead(detailKey, (current) =>
        mergeOlderRemoteLearnMessages(olderMessages, current),
      );
      window.requestAnimationFrame(() => {
        const currentScrollContainer = conversationScrollContainerRef.current;
        if (
          !scrollContainer ||
          currentScrollContainer !== scrollContainer ||
          activeMessageStoreKeyRef.current !== detailKey
        ) {
          return;
        }
        currentScrollContainer.scrollTop +=
          currentScrollContainer.scrollHeight - previousScrollHeight;
      });

      if (remoteConversation.summary) {
        setRemoteConversationSummaryState({
          key: detailKey,
          summary: remoteConversation.summary,
        });
      }
      setRemoteConversationMessagePageState({
        key: detailKey,
        hasMore:
          remoteConversation.messagePage?.hasMore ??
          remoteConversation.messageWindow?.hasMore ??
          false,
        nextCursor: remoteConversation.messagePage?.nextCursor ?? null,
        limit: remoteConversation.messagePage?.limit ?? pageState.limit,
        loading: false,
        error: null,
      });
      const remoteBase = getRemoteLearnConversationBaseSnapshot(
        activeCourseId,
        urlSessionId,
        localUserId,
      );
      if (remoteBase) {
        writeLearnSessionRemoteBase(localUserId, activeCourseId, urlSessionId, remoteBase);
      }
      setLearnSessions((current) => {
        const nextSessions = mergeLearnSessions(localUserId, activeCourseId, current, [
          remoteLearnSessionToLocal(remoteConversation.session!),
        ]);
        writeLearnSessions(localUserId, activeCourseId, nextSessions);
        return nextSessions;
      });

      if (olderMessages.length > 0) {
        void hydrateLearnMessageAttachments({
          messages: olderMessages,
          ownerId: localUserId,
          courseId: activeCourseId,
          sessionId: urlSessionId,
        }).then((hydrated) => {
          if (activeMessageStoreKeyRef.current !== detailKey) {
            revokeLearnChatAttachmentUrls(hydrated.objectUrls.map((objectUrl) => ({ objectUrl })));
            return;
          }
          for (const objectUrl of hydrated.objectUrls) {
            hydratedAttachmentUrlsRef.current.add(objectUrl);
          }
          const hydratedById = new Map(hydrated.messages.map((message) => [message.id, message]));
          replaceMessagesFromRead(detailKey, (current) =>
            current.map((message) => hydratedById.get(message.id) ?? message),
          );
        });
      }
    } catch (loadError) {
      if (activeMessageStoreKeyRef.current !== detailKey) return;
      setRemoteConversationMessagePageState((current) =>
        current?.key === detailKey
          ? {
              ...current,
              loading: false,
              error:
                loadError instanceof Error ? loadError.message : '更早消息暂时不可用，请稍后重试。',
            }
          : current,
      );
    }
  }, [
    activeCourseId,
    activeMessageStoreKey,
    localUserId,
    remoteConversationMessagePage,
    replaceMessagesFromRead,
    urlCourseId,
    urlSessionId,
    activeMessageStoreKeyRef,
    conversationScrollContainerRef,
    hydratedAttachmentUrlsRef,
    setLearnSessions,
    setRemoteConversationMessagePageState,
    setRemoteConversationSummaryState,
  ]);
  return {
    replaceDeletedSessionWithFallback,
    registerLocalOnlyLearnSession,
    createNewLearnSession,
    learnSessionHref,
    selectLearnSession,
    loadOlderLearnMessages,
    copyLearnMessage,
    deleteLearnMessage,
    deleteLearnSession,
    loadMoreLearnSessions,
  };
}

export type SessionNavigation = ReturnType<typeof useSessionNavigation>;
