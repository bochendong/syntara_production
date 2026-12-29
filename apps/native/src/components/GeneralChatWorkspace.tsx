import { ChatSplitButton, useChatPane, useChatTabStatus } from './ChatDesk';
import { ChatVideo } from './ChatVideo';
import { GeneralFiles } from './GeneralFiles';
import { ChatInteraction } from './chat-rich/chat-interaction';
import { AttachmentStrip } from './FileVisual';
import type { CourseLearningPage } from '../lib/native-launch';
import { useEffect, useRef, useState } from 'react';
import { useChatScroll } from './useChatScroll';
import { PanelLeft, SquarePen, X } from 'lucide-react';
import { ChatScopePicker } from './ChatScopePicker';
import { VoiceInputButton } from './VoiceInputButton';
import {
  ChatSidebarToggle,
  useChatWorkspaceShell,
  usePublishChatSidebar,
} from './ChatWorkspaceShell';
import { ChatAurora } from './ChatAurora';
import { ChatFlight } from './ChatFlight';
import { ChatSendButton } from './ChatSendButton';
import { GlassSkeletonRows } from './GlassLoadMore';
import { RecallThinking } from './RecallThinking';
import { PhoneChatDrawer } from './PhoneChatDrawer';
import { ChatRichText } from './chat-rich/ChatRichText';
import { generalChatClient, type GeneralChatClient } from '../data/general-chat';
import type { ChatResponseStrength } from '../data/ai-client';
import type { LocalCourseSummary } from '../domain/models';
import { usePhoneLayout } from '../lib/use-phone-layout';
import { useBackDismiss } from '../lib/use-back-dismiss';
import { usePhoneKeyboardInset } from '../lib/use-phone-keyboard';
import './general-chat.css';
import './empty-chat-layout.css';
import { useGeneralChat } from './useGeneralChat';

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

  const chatShell = useChatWorkspaceShell();
  const [sidebarOpen, setSidebarOpen] = useState(!phone);
  const [sidebarPhone, setSidebarPhone] = useState(phone);
  if (sidebarPhone !== phone) {
    setSidebarPhone(phone);
    setSidebarOpen(!phone);
  }
  const sidebarVisible = chatShell ? !chatShell.collapsed : sidebarOpen;

  const workspaceRef = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useBackDismiss(phone && sidebarOpen, () => setSidebarOpen(false));

  const {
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
  } = useGeneralChat({
    client,
    initialConversationId,
    initialDraft,
    phone,
    fileScope,
    responseStrength,
    closeSidebar: () => {
      if (phone) setSidebarOpen(false);
    },
    pinToBottom: () => pinToBottom(),
    focusComposer: () => textareaRef.current?.focus(),
  });
  const { conversationContentRef, handleConversationScroll, pinToBottom, scrollToBottomIfPinned } =
    useChatScroll({
      scope: fileScope,
      conversationId: selected,
      visible: pane?.visible !== false,
      messages,
      hasMessages: !!messages.length || !!streaming,
      attachmentCount: pending.length,
      streaming,
    });
  usePhoneKeyboardInset(true, workspaceRef, scrollToBottomIfPinned);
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

  const open = (action: () => void) => {
    if (phone) setSidebarOpen(false);
    action();
  };
  const drawer = (
    <PhoneChatDrawer
      onOpenRecentChat={pane ? pane.open : onOpenRecentChat}
      pendingConversationId={pane?.pendingConversationId}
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
      accountId={accountId}
      busyChatIds={pane?.busyChatIds}
    />
  );
  usePublishChatSidebar(drawer, pane?.focused);
  const title = conversations.find((row) => row.id === selected)?.title || '新聊天';
  useChatTabStatus(
    {
      conversationId: loading ? (initialConversationId ?? null) : selected,
      title,
      busy: busy || preparing || !!pendingSave,
      unsaved: !!draft || !!pending.length || !!pendingSave,
      keep: !!error,
      files: false,
    },
    !loading,
  );
  const readingHistory = loading && !!initialConversationId && !messages.length;
  const emptyChat = !readingHistory && !error && !busy && messages.length === 0 && !streaming;

  return (
    <section
      ref={workspaceRef}
      className={`course-workspace is-split general-chat-workspace${chatShell ? ' has-persistent-sidebar' : ''}${sidebarVisible ? ' general-sidebar-open' : ' general-sidebar-collapsed'}`}
      data-chat-side={pane?.managed ? (pane.visible ? pane.side : 'hidden') : undefined}
      data-chat-reveal={pane?.reveal}
      onPointerDownCapture={pane?.focus}
      onFocusCapture={pane?.focus}
      aria-label="普通聊天工作台"
    >
      <main className={`conversation-workspace${emptyChat ? ' is-empty-chat' : ''}`}>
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
          ref={conversationContentRef}
          onScroll={handleConversationScroll}
          aria-busy={busy || loading}
        >
          {readingHistory ? (
            <div className="chat-history-status">
              <GlassSkeletonRows rows={3} height={13} label="正在读取对话…" />
            </div>
          ) : emptyChat ? (
            <div className="general-chat-welcome">
              <ChatFlight />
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
              {(busy && !pendingSave) || streaming ? (
                <article
                  className="general-message general-message-assistant"
                  aria-label={busy ? 'Syntara 正在回复' : 'Syntara'}
                >
                  <span className="general-message-author">Syntara</span>
                  {streaming ? (
                    <ChatRichText text={streaming} streaming={busy} />
                  ) : (
                    <RecallThinking />
                  )}
                  {!busy && !error && streaming && (
                    <small className="chat-stopped" role="status">
                      已停止生成
                    </small>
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
              <button type="button" onClick={retryError} disabled={busy}>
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
            inert={pane?.leaving}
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
            <ChatSendButton
              onStop={stopReply}
              label="发送消息"
              disabled={
                preparing ||
                busy ||
                loading ||
                (!draft.trim() && !pending.length) ||
                Boolean(pendingSave)
              }
            />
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
