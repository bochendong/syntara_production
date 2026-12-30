import {
  deleteLearnSessionMessageStorage,
  readLearnSessionComposerDraft,
  readLearnSessionMessagesJson,
  writeLearnSessionMessagesJson,
  type LearnChatSession,
} from '@/features/learn-conversations/client/local-session-cache';
import {
  mergeRemoteLearnConversationMessages,
  type RemoteLearnChatSession,
  type RemoteLearnMessage,
  type RemoteLearnMessagePage,
  type RemoteLearnMessagePayload,
} from '@/features/learn-conversations/client/remote-conversation-api';
import type { MiniLectureDeck, MiniLecturePrompt } from '@/features/learn-core/client-mini-lecture';
import type {
  LearnPendingCourseAction as PendingCourseAction,
  LearnProgressProposal as ProgressProposal,
} from '@/features/learn-core/client-progress';
import type { PracticePlan } from '@/lib/learning/course-learner-state';
import type { LearnArtifact, LearningAction } from '@/lib/types/chat';
import {
  learnChatAttachmentBlobToDataUrl,
  readLearnChatAttachment,
} from '@/lib/utils/learn-chat-attachment-storage';
import {
  compactMiniLectureDeckForPersistence,
  readMiniLectureDeckLocally,
} from '@/lib/utils/mini-lecture-storage';
import { isSupportedLearnChatAttachmentMime } from './chat-attachments';
import { finalizeLearnMessagePublicTrace } from './chat-response';
import type { LearnImageAttachment, LearnMessage, LearnPublicTraceStep } from './chat-types';

export type LearnSessionListState = {
  courseId: string | null;
  totalCount: number;
  hasMore: boolean;
  nextCursor: string | null;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
};
export type LearnConversationMessagePageState = RemoteLearnMessagePage & {
  key: string;
  loading: boolean;
  error: string | null;
};

export function pruneDuplicateBlankLearnSessions(
  userId: string,
  courseId: string,
  sessions: LearnChatSession[],
  preferredSessionId: string,
  hasComposerAttachments?: (sessionId: string) => boolean,
): LearnChatSession[] {
  const blankSessionIds = new Set(
    sessions
      .filter((session) =>
        Boolean(
          (session.messageCount === 0 ||
            (session.messageCount === undefined && session.title === '新对话')) &&
          learnSessionIsBlank(readLearnSessionMessages(userId, courseId, session.id)) &&
          !readLearnSessionComposerDraft(userId, courseId, session.id).trim() &&
          !hasComposerAttachments?.(session.id),
        ),
      )
      .map((session) => session.id),
  );
  if (blankSessionIds.size <= 1) return sessions;

  const preferredBlankId = blankSessionIds.has(preferredSessionId)
    ? preferredSessionId
    : sessions.find((session) => blankSessionIds.has(session.id))?.id;
  return sessions.filter(
    (session) => !blankSessionIds.has(session.id) || session.id === preferredBlankId,
  );
}

function parseStoredLearnMessages(raw: string | null): LearnMessage[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as LearnMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((message): message is LearnMessage =>
        Boolean(
          message &&
          typeof message.id === 'string' &&
          (message.role === 'user' || message.role === 'assistant') &&
          typeof message.text === 'string' &&
          typeof message.createdAt === 'number',
        ),
      )
      .filter((message) => !message.transient)
      .map((message) =>
        finalizeLearnMessagePublicTrace({
          ...message,
          attachments: Array.isArray(message.attachments)
            ? message.attachments
                .map(normalizeLearnAttachmentReference)
                .filter((attachment): attachment is LearnImageAttachment => Boolean(attachment))
            : undefined,
        }),
      );
  } catch {
    return [];
  }
}

export function readLearnSessionMessages(
  userId: string,
  courseId: string,
  sessionId: string,
): LearnMessage[] {
  return parseStoredLearnMessages(
    readLearnSessionMessagesJson(userId, courseId, sessionId, 'local'),
  );
}

export function readLearnSessionTabMessages(
  userId: string,
  courseId: string,
  sessionId: string,
): LearnMessage[] | null {
  const raw = readLearnSessionMessagesJson(userId, courseId, sessionId, 'tab');
  return raw === null ? null : parseStoredLearnMessages(raw);
}

export function learnAttachmentReference(
  attachment: LearnImageAttachment,
): Omit<LearnImageAttachment, 'dataUrl' | 'objectUrl'> {
  return {
    id: attachment.id,
    name: attachment.name,
    mimeType: attachment.mimeType,
    size: attachment.size,
    width: attachment.width,
    height: attachment.height,
  };
}

function normalizeLearnAttachmentReference(
  attachment: NonNullable<RemoteLearnMessage['attachments']>[number],
): LearnImageAttachment | null {
  const id = attachment.id?.trim();
  const mimeType = attachment.mimeType?.trim();
  if (!id || !mimeType || !isSupportedLearnChatAttachmentMime(mimeType)) return null;
  return {
    id,
    name: attachment.name?.trim() || '附件',
    mimeType,
    size:
      typeof attachment.size === 'number' && Number.isFinite(attachment.size)
        ? Math.max(0, attachment.size)
        : 0,
    width:
      typeof attachment.width === 'number' && Number.isFinite(attachment.width)
        ? attachment.width
        : undefined,
    height:
      typeof attachment.height === 'number' && Number.isFinite(attachment.height)
        ? attachment.height
        : undefined,
  };
}

function serializableLearnMessages(messages: LearnMessage[]) {
  return messages
    .filter((message) => !message.transient)
    .map(finalizeLearnMessagePublicTrace)
    .map((message) => ({
      ...message,
      lectureDeck: compactMiniLectureDeckForPersistence(message.lectureDeck),
      attachments: message.attachments?.map(learnAttachmentReference),
    }))
    .slice(-120);
}

export function writeLearnSessionMessages(
  userId: string,
  courseId: string,
  sessionId: string,
  messages: LearnMessage[],
) {
  writeLearnSessionMessagesJson(
    userId,
    courseId,
    sessionId,
    'local',
    JSON.stringify(serializableLearnMessages(messages)),
  );
}

export function writeLearnSessionTabMessages(
  userId: string,
  courseId: string,
  sessionId: string,
  messages: LearnMessage[],
) {
  writeLearnSessionMessagesJson(
    userId,
    courseId,
    sessionId,
    'tab',
    JSON.stringify(serializableLearnMessages(messages)),
  );
}

export function deleteLearnSessionMessages(userId: string, courseId: string, sessionId: string) {
  deleteLearnSessionMessageStorage(userId, courseId, sessionId);
}

export function remoteMessageToLearnMessage(message: RemoteLearnMessage): LearnMessage {
  return finalizeLearnMessagePublicTrace({
    id: message.id,
    role: message.role,
    text: message.text || '',
    createdAt: message.createdAt || Date.now(),
    plan: message.plan == null ? undefined : (message.plan as PracticePlan),
    progressProposal:
      message.progressProposal == null ? undefined : (message.progressProposal as ProgressProposal),
    pendingAction:
      message.pendingAction == null ? undefined : (message.pendingAction as PendingCourseAction),
    lecturePrompt:
      message.lecturePrompt == null ? undefined : (message.lecturePrompt as MiniLecturePrompt),
    lectureDeck: message.lectureDeck == null ? undefined : (message.lectureDeck as MiniLectureDeck),
    learningActions:
      message.learningActions == null ? undefined : (message.learningActions as LearningAction[]),
    artifacts: message.artifacts == null ? undefined : (message.artifacts as LearnArtifact[]),
    publicTrace:
      message.publicTrace == null ? undefined : (message.publicTrace as LearnPublicTraceStep[]),
    contextCompression: message.contextCompression,
    problemCard: message.problemCard,
    attachments: message.attachments
      ?.map(normalizeLearnAttachmentReference)
      .filter((attachment): attachment is LearnImageAttachment => Boolean(attachment)),
  });
}

export function remoteLearnSessionToLocal(session: RemoteLearnChatSession): LearnChatSession {
  return {
    id: session.id,
    title: session.title,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messageCount: session.messageCount,
    currentRevision: session.currentRevision,
    remoteState: 'remote',
  };
}

export function learnMessageToRemotePayload(message: LearnMessage): RemoteLearnMessagePayload {
  const settledMessage = finalizeLearnMessagePublicTrace(message);
  return {
    id: settledMessage.id,
    role: settledMessage.role,
    text: settledMessage.text,
    createdAt: settledMessage.createdAt,
    plan: settledMessage.plan,
    progressProposal: settledMessage.progressProposal,
    pendingAction: settledMessage.pendingAction,
    lecturePrompt: settledMessage.lecturePrompt,
    lectureDeck: compactMiniLectureDeckForPersistence(settledMessage.lectureDeck),
    learningActions: settledMessage.learningActions,
    artifacts: settledMessage.artifacts,
    publicTrace: settledMessage.publicTrace,
    contextCompression: settledMessage.contextCompression,
    problemCard: settledMessage.problemCard,
    attachments: settledMessage.attachments?.map(learnAttachmentReference),
  };
}

export async function hydrateLearnMessageAttachments(args: {
  messages: LearnMessage[];
  ownerId: string;
  courseId: string;
  sessionId: string;
}): Promise<{ messages: LearnMessage[]; objectUrls: string[] }> {
  const objectUrls: string[] = [];
  const messages = await Promise.all(
    args.messages.map(async (message) => {
      let changed = false;
      const attachments = message.attachments?.length
        ? await Promise.all(
            message.attachments.map(async (attachment) => {
              if (attachment.dataUrl && attachment.objectUrl) return attachment;
              try {
                const loaded = await readLearnChatAttachment({
                  id: attachment.id,
                  context: {
                    ownerId: args.ownerId,
                    courseId: args.courseId,
                    sessionId: args.sessionId,
                    messageId: message.id,
                  },
                });
                if (!loaded) return attachment;
                const dataUrl = await learnChatAttachmentBlobToDataUrl(loaded.blob);
                changed = true;
                objectUrls.push(loaded.objectUrl);
                return {
                  ...attachment,
                  ...loaded.attachment,
                  dataUrl,
                  objectUrl: loaded.objectUrl,
                };
              } catch {
                return attachment;
              }
            }),
          )
        : message.attachments;
      let lectureDeck = message.lectureDeck;
      if (lectureDeck?.localAssetId) {
        try {
          const hydratedDeck = await readMiniLectureDeckLocally({
            context: {
              ownerId: args.ownerId,
              courseId: args.courseId,
              sessionId: args.sessionId,
              messageId: message.id,
            },
            deck: lectureDeck,
          });
          if (hydratedDeck && hydratedDeck !== lectureDeck) {
            lectureDeck = hydratedDeck;
            changed = true;
          } else if (!hydratedDeck) {
            lectureDeck = undefined;
            changed = true;
          }
        } catch {
          // The generated lecture can be regenerated if its local asset was evicted.
        }
      }
      return changed ? { ...message, attachments, lectureDeck } : message;
    }),
  );
  return { messages, objectUrls };
}

export function mergeRemoteAndLocalLearnMessages(
  baseMessages: RemoteLearnMessagePayload[],
  remoteMessages: LearnMessage[],
  localMessages: LearnMessage[],
): LearnMessage[] {
  return mergeRemoteLearnConversationMessages(
    baseMessages,
    remoteMessages.map(learnMessageToRemotePayload),
    localMessages.map(learnMessageToRemotePayload),
    { inferLocalDeletions: false },
  ).map(remoteMessageToLearnMessage);
}

export function mergeRemoteAuthoritativeLearnMessages(
  remoteMessages: LearnMessage[],
  localMessages: LearnMessage[],
): LearnMessage[] {
  const byId = new Map(localMessages.map((message) => [message.id, message]));
  for (const message of remoteMessages) byId.set(message.id, message);
  return Array.from(byId.values())
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .slice(-120);
}

export function mergeOlderRemoteLearnMessages(
  olderMessages: LearnMessage[],
  currentMessages: LearnMessage[],
): LearnMessage[] {
  const byId = new Map(olderMessages.map((message) => [message.id, message]));
  // Current messages may contain unsynced local edits, so they win over a
  // read-only historical page when ids overlap.
  for (const message of currentMessages) byId.set(message.id, message);
  return Array.from(byId.values()).sort(
    (left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id),
  );
}

export function copyableLearnMessageText(message: LearnMessage): string {
  const parts = [
    message.text.trim(),
    message.plan?.title ? `计划：${message.plan.title}` : '',
    message.progressProposal?.label ? `学习范围：${message.progressProposal.label}` : '',
    message.lectureDeck?.title ? `课堂讲解：${message.lectureDeck.title}` : '',
    message.learningActions?.length
      ? `学习操作：${message.learningActions.map((a) => a.label).join(' / ')}`
      : '',
    message.artifacts?.length ? `学习素材：${message.artifacts.length} 个` : '',
    message.attachments?.length ? `[附件 ${message.attachments.length} 个]` : '',
  ].filter(Boolean);
  return parts.join('\n').trim();
}

export function learnMessageHasContent(message: LearnMessage): boolean {
  return Boolean(
    message.text.trim() ||
    message.attachments?.length ||
    message.plan ||
    message.progressProposal ||
    message.pendingAction ||
    message.lecturePrompt ||
    message.lectureDeck ||
    message.learningActions?.length ||
    message.artifacts?.length,
  );
}

export function learnSessionIsBlank(messages: LearnMessage[]): boolean {
  return !messages.some(learnMessageHasContent);
}

export function shouldDisplayPublicTrace(message: LearnMessage): boolean {
  if (!message.publicTrace?.length) return false;
  if (message.transient) return true;
  return message.publicTrace.some((step) => step.status === 'blocked');
}

export function learnSessionUpdatedAtFromMessages(messages: LearnMessage[]): number | null {
  const messageTimes = messages
    .filter(learnMessageHasContent)
    .map((message) => message.createdAt)
    .filter((createdAt) => Number.isFinite(createdAt));
  if (!messageTimes.length) return null;
  return Math.max(...messageTimes);
}

export function learnConversationSyncSignature(args: {
  key: string;
  title: string;
  messages: RemoteLearnMessagePayload[];
  deletedMessageIds: string[];
}) {
  return JSON.stringify({
    ...args,
    deletedMessageIds: [...args.deletedMessageIds].sort(),
  });
}

export function remoteLearnMessagePayloadEqual(
  left: RemoteLearnMessagePayload | undefined,
  right: RemoteLearnMessagePayload,
): boolean {
  return Boolean(left) && JSON.stringify(left) === JSON.stringify(right);
}

export function learnSessionScopedKey(userId: string, courseId: string, sessionId: string): string {
  return [userId, courseId, sessionId].map(encodeURIComponent).join(':');
}

export function excludePendingDeletedLearnSessions(
  userId: string,
  courseId: string,
  sessions: LearnChatSession[],
  pendingDeletedSessionKeys: ReadonlySet<string>,
): LearnChatSession[] {
  return sessions.filter(
    (session) =>
      !pendingDeletedSessionKeys.has(learnSessionScopedKey(userId, courseId, session.id)),
  );
}

function normalizeLearnSessionTitle(text: string): string {
  const compact = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_`>\[\]()]/g, ' ')
    .replace(/[\/／]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const firstSentence = compact.split(/[。！？!?]/).find((part) => part.trim()) || compact;
  let title = firstSentence.trim();
  for (let index = 0; index < 4; index += 1) {
    const next = title
      .replace(/^(老师|ai|AI)[，,：:\s]*/i, '')
      .replace(/^(请帮我|可以帮我|麻烦你|帮我|帮忙|我想要|我想|请问|问一下)[，,：:\s]*/i, '')
      .trim();
    if (next === title) break;
    title = next;
  }
  if (!title) return '';
  return title.length > 24 ? `${title.slice(0, 24)}...` : title;
}

export function learnSessionTitleFromMessages(messages: LearnMessage[], fallback: string): string {
  const userMessage = messages.find(
    (message) => message.role === 'user' && (message.text.trim() || message.attachments?.length),
  );
  if (userMessage?.text.trim()) {
    return normalizeLearnSessionTitle(userMessage.text) || fallback;
  }
  if (userMessage?.attachments?.length) return '图片问题';

  const actionMessage = messages.find((message) => message.plan || message.progressProposal);
  if (actionMessage?.plan?.title) {
    return normalizeLearnSessionTitle(actionMessage.plan.title) || fallback;
  }
  if (actionMessage?.progressProposal?.title) return actionMessage.progressProposal.title;

  const assistantMessage = messages.find(
    (message) => message.role === 'assistant' && message.text.trim(),
  );
  if (assistantMessage) {
    return normalizeLearnSessionTitle(assistantMessage.text) || fallback;
  }
  return fallback;
}

export function replaceLearnMessage(
  messages: LearnMessage[],
  messageId: string,
  replacement: LearnMessage,
): LearnMessage[] {
  const index = messages.findIndex((message) => message.id === messageId);
  // A missing placeholder means the request no longer belongs to the visible
  // conversation (for example, the learner switched sessions mid-request).
  // Appending here would leak the old answer into the newly active session.
  if (index < 0) return messages;
  return messages.map((message) => (message.id === messageId ? replacement : message));
}

const learnSessionTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const learnSessionWeekdayFormatter = new Intl.DateTimeFormat('zh-CN', {
  weekday: 'short',
});

const learnSessionDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
});

export function formatLearnSessionMeta(updatedAt: number): string {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return '';
  const updated = new Date(updatedAt);
  if (Number.isNaN(updated.getTime())) return '';

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const updatedDay = new Date(updated);
  updatedDay.setHours(0, 0, 0, 0);
  const dayDifference = Math.round((today.getTime() - updatedDay.getTime()) / 86_400_000);

  if (dayDifference === 0) return learnSessionTimeFormatter.format(updated);
  if (dayDifference === 1) return '昨天';
  if (dayDifference > 1 && dayDifference < 7) {
    return learnSessionWeekdayFormatter.format(updated);
  }
  return learnSessionDateFormatter.format(updated);
}
