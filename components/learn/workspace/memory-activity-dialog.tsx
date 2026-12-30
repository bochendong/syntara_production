import type { SetStateAction, Dispatch } from 'react';
import { LearnWorkspaceDialog } from '@/components/learn/learn-workspace-dialog';
import {
  MEMORY_JOB_ACTIVITY_PREFIX,
  memoryJobStatusLabel,
  type MemoryJobActivity,
} from '@/features/background-jobs/domain/memory-activity';
import { cn } from '@/lib/utils';
import {
  formatMemoryActivityTime,
  memoryActivityStatusLabel,
  memoryActivityStudentDescription,
  memoryActivityStudentTitle,
  PLATFORM_MEMORY_SPHERES,
  platformMemoryChipLabel,
  platformMemoryVisualTone,
} from './memory-activity';
import type { MemoryActivity } from './use-memory-activity';

type MemoryActivityDialogProps = {
  memoryActivityDialogOpen: boolean;
  setMemoryActivityDialogOpen: Dispatch<SetStateAction<boolean>>;
  memory: Pick<
    MemoryActivity,
    | 'activeMemoryActivities'
    | 'completedMemoryActivities'
    | 'failedMemoryActivities'
    | 'backgroundMemory'
    | 'platformMemoryHistory'
  >;
};

export function MemoryActivityDialog({
  memoryActivityDialogOpen,
  setMemoryActivityDialogOpen,
  memory,
}: MemoryActivityDialogProps) {
  const {
    activeMemoryActivities,
    completedMemoryActivities,
    failedMemoryActivities,
    backgroundMemory,
    platformMemoryHistory,
  } = memory;
  return (
    <LearnWorkspaceDialog
      open={memoryActivityDialogOpen}
      onOpenChange={setMemoryActivityDialogOpen}
      title="平台记忆动态"
      description="查看平台最近怎样更新对你的学习状态的理解。"
      contentClassName="learn-memory-dialog-shell border-0 bg-transparent shadow-none"
    >
      <div className="learn-memory-dialog-surface flex h-full min-h-0">
        <aside className="learn-memory-sidebar hidden w-[282px] shrink-0 px-6 py-6 lg:flex lg:flex-col">
          <p className="text-xs font-semibold tracking-normal text-slate-500">平台记忆</p>
          <h2 className="mt-3 text-[32px] font-semibold leading-10 tracking-normal text-slate-950">
            记忆动态
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-500">
            这里只显示与你本人相关的学习关注点、偏好、掌握情况和薄弱点，不显示课程资料同步。
          </p>
          <div className="mt-6 grid gap-2 text-sm">
            <div className="learn-memory-metric-row" data-tone="writing">
              <span className="font-semibold">处理中</span>
              <span className="tabular-nums">{activeMemoryActivities.length}</span>
            </div>
            <div className="learn-memory-metric-row" data-tone="completed">
              <span className="font-semibold">刚完成</span>
              <span className="tabular-nums">{completedMemoryActivities.length}</span>
            </div>
            {failedMemoryActivities.length > 0 ? (
              <div className="learn-memory-metric-row text-rose-700">
                <span className="font-semibold">未完成</span>
                <span className="tabular-nums">{failedMemoryActivities.length}</span>
              </div>
            ) : null}
          </div>

          <div className="learn-memory-sphere-stage mt-auto" aria-hidden="true">
            <div className="learn-memory-sphere-glow" />
            {PLATFORM_MEMORY_SPHERES.map((sphere) => (
              <span
                key={`${sphere.tone}-${sphere.className}`}
                className={cn('learn-memory-glass-sphere', sphere.className)}
                data-tone={sphere.tone}
              />
            ))}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="learn-memory-dialog-header flex shrink-0 items-start justify-between gap-4 px-7 py-6">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 lg:hidden">平台记忆</p>
              <h2 className="truncate text-2xl font-semibold tracking-normal text-slate-950 sm:text-3xl">
                最近动态
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                查看新增或更新的学习记忆，以及记住的对话要点。
              </p>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-7 pt-5">
            {backgroundMemory.unavailable ? (
              <p role="status" className="mb-4 text-sm text-amber-700">
                记忆动态暂时无法同步，以下为上次读取的状态。稍后会自动重连。
              </p>
            ) : null}
            {platformMemoryHistory.length ? (
              <div className="learn-memory-list-surface">
                {platformMemoryHistory.map((record) => {
                  const isBackground = record.sourceId.startsWith(MEMORY_JOB_ACTIVITY_PREFIX);
                  const statusLabel = isBackground
                    ? memoryJobStatusLabel(record.status as MemoryJobActivity['status'])
                    : memoryActivityStatusLabel(record.status);
                  const isRunning =
                    record.status === 'running' ||
                    record.status === 'queued' ||
                    record.status === 'needs_attention';
                  const isCompleted = record.status === 'completed';
                  const tone = platformMemoryVisualTone(record);
                  return (
                    <div
                      key={record.id}
                      className="learn-memory-history-row grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
                    >
                      <div className="grid min-w-0 grid-cols-[22px_minmax(0,1fr)] gap-3">
                        <span
                          className="learn-memory-glass-bead mt-1"
                          data-tone={tone}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold',
                                isRunning
                                  ? 'bg-amber-100/75 text-amber-800 ring-1 ring-amber-200/70'
                                  : isCompleted
                                    ? 'bg-sky-100/75 text-sky-800 ring-1 ring-sky-200/70'
                                    : record.status === 'failed'
                                      ? 'bg-rose-100/75 text-rose-800 ring-1 ring-rose-200/70'
                                      : 'bg-slate-100/80 text-slate-600 ring-1 ring-slate-200/70',
                              )}
                            >
                              {statusLabel}
                            </span>
                            {record.chips.slice(0, 3).map((chip) => (
                              <span
                                key={`${record.id}-${chip}`}
                                className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200/70"
                              >
                                {platformMemoryChipLabel(chip)}
                              </span>
                            ))}
                          </div>
                          <p className="mt-2 text-sm font-semibold leading-5 text-slate-950">
                            {isBackground
                              ? record.title
                              : memoryActivityStudentTitle(record.title, record.description)}
                          </p>
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600 dark:text-slate-300">
                            {isBackground
                              ? record.description
                              : memoryActivityStudentDescription(record)}
                          </p>
                        </div>
                      </div>
                      <time className="text-xs font-medium tabular-nums text-slate-400 sm:pt-1">
                        {formatMemoryActivityTime(record.updatedAt)}
                      </time>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="learn-memory-empty-state grid h-full min-h-72 place-items-center text-center">
                <div className="max-w-sm px-6">
                  <div className="learn-memory-empty-orbs mx-auto" aria-hidden="true">
                    <span data-tone="progress" />
                    <span data-tone="mastery" />
                    <span data-tone="weakness" />
                  </div>
                  <p className="mt-4 text-sm font-semibold text-slate-950">还没有记忆动态</p>
                  <p className="mt-1 text-sm leading-6 text-slate-500">
                    当你围绕课程知识点提问，或平台写入你的偏好、掌握情况和薄弱点后，会在这里告诉你。
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </LearnWorkspaceDialog>
  );
}
