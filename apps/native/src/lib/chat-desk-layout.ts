import type { ChatQuote } from './chat-quote';
import type { Citation } from './chat-citation';
import type { CourseLearningPage } from './native-launch';
import type { FolderHistory, WorkspaceFolder } from './course-files';
import type { Source } from '../components/WorkspaceFrame';
import type { ProblemChatRequest } from './problem-chat';

export type WorkspaceRequest =
  | { folder: WorkspaceFolder }
  | { source: Source; citation?: Citation }
  | { browse: true };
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
  folderClosed?: boolean;
  // The workspace owns the editor session. Each open page has its own
  // position and selection, even when two pages share the same workspace.
  document?: { owner: number; id: string };
  request?: WorkspaceRequest;
  problemChat?: ProblemChatRequest;
  quote?: ChatQuote;
  choosing?: boolean;
  side: Side;
};
type PreviousSplit = { left: number; right: number; focus: Side; rightKeys: Set<number> };
export type Layout = {
  tabs: ChatTab[];
  left: number;
  right: number | null;
  focus: Side;
  previousSplit?: PreviousSplit;
};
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
  if ((!browse || !owner.files) && !owner.folderClosed) return selected;
  return {
    ...selected,
    tabs: state.tabs.map((t) =>
      t === owner
        ? { ...t, folderClosed: false, request: browse ? { browse: true } : t.request }
        : t,
    ),
  };
}

function onePane(tabs: ChatTab[], selected: number, previousSplit?: PreviousSplit): Layout {
  return {
    tabs: tabs.map((t) => (t.side === 'left' ? t : { ...t, side: 'left' })),
    focus: 'left',
    left: selected,
    right: null,
    ...(previousSplit ? { previousSplit } : {}),
  };
}

// An explicit expansion keeps the target pane, including a new-tab picker.
// A plain merge still discards empty pickers and follows keyboard focus.
export function mergePanes(state: Layout, expand?: Side): Layout {
  if (state.right === null) return state;
  const ordered = [
    ...state.tabs.filter((t) => t.side === 'left'),
    ...state.tabs.filter((t) => t.side === 'right'),
  ];
  const content = expand ? ordered : ordered.filter((t) => !t.choosing);
  const tabs = content.length ? content : [ordered.find((t) => t.key === state[state.focus])!];
  const selected =
    tabs.find((t) => t.key === state[expand ?? state.focus]) ??
    tabs.find((t) => t.key === state.left || t.key === state.right) ??
    tabs[0];
  // Remember placement only. Edits and tab closures in single-pane mode
  // must never be overwritten by stale copies of the tabs.
  const left =
    tabs.find((t) => t.side === 'left' && t.key === state.left) ??
    tabs.find((t) => t.side === 'left');
  const right =
    tabs.find((t) => t.side === 'right' && t.key === state.right) ??
    tabs.find((t) => t.side === 'right');
  return onePane(
    tabs,
    selected.key,
    right && content.length
      ? {
          left: left?.key ?? state.left,
          right: right.key,
          focus: state.focus,
          rightKeys: new Set(tabs.filter((t) => t.side === 'right').map((t) => t.key)),
        }
      : undefined,
  );
}

export function splitPanes(state: Layout, pickerKey: number): Layout {
  if (state.right !== null) return state;
  const saved = state.previousSplit;
  const current = state.tabs.find((t) => t.key === state.left)!;
  const picker = (side: Side) => ({
    ...tab(pickerKey, side, current.courseId),
    choosing: true,
    title: '新标签页',
  });
  if (!saved) {
    const next = picker('right');
    return select({ ...state, tabs: [...state.tabs, next] }, next);
  }
  const tabs = state.tabs.map((t) =>
    saved.rightKeys.has(t.key) ? { ...t, side: 'right' as const } : t,
  );
  const restore = (side: Side) => {
    const existing =
      tabs.find((t) => t.key === saved[side] && !t.folderClosed) ??
      tabs.find((t) => t.side === side && !t.folderClosed);
    if (existing) return existing.key;
    const next = picker(side);
    tabs.push(next);
    return next.key;
  };
  const left = restore('left'),
    right = restore('right');
  return { tabs, left, right, focus: saved.focus };
}

// Closing and moving the selected tab both reveal its next neighbour, then
// the preceding tab. Moving a background tab leaves the selection alone.
function remainingSelection(state: Layout, key: number, side: Side) {
  const strip = state.tabs.filter(
    (t) => t.side === side && (!t.folderClosed || t.key === key || t.key === state[side]),
  );
  const index = strip.findIndex((t) => t.key === key);
  return state[side] === key
    ? (strip[index + 1] ?? strip[index - 1])
    : strip.find((t) => t.key === state[side]);
}

// The folder is a tab, but its workspace also hosts the open document editors.
// Keep their owner mounted when dismissing just the folder.
export function closeFolder(state: Layout, key: number): Layout {
  const owner = state.tabs.find((t) => t.key === key && t.workspace);
  if (!owner || !state.tabs.some((t) => t.document?.owner === key)) return state;
  const tabs = state.tabs.map((t) => (t === owner ? { ...t, folderClosed: true } : t));
  if (state[owner.side] !== key) return { ...state, tabs };
  const sibling = remainingSelection(state, key, owner.side);
  if (sibling) return { ...state, tabs, [owner.side]: sibling.key };
  return onePane(tabs, owner.side === 'left' ? state.right! : state.left);
}

export function remove(state: Layout, key: number): Layout {
  if (
    state.tabs.length === 1 ||
    !state.tabs.some((t) => t.key === key) ||
    state.tabs.some((t) => t.document?.owner === key)
  )
    return state;
  const tabs = state.tabs.filter((t) => t.key !== key);
  const left = remainingSelection(state, key, 'left');
  const right = remainingSelection(state, key, 'right');
  if (!left && !right) {
    // The last document closed with only its hidden workspace left.
    const fallback =
      tabs.find((t) => t.key === state.tabs.find((item) => item.key === key)?.document?.owner) ??
      tabs[0];
    return onePane(
      tabs.map((t) => (t === fallback ? { ...t, folderClosed: false } : t)),
      fallback.key,
    );
  }
  if (!left || !right) return onePane(tabs, (left ?? right)!.key, state.previousSplit);
  return { ...state, tabs, left: left.key, right: right.key };
}
// Moving the last tab ends the split. Keep the drop order and selection,
// without saving the now-empty pane for a subsequent manual split.
export function move(state: Layout, key: number, side: Side, before: number | null = null): Layout {
  const source = state.tabs.find((t) => t.key === key);
  if (!source || state[side] === null) return state;
  const same = source.side === side;
  if (same && before === key) return select(state, source);
  if (before != null && !state.tabs.some((t) => t.key === before && t.side === side)) return state;

  const moved = same ? source : { ...source, side };
  // A picker filling an otherwise empty pane is replaced by the drop.
  const destination = state.tabs.filter((t) => t.side === side);
  const empty =
    !same && destination.length === 1 && destination[0].choosing ? destination[0] : null;
  const tabs = state.tabs.filter((t) => t !== source && t !== empty);
  const index =
    before == null || before === empty?.key ? tabs.length : tabs.findIndex((t) => t.key === before);
  tabs.splice(index, 0, moved);
  if (same) return select({ ...state, tabs }, moved);
  const sibling = remainingSelection(state, key, source.side);
  if (!sibling) return onePane(tabs, key);
  return select({ ...state, tabs, [source.side]: sibling.key }, moved);
}

export function navigationSide(s: Layout): Side {
  const current = s.tabs.find((t) => t.key === s[s.focus]);
  if (s.right === null) return 'left';
  return current?.workspace || current?.document || current?.choosing
    ? s.focus === 'right'
      ? 'left'
      : 'right'
    : s.focus;
}

// Only the first layout owns the visible tab strips. Keys stay unique across
// layouts so a pinned editor never changes identity when switching courses.
export type Desk = Layout[];

/** Only mount the destination's missing panes. A document is rendered by its workspace. */
export function preparingChatTabs(current: Layout, next: Layout, compact: boolean) {
  const owners = (layout: Layout) => {
    const keys = compact ? [layout[layout.focus]] : [layout.left, layout.right];
    const visible = layout.tabs.filter((t) => keys.includes(t.key) && !t.choosing);
    return new Set(visible.map((t) => t.document?.owner ?? t.key));
  };
  const shown = owners(current);
  const required = owners(next);
  return next.tabs.filter((t) => required.has(t.key) && !shown.has(t.key));
}

export type DocumentRequest = { id: string; replaces?: string; citation?: Citation };

// Only membership comes from the editor. Renames, edits and status updates
// must never reset where the user put a tab or reselect an old request.
export function syncDocuments(
  desk: Desk,
  ownerKey: number,
  ids: string[],
  firstKey: number,
  request?: DocumentRequest,
): Desk {
  const layout = desk.find((s) => s.tabs.some((t) => t.key === ownerKey && t.workspace));
  if (!layout) return desk;
  let next = layout;
  const owned = (t: ChatTab) => t.document?.owner === ownerKey;
  const existing = new Set(ids);
  for (const t of layout.tabs.filter(owned)) {
    if (existing.has(t.document!.id)) continue;
    if (t.document!.id === request?.replaces && existing.has(request.id)) {
      next = {
        ...next,
        tabs: next.tabs.map((item) =>
          item.key === t.key ? { ...item, document: { owner: ownerKey, id: request.id } } : item,
        ),
      };
    } else next = remove(next, t.key);
  }
  const current = next.tabs.find((t) => t.key === ownerKey)!;
  if (!ids.length && current.folderClosed && !current.busy && !current.unsaved)
    next = remove(next, ownerKey);
  const pages = new Map(next.tabs.filter(owned).map((t) => [t.document!.id, t]));
  const added: ChatTab[] = [];
  for (const id of ids) {
    if (pages.has(id)) continue;
    const page = {
      ...tab(firstKey + added.length, current.side, current.courseId),
      document: { owner: ownerKey, id },
      files: true,
    };
    added.push(page);
    pages.set(id, page);
  }
  if (added.length) {
    const tabs = [...next.tabs];
    const last = tabs.reduce(
      (index, t, i) => (t === current || (owned(t) && t.side === current.side) ? i : index),
      -1,
    );
    tabs.splice(last + 1, 0, ...added);
    next = { ...next, tabs };
  }
  const target = request && pages.get(request.id);
  if (target && layout === desk[0]) next = select(next, target);
  return next === layout ? desk : desk.map((s) => (s === layout ? next : s));
}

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
  return (
    t.key === 0 ||
    t.busy ||
    t.unsaved ||
    t.keep ||
    !!t.request ||
    !!t.problemChat ||
    !!t.quote ||
    (t.files && !t.workspace)
  );
}

// A handout can be rendered in a document tab separate from its workspace.
// Send the excerpt to the companion chat, never the hidden workspace composer.
export function quoteFromHandout(s: Layout, origin: number, key: number, quote: ChatQuote): Layout {
  const source = s.tabs.find((t) => t.key === origin);
  if (!source?.courseId || s[source.side] !== origin) return s;
  const side = s.right === null || source.side === 'right' ? 'left' : 'right';
  const chats = s.tabs.filter(
    (t) =>
      t.key !== origin &&
      t.courseId === source.courseId &&
      !t.files &&
      !t.workspace &&
      !t.choosing &&
      !t.busy &&
      !t.problemChat &&
      !t.quote &&
      !t.page,
  );
  const target =
    chats.find((t) => t.key === s[side]) ??
    (s.right === null && chats.length === 1 ? chats[0] : undefined);
  const chat = { ...(target ?? tab(key, side, source.courseId)), quote };
  const tabs = target ? s.tabs.map((t) => (t === target ? chat : t)) : [...s.tabs, chat];
  return select({ ...s, tabs }, chat);
}

// Keep the question open. Reuse an empty companion chat, but never replace
// an existing draft, conversation or second document with a coaching request.
export function askFromPractice(s: Layout, origin: number, request: ProblemChatRequest): Layout {
  const owner = s.tabs.find((t) => t.key === origin);
  if (!owner || s[owner.side] !== origin || owner.courseId !== request.attachment.courseId)
    return s;
  const side = s.right === null ? 'left' : owner.side === 'right' ? 'left' : 'right';
  const other = s.tabs.find((t) => t.key === s[side]);
  const reuse =
    other &&
    other !== owner &&
    !other.choosing &&
    !other.files &&
    !other.workspace &&
    !other.busy &&
    !other.unsaved &&
    !other.keep &&
    !other.conversationId &&
    !other.problemChat;
  const chat = { ...(reuse ? other : tab(request.id, side, owner.courseId)), problemChat: request };
  const tabs = reuse ? s.tabs.map((t) => (t === other ? chat : t)) : [...s.tabs, chat];
  return select({ ...s, tabs }, chat);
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
  if (!chat || chat.courseId !== id || chat.workspace || chat.document || s[chat.side] !== origin)
    return s;
  if (s.previousSplit) {
    s = splitPanes(s, key);
    const moved = s.tabs.find((t) => t.key === origin)!;
    s = select(s, moved);
    // A missing pane was replaced by a picker. Reuse its key for the workspace.
    s = { ...s, tabs: s.tabs.filter((t) => t.key !== key) };
  }
  const side = s.tabs.find((t) => t.key === origin)!.side === 'left' ? 'right' : 'left';
  const existing = s.tabs.find((t) => t.side === side && t.workspace && t.courseId === id);
  const target = existing ?? tab(key, side, id, null, true);
  const tabs = existing ? s.tabs : [...s.tabs, target];
  return {
    ...s,
    [side]: target.key,
    tabs:
      request || target.folderClosed
        ? tabs.map((t) =>
            t === target ? { ...t, folderClosed: false, request: request ?? t.request } : t,
          )
        : tabs,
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
      id && (folder || files || !previous || previous.workspace || previous.document)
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
  const visible = s.tabs.filter((t) => t.key === s.left || t.key === s.right);
  const workspace =
    visible.find((t) => t.workspace) ??
    s.tabs.find((t) => t.workspace && visible.some((item) => item.document?.owner === t.key));
  if (workspace) {
    const selected = activateDeskTab(s, workspace.key, !folder);
    return setCurrent(
      folder
        ? {
            ...selected,
            tabs: s.tabs.map((t) =>
              t === workspace ? { ...t, folderClosed: false, request: { folder } } : t,
            ),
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
