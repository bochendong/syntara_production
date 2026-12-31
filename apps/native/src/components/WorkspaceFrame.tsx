import { ChatSplitButton, useChatPane } from './ChatDesk';
import { ChatSidebarToggle } from './ChatWorkspaceShell';
import { useWordSplit, useSplitLayout } from './useWordSplit';
import { Columns2, ArrowRightLeft, Link2 } from 'lucide-react';
import './word-split.css';
import { createPortal } from 'react-dom';
import { WorkspaceDocumentHost, WorkspaceHeaderHost } from './WorkspaceHeaderSlot';
import {
  PracticeTab,
  StudyPanel,
  StudyToggle,
  type StudyOptions,
} from './chat-rich/StudyWorkspace';
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import type { Citation } from '../lib/chat-citation';
import type { DocumentRequest } from '../lib/chat-desk-layout';
import {
  BookOpen,
  Plus,
  ChevronRight,
  NotebookPen,
  FileQuestion,
  FolderOpen,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import type { WorkspaceAgentAccess } from '../ai/types';
import { FileVisual, attachmentName, type ChatAttachment } from './FileVisual';
import type { LocalNotebook, LocalProblem } from '../domain/models';
import type { ProblemBankLaunch } from './ProblemBankPage';
import { findPracticeTab, practiceTabLabel } from '../data/problem-practice-scope';
import { problemChatTitle, type ProblemChatCard } from '../lib/problem-chat';
import {
  bankLocation,
  moveFolder,
  visitFolder,
  type FolderHistory,
  type WorkspaceFolder,
  type CourseFolder,
  type HandoutFolder,
  type LocalFolderId,
  type WorkspaceFileKind,
} from '../lib/course-files';
export type Source = {
  id: string;
  name: string;
  temporaryId?: string;
  teacherHandout?: boolean;
} & (
  | {
      kind: Extract<WorkspaceFileKind, 'doc' | 'ink' | 'slides'>;
      file?: File;
      initialFolder?: CourseFolder;
      newHandout?: HandoutFolder;
    }
  | { kind: 'image'; src: string; thumbnail: string }
  | { kind: 'memory'; memoryId: string }
  | { kind: 'note'; markdown?: boolean; handout?: boolean }
  | {
      kind: 'problem';
      problemId: string;
      series: string;
      title: string;
      launch?: ProblemBankLaunch;
    }
  | { kind: 'pdf' | 'text'; file: File }
);

async function wordExample(): Promise<Source> {
  const response = await fetch(new URL('../assets/word-example.docx?no-inline', import.meta.url));
  if (!response.ok) throw new Error('示例文档加载失败');
  const name = '二分查找 · 课堂笔记.docx';
  return {
    kind: 'doc',
    id: crypto.randomUUID(),
    name,
    file: new File([await response.blob()], name, {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
  };
}

export function useCoursePreview(
  initiallyShown = false,
  canReadTeacherHandouts = false,
  scope?: string,
) {
  const pane = useChatPane();
  const destination =
    pane?.startFiles || (pane?.request && 'browse' in pane.request) ? pane.request : undefined;
  const consume = pane?.consume;
  const origin = pane?.key;
  const courseId = pane?.courseId;
  const beside = pane && !pane.startFiles ? pane.openBeside : undefined;
  const [dirty, setDirty] = useState<Set<string>>(() => new Set());
  const markDirty = useCallback((id: string, value: boolean) => {
    setDirty((previous) => {
      if (previous.has(id) === value) return previous;
      const next = new Set(previous);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  useEffect(() => {
    if (!dirty.size) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const [allTabs, setTabs] = useState<Source[]>([]);
  const updatePractice = useCallback((id: string, problem: LocalProblem) => {
    setTabs((items) =>
      items.map((item) =>
        item.id === id && item.kind === 'problem' && item.launch
          ? { ...item, ...practiceTabLabel(problem, item.launch) }
          : item,
      ),
    );
  }, []);
  const [activeId, setActive] = useState<string | null>(null);
  const tabs = useMemo(
    () => (canReadTeacherHandouts ? allTabs : allTabs.filter((tab) => !tab.teacherHandout)),
    [allTabs, canReadTeacherHandouts],
  );
  const pages = pane?.documents;
  const selected = pages && [...pages].find(([, page]) => page.focused);
  const active = pages
    ? (selected?.[0] ?? null)
    : tabs.some((tab) => tab.id === activeId)
      ? activeId
      : null;
  const [shown, setShown] = useState(initiallyShown);
  const [expanded, setExpanded] = useState(false);
  const [practice, setPractice] = useState(false);
  const [request, requestTab] = useState<DocumentRequest | null>(null);
  const sync = pane?.startFiles ? pane.syncDocuments : undefined;
  const appliedRequest = useRef<DocumentRequest | null>(null);
  useLayoutEffect(() => {
    if (!sync || origin === undefined) return;
    const open = request && appliedRequest.current !== request ? request : undefined;
    appliedRequest.current = request;
    sync(
      origin,
      tabs.map((tab) => tab.id),
      open,
    );
  }, [sync, origin, tabs, request]);
  const show = useCallback(
    (source: Source, citation?: Citation) => {
      if (beside && courseId && origin !== undefined) {
        beside(origin, courseId, { source, citation });
        return;
      }
      requestTab({ id: source.id, citation });
      setPractice(false);
      setTabs((items) =>
        items.some((item) => item.id === source.id) ? items : [...items, source],
      );
      setActive(source.id);
      setShown(true);
    },
    [beside, courseId, origin, setPractice, setShown],
  );
  // Local preview links can open only the bundled lesson, never an arbitrary file URL.
  useEffect(() => {
    if (
      !import.meta.env.DEV ||
      (origin !== undefined && origin !== 0) ||
      new URLSearchParams(location.search).get('example') !== 'word'
    )
      return;
    let active = true;
    void wordExample().then(
      (sample) => {
        if (active) show(sample);
      },
      () => {
        if (active) setShown(true);
      },
    );
    return () => {
      active = false;
    };
  }, [show, origin]);
  const openNote = useCallback(
    ({ id, name, kind }: LocalNotebook, citation?: Citation, handout = false) =>
      show({ id, name, kind: 'note', markdown: kind === 'markdown', handout }, citation),
    [show],
  );
  const openQuestion = useCallback(
    ({ id, title }: ProblemChatCard) =>
      show({
        kind: 'problem',
        id: 'problem:' + id,
        problemId: id,
        title,
        ...problemChatTitle(title),
      }),
    [show],
  );
  const current = tabs.find((tab) => tab.id === active);
  const openAttachment = useCallback(
    (attachment: ChatAttachment, teacherHandout = false) => {
      if (!('kind' in attachment)) {
        show({
          id: attachment.id,
          name: attachmentName(attachment),
          kind: 'image',
          teacherHandout,
          thumbnail: attachment.thumbnailDataUrl,
          src: 'data:image/jpeg;base64,' + attachment.dataBase64,
        });
        return;
      }
      const { name, kind, id, mimeType, dataBase64 } = attachment;

      const bytes = Uint8Array.from(atob(dataBase64), (ch) => ch.charCodeAt(0));
      show({ id, name, kind, file: new File([bytes], name, { type: mimeType }) });
    },
    [show],
  );
  function close(id: string) {
    if (dirty.has(id) && !window.confirm('文档还有未保存的修改。确定放弃并关闭吗？')) return;
    markDirty(id, false);
    const index = tabs.findIndex((tab) => tab.id === id);
    setTabs(allTabs.filter((tab) => tab.id !== id));
    if (!pages && id === active)
      setActive(split.nextOnClose(id) ?? tabs[index + 1]?.id ?? tabs[index - 1]?.id ?? null);
  }
  const [history, setHistory] = useState<FolderHistory>(
    () => pane?.history ?? { entries: [null], index: 0 },
  );
  const [fileBusy, setFileBusy] = useState(false);
  const viewKey = scope && 'syntara.workspace-view.v1:' + scope;
  const [fileView, changeFileView] = useState<'grid' | 'list'>(() => {
    try {
      return viewKey && localStorage.getItem(viewKey) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  function setFileView(view: 'grid' | 'list') {
    changeFileView(view);
    try {
      if (viewKey) localStorage.setItem(viewKey, view);
    } catch {
      // The current workspace still works without device storage.
    }
  }
  const [query, setQuery] = useState('');
  function navigate(next: WorkspaceFolder | null) {
    setHistory((current) => visitFolder(current, next));
    setQuery('');
  }
  function move(step: -1 | 1) {
    if (!query || step === 1) setHistory((current) => moveFolder(current, step));
    setQuery('');
  }
  const browse = useCallback(() => {
    setPractice(false);
    setActive(null);
    setShown(true);
  }, [setPractice, setShown]);
  function hide() {
    if (pane?.startFiles && pane.tabHeader) {
      browse();
      pane.activate();
      return;
    }
    setShown(false);
    setExpanded(false);
  }
  // Apply a navigation request before painting the previous folder or document.
  const [applied, setApplied] = useState<typeof destination>(undefined);
  if (destination !== applied) {
    setApplied(destination);
    if (destination && 'source' in destination) {
      const source = destination.source;
      show(
        source.kind === 'problem' && source.launch
          ? (findPracticeTab(tabs, source.problemId, source.launch) ?? source)
          : source,
        destination.citation,
      );
    } else if (destination) {
      if ('folder' in destination) navigate(destination.folder);
      browse();
    }
  }
  useLayoutEffect(() => {
    if (destination && origin !== undefined) consume?.(origin, destination);
  }, [consume, origin, destination]);
  const resetFolders = useCallback(() => {
    setHistory({ entries: [null], index: 0 });
    setQuery('');
  }, [setHistory, setQuery]);
  const openWorkspace = useCallback(() => {
    resetFolders();
    browse();
  }, [browse, resetFolders]);
  const split = useWordSplit(tabs, active, expanded, setExpanded, resetFolders, setActive, request);
  const folder = history.entries[history.index];
  return {
    folder,
    history,
    fileBusy,
    setFileBusy,
    recentWord: pane?.recentWord,
    citationRequest: request?.citation ? request : undefined,
    practice,
    // Switching back to a practice tab keeps the current split or expanded view.
    showPractice: () => {
      setPractice(true);
      setActive(null);
      setShown(true);
    },
    ...bankLocation(folder),
    back: history.index > 0 || query ? () => move(-1) : undefined,
    forward: history.index < history.entries.length - 1 && !query ? () => move(1) : undefined,
    fileView,
    setFileView,
    query,
    setQuery,
    navigate,
    forgetFolder: (id: LocalFolderId) =>
      setHistory((current) => ({
        entries: current.entries.filter((entry) => entry !== id),
        index: current.entries.slice(0, current.index).filter((entry) => entry !== id).length,
      })),
    openWorkspace,
    tabs,
    dirty,
    markDirty,
    split,
    openSavedCopy: (id: string, copy: Source, target: WorkspaceFolder) => {
      split.replace(id, copy.id);
      markDirty(id, false);
      setTabs((items) => items.map((item) => (item.id === id ? copy : item)));
      if (pages) requestTab({ id: copy.id, replaces: id });
      setActive((previous) => (previous === id ? copy.id : previous));
      navigate(target);
    },
    finishHandout: (id: string, target: HandoutFolder) => {
      setTabs((items) =>
        items.map((item) =>
          item.kind === 'doc' && item.id === id
            ? { ...item, newHandout: undefined, teacherHandout: target === '老师讲义' }
            : item,
        ),
      );
      navigate(target);
    },
    rename: (id: string, name: string) =>
      setTabs((items) => items.map((item) => (item.id === id ? { ...item, name } : item))),
    active,
    show,
    shown,
    expanded,
    setExpanded,
    openNote,
    openQuestion,
    updatePractice,
    activeQuestionId: shown && current?.kind === 'problem' ? current.problemId : null,
    openAttachment,
    hide,
    close,
    browse: pages
      ? () => {
          browse();
          pane.activate();
        }
      : browse,
    reopen: () => setShown(true),
  };
}

export type Preview = ReturnType<typeof useCoursePreview>;

export function WorkspaceFrame({
  preview,
  compact,
  agentAccess,
  children,
  study,
}: {
  study?: StudyOptions;
  preview: Preview;
  compact: boolean;
  agentAccess: WorkspaceAgentAccess;
  children: ReactNode;
}) {
  const { tabs, active, show, close, browse, expanded, setExpanded, hide } = preview;
  const current = tabs.find((tab) => tab.id === active);
  const { split } = preview;
  const pair = split.visible;
  const grid = useSplitLayout(!!pair, !!pair?.right && split.linked, active);
  const dragging = useRef<string | null>(null);
  const [drop, setDrop] = useState<'left' | 'right' | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  const pane = useChatPane();
  const merged = pane?.tabHeader;
  useLayoutEffect(() => {
    if (!preview.shown) return;
    const selected = tabBar.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if ((selected && pair) || pane?.tabHeader) return;
    if (selected) selected.focus({ preventScroll: true });
    else if (!compact && !preview.practice)
      tabBar.current?.parentElement?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
  }, [
    active,
    preview.shown,
    compact,
    preview.folder,
    preview.practice,
    pair,
    pane?.tabHeader,
    pane?.tabHost,
  ]);
  const expandLabel = expanded ? '恢复分屏' : '展开工作空间';
  const [headerHost, setHeaderHost] = useState<HTMLDivElement | null>(null);
  const [documentHost, setDocumentHost] = useState<HTMLDivElement | null>(null);
  const documentActions = <div className="cp-reader-slot" ref={setDocumentHost} />;
  const dock = expanded && !study?.visible && current?.kind === 'doc';
  function renderTab(tab: Source) {
    const page = pane?.documents?.get(tab.id);
    const selected = page ? page.visible : tab.id === active && (!merged || preview.shown);
    const wordDrag = !page && preview.shown && tab.kind === 'doc' && current?.kind === 'doc';
    function selectDocument() {
      if (page) return pane?.activate(page.key);
      if (merged) pane.activate();
      if (pair && tab.kind === 'doc') split.activateTab(tab.id);
      else show(tab);
    }
    function finishDrag() {
      dragging.current = null;
      setDrop(null);
    }
    return (
      <div
        key={tab.id}
        className={merged || page ? 'chat-desk-tab' : 'cp-tab'}
        data-desk-key={page?.key}
        data-current={merged || page ? selected : undefined}
        draggable={!compact && !!(page || wordDrag)}
        onDragStart={(e) => {
          if (page) return pane?.dragDocument(e, page.key);
          if (wordDrag) {
            dragging.current = tab.id;
            e.dataTransfer.setData('application/x-syntara-tab', tab.id);
            e.dataTransfer.effectAllowed = 'move';
          }
        }}
        onDragEnd={() => {
          finishDrag();
          pane?.endDrag();
        }}
        onContextMenu={(e) => {
          if (
            preview.shown &&
            !compact &&
            current?.kind === 'doc' &&
            tab.kind === 'doc' &&
            tab.id !== active
          ) {
            e.preventDefault();
            setMenu(tab.id);
          }
        }}
        data-visible={(pair && (pair.left === tab.id || pair.right === tab.id)) || undefined}
        data-selected={selected}
      >
        <button
          type="button"
          title={tab.kind === 'problem' ? tab.title : tab.name}
          aria-pressed={selected}
          onClick={selectDocument}
          ref={(el) => {
            if (el && page?.visible)
              el.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }}
        >
          {tab.kind === 'problem' ? (
            <FileQuestion size={15} />
          ) : tab.kind === 'note' ? (
            tab.markdown ? (
              <FileVisual kind="markdown" name={tab.name} />
            ) : (
              <BookOpen size={15} />
            )
          ) : tab.kind === 'ink' ? (
            <NotebookPen className="cp-ink-icon" size={15} />
          ) : (
            <FileVisual
              name={tab.name}
              kind={tab.kind}
              thumbnail={tab.kind === 'image' ? tab.thumbnail : undefined}
            />
          )}
          <span>{tab.name}</span>
          {preview.dirty.has(tab.id) && <i className="cp-unsaved" aria-label="未保存" />}
        </button>
        <button
          type="button"
          disabled={merged && preview.fileBusy}
          aria-label={'关闭 ' + tab.name}
          onClick={() => close(tab.id)}
        >
          <X size={14} />
        </button>
      </div>
    );
  }
  function add(side: 'left' | 'right') {
    if (split.picker === side && (preview.folder || !pair?.right))
      return (
        <button
          type="button"
          className="ws-workspace-label"
          title="返回工作空间根目录"
          aria-label="返回工作空间根目录"
          onClick={() => preview.navigate(null)}
        >
          <FolderOpen size={16} />
          工作空间
        </button>
      );
    const label = side === 'left' ? '在左侧打开文档' : '在右侧打开文档';
    return (
      <button
        type="button"
        className="ws-add"
        title={label}
        aria-label={label}
        aria-pressed={split.picker === side}
        onClick={() => {
          if (split.picker === side) split.pick();
          else split.pick(side);
        }}
      >
        <Plus />
      </button>
    );
  }
  const controls = pane?.managed ? (
    <>
      {!pane.tabHeader && !active && (
        <>
          <button type="button" className="cd-new" onClick={() => pane.open(pane.courseId)}>
            <Plus size={15} />
            新聊天
          </button>
          <button type="button" className="cd-history" onClick={() => preview.navigate('聊天')}>
            聊天记录
          </button>
        </>
      )}
      {!pane.tabHeader && <ChatSplitButton />}
      {((!pane.tabHeader && !pane.split) || pane.hasChat) && (
        <button
          type="button"
          className="cp-return-chat"
          title="返回聊天"
          aria-label="返回聊天"
          onClick={hide}
        >
          <ChevronRight size={16} />
        </button>
      )}
    </>
  ) : (
    <>
      {!compact && current?.kind === 'doc' && (
        <button
          type="button"
          title={pair ? '退出并排显示' : '并排显示'}
          aria-label={pair ? '退出并排显示' : '并排显示'}
          aria-pressed={!!pair}
          className="ws-split-toggle"
          onClick={() => (pair ? split.exit() : split.open())}
        >
          <Columns2 />
        </button>
      )}
      {!compact && (
        <button
          type="button"
          title={expandLabel}
          aria-label={expandLabel}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            if (pair) split.exit();
            setExpanded(!expanded);
          }}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
      )}
      <button type="button" className="cp-hide" title="收起" aria-label="收起" onClick={hide}>
        <span>收起</span>
        <ChevronRight size={14} aria-hidden />
      </button>
    </>
  );
  const pairActions = pair?.right && (
    <>
      <button type="button" aria-label="交换左右文档" title="交换左右文档" onClick={split.swap}>
        <ArrowRightLeft size={16} />
      </button>
      <button
        type="button"
        className="ws-sync"
        aria-pressed={split.linked}
        title="同步滚动"
        aria-label="同步滚动"
        onClick={() => split.link(!split.linked)}
      >
        <Link2 size={16} />
        <span>同步滚动</span>
        <i />
      </button>
    </>
  );
  const menuHost = menu && active && pane?.documents?.get(active)?.body?.parentElement;
  const openMenu = menu && (
    <button
      type="button"
      autoFocus
      className="ws-open-right"
      onBlur={() => setMenu(null)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setMenu(null);
        }
      }}
      onClick={() => {
        const page = pane?.documents?.get(menu);
        if (page) pane?.moveDocument(page.key, 'right');
        else split.open(menu);
        setMenu(null);
      }}
    >
      在右侧打开
    </button>
  );
  return (
    <aside
      className="course-preview"
      data-expanded={expanded || undefined}
      data-dual={pair ? 'true' : undefined}
      style={
        {
          '--word-left': split.ratio + '%',
          '--word-tab-start': split.ratio + 'cqw',
        } as React.CSSProperties
      }
      aria-label="资料预览"
      hidden={!preview.shown && !(preview.recentWord && current?.kind === 'doc')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          if (
            event.target instanceof Element &&
            event.target.closest('dialog, [role="menu"], .wc-tools')
          )
            return;
          event.stopPropagation();
          if (split.picker) split.pick();
          else if (study?.visible) browse();
          else if (!active && preview.back) preview.back();
          else if (expanded) setExpanded(false);
          else hide();
        }
      }}
    >
      {merged && preview.shown && (menuHost ? createPortal(openMenu, menuHost) : openMenu)}
      {pane?.documents &&
        tabs.map((tab) => {
          const header = pane.documents?.get(tab.id)?.header;
          return (
            header &&
            createPortal(
              <div className="chat-desk-documents">{renderTab(tab)}</div>,
              header,
              tab.id,
            )
          );
        })}
      {merged ? (
        pane.tabHost &&
        createPortal(
          <div className="chat-desk-documents" ref={tabBar}>
            {study && preview.shown && <PracticeTab study={study} browse={browse} />}
            {!pane.documents && tabs.map(renderTab)}
            {preview.shown && (
              <>
                {pairActions}
                {pair && (
                  <button
                    type="button"
                    title="退出并排显示"
                    aria-label="退出并排显示"
                    onClick={split.exit}
                  >
                    <Columns2 size={16} />
                  </button>
                )}
                {study && <StudyToggle study={study} browse={browse} />}
                {documentActions}
                {controls}
              </>
            )}
          </div>,
          pane.tabHost,
        )
      ) : (
        <div className="cp-tabs" ref={tabBar}>
          {!pane?.tabHeader && (pane?.managed || expanded || compact) && <ChatSidebarToggle />}
          <button
            type="button"
            className="cp-workspace"
            title={active || study?.visible ? '返回工作空间' : '返回课程根目录'}
            aria-label="打开工作空间"
            aria-current={!active && !study?.visible ? 'page' : undefined}
            onClick={active || study?.visible ? browse : () => preview.navigate(null)}
          >
            <FolderOpen size={16} />
            工作空间
          </button>
          <div className="ws-tab-group">
            <div className="cp-strip">
              {study && <PracticeTab study={study} browse={browse} />}
              {tabs.filter((t) => split.side(t.id) === 'left').map(renderTab)}
            </div>
            {pair?.right && add('left')}
          </div>
          {pair && (
            <div className="ws-tab-group ws-right-tabs">
              <div className="cp-strip">
                {tabs.filter((t) => split.side(t.id) === 'right').map(renderTab)}
              </div>
              {add('right')}
            </div>
          )}
          {pairActions}
          {openMenu}
          <div className="cp-spacer" />
          {study && <StudyToggle study={study} browse={browse} />}
          {documentActions}
          {headerHost && dock ? createPortal(controls, headerHost) : controls}
        </div>
      )}
      {study && (
        <div className="study-view" hidden={!study.visible}>
          <StudyPanel
            key={JSON.stringify([study.scope, study.session.scope])}
            study={study}
            readOnly={agentAccess === 'read'}
            back={() => {
              if (compact) hide();
              else setExpanded(false);
            }}
            openFile={(id, name, file, folder, kind) => {
              preview.navigate(folder);
              show({ kind, id, name, file, initialFolder: folder });
            }}
          />
        </div>
      )}
      <div
        hidden={study?.visible}
        className="study-view"
        ref={grid}
        data-drop={drop}
        onDragOver={(e) => {
          if (!dragging.current || current?.kind !== 'doc') return;
          e.preventDefault();
          const rect = grid.current!.getBoundingClientRect();
          setDrop(e.clientX < rect.left + rect.width / 2 ? 'left' : 'right');
        }}
        onDrop={(e) => {
          if (!dragging.current || !drop) return;
          e.preventDefault();
          split.open(dragging.current, drop);
          setDrop(null);
          dragging.current = null;
        }}
      >
        {pair && (
          <div
            className="ws-divider"
            role="separator"
            aria-label="调整文档宽度"
            aria-orientation="vertical"
            aria-valuemin={25}
            aria-valuemax={75}
            aria-valuenow={Math.round(split.ratio)}
            tabIndex={0}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                const box = grid.current!.getBoundingClientRect();
                split.resize((100 * (e.clientX - box.left)) / box.width);
              }
            }}
            onDoubleClick={() => split.resize(50)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                split.resize(split.ratio + (e.key === 'ArrowLeft' ? -2 : 2));
              } else if (e.key === 'Home') split.resize(50);
            }}
          />
        )}
        <WorkspaceHeaderHost.Provider value={dock ? setHeaderHost : null}>
          <WorkspaceDocumentHost.Provider
            value={(id) => pane?.documents?.get(id)?.header ?? documentHost}
          >
            {children}
          </WorkspaceDocumentHost.Provider>
        </WorkspaceHeaderHost.Provider>
      </div>
    </aside>
  );
}
