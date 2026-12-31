import type { WorkspaceRecord } from '../data/workspace-files';
import type { NativeClassroomState, NativeClassroomSession } from '../data/platform-api-client';
import type {
  LocalConversation,
  LocalNotebook,
  LocalProblem,
  LocalProblemAttempt,
} from '../domain/models';
import type { ProblemChatCard } from './problem-chat';

export function studentSessions(courseId: string, state?: NativeClassroomState) {
  if (!state) return [];
  const records = new Map<string, NativeClassroomSession>();
  for (const session of [...state.past, ...state.sessions]) {
    if (session.courseId === courseId && session.joined) records.set(session.id, session);
  }
  return [...records.values()].sort((a, b) => b.startedAt - a.startedAt);
}

export function sessionProgress({ items }: NativeClassroomSession) {
  const submitted = items.filter((item) => item.myAttempts > 0 || item.myStatus).length;
  const passed = items.filter((item) => item.myStatus === 'passed').length;
  return items.length ? `已作答 ${submitted}/${items.length} · 答对 ${passed} 题` : '暂无课堂练习';
}

// Put questions from the conversation first without adding hidden bank items.
export function courseQuestions(bank: LocalProblem[], references: ProblemChatCard[]) {
  const byId = new Map(bank.map((item) => [item.id, item]));
  const questions: ProblemChatCard[] = [];
  for (const ref of references) {
    if (byId.delete(ref.id)) questions.push(ref);
  }
  return [...questions, ...byId.values()];
}

export const folders = ['讲义', '笔记', '题库', '记忆', '课堂'] as const;
export type LocalFolderId = `local:${string}`;
export type CourseFolder = (typeof folders)[number] | LocalFolderId;
export type LocalFolder = { id: LocalFolderId; name: string; parent: CourseFolder | null };
// Only 笔记 and the personal folders below it hold editable workspace files.
export const workspaceFolders = [...folders, '聊天'] as const;
export const bankFolders = ['题目', '错题本', '题库草稿'] as const;
// Chapters and papers participate in folder history, but are never file destinations.
const BANK_GROUP_PREFIX = 'bank:';
type BankGroupFolder = `${typeof BANK_GROUP_PREFIX}${string}`;
export function bankGroupFolder(key: string): BankGroupFolder {
  return `${BANK_GROUP_PREFIX}${key}`;
}
export function isBankGroupFolder(folder: WorkspaceFolder | null): folder is BankGroupFolder {
  return !!folder?.startsWith(BANK_GROUP_PREFIX);
}
export function bankLocation(folder: WorkspaceFolder | null) {
  if (isBankGroupFolder(folder)) {
    return { bankPage: '题目' as const, bankGroupKey: folder.slice(BANK_GROUP_PREFIX.length) };
  }
  return { bankPage: bankFolders.find((name) => name === folder), bankGroupKey: null };
}
export function visibleBankFolders(canManage = false) {
  return bankFolders.filter((name) => name !== '题库草稿' || canManage);
}
export const handoutFolders = ['学生讲义', '老师讲义', '草稿'] as const;
export type HandoutFolder = (typeof handoutFolders)[number];
export function isHandoutFolder(id: WorkspaceFolder | null): id is HandoutFolder {
  return handoutFolders.some((name) => name === id);
}
export function handoutFolder(item: { draft?: true; teacherHandout?: true }): HandoutFolder {
  return item.draft ? '草稿' : item.teacherHandout ? '老师讲义' : '学生讲义';
}
export function visibleHandoutFolders(manage: boolean, teacherVisible: boolean) {
  return handoutFolders.filter(
    (name) => manage || name === '学生讲义' || (teacherVisible && name === '老师讲义'),
  );
}

// Apply current permissions to the entire snapshot before counting, searching or
// building menus. A role/visibility change can arrive before the next local emission.
export function projectDirectory(
  documents: WorkspaceRecord[],
  requestedFolder: WorkspaceFolder | null,
  canManageHandouts: boolean,
  visible: boolean,
) {
  // Legacy storage destinations remain readable without exposing separate role folders.
  const handoutDirectories: HandoutFolder[] = canManageHandouts ? ['草稿'] : [];
  const folder =
    isHandoutFolder(requestedFolder) && !handoutDirectories.includes(requestedFolder)
      ? '讲义'
      : requestedFolder;
  const inHandouts = folder === '讲义' || isHandoutFolder(folder);
  const managing = inHandouts && canManageHandouts;
  const saved = documents.filter(
    (item) => canManageHandouts || (!item.draft && (!item.teacherHandout || visible)),
  );

  return { folder, inHandouts, managing, saved, handoutDirectories };
}

export function matchingDocuments(
  { folder, saved }: ReturnType<typeof projectDirectory>,
  needle: string,
  filesOnly: boolean,
) {
  if (!folder && !needle) return [];
  return saved.filter((item) => {
    if (!item.name.toLowerCase().includes(needle)) return false;
    if (!folder) return !filesOnly || item.folder === '讲义' || isNoteFolder(item.folder);
    if (folder === '讲义') return item.folder === '讲义' && (!!needle || !item.draft);
    if (isHandoutFolder(folder)) return item.folder === '讲义' && handoutFolder(item) === folder;
    return item.folder === folder;
  });
}

export function courseSharingHint(folder: WorkspaceFolder, teacherVisible: boolean) {
  if (folder === '讲义' || folder === '题库') return '含共享内容';
  if (
    folder === '题目' ||
    (isHandoutFolder(folder) && visibleHandoutFolders(false, teacherVisible).includes(folder))
  )
    return '课程共享';
  return undefined;
}
export type StudentFolder = '学生' | `students:${string}`;
export type WorkspaceFolder =
  | CourseFolder
  | '聊天'
  | (typeof bankFolders)[number]
  | BankGroupFolder
  | HandoutFolder
  | '临时文件'
  | '设置'
  | StudentFolder;
export function studentFolder(id: WorkspaceFolder | null): id is StudentFolder {
  return id === '学生' || !!id?.startsWith('students:');
}
export function courseRootFolders(
  canBrowseStudents: boolean,
  filesOnly = false,
): WorkspaceFolder[] {
  if (filesOnly) return ['讲义', '笔记', '临时文件'];
  return [...workspaceFolders, ...(canBrowseStudents ? ['学生' as const] : []), '临时文件', '设置'];
}

export function isLocalFolder(id: WorkspaceFolder | null): id is LocalFolderId {
  return !!id && id.startsWith('local:');
}

export function folderTrail(id: WorkspaceFolder | null, local: LocalFolder[], groupName?: string) {
  const trail: { id: WorkspaceFolder; name: string }[] = [];
  if (isBankGroupFolder(id)) {
    if (groupName) trail.push({ id, name: groupName });
    id = '题目';
  }
  if (isHandoutFolder(id) && id !== '草稿') id = '讲义';
  while (id) {
    if (!isLocalFolder(id)) {
      trail.unshift({ id, name: id });
      if (bankFolders.some((page) => page === id)) trail.unshift({ id: '题库', name: '题库' });
      if (isHandoutFolder(id)) trail.unshift({ id: '讲义', name: '讲义' });
      break;
    }
    const row = local.find((item) => item.id === id);
    if (!row || trail.length >= local.length) break;
    trail.unshift(row);
    id = row.parent;
  }
  return trail;
}

export function isNoteFolder(id: WorkspaceFolder | null): id is '笔记' | LocalFolderId {
  return id === '笔记' || isLocalFolder(id);
}

// Before notebooks were separated, personal files could be saved anywhere.
// Project their old locations into 笔记 without rewriting the user's stored bytes.
export function personalFolder(id?: CourseFolder | null): '笔记' | LocalFolderId {
  return id && isLocalFolder(id) ? id : '笔记';
}

export function splitCourseNotebooks(
  courseId: string,
  notebooks: LocalNotebook[],
  privateIds: string[],
) {
  const mine = new Set(privateIds);
  const handouts: LocalNotebook[] = [];
  const notes: LocalNotebook[] = [];
  for (const item of notebooks) {
    if (item.courseId === courseId) (mine.has(item.id) ? notes : handouts).push(item);
  }
  return { handouts, notes };
}

export function studentAnswers(problemId: string, attempts: LocalProblemAttempt[], resetAt = 0) {
  return attempts
    .filter(
      (item) =>
        item.problemId === problemId &&
        item.createdAt > resetAt &&
        (item.kind === 'answer' || item.kind === 'submit') &&
        !item.result?.event,
    )
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}

export function saveLocations(local: LocalFolder[]) {
  const entries: { id: CourseFolder; name: string }[] = [{ id: '笔记', name: '笔记' }];
  for (const { id } of local) {
    const trail = folderTrail(id, local);
    if (trail[0]?.id !== '笔记') continue;
    entries.push({
      id,
      name: trail.map((part) => part.name).join(' / '),
    });
  }
  return entries;
}

export type WorkspaceFileKind = 'doc' | 'ink' | 'slides' | 'pdf' | 'text' | 'image';

export function handoutCreationTargets(
  folder: WorkspaceFolder | null,
  canManage: boolean,
): readonly HandoutFolder[] {
  if (!canManage) return [];
  if (folder === '讲义') return ['学生讲义'];
  return isHandoutFolder(folder) ? [folder] : [];
}

export function uploadDestination(folder: WorkspaceFolder | null, canManageHandouts = false) {
  if (folder === '讲义') return canManageHandouts ? ('学生讲义' as const) : null;
  if (isHandoutFolder(folder)) return canManageHandouts ? folder : null;
  return isNoteFolder(folder) ? folder : null;
}

// A directory picker reports paths relative to the selected directory's parent.
export function noteDirectoryPath(relativePath: string) {
  const parts = relativePath.split('/');
  if (
    parts.length < 2 ||
    parts.some(
      (part) => !part.trim() || part.trim() === '.' || part.trim() === '..' || part.includes('\\'),
    )
  )
    throw new Error('文件夹路径无效');
  return parts.slice(0, -1).map((part) => part.trim());
}

export function wordSaveLocations(local: LocalFolder[], manage: boolean) {
  const notes = saveLocations(local);
  return manage
    ? [{ id: '学生讲义' as const, name: '讲义' }, { id: '草稿' as const, name: '草稿' }, ...notes]
    : notes;
}

export function fileLocations(local: LocalFolder[], current?: CourseFolder | null) {
  const locations = saveLocations(local);
  if (current === '讲义') locations.push({ id: '讲义', name: '讲义（原位置）' });
  return locations;
}

export function documentFilename(label: string, kind: WorkspaceFileKind) {
  if (kind === 'doc') return wordFilename(label);
  if (kind === 'slides') return wordFilename(label.replace(/\.pptx$/i, '')).slice(0, -5) + '.pptx';
  return label.trim().replace(/[\\/:*?"<>|]/g, '-') || '未命名手写笔记';
}

export function copyFilename(name: string, taken: string[], kind: WorkspaceFileKind = 'doc') {
  const extension = kind === 'ink' ? '' : (name.match(/\.[^.]+$/)?.[0] ?? '');
  const stem = extension ? name.slice(0, -extension.length) : name;
  const names = new Set(taken.map((item) => item.toLowerCase()));
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? ' 副本' : ' 副本 ' + i;
    const candidate = stem.slice(0, 90 - suffix.length) + suffix + extension;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
}
export type FolderHistory = { entries: (WorkspaceFolder | null)[]; index: number };

export function courseChats(courseId: string, conversations: LocalConversation[], query: string) {
  const term = query.normalize('NFKC').trim().toLocaleLowerCase();
  return conversations
    .filter(
      (chat) =>
        chat.courseId === courseId &&
        (!term ||
          (chat.title.trim() || '未命名聊天').normalize('NFKC').toLocaleLowerCase().includes(term)),
    )
    .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
}

export function visitFolder(history: FolderHistory, folder: WorkspaceFolder | null): FolderHistory {
  if (history.entries[history.index] === folder) return history;
  const entries = history.entries.slice(0, history.index + 1);
  entries.push(folder);
  return { entries, index: entries.length - 1 };
}

export function moveFolder(history: FolderHistory, step: -1 | 1): FolderHistory {
  const index = history.index + step;
  return index < 0 || index >= history.entries.length ? history : { ...history, index };
}

export function wordFilename(label: string) {
  return (
    (label
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\.docx$/i, '') || '未命名文档') + '.docx'
  );
}
