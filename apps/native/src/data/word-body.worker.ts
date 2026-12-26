import {
  bootstrapSuperDocCollaborationWorker,
  type SuperDocCollaborationProviderFactory,
} from 'superdoc/collaboration-worker';
import { applyUpdate, encodeStateAsUpdate, mergeUpdates } from 'yjs';

type Options = { accountId: string; courseId: string; id: string; version: number; client: string };
type Reply = {
  revision: number;
  create?: boolean;
  retry?: boolean;
  compact?: boolean;
  dirty?: boolean;
  accepted?: boolean;
  snapshot?: string;
  updates?: string[];
};

function encode(bytes: Uint8Array) {
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}
function decode(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

// SuperDoc owns the Y.Doc on this worker. Network, encoding and checkpointing
// stay off the input/layout thread. Only this editor's SSE feed is relayed here.
const provider: SuperDocCollaborationProviderFactory = ({ providerOptions }) => ({
  providerFamily: 'y-websocket',
  attach({ ydoc, onSynced, onScopeChange, onDegraded, onFailed }) {
    const identity = providerOptions as Options;
    const bus = new BroadcastChannel(identity.client);
    const remote = Symbol('remote');
    const pages = ydoc.getMap<string>('syntara-paper');
    const publishPages = () => bus.postMessage({ pages: pages.toJSON() });
    let revision = 0,
      connected = false,
      closed = false,
      running = false,
      queued = false,
      checkpoint = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const pending: Uint8Array[] = [];
    let nextVersion = identity.version;
    let restored = false;
    let visible = true,
      ready = false;
    function schedule(delay: number) {
      if (closed) return;
      if (running) {
        queued = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    }
    function changed(update: Uint8Array, origin: unknown) {
      if (origin === remote || closed) return;
      pending.push(update);
      if (pending.length === 1) schedule(125);
    }
    function receive(updates: string[]) {
      if (!updates.length) return;
      applyUpdate(ydoc, mergeUpdates(updates.map(decode)), remote);
    }
    bus.onmessage = ({ data }) => {
      if (data.page) {
        if (!pages.has(data.page)) pages.set(data.page, data.paper);
      } else if (data.ready) {
        ready = true;
        if (restored) bus.postMessage({ restored: true });
        publishPages();
        if (pending.length || checkpoint) schedule(0);
      } else if (data.version !== undefined) {
        visible = data.visible;
        nextVersion = data.version;
        if (visible || nextVersion !== identity.version) schedule(0);
      } else if (data.refresh) schedule(0);
      else if (data.word) {
        const event = data.word;
        if (event.client === identity.client || event.revision <= revision) return;
        if (!running && connected && event.revision === revision + 1 && event.update) {
          receive([event.update]);
          revision = event.revision;
        } else schedule(0);
      }
    };
    async function run() {
      if (closed || (connected && !ready)) return;
      running = true;
      queued = false;
      if (nextVersion !== identity.version) {
        // The saved file contains the paper backgrounds. A newly opened
        // peer numbers these pages as originals, just like embedded ink.
        pages.clear();
        identity.version = nextVersion;
        revision = 0;
        checkpoint = true;
      }
      const count = pending.length;
      const sending = revision > 0 && (count > 0 || checkpoint);
      let delay = 15000;
      try {
        const update = sending
          ? encode(checkpoint ? encodeStateAsUpdate(ydoc) : mergeUpdates(pending.slice(0, count)))
          : undefined;
        const response = await fetch('/api/native/v1/workspace-files', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
          headers: { 'Content-Type': 'application/json', 'X-Syntara-User': identity.accountId },
          body: JSON.stringify({
            ...identity,
            action: 'syncWordBody',
            audience: 'word',
            expectedRevision: revision,
            update,
            checkpoint: sending && checkpoint,
          }),
        });
        if (closed || identity.version !== nextVersion) return;
        if (!response.ok) throw Error(String(response.status));
        const body = await response.json();
        if (closed || identity.version !== nextVersion) return;
        const result: Reply = body.data ?? body;
        if (result.retry) {
          delay = 250;
          return;
        }
        if (!result.revision) throw Error('missing revision');
        if (result.accepted) {
          pending.splice(0, count);
          checkpoint = false;
        } else if (result.compact) checkpoint = true;
        else if (result.create) checkpoint = true;
        else {
          if (!revision && connected) throw Error('version changed');
          receive([...(result.snapshot ? [result.snapshot] : []), ...(result.updates ?? [])]);
        }
        revision = result.revision;
        if (!connected || failures) {
          if (!connected) restored = !!result.dirty;
          connected = true;
          failures = 0;
          onScopeChange('read-write');
          onSynced();
          bus.postMessage({ status: '' });
        }
        if (pending.length || (checkpoint && ready)) delay = 50;
      } catch {
        if (closed) return;
        failures++;
        delay = Math.min(15000, 400 * 2 ** failures);
        if (!connected && failures >= 3) {
          onFailed({ detail: 'workspace-unavailable' });
          return close();
        }
        if (connected && failures === 1) {
          onDegraded();
          bus.postMessage({ status: '正文同步中断' });
        }
      } finally {
        running = false;
        if (visible || queued || pending.length || !connected) schedule(queued ? 60 : delay);
      }
    }
    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      pages.unobserve(publishPages);
      ydoc.off('update', changed);
      bus.close();
    }
    pages.observe(publishPages);
    ydoc.on('update', changed);
    schedule(0);
    return { disconnect: close, destroy: close };
  },
});
bootstrapSuperDocCollaborationWorker({ providerAdapters: { syntara: provider } });
