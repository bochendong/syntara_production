import { ownsCourseMaterials } from '../course-material-access';
import type { z } from 'zod';
import type { PrismaClient, NativeWorkspaceFile } from '@/lib/server/generated-prisma';
import { findCourseAccess } from '@/lib/server/repositories/course-enrollment-repository';
import { generalChat, type scope } from './schema';
import { forbidden } from './errors';

// Returns management rights only after establishing read access. A false result
// is a reader, while missing identity, enrollment or course always throws.
export async function requireWorkspaceAccess(
  db: PrismaClient,
  userId: string,
  input: z.infer<typeof scope>,
) {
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
  const course = await db.course.findUnique({
    where: { id: input.courseId },
    select: { ownerId: true, claimedTeacherId: true, externalBinding: { select: { id: true } } },
  });
  if (!course) forbidden();
  if (ownsCourseMaterials(userId, course)) return true;
  if (user.role !== 'ADMIN' && !(await findCourseAccess(db, userId, input.courseId))) forbidden();
  return false;
}

export function isTeacherHandout(row: Pick<NativeWorkspaceFile, 'bucket' | 'metadata'>) {
  const meta = row.metadata;
  return (
    row.bucket === 'handout' &&
    !!meta &&
    typeof meta === 'object' &&
    'teacherHandout' in meta &&
    meta.teacherHandout === true
  );
}

export function isDraft(row: Pick<NativeWorkspaceFile, 'bucket' | 'metadata'>) {
  const meta = row.metadata;
  return (
    row.bucket === 'handout' &&
    !!meta &&
    typeof meta === 'object' &&
    'draft' in meta &&
    meta.draft === true
  );
}

export async function teacherFolderVisible(db: PrismaClient, courseId: string) {
  if (courseId === generalChat) return false;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { teacherHandoutsVisible: true },
  });
  return course?.teacherHandoutsVisible === true;
}
