import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { BookOpen, Brain, FileQuestion, FolderUp, Presentation, Target } from 'lucide-react';
import type { LocalCourseWorkspace } from '../../domain/models';
import type { CourseLearningPage, CourseOpenTarget } from '../../lib/native-launch';
import type { useChatPane } from '../ChatDesk';
import type { CourseMaterialKind } from '../CourseMaterialsPage';
import type { DrawerLearningAction } from '../PhoneChatDrawer';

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

// Chat remains mounted behind learning pages. The drawer remembers where to return on phones.
export function useCourseNavigation({
  workspace,
  pane,
  initialPage,
  phoneLayout,
  compactLayout,
  onOpenProblemBank,
  onSwitchCourse,
}: {
  workspace: LocalCourseWorkspace;
  pane: ReturnType<typeof useChatPane>;
  initialPage?: CourseOpenTarget['page'];
  phoneLayout: boolean;
  compactLayout: boolean;
  onOpenProblemBank: () => void;
  onSwitchCourse: (courseId: string) => void;
}) {
  // 手机和窄窗口：点顶栏中间的课程名弹出学习菜单。
  const [headerMenuAnchor, setHeaderMenuAnchor] = useState<HTMLButtonElement | null>(null);
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
  const closePanel = useCallback(() => setMobilePanel(null), []);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  // 从侧边栏进的二级页面，返回时回到打开的侧边栏；从聊天里进的直接回聊天。
  const phonePageFromDrawerRef = useRef(false);

  const [focusedMemoryId, setFocusedMemoryId] = useState<string | null>(null);
  // 学习页在右侧标签中保持挂载，切换时保留搜索和滚动位置。
  const [phonePage, setPhonePageState] = useState<CourseOpenTarget['page'] | 'profile' | null>(
    () => initialPage ?? (pane?.managed ? null : readOpenPhonePage()),
  );
  const [learningPages, setLearningPages] = useState<CourseLearningPage[]>(() =>
    phonePage && phonePage !== 'profile' && phonePage !== 'calendar' ? [phonePage] : [],
  );
  const setPhonePage = useCallback(
    (page: typeof phonePage) => {
      if (page && page !== 'profile' && page !== 'calendar') {
        // 窄窗口只保留当前学习页，宽窗口保留已打开页面的状态。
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
  const closePhonePage = () => {
    setPhonePage(null);
    // 窄窗口返回聊天时关闭当前学习页。
    if (compactLayout) setLearningPages([]);
    if (phonePageFromDrawerRef.current) setMobilePanel('sessions');
    phonePageFromDrawerRef.current = false;
  };
  // 空页面的「去聊天」：直接回到聊天，不再打开抽屉。
  const backToChat = () => {
    phonePageFromDrawerRef.current = false;
    closePhonePage();
  };
  const returnToChat = useCallback(() => {
    phonePageFromDrawerRef.current = false;
    setMobilePanel(null);
    setHeaderMenuAnchor(null);
    setPhonePage(null);
  }, [setPhonePage]);

  // 笔记 / 题库页的上传键：文件交给资料页，用同一条整理队列。
  const [pendingMaterialUpload, setPendingMaterialUpload] = useState<{
    kind: CourseMaterialKind;
    files: File[];
  } | null>(null);
  const uploadFromPage = (kind: CourseMaterialKind, files: File[]) => {
    setPendingMaterialUpload({ kind, files });
    setPhonePage('materials');
  };

  // 课程菜单打开独立题库，工作空间则在预览栏内打开同一套题库。
  const openProblemBank = useCallback(() => {
    if (phoneLayout) onOpenProblemBank();
    else setPhonePage('problems');
    setMobilePanel(null);
  }, [onOpenProblemBank, phoneLayout, setPhonePage]);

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

  return {
    phonePage,
    setPhonePage,
    learningPages,
    closeLearningPage,
    closePhonePage,
    backToChat,
    returnToChat,
    mobilePanel,
    setMobilePanel,
    closePanel,
    headerMenuAnchor,
    setHeaderMenuAnchor,
    focusedMemoryId,
    setFocusedMemoryId,
    openMemoryDialog,
    openCourseJar,
    pendingMaterialUpload,
    setPendingMaterialUpload,
    uploadFromPage,
    openNotebookLibrary,
    openProblemBank,
    courseToolActions,
    openFromDrawer,
    handleWorkspaceTouchStart,
    handleWorkspaceTouchEnd,
    dismissKeyboardOnDrag,
  };
}
