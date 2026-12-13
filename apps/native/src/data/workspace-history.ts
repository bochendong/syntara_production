import { copyFilename, isNoteFolder, type LocalFolder } from '../lib/course-files';
import {
  workspaceDB as db,
  WorkspaceError,
  readDirectory,
  listWorkspaceFiles,
  type WorkspaceRecord,
} from './workspace-files';

type Item = { id: string; before?: WorkspaceRecord; after: WorkspaceRecord; size: number };
type Change = {
  scope: string;
  action: string;
  time: number;
  label: string;
  items: Item[];
  created: LocalFolder[];
  invalid?: boolean;
  undone?: boolean;
};
const tables = ['files', 'content', 'directories', 'changes', 'backups'];
const changes = db.table<Change>('changes');
const backups = db.table<{ scope: string; action: string; id: string; bytes: ArrayBuffer }>(
  'backups',
);
const files = db.table('files');
const content = db.table('content');
const unavailable = () => new WorkspaceError('本机没有可撤销的版本，请查看文件的版本历史。');
const conflict = () =>
  new WorkspaceError('文件或原位置已变更，不能直接撤销。可从版本历史恢复副本。');

async function history(scope: string) {
  return changes.where('scope').equals(scope).reverse().sortBy('time');
}

// Snapshot and write in one IndexedDB transaction. Prepare Word archives outside it.
// Metadata-only actions never duplicate file contents or send snapshots to cloud sync.
export function recordChange<T>(
  scope: string,
  action: string,
  label: string,
  ids: string[],
  saveBytes: boolean,
  write: () => Promise<T>,
) {
  return db.transaction('rw', tables, async () => {
    if (await changes.get([scope, action])) throw new WorkspaceError('已处理过这项建议。');
    const before = await readDirectory(scope);
    const sizes = new Map<string, number>();
    for (const id of ids) {
      const file = before.documents.find((row) => row.id === id);
      if (id.startsWith('handout:') || (file && !isNoteFolder(file.folder))) throw conflict();
      if (!file || !saveBytes) continue;
      const data = await content.get([scope, id]);
      if (!data) throw conflict();
      await backups.add({ scope, action, id, bytes: data.bytes });
      sizes.set(id, data.bytes.byteLength);
    }
    const result = await write();
    const after = await readDirectory(scope);
    const items = ids.map((id) => {
      const file = after.documents.find((row) => row.id === id);
      if (!file || !isNoteFolder(file.folder)) throw conflict();
      return {
        id,
        before: before.documents.find((row) => row.id === id),
        after: file,
        size: sizes.get(id) ?? 0,
      };
    });
    const prior = await history(scope);
    const time = Math.max(Date.now(), (prior[0]?.time ?? 0) + 1);
    await changes.add({
      scope,
      action,
      label,
      items,
      time,
      created: after.folders.filter((f) => !before.folders.some((old) => old.id === f.id)),
    });
    let size = items.reduce((s, item) => s + item.size, 0);
    for (const [index, row] of prior.entries()) {
      size += row.items.reduce((s, item) => s + item.size, 0);
      if (index < 19 && size <= 48 * 1024 * 1024) continue;
      await backups.bulkDelete(row.items.map((item) => [scope, row.action, item.id]));
      await changes.delete([scope, row.action]);
    }
    return result;
  });
}

export async function undoChange(scope: string, action: string, openIds: string[]) {
  return db.transaction('rw', tables, async () => {
    const change = await changes.get([scope, action]);
    if (!change || change.invalid || change.undone || !change.items.length) throw unavailable();
    const { documents, folders } = await readDirectory(scope);
    const prior = await history(scope);
    for (const { id, after, before, size } of change.items) {
      if (openIds.includes(id)) throw new WorkspaceError('请先保存并关闭「' + after.name + '」。');
      const current = documents.find((item) => item.id === id);
      if (
        !current ||
        current.savedAt !== after.savedAt ||
        current.name !== after.name ||
        current.kind !== after.kind ||
        current.folder !== after.folder ||
        !isNoteFolder(current.folder) ||
        id.startsWith('handout:')
      )
        throw conflict();
      const key = [scope, id];
      if (!before) {
        await files.delete(key);
        await content.delete(key);
        await backups.where('[scope+id]').equals(key).delete();
        continue;
      }
      if (
        !isNoteFolder(before.folder) ||
        (before.folder !== '笔记' && !folders.some((f) => f.id === before.folder))
      )
        throw conflict();
      if (
        (before.name !== after.name || before.folder !== after.folder) &&
        (documents.some(
          (item) =>
            item.id !== id &&
            item.folder === before.folder &&
            item.name.toLowerCase() === before.name.toLowerCase(),
        ) ||
          folders.some(
            (f) => f.parent === before.folder && f.name.toLowerCase() === before.name.toLowerCase(),
          ))
      )
        throw conflict();
      if (size) {
        const saved = await backups.get([scope, action, id]);
        if (!saved) throw unavailable();
        await content.put({ scope, id, bytes: saved.bytes });
      }
      const savedAt = Math.max(Date.now(), current.savedAt + 1);
      await files.update(key, {
        name: before.name,
        folder: before.folder,
        savedAt,
        ...(size ? { byteLength: size } : {}),
      });
      // A new revision prevents stale reads but can still be unwound in reverse order.
      const previous = prior.find(
        (row) =>
          !row.undone &&
          !row.invalid &&
          row.time < change.time &&
          row.items.some((i) => i.id === id && i.after.savedAt === before.savedAt),
      );
      if (previous) {
        const old = previous.items.find((i) => i.id === id)!;
        old.after.savedAt = savedAt;
        await changes.put(previous);
      }
    }
    const remaining = await listWorkspaceFiles(scope);
    for (const dir of [...change.created].reverse()) {
      const current = folders.find((f) => f.id === dir.id);
      if (
        !current ||
        current.name !== dir.name ||
        current.parent !== dir.parent ||
        remaining.some((f) => f.folder === dir.id) ||
        folders.some((f) => f.parent === dir.id)
      )
        continue;
      await db.table('directories').delete([scope, dir.id]);
      folders.splice(folders.indexOf(current), 1);
    }
    await changes.update([scope, action], { undone: true });
    return change.label;
  });
}

export async function fileVersions(scope: string, id: string) {
  return (await history(scope)).flatMap((row) =>
    row.items.some((i) => i.id === id && i.before && i.size)
      ? [{ id: row.action, name: new Date(row.time).toLocaleString() + ' · ' + row.label + '前' }]
      : [],
  );
}

export async function restoreCopy(scope: string, id: string, action: string) {
  return db.transaction('rw', tables, async () => {
    const original = (await changes.get([scope, action]))?.items.find(
      (item) => item.id === id,
    )?.before;
    const data = await backups.get([scope, action, id]);
    const rows = await listWorkspaceFiles(scope);
    const current = rows.find((item) => item.id === id);
    if (
      !original ||
      !data ||
      !current ||
      !isNoteFolder(current.folder) ||
      current.kind !== original.kind ||
      id.startsWith('handout:')
    )
      throw unavailable();
    const copyId = crypto.randomUUID();
    const name = copyFilename(
      original.name,
      rows.filter((r) => r.folder === current.folder).map((r) => r.name),
      current.kind,
    );
    await files.add({
      ...original,
      scope,
      id: copyId,
      name,
      folder: current.folder,
      byteLength: data.bytes.byteLength,
      savedAt: Date.now(),
    });
    await content.add({ scope, id: copyId, bytes: data.bytes });
    return current.folder;
  });
}
