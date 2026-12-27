import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Gamepad2,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  LockKeyhole,
  FileQuestion,
  FolderUp,
  MessageCircle,
  Plus,
  Radio,
  GraduationCap,
  ShieldCheck,
  Search,
  SquarePen,
  PencilLine,
  Trash2,
  Pin,
  PinOff,
  Ellipsis,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import { bundledMarbleAvatar, nativeAccountAvatarUrl, resolveNativeCourseAvatar } from '../assets';
import { ChatSidebarToggle, useChatWorkspaceShell } from './ChatWorkspaceShell';
import { CourseToolsMenu, GlassMenu } from './CourseToolsMenu';
import type { CourseLearningPage } from '../lib/native-launch';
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
import { useListWindow } from './GlassLoadMore';
import type { LocalConversation, LocalCourseSummary } from '../domain/models';
import { readPinnedChatIds, writePinnedChatIds } from '../lib/phone-pinned-chats';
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
              data-marble-target={id === 'memory' ? '2' : undefined}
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

/** Shared course navigation and recent conversations. */
const DRAWER_COURSE_PEEK = 5;
const DRAWER_CHAT_PEEK = 5;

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
  onDeleteConversation,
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
  onDeleteConversation: (conversation: T) => void;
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
  const accountAvatar = navigation?.avatarUrl || nativeAccountAvatarUrl(null, null);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [coursesOpen, setCoursesOpen] = useState(true);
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
  // 课程很多时只露出前几门（当前课程总在里面），其余收进「还有 N 门」。
  const [allCoursesShown, setAllCoursesShown] = useState(false);
  // 一门课聊天很多时，展开也只先露出几条，其余点「还有 N 个」再显示。
  const [allChatsCourseIds, setAllChatsCourseIds] = useState<string[]>([]);
  const shownCourses = useMemo(() => {
    if (allCoursesShown || courses.length <= DRAWER_COURSE_PEEK + 1) return courses;
    const head = courses.slice(0, DRAWER_COURSE_PEEK);
    const current = courses.find((course) => course.id === selectedCourseId);
    return current && !head.includes(current)
      ? [current, ...head.slice(0, DRAWER_COURSE_PEEK - 1)]
      : head;
  }, [allCoursesShown, courses, selectedCourseId]);
  const hiddenCourses =
    shownCourses.length < courses.length
      ? courses.filter((course) => !shownCourses.includes(course))
      : [];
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
  const visibleConversations = keyword
    ? allConversations.filter((conversation) => conversation.title.toLowerCase().includes(keyword))
    : allConversations;
  // 置顶和删除：长按一条聊天（或点当前聊天右边的 ⋯）弹出菜单。置顶只记在本机。
  const [pinnedIds, setPinnedIds] = useState(readPinnedChatIds);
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
  const pinnedConversations = pinnedIds
    .map((id) => visibleConversations.find((conversation) => conversation.id === id))
    .filter((conversation): conversation is RecentChat => Boolean(conversation));
  const recentConversations = visibleConversations.filter(
    (conversation) => !pinnedIds.includes(conversation.id),
  );
  const recentWindow = useListWindow(recentConversations.length, keyword);
  useRemoteConversationSearch(query, onOpenRecentChat ? history.search : onRemoteSearch);

  const togglePinned = (conversation: RecentChat) => {
    const next = pinnedIds.includes(conversation.id)
      ? pinnedIds.filter((id) => id !== conversation.id)
      : [conversation.id, ...pinnedIds];
    setPinnedIds(next);
    writePinnedChatIds(next);
    closeMenu();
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

  const shownChatsForCourse = (courseId: string) => {
    const chats = allConversations.filter((conversation) => conversation.courseId === courseId);
    return allChatsCourseIds.includes(courseId) || chats.length <= DRAWER_CHAT_PEEK + 1
      ? chats
      : chats.slice(0, DRAWER_CHAT_PEEK);
  };

  const activeCourseChatVisible =
    !searching &&
    coursesOpen &&
    expandedCourses.includes(selectedCourseId) &&
    shownCourses.some((course) => course.id === selectedCourseId) &&
    shownChatsForCourse(selectedCourseId).some(
      (conversation) => conversation.id === selectedConversationId,
    );

  const renderRow = (conversation: RecentChat, inCourse: boolean) => {
    const active = conversation.id === selectedConversationId;
    const preferCourse =
      activeCourseChatVisible &&
      (chatSelection?.conversationId !== selectedConversationId || chatSelection.inCourse);
    const primary = active && inCourse === preferCourse;
    const pending =
      conversation.id === pendingConversationId &&
      (chatSelection?.conversationId === conversation.id
        ? chatSelection.inCourse === inCourse
        : !inCourse);
    return (
      <div
        key={conversation.id}
        data-pending={pending || undefined}
        className={`phone-drawer-row${primary ? ' phone-drawer-row-active' : active ? ' phone-drawer-row-current' : ''}`}
      >
        <button
          type="button"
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
          <span className="phone-drawer-row-title">{conversation.title}</span>
        </button>
        <button
          type="button"
          className="phone-drawer-delete"
          onClick={(event) =>
            openMenuFor(conversation, event.currentTarget.closest('.phone-drawer-row'))
          }
          aria-label={`更多操作：${conversation.title}`}
        >
          <Ellipsis size={18} />
        </button>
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

      <div className="phone-drawer-scroll">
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
                  {!courses.length ? <p className="phone-drawer-empty">还没有课程</p> : null}
                  {shownCourses.map((course) => {
                    const current = course.id === selectedCourseId;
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
                    const chats = allConversations.filter((chat) => chat.courseId === course.id);
                    return (
                      <div className="phone-drawer-course-group" key={course.id}>
                        <div
                          className={`phone-drawer-course-heading${current ? ' is-current' : ''}`}
                          data-guide-course-id={course.id}
                          style={hoverStyle}
                        >
                          <button
                            type="button"
                            className="phone-drawer-course"
                            data-onboarding={
                              course.id === PLATFORM_TUTORIAL_COURSE_ID
                                ? 'tutorial-course'
                                : undefined
                            }
                            aria-label={`${course.courseCode || course.name}${visibility ? `，${visibilityLabel}` : ''}`}
                            title={`${course.name}${visibility ? ` · ${visibilityLabel}` : ''} · 点击进入课程，右键或长按打开课程菜单`}
                            disabled={newChatDisabled}
                            aria-keyshortcuts="Shift+F10"
                            onClick={(event) => {
                              if (longPressFiredRef.current && event.detail !== 0) {
                                longPressFiredRef.current = false;
                                return;
                              }
                              setCourseActions(null);
                              setCourseMenu(null);
                              onCreateCourseChat(course.id);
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
                              showOptions(
                                event.currentTarget,
                                event.button !== 2 && longPressFiredRef.current,
                              );
                            }}
                            onKeyDown={(event) => {
                              if (
                                event.key === 'ContextMenu' ||
                                (event.shiftKey && event.key === 'F10')
                              ) {
                                event.preventDefault();
                                showOptions(event.currentTarget);
                              }
                            }}
                          >
                            <img
                              src={avatarUrl}
                              alt=""
                              aria-hidden
                              data-marble-target={current ? '1' : undefined}
                            />
                            <span className="phone-drawer-course-label">{label}</span>
                            {courseMeta[course.id]?.hasUpdate ? (
                              <img
                                className="phone-drawer-course-update"
                                src={marbleImages.amber}
                                alt="有更新"
                                title={courseMeta[course.id]?.updateSummary || '机构发布了新版'}
                              />
                            ) : null}
                          </button>
                          {visibility === 'private' ? (
                            <span
                              className="phone-drawer-course-private"
                              title="Private · 私有版"
                              aria-hidden
                            >
                              <LockKeyhole size={13} strokeWidth={1.8} />
                            </span>
                          ) : null}
                          <div className="phone-drawer-course-actions">
                            <button
                              type="button"
                              aria-label={`${expanded ? '收起' : '展开'}${label}的聊天`}
                              title={expanded ? '收起聊天' : '展开聊天'}
                              aria-expanded={expanded}
                              aria-controls={expanded ? 'course-chats-' + course.id : undefined}
                              onClick={() =>
                                setExpandedCourses((ids) =>
                                  ids.includes(course.id)
                                    ? ids.filter((id) => id !== course.id)
                                    : [...ids, course.id],
                                )
                              }
                            >
                              <ChevronRight size={16} strokeWidth={1.8} aria-hidden />
                            </button>
                          </div>
                        </div>
                        {expanded ? (
                          <div
                            className="phone-drawer-course-chats"
                            id={'course-chats-' + course.id}
                            role="group"
                            aria-label={`${course.courseCode || course.name}的聊天`}
                          >
                            {chats.length ? (
                              shownChatsForCourse(course.id).map((conversation) =>
                                renderRow(conversation, true),
                              )
                            ) : (
                              <p className="phone-drawer-course-empty">暂无聊天</p>
                            )}
                            {chats.length > DRAWER_CHAT_PEEK + 1 &&
                            !allChatsCourseIds.includes(course.id) ? (
                              <button
                                type="button"
                                className="phone-drawer-more-chats"
                                onClick={() => setAllChatsCourseIds((ids) => [...ids, course.id])}
                              >
                                还有 {chats.length - DRAWER_CHAT_PEEK} 个
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  <PendingCourseApplications />
                  {hiddenCourses.length || allCoursesShown ? (
                    <button
                      type="button"
                      className="phone-drawer-more-courses"
                      aria-expanded={allCoursesShown}
                      onClick={() => setAllCoursesShown((shown) => !shown)}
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
        {pinnedConversations.length ? (
          <>
            <p className="phone-drawer-section">置顶</p>
            {pinnedConversations.map((conversation) => renderRow(conversation, false))}
          </>
        ) : null}
        <details className="phone-drawer-group phone-drawer-recent" open>
          <summary className="phone-drawer-section-toggle">
            <h3>最近</h3>
            <ChevronDown size={14} strokeWidth={1.8} aria-hidden />
          </summary>
          {recentConversations.length ? (
            <>
              {recentConversations
                .slice(0, recentWindow.count)
                .map((conversation) => renderRow(conversation, false))}
            </>
          ) : (
            <p className="phone-drawer-empty">
              <img src={marbleImages.blue} alt="" aria-hidden />
              {keyword
                ? '没有找到相关聊天'
                : pinnedConversations.length
                  ? '没有其他聊天'
                  : '还没有聊天'}
            </p>
          )}
          <ConversationListEnd
            listWindow={recentWindow}
            paging={keyword ? undefined : onOpenRecentChat ? history.paging : paging}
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
            <button type="button" role="menuitem" onClick={() => togglePinned(menu.conversation)}>
              {pinnedIds.includes(menu.conversation.id) ? (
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
              className={
                menu.conversation.courseId === (selectedCourseId || null)
                  ? 'phone-chat-actions-danger'
                  : undefined
              }
              onClick={() => {
                const conversation = menu.conversation;
                closeMenu();
                const original =
                  conversation.courseId === (selectedCourseId || null)
                    ? conversations.find((row) => row.id === conversation.id)
                    : undefined;
                if (original) onDeleteConversation(original);
                else onOpenRecentChat?.(conversation.courseId, conversation.id);
              }}
            >
              {menu.conversation.courseId === (selectedCourseId || null) &&
              conversations.some((row) => row.id === menu.conversation.id) ? (
                <>
                  <span>删除</span>
                  <Trash2 size={18} />
                </>
              ) : (
                <>
                  <span>打开聊天</span>
                  <MessageCircle size={18} />
                </>
              )}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
