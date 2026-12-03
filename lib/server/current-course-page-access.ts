import {
  findCourseAccess,
  type CourseAccessRole,
} from '@/lib/server/repositories/course-enrollment-repository';
import { hasCourseTeachingAssistantAccess } from '@/lib/server/repositories/course-teaching-assistant-repository';
import { requireServerSession } from '@/lib/server/auth';
import { getOptionalPrisma } from '@/lib/server/prisma-safe';

/** `undefined` means auth/database was unavailable and the client should retry. */
export async function currentCoursePageMembership(courseId: string) {
  const session = await requireServerSession();
  const userId = session?.user?.id?.trim();
  const prisma = getOptionalPrisma();
  if (!userId || !prisma) return undefined;
  try {
    return await findCourseAccess(prisma, userId, courseId);
  } catch {
    return undefined;
  }
}

export async function currentCoursePageAccess(
  courseId: string,
): Promise<CourseAccessRole | null | undefined> {
  const membership = await currentCoursePageMembership(courseId);
  return membership ? membership.role : membership;
}

export async function currentUserAssistsCourse(courseId: string): Promise<boolean> {
  const session = await requireServerSession();
  if (session?.user?.role !== 'TEACHING_ASSISTANT' || !session.user.id) return false;
  const db = getOptionalPrisma();
  return db ? hasCourseTeachingAssistantAccess(db, session.user.id, courseId) : false;
}
