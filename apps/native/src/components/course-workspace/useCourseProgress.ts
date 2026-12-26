import { useActiveCourseId } from './useActiveCourseId';
import { groupNotebookTranslations, legacyProgressCount } from '../../lib/notebook-translations';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pushLearningProgress } from '../../data/progress-sync';
import { getLocalRepository, type SaveCourseLearningStateInput } from '../../data/repository';
import type { LocalCourseLearningState, LocalNotebook } from '../../domain/models';
import { errorMessage } from '../../lib/error-message';

const COURSE_PROGRESS_STORAGE_PREFIX = 'syntara.native.course-progress.';

export function useCourseProgress(
  courseId: string,
  notebooks: LocalNotebook[],
  courseDataRevision: number,
  setError: (message: string | null) => void,
) {
  const activeCourseIdRef = useActiveCourseId(courseId);
  const [courseLearningState, setCourseLearningState] = useState<LocalCourseLearningState | null>(
    null,
  );
  const courseProgressSaveRequestRef = useRef(0);
  const courseProgressSaveRunningRef = useRef(false);
  const pendingCourseProgressSaveRef = useRef<
    | (SaveCourseLearningStateInput & {
        requestId: number;
        notebookCount: number;
      })
    | null
  >(null);
  useEffect(() => {
    let cancelled = false;

    const notebookCount = notebooks.length;
    const legacyStorageKey = `${COURSE_PROGRESS_STORAGE_PREFIX}${courseId}`;

    void getLocalRepository()
      .then(async (repository) => {
        const stored = await repository.getCourseLearningState(courseId);
        if (stored) return stored;

        const legacyValue = window.localStorage.getItem(legacyStorageKey);
        if (legacyValue === null || notebookCount <= 0) return null;
        const completedNotebookCount = legacyProgressCount(legacyValue, notebookCount);
        const currentNotebookId =
          [...notebooks].sort(
            (left, right) =>
              left.name.localeCompare(right.name, 'zh-CN') || left.updatedAt - right.updatedAt,
          )[completedNotebookCount - 1]?.id ?? null;
        const migrated = await repository.saveCourseLearningState({
          courseId,
          completedNotebookCount,
          currentNotebookId,
        });
        window.localStorage.removeItem(legacyStorageKey);
        return migrated;
      })
      .then((state) => {
        if (!cancelled && activeCourseIdRef.current === courseId) {
          setCourseLearningState(state);
        }
      })
      .catch((cause) => {
        if (!cancelled && activeCourseIdRef.current === courseId) {
          setError(errorMessage(cause));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCourseIdRef, courseDataRevision, courseId, notebooks, setError]);

  const saveCourseProgress = useCallback(
    (completedNotebookCount: number, currentNotebookId: string | null) => {
      const isCurrent = (save: { courseId: string; requestId: number }) =>
        activeCourseIdRef.current === save.courseId &&
        save.requestId === courseProgressSaveRequestRef.current;
      const requestId = ++courseProgressSaveRequestRef.current;
      const optimistic: LocalCourseLearningState = {
        courseId,
        completedNotebookCount,
        currentNotebookId,
        updatedAt: Date.now(),
      };
      setCourseLearningState(optimistic);
      setError(null);
      pendingCourseProgressSaveRef.current = {
        courseId,
        completedNotebookCount,
        currentNotebookId,
        updatedAt: optimistic.updatedAt,
        requestId,
        notebookCount: groupNotebookTranslations(notebooks).length,
      };
      if (courseProgressSaveRunningRef.current) return;

      courseProgressSaveRunningRef.current = true;
      void (async () => {
        try {
          const repository = await getLocalRepository();
          let pending = pendingCourseProgressSaveRef.current;
          while (pending) {
            pendingCourseProgressSaveRef.current = null;
            try {
              const saved = await repository.saveCourseLearningState(pending);
              const pushed = pending;
              // 网页课程：同时写回账号，网页右侧的学习进度跟着变。
              void pushLearningProgress(
                repository,
                pushed.courseId,
                pushed.completedNotebookCount,
                pushed.currentNotebookId ?? null,
                saved.updatedAt,
              ).catch((cause) => {
                console.warn('[course-sync] progress push failed', cause);
                if (isCurrent(pushed)) {
                  setError('学习进度已保存在本机，联网后会自动同步到账号。');
                }
              });
              if (isCurrent(pending)) {
                setCourseLearningState(saved);
              }
            } catch (cause) {
              if (isCurrent(pending)) {
                setError(errorMessage(cause));
                const stored = await repository
                  .getCourseLearningState(pending.courseId)
                  .catch(() => null);
                if (isCurrent(pending)) {
                  setCourseLearningState(stored);
                }
              }
            }
            pending = pendingCourseProgressSaveRef.current;
          }
        } catch (cause) {
          const pending = pendingCourseProgressSaveRef.current;
          pendingCourseProgressSaveRef.current = null;
          if (pending && isCurrent(pending)) {
            setError(errorMessage(cause));
          }
        } finally {
          courseProgressSaveRunningRef.current = false;
        }
      })();
    },
    [activeCourseIdRef, courseId, notebooks, setError],
  );

  return { courseLearningState, saveCourseProgress };
}
