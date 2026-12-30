import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Gamepad2,
  BookOpen,
  CalendarDays,
  ChevronDown,
  LockKeyhole,
  FileQuestion,
  GripVertical,
  FolderUp,
  MessageCircle,
  Plus,
  Radio,
  RotateCw,
  GraduationCap,
  ShieldCheck,
  Search,
  SquarePen,
  PencilLine,
  Trash2,
  Pin,
  PinOff,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import { bundledMarbleAvatar, navigationAvatarUrl, resolveNativeCourseAvatar } from '../assets';
import { ChatSidebarToggle, useChatWorkspaceShell } from './ChatWorkspaceShell';
import { CourseToolsMenu, GlassMenu } from './CourseToolsMenu';
import type { CourseLearningPage } from '../lib/native-launch';
import { deleteChat, useChatDeleted } from '../lib/chat-deletion';
import { useRecentChats } from '../lib/use-recent-chats';
import type { RecentChat } from '../data/recent-chats';
import {
  generalChatClient as defaultGeneralChatClient,
  type GeneralChatClient,
} from '../data/general-chat';
import { browserApp } from '../data/browser-runtime';
import {
  loadNativeAuthSession,
  subscribeNativeAuth,
  type NativeAuthSession,
} from '../data/native-auth';
import type { CourseFolder } from '../lib/course-files';
import { teachesCourse } from '../lib/platform-course-meta';
import { usePlatformCourseMeta } from '../lib/use-platform-course-meta';
import { PendingCourseApplications } from './PendingCourseApplications';
import { marbleImages } from '../lib/learning-action-marbles';
import { LearningToolIcon } from './LearningToolIcon';
import { GlassSpinner, useListWindow } from './GlassLoadMore';
import type { LocalConversation, LocalCourseSummary } from '../domain/models';
import { drawerCourseOrder, orderDrawerItems, useDrawerPins } from '../lib/phone-pinned-chats';
import { useDrawerReorder } from '../lib/use-drawer-reorder';
import { PLATFORM_TUTORIAL_COURSE_ID } from '../lib/onboarding';
import { useCompactLayout } from '../lib/use-phone-layout';
import { useAppNavigation } from './app-navigation-context';
import {
  ConversationListEnd,
  useRemoteConversationSearch,
  type ConversationPaging,
} from './ConversationList';

/** Compact course names in chat navigation; the store retains the campus prefix. */
function sidebarCourseLabel(label: string): string {
  return label.replace(/^[A-Za-z]{2,6}\s*[-·]\s*(?=[A-Z]{2,}\s?\d)/, '');
}

export type DrawerLearningAction = {
  id: string;
  folder?: CourseFolder;
  label: string;
  icon: typeof BookOpen;
  open: () => void;
  count?: number;
};

export function LearningToolsCard({ actions }: { actions: DrawerLearningAction[] }) {
  return (
    <nav className="phone-drawer-nav phone-drawer-learning" aria-label="学习工具">
      <details className="phone-drawer-group" open>
        <summary className="phone-drawer-section-toggle">
          <h3>学习</h3>
          <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
        </summary>
        <div className="phone-drawer-group-items">
          {actions.map(({ id, label, icon: Icon, open, count }) => (
            <button
              type="button"
              key={id}
              className="phone-drawer-tool"
              data-tool={id}
              onClick={open}
            >
              <LearningToolIcon tool={id} fallback={Icon} />
              <span>{label}</span>
              {count ? <small>{count}</small> : null}
            </button>
          ))}
        </div>
      </details>
    </nav>
  );
}

const courseKey = (course: LocalCourseSummary) => 'course:' + course.id;
const chatKey = (chat: RecentChat) => 'chat:' + chat.id;

function DrawerGrip({ label }: { label: string }) {
  return (
    <button
      type="button"
      data-drawer-move="grip"
      className="phone-drawer-grip"
      aria-label={`调整顺序：${label}`}
      aria-keyshortcuts="ArrowUp ArrowDown"
      title="拖动排序，也可用上下方向键移动"
      onTouchStart={(event) => event.stopPropagation()}
      onTouchEnd={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <GripVertical size={14} strokeWidth={2} aria-hidden />
    </button>
  );
}

function DrawerPinButton({
  label,
  pinned,
  onToggle,
}: {
  label: string;
  pinned: boolean;
  onToggle: () => void;
}) {
  const action = pinned ? '取消置顶' : '置顶';
  return (
    <button
      type="button"
      className="phone-drawer-pin"
      title={action}
      aria-label={`${action}${label}`}
      aria-pressed={pinned}
      onClick={onToggle}
    >
      <Pin size={16} strokeWidth={1.7} fill={pinned ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}

/** Shared course navigation and recent conversations. */
const DRAWER_COURSE_PEEK = 5;
const DRAWER_CHAT_PEEK = 5;

// The mobile drawer remounts between chats. Only user toggles should change the course list.
function useDrawerDisclosure(key: string, initial: boolean) {
  const [open, setOpen] = useState(() => {
    try {
      const stored = sessionStorage.getItem(key);
      return stored === null ? initial : stored === 'true';
    } catch {
      return initial;
    }
  });
  function update(next: boolean) {
    if (next === open) return;
    setOpen(next);
    try {
      sessionStorage.setItem(key, String(next));
    } catch {
      // The toggle still works while this drawer is mounted.
    }
  }
  return [open, update] as const;
}

export function PhoneChatDrawer<
  T extends Pick<LocalConversation, 'id' | 'title' | 'createdAt' | 'updatedAt'>,
>({
  homeHref = '/',
  onOpenRecentChat,
  generalChatClient = browserApp ? defaultGeneralChatClient : null,
  learningActions,
  courses,
  selectedCourseId,
  selectedCourseAvatarUrl,
  conversations,
  selectedConversationId,
  pendingConversationId,
  onCreateCourse,
  onNewChat,
  accountId,
  busyChatIds,
  onCreateCourseChat,
  onOpenCourseTool,
  newChatDisabled = false,
  onSelectConversation,
  paging,
  onRemoteSearch,
}: {
  homeHref?: string;
  onOpenRecentChat?: (courseId: string | null, conversationId: string) => void;
  generalChatClient?: GeneralChatClient | null;
  paging?: ConversationPaging;
  onRemoteSearch?: (query: string) => void;
  learningActions: DrawerLearningAction[];
  courses: LocalCourseSummary[];
  selectedCourseId: string;
  selectedCourseAvatarUrl: string;
  conversations: T[];
  selectedConversationId: string | null;
  pendingConversationId?: string;
  onCreateCourse?: () => void;
  onNewChat: () => void;
  accountId?: string | null;
  busyChatIds?: ReadonlySet<string>;
  onCreateCourseChat: (courseId: string) => void;
  onOpenCourseTool: (courseId: string, page: CourseLearningPage) => void;
  newChatDisabled?: boolean;
  onSelectConversation: (conversationId: string) => void;
}) {
  const courseMeta = usePlatformCourseMeta();
  const chatShell = useChatWorkspaceShell();
  // 手机和窄窗口没有左侧细导航栏：商城、日历放在新聊天下面，「我的」放在底部。
  const compact = useCompactLayout();
  const navigation = useAppNavigation();
  const [accountRole, setAccountRole] = useState<NativeAuthSession['user']['role'] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeNativeAuth((session) => {
      if (!cancelled) setAccountRole(session?.user.role ?? null);
    });
    void loadNativeAuthSession()
      .then((session) => {
        if (!cancelled) setAccountRole(session?.user.role ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);
  const brandEdition =
    accountRole === 'ADMIN' || navigation?.onOpenAdmin
      ? '开发者版'
      : teachesCourse(accountRole, courseMeta[selectedCourseId])
        ? '老师版'
        : '测试版';
  const accountAvatar = navigationAvatarUrl(navigation?.avatarUrl);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [coursesOpen, setCoursesOpen] = useDrawerDisclosure('syntara.drawer-courses-open', true);
  const [allCoursesShown, setAllCoursesShown] = useDrawerDisclosure(
    'syntara.drawer-all-courses',
    false,
  );
  const [pinsOpen, setPinsOpen] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { pinnedChatIds, pinnedCourseIds, toggleChatPin, toggleCoursePin, orders, saveOrder } =
    useDrawerPins();
  const reorder = useDrawerReorder(saveOrder);
  const [chatSelection, setChatSelection] = useState<{
    conversationId: string;
    inCourse: boolean;
  } | null>(() => {
    try {
      const stored: unknown = JSON.parse(
        sessionStorage.getItem('syntara.drawer-chat-selection') ?? 'null',
      );
      if (
        stored &&
        typeof stored === 'object' &&
        'conversationId' in stored &&
        typeof stored.conversationId === 'string' &&
        'inCourse' in stored &&
        typeof stored.inCourse === 'boolean'
      ) {
        return { conversationId: stored.conversationId, inCourse: stored.inCourse };
      }
    } catch {
      // Selection still follows clicks when session storage is unavailable.
    }
    return null;
  });
  const [query, setQuery] = useState('');
  const [courseMenu, setCourseMenu] = useState<{
    course: LocalCourseSummary;
    anchor: HTMLButtonElement;
  } | null>(null);
  const [courseActions, setCourseActions] = useState<{
    deleteOnly: boolean;
    course: LocalCourseSummary;
    anchor: HTMLButtonElement;
  } | null>(null);
  // Switching courses remounts the drawer; keep each course's disclosure state in this window.
  const [expandedCourses, setExpandedCourses] = useState<string[]>(() => {
    const initialIds = selectedCourseId ? [selectedCourseId] : courses[0] ? [courses[0].id] : [];
    try {
      const stored: unknown = JSON.parse(
        sessionStorage.getItem('syntara.drawer-expanded-courses') ?? 'null',
      );
      if (Array.isArray(stored) && stored.every((id) => typeof id === 'string')) {
        return stored;
      }
    } catch {
      // Navigation still works when session storage is unavailable.
    }
    return initialIds;
  });
  useEffect(() => {
    try {
      sessionStorage.setItem('syntara.drawer-expanded-courses', JSON.stringify(expandedCourses));
    } catch {
      // Disclosure state remains available until this drawer unmounts.
    }
  }, [expandedCourses]);
  // 一门课聊天很多时，展开也只先露出几条，其余点「还有 N 个」再显示。
  const [allChatsCourseIds, setAllChatsCourseIds] = useState<string[]>([]);
  const pinnedCourses = pinnedCourseIds
    .map((id) => courses.find((course) => course.id === id))
    .filter((course): course is LocalCourseSummary => Boolean(course));
  const otherCourses = useMemo(() => {
    const unpinned = courses.filter((course) => !pinnedCourseIds.includes(course.id));
    unpinned.sort(drawerCourseOrder);
    return orderDrawerItems(unpinned, orders.courses, courseKey);
  }, [courses, pinnedCourseIds, orders.courses]);
  const shownCourses =
    allCoursesShown || otherCourses.length <= DRAWER_COURSE_PEEK + 1
      ? otherCourses
      : otherCourses.slice(0, DRAWER_COURSE_PEEK);
  const hiddenCourses = otherCourses.slice(shownCourses.length);
  const keyword = query.trim().toLowerCase();
  const history = useRecentChats(
    courses.map((course) => course.id),
    selectedCourseId || null,
    conversations,
    generalChatClient,
    Boolean(onOpenRecentChat),
  );
  const allConversations: RecentChat[] = onOpenRecentChat
    ? history.conversations
    : conversations.map((row) => ({ ...row, courseId: selectedCourseId || null }));
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  useChatDeleted(({ id }) => {
    // A cached page or another mounted workspace may still supply the old summary.
    setRemoved((ids) => new Set(ids).add(id));
  });
  const visibleConversations = allConversations.filter(
    (chat) => !removed.has(chat.id) && (!keyword || chat.title.toLowerCase().includes(keyword)),
  );
  // 菜单贴着被长按的那一行弹出（iOS 上下文菜单），而不是从屏幕底部升起。
  const [menu, setMenu] = useState<{
    conversation: RecentChat;
    top: number;
    height: number;
    placeAbove: boolean;
  } | null>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const openMenuFor = (conversation: RecentChat, row: Element | null) => {
    const drawer = drawerRef.current?.getBoundingClientRect();
    const rect = row?.getBoundingClientRect();
    if (!drawer || !rect) return;
    const top = rect.top - drawer.top;
    const menuHeight = 120;
    setMenu({
      conversation,
      top,
      height: rect.height,
      placeAbove: top + rect.height + menuHeight + 24 > drawer.height,
    });
  };
  const closeMenu = () => setMenu(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const pinnedConversations = pinnedChatIds
    .map((id) => visibleConversations.find((conversation) => conversation.id === id))
    .filter((conversation): conversation is RecentChat => Boolean(conversation));
  const pinnedItems = orderDrawerItems(
    [
      ...pinnedConversations.map((chat) => ({ key: chatKey(chat), chat })),
      ...(searching ? [] : pinnedCourses.map((course) => ({ key: courseKey(course), course }))),
    ],
    orders.pinned,
    (item) => item.key,
  );
  const unpinnedChats = visibleConversations.filter(
    (conversation) => !pinnedChatIds.includes(conversation.id),
  );
  const recentConversations = orderDrawerItems(unpinnedChats, orders.recent, chatKey);
  const recentWindow = useListWindow(recentConversations.length, keyword);
  const recentPaging = keyword ? undefined : onOpenRecentChat ? history.paging : paging;
  const loadingRecent = recentPaging?.state === 'loading';
  useRemoteConversationSearch(query, onOpenRecentChat ? history.search : onRemoteSearch);

  const deletionBlocked = (chat: RecentChat) =>
    !!deleting ||
    chat.id === pendingConversationId ||
    busyChatIds?.has(chat.id) ||
    (newChatDisabled && chat.id === selectedConversationId) ||
    (!chat.courseId && !generalChatClient);

  const removeConversation = async (chat: RecentChat) => {
    if (deletionBlocked(chat)) return;
    closeMenu();
    longPressFiredRef.current = false;
    setDeleting(chat.id);
    setDeletionError(null);
    try {
      const warning = await deleteChat(chat, accountId, generalChatClient);
      setDeletionError(warning);
    } catch {
      setDeletionError('删除聊天失败，请重试。');
    } finally {
      setDeleting(null);
    }
  };

  const togglePinned = (kind: 'chat' | 'course', id: string) => {
    const isChat = kind === 'chat';
    const wasPinned = (isChat ? pinnedChatIds : pinnedCourseIds).includes(id);
    longPressFiredRef.current = false;
    closeMenu();
    setCourseActions(null);
    if (isChat) toggleChatPin(id);
    else toggleCoursePin(id);
    if (!wasPinned) {
      setPinsOpen(true);
      scrollRef.current?.scrollTo({ top: 0 });
    }
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  };

  const startLongPress = (show: () => void) => {
    cancelLongPress();
    longPressFiredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      navigator.vibrate?.(10);
      show();
    }, 450);
  };

  const chatsForCourse = (courseId: string) => {
    const chats = unpinnedChats.filter((chat) => chat.courseId === courseId);
    if (allChatsCourseIds.includes(courseId) || chats.length <= DRAWER_CHAT_PEEK + 1) {
      return { shown: chats, remaining: 0 };
    }
    return { shown: chats.slice(0, DRAWER_CHAT_PEEK), remaining: chats.length - DRAWER_CHAT_PEEK };
  };

  const activeCourseChatVisible =
    !searching &&
    expandedCourses.includes(selectedCourseId) &&
    (pinnedCourseIds.includes(selectedCourseId)
      ? pinsOpen
      : coursesOpen && shownCourses.some((course) => course.id === selectedCourseId)) &&
    chatsForCourse(selectedCourseId).shown.some(
      (conversation) => conversation.id === selectedConversationId,
    );

  const renderRow = (conversation: RecentChat, inCourse: boolean) => {
    const pinned = pinnedChatIds.includes(conversation.id);
    const sortable =
      !inCourse && !searching && (pinned ? pinnedItems : recentConversations).length > 1;
    const active = conversation.id === selectedConversationId;
    const preferCourse =
      activeCourseChatVisible &&
      (chatSelection?.conversationId !== selectedConversationId || chatSelection.inCourse);
    const primary = active && inCourse === preferCourse;
    const pending =
      conversation.id === pendingConversationId &&
      (!pinned && chatSelection?.conversationId === conversation.id
        ? chatSelection.inCourse === inCourse
        : !inCourse);
    return (
      <div
        key={chatKey(conversation)}
        data-drawer-sort={sortable ? (pinned ? 'pinned' : 'recent') : undefined}
        data-drawer-key={sortable ? chatKey(conversation) : undefined}
        data-pending={pending || undefined}
        className={`phone-drawer-row${primary ? ' phone-drawer-row-active' : active ? ' phone-drawer-row-current' : ''}`}
      >
        <button
          type="button"
          data-drawer-move={sortable ? 'title' : undefined}
          aria-current={primary ? 'page' : undefined}
          aria-busy={pending || undefined}
          onClick={() => {
            if (longPressFiredRef.current) {
              longPressFiredRef.current = false;
              return;
            }
            const nextSelection = { conversationId: conversation.id, inCourse };
            setChatSelection(nextSelection);
            try {
              sessionStorage.setItem(
                'syntara.drawer-chat-selection',
                JSON.stringify(nextSelection),
              );
            } catch {
              // Keep the clicked location selected until the drawer unmounts.
            }
            if (conversation.courseId === (selectedCourseId || null)) {
              chatShell?.onLocalNavigation();
              onSelectConversation(conversation.id);
            } else onOpenRecentChat?.(conversation.courseId, conversation.id);
          }}
          onTouchStart={(event) => {
            const row = event.currentTarget.closest('.phone-drawer-row');
            startLongPress(() => openMenuFor(conversation, row));
          }}
          onTouchMove={cancelLongPress}
          onTouchEnd={cancelLongPress}
          onTouchCancel={cancelLongPress}
          onContextMenu={(event) => {
            event.preventDefault();
            cancelLongPress();
            openMenuFor(conversation, event.currentTarget.closest('.phone-drawer-row'));
          }}
        >
          {pinned ? (
            <MessageCircle
              className="phone-drawer-pin-kind"
              size={16}
              strokeWidth={1.7}
              aria-hidden
            />
          ) : null}
          <span className="phone-drawer-row-title">{conversation.title}</span>
        </button>
        {sortable ? <DrawerGrip label={conversation.title} /> : null}
        <DrawerPinButton
          label={`聊天：${conversation.title}`}
          pinned={pinned}
          onToggle={() => togglePinned('chat', conversation.id)}
        />
        <button
          type="button"
          className="phone-drawer-delete"
          onClick={() => void removeConversation(conversation)}
          aria-label={`删除聊天：${conversation.title}`}
          title={deletionBlocked(conversation) ? '正在处理，请稍后删除' : '删除聊天'}
          disabled={deletionBlocked(conversation)}
        >
          <Trash2 size={16} strokeWidth={1.7} aria-hidden />
        </button>
      </div>
    );
  };

  const renderCourse = (course: LocalCourseSummary) => {
    const current = course.id === selectedCourseId;
    const pinned = pinnedCourseIds.includes(course.id);
    const sortable = (pinned ? pinnedItems : shownCourses).length > 1;
    const visibility = courseMeta[course.id]?.visibility;
    const visibilityLabel = visibility === 'private' ? '私有版' : '公有版';
    const avatarUrl = current
      ? selectedCourseAvatarUrl
      : resolveNativeCourseAvatar(course.id, course.courseCode);
    const avatarTheme = bundledMarbleAvatar(avatarUrl);
    const hoverStyle = {
      '--course-hover-art': `url(${JSON.stringify(avatarTheme?.sceneUrl ?? avatarUrl)})`,
      '--course-hover-tint': `hsl(${avatarTheme?.hue ?? 220} 55% 94%)`,
    } as CSSProperties;
    const expanded = expandedCourses.includes(course.id);
    const label = sidebarCourseLabel(course.courseCode || course.name);
    const showOptions = (anchor: HTMLButtonElement, touch = false) => {
      setCourseActions({ course, anchor, deleteOnly: !touch });
    };
    const chats = expanded ? chatsForCourse(course.id) : null;
    return (
      <div
        className="phone-drawer-course-group"
        key={courseKey(course)}
        data-drawer-sort={sortable ? (pinned ? 'pinned' : 'courses') : undefined}
        data-drawer-key={sortable ? courseKey(course) : undefined}
      >
        <div
          className={`phone-drawer-course-heading${current ? ' is-current' : ''}`}
          data-guide-course-id={course.id}
          style={pinned ? undefined : hoverStyle}
        >
          <button
            type="button"
            className="phone-drawer-course"
            data-drawer-move={sortable ? 'title' : undefined}
            aria-label={`${course.courseCode || course.name}${visibility ? `，${visibilityLabel}` : ''}`}
            title={`${course.name}${visibility ? ` · ${visibilityLabel}` : ''} · 点击${expanded ? '收起' : '展开'}聊天，右键或长按打开课程菜单`}
            aria-expanded={expanded}
            aria-controls={expanded ? 'course-chats-' + course.id : undefined}
            aria-keyshortcuts="Shift+F10"
            onClick={(event) => {
              if (longPressFiredRef.current && event.detail !== 0) {
                longPressFiredRef.current = false;
                return;
              }
              setCourseActions(null);
              setCourseMenu(null);
              setExpandedCourses((ids) =>
                ids.includes(course.id)
                  ? ids.filter((id) => id !== course.id)
                  : [...ids, course.id],
              );
            }}
            onTouchStart={(event) => {
              const anchor = event.currentTarget;
              startLongPress(() => showOptions(anchor, true));
            }}
            onTouchMove={cancelLongPress}
            onTouchEnd={cancelLongPress}
            onTouchCancel={cancelLongPress}
            onContextMenu={(event) => {
              event.preventDefault();
              cancelLongPress();
              showOptions(event.currentTarget, event.button !== 2 && longPressFiredRef.current);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                event.preventDefault();
                showOptions(event.currentTarget);
              }
            }}
          >
            <img src={avatarUrl} alt="" aria-hidden draggable={false} />
            <span className="phone-drawer-course-label">{label}</span>
            {courseMeta[course.id]?.hasUpdate ? (
              <img
                className="phone-drawer-course-update"
                draggable={false}
                src={marbleImages.amber}
                alt="有更新"
                title={courseMeta[course.id]?.updateSummary || '机构发布了新版'}
              />
            ) : null}
          </button>
          {sortable ? <DrawerGrip label={label} /> : null}
          {visibility === 'private' ? (
            <span className="phone-drawer-course-private" title="Private · 私有版" aria-hidden>
              <LockKeyhole size={13} strokeWidth={1.8} />
            </span>
          ) : null}
          <div className="phone-drawer-course-actions">
            <DrawerPinButton
              label={`课程：${label}`}
              pinned={pinned}
              onToggle={() => togglePinned('course', course.id)}
            />
            <button
              type="button"
              className="phone-drawer-course-new-chat"
              data-onboarding={
                course.id === PLATFORM_TUTORIAL_COURSE_ID ? 'tutorial-course' : undefined
              }
              aria-label={`新聊天：${label}`}
              title="新聊天"
              disabled={newChatDisabled}
              onClick={() => {
                setCourseActions(null);
                setCourseMenu(null);
                onCreateCourseChat(course.id);
              }}
            >
              <SquarePen size={16} strokeWidth={1.7} aria-hidden />
            </button>
          </div>
        </div>
        {chats ? (
          <div
            className="phone-drawer-course-chats"
            id={'course-chats-' + course.id}
            role="group"
            aria-label={`${course.courseCode || course.name}的聊天`}
          >
            {chats.shown.length ? (
              chats.shown.map((conversation) => renderRow(conversation, true))
            ) : (
              <p className="phone-drawer-course-empty">
                {pinnedConversations.some((chat) => chat.courseId === course.id)
                  ? '聊天均已置顶'
                  : '暂无聊天'}
              </p>
            )}
            {chats.remaining ? (
              <button
                type="button"
                className="phone-drawer-more-chats"
                onClick={() => setAllChatsCourseIds((ids) => [...ids, course.id])}
              >
                还有 {chats.remaining} 个
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="phone-drawer" ref={drawerRef}>
      <div
        className="phone-drawer-top"
        data-tauri-drag-region={
          document.documentElement.classList.contains('platform-macos') ? 'deep' : undefined
        }
      >
        <h2>
          {'__TAURI_INTERNALS__' in window ? (
            <>
              Syntara
              <span className="phone-drawer-beta">{brandEdition}</span>
            </>
          ) : (
            <a
              className="phone-drawer-home"
              href={homeHref}
              aria-label={`Syntara ${brandEdition} 首页`}
            >
              Syntara
              <span className="phone-drawer-beta">{brandEdition}</span>
            </a>
          )}
        </h2>
        <ChatSidebarToggle inDrawer />
        <button
          type="button"
          className="phone-glass-button"
          onClick={() => {
            setSearching((current) => !current);
            setQuery('');
            scrollRef.current?.scrollTo({ top: 0 });
          }}
          aria-label={searching ? '取消搜索' : '搜索聊天'}
        >
          {searching ? <X size={20} strokeWidth={1.8} /> : <Search size={20} strokeWidth={1.8} />}
        </button>
      </div>

      <nav className="phone-drawer-nav phone-drawer-primary" aria-label="聊天">
        <button
          type="button"
          className="phone-drawer-tool"
          onClick={onNewChat}
          disabled={newChatDisabled}
        >
          <SquarePen size={20} strokeWidth={1.8} aria-hidden />
          <span>新聊天</span>
        </button>
        {compact && navigation ? (
          <>
            <button
              type="button"
              className="phone-drawer-tool"
              data-onboarding="store"
              onClick={navigation.onOpenStore}
            >
              <Store size={20} strokeWidth={1.8} aria-hidden />
              <span>商城</span>
            </button>
            <button
              type="button"
              className="phone-drawer-tool"
              onClick={navigation.onOpenProblemBanks}
            >
              <FileQuestion size={20} strokeWidth={1.8} aria-hidden />
              <span>题库</span>
            </button>
            <button type="button" className="phone-drawer-tool" onClick={navigation.onOpenCalendar}>
              <CalendarDays size={20} strokeWidth={1.8} aria-hidden />
              <span>日历</span>
            </button>
            {navigation.onOpenGame ? (
              <button type="button" className="phone-drawer-tool" onClick={navigation.onOpenGame}>
                <Gamepad2 size={20} strokeWidth={1.8} aria-hidden />
                <span>游戏</span>
              </button>
            ) : null}
            {navigation.onOpenTeach ? (
              <button type="button" className="phone-drawer-tool" onClick={navigation.onOpenTeach}>
                <GraduationCap size={20} strokeWidth={1.8} aria-hidden />
                <span>教学</span>
              </button>
            ) : null}
            {navigation.onOpenClassroom ? (
              <button
                type="button"
                className="phone-drawer-tool"
                onClick={navigation.onOpenClassroom}
              >
                <Radio size={20} strokeWidth={1.8} aria-hidden />
                <span>上课</span>
              </button>
            ) : null}
            {navigation.onOpenAdmin ? (
              <button type="button" className="phone-drawer-tool" onClick={navigation.onOpenAdmin}>
                <ShieldCheck size={20} strokeWidth={1.8} aria-hidden />
                <span>管理</span>
              </button>
            ) : null}
          </>
        ) : null}
      </nav>
      {searching ? (
        <input
          className="phone-drawer-search"
          type="search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索聊天"
        />
      ) : null}

      <span className="sr-only" role="status">
        {reorder.announcement}
      </span>
      <div className="phone-drawer-scroll" ref={scrollRef} {...reorder.events}>
        {pinnedItems.length ? (
          <nav className="phone-drawer-nav phone-drawer-pins" aria-label="置顶">
            <details
              className="phone-drawer-group"
              key={searching ? 'search' : 'pins'}
              open={searching || pinsOpen}
              onToggle={(event) => {
                if (!searching) setPinsOpen(event.currentTarget.open);
              }}
            >
              <summary className="phone-drawer-section-toggle">
                <h3>置顶</h3>
                <ChevronDown size={14} strokeWidth={1.8} aria-hidden />
              </summary>
              <div className="phone-drawer-group-items">
                {pinnedItems.map((item) =>
                  'chat' in item ? renderRow(item.chat, false) : renderCourse(item.course),
                )}
              </div>
            </details>
          </nav>
        ) : null}
        {!searching ? (
          <>
            <nav className="phone-drawer-nav phone-drawer-courses" aria-label="全部课程">
              <details
                className="phone-drawer-group"
                open={coursesOpen}
                onToggle={(event) => setCoursesOpen(event.currentTarget.open)}
              >
                <summary className="phone-drawer-section-toggle">
                  <h3>课程</h3>
                  <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
                </summary>
                <div className="phone-drawer-group-items">
                  {!otherCourses.length ? (
                    <p className="phone-drawer-empty">
                      {courses.length ? '课程均已置顶' : '还没有课程'}
                    </p>
                  ) : null}
                  {shownCourses.map(renderCourse)}
                  <PendingCourseApplications />
                  {otherCourses.length > DRAWER_COURSE_PEEK + 1 ? (
                    <button
                      type="button"
                      className="phone-drawer-more-courses"
                      aria-expanded={allCoursesShown}
                      onClick={() => setAllCoursesShown(!allCoursesShown)}
                    >
                      <span className="phone-drawer-more-marbles" aria-hidden>
                        {(allCoursesShown ? [] : hiddenCourses.slice(0, 3)).map((course) => (
                          <img
                            key={course.id}
                            src={resolveNativeCourseAvatar(course.id, course.courseCode)}
                            alt=""
                          />
                        ))}
                      </span>
                      <span>{allCoursesShown ? '收起' : `还有 ${hiddenCourses.length} 门`}</span>
                      <ChevronDown size={14} strokeWidth={1.8} aria-hidden />
                    </button>
                  ) : null}
                </div>
              </details>
              {onCreateCourse ? (
                <button
                  type="button"
                  className="phone-drawer-create"
                  aria-label="新课程"
                  data-onboarding="new-course"
                  onClick={onCreateCourse}
                >
                  <Plus size={14} strokeWidth={1.8} aria-hidden />
                  <span>新课程</span>
                </button>
              ) : null}
            </nav>
            {learningActions.length && !compact ? (
              <LearningToolsCard actions={learningActions} />
            ) : null}
          </>
        ) : null}
        <details
          key={searching ? 'search' : 'recent'}
          className="phone-drawer-group phone-drawer-recent"
          open
        >
          <summary className="phone-drawer-section-toggle">
            <h3>最近</h3>
            <ChevronDown size={14} strokeWidth={1.8} aria-hidden />
          </summary>
          {recentPaging && (loadingRecent || recentPaging.state === 'error') && (
            <button
              type="button"
              className="phone-drawer-retry"
              aria-label={loadingRecent ? '正在加载最近聊天' : '重新加载最近聊天'}
              title={loadingRecent ? '正在加载最近聊天' : '部分聊天加载失败，点击重试'}
              disabled={loadingRecent}
              onClick={() => void recentPaging.onLoadMore()}
            >
              {loadingRecent ? (
                <GlassSpinner size={14} />
              ) : (
                <RotateCw size={14} strokeWidth={1.8} aria-hidden />
              )}
            </button>
          )}
          {recentConversations.length ? (
            <>
              {recentConversations
                .slice(0, recentWindow.count)
                .map((conversation) => renderRow(conversation, false))}
            </>
          ) : (
            <p className="phone-drawer-empty">
              <MessageCircle size={14} aria-hidden />
              {pinnedConversations.length
                ? '没有其他聊天'
                : keyword
                  ? '没有找到相关聊天'
                  : '还没有聊天'}
            </p>
          )}
          <ConversationListEnd
            listWindow={recentWindow}
            paging={recentPaging?.state === 'idle' ? recentPaging : undefined}
            length={allConversations.length}
          />
        </details>
      </div>

      {compact && navigation ? (
        <button
          type="button"
          className="phone-drawer-account"
          onClick={navigation.onOpenSettings}
          aria-label="我的"
        >
          <span className="phone-drawer-account-avatar" aria-hidden>
            {accountAvatar && failedAvatar !== accountAvatar ? (
              <img src={accountAvatar} alt="" onError={() => setFailedAvatar(accountAvatar)} />
            ) : (
              <UserRound size={18} strokeWidth={1.7} />
            )}
          </span>
          <span>我的</span>
        </button>
      ) : null}
      {deletionError ? (
        <p className="phone-drawer-empty" role="alert">
          {deletionError}
        </p>
      ) : null}
      {onOpenRecentChat && history.error ? (
        <p className="phone-drawer-empty" role="status">
          {history.error}
        </p>
      ) : null}
      {courseActions ? (
        <GlassMenu
          anchor={courseActions.anchor}
          align="start"
          label={courseActions.course.courseCode || courseActions.course.name}
          onClose={() => setCourseActions(null)}
          items={[
            {
              key: 'pin',
              label: pinnedCourseIds.includes(courseActions.course.id) ? '取消置顶' : '置顶',
              icon: pinnedCourseIds.includes(courseActions.course.id) ? (
                <PinOff size={17} aria-hidden />
              ) : (
                <Pin size={17} aria-hidden />
              ),
              onSelect: () => togglePinned('course', courseActions.course.id),
            },
            ...(courseActions.deleteOnly
              ? []
              : [
                  {
                    key: 'tools',
                    label: '学习工具',
                    icon: <BookOpen size={17} aria-hidden />,
                    onSelect: () => {
                      setCourseMenu(courseActions);
                      setCourseActions(null);
                    },
                  },
                ]),
            ...(courseActions.deleteOnly ||
            courseMeta[courseActions.course.id]?.accessRole === 'enrolled' ||
            !navigation?.onManageCourse
              ? []
              : [
                  {
                    key: 'publish',
                    label:
                      courseMeta[courseActions.course.id]?.visibility === 'private'
                        ? '发布到商城'
                        : '发布设置',
                    icon: <FolderUp size={17} strokeWidth={1.7} aria-hidden />,
                    onSelect: () => {
                      setCourseActions(null);
                      navigation?.onManageCourse?.(courseActions.course, 'publish');
                    },
                  },
                  {
                    key: 'edit',
                    label: '编辑',
                    icon: <PencilLine size={17} strokeWidth={1.7} aria-hidden />,
                    onSelect: () => {
                      setCourseActions(null);
                      navigation?.onManageCourse?.(courseActions.course, 'edit');
                    },
                  },
                ]),
            {
              key: 'delete',
              label: '删除课程',
              icon: <Trash2 size={17} strokeWidth={1.7} aria-hidden />,
              destructive: true,
              disabled: !navigation?.onManageCourse,
              onboarding:
                courseActions.course.id === PLATFORM_TUTORIAL_COURSE_ID
                  ? 'course-delete'
                  : undefined,
              onSelect: () => {
                setCourseActions(null);
                navigation?.onManageCourse?.(courseActions.course, 'delete');
              },
            },
          ]}
        />
      ) : null}
      {courseMenu ? (
        <CourseToolsMenu
          anchor={courseMenu.anchor}
          align="start"
          courseName={courseMenu.course.courseCode || courseMenu.course.name}
          onClose={() => setCourseMenu(null)}
          onSelect={(page) => {
            setCourseMenu(null);
            onOpenCourseTool(courseMenu.course.id, page);
          }}
        />
      ) : null}
      {menu ? (
        <div className="phone-chat-actions-layer">
          <button
            type="button"
            className="phone-chat-actions-backdrop"
            onClick={closeMenu}
            aria-label="关闭菜单"
          />
          <div
            className="phone-chat-actions-preview"
            style={{ top: menu.top, height: menu.height }}
          >
            {menu.conversation.title}
          </div>
          <div
            className={`phone-chat-actions${menu.placeAbove ? ' is-above' : ''}`}
            role="menu"
            aria-label={menu.conversation.title}
            style={
              menu.placeAbove
                ? { bottom: `calc(100% - ${menu.top - 8}px)` }
                : { top: menu.top + menu.height + 8 }
            }
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => togglePinned('chat', menu.conversation.id)}
            >
              {pinnedChatIds.includes(menu.conversation.id) ? (
                <>
                  <span>取消置顶</span>
                  <PinOff size={18} />
                </>
              ) : (
                <>
                  <span>置顶</span>
                  <Pin size={18} />
                </>
              )}
            </button>
            <button
              type="button"
              role="menuitem"
              className="phone-chat-actions-danger"
              disabled={deletionBlocked(menu.conversation)}
              onClick={() => void removeConversation(menu.conversation)}
            >
              <span>删除</span>
              <Trash2 size={18} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
