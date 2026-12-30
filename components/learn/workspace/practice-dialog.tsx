import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  ProblemAgentAskMenu,
  type ProblemChatHandoff,
} from '@/components/problem-bank/problem-agent-coach';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
  SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS,
} from '@/components/ui/syntara-dialog-style';
import { cn } from '@/lib/utils';
import { CourseProblemBankView } from './deferred-panels';
import type { Practice } from './use-practice';

type PracticeDialogProps = {
  practice: Practice;
  handleProblemChatHandoff: (handoff: ProblemChatHandoff) => void;
};

export function PracticeDialog({ practice, handleProblemChatHandoff }: PracticeDialogProps) {
  const {
    activePracticeSession,
    activePracticePlan,
    handlePracticePopupOpenChange,
    practicePopupCurrentQuestionLabel,
    practicePopupCompletedCount,
    practicePopupTotalCount,
    practicePopupStatusParts,
    practiceHeaderState,
    setPracticeAgentAskRequest,
    practicePopupProgressPercent,
    activePracticeProblemIds,
    activePracticeAnswers,
    handlePracticeHeaderStateChange,
    handlePracticeProblemChange,
    handlePracticeAnswerDraftChange,
    handlePracticeAttemptResolved,
    practiceAgentAskRequest,
  } = practice;
  return (
    <Dialog
      open={Boolean(activePracticeSession && activePracticePlan)}
      onOpenChange={handlePracticePopupOpenChange}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName={SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS}
        className={cn(
          SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
          'h-[min(860px,92dvh)] max-w-[1320px] bg-[#f5f5f5] dark:bg-slate-950',
        )}
      >
        <DialogHeader className="relative shrink-0 border-b border-border/80 bg-background/95 px-4 py-3 text-left backdrop-blur">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              title="关闭"
              aria-label="关闭做题弹窗"
              className="h-9 w-9 shrink-0 rounded-full border border-slate-200 bg-white p-0 text-slate-500 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={() => handlePracticePopupOpenChange(false)}
            >
              <X className="size-3.5" />
              <span className="sr-only">关闭</span>
            </Button>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <DialogTitle className="min-w-0 truncate text-[15px] font-semibold leading-5">
                {activePracticePlan?.title ?? '题库练习'}
              </DialogTitle>
              {practicePopupCurrentQuestionLabel ? (
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  {practicePopupCurrentQuestionLabel}
                </span>
              ) : null}
              <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
                已完成 {practicePopupCompletedCount}/{practicePopupTotalCount || 0}
              </span>
              {practicePopupStatusParts.length > 0 ? (
                <span className="hidden shrink-0 items-center gap-1 md:inline-flex">
                  {practicePopupStatusParts.map((item) => (
                    <span
                      key={item.label}
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[11px] font-medium ring-1',
                        item.className,
                      )}
                    >
                      {item.label}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="hidden shrink-0 text-xs text-muted-foreground md:inline">
                  还没提交答案
                </span>
              )}
              <DialogDescription className="sr-only">
                已完成 {practicePopupCompletedCount}/{practicePopupTotalCount || 0}
              </DialogDescription>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <ProblemAgentAskMenu
                locale="zh-CN"
                disabled={!practiceHeaderState?.problemContent}
                onAsk={(move) =>
                  setPracticeAgentAskRequest((previous) => ({ id: (previous?.id ?? 0) + 1, move }))
                }
              />
              <div className="flex items-center gap-1 rounded-full border border-border bg-background p-1 shadow-sm">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 rounded-full px-2.5 text-xs"
                  disabled={!practiceHeaderState || practiceHeaderState.previousDisabled}
                  title={practiceHeaderState?.previousTitle ?? '没有上一题'}
                  onClick={() => practiceHeaderState?.onPrevious?.()}
                >
                  <ChevronLeft className="size-3.5" />
                  {practiceHeaderState?.previousLabel ?? '上一题'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 rounded-full px-2.5 text-xs"
                  disabled={!practiceHeaderState || practiceHeaderState.nextDisabled}
                  title={practiceHeaderState?.nextTitle ?? '没有下一题'}
                  onClick={() => practiceHeaderState?.onNext?.()}
                >
                  {practiceHeaderState?.nextLabel ?? '下一题'}
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-sky-500 transition-[width] duration-300"
              style={{ width: `${practicePopupProgressPercent}%` }}
            />
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden">
          {activePracticeSession && activePracticePlan ? (
            <CourseProblemBankView
              key={activePracticeSession.id}
              courseId={activePracticeSession.courseId}
              initialProblemId={
                activePracticeSession.currentProblemId || activePracticeProblemIds[0]
              }
              mode="practice"
              practiceBackLabel="关闭"
              practiceHeaderPlacement="external"
              practiceProblemIds={activePracticeProblemIds}
              initialPracticeAnswers={activePracticeAnswers}
              onPracticeBack={() => handlePracticePopupOpenChange(false)}
              onPracticeHeaderStateChange={handlePracticeHeaderStateChange}
              onPracticeProblemChange={handlePracticeProblemChange}
              onPracticeAnswerDraftChange={handlePracticeAnswerDraftChange}
              onPracticeAttemptResolved={handlePracticeAttemptResolved}
              agentAskRequest={practiceAgentAskRequest}
              onAskAgent={handleProblemChatHandoff}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
