import { useSyncExternalStore } from 'react';
import { handoutFolder, type HandoutFolder } from '../lib/course-files';
import { workspaceDB, WorkspaceError, type WorkspaceRecord } from './workspace-files';

export type Entry = { id: string; source: string; name: string; folder: HandoutFolder | 'removed' };
export type Directory = { revision: number; entries: Entry[] };
const cache = new Map<string, Directory>();
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
const preview = import.meta.env?.DEV && import.meta.env.VITE_SYNTARA_STAGING_PREVIEW === true;
function key(scope: string) {
  return 'syntara.handout-directory.v1:' + scope;
}
function current(scope: string) {
  let value = cache.get(scope);
  if (!value) {
    value = { revision: 0, entries: [] };
    try {
      const raw = localStorage.getItem(key(scope));
      if (raw) value = JSON.parse(raw) as Directory;
    } catch {
      /* Storage unavailable. */
    }
    cache.set(scope, value);
  }
  return value;
}
export function useHandoutDirectory(scope: string) {
  return useSyncExternalStore(subscribe, () => current(scope));
}
export function installDirectory(scope: string, next: Directory, remote = true) {
  if (remote && preview && localStorage.getItem(key(scope) + '.edited')) return;
  if (
    current(scope).revision > next.revision ||
    JSON.stringify(current(scope)) === JSON.stringify(next)
  )
    return;
  try {
    localStorage.setItem(key(scope), JSON.stringify(next));
    if (preview && !remote) localStorage.setItem(key(scope) + '.edited', '1');
  } catch {
    if (!remote && preview) throw new WorkspaceError('无法保存本地讲义目录。');
  }
  cache.set(scope, next);
  listeners.forEach((cb) => cb());
}
export async function saveEntry(scope: string, base: Directory, entry: Entry) {
  if (current(scope) !== base) throw new WorkspaceError('目录已变化，请重新操作。');
  const entries = [...base.entries.filter((e) => e.id !== entry.id), entry];
  const next = preview
    ? { revision: base.revision + 1, entries }
    : await (await import('./workspace-cloud')).saveDirectory(scope, base.revision, entries);
  installDirectory(scope, next, false);
}

export async function saveHandoutFile(
  scope: string,
  file: WorkspaceRecord,
  name: string,
  destination?: HandoutFolder,
) {
  const folder = destination ?? handoutFolder(file);
  const copyId = destination ? 'handout:' + crypto.randomUUID() : undefined;
  if (!preview) {
    const { transferHandout } = await import('./workspace-cloud');
    return transferHandout(scope, file, folder, name, copyId);
  }
  // The staging preview has a read-only proxy. Commit metadata and bytes together locally.
  await workspaceDB.transaction('rw', ['files', 'content'], async () => {
    const files = workspaceDB.table('files'),
      content = workspaceDB.table('content');
    const key = [scope, file.id];
    const row = await files.get(key);
    const data = await content.get(key);
    if (!row || !data || row.savedAt !== file.savedAt)
      throw new WorkspaceError('文件已变化，请重新操作。');
    const { draft: _draft, teacherHandout: _teacher, ...rest } = row;
    const next = {
      ...rest,
      id: copyId ?? file.id,
      name,
      savedAt: Math.max(Date.now(), file.savedAt + 1),
      ...(folder === '草稿'
        ? { draft: true }
        : folder === '老师讲义'
          ? { teacherHandout: true }
          : {}),
    };
    if (copyId) await content.add({ ...data, id: copyId });
    await files.put(next);
  });
}
