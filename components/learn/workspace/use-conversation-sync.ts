import { useEffect, type SetStateAction, type Dispatch, type RefObject } from 'react';
import {
  deleteLearnSessionRemoteBase,
  mergeLearnSessions,
  readDeletedLearnMessageIds,
  readDeletedLearnSessionIds,
  readLearnSessionDirtyMessages,
  readLearnSessionRemoteBase,
  readLearnSessions,
  rememberDeletedLearnSessionId,
  sortLearnSessionsForList,
  writeDeletedLearnMessageIds,
  writeLearnSessionDirtyMessages,
  writeLearnSessionRemoteBase,
  writeLearnSessions,
  type LearnChatSession,
} from '@/features/learn-conversations/client/local-session-cache';
import {
  getRemoteLearnConversationBaseSnapshot,
  getRemoteLearnConversationSyncError,
  listRemoteLearnSessionsPage,
  loadRemoteLearnConversationOrThrow,
  syncRemoteLearnConversation,
  type RemoteLearnMessagePayload,
} from '@/features/learn-conversations/client/remote-conversation-api';
import { buildTeacherChatCardGalleryMessages } from '@/features/qa/frontend-preview/teacher-chat-card-gallery';
import { toast } from '@/lib/notifications/client-toast';
import { useSettingsStore } from '@/lib/store/settings';
import { findLocalDemoTeacherHomeCourse } from '@/lib/teacher/local-demo-fixtures';
import { revokeLearnChatAttachmentUrls } from '@/lib/utils/learn-chat-attachment-storage';
import type { LearnImageAttachment, LearnMessage } from './chat-types';
import {
  deleteLearnSessionMessages,
  excludePendingDeletedLearnSessions,
  hydrateLearnMessageAttachments,
  learnConversationSyncSignature,
  learnMessageHasContent,
  learnMessageToRemotePayload,
  learnSessionTitleFromMessages,
  learnSessionUpdatedAtFromMessages,
  mergeOlderRemoteLearnMessages,
  mergeRemoteAndLocalLearnMessages,
  mergeRemoteAuthoritativeLearnMessages,
  pruneDuplicateBlankLearnSessions,
  readLearnSessionMessages,
  readLearnSessionTabMessages,
  remoteLearnMessagePayloadEqual,
  remoteLearnSessionToLocal,
  remoteMessageToLearnMessage,
  writeLearnSessionMessages,
  writeLearnSessionTabMessages,
} from './conversation';
import type { ConversationState } from './use-conversation-state';
import type { CourseRequests } from './use-course-requests';
import type { SessionNavigation } from './use-session-navigation';

type ConversationSyncOptions = {
  activeCourseId: string | null;
  urlCourseId: string;
  conversation: ConversationState;
  setInitialBootSettledKey: Dispatch<SetStateAction<string>>;
  localUserId: string;
  activeSessionId: string;
  navigation: Pick<
    SessionNavigation,
    'replaceDeletedSessionWithFallback' | 'registerLocalOnlyLearnSession'
  >;
  draftSessionId: string;
  urlSessionId: string;
  composerAttachmentsBySessionRef: RefObject<Map<string, LearnImageAttachment[]>>;
  uiPreviewMode: boolean;
  teacherChatMode: boolean;
  activeCourseBootKey: string;
  hydrated: boolean;
  isLoggedIn: boolean;
  requests: Pick<
    CourseRequests,
    'enqueueInitialLearnBootRequest' | 'enqueueDeferredLearnDataRequest'
  >;
  activeCourseIdRef: RefObject<string | null>;
  firstResourceRoundReady: boolean;
  activeMessageStoreKey: string;
  initialBootSettled: boolean;
};

export function useConversationSync({
  activeCourseId,
  urlCourseId,
  conversation,
  setInitialBootSettledKey,
  localUserId,
  activeSessionId,
  navigation,
  draftSessionId,
  urlSessionId,
  composerAttachmentsBySessionRef,
  uiPreviewMode,
  teacherChatMode,
  activeCourseBootKey,
  hydrated,
  isLoggedIn,
  requests,
  activeCourseIdRef,
  firstResourceRoundReady,
  activeMessageStoreKey,
  initialBootSettled,
}: ConversationSyncOptions) {
  const {
    setLearnSessions,
    clearMessagesFromRead,
    setLocalConversationReadyKey,
    setRemoteConversationReadyKey,
    setRemoteConversationLoadError,
    setRemoteConversationSyncError,
    dirtyConversationMessagesRef,
    activeMessageStoreKeyRef,
    hydratedAttachmentUrlsRef,
    replaceMessagesFromRead,
    learnSessionListCourseIdRef,
    setLearnSessionListState,
    activeMessagesRef,
    lastSyncedConversationRef,
    setMessages,
    pendingDeletedSessionKeysRef,
    learnSessionsRef,
    learnSessionListRefreshAttempt,
    setRemoteConversationSummaryState,
    setRemoteConversationMessagePageState,
    remoteConversationLoadAttempt,
    messageStoreKey,
    messages,
    lastPersistedMessagesRef,
    remoteConversationReadyKey,
    sending,
    remoteConversationSyncAttempt,
  } = conversation;
  const { replaceDeletedSessionWithFallback, registerLocalOnlyLearnSession } = navigation;
  const { enqueueInitialLearnBootRequest, enqueueDeferredLearnDataRequest } = requests;
  const fetchServerProviders = useSettingsStore((state) => state.fetchServerProviders);

  useEffect(() => {
    if (activeCourseId && activeCourseId !== urlCourseId) return;
    if (!activeCourseId) {
      setLearnSessions([]);
      clearMessagesFromRead();
      setLocalConversationReadyKey('');
      setRemoteConversationReadyKey('');
      setInitialBootSettledKey('');
      setRemoteConversationLoadError(null);
      setRemoteConversationSyncError(null);
      return;
    }
    const locallyDeletedSessionIds = readDeletedLearnSessionIds(localUserId, activeCourseId);
    if (locallyDeletedSessionIds.has(activeSessionId)) {
      replaceDeletedSessionWithFallback({
        courseId: activeCourseId,
        deletedSessionId: activeSessionId,
      });
      return;
    }
    let alive = true;
    const hydrationRequestKeys = new Set<string>();
    const now = Date.now();
    const nextStoreKey = `${localUserId}:${activeCourseId}:${activeSessionId}`;
    const persistedDirtyMessages = readLearnSessionDirtyMessages(
      localUserId,
      activeCourseId,
      activeSessionId,
    );
    if (persistedDirtyMessages.length > 0) {
      const dirtyById =
        dirtyConversationMessagesRef.current.get(nextStoreKey) ??
        new Map<string, RemoteLearnMessagePayload>();
      for (const message of persistedDirtyMessages) {
        if (!dirtyById.has(message.id)) dirtyById.set(message.id, message);
      }
      dirtyConversationMessagesRef.current.set(nextStoreKey, dirtyById);
    }
    const hydrateRestoredAttachments = (candidateMessages: LearnMessage[]) => {
      const pendingMessages = candidateMessages.filter((message) => {
        const hasUnhydratedAttachment = message.attachments?.some(
          (attachment) => !attachment.dataUrl || !attachment.objectUrl,
        );
        if (!hasUnhydratedAttachment) return false;
        const requestKey = `${message.id}:${message.attachments
          ?.map((attachment) => attachment.id)
          .join(',')}`;
        if (hydrationRequestKeys.has(requestKey)) return false;
        hydrationRequestKeys.add(requestKey);
        return true;
      });
      if (!pendingMessages.length) return;
      void hydrateLearnMessageAttachments({
        messages: pendingMessages,
        ownerId: localUserId,
        courseId: activeCourseId,
        sessionId: activeSessionId,
      }).then((hydrated) => {
        if (!alive || activeMessageStoreKeyRef.current !== nextStoreKey) {
          revokeLearnChatAttachmentUrls(hydrated.objectUrls.map((objectUrl) => ({ objectUrl })));
          return;
        }
        for (const objectUrl of hydrated.objectUrls) {
          hydratedAttachmentUrlsRef.current.add(objectUrl);
        }
        const hydratedById = new Map(
          hydrated.messages.map((message) => [message.id, message.attachments]),
        );
        replaceMessagesFromRead(nextStoreKey, (current) =>
          current.map((message) => {
            const hydratedAttachments = hydratedById.get(message.id);
            return hydratedAttachments ? { ...message, attachments: hydratedAttachments } : message;
          }),
        );
      });
    };
    setLocalConversationReadyKey('');
    setRemoteConversationReadyKey('');
    setRemoteConversationLoadError(null);
    setRemoteConversationSyncError(null);
    let existing = readLearnSessions(localUserId, activeCourseId);
    const canonicalDraftSession = existing.find((session) => session.id === activeSessionId);
    if (
      activeSessionId === draftSessionId &&
      canonicalDraftSession?.remoteState !== 'local-only' &&
      canonicalDraftSession?.remoteState !== 'remote'
    ) {
      // Older builds could pair this component-generated canonical key with
      // the previous conversation body. Its identity is known locally, so
      // repair that one key without guessing from title or message count.
      registerLocalOnlyLearnSession({
        courseId: activeCourseId,
        sessionId: activeSessionId,
        resetMessages: true,
      });
      clearMessagesFromRead();
      existing = readLearnSessions(localUserId, activeCourseId);
    }
    const byId = new Map<string, LearnChatSession>();
    for (const session of existing) byId.set(session.id, session);
    if (urlSessionId) {
      const currentSession = byId.get(activeSessionId);
      byId.set(activeSessionId, {
        id: activeSessionId,
        title:
          currentSession?.title && currentSession.title !== '默认学习会话'
            ? currentSession.title
            : '新对话',
        createdAt: currentSession?.createdAt ?? now,
        updatedAt: currentSession?.updatedAt ?? now,
        messageCount: currentSession?.messageCount ?? 0,
        currentRevision:
          currentSession?.currentRevision ?? (activeSessionId === draftSessionId ? 0 : undefined),
        remoteState: currentSession?.remoteState,
      });
    }
    const nextSessions = pruneDuplicateBlankLearnSessions(
      localUserId,
      activeCourseId,
      sortLearnSessionsForList(localUserId, activeCourseId, Array.from(byId.values())),
      activeSessionId,
      (sessionId) =>
        Boolean(
          composerAttachmentsBySessionRef.current.get(
            `${localUserId}:${activeCourseId}:${sessionId}`,
          )?.length,
        ),
    ).slice(0, 5);
    if (learnSessionListCourseIdRef.current !== activeCourseId) {
      setLearnSessions(nextSessions);
      setLearnSessionListState({
        courseId: activeCourseId,
        totalCount: nextSessions.length,
        hasMore: false,
        nextCursor: null,
        loading: true,
        loadingMore: false,
        error: null,
      });
    }
    const readCurrentTabMessages = () => {
      const inMemory = activeMessagesRef.current;
      if (inMemory?.key === nextStoreKey) return inMemory.messages;
      return (
        readLearnSessionTabMessages(localUserId, activeCourseId, activeSessionId) ??
        readLearnSessionMessages(localUserId, activeCourseId, activeSessionId)
      );
    };
    const localMessages = readCurrentTabMessages();
    const previewCourse = findLocalDemoTeacherHomeCourse(activeCourseId);
    const seededMessages =
      uiPreviewMode && teacherChatMode
        ? (buildTeacherChatCardGalleryMessages({
            courseId: activeCourseId,
            courseName: previewCourse?.name || previewCourse?.courseCode || activeCourseId,
          }) as LearnMessage[])
        : localMessages;
    replaceMessagesFromRead(nextStoreKey, seededMessages);
    setLocalConversationReadyKey(nextStoreKey);
    hydrateRestoredAttachments(localMessages);

    if (!urlSessionId) {
      lastSyncedConversationRef.current = learnConversationSyncSignature({
        key: nextStoreKey,
        title: '新对话',
        messages: [],
        deletedMessageIds: [],
      });
      setRemoteConversationReadyKey(nextStoreKey);
    }

    return () => {
      alive = false;
    };
  }, [
    activeCourseId,
    activeSessionId,
    clearMessagesFromRead,
    draftSessionId,
    localUserId,
    registerLocalOnlyLearnSession,
    replaceDeletedSessionWithFallback,
    replaceMessagesFromRead,
    setMessages,
    teacherChatMode,
    uiPreviewMode,
    urlCourseId,
    urlSessionId,
    activeMessageStoreKeyRef,
    activeMessagesRef,
    composerAttachmentsBySessionRef,
    dirtyConversationMessagesRef,
    hydratedAttachmentUrlsRef,
    lastSyncedConversationRef,
    learnSessionListCourseIdRef,
    setInitialBootSettledKey,
    setLearnSessionListState,
    setLearnSessions,
    setLocalConversationReadyKey,
    setRemoteConversationLoadError,
    setRemoteConversationReadyKey,
    setRemoteConversationSyncError,
  ]);

  useEffect(() => {
    if (activeCourseId && activeCourseId !== urlCourseId) return;
    if (!activeCourseId || !activeCourseBootKey) {
      setInitialBootSettledKey('');
      return;
    }
    if (!hydrated || !isLoggedIn) return;
    let alive = true;
    const courseId = activeCourseId;
    const controller = new AbortController();
    const cachedSessions = excludePendingDeletedLearnSessions(
      localUserId,
      courseId,
      sortLearnSessionsForList(localUserId, courseId, readLearnSessions(localUserId, courseId)),
      pendingDeletedSessionKeysRef.current,
    );
    setLearnSessions(cachedSessions);
    setLearnSessionListState({
      courseId,
      totalCount: cachedSessions.length,
      hasMore: false,
      nextCursor: null,
      loading: true,
      loadingMore: false,
      error: null,
    });

    // Conversation names are the only remote history needed for the first
    // screen. Enqueue this metadata-only read as soon as auth and the route
    // course id are known, while sharing the same max-one database lane as
    // course detail and resources. It never fetches a message body.
    void enqueueInitialLearnBootRequest({
      key: activeCourseBootKey,
      request: async () => {
        const response = await listRemoteLearnSessionsPage(courseId, {
          limit: 5,
          ownerScope: localUserId,
          signal: controller.signal,
        });
        if (!response) {
          throw new DOMException(
            '最近会话同步失败，当前显示本地记录。',
            'LearnDatabaseTimeoutError',
          );
        }
        return response;
      },
    })
      .then((remoteSessions) => {
        if (!alive || activeCourseIdRef.current !== courseId) return;
        if (remoteSessions.storage !== 'database') {
          throw new Error('云端会话列表暂时不可用，当前显示本机记录。');
        }
        const latestCachedSessions = readLearnSessions(localUserId, courseId);
        const mergedSessions = excludePendingDeletedLearnSessions(
          localUserId,
          courseId,
          mergeLearnSessions(
            localUserId,
            courseId,
            mergeLearnSessions(
              localUserId,
              courseId,
              latestCachedSessions,
              learnSessionsRef.current,
            ),
            remoteSessions.sessions.map(remoteLearnSessionToLocal),
          ),
          pendingDeletedSessionKeysRef.current,
        );
        writeLearnSessions(localUserId, courseId, mergedSessions);
        setLearnSessions(mergedSessions);
        setLearnSessionListState({
          courseId,
          totalCount: Math.max(remoteSessions.totalCount, mergedSessions.length),
          hasMore: remoteSessions.hasMore,
          nextCursor: remoteSessions.nextCursor,
          loading: false,
          loadingMore: false,
          error: null,
        });
      })
      .catch((sessionListError) => {
        if (!alive || activeCourseIdRef.current !== courseId) return;
        setLearnSessionListState((current) =>
          current.courseId === courseId
            ? {
                ...current,
                loading: false,
                error:
                  sessionListError instanceof Error
                    ? sessionListError.message
                    : '最近会话同步失败，当前显示本地记录。',
              }
            : current,
        );
      })
      .finally(() => {
        if (!alive || activeCourseIdRef.current !== courseId) return;
        setLearnSessionListState((current) =>
          current.courseId === courseId ? { ...current, loading: false } : current,
        );
      });

    return () => {
      alive = false;
      controller.abort(new DOMException('课程已切换', 'AbortError'));
    };
  }, [
    activeCourseBootKey,
    activeCourseId,
    enqueueInitialLearnBootRequest,
    hydrated,
    isLoggedIn,
    learnSessionListRefreshAttempt,
    localUserId,
    urlCourseId,
    activeCourseIdRef,
    learnSessionsRef,
    pendingDeletedSessionKeysRef,
    setInitialBootSettledKey,
    setLearnSessionListState,
    setLearnSessions,
  ]);

  useEffect(() => {
    if (!activeCourseId) {
      void fetchServerProviders();
      return;
    }
    if (!firstResourceRoundReady) return;
    void enqueueDeferredLearnDataRequest({
      courseId: activeCourseId,
      request: fetchServerProviders,
    }).catch(() => undefined);
  }, [
    activeCourseId,
    enqueueDeferredLearnDataRequest,
    fetchServerProviders,
    firstResourceRoundReady,
  ]);

  useEffect(() => {
    if (!activeCourseId || activeCourseId !== urlCourseId || !urlSessionId) return;
    let alive = true;
    const courseId = activeCourseId;
    const sessionId = urlSessionId;
    const detailKey = activeMessageStoreKey;
    setRemoteConversationReadyKey('');
    setRemoteConversationSummaryState(null);
    setRemoteConversationMessagePageState(null);
    setRemoteConversationLoadError(null);

    const selectedLocalSession = readLearnSessions(localUserId, courseId).find(
      (session) => session.id === sessionId,
    );
    // Only an explicit marker written before client-side navigation can bypass
    // detail. An arbitrary/copied URL has no marker and must still verify the
    // server even when its title or cached message count looks blank.
    if (
      selectedLocalSession?.remoteState === 'local-only' &&
      selectedLocalSession.currentRevision === 0
    ) {
      writeLearnSessionRemoteBase(localUserId, courseId, sessionId, {
        revision: 0,
        title: selectedLocalSession.title,
        messages: [],
        messageWindow: { hasMore: false, isComplete: true },
      });
      setRemoteConversationMessagePageState({
        key: detailKey,
        hasMore: false,
        nextCursor: null,
        limit: 30,
        loading: false,
        error: null,
      });
      setRemoteConversationReadyKey(detailKey);
      return;
    }

    const controller = new AbortController();
    void loadRemoteLearnConversationOrThrow(courseId, sessionId, localUserId, {
      signal: controller.signal,
    })
      .then(async (remoteConversation) => {
        if (!alive || activeMessageStoreKeyRef.current !== detailKey) return;
        const remoteRevision =
          remoteConversation.currentRevision ?? remoteConversation.session?.currentRevision ?? 0;
        if (
          remoteConversation.storage === 'database' &&
          remoteConversation.session === null &&
          remoteRevision > 0
        ) {
          rememberDeletedLearnSessionId(localUserId, courseId, sessionId);
          deleteLearnSessionMessages(localUserId, courseId, sessionId);
          deleteLearnSessionRemoteBase(localUserId, courseId, sessionId);
          setLearnSessions((current) => current.filter((session) => session.id !== sessionId));
          replaceDeletedSessionWithFallback({
            courseId,
            deletedSessionId: sessionId,
          });
          toast.info('这条会话已在其他位置删除，已为你打开下一条会话。');
          return;
        }
        if (
          remoteConversation.storage === 'database' &&
          remoteConversation.session === null &&
          remoteRevision === 0
        ) {
          const dirtyById =
            dirtyConversationMessagesRef.current.get(detailKey) ??
            new Map(
              readLearnSessionDirtyMessages(localUserId, courseId, sessionId).map((message) => [
                message.id,
                message,
              ]),
            );
          if (dirtyById.size > 0) {
            dirtyConversationMessagesRef.current.set(detailKey, dirtyById);
          }
          const currentMessages =
            activeMessagesRef.current?.key === detailKey ? activeMessagesRef.current.messages : [];
          const currentById = new Map(currentMessages.map((message) => [message.id, message]));
          const retainedDirtyMessages = Array.from(dirtyById.values())
            .map((payload) => {
              const currentMessage = currentById.get(payload.id);
              return currentMessage &&
                remoteLearnMessagePayloadEqual(learnMessageToRemotePayload(currentMessage), payload)
                ? currentMessage
                : remoteMessageToLearnMessage(payload);
            })
            .sort(
              (left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id),
            );
          if (retainedDirtyMessages.length === 0) {
            // A revision-zero miss proves the server has no body. Clean cached
            // messages under this key came from an old key-pairing bug and must
            // not be promoted into writes.
            deleteLearnSessionMessages(localUserId, courseId, sessionId);
            dirtyConversationMessagesRef.current.delete(detailKey);
          } else {
            writeLearnSessionMessages(localUserId, courseId, sessionId, retainedDirtyMessages);
            writeLearnSessionTabMessages(localUserId, courseId, sessionId, retainedDirtyMessages);
          }
          replaceMessagesFromRead(detailKey, retainedDirtyMessages);
          writeLearnSessionRemoteBase(localUserId, courseId, sessionId, {
            revision: 0,
            title: learnSessionTitleFromMessages(retainedDirtyMessages, '新对话'),
            messages: [],
            messageWindow: { hasMore: false, isComplete: true },
          });
          setRemoteConversationMessagePageState({
            key: detailKey,
            hasMore: false,
            nextCursor: null,
            limit: 30,
            loading: false,
            error: null,
          });
          setLearnSessions((current) => {
            const currentSession = current.find((session) => session.id === sessionId);
            const now = Date.now();
            const verifiedLocalSession: LearnChatSession = {
              id: sessionId,
              title: learnSessionTitleFromMessages(
                retainedDirtyMessages,
                currentSession?.title ?? '新对话',
              ),
              createdAt: currentSession?.createdAt ?? now,
              updatedAt: currentSession?.updatedAt ?? now,
              messageCount: retainedDirtyMessages.filter(learnMessageHasContent).length,
              currentRevision: 0,
              remoteState: 'local-only',
            };
            const nextSessions = sortLearnSessionsForList(localUserId, courseId, [
              verifiedLocalSession,
              ...current.filter((session) => session.id !== sessionId),
            ]);
            writeLearnSessions(localUserId, courseId, nextSessions);
            return nextSessions;
          });
          setRemoteConversationReadyKey(detailKey);
          setRemoteConversationLoadError(null);
          return;
        }
        if (remoteConversation.storage !== 'database' || !remoteConversation.session) {
          setRemoteConversationLoadError('远端会话暂时不可用，当前保留本地内容。');
          return;
        }
        setRemoteConversationSummaryState(
          remoteConversation.summary
            ? {
                key: detailKey,
                summary: remoteConversation.summary,
              }
            : null,
        );
        setRemoteConversationMessagePageState({
          key: detailKey,
          hasMore:
            remoteConversation.messagePage?.hasMore ??
            remoteConversation.messageWindow?.hasMore ??
            false,
          nextCursor: remoteConversation.messagePage?.nextCursor ?? null,
          limit: remoteConversation.messagePage?.limit ?? 30,
          loading: false,
          error: null,
        });

        const localMessages =
          readLearnSessionTabMessages(localUserId, courseId, sessionId) ??
          readLearnSessionMessages(localUserId, courseId, sessionId);
        const latestLocalMessages = localMessages.filter((message) => !message.transient);
        const remoteMessages = remoteConversation.messages.map(remoteMessageToLearnMessage);
        const remotePayloads = remoteMessages.map(learnMessageToRemotePayload);
        const dirtyById = dirtyConversationMessagesRef.current.get(detailKey);
        if (dirtyById) {
          const remoteById = new Map(remotePayloads.map((message) => [message.id, message]));
          for (const messageId of dirtyById.keys()) {
            // Message ids are immutable turn identities. Once an id exists in
            // the database, the server copy is authoritative during hydration.
            // This lets stale tabs converge instead of endlessly overwriting
            // different cached metadata for the same visible message.
            if (remoteById.has(messageId)) dirtyById.delete(messageId);
          }
          if (dirtyById.size === 0) dirtyConversationMessagesRef.current.delete(detailKey);
          writeLearnSessionDirtyMessages(
            localUserId,
            courseId,
            sessionId,
            Array.from(dirtyById.values()),
          );
        }
        const persistedRemoteBase = readLearnSessionRemoteBase(localUserId, courseId, sessionId);
        const validRemoteBase =
          persistedRemoteBase && persistedRemoteBase.revision <= remoteRevision
            ? persistedRemoteBase
            : null;
        const canInferRemoteDeletions =
          validRemoteBase?.messageWindow?.isComplete === true &&
          remoteConversation.messageWindow?.isComplete === true;
        let mergedMessages =
          canInferRemoteDeletions && validRemoteBase
            ? mergeRemoteAndLocalLearnMessages(
                validRemoteBase.messages,
                remoteMessages,
                latestLocalMessages,
              )
            : mergeRemoteAuthoritativeLearnMessages(remoteMessages, latestLocalMessages);
        const pendingDirtyMessages = Array.from(dirtyById?.values() ?? []).map(
          remoteMessageToLearnMessage,
        );
        if (pendingDirtyMessages.length > 0) {
          // The server owns every clean overlapping id, while an explicit
          // local dirty operation must remain visible until that exact payload
          // is acknowledged.
          mergedMessages = mergeOlderRemoteLearnMessages(mergedMessages, pendingDirtyMessages);
        }
        const deletedMessageIds = readDeletedLearnMessageIds(localUserId, courseId, sessionId);
        const serverDeletedMessageIds = new Set(remoteConversation.deletedMessageIds ?? []);
        mergedMessages = mergedMessages.filter(
          (message) =>
            !deletedMessageIds.has(message.id) && !serverDeletedMessageIds.has(message.id),
        );
        writeLearnSessionRemoteBase(localUserId, courseId, sessionId, {
          revision: remoteRevision,
          title: remoteConversation.session.title,
          messages: remotePayloads,
          messageWindow: remoteConversation.messageWindow,
        });
        writeLearnSessionMessages(localUserId, courseId, sessionId, mergedMessages);
        writeLearnSessionTabMessages(localUserId, courseId, sessionId, mergedMessages);
        const acceptedRemoteSnapshot =
          JSON.stringify(mergedMessages.map(learnMessageToRemotePayload)) ===
          JSON.stringify(remotePayloads);
        lastSyncedConversationRef.current =
          acceptedRemoteSnapshot && deletedMessageIds.size === 0
            ? learnConversationSyncSignature({
                key: detailKey,
                title: remoteConversation.session.title,
                messages: remotePayloads,
                deletedMessageIds: [],
              })
            : '';
        replaceMessagesFromRead(detailKey, mergedMessages);
        const hydratedMessages = await hydrateLearnMessageAttachments({
          messages: mergedMessages,
          ownerId: localUserId,
          courseId,
          sessionId,
        });
        if (!alive || activeMessageStoreKeyRef.current !== detailKey) {
          revokeLearnChatAttachmentUrls(
            hydratedMessages.objectUrls.map((objectUrl) => ({ objectUrl })),
          );
          return;
        }
        for (const objectUrl of hydratedMessages.objectUrls) {
          hydratedAttachmentUrlsRef.current.add(objectUrl);
        }
        replaceMessagesFromRead(detailKey, hydratedMessages.messages);
        setLearnSessions((current) => {
          const nextSessions = mergeLearnSessions(localUserId, courseId, current, [
            remoteLearnSessionToLocal(remoteConversation.session!),
          ]);
          writeLearnSessions(localUserId, courseId, nextSessions);
          return nextSessions;
        });
        setRemoteConversationLoadError(null);
        setRemoteConversationReadyKey(detailKey);
      })
      .catch((detailError) => {
        if (!alive || activeMessageStoreKeyRef.current !== detailKey) return;
        setRemoteConversationMessagePageState(null);
        setRemoteConversationLoadError(
          detailError instanceof Error ? detailError.message : '远端会话加载失败',
        );
      });

    return () => {
      alive = false;
      controller.abort(new DOMException('会话已切换', 'AbortError'));
    };
  }, [
    activeCourseId,
    activeMessageStoreKey,
    localUserId,
    remoteConversationLoadAttempt,
    replaceDeletedSessionWithFallback,
    replaceMessagesFromRead,
    urlCourseId,
    urlSessionId,
    activeMessageStoreKeyRef,
    activeMessagesRef,
    dirtyConversationMessagesRef,
    hydratedAttachmentUrlsRef,
    lastSyncedConversationRef,
    setLearnSessions,
    setRemoteConversationLoadError,
    setRemoteConversationMessagePageState,
    setRemoteConversationReadyKey,
    setRemoteConversationSummaryState,
  ]);

  useEffect(() => {
    if (!activeCourseId) return;
    if (messageStoreKey !== activeMessageStoreKey) return;
    const persistentMessages = messages.filter((message) => !message.transient);
    const persistedMarker = lastPersistedMessagesRef.current;
    const persistentStateChanged =
      persistedMarker.key !== activeMessageStoreKey ||
      persistedMarker.messages.length !== persistentMessages.length ||
      !persistedMarker.messages.every((message, index) => message === persistentMessages[index]);
    if (!urlSessionId && persistentMessages.length === 0) return;
    const cachedCurrentSession = readLearnSessions(localUserId, activeCourseId).find(
      (session) => session.id === activeSessionId,
    );
    const cachedTitle = cachedCurrentSession?.title?.trim() || '';
    const syncTitle =
      cachedTitle &&
      cachedTitle !== '新对话' &&
      cachedTitle !== '默认学习会话' &&
      !/^新会话\s+\d+$/.test(cachedTitle)
        ? cachedTitle
        : learnSessionTitleFromMessages(persistentMessages, '新对话');
    if (persistentStateChanged) {
      lastPersistedMessagesRef.current = {
        key: activeMessageStoreKey,
        messages: persistentMessages,
      };
      writeLearnSessionMessages(localUserId, activeCourseId, activeSessionId, persistentMessages);
      writeLearnSessionTabMessages(
        localUserId,
        activeCourseId,
        activeSessionId,
        persistentMessages,
      );
      setLearnSessions((current) => {
        const now = Date.now();
        const latestMessageUpdatedAt = learnSessionUpdatedAtFromMessages(persistentMessages);
        const byId = new Map<string, LearnChatSession>();
        for (const session of current) byId.set(session.id, session);
        const currentSession = byId.get(activeSessionId);
        const fallbackTitle =
          currentSession?.title &&
          currentSession.title !== '默认学习会话' &&
          !/^新会话\s+\d+$/.test(currentSession.title)
            ? currentSession.title
            : '新对话';
        byId.set(activeSessionId, {
          id: activeSessionId,
          title: learnSessionTitleFromMessages(persistentMessages, fallbackTitle),
          createdAt: currentSession?.createdAt ?? now,
          updatedAt: latestMessageUpdatedAt ?? currentSession?.updatedAt ?? now,
          messageCount: Math.max(
            currentSession?.messageCount ?? 0,
            persistentMessages.filter(learnMessageHasContent).length,
          ),
          currentRevision: currentSession?.currentRevision,
          remoteState: currentSession?.remoteState,
        });
        const nextSessions = pruneDuplicateBlankLearnSessions(
          localUserId,
          activeCourseId,
          sortLearnSessionsForList(localUserId, activeCourseId, Array.from(byId.values())),
          activeSessionId,
          (sessionId) =>
            Boolean(
              composerAttachmentsBySessionRef.current.get(
                `${localUserId}:${activeCourseId}:${sessionId}`,
              )?.length,
            ),
        );
        writeLearnSessions(localUserId, activeCourseId, nextSessions);
        return nextSessions;
      });
    }
    const dirtyById = dirtyConversationMessagesRef.current.get(activeMessageStoreKey);
    const dirtyMessages = dirtyById ? Array.from(dirtyById.values()) : [];
    writeLearnSessionDirtyMessages(localUserId, activeCourseId, activeSessionId, dirtyMessages);
    if (remoteConversationReadyKey !== activeMessageStoreKey) return;
    if (!initialBootSettled) return;
    // A streaming turn may update the assistant message dozens of times per
    // second. Persist the completed turn once instead of competing with the SSE
    // reader and repeatedly reconciling the same conversation revision.
    if (sending) return;

    const deletedMessageIds = Array.from(
      readDeletedLearnMessageIds(localUserId, activeCourseId, activeSessionId),
    ).sort();
    if (dirtyMessages.length === 0 && deletedMessageIds.length === 0) return;
    const syncSignature = learnConversationSyncSignature({
      key: activeMessageStoreKey,
      title: syncTitle,
      messages: dirtyMessages,
      deletedMessageIds,
    });
    if (lastSyncedConversationRef.current === syncSignature) return;
    lastSyncedConversationRef.current = syncSignature;
    setRemoteConversationSummaryState((current) =>
      current?.key === activeMessageStoreKey ? null : current,
    );
    setRemoteConversationSyncError(null);
    void syncRemoteLearnConversation({
      courseId: activeCourseId,
      sessionId: activeSessionId,
      title: syncTitle,
      messages: dirtyMessages,
      dirtyMessages,
      deletedMessageIds,
      ownerScope: localUserId,
    }).then((ok) => {
      if (ok) {
        const submittedDeletedMessageIdSet = new Set(deletedMessageIds);
        const currentDirtyById = dirtyConversationMessagesRef.current.get(activeMessageStoreKey);
        if (currentDirtyById) {
          for (const submittedMessage of dirtyMessages) {
            if (
              remoteLearnMessagePayloadEqual(
                currentDirtyById.get(submittedMessage.id),
                submittedMessage,
              )
            ) {
              currentDirtyById.delete(submittedMessage.id);
            }
          }
          if (currentDirtyById.size === 0) {
            dirtyConversationMessagesRef.current.delete(activeMessageStoreKey);
          }
          writeLearnSessionDirtyMessages(
            localUserId,
            activeCourseId,
            activeSessionId,
            Array.from(currentDirtyById.values()),
          );
        }
        const acceptedBase = getRemoteLearnConversationBaseSnapshot(
          activeCourseId,
          activeSessionId,
          localUserId,
        );
        if (acceptedBase) {
          writeLearnSessionRemoteBase(localUserId, activeCourseId, activeSessionId, acceptedBase);
          setLearnSessions((current) => {
            const nextSessions = current.map((session) =>
              session.id === activeSessionId
                ? {
                    ...session,
                    currentRevision: acceptedBase.revision,
                    remoteState: 'remote' as const,
                  }
                : session,
            );
            writeLearnSessions(localUserId, activeCourseId, nextSessions);
            return nextSessions;
          });
          const pendingDeletedMessageIds = readDeletedLearnMessageIds(
            localUserId,
            activeCourseId,
            activeSessionId,
          );
          const remainingDeletedMessageIds = new Set(
            Array.from(pendingDeletedMessageIds).filter(
              (id) => !submittedDeletedMessageIdSet.has(id),
            ),
          );
          writeDeletedLearnMessageIds(
            localUserId,
            activeCourseId,
            activeSessionId,
            remainingDeletedMessageIds,
          );
        }
        if (activeMessageStoreKeyRef.current === activeMessageStoreKey) {
          setRemoteConversationSyncError(null);
        }
      } else if (
        activeMessageStoreKeyRef.current === activeMessageStoreKey &&
        lastSyncedConversationRef.current === syncSignature
      ) {
        lastSyncedConversationRef.current = '';
        setRemoteConversationSyncError(
          getRemoteLearnConversationSyncError(activeCourseId, activeSessionId, localUserId) ||
            '远端会话没有接受本次同步，本地消息仍保留。',
        );
      }
    });
  }, [
    activeCourseId,
    activeMessageStoreKey,
    activeSessionId,
    initialBootSettled,
    localUserId,
    messageStoreKey,
    messages,
    remoteConversationReadyKey,
    remoteConversationSyncAttempt,
    sending,
    urlSessionId,
    activeMessageStoreKeyRef,
    composerAttachmentsBySessionRef,
    dirtyConversationMessagesRef,
    lastPersistedMessagesRef,
    lastSyncedConversationRef,
    setLearnSessions,
    setRemoteConversationSummaryState,
    setRemoteConversationSyncError,
  ]);
}
