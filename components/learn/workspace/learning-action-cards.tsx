import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { LearningAction } from '@/lib/types/chat';
import {
  LEARN_CONFIRMATION_PRIMARY_CLASS,
  LEARN_CONFIRMATION_SECONDARY_CLASS,
  LearnConfirmationCard,
} from '../learn-confirmation-card';
import { actionPayload, learnActionTitle, payloadString } from './memory-actions';

function learnActionButtonLabel(action: LearningAction): string {
  if (action.status === 'completed') return '已完成';
  if (action.status === 'confirmed') return '已确认';
  if (action.status === 'cancelled') return '已取消';
  if (action.status === 'failed') return '重试';
  switch (action.kind) {
    case 'calendar.search':
    case 'calendar.start_recent':
    case 'memory.search':
    case 'web.search':
      return '查看';
    case 'calendar.propose_add':
      return '确认添加';
    case 'calendar.propose_update':
      return '确认修改';
    case 'calendar.propose_delete':
      return '确认删除';
    case 'review_mode.request_choice':
      return '选择';
    case 'classroom.propose_temporary_explanation':
      return '生成课堂';
    case 'memory.propose_write':
      return '确认写入';
    default:
      return '确认';
  }
}

export const CONFIRMABLE_COURSE_CHAT_ACTIONS = new Set<LearningAction['kind']>([
  'calendar.propose_add',
  'calendar.propose_update',
  'calendar.propose_delete',
  'classroom.propose_temporary_explanation',
]);

function reviewModeChoiceOptions(action: LearningAction) {
  const rawOptions = Array.isArray(action.payload?.options) ? action.payload.options : [];
  const options = rawOptions
    .map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const value = payloadString(record.value);
      const label = payloadString(record.label);
      const followupText = payloadString(record.followupText);
      if (!value || !label || !followupText) return null;
      return { value, label, followupText };
    })
    .filter((item): item is { value: string; label: string; followupText: string } =>
      Boolean(item),
    );
  if (options.length) return options;
  const targetText = payloadString(action.payload?.targetText) || action.summary || action.label;
  return [
    { value: 'explain', label: '听讲解', followupText: `我想听讲解：${targetText}` },
    { value: 'practice', label: '练题目', followupText: `我想练题目：${targetText}` },
    { value: 'both', label: '讲解 + 练题', followupText: `我想讲解和练题都有：${targetText}` },
  ];
}

function memoryActionDetailRows(action: LearningAction): Array<{ label: string; value: string }> {
  if (action.kind !== 'memory.propose_write') return [];
  const payload = actionPayload(action);
  const evidenceValues = [
    ...(action.evidence || []).map((item) => item.reason || item.title || ''),
    ...(Array.isArray(payload.evidence) ? payload.evidence : []),
  ]
    .map((value) => payloadString(value))
    .filter(Boolean)
    .slice(0, 2);
  return [
    {
      label: '知识点',
      value: payloadString(payload.knowledgePoint) || payloadString(payload.concept),
    },
    {
      label: '已掌握',
      value: payloadString(payload.masteredSignal),
    },
    { label: '证据', value: [...new Set(evidenceValues)].join('；') },
    {
      label: '薄弱点',
      value: payloadString(payload.stuckPoint) || payloadString(payload.weakness),
    },
    {
      label: '原因',
      value: payloadString(payload.cause) || payloadString(payload.probableCause),
    },
    {
      label: '下一步',
      value: payloadString(payload.nextTeachingMove) || payloadString(payload.nextStep),
    },
    {
      label: '补充',
      value: action.summary || '',
    },
  ].filter((row) => row.value);
}

export function LearnLearningActionCards({
  actions,
  disabled = false,
  onConfirm,
  onCancel,
  onReviewModeChoice,
}: {
  actions?: LearningAction[];
  disabled?: boolean;
  onConfirm: (action: LearningAction) => void;
  onCancel: (action: LearningAction) => void;
  onReviewModeChoice?: (
    action: LearningAction,
    choice: { value: string; label: string; followupText: string },
  ) => void;
}) {
  if (!actions?.length) return null;
  return (
    <div className="mt-3 space-y-3" aria-label="Agent 建议的下一步">
      {actions.map((action) => {
        const completed = ['completed', 'confirmed', 'cancelled'].includes(
          action.status ?? 'proposed',
        );
        const requiresConfirmation = action.confirmation === 'required';
        const memoryDetails = memoryActionDetailRows(action);
        const isChoice = action.kind === 'review_mode.request_choice';
        return (
          <LearnConfirmationCard
            key={action.id}
            title={learnActionTitle(action)}
            description={memoryDetails.length ? undefined : action.summary || action.label}
            icon={<Sparkles className="size-4" />}
            badge={
              completed
                ? learnActionButtonLabel(action)
                : requiresConfirmation
                  ? '待确认'
                  : undefined
            }
            actions={
              <>
                {requiresConfirmation && !completed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    className={LEARN_CONFIRMATION_SECONDARY_CLASS}
                    onClick={() => onCancel(action)}
                  >
                    取消
                  </Button>
                ) : null}
                {isChoice ? (
                  reviewModeChoiceOptions(action).map((option) => (
                    <Button
                      key={option.value}
                      type="button"
                      size="sm"
                      disabled={disabled || completed}
                      className={
                        option.value === 'both'
                          ? LEARN_CONFIRMATION_PRIMARY_CLASS
                          : LEARN_CONFIRMATION_SECONDARY_CLASS
                      }
                      onClick={() => onReviewModeChoice?.(action, option)}
                    >
                      {option.label}
                    </Button>
                  ))
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled || completed}
                    className={LEARN_CONFIRMATION_PRIMARY_CLASS}
                    onClick={() => onConfirm(action)}
                  >
                    {learnActionButtonLabel(action)}
                  </Button>
                )}
              </>
            }
          >
            {memoryDetails.length ? (
              <dl className="space-y-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                {memoryDetails.map((row) => (
                  <div key={row.label} className="grid grid-cols-[3rem_1fr] gap-2">
                    <dt className="font-medium text-slate-400">{row.label}</dt>
                    <dd className="min-w-0 whitespace-pre-wrap break-words">{row.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </LearnConfirmationCard>
        );
      })}
    </div>
  );
}
