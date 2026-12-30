import { BookOpenCheck, ChevronRight, Play, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { LearnProgressProposal as ProgressProposal } from '@/features/learn-core/client-progress';
import type { PracticePlan } from '@/lib/learning/course-learner-state';
import type { PracticeSessionSummary } from '@/lib/learning/practice-session';
import { cn } from '@/lib/utils';
import type { StageListItem } from '@/lib/utils/stage-storage';
import {
  LEARN_CONFIRMATION_PRIMARY_CLASS,
  LEARN_CONFIRMATION_SECONDARY_CLASS,
  LEARN_CONFIRMATION_SURFACE_CLASS,
  LearnConfirmationCard,
} from '../learn-confirmation-card';
import type { ResourceLoadState } from './course-resources';
import {
  orderedCourseNotebooks,
  PROGRESS_SELECTION_COMPLETED_ALL,
  PROGRESS_SELECTION_NOT_STARTED,
} from './learning-progress';
import {
  isProblemSelectionPlan,
  practicePlanDisplayRationale,
  practiceSessionPlanMeta,
} from './practice-plans';
import { learnAssistantActionCardWidthClassName } from './workspace-styles';

export function PlanActionCard({
  plan,
  sessionSummary,
  problemsState,
  disabled = false,
  onStart,
}: {
  plan: PracticePlan;
  sessionSummary?: PracticeSessionSummary | null;
  problemsState: ResourceLoadState;
  disabled?: boolean;
  onStart: (plan: PracticePlan, problemId?: string) => void;
}) {
  const isQuizPlan = plan.mode === 'quiz';
  const planIconClassName = isQuizPlan
    ? 'bg-sky-50 text-sky-700'
    : 'bg-emerald-50 text-emerald-700';
  const planChipClassName = isQuizPlan
    ? 'border-sky-100 bg-sky-50 text-sky-700'
    : 'border-emerald-100 bg-emerald-50 text-emerald-700';
  const planMetricPillClassName =
    'inline-flex items-center justify-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500';
  const isSelectionPlan = isProblemSelectionPlan(plan);
  const rationale = practicePlanDisplayRationale(plan).slice(0, 4);
  const gaps = plan.evidence?.gaps?.slice(0, 2) || [];
  const evidenceItems = plan.evidence?.items?.slice(0, 4) || [];
  const questionLinks = plan.problemIds.map((problemId, index) => {
    const question = plan.questions?.find((item) => item.problemId === problemId);
    const evidence = plan.evidence?.items.find(
      (item) => item.sourceId === problemId || item.id === `problem:${problemId}`,
    );
    return {
      problemId,
      title: question?.title || evidence?.title || `题目 ${index + 1}`,
      reason: question?.reason || evidence?.reason,
      href:
        question?.href ||
        `/course/${encodeURIComponent(plan.courseId)}/problem-bank/${encodeURIComponent(problemId)}`,
    };
  });
  const hasQuestions = questionLinks.length > 0;
  const missingQuestionsLabel =
    problemsState.status === 'loading' || problemsState.status === 'idle'
      ? '题库仍在加载'
      : problemsState.status === 'error'
        ? '题库状态不可用'
        : problemsState.status === 'empty'
          ? '题库已确认暂无可用题'
          : '这份计划未保存题目';
  const actionLabel = hasQuestions
    ? sessionSummary?.actionLabel || '开始做题'
    : missingQuestionsLabel;
  const planMeta = practiceSessionPlanMeta(plan, sessionSummary);

  return (
    <div
      className={cn(
        learnAssistantActionCardWidthClassName,
        LEARN_CONFIRMATION_SURFACE_CLASS,
        'mt-3',
      )}
    >
      <div className="px-3.5 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-[9px]',
                planIconClassName,
              )}
            >
              <BookOpenCheck className="size-[15px]" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1.5">
                <p className="min-w-0 truncate text-xs font-bold text-slate-900">{plan.title}</p>
                {plan.targetConcepts.length ? (
                  <div className="flex shrink-0 flex-wrap gap-1">
                    {plan.targetConcepts.slice(0, 5).map((concept) => (
                      <span
                        key={concept}
                        className={cn(
                          'rounded-full border px-2 py-1 text-[10px] font-semibold',
                          planChipClassName,
                        )}
                      >
                        {concept}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="mt-[3px] flex min-w-0 flex-wrap items-center gap-1.5">
                <p className="text-xs text-slate-500">
                  {isSelectionPlan ? '题库选题' : plan.mode === 'quiz' ? '课程测验' : '刷题计划'} ·{' '}
                  {planMeta}
                </p>
                <div className="flex flex-wrap gap-1">
                  <span className={planMetricPillClassName}>
                    <strong className="text-foreground">{plan.difficultyMix.easy}</strong>
                    <span className="text-muted-foreground">基础</span>
                  </span>
                  <span className={planMetricPillClassName}>
                    <strong className="text-foreground">{plan.difficultyMix.medium}</strong>
                    <span className="text-muted-foreground">中等</span>
                  </span>
                  <span className={planMetricPillClassName}>
                    <strong className="text-foreground">{plan.difficultyMix.hard}</strong>
                    <span className="text-muted-foreground">挑战</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => onStart(plan)}
            disabled={disabled || !hasQuestions}
            className={LEARN_CONFIRMATION_PRIMARY_CLASS}
          >
            <Play className="size-3" />
            {actionLabel}
          </Button>
        </div>

        {questionLinks.length ? (
          <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
            <p className="text-xs font-bold text-slate-900">题库选题 · 点击题目直接作答</p>
            {questionLinks.map((question, index) => (
              <button
                key={question.problemId}
                type="button"
                disabled={disabled}
                onClick={() => onStart(plan, question.problemId)}
                className={cn(
                  'group flex w-full items-center gap-2 rounded-[12px] border border-slate-100 bg-slate-50/80 px-2.5 py-2 text-left text-xs transition-colors hover:border-emerald-200 hover:bg-emerald-50/50',
                  disabled && 'pointer-events-none opacity-60',
                )}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-slate-800">{question.title}</span>
                  {question.reason ? (
                    <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                      {question.reason}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[10px] font-bold text-emerald-700">做这道题</span>
                <ChevronRight className="size-3 shrink-0 text-emerald-700 transition-transform group-hover:translate-x-0.5" />
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-3 border-t border-white/70 pt-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
            {problemsState.status === 'loading' || problemsState.status === 'idle'
              ? '题库仍在加载，完成前不会判断当前课程没有可用题。'
              : problemsState.status === 'error'
                ? `题库状态暂不可确认：${problemsState.error || '加载失败'}。本计划不会显示未经确认的题目入口。`
                : problemsState.status === 'empty'
                  ? '当前题库已完成加载，确认暂无可打开的题目。'
                  : '这份历史计划没有保存可打开的题目；这不代表当前课程题库为空。'}
          </p>
        )}
        {rationale.length ? (
          <div className="mt-3 border-t border-white/70 pt-3 text-xs leading-5 text-slate-600 dark:border-white/10 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {isSelectionPlan ? '为什么这么选' : '计划依据'}
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              {rationale.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {isSelectionPlan && evidenceItems.length ? (
              <div className="mt-2 space-y-1.5">
                {evidenceItems.map((item, index) => (
                  <div
                    key={item.id || `${item.title}-${index}`}
                    className="rounded-[12px] border border-white/70 bg-white/56 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <p className="font-medium text-slate-800 dark:text-slate-100">
                      {index + 1}. {item.title || '题库题目'}
                    </p>
                    {item.reason ? (
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.reason}
                      </p>
                    ) : null}
                    {item.excerpt ? (
                      <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                        {item.excerpt}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : evidenceItems.length ? (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                参考来源：
                {evidenceItems
                  .map((item) => item.title)
                  .filter(Boolean)
                  .join('、')}
              </p>
            ) : null}
            {gaps.length ? (
              <p className="mt-2 text-[11px] text-[#DB544E] dark:text-[#FF9A9A]">
                证据缺口：{gaps.join('；')}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ProgressConfirmationCard({
  proposal,
  notebooks,
  disabled = false,
  onSelectionChange,
  onConfirm,
  onDismiss,
}: {
  proposal: ProgressProposal;
  notebooks: StageListItem[];
  disabled?: boolean;
  onSelectionChange: (selection: string) => void;
  onConfirm: () => void;
  onDismiss?: () => void;
}) {
  const orderedNotebooks = orderedCourseNotebooks(notebooks);
  return (
    <LearnConfirmationCard
      className="mt-3"
      title={
        proposal.confirmed
          ? proposal.writeMode === 'planning_scope'
            ? '计划范围已确认'
            : '学习进度已更新'
          : (proposal.title ?? '确认学习进度')
      }
      description={proposal.reason}
      icon={<Target className="size-4" />}
      badge={proposal.confirmed ? '已确认' : '待确认'}
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={proposal.selection}
          onChange={(event) => onSelectionChange(event.target.value)}
          disabled={disabled || proposal.confirmed}
          className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:ring-2 focus:ring-sky-400/30 disabled:opacity-70 dark:border-white/15 dark:bg-slate-950"
          aria-label="确认学习进度"
        >
          <option value="">选择学习进度</option>
          <option value={PROGRESS_SELECTION_NOT_STARTED}>还没开始</option>
          {orderedNotebooks.map((notebook) => (
            <option key={notebook.id} value={notebook.id}>
              正在学习：{notebook.name}
            </option>
          ))}
          {notebooks.length > 0 ? (
            <option value={PROGRESS_SELECTION_COMPLETED_ALL}>已经学完整门课</option>
          ) : null}
        </select>
        {onDismiss && !proposal.confirmed ? (
          <Button
            variant="outline"
            onClick={onDismiss}
            disabled={disabled}
            className={LEARN_CONFIRMATION_SECONDARY_CLASS}
          >
            稍后再说
          </Button>
        ) : null}
        <Button
          onClick={onConfirm}
          disabled={disabled || !proposal.selection || proposal.confirmed}
          className={LEARN_CONFIRMATION_PRIMARY_CLASS}
        >
          {proposal.confirmed ? '已确认' : (proposal.confirmLabel ?? '确认更新')}
        </Button>
      </div>
    </LearnConfirmationCard>
  );
}
