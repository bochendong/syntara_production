import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from './generated-prisma';
import { requireWorkspaceAccess } from './workspace-files/access';
import { forbidden, invalid, WorkspaceApiError } from './workspace-files/errors';
import { identifier, scope } from './workspace-files/schema';
import { isPeerMessage, type PeerMessage } from '../../apps/native/src/lib/ink-feed';

const address = scope.extend({ action: z.literal('inkLive'), note: identifier });
const connection = address.extend({ device: z.uuid() });
const command = z.discriminatedUnion('op', [
  address.extend({ op: z.literal('join'), name: z.string().trim().min(1).max(40) }).strict(),
  connection.extend({ op: z.literal('leave') }).strict(),
  connection
    .extend({ op: z.literal('poll'), after: z.number().int().nonnegative().default(0) })
    .strict(),
  connection
    .extend({
      op: z.literal('send'),
      items: z
        .array(z.object({ to: z.uuid(), message: z.custom<PeerMessage>(isPeerMessage) }).strict())
        .min(1)
        .max(400),
    })
    .strict(),
]);

// Ephemeral, private notebook previews. The workspace save path remains authoritative.
// Connections must reach the same instance, as for the lesson preview stream.
const AWAY_MS = 45_000;
const CAPACITY = 8_000_000;
const TOTAL_CAPACITY = 48_000_000;
const BATCH_LIMIT = 2_000_000;
type Event = {
  seq: number;
  from: string;
  message: PeerMessage | { t: 'join'; name: string } | { t: 'leave' };
};
type Device = {
  id: string;
  name: string;
  seen: number;
  seq: number;
  waiting: { event: Event; bytes: number }[];
  bytes: number;
  wake?: () => void;
};
type Room = Map<string, Device>;
const rooms = new Map<string, Room>();
let queuedBytes = 0;
let sweepTimer: NodeJS.Timeout | undefined;

function remove(key: string, room: Room, device: Device) {
  if (!room.delete(device.id)) return;
  queuedBytes -= device.bytes;
  device.waiting.length = 0;
  device.wake?.();
  for (const other of room.values()) deliver(key, room, other, device.id, { t: 'leave' });
  if (!room.size) rooms.delete(key);
  if (!rooms.size) {
    clearInterval(sweepTimer);
    sweepTimer = undefined;
  }
}

function sweep() {
  const now = Date.now();
  for (const [key, room] of rooms)
    for (const device of room.values()) if (now - device.seen > AWAY_MS) remove(key, room, device);
}

function deliver(
  key: string,
  room: Room,
  device: Device,
  from: string,
  message: Event['message'],
  bytes = 256,
) {
  // A stalled reader must rejoin for a full snapshot. Never drop just part of a feed.
  if (
    device.bytes + bytes > CAPACITY ||
    queuedBytes + bytes > TOTAL_CAPACITY ||
    device.waiting.length >= 4096
  ) {
    remove(key, room, device);
    return;
  }
  device.waiting.push({ event: { seq: ++device.seq, from, message }, bytes });
  device.bytes += bytes;
  queuedBytes += bytes;
  device.wake?.();
}

function wait(device: Device, signal: AbortSignal | undefined, ms: number) {
  if (signal?.aborted || ms <= 0) return;
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      if (device.wake === done) device.wake = undefined;
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
    device.wake?.();
    device.wake = done;
  });
}

export async function inkLive(
  db: PrismaClient,
  userId: string,
  body: unknown,
  signal?: AbortSignal,
  pollMs = 20_000,
) {
  const parsed = command.safeParse(body);
  if (!parsed.success) invalid();
  const input = parsed.data;
  if (input.accountId !== userId) forbidden();
  const key = JSON.stringify([userId, input.courseId, input.note]);
  if (input.op === 'join') {
    await requireWorkspaceAccess(db, userId, input);
    signal?.throwIfAborted();
    const room = rooms.get(key) ?? new Map<string, Device>();
    if (room.size >= 6 || (!room.size && rooms.size >= 1000))
      throw new WorkspaceApiError(409, '实时手写连接已满，请稍后重试。');
    const device: Device = {
      id: randomUUID(),
      name: input.name,
      seen: Date.now(),
      seq: 0,
      waiting: [],
      bytes: 0,
    };
    for (const other of room.values())
      deliver(key, room, other, device.id, { t: 'join', name: device.name });
    const others = [...room.values()].map(({ id, name }) => ({ id, name }));
    room.set(device.id, device);
    rooms.set(key, room);
    sweepTimer ??= setInterval(sweep, 15_000).unref();
    return { device: device.id, others };
  }

  const room = rooms.get(key);
  const device = room?.get(input.device);
  if (!room || !device) return { gone: true };
  device.seen = Date.now();
  if (input.op === 'leave') {
    remove(key, room, device);
    return {};
  }
  if (input.op === 'send') {
    let total = 0;
    const sizes = input.items.map(({ message }) => {
      const size = Buffer.byteLength(JSON.stringify(message)) + 128;
      total += size;
      return size;
    });
    if (total > BATCH_LIMIT) throw new WorkspaceApiError(413, '实时笔迹数据过大。');
    input.items.forEach(({ to, message }, i) => {
      const target = room.get(to);
      if (target && target !== device) deliver(key, room, target, device.id, message, sizes[i]);
    });
    return {};
  }
  // Keep events until acknowledged. Replaying the last poll survives dropped HTTP responses.
  if (input.after > device.seq) invalid();
  while (device.waiting.length && device.waiting[0].event.seq <= input.after) {
    const { bytes } = device.waiting.shift()!;
    device.bytes -= bytes;
    queuedBytes -= bytes;
  }
  if (!device.waiting.length) await wait(device, signal, pollMs);
  if (!room.has(device.id)) return { gone: true };
  device.seen = Date.now();
  const events: Event[] = [];
  let total = 0;
  for (const { event, bytes } of device.waiting) {
    if (total + bytes > BATCH_LIMIT) break;
    events.push(event);
    total += bytes;
  }
  return { events };
}
