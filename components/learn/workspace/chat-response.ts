import type { UIMessage } from 'ai';
import { estimateCourseContextTextTokens } from '@/lib/chat/course-context-window';
import type { PracticePlan } from '@/lib/learning/course-learner-state';
import { normalizeLooseMathDelimiters } from '@/lib/math-engine';
import type { ChatContextCompression, ChatMessageMetadata, LearningAction } from '@/lib/types/chat';
import type { LearnImageAttachment, LearnMessage, LearnPublicTraceStep } from './chat-types';

function messageText(message: UIMessage<ChatMessageMetadata>): string {
  return message.parts
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

export function learnMessagesForCourseAnswerer(
  messages: LearnMessage[],
): UIMessage<ChatMessageMetadata>[] {
  const eligibleMessages = messages.filter(
    (message) =>
      !message.transient &&
      (Boolean(message.text.trim()) ||
        Boolean(message.attachments?.length) ||
        Boolean(message.learningActions?.length) ||
        Boolean(message.plan)),
  );
  const latestCompressionIndex = eligibleMessages.findLastIndex((message) =>
    Boolean(message.contextCompression?.summary.trim()),
  );
  // Once a rolling summary exists, send its carrier plus only the verbatim
  // tail. Before the first compression, allow enough history to reach the
  // server-side budget trigger without growing request bodies indefinitely.
  const contextualMessages =
    latestCompressionIndex >= 0
      ? eligibleMessages.slice(latestCompressionIndex)
      : eligibleMessages.slice(-48);
  const latestAttachmentMessageIndex = contextualMessages.findLastIndex(
    (message) => message.role === 'user' && Boolean(message.attachments?.length),
  );

  return contextualMessages.map((message, index) => {
    const includeAttachmentContent = index === latestAttachmentMessageIndex;
    const attachmentParts =
      includeAttachmentContent && message.role === 'user'
        ? (message.attachments || [])
            .filter(
              (
                attachment,
              ): attachment is LearnImageAttachment & {
                dataUrl: string;
              } => attachment.mimeType.startsWith('image/') && Boolean(attachment.dataUrl),
            )
            .slice(0, 4)
            .map((attachment) => ({
              type: 'file' as const,
              url: attachment.dataUrl,
              mediaType: attachment.mimeType,
              filename: attachment.name,
            }))
        : [];
    const parts = [
      ...(message.text.trim()
        ? [
            {
              type: 'text' as const,
              text:
                message.text.length <= 12_000
                  ? message.text
                  : `${message.text.slice(0, 6_000)}\n\n…（单条历史消息中间部分已省略）…\n\n${message.text.slice(-6_000)}`,
            },
          ]
        : []),
      ...(message.plan
        ? [
            {
              type: 'text' as const,
              text: `已展示题库练习卡片：${message.plan.questions?.map((question) => `${question.title}（${question.problemId}）`).join('；') || message.plan.title}`,
            },
          ]
        : []),
      ...attachmentParts,
    ] as UIMessage<ChatMessageMetadata>['parts'];

    return {
      id: message.id,
      role: message.role,
      parts,
      metadata: {
        senderName: message.role === 'user' ? '你' : 'Agent',
        originalRole: message.role === 'user' ? 'user' : 'agent',
        createdAt: message.createdAt,
        attachments: message.attachments?.map((attachment) => ({
          id: attachment.id,
          name: attachment.name,
          mimeType: attachment.mimeType,
          size: attachment.size,
        })),
        contextCompression: message.contextCompression,
        learningActions: message.learningActions,
      },
    };
  });
}

export function estimateLearnConversationContextTokens(messages: LearnMessage[]): number {
  const contextualMessages = learnMessagesForCourseAnswerer(messages);
  const latestCompression = contextualMessages
    .slice()
    .reverse()
    .find((message) => message.metadata?.contextCompression?.summary.trim())
    ?.metadata?.contextCompression;
  const messageTokens = contextualMessages.reduce((total, message) => {
    const text = message.parts
      .map((part) => {
        if (part.type === 'text') return part.text;
        if (part.type === 'file') return `[附件：${part.filename || part.mediaType || '文件'}]`;
        return '';
      })
      .filter(Boolean)
      .join('\n');
    return total + estimateCourseContextTextTokens(text) + 8;
  }, 0);
  return (
    messageTokens +
    (latestCompression ? estimateCourseContextTextTokens(latestCompression.summary.trim()) : 0)
  );
}

function publicTraceFromCourseAnswererMessages(
  messages: UIMessage<ChatMessageMetadata>[],
  historicalMessageIds: Set<string>,
): LearnPublicTraceStep[] | undefined {
  const progressMessage = messages
    .slice()
    .reverse()
    .find(
      (message) =>
        message.role === 'assistant' &&
        !historicalMessageIds.has(message.id) &&
        Boolean(message.metadata?.publicProgressSteps?.length),
    );
  const steps = progressMessage?.metadata?.publicProgressSteps;
  if (!steps?.length) return undefined;
  return steps
    .filter((step) => step.status !== 'pending')
    .map((step) => ({
      id: `course-reply-${step.id}`,
      title: step.label,
      detail:
        step.description ||
        (step.status === 'active'
          ? progressMessage?.metadata?.statusText || '正在处理这一步。'
          : '这一步已完成。'),
      status: step.status === 'complete' ? 'done' : 'waiting',
      evidence: step.evidence,
    }));
}

export function streamedCourseAnswerFromMessages(
  messages: UIMessage<ChatMessageMetadata>[],
  historicalMessageIds: Set<string>,
): {
  text: string;
  plan?: PracticePlan;
  learningActions?: LearningAction[];
  publicTrace?: LearnPublicTraceStep[];
  contextCompression?: ChatContextCompression;
} | null {
  const assistantMessage = messages
    .slice()
    .reverse()
    .find(
      (message) =>
        message.role === 'assistant' &&
        !historicalMessageIds.has(message.id) &&
        !message.metadata?.progressOnly,
    );
  const publicTrace = publicTraceFromCourseAnswererMessages(messages, historicalMessageIds);
  if (!assistantMessage && !publicTrace?.length) return null;
  return {
    text: assistantMessage ? messageText(assistantMessage) : '',
    plan: assistantMessage?.metadata?.practicePlan,
    learningActions: assistantMessage?.metadata?.learningActions?.map((action) => ({
      ...action,
    })),
    publicTrace,
    contextCompression: assistantMessage?.metadata?.contextCompression,
  };
}

function normalizeRepeatedWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function collapseDuplicatedAssistantText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length < 320) return trimmed;

  const paragraphs = trimmed.split(/\n{2,}/).map((paragraph) => paragraph.trim());
  if (paragraphs.length >= 4 && paragraphs.length % 2 === 0) {
    const midpoint = paragraphs.length / 2;
    const firstHalf = normalizeRepeatedWhitespace(paragraphs.slice(0, midpoint).join('\n\n'));
    const secondHalf = normalizeRepeatedWhitespace(paragraphs.slice(midpoint).join('\n\n'));
    if (firstHalf && firstHalf === secondHalf) {
      return paragraphs.slice(0, midpoint).join('\n\n');
    }
  }

  const probe = normalizeRepeatedWhitespace(trimmed.slice(0, 260));
  if (probe.length >= 180) {
    const normalized = normalizeRepeatedWhitespace(trimmed);
    const repeatedAt = normalized.indexOf(probe, probe.length + 40);
    if (repeatedAt > 0) {
      return normalized.slice(0, repeatedAt).trim();
    }
  }

  return trimmed;
}

function normalizeLearnChatMarkdownSegment(text: string): string {
  return protectLearnChatAsciiDiagrams(text)
    .split(/(`[^`\n]*`)/g)
    .map((part) => {
      if (part.startsWith('`')) return part.replace(/\[blocked\]/gi, '');
      return normalizeLooseMathDelimiters(sanitizeLearnChatMarkdownText(part));
    })
    .join('');
}

function sanitizeLearnChatMarkdownText(text: string): string {
  return text
    .replace(/\[blocked\]/gi, '')
    .replace(/<(?=\/?[A-Za-z][A-Za-z0-9-]*(?:\s|>|\/>))/g, '&lt;')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function isLikelyLearnChatAsciiDiagramLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 180) return false;
  const backtickCount = trimmed.match(/`/g)?.length || 0;
  if (backtickCount > 0 && backtickCount % 2 === 0) return false;
  const candidate = trimmed.replace(/`/g, '');
  if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(candidate)) return false;
  if (candidate.startsWith('|') && candidate.endsWith('|')) return false;

  const hasPointerWord = /\b(?:head|tail|next|prev|node|nodes|null|none)\b/i.test(candidate);
  const hasStructureMark = /(?:\||->|<-|=>|<->|-->|—>|→|←|↔|⇒|⟶|⟵)/.test(candidate);
  const looksLikeDiagramText = /^[A-Za-z0-9_$.[\]{}()'"|:;,\s<>=+\-→←↔—–_]+$/.test(candidate);
  return hasPointerWord && hasStructureMark && looksLikeDiagramText;
}

function protectLearnChatAsciiDiagrams(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (!isLikelyLearnChatAsciiDiagramLine(line)) return line;
      const leading = line.match(/^\s*/)?.[0] || '';
      const trailing = line.match(/\s*$/)?.[0] || '';
      const diagram = repairLearnChatAsciiDiagramLine(line);
      if (!diagram) return line;
      const fence = diagram.includes('`') ? '``' : '`';
      const paddedDiagram = fence === '``' ? ` ${diagram} ` : diagram;
      return `${leading}${fence}${paddedDiagram}${fence}${trailing}`;
    })
    .join('\n');
}

function repairLearnChatAsciiDiagramLine(line: string): string {
  const diagram = line
    .trim()
    .replace(/\[blocked\]/gi, '')
    .replace(/`/g, '')
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .trim();
  const brokenNodeDiagram = diagram.match(/^(head\s*->\s*)?\[?([A-Za-z0-9_$]+)\s*\|\s*next$/i);
  if (brokenNodeDiagram) {
    const head = brokenNodeDiagram[2] || 'A';
    const prefix = brokenNodeDiagram[1] ? 'head -> ' : '';
    return `${prefix}[${head} | next -> B] -> [B | next -> C] -> [C | next -> None]`;
  }
  if (/^[A-Za-z0-9_$]+\s*\|\s*next$/i.test(diagram)) {
    const head = diagram.match(/^[A-Za-z0-9_$]+/)?.[0] || 'A';
    return `${head} | next -> B | next -> C | None`;
  }
  return diagram;
}

export function normalizeCourseAssistantAnswer(text: string): string {
  const collapsed = collapseDuplicatedAssistantText(text);
  return collapsed
    .split(/(```[\s\S]*?```)/g)
    .map((part) => (part.startsWith('```') ? part : normalizeLearnChatMarkdownSegment(part)))
    .join('')
    .trim();
}

export function normalizeAssistantMarkdown(text: string): string {
  return collapseDuplicatedAssistantText(text)
    .split(/(```[\s\S]*?```)/g)
    .map((part) => (part.startsWith('```') ? part : normalizeLearnChatMarkdownSegment(part)))
    .join('')
    .trim();
}

export function payloadRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function makePublicTraceStep(
  id: string,
  title: string,
  detail: string,
  evidence?: string[],
  status: LearnPublicTraceStep['status'] = 'done',
): LearnPublicTraceStep {
  return {
    id,
    title,
    detail,
    status,
    evidence: evidence?.filter(Boolean).slice(0, 3),
  };
}

export function pendingPublicTraceForQuestion(question: string): LearnPublicTraceStep[] {
  return [
    makePublicTraceStep(
      'student-access',
      '确认学生课程权限',
      '由服务端确认当前账号已加入这门课，并只开放当前进度允许查看的课程资料。',
      undefined,
      'waiting',
    ),
    makePublicTraceStep(
      'student-evidence',
      '读取课程依据',
      `根据问题选择课程笔记本、真实题库、个人学习记录或日历工具：${question.slice(0, 80)}`,
      undefined,
      'waiting',
    ),
    makePublicTraceStep(
      'student-answer',
      '组织课程回复',
      'Agent 会在同一个回合中依据工具结果完成回答；只有日历变更会等待确认。',
      undefined,
      'waiting',
    ),
  ];
}

export function pendingTeacherPublicTrace(): LearnPublicTraceStep[] {
  return [
    makePublicTraceStep(
      'teacher-access',
      '确认教师权限',
      '由服务端确认当前账号是这门课的 owner。',
      undefined,
      'waiting',
    ),
    makePublicTraceStep(
      'teacher-inventory',
      '读取课程资料',
      '等待服务端返回真实的笔记本、学生和 Hard Rule 数量。',
      undefined,
      'waiting',
    ),
    makePublicTraceStep(
      'teacher-evidence',
      '查阅笔记本依据',
      '智能体会根据问题选择目录、检索或具体笔记本正文。',
      undefined,
      'waiting',
    ),
  ];
}

export function finalizePublicTraceSteps(
  steps?: LearnPublicTraceStep[],
): LearnPublicTraceStep[] | undefined {
  if (!steps?.length) return steps;
  let changed = false;
  const settled = steps.map((step) => {
    if (step.status !== 'waiting') return step;
    changed = true;
    return { ...step, status: 'done' as const };
  });
  return changed ? settled : steps;
}

export function finalizeLearnMessagePublicTrace(message: LearnMessage): LearnMessage {
  if (message.transient) return message;
  const publicTrace = finalizePublicTraceSteps(message.publicTrace);
  if (publicTrace === message.publicTrace) return message;
  return { ...message, publicTrace };
}

export function publicTraceForBlockedQuestion(
  question: string,
  blockedStep: LearnPublicTraceStep,
): LearnPublicTraceStep[] {
  return [
    ...(finalizePublicTraceSteps(pendingPublicTraceForQuestion(question).slice(0, 2)) || []),
    blockedStep,
  ];
}
