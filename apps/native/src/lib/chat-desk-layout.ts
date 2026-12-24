import type { CourseLearningPage } from './native-launch';
import type { FolderHistory, WorkspaceFolder } from './course-files';
import type { Source } from '../components/WorkspaceFrame';

export type WorkspaceRequest = { folder: WorkspaceFolder } | { source: Source } | { browse: true };
export type Side = 'left' | 'right';
export type Status = {
  conversationId: string | null;
  title: string;
  busy: boolean;
  unsaved: boolean;
  files: boolean;
  keep: boolean;
  history?: FolderHistory;
  wordCount?: number;
  previewTab?: 'document' | 'folder';
};
export type ChatTab = Status & {
  key: number;
  courseId: string | null;
  draft: string;
  page?: CourseLearningPage;
  workspace: boolean;
  request?: WorkspaceRequest;
  choosing?: boolean;
  side: Side;
};
export type Layout = { tabs: ChatTab[]; left: number; right: number | null; focus: Side };
export function tab(
  key: number,
  side: Side,
  courseId: string | null,
  conversationId: string | null = null,
  files = false,
  draft = '',
): ChatTab {
  return {
    key,
    side,
    courseId,
    conversationId,
    files,
    workspace: files,
    draft,
    title: files ? '工作空间' : '新聊天',
    busy: false,
    unsaved: false,
    keep: false,
  };
}
export function select(state: Layout, target: ChatTab): Layout {
  return { ...state, focus: target.side, [target.side]: target.key };
}
// Resolve the owner in the foreground course, even if a click was queued
// before a course switch or drag. Browsing retains the last folder and query.
export function activateDeskTab(state: Layout, key: number, browse = false): Layout {
  const owner = state.tabs.find((t) => t.key === key);
  if (!owner) return state;
  const selected = select(state, owner);
  if (!browse || !owner.files) return selected;
  return {
    ...selected,
    tabs: state.tabs.map((t) => (t === owner ? { ...t, request: { browse: true } } : t)),
  };
}

export function remove(state: Layout, key: number): Layout {
  const index = state.tabs.findIndex((t) => t.key === key);
  if (index < 0 || state.tabs.length === 1) return state;
  const tabs = state.tabs.filter((t) => t.key !== key);
  const adjacent = (side: Side) =>
    tabs.find((t) => t.key === state[side]) ??
    tabs.slice(index).find((t) => t.side === side) ??
    tabs
      .slice(0, index)
      .reverse()
      .find((t) => t.side === side);
  const left = adjacent('left');
  const right = adjacent('right');
  if (!left || !right)
    return {
      tabs: tabs.map((t) => ({ ...t, side: 'left' })),
      left: (left ?? right)!.key,
      right: null,
      focus: 'left',
    };
  return { ...state, tabs, left: left.key, right: right.key };
}
export function move(state: Layout, key: number, side: Side): Layout {
  const source = state.tabs.find((t) => t.key === key);
  if (!source || state.right === null) return state;
  if (source.side === side) return select(state, source);
  const other = state[side];
  const sibling = state.tabs.find((t) => t.side === source.side && t.key !== key);
  const tabs = state.tabs.map((t) =>
    t === source ? { ...t, side } : !sibling && t.key === other ? { ...t, side: source.side } : t,
  );
  return {
    ...state,
    tabs,
    focus: side,
    [side]: key,
    [source.side]: state[source.side] === key ? (sibling?.key ?? other) : state[source.side],
  };
}

export function navigationSide(s: Layout): Side {
  const current = s.tabs.find((t) => t.key === s[s.focus]);
  if (s.right === null) return 'left';
  return current?.workspace || current?.choosing
    ? s.focus === 'right'
      ? 'left'
      : 'right'
    : s.focus;
}

// Only the first layout owns the visible tab strips. Keys stay unique across
// layouts so a pinned editor never changes identity when switching courses.
export type Desk = Layout[];

export function single(item: ChatTab): Layout {
  return { tabs: [item], left: item.key, right: null, focus: 'left' };
}

function switchDesk(desk: Desk, id: string | null, create: () => Layout): Desk {
  const found = desk.find((layout) => layout.tabs[0].courseId === id);
  if (found === desk[0]) return desk;
  return [found ?? create(), ...desk.filter((layout) => layout !== found)];
}

export function updateTab(desk: Desk, key: number, update: (t: ChatTab) => ChatTab): Desk {
  for (const layout of desk) {
    const item = layout.tabs.find((t) => t.key === key);
    if (!item) continue;
    const next = update(item);
    if (next === item) return desk;
    const tabs = layout.tabs.map((t) => (t === item ? next : t));
    return desk.map((l) => (l === layout ? { ...layout, tabs } : l));
  }
  return desk;
}

// Keep only non-reconstructible state mounted. Clean documents use the Word
// session's own sleep/restore path once the containing pane is hidden.
export function needsInstance(t: ChatTab) {
  return t.key === 0 || t.busy || t.unsaved || t.keep || !!t.request || (t.files && !t.workspace);
}

// Reserve at most one clean editor for a quick return. The foreground
// workspace has priority over this slot, including its own warm document.
export function recentWordPane([active, previous]: Desk) {
  if (!previous) return;
  const words = active.tabs.reduce(
    (count, t) => count + (active[t.side] === t.key ? (t.wordCount ?? 0) : 0),
    0,
  );
  if (words >= 2) return;
  return previous.tabs.find(
    (t) => previous[t.side] === t.key && t.wordCount && !t.unsaved && !t.busy,
  )?.key;
}

export function workspaceForChat(
  s: Layout,
  origin: number,
  id: string,
  key: number,
  request?: WorkspaceRequest,
): Layout {
  const chat = s.tabs.find((t) => t.key === origin);
  // An attachment read may finish after a tab switch or close.
  if (!chat || chat.courseId !== id || chat.workspace || s[chat.side] !== origin) return s;
  const side = chat.side === 'left' ? 'right' : 'left';
  const existing = s.tabs.find((t) => t.side === side && t.workspace && t.courseId === id);
  const target = existing ?? tab(key, side, id, null, true);
  const tabs = existing ? s.tabs : [...s.tabs, target];
  return {
    ...s,
    [side]: target.key,
    tabs: request ? tabs.map((t) => (t === target ? { ...t, request } : t)) : tabs,
  };
}

export const courseToolFolders: Partial<Record<CourseLearningPage, WorkspaceFolder>> = {
  notes: '笔记',
  problems: '题库',
  memory: '记忆',
  classroom: '课堂',
};

export function enterCourse(
  desk: Desk,
  id: string | null,
  chatKey: number,
  workspaceKey: number,
  options: {
    folder?: WorkspaceFolder;
    chat?: ChatTab;
    split?: boolean;
    files?: boolean;
  } = {},
): Desk {
  const { folder, chat, split, files } = options;
  const current = desk[0];
  const next = switchDesk(desk, id, () => {
    const first = chat ?? tab(chatKey, 'left', id);
    const layout = single(first);
    if (!split) return layout;
    const side = navigationSide(current);
    const other = side === 'left' ? 'right' : 'left';
    const previous = current.tabs.find((t) => t.key === current[other]);
    const companion =
      id && (folder || files || !previous || previous.workspace)
        ? tab(workspaceKey, other, id, null, true)
        : { ...tab(workspaceKey, other, id), choosing: true, title: '新标签页' };
    return {
      ...layout,
      focus: side,
      [side]: first.key,
      [other]: companion.key,
      tabs: [{ ...first, side }, companion],
    };
  });
  const s = next[0];
  const setCurrent = (layout: Layout) => [layout, ...next.slice(1)];
  const side = navigationSide(s);
  if (chat) {
    const found = s.tabs.find(
      (t) =>
        t.key === chat.key ||
        (chat.conversationId && !t.workspace && t.conversationId === chat.conversationId),
    );
    if (found) return setCurrent(select(s, found));
    const item = { ...chat, side };
    return setCurrent(select({ ...s, tabs: [...s.tabs, item] }, item));
  }
  // A plain course click resumes the exact selection, including a lone pane.
  if (!id || (!folder && !files)) return next;
  const workspace = s.tabs.find((t) => t.workspace && (t.key === s.left || t.key === s.right));
  if (workspace) {
    const selected = activateDeskTab(s, workspace.key, !folder);
    return setCurrent(
      folder
        ? {
            ...selected,
            tabs: s.tabs.map((t) => (t === workspace ? { ...t, request: { folder } } : t)),
          }
        : selected,
    );
  }
  const origin = s.tabs.find((t) => t.key === s[side])!;
  if (!origin.choosing)
    return setCurrent(
      workspaceForChat(s, origin.key, id, workspaceKey, folder ? { folder } : { browse: true }),
    );
  const item = s.tabs.find((t) => t.workspace) ?? tab(workspaceKey, side, id, null, true);
  const tabs = s.tabs.filter((t) => t !== item);
  return setCurrent(
    select(
      { ...s, tabs: [...tabs, { ...item, request: folder ? { folder } : { browse: true } }] },
      item,
    ),
  );
}
