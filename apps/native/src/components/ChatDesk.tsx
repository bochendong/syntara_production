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
  type ReactNode,
} from 'react';
import { Columns2, MessageSquare, Plus, X, FolderOpen } from 'lucide-react';
import { getLocalRepository } from '../data/repository';
import type { LocalCourseSummary, LocalCourseWorkspace } from '../domain/models';
import type { CourseLearningPage } from '../lib/native-launch';
import { useCompactLayout } from '../lib/use-phone-layout';
import { ChatNewTab } from './ChatNewTab';
import { ChatSidebarToggle } from './ChatWorkspaceShell';
import { WorkspaceDivider } from './WorkspaceDivider';
import './chat-desk.css';

import {
  type ChatTab,
  type Layout,
  type Side,
  type Status,
  type WorkspaceRequest,
  tab,
  select,
  activateDeskTab,
  move,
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

type Pane = {
  courseId: string | null;
  managed: boolean;
  tabHeader: boolean;
  tabHost?: HTMLDivElement;
  activate: () => void;
  singleTabs: ReactNode;
  split: boolean;
  focused: boolean;
  visible: boolean;
  side: Side;
  startFiles: boolean;
  recentWord: boolean;
  history?: Status['history'];
  request?: WorkspaceRequest;
  consume: (key: number, request: WorkspaceRequest) => void;
  openBeside: (origin: number, courseId: string, request?: WorkspaceRequest) => void;
  openCourse: (id: string) => void;
  startSplit: () => void;
  hasChat: boolean;
  openFiles: () => void;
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
export function useChatTabStatus({
  conversationId,
  title,
  busy,
  unsaved,
  files,
  keep,
  history,
  wordCount,
  previewTab,
}: Status) {
  const pane = useChatPane();
  const key = pane?.key,
    report = pane?.report;
  useLayoutEffect(() => {
    if (key !== undefined)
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
export function ChatSplitButton() {
  const pane = useChatPane();
  if (!pane || pane.split) return null;
  return (
    <button
      className={pane.courseId ? 'phone-glass-button cp-trigger' : 'phone-glass-button'}
      type="button"
      aria-label="双栏聊天"
      title="双栏聊天"
      onClick={pane.startSplit}
    >
      <Columns2 size={19} strokeWidth={1.8} />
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
  const [initial] = useState(() => ({ ...item, request: undefined }));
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
}: {
  owner: number;
  register: (key: number, el: HTMLDivElement | null) => void;
}) {
  const attach = useCallback((el: HTMLDivElement | null) => register(owner, el), [owner, register]);
  return <div className="chat-desk-slot" ref={attach} />;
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
  const [readCourse] = useState(createReader);
  const [desk, setDesk] = useState<Desk>(() => [single(tab(0, 'left', courseId))]);
  const state = desk[0];
  const [hosts, setHosts] = useState(() => new Map<number, HTMLDivElement>());
  const register = useCallback((key: number, el: HTMLDivElement | null) => {
    setHosts((previous) => {
      const next = new Map(previous);
      if (el) next.set(key, el);
      else next.delete(key);
      return next;
    });
  }, []);
  const recentWord = compact ? undefined : recentWordPane(desk);
  const navigate = useCallback((update: (s: Layout) => Layout) => {
    setDesk((all) => {
      const next = update(all[0]);
      return next === all[0] ? all : [next, ...all.slice(1)];
    });
  }, []);
  const counter = useRef(0);
  const drag = useRef<number | null>(null);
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
  const sidebarOwner =
    state.tabs.find((t) => t.key === focused && !t.choosing) ??
    state.tabs.find((t) => !t.choosing && t.key === state[t.side]) ??
    state.tabs.find((t) => !t.choosing);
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
      // A new right pane inherits the left course. Existing panes keep their own scope.
      const current = s.tabs.find((t) => t.key === (s[side] ?? s.left))!;
      const next = { ...tab(key, side, current.courseId), choosing: true, title: '新标签页' };
      return select({ ...s, tabs: [...s.tabs, next] }, next);
    });
  }
  function startSplit() {
    if (!split) openNewTab('right');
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
      const next = tab(key, side, id, conversationId, files, draft);
      const tabs = placeholder
        ? s.tabs.map((t) => (t === placeholder ? next : t))
        : [...s.tabs, next];
      return [select({ ...s, tabs }, next), ...all.slice(1)];
    });
  }
  function openCourse(id: string, page?: CourseLearningPage) {
    if (!allowed(id)) return;
    const folder = page && courseToolFolders[page];
    if (page && (compact || !folder)) return open('navigation', id, null, '', false, page);
    const chatKey = ++counter.current;
    const filesKey = ++counter.current;
    setDesk((all) => enterCourse(all, id, chatKey, filesKey, { folder, split: !compact }));
  }
  function changeScope(item: ChatTab, id: string | null, draft: string) {
    if (!allowed(id) || id === item.courseId || item.workspace) return;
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
    if (item.unsaved && !window.confirm('此标签中还有未保存的内容，确定关闭并放弃修改吗？')) return;
    navigate((s) => remove(s, item.key));
  }
  function group(side: Side) {
    const current = state.tabs.find((t) => t.key === state[side])!;
    const label = side === 'left' ? '左栏' : '右栏';
    return (
      <div
        className="chat-desk-group"
        data-focused={state.focus === side}
        aria-label={label + '标签'}
        role="group"
        onDragOver={(e) => {
          if (drag.current !== null) e.preventDefault();
        }}
        onDrop={(e) => {
          const key = drag.current;
          if (key === null) return;
          e.preventDefault();
          drag.current = null;
          navigate((s) => move(s, key, side));
        }}
      >
        {tabHeader && side === 'left' && <ChatSidebarToggle />}
        <div className="chat-desk-tabs">
          {state.tabs
            .filter((t) => t.side === side)
            .map((t) => {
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
                    data-current={selected}
                    draggable={split}
                    onDragStart={(e) => {
                      drag.current = t.key;
                      e.dataTransfer.setData('application/x-syntara-chat-tab', String(t.key));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      drag.current = null;
                    }}
                  >
                    <button
                      type="button"
                      title={title}
                      aria-pressed={selected}
                      onClick={() => navigate((s) => activateDeskTab(s, t.key, merged))}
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
                    {state.tabs.length > 1 && !(merged && t.previewTab) && (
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
        {tabHeader && !split && !current.choosing && (
          <button
            type="button"
            className="chat-desk-split"
            aria-label="双栏聊天"
            title="双栏聊天"
            onClick={startSplit}
          >
            <Columns2 size={17} />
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
      {desk
        .flatMap((layout) => layout.tabs)
        // Course recency changes must not move live contenteditable nodes in the DOM.
        .sort((a, b) => a.key - b.key)
        .map((t) => {
          const visible = compact ? focused === t.key : state[t.side] === t.key;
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
          if (!visible && t !== sidebarOwner && !needsInstance(t)) return null;
          const pane: Pane = {
            courseId: t.courseId,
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
            activate: () => navigate((s) => activateDeskTab(s, t.key)),
            // Keep a lone chat in its own header so inline previews and learning tools still work.
            singleTabs:
              visible && !compact && !showTabs ? (
                <div className="chat-desk-bar chat-desk-inline">{group('left')}</div>
              ) : null,
            split,
            startFiles: t.workspace,
            recentWord: t.key === recentWord,
            history: t.history,
            request: t.request,
            consume,
            openCourse,
            openBeside,
            startSplit,
            hasChat: !t.workspace && (t.files || !!t.conversationId || t.unsaved || t.busy),
            report,
            focus: () => {
              if (visible)
                navigate((s) =>
                  s[t.side] !== t.key || s.focus === t.side ? s : { ...s, focus: t.side },
                );
            },
            openTool: openCourse,
            changeScope: (id, draft) => changeScope(t, id, draft),
            openFiles: () => open(t.side, t.courseId, null, '', true),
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
      {split && !compact && <WorkspaceDivider />}
    </>
  );
}
