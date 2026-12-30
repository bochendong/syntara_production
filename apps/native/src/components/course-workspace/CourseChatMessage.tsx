import { AttachmentCard } from '../FileVisual';
import { useMemo } from 'react';
import { FileQuestion, PanelRight } from 'lucide-react';
import { problemChatCard, problemChatTitle, type ProblemChatCard } from '../../lib/problem-chat';
import type { NativeTeachingEvidence } from '../../domain/teaching';
import { chatImageThumbnails } from '../../data/chat-images';
import { chatFileChips, type PendingChatFile } from '../../data/chat-files';
import type { ChatRichMemory, ChatRichSource } from '../chat-rich/ChatRichText';
import { ChatRichText } from '../DeferredPanels';
import type { LocalMessage } from '../../domain/models';

export function ChatMessageContent({
  message,
  attachments,
  onPreview,
  onOpenNotebookId,
  onOpenWorkspace,
  onOpenMemoryId,
  activeQuestionId,
  onToggleQuestion,
}: {
  message: LocalMessage;
  attachments?: PendingChatFile[];
  onPreview?: (file: PendingChatFile) => void;
  onOpenWorkspace: (item: NativeTeachingEvidence) => void;
  onOpenNotebookId?: (notebookId: string, chunkId?: string) => void;
  onOpenMemoryId?: (memoryId: string) => void;
  activeQuestionId: string | null;
  onToggleQuestion: (card: ProblemChatCard) => void;
}) {
  if (message.role === 'user') {
    const images = chatImageThumbnails(message.metadata);
    const files = chatFileChips(message.metadata);
    const problemCard = problemChatCard(message.metadata);
    return (
      <>
        {problemCard ? (
          <ProblemChatCardChip
            title={problemCard.title}
            active={activeQuestionId === problemCard.id}
            onClick={() => onToggleQuestion(problemCard)}
          />
        ) : null}
        {images.length ? (
          <div className="chat-message-images">
            {images.map((image, index) => (
              <img key={index} src={image.thumbnailDataUrl} alt={image.name} />
            ))}
          </div>
        ) : null}
        {files.length ? (
          <div className="chat-message-files">
            {files.map((file, index) => (
              <AttachmentCard
                key={index}
                name={file.name}
                kind={file.kind}
                size={file.size}
                onPreview={
                  attachments?.[index]?.name === file.name
                    ? () => onPreview?.(attachments[index])
                    : undefined
                }
              />
            ))}
          </div>
        ) : null}
        <p>{message.text}</p>
      </>
    );
  }

  return (
    <AssistantMessageContent
      message={message}
      onOpenWorkspace={onOpenWorkspace}
      onOpenNotebookId={onOpenNotebookId}
      onOpenMemoryId={onOpenMemoryId}
    />
  );
}

/** 用户消息附带的练习题。 */
export function ProblemChatCardChip({
  title,
  active,
  onClick,
}: {
  title: string;
  active: boolean;
  onClick: () => void;
}) {
  const action = active ? '收起原题' : '查看原题';
  const { series, name } = problemChatTitle(title);
  return (
    <button
      type="button"
      className="problem-chat-card"
      title={title}
      aria-expanded={active}
      aria-label={action + ' ' + title}
      onClick={onClick}
    >
      <FileQuestion size={19} strokeWidth={1.65} aria-hidden />
      <span className="problem-chat-card-text">
        <strong>{name}</strong>
        <small>{[series, active ? '正在预览' : '查看原题'].filter(Boolean).join(' · ')}</small>
      </span>
      <PanelRight size={16} strokeWidth={1.65} aria-hidden />
    </button>
  );
}

function AssistantMessageContent({
  message,
  onOpenNotebookId,
  onOpenWorkspace,
  onOpenMemoryId,
}: {
  message: LocalMessage;
  onOpenWorkspace: (item: NativeTeachingEvidence) => void;
  onOpenNotebookId?: (notebookId: string, chunkId?: string) => void;
  onOpenMemoryId?: (memoryId: string) => void;
}) {
  const evidence = message.metadata?.evidence;
  // [^n] 指向第 n 条课程笔记片段（和发给 Agent 的顺序一致）。
  const sources = useMemo<ChatRichSource[]>(
    () =>
      (evidence ?? [])
        .filter((item) => item.sourceType === 'notebook')
        .map((item) => {
          const notebookId = item.metadata?.notebookId;
          return {
            title: item.title ?? '课程笔记',
            chunkId: typeof item.sourceId === 'string' ? item.sourceId : undefined,
            notebookId: typeof notebookId === 'string' ? notebookId : undefined,
          };
        }),
    [evidence],
  );
  // [^mn] 指向第 n 条学习记忆。
  const memories = useMemo<ChatRichMemory[]>(
    () =>
      (evidence ?? [])
        .filter((item) => item.sourceType === 'memory' && item.sourceId)
        .map((item) => {
          const kind = item.metadata?.kind;
          return {
            id: item.sourceId as string,
            title: item.title ?? '学习记忆',
            kind: typeof kind === 'string' ? kind : undefined,
          };
        }),
    [evidence],
  );
  return (
    <ChatRichText
      streaming={message.id.startsWith('stream-')}
      text={message.text}
      workspace={evidence?.filter(
        (row) => row.sourceType === 'source' && typeof row.metadata?.workspaceFolder === 'string',
      )}
      onOpenWorkspace={onOpenWorkspace}
      sources={sources}
      memories={memories}
      onOpenMemory={(memory) => onOpenMemoryId?.(memory.id)}
      onOpenSource={(source) => {
        if (source.notebookId) onOpenNotebookId?.(source.notebookId, source.chunkId);
      }}
    />
  );
}
