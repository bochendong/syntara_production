import { browserAccountId, browserApp, stagingPreview } from './browser-runtime';
import { browserRequest } from './browser-platform';
import { connectInk, LiveInk, type InkChange, type RemoteMark } from './lesson-ink-live';
import type { InkEdit, Mark } from './paper-ink';

export type WordBase = {
  workspace: string;
  id: string;
  version: number;
  embedded?: Mark[];
  anchors?: string[];
  body?: (message: unknown) => void;
};

type Reply = { revision: number; snapshot?: { marks: RemoteMark[]; removed?: string[] } };
type Edit = { add: Mark[]; remove: string[] };

// DOCX deliberately strips private stroke IDs. Within an immutable file version
// the drawing order on each page identifies an embedded stroke on both devices.
function wordStrokeMap(base: WordBase) {
  const send = new Map<string, string>(),
    receive = new Map<string, string>();
  const positions = new Map<number, number>();
  for (const mark of base.embedded ?? []) {
    const page = mark.page;
    if (!page) continue;
    const index = (positions.get(page) ?? 0) + 1;
    positions.set(page, index);
    const wire =
      page.toString(16).padStart(8, '0') +
      '-0000-4000-8000-' +
      index.toString(16).padStart(12, '0');
    send.set(mark.id, wire);
    receive.set(wire, mark.id);
  }
  return { send, receive };
}

export function wordChannel(base: WordBase) {
  if (!browserApp || stagingPreview || base.id.startsWith('handout:')) return;
  const [accountId, courseId] = JSON.parse(base.workspace);
  if (!accountId || !courseId || browserAccountId() !== accountId) return;
  const identity = { accountId, courseId, id: base.id, version: base.version, audience: 'word' };
  const live = new LiveInk();
  const ids = wordStrokeMap(base);
  const localId = (id: string) => ids.receive.get(id) ?? id;
  const wireId = (id: string) => ids.send.get(id) ?? id;
  const pageOf = new Map(base.anchors?.map((anchor, i) => [anchor, i + 1]));
  function page(anchor: string) {
    return pageOf.get(anchor) ?? (anchor.startsWith('word:') ? Number(anchor.slice(5)) : undefined);
  }
  const pending = new Map<string, Mark | null>();
  let revision = 0;
  let wake: (() => void) | undefined;
  const wireAnchor = (mark: Mark) => {
    const n = page(mark.anchor);
    if (mark.frame !== undefined) return;
    if (!n) return mark.anchor.startsWith('word-added:') ? mark : undefined;
    return { ...mark, page: n, anchor: 'word:' + n };
  };
  const localAnchor = (mark: RemoteMark): Mark => ({
    ...mark,
    scope: '',
    id: localId(mark.id),
    anchor: base.anchors?.[Number(mark.anchor.slice(5)) - 1] ?? mark.anchor,
  });
  live.encode = wireAnchor;
  live.decode = localAnchor;

  function edit(change: InkEdit) {
    for (const m of change.remove)
      if (page(m.anchor) || m.anchor.startsWith('word-added:')) pending.set(wireId(m.id), null);
    for (const m of change.add) {
      const mark = wireAnchor(m);
      if (mark) pending.set(wireId(m.id), mark);
    }
    if (pending.size) wake?.();
  }

  function watch(apply: (edit: Edit) => void, status: (s: string) => void) {
    let closed = false,
      working = false,
      queued = false,
      peers = 0;
    let timer: number | undefined;
    let backoff = 500;
    function report() {
      if (!closed) status(peers ? '实时同步中' : '');
    }
    function merge(change: InkChange) {
      // Local edits made during the request win for those IDs only.
      const remove = change.remove.filter((id) => !pending.has(id)).map(localId);
      const add = change.add.filter((m) => !pending.has(m.id)).map(localAnchor);
      if (!closed && (remove.length || add.length)) apply({ remove, add });
    }
    function schedule(ms: number) {
      if (closed) return;
      if (working) {
        queued = true;
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(run, ms);
    }
    status('');
    const stream = connectInk(
      identity,
      base.workspace,
      live,
      (n) => {
        peers = n;
        report();
      },
      async (next, change) => {
        if (closed) return;
        if (next && next <= revision) return;
        if (!next || !change || next !== revision + 1 || working) {
          schedule(0);
          return;
        }
        merge(change);
        revision = next;
      },
      base.body,
    );
    async function run() {
      if (closed || accountId !== browserAccountId()) return;
      working = true;
      queued = false;
      const expectedRevision = revision;
      const batch = new Map(pending);
      const add: RemoteMark[] = [],
        remove: string[] = [];
      for (const [id, m] of batch) {
        if (!m) {
          remove.push(id);
          continue;
        }
        const { scope: _scope, title: _title, ...mark } = m;
        add.push({ ...mark, id });
      }
      let delay = 15000;
      try {
        const reply = await browserRequest<Reply>('/api/native/v1/workspace-files', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            ...identity,
            action: 'syncLessonInk',
            session: stream.session(),
            expectedRevision,
            add,
            remove,
          }),
        });
        if (closed || accountId !== browserAccountId()) return;
        if (reply.snapshot) {
          merge({ add: reply.snapshot.marks, remove: reply.snapshot.removed ?? [] });
        } else {
          for (const [id, m] of batch) if (pending.get(id) === m) pending.delete(id);
        }
        revision = reply.revision;
        if (pending.size) queued = true;
        report();
        backoff = 500;
      } catch {
        if (!closed) status('实时连接中断');
        delay = backoff;
        backoff = Math.min(backoff * 2, 15000);
      } finally {
        working = false;
        if (!document.hidden || queued || pending.size) schedule(queued ? 0 : delay);
      }
    }
    wake = () => schedule(0);
    schedule(0);
    return () => {
      closed = true;
      wake = undefined;
      window.clearTimeout(timer);
      stream.close();
    };
  }
  return { live, edit, watch };
}
