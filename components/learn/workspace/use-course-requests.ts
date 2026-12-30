import {
  useCallback,
  useRef,
  useState,
  type SetStateAction,
  type Dispatch,
  type RefObject,
} from 'react';
import type { CourseContentState } from '@/lib/utils/course-content-state-api';
import {
  cachedCourseResourceRevision,
  COURSE_CONTENT_REPAIR_RETRY_BASE_MS,
  COURSE_CONTENT_REPAIR_RETRY_MAX_FAILURES,
  COURSE_CONTENT_REPAIR_RETRY_MAX_MS,
  COURSE_CONTENT_STATE_HOT_WINDOW_MS,
  COURSE_RESOURCE_QUEUE_ABORT_COOLDOWN_MS,
  courseResourceQueueErrorNeedsCooldown,
  type CourseAssetCacheEntry,
  type CourseContentRepairRetry,
  type CourseResourceKind,
} from './course-resources';

type CourseRequestsOptions = {
  setProblemsHydrationWanted: Dispatch<SetStateAction<boolean>>;
  setNotebooksHydrationWanted: Dispatch<SetStateAction<boolean>>;
  activeCourseBootKeyRef: RefObject<string>;
  activeCourseIdRef: RefObject<string | null>;
  courseContentStateRef: RefObject<Map<string, CourseContentState>>;
  courseAssetCacheRef: RefObject<Map<string, CourseAssetCacheEntry>>;
  setCourseContentWatchAttempt: Dispatch<SetStateAction<number>>;
};

export function useCourseRequests({
  setProblemsHydrationWanted,
  setNotebooksHydrationWanted,
  activeCourseBootKeyRef,
  activeCourseIdRef,
  courseContentStateRef,
  courseAssetCacheRef,
  setCourseContentWatchAttempt,
}: CourseRequestsOptions) {
  // A connection-limited deployment cannot safely absorb one independent
  // queue per surface. Every database-backed course read shares this tail, so
  // the initial metadata, resource hydration, and deferred reconciliation
  // phases never occupy more than one server connection from this tab.
  const learnDatabaseQueueTailRef = useRef<Promise<void>>(Promise.resolve());
  const courseContentRepairRef = useRef(new Map<string, string>());
  const courseContentRepairRetryRef = useRef(new Map<string, CourseContentRepairRetry>());
  const courseContentMutationHotUntilRef = useRef(new Map<string, number>());
  const [resourceLoadAttempts, setResourceLoadAttempts] = useState<
    Record<CourseResourceKind, number>
  >({ notebooks: 0, problems: 0, sources: 0 });

  const retryCourseResource = useCallback(
    (kind: CourseResourceKind) => {
      if (kind === 'problems') setProblemsHydrationWanted(true);
      if (kind === 'notebooks') setNotebooksHydrationWanted(true);
      setResourceLoadAttempts((current) => ({
        ...current,
        [kind]: current[kind] + 1,
      }));
    },
    [setNotebooksHydrationWanted, setProblemsHydrationWanted],
  );

  const enqueueInitialLearnBootRequest = useCallback(
    async <T>(args: { key: string; request: () => Promise<T> }): Promise<T> => {
      const previous = learnDatabaseQueueTailRef.current.catch(() => undefined);
      let releaseQueue: () => void = () => undefined;
      const currentGate = new Promise<void>((resolve) => {
        releaseQueue = resolve;
      });
      learnDatabaseQueueTailRef.current = previous.then(() => currentGate);

      await previous;
      if (activeCourseBootKeyRef.current !== args.key) {
        releaseQueue();
        throw new DOMException('学习会话已切换', 'AbortError');
      }

      try {
        return await args.request();
      } catch (requestError) {
        if (courseResourceQueueErrorNeedsCooldown(requestError)) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, COURSE_RESOURCE_QUEUE_ABORT_COOLDOWN_MS);
          });
        }
        throw requestError;
      } finally {
        releaseQueue();
      }
    },
    [activeCourseBootKeyRef],
  );

  const enqueueCourseResourceRequest = useCallback(
    async <T>(args: {
      courseId: string;
      kind: CourseResourceKind;
      signal: AbortSignal;
      request: () => Promise<T>;
    }): Promise<T> => {
      const previous = learnDatabaseQueueTailRef.current.catch(() => undefined);
      let releaseQueue: () => void = () => undefined;
      const currentGate = new Promise<void>((resolve) => {
        releaseQueue = resolve;
      });
      learnDatabaseQueueTailRef.current = previous.then(() => currentGate);

      await previous;
      if (args.signal.aborted || activeCourseIdRef.current !== args.courseId) {
        releaseQueue();
        throw args.signal.reason instanceof Error
          ? args.signal.reason
          : new DOMException(`${args.kind} 加载已取消`, 'AbortError');
      }

      let releaseDeferred = false;
      try {
        return await args.request();
      } catch (requestError) {
        if (courseResourceQueueErrorNeedsCooldown(requestError)) {
          releaseDeferred = true;
          window.setTimeout(releaseQueue, COURSE_RESOURCE_QUEUE_ABORT_COOLDOWN_MS);
        }
        throw requestError;
      } finally {
        if (!releaseDeferred) releaseQueue();
      }
    },
    [activeCourseIdRef],
  );

  const enqueueDeferredLearnDataRequest = useCallback(
    async <T>(args: { courseId: string; request: () => Promise<T> }): Promise<T> => {
      const previous = learnDatabaseQueueTailRef.current.catch(() => undefined);
      let releaseQueue: () => void = () => undefined;
      const currentGate = new Promise<void>((resolve) => {
        releaseQueue = resolve;
      });
      learnDatabaseQueueTailRef.current = previous.then(() => currentGate);

      await previous;
      if (activeCourseIdRef.current !== args.courseId) {
        releaseQueue();
        throw new DOMException('课程已切换', 'AbortError');
      }

      let releaseDeferred = false;
      try {
        return await args.request();
      } catch (requestError) {
        if (courseResourceQueueErrorNeedsCooldown(requestError)) {
          releaseDeferred = true;
          window.setTimeout(releaseQueue, COURSE_RESOURCE_QUEUE_ABORT_COOLDOWN_MS);
        }
        throw requestError;
      } finally {
        if (!releaseDeferred) releaseQueue();
      }
    },
    [activeCourseIdRef],
  );

  const clearCourseContentRepairRetry = useCallback(
    (courseId: string, kind: CourseResourceKind) => {
      const repairKey = `${courseId}:${kind}`;
      const pendingRetry = courseContentRepairRetryRef.current.get(repairKey);
      if (pendingRetry?.timerId != null) window.clearTimeout(pendingRetry.timerId);
      courseContentRepairRetryRef.current.delete(repairKey);
      courseContentRepairRef.current.delete(repairKey);
    },
    [],
  );

  const scheduleCourseContentRepairRetry = useCallback(
    (courseId: string, kind: CourseResourceKind) => {
      const expectedState = courseContentStateRef.current.get(courseId);
      if (!expectedState) return;
      const repairKey = `${courseId}:${kind}`;
      const actualRevision = cachedCourseResourceRevision(
        kind,
        courseAssetCacheRef.current.get(courseId),
      );
      const signature = `${expectedState[kind].revision}|${actualRevision ?? 'missing'}`;
      const previousRetry = courseContentRepairRetryRef.current.get(repairKey);
      if (previousRetry?.signature === signature && previousRetry.timerId !== null) return;

      courseContentRepairRef.current.delete(repairKey);
      const failures = previousRetry?.signature === signature ? previousRetry.failures + 1 : 1;
      if (failures > COURSE_CONTENT_REPAIR_RETRY_MAX_FAILURES) return;
      const delayMs = Math.min(
        COURSE_CONTENT_REPAIR_RETRY_MAX_MS,
        COURSE_CONTENT_REPAIR_RETRY_BASE_MS * 2 ** (failures - 1),
      );
      const timerId = window.setTimeout(() => {
        const currentRetry = courseContentRepairRetryRef.current.get(repairKey);
        if (!currentRetry || currentRetry.signature !== signature) return;
        courseContentRepairRetryRef.current.set(repairKey, {
          ...currentRetry,
          timerId: null,
        });
        if (activeCourseIdRef.current !== courseId) return;
        setResourceLoadAttempts((current) => ({
          ...current,
          [kind]: current[kind] + 1,
        }));
      }, delayMs);
      courseContentRepairRetryRef.current.set(repairKey, {
        signature,
        failures,
        timerId,
      });
    },
    [activeCourseIdRef, courseAssetCacheRef, courseContentStateRef],
  );

  const markCourseContentMutation = useCallback(
    (courseId: string) => {
      courseContentMutationHotUntilRef.current.set(
        courseId,
        Date.now() + COURSE_CONTENT_STATE_HOT_WINDOW_MS,
      );
      if (activeCourseIdRef.current === courseId) {
        setCourseContentWatchAttempt((current) => current + 1);
      }
    },
    [activeCourseIdRef, setCourseContentWatchAttempt],
  );
  return {
    enqueueInitialLearnBootRequest,
    enqueueDeferredLearnDataRequest,
    enqueueCourseResourceRequest,
    clearCourseContentRepairRetry,
    scheduleCourseContentRepairRetry,
    resourceLoadAttempts,
    courseContentMutationHotUntilRef,
    setResourceLoadAttempts,
    courseContentRepairRetryRef,
    courseContentRepairRef,
    markCourseContentMutation,
    retryCourseResource,
  };
}

export type CourseRequests = ReturnType<typeof useCourseRequests>;
