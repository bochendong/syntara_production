'use client';

import { BookOpenCheck, CalendarDays, LibraryBig, RefreshCw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CourseSpacePageFrame } from '@/components/course-space/course-space-page-frame';
import { LearnBackgroundVisual } from '@/components/learn/learn-background-visual';
import {
  readLearnCourseListCache,
  removeLearnCourseFromListCache,
  upsertLearnCourseListCache,
  writeLearnCourseListCache,
} from '@/components/learn/learn-course-list-cache';
import {
  LEARN_HOME_PREVIEW_COURSES,
  LearnHomeDashboard,
} from '@/components/learn/learn-home-dashboard';
import { LearnPageShellSkeleton } from '@/components/learn/learn-page-shell-skeleton';
import { LearnWorkspaceDialog } from '@/components/learn/learn-workspace-dialog';
import { LearningCalendarSurface } from '@/components/learn/learning-calendar-page';
import type { AttachedChatProblem } from '@/components/problem-bank/problem-agent-coach';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SYNTARA_DIALOG_HEADER_CLASS,
  SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
  SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS,
} from '@/components/ui/syntara-dialog-style';
import { makeLearnSessionId } from '@/features/learn-conversations/client/local-session-cache';
import {
  DEFAULT_CHAT_RESPONSE_STRENGTH,
  type ChatResponseStrength,
} from '@/lib/ai/chat-response-strength';
import { COURSE_CONTEXT_TOKEN_BUDGET } from '@/lib/chat/course-context-window';
import { COURSE_SPACE_BODY_SURFACE_CLASS } from '@/lib/course-space/format-course-space-header';
import { usePersistHydrated } from '@/lib/hooks/use-persist-hydrated';
import {
  listPracticePlans,
  loadLearnerCourseState,
  saveLearnerCourseState,
  savePracticePlan,
  seedLearnerCourseStateFromCourse,
  summarizeLearnerCourseState,
  type LearnerCourseSnapshot,
} from '@/lib/learning/course-learner-state';
import { listPracticeSessions } from '@/lib/learning/practice-session';
import { toast } from '@/lib/notifications/client-toast';
import { completeWebOnboardingStep } from '@/lib/onboarding/web-store';
import { useAuthStore } from '@/lib/store/auth';
import { useCurrentCourseStore } from '@/lib/store/current-course';
import { useSettingsStore } from '@/lib/store/settings';
import { findLocalDemoTeacherHomeCourse } from '@/lib/teacher/local-demo-fixtures';
import type { CourseChatContextUsage, CourseChatTeachingMode } from '@/lib/types/chat';
import { cn } from '@/lib/utils';
import { BackendApiError } from '@/lib/utils/backend-api';
import type { CourseContentState } from '@/lib/utils/course-content-state-api';
import { getCoursePublishBlockReason } from '@/lib/utils/course-publish';
import {
  listCourseSourceUploads,
  type CourseSourceUploadRecord,
} from '@/lib/utils/course-source-upload-api';
import { getCourseOrThrow, listCoursesOrThrow, updateCourse } from '@/lib/utils/course-storage';
import { clearCourseWorkspaceCache } from '@/lib/utils/course-workspace-cache';
import type { CourseRecord } from '@/lib/utils/database';
import {
  listRemotePracticePlans,
  loadRemoteLearnerCourseState,
  saveRemoteLearnerCourseState,
} from '@/lib/utils/learner-course-api';
import {
  listCourseProblemSummaries,
  type CourseProblemClientSummary,
} from '@/lib/utils/notebook-problem-api';
import { listStagesByCourseOrThrow, type StageListItem } from '@/lib/utils/stage-storage';
import { listStudyMemoryRecords } from '@/lib/utils/study-memory-api';
import { buildLearnModelOptions, modelOptionValue } from './workspace/chat-attachments';
import { ChatFooter } from './workspace/chat-footer';
import { estimateLearnConversationContextTokens } from './workspace/chat-response';
import { ChatTimeline } from './workspace/chat-timeline';
import {
  LEARN_RESPONSE_STRENGTH_STORAGE_PREFIX,
  LEARN_TEACHING_MODE_STORAGE_PREFIX,
  studentCourseQuickPrompts,
  teacherQuickPrompts,
} from './workspace/chat-types';
import { learnSessionIsBlank } from './workspace/conversation';
import { CourseChatHeader } from './workspace/course-chat-header';
import { CourseContextPanel } from './workspace/course-context-panel';
import { CoursePublishDialog } from './workspace/course-publish-dialog';
import {
  COURSE_RESOURCE_TIMEOUT_MS,
  COURSE_SOURCE_TIMEOUT_MS,
  courseShellFromUrl,
  emptyResourceLoadState,
  failedResourceLoadState,
  isProvisionalCourseShell,
  isUsefulCourseShellName,
  loadingResourceLoadState,
  resourceSurfaceStatusFromContentOrList,
  settledResourceLoadState,
  type CourseAssetCacheEntry,
  type LearnSurfaceStatusItem,
  type LoadState,
  type ResourceLoadState,
} from './workspace/course-resources';
import {
  CourseMaterialsPanel,
  CourseSettingsDialog,
  CreateCourseDialog,
  LearnAllSessionsDialog,
  StudentNotebookDialog,
} from './workspace/deferred-panels';
import { LearnLearningActionCards } from './workspace/learning-action-cards';
import { progressSelectionFromSnapshot } from './workspace/learning-progress';
import {
  PLATFORM_MEMORY_STATUS_MOCK_QUERY_PARAM,
  platformMemoryStatusMockModeFromValue,
} from './workspace/memory-activity';
import { MemoryActivityDialog } from './workspace/memory-activity-dialog';
import { MiniLectureClassroomDialog, MiniLectureInviteCard } from './workspace/mini-lecture';
import { NotebookLibraryDialog } from './workspace/notebook-library-dialog';
import { PlanActionCard } from './workspace/plan-cards';
import { PracticeDialog } from './workspace/practice-dialog';
import {
  mergePlans,
  readDeletedPracticePlanIds,
  visiblePracticePlans,
} from './workspace/practice-plans';
import { SessionsPanel } from './workspace/sessions-panel';
import { SourceLibraryDialog } from './workspace/source-library-dialog';
import type { LearnSourceUploadItem } from './workspace/source-uploads';
import { SyllabusDialogs } from './workspace/syllabus-dialogs';
import { useCalendarActivities } from './workspace/use-calendar-activities';
import { useChatComposer } from './workspace/use-chat-composer';
import { useConversationState, useConversationLifecycle } from './workspace/use-conversation-state';
import { useConversationSync } from './workspace/use-conversation-sync';
import { useCourseContentWatch } from './workspace/use-course-content-watch';
import { useCourseProgress } from './workspace/use-course-progress';
import { useCourseRequests } from './workspace/use-course-requests';
import { useLearningActions } from './workspace/use-learning-actions';
import { useMemoryActivity } from './workspace/use-memory-activity';
import { useMiniLectures } from './workspace/use-mini-lectures';
import { useNotebookLibrary } from './workspace/use-notebook-library';
import { usePractice } from './workspace/use-practice';
import { useSendMessage } from './workspace/use-send-message';
import { useSessionNavigation } from './workspace/use-session-navigation';
import { useSourceLibrary } from './workspace/use-source-library';
import { useSourceLibraryState } from './workspace/use-source-library-state';
import { useSourceUploadTracking } from './workspace/use-source-upload-tracking';
import { useSourceUploads } from './workspace/use-source-uploads';
import { useSyllabus } from './workspace/use-syllabus';
import {
  getInitialLearnRailCollapsed,
  LEARN_LEFT_RAIL_COLLAPSED_STORAGE_KEY,
  LEARN_RIGHT_RAIL_COLLAPSED_STORAGE_KEY,
  type CourseRailTool,
  type LearnRightRailView,
} from './workspace/workspace-rail';

export { type SourceLibraryTile, SourceLibraryListCardFace } from './workspace/source-library-card';
export { MiniLectureInviteCard, MiniLectureClassroomDialog };
export { PlanActionCard };
export { LearnLearningActionCards };

export function LearnPageClient() {
  const router = useRouter();

  const searchParams = useSearchParams();
  const urlSessionId = searchParams.get('session')?.trim() || '';
  const urlCourseId = searchParams.get('courseId')?.trim() || '';
  const debugNoCourses = searchParams.get('debugNoCourses') === '1';
  const uiPreviewMode = searchParams.get('uiPreview') === '1';

  const previewLearnHome =
    !urlCourseId &&
    (uiPreviewMode ||
      (process.env.NODE_ENV !== 'production' && searchParams.get('previewLearnHome') === '1'));

  const platformMemoryStatusMockMode = platformMemoryStatusMockModeFromValue(
    searchParams.get(PLATFORM_MEMORY_STATUS_MOCK_QUERY_PARAM),
  );
  const imageInputRef = useRef<HTMLInputElement>(null);
  const sourceDocumentInputRef = useRef<HTMLInputElement>(null);
  const conversationScrollContainerRef = useRef<HTMLDivElement>(null);
  const conversationShouldStickToBottomRef = useRef(true);
  const problemsLoadStateRef = useRef<ResourceLoadState>(emptyResourceLoadState());
  const notebooksLoadStateRef = useRef<ResourceLoadState>(emptyResourceLoadState());
  const problemsHydrationWantedRef = useRef(false);
  const notebooksHydrationWantedRef = useRef(false);
  const problemLoadPromiseRef = useRef<{
    courseId: string;
    promise: Promise<CourseProblemClientSummary[]>;
  } | null>(null);
  const notebookLoadPromiseRef = useRef<{
    courseId: string;
    promise: Promise<StageListItem[]>;
  } | null>(null);
  const problemHydrationAbortRef = useRef<AbortController | null>(null);
  const notebookHydrationAbortRef = useRef<AbortController | null>(null);
  const progressSavePromiseRef = useRef<{
    courseId: string;
    promise: Promise<boolean>;
  } | null>(null);
  const courseAssetCacheRef = useRef(new Map<string, CourseAssetCacheEntry>());
  const courseContentStateRef = useRef(new Map<string, CourseContentState>());
  const activeCourseIdRef = useRef<string | null>(null);
  const activeCourseBootKeyRef = useRef('');
  const authHydrated = usePersistHydrated(useAuthStore);
  const courseHydrated = usePersistHydrated(useCurrentCourseStore);
  const isLoggedIn = useAuthStore((state) => state.isLoggedIn);
  const userId = useAuthStore((state) => state.userId);
  const userName = useAuthStore((state) => state.name);
  const portalRole = useAuthStore((state) => state.role);
  const storedCourseId = useCurrentCourseStore((state) => state.id);
  const storedCourseName = useCurrentCourseStore((state) => state.name);
  const storedCourseAvatarUrl = useCurrentCourseStore((state) => state.avatarUrl);
  const setCurrentCourse = useCurrentCourseStore((state) => state.setCurrentCourse);
  const clearCurrentCourse = useCurrentCourseStore((state) => state.clearCurrentCourse);
  const providerId = useSettingsStore((state) => state.providerId);
  const modelId = useSettingsStore((state) => state.modelId);
  const learnBackgroundId = useSettingsStore((state) => state.learnBackgroundId);
  const providersConfig = useSettingsStore((state) => state.providersConfig);
  const [courses, setCourses] = useState<CourseRecord[]>(() =>
    urlCourseId
      ? [
          courseShellFromUrl(urlCourseId, {
            id: storedCourseId,
            name: storedCourseName,
            avatarUrl: storedCourseAvatarUrl,
          }),
        ]
      : [],
  );
  const [coursesLoadState, setCoursesLoadState] = useState<LoadState>(() =>
    urlCourseId ? 'ready' : 'idle',
  );
  const [courseLoadError, setCourseLoadError] = useState<string | null>(null);
  const [unavailableCourseId, setUnavailableCourseId] = useState<string | null>(null);
  const [courseLoadAttempt, setCourseLoadAttempt] = useState(0);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(() => urlCourseId || null);
  const [notebooks, setNotebooks] = useState<StageListItem[]>([]);
  const [problems, setProblems] = useState<CourseProblemClientSummary[]>([]);

  const [notebooksLoadState, setNotebooksLoadState] =
    useState<ResourceLoadState>(emptyResourceLoadState);

  const [problemsLoadState, setProblemsLoadState] =
    useState<ResourceLoadState>(emptyResourceLoadState);
  const [problemsHydrationWanted, setProblemsHydrationWanted] = useState(false);
  const [notebooksHydrationWanted, setNotebooksHydrationWanted] = useState(false);

  const [sourcesLoadState, setSourcesLoadState] =
    useState<ResourceLoadState>(emptyResourceLoadState);
  const [snapshot, setSnapshot] = useState<LearnerCourseSnapshot | null>(null);
  const [progressSelection, setProgressSelection] = useState('');
  const [attachedProblem, setAttachedProblem] = useState<AttachedChatProblem | null>(null);

  /** 学生移除题目卡片那一刻的最后一条消息：之后的追问不再自动带上之前的题。 */
  const problemCarryFloorRef = useRef<string | null>(null);
  const [courseFilesDialogOpen, setCourseFilesDialogOpen] = useState(false);
  const [createCourseOpen, setCreateCourseOpen] = useState(false);
  const [courseSettingsOpen, setCourseSettingsOpen] = useState(false);
  const [courseSettingsTab, setCourseSettingsTab] = useState<'general' | 'danger'>('general');
  const [chatTeachingMode, setChatTeachingMode] = useState<CourseChatTeachingMode>('reply');
  const [chatResponseStrength, setChatResponseStrength] = useState<ChatResponseStrength>(
    DEFAULT_CHAT_RESPONSE_STRENGTH,
  );
  const [chatContextUsageState, setChatContextUsageState] = useState<{
    key: string;
    usage: CourseChatContextUsage;
  } | null>(null);
  const [sourceUploadingCourseId, setSourceUploadingCourseId] = useState<string | null>(null);

  const libraryState = useSourceLibraryState();
  const {
    setSourceUploadDialogOpen,
    setSourceLibraryTextCache,
    sourceUploadPanelOpen,
    openSourceUploadPanel,
  } = libraryState;
  const [notebookLibraryPanelOpen, setNotebookLibraryPanelOpen] = useState(false);
  const [readingNotebook, setReadingNotebook] = useState<{
    id: string;
    title?: string;
    kind?: 'image' | 'markdown';
  } | null>(null);
  const [sourceUploadItems, setSourceUploadItems] = useState<LearnSourceUploadItem[]>([]);
  const [courseSourceUploads, setCourseSourceUploads] = useState<CourseSourceUploadRecord[]>([]);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishingCourse, setPublishingCourse] = useState(false);
  const [publishableMemoryCount, setPublishableMemoryCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initialBootSettledKey, setInitialBootSettledKey] = useState('');
  const [courseContentWatchError, setCourseContentWatchError] = useState<{
    courseId: string;
    message: string;
  } | null>(null);
  const [courseContentWatchAttempt, setCourseContentWatchAttempt] = useState(0);
  const [courseContentStateRevision, setCourseContentStateRevision] = useState('');

  activeCourseIdRef.current = activeCourseId;

  const requests = useCourseRequests({
    setProblemsHydrationWanted,
    setNotebooksHydrationWanted,
    activeCourseBootKeyRef,
    activeCourseIdRef,
    courseContentStateRef,
    courseAssetCacheRef,
    setCourseContentWatchAttempt,
  });
  const {
    enqueueInitialLearnBootRequest,
    enqueueDeferredLearnDataRequest,
    enqueueCourseResourceRequest,
    clearCourseContentRepairRetry,
    scheduleCourseContentRepairRetry,
    resourceLoadAttempts,
    retryCourseResource,
  } = requests;

  const [leftRailCollapsed, setLeftRailCollapsed] = useState(() =>
    getInitialLearnRailCollapsed(LEARN_LEFT_RAIL_COLLAPSED_STORAGE_KEY),
  );
  const [rightRailCollapsed, setRightRailCollapsed] = useState(() =>
    getInitialLearnRailCollapsed(LEARN_RIGHT_RAIL_COLLAPSED_STORAGE_KEY),
  );
  const [rightRailView, setRightRailView] = useState<LearnRightRailView>('overview');
  const [calendarDialogOpen, setCalendarDialogOpen] = useState(false);
  const [memoryActivityDialogOpen, setMemoryActivityDialogOpen] = useState(false);
  const [calendarReferenceDate, setCalendarReferenceDate] = useState(() => new Date());

  const hydrated = authHydrated && courseHydrated;

  const localUserId = userId || (uiPreviewMode ? 'ui-preview-student' : 'anonymous');

  const activeCourse = useMemo(
    () => courses.find((course) => course.id === activeCourseId) || null,
    [activeCourseId, courses],
  );

  const canManageCourseContent =
    portalRole === 'TEACHER' ||
    portalRole === 'ADMIN' ||
    (portalRole === 'TEACHING_ASSISTANT' && activeCourse?.assistant === true);
  const teacherChatMode = searchParams.get('from') === 'teacher';

  const studentPreviewMode =
    searchParams.get('asStudent') === '1' || (uiPreviewMode && !teacherChatMode);

  const isTeacherCourseChat =
    !studentPreviewMode && (canManageCourseContent || (uiPreviewMode && teacherChatMode));

  const isStudentCourseChat = !isTeacherCourseChat;

  const memory = useMemoryActivity({
    authHydrated,
    isLoggedIn,
    userId,
    activeCourseId,
    isStudentCourseChat,
    uiPreviewMode,
    memoryActivityDialogOpen,
    platformMemoryStatusMockMode,
  });

  // 学生在课程聊天内继续使用课程工具侧栏；教师聊天保持精简的双栏布局。
  const showRightRail = isStudentCourseChat;

  const draftSessionId = useMemo(
    () => makeLearnSessionId(`${localUserId}:${urlCourseId}`),
    [localUserId, urlCourseId],
  );

  const activeSessionId = urlSessionId || draftSessionId;

  const showLearnHomeDashboard = !urlCourseId && !urlSessionId && !debugNoCourses;

  const activeMessageStoreKey =
    activeCourseId && activeCourseId === urlCourseId
      ? `${localUserId}:${activeCourseId}:${activeSessionId}`
      : '';

  const conversation = useConversationState({
    activeMessageStoreKey,
    activeSessionId,
    activeCourseId,
  });
  const {
    visibleMessages,
    sending,
    conversationInteractive,
    remoteConversationLoadError,
    remoteConversationSyncError,
    messages,
    remoteConversationReadyKey,
    learnSessions,
    setPendingDeleteLearnSession,
    setRemoteConversationLoadAttempt,
    setRemoteConversationSyncAttempt,
    deletingLearnSessionIds,
    activeLearnSessionListState,
    setAllSessionsDialogOpen,
    pendingDeleteLearnSession,
    allSessionsDialogOpen,
  } = conversation;

  const teachingModeStorageKey = activeCourseId
    ? `${LEARN_TEACHING_MODE_STORAGE_PREFIX}:${localUserId}:${activeCourseId}`
    : '';

  useEffect(() => {
    if (!teachingModeStorageKey) {
      setChatTeachingMode('reply');
      return;
    }
    try {
      setChatTeachingMode(
        localStorage.getItem(teachingModeStorageKey) === 'guided' ? 'guided' : 'reply',
      );
    } catch {
      setChatTeachingMode('reply');
    }
  }, [teachingModeStorageKey]);

  const selectChatTeachingMode = useCallback(
    (mode: CourseChatTeachingMode) => {
      setChatTeachingMode(mode);
      if (!teachingModeStorageKey) return;
      try {
        localStorage.setItem(teachingModeStorageKey, mode);
      } catch {
        // The selected mode remains active in this tab when storage is unavailable.
      }
    },
    [teachingModeStorageKey],
  );

  const responseStrengthStorageKey = activeCourseId
    ? `${LEARN_RESPONSE_STRENGTH_STORAGE_PREFIX}:${localUserId}:${activeCourseId}`
    : '';

  useEffect(() => {
    if (!responseStrengthStorageKey) {
      setChatResponseStrength(DEFAULT_CHAT_RESPONSE_STRENGTH);
      return;
    }
    try {
      const stored = localStorage.getItem(responseStrengthStorageKey);
      setChatResponseStrength(
        stored === 'low' || stored === 'high' ? stored : DEFAULT_CHAT_RESPONSE_STRENGTH,
      );
    } catch {
      setChatResponseStrength(DEFAULT_CHAT_RESPONSE_STRENGTH);
    }
  }, [responseStrengthStorageKey]);

  const selectChatResponseStrength = useCallback(
    (strength: ChatResponseStrength) => {
      setChatResponseStrength(strength);
      if (!responseStrengthStorageKey) return;
      try {
        localStorage.setItem(responseStrengthStorageKey, strength);
      } catch {
        // The selected strength remains active in this tab when storage is unavailable.
      }
    },
    [responseStrengthStorageKey],
  );

  const localContextUsedTokens = useMemo(
    () => estimateLearnConversationContextTokens(visibleMessages),
    [visibleMessages],
  );

  const serverContextUsage =
    chatContextUsageState?.key === activeMessageStoreKey ? chatContextUsageState.usage : null;

  const displayedContextUsedTokens = Math.max(
    localContextUsedTokens,
    serverContextUsage?.usedTokens ?? 0,
  );

  const displayedContextLimitTokens =
    serverContextUsage?.limitTokens ?? COURSE_CONTEXT_TOKEN_BUDGET;

  const handleConversationScroll = useCallback(() => {
    const container = conversationScrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    conversationShouldStickToBottomRef.current = distanceFromBottom < 120;
  }, []);

  useEffect(() => {
    const container = conversationScrollContainerRef.current;
    if (!container || !conversationShouldStickToBottomRef.current) return;
    const frameId = window.requestAnimationFrame(() => {
      const current = conversationScrollContainerRef.current;
      if (!current || !conversationShouldStickToBottomRef.current) return;
      current.scrollTop = current.scrollHeight;
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [sending, visibleMessages]);

  const activeCourseBootKey = activeCourseId ? `${localUserId}:${activeCourseId}` : '';

  activeCourseBootKeyRef.current = activeCourseBootKey;

  const initialBootSettled = Boolean(
    activeCourseBootKey && initialBootSettledKey === activeCourseBootKey,
  );

  const conversationFallbackActive =
    conversationInteractive && Boolean(remoteConversationLoadError || remoteConversationSyncError);

  const sourceUploading = sourceUploadingCourseId === activeCourseId;

  const activeSourceUploadItems = useMemo(
    () => sourceUploadItems.filter((item) => item.courseId === activeCourseId),
    [activeCourseId, sourceUploadItems],
  );

  const activeCourseSourceUploads = useMemo(
    () => courseSourceUploads.filter((upload) => upload.courseId === activeCourseId),
    [activeCourseId, courseSourceUploads],
  );

  const composer = useChatComposer({
    searchParams,
    activeCourseId,
    localUserId,
    activeSessionId,
    activeMessageStoreKey,
    isTeacherCourseChat,
    setError,
  });
  const { composerAttachmentsBySessionRef } = composer;

  useConversationLifecycle({
    activeMessageStoreKey,
    activeCourseId,
    activeSessionId,
    localUserId,
    conversation,
  });

  useEffect(() => {
    problemsLoadStateRef.current = problemsLoadState;
  }, [problemsLoadState]);

  useEffect(() => {
    notebooksLoadStateRef.current = notebooksLoadState;
  }, [notebooksLoadState]);

  useEffect(() => {
    problemsHydrationWantedRef.current = problemsHydrationWanted;
  }, [problemsHydrationWanted]);

  useEffect(() => {
    notebooksHydrationWantedRef.current = notebooksHydrationWanted;
  }, [notebooksHydrationWanted]);

  useEffect(() => {
    if (
      !courseHydrated ||
      !urlCourseId ||
      storedCourseId !== urlCourseId ||
      !isUsefulCourseShellName(storedCourseName)
    ) {
      return;
    }
    setCourses((current) =>
      current.map((course) =>
        course.id === urlCourseId && isProvisionalCourseShell(course)
          ? {
              ...course,
              name: storedCourseName.trim(),
              avatarUrl: storedCourseAvatarUrl?.trim() || course.avatarUrl,
            }
          : course,
      ),
    );
  }, [courseHydrated, storedCourseAvatarUrl, storedCourseId, storedCourseName, urlCourseId]);

  const activeCourseCanLoadResources = Boolean(
    activeCourse &&
    initialBootSettled &&
    (!isProvisionalCourseShell(activeCourse) ||
      isUsefulCourseShellName(activeCourse.name) ||
      courseLoadError),
  );

  const firstResourceRoundReady = Boolean(
    activeCourse && courseContentStateRevision.startsWith(`${activeCourse.id}:`),
  );

  const syllabus = useSyllabus({
    rightRailView,
    calendarDialogOpen,
    calendarReferenceDate,
    activeCourseId,
    activeCourse,
    setRightRailView,
    setCalendarReferenceDate,
    notebooks,
  });
  const { syllabusEvents, isResearchCourse } = syllabus;

  const practice = usePractice({
    activeCourseId,
    localUserId,
    activeCourse,
    userId,
    notebooks,
    problems,
    setSnapshot,
    setProgressSelection,
    router,
  });
  const {
    refreshPracticeSessions,
    setPracticeSessions,
    setPracticePopupSessionId,
    setRecentPlans,
  } = practice;

  useEffect(() => {
    refreshPracticeSessions();
  }, [refreshPracticeSessions]);

  const hasActiveCourse = Boolean(activeCourse);

  const activeCourseIsOwner = canManageCourseContent && activeCourse?.accessRole !== 'enrolled';

  // Course chat attachments are ephemeral conversation inputs. Persisting a file into the
  // course belongs to the teacher course studio, never to the chat composer or chat library.
  const canUploadCourseContentFromChat = false;

  const coursePublishBlockReason = activeCourse
    ? getCoursePublishBlockReason(activeCourse, notebooks)
    : null;

  const publishableProblemCount = useMemo(
    () => problems.filter((problem) => problem.status === 'published').length,
    [problems],
  );

  const activeQuickPrompts = isTeacherCourseChat ? teacherQuickPrompts : studentCourseQuickPrompts;

  const modelOptions = useMemo(() => buildLearnModelOptions(providersConfig), [providersConfig]);

  const selectedModelValue = modelOptionValue(providerId, modelId);

  const selectedModel = useMemo(
    () =>
      modelOptions.find((option) => option.value === selectedModelValue) || {
        value: selectedModelValue,
        providerId,
        modelId,
        providerName: providerId,
        modelName: modelId || '未选择模型',
        vision: null,
      },
    [modelId, modelOptions, providerId, selectedModelValue],
  );

  const selectedKnownNoVision = selectedModel.vision === false;

  const openNotebookLibraryPanel = useCallback(() => {
    if (!activeCourse) return;
    router.push(`/course/${encodeURIComponent(activeCourse.id)}/resources`);
  }, [activeCourse, router]);

  const openNotebookFromProgress = useCallback(
    (notebook: StageListItem) => {
      if (!activeCourse) return;
      router.push(
        `/course/${encodeURIComponent(activeCourse.id)}/resources?notebookId=${encodeURIComponent(notebook.id)}`,
      );
    },
    [activeCourse, router],
  );

  const miniLectures = useMiniLectures({
    conversation,
    sourceUploadingCourseId,
    courseSourceUploads,
    activeCourse,
    providerId,
    modelId,
    localUserId,
    activeSessionId,
    activeCourseId,
    activeMessageStoreKey,
  });
  const {
    generateMiniLectureForMessage,
    activeMiniLectureDeck,
    miniLectureOpen,
    setMiniLectureOpen,
  } = miniLectures;

  const missingLearningSetup =
    Boolean(activeCourse) &&
    !isResearchCourse &&
    !snapshot?.progressKnown &&
    syllabusEvents.length === 0;

  useEffect(() => {
    setCourseSettingsOpen(false);
    if (!activeCourseId) return;
    setError(null);
    setProgressSelection('');
  }, [activeCourseId]);

  const navigation = useSessionNavigation({
    searchParams,
    activeCourseId,
    localUserId,
    composer,
    activeCourseIdRef,
    conversation,
    urlCourseId,
    urlSessionId,
    showLearnHomeDashboard,
    draftSessionId,
    router,
    activeSessionId,
    activeMessageStoreKey,
    conversationScrollContainerRef,
  });
  const { selectLearnSession, deleteLearnSession, loadMoreLearnSessions } = navigation;

  const switchCourse = useCallback(
    (courseId: string) => {
      const next = new URLSearchParams(searchParams.toString());
      next.set('courseId', courseId);
      next.delete('session');
      setSourceUploadDialogOpen(false);
      router.replace(`/learn?${next.toString()}`, { scroll: false });
    },
    [router, searchParams, setSourceUploadDialogOpen],
  );

  const handleCourseCreated = useCallback(async (courseId: string) => {
    completeWebOnboardingStep('course');
    setCoursesLoadState('loading');
    const items = await listCoursesOrThrow();
    setCourses(items);
    setCoursesLoadState('ready');
    setActiveCourseId((current) => {
      if (current && items.some((course) => course.id === current)) return current;
      if (items.some((course) => course.id === courseId)) return courseId;
      return items[0]?.id || null;
    });
  }, []);

  const handleCourseSettingsUpdated = useCallback(
    (updatedCourse: CourseRecord) => {
      setCourses((current) =>
        current.map((course) => (course.id === updatedCourse.id ? updatedCourse : course)),
      );
      upsertLearnCourseListCache(localUserId, updatedCourse);
      setCurrentCourse({
        id: updatedCourse.id,
        name: updatedCourse.name,
        avatarUrl: updatedCourse.avatarUrl,
      });
    },
    [localUserId, setCurrentCourse],
  );

  const handleCourseSettingsDeleted = useCallback(
    (courseId: string) => {
      courseAssetCacheRef.current.delete(courseId);
      clearCourseWorkspaceCache(courseId);
      removeLearnCourseFromListCache(localUserId, courseId);
      setSourceUploadItems((current) => current.filter((item) => item.courseId !== courseId));
      setCourses((current) => current.filter((course) => course.id !== courseId));
      setCourseSettingsOpen(false);
      setActiveCourseId(null);
      setCourseLoadError(null);
      clearCurrentCourse();
      router.replace('/learn', { scroll: false });
    },
    [clearCurrentCourse, localUserId, router],
  );

  const handlePublishActiveCourse = useCallback(async () => {
    if (!activeCourse || publishingCourse) return;
    if (!activeCourseIsOwner) {
      toast.error('已加入的课程由创建者维护，不能发布到商城');
      return;
    }
    if (coursePublishBlockReason) {
      toast.error(coursePublishBlockReason);
      return;
    }

    setPublishingCourse(true);
    try {
      const updatedCourse = await updateCourse(activeCourse.id, {
        name: activeCourse.name,
        description: activeCourse.description ?? '',
        language: activeCourse.language,
        tags: activeCourse.tags,
        purpose: activeCourse.purpose,
        university: activeCourse.university,
        courseCode: activeCourse.courseCode,
        avatarUrl: activeCourse.avatarUrl,
        listedInCourseStore: true,
        coursePriceCents: activeCourse.coursePriceCents ?? 0,
      });
      setCourses((current) =>
        current.map((course) => (course.id === updatedCourse.id ? updatedCourse : course)),
      );
      setPublishDialogOpen(false);
      toast.success('已发布到课程商城：题库和公开课程记忆已同步，源文件和私人内容不会发布。');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '课程发布失败');
    } finally {
      setPublishingCourse(false);
    }
  }, [activeCourse, activeCourseIsOwner, coursePublishBlockReason, publishingCourse]);

  const persistLeftRailCollapsed = useCallback((collapsed: boolean) => {
    setLeftRailCollapsed(collapsed);
    try {
      localStorage.setItem(LEARN_LEFT_RAIL_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      /* localStorage may be unavailable */
    }
  }, []);

  const persistRightRailCollapsed = useCallback((collapsed: boolean) => {
    setRightRailCollapsed(collapsed);
    try {
      localStorage.setItem(LEARN_RIGHT_RAIL_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      /* localStorage may be unavailable */
    }
  }, []);

  useConversationSync({
    activeCourseId,
    urlCourseId,
    conversation,
    setInitialBootSettledKey,
    localUserId,
    activeSessionId,
    navigation,
    draftSessionId,
    urlSessionId,
    composerAttachmentsBySessionRef,
    uiPreviewMode,
    teacherChatMode,
    activeCourseBootKey,
    hydrated,
    isLoggedIn,
    requests,
    activeCourseIdRef,
    firstResourceRoundReady,
    activeMessageStoreKey,
    initialBootSettled,
  });

  useEffect(() => {
    if (previewLearnHome) {
      setCourses([]);
      setCoursesLoadState('ready');
      setActiveCourseId(null);
      return;
    }
    if (!hydrated) return;
    if (!isLoggedIn && !uiPreviewMode) {
      router.replace('/speedup/signed-out?role=student');
      return;
    }
    if (uiPreviewMode && urlCourseId) {
      const previewCourse =
        findLocalDemoTeacherHomeCourse(urlCourseId) ??
        LEARN_HOME_PREVIEW_COURSES.find((course) => course.id === urlCourseId) ??
        courseShellFromUrl(urlCourseId, {
          id: urlCourseId,
          name: urlCourseId.replace(/^demo-|^preview-/, '').toUpperCase(),
          avatarUrl: undefined,
        });
      setCourses([previewCourse]);
      setActiveCourseId(urlCourseId);
      setCoursesLoadState('ready');
      setCourseLoadError(null);
      return;
    }
    let alive = true;
    if (urlCourseId && unavailableCourseId === urlCourseId) {
      setCourses((current) => current.filter((course) => course.id !== urlCourseId));
      setActiveCourseId((current) => (current === urlCourseId ? null : current));
      setCoursesLoadState('ready');
      return () => {
        alive = false;
      };
    }
    setCourseLoadError(null);
    const cachedCourses = readLearnCourseListCache(localUserId, { allowStale: true });
    const cachedCourseList = urlCourseId
      ? cachedCourses?.filter((course) => course.id === urlCourseId)
      : cachedCourses;
    if (urlCourseId) {
      const storedCourseHint = useCurrentCourseStore.getState();
      setCourses(
        cachedCourseList?.length
          ? cachedCourseList
          : [
              courseShellFromUrl(urlCourseId, {
                id: storedCourseHint.id,
                name: storedCourseHint.name,
                avatarUrl: storedCourseHint.avatarUrl,
              }),
            ],
      );
      setActiveCourseId(urlCourseId);
      setCoursesLoadState('ready');
    } else {
      setCoursesLoadState('loading');
      if (cachedCourseList?.length) {
        setCourses(cachedCourseList);
        setCoursesLoadState('ready');
      }
    }
    if (debugNoCourses) {
      setCourses([]);
      setCoursesLoadState('ready');
      return () => {
        alive = false;
      };
    }
    // `switchCourse` updates the optimistic active shell before the router
    // commits its query string. Never pair that new boot key with the previous
    // URL course's request; the next render starts the correctly matched read.
    if (urlCourseId && activeCourseId !== urlCourseId) {
      return () => {
        alive = false;
      };
    }
    const bootKey = activeCourseBootKey;
    if (urlCourseId && !bootKey) {
      return () => {
        alive = false;
      };
    }
    if (urlCourseId) setInitialBootSettledKey('');
    const controller = new AbortController();
    const courseRequest = urlCourseId
      ? enqueueInitialLearnBootRequest({
          key: bootKey,
          request: () =>
            getCourseOrThrow(urlCourseId, { signal: controller.signal }).then((course) => [course]),
        })
      : listCoursesOrThrow({ signal: controller.signal });
    courseRequest
      .then((items) => {
        if (!alive) return;
        if (items.length === 0 && cachedCourseList?.length) {
          setCoursesLoadState('ready');
          return;
        }
        if (urlCourseId && items[0]) {
          setUnavailableCourseId((current) => (current === urlCourseId ? null : current));
          const nextCachedCourses = [
            items[0],
            ...(cachedCourses || []).filter((course) => course.id !== items[0].id),
          ];
          writeLearnCourseListCache(localUserId, nextCachedCourses);
        } else if (!urlCourseId) {
          writeLearnCourseListCache(localUserId, items);
        }
        setCourses(items);
        setCoursesLoadState('ready');
      })
      .catch((err) => {
        if (
          !alive ||
          controller.signal.aborted ||
          (urlCourseId && activeCourseBootKeyRef.current !== bootKey)
        ) {
          return;
        }
        const reason = err instanceof Error ? err.message : '课程加载失败';
        const accessUnavailable =
          err instanceof BackendApiError && (err.status === 403 || err.status === 404);
        if (accessUnavailable) {
          setUnavailableCourseId(urlCourseId || null);
          setCourses((current) => current.filter((course) => course.id !== urlCourseId));
          setCourseLoadError(reason);
          setCoursesLoadState('ready');
          return;
        }
        if (urlCourseId) {
          setCoursesLoadState('ready');
          setCourseLoadError(
            cachedCourseList?.length
              ? `课程刷新失败，当前显示缓存数据：${reason}`
              : `课程详情暂时不可用，学习空间已先打开：${reason}`,
          );
          return;
        }
        if (cachedCourseList?.length) {
          setCoursesLoadState('ready');
          setCourseLoadError(`课程刷新失败，当前显示缓存数据：${reason}`);
          return;
        }
        setCoursesLoadState('error');
        setCourseLoadError(reason);
      })
      .finally(() => {
        if (alive && urlCourseId && bootKey && activeCourseBootKeyRef.current === bootKey) {
          setInitialBootSettledKey(bootKey);
        }
      });
    return () => {
      alive = false;
      controller.abort(new DOMException('课程已切换', 'AbortError'));
    };
  }, [
    activeCourseId,
    activeCourseBootKey,
    courseLoadAttempt,
    debugNoCourses,
    enqueueInitialLearnBootRequest,
    hydrated,
    isLoggedIn,
    localUserId,
    previewLearnHome,
    router,
    setCurrentCourse,
    uiPreviewMode,
    unavailableCourseId,
    urlCourseId,
  ]);

  useEffect(() => {
    setUnavailableCourseId((current) => (current && current !== urlCourseId ? null : current));
  }, [urlCourseId]);

  useEffect(() => {
    if (previewLearnHome) {
      setActiveCourseId(null);
      return;
    }
    if (coursesLoadState !== 'ready') return;
    if (showLearnHomeDashboard) {
      setActiveCourseId((current) => (current === null ? current : null));
      return;
    }
    if (debugNoCourses) {
      setActiveCourseId((current) => (current === null ? current : null));
      return;
    }
    const nextCourseId =
      urlCourseId && courses.some((course) => course.id === urlCourseId) ? urlCourseId : null;
    setActiveCourseId((current) => (current === nextCourseId ? current : nextCourseId));
  }, [
    courses,
    coursesLoadState,
    debugNoCourses,
    previewLearnHome,
    showLearnHomeDashboard,
    urlCourseId,
  ]);

  useEffect(() => {
    if (!activeCourse) {
      clearCurrentCourse();
      setCourseSourceUploads([]);
      setPublishableMemoryCount(null);
      setPracticeSessions([]);
      setPracticePopupSessionId(null);
      setNotebooks([]);
      setProblems([]);
      setSnapshot(null);
      setProblemsHydrationWanted(false);
      setNotebooksHydrationWanted(false);
      setNotebooksLoadState(emptyResourceLoadState());
      setProblemsLoadState(emptyResourceLoadState());
      setSourcesLoadState(emptyResourceLoadState());
      problemHydrationAbortRef.current?.abort();
      notebookHydrationAbortRef.current?.abort();
      problemHydrationAbortRef.current = null;
      notebookHydrationAbortRef.current = null;
      problemLoadPromiseRef.current = null;
      notebookLoadPromiseRef.current = null;
      return;
    }
    if (!isProvisionalCourseShell(activeCourse) || isUsefulCourseShellName(activeCourse.name)) {
      setCurrentCourse({
        id: activeCourse.id,
        name: activeCourse.name,
        avatarUrl: activeCourse.avatarUrl,
      });
    }
    const courseId = activeCourse.id;
    const localCourseUserId = userId || 'anonymous';
    const cachedAssets = courseAssetCacheRef.current.get(courseId);
    const cachedSources = cachedAssets?.sourceUploads ?? [];
    const cachedNotebooks = cachedAssets?.notebooks ?? [];
    const cachedProblems = cachedAssets?.problems ?? [];

    setError(null);
    setSourceLibraryTextCache({});
    setCourseSourceUploads(cachedSources);
    setNotebooks(cachedNotebooks);
    setProblems(cachedProblems);
    setProblemsHydrationWanted(false);
    setNotebooksHydrationWanted(false);
    // Chat page only needs lightweight content-state for status. Full lists stay
    // deferred until practice / publish / explicit hydration asks for them.
    setNotebooksLoadState(
      cachedAssets?.notebooks
        ? settledResourceLoadState({ courseId, itemCount: cachedNotebooks.length })
        : emptyResourceLoadState(),
    );
    setProblemsLoadState(
      cachedAssets?.problems
        ? settledResourceLoadState({ courseId, itemCount: cachedProblems.length })
        : emptyResourceLoadState(),
    );
    setSourcesLoadState(
      cachedAssets?.sourceUploads
        ? settledResourceLoadState({ courseId, itemCount: cachedSources.length })
        : emptyResourceLoadState(),
    );
    const localState = loadLearnerCourseState({ userId: localCourseUserId, courseId });
    const initialSnapshot = summarizeLearnerCourseState({
      state: localState,
      notebooks: cachedNotebooks,
      problems: cachedProblems,
    });
    setSnapshot(initialSnapshot);
    setProgressSelection(progressSelectionFromSnapshot(initialSnapshot));

    const deletedPlanIds = readDeletedPracticePlanIds(localCourseUserId, courseId);
    const localPlans = visiblePracticePlans(
      listPracticePlans(localCourseUserId, courseId),
      deletedPlanIds,
    );
    setRecentPlans(localPlans.slice(0, 4));
    setPracticeSessions(listPracticeSessions(localCourseUserId, courseId));
  }, [
    activeCourse,
    clearCurrentCourse,
    setCurrentCourse,
    userId,
    setPracticePopupSessionId,
    setPracticeSessions,
    setRecentPlans,
    setSourceLibraryTextCache,
  ]);

  useEffect(() => {
    if (!activeCourse || !firstResourceRoundReady) return;
    let alive = true;
    const courseId = activeCourse.id;
    const localCourseUserId = userId || 'anonymous';
    const deletedPlanIds = readDeletedPracticePlanIds(localCourseUserId, courseId);
    const localPlans = visiblePracticePlans(
      listPracticePlans(localCourseUserId, courseId),
      deletedPlanIds,
    );
    void enqueueDeferredLearnDataRequest({
      courseId,
      request: () => listRemotePracticePlans(courseId),
    })
      .then((remotePlans) => {
        if (!alive) return;
        const nextDeletedPlanIds = readDeletedPracticePlanIds(localCourseUserId, courseId);
        const visibleRemotePlans = visiblePracticePlans(remotePlans, nextDeletedPlanIds);
        visibleRemotePlans.forEach(savePracticePlan);
        setRecentPlans(
          mergePlans(
            visiblePracticePlans(localPlans, nextDeletedPlanIds),
            visibleRemotePlans,
          ).slice(0, 4),
        );
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [
    activeCourse,
    enqueueDeferredLearnDataRequest,
    firstResourceRoundReady,
    userId,
    setRecentPlans,
  ]);

  const hydrateCourseProblems = useCallback(
    async (courseId: string): Promise<CourseProblemClientSummary[]> => {
      if (problemLoadPromiseRef.current?.courseId === courseId) {
        return problemLoadPromiseRef.current.promise;
      }
      const cachedProblems = courseAssetCacheRef.current.get(courseId)?.problems;
      const controller = new AbortController();
      problemHydrationAbortRef.current?.abort();
      problemHydrationAbortRef.current = controller;
      setProblems(cachedProblems ?? []);
      setProblemsLoadState(
        loadingResourceLoadState({ courseId, usingCachedData: Boolean(cachedProblems) }),
      );

      const loadPromise = enqueueCourseResourceRequest({
        courseId,
        kind: 'problems',
        signal: controller.signal,
        request: () =>
          listCourseProblemSummaries(courseId, {
            lean: true,
            signal: controller.signal,
            timeoutMs: COURSE_RESOURCE_TIMEOUT_MS,
          }),
      })
        .then((nextProblems) => {
          if (controller.signal.aborted || activeCourseIdRef.current !== courseId) {
            return nextProblems;
          }
          courseAssetCacheRef.current.set(courseId, {
            ...(courseAssetCacheRef.current.get(courseId) ?? {}),
            problems: nextProblems,
          });
          clearCourseContentRepairRetry(courseId, 'problems');
          setProblems(nextProblems);
          setProblemsLoadState(
            settledResourceLoadState({ courseId, itemCount: nextProblems.length }),
          );
          const currentNotebooks = courseAssetCacheRef.current.get(courseId)?.notebooks ?? [];
          const currentState = loadLearnerCourseState({
            userId: userId || 'anonymous',
            courseId,
          });
          const nextSnapshot = summarizeLearnerCourseState({
            state: currentState,
            notebooks: currentNotebooks,
            problems: nextProblems,
          });
          setSnapshot(nextSnapshot);
          setProgressSelection(progressSelectionFromSnapshot(nextSnapshot));
          return nextProblems;
        })
        .catch((err) => {
          if (controller.signal.aborted || activeCourseIdRef.current !== courseId) {
            throw err;
          }
          setProblemsLoadState(
            failedResourceLoadState({
              courseId,
              error: err,
              usingCachedData: Boolean(cachedProblems),
            }),
          );
          scheduleCourseContentRepairRetry(courseId, 'problems');
          throw err;
        })
        .finally(() => {
          if (problemLoadPromiseRef.current?.promise === loadPromise) {
            problemLoadPromiseRef.current = null;
          }
        });

      problemLoadPromiseRef.current = { courseId, promise: loadPromise };
      return loadPromise;
    },
    [
      clearCourseContentRepairRetry,
      enqueueCourseResourceRequest,
      scheduleCourseContentRepairRetry,
      userId,
    ],
  );

  const hydrateCourseNotebooks = useCallback(
    async (courseId: string): Promise<StageListItem[]> => {
      if (notebookLoadPromiseRef.current?.courseId === courseId) {
        return notebookLoadPromiseRef.current.promise;
      }
      const cachedNotebooks = courseAssetCacheRef.current.get(courseId)?.notebooks;
      const controller = new AbortController();
      notebookHydrationAbortRef.current?.abort();
      notebookHydrationAbortRef.current = controller;
      setNotebooks(cachedNotebooks ?? []);
      setNotebooksLoadState(
        loadingResourceLoadState({ courseId, usingCachedData: Boolean(cachedNotebooks) }),
      );

      const loadPromise = enqueueCourseResourceRequest({
        courseId,
        kind: 'notebooks',
        signal: controller.signal,
        request: () =>
          listStagesByCourseOrThrow(courseId, {
            signal: controller.signal,
            timeoutMs: COURSE_RESOURCE_TIMEOUT_MS,
          }),
      })
        .then((nextNotebooks) => {
          if (controller.signal.aborted || activeCourseIdRef.current !== courseId) {
            return nextNotebooks;
          }
          courseAssetCacheRef.current.set(courseId, {
            ...(courseAssetCacheRef.current.get(courseId) ?? {}),
            notebooks: nextNotebooks,
          });
          clearCourseContentRepairRetry(courseId, 'notebooks');
          setNotebooks(nextNotebooks);
          setNotebooksLoadState(
            settledResourceLoadState({ courseId, itemCount: nextNotebooks.length }),
          );

          const currentProblems = courseAssetCacheRef.current.get(courseId)?.problems ?? [];
          const course = courses.find((item) => item.id === courseId) ?? activeCourse;
          if (course) {
            const seeded = seedLearnerCourseStateFromCourse({
              userId: userId || 'anonymous',
              course,
              notebooks: nextNotebooks,
              problems: currentProblems,
            });
            const nextSnapshot = summarizeLearnerCourseState({
              state: seeded,
              notebooks: nextNotebooks,
              problems: currentProblems,
            });
            setSnapshot(nextSnapshot);
            setProgressSelection(progressSelectionFromSnapshot(nextSnapshot));
          }
          return nextNotebooks;
        })
        .catch((err) => {
          if (controller.signal.aborted || activeCourseIdRef.current !== courseId) {
            throw err;
          }
          setNotebooksLoadState(
            failedResourceLoadState({
              courseId,
              error: err,
              usingCachedData: Boolean(cachedNotebooks),
            }),
          );
          scheduleCourseContentRepairRetry(courseId, 'notebooks');
          throw err;
        })
        .finally(() => {
          if (notebookLoadPromiseRef.current?.promise === loadPromise) {
            notebookLoadPromiseRef.current = null;
          }
        });

      notebookLoadPromiseRef.current = { courseId, promise: loadPromise };
      return loadPromise;
    },
    [
      activeCourse,
      clearCourseContentRepairRetry,
      courses,
      enqueueCourseResourceRequest,
      scheduleCourseContentRepairRetry,
      userId,
    ],
  );

  const ensureProblemsLoaded = useCallback(async (): Promise<CourseProblemClientSummary[]> => {
    if (!activeCourse || !activeCourseCanLoadResources) return problems;
    const courseId = activeCourse.id;
    setProblemsHydrationWanted(true);
    const state = problemsLoadStateRef.current;
    if (
      state.courseId === courseId &&
      (state.status === 'ready' || state.status === 'empty') &&
      !problemLoadPromiseRef.current
    ) {
      return courseAssetCacheRef.current.get(courseId)?.problems ?? problems;
    }
    try {
      return await hydrateCourseProblems(courseId);
    } catch {
      return courseAssetCacheRef.current.get(courseId)?.problems ?? problems;
    }
  }, [activeCourse, activeCourseCanLoadResources, hydrateCourseProblems, problems]);

  const ensureNotebooksLoaded = useCallback(async (): Promise<StageListItem[]> => {
    if (!activeCourse || !activeCourseCanLoadResources) return notebooks;
    const courseId = activeCourse.id;
    setNotebooksHydrationWanted(true);
    const state = notebooksLoadStateRef.current;
    if (
      state.courseId === courseId &&
      (state.status === 'ready' || state.status === 'empty') &&
      !notebookLoadPromiseRef.current
    ) {
      return courseAssetCacheRef.current.get(courseId)?.notebooks ?? notebooks;
    }
    try {
      return await hydrateCourseNotebooks(courseId);
    } catch {
      return courseAssetCacheRef.current.get(courseId)?.notebooks ?? notebooks;
    }
  }, [activeCourse, activeCourseCanLoadResources, hydrateCourseNotebooks, notebooks]);

  useEffect(() => {
    if (!activeCourse || !activeCourseCanLoadResources || !problemsHydrationWanted) return;
    if (resourceLoadAttempts.problems === 0) return;
    void hydrateCourseProblems(activeCourse.id).catch(() => undefined);
  }, [
    activeCourse,
    activeCourseCanLoadResources,
    hydrateCourseProblems,
    problemsHydrationWanted,
    resourceLoadAttempts.problems,
  ]);

  useEffect(() => {
    if (!activeCourse || !activeCourseCanLoadResources || !notebooksHydrationWanted) return;
    if (resourceLoadAttempts.notebooks === 0) return;
    void hydrateCourseNotebooks(activeCourse.id).catch(() => undefined);
  }, [
    activeCourse,
    activeCourseCanLoadResources,
    hydrateCourseNotebooks,
    notebooksHydrationWanted,
    resourceLoadAttempts.notebooks,
  ]);

  useEffect(() => {
    if (!activeCourse || !firstResourceRoundReady) return;
    let alive = true;
    const courseId = activeCourse.id;
    void enqueueDeferredLearnDataRequest({
      courseId,
      request: () => loadRemoteLearnerCourseState(courseId),
    })
      .then((remoteState) => {
        if (!alive || activeCourseIdRef.current !== courseId) return;
        const localState = loadLearnerCourseState({
          userId: userId || 'anonymous',
          courseId,
        });
        if (
          remoteState &&
          (localState.progressCheckpoint?.source !== 'student' ||
            remoteState.updatedAt >= localState.updatedAt)
        ) {
          saveLearnerCourseState(remoteState);
        } else if (localState.progressCheckpoint?.source === 'student') {
          progressSavePromiseRef.current = {
            courseId,
            promise: saveRemoteLearnerCourseState(localState),
          };
        }
        const mergedState = seedLearnerCourseStateFromCourse({
          userId: userId || 'anonymous',
          course: activeCourse,
          notebooks,
          problems,
        });
        const mergedSnapshot = summarizeLearnerCourseState({
          state: mergedState,
          notebooks,
          problems,
        });
        setSnapshot(mergedSnapshot);
        setProgressSelection(progressSelectionFromSnapshot(mergedSnapshot));
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [
    activeCourse,
    enqueueDeferredLearnDataRequest,
    firstResourceRoundReady,
    notebooks,
    problems,
    userId,
  ]);

  useEffect(() => {
    if (!publishDialogOpen || !activeCourse || !activeCourseCanLoadResources) return;
    void ensureNotebooksLoaded();
    void ensureProblemsLoaded();
  }, [
    activeCourse,
    activeCourseCanLoadResources,
    ensureNotebooksLoaded,
    ensureProblemsLoaded,
    publishDialogOpen,
  ]);

  useEffect(() => {
    if (!sourceUploadPanelOpen || !activeCourse || !activeCourseCanLoadResources) return;
    // Source library also lists notebooks not backed by an upload.
    void ensureNotebooksLoaded();
  }, [activeCourse, activeCourseCanLoadResources, ensureNotebooksLoaded, sourceUploadPanelOpen]);

  useEffect(() => {
    if (!notebookLibraryPanelOpen || !activeCourse || !activeCourseCanLoadResources) return;
    void ensureNotebooksLoaded();
  }, [activeCourse, activeCourseCanLoadResources, ensureNotebooksLoaded, notebookLibraryPanelOpen]);

  useEffect(() => {
    if (rightRailView !== 'overview' || !activeCourse || !activeCourseCanLoadResources) return;
    void ensureNotebooksLoaded();
  }, [activeCourse, activeCourseCanLoadResources, ensureNotebooksLoaded, rightRailView]);

  useEffect(() => {
    if (!activeCourse || !activeCourseCanLoadResources || !sourceUploadPanelOpen) return;
    const courseId = activeCourse.id;
    const cachedSources = courseAssetCacheRef.current
      .get(courseId)
      ?.sourceUploads?.filter((upload) => upload.courseId === courseId);
    const controller = new AbortController();
    let alive = true;
    setCourseSourceUploads(cachedSources ?? []);
    setSourcesLoadState(
      loadingResourceLoadState({ courseId, usingCachedData: Boolean(cachedSources) }),
    );

    void enqueueCourseResourceRequest({
      courseId,
      kind: 'sources',
      signal: controller.signal,
      request: () =>
        listCourseSourceUploads(courseId, {
          // The popup grid only needs catalog metadata. Notebook/source text is
          // fetched by the selected-tile effect after the user opens one item.
          includeText: false,
          includeArtifacts: false,
          signal: controller.signal,
          timeoutMs: COURSE_SOURCE_TIMEOUT_MS,
        }),
    })
      .then((loadedSources) => {
        if (!alive) return;
        const nextSources = loadedSources.filter((upload) => upload.courseId === courseId);
        courseAssetCacheRef.current.set(courseId, {
          ...(courseAssetCacheRef.current.get(courseId) ?? {}),
          sourceUploads: nextSources,
        });
        clearCourseContentRepairRetry(courseId, 'sources');
        setCourseSourceUploads(nextSources);
        setSourcesLoadState(settledResourceLoadState({ courseId, itemCount: nextSources.length }));
      })
      .catch((err) => {
        if (!alive || controller.signal.aborted) return;
        setSourcesLoadState(
          failedResourceLoadState({
            courseId,
            error: err,
            usingCachedData: Boolean(cachedSources),
          }),
        );
        scheduleCourseContentRepairRetry(courseId, 'sources');
      });

    return () => {
      alive = false;
      controller.abort(new DOMException('课程已切换', 'AbortError'));
    };
  }, [
    activeCourse,
    activeCourseCanLoadResources,
    clearCourseContentRepairRetry,
    enqueueCourseResourceRequest,
    resourceLoadAttempts.sources,
    scheduleCourseContentRepairRetry,
    sourceUploadPanelOpen,
    userId,
  ]);

  useCourseContentWatch({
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
  });

  useSourceUploadTracking({
    activeCourse,
    activeSourceUploadItems,
    activeCourseSourceUploads,
    setSourceUploadItems,
    requests,
  });

  useEffect(() => {
    if (
      !activeCourse ||
      !activeCourseIsOwner ||
      !firstResourceRoundReady ||
      (!publishDialogOpen && !memoryActivityDialogOpen)
    ) {
      setPublishableMemoryCount(null);
      return;
    }
    let alive = true;
    void enqueueDeferredLearnDataRequest({
      courseId: activeCourse.id,
      request: () => listStudyMemoryRecords({ targetType: 'course', targetId: activeCourse.id }),
    })
      .catch(() => [])
      .then((courseMemories) => {
        if (!alive) return;
        setPublishableMemoryCount(
          courseMemories.filter((memory) => memory.scope === 'public' && memory.status === 'active')
            .length,
        );
      });
    return () => {
      alive = false;
    };
  }, [
    activeCourse,
    activeCourseIsOwner,
    enqueueDeferredLearnDataRequest,
    firstResourceRoundReady,
    memoryActivityDialogOpen,
    publishDialogOpen,
  ]);

  const { handleLearnUploadFiles } = useSourceUploads({
    setSourceUploadItems,
    canUploadCourseContentFromChat,
    setError,
    activeCourse,
    conversation,
    sourceUploadingCourseId,
    openSourceUploadPanel,
    activeSourceUploadItems,
    activeCourseSourceUploads,
    setSourceUploadingCourseId,
    providerId,
    modelId,
    requests,
  });

  const {
    calendarDays,
    calendarMonthLabel,
    statusCalendarActivities,
    removeStatusCalendarActivity,
    startStatusCalendarActivity,
  } = useCalendarActivities({
    calendarReferenceDate,
    practice,
    syllabus,
    activeCourseId,
    localUserId,
    conversation,
    setRightRailCollapsed,
    setRightRailView,
    setCalendarReferenceDate,
    activeCourse,
    userName,
    chatTeachingMode,
    chatResponseStrength,
  });

  const learningActions = useLearningActions({
    activeCourseId,
    activeSessionId,
    conversation,
    activeCourse,
    calendarReferenceDate,
    syllabus,
    setRightRailCollapsed,
    setRightRailView,
    setCalendarDialogOpen,
    setCalendarReferenceDate,
    statusCalendarActivities,
    startStatusCalendarActivity,
    providerId,
    modelId,
    generateMiniLectureForMessage,
    localUserId,
    setSnapshot,
    notebooks,
    problems,
  });

  const progress = useCourseProgress({
    activeCourse,
    userId,
    notebooks,
    problems,
    setSnapshot,
    setProgressSelection,
    progressSavePromiseRef,
    activeCourseIdRef,
    setError,
    conversation,
    practice,
    syllabusEvents,
    activeSessionId,
    problemsLoadState,
    ensureProblemsLoaded,
    userName,
    chatTeachingMode,
    chatResponseStrength,
  });
  const { addProgressRequestMessage, updateLearningPosition } = progress;

  const chat = useSendMessage({
    conversation,
    composer,
    attachedProblem,
    activeCourse,
    problemCarryFloorRef,
    sourceUploading,
    activeMessageStoreKey,
    setError,
    uiPreviewMode,
    selectedKnownNoVision,
    activeCourseIdRef,
    isTeacherCourseChat,
    localUserId,
    activeSessionId,
    userName,
    chatTeachingMode,
    chatResponseStrength,
    setChatContextUsageState,
    practice,
    setAttachedProblem,
  });
  const { handleProblemChatHandoff } = chat;

  const sourceLibrary = useSourceLibrary({
    activeCourseSourceUploads,
    notebooks,
    activeCourseId,
    activeSourceUploadItems,
    sourcesLoadState,
    notebooksHydrationWanted,
    notebooksLoadState,
    libraryState,
    activeCourse,
    activeCourseIsOwner,
    setCourseSourceUploads,
    courseAssetCacheRef,
    requests,
  });

  const notebookLibrary = useNotebookLibrary({
    notebooks,
    activeCourseId,
    notebookLibraryPanelOpen,
  });

  const requestedCourseExists = Boolean(
    urlCourseId && courses.some((course) => course.id === urlCourseId),
  );

  const resolvingActiveCourse =
    coursesLoadState === 'ready' && requestedCourseExists && !activeCourse;

  const requestedCourseUnavailable =
    coursesLoadState === 'ready' && Boolean(urlCourseId) && !requestedCourseExists;

  const remoteConversationError = remoteConversationLoadError || remoteConversationSyncError;

  const courseSurfaceStatus: LearnSurfaceStatusItem = courseLoadError
    ? {
        key: 'course',
        label: '课程',
        status: activeCourse && isUsefulCourseShellName(activeCourse.name) ? 'local' : 'error',
        statusLabel:
          activeCourse && isUsefulCourseShellName(activeCourse.name) ? '缓存可用' : '加载失败',
        detail: courseLoadError,
      }
    : isProvisionalCourseShell(activeCourse)
      ? {
          key: 'course',
          label: '课程',
          status: 'loading',
          statusLabel: '信息同步中',
        }
      : {
          key: 'course',
          label: '课程',
          status: 'ready',
          statusLabel: '已就绪',
        };

  const conversationSurfaceStatus: LearnSurfaceStatusItem = !conversationInteractive
    ? {
        key: 'conversation',
        label: '对话',
        status: 'loading',
        statusLabel: '会话加载中',
      }
    : remoteConversationError
      ? {
          key: 'conversation',
          label: '对话',
          status: 'error',
          statusLabel: '同步异常',
          detail: remoteConversationError,
        }
      : remoteConversationReadyKey === activeMessageStoreKey
        ? {
            key: 'conversation',
            label: '对话',
            status: 'ready',
            statusLabel: '已同步',
          }
        : {
            key: 'conversation',
            label: '对话',
            status: 'loading',
            statusLabel: '云同步中',
          };

  const activeCourseContentState =
    activeCourse?.id && courseContentStateRevision.startsWith(`${activeCourse.id}:`)
      ? courseContentStateRef.current.get(activeCourse.id)
      : null;

  const contentStateReady = Boolean(activeCourseContentState);

  const notebookSurfaceStatus: LearnSurfaceStatusItem = {
    key: 'notebooks',
    label: '笔记本',
    ...resourceSurfaceStatusFromContentOrList({
      activeCourseId,
      listState: notebooksLoadState,
      content: activeCourseContentState?.notebooks,
      contentReady: contentStateReady,
      listHydrationWanted: notebooksHydrationWanted,
      deferredWhenListIdle: true,
    }),
  };

  const problemSurfaceStatus: LearnSurfaceStatusItem = {
    key: 'problems',
    label: '题库',
    ...resourceSurfaceStatusFromContentOrList({
      activeCourseId,
      listState: problemsLoadState,
      content: activeCourseContentState?.problems,
      contentReady: contentStateReady,
      listHydrationWanted: problemsHydrationWanted,
      deferredWhenListIdle: true,
    }),
  };

  const learnSurfaceStatusItems: LearnSurfaceStatusItem[] = [
    courseSurfaceStatus,
    conversationSurfaceStatus,
    notebookSurfaceStatus,
    problemSurfaceStatus,
    isTeacherCourseChat
      ? {
          key: 'teacher-agent',
          label: '智能体',
          status: 'ready',
          statusLabel: '教师只读模式',
          detail: '只读取笔记本和 Hard Rule，不读取题库，也不写入学生学习状态。',
        }
      : {
          key: 'student-agent',
          label: '智能体',
          status: 'ready',
          statusLabel: 'Agent 已就绪',
          detail: '只读取当前进度开放的笔记本和 Hard Rule；日历变更必须经你确认。',
        },
  ];

  void learnSurfaceStatusItems;

  const activeCourseContentWatchError =
    courseContentWatchError && courseContentWatchError.courseId === activeCourse?.id
      ? courseContentWatchError.message
      : null;

  const resourceErrorItems = [{ label: '笔记本', state: notebooksLoadState }].filter(
    (item): item is { label: string; state: ResourceLoadState & { error: string } } =>
      item.state.status === 'error' && Boolean(item.state.error),
  );

  const hasCourseSyncError = Boolean(
    activeCourse &&
    (courseLoadError ||
      remoteConversationError ||
      activeCourseContentWatchError ||
      resourceErrorItems.length > 0),
  );

  const courseSyncUsesLocalFallback = Boolean(
    activeCourse &&
    conversationFallbackActive &&
    !courseLoadError &&
    !activeCourseContentWatchError &&
    resourceErrorItems.length === 0,
  );

  const courseSyncErrorTitle = [
    courseLoadError,
    remoteConversationError,
    activeCourseContentWatchError ? `课程内容监听：${activeCourseContentWatchError}` : null,
    ...resourceErrorItems.map((item) => `${item.label}：${item.state.error}`),
  ]
    .filter(Boolean)
    .join('\n');

  const retryFailedCourseContent = () => {
    if (courseLoadError) {
      setUnavailableCourseId(null);
      setCourseLoadAttempt((current) => current + 1);
    }
    if (remoteConversationLoadError) {
      setRemoteConversationLoadAttempt((current) => current + 1);
    } else if (remoteConversationSyncError) {
      setRemoteConversationSyncAttempt((current) => current + 1);
    }
    if (notebooksLoadState.status === 'error') retryCourseResource('notebooks');
    if (activeCourseContentWatchError) {
      setCourseContentWatchAttempt((current) => current + 1);
    }
  };

  if (
    !showLearnHomeDashboard &&
    (!hydrated ||
      coursesLoadState === 'idle' ||
      coursesLoadState === 'loading' ||
      resolvingActiveCourse)
  ) {
    return <LearnPageShellSkeleton loadingLabel="正在加载当前课程与会话…" />;
  }

  if (!showLearnHomeDashboard && coursesLoadState === 'error') {
    return (
      <LearnPageShellSkeleton
        error={courseLoadError || '课程加载失败，服务端没有返回可用的错误原因。'}
        onRetry={() => {
          setUnavailableCourseId(null);
          setCourseLoadAttempt((current) => current + 1);
        }}
      />
    );
  }

  if (requestedCourseUnavailable) {
    return (
      <div className="grid h-full min-h-[70dvh] place-items-center bg-slate-50 px-6 text-center dark:bg-slate-950">
        <div className="max-w-sm">
          <BookOpenCheck className="mx-auto size-8 text-slate-400" strokeWidth={1.6} />
          <h1 className="mt-4 text-lg font-semibold text-slate-950 dark:text-slate-50">
            {unavailableCourseId === urlCourseId ? '课程权限已关闭' : '无法打开这门课程'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
            {courseLoadError ||
              '这门课程不存在，或当前账号没有访问权限。学习空间不会改为展示其他课程。'}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-5 rounded-full px-5"
            onClick={() => {
              setUnavailableCourseId(null);
              setCourseLoadAttempt((current) => current + 1);
            }}
          >
            <RefreshCw className="size-4" />
            重试
          </Button>
          <Button asChild className="mt-5 rounded-full px-5">
            <Link href="/learn">返回课程首页</Link>
          </Button>
        </div>
      </div>
    );
  }

  const practicePopupDialog = (
    <PracticeDialog practice={practice} handleProblemChatHandoff={handleProblemChatHandoff} />
  );

  const syllabusImportDialog = <SyllabusDialogs syllabus={syllabus} activeCourse={activeCourse} />;

  const courseFilesDialog = canManageCourseContent ? (
    <Dialog open={courseFilesDialogOpen} onOpenChange={setCourseFilesDialogOpen}>
      <DialogContent
        overlayClassName={SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS}
        className={cn(
          SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
          'h-auto max-h-[min(760px,86dvh)] max-w-3xl overflow-y-auto',
        )}
      >
        <DialogHeader className={SYNTARA_DIALOG_HEADER_CLASS}>
          <DialogTitle className="text-base">上传文件</DialogTitle>
          <p className="text-xs leading-5 text-muted-foreground">管理这门课里你上传过的文件。</p>
        </DialogHeader>
        <div className="p-4 sm:p-5">
          {activeCourse ? (
            <CourseMaterialsPanel courseId={activeCourse.id} className="shadow-none" />
          ) : (
            <p className="rounded-[18px] border border-dashed border-border bg-muted/30 p-4 text-sm leading-6 text-muted-foreground">
              先添加或选择课程，再管理课程文件。
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  ) : null;

  const sourceUploadStatusDialog = (
    <SourceLibraryDialog
      libraryState={libraryState}
      canUploadCourseContentFromChat={canUploadCourseContentFromChat}
      sourceLibrary={sourceLibrary}
      activeCourseIsOwner={activeCourseIsOwner}
      sourceUploading={sourceUploading}
      activeSourceUploadItems={activeSourceUploadItems}
      setSourceUploadItems={setSourceUploadItems}
      activeCourseId={activeCourseId}
      retryCourseResource={retryCourseResource}
      sourceDocumentInputRef={sourceDocumentInputRef}
    />
  );

  const notebookLibraryDialog = (
    <NotebookLibraryDialog
      notebookLibraryPanelOpen={notebookLibraryPanelOpen}
      setNotebookLibraryPanelOpen={setNotebookLibraryPanelOpen}
      notebookLibrary={notebookLibrary}
      isStudentCourseChat={isStudentCourseChat}
      activeCourse={activeCourse}
      activeCourseId={activeCourseId}
      setReadingNotebook={setReadingNotebook}
      notebooksLoadState={notebooksLoadState}
    />
  );

  const platformMemoryDialog = (
    <MemoryActivityDialog
      memoryActivityDialogOpen={memoryActivityDialogOpen}
      setMemoryActivityDialogOpen={setMemoryActivityDialogOpen}
      memory={memory}
    />
  );

  const largeCalendarDialog = (
    <LearnWorkspaceDialog
      open={calendarDialogOpen}
      onOpenChange={setCalendarDialogOpen}
      title="学习日历"
      description="日程与首页同步，支持新增、修改和删除。"
    >
      {calendarDialogOpen && activeCourse ? (
        <LearningCalendarSurface
          key={activeCourse.id}
          course={{ id: activeCourse.id, name: activeCourse.name }}
          onClose={() => setCalendarDialogOpen(false)}
        />
      ) : null}
    </LearnWorkspaceDialog>
  );

  const coursePublishDialog = (
    <CoursePublishDialog
      publishDialogOpen={publishDialogOpen}
      setPublishDialogOpen={setPublishDialogOpen}
      activeCourse={activeCourse}
      sourcesLoadState={sourcesLoadState}
      activeCourseSourceUploads={activeCourseSourceUploads}
      problemsLoadState={problemsLoadState}
      publishableProblemCount={publishableProblemCount}
      publishableMemoryCount={publishableMemoryCount}
      coursePublishBlockReason={coursePublishBlockReason}
      publishingCourse={publishingCourse}
      handlePublishActiveCourse={handlePublishActiveCourse}
    />
  );

  const courseRailTools: CourseRailTool[] = activeCourse
    ? [
        {
          label: '资料库',
          description: '课程笔记本与学习资料',
          Icon: LibraryBig,
          onSelect: openNotebookLibraryPanel,
        },
        {
          label: isResearchCourse ? '研究日历' : '学习日历',
          description: '计划与截止日期',
          Icon: CalendarDays,
          onSelect: () => setCalendarDialogOpen(true),
        },
      ]
    : [];

  const sessionsPanel = (
    <SessionsPanel
      statusCalendarActivities={statusCalendarActivities}
      startStatusCalendarActivity={startStatusCalendarActivity}
      removeStatusCalendarActivity={removeStatusCalendarActivity}
      syllabus={syllabus}
      leftRailCollapsed={leftRailCollapsed}
      conversation={conversation}
      persistLeftRailCollapsed={persistLeftRailCollapsed}
      hasActiveCourse={hasActiveCourse}
      navigation={navigation}
      router={router}
      activeCourse={activeCourse}
      courseRailTools={courseRailTools}
      missingLearningSetup={missingLearningSetup}
      snapshot={snapshot}
      addProgressRequestMessage={addProgressRequestMessage}
      activeSessionId={activeSessionId}
      isStudentCourseChat={isStudentCourseChat}
      uiPreviewMode={uiPreviewMode}
    />
  );

  const courseContextPanel = (
    <CourseContextPanel
      syllabus={syllabus}
      calendarMonthLabel={calendarMonthLabel}
      setCalendarDialogOpen={setCalendarDialogOpen}
      calendarDays={calendarDays}
      rightRailView={rightRailView}
      setRightRailView={setRightRailView}
      persistRightRailCollapsed={persistRightRailCollapsed}
      rightRailCollapsed={rightRailCollapsed}
      notebooks={notebooks}
      notebooksLoadState={notebooksLoadState}
      activeCourseContentState={activeCourseContentState}
      progressSelection={progressSelection}
      snapshot={snapshot}
      updateLearningPosition={updateLearningPosition}
      openNotebookFromProgress={openNotebookFromProgress}
      activeCourse={activeCourse}
      canManageCourseContent={canManageCourseContent}
    />
  );

  if (showLearnHomeDashboard) {
    return (
      <>
        <LearnHomeDashboard
          courses={previewLearnHome ? LEARN_HOME_PREVIEW_COURSES : courses}
          activeCourseId={activeCourseId}
          onCreateCourse={() => setCreateCourseOpen(true)}
          onOpenCalendar={() => setCalendarDialogOpen(true)}
          onOpenUsage={() => router.push('/student/usage')}
          onOpenCourse={switchCourse}
        />
        <CreateCourseDialog
          open={createCourseOpen}
          onOpenChange={setCreateCourseOpen}
          onSuccess={handleCourseCreated}
        />
        {largeCalendarDialog}
      </>
    );
  }

  return (
    <>
      <CourseSpacePageFrame variant="fill">
        {activeCourse ? (
          <CourseChatHeader
            activeCourse={activeCourse}
            isTeacherCourseChat={isTeacherCourseChat}
            uiPreviewMode={uiPreviewMode}
            displayedContextUsedTokens={displayedContextUsedTokens}
            displayedContextLimitTokens={displayedContextLimitTokens}
            conversation={conversation}
            chatTeachingMode={chatTeachingMode}
            selectChatTeachingMode={selectChatTeachingMode}
            chatResponseStrength={chatResponseStrength}
            selectChatResponseStrength={selectChatResponseStrength}
            hasActiveCourse={hasActiveCourse}
            navigation={navigation}
            courseRailTools={courseRailTools}
            missingLearningSetup={missingLearningSetup}
            snapshot={snapshot}
            progress={progress}
            syllabus={syllabus}
            setMemoryActivityDialogOpen={setMemoryActivityDialogOpen}
            memory={memory}
          />
        ) : null}

        <div
          data-learn-background-shell={learnBackgroundId}
          className={cn(
            'learn-course-shell relative isolate grid min-h-0 flex-1 text-foreground transition-[grid-template-columns] duration-300 ease-[cubic-bezier(0.25,0.46,0.45,0.94)]',
            COURSE_SPACE_BODY_SURFACE_CLASS,
            // Fixed left/center/right proportions at every viewport size (lg+).
            // Teachers don't use the student course-tools right rail.
            showRightRail &&
              !leftRailCollapsed &&
              !rightRailCollapsed &&
              'lg:grid-cols-[255px_minmax(0,1fr)] xl:grid-cols-[255px_minmax(0,1fr)_22%]',
            showRightRail &&
              leftRailCollapsed &&
              !rightRailCollapsed &&
              'lg:grid-cols-[4.5rem_minmax(0,1fr)] xl:grid-cols-[4.5rem_minmax(0,1fr)_22%]',
            showRightRail &&
              !leftRailCollapsed &&
              rightRailCollapsed &&
              'lg:grid-cols-[255px_minmax(0,1fr)] xl:grid-cols-[255px_minmax(0,1fr)_4.5rem]',
            showRightRail &&
              leftRailCollapsed &&
              rightRailCollapsed &&
              'lg:grid-cols-[4.5rem_minmax(0,1fr)] xl:grid-cols-[4.5rem_minmax(0,1fr)_4.5rem]',
            !showRightRail && !leftRailCollapsed && 'lg:grid-cols-[255px_minmax(0,1fr)]',
            !showRightRail && leftRailCollapsed && 'lg:grid-cols-[4.5rem_minmax(0,1fr)]',
          )}
        >
          <LearnBackgroundVisual
            backgroundId={learnBackgroundId}
            className="pointer-events-none absolute inset-0 z-0"
          />
          <div
            className="pointer-events-none absolute inset-0 z-[1] bg-white/28 backdrop-blur-[2px] dark:bg-slate-950/42"
            aria-hidden="true"
          />

          <aside className="relative z-10 hidden min-h-0 flex-col overflow-hidden border-r border-slate-200/80 bg-slate-50/90 backdrop-blur-xl lg:flex dark:border-white/10 dark:bg-slate-950/90">
            {sessionsPanel}
          </aside>

          <main className="relative z-10 flex min-h-[70dvh] flex-col overflow-hidden bg-white/[0.86] backdrop-blur-xl lg:min-h-0 dark:bg-slate-950/[0.86]">
            {!activeCourse ? (
              <header className="shrink-0 border-b border-slate-200/80 bg-white/80 px-6 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/80">
                <div className="flex min-w-0 items-center gap-2">
                  <h1 className="min-w-0 truncate text-sm font-semibold leading-5 text-slate-950 dark:text-slate-50">
                    学习聊天
                  </h1>
                  <p className="shrink-0 truncate text-[11px] font-medium leading-4 text-slate-400">
                    等待添加课程上下文
                  </p>
                </div>
              </header>
            ) : hasCourseSyncError ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200/80 bg-white/80 px-6 py-2 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/80">
                {hasCourseSyncError ? (
                  <button
                    type="button"
                    onClick={retryFailedCourseContent}
                    className={cn(
                      'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-[8px] border px-2.5 text-left text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2',
                      courseSyncUsesLocalFallback
                        ? 'border-amber-200/80 bg-amber-50/80 text-amber-800 hover:bg-amber-100 focus-visible:ring-amber-300 dark:border-amber-300/20 dark:bg-amber-400/10 dark:text-amber-100 dark:hover:bg-amber-400/15'
                        : 'border-rose-200/80 bg-rose-50/80 text-rose-700 hover:bg-rose-100 focus-visible:ring-rose-300 dark:border-rose-300/20 dark:bg-rose-400/10 dark:text-rose-100 dark:hover:bg-rose-400/15',
                    )}
                    title={courseSyncErrorTitle}
                  >
                    <RefreshCw className="size-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {courseSyncUsesLocalFallback
                        ? '对话同步异常，点击重试'
                        : '部分内容同步失败，点击重试'}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}

            <ChatTimeline
              conversationScrollContainerRef={conversationScrollContainerRef}
              handleConversationScroll={handleConversationScroll}
              conversation={conversation}
              navigation={navigation}
              activeCourse={activeCourse}
              isTeacherCourseChat={isTeacherCourseChat}
              activeQuickPrompts={activeQuickPrompts}
              setCreateCourseOpen={setCreateCourseOpen}
              composer={composer}
              problemsLoadState={problemsLoadState}
              practice={practice}
              progress={progress}
              syllabus={syllabus}
              learningActions={learningActions}
              notebooks={notebooks}
              miniLectures={miniLectures}
              chat={chat}
              sourceUploading={sourceUploading}
            />

            <ChatFooter
              activeCourseId={activeCourseId}
              conversation={conversation}
              imageInputRef={imageInputRef}
              composer={composer}
              canUploadCourseContentFromChat={canUploadCourseContentFromChat}
              sourceDocumentInputRef={sourceDocumentInputRef}
              handleLearnUploadFiles={handleLearnUploadFiles}
              attachedProblem={attachedProblem}
              activeCourse={activeCourse}
              problemCarryFloorRef={problemCarryFloorRef}
              setAttachedProblem={setAttachedProblem}
              conversationFallbackActive={conversationFallbackActive}
              isTeacherCourseChat={isTeacherCourseChat}
              chat={chat}
              sourceUploading={sourceUploading}
              selectedKnownNoVision={selectedKnownNoVision}
              error={error}
            />
          </main>

          {showRightRail ? (
            <aside className="relative z-10 hidden min-h-0 flex-col overflow-hidden border-l border-border/70 bg-background/90 backdrop-blur-xl xl:flex">
              <div className="flex min-h-0 flex-1">{courseContextPanel}</div>
            </aside>
          ) : null}
        </div>
      </CourseSpacePageFrame>
      <CreateCourseDialog
        open={createCourseOpen}
        onOpenChange={setCreateCourseOpen}
        onSuccess={handleCourseCreated}
      />
      <Dialog
        open={Boolean(pendingDeleteLearnSession)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteLearnSession(null);
        }}
      >
        <DialogContent size="compact" className="max-w-[430px] gap-0 p-0">
          <DialogHeader className={SYNTARA_DIALOG_HEADER_CLASS}>
            <DialogTitle className="text-base">删除这条会话？</DialogTitle>
            <DialogDescription className="leading-5">
              “{pendingDeleteLearnSession?.title || '这条会话'}
              ”会从本机移除；已经同步到云端的内容也会一并删除。此操作无法撤销。
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-[12px] px-4 text-xs"
              onClick={() => setPendingDeleteLearnSession(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-9 rounded-[12px] px-4 text-xs"
              onClick={() => {
                const target = pendingDeleteLearnSession;
                if (target) void deleteLearnSession(target);
              }}
            >
              <Trash2 className="size-3.5" strokeWidth={1.9} />
              删除会话
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <CourseSettingsDialog
        course={activeCourseIsOwner ? activeCourse : null}
        open={courseSettingsOpen}
        onOpenChange={(open) => {
          setCourseSettingsOpen(open);
          if (!open) setCourseSettingsTab('general');
        }}
        initialTab={courseSettingsTab}
        onCourseUpdated={handleCourseSettingsUpdated}
        onCourseDeleted={handleCourseSettingsDeleted}
      />
      <LearnAllSessionsDialog
        sessions={learnSessions.map((session) => ({
          id: session.id,
          title: session.title,
          updatedAt: session.updatedAt,
          deleting: deletingLearnSessionIds.includes(session.id),
          deleteDisabled:
            sending ||
            (learnSessions.length <= 1 &&
              session.id === activeSessionId &&
              learnSessionIsBlank(messages)),
        }))}
        open={allSessionsDialogOpen}
        onOpenChange={setAllSessionsDialogOpen}
        activeSessionId={activeSessionId}
        totalCount={activeLearnSessionListState.totalCount}
        loading={activeLearnSessionListState.loading}
        loadingMore={activeLearnSessionListState.loadingMore}
        hasMore={activeLearnSessionListState.hasMore}
        error={activeLearnSessionListState.error}
        onSelect={(session) => {
          setAllSessionsDialogOpen(false);
          selectLearnSession(session.id);
        }}
        onDelete={(session) => {
          const target = learnSessions.find((item) => item.id === session.id);
          if (target) setPendingDeleteLearnSession(target);
        }}
        onLoadMore={loadMoreLearnSessions}
      />
      <MiniLectureClassroomDialog
        deck={activeMiniLectureDeck}
        open={miniLectureOpen}
        onOpenChange={setMiniLectureOpen}
      />
      {practicePopupDialog}
      {syllabusImportDialog}

      {sourceUploadStatusDialog}
      {notebookLibraryDialog}
      {readingNotebook ? (
        <StudentNotebookDialog
          notebook={readingNotebook}
          onClose={() => setReadingNotebook(null)}
        />
      ) : null}
      {courseFilesDialog}
      {platformMemoryDialog}
      {largeCalendarDialog}
      {coursePublishDialog}
    </>
  );
}
