import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Keep only viewport geometry and an ID, never messages or DOM nodes from closed tabs.
type Position = { top: number; firstId: string };
const positions = new Map<string, Position>();

function initialWindow(key: string | null, messages: { id: string }[], pageSize: number) {
  const saved = key ? positions.get(key) : undefined;
  // Preserve the first rendered row even if messages arrived while the tab was closed.
  const first = saved ? messages.findIndex((row) => row.id === saved.firstId) : -1;
  return {
    key,
    count: first < 0 ? pageSize : Math.max(pageSize, messages.length - first),
    top: first < 0 ? undefined : saved?.top,
  };
}

export function useChatScroll({
  scope,
  conversationId,
  visible,
  messages,
  hasMessages,
  attachmentCount,
  streaming,
  pageSize = Infinity,
}: {
  scope: string | null;
  conversationId: string | null;
  visible: boolean;
  messages: { id: string }[];
  hasMessages: boolean;
  attachmentCount: number;
  streaming?: string;
  pageSize?: number;
}) {
  const key =
    visible && hasMessages && scope && conversationId
      ? JSON.stringify([scope, conversationId])
      : null;
  const conversationContentRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState(() => initialWindow(key, messages, pageSize));
  if (key !== range.key) setRange(initialWindow(key, messages, pageSize));
  const pinned = useRef(range.top === undefined);
  const restore = useRef(range.top);
  const expandWindow = useCallback(() => {
    setRange((current) => ({ ...current, count: current.count + pageSize }));
  }, [pageSize]);
  const messageWindowStart = Math.max(0, messages.length - range.count);

  useLayoutEffect(() => {
    restore.current = range.top;
    pinned.current = range.top === undefined;
  }, [range.key, range.top]);

  const scrollToBottomIfPinned = useCallback(() => {
    const content = conversationContentRef.current;
    // Pending panes are mounted before they become measurable. Retry on reveal.
    if (!visible || !hasMessages || !content?.clientHeight) return;
    if (restore.current !== undefined) {
      content.scrollTop = restore.current;
      restore.current = undefined;
    } else if (pinned.current) {
      content.scrollTop = content.scrollHeight;
    }
  }, [visible, hasMessages]);

  useLayoutEffect(() => {
    scrollToBottomIfPinned();
  }, [key, messages, attachmentCount, streaming, scrollToBottomIfPinned]);

  useEffect(() => {
    const content = conversationContentRef.current;
    const stream = content?.firstElementChild;
    if (!visible || !stream || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(scrollToBottomIfPinned);
    observer.observe(stream);
    return () => observer.disconnect();
  }, [visible, scrollToBottomIfPinned]);

  const handleConversationScroll = () => {
    const content = conversationContentRef.current;
    if (!visible || !hasMessages || !content?.clientHeight || restore.current !== undefined) return;
    pinned.current = content.scrollHeight - content.scrollTop - content.clientHeight < 80;
    if (!key || !messages.length) return;
    positions.delete(key);
    if (pinned.current) return;
    if (positions.size >= 64) positions.delete(positions.keys().next().value!);
    positions.set(key, {
      firstId: messages[messageWindowStart].id,
      top: Math.max(0, content.scrollTop),
    });
  };

  return {
    conversationContentRef,
    handleConversationScroll,
    scrollToBottomIfPinned,
    pinToBottom: () => {
      pinned.current = true;
      restore.current = undefined;
    },
    messageWindowStart,
    visibleMessageCount: range.count,
    expandWindow,
  };
}
