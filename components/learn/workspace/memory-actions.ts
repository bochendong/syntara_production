import type {
  ConfirmedLearnerMemoryType,
  LearnerMemoryCorrectionMode,
} from '@/lib/learning/confirmed-memory-shadow-state';
import type { LearningAction } from '@/lib/types/chat';
import type { MemoryWriteCandidate, MemoryWriteContentType } from '@/lib/utils/memory-write-api';

export function learnActionTitle(action: LearningAction): string {
  switch (action.kind) {
    case 'calendar.propose_add':
      return '添加到学习日历';
    case 'calendar.propose_update':
      return '修改学习日历';
    case 'calendar.propose_delete':
      return '删除日历事项';
    case 'calendar.search':
      return '查看学习日程';
    case 'calendar.start_recent':
      return '开始最近活动';
    case 'memory.search':
      return '查看学习记忆';
    case 'web.search':
      return '联网搜索';
    case 'review_mode.request_choice':
      return '选择复习方式';
    case 'classroom.propose_temporary_explanation':
      return '生成临时课堂';
    case 'memory.propose_write':
      return '写入学习记忆';
    default:
      return action.label;
  }
}

export function actionPayload(action: LearningAction): Record<string, unknown> {
  return action.payload && typeof action.payload === 'object' ? action.payload : {};
}

export function payloadString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

export function actionSummary(action: LearningAction): string {
  const payload = actionPayload(action);
  return (
    payloadString(payload.summary) ||
    payloadString(payload.reason) ||
    action.summary ||
    action.label ||
    learnActionTitle(action)
  ).slice(0, 500);
}

export function memoryActionType(action: LearningAction): ConfirmedLearnerMemoryType {
  const value = payloadString(action.payload?.memoryType).toLowerCase();
  if (
    value === 'weakness' ||
    value === 'mastery' ||
    value === 'progress' ||
    value === 'preference' ||
    value === 'correction' ||
    value === 'next_step'
  ) {
    return value;
  }
  return 'other';
}

export function memoryActionConcept(action: LearningAction, summary: string): string {
  const payload = actionPayload(action);
  const concepts = Array.isArray(payload.concepts)
    ? payload.concepts.map((value) => payloadString(value)).filter(Boolean)
    : [];
  return (
    payloadString(payload.knowledgePoint) ||
    payloadString(payload.concept) ||
    concepts[0] ||
    payloadString(payload.title) ||
    summary.slice(0, 64)
  );
}

export function memoryActionStructuredText(action: LearningAction, summary: string): string {
  const payload = actionPayload(action);
  const lines = [
    payloadString(payload.knowledgePoint) || payloadString(payload.concept)
      ? `知识点：${payloadString(payload.knowledgePoint) || payloadString(payload.concept)}`
      : '',
    payloadString(payload.masteredSignal) ? `掌握：${payloadString(payload.masteredSignal)}` : '',
    payloadString(payload.stuckPoint) || payloadString(payload.weakness)
      ? `薄弱：${payloadString(payload.stuckPoint) || payloadString(payload.weakness)}`
      : '',
    payloadString(payload.cause) || payloadString(payload.probableCause)
      ? `原因：${payloadString(payload.cause) || payloadString(payload.probableCause)}`
      : '',
    payloadString(payload.nextTeachingMove) || payloadString(payload.nextStep)
      ? `下一步：${payloadString(payload.nextTeachingMove) || payloadString(payload.nextStep)}`
      : '',
  ].filter(Boolean);
  const normalizedSummary = summary.trim();
  if (normalizedSummary && lines.length && !lines.join('\n').includes(normalizedSummary)) {
    lines.push(`补充：${normalizedSummary}`);
  }
  return lines.length ? lines.join('\n') : normalizedSummary;
}

export function memoryCorrectionMode(
  action: LearningAction,
  summary: string,
): LearnerMemoryCorrectionMode {
  const payload = actionPayload(action);
  const explicit = [
    payloadString(payload.correctedMemoryType),
    payloadString(payload.correctedState),
    payloadString(payload.correctionType),
    payloadString(payload.status),
  ]
    .join(' ')
    .toLowerCase();
  const evidence = `${explicit}\n${summary}`;
  if (
    /(?:不是|并非|并不是|不代表).{0,12}(?:不会|不懂|不熟|不掌握)|(?:我|学生).{0,12}(?:会|懂|掌握).{0,24}(?:只是|但|不过)/i.test(
      evidence,
    )
  ) {
    return 'mastery';
  }
  if (
    /(?:not[_\s-]?mastered|not[_\s-]?understood|weakness|weak|不会|不懂|不熟|不掌握|没有掌握|薄弱|仍然?错|还是错)/i.test(
      evidence,
    )
  ) {
    return 'weakness';
  }
  if (
    /(?:mastery|mastered|understood|stable|掌握|会了|已经会|已经懂|不是.{0,8}(?:不会|不懂)|只(?:是|不过).{0,20}(?:粗心|忘记|不稳定))/i.test(
      evidence,
    )
  ) {
    return 'mastery';
  }
  return 'resolve';
}

function memoryActionContentType(memoryType: string): MemoryWriteContentType {
  if (memoryType === 'weakness' || memoryType === 'correction') return 'weakness';
  return 'learning_pattern';
}

function memoryActionStudyKind(memoryType: string): string {
  if (memoryType === 'weakness' || memoryType === 'correction') return 'knowledge_gap';
  if (memoryType === 'preference') return 'preference';
  if (memoryType === 'mastery') return 'mastery';
  if (memoryType === 'progress') return 'progress';
  if (memoryType === 'next_step') return 'next_teaching_move';
  return 'reflection';
}

export function memoryActionTitle(action: LearningAction): string {
  const payload = actionPayload(action);
  return (
    payloadString(payload.title) ||
    payloadString(payload.label) ||
    action.label ||
    '已确认的学习记忆'
  ).slice(0, 120);
}

function stableLearningActionCandidateId(actionId: string): string {
  let hash = BigInt('0xcbf29ce484222325');
  const prime = BigInt('0x100000001b3');
  for (let index = 0; index < actionId.length; index += 1) {
    hash ^= BigInt(actionId.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return `learn-action:${hash.toString(16).padStart(16, '0')}`;
}

export function memoryWriteCandidateFromLearningAction(args: {
  action: LearningAction;
  courseId: string;
  conversationId: string;
  summary: string;
}): MemoryWriteCandidate {
  const memoryType = memoryActionType(args.action);
  const title = memoryActionTitle(args.action);
  const reason =
    payloadString(args.action.payload?.reason) ||
    payloadString(args.action.payload?.cause) ||
    payloadString(args.action.payload?.probableCause) ||
    '学生在课程聊天里确认了这条学习记忆，后续讲解、复习和练习选择应参考它。';
  return {
    id: stableLearningActionCandidateId(args.action.id),
    trigger: memoryType === 'correction' ? 'fact_correction' : 'explicit_user',
    contentType: memoryActionContentType(memoryType),
    targetType: 'course',
    targetId: args.courseId,
    conversationId: args.conversationId,
    privacy: 'private',
    title,
    text: args.summary,
    source: 'learn.learning_action',
    sourceRef: {
      actionId: args.action.id,
      actionKind: args.action.kind,
      memoryType,
      evidence: args.action.evidence || args.action.payload?.evidence || null,
      knowledgePoint: args.action.payload?.knowledgePoint || args.action.payload?.concept || null,
      masteredSignal: args.action.payload?.masteredSignal || null,
      stuckPoint: args.action.payload?.stuckPoint || args.action.payload?.weakness || null,
      cause: args.action.payload?.cause || args.action.payload?.probableCause || null,
      nextTeachingMove:
        args.action.payload?.nextTeachingMove || args.action.payload?.nextStep || null,
    },
    studyMemory: {
      targetType: 'course',
      targetId: args.courseId,
      scope: 'private',
      kind: memoryActionStudyKind(memoryType),
      title,
      text: args.summary,
      reason,
      sourceReferences: [
        {
          order: 1,
          title: `课程对话中的已确认记忆操作 ${args.action.id}`,
          why: reason,
          source: 'learn.learning_action',
          actionId: args.action.id,
          conversationId: args.conversationId,
          memoryType,
          evidence: args.action.evidence || args.action.payload?.evidence || null,
          knowledgePoint:
            args.action.payload?.knowledgePoint || args.action.payload?.concept || null,
          masteredSignal: args.action.payload?.masteredSignal || null,
          stuckPoint: args.action.payload?.stuckPoint || args.action.payload?.weakness || null,
          cause: args.action.payload?.cause || args.action.payload?.probableCause || null,
          nextTeachingMove:
            args.action.payload?.nextTeachingMove || args.action.payload?.nextStep || null,
        },
      ],
    },
  };
}
