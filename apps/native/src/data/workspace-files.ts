import Dexie, { liveQuery, type Table } from 'dexie';
import {
  copyFilename,
  handoutFolder,
  type HandoutFolder,
  isLocalFolder,
  personalFolder,
  isNoteFolder,
  type WorkspaceFileKind,
  type LocalFolder,
  type LocalFolderId,
  type CourseFolder,
} from '../lib/course-files';

type DocumentInfo = { id: string; name: string; savedAt: number };
type HandoutState = { draft?: true; teacherHandout?: true; templated?: true; activities?: string };
export type WorkspaceRecord = DocumentInfo &
  HandoutState & { folder: CourseFolder; kind: WorkspaceFileKind };
// Neither field is indexed. Legacy records without a kind are Word documents.
type Metadata = DocumentInfo &
  HandoutState & {
    scope: string;
    folder?: CourseFolder;
    kind?: WorkspaceFileKind;
    localHandout?: boolean;
    sharedHandout?: boolean;
    accessRevoked?: boolean;
    byteLength?: number;
    mimeType?: string;
  };
type Content = { scope: string; id: string; bytes: ArrayBuffer };
type DocumentKey = [string, string];

// Scope belongs to the signed-in account and course. Listing documents never reads file contents.
const database = new Dexie('syntara-word-local');
database.version(1).stores({ files: '[scope+id], scope', content: '[scope+id]' });
database.version(2).stores({ directories: '[scope+id], scope' });
database.version(3).stores({ cloud: '[scope+bucket+id], scope' });
database
  .version(4)
  .stores({ changes: '[scope+action],scope', backups: '[scope+action+id],[scope+id]' });
export { database as workspaceDB };
const directories: Table<LocalFolder & { scope: string }, DocumentKey> =
  database.table('directories');
const files: Table<Metadata, DocumentKey> = database.table('files');
const content: Table<Content, DocumentKey> = database.table('content');
const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// A cached file is not an access grant. Require this session's course listing.
const teacherFolderAccess = new Set<string>();
export function setTeacherFolderAccess(scope: string, allowed: boolean) {
  if (allowed) teacherFolderAccess.add(scope);
  else teacherFolderAccess.delete(scope);
}

// Keep legacy locations projected into notes. Only explicitly imported handouts belong here.
function storedFolder(row: Metadata): CourseFolder {
  return row.sharedHandout && row.folder === '讲义' ? '讲义' : personalFolder(row.folder);
}
export async function listWorkspaceFiles(
  scope: string,
  includeDrafts = false,
): Promise<WorkspaceRecord[]> {
  const rows = await files.where('scope').equals(scope).reverse().sortBy('savedAt');
  return rows
    .filter(
      (row) =>
        !row.accessRevoked &&
        (includeDrafts || !row.draft) &&
        (!row.teacherHandout || teacherFolderAccess.has(scope)),
    )
    .map((row) => ({
      ...row,
      kind: row.kind ?? 'doc',
      folder: storedFolder(row),
    }));
}
export async function getWorkspaceFolder(scope: string, id: string): Promise<CourseFolder | null> {
  return (await workspaceLocation(scope, id))?.folder ?? null;
}
export async function workspaceLocation(scope: string, id: string) {
  const row = await files.get([scope, id]);
  return row
    ? { folder: storedFolder(row), draft: !!row.draft, teacherHandout: !!row.teacherHandout }
    : null;
}
// Compare and insert in the same write transaction so simultaneous imports cannot
// both win. Legacy files without byteLength are compared directly on first use.
export async function importWorkspaceFile(
  scope: string,
  file: File,
  folder: CourseFolder,
  kind: Exclude<WorkspaceFileKind, 'ink'>,
  path: string[] = [],
  handout?: {
    canManage: boolean;
    // A new editor tab already owns a unique id. Unlike uploads, two new
    // documents may legitimately contain identical text or be empty.
    newDocumentId?: string;
    destination?: HandoutFolder;
    templated?: boolean;
    activities?: string;
    revision?: boolean;
  },
) {
  const destination = handout?.destination ?? '草稿';
  const bytes = await file.arrayBuffer();
  const incoming = new Uint8Array(bytes);
  return database.transaction('rw', files, content, directories, async () => {
    if (folder === '讲义') {
      if (!handout?.canManage || path.length)
        throw new WorkspaceError('讲义只支持课程老师或管理员上传。');
    } else {
      await checkFolder(scope, folder);
      if (path.length) {
        const rows = await listWorkspaceFolders(scope);
        for (const segment of path) {
          const name = folderName(segment);
          const existing = rows.find(
            (row) => row.parent === folder && row.name.toLowerCase() === name.toLowerCase(),
          );
          if (existing) folder = existing.id;
          else {
            const key: LocalFolderId = `local:${crypto.randomUUID()}`;
            await directories.add({ scope, id: key, parent: folder, name });
            folder = key;
          }
        }
      }
    }
    const newId = handout?.newDocumentId;
    if (
      newId !== undefined &&
      (folder !== '讲义' ||
        kind !== 'doc' ||
        !handout?.destination ||
        !newId.startsWith('handout:'))
    )
      throw new WorkspaceError('无效的讲义。');
    if (!newId) {
      for (const row of await files.where('scope').equals(scope).toArray()) {
        if (folder === '讲义' && handoutFolder(row) !== destination) continue;
        if (storedFolder(row) !== folder || (row.kind ?? 'doc') !== kind) continue;
        if (row.byteLength !== undefined && row.byteLength !== bytes.byteLength) continue;
        const existing = await content.get([scope, row.id]);
        if (!existing) continue;
        if (row.byteLength === undefined)
          await files.update([scope, row.id], { byteLength: existing.bytes.byteLength });
        if (existing.bytes.byteLength !== bytes.byteLength) continue;
        const saved = new Uint8Array(existing.bytes);
        if (saved.every((byte, index) => byte === incoming[index])) return false;
      }
    }
    const id = newId ?? (folder === '讲义' ? 'handout:' : '') + crypto.randomUUID();
    await content.add({ scope, id, bytes });
    const savedAt = Date.now();
    await files.add({
      scope,
      id,
      name: file.name,
      ...(folder === '讲义'
        ? {
            ...(destination === '草稿'
              ? { draft: true as const }
              : destination === '老师讲义'
                ? { teacherHandout: true as const }
                : {}),
            ...(handout?.activities ? { activities: handout.activities } : {}),
            ...(handout?.templated ? { templated: true as const } : {}),
          }
        : {}),
      mimeType:
        file.type ||
        (kind === 'text' ? 'text/plain' : kind === 'pdf' ? 'application/pdf' : undefined),
      folder,
      kind,
      localHandout: folder === '讲义',
      sharedHandout: folder === '讲义',
      byteLength: bytes.byteLength,
      savedAt,
    });
    return { id, name: file.name, kind, folder, savedAt } satisfies WorkspaceRecord;
  });
}

export async function saveWorkspaceFile(
  scope: string,
  id: string,
  name: string,
  blob: Blob,
  folder: CourseFolder,
  kind: WorkspaceFileKind = 'doc',
  edit?: { expected: number; activities?: string },
  expectedFileTime?: number,
) {
  const bytes = await blob.arrayBuffer();
  return database.transaction('rw', files, content, directories, async () => {
    if (id.startsWith('handout:') && folder !== '讲义')
      throw new WorkspaceError('请制作个人副本。');
    const old = await files.get([scope, id]);
    // Sync can install another device's file while Word is exporting.
    if (expectedFileTime !== undefined && old?.savedAt !== expectedFileTime)
      throw new WorkspaceVersionError('文档已在其他位置更新，请另存为副本。');
    if (edit && (!old?.draft || old.savedAt !== edit.expected))
      throw new WorkspaceError('稿件已变化，请重新打开后再编辑。');
    const activities = edit ? edit.activities : old?.activities;
    const savedAt = Math.max(Date.now(), (old?.savedAt ?? 0) + 1);
    if (folder === '讲义') {
      if (kind !== 'doc' || !old || storedFolder(old) !== '讲义' || old.kind !== 'doc')
        throw new WorkspaceError('讲义只支持上传文件。');
    } else await checkFolder(scope, folder);
    await content.put({ scope, id, bytes });
    await files.put({
      scope,
      id,
      name,
      folder,
      kind,
      ...(activities ? { activities } : {}),
      ...(old?.draft ? { draft: true as const } : {}),
      ...(old?.teacherHandout ? { teacherHandout: true as const } : {}),
      ...(old?.templated ? { templated: true as const } : {}),
      localHandout: folder === '讲义',
      sharedHandout: folder === '讲义',
      byteLength: bytes.byteLength,
      savedAt,
    });
    return savedAt;
  });
}
export async function loadWorkspaceFile(scope: string, id: string, expected?: number) {
  return database.transaction('r', files, content, async () => {
    const key: DocumentKey = [scope, id];
    const [meta, data] = await Promise.all([files.get(key), content.get(key)]);
    if (
      !meta ||
      !data ||
      meta.accessRevoked ||
      (meta.teacherHandout && !teacherFolderAccess.has(scope))
    )
      throw new Error('文件不存在');
    if (expected !== undefined && meta.savedAt !== expected) throw new Error('文件版本已更改');
    return new File([data.bytes], meta.name, {
      lastModified: meta.savedAt,
      type:
        meta.mimeType ||
        (meta.kind === 'ink'
          ? 'application/json'
          : meta.kind === 'slides'
            ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
            : type),
    });
  });
}
export async function removeWorkspaceFile(scope: string, id: string) {
  await database.transaction(
    'rw',
    files,
    content,
    database.table('backups'),
    database.table('changes'),
    async () => {
      await files.delete([scope, id]);
      await content.delete([scope, id]);
      await forgetFileHistory(scope, id);
    },
  );
}

// A batch can no longer be undone as a whole once a member was deleted.
export async function forgetFileHistory(scope: string, id: string) {
  await database.table('backups').where('[scope+id]').equals([scope, id]).delete();
  await database
    .table('changes')
    .where('scope')
    .equals(scope)
    .modify((row) => {
      if (!row.items.some((item: { id: string }) => item.id === id)) return;
      row.items = row.items.filter((item: { id: string }) => item.id !== id);
      row.invalid = true;
    });
}

export async function listWorkspaceFolders(scope: string): Promise<LocalFolder[]> {
  const rows = await directories.where('scope').equals(scope).sortBy('name');
  return rows.map((row) => ({ ...row, parent: personalFolder(row.parent) }));
}

export function readDirectory(scope: string, includeDrafts = false) {
  return database.transaction('r', files, directories, async () => ({
    documents: await listWorkspaceFiles(scope, includeDrafts),
    folders: await listWorkspaceFolders(scope),
  }));
}

export function watchDirectory(scope: string, includeDrafts = false) {
  return liveQuery(() => readDirectory(scope, includeDrafts));
}

export class WorkspaceError extends Error {}
export class WorkspaceVersionError extends WorkspaceError {}

async function checkFolder(scope: string, folder: CourseFolder | null) {
  if (!isNoteFolder(folder)) throw new WorkspaceError('个人文档和文件夹只能保存在「笔记」中。');
  if (isLocalFolder(folder) && !(await directories.get([scope, folder]))) {
    throw new WorkspaceError('文件夹已不存在，请重新选择。');
  }
}

function folderName(name: string) {
  const label = name.trim();
  if (!label || /[\\/]/.test(label) || label === '.' || label === '..')
    throw new WorkspaceError('请输入有效的文件夹名称，不能包含斜杠。');
  return label;
}

export async function writeFolder(
  scope: string,
  parent: CourseFolder | null,
  name: string,
  id?: LocalFolderId,
) {
  const label = folderName(name);
  return database.transaction('rw', directories, async () => {
    await checkFolder(scope, parent);
    const rows = await listWorkspaceFolders(scope);
    if (id && !rows.some((row) => row.id === id && row.parent === parent))
      throw new WorkspaceError('文件夹已不存在。');
    if (
      rows.some(
        (row) =>
          row.id !== id && row.parent === parent && row.name.toLowerCase() === label.toLowerCase(),
      )
    )
      throw new WorkspaceError('此位置已有同名文件夹。');
    const key: LocalFolderId = id ?? `local:${crypto.randomUUID()}`;
    await directories.put({ scope, id: key, parent, name: label });
    return key;
  });
}

export async function removeFolder(scope: string, id: LocalFolderId) {
  await database.transaction('rw', directories, files, async () => {
    if (
      (await listWorkspaceFolders(scope)).some((row) => row.parent === id) ||
      (await listWorkspaceFiles(scope)).some((item) => item.folder === id)
    )
      throw new WorkspaceError('文件夹不为空，请先移出其中的文档和子文件夹。');
    await directories.delete([scope, id]);
  });
}

export async function updateWorkspaceFile(
  scope: string,
  id: string,
  changes: { name: string } | { folder: CourseFolder },
) {
  await database.transaction('rw', files, directories, async () => {
    if ('folder' in changes && id.startsWith('handout:'))
      throw new WorkspaceError('讲义不能移动。');
    if ('folder' in changes) await checkFolder(scope, changes.folder);
    const old = await files.get([scope, id]);
    if (
      !(await files.update([scope, id], {
        ...changes,
        ...('folder' in changes ? { localHandout: false } : {}),
        savedAt: Math.max(Date.now(), (old?.savedAt ?? 0) + 1),
      }))
    )
      throw new WorkspaceError('文件已不存在。');
  });
}

export async function duplicateWorkspaceFile(scope: string, id: string) {
  return database.transaction('rw', files, content, async () => {
    const file = await files.get([scope, id]);
    const data = await content.get([scope, id]);
    if (!file || !data) throw new WorkspaceError('文件已不存在。');
    const folder = storedFolder(file);
    if (folder === '讲义') throw new WorkspaceError('讲义只支持上传文件。');
    const taken = (await listWorkspaceFiles(scope))
      .filter((item) => item.folder === folder)
      .map((item) => item.name);
    const copy = {
      scope,
      id: crypto.randomUUID(),
      name: copyFilename(file.name, taken, file.kind),
      byteLength: data.bytes.byteLength,
      mimeType: file.mimeType,
      kind: file.kind ?? 'doc',
      localHandout: false,
      folder,
      savedAt: Date.now(),
    };
    await content.add({ scope, id: copy.id, bytes: data.bytes });
    await files.add(copy);
    return copy;
  });
}

// Check the version and commit the new bytes in the same transaction. A chat card
// can never replace an ink file, a newer edit, or a file from another account.
export async function commitNoteProposal(
  scope: string,
  id: string,
  name: string,
  bytes: ArrayBuffer,
  expected?: number,
) {
  return database.transaction('rw', files, content, async () => {
    const key: DocumentKey = [scope, id];
    const old = await files.get(key);
    if (old?.sharedHandout || id.startsWith('handout:'))
      throw new WorkspaceError('请先制作个人笔记副本。');
    if (expected !== undefined) {
      if (
        !old ||
        old.savedAt !== expected ||
        (old.kind ?? 'doc') !== 'doc' ||
        !(await content.get(key))
      )
        throw new WorkspaceError('原笔记已更改或不存在，请重新查阅后再追加。');
      await content.put({ scope, id, bytes });
      await files.update(key, {
        byteLength: bytes.byteLength,
        savedAt: Math.max(Date.now(), expected + 1),
      });
      return old.name;
    }
    if (old) throw new WorkspaceError('已保存过这份笔记，请到工作空间查看。');
    const taken = (await listWorkspaceFiles(scope))
      .filter((row) => row.folder === '笔记')
      .map((row) => row.name);
    const filename = taken.includes(name) ? copyFilename(name, taken) : name;
    await content.add({ scope, id, bytes });
    await files.add({
      scope,
      id,
      name: filename,
      byteLength: bytes.byteLength,
      savedAt: Date.now(),
      folder: '笔记',
      kind: 'doc',
    });
    return filename;
  });
}
