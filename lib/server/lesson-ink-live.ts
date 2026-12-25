import { randomUUID } from 'node:crypto';

// Short-lived, per-process preview only. The revisioned workspace file remains
// authoritative after a missed packet, a restart or a change of instance.
type Peer = { owner: string; key: string; send: (data: Uint8Array) => void };
const peers = new Map<string, Peer>();
const encoder = new TextEncoder();
const packet = (value: unknown) => encoder.encode('data: ' + JSON.stringify(value) + '\n\n');

function presence(key: string) {
  const room = [...peers.values()].filter((p) => p.key === key);
  const data = packet({ peers: room.length - 1 });
  for (const peer of room) peer.send(data);
}

export function openInkStream(owner: string, key: string, signal: AbortSignal) {
  const session = randomUUID();
  let stop: () => void;
  const stream = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        const heartbeat = setInterval(() => send(packet({ ping: true })), 12000);
        const expiry = setTimeout(() => stop(), 120000);
        stop = () => {
          if (!peers.delete(session)) return;
          signal.removeEventListener('abort', stop);
          clearInterval(heartbeat);
          clearTimeout(expiry);
          try {
            controller.close();
          } catch {
            /* already cancelled by the browser */
          }
          presence(key);
        };
        function send(data: Uint8Array) {
          if (!peers.has(session)) return;
          if ((controller.desiredSize ?? 0) < 1) return stop();
          controller.enqueue(data);
        }
        peers.set(session, { owner, key, send });
        if (signal.aborted) return stop();
        signal.addEventListener('abort', stop, { once: true });
        send(packet({ session }));
        presence(key);
      },
      cancel() {
        stop();
      },
    },
    { highWaterMark: 16 },
  );
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
      'Content-Encoding': 'identity',
    },
  });
}

export function broadcastInk(key: string, except: string | undefined, event: unknown) {
  let data: Uint8Array | undefined;
  for (const [id, peer] of peers) {
    if (id !== except && peer.key === key) peer.send((data ??= packet(event)));
  }
}

export function previewInk(owner: string, session: string, mark: unknown) {
  const sender = peers.get(session);
  if (!sender || sender.owner !== owner) return false;
  broadcastInk(sender.key, session, { mark });
  return true;
}
