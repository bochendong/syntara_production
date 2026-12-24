import Dexie, { liveQuery } from 'dexie';
import { browserAccountId, browserApp, stagingPreview } from './browser-runtime';
import { browserRequest } from './browser-platform';
import { inkDifference, lessonInkIdentity, mergeInkPages } from './lesson-ink-state';
import type { Mark, NotePage } from './paper-ink';

export const inkDB = new Dexie('syntara-paper-ink-v1');
inkDB.version(1).stores({ marks: 'id,scope' });
inkDB.version(2).stores({ checkpoints: 'scope' });
export const inkMarks = inkDB.table<Mark, string>('marks');
type Checkpoint = { scope: string; revision: number; ids: string[]; pages: string[] };
const checkpoints = inkDB.table<Checkpoint, string>('checkpoints');
const pageDB = new Dexie('syntara-paper-pages-v1');
pageDB.version(1).stores({ pages: 'scope' });
export const inkPages = pageDB.table<{ scope: string; notes: NotePage[] }, string>('pages');
type RemoteMark = Omit<Mark, 'scope' | 'title'>;
type Reply = { revision: number; snapshot?: { marks: RemoteMark[]; notes: NotePage[] } };
const keys = (scope: string) => inkMarks.where('scope').equals(scope).primaryKeys();

async function exchange(
  scope: string,
  title: string,
  identity: NonNullable<ReturnType<typeof lessonInkIdentity>>,
) {
  const notes = (await inkPages.get(scope))?.notes ?? [];
  const pages = notes.map((n) => n.id);
  const { base, ids, add, remove } = await inkDB.transaction(
    'r',
    inkMarks,
    checkpoints,
    async () => {
      const base = (await checkpoints.get(scope)) ?? { scope, revision: 0, ids: [], pages: [] };
      const ids = await keys(scope);
      const delta = inkDifference(base.ids, base.ids, ids);
      const rows = await inkMarks.bulkGet(delta.add);
      const add = rows.map((row) => {
        if (!row || row.scope !== scope) throw Error('笔迹已变化');
        const { scope: _scope, title: _title, ...mark } = row;
        return mark;
      });
      return { base, ids, add, remove: delta.remove };
    },
  );
  if (identity.accountId !== browserAccountId()) throw Error('账号已切换');
  const response = await browserRequest<Reply>('/api/native/v1/workspace-files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      ...identity,
      action: 'syncLessonInk',
      expectedRevision: base.revision,
      add,
      remove,
      notes:
        pages.length !== base.pages.length || pages.some((id, i) => id !== base.pages[i])
          ? notes
          : undefined,
    }),
  });
  const { revision, snapshot } = response;
  if (
    !Number.isSafeInteger(revision) ||
    revision < base.revision ||
    identity.accountId !== browserAccountId()
  )
    throw Error('请重新同步');
  if (revision === base.revision) return false;
  if (snapshot) {
    await pageDB.transaction('rw', inkPages, async () => {
      const local = (await inkPages.get(scope))?.notes ?? [];
      const merged = mergeInkPages(snapshot.notes, local);
      if (merged.length !== local.length || merged.some((n, i) => n.id !== local[i].id))
        await inkPages.put({ scope, notes: merged });
    });
  }
  return inkDB.transaction('rw', inkMarks, checkpoints, async () => {
    // A second tab may already have applied a newer revision during the request.
    if (((await checkpoints.get(scope))?.revision ?? 0) !== base.revision) return true;
    if (!snapshot) {
      await checkpoints.put({ scope, revision, ids, pages });
      return false;
    }
    const remoteIds = snapshot.marks.map((m) => m.id);
    const delta = inkDifference(base.ids, await keys(scope), remoteIds);
    const want = new Set(delta.add);
    await inkMarks.bulkDelete(delta.remove);
    // bulkAdd, never overwrite an ID that belongs to another account or lesson.
    await inkMarks.bulkAdd(
      snapshot.marks.filter((m) => want.has(m.id)).map((m) => ({ ...m, scope, title })),
    );
    await checkpoints.put({
      scope,
      revision,
      ids: remoteIds,
      pages: snapshot.notes.map((n) => n.id),
    });
    return true;
  });
}

export function watchLessonInk(scope: string, title: string, status: (label: string) => void) {
  const identity = lessonInkIdentity(scope);
  if (!identity || !browserApp || stagingPreview) return;
  let timer: number | undefined;
  let running = false,
    queued = false,
    closed = false;
  let delay = 2000;
  let pendingSince = 0;
  function schedule(ms: number) {
    if (closed) return;
    if (running) {
      queued = true;
      return;
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(run, ms);
  }
  async function run() {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    queued = false;
    pendingSince = 0;
    let next = 15000;
    try {
      const retry = await exchange(scope, title, identity!);
      if (!closed && !queued && !retry) status('个人批注已同步');
      if (retry) next = 100;
      delay = 2000;
    } catch {
      if (!closed) status('批注仅存本机，待同步');
      next = delay;
      delay = Math.min(delay * 2, 60000);
    } finally {
      running = false;
      if (!closed && (!document.hidden || queued)) schedule(queued ? 500 : next);
    }
  }
  let first = true;
  const subscription = liveQuery(() => Promise.all([keys(scope), inkPages.get(scope)])).subscribe({
    next: () => {
      status(first ? '正在同步批注…' : '批注待同步');
      // Keep batching as the pen moves, but don't wait indefinitely for a pause.
      pendingSince ||= Date.now();
      schedule(first ? 0 : Math.max(0, Math.min(600, pendingSince + 3000 - Date.now())));
      first = false;
    },
    error: () => status('批注同步失败'),
  });
  const refresh = () => schedule(0);
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
  return () => {
    subscription.unsubscribe();
    window.removeEventListener('online', refresh);
    document.removeEventListener('visibilitychange', refresh);
    closed = true;
    window.clearTimeout(timer);
    if (!first && !running) void run();
  };
}
