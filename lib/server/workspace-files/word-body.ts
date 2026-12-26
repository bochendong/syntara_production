import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../generated-prisma';
import { broadcastInk } from '../lesson-ink-live';
import { maxBytes, time } from './schema';
import { conflict, invalid } from './errors';
import { inkAddress, inkLocation } from './ink-access';

const wordCommand = inkAddress
  .extend({
    audience: z.literal('word'),
    action: z.literal('syncWordBody'),
    client: z.string().uuid(),
    expectedRevision: time,
    update: z.string().min(4).optional(),
    checkpoint: z.boolean().optional(),
  })
  .strict();

type BodyLog = { version: number; creator: string; updates: string[]; dirty?: boolean };

// One private, replaceable room per file. Keep the large checkpoint in bytea
// and only touch a bounded tail of Yjs updates during normal typing.
export async function syncWordBody(db: PrismaClient, userId: string, raw: unknown) {
  const parsed = wordCommand.safeParse(raw);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const { key: stream, ...address } = await inkLocation(db, userId, input);
  const { expectedRevision, client, version, update, checkpoint } = input;
  const bucket = 'wordBody';
  const key = createHash('sha256')
    .update(JSON.stringify([input.courseId, userId, bucket, input.id]))
    .digest('hex');
  const where = { ...address, key, bucket };
  const table = db.nativeWorkspaceFile;
  const row = await table.findUnique({
    where,
    select: { revision: true, metadata: true, updatedAt: true, size: true },
  });
  const log = row?.metadata as BodyLog | undefined;
  // Only one editor may import the original DOCX. Two independent imports
  // produce different CRDT identities and would duplicate all paragraphs.
  if (
    !row ||
    !log ||
    log.version !== version ||
    (!row.size && log.creator !== client && Date.now() - row.updatedAt.getTime() > 15000)
  ) {
    if (expectedRevision || update) conflict();
    const values = {
      metadata: { version, creator: client, updates: [] },
      size: 0,
      sha256: '',
      data: null,
    };
    if (!row) {
      try {
        await table.create({ data: { ...where, ...values }, select: { revision: true } });
      } catch (e) {
        if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002') return { retry: true };
        throw e;
      }
      return { revision: 1, create: true };
    }
    const [created] = await table.updateManyAndReturn({
      where: { ...where, revision: row.revision },
      data: { ...values, revision: { increment: 1 } },
      select: { revision: true },
    });
    return created ? { revision: created.revision, create: true } : { retry: true };
  }
  const { revision } = row;
  if (!row.size) {
    if (log.creator !== client) return { retry: true };
    if (!update) return { revision, create: true };
    if (!checkpoint) invalid();
  }
  if (expectedRevision > revision) conflict();
  if (expectedRevision < revision) {
    // A missed push (or a concurrent write) returns just the missing prefix
    // before the caller retries its own idempotent Yjs update.
    const missing = revision - expectedRevision;
    if (missing <= log.updates.length) return { revision, updates: log.updates.slice(-missing) };
    const snapshot = await table.findUnique({
      where: { ...where, revision },
      select: { data: true },
    });
    if (!snapshot?.data) return { retry: true };
    return {
      revision,
      snapshot: Buffer.from(snapshot.data).toString('base64'),
      updates: log.updates,
      ...(log.dirty ? { dirty: true } : {}),
    };
  }
  if (!update) return { revision };
  const bytes = Buffer.from(update, 'base64');
  if (bytes.length > maxBytes || bytes.toString('base64') !== update) invalid();
  const updates = checkpoint ? [] : [...log.updates, update];
  if (updates.length > 128 || JSON.stringify(updates).length > 131072)
    return { revision, compact: true };
  const [saved] = await table.updateManyAndReturn({
    where: { ...where, revision },
    data: {
      metadata: { version, creator: log.creator, updates, dirty: row.size > 0 },
      revision: { increment: 1 },
      ...(checkpoint
        ? {
            data: bytes,
            size: bytes.length,
            sha256: createHash('sha256').update(bytes).digest('hex'),
          }
        : {}),
    },
    select: { revision: true },
  });
  if (!saved) return { retry: true };
  broadcastInk(stream, undefined, {
    word: { revision: saved.revision, update: checkpoint ? undefined : update, client },
  });
  return { revision: saved.revision, accepted: true };
}
