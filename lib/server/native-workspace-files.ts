import { gradeFill, incomplete } from '../word-question';
import { gradeChoice } from '../word-choice';
import { createHash } from 'node:crypto';
import { broadcastInk, openInkStream, previewInk } from './lesson-ink-live';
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
      teacherHandout: z.literal(true).optional(),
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
      destination: z.enum(['student', 'teacher']).optional(),
    })
    .strict(),
  mutation.extend({ deleted: z.literal(true) }).strict(),
]);

const publish = mutation
  .extend({
    bucket: z.literal('handout'),
    action: z.literal('publish'),
    destination: z.enum(['student', 'teacher']).default('student'),
  })
  .strict();

const setVisibility = scope
  .extend({
    action: z.literal('setTeacherHandoutsVisible'),
    visible: z.boolean(),
  })
  .strict();

// Course notebooks also power learning history. Manage their directory entries
// separately so removing a handout never cascades into a learner's records.
const directory = scope
  .extend({
    action: z.literal('handoutDirectory'),
    expectedRevision: z.number().int().nonnegative(),
    entries: z
      .array(
        z
          .object({
            id: identifier,
            source: identifier,
            name,
            folder: z.enum(['学生讲义', '老师讲义', '草稿', 'removed']),
          })
          .strict(),
      )
      .max(5000),
  })
  .strict();
const transfer = mutation
  .extend({
    bucket: z.literal('handout'),
    action: z.literal('transferHandout'),
    destination: z.enum(['student', 'teacher', 'draft']),
    name,
    copyId: identifier.optional(),
  })
  .strict();

function isTeacherHandout(row: Pick<NativeWorkspaceFile, 'bucket' | 'metadata'>) {
  const meta = row.metadata;
  return (
    row.bucket === 'handout' &&
    !!meta &&
    typeof meta === 'object' &&
    'teacherHandout' in meta &&
    meta.teacherHandout === true
  );
}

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
    result.metadata =
      visible.items.length ||
      visible.choices?.length ||
      visible.fills?.length ||
      visible.cells?.length
        ? { ...rest, activities: JSON.stringify(visible) }
        : rest;
  }
  return result;
}

function pendingQuestions(raw: string) {
  const book = readBook(raw);
  return (
    book.items.some((s) => s.review && s.activity.kind === 'scene') ||
    book.choices?.some(incomplete) ||
    book.fills?.some(incomplete)
  );
}

export async function submitWordChoice(db: PrismaClient, userId: string, body: unknown) {
  const parsed = scope
    .extend({
      action: z.enum(['gradeWordChoice', 'gradeWordFill']),
      id: identifier,
      savedAt: time,
      stem: z.string().min(1).max(128),
      selected: z.array(z.string().max(1024)).min(1).max(100),
    })
    .strict()
    .safeParse(body);
  if (!parsed.success) invalid();
  const input = { ...parsed.data, bucket: 'handout' as const };
  const manage = await access(db, userId, input);
  const row = await db.nativeWorkspaceFile.findUnique({
    where: { ...identity(input), deleted: false },
    select,
  });
  if (!row || isDraft(row)) throw new WorkspaceApiError(404, '讲义尚未发布。');
  if (
    !manage &&
    isTeacherHandout(row) &&
    !(
      await db.course.findUnique({
        where: { id: input.courseId },
        select: { teacherHandoutsVisible: true },
      })
    )?.teacherHandoutsVisible
  )
    forbidden();
  const meta = metadata.handout.parse(row.metadata);
  const book = readBook(meta.activities);
  if (input.action === 'gradeWordFill') {
    const row = book.fills?.find((q) => q.stem === input.stem);
    if (!row || meta.savedAt !== input.savedAt)
      throw new WorkspaceApiError(409, '讲义已更新，请同步后重新打开。');
    const result = gradeFill(row, input.selected);
    if (!result) throw new WorkspaceApiError(400, '请检查填写内容或联系老师设置答案。');
    return result;
  }
  if (input.selected.length > 12 || input.selected.some((s) => s.length > 128)) invalid();
  const q = book.choices?.find((q) => q.stem === input.stem);
  if (!q || meta.savedAt !== input.savedAt)
    throw new WorkspaceApiError(409, '讲义已更新，请同步后重新打开。');
  const grade = gradeChoice(q, input.selected);
  if (!grade) throw new WorkspaceApiError(400, '请检查选项或联系老师设置答案。');
  return grade;
}

export async function readWorkspaceFiles(db: PrismaClient, userId: string, params: unknown) {
  const parsed = query.safeParse(params);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const canManageHandouts = await access(db, userId, input);
  const teacherHandoutsVisible =
    input.courseId !== generalChat &&
    (
      await db.course.findUnique({
        where: { id: input.courseId },
        select: { teacherHandoutsVisible: true },
      })
    )?.teacherHandoutsVisible === true;
  const canRead = (row: Pick<NativeWorkspaceFile, 'bucket' | 'metadata'>) =>
    canManageHandouts || (!isDraft(row) && (teacherHandoutsVisible || !isTeacherHandout(row)));
  if (!('bucket' in input)) {
    const rows = await db.nativeWorkspaceFile.findMany({
      where:
        input.courseId === generalChat
          ? { courseId: null, ownerId: userId, bucket: 'chat' }
          : {
              courseId: input.courseId,
              OR: [
                ...['file', 'folder', 'chat'].map((bucket) => ({ ownerId: userId, bucket })),
                { bucket: 'handout', ownerId: null },
                { bucket: 'handoutDirectory', ownerId: null },
              ],
            },
      select,
      orderBy: { key: 'asc' },
    });
    const index = rows.find((row) => row.bucket === 'handoutDirectory');
    const entries = index ? directory.shape.entries.parse(index.metadata) : [];
    return {
      directory: {
        revision: index?.revision ?? 0,
        entries: canManageHandouts
          ? entries
          : entries.flatMap((entry) => {
              if (
                entry.folder === '学生讲义' ||
                (entry.folder === '老师讲义' && teacherHandoutsVisible)
              )
                return [entry];
              return entry.id === entry.source
                ? [{ ...entry, name: '-', folder: 'removed' as const }]
                : [];
            }),
      },
      items: rows
        .filter(
          (row) =>
            row.bucket !== 'handoutDirectory' &&
            row.bucket !== 'wordInk' &&
            !(row.bucket === 'file' && row.id.startsWith('handout:')) &&
            canRead(row),
        )
        .map((row) => visibleItem(row, canManageHandouts)),
      canManageHandouts,
      teacherHandoutsVisible,
    };
  }
  const row = await db.nativeWorkspaceFile.findUnique({
    where: { ...identity(input), deleted: false },
    select: { ...select, data: true },
  });
  if (!row || !canRead(row)) throw new WorkspaceApiError(404, '文件不存在。');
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

// Annotations are private even for teachers. They are never a course handout,
// a downloadable workspace document or part of the ordinary file listing.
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
const inkAddress = scope.extend({
  id: identifier,
  version: time,
  audience: z.enum(['teacher', 'student', 'preview', 'word']),
});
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
async function inkLocation(db: PrismaClient, userId: string, input: z.infer<typeof inkAddress>) {
  const { courseId, id, version, audience } = input;
  const manager = await access(db, userId, input);
  if (courseId === generalChat) forbidden();
  if (audience === 'word') {
    // Ordinary Word files are personal. A matching name or course role never
    // grants a subscription to another owner's document.
    const file = await db.nativeWorkspaceFile.findUnique({
      where: { ...identity({ ...input, bucket: 'file' }), deleted: false },
      select: { metadata: true },
    });
    if (!file) forbidden();
    const info = metadata.file.safeParse(file.metadata);
    if (!info.success || (info.data.kind ?? 'doc') !== 'doc') forbidden();
    if (info.data.savedAt !== version) conflict();
    const bucket = 'wordInk';
    const key = createHash('sha256')
      .update(JSON.stringify([courseId, userId, bucket, id, version]))
      .digest('hex');
    return { key, ownerId: userId, courseId, bucket, id };
  }
  if (!manager && audience !== 'student') forbidden();
  const sheet = await db.nativeWorkspaceFile.findUnique({
    where: { ...identity({ ...input, bucket: 'handout' }), deleted: false },
    select: { bucket: true, metadata: true },
  });
  if (!sheet || (!manager && isDraft(sheet))) forbidden();
  if (
    !manager &&
    isTeacherHandout(sheet) &&
    !(
      await db.course.findUnique({
        where: { id: courseId },
        select: { teacherHandoutsVisible: true },
      })
    )?.teacherHandoutsVisible
  )
    forbidden();
  if (
    !sheet.metadata ||
    typeof sheet.metadata !== 'object' ||
    !('savedAt' in sheet.metadata) ||
    sheet.metadata.savedAt !== version
  )
    conflict();
  // The private file bucket requires an owner. The handout: namespace is
  // already forbidden to ordinary file commands by identity() above.
  const bucket = 'file';
  const key = createHash('sha256')
    .update(JSON.stringify([courseId, userId, 'lessonInk', id, version, audience]))
    .digest('hex');
  return { key, ownerId: userId, courseId, bucket, id };
}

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

async function syncLessonInk(db: PrismaClient, userId: string, raw: unknown) {
  const parsed = inkCommand.safeParse(raw);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const { expectedRevision, version, audience } = input;
  const where = await inkLocation(db, userId, input);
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
async function syncWordBody(db: PrismaClient, userId: string, raw: unknown) {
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

export async function writeWorkspaceFile(db: PrismaClient, userId: string, body: unknown) {
  if (body && typeof body === 'object' && 'action' in body && body.action === 'syncWordBody')
    return syncWordBody(db, userId, body);
  if (body && typeof body === 'object' && 'action' in body && body.action === 'syncLessonInk')
    return syncLessonInk(db, userId, body);
  const edit = directory.safeParse(body);
  if (edit.success) {
    const { courseId, expectedRevision, entries } = edit.data;
    if (!(await access(db, userId, edit.data))) forbidden();
    if (
      Buffer.byteLength(JSON.stringify(entries)) > maxMetadata ||
      new Set(entries.map((e) => e.id)).size !== entries.length
    )
      invalid();
    const bucket = 'handoutDirectory';
    const key = createHash('sha256')
      .update(JSON.stringify([courseId, bucket]))
      .digest('hex');
    if (!expectedRevision) {
      try {
        await db.nativeWorkspaceFile.create({
          data: {
            key,
            courseId,
            ownerId: null,
            bucket,
            id: bucket,
            metadata: entries,
            size: 0,
            sha256: '',
            deleted: false,
          },
          select,
        });
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
          conflict();
        throw error;
      }
    } else {
      const [updated] = await db.nativeWorkspaceFile.updateManyAndReturn({
        where: { key, courseId, bucket, revision: expectedRevision },
        data: { metadata: entries, revision: { increment: 1 } },
        select,
      });
      if (!updated) conflict();
    }
    return { revision: expectedRevision + 1, entries };
  }
  const change = setVisibility.safeParse(body);
  if (change.success) {
    const input = change.data;
    if (!(await access(db, userId, input))) forbidden();
    return db.course.update({
      where: { id: input.courseId },
      data: { teacherHandoutsVisible: input.visible },
      select: { teacherHandoutsVisible: true },
    });
  }
  const parsed = z.union([command, publish, transfer]).safeParse(body);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const canManageHandouts = await access(db, userId, input);
  if (input.bucket === 'handout' && !canManageHandouts) forbidden();
  const key = identity(input);
  // A normal save (including from an older client) cannot change visibility.
  // Existing handouts without the draft marker remain published.
  const where = { ...key, revision: input.expectedRevision, deleted: false };
  let draft = input.bucket === 'handout';
  let teacherHandout = false;
  if ('action' in input && input.action === 'transferHandout') {
    const prior = await db.nativeWorkspaceFile.findUnique({
      where,
      select: { ...select, data: true },
    });
    if (!prior || !prior.data) conflict();
    const sourceFolder = isDraft(prior) ? 'draft' : isTeacherHandout(prior) ? 'teacher' : 'student';
    // Rename in place. A different destination always requires a new file.
    if (!input.copyId && input.destination !== sourceFolder) conflict();
    const {
      draft: _draft,
      teacherHandout: _teacher,
      ...source
    } = metadata.handout.parse(prior.metadata);
    if (input.destination !== 'draft' && source.activities && pendingQuestions(source.activities))
      conflict();
    const next = {
      ...source,
      name: input.name,
      savedAt: Math.max(Date.now(), source.savedAt + 1),
      ...(input.destination === 'draft'
        ? { draft: true }
        : input.destination === 'teacher'
          ? { teacherHandout: true }
          : {}),
    };
    if (input.copyId) {
      const copy = identity({ ...input, id: input.copyId });
      const row = await db.nativeWorkspaceFile.create({
        data: {
          ...copy,
          metadata: next,
          data: prior.data,
          size: prior.size,
          sha256: prior.sha256,
          deleted: false,
        },
        select,
      });
      return { item: item(row) };
    }
    const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
      where,
      data: { metadata: next, revision: { increment: 1 } },
      select,
    });
    if (!row) conflict();
    return { item: item(row) };
  }
  if (draft && input.expectedRevision > 0) {
    const prior = await db.nativeWorkspaceFile.findUnique({ where, select });
    if (!prior) conflict();
    draft = isDraft(prior);
    teacherHandout = isTeacherHandout(prior);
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
      if (published.activities && pendingQuestions(published.activities))
        throw new WorkspaceApiError(409, '请先核对互动并设置每道题的答案。');
      const [row] = await db.nativeWorkspaceFile.updateManyAndReturn({
        where,
        data: {
          metadata:
            input.destination === 'teacher' ? { ...published, teacherHandout: true } : published,
          revision: { increment: 1 },
        },
        select,
      });
      if (!row) conflict();
      return { item: item(row) };
    }
  }
  if ('action' in input) invalid();
  const data = contents(input);
  // Only a new upload can specify a folder. Legacy writes default to drafts.
  if (!input.deleted && input.destination) {
    if (input.bucket !== 'handout' || input.expectedRevision !== 0 || input.metadata.draft)
      invalid();
    if (input.metadata.activities) {
      const book = readBook(metadata.handout.parse(input.metadata).activities);
      if (
        input.metadata.kind !== 'doc' ||
        book.items.length ||
        book.report ||
        (!book.choices?.length && !book.fills?.length && !book.cells?.length) ||
        book.choices?.some(incomplete) ||
        book.fills?.some(incomplete)
      )
        invalid();
    }
    draft = false;
    teacherHandout = input.destination === 'teacher';
  }
  if ('teacherHandout' in data.metadata && !teacherHandout) conflict();
  if (teacherHandout && !input.deleted) data.metadata = { ...data.metadata, teacherHandout: true };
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
