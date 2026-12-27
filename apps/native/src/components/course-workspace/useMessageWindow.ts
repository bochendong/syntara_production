import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { loadOlderConversationMessages } from '../../data/chat-sync';
import { getLocalRepository } from '../../data/repository';
import { LIST_WINDOW_SIZE, type LoadMoreState } from '../GlassLoadMore';
import { useChatScroll } from '../useChatScroll';
import type { CourseConversation } from './useCourseConversation';
import { anchoredScrollTop, prependMessages } from './conversation-messages';

export function useMessageWindow(
  {
    selection,
    selectedConversationId,
    messages,
    setMessages,
    olderMessageCursor,
    setOlderMessageCursor,
  }: CourseConversation,
  courseId: string,
  attachmentCount: number,
  hasMessages: boolean,
  scope: string,
  visible: boolean,
) {
  const {
    conversationContentRef,
    visibleMessageCount,
    expandWindow,
    messageWindowStart,
    scrollToBottomIfPinned,
    handleConversationScroll,
  } = useChatScroll({
    scope,
    visible,
    conversationId: selectedConversationId,
    messages,
    hasMessages,
    attachmentCount,
    pageSize: LIST_WINDOW_SIZE,
  });
  const [olderMessagesState, setOlderMessagesState] = useState<LoadMoreState>('idle');
  const prependScrollRef = useRef<{ height: number; top: number } | null>(null);

  const loading = useRef<typeof selection.current | null>(null);
  useLayoutEffect(() => {
    prependScrollRef.current = null;
    loading.current = null;
    setOlderMessagesState('idle');
  }, [scope, selectedConversationId]);
  const rememberScrollBeforePrepend = useCallback(() => {
    const content = conversationContentRef.current;
    prependScrollRef.current = content
      ? { height: content.scrollHeight, top: content.scrollTop }
      : null;
  }, [conversationContentRef]);
  const loadOlderMessages = useCallback(async () => {
    if (messageWindowStart > 0) {
      rememberScrollBeforePrepend();
      expandWindow();
      return;
    }
    const selected = selection.current;
    const conversationId = selected.id;
    if (!olderMessageCursor || !conversationId || loading.current === selected) return;
    loading.current = selected;
    setOlderMessagesState('loading');
    try {
      const repository = await getLocalRepository();
      const page = await loadOlderConversationMessages(
        repository,
        courseId,
        conversationId,
        olderMessageCursor,
      );
      if (selection.current !== selected) return;
      if (page?.inserted) {
        const loaded = await repository.listMessages(conversationId);
        if (selection.current !== selected) return;
        rememberScrollBeforePrepend();
        // 正在回复时也能翻：只补进本地还没有的更早消息，不动正在生成的那几条。
        setMessages((current) => prependMessages(current, loaded));
        expandWindow();
      }
      setOlderMessageCursor(page?.olderCursor ?? null);
      setOlderMessagesState('idle');
    } catch (cause) {
      console.warn('[chat-sync] older messages failed', cause);
      if (selection.current === selected) setOlderMessagesState('error');
    } finally {
      if (loading.current === selected) loading.current = null;
    }
  }, [
    messageWindowStart,
    olderMessageCursor,
    courseId,
    selection,
    setMessages,
    setOlderMessageCursor,
    expandWindow,
    rememberScrollBeforePrepend,
  ]);

  // 往上加载更早的消息后保持正在看的位置，不跳到顶部。
  useLayoutEffect(() => {
    const anchor = prependScrollRef.current;
    const content = conversationContentRef.current;
    if (!anchor || !content) return;
    prependScrollRef.current = null;
    content.scrollTop = anchoredScrollTop(anchor, content.scrollHeight);
  }, [messages, visibleMessageCount, conversationContentRef]);

  return {
    conversationContentRef,
    visibleMessageCount,
    olderMessagesState,
    messageWindowStart,
    loadOlderMessages,
    scrollToBottomIfPinned,
    handleConversationScroll,
  };
}
