import { useEffect } from 'react';
import {
  ArrowLeft,
  Menu,
  MessageCircle,
  PanelLeftClose,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { GlassLoadMore, useListWindow, type LoadMoreState } from './GlassLoadMore';
import type { LocalConversation } from '../domain/models';

export function formatRelativeTime(timestamp: number): string {
  const seconds = Math.max(1, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return `${seconds} 秒前`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.round(hours / 24)} 天前`;
}

/** 会话列表的「下一页」：本机的看完了，再向网页要。 */
export type ConversationPaging = {
  hasMore: boolean;
  state: LoadMoreState;
  onLoadMore: () => void | Promise<void>;
};

/** 本机只存了一部分会话，搜索时停顿一下再问网页，找到的会话会出现在列表里。 */
export function useRemoteConversationSearch(query: string, search?: (query: string) => void) {
  useEffect(() => {
    const keyword = query.normalize('NFKC').trim();
    if (!keyword || !search) return;
    const timer = window.setTimeout(() => search(keyword), 350);
    return () => window.clearTimeout(timer);
  }, [query, search]);
}

/** 列表末尾的弹珠：先多显示本机已有的，看完了再向网页要下一页。 */
export function ConversationListEnd({
  listWindow,
  paging,
  length,
}: {
  listWindow: ReturnType<typeof useListWindow>;
  paging?: ConversationPaging;
  length: number;
}) {
  if (listWindow.hasHidden) {
    return <GlassLoadMore onLoadMore={listWindow.showMore} watchKey={listWindow.count} />;
  }
  if (!paging?.hasMore) return null;
  return <GlassLoadMore onLoadMore={paging.onLoadMore} state={paging.state} watchKey={length} />;
}

export function SessionsPanel({
  conversations,
  selectedConversationId,
  busy,
  onBack,
  onClose,
  onCollapse,
  onCreateConversation,
  onDeleteConversation,
  onShowAllConversations,
  onSelectConversation,
  paging,
}: {
  conversations: LocalConversation[];
  selectedConversationId: string | null;
  busy: boolean;
  paging?: ConversationPaging;
  onBack: () => void;
  onClose?: () => void;
  onCollapse?: () => void;
  onCreateConversation: () => void;
  onDeleteConversation: (conversation: LocalConversation) => void;
  onShowAllConversations: () => void;
  onSelectConversation: (conversationId: string) => void;
}) {
  const listWindow = useListWindow(conversations.length, conversations[0]?.courseId);
  return (
    <div className="sessions-panel">
      <div className="sessions-back-row">
        <button type="button" onClick={onBack} className="plain-row-button">
          <ArrowLeft size={16} strokeWidth={1.8} />
          <span>聊天</span>
        </button>
        {onClose ? (
          <button type="button" className="round-ghost-button" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        ) : null}
      </div>

      <section className="sessions-heading">
        <div>
          <h2>会话历史</h2>
        </div>
        <div className="sessions-heading-actions">
          <button
            type="button"
            className="round-ghost-button"
            onClick={onShowAllConversations}
            aria-label="搜索全部会话"
          >
            <Search size={16} strokeWidth={1.8} />
          </button>
          {onCollapse ? (
            <button
              type="button"
              className="round-ghost-button desktop-collapse"
              onClick={onCollapse}
              aria-label="收起会话历史"
            >
              <PanelLeftClose size={16} strokeWidth={1.8} />
            </button>
          ) : null}
        </div>
      </section>

      <button
        type="button"
        className="new-conversation-button"
        onClick={onCreateConversation}
        disabled={busy}
      >
        <Plus size={16} strokeWidth={1.8} />
        新对话
      </button>

      <nav className="session-list" aria-label="当前课程会话历史">
        {conversations.length ? (
          <>
            <p className="session-group-title">最近</p>
            {conversations.slice(0, listWindow.count).map((conversation) => {
              const active = conversation.id === selectedConversationId;
              return (
                <div
                  className={
                    active ? 'session-row-shell session-row-shell-active' : 'session-row-shell'
                  }
                  key={conversation.id}
                >
                  <button
                    type="button"
                    className="session-row"
                    onClick={() => onSelectConversation(conversation.id)}
                  >
                    <MessageCircle size={14} strokeWidth={1.7} />
                    <span>{conversation.title}</span>
                    <time>{formatRelativeTime(conversation.updatedAt)}</time>
                  </button>
                  <button
                    type="button"
                    className="session-delete-button"
                    onClick={() => onDeleteConversation(conversation)}
                    aria-label={`删除会话：${conversation.title}`}
                    title="删除会话"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
            <ConversationListEnd
              listWindow={listWindow}
              paging={paging}
              length={conversations.length}
            />
          </>
        ) : (
          <p className="sessions-empty-copy">还没有会话，先开始一次新的学习对话。</p>
        )}
      </nav>

      <div className="sessions-footer">
        <button type="button" className="plain-row-button" onClick={onShowAllConversations}>
          <Menu size={15} />
          <span>全部会话</span>
        </button>
        <span>{conversations.length}</span>
      </div>
    </div>
  );
}
