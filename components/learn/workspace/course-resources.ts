import { BackendApiError } from '@/lib/utils/backend-api';
import type { CourseContentState } from '@/lib/utils/course-content-state-api';
import type { CourseSourceUploadRecord } from '@/lib/utils/course-source-upload-api';
import type { CourseRecord } from '@/lib/utils/database';
import type { CourseProblemClientSummary } from '@/lib/utils/notebook-problem-api';
import type { StageListItem } from '@/lib/utils/stage-storage';
export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

type ResourceLoadStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export type ResourceLoadState = {
  courseId: string | null;
  status: ResourceLoadStatus;
  error: string | null;
  usingCachedData: boolean;
};
export type CourseResourceKind = 'notebooks' | 'problems' | 'sources';

type LearnSurfaceStatus = 'deferred' | 'loading' | 'ready' | 'empty' | 'local' | 'error';

export type LearnSurfaceStatusItem = {
  key: 'course' | 'conversation' | 'teacher-agent' | 'student-agent' | CourseResourceKind;
  label: string;
  status: LearnSurfaceStatus;
  statusLabel: string;
  detail?: string | null;
};

export type CourseAssetCacheEntry = {
  notebooks?: StageListItem[];
  problems?: CourseProblemClientSummary[];
  sourceUploads?: CourseSourceUploadRecord[];
};

export type CourseContentRepairRetry = {
  signature: string;
  failures: number;
  timerId: number | null;
};
export const COURSE_RESOURCE_TIMEOUT_MS = 35_000;
export const COURSE_SOURCE_TIMEOUT_MS = 35_000;
export const COURSE_RESOURCE_QUEUE_ABORT_COOLDOWN_MS = 12_000;
export const COURSE_CONTENT_STATE_INITIAL_DELAY_MS = 250;
export const COURSE_CONTENT_STATE_POLL_MS = 30_000;
export const COURSE_CONTENT_STATE_HOT_POLL_MS = 5_000;
export const COURSE_CONTENT_STATE_HOT_WINDOW_MS = 60_000;
export const COURSE_CONTENT_STATE_TIMEOUT_MS = 20_000;
export const COURSE_CONTENT_STATE_FAILURE_BACKOFF_MS = 60_000;
export const COURSE_CONTENT_STATE_MAX_BACKOFF_MS = 5 * 60_000;

const COURSE_CONTENT_STATE_LOCK_PREFIX = 'syntara:learn:course-content-state:';
export const COURSE_CONTENT_STATE_CHANNEL_PREFIX = 'syntara:learn:course-content-state-events:';

const COURSE_CONTENT_STATE_STORAGE_PREFIX = 'syntara:learn:course-content-state-snapshot:';
export const COURSE_CONTENT_REPAIR_RETRY_BASE_MS = 2_000;
export const COURSE_CONTENT_REPAIR_RETRY_MAX_MS = 30_000;
export const COURSE_CONTENT_REPAIR_RETRY_MAX_FAILURES = 5;

export function isUsefulCourseShellName(value: string | null | undefined): value is string {
  const name = value?.trim() || '';
  return Boolean(name && name !== '正在打开课程…' && name !== '课程学习空间');
}

export function courseShellFromUrl(
  courseId: string,
  hint?: {
    id: string | null;
    name: string | null | undefined;
    avatarUrl: string | null | undefined;
  },
): CourseRecord {
  const matchingName =
    hint?.id === courseId && isUsefulCourseShellName(hint.name) ? hint.name.trim() : null;
  return {
    id: courseId,
    name: matchingName || '课程学习空间',
    language: 'zh-CN',
    tags: [],
    purpose: 'university',
    accessRole: 'enrolled',
    avatarUrl: matchingName ? hint?.avatarUrl?.trim() || undefined : undefined,
    createdAt: 0,
    updatedAt: 0,
  };
}

export function isProvisionalCourseShell(course: CourseRecord | null | undefined): boolean {
  return Boolean(course && Number(course.createdAt) === 0 && Number(course.updatedAt) === 0);
}

export function emptyResourceLoadState(): ResourceLoadState {
  return {
    courseId: null,
    status: 'idle',
    error: null,
    usingCachedData: false,
  };
}

export function loadingResourceLoadState(args: {
  courseId: string;
  usingCachedData: boolean;
}): ResourceLoadState {
  return {
    courseId: args.courseId,
    status: 'loading',
    error: null,
    usingCachedData: args.usingCachedData,
  };
}

export function settledResourceLoadState(args: {
  courseId: string;
  itemCount: number;
}): ResourceLoadState {
  return {
    courseId: args.courseId,
    status: args.itemCount > 0 ? 'ready' : 'empty',
    error: null,
    usingCachedData: false,
  };
}

export function failedResourceLoadState(args: {
  courseId: string;
  error: unknown;
  usingCachedData: boolean;
}): ResourceLoadState {
  return {
    courseId: args.courseId,
    status: 'error',
    error: args.error instanceof Error ? args.error.message : String(args.error || '加载失败'),
    usingCachedData: args.usingCachedData,
  };
}

function resourceSurfaceStatus(
  state: ResourceLoadState,
  activeCourseId: string | null,
): Pick<LearnSurfaceStatusItem, 'status' | 'statusLabel' | 'detail'> {
  if (!activeCourseId || state.courseId !== activeCourseId) {
    return { status: 'loading', statusLabel: '等待中' };
  }
  if (state.status === 'ready') return { status: 'ready', statusLabel: '已就绪' };
  if (state.status === 'empty') return { status: 'empty', statusLabel: '暂无' };
  if (state.status === 'error') {
    return {
      status: state.usingCachedData ? 'local' : 'error',
      statusLabel: state.usingCachedData ? '缓存可用' : '加载失败',
      detail: state.error,
    };
  }
  return {
    status: 'loading',
    statusLabel: state.usingCachedData ? '刷新中' : '加载中',
  };
}

export function resourceSurfaceStatusFromContentOrList(args: {
  activeCourseId: string | null;
  listState: ResourceLoadState;
  content: { count: number } | null | undefined;
  contentReady: boolean;
  listHydrationWanted: boolean;
  deferredWhenListIdle?: boolean;
}): Pick<LearnSurfaceStatusItem, 'status' | 'statusLabel' | 'detail'> {
  const listMatchesCourse =
    Boolean(args.activeCourseId) && args.listState.courseId === args.activeCourseId;
  if (args.listHydrationWanted && listMatchesCourse && args.listState.status !== 'idle') {
    return resourceSurfaceStatus(args.listState, args.activeCourseId);
  }
  if (
    listMatchesCourse &&
    (args.listState.status === 'ready' || args.listState.status === 'empty')
  ) {
    return resourceSurfaceStatus(args.listState, args.activeCourseId);
  }
  if (listMatchesCourse && args.listState.status === 'error' && args.listState.usingCachedData) {
    return resourceSurfaceStatus(args.listState, args.activeCourseId);
  }
  if (!args.contentReady || !args.content) {
    if (args.deferredWhenListIdle) {
      return { status: 'deferred', statusLabel: '按需加载' };
    }
    return { status: 'loading', statusLabel: '加载中' };
  }
  if (args.content.count > 0) return { status: 'ready', statusLabel: '已就绪' };
  return { status: 'empty', statusLabel: '暂无' };
}

/** Prefer full-list status once hydrated; otherwise derive ready/empty from content-state. */
export function courseResourceQueueErrorNeedsCooldown(error: unknown): boolean {
  if (error instanceof BackendApiError) {
    if (error.kind === 'aborted') return false;
    if (error.kind === 'timeout') return true;
  }
  if (error instanceof DOMException && error.name === 'AbortError') return false;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error || '');
  return /timeout|timed out|connection pool/i.test(`${name} ${message}`);
}

type CourseContentStatePollResult = {
  source: 'network' | 'shared';
  value: CourseContentState;
};

export async function runCourseContentStatePollWithLock(args: {
  courseId: string;
  ownerScope: string;
  signal: AbortSignal;
  request: () => Promise<CourseContentState>;
}): Promise<CourseContentStatePollResult> {
  if (args.signal.aborted) {
    throw args.signal.reason instanceof Error
      ? args.signal.reason
      : new DOMException('课程同步检查已取消', 'AbortError');
  }

  const readFreshSharedState = () => {
    const shared = readSharedCourseContentState(args.ownerScope, args.courseId);
    return shared && Date.now() - shared.storedAt < COURSE_CONTENT_STATE_POLL_MS
      ? shared.state
      : null;
  };
  const requestAndShare = async (): Promise<CourseContentStatePollResult> => {
    const value = await args.request();
    writeSharedCourseContentState(args.ownerScope, value);
    return { source: 'network', value };
  };

  if (typeof navigator === 'undefined' || !navigator.locks) {
    const shared = readFreshSharedState();
    return shared ? { source: 'shared', value: shared } : requestAndShare();
  }

  let requestStarted = false;
  try {
    const result = await navigator.locks.request(
      `${COURSE_CONTENT_STATE_LOCK_PREFIX}${encodeURIComponent(args.ownerScope)}:${args.courseId}`,
      {
        mode: 'exclusive',
        signal: args.signal,
      },
      async (lock) => {
        if (!lock) return null;
        const shared = readFreshSharedState();
        if (shared)
          return { source: 'shared', value: shared } satisfies CourseContentStatePollResult;
        requestStarted = true;
        return requestAndShare();
      },
    );
    if (result) return result;
  } catch (error) {
    if (requestStarted || args.signal.aborted) throw error;
    // Web Locks can be unavailable in a restricted browser context. A shared
    // snapshot still suppresses sequential duplicates, and server single-flight
    // protects the simultaneous first-read fallback.
  }
  const shared = readFreshSharedState();
  return shared ? { source: 'shared', value: shared } : requestAndShare();
}

export function courseContentStateFromBroadcast(
  value: unknown,
  courseId: string,
): CourseContentState | null {
  if (!value || typeof value !== 'object') return null;
  const message = value as { type?: unknown; state?: unknown };
  if (
    message.type !== 'course-content-state' ||
    !message.state ||
    typeof message.state !== 'object'
  ) {
    return null;
  }
  const state = message.state as Partial<CourseContentState>;
  if (
    state.storage !== 'database' ||
    state.courseId !== courseId ||
    typeof state.revision !== 'string' ||
    typeof state.checkedAt !== 'string' ||
    !state.notebooks ||
    !state.problems ||
    !state.sources
  ) {
    return null;
  }
  const resources = [state.notebooks, state.problems, state.sources];
  if (
    resources.some(
      (resource) =>
        typeof resource.count !== 'number' ||
        typeof resource.revision !== 'string' ||
        (resource.updatedAt !== null && typeof resource.updatedAt !== 'string'),
    )
  ) {
    return null;
  }
  const sourceHealthCounts = [
    state.sources.processingCount,
    state.sources.ingestErrorCount,
    state.sources.indexPendingCount,
    state.sources.indexErrorCount,
  ];
  if (
    sourceHealthCounts.some(
      (count) => typeof count !== 'number' || !Number.isInteger(count) || count < 0,
    ) ||
    (state.sources.oldestProcessingAt !== null &&
      typeof state.sources.oldestProcessingAt !== 'string')
  ) {
    return null;
  }
  return state as CourseContentState;
}

export function courseSourceUploadIsKnowledgeReady(upload: CourseSourceUploadRecord) {
  return upload.ingestStatus === 'ready' && upload.indexStatus === 'ready';
}

type SharedCourseContentState = {
  storedAt: number;
  state: CourseContentState;
};

export function courseContentStateStorageKey(ownerScope: string, courseId: string) {
  return `${COURSE_CONTENT_STATE_STORAGE_PREFIX}${encodeURIComponent(ownerScope)}:${courseId}`;
}

export function readSharedCourseContentState(
  ownerScope: string,
  courseId: string,
): SharedCourseContentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(courseContentStateStorageKey(ownerScope, courseId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SharedCourseContentState>;
    const state = courseContentStateFromBroadcast(
      { type: 'course-content-state', state: parsed.state },
      courseId,
    );
    if (!state || typeof parsed.storedAt !== 'number' || !Number.isFinite(parsed.storedAt)) {
      return null;
    }
    return { storedAt: parsed.storedAt, state };
  } catch {
    return null;
  }
}

function writeSharedCourseContentState(ownerScope: string, state: CourseContentState) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      courseContentStateStorageKey(ownerScope, state.courseId),
      JSON.stringify({ storedAt: Date.now(), state } satisfies SharedCourseContentState),
    );
  } catch {
    // The successful state remains available in this tab even if storage is unavailable.
  }
}

function latestFiniteTimestamp(values: number[]): number {
  return values.reduce(
    (latest, value) => (Number.isFinite(value) ? Math.max(latest, value) : latest),
    0,
  );
}

export function cachedCourseResourceRevision(
  kind: CourseResourceKind,
  assets: CourseAssetCacheEntry | undefined,
): string | null {
  if (kind === 'notebooks') {
    const notebooks = assets?.notebooks;
    if (!notebooks || notebooks.some((notebook) => !Number.isFinite(notebook.contentVersion))) {
      return null;
    }
    const updatedAt = latestFiniteTimestamp(notebooks.map((notebook) => notebook.updatedAt));
    const contentVersion = notebooks.reduce(
      (total, notebook) => total + (notebook.contentVersion ?? 0),
      0,
    );
    return `${notebooks.length}:${updatedAt}:${contentVersion}`;
  }
  if (kind === 'problems') {
    const problems = assets?.problems;
    if (!problems) return null;
    const updatedAt = latestFiniteTimestamp(problems.map((problem) => problem.updatedAt));
    return `${problems.length}:${updatedAt}:0`;
  }
  const sources = assets?.sourceUploads;
  if (!sources) return null;
  const updatedAt = latestFiniteTimestamp(sources.map((source) => Date.parse(source.updatedAt)));
  return `${sources.length}:${updatedAt}:0`;
}

export function resourceCountText(state: ResourceLoadState, count: number): number | string {
  return state.status === 'ready' || state.status === 'empty' ? count : '—';
}
