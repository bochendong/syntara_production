import { useEffect, useMemo, useRef } from 'react';
import { useMemoryJobActivities } from '@/features/background-jobs/client/use-memory-job-activities';
import { MEMORY_JOB_ACTIVITY_PREFIX } from '@/features/background-jobs/domain/memory-activity';
import { isActiveMemoryActivityStatus, useMemoryActivityStore } from '@/lib/store/memory-activity';
import { useTaskHistoryStore, type TaskHistoryRecord } from '@/lib/store/task-history';
import {
  dismissPlatformMemoryStatusMockActivities,
  isPlatformMemoryStatusMockRecord,
  replayPlatformMemoryStatusMock,
  shouldCountPlatformMemoryActivity,
  shouldShowPlatformMemoryRecord,
  showRunningPlatformMemoryStatusMock,
  taskHistoryBelongsToCourse,
  type PlatformMemoryStatusMockMode,
} from './memory-activity';

type MemoryActivityOptions = {
  authHydrated: boolean;
  isLoggedIn: boolean;
  userId: string;
  activeCourseId: string | null;
  isStudentCourseChat: boolean;
  uiPreviewMode: boolean;
  memoryActivityDialogOpen: boolean;
  platformMemoryStatusMockMode: PlatformMemoryStatusMockMode;
};

export function useMemoryActivity({
  authHydrated,
  isLoggedIn,
  userId,
  activeCourseId,
  isStudentCourseChat,
  uiPreviewMode,
  memoryActivityDialogOpen,
  platformMemoryStatusMockMode,
}: MemoryActivityOptions) {
  const platformMemoryStatusMockTimersRef = useRef<number[]>([]);
  const appliedPlatformMemoryStatusMockModeRef = useRef<PlatformMemoryStatusMockMode>('off');
  const localMemoryActivities = useMemoryActivityStore((state) => state.activities);
  const localMemoryHistoryRecords = useTaskHistoryStore((state) => state.records);

  const backgroundMemory = useMemoryJobActivities({
    ownerId: authHydrated && isLoggedIn ? userId : null,
    courseId: activeCourseId,
    enabled: isStudentCourseChat && !uiPreviewMode,
    dialogOpen: memoryActivityDialogOpen,
  });

  const memoryActivities = useMemo(
    () => [...localMemoryActivities, ...backgroundMemory.activities],
    [localMemoryActivities, backgroundMemory.activities],
  );

  const memoryHistoryRecords = useMemo(
    () => [...localMemoryHistoryRecords, ...backgroundMemory.history],
    [localMemoryHistoryRecords, backgroundMemory.history],
  );

  useEffect(() => {
    const clearPlatformMemoryStatusMockTimers = () => {
      for (const timerId of platformMemoryStatusMockTimersRef.current) {
        window.clearTimeout(timerId);
      }
      platformMemoryStatusMockTimersRef.current = [];
    };

    clearPlatformMemoryStatusMockTimers();

    if (platformMemoryStatusMockMode === 'off') {
      if (appliedPlatformMemoryStatusMockModeRef.current !== 'off') {
        dismissPlatformMemoryStatusMockActivities();
      }
      appliedPlatformMemoryStatusMockModeRef.current = 'off';
      return undefined;
    }

    dismissPlatformMemoryStatusMockActivities();
    appliedPlatformMemoryStatusMockModeRef.current = platformMemoryStatusMockMode;
    if (platformMemoryStatusMockMode === 'flow') {
      platformMemoryStatusMockTimersRef.current = replayPlatformMemoryStatusMock();
    } else {
      showRunningPlatformMemoryStatusMock();
    }

    return () => {
      clearPlatformMemoryStatusMockTimers();
      dismissPlatformMemoryStatusMockActivities();
      appliedPlatformMemoryStatusMockModeRef.current = 'off';
    };
  }, [platformMemoryStatusMockMode]);

  const activeMemoryActivities = useMemo(
    () =>
      memoryActivities.filter(
        (activity) =>
          (!activity.courseId || activity.courseId === activeCourseId) &&
          shouldCountPlatformMemoryActivity(activity) &&
          isActiveMemoryActivityStatus(activity.status),
      ),
    [activeCourseId, memoryActivities],
  );

  const completedMemoryActivities = useMemo(
    () =>
      memoryActivities.filter(
        (activity) =>
          (!activity.courseId || activity.courseId === activeCourseId) &&
          shouldCountPlatformMemoryActivity(activity) &&
          activity.status === 'completed',
      ),
    [activeCourseId, memoryActivities],
  );

  const failedMemoryActivities = useMemo(
    () =>
      memoryActivities.filter(
        (activity) =>
          (!activity.courseId || activity.courseId === activeCourseId) &&
          shouldCountPlatformMemoryActivity(activity) &&
          activity.status === 'failed',
      ),
    [activeCourseId, memoryActivities],
  );

  const platformMemoryState = backgroundMemory.unavailable
    ? 'unavailable'
    : activeMemoryActivities.length
      ? 'writing'
      : failedMemoryActivities.length
        ? 'failed'
        : completedMemoryActivities.length
          ? 'completed'
          : 'idle';

  const platformMemoryBadgeCount = backgroundMemory.unavailable
    ? 1
    : activeMemoryActivities.length ||
      failedMemoryActivities.length ||
      completedMemoryActivities.length;

  const platformMemoryHistory = useMemo(
    () =>
      memoryHistoryRecords
        .filter(
          (record) =>
            taskHistoryBelongsToCourse(record, activeCourseId) &&
            shouldShowPlatformMemoryRecord(record) &&
            (platformMemoryStatusMockMode !== 'off' || !isPlatformMemoryStatusMockRecord(record)),
        )
        .sort((a, b) => {
          const active = (record: TaskHistoryRecord) =>
            record.status === 'running' || record.status === 'queued';
          return Number(active(b)) - Number(active(a)) || b.updatedAt - a.updatedAt;
        })
        .slice(0, 15),
    [activeCourseId, memoryHistoryRecords, platformMemoryStatusMockMode],
  );

  const platformMemoryButtonLabel =
    platformMemoryState === 'unavailable'
      ? '记忆动态暂时无法同步'
      : platformMemoryState === 'writing'
        ? `平台记忆正在整理，${platformMemoryBadgeCount} 项`
        : platformMemoryState === 'failed'
          ? `${platformMemoryBadgeCount} 项记忆整理未完成`
          : platformMemoryState === 'completed'
            ? `平台记忆刚完成了 ${platformMemoryBadgeCount} 项更新`
            : '平台记忆动态';

  const platformMemoryTooltip =
    platformMemoryState === 'unavailable'
      ? '记忆动态暂时无法同步，稍后自动重连'
      : platformMemoryState === 'writing'
        ? activeMemoryActivities.find((a) => a.id.startsWith(MEMORY_JOB_ACTIVITY_PREFIX))?.title ||
          '平台正在理解新的学习信息'
        : platformMemoryState === 'failed'
          ? '记忆整理未完成，点击查看详情'
          : platformMemoryState === 'completed'
            ? '平台记忆刚刚有更新'
            : '查看平台记忆写入历史';
  return {
    activeMemoryActivities,
    completedMemoryActivities,
    failedMemoryActivities,
    backgroundMemory,
    platformMemoryHistory,
    platformMemoryState,
    platformMemoryButtonLabel,
    platformMemoryBadgeCount,
    platformMemoryTooltip,
  };
}

export type MemoryActivity = ReturnType<typeof useMemoryActivity>;
