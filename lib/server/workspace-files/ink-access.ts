import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../generated-prisma';
import { identifier, generalChat, metadata, scope, time } from './schema';
import { conflict, forbidden, invalid } from './errors';
import { requireWorkspaceAccess, isDraft, isTeacherHandout, teacherFolderVisible } from './access';
import { identity } from './records';

// Annotations are private even for teachers. They are never a course handout,
// a downloadable workspace document or part of the ordinary file listing.
export const inkAddress = scope.extend({
  id: identifier,
  version: time,
  audience: z.enum(['teacher', 'student', 'preview', 'word', 'bank']),
  resetAt: time.optional(),
});

export async function inkLocation(
  db: PrismaClient,
  userId: string,
  input: z.infer<typeof inkAddress>,
) {
  const { courseId, id, version, audience } = input;
  const manager = await requireWorkspaceAccess(db, userId, input);
  if (courseId === generalChat) forbidden();
  if (audience === 'bank') {
    const { visibleProblemWhere } = await import('../native-problem-sync');
    const visible = await visibleProblemWhere(db, userId, courseId);
    if (!visible) forbidden();
    const problem = await db.notebookProblem.findFirst({
      where: { ...visible, id },
      select: {
        updatedAt: true,
        progress: { where: { userId }, select: { resetAt: true } },
      },
    });
    if (!problem) forbidden();
    const resetAt = problem.progress[0]?.resetAt?.getTime() ?? 0;
    if (problem.updatedAt.getTime() !== version || input.resetAt !== resetAt) conflict();
    // Use the private overlay bucket, with a separate namespace from DOCX
    // annotations. Nothing here is a workspace file or a graded attempt.
    const key = createHash('sha256')
      .update(JSON.stringify([courseId, userId, 'bankInk', id, version, resetAt]))
      .digest('hex');
    return { key, ownerId: userId, courseId, bucket: 'wordInk', id };
  }
  if (input.resetAt !== undefined) invalid();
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

  if (!manager && isTeacherHandout(sheet) && !(await teacherFolderVisible(db, courseId)))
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
