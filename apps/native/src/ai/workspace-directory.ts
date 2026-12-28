import type { WorkspaceRequest } from '../../../../lib/workspace-read';
import { compareHandouts } from '../../../../lib/handout-order';
import type { LocalNotebook } from '../domain/models';
import type { WorkspaceRecord } from '../data/workspace-files';
import type { TemporaryFile } from '../data/chat-temporary-files';
import { folderTrail, type LocalFolder } from '../lib/course-files';
import type { WorkspaceMatch } from './types';

export type FileRoot = '讲义' | '笔记' | '临时文件';
type Source =
  | { kind: 'directory'; row: LocalFolder }
  | { kind: 'notebook'; row: LocalNotebook }
  | { kind: 'file'; row: WorkspaceRecord }
  | { kind: 'temporary'; row: TemporaryFile };
export type Entry = Source & { root: FileRoot; parent: string; path: string; version?: number };

// Handles exist for one question. Rebuild the visible entries each round and resolve
// only handles we actually returned, including the account, course and revision.
export class WorkspaceHandles {
  private ids = new Map<string, string>();
  private personal = new Map<string, { scope: string; row: WorkspaceRecord; path: string }>();
  movable(scope: string, id: string) {
    const file = this.personal.get(id);
    return file?.scope === scope ? file : undefined;
  }
  private key(scope: string, item: Entry) {
    return JSON.stringify([scope, item.root, item.kind, item.row.id, item.version]);
  }
  expose(scope: string, item: Entry) {
    const key = this.key(scope, item);
    const id = this.ids.get(key) ?? (item.kind === 'directory' ? 'd' : 'f') + (this.ids.size + 1);
    this.ids.set(key, id);
    if (item.root === '笔记' && item.kind === 'file' && !item.row.id.startsWith('handout:'))
      this.personal.set(id, { scope, row: item.row, path: item.path });
    return id;
  }
  find(scope: string, entries: Entry[], id: string) {
    return entries.find((item) => this.ids.get(this.key(scope, item)) === id);
  }
}

export function directoryEntries(
  root: FileRoot,
  notebooks: LocalNotebook[],
  privateIds: string[],
  directory: { documents: WorkspaceRecord[]; folders: LocalFolder[] },
  temporary: TemporaryFile[],
) {
  const entries: Entry[] = [];
  const { documents, folders } = directory;
  const paths = new Map<string, string>([[root, root]]);
  if (root === '笔记') {
    for (const row of folders) {
      const trail = folderTrail(row.id, folders);
      if (trail[0]?.id !== root || !row.parent) continue;
      const path = trail.map((part) => part.name).join('/');
      paths.set(row.id, path);
      entries.push({ root, kind: 'directory', row, parent: row.parent, path });
    }
  }
  if (root !== '临时文件') {
    for (const row of notebooks) {
      if (privateIds.includes(row.id) !== (root === '笔记')) continue;
      entries.push({
        root,
        kind: 'notebook',
        row,
        parent: root,
        path: root + '/' + row.name,
        version: row.updatedAt,
      });
    }
  } else {
    for (const row of temporary)
      entries.push({
        root,
        kind: 'temporary',
        row,
        parent: root,
        path: root + '/' + row.name,
        version: row.savedAt,
      });
  }
  for (const row of documents) {
    const parent = root === '临时文件' && row.id.startsWith('agent-') ? root : row.folder;
    const container = paths.get(parent);
    if (container)
      entries.push({
        root,
        kind: 'file',
        row,
        parent,
        path: container + '/' + row.name,
        version: row.savedAt,
      });
  }
  if (root === '讲义') return entries.sort((a, b) => compareHandouts(a.row, b.row));
  return entries.sort(
    (a, b) =>
      a.path.localeCompare(b.path, 'zh-CN', { numeric: true }) || a.row.id.localeCompare(b.row.id),
  );
}

export function directoryItems(entries: Entry[], request: WorkspaceRequest, directory?: Entry) {
  const { folder, query } = request;
  const path = directory?.path ?? folder;
  const parent = directory?.row.id ?? folder;
  const normalize = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s·]+/g, ' ');
  const key = normalize(query);
  return entries.filter((e) =>
    query
      ? (!directory || e.path.startsWith(path + '/')) && normalize(e.path).includes(key)
      : e.parent === parent,
  );
}

export function listDirectory(
  scope: string,
  handles: WorkspaceHandles,
  entries: Entry[],
  request: WorkspaceRequest,
  directory?: Entry,
  incomplete = false,
  profiles?: Map<Entry, unknown>,
): WorkspaceMatch {
  const { folder, offset = 0, query } = request;
  const path = directory?.path ?? folder;
  const items = directoryItems(entries, request, directory);
  const lines: string[] = [];
  const movable: string[] = [];
  let size = 0;
  for (const item of items.slice(offset, offset + (profiles ? profiles.size : 30))) {
    const record = {
      path: item.path.slice(0, 600),
      kind: item.kind === 'directory' ? 'directory' : item.row.kind,
      version: item.version,
      profile: profiles?.get(item),
    };
    let line = JSON.stringify(record);
    if (line.length > 3200)
      line = JSON.stringify({ ...record, profile: undefined, path: item.path.slice(0, 220) });
    if (lines.length && size + line.length > 3600) break;
    const id = handles.expose(scope, item);
    if (handles.movable(scope, id)) movable.push(id);
    lines.push(id + ' ' + line);
    size += line.length;
  }
  const end = offset + lines.length;
  return {
    folder,
    title: path + '目录',
    target: directory ? { kind: 'directory', id: directory.row.id } : undefined,
    location: {
      movable: movable.length ? movable : undefined,
      list: true,
      overview: profiles ? true : undefined,
      query,
      id: request.id,
      path: path.slice(0, 600),
      offset,
      nextOffset: end < items.length ? end : undefined,
    },
    text: [
      ...(incomplete ? ['本机文件目录暂不可用，结果不完整。'] : []),
      '可见匹配项共 ' + items.length + ' 份。',
      ...lines,
    ].join('\n'),
    unavailable: (incomplete && !lines.length) || offset > items.length || undefined,
  };
}
