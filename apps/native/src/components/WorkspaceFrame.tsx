import {
  PracticeTab,
  StudyPanel,
  StudyToggle,
  type StudyOptions,
} from './chat-rich/StudyWorkspace';
import { useState, useRef, useEffect, useLayoutEffect, useCallback, type ReactNode } from 'react';
import {
  BookOpen,
  ChevronRight,
  ChevronDown,
  NotebookPen,
  FileQuestion,
  FolderOpen,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import type { WorkspaceAgentAccess } from '../ai/types';
import { FileVisual, attachmentName, type ChatAttachment } from './FileVisual';
import type { LocalNotebook } from '../domain/models';
import { problemChatTitle, type ProblemChatCard } from '../lib/problem-chat';
import {
  bankFolders,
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
  | { kind: 'note'; markdown?: boolean }
  | { kind: 'problem'; problemId: string; series: string; title: string }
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
  const [activeId, setActive] = useState<string | null>(null);
  const tabs = canReadTeacherHandouts ? allTabs : allTabs.filter((tab) => !tab.teacherHandout);
  const active = tabs.some((tab) => tab.id === activeId) ? activeId : null;
  const [shown, setShown] = useState(initiallyShown);
  const [expanded, setExpanded] = useState(false);
  const [practice, setPractice] = useState(false);
  const show = useCallback((source: Source) => {
    setPractice(false);
    setTabs((items) => (items.some((item) => item.id === source.id) ? items : [...items, source]));
    setActive(source.id);
    setShown(true);
  }, []);
  // Local preview links can open only the bundled lesson, never an arbitrary file URL.
  useEffect(() => {
    if (!import.meta.env.DEV || new URLSearchParams(location.search).get('example') !== 'word')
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
  }, [show]);
  const openNote = useCallback(
    ({ id, name, kind }: LocalNotebook) =>
      show({ id, name, kind: 'note', markdown: kind === 'markdown' }),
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
  function hide() {
    setShown(false);
    setExpanded(false);
  }
  function close(id: string) {
    if (dirty.has(id) && !window.confirm('文档还有未保存的修改。确定放弃并关闭吗？')) return;
    markDirty(id, false);
    const index = tabs.findIndex((tab) => tab.id === id);
    setTabs(allTabs.filter((tab) => tab.id !== id));
    if (id === active) setActive(tabs[index + 1]?.id ?? tabs[index - 1]?.id ?? null);
  }
  const [history, setHistory] = useState<FolderHistory>({ entries: [null], index: 0 });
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
  }, []);
  const openWorkspace = useCallback(() => {
    setHistory({ entries: [null], index: 0 });
    setQuery('');
    browse();
  }, [browse]);
  const folder = history.entries[history.index];
  return {
    folder,
    practice,
    // Switching back to a practice tab keeps the current split or expanded view.
    showPractice: () => {
      setPractice(true);
      setActive(null);
      setShown(true);
    },
    bankPage: bankFolders.find((page) => page === folder),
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
    finishHandout: (id: string, target: HandoutFolder) => {
      setTabs((items) =>
        items.map((item) =>
          item.kind === 'doc' && item.id === id ? { ...item, newHandout: undefined } : item,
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
    activeQuestionId: shown && current?.kind === 'problem' ? current.problemId : null,
    openAttachment,
    hide,
    close,
    browse,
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
  const tabBar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!preview.shown) return;
    const selected = tabBar.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (selected) selected.focus({ preventScroll: true });
    else if (!compact && !preview.practice)
      tabBar.current?.parentElement?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
  }, [active, preview.shown, compact, preview.folder, preview.practice]);
  const expandLabel = expanded ? '恢复分屏' : '全屏预览';
  return (
    <aside
      className="course-preview"
      data-expanded={expanded || undefined}
      aria-label="资料预览"
      hidden={!preview.shown}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          if (event.target instanceof Element && event.target.closest('dialog, [role="menu"]'))
            return;
          event.stopPropagation();
          if (study?.visible) browse();
          else if (!active && preview.back) preview.back();
          else if (expanded) setExpanded(false);
          else hide();
        }
      }}
    >
      <div className="cp-tabs" ref={tabBar}>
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
        <div className="cp-strip">
          {study && <PracticeTab study={study} browse={browse} />}
          {tabs.map((tab) => {
            return (
              <div key={tab.id} className="cp-tab" data-selected={tab.id === active}>
                <button
                  type="button"
                  title={tab.kind === 'problem' ? tab.title : tab.name}
                  aria-pressed={tab.id === active}
                  onClick={() => show(tab)}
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
                <button type="button" aria-label={'关闭 ' + tab.name} onClick={() => close(tab.id)}>
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="cp-spacer" />
        {study && <StudyToggle study={study} browse={browse} />}
        {study && current && ['note', 'doc', 'ink', 'slides', 'problem'].includes(current.kind) && (
          <label
            className="study-source"
            title={preview.dirty.has(current.id) ? '请先保存当前笔记' : '根据当前资料在聊天中出题'}
          >
            出题 <ChevronDown size={12} />
            <select
              value=""
              aria-label="根据当前资料出题"
              disabled={!study.onPractice || preview.dirty.has(current.id)}
              onChange={(event) => {
                if (event.target.value) study.onPractice?.(event.target.value);
              }}
            >
              <option value="" disabled>
                根据当前资料在聊天中练习
              </option>
              {[
                '3 道互动选择题小测',
                '一道填空题',
                '一组记忆卡',
                '一道预测输出题',
                '一道找错行练习',
                '一道分步推导题',
                '一道顺序重排题',
                '一道术语配对题',
                '一道真值表练习',
                '一张可编辑数据表',
                '一张可调函数图像',
                '一个栈或队列的动态演示',
                '一个随机实验',
                '一张知识图谱',
                '一个可运行的 Python 示例',
                '5 道手写练习题',
                '一道手写答题',
                '一道口头复述题',
              ].map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
        )}
        {!compact && (
          <button
            type="button"
            title={expandLabel}
            aria-label={expandLabel}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              setExpanded(!expanded);
            }}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
        )}
        <button type="button" className="cp-hide" title="收起" aria-label="收起" onClick={hide}>
          收起
          <ChevronRight size={14} aria-hidden />
        </button>
      </div>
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
      <div hidden={study?.visible} className="study-view">
        {children}
      </div>
    </aside>
  );
}
