import { courseScopedEventId, type LocalCourseEvent } from '../domain/learning-experiences';
import type { LocalStudyMemory, LocalCourseWorkspace } from '../domain/models';
import type { NativeLearningAction } from '../domain/teaching';
import { isLocalCourseEventKind } from '../lib/course-schedule';

export function isWorkspaceWrite(kind: string) {
  return (
    kind === 'memory.propose_write' ||
    kind === 'note.propose_write' ||
    kind === 'workspace.propose_move' ||
    kind === 'workspace.propose_edit' ||
    kind.startsWith('calendar.propose_')
  );
}

export function payloadRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function payloadText(value: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

export function payloadStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
    : [];
}

// Resolve the proposed change before making any repository or account writes.
export function calendarProposal(
  courseId: string,
  scheduleItems: LocalCourseEvent[],
  messageId: string,
  action: NativeLearningAction,
) {
  const payload = payloadRecord(action.payload);
  const nestedEvent = payloadRecord(payload.event);
  const value = Object.keys(nestedEvent).length ? nestedEvent : payload;
  if (action.kind === 'calendar.propose_delete') {
    const requestedEventId = payloadText(value, 'id', 'eventId');
    if (!requestedEventId) throw new Error('这个删除提案缺少明确的日历事项 ID。');
    const scopedEventId = courseScopedEventId(courseId, 'ai-proposal', requestedEventId);
    const event = scheduleItems.find(
      (item) =>
        item.courseId === courseId && (item.id === requestedEventId || item.id === scopedEventId),
    );
    if (!event) throw new Error('当前课程中找不到这个日历事项，未执行删除。');

    return { type: 'delete' as const, event };
  }
  if (action.kind !== 'calendar.propose_add' && action.kind !== 'calendar.propose_update') {
    throw new Error('无法识别的日历提案。');
  }
  const date = payloadText(value, 'date', 'eventDate', 'scheduledDate');
  if (!date) throw new Error('这个日历提案缺少日期，不能写入本机日历。');
  const requestedEventId = payloadText(value, 'id', 'eventId');
  const scopedEventId = courseScopedEventId(
    courseId,
    'ai-proposal',
    requestedEventId || `${messageId}:${action.id}`,
  );
  const existingEvent = scheduleItems.find(
    (item) =>
      item.courseId === courseId &&
      (item.id === scopedEventId ||
        (action.kind === 'calendar.propose_update' &&
          requestedEventId &&
          item.id === requestedEventId)),
  );
  const eventId = existingEvent?.id ?? scopedEventId;
  const timestamp = Date.now();
  const courseEvent: LocalCourseEvent = {
    id: eventId,
    courseId,
    title: payloadText(value, 'title', 'label') || action.label,
    date,
    note: payloadText(value, 'note', 'reason', 'summary') || action.summary || '',
    kind: isLocalCourseEventKind(value.kind) ? value.kind : 'other',
    source: 'ai-proposal',
    status: 'active',
    createdAt: existingEvent?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };

  return { type: 'save' as const, event: courseEvent };
}

export function memoryProposal(
  visible: Pick<LocalCourseWorkspace, 'course' | 'notebooks' | 'memories'>,
  conversationId: string,
  action: NativeLearningAction,
) {
  const payload = payloadRecord(action.payload);
  const candidate = payloadRecord(payload.memory ?? payload.candidate);
  const memoryValue = Object.keys(candidate).length ? candidate : payload;
  const text = payloadText(memoryValue, 'text', 'content', 'summary');
  if (!text) throw new Error('这个记忆提案缺少可写入的学习结论。');
  const kind = payloadText(memoryValue, 'kind') || 'learner_state';
  const notebookId = payloadText(memoryValue, 'notebookId');
  // 保留记忆检索使用的笔记节、概念和题目引用。
  const references = payloadStringList(memoryValue.sourceReferences);
  // Keep separate observations across chats. Merging would also break conversation deletion.
  const requestedId = payloadText(memoryValue, 'id', 'memoryId');
  if (notebookId && !visible.notebooks.some((n) => n.id === notebookId))
    throw new Error('该笔记已不可用。');
  const original = visible.memories.find((item) => item.id === requestedId);
  const existing =
    (original?.source === 'ai-proposal-confirmed' && original.conversationId === conversationId
      ? original
      : undefined) ??
    visible.memories.find(
      (item) =>
        item.status === 'active' &&
        item.kind === kind &&
        item.source === 'ai-proposal-confirmed' &&
        item.conversationId === conversationId &&
        item.title === (payloadText(memoryValue, 'title') || action.label) &&
        (item.notebookId ?? '') === notebookId &&
        item.sourceReferences.some(
          (ref) =>
            typeof ref === 'string' && ref.startsWith('concept:') && references.includes(ref),
        ),
    );
  const timestamp = Date.now();
  const memory: LocalStudyMemory = {
    id: existing?.id ?? `native-memory-${crypto.randomUUID()}`,
    courseId: visible.course.id,
    notebookId: notebookId || existing?.notebookId || null,
    targetType: payloadText(memoryValue, 'targetType') || 'course',
    scope: payloadText(memoryValue, 'scope') || 'course',
    kind,
    status: 'active',
    source: 'ai-proposal-confirmed',
    // 更新记忆时保留最初的对话来源。
    conversationId: existing ? (existing.conversationId ?? null) : conversationId,
    title: payloadText(memoryValue, 'title') || action.label,
    text,
    reason: payloadText(memoryValue, 'reason') || action.summary || null,
    question: payloadText(memoryValue, 'question') || null,
    sourceReferences: [
      ...new Set([
        ...(existing?.sourceReferences ?? []).filter(
          (ref): ref is string => typeof ref === 'string',
        ),
        ...(original && original.id !== existing?.id ? ['memory:' + original.id] : []),
        ...references,
      ]),
    ],
    confidence: typeof memoryValue.confidence === 'number' ? memoryValue.confidence : null,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
  return { memory, existingId: existing?.id };
}
