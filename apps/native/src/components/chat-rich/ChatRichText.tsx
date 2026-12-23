import { StudyItem } from './StudyWorkspace';
import { ChatActivity } from './ChatActivity';
import { memo, useMemo, type MouseEvent } from 'react';
import {
  BookOpen,
  Brain,
  Calculator,
  CalendarDays,
  CircleCheck,
  Clock,
  Flag,
  KeyRound,
  Lightbulb,
  PenLine,
  RefreshCw,
  Search,
  Star,
  Target,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { NativeTeachingEvidence } from '../../domain/teaching';
import { openUrl } from '@tauri-apps/plugin-opener';
import { marbleImages, memoryMarble } from '../../lib/learning-action-marbles';
import { renderProblemRichTextHtml } from '../problem-bank/problem-rich-text';
import { ChatCodeBlock } from './ChatCodeBlock';
import { ChatTrace } from './ChatTrace';
import { ChatQuiz } from './ChatQuiz';
import { ChatSelectionSort } from './ChatSelectionSort';
import { splitSegments, type CalloutKind } from './chat-segments';
import './chat-rich.css';

/** 回答里 [^n] 指向的来源（第 n 条课程笔记片段）。 */
export interface ChatRichSource {
  title: string;
  notebookId?: string;
}

/** 回答里 [^mn] 指向的学习记忆（第 n 颗珠子），胶囊按记忆类型上色。 */
export interface ChatRichMemory {
  id: string;
  title: string;
  kind?: string;
}

interface RichRefs {
  workspace: NativeTeachingEvidence[];
  sources: ChatRichSource[];
  memories: ChatRichMemory[];
}

const STEP_ICONS: Record<string, LucideIcon> = {
  check: CircleCheck,
  book: BookOpen,
  pen: PenLine,
  clock: Clock,
  target: Target,
  alert: TriangleAlert,
  idea: Lightbulb,
  repeat: RefreshCw,
  calendar: CalendarDays,
  flag: Flag,
  brain: Brain,
  calc: Calculator,
  search: Search,
  star: Star,
};

const CALLOUTS = {
  tip: { icon: Lightbulb, label: '提示' },
  warning: { icon: TriangleAlert, label: '易错' },
  key: { icon: KeyRound, label: '重点' },
} as const;
// 难度 / 优先级单元格：粉 = 高/难，琥珀 = 中，绿 = 低/易（和难度珠子一致）。
const BADGE_TONES: Array<[RegExp, string]> = [
  [/^(最高|很高|高|极高|难|困难|较难|挑战|必考|重点|紧急|high|hard|critical)$/i, 'hi'],
  [/^(中|中等|进阶|较高|一般|普通|medium|moderate)$/i, 'mid'],
  [/^(低|较低|易|简单|容易|基础|已掌握|low|easy)$/i, 'lo'],
];

function badgeCells(html: string): string {
  return html.replace(/<td>([^<]{1,8})<\/td>/g, (match, text: string) => {
    const tone = BADGE_TONES.find(([pattern]) => pattern.test(text.trim()))?.[1];
    return tone
      ? `<td><span class="chat-badge chat-badge-${tone}">${text.trim()}</span></td>`
      : match;
  });
}

function escapeAttr(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** 来源标题只留小节名，笔记本名放在 title 提示里。 */
function shortSourceTitle(source: ChatRichSource | undefined, index: number): string {
  if (!source) return `笔记 ${index}`;
  const parts = source.title.split(' · ');
  return parts[parts.length - 1] || source.title;
}

function citationChips(html: string, sources: ChatRichSource[]): string {
  return html.replace(/(?:@@SYNCITE(\d+)@@\s*)+/g, (group) => {
    const indexes = [...group.matchAll(/@@SYNCITE(\d+)@@/g)].map((item) => Number(item[1]));
    const unique = [...new Set(indexes)];
    const first = unique[0];
    const source = sources[first - 1];
    const extra =
      unique.length > 1 ? `<span class="chat-cite-more">+${unique.length - 1}</span>` : '';
    return `<button type="button" class="chat-cite" data-cite="${unique.join(',')}" title="${escapeAttr(
      source?.title ?? `笔记 ${first}`,
    )}"><span class="chat-cite-dot"></span><span class="chat-cite-text">${escapeAttr(
      shortSourceTitle(source, first),
    )}</span>${extra}</button>`;
  });
}

function memoryChips(html: string, memories: ChatRichMemory[]): string {
  return html.replace(/(?:@@SYNMEM(\d+)@@\s*)+/g, (group) => {
    const indexes = [...group.matchAll(/@@SYNMEM(\d+)@@/g)].map((item) => Number(item[1]));
    const unique = [...new Set(indexes)];
    const memory = memories[unique[0] - 1];
    const marble = memoryMarble(memory?.kind);
    const extra =
      unique.length > 1 ? `<span class="chat-cite-more">+${unique.length - 1}</span>` : '';
    return `<button type="button" class="chat-cite chat-cite-memory chat-cite-${marble.color}" data-memory="${unique.join(
      ',',
    )}" title="${escapeAttr(`${marble.label} · ${memory?.title ?? '学习记忆'}`)}"><img class="chat-cite-marble" src="${
      marbleImages[marble.color]
    }" alt="" /><span class="chat-cite-text">${escapeAttr(
      memory?.title ?? marble.label,
    )}</span>${extra}</button>`;
  });
}

function workspaceLabel(item: NativeTeachingEvidence) {
  return String(item.metadata?.workspaceFolder) + ' · ' + (item.title || '打开资料');
}
function workspaceChips(html: string, sources: NativeTeachingEvidence[]) {
  return html.replace(/@@SYNWORK(\d{1,2})@@/g, (_, number: string) => {
    const index = sources.findIndex((row) => row.metadata?.workspaceNumber === Number(number));
    if (index < 0) return '';
    const label = escapeAttr(workspaceLabel(sources[index]));
    return (
      '<button type="button" class="chat-cite chat-workspace-cite" data-workspace-index="' +
      index +
      '" title="' +
      label +
      '"><span class="chat-cite-text">' +
      label +
      '</span></button>'
    );
  });
}

function renderMarkdown(text: string, refs: RichRefs): string {
  const marked = text
    .replace(/\[\^w(\d{1,2})\]/g, '@@SYNWORK$1@@')
    .replace(/\[\^m(\d{1,2})\]/g, '@@SYNMEM$1@@')
    .replace(/\[\^(\d{1,2})\]/g, '@@SYNCITE$1@@');
  return workspaceChips(
    memoryChips(
      citationChips(badgeCells(renderProblemRichTextHtml(marked)), refs.sources),
      refs.memories,
    ),
    refs.workspace,
  );
}

function Markdown({ text, refs }: { text: string; refs: RichRefs }) {
  const html = useMemo(() => renderMarkdown(text, refs), [text, refs]);
  return html ? <div className="chat-rich-md" dangerouslySetInnerHTML={{ __html: html }} /> : null;
}

/** 每行：`图标 | 标题 | 说明`，图标可省（就用序号珠子）。 */
function Steps({ lines, refs }: { lines: string[]; refs: RichRefs }) {
  return (
    <ol className="chat-steps">
      {lines.map((line, index) => {
        const cells = line
          .replace(/^\s*(?:[-*]|\d+[.)])\s+/, '')
          .split('|')
          .map((cell) => cell.trim());
        const Icon = cells.length >= 2 ? STEP_ICONS[cells[0].toLowerCase()] : undefined;
        const rest = Icon || (cells.length >= 3 && !cells[0]) ? cells.slice(1) : cells;
        const [title = '', ...detail] = rest;
        return (
          <li key={index}>
            <span className="chat-step-icon" aria-hidden>
              {Icon ? <Icon size={16} strokeWidth={2} /> : index + 1}
            </span>
            <div>
              <Markdown text={`**${title}**`} refs={refs} />
              {detail.join(' | ') ? <Markdown text={detail.join(' | ')} refs={refs} /> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Callout({
  variant,
  title,
  text,
  refs,
}: {
  variant: CalloutKind;
  title: string;
  text: string;
  refs: RichRefs;
}) {
  const { icon: Icon, label } = CALLOUTS[variant];
  return (
    <aside className={`chat-callout chat-callout-${variant}`}>
      <header>
        <Icon size={14} strokeWidth={2.2} aria-hidden />
        <span>{title || label}</span>
      </header>
      <Markdown text={text} refs={refs} />
    </aside>
  );
}

const NO_WORKSPACE: NativeTeachingEvidence[] = [];
const NO_SOURCES: ChatRichSource[] = [];
const NO_MEMORIES: ChatRichMemory[] = [];

/**
 * Agent 回答：Markdown + 引用胶囊、步骤列表、逐步演示、提示框、表格徽章。
 * 点引用胶囊时回调第一条来源（下标从 0 开始）。
 */
export const ChatRichText = memo(function ChatRichText({
  text,
  streaming = false,
  workspace = NO_WORKSPACE,
  onOpenWorkspace,
  sources = NO_SOURCES,
  memories = NO_MEMORIES,
  onOpenSource,
  onOpenMemory,
}: {
  text: string;
  streaming?: boolean;
  workspace?: NativeTeachingEvidence[];
  onOpenWorkspace?: (item: NativeTeachingEvidence) => void;
  sources?: ChatRichSource[];
  memories?: ChatRichMemory[];
  onOpenSource?: (source: ChatRichSource) => void;
  onOpenMemory?: (memory: ChatRichMemory) => void;
}) {
  const segments = useMemo(() => splitSegments(text), [text]);
  const refs = useMemo(() => ({ sources, memories, workspace }), [sources, memories, workspace]);
  const hasInline = workspace.some(
    (item) =>
      item.metadata?.workspaceNumber && text.includes('[^w' + item.metadata.workspaceNumber + ']'),
  );
  const fallback = hasInline
    ? []
    : workspace.filter(
        (item, index) =>
          workspace.findIndex(
            (other) =>
              workspaceLabel(other) === workspaceLabel(item) && other.sourceId === item.sourceId,
          ) === index,
      );
  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    // 回答里的链接交给系统浏览器打开，别把 App 自己的 WebView 跳走。
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (link) {
      event.preventDefault();
      if ('__TAURI_INTERNALS__' in window) void openUrl(link.href).catch(() => undefined);
      else window.open(link.href, '_blank', 'noopener');
      return;
    }
    const ref = (event.target as HTMLElement).closest<HTMLElement>('[data-workspace-index]');
    if (ref) {
      const item = workspace[Number(ref.dataset.workspaceIndex)];
      if (item) onOpenWorkspace?.(item);
      return;
    }
    const memoryChip = (event.target as HTMLElement).closest<HTMLElement>('[data-memory]');
    if (memoryChip) {
      const memory = memories[Number(memoryChip.dataset.memory?.split(',')[0]) - 1];
      if (memory && onOpenMemory) onOpenMemory(memory);
      return;
    }
    const chip = (event.target as HTMLElement).closest<HTMLElement>('[data-cite]');
    if (!chip) return;
    const first = Number(chip.dataset.cite?.split(',')[0]);
    const source = sources[first - 1];
    if (source && onOpenSource) onOpenSource(source);
  };
  return (
    <div className="chat-message-markdown chat-rich" onClick={handleClick}>
      {segments.map((segment, index) => {
        const content =
          segment.kind === 'markdown' ? (
            <Markdown key={index} text={segment.text} refs={refs} />
          ) : segment.kind === 'activity' ? (
            <ChatActivity key={index} body={segment.body} streaming={streaming} />
          ) : segment.kind === 'quiz' ? (
            <ChatQuiz key={index} body={segment.body} streaming={streaming} />
          ) : segment.kind === 'selection' ? (
            <ChatSelectionSort
              key={index + '-' + segment.example.order + segment.example.values.join(',')}
              example={segment.example}
            />
          ) : segment.kind === 'code' ? (
            <ChatCodeBlock key={index} code={segment.code} language={segment.language} />
          ) : segment.kind === 'steps' ? (
            <Steps key={index} lines={segment.lines} refs={refs} />
          ) : segment.kind === 'trace' && segment.example ? (
            <ChatSelectionSort
              key={index + '-' + segment.example.values.join(',')}
              example={segment.example}
              original={
                <ChatTrace
                  title={segment.title}
                  lines={segment.lines}
                  renderNote={(note) => <Markdown text={note} refs={refs} />}
                />
              }
            />
          ) : segment.kind === 'trace' ? (
            <ChatTrace
              key={index}
              title={segment.title}
              lines={segment.lines}
              renderNote={(note) => <Markdown text={note} refs={refs} />}
            />
          ) : (
            <Callout
              key={index}
              variant={segment.variant}
              title={segment.title}
              text={segment.text}
              refs={refs}
            />
          );
        if (
          streaming ||
          segment.kind === 'markdown' ||
          segment.kind === 'steps' ||
          segment.kind === 'callout'
        )
          return content;
        return (
          <StudyItem key={index} index={index} segment={segment} sources={workspace}>
            {content}
          </StudyItem>
        );
      })}
      {fallback.length > 0 && (
        <div className="chat-workspace-links">
          {fallback.map((item, index) => (
            <button
              type="button"
              key={index}
              onClick={() => onOpenWorkspace?.(item)}
              className="chat-cite chat-workspace-cite"
              title={workspaceLabel(item)}
            >
              <span className="chat-cite-text">{workspaceLabel(item)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
