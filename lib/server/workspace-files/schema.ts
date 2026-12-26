import { z } from 'zod';
import { readBook } from '@/lib/teaching-activity';

// The app stores Office documents and original photos, not just their previews.
export const maxBytes = 25 * 1024 * 1024;
export const maxMetadata = 256 * 1024;
export const maxWorkspaceBody = Math.ceil(maxBytes / 3) * 4 + maxMetadata + 8192;
export const identifier = z
  .string()
  .min(1)
  .max(400)
  .refine((s) => s.trim() === s && !s.includes('\0'));
const name = z
  .string()
  .min(1)
  .max(1024)
  .refine((s) => !!s.trim() && !s.includes('\0'));
export const time = z.number().int().nonnegative().safe();
const folder = z.string().startsWith('local:').max(400);
export const metadata = {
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
export const generalChat = '__general_chat__';

export const scope = z.object({ accountId: identifier, courseId: identifier });
export const target = scope.extend({
  bucket: z.enum(['file', 'folder', 'chat', 'handout']),
  id: identifier,
});
export const query = z.union([scope.strict(), target.strict()]);
const mutation = target.extend({ expectedRevision: z.number().int().min(0).max(2147483646) });
export const command = z.union([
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

export const publish = mutation
  .extend({
    bucket: z.literal('handout'),
    action: z.literal('publish'),
    destination: z.enum(['student', 'teacher']).default('student'),
  })
  .strict();

export const setVisibility = scope
  .extend({
    action: z.literal('setTeacherHandoutsVisible'),
    visible: z.boolean(),
  })
  .strict();

// Course notebooks also power learning history. Manage their directory entries
// separately so removing a handout never cascades into a learner's records.
export const directory = scope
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
export const transfer = mutation
  .extend({
    bucket: z.literal('handout'),
    action: z.literal('transferHandout'),
    destination: z.enum(['student', 'teacher', 'draft']),
    name,
    copyId: identifier.optional(),
  })
  .strict();
