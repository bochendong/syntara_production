import { ChatSplitButton, useChatPane, useChatTabStatus } from './ChatDesk';
import { savePractice, saveSubmittedFiles, forgetChatFiles } from '../data/chat-temporary-files';
import { ChatVideo } from './ChatVideo';
import { GeneralFiles } from './GeneralFiles';
import {
  ChatInteraction,
  useInteractionLog,
  type InteractionTurn,
} from './chat-rich/chat-interaction';
import { AttachmentStrip } from './FileVisual';
import { clipboardFiles } from '../lib/clipboard-files';
import { useChatAttachments } from './useChatAttachments';
import type { GeneralAttachments } from '../data/general-chat';
import { subscribeVisibleRefresh } from '../lib/visible-refresh';
import type { CourseLearningPage } from '../lib/native-launch';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, MessageCircle, PanelLeft, SquarePen, X } from 'lucide-react';
import { ChatScopePicker } from './ChatScopePicker';
import { VoiceInputButton } from './VoiceInputButton';
import {
  ChatSidebarToggle,
  useChatWorkspaceShell,
  usePublishChatSidebar,
} from './ChatWorkspaceShell';
import { ChatAurora } from './ChatAurora';
import { ChatFlight } from './ChatFlight';
import { PhoneChatDrawer } from './CourseWorkspace';
import { ChatRichText } from './chat-rich/ChatRichText';
import {
  generalChatClient,
  type GeneralChatClient,
  type GeneralConversation,
  type GeneralMessage,
} from '../data/general-chat';
import { detectChatSurface } from '../ai/chat';
import type { ChatResponseStrength } from '../data/ai-client';
import type { LocalCourseSummary } from '../domain/models';
import { usePhoneLayout } from '../lib/use-phone-layout';
import { useBackDismiss } from '../lib/use-back-dismiss';
import { usePhoneKeyboardInset } from '../lib/use-phone-keyboard';
import './general-chat.css';
import './empty-chat-layout.css';

export function GeneralChatWorkspace({
  accountId,
  homeHref,
  initialConversationId,
  onOpenRecentChat,
  initialDraft = '',
  onChangeChatScope,
  courses,
  onCreateCourse,
  onCreateCourseChat,
  onOpenCourseTool,
  responseStrength,
  client = generalChatClient,
}: {
  accountId?: string | null;
  homeHref?: string;
  initialConversationId?: string | null;
  onOpenRecentChat?: (courseId: string | null, conversationId: string) => void;
  initialDraft?: string;
  onChangeChatScope?: (courseId: string | null, draft: string) => void;
  courses: LocalCourseSummary[];
  onCreateCourse: () => void;
  onCreateCourseChat: (id: string) => void;
  onOpenCourseTool: (courseId: string, page: CourseLearningPage) => void;
  responseStrength: ChatResponseStrength;
  client?: GeneralChatClient;
}) {
  const pane = useChatPane();
  const phone = usePhoneLayout();
  const fileScope = accountId ? JSON.stringify([accountId, '__general_chat__']) : null;
  const [fileError, setFileError] = useState('');
  const fileFailure = () => setFileError('文件未能存入工作空间，请保留原件并检查本机可用空间。');
  const chatShell = useChatWorkspaceShell();
  const [sidebarOpen, setSidebarOpen] = useState(!phone);
  const sidebarVisible = chatShell ? !chatShell.collapsed : sidebarOpen;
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
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{ id: string; message: GeneralMessage } | null>(
    null,
  );
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const request = useRef(0);
  const workspaceRef = useRef<HTMLElement>(null);
  const pinnedToBottom = useRef(true);
  const sidebarRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useBackDismiss(phone && sidebarOpen, () => setSidebarOpen(false));
  const scrollToBottom = useCallback(() => {
    const element = contentRef.current;
    if (element && pinnedToBottom.current) element.scrollTop = element.scrollHeight;
  }, []);
  usePhoneKeyboardInset(true, workspaceRef, scrollToBottom);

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
        if (!cancelled) setConversations(rows);
        if (initialConversationId && rows.some((row) => row.id === initialConversationId)) {
          const history = await client.load(initialConversationId);
          if (!cancelled && startupRequest === request.current) {
            setSelected(initialConversationId);
            setMessages(history);
          }
        }
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : '聊天记录暂时无法加载');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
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
      if (cancelled || generation !== request.current) return;
      setConversations((current) =>
        JSON.stringify(current) === JSON.stringify(rows) ? current : rows,
      );
      if (!selected) return;
      if (!rows.some((row) => row.id === selected)) {
        setSelected(null);
        setMessages([]);
        return;
      }
      const history = await client.load(selected);
      if (!cancelled && generation === request.current)
        setMessages((current) =>
          JSON.stringify(current) === JSON.stringify(history) ? current : history,
        );
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [client, selected, busy, pendingSave, loading]);
  useEffect(() => {
    scrollToBottom();
  }, [messages, streaming, pending.length, scrollToBottom]);
  useEffect(() => {
    setSidebarOpen(!phone);
  }, [phone]);
  useEffect(() => {
    if (!phone || !sidebarOpen) return;
    const previous = document.activeElement;
    const panel = sidebarRef.current;
    const buttons = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input, summary, [tabindex="0"]',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);
    buttons()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
      if (event.key === 'Tab') {
        const items = buttons();
        const first = items[0],
          last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [phone, sidebarOpen]);

  const updateSummary = (row: GeneralConversation) =>
    setConversations((current) => [row, ...current.filter((item) => item.id !== row.id)]);
  const newChat = () => {
    failedInput.current = null;
    if (busy || pendingSave) return;
    request.current++;
    setLoading(false);
    pinnedToBottom.current = true;
    setSelected(null);
    setMessages([]);
    clearFiles();
    setDraft('');
    setStreaming('');
    setError(null);
    if (phone) setSidebarOpen(false);
    textareaRef.current?.focus();
  };
  const selectChat = async (id: string) => {
    if (busy || pendingSave) return;
    if (id === selected) {
      if (phone) setSidebarOpen(false);
      return;
    }
    const generation = ++request.current;
    setLoading(true);
    setError(null);
    if (phone) setSidebarOpen(false);
    try {
      const rows = await client.load(id);
      if (mounted.current && generation === request.current) {
        setSelected(id);
        pinnedToBottom.current = true;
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
  const deleteChat = async (conversation: GeneralConversation) => {
    if (busy || pendingSave) return;
    try {
      await client.remove(conversation.id);
      if (fileScope) await forgetChatFiles(fileScope, conversation.id).catch(fileFailure);
      setConversations((current) => current.filter((item) => item.id !== conversation.id));
      if (selected === conversation.id) newChat();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败，请重试');
    }
  };
  const respond = async (id: string, history: GeneralMessage[], turn?: InteractionTurn) => {
    if (!mounted.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setStreaming('');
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
    const text = await client.reply(
      history,
      detectChatSurface(phone),
      responseStrength,
      (delta) => {
        if (mounted.current && !abort.signal.aborted) setStreaming((current) => current + delta);
      },
      abort.signal,
      {
        interaction: pending.interaction,
        images: image
          ? [{ name: image.name, mimeType: image.mimeType, dataBase64: image.dataBase64 }]
          : stored?.images,
        files: stored?.files,
      },
    );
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
    if (!text || preparing || busy || loading || pendingSave) return;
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
      pinnedToBottom.current = true;
      setMessages(history);
      if (!turn) {
        lastAttachments.current = { id: message.id, data: attachments };
        reset();
        setDraft('');
      }
      await respond(id, history, turn);
    } catch (cause) {
      if (mounted.current && !controller.current?.signal.aborted)
        setError(cause instanceof Error ? cause.message : '暂时无法回复，请重试');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const retry = async () => {
    if (!selected || busy) return;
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
  const open = (action: () => void) => {
    if (phone) setSidebarOpen(false);
    action();
  };
  const drawer = (
    <PhoneChatDrawer
      onOpenRecentChat={pane ? pane.open : onOpenRecentChat}
      generalChatClient={client}
      homeHref={homeHref}
      learningActions={[]}
      courses={courses}
      selectedCourseId=""
      selectedCourseAvatarUrl=""
      conversations={conversations}
      selectedConversationId={selected}
      onCreateCourse={() => open(onCreateCourse)}
      onNewChat={pane ? () => pane.open(null) : newChat}
      onCreateCourseChat={pane ? pane.openCourse : (id) => open(() => onCreateCourseChat(id))}
      onOpenCourseTool={(id, page) =>
        open(() => (pane ? pane.openTool(id, page) : onOpenCourseTool(id, page)))
      }
      newChatDisabled={busy || Boolean(pendingSave)}
      onSelectConversation={pane ? (id) => pane.open(null, id) : (id) => void selectChat(id)}
      onDeleteConversation={(conversation) => void deleteChat(conversation)}
    />
  );
  usePublishChatSidebar(drawer, pane?.focused);
  const title = conversations.find((row) => row.id === selected)?.title || '新聊天';
  useChatTabStatus({
    conversationId: loading ? (initialConversationId ?? null) : selected,
    title,
    busy: busy || preparing,
    unsaved: !!draft || !!pending.length || !!pendingSave,
    keep: !!error,
    files: false,
  });
  const emptyChat = !loading && !busy && messages.length === 0 && !streaming;

  return (
    <section
      ref={workspaceRef}
      className={`course-workspace is-split general-chat-workspace${chatShell ? ' has-persistent-sidebar' : ''}${sidebarVisible ? ' general-sidebar-open' : ' general-sidebar-collapsed'}`}
      data-chat-side={pane?.managed ? (pane.visible ? pane.side : 'hidden') : undefined}
      onPointerDownCapture={pane?.focus}
      onFocusCapture={pane?.focus}
      aria-label="普通聊天工作台"
    >
      <main
        className={`conversation-workspace${messages.length === 0 && !streaming ? ' is-empty-chat' : ''}`}
      >
        {phone && emptyChat && !sidebarVisible ? <ChatAurora /> : null}
        <header className="phone-chat-header">
          <div className="chat-header-start">
            {chatShell ? (
              <ChatSidebarToggle />
            ) : (
              <button
                type="button"
                className="phone-glass-button"
                aria-label={sidebarVisible ? '隐藏侧边栏' : '显示侧边栏'}
                aria-expanded={sidebarVisible}
                data-onboarding={sidebarVisible ? undefined : 'drawer'}
                onClick={() => setSidebarOpen((value) => !value)}
              >
                <PanelLeft size={20} />
              </button>
            )}
            {pane?.singleTabs}
          </div>
          <div className="phone-chat-title">
            <span>
              <strong>Syntara</strong>
              <small>{title}</small>
            </span>
          </div>
          <div className="cp-chat-actions">
            <button
              type="button"
              className="phone-chat-new"
              aria-label="新聊天"
              onClick={pane ? () => pane.open(null) : newChat}
              disabled={busy || Boolean(pendingSave)}
            >
              <SquarePen size={18} aria-hidden />
              <span>新聊天</span>
            </button>
            <ChatSplitButton />
          </div>
        </header>
        <div
          className="conversation-content"
          ref={contentRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            pinnedToBottom.current =
              element.scrollHeight - element.scrollTop - element.clientHeight < 80;
          }}
          aria-busy={busy || loading}
        >
          {!messages.length && !streaming ? (
            <div className="general-chat-welcome">
              {phone ? (
                <span className="general-chat-orb">
                  <MessageCircle size={26} strokeWidth={1.5} />
                </span>
              ) : (
                <ChatFlight />
              )}
              <h1>今天想聊些什么？</h1>
              <p>直接开始聊天，或在侧边栏新建课程。</p>
              <span>这里的聊天不会归档到任何课程。</span>
            </div>
          ) : (
            <div className="message-stream general-message-stream">
              {messages.map((message, index) => (
                <article
                  key={message.id}
                  className={`general-message general-message-${message.role}`}
                >
                  <span className="general-message-author">
                    {message.role === 'user' ? '你' : 'Syntara'}
                  </span>
                  <ChatInteraction.Provider
                    value={{
                      report: interactionLog.report,
                      ask:
                        !busy && !loading && !pendingSave && message.role === 'assistant'
                          ? (prompt, image) => void send({ prompt, image })
                          : undefined,
                    }}
                  >
                    <ChatRichText text={message.text} />
                  </ChatInteraction.Provider>
                  {fileScope &&
                  message.role === 'assistant' &&
                  message.text.trim() &&
                  messages[index - 1]?.role === 'user' &&
                  messages[index - 1].text.trim() ? (
                    <ChatVideo
                      key={JSON.stringify([fileScope, message.id])}
                      scope={fileScope}
                      messageId={message.id}
                      question={messages[index - 1].text}
                      reply={message.text}
                      available={!loading && pendingSave?.message.id !== message.id}
                    />
                  ) : null}
                </article>
              ))}
              {busy || streaming ? (
                <article
                  className="general-message general-message-assistant"
                  aria-label="Syntara 正在回复"
                >
                  <span className="general-message-author">Syntara</span>
                  {streaming ? (
                    <ChatRichText text={streaming} streaming />
                  ) : (
                    <span role="status">正在思考…</span>
                  )}
                </article>
              ) : null}
            </div>
          )}
        </div>
        <footer className="conversation-composer-footer">
          {fileError && (
            <div className="general-chat-error" role="alert">
              {fileError}
            </div>
          )}
          {error ? (
            <div className="general-chat-error" role="alert">
              {error}
              {pendingSave ? '（回复尚未保存）' : ''}
              <button
                type="button"
                onClick={() => {
                  if (selected && (pendingSave || messages.at(-1)?.role === 'user')) void retry();
                  else {
                    setError(null);
                    void client
                      .list()
                      .then(setConversations)
                      .catch((cause) => setError(String(cause)));
                  }
                }}
                disabled={busy}
              >
                重试
              </button>
            </div>
          ) : null}
          {!error && !busy && messages.at(-1)?.role === 'user' ? (
            <button className="general-retry" type="button" onClick={() => void retry()}>
              重新生成回复
            </button>
          ) : null}
          {fileScope && (
            <GeneralFiles
              key={fileScope}
              scope={fileScope}
              actions={{
                report: interactionLog.report,
                ask:
                  busy || loading || pendingSave
                    ? undefined
                    : (prompt, image) => void send({ prompt, image }),
              }}
            />
          )}
          <AttachmentStrip pending={pending} onRemove={remove} disabled={busy} />
          <form
            className="conversation-composer general-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <textarea
              ref={textareaRef}
              onPaste={pasteFiles}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={6000}
              rows={2}
              aria-label="聊天消息"
              placeholder="给 Syntara 发消息"
              disabled={busy || Boolean(pendingSave)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <ChatScopePicker
              courses={courses}
              courseId={null}
              locked={
                pending.length > 0 || loading || busy || Boolean(pendingSave) || messages.length > 0
              }
              onChange={
                pane
                  ? (id) => pane.changeScope(id, draft)
                  : onChangeChatScope
                    ? (id) => onChangeChatScope(id, draft)
                    : undefined
              }
            />
            <VoiceInputButton
              disabled={busy || Boolean(pendingSave)}
              value={draft}
              onChange={setDraft}
            />
            <button
              type="submit"
              className="composer-send-button"
              aria-label="发送消息"
              disabled={
                preparing ||
                busy ||
                loading ||
                (!draft.trim() && !pending.length) ||
                Boolean(pendingSave)
              }
            >
              <ArrowUp size={20} />
            </button>
          </form>
        </footer>
      </main>
      {phone && sidebarOpen ? (
        <button
          type="button"
          className="general-sidebar-backdrop"
          aria-label="关闭侧边栏"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}
      {!chatShell ? (
        <aside
          className="workspace-sidebar workspace-sidebar-left general-chat-sidebar"
          ref={sidebarRef}
          role={phone ? 'dialog' : undefined}
          aria-modal={phone && sidebarOpen ? true : undefined}
          aria-label="聊天与课程侧边栏"
          inert={!sidebarOpen}
        >
          {phone ? (
            <button
              type="button"
              className="general-sidebar-close phone-glass-button"
              aria-label="关闭侧边栏"
              onClick={() => setSidebarOpen(false)}
            >
              <X size={20} />
            </button>
          ) : null}
          {drawer}
        </aside>
      ) : null}
    </section>
  );
}
