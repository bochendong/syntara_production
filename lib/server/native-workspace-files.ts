import { createHash } from 'node:crypto';
import { z } from 'zod';
import { publicBook, readBook } from '@/lib/teaching-activity';
import { paperRequest } from '@/lib/paper-plan';
import { handoutBatch } from '@/lib/handout-plan';
import type { PrismaClient, NativeWorkspaceFile } from '@/lib/server/generated-prisma';
import { findCourseAccess } from '@/lib/server/repositories/course-enrollment-repository';

// The app stores Office documents and original photos, not just their previews.
const maxBytes = 25 * 1024 * 1024;
const maxMetadata = 256 * 1024;
export const maxWorkspaceBody = Math.ceil(maxBytes / 3) * 4 + maxMetadata + 8192;
const identifier = z
  .string()
  .min(1)
  .max(400)
  .refine((s) => s.trim() === s && !s.includes('\0'));
const name = z
  .string()
  .min(1)
  .max(1024)
  .refine((s) => !!s.trim() && !s.includes('\0'));
const time = z.number().int().nonnegative().safe();
const folder = z.string().startsWith('local:').max(400);
const metadata = {
  folder: z.object({ name, parent: z.union([z.null(), z.literal('笔记'), folder]) }).strict(),
  file: z
    .object({
      name,
      savedAt: time,
      mimeType: z.string().max(256).optional(),
      kind: z.enum(['doc', 'ink', 'pdf', 'image', 'text', 'slides']).optional(),
      byteLength: time.optional(),
      folder: z.union([folder, z.literal('笔记'), z.literal('讲义')]).optional(),
      localHandout: z.boolean().optional(),
      sharedHandout: z.literal(false).optional(),
    })
    .strict(),
  handout: z
    .object({
      name,
      savedAt: time,
      mimeType: z.string().max(256).optional(),
      kind: z.enum(['doc', 'pdf', 'image', 'text', 'slides']),
      byteLength: time.optional(),
      folder: z.literal('讲义'),
      localHandout: z.literal(true),
      sharedHandout: z.literal(true),
      draft: z.literal(true).optional(),
      templated: z.literal(true).optional(),
      activities: z
        .string()
        .max(maxMetadata)
        .refine((raw) => {
          try {
            readBook(raw);
            return true;
          } catch {
            return false;
          }
        })
        .optional(),
    })
    .strict(),
  chat: z
    .object({
      name,
      savedAt: time,
      conversations: z.array(identifier).max(4096),
      kind: z.enum(['doc', 'pdf', 'image', 'text', 'slides', 'lecture', 'practice']),
      mimeType: z.string().max(256).optional(),
      thumbnail: z.string().max(maxMetadata).startsWith('data:image/').optional(),
      deckId: identifier.optional(),
    })
    .strict()
    .refine((m) => (m.kind === 'lecture' ? !!m.deckId : typeof m.mimeType === 'string')),
};
// Non-course chats belong only to the signed-in user. Never create a synthetic course.
const generalChat = '__general_chat__';
const scope = z.object({ accountId: identifier, courseId: identifier });
const target = scope.extend({
  bucket: z.enum(['file', 'folder', 'chat', 'handout']),
  id: identifier,
});
const query = z.union([scope.strict(), target.strict()]);
const mutation = target.extend({ expectedRevision: z.number().int().min(0).max(2147483646) });
const command = z.union([
  mutation
    .extend({
      metadata: z.record(z.string(), z.unknown()),
      dataBase64: z.string().max(Math.ceil(maxBytes / 3) * 4),
      deleted: z.literal(false).optional(),
    })
    .strict(),
  mutation.extend({ deleted: z.literal(true) }).strict(),
]);

const publish = mutation
  .extend({
    bucket: z.literal('handout'),
    action: z.literal('publish'),
  })
  .strict();

function isDraft(row: Pick<NativeWorkspaceFile, 'bucket' | 'metadata'>) {
  const meta = row.metadata;
  return (
    row.bucket === 'handout' &&
    !!meta &&
    typeof meta === 'object' &&
    'draft' in meta &&
    meta.draft === true
  );
}

export class WorkspaceApiError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413,
    message: string,
  ) {
    super(message);
  }
}
function invalid(): never {
  throw new WorkspaceApiError(400, '无效的文件或版本。');
}
function forbidden(): never {
  throw new WorkspaceApiError(403, '无权访问该工作空间或更改课程讲义。');
}
function conflict(): never {
  throw new WorkspaceApiError(409, '文件版本已变化，请同步后再操作。');
}

async function access(db: PrismaClient, userId: string, input: z.infer<typeof scope>) {
  if (userId !== input.accountId) forbidden();
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true },
  });
  if (!user?.isActive) forbidden();
  if (input.courseId === generalChat) {
    if ('bucket' in input && input.bucket !== 'chat') forbidden();
    return false;
  }
  if (user.role === 'ADMIN') {
    if (!(await db.course.findUnique({ where: { id: input.courseId }, select: { id: true } })))
      forbidden();
    return true;
  }
  const grant = await findCourseAccess(db, userId, input.courseId);
  if (!grant) forbidden();
  // Teaching assistants have read access. A personal course alone does not confer a teacher role.
  return user.role === 'TEACHER' && grant.role === 'owner';
}

const chatVideo = scope
  .extend({
    action: z.literal('chatVideo'),
    mode: z.enum(['quick', 'motion']).optional(),
    question: z.string().trim().min(1).max(4000),
    reply: z.string().trim().min(1).max(20000),
  })
  .strict();

export async function authorizeChatVideo(db: PrismaClient, userId: string, body: unknown) {
  const parsed = chatVideo.safeParse(body);
  if (!parsed.success) invalid();
  // General chat is account-scoped. Course chat additionally requires active course access.
  await access(db, userId, parsed.data);
  const { courseId, question, reply, mode } = parsed.data;
  return {
    courseId: courseId === generalChat ? null : courseId,
    input: { question, reply, ...(mode ? { mode } : {}) },
  };
}

const prepareSlides = scope
  .extend({
    action: z.literal('prepareSlides'),
    dataBase64: z
      .string()
      .min(4)
      .max(Math.ceil((10 * 1024 * 1024) / 3) * 4),
  })
  .strict();

export async function authorizeSlides(db: PrismaClient, userId: string, body: unknown) {
  const parsed = prepareSlides.safeParse(body);
  if (!parsed.success) invalid();
  if (!(await access(db, userId, parsed.data))) forbidden();
  const bytes = Buffer.from(parsed.data.dataBase64, 'base64');
  if (
    bytes.length > 10 * 1024 * 1024 ||
    bytes.toString('base64') !== parsed.data.dataBase64 ||
    bytes.length < 4 ||
    bytes.readUInt16LE(0) !== 0x4b50
  )
    invalid();
  return { courseId: parsed.data.courseId, bytes };
}

const organize = scope
  .extend({
    action: z.literal('organizeHandout'),
    batch: handoutBatch,
  })
  .strict();

export async function authorizeHandoutBatch(db: PrismaClient, userId: string, body: unknown) {
  const parsed = organize.safeParse(body);
  if (!parsed.success) invalid();
  if (!(await access(db, userId, parsed.data))) forbidden();
  return parsed.data;
}

const proposal = scope
  .extend({ action: z.literal('proposePaper'), request: paperRequest })
  .strict();
export async function authorizePaperProposal(db: PrismaClient, userId: string, body: unknown) {
  const parsed = proposal.safeParse(body);
  if (!parsed.success) invalid();
  if (!(await access(db, userId, parsed.data))) forbidden();
  return parsed.data;
}

function identity({ bucket, courseId: scopeId, accountId, id }: z.infer<typeof target>) {
  const courseId = scopeId === generalChat ? null : scopeId;
  if (
    (bucket === 'handout') !== id.startsWith('handout:') ||
    (bucket === 'folder' && !id.startsWith('local:'))
  )
    invalid();
  const ownerId = bucket === 'handout' ? null : accountId;
  const key = createHash('sha256')
    .update(JSON.stringify([courseId, ownerId, bucket, id]))
    .digest('hex');
  return { key, ownerId, courseId, bucket, id };
}
const select = {
  bucket: true,
  id: true,
  metadata: true,
  size: true,
  sha256: true,
  deleted: true,
  revision: true,
  updatedAt: true,
} as const;
function item(row: Pick<NativeWorkspaceFile, keyof typeof select>) {
  return { ...row, updatedAt: row.updatedAt.getTime() };
}

function visibleItem(row: Parameters<typeof item>[0], manage: boolean) {
  const result = item(row);
  const meta = row.metadata;
  if (
    !manage &&
    row.bucket === 'handout' &&
    meta &&
    typeof meta === 'object' &&
    'activities' in meta &&
    typeof meta.activities === 'string'
  ) {
    const { activities, ...rest } = meta;
    const visible = publicBook(readBook(activities));
    result.metadata = visible.items.length
      ? { ...rest, activities: JSON.stringify(visible) }
      : rest;
  }
  return result;
}

export async function readWorkspaceFiles(db: PrismaClient, userId: string, params: unknown) {
  const parsed = query.safeParse(params);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const canManageHandouts = await access(db, userId, input);
  if (!('bucket' in input)) {
    const rows = await db.nativeWorkspaceFile.findMany({
      where:
        input.courseId === generalChat
          ? { courseId: null, ownerId: userId, bucket: 'chat' }
          : {
              courseId: input.courseId,
              OR: [{ ownerId: userId }, { bucket: 'handout', ownerId: null }],
            },
      select,
      orderBy: { key: 'asc' },
    });
    return {
      items: rows
        .filter((row) => canManageHandouts || !isDraft(row))
        .map((row) => visibleItem(row, canManageHandouts)),
      canManageHandouts,
    };
  }
  const row = await db.nativeWorkspaceFile.findUnique({
    where: { ...identity(input), deleted: false },
    select: { ...select, data: true },
  });
  if (!row || (!canManageHandouts && isDraft(row)))
    throw new WorkspaceApiError(404, '文件不存在。');
  const { data, ...fields } = row;
  return {
    item: visibleItem(fields, canManageHandouts),
    dataBase64: data ? Buffer.from(data).toString('base64') : '',
  };
}

function contents(input: z.infer<typeof command>) {
  if (input.deleted) {
    if (input.expectedRevision === 0) invalid();
    return { metadata: {}, data: null, deleted: true, sha256: '', size: 0 };
  }
  const parsed = metadata[input.bucket].safeParse(input.metadata);
  if (!parsed.success || Buffer.byteLength(JSON.stringify(parsed.data)) > maxMetadata) invalid();
  const meta = parsed.data;
  const data = Buffer.from(input.dataBase64, 'base64');
  if (data.length > maxBytes || data.toString('base64') !== input.dataBase64) invalid();
  if (input.bucket === 'folder') {
    if (data.length || ('parent' in meta && meta.parent === input.id)) invalid();
  } else if (!data.length && !('kind' in meta && meta.kind === 'lecture')) invalid();
  if ('byteLength' in meta && meta.byteLength !== undefined && meta.byteLength !== data.length)
    invalid();
  return {
    metadata: meta,
    data,
    size: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
    deleted: false,
  };
}

export async function writeWorkspaceFile(db: PrismaClient, userId: string, body: unknown) {
  const parsed = z.union([command, publish]).safeParse(body);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const canManageHandouts = await access(db, userId, input);
  if (input.bucket === 'handout' && !canManageHandouts) forbidden();
  const key = identity(input);
  // A normal save (including from an older client) cannot change visibility.
  // Existing handouts without the draft marker remain published.
  const where = { ...key, revision: input.expectedRevision, deleted: false };
  let draft = input.bucket === 'handout';
  if (draft && input.expectedRevision > 0) {
    const prior = await db.nativeWorkspaceFile.findUnique({ where, select });
    if (!prior) conflict();
    draft = isDraft(prior);
    if (
      !draft &&
      !('action' in input) &&
      !input.deleted &&
      (metadata.handout.parse(prior.metadata).activities || input.metadata.activities)
    )
      conflict();
    if ('action' in input) {
      if (!draft) conflict();
      const { draft: _draft, ...published } = metadata.handout.parse(prior.metadata);
      if (
        published.activities &&
        readBook(published.activities).items.some((s) => s.review && s.activity.kind === 'scene')
      )
        throw new WorkspaceApiError(409, '请先核对 AI 制作的互动。');
      const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
        where,
        data: { metadata: published, revision: { increment: 1 } },
        select,
      });
      if (!row) conflict();
      return { item: item(row) };
    }
  }
  if ('action' in input) invalid();
  const data = contents(input);
  if (draft) data.metadata = { ...data.metadata, draft: true };
  else if ('draft' in data.metadata) conflict();
  if (input.expectedRevision === 0) {
    try {
      const row = await db.nativeWorkspaceFile.create({ data: { ...key, ...data }, select });
      return { item: item(row) };
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
        conflict();
      throw error;
    }
  }
  // One SQL compare-and-swap. Tombstones survive sync so an old offline copy cannot
  // resurrect a deleted file, and missing rows never authorize deletion of other files.
  const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
    where,
    data: { ...data, revision: { increment: 1 } },
    select,
  });
  if (!row) conflict();
  return { item: item(row) };
}
