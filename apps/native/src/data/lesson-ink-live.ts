import { browserFetch } from './browser-platform';
import { browserAccountId } from './browser-runtime';
import type { lessonInkIdentity } from './lesson-ink-state';
import type { Mark, NotePage } from './paper-ink';

type Identity = NonNullable<ReturnType<typeof lessonInkIdentity>>;
export type RemoteMark = Omit<Mark, 'scope' | 'title'>;
export type InkChange = { add: RemoteMark[]; remove: string[]; notes?: NotePage[] };
type Message = {
  session?: string;
  peers?: number;
  mark?: RemoteMark;
  revision?: number;
  change?: InkChange;
  word?: { revision: number; update?: string; client: string };
};

// Kept outside React state so each sample only repaints the receiving sheet.
// A preview must never enter local history, erasing or the upload queue.
export class LiveInk {
  send?: (mark: Mark) => void;
  encode?: (mark: Mark) => Mark | undefined;
  decode?: (mark: RemoteMark) => Mark;
  listeners = new Set<(mark?: Mark) => void>();
  receive(mark?: Mark) {
    for (const listener of this.listeners) listener(mark);
  }
}

const endpoint = '/api/native/v1/workspace-files';
const headers = { 'Content-Type': 'application/json' };
export function connectInk(
  identity: Identity,
  scope: string,
  live: LiveInk,
  presence: (peers: number) => void,
  refresh: (revision?: number, change?: InkChange) => Promise<void>,
  body?: (message: unknown) => void,
) {
  let connection: AbortController | undefined;
  let session: string | undefined;
  let retry: number | undefined;
  let backoff = 1000;
  function disconnect() {
    window.clearTimeout(retry);
    connection?.abort();
    connection = undefined;
    session = undefined;
    live.send = undefined;
    live.receive();
    presence(0);
  }

  async function connect() {
    if (document.hidden || identity.accountId !== browserAccountId() || connection) return;
    const controller = new AbortController();
    connection = controller;
    const { signal } = controller;
    let idle: number | undefined;
    let outgoing: number | undefined;
    let latest: Mark | undefined;
    let busy = false;
    let next = 0;
    // Send the latest path at most every 65 ms, with just one request in flight.
    // A slow connection drops intermediate samples, never the saved stroke.
    function queue(mark: Mark) {
      latest = live.encode ? live.encode(mark) : mark;
      if (!latest) return;
      if (!busy && outgoing === undefined)
        outgoing = window.setTimeout(flush, Math.max(0, next - performance.now()));
    }
    async function flush() {
      outgoing = undefined;
      if (
        !latest ||
        !session ||
        signal.aborted ||
        !live.send ||
        identity.accountId !== browserAccountId()
      )
        return;
      const { scope: _scope, title: _title, points, ...mark } = latest;
      latest = undefined;
      busy = true;
      next = performance.now() + 65;
      const samples =
        points.length <= 512
          ? points
          : Array.from(
              { length: 512 },
              (_, i) => points[Math.round((i * (points.length - 1)) / 511)],
            );
      try {
        const response = await browserFetch(endpoint, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify({
            action: 'previewLessonInk',
            session,
            mark: { ...mark, points: samples },
          }),
        });
        await response.text();
      } catch {
        controller.abort();
      } finally {
        busy = false;
        if (latest && !signal.aborted)
          outgoing = window.setTimeout(flush, Math.max(0, next - performance.now()));
      }
    }

    try {
      const response = await browserFetch(endpoint, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify({ ...identity, action: 'watchLessonInk' }),
      });
      if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream'))
        return;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!signal.aborted) {
        window.clearTimeout(idle);
        idle = window.setTimeout(() => controller.abort(), 30000);
        const { value, done } = await reader.read();
        if (done || signal.aborted || identity.accountId !== browserAccountId()) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop()!;
        for (const line of lines) {
          if (signal.aborted) return;
          if (!line.startsWith('data: ')) continue;
          const event: Message = JSON.parse(line.slice(6));
          if (event.session) {
            session = event.session;
            backoff = 1000;
            body?.({ refresh: true });
            await refresh();
          } else if (event.word) {
            body?.({ word: event.word });
          } else if (event.peers !== undefined) {
            live.send = event.peers > 0 ? queue : undefined;
            presence(event.peers);
          } else if (event.mark) {
            live.receive(live.decode ? live.decode(event.mark) : { ...event.mark, scope });
          } else if (event.revision) {
            await refresh(event.revision, event.change);
          }
        }
      }
    } catch {
      // The revision watcher keeps saving even when streaming isn't available.
    } finally {
      window.clearTimeout(idle);
      window.clearTimeout(outgoing);
      if (connection === controller) {
        const connected = !!session;
        disconnect();
        retry = window.setTimeout(connect, connected ? 250 : backoff);
        backoff = Math.min(30000, backoff * 2);
      }
    }
  }
  function resume() {
    disconnect();
    void connect();
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  void connect();
  return {
    session: () => session,
    close() {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      disconnect();
    },
  };
}
