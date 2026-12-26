import { createHash } from 'node:crypto';
import type { PrismaClient } from '../generated-prisma';
import type { z } from 'zod';
import { type directory, maxMetadata, type setVisibility } from './schema';
import { conflict, forbidden, invalid } from './errors';
import { select } from './records';
import { requireWorkspaceAccess } from './access';

export async function writeHandoutDirectory(
  db: PrismaClient,
  userId: string,
  input: z.infer<typeof directory>,
) {
  const { courseId, expectedRevision, entries } = input;
  if (!(await requireWorkspaceAccess(db, userId, input))) forbidden();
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

export async function changeTeacherVisibility(
  db: PrismaClient,
  userId: string,
  input: z.infer<typeof setVisibility>,
) {
  if (!(await requireWorkspaceAccess(db, userId, input))) forbidden();
  return db.course.update({
    where: { id: input.courseId },
    data: { teacherHandoutsVisible: input.visible },
    select: { teacherHandoutsVisible: true },
  });
}
