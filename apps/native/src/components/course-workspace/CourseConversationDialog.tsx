import { ChevronRight, MessageCircle, Plus, Search, X } from 'lucide-react';
import type { LocalConversation } from '../../domain/models';
import {
  ConversationListEnd,
  formatRelativeTime,
  type ConversationPaging,
} from '../ConversationList';
import type { useListWindow } from '../GlassLoadMore';
import { LearningEmptyState } from '../LearningEmptyState';

export function CourseConversationDialog({
  query,
  onSearch,
  conversations,
  listWindow,
  paging,
  totalCount,
  selectedConversationId,
  busy,
  onSelect,
  onCreate,
  onClose,
}: {
  query: string;
  onSearch: (query: string) => void;
  conversations: LocalConversation[];
  listWindow: ReturnType<typeof useListWindow>;
  paging: ConversationPaging;
  totalCount: number;
  selectedConversationId: string | null;
  busy: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  return (
    <div className="native-dialog-layer">
      <button
        type="button"
        className="native-dialog-backdrop"
        onClick={onClose}
        aria-label="关闭全部会话"
      />
      <section
        className="native-action-dialog native-conversation-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="native-all-conversations-title"
      >
        <header>
          <div>
            <span>当前课程</span>
            <h2 id="native-all-conversations-title">全部会话</h2>
          </div>
          <button type="button" className="round-ghost-button" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </header>
        <label className="native-dialog-search">
          <Search size={16} />
          <input
            type="search"
            value={query}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="搜索会话标题"
            autoFocus
          />
        </label>
        <nav className="native-conversation-results" aria-label="全部课程会话">
          {conversations.length ? (
            conversations.slice(0, listWindow.count).map((conversation) => (
              <button
                type="button"
                key={conversation.id}
                className={
                  conversation.id === selectedConversationId
                    ? 'native-conversation-result native-conversation-result-active'
                    : 'native-conversation-result'
                }
                onClick={() => {
                  onSelect(conversation.id);
                  onClose();
                }}
              >
                <MessageCircle size={15} />
                <span>
                  <strong>{conversation.title}</strong>
                  <small>{formatRelativeTime(conversation.updatedAt)}</small>
                </span>
                <ChevronRight size={14} />
              </button>
            ))
          ) : (
            <LearningEmptyState title="没有找到匹配的会话" compact />
          )}
          {conversations.length ? (
            <ConversationListEnd
              listWindow={listWindow}
              paging={query.trim() ? undefined : paging}
              length={conversations.length}
            />
          ) : null}
        </nav>
        <footer>
          <span>共 {totalCount} 个会话</span>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              onClose();
              onCreate();
            }}
            disabled={busy}
          >
            <Plus size={15} />
            新对话
          </button>
        </footer>
      </section>
    </div>
  );
}
