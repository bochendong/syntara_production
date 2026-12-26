import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadOlderConversationMessages } from '../../data/chat-sync';
import { getLocalRepository } from '../../data/repository';
import { LIST_WINDOW_SIZE, type LoadMoreState } from '../GlassLoadMore';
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
) {
  const conversationContentRef = useRef<HTMLDivElement | null>(null);
  const pinnedToBottomRef = useRef(true);
  // 聊天只渲染最近的一段；往上翻到顶多显示一段，本机的看完了再向网页要更早的。
  const [visibleMessageCount, setVisibleMessageCount] = useState(LIST_WINDOW_SIZE);
  const [olderMessagesState, setOlderMessagesState] = useState<LoadMoreState>('idle');
  const prependScrollRef = useRef<{ height: number; top: number } | null>(null);

  const loading = useRef<typeof selection.current | null>(null);
  useLayoutEffect(() => {
    prependScrollRef.current = null;
    loading.current = null;
    setVisibleMessageCount(LIST_WINDOW_SIZE);
    setOlderMessagesState('idle');
  }, [courseId, selectedConversationId]);
  const messageWindowStart = Math.max(0, messages.length - visibleMessageCount);
  const rememberScrollBeforePrepend = () => {
    const content = conversationContentRef.current;
    prependScrollRef.current = content
      ? { height: content.scrollHeight, top: content.scrollTop }
      : null;
  };
  const loadOlderMessages = useCallback(async () => {
    if (messageWindowStart > 0) {
      rememberScrollBeforePrepend();
      setVisibleMessageCount((count) => count + LIST_WINDOW_SIZE);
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
        setVisibleMessageCount((count) => count + LIST_WINDOW_SIZE);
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
  ]);

  // 往上加载更早的消息后保持正在看的位置，不跳到顶部。
  useLayoutEffect(() => {
    const anchor = prependScrollRef.current;
    const content = conversationContentRef.current;
    if (!anchor || !content) return;
    prependScrollRef.current = null;
    content.scrollTop = anchoredScrollTop(anchor, content.scrollHeight);
  }, [messages, visibleMessageCount]);

  // 手机聊天：停在底部时新消息、图片加载和键盘弹出都跟着滚到底；往上翻过就不打扰。
  const scrollToBottomIfPinned = useCallback(() => {
    const content = conversationContentRef.current;
    if (!content || !pinnedToBottomRef.current) return;
    content.scrollTop = content.scrollHeight;
  }, []);

  useLayoutEffect(() => {
    pinnedToBottomRef.current = true;
  }, [selectedConversationId]);

  useLayoutEffect(() => {
    scrollToBottomIfPinned();
  }, [messages, attachmentCount, scrollToBottomIfPinned]);

  useEffect(() => {
    const content = conversationContentRef.current;
    const stream = content?.firstElementChild;
    if (!stream || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(scrollToBottomIfPinned);
    observer.observe(stream);
    return () => observer.disconnect();
  }, [hasMessages, scrollToBottomIfPinned]);
  const handleConversationScroll = () => {
    const content = conversationContentRef.current;
    if (!content) return;
    pinnedToBottomRef.current =
      content.scrollHeight - content.scrollTop - content.clientHeight < 80;
  };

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
