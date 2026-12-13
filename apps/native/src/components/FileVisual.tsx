import { X } from 'lucide-react';
import { formatFileSize, type ChatFileKind, type PendingChatFile } from '../data/chat-files';
import type { PendingChatImage } from '../data/chat-images';
import './file-visual.css';

type Kind = ChatFileKind | 'image' | 'markdown' | 'memory' | 'chat';
const formats = {
  memory: ['', '记忆'],
  chat: ['', '聊天'],
  doc: ['W', 'Word'],
  slides: ['P', 'PowerPoint'],
  pdf: ['PDF', 'PDF'],
  markdown: ['MD', 'Markdown'],
  table: ['CSV', '表格'],
  code: ['</>', '代码'],
  text: ['TXT', '文本'],
  image: ['IMG', '图片'],
} as const;
function format(name: string, kind: Kind) {
  if (kind !== 'text') return kind;
  if (/\.(md|markdown)$/i.test(name)) return 'markdown';
  if (/\.(csv|tsv)$/i.test(name)) return 'table';
  return /\.(txt|tex)$/i.test(name) || !name.includes('.') ? 'text' : 'code';
}

export function FileVisual({
  name,
  kind,
  thumbnail,
}: {
  name: string;
  kind: Kind;
  thumbnail?: string;
}) {
  const type = format(name, kind);
  const ext = name.split('.').pop()?.toUpperCase();
  const mark = type === 'table' && ext === 'TSV' ? 'TSV' : formats[type][0];
  return (
    <span aria-hidden="true" className="file-visual" data-format={type}>
      {thumbnail ? (
        <img alt="" src={thumbnail} draggable={false} />
      ) : (
        <svg viewBox="0 0 48 48" fill="none">
          <path
            d="M14 3h15l12 12v25a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Z"
            fill="white"
          />
          <path
            d="M14 3h15l12 12v25a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Z"
            fill="currentColor"
            fillOpacity=".11"
            stroke="currentColor"
            strokeOpacity=".36"
          />
          <path d="M29 3v8a4 4 0 0 0 4 4h8Z" fill="currentColor" opacity=".45" />
          {type === 'slides' ? (
            <g fill="currentColor">
              <path opacity=".45" d="M23 10a7 7 0 1 0 7 7h-7Z" />
              <path d="M25 9v6h6a6 6 0 0 0-6-6" />
            </g>
          ) : (
            <path
              d="M16 12h8m-8 5h10m-10 5h18"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              opacity=".52"
            />
          )}
          <rect
            x="4"
            y="26"
            width={mark.length > 2 ? 31 : 26}
            height="18"
            rx="4.5"
            fill="currentColor"
          />
          {type === 'memory' ? (
            <g stroke="white" strokeWidth="1.6" strokeLinecap="round" fill="none">
              <path d="M14 36a4.5 4.5 0 1 1 6 0l-1 1.8h-4Z M16 40h2" />
            </g>
          ) : type === 'chat' ? (
            <g fill="white">
              <path d="M12 30h10q2 0 2 2v5q0 2-2 2h-6l-4 2v-2q-2 0-2-2v-5q0-2 2-2Z" />
              {[13.5, 17, 20.5].map((x) => (
                <circle key={x} cx={x} cy="34.5" r="1" fill="currentColor" />
              ))}
            </g>
          ) : (
            <text
              x={mark.length > 2 ? 19.5 : 17}
              y="39"
              textAnchor="middle"
              fill="white"
              fontSize={mark.length > 2 ? 11 : 13}
              fontWeight="750"
              fontFamily="Arial,sans-serif"
            >
              {mark}
            </text>
          )}
        </svg>
      )}
    </span>
  );
}

export function AttachmentCard({
  name,
  kind,
  size,
  thumbnail,
  onPreview,
  onRemove,
  disabled,
  removeLabel,
}: {
  name: string;
  kind: Kind;
  size?: number;
  thumbnail?: string;
  onPreview?: () => void;
  onRemove?: () => void;
  disabled?: boolean;
  removeLabel?: string;
}) {
  const type = format(name, kind);
  const extension = name.match(/^.+\.([a-z0-9]{1,8})$/i)?.[1];
  const label = extension?.toUpperCase() ?? formats[type][1];
  const body = (
    <>
      <FileVisual name={name} kind={kind} thumbnail={thumbnail} />
      <span className="attachment-info">
        <strong>{extension ? name.slice(0, -extension.length - 1) : name}</strong>
        <small>
          {label}
          {size ? ' · ' + formatFileSize(size) : ''}
        </small>
      </span>
    </>
  );
  return (
    <span className="attachment-card" title={name}>
      {onPreview ? (
        <button
          type="button"
          className="attachment-body"
          onClick={onPreview}
          aria-label={'预览 ' + name}
        >
          {body}
        </button>
      ) : (
        <span className="attachment-body">{body}</span>
      )}
      {onRemove && (
        <button
          type="button"
          className="attachment-remove"
          disabled={disabled}
          onClick={onRemove}
          aria-label={removeLabel ?? '移除 ' + name}
        >
          <X size={13} />
        </button>
      )}
    </span>
  );
}

export type ChatAttachment = PendingChatImage | PendingChatFile;
export function attachmentName(file: ChatAttachment) {
  return 'kind' in file ? file.name : (file.originalName ?? file.name);
}
export function AttachmentStrip({
  pending,
  onPreview,
  onRemove,
  disabled,
}: {
  pending: ReadonlyArray<{ item: ChatAttachment; name: string; size: number }>;
  onPreview?: (item: ChatAttachment) => void;
  onRemove: (id: string) => void;
  disabled?: boolean;
}) {
  if (!pending.length) return null;
  return (
    <div className="attachment-strip" aria-label="待发送的附件">
      {pending.map(({ item, name, size }) => (
        <AttachmentCard
          key={item.id}
          name={name}
          size={size}
          kind={'kind' in item ? item.kind : 'image'}
          thumbnail={'thumbnailDataUrl' in item ? item.thumbnailDataUrl : undefined}
          onPreview={onPreview ? () => onPreview(item) : undefined}
          onRemove={() => onRemove(item.id)}
          disabled={disabled}
          removeLabel={
            onPreview && 'thumbnailDataUrl' in item ? '移除图片 ' + item.name : undefined
          }
        />
      ))}
    </div>
  );
}
