import { liveQuery, type Dexie } from 'dexie';
import { fileDigest } from '../lib/file-digest';
import { installDirectory, type Directory } from './handout-directory';
import type { HandoutFolder } from '../lib/course-files';
import {
  workspaceDB,
  setTeacherFolderAccess,
  forgetFileHistory,
  WorkspaceError,
  type WorkspaceRecord,
} from './workspace-files';
import { temporaryDB } from './chat-temporary-files';
import { browserApp, browserAccountId, platformAvailable } from './browser-runtime';
import { browserRequest } from './browser-platform';
import { resolveNativePlatformToken } from './platform-auth-token';
import { unwrapPlatformEnvelope } from './platform-api-client';
import {
  planChange,
  MAX_CLOUD_FILE_BYTES,
  signature,
  type Ref,
  type Details,
  type SyncEntry,
  type SyncStamp,
  type RemoteFile,
} from './workspace-reconcile';

type Local = Details & { id: string; scope: string };
import type { WordGrade } from '../../../../lib/word-question';
import type { MemorySubmission } from '../../../../lib/problem-bank/memory-grading';
type GradeRequest = {
  action: 'gradeWordChoice' | 'gradeWordFill';
  id: string;
  savedAt: number;
  stem: string;
  selected: string[];
  drawing?: MemorySubmission;
};
export function submitChoice(
  scope: string,
  id: string,
  savedAt: number,
  stem: string,
  selected: string[],
  fill = false,
  drawing?: MemorySubmission,
) {
  const [accountId, courseId] = JSON.parse(scope);
  return connection({ accountId, courseId }, new AbortController().signal).grade({
    action: fill ? 'gradeWordFill' : 'gradeWordChoice',
    id,
    savedAt,
    stem,
    selected,
    ...(drawing && { drawing }),
  });
}
type Identity = { accountId: string; courseId: string };
type Listing = {
  directory?: Directory;
  items: RemoteFile[];
  canManageHandouts: boolean;
  teacherHandoutsVisible?: boolean;
};
type Visibility = { action: 'setTeacherHandoutsVisible'; visible: boolean };
type EditDirectory = {
  action: 'handoutDirectory';
  expectedRevision: number;
  entries: Directory['entries'];
};
type Transfer = Ref & {
  action: 'transferHandout';
  destination: 'student' | 'teacher' | 'draft';
  name: string;
  copyId?: string;
  expectedRevision: number;
};
type Permissions = (manage: boolean, teacherHandoutsVisible: boolean) => void;
type VideoInput = { question: string; reply: string; mode?: 'motion' | 'quick' };
type VideoResult = { title: string; seconds: number; dataBase64: string };
type Movie = VideoInput & { action: 'chatVideo' };
type Suggest = {
  action: 'proposePaper';
  request: import('../../../../lib/paper-plan').PaperRequest;
};
type Organize = {
  action: 'organizeHandout';
  batch: import('../../../../lib/handout-plan').HandoutBatch;
};
type Prepare = { action: 'prepareSlides'; dataBase64: string };
type Write = Ref & {
  expectedRevision: number;
  action?: never;
  destination?: 'teacher' | 'student';
  deleted?: true;
  metadata?: Details;
  dataBase64?: string;
};
type Cloud = {
  grade: (input: GradeRequest) => Promise<WordGrade>;
  list: () => Promise<Listing>;
  download: (ref: Ref) => Promise<{ item: RemoteFile; dataBase64: string }>;
  write: (payload: Write | Transfer) => Promise<{ item: RemoteFile }>;
  editDirectory: (payload: EditDirectory) => Promise<Directory>;
  visibility: (visible: boolean) => Promise<{ teacherHandoutsVisible: boolean }>;
  video: (input: VideoInput) => Promise<VideoResult>;
  propose: (input: Suggest['request']) => Promise<unknown>;
  prepare: (dataBase64: string) => Promise<{ dataBase64: string; plan?: unknown }>;
  organize: (batch: Organize['batch']) => Promise<unknown>;
};

function connection(identity: Identity, signal: AbortSignal): Cloud {
  async function request<T>(
    ref?: Ref,
    write?:
      | GradeRequest
      | Prepare
      | Write
      | Organize
      | Suggest
      | Movie
      | Visibility
      | EditDirectory
      | Transfer,
  ): Promise<T> {
    signal.throwIfAborted();
    const query = { ...identity, ...ref };
    const payload = { ...identity, ...write };
    if (browserApp) {
      if (browserAccountId() !== identity.accountId) throw Error('账号已切换');
      const path = '/api/native/v1/workspace-files';
      const timeout =
        write?.action === 'prepareSlides'
          ? AbortSignal.any([signal, AbortSignal.timeout(235000)])
          : write?.action === 'chatVideo'
            ? AbortSignal.any([
                signal,
                AbortSignal.timeout(write.mode === 'quick' ? 164000 : 360000),
              ])
            : write?.action === 'organizeHandout' || write?.action === 'proposePaper'
              ? AbortSignal.any([signal, AbortSignal.timeout(155_000)])
              : AbortSignal.timeout(90_000);
      return write
        ? browserRequest(path, {
            signal: timeout,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : browserRequest(path + '?' + new URLSearchParams(query), { signal: timeout });
    }
    const { invoke } = await import('@tauri-apps/api/core');
    const syntaraToken = await resolveNativePlatformToken();
    if (!syntaraToken) throw Error('请先登录');
    signal.throwIfAborted();
    const result = await invoke<T>(
      write ? 'native_sync_workspace_file' : 'native_get_workspace_files',
      {
        request: write
          ? { syntaraToken, requestId: crypto.randomUUID(), payload }
          : { syntaraToken, query },
      },
    );
    return unwrapPlatformEnvelope(result);
  }
  return {
    grade: (input) => request(undefined, input),
    video: (input) => request(undefined, { ...input, action: 'chatVideo' }),
    propose: (input) => request(undefined, { action: 'proposePaper', request: input }),
    prepare: (dataBase64) => request(undefined, { action: 'prepareSlides', dataBase64 }),
    organize: (batch) => request(undefined, { action: 'organizeHandout', batch }),
    list: () => request(),
    download: (ref) => request(ref),
    write: (payload) => request(undefined, payload),
    editDirectory: (payload) => request(undefined, payload),
    visibility: (visible) => request(undefined, { action: 'setTeacherHandoutsVisible', visible }),
  };
}

export async function requestChatVideo(scope: string, input: VideoInput, signal: AbortSignal) {
  const [accountId, courseId] = JSON.parse(scope);
  if (!accountId || !courseId) throw Error('请登录后再生成视频。');
  const result = await connection({ accountId, courseId }, signal).video(input);
  signal.throwIfAborted();
  if (!result?.dataBase64 || result.dataBase64.length > 13e6) throw Error('视频数据不完整。');
  const bytes = Uint8Array.from(atob(result.dataBase64), (c) => c.charCodeAt(0));
  if (String.fromCharCode(...bytes.slice(4, 8)) !== 'ftyp') throw Error('视频格式无效。');
  return { blob: new Blob([bytes], { type: 'video/mp4' }), title: result.title };
}

export function paperPlanner(scope: string, signal: AbortSignal) {
  const [accountId, courseId] = JSON.parse(scope);
  return connection({ accountId, courseId }, signal).propose;
}

export function handoutPlanner(scope: string, signal: AbortSignal) {
  const [accountId, courseId] = JSON.parse(scope);
  return connection({ accountId, courseId }, signal).organize;
}

export async function prepareSlides(
  scope: string,
  file: File,
  ai: import('./handout-ai').OrganizeOptions,
) {
  const [accountId, courseId] = JSON.parse(scope);
  ai.progress('正在转换 PPTX 并读取幻灯片、公式和图表…');
  const result = await connection({ accountId, courseId }, ai.signal).prepare(
    base64(await file.arrayBuffer()),
  );
  ai.signal.throwIfAborted();
  const pdf = Uint8Array.from(atob(result.dataBase64), (c) => c.charCodeAt(0));
  ai.slidePlan = result.plan;
  return new File([pdf], file.name.replace(/\.pptx$/i, '.pdf'), { type: 'application/pdf' });
}

function base64(bytes: ArrayBuffer) {
  const array = new Uint8Array(bytes);
  const text: string[] = [];
  for (let i = 0; i < array.length; i += 16384)
    text.push(String.fromCharCode(...array.subarray(i, i + 16384)));
  return btoa(text.join(''));
}

function database(ref: Ref) {
  return ref.bucket === 'chat' ? temporaryDB : workspaceDB;
}
function table(ref: Ref) {
  return ref.bucket === 'folder' ? 'directories' : 'files';
}
function details(row?: Local): Details | undefined {
  if (!row) return;
  const { scope: _scope, id: _id, accessRevoked: _revoked, ...rest } = row;
  return rest;
}
const key = ({ bucket, id }: Ref) => bucket + ':' + id;

async function localIndex(db: Dexie, scope: string) {
  const tables = db === workspaceDB ? ['files', 'directories'] : ['files'];
  return db.transaction('r', [...tables, 'cloud'], async () => {
    const entries = new Map<string, SyncEntry>();
    for (const name of tables) {
      const rows = await db.table<Local>(name).where('scope').equals(scope).toArray();
      for (const row of rows) {
        const entry: SyncEntry = {
          id: row.id,
          local: details(row),
          bucket:
            name === 'directories'
              ? 'folder'
              : db === temporaryDB
                ? 'chat'
                : row.sharedHandout
                  ? 'handout'
                  : 'file',
        };
        entries.set(key(entry), entry);
      }
    }
    for (const stamp of await db.table<SyncStamp>('cloud').where('scope').equals(scope).toArray()) {
      const k = key(stamp);
      entries.set(k, { ...entries.get(k), id: stamp.id, bucket: stamp.bucket, stamp });
    }
    return entries;
  });
}

function serverMetadata({ bucket, local }: SyncEntry): Details {
  if (!local) throw Error('文件已删除');
  if (bucket === 'file' || bucket === 'handout') {
    const handout = local.localHandout && local.folder === '讲义';
    const folder = handout
      ? '讲义'
      : String(local.folder).startsWith('local:')
        ? local.folder
        : '笔记';
    return { ...local, folder, kind: local.kind ?? 'doc' };
  }
  if (bucket === 'folder')
    return { ...local, parent: String(local.parent).startsWith('local:') ? local.parent : '笔记' };
  return local;
}

async function localBytes(scope: string, entry: SyncEntry) {
  if (entry.bucket === 'folder') return new ArrayBuffer(0);
  const db = database(entry);
  const id = [scope, entry.id];
  return db.transaction('r', ['files', 'content'], async () => {
    const file = await db.table('files').get(id);
    if (!file || signature(details(file)) !== signature(entry.local)) throw Error('版本已变更');
    const body = await db.table('content').get(id);
    if (!body && entry.local?.kind === 'lecture') return new ArrayBuffer(0);
    if (!body) throw Error('本机缺少文件原件');
    return body.bytes as ArrayBuffer;
  });
}

async function install(
  scope: string,
  entry: SyncEntry,
  next: RemoteFile | null,
  download?: ArrayBuffer,
  duplicate?: ArrayBuffer,
) {
  const db = database(entry);
  const { bucket, id } = entry;
  const rows = db.table<Local>(table(entry));
  const content = db.table('content');
  const stamps = db.table<SyncStamp>('cloud');
  const stampId = [scope, bucket, id];
  const clearHistory = db === workspaceDB && bucket === 'file' && next?.deleted;
  return db.transaction(
    'rw',
    [rows, content, stamps, ...(clearHistory ? [db.table('changes'), db.table('backups')] : [])],
    async () => {
      const stored = await stamps.get(stampId);
      if (stored?.revision !== entry.stamp?.revision) throw Error('同步版本已变更');
      const local = await rows.get([scope, id]);
      if (signature(details(local)) !== signature(entry.local)) throw Error('本机文件已变更');
      // Keep the student's unsynced bytes before applying the other device's newer
      // version or deletion. Never publish a conflict copy to the whole course.
      if (duplicate && local) {
        const copyId = (bucket === 'folder' ? 'local:' : '') + crypto.randomUUID();
        const copy: Local = { ...local, id: copyId, name: '冲突副本 · ' + local.name };
        if (bucket === 'handout') {
          delete copy.sharedHandout;
          delete copy.draft;
          delete copy.teacherHandout;
          delete copy.templated;
          delete copy.activities;
          delete copy.localHandout;
          copy.folder = '笔记';
        }
        await rows.add(copy);
        if (bucket !== 'folder') await content.add({ scope, id: copyId, bytes: duplicate });
      }
      if (!next) {
        // Teacher rights were revoked before a newly created handout ever reached
        // the course. Keep the private copy above, without inventing a remote revision.
        if (!duplicate || bucket !== 'handout' || stored) throw Error('文件版本不匹配');
        await rows.delete([scope, id]);
        await content.delete([scope, id]);
        return;
      }
      if (next.deleted) {
        if (clearHistory) await forgetFileHistory(scope, id);
        if (local) await rows.delete([scope, id]);
        if (bucket !== 'folder') await content.delete([scope, id]);
      } else {
        await rows.put({ ...next.metadata, scope, id });
        if (bucket !== 'folder') {
          if (!download) throw Error('缺少下载文件');
          await content.put({ scope, id, bytes: download });
        }
      }
      await stamps.put({
        scope,
        bucket,
        id,
        revision: next.revision,
        local: next.deleted ? null : signature(next.metadata),
      });
    },
  );
}

async function acknowledge(scope: string, entry: SyncEntry, item: RemoteFile) {
  if (key(entry) !== key(item) || item.revision < 1) throw Error('同步记录不匹配');
  const db = database(entry);
  const stamps = db.table<SyncStamp>('cloud');
  await db.transaction('rw', stamps, async () => {
    const { bucket, id } = entry;
    const old = await stamps.get([scope, bucket, id]);
    if (old && old.revision >= item.revision) return;
    // Stamp the version we actually sent. A local write during the request will
    // therefore still differ from the stamp on the next pass.
    await stamps.put({ scope, bucket, id, revision: item.revision, local: signature(entry.local) });
  });
}

async function reconcile(scope: string, entry: SyncEntry, cloud: Cloud, canManage: boolean) {
  const { bucket, id, remote } = entry;
  const ref = { bucket, id };
  let plan = planChange(entry, canManage);
  // Older chat records linked a deck without caching its body. When the original
  // deck is opened we can finally upload its bytes, even if updatedAt didn't change.
  if (
    plan === 'skip' &&
    bucket === 'chat' &&
    entry.local?.kind === 'lecture' &&
    remote?.size === 0 &&
    !remote.deleted &&
    (await localBytes(scope, entry)).byteLength
  ) {
    plan = 'push';
  }
  if (plan === 'skip') return false;
  if (plan === 'retry') throw Error('云端版本暂不可用');
  if (plan === 'keep-private') {
    await install(scope, entry, null, undefined, await localBytes(scope, entry));
    return true;
  }
  if (plan === 'create' || plan === 'push' || plan === 'delete') {
    const body: Write = { ...ref, expectedRevision: remote?.revision ?? 0 };
    if (plan === 'delete') body.deleted = true;
    else {
      body.metadata = serverMetadata(entry);
      if (plan === 'create' && bucket === 'handout' && !body.metadata.draft)
        body.destination = body.metadata.teacherHandout ? 'teacher' : 'student';
      const bytes = await localBytes(scope, entry);
      if (bytes.byteLength > MAX_CLOUD_FILE_BYTES) throw Error('超出云端文件大小上限');
      body.dataBase64 = base64(bytes);
    }
    const { item } = await cloud.write(body);
    await acknowledge(scope, entry, item);
    return false;
  }
  if (!remote) throw Error('云端记录缺失');
  let duplicate: ArrayBuffer | undefined;
  if (plan === 'conflict') {
    duplicate = await localBytes(scope, entry);
    // Lost acknowledgement after a successful POST or a prior local-only copy.
    if (
      !remote.deleted &&
      signature(serverMetadata(entry)) === signature(remote.metadata) &&
      (bucket === 'folder' || (await fileDigest(duplicate)) === remote.sha256)
    ) {
      await acknowledge(scope, entry, remote);
      return false;
    }
  }
  let bytes: ArrayBuffer | undefined;
  if (!remote.deleted && bucket !== 'folder') {
    const { item, dataBase64 } = await cloud.download(ref);
    if (key(item) !== key(entry) || item.revision !== remote.revision || item.deleted)
      throw Error('云端版本已变更');
    const text = atob(dataBase64);
    const array = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) array[i] = text.charCodeAt(i);
    bytes = array.buffer;
    if (bytes.byteLength !== remote.size || (await fileDigest(bytes)) !== remote.sha256)
      throw Error('校验文件失败');
  }
  await install(scope, entry, remote, bytes, duplicate);
  return !!duplicate;
}

// Publish only the acknowledged snapshot. A stale confirmation must never
// release a different version, even if another tab has since saved the file.
export async function saveDirectory(
  scope: string,
  expectedRevision: number,
  entries: Directory['entries'],
) {
  const [accountId, courseId] = JSON.parse(scope);
  return connection({ accountId, courseId }, new AbortController().signal)
    .editDirectory({ action: 'handoutDirectory', expectedRevision, entries })
    .catch(() => {
      throw new WorkspaceError('无法保存讲义目录，请同步后重试。');
    });
}

export async function transferHandout(
  scope: string,
  file: WorkspaceRecord,
  folder: HandoutFolder,
  name: string,
  copyId?: string,
) {
  const [accountId, courseId] = JSON.parse(scope);
  const destination = folder === '草稿' ? 'draft' : folder === '老师讲义' ? 'teacher' : 'student';
  const db = workspaceDB;
  const source = [scope, file.id];
  const stampKey = [scope, 'handout', file.id];
  const stamp = await db.table<SyncStamp>('cloud').get(stampKey);
  const row = await db.table<Local>('files').get(source);
  if (!row || row.savedAt !== file.savedAt || !stamp || stamp.local !== signature(details(row)))
    throw new WorkspaceError('请等讲义同步完成后重试。');
  const cloud = connection({ accountId, courseId }, new AbortController().signal);
  const { item } = await cloud
    .write({
      action: 'transferHandout',
      bucket: 'handout',
      id: file.id,
      expectedRevision: stamp.revision,
      copyId,
      destination,
      name,
    })
    .catch(() => {
      throw new WorkspaceError('未能确认讲义操作，请同步后检查。');
    });
  if (
    item.id !== (copyId ?? file.id) ||
    item.bucket !== 'handout' ||
    item.deleted ||
    item.metadata.name !== name ||
    !!item.metadata.draft !== (destination === 'draft') ||
    !!item.metadata.teacherHandout !== (destination === 'teacher')
  )
    throw new WorkspaceError('请同步后确认讲义状态。');
  await db.transaction('rw', ['files', 'content', 'cloud'], async () => {
    const current = await db.table<Local>('files').get(source);
    const data = await db.table('content').get(source);
    if (
      !data ||
      signature(details(current)) !== stamp.local ||
      (await db.table('cloud').get(stampKey))?.revision !== stamp.revision
    )
      return;
    if (copyId) {
      if (await db.table('files').get([scope, copyId])) return;
      await db.table('content').put({ ...data, id: copyId });
    }
    await db.table('files').put({ ...item.metadata, scope, id: item.id });
    await db.table('cloud').put({
      scope,
      bucket: 'handout',
      id: item.id,
      revision: item.revision,
      local: signature(item.metadata),
    });
  });
}

export async function setTeacherHandoutsVisible(scope: string, visible: boolean) {
  const [accountId, courseId] = JSON.parse(scope);
  const cloud = connection({ accountId, courseId }, new AbortController().signal);
  const result = await cloud.visibility(visible).catch(() => null);
  if (result?.teacherHandoutsVisible !== visible)
    throw new WorkspaceError('未能确认老师讲义的可见性，请刷新后重试。');
}

export async function syncWorkspaceOnce(
  scope: string,
  cloud: Cloud,
  onPermission: Permissions,
  signal: AbortSignal,
) {
  const { items, canManageHandouts, teacherHandoutsVisible, directory } = await cloud
    .list()
    .catch((error) => {
      if (!signal.aborted) {
        setTeacherFolderAccess(scope, false);
        onPermission(false, false);
      }
      throw error;
    });
  signal.throwIfAborted();
  setTeacherFolderAccess(scope, canManageHandouts === true || teacherHandoutsVisible === true);
  if (directory) installDirectory(scope, directory);
  onPermission(canManageHandouts === true, teacherHandoutsVisible === true);
  const entries = await localIndex(workspaceDB, scope);
  for (const [k, row] of await localIndex(temporaryDB, scope)) entries.set(k, row);
  for (const remote of items) {
    const k = key(remote);
    entries.set(k, { ...entries.get(k), bucket: remote.bucket, id: remote.id, remote });
  }
  // A previously public handout can move back to drafts or a hidden folder.
  // Preserve cached bytes and the sync stamp without sending a deletion or edit.
  await workspaceDB.transaction('rw', ['files'], async () => {
    const files = workspaceDB.table('files');
    const allowed = new Set(
      items.filter((item) => item.bucket === 'handout' && !item.deleted).map((item) => item.id),
    );
    for (const row of await files.where('scope').equals(scope).toArray()) {
      if (!row.sharedHandout) continue;
      const revoked = !canManageHandouts && !allowed.has(row.id);
      if (!!row.accessRevoked !== revoked)
        await files.update([scope, row.id], { accessRevoked: revoked || undefined });
    }
  });
  let failed = 0;
  let conflicts = 0;
  // Keep memory bounded for large courses. Continue past a broken file so an
  // oversized or unreadable upload can't prevent all other notes from syncing.
  for (const entry of entries.values()) {
    signal.throwIfAborted();
    try {
      if (await reconcile(scope, entry, cloud, canManageHandouts === true)) conflicts++;
    } catch {
      failed++;
    }
  }
  // A concurrent device can delete a formerly empty folder just as this device saves
  // a new note inside it. Rehome children only for explicit server tombstones.
  const removed = new Set(
    items.filter((row) => row.bucket === 'folder' && row.deleted).map((row) => row.id),
  );
  if (removed.size && !signal.aborted) {
    await workspaceDB.transaction('rw', ['directories', 'files'], async () => {
      for (const [table, field] of [
        ['directories', 'parent'],
        ['files', 'folder'],
      ]) {
        await workspaceDB
          .table(table)
          .where('scope')
          .equals(scope)
          .filter((row) => removed.has(row[field]))
          .modify({ [field]: '笔记' });
      }
    });
  }
  return { failed, conflicts };
}

export function enableWorkspaceSync(
  scope: string,
  onStatus: (message: string) => void,
  onPermission: Permissions,
) {
  const [accountId, courseId] = JSON.parse(scope);
  onPermission(false, false);
  if (!platformAvailable() || !accountId || !courseId) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  const cloud = connection({ accountId, courseId }, signal);
  let timer: number | undefined;
  let running = false;
  let queued = false;
  let retry = 2000;
  function schedule(delay = 400) {
    if (signal.aborted) return;
    if (running) {
      queued = true;
      return;
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(run, delay);
  }
  async function run() {
    running = true;
    queued = false;
    let delay = 60_000;
    try {
      const result = await syncWorkspaceOnce(scope, cloud, onPermission, signal);
      if (signal.aborted) return;
      if (result.failed) {
        onStatus(result.failed + ' 项尚未同步，已保留本机版本，将自动重试。');
        delay = retry;
      } else {
        onStatus(result.conflicts ? '另一台设备也有改动，已保留冲突副本。' : '');
        retry = 2000;
      }
    } catch {
      if (signal.aborted) return;
      onStatus('暂时无法连接工作空间，已保留本机文件，将自动重试。');
      delay = retry;
    } finally {
      running = false;
      if (delay === retry) retry = Math.min(60_000, retry * 2);
      schedule(queued ? 400 : delay);
    }
  }
  const changed = () => schedule();
  const visible = () => {
    if (!document.hidden) schedule();
  };
  const subscriptions = [workspaceDB, temporaryDB].map((db) =>
    liveQuery(() =>
      Promise.all(
        (db === workspaceDB ? ['files', 'directories'] : ['files']).map((name) =>
          db.table(name).where('scope').equals(scope).toArray(),
        ),
      ),
    ).subscribe({ next: changed, error: changed }),
  );
  window.addEventListener('online', changed);
  document.addEventListener('visibilitychange', visible);
  schedule(0);
  return () => {
    controller.abort();
    setTeacherFolderAccess(scope, false);
    window.clearTimeout(timer);
    for (const sub of subscriptions) sub.unsubscribe();
    window.removeEventListener('online', changed);
    document.removeEventListener('visibilitychange', visible);
  };
}
