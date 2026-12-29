import { ChatSplitButton, useChatPane, useChatTabStatus } from './ChatDesk';
import { ChatVideo } from './ChatVideo';
import { StudyContext, useStudySession, type StudyOptions } from './chat-rich/StudyWorkspace';
import { ChatInteraction, useInteractionLog } from './chat-rich/chat-interaction';
import { AttachmentStrip } from './FileVisual';
import { useChatAttachments } from './useChatAttachments';
import { loadChatLecture } from '../data/workspace-chat-files';
import { clipboardFiles } from '../lib/clipboard-files';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type Ref,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Cpu,
  Dices,
  FileText,
  FileQuestion,
  FolderUp,
  Menu,
  PanelLeft,
  PanelRight,
  MessageCircle,
  Plus,
  Presentation,
  Search,
  Camera,
  Compass,
  Trash2,
  SquarePen,
  Target,
  X,
} from 'lucide-react';
import {
  COURSE_AVATAR_PRESETS,
  pickRandomCourseAvatarId,
  readStoredCourseAvatarId,
  resolveNativeCourseAvatar,
  profileThemeForAvatar,
  writeStoredCourseAvatarId,
} from '../assets';
import { ChatScopePicker } from './ChatScopePicker';
import {
  ChatSidebarToggle,
  useChatWorkspaceShell,
  usePublishChatSidebar,
} from './ChatWorkspaceShell';
import { CourseToolsMenu } from './CourseToolsMenu';
import { ChatAurora } from './ChatAurora';
import { ChatFlight } from './ChatFlight';
import { ChatRichText } from './chat-rich/ChatRichText';
import { ChatSendButton } from './ChatSendButton';
import './empty-chat-layout.css';
import { CourseMaterialsPage, type CourseMaterialKind } from './CourseMaterialsPage';
import { VoiceInputButton } from './VoiceInputButton';
import { LearningWorkspaceTabs } from './LearningWorkspaceTabs';
import type { CourseLearningPage, CourseOpenTarget } from '../lib/native-launch';
import {
  problemChatCard,
  problemChatTitle,
  type ProblemChatAttachment,
  type ProblemChatCard,
  type ProblemChatRequest,
} from '../lib/problem-chat';
import {
  problemCoachUserText,
  type ProblemCoachMove,
} from '../../../../lib/problem-bank/problem-coach';
import './problem-chat-card.css';
import type { GeneralChatClient } from '../data/general-chat';
import { browserApp } from '../data/browser-runtime';
import { visibleWorkspace } from '../ai/workspace';
import { confirmOrganization } from '../ai/workspace-organize';
import { confirmFileChange } from '../ai/workspace-edit';
import { undoChange } from '../data/workspace-history';
import type { WorkspaceAgentAccess } from '../ai/types';
import { readCourseLayers } from '../lib/course-layers';
import { getNativeMiniLecture } from '../data/platform-api-client';
import { questionPath } from '../../../../lib/student-chat-files';
import {
  type WorkspaceFolder,
  isNoteFolder,
  isHandoutFolder,
  studentSessions,
  workspaceFolders,
  bankFolders,
} from '../lib/course-files';
import { workspaceCitation } from '../lib/chat-citation';
import { type StudentRecords, openSavedFile, openTemporaryFile } from './CourseFiles';
import { ArchivedPractice } from './chat-rich/ArchivedPractice';
import { type PracticeCopy, listChatFiles } from '../data/chat-temporary-files';
import { listWorkspaceFiles, listWorkspaceFolders } from '../data/workspace-files';
import { supportedAiModels, type SupportedAiModel } from '../data/ai-client';
import { CHAT_ATTACH_ACCEPT, type ChatFileSource } from '../data/chat-files';
import { miniLectureManifestToRuntime } from '../data/mini-lecture-persistence';
import type { NativeSyncedMiniLecture } from '../data/platform-api-contracts';
import { deleteChat, useChatDeleted } from '../lib/chat-deletion';
import { isPlatformCourse, pushConversation } from '../data/chat-sync';
import { deleteCourseMemory, loadNotebookForReading, syncAppMemories } from '../data/course-sync';
import { getLocalRepository } from '../data/repository';
import { usePlatformCourseMeta } from '../lib/use-platform-course-meta';
import { type PersistedMiniLectureDeck } from '../domain/learning-experiences';
import { WorkspaceDivider } from './WorkspaceDivider';
import {
  type courseSettingsRole,
  type CourseLearningPreferences,
  readCoursePreferences,
  saveCoursePreferences,
} from '../lib/course-preferences';
import { CourseSettings } from './CourseSettings';
import { CoursePreview, useCoursePreview } from './CoursePreview';
import { AgentAccessPicker } from './AgentAccessPicker';
import { LocalResourceViewer, type LocalResourceDocument } from './LocalResourceViewer';
import { MiniLectureClassroom } from './MiniLectureClassroom';
import { NativeLearningActions } from './NativeLearningActions';
import {
  practiceTab,
  recommendedPracticeIds,
  practiceLaunchForResults,
} from '../data/problem-practice-scope';
import { LearningEmptyState } from './LearningEmptyState';
import { RecallThinking } from './RecallThinking';
import { GlassLoadMore, GlassSkeletonRows, useListWindow, GlassSpinner } from './GlassLoadMore';
import {
  STALE_FRESHNESS,
  markMemoryReviewed,
  memoryFreshness,
  readReviewedMap,
} from '../lib/memory-freshness';
import { useChatFileDrop } from '../lib/use-chat-file-drop';
import { NativeReviewPlanCard } from './NativeReviewPlanCard';
import { NativeWorkspaceDialog } from './NativeWorkspaceDialog';
import {
  PhoneCalendarPage,
  PhoneClassroomPage,
  PhoneConfirm,
  PhoneMemoryPage,
  PhoneProfilePage,
  PhoneProgressPage,
} from './PhonePages';
import { PhoneNotesPage } from './NotebookShelfPage';
import { notebookAccentFor } from '../lib/notebook-reading';
import { ProblemBankPage, StandaloneProblemBank, type ProblemBankLaunch } from './ProblemBankPage';
import type { ProblemPracticePageProps } from './ProblemPracticePage';
import { CourseUpdateCard } from './CourseLayerControls';
import { citedEvidence } from './chat-rich/chat-segments';
import type {
  LocalConversation,
  LocalCourseSearchResult,
  LocalCourseSummary,
  LocalCourseWorkspace,
  LocalMessage,
  LocalNotebook,
  LocalProblem,
} from '../domain/models';
import type {
  NativeTeachingEvidence,
  NativeLearningAction,
  NativeReviewPlan,
} from '../domain/teaching';
import { writePhoneLastChat } from '../lib/phone-last-chat';
import { useBackDismiss } from '../lib/use-back-dismiss';
import {
  ONBOARDING_PREFILL_EVENT,
  PLATFORM_TUTORIAL_COURSE_ID,
  PLATFORM_TUTORIAL_QUESTION,
} from '../lib/onboarding';
import { usePhoneKeyboardInset } from '../lib/use-phone-keyboard';
import { useCompactLayout, usePhoneLayout } from '../lib/use-phone-layout';
import { PhoneChatDrawer, type DrawerLearningAction } from './PhoneChatDrawer';
import {
  ConversationListEnd,
  SessionsPanel,
  formatRelativeTime,
  useRemoteConversationSearch,
} from './ConversationList';
import { ChatMessageContent, ProblemChatCardChip } from './course-workspace/CourseChatMessage';
import { LearningFloatCard, type LearningFloatSection } from './course-workspace/LearningFloatCard';
import {
  CourseToolsPanel,
  courseTools,
  type CourseTool,
} from './course-workspace/CourseToolsPanel';
import { CourseCalendarDialogs, ScheduleEditor } from './course-workspace/CourseCalendarDialogs';
import { useCourseCalendar } from './course-workspace/useCourseCalendar';
import { useCourseProgress } from './course-workspace/useCourseProgress';
import { usePlatformAiAccess } from './course-workspace/usePlatformAiAccess';
import { useCourseImports } from './course-workspace/useCourseImports';
import { useResponseStrength } from '../lib/use-response-strength';
import { errorMessage } from '../lib/error-message';
import {
  isWorkspaceWrite,
  payloadRecord,
  payloadText,
  payloadStringList,
  memoryProposal,
} from '../ai/learning-proposals';
import { useCourseConversation } from './course-workspace/useCourseConversation';
import { useCourseRefresh } from './course-workspace/useCourseRefresh';
import { COURSE_DRAFT_LIMIT, quotePrefix } from '../lib/chat-quote';
import { selectedQuote, useQuotedDraft } from './course-workspace/ComposerQuotes';
import { useCourseChatSend } from './course-workspace/useCourseChatSend';
import { useMessageWindow } from './course-workspace/useMessageWindow';

// 我的页收藏架点了别的课的罐子：换课后直接打开那门课的学习记忆。
const OPEN_PHONE_PAGE_KEY = 'syntara.open-phone-page';

function readOpenPhonePage(): 'memory' | 'problems' | null {
  try {
    const page = window.sessionStorage.getItem(OPEN_PHONE_PAGE_KEY);
    return page === 'memory' || page === 'problems' ? page : null;
  } catch {
    return null;
  }
}

type MobilePanel = 'sessions' | 'tools' | 'progress' | null;
/** 去掉再加回一个 class，让同一个动画可以连续重播。 */

const AI_MODEL_STORAGE_KEY = 'syntara.native.openai.model';
const LEFT_RAIL_STORAGE_KEY = 'syntara.native.chat.left-rail-collapsed';
const RIGHT_RAIL_STORAGE_KEY = 'syntara.native.chat.right-rail-collapsed';

function readAgentAccess(key: string): WorkspaceAgentAccess {
  try {
    return localStorage.getItem(key) === 'read' ? 'read' : 'confirm';
  } catch {
    return 'read';
  }
}
function readStoredBoolean(key: string): boolean {
  return window.localStorage.getItem(key) === 'true';
}

function readStoredAiModel(): SupportedAiModel {
  const stored = window.localStorage.getItem(AI_MODEL_STORAGE_KEY);
  return supportedAiModels.some(({ id }) => id === stored)
    ? (stored as SupportedAiModel)
    : 'gpt-5.6-sol';
}

type CourseWorkspaceProps = {
  studentRecords?: StudentRecords;
  accountId?: string | null;
  teacherAccount?: boolean;
  settingsRole?: ReturnType<typeof courseSettingsRole>;
  chatHomeRef?: Ref<() => void>;
  onProblemBankVisibilityChange?: (visible: boolean) => void;
  initialDraft?: string;
  onChangeChatScope?: (courseId: string | null, draft: string) => void;
  homeHref?: string;
  onOpenRecentChat?: (courseId: string | null, conversationId: string) => void;
  generalChatClient?: GeneralChatClient | null;
  workspace: LocalCourseWorkspace;
  initialConversationId?: string | null;
  initialPage?: CourseOpenTarget['page'];
  newEventDate?: string;
  calendarDate?: string;
  /** 当前账户的全部课程，常驻侧栏。 */
  courses: LocalCourseSummary[];
  backendLabel: string;
  onBack: () => void;
  onSwitchCourse: (courseId: string) => void;
  onCreateCourseChat: (courseId: string) => void;
  onOpenCourseTool: (courseId: string, page: CourseLearningPage) => void;
  onCreateCourse?: () => void;
  onNewChat?: () => void;
  onOpenProblemBank: () => void;
  onOpenPractice: (launch: ProblemBankLaunch, onReturn?: () => void) => void;
  gameInvite?: ProblemPracticePageProps['gameInvite'];
  linkedPractice?: ProblemBankLaunch;
  /** 做题页「问 Agent」交过来的题，随聊天请求发送。 */
  problemChatRequest?: ProblemChatRequest | null;
  onProblemChatHandled?: (id: number) => void;
  onWorkspaceChanged: () => Promise<void>;
};

/** 日程离今天几天，卡片里只说“今天 / 明天 / N 天后”。 */
function daysUntilLabel(date: string, today: string) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return days <= 0 ? '今天' : days === 1 ? '明天' : `${days} 天后`;
}

const FLOAT_SOURCE_TYPES = new Set([
  'notebook',
  'course_material',
  'source',
  'memory',
  'problem_bank',
]);

export function CourseWorkspace({
  studentRecords,
  accountId,
  teacherAccount,
  settingsRole = 'student',
  chatHomeRef,
  onProblemBankVisibilityChange,
  initialDraft = '',
  onChangeChatScope,
  homeHref,
  onOpenRecentChat,
  generalChatClient,
  workspace,
  initialConversationId = null,
  initialPage,
  newEventDate,
  calendarDate,
  backendLabel,
  onBack,
  onOpenProblemBank,
  onOpenPractice,
  gameInvite,
  linkedPractice,
  problemChatRequest: externalProblemChat,
  onProblemChatHandled: clearExternalProblemChat,
  onWorkspaceChanged,
  courses,
  onSwitchCourse,
  onCreateCourseChat,
  onOpenCourseTool,
  onCreateCourse,
  onNewChat,
}: CourseWorkspaceProps) {
  const chatShell = useChatWorkspaceShell();
  const pane = useChatPane();
  const [localProblemChat, setLocalProblemChat] = useState<ProblemChatRequest | null>(null);
  const problemChatRequest = pane?.problemChat ?? localProblemChat ?? externalProblemChat;
  const clearLocalProblemChat = useCallback(() => setLocalProblemChat(null), []);
  const onProblemChatHandled = pane?.problemChat
    ? pane.clearProblemChat
    : localProblemChat
      ? clearLocalProblemChat
      : clearExternalProblemChat;
  const managed = pane?.managed;
  const inDesk = !!pane;
  const focused = pane?.focused ?? true;
  const visible =
    !pane ||
    pane.visible ||
    (!!pane.documents && [...pane.documents.values()].some((page) => page.visible));
  const wordScope = JSON.stringify([accountId ?? null, workspace.course.id]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const conversation = useCourseConversation({
    workspace,
    initialConversationId,
    wordScope,
    setNotice,
  });
  const {
    selectedConversationId,
    selection,
    changeConversation,
    messages,
    setMessages,
    scopeReady,
    historyError,
    retryHistory,
    miniLectureDecksByMessageId,
    miniLectureLoadingDeckId,
    setMiniLectureLoadingDeckId,
    activeMiniLecture,
    setActiveMiniLecture,
    miniLectureLoadRequestRef,
    olderMessageCursor,
    busy,
    busyRef,
    setBusy,
  } = conversation;
  const interactionLog = useInteractionLog(selectedConversationId);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { draft, setDraft, input, setInput, maxLength, cards, addQuote } = useQuotedDraft(
    initialDraft,
    composerTextareaRef,
    setError,
  );
  const attachments = useChatAttachments();
  const {
    pending: pendingAttachments,
    images: pendingImages,
    files: pendingFiles,
    reset: resetAttachments,
    add: addChatAttachments,
    remove: removeAttachment,
    preparing: preparingAttachments,
  } = attachments;
  // 手机端做题困难：聊天里不出现练习和复习题单；课堂讲解可以用。
  const phoneLayout = usePhoneLayout();
  const compactLayout = useCompactLayout();
  // 手机和窄窗口：点顶栏中间的课程名弹出学习菜单。
  const [headerMenuAnchor, setHeaderMenuAnchor] = useState<HTMLButtonElement | null>(null);
  const courseMeta = usePlatformCourseMeta();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [activeTool, setActiveTool] = useState<CourseTool>('overview');
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  // 从侧边栏进的二级页面，返回时回到打开的侧边栏；从聊天里进的直接回聊天。
  const phonePageFromDrawerRef = useRef(false);
  // iPad 和桌面：侧边栏常驻，可以用聊天页左上角的按钮收起。
  const [localSidebarCollapsed, setLocalSidebarCollapsed] = useState(false);
  const splitSidebarCollapsed = chatShell?.collapsed ?? localSidebarCollapsed;
  const sidebarLabel = splitSidebarCollapsed ? '显示侧边栏' : '隐藏侧边栏';

  // 下次启动时恢复当前课程与聊天。
  useEffect(() => {
    if (focused)
      writePhoneLastChat({ courseId: workspace.course.id, conversationId: selectedConversationId });
  }, [focused, selectedConversationId, workspace.course.id]);

  // 新手引导圈住输入框时，先替用户想好第一句；已经在写的不覆盖。
  useEffect(() => {
    if (!focused) return;
    const prefill = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text;
      if (!text) return;
      setInput((current) => (current.trim() ? current : text.slice(0, maxLength)));
      composerTextareaRef.current?.focus();
    };
    window.addEventListener(ONBOARDING_PREFILL_EVENT, prefill);
    return () => window.removeEventListener(ONBOARDING_PREFILL_EVENT, prefill);
  }, [focused, maxLength, setInput]);

  const [resourceBusy, setResourceBusy] = useState(false);
  const [resource, setResource] = useState<LocalResourceDocument | null>(null);
  const notebookLoadRequestRef = useRef(0);

  const platformAiAccess = usePlatformAiAccess();
  const [aiModel] = useState<SupportedAiModel>(readStoredAiModel);
  const [phoneResponseStrength, changePhoneResponseStrength] = useResponseStrength();
  const [preferences, setPreferences] = useState(() =>
    readCoursePreferences(accountId ?? null, workspace.course.id),
  );
  const changePreferences = (next: CourseLearningPreferences) => {
    saveCoursePreferences(accountId ?? null, workspace.course.id, next);
    setPreferences(next);
  };
  const courseStrength = preferences.strength ?? phoneResponseStrength;
  const [librarySearchQuery, setLibrarySearchQuery] = useState('');
  const [librarySearchResults, setLibrarySearchResults] = useState<LocalCourseSearchResult[]>([]);
  const [librarySearchBusy, setLibrarySearchBusy] = useState(false);
  const [leftRailCollapsed, setLeftRailCollapsed] = useState(() =>
    readStoredBoolean(LEFT_RAIL_STORAGE_KEY),
  );
  const [rightRailCollapsed, setRightRailCollapsed] = useState(() =>
    readStoredBoolean(RIGHT_RAIL_STORAGE_KEY),
  );
  const [allConversationsOpen, setAllConversationsOpen] = useState(false);
  const [conversationSearchQuery, setConversationSearchQuery] = useState('');

  const [memoryDialogOpen, setMemoryDialogOpen] = useState(false);
  const [focusedMemoryId, setFocusedMemoryId] = useState<string | null>(null);
  // 学习页在右侧标签中保持挂载，切换时保留搜索和滚动位置。
  const [phonePage, setPhonePageState] = useState<
    | 'profile'
    | 'materials'
    | 'notes'
    | 'progress'
    | 'memory'
    | 'calendar'
    | 'classroom'
    | 'problems'
    | null
  >(() => initialPage ?? (managed ? null : readOpenPhonePage()));

  const [cloud, setCloud] = useState({
    scope: '',
    status: '',
    manage: false,
    teacherHandoutsVisible: false,
  });
  const currentCloud = cloud.scope === wordScope ? cloud : null;
  // Only the initial desktop course entry opens a companion. Closing its tab
  // or returning to a single chat must not recreate the old inline preview.
  const showOnEntry = !compactLayout && !initialConversationId && !phonePage;
  const initialCompanion = useRef(showOnEntry && pane && !managed ? pane : null);
  useLayoutEffect(() => {
    const initial = initialCompanion.current;
    initial?.openBeside(initial.key, workspace.course.id);
    initialCompanion.current = null;
  }, [workspace.course.id]);
  const preview = useCoursePreview(
    pane ? pane.startFiles : showOnEntry,
    currentCloud?.manage || currentCloud?.teacherHandoutsVisible,
    wordScope,
  );
  const { openWorkspace, setExpanded: setWorkspaceExpanded } = preview;
  const studySession = useStudySession(selectedConversationId);
  const [archive, setArchive] = useState<{
    item: PracticeCopy;
    scope: string;
    conversation: string | null;
  } | null>(null);
  const openPractice =
    archive?.scope === wordScope && archive.conversation === selectedConversationId
      ? archive.item
      : null;
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    let stop: (() => void) | undefined;
    const courseId = workspace.course.id;
    const update = (changes: Partial<typeof cloud>) => {
      if (active)
        setCloud((prev) => ({
          ...(prev.scope === wordScope
            ? prev
            : { scope: wordScope, status: '', manage: false, teacherHandoutsVisible: false }),
          ...changes,
        }));
    };
    void getLocalRepository()
      .then(async (repository) => {
        if (!(await isPlatformCourse(repository, courseId))) return;
        const { enableWorkspaceSync } = await import('../data/workspace-cloud');
        if (active)
          stop = enableWorkspaceSync(
            wordScope,
            (status) => update({ status }),
            (manage, teacherHandoutsVisible) => update({ manage, teacherHandoutsVisible }),
          );
      })
      .catch(() => update({ status: '文件同步未连接，改动已留在本机。' }));
    return () => {
      active = false;
      stop?.();
    };
  }, [wordScope, accountId, workspace.course.id]);
  const activeScope = useRef<string | null>(wordScope);
  useLayoutEffect(() => {
    activeScope.current = wordScope;
    return () => {
      activeScope.current = null;
    };
  }, [wordScope]);
  const accessKey = 'syntara.workspace-agent.v1:' + wordScope;
  const [accessByCourse, setAccessByCourse] = useState<Record<string, WorkspaceAgentAccess>>({});
  const agentAccess = accessByCourse[accessKey] ?? readAgentAccess(accessKey);
  const teacherOwner = !!teacherAccount && courseMeta[workspace.course.id]?.isOwner === true;
  const canAskStudents =
    (teacherOwner ||
      (!!teacherAccount && courseMeta[workspace.course.id]?.accessRole === 'owner')) &&
    courseMeta[workspace.course.id]?.visibility !== 'private';
  const setAgentAccess = (value: WorkspaceAgentAccess) => {
    setAccessByCourse((prev) => ({ ...prev, [accessKey]: value }));
    try {
      localStorage.setItem(accessKey, value);
    } catch {
      /* Keep the session preference. */
    }
  };
  const { openNote, openAttachment, openQuestion } = preview;
  const previewOpen = preview.shown && !phonePage;
  const currentSource = previewOpen
    ? preview.tabs.find((tab) => tab.id === preview.active)
    : undefined;
  const previewCoversChat = previewOpen && (managed || compactLayout || preview.expanded);

  const problemBankVisible = phonePage === 'problems';
  useLayoutEffect(() => {
    onProblemBankVisibilityChange?.(problemBankVisible);
    return () => onProblemBankVisibilityChange?.(false);
  }, [problemBankVisible, onProblemBankVisibilityChange]);
  const [learningPages, setLearningPages] = useState<CourseLearningPage[]>(() => {
    const page = initialPage ?? (managed ? null : readOpenPhonePage());
    return page && page !== 'calendar' ? [page] : [];
  });
  const setPhonePage = useCallback(
    (page: typeof phonePage) => {
      if (page && page !== 'profile' && page !== 'calendar') {
        // 手机和窄窗口没有标签：一次只开一页，返回就回到聊天。
        setLearningPages((pages) =>
          compactLayout ? [page] : pages.includes(page) ? pages : [...pages, page],
        );
      }
      setPhonePageState(page);
    },
    [compactLayout],
  );
  const activeLearningPage =
    phonePage && phonePage !== 'profile' && phonePage !== 'calendar'
      ? phonePage
      : learningPages.at(-1);
  const closeLearningPage = (page: CourseLearningPage) => {
    const index = learningPages.indexOf(page);
    const remaining = learningPages.filter((item) => item !== page);
    setLearningPages(remaining);
    if (activeLearningPage === page)
      setPhonePageState(remaining[index] ?? remaining[index - 1] ?? null);
  };
  // 笔记 / 题库页的上传键：文件交给资料页，用同一条整理队列。
  const [pendingMaterialUpload, setPendingMaterialUpload] = useState<{
    kind: CourseMaterialKind;
    files: File[];
  } | null>(null);
  const uploadFromPage = (kind: CourseMaterialKind, files: File[]) => {
    setPendingMaterialUpload({ kind, files });
    setPhonePage('materials');
  };

  const [reviewPlanStatusRevision, setReviewPlanStatusRevision] = useState(0);
  const [busyLearningActionId, setBusyLearningActionId] = useState<string | null>(null);
  const [conversationToDelete, setConversationToDelete] = useState<LocalConversation | null>(null);
  const [courseNameDraft, setCourseNameDraft] = useState(workspace.course.name);
  const [courseCodeDraft, setCourseCodeDraft] = useState(workspace.course.courseCode || '');
  const [courseDescriptionDraft, setCourseDescriptionDraft] = useState(
    workspace.course.description,
  );
  const [courseAvatarIdDraft, setCourseAvatarIdDraft] = useState<string | null>(() =>
    readStoredCourseAvatarId(workspace.course.id),
  );
  const [avatarDialog, setAvatarDialog] = useState<'draft' | 'workspace' | null>(null);
  const [avatarPickerId, setAvatarPickerId] = useState<string | null>(() =>
    readStoredCourseAvatarId(workspace.course.id),
  );
  const [avatarPickerPage, setAvatarPickerPage] = useState(0);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const chatDropTargetRef = useRef<HTMLElement>(null);
  const problemUploadInputRef = useRef<HTMLInputElement>(null);
  const noteUploadInputRef = useRef<HTMLInputElement>(null);
  const syllabusInputRef = useRef<HTMLInputElement>(null);
  const focusedMemoryRef = useRef<HTMLElement | null>(null);

  const platformReady =
    platformAiAccess.status === 'ready' && platformAiAccess.capabilities?.available === true;
  const chatAvailable = platformReady && platformAiAccess.capabilities?.capabilities.chat === true;
  const syllabusAvailable =
    platformReady && platformAiAccess.capabilities?.capabilities.syllabus === true;

  useEffect(() => {
    if (activeTool !== 'settings') return;
    setCourseNameDraft(workspace.course.name);
    setCourseCodeDraft(workspace.course.courseCode || '');
    setCourseDescriptionDraft(workspace.course.description);
    setCourseAvatarIdDraft(readStoredCourseAvatarId(workspace.course.id));
  }, [
    activeTool,
    workspace.course.courseCode,
    workspace.course.description,
    workspace.course.id,
    workspace.course.name,
  ]);

  const avatarPageSize = 21;
  const avatarPageCount = Math.max(1, Math.ceil(COURSE_AVATAR_PRESETS.length / avatarPageSize));
  const avatarPresetsOnPage = useMemo(() => {
    const start = avatarPickerPage * avatarPageSize;
    return COURSE_AVATAR_PRESETS.slice(start, start + avatarPageSize);
  }, [avatarPickerPage]);

  const openAvatarPicker = useCallback(
    (mode: 'draft' | 'workspace' = 'draft') => {
      setAvatarPickerId(
        mode === 'workspace' ? readStoredCourseAvatarId(workspace.course.id) : courseAvatarIdDraft,
      );
      setAvatarPickerPage(0);
      setAvatarDialog(mode);
    },
    [courseAvatarIdDraft, workspace.course.id],
  );

  const confirmAvatarPicker = useCallback(() => {
    if (avatarDialog === 'workspace')
      writeStoredCourseAvatarId(workspace.course.id, avatarPickerId);
    setCourseAvatarIdDraft(avatarPickerId);
    setAvatarDialog(null);
  }, [avatarPickerId, avatarDialog, workspace.course.id]);

  const {
    conversationPage,
    conversationPaging,
    searchRemoteConversations,
    resyncCourseContent,
    updateNoteText,
    setUpdateNote,
    courseDataRevision,
  } = useCourseRefresh({ workspace, wordScope, visible, onWorkspaceChanged, conversation });
  const closePanel = useCallback(() => setMobilePanel(null), []);
  const {
    scheduleItems,
    scheduleIdSet,
    applyCalendarProposal,
    toggleReviewPlanCalendar,
    openCalendarDialog,
    onScheduleImported,
    openScheduleEditor,
    openNewSchedule,
    openScheduleOn,
    deleteSchedule,
    clearCalendar,
    editor,
    calendar,
  } = useCourseCalendar({
    courseId: workspace.course.id,
    courseDataRevision,
    newEventDate,
    setError,
    setNotice,
    closePanel,
    onShowCalendar: () => setActiveTool('calendar'),
  });
  const { courseLearningState, saveCourseProgress } = useCourseProgress(
    workspace.course.id,
    workspace.notebooks,
    courseDataRevision,
    setError,
  );
  const {
    importMaterialFile,
    handleSyllabusSelection,
    syllabusBusy,
    handleNoteUploadSelection,
    handleProblemUploadSelection,
  } = useCourseImports({
    course: workspace.course,
    aiModel,
    syllabusAvailable,
    unavailableMessage: platformAiAccess.message,
    setError,
    setNotice,
    onWorkspaceChanged,
    onScheduleImported,
  });

  useRemoteConversationSearch(
    conversationSearchQuery,
    allConversationsOpen ? searchRemoteConversations : undefined,
  );
  useRemoteConversationSearch(
    preview.query,
    previewOpen &&
      !preview.practice &&
      !preview.active &&
      (!preview.folder || preview.folder === '聊天')
      ? searchRemoteConversations
      : undefined,
  );

  useEffect(() => {
    const query = librarySearchQuery.trim();
    if (!query) {
      setLibrarySearchResults([]);
      setLibrarySearchBusy(false);
      return;
    }
    let cancelled = false;
    setLibrarySearchBusy(true);
    const timer = window.setTimeout(() => {
      void getLocalRepository()
        .then((repository) => repository.searchCourse(workspace.course.id, query))
        .then((results) => {
          if (!cancelled) setLibrarySearchResults(results);
        })
        .catch((cause) => {
          if (!cancelled) setError(errorMessage(cause));
        })
        .finally(() => {
          if (!cancelled) setLibrarySearchBusy(false);
        });
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [librarySearchQuery, workspace.course.id]);

  const selectedConversation = useMemo(
    () =>
      workspace.conversations.find((conversation) => conversation.id === selectedConversationId) ??
      null,
    [selectedConversationId, workspace.conversations],
  );

  const filteredConversations = useMemo(() => {
    const query = conversationSearchQuery.normalize('NFKC').trim().toLocaleLowerCase();
    if (!query) return workspace.conversations;
    return workspace.conversations.filter((conversation) =>
      conversation.title.normalize('NFKC').toLocaleLowerCase().includes(query),
    );
  }, [conversationSearchQuery, workspace.conversations]);
  const allConversationsWindow = useListWindow(
    filteredConversations.length,
    `${workspace.course.id}:${conversationSearchQuery}`,
  );

  const collapseLeftRail = useCallback(() => {
    window.localStorage.setItem(LEFT_RAIL_STORAGE_KEY, 'true');
    setLeftRailCollapsed(true);
  }, []);

  const expandLeftRail = useCallback(() => {
    window.localStorage.setItem(LEFT_RAIL_STORAGE_KEY, 'false');
    setLeftRailCollapsed(false);
  }, []);

  const collapseRightRail = useCallback(() => {
    window.localStorage.setItem(RIGHT_RAIL_STORAGE_KEY, 'true');
    setRightRailCollapsed(true);
  }, []);

  const expandRightRail = useCallback(() => {
    window.localStorage.setItem(RIGHT_RAIL_STORAGE_KEY, 'false');
    setRightRailCollapsed(false);
  }, []);

  const openAllConversations = useCallback(() => {
    setConversationSearchQuery('');
    setAllConversationsOpen(true);
    setMobilePanel(null);
  }, []);

  const handleImageSelection = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      setError(null);
      void addChatAttachments(files).catch((cause) => setError(errorMessage(cause)));
    },
    [addChatAttachments],
  );

  function attachToChat(files: ChatFileSource) {
    setError(null);
    setNotice(null);
    void addChatAttachments(files).catch((cause) => setError(errorMessage(cause)));
    if (typeof files === 'function') {
      if (compactLayout) preview.hide();
      else preview.setExpanded(false);
      requestAnimationFrame(() => composerTextareaRef.current?.focus({ preventScroll: true }));
    }
  }

  const { dragging: chatFileDragging, startDrag } = useChatFileDrop(
    chatDropTargetRef,
    !phoneLayout && !phonePage && !resource && !activeMiniLecture && !previewCoversChat,
    attachToChat,
  );

  const handleAttachmentSelection = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      setError(null);
      void addChatAttachments(files).catch((cause) => setError(errorMessage(cause)));
    },
    [addChatAttachments],
  );

  const createConversation = useCallback(() => {
    if (busyRef.current) return;
    changeConversation(null);
    setAttachedProblem(null);
    setDraft('');
    resetAttachments();
    setError(null);
    setMobilePanel(null);
    setPhonePage(null);
    if (!compactLayout && !inDesk) {
      setWorkspaceExpanded(false);
      openWorkspace();
    }
  }, [
    busyRef,
    changeConversation,
    setDraft,
    setPhonePage,
    resetAttachments,
    compactLayout,
    inDesk,
    openWorkspace,
    setWorkspaceExpanded,
  ]);

  const selectConversation = useCallback(
    (conversationId: string) => {
      if (conversationId === selection.current.id) {
        setMobilePanel(null);
        setPhonePage(null);
        return;
      }
      setAttachedProblem(null);
      changeConversation(conversationId);
      setMobilePanel(null);
      setPhonePage(null);
    },
    [selection, changeConversation, setPhonePage],
  );

  const saveCourseSettings = useCallback(async () => {
    if (!courseNameDraft.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const repository = await getLocalRepository();
      await repository.updateCourse({
        id: workspace.course.id,
        name: courseNameDraft,
        description: courseDescriptionDraft,
        courseCode: courseCodeDraft || null,
      });
      writeStoredCourseAvatarId(workspace.course.id, courseAvatarIdDraft);
      await onWorkspaceChanged();
      setNotice('课程信息已更新，并保存在当前设备。');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    courseAvatarIdDraft,
    setBusy,
    courseCodeDraft,
    courseDescriptionDraft,
    courseNameDraft,
    onWorkspaceChanged,
    workspace.course.id,
  ]);

  useChatDeleted(({ courseId, id }) => {
    if (courseId !== workspace.course.id) return;
    if (selection.current.id === id) changeConversation(null);
    if (conversationToDelete?.id === id) setConversationToDelete(null);
    if (workspace.conversations.some((chat) => chat.id === id)) {
      void onWorkspaceChanged().catch((cause) => setError(errorMessage(cause)));
    }
  });

  const deleteConversation = useCallback(async () => {
    if (!conversationToDelete || busy) return;
    setBusy(true);
    setError(null);
    try {
      const warning = await deleteChat(conversationToDelete, accountId, null);
      if (activeScope.current === wordScope) {
        setError(warning);
        setNotice(null);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [accountId, busy, conversationToDelete, setBusy, wordScope]);

  const openNotebook = useCallback(async (notebook: LocalNotebook) => {
    const requestId = ++notebookLoadRequestRef.current;
    setResourceBusy(true);
    setError(null);
    try {
      const repository = await getLocalRepository();
      const document = await loadNotebookForReading(repository, notebook.id);
      if (!document) throw new Error('本地找不到这个笔记本。');
      if (requestId !== notebookLoadRequestRef.current) return;
      setResource({ kind: 'notebook', document });
      setMobilePanel(null);
    } catch (cause) {
      if (requestId === notebookLoadRequestRef.current) setError(errorMessage(cause));
    } finally {
      if (requestId === notebookLoadRequestRef.current) setResourceBusy(false);
    }
  }, []);

  const openNotebookById = useCallback(
    (notebookId: string, chunkId?: string) => {
      const notebook = workspace.notebooks.find(({ id }) => id === notebookId);
      if (notebook) openNote(notebook, chunkId ? { chunkId } : undefined);
    },
    [openNote, workspace.notebooks],
  );

  // 课程菜单打开独立题库，工作空间则在预览栏内打开同一套题库。
  const openProblemBank = useCallback(() => {
    if (phoneLayout) onOpenProblemBank();
    else setPhonePage('problems');
    setMobilePanel(null);
  }, [onOpenProblemBank, phoneLayout, setPhonePage]);

  const { show: showDocument, tabs: openDocuments } = preview;
  const openPracticeFromBank = useCallback(
    (launch: ProblemBankLaunch) => {
      const problem = workspace.problems.find((item) => item.id === launch.initialProblemId);
      if (!problem) return;
      showDocument(
        practiceTab(openDocuments, problem, {
          ...launch,
          preferredLanguage: preferences.language,
        }),
      );
    },
    [showDocument, openDocuments, preferences.language, workspace.problems],
  );
  const askFromBank = (attachment: ProblemChatAttachment, move: ProblemCoachMove) => {
    if (pane) return pane.askProblem({ attachment, move });
    preview.hide();
    setLocalProblemChat({ id: 0, attachment, move });
  };
  const practiceTools = { gameInvite, onAskAgent: phoneLayout ? undefined : askFromBank };

  const openNotebookLibrary = useCallback(() => {
    setMobilePanel(null);
    setPhonePage('notes');
  }, [setPhonePage]);

  const openMemoryDialog = useCallback(
    (memoryId: string | null = null) => {
      setFocusedMemoryId(memoryId);
      setMobilePanel(null);
      setPhonePage('memory');
    },
    [setPhonePage],
  );

  function openArchivedPractice(item: PracticeCopy) {
    if (activeScope.current !== wordScope) return;
    if (compactLayout) preview.hide();
    else preview.setExpanded(false);
    const original = Array.from(
      conversationContentRef.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [],
    ).find((node) => 'practice:' + node.dataset.messageId === item.id);
    if (original) {
      requestAnimationFrame(() => original.scrollIntoView({ block: 'start' }));
      return;
    }
    setArchive({ item, scope: wordScope, conversation: selectedConversationId });
  }

  function openWorkspaceChat(id: string) {
    if (pane) return pane.open(workspace.course.id, id);
    chatShell?.onLocalNavigation();
    selectConversation(id);
    if (compactLayout) preview.hide();
    else preview.setExpanded(false);
  }

  function openFolder(folder: WorkspaceFolder) {
    if (pane && !pane.startFiles) return pane.openBeside(pane.key, workspace.course.id, { folder });
    preview.navigate(folder);
    preview.browse();
  }

  async function openWorkspaceSource(item: NativeTeachingEvidence) {
    const { workspaceKind: kind, workspaceFolder: folder, courseId } = item.metadata ?? {};
    const citation = workspaceCitation(item.metadata);
    const id = item.sourceId;
    setError(null);
    try {
      if (courseId && courseId !== workspace.course.id) throw Error();
      const current = visibleWorkspace(workspace, readCourseLayers(workspace.course.id));
      if (!kind || kind === 'folder') {
        // Older replies only recorded a folder and a label. Never guess by filename.
        const directory = ([...workspaceFolders, ...bankFolders, '临时文件'] as const).find(
          (name) => name === folder,
        );
        if (
          directory &&
          !(phoneLayout && ['题库', '题目', '错题本', '题库草稿', '课堂'].includes(directory))
        ) {
          openFolder(directory);
          return;
        }
      } else if (id) {
        if (kind === 'studentQuestions' && id === questionPath && canAskStudents) {
          openFolder(questionPath);
          return;
        }
        if (kind === 'directory') {
          const directory = (await listWorkspaceFolders(wordScope)).find((row) => row.id === id);
          if (!directory || activeScope.current !== wordScope) throw Error();
          openFolder(directory.id);
          return;
        }
        if (kind === 'temporary') {
          const row = (await listChatFiles(wordScope)).find((file) => file.id === id);
          if (!row || activeScope.current !== wordScope) throw Error();
          return await openTemporaryFile(
            preview,
            wordScope,
            row,
            (id) => void openMiniLecture({ id }),
            openArchivedPractice,
          );
        }
        if (kind === 'file') {
          const opened = preview.tabs.find(
            (tab) => tab.id === id && (tab.kind === 'doc' || tab.kind === 'ink'),
          );
          if (opened) return preview.show(opened, citation);
          const file = (await listWorkspaceFiles(wordScope)).find((f) => f.id === id);
          if (!file || activeScope.current !== wordScope) throw Error();
          return await openSavedFile(preview, wordScope, file, citation);
        }
        if (kind === 'notebook') {
          const note = current.notebooks.find((n) => n.id === id);
          if (note) return openNote(note, citation);
        }
        if (kind === 'problem' && !phoneLayout) {
          const problem = current.problems.find((p) => p.id === id);
          if (problem) return openQuestion(problem);
        }
        if (kind === 'memory' && current.memories.some((m) => m.id === id))
          return openMemoryDialog(id);
        if (kind === 'chat' && current.conversations.some((c) => c.id === id))
          return openWorkspaceChat(id);
        if (
          kind === 'session' &&
          !phoneLayout &&
          studentRecords &&
          studentSessions(workspace.course.id, studentRecords.state).some((s) => s.id === id)
        )
          return studentRecords.openSession(id);
      }
      throw Error();
    } catch {
      setError('无法打开引用的资料，请在当前课程工作空间确认它仍然可用。');
    }
  }

  const openCourseJar = useCallback(
    (courseId: string) => {
      if (courseId === workspace.course.id) {
        setFocusedMemoryId(null);
        setPhonePage('memory');
        return;
      }
      if (pane) return pane.openTool(courseId, 'memory');
      try {
        window.sessionStorage.setItem(OPEN_PHONE_PAGE_KEY, 'memory');
      } catch {
        // 存不了就只换课，不自动打开记忆页。
      }
      onSwitchCourse(courseId);
    },
    [onSwitchCourse, setPhonePage, workspace.course.id, pane],
  );

  useEffect(() => {
    try {
      window.sessionStorage.removeItem(OPEN_PHONE_PAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const closeMemoryDialog = useCallback(() => {
    setMemoryDialogOpen(false);
    setFocusedMemoryId(null);
  }, []);

  useEffect(() => {
    if (!memoryDialogOpen || !focusedMemoryId) return;
    const frame = window.requestAnimationFrame(() => {
      focusedMemoryRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      focusedMemoryRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusedMemoryId, memoryDialogOpen]);

  const isResearchCourse = workspace.course.purpose === 'research';

  const openProblem = useCallback(
    (problem: LocalProblem) => {
      const published = workspace.problems.filter((item) => item.status === 'published');
      const pool = published.some((item) => item.id === problem.id)
        ? published
        : workspace.problems.filter((item) => item.status !== 'archived');
      const ids = (pool.length ? pool : [problem]).map((item) => item.id);
      openPracticeFromBank({
        problemIds: ids,
        initialProblemId: problem.id,
      });
      setMobilePanel(null);
    },
    [openPracticeFromBank, workspace.problems],
  );

  const refreshReviewPracticeStatus = useCallback(() => {
    setReviewPlanStatusRevision((current) => current + 1);
  }, []);

  const openReviewPlanProblem = useCallback(
    (problemId: string, plan: NativeReviewPlan) => {
      const requestedIds = [...new Set(plan.tasks.flatMap((task) => task.problemIds ?? []))];
      const availableIds = requestedIds.filter((id) =>
        workspace.problems.some((problem) => problem.id === id),
      );
      if (!availableIds.includes(problemId)) return;
      onOpenPractice(
        { problemIds: availableIds, initialProblemId: problemId },
        refreshReviewPracticeStatus,
      );
    },
    [onOpenPractice, refreshReviewPracticeStatus, workspace.problems],
  );

  const openSearchResult = useCallback(
    (result: LocalCourseSearchResult) => {
      if (result.type === 'notebook') {
        const notebook = workspace.notebooks.find(({ id }) => id === result.resourceId);
        if (notebook) void openNotebook(notebook);
        return;
      }
      if (result.type === 'problem') {
        const problem = workspace.problems.find(({ id }) => id === result.resourceId);
        if (problem) openProblem(problem);
        return;
      }
      if (result.type === 'memory') {
        openMemoryDialog(result.id);
      }
    },
    [openMemoryDialog, openNotebook, openProblem, workspace.notebooks, workspace.problems],
  );

  const openSyllabusPicker = useCallback(() => {
    syllabusInputRef.current?.click();
  }, []);

  const hasSyllabusUploaded = useMemo(
    () =>
      workspace.notebooks.some((notebook) => notebook.tags.includes('syllabus')) ||
      scheduleItems.some((item) => item.source === 'syllabus'),
    [scheduleItems, workspace.notebooks],
  );

  const openMiniLecture = useCallback(
    async (deck: Pick<PersistedMiniLectureDeck, 'id'>) => {
      const requestId = ++miniLectureLoadRequestRef.current;
      setMiniLectureLoadingDeckId(deck.id);
      setError(null);
      try {
        const runtimeDeck = await loadChatLecture(deck.id);
        if (requestId !== miniLectureLoadRequestRef.current) return;
        setActiveMiniLecture(runtimeDeck);
      } catch (cause) {
        if (requestId === miniLectureLoadRequestRef.current) setError(errorMessage(cause));
      } finally {
        if (requestId === miniLectureLoadRequestRef.current) setMiniLectureLoadingDeckId(null);
      }
    },
    [miniLectureLoadRequestRef, setActiveMiniLecture, setMiniLectureLoadingDeckId],
  );

  const openRemoteMiniLecture = useCallback(
    async (lecture: NativeSyncedMiniLecture) => {
      const requestId = ++miniLectureLoadRequestRef.current;
      setMiniLectureLoadingDeckId(lecture.id);
      try {
        const manifest = await getNativeMiniLecture(lecture.id);
        const runtimeDeck = miniLectureManifestToRuntime(manifest);
        if (requestId === miniLectureLoadRequestRef.current) setActiveMiniLecture(runtimeDeck);
      } finally {
        if (requestId === miniLectureLoadRequestRef.current) setMiniLectureLoadingDeckId(null);
      }
    },
    [miniLectureLoadRequestRef, setActiveMiniLecture, setMiniLectureLoadingDeckId],
  );

  const executeLearningAction = useCallback(
    async (message: LocalMessage, action: NativeLearningAction, undo = false) => {
      if (busyLearningActionId) return;
      if (
        undo &&
        (action.status !== 'completed' ||
          !action.result?.output?.undoable ||
          action.result.output.undone)
      )
        return;
      if (
        isWorkspaceWrite(action.kind) &&
        (agentAccess === 'read' ||
          (!undo && action.status === 'completed') ||
          action.status === 'cancelled')
      ) {
        setError('Agent 当前无法执行此更改，请检查工作空间权限和建议状态。');
        return;
      }
      if (action.kind === 'practice.propose_generation') {
        const requested = payloadStringList(payloadRecord(action.payload).problemIds);
        const selected =
          message.metadata?.problemSelection?.problems.map((item) => item.problemId) ?? [];
        const saved = payloadStringList(payloadRecord(action.result?.output).problemIds);
        const problemIds = recommendedPracticeIds(
          requested.length ? requested : saved,
          selected,
          workspace.problems,
        );
        const launch = practiceLaunchForResults(
          problemIds.map((id) => ({ id })),
          problemIds[0],
          action.label,
        );
        if (!launch) {
          setError('本次推荐的题目在当前课程题库中不可用，请重新选择。');
          return;
        }
        setError(null);
        onOpenPractice(launch, refreshReviewPracticeStatus);
        return;
      }
      setBusyLearningActionId(action.id);
      setError(null);
      const payload = payloadRecord(action.payload);
      let summary = '';
      let output: Record<string, unknown> | undefined;
      try {
        const repository = await getLocalRepository();
        if (activeScope.current !== wordScope) throw new Error('课程已切换，请重新打开聊天。');
        if (undo) {
          summary =
            '已撤销' +
            (await undoChange(
              wordScope,
              action.id,
              preview.tabs.map((tab) => tab.id),
            ));
          output = { ...action.result?.output, undone: true, undoable: false };
        } else if (action.kind === 'workspace.propose_edit') {
          summary = await confirmFileChange(
            wordScope,
            action.id,
            payload,
            preview.tabs.map((tab) => tab.id),
          );
          output = { undoable: true };
        } else if (action.kind === 'workspace.propose_move') {
          if (activeScope.current !== wordScope) throw new Error('工作空间已切换，请重新整理。');
          const count = await confirmOrganization(
            wordScope,
            payload,
            preview.tabs.map((tab) => tab.id),
            action.id,
          );
          summary = '已移动 ' + count + ' 份个人文件';
          output = { count, undoable: true };
        } else if (action.kind === 'note.propose_write') {
          const { confirmWorkspaceNote } = await import('../ai/workspace-word');
          const name = await confirmWorkspaceNote(
            wordScope,
            workspace.course.id,
            message.id,
            payload,
            preview.tabs.map((tab) => tab.id),
            action.id,
          );
          summary = '已保存到个人笔记 · ' + name;
          output = { name, undoable: true };
        } else if (
          action.kind === 'calendar.propose_add' ||
          action.kind === 'calendar.propose_update' ||
          action.kind === 'calendar.propose_delete'
        ) {
          const change = await applyCalendarProposal(repository, message.id, action);
          summary =
            change.type === 'delete'
              ? '已从本机日历删除指定事项。'
              : '已写入本机日历：' + change.event.title;
          output = { eventId: change.event.id };
        } else if (action.kind === 'calendar.search' || action.kind === 'calendar.start_recent') {
          openCalendarDialog();
          summary = '已打开本机课程日历。';
        } else if (action.kind === 'memory.search') {
          openMemoryDialog();
          summary = '已打开本机学习记忆。';
        } else if (action.kind === 'memory.propose_write') {
          const visible = visibleWorkspace(workspace, readCourseLayers(workspace.course.id));
          const proposal = memoryProposal(visible, message.conversationId, action);
          const memory = await repository.upsertStudyMemory(proposal.memory);
          if (proposal.existingId)
            markMemoryReviewed(proposal.existingId, proposal.memory.updatedAt);
          await onWorkspaceChanged();
          void syncAppMemories(repository, workspace.course.id).catch((cause) =>
            console.warn('[memory-sync] push failed', cause),
          );
          summary = `已写入本机学习记忆：${memory.title}`;
          output = { memoryId: memory.id };
        } else if (action.kind === 'review_mode.request_choice') {
          setDraft('我想要讲解后再练题，请按这个方式继续。');
          summary = '已把复习方式带回输入框，仍由你确认发送。';
        } else if (action.kind === 'learner_progress.request_confirmation') {
          setDraft(
            payloadText(payload, 'question', 'prompt') || '请根据我的本机记录确认学习进度。',
          );
          summary = '已把进度确认问题带回输入框。';
        } else if (action.kind === 'web.search') {
          summary = '联网检索必须由平台在教学回合中完成；当前只展示已返回的检索证据。';
          setNotice(summary);
        } else {
          throw new Error('这个教学动作尚没有原生执行器。');
        }

        const nextAction: NativeLearningAction = {
          ...action,
          status: 'completed',
          result: {
            status: 'completed',
            executor: 'native-client',
            executedAt: Date.now(),
            summary,
            input: payload,
            output,
          },
        };
        const nextMetadata = {
          ...(message.metadata ?? {}),
          schemaVersion: 1 as const,
          learningActions: (message.metadata?.learningActions ?? []).map((item) =>
            item.id === action.id ? nextAction : item,
          ),
        };
        await repository.updateMessageMetadata(message.id, nextMetadata);
        const conversation = workspace.conversations.find(
          (item) => item.id === message.conversationId,
        );
        if (conversation)
          void pushConversation(repository, conversation).catch((cause) =>
            console.warn('[chat-sync] card update queued', cause),
          );
        setMessages((current) =>
          current.map((item) =>
            item.id === message.id ? { ...item, metadata: nextMetadata } : item,
          ),
        );
        if (action.kind !== 'memory.propose_write') setNotice(summary);
      } catch (cause) {
        const failure = errorMessage(cause);
        if (undo) {
          setError(failure);
          return;
        }
        const nextMetadata = {
          ...(message.metadata ?? {}),
          schemaVersion: 1 as const,
          learningActions: (message.metadata?.learningActions ?? []).map((item) =>
            item.id === action.id
              ? {
                  ...item,
                  status: 'failed' as const,
                  result: {
                    status: 'failed' as const,
                    executor: 'native-client' as const,
                    executedAt: Date.now(),
                    summary: failure,
                    input: payload,
                    error: failure,
                  },
                }
              : item,
          ),
        };
        const repository = await getLocalRepository();
        await repository.updateMessageMetadata(message.id, nextMetadata).catch(() => undefined);
        setMessages((current) =>
          current.map((item) =>
            item.id === message.id ? { ...item, metadata: nextMetadata } : item,
          ),
        );
        setError(failure);
      } finally {
        setBusyLearningActionId(null);
      }
    },
    [
      setMessages,
      setDraft,
      busyLearningActionId,
      agentAccess,
      wordScope,
      preview.tabs,
      workspace,
      onOpenPractice,
      onWorkspaceChanged,
      openMemoryDialog,
      refreshReviewPracticeStatus,
      applyCalendarProposal,
      openCalendarDialog,
    ],
  );

  const composerFormRef = useRef<HTMLFormElement | null>(null);
  const [autoSendTick, setAutoSendTick] = useState(0);
  const [attachedProblem, setAttachedProblem] = useState<ProblemChatAttachment | null>(null);
  const activeQuestionId = previewOpen ? preview.activeQuestionId : null;
  const toggleQuestion = (question: ProblemChatCard) => {
    if (activeQuestionId === question.id) preview.hide();
    else openQuestion(question);
  };
  // 提问前和历史消息共用一个资料入口，同一道题只列一次。
  const chatQuestions = useMemo(() => {
    const questions = new Map<string, ProblemChatCard>();
    if (attachedProblem?.courseId === workspace.course.id) {
      const { problemId: id, title } = attachedProblem;
      questions.set(id, { id, title });
    }
    for (const message of [...messages].reverse()) {
      if (message.role !== 'user') continue;
      const card = problemChatCard(message.metadata);
      if (card && !questions.has(card.id)) questions.set(card.id, card);
    }
    return Array.from(questions.values());
  }, [attachedProblem, messages, workspace.course.id]);
  const handledProblemChatRequestRef = useRef<ProblemChatRequest | null>(null);
  const { send, stopReply, stoppedReply, problemMoveRef, thinkingRecall, recentFiles } =
    useCourseChatSend({
      context: {
        workspace,
        wordScope,
        activeScope,
        currentSource,
        dirty: preview.dirty,
        studentRecords,
        courseLearningState,
        scheduleItems,
        courseStrength,
        phoneLayout,
        aiModel,
        agentAccess,
        canAskStudents,
      },
      conversation,
      attachments,
      draft,
      setDraft,
      chatAvailable,
      unavailableMessage: platformAiAccess.message,
      attachedProblem,
      interactionLog,
      setNotice,
      setError,
      onWorkspaceChanged,
    });

  useEffect(() => {
    if (!problemChatRequest || handledProblemChatRequestRef.current === problemChatRequest || busy)
      return;
    const { id, attachment, move } = problemChatRequest;
    // 打开课程聊天时平台能力可能还在检查，等结果出来再自动发送。
    if (move !== 'ask' && platformAiAccess.status === 'checking') return;
    handledProblemChatRequestRef.current = problemChatRequest;
    onProblemChatHandled?.(id);
    const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user');
    const sameProblem =
      attachedProblem?.problemId === attachment.problemId ||
      (scopeReady && problemChatCard(lastUserMessage?.metadata)?.id === attachment.problemId);
    // 换了一道题：开一段新聊天，旧对话不混进这道题。
    if (!sameProblem && selectedConversationId) createConversation();
    else setPhonePage(null);
    setAttachedProblem(attachment);
    setError(null);
    problemMoveRef.current = move;
    if (move === 'ask') {
      window.setTimeout(() => composerTextareaRef.current?.focus({ preventScroll: true }), 0);
      return;
    }
    setDraft(problemCoachUserText(move, 'zh-CN'));
    setAutoSendTick((tick) => tick + 1);
  }, [
    problemMoveRef,
    setDraft,
    attachedProblem,
    busy,
    createConversation,
    messages,
    onProblemChatHandled,
    platformAiAccess.status,
    problemChatRequest,
    scopeReady,
    selectedConversationId,
    setPhonePage,
  ]);

  const study: StudyOptions = {
    scope: wordScope,
    course: workspace.course.courseCode || workspace.course.name,
    session: studySession,
    onSource: openWorkspaceSource,
    visible: preview.practice,
    open: preview.showPractice,
    submitPaper:
      !busy && !preparingAttachments && chatAvailable
        ? (prompt, answerImages) => {
            if (compactLayout) preview.hide();
            else preview.setExpanded(false);
            void send(undefined, { prompt, answerImages });
          }
        : undefined,
    onPractice:
      currentSource && !busy && !preview.dirty.has(currentSource.id)
        ? (type) => {
            if (compactLayout) preview.hide();
            else preview.setExpanded(false);
            void send(undefined, {
              practice: true,
              prompt:
                '请根据《' +
                currentSource.name +
                '》的内容，在聊天中生成' +
                type +
                (type === '5 道手写练习题'
                  ? '，每道题都用独立的手写答题活动，整组练习使用同一个主题标题'
                  : '') +
                '，在开头注明工作空间来源。请用原创练习，不要直接透露答案。',
            });
          }
        : undefined,
  };

  // 快捷提问和教程里的默认问题：草稿就绪后立刻发送。
  useEffect(() => {
    if (autoSendTick) composerFormRef.current?.requestSubmit();
  }, [autoSendTick]);

  const renderSessionsPanel = (mobile = false) => (
    <SessionsPanel
      conversations={workspace.conversations}
      paging={conversationPaging}
      selectedConversationId={selectedConversationId}
      busy={busy}
      onBack={onBack}
      onClose={mobile ? closePanel : undefined}
      onCollapse={mobile ? undefined : collapseLeftRail}
      onCreateConversation={() => void createConversation()}
      onDeleteConversation={setConversationToDelete}
      onShowAllConversations={openAllConversations}
      onSelectConversation={selectConversation}
    />
  );

  const renderToolsPanel = (mobile = false) => (
    <CourseToolsPanel
      workspace={workspace}
      activeTool={activeTool}
      backendLabel={backendLabel}
      courseLearningState={courseLearningState}
      syllabusAvailable={syllabusAvailable}
      librarySearchBusy={librarySearchBusy}
      librarySearchQuery={librarySearchQuery}
      librarySearchResults={librarySearchResults}
      scheduleItems={scheduleItems}
      syllabusBusy={syllabusBusy}
      hasSyllabusUploaded={hasSyllabusUploaded}
      onAddSchedule={openNewSchedule}
      onClearCalendar={() => void clearCalendar()}
      onClose={mobile ? closePanel : undefined}
      onCollapse={mobile ? undefined : collapseRightRail}
      progressOnly={mobile && mobilePanel === 'progress'}
      onDeleteSchedule={deleteSchedule}
      onEditSchedule={openScheduleEditor}
      onCourseProgressChange={saveCourseProgress}
      onOpenCalendar={openCalendarDialog}
      onOpenNotebook={(notebook) => void openNotebook(notebook)}
      onOpenNotebookLibrary={openNotebookLibrary}
      onOpenProblemBank={openProblemBank}
      onOpenSearchResult={openSearchResult}
      onSearchQueryChange={setLibrarySearchQuery}
      onSaveCourseSettings={() => void saveCourseSettings()}
      onToolChange={setActiveTool}
      onUploadNotes={() => noteUploadInputRef.current?.click()}
      onUploadProblems={() => problemUploadInputRef.current?.click()}
      onUploadSyllabus={openSyllabusPicker}
      courseNameDraft={courseNameDraft}
      courseCodeDraft={courseCodeDraft}
      courseDescriptionDraft={courseDescriptionDraft}
      courseAvatarIdDraft={courseAvatarIdDraft}
      onCourseNameDraftChange={setCourseNameDraft}
      onCourseCodeDraftChange={setCourseCodeDraft}
      onCourseDescriptionDraftChange={setCourseDescriptionDraft}
      onOpenAvatarPicker={openAvatarPicker}
      courseSettingsBusy={busy}
    />
  );

  const compactSessionPanel = (
    <div className="compact-workspace-rail">
      <button type="button" onClick={onBack} aria-label="返回 聊天">
        <ArrowLeft size={17} />
      </button>
      <button type="button" onClick={expandLeftRail} aria-label="展开会话历史">
        <ChevronRight size={17} />
      </button>
      <button
        type="button"
        onClick={() => void createConversation()}
        disabled={busy}
        aria-label="新对话"
      >
        <Plus size={17} />
      </button>
      <button type="button" onClick={openAllConversations} aria-label="搜索全部会话">
        <Search size={17} />
      </button>
    </div>
  );

  const compactToolsPanel = (
    <div className="compact-workspace-rail">
      <button type="button" onClick={expandRightRail} aria-label="展开课程工具">
        <ChevronLeft size={17} />
      </button>
      <nav aria-label="课程工具">
        {courseTools.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            className={activeTool === id ? 'compact-rail-active' : undefined}
            onClick={() => {
              setActiveTool(id);
              expandRightRail();
            }}
            aria-label={label}
          >
            <Icon size={17} />
          </button>
        ))}
      </nav>
    </div>
  );

  const currentConversationTitle = selectedConversation?.title || '新聊天';
  const courseAvatarUrl = resolveNativeCourseAvatar(
    workspace.course.id,
    workspace.course.courseCode,
    courseAvatarIdDraft,
  );

  const hasMessages = messages.length > 0 || !!openPractice;

  const {
    conversationContentRef,
    visibleMessageCount,
    olderMessagesState,
    messageWindowStart,
    loadOlderMessages,
    scrollToBottomIfPinned,
    handleConversationScroll,
  } = useMessageWindow(
    conversation,
    workspace.course.id,
    pendingAttachments.length,
    hasMessages,
    wordScope,
    pane?.visible !== false,
  );
  const closePhonePage = () => {
    setPhonePage(null);
    // 没有标签时，返回就是离开这一页。
    if (compactLayout) setLearningPages([]);
    if (phonePageFromDrawerRef.current) setMobilePanel('sessions');
    phonePageFromDrawerRef.current = false;
  };
  // 空页面的「去聊天」：直接回到聊天，不再打开抽屉。
  const backToChat = () => {
    phonePageFromDrawerRef.current = false;
    closePhonePage();
  };
  useImperativeHandle(
    chatHomeRef,
    () => () => {
      phonePageFromDrawerRef.current = false;
      setMobilePanel(null);
      setHeaderMenuAnchor(null);
      setPhonePage(null);
    },
    [setPhonePage],
  );

  const visibleMessages = messages.slice(messageWindowStart);
  if (stoppedReply) visibleMessages.push(stoppedReply);
  const emptyChat = scopeReady && !historyError && !busy && !hasMessages;

  // 安卓返回键：依次关掉最上层的确认框、阅读器、课堂、二级页面和抽屉。
  useBackDismiss(Boolean(editor.draft), editor.closeScheduleEditor, 20);
  useBackDismiss(Boolean(conversationToDelete), () => setConversationToDelete(null));
  useBackDismiss(
    visible && focused && previewOpen,
    preview.folder === '设置' && !preview.active && !preview.practice
      ? (preview.back ?? preview.hide)
      : preview.hide,
  );
  useBackDismiss(!!avatarDialog, () => setAvatarDialog(null), 50);
  useBackDismiss(Boolean(resource), () => setResource(null));
  useBackDismiss(Boolean(activeMiniLecture), () => setActiveMiniLecture(null));
  useBackDismiss(Boolean(phonePage), closePhonePage);
  useBackDismiss(
    visible && currentSource?.kind === 'problem' && !!currentSource.launch,
    preview.browse,
  );
  useBackDismiss(phoneLayout && mobilePanel !== null, () => setMobilePanel(null));

  // iPad 的软键盘同样会挤占可视区域；桌面上可视区域不变，等于不生效。
  usePhoneKeyboardInset(true, workspaceRef, scrollToBottomIfPinned);

  // 输入框随文字变高，最多五六行。
  useLayoutEffect(() => {
    const textarea = composerTextareaRef.current;
    if (!textarea) return;
    let width = 0;
    const resize = () => {
      if (!textarea.clientWidth || width === textarea.clientWidth) return;
      width = textarea.clientWidth;
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight, 140)}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [draft]);

  // 手指在聊天记录上划动时收起键盘，和 ChatGPT 一样。
  const dismissKeyboardOnDrag = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    const touch = event.touches[0];
    if (!phoneLayout || !start || !touch) return;
    if (Math.abs(touch.clientY - start.y) < 12) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('.conversation-composer')) active.blur();
  };

  // 从屏幕左边缘往右划打开侧边栏；打开后往左划关上。
  const handleWorkspaceTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    if (!touch || event.touches.length > 1) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleWorkspaceTouchEnd = (event: ReactTouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!phoneLayout || !start || !touch || phonePage) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (mobilePanel === 'sessions') {
      if (dx < 0) setMobilePanel(null);
    } else if (!mobilePanel && dx > 0 && start.x <= 28) {
      setMobilePanel('sessions');
    }
  };

  // 手机上侧边栏是抽屉，打开二级页面时先收起、返回时再打开；iPad 和桌面上侧边栏常驻。
  const openFromDrawer = (open: () => void) => {
    if (phoneLayout) {
      phonePageFromDrawerRef.current = true;
      setMobilePanel(null);
    }
    open();
  };
  // 各端提供相同的题库和资料入口；加入课程的内容仍写入私有层。
  const materialKinds: CourseMaterialKind[] = ['notes', 'problems'];
  const enrolledCourse = courseMeta[workspace.course.id]?.accessRole === 'enrolled';
  const courseToolActions: DrawerLearningAction[] = [
    { id: 'materials', label: '上传', icon: FolderUp, open: () => setPhonePage('materials') },
    {
      id: 'notes',
      folder: '笔记',
      label: '笔记',
      icon: BookOpen,
      open: openNotebookLibrary,
      count: workspace.notebooks.length,
    },
    { id: 'progress', label: '学习进度', icon: Target, open: () => setPhonePage('progress') },
    {
      id: 'memory',
      folder: '记忆',
      label: '学习记忆',
      icon: Brain,
      open: () => openMemoryDialog(),
      count: workspace.memories.length,
    },
    {
      id: 'classroom',
      folder: '课堂',
      label: '课堂',
      icon: Presentation,
      open: () => setPhonePage('classroom'),
    },
    {
      id: 'problems',
      folder: '题库',
      label: '题库',
      icon: FileQuestion,
      open: openProblemBank,
      count: workspace.problems.length,
    },
  ];

  const floatSections = useMemo<LearningFloatSection[]>(() => {
    if (phoneLayout) return [];
    const sections: LearningFloatSection[] = [];
    const today = new Date().toLocaleDateString('en-CA');
    const horizon = new Date(Date.now() + 14 * 86_400_000).toLocaleDateString('en-CA');
    const upcoming = scheduleItems
      .filter((item) => item.status === 'active' && item.date >= today && item.date <= horizon)
      .sort((left, right) => left.date.localeCompare(right.date))
      .slice(0, 2);
    if (upcoming.length) {
      sections.push({
        id: 'upcoming',
        title: '接下来',
        rows: upcoming.map((item) => ({
          id: item.id,
          tool: 'calendar',
          icon: CalendarDays,
          label: item.title,
          hint: daysUntilLabel(item.date, today),
          open: openCalendarDialog,
        })),
      });
    }

    // 这次聊天产出的：推荐的题、复习计划、课堂、记下的记忆，各取最新一份。
    const outputs: LearningFloatSection['rows'] = [];
    const scrollTo = (messageId: string) =>
      document
        .querySelector(`[data-message-id="${CSS.escape(messageId)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const assistantMessages = messages.filter((message) => message.role === 'assistant').reverse();
    const selection = assistantMessages.find(
      (message) => message.metadata?.problemSelection?.problems.length,
    )?.metadata?.problemSelection;
    const selectedIds = (selection?.problems ?? [])
      .map(({ problemId }) => problemId)
      .filter((id) => workspace.problems.some((problem) => problem.id === id));
    if (selectedIds.length) {
      outputs.push({
        id: 'problems',
        tool: 'problems',
        icon: FileQuestion,
        label: selection?.title || '推荐的题',
        hint: `${selectedIds.length} 道`,
        open: () => onOpenPractice({ problemIds: selectedIds, initialProblemId: selectedIds[0] }),
      });
    }
    const planMessage = assistantMessages.find((message) => message.metadata?.reviewPlan);
    const plan = planMessage?.metadata?.reviewPlan;
    if (planMessage && plan) {
      outputs.push({
        id: 'plan',
        tool: 'progress',
        icon: Target,
        label: plan.title || '复习计划',
        hint: plan.tasks.length ? `${plan.tasks.length} 项` : undefined,
        open: () => scrollTo(planMessage.id),
      });
    }
    const lectureDeck = assistantMessages
      .map((message) => miniLectureDecksByMessageId.get(message.id))
      .find(Boolean);
    if (lectureDeck) {
      outputs.push({
        id: 'lecture',
        tool: 'classroom',
        icon: Presentation,
        label: lectureDeck.title || '这次的课堂',
        open: () => void openMiniLecture(lectureDeck),
      });
    }
    const caught = selectedConversationId
      ? workspace.memories.filter((memory) => memory.conversationId === selectedConversationId)
      : [];
    if (caught.length) {
      outputs.push({
        id: 'caught',
        tool: 'memory',
        icon: Brain,
        label: '记下的记忆',
        hint: `${caught.length} 颗`,
        open: () => openMemoryDialog(caught[0].id),
      });
    }
    if (outputs.length) sections.push({ id: 'outputs', title: '这次聊天', rows: outputs });

    // 回答引用到的笔记、资料、记忆和题，能在本机打开的才列出来。
    const sources: LearningFloatSection['rows'] = chatQuestions.map((question) => ({
      id: 'problem_bank:' + question.id,
      tool: 'problems',
      icon: FileQuestion,
      label: problemChatTitle(question.title).name,
      open: () => openQuestion(question),
    }));
    for (const file of [...pendingFiles, ...(recentFiles?.files ?? [])]) {
      sources.push({
        id: file.id,
        tool: 'notes',
        icon: FileText,
        label: file.name,
        open: () => openAttachment(file),
      });
    }
    const seen = new Set(sources.map((row) => row.id));
    for (const message of assistantMessages) {
      const candidates = message.metadata?.evidence ?? [];
      const references =
        message.metadata?.aiVersion === 'native-v2'
          ? citedEvidence(message.text, candidates)
          : candidates;
      for (const evidence of references) {
        const sourceId =
          evidence.sourceType === 'notebook' && typeof evidence.metadata?.notebookId === 'string'
            ? evidence.metadata.notebookId
            : evidence.sourceId;
        if (!FLOAT_SOURCE_TYPES.has(evidence.sourceType) || !sourceId) continue;
        const key = `${evidence.sourceType}:${sourceId}`;
        if (seen.has(key)) continue;
        seen.add(key);

        if (evidence.sourceType === 'memory') {
          const memory = workspace.memories.find(({ id }) => id === sourceId);
          if (memory)
            sources.push({
              id: key,
              tool: 'memory',
              icon: Brain,
              label: memory.title,
              open: () => openMemoryDialog(memory.id),
            });
        } else if (evidence.sourceType === 'problem_bank') {
          const problem = workspace.problems.find(({ id }) => id === sourceId);
          if (problem)
            sources.push({
              id: key,
              tool: 'problems',
              icon: FileQuestion,
              label: problem.title,
              open: () => openProblem(problem),
            });
        } else {
          const notebook = workspace.notebooks.find(({ id }) => id === sourceId);
          if (notebook)
            sources.push({
              id: key,
              tool: 'notes',
              icon: BookOpen,
              label: notebook.name,
              open: () => openNote(notebook),
            });
        }
      }
    }
    if (sources.length) {
      sections.push({
        id: 'sources',
        title: '来源',
        count: sources.length > 3 ? sources.length : undefined,
        rows: sources,
      });
    }

    // 好几天没复习、已经起雾的记忆。
    const reviewed = readReviewedMap();
    const stale = workspace.memories
      .map((memory) => ({ memory, freshness: memoryFreshness(memory, reviewed) }))
      .filter(({ freshness }) => freshness < STALE_FRESHNESS)
      .sort((left, right) => left.freshness - right.freshness);
    if (stale.length) {
      sections.push({
        id: 'review',
        title: '该复习',
        count: stale.length,
        rows: stale.slice(0, 2).map(({ memory }) => ({
          id: memory.id,
          tool: 'memory',
          icon: Brain,
          label: memory.title,
          open: () => openMemoryDialog(memory.id),
        })),
      });
    }
    return sections;
  }, [
    messages,
    miniLectureDecksByMessageId,
    onOpenPractice,
    openCalendarDialog,
    openMemoryDialog,
    openMiniLecture,
    openNote,
    openQuestion,
    chatQuestions,
    openAttachment,
    pendingFiles,
    recentFiles,
    openProblem,
    phoneLayout,
    scheduleItems,
    selectedConversationId,
    workspace.memories,
    workspace.notebooks,
    workspace.problems,
  ]);

  const openFiles = managed && !preview.tabs.length ? pane.openFiles : preview.reopen;
  // Resume the existing preview instead of opening a second copy of a document or practice.
  const resumePreview = preview.tabs.length > 0 || preview.practice;
  const newPaneChat = () => (pane ? pane.open(workspace.course.id) : createConversation());
  useChatTabStatus(
    {
      conversationId: selectedConversationId,
      title:
        previewOpen && pane
          ? preview.practice
            ? '练习记录'
            : currentSource?.name || '工作空间'
          : currentConversationTitle,
      files: !!pane && previewOpen,
      previewTab: !previewOpen
        ? undefined
        : (currentSource && !pane?.documents) || preview.practice
          ? 'document'
          : preview.tabs.length
            ? 'folder'
            : undefined,
      history: pane?.startFiles ? preview.history : undefined,
      wordCount: preview.tabs.filter((t) => t.kind === 'doc').length,
      busy: busy || preparingAttachments || preview.fileBusy,
      unsaved: !!draft || !!pendingAttachments.length || preview.dirty.size > 0,
      keep:
        (!!preview.folder &&
          !isNoteFolder(preview.folder) &&
          !isHandoutFolder(preview.folder) &&
          preview.folder !== '讲义' &&
          preview.folder !== '临时文件') ||
        !!preview.query ||
        preview.tabs.length > 0 ||
        !!attachedProblem ||
        !!openPractice ||
        !!phonePage,
    },
    scopeReady,
  );
  const renderPhoneDrawer = () => (
    <PhoneChatDrawer
      onOpenRecentChat={pane ? pane.open : onOpenRecentChat}
      pendingConversationId={pane?.pendingConversationId}
      generalChatClient={generalChatClient}
      homeHref={homeHref}
      learningActions={[]}
      courses={courses}
      onCreateCourse={onCreateCourse}
      onNewChat={
        pane
          ? () => pane.open(onNewChat ? null : workspace.course.id)
          : (onNewChat ?? createConversation)
      }
      selectedCourseId={workspace.course.id}
      selectedCourseAvatarUrl={courseAvatarUrl}
      conversations={workspace.conversations}
      paging={conversationPaging}
      onRemoteSearch={searchRemoteConversations}
      selectedConversationId={selectedConversationId}
      accountId={accountId}
      busyChatIds={pane?.busyChatIds}
      onCreateCourseChat={pane ? pane.openCourse : onCreateCourseChat}
      onOpenCourseTool={(id, page) => {
        if (pane) pane.openTool(id, page);
        else if (id === workspace.course.id) openFromDrawer(() => setPhonePage(page));
        else onOpenCourseTool(id, page);
      }}
      newChatDisabled={busy}
      onSelectConversation={pane ? (id) => pane.open(workspace.course.id, id) : selectConversation}
    />
  );
  const emptyChatSuggestions = (
    <div className="suggestion-row">
      {(workspace.course.id === PLATFORM_TUTORIAL_COURSE_ID
        ? [
            { text: PLATFORM_TUTORIAL_QUESTION, Icon: MessageCircle },
            { text: '课程从哪里来？', Icon: BookOpen },
            { text: '怎么删掉一门课？', Icon: Trash2 },
          ]
        : [
            { text: '我现在学到哪里了？', Icon: Compass },
            { text: '帮我安排今天复习', Icon: CalendarDays },
            phoneLayout
              ? { text: '拍一道题问 Agent', Icon: Camera }
              : { text: '给我开一个小测', Icon: FileQuestion },
            { text: '我最近哪里最薄弱？', Icon: Target },
          ]
      ).map(({ text: suggestion, Icon }) => (
        <button
          type="button"
          key={suggestion}
          data-onboarding={suggestion === PLATFORM_TUTORIAL_QUESTION ? 'tutorial-ask' : undefined}
          onClick={() => {
            if (suggestion === '拍一道题问 Agent') {
              imageInputRef.current?.click();
              return;
            }
            if (cards) {
              setInput(suggestion.slice(0, maxLength));
              composerTextareaRef.current?.focus();
              return;
            }
            setDraft(suggestion);
            // 教程里的默认问题点一下就直接问。
            if (workspace.course.id === PLATFORM_TUTORIAL_COURSE_ID)
              setAutoSendTick((tick) => tick + 1);
          }}
        >
          <Icon size={18} strokeWidth={1.7} aria-hidden />
          {suggestion}
        </button>
      ))}
    </div>
  );
  const phoneDrawer = renderPhoneDrawer();
  usePublishChatSidebar(phoneDrawer, focused);

  const bankProps = {
    canManageDrafts: currentCloud?.manage === true,
    workspace,
    layered: enrolledCourse,
    onContentChanged: resyncCourseContent,
    onUpload: materialKinds.includes('problems') ? () => setPhonePage('materials') : undefined,
    onUploadFiles: materialKinds.includes('problems')
      ? (files: File[]) => uploadFromPage('problems', files)
      : undefined,
  };

  return (
    <section
      ref={workspaceRef}
      inert={!visible}
      data-warm-side={
        pane?.recentWord && !visible && currentSource?.kind === 'doc' ? pane.side : undefined
      }
      data-chat-side={pane?.managed ? (pane.visible ? pane.side : 'hidden') : undefined}
      data-chat-reveal={pane?.reveal}
      onPointerDownCapture={(event) => {
        if (event.currentTarget.contains(event.target as Node)) pane?.focus();
      }}
      onFocusCapture={(event) => {
        if (event.currentTarget.contains(event.target)) pane?.focus();
      }}
      data-preview={previewOpen ? (previewCoversChat ? 'full' : 'split') : undefined}
      onTouchStart={phoneLayout ? handleWorkspaceTouchStart : undefined}
      onTouchEnd={phoneLayout ? handleWorkspaceTouchEnd : undefined}
      className={`course-workspace${phonePage === 'problems' ? ' is-bank-active' : ''}${compactLayout ? ' is-compact' : ''}${chatShell ? ' has-persistent-sidebar' : ''}${!compactLayout || learningPages.length ? ' has-learning-tabs' : ''}${!phoneLayout && hasMessages ? ' has-learning-rail' : ''}${phonePage && phonePage !== 'profile' && phonePage !== 'calendar' ? ' is-learning-active' : ''}${leftRailCollapsed ? ' workspace-left-collapsed' : ''}${
        rightRailCollapsed ? ' workspace-right-collapsed' : ''
      }${phoneLayout && mobilePanel === 'sessions' ? ' phone-drawer-open' : ''}${
        phoneLayout ? '' : ' is-split'
      }${!phoneLayout && splitSidebarCollapsed ? ' is-sidebar-collapsed' : ''}`}
      aria-label={`${workspace.course.name} 课程工作台`}
    >
      {!chatShell ? (
        <aside
          className="workspace-sidebar workspace-sidebar-left"
          inert={!phoneLayout && splitSidebarCollapsed}
        >
          {phoneLayout
            ? leftRailCollapsed
              ? compactSessionPanel
              : renderSessionsPanel()
            : phoneDrawer}
        </aside>
      ) : null}

      <main
        ref={chatDropTargetRef}
        inert={previewCoversChat}
        className={`conversation-workspace${emptyChat ? ' is-empty-chat' : ''}`}
      >
        {phoneLayout && emptyChat && !phonePage && mobilePanel !== 'sessions' ? (
          <ChatAurora />
        ) : null}
        {updateNoteText ? (
          <CourseUpdateCard text={updateNoteText} onClose={() => setUpdateNote(null)} />
        ) : null}
        {chatFileDragging ? (
          <div className="chat-file-drop-overlay" role="status">
            <div>
              <CloudUpload size={36} strokeWidth={1.5} />
              <strong>松开以添加到聊天</strong>
              <span>文件将作为附件加入当前草稿</span>
            </div>
          </div>
        ) : null}
        {phoneLayout && mobilePanel === 'sessions' ? (
          <button
            type="button"
            className="phone-drawer-dismiss"
            onClick={() => setMobilePanel(null)}
            aria-label="关闭菜单"
          />
        ) : null}
        <header
          className="phone-chat-header"
          data-tauri-drag-region={
            document.documentElement.classList.contains('platform-macos') ? 'deep' : undefined
          }
        >
          <div className="chat-header-start">
            {phoneLayout ? (
              <button
                type="button"
                className="phone-glass-button"
                onClick={() => setMobilePanel('sessions')}
                aria-label="打开菜单"
                data-onboarding="drawer"
              >
                <Menu size={20} strokeWidth={1.8} />
              </button>
            ) : phonePage === 'problems' || previewCoversChat ? null : chatShell ? (
              <ChatSidebarToggle />
            ) : (
              <button
                type="button"
                className="phone-glass-button"
                onClick={() => setLocalSidebarCollapsed((collapsed) => !collapsed)}
                aria-label={sidebarLabel}
                title={sidebarLabel}
                data-onboarding={splitSidebarCollapsed ? 'drawer' : undefined}
              >
                <PanelLeft size={20} strokeWidth={1.8} />
              </button>
            )}
            {!phonePage && !previewCoversChat && pane?.singleTabs}
          </div>
          <div className="phone-chat-title">
            {compactLayout ? (
              <button
                type="button"
                className="phone-chat-title-button"
                aria-haspopup="menu"
                aria-expanded={Boolean(headerMenuAnchor)}
                data-onboarding="course-menu"
                onClick={(event) => {
                  const anchor = event.currentTarget;
                  setHeaderMenuAnchor((current) => (current ? null : anchor));
                }}
              >
                <span>
                  <strong>
                    {workspace.course.courseCode || workspace.course.name}
                    <ChevronDown size={14} strokeWidth={2} aria-hidden />
                  </strong>
                  <small>{currentConversationTitle}</small>
                </span>
              </button>
            ) : (
              <span>
                <strong>
                  {pane?.split && !phonePage ? (
                    <button
                      type="button"
                      className="chat-course-files"
                      onClick={openFiles}
                      title="打开课程工作空间"
                    >
                      {workspace.course.courseCode || workspace.course.name}
                    </button>
                  ) : (
                    workspace.course.courseCode || workspace.course.name
                  )}
                </strong>
                <small>{currentConversationTitle}</small>
              </span>
            )}
          </div>
          <div className="cp-chat-actions">
            <button
              type="button"
              className="phone-chat-new"
              onClick={() => void newPaneChat()}
              disabled={busy}
              aria-label="新聊天"
            >
              <SquarePen size={18} strokeWidth={1.8} aria-hidden />
              <span>新聊天</span>
            </button>
            {!phonePage &&
              !previewOpen &&
              !pane?.split &&
              !pane?.tabHeader &&
              (pane && !resumePreview ? (
                <ChatSplitButton />
              ) : (
                <button
                  type="button"
                  className="phone-glass-button cp-trigger"
                  title="资料预览"
                  aria-label="资料预览"
                  onClick={preview.reopen}
                >
                  <PanelRight size={20} strokeWidth={1.8} />
                </button>
              ))}
          </div>
        </header>

        <div
          ref={conversationContentRef}
          className="conversation-content"
          aria-busy={!scopeReady}
          onScroll={handleConversationScroll}
          onTouchMove={phoneLayout ? dismissKeyboardOnDrag : undefined}
        >
          {historyError ? (
            <div role="alert" className="chat-history-status">
              {historyError}
              <button type="button" onClick={retryHistory}>
                重试
              </button>
            </div>
          ) : !scopeReady ? (
            <div className="chat-history-status">
              <GlassSkeletonRows rows={3} height={13} label="正在读取对话…" />
            </div>
          ) : !hasMessages ? (
            <div className="conversation-empty-state">
              {!phonePage && <ChatFlight />}
              <h2>今天想从哪里开始？</h2>
              {compactLayout ? emptyChatSuggestions : null}
            </div>
          ) : (
            <StudyContext.Provider value={study}>
              <div
                className="message-stream"
                aria-label={selectedConversation?.title || '当前会话'}
              >
                {messageWindowStart > 0 || olderMessageCursor ? (
                  <GlassLoadMore
                    placement="start"
                    rootMargin="480px 0px 0px 0px"
                    state={messageWindowStart > 0 ? 'idle' : olderMessagesState}
                    onLoadMore={loadOlderMessages}
                    watchKey={`${messages.length}:${visibleMessageCount}`}
                  />
                ) : null}
                {visibleMessages.map((message, offset) => {
                  const index = messageWindowStart + offset;
                  let askedBy = '';
                  for (let back = index - 1; back >= 0 && message.role === 'assistant'; back -= 1) {
                    if (messages[back].role === 'user') {
                      askedBy = messages[back].text;
                      break;
                    }
                  }
                  const nonLectureActions = (message.metadata?.learningActions ?? []).filter(
                    (action) =>
                      (agentAccess !== 'read' ||
                        !isWorkspaceWrite(action.kind) ||
                        action.status === 'completed') &&
                      action.kind !== 'classroom.propose_temporary_explanation' &&
                      action.kind !== 'image.propose_generation' &&
                      !(phoneLayout && action.kind === 'practice.propose_generation'),
                  );
                  return (
                    <article
                      className={`chat-message chat-message-${message.role}`}
                      key={message.id}
                      data-message-id={message.id}
                    >
                      {message.role !== 'user' ? (
                        <img
                          src={resolveNativeCourseAvatar(
                            workspace.course.id,
                            workspace.course.courseCode,
                            courseAvatarIdDraft,
                          )}
                          alt=""
                          aria-hidden
                        />
                      ) : null}
                      <div>
                        {message === stoppedReply ? (
                          <>
                            {message.text && <ChatRichText text={message.text} />}
                            <small className="chat-stopped" role="status">
                              已停止生成
                            </small>
                          </>
                        ) : message.id.startsWith('stream-') && !message.text ? (
                          <RecallThinking
                            recall={
                              thinkingRecall?.messageId === message.id ? thinkingRecall : null
                            }
                          />
                        ) : (
                          <ChatInteraction.Provider
                            value={{
                              messageId:
                                message.role === 'assistant' && !message.id.startsWith('stream-')
                                  ? message.id
                                  : undefined,
                              report: interactionLog.report,
                              ask:
                                !busy && message.role === 'assistant'
                                  ? (prompt, image) => void send(undefined, { prompt, image })
                                  : undefined,
                            }}
                          >
                            <ChatMessageContent
                              message={message}
                              attachments={
                                recentFiles?.sentAt === message.createdAt
                                  ? recentFiles.files
                                  : undefined
                              }
                              onPreview={openAttachment}
                              onOpenWorkspace={openWorkspaceSource}
                              onOpenNotebookId={openNotebookById}
                              onOpenMemoryId={openMemoryDialog}
                              activeQuestionId={activeQuestionId}
                              onToggleQuestion={toggleQuestion}
                            />
                          </ChatInteraction.Provider>
                        )}
                        {message.metadata?.reviewPlan && !phoneLayout ? (
                          <NativeReviewPlanCard
                            courseId={workspace.course.id}
                            plan={message.metadata.reviewPlan}
                            problems={workspace.problems}
                            addedScheduleIds={scheduleIdSet}
                            statusRevision={reviewPlanStatusRevision}
                            onOpenProblem={openReviewPlanProblem}
                            onToggleCalendar={toggleReviewPlanCalendar}
                          />
                        ) : null}
                        {nonLectureActions.length ? (
                          <NativeLearningActions
                            actions={nonLectureActions}
                            busyActionId={busyLearningActionId}
                            compact
                            onViewMemory={(memoryId) => {
                              const memory = visibleWorkspace(
                                workspace,
                                readCourseLayers(workspace.course.id),
                              ).memories.find((item) => item.id === memoryId);
                              if (!memory) return setError('这条记忆已删除或不可用。');
                              preview.show({
                                kind: 'memory',
                                id: 'memory:' + memoryId,
                                memoryId,
                                name: memory.title || memory.text,
                              });
                            }}
                            onExecute={(action) => void executeLearningAction(message, action)}
                            onUndo={
                              agentAccess === 'confirm'
                                ? (action) => void executeLearningAction(message, action, true)
                                : undefined
                            }
                          />
                        ) : null}
                        {accountId &&
                        message.role === 'assistant' &&
                        !message.id.startsWith('stream-') &&
                        askedBy.trim() &&
                        message.text.trim() ? (
                          <ChatVideo
                            key={JSON.stringify([wordScope, message.id])}
                            scope={wordScope}
                            messageId={message.id}
                            question={askedBy}
                            reply={message.text}
                            available={chatAvailable}
                          />
                        ) : null}
                        <time>{formatRelativeTime(message.createdAt)}</time>
                      </div>
                    </article>
                  );
                })}
                {openPractice && (
                  <ChatInteraction.Provider
                    value={{
                      messageId: openPractice.id,
                      report: (summary) =>
                        interactionLog.report(summary + '\n归档练习：' + openPractice.context),
                      ask: busy
                        ? undefined
                        : (prompt, image) => void send(undefined, { prompt, image }),
                    }}
                  >
                    <ArchivedPractice
                      key={openPractice.id}
                      item={openPractice}
                      study={study}
                      close={() => setArchive(null)}
                    />
                  </ChatInteraction.Provider>
                )}
              </div>
            </StudyContext.Provider>
          )}
        </div>

        <footer className="conversation-composer-footer">
          {!phoneLayout &&
          attachedProblem?.courseId === workspace.course.id &&
          !messages.some(
            (message) =>
              message.role === 'user' &&
              problemChatCard(message.metadata)?.id === attachedProblem.problemId,
          ) ? (
            <ProblemChatCardChip
              key={attachedProblem.problemId}
              title={attachedProblem.title}
              active={activeQuestionId === attachedProblem.problemId}
              onClick={() =>
                toggleQuestion({ id: attachedProblem.problemId, title: attachedProblem.title })
              }
            />
          ) : null}
          <AttachmentStrip
            pending={pendingAttachments}
            onPreview={openAttachment}
            onRemove={removeAttachment}
          />
          {cards}
          <form
            className="conversation-composer"
            ref={composerFormRef}
            inert={pane?.leaving}
            data-onboarding="composer"
            data-onboarding-course={workspace.course.id}
            data-onboarding-busy={busy ? '' : undefined}
            onSubmit={(event) => void send(event)}
          >
            <button
              type="button"
              className="composer-icon-button"
              onClick={() => attachmentInputRef.current?.click()}
              aria-label="添加照片或文件"
              title="照片、PDF、Word、PPT、文本"
            >
              <Plus size={18} />
            </button>
            <div className="composer-course-tools">
              <ChatScopePicker
                courses={courses}
                courseId={workspace.course.id}
                courseAvatarUrl={courseAvatarUrl}
                allowGeneralChat={browserApp}
                locked={
                  !scopeReady ||
                  !!historyError ||
                  busy ||
                  messages.length > 0 ||
                  !!(
                    inDesk &&
                    (pendingAttachments.length ||
                      preparingAttachments ||
                      preview.tabs.length ||
                      attachedProblem)
                  )
                }
                onChange={
                  pane
                    ? (id) => pane.changeScope(id, draft)
                    : onChangeChatScope
                      ? (id) => onChangeChatScope(id, draft)
                      : undefined
                }
              />
              <AgentAccessPicker value={agentAccess} onChange={setAgentAccess} />
            </div>
            <textarea
              ref={composerTextareaRef}
              onPaste={(event) => {
                const files = clipboardFiles(event.clipboardData);
                if (!files.length) return;
                event.preventDefault();
                setError(null);
                void addChatAttachments(files).catch((cause) => setError(errorMessage(cause)));
              }}
              rows={1}
              maxLength={maxLength}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                chatAvailable
                  ? `问 ${workspace.course.courseCode || workspace.course.name} 一个问题`
                  : platformAiAccess.message
              }
            />
            <button
              type="button"
              className="model-chip"
              onClick={() => {
                setActiveTool('settings');
                expandRightRail();
                if (window.matchMedia('(max-width: 1120px)').matches) setMobilePanel('tools');
              }}
            >
              <Cpu size={13} />
              <span>
                {chatAvailable
                  ? `OpenAI · ${aiModel
                      .replace('gpt-5.6-', '')
                      .replace(/^./, (value) => value.toUpperCase())}`
                  : platformAiAccess.status === 'checking'
                    ? '正在检查平台 AI'
                    : platformAiAccess.status === 'unauthorized'
                      ? '平台 AI · 需登录'
                      : '平台 AI · 暂不可用'}
              </span>
              <ChevronRight size={13} />
            </button>
            <VoiceInputButton
              disabled={!chatAvailable}
              value={input}
              onChange={(value) => {
                if (value.length <= maxLength) setInput(value);
                else setError('语音和引用超过 4000 字，请缩短草稿。');
              }}
            />
            <ChatSendButton
              onStop={stopReply}
              disabled={
                !scopeReady ||
                !!historyError ||
                preparingAttachments ||
                (!draft.trim() && !pendingImages.length && !pendingFiles.length) ||
                busy ||
                !chatAvailable
              }
              label={chatAvailable ? '发送' : platformAiAccess.message}
              title={chatAvailable ? undefined : platformAiAccess.message}
            />
          </form>
          {!compactLayout && emptyChat ? (
            <div className="conversation-empty-state empty-chat-suggestions">
              {emptyChatSuggestions}
            </div>
          ) : null}
          <p role="status" className="composer-notice composer-sync">
            {currentCloud?.status}
          </p>
          {notice ? <p className="composer-notice">{notice}</p> : null}
          {error ? <p className="composer-error">{error}</p> : null}
        </footer>
      </main>

      {previewOpen && !previewCoversChat && <WorkspaceDivider />}
      {(preview.shown || preview.tabs.length > 0 || preview.bankPage) && (
        <CoursePreview
          study={study}
          preview={{
            ...preview,
            shown: previewOpen && visible,
            expanded: managed ? false : preview.expanded,
          }}
          layered={enrolledCourse}
          courseVisibility={courseMeta[workspace.course.id]?.visibility}
          wordScope={wordScope}
          agentAccess={agentAccess}
          onQuote={(name, text, origin) => {
            const quote = selectedQuote(name, text);
            if (pane?.startFiles) {
              if (quotePrefix([quote]).length > COURSE_DRAFT_LIMIT) return false;
              pane.quoteHandout(quote, origin);
              return true;
            }
            if (!addQuote(quote)) return false;
            if (compactLayout || managed) preview.hide();
            else preview.setExpanded(false);
            return true;
          }}
          courseSettings={
            <CourseSettings
              course={workspace.course}
              role={settingsRole}
              preferences={preferences}
              defaultStrength={phoneResponseStrength}
              onPreferences={changePreferences}
              summary={courses.find((course) => course.id === workspace.course.id)}
              meta={courseMeta[workspace.course.id]}
              preview={preview}
              agentAccess={agentAccess}
              onAgentAccess={setAgentAccess}
              onAvatar={() => openAvatarPicker('workspace')}
              onWorkspaceChanged={onWorkspaceChanged}
            />
          }
          problemBank={
            <ProblemBankPage
              {...bankProps}
              workspaceNavigation={preview}
              onBack={preview.back ?? (() => preview.navigate('题库'))}
              onPractice={openPracticeFromBank}
            />
          }
          practiceTools={practiceTools}
          questions={chatQuestions}
          chat={{
            ...conversationPaging,
            totalCount: conversationPage.totalCount,
            activeId: selectedConversationId,
            remove: setConversationToDelete,
            open: openWorkspaceChat,
          }}
          workspace={workspace}
          studentRecords={studentRecords}
          syncEnabled={!!currentCloud}
          canManageHandouts={currentCloud?.manage === true}
          teacherHandoutsVisible={currentCloud?.teacherHandoutsVisible === true}
          onTeacherVisibilityChange={(teacherHandoutsVisible) =>
            setCloud((prev) =>
              prev.scope === wordScope ? { ...prev, teacherHandoutsVisible } : prev,
            )
          }
          onOpenPractice={openArchivedPractice}
          teacherOwner={teacherOwner}
          canBrowseStudents={teacherOwner || canAskStudents}
          onDeleteMemory={async (id) => {
            await deleteCourseMemory(await getLocalRepository(), workspace.course.id, id);
            await onWorkspaceChanged();
          }}
          onOpenPage={setPhonePage}
          attachments={pendingAttachments}
          chatFiles={{ add: attachToChat, startDrag }}
          onOpenChatLecture={(id) => void openMiniLecture({ id })}
          compact={compactLayout}
          onRead={(notebook) => {
            preview.hide();
            void openNotebook(notebook);
          }}
        />
      )}
      {!pane?.split && visible && !phoneLayout && hasMessages && !previewOpen ? (
        <LearningFloatCard
          actions={courseToolActions}
          sections={floatSections}
          onOpenFolder={openFolder}
        />
      ) : null}

      {headerMenuAnchor ? (
        <CourseToolsMenu
          anchor={headerMenuAnchor}
          align="center"
          courseName={workspace.course.courseCode || workspace.course.name}
          onClose={() => setHeaderMenuAnchor(null)}
          onSelect={(page) => {
            setHeaderMenuAnchor(null);
            courseToolActions.find((action) => action.id === page)?.open();
          }}
        />
      ) : null}

      {!compactLayout || learningPages.length ? (
        <LearningWorkspaceTabs
          compact={compactLayout}
          onBack={closePhonePage}
          onOpenMenu={setHeaderMenuAnchor}
          pages={learningPages}
          activePage={
            phonePage && phonePage !== 'profile' && phonePage !== 'calendar' ? phonePage : null
          }
          onSelect={setPhonePage}
          onChat={() => setPhonePage(null)}
          renderPage={(page) => (
            <>
              {page === 'materials' ? (
                <CourseMaterialsPage
                  notebooks={workspace.notebooks}
                  problems={workspace.problems}
                  onImport={importMaterialFile}
                  onImported={onWorkspaceChanged}
                  onOpenNotes={() => setPhonePage('notes')}
                  onOpenProblems={() => setPhonePage('problems')}
                  kinds={materialKinds}
                  initialUpload={pendingMaterialUpload}
                  onInitialUploadTaken={() => setPendingMaterialUpload(null)}
                />
              ) : null}
              {page === 'notes' ? (
                <PhoneNotesPage
                  workspace={workspace}
                  onBack={() => closeLearningPage(page)}
                  onUpload={() => setPhonePage('materials')}
                  onUploadFiles={(files) => uploadFromPage('notes', files)}
                  layered={enrolledCourse}
                  onContentChanged={resyncCourseContent}
                />
              ) : null}
              {page === 'progress' ? (
                <PhoneProgressPage
                  learningState={courseLearningState}
                  notebooks={workspace.notebooks}
                  onProgressChange={saveCourseProgress}
                  onOpenNotebook={(notebook) => void openNotebook(notebook)}
                  onBack={() => closeLearningPage(page)}
                  onUpload={() => setPhonePage('materials')}
                />
              ) : null}
              {page === 'classroom' ? (
                <PhoneClassroomPage
                  courseId={workspace.course.id}
                  conversations={workspace.conversations}
                  revision={courseDataRevision}
                  loadingDeckId={miniLectureLoadingDeckId}
                  onOpenDeck={(deck) => void openMiniLecture(deck)}
                  onOpenRemoteDeck={openRemoteMiniLecture}
                  onBack={() => closeLearningPage(page)}
                  onChat={backToChat}
                />
              ) : null}
              {page === 'problems' ? (
                <div className="phone-page phone-page-overlay split-problem-bank">
                  <StandaloneProblemBank
                    {...bankProps}
                    onBack={() => closeLearningPage(page)}
                    preferredLanguage={preferences.language}
                    linkedPractice={linkedPractice}
                    practiceTools={practiceTools}
                    onPractice={
                      !compactLayout && pane && !pane.startFiles ? openPracticeFromBank : undefined
                    }
                  />
                </div>
              ) : null}
              {page === 'memory' ? (
                <PhoneMemoryPage
                  courseId={workspace.course.id}
                  courseLabel={workspace.course.courseCode || workspace.course.name}
                  backgroundUrl={profileThemeForAvatar(courseAvatarUrl)?.galaxyUrl}
                  notebooks={workspace.notebooks}
                  memories={workspace.memories}
                  focusedMemoryId={focusedMemoryId}
                  onBack={() => {
                    closeLearningPage(page);
                    setFocusedMemoryId(null);
                  }}
                  onChat={backToChat}
                />
              ) : null}
            </>
          )}
        />
      ) : null}

      <aside className="workspace-sidebar workspace-sidebar-right">
        {rightRailCollapsed ? compactToolsPanel : renderToolsPanel()}
      </aside>

      {mobilePanel ? (
        <div className="mobile-panel-layer">
          <button
            type="button"
            className="mobile-panel-backdrop"
            onClick={() => setMobilePanel(null)}
            aria-label="关闭面板"
          />
          <aside
            className={`mobile-slide-panel mobile-slide-panel-${mobilePanel}${
              mobilePanel === 'sessions' && phoneLayout ? ' mobile-slide-panel-drawer' : ''
            }`}
            aria-label={
              mobilePanel === 'sessions'
                ? '会话历史'
                : mobilePanel === 'progress'
                  ? '学习进度'
                  : '课程工具'
            }
          >
            {mobilePanel === 'sessions' && phoneLayout
              ? renderPhoneDrawer()
              : mobilePanel === 'sessions'
                ? renderSessionsPanel(true)
                : renderToolsPanel(true)}
          </aside>
        </div>
      ) : null}

      {allConversationsOpen ? (
        <div className="native-dialog-layer">
          <button
            type="button"
            className="native-dialog-backdrop"
            onClick={() => setAllConversationsOpen(false)}
            aria-label="关闭全部会话"
          />
          <section
            className="native-action-dialog native-conversation-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="native-all-conversations-title"
          >
            <header>
              <div>
                <span>当前课程</span>
                <h2 id="native-all-conversations-title">全部会话</h2>
              </div>
              <button
                type="button"
                className="round-ghost-button"
                onClick={() => setAllConversationsOpen(false)}
                aria-label="关闭"
              >
                <X size={17} />
              </button>
            </header>
            <label className="native-dialog-search">
              <Search size={16} />
              <input
                type="search"
                value={conversationSearchQuery}
                onChange={(event) => setConversationSearchQuery(event.target.value)}
                placeholder="搜索会话标题"
                autoFocus
              />
            </label>
            <nav className="native-conversation-results" aria-label="全部课程会话">
              {filteredConversations.length ? (
                filteredConversations.slice(0, allConversationsWindow.count).map((conversation) => (
                  <button
                    type="button"
                    key={conversation.id}
                    className={
                      conversation.id === selectedConversationId
                        ? 'native-conversation-result native-conversation-result-active'
                        : 'native-conversation-result'
                    }
                    onClick={() => {
                      selectConversation(conversation.id);
                      setAllConversationsOpen(false);
                    }}
                  >
                    <MessageCircle size={15} />
                    <span>
                      <strong>{conversation.title}</strong>
                      <small>{formatRelativeTime(conversation.updatedAt)}</small>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                ))
              ) : (
                <LearningEmptyState title="没有找到匹配的会话" compact />
              )}
              {filteredConversations.length ? (
                <ConversationListEnd
                  listWindow={allConversationsWindow}
                  paging={conversationSearchQuery.trim() ? undefined : conversationPaging}
                  length={filteredConversations.length}
                />
              ) : null}
            </nav>
            <footer>
              <span>
                共 {Math.max(conversationPage.totalCount, workspace.conversations.length)} 个会话
              </span>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setAllConversationsOpen(false);
                  void createConversation();
                }}
                disabled={busy}
              >
                <Plus size={15} />
                新对话
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      <MiniLectureClassroom
        key={
          activeMiniLecture
            ? `${activeMiniLecture.id}:${activeMiniLecture.updatedAt}`
            : 'closed-mini-lecture'
        }
        deck={activeMiniLecture}
        onClose={() => {
          miniLectureLoadRequestRef.current += 1;
          setMiniLectureLoadingDeckId(null);
          setActiveMiniLecture(null);
        }}
      />
      {memoryDialogOpen ? (
        <NativeWorkspaceDialog
          open={memoryDialogOpen}
          onClose={closeMemoryDialog}
          title="学习记忆"
          description="查看平台对本课程学习状态的理解。"
          labelledBy="native-memory-title"
        >
          <div className="native-workspace-panel">
            <header className="native-workspace-panel-header">
              <div>
                <h2 id="native-memory-title">学习记忆</h2>
                <p>用于记录掌握点、薄弱点和下一步学习动作。</p>
              </div>
              <button
                type="button"
                className="round-ghost-button"
                onClick={closeMemoryDialog}
                aria-label="关闭"
              >
                <X size={17} />
              </button>
            </header>
            <div className="native-workspace-panel-body">
              <div className="native-memory-summary">
                <span>
                  <Brain size={18} />
                </span>
                <div>
                  <strong>{workspace.memories.length} 条本机记忆</strong>
                  <small>仅保存在当前设备。</small>
                </div>
              </div>
              <div className="native-memory-list">
                {workspace.memories.length ? (
                  [...workspace.memories]
                    .sort((left, right) => {
                      if (left.id === focusedMemoryId) return -1;
                      if (right.id === focusedMemoryId) return 1;
                      return right.updatedAt - left.updatedAt;
                    })
                    .map((memory) => (
                      <article
                        key={memory.id}
                        ref={memory.id === focusedMemoryId ? focusedMemoryRef : undefined}
                        className={memory.id === focusedMemoryId ? 'is-focused' : undefined}
                        tabIndex={memory.id === focusedMemoryId ? -1 : undefined}
                      >
                        <header>
                          <span>{memory.kind || memory.targetType || '学习状态'}</span>
                          <time>{formatRelativeTime(memory.updatedAt)}</time>
                        </header>
                        <h3>{memory.title}</h3>
                        <p>{memory.text}</p>
                        {memory.reason ? <small>{memory.reason}</small> : null}
                      </article>
                    ))
                ) : (
                  <LearningEmptyState
                    title="当前课程还没有学习记忆"
                    hint="完成对话、做题或确认学习进度后会逐步积累。"
                    compact
                  />
                )}
              </div>
            </div>
          </div>
        </NativeWorkspaceDialog>
      ) : null}

      {avatarDialog ? (
        <div className="native-dialog-layer">
          <button
            type="button"
            className="native-dialog-backdrop"
            onClick={() => setAvatarDialog(null)}
            aria-label="关闭头像选择"
          />
          <section
            className="native-action-dialog native-avatar-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="native-avatar-dialog-title"
          >
            <header>
              <div>
                <span>当前课程</span>
                <h2 id="native-avatar-dialog-title">更换课程头像</h2>
              </div>
              <button
                type="button"
                className="round-ghost-button"
                onClick={() => setAvatarDialog(null)}
                aria-label="关闭"
              >
                <X size={17} />
              </button>
            </header>
            <p className="native-avatar-dialog-copy">
              {avatarDialog === 'workspace'
                ? '确认后仅更改这门课在本机的头像。'
                : '确认后请在课程设置中点击保存。'}
            </p>
            <div className="native-avatar-preview-row">
              <div className="native-avatar-preview">
                <img
                  src={resolveNativeCourseAvatar(
                    workspace.course.id,
                    courseCodeDraft || workspace.course.courseCode,
                    avatarPickerId,
                  )}
                  alt=""
                  aria-hidden
                />
                <div>
                  <strong>预览</strong>
                  <small>
                    {avatarPickerPage + 1} / {avatarPageCount}
                  </small>
                </div>
              </div>
              <div className="native-avatar-preview-actions">
                <button
                  type="button"
                  className="round-outline-button"
                  onClick={() => setAvatarPickerId(pickRandomCourseAvatarId())}
                  aria-label="随机头像"
                >
                  <Dices size={15} />
                </button>
                <button
                  type="button"
                  className="round-outline-button"
                  disabled={avatarPickerPage <= 0}
                  onClick={() => setAvatarPickerPage((page) => Math.max(0, page - 1))}
                  aria-label="上一页头像"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="round-outline-button"
                  disabled={avatarPickerPage >= avatarPageCount - 1}
                  onClick={() =>
                    setAvatarPickerPage((page) => Math.min(avatarPageCount - 1, page + 1))
                  }
                  aria-label="下一页头像"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
            <div className="native-avatar-grid">
              {avatarPresetsOnPage.map((preset) => {
                const selected = avatarPickerId === preset.id;
                return (
                  <button
                    type="button"
                    key={preset.id}
                    className={
                      selected
                        ? 'native-avatar-option native-avatar-option-active'
                        : 'native-avatar-option'
                    }
                    onClick={() => setAvatarPickerId(preset.id)}
                    aria-label="选择课程头像"
                    aria-pressed={selected}
                  >
                    <img src={preset.url} alt="" aria-hidden />
                  </button>
                );
              })}
            </div>
            <footer>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setAvatarDialog(null)}
              >
                取消
              </button>
              <button type="button" className="primary-dialog-button" onClick={confirmAvatarPicker}>
                确认
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {conversationToDelete ? (
        <PhoneConfirm
          title="删除这个对话？"
          message={`“${conversationToDelete.title}”删除后无法恢复。工作空间里的文件会保留。`}
          confirmLabel="删除"
          destructive
          busy={busy}
          onConfirm={() => void deleteConversation()}
          onCancel={() => setConversationToDelete(null)}
        />
      ) : null}

      <ScheduleEditor
        editor={editor}
        onCalendarPage={phonePage === 'calendar'}
        isResearchCourse={isResearchCourse}
      />

      <input
        ref={imageInputRef}
        type="file"
        hidden
        accept="image/*"
        multiple
        onChange={handleImageSelection}
        tabIndex={-1}
      />
      <input
        ref={attachmentInputRef}
        type="file"
        hidden
        accept={CHAT_ATTACH_ACCEPT}
        multiple
        onChange={handleAttachmentSelection}
        tabIndex={-1}
      />
      <input
        ref={problemUploadInputRef}
        type="file"
        hidden
        accept=".txt,.md,.markdown,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,text/*"
        multiple
        onChange={handleProblemUploadSelection}
        tabIndex={-1}
      />
      <input
        ref={noteUploadInputRef}
        type="file"
        hidden
        accept=".docx,.pptx,.txt,.md,.markdown,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,text/*"
        multiple
        onChange={handleNoteUploadSelection}
        tabIndex={-1}
      />
      <input
        ref={syllabusInputRef}
        type="file"
        hidden
        accept=".txt,.md,.markdown,.csv,.pdf,.png,.jpg,.jpeg,.webp,.gif,text/*,application/pdf,image/png,image/jpeg,image/webp,image/gif"
        onChange={handleSyllabusSelection}
        tabIndex={-1}
      />

      {resourceBusy ? (
        <div className="local-resource-loading" role="status">
          <GlassSpinner size={20} />
          正在从本机打开…
        </div>
      ) : null}
      {phonePage === 'profile' ? (
        <PhoneProfilePage
          courses={courses}
          currentCourseId={workspace.course.id}
          currentCourseAvatarUrl={courseAvatarUrl}
          conversationCount={courses.reduce((sum, course) => sum + course.conversationCount, 0)}
          responseStrength={phoneResponseStrength}
          onResponseStrengthChange={changePhoneResponseStrength}
          onOpenCourseJar={openCourseJar}
          onBack={closePhonePage}
        />
      ) : null}
      {phonePage === 'calendar' ? (
        <PhoneCalendarPage
          initialDate={calendarDate}
          events={scheduleItems}
          isResearchCourse={isResearchCourse}
          onAddEvent={openScheduleOn}
          onEditEvent={openScheduleEditor}
          onBack={closePhonePage}
        />
      ) : null}
      {resource ? (
        <LocalResourceViewer
          resource={resource}
          notebooks={workspace.notebooks}
          accent={
            resource.kind === 'notebook'
              ? notebookAccentFor(workspace.notebooks, resource.document.notebook.id)
              : undefined
          }
          onClose={() => setResource(null)}
        />
      ) : null}
      <CourseCalendarDialogs calendar={calendar} isResearchCourse={isResearchCourse} />
    </section>
  );
}
