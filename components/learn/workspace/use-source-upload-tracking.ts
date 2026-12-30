import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { updateMemoryActivity } from '@/lib/store/memory-activity';
import type { CourseSourceUploadRecord } from '@/lib/utils/course-source-upload-api';
import type { CourseRecord } from '@/lib/utils/database';
import {
  COURSE_SOURCE_PROCESSING_HARD_TIMEOUT_MS,
  COURSE_SOURCE_PROCESSING_SLOW_MS,
  COURSE_SOURCE_STALLED_POLL_MS,
  COURSE_SOURCE_STATUS_POLL_MS,
  persistedSourceUploadTileState,
  sourceUploadStatusIsProcessing,
  type LearnSourceUploadItem,
} from './source-uploads';
import type { CourseRequests } from './use-course-requests';

type SourceUploadTrackingOptions = {
  activeCourse: CourseRecord | null;
  activeSourceUploadItems: LearnSourceUploadItem[];
  activeCourseSourceUploads: CourseSourceUploadRecord[];
  setSourceUploadItems: Dispatch<SetStateAction<LearnSourceUploadItem[]>>;
  requests: Pick<
    CourseRequests,
    'setResourceLoadAttempts' | 'markCourseContentMutation' | 'retryCourseResource'
  >;
};

export function useSourceUploadTracking({
  activeCourse,
  activeSourceUploadItems,
  activeCourseSourceUploads,
  setSourceUploadItems,
  requests,
}: SourceUploadTrackingOptions) {
  const { setResourceLoadAttempts, markCourseContentMutation, retryCourseResource } = requests;

  useEffect(() => {
    if (!activeCourse?.id || activeSourceUploadItems.length === 0) return;
    const matches = activeSourceUploadItems.flatMap((item) => {
      const upload = activeCourseSourceUploads.find((candidate) => {
        if (item.sourceHash) return candidate.sourceHash === item.sourceHash;
        if (candidate.title.trim() !== item.fileName.trim()) return false;
        const updatedAt = Date.parse(candidate.updatedAt);
        return Number.isFinite(updatedAt) && updatedAt >= item.createdAt - 60_000;
      });
      if (!upload) return [];
      const summary =
        upload.ingestStatus === 'processing'
          ? '服务端已接收文件，仍在处理；后续状态以原始讲义卡片为准。'
          : upload.ingestStatus === 'error'
            ? upload.errorReason || '服务端确认原始讲义入库失败。'
            : '服务端已确认原始讲义入库。';
      if (
        item.status === 'stored' &&
        item.sourceHash === upload.sourceHash &&
        item.summary === summary
      ) {
        return [];
      }
      return [{ item, upload, summary }];
    });
    if (matches.length === 0) return;

    const byItemId = new Map(matches.map((match) => [match.item.id, match] as const));
    setSourceUploadItems((current) =>
      current.map((item) => {
        const match = byItemId.get(item.id);
        if (!match) return item;
        return {
          ...item,
          status: 'stored',
          sourceHash: match.upload.sourceHash,
          summary: match.summary,
          error: undefined,
          updatedAt: Date.now(),
        };
      }),
    );
    if (matches.some(({ upload }) => upload.ingestStatus === 'ready')) {
      setResourceLoadAttempts((current) => ({
        notebooks: current.notebooks + 1,
        problems: current.problems + 1,
        sources: current.sources + 1,
      }));
      markCourseContentMutation(activeCourse.id);
    }
    for (const { item, upload, summary } of matches) {
      if (!item.activityId || upload.ingestStatus === 'processing') continue;
      updateMemoryActivity(item.activityId, {
        title: upload.ingestStatus === 'ready' ? '原始讲义已入库' : '原始讲义入库失败',
        description: summary,
        status: upload.ingestStatus === 'ready' ? 'completed' : 'failed',
        layer: 'knowledge_index',
        error: upload.ingestStatus === 'error' ? summary : undefined,
      });
    }
  }, [
    activeCourse?.id,
    activeCourseSourceUploads,
    activeSourceUploadItems,
    markCourseContentMutation,
    setResourceLoadAttempts,
    setSourceUploadItems,
  ]);

  useEffect(() => {
    if (!activeCourse?.id) return;
    const now = Date.now();
    const slowItemIds = new Set(
      activeSourceUploadItems
        .filter(
          (item) =>
            item.status === 'ingesting' && now - item.createdAt >= COURSE_SOURCE_PROCESSING_SLOW_MS,
        )
        .map((item) => item.id),
    );
    const timedOutItems = activeSourceUploadItems.filter(
      (item) =>
        (item.status === 'ingesting' || item.status === 'ingesting_slow') &&
        now - item.createdAt >= COURSE_SOURCE_PROCESSING_HARD_TIMEOUT_MS,
    );
    if (slowItemIds.size > 0 || timedOutItems.length > 0) {
      const timedOutIds = new Set(timedOutItems.map((item) => item.id));
      setSourceUploadItems((current) =>
        current.map((item) => {
          if (timedOutIds.has(item.id)) {
            return {
              ...item,
              status: 'failed',
              error: '原始讲义上传超过 15 分钟仍未得到服务端确认，可以重试上传。',
              updatedAt: now,
            };
          }
          if (slowItemIds.has(item.id)) {
            return {
              ...item,
              status: 'ingesting_slow',
              summary: '上传耗时较长，仍在服务端处理中，请勿重复提交。',
              updatedAt: now,
            };
          }
          return item;
        }),
      );
      for (const item of timedOutItems) {
        if (!item.activityId) continue;
        updateMemoryActivity(item.activityId, {
          title: '原始讲义入库超时',
          description: item.fileName,
          status: 'failed',
          layer: 'knowledge_index',
          error: '原始讲义上传超过 15 分钟仍未得到服务端确认。',
        });
      }
    }

    const hasFreshPendingSourceWork =
      activeSourceUploadItems.some(
        (item) =>
          sourceUploadStatusIsProcessing(item.status) &&
          now - item.createdAt < COURSE_SOURCE_PROCESSING_HARD_TIMEOUT_MS,
      ) ||
      activeCourseSourceUploads.some((upload) => {
        if (upload.courseId !== activeCourse.id) return false;
        return sourceUploadStatusIsProcessing(persistedSourceUploadTileState(upload).status);
      });
    const hasServerPendingSourceWork = activeCourseSourceUploads.some(
      (upload) =>
        upload.courseId === activeCourse.id &&
        (upload.ingestStatus === 'processing' ||
          upload.indexStatus === 'pending' ||
          upload.indexStatus === 'indexing'),
    );
    if (!hasFreshPendingSourceWork && !hasServerPendingSourceWork) return;

    const timer = window.setTimeout(
      () => {
        retryCourseResource('sources');
      },
      hasFreshPendingSourceWork ? COURSE_SOURCE_STATUS_POLL_MS : COURSE_SOURCE_STALLED_POLL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [
    activeCourse?.id,
    activeCourseSourceUploads,
    activeSourceUploadItems,
    retryCourseResource,
    setSourceUploadItems,
  ]);
}
