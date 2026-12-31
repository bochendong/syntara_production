import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../generated-prisma';
import { broadcastInk, openInkStream, previewInk } from '../lesson-ink-live';
import { identifier, maxBytes, time } from './schema';
import { conflict, invalid, forbidden, WorkspaceApiError } from './errors';
import { inkAddress, inkLocation } from './ink-access';

const fraction = z.number().min(0).max(1);
const inkMark = z.object({
  id: z.string().uuid(),
  anchor: identifier,
  tool: z.enum(['pen', 'marker']),
  pen: z.enum(['fountain', 'ball', 'pencil']).optional(),
  page: time.optional(),
  frame: z.number().finite().optional(),
  created: z.number().finite(),
  width: z.number().positive().max(100000),
  height: z.number().positive().max(100000),
  size: z.number().positive().max(1000).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  shape: z.literal(true).optional(),
  points: z
    .array(z.object({ x: fraction, y: fraction, pressure: fraction }))
    .min(1)
    .max(100000),
});
const inkPage = z.object({ id: z.string().uuid(), source: time.positive() });
const inkCommand = inkAddress
  .extend({
    action: z.literal('syncLessonInk'),
    session: z.string().uuid().optional(),
    expectedRevision: time,
    add: z.array(inkMark).max(50000),
    remove: z.array(z.string().uuid()).max(50000),
    notes: z.array(inkPage).max(2000).optional(),
  })
  .strict();

const watch = inkAddress.extend({ action: z.literal('watchLessonInk') }).strict();
export async function watchWorkspaceInk(
  db: PrismaClient,
  userId: string,
  raw: unknown,
  signal: AbortSignal,
) {
  const parsed = watch.safeParse(raw);
  if (!parsed.success) invalid();
  const { key } = await inkLocation(db, userId, parsed.data);
  return openInkStream(userId, key, signal);
}
const preview = z
  .object({
    action: z.literal('previewLessonInk'),
    session: z.string().uuid(),
    mark: inkMark.extend({ points: inkMark.shape.points.max(512) }),
  })
  .strict();
export function previewWorkspaceInk(userId: string, raw: unknown) {
  const parsed = preview.safeParse(raw);
  if (!parsed.success) invalid();
  // Only a live subscription can send. No caller-supplied course or destination.
  if (!previewInk(userId, parsed.data.session, parsed.data.mark)) forbidden();
  return { sent: true };
}

export async function syncLessonInk(db: PrismaClient, userId: string, raw: unknown) {
  const parsed = inkCommand.safeParse(raw);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const { expectedRevision, version, audience } = input;
  const where = await inkLocation(db, userId, input);
  if (
    audience === 'bank' &&
    (input.notes ||
      input.add.some(
        (mark) => !mark.anchor.startsWith('answer:') && !mark.anchor.startsWith('page:'),
      ))
  )
    invalid();
  if (
    audience === 'word' &&
    (input.notes ||
      input.add.some(
        (mark) =>
          !/^(word:[1-9]\d*|word-added:[a-zA-Z0-9_-]{1,128})$/.test(mark.anchor) ||
          mark.frame !== undefined,
      ))
  )
    invalid();
  const changing = !!(input.add.length || input.remove.length || input.notes);
  const current = await db.nativeWorkspaceFile.findUnique({ where, select: { revision: true } });
  const revision = current?.revision ?? 0;
  if (!changing && revision === expectedRevision) return { revision };
  const row =
    current &&
    (await db.nativeWorkspaceFile.findUnique({
      where: { ...where, revision },
      select: { data: true },
    }));
  if (current && !row?.data) conflict();
  const snapshot: {
    marks: z.infer<typeof inkMark>[];
    notes: z.infer<typeof inkPage>[];
    removed?: string[];
  } = row?.data ? JSON.parse(Buffer.from(row.data).toString('utf8')) : { marks: [], notes: [] };
  // Stale clients rebase their pending changes before sending them again.
  if (revision !== expectedRevision) return { revision, snapshot };
  const marks = new Map(snapshot.marks.map((m) => [m.id, m]));
  for (const removed of input.remove) marks.delete(removed);
  for (const mark of input.add) marks.set(mark.id, mark);
  const notes = input.notes ?? snapshot.notes;
  const ids = new Set(notes.map((n) => n.id));
  if (ids.size !== notes.length || snapshot.notes.some((n) => !ids.has(n.id))) invalid();
  // Word already contains the original shapes. Keep erasures of those shapes
  // in the overlay so a newly opened copy does not bring them back.
  const removed = audience === 'word' ? new Set(snapshot.removed) : undefined;
  if (removed) {
    for (const id of input.remove) removed.add(id);
    for (const mark of input.add) removed.delete(mark.id);
    if (removed.size > 50000) invalid();
  }
  const data = Buffer.from(
    JSON.stringify({
      marks: [...marks.values()],
      notes,
      removed: removed ? [...removed] : undefined,
    }),
  );
  if (data.length > maxBytes || marks.size > 50000)
    throw new WorkspaceApiError(413, '个人批注容量已满。');
  const values = {
    data,
    size: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
  if (!current) {
    try {
      await db.nativeWorkspaceFile.create({
        data: { ...where, ...values, metadata: { version, audience } },
        select: { revision: true },
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
        conflict();
      throw error;
    }
  } else {
    const [saved] = await db.nativeWorkspaceFile.updateManyAndReturn({
      where: { ...where, revision },
      data: { ...values, revision: { increment: 1 } },
      select: { revision: true },
    });
    if (!saved) conflict();
  }
  // Publish only after winning the revision check. Large edits use snapshot recovery.
  const change = { add: input.add, remove: input.remove, notes: input.notes };
  broadcastInk(where.key, input.session, {
    revision: revision + 1,
    change: JSON.stringify(change).length <= 131072 ? change : undefined,
  });
  return { revision: revision + 1 };
}
