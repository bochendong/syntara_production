import { useChatDeleted } from '../lib/chat-deletion';
import { savePractice, saveSubmittedFiles } from '../data/chat-temporary-files';
import { useInteractionLog, type InteractionTurn } from './chat-rich/chat-interaction';
import { untilStopped } from '../lib/chat-cancellation';
import { clipboardFiles } from '../lib/clipboard-files';
import { useChatAttachments } from './useChatAttachments';
import { subscribeVisibleRefresh } from '../lib/visible-refresh';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GeneralAttachments,
  GeneralChatClient,
  GeneralConversation,
  GeneralMessage,
} from '../data/general-chat';
import { detectChatSurface } from '../ai/chat';
import type { ChatResponseStrength } from '../data/ai-client';

// General chat uses its own client and retry rules. An already generated reply is
// persisted again on retry without issuing another AI request.
export function useGeneralChat({
  client,
  initialConversationId,
  initialDraft,
  phone,
  fileScope,
  responseStrength,
  closeSidebar,
  pinToBottom,
  focusComposer,
}: {
  client: GeneralChatClient;
  initialConversationId?: string | null;
  initialDraft: string;
  phone: boolean;
  fileScope: string | null;
  responseStrength: ChatResponseStrength;
  closeSidebar: () => void;
  pinToBottom: () => void;
  focusComposer: () => void;
}) {
  const [fileError, setFileError] = useState('');
  const fileFailure = () => setFileError('文件未能存入工作空间，请保留原件并检查本机可用空间。');
  const [conversations, setConversations] = useState<GeneralConversation[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const interactionLog = useInteractionLog(selected);
  const failedInput = useRef<{
    id: string;
    messageId: string;
    turn?: InteractionTurn;
    interaction?: string;
  } | null>(null);
  const [messages, setMessages] = useState<GeneralMessage[]>([]);
  const { pending, add, remove, reset, preparing } = useChatAttachments();
  const lastAttachments = useRef<{ id: string; data: GeneralAttachments } | null>(null);
  function clearFiles() {
    reset();
    lastAttachments.current = null;
  }
  function pasteFiles(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = clipboardFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    setError(null);
    void add(files).catch((error) => setError(error.message));
  }
  const [draft, setDraft] = useState(initialDraft);
  const [streaming, setStreaming] = useState('');
  const [stopReply, setStopReply] = useState<() => void>();
  const [busy, markBusy] = useState(false);
  const sending = useRef(false);
  function setBusy(value: boolean) {
    sending.current = value;
    if (value) setStreaming('');
    markBusy(value);
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{ id: string; message: GeneralMessage } | null>(
    null,
  );
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const request = useRef(0);
  const invalidateRequests = useCallback(() => {
    request.current++;
  }, []);
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const startupRequest = ++request.current;
    void client
      .list()
      .then(async (rows) => {
        if (cancelled || startupRequest !== request.current) return;
        setConversations(rows);
        if (initialConversationId && rows.some((row) => row.id === initialConversationId)) {
          const history = await client.load(initialConversationId);
          if (!cancelled && startupRequest === request.current) {
            setSelected(initialConversationId);
            setMessages(history);
            setStreaming('');
          }
        }
      })
      .catch((cause) => {
        if (!cancelled && startupRequest === request.current)
          setError(cause instanceof Error ? cause.message : '聊天记录暂时无法加载');
      })
      .finally(() => {
        if (!cancelled && startupRequest === request.current) setLoading(false);
      });
    return () => {
      cancelled = true;
      mounted.current = false;
      controller.current?.abort();
      invalidateRequests();
    };
  }, [client, invalidateRequests, initialConversationId]);
  useEffect(() => {
    if (busy || pendingSave || loading) return;
    let cancelled = false;
    const generation = request.current;
    const stop = subscribeVisibleRefresh(async () => {
      const rows = await client.list();
      if (cancelled || sending.current || generation !== request.current) return;
      setConversations((current) =>
        JSON.stringify(current) === JSON.stringify(rows) ? current : rows,
      );
      if (!selected) return;
      if (!rows.some((row) => row.id === selected)) {
        setSelected(null);
        setMessages([]);
        setStreaming('');
        return;
      }
      const history = await client.load(selected);
      if (!cancelled && !sending.current && generation === request.current) {
        if (history.at(-1)?.id !== failedInput.current?.messageId) setStreaming('');
        setMessages((current) =>
          JSON.stringify(current) === JSON.stringify(history) ? current : history,
        );
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [client, selected, busy, pendingSave, loading]);
  const updateSummary = (row: GeneralConversation) =>
    setConversations((current) => [row, ...current.filter((item) => item.id !== row.id)]);
  const newChat = () => {
    if (sending.current || pendingSave) return;
    failedInput.current = null;
    request.current++;
    setLoading(false);
    pinToBottom();
    setSelected(null);
    setMessages([]);
    clearFiles();
    setDraft('');
    setStreaming('');
    setError(null);
    closeSidebar();
    focusComposer();
  };
  const selectChat = async (id: string) => {
    if (sending.current || pendingSave) return;
    if (id === selected) {
      closeSidebar();
      return;
    }
    const generation = ++request.current;
    setLoading(true);
    setError(null);
    closeSidebar();
    try {
      const rows = await client.load(id);
      if (mounted.current && generation === request.current) {
        setSelected(id);
        pinToBottom();
        setMessages(rows);
        setStreaming('');
        clearFiles();
        setDraft('');
      }
    } catch (cause) {
      if (mounted.current && generation === request.current)
        setError(cause instanceof Error ? cause.message : '聊天暂时无法打开');
    } finally {
      if (mounted.current && generation === request.current) setLoading(false);
    }
  };
  useChatDeleted(({ courseId, id }) => {
    if (courseId !== null) return;
    setConversations((current) => current.filter((item) => item.id !== id));
    if (selected !== id && !(loading && initialConversationId === id)) return;
    invalidateRequests();
    setLoading(false);
    setSelected(null);
    setMessages([]);
    setStreaming('');
    failedInput.current = null;
    setError(null);
  });
  const respond = async (id: string, history: GeneralMessage[], turn?: InteractionTurn) => {
    if (!mounted.current) return;
    const messageId = history.at(-1)!.id;
    const previous = failedInput.current;
    const pending =
      previous?.id === id && previous.messageId === messageId
        ? previous
        : { id, messageId, turn, interaction: interactionLog.read() };
    failedInput.current = pending;
    const image = pending.turn?.image;
    const stored =
      lastAttachments.current?.id === messageId ? lastAttachments.current.data : undefined;
    const abort = new AbortController();
    controller.current = abort;
    setStopReply(() => () => abort.abort());
    let text: string;
    try {
      text = await untilStopped(
        abort.signal,
        client.reply(
          history,
          detectChatSurface(phone),
          responseStrength,
          (delta) => {
            if (mounted.current && controller.current === abort && !abort.signal.aborted)
              setStreaming((current) => current + delta);
          },
          abort.signal,
          {
            interaction: pending.interaction,
            images: image
              ? [{ name: image.name, mimeType: image.mimeType, dataBase64: image.dataBase64 }]
              : stored?.images,
            files: stored?.files,
          },
        ),
      );
    } catch (cause) {
      if (abort.signal.aborted) return;
      throw cause;
    } finally {
      controller.current = null;
      if (mounted.current) setStopReply(undefined);
    }
    // Partial text stays in the view. Retry uses the original question and attachments.
    if (abort.signal.aborted || !mounted.current) return;
    failedInput.current = null;
    if (interactionLog.read() === pending.interaction) interactionLog.clear();
    const message: GeneralMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      text,
      createdAt: Date.now(),
    };
    if (mounted.current) {
      setMessages([...history, message]);
      setStreaming('');
      setPendingSave({ id, message });
    }
    if (fileScope) await savePractice(fileScope, id, message).catch(fileFailure);
    const summary = await client.append(id, message);
    if (mounted.current) {
      updateSummary(summary);
      setPendingSave(null);
    }
  };
  const send = async (turn?: InteractionTurn) => {
    const text =
      turn?.prompt ||
      [draft.trim(), pending.length ? '附件：' + pending.map((f) => f.name).join('、') : '']
        .filter(Boolean)
        .join('\n');
    if (text.length > 6000) return setError('消息和附件名称合计不能超过 6000 字');
    if (!text || preparing || sending.current || loading || pendingSave) return;
    setBusy(true);
    setError(null);
    try {
      const attachments: Required<GeneralAttachments> = { images: [], files: [] };
      for (const { item } of turn ? [] : pending) {
        const { name, mimeType, dataBase64 } = item;
        if ('kind' in item) attachments.files.push({ name, mimeType, dataBase64 });
        else attachments.images.push({ name, mimeType: item.mimeType, dataBase64 });
      }
      if (!mounted.current) return;
      let id = selected;
      if (!id) {
        const conversation = await client.create(text.slice(0, 80));
        if (!mounted.current) return;
        id = conversation.id;
        setSelected(id);
        updateSummary(conversation);
      }
      const message: GeneralMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        text,
        createdAt: Date.now(),
      };
      const saved = await client.append(id, message);
      if (fileScope)
        await saveSubmittedFiles(fileScope, id, turn ? [] : pending, turn?.image).catch(
          fileFailure,
        );
      if (!mounted.current) return;
      updateSummary(saved);
      const history = [...messages, message];
      pinToBottom();
      setMessages(history);
      if (!turn) {
        lastAttachments.current = { id: message.id, data: attachments };
        reset();
        setDraft('');
      }
      await respond(id, history, turn);
    } catch (cause) {
      if (mounted.current)
        setError(cause instanceof Error ? cause.message : '暂时无法回复，请重试');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const retry = async () => {
    if (!selected || sending.current) return;
    setBusy(true);
    setError(null);
    try {
      if (pendingSave) {
        updateSummary(await client.append(pendingSave.id, pendingSave.message));
        setPendingSave(null);
      } else await respond(selected, messages);
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : '请稍后重试');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  function retryError() {
    if (selected && (pendingSave || messages.at(-1)?.role === 'user')) void retry();
    else {
      setError(null);
      void client
        .list()
        .then(setConversations)
        .catch((cause) => setError(String(cause)));
    }
  }
  return {
    conversations,
    selected,
    interactionLog,
    messages,
    pending,
    remove,
    preparing,
    pasteFiles,
    draft,
    setDraft,
    streaming,
    busy,
    loading,
    error,
    pendingSave,
    fileError,
    newChat,
    selectChat,
    send,
    stopReply,
    retry,
    retryError,
  };
}
