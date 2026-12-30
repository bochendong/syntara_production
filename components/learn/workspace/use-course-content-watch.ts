import { useEffect, type SetStateAction, type Dispatch, type RefObject } from 'react';
import { toast } from '@/lib/notifications/client-toast';
import { BackendApiError } from '@/lib/utils/backend-api';
import {
  loadCourseContentState,
  type CourseContentState,
} from '@/lib/utils/course-content-state-api';
import type { CourseRecord } from '@/lib/utils/database';
import {
  cachedCourseResourceRevision,
  COURSE_CONTENT_REPAIR_RETRY_MAX_FAILURES,
  COURSE_CONTENT_STATE_CHANNEL_PREFIX,
  COURSE_CONTENT_STATE_FAILURE_BACKOFF_MS,
  COURSE_CONTENT_STATE_HOT_POLL_MS,
  COURSE_CONTENT_STATE_HOT_WINDOW_MS,
  COURSE_CONTENT_STATE_INITIAL_DELAY_MS,
  COURSE_CONTENT_STATE_MAX_BACKOFF_MS,
  COURSE_CONTENT_STATE_POLL_MS,
  COURSE_CONTENT_STATE_TIMEOUT_MS,
  courseContentStateFromBroadcast,
  courseContentStateStorageKey,
  readSharedCourseContentState,
  runCourseContentStatePollWithLock,
  type CourseAssetCacheEntry,
  type CourseResourceKind,
  type LoadState,
  type ResourceLoadState,
} from './course-resources';
import type { CourseRequests } from './use-course-requests';
import type { SourceLibraryState } from './use-source-library-state';

type CourseContentWatchOptions = {
  activeCourse: CourseRecord | null;
  activeCourseCanLoadResources: boolean;
  setCourseContentWatchError: Dispatch<
    SetStateAction<{ courseId: string; message: string } | null>
  >;
  setCourseContentStateRevision: Dispatch<SetStateAction<string>>;
  localUserId: string;
  requests: CourseRequests;
  courseContentStateRef: RefObject<Map<string, CourseContentState>>;
  notebooksHydrationWantedRef: RefObject<boolean>;
  problemsHydrationWantedRef: RefObject<boolean>;
  libraryState: Pick<SourceLibraryState, 'sourceUploadPanelOpenRef' | 'sourceUploadPanelOpen'>;
  courseAssetCacheRef: RefObject<Map<string, CourseAssetCacheEntry>>;
  setUnavailableCourseId: Dispatch<SetStateAction<string | null>>;
  setCourses: Dispatch<SetStateAction<CourseRecord[]>>;
  setCourseLoadError: Dispatch<SetStateAction<string | null>>;
  setCoursesLoadState: Dispatch<SetStateAction<LoadState>>;
  courseContentWatchAttempt: number;
  courseContentStateRevision: string;
  notebooksLoadState: ResourceLoadState;
  problemsLoadState: ResourceLoadState;
  sourcesLoadState: ResourceLoadState;
};

export function useCourseContentWatch({
  activeCourse,
  activeCourseCanLoadResources,
  setCourseContentWatchError,
  setCourseContentStateRevision,
  localUserId,
  requests,
  courseContentStateRef,
  notebooksHydrationWantedRef,
  problemsHydrationWantedRef,
  libraryState,
  courseAssetCacheRef,
  setUnavailableCourseId,
  setCourses,
  setCourseLoadError,
  setCoursesLoadState,
  courseContentWatchAttempt,
  courseContentStateRevision,
  notebooksLoadState,
  problemsLoadState,
  sourcesLoadState,
}: CourseContentWatchOptions) {
  const {
    courseContentMutationHotUntilRef,
    setResourceLoadAttempts,
    enqueueDeferredLearnDataRequest,
    scheduleCourseContentRepairRetry,
    clearCourseContentRepairRetry,
    courseContentRepairRetryRef,
    courseContentRepairRef,
  } = requests;
  const { sourceUploadPanelOpenRef, sourceUploadPanelOpen } = libraryState;
  useEffect(() => {
    if (!activeCourse?.id || !activeCourseCanLoadResources) {
      setCourseContentWatchError(null);
      setCourseContentStateRevision('');
      return;
    }

    const courseId = activeCourse.id;
    const sharedStateStorageKey = courseContentStateStorageKey(localUserId, courseId);
    const controller = new AbortController();
    let alive = true;
    let requestInFlight = false;
    let consecutiveFailures = 0;
    let timerId: number | null = null;
    let contentStateChannel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        contentStateChannel = new BroadcastChannel(
          `${COURSE_CONTENT_STATE_CHANNEL_PREFIX}${encodeURIComponent(localUserId)}:${courseId}`,
        );
      }
    } catch {
      contentStateChannel = null;
    }
    let nextAllowedPollAt = Date.now() + COURSE_CONTENT_STATE_INITIAL_DELAY_MS;
    const nextSuccessPollDelay = () =>
      Date.now() < (courseContentMutationHotUntilRef.current.get(courseId) ?? 0)
        ? COURSE_CONTENT_STATE_HOT_POLL_MS
        : COURSE_CONTENT_STATE_POLL_MS;

    const clearScheduledPoll = () => {
      if (timerId === null) return;
      window.clearTimeout(timerId);
      timerId = null;
    };
    const schedulePoll = (delayMs: number) => {
      if (!alive || document.visibilityState === 'hidden') return;
      clearScheduledPoll();
      timerId = window.setTimeout(() => void requestCourseContentPoll(), Math.max(0, delayMs));
    };

    const applyCourseContentState = (nextState: CourseContentState) => {
      if (!alive || nextState.courseId !== courseId) return;
      const previousState = courseContentStateRef.current.get(courseId);
      courseContentStateRef.current.set(courseId, nextState);
      setCourseContentStateRevision(`${courseId}:${nextState.revision}`);
      setCourseContentWatchError((current) => (current?.courseId === courseId ? null : current));
      consecutiveFailures = 0;
      nextAllowedPollAt = Date.now() + nextSuccessPollDelay();

      if (!previousState || previousState.revision === nextState.revision) return;
      courseContentMutationHotUntilRef.current.set(
        courseId,
        Date.now() + COURSE_CONTENT_STATE_HOT_WINDOW_MS,
      );
      nextAllowedPollAt = Date.now() + COURSE_CONTENT_STATE_HOT_POLL_MS;
      const changedKinds: CourseResourceKind[] = [];
      if (
        notebooksHydrationWantedRef.current &&
        previousState.notebooks.revision !== nextState.notebooks.revision
      ) {
        changedKinds.push('notebooks');
      }
      if (
        problemsHydrationWantedRef.current &&
        previousState.problems.revision !== nextState.problems.revision
      ) {
        changedKinds.push('problems');
      }
      if (
        sourceUploadPanelOpenRef.current &&
        previousState.sources.revision !== nextState.sources.revision
      ) {
        changedKinds.push('sources');
      }
      if (changedKinds.length === 0) return;

      const nextCachedAssets = {
        ...(courseAssetCacheRef.current.get(courseId) ?? {}),
      };
      for (const kind of changedKinds) {
        if (kind === 'notebooks') delete nextCachedAssets.notebooks;
        if (kind === 'problems') delete nextCachedAssets.problems;
        if (kind === 'sources') delete nextCachedAssets.sourceUploads;
      }
      courseAssetCacheRef.current.set(courseId, nextCachedAssets);
      setResourceLoadAttempts((current) => {
        const nextAttempts = { ...current };
        for (const kind of changedKinds) nextAttempts[kind] += 1;
        return nextAttempts;
      });

      const changedLabels = changedKinds.map((kind) =>
        kind === 'notebooks' ? '笔记本' : kind === 'problems' ? '题库' : '原始讲义',
      );
      toast.info(`已发现服务端内容更新，正在刷新${changedLabels.join('、')}。`);
    };

    const requestCourseContentPoll = async () => {
      if (!alive || document.visibilityState === 'hidden') return;
      const remainingBackoffMs = nextAllowedPollAt - Date.now();
      if (remainingBackoffMs > 0) {
        schedulePoll(remainingBackoffMs);
        return;
      }
      if (requestInFlight) return;
      requestInFlight = true;
      try {
        const pollResult = await enqueueDeferredLearnDataRequest({
          courseId,
          request: () =>
            runCourseContentStatePollWithLock({
              courseId,
              ownerScope: localUserId,
              signal: controller.signal,
              request: () =>
                loadCourseContentState(courseId, {
                  signal: controller.signal,
                  timeoutMs: COURSE_CONTENT_STATE_TIMEOUT_MS,
                }),
            }),
        });
        if (!alive) return;

        applyCourseContentState(pollResult.value);
        if (pollResult.source === 'network') {
          try {
            contentStateChannel?.postMessage({
              type: 'course-content-state',
              state: pollResult.value,
            });
          } catch {
            // The local tab already applied and persisted the state.
          }
        }
      } catch (watchError) {
        if (!alive || controller.signal.aborted) return;
        if (
          watchError instanceof BackendApiError &&
          (watchError.status === 403 || watchError.status === 404)
        ) {
          setUnavailableCourseId(courseId);
          setCourses((current) => current.filter((course) => course.id !== courseId));
          setCourseLoadError(watchError.backendMessage || '机构已关闭这门课程的 AI 访问权限。');
          setCoursesLoadState('ready');
          setCourseContentWatchError((current) =>
            current?.courseId === courseId ? null : current,
          );
          alive = false;
          return;
        }
        consecutiveFailures += 1;
        const backoffMs = Math.min(
          COURSE_CONTENT_STATE_MAX_BACKOFF_MS,
          COURSE_CONTENT_STATE_FAILURE_BACKOFF_MS * 2 ** Math.min(consecutiveFailures - 1, 3),
        );
        // Browser aborts do not cancel an already-running Prisma query. Waiting
        // at least one pool-timeout window prevents the watcher from stacking
        // abandoned server requests and starving the visible resource loads.
        nextAllowedPollAt = Date.now() + backoffMs;
        setCourseContentWatchError({
          courseId,
          message: watchError instanceof Error ? watchError.message : '无法检查课程内容是否已同步',
        });
      } finally {
        requestInFlight = false;
        if (alive && document.visibilityState === 'visible') {
          schedulePoll(nextAllowedPollAt - Date.now());
        }
      }
    };

    const pollWhenDue = () => {
      clearScheduledPoll();
      void requestCourseContentPoll();
    };
    const forcePoll = () => {
      nextAllowedPollAt = 0;
      clearScheduledPoll();
      void requestCourseContentPoll();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearScheduledPoll();
        return;
      }
      pollWhenDue();
    };
    const applyExternalContentState = (nextState: CourseContentState | null) => {
      if (!nextState) return;
      applyCourseContentState(nextState);
      if (!requestInFlight) {
        clearScheduledPoll();
        schedulePoll(nextAllowedPollAt - Date.now());
      }
    };
    const handleContentStateBroadcast = (event: MessageEvent<unknown>) => {
      applyExternalContentState(courseContentStateFromBroadcast(event.data, courseId));
    };
    const handleContentStateStorage = (event: StorageEvent) => {
      if (event.key !== sharedStateStorageKey || !event.newValue) return;
      applyExternalContentState(readSharedCourseContentState(localUserId, courseId)?.state ?? null);
    };
    contentStateChannel?.addEventListener('message', handleContentStateBroadcast);
    schedulePoll(COURSE_CONTENT_STATE_INITIAL_DELAY_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleContentStateStorage);
    window.addEventListener('focus', pollWhenDue);
    window.addEventListener('online', forcePoll);
    return () => {
      alive = false;
      controller.abort(new DOMException('课程已切换', 'AbortError'));
      clearScheduledPoll();
      contentStateChannel?.removeEventListener('message', handleContentStateBroadcast);
      contentStateChannel?.close();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleContentStateStorage);
      window.removeEventListener('focus', pollWhenDue);
      window.removeEventListener('online', forcePoll);
    };
  }, [
    activeCourse?.id,
    activeCourseCanLoadResources,
    courseContentWatchAttempt,
    enqueueDeferredLearnDataRequest,
    localUserId,
    courseAssetCacheRef,
    courseContentMutationHotUntilRef,
    courseContentStateRef,
    notebooksHydrationWantedRef,
    problemsHydrationWantedRef,
    setCourseContentStateRevision,
    setCourseContentWatchError,
    setCourseLoadError,
    setCourses,
    setCoursesLoadState,
    setResourceLoadAttempts,
    setUnavailableCourseId,
    sourceUploadPanelOpenRef,
  ]);

  useEffect(() => {
    const courseId = activeCourse?.id;
    if (!courseId || !courseContentStateRevision.startsWith(`${courseId}:`)) return;
    const expectedState = courseContentStateRef.current.get(courseId);
    if (!expectedState) return;

    const loadStates: Record<CourseResourceKind, ResourceLoadState> = {
      notebooks: notebooksLoadState,
      problems: problemsLoadState,
      sources: sourcesLoadState,
    };
    const cachedAssets = courseAssetCacheRef.current.get(courseId);
    const staleKinds: CourseResourceKind[] = [];

    for (const kind of ['notebooks', 'problems', 'sources'] as const) {
      if (kind === 'sources' && !sourceUploadPanelOpen) continue;
      const loadState = loadStates[kind];
      if (loadState.courseId !== courseId) continue;
      if (loadState.status === 'error') {
        scheduleCourseContentRepairRetry(courseId, kind);
        continue;
      }
      if (loadState.status !== 'ready' && loadState.status !== 'empty') continue;
      const actualRevision = cachedCourseResourceRevision(kind, cachedAssets);
      if (actualRevision === null) continue;
      const expectedRevision = expectedState[kind].revision;
      const repairKey = `${courseId}:${kind}`;
      if (actualRevision === expectedRevision) {
        clearCourseContentRepairRetry(courseId, kind);
        continue;
      }
      const mismatchSignature = `${expectedRevision}|${actualRevision}`;
      const pendingRetry = courseContentRepairRetryRef.current.get(repairKey);
      if (
        pendingRetry?.signature === mismatchSignature &&
        (pendingRetry.timerId !== null ||
          pendingRetry.failures >= COURSE_CONTENT_REPAIR_RETRY_MAX_FAILURES)
      ) {
        continue;
      }
      if (courseContentRepairRef.current.get(repairKey) === mismatchSignature) continue;
      courseContentRepairRef.current.set(repairKey, mismatchSignature);
      staleKinds.push(kind);
    }

    if (staleKinds.length === 0) return;
    const nextCachedAssets = { ...(cachedAssets ?? {}) };
    for (const kind of staleKinds) {
      if (kind === 'notebooks') delete nextCachedAssets.notebooks;
      if (kind === 'problems') delete nextCachedAssets.problems;
      if (kind === 'sources') delete nextCachedAssets.sourceUploads;
    }
    courseAssetCacheRef.current.set(courseId, nextCachedAssets);
    setResourceLoadAttempts((current) => {
      const nextAttempts = { ...current };
      for (const kind of staleKinds) nextAttempts[kind] += 1;
      return nextAttempts;
    });
  }, [
    activeCourse?.id,
    clearCourseContentRepairRetry,
    courseContentStateRevision,
    notebooksLoadState,
    problemsLoadState,
    scheduleCourseContentRepairRetry,
    sourceUploadPanelOpen,
    sourcesLoadState,
    courseAssetCacheRef,
    courseContentRepairRef,
    courseContentRepairRetryRef,
    courseContentStateRef,
    setResourceLoadAttempts,
  ]);
}
