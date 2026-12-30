import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from 'react';
import {
  deletedLearnMessageIdsKey,
  learnSessionIndexKey,
  readDeletedLearnMessageIds,
  readLearnSessions,
  type LearnChatSession,
} from '@/features/learn-conversations/client/local-session-cache';
import {
  LEARN_CONVERSATION_CHANGED_STORAGE_KEY,
  LEARN_CONVERSATION_RECONCILED_EVENT,
  type RemoteLearnConversationSummary,
  type RemoteLearnMessagePayload,
} from '@/features/learn-conversations/client/remote-conversation-api';
import { revokeLearnChatAttachmentUrls } from '@/lib/utils/learn-chat-attachment-storage';
import type { LearnMessage, LearnRetryTurn } from './chat-types';
import {
  excludePendingDeletedLearnSessions,
  learnMessageToRemotePayload,
  remoteLearnMessagePayloadEqual,
  type LearnConversationMessagePageState,
  type LearnSessionListState,
} from './conversation';

type ConversationStateOptions = {
  activeMessageStoreKey: string;
  activeSessionId: string;
  activeCourseId: string | null;
};

export function useConversationState({
  activeMessageStoreKey,
  activeSessionId,
  activeCourseId,
}: ConversationStateOptions) {
  const lastSyncedConversationRef = useRef('');
  const lastPersistedMessagesRef = useRef<{
    key: string;
    messages: LearnMessage[];
  }>({ key: '', messages: [] });
  const activeMessageStoreKeyRef = useRef('');
  const activeMessagesRef = useRef<{ key: string; messages: LearnMessage[] } | null>(null);
  const dirtyConversationMessagesRef = useRef(
    new Map<string, Map<string, RemoteLearnMessagePayload>>(),
  );
  const pendingDeletedSessionKeysRef = useRef(new Set<string>());
  const learnSessionsRef = useRef<LearnChatSession[]>([]);
  const hydratedAttachmentUrlsRef = useRef(new Set<string>());
  const sendRequestRef = useRef<{
    key: string;
    controller: AbortController;
    timeoutId: number;
    stoppedByUser: boolean;
  } | null>(null);
  const learnSessionListCourseIdRef = useRef<string | null>(null);
  const [keyedMessagesState, setKeyedMessagesState] = useState<{
    key: string;
    messages: LearnMessage[];
  }>({ key: '', messages: [] });

  const messageStoreKey = keyedMessagesState.key;

  const messages = keyedMessagesState.messages;
  const [sending, setSending] = useState(false);
  const [retryTurn, setRetryTurn] = useState<LearnRetryTurn | null>(null);
  const [learnSessions, setLearnSessions] = useState<LearnChatSession[]>([]);

  const [learnSessionListState, setLearnSessionListState] = useState<LearnSessionListState>({
    courseId: null,
    totalCount: 0,
    hasMore: false,
    nextCursor: null,
    loading: false,
    loadingMore: false,
    error: null,
  });
  const [allSessionsDialogOpen, setAllSessionsDialogOpen] = useState(false);
  const [deletingLearnSessionIds, setDeletingLearnSessionIds] = useState<string[]>([]);

  const [pendingDeleteLearnSession, setPendingDeleteLearnSession] =
    useState<LearnChatSession | null>(null);
  const [localConversationReadyKey, setLocalConversationReadyKey] = useState('');
  const [remoteConversationReadyKey, setRemoteConversationReadyKey] = useState('');
  const [remoteConversationSummaryState, setRemoteConversationSummaryState] = useState<{
    key: string;
    summary: RemoteLearnConversationSummary;
  } | null>(null);

  const [remoteConversationMessagePageState, setRemoteConversationMessagePageState] =
    useState<LearnConversationMessagePageState | null>(null);
  const [remoteConversationLoadError, setRemoteConversationLoadError] = useState<string | null>(
    null,
  );
  const [remoteConversationLoadAttempt, setRemoteConversationLoadAttempt] = useState(0);
  const [remoteConversationSyncAttempt, setRemoteConversationSyncAttempt] = useState(0);
  const [remoteConversationSyncError, setRemoteConversationSyncError] = useState<string | null>(
    null,
  );
  const [learnSessionListRefreshAttempt, setLearnSessionListRefreshAttempt] = useState(0);

  useLayoutEffect(() => {
    learnSessionsRef.current = learnSessions;
    learnSessionListCourseIdRef.current = learnSessionListState.courseId;
  }, [learnSessions, learnSessionListState.courseId]);

  const replaceMessagesFromRead = useCallback(
    (key: string, action: SetStateAction<LearnMessage[]>) => {
      if (activeMessageStoreKeyRef.current !== key) return;
      const current =
        activeMessagesRef.current?.key === key ? activeMessagesRef.current.messages : [];
      const next =
        typeof action === 'function'
          ? (action as (messages: LearnMessage[]) => LearnMessage[])(current)
          : action;
      activeMessagesRef.current = { key, messages: next };
      setKeyedMessagesState({ key, messages: next });
    },
    [],
  );

  const setMessages = useCallback((action: SetStateAction<LearnMessage[]>) => {
    const key = activeMessageStoreKeyRef.current;
    const current =
      activeMessagesRef.current?.key === key ? activeMessagesRef.current.messages : [];
    const next =
      typeof action === 'function'
        ? (action as (messages: LearnMessage[]) => LearnMessage[])(current)
        : action;
    if (key) {
      const currentById = new Map(current.map((message) => [message.id, message]));
      const dirtyById =
        dirtyConversationMessagesRef.current.get(key) ??
        new Map<string, RemoteLearnMessagePayload>();
      for (const message of next) {
        if (message.transient) continue;
        const payload = learnMessageToRemotePayload(message);
        const previous = currentById.get(message.id);
        if (
          !previous ||
          previous.transient ||
          !remoteLearnMessagePayloadEqual(learnMessageToRemotePayload(previous), payload)
        ) {
          dirtyById.set(message.id, payload);
        }
      }
      if (dirtyById.size > 0) dirtyConversationMessagesRef.current.set(key, dirtyById);
    }
    activeMessagesRef.current = { key, messages: next };
    setKeyedMessagesState({ key, messages: next });
  }, []);

  const clearMessagesFromRead = useCallback(() => {
    activeMessagesRef.current = null;
    setKeyedMessagesState({ key: '', messages: [] });
  }, []);

  const visibleMessages = useMemo(
    () => (messageStoreKey === activeMessageStoreKey && activeMessageStoreKey ? messages : []),
    [activeMessageStoreKey, messageStoreKey, messages],
  );

  const railLearnSessions = useMemo(() => {
    const recent = learnSessions.slice(0, 5);
    if (!activeSessionId || recent.some((session) => session.id === activeSessionId)) return recent;
    const activeSession = learnSessions.find((session) => session.id === activeSessionId);
    return activeSession ? [...recent.slice(0, 4), activeSession] : recent;
  }, [activeSessionId, learnSessions]);

  const remoteConversationSummary =
    remoteConversationSummaryState?.key === activeMessageStoreKey
      ? remoteConversationSummaryState.summary
      : null;

  const remoteConversationMessagePage =
    remoteConversationMessagePageState?.key === activeMessageStoreKey
      ? remoteConversationMessagePageState
      : null;

  const conversationInteractive =
    Boolean(activeMessageStoreKey) && localConversationReadyKey === activeMessageStoreKey;

  const activeLearnSessionListState =
    learnSessionListState.courseId === activeCourseId
      ? learnSessionListState
      : {
          courseId: activeCourseId,
          totalCount: learnSessions.length,
          hasMore: false,
          nextCursor: null,
          loading: false,
          loadingMore: false,
          error: null,
        };
  return {
    visibleMessages,
    sending,
    conversationInteractive,
    remoteConversationLoadError,
    remoteConversationSyncError,
    activeMessageStoreKeyRef,
    localConversationReadyKey,
    messages,
    setMessages,
    learnSessionsRef,
    setLearnSessions,
    clearMessagesFromRead,
    setLocalConversationReadyKey,
    setRemoteConversationReadyKey,
    setRemoteConversationLoadError,
    setRemoteConversationSyncError,
    dirtyConversationMessagesRef,
    hydratedAttachmentUrlsRef,
    replaceMessagesFromRead,
    learnSessionListCourseIdRef,
    setLearnSessionListState,
    activeMessagesRef,
    lastSyncedConversationRef,
    pendingDeletedSessionKeysRef,
    learnSessionListRefreshAttempt,
    setRemoteConversationSummaryState,
    setRemoteConversationMessagePageState,
    remoteConversationLoadAttempt,
    messageStoreKey,
    lastPersistedMessagesRef,
    remoteConversationReadyKey,
    remoteConversationSyncAttempt,
    setSending,
    learnSessions,
    setDeletingLearnSessionIds,
    setPendingDeleteLearnSession,
    learnSessionListState,
    setLearnSessionListRefreshAttempt,
    remoteConversationMessagePage,
    sendRequestRef,
    setRetryTurn,
    setRemoteConversationLoadAttempt,
    setRemoteConversationSyncAttempt,
    railLearnSessions,
    deletingLearnSessionIds,
    activeLearnSessionListState,
    setAllSessionsDialogOpen,
    remoteConversationSummary,
    retryTurn,
    pendingDeleteLearnSession,
    allSessionsDialogOpen,
  };
}

export type ConversationState = ReturnType<typeof useConversationState>;

// Bind requests, temporary URLs and cross-tab notifications to the current session.
export function useConversationLifecycle({
  activeMessageStoreKey,
  activeCourseId,
  activeSessionId,
  localUserId,
  conversation,
}: ConversationStateOptions & { localUserId: string; conversation: ConversationState }) {
  const {
    activeMessageStoreKeyRef,
    sendRequestRef,
    setSending,
    hydratedAttachmentUrlsRef,
    setLearnSessionListRefreshAttempt,
    setMessages,
    lastSyncedConversationRef,
    setRemoteConversationReadyKey,
    setRemoteConversationLoadAttempt,
    pendingDeletedSessionKeysRef,
    setLearnSessions,
    setLearnSessionListState,
  } = conversation;
  useEffect(() => {
    activeMessageStoreKeyRef.current = activeMessageStoreKey;
    const request = sendRequestRef.current;
    if (request && request.key !== activeMessageStoreKey) {
      window.clearTimeout(request.timeoutId);
      request.controller.abort(new DOMException('学习会话已切换', 'AbortError'));
      sendRequestRef.current = null;
      setSending(false);
    }
    return () => {
      if (activeMessageStoreKeyRef.current === activeMessageStoreKey) {
        activeMessageStoreKeyRef.current = '';
      }
      const activeRequest = sendRequestRef.current;
      if (activeRequest?.key === activeMessageStoreKey) {
        window.clearTimeout(activeRequest.timeoutId);
        activeRequest.controller.abort(new DOMException('学习会话已切换', 'AbortError'));
        sendRequestRef.current = null;
      }
    };
  }, [activeMessageStoreKey, activeMessageStoreKeyRef, sendRequestRef, setSending]);

  useEffect(
    () => () => {
      revokeLearnChatAttachmentUrls(
        Array.from(hydratedAttachmentUrlsRef.current, (objectUrl) => ({ objectUrl })),
      );
      hydratedAttachmentUrlsRef.current.clear();
    },
    [activeMessageStoreKey, hydratedAttachmentUrlsRef],
  );

  useEffect(() => {
    if (!activeCourseId) return;
    const refreshMatchingConversation = (detail: unknown) => {
      if (!detail || typeof detail !== 'object') return;
      const change = detail as {
        courseId?: unknown;
        sessionId?: unknown;
        ownerScope?: unknown;
        deletedMessageIds?: unknown;
      };
      if (change.ownerScope !== undefined && change.ownerScope !== localUserId) return;
      if (change.courseId !== activeCourseId) return;
      setLearnSessionListRefreshAttempt((current) => current + 1);
      if (change.sessionId !== activeSessionId) return;
      if (sendRequestRef.current?.key === activeMessageStoreKeyRef.current) return;
      if (Array.isArray(change.deletedMessageIds)) {
        const serverDeletedIds = new Set(change.deletedMessageIds.map(String).filter(Boolean));
        if (serverDeletedIds.size > 0) {
          setMessages((current) => current.filter((message) => !serverDeletedIds.has(message.id)));
        }
      }
      lastSyncedConversationRef.current = '';
      setRemoteConversationReadyKey('');
      setRemoteConversationLoadAttempt((current) => current + 1);
    };
    const handleReconciled = (event: Event) => {
      refreshMatchingConversation((event as CustomEvent<unknown>).detail);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === learnSessionIndexKey(localUserId, activeCourseId)) {
        const nextSessions = excludePendingDeletedLearnSessions(
          localUserId,
          activeCourseId,
          readLearnSessions(localUserId, activeCourseId),
          pendingDeletedSessionKeysRef.current,
        );
        setLearnSessions(nextSessions);
        setLearnSessionListState((current) =>
          current.courseId === activeCourseId
            ? { ...current, totalCount: Math.max(current.totalCount, nextSessions.length) }
            : current,
        );
        return;
      }
      if (event.key === deletedLearnMessageIdsKey(localUserId, activeCourseId, activeSessionId)) {
        const deletedIds = readDeletedLearnMessageIds(localUserId, activeCourseId, activeSessionId);
        if (deletedIds.size > 0) {
          setMessages((current) => current.filter((message) => !deletedIds.has(message.id)));
        }
        return;
      }
      if (event.key !== LEARN_CONVERSATION_CHANGED_STORAGE_KEY || !event.newValue) return;
      try {
        refreshMatchingConversation(JSON.parse(event.newValue));
      } catch {
        /* Ignore malformed change notifications from older clients. */
      }
    };
    window.addEventListener(LEARN_CONVERSATION_RECONCILED_EVENT, handleReconciled);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(LEARN_CONVERSATION_RECONCILED_EVENT, handleReconciled);
      window.removeEventListener('storage', handleStorage);
    };
  }, [
    activeCourseId,
    activeSessionId,
    localUserId,
    setMessages,
    activeMessageStoreKeyRef,
    sendRequestRef,
    setLearnSessionListRefreshAttempt,
    lastSyncedConversationRef,
    setRemoteConversationReadyKey,
    setRemoteConversationLoadAttempt,
    pendingDeletedSessionKeysRef,
    setLearnSessions,
    setLearnSessionListState,
  ]);
}
