import { ChatSplitButton, useChatPane, useChatTabStatus } from './ChatDesk';
import { useStudySession, type StudyOptions } from './chat-rich/StudyWorkspace';
import { useInteractionLog } from './chat-rich/chat-interaction';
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
} from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Cpu,
  Menu,
  BookOpen,
  CalendarDays,
  FileQuestion,
  MessageCircle,
  Target,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Camera,
  Compass,
  Trash2,
  SquarePen,
} from 'lucide-react';
import { resolveNativeCourseAvatar, profileThemeForAvatar } from '../assets';
import { ChatScopePicker } from './ChatScopePicker';
import {
  ChatSidebarToggle,
  useChatWorkspaceShell,
  usePublishChatSidebar,
} from './ChatWorkspaceShell';
import { CourseToolsMenu } from './CourseToolsMenu';
import { ChatAurora } from './ChatAurora';
import { ChatFlight } from './ChatFlight';
import { ChatSendButton } from './ChatSendButton';
import './empty-chat-layout.css';
import { CourseMaterialsPage, type CourseMaterialKind } from './CourseMaterialsPage';
import { VoiceInputButton } from './VoiceInputButton';
import { LearningWorkspaceTabs } from './LearningWorkspaceTabs';
import type { CourseLearningPage, CourseOpenTarget } from '../lib/native-launch';
import {
  problemChatCard,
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
import { getNativeMiniLecture } from '../data/platform-api-client';
import { type WorkspaceFolder, isNoteFolder, isHandoutFolder } from '../lib/course-files';
import type { StudentRecords } from './course-files/types';
import type { PracticeCopy } from '../data/chat-temporary-files';
import { supportedAiModels, type SupportedAiModel } from '../data/ai-client';
import { CHAT_ATTACH_ACCEPT, type ChatFileSource } from '../data/chat-files';
import { miniLectureManifestToRuntime } from '../data/mini-lecture-persistence';
import type { NativeSyncedMiniLecture } from '../data/platform-api-contracts';
import { deleteChat, useChatDeleted } from '../lib/chat-deletion';
import { deleteCourseMemory } from '../data/course-sync';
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
import { CoursePreview } from './CoursePreview';
import { AgentAccessPicker } from './AgentAccessPicker';
import { LocalResourceViewer } from './LocalResourceViewer';
import { MiniLectureClassroom } from './MiniLectureClassroom';
import { GlassSkeletonRows, useListWindow, GlassSpinner } from './GlassLoadMore';
import { useChatFileDrop } from '../lib/use-chat-file-drop';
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
import { ProblemBankPage, StandaloneProblemBank } from './DeferredPanels';
import type { ProblemBankLaunch } from './ProblemBankPage';
import type { ProblemPracticePageProps } from './ProblemPracticePage';
import { CourseUpdateCard } from './CourseLayerControls';
import type {
  LocalConversation,
  LocalCourseSearchResult,
  LocalCourseSummary,
  LocalCourseWorkspace,
} from '../domain/models';
import type { NativeTeachingEvidence } from '../domain/teaching';
import { writePhoneLastChat } from '../lib/phone-last-chat';
import { useBackDismiss } from '../lib/use-back-dismiss';
import {
  ONBOARDING_PREFILL_EVENT,
  PLATFORM_TUTORIAL_COURSE_ID,
  PLATFORM_TUTORIAL_QUESTION,
} from '../lib/onboarding';
import { usePhoneKeyboardInset } from '../lib/use-phone-keyboard';
import { useCompactLayout, usePhoneLayout } from '../lib/use-phone-layout';
import { PhoneChatDrawer } from './PhoneChatDrawer';
import { SessionsPanel, useRemoteConversationSearch } from './ConversationList';
import { ProblemChatCardChip } from './course-workspace/CourseChatMessage';
import { LearningFloatCard } from './course-workspace/LearningFloatCard';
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
import { useCourseConversation } from './course-workspace/useCourseConversation';
import { useCourseRefresh } from './course-workspace/useCourseRefresh';
import { COURSE_DRAFT_LIMIT, quotePrefix } from '../lib/chat-quote';
import { selectedQuote, useQuotedDraft } from './course-workspace/ComposerQuotes';
import { useCourseChatSend } from './course-workspace/useCourseChatSend';
import { useMessageWindow } from './course-workspace/useMessageWindow';
import { useCourseLearningActions } from './course-workspace/useCourseLearningActions';
import { useLearningFloatSections } from './course-workspace/useLearningFloatSections';
import { useCourseSettingsDraft } from './course-workspace/useCourseSettingsDraft';
import { CourseAvatarDialog } from './course-workspace/CourseAvatarDialog';
import { CourseConversationDialog } from './course-workspace/CourseConversationDialog';
import { CourseMessageStream } from './course-workspace/CourseMessageStream';
import { openCourseEvidence } from './course-workspace/open-course-evidence';
import { useCourseDocuments } from './course-workspace/useCourseDocuments';
import { useCourseLibrary } from './course-workspace/useCourseLibrary';
import { useCourseNavigation } from './course-workspace/useCourseNavigation';
import { useCoursePractice } from './course-workspace/useCoursePractice';

const AI_MODEL_STORAGE_KEY = 'syntara.native.openai.model';
const LEFT_RAIL_STORAGE_KEY = 'syntara.native.chat.left-rail-collapsed';
const RIGHT_RAIL_STORAGE_KEY = 'syntara.native.chat.right-rail-collapsed';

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
    miniLectureLoadingDeckId,
    setMiniLectureLoadingDeckId,
    activeMiniLecture,
    setActiveMiniLecture,
    miniLectureLoadRequestRef,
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
  const courseMeta = usePlatformCourseMeta();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [activeTool, setActiveTool] = useState<CourseTool>('overview');
  const workspaceRef = useRef<HTMLElement | null>(null);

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
  const [leftRailCollapsed, setLeftRailCollapsed] = useState(() =>
    readStoredBoolean(LEFT_RAIL_STORAGE_KEY),
  );
  const [rightRailCollapsed, setRightRailCollapsed] = useState(() =>
    readStoredBoolean(RIGHT_RAIL_STORAGE_KEY),
  );
  const [allConversationsOpen, setAllConversationsOpen] = useState(false);
  const [conversationSearchQuery, setConversationSearchQuery] = useState('');

  const navigation = useCourseNavigation({
    workspace,
    pane,
    initialPage,
    phoneLayout,
    compactLayout,
    onOpenProblemBank,
    onSwitchCourse,
  });
  const {
    phonePage,
    setPhonePage,
    learningPages,
    closeLearningPage,
    closePhonePage,
    mobilePanel,
    setMobilePanel,
    closePanel,
    headerMenuAnchor,
    setHeaderMenuAnchor,
    openMemoryDialog,
    openNotebookLibrary,
    openProblemBank,
    courseToolActions,
    uploadFromPage,
  } = navigation;

  const { preview, currentCloud, activeScope, agentAccess, setAgentAccess } = useCourseDocuments({
    accountId,
    courseId: workspace.course.id,
    wordScope,
    pane,
    showOnEntry: !compactLayout && !initialConversationId && !phonePage,
  });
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
  const canEditMaterials =
    currentCloud?.manage ?? courseMeta[workspace.course.id]?.canEditMaterials === true;
  const teacherOwner = !!teacherAccount && courseMeta[workspace.course.id]?.isOwner === true;
  const canAskStudents =
    (teacherOwner ||
      (!!teacherAccount && courseMeta[workspace.course.id]?.accessRole === 'owner')) &&
    courseMeta[workspace.course.id]?.visibility !== 'private';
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
  const [conversationToDelete, setConversationToDelete] = useState<LocalConversation | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const chatDropTargetRef = useRef<HTMLElement>(null);
  const problemUploadInputRef = useRef<HTMLInputElement>(null);
  const noteUploadInputRef = useRef<HTMLInputElement>(null);
  const syllabusInputRef = useRef<HTMLInputElement>(null);

  const platformReady =
    platformAiAccess.status === 'ready' && platformAiAccess.capabilities?.available === true;
  const chatAvailable = platformReady && platformAiAccess.capabilities?.capabilities.chat === true;
  const syllabusAvailable =
    platformReady && platformAiAccess.capabilities?.capabilities.syllabus === true;

  const courseSettings = useCourseSettingsDraft({
    course: workspace.course,
    activeTool,
    busy,
    setBusy,
    setNotice,
    setError,
    onWorkspaceChanged,
  });
  const { courseAvatarIdDraft } = courseSettings.fields;

  const {
    conversationPage,
    conversationPaging,
    searchRemoteConversations,
    resyncCourseContent,
    updateNoteText,
    setUpdateNote,
    courseDataRevision,
  } = useCourseRefresh({ workspace, wordScope, visible, onWorkspaceChanged, conversation });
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

  const {
    resourceBusy,
    resource,
    closeResource,
    openNotebook,
    openNotebookById,
    librarySearchQuery,
    setLibrarySearchQuery,
    librarySearchResults,
    librarySearchBusy,
  } = useCourseLibrary({
    courseId: workspace.course.id,
    notebooks: workspace.notebooks,
    openNote,
    closePanel,
    setError,
  });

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
    closePanel();
  }, [closePanel]);

  const handleAttachmentSelection = useCallback(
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

  const createConversation = useCallback(() => {
    if (busyRef.current) return;
    changeConversation(null);
    setAttachedProblem(null);
    setDraft('');
    resetAttachments();
    setError(null);
    closePanel();
    setPhonePage(null);
    if (!compactLayout && !inDesk) {
      setWorkspaceExpanded(false);
      openWorkspace();
    }
  }, [
    closePanel,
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
        closePanel();
        setPhonePage(null);
        return;
      }
      setAttachedProblem(null);
      changeConversation(conversationId);
      closePanel();
      setPhonePage(null);
    },
    [selection, changeConversation, closePanel, setPhonePage],
  );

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
  }, [accountId, activeScope, busy, conversationToDelete, setBusy, wordScope]);

  const {
    openPracticeFromBank,
    openProblem,
    openReviewPlanProblem,
    reviewPlanStatusRevision,
    refreshReviewPracticeStatus,
  } = useCoursePractice({
    problems: workspace.problems,
    preview,
    preferredLanguage: preferences.language,
    closePanel,
    onOpenPractice,
  });
  const askFromBank = (attachment: ProblemChatAttachment, move: ProblemCoachMove) => {
    if (pane) return pane.askProblem({ attachment, move });
    preview.hide();
    setLocalProblemChat({ id: 0, attachment, move });
  };
  const practiceTools = { gameInvite, onAskAgent: phoneLayout ? undefined : askFromBank };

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

  function openWorkspaceSource(item: NativeTeachingEvidence) {
    return openCourseEvidence(item, {
      workspace,
      wordScope,
      activeScope,
      phoneLayout,
      studentRecords,
      canAskStudents,
      preview,
      openMemoryDialog,
      openArchivedPractice,
      openWorkspaceChat,
      openFolder,
      openMiniLecture,
      setError,
    });
  }

  const isResearchCourse = workspace.course.purpose === 'research';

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

  const learningActions = useCourseLearningActions({
    workspace,
    agentAccess,
    wordScope,
    activeScope,
    tabs: preview.tabs,
    setMessages,
    setError,
    setNotice,
    setDraft,
    onOpenPractice,
    onWorkspaceChanged,
    openMemoryDialog,
    refreshReviewPracticeStatus,
    applyCalendarProposal,
    openCalendarDialog,
  });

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
  const chatSend = useCourseChatSend({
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
  const { send, stopReply, problemMoveRef } = chatSend;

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
      onToolChange={setActiveTool}
      onUploadNotes={() => noteUploadInputRef.current?.click()}
      onUploadProblems={() => problemUploadInputRef.current?.click()}
      onUploadSyllabus={openSyllabusPicker}
      {...courseSettings.fields}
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

  const messageWindow = useMessageWindow(
    conversation,
    workspace.course.id,
    pendingAttachments.length,
    hasMessages,
    wordScope,
    pane?.visible !== false,
  );
  const { conversationContentRef, scrollToBottomIfPinned, handleConversationScroll } =
    messageWindow;
  useImperativeHandle(chatHomeRef, () => navigation.returnToChat, [navigation.returnToChat]);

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
  useBackDismiss(!!courseSettings.picker, courseSettings.closeAvatarPicker, 50);
  useBackDismiss(Boolean(resource), closeResource);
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

  // 各端提供相同的题库和资料入口；加入课程的内容仍写入私有层。
  const materialKinds: CourseMaterialKind[] = ['notes', 'problems'];
  const enrolledCourse = courseMeta[workspace.course.id]?.accessRole === 'enrolled';
  const floatSections = useLearningFloatSections({
    phoneLayout,
    workspace,
    conversation,
    preview,
    scheduleItems,
    openCalendarDialog,
    pendingFiles,
    recentFiles: chatSend.recentFiles,
    chatQuestions,
    openMemoryDialog,
    openProblem,
    openMiniLecture,
    onOpenPractice,
  });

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
        else if (id === workspace.course.id) navigation.openFromDrawer(() => setPhonePage(page));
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
    canManageDrafts: canEditMaterials,
    workspace,
    layered: enrolledCourse,
    onContentChanged: resyncCourseContent,
    onUpload:
      canEditMaterials && materialKinds.includes('problems')
        ? () => setPhonePage('materials')
        : undefined,
    onUploadFiles:
      canEditMaterials && materialKinds.includes('problems')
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
      onTouchStart={phoneLayout ? navigation.handleWorkspaceTouchStart : undefined}
      onTouchEnd={phoneLayout ? navigation.handleWorkspaceTouchEnd : undefined}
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
          {/* Keep the middle grid cell so desktop chat actions stay on the right. */}
          <div className="phone-chat-title">
            {compactLayout && (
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
          onTouchMove={phoneLayout ? navigation.dismissKeyboardOnDrag : undefined}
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
            <CourseMessageStream
              workspace={workspace}
              wordScope={wordScope}
              agentAccess={agentAccess}
              phoneLayout={phoneLayout}
              accountId={accountId}
              courseAvatarUrl={courseAvatarUrl}
              title={selectedConversation?.title || '当前会话'}
              chatAvailable={chatAvailable}
              conversation={conversation}
              chatSend={chatSend}
              messageWindow={messageWindow}
              learningActions={learningActions}
              interactionLog={interactionLog}
              reviewPlanStatusRevision={reviewPlanStatusRevision}
              study={study}
              preview={preview}
              openPractice={openPractice}
              onClosePractice={() => setArchive(null)}
              activeQuestionId={activeQuestionId}
              toggleQuestion={toggleQuestion}
              openMemoryDialog={openMemoryDialog}
              openWorkspaceSource={openWorkspaceSource}
              openNotebookById={openNotebookById}
              openReviewPlanProblem={openReviewPlanProblem}
              scheduleIdSet={scheduleIdSet}
              toggleReviewPlanCalendar={toggleReviewPlanCalendar}
              setError={setError}
            />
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
              onAvatar={() => courseSettings.openAvatarPicker('workspace')}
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
          canManageHandouts={canEditMaterials}
          teacherHandoutsVisible={currentCloud?.teacherHandoutsVisible === true}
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
                  initialUpload={navigation.pendingMaterialUpload}
                  onInitialUploadTaken={() => navigation.setPendingMaterialUpload(null)}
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
                  onChat={navigation.backToChat}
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
                  focusedMemoryId={navigation.focusedMemoryId}
                  onBack={() => {
                    closeLearningPage(page);
                    navigation.setFocusedMemoryId(null);
                  }}
                  onChat={navigation.backToChat}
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
        <CourseConversationDialog
          query={conversationSearchQuery}
          onSearch={setConversationSearchQuery}
          conversations={filteredConversations}
          listWindow={allConversationsWindow}
          paging={conversationPaging}
          totalCount={Math.max(conversationPage.totalCount, workspace.conversations.length)}
          selectedConversationId={selectedConversationId}
          busy={busy}
          onSelect={selectConversation}
          onCreate={createConversation}
          onClose={() => setAllConversationsOpen(false)}
        />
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
      {courseSettings.picker ? (
        <CourseAvatarDialog
          picker={courseSettings.picker}
          onClose={courseSettings.closeAvatarPicker}
        />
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
        onChange={handleAttachmentSelection}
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
          onOpenCourseJar={navigation.openCourseJar}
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
          onClose={closeResource}
        />
      ) : null}
      <CourseCalendarDialogs calendar={calendar} isResearchCourse={isResearchCourse} />
    </section>
  );
}
