import {
  createContext,
  Fragment,
  memo,
  useContext,
  useState,
  useLayoutEffect,
  useEffect,
  useRef,
  useCallback,
  type DragEvent,
  type ReactNode,
} from 'react';
import { Maximize2, Minimize2, Columns2, MessageSquare, Plus, X, FolderOpen } from 'lucide-react';
import { useChatDeleted } from '../lib/chat-deletion';
import { getLocalRepository } from '../data/repository';
import type { LocalCourseSummary, LocalCourseWorkspace } from '../domain/models';
import type { CourseLearningPage } from '../lib/native-launch';
import type { ChatQuote } from '../lib/chat-quote';
import type { ProblemChatRequest } from '../lib/problem-chat';
import { useCompactLayout } from '../lib/use-phone-layout';
import { ChatNewTab } from './ChatNewTab';
import { ChatSidebarToggle } from './ChatWorkspaceShell';
import { useChatSwitch } from './useChatSwitch';
import { WorkspaceDivider } from './WorkspaceDivider';
import './chat-desk.css';

import {
  type ChatTab,
  type Layout,
  type Side,
  type Status,
  type WorkspaceRequest,
  type DocumentRequest,
  syncDocuments,
  tab,
  select,
  activateDeskTab,
  closeFolder,
  askFromPractice,
  quoteFromHandout,
  move,
  mergePanes,
  splitPanes,
  remove,
  type Desk,
  single,
  updateTab,
  needsInstance,
  recentWordPane,
  enterCourse,
  courseToolFolders,
  navigationSide,
  workspaceForChat,
} from '../lib/chat-desk-layout';
export type { ChatTab } from '../lib/chat-desk-layout';

const deskTabType = 'application/x-syntara-chat-tab';
type TabDrag = { key: number; side: Side };
type DeskDocument = {
  key: number;
  header?: HTMLDivElement;
  body?: HTMLDivElement;
  visible: boolean;
  focused: boolean;
  side: Side;
};

type Pane = {
  courseId: string | null;
  pendingConversationId?: string;
  busyChatIds: ReadonlySet<string>;
  leaving: boolean;
  reveal?: 'course' | 'chat';
  prepared?: (key: number) => void;
  managed: boolean;
  tabHeader: boolean;
  tabHost?: HTMLDivElement;
  documents?: Map<string, DeskDocument>;
  syncDocuments: (owner: number, ids: string[], request?: DocumentRequest) => void;
  dragDocument: (event: DragEvent, key: number) => void;
  moveDocument: (key: number, side: Side) => void;
  endDrag: () => void;
  activate: (key?: number) => void;
  singleTabs: ReactNode;
  split: boolean;
  canRestoreSplit: boolean;
  focused: boolean;
  visible: boolean;
  side: Side;
  startFiles: boolean;
  recentWord: boolean;
  history?: Status['history'];
  request?: WorkspaceRequest;
  quote?: ChatQuote;
  quoteHandout: (quote: ChatQuote, origin?: number) => void;
  clearQuote: (quote: ChatQuote) => void;
  problemChat?: ProblemChatRequest;
  askProblem: (request: Omit<ProblemChatRequest, 'id'>, origin?: number) => void;
  clearProblemChat: (id: number) => void;
  consume: (key: number, request: WorkspaceRequest) => void;
  openBeside: (origin: number, courseId: string, request?: WorkspaceRequest) => void;
  openCourse: (id: string) => void;
  startSplit: () => void;
  hasChat: boolean;
  openTool: (id: string, page: CourseLearningPage) => void;
  changeScope: (id: string | null, draft: string) => void;
  open: (courseId: string | null, id?: string | null, draft?: string) => void;
  focus: () => void;
  report: (key: number, status: Status) => void;
  key: number;
};
const Context = createContext<Pane | null>(null);
export function useChatPane() {
  return useContext(Context);
}
export function useChatTabStatus(
  { conversationId, title, busy, unsaved, files, keep, history, wordCount, previewTab }: Status,
  ready = true,
) {
  const pane = useChatPane();
  const key = pane?.key,
    report = pane?.report,
    prepared = pane?.prepared;
  useLayoutEffect(() => {
    if (ready && key !== undefined) prepared?.(key);
  }, [prepared, ready, key]);
  useLayoutEffect(() => {
    if (key !== undefined && !prepared)
      report?.(key, {
        conversationId,
        title,
        busy,
        unsaved,
        files,
        keep,
        history,
        wordCount,
        previewTab,
      });
  }, [
    key,
    report,
    prepared,
    conversationId,
    title,
    busy,
    unsaved,
    files,
    keep,
    history,
    wordCount,
    previewTab,
  ]);
}
function splitControl(split: boolean, canRestore: boolean) {
  if (split) return { title: '展开右栏', Icon: Maximize2 };
  if (canRestore) return { title: '恢复分栏', Icon: Minimize2 };
  return { title: '双栏聊天', Icon: Columns2 };
}

export function ChatSplitButton() {
  const pane = useChatPane();
  if (!pane || pane.split) return null;
  const { title, Icon } = splitControl(false, pane.canRestoreSplit);
  return (
    <button
      className={pane.courseId ? 'phone-glass-button cp-trigger' : 'phone-glass-button'}
      type="button"
      aria-label={title}
      title={title}
      onClick={pane.startSplit}
    >
      <Icon size={19} strokeWidth={1.8} aria-hidden />
    </button>
  );
}

type Renderer = (
  tab: ChatTab,
  workspace: LocalCourseWorkspace | null,
  refresh: () => Promise<void>,
) => ReactNode;
// Share concurrent reads between panes, but never retain resolved course
// data in a global cache. A subsequent refresh always gets a fresh snapshot.
function createReader() {
  const pending = new Map<string, Promise<LocalCourseWorkspace>>();
  return (id: string) => {
    const existing = pending.get(id);
    if (existing) return existing;
    const request = getLocalRepository()
      .then((repo) => repo.loadCourseWorkspace(id))
      .then((next) => {
        if (next?.course.id !== id) throw Error('课程暂时不可用');
        return next;
      })
      .finally(() => pending.delete(id));
    pending.set(id, request);
    return request;
  };
}

type PanelProps = {
  pane: Pane | null;
  item: ChatTab;
  render: Renderer;
  allowed: boolean;
  shared: LocalCourseWorkspace | null;
  refresh: () => Promise<void>;
  readCourse: ReturnType<typeof createReader>;
  children?: ReactNode;
};

// The first hidden render lets Word suspend. Reordering other courses' tabs
// after that should not rerender every retained editor and message list.
const Panel = memo(
  function Panel({ pane, children, ...props }: PanelProps) {
    return (
      <Context.Provider value={pane}>
        {props.item.key === 0 ? children : <Secondary {...props} />}
      </Context.Provider>
    );
  },
  (a, b) =>
    a.pane?.visible === false &&
    b.pane?.visible === false &&
    a.pane.prepared === b.pane.prepared &&
    !a.pane.documents?.size &&
    !b.pane.documents?.size &&
    a.item === b.item &&
    a.allowed === b.allowed &&
    a.shared === b.shared &&
    a.render === b.render &&
    a.refresh === b.refresh &&
    a.children === b.children &&
    a.pane.focused === b.pane.focused &&
    a.pane.recentWord === b.pane.recentWord &&
    a.pane.tabHost === b.pane.tabHost &&
    a.pane.tabHeader === b.pane.tabHeader,
);

function Secondary({
  item,
  render,
  allowed,
  shared,
  refresh,
  readCourse,
}: Omit<PanelProps, 'pane' | 'children'>) {
  const [initial, setInitial] = useState(() => ({ ...item, request: undefined }));
  useChatDeleted(({ courseId, id }) => {
    // An open tab must stop requiring the removed session when reloading its course.
    if (initial.courseId === courseId && initial.conversationId === id)
      setInitial((tab) => ({ ...tab, conversationId: null }));
  });
  const [workspace, setWorkspace] = useState<LocalCourseWorkspace | null>(null);
  const [error, setError] = useState(false);
  const pane = useChatPane();
  const read = useCallback(async () => {
    const id = initial.courseId;
    if (!id || !allowed) throw Error('课程暂时不可用');
    return readCourse(id);
  }, [initial.courseId, allowed, readCourse]);
  const load = useCallback(async () => setWorkspace(await read()), [read]);
  const local =
    shared?.course.id === initial.courseId &&
    (!initial.conversationId ||
      shared.conversations.some(
        (row) => row.courseId === initial.courseId && row.id === initial.conversationId,
      ));
  useEffect(() => {
    if (local || !initial.courseId || !allowed) return;
    let disposed = false;
    void read().then(
      (next) => {
        if (!disposed) setWorkspace(next);
      },
      () => {
        if (!disposed) setError(true);
      },
    );
    return () => {
      disposed = true;
    };
  }, [local, read, initial.courseId, allowed]);
  const current = local ? shared : workspace;
  const missingChat =
    current &&
    initial.conversationId &&
    !current.conversations.some(
      (row) => row.courseId === initial.courseId && row.id === initial.conversationId,
    );
  const failed = !allowed || error || !!missingChat;
  const prepared = pane?.prepared;
  useLayoutEffect(() => {
    if (failed) prepared?.(item.key);
  }, [failed, prepared, item.key]);
  if (!allowed || error || missingChat || (initial.courseId && !current))
    return (
      <div
        className="chat-desk-loading"
        data-chat-side={pane?.visible ? item.side : 'hidden'}
        role="status"
      >
        {!allowed || error
          ? '暂时无法打开这门课'
          : missingChat
            ? '本课程中找不到这条聊天'
            : '正在打开课程…'}
      </div>
    );
  return render(initial, current, local ? refresh : load);
}

// The header owns the DOM slot. Course layouts retain no DOM or editor references.
function PreviewSlot({
  owner,
  register,
  bodySide,
}: {
  owner: number;
  register: (key: number, el: HTMLDivElement | null) => void;
  bodySide?: Side | 'hidden';
}) {
  const attach = useCallback((el: HTMLDivElement | null) => register(owner, el), [owner, register]);
  if (bodySide)
    return (
      <div
        className="course-workspace is-split has-persistent-sidebar"
        data-preview="full"
        data-chat-side={bodySide}
        inert={bodySide === 'hidden'}
      >
        <aside className="course-preview" aria-label="资料预览">
          <div className="study-view" ref={attach} />
        </aside>
      </div>
    );
  return <div className="chat-desk-slot" ref={attach} />;
}

function usePreviewSlots() {
  const [hosts, setHosts] = useState(() => new Map<number, HTMLDivElement>());
  const register = useCallback((key: number, el: HTMLDivElement | null) => {
    setHosts((previous) => {
      const next = new Map(previous);
      if (el) next.set(key, el);
      else next.delete(key);
      return next;
    });
  }, []);
  return [hosts, register] as const;
}

export function ChatDesk({
  children,
  courses,
  courseId,
  workspace,
  allowed,
  render,
  refresh,
}: {
  children: ReactNode;
  courses: LocalCourseSummary[];
  courseId: string | null;
  workspace: LocalCourseWorkspace | null;
  allowed: (id: string | null) => boolean;
  render: Renderer;
  refresh: () => Promise<void>;
}) {
  const compact = useCompactLayout();
  const [ratios] = useState(() => new Map<string | null, number>());
  const [readCourse] = useState(createReader);
  const [desk, setDesk] = useState<Desk>(() => [single(tab(0, 'left', courseId))]);
  const switching = useChatSwitch(desk, setDesk, compact);
  const cancelSwitch = switching.cancel;
  const busyChatIds = new Set(
    switching.tabs.flatMap((tab) => (tab.busy && tab.conversationId ? [tab.conversationId] : [])),
  );
  useChatDeleted(({ courseId, id }) => {
    // Retained layouts can also contain unmounted conversation tabs.
    setDesk((layouts) =>
      layouts.map((layout) => {
        const matches = (item: ChatTab) => item.courseId === courseId && item.conversationId === id;
        if (!layout.tabs.some(matches)) return layout;
        return {
          ...layout,
          tabs: layout.tabs.map((item) =>
            matches(item)
              ? { ...item, conversationId: null, title: item.files ? item.title : '新聊天' }
              : item,
          ),
        };
      }),
    );
  });
  const state = desk[0];
  const [hosts, register] = usePreviewSlots();
  const [bodies, registerBody] = usePreviewSlots();
  const recentWord = compact ? undefined : recentWordPane(desk);
  const navigate = useCallback(
    (update: (s: Layout) => Layout) => {
      cancelSwitch();
      setDesk((all) => {
        const next = update(all[0]);
        return next === all[0] ? all : [next, ...all.slice(1)];
      });
    },
    [cancelSwitch],
  );
  const counter = useRef(0);
  const syncPages = useCallback((owner: number, ids: string[], request?: DocumentRequest) => {
    const first = counter.current + 1;
    counter.current += ids.length;
    setDesk((all) => syncDocuments(all, owner, ids, first, request));
  }, []);
  const [drag, setDrag] = useState<TabDrag | null>(null);
  const split = state.right !== null;
  // A surviving workspace must continue to fill its pane after the opposite side closes.
  const showTabs =
    state.tabs.length > 1 ||
    !!state.tabs[0].choosing ||
    state.tabs[0].workspace ||
    (!compact && state.tabs[0].files);
  const managed = showTabs || state.tabs[0].files;
  const focused = state[state.focus]!;
  // A narrow window shows only the focused pane. Keep its files in the same
  // header on resize, without suppressing the compact chat's course menu.
  const tabHeader = showTabs && (!compact || state.tabs.some((t) => t.key === focused && t.files));
  const selectedTab =
    state.tabs.find((t) => t.key === focused && !t.choosing) ??
    state.tabs.find((t) => !t.choosing && t.key === state[t.side]) ??
    state.tabs.find((t) => !t.choosing);
  const sidebarOwner = selectedTab?.document
    ? state.tabs.find((t) => t.key === selectedTab.document!.owner)
    : selectedTab;
  const documents = new Map<number, Map<string, DeskDocument>>();
  for (const layout of desk) {
    for (const t of layout.tabs) {
      if (!t.document) continue;
      const { owner, id } = t.document;
      const pages = documents.get(owner) ?? new Map<string, DeskDocument>();
      pages.set(id, {
        key: t.key,
        side: t.side,
        focused: t.key === focused,
        visible: compact ? t.key === focused : t.key === state[t.side],
        header: hosts.get(t.key),
        body: bodies.get(t.key),
      });
      documents.set(owner, pages);
    }
  }
  const report = useCallback(
    (key: number, status: Status) =>
      setDesk((all) =>
        updateTab(all, key, (old) =>
          (Object.keys(status) as (keyof Status)[]).every((k) => status[k] === old[k])
            ? old
            : { ...old, ...status, draft: status.unsaved ? old.draft : '' },
        ),
      ),
    [],
  );
  const openBeside = useCallback(
    (origin: number, id: string, request?: WorkspaceRequest) => {
      const key = ++counter.current;
      navigate((s) => workspaceForChat(s, origin, id, key, request));
    },
    [navigate],
  );
  const consume = useCallback((key: number, request: WorkspaceRequest) => {
    setDesk((all) =>
      updateTab(all, key, (t) => (t.request === request ? { ...t, request: undefined } : t)),
    );
  }, []);
  function openNewTab(side: Side) {
    const key = ++counter.current;
    navigate((s) => {
      const picker = s.tabs.find((t) => t.side === side && t.choosing);
      if (picker) return select(s, picker);
      const current = s.tabs.find((t) => t.key === s[side])!;
      const next = { ...tab(key, side, current.courseId), choosing: true, title: '新标签页' };
      return select({ ...s, tabs: [...s.tabs, next] }, next);
    });
  }
  function startSplit() {
    const key = ++counter.current;
    navigate((s) => splitPanes(s, key));
  }
  function open(
    destination: Side | 'navigation',
    id: string | null,
    conversationId: string | null = null,
    draft = '',
    files = false,
    page?: CourseLearningPage,
    replaceKey?: number,
  ) {
    if (!allowed(id)) return;
    const key = ++counter.current;
    const workspaceKey = ++counter.current;
    if (destination === 'navigation' && conversationId) {
      const chat = tab(key, 'left', id, conversationId);
      switching.begin(conversationId, (all) =>
        enterCourse(all, id, key, workspaceKey, {
          chat,
          split: !compact && all[0].right !== null,
        }),
      );
      return;
    }
    cancelSwitch();
    setDesk((all) => {
      const s = all[0];
      const side = destination === 'navigation' ? navigationSide(s) : destination;
      const placeholder = s.tabs.find((t) => t.choosing && t.key === replaceKey);
      if (
        replaceKey !== undefined &&
        (!placeholder ||
          s[side] !== replaceKey ||
          (placeholder.courseId !== null && placeholder.courseId !== id))
      )
        return all;
      if ((!files && !placeholder) || s.tabs[0].courseId !== id) {
        const chat = { ...tab(key, 'left', id, conversationId, false, draft), page };
        return enterCourse(all, id, key, workspaceKey, {
          chat: files ? undefined : chat,
          files,
          split: !compact && s.right !== null,
        });
      }
      const found = files
        ? s.tabs.find((t) => t.workspace && t.side === side)
        : conversationId && s.tabs.find((t) => !t.workspace && t.conversationId === conversationId);
      if (found) {
        const layout = placeholder && found.side === side ? remove(s, placeholder.key) : s;
        return [activateDeskTab(layout, found.key, files), ...all.slice(1)];
      }
      // An expanded picker owns a slot in the remembered split.
      const next = tab(
        placeholder && s.previousSplit ? placeholder.key : key,
        side,
        id,
        conversationId,
        files,
        draft,
      );
      const tabs = placeholder
        ? s.tabs.map((t) => (t === placeholder ? next : t))
        : [...s.tabs, next];
      return [select({ ...s, tabs }, next), ...all.slice(1)];
    });
  }
  function openCourse(id: string, page?: CourseLearningPage) {
    if (!allowed(id)) return;
    cancelSwitch();
    const folder = page && courseToolFolders[page];
    if (page && (compact || !folder)) return open('navigation', id, null, '', false, page);
    const chatKey = ++counter.current;
    const filesKey = ++counter.current;
    // The drawer's compose button starts a fresh tab even in an already open course.
    const chat = page ? undefined : tab(chatKey, 'left', id);
    setDesk((all) => enterCourse(all, id, chatKey, filesKey, { chat, folder, split: !compact }));
  }
  function changeScope(item: ChatTab, id: string | null, draft: string) {
    if (!allowed(id) || id === item.courseId || item.workspace) return;
    cancelSwitch();
    const chatKey = ++counter.current;
    const filesKey = ++counter.current;
    const clearedKey = ++counter.current;
    setDesk((all) => {
      const s = all[0];
      if (s[item.side] !== item.key) return all;
      const split = !compact && s.right !== null;
      if (!draft) return enterCourse(all, id, chatKey, filesKey, { split });
      // An explicit composer scope change transfers only its text. Other
      // drafts and the destination's existing chats remain intact.
      const chat = { ...tab(chatKey, 'left', id, null, false, draft), unsaved: true };
      const blank = tab(clearedKey, item.side, item.courseId);
      const previous = {
        ...s,
        [item.side]: blank.key,
        tabs: s.tabs.map((t) => (t.key === item.key ? blank : t)),
      };
      return enterCourse([previous, ...all.slice(1)], id, chatKey, filesKey, { chat, split });
    });
  }
  function close(item: ChatTab) {
    if (item.busy || state.tabs.length === 1) return;
    if (documents.has(item.key)) {
      navigate((s) => closeFolder(s, item.key));
      return;
    }
    if (item.unsaved && !window.confirm('此标签中还有未保存的内容，确定关闭并放弃修改吗？')) return;
    navigate((s) => remove(s, item.key));
  }
  function startDrag(event: DragEvent, item: ChatTab) {
    setDrag({ key: item.key, side: item.side });
    event.dataTransfer.setData(deskTabType, String(item.key));
    event.dataTransfer.effectAllowed = 'move';
  }
  function endDrag() {
    setDrag(null);
  }
  useEffect(() => {
    if (!drag) return;
    // A portal can disappear during a drag, before its dragend bubbles.
    window.addEventListener('dragend', endDrag);
    window.addEventListener('drop', endDrag);
    return () => {
      window.removeEventListener('dragend', endDrag);
      window.removeEventListener('drop', endDrag);
    };
  }, [drag]);
  function acceptDrag(event: DragEvent) {
    if (!drag || !event.dataTransfer.types.includes(deskTabType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }
  function dropTab(event: DragEvent<HTMLDivElement>, side: Side) {
    const item = drag;
    if (!item || event.dataTransfer.getData(deskTabType) !== String(item.key)) return;
    event.preventDefault();
    endDrag();
    if (!state.tabs.some((t) => t.key === item.key && t.side === item.side)) return;
    const strip = event.currentTarget;
    const anchor = Array.from(strip.querySelectorAll<HTMLElement>('[data-desk-key]')).find((el) => {
      const rect = el.getBoundingClientRect();
      return Number(el.dataset.deskKey) !== item.key && event.clientX < rect.x + rect.width / 2;
    });
    const before = anchor ? Number(anchor.dataset.deskKey) : null;
    navigate((s) => move(s, item.key, side, before));
  }
  function group(side: Side) {
    const current = state.tabs.find((t) => t.key === state[side])!;
    const label = side === 'left' ? '左栏' : '右栏';
    const { title: splitTitle, Icon: SplitIcon } = splitControl(split, !!state.previousSplit);
    return (
      <div
        className="chat-desk-group"
        data-focused={state.focus === side}
        aria-label={label + '标签'}
        role="group"
        onDragEnter={acceptDrag}
        onDragOver={acceptDrag}
        onDrop={(event) => dropTab(event, side)}
      >
        {tabHeader && side === 'left' && <ChatSidebarToggle />}
        <div className="chat-desk-tabs">
          {state.tabs
            .filter((t) => t.side === side)
            .map((t) => {
              if (t.document) return <PreviewSlot key={t.key} owner={t.key} register={register} />;
              if (t.folderClosed && current !== t) return null;
              const merged = tabHeader && t.files;
              const title = merged ? '工作空间' : t.title;
              const selected =
                current === t &&
                (!compact || state.focus === side) &&
                !(merged && t.previewTab === 'document');
              return (
                <Fragment key={t.key}>
                  <div
                    className="chat-desk-tab"
                    data-desk-key={t.key}
                    data-current={selected}
                    data-pending={
                      switching.request?.conversationId === t.conversationId || undefined
                    }
                    draggable={!compact && state.tabs.length > 1}
                    onDragStart={(event) => startDrag(event, t)}
                    onDragEnd={endDrag}
                  >
                    <button
                      type="button"
                      title={title}
                      aria-pressed={selected}
                      onClick={() => {
                        if (t.conversationId && !t.files) {
                          switching.begin(t.conversationId, ([current, ...rest]) => [
                            activateDeskTab(current, t.key),
                            ...rest,
                          ]);
                        } else navigate((s) => activateDeskTab(s, t.key, merged));
                      }}
                      ref={(el) => {
                        if (el && selected)
                          el.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                      }}
                    >
                      {t.choosing ? (
                        <Plus size={16} />
                      ) : t.files ? (
                        <FolderOpen size={15} />
                      ) : (
                        <MessageSquare size={14} />
                      )}
                      <span>{title}</span>
                      {(t.busy || (t.unsaved && !(merged && t.previewTab))) && <i />}
                    </button>
                    {state.tabs.length > 1 &&
                      (!merged || !t.previewTab || documents.has(t.key)) && (
                        <button
                          type="button"
                          disabled={t.busy}
                          aria-label={'关闭标签 ' + title}
                          title={t.busy ? '正在处理，请稍后关闭' : '关闭标签'}
                          onClick={() => close(t)}
                        >
                          <X size={13} />
                        </button>
                      )}
                  </div>
                  {merged && <PreviewSlot owner={t.key} register={register} />}
                </Fragment>
              );
            })}
        </div>
        {!current.choosing && (
          <button
            type="button"
            title="新标签页"
            aria-label={label + '新标签页'}
            onClick={() => openNewTab(side)}
          >
            <Plus size={17} />
          </button>
        )}
        {tabHeader &&
          split &&
          current.courseId &&
          !state.tabs.some((t) => t.courseId === current.courseId && (t.files || t.choosing)) && (
            <button
              type="button"
              className="chat-desk-files"
              title="打开课程工作空间"
              aria-label={label + '打开课程工作空间'}
              onClick={() => open(side, current.courseId, null, '', true)}
            >
              <FolderOpen size={16} />
            </button>
          )}
        {(split ? side === 'right' : tabHeader && (!current.choosing || !!state.previousSplit)) && (
          <button
            type="button"
            className="chat-desk-split"
            aria-label={splitTitle}
            title={splitTitle}
            onClick={split ? () => navigate((s) => mergePanes(s, 'right')) : startSplit}
          >
            <SplitIcon size={17} aria-hidden />
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      {showTabs && (
        <div
          className="chat-desk-bar"
          data-dual={split && !compact}
          data-header={tabHeader}
          data-dragging={!!drag}
          data-tauri-drag-region={
            tabHeader && document.documentElement.classList.contains('platform-macos')
              ? 'deep'
              : undefined
          }
        >
          {group('left')}
          {split && group('right')}
        </div>
      )}
      {switching.tabs
        // Course recency changes must not move live contenteditable nodes in the DOM.
        .sort((a, b) => a.key - b.key)
        .map((t) => {
          const visible = compact ? focused === t.key : state[t.side] === t.key;
          // Keep one stable portal target per page. Only its position changes
          // when moving a tab, so editors never unmount during a drag.
          if (t.document)
            return (
              <PreviewSlot
                key={t.key}
                owner={t.key}
                register={registerBody}
                bodySide={visible ? t.side : 'hidden'}
              />
            );
          if (t.choosing)
            return visible ? (
              <ChatNewTab
                key={t.key}
                side={t.side}
                courses={courses}
                courseId={t.courseId}
                tabs={state.tabs}
                focus={() =>
                  navigate((s) => (s[t.side] !== t.key || s.focus === t.side ? s : select(s, t)))
                }
                choose={(id, files, conversationId) =>
                  open(t.side, id, conversationId, '', files, undefined, t.key)
                }
              />
            ) : null;
          const remembered = state.previousSplit;
          const preparing = switching.request?.tabs.some((tab) => tab.key === t.key);
          if (
            !visible &&
            !preparing &&
            t !== sidebarOwner &&
            !documents.has(t.key) &&
            !needsInstance(t) &&
            t.key !== remembered?.left &&
            t.key !== remembered?.right
          )
            return null;
          const pane: Pane = {
            courseId: t.courseId,
            busyChatIds,
            prepared: preparing ? switching.request?.prepared : undefined,
            reveal:
              visible && switching.reveal?.keys.includes(t.key) ? switching.reveal.kind : undefined,
            pendingConversationId:
              sidebarOwner === t ? switching.request?.conversationId : undefined,
            leaving:
              visible &&
              !!switching.request?.tabs.some(
                (target) => target.courseId !== t.courseId || target.side === t.side,
              ),
            key: t.key,
            side: t.side,
            focused: sidebarOwner === t,
            visible,
            managed: !visible || managed,
            tabHeader: tabHeader || (!visible && !compact),
            tabHost:
              tabHeader && t.files && t.courseId === state.tabs[0].courseId
                ? hosts.get(t.key)
                : undefined,
            documents: t.workspace ? (documents.get(t.key) ?? new Map()) : undefined,
            syncDocuments: syncPages,
            activate: (key = t.key) => navigate((s) => activateDeskTab(s, key)),
            dragDocument: (event, key) => {
              const page = state.tabs.find(
                (item) => item.key === key && item.document?.owner === t.key,
              );
              if (page) startDrag(event, page);
            },
            moveDocument: (key, side) => {
              const pickerKey = ++counter.current;
              navigate((s) => {
                if (!s.tabs.some((item) => item.key === key && item.document?.owner === t.key))
                  return s;
                const target = s.right === null ? splitPanes(s, pickerKey) : s;
                return move(target, key, side);
              });
            },
            endDrag,
            // Keep a lone chat in its own header so inline previews and learning tools still work.
            singleTabs:
              visible && !compact && !showTabs ? (
                <div className="chat-desk-bar chat-desk-inline">{group('left')}</div>
              ) : null,
            split,
            canRestoreSplit: !!state.previousSplit,
            startFiles: t.workspace,
            recentWord: t.key === recentWord,
            history: t.history,
            request: t.request,
            quote: t.quote,
            quoteHandout: (quote, origin = t.key) => {
              const key = ++counter.current;
              navigate((s) => quoteFromHandout(s, origin, key, quote));
            },
            clearQuote: (quote) =>
              setDesk((all) =>
                updateTab(all, t.key, (item) =>
                  item.quote === quote ? { ...item, quote: undefined } : item,
                ),
              ),
            problemChat: t.problemChat,
            askProblem: (input, origin = t.key) => {
              const request = { ...input, id: ++counter.current };
              navigate((s) => askFromPractice(s, origin, request));
            },
            clearProblemChat: (id) =>
              setDesk((all) =>
                updateTab(all, t.key, (item) =>
                  item.problemChat?.id === id ? { ...item, problemChat: undefined } : item,
                ),
              ),
            consume,
            openCourse,
            openBeside,
            startSplit,
            hasChat: !t.workspace && (t.files || !!t.conversationId || t.unsaved || t.busy),
            report,
            focus: () => {
              if (visible && state.focus !== t.side)
                navigate((s) =>
                  s[t.side] !== t.key || s.focus === t.side ? s : { ...s, focus: t.side },
                );
            },
            openTool: openCourse,
            changeScope: (id, draft) => changeScope(t, id, draft),
            open: (id, conversationId, draft) => open('navigation', id, conversationId, draft),
          };
          return (
            <Panel
              key={t.key}
              pane={compact && !managed && visible ? null : pane}
              item={t}
              allowed={allowed(t.courseId)}
              shared={workspace}
              readCourse={readCourse}
              render={render}
              refresh={refresh}
            >
              {t.key === 0 ? children : null}
            </Panel>
          );
        })}
      {split && !compact && (
        <WorkspaceDivider
          key={state.tabs[0].courseId}
          courseId={state.tabs[0].courseId}
          ratios={ratios}
        />
      )}
    </>
  );
}
